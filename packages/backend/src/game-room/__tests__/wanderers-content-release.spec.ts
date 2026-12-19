import { beforeEach, describe, expect, test } from "bun:test";
import {
  CONTENT_ROLE_KINDS,
  type ContentRoleKind,
  isRoleCoopSupported,
  WANDERERS_CONTENT_COMPATIBILITY_VERSION,
  WANDERERS_COOP_ROLE_SUPPORT,
  WANDERERS_GAME_ID,
  WanderersCombatEventsDefinition,
  type WanderersCompactSnapshot,
  type WanderersContentReleasePin,
} from "@resync-game-framework/api";
import type { Server } from "socket.io";
import { MockRedisService } from "../../infra/redis/__tests__/mockRedis.module";
import type { RedisService } from "../../infra/redis/redis.service";
import type { TypedSocketClient } from "../../websockets/types";
import { GameRoomStore } from "../game-room.store";
import {
  createCompactSnapshot,
  createInitialWanderersRoomState,
  createWanderersRunState,
  hydrateWanderersCombatState,
  measureSerializedBytes,
  sanitizeContentReleasePin,
  spawnEnemy,
  validateContentReleaseCompatibility,
  validateReleaseRolesForCoop,
  WANDERERS_MAX_DEFEATED_IDS,
  WANDERERS_MAX_ENEMIES,
  WANDERERS_MAX_RELEASE_PIN_FIELD_LENGTH,
  WANDERERS_MAX_SNAPSHOT_BYTES,
  WANDERERS_MAX_STATUSES_PER_ENEMY,
} from "../wanderers-combat.engine";
import { WanderersRoomGateway } from "../wanderers-room.gateway";
import { WanderersRoomService } from "../wanderers-room.service";

const HOST_PLAYER = { id: "player-a", name: "Alice" };
const GUEST_PLAYER = { id: "player-b", name: "Bob" };

const PIN_V1: WanderersContentReleasePin = {
  compatibilityVersion: WANDERERS_CONTENT_COMPATIBILITY_VERSION,
  manifestHash: "sha256-abcdef0123456789abcdef0123456789",
  releaseId: "rel-meadow-001",
  version: 1,
};

function createMockClient(socketId: string): TypedSocketClient {
  return {
    id: socketId,
    join: async () => undefined,
    leave: async () => undefined,
  } as unknown as TypedSocketClient;
}

function createMockServer(): Server {
  return {
    to: () => ({
      emit: () => undefined,
    }),
  } as unknown as Server;
}

describe("Wanderers Lane I: content release pinning, compatibility, and role gating", () => {
  let redis: MockRedisService;
  let store: GameRoomStore;
  let service: WanderersRoomService;
  let gateway: WanderersRoomGateway;
  let emittedSnapshots: WanderersCompactSnapshot[];

  beforeEach(() => {
    redis = new MockRedisService();
    store = new GameRoomStore(redis as unknown as RedisService);
    service = new WanderersRoomService(store);
    service.setAutoTickEnabled(false);
    gateway = new WanderersRoomGateway(service);
    emittedSnapshots = [];
    gateway.server = createMockServer();
    service.setBroadcaster({
      emitDelta: () => undefined,
      emitSnapshot: (_roomId, snapshot) => {
        emittedSnapshots.push(snapshot);
      },
    });
  });

  async function createAndJoinRoom(joinGuest = true): Promise<string> {
    const created = await store.createRoom(
      {
        gameId: WANDERERS_GAME_ID,
        initialState: {},
        maxPlayers: 4,
        player: HOST_PLAYER,
      },
      "sock-a",
    );
    if (!created.ok || !created.room) {
      throw new Error("Expected room creation to succeed");
    }
    if (joinGuest) {
      const joined = await store.joinRoom(
        {
          gameId: WANDERERS_GAME_ID,
          player: GUEST_PLAYER,
          roomId: created.room.id,
        },
        "sock-b",
      );
      if (!joined.ok) {
        throw new Error("Expected guest join to succeed");
      }
    }
    return created.room.id;
  }

  test("supported-role matrix explicitly classifies every ContentRoleKind and gates solo-only roles in co-op", () => {
    const expectedSupported: ContentRoleKind[] = [
      "ability",
      "item",
      "player-skin",
      "standalone-media",
    ];
    const expectedSoloOnly: ContentRoleKind[] = [
      "boss",
      "companion",
      "enemy",
      "evolution",
      "passive",
      "prop",
      "terrain-layer",
    ];

    expect(Object.keys(WANDERERS_COOP_ROLE_SUPPORT).sort()).toEqual(
      [...CONTENT_ROLE_KINDS].sort(),
    );

    for (const role of expectedSupported) {
      expect(WANDERERS_COOP_ROLE_SUPPORT[role]).toBe("supported");
      expect(isRoleCoopSupported(role)).toBe(true);
    }
    for (const role of expectedSoloOnly) {
      expect(WANDERERS_COOP_ROLE_SUPPORT[role]).toBe("solo-only");
      expect(isRoleCoopSupported(role)).toBe(false);
    }

    const supportedCheck = validateReleaseRolesForCoop(expectedSupported);
    expect(supportedCheck.allowed).toBe(true);
    expect(supportedCheck.rejectedRoles).toEqual([]);

    const mixedCheck = validateReleaseRolesForCoop([
      "ability",
      "passive",
      "player-skin",
      "enemy",
      "enemy",
      "boss",
      "standalone-media",
    ]);
    expect(mixedCheck.allowed).toBe(false);
    expect(mixedCheck.rejectedRoles).toEqual(["passive", "enemy", "boss"]);
    expect(mixedCheck.reason).toContain("passive");
    expect(mixedCheck.reason).toContain("enemy");
    expect(mixedCheck.reason).toContain("boss");

    const soloAllowed = validateReleaseRolesForCoop(CONTENT_ROLE_KINDS, true);
    expect(soloAllowed.allowed).toBe(true);
    expect(soloAllowed.rejectedRoles).toEqual([]);
  });

  test("validateContentReleaseCompatibility rejects releaseId, manifestHash, version, and compatibilityVersion mismatches", () => {
    expect(validateContentReleaseCompatibility(undefined, undefined)).toEqual({
      compatible: true,
    });
    expect(validateContentReleaseCompatibility(PIN_V1, undefined)).toEqual({
      compatible: true,
    });
    expect(validateContentReleaseCompatibility(PIN_V1, { ...PIN_V1 })).toEqual({
      compatible: true,
    });

    const unpinnedRoom = validateContentReleaseCompatibility(undefined, PIN_V1);
    expect(unpinnedRoom.compatible).toBe(false);
    expect(unpinnedRoom.code).toBe("REVISION_CONFLICT");

    const badReleaseId = validateContentReleaseCompatibility(PIN_V1, {
      ...PIN_V1,
      releaseId: "rel-other-002",
    });
    expect(badReleaseId.compatible).toBe(false);
    expect(badReleaseId.code).toBe("REVISION_CONFLICT");
    expect(badReleaseId.reason).toContain("releaseId");

    const badHash = validateContentReleaseCompatibility(PIN_V1, {
      ...PIN_V1,
      manifestHash: "sha256-ffffffffffffffff",
    });
    expect(badHash.compatible).toBe(false);
    expect(badHash.code).toBe("REVISION_CONFLICT");
    expect(badHash.reason).toContain("manifestHash");

    const badVersion = validateContentReleaseCompatibility(PIN_V1, {
      ...PIN_V1,
      version: 2,
    });
    expect(badVersion.compatible).toBe(false);
    expect(badVersion.code).toBe("REVISION_CONFLICT");
    expect(badVersion.reason).toContain("version");

    const badCompat = validateContentReleaseCompatibility(PIN_V1, {
      ...PIN_V1,
      compatibilityVersion: WANDERERS_CONTENT_COMPATIBILITY_VERSION + 1,
    });
    expect(badCompat.compatible).toBe(false);
    expect(badCompat.code).toBe("REVISION_CONFLICT");
    expect(badCompat.reason).toContain("compatibilityVersion");

    const unsupportedBoth = validateContentReleaseCompatibility(
      {
        ...PIN_V1,
        compatibilityVersion: WANDERERS_CONTENT_COMPATIBILITY_VERSION + 1,
      },
      {
        ...PIN_V1,
        compatibilityVersion: WANDERERS_CONTENT_COMPATIBILITY_VERSION + 1,
      },
    );
    expect(unsupportedBoth.compatible).toBe(false);
    expect(unsupportedBoth.code).toBe("REVISION_CONFLICT");
    expect(unsupportedBoth.reason).toContain("Unsupported");
  });

  test("preserves contentReleasePin across initial state, run start, hydration, snapshots, and Redis reconnect", async () => {
    const initialUnpinned = createInitialWanderersRoomState(42, false);
    expect("contentReleasePin" in initialUnpinned).toBe(false);

    const initialPinned = createInitialWanderersRoomState(42, false, PIN_V1);
    expect(initialPinned.contentReleasePin).toEqual(PIN_V1);

    const runState = createWanderersRunState({
      allowLabMutations: false,
      contentReleasePin: PIN_V1,
      players: [HOST_PLAYER],
      runId: "run-pin-1",
      runNonce: 1,
      seed: 42,
    });
    expect(runState.roomState.contentReleasePin).toEqual(PIN_V1);

    const snapshot = createCompactSnapshot(runState);
    expect(snapshot.roomState.contentReleasePin).toEqual(PIN_V1);

    const rehydrated = hydrateWanderersCombatState(snapshot.roomState);
    expect(rehydrated.roomState.contentReleasePin).toEqual(PIN_V1);

    // Full room flow with Redis persistence and eviction recovery
    const roomId = await createAndJoinRoom(true);
    const started = await gateway.wanderersStartRun(
      {
        contentReleasePin: PIN_V1,
        roomId,
        seed: 777,
      },
      createMockClient("sock-a"),
    );
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.snapshot?.roomState.contentReleasePin).toEqual(PIN_V1);
    expect(started.room?.gameState.contentReleasePin).toEqual(PIN_V1);

    // Evict in-memory room state so reconnect must rehydrate from Redis gameState.
    service.setEmptyRoomCleanupMs(10);
    await gateway.handleDisconnect(createMockClient("sock-b"));
    await store.disconnect("sock-b");
    await gateway.handleDisconnect(createMockClient("sock-a"));
    await store.disconnect("sock-a");
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(service.hasActiveRoom(roomId)).toBe(false);

    // Reconnect host with matching pin -> rehydrates and preserves pin.
    await store.joinRoom(
      { gameId: WANDERERS_GAME_ID, player: HOST_PLAYER, roomId },
      "sock-a-2",
    );
    const hostSync = await gateway.wanderersRequestSync(
      { contentReleasePin: PIN_V1, roomId },
      createMockClient("sock-a-2"),
    );
    expect(hostSync.ok).toBe(true);
    if (!hostSync.ok) return;
    expect(hostSync.snapshot?.roomState.contentReleasePin).toEqual(PIN_V1);

    // Reconnect guest with mismatched manifestHash -> REVISION_CONFLICT, not silent divergence.
    await store.joinRoom(
      { gameId: WANDERERS_GAME_ID, player: GUEST_PLAYER, roomId },
      "sock-b-2",
    );
    const snapshotCountBeforeMismatch = emittedSnapshots.length;
    const badSync = await gateway.wanderersRequestSync(
      {
        contentReleasePin: {
          ...PIN_V1,
          manifestHash: "sha256-mismatch",
        },
        roomId,
      },
      createMockClient("sock-b-2"),
    );
    expect(badSync.ok).toBe(false);
    if (!badSync.ok) {
      expect(badSync.error.code).toBe("REVISION_CONFLICT");
      expect(badSync.error.message).toContain("manifestHash");
    }
    expect(emittedSnapshots.length).toBe(snapshotCountBeforeMismatch);

    // Third player with mismatched releaseId is rejected and NOT admitted into roster.
    const thirdPlayer = { id: "player-c", name: "Cara" };
    await store.joinRoom(
      { gameId: WANDERERS_GAME_ID, player: thirdPlayer, roomId },
      "sock-c",
    );
    const rejectedLate = await gateway.wanderersRequestSync(
      {
        contentReleasePin: {
          ...PIN_V1,
          releaseId: "rel-wrong-999",
        },
        roomId,
      },
      createMockClient("sock-c"),
    );
    expect(rejectedLate.ok).toBe(false);
    if (!rejectedLate.ok) {
      expect(rejectedLate.error.code).toBe("REVISION_CONFLICT");
      expect(rejectedLate.error.message).toContain("releaseId");
    }
    expect(
      service.getCompactSnapshot(roomId)?.roomState.members[thirdPlayer.id],
    ).toBeUndefined();

    // Guest omits contentReleasePin -> allowed and receives the room's pinned release.
    const omitSync = await gateway.wanderersRequestSync(
      { roomId },
      createMockClient("sock-b-2"),
    );
    expect(omitSync.ok).toBe(true);
    if (!omitSync.ok) return;
    expect(omitSync.snapshot?.roomState.contentReleasePin).toEqual(PIN_V1);

    // Ensure event definition export remains intact.
    expect(
      WanderersCombatEventsDefinition.clientToServer.wanderersRequestSync,
    ).toBe("wanderersRequestSync");
  });

  test("unpinned rooms work identically and reject unsupported pins on startRun", async () => {
    const roomId = await createAndJoinRoom(true);
    const started = await gateway.wanderersStartRun(
      { roomId, seed: 50 },
      createMockClient("sock-a"),
    );
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.snapshot?.roomState.contentReleasePin).toBeUndefined();

    const syncOmitted = await gateway.wanderersRequestSync(
      { roomId },
      createMockClient("sock-b"),
    );
    expect(syncOmitted.ok).toBe(true);

    // Client demanding a pin from an unpinned room gets REVISION_CONFLICT.
    const syncMismatch = await gateway.wanderersRequestSync(
      { contentReleasePin: PIN_V1, roomId },
      createMockClient("sock-b"),
    );
    expect(syncMismatch.ok).toBe(false);
    if (!syncMismatch.ok) {
      expect(syncMismatch.error.code).toBe("REVISION_CONFLICT");
    }

    // startRun rejects unsupported compatibilityVersion.
    const badStart = await gateway.wanderersStartRun(
      {
        contentReleasePin: {
          ...PIN_V1,
          compatibilityVersion: WANDERERS_CONTENT_COMPATIBILITY_VERSION + 1,
        },
        roomId,
        seed: 51,
      },
      createMockClient("sock-a"),
    );
    expect(badStart.ok).toBe(false);
    if (!badStart.ok) {
      expect(badStart.error.code).toBe("REVISION_CONFLICT");
    }
  });

  test("strips injected textures/base64/code from pins, rejects data URLs, and keeps worst-case snapshots < 64 KiB", async () => {
    const injectedPin = {
      ...PIN_V1,
      code: "() => process.exit(1)",
      textures: ["data:image/png;base64,AAAA"],
    } as unknown as WanderersContentReleasePin;

    const sanitized = sanitizeContentReleasePin(injectedPin);
    expect(sanitized.ok).toBe(true);
    if (sanitized.ok) {
      expect(sanitized.pin).toEqual(PIN_V1);
      expect("code" in (sanitized.pin ?? {})).toBe(false);
      expect("textures" in (sanitized.pin ?? {})).toBe(false);
    }

    const dataUrlId = sanitizeContentReleasePin({
      ...PIN_V1,
      releaseId: "data:image/png;base64,AAAA",
    });
    expect(dataUrlId.ok).toBe(false);
    if (!dataUrlId.ok) {
      expect(dataUrlId.code).toBe("INVALID_REQUEST");
    }

    const dataUrlHash = sanitizeContentReleasePin({
      ...PIN_V1,
      manifestHash: "data:text/javascript;base64,YWxlcnQoMSk=",
    });
    expect(dataUrlHash.ok).toBe(false);

    const oversizedHash = sanitizeContentReleasePin({
      ...PIN_V1,
      manifestHash: "a".repeat(WANDERERS_MAX_RELEASE_PIN_FIELD_LENGTH + 1),
    });
    expect(oversizedHash.ok).toBe(false);

    const invalidVersion = sanitizeContentReleasePin({
      ...PIN_V1,
      version: 0,
    });
    expect(invalidVersion.ok).toBe(false);

    // Worst-case snapshot with max-length release pin fields stays strictly < 64 KiB.
    const maxPin: WanderersContentReleasePin = {
      compatibilityVersion: WANDERERS_CONTENT_COMPATIBILITY_VERSION,
      manifestHash: "h".repeat(WANDERERS_MAX_RELEASE_PIN_FIELD_LENGTH),
      releaseId: "r".repeat(WANDERERS_MAX_RELEASE_PIN_FIELD_LENGTH),
      version: 99999,
    };
    const maxStatuses = [
      "bleed",
      "blind",
      "brittle",
      "burn",
      "charm",
      "chill",
      "confusion",
      "corrosion",
      "cursed",
      "doom",
      "exposed",
      "fear",
      "gravity",
      "infection",
      "linked",
      "magnetized",
    ];
    const stressState = createWanderersRunState({
      allowLabMutations: false,
      contentReleasePin: {
        ...maxPin,
        script: "evil()",
      } as unknown as WanderersContentReleasePin,
      players: [0, 1, 2, 3].map((i) => ({
        id: `p${i}-${"x".repeat(120)}`,
        name: `Player${i}-${"N".repeat(32)}`,
      })),
      runId: "run-pin-stress-1",
      runNonce: 1,
      seed: 999,
    });
    stressState.enemies = [];
    for (let i = 0; i < WANDERERS_MAX_ENEMIES; i += 1) {
      const enemy = spawnEnemy(stressState, "slime", { x: i % 8, y: i / 8 });
      if (!enemy) continue;
      enemy.statuses = maxStatuses
        .slice(0, WANDERERS_MAX_STATUSES_PER_ENEMY)
        .map((id) => ({
          appliedBy: "p0",
          id,
          magnitude: 5,
          remainingSeconds: 4,
          stacks: 3,
        }));
    }
    for (let i = 1; i <= WANDERERS_MAX_DEFEATED_IDS + 20; i += 1) {
      const id = `enemy-1-${i}`;
      stressState.defeatedEnemyIdSet.add(id);
      stressState.roomState.defeatedEnemyIds.push(id);
    }

    const stressSnapshot = createCompactSnapshot(stressState);
    expect(stressSnapshot.roomState.contentReleasePin).toEqual(maxPin);
    const serialized = JSON.stringify(stressSnapshot);
    expect(serialized).not.toContain("evil()");
    expect(serialized).not.toContain("data:image");
    expect(measureSerializedBytes(stressSnapshot)).toBeLessThan(
      WANDERERS_MAX_SNAPSHOT_BYTES,
    );
  });
});
