import { randomBytes } from "node:crypto";
import { Injectable, Logger, type OnModuleDestroy } from "@nestjs/common";
import {
  type GameRoomState,
  type GameRoomValue,
  getWanderersCoopSpawn,
  isFinitePoint,
  normalizeGameRoomId,
  WANDERERS_COOP_MAX_VISUALS_CHARS,
  WANDERERS_GAME_ID,
  WANDERERS_MAX_PLAYERS,
  type WanderersAdminActionPayload,
  type WanderersCommandAck,
  type WanderersCompactSnapshot,
  type WanderersCoopFrameBroadcast,
  type WanderersCoopPlayerState,
  type WanderersCoopSyncPayload,
  type WanderersCoopWorldCheckpoint,
  type WanderersDeltaFrame,
  type WanderersPoint,
  type WanderersRequestSyncPayload,
  type WanderersRunMode,
  type WanderersServerRoomState,
  type WanderersStartRunPayload,
  type WanderersSubmitCommandPayload,
} from "@resync-game-framework/api";
import { GameRoomStore } from "./game-room.store";
import {
  createCompactSnapshot,
  createInitialWanderersRoomState,
  createWanderersRunState,
  ensureActorInRun,
  executeWanderersCommand,
  fullRestoreParty,
  handleEquipRecipe,
  hydrateWanderersCombatState,
  isLabMutationAllowed,
  markActorDisconnected,
  measureSerializedBytes,
  sanitizeContentReleasePin,
  spawnEnemy,
  stepWanderersTick,
  syncCompactRoomState,
  validateContentReleaseCompatibility,
  WANDERERS_FIXED_TICK_SECONDS,
  WANDERERS_MAX_SNAPSHOT_BYTES,
  type WanderersCombatState,
  type WanderersCreditLedger,
} from "./wanderers-combat.engine";

const TICK_INTERVAL_MS = Math.round(WANDERERS_FIXED_TICK_SECONDS * 1_000);
const MEMBERSHIP_CHECK_MS = 5_000;
const EMPTY_ROOM_CLEANUP_MS = 60_000;
/** Co-op frames arrive ~70/s per full room, so membership reads are briefly cached. */
const COOP_AUTH_CACHE_MS = 1_000;
/** Sanity limit only; clients own collision with the actual world bounds. */
const COOP_MAX_COORDINATE = 512;
const COOP_CHECKPOINT_INTERVAL_MS = 2_000;
/** A host silent for this long loses world authority to an active teammate. */
const COOP_HOST_STALL_MS = 5_000;
/** How long a Tower vote waits for a dropped player, who is often just reloading. */
const TOWER_VOTE_RECONNECT_MS = 10_000;
/** Older ticks inside this window are reordered packets; larger gaps are restarts. */
const COOP_STALE_TICK_WINDOW = 64;

type CoopFrameAuth = Awaited<ReturnType<GameRoomStore["findMember"]>>;

/** Broadcast callbacks registered by `WanderersRoomGateway`. */
export interface WanderersRoomBroadcaster {
  emitCoopFrame?: (
    roomId: string,
    frame: WanderersCoopFrameBroadcast,
    excludeSocketId?: string,
  ) => void;
  emitDelta: (roomId: string, delta: WanderersDeltaFrame) => void;
  emitSnapshot: (roomId: string, snapshot: WanderersCompactSnapshot) => void;
}

interface ActiveWanderersRoom {
  /** When each dropped player disconnected. */
  droppedAt: Map<string, number>;
  checkingMembership: boolean;
  checkpointInFlight: boolean;
  cleanupTimer: ReturnType<typeof setTimeout> | null;
  coopPlayers: Map<string, WanderersCoopPlayerState>;
  coopWorld: WanderersCoopWorldCheckpoint | null;
  emptySince: number | null;
  hostTransferInFlight: boolean;
  lastCheckpointAt: number;
  lastPersistedPhase: WanderersServerRoomState["phase"];
  lastWorldAt: number;
  nextMembershipCheckAt: number;
  roomId: string;
  socketToPlayerId: Map<string, string>;
  state: WanderersCombatState;
  timer: ReturnType<typeof setInterval> | null;
}

/**
 * Authoritative multiplayer combat and room state coordinator for The Wanderers.
 * Delegates room membership, codes, capacity, host transfer, and Redis locks to
 * `GameRoomStore` while owning run generation, command deduplication, combat
 * ticks, elemental reactions, downed/revive guards, wipe, and victory.
 */
/**
 * Keeps a player's skill IDs small and well formed.
 * @param skillIds - Untrusted IDs from the client
 * @returns Up to 8 IDs, or `undefined` when there are none
 */
function sanitizeCoopSkillIds(skillIds: unknown): string[] | undefined {
  if (!Array.isArray(skillIds)) return undefined;
  const ids = skillIds
    .filter((id): id is string => typeof id === "string" && id.length <= 64)
    .slice(0, 8);
  return ids.length > 0 ? ids : undefined;
}

/**
 * Drops a visual snapshot that is malformed or too large to relay every frame.
 * @param visuals - Untrusted snapshot from the client
 * @returns The snapshot, or `undefined` when it must not be relayed
 */
function sanitizeCoopVisuals(
  visuals: unknown,
): Record<string, unknown> | undefined {
  if (!visuals || typeof visuals !== "object" || Array.isArray(visuals)) {
    return undefined;
  }
  return JSON.stringify(visuals).length <= WANDERERS_COOP_MAX_VISUALS_CHARS
    ? (visuals as Record<string, unknown>)
    : undefined;
}

@Injectable()
export class WanderersRoomService implements OnModuleDestroy {
  private readonly logger = new Logger(WanderersRoomService.name);
  private readonly rooms = new Map<string, ActiveWanderersRoom>();
  private readonly coopAuthCache = new Map<
    string,
    { auth: Promise<CoopFrameAuth>; expiresAt: number }
  >();
  private autoTickEnabled = true;
  private broadcaster: WanderersRoomBroadcaster | null = null;
  private emptyRoomCleanupMs = EMPTY_ROOM_CLEANUP_MS;

  /**
   * Creates the authoritative Wanderers room service.
   * @param gameRoomStore - Shared Redis-backed room membership and lock store
   */
  public constructor(private readonly gameRoomStore: GameRoomStore) {}

  /**
   * Registers the Socket.IO broadcaster owned by `WanderersRoomGateway`.
   * @param broadcaster - Callbacks publishing compact deltas and recovery snapshots
   */
  public setBroadcaster(broadcaster: WanderersRoomBroadcaster): void {
    this.broadcaster = broadcaster;
  }

  /**
   * Enables or disables automatic wall-clock room tick timers.
   * Useful for deterministic headless tests that call `stepRoomTick` directly.
   * @param enabled - Whether newly started rooms schedule `setInterval` ticks
   */
  public setAutoTickEnabled(enabled: boolean): void {
    this.autoTickEnabled = enabled;
    if (!enabled) {
      for (const entry of this.rooms.values()) {
        this.stopRoomTimer(entry);
      }
    }
  }

  /**
   * Configures the idle/empty room eviction delay used for cleanup timers.
   * Primarily used by deterministic unit tests to avoid waiting 60s.
   * @param ms - Cleanup delay in milliseconds (clamped to `>= 1`)
   */
  public setEmptyRoomCleanupMs(ms: number): void {
    this.emptyRoomCleanupMs = Math.max(1, Math.floor(ms));
  }

  /** Stops all active room timers on NestJS shutdown. */
  public onModuleDestroy(): void {
    for (const entry of this.rooms.values()) {
      this.stopRoomTimer(entry);
      this.clearCleanupTimer(entry);
    }
    this.rooms.clear();
    this.coopAuthCache.clear();
  }

  /**
   * Starts or restarts a seeded authoritative Wanderers co-op run (host only).
   * @param payload - Room code, optional seed, and explicit lab mutation flag
   * @param socketId - Calling host socket ID
   * @returns Acknowledgement containing updated room and initial recovery snapshot
   */
  public async startRun(
    payload: WanderersStartRunPayload,
    socketId: string,
  ): Promise<WanderersCommandAck> {
    if (!payload || typeof payload !== "object") {
      return failAck("INVALID_REQUEST", "A start-run payload is required.");
    }
    const parsedPin = sanitizeContentReleasePin(payload.contentReleasePin);
    if (!parsedPin.ok) {
      return failAck(parsedPin.code, parsedPin.reason);
    }
    const seed =
      typeof payload.seed === "number" && Number.isFinite(payload.seed)
        ? Math.floor(Math.abs(payload.seed)) >>> 0 || 1
        : randomBytes(4).readUInt32BE(0) || 1;
    const allowLabMutations = payload.allowLabMutations === true;
    const mode: WanderersRunMode =
      payload.mode === "coop-wilds" ? "coop-wilds" : "arena";

    const mutation = await this.gameRoomStore.mutateServerRoom<{
      snapshot: WanderersCompactSnapshot;
      state: WanderersCombatState;
    }>(
      payload.roomId,
      WANDERERS_GAME_ID,
      socketId,
      async (room, playerId, members) => {
        if (room.hostPlayerId !== playerId) {
          return {
            code: "INVALID_REQUEST",
            message: "Only the room host can start or restart a run.",
            ok: false,
          };
        }
        if (members.length > WANDERERS_MAX_PLAYERS) {
          return {
            code: "ROOM_FULL",
            message: `Wanderers rooms support at most ${WANDERERS_MAX_PLAYERS} players.`,
            ok: false,
          };
        }

        const existingEntry = this.rooms.get(room.id);
        const previousRoomState =
          existingEntry?.state.roomState ?? readRoomState(room.gameState);
        const runNonce = (previousRoomState?.runNonce ?? 0) + 1;
        const runId = `run-${room.id}-${runNonce}-${randomBytes(4).toString("hex")}`;

        const nextState = createWanderersRunState({
          allowLabMutations,
          contentReleasePin: parsedPin.pin,
          initialZone: payload.initialZone,
          mode,
          players: members.map((member) => ({
            id: member.id,
            name: member.name,
          })),
          runId,
          runNonce,
          seed,
        });
        const snapshot = createCompactSnapshot(nextState);
        if (measureSerializedBytes(snapshot) >= WANDERERS_MAX_SNAPSHOT_BYTES) {
          return {
            code: "INVALID_REQUEST",
            message: "Initial run snapshot exceeded the 64 KiB budget.",
            ok: false,
          };
        }

        return {
          gameState: nextState.roomState as unknown as GameRoomValue,
          ok: true,
          value: { snapshot, state: nextState },
        };
      },
    );

    if (!mutation.result.ok || !mutation.result.room || !mutation.value) {
      return {
        error: mutation.result.ok
          ? { code: "INVALID_REQUEST", message: "Could not start run." }
          : mutation.result.error,
        ok: false,
        room: mutation.result.room as
          | GameRoomState<WanderersServerRoomState>
          | undefined,
      };
    }

    const room = mutation.result
      .room as unknown as GameRoomState<WanderersServerRoomState>;
    const entry = this.registerActiveRoom(
      room.id,
      mutation.value.state,
      mutation.members ?? [],
    );
    this.startRoomTimerIfEnabled(entry);
    this.broadcaster?.emitSnapshot(room.id, mutation.value.snapshot);

    return {
      ok: true,
      room,
      snapshot: mutation.value.snapshot,
    };
  }

  /**
   * Validates, deduplicates, and executes one sequenced player combat intent.
   * Rejects non-members, stale `runId` commands, spoofed `actorId` values,
   * downed player actions, and unauthorized lab recipes.
   * @param payload - Room code, expected `runId`, and sequenced combat command
   * @param socketId - Calling member's socket ID
   * @returns Command ack with delta frame or deduplication flag
   */
  public async submitCommand(
    payload: WanderersSubmitCommandPayload,
    socketId: string,
  ): Promise<WanderersCommandAck> {
    if (!payload || typeof payload !== "object") {
      return failAck(
        "INVALID_REQUEST",
        "A combat command payload is required.",
      );
    }
    const auth = await this.gameRoomStore.findMember(
      payload.roomId,
      WANDERERS_GAME_ID,
      socketId,
    );
    if (!auth) {
      return failAck(
        "NOT_A_MEMBER",
        "Join the room before sending combat commands.",
      );
    }

    const entry = await this.ensureRoomEntry(auth.roomId, socketId);
    if (!entry) {
      return failAck(
        "INVALID_REQUEST",
        "No active Wanderers run exists for this room.",
      );
    }

    entry.emptySince = null;
    this.clearCleanupTimer(entry);
    entry.socketToPlayerId.set(socketId, auth.member.id);

    const activeRunId = entry.state.roomState.runId;
    if (!activeRunId || payload.runId !== activeRunId) {
      return {
        error: {
          code: "REVISION_CONFLICT",
          message: "Stale runId rejected. Request a sync snapshot to recover.",
        },
        ok: false,
      };
    }

    const admitted = ensureActorInRun(entry.state, {
      id: auth.member.id,
      name: auth.member.name,
    });
    if (!admitted) {
      return failAck("ROOM_FULL", "The active Wanderers run roster is full.");
    }

    const connectedMemberCount = this.getConnectedActorCount(entry);
    const execution = executeWanderersCommand(
      entry.state,
      auth.member.id,
      payload.command,
      connectedMemberCount,
    );

    if (execution.deduplicated) {
      return {
        deduplicated: true,
        delta: execution.delta,
        ok: true,
      };
    }

    if (!execution.accepted) {
      if (execution.delta && execution.delta.events.length > 0) {
        this.broadcaster?.emitDelta(entry.roomId, execution.delta);
      }
      return failAck(
        execution.rejectedCode ?? "INVALID_REQUEST",
        execution.rejectedReason ?? "Command rejected.",
      );
    }

    let persistedRoom: GameRoomState<WanderersServerRoomState> | undefined;
    let recoverySnapshot: WanderersCompactSnapshot | undefined;
    if (execution.persistCheckpoint) {
      const persisted = await this.persistCheckpoint(entry, socketId);
      if (persisted) {
        persistedRoom = persisted;
      }
      recoverySnapshot = createCompactSnapshot(entry.state);
    }

    if (execution.delta) {
      this.broadcaster?.emitDelta(entry.roomId, execution.delta);
    }
    if (recoverySnapshot) {
      this.broadcaster?.emitSnapshot(entry.roomId, recoverySnapshot);
    }
    if (entry.state.roomState.phase !== "playing") {
      this.stopRoomTimer(entry);
      this.scheduleCleanupTimer(entry);
    }

    return {
      deduplicated: false,
      delta: execution.delta,
      ok: true,
      room: persistedRoom,
      snapshot: recoverySnapshot,
    };
  }

  /**
   * Executes an explicit lab/admin action.
   * Restricted strictly to solo rooms or rooms where `allowLabMutations === true`.
   * @param payload - Room code, active `runId`, and requested admin action
   * @param socketId - Calling member's socket ID
   * @returns Command ack with updated snapshot, or authorization error
   */
  public async adminAction(
    payload: WanderersAdminActionPayload,
    socketId: string,
  ): Promise<WanderersCommandAck> {
    if (!payload || typeof payload !== "object" || !payload.action) {
      return failAck("INVALID_REQUEST", "An admin action payload is required.");
    }
    const auth = await this.gameRoomStore.findMember(
      payload.roomId,
      WANDERERS_GAME_ID,
      socketId,
    );
    if (!auth) {
      return failAck(
        "NOT_A_MEMBER",
        "Join the room before sending admin actions.",
      );
    }

    const entry = await this.ensureRoomEntry(auth.roomId, socketId);
    if (!entry) {
      return failAck(
        "INVALID_REQUEST",
        "No active Wanderers run exists for this room.",
      );
    }

    if (
      !entry.state.roomState.runId ||
      payload.runId !== entry.state.roomState.runId
    ) {
      return failAck(
        "REVISION_CONFLICT",
        "Stale runId rejected for admin action.",
      );
    }

    const connectedCount = this.getConnectedActorCount(entry);
    if (!isLabMutationAllowed(entry.state, connectedCount)) {
      return failAck(
        "INVALID_REQUEST",
        "Admin/lab mutations are restricted to solo rooms or rooms with allowLabMutations enabled.",
      );
    }

    const action = payload.action;
    if (action.kind === "full-restore") {
      fullRestoreParty(entry.state);
      if (entry.state.roomState.phase === "playing") {
        this.clearCleanupTimer(entry);
        this.startRoomTimerIfEnabled(entry);
      }
    } else if (action.kind === "spawn-enemy") {
      const spawned = spawnEnemy(
        entry.state,
        action.enemyKind,
        action.position,
        action.isAlpha === true,
      );
      if (!spawned) {
        return failAck(
          "INVALID_REQUEST",
          "Could not spawn enemy (invalid kind/position or enemy cap reached).",
        );
      }
    } else if (action.kind === "equip-slot") {
      const actor = entry.state.actors[auth.member.id];
      if (!actor) {
        return failAck("INVALID_REQUEST", "Player is not in the run roster.");
      }
      const equipError = handleEquipRecipe(
        actor,
        action.slotIndex,
        action.recipe,
        true,
      );
      if (equipError) {
        return failAck("INVALID_REQUEST", equipError);
      }
      syncCompactRoomState(entry.state);
    } else {
      return failAck("INVALID_REQUEST", "Unknown admin action.");
    }

    const snapshot = createCompactSnapshot(entry.state);
    if (measureSerializedBytes(snapshot) >= WANDERERS_MAX_SNAPSHOT_BYTES) {
      return failAck(
        "INVALID_REQUEST",
        "Updated snapshot exceeded the 64 KiB budget.",
      );
    }

    const persistedRoom = await this.persistCheckpoint(entry, socketId);
    this.broadcaster?.emitSnapshot(entry.roomId, snapshot);
    return {
      ok: true,
      room: persistedRoom,
      snapshot,
    };
  }

  /**
   * Returns an immediate compact recovery snapshot for a joining, late-joining,
   * or reconnecting room member. Reconnecting players keep their prior HP,
   * downed status, cooldowns, and `lastProcessedSeq`.
   * @param payload - Room code and optional last seen tick
   * @param socketId - Requesting member's socket ID
   * @returns Recovery snapshot ack
   */
  public async requestSync(
    payload: WanderersRequestSyncPayload,
    socketId: string,
  ): Promise<WanderersCommandAck> {
    if (!payload || typeof payload !== "object") {
      return failAck("INVALID_REQUEST", "A sync payload is required.");
    }
    const auth = await this.gameRoomStore.findMember(
      payload.roomId,
      WANDERERS_GAME_ID,
      socketId,
    );
    if (!auth) {
      return failAck(
        "NOT_A_MEMBER",
        "Join the room before requesting a sync snapshot.",
      );
    }

    const entry = await this.ensureRoomEntry(auth.roomId, socketId);
    if (!entry) {
      return failAck(
        "INVALID_REQUEST",
        "No active Wanderers run exists for this room.",
      );
    }

    const compatibility = validateContentReleaseCompatibility(
      entry.state.roomState.contentReleasePin,
      payload.contentReleasePin,
    );
    if (!compatibility.compatible) {
      return failAck(
        compatibility.code ?? "REVISION_CONFLICT",
        compatibility.reason ??
          "Client content release pin is incompatible with this room.",
      );
    }

    entry.emptySince = null;
    this.clearCleanupTimer(entry);
    entry.socketToPlayerId.set(socketId, auth.member.id);

    const admitted = admitRoomMember(entry, auth.member);
    if (!admitted) {
      return failAck("ROOM_FULL", "The active Wanderers run roster is full.");
    }

    if (entry.state.roomState.phase === "playing") {
      this.startRoomTimerIfEnabled(entry);
    } else {
      this.stopRoomTimer(entry);
      this.scheduleCleanupTimer(entry);
    }
    const snapshot = this.buildRecoverySnapshot(entry);
    // Wilds peers already share live frames; replaying recovery state to the
    // whole party would make everyone hitch whenever one player reconnects.
    if (entry.state.roomState.mode !== "coop-wilds") {
      this.broadcaster?.emitSnapshot(entry.roomId, snapshot);
    }
    return {
      ok: true,
      snapshot,
    };
  }

  /**
   * Validates and relays a full-Wilds co-op synchronization frame (`coop-wilds` mode).
   * Enforces room membership, `runId` freshness, non-spoofed `player.id`, host-only
   * `world` checkpoints, `< 64 KiB` payload limits, and authoritative party-wipe rules.
   * @param payload - Local player state, optional events, and optional host world checkpoint
   * @param socketId - Calling member's socket ID
   * @returns Command ack (and broadcasts `wanderersCoopFrame` to peers)
   */
  public async syncCoopFrame(
    payload: WanderersCoopSyncPayload,
    socketId: string,
  ): Promise<WanderersCommandAck> {
    if (!payload || typeof payload !== "object" || !payload.player) {
      return failAck("INVALID_REQUEST", "A co-op sync payload is required.");
    }
    const needsSizeCheck =
      Boolean(payload.world) ||
      (Array.isArray(payload.events) && payload.events.length > 4);
    if (
      needsSizeCheck &&
      measureSerializedBytes(payload) >= WANDERERS_MAX_SNAPSHOT_BYTES
    ) {
      return failAck(
        "INVALID_REQUEST",
        "Co-op sync payload exceeded the 64 KiB budget.",
      );
    }
    const auth = await this.findCoopFrameMember(payload.roomId, socketId);
    if (!auth) {
      return failAck(
        "NOT_A_MEMBER",
        "Join the room before syncing co-op state.",
      );
    }

    const entry = await this.ensureRoomEntry(auth.roomId, socketId);
    if (!entry) {
      return failAck(
        "INVALID_REQUEST",
        "No active Wanderers run exists for this room.",
      );
    }

    entry.emptySince = null;
    this.clearCleanupTimer(entry);
    entry.socketToPlayerId.set(socketId, auth.member.id);

    const activeRunId = entry.state.roomState.runId;
    if (!activeRunId || payload.runId !== activeRunId) {
      return failAck(
        "REVISION_CONFLICT",
        "Stale runId rejected. Request a sync snapshot to recover.",
      );
    }
    if (payload.player.id !== auth.member.id) {
      return failAck("INVALID_REQUEST", "Cannot spoof another player's state.");
    }

    const admitted = admitRoomMember(entry, auth.member);
    if (!admitted) {
      return failAck("ROOM_FULL", "The active Wanderers run roster is full.");
    }

    // Frames already in flight when the party enters the Tower still carry Haven
    // Town coordinates, which land inside Frostspire Reach. Never store or relay
    // them; the snapshot moves a client that missed the transition.
    if (payload.zone !== entry.state.roomState.zone) {
      return { ok: true, snapshot: this.buildRecoverySnapshot(entry) };
    }
    const clampedPos = readCoopPosition(payload.player.position);
    if (!clampedPos) {
      return failAck("INVALID_REQUEST", "Co-op position must be finite.");
    }
    const sanitizedEchoes = Array.isArray(payload.player.echoes)
      ? payload.player.echoes
          .slice(0, 12)
          .filter(
            (echo) =>
              echo &&
              typeof echo.id === "string" &&
              (echo.affinity === "ember" ||
                echo.affinity === "frost" ||
                echo.affinity === "verdant") &&
              Number.isFinite(echo.position?.x) &&
              Number.isFinite(echo.position?.y) &&
              Number.isFinite(echo.remainingSeconds) &&
              echo.remainingSeconds > 0,
          )
      : undefined;
    const sanitizedPlayer: WanderersCoopPlayerState = {
      ...payload.player,
      ...(sanitizedEchoes && sanitizedEchoes.length > 0
        ? { echoes: sanitizedEchoes }
        : { echoes: undefined }),
      characterScale: Number.isFinite(payload.player.characterScale)
        ? Math.min(4, Math.max(0.25, payload.player.characterScale ?? 1))
        : undefined,
      facing: payload.player.facing === -1 ? -1 : 1,
      health: Math.max(0, Number(payload.player.health) || 0),
      id: auth.member.id,
      level: Math.max(
        1,
        Math.min(99, Math.round(Number(payload.player.level) || 1)),
      ),
      mana: Math.max(0, Number(payload.player.mana) || 0),
      maxHealth: Math.max(1, Number(payload.player.maxHealth) || 100),
      maxMana: Math.max(1, Number(payload.player.maxMana) || 100),
      name: auth.member.name,
      position: clampedPos,
      reviveProgress: Math.max(
        0,
        Math.min(1, Number(payload.player.reviveProgress) || 0),
      ),
      sentAtMs: Number.isFinite(payload.player.sentAtMs)
        ? payload.player.sentAtMs
        : undefined,
      skillIds: sanitizeCoopSkillIds(payload.player.skillIds),
      status: payload.player.status === "downed" ? "downed" : "alive",
      velocity: {
        x: Math.max(-40, Math.min(40, Number(payload.player.velocity?.x) || 0)),
        y: Math.max(-40, Math.min(40, Number(payload.player.velocity?.y) || 0)),
      },
      visuals: sanitizeCoopVisuals(payload.player.visuals),
      ...(payload.player.visualsKeep && !payload.player.visuals
        ? { visualsKeep: true }
        : { visualsKeep: undefined }),
    };
    // Effects are momentary: relay them, but keep them out of recovery snapshots.
    entry.coopPlayers.set(auth.member.id, {
      ...sanitizedPlayer,
      echoes: undefined,
      visuals: undefined,
      visualsKeep: undefined,
    });

    const actor = entry.state.actors[auth.member.id];
    if (actor) {
      actor.connected = true;
      actor.facing = sanitizedPlayer.facing;
      actor.health = sanitizedPlayer.health;
      actor.maxHealth = sanitizedPlayer.maxHealth;
      actor.mana = sanitizedPlayer.mana;
      actor.maxMana = sanitizedPlayer.maxMana;
      actor.level = sanitizedPlayer.level;
      actor.position = clampedPos;
      actor.status = sanitizedPlayer.status;
      actor.downedReviveProgress = sanitizedPlayer.reviveProgress;
    }

    const rawEvents = Array.isArray(payload.events)
      ? payload.events.slice(0, 48)
      : [];
    const acceptedEvents: typeof rawEvents = [];
    const callerActor = entry.state.actors[auth.member.id];
    for (const ev of rawEvents) {
      if (ev.kind === "player-revived") {
        // Reject self-revives, revives while wiped, or revives sent by a downed player.
        if (
          entry.state.roomState.phase !== "playing" ||
          ev.reviverId !== auth.member.id ||
          ev.targetPlayerId === auth.member.id ||
          callerActor?.status === "downed"
        ) {
          continue;
        }
        const revivedActor = entry.state.actors[ev.targetPlayerId];
        if (revivedActor?.status !== "downed") {
          continue;
        }
        revivedActor.status = "alive";
        revivedActor.downedReviveProgress = 0;
        revivedActor.health = Math.max(
          revivedActor.health,
          Math.round(revivedActor.maxHealth * 0.6),
        );
        const revivedCoop = entry.coopPlayers.get(ev.targetPlayerId);
        if (revivedCoop) {
          entry.coopPlayers.set(ev.targetPlayerId, {
            ...revivedCoop,
            health: Math.max(
              revivedCoop.health,
              Math.round(revivedCoop.maxHealth * 0.6),
            ),
            reviveProgress: 0,
            status: "alive",
          });
        }
      } else if (ev.kind === "tower-vote") {
        if (
          entry.state.roomState.phase !== "playing" ||
          entry.state.roomState.zone !== "home" ||
          ev.actorId !== auth.member.id
        ) {
          continue;
        }
        const votes = new Set(entry.state.roomState.towerVotePlayerIds ?? []);
        if (ev.vote === "enter") {
          votes.add(auth.member.id);
        } else {
          votes.delete(auth.member.id);
        }
        entry.state.roomState.towerVotePlayerIds = [...votes].sort();
      }
      acceptedEvents.push(ev);
    }

    const transitionedToWilds = reconcileCoopTowerVotes(entry);

    // Only accept authoritative world checkpoints from the current room host
    // once the party has entered the Tower (`zone !== "home"`).
    let acceptedWorld: WanderersCoopWorldCheckpoint | undefined;
    const now = Date.now();
    if (
      payload.world &&
      entry.state.roomState.zone !== "home" &&
      auth.hostPlayerId === auth.member.id &&
      !isStaleCoopWorld(entry.coopWorld, payload.world, auth.member.id)
    ) {
      entry.lastWorldAt = now;
      const sanitizedEncounterIds = Array.isArray(
        payload.world.defeatedEncounterIds,
      )
        ? payload.world.defeatedEncounterIds
            .filter(
              (id): id is string => typeof id === "string" && id.length > 0,
            )
            .slice(-128)
        : undefined;
      const sanitizedOpenedDoorIds = Array.isArray(payload.world.openedDoorIds)
        ? payload.world.openedDoorIds
            .filter(
              (id): id is string => typeof id === "string" && id.length > 0,
            )
            .slice(-256)
        : undefined;
      acceptedWorld = {
        ...payload.world,
        collectedPickupIds: (payload.world.collectedPickupIds ?? []).slice(
          -1024,
        ),
        defeatedEncounterIds: sanitizedEncounterIds,
        defeatedEnemyIds: (payload.world.defeatedEnemyIds ?? []).slice(-1024),
        droppedPickups: (payload.world.droppedPickups ?? []).slice(-128),
        enemies: (payload.world.enemies ?? []).slice(0, 512),
        enemyHazards: payload.world.enemyHazards?.slice(0, 64),
        enemyProjectiles: (payload.world.enemyProjectiles ?? []).slice(0, 64),
        hostId: auth.member.id,
        openedDoorIds: sanitizedOpenedDoorIds,
        spawnedEnemies: payload.world.spawnedEnemies?.slice(0, 64),
      };
      entry.coopWorld = mergeCoopWorld(entry.coopWorld, acceptedWorld);
      entry.state.bossDefeated = Boolean(acceptedWorld.bossDefeated);
      if (!acceptedWorld.partial) {
        entry.state.defeatedEnemyIdSet = new Set(
          acceptedWorld.defeatedEnemyIds,
        );
        entry.state.roomState.defeatedEnemyIds = [
          ...acceptedWorld.defeatedEnemyIds,
        ];
      }
      entry.state.roomState.tick = Math.max(
        entry.state.roomState.tick,
        acceptedWorld.tick,
      );
      if (
        acceptedWorld.bossDefeated &&
        entry.state.roomState.phase === "playing"
      ) {
        entry.state.roomState.phase = "victory";
      }
    }

    // Party wipes ONLY when every connected actor in the run is downed.
    const connectedActors = Object.values(entry.state.actors).filter(
      (candidate) => candidate.connected,
    );
    if (
      entry.state.roomState.phase === "playing" &&
      connectedActors.length > 0 &&
      connectedActors.every((candidate) => candidate.status === "downed")
    ) {
      entry.state.roomState.phase = "wiped";
    }

    const effectivePlayer =
      transitionedToWilds && actor
        ? {
            ...sanitizedPlayer,
            position: { ...actor.position },
            velocity: { x: 0, y: 0 },
          }
        : sanitizedPlayer;

    // Relay before touching Redis: awaiting a checkpoint first would let later
    // frames overtake this one and rewind teammates and enemies.
    const broadcastFrame: WanderersCoopFrameBroadcast = {
      events: acceptedEvents,
      partySize: entry.state.roomState.partySize,
      phase: entry.state.roomState.phase,
      player: effectivePlayer,
      roomId: entry.roomId,
      runId: activeRunId,
      towerVotePlayerIds: entry.state.roomState.towerVotePlayerIds,
      world: acceptedWorld,
      zone: entry.state.roomState.zone,
    };
    this.broadcaster?.emitCoopFrame?.(entry.roomId, broadcastFrame, socketId);

    if (
      transitionedToWilds ||
      entry.state.roomState.phase !== entry.lastPersistedPhase
    ) {
      const previousPhase = entry.lastPersistedPhase;
      entry.lastPersistedPhase = entry.state.roomState.phase;
      entry.lastCheckpointAt = now;
      const room = await this.persistCoopCheckpoint(entry, socketId);
      if (!room) {
        entry.lastPersistedPhase = previousPhase;
      }
      const recoverySnapshot = transitionedToWilds
        ? this.buildRecoverySnapshot(entry)
        : undefined;
      if (recoverySnapshot) {
        this.broadcaster?.emitSnapshot(entry.roomId, recoverySnapshot);
      }
      return {
        ok: true,
        room,
        snapshot: recoverySnapshot,
      };
    }

    if (
      auth.hostPlayerId !== auth.member.id &&
      entry.state.roomState.phase === "playing" &&
      entry.state.roomState.zone !== "home" &&
      now - entry.lastWorldAt >= COOP_HOST_STALL_MS
    ) {
      const room = await this.replaceStalledHost(
        entry,
        auth.hostPlayerId,
        socketId,
      );
      return { ok: true, room };
    }

    if (now - entry.lastCheckpointAt >= COOP_CHECKPOINT_INTERVAL_MS) {
      entry.lastCheckpointAt = now;
      void this.persistCoopCheckpoint(entry, socketId);
    }
    return { ok: true };
  }

  /**
   * Resolves the member behind a co-op frame, sharing one Redis read per socket
   * per second instead of parsing the stored room for every frame.
   * @param roomId - Untrusted room code
   * @param socketId - Calling member's socket
   * @returns Membership details, or `null` when the socket is not a member
   */
  private findCoopFrameMember(
    roomId: unknown,
    socketId: string,
  ): Promise<CoopFrameAuth> {
    const normalized = normalizeGameRoomId(roomId);
    if (!normalized) {
      return Promise.resolve(null);
    }
    const now = Date.now();
    const key = `${normalized}:${socketId}`;
    const cached = this.coopAuthCache.get(key);
    if (cached && cached.expiresAt > now) {
      return cached.auth;
    }
    const auth = this.gameRoomStore
      .findMember(normalized, WANDERERS_GAME_ID, socketId)
      .then(
        (member) => {
          if (!member) this.coopAuthCache.delete(key);
          return member;
        },
        (error: unknown) => {
          this.coopAuthCache.delete(key);
          throw error;
        },
      );
    this.coopAuthCache.set(key, { auth, expiresAt: now + COOP_AUTH_CACHE_MS });
    return auth;
  }

  /**
   * Drops cached membership after a room's roster or host changes.
   * @param roomId - Normalized room code
   */
  private invalidateCoopAuth(roomId: string): void {
    for (const key of this.coopAuthCache.keys()) {
      if (key.startsWith(`${roomId}:`)) this.coopAuthCache.delete(key);
    }
  }

  /**
   * Saves one co-op checkpoint at a time; failures are logged and retried by a
   * later frame instead of rejecting live gameplay.
   * @param entry - Active room to save
   * @param socketId - Connected member used to authorize the write
   * @returns Saved room, or `undefined` when skipped or failed
   */
  private async persistCoopCheckpoint(
    entry: ActiveWanderersRoom,
    socketId: string,
  ): Promise<GameRoomState<WanderersServerRoomState> | undefined> {
    if (entry.checkpointInFlight) return undefined;
    entry.checkpointInFlight = true;
    try {
      return await this.persistCheckpoint(entry, socketId);
    } catch (error) {
      this.logger.warn(
        `Co-op checkpoint failed for room ${entry.roomId}: ${String(error)}`,
      );
      return undefined;
    } finally {
      entry.checkpointInFlight = false;
    }
  }

  /**
   * Moves world authority to an active teammate when the host stops simulating
   * (suspended laptop, crashed tab), so enemies do not stay frozen.
   * @param entry - Active room whose host went silent
   * @param stalledHostId - Host being replaced
   * @param socketId - Active member taking over
   * @returns Updated room, or `undefined` when no transfer happened
   */
  private async replaceStalledHost(
    entry: ActiveWanderersRoom,
    stalledHostId: string,
    socketId: string,
  ): Promise<GameRoomState<WanderersServerRoomState> | undefined> {
    if (entry.hostTransferInFlight) return undefined;
    entry.hostTransferInFlight = true;
    try {
      const room = await this.gameRoomStore.transferHost(
        entry.roomId,
        WANDERERS_GAME_ID,
        stalledHostId,
        socketId,
      );
      entry.lastWorldAt = Date.now();
      this.invalidateCoopAuth(entry.roomId);
      return (room ?? undefined) as
        | GameRoomState<WanderersServerRoomState>
        | undefined;
    } catch (error) {
      this.logger.warn(
        `Host transfer failed for room ${entry.roomId}: ${String(error)}`,
      );
      return undefined;
    } finally {
      entry.hostTransferInFlight = false;
    }
  }

  /**
   * Advances one active room by a single clamped simulation tick and broadcasts
   * any resulting delta or periodic recovery snapshot.
   * @param roomId - Room code to step
   * @param dtSeconds - Elapsed simulation step in seconds
   * @returns Produced delta/snapshot or `null` when room is missing/inactive
   */
  public async stepRoomTick(
    roomId: string,
    dtSeconds = WANDERERS_FIXED_TICK_SECONDS,
  ): Promise<{
    delta: WanderersDeltaFrame | null;
    snapshot: WanderersCompactSnapshot | null;
  } | null> {
    const normalizedRoomId = normalizeGameRoomId(roomId);
    if (!normalizedRoomId) {
      return null;
    }
    const entry = this.rooms.get(normalizedRoomId);
    if (!entry) {
      return null;
    }

    const result = stepWanderersTick(entry.state, dtSeconds);
    if (result.delta) {
      this.broadcaster?.emitDelta(entry.roomId, result.delta);
    }
    if (result.emitSnapshot && result.snapshot) {
      this.broadcaster?.emitSnapshot(entry.roomId, result.snapshot);
    }
    if (result.persistCheckpoint) {
      const anySocketId = entry.socketToPlayerId.keys().next().value;
      if (typeof anySocketId === "string") {
        await this.persistCheckpoint(entry, anySocketId);
      }
    }
    if (entry.state.roomState.phase !== "playing") {
      this.stopRoomTimer(entry);
      this.scheduleCleanupTimer(entry);
    }
    return { delta: result.delta, snapshot: result.snapshot };
  }

  /**
   * Marks a disconnected socket's actor offline while preserving downed state,
   * HP, and sequence history for reconnect recovery. Stops ticking empty rooms.
   * @param socketId - Disconnected Socket.IO connection ID
   */
  public async handleDisconnect(socketId: string): Promise<void> {
    for (const [roomId, entry] of this.rooms.entries()) {
      const playerId = entry.socketToPlayerId.get(socketId);
      if (!playerId) {
        continue;
      }
      entry.socketToPlayerId.delete(socketId);
      this.invalidateCoopAuth(roomId);
      const stillConnectedElsewhere = [
        ...entry.socketToPlayerId.values(),
      ].includes(playerId);
      if (!stillConnectedElsewhere) {
        markActorDisconnected(entry.state, playerId);
        entry.droppedAt.set(playerId, Date.now());
        if (reconcileCoopTowerVotes(entry)) {
          this.broadcaster?.emitSnapshot(
            roomId,
            this.buildRecoverySnapshot(entry),
          );
        }
      }
      if (entry.socketToPlayerId.size === 0) {
        entry.emptySince = Date.now();
        this.stopRoomTimer(entry);
        const exists = await this.gameRoomStore.roomExists(
          roomId,
          WANDERERS_GAME_ID,
        );
        if (!exists) {
          this.clearCleanupTimer(entry);
          this.rooms.delete(roomId);
        } else {
          this.scheduleCleanupTimer(entry);
        }
      }
    }
  }

  /**
   * Drops cached co-op membership metadata (names, host, socket mapping) after
   * a room roster mutation such as joining, renaming, or disconnecting.
   * @param roomId - Room code whose membership changed
   */
  public handleMembershipChanged(roomId: string): void {
    const normalizedRoomId = normalizeGameRoomId(roomId);
    if (!normalizedRoomId) {
      return;
    }
    this.invalidateCoopAuth(normalizedRoomId);
  }

  /**
   * Marks a disconnected socket's actor offline immediately so co-op party-wipe
   * detection does not wait for a living teammate that already dropped.
   * @param roomId - Room code affected by the disconnect
   * @param socketId - Disconnected socket ID
   */
  public handleMemberDisconnect(roomId: string, socketId: string): void {
    const normalizedRoomId = normalizeGameRoomId(roomId);
    if (!normalizedRoomId) {
      return;
    }
    this.invalidateCoopAuth(normalizedRoomId);
    const entry = this.rooms.get(normalizedRoomId);
    if (!entry) {
      return;
    }
    const playerId = entry.socketToPlayerId.get(socketId);
    entry.socketToPlayerId.delete(socketId);
    if (!playerId) {
      return;
    }
    markActorDisconnected(entry.state, playerId);
    entry.droppedAt.set(playerId, Date.now());
    if (reconcileCoopTowerVotes(entry)) {
      this.broadcaster?.emitSnapshot(
        normalizedRoomId,
        this.buildRecoverySnapshot(entry),
      );
    }
    // Keep the saved seat & coopPlayers record intact for reconnect grace.
    const connected = Object.values(entry.state.actors).filter(
      (candidate) => candidate.connected,
    );
    if (connected.length === 0) {
      entry.emptySince = entry.emptySince ?? Date.now();
      this.scheduleCleanupTimer(entry);
    }
  }

  /**
   * Cleans up in-memory state immediately when the final member explicitly leaves
   * a room (or removes the socket mapping while keeping active allies playing).
   * @param roomId - Room code being left
   * @param socketId - Leaving member's socket ID
   */
  public async handleExplicitLeave(
    roomId: string,
    socketId: string,
  ): Promise<void> {
    const normalizedRoomId = normalizeGameRoomId(roomId);
    if (!normalizedRoomId) {
      return;
    }
    this.invalidateCoopAuth(normalizedRoomId);
    const entry = this.rooms.get(normalizedRoomId);
    if (!entry) {
      return;
    }
    const playerId = entry.socketToPlayerId.get(socketId);
    entry.socketToPlayerId.delete(socketId);
    if (playerId) {
      markActorDisconnected(entry.state, playerId);
      if (entry.state.roomState.mode === "coop-wilds") {
        delete entry.state.actors[playerId];
        entry.coopPlayers.delete(playerId);
      }
    }

    const hasMembers = await this.gameRoomStore.hasConnectedMembers(
      normalizedRoomId,
      WANDERERS_GAME_ID,
    );
    if (!hasMembers) {
      this.stopRoomTimer(entry);
      this.clearCleanupTimer(entry);
      this.rooms.delete(normalizedRoomId);
    }
  }

  /**
   * Returns whether an in-memory authoritative combat entry is currently held
   * for the specified room code.
   * @param roomId - Room code to inspect
   * @returns `true` if active in memory
   */
  public hasActiveRoom(roomId: string): boolean {
    const normalized = normalizeGameRoomId(roomId);
    return normalized ? this.rooms.has(normalized) : false;
  }

  /**
   * Returns the current authoritative credit ledger for a room (read-only snapshot).
   * @param roomId - Room code to inspect
   * @returns Deep-copied credit ledger, or `null` if room is absent
   */
  public getCreditLedger(roomId: string): WanderersCreditLedger | null {
    const normalized = normalizeGameRoomId(roomId);
    if (!normalized) return null;
    const entry = this.rooms.get(normalized);
    if (!entry) return null;
    return JSON.parse(
      JSON.stringify(entry.state.credits),
    ) as WanderersCreditLedger;
  }

  /**
   * Returns the authoritative compact snapshot for a room if loaded.
   * @param roomId - Room code to inspect
   * @returns Recovery snapshot or `null` when absent
   */
  public getCompactSnapshot(roomId: string): WanderersCompactSnapshot | null {
    const normalized = normalizeGameRoomId(roomId);
    if (!normalized) return null;
    const entry = this.rooms.get(normalized);
    if (!entry) return null;
    return this.buildRecoverySnapshot(entry);
  }

  private buildRecoverySnapshot(
    entry: ActiveWanderersRoom,
  ): WanderersCompactSnapshot {
    const base = createCompactSnapshot(entry.state);
    if (entry.state.roomState.mode !== "coop-wilds") {
      return base;
    }
    const coopPlayers: Record<string, WanderersCoopPlayerState> = {};
    for (const [id, pState] of entry.coopPlayers.entries()) {
      coopPlayers[id] = pState;
    }
    return {
      ...base,
      coopPlayers,
      coopWorld: entry.coopWorld ?? undefined,
    };
  }

  private registerActiveRoom(
    roomId: string,
    state: WanderersCombatState,
    members: ReadonlyArray<{ id: string; socketId: string }>,
  ): ActiveWanderersRoom {
    const previous = this.rooms.get(roomId);
    if (previous) {
      this.stopRoomTimer(previous);
      this.clearCleanupTimer(previous);
    }
    const socketToPlayerId = new Map<string, string>();
    for (const member of members) {
      socketToPlayerId.set(member.socketId, member.id);
    }
    this.invalidateCoopAuth(roomId);
    const entry: ActiveWanderersRoom = {
      checkingMembership: false,
      checkpointInFlight: false,
      cleanupTimer: null,
      coopPlayers: new Map(),
      coopWorld: null,
      droppedAt: new Map(),
      emptySince: null,
      hostTransferInFlight: false,
      lastCheckpointAt: 0,
      lastPersistedPhase: state.roomState.phase,
      lastWorldAt: Date.now(),
      nextMembershipCheckAt: Date.now() + MEMBERSHIP_CHECK_MS,
      roomId,
      socketToPlayerId,
      state,
      timer: null,
    };
    this.rooms.set(roomId, entry);
    return entry;
  }

  private async ensureRoomEntry(
    roomId: string,
    socketId: string,
  ): Promise<ActiveWanderersRoom | null> {
    const existing = this.rooms.get(roomId);
    if (existing) {
      return existing;
    }

    const loaded =
      await this.gameRoomStore.mutateServerRoom<WanderersCombatState>(
        roomId,
        WANDERERS_GAME_ID,
        socketId,
        async (room) => {
          const stored = readRoomState(room.gameState);
          if (!stored?.runId) {
            return {
              code: "INVALID_REQUEST",
              message: "No active Wanderers run has been started in this room.",
              ok: false,
            };
          }
          return {
            gameState: stored as unknown as GameRoomValue,
            ok: true,
            value: hydrateWanderersCombatState(stored),
          };
        },
      );

    if (!loaded.result.ok || !loaded.value) {
      return null;
    }
    const connectedIds = new Set(
      (loaded.members ?? []).map((member) => member.id),
    );
    for (const actor of Object.values(loaded.value.actors)) {
      actor.connected = connectedIds.has(actor.id);
    }
    return this.registerActiveRoom(roomId, loaded.value, loaded.members ?? []);
  }

  private async persistCheckpoint(
    entry: ActiveWanderersRoom,
    socketId: string,
  ): Promise<GameRoomState<WanderersServerRoomState> | undefined> {
    syncCompactRoomState(entry.state);
    const bytes = measureSerializedBytes(entry.state.roomState);
    if (bytes >= WANDERERS_MAX_SNAPSHOT_BYTES) {
      this.logger.warn(
        `Skipping Wanderers checkpoint for room ${entry.roomId}: state size ${bytes} exceeds ${WANDERERS_MAX_SNAPSHOT_BYTES} bytes.`,
      );
      return undefined;
    }
    const saved = await this.gameRoomStore.mutateServerRoom(
      entry.roomId,
      WANDERERS_GAME_ID,
      socketId,
      async () => ({
        gameState: entry.state.roomState as unknown as GameRoomValue,
        ok: true,
        value: true,
      }),
    );
    if (!saved.result.ok || !saved.result.room) {
      return undefined;
    }
    return saved.result
      .room as unknown as GameRoomState<WanderersServerRoomState>;
  }

  private getConnectedActorCount(entry: ActiveWanderersRoom): number {
    return Object.values(entry.state.actors).filter((actor) => actor.connected)
      .length;
  }

  private startRoomTimerIfEnabled(entry: ActiveWanderersRoom): void {
    if (!this.autoTickEnabled || entry.timer !== null) {
      return;
    }
    if (entry.state.roomState.mode === "coop-wilds") {
      return;
    }
    if (entry.state.roomState.phase !== "playing") {
      return;
    }
    entry.timer = setInterval(() => {
      this.onIntervalTick(entry).catch((error: unknown) => {
        // A transient Redis failure must not become an unhandled rejection.
        this.logger.warn(
          `Tick failed for room ${entry.roomId}: ${String(error)}`,
        );
      });
    }, TICK_INTERVAL_MS);
  }

  private stopRoomTimer(entry: ActiveWanderersRoom): void {
    if (entry.timer !== null) {
      clearInterval(entry.timer);
      entry.timer = null;
    }
  }

  private scheduleCleanupTimer(entry: ActiveWanderersRoom): void {
    this.clearCleanupTimer(entry);
    const timer = setTimeout(() => {
      this.cleanupExpiredRoom(entry).catch((error: unknown) => {
        this.logger.warn(
          `Cleanup failed for room ${entry.roomId}: ${String(error)}`,
        );
        this.scheduleCleanupTimer(entry);
      });
    }, this.emptyRoomCleanupMs);
    timer.unref?.();
    entry.cleanupTimer = timer;
  }

  private clearCleanupTimer(entry: ActiveWanderersRoom): void {
    if (entry.cleanupTimer !== null) {
      clearTimeout(entry.cleanupTimer);
      entry.cleanupTimer = null;
    }
  }

  private async cleanupExpiredRoom(entry: ActiveWanderersRoom): Promise<void> {
    entry.cleanupTimer = null;
    if (this.rooms.get(entry.roomId) !== entry) {
      return;
    }
    const hasMembers = await this.gameRoomStore.hasConnectedMembers(
      entry.roomId,
      WANDERERS_GAME_ID,
    );
    if (!hasMembers) {
      this.stopRoomTimer(entry);
      this.rooms.delete(entry.roomId);
      return;
    }
    if (entry.state.roomState.phase !== "playing") {
      this.scheduleCleanupTimer(entry);
    }
  }

  private async onIntervalTick(entry: ActiveWanderersRoom): Promise<void> {
    const now = Date.now();
    if (
      entry.emptySince !== null &&
      now - entry.emptySince >= this.emptyRoomCleanupMs
    ) {
      this.stopRoomTimer(entry);
      this.clearCleanupTimer(entry);
      this.rooms.delete(entry.roomId);
      return;
    }

    if (!entry.checkingMembership && now >= entry.nextMembershipCheckAt) {
      entry.checkingMembership = true;
      entry.nextMembershipCheckAt = now + MEMBERSHIP_CHECK_MS;
      try {
        const hasMembers = await this.gameRoomStore.hasConnectedMembers(
          entry.roomId,
          WANDERERS_GAME_ID,
        );
        if (!hasMembers) {
          entry.emptySince = entry.emptySince ?? now;
          this.stopRoomTimer(entry);
          const exists = await this.gameRoomStore.roomExists(
            entry.roomId,
            WANDERERS_GAME_ID,
          );
          if (!exists) {
            this.clearCleanupTimer(entry);
            this.rooms.delete(entry.roomId);
          } else {
            this.scheduleCleanupTimer(entry);
          }
          return;
        }
        entry.emptySince = null;
        this.clearCleanupTimer(entry);
      } finally {
        entry.checkingMembership = false;
      }
    }

    if (entry.state.roomState.phase !== "playing") {
      this.stopRoomTimer(entry);
      this.scheduleCleanupTimer(entry);
      return;
    }

    await this.stepRoomTick(entry.roomId, WANDERERS_FIXED_TICK_SECONDS);
  }
}

/**
 * Reads an untrusted position. A malformed one is refused rather than replaced
 * with `(0, 0)`, which is a real place inside Frostspire Reach.
 * @param value - Wire value
 * @returns Position within the sanity limit, or `null` when malformed
 */
function readCoopPosition(value: unknown): WanderersPoint | null {
  if (!isFinitePoint(value)) return null;
  const clamp = (coordinate: number) =>
    Math.max(-COOP_MAX_COORDINATE, Math.min(COOP_MAX_COORDINATE, coordinate));
  return { x: clamp(value.x), y: clamp(value.y) };
}

/**
 * Adds a verified room member to the run. Room membership already enforces
 * capacity, so in the Wilds a full roster means an offline player's seat has
 * expired and can be reused.
 * @param entry - Active room
 * @param member - Member verified by the room store
 * @returns Whether the member is part of the run
 */
function admitRoomMember(
  entry: ActiveWanderersRoom,
  member: { id: string; name: string },
): boolean {
  const player = { id: member.id, name: member.name };
  if (ensureActorInRun(entry.state, player)) return true;
  if (entry.state.roomState.mode !== "coop-wilds") return false;
  const offline = Object.values(entry.state.actors).find(
    (actor) => !actor.connected,
  );
  if (!offline) return false;
  delete entry.state.actors[offline.id];
  entry.coopPlayers.delete(offline.id);
  return ensureActorInRun(entry.state, player);
}

/**
 * Detects a world checkpoint that arrived after a newer one from the same host.
 * @param current - Latest stored world, if any
 * @param incoming - Untrusted world from the current host
 * @param hostId - Verified id of the current host
 * @returns Whether the incoming world should be ignored
 */
function isStaleCoopWorld(
  current: WanderersCoopWorldCheckpoint | null,
  incoming: WanderersCoopWorldCheckpoint,
  hostId: string,
): boolean {
  if (current?.hostId !== hostId) return false;
  return (
    incoming.tick <= current.tick &&
    current.tick - incoming.tick < COOP_STALE_TICK_WINDOW
  );
}

/**
 * Folds a host checkpoint into the stored world used for recovery snapshots.
 * @param current - Latest stored world, if any
 * @param incoming - Accepted full or partial checkpoint
 * @returns Complete world for joining and reconnecting players
 */
function mergeCoopWorld(
  current: WanderersCoopWorldCheckpoint | null,
  incoming: WanderersCoopWorldCheckpoint,
): WanderersCoopWorldCheckpoint {
  if (!incoming.partial || !current) return incoming;
  const enemies = new Map(current.enemies.map((enemy) => [enemy.id, enemy]));
  for (const enemy of incoming.enemies) enemies.set(enemy.id, enemy);
  const spawned = new Map(
    (current.spawnedEnemies ?? []).map((enemy) => [enemy.id, enemy]),
  );
  for (const enemy of incoming.spawnedEnemies ?? []) {
    spawned.set(enemy.id, enemy);
  }
  const mergedDefeatedEncounterIds = Array.from(
    new Set([
      ...(current.defeatedEncounterIds ?? []),
      ...(incoming.defeatedEncounterIds ?? []),
    ]),
  ).slice(-128);
  const mergedOpenedDoorIds = Array.from(
    new Set([
      ...(current.openedDoorIds ?? []),
      ...(incoming.openedDoorIds ?? []),
    ]),
  ).slice(-256);
  return {
    ...incoming,
    collectedPickupIds: current.collectedPickupIds,
    defeatedEncounterIds:
      mergedDefeatedEncounterIds.length > 0
        ? mergedDefeatedEncounterIds
        : undefined,
    defeatedEnemyIds: current.defeatedEnemyIds,
    droppedPickups: current.droppedPickups,
    enemies: [...enemies.values()].slice(0, 512),
    enemyHazards: current.enemyHazards,
    openedDoorIds:
      mergedOpenedDoorIds.length > 0 ? mergedOpenedDoorIds : undefined,
    // A partial stored before any full checkpoint must stay partial.
    partial: current.partial,
    spawnedEnemies: [...spawned.values()].slice(-64),
  };
}

/**
 * Prunes disconnected actors from `towerVotePlayerIds` while a `coop-wilds`
 * room is in Haven Town (`zone === "home"`), and transitions the entire room
 * into the Tower (`zone = "wilds"`) once every connected player has agreed.
 * @param entry - Active room entry
 * @returns `true` when this reconciliation transitioned the room into `"wilds"`
 */
function reconcileCoopTowerVotes(entry: ActiveWanderersRoom): boolean {
  const rs = entry.state.roomState;
  if (
    rs.mode !== "coop-wilds" ||
    rs.phase !== "playing" ||
    rs.zone !== "home"
  ) {
    return false;
  }
  const connectedIds = Object.values(entry.state.actors)
    .filter((actor) => actor.connected)
    .map((actor) => actor.id);
  const connectedSet = new Set(connectedIds);
  const validVotes = (rs.towerVotePlayerIds ?? [])
    .filter((id) => connectedSet.has(id))
    .sort();
  rs.towerVotePlayerIds = validVotes;

  // Entering now would leave a reloading player behind and seed the Tower for
  // too few players. Anyone who really left stops counting after the wait.
  const now = Date.now();
  const isAwaitingPlayer = Object.values(entry.state.actors).some(
    (actor) =>
      !actor.connected &&
      now - (entry.droppedAt.get(actor.id) ?? 0) < TOWER_VOTE_RECONNECT_MS,
  );
  if (isAwaitingPlayer) return false;

  if (
    connectedIds.length > 0 &&
    validVotes.length === connectedIds.length &&
    connectedIds.every((id) => validVotes.includes(id))
  ) {
    rs.zone = "wilds";
    rs.partySize = connectedIds.length;
    rs.towerVotePlayerIds = [];
    // Reset actor & live Haven Town coordinates to Sanctum so no town (0, y)
    // coordinate ever leaks into the Tower's Frostspire Reach region.
    Object.values(entry.state.actors).forEach((actor, seatIndex) => {
      actor.position = getWanderersCoopSpawn("wilds", seatIndex);
    });
    entry.coopPlayers.clear();
    entry.coopWorld = null;
    entry.lastWorldAt = Date.now();
    return true;
  }
  return false;
}

function readRoomState(value: unknown): WanderersServerRoomState | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const candidate = value as Partial<WanderersServerRoomState>;
  if (
    typeof candidate.phase !== "string" ||
    typeof candidate.seed !== "number" ||
    typeof candidate.tick !== "number" ||
    !Array.isArray(candidate.enemies) ||
    !candidate.members ||
    typeof candidate.members !== "object"
  ) {
    return null;
  }
  const base = createInitialWanderersRoomState(
    candidate.seed,
    candidate.allowLabMutations === true,
    candidate.contentReleasePin,
  );
  const merged: WanderersServerRoomState = {
    ...base,
    ...candidate,
  };
  // Rooms saved before zones existed were always inside the Tower.
  if (merged.mode === "coop-wilds") merged.zone ??= "wilds";
  if (base.contentReleasePin) {
    merged.contentReleasePin = base.contentReleasePin;
  } else {
    delete merged.contentReleasePin;
  }
  return merged;
}

function failAck(
  code:
    | "GAME_MISMATCH"
    | "INVALID_REQUEST"
    | "NOT_A_MEMBER"
    | "REVISION_CONFLICT"
    | "ROOM_FULL"
    | "ROOM_NOT_FOUND",
  message: string,
): WanderersCommandAck {
  return {
    error: { code, message },
    ok: false,
  };
}
