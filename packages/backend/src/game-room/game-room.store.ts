import { randomInt } from "node:crypto";
import { Injectable } from "@nestjs/common";
import {
  type CreateGameRoomPayload,
  createInitialDescentRoomState,
  DESCENT_GAME_ID,
  type GameRoomCommandResult,
  type GameRoomErrorCode,
  type GameRoomPlayer,
  type GameRoomPlayerInput,
  type GameRoomState,
  type GameRoomValue,
  type JoinGameRoomPayload,
  normalizeGameRoomId,
  WANDERERS_GAME_ID,
} from "@resync-game-framework/api";
import { RedisService } from "../infra/redis/redis.service";
import { createInitialWanderersRoomState } from "./wanderers-combat.engine";

const DEFAULT_MAX_PLAYERS = 4;
const MAX_PLAYERS = 16;
const MAX_GAME_STATE_BYTES = 64 * 1024;
const ROOM_ID_ADJECTIVES = [
  "AMBER",
  "ANCIENT",
  "ASHEN",
  "AZURE",
  "BOLD",
  "BRAVE",
  "BRIGHT",
  "BRISK",
  "BRONZE",
  "CALM",
  "CLEAR",
  "CLEVER",
  "COBALT",
  "COPPER",
  "CORAL",
  "COSMIC",
  "CRIMSON",
  "CRISP",
  "DARING",
  "DUSK",
  "EAGER",
  "ELDER",
  "EMBER",
  "FIERCE",
  "FLEET",
  "FROST",
  "GENTLE",
  "GILDED",
  "GLASS",
  "GOLDEN",
  "GRAND",
  "HIDDEN",
  "HOLLOW",
  "IRON",
  "IVORY",
  "JADE",
  "KEEN",
  "KIND",
  "LOFTY",
  "LUNAR",
  "MISTY",
  "MOSSY",
  "NIMBLE",
  "NOBLE",
  "OBSIDIAN",
  "OCHRE",
  "OPAL",
  "PALE",
  "PEARL",
  "PINE",
  "PLUCKY",
  "PROUD",
  "QUIET",
  "RAPID",
  "ROSY",
  "ROYAL",
  "RUSTY",
  "SAGE",
  "SCARLET",
  "SHADOW",
  "SILENT",
  "SILVER",
  "SOLAR",
  "STEADY",
  "STONE",
  "STORM",
  "SWIFT",
  "VERDANT",
] as const;
const ROOM_ID_NOUNS = [
  "ACORN",
  "ALDER",
  "ANCHOR",
  "ANVIL",
  "ARROW",
  "BADGER",
  "BEACON",
  "BIRCH",
  "BLADE",
  "BLOSSOM",
  "BRAMBLE",
  "BROOK",
  "CANYON",
  "CEDAR",
  "CHALICE",
  "CLOVER",
  "COMET",
  "CRANE",
  "CROW",
  "DAGGER",
  "DEER",
  "DRAKE",
  "DRUID",
  "EAGLE",
  "FALCON",
  "FERN",
  "FINCH",
  "FLAME",
  "FOX",
  "GEYSER",
  "GLADE",
  "GROVE",
  "HARBOR",
  "HAWK",
  "HEARTH",
  "HERON",
  "HOUND",
  "ISLAND",
  "KESTREL",
  "LANTERN",
  "LARK",
  "LAUREL",
  "LOTUS",
  "LYNX",
  "MAPLE",
  "MEADOW",
  "OTTER",
  "OWL",
  "PEBBLE",
  "PHOENIX",
  "PLUME",
  "QUARRY",
  "QUIVER",
  "RAVEN",
  "REED",
  "RIDGE",
  "RIVER",
  "ROBIN",
  "RUNE",
  "SHIELD",
  "SPARROW",
  "SPIRE",
  "STAG",
  "THISTLE",
  "THRUSH",
  "TORCH",
  "VALE",
  "WOLF",
] as const;
const ROOM_TTL_SECONDS = 24 * 60 * 60;
const RECONNECT_GRACE_SECONDS = 60;
const ROOM_LOCK_DURATION_MS = 5_000;

interface StoredGameRoomPlayer extends GameRoomPlayer {
  /** Set while an active-match roster seat is reserved for reconnect. */
  disconnectedAt?: string;
  /** Private secret proving a new socket belongs to the same client. */
  resumeToken?: string;
  socketId: string;
}

interface StoredGameRoom extends Omit<GameRoomState, "players"> {
  players: StoredGameRoomPlayer[];
}

/** A room member plus the private socket id used for targeted delivery. */
export interface GameRoomServerMember extends GameRoomPlayer {
  socketId: string;
}

/** Result accepted from a game-specific authoritative mutation. */
export type GameRoomServerDecision<T> =
  | { gameState: GameRoomValue; ok: true; value: T }
  | { code: GameRoomErrorCode; message: string; ok: false };

/** Authoritative mutation result plus the sockets present at commit time. */
export interface GameRoomServerResult<T> {
  members?: GameRoomServerMember[];
  playerId?: string;
  result: GameRoomCommandResult;
  value?: T;
}

interface ValidatedCreateRoom {
  gameId: string;
  initialState: GameRoomValue;
  maxPlayers: number;
  player: GameRoomPlayerInput;
  resumeToken?: string;
}

interface ValidationSuccess<T> {
  ok: true;
  value: T;
}

interface ValidationFailure {
  error: string;
  ok: false;
}

export type ValidationResult<T> = ValidationSuccess<T> | ValidationFailure;

/**
 * Stores authoritative multiplayer room snapshots and socket memberships in
 * Redis so every backend instance observes the same state.
 */
@Injectable()
export class GameRoomStore {
  /**
   * Creates the distributed room store.
   * @param redisService - Shared Redis data and locking service
   */
  public constructor(private readonly redisService: RedisService) {}

  /**
   * Creates a room and records the creating socket as its first player.
   * @param payload - Game id, host identity, capacity, and initial game state
   * @param socketId - Socket.IO connection that owns the membership
   * @returns The created room or a validation failure
   */
  public async createRoom(
    payload: CreateGameRoomPayload,
    socketId: string,
  ): Promise<GameRoomCommandResult> {
    if (!payload || typeof payload !== "object") {
      return failure("INVALID_REQUEST", "A room configuration is required.");
    }
    const validated = validateCreateRoomPayload(payload);
    if (!validated.ok) {
      return failure("INVALID_REQUEST", validated.error);
    }

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const roomId = createRoomId();
      const createdRoom = await this.redisService.withLock(
        [roomLockKey(roomId)],
        ROOM_LOCK_DURATION_MS,
        async () => {
          const existing = await this.readStoredRoom(roomId);
          if (existing) {
            return null;
          }

          const now = new Date().toISOString();
          const room: StoredGameRoom = {
            createdAt: now,
            gameId: validated.value.gameId,
            gameState: validated.value.initialState,
            hostPlayerId: validated.value.player.id,
            id: roomId,
            maxPlayers: validated.value.maxPlayers,
            players: [
              {
                ...validated.value.player,
                joinedAt: now,
                resumeToken: validated.value.resumeToken,
                socketId,
              },
            ],
            revision: 0,
            updatedAt: now,
          };

          await this.saveRoom(room);
          await this.addSocketMembership(socketId, roomId);
          return room;
        },
      );

      if (createdRoom) {
        return success(toPublicRoom(createdRoom));
      }
    }

    return failure(
      "INVALID_REQUEST",
      "Could not allocate a room code. Please try again.",
    );
  }

  /**
   * Adds a socket to an existing compatible room or refreshes its reconnecting
   * player membership.
   * @param payload - Room code, expected game id, and public player identity
   * @param socketId - Socket.IO connection joining the room
   * @returns The updated room or a stable room error
   */
  public async joinRoom(
    payload: JoinGameRoomPayload,
    socketId: string,
  ): Promise<GameRoomCommandResult> {
    if (!payload || typeof payload !== "object") {
      return failure(
        "INVALID_REQUEST",
        "Room and player details are required.",
      );
    }
    const roomId = normalizeGameRoomId(payload.roomId);
    const player = validatePlayer(payload.player);
    const gameId = normalizeGameId(payload.gameId);
    const resumeToken = normalizeResumeToken(payload.resumeToken);
    if (!roomId || !player.ok || !gameId) {
      return failure(
        "INVALID_REQUEST",
        player.ok ? "The room or game id is invalid." : player.error,
      );
    }

    return this.redisService.withLock(
      [roomLockKey(roomId)],
      ROOM_LOCK_DURATION_MS,
      async () => {
        const room = await this.readStoredRoom(roomId);
        if (!room) {
          return failure(
            "ROOM_NOT_FOUND",
            "That multiplayer room was not found.",
          );
        }
        if (room.gameId !== gameId) {
          return failure(
            "GAME_MISMATCH",
            "That room belongs to a different game.",
          );
        }

        pruneExpiredDisconnectedPlayers(room);
        const socketPlayer = room.players.find(
          (candidate) =>
            candidate.socketId === socketId && isConnectedRoomPlayer(candidate),
        );
        if (socketPlayer && socketPlayer.id !== player.value.id) {
          return failure(
            "INVALID_REQUEST",
            "This connection already joined the room as another player.",
          );
        }

        const roomWasEmpty = !room.players.some(isConnectedRoomPlayer);
        const existingPlayer = room.players.find(
          (candidate) => candidate.id === player.value.id,
        );
        if (
          existingPlayer &&
          existingPlayer.socketId !== socketId &&
          isConnectedRoomPlayer(existingPlayer) &&
          !canResumeSeat(existingPlayer, resumeToken)
        ) {
          return failure(
            "INVALID_REQUEST",
            "That player is already connected to this room.",
          );
        }
        if (!existingPlayer && room.players.length >= room.maxPlayers) {
          return failure("ROOM_FULL", "That multiplayer room is full.");
        }

        if (existingPlayer) {
          const previousSocketId = existingPlayer.socketId;
          existingPlayer.name = player.value.name;
          existingPlayer.socketId = socketId;
          existingPlayer.resumeToken = resumeToken;
          delete existingPlayer.disconnectedAt;
          await this.removeSocketMembership(previousSocketId, roomId);
        } else {
          room.players.push({
            ...player.value,
            joinedAt: new Date().toISOString(),
            resumeToken,
            socketId,
          });
        }
        if (roomWasEmpty) {
          room.hostPlayerId = player.value.id;
        }

        touchRoom(room);
        await this.saveRoom(room);
        await this.addSocketMembership(socketId, roomId);
        return success(toPublicRoom(room));
      },
    );
  }

  /**
   * Removes the player represented by a socket and transfers host ownership
   * when necessary.
   * @param requestedRoomId - Room code to leave
   * @param socketId - Socket.IO connection leaving the room
   * @returns The remaining room, or `null` when it became empty
   */
  public async leaveRoom(
    requestedRoomId: unknown,
    socketId: string,
  ): Promise<GameRoomCommandResult> {
    const roomId = normalizeGameRoomId(requestedRoomId);
    if (!roomId) {
      return failure("INVALID_REQUEST", "The room id is invalid.");
    }

    return this.removeSocketFromRoom(roomId, socketId, false);
  }

  /**
   * Removes one socket under the room lock, optionally retaining an empty room
   * briefly so its final player can reconnect after a network interruption.
   * @param roomId - Normalized room code
   * @param socketId - Socket.IO connection to remove
   * @param preserveEmptyRoom - Whether to keep an empty reconnectable room
   * @returns The remaining room, or `null` after an explicit final leave
   */
  private async removeSocketFromRoom(
    roomId: string,
    socketId: string,
    preserveEmptyRoom: boolean,
  ): Promise<GameRoomCommandResult> {
    return this.redisService.withLock(
      [roomLockKey(roomId)],
      ROOM_LOCK_DURATION_MS,
      async () => {
        const room = await this.readStoredRoom(roomId);
        if (!room) {
          return failure(
            "ROOM_NOT_FOUND",
            "That multiplayer room was not found.",
          );
        }

        pruneExpiredDisconnectedPlayers(room);
        const playerIndex = room.players.findIndex(
          (candidate) =>
            candidate.socketId === socketId && isConnectedRoomPlayer(candidate),
        );
        if (playerIndex < 0) {
          return failure(
            "NOT_A_MEMBER",
            "This connection is not a member of that room.",
          );
        }

        const leavingPlayer = room.players[playerIndex];
        if (!leavingPlayer) {
          return failure(
            "NOT_A_MEMBER",
            "This connection is not a member of that room.",
          );
        }
        const reserveRosterSeat =
          preserveEmptyRoom &&
          (isActiveDescentRosterPlayer(room, leavingPlayer.id) ||
            isActiveWanderersRosterPlayer(room, leavingPlayer.id));
        if (reserveRosterSeat) {
          leavingPlayer.disconnectedAt = new Date().toISOString();
        } else {
          room.players.splice(playerIndex, 1);
        }

        await this.removeSocketMembership(socketId, roomId);
        const hasConnectedPlayers = room.players.some(isConnectedRoomPlayer);
        if (!hasConnectedPlayers) {
          if (!preserveEmptyRoom) {
            await this.redisService.del(roomStorageKey(roomId));
            return success(null);
          }

          touchRoom(room);
          await this.saveRoom(room, RECONNECT_GRACE_SECONDS);
          return success(toPublicRoom(room));
        }

        if (leavingPlayer.id === room.hostPlayerId) {
          room.hostPlayerId =
            room.players.find(isConnectedRoomPlayer)?.id ?? room.hostPlayerId;
        }
        touchRoom(room);
        await this.saveRoom(room);
        return success(toPublicRoom(room));
      },
    );
  }

  /**
   * Replaces the game-owned state when the caller is a member and has the
   * latest room revision.
   * @param requestedRoomId - Room code to update
   * @param gameState - Complete next game state snapshot
   * @param expectedRevision - Revision the game rendered before its update
   * @param socketId - Socket.IO connection making the update
   * @returns The updated room or a conflict containing the latest snapshot
   */
  public async updateRoomState(
    requestedRoomId: unknown,
    gameState: unknown,
    expectedRevision: unknown,
    socketId: string,
  ): Promise<GameRoomCommandResult> {
    const roomId = normalizeGameRoomId(requestedRoomId);
    const serializedState = validateGameState(gameState);
    if (
      !roomId ||
      !serializedState.ok ||
      typeof expectedRevision !== "number" ||
      !Number.isInteger(expectedRevision)
    ) {
      return failure(
        "INVALID_REQUEST",
        serializedState.ok
          ? "The room id or expected revision is invalid."
          : serializedState.error,
      );
    }

    return this.redisService.withLock(
      [roomLockKey(roomId)],
      ROOM_LOCK_DURATION_MS,
      async () => {
        const room = await this.readStoredRoom(roomId);
        if (!room) {
          return failure(
            "ROOM_NOT_FOUND",
            "That multiplayer room was not found.",
          );
        }
        if (
          !room.players.some(
            (player) =>
              player.socketId === socketId && isConnectedRoomPlayer(player),
          )
        ) {
          return failure(
            "NOT_A_MEMBER",
            "Join the room before updating its game state.",
          );
        }
        if (room.gameId === "crossword-crypt") {
          return failure(
            "INVALID_REQUEST",
            "Crossword Crypt state can only be changed through its authoritative commands.",
          );
        }
        if (room.gameId === DESCENT_GAME_ID) {
          return failure(
            "INVALID_REQUEST",
            "Descent state can only be changed through its authoritative commands.",
          );
        }
        if (room.gameId === WANDERERS_GAME_ID) {
          return failure(
            "INVALID_REQUEST",
            "The Wanderers state can only be changed through its authoritative commands.",
          );
        }
        if (room.revision !== expectedRevision) {
          return failure(
            "REVISION_CONFLICT",
            "The room changed before this update. Apply it again to the latest state.",
            toPublicRoom(room),
          );
        }

        room.gameState = serializedState.value;
        touchRoom(room);
        await this.saveRoom(room);
        await this.addSocketMembership(socketId, roomId);
        return success(toPublicRoom(room));
      },
    );
  }

  /**
   * Runs a game-specific server mutation under the same room lock used by the
   * generic membership framework.
   * @param requestedRoomId - Human-entered room code
   * @param gameId - Game expected to own the room
   * @param socketId - Calling member's socket
   * @param apply - Validates and returns the next public game state
   * @returns Generic acknowledgement and private member delivery metadata
   */
  public async mutateServerRoom<T>(
    requestedRoomId: unknown,
    gameId: string,
    socketId: string,
    apply: (
      room: GameRoomState,
      playerId: string,
      members: readonly GameRoomServerMember[],
    ) => Promise<GameRoomServerDecision<T>>,
  ): Promise<GameRoomServerResult<T>> {
    const roomId = normalizeGameRoomId(requestedRoomId);
    if (!roomId) {
      return { result: failure("INVALID_REQUEST", "The room id is invalid.") };
    }

    return this.redisService.withLock(
      [roomLockKey(roomId)],
      ROOM_LOCK_DURATION_MS,
      async () => {
        const room = await this.readStoredRoom(roomId);
        if (!room) {
          return {
            result: failure(
              "ROOM_NOT_FOUND",
              "That multiplayer room was not found.",
            ),
          };
        }
        if (room.gameId !== gameId) {
          return {
            result: failure(
              "GAME_MISMATCH",
              "That room belongs to a different game.",
            ),
          };
        }
        pruneExpiredDisconnectedPlayers(room);
        const caller = room.players.find(
          (player) =>
            player.socketId === socketId && isConnectedRoomPlayer(player),
        );
        if (!caller) {
          return {
            result: failure(
              "NOT_A_MEMBER",
              "Join the room before sending game commands.",
            ),
          };
        }

        const members: GameRoomServerMember[] = room.players
          .filter(isConnectedRoomPlayer)
          .map(toServerMember);
        const decision = await apply(toPublicRoom(room), caller.id, members);
        if (!decision.ok) {
          return {
            members,
            playerId: caller.id,
            result: failure(
              decision.code,
              decision.message,
              toPublicRoom(room),
            ),
          };
        }
        const validated = validateGameState(decision.gameState);
        if (!validated.ok) {
          return {
            members,
            playerId: caller.id,
            result: failure(
              "INVALID_REQUEST",
              validated.error,
              toPublicRoom(room),
            ),
          };
        }

        room.gameState = validated.value;
        touchRoom(room);
        await this.saveRoom(room);
        return {
          members,
          playerId: caller.id,
          result: success(toPublicRoom(room)),
          value: decision.value,
        };
      },
    );
  }

  /**
   * Looks up the connected member for a socket without acquiring a write lock.
   * Used by high-frequency real-time gateways to authorize commands.
   * @param requestedRoomId - Human-entered room code
   * @param gameId - Game expected to own the room
   * @param socketId - Calling member's socket
   * @returns Normalized room id and member record, or `null` when not a member
   */
  public async findMember(
    requestedRoomId: unknown,
    gameId: string,
    socketId: string,
  ): Promise<{
    hostPlayerId: string;
    member: GameRoomServerMember;
    roomId: string;
  } | null> {
    const roomId = normalizeGameRoomId(requestedRoomId);
    if (!roomId) {
      return null;
    }
    const room = await this.readStoredRoom(roomId);
    if (!room || room.gameId !== gameId) {
      return null;
    }
    const member = room.players.find(
      (player) => player.socketId === socketId && isConnectedRoomPlayer(player),
    );
    if (!member) {
      return null;
    }
    return {
      hostPlayerId: room.hostPlayerId,
      member: toServerMember(member),
      roomId,
    };
  }

  /**
   * Hands host ownership to the calling member when the expected host has
   * stopped responding. A concurrent transfer wins and makes this a no-op.
   * @param requestedRoomId - Human-entered room code
   * @param gameId - Game expected to own the room
   * @param expectedHostId - Host the caller believes has stalled
   * @param socketId - Calling member's socket, which becomes host
   * @returns Updated public room, or `null` when no transfer happened
   */
  public async transferHost(
    requestedRoomId: unknown,
    gameId: string,
    expectedHostId: string,
    socketId: string,
  ): Promise<GameRoomState | null> {
    const roomId = normalizeGameRoomId(requestedRoomId);
    if (!roomId) return null;
    return this.redisService.withLock(
      [roomLockKey(roomId)],
      ROOM_LOCK_DURATION_MS,
      async () => {
        const room = await this.readStoredRoom(roomId);
        if (room?.gameId !== gameId || room.hostPlayerId !== expectedHostId) {
          return null;
        }
        const caller = room.players.find(
          (player) =>
            player.socketId === socketId && isConnectedRoomPlayer(player),
        );
        if (!caller || caller.id === expectedHostId) return null;
        room.hostPlayerId = caller.id;
        touchRoom(room);
        await this.saveRoom(room);
        return toPublicRoom(room);
      },
    );
  }

  /**
   * Checks whether a game room still exists for a game. Rooms are deleted on
   * an explicit final leave.
   * @param requestedRoomId - Human-entered room code
   * @param gameId - Game expected to own the room
   * @returns `false` for missing or mismatched rooms
   */
  public async roomExists(
    requestedRoomId: unknown,
    gameId: string,
  ): Promise<boolean> {
    const roomId = normalizeGameRoomId(requestedRoomId);
    if (!roomId) return false;
    const room = await this.readStoredRoom(roomId);
    return room?.gameId === gameId;
  }

  /**
   * Checks whether a game room currently has any connected members.
   * @param requestedRoomId - Human-entered room code
   * @param gameId - Game expected to own the room
   * @returns `false` for missing, empty, or mismatched rooms
   */
  public async hasConnectedMembers(
    requestedRoomId: unknown,
    gameId: string,
  ): Promise<boolean> {
    const roomId = normalizeGameRoomId(requestedRoomId);
    if (!roomId) return false;
    const room = await this.readStoredRoom(roomId);
    return room?.gameId === gameId && room.players.some(isConnectedRoomPlayer);
  }

  /**
   * Removes a disconnected socket from every room it joined.
   * @param socketId - Disconnected Socket.IO connection
   * @returns Remaining snapshots that callers should broadcast
   */
  public async disconnect(socketId: string): Promise<GameRoomState[]> {
    const roomIds = await this.redisService.smembers(
      socketMembershipKey(socketId),
    );
    const changedRooms: GameRoomState[] = [];

    for (const roomId of roomIds) {
      const result = await this.removeSocketFromRoom(roomId, socketId, true);
      if (result.ok && result.room && result.room.players.length > 0) {
        changedRooms.push(result.room);
      }
    }

    return changedRooms;
  }

  /**
   * Reads and parses one internal room record.
   * @param roomId - Normalized room code
   * @returns Internal room including socket ids, or `null` when absent
   */
  private async readStoredRoom(roomId: string): Promise<StoredGameRoom | null> {
    const serialized = await this.redisService.get(roomStorageKey(roomId));
    if (!serialized) {
      return null;
    }
    return JSON.parse(serialized) as StoredGameRoom;
  }

  /**
   * Persists a room and refreshes its abandoned-room cleanup window.
   * @param room - Internal room snapshot to serialize
   * @param ttlSeconds - Seconds before Redis removes an abandoned room
   * @returns Completion after Redis accepts the snapshot
   */
  private async saveRoom(
    room: StoredGameRoom,
    ttlSeconds = ROOM_TTL_SECONDS,
  ): Promise<void> {
    await this.redisService.set(
      roomStorageKey(room.id),
      JSON.stringify(room),
      ttlSeconds,
    );
  }

  /**
   * Adds a reverse socket-to-room membership used during disconnect cleanup.
   * @param socketId - Socket.IO connection id
   * @param roomId - Normalized room code
   * @returns Completion after the reverse membership is stored
   */
  private async addSocketMembership(
    socketId: string,
    roomId: string,
  ): Promise<void> {
    const key = socketMembershipKey(socketId);
    await this.redisService.sadd(key, roomId);
    await this.redisService.expire(key, ROOM_TTL_SECONDS);
  }

  /**
   * Removes one reverse socket-to-room membership.
   * @param socketId - Socket.IO connection id
   * @param roomId - Normalized room code
   * @returns Completion after the reverse membership is removed
   */
  private async removeSocketMembership(
    socketId: string,
    roomId: string,
  ): Promise<void> {
    await this.redisService.srem(socketMembershipKey(socketId), roomId);
  }
}

/**
 * Builds a successful command acknowledgement.
 * @param room - Current room, or `null` when the room was deleted
 * @returns Successful wire response
 */
function success(room: GameRoomState | null): GameRoomCommandResult {
  return { ok: true, room };
}

/**
 * Builds a failed command acknowledgement with an optional recovery snapshot.
 * @param code - Stable machine-readable error
 * @param message - Player-readable explanation
 * @param room - Latest room when it helps recover from the failure
 * @returns Failed wire response
 */
function failure(
  code: GameRoomErrorCode,
  message: string,
  room?: GameRoomState,
): GameRoomCommandResult {
  const error = { code, message };
  if (room) {
    return { error, ok: false, room };
  }
  return { error, ok: false };
}

/**
 * Copies internal state without exposing Socket.IO connection ids.
 * @param room - Internal room record
 * @returns Public room snapshot safe to broadcast
 */
function toPublicRoom(room: StoredGameRoom): GameRoomState {
  return {
    ...room,
    players: room.players
      .filter(isConnectedRoomPlayer)
      .map(
        ({
          disconnectedAt: _disconnectedAt,
          resumeToken: _resumeToken,
          socketId: _socketId,
          ...player
        }) => player,
      ),
  };
}

/**
 * Copies a stored member for server-side use without its reconnect secrets.
 * @param stored - Internal room member
 * @returns Member identity plus its socket id
 */
function toServerMember(stored: StoredGameRoomPlayer): GameRoomServerMember {
  const {
    disconnectedAt: _disconnectedAt,
    resumeToken: _resumeToken,
    ...member
  } = stored;
  return member;
}

/**
 * Checks whether a joining client owns a seat whose old socket still looks live.
 * After a network drop the server can take seconds to notice the dead socket,
 * and after a restart it never does.
 * @param player - Stored seat being reclaimed
 * @param resumeToken - Secret supplied by the joining client
 * @returns Whether the seat may move to the new socket
 */
function canResumeSeat(
  player: StoredGameRoomPlayer,
  resumeToken: string | undefined,
): boolean {
  return resumeToken !== undefined && player.resumeToken === resumeToken;
}

/**
 * Validates an optional reconnect secret.
 * @param token - Untrusted wire value
 * @returns The token, or `undefined` when missing or malformed
 */
function normalizeResumeToken(token: unknown): string | undefined {
  if (typeof token !== "string") return undefined;
  return token.length >= 16 && token.length <= 128 ? token : undefined;
}

/**
 * Checks whether a stored member currently has a live socket.
 * @param player - Stored room member
 * @returns `false` while a roster seat is reserved for reconnect
 */
function isConnectedRoomPlayer(player: StoredGameRoomPlayer): boolean {
  return player.disconnectedAt === undefined;
}

/**
 * Checks whether a player id belongs to the active Descent match roster.
 * @param room - Stored room and game-owned state
 * @param playerId - Identity whose seat may be reserved
 * @returns Whether disconnect should retain the seat for reconnect
 */
function isActiveDescentRosterPlayer(
  room: StoredGameRoom,
  playerId: string,
): boolean {
  if (room.gameId !== DESCENT_GAME_ID) return false;
  if (typeof room.gameState !== "object" || room.gameState === null) {
    return false;
  }
  const state = room.gameState as { phase?: unknown; roster?: unknown };
  if (state.phase !== "playing" || !Array.isArray(state.roster)) return false;
  return state.roster.some(
    (entry) =>
      typeof entry === "object" &&
      entry !== null &&
      (entry as { id?: unknown }).id === playerId,
  );
}

/**
 * Checks whether a player id belongs to the active Wanderers run roster.
 * @param room - Stored room and game-owned state
 * @param playerId - Identity whose seat may be reserved
 * @returns Whether disconnect should retain the seat for reconnect
 */
function isActiveWanderersRosterPlayer(
  room: StoredGameRoom,
  playerId: string,
): boolean {
  if (room.gameId !== WANDERERS_GAME_ID) return false;
  if (typeof room.gameState !== "object" || room.gameState === null) {
    return false;
  }
  const state = room.gameState as { members?: unknown; phase?: unknown };
  if (
    state.phase !== "playing" ||
    typeof state.members !== "object" ||
    state.members === null
  ) {
    return false;
  }
  return Object.keys(state.members).includes(playerId);
}

/**
 * Drops reconnect reservations after the shared grace period. Connected
 * members and still-reserved roster seats remain untouched.
 * @param room - Stored room to prune in place
 */
function pruneExpiredDisconnectedPlayers(room: StoredGameRoom): void {
  const now = Date.now();
  room.players = room.players.filter((player) => {
    if (player.disconnectedAt === undefined) return true;
    const disconnectedAt = Date.parse(player.disconnectedAt);
    if (!Number.isFinite(disconnectedAt)) return false;
    return now - disconnectedAt < RECONNECT_GRACE_SECONDS * 1_000;
  });
}

/**
 * Advances the room revision and change timestamp.
 * @param room - Internal room being mutated
 * @returns Nothing; the supplied room is updated in place
 */
function touchRoom(room: StoredGameRoom): void {
  room.revision += 1;
  room.updatedAt = new Date().toISOString();
}

/**
 * Validates and normalizes a room creation payload.
 * @param payload - Untrusted room creation command
 * @returns Normalized fields or a validation message
 */
function validateCreateRoomPayload(
  payload: CreateGameRoomPayload,
): ValidationResult<ValidatedCreateRoom> {
  const gameId = normalizeGameId(payload.gameId);
  const player = validatePlayer(payload.player);
  const initialState = validateGameState(payload.initialState);
  const maxPlayers = payload.maxPlayers ?? DEFAULT_MAX_PLAYERS;

  if (!gameId) {
    return { error: "The game id is invalid.", ok: false };
  }
  if (!player.ok) {
    return player;
  }
  if (!initialState.ok) {
    return initialState;
  }
  if (
    !Number.isInteger(maxPlayers) ||
    maxPlayers < 2 ||
    maxPlayers > MAX_PLAYERS
  ) {
    return {
      error: `Room capacity must be between 2 and ${MAX_PLAYERS}.`,
      ok: false,
    };
  }

  // Descent and The Wanderers runs can only start through their authoritative commands.
  let resolvedInitialState = initialState.value;
  if (gameId === DESCENT_GAME_ID) {
    resolvedInitialState =
      createInitialDescentRoomState() as unknown as GameRoomValue;
  } else if (gameId === WANDERERS_GAME_ID) {
    resolvedInitialState =
      createInitialWanderersRoomState() as unknown as GameRoomValue;
  }

  return {
    ok: true,
    value: {
      gameId,
      initialState: resolvedInitialState,
      maxPlayers,
      player: player.value,
      resumeToken: normalizeResumeToken(payload.resumeToken),
    },
  };
}

/**
 * Validates and trims one public player identity.
 * @param player - Untrusted player id and display name
 * @returns Normalized player or a validation message
 */
export function validatePlayer(
  player: GameRoomPlayerInput,
): ValidationResult<GameRoomPlayerInput> {
  const id = typeof player?.id === "string" ? player.id.trim() : "";
  const name = typeof player?.name === "string" ? player.name.trim() : "";
  if (id.length < 1 || id.length > 128) {
    return {
      error: "Player ids must be between 1 and 128 characters.",
      ok: false,
    };
  }
  if (name.length < 1 || name.length > 40) {
    return {
      error: "Player names must be between 1 and 40 characters.",
      ok: false,
    };
  }
  return { ok: true, value: { id, name } };
}

/**
 * Serializes and bounds a game snapshot before it enters Redis.
 * @param gameState - Untrusted game-owned state
 * @returns JSON-safe cloned state or a validation message
 */
function validateGameState(
  gameState: unknown,
): ValidationResult<GameRoomValue> {
  try {
    const serialized = JSON.stringify(gameState);
    if (serialized === undefined) {
      return { error: "Game state must be JSON serializable.", ok: false };
    }
    if (Buffer.byteLength(serialized, "utf8") > MAX_GAME_STATE_BYTES) {
      return {
        error: `Game state cannot exceed ${MAX_GAME_STATE_BYTES} bytes.`,
        ok: false,
      };
    }
    return { ok: true, value: JSON.parse(serialized) as GameRoomValue };
  } catch {
    return { error: "Game state must be JSON serializable.", ok: false };
  }
}

/**
 * Normalizes a game id or rejects ids unsuitable for durable routing.
 * @param gameId - Untrusted game identifier
 * @returns Lowercase game id, or `null` when invalid
 */
function normalizeGameId(gameId: unknown): string | null {
  if (typeof gameId !== "string") {
    return null;
  }
  const normalized = gameId.trim().toLowerCase();
  return /^[a-z0-9][a-z0-9-_]{0,63}$/.test(normalized) ? normalized : null;
}

/**
 * Generates a memorable shareable room code in `ADJECTIVE-NOUN-NN` format.
 * @returns Memorable room code with a two-digit number from 10 through 99
 */
function createRoomId(): string {
  const adjective = ROOM_ID_ADJECTIVES[randomInt(ROOM_ID_ADJECTIVES.length)];
  const noun = ROOM_ID_NOUNS[randomInt(ROOM_ID_NOUNS.length)];
  const number = randomInt(10, 100);
  return `${adjective}-${noun}-${number}`;
}

/**
 * Returns the Redis key containing one room snapshot.
 * @param roomId - Normalized room code
 * @returns Redis data key
 */
function roomStorageKey(roomId: string): string {
  return `game-room:${roomId}`;
}

/**
 * Returns the Redlock resource for one room mutation.
 * @param roomId - Normalized room code
 * @returns Distributed lock resource
 */
function roomLockKey(roomId: string): string {
  return `lock:game-room:${roomId}`;
}

/**
 * Returns the Redis set tracking rooms joined by one socket.
 * @param socketId - Socket.IO connection id
 * @returns Redis reverse-membership key
 */
function socketMembershipKey(socketId: string): string {
  return `game-room:socket:${socketId}`;
}
