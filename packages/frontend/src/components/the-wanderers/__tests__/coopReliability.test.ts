import { describe, expect, test } from "bun:test";
import type {
  WanderersCoopEvent,
  WanderersCoopFrameBroadcast,
  WanderersCoopWorldCheckpoint,
} from "@resync-game-framework/api";
import {
  buildAdminFloorMaps,
  buildAdminRoomTeleportState,
} from "../logic/adminFloorMap";
import {
  applyCoopRecoverySnapshot,
  applyIncomingCoopFrame,
  buildDueHostWorldUpdate,
  buildHostCoopWorldCheckpoint,
  buildLocalCoopPlayerState,
  type CoopWildsSession,
  createCoopWildsSession,
  drainQueuedCoopEvents,
  notifyCoopAdminLevelChange,
  observeAndStepCoopTick,
  projectCoopPartyHud,
  requeueCoopEvents,
} from "../logic/coopWildsRuntime";
import {
  advanceToNextEvolutionMilestone,
  type EnemyInstance,
  type GameplayState,
  revertToPreviousEvolutionMilestone,
  selectEvolutionChoice,
} from "../logic/gameplayLoop";
import {
  autoOpenNearbyTowerRoomDoors,
  createWildsGameplayState,
  isRoomDoorOpen,
  openTowerRoomDoor,
} from "../logic/homeTown";
import {
  createInitialWandererState,
  DEFAULT_WANDERER_CONFIG,
  type WandererState,
} from "../logic/wandererSimulation";
import { generateSketchWorld } from "../logic/worldMap";

const ROSTER = [
  { id: "host", name: "Host" },
  { id: "ally", name: "Ally" },
];
const world = generateSketchWorld();

interface Peer {
  actor: WandererState;
  game: GameplayState;
  session: CoopWildsSession;
}

/** Creates a seeded peer, optionally with a session epoch. */
function createPeer(id: string, epoch = 0): Peer {
  const game = createWildsGameplayState(
    2,
    null,
    {},
    {},
    DEFAULT_WANDERER_CONFIG,
    undefined,
    7,
  );
  return {
    actor: {
      ...createInitialWandererState(world.bounds, DEFAULT_WANDERER_CONFIG),
      position: { x: 0, y: 0 },
    },
    game,
    session: createCoopWildsSession(id, id, game, epoch),
  };
}

/** Wraps a peer's current state in a broadcast frame. */
function createFrame(
  sender: Peer,
  extra: {
    events?: WanderersCoopEvent[];
    world?: WanderersCoopWorldCheckpoint;
  } = {},
): WanderersCoopFrameBroadcast {
  return {
    events: extra.events ?? [],
    phase: "playing",
    player: buildLocalCoopPlayerState(
      sender.session,
      sender.game,
      sender.actor,
    ),
    roomId: "ROOM22",
    runId: "run",
    world: extra.world,
  };
}

/** Delivers a frame to a peer in place. */
function deliver(
  receiver: Peer,
  frame: WanderersCoopFrameBroadcast,
  isHost: boolean,
): void {
  const applied = applyIncomingCoopFrame(
    receiver.session,
    receiver.game,
    receiver.actor,
    frame,
    isHost,
  );
  receiver.game = applied.gameplay;
  receiver.actor = applied.wanderer;
}

/** Runs one co-op observation tick for a peer in place. */
function tick(peer: Peer, isHost: boolean, dtSeconds = 1 / 60): void {
  peer.game = observeAndStepCoopTick(peer.session, peer.game, peer.actor, {
    dtSeconds,
    isHost,
    nowMs: 1_000,
    rosterPlayers: ROSTER,
  }).gameplay;
}

/** Replaces one enemy's fields. */
function patchEnemy(
  game: GameplayState,
  id: string,
  patch: Partial<EnemyInstance>,
): GameplayState {
  return {
    ...game,
    enemies: game.enemies.map((enemy) =>
      enemy.id === id ? { ...enemy, ...patch } : enemy,
    ),
  };
}

/** Finds an enemy or fails the test. */
function getEnemy(peer: Peer, id: string): EnemyInstance {
  const enemy = peer.game.enemies.find((candidate) => candidate.id === id);
  if (!enemy) throw new Error(`Expected enemy ${id}`);
  return enemy;
}

describe("co-op reliability", () => {
  test("a hit landed between frames survives a network packet arriving first", () => {
    const host = createPeer("host");
    const ally = createPeer("ally");
    const startHp = getEnemy(ally, "slime-1").health;
    ally.game = patchEnemy(ally.game, "slime-1", { health: startHp - 9 });

    deliver(ally, createFrame(host), false);
    tick(ally, false);

    const hits = drainQueuedCoopEvents(ally.session).filter(
      (event) => event.kind === "damage-enemy",
    );
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ damage: 9, enemyId: "slime-1" });
  });

  test("a player who rejoins with a new session is still heard by peers", () => {
    const host = createPeer("host");
    const before = createPeer("ally", 1_000_000);
    for (let i = 0; i < 40; i += 1) deliver(host, createFrame(before), true);
    before.game = patchEnemy(before.game, "slime-1", { health: 20 });
    tick(before, false);
    deliver(
      host,
      createFrame(before, { events: drainQueuedCoopEvents(before.session) }),
      true,
    );

    const after = createPeer("ally", 1_060_000);
    after.actor = { ...after.actor, position: { x: 5, y: 5 } };
    const hostHp = getEnemy(host, "slime-1").health;
    const localHp = getEnemy(after, "slime-1").health;
    after.game = patchEnemy(after.game, "slime-1", { health: localHp - 3 });
    tick(after, false);
    deliver(
      host,
      createFrame(after, { events: drainQueuedCoopEvents(after.session) }),
      true,
    );

    expect(host.session.remotePlayers.ally?.state.position).toEqual({
      x: 5,
      y: 5,
    });
    expect(getEnemy(host, "slime-1").health).toBe(hostHp - 3);
  });

  test("ignores a world that arrives after a newer one", () => {
    const host = createPeer("host");
    const ally = createPeer("ally");
    host.game = patchEnemy(host.game, "slime-1", { health: 30 });
    const older = buildHostCoopWorldCheckpoint(host.session, host.game);
    host.game = patchEnemy(host.game, "slime-1", { health: 12 });
    const newer = buildHostCoopWorldCheckpoint(host.session, host.game);

    deliver(ally, createFrame(host, { world: newer }), false);
    deliver(ally, createFrame(host, { world: older }), false);

    expect(getEnemy(ally, "slime-1").health).toBe(12);
  });

  test("restores a locally killed enemy when the host says it survived", () => {
    const host = createPeer("host");
    const ally = createPeer("ally");
    ally.game = {
      ...ally.game,
      enemies: ally.game.enemies.filter((enemy) => enemy.id !== "slime-1"),
    };
    tick(ally, false);
    drainQueuedCoopEvents(ally.session);

    // Unacknowledged: the kill is still in flight, so it stays dead locally.
    deliver(
      ally,
      createFrame(host, {
        world: buildHostCoopWorldCheckpoint(host.session, host.game),
      }),
      false,
    );
    expect(ally.game.enemies.some((enemy) => enemy.id === "slime-1")).toBe(
      false,
    );

    // Acknowledged but alive with 1 HP (for example a boss rebirth).
    host.session.ackedDamageSeqByActor.ally = ally.session.nextSeq;
    host.game = patchEnemy(host.game, "slime-1", { health: 1 });
    deliver(
      ally,
      createFrame(host, {
        world: buildHostCoopWorldCheckpoint(host.session, host.game),
      }),
      false,
    );
    expect(getEnemy(ally, "slime-1").health).toBe(1);
  });

  test("replicates enemies and hazards the host creates mid-run", () => {
    const host = createPeer("host");
    const ally = createPeer("ally");
    const template = getEnemy(host, "fire-impling-1");
    host.game = {
      ...host.game,
      enemies: [
        ...host.game.enemies,
        { ...template, id: "add-1", position: { x: 1, y: 1 } },
      ],
      groundHazards: [
        {
          color: "#f00",
          damagePerTick: 4,
          durationSeconds: 3,
          id: "pool-1",
          kind: "web",
          ownerTeam: "enemy",
          position: { x: 2, y: 2 },
          radius: 1,
          remainingSeconds: 3,
          tickAccumulator: 0,
          tickIntervalSeconds: 0.5,
        },
      ],
    };
    const partial = buildHostCoopWorldCheckpoint(host.session, host.game, [
      { x: 0, y: 0 },
    ]);
    deliver(ally, createFrame(host, { world: partial }), false);
    deliver(
      ally,
      createFrame(host, {
        world: buildHostCoopWorldCheckpoint(host.session, host.game),
      }),
      false,
    );

    expect(getEnemy(ally, "add-1").construct?.id).toBe(template.construct?.id);
    expect(ally.game.groundHazards.map((hazard) => hazard.id)).toEqual([
      "coop-hz-pool-1",
    ]);
  });

  test("partial worlds keep unlisted enemies and are much smaller", () => {
    const host = createPeer("host");
    const ally = createPeer("ally");
    const full = buildDueHostWorldUpdate(
      host.session,
      host.game,
      host.actor,
      0,
    );
    const tooSoon = buildDueHostWorldUpdate(
      host.session,
      host.game,
      host.actor,
      20,
    );
    const partial = buildDueHostWorldUpdate(
      host.session,
      host.game,
      host.actor,
      60,
    );
    if (!full || !partial) throw new Error("Expected both world updates");
    expect(tooSoon).toBeUndefined();
    expect(partial.partial).toBe(true);
    expect(JSON.stringify(partial).length).toBeLessThan(
      JSON.stringify(full).length / 5,
    );

    const enemyCount = ally.game.enemies.length;
    deliver(ally, createFrame(host, { world: partial }), false);
    expect(ally.game.enemies).toHaveLength(enemyCount);
  });

  test("client enemies glide to the host position instead of jumping", () => {
    const host = createPeer("host");
    const ally = createPeer("ally");
    const start = getEnemy(ally, "slime-1").position;
    host.game = patchEnemy(host.game, "slime-1", {
      position: { x: start.x + 1, y: start.y },
    });
    deliver(
      ally,
      createFrame(host, {
        world: buildHostCoopWorldCheckpoint(host.session, host.game),
      }),
      false,
    );

    let previousX = start.x;
    let largestStep = 0;
    for (let i = 0; i < 40; i += 1) {
      tick(ally, false);
      const { x } = getEnemy(ally, "slime-1").position;
      largestStep = Math.max(largestStep, x - previousX);
      previousX = x;
    }
    expect(largestStep).toBeLessThan(0.25);
    expect(previousX).toBeCloseTo(start.x + 1, 1);
  });

  test("a projectile that already hit this client is not revived", () => {
    const host = createPeer("host");
    const ally = createPeer("ally");
    host.game = {
      ...host.game,
      projectiles: [
        {
          color: "#fff",
          damage: 5,
          id: "shot-1",
          position: { x: 1, y: 0 },
          radius: 0.2,
          remainingSeconds: 2,
          velocity: { x: 1, y: 0 },
        },
      ],
    };
    const sendWorld = () =>
      deliver(
        ally,
        createFrame(host, {
          world: buildHostCoopWorldCheckpoint(host.session, host.game),
        }),
        false,
      );
    sendWorld();
    expect(ally.game.projectiles).toHaveLength(1);
    ally.game = { ...ally.game, projectiles: [] };
    sendWorld();
    expect(ally.game.projectiles).toHaveLength(0);
  });

  test("undelivered events are resent once and stale effects are dropped", () => {
    const ally = createPeer("ally");
    ally.game = patchEnemy(ally.game, "slime-1", { health: 1 });
    tick(ally, false);
    const events = drainQueuedCoopEvents(ally.session);
    const effect: WanderersCoopEvent = {
      actorId: "ally",
      affinity: null,
      angle: 0,
      color: "#fff",
      effectKind: "slash",
      eventId: "vfx-x",
      kind: "vfx-cast",
      origin: { x: 0, y: 0 },
      radius: 1,
    };
    const soundCue: WanderersCoopEvent = {
      actorId: "ally",
      cue: "evo-erupt",
      eventId: "sfx-x",
      kind: "party-sound",
      origin: { x: 0, y: 0 },
    };
    requeueCoopEvents(ally.session, [...events, effect, soundCue]);
    const resent = drainQueuedCoopEvents(ally.session);
    expect(resent).toEqual(events);

    const host = createPeer("host");
    deliver(host, createFrame(ally, { events }), true);
    const hp = host.game.enemies.find((e) => e.id === "slime-1")?.health;
    deliver(host, createFrame(ally, { events: resent }), true);
    expect(host.game.enemies.find((e) => e.id === "slime-1")?.health).toBe(hp);
  });

  test("a downed player whose teammates all left is not stuck forever", () => {
    const ally = createPeer("ally");
    ally.actor = { ...ally.actor, health: 0 };
    ally.game = { ...ally.game, runStatus: "downed" };
    const step = observeAndStepCoopTick(ally.session, ally.game, ally.actor, {
      dtSeconds: 1 / 60,
      isHost: true,
      rosterPlayers: [{ id: "ally", name: "Ally" }],
    });
    expect(step.gameplay.runStatus).toBe("dead");
  });

  test("reviving for a second queues one event, not one per frame", () => {
    const host = createPeer("host");
    const ally = createPeer("ally");
    ally.actor = { ...ally.actor, health: 0 };
    ally.game = { ...ally.game, runStatus: "downed" };
    deliver(host, createFrame(ally), true);
    for (let i = 0; i < 60; i += 1) tick(host, true);
    const steps = drainQueuedCoopEvents(host.session).filter(
      (event) => event.kind === "revive-progress",
    );
    expect(steps).toHaveLength(1);
  });

  test("a reloaded host adopts the saved world instead of resetting it", () => {
    const original = createPeer("host");
    original.game = patchEnemy(original.game, "slime-1", { health: 5 });
    const coopWorld = buildHostCoopWorldCheckpoint(
      original.session,
      original.game,
    );
    const reloaded = createPeer("host", 99);
    reloaded.game = applyCoopRecoverySnapshot(
      reloaded.session,
      reloaded.game,
      {
        coopWorld,
        roomState: {
          allowLabMutations: false,
          defeatedEnemyIds: [],
          enemies: [],
          members: {},
          mode: "coop-wilds",
          phase: "playing",
          runId: "run",
          runNonce: 1,
          seed: 7,
          tick: 1,
        },
        seq: 1,
      },
      true,
    );
    expect(getEnemy(reloaded, "slime-1").health).toBe(5);
    expect(reloaded.session.hostTick).toBeGreaterThanOrEqual(coopWorld.tick);
  });

  test("a boss kill unlocks progression for the whole party and late joiners", () => {
    const host = createPeer("host");
    const ally = createPeer("ally");
    const boss = {
      encounterId: "gate-boss",
      health: 5,
      victoryPolicy: "encounter-reward",
    } as const;
    host.game = patchEnemy(host.game, "boss-meadow-golem", boss);
    ally.game = patchEnemy(ally.game, "boss-meadow-golem", boss);
    ally.session.lastObservedGameplay = ally.game;
    host.session.lastObservedGameplay = host.game;

    // The ally lands the final hit; the host must be unlocked too.
    ally.game = patchEnemy(ally.game, "boss-meadow-golem", { health: 0 });
    tick(ally, false);
    deliver(
      host,
      createFrame(ally, { events: drainQueuedCoopEvents(ally.session) }),
      true,
    );
    expect(host.game.defeatedEncounterIds).toContain("gate-boss");
    expect(host.game.runStatus).toBe("playing");

    const lateJoiner = createPeer("late");
    lateJoiner.game = patchEnemy(lateJoiner.game, "boss-meadow-golem", boss);
    deliver(
      lateJoiner,
      createFrame(host, {
        world: buildHostCoopWorldCheckpoint(host.session, host.game),
      }),
      false,
    );
    expect(lateJoiner.game.defeatedEncounterIds).toContain("gate-boss");

    // Even if a client already dropped the boss locally before a partial checkpoint arrives,
    // `defeatedEncounterIds` from the host checkpoint unseals the gate immediately.
    const partialClient = createPeer("partial");
    partialClient.game = {
      ...partialClient.game,
      enemies: partialClient.game.enemies.filter(
        (e) => e.id !== "boss-meadow-golem",
      ),
    };
    const partialWorld = {
      ...buildHostCoopWorldCheckpoint(host.session, host.game),
      partial: true,
    };
    deliver(partialClient, createFrame(host, { world: partialWorld }), false);
    expect(partialClient.game.defeatedEncounterIds).toContain("gate-boss");
  });

  test("the party HUD signature ignores movement", () => {
    const host = createPeer("host");
    const ally = createPeer("ally");
    deliver(host, createFrame(ally), true);
    const before = projectCoopPartyHud(host.session, []).signature;
    ally.actor = { ...ally.actor, position: { x: 3, y: 1 } };
    deliver(host, createFrame(ally), true);
    expect(projectCoopPartyHud(host.session, []).signature).toBe(before);
    ally.actor = { ...ally.actor, health: ally.actor.health - 10 };
    deliver(host, createFrame(ally), true);
    expect(projectCoopPartyHud(host.session, []).signature).not.toBe(before);
  });

  test("4-player full world stays compact (<36 KiB) and syncs all 4 bosses, active boss mechanics, mimics, and doors", () => {
    const hostGame = createWildsGameplayState(
      4,
      null,
      {},
      {},
      DEFAULT_WANDERER_CONFIG,
      undefined,
      42,
    );
    const guestGame = createWildsGameplayState(
      4,
      null,
      {},
      {},
      DEFAULT_WANDERER_CONFIG,
      undefined,
      42,
    );
    expect(hostGame.enemies.length).toBeGreaterThan(240);

    const host: Peer = {
      actor: {
        ...createInitialWandererState(world.bounds, DEFAULT_WANDERER_CONFIG),
        position: { x: -89, y: 0 },
      },
      game: hostGame,
      session: createCoopWildsSession("host", "Host", hostGame, 1),
    };
    const ally: Peer = {
      actor: {
        ...createInitialWandererState(world.bounds, DEFAULT_WANDERER_CONFIG),
        position: { x: -89, y: 2 },
      },
      game: guestGame,
      session: createCoopWildsSession("ally", "Ally", guestGame, 2),
    };

    // Open a room door on host, wake up a disguised mimic, and start a boss leap-slam + reveal.
    const firstDoorNpc = host.game.npcs?.find((n) =>
      n.id.startsWith("npc-door-"),
    );
    const doorId = firstDoorNpc
      ? firstDoorNpc.id.slice("npc-door-".length)
      : "";
    expect(doorId.length).toBeGreaterThan(0);
    host.game = openTowerRoomDoor(host.game, doorId).gameplay;

    const mimic = host.game.enemies.find(
      (e) => e.behaviorState?.phase === "disguised",
    );
    expect(mimic).toBeDefined();
    if (mimic?.behaviorState) {
      host.game = patchEnemy(host.game, mimic.id, {
        behaviorState: { ...mimic.behaviorState, phase: "active" },
      });
    }

    const golem = getEnemy(host, "boss-meadow-golem");
    if (golem.bossRuntime) {
      host.game = patchEnemy(host.game, "boss-meadow-golem", {
        bossActivated: true,
        bossRevealSeconds: 2.1,
        bossRuntime: {
          ...golem.bossRuntime,
          activeMechanic: {
            center: { x: -89, y: 0 },
            damage: 24,
            durationSeconds: 0.9,
            hitWaveIndices: [],
            kind: "shockwave-rings",
            maxRadius: 7.5,
            remainingSeconds: 0.65,
          },
        },
      });
    }

    const fullWorld = buildHostCoopWorldCheckpoint(host.session, host.game);
    const wireFrame = createFrame(host, { world: fullWorld });
    const byteSize = Buffer.byteLength(JSON.stringify(wireFrame), "utf8");
    expect(byteSize).toBeLessThan(36 * 1024);

    deliver(ally, wireFrame, false);

    // Every single seeded & co-op enemy (including all 4 bosses at the tail) survives intact.
    expect(ally.game.enemies.length).toBe(host.game.enemies.length);
    expect(
      getEnemy(ally, "boss-meadow-golem").bossRuntime?.activeMechanic?.kind,
    ).toBe("shockwave-rings");
    expect(getEnemy(ally, "zone-boss-final-archon").isBoss).toBe(true);
    if (mimic) {
      expect(getEnemy(ally, mimic.id).behaviorState?.phase).toBe("active");
    }
    expect(isRoomDoorOpen(ally.game.worldFlags, doorId)).toBe(true);

    // A slightly late packet must never rewind bossRevealSeconds upward (camera stutter guard).
    ally.game = patchEnemy(ally.game, "boss-meadow-golem", {
      bossRevealSeconds: 1.5,
    });
    const staleRevealWorld = buildHostCoopWorldCheckpoint(
      host.session,
      host.game,
    );
    deliver(ally, createFrame(host, { world: staleRevealWorld }), false);
    expect(
      getEnemy(ally, "boss-meadow-golem").bossRevealSeconds ?? 99,
    ).toBeLessThanOrEqual(1.5);
  });

  test("revive ring decays when stepping away and ignores stale downed frames right after revival", () => {
    const host = createPeer("host", 10);
    const ally = createPeer("ally", 20);
    ally.actor = { ...ally.actor, health: 0, position: { x: 0, y: 0 } };
    ally.game = { ...ally.game, runStatus: "downed" };

    deliver(host, createFrame(ally), true);
    // Host channels partway inside revive circle.
    host.actor = { ...host.actor, position: { x: 0.5, y: 0 } };
    for (let i = 0; i < 30; i += 1) {
      host.game = observeAndStepCoopTick(host.session, host.game, host.actor, {
        dtSeconds: 1 / 60,
        isHost: true,
        nowMs: 1_000 + i * 16,
        rosterPlayers: ROSTER,
      }).gameplay;
    }
    const peak = host.session.remotePlayers.ally?.state.reviveProgress ?? 0;
    expect(peak).toBeGreaterThan(0.15);

    // Host dodges far away; incoming decayed ally frame must bring host's ring down too.
    host.actor = { ...host.actor, position: { x: 10, y: 0 } };
    deliver(host, createFrame(ally), true);
    expect(
      host.session.remotePlayers.ally?.state.reviveProgress ?? 1,
    ).toBeLessThan(peak);

    // Now host completes the full revive, then receives an in-flight pre-revive downed packet.
    const staleDownedFrame = createFrame(ally);
    host.actor = { ...host.actor, position: { x: 0.4, y: 0 } };
    for (let i = 0; i < 180; i += 1) {
      host.game = observeAndStepCoopTick(host.session, host.game, host.actor, {
        dtSeconds: 1 / 60,
        isHost: true,
        nowMs: 2_000 + i * 16,
        rosterPlayers: ROSTER,
      }).gameplay;
    }
    const initialRevives = drainQueuedCoopEvents(host.session).filter(
      (ev) => ev.kind === "player-revived",
    );
    expect(initialRevives).toHaveLength(1);
    expect(host.session.remotePlayers.ally?.state.status).toBe("alive");

    // Stale pre-revive downed frame arrives 40ms later — must NOT flip ally back to downed!
    const afterStale = applyIncomingCoopFrame(
      host.session,
      host.game,
      host.actor,
      staleDownedFrame,
      true,
      (p) => p,
      4_920,
    );
    host.game = afterStale.gameplay;
    expect(host.session.remotePlayers.ally?.state.status).toBe("alive");
    host.game = observeAndStepCoopTick(host.session, host.game, host.actor, {
      dtSeconds: 1 / 60,
      isHost: true,
      nowMs: 4_940,
      rosterPlayers: ROSTER,
    }).gameplay;
    const duplicateRevives = drainQueuedCoopEvents(host.session).filter(
      (ev) => ev.kind === "player-revived",
    );
    expect(duplicateRevives).toHaveLength(0);
  });

  test("living teammates open nearby Tower room doors for host collision parity", () => {
    const host = createPeer("host");
    const closedDoorNpc = host.game.npcs?.find(
      (n) =>
        n.id.startsWith("npc-door-") &&
        n.definition.visual?.slotName === "closed",
    );
    expect(closedDoorNpc).toBeDefined();
    if (!closedDoorNpc) return;
    const doorId = closedDoorNpc.id.slice("npc-door-".length);

    // Host is far away in Sanctum, while Ally stands right at the doorway.
    const opened = autoOpenNearbyTowerRoomDoors(
      host.game,
      { x: -233, y: 0 },
      2.8,
      [{ ...closedDoorNpc.position }],
    );
    expect(opened.openedDoorIds).toContain(doorId);
    expect(isRoomDoorOpen(opened.gameplay.worldFlags, doorId)).toBe(true);
  });

  test("co-op admin level-up & level-down stay stable across host checkpoints and spawn gems at the player's position", () => {
    const host = createPeer("host");
    const ally = createPeer("ally");
    ally.actor = { ...ally.actor, position: { x: -210, y: 2 } };

    // Host uses Admin Level to evolution (Lv. 1 -> Lv. 10); guest catches up and gets gems at (-210, 2), NOT (0, 0)!
    host.game = advanceToNextEvolutionMilestone(
      host.game,
      host.actor.position,
    ).gameplay;
    notifyCoopAdminLevelChange(host.session, host.game);
    expect(host.game.level).toBe(10);

    deliver(
      ally,
      createFrame(host, {
        world: buildHostCoopWorldCheckpoint(host.session, host.game),
      }),
      false,
    );
    expect(ally.game.level).toBe(10);
    expect(ally.game.evolutionGemPickups?.length ?? 0).toBeGreaterThan(0);
    for (const gem of ally.game.evolutionGemPickups ?? []) {
      expect(
        Math.hypot(
          gem.point.x - ally.actor.position.x,
          gem.point.y - ally.actor.position.y,
        ),
      ).toBeLessThan(6);
    }

    // Ally picks Lv. 10 Ember, levels to Lv. 20, picks Tier-2 form, then levels DOWN to Lv. 10.
    ally.game = selectEvolutionChoice(
      ally.game,
      "ember",
      ally.actor.position,
    ).gameplay;
    ally.game = advanceToNextEvolutionMilestone(
      ally.game,
      ally.actor.position,
    ).gameplay;
    notifyCoopAdminLevelChange(ally.session, ally.game);
    ally.game = selectEvolutionChoice(
      ally.game,
      "ember",
      ally.actor.position,
      "ember-titan",
    ).gameplay;
    expect(ally.game.level).toBe(20);

    // Sync Lv. 20 ally to host first so host records Tier-2 form.
    deliver(host, createFrame(ally), true);
    const fxBeforeRevert = host.game.activeEffects.length;

    // Now Ally reverts to Lv. 10 while Host is leveled up to Lv. 20.
    host.game = selectEvolutionChoice(
      host.game,
      "frost",
      host.actor.position,
    ).gameplay;
    host.game = advanceToNextEvolutionMilestone(
      host.game,
      host.actor.position,
    ).gameplay;
    expect(host.game.level).toBe(20);
    deliver(
      ally,
      createFrame(host, {
        world: buildHostCoopWorldCheckpoint(host.session, host.game),
      }),
      false,
    );

    ally.game = revertToPreviousEvolutionMilestone(ally.game).gameplay;
    notifyCoopAdminLevelChange(ally.session, ally.game);
    expect(ally.game.level).toBe(10);

    // Next host checkpoint (still Lv. 20) must NOT snap Ally back up to Lv. 20!
    deliver(
      ally,
      createFrame(host, {
        world: buildHostCoopWorldCheckpoint(host.session, host.game),
      }),
      false,
    );
    expect(ally.game.level).toBe(10);

    // Delivering Ally's reverted Lv. 10 frame to Host must NOT trigger an "EVOLVED!" burst VFX.
    deliver(host, createFrame(ally), true);
    const newEvoFx = host.game.activeEffects
      .slice(fxBeforeRevert)
      .filter((fx) => fx.id.startsWith("coop-evo-"));
    expect(newEvoFx).toHaveLength(0);
    expect(host.session.remotePlayers.ally?.state.level).toBe(10);
  });

  test("co-op admin floor map teleport preserves shared run enemies and encounters", () => {
    const host = createPeer("host");
    host.game = {
      ...host.game,
      defeatedEncounterIds: ["boss-meadow-golem"],
      enemies: host.game.enemies.filter((e) => e.id !== "slime-1"),
    };
    const floor2 = buildAdminFloorMaps().find((f) => f.floorNumber === 2);
    const targetRoom = floor2?.rooms[0];
    expect(targetRoom).toBeDefined();
    if (!targetRoom) return;

    const tp = buildAdminRoomTeleportState(targetRoom.id, world, host.game, {
      preserveCurrentRun: true,
    });
    expect(tp).not.toBeNull();
    if (!tp) return;
    expect(tp.gameplay.defeatedEncounterIds).toEqual(["boss-meadow-golem"]);
    expect(tp.gameplay.enemies.some((e) => e.id === "slime-1")).toBe(false);
    expect(tp.gameplay.enemies.length).toBe(host.game.enemies.length);
  });

  test("admin leveling a guest to Lv. 30 does not loop +XP floating text on subsequent host checkpoints", () => {
    const host = createPeer("host");
    const ally = createPeer("ally");

    // Host starts at Lv. 1 and sends a checkpoint so ally records lastHostTotalXp.
    deliver(
      ally,
      createFrame(host, {
        world: buildHostCoopWorldCheckpoint(host.session, host.game),
      }),
      false,
    );

    // Ally uses Admin level-up all the way to Lv. 30 (positive partyXpOffset).
    ally.game = advanceToNextEvolutionMilestone(
      ally.game,
      ally.actor.position,
    ).gameplay;
    ally.game = selectEvolutionChoice(
      ally.game,
      "ember",
      ally.actor.position,
    ).gameplay;
    ally.game = advanceToNextEvolutionMilestone(
      ally.game,
      ally.actor.position,
    ).gameplay;
    ally.game = selectEvolutionChoice(
      ally.game,
      "ember",
      ally.actor.position,
      "ember-titan",
    ).gameplay;
    ally.game = advanceToNextEvolutionMilestone(
      ally.game,
      ally.actor.position,
    ).gameplay;
    notifyCoopAdminLevelChange(ally.session, ally.game);
    expect(ally.game.level).toBe(30);

    // Host gains XP / levels up and sends several world checkpoints.
    host.game = advanceToNextEvolutionMilestone(
      host.game,
      host.actor.position,
    ).gameplay;
    const floatingBefore = ally.game.floatingTexts.length;
    for (let i = 0; i < 5; i += 1) {
      deliver(
        ally,
        createFrame(host, {
          world: buildHostCoopWorldCheckpoint(host.session, host.game),
        }),
        false,
      );
    }

    const newXpTexts = ally.game.floatingTexts
      .slice(floatingBefore)
      .filter((ft) => ft.text.includes("XP"));
    expect(newXpTexts).toHaveLength(0);
    expect(ally.game.level).toBe(30);
    expect(ally.game.xp).toBe(0);
  });
});
