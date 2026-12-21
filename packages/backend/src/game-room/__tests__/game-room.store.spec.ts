import { beforeEach, describe, expect, test } from "bun:test";
import {
  type CreateGameRoomPayload,
  type GameRoomCommandResult,
  type GameRoomState,
  normalizeGameRoomId,
} from "@resync-game-framework/api";
import { MockRedisService } from "../../infra/redis/__tests__/mockRedis.module";
import type { RedisService } from "../../infra/redis/redis.service";
import { GameRoomStore } from "../game-room.store";

const host = { id: "player-host", name: "Host" };
const guest = { id: "player-guest", name: "Guest" };

/**
 * Returns a valid room creation payload with overridable fields.
 * @param overrides - Creation fields to replace
 * @returns Valid room command payload
 */
function createPayload(
  overrides: Partial<CreateGameRoomPayload> = {},
): CreateGameRoomPayload {
  return {
    gameId: "test-game",
    initialState: { turn: 0 },
    maxPlayers: 2,
    player: host,
    ...overrides,
  };
}

/**
 * Extracts the room from a successful command for concise assertions.
 * @param result - Room command acknowledgement
 * @returns Non-null room or throws when the command failed
 */
function successfulRoom(result: GameRoomCommandResult): GameRoomState {
  if (!result.ok || !result.room) {
    throw new Error("Expected a successful room command");
  }
  return result.room;
}

describe("GameRoomStore", () => {
  let redis: MockRedisService;
  let store: GameRoomStore;

  beforeEach(() => {
    redis = new MockRedisService();
    store = new GameRoomStore(redis as unknown as RedisService);
  });

  test("creates a host-owned room with a shareable code", async () => {
    const room = successfulRoom(
      await store.createRoom(createPayload(), "socket-host"),
    );

    expect(/^[A-Z]{2,12}-[A-Z]{2,12}-\d{2}$/.test(room.id)).toBe(true);
    expect(normalizeGameRoomId(room.id)).toBe(room.id);
    expect(room.gameId).toBe("test-game");
    expect(room.hostPlayerId).toBe(host.id);
    expect(room.players).toEqual([{ ...host, joinedAt: room.createdAt }]);
    expect(room.gameState).toEqual({ turn: 0 });
    expect(room.revision).toBe(0);
  });

  test("returns a stable error for malformed wire payloads", async () => {
    const malformed = await store.createRoom(
      undefined as unknown as CreateGameRoomPayload,
      "socket-host",
    );

    expect(malformed.ok).toBe(false);
    if (!malformed.ok) {
      expect(malformed.error.code).toBe("INVALID_REQUEST");
    }
  });

  test("joins players, enforces capacity, and rejects other games", async () => {
    const created = successfulRoom(
      await store.createRoom(createPayload(), "socket-host"),
    );
    const joined = successfulRoom(
      await store.joinRoom(
        { gameId: "test-game", player: guest, roomId: created.id },
        "socket-guest",
      ),
    );

    expect(joined.players.map((player) => player.id)).toEqual([
      host.id,
      guest.id,
    ]);
    expect(joined.revision).toBe(1);

    const full = await store.joinRoom(
      {
        gameId: "test-game",
        player: { id: "third", name: "Third" },
        roomId: created.id,
      },
      "socket-third",
    );
    expect(full.ok).toBe(false);
    if (!full.ok) {
      expect(full.error.code).toBe("ROOM_FULL");
    }

    const mismatch = await store.joinRoom(
      { gameId: "other-game", player: guest, roomId: created.id },
      "socket-other",
    );
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) {
      expect(mismatch.error.code).toBe("GAME_MISMATCH");
    }
  });

  test("does not let another live socket impersonate a room player", async () => {
    const created = successfulRoom(
      await store.createRoom(createPayload(), "socket-host"),
    );

    const duplicate = await store.joinRoom(
      { gameId: created.gameId, player: host, roomId: created.id },
      "socket-impostor",
    );

    expect(duplicate.ok).toBe(false);
    if (!duplicate.ok) {
      expect(duplicate.error.code).toBe("INVALID_REQUEST");
    }
  });

  test("updates snapshots and returns the latest room on a stale revision", async () => {
    const created = successfulRoom(
      await store.createRoom(createPayload(), "socket-host"),
    );
    const updated = successfulRoom(
      await store.updateRoomState(
        created.id,
        { turn: 1 },
        created.revision,
        "socket-host",
      ),
    );

    expect(updated.gameState).toEqual({ turn: 1 });
    expect(updated.revision).toBe(1);

    const conflict = await store.updateRoomState(
      created.id,
      { turn: 2 },
      created.revision,
      "socket-host",
    );
    expect(conflict.ok).toBe(false);
    if (!conflict.ok) {
      expect(conflict.error.code).toBe("REVISION_CONFLICT");
      expect(conflict.room?.gameState).toEqual({ turn: 1 });
    }
  });

  test("keeps Descent lobby and match state server-authoritative", async () => {
    const created = successfulRoom(
      await store.createRoom(
        createPayload({
          gameId: "descent",
          initialState: {
            matchId: "forged-match",
            phase: "playing",
            roster: [],
            seed: 1,
          },
        }),
        "socket-host",
      ),
    );
    expect(created.gameState).toEqual({
      mapId: "ashen_crucible",
      matchId: null,
      phase: "lobby",
      roster: [],
      seed: null,
      startedAt: null,
    });

    const overwritten = await store.updateRoomState(
      created.id,
      { matchId: "forged-match", phase: "playing", roster: [], seed: 2 },
      created.revision,
      "socket-host",
    );
    expect(overwritten.ok).toBe(false);

    const joined = successfulRoom(
      await store.joinRoom(
        { gameId: "descent", player: guest, roomId: created.id },
        "socket-guest",
      ),
    );
    expect(joined.gameState).toEqual({
      mapId: "ashen_crucible",
      matchId: null,
      phase: "lobby",
      roster: [],
      seed: null,
      startedAt: null,
    });
  });

  test("reserves active Descent roster seats through reconnect grace", async () => {
    const created = successfulRoom(
      await store.createRoom(
        createPayload({ gameId: "descent" }),
        "socket-host",
      ),
    );
    await store.joinRoom(
      { gameId: "descent", player: guest, roomId: created.id },
      "socket-guest",
    );
    await store.mutateServerRoom(
      created.id,
      "descent",
      "socket-host",
      async (room) => ({
        gameState: {
          mapId: "ashen_crucible",
          matchId: "match-1",
          phase: "playing",
          roster: room.players.map((player, slotIndex) => ({
            color: "#fff",
            colorIndex: slotIndex,
            id: player.id,
            name: player.name,
            slotIndex,
          })),
          seed: 1,
          startedAt: new Date().toISOString(),
        },
        ok: true,
        value: null,
      }),
    );

    const changed = await store.disconnect("socket-guest");
    expect(changed[0]?.players.map((player) => player.id)).toEqual([host.id]);
    expect(
      await store.findMember(created.id, "descent", "socket-guest"),
    ).toBeNull();

    const full = await store.joinRoom(
      {
        gameId: "descent",
        player: { id: "third", name: "Third" },
        roomId: created.id,
      },
      "socket-third",
    );
    expect(full.ok).toBe(false);
    if (!full.ok) expect(full.error.code).toBe("ROOM_FULL");

    const rejoined = successfulRoom(
      await store.joinRoom(
        { gameId: "descent", player: guest, roomId: created.id },
        "socket-guest-new",
      ),
    );
    expect(rejoined.players.map((player) => player.id)).toEqual([
      host.id,
      guest.id,
    ]);

    await store.disconnect("socket-guest-new");
    const stored = JSON.parse(
      (await redis.get(`game-room:${created.id}`)) ?? "{}",
    ) as {
      players: { disconnectedAt?: string; id: string }[];
    };
    const reserved = stored.players.find((player) => player.id === guest.id);
    if (!reserved) throw new Error("Expected a reserved roster seat");
    reserved.disconnectedAt = new Date(Date.now() - 61_000).toISOString();
    await redis.set(`game-room:${created.id}`, JSON.stringify(stored));

    const afterExpiry = successfulRoom(
      await store.joinRoom(
        {
          gameId: "descent",
          player: { id: "third", name: "Third" },
          roomId: created.id,
        },
        "socket-third",
      ),
    );
    expect(afterExpiry.players.map((player) => player.id)).toContain("third");
  });

  test("keeps The Wanderers lobby and run state server-authoritative", async () => {
    const created = successfulRoom(
      await store.createRoom(
        createPayload({
          gameId: "the-wanderers",
          initialState: {
            allowLabMutations: true,
            defeatedEnemyIds: ["enemy-1-1"],
            enemies: [],
            members: {
              [host.id]: {
                downedReviveProgress: 0,
                facing: 1,
                health: 999,
                id: host.id,
                lastProcessedSeq: 0,
                level: 99,
                mana: 999,
                maxHealth: 999,
                maxMana: 999,
                name: host.name,
                position: { x: 0, y: 0 },
                status: "alive",
              },
            },
            phase: "playing",
            runId: "forged-run",
            runNonce: 9,
            seed: 42,
            tick: 120,
          },
          maxPlayers: 4,
        }),
        "socket-host",
      ),
    );
    expect(created.gameState).toEqual({
      allowLabMutations: false,
      defeatedEnemyIds: [],
      enemies: [],
      members: {},
      phase: "lobby",
      runId: null,
      runNonce: 0,
      seed: 1,
      tick: 0,
    });

    const overwritten = await store.updateRoomState(
      created.id,
      {
        allowLabMutations: true,
        defeatedEnemyIds: [],
        enemies: [],
        members: {},
        phase: "victory",
        runId: "forged-run",
        runNonce: 1,
        seed: 1,
        tick: 0,
      },
      created.revision,
      "socket-host",
    );
    expect(overwritten.ok).toBe(false);
    if (!overwritten.ok) {
      expect(overwritten.error.code).toBe("INVALID_REQUEST");
    }

    const joined = successfulRoom(
      await store.joinRoom(
        { gameId: "the-wanderers", player: guest, roomId: created.id },
        "socket-guest",
      ),
    );
    expect(joined.gameState).toEqual({
      allowLabMutations: false,
      defeatedEnemyIds: [],
      enemies: [],
      members: {},
      phase: "lobby",
      runId: null,
      runNonce: 0,
      seed: 1,
      tick: 0,
    });
  });

  test("reserves active Wanderers roster seats through reconnect grace and omits disconnected sockets from mutateServerRoom", async () => {
    const p3 = { id: "player-3", name: "Three" };
    const p4 = { id: "player-4", name: "Four" };
    const p5 = { id: "player-5", name: "Five" };
    const created = successfulRoom(
      await store.createRoom(
        createPayload({ gameId: "the-wanderers", maxPlayers: 4 }),
        "sock-1",
      ),
    );
    await store.joinRoom(
      { gameId: "the-wanderers", player: guest, roomId: created.id },
      "sock-2",
    );
    await store.joinRoom(
      { gameId: "the-wanderers", player: p3, roomId: created.id },
      "sock-3",
    );
    await store.joinRoom(
      { gameId: "the-wanderers", player: p4, roomId: created.id },
      "sock-4",
    );

    const started = await store.mutateServerRoom(
      created.id,
      "the-wanderers",
      "sock-1",
      async (room) => ({
        gameState: {
          allowLabMutations: false,
          defeatedEnemyIds: [],
          enemies: [],
          members: Object.fromEntries(
            room.players.map((player) => [
              player.id,
              {
                downedReviveProgress: 0,
                facing: 1,
                health: 100,
                id: player.id,
                lastProcessedSeq: 0,
                level: 1,
                mana: 100,
                maxHealth: 100,
                maxMana: 100,
                name: player.name,
                position: { x: 0, y: 0 },
                status: "alive",
              },
            ]),
          ),
          phase: "playing",
          runId: "run-1",
          runNonce: 1,
          seed: 7,
          tick: 0,
        },
        ok: true,
        value: null,
      }),
    );
    expect(started.result.ok).toBe(true);

    const changed = await store.disconnect("sock-4");
    expect(changed[0]?.players.map((player) => player.id)).toEqual([
      host.id,
      guest.id,
      p3.id,
    ]);
    expect(
      await store.findMember(created.id, "the-wanderers", "sock-4"),
    ).toBeNull();

    let seenMemberIds: string[] = [];
    await store.mutateServerRoom(
      created.id,
      "the-wanderers",
      "sock-1",
      async (room, _callerId, members) => {
        seenMemberIds = members.map((member) => member.id);
        return {
          gameState: room.gameState,
          ok: true,
          value: null,
        };
      },
    );
    expect(seenMemberIds).toEqual([host.id, guest.id, p3.id]);

    const full = await store.joinRoom(
      { gameId: "the-wanderers", player: p5, roomId: created.id },
      "sock-5",
    );
    expect(full.ok).toBe(false);
    if (!full.ok) {
      expect(full.error.code).toBe("ROOM_FULL");
    }

    const rejoined = successfulRoom(
      await store.joinRoom(
        { gameId: "the-wanderers", player: p4, roomId: created.id },
        "sock-4-new",
      ),
    );
    expect(rejoined.players.map((player) => player.id)).toEqual([
      host.id,
      guest.id,
      p3.id,
      p4.id,
    ]);

    await store.disconnect("sock-4-new");
    const stored = JSON.parse(
      (await redis.get(`game-room:${created.id}`)) ?? "{}",
    ) as {
      players: { disconnectedAt?: string; id: string }[];
    };
    const reserved = stored.players.find((player) => player.id === p4.id);
    if (!reserved) throw new Error("Expected a reserved Wanderers roster seat");
    reserved.disconnectedAt = new Date(Date.now() - 61_000).toISOString();
    await redis.set(`game-room:${created.id}`, JSON.stringify(stored));

    const afterExpiry = successfulRoom(
      await store.joinRoom(
        { gameId: "the-wanderers", player: p5, roomId: created.id },
        "sock-5",
      ),
    );
    expect(afterExpiry.players.map((player) => player.id)).toContain(p5.id);
  });

  test("transfers host ownership and deletes the room after the final leave", async () => {
    const created = successfulRoom(
      await store.createRoom(createPayload(), "socket-host"),
    );
    await store.joinRoom(
      { gameId: "test-game", player: guest, roomId: created.id },
      "socket-guest",
    );

    const afterHostLeaves = successfulRoom(
      await store.leaveRoom(created.id, "socket-host"),
    );
    expect(afterHostLeaves.hostPlayerId).toBe(guest.id);
    expect(afterHostLeaves.players.map((player) => player.id)).toEqual([
      guest.id,
    ]);

    const empty = await store.leaveRoom(created.id, "socket-guest");
    expect(empty).toEqual({ ok: true, room: null });

    const missing = await store.joinRoom(
      { gameId: "test-game", player: guest, roomId: created.id },
      "socket-returning",
    );
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.error.code).toBe("ROOM_NOT_FOUND");
    }
  });

  test("cleans disconnected sockets from all joined rooms", async () => {
    const first = successfulRoom(
      await store.createRoom(createPayload(), "socket-host"),
    );
    const second = successfulRoom(
      await store.createRoom(
        createPayload({ gameId: "second-game" }),
        "socket-host",
      ),
    );
    await store.joinRoom(
      { gameId: first.gameId, player: guest, roomId: first.id },
      "socket-guest",
    );
    await store.joinRoom(
      { gameId: second.gameId, player: guest, roomId: second.id },
      "socket-guest",
    );

    const changedRooms = await store.disconnect("socket-host");

    expect(changedRooms).toHaveLength(2);
    expect(changedRooms.every((room) => room.hostPlayerId === guest.id)).toBe(
      true,
    );
  });

  test("keeps an empty room briefly so its player can reconnect", async () => {
    const created = successfulRoom(
      await store.createRoom(createPayload(), "socket-host"),
    );

    const changedRooms = await store.disconnect("socket-host");
    const rejoined = successfulRoom(
      await store.joinRoom(
        { gameId: created.gameId, player: host, roomId: created.id },
        "socket-reconnected",
      ),
    );

    expect(changedRooms).toEqual([]);
    expect(rejoined.hostPlayerId).toBe(host.id);
    expect(rejoined.players.map((player) => player.id)).toEqual([host.id]);
    expect(rejoined.gameState).toEqual(created.gameState);
  });

  test("normalizes memorable and legacy room codes", () => {
    expect(normalizeGameRoomId("  amber wolf 42  ")).toBe("AMBER-WOLF-42");
    expect(normalizeGameRoomId("amber_wolf_42")).toBe("AMBER-WOLF-42");
    expect(normalizeGameRoomId("amber  wolf")).toBe("AMBER-WOLF");
    expect(normalizeGameRoomId("  ab23cd ")).toBe("AB23CD");
    expect(normalizeGameRoomId("A-B")).toBeNull();
    expect(normalizeGameRoomId("AMBER-WOLF-1")).toBeNull();
    expect(normalizeGameRoomId("AMBER-WOLF-123")).toBeNull();
    expect(normalizeGameRoomId("AB01CD")).toBeNull();
    expect(normalizeGameRoomId("TOO-MANY-PARTS-12")).toBeNull();
    expect(normalizeGameRoomId("")).toBeNull();
    expect(normalizeGameRoomId(null)).toBeNull();
    expect(normalizeGameRoomId(undefined)).toBeNull();
  });

  test("joins memorable rooms using lowercase, spaces, or underscores and accepts legacy codes", async () => {
    const created = successfulRoom(
      await store.createRoom(createPayload(), "socket-host"),
    );

    const spaceVariant = created.id.toLowerCase().replaceAll("-", " ");
    const underscoreVariant = created.id.toLowerCase().replaceAll("-", "_");
    const joinedWithSpaces = successfulRoom(
      await store.joinRoom(
        { gameId: "test-game", player: guest, roomId: `  ${spaceVariant}  ` },
        "socket-guest",
      ),
    );
    expect(joinedWithSpaces.id).toBe(created.id);

    const rejoinedWithUnderscores = successfulRoom(
      await store.joinRoom(
        {
          gameId: "test-game",
          player: guest,
          roomId: underscoreVariant,
        },
        "socket-guest",
      ),
    );
    expect(rejoinedWithUnderscores.id).toBe(created.id);

    const legacyId = "ABC234";
    await redis.set(
      `game-room:${legacyId}`,
      JSON.stringify({
        createdAt: created.createdAt,
        gameId: "test-game",
        gameState: { turn: 0 },
        hostPlayerId: host.id,
        id: legacyId,
        maxPlayers: 2,
        players: [{ ...host, joinedAt: created.createdAt, socketId: "old" }],
        revision: 0,
        updatedAt: created.updatedAt,
      }),
    );
    const joinedLegacy = successfulRoom(
      await store.joinRoom(
        { gameId: "test-game", player: guest, roomId: "  abc234 " },
        "socket-legacy-guest",
      ),
    );
    expect(joinedLegacy.id).toBe(legacyId);
  });
});
