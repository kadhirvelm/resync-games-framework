import { beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import {
  getWanderersCoopSpawn,
  WANDERERS_GAME_ID,
  type WanderersCoopFrameBroadcast,
  type WanderersCoopSyncPayload,
  type WanderersCoopWorldCheckpoint,
} from "@resync-game-framework/api";
import { MockRedisService } from "../../infra/redis/__tests__/mockRedis.module";
import type { RedisService } from "../../infra/redis/redis.service";
import { GameRoomStore } from "../game-room.store";
import { WanderersRoomGateway } from "../wanderers-room.gateway";
import { WanderersRoomService } from "../wanderers-room.service";

const HOST = { id: "player-a", name: "Alice" };
const ALLY = { id: "player-b", name: "Bob" };
const TOKEN = "0123456789abcdef0123456789abcdef";

/** Builds an idle player packet. */
function player(id: string, seq = 1): WanderersCoopSyncPayload["player"] {
  return {
    activity: "idle",
    affinityPath: null,
    dodgeRemainingSeconds: 0,
    evolutionTier: 0,
    facing: 1,
    health: 100,
    id,
    level: 1,
    mana: 100,
    maxHealth: 100,
    maxMana: 100,
    name: id,
    position: { x: 0, y: 0 },
    reviveProgress: 0,
    seq,
    status: "alive",
    velocity: { x: 0, y: 0 },
  };
}

/** Builds a host world with one enemy. */
function world(
  tick: number,
  patch: Partial<WanderersCoopWorldCheckpoint> = {},
): WanderersCoopWorldCheckpoint {
  return {
    ackedDamageSeqByActor: {},
    bossDefeated: false,
    collectedPickupIds: ["berry"],
    defeatedEnemyIds: ["slime-9"],
    droppedPickups: [],
    enemies: [],
    enemyProjectiles: [],
    hostId: HOST.id,
    phase: "playing",
    tick,
    ...patch,
  };
}

describe("Wanderers co-op reliability", () => {
  let frames: WanderersCoopFrameBroadcast[];
  let redis: MockRedisService;
  let roomId: string;
  let runId: string;
  let service: WanderersRoomService;
  let snapshotBroadcasts: number;
  let store: GameRoomStore;

  beforeEach(async () => {
    setSystemTime();
    frames = [];
    snapshotBroadcasts = 0;
    redis = new MockRedisService();
    store = new GameRoomStore(redis as unknown as RedisService);
    service = new WanderersRoomService(store);
    service.setBroadcaster({
      emitCoopFrame: (_roomId, frame) => frames.push(frame),
      emitDelta: () => {},
      emitSnapshot: () => {
        snapshotBroadcasts += 1;
      },
    });
    const created = await store.createRoom(
      {
        gameId: WANDERERS_GAME_ID,
        initialState: {},
        maxPlayers: 4,
        player: HOST,
        resumeToken: TOKEN,
      },
      "sock-host",
    );
    roomId = created.room?.id ?? "";
    await store.joinRoom(
      { gameId: WANDERERS_GAME_ID, player: ALLY, roomId },
      "sock-ally",
    );
    const started = await service.startRun(
      { initialZone: "wilds", mode: "coop-wilds", roomId, seed: 7 },
      "sock-host",
    );
    if (!started.ok) throw new Error(started.error.message);
    runId = started.snapshot?.roomState.runId ?? "";
    snapshotBroadcasts = 0;
  });

  /** Sends one co-op frame. */
  function send(
    id: string,
    socketId: string,
    extra: Partial<WanderersCoopSyncPayload> = {},
  ) {
    return service.syncCoopFrame(
      { player: player(id), roomId, runId, zone: "wilds", ...extra },
      socketId,
    );
  }

  test("a busy socket can drop guest movement but not Seeds or visual-only casts", async () => {
    const gateway = new WanderersRoomGateway(service);
    const sent: WanderersCoopFrameBroadcast[] = [];
    const target = {
      emit: (_event: string, frame: WanderersCoopFrameBroadcast) =>
        sent.push(frame),
      volatile: { emit: () => undefined },
    };
    gateway.server = {
      to: () => ({ except: () => target }),
    } as unknown as typeof gateway.server;
    await send(ALLY.id, "sock-ally");
    await send(ALLY.id, "sock-ally", {
      player: {
        ...player(ALLY.id, 2),
        echoes: [
          {
            affinity: "verdant",
            id: "seed",
            position: { x: 1, y: 2 },
            remainingSeconds: 8,
          },
        ],
      },
    });
    await send(ALLY.id, "sock-ally", {
      player: {
        ...player(ALLY.id, 3),
        visuals: { hazards: [{ id: "patch" }] },
      },
    });
    expect(sent.map((frame) => frame.player.seq)).toEqual([2, 3]);
  });

  test("relays frames without waiting for a Redis checkpoint", async () => {
    let release = () => {};
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    const mutate = store.mutateServerRoom.bind(store);
    store.mutateServerRoom = (async (
      ...args: Parameters<typeof store.mutateServerRoom>
    ) => {
      await blocked;
      return mutate(...args);
    }) as typeof store.mutateServerRoom;

    expect((await send(HOST.id, "sock-host", { world: world(1) })).ok).toBe(
      true,
    );
    expect((await send(HOST.id, "sock-host", { world: world(2) })).ok).toBe(
      true,
    );
    expect(frames.map((frame) => frame.world?.tick)).toEqual([1, 2]);
    release();
  });

  test("relays a player's effects, dropping malformed or oversized ones", async () => {
    const echoes = [
      {
        affinity: "verdant" as const,
        id: "seed",
        position: { x: 1, y: 1 },
        remainingSeconds: 5,
      },
    ];
    const sendVisuals = (visuals: unknown, seq: number) =>
      send(HOST.id, "sock-host", {
        player: {
          ...player(HOST.id, seq),
          echoes,
          skillIds: ["evo-class-verdant"],
          visuals: visuals as Record<string, unknown>,
        },
      });
    await sendVisuals({ hazards: [{ id: "patch" }] }, 1);
    await sendVisuals({ hazards: "x".repeat(40_000) }, 2);
    await sendVisuals(["not a snapshot"], 3);
    expect(frames.map((frame) => frame.player.visuals)).toEqual([
      { hazards: [{ id: "patch" }] },
      undefined,
      undefined,
    ]);
    expect(frames[0]?.player.echoes).toEqual(echoes);
    expect(frames[0]?.player.skillIds).toEqual(["evo-class-verdant"]);
  });

  test("a failing checkpoint never rejects live gameplay", async () => {
    store.mutateServerRoom = (async () => {
      throw new Error("lock timeout");
    }) as typeof store.mutateServerRoom;
    const ack = await send(HOST.id, "sock-host", {
      world: world(1, { bossDefeated: true }),
    });
    expect(ack.ok).toBe(true);
    expect(frames[0]?.phase).toBe("victory");
  });

  test("saves once per phase change instead of on every frame after victory", async () => {
    let writes = 0;
    const mutate = store.mutateServerRoom.bind(store);
    store.mutateServerRoom = (async (
      ...args: Parameters<typeof store.mutateServerRoom>
    ) => {
      writes += 1;
      return mutate(...args);
    }) as typeof store.mutateServerRoom;
    for (let tick = 1; tick <= 20; tick += 1) {
      await send(HOST.id, "sock-host", {
        world: world(tick, { bossDefeated: true }),
      });
    }
    expect(writes).toBe(1);
  });

  test("drops reordered worlds and merges partial ones for recovery", async () => {
    const enemy = {
      burnRemainingSeconds: 0,
      chillRemainingSeconds: 0,
      facing: 1 as const,
      health: 50,
      id: "slime-1",
      maxHealth: 50,
      poisonStacks: 0,
      position: { x: 1, y: 1 },
      stunRemainingSeconds: 0,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
      velocity: { x: 0, y: 0 },
    };
    await send(HOST.id, "sock-host", {
      world: world(5, { enemies: [enemy, { ...enemy, id: "slime-2" }] }),
    });
    await send(HOST.id, "sock-host", {
      world: world(6, {
        collectedPickupIds: [],
        defeatedEnemyIds: [],
        enemies: [{ ...enemy, health: 20 }],
        partial: true,
      }),
    });
    await send(HOST.id, "sock-host", { world: world(4) });
    expect(frames[frames.length - 1]?.world).toBeUndefined();

    const recovery = await service.requestSync({ roomId }, "sock-ally");
    if (!recovery.ok) throw new Error(recovery.error.message);
    const saved = recovery.snapshot?.coopWorld;
    expect(saved?.partial).toBeUndefined();
    expect(saved?.enemies.map((e) => [e.id, e.health])).toEqual([
      ["slime-1", 20],
      ["slime-2", 50],
    ]);
    expect(saved?.collectedPickupIds).toEqual(["berry"]);
    expect(snapshotBroadcasts).toBe(0);
  });

  test("relays positions anywhere on the map without pinning them", async () => {
    await send(HOST.id, "sock-host", {
      player: { ...player(HOST.id), position: { x: 95, y: -20 } },
    });
    expect(frames[0]?.player.position).toEqual({ x: 95, y: -20 });
  });

  test("an active teammate takes over when the host goes silent", async () => {
    await send(HOST.id, "sock-host", { world: world(1) });
    expect((await send(ALLY.id, "sock-ally")).ok).toBe(true);
    setSystemTime(new Date(Date.now() + 6_000));
    const ack = await send(ALLY.id, "sock-ally");
    expect(ack.ok && ack.room?.hostPlayerId).toBe(ALLY.id);
    await send(ALLY.id, "sock-ally", { world: world(2) });
    expect(frames[frames.length - 1]?.world?.hostId).toBe(ALLY.id);
    setSystemTime();
  });

  test("a dropped client reclaims its seat only with its private token", async () => {
    const intruder = await store.joinRoom(
      {
        gameId: WANDERERS_GAME_ID,
        player: HOST,
        resumeToken: "f".repeat(32),
        roomId,
      },
      "sock-intruder",
    );
    expect(intruder.ok).toBe(false);
    const resumed = await store.joinRoom(
      { gameId: WANDERERS_GAME_ID, player: HOST, resumeToken: TOKEN, roomId },
      "sock-host-2",
    );
    expect(resumed.ok).toBe(true);
    expect(JSON.stringify(resumed)).not.toContain(TOKEN);
    const member = await store.findMember(
      roomId,
      WANDERERS_GAME_ID,
      "sock-host-2",
    );
    expect(member?.member.id).toBe(HOST.id);
    expect(JSON.stringify(member)).not.toContain(TOKEN);
  });

  test("a friend can take the seat of someone who left for good", async () => {
    for (const id of ["c", "d"]) {
      await store.joinRoom(
        { gameId: WANDERERS_GAME_ID, player: { id, name: id }, roomId },
        `sock-${id}`,
      );
      expect((await send(id, `sock-${id}`)).ok).toBe(true);
    }
    await store.leaveRoom(roomId, "sock-c");
    await service.handleExplicitLeave(roomId, "sock-c");
    await store.joinRoom(
      { gameId: WANDERERS_GAME_ID, player: { id: "e", name: "e" }, roomId },
      "sock-e",
    );
    expect((await send("e", "sock-e")).ok).toBe(true);
  });

  test("requestSync after disconnect and resume returns saved player position", async () => {
    const savedPosition = { x: 42, y: -17 };
    expect(
      (
        await send(HOST.id, "sock-host", {
          player: { ...player(HOST.id, 5), position: savedPosition },
        })
      ).ok,
    ).toBe(true);

    await store.disconnect("sock-host");
    await service.handleDisconnect("sock-host");

    const resumed = await store.joinRoom(
      { gameId: WANDERERS_GAME_ID, player: HOST, resumeToken: TOKEN, roomId },
      "sock-host-resumed",
    );
    expect(resumed.ok).toBe(true);

    const sync = await service.requestSync({ roomId }, "sock-host-resumed");
    expect(sync.ok).toBe(true);
    if (!sync.ok) return;
    expect(sync.snapshot?.coopPlayers?.[HOST.id]?.position).toEqual(
      savedPosition,
    );
    expect(sync.snapshot?.roomState.members[HOST.id]?.position).toEqual(
      savedPosition,
    );
  });

  test("coop-wilds starts in Haven Town and requires unanimous vote to enter the Tower", async () => {
    const fresh = await service.startRun(
      { mode: "coop-wilds", roomId, seed: 11 },
      "sock-host",
    );
    expect(fresh.ok).toBe(true);
    if (!fresh.ok) return;
    const homeRunId = fresh.snapshot?.roomState.runId ?? "";
    expect(fresh.snapshot?.roomState.zone).toBe("home");
    expect(fresh.snapshot?.roomState.towerVotePlayerIds).toEqual([]);

    // Host votes to enter: 1/2 stays in Haven Town.
    const hostVote = await service.syncCoopFrame(
      {
        events: [
          {
            actorId: HOST.id,
            eventId: "vote-1",
            kind: "tower-vote",
            vote: "enter",
          },
        ],
        player: player(HOST.id, 1),
        roomId,
        runId: homeRunId,
        zone: "home",
      },
      "sock-host",
    );
    expect(hostVote.ok).toBe(true);
    expect(frames[frames.length - 1]?.zone).toBe("home");
    expect(frames[frames.length - 1]?.towerVotePlayerIds).toEqual([HOST.id]);

    // Host can cancel their vote before everyone agrees.
    await service.syncCoopFrame(
      {
        events: [
          {
            actorId: HOST.id,
            eventId: "vote-2",
            kind: "tower-vote",
            vote: "cancel",
          },
        ],
        player: player(HOST.id, 2),
        roomId,
        runId: homeRunId,
        zone: "home",
      },
      "sock-host",
    );
    expect(frames[frames.length - 1]?.towerVotePlayerIds).toEqual([]);

    // Both host and ally vote to enter: 2/2 transitions everyone into the Tower!
    await service.syncCoopFrame(
      {
        events: [
          {
            actorId: HOST.id,
            eventId: "vote-3",
            kind: "tower-vote",
            vote: "enter",
          },
        ],
        player: player(HOST.id, 3),
        roomId,
        runId: homeRunId,
        zone: "home",
      },
      "sock-host",
    );
    const allyVote = await service.syncCoopFrame(
      {
        events: [
          {
            actorId: ALLY.id,
            eventId: "vote-4",
            kind: "tower-vote",
            vote: "enter",
          },
        ],
        player: { ...player(ALLY.id, 1), position: { x: 0, y: 4.5 } },
        roomId,
        runId: homeRunId,
        zone: "home",
      },
      "sock-ally",
    );
    expect(allyVote.ok).toBe(true);
    expect(frames[frames.length - 1]?.zone).toBe("wilds");
    expect(frames[frames.length - 1]?.towerVotePlayerIds).toEqual([]);
    // Broadcast frame & authoritative member positions reset to Sanctum (< -224), never Frostspire (0, 4.5).
    expect(frames[frames.length - 1]?.player.position.x ?? 0).toBeLessThan(
      -224,
    );
    expect(snapshotBroadcasts).toBeGreaterThanOrEqual(2);
    if (allyVote.ok) {
      expect(allyVote.snapshot?.roomState.zone).toBe("wilds");
      expect(Object.keys(allyVote.snapshot?.coopPlayers ?? {})).toEqual([]);
      for (const member of Object.values(
        allyVote.snapshot?.roomState.members ?? {},
      )) {
        expect(member.position.x).toBeLessThan(-224);
      }
    }
  });

  test("drops Haven Town frames that arrive after the party entered the Tower", async () => {
    const started = await service.startRun(
      { mode: "coop-wilds", roomId, seed: 12 },
      "sock-host",
    );
    if (!started.ok) throw new Error("The run should start.");
    const runId = started.snapshot?.roomState.runId ?? "";
    for (const [id, socket] of [
      [HOST.id, "sock-host"],
      [ALLY.id, "sock-ally"],
    ] as const) {
      await service.syncCoopFrame(
        {
          events: [
            {
              actorId: id,
              eventId: `open-${id}`,
              kind: "tower-vote",
              vote: "enter",
            },
          ],
          player: player(id, 1),
          roomId,
          runId,
          zone: "home",
        },
        socket,
      );
    }
    const relayed = frames.length;
    expect(frames[relayed - 1]?.partySize).toBe(2);
    expect(frames[relayed - 1]?.zone).toBe("wilds");

    const late = await service.syncCoopFrame(
      {
        player: { ...player(HOST.id, 2), position: { x: 0, y: -2 } },
        roomId,
        runId,
        zone: "home",
      },
      "sock-host",
    );
    expect(frames.length).toBe(relayed);
    if (!late.ok) throw new Error("A late frame should not be an error.");
    expect(late.snapshot?.roomState.zone).toBe("wilds");
    expect(late.snapshot?.coopPlayers).toEqual({});

    await service.syncCoopFrame(
      {
        player: { ...player(HOST.id, 3), position: { x: -233, y: 0 } },
        roomId,
        runId,
        zone: "wilds",
      },
      "sock-host",
    );
    expect(frames.length).toBe(relayed + 1);
  });

  test("refuses malformed positions instead of moving players to Frostspire", async () => {
    await send(HOST.id, "sock-host", {
      player: { ...player(HOST.id, 1), position: { x: -230, y: 1 } },
    });
    const relayed = frames.length;
    for (const position of [undefined, { x: Number.NaN, y: 0 }, { x: "4" }]) {
      const ack = await send(HOST.id, "sock-host", {
        player: { ...player(HOST.id, 2), position: position as never },
      });
      expect(ack.ok).toBe(false);
    }
    expect(frames).toHaveLength(relayed);
    const sync = await service.requestSync({ roomId }, "sock-host");
    if (!sync.ok) throw new Error(sync.error.message);
    expect(sync.snapshot?.coopPlayers?.[HOST.id]?.position).toEqual({
      x: -230,
      y: 1,
    });
  });

  test("drops frames that do not say which map their position is on", async () => {
    const relayed = frames.length;
    const ack = await send(HOST.id, "sock-host", { zone: undefined });
    expect(ack.ok).toBe(true);
    expect(frames).toHaveLength(relayed);
  });

  test("a run that starts in Haven Town places everyone in town", async () => {
    const started = await service.startRun(
      { mode: "coop-wilds", roomId, seed: 13 },
      "sock-host",
    );
    if (!started.ok) throw new Error(started.error.message);
    const members = started.snapshot?.roomState.members ?? {};
    expect(members[HOST.id]?.position).toEqual(
      getWanderersCoopSpawn("home", 0),
    );
    expect(members[ALLY.id]?.position).toEqual(
      getWanderersCoopSpawn("home", 1),
    );
  });

  test("a vote waits for a reloading player but not for one who is gone", async () => {
    const started = await service.startRun(
      { mode: "coop-wilds", roomId, seed: 14 },
      "sock-host",
    );
    if (!started.ok) throw new Error(started.error.message);
    const run = {
      runId: started.snapshot?.roomState.runId ?? "",
      zone: "home" as const,
    };
    await send(ALLY.id, "sock-ally", run);
    await send(HOST.id, "sock-host", {
      ...run,
      events: [
        {
          actorId: HOST.id,
          eventId: "vote-reload",
          kind: "tower-vote",
          vote: "enter",
        },
      ],
    });

    const droppedAt = Date.now();
    service.handleMemberDisconnect(roomId, "sock-ally");
    await send(HOST.id, "sock-host", { ...run, player: player(HOST.id, 2) });
    expect(frames[frames.length - 1]?.zone).toBe("home");

    setSystemTime(new Date(droppedAt + 11_000));
    try {
      await send(HOST.id, "sock-host", { ...run, player: player(HOST.id, 3) });
      expect(frames[frames.length - 1]?.zone).toBe("wilds");
    } finally {
      setSystemTime();
    }
  });

  test("does not trigger host-stall takeover while players prepare in Haven Town", async () => {
    const started = await service.startRun(
      { mode: "coop-wilds", roomId, seed: 77 },
      "sock-host",
    );
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    const homeRunId = started.snapshot?.roomState.runId ?? "";

    // Simulate players spending > 10s equipping at the Weapon Rack / Gem Altar in Haven Town.
    const baseTime = Date.now();
    setSystemTime(new Date(baseTime + 12_000));
    try {
      const allyHomeFrame = await service.syncCoopFrame(
        {
          player: { ...player(ALLY.id, 1), position: { x: 6.8, y: 5.0 } },
          roomId,
          runId: homeRunId,
          zone: "home",
        },
        "sock-ally",
      );
      expect(allyHomeFrame.ok).toBe(true);
      if (allyHomeFrame.ok) {
        expect(allyHomeFrame.room?.hostPlayerId).not.toBe(ALLY.id);
      }
      const memberAfterHome = await store.findMember(
        roomId,
        WANDERERS_GAME_ID,
        "sock-ally",
      );
      expect(memberAfterHome?.hostPlayerId).toBe(HOST.id);

      // Both players agree to enter the Tower; lastWorldAt resets on transition
      // so the first guest frame inside the Tower also keeps the original host.
      await service.syncCoopFrame(
        {
          events: [
            {
              actorId: HOST.id,
              eventId: "stall-vote-host",
              kind: "tower-vote",
              vote: "enter",
            },
          ],
          player: { ...player(HOST.id, 1), position: { x: 0, y: 5.0 } },
          roomId,
          runId: homeRunId,
          zone: "home",
        },
        "sock-host",
      );
      await service.syncCoopFrame(
        {
          events: [
            {
              actorId: ALLY.id,
              eventId: "stall-vote-ally",
              kind: "tower-vote",
              vote: "enter",
            },
          ],
          player: { ...player(ALLY.id, 2), position: { x: 0, y: 5.0 } },
          roomId,
          runId: homeRunId,
          zone: "home",
        },
        "sock-ally",
      );

      setSystemTime(new Date(baseTime + 12_200));
      const firstWildsGuestFrame = await service.syncCoopFrame(
        {
          player: { ...player(ALLY.id, 3), position: { x: -231.5, y: 1.0 } },
          roomId,
          runId: homeRunId,
          zone: "wilds",
        },
        "sock-ally",
      );
      expect(firstWildsGuestFrame.ok).toBe(true);
      const memberAfterWilds = await store.findMember(
        roomId,
        WANDERERS_GAME_ID,
        "sock-ally",
      );
      expect(memberAfterWilds?.hostPlayerId).toBe(HOST.id);
    } finally {
      setSystemTime();
    }
  });

  test("preserves >250 Wilds enemies, tail bosses, and openedDoorIds without truncating at 96", async () => {
    const enemies = Array.from({ length: 268 }, (_, idx) => ({
      facing: 1 as const,
      health: idx >= 264 ? 900 : 48,
      id: idx >= 264 ? `boss-${idx}` : `mob-${idx}`,
      maxHealth: idx >= 264 ? 900 : 48,
      position: { x: -200 + idx * 1.5, y: 0 },
    }));
    const fullAck = await service.syncCoopFrame(
      {
        player: player(HOST.id, 1),
        roomId,
        runId,
        world: {
          ackedDamageSeqByActor: {},
          bossDefeated: false,
          collectedPickupIds: [],
          defeatedEnemyIds: [],
          droppedPickups: [],
          enemies,
          enemyProjectiles: [],
          hostId: HOST.id,
          openedDoorIds: ["f1-door-entry", "f1-door-relic"],
          phase: "playing",
          tick: 1,
        },
        zone: "wilds",
      },
      "sock-host",
    );
    expect(fullAck.ok).toBe(true);
    expect(frames[frames.length - 1]?.world?.enemies).toHaveLength(268);
    expect(frames[frames.length - 1]?.world?.openedDoorIds).toEqual([
      "f1-door-entry",
      "f1-door-relic",
    ]);

    // Follow with a partial update opening another door and damaging a tail boss.
    await service.syncCoopFrame(
      {
        player: player(HOST.id, 2),
        roomId,
        runId,
        world: {
          ackedDamageSeqByActor: {},
          bossDefeated: false,
          collectedPickupIds: [],
          defeatedEnemyIds: [],
          droppedPickups: [],
          enemies: [
            {
              facing: -1,
              health: 750,
              id: "boss-267",
              maxHealth: 900,
              position: { x: 200.5, y: 0 },
            },
          ],
          enemyProjectiles: [],
          hostId: HOST.id,
          openedDoorIds: ["f2-door-boss"],
          partial: true,
          phase: "playing",
          tick: 2,
        },
        zone: "wilds",
      },
      "sock-host",
    );

    const sync = await service.requestSync({ roomId }, "sock-ally");
    expect(sync.ok).toBe(true);
    if (!sync.ok) return;
    expect(sync.snapshot?.coopWorld?.enemies).toHaveLength(268);
    const tailBoss = sync.snapshot?.coopWorld?.enemies.find(
      (e) => e.id === "boss-267",
    );
    expect(tailBoss?.health).toBe(750);
    expect(sync.snapshot?.coopWorld?.openedDoorIds).toEqual([
      "f1-door-entry",
      "f1-door-relic",
      "f2-door-boss",
    ]);
  });
});
