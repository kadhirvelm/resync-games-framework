import { beforeEach, describe, expect, test } from "bun:test";
import {
  POWER_RECIPE_SCHEMA_VERSION,
  type PowerRecipe,
  WANDERERS_GAME_ID,
  WanderersCombatEventsDefinition,
  type WanderersCompactSnapshot,
  type WanderersDeltaFrame,
  type WanderersDomainEvent,
} from "@resync-game-framework/api";
import type { Server } from "socket.io";
import { MockRedisService } from "../../infra/redis/__tests__/mockRedis.module";
import type { RedisService } from "../../infra/redis/redis.service";
import type { TypedSocketClient } from "../../websockets/types";
import { GameRoomStore } from "../game-room.store";
import {
  createCompactSnapshot,
  createWanderersRunState,
  ensureActorInRun,
  executeWanderersCommand,
  hydrateWanderersCombatState,
  measureSerializedBytes,
  spawnEnemy,
  stepWanderersTick,
  WANDERERS_FIXED_TICK_SECONDS,
  WANDERERS_MAX_DEFEATED_IDS,
  WANDERERS_MAX_ENEMIES,
  WANDERERS_MAX_IMPACT_STATUSES_PER_RECIPE,
  WANDERERS_MAX_SNAPSHOT_BYTES,
  WANDERERS_MAX_STATUSES_PER_ENEMY,
  WANDERERS_PERIODIC_SNAPSHOT_TICKS,
  WANDERERS_REVIVE_SECONDS,
} from "../wanderers-combat.engine";
import { WanderersRoomGateway } from "../wanderers-room.gateway";
import { WanderersRoomService } from "../wanderers-room.service";

interface EmittedEvent {
  event: string;
  payload: unknown;
  roomId: string;
}

const HOST_PLAYER = { id: "player-a", name: "Alice" };
const GUEST_PLAYER = { id: "player-b", name: "Bob" };
const LATE_PLAYER = { id: "player-c", name: "Cara" };

function createMockClient(socketId: string): TypedSocketClient {
  return {
    id: socketId,
    join: async () => undefined,
    leave: async () => undefined,
  } as unknown as TypedSocketClient;
}

function createMockServer(emitted: EmittedEvent[]): Server {
  return {
    to: (roomId: string) => ({
      emit: (event: string, payload: unknown) => {
        emitted.push({ event, payload, roomId });
      },
    }),
  } as unknown as Server;
}

function createCustomConductRecipe(): PowerRecipe {
  return {
    activation: { mode: "active-press", slotHint: 0 },
    costs: { cooldownSeconds: 0.5, manaCost: 10, maxCharges: 1 },
    delivery: "projectile",
    description: "Custom lab bolt applying Wet then Shock.",
    geometry: { count: 1, pattern: "single", radius: 0.5, range: 10 },
    id: "custom-lab-bolt",
    name: "Lab Bolt",
    nodes: [
      {
        category: "status",
        duration: { kind: "seconds", seconds: 4 },
        featureId: "status:wet",
        nodeId: "lab-wet",
        params: { durationSeconds: 4, magnitude: 1 },
        timing: "on-impact",
      },
    ],
    presentation: { accentColor: "#38bdf8" },
    schemaVersion: POWER_RECIPE_SCHEMA_VERSION,
    source: "ability",
    tags: ["lab"],
    targeting: { maxRange: 10, mode: "aim-direction" },
  };
}

function collectEvents(
  deltas: readonly WanderersDeltaFrame[],
): WanderersDomainEvent[] {
  return deltas.flatMap((delta) => delta.events);
}

function getOkSnapshot(
  ack: Awaited<ReturnType<WanderersRoomGateway["wanderersRequestSync"]>>,
): WanderersCompactSnapshot {
  if (!ack.ok || !ack.snapshot) {
    throw new Error("Expected successful ack with snapshot");
  }
  return ack.snapshot;
}

describe("Wanderers authoritative server room & combat", () => {
  let redis: MockRedisService;
  let store: GameRoomStore;
  let service: WanderersRoomService;
  let gateway: WanderersRoomGateway;
  let emitted: EmittedEvent[];
  let receivedDeltas: WanderersDeltaFrame[];
  let receivedSnapshots: WanderersCompactSnapshot[];

  beforeEach(() => {
    redis = new MockRedisService();
    store = new GameRoomStore(redis as unknown as RedisService);
    service = new WanderersRoomService(store);
    service.setAutoTickEnabled(false);
    gateway = new WanderersRoomGateway(service);
    emitted = [];
    receivedDeltas = [];
    receivedSnapshots = [];
    gateway.server = createMockServer(emitted);
    service.setBroadcaster({
      emitDelta: (roomId, delta) => {
        receivedDeltas.push(delta);
        emitted.push({
          event:
            WanderersCombatEventsDefinition.serverToClient.wanderersCombatDelta,
          payload: delta,
          roomId,
        });
      },
      emitSnapshot: (roomId, snapshot) => {
        receivedSnapshots.push(snapshot);
        emitted.push({
          event:
            WanderersCombatEventsDefinition.serverToClient
              .wanderersCombatSnapshot,
          payload: snapshot,
          roomId,
        });
      },
    });
  });

  async function setupRoom(options?: {
    allowLabMutations?: boolean;
    joinGuest?: boolean;
    seed?: number;
  }): Promise<{
    roomId: string;
    runId: string;
    snapshot: WanderersCompactSnapshot;
  }> {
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
    const roomId = created.room.id;

    if (options?.joinGuest !== false) {
      const joined = await store.joinRoom(
        {
          gameId: WANDERERS_GAME_ID,
          player: GUEST_PLAYER,
          roomId,
        },
        "sock-b",
      );
      if (!joined.ok) {
        throw new Error("Expected guest join to succeed");
      }
    }

    const started = await gateway.wanderersStartRun(
      {
        allowLabMutations: options?.allowLabMutations ?? false,
        roomId,
        seed: options?.seed ?? 1337,
      },
      createMockClient("sock-a"),
    );
    if (!started.ok || !started.snapshot?.roomState.runId) {
      throw new Error("Expected startRun to succeed");
    }

    return {
      roomId,
      runId: started.snapshot.roomState.runId,
      snapshot: started.snapshot,
    };
  }

  test("two independent clients prime Wet then apply Shock -> single Conduct reaction, single shared kill, consistent credit", async () => {
    const { roomId, runId } = await setupRoom({
      allowLabMutations: true,
      seed: 42,
    });

    const spawnMain = await gateway.wanderersAdminAction(
      {
        action: {
          enemyKind: "sprite",
          kind: "spawn-enemy",
          position: { x: 0, y: 0 },
        },
        roomId,
        runId,
      },
      createMockClient("sock-a"),
    );
    expect(spawnMain.ok).toBe(true);
    const mainEnemy = getOkSnapshot(spawnMain).roomState.enemies.find(
      (enemy) => enemy.position.x === 0 && enemy.position.y === 0,
    );
    expect(mainEnemy).toBeDefined();
    if (!mainEnemy) return;

    const spawnJumpTarget = await gateway.wanderersAdminAction(
      {
        action: {
          enemyKind: "sprite",
          kind: "spawn-enemy",
          position: { x: 0, y: 2.5 },
        },
        roomId,
        runId,
      },
      createMockClient("sock-a"),
    );
    expect(spawnJumpTarget.ok).toBe(true);
    const jumpEnemy = getOkSnapshot(spawnJumpTarget).roomState.enemies.find(
      (enemy) => enemy.position.x === 0 && enemy.position.y === 2.5,
    );
    expect(jumpEnemy).toBeDefined();
    if (!jumpEnemy) return;

    // Aim Client A (Host) straight at mainEnemy's current position to prime Wet.
    const posBeforeA = service
      .getCompactSnapshot(roomId)
      ?.roomState.enemies.find((enemy) => enemy.id === mainEnemy.id)?.position;
    const hostPos =
      service.getCompactSnapshot(roomId)?.roomState.members[HOST_PLAYER.id]
        ?.position;
    expect(posBeforeA).toBeDefined();
    expect(hostPos).toBeDefined();
    if (!posBeforeA || !hostPos) return;

    const castWetA1 = await gateway.wanderersSubmitCommand(
      {
        command: {
          actorId: HOST_PLAYER.id,
          aim: {
            x: posBeforeA.x - hostPos.x,
            y: posBeforeA.y - hostPos.y,
          },
          clientTick: 1,
          inputPhase: "press",
          kind: "cast-slot",
          seq: 1,
          slot: 0,
        },
        roomId,
        runId,
      },
      createMockClient("sock-a"),
    );
    expect(castWetA1.ok).toBe(true);

    // Advance until Wet bolt hits mainEnemy.
    for (let i = 0; i < 10; i += 1) {
      await service.stepRoomTick(roomId, WANDERERS_FIXED_TICK_SECONDS);
      const current = service
        .getCompactSnapshot(roomId)
        ?.roomState.enemies.find((enemy) => enemy.id === mainEnemy.id);
      if (current?.statuses.some((status) => status.id === "wet")) {
        break;
      }
    }

    const afterWetSnap = service.getCompactSnapshot(roomId);
    const mainAfterWet = afterWetSnap?.roomState.enemies.find(
      (enemy) => enemy.id === mainEnemy.id,
    );
    expect(mainAfterWet?.statuses.some((status) => status.id === "wet")).toBe(
      true,
    );
    if (!mainAfterWet) return;

    // Client B aims at mainEnemy's current authoritative position and fires Shock (slot 1).
    const guestPos = afterWetSnap?.roomState.members[GUEST_PLAYER.id]?.position;
    expect(guestPos).toBeDefined();
    if (!guestPos) return;

    const castShockB = await gateway.wanderersSubmitCommand(
      {
        command: {
          actorId: GUEST_PLAYER.id,
          aim: {
            x: mainAfterWet.position.x - guestPos.x,
            y: mainAfterWet.position.y - guestPos.y,
          },
          clientTick: 12,
          inputPhase: "press",
          kind: "cast-slot",
          seq: 1,
          slot: 1,
        },
        roomId,
        runId,
      },
      createMockClient("sock-b"),
    );
    expect(castShockB.ok).toBe(true);

    for (let i = 0; i < 12; i += 1) {
      await service.stepRoomTick(roomId, WANDERERS_FIXED_TICK_SECONDS);
    }

    const allEvents = collectEvents(receivedDeltas);
    const conductEvents = allEvents.filter(
      (event) =>
        event.kind === "reaction-triggered" &&
        event.reactionId === "conduct" &&
        event.targetId === mainEnemy.id,
    );
    expect(conductEvents).toHaveLength(1);
    expect(conductEvents[0]?.actorId).toBe(GUEST_PLAYER.id);
    expect(conductEvents[0]?.tags).toContain(`primer:${HOST_PLAYER.id}`);

    // If mainEnemy survived Conduct by a sliver, check kill attribution after finishing shot.
    let finalSnap = service.getCompactSnapshot(roomId);
    const stillAlive = finalSnap?.roomState.enemies.find(
      (enemy) => enemy.id === mainEnemy.id,
    );
    if (stillAlive) {
      for (let i = 0; i < 12; i += 1) {
        await service.stepRoomTick(roomId, WANDERERS_FIXED_TICK_SECONDS);
      }
      await gateway.wanderersSubmitCommand(
        {
          command: {
            actorId: GUEST_PLAYER.id,
            aim: { x: -1, y: 0 },
            clientTick: 40,
            inputPhase: "press",
            kind: "cast-slot",
            seq: 2,
            slot: 1,
          },
          roomId,
          runId,
        },
        createMockClient("sock-b"),
      );
      for (let i = 0; i < 10; i += 1) {
        await service.stepRoomTick(roomId, WANDERERS_FIXED_TICK_SECONDS);
      }
      finalSnap = service.getCompactSnapshot(roomId);
    }

    const updatedEvents = collectEvents(receivedDeltas);
    const killEventsForMain = updatedEvents.filter(
      (event) =>
        event.kind === "enemy-killed" && event.targetId === mainEnemy.id,
    );
    expect(killEventsForMain).toHaveLength(1);
    expect(
      finalSnap?.roomState.defeatedEnemyIds.filter((id) => id === mainEnemy.id),
    ).toHaveLength(1);

    const credits = service.getCreditLedger(roomId);
    expect(credits).not.toBeNull();
    const record = credits?.enemyKillRecord[mainEnemy.id];
    expect(record).toBeDefined();
    expect(record?.killerActorId).toBe(GUEST_PLAYER.id);
    expect(record?.assistActorIds).toContain(HOST_PLAYER.id);
    expect(credits?.actorStats[GUEST_PLAYER.id]?.kills).toBeGreaterThanOrEqual(
      1,
    );
    expect(
      credits?.actorStats[GUEST_PLAYER.id]?.reactionsTriggered,
    ).toBeGreaterThanOrEqual(1);
    expect(credits?.actorStats[HOST_PLAYER.id]?.assists).toBeGreaterThanOrEqual(
      1,
    );
  });

  test("deduplicates retried command.seq, rejects stale runId, and rejects spoofed actorId", async () => {
    const { roomId, runId } = await setupRoom({ seed: 7 });

    const first = await gateway.wanderersSubmitCommand(
      {
        command: {
          actorId: HOST_PLAYER.id,
          aim: { x: 1, y: 0 },
          clientTick: 1,
          inputPhase: "press",
          kind: "cast-slot",
          seq: 1,
          slot: 0,
        },
        roomId,
        runId,
      },
      createMockClient("sock-a"),
    );
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.deduplicated).toBe(false);
    }
    const eventsAfterFirst = collectEvents(receivedDeltas).length;

    // Retrying the same command.seq MUST be deduplicated without double-applying.
    const retry = await gateway.wanderersSubmitCommand(
      {
        command: {
          actorId: HOST_PLAYER.id,
          aim: { x: 1, y: 0 },
          clientTick: 1,
          inputPhase: "press",
          kind: "cast-slot",
          seq: 1,
          slot: 0,
        },
        roomId,
        runId,
      },
      createMockClient("sock-a"),
    );
    expect(retry.ok).toBe(true);
    if (retry.ok) {
      expect(retry.deduplicated).toBe(true);
    }
    expect(collectEvents(receivedDeltas).length).toBe(eventsAfterFirst);

    // Spoofed actorId from Guest claiming to be Host MUST be rejected.
    const spoofed = await gateway.wanderersSubmitCommand(
      {
        command: {
          actorId: HOST_PLAYER.id,
          aim: { x: 1, y: 0 },
          clientTick: 2,
          kind: "aim",
          seq: 1,
        },
        roomId,
        runId,
      },
      createMockClient("sock-b"),
    );
    expect(spoofed.ok).toBe(false);
    if (!spoofed.ok) {
      expect(spoofed.error.code).toBe("INVALID_REQUEST");
    }

    // Restart run -> old runId MUST be rejected as stale (REVISION_CONFLICT).
    const restarted = await gateway.wanderersStartRun(
      { roomId, seed: 99 },
      createMockClient("sock-a"),
    );
    expect(restarted.ok).toBe(true);
    const newRunId = getOkSnapshot(restarted).roomState.runId;
    expect(newRunId).toBeDefined();
    expect(newRunId).not.toBe(runId);

    const stale = await gateway.wanderersSubmitCommand(
      {
        command: {
          actorId: HOST_PLAYER.id,
          aim: { x: 1, y: 0 },
          clientTick: 3,
          kind: "aim",
          seq: 1,
        },
        roomId,
        runId,
      },
      createMockClient("sock-a"),
    );
    expect(stale.ok).toBe(false);
    if (!stale.ok) {
      expect(stale.error.code).toBe("REVISION_CONFLICT");
    }
  });

  test("downed player cannot act or self-revive; living ally revives them; only full party wipe ends the run", async () => {
    const { roomId, runId } = await setupRoom({
      allowLabMutations: true,
      seed: 123,
    });

    // Spawn a meadow boss right on top of Guest (x: 2, y: 0) while Host retreats far away.
    await gateway.wanderersAdminAction(
      {
        action: {
          enemyKind: "meadow-boss",
          kind: "spawn-enemy",
          position: { x: 2, y: 0 },
        },
        roomId,
        runId,
      },
      createMockClient("sock-a"),
    );
    for (let i = 0; i < 40; i += 1) {
      await gateway.wanderersSubmitCommand(
        {
          command: {
            actorId: HOST_PLAYER.id,
            clientTick: i + 1,
            moveInput: { x: -1, y: 0 },
            seq: i + 1,
            walkSlow: false,
          },
          roomId,
          runId,
        },
        createMockClient("sock-a"),
      );
      await service.stepRoomTick(roomId, WANDERERS_FIXED_TICK_SECONDS);
    }

    // Step ticks until Guest is downed while Host remains alive.
    for (let i = 0; i < 160; i += 1) {
      await service.stepRoomTick(roomId, WANDERERS_FIXED_TICK_SECONDS);
      const snap = service.getCompactSnapshot(roomId);
      if (snap?.roomState.members[GUEST_PLAYER.id]?.status === "downed") {
        break;
      }
    }

    const afterGuestDown = service.getCompactSnapshot(roomId);
    expect(afterGuestDown?.roomState.members[GUEST_PLAYER.id]?.status).toBe(
      "downed",
    );
    expect(afterGuestDown?.roomState.members[HOST_PLAYER.id]?.status).toBe(
      "alive",
    );
    // Single downed player must NOT end the run!
    expect(afterGuestDown?.roomState.phase).toBe("playing");

    // Downed Guest cannot cast or self-revive from a stale snapshot.
    const downedCast = await gateway.wanderersSubmitCommand(
      {
        command: {
          actorId: GUEST_PLAYER.id,
          aim: { x: 1, y: 0 },
          clientTick: 200,
          inputPhase: "press",
          kind: "cast-slot",
          seq: 1,
          slot: "basic-melee",
        },
        roomId,
        runId,
      },
      createMockClient("sock-b"),
    );
    expect(downedCast.ok).toBe(false);

    const selfRevive = await gateway.wanderersSubmitCommand(
      {
        command: {
          actorId: GUEST_PLAYER.id,
          clientTick: 201,
          dtSeconds: 0.1,
          kind: "revive-step",
          seq: 2,
        },
        roomId,
        runId,
      },
      createMockClient("sock-b"),
    );
    expect(selfRevive.ok).toBe(false);
    expect(
      collectEvents(receivedDeltas).some(
        (event) =>
          event.kind === "ability-rejected" &&
          event.actorId === GUEST_PLAYER.id &&
          event.rejectedReason === "actor-downed",
      ),
    ).toBe(true);

    // Move Host close to Guest and channel revive steps across server ticks until Guest is restored.
    let seqA = 50;
    for (let i = 0; i < 60; i += 1) {
      const snap = service.getCompactSnapshot(roomId);
      const hostPos = snap?.roomState.members[HOST_PLAYER.id]?.position;
      const guestPos = snap?.roomState.members[GUEST_PLAYER.id]?.position;
      if (!hostPos || !guestPos) break;
      const dist = Math.hypot(guestPos.x - hostPos.x, guestPos.y - hostPos.y);
      if (dist <= 2.0) break;
      await gateway.wanderersSubmitCommand(
        {
          command: {
            actorId: HOST_PLAYER.id,
            clientTick: 210 + i,
            moveInput: { x: guestPos.x - hostPos.x, y: guestPos.y - hostPos.y },
            seq: seqA,
            walkSlow: false,
          },
          roomId,
          runId,
        },
        createMockClient("sock-a"),
      );
      await service.stepRoomTick(roomId, WANDERERS_FIXED_TICK_SECONDS);
      seqA += 1;
    }

    // Host uses an authorized lab Freeze area cast (Wet + Chill) upon arriving to buy the 2s revive window.
    await gateway.wanderersSubmitCommand(
      {
        command: {
          actorId: HOST_PLAYER.id,
          aim: { x: 1, y: 0 },
          clientTick: 299,
          kind: "test-cast",
          recipe: {
            ...createCustomConductRecipe(),
            delivery: "area",
            geometry: { count: 1, pattern: "ring", radius: 4.5, range: 4.5 },
            id: "rescue-freeze-pulse",
            nodes: [
              {
                category: "status",
                duration: { kind: "seconds", seconds: 4 },
                featureId: "status:wet",
                nodeId: "rescue-wet",
                params: { durationSeconds: 4, magnitude: 1 },
                timing: "on-impact",
              },
              {
                category: "status",
                duration: { kind: "seconds", seconds: 4 },
                featureId: "status:chill",
                nodeId: "rescue-chill",
                params: { durationSeconds: 4, magnitude: 1 },
                timing: "on-impact",
              },
            ],
          },
          seq: seqA,
        },
        roomId,
        runId,
      },
      createMockClient("sock-a"),
    );
    seqA += 1;

    const stepsNeeded =
      Math.ceil(WANDERERS_REVIVE_SECONDS / WANDERERS_FIXED_TICK_SECONDS) + 1;
    for (let i = 0; i < stepsNeeded; i += 1) {
      await gateway.wanderersSubmitCommand(
        {
          command: {
            actorId: HOST_PLAYER.id,
            clientTick: 300 + i,
            dtSeconds: WANDERERS_FIXED_TICK_SECONDS,
            kind: "revive-step",
            seq: seqA,
          },
          roomId,
          runId,
        },
        createMockClient("sock-a"),
      );
      await service.stepRoomTick(roomId, WANDERERS_FIXED_TICK_SECONDS);
      seqA += 1;
      if (
        service.getCompactSnapshot(roomId)?.roomState.members[GUEST_PLAYER.id]
          ?.status === "alive"
      ) {
        break;
      }
    }

    const afterRevive = service.getCompactSnapshot(roomId);
    expect(afterRevive?.roomState.members[GUEST_PLAYER.id]?.status).toBe(
      "alive",
    );
    expect(
      afterRevive?.roomState.members[GUEST_PLAYER.id]?.health,
    ).toBeGreaterThanOrEqual(1);

    // Now let enemies wipe the entire party -> phase transitions to "wiped".
    for (let i = 0; i < 400; i += 1) {
      await service.stepRoomTick(roomId, WANDERERS_FIXED_TICK_SECONDS);
      if (service.getCompactSnapshot(roomId)?.roomState.phase === "wiped") {
        break;
      }
    }
    expect(service.getCompactSnapshot(roomId)?.roomState.phase).toBe("wiped");
  });

  test("reconnect preserves downed state & recovery sync, and allowLabMutations === false blocks admin mutations", async () => {
    const { roomId, runId } = await setupRoom({
      allowLabMutations: false,
      seed: 55,
    });

    // Unauthorized admin actions and custom test-cast MUST be blocked in non-lab multiplayer rooms.
    const blockedRestore = await gateway.wanderersAdminAction(
      {
        action: { kind: "full-restore" },
        roomId,
        runId,
      },
      createMockClient("sock-a"),
    );
    expect(blockedRestore.ok).toBe(false);
    if (!blockedRestore.ok) {
      expect(blockedRestore.error.code).toBe("INVALID_REQUEST");
    }

    const blockedSpawn = await gateway.wanderersAdminAction(
      {
        action: {
          enemyKind: "slime",
          kind: "spawn-enemy",
          position: { x: 0, y: 0 },
        },
        roomId,
        runId,
      },
      createMockClient("sock-a"),
    );
    expect(blockedSpawn.ok).toBe(false);

    const blockedTestCast = await gateway.wanderersSubmitCommand(
      {
        command: {
          actorId: HOST_PLAYER.id,
          aim: { x: 1, y: 0 },
          clientTick: 1,
          kind: "test-cast",
          recipe: createCustomConductRecipe(),
          seq: 1,
        },
        roomId,
        runId,
      },
      createMockClient("sock-a"),
    );
    expect(blockedTestCast.ok).toBe(false);

    // Advance enough ticks to confirm periodic compact recovery snapshot (< 64 KiB).
    receivedSnapshots = [];
    for (let i = 0; i < WANDERERS_PERIODIC_SNAPSHOT_TICKS; i += 1) {
      await service.stepRoomTick(roomId, WANDERERS_FIXED_TICK_SECONDS);
    }
    expect(receivedSnapshots.length).toBeGreaterThanOrEqual(1);
    const periodicSnap = receivedSnapshots[receivedSnapshots.length - 1];
    expect(measureSerializedBytes(periodicSnap)).toBeLessThan(
      WANDERERS_MAX_SNAPSHOT_BYTES,
    );

    // Guest advances seq, disconnects, reconnects on a new socket, and requests sync.
    const guestMove = await gateway.wanderersSubmitCommand(
      {
        command: {
          actorId: GUEST_PLAYER.id,
          clientTick: 31,
          moveInput: { x: 1, y: 0 },
          seq: 1,
          walkSlow: false,
        },
        roomId,
        runId,
      },
      createMockClient("sock-b"),
    );
    expect(guestMove.ok).toBe(true);

    await gateway.handleDisconnect(createMockClient("sock-b"));
    await store.disconnect("sock-b");

    const rejoined = await store.joinRoom(
      {
        gameId: WANDERERS_GAME_ID,
        player: GUEST_PLAYER,
        roomId,
      },
      "sock-b-reconnected",
    );
    expect(rejoined.ok).toBe(true);

    const syncAck = await gateway.wanderersRequestSync(
      { roomId },
      createMockClient("sock-b-reconnected"),
    );
    expect(syncAck.ok).toBe(true);
    const syncSnapshot = getOkSnapshot(syncAck);
    expect(syncSnapshot.roomState.runId).toBe(runId);
    expect(
      syncSnapshot.roomState.members[GUEST_PLAYER.id]?.lastProcessedSeq,
    ).toBe(1);
    expect(measureSerializedBytes(syncSnapshot)).toBeLessThan(
      WANDERERS_MAX_SNAPSHOT_BYTES,
    );

    // Late joiner can enter mid-run when under WANDERERS_MAX_PLAYERS.
    const lateJoin = await store.joinRoom(
      {
        gameId: WANDERERS_GAME_ID,
        player: LATE_PLAYER,
        roomId,
      },
      "sock-c",
    );
    expect(lateJoin.ok).toBe(true);
    const lateSync = await gateway.wanderersRequestSync(
      { roomId },
      createMockClient("sock-c"),
    );
    expect(lateSync.ok).toBe(true);
    expect(
      getOkSnapshot(lateSync).roomState.members[LATE_PLAYER.id],
    ).toBeDefined();

    // Solo room allows lab admin mutations even when allowLabMutations is false.
    const solo = await setupRoom({
      allowLabMutations: false,
      joinGuest: false,
    });
    const soloAdmin = await gateway.wanderersAdminAction(
      {
        action: { kind: "full-restore" },
        roomId: solo.roomId,
        runId: solo.runId,
      },
      createMockClient("sock-a"),
    );
    expect(soloAdmin.ok).toBe(true);

    // Explicit final leave deletes the solo room and cleans up in-memory state.
    await store.leaveRoom(solo.roomId, "sock-a");
    await service.handleExplicitLeave(solo.roomId, "sock-a");
    expect(service.hasActiveRoom(solo.roomId)).toBe(false);
  });

  test("downed reconnect stays downed, host transfer allows restarting run, and defeating boss triggers victory", async () => {
    const { roomId, runId } = await setupRoom({
      allowLabMutations: true,
      seed: 2025,
    });

    // Spawn a boss next to Guest so Guest gets downed while Host stays alive.
    await gateway.wanderersAdminAction(
      {
        action: {
          enemyKind: "meadow-boss",
          kind: "spawn-enemy",
          position: { x: 2, y: 0 },
        },
        roomId,
        runId,
      },
      createMockClient("sock-a"),
    );

    // Move Host far left across server ticks to avoid boss aggro.
    for (let i = 0; i < 40; i += 1) {
      await gateway.wanderersSubmitCommand(
        {
          command: {
            actorId: HOST_PLAYER.id,
            clientTick: i + 1,
            moveInput: { x: -1, y: 0 },
            seq: i + 1,
            walkSlow: false,
          },
          roomId,
          runId,
        },
        createMockClient("sock-a"),
      );
      await service.stepRoomTick(roomId, WANDERERS_FIXED_TICK_SECONDS);
    }

    for (let i = 0; i < 160; i += 1) {
      await service.stepRoomTick(roomId, WANDERERS_FIXED_TICK_SECONDS);
      if (
        service.getCompactSnapshot(roomId)?.roomState.members[GUEST_PLAYER.id]
          ?.status === "downed"
      ) {
        break;
      }
    }
    expect(
      service.getCompactSnapshot(roomId)?.roomState.members[GUEST_PLAYER.id]
        ?.status,
    ).toBe("downed");

    // Disconnect and reconnect Guest -> MUST remain downed (cannot dodge downed state).
    await gateway.handleDisconnect(createMockClient("sock-b"));
    await store.disconnect("sock-b");
    await store.joinRoom(
      { gameId: WANDERERS_GAME_ID, player: GUEST_PLAYER, roomId },
      "sock-b-2",
    );
    const reconnectedSync = await gateway.wanderersRequestSync(
      { roomId },
      createMockClient("sock-b-2"),
    );
    expect(reconnectedSync.ok).toBe(true);
    const reconnectedSnapshot = getOkSnapshot(reconnectedSync);
    expect(reconnectedSnapshot.roomState.members[GUEST_PLAYER.id]?.status).toBe(
      "downed",
    );
    expect(reconnectedSnapshot.roomState.members[GUEST_PLAYER.id]?.health).toBe(
      0,
    );

    // Host leaves -> Guest becomes host via GameRoomStore and can restart the run.
    const left = await store.leaveRoom(roomId, "sock-a");
    await service.handleExplicitLeave(roomId, "sock-a");
    expect(left.ok && left.room?.hostPlayerId).toBe(GUEST_PLAYER.id);

    const restarted = await gateway.wanderersStartRun(
      { allowLabMutations: true, roomId, seed: 3030 },
      createMockClient("sock-b-2"),
    );
    expect(restarted.ok).toBe(true);
    const newRunId = getOkSnapshot(restarted).roomState.runId;
    expect(newRunId).toBeDefined();
    expect(newRunId).not.toBe(runId);
    if (!newRunId) return;

    // Defeat the meadow-boss in the restarted run -> phase transitions to "victory".
    let seq = 1;
    for (let i = 0; i < 60; i += 1) {
      const snap = service.getCompactSnapshot(roomId);
      if (snap?.roomState.phase === "victory") break;
      const boss = snap?.roomState.enemies.find((enemy) => enemy.isBoss);
      const player = snap?.roomState.members[GUEST_PLAYER.id];
      if (!boss || !player) break;

      await gateway.wanderersSubmitCommand(
        {
          command: {
            actorId: GUEST_PLAYER.id,
            aim: {
              x: boss.position.x - player.position.x,
              y: boss.position.y - player.position.y,
            },
            clientTick: i + 1,
            inputPhase: "press",
            kind: "cast-slot",
            seq,
            slot: 2,
          },
          roomId,
          runId: newRunId,
        },
        createMockClient("sock-b-2"),
      );
      seq += 1;

      // Top off HP/mana inside authorized lab room so the boss kill test stays deterministic.
      await gateway.wanderersAdminAction(
        { action: { kind: "full-restore" }, roomId, runId: newRunId },
        createMockClient("sock-b-2"),
      );
      for (let t = 0; t < 15; t += 1) {
        await service.stepRoomTick(roomId, WANDERERS_FIXED_TICK_SECONDS);
      }
    }

    expect(service.getCompactSnapshot(roomId)?.roomState.phase).toBe("victory");
  });

  test("M1: evicts disconnected and finished rooms after grace period without leaking memory", async () => {
    service.setEmptyRoomCleanupMs(25);
    const { roomId, runId } = await setupRoom({
      allowLabMutations: false,
      joinGuest: false,
      seed: 101,
    });
    expect(service.hasActiveRoom(roomId)).toBe(true);

    // Disconnect final socket (Redis still retains room for reconnect grace).
    await gateway.handleDisconnect(createMockClient("sock-a"));
    await store.disconnect("sock-a");
    expect(await store.roomExists(roomId, WANDERERS_GAME_ID)).toBe(true);
    expect(service.hasActiveRoom(roomId)).toBe(true);

    // Cleanup timer evicts the room from memory after grace period even with autoTick disabled.
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(service.hasActiveRoom(roomId)).toBe(false);

    // Reconnect rehydrates from Redis cleanly and clears cleanup timer while connected.
    await store.joinRoom(
      { gameId: WANDERERS_GAME_ID, player: HOST_PLAYER, roomId },
      "sock-a-2",
    );
    const sync = await gateway.wanderersRequestSync(
      { roomId },
      createMockClient("sock-a-2"),
    );
    expect(sync.ok).toBe(true);
    expect(getOkSnapshot(sync).roomState.runId).toBe(runId);
    expect(service.hasActiveRoom(roomId)).toBe(true);

    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(service.hasActiveRoom(roomId)).toBe(true);

    // Simulate GameRoomGateway.leaveRoom deleting the room without calling handleExplicitLeave.
    await store.leaveRoom(roomId, "sock-a-2");
    await gateway.handleDisconnect(createMockClient("sock-a-2"));
    expect(service.hasActiveRoom(roomId)).toBe(false);

    // Finished room whose final member leaves via store.leaveRoom alone (no handleDisconnect /
    // handleExplicitLeave) is also evicted by the finished-room cleanup timer.
    const finished = await setupRoom({
      allowLabMutations: true,
      joinGuest: false,
      seed: 102,
    });
    const finishState = service.getCompactSnapshot(finished.roomId);
    expect(finishState).not.toBeNull();
    // Wipe the solo player to transition phase to "wiped".
    await gateway.wanderersAdminAction(
      {
        action: {
          enemyKind: "meadow-boss",
          kind: "spawn-enemy",
          position: { x: -2, y: 0 },
        },
        roomId: finished.roomId,
        runId: finished.runId,
      },
      createMockClient("sock-a"),
    );
    for (let i = 0; i < 200; i += 1) {
      await service.stepRoomTick(finished.roomId, WANDERERS_FIXED_TICK_SECONDS);
      if (
        service.getCompactSnapshot(finished.roomId)?.roomState.phase === "wiped"
      ) {
        break;
      }
    }
    expect(service.getCompactSnapshot(finished.roomId)?.roomState.phase).toBe(
      "wiped",
    );
    expect(service.hasActiveRoom(finished.roomId)).toBe(true);
    await store.leaveRoom(finished.roomId, "sock-a");
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(service.hasActiveRoom(finished.roomId)).toBe(false);
  });

  test("M2: stepRoomTick emits changedEnemies with updated positions when enemies chase players", async () => {
    const { roomId, runId } = await setupRoom({
      allowLabMutations: true,
      joinGuest: false,
      seed: 88,
    });
    const spawned = await gateway.wanderersAdminAction(
      {
        action: {
          enemyKind: "slime",
          kind: "spawn-enemy",
          position: { x: 8, y: 0 },
        },
        roomId,
        runId,
      },
      createMockClient("sock-a"),
    );
    expect(spawned.ok).toBe(true);
    const chaser = getOkSnapshot(spawned).roomState.enemies.find(
      (enemy) => enemy.position.x === 8 && enemy.position.y === 0,
    );
    expect(chaser).toBeDefined();
    if (!chaser) return;

    const initialX = chaser.position.x;
    const tick = await service.stepRoomTick(
      roomId,
      WANDERERS_FIXED_TICK_SECONDS,
    );
    expect(tick?.delta).not.toBeNull();
    const moved = tick?.delta?.changedEnemies.find(
      (enemy) => enemy.id === chaser.id,
    );
    expect(moved).toBeDefined();
    expect(moved?.position.x).toBeLessThan(initialX);
  });

  test("M3: hydrateWanderersCombatState preserves nextDeltaSeq, non-colliding nextEntitySeq, and bossDefeated", () => {
    const state = createWanderersRunState({
      allowLabMutations: true,
      players: [HOST_PLAYER],
      runId: "run-hydrate-1",
      runNonce: 1,
      seed: 77,
    });
    // Record 3 enemies as defeated, leaving 1 alive (simulating mid-run state).
    const defeated = state.enemies.slice(0, 3);
    for (const enemy of defeated) {
      state.defeatedEnemyIdSet.add(enemy.id);
      state.roomState.defeatedEnemyIds.push(enemy.id);
      if (enemy.isBoss) {
        state.bossDefeated = true;
      }
    }
    state.enemies = state.enemies.slice(3);
    state.nextDeltaSeq = 17;

    const snapshot = createCompactSnapshot(state);
    const rehydrated = hydrateWanderersCombatState(snapshot.roomState);

    expect(rehydrated.nextDeltaSeq).toBe(17);
    expect(rehydrated.nextEntitySeq).toBeGreaterThanOrEqual(5);

    const freshEnemy = spawnEnemy(rehydrated, "sprite", { x: 0, y: 0 });
    expect(freshEnemy).not.toBeNull();
    if (!freshEnemy) return;
    expect(rehydrated.defeatedEnemyIdSet.has(freshEnemy.id)).toBe(false);

    // Fresh enemy must take damage normally (no ID collision with defeatedEnemyIdSet).
    const hpBefore = freshEnemy.health;
    const cast = executeWanderersCommand(
      rehydrated,
      HOST_PLAYER.id,
      {
        actorId: HOST_PLAYER.id,
        aim: { x: 1, y: 0 },
        clientTick: 1,
        inputPhase: "press",
        kind: "cast-slot",
        seq: 1,
        slot: "basic-melee",
      },
      1,
    );
    expect(cast.accepted).toBe(true);
    expect(cast.delta?.seq).toBe(17);
    expect(freshEnemy.health).toBeLessThan(hpBefore);

    // Verify bossDefeated survives hydration even when enemyKillRecord is empty.
    rehydrated.bossDefeated = true;
    const bossSnap = createCompactSnapshot(rehydrated);
    const bossHydrated = hydrateWanderersCombatState(bossSnap.roomState);
    expect(bossHydrated.bossDefeated).toBe(true);
    bossHydrated.enemies = [];
    const tick = stepWanderersTick(bossHydrated, WANDERERS_FIXED_TICK_SECONDS);
    expect(bossHydrated.roomState.phase).toBe("victory");
    expect(tick.emitSnapshot).toBe(true);

    // Legacy snapshot without persisted nextEntitySeq still avoids ID collisions.
    const legacyState = JSON.parse(
      JSON.stringify(snapshot.roomState),
    ) as Record<string, unknown>;
    delete legacyState.nextEntitySeq;
    const legacyHydrated = hydrateWanderersCombatState(
      legacyState as unknown as WanderersCompactSnapshot["roomState"],
    );
    const legacySpawn = spawnEnemy(legacyHydrated, "slime", { x: 0, y: 0 });
    expect(legacySpawn).not.toBeNull();
    if (legacySpawn) {
      expect(legacyHydrated.defeatedEnemyIdSet.has(legacySpawn.id)).toBe(false);
    }
  });

  test("M4: 4-player active run reserves disconnected seat against 5th joiner and restores original player", async () => {
    const p3 = { id: "player-c", name: "Cara" };
    const p4 = { id: "player-d", name: "Dan" };
    const p5 = { id: "player-e", name: "Eve" };
    const { roomId, runId } = await setupRoom({
      allowLabMutations: false,
      seed: 314,
    });
    expect(
      (
        await store.joinRoom(
          { gameId: WANDERERS_GAME_ID, player: p3, roomId },
          "sock-c",
        )
      ).ok,
    ).toBe(true);
    expect(
      (
        await store.joinRoom(
          { gameId: WANDERERS_GAME_ID, player: p4, roomId },
          "sock-d",
        )
      ).ok,
    ).toBe(true);

    // Restart run with all 4 players in roster.
    const restarted = await gateway.wanderersStartRun(
      { allowLabMutations: false, roomId, seed: 315 },
      createMockClient("sock-a"),
    );
    expect(restarted.ok).toBe(true);
    const activeRunId = getOkSnapshot(restarted).roomState.runId ?? runId;

    await gateway.wanderersSubmitCommand(
      {
        command: {
          actorId: p4.id,
          aim: { x: 1, y: 0 },
          clientTick: 1,
          kind: "aim",
          seq: 7,
        },
        roomId,
        runId: activeRunId,
      },
      createMockClient("sock-d"),
    );

    // Player 4 disconnects -> seat stays reserved; player 5 gets ROOM_FULL.
    await gateway.handleDisconnect(createMockClient("sock-d"));
    await store.disconnect("sock-d");

    const fifthJoin = await store.joinRoom(
      { gameId: WANDERERS_GAME_ID, player: p5, roomId },
      "sock-e",
    );
    expect(fifthJoin.ok).toBe(false);
    if (!fifthJoin.ok) {
      expect(fifthJoin.error.code).toBe("ROOM_FULL");
    }

    // Player 4 reconnects on a new socket and keeps seq 7.
    const rejoined = await store.joinRoom(
      { gameId: WANDERERS_GAME_ID, player: p4, roomId },
      "sock-d-2",
    );
    expect(rejoined.ok).toBe(true);
    const sync = await gateway.wanderersRequestSync(
      { roomId },
      createMockClient("sock-d-2"),
    );
    expect(sync.ok).toBe(true);
    expect(getOkSnapshot(sync).roomState.members[p4.id]?.lastProcessedSeq).toBe(
      7,
    );
  });

  test("M5: burst move and revive-step commands within one server tick cannot exceed 1 tick of budget", () => {
    const state = createWanderersRunState({
      allowLabMutations: true,
      players: [HOST_PLAYER, GUEST_PLAYER],
      runId: "run-burst-1",
      runNonce: 1,
      seed: 9,
    });
    const hostActor = state.actors[HOST_PLAYER.id];
    const guestActor = state.actors[GUEST_PLAYER.id];
    if (!hostActor || !guestActor) {
      throw new Error("Expected both actors");
    }
    const startX = hostActor.position.x;

    // 25 move commands in the same server tick must only move 1 tick of distance.
    for (let seq = 1; seq <= 25; seq += 1) {
      const result = executeWanderersCommand(
        state,
        HOST_PLAYER.id,
        {
          actorId: HOST_PLAYER.id,
          clientTick: seq,
          moveInput: { x: 1, y: 0 },
          seq,
          walkSlow: false,
        },
        2,
      );
      expect(result.accepted).toBe(true);
    }
    const oneTickDistance = hostActor.position.x - startX;
    expect(
      Math.abs(oneTickDistance - 7.5 * WANDERERS_FIXED_TICK_SECONDS),
    ).toBeLessThan(0.0001);

    // 25 revive-step commands (each requesting 0.1s) in the same server tick must only grant 1 fixed tick.
    hostActor.position = { x: 0, y: 0 };
    guestActor.position = { x: 1, y: 0 };
    guestActor.status = "downed";
    guestActor.health = 0;
    guestActor.downedReviveProgress = 0;

    for (let seq = 26; seq <= 50; seq += 1) {
      executeWanderersCommand(
        state,
        HOST_PLAYER.id,
        {
          actorId: HOST_PLAYER.id,
          clientTick: seq,
          dtSeconds: 0.1,
          kind: "revive-step",
          seq,
        },
        2,
      );
    }
    expect(guestActor.status).toBe("downed");
    expect(
      Math.abs(
        guestActor.downedReviveProgress -
          WANDERERS_FIXED_TICK_SECONDS / WANDERERS_REVIVE_SECONDS,
      ),
    ).toBeLessThan(0.0001);

    // Advancing the server tick grants another fixed tick of revive budget.
    stepWanderersTick(state, WANDERERS_FIXED_TICK_SECONDS);
    executeWanderersCommand(
      state,
      HOST_PLAYER.id,
      {
        actorId: HOST_PLAYER.id,
        clientTick: 51,
        dtSeconds: 0.1,
        kind: "revive-step",
        seq: 51,
      },
      2,
    );
    expect(
      Math.abs(
        guestActor.downedReviveProgress -
          (WANDERERS_FIXED_TICK_SECONDS * 2) / WANDERERS_REVIVE_SECONDS,
      ),
    ).toBeLessThan(0.0001);
  });

  test("M6: rejects oversized/unknown status IDs, caps defeat records, and keeps worst-case snapshots under 64 KiB", async () => {
    const { roomId, runId } = await setupRoom({
      allowLabMutations: true,
      seed: 404,
    });

    const oversizedRecipe: PowerRecipe = {
      ...createCustomConductRecipe(),
      id: "oversized-status-recipe",
      nodes: [
        {
          category: "status",
          duration: { kind: "seconds", seconds: 4 },
          featureId: `status:${"a".repeat(120)}`,
          nodeId: "bad-long",
          params: { durationSeconds: 4, magnitude: 1 },
          timing: "on-impact",
        },
      ],
    };
    const rejectedTestCast = await gateway.wanderersSubmitCommand(
      {
        command: {
          actorId: HOST_PLAYER.id,
          aim: { x: 1, y: 0 },
          clientTick: 1,
          kind: "test-cast",
          recipe: oversizedRecipe,
          seq: 1,
        },
        roomId,
        runId,
      },
      createMockClient("sock-a"),
    );
    expect(rejectedTestCast.ok).toBe(false);
    if (!rejectedTestCast.ok) {
      expect(rejectedTestCast.error.code).toBe("INVALID_REQUEST");
    }

    const unknownEquip = await gateway.wanderersAdminAction(
      {
        action: {
          kind: "equip-slot",
          recipe: {
            ...createCustomConductRecipe(),
            id: "unknown-status-recipe",
            nodes: [
              {
                category: "status",
                featureId: "status:not-a-real-status",
                nodeId: "bad-unknown",
                params: {},
                timing: "on-impact",
              },
            ],
          },
          slotIndex: 0,
        },
        roomId,
        runId,
      },
      createMockClient("sock-a"),
    );
    expect(unknownEquip.ok).toBe(false);

    // Worst-case snapshot: 4 max-name/id players, 32 enemies x 16 statuses, 512 defeated IDs.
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
      allowLabMutations: true,
      players: [0, 1, 2, 3].map((i) => ({
        id: `p${i}-${"x".repeat(120)}`,
        name: `Player${i}-${"N".repeat(32)}`,
      })),
      runId: "run-stress-1",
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
    stressState.bossDefeated = true;
    for (let i = 1; i <= WANDERERS_MAX_DEFEATED_IDS + 20; i += 1) {
      const id = `enemy-1-${i}`;
      stressState.defeatedEnemyIdSet.add(id);
      stressState.roomState.defeatedEnemyIds.push(id);
      stressState.credits.enemyKillRecord[id] = {
        assistActorIds: [],
        isBoss: i === 1,
        killerActorId: "p0",
        tick: i,
      };
    }

    const stressSnapshot = createCompactSnapshot(stressState);
    expect(stressSnapshot.roomState.enemies).toHaveLength(
      WANDERERS_MAX_ENEMIES,
    );
    expect(stressSnapshot.roomState.defeatedEnemyIds).toHaveLength(
      WANDERERS_MAX_DEFEATED_IDS,
    );
    expect(stressState.defeatedEnemyIdSet.size).toBe(
      WANDERERS_MAX_DEFEATED_IDS,
    );
    expect(Object.keys(stressState.credits.enemyKillRecord)).toHaveLength(
      WANDERERS_MAX_DEFEATED_IDS,
    );
    expect(stressState.bossDefeated).toBe(true);
    expect(measureSerializedBytes(stressSnapshot)).toBeLessThan(
      WANDERERS_MAX_SNAPSHOT_BYTES,
    );

    // Recipe with >8 valid statuses applies at most 8, and enemies cap at 16 distinct statuses.
    const capState = createWanderersRunState({
      allowLabMutations: true,
      players: [HOST_PLAYER],
      runId: "run-status-cap-1",
      runNonce: 1,
      seed: 1001,
    });
    capState.enemies = [];
    const target = spawnEnemy(capState, "meadow-boss", { x: 0, y: 0 });
    expect(target).not.toBeNull();
    if (!target) return;
    const capRes1 = executeWanderersCommand(
      capState,
      HOST_PLAYER.id,
      {
        actorId: HOST_PLAYER.id,
        aim: { x: 1, y: 0 },
        clientTick: 1,
        kind: "test-cast",
        recipe: {
          ...createCustomConductRecipe(),
          costs: { cooldownSeconds: 0.1, manaCost: 0, maxCharges: 1 },
          delivery: "area",
          geometry: { count: 1, pattern: "ring", radius: 4, range: 4 },
          id: "ten-status-recipe",
          nodes: maxStatuses.slice(0, 10).map((statusId, index) => ({
            category: "status" as const,
            duration: { kind: "seconds" as const, seconds: 6 },
            featureId: `status:${statusId}`,
            nodeId: `cap-node-${index}`,
            params: { durationSeconds: 6, magnitude: 1 },
            timing: "on-impact" as const,
          })),
        },
        seq: 1,
      },
      1,
    );
    expect(capRes1.accepted).toBe(true);
    expect(
      target.statuses.length <= WANDERERS_MAX_IMPACT_STATUSES_PER_RECIPE,
    ).toBe(true);

    // Pre-fill enemy to max 16 statuses, then hit with another valid status ("wet") -> stays <= 16.
    target.statuses = maxStatuses
      .slice(0, WANDERERS_MAX_STATUSES_PER_ENEMY)
      .map((id) => ({
        appliedBy: HOST_PLAYER.id,
        id,
        magnitude: 1,
        remainingSeconds: 6,
        stacks: 1,
      }));
    stepWanderersTick(capState, 0.2);
    executeWanderersCommand(
      capState,
      HOST_PLAYER.id,
      {
        actorId: HOST_PLAYER.id,
        aim: { x: 1, y: 0 },
        clientTick: 2,
        kind: "test-cast",
        recipe: {
          ...createCustomConductRecipe(),
          costs: { cooldownSeconds: 0.1, manaCost: 0, maxCharges: 1 },
          delivery: "area",
          geometry: { count: 1, pattern: "ring", radius: 4, range: 4 },
          id: "overflow-wet-recipe",
          nodes: [
            {
              category: "status",
              duration: { kind: "seconds", seconds: 6 },
              featureId: "status:wet",
              nodeId: "overflow-wet",
              params: { durationSeconds: 6, magnitude: 1 },
              timing: "on-impact",
            },
          ],
        },
        seq: 2,
      },
      1,
    );
    expect(target.statuses.length).toBe(WANDERERS_MAX_STATUSES_PER_ENEMY);
  });

  test("coop-wilds mode spawns zero Sanctum enemies, syncs full Wilds coordinates, enforces host-only world checkpoints, and recovers late joiners", async () => {
    const receivedCoopFrames: Array<{ roomId: string; runId: string }> = [];
    service.setBroadcaster({
      emitCoopFrame: (roomId, frame) => {
        receivedCoopFrames.push({ roomId, runId: frame.runId });
      },
      emitDelta: () => {},
      emitSnapshot: () => {},
    });

    const created = await store.createRoom(
      {
        gameId: WANDERERS_GAME_ID,
        initialState: {},
        maxPlayers: 4,
        player: HOST_PLAYER,
      },
      "sock-host",
    );
    expect(created.ok).toBe(true);
    const roomId = created.room?.id ?? "";

    await store.joinRoom(
      {
        gameId: WANDERERS_GAME_ID,
        player: GUEST_PLAYER,
        roomId,
      },
      "sock-ally",
    );

    service.setAutoTickEnabled(true);
    const started = await gateway.wanderersStartRun(
      { initialZone: "wilds", mode: "coop-wilds", roomId, seed: 777 },
      createMockClient("sock-host"),
    );
    expect(started.ok).toBe(true);
    const snap = getOkSnapshot(started);
    const runId = snap.roomState.runId ?? "";
    expect(snap.roomState.mode).toBe("coop-wilds");
    // ZERO phantom Sanctum enemies spawned!
    expect(snap.roomState.enemies).toHaveLength(0);
    // Everyone starts in the Sanctum (x <= -224), also after a backend restart.
    const restored = hydrateWanderersCombatState(snap.roomState);
    for (const member of Object.values(snap.roomState.members)) {
      expect(member.position.x).toBeLessThan(-224);
      expect(restored.actors[member.id]?.position).toEqual(member.position);
    }
    ensureActorInRun(restored, { id: "late-joiner", name: "Late" });
    expect(restored.actors["late-joiner"]?.position.x).toBeLessThan(-224);

    // Non-host world spoofing is ignored while non-host far Wilds position is accepted
    const allySync = await gateway.wanderersSyncCoopFrame(
      {
        player: {
          activity: "walking",
          affinityPath: "frost",
          dodgeRemainingSeconds: 0,
          evolutionTier: 1,
          facing: 1,
          health: 100,
          id: GUEST_PLAYER.id,
          level: 5,
          mana: 90,
          maxHealth: 100,
          maxMana: 100,
          name: GUEST_PLAYER.name,
          position: { x: -38.5, y: 24.2 },
          reviveProgress: 0,
          seq: 1,
          status: "alive",
          velocity: { x: -3, y: 2 },
        },
        roomId,
        runId,
        world: {
          ackedDamageSeqByActor: {},
          bossDefeated: true,
          collectedPickupIds: ["spoofed"],
          defeatedEnemyIds: ["spoofed"],
          droppedPickups: [],
          enemies: [],
          enemyProjectiles: [],
          hostId: GUEST_PLAYER.id,
          phase: "victory",
          tick: 99,
        },
        zone: "wilds",
      },
      createMockClient("sock-ally"),
    );
    expect(allySync.ok).toBe(true);

    // Spoofing another player's ID is rejected
    const spoofed = await gateway.wanderersSyncCoopFrame(
      {
        player: {
          activity: "idle",
          affinityPath: null,
          dodgeRemainingSeconds: 0,
          evolutionTier: 0,
          facing: 1,
          health: 0,
          id: HOST_PLAYER.id,
          level: 1,
          mana: 100,
          maxHealth: 100,
          maxMana: 100,
          name: HOST_PLAYER.name,
          position: { x: 0, y: 0 },
          reviveProgress: 0,
          seq: 2,
          status: "downed",
          velocity: { x: 0, y: 0 },
        },
        roomId,
        runId,
        zone: "wilds",
      },
      createMockClient("sock-ally"),
    );
    expect(spoofed.ok).toBe(false);

    // Host checkpoint IS accepted and stored for recovery sync
    const hostSync = await gateway.wanderersSyncCoopFrame(
      {
        player: {
          activity: "dodging",
          affinityPath: "ember",
          dodgeRemainingSeconds: 0.2,
          evolutionTier: 1,
          facing: -1,
          health: 95,
          id: HOST_PLAYER.id,
          level: 6,
          mana: 80,
          maxHealth: 120,
          maxMana: 100,
          name: HOST_PLAYER.name,
          position: { x: 42.0, y: -48.5 },
          reviveProgress: 0,
          seq: 1,
          status: "alive",
          velocity: { x: 0, y: -6 },
        },
        roomId,
        runId,
        world: {
          ackedDamageSeqByActor: { [GUEST_PLAYER.id]: 1 },
          bossDefeated: false,
          collectedPickupIds: ["forage-fire-1"],
          defeatedEnemyIds: ["slime-1"],
          droppedPickups: [],
          enemies: [],
          enemyProjectiles: [],
          hostId: HOST_PLAYER.id,
          phase: "playing",
          tick: 12,
        },
        zone: "wilds",
      },
      createMockClient("sock-host"),
    );
    expect(hostSync.ok).toBe(true);
    expect(receivedCoopFrames.length).toBe(2);

    // Recovery sync returns cached coopWorld + coopPlayers with full Wilds coordinates intact
    const recovered = await gateway.wanderersRequestSync(
      { roomId },
      createMockClient("sock-ally"),
    );
    const recSnap = getOkSnapshot(recovered);
    expect(recSnap.coopWorld?.defeatedEnemyIds).toEqual(["slime-1"]);
    expect(recSnap.coopWorld?.collectedPickupIds).toEqual(["forage-fire-1"]);
    expect(recSnap.coopPlayers?.[GUEST_PLAYER.id]?.position.x).toBe(-38.5);
    expect(recSnap.coopPlayers?.[HOST_PLAYER.id]?.position.y).toBe(-48.5);

    service.setAutoTickEnabled(false);
  });
});
