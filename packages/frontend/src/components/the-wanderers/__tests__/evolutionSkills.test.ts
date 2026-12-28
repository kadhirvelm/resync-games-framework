import { describe, expect, spyOn, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { playCombatEventSounds } from "../audio/combatSounds";
import { THE_WANDERERS_AUDIO_SPECS } from "../data/audio";
import {
  getEvolutionVfxSrc,
  preloadEvolutionSkillArt,
} from "../data/evolutionSkillArt";
import { getBranchHeroVisualSet } from "../data/heroVisualSet";
import { resolveMovementAbilityIconUrl } from "../data/movementVisualSet";
import { ABILITY_CATALOG } from "../logic/abilities";
import { usesMovementDirectionForCast } from "../logic/evolutionMovement";
import {
  BRIAR_GUILLOTINE_NEARBY_KILL_RADIUS,
  beginEvolutionAbilityCharge,
  computeEvolutionChargedShotStats,
  EMBER_WISP_ORBIT_RADIUS,
  MAX_ECHOES,
  plantEcho,
  releaseEvolutionAbilityCharge,
} from "../logic/evolutionRuntime";
import {
  ECHO_LIFETIME_SECONDS,
  ECHO_NAMES,
  EVOLUTION_CUES,
  EVOLUTION_SKILLS,
  EVOLUTION_VFX_SLOTS,
  type EvolutionSkillKey,
  type EvolutionSkillPair,
  evolutionPotency,
  FROST_PYLON_MAX_LIFETIME_SECONDS,
  resolveEvolutionAbilityDescription,
} from "../logic/evolutionSkills";
import {
  buildClassAbilityForEvolution,
  buildClassMovementAbilityForEvolution,
  EVOLUTION_BRANCH_FORMS,
  EVOLUTION_TIER3_BY_PARENT,
  type EvolutionTier2FormId,
} from "../logic/evolutions";
import {
  castEquippedAbility,
  createInitialGameplayState,
  type GameplayState,
  getEquippedAbilityInSlot,
  getEquippedMovementAbility,
  revertToPreviousEvolutionMilestone,
  selectEvolutionChoice,
  setEquippedAbilityAtSlot,
  setEquippedMovementAbility,
  stepGameplayLoop,
  summonCompanion,
} from "../logic/gameplayLoop";
import { ascendTowerStaircasePortal } from "../logic/homeTown";
import {
  castEquippedMovementAbility,
  castLivePower,
  isPlayerActivelyEvading,
  liveCollision,
} from "../logic/livePower";
import {
  releaseActiveBullRush,
  releaseActiveCyclone,
  releaseActiveLeap,
  releaseActiveRammingRoll,
} from "../logic/powerLab/integration/waveBRuntime";
import { resolveBoulderBarrierCollision } from "../logic/rangedProjectiles";
import {
  createInitialWandererState,
  DEFAULT_WANDERER_CONFIG,
  type GridPoint,
} from "../logic/wandererSimulation";
import {
  equipWeaponToSlot,
  grantGemToPouch,
  grantWeaponToArsenal,
  installGemIntoWeapon,
} from "../logic/weaponGems/runtime";
import { generateSketchWorld } from "../logic/worldMap";
import {
  drawArchmageFirestormsGround,
  drawArchmageFirestormsOverhead,
  drawAttackEffects,
  drawEvolutionFirePhantoms,
  drawGroundHazards,
  drawPlayerProjectiles,
} from "../views/canvas/combatVfxRenderer";

import { wanderersMediaCache } from "../views/canvas/visualSetResolver";

const world = generateSketchWorld();
const collision = liveCollision(world);
const HOME: GridPoint = { x: -236, y: 0 };
const DUMMY_HEALTH = 10_000_000;
const PUBLIC_ROOT = join(import.meta.dir, "../../../../public");
const skillKeys = Object.keys(EVOLUTION_SKILLS) as EvolutionSkillKey[];
const pairOf = (key: EvolutionSkillKey): EvolutionSkillPair =>
  EVOLUTION_SKILLS[key];

/** Builds a tier-1 character holding the given evolution's skills, facing stunned dummies. */
function stage(key: EvolutionSkillKey, level: number, dummies = 1) {
  const affinity = key.split("-")[0] as "ember" | "frost" | "verdant";
  const form = Object.values(EVOLUTION_BRANCH_FORMS).find(
    (entry) => entry.formId === key,
  );
  const base = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
  const slime = base.enemies.find((e) => e.kind === "slime" && !e.isBoss);
  if (!slime) throw new Error("Missing slime");
  let game = selectEvolutionChoice(
    { ...base, level, pendingEvolutionChoice: true },
    affinity,
  ).gameplay;
  game = setEquippedAbilityAtSlot(
    game,
    1,
    buildClassAbilityForEvolution(affinity, form?.tier ?? 1, form?.formId),
  );
  game = setEquippedMovementAbility(
    game,
    buildClassMovementAbilityForEvolution(
      affinity,
      form?.tier ?? 1,
      form?.formId,
    ),
  );
  game = {
    ...game,
    enemies: Array.from({ length: dummies }, (_, index) => ({
      ...slime,
      behaviorState: undefined,
      construct: undefined,
      health: DUMMY_HEALTH,
      id: `dummy-${index}`,
      maxHealth: DUMMY_HEALTH,
      position: { x: HOME.x + 2 + index * 0.6, y: HOME.y },
      stunRemainingSeconds: 60,
    })),
    groundHazards: [],
    projectiles: [],
  };
  const actor = {
    ...createInitialWandererState(world.bounds, DEFAULT_WANDERER_CONFIG),
    mana: 999,
    position: { ...HOME },
    target: { ...HOME },
  };
  return { actor, game };
}

/** Advances the real gameplay loop, holding dummies in place when asked. */
function advance(
  game: GameplayState,
  seconds: number,
  options: { cast?: boolean; hold?: boolean } = {},
): GameplayState {
  const spots = game.enemies.map((enemy) => ({ ...enemy.position }));
  let next = game;
  for (let tick = 0; tick < seconds * 60; tick += 1) {
    if (options.cast) {
      next = castEquippedAbility(
        next,
        1,
        HOME,
        { x: 1, y: 0 },
        999,
        undefined,
        () => 0.99,
      ).gameplay;
    }
    next = stepGameplayLoop(
      next,
      HOME,
      false,
      1 / 60,
      undefined,
      () => 0.99,
      undefined,
      collision,
    ).gameplay;
    if (options.hold && tick % 30 === 0) {
      next = {
        ...next,
        enemies: next.enemies.map((enemy, index) => ({
          ...enemy,
          position: spots[index] ?? enemy.position,
        })),
      };
    }
  }
  return next;
}

/** Damage per second of the class ability alone, as a ratio of Attack. */
function abilityOutput(key: EvolutionSkillKey, level: number): number {
  const { game } = stage(key, level);
  const seconds = 16;
  const after = advance(game, seconds, { cast: true, hold: true });
  const lost = DUMMY_HEALTH - (after.enemies[0]?.health ?? 0);
  return lost / seconds / game.stats.attackDamage;
}

describe("evolution skill book", () => {
  test("covers all 39 evolutions with unique names and unique mechanics", () => {
    expect(skillKeys).toHaveLength(39);
    const names = skillKeys.flatMap((key) => [
      pairOf(key).ability.name,
      pairOf(key).movement.name,
    ]);
    expect(new Set(names).size).toBe(78);

    // Same steps with different numbers would be a stat upgrade in disguise.
    const shape = (key: EvolutionSkillKey) =>
      JSON.stringify(
        pairOf(key).ability.steps.map((step) => [
          step.at,
          step.pattern?.kind,
          step.pattern?.count,
          step.repeat?.count,
          step.onKill,
          step.strike,
        ]),
      ).replace(/"(scale|radius|seconds|tick|power)":[\d.]+,?/g, "");
    expect(new Set(skillKeys.map(shape)).size).toBe(39);
  });

  test("every apex offers a different movement mechanic or landing than its parent", () => {
    const feel = (key: EvolutionSkillKey) => {
      const { movement } = pairOf(key);
      return JSON.stringify([
        movement.mechanic,
        movement.charges ?? 1,
        movement.steps.map((step) => [step.at, step.strike.kind, step.delay]),
      ]);
    };
    for (const [parent, children] of Object.entries(
      EVOLUTION_TIER3_BY_PARENT,
    )) {
      const family = [parent as EvolutionTier2FormId, ...children];
      expect(new Set(family.map(feel)).size).toBe(4);
    }
  });

  test("every element enforces its Echo loop (Ember/Verdant movement plants; Frost ability plants Crystal Pylons for dash-shatter)", () => {
    for (const key of skillKeys) {
      const { ability, movement } = pairOf(key);
      if (key.startsWith("frost")) {
        expect(ability.steps.some((s) => s.strike.kind === "plant")).toBe(true);
        expect(movement.combo).toContain(ECHO_NAMES.frost.singular);
      } else {
        expect(movement.steps.some((s) => s.strike.kind === "plant")).toBe(
          true,
        );
        expect(
          ability.steps.some(
            (s) =>
              s.at === "echoes" ||
              Boolean(s.pattern?.extraCountPerEcho) ||
              s.strike.kind === "chain-phantoms" ||
              s.strike.kind === "sky-barrage" ||
              s.strike.kind === "pillar-formation" ||
              ((s.strike.kind === "zone" ||
                s.strike.kind === "haste" ||
                s.strike.kind === "volley" ||
                s.strike.kind === "ward") &&
                Boolean(s.strike.consumeEchoes)),
          ),
        ).toBe(true);
      }
    }
  });

  test("ships art and a sound spec for everything it references", () => {
    for (const slot of EVOLUTION_VFX_SLOTS) {
      expect(existsSync(join(PUBLIC_ROOT, getEvolutionVfxSrc(slot)))).toBe(
        true,
      );
    }
    for (const key of skillKeys) {
      expect(
        existsSync(
          join(PUBLIC_ROOT, `the-wanderers/abilities/evolution/${key}.png`),
        ),
      ).toBe(true);
    }
    const specIds = new Set<string>(THE_WANDERERS_AUDIO_SPECS.map((s) => s.id));
    for (const cue of EVOLUTION_CUES) expect(specIds.has(cue)).toBe(true);
  });
});

describe("evolution scaling from level 10 to 30", () => {
  test("potency depends on level only", () => {
    expect(evolutionPotency(5)).toBe(1);
    expect(evolutionPotency(10)).toBe(1);
    expect(evolutionPotency(20)).toBe(1.3);
    expect(evolutionPotency(30)).toBe(1.6);
  });

  test("a level 10 skill keeps pace with enemy Health to the end", () => {
    // Enemy Health outgrows Attack, so output per point of Attack has to rise.
    for (const key of ["ember-1", "frost-1", "verdant-1"] as const) {
      expect(abilityOutput(key, 30) / abilityOutput(key, 10)).toBeGreaterThan(
        1.35,
      );
    }
  });

  test("later skills are sidegrades, not bigger numbers", () => {
    const starter =
      (abilityOutput("ember-1", 30) +
        abilityOutput("frost-1", 30) +
        abilityOutput("verdant-1", 30)) /
      3;
    for (const key of skillKeys) {
      const output = abilityOutput(key, 30) / starter;
      // Named so a failure says which skill drifted.
      expect({ inBand: output > 0.6 && output < 1.8, key }).toEqual({
        inBand: true,
        key,
      });
    }
  });

  test("declining later offers keeps the level 10 pair through level 30", () => {
    let game = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    game = selectEvolutionChoice(
      { ...game, level: 10, pendingEvolutionChoice: true },
      "ember",
    ).gameplay;
    const keep = { classAbilitySlot: null, equipMovement: false };
    for (const [level, form] of [
      [20, "ember-titan"],
      [30, "ember-inferno"],
    ] as const) {
      game = selectEvolutionChoice(
        { ...game, level, pendingEvolutionChoice: true },
        "ember",
        HOME,
        form,
        keep,
      ).gameplay;
    }
    expect(game.evolutionFormId).toBe("ember-inferno");
    expect(getEquippedAbilityInSlot(game, 1)?.name).toBe("Wisp Detonation");
    expect(getEquippedMovementAbility(game)?.name).toBe("Blaze Trail");
  });
});

describe("evolution runtime", () => {
  test("a level 10 dash feeds a level 30 ability of the same element", () => {
    const { actor, game } = stage("ember-meteor", 30);
    const dash = buildClassMovementAbilityForEvolution("ember", 1);
    const moved = castEquippedMovementAbility(
      setEquippedMovementAbility(game, dash),
      actor,
      { x: 0, y: 1 },
      world,
    );
    const planted = advance(moved.gameplay, 0.1);
    expect(planted.evolutionRuntime?.echoes).toHaveLength(1);

    const cast = castEquippedAbility(planted, 1, HOME, { x: 1, y: 0 }, 999);
    expect(cast.gameplay.evolutionRuntime?.echoes).toHaveLength(0);
    const plain = castEquippedAbility(game, 1, HOME, { x: 1, y: 0 }, 999);
    const id = "evo-class-ember-meteor";
    expect(cast.gameplay.abilityCooldowns[id]).toBeLessThan(
      plain.gameplay.abilityCooldowns[id] ?? 0,
    );
  });

  test("caps Echoes, and unused ones burst on their own", () => {
    let { game } = stage("frost-1", 10);
    for (let i = 0; i < MAX_ECHOES + 3; i += 1) {
      game = plantEcho(game, "verdant", { x: HOME.x + 2, y: HOME.y });
    }
    expect(game.evolutionRuntime?.echoes).toHaveLength(MAX_ECHOES);
    const after = advance(game, 9.2);
    expect(after.evolutionRuntime?.echoes).toHaveLength(0);
    expect(after.enemies[0]?.health).toBeLessThan(DUMMY_HEALTH);
  });

  test("pulls gather enemies without throwing them past the player", () => {
    const { game } = stage("ember-inferno", 30, 3);
    const cast = castEquippedAbility(game, 1, HOME, { x: 1, y: 0 }, 999);
    const after = advance(cast.gameplay, 0.6);
    for (const [index, enemy] of after.enemies.entries()) {
      const before = game.enemies[index]?.position.x ?? 0;
      expect(enemy.position.x).toBeLessThan(before);
      expect(enemy.position.x).toBeGreaterThan(HOME.x);
    }
  });

  test("targeted movement still escapes when nobody is nearby", () => {
    for (const key of [
      "frost-shade",
      "frost-monarch",
      "ember-blitz",
      "verdant-briar",
    ] as const) {
      const { actor, game } = stage(key, 30);
      const cast = castEquippedMovementAbility(
        { ...game, enemies: [] },
        actor,
        { x: 1, y: 0 },
        world,
      );
      expect(cast.castSucceeded).toBe(true);
      expect(cast.wanderer.position.x).toBeGreaterThan(HOME.x + 1);
    }
  });

  test("every class movement ends and stops overriding the player position", () => {
    for (const key of skillKeys) {
      const { actor, game } = stage(key, 30);
      const cast = castEquippedMovementAbility(
        game,
        actor,
        { x: 1, y: 0 },
        world,
      );
      expect(cast.castSucceeded).toBe(true);
      let state: GameplayState = {
        ...cast.gameplay,
        powerLab: releaseActiveCyclone(
          releaseActiveRammingRoll(
            releaseActiveLeap(releaseActiveBullRush(cast.gameplay.powerLab)),
          ),
        ),
      };
      let player = cast.wanderer;
      let lastOverrideSeconds = 0;
      const collision = liveCollision(world, state.defeatedEncounterIds);
      for (let frame = 1; frame <= 480; frame += 1) {
        const step = stepGameplayLoop(
          { ...state, hitStopSeconds: 0 },
          player.position,
          true,
          1 / 60,
          collision.resolveCollision,
          () => 0.5,
          player,
          collision,
        );
        state = step.gameplay;
        if (step.playerPositionOverride) {
          lastOverrideSeconds = frame / 60;
          player = { ...player, position: step.playerPositionOverride };
        }
      }
      expect(`${key}: ${lastOverrideSeconds < 6}`).toBe(`${key}: true`);
    }
  });

  test("every class movement protects at least as long as the basic dodge", () => {
    for (const key of skillKeys) {
      const { actor, game } = stage(key, 30);
      const cast = castEquippedMovementAbility(
        game,
        actor,
        { x: 1, y: 0 },
        world,
      );
      expect(cast.castSucceeded).toBe(true);
      expect(cast.gameplay.playerInvulnSeconds).toBeGreaterThanOrEqual(
        DEFAULT_WANDERER_CONFIG.dodgeDurationSeconds,
      );
    }
  });

  test("Wildfire Phantoms consume Wisps, stack Burn across hops, and ready the movement skill on kill", () => {
    const { game } = stage("ember-blitz", 30);
    const moveId = "evo-move-ember-blitz";
    // Kill reset check
    const fragile = {
      ...game,
      abilityCooldowns: { ...game.abilityCooldowns, [moveId]: 2.5 },
      enemies: game.enemies.map((enemy) => ({ ...enemy, health: 1 })),
    };
    const killCast = castEquippedAbility(fragile, 1, HOME, { x: 1, y: 0 }, 999);
    const killAfter = advance(killCast.gameplay, 1.5);
    expect(killAfter.enemies.length).toBeLessThan(fragile.enemies.length);
    expect(killAfter.abilityCooldowns[moveId] ?? 0).toBeLessThanOrEqual(0);

    // Wisp consumption + phantom count + stacked burn check
    let wispGame = game;
    wispGame = plantEcho(wispGame, "ember", { x: HOME.x + 1, y: HOME.y });
    wispGame = plantEcho(wispGame, "ember", { x: HOME.x - 1, y: HOME.y });
    wispGame = plantEcho(wispGame, "ember", { x: HOME.x, y: HOME.y + 1 });
    const castWithWisps = castEquippedAbility(
      wispGame,
      1,
      HOME,
      { x: 1, y: 0 },
      999,
    );
    const afterSpawn = advance(castWithWisps.gameplay, 0.05);
    expect(afterSpawn.evolutionRuntime?.echoes ?? []).toHaveLength(0);
    expect(afterSpawn.evolutionRuntime?.firePhantoms ?? []).toHaveLength(5);

    // Canvas renderer must keep save/restore balanced and pass valid CSS colors to gradients.
    let saveDepth = 0;
    const colorStops: string[] = [];
    const mockCtx = {
      arc: () => undefined,
      beginPath: () => undefined,
      createRadialGradient: () => ({
        addColorStop: (_offset: number, color: string) => {
          if (color.includes("#")) {
            throw new SyntaxError(`Invalid gradient color stop: ${color}`);
          }
          colorStops.push(color);
        },
      }),
      drawImage: () => undefined,
      fill: () => undefined,
      fillStyle: "",
      globalAlpha: 1,
      lineCap: "butt",
      lineJoin: "miter",
      lineTo: () => undefined,
      lineWidth: 1,
      moveTo: () => undefined,
      restore: () => {
        saveDepth -= 1;
      },
      rotate: () => undefined,
      save: () => {
        saveDepth += 1;
      },
      scale: () => undefined,
      stroke: () => undefined,
      strokeStyle: "",
      translate: () => undefined,
    } as unknown as CanvasRenderingContext2D;
    drawEvolutionFirePhantoms(
      mockCtx,
      afterSpawn.evolutionRuntime?.firePhantoms ?? [],
      {
        deadzoneHeight: 0,
        deadzoneWidth: 0,
        lerpX: 1,
        lerpY: 1,
        pixelsPerUnit: 52,
        roundPixels: false,
        x: HOME.x,
        y: HOME.y,
        zoom: 1,
      },
      800,
      600,
      1.2,
    );
    expect(saveDepth).toBe(0);
    expect(colorStops.length).toBeGreaterThan(0);

    const afterHops = advance(afterSpawn, 1.8);
    const maxBurnStacks = Math.max(
      ...afterHops.enemies.map((e) => e.burnStacks ?? 0),
    );
    expect(maxBurnStacks).toBeGreaterThanOrEqual(2);

    // With only 1 enemy alive, phantoms hit it once, cannot re-hit the same target, and fizzle out after 1.2s
    const loneGame = { ...game, enemies: game.enemies.slice(0, 1) };
    const loneCast = castEquippedAbility(
      loneGame,
      1,
      HOME,
      { x: 1, y: 0 },
      999,
    );
    const afterFirstHit = advance(loneCast.gameplay, 0.5);
    expect(afterFirstHit.evolutionRuntime?.firePhantoms?.length ?? 0).toBe(2);
    const afterFizzle = advance(afterFirstHit, 1.4);
    expect(afterFizzle.evolutionRuntime?.firePhantoms ?? []).toHaveLength(0);
  });

  test("Wildfire Flash hops once per Space press up to five times within the burst window and resets cooldown + count on any kill", () => {
    const { actor, game } = stage("ember-blitz", 30, 5);
    const moveId = "evo-move-ember-blitz";
    let curGame = game;
    let curActor = actor;
    for (let hop = 1; hop <= 4; hop += 1) {
      const res = castEquippedMovementAbility(
        curGame,
        curActor,
        { x: 1, y: 0 },
        world,
      );
      expect(res.castSucceeded).toBe(true);
      expect(res.gameplay.evolutionRuntime?.flickerBurst?.hopsRemaining).toBe(
        5 - hop,
      );
      expect(res.gameplay.evolutionRuntime?.flickerBurst?.maxHops).toBe(5);
      expect(res.gameplay.abilityCooldowns[moveId] ?? 0).toBe(0);
      curGame = res.gameplay;
      curActor = res.wanderer;
    }

    const press5 = castEquippedMovementAbility(
      curGame,
      curActor,
      { x: 1, y: 0 },
      world,
    );
    expect(press5.castSucceeded).toBe(true);
    expect(press5.gameplay.evolutionRuntime?.flickerBurst).toBeUndefined();
    expect(press5.gameplay.abilityCooldowns[moveId] ?? 0).toBeGreaterThan(0);

    // Cannot re-hit the same target: with only 1 enemy, press 2 blinks out and ends the burst
    const loneGame = { ...game, enemies: game.enemies.slice(0, 1) };
    const loneHop1 = castEquippedMovementAbility(
      loneGame,
      actor,
      { x: 1, y: 0 },
      world,
    );
    const hpAfterHop1 = loneHop1.gameplay.enemies[0]?.health ?? 0;
    expect(hpAfterHop1).toBeLessThan(DUMMY_HEALTH);
    const loneHop2 = castEquippedMovementAbility(
      loneHop1.gameplay,
      loneHop1.wanderer,
      { x: 1, y: 0 },
      world,
    );
    expect(loneHop2.castSucceeded).toBe(true);
    expect(loneHop2.gameplay.enemies[0]?.health).toBe(hpAfterHop1);
    expect(loneHop2.gameplay.evolutionRuntime?.flickerBurst).toBeUndefined();
    expect(loneHop2.gameplay.abilityCooldowns[moveId] ?? 0).toBeGreaterThan(0);

    // Expiry path: pressing Space once then waiting past 1.5s applies cooldown
    const single = castEquippedMovementAbility(
      game,
      actor,
      { x: 1, y: 0 },
      world,
    );
    expect(single.gameplay.evolutionRuntime?.flickerBurst?.hopsRemaining).toBe(
      4,
    );
    const expired = advance(single.gameplay, 1.7);
    expect(expired.evolutionRuntime?.flickerBurst).toBeUndefined();
    expect(expired.abilityCooldowns[moveId] ?? 0).toBeGreaterThan(0);

    // Any kill (including a hop kill or basic attack kill) resets both cooldown and hop count
    const fragile = {
      ...single.gameplay,
      enemies: single.gameplay.enemies.map((e) => ({ ...e, health: 1 })),
    };
    const killHop = castEquippedMovementAbility(
      fragile,
      single.wanderer,
      { x: 1, y: 0 },
      world,
    );
    expect(killHop.castSucceeded).toBe(true);
    expect(killHop.gameplay.evolutionRuntime?.flickerBurst).toBeUndefined();
    expect(killHop.gameplay.abilityCooldowns[moveId] ?? 0).toBe(0);
  });

  test("Scythe Reap hits wounded enemies harder", () => {
    const hit = (healthRatio: number) => {
      const { game } = stage("frost-reaper", 30);
      const health = DUMMY_HEALTH * healthRatio;
      const cast = castEquippedAbility(
        {
          ...game,
          enemies: game.enemies.map((enemy) => ({ ...enemy, health })),
        },
        1,
        HOME,
        { x: 1, y: 0 },
        999,
      );
      return health - (advance(cast.gameplay, 0.3).enemies[0]?.health ?? 0);
    };
    expect(hit(0.3) / hit(1)).toBeGreaterThan(1.8);
  });

  test("big combos play at most three evolution sounds at once", () => {
    const played: string[] = [];
    playCombatEventSounds(EVOLUTION_CUES.slice(0, 8), (id) => {
      played.push(id);
    });
    expect(played).toHaveLength(3);
  });

  test("every evolution ability and movement description reflects its Echo combo, expiry, and cooldown refund", () => {
    for (const key of skillKeys) {
      const affinity = key.split("-")[0] as "ember" | "frost" | "verdant";
      const form = Object.values(EVOLUTION_BRANCH_FORMS).find(
        (entry) => entry.formId === key,
      );
      const pair = pairOf(key);
      const ability = buildClassAbilityForEvolution(
        affinity,
        form?.tier ?? 1,
        form?.formId,
      );
      const movement = buildClassMovementAbilityForEvolution(
        affinity,
        form?.tier ?? 1,
        form?.formId,
      );
      expect(ability.description).toContain(pair.ability.description);
      expect(ability.description).toContain(pair.ability.combo);
      if (pair.ability.cooldownPerEcho) {
        expect(ability.description).toContain(
          `${pair.ability.cooldownPerEcho}s`,
        );
      }
      expect(movement?.description).toContain(pair.movement.description);
      expect(movement?.description).toContain(pair.movement.combo);
      expect(movement?.description).toContain(ECHO_NAMES[affinity].singular);
      const expectedLifetime =
        affinity === "frost"
          ? FROST_PYLON_MAX_LIFETIME_SECONDS
          : ECHO_LIFETIME_SECONDS;
      expect(movement?.description).toContain(
        `Unspent ${ECHO_NAMES[affinity].plural} burst after ${expectedLifetime}s.`,
      );
      expect(movement?.powerRecipe?.description).toBe(movement?.description);
    }

    // Stale saved ability descriptions resolve live to the skill book.
    const rootBurrow = resolveEvolutionAbilityDescription(
      "evo-move-verdant-1",
      "Tunnel underground and erupt, knocking enemies away.",
    );
    expect(rootBurrow).toContain("Leaves a Seed where you dug in.");
    expect(rootBurrow).toContain(
      `Unspent Seeds burst after ${ECHO_LIFETIME_SECONDS}s.`,
    );
    expect(
      resolveEvolutionAbilityDescription("custom-skill", "Fallback text"),
    ).toBe("Fallback text");
  });

  test("audited ability descriptions match their actual mechanics", () => {
    // Pyre Mortar spawns one burning zone, not one per fireball.
    expect(EVOLUTION_SKILLS["ember-pyro"].ability.description).not.toContain(
      "Each leaves burning ground",
    );
    // Rune Citadel refreshes barrier on self regardless of position.
    expect(
      EVOLUTION_SKILLS["verdant-bastion"].ability.description,
    ).not.toContain("Standing inside");
    // Phoenix Flight bursts on landing.
    expect(EVOLUTION_SKILLS["ember-phoenix"].movement.description).toContain(
      "burning burst",
    );
    // Obelisk Drop stuns on landing.
    expect(EVOLUTION_SKILLS["verdant-bastion"].movement.description).toContain(
      "stunning",
    );
    // Bramble Heart poisons and its Seeds stun.
    expect(EVOLUTION_SKILLS["verdant-elder"].ability.description).toContain(
      "poison",
    );
    expect(EVOLUTION_SKILLS["verdant-elder"].ability.combo).toContain("stun");
    // Core ability catalog checks.
    expect(ABILITY_CATALOG["shatter-throw"].description).not.toContain(
      "piercing",
    );
    expect(ABILITY_CATALOG["storm-zap"].description).toContain("stunning");
    expect(ABILITY_CATALOG["frost-veil"].description).toContain("persistent");
  });

  test("every evolution skill with a lasting zone or barrier states its duration", () => {
    const formatSec = (seconds: number) =>
      `${Number.isInteger(seconds) ? seconds : seconds.toFixed(1)}s`;
    const missing: string[] = [];

    for (const [key, pair] of Object.entries(EVOLUTION_SKILLS)) {
      for (const skill of [pair.ability, pair.movement]) {
        for (const step of skill.steps) {
          if (step.strike.kind !== "zone" && step.strike.kind !== "ward") {
            continue;
          }
          const label = formatSec(step.strike.seconds);
          const text = step.at === "echoes" ? skill.combo : skill.description;
          if (!text.includes(label)) {
            missing.push(`${key} (${skill.name}): missing "${label}"`);
          }
        }
      }
    }

    expect(missing).toEqual([]);
  });
});

describe("earth seed-sprout empowerment and chain-sprouting", () => {
  const verdantKeys = skillKeys.filter((key) => key.startsWith("verdant-"));

  /** Steps the loop once and returns both updated state and emitted events. */
  function stepOnce(game: GameplayState) {
    return stepGameplayLoop(
      game,
      HOME,
      false,
      1 / 60,
      undefined,
      () => 0.99,
      undefined,
      collision,
    );
  }

  /** Total damage dealt to dummy 0 after casting and advancing for `seconds`. */
  function castAndMeasure(
    key: EvolutionSkillKey,
    seeds: readonly GridPoint[],
    seconds: number,
  ): number {
    let { game } = stage(key, 30);
    for (const seed of seeds) {
      game = plantEcho(game, "verdant", seed);
    }
    const cast = castEquippedAbility(game, 1, HOME, { x: 1, y: 0 }, 999);
    const after = advance(cast.gameplay, seconds, { hold: true });
    return DUMMY_HEALTH - (after.enemies[0]?.health ?? 0);
  }

  test("Bramble Surge sprouts every live Seed into its own bramble patch without doubling main patch damage", () => {
    const { game: baseGame } = stage("verdant-1", 30);
    const plainCast = castEquippedAbility(
      baseGame,
      1,
      HOME,
      { x: 1, y: 0 },
      999,
    );
    const plainStep = stepOnce(plainCast.gameplay);
    const plainPatch = plainStep.gameplay.groundHazards[0];
    expect(plainPatch).toBeDefined();

    const seedPos: GridPoint = { x: HOME.x + 1, y: HOME.y };
    const seededGame = plantEcho(baseGame, "verdant", seedPos);
    const sproutCast = castEquippedAbility(
      seededGame,
      1,
      HOME,
      { x: 1, y: 0 },
      999,
    );
    const sproutStep = stepOnce(sproutCast.gameplay);
    expect(sproutStep.gameplay.evolutionRuntime?.echoes).toHaveLength(0);
    expect(sproutStep.gameplay.groundHazards).toHaveLength(2);

    const mainPatch = sproutStep.gameplay.groundHazards.find(
      (hazard) => hazard.position.x === HOME.x,
    );
    const seedPatch = sproutStep.gameplay.groundHazards.find(
      (hazard) => hazard.position.x === seedPos.x,
    );
    expect(mainPatch?.damagePerTick).toBe(plainPatch?.damagePerTick);
    expect(mainPatch?.statusEffect?.magnitude).toBe(
      plainPatch?.statusEffect?.magnitude,
    );
    expect(seedPatch?.kind).toBe("poison");
    expect(seedPatch?.visualParticleSlot).toBe("evo-roots");
    expect(seedPatch?.damagePerTick).toBeGreaterThan(0);
    expect(sproutStep.events).toContain("evo-seed-bloom");
    expect(sproutStep.events).toContain("evo-bramble");
  });

  test("Bramble Surge sprouts both near and far live Seeds into continuous-damage patches", () => {
    const { game: baseGame } = stage("verdant-1", 30);
    const plainCast = castEquippedAbility(
      baseGame,
      1,
      HOME,
      { x: 1, y: 0 },
      999,
    );
    const plainPatch = stepOnce(plainCast.gameplay).gameplay.groundHazards[0];

    const nearSeed: GridPoint = { x: HOME.x + 1, y: HOME.y };
    const farSeed: GridPoint = { x: HOME.x + 8, y: HOME.y };
    const seeded = plantEcho(
      plantEcho(baseGame, "verdant", nearSeed),
      "verdant",
      farSeed,
    );
    const sproutCast = castEquippedAbility(
      seeded,
      1,
      HOME,
      { x: 1, y: 0 },
      999,
    );
    const sproutStep = stepOnce(sproutCast.gameplay);

    expect(sproutStep.gameplay.evolutionRuntime?.echoes).toHaveLength(0);
    expect(sproutStep.gameplay.groundHazards).toHaveLength(3);
    const mainPatch = sproutStep.gameplay.groundHazards.find(
      (hazard) => hazard.position.x === HOME.x,
    );
    const nearPatch = sproutStep.gameplay.groundHazards.find(
      (hazard) => hazard.position.x === nearSeed.x,
    );
    const farPatch = sproutStep.gameplay.groundHazards.find(
      (hazard) => hazard.position.x === farSeed.x,
    );
    expect(mainPatch?.damagePerTick).toBe(plainPatch?.damagePerTick);
    for (const patch of [nearPatch, farPatch]) {
      expect(patch?.kind).toBe("poison");
      expect(patch?.durationSeconds).toBeGreaterThanOrEqual(3);
      expect(patch?.damagePerTick).toBeGreaterThan(0);
      expect(patch?.statusEffect?.kind).toBe("poison");
      expect(patch?.visualParticleSlot).toBe("evo-roots");
    }
  });

  test("Bramble Surge sprouts even a single far Seed into a bramble patch", () => {
    const { game: baseGame } = stage("verdant-1", 30);
    const plainCast = castEquippedAbility(
      baseGame,
      1,
      HOME,
      { x: 1, y: 0 },
      999,
    );
    const plainPatch = stepOnce(plainCast.gameplay).gameplay.groundHazards[0];

    const farSeed: GridPoint = { x: HOME.x + 8, y: HOME.y };
    const farOnly = plantEcho(baseGame, "verdant", farSeed);
    const cast = castEquippedAbility(farOnly, 1, HOME, { x: 1, y: 0 }, 999);
    const step = stepOnce(cast.gameplay);

    expect(step.gameplay.evolutionRuntime?.echoes).toHaveLength(0);
    expect(step.gameplay.groundHazards).toHaveLength(2);
    const mainPatch = step.gameplay.groundHazards.find(
      (hazard) => hazard.position.x === HOME.x,
    );
    const farPatch = step.gameplay.groundHazards.find(
      (hazard) => hazard.position.x === farSeed.x,
    );
    expect(mainPatch?.damagePerTick).toBe(plainPatch?.damagePerTick);
    expect(farPatch?.kind).toBe("poison");
    expect(farPatch?.visualParticleSlot).toBe("evo-roots");
  });

  test("sprout bonus is capped once per cast even when multiple Seeds sit inside radius", () => {
    const { game: baseGame } = stage("verdant-mycelium", 30);
    const plainCast = castEquippedAbility(
      baseGame,
      1,
      HOME,
      { x: 1, y: 0 },
      999,
    );
    const plainPatch = stepOnce(plainCast.gameplay).gameplay.groundHazards[0];

    const twoNear = plantEcho(
      plantEcho(baseGame, "verdant", { x: HOME.x + 0.5, y: HOME.y }),
      "verdant",
      { x: HOME.x + 2, y: HOME.y },
    );
    const cast = castEquippedAbility(twoNear, 1, HOME, { x: 1, y: 0 }, 999);
    const step = stepOnce(cast.gameplay);
    const mainPatch = step.gameplay.groundHazards.find(
      (hazard) => hazard.position.x === HOME.x,
    );
    expect(
      Math.abs(
        (mainPatch?.damagePerTick ?? 0) - (plainPatch?.damagePerTick ?? 0) * 2,
      ),
    ).toBeLessThanOrEqual(1);
    expect(step.gameplay.evolutionRuntime?.echoes).toHaveLength(0);
  });

  test("branching verdant abilities configure sprout empowerment, document it, and empower seeded casts", () => {
    const empoweredVerdantKeys = verdantKeys.filter(
      (key) => key !== "verdant-1",
    );
    expect(empoweredVerdantKeys).toHaveLength(12);
    for (const key of empoweredVerdantKeys) {
      const pair = pairOf(key);
      const { sprout } = pair.ability;
      expect(sprout).toBeDefined();
      expect(sprout?.cue).toBe("evo-seed-bloom");
      expect(sprout?.radius ?? 0).toBeGreaterThanOrEqual(3.5);
      expect(sprout?.damageMultiplier ?? 0).toBeGreaterThanOrEqual(1.6);
      expect(pair.ability.combo.toLowerCase()).toContain("sprout");
      expect(pair.ability.combo.toLowerCase()).toContain("seed");
      expect(
        resolveEvolutionAbilityDescription(`evo-class-${key}`, "fallback"),
      ).toContain(pair.ability.combo);

      const plainDamage = castAndMeasure(key, [], 6);
      // Place the Seed right at the ability's sprout anchor (aim/target sit ~1.5-2m ahead).
      const seedPos: GridPoint =
        sprout?.anchor === "cast"
          ? { x: HOME.x, y: HOME.y }
          : { x: HOME.x + 2, y: HOME.y };
      const sproutedDamage = castAndMeasure(key, [seedPos], 6);
      expect({ empowered: sproutedDamage > plainDamage * 1.3, key }).toEqual({
        empowered: true,
        key,
      });
    }
  });

  test("branching Earth evolutions upgrade continuous echo patches and seed spreading", () => {
    // Spore Contagion and Worldtree echo steps are continuous poisoning zones.
    for (const key of [
      "verdant-1",
      "verdant-bloom",
      "verdant-mycelium",
      "verdant-worldtree",
    ] as const) {
      const echoStep = pairOf(key).ability.steps.find(
        (step) => step.at === "echoes",
      );
      expect(echoStep?.cue).toBe("evo-seed-bloom");
      expect(echoStep?.strike.kind).toBe("zone");
      if (echoStep?.strike.kind === "zone") {
        expect(echoStep.strike.status?.kind).toBe("poison");
      }
    }
    // Briar Ambush seeds both ends and Beast Shift drops 3 Seeds along the sprint.
    expect(
      pairOf("verdant-briar").movement.steps.filter(
        (step) => step.strike.kind === "plant",
      ),
    ).toHaveLength(2);
    expect(
      pairOf("verdant-myth").movement.steps.filter(
        (step) => step.strike.kind === "plant",
      ),
    ).toHaveLength(3);
  });

  test("Briar Guillotine and Briar Ambush use dedicated briar VFX, 0.85s guillotine drops, and Seed chain guillotines", () => {
    const briar = pairOf("verdant-briar");
    const echoSteps = briar.ability.steps.filter(
      (step) => step.at === "echoes",
    );
    expect(echoSteps.map((step) => step.vfx)).toEqual([
      "evo-briar-snare",
      "evo-guillotine-blade",
    ]);

    const { actor, game } = stage("verdant-briar", 30);
    // Cast Briar Ambush and verify its golden-veined briar trail cue + arrival snare burst
    const ambush = castEquippedMovementAbility(
      game,
      actor,
      { x: 1, y: 0 },
      world,
    );
    expect(ambush.castSucceeded).toBe(true);
    const briarTrail = ambush.gameplay.powerLab?.visualCues.find(
      (cue) => cue.kind === "trail-segment" && cue.label === "Briar Ambush",
    );
    expect(briarTrail?.color).toBe("#15803d");

    // Plant a nearby sprout Seed and a remote Seed, then cast Briar Guillotine
    const seeded = plantEcho(
      plantEcho(game, "verdant", { x: HOME.x + 2, y: HOME.y }),
      "verdant",
      { x: HOME.x + 7, y: HOME.y },
    );
    const cast = castEquippedAbility(seeded, 1, HOME, { x: 1, y: 0 }, 999);
    const sawSlots = new Set<string>();
    let bladeDuration = 0;
    let next = cast.gameplay;
    for (let tick = 0; tick < 60; tick += 1) {
      next = stepGameplayLoop(
        next,
        HOME,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
      for (const fx of next.activeEffects) {
        if (fx.visualParticleSlot) sawSlots.add(fx.visualParticleSlot);
        if (fx.visualParticleSlot === "evo-guillotine-blade") {
          bladeDuration = Math.max(bladeDuration, fx.durationSeconds);
        }
      }
    }
    expect(sawSlots.has("evo-briar-snare")).toBe(true);
    expect(sawSlots.has("evo-guillotine-blade")).toBe(true);
    expect(bladeDuration).toBe(0.85);
    // Briar Guillotine always plants a fresh Seed at the guillotine impact point
    expect(next.evolutionRuntime?.echoes.length).toBeGreaterThanOrEqual(1);
  });

  test("Briar Guillotine refreshes Space movement cooldown when a nearby enemy dies, but ignores far deaths", () => {
    const { game } = stage("verdant-briar", 30, 2);
    const moveId = game.equippedMovementAbility?.id ?? "";
    expect(moveId).toBe("evo-move-verdant-briar");

    const nearby = game.enemies[0];
    const far = game.enemies[1];
    if (!nearby || !far) throw new Error("Missing test dummies");

    // Kill a far enemy (> BRIAR_GUILLOTINE_NEARBY_KILL_RADIUS) via poison tick -> should NOT refresh
    const farKillSetup: GameplayState = {
      ...game,
      abilityCooldowns: { ...game.abilityCooldowns, [moveId]: 2.2 },
      enemies: [
        {
          ...far,
          health: 1,
          poisonDamagePerSecond: 50,
          poisonRemainingSeconds: 2,
          poisonStacks: 1,
          poisonTickAccumulator: 0.99,
          position: {
            x: HOME.x + BRIAR_GUILLOTINE_NEARBY_KILL_RADIUS + 4,
            y: HOME.y,
          },
        },
      ],
    };
    const afterFar = stepGameplayLoop(
      farKillSetup,
      HOME,
      false,
      0.05,
      undefined,
      () => 0.99,
      undefined,
      collision,
    ).gameplay;
    expect(afterFar.enemies).toHaveLength(0);
    expect(afterFar.abilityCooldowns[moveId]).toBeGreaterThan(2);

    // Kill a nearby enemy (<= BRIAR_GUILLOTINE_NEARBY_KILL_RADIUS) -> refreshes Space cooldown to 0
    const nearKillSetup: GameplayState = {
      ...game,
      abilityCooldowns: { ...game.abilityCooldowns, [moveId]: 2.2 },
      enemies: [
        {
          ...nearby,
          health: 1,
          poisonDamagePerSecond: 50,
          poisonRemainingSeconds: 2,
          poisonStacks: 1,
          poisonTickAccumulator: 0.99,
          position: { x: HOME.x + 3, y: HOME.y },
        },
      ],
    };
    const afterNear = stepGameplayLoop(
      nearKillSetup,
      HOME,
      false,
      0.05,
      undefined,
      () => 0.99,
      undefined,
      collision,
    ).gameplay;
    expect(afterNear.enemies).toHaveLength(0);
    expect(afterNear.abilityCooldowns[moveId]).toBe(0);
  });

  test("Stone Colossus Bedrock Quake and Quake Burrow use ground-shatter crater and outward shockwave wave VFX", () => {
    const cairn = pairOf("verdant-cairn");
    expect(cairn.ability.sprout?.vfx).toBe("evo-quake-crater");
    expect(cairn.ability.steps.map((step) => step.vfx)).toEqual([
      "evo-quake-crater",
      "evo-quake-wave",
      "evo-quake-crater",
    ]);

    const { actor, game } = stage("verdant-cairn", 20);
    const seeded = plantEcho(game, "verdant", { x: HOME.x + 2, y: HOME.y });
    const cast = castEquippedAbility(seeded, 1, HOME, { x: 1, y: 0 }, 999);
    const sawSlots = new Set<string>();
    let craterDuration = 0;
    let waveDuration = 0;
    let maxShakeSeconds = 0;
    let next = cast.gameplay;

    for (let tick = 0; tick < 60; tick += 1) {
      next = stepGameplayLoop(
        next,
        HOME,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
      maxShakeSeconds = Math.max(maxShakeSeconds, next.screenShakeSeconds);
      for (const fx of next.activeEffects) {
        if (fx.visualParticleSlot) sawSlots.add(fx.visualParticleSlot);
        if (fx.visualParticleSlot === "evo-quake-crater") {
          craterDuration = Math.max(craterDuration, fx.durationSeconds);
        }
        if (fx.visualParticleSlot === "evo-quake-wave") {
          waveDuration = Math.max(waveDuration, fx.durationSeconds);
        }
      }
    }

    expect(sawSlots.has("evo-quake-crater")).toBe(true);
    expect(sawSlots.has("evo-quake-wave")).toBe(true);
    expect(craterDuration).toBe(1.05);
    expect(waveDuration).toBe(0.5);
    expect(maxShakeSeconds).toBeGreaterThanOrEqual(0.2);

    // Quake Burrow tags activeBurrow with the quake theme and erupts with evo-quake-crater
    const burrowCast = castEquippedMovementAbility(
      game,
      actor,
      { x: 1, y: 0 },
      world,
    );
    expect(burrowCast.castSucceeded).toBe(true);
    expect(burrowCast.gameplay.powerLab?.activeBurrow?.visualTheme).toBe(
      "quake",
    );
    let burrowNext = burrowCast.gameplay;
    let sawQuakeEruptEffect = false;
    let sawQuakeEruptCue = false;
    for (let tick = 0; tick < 45; tick += 1) {
      burrowNext = stepGameplayLoop(
        burrowNext,
        burrowNext.powerLab?.activeBurrow?.position ?? HOME,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
      if (
        burrowNext.activeEffects.some(
          (fx) =>
            fx.visualParticleSlot === "evo-quake-crater" &&
            fx.durationSeconds === 1.05,
        )
      ) {
        sawQuakeEruptEffect = true;
      }
      if (
        burrowNext.powerLab?.visualCues.some(
          (cue) => cue.label === "Quake Erupt!" && cue.color === "#f59e0b",
        )
      ) {
        sawQuakeEruptCue = true;
      }
    }
    expect(sawQuakeEruptEffect).toBe(true);
    expect(sawQuakeEruptCue).toBe(true);
  });

  test("Tectonic Monarch Monolith Crash charges further while held, launches sky-high, and crashes with crater ripple VFX + Seed + screen shake", () => {
    const preloaded = preloadEvolutionSkillArt(["evo-move-verdant-titan"]);
    expect(preloaded).toContain("evo-quake-crater");
    expect(preloaded).toContain("evo-quake-wave");

    const { actor, game } = stage("verdant-titan", 30);
    // Give plenty of open floor to the right of HOME for testing full distance scaling.
    const cast = castEquippedMovementAbility(
      game,
      actor,
      { x: 1, y: 0 },
      world,
    );
    expect(cast.castSucceeded).toBe(true);
    const moveId = "evo-move-verdant-titan";
    expect(cast.gameplay.powerLab?.activeLeap?.charging).toBe(true);
    expect(cast.gameplay.powerLab?.activeLeap?.visualTheme).toBe("monolith");
    // Cooldown stays deferred while charging.
    expect(cast.gameplay.abilityCooldowns[moveId] ?? 0).toBe(0);

    // Measure distance immediately after a quick tap vs holding Space for 1.3s.
    const quickDist = Math.hypot(
      (cast.gameplay.powerLab?.activeLeap?.to.x ?? HOME.x) - HOME.x,
      (cast.gameplay.powerLab?.activeLeap?.to.y ?? HOME.y) - HOME.y,
    );

    let charging = cast.gameplay;
    for (let tick = 0; tick < 80; tick += 1) {
      charging = stepGameplayLoop(
        charging,
        HOME,
        false,
        1 / 60,
        collision.resolveCollision,
        () => 0.99,
        undefined,
        collision,
        undefined,
        { x: 1, y: 0 },
      ).gameplay;
    }

    const chargedLeap = charging.powerLab?.activeLeap;
    expect(chargedLeap?.charging).toBe(true);
    expect(chargedLeap?.chargeRatio).toBe(1);
    const chargedDist = chargedLeap?.currentDistance ?? 0;
    expect(chargedDist).toBeGreaterThan(quickDist * 2.5);
    expect(chargedLeap?.peakHeight ?? 0).toBeGreaterThan(10);
    expect(charging.abilityCooldowns[moveId] ?? 0).toBe(0);

    // Release Space to launch high into the sky above the screen.
    let flying: GameplayState = {
      ...charging,
      powerLab: releaseActiveLeap(charging.powerLab),
    };
    let maxHeight = 0;
    let sawMonolithEffect = false;
    let sawLaunchSound = false;
    let sawCrashSound = false;
    let maxShakeIntensity = 0;
    let landedPos: GridPoint | null = null;
    for (let tick = 0; tick < 90; tick += 1) {
      const step = stepGameplayLoop(
        flying,
        flying.powerLab?.activeLeap?.from ?? HOME,
        false,
        1 / 60,
        collision.resolveCollision,
        () => 0.99,
        undefined,
        collision,
      );
      flying = step.gameplay;
      const leap = flying.powerLab?.activeLeap;
      if (leap?.active && !leap.charging) {
        maxHeight = Math.max(maxHeight, leap.height);
      }
      if (step.events.includes("evo-monolith-launch")) sawLaunchSound = true;
      if (step.events.includes("evo-monolith-crash")) sawCrashSound = true;
      maxShakeIntensity = Math.max(
        maxShakeIntensity,
        flying.screenShakeIntensity,
      );
      const crashFx = flying.activeEffects.find(
        (fx) =>
          fx.id.startsWith("monolith-crash-") &&
          fx.visualParticleSlot === "evo-quake-crater",
      );
      if (crashFx) {
        sawMonolithEffect = true;
        landedPos = crashFx.origin;
      }
      if (!flying.powerLab?.activeLeap?.active && sawMonolithEffect) break;
    }

    // Zenith soars above peakHeight (hangtime boost) and cleanly triggers impact on touchdown.
    expect(maxHeight).toBeGreaterThan(11);
    expect(sawMonolithEffect).toBe(true);
    expect(sawLaunchSound).toBe(true);
    expect(sawCrashSound).toBe(true);
    expect(maxShakeIntensity).toBeGreaterThanOrEqual(15);
    expect(flying.abilityCooldowns[moveId] ?? 0).toBeGreaterThan(2);
    expect(flying.evolutionRuntime?.echoes).toHaveLength(1);
    if (landedPos) {
      expect(flying.evolutionRuntime?.echoes[0]?.position).toEqual(landedPos);
    }
  });

  test("Tectonic Monarch Tectonic Rupture paints three cone fault lines immediately and then explodes outward across all three lines", () => {
    const preloaded = preloadEvolutionSkillArt(["evo-class-verdant-titan"]);
    expect(preloaded).toContain("evo-tectonic-line");
    expect(preloaded).toContain("evo-tectonic-burst");

    const { game } = stage("verdant-titan", 30, 3);
    const enemyTemplate = game.enemies[0];
    if (!enemyTemplate) throw new Error("Missing dummy");
    // Place one enemy on each of the 3 diverging cone lanes (~-30 deg, 0 deg, +30 deg).
    const spread = 1.04;
    const laneAngles = [-spread / 2, 0, spread / 2];
    const staged: GameplayState = {
      ...plantEcho(game, "verdant", { x: HOME.x + 2, y: HOME.y }),
      enemies: laneAngles.map((ang, idx) => ({
        ...enemyTemplate,
        health: DUMMY_HEALTH,
        id: `lane-${idx}`,
        maxHealth: DUMMY_HEALTH,
        position: {
          x: HOME.x + Math.cos(ang) * 4.0,
          y: HOME.y + Math.sin(ang) * 4.0,
        },
        stunRemainingSeconds: 0,
      })),
    };

    const cast = castEquippedAbility(staged, 1, HOME, { x: 1, y: 0 }, 999);
    // Tick 1: all 3 fault lines paint immediately with zero premature explosion damage.
    let next = stepGameplayLoop(
      cast.gameplay,
      HOME,
      false,
      1 / 60,
      undefined,
      () => 0.99,
      undefined,
      collision,
    ).gameplay;
    const lines = next.activeEffects.filter(
      (fx) => fx.visualParticleSlot === "evo-tectonic-line",
    );
    expect(lines).toHaveLength(3);
    const angles = lines.map((l) => l.angle).sort((a, b) => a - b);
    expect(angles[0]).toBeCloseTo(-spread / 2, 2);
    expect(angles[1]).toBeCloseTo(0, 2);
    expect(angles[2]).toBeCloseTo(spread / 2, 2);
    expect(next.enemies.every((e) => e.health === DUMMY_HEALTH)).toBe(true);

    // Advance through the rolling explosion cascade across all 3 lines.
    const burstIds = new Set<string>();
    let maxShake = 0;
    for (let tick = 0; tick < 70; tick += 1) {
      next = stepGameplayLoop(
        next,
        HOME,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
      maxShake = Math.max(maxShake, next.screenShakeSeconds);
      for (const fx of next.activeEffects) {
        if (fx.visualParticleSlot === "evo-tectonic-burst") {
          burstIds.add(fx.id);
        }
      }
    }

    // 3 branches × 4 staggered segments = 12 bursts (plus sprouted seed burst).
    expect(burstIds.size).toBeGreaterThanOrEqual(12);
    expect(maxShake).toBeGreaterThanOrEqual(0.2);
    // Every enemy on all 3 cone lanes took damage from the rolling explosions.
    for (const enemy of next.enemies) {
      expect(enemy.health).toBeLessThan(DUMMY_HEALTH);
    }
    expect(next.evolutionRuntime?.echoes).toHaveLength(0);
  });

  test("Geo Behemoth Crag Cataclysm pops huge knockback boulders out of the ground, and Crag Roll swells on hold then rolls and explodes", () => {
    const obsidian = pairOf("verdant-obsidian");
    const preloaded = preloadEvolutionSkillArt([
      "evo-class-verdant-obsidian",
      "evo-move-verdant-obsidian",
    ]);
    expect(preloaded).toContain("evo-crag-boulder");
    expect(preloaded).toContain("evo-crag-burst");
    expect(preloaded).toContain("evo-crag-roll-shell");
    expect(preloaded).toContain("evo-quake-crater");
    expect(obsidian.ability.name).toBe("Crag Cataclysm");
    expect(obsidian.movement.name).toBe("Crag Roll");
    expect(obsidian.movement.description).toContain("5–22");
    expect(obsidian.movement.description).toContain("2.8–4.8");

    // 1. Crag Cataclysm spawns 8 huge boulders that emerge out of the ground in a ring before smashing outward
    const { game: castGame } = stage("verdant-obsidian", 30);
    let afterCast = castEquippedAbility(
      castGame,
      1,
      HOME,
      { x: 1, y: 0 },
      999,
      undefined,
      () => 0.99,
    ).gameplay;
    for (let tick = 0; tick < 10; tick += 1) {
      afterCast = stepGameplayLoop(
        afterCast,
        HOME,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
    }
    const boulders = afterCast.playerProjectiles.filter(
      (shot) => shot.visualSlot === "evo-crag-boulder",
    );
    expect(boulders).toHaveLength(8);
    expect(boulders[0]?.radius ?? 0).toBeGreaterThanOrEqual(1.5);
    expect(boulders[0]?.boomerang).toBeNull();
    expect(boulders[0]?.eruptDurationSeconds ?? 0).toBeGreaterThan(0);
    expect(boulders[0]?.knockbackMultiplier ?? 0).toBeGreaterThanOrEqual(10);
    const emergePos = { ...(boulders[0]?.position ?? HOME) };
    expect(
      Math.hypot(emergePos.x - HOME.x, emergePos.y - HOME.y),
    ).toBeGreaterThan(1.0);

    // During emergence, boulder holds position before launching outward
    const midErupt = stepGameplayLoop(
      afterCast,
      HOME,
      false,
      0.08,
      undefined,
      () => 0.99,
      undefined,
      collision,
    ).gameplay;
    const stillEmerging = midErupt.playerProjectiles.find(
      (shot) => shot.id === boulders[0]?.id,
    );
    expect(stillEmerging?.position.x).toBeCloseTo(emergePos.x, 3);
    expect(stillEmerging?.position.y).toBeCloseTo(emergePos.y, 3);

    // After emergence completes, ALL 8 boulders shoot cleanly outward without sibling collision on launch
    let launched = midErupt;
    for (let tick = 0; tick < 30; tick += 1) {
      launched = stepGameplayLoop(
        launched,
        HOME,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
    }
    const flyingBoulders = launched.playerProjectiles.filter(
      (shot) => shot.visualSlot === "evo-crag-boulder",
    );
    expect(flyingBoulders).toHaveLength(8);
    for (const b of flyingBoulders) {
      expect(
        Math.hypot(b.position.x - HOME.x, b.position.y - HOME.y),
      ).toBeGreaterThan(4.5);
    }

    // 2. Crag Roll swells while holding Space, rolls forward on release, then explodes + plants a Seed
    const stagedMove = stage("verdant-obsidian", 30);
    let rollGame = castEquippedMovementAbility(
      stagedMove.game,
      stagedMove.actor,
      { x: 1, y: 0 },
      world,
    ).gameplay;
    let pos = { ...HOME };
    for (let tick = 0; tick < 45; tick += 1) {
      const stepped = stepGameplayLoop(
        rollGame,
        pos,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      );
      rollGame = stepped.gameplay;
      if (stepped.playerPositionOverride) pos = stepped.playerPositionOverride;
    }
    const chargingFx = rollGame.powerLab?.activeMovementEffects?.find(
      (fx) => fx.kind === "ramming-roll",
    );
    expect(chargingFx?.kind).toBe("ramming-roll");
    if (chargingFx?.kind === "ramming-roll") {
      expect(chargingFx.phase).toBe("charging");
      expect(chargingFx.chargeRatio ?? 0).toBeGreaterThan(0.45);
    }
    // Player stays planted while swelling
    expect(Math.hypot(pos.x - HOME.x, pos.y - HOME.y)).toBeLessThan(0.05);

    // Cursor aim updates immediately while holding Space (even flicking 90° to +Y)
    const aimedStep = stepGameplayLoop(
      rollGame,
      pos,
      false,
      1 / 60,
      undefined,
      () => 0.99,
      undefined,
      collision,
      undefined,
      { x: 0, y: 1 },
    );
    rollGame = aimedStep.gameplay;
    const reaimedFx = rollGame.powerLab?.activeMovementEffects?.find(
      (fx) => fx.kind === "ramming-roll",
    );
    if (reaimedFx?.kind === "ramming-roll") {
      expect(reaimedFx.aimDir?.x).toBeCloseTo(0, 3);
      expect(reaimedFx.aimDir?.y).toBeCloseTo(1, 3);
    }

    // Flick cursor back to +X before releasing
    rollGame = stepGameplayLoop(
      rollGame,
      pos,
      false,
      1 / 60,
      undefined,
      () => 0.99,
      undefined,
      collision,
      undefined,
      { x: 1, y: 0 },
    ).gameplay;

    // Release Space -> rolls forward -> explodes with evo-crag-burst, evo-quake cue & Seed
    rollGame = {
      ...rollGame,
      powerLab: releaseActiveRammingRoll(rollGame.powerLab),
    };
    let sawBurst = false;
    let sawCrater = false;
    let sawQuake = false;
    let maxShake = 0;
    for (let tick = 0; tick < 65; tick += 1) {
      const stepped = stepGameplayLoop(
        rollGame,
        pos,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      );
      rollGame = stepped.gameplay;
      if (stepped.playerPositionOverride) pos = stepped.playerPositionOverride;
      if (stepped.events.includes("evo-crag-detonate")) sawQuake = true;
      maxShake = Math.max(maxShake, rollGame.screenShakeSeconds);
      for (const fx of rollGame.activeEffects) {
        if (fx.visualParticleSlot === "evo-crag-burst") sawBurst = true;
        if (fx.visualParticleSlot === "evo-quake-crater") sawCrater = true;
      }
    }
    expect(pos.x - HOME.x).toBeGreaterThan(8);
    expect(sawBurst).toBe(true);
    expect(sawCrater).toBe(true);
    expect(sawQuake).toBe(true);
    expect(maxShake).toBeGreaterThan(0.25);
    expect(
      rollGame.powerLab?.activeMovementEffects?.some(
        (fx) => fx.kind === "ramming-roll",
      ),
    ).toBe(false);
    expect(rollGame.evolutionRuntime?.echoes.length ?? 0).toBeGreaterThan(0);

    // 3. Quick tap rolls significantly shorter than a held charge
    const tapStage = stage("verdant-obsidian", 30);
    let tapGame = castEquippedMovementAbility(
      tapStage.game,
      tapStage.actor,
      { x: 1, y: 0 },
      world,
    ).gameplay;
    tapGame = {
      ...tapGame,
      powerLab: releaseActiveRammingRoll(tapGame.powerLab),
    };
    let tapPos = { ...HOME };
    for (let tick = 0; tick < 60; tick += 1) {
      const stepped = stepGameplayLoop(
        tapGame,
        tapPos,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      );
      tapGame = stepped.gameplay;
      if (stepped.playerPositionOverride)
        tapPos = stepped.playerPositionOverride;
    }
    expect(pos.x - HOME.x).toBeGreaterThan((tapPos.x - HOME.x) * 1.6);

    // 4. Hitting a wall immediately explodes and knocks back / stuns nearby foes
    const wallStage = stage("verdant-obsidian", 30);
    let wallGame: GameplayState = {
      ...wallStage.game,
      enemies: wallStage.game.enemies.slice(0, 1).map((enemy) => ({
        ...enemy,
        position: { x: HOME.x + 1.5, y: HOME.y },
      })),
    };
    wallGame = castEquippedMovementAbility(
      wallGame,
      wallStage.actor,
      { x: 1, y: 0 },
      world,
    ).gameplay;
    wallGame = {
      ...wallGame,
      powerLab: releaseActiveRammingRoll(wallGame.powerLab),
    };
    const wallResolve = (p: { x: number; y: number }) => ({
      x: Math.min(HOME.x + 2.0, p.x),
      y: p.y,
    });
    let wallPos = { ...HOME };
    let wallExploded = false;
    for (let tick = 0; tick < 20; tick += 1) {
      const stepped = stepGameplayLoop(
        wallGame,
        wallPos,
        false,
        1 / 60,
        wallResolve,
        () => 0.99,
        undefined,
        collision,
      );
      wallGame = stepped.gameplay;
      if (stepped.playerPositionOverride)
        wallPos = stepped.playerPositionOverride;
      if (
        wallGame.activeEffects.some(
          (fx) => fx.visualParticleSlot === "evo-crag-burst",
        )
      ) {
        wallExploded = true;
        break;
      }
    }
    expect(wallExploded).toBe(true);
    expect(wallPos.x - HOME.x).toBeLessThanOrEqual(2.05);
    expect(wallGame.enemies[0]?.health ?? DUMMY_HEALTH).toBeLessThan(
      DUMMY_HEALTH,
    );
    expect(wallGame.enemies[0]?.position.x ?? HOME.x + 1.5).toBeGreaterThan(
      HOME.x + 1.5,
    );
  });

  test("Geo Behemoth Crag Cataclysm sprouts all Seeds into stationary damaging boulders that chain-launch like billiard balls", () => {
    const { game: baseGame } = stage("verdant-obsidian", 30);
    // Place 2 Seeds lined up directly east of HOME, with an enemy next to Seed 1.
    let game: GameplayState = {
      ...baseGame,
      enemies: baseGame.enemies.slice(0, 1).map((enemy) => ({
        ...enemy,
        position: { x: HOME.x + 4.8, y: HOME.y + 0.2 },
      })),
      evolutionRuntime: {
        beats: [],
        echoes: [
          {
            affinity: "verdant",
            id: "seed-a",
            position: { x: HOME.x + 4.6, y: HOME.y },
            remainingSeconds: 8,
          },
          {
            affinity: "verdant",
            id: "seed-b",
            position: { x: HOME.x + 7.2, y: HOME.y },
            remainingSeconds: 8,
          },
        ],
        nextEchoId: 3,
      },
    };

    game = castEquippedAbility(
      game,
      1,
      HOME,
      { x: 1, y: 0 },
      999,
      undefined,
      () => 0.99,
    ).gameplay;

    // Step 1 frame so delay-0 echo beats fire
    game = stepGameplayLoop(
      game,
      HOME,
      false,
      1 / 60,
      undefined,
      () => 0.99,
      undefined,
      collision,
    ).gameplay;
    const spawnedParked = game.playerProjectiles.filter(
      (shot) =>
        shot.visualSlot === "evo-crag-boulder" && shot.isStationaryBoulder,
    );
    expect(spawnedParked).toHaveLength(2);
    expect(game.enemies[0]?.health ?? DUMMY_HEALTH).toBeLessThan(DUMMY_HEALTH);
    const seedBoulderIds = spawnedParked.map((shot) => shot.id);

    // Advance until E's eastbound boulder smashes Seed 1's boulder -> billiard chain hits Seed 2!
    let sawClack = false;
    const launchedSeedIds = new Set<string>();
    for (let tick = 0; tick < 80; tick += 1) {
      game = stepGameplayLoop(
        game,
        HOME,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
      if (
        game.activeEffects.some((fx) => fx.id.startsWith("billiard-clack-"))
      ) {
        sawClack = true;
      }
      for (const shot of game.playerProjectiles) {
        if (seedBoulderIds.includes(shot.id) && !shot.isStationaryBoulder) {
          launchedSeedIds.add(shot.id);
        }
      }
    }
    expect(sawClack).toBe(true);
    expect(launchedSeedIds.size).toBe(2);
  });

  test("Geo Behemoth Crag Cataclysm boulders plant as solid barriers after flying out and block movement", () => {
    const { game: baseGame } = stage("verdant-obsidian", 30);
    let game = castEquippedAbility(
      baseGame,
      1,
      HOME,
      { x: 1, y: 0 },
      999,
      undefined,
      () => 0.99,
    ).gameplay;

    // Advance until all 8 erupting boulders smoothly decelerate and rest as barriers (~2.4s)
    for (let tick = 0; tick < 160; tick += 1) {
      game = stepGameplayLoop(
        game,
        HOME,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
    }

    const barriers = game.playerProjectiles.filter(
      (shot) =>
        shot.visualSlot === "evo-crag-boulder" && shot.isStationaryBoulder,
    );
    expect(barriers).toHaveLength(8);

    // Player collision helper pushes a point placed directly inside a barrier cleanly back out
    const target = barriers[0];
    expect(target).toBeDefined();
    if (target) {
      const pushed = resolveBoulderBarrierCollision(
        { x: target.position.x + 0.1, y: target.position.y },
        0.42,
        game.playerProjectiles,
      );
      expect(
        Math.hypot(pushed.x - target.position.x, pushed.y - target.position.y),
      ).toBeGreaterThanOrEqual(target.radius * 0.78 + 0.42 - 0.01);

      // Enemy positioned directly inside a boulder barrier gets pushed out on the next loop tick
      const withBlockedEnemy: GameplayState = {
        ...game,
        enemies: game.enemies.slice(0, 1).map((enemy) => ({
          ...enemy,
          position: { x: target.position.x + 0.1, y: target.position.y },
        })),
      };
      const stepped = stepGameplayLoop(
        withBlockedEnemy,
        HOME,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
      const movedEnemy = stepped.enemies[0];
      expect(movedEnemy).toBeDefined();
      if (movedEnemy) {
        expect(
          Math.hypot(
            movedEnemy.position.x - target.position.x,
            movedEnemy.position.y - target.position.y,
          ),
        ).toBeGreaterThan(target.radius * 0.78);
      }
    }

    // Barriers expire cleanly after their 10s duration with crumbling rubble VFX
    let sawCrumble = false;
    for (let tick = 0; tick < 660; tick += 1) {
      game = stepGameplayLoop(
        game,
        HOME,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
      if (
        game.activeEffects.some((fx) => fx.id.startsWith("boulder-crumble-"))
      ) {
        sawCrumble = true;
      }
    }
    expect(sawCrumble).toBe(true);
    expect(
      game.playerProjectiles.filter(
        (shot) =>
          shot.visualSlot === "evo-crag-boulder" && shot.isStationaryBoulder,
      ),
    ).toHaveLength(0);
  });

  test("Geo Behemoth Crag Roll rams and launches stationary boulders", () => {
    const { actor, game: baseGame } = stage("verdant-obsidian", 30);
    let game: GameplayState = {
      ...baseGame,
      playerProjectiles: [
        {
          affinity: "verdant",
          angle: 0,
          baseSpeed: 13,
          billiardLaunchSpeed: 13,
          boomerang: null,
          boulderFriction: 1.35,
          boulderSpinAngle: 0,
          centerPosition: { x: HOME.x + 2.4, y: HOME.y },
          chain: null,
          chainRemaining: 0,
          chargeRatio: 0,
          color: "#92400e",
          damage: 25,
          distanceTraveled: 0,
          elapsedSeconds: 0.5,
          hitCooldowns: {},
          hitEnemyIds: [],
          homing: null,
          id: "parked-boulder-1",
          isSplitChild: false,
          isStationaryBoulder: true,
          knockbackMultiplier: 11.5,
          maxLifetimeSeconds: 10.5,
          maxRange: 10,
          orbit: null,
          orbitAngle: 0,
          phase: "outbound",
          pierceRemaining: 6,
          position: { x: HOME.x + 2.4, y: HOME.y },
          radius: 1.56,
          recall: null,
          restAsBarrierSeconds: 10,
          speed: 0,
          split: null,
          trail: [],
          velocity: { x: 0, y: 0 },
          visualSlot: "evo-crag-boulder",
        },
      ],
    };

    game = castEquippedMovementAbility(
      game,
      actor,
      { x: 1, y: 0 },
      world,
    ).gameplay;
    game = {
      ...game,
      powerLab: releaseActiveRammingRoll(game.powerLab),
    };
    let pos = { ...HOME };
    let boulderLaunched = false;
    for (let tick = 0; tick < 25; tick += 1) {
      const stepped = stepGameplayLoop(
        game,
        pos,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      );
      game = stepped.gameplay;
      if (stepped.playerPositionOverride) pos = stepped.playerPositionOverride;
      const b = game.playerProjectiles.find((p) => p.id === "parked-boulder-1");
      if (b && !b.isStationaryBoulder && b.speed > 5) {
        boulderLaunched = true;
        break;
      }
    }
    expect(boulderLaunched).toBe(true);
  });

  test("Geo Behemoth momentum boulders bounce off interior walls instead of passing through", () => {
    const { game: baseGame } = stage("verdant-obsidian", 30);
    const wallX = HOME.x + 3.0;
    const walledAdapter = {
      ...collision,
      resolveCollision: (p: { x: number; y: number }) => ({
        x: Math.min(wallX, p.x),
        y: p.y,
      }),
    };
    let game: GameplayState = {
      ...baseGame,
      playerProjectiles: [
        {
          affinity: "verdant",
          angle: 0,
          baseSpeed: 12,
          billiardLaunchSpeed: 13,
          boomerang: null,
          boulderFriction: 1.35,
          boulderSpinAngle: 0,
          centerPosition: { x: HOME.x + 2.4, y: HOME.y },
          chain: null,
          chainRemaining: 0,
          chargeRatio: 0,
          color: "#92400e",
          damage: 25,
          distanceTraveled: 0,
          elapsedSeconds: 0.35,
          hitCooldowns: {},
          hitEnemyIds: [],
          homing: null,
          id: "wall-bounce-boulder",
          isSplitChild: false,
          knockbackMultiplier: 11.5,
          maxLifetimeSeconds: 12,
          maxRange: 12,
          orbit: null,
          orbitAngle: 0,
          phase: "outbound",
          pierceRemaining: 6,
          position: { x: HOME.x + 2.4, y: HOME.y },
          radius: 1.56,
          recall: null,
          restAsBarrierSeconds: 10,
          speed: 12,
          split: null,
          trail: [],
          velocity: { x: 12, y: 0 },
          visualSlot: "evo-crag-boulder",
        },
      ],
    };

    let sawBounce = false;
    let sawClack = false;
    for (let tick = 0; tick < 20; tick += 1) {
      game = stepGameplayLoop(
        game,
        HOME,
        false,
        1 / 60,
        walledAdapter.resolveCollision,
        () => 0.99,
        undefined,
        walledAdapter,
      ).gameplay;
      const b = game.playerProjectiles.find(
        (p) => p.id === "wall-bounce-boulder",
      );
      expect(b?.position.x ?? 0).toBeLessThanOrEqual(wallX + 0.01);
      if (b && b.velocity.x < -2) sawBounce = true;
      if (
        game.activeEffects.some((fx) => fx.id.startsWith("billiard-clack-"))
      ) {
        sawClack = true;
      }
    }
    expect(sawBounce).toBe(true);
    expect(sawClack).toBe(true);
  });

  test("Geo Behemoth boulder barrier push-out never forces enemies past a wall", () => {
    const { game: baseGame } = stage("verdant-obsidian", 30);
    const wallX = HOME.x + 2.0;
    const wallResolve = (p: { x: number; y: number }) => ({
      x: Math.min(wallX, p.x),
      y: p.y,
    });
    const game: GameplayState = {
      ...baseGame,
      enemies: baseGame.enemies.slice(0, 1).map((enemy) => ({
        ...enemy,
        position: { x: wallX - 0.1, y: HOME.y },
      })),
      playerProjectiles: [
        {
          affinity: "verdant",
          angle: 0,
          baseSpeed: 0,
          billiardLaunchSpeed: 13,
          boomerang: null,
          boulderFriction: 1.35,
          boulderSpinAngle: 0,
          centerPosition: { x: wallX - 0.5, y: HOME.y },
          chain: null,
          chainRemaining: 0,
          chargeRatio: 0,
          color: "#92400e",
          damage: 25,
          distanceTraveled: 0,
          elapsedSeconds: 0.5,
          hitCooldowns: {},
          hitEnemyIds: [],
          homing: null,
          id: "wall-edge-boulder",
          isSplitChild: false,
          isStationaryBoulder: true,
          knockbackMultiplier: 11.5,
          maxLifetimeSeconds: 10,
          maxRange: 10,
          orbit: null,
          orbitAngle: 0,
          phase: "outbound",
          pierceRemaining: 6,
          position: { x: wallX - 0.5, y: HOME.y },
          radius: 1.56,
          recall: null,
          restAsBarrierSeconds: 10,
          speed: 0,
          split: null,
          trail: [],
          velocity: { x: 0, y: 0 },
          visualSlot: "evo-crag-boulder",
        },
      ],
    };

    const stepped = stepGameplayLoop(
      game,
      HOME,
      false,
      1 / 60,
      wallResolve,
      () => 0.99,
      undefined,
      { ...collision, resolveCollision: wallResolve },
    ).gameplay;
    expect(stepped.enemies[0]?.position.x ?? 999).toBeLessThanOrEqual(wallX);
  });

  test("Geo Behemoth boulder-crumble and boulder renderers keep canvas save/restore balanced", () => {
    let depth = 0;
    const noop = () => {};
    const mockCtx = {
      arc: noop,
      beginPath: noop,
      clip: noop,
      closePath: noop,
      drawImage: noop,
      ellipse: noop,
      fill: noop,
      fillRect: noop,
      globalAlpha: 1,
      lineCap: "round",
      lineTo: noop,
      lineWidth: 1,
      moveTo: noop,
      rect: noop,
      restore: () => {
        depth -= 1;
      },
      rotate: noop,
      save: () => {
        depth += 1;
      },
      scale: noop,
      setLineDash: noop,
      stroke: noop,
      strokeRect: noop,
      strokeStyle: "",
      translate: noop,
    } as unknown as CanvasRenderingContext2D;

    const camera = {
      deadzoneHeight: 0,
      deadzoneWidth: 0,
      lerpX: 1,
      lerpY: 1,
      pixelsPerUnit: 50,
      roundPixels: false,
      x: HOME.x,
      y: HOME.y,
      zoom: 1,
    };

    drawAttackEffects(
      mockCtx,
      [
        {
          affinity: "verdant",
          angle: 0,
          color: "#57534e",
          durationSeconds: 0.65,
          id: "boulder-crumble-1",
          kind: "nova",
          origin: { ...HOME },
          radius: 1.56,
          remainingSeconds: 0.35,
        },
        {
          affinity: "verdant",
          angle: 0,
          color: "#f59e0b",
          durationSeconds: 0.65,
          id: "crag-roll-burst-1",
          kind: "nova",
          origin: { ...HOME },
          radius: 3.5,
          remainingSeconds: 0.3,
          visualParticleSlot: "evo-crag-burst",
          visualSourceKey: "player-ability",
        },
      ],
      camera,
      1280,
      720,
      HOME,
      "overhead",
    );
    expect(depth).toBe(0);

    drawPlayerProjectiles(
      mockCtx,
      [
        {
          affinity: "verdant",
          angle: 0,
          baseSpeed: 0,
          billiardLaunchSpeed: 13,
          boomerang: null,
          boulderFriction: 1.35,
          boulderSpinAngle: 0,
          centerPosition: { ...HOME },
          chain: null,
          chainRemaining: 0,
          chargeRatio: 0,
          color: "#92400e",
          damage: 25,
          distanceTraveled: 0,
          elapsedSeconds: 9.6,
          hitCooldowns: {},
          hitEnemyIds: [],
          homing: null,
          id: "crumble-proj-1",
          isSplitChild: false,
          isStationaryBoulder: true,
          knockbackMultiplier: 11.5,
          maxLifetimeSeconds: 10,
          maxRange: 10,
          orbit: null,
          orbitAngle: 0,
          phase: "outbound",
          pierceRemaining: 6,
          position: { ...HOME },
          radius: 1.56,
          recall: null,
          restAsBarrierSeconds: 10,
          speed: 0,
          split: null,
          trail: [],
          velocity: { x: 0, y: 0 },
          visualSlot: "evo-crag-boulder",
        },
      ],
      camera,
      1280,
      720,
      1.0,
    );
    expect(depth).toBe(0);
  });

  test("Shade Step blinks forward instead of picking a distant enemy when the nearby one is behind", () => {
    const { game, actor } = stage("frost-shade", 20, 2);
    game.enemies = game.enemies.map((enemy, i) => ({
      ...enemy,
      position: { x: HOME.x + (i === 0 ? -2 : 8), y: 0 },
    }));
    const cast = castEquippedMovementAbility(
      game,
      { ...actor, mode: "auto", target: { x: HOME.x - 3, y: 0 } },
      { x: 1, y: 0 },
      world,
    );
    expect(cast.castSucceeded).toBe(true);
    expect(cast.wanderer.position.x).toBeGreaterThan(HOME.x);
    expect(cast.wanderer.position.x).toBeLessThan(HOME.x + 5.5);
    expect(cast.wanderer.target).toEqual(cast.wanderer.position);
    expect(cast.wanderer.mode).toBe("paused");
  });

  test("only hold-to-charge movement evolutions follow the cursor; default dodge and all others follow Wanderer direction", () => {
    expect(usesMovementDirectionForCast(undefined)).toBe(true);

    const cursorAimedKeys: string[] = [];
    for (const [key, pair] of Object.entries(EVOLUTION_SKILLS)) {
      const abilityId = `evo-move-${key}`;
      const followsWanderer = usesMovementDirectionForCast(abilityId);
      const params: Record<string, number | string> = pair.movement.params;
      const isHoldToCharge = Boolean(params.holdToCharge);
      expect(followsWanderer).toBe(!isHoldToCharge);
      if (!followsWanderer) cursorAimedKeys.push(key);
    }

    expect(cursorAimedKeys.sort()).toEqual([
      "ember-phoenix",
      "verdant-obsidian",
      "verdant-titan",
    ]);
  });

  test("Spore Warden Q turns every Seed into an identical static spore cloud while the main cloud launches big/fast and slows/shrinks", () => {
    const { game: baseGame } = stage("verdant-bloom", 30);
    const plainCast = castEquippedAbility(
      baseGame,
      1,
      HOME,
      { x: 1, y: 0 },
      999,
    );
    const plainFirst = stepGameplayLoop(
      plainCast.gameplay,
      HOME,
      false,
      1 / 60,
      undefined,
      () => 0.99,
      undefined,
      collision,
    ).gameplay;
    const plainMain = plainFirst.groundHazards[0];
    expect(plainMain?.visualParticleSlot).toBe("evo-spores");
    expect(plainMain?.driftDecelerates).toBe(true);
    expect(plainMain?.startRadius).toBeCloseTo(3.6, 5);
    expect(plainMain?.endRadiusRatio).toBeCloseTo(0.28, 5);

    const nearSeed: GridPoint = { x: HOME.x + 1.8, y: HOME.y };
    const farSeed: GridPoint = { x: HOME.x + 7.5, y: HOME.y + 1.5 };
    const seeded = plantEcho(
      plantEcho(baseGame, "verdant", nearSeed),
      "verdant",
      farSeed,
    );
    const cast = castEquippedAbility(seeded, 1, HOME, { x: 1, y: 0 }, 999);
    const first = stepGameplayLoop(
      cast.gameplay,
      HOME,
      false,
      1 / 60,
      undefined,
      () => 0.99,
      undefined,
      collision,
    ).gameplay;

    expect(first.evolutionRuntime?.echoes).toHaveLength(0);
    expect(
      first.activeEffects.some((fx) => fx.id.startsWith("sprout-tree-")),
    ).toBe(false);
    expect(first.groundHazards).toHaveLength(3);

    const seedClouds = first.groundHazards.filter((h) => !h.velocity);
    const mainCloud = first.groundHazards.find((h) => Boolean(h.velocity));
    expect(seedClouds).toHaveLength(2);
    expect(mainCloud).toBeDefined();

    // Both near (empowering) and far Seeds become identical stationary spore clouds.
    for (const cloud of seedClouds) {
      expect(cloud.kind).toBe("poison");
      expect(cloud.visualParticleSlot).toBe("evo-spores");
      expect(cloud.velocity).toBeUndefined();
      expect(cloud.driftDecelerates).toBeUndefined();
      expect(cloud.endRadiusRatio).toBeUndefined();
      expect(cloud.radius).toBeCloseTo(2.2, 5);
      expect(cloud.durationSeconds).toBeCloseTo(2.5, 5);
    }
    expect(seedClouds[0]?.damagePerTick).toBe(seedClouds[1]?.damagePerTick);
    expect(seedClouds.map((c) => c.position)).toEqual([nearSeed, farSeed]);

    // Main Q still receives sprout empowerment (2x damage, +0.6 start radius).
    expect(
      Math.abs(
        (mainCloud?.damagePerTick ?? 0) - (plainMain?.damagePerTick ?? 0) * 2,
      ),
    ).toBeLessThanOrEqual(1);
    expect(mainCloud?.startRadius).toBeCloseTo(4.2, 5);

    // Track the main cloud over 1.2s in two 0.6s halves: it slows down and shrinks.
    let sim = first;
    const x0 = mainCloud?.position.x ?? 0;
    const r0 = mainCloud?.radius ?? 0;
    for (let i = 0; i < 36; i += 1) {
      sim = stepGameplayLoop(
        sim,
        HOME,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
    }
    const midCloud = sim.groundHazards.find((h) => h.id === mainCloud?.id);
    const x1 = midCloud?.position.x ?? 0;
    const r1 = midCloud?.radius ?? 0;
    for (let i = 0; i < 36; i += 1) {
      sim = stepGameplayLoop(
        sim,
        HOME,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
    }
    const lateCloud = sim.groundHazards.find((h) => h.id === mainCloud?.id);
    const x2 = lateCloud?.position.x ?? 0;
    const r2 = lateCloud?.radius ?? 0;

    expect(x1 - x0).toBeGreaterThan(x2 - x1);
    expect(x2 - x1).toBeGreaterThan(0);
    expect(r0).toBeGreaterThan(r1);
    expect(r1).toBeGreaterThan(r2);

    // Seed clouds stay completely fixed in place and at fixed radius.
    for (const original of seedClouds) {
      const still = sim.groundHazards.find((h) => h.id === original.id);
      expect(still?.position).toEqual(original.position);
      expect(still?.radius).toBe(original.radius);
    }
  });

  test("Mycelium Sovereign Fungal Passage spawns branching offshoots that drop Seeds, and Royal Mycelium erupts in a larger court and double canopy ring", () => {
    const preloaded = preloadEvolutionSkillArt([
      "evo-class-verdant-mycelium",
      "evo-move-verdant-mycelium",
    ]);
    expect(preloaded).toContain("evo-mycelium-court");
    expect(preloaded).toContain("evo-mycelium-bloom");
    expect(preloaded).toContain("evo-mycelium-wave");

    const { actor, game } = stage("verdant-mycelium", 30, 0);
    const castMove = castEquippedMovementAbility(
      game,
      actor,
      { x: 1, y: 0 },
      world,
    );
    expect(castMove.castSucceeded).toBe(true);
    expect(castMove.gameplay.powerLab?.activeBurrow?.visualTheme).toBe(
      "mycelium",
    );
    expect(castMove.gameplay.powerLab?.activeBurrow?.offshoots).toHaveLength(3);

    let sim = castMove.gameplay;
    const branchIds = new Set<string>();
    let sawEmergenceCourt = false;
    for (let i = 0; i < 45; i += 1) {
      sim = stepGameplayLoop(
        sim,
        sim.powerLab?.activeBurrow?.position ?? HOME,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
      for (const fx of sim.activeEffects) {
        if (fx.id.startsWith("mycelium-offshoot-")) branchIds.add(fx.id);
        if (fx.id.startsWith("burrow-mycelium-court-")) {
          sawEmergenceCourt = true;
        }
      }
    }

    // 3 branching offshoots fired sideways + 1 arrival Seed = 4 live Seeds
    expect(branchIds.size).toBe(3);
    expect(sawEmergenceCourt).toBe(true);
    const echoes = sim.evolutionRuntime?.echoes ?? [];
    expect(echoes).toHaveLength(4);
    const sides = new Set(
      echoes.slice(0, 3).map((echo) => Math.sign(echo.position.y - HOME.y)),
    );
    expect(sides.has(-1)).toBe(true);
    expect(sides.has(1)).toBe(true);

    // Casting Royal Mycelium consumes all 4 Seeds, empowers the main court (3.4 + 0.65 = 4.05u),
    // chain-sprouts the other 3 Seeds into 2.9u royal courts, and blooms 6 + 10 = 16 mushrooms.
    const castAbility = castEquippedAbility(sim, 1, HOME, { x: 1, y: 0 }, 999);
    expect(castAbility.manaSpent).toBeGreaterThan(0);
    let afterCast = castAbility.gameplay;
    const bloomIds = new Set<string>();
    for (let i = 0; i < 80; i += 1) {
      afterCast = stepGameplayLoop(
        afterCast,
        HOME,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
      for (const fx of afterCast.activeEffects) {
        if (
          fx.visualParticleSlot === "evo-mycelium-bloom" &&
          !fx.id.startsWith("mycelium-offshoot-") &&
          !fx.id.startsWith("burrow-erupt-")
        ) {
          bloomIds.add(fx.id);
        }
      }
    }
    expect(afterCast.evolutionRuntime?.echoes).toHaveLength(0);
    const courts = afterCast.groundHazards.filter(
      (h) => h.visualParticleSlot === "evo-mycelium-court",
    );
    expect(courts).toHaveLength(4);
    expect(Math.max(...courts.map((c) => c.radius))).toBeCloseTo(4.05, 2);
    expect(courts.filter((c) => Math.abs(c.radius - 2.9) < 0.05)).toHaveLength(
      3,
    );
    expect(bloomIds.size).toBeGreaterThanOrEqual(16);
  });

  test("Solstice Keeper Petal Shift zooms and scatters 5 Seeds, and Solstice Petals explodes Seeds into homing sticky poison missiles", () => {
    const preloaded = preloadEvolutionSkillArt([
      "evo-class-verdant-blossom",
      "evo-move-verdant-blossom",
    ]);
    expect(preloaded).toContain("evo-solstice-burst");
    expect(preloaded).toContain("evo-solstice-day-petal");
    expect(preloaded).toContain("evo-solstice-night-petal");

    const { actor, game } = stage("verdant-blossom", 30, 1);
    const castMove = castEquippedMovementAbility(
      game,
      actor,
      { x: 1, y: 0 },
      world,
    );

    // Advance past Petal Shift zoom (0.3s + ring stagger 0.09s) -> 5 Seeds scattered!
    let afterMove = castMove.gameplay;
    const movePos = castMove.wanderer.position;
    for (let i = 0; i < 36; i += 1) {
      const step = stepGameplayLoop(
        afterMove,
        movePos,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      );
      afterMove = step.gameplay;
    }
    expect(afterMove.evolutionRuntime?.echoes.length).toBe(5);

    // Cast Solstice Petals near enemies -> consumes all 5 Seeds, spawns homing sticky Day + Night missiles,
    // latches onto the enemy, then detonates with knockback, poison, and Solstice burst VFX
    const startEnemyPos = { x: movePos.x + 5.2, y: movePos.y };
    const positioned = {
      ...afterMove,
      enemies: afterMove.enemies.map((e) => ({
        ...e,
        burnRemainingSeconds: 0,
        health: DUMMY_HEALTH,
        maxHealth: DUMMY_HEALTH,
        poisonRemainingSeconds: 0,
        position: { ...startEnemyPos },
      })),
    };
    const castE = castEquippedAbility(
      positioned,
      1,
      movePos,
      { x: 1, y: 0 },
      999,
      undefined,
      () => 0.99,
    );
    let afterE = castE.gameplay;
    let sawAttached = false;
    let sawStickyBoomVfx = false;
    let sawPoison = false;
    let maxMissilesSeen = 0;
    let totalHeal = 0;

    for (let i = 0; i < 150; i += 1) {
      const step = stepGameplayLoop(
        afterE,
        movePos,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      );
      afterE = step.gameplay;
      totalHeal += step.playerHealAmount;
      if ((afterE.enemies[0]?.poisonRemainingSeconds ?? 0) > 0) {
        sawPoison = true;
      }
      const missiles = afterE.playerProjectiles.filter(
        (p) =>
          p.visualSlot === "evo-solstice-day-petal" ||
          p.visualSlot === "evo-solstice-night-petal",
      );
      maxMissilesSeen = Math.max(maxMissilesSeen, missiles.length);
      if (missiles.some((m) => m.extendedState?.attachedEnemyId)) {
        sawAttached = true;
      }
      if (
        afterE.activeEffects.some(
          (fx) =>
            fx.id.startsWith("delayed-boom-") &&
            fx.visualParticleSlot === "evo-solstice-burst",
        )
      ) {
        sawStickyBoomVfx = true;
      }
    }

    const enemy = afterE.enemies[0];
    expect(afterE.evolutionRuntime?.echoes).toHaveLength(0);
    expect(maxMissilesSeen).toBeGreaterThanOrEqual(6);
    expect(sawAttached).toBe(true);
    expect(sawStickyBoomVfx).toBe(true);
    expect(totalHeal).toBeGreaterThan(0);
    expect(enemy?.health ?? DUMMY_HEALTH).toBeLessThan(DUMMY_HEALTH);
    expect(sawPoison).toBe(true);
    const knockedDist = Math.hypot(
      (enemy?.position.x ?? startEnemyPos.x) - startEnemyPos.x,
      (enemy?.position.y ?? startEnemyPos.y) - startEnemyPos.y,
    );
    expect(knockedDist).toBeGreaterThan(0.5);
  });

  test("Solstice Keeper petals orbit the player when no enemy is around, then break orbit to stick and explode on the next target", () => {
    const { game } = stage("verdant-blossom", 30, 1);
    const slimeTemplate = game.enemies[0]!;
    // Start with NO enemies in range
    const emptyWorldGame = { ...game, enemies: [] };
    const castE = castEquippedAbility(
      emptyWorldGame,
      1,
      HOME,
      { x: 1, y: 0 },
      999,
      undefined,
      () => 0.99,
    );

    // Step 3 full seconds (far past normal projectile expiry) while moving the player slightly
    let state = castE.gameplay;
    const walkedPos = { x: HOME.x + 2, y: HOME.y + 1 };
    for (let i = 0; i < 180; i += 1) {
      state = stepGameplayLoop(
        state,
        walkedPos,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
    }

    const waiting = state.playerProjectiles.filter(
      (p) =>
        (p.visualSlot === "evo-solstice-day-petal" ||
          p.visualSlot === "evo-solstice-night-petal") &&
        p.isOrbitWaiting,
    );
    expect(waiting.length).toBeGreaterThanOrEqual(2);
    // Petals smoothly follow the player's new position around their orbit radius
    for (const p of waiting) {
      const dist = Math.hypot(
        p.position.x - walkedPos.x,
        p.position.y - walkedPos.y,
      );
      expect(dist).toBeLessThan(4.2);
    }

    // Now spawn an enemy nearby — orbiting petals break orbit, latch, and explode!
    state = {
      ...state,
      enemies: [
        {
          ...slimeTemplate,
          health: DUMMY_HEALTH,
          id: "late-slime",
          maxHealth: DUMMY_HEALTH,
          position: { x: walkedPos.x + 5.5, y: walkedPos.y },
        },
      ],
    };
    let sawAttached = false;
    let sawBoom = false;
    for (let i = 0; i < 120; i += 1) {
      state = stepGameplayLoop(
        state,
        walkedPos,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
      if (
        state.playerProjectiles.some(
          (p) => p.extendedState?.attachedEnemyId === "late-slime",
        )
      ) {
        sawAttached = true;
      }
      if (state.activeEffects.some((fx) => fx.id.startsWith("delayed-boom-"))) {
        sawBoom = true;
      }
    }
    expect(sawAttached).toBe(true);
    expect(sawBoom).toBe(true);
    expect(state.enemies[0]?.health ?? DUMMY_HEALTH).toBeLessThan(DUMMY_HEALTH);
    expect(state.enemies[0]?.poisonRemainingSeconds ?? 0).toBeGreaterThan(0);
  });

  test("Grove Archdruid Beast Shift tags movementForm with beast-shift, preloads evo-beast-shift, and clears on expiry", () => {
    const preloaded = preloadEvolutionSkillArt(["evo-move-verdant-myth"]);
    expect(preloaded).toContain("evo-beast-shift");
    expect(preloaded).toContain("evo-beast-form");

    const { actor, game } = stage("verdant-myth", 30);
    const cast = castEquippedMovementAbility(
      game,
      actor,
      { x: 1, y: 0 },
      world,
    );
    const form = cast.gameplay.powerLab?.movementForm;
    expect(form?.transformKind).toBe("burrow");
    expect(form?.transformVisualTheme).toBe("beast-shift");
    expect(form?.transformDurationSeconds).toBeCloseTo(1.5, 5);
    expect(form?.transformRemainingSeconds).toBeCloseTo(1.5, 5);
    expect(
      cast.gameplay.powerLab?.visualCues.some(
        (cue) => cue.label === "Beast Shift" && cue.color === "#84cc16",
      ),
    ).toBe(true);

    let after = cast.gameplay;
    for (let i = 0; i < 100; i++) {
      after = stepGameplayLoop(
        after,
        HOME,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
    }
    expect(after.powerLab?.movementForm.transformKind).toBeNull();
    expect(after.powerLab?.movementForm.transformVisualTheme).toBeUndefined();
  });

  test("Royal Mycelium infects hit enemies, deals continual damage, and spreads mycelium tendrils to neighboring foes", () => {
    const { game } = stage("verdant-mycelium", 30, 0);
    const dummyBase = stage("verdant-mycelium", 30, 1).game.enemies[0];
    if (!dummyBase) throw new Error("expected dummy enemy");
    const host = {
      ...dummyBase,
      health: 2000,
      id: "host-1",
      maxHealth: 2000,
      position: { x: HOME.x + 1.4, y: HOME.y },
    };
    const neighbor = {
      ...dummyBase,
      health: 2000,
      id: "neighbor-1",
      maxHealth: 2000,
      position: { x: HOME.x + 5.2, y: HOME.y + 0.2 },
    };
    const chain = {
      ...dummyBase,
      health: 2000,
      id: "chain-1",
      maxHealth: 2000,
      position: { x: HOME.x + 9.0, y: HOME.y + 0.2 },
    };
    const seeded = { ...game, enemies: [host, neighbor, chain] };
    const cast = castEquippedAbility(seeded, 1, HOME, { x: 1, y: 0 }, 999);
    expect(cast.manaSpent).toBeGreaterThan(0);

    let sim = cast.gameplay;
    let sawSpreadTendril = false;
    let neighborInfected = false;
    let chainInfected = false;
    for (let i = 0; i < 160; i += 1) {
      sim = stepGameplayLoop(
        sim,
        HOME,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
      for (const fx of sim.activeEffects) {
        if (fx.id.startsWith("mycelium-spread-")) sawSpreadTendril = true;
      }
      const n = sim.enemies.find((e) => e.id === "neighbor-1");
      const c = sim.enemies.find((e) => e.id === "chain-1");
      if (n?.myceliumInfection) neighborInfected = true;
      if (c?.myceliumInfection) chainInfected = true;
    }

    const finalChain = sim.enemies.find((e) => e.id === "chain-1");
    expect(sawSpreadTendril).toBe(true);
    expect(neighborInfected).toBe(true);
    expect(chainInfected).toBe(true);
    expect(finalChain?.health ?? 2000).toBeLessThan(2000);
  });

  test("Grove Archdruid Wild Swarm summons 3 poisoning Grove Leshies, sprouts every Seed into one, respects cap, and expires", () => {
    const { game } = stage("verdant-myth", 30);

    // Plain cast spawns 3 Grove Leshies with bespoke visualSet and poison status
    const plain = advance(
      castEquippedAbility(game, 1, HOME, { x: 1, y: 0 }, 999).gameplay,
      0.05,
    );
    expect(plain.companions).toHaveLength(3);
    const plainLeshy = plain.companions[0];
    expect(plainLeshy?.archetypeId).toBe("grove-leshy");
    expect(plainLeshy?.visualSet?.id).toBe(
      "the-wanderers-companion-grove-leshy",
    );
    for (const slot of plainLeshy?.visualSet?.slots ?? []) {
      expect(slot.frames[0]?.width).toBe(256);
      expect(slot.frames[0]?.height).toBe(256);
    }
    expect(
      plainLeshy?.statusEffects.some(
        (s) =>
          s.kind === "poison" &&
          Number.isFinite(s.magnitude) &&
          s.magnitude > 0,
      ),
    ).toBe(true);
    const baseBite = plainLeshy?.stats.attackDamage ?? 0;

    // Seeded cast with 3 live Seeds consumes all 3, spawns 3 + 3 = 6 Grove Leshies,
    // spawns one directly on each Seed, and empowers the main 3 bites by 1.6x
    const seeds: GridPoint[] = [
      { x: HOME.x + 2, y: HOME.y + 1 },
      { x: HOME.x - 3, y: HOME.y + 2 },
      { x: HOME.x + 1, y: HOME.y - 4 },
    ];
    let seeded = game;
    for (const s of seeds) seeded = plantEcho(seeded, "verdant", s);

    const castSeeded = advance(
      castEquippedAbility(seeded, 1, HOME, { x: 1, y: 0 }, 999).gameplay,
      0.05,
    );
    expect(castSeeded.evolutionRuntime?.echoes).toHaveLength(0);
    expect(castSeeded.companions).toHaveLength(6);
    for (const s of seeds) {
      expect(
        castSeeded.companions.some(
          (c) => Math.hypot(c.position.x - s.x, c.position.y - s.y) < 0.6,
        ),
      ).toBe(true);
    }
    const maxBite = Math.max(
      ...castSeeded.companions.map((c) => c.stats.attackDamage),
    );
    expect(maxBite).toBeGreaterThan(baseBite);

    // Casting again with 5 more Seeds respects the maxActive=8 cap
    let capped = castSeeded;
    for (let i = 0; i < 5; i += 1) {
      capped = plantEcho(capped, "verdant", { x: HOME.x + i, y: HOME.y + 1 });
    }
    const afterRecast = advance(
      castEquippedAbility(capped, 1, HOME, { x: 1, y: 0 }, 999).gameplay,
      0.05,
    );
    expect(afterRecast.companions.length).toBeLessThanOrEqual(8);

    // Temporary Grove Leshies expire cleanly after 5.5s
    const afterExpiry = advance(castSeeded, 6.0);
    expect(afterExpiry.companions).toHaveLength(0);
  });

  test("Royal Mycelium kills explode a cascading Royal Mycelium court and ring right on top of the corpse", () => {
    const { game } = stage("verdant-mycelium", 30, 0);
    const dummyBase = stage("verdant-mycelium", 30, 1).game.enemies[0];
    if (!dummyBase) throw new Error("expected dummy enemy");
    const fragile = {
      ...dummyBase,
      health: 1,
      id: "fragile-1",
      maxHealth: 100,
      position: { x: HOME.x + 2.8, y: HOME.y },
    };
    // Far neighbor sits outside the initial 3.4u court, right inside the corpse cascade court/ring.
    const farNeighbor = {
      ...dummyBase,
      health: 2000,
      id: "far-1",
      maxHealth: 2000,
      position: { x: HOME.x + 5.1, y: HOME.y },
    };
    const cast = castEquippedAbility(
      { ...game, enemies: [fragile, farNeighbor] },
      1,
      HOME,
      { x: 1, y: 0 },
      999,
    );
    let sim = cast.gameplay;
    let mainCourtDamage: number | undefined;
    let corpseCourtDamage: number | undefined;
    for (let i = 0; i < 60; i += 1) {
      sim = stepGameplayLoop(
        sim,
        HOME,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
      for (const h of sim.groundHazards) {
        if (h.visualParticleSlot !== "evo-mycelium-court") continue;
        if (Math.hypot(h.position.x - HOME.x, h.position.y - HOME.y) < 0.1) {
          mainCourtDamage = h.damagePerTick;
        }
        if (
          Math.hypot(
            h.position.x - fragile.position.x,
            h.position.y - fragile.position.y,
          ) < 0.1
        ) {
          corpseCourtDamage = h.damagePerTick;
        }
      }
    }
    expect(sim.enemies.some((e) => e.id === "fragile-1")).toBe(false);
    expect(mainCourtDamage).toBeGreaterThan(0);
    expect(corpseCourtDamage).toBeDefined();
    // Corpse explosion runs at 50% power of the original cast (allow ±1 rounding).
    expect(
      Math.abs((corpseCourtDamage ?? 0) - (mainCourtDamage ?? 0) * 0.5),
    ).toBeLessThanOrEqual(1);
    const survivor = sim.enemies.find((e) => e.id === "far-1");
    expect(survivor?.myceliumInfection).toBeDefined();
    expect(survivor?.health ?? 2000).toBeLessThan(2000);

    // A second enemy killed by a 50%-power infection drops a 25%-power court
    // and passes `cascadePower: 0.25` to a fresh neighbor untouched by the first cast.
    const secondFragile = {
      ...dummyBase,
      health: 1,
      id: "fragile-2",
      maxHealth: 100,
      myceliumInfection: {
        cascadePower: 0.5,
        damagePerSecond: 10,
        generationsRemaining: 2,
        remainingSeconds: 4,
        spreadCooldownSeconds: 0.8,
        spreadRadius: 4.8,
        tickAccumulator: 0.49,
      },
      position: { x: HOME.x + 14, y: HOME.y },
    };
    const thirdNeighbor = {
      ...dummyBase,
      health: 2000,
      id: "far-2",
      maxHealth: 2000,
      position: { x: HOME.x + 16, y: HOME.y },
    };
    let sim2 = stepGameplayLoop(
      { ...sim, enemies: [secondFragile, thirdNeighbor] },
      HOME,
      false,
      1 / 60,
      undefined,
      () => 0.99,
      undefined,
      collision,
    ).gameplay;
    sim2 = stepGameplayLoop(
      sim2,
      HOME,
      false,
      1 / 60,
      undefined,
      () => 0.99,
      undefined,
      collision,
    ).gameplay;
    const thirdCourt = sim2.groundHazards.find(
      (h) =>
        h.visualParticleSlot === "evo-mycelium-court" &&
        Math.hypot(h.position.x - (HOME.x + 14), h.position.y - HOME.y) < 0.1,
    );
    expect(thirdCourt).toBeDefined();
    expect(thirdCourt?.myceliumInfect?.cascadePower).toBeCloseTo(0.25, 5);
    expect(
      Math.abs(
        (thirdCourt?.damagePerTick ?? 0) - (mainCourtDamage ?? 0) * 0.25,
      ),
    ).toBeLessThanOrEqual(1);
  });
});

describe("cross-character reliability & scaling invariants", () => {
  test("evolution movement damage scales with character Attack instead of flat 10", () => {
    const low = stage("verdant-1", 10);
    const high = stage("verdant-1", 30);
    expect(high.game.stats.attackDamage).toBeGreaterThan(
      low.game.stats.attackDamage * 2,
    );

    const runBurrow = (staged: ReturnType<typeof stage>) => {
      const cast = castEquippedMovementAbility(
        staged.game,
        staged.actor,
        { x: 1, y: 0 },
        world,
      );
      expect(cast.castSucceeded).toBe(true);
      const after = advance(cast.gameplay, 0.75);
      return DUMMY_HEALTH - (after.enemies[0]?.health ?? DUMMY_HEALTH);
    };

    const lowDmg = runBurrow(low);
    const highDmg = runBurrow(high);
    expect(lowDmg).toBeGreaterThan(20);
    expect(highDmg).toBeGreaterThan(lowDmg * 2.5);
  });

  test("variable-duration bull-rush movements defer arrival Echo and ward until actual slam release", () => {
    const { actor, game } = stage("ember-titan", 20, 0);
    const cast = castEquippedMovementAbility(
      game,
      actor,
      { x: 1, y: 0 },
      world,
    );
    expect(cast.castSucceeded).toBe(true);

    // Hold Magma Charge for 0.65s in open space (past the legacy 0.44s fixed timer,
    // before reaching the Entry Hall east wall). Arrival Cinder & barrier must NOT fire mid-charge.
    let sim = cast.gameplay;
    let pos = { ...HOME };
    for (let i = 0; i < 39; i += 1) {
      const step = stepGameplayLoop(
        sim,
        pos,
        isPlayerActivelyEvading(actor, sim),
        1 / 60,
        collision.resolveCollision,
        () => 0.99,
        undefined,
        collision,
      );
      sim = step.gameplay;
      if (step.playerPositionOverride) pos = step.playerPositionOverride;
    }
    expect(sim.evolutionRuntime?.echoes ?? []).toHaveLength(0);
    expect(sim.playerBarrier.amount).toBe(0);

    // Release Space -> slams at actual stop point, planting the Cinder and granting the barrier.
    sim = { ...sim, powerLab: releaseActiveBullRush(sim.powerLab) };
    for (let i = 0; i < 10; i += 1) {
      const step = stepGameplayLoop(
        sim,
        pos,
        isPlayerActivelyEvading(actor, sim),
        1 / 60,
        collision.resolveCollision,
        () => 0.99,
        undefined,
        collision,
      );
      sim = step.gameplay;
      if (step.playerPositionOverride) pos = step.playerPositionOverride;
    }
    const echoes = sim.evolutionRuntime?.echoes ?? [];
    expect(echoes).toHaveLength(1);
    expect(echoes[0]?.affinity).toBe("ember");
    const orbitDist = Math.hypot(
      (echoes[0]?.position.x ?? 0) - pos.x,
      (echoes[0]?.position.y ?? 0) - pos.y,
    );
    expect(orbitDist).toBeGreaterThan(EMBER_WISP_ORBIT_RADIUS - 0.15);
    expect(orbitDist).toBeLessThan(EMBER_WISP_ORBIT_RADIUS + 0.15);
    expect(sim.playerBarrier.amount).toBeGreaterThan(0);
  });

  test("Ember Wisp stays normal size, orbits Fire Wisps around the player, and seeks + detonates with burn on cast", () => {
    const preEvo = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    const preEvoLv10 = { ...preEvo, level: 10, pendingEvolutionChoice: true };
    const { game: baseGame } = stage("ember-1", 10, 2);
    expect(baseGame.stats.characterScale).toBe(
      selectEvolutionChoice(preEvoLv10, "ember").gameplay.stats.characterScale,
    );
    expect(baseGame.stats.characterScale).toBe(1.12);

    // Plant two Ember Wisps and verify they orbit the moving player at EMBER_WISP_ORBIT_RADIUS
    let game = plantEcho(plantEcho(baseGame, "ember", HOME), "ember", HOME);
    const movedPlayer = { x: HOME.x + 1.5, y: HOME.y - 1.0 };
    const stepped = stepGameplayLoop(
      game,
      movedPlayer,
      false,
      0.2,
      undefined,
      () => 0.99,
      undefined,
      collision,
    ).gameplay;
    const wisps = stepped.evolutionRuntime?.echoes ?? [];
    expect(wisps).toHaveLength(2);
    for (const wisp of wisps) {
      const dist = Math.hypot(
        wisp.position.x - movedPlayer.x,
        wisp.position.y - movedPlayer.y,
      );
      expect(Math.abs(dist - EMBER_WISP_ORBIT_RADIUS)).toBeLessThan(0.05);
    }

    // Place a target enemy off-axis (north of player) so only homing wisps can hit it
    const targetPos = { x: HOME.x, y: HOME.y - 4.5 };
    game = {
      ...stepped,
      enemies: [
        {
          ...stepped.enemies[0]!,
          health: DUMMY_HEALTH,
          maxHealth: DUMMY_HEALTH,
          position: targetPos,
        },
      ],
    };
    // Cast Wisp Detonation aiming east (away from the enemy to the north)
    const cast = castEquippedAbility(game, 1, HOME, { x: 1, y: 0 }, 999);
    expect(cast.gameplay.evolutionRuntime?.echoes ?? []).toHaveLength(0);

    // Step forward until the homing wisps seek out the enemy and detonate with burn
    let after = cast.gameplay;
    for (let i = 0; i < 60; i += 1) {
      after = stepGameplayLoop(
        after,
        HOME,
        false,
        1 / 30,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
    }
    const target = after.enemies[0];
    expect(target).toBeDefined();
    expect(target!.health).toBeLessThan(DUMMY_HEALTH);
    expect(target!.burnRemainingSeconds).toBeGreaterThan(0);
  });

  test("Cinder Titan Molten Faultline forms a molten pool around the player that consumes orbiting Wisps to grow bigger and last longer", () => {
    const castWithWisps = (wispCount: number) => {
      let { game } = stage("ember-titan", 20, 1);
      for (let i = 0; i < wispCount; i += 1) {
        game = plantEcho(game, "ember", HOME);
      }
      if (wispCount > 0) {
        game = stepGameplayLoop(
          game,
          HOME,
          false,
          0.05,
          undefined,
          () => 0.99,
          undefined,
          collision,
        ).gameplay;
      }
      expect(game.evolutionRuntime?.echoes ?? []).toHaveLength(wispCount);

      const cast = castEquippedAbility(game, 1, HOME, { x: 1, y: 0 }, 999);
      expect(cast.gameplay.evolutionRuntime?.echoes ?? []).toHaveLength(0);

      let after = cast.gameplay;
      const emitted: string[] = [];
      let maxShake = 0;
      for (let i = 0; i < 4; i += 1) {
        const step = stepGameplayLoop(
          after,
          HOME,
          false,
          1 / 60,
          undefined,
          () => 0.99,
          undefined,
          collision,
        );
        after = step.gameplay;
        emitted.push(...step.events);
        maxShake = Math.max(maxShake, after.screenShakeIntensity);
      }
      const pools = after.groundHazards.filter((h) => h.kind === "flame");
      expect(pools).toHaveLength(1);
      const pool = pools[0];
      if (!pool) throw new Error("Expected a flame ground hazard pool");
      expect(pool.velocity).toBeUndefined();
      expect(
        Math.hypot(pool.position.x - HOME.x, pool.position.y - HOME.y),
      ).toBeLessThan(0.05);
      expect(maxShake).toBeGreaterThanOrEqual(7.5);
      expect(emitted).toContain("evo-magma");
      return { after, pool };
    };

    const base = castWithWisps(0);
    const two = castWithWisps(2);
    const full = castWithWisps(MAX_ECHOES);

    expect(base.pool.radius).toBeCloseTo(2.6, 5);
    expect(base.pool.durationSeconds).toBeCloseTo(4, 5);

    expect(two.pool.radius).toBeCloseTo(2.6 + 2 * 0.6, 5);
    expect(two.pool.durationSeconds).toBeCloseTo(4 + 2 * 0.6, 5);

    expect(full.pool.radius).toBeCloseTo(2.6 + MAX_ECHOES * 0.6, 5);
    expect(full.pool.durationSeconds).toBeCloseTo(4 + MAX_ECHOES * 0.6, 5);

    expect(two.pool.radius).toBeGreaterThan(base.pool.radius);
    expect(two.pool.durationSeconds).toBeGreaterThan(base.pool.durationSeconds);
    expect(full.pool.radius).toBeGreaterThan(two.pool.radius);
    expect(full.pool.durationSeconds).toBeGreaterThan(two.pool.durationSeconds);

    // Ongoing damage and burn apply to enemies standing in the pool
    let ticked = base.after;
    for (let i = 0; i < 60; i += 1) {
      ticked = stepGameplayLoop(
        ticked,
        HOME,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
    }
    expect(ticked.enemies[0]?.health).toBeLessThan(DUMMY_HEALTH);
    expect(ticked.enemies[0]?.burnRemainingSeconds).toBeGreaterThan(0);
  });

  test("Ash Runner Comet Dash uses its custom drawn Spacebar icon, fires a longer painted comet trail, and grants Swift immediately on arrival", () => {
    const iconUrl = resolveMovementAbilityIconUrl({
      id: "evo-move-ember-comet",
    });
    expect(iconUrl).toBe(
      "/the-wanderers/movement/evolution/ember-comet.png?v=1",
    );
    expect(
      existsSync(
        join(PUBLIC_ROOT, "the-wanderers/movement/evolution/ember-comet.png"),
      ),
    ).toBe(true);
    expect(preloadEvolutionSkillArt(["evo-move-ember-comet"])).toContain(
      "evo-cinder",
    );

    const { actor, game } = stage("ember-comet", 20, 1);
    const cast = castEquippedMovementAbility(
      game,
      actor,
      { x: 1, y: 0 },
      world,
    );
    const movedDistance = Math.hypot(
      cast.wanderer.position.x - actor.position.x,
      cast.wanderer.position.y - actor.position.y,
    );
    expect(movedDistance).toBeGreaterThan(5.8);
    expect(
      cast.gameplay.powerLab?.visualCues.some(
        (cue) =>
          cue.kind === "trail-segment" &&
          cue.label === "Comet Dash" &&
          cue.color === "#f97316",
      ),
    ).toBe(true);

    let after = cast.gameplay;
    for (let i = 0; i < 4; i += 1) {
      after = stepGameplayLoop(
        after,
        cast.wanderer.position,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
    }
    expect(after.evolutionRuntime?.echoes ?? []).toHaveLength(1);
    expect(after.playerDefenseState.tempMoveSpeedRatio).toBeCloseTo(0.2, 5);
    expect(
      after.playerDefenseState.tempMoveSpeedRemainingSeconds ?? 0,
    ).toBeGreaterThan(1.5);
  });

  test("Ash Runner Comet Flare lights the player on fire in a following burning aura and boosts speed, both increasing per Wisp consumed", () => {
    const preloaded = preloadEvolutionSkillArt(["evo-class-ember-comet"]);
    expect(preloaded).toContain("evo-flame-aura");
    expect(
      existsSync(join(PUBLIC_ROOT, getEvolutionVfxSrc("evo-flame-aura"))),
    ).toBe(true);

    const castWithWisps = (wispCount: number) => {
      let { game } = stage("ember-comet", 20, 1);
      for (let i = 0; i < wispCount; i += 1) {
        game = plantEcho(game, "ember", HOME);
      }
      if (wispCount > 0) {
        game = stepGameplayLoop(
          game,
          HOME,
          false,
          0.05,
          undefined,
          () => 0.99,
          undefined,
          collision,
        ).gameplay;
      }
      expect(game.evolutionRuntime?.echoes ?? []).toHaveLength(wispCount);

      const cast = castEquippedAbility(game, 1, HOME, { x: 1, y: 0 }, 999);
      expect(cast.gameplay.evolutionRuntime?.echoes ?? []).toHaveLength(0);

      let after = cast.gameplay;
      for (let i = 0; i < 4; i += 1) {
        after = stepGameplayLoop(
          after,
          HOME,
          false,
          1 / 60,
          undefined,
          () => 0.99,
          undefined,
          collision,
        ).gameplay;
      }
      const auras = after.groundHazards.filter((h) => h.kind === "flame");
      expect(auras).toHaveLength(1);
      const aura = auras[0];
      if (!aura) throw new Error("Expected a following flame aura");
      expect(aura.followPlayer).toBe(true);
      expect(aura.visualParticleSlot).toBe("evo-flame-aura");
      expect(aura.statusEffect?.kind).toBe("burn");
      return { after, aura };
    };

    const base = castWithWisps(0);
    const two = castWithWisps(2);
    const full = castWithWisps(MAX_ECHOES);

    expect(base.aura.radius).toBeCloseTo(2.3, 5);
    expect(base.aura.durationSeconds).toBeCloseTo(3.2, 5);
    expect(base.after.playerDefenseState.tempMoveSpeedRatio).toBeCloseTo(
      0.2,
      5,
    );
    expect(base.after.playerDefenseState.tempMoveSpeedMaxSeconds).toBeCloseTo(
      2.2,
      5,
    );

    expect(two.aura.radius).toBeCloseTo(2.3 + 2 * 0.45, 5);
    expect(two.aura.durationSeconds).toBeCloseTo(3.2 + 2 * 0.6, 5);
    expect(two.aura.damagePerTick).toBeGreaterThan(base.aura.damagePerTick);
    expect(two.aura.statusEffect?.magnitude ?? 0).toBeGreaterThan(
      base.aura.statusEffect?.magnitude ?? 0,
    );
    expect(two.after.playerDefenseState.tempMoveSpeedRatio).toBeCloseTo(
      0.2 + 2 * 0.08,
      5,
    );
    expect(two.after.playerDefenseState.tempMoveSpeedMaxSeconds).toBeCloseTo(
      2.2 + 2 * 0.4,
      5,
    );

    expect(full.aura.radius).toBeCloseTo(2.3 + MAX_ECHOES * 0.45, 5);
    expect(full.aura.durationSeconds).toBeCloseTo(3.2 + MAX_ECHOES * 0.6, 5);
    expect(full.aura.damagePerTick).toBeGreaterThan(two.aura.damagePerTick);
    expect(full.aura.statusEffect?.magnitude ?? 0).toBeGreaterThan(
      two.aura.statusEffect?.magnitude ?? 0,
    );
    expect(full.after.playerDefenseState.tempMoveSpeedRatio).toBeCloseTo(
      0.2 + MAX_ECHOES * 0.08,
      5,
    );
    expect(full.after.playerDefenseState.tempMoveSpeedMaxSeconds).toBeCloseTo(
      2.2 + MAX_ECHOES * 0.4,
      5,
    );

    // Aura follows the moving Ash Runner and burns enemies around them
    const movedPos = { x: HOME.x + 1.2, y: HOME.y };
    let ticked = base.after;
    for (let i = 0; i < 60; i += 1) {
      ticked = stepGameplayLoop(
        ticked,
        movedPos,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
    }
    const movedAura = ticked.groundHazards.find((h) => h.kind === "flame");
    expect(movedAura?.position.x).toBeCloseTo(movedPos.x, 3);
    expect(movedAura?.position.y).toBeCloseTo(movedPos.y, 3);
    expect(ticked.enemies[0]?.health).toBeLessThan(DUMMY_HEALTH);
    expect(ticked.enemies[0]?.burnRemainingSeconds).toBeGreaterThan(0);
  });

  test("forged weapons preserve Ember burn and Frost chill, strip Earth basic-attack leech, and honor 1% Siphon Gem", () => {
    const testWeaponOnAffinity = (
      key: EvolutionSkillKey,
      socketSiphonGem = false,
    ) => {
      const { actor, game } = stage(key, 20, 1);
      const granted = grantWeaponToArsenal(game, "melee:spear");
      expect(granted.weapon).not.toBeNull();
      let workingGame = granted.gameplay;
      if (socketSiphonGem) {
        const gemGrant = grantGemToPouch(
          workingGame,
          "gem:passive:blood-clemency",
        );
        expect(gemGrant.gem).not.toBeNull();
        const installed = installGemIntoWeapon(
          gemGrant.gameplay,
          granted.weapon!.instanceId,
          gemGrant.gem!.instanceId,
          0,
        );
        expect(installed.ok).toBe(true);
        workingGame = installed.gameplay;
      }
      const equipped = equipWeaponToSlot(
        workingGame,
        granted.weapon!.instanceId,
        0,
      );
      const hurtActor = { ...actor, health: 40 };
      const res = castLivePower(equipped, hurtActor, 0, { x: 1, y: 0 }, world);
      return res;
    };

    const emberRes = testWeaponOnAffinity("ember-1");
    expect(
      emberRes.gameplay.enemies[0]?.burnRemainingSeconds ?? 0,
    ).toBeGreaterThan(0);

    const frostRes = testWeaponOnAffinity("frost-1");
    expect(
      frostRes.gameplay.enemies[0]?.chillRemainingSeconds ?? 0,
    ).toBeGreaterThan(0);

    // Earth basic/forged attacks no longer grant free lifesteal
    const verdantRes = testWeaponOnAffinity("verdant-1");
    expect(verdantRes.wanderer.health).toBe(40);

    // Socketing the 1% Siphon Gem restores a small amount (~1% of damage dealt)
    const siphonRes = testWeaponOnAffinity("verdant-1", true);
    expect(siphonRes.wanderer.health).toBeGreaterThan(40);
    expect(siphonRes.wanderer.health - 40).toBeLessThanOrEqual(3);
  });

  test("temporary Grove Leshy summons do not block permanent companion slots and floor ascension/revert clears transient state", () => {
    const { actor, game } = stage("verdant-myth", 30, 1);
    const castSwarm = castEquippedAbility(game, 1, HOME, { x: 1, y: 0 }, 999);
    const withLeshies = advance(castSwarm.gameplay, 0.05);
    expect(withLeshies.companions).toHaveLength(3);
    expect(withLeshies.companions.every((c) => c.isTemporary)).toBe(true);

    // Permanent companion summon still succeeds despite 3 temporary Grove Leshies
    const withPermanent = summonCompanion(withLeshies, "meadow-pup", HOME);
    expect(withPermanent.companions).toHaveLength(4);
    expect(
      withPermanent.companions.some(
        (c) => c.archetypeId === "meadow-pup" && !c.isTemporary,
      ),
    ).toBe(true);

    // Reverting evolution strips temporary Grove Leshies & active movement/obelisk state while keeping permanent companion
    const reverted = revertToPreviousEvolutionMilestone(withPermanent).gameplay;
    expect(reverted.companions.every((c) => !c.isTemporary)).toBe(true);
    expect(reverted.companions).toHaveLength(1);

    // Ascending a Tower staircase clears stale Echoes/beats/citadels/obelisk/movement effects
    const withEcho = plantEcho(withPermanent, "verdant", HOME);
    const ascended = ascendTowerStaircasePortal(
      withEcho,
      actor,
      "npc-stairs-floor-1",
    );
    expect(ascended.ok).toBe(true);
    expect(ascended.gameplay.evolutionRuntime?.echoes ?? []).toHaveLength(0);
    expect(ascended.gameplay.evolutionRuntime?.beats ?? []).toHaveLength(0);
  });

  test("isPlayerActivelyEvading covers evolved movement states without falsely flagging hold-charge windups", () => {
    const { actor, game } = stage("verdant-titan", 30, 0);
    expect(isPlayerActivelyEvading(actor, game)).toBe(false);

    // Charging Monolith Crash is NOT yet airborne evasion
    const charging = castEquippedMovementAbility(
      game,
      actor,
      { x: 1, y: 0 },
      world,
    ).gameplay;
    expect(isPlayerActivelyEvading(actor, charging)).toBe(false);

    // Released Monolith Crash IS actively evading while airborne
    const launched = stepGameplayLoop(
      { ...charging, powerLab: releaseActiveLeap(charging.powerLab) },
      HOME,
      false,
      1 / 60,
      collision.resolveCollision,
      () => 0.99,
      undefined,
      collision,
    ).gameplay;
    expect(isPlayerActivelyEvading(actor, launched)).toBe(true);
  });
});

describe("frost crystal pylon core mechanic & downstream evolutions", () => {
  test("Frost Wisp fires a chilling cone of ice and leaves a floating Crystal Pylon that auto-fires chilling bolts", () => {
    const { game } = stage("frost-1", 10);
    // Place enemy 4.5u away so we can clearly distinguish cone vs pylon auto-bolts
    const farEnemy = {
      ...game.enemies[0]!,
      position: { x: HOME.x + 4.5, y: HOME.y },
    };
    const cast = castEquippedAbility(
      { ...game, enemies: [farEnemy] },
      1,
      HOME,
      { x: 1, y: 0 },
      999,
      undefined,
      () => 0.99,
    );
    const afterCast = stepGameplayLoop(
      cast.gameplay,
      HOME,
      false,
      1 / 60,
      undefined,
      () => 0.99,
      undefined,
      collision,
    ).gameplay;

    // 5-shard cone of ice + 1 floating Crystal Pylon planted ahead
    expect(afterCast.playerProjectiles.length).toBe(5);
    expect(afterCast.evolutionRuntime?.echoes).toHaveLength(1);
    const pylon = afterCast.evolutionRuntime!.echoes[0]!;
    expect(pylon.affinity).toBe("frost");
    expect(pylon.position.x).toBeGreaterThan(HOME.x + 1.5);

    // Clear initial cone projectiles and advance 0.6s so the pylon auto-fires a chilling crystal bolt
    let next: GameplayState = { ...afterCast, playerProjectiles: [] };
    let firedBolt = false;
    for (let tick = 0; tick < 40; tick += 1) {
      next = stepGameplayLoop(
        next,
        HOME,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
      if (next.playerProjectiles.length > 0) {
        firedBolt = true;
        expect(next.playerProjectiles[0]?.statusEffects?.[0]?.kind).toBe(
          "chill",
        );
        break;
      }
    }
    expect(firedBolt).toBe(true);
  });

  test("dashing into a Crystal Pylon explodes 8 ice shards in all directions and resets the dash", () => {
    const { actor, game } = stage("frost-1", 10);
    // Cast Glacial Shatter to plant a Crystal Pylon ~2.4u to the right of HOME
    const cast = castEquippedAbility(
      { ...game, enemies: [] },
      1,
      HOME,
      { x: 1, y: 0 },
      999,
      undefined,
      () => 0.99,
    );
    const planted = stepGameplayLoop(
      cast.gameplay,
      HOME,
      false,
      1 / 60,
      undefined,
      () => 0.99,
      undefined,
      collision,
    ).gameplay;
    expect(planted.evolutionRuntime?.echoes).toHaveLength(1);

    // Dash right through the Crystal Pylon with Crystal Blink
    const dashed = castEquippedMovementAbility(
      { ...planted, playerProjectiles: [] },
      actor,
      { x: 1, y: 0 },
      world,
    );
    expect(dashed.castSucceeded).toBe(true);
    // Pylon was consumed and Space movement cooldown was immediately reset to 0
    expect(dashed.gameplay.evolutionRuntime?.echoes).toHaveLength(0);
    const moveId = dashed.gameplay.equippedMovementAbility!.id;
    expect(dashed.gameplay.abilityCooldowns[moveId] ?? 0).toBe(0);
    expect(
      dashed.gameplay.floatingTexts.some((t) => t.text === "DASH RESET!"),
    ).toBe(true);

    // Step one tick to spawn the 8 radial 360-degree ice shards
    const exploded = stepGameplayLoop(
      dashed.gameplay,
      dashed.wanderer.position,
      false,
      1 / 60,
      undefined,
      () => 0.99,
      undefined,
      collision,
    ).gameplay;
    expect(exploded.playerProjectiles.length).toBe(8);
    // Verify shards fly in all directions (positive & negative X and Y)
    const angles = exploded.playerProjectiles.map((p) => p.angle);
    expect(angles.some((a) => Math.cos(a) > 0.5)).toBe(true);
    expect(angles.some((a) => Math.cos(a) < -0.5)).toBe(true);
    expect(angles.some((a) => Math.sin(a) > 0.5)).toBe(true);
    expect(angles.some((a) => Math.sin(a) < -0.5)).toBe(true);
  });

  test("default Space dodge through a Crystal Pylon also shatters it and signals resetDodgeCooldown", () => {
    const { game } = stage("frost-1", 10);
    const withPylon = plantEcho(
      { ...game, enemies: [], playerProjectiles: [] },
      "frost",
      { x: HOME.x + 2, y: HOME.y },
    );
    const step = stepGameplayLoop(
      withPylon,
      { x: HOME.x + 2, y: HOME.y },
      true,
      1 / 60,
      undefined,
      () => 0.99,
      undefined,
      collision,
    );
    expect(step.resetDodgeCooldown).toBe(true);
    expect(step.gameplay.evolutionRuntime?.echoes).toHaveLength(0);
    expect(step.gameplay.playerProjectiles.length).toBe(8);
  });

  test("downstream Frost evolutions trigger their signature pylon explosions on dash", () => {
    // Rime Bastion: dashing into a Bastion Pylon grants a 4s icy barrier
    const bastion = stage("frost-bastion", 20);
    const bastionCast = stepGameplayLoop(
      castEquippedAbility(
        { ...bastion.game, enemies: [] },
        1,
        HOME,
        { x: 1, y: 0 },
        999,
        undefined,
        () => 0.99,
      ).gameplay,
      HOME,
      false,
      1 / 60,
      undefined,
      () => 0.99,
      undefined,
      collision,
    ).gameplay;
    const bastionDash = castEquippedMovementAbility(
      {
        ...bastionCast,
        playerBarrier: { amount: 0, remainingSeconds: 0, thornsDamage: 0 },
        playerProjectiles: [],
      },
      bastion.actor,
      { x: 1, y: 0 },
      world,
    );
    const bastionAfter = stepGameplayLoop(
      bastionDash.gameplay,
      bastionDash.wanderer.position,
      false,
      1 / 60,
      undefined,
      () => 0.99,
      undefined,
      collision,
    ).gameplay;
    expect(bastionAfter.playerProjectiles.length).toBe(8);
    expect(bastionAfter.playerBarrier.amount).toBeGreaterThan(0);

    // Winter Mirage: Hall of Mirrors plants 3 Mirror Pylons around you
    const mirage = stage("frost-mirage", 30);
    const mirageCast = stepGameplayLoop(
      castEquippedAbility(
        { ...mirage.game, enemies: [] },
        1,
        HOME,
        { x: 1, y: 0 },
        999,
        undefined,
        () => 0.99,
      ).gameplay,
      HOME,
      false,
      0.2,
      undefined,
      () => 0.99,
      undefined,
      collision,
    ).gameplay;
    expect(mirageCast.evolutionRuntime?.echoes.length).toBe(3);
  });

  test("Frost Crystal Pylons have HP that drains on each auto-fired bolt and break when HP hits 0", () => {
    const { game } = stage("frost-1", 10);
    const target = {
      ...game.enemies[0]!,
      position: { x: HOME.x + 5, y: HOME.y },
    };
    // Plant a pylon with 60 HP and 30 HP cost per shot (breaks after 2 shots)
    let next = plantEcho(
      { ...game, enemies: [target], playerProjectiles: [] },
      "frost",
      { x: HOME.x + 2, y: HOME.y },
      { fireHealthCost: 30, fireIntervalSeconds: 0.5, maxHealth: 60 },
    );
    expect(next.evolutionRuntime?.echoes[0]?.health).toBe(60);
    expect(next.evolutionRuntime?.echoes[0]?.maxHealth).toBe(60);

    // Advance past the initial 0.4s warm-up so shot #1 fires (60 -> 30 HP)
    for (let tick = 0; tick < 30; tick += 1) {
      next = stepGameplayLoop(
        next,
        HOME,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
    }
    expect(next.evolutionRuntime?.echoes).toHaveLength(1);
    expect(next.evolutionRuntime?.echoes[0]?.health).toBe(30);

    // Advance 0.55s so shot #2 fires (30 -> 0 HP) and the pylon breaks
    for (let tick = 0; tick < 35; tick += 1) {
      next = stepGameplayLoop(
        next,
        HOME,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
    }
    expect(next.evolutionRuntime?.echoes).toHaveLength(0);
  });

  test("Frost Crystal Pylons cap lifetime at 30 seconds and expire automatically", () => {
    const { game } = stage("frost-1", 10);
    // Attempting to plant a 90s pylon clamps to the 30s hard cap
    const planted = plantEcho(
      { ...game, enemies: [], playerProjectiles: [] },
      "frost",
      { x: HOME.x + 2, y: HOME.y },
      { lifetimeSeconds: 90 },
    );
    const pylon = planted.evolutionRuntime?.echoes[0];
    expect(pylon?.maxLifetimeSeconds).toBe(FROST_PYLON_MAX_LIFETIME_SECONDS);
    expect(pylon?.remainingSeconds).toBe(FROST_PYLON_MAX_LIFETIME_SECONDS);

    // Advance 30.2s without enemies — pylon expires on timer
    let next = planted;
    for (let tick = 0; tick < 305; tick += 1) {
      next = stepGameplayLoop(
        next,
        HOME,
        false,
        0.1,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
    }
    expect(next.evolutionRuntime?.echoes).toHaveLength(0);
  });
});

describe("Pyre Caller (ember-pyro) rework", () => {
  test("Flashpoint Retreat leaps forward in an arc and drops drawn burning bombs ticking for 1.5s at origin", () => {
    const { actor, game } = stage("ember-pyro", 20);
    const cast = castEquippedMovementAbility(
      game,
      actor,
      { x: 1, y: 0 },
      world,
    ).gameplay;
    const leap = cast.powerLab?.activeLeap;
    expect(leap?.active).toBe(true);
    // Leaps forward along aim (+X), never backwards (-X).
    expect(leap?.to.x ?? HOME.x).toBeGreaterThan(HOME.x + 2);
    expect(leap?.slamDamageRatio).toBe(0);

    const bombFx = cast.powerLab?.activeMovementEffects?.find(
      (fx) => fx.kind === "backstep-bombs",
    );
    expect(bombFx).toBeDefined();
    if (bombFx?.kind === "backstep-bombs") {
      expect(bombFx.bombs).toHaveLength(3);
      expect(bombFx.bombs[0]).toEqual(HOME);
      expect(bombFx.maxFuseSeconds).toBeCloseTo(1.5, 5);
      expect(bombFx.remainingSeconds).toBeCloseTo(1.5, 5);
      expect(bombFx.visualSlot).toBe("evo-pyre-bomb");
      expect(bombFx.statusId).toBe("burn");
    }

    // After 0.6s bombs must still be ticking (not detonated early at the old 0.5s fuse).
    const midTick = advance(cast, 0.6);
    const midBombFx = midTick.powerLab?.activeMovementEffects?.find(
      (fx) => fx.kind === "backstep-bombs",
    );
    expect(midBombFx).toBeDefined();

    // After 1.6s total bombs detonate and clear out.
    const afterBlast = advance(midTick, 1.0);
    expect(
      afterBlast.powerLab?.activeMovementEffects?.find(
        (fx) => fx.kind === "backstep-bombs",
      ),
    ).toBeUndefined();
  });

  test("Pyre Mortar charges into a growing fire cannonball, absorbs Wisps while held, and fires along cursor on release", () => {
    const { game } = stage("ember-pyro", 20);
    const ability = getEquippedAbilityInSlot(game, 1);
    expect(ability?.id).toBe("evo-class-ember-pyro");
    if (!ability) return;

    // Give the player 3 orbiting Ember Wisps.
    let seeded = plantEcho(game, "ember", HOME);
    seeded = plantEcho(seeded, "ember", HOME);
    seeded = plantEcho(seeded, "ember", HOME);
    expect(seeded.evolutionRuntime?.echoes).toHaveLength(3);

    const started = beginEvolutionAbilityCharge(
      seeded,
      ability.id,
      1,
      { x: 1, y: 0 },
      ability.color,
    );
    expect(started?.evolutionRuntime?.activeCharge).toBeDefined();
    if (!started) return;

    // Hold for 0.8s: charge builds up and Wisps get pulled in one by one.
    const held = advance(started, 0.8);
    const midCharge = held.evolutionRuntime?.activeCharge;
    expect(midCharge).toBeDefined();
    expect(midCharge?.elapsedSeconds ?? 0).toBeGreaterThan(0.7);
    expect(midCharge?.absorbedEchoCount ?? 0).toBeGreaterThan(0);

    const baseStats = computeEvolutionChargedShotStats(midCharge!.spec, 0, 0);
    const grownStats = computeEvolutionChargedShotStats(
      midCharge!.spec,
      midCharge!.elapsedSeconds,
      3,
    );
    expect(grownStats.radius).toBeGreaterThan(baseStats.radius);
    expect(grownStats.damageScale).toBeGreaterThan(baseStats.damageScale);

    // Release straight north (cursor direction); any remaining Wisps are absorbed immediately.
    const released = releaseEvolutionAbilityCharge(held, HOME, { x: 0, y: 1 });
    expect(released).not.toBeNull();
    expect(released?.absorbedEchoCount).toBe(3);
    expect(released?.gameplay.evolutionRuntime?.activeCharge).toBeUndefined();
    expect(released?.gameplay.evolutionRuntime?.echoes).toHaveLength(0);

    const fired = advance(released!.gameplay, 0.05);
    expect(fired.playerProjectiles).toHaveLength(1);
    const shot = fired.playerProjectiles[0]!;
    expect(shot.visualSlot).toBe("evo-pyre-cannonball");
    expect(shot.explosionVisualSlot).toBe("evo-meteor");
    expect(shot.radius).toBeCloseTo(grownStats.radius, 3);
    // Travels strictly in cursor direction (+Y).
    expect(shot.velocity.y).toBeGreaterThan(8);
    expect(Math.abs(shot.velocity.x)).toBeLessThan(0.5);
  });
});

describe("Inferno Maw (ember-inferno) rework", () => {
  test("Cataclysm inhales enemies & Wisps while held, grows blast area, and unleashes one massive burst on release", () => {
    const visualSet = getBranchHeroVisualSet("ember-inferno");
    expect(visualSet.slots.some((slot) => slot.slotId === "inhale")).toBe(true);
    const preloaded = preloadEvolutionSkillArt(["evo-class-ember-inferno"]);
    expect(preloaded).toContain("evo-cataclysm-scorch");

    const { game } = stage("ember-inferno", 30, 3);
    const ability = getEquippedAbilityInSlot(game, 1);
    expect(ability?.id).toBe("evo-class-ember-inferno");
    if (!ability) return;

    // Quick-tap release leaves a shorter scorched zone than a charged release
    const quickStart = beginEvolutionAbilityCharge(
      game,
      ability.id,
      1,
      { x: 1, y: 0 },
      ability.color,
    )!;
    const quickRelease = releaseEvolutionAbilityCharge(quickStart, HOME, {
      x: 1,
      y: 0,
    })!;
    expect(quickRelease.events).toContain("evo-cataclysm-burst");
    const quickDetonated = advance(quickRelease.gameplay, 0.05);
    const quickScorch = quickDetonated.groundHazards.find(
      (h) => h.visualParticleSlot === "evo-cataclysm-scorch",
    );
    expect(quickScorch).toBeDefined();
    expect(quickScorch?.durationSeconds).toBeCloseTo(1.0, 2);

    // Seed 3 orbiting Ember Wisps around the Behemoth.
    let seeded = plantEcho(game, "ember", HOME);
    seeded = plantEcho(seeded, "ember", HOME);
    seeded = plantEcho(seeded, "ember", HOME);
    expect(seeded.evolutionRuntime?.echoes).toHaveLength(3);

    const started = beginEvolutionAbilityCharge(
      seeded,
      ability.id,
      1,
      { x: 1, y: 0 },
      ability.color,
    );
    expect(started?.evolutionRuntime?.activeCharge?.spec.mode).toBe(
      "inhale-burst",
    );
    if (!started) return;

    // Hold for 0.9s: enemies are pulled inward safely and Wisps get inhaled into the mouth.
    const held = advance(started, 0.9);
    const midCharge = held.evolutionRuntime?.activeCharge;
    expect(midCharge).toBeDefined();
    expect(midCharge?.absorbedEchoCount ?? 0).toBeGreaterThan(0);
    for (const [index, enemy] of held.enemies.entries()) {
      const before = game.enemies[index]?.position.x ?? 0;
      expect(enemy.position.x).toBeLessThan(before);
      expect(enemy.position.x).toBeGreaterThan(HOME.x);
    }

    const baseStats = computeEvolutionChargedShotStats(midCharge!.spec, 0, 0);
    const grownStats = computeEvolutionChargedShotStats(
      midCharge!.spec,
      midCharge!.elapsedSeconds,
      3,
    );
    expect(grownStats.explosionRadius).toBeGreaterThan(
      baseStats.explosionRadius,
    );
    expect(grownStats.damageScale).toBeGreaterThan(baseStats.damageScale);

    // Place a far enemy inside the charged blast ring but outside the tap blast ring.
    const farEnemyX = HOME.x + grownStats.explosionRadius - 0.6;
    const withFarEnemy: GameplayState = {
      ...held,
      enemies: [
        ...held.enemies,
        {
          ...held.enemies[0]!,
          health: DUMMY_HEALTH,
          id: "far-cataclysm-target",
          position: { x: farEnemyX, y: HOME.y },
        },
      ],
    };

    const released = releaseEvolutionAbilityCharge(withFarEnemy, HOME, {
      x: 1,
      y: 0,
    });
    expect(released).not.toBeNull();
    expect(released?.absorbedEchoCount).toBe(3);
    expect(released?.gameplay.evolutionRuntime?.activeCharge).toBeUndefined();
    expect(released?.gameplay.evolutionRuntime?.echoes).toHaveLength(0);

    const detonated = advance(released!.gameplay, 0.05);
    const farAfter = detonated.enemies.find(
      (e) => e.id === "far-cataclysm-target",
    );
    expect(farAfter?.health).toBeLessThan(DUMMY_HEALTH);
    expect(detonated.playerProjectiles).toHaveLength(0);
    expect(released?.events).toContain("evo-cataclysm-burst");
    const fullScorch = detonated.groundHazards.find(
      (h) => h.visualParticleSlot === "evo-cataclysm-scorch",
    );
    expect(fullScorch).toBeDefined();
    expect(fullScorch?.radius).toBeCloseTo(grownStats.explosionRadius, 3);
    expect(fullScorch?.durationSeconds ?? 0).toBeGreaterThan(
      quickScorch?.durationSeconds ?? 0,
    );
  });
});

describe("Obsidian Warlord (ember-obsidian) rework", () => {
  test("Warlord Stampede uses flame VFX, charges past enemies without carrying them, and ends with a burning mini explosion", () => {
    const preloaded = preloadEvolutionSkillArt(["evo-move-ember-obsidian"]);
    expect(preloaded).toContain("evo-flame-aura");
    expect(preloaded).toContain("evo-cinder");
    expect(preloaded).toContain("evo-meteor");

    const { actor, game: baseGame } = stage("ember-obsidian", 30, 2);
    const enemyPass = baseGame.enemies[0]!;
    const enemyEnd = baseGame.enemies[1]!;
    const game: GameplayState = {
      ...baseGame,
      enemies: [
        { ...enemyPass, position: { x: HOME.x + 1.8, y: HOME.y } },
        { ...enemyEnd, position: { x: HOME.x + 5.2, y: HOME.y } },
      ],
    };

    const cast = castEquippedMovementAbility(
      game,
      actor,
      { x: 1, y: 0 },
      world,
    );
    expect(cast.castSucceeded).toBe(true);
    const rushFx = cast.gameplay.powerLab?.activeMovementEffects?.find(
      (fx) => fx.kind === "bull-rush",
    );
    expect(rushFx).toBeDefined();
    if (rushFx?.kind === "bull-rush") {
      expect(rushFx.visualTheme).toBe("flame");
      expect(rushFx.carryEnemies).toBe(false);
      expect(rushFx.explosionVfx).toBe("evo-meteor");
      expect(rushFx.statusId).toBe("burn");
    }

    // Charge right past the first enemy over 0.45s without dragging it along.
    let sim = cast.gameplay;
    let pos = { ...HOME };
    for (let i = 0; i < 27; i += 1) {
      const step = stepGameplayLoop(
        sim,
        pos,
        isPlayerActivelyEvading(actor, sim),
        1 / 60,
        collision.resolveCollision,
        () => 0.99,
        undefined,
        collision,
      );
      sim = step.gameplay;
      if (step.playerPositionOverride) pos = step.playerPositionOverride;
    }
    const passed = sim.enemies.find((e) => e.id === enemyPass.id)!;
    expect(pos.x).toBeGreaterThan(HOME.x + 3.2);
    expect(passed.position.x).toBeCloseTo(HOME.x + 1.8, 1);

    // Release to trigger the mini explosion right at the stop position.
    sim = { ...sim, powerLab: releaseActiveBullRush(sim.powerLab) };
    let sawBlastEffect = false;
    for (let i = 0; i < 6; i += 1) {
      const step = stepGameplayLoop(
        sim,
        pos,
        isPlayerActivelyEvading(actor, sim),
        1 / 60,
        collision.resolveCollision,
        () => 0.99,
        undefined,
        collision,
      );
      sim = step.gameplay;
      if (step.playerPositionOverride) pos = step.playerPositionOverride;
      if (
        sim.activeEffects.some(
          (fx) =>
            fx.id.startsWith("rush-blast-") &&
            fx.visualParticleSlot === "evo-meteor",
        )
      ) {
        sawBlastEffect = true;
      }
    }
    expect(sawBlastEffect).toBe(true);
    const hitAtEnd = sim.enemies.find((e) => e.id === enemyEnd.id)!;
    expect(hitAtEnd.burnRemainingSeconds).toBeGreaterThan(0);
    expect(hitAtEnd.burnDamagePerSecond).toBeGreaterThan(0);
    expect(sim.evolutionRuntime?.echoes).toHaveLength(3);
  });

  test("Basalt Crown raises a crown of pillars tallest at center and shorter left/right, fires burning fireballs, adds one pillar per consumed Wisp, and sinks after 5s", () => {
    const preloaded = preloadEvolutionSkillArt(["evo-class-ember-obsidian"]);
    expect(preloaded).toContain("evo-basalt-pillar");
    expect(preloaded).toContain("evo-cinder");

    const advance = (initial: GameplayState, seconds: number) => {
      let state = initial;
      const steps = Math.max(1, Math.round(seconds * 60));
      let sawFireball = false;
      for (let i = 0; i < steps; i += 1) {
        state = stepGameplayLoop(
          state,
          HOME,
          false,
          1 / 60,
          collision.resolveCollision,
          () => 0.99,
          undefined,
          collision,
        ).gameplay;
        if (
          state.playerProjectiles.some((p) => p.visualSlot === "evo-cinder")
        ) {
          sawFireball = true;
        }
      }
      return { sawFireball, state };
    };

    const runWithWisps = (wispCount: number) => {
      const { game: baseGame } = stage("ember-obsidian", 30, 1);
      const target = baseGame.enemies[0];
      if (!target) throw new Error("Missing target dummy");
      let seeded: GameplayState = {
        ...baseGame,
        enemies: [{ ...target, position: { x: HOME.x + 3.4, y: HOME.y } }],
      };
      for (let i = 0; i < wispCount; i += 1) {
        seeded = plantEcho(seeded, "ember", HOME);
      }
      const cast = castEquippedAbility(seeded, 1, HOME, { x: 1, y: 0 }, 999);
      expect(cast.manaSpent).toBeGreaterThan(0);
      expect(cast.gameplay.evolutionRuntime?.echoes).toHaveLength(0);

      // Step one beat so the crown spawns onto `evolutionRuntime.basaltCrowns`.
      const spawned = advance(cast.gameplay, 0.05).state;
      const crown = spawned.evolutionRuntime?.basaltCrowns?.[0];
      expect(crown).toBeDefined();
      const mid = advance(spawned, 1.4);
      const expired = advance(mid.state, 4.1);
      return {
        crown,
        expired: expired.state,
        mid: mid.state,
        sawFireball: mid.sawFireball,
      };
    };

    const base = runWithWisps(0);
    expect(base.crown?.pillars).toHaveLength(5);
    const center = base.crown?.pillars.find((p) => p.slotIndex === 0);
    const innerRight = base.crown?.pillars.find((p) => p.slotIndex === 1);
    const outerRight = base.crown?.pillars.find((p) => p.slotIndex === 2);
    const innerLeft = base.crown?.pillars.find((p) => p.slotIndex === -1);
    const outerLeft = base.crown?.pillars.find((p) => p.slotIndex === -2);
    expect(center).toBeDefined();
    expect(innerRight).toBeDefined();
    expect(outerRight).toBeDefined();
    expect(innerLeft).toBeDefined();
    expect(outerLeft).toBeDefined();
    // Tallest center pillar, stepping down symmetrically left & right like a crown.
    expect(center?.heightScale ?? 0).toBeGreaterThan(
      innerRight?.heightScale ?? 0,
    );
    expect(innerRight?.heightScale ?? 0).toBeGreaterThan(
      outerRight?.heightScale ?? 0,
    );
    expect(innerLeft?.heightScale).toBeCloseTo(innerRight?.heightScale ?? 0, 3);
    expect(outerLeft?.heightScale).toBeCloseTo(outerRight?.heightScale ?? 0, 3);
    expect(innerLeft?.position.x ?? 0).toBeLessThan(HOME.x);
    expect(innerRight?.position.x ?? 0).toBeGreaterThan(HOME.x);

    expect(base.sawFireball).toBe(true);
    expect(base.mid.enemies[0]?.burnRemainingSeconds ?? 0).toBeGreaterThan(0);
    expect(base.mid.playerBarrier.amount).toBeGreaterThan(0);
    // Sinks away and expires after 5s.
    expect(base.expired.evolutionRuntime?.basaltCrowns).toHaveLength(0);

    const empowered = runWithWisps(2);
    expect(empowered.crown?.pillars).toHaveLength(7);
    expect(empowered.mid.playerBarrier.amount).toBeGreaterThan(
      base.mid.playerBarrier.amount,
    );
  });
});

describe("Caldera Core (ember-caldera) rework", () => {
  test("Magma Roll spits a fireball that pushes enemies away and burns them, then rapidly pulls the player in and adds 2 Wisps", () => {
    const { actor, game } = stage("ember-caldera", 30, 1);
    const enemyStart = { x: HOME.x + 2.4, y: HOME.y };
    const seeded: GameplayState = {
      ...game,
      enemies: [{ ...game.enemies[0]!, position: { ...enemyStart } }],
    };

    const cast = castEquippedMovementAbility(
      seeded,
      actor,
      { x: 1, y: 0 },
      world,
    );
    expect(cast.castSucceeded).toBe(true);
    const warpFx = cast.gameplay.powerLab?.activeMovementEffects?.find(
      (fx) => fx.kind === "delayed-warp",
    );
    expect(warpFx?.kind).toBe("delayed-warp");
    if (warpFx?.kind === "delayed-warp") {
      expect(warpFx.visualTheme).toBe("magma-pull");
      expect(warpFx.visualSlot).toBe("evo-pyre-cannonball");
      expect(warpFx.statusId).toBe("burn");
    }

    let state = cast.gameplay;
    let pos = { ...cast.wanderer.position };
    let sawEnemyBurned = false;
    let sawEnemyPushed = false;
    // Advance through the spit phase (0.32s) first: fireball pushes & burns enemy while player stays near start
    for (let i = 0; i < 16; i += 1) {
      const stepped = stepGameplayLoop(
        state,
        pos,
        false,
        1 / 60,
        collision.resolveCollision,
        () => 0.99,
        undefined,
        collision,
      );
      state = stepped.gameplay;
      pos = stepped.playerPositionOverride ?? pos;
      const e = state.enemies[0];
      if (e && e.burnRemainingSeconds > 0) sawEnemyBurned = true;
      if (e && e.position.x > enemyStart.x + 0.5) sawEnemyPushed = true;
    }
    expect(sawEnemyBurned).toBe(true);
    expect(sawEnemyPushed).toBe(true);
    // Player has not yet snapped to the end of the spit phase
    expect(pos.x).toBeLessThan(HOME.x + 2.0);

    // Advance through the rapid pull-in phase + wisp arrival beats
    for (let i = 0; i < 24; i += 1) {
      const stepped = stepGameplayLoop(
        state,
        pos,
        false,
        1 / 60,
        collision.resolveCollision,
        () => 0.99,
        undefined,
        collision,
      );
      state = stepped.gameplay;
      pos = stepped.playerPositionOverride ?? pos;
    }
    expect(pos.x).toBeGreaterThan(HOME.x + 4.5);
    const wisps = (state.evolutionRuntime?.echoes ?? []).filter(
      (echo) => echo.affinity === "ember",
    );
    expect(wisps).toHaveLength(2);
  });

  test("Walking Volcano uses evo-walking-volcano, spits lobbed fireballs that leave small lava pools, and consumes Wisps for extra fireballs", () => {
    const runWithWisps = (wispCount: number) => {
      const { game } = stage("ember-caldera", 30, 1);
      const target = game.enemies[0]!;
      let seeded: GameplayState = {
        ...game,
        enemies: [{ ...target, position: { x: HOME.x + 3.1, y: HOME.y } }],
      };
      for (let i = 0; i < wispCount; i += 1) {
        seeded = plantEcho(seeded, "ember", HOME);
      }
      const cast = castEquippedAbility(seeded, 1, HOME, { x: 1, y: 0 }, 999);
      expect(cast.manaSpent).toBeGreaterThan(0);
      expect(cast.gameplay.evolutionRuntime?.echoes ?? []).toHaveLength(0);

      const beats = cast.gameplay.evolutionRuntime?.beats ?? [];
      const lobBeats = beats.filter((b) => b.strike.kind === "lob");
      const after = advance(cast.gameplay, 1.3);
      return { after, lobBeats };
    };

    const base = runWithWisps(0);
    // 6 waves * 2 fireballs/wave = 12 lobbed fireballs
    expect(base.lobBeats).toHaveLength(12);
    const volcanoZone = base.after.groundHazards.find(
      (h) => h.visualParticleSlot === "evo-walking-volcano",
    );
    expect(volcanoZone).toBeDefined();
    expect(volcanoZone?.followPlayer).toBe(true);
    // At least one wave has landed and spawned small evo-lava-pool hazards
    const lavaPools = base.after.groundHazards.filter(
      (h) => h.visualParticleSlot === "evo-lava-pool",
    );
    expect(lavaPools.length).toBeGreaterThanOrEqual(2);
    expect(lavaPools[0]?.radius).toBeCloseTo(1.35, 2);

    const empowered = runWithWisps(3);
    // 6 waves * (2 + 3 Wisps) = 30 lobbed fireballs around the Caldera Core
    expect(empowered.lobBeats).toHaveLength(30);
    const empoweredPools = empowered.after.groundHazards.filter(
      (h) => h.visualParticleSlot === "evo-lava-pool",
    );
    expect(empoweredPools.length).toBeGreaterThan(lavaPools.length);
  });

  test("Cinder Witchking Wisp Walk morphs into wisp first, surges forward, stays phasing, and burns enemies on contact", () => {
    const preloaded = preloadEvolutionSkillArt(["evo-move-ember-hellfire"]);
    expect(preloaded).toContain("evo-wisp-king-form");
    expect(preloaded).toContain("evo-bluefire");

    const { actor, game } = stage("ember-hellfire", 30, 1);
    const enemy = game.enemies[0]!;
    const seeded: GameplayState = {
      ...game,
      enemies: [
        {
          ...enemy,
          health: 1500,
          id: "wisp-target",
          maxHealth: 1500,
          position: { x: HOME.x + 2.4, y: HOME.y },
        },
      ],
    };
    const cast = castEquippedMovementAbility(
      seeded,
      actor,
      { x: 1, y: 0 },
      world,
    );
    const form = cast.gameplay.powerLab?.movementForm;
    expect(form?.transformKind).toBe("spirit");
    expect(form?.transformVisualTheme).toBe("wisp-walk");
    expect(form?.transformDurationSeconds).toBeCloseTo(2.2, 5);
    expect(form?.transformDash).toBeDefined();
    expect(form?.transformContactBurn).toBeDefined();

    // First frame stays near origin during the brief morph-in beat before surging
    const firstStep = stepGameplayLoop(
      cast.gameplay,
      HOME,
      false,
      1 / 60,
      collision.resolveCollision,
      () => 0.99,
      undefined,
      collision,
    );
    expect(firstStep.playerPositionOverride?.x ?? HOME.x).toBeCloseTo(
      HOME.x,
      2,
    );

    // Step through the surge dash (0.08s delay + 0.24s dash) while passing through the enemy
    let state = firstStep.gameplay;
    let pos = firstStep.playerPositionOverride ?? HOME;
    for (let i = 0; i < 24; i += 1) {
      const stepped = stepGameplayLoop(
        state,
        pos,
        false,
        1 / 60,
        collision.resolveCollision,
        () => 0.99,
        undefined,
        collision,
      );
      state = stepped.gameplay;
      pos = stepped.playerPositionOverride ?? pos;
    }

    // Surged forward through the enemy and stayed transformed in wisp form
    expect(pos.x).toBeGreaterThan(HOME.x + 4.0);
    expect(state.powerLab?.movementForm.transformKind).toBe("spirit");
    expect(state.powerLab?.movementForm.transformVisualTheme).toBe("wisp-walk");
    expect(
      state.powerLab?.movementForm.transformRemainingSeconds ?? 0,
    ).toBeGreaterThan(1.5);
    const burned = state.enemies.find((e) => e.id === "wisp-target");
    expect(burned?.burnRemainingSeconds ?? 0).toBeGreaterThan(0);

    // Wait past total duration to verify clean expiry back to normal
    for (let i = 0; i < 140; i += 1) {
      state = stepGameplayLoop(
        state,
        pos,
        false,
        1 / 60,
        collision.resolveCollision,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
    }
    expect(state.powerLab?.movementForm.transformKind).toBeNull();
    expect(state.powerLab?.movementForm.transformVisualTheme).toBeUndefined();
    expect(state.powerLab?.movementForm.transformContactBurn).toBeUndefined();
  });

  test("Cinder Witchking Bluefire Curse spreads on death like an infection and raises burning skulls that shoot nearby enemies", () => {
    const { game } = stage("ember-hellfire", 30, 0);
    const dummyBase = stage("ember-hellfire", 30, 1).game.enemies[0]!;
    const doomed = {
      ...dummyBase,
      health: 20,
      id: "bf-doomed",
      maxHealth: 20,
      position: { x: HOME.x + 1.5, y: HOME.y },
    };
    const neighbor = {
      ...dummyBase,
      health: 2000,
      id: "bf-neighbor",
      maxHealth: 2000,
      position: { x: HOME.x + 5.6, y: HOME.y },
    };
    const seeded: GameplayState = { ...game, enemies: [doomed, neighbor] };
    const cast = castEquippedAbility(seeded, 1, HOME, { x: 1, y: 0 }, 999);
    expect(cast.manaSpent).toBeGreaterThan(0);

    // Step until initial Bluefire Curse burst kills `bf-doomed`
    let state = cast.gameplay;
    let sawSkullProjectile = false;
    let neighborHealthDroppedFromSkull = false;
    for (let i = 0; i < 90; i += 1) {
      state = stepGameplayLoop(
        state,
        HOME,
        false,
        1 / 60,
        collision.resolveCollision,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
      if (state.playerProjectiles.some((proj) => proj.color === "#38bdf8")) {
        sawSkullProjectile = true;
      }
      const n = state.enemies.find((e) => e.id === "bf-neighbor");
      if (n && n.health < 2000) neighborHealthDroppedFromSkull = true;
    }

    // Doomed enemy died -> raised a burning skull companion
    expect(state.enemies.find((e) => e.id === "bf-doomed")).toBeUndefined();
    const skulls = state.companions.filter(
      (c) => c.archetypeId === "bluefire-skull",
    );
    expect(skulls.length).toBeGreaterThanOrEqual(1);
    expect(skulls[0]?.combatRole).toBe("ranged");
    expect(skulls[0]?.visualSet?.id).toBe(
      "the-wanderers-companion-bluefire-skull",
    );
    expect(skulls[0]?.remainingLifetimeSeconds ?? 0).toBeGreaterThan(0);

    // Infection spread to the nearby neighbor (`bf-neighbor`) outside the initial 4.2u burst
    const infectedNeighbor = state.enemies.find((e) => e.id === "bf-neighbor");
    expect(infectedNeighbor?.bluefireCurse).toBeDefined();
    expect(infectedNeighbor?.bluefireCurse?.generationsRemaining).toBe(2);
    expect(infectedNeighbor?.burnRemainingSeconds ?? 0).toBeGreaterThan(0);

    // Raised burning skull shoots blue fire bolts at the nearby enemy
    expect(sawSkullProjectile).toBe(true);
    expect(neighborHealthDroppedFromSkull).toBe(true);
  });

  test("Phoenix Ascendant Phoenix Flight transforms, plunges onto impact circle with camera shake + SFX, and slides forward burning strictly from the center forward for 3.5s", () => {
    const preloaded = preloadEvolutionSkillArt([
      "evo-move-ember-phoenix",
      "evo-class-ember-phoenix",
    ]);
    expect(preloaded).toContain("evo-phoenix");
    expect(preloaded).toContain("evo-phoenix-blast-wave");
    expect(preloaded).toContain("evo-phoenix-feather");
    expect(preloaded).toContain("evo-phoenix-fire-trail");
    expect(preloaded).toContain("evo-phoenix-flame-patch");
    expect(preloaded).toContain("evo-phoenix-impact-burst");
    expect(preloaded).toContain("evo-phoenix-slide-flame");
    expect(preloaded).toContain("evo-phoenix-swoop-form");

    const { actor, game } = stage("ember-phoenix", 30, 1);
    const cast = castEquippedMovementAbility(
      game,
      actor,
      { x: 1, y: 0 },
      world,
    );
    expect(cast.castSucceeded).toBe(true);
    const moveId = "evo-move-ember-phoenix";
    expect(cast.gameplay.powerLab?.activeLeap?.charging).toBe(true);
    expect(cast.gameplay.powerLab?.activeLeap?.visualTheme).toBe("phoenix");
    expect(cast.gameplay.abilityCooldowns[moveId] ?? 0).toBe(0);

    let charging = cast.gameplay;
    for (let tick = 0; tick < 75; tick += 1) {
      charging = stepGameplayLoop(
        charging,
        HOME,
        false,
        1 / 60,
        collision.resolveCollision,
        () => 0.99,
        undefined,
        collision,
        undefined,
        { x: 1, y: 0 },
      ).gameplay;
    }

    const chargedLeap = charging.powerLab?.activeLeap;
    expect(chargedLeap?.chargeRatio).toBe(1);
    expect(chargedLeap?.peakHeight ?? 0).toBeGreaterThan(10);
    const impactX = chargedLeap?.impactPoint?.x ?? HOME.x + 12;
    const slideEndX = chargedLeap?.to.x ?? impactX + 6;
    expect(slideEndX).toBeGreaterThan(impactX + 2);
    // Position an enemy inside the forward slide path to verify sweep hit + burn.
    const targetEnemy = charging.enemies[0]!;
    let flying: GameplayState = {
      ...charging,
      enemies: [
        {
          ...targetEnemy,
          id: "phoenix-target",
          position: { x: impactX + 1.5, y: HOME.y },
        },
      ],
      powerLab: releaseActiveLeap(charging.powerLab),
    };

    let maxHeight = 0;
    let maxShake = 0;
    let sawLaunchCue = false;
    let sawLandCue = false;
    let sawImpactBurst = false;
    let sawPhoenixCrash = false;
    for (let tick = 0; tick < 95; tick += 1) {
      const step = stepGameplayLoop(
        flying,
        flying.powerLab?.activeLeap?.from ?? HOME,
        false,
        1 / 60,
        collision.resolveCollision,
        () => 0.99,
        undefined,
        collision,
      );
      flying = step.gameplay;
      const leap = flying.powerLab?.activeLeap;
      if (leap?.active && !leap.charging) {
        maxHeight = Math.max(maxHeight, leap.height);
      }
      maxShake = Math.max(maxShake, flying.screenShakeIntensity);
      if (step.events.includes("evo-phoenix-launch")) sawLaunchCue = true;
      if (step.events.includes("evo-phoenix-land")) sawLandCue = true;
      if (
        flying.activeEffects.some(
          (fx) =>
            fx.id.startsWith("phoenix-impact-") &&
            fx.visualParticleSlot === "evo-phoenix-impact-burst",
        )
      ) {
        sawImpactBurst = true;
      }
      if (
        flying.activeEffects.some(
          (fx) =>
            fx.id.startsWith("phoenix-crash-") &&
            fx.visualParticleSlot === "evo-phoenix",
        )
      ) {
        sawPhoenixCrash = true;
      }
      if (!flying.powerLab?.activeLeap?.active && sawPhoenixCrash) break;
    }

    expect(maxHeight).toBeGreaterThan(10.5);
    expect(maxShake).toBeGreaterThanOrEqual(15);
    expect(sawLaunchCue).toBe(true);
    expect(sawLandCue).toBe(true);
    expect(sawImpactBurst).toBe(true);
    expect(sawPhoenixCrash).toBe(true);
    expect(flying.abilityCooldowns[moveId] ?? 0).toBeGreaterThan(2);
    // Takeoff Wisp (1) + full-charge landing Wisps (4) = full 5 orbiting Wisps
    expect(flying.evolutionRuntime?.echoes).toHaveLength(5);
    // Every burning trail patch starts STRICTLY at the center of the impact circle (`impactX`) forward!
    const trailHazards = flying.groundHazards.filter(
      (h) => h.visualParticleSlot === "evo-phoenix-fire-trail",
    );
    expect(trailHazards.length).toBeGreaterThanOrEqual(4);
    expect(trailHazards[0]?.durationSeconds).toBeCloseTo(3.5, 2);
    expect(trailHazards.every((h) => h.position.x >= impactX - 0.15)).toBe(
      true,
    );
    // Must not set `trailGroupId` (which hijacks rendering into the boss ribbon renderer)
    expect(trailHazards.every((h) => !h.trailGroupId)).toBe(true);
    // Enemy along the forward slide took damage + burn
    const hitTarget = flying.enemies.find((e) => e.id === "phoenix-target");
    expect(hitTarget?.health ?? DUMMY_HEALTH).toBeLessThan(DUMMY_HEALTH);
    expect(hitTarget?.burnRemainingSeconds ?? 0).toBeGreaterThan(0);

    // Quick-tap flight plants 1 takeoff + 1 landing Wisp (2 total)
    const tapCast = castEquippedMovementAbility(
      game,
      actor,
      { x: 1, y: 0 },
      world,
    );
    let tapFlying: GameplayState = {
      ...tapCast.gameplay,
      powerLab: releaseActiveLeap(tapCast.gameplay.powerLab),
    };
    for (let tick = 0; tick < 80; tick += 1) {
      tapFlying = stepGameplayLoop(
        tapFlying,
        tapFlying.powerLab?.activeLeap?.from ?? HOME,
        false,
        1 / 60,
        collision.resolveCollision,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
      if (!tapFlying.powerLab?.activeLeap?.active) break;
    }
    expect(tapFlying.evolutionRuntime?.echoes).toHaveLength(2);
  });

  test("Phoenix Ascendant Phoenix Barrage spawns large orbiting feathers that consume Wisps to heal and return to orbit when enemies die", () => {
    const { game: baseGame } = stage("ember-phoenix", 30, 1);
    const maxHp = baseGame.stats.maxHealth;
    let gameWithWisps: GameplayState = {
      ...baseGame,
      enemies: [],
    };
    // Plant 3 orbiting Ember Wisps before casting Phoenix Barrage
    for (let i = 0; i < 3; i += 1) {
      gameWithWisps = plantEcho(gameWithWisps, "ember", {
        x: HOME.x + 1.5,
        y: HOME.y,
      });
    }
    const cast = castEquippedAbility(
      gameWithWisps,
      1,
      HOME,
      { x: 1, y: 0 },
      999,
      undefined,
      () => 0.99,
    );
    expect(cast.manaSpent).toBeGreaterThan(0);
    expect(cast.gameplay.evolutionRuntime?.echoes ?? []).toHaveLength(0);

    // Step forward briefly so cast + echo beats fire and accumulate playerHealAmount
    let afterSpawn = cast.gameplay;
    let totalHeal = 0;
    for (let tick = 0; tick < 12; tick += 1) {
      const step = stepGameplayLoop(
        afterSpawn,
        HOME,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      );
      afterSpawn = step.gameplay;
      totalHeal += step.playerHealAmount;
    }
    const feathers = afterSpawn.playerProjectiles.filter(
      (p) => p.visualSlot === "evo-phoenix-feather",
    );
    // 4 base feathers + 3 Wisp feathers = 7 large orbiting burning feathers
    expect(feathers).toHaveLength(7);
    expect(feathers[0]?.radius ?? 0).toBeGreaterThanOrEqual(0.7);
    expect(feathers[0]?.maxLifetimeSeconds).toBeCloseTo(8, 1);
    // 3 Wisps * 3.5% max HP healed
    expect(totalHeal).toBeGreaterThanOrEqual(Math.floor(maxHp * 0.035) * 3 - 2);

    // Spawn a fragile enemy so feathers chase out, kill it, and return to orbit around the player
    const fragileEnemy = {
      ...baseGame.enemies[0]!,
      health: 1,
      id: "fragile-prey",
      maxHealth: 1,
      position: { x: HOME.x + 5.5, y: HOME.y },
    };
    let hunting: GameplayState = {
      ...afterSpawn,
      enemies: [fragileEnemy],
    };
    hunting = advance(hunting, 1.4);
    expect(
      hunting.enemies.find((e) => e.id === "fragile-prey"),
    ).toBeUndefined();
    const returningFeathers = hunting.playerProjectiles.filter(
      (p) => p.visualSlot === "evo-phoenix-feather",
    );
    // Feathers persist and return to orbit instead of vanishing after killing the enemy
    expect(returningFeathers).toHaveLength(7);
    expect(returningFeathers.every((p) => p.isOrbitWaiting)).toBe(true);
  });

  test("Solar Sovereign Solar Wheel becomes a fast fire tornado pulling enemies in, and Newborn Sun rapidly grows and consumes Wisps into a burning ring", () => {
    const { actor, game: baseGame } = stage("ember-sovereign", 30, 1);
    const moveDef = baseGame.equippedMovementAbility;
    expect(resolveMovementAbilityIconUrl(moveDef)).toBe(
      "/the-wanderers/movement/evolution/ember-sovereign.png?v=1",
    );
    const preloaded = preloadEvolutionSkillArt([
      baseGame.equippedAbilities[1]?.id,
      moveDef?.id,
    ]);
    expect(preloaded).toContain("evo-solar-wheel-tornado");
    expect(preloaded).toContain("evo-sun");
    expect(preloaded).toContain("evo-cataclysm-scorch");
    expect(preloaded).toContain("evo-cinder");

    // 1. Solar Wheel pulls a nearby enemy inward while spinning quickly forward
    const enemy = {
      ...baseGame.enemies[0]!,
      health: DUMMY_HEALTH,
      id: "sw-target",
      maxHealth: DUMMY_HEALTH,
      position: { x: HOME.x + 1.8, y: HOME.y + 2.7 },
      stunRemainingSeconds: 60,
    };
    const castMove = castEquippedMovementAbility(
      { ...baseGame, enemies: [enemy] },
      actor,
      { x: 1, y: 0 },
      world,
    );
    const activeCy = castMove.gameplay.powerLab?.activeMovementEffects?.find(
      (fx) => fx.kind === "cyclone",
    );
    expect(activeCy?.kind).toBe("cyclone");
    const moveId = moveDef?.id ?? "evo-move-ember-sovereign";
    // Cooldown stays paused while Space is held
    expect(castMove.gameplay.abilityCooldowns[moveId] ?? 0).toBe(0);
    if (activeCy?.kind === "cyclone") {
      expect(activeCy.visualTheme).toBe("solar-wheel");
      expect(activeCy.heldMode).toBe(true);
      expect(activeCy.maxHoldDurationSeconds).toBeGreaterThanOrEqual(3.5);
      expect(activeCy.pullRadius).toBeGreaterThan(activeCy.radius);
      expect(activeCy.pullStrength).toBeGreaterThan(0);
    }
    // Staying held keeps the tornado active beyond 0.44s, pulls enemies in, and ignites more Wisps over time
    const afterSpin = advance(castMove.gameplay, 1.55);
    expect(
      afterSpin.powerLab?.activeMovementEffects?.some(
        (fx) => fx.kind === "cyclone" && fx.visualTheme === "solar-wheel",
      ),
    ).toBe(true);
    expect(afterSpin.abilityCooldowns[moveId] ?? 0).toBe(0);
    // 1 initial Wisp (0.22s) + 2 duration-scaled Wisps (0.65s, 1.30s) = 3 Wisps
    expect(
      afterSpin.evolutionRuntime?.echoes.length ?? 0,
    ).toBeGreaterThanOrEqual(3);
    const pulled = afterSpin.enemies.find((e) => e.id === "sw-target");
    expect(pulled).toBeDefined();
    // Enemy started at y + 2.7 and must be pulled closer to the tornado's y=0 path
    expect(Math.abs((pulled?.position.y ?? 99) - HOME.y)).toBeLessThan(2.5);

    // Releasing Space ends the tornado and starts its cooldown
    const releasedMove: GameplayState = {
      ...afterSpin,
      powerLab: releaseActiveCyclone(afterSpin.powerLab),
    };
    const afterRelease = advance(releasedMove, 0.05);
    expect(
      afterRelease.powerLab?.activeMovementEffects?.some(
        (fx) => fx.kind === "cyclone",
      ),
    ).toBe(false);
    expect(afterRelease.abilityCooldowns[moveId] ?? 0).toBeGreaterThan(2);

    // 2. Newborn Sun starts small, rapidly grows larger, lasts 4s, travels far, and consumes Wisps into a burning ring
    let withWisps = plantEcho(baseGame, "ember", HOME);
    withWisps = plantEcho(withWisps, "ember", HOME);
    withWisps = plantEcho(withWisps, "ember", HOME);
    expect(withWisps.evolutionRuntime?.echoes).toHaveLength(3);

    const castSun = castEquippedAbility(
      withWisps,
      1,
      HOME,
      { x: 1, y: 0 },
      999,
      undefined,
      () => 0.99,
    );
    const steppedStart = advance(castSun.gameplay, 1 / 60);
    expect(steppedStart.evolutionRuntime?.echoes).toHaveLength(0);
    const sunStart = steppedStart.groundHazards.find(
      (h) => h.visualParticleSlot === "evo-sun",
    );
    expect(sunStart).toBeDefined();
    expect(sunStart?.durationSeconds).toBeCloseTo(4.0, 2);
    expect(sunStart?.ringEchoCount).toBe(3);
    expect(sunStart?.radiusEase).toBe("rapid-grow");
    expect(sunStart?.scorchTrail).toBe(true);
    expect(sunStart?.originPosition).toBeDefined();
    const initialRadius = sunStart?.radius ?? 0;
    const initialX = sunStart?.position.x ?? HOME.x;

    // By 2.5s the sun has rapidly swollen to giant size and traveled far across the arena
    const steppedFar = advance(steppedStart, 2.5);
    const sunFar = steppedFar.groundHazards.find(
      (h) => h.visualParticleSlot === "evo-sun",
    );
    expect(sunFar).toBeDefined();
    expect(sunFar!.radius).toBeGreaterThan(initialRadius * 3.0);
    expect(sunFar!.position.x).toBeGreaterThan(initialX + 9.5);
    expect(sunFar!.burnRadiusMultiplier).toBeCloseTo(1.9, 2);

    // An enemy standing outside the core radius but inside the wide golden burn halo still gets burned
    const outerTargetY = sunFar!.position.y + sunFar!.radius * 1.45;
    const withOuterEnemy: GameplayState = {
      ...steppedFar,
      enemies: [
        {
          ...baseGame.enemies[0]!,
          burnDamagePerSecond: 0,
          burnRemainingSeconds: 0,
          health: DUMMY_HEALTH,
          id: "outer-burn-target",
          maxHealth: DUMMY_HEALTH,
          position: { x: sunFar!.position.x, y: outerTargetY },
          stunRemainingSeconds: 60,
        },
      ],
    };
    const afterOuterTick = advance(withOuterEnemy, 0.35);
    const outerBurned = afterOuterTick.enemies.find(
      (e) => e.id === "outer-burn-target",
    );
    expect(outerBurned?.burnRemainingSeconds ?? 0).toBeGreaterThan(0);
  });

  test("Cinder Witchking Bluefire Curse instantly turns orbiting Wisps into burning skulls", () => {
    const { game } = stage("ember-hellfire", 30, 0);
    let seeded: GameplayState = game;
    for (let i = 0; i < 3; i += 1) {
      seeded = plantEcho(seeded, "ember", HOME);
    }
    expect(seeded.evolutionRuntime?.echoes ?? []).toHaveLength(3);

    const cast = castEquippedAbility(seeded, 1, HOME, { x: 1, y: 0 }, 999);
    expect(cast.manaSpent).toBeGreaterThan(0);
    expect(cast.gameplay.evolutionRuntime?.echoes ?? []).toHaveLength(0);

    const stepped = stepGameplayLoop(
      cast.gameplay,
      HOME,
      false,
      1 / 60,
      collision.resolveCollision,
      () => 0.99,
      undefined,
      collision,
    ).gameplay;

    const skulls = stepped.companions.filter(
      (c) => c.archetypeId === "bluefire-skull",
    );
    expect(skulls).toHaveLength(3);
    expect(skulls[0]?.combatRole).toBe("ranged");
    expect(skulls[0]?.remainingLifetimeSeconds).toBeCloseTo(7, 1);
    expect(skulls[0]?.visualSet?.id).toBe(
      "the-wanderers-companion-bluefire-skull",
    );
    expect(stepped.playerProjectiles).toHaveLength(0);
  });

  test("Starfall Striker E crashes 5 stars into cracked craters that persist for 10s, explodes burning fragments, drops extra stars per consumed Wisp, and preloads all bespoke VFX", () => {
    const slots = preloadEvolutionSkillArt([
      "evo-class-ember-meteor",
      "evo-move-ember-meteor",
    ]);
    expect(slots).toContain("evo-starfall-comet");
    expect(slots).toContain("evo-starfall-crater");
    expect(slots).toContain("evo-starfall-star");

    const { game } = stage("ember-meteor", 30, 1);
    const cast = castEquippedAbility(game, 1, HOME, { x: 1, y: 0 }, 999);
    // Advance mid-barrage to verify burning star-fragment projectiles erupt on impact.
    let sim = cast.gameplay;
    let sawImpactBurningFrag = false;
    for (let i = 0; i < 28; i += 1) {
      sim = advance(sim, 0.05);
      if (
        sim.playerProjectiles.some(
          (p) =>
            p.visualSlot === "evo-starfall-comet" &&
            p.statusEffects?.some((s) => s.kind === "burn"),
        )
      ) {
        sawImpactBurningFrag = true;
      }
    }
    expect(sawImpactBurningFrag).toBe(true);
    const after = sim;

    const stars = after.evolutionRuntime?.fallenStars ?? [];
    expect(stars).toHaveLength(5);
    expect(stars[0]?.durationSeconds).toBe(10);
    // Stars fan out across a wide constellation with zero overlapping craters.
    let maxPairDist = 0;
    let minPairDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < stars.length; i += 1) {
      for (let j = i + 1; j < stars.length; j += 1) {
        const a = stars[i];
        const b = stars[j];
        if (!a || !b) continue;
        const d = Math.hypot(
          a.position.x - b.position.x,
          a.position.y - b.position.y,
        );
        maxPairDist = Math.max(maxPairDist, d);
        minPairDist = Math.min(minPairDist, d);
      }
    }
    expect(maxPairDist).toBeGreaterThan(6.5);
    expect(minPairDist).toBeGreaterThanOrEqual(3.2);
    expect(
      after.activeEffects.some(
        (fx) => fx.visualParticleSlot === "evo-starfall-crater",
      ),
    ).toBe(true);

    // Stars fade out and expire cleanly after 10s.
    const expired = advance(after, 10.5);
    expect(expired.evolutionRuntime?.fallenStars ?? []).toHaveLength(0);

    // Consuming 2 orbiting Wisps drops 2 extra crashing stars (5 + 2 = 7) and trims cooldown.
    let withWisps = plantEcho(game, "ember", HOME);
    withWisps = plantEcho(withWisps, "ember", HOME);
    const wispCast = castEquippedAbility(
      withWisps,
      1,
      HOME,
      { x: 1, y: 0 },
      999,
    );
    expect(wispCast.gameplay.evolutionRuntime?.echoes ?? []).toHaveLength(0);
    expect(
      wispCast.gameplay.abilityCooldowns["evo-class-ember-meteor"],
    ).toBeCloseTo(3.3, 2);
    const afterWisps = advance(wispCast.gameplay, 1.5);
    expect(afterWisps.evolutionRuntime?.fallenStars ?? []).toHaveLength(7);
  });

  test("Starfall Striker Space hops to the nearest fallen star on a much reduced cooldown (0.4s)", () => {
    const { actor, game } = stage("ember-meteor", 30, 1);
    const moveAbility = buildClassMovementAbilityForEvolution(
      "ember",
      3,
      "ember-meteor",
    );
    expect(moveAbility).toBeDefined();
    let state = setEquippedMovementAbility(game, moveAbility!);
    // Drop 5 stars near the enemy ahead of the player
    const castE = castEquippedAbility(state, 1, HOME, { x: 1, y: 0 }, 999);
    state = advance(castE.gameplay, 1.4);
    const stars = state.evolutionRuntime?.fallenStars ?? [];
    expect(stars.length).toBeGreaterThanOrEqual(2);

    const hopped = castEquippedMovementAbility(
      state,
      actor,
      { x: 1, y: 0 },
      world,
    );
    expect(hopped.castSucceeded).toBe(true);
    expect(hopped.gameplay.abilityCooldowns[moveAbility!.id]).toBeCloseTo(
      0.4,
      2,
    );
    expect(hopped.gameplay.evolutionRuntime?.starfallHop?.phase).toBe(
      "hopping",
    );
    expect(hopped.gameplay.evolutionRuntime?.starfallHop?.calledNewStar).toBe(
      false,
    );

    const targetStarPos = hopped.gameplay.evolutionRuntime?.starfallHop?.target;
    expect(targetStarPos).toBeDefined();

    // Advance through the hop flight until landing.
    let sim = hopped.gameplay;
    let pos = actor.position;
    const emitted: string[] = [];
    let sawStarFragments = false;
    let sawBurningFragment = false;
    for (let i = 0; i < 12; i += 1) {
      const stepped = stepGameplayLoop(
        sim,
        pos,
        false,
        0.05,
        collision.resolveCollision,
        () => 0.99,
        undefined,
        collision,
      );
      sim = stepped.gameplay;
      pos = stepped.playerPositionOverride ?? pos;
      emitted.push(...stepped.events);
      const frags = sim.playerProjectiles.filter(
        (p) => p.visualSlot === "evo-starfall-comet",
      );
      if (frags.length >= 6) {
        sawStarFragments = true;
      }
      if (frags.some((p) => p.statusEffects?.some((s) => s.kind === "burn"))) {
        sawBurningFragment = true;
      }
    }
    expect(emitted).toContain("evo-starfall-hop");
    expect(sawStarFragments).toBe(true);
    expect(sawBurningFragment).toBe(true);
    expect(sim.evolutionRuntime?.starfallHop).toBeUndefined();
    expect(
      Math.hypot(pos.x - targetStarPos!.x, pos.y - targetStarPos!.y),
    ).toBeLessThan(0.2);
    expect(
      (sim.evolutionRuntime?.echoes ?? []).filter(
        (e) => e.affinity === "ember",
      ),
    ).toHaveLength(1);
  });

  test("Starfall Striker Space without nearby stars calls one crashing down first then hops on a longer cooldown (2.2s)", () => {
    const { actor, game } = stage("ember-meteor", 30, 1);
    const moveAbility = buildClassMovementAbilityForEvolution(
      "ember",
      3,
      "ember-meteor",
    );
    expect(moveAbility).toBeDefined();
    const state = setEquippedMovementAbility(game, moveAbility!);
    const cast = castEquippedMovementAbility(
      state,
      actor,
      { x: 1, y: 0 },
      world,
    );
    expect(cast.castSucceeded).toBe(true);
    expect(cast.gameplay.abilityCooldowns[moveAbility!.id]).toBeCloseTo(2.2, 2);
    expect(cast.gameplay.evolutionRuntime?.starfallHop?.phase).toBe(
      "calling-star",
    );
    expect(cast.gameplay.evolutionRuntime?.starfallHop?.calledNewStar).toBe(
      true,
    );

    let sim = cast.gameplay;
    let pos = actor.position;
    const emitted: string[] = [];
    for (let i = 0; i < 20; i += 1) {
      const stepped = stepGameplayLoop(
        sim,
        pos,
        false,
        0.05,
        collision.resolveCollision,
        () => 0.99,
        undefined,
        collision,
      );
      sim = stepped.gameplay;
      pos = stepped.playerPositionOverride ?? pos;
      emitted.push(...stepped.events);
    }
    expect(emitted).toContain("evo-starfall-impact");
    expect(emitted).toContain("evo-starfall-hop");
    expect(sim.evolutionRuntime?.fallenStars).toHaveLength(1);
    expect(sim.evolutionRuntime?.starfallHop).toBeUndefined();
    expect(pos.x).toBeGreaterThan(HOME.x + 4.5);
    expect(
      (sim.evolutionRuntime?.echoes ?? []).filter(
        (e) => e.affinity === "ember",
      ),
    ).toHaveLength(2);
  });

  test("Starfall Striker Space hops to the fallen star closest to the cursor", () => {
    const { actor, game } = stage("ember-meteor", 30, 1);
    const moveAbility = buildClassMovementAbilityForEvolution(
      "ember",
      3,
      "ember-meteor",
    );
    expect(moveAbility).toBeDefined();
    const starNear = {
      craterSeed: 1,
      durationSeconds: 10,
      elapsedSeconds: 0.5,
      id: "star-near",
      position: { x: HOME.x + 3, y: HOME.y },
      pulseTimer: 0,
      radius: 0.92,
      remainingSeconds: 9.5,
      rotationRad: 0,
      scale: 1,
    };
    const starFar = {
      ...starNear,
      id: "star-far",
      position: { x: HOME.x + 7.5, y: HOME.y + 1.5 },
    };
    const state = setEquippedMovementAbility(
      {
        ...game,
        evolutionRuntime: {
          beats: [],
          echoes: [],
          fallenStars: [starNear, starFar],
          nextEchoId: 1,
        },
      },
      moveAbility!,
    );

    const aimedHop = castEquippedMovementAbility(
      state,
      actor,
      { x: 1, y: 0 },
      world,
      { cursorWorld: { x: HOME.x + 7.6, y: HOME.y + 1.4 } },
    );
    expect(aimedHop.castSucceeded).toBe(true);
    expect(aimedHop.gameplay.evolutionRuntime?.starfallHop?.starId).toBe(
      "star-far",
    );

    const fallbackHop = castEquippedMovementAbility(
      state,
      actor,
      { x: 1, y: 0 },
      world,
    );
    expect(fallbackHop.castSucceeded).toBe(true);
    expect(fallbackHop.gameplay.evolutionRuntime?.starfallHop?.starId).toBe(
      "star-near",
    );
  });
});

describe("Ember Archmage", () => {
  /** Returns a camera and canvas tracking sprite draws and saved alpha across frames. */
  function archmageCanvas() {
    const stack: number[] = [];
    let draws = 0;
    const mockCtx = {
      arc: () => undefined,
      beginPath: () => undefined,
      createRadialGradient: () => ({ addColorStop: () => undefined }),
      drawImage: () => {
        draws++;
      },
      ellipse: () => undefined,
      fill: () => undefined,
      fillStyle: "",
      globalAlpha: 1,
      lineCap: "butt",
      lineJoin: "miter",
      lineTo: () => undefined,
      lineWidth: 1,
      moveTo: () => undefined,
      restore: () => {
        mockCtx.globalAlpha = stack.pop() ?? Number.NaN;
      },
      rotate: () => undefined,
      save: () => {
        stack.push(mockCtx.globalAlpha);
      },
      scale: () => undefined,
      setLineDash: () => undefined,
      stroke: () => undefined,
      strokeStyle: "",
      translate: () => undefined,
    } as unknown as CanvasRenderingContext2D;
    const cam = {
      deadzoneHeight: 0,
      deadzoneWidth: 0,
      lerpX: 1,
      lerpY: 1,
      pixelsPerUnit: 52,
      roundPixels: false,
      x: HOME.x,
      y: HOME.y,
      zoom: 1,
    };
    return { cam, drawCount: () => draws, mockCtx, stack };
  }

  test("Ember Archmage Arcane Drift leaves pulsating burning fire zones at both takeoff and landing", () => {
    const requested: string[] = [];
    const cache = {
      getImage: (src: string) => {
        requested.push(src);
        return null;
      },
    } as never;
    const slots = preloadEvolutionSkillArt(
      ["evo-ability-ember-archmage", "evo-move-ember-archmage"],
      cache,
    );
    expect(slots).toContain("evo-archmage-pyre");
    expect(slots).toContain("evo-archmage-circle");
    expect(slots).toContain("evo-archmage-fireball");
    expect(slots).toContain("evo-archmage-burst");
    expect(requested.length).toBeGreaterThanOrEqual(4);
    expect(
      resolveMovementAbilityIconUrl(
        buildClassMovementAbilityForEvolution("ember", 3, "ember-archmage"),
      ),
    ).toContain("ember-archmage.png");

    const { actor, game } = stage("ember-archmage", 30, 1);
    const moveRes = castEquippedMovementAbility(
      game,
      actor,
      { x: 1, y: 0 },
      world,
    );
    expect(moveRes.castSucceeded).toBe(true);
    expect(moveRes.wanderer.position.x).toBeCloseTo(HOME.x + 7.2);

    let settled = moveRes.gameplay;
    for (let tick = 0; tick < 12; tick += 1) {
      settled = stepGameplayLoop(
        settled,
        moveRes.wanderer.position,
        false,
        1 / 60,
        undefined,
        () => 0.99,
        undefined,
        collision,
      ).gameplay;
    }
    const pyreZones = settled.groundHazards.filter(
      (h) => h.visualParticleSlot === "evo-archmage-pyre",
    );
    expect(pyreZones.length).toBe(2);
    const { mockCtx, cam, stack, drawCount } = archmageCanvas();
    const image = spyOn(wanderersMediaCache, "getImage").mockReturnValue({
      crossOrigin: null,
      naturalHeight: 512,
      naturalWidth: 512,
      onerror: null,
      onload: null,
      src: "pyre",
    });
    try {
      for (let frame = 1; frame <= 3; frame++) {
        drawGroundHazards(mockCtx, pyreZones, cam, 1280, 720, frame / 60);
        expect(drawCount()).toBe(frame * 2);
        expect(stack).toHaveLength(0);
        expect(mockCtx.globalAlpha).toBe(1);
      }
    } finally {
      image.mockRestore();
    }
    const [pyreA, pyreB] = pyreZones;
    expect(pyreA && pyreB).toBeTruthy();
    if (!pyreA || !pyreB) return;
    expect(
      Math.hypot(
        pyreA.position.x - pyreB.position.x,
        pyreA.position.y - pyreB.position.y,
      ),
    ).toBeGreaterThan(2.5);
    expect(settled.evolutionRuntime?.echoes.length).toBe(2);

    // An enemy standing on the departure pyre gets burned by the pulsating fire!
    const burningCheck = advance(settled, 1.0);
    const departureEnemy = burningCheck.enemies[0];
    expect((departureEnemy?.burnRemainingSeconds ?? 0) > 0).toBe(true);
  });

  test("Ember Archmage Arcane Firestorm consumes Wisps to rain more spinning fireballs faster and boost attack speed", () => {
    // Compare 0 Wisps vs 4 Wisps.
    const baseStage = stage("ember-archmage", 30, 5);
    const baseCast = castEquippedAbility(
      baseStage.game,
      1,
      HOME,
      { x: 1, y: 0 },
      999,
    );
    const baseStormState = advance(baseCast.gameplay, 0.12);
    const baseStorm = baseStormState.evolutionRuntime?.firestorms?.[0];
    expect(baseStorm).toBeDefined();
    expect(baseStorm?.consumedEchoCount).toBe(0);
    expect(baseStorm?.totalFireballs).toBe(16);
    expect(
      baseStormState.playerDefenseState.tempAttackSpeedRatio ?? 0,
    ).toBeCloseTo(0.15, 3);

    let wispGame = baseStage.game;
    for (let i = 0; i < 4; i += 1) {
      wispGame = plantEcho(wispGame, "ember", HOME);
    }
    const wispCast = castEquippedAbility(
      wispGame,
      1,
      HOME,
      { x: 1, y: 0 },
      999,
    );
    const wispStormState = advance(wispCast.gameplay, 0.12);
    const wispStorm = wispStormState.evolutionRuntime?.firestorms?.[0];
    expect(wispStorm).toBeDefined();
    expect(wispStorm?.consumedEchoCount).toBe(4);
    expect(wispStorm?.totalFireballs).toBe(36);
    expect(wispStorm!.fireIntervalSeconds).toBeLessThan(
      baseStorm!.fireIntervalSeconds,
    );
    expect(wispStorm!.radius).toBeGreaterThan(baseStorm!.radius);
    expect(wispStormState.evolutionRuntime?.echoes).toHaveLength(0);
    expect(
      wispStormState.playerDefenseState.tempAttackSpeedRatio ?? 0,
    ).toBeCloseTo(0.55, 3);
    expect(
      (wispStormState.playerDefenseState.tempAttackSpeedRemainingSeconds ?? 0) >
        3.5,
    ).toBe(true);

    // Spinning fireballs are actively plummeting down in flight and render cleanly.
    const midFlight = advance(wispStormState, 0.35);
    const stormMid = midFlight.evolutionRuntime?.firestorms?.[0];
    expect((stormMid?.meteors.length ?? 0) > 0).toBe(true);

    const { mockCtx, cam, stack } = archmageCanvas();
    drawArchmageFirestormsGround(
      mockCtx,
      midFlight.evolutionRuntime?.firestorms ?? [],
      cam,
      1280,
      720,
      1.2,
    );
    drawArchmageFirestormsOverhead(
      mockCtx,
      midFlight.evolutionRuntime?.firestorms ?? [],
      cam,
      1280,
      720,
      1.2,
    );
    expect(stack).toHaveLength(0);

    // Letting the storm run rains impacts that damage and burn enemies inside the wide radius.
    const afterStorm = advance(midFlight, 2.0);
    const totalDamage = afterStorm.enemies.reduce(
      (sum, e) => sum + (e.maxHealth - e.health),
      0,
    );
    expect(totalDamage).toBeGreaterThan(0);
    expect(
      afterStorm.enemies.some((e) => (e.burnRemainingSeconds ?? 0) > 0),
    ).toBe(true);
  });
});
