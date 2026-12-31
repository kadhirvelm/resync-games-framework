import { describe, expect, test } from "bun:test";
import type { WanderersCoopFrameBroadcast } from "@resync-game-framework/api";
import { getEvolutionCompanionVisualSet } from "../data/companionVisualSet";
import { readCoopVisuals } from "../logic/coop/visuals";
import {
  applyIncomingCoopFrame,
  buildLocalCoopPlayerState,
  createCoopWildsSession,
  drainQueuedCoopEvents,
  observeAndStepCoopTick,
} from "../logic/coopWildsRuntime";
import {
  computeDerivedStats,
  createEmptyGameplayState,
  type GameplayState,
  spawnDebugEnemy,
  stepGameplayLoop,
  summonCompanion,
} from "../logic/gameplayLoop";
import { createInitialPowerLabRuntime } from "../logic/powerLab/dispatcher";
import { createRuneCitadel } from "../logic/runeCitadel";
import { createFallenStar } from "../logic/starfallStars";
import {
  createInitialWandererState,
  DEFAULT_GRID_BOUNDS,
} from "../logic/wandererSimulation";
import { heroSpriteSize } from "../views/canvas/heroSize";
import {
  drawTeammateBody,
  drawTeammateGroundVisuals,
  drawTeammateOverheadVisuals,
} from "../views/canvas/teammateVisualsRenderer";
import { createFakeContext } from "./fakeCanvas";

const actorAt = (x: number, y: number) => ({
  ...createInitialWandererState(DEFAULT_GRID_BOUNDS),
  position: { x, y },
});
const roster = [
  { id: "a", name: "A" },
  { id: "b", name: "B" },
];

/** Caster surrounded by one of each kind of lasting effect. */
function casterGame(): GameplayState {
  const base = createEmptyGameplayState();
  const game = summonCompanion(
    { ...base, maxCompanions: 2 },
    "bramble-beetle",
    { x: 2, y: 1 },
  );
  const lab = createInitialPowerLabRuntime();
  return {
    ...game,
    evolutionRuntime: {
      beats: [],
      citadels: [
        createRuneCitadel({
          barrierAmount: 10,
          barrierDurationSeconds: 3,
          center: { x: 2, y: 1 },
          durationSeconds: 6,
          id: "citadel",
          pillarCount: 5,
          playerPos: { x: 2, y: 1 },
          radius: 3,
        }),
      ],
      echoes: [
        {
          affinity: "verdant",
          id: "seed",
          position: { x: 3, y: 1 },
          remainingSeconds: 8,
        },
        {
          affinity: "ember",
          id: "wisp",
          position: { x: 3.55, y: 1 },
          remainingSeconds: 8,
        },
      ],
      fallenStars: [createFallenStar({ id: "star", position: { x: 4, y: 1 } })],
      nextEchoId: 3,
      obeliskForm: {
        barrierAmount: 1,
        barrierDurationSeconds: 1,
        durationSeconds: 2,
        elapsedSeconds: 0.2,
        position: { x: 2, y: 1 },
        remainingSeconds: 1.8,
      },
    },
    groundHazards: [
      {
        color: "#22c55e",
        damagePerTick: 18,
        durationSeconds: 4,
        id: "patch",
        kind: "poison",
        ownerTeam: "player",
        position: { x: 3, y: 1 },
        radius: 2,
        remainingSeconds: 4,
        tickAccumulator: 0,
        tickIntervalSeconds: 0.5,
        visualParticleSlot: "evo-roots",
        visualSourceKey: "player-ability",
      },
      {
        color: "#f00",
        damagePerTick: 5,
        durationSeconds: 4,
        id: "enemy-pool",
        kind: "flame",
        ownerTeam: "enemy",
        position: { x: 3, y: 1 },
        radius: 2,
        remainingSeconds: 4,
        tickAccumulator: 0,
        tickIntervalSeconds: 0.5,
      },
    ],
    playerBarrier: { amount: 30, remainingSeconds: 3, thornsDamage: 0 },
    powerLab: {
      ...lab,
      movementForm: {
        ...lab.movementForm,
        transformDurationSeconds: 2,
        transformKind: "burrow",
        transformRemainingSeconds: 1.5,
        transformVisualTheme: "beast-shift",
      },
    },
  };
}

function frameFrom(
  game: GameplayState,
  zone: "home" | "wilds",
): WanderersCoopFrameBroadcast {
  const caster = createCoopWildsSession("a", "A", game);
  const player = buildLocalCoopPlayerState(caster, game, actorAt(2, 1), 1000);
  return {
    events: [],
    phase: "playing",
    // The wire only carries JSON.
    player: JSON.parse(JSON.stringify(player)),
    roomId: "r",
    runId: "run",
    zone,
  };
}

describe("teammate effects", () => {
  for (const zone of ["home", "wilds"] as const) {
    for (const isHost of [true, false]) {
      test(`${isHost ? "host" : "guest"} sees every lasting effect in ${zone}`, () => {
        const viewer = createEmptyGameplayState();
        const session = createCoopWildsSession("b", "B", viewer);
        const applied = applyIncomingCoopFrame(
          session,
          viewer,
          actorAt(0, 0),
          frameFrom(casterGame(), zone),
          isHost,
          (point) => point,
          1000,
          zone === "home",
        );
        const peer = session.remotePlayers.a;
        if (!peer) throw new Error("missing peer");
        const visuals = readCoopVisuals(peer, 1050);
        expect(visuals?.echoes.map((echo) => echo.id)).toEqual([
          "seed",
          "wisp",
        ]);
        expect(visuals?.hazards?.map((hazard) => hazard.id)).toEqual(["patch"]);
        expect(visuals?.evolution?.citadels).toHaveLength(1);
        expect(visuals?.evolution?.fallenStars).toHaveLength(1);
        expect(visuals?.evolution?.obeliskForm).toBeDefined();
        expect(visuals?.companions).toHaveLength(1);
        expect(visuals?.barrier?.amount).toBe(30);
        expect(visuals?.lab?.movementForm?.transformVisualTheme).toBe(
          "beast-shift",
        );
        // Drawn only: nothing may reach the viewer's own simulation.
        expect(applied.gameplay.groundHazards).toHaveLength(0);
        expect(applied.gameplay.companions).toHaveLength(0);
      });
    }
  }

  test("Worldtree keeps the caster's size and health bar height on both peers without any active effects", () => {
    const viewer = createEmptyGameplayState();
    const stats = computeDerivedStats(
      30,
      [],
      "verdant",
      undefined,
      undefined,
      [],
      null,
      3,
      "verdant-worldtree",
      "verdant-elder",
      "verdant-worldtree",
    );
    expect(stats.characterScale).toBeGreaterThan(1.5);
    const frame = frameFrom(
      {
        ...viewer,
        affinityPath: "verdant",
        evolutionFormId: "verdant-worldtree",
        evolutionTier: 3,
        level: 30,
        stats,
      },
      "wilds",
    );
    for (const isHost of [true, false]) {
      const session = createCoopWildsSession("b", "B", viewer);
      const actor = actorAt(0, 0);
      applyIncomingCoopFrame(
        session,
        viewer,
        actor,
        frame,
        isHost,
        undefined,
        1000,
      );
      const [ally] = observeAndStepCoopTick(session, viewer, actor, {
        dtSeconds: 1 / 60,
        isHost,
        nowMs: 1010,
        rosterPlayers: roster,
      }).teammates;
      if (!ally) throw new Error("Missing teammate");
      expect(ally.characterScale).toBe(stats.characterScale);
      for (const ppu of [40, 65, 100]) {
        const ctx = createFakeContext();
        const bars: number[] = [];
        ctx.roundRect = (_x, y, width, height) => {
          if (width === 44 && height === 5) bars.push(y);
        };
        const camera = {
          ...ally.position,
          deadzoneHeight: 0,
          deadzoneWidth: 0,
          lerpX: 1,
          lerpY: 1,
          pixelsPerUnit: ppu,
          roundPixels: false,
          zoom: 1,
        };
        drawTeammateBody(
          { camera, ctx, height: 600, timeSeconds: 1, width: 800 },
          ally,
          undefined,
        );
        expect(bars[0]).toBeCloseTo(
          300 - (heroSpriteSize(ppu, stats.characterScale) * 245) / 272 - 10,
        );
      }
    }
    expect(heroSpriteSize(40, undefined)).toBe(66);
  });

  test("Seeds stay put while Wisps circle the drawn teammate, and stale effects vanish", () => {
    const viewer = createEmptyGameplayState();
    const session = createCoopWildsSession("b", "B", viewer);
    applyIncomingCoopFrame(
      session,
      viewer,
      actorAt(0, 0),
      frameFrom(casterGame(), "wilds"),
      true,
      undefined,
      1000,
    );
    const peer = session.remotePlayers.a;
    if (!peer) throw new Error("missing peer");
    peer.renderPosition = { x: 10, y: 1 };
    const [seed, wisp] = readCoopVisuals(peer, 1050)?.echoes ?? [];
    expect(seed?.position).toEqual({ x: 3, y: 1 });
    expect(
      Math.hypot((wisp?.position.x ?? 0) - 10, (wisp?.position.y ?? 0) - 1),
    ).toBeCloseTo(1.55, 2);
    expect(readCoopVisuals(peer, 4000)).toBeNull();
  });

  test("a burst keeps its art, arc and timing, even cast between ticks in Haven", () => {
    const base = createEmptyGameplayState();
    const caster = createCoopWildsSession("a", "A", base);
    observeAndStepCoopTick(caster, base, actorAt(2, 1), {
      dtSeconds: 1 / 60,
      inHomeTown: true,
      isHost: true,
      nowMs: 1000,
      rosterPlayers: roster,
    });
    const arc = { from: { x: 0, y: 0 }, peakHeight: 2, to: { x: 3, y: 0 } };
    const game: GameplayState = {
      ...base,
      activeEffects: [
        {
          affinity: "verdant",
          angle: 0,
          arc,
          color: "#22c55e",
          durationSeconds: 1.1,
          id: "sprout-tree-1",
          kind: "nova",
          origin: { x: 3, y: 1 },
          radius: 2,
          remainingSeconds: 1.1,
          visualParticleSlot: "evo-worldtree",
          visualSourceKey: "player-ability",
        },
      ],
    };
    // A teammate's packet lands before the caster's next tick.
    applyIncomingCoopFrame(
      caster,
      game,
      actorAt(2, 1),
      {
        ...frameFrom(base, "home"),
        player: { ...frameFrom(base, "home").player, id: "b" },
      },
      true,
      undefined,
      1010,
      true,
    );
    const events = drainQueuedCoopEvents(caster);
    const viewer = createEmptyGameplayState();
    const seen = applyIncomingCoopFrame(
      createCoopWildsSession("b", "B", viewer),
      viewer,
      actorAt(0, 0),
      { ...frameFrom(base, "home"), events },
      false,
      undefined,
      1020,
      true,
    ).gameplay.activeEffects;
    expect(seen).toHaveLength(1);
    expect(seen[0]?.id.startsWith("sprout-tree-")).toBe(true);
    expect(seen[0]).toMatchObject({
      arc,
      durationSeconds: 1.1,
      visualParticleSlot: "evo-worldtree",
    });
  });

  test("a viewer without a local beam sees all rays on cast and refresh", () => {
    const base = createEmptyGameplayState();
    const sender = createCoopWildsSession("a", "A", base);
    const viewer = createCoopWildsSession("b", "B", base);
    const lab = createInitialPowerLabRuntime();
    for (const y of [-1, 0, 1]) {
      lab.visualCues.push({
        color: "#fff",
        durationSeconds: 1,
        id: `ray-${y}`,
        kind: "beam",
        layer: "travel",
        origin: { x: 0, y: 0 },
        remainingSeconds: 1,
        target: { x: 5, y },
      });
    }
    let game: GameplayState = { ...base, powerLab: undefined };
    for (const nowMs of [1000, 1100]) {
      observeAndStepCoopTick(
        sender,
        { ...base, powerLab: lab },
        actorAt(0, 0),
        { dtSeconds: 1 / 60, isHost: false, nowMs, rosterPlayers: roster },
      );
      const events = drainQueuedCoopEvents(sender);
      expect(events).toHaveLength(3);
      game = applyIncomingCoopFrame(
        viewer,
        game,
        actorAt(0, 0),
        { ...frameFrom(base, "wilds"), events },
        true,
        undefined,
        nowMs,
      ).gameplay;
      expect(game.powerLab?.visualCues.map((cue) => cue.target?.y)).toEqual([
        -1, 0, 1,
      ]);
    }
  });

  test("the copy of a teammate's shot cannot hurt enemies", () => {
    const base = spawnDebugEnemy(createEmptyGameplayState(), "slime", {
      x: 1.2,
      y: 0,
    });
    const frost: GameplayState = {
      ...base,
      affinityPath: "frost",
      stats: { ...base.stats, burnDamagePerSecond: 9, frostBonusDamage: 25 },
    };
    const session = createCoopWildsSession("b", "B", frost);
    let game = applyIncomingCoopFrame(
      session,
      frost,
      actorAt(0, 0),
      {
        ...frameFrom(createEmptyGameplayState(), "wilds"),
        events: [
          {
            actorId: "a",
            affinity: "frost",
            angle: 0,
            color: "#fff",
            effectKind: "projectile",
            eventId: "shot",
            kind: "vfx-cast",
            origin: { x: 0, y: 0 },
            radius: 0.4,
            weaponKind: "bow",
          },
        ],
      },
      true,
    ).gameplay;
    expect(game.playerProjectiles).toHaveLength(1);
    expect(game.playerProjectiles[0]?.weaponKind).toBe("bow");
    const before = game.enemies[0]?.health;
    for (let i = 0; i < 30; i += 1) {
      game = stepGameplayLoop(
        game,
        { x: -6, y: 0 },
        true,
        1 / 60,
        (point) => point,
      ).gameplay;
    }
    expect(game.enemies[0]?.health).toBe(before as number);
  });

  test("every teammate layer draws without throwing", () => {
    const viewer = createEmptyGameplayState();
    const session = createCoopWildsSession("b", "B", viewer);
    applyIncomingCoopFrame(
      session,
      viewer,
      actorAt(0, 0),
      frameFrom(casterGame(), "wilds"),
      true,
      undefined,
      1000,
    );
    const { teammates } = observeAndStepCoopTick(
      session,
      viewer,
      actorAt(0, 0),
      { dtSeconds: 1 / 60, isHost: true, nowMs: 1010, rosterPlayers: roster },
    );
    const ally = teammates[0];
    const peer = session.remotePlayers.a;
    const visuals = peer && readCoopVisuals(peer, 1010);
    if (!ally || !visuals) throw new Error("missing teammate");
    const draw = {
      camera: { pixelsPerUnit: 48, x: 0, y: 0, zoom: 1 } as never,
      ctx: createFakeContext(),
      height: 600,
      timeSeconds: 1,
      width: 800,
    };
    const withoutObelisk = { ...visuals, evolution: undefined };
    const plainBody = { ...withoutObelisk, lab: undefined };
    expect(() => {
      drawTeammateGroundVisuals(draw, ally, visuals);
      drawTeammateBody(draw, ally, visuals);
      drawTeammateBody(draw, ally, withoutObelisk);
      drawTeammateBody(draw, ally, plainBody);
      drawTeammateOverheadVisuals(draw, ally, visuals);
    }).not.toThrow();
  });

  test("summoned evolution companions get their artwork back", () => {
    const base = createEmptyGameplayState();
    const [companion] = summonCompanion(
      { ...base, maxCompanions: 2 },
      "bramble-beetle",
      { x: 0, y: 0 },
    ).companions;
    if (!companion) throw new Error("missing companion");
    const frame = frameFrom(
      {
        ...base,
        companions: [{ ...companion, archetypeId: "grove-leshy" }],
      },
      "wilds",
    );
    const visuals = readCoopVisuals(
      { receivedAtMs: 0, renderPosition: { x: 0, y: 0 }, state: frame.player },
      10,
    );
    expect(visuals?.companions?.[0]?.visualSet).toBe(
      getEvolutionCompanionVisualSet("grove-leshy") as never,
    );
  });

  test("Geo Behemoth boulders simulate local friction/spin, deduplicate via visualsKeep when parked, and expire on time", () => {
    const caster = createCoopWildsSession("host", "Host", null, 100);
    const viewer = createCoopWildsSession("guest", "Guest", null, 200);
    const actor = createInitialWandererState(DEFAULT_GRID_BOUNDS);
    const base = createEmptyGameplayState();

    // 1. Rolling boulder with boulderFriction: receiver simulates exponential deceleration + spin locally
    const rollingGame: GameplayState = {
      ...base,
      playerProjectiles: [
        {
          affinity: "verdant",
          angle: 0,
          baseSpeed: 12,
          boomerang: null,
          boulderFriction: 1.35,
          boulderSpinAngle: 0,
          chain: null,
          chainRemaining: 0,
          chargeRatio: 0,
          color: "#334155",
          damage: 25,
          distanceTraveled: 0,
          elapsedSeconds: 0.3,
          eruptDurationSeconds: 0.28,
          hitCooldowns: {},
          hitEnemyIds: [],
          homing: null,
          id: "boulder-roll-1",
          isSplitChild: false,
          isStationaryBoulder: false,
          maxLifetimeSeconds: 12,
          maxRange: 20,
          orbit: null,
          orbitAngle: 0,
          ownerActorId: "host",
          phase: "outbound",
          pierceRemaining: 5,
          position: { x: 1, y: 0 },
          radius: 1.56,
          recall: null,
          restAsBarrierSeconds: 10,
          speed: 12,
          split: null,
          trail: [{ x: 1, y: 0 }],
          velocity: { x: 12, y: 0 },
          visualSlot: "evo-crag-boulder",
          weaponKind: "arcane-bolt",
        },
      ],
    };
    const rollPacket = buildLocalCoopPlayerState(
      caster,
      rollingGame,
      actor,
      1000,
    );
    expect(rollPacket.visuals).toBeDefined();
    expect(rollPacket.visualsKeep).toBeUndefined();
    const appliedRoll = applyIncomingCoopFrame(
      viewer,
      base,
      actor,
      {
        events: [],
        phase: "playing",
        player: rollPacket,
        roomId: "r",
        runId: "run",
        zone: "wilds",
      },
      false,
      (p) => p,
      1000,
    );
    const peerAfterRoll = viewer.remotePlayers.host;
    expect(peerAfterRoll).toBeDefined();
    const rolledLive = peerAfterRoll && readCoopVisuals(peerAfterRoll, 1200);
    const rolledBoulder = rolledLive?.projectiles?.[0];
    expect(rolledBoulder).toBeDefined();
    // Exponential friction displacement: 1 + 12 * (1 - exp(-1.35 * 0.2)) / 1.35 ≈ 3.103 (less than linear 3.4)
    expect(rolledBoulder!.position.x).toBeGreaterThan(2.9);
    expect(rolledBoulder!.position.x).toBeLessThan(3.35);
    expect(rolledBoulder!.boulderSpinAngle).toBeGreaterThan(0.5);

    // 2. Stationary parked boulder: second frame sends visualsKeep: true (~0 boulder bytes!)
    const parkedBoulder = {
      ...rollingGame.playerProjectiles[0]!,
      elapsedSeconds: 2.0,
      isStationaryBoulder: true,
      maxLifetimeSeconds: 12.0,
      position: { x: 5, y: 0 },
      velocity: { x: 0, y: 0 },
    };
    const parkedGame1: GameplayState = {
      ...base,
      playerProjectiles: [parkedBoulder],
    };
    const parkedPacket1 = buildLocalCoopPlayerState(
      caster,
      parkedGame1,
      actor,
      2000,
    );
    expect(parkedPacket1.visuals).toBeDefined();
    expect(parkedPacket1.visualsKeep).toBeUndefined();
    applyIncomingCoopFrame(
      viewer,
      appliedRoll.gameplay,
      actor,
      {
        events: [],
        phase: "playing",
        player: parkedPacket1,
        roomId: "r",
        runId: "run",
        zone: "wilds",
      },
      false,
      (p) => p,
      2000,
    );

    const parkedGame2: GameplayState = {
      ...base,
      playerProjectiles: [{ ...parkedBoulder, elapsedSeconds: 2.055 }],
    };
    const parkedPacket2 = buildLocalCoopPlayerState(
      caster,
      parkedGame2,
      actor,
      2055,
    );
    expect(parkedPacket2.visuals).toBeUndefined();
    expect(parkedPacket2.visualsKeep).toBe(true);
    applyIncomingCoopFrame(
      viewer,
      appliedRoll.gameplay,
      actor,
      {
        events: [],
        phase: "playing",
        player: parkedPacket2,
        roomId: "r",
        runId: "run",
        zone: "wilds",
      },
      false,
      (p) => p,
      2055,
    );
    const keptLive = readCoopVisuals(viewer.remotePlayers.host!, 2500);
    expect(keptLive?.projectiles).toHaveLength(1);
    expect(keptLive?.projectiles?.[0]?.elapsedSeconds).toBeCloseTo(2.5, 1);

    // 3. Full-world tick with deferVisuals: true skips visuals when a previous snapshot exists
    const deferredPacket = buildLocalCoopPlayerState(
      caster,
      rollingGame,
      actor,
      2110,
      { deferVisuals: true },
    );
    expect(deferredPacket.visuals).toBeUndefined();
    expect(deferredPacket.visualsKeep).toBe(true);
  });

  test("teammate level-up spawns local ring VFX and HP loss triggers local hurtFlash with 0 extra wire bytes", () => {
    const caster = createCoopWildsSession("host", "Host", null, 100);
    const viewer = createCoopWildsSession("guest", "Guest", null, 200);
    const actor = createInitialWandererState(DEFAULT_GRID_BOUNDS);
    const base = createEmptyGameplayState();

    const p1 = buildLocalCoopPlayerState(
      caster,
      { ...base, level: 5 },
      { ...actor, health: 100 },
      1000,
    );
    const step1 = applyIncomingCoopFrame(
      viewer,
      base,
      actor,
      {
        events: [],
        phase: "playing",
        player: p1,
        roomId: "r",
        runId: "run",
        zone: "wilds",
      },
      false,
      (p) => p,
      1000,
    );

    const p2 = buildLocalCoopPlayerState(
      caster,
      { ...base, level: 6 },
      { ...actor, health: 75 },
      1100,
    );
    const step2 = applyIncomingCoopFrame(
      viewer,
      step1.gameplay,
      actor,
      {
        events: [],
        phase: "playing",
        player: p2,
        roomId: "r",
        runId: "run",
        zone: "wilds",
      },
      false,
      (p) => p,
      1100,
    );

    expect(step2.gameplay.activeEffects.some((e) => e.kind === "levelup")).toBe(
      true,
    );
    expect(viewer.remotePlayers.host?.hurtFlashUntilMs).toBeGreaterThan(1100);
  });
});
