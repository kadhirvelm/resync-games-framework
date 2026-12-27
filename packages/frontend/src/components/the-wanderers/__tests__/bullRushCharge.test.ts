import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CHARGE_PLOW_VFX_SRC,
  CHARGE_WAKE_VFX_SRC,
} from "../data/chargeVisualSet";
import { getBranchHeroVisualSet } from "../data/heroVisualSet";
import { plantEcho } from "../logic/evolutionRuntime";
import {
  buildClassAbilityForEvolution,
  buildClassMovementAbilityForEvolution,
} from "../logic/evolutions";
import {
  castEquippedAbility,
  createInitialGameplayState,
  type GameplayState,
  selectEvolutionChoice,
  setEquippedAbilityAtSlot,
  setEquippedMovementAbility,
  stepGameplayLoop,
} from "../logic/gameplayLoop";
import { castEquippedMovementAbility } from "../logic/livePower";
import {
  createInitialPowerLabRuntime,
  createTickActivationBudgets,
  type WorkingCombatArena,
} from "../logic/powerLab/dispatcher";
import {
  releaseActiveBullRush,
  stepMovementRuntimeForTick,
} from "../logic/powerLab/integration/waveBRuntime";
import { executeMovementMechanic } from "../logic/powerLab/movement/executor";
import { executeRecipeCast } from "../logic/powerLab/simulationAdapter";
import {
  createInitialWandererState,
  DEFAULT_WANDERER_CONFIG,
  type GridPoint,
} from "../logic/wandererSimulation";
import { computeAbilityStatBreakdowns } from "../logic/weaponGems/statBreakdown";
import { generateSketchWorld } from "../logic/worldMap";

const identityResolve = (pt: GridPoint): GridPoint => pt;

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function createTestArena(game: GameplayState): WorkingCombatArena {
  return {
    activeEffects: [...game.activeEffects],
    alphaBonusPoints: 0,
    bossDefeated: game.runStats.bossDefeated,
    budgets: createTickActivationBudgets(),
    defeatedEnemyIds: {},
    dyingEnemies: [...game.dyingEnemies],
    enemies: [...game.enemies],
    enemyRuntime: {},
    eventBuffer: { events: [], nextSeq: 1, tick: 0 },
    floatingTexts: [...game.floatingTexts],
    kills: 0,
    legacyEvents: [],
    nextCueRef: { value: 1 },
    nextEffectIdRef: { value: 1 },
    totalXpAwarded: 0,
    visualCues: [],
    wildsTraits: game.stats.wildsTraits,
  };
}

function createBullRushRuntime(params?: {
  accelPerSecond?: number;
  baseSpeed?: number;
  maxHoldDurationSeconds?: number;
  maxSpeed?: number;
  minHoldDurationSeconds?: number;
}) {
  const exec = executeMovementMechanic({
    actorHealth: 100,
    actorId: "player",
    actorPosition: { x: 0, y: 0 },
    aimDir: { x: 1, y: 0 },
    facing: 1,
    mechanic: "bull-rush",
    nextId: "rush-test-1",
    params,
    validation: {
      collision: {
        bounds: { maxX: 80, maxY: 80, minX: -80, minY: -80 },
        getSurface: () => "ground",
        isWalkable: () => true,
        resolveCollision: identityResolve,
      },
    },
  });
  expect(exec.executed).toBe(true);
  expect(exec.spawnedEffect?.kind).toBe("bull-rush");
  const baseRuntime = createInitialPowerLabRuntime();
  return {
    ...baseRuntime,
    activeMovementEffects: exec.spawnedEffect ? [exec.spawnedEffect] : [],
  };
}

describe("Hold-to-charge accelerating bull-rush", () => {
  test("accelerates smoothly while held and lasts longer than the legacy 0.5s cap", () => {
    const baseGame = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    const arena = createTestArena({ ...baseGame, enemies: [] });
    const rng = createSeededRng(42);
    let runtime = createBullRushRuntime({
      accelPerSecond: 12,
      baseSpeed: 8,
      maxHoldDurationSeconds: 2.4,
      maxSpeed: 20,
      minHoldDurationSeconds: 0.35,
    });
    let pos: GridPoint = { x: 0, y: 0 };

    // Step 0.1s
    let step = stepMovementRuntimeForTick(
      arena,
      runtime,
      pos,
      10,
      0.1,
      identityResolve,
      rng,
      0,
      undefined,
      undefined,
      { x: 1, y: 0 },
    );
    const early = step.activeMovementEffects.find(
      (fx) => fx.kind === "bull-rush",
    );
    expect(early).toBeDefined();
    const earlySpeed =
      early?.kind === "bull-rush" ? (early.currentSpeed ?? 0) : 0;
    expect(earlySpeed).toBeGreaterThan(8);
    runtime = { ...runtime, activeMovementEffects: step.activeMovementEffects };
    pos = step.playerPositionOverride ?? pos;

    // Step another 0.8s (total 0.9s — well past old 0.5s duration!)
    for (let i = 0; i < 8; i += 1) {
      step = stepMovementRuntimeForTick(
        arena,
        runtime,
        pos,
        10,
        0.1,
        identityResolve,
        rng,
        0,
        undefined,
        undefined,
        { x: 1, y: 0 },
      );
      runtime = {
        ...runtime,
        activeMovementEffects: step.activeMovementEffects,
      };
      pos = step.playerPositionOverride ?? pos;
    }

    const late = runtime.activeMovementEffects?.find(
      (fx) => fx.kind === "bull-rush",
    );
    expect(late).toBeDefined();
    expect(late?.kind).toBe("bull-rush");
    if (late?.kind === "bull-rush") {
      expect(late.currentSpeed ?? 0).toBeGreaterThan(earlySpeed);
      expect(late.speedRatio ?? 0).toBeGreaterThan(0.7);
      expect(late.pathPoints?.length ?? 0).toBeGreaterThan(2);
    }
    expect(pos.x).toBeGreaterThan(9);
  });

  test("stops and slams cleanly when Space is released past minHoldDurationSeconds", () => {
    const baseGame = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    const slime = baseGame.enemies.find((e) => e.kind === "slime" && !e.isBoss);
    if (!slime) throw new Error("Missing slime fixture");
    const arena = createTestArena({
      ...baseGame,
      enemies: [
        {
          ...slime,
          behaviorState: undefined,
          construct: undefined,
          health: 500,
          id: "dummy",
          maxHealth: 500,
          position: { x: 2.0, y: 0 },
        },
      ],
    });
    const rng = createSeededRng(7);
    let runtime = createBullRushRuntime({ minHoldDurationSeconds: 0.35 });
    let pos: GridPoint = { x: 0, y: 0 };

    // Hold for 0.45s
    for (let i = 0; i < 9; i += 1) {
      const res = stepMovementRuntimeForTick(
        arena,
        runtime,
        pos,
        20,
        0.05,
        identityResolve,
        rng,
      );
      runtime = {
        ...runtime,
        activeMovementEffects: res.activeMovementEffects,
      };
      pos = res.playerPositionOverride ?? pos;
    }
    expect(runtime.activeMovementEffects?.length).toBe(1);

    // Release Space -> next tick ends with shockwave slam + stun
    const released = releaseActiveBullRush(runtime);
    expect(released).toBeDefined();
    const finalStep = stepMovementRuntimeForTick(
      arena,
      released ?? runtime,
      pos,
      20,
      0.05,
      identityResolve,
      rng,
    );
    expect(finalStep.activeMovementEffects).toHaveLength(0);
    expect(arena.enemies[0]?.health ?? 500).toBeLessThan(500);
    expect(
      arena.visualCues.some((cue) => cue.kind === "ground-bounce-ring"),
    ).toBe(true);
  });

  test("exposes subtle steering toward held directional input", () => {
    const baseGame = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    const arena = createTestArena({ ...baseGame, enemies: [] });
    const rng = createSeededRng(11);
    let runtime = createBullRushRuntime();
    let pos: GridPoint = { x: 0, y: 0 };

    for (let i = 0; i < 5; i += 1) {
      const step = stepMovementRuntimeForTick(
        arena,
        runtime,
        pos,
        10,
        0.08,
        identityResolve,
        rng,
        0,
        undefined,
        undefined,
        { x: 0, y: 1 },
      );
      runtime = {
        ...runtime,
        activeMovementEffects: step.activeMovementEffects,
      };
      pos = step.playerPositionOverride ?? pos;
    }
    expect(pos.y).toBeGreaterThan(0.5);
    expect(pos.x).toBeGreaterThan(0.5);
  });

  test("casts the real Ironwood Regent Stag Charge recipe in accelerating held mode", () => {
    const baseGame = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    const world = generateSketchWorld();
    const runtime = createInitialPowerLabRuntime();
    const stagCharge = buildClassMovementAbilityForEvolution(
      "verdant",
      3,
      "verdant-stag",
    );
    if (!stagCharge?.powerRecipe) {
      throw new Error("Missing verdant-stag Stag Charge recipe");
    }
    const res = executeRecipeCast(
      baseGame,
      runtime,
      stagCharge.powerRecipe,
      "player",
      { x: -236, y: 0 },
      { x: 1, y: 0 },
      0,
      identityResolve,
      createSeededRng(3),
      undefined,
      {
        world: {
          bounds: world.bounds,
          getSurface: () => "ground",
          isWalkable: () => true,
          resolveCollision: identityResolve,
        },
      },
    );
    expect(res.rejected).toBe(false);
    const rush = res.runtime.activeMovementEffects?.find(
      (fx) => fx.kind === "bull-rush",
    );
    expect(rush?.kind).toBe("bull-rush");
    if (rush?.kind === "bull-rush") {
      expect(rush.heldMode).toBe(true);
      expect(rush.maxHoldDurationSeconds).toBeUndefined();
    }
  });

  test("holds Stag Charge continuously without a max duration and defers cooldown until release", () => {
    const world = generateSketchWorld();
    const stagCharge = buildClassMovementAbilityForEvolution(
      "verdant",
      3,
      "verdant-stag",
    );
    if (!stagCharge) {
      throw new Error("Missing verdant-stag Stag Charge");
    }

    // Continuous hold: no max hold duration trait
    const baseGame = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    const breakdown = computeAbilityStatBreakdowns(stagCharge, baseGame);
    expect(breakdown.traits.some((t) => t.startsWith("Max hold"))).toBe(false);

    const distantEnemy = baseGame.enemies.find(
      (e) => e.kind === "slime" && !e.isBoss,
    );
    if (!distantEnemy) throw new Error("Missing slime fixture");
    let game = setEquippedMovementAbility(
      {
        ...baseGame,
        enemies: [
          {
            ...distantEnemy,
            behaviorState: undefined,
            construct: undefined,
            id: "distant-slime",
            position: { x: 40, y: 40 },
          },
        ],
      },
      stagCharge,
    );
    let actor = {
      ...createInitialWandererState(world.bounds, DEFAULT_WANDERER_CONFIG),
      mana: 100,
      position: { x: 0, y: 0 },
    };

    const cast = castEquippedMovementAbility(
      game,
      actor,
      { x: 1, y: 0 },
      world,
    );
    expect(cast.castSucceeded).toBe(true);
    game = cast.gameplay;
    actor = cast.wanderer;

    // Cooldown has NOT started while the charge is active
    expect(game.abilityCooldowns[stagCharge.id] ?? 0).toBe(0);

    // Re-casting while charging is blocked
    const recast = castEquippedMovementAbility(
      game,
      actor,
      { x: 1, y: 0 },
      world,
    );
    expect(recast.castSucceeded).toBe(false);

    // Hold for 4.5s (well past the old 2.6s cap) — still charging continuously, still no cooldown
    for (let i = 0; i < 45; i += 1) {
      const step = stepGameplayLoop(
        game,
        actor.position,
        false,
        0.1,
        identityResolve,
        createSeededRng(19),
        actor,
      );
      game = step.gameplay;
      if (step.playerPositionOverride) {
        actor = { ...actor, position: step.playerPositionOverride };
      }
    }
    expect(
      game.powerLab?.activeMovementEffects?.some(
        (fx) => fx.kind === "bull-rush",
      ),
    ).toBe(true);
    expect(game.abilityCooldowns[stagCharge.id] ?? 0).toBe(0);

    // Release Space -> next tick slams and starts the full cooldown
    game = {
      ...game,
      powerLab: releaseActiveBullRush(game.powerLab),
    };
    const endStep = stepGameplayLoop(
      game,
      actor.position,
      false,
      0.1,
      identityResolve,
      createSeededRng(20),
      actor,
    );
    game = endStep.gameplay;
    expect(
      game.powerLab?.activeMovementEffects?.some(
        (fx) => fx.kind === "bull-rush",
      ),
    ).toBe(false);
    const startedCd = game.abilityCooldowns[stagCharge.id] ?? 0;
    expect(startedCd).toBeGreaterThan(2.0);

    // Subsequent tick counts the cooldown down
    const afterStep = stepGameplayLoop(
      game,
      actor.position,
      false,
      0.5,
      identityResolve,
      createSeededRng(21),
      actor,
    );
    expect(
      afterStep.gameplay.abilityCooldowns[stagCharge.id] ?? 0,
    ).toBeLessThan(startedCd);
  });
});

describe("Ironwood Regent charge visual assets", () => {
  test("registers the dedicated charge clip on verdant-stag and ships VFX sprites", () => {
    const stagSet = getBranchHeroVisualSet("verdant-stag");
    const chargeSlot = stagSet.slots.find((slot) => slot.slotId === "charge");
    expect(chargeSlot).toBeDefined();
    expect(chargeSlot?.frames.length).toBe(4);
    expect(chargeSlot?.loop).toBe(true);

    const publicRoot = join(import.meta.dir, "../../../../public");
    expect(
      existsSync(join(publicRoot, CHARGE_PLOW_VFX_SRC.split("?")[0] ?? "")),
    ).toBe(true);
    expect(
      existsSync(join(publicRoot, CHARGE_WAKE_VFX_SRC.split("?")[0] ?? "")),
    ).toBe(true);

    const stripPath = join(
      publicRoot,
      "the-wanderers/hero-verdant-stag/charge-strip.png",
    );
    expect(existsSync(stripPath)).toBe(true);
    const png = readFileSync(stripPath);
    expect(png.readUInt32BE(16)).toBe(960);
    expect(png.readUInt32BE(20)).toBe(272);
  });
});

describe("Ironwood Crown expanding & returning 360° waves", () => {
  test("swells dramatically outward to push a close enemy out, then shrinks back in pulling it home", () => {
    const base = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    const slime = base.enemies.find((e) => e.kind === "slime" && !e.isBoss);
    if (!slime) throw new Error("Missing slime fixture");
    const origin: GridPoint = { x: 0, y: 0 };

    let game = selectEvolutionChoice(
      { ...base, level: 30, pendingEvolutionChoice: true },
      "verdant",
    ).gameplay;
    game = setEquippedAbilityAtSlot(
      game,
      1,
      buildClassAbilityForEvolution("verdant", 3, "verdant-stag"),
    );
    game = {
      ...game,
      enemies: [
        {
          ...slime,
          behaviorState: undefined,
          construct: undefined,
          health: 100_000,
          id: "close-dummy",
          maxHealth: 100_000,
          position: { x: 0.4, y: 0 },
          stunRemainingSeconds: 60,
        },
      ],
      groundHazards: [],
      projectiles: [],
    };

    game = castEquippedAbility(
      game,
      1,
      origin,
      { x: 1, y: 0 },
      999,
      identityResolve,
    ).gameplay;

    const distances: number[] = [];
    for (let tick = 0; tick < 165; tick += 1) {
      game = stepGameplayLoop(
        game,
        origin,
        false,
        1 / 60,
        identityResolve,
        createSeededRng(10),
      ).gameplay;
      const e = game.enemies.find((en) => en.id === "close-dummy");
      if (e) {
        distances.push(
          Math.hypot(e.position.x - origin.x, e.position.y - origin.y),
        );
      }
    }

    const peakDist = Math.max(...distances);
    const finalDist = distances[distances.length - 1] ?? 0;
    // Outgoing 6 waves hurl the close enemy all the way out past 7.5 units.
    expect(peakDist).toBeGreaterThanOrEqual(7.5);
    // Returning 5 waves pull it noticeably back inward toward the center.
    expect(finalDist).toBeLessThan(peakDist - 1.0);
  });

  test("each sprouted Seed erupts out and back in its own waves centered on that Seed", () => {
    const base = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    const slime = base.enemies.find((e) => e.kind === "slime" && !e.isBoss);
    if (!slime) throw new Error("Missing slime fixture");
    const playerOrigin: GridPoint = { x: 0, y: 0 };
    const remoteSeedPos: GridPoint = { x: 20, y: 0 };

    let game = selectEvolutionChoice(
      { ...base, level: 30, pendingEvolutionChoice: true },
      "verdant",
    ).gameplay;
    game = setEquippedAbilityAtSlot(
      game,
      1,
      buildClassAbilityForEvolution("verdant", 3, "verdant-stag"),
    );
    // Plant one Seed at the player (claims sprout empowerment) and one remote Seed.
    game = plantEcho(game, "verdant", playerOrigin);
    game = plantEcho(game, "verdant", remoteSeedPos);
    game = {
      ...game,
      enemies: [
        {
          ...slime,
          behaviorState: undefined,
          construct: undefined,
          health: 100_000,
          id: "seed-dummy",
          maxHealth: 100_000,
          // Slightly left of the remote Seed so outward push moves toward x < 20.
          position: { x: remoteSeedPos.x - 0.5, y: 0 },
          stunRemainingSeconds: 60,
        },
      ],
      groundHazards: [],
      projectiles: [],
    };

    game = castEquippedAbility(
      game,
      1,
      playerOrigin,
      { x: 1, y: 0 },
      999,
      identityResolve,
    ).gameplay;
    expect(game.evolutionRuntime?.echoes).toHaveLength(0);
    // Main cast (88 waves + 1 haste) + 1 remote Seed (66 waves) = 155 beats, zero truncation.
    expect(game.evolutionRuntime?.beats.length).toBe(155);

    let peakDistFromSeed = 0;
    let finalDistFromSeed = 0;
    for (let tick = 0; tick < 205; tick += 1) {
      game = stepGameplayLoop(
        game,
        playerOrigin,
        false,
        1 / 60,
        identityResolve,
        createSeededRng(12),
      ).gameplay;
      const dummy = game.enemies.find((en) => en.id === "seed-dummy");
      if (dummy) {
        const dist = Math.hypot(
          dummy.position.x - remoteSeedPos.x,
          dummy.position.y - remoteSeedPos.y,
        );
        if (dist > peakDistFromSeed) peakDistFromSeed = dist;
        finalDistFromSeed = dist;
      }
    }

    expect(peakDistFromSeed).toBeGreaterThanOrEqual(6.5);
    expect(finalDistFromSeed).toBeLessThan(peakDistFromSeed - 1.0);
  });
});

describe("Worldtree Rootway distinct burrow & healing bloom VFX", () => {
  test("tags activeBurrow with worldtree visualTheme, ships custom hand-drawn sprites, and emits rootway-bloom VFX on eruption", () => {
    const publicRoot = join(import.meta.dir, "../../../../public");
    for (const file of [
      "the-wanderers/vfx/abilities/rootway-trail.png",
      "the-wanderers/vfx/abilities/rootway-ridge.png",
      "the-wanderers/vfx/abilities/rootway-bloom.png",
    ]) {
      expect(existsSync(join(publicRoot, file))).toBe(true);
    }

    const world = generateSketchWorld();
    const rootway = buildClassMovementAbilityForEvolution(
      "verdant",
      3,
      "verdant-worldtree",
    );
    if (!rootway) {
      throw new Error("Missing verdant-worldtree Rootway movement");
    }
    const base = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    let game = setEquippedMovementAbility({ ...base, enemies: [] }, rootway);
    let actor = {
      ...createInitialWandererState(world.bounds, DEFAULT_WANDERER_CONFIG),
      mana: 100,
      position: { x: 0, y: 0 },
    };

    const cast = castEquippedMovementAbility(
      game,
      actor,
      { x: 1, y: 0 },
      world,
    );
    expect(cast.castSucceeded).toBe(true);
    expect(cast.gameplay.powerLab?.activeBurrow?.visualTheme).toBe("worldtree");
    game = cast.gameplay;
    actor = cast.wanderer;

    let sawRootwayBloom = false;
    let totalHeal = 0;
    for (let i = 0; i < 12; i += 1) {
      const step = stepGameplayLoop(
        game,
        actor.position,
        false,
        0.05,
        identityResolve,
        createSeededRng(33),
        actor,
      );
      game = step.gameplay;
      totalHeal += step.playerHealAmount;
      if (step.playerPositionOverride) {
        actor = { ...actor, position: step.playerPositionOverride };
      }
      if (
        game.activeEffects.some(
          (fx) => fx.visualParticleSlot === "rootway-bloom",
        )
      ) {
        sawRootwayBloom = true;
      }
    }

    expect(totalHeal).toBeGreaterThan(0);
    expect(sawRootwayBloom).toBe(true);
  });
});
