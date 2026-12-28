import { getEvolutionCompanionVisualSet } from "../data/companionVisualSet";
import type { AffinityPath } from "../data/regionContent";
import type { AbilityEffect } from "./abilities";
import { clamp, normalizeDir } from "./combatUtils";
import type { CompanionInstance } from "./companions";
import {
  applySproutEmpowerToStrike,
  DEFAULT_FROST_PYLON_SPEC,
  ECHO_EXPIRY_RADIUS,
  ECHO_EXPIRY_SCALE,
  ECHO_LIFETIME_SECONDS,
  type EvolutionCue,
  type EvolutionSproutEmpower,
  type EvolutionStatus,
  type EvolutionStep,
  type EvolutionStrike,
  type EvolutionVfxSlot,
  evolutionPotency,
  FROST_PYLON_MAX_LIFETIME_SECONDS,
  type FrostPylonSpec,
  findEvolutionSkillByAbilityId,
} from "./evolutionSkills";
import type { ProjectileModifier } from "./rangedProjectiles";

export { ECHO_LIFETIME_SECONDS, FROST_PYLON_MAX_LIFETIME_SECONDS };

import type {
  ActiveAttackEffect,
  DerivedCharacterStats,
  EnemyInstance,
  GameplayEvent,
  GameplayState,
} from "./gameplayTypes";
import type { MeleeStatusApplication } from "./meleeSkills";
import type { WanderersDomainEvent } from "./powerLab/types";
import {
  createExtendedProjectileState,
  type ExtendedProjectileBehavior,
} from "./projectileBehaviors";
import { pushBouldersWithCragRoll } from "./rangedProjectiles";
import {
  type ActiveObeliskForm,
  type ActiveRuneCitadel,
  createRuneCitadel,
  MAX_ACTIVE_CITADELS,
} from "./runeCitadel";
import type { GridPoint } from "./wandererSimulation";
import { computeDefenseScaledBarrier } from "./weaponGems/scaling";

/** Most Echoes that can exist at once. Planting another retires the oldest. */
export const MAX_ECHOES = 5;
/** Orbit radius in world units for Ember Fire Wisps circling the player. */
export const EMBER_WISP_ORBIT_RADIUS = 1.55;
/** Angular speed in radians per second for orbiting Ember Fire Wisps. */
export const EMBER_WISP_ORBIT_SPEED = 2.6;
/** World-unit trigger radius for dashing into a Frost Crystal Pylon. */
export const FROST_PYLON_DASH_TRIGGER_RADIUS = 1.45;
/** Brief warm-up before a newly planted Frost Crystal Pylon fires its first crystal bolt. */
const FROST_PYLON_INITIAL_FIRE_DELAY = 0.4;
/** Reach used to find the enemy a `target` step should track. */
const TARGET_REACH = 8.5;
/** Hard cap on queued steps, in case casts are spammed with cooldowns removed. */
const MAX_PENDING_BEATS = 420;

/** An orbiting Ember Wisp, floating Frost Crystal Pylon, or Earth Seed. */
export interface EvolutionEcho {
  affinity: AffinityPath;
  /** Seconds until a Frost Crystal Pylon fires its next automatic chilling crystal bolt. */
  fireCooldownSeconds?: number;
  /** Current Health of a Frost Crystal Pylon (drains when it auto-fires). */
  health?: number;
  id: string;
  /** Maximum Health of a Frost Crystal Pylon. */
  maxHealth?: number;
  /** Starting lifetime in seconds (used to render the countdown ring). */
  maxLifetimeSeconds?: number;
  /** Current orbit angle in radians around the player (used by Ember Wisps). */
  orbitAngle?: number;
  position: GridPoint;
  /** Optional Frost Crystal Pylon turret & dash-shatter tuning. */
  pylon?: FrostPylonSpec;
  remainingSeconds: number;
}

/** One-shot cue and burst (or persistent growing tree) played at a sprouted Seed when an empowered cast fires. */
export interface EvolutionSproutFx {
  color: string;
  cue: EvolutionCue;
  /** Optional override so the sprouted tree lives as long as the echo zone. */
  durationSeconds?: number;
  point: GridPoint;
  radius: number;
  vfx: EvolutionVfxSlot;
}

/** One queued skill step, already expanded from its pattern and repeats. */
export interface PendingEvolutionBeat {
  affinity: AffinityPath;
  aim: GridPoint;
  /** Resolved when the beat fires: a fixed point, the player or an enemy. */
  anchor: "point" | "self" | "target";
  castOrigin: GridPoint;
  color: string;
  cue?: EvolutionCue;
  delaySeconds: number;
  /** Fires at the nearest enemy instead of along the aim. */
  fromEcho: boolean;
  offset: GridPoint;
  onKill?: EvolutionStep["onKill"];
  point: GridPoint;
  /** Optional camera shake triggered when this beat fires. */
  shake?: EvolutionStep["shake"];
  /** Present on a single main-cast beat when a live Seed sprouted the cast. */
  sproutFx?: EvolutionSproutFx;
  strike: EvolutionStrike;
  vfx?: EvolutionVfxSlot;
}

/** Deferred arrival payload for variable-duration held movements (`bull-rush`, `holdToCharge` leaps/rolls). */
export interface PendingMovementArrival {
  affinity: AffinityPath;
  aim: GridPoint;
  color: string;
  steps: readonly EvolutionStep[];
}

/** Transient evolution skill state carried on `GameplayState`. */
export interface EvolutionRuntimeState {
  beats: PendingEvolutionBeat[];
  citadels?: ActiveRuneCitadel[];
  echoes: EvolutionEcho[];
  /** Previous simulation-tick player position used to detect dash paths through Frost Pylons. */
  lastPlayerPos?: GridPoint;
  nextEchoId: number;
  obeliskForm?: ActiveObeliskForm;
  pendingMovementArrival?: PendingMovementArrival;
}

const EMPTY_RUNTIME: EvolutionRuntimeState = {
  beats: [],
  echoes: [],
  nextEchoId: 1,
};

/** Shared effect executor supplied by the gameplay loop. */
export type EvolutionEffectExecutor = (
  gameplay: GameplayState,
  effect: AbilityEffect,
  origin: GridPoint,
  aim: GridPoint,
) => {
  events: GameplayEvent[];
  gameplay: GameplayState;
  playerHealAmount: number;
};

const ECHO_LOOK: Record<
  AffinityPath,
  {
    color: string;
    plantCue: EvolutionCue;
    popCue: EvolutionCue;
    vfx: EvolutionVfxSlot;
  }
> = {
  ember: {
    color: "#f97316",
    plantCue: "evo-cinder-plant",
    popCue: "evo-cinder-pop",
    vfx: "evo-meteor",
  },
  frost: {
    color: "#38bdf8",
    plantCue: "evo-crystal-plant",
    popCue: "evo-crystal-pop",
    vfx: "evo-frost-star",
  },
  verdant: {
    color: "#22c55e",
    plantCue: "evo-seed-plant",
    popCue: "evo-seed-bloom",
    vfx: "evo-roots",
  },
};

/**
 * Rotates a vector.
 * @param dir - Input vector
 * @param radians - Counter-clockwise angle
 * @returns Rotated vector
 */
function rotate(dir: GridPoint, radians: number): GridPoint {
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return { x: dir.x * cos - dir.y * sin, y: dir.x * sin + dir.y * cos };
}

/**
 * Finds the closest living enemy to a point.
 * @param enemies - Candidate enemies
 * @param point - Search origin
 * @param reach - Maximum distance
 * @returns Nearest enemy in reach, if any
 */
function nearestEnemy(
  enemies: readonly EnemyInstance[],
  point: GridPoint,
  reach: number,
): EnemyInstance | undefined {
  let best: EnemyInstance | undefined;
  let bestDistance = reach;
  for (const enemy of enemies) {
    if (enemy.health <= 0) continue;
    const distance = Math.hypot(
      enemy.position.x - point.x,
      enemy.position.y - point.y,
    );
    if (distance > bestDistance) continue;
    best = enemy;
    bestDistance = distance;
  }
  return best;
}

/**
 * Lists the offsets and aim directions of a step's pattern.
 * @param step - Authored step
 * @param aim - Normalized cast aim
 * @returns One entry per strike, in firing order
 */
function expandPattern(
  step: EvolutionStep,
  aim: GridPoint,
): Array<{ aim: GridPoint; delay: number; offset: GridPoint }> {
  const pattern = step.pattern;
  if (!pattern) return [{ aim, delay: 0, offset: { x: 0, y: 0 } }];
  const stagger = pattern.stagger ?? 0;
  if (pattern.kind === "line-fan") {
    const branches = Math.max(1, pattern.branches ?? 3);
    const spread = pattern.spreadRad ?? 1.04;
    const startDist = pattern.startDistance ?? 0;
    const entries: Array<{ aim: GridPoint; delay: number; offset: GridPoint }> =
      [];
    for (let b = 0; b < branches; b += 1) {
      const branchAngle =
        branches > 1 ? (b / (branches - 1) - 0.5) * spread : 0;
      const dir = rotate(aim, branchAngle);
      for (let index = 0; index < pattern.count; index += 1) {
        const reach = startDist + index * pattern.radius;
        entries.push({
          aim: dir,
          delay: index * stagger,
          offset: { x: dir.x * reach, y: dir.y * reach },
        });
      }
    }
    return entries;
  }
  return Array.from({ length: pattern.count }, (_, index) => {
    const delay = index * stagger;
    if (pattern.kind === "line") {
      const reach = index * pattern.radius;
      return { aim, delay, offset: { x: aim.x * reach, y: aim.y * reach } };
    }
    let angle = (index / pattern.count) * Math.PI * 2;
    if (pattern.kind === "fan") {
      const spread = pattern.spreadRad ?? 1.2;
      angle =
        pattern.count > 1 ? (index / (pattern.count - 1) - 0.5) * spread : 0;
    }
    const dir = rotate(aim, angle);
    return {
      aim: dir,
      delay,
      offset: { x: dir.x * pattern.radius, y: dir.y * pattern.radius },
    };
  });
}

/**
 * Resolves the world point checked for Seed-sprout empowerment at cast time.
 * @param sprout - Sprout config from the ability
 * @param steps - Authored skill steps (used to read the first `aim` reach)
 * @param origin - Cast origin
 * @param aim - Normalized cast aim
 * @param enemies - Live enemies for `target` anchoring
 * @returns Anchor point around which live Seeds are checked
 */
function resolveSproutAnchor(
  sprout: EvolutionSproutEmpower,
  steps: readonly EvolutionStep[],
  origin: GridPoint,
  aim: GridPoint,
  enemies: readonly EnemyInstance[],
): GridPoint {
  if (sprout.anchor === "cast") return origin;
  if (sprout.anchor === "aim") {
    const aimStep = steps.find((step) => step.at === "aim");
    const reach = aimStep?.distance ?? 0;
    return { x: origin.x + aim.x * reach, y: origin.y + aim.y * reach };
  }
  const ahead = { x: origin.x + aim.x * 3.5, y: origin.y + aim.y * 3.5 };
  return nearestEnemy(enemies, ahead, TARGET_REACH)?.position ?? ahead;
}

/**
 * Selects the nearest live matching-affinity Echo regardless of distance.
 * @param echoes - Active Echoes
 * @param affinity - Skill element
 * @param anchor - Anchor point used to break ties by proximity
 * @returns Nearest matching Echo, or `undefined` when none exist
 */
function findNearestSproutSeed(
  echoes: readonly EvolutionEcho[],
  affinity: AffinityPath,
  anchor: GridPoint,
): EvolutionEcho | undefined {
  let best: EvolutionEcho | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const echo of echoes) {
    if (echo.affinity !== affinity) continue;
    const distance = Math.hypot(
      echo.position.x - anchor.x,
      echo.position.y - anchor.y,
    );
    if (distance >= bestDistance) continue;
    best = echo;
    bestDistance = distance;
  }
  return best;
}

/**
 * Appends a one-shot visual burst at a sprouted Seed onto `activeEffects`.
 * @param gameplay - Current gameplay state
 * @param sproutFx - Sprout burst descriptor
 * @returns Updated gameplay state with the nova effect queued
 */
function appendSproutBurstEffect(
  gameplay: GameplayState,
  sproutFx: EvolutionSproutFx,
): GameplayState {
  const durationSeconds = sproutFx.durationSeconds ?? 0.55;
  const isPersistentTree = durationSeconds >= 1.2;
  const effect: ActiveAttackEffect = {
    affinity: "verdant",
    angle: 0,
    color: sproutFx.color,
    durationSeconds,
    id: `${isPersistentTree ? "sprout-tree" : "sprout-burst"}-${gameplay.nextEffectId}`,
    kind: "nova",
    origin: { ...sproutFx.point },
    radius: sproutFx.radius,
    remainingSeconds: durationSeconds,
    visualParticleSlot: sproutFx.vfx,
    visualSourceKey: "player-ability",
  };
  return {
    ...gameplay,
    activeEffects: [...gameplay.activeEffects, effect],
    nextEffectId: gameplay.nextEffectId + 1,
  };
}

/**
 * Returns the one-shot sprout FX for a beat, claiming it once for the main cast
 * and once per remote chain-sprouted Seed.
 * @param isEchoStep - Whether this step runs at remote `at: "echoes"` points
 * @param point - World position of this beat's Seed or cast point
 * @param pointIndex - Index of the Seed within `points`
 * @param color - Skill accent color
 * @param sprout - Active sprout config, if any
 * @param sproutFx - Primary sprout FX descriptor, if a trigger Seed sprouted
 * @param state - Mutable claim trackers for the current `queueEvolutionSteps` call
 * @returns One-shot sprout FX to attach to this beat, or `undefined`
 */
function claimBeatSproutFx(
  isEchoStep: boolean,
  point: GridPoint,
  pointIndex: number,
  color: string,
  sprout: EvolutionSproutEmpower | undefined,
  sproutFx: EvolutionSproutFx | undefined,
  state: { attachedPrimary: boolean; chainIndices: Set<number> },
): EvolutionSproutFx | undefined {
  if (!sprout || !sproutFx) return undefined;
  if (!isEchoStep && !state.attachedPrimary) {
    state.attachedPrimary = true;
    return sproutFx;
  }
  if (!isEchoStep || state.chainIndices.has(pointIndex)) return undefined;
  state.chainIndices.add(pointIndex);
  return {
    color,
    cue: sprout.cue,
    point: { ...point },
    radius: Math.max(1.8, Math.min(2.6, sprout.radius * 0.65)),
    vfx: sprout.vfx,
  };
}

/**
 * Queues every step of an evolution skill and spends the Echoes it uses.
 * When `sprout` is provided and at least one matching Echo is live, the
 * nearest Echo empowers all non-`echoes` steps once (capped once per cast).
 * If `sprout.sproutAllSeeds` is `true`, every live Echo (including the trigger
 * Seed) also runs `at: "echoes"`; otherwise only the remaining live Seeds
 * chain-sprout via `at: "echoes"`.
 * @param gameplay - State after the cast was accepted
 * @param steps - Authored skill steps
 * @param origin - Cast position
 * @param aimDir - Cast direction
 * @param affinity - Skill element
 * @param color - Skill accent color
 * @param sprout - Optional Seed-sprout empowerment config
 * @returns State with the steps queued, and how many Echoes were consumed
 */
export function queueEvolutionSteps(
  gameplay: GameplayState,
  steps: readonly EvolutionStep[],
  origin: GridPoint,
  aimDir: GridPoint,
  affinity: AffinityPath,
  color: string,
  sprout?: EvolutionSproutEmpower,
): { consumedEchoes: number; gameplay: GameplayState } {
  const runtime = gameplay.evolutionRuntime ?? EMPTY_RUNTIME;
  const aim =
    Math.hypot(aimDir.x, aimDir.y) > 0.01
      ? normalizeDir(aimDir)
      : { x: 1, y: 0 };
  const sproutSeed = sprout
    ? findNearestSproutSeed(
        runtime.echoes,
        affinity,
        resolveSproutAnchor(sprout, steps, origin, aim, gameplay.enemies),
      )
    : undefined;
  const sproutAllSeeds = Boolean(sprout?.sproutAllSeeds);
  const echoZoneStep = steps.find(
    (step) => step.at === "echoes" && step.strike.kind === "zone",
  );
  const echoZoneDuration =
    echoZoneStep?.strike.kind === "zone"
      ? echoZoneStep.strike.seconds
      : undefined;
  const echoZoneRadius =
    echoZoneStep?.strike.kind === "zone"
      ? echoZoneStep.strike.radius
      : undefined;
  const suppressPrimarySproutFx =
    sproutAllSeeds &&
    steps.some(
      (step) =>
        step.at === "echoes" &&
        step.strike.kind === "zone" &&
        Boolean(step.vfx),
    );
  const sproutFx: EvolutionSproutFx | undefined =
    sprout && sproutSeed && !suppressPrimarySproutFx
      ? {
          color,
          cue: sprout.cue,
          ...(echoZoneDuration !== undefined
            ? { durationSeconds: echoZoneDuration }
            : {}),
          point: { ...sproutSeed.position },
          radius:
            echoZoneRadius !== undefined
              ? echoZoneRadius
              : Math.max(1.8, Math.min(3.2, sprout.radius * 0.7)),
          vfx: sprout.vfx,
        }
      : undefined;
  const usesEchoes = steps.some((step) => step.at === "echoes");
  const echoCandidates = runtime.echoes.filter(
    (echo) =>
      echo.affinity === affinity &&
      (sproutAllSeeds || echo.id !== sproutSeed?.id),
  );
  const remoteSpent = usesEchoes ? echoCandidates : [];
  const beats: PendingEvolutionBeat[] = [];
  const sproutClaims = {
    attachedPrimary: false,
    chainIndices: new Set<number>(),
  };

  for (const step of steps) {
    const isEchoStep = step.at === "echoes";
    const reach = step.distance ?? 0;
    const castPoint =
      step.at === "aim"
        ? { x: origin.x + aim.x * reach, y: origin.y + aim.y * reach }
        : origin;
    const points = isEchoStep
      ? remoteSpent.map((echo) => echo.position)
      : [castPoint];
    const anchor =
      step.at === "self" || step.at === "target" ? step.at : "point";
    const repeats = step.repeat ?? { count: 1, every: 0 };
    const shouldEmpowerStep =
      Boolean(sprout && sproutSeed) &&
      (!isEchoStep || step.strike.kind === "mend");
    const strike =
      shouldEmpowerStep && sprout
        ? applySproutEmpowerToStrike(step.strike, sprout)
        : step.strike;
    for (const [pointIndex, point] of points.entries()) {
      const sourceEcho = isEchoStep ? remoteSpent[pointIndex] : undefined;
      for (const slot of expandPattern(step, aim)) {
        let beatAim = slot.aim;
        if (
          isEchoStep &&
          affinity === "ember" &&
          strike.kind === "zone" &&
          strike.drift &&
          sourceEcho
        ) {
          if (sourceEcho.orbitAngle !== undefined) {
            beatAim = {
              x: Math.cos(sourceEcho.orbitAngle),
              y: Math.sin(sourceEcho.orbitAngle),
            };
          } else if (
            Math.hypot(point.x - origin.x, point.y - origin.y) > 0.05
          ) {
            beatAim = normalizeDir({
              x: point.x - origin.x,
              y: point.y - origin.y,
            });
          }
        }
        for (let i = 0; i < repeats.count; i += 1) {
          const beatSproutFx = claimBeatSproutFx(
            isEchoStep,
            point,
            pointIndex,
            color,
            sprout,
            sproutFx,
            sproutClaims,
          );
          beats.push({
            affinity,
            aim: beatAim,
            anchor,
            castOrigin: isEchoStep ? { ...point } : { ...origin },
            color,
            cue: step.cue,
            delaySeconds: (step.delay ?? 0) + slot.delay + i * repeats.every,
            fromEcho: isEchoStep,
            offset: slot.offset,
            onKill: step.onKill,
            point: { ...point },
            ...(step.shake ? { shake: step.shake } : {}),
            ...(beatSproutFx ? { sproutFx: beatSproutFx } : {}),
            strike,
            vfx: step.vfx,
          });
        }
      }
    }
  }

  const spentIds = new Set(remoteSpent.map((echo) => echo.id));
  if (sproutSeed) spentIds.add(sproutSeed.id);
  return {
    consumedEchoes: spentIds.size,
    gameplay: {
      ...gameplay,
      evolutionRuntime: {
        ...runtime,
        beats: [...runtime.beats, ...beats].slice(-MAX_PENDING_BEATS),
        echoes: runtime.echoes.filter((echo) => !spentIds.has(echo.id)),
      },
    },
  };
}

/** Maximum corpse-eruption Royal Mycelium cascades queued inside a single step. */
export const MAX_MYCELIUM_CASCADES_PER_TICK = 4;

/** Minimum power ratio below which corpse cascades stop spawning. */
const MIN_MYCELIUM_CASCADE_POWER = 0.05;

/**
 * Queues a cascading Royal Mycelium eruption directly on top of a slain enemy's
 * corpse: an instant bloom burst, a sprawling poison court, and an expanding
 * ring of royal mushrooms that can keep infecting and cascading down the pack.
 * Each corpse eruption scales all damage, tick, status, and infection power by
 * `powerMultiplier` (`0.5` → `0.25` → `0.125`...) so chains never wipe the room.
 * @param gameplay - Current gameplay state
 * @param corpsePos - Position of the slain enemy
 * @param generationsRemaining - Remaining cascade generations (`<= 0` stops the chain)
 * @param spreadRadius - Reach for the cascaded infection to keep jumping
 * @param powerMultiplier - Power ratio relative to the original cast (defaults to `0.5`)
 * @returns Updated gameplay state with the corpse eruption queued
 */
export function queueMyceliumCorpseCascade(
  gameplay: GameplayState,
  corpsePos: GridPoint,
  generationsRemaining: number,
  spreadRadius = 4.8,
  powerMultiplier = 0.5,
): GameplayState {
  if (
    generationsRemaining <= 0 ||
    powerMultiplier < MIN_MYCELIUM_CASCADE_POWER
  ) {
    return gameplay;
  }
  const nextGen = generationsRemaining - 1;
  const poisonStatus: EvolutionStatus = {
    kind: "poison",
    power: 0.06 * powerMultiplier,
    seconds: 5,
  };
  const infect = {
    cascadePower: powerMultiplier,
    damagePerSecondRatio: 0.24 * powerMultiplier,
    generations: nextGen,
    seconds: 5.5,
    spreadRadius,
  };
  const steps: EvolutionStep[] = [
    {
      at: "cast",
      cue: "evo-seed-bloom",
      strike: {
        infect,
        kind: "burst",
        push: 0.55,
        radius: 2.3,
        scale: 0.55 * powerMultiplier,
        status: poisonStatus,
      },
      vfx: "evo-mycelium-bloom",
    },
    {
      at: "cast",
      cue: "evo-spores",
      strike: {
        every: 0.5,
        infect,
        kind: "zone",
        radius: 2.8,
        seconds: 3.6,
        status: poisonStatus,
        tick: 0.17 * powerMultiplier,
        zone: "poison",
      },
      vfx: "evo-mycelium-court",
    },
    {
      at: "cast",
      cue: "evo-seed-bloom",
      delay: 0.22,
      pattern: { count: 5, kind: "ring", radius: 2.6, stagger: 0.03 },
      strike: {
        infect,
        kind: "burst",
        push: 0.45,
        radius: 1.65,
        scale: 0.45 * powerMultiplier,
        status: poisonStatus,
      },
      vfx: "evo-mycelium-bloom",
    },
  ];
  const queued = queueEvolutionSteps(
    gameplay,
    steps,
    corpsePos,
    { x: 1, y: 0 },
    "verdant",
    "#c084fc",
  );
  return {
    ...queued.gameplay,
    screenShakeIntensity: Math.max(queued.gameplay.screenShakeIntensity, 5.5),
    screenShakeSeconds: Math.max(queued.gameplay.screenShakeSeconds, 0.2),
  };
}

/**
 * Starts a class ability's evolution behavior, if it has one.
 * @param gameplay - State before the cast
 * @param abilityId - Equipped ability ID
 * @param origin - Player position
 * @param aim - Aim direction
 * @param color - Skill accent color
 * @returns Queued state and cooldown refund, or `undefined` for other abilities
 */
export function castEvolutionAbility(
  gameplay: GameplayState,
  abilityId: string,
  origin: GridPoint,
  aim: GridPoint,
  color: string,
): { cooldownRefundSeconds: number; gameplay: GameplayState } | undefined {
  const skill = findEvolutionSkillByAbilityId(abilityId);
  if (!skill) return undefined;
  const { ability } = skill.pair;
  const queued = queueEvolutionSteps(
    gameplay,
    ability.steps,
    origin,
    aim,
    getSkillAffinity(skill.key),
    color,
    ability.sprout,
  );
  return {
    cooldownRefundSeconds:
      queued.consumedEchoes * (ability.cooldownPerEcho ?? 0),
    gameplay: queued.gameplay,
  };
}

/**
 * Reads the element from a skill key.
 * @param key - Skill key such as `ember-titan`
 * @returns Element affinity
 */
export function getSkillAffinity(key: string): AffinityPath {
  if (key.startsWith("ember")) return "ember";
  return key.startsWith("frost") ? "frost" : "verdant";
}

/**
 * Turns an authored status into a live one scaled to the player's Attack.
 * @param status - Authored status rider
 * @param stats - Current player stats
 * @param potency - Level-based skill potency
 * @returns Status with an absolute magnitude
 */
function scaleStatus(
  status: EvolutionStatus | undefined,
  stats: DerivedCharacterStats,
  potency: number,
): MeleeStatusApplication | undefined {
  if (!status) return undefined;
  const dealsDamage =
    status.kind === "burn" ||
    status.kind === "poison" ||
    status.kind === "bleed";
  return {
    durationSeconds: status.seconds,
    kind: status.kind,
    magnitude: dealsDamage
      ? Math.max(1, Math.round(stats.attackDamage * status.power * potency))
      : status.power,
  };
}

/**
 * Converts a strike into the shared ability effect that carries it out.
 * @param beat - Queued beat
 * @param stats - Current player stats
 * @param potency - Level-based skill potency
 * @returns Executable effect, or `null` when the runtime handles the strike itself
 */
function strikeToEffect(
  beat: PendingEvolutionBeat,
  stats: DerivedCharacterStats,
  potency: number,
): AbilityEffect | null {
  const { strike } = beat;
  switch (strike.kind) {
    case "burst":
      return {
        color: beat.color,
        damageScale: strike.scale * potency,
        fallbackPushDir: strike.pushFromCenter ? beat.aim : undefined,
        kind: "aoe-burst",
        knockbackDist: strike.push ?? 0.15,
        minOuterPushRadius: strike.minOuterPushRadius,
        ...(strike.infect
          ? {
              myceliumInfect: {
                ...(strike.infect.cascadePower !== undefined
                  ? { cascadePower: strike.infect.cascadePower }
                  : {}),
                damagePerSecond: Math.max(
                  1,
                  Math.round(
                    stats.attackDamage *
                      strike.infect.damagePerSecondRatio *
                      potency,
                  ),
                ),
                generations: strike.infect.generations,
                seconds: strike.infect.seconds,
                spreadRadius: strike.infect.spreadRadius,
              },
            }
          : {}),
        pushFromOrigin: strike.pushFromCenter ? beat.castOrigin : undefined,
        radius: strike.radius,
        singleSpriteScale: strike.singleSpriteScale,
        statusEffect: scaleStatus(strike.status, stats, potency),
        versus: strike.versus,
        visualSlot: beat.vfx,
      };
    case "zap":
      return {
        color: beat.color,
        damageScale: strike.scale * potency,
        kind: "lightning-zap",
        maxTargets: strike.targets,
        radius: strike.radius,
        statusEffect: scaleStatus(strike.status, stats, potency),
      };
    case "zone":
      return {
        color: beat.color,
        damagePerTick: Math.max(
          1,
          Math.round(stats.attackDamage * strike.tick * potency),
        ),
        driftDecelerates: strike.driftDecelerates,
        durationSeconds: strike.seconds,
        endRadiusRatio: strike.endRadiusRatio,
        followPlayer: strike.follow,
        kind: "ground-zone",
        ...(strike.infect
          ? {
              myceliumInfect: {
                ...(strike.infect.cascadePower !== undefined
                  ? { cascadePower: strike.infect.cascadePower }
                  : {}),
                damagePerSecond: Math.max(
                  1,
                  Math.round(
                    stats.attackDamage *
                      strike.infect.damagePerSecondRatio *
                      potency,
                  ),
                ),
                generations: strike.infect.generations,
                seconds: strike.infect.seconds,
                spreadRadius: strike.infect.spreadRadius,
              },
            }
          : {}),
        pullPerTick: strike.pull,
        radius: strike.radius,
        statusEffect: scaleStatus(strike.status, stats, potency),
        tickIntervalSeconds: strike.every,
        velocity: strike.drift
          ? { x: beat.aim.x * strike.drift, y: beat.aim.y * strike.drift }
          : undefined,
        visualSlot: beat.vfx,
        zoneKind: strike.zone,
      };
    case "volley":
      return { kind: "ranged-cast", modifiers: strike.modifiers };
    case "citadel":
      return {
        color: beat.color,
        damageScale: strike.scale * potency,
        fallbackPushDir: beat.aim,
        kind: "aoe-burst",
        knockbackDist: strike.push ?? 1.4,
        pushFromOrigin: beat.point,
        radius: strike.radius + 0.45,
        visualSlot: "evo-quake-crater",
      };
    case "ward":
      return {
        amount: Math.round(stats.maxHealth * strike.healthRatio),
        durationSeconds: strike.seconds,
        kind: "barrier",
      };
    case "haste":
      return {
        durationSeconds: strike.seconds,
        kind: "stat-buff",
        label: "Swift",
        moveSpeedRatio: strike.ratio,
      };
    case "clear-shots":
      return {
        barrierAmount: 0,
        kind: "denial-wave",
        knockbackDist: strike.push,
        radius: strike.radius,
      };
    default:
      return null;
  }
}

/**
 * Sets the damage and status strength of projectiles a volley just created.
 * @param before - State before the volley
 * @param after - State after the volley
 * @param scale - Damage per projectile as a ratio of Attack, including potency
 * @returns State with only the new projectiles adjusted
 */
function scaleVolley(
  before: GameplayState,
  after: GameplayState,
  scale: number,
  options?: {
    billiardLaunchSpeed?: number;
    boulderFriction?: number;
    eruptDurationSeconds?: number;
    explosionVfx?: EvolutionVfxSlot;
    extendedBehaviors?: readonly ExtendedProjectileBehavior[];
    knockbackMultiplier?: number;
    projectileRadius?: number;
    restAsBarrierSeconds?: number;
    spawnRingRadius?: number;
    stationarySeconds?: number;
    visualSlot?: EvolutionVfxSlot;
  },
): GameplayState {
  const known = new Set(before.playerProjectiles.map((shot) => shot.id));
  const { attackDamage } = after.stats;
  const damage = Math.max(1, Math.round(attackDamage * scale));
  const statusDamage = Math.max(1, Math.round(attackDamage * scale * 0.25));
  const ringRadius = options?.spawnRingRadius ?? 0;
  const eruptDuration = options?.eruptDurationSeconds ?? 0;
  const stationarySeconds = options?.stationarySeconds ?? 0;
  const boulderCastId =
    options?.billiardLaunchSpeed !== undefined && stationarySeconds <= 0
      ? `boulder-burst-${after.nextEffectId}`
      : undefined;
  return {
    ...after,
    // The caster is not holding a ranged weapon, so drop the in-hand sprite.
    activeEffects: after.activeEffects.filter(
      (effect) =>
        effect.kind !== "ranged-cast" ||
        before.activeEffects.some((entry) => entry.id === effect.id),
    ),
    playerProjectiles: after.playerProjectiles.map((shot) => {
      if (known.has(shot.id)) return shot;
      const offsetX = ringRadius > 0 ? Math.cos(shot.angle) * ringRadius : 0;
      const offsetY = ringRadius > 0 ? Math.sin(shot.angle) * ringRadius : 0;
      const position =
        ringRadius > 0
          ? { x: shot.position.x + offsetX, y: shot.position.y + offsetY }
          : shot.position;
      const centerPosition = shot.centerPosition
        ? ringRadius > 0
          ? {
              x: shot.centerPosition.x + offsetX,
              y: shot.centerPosition.y + offsetY,
            }
          : shot.centerPosition
        : ringRadius > 0
          ? { ...position }
          : undefined;
      return {
        ...shot,
        ...(options?.billiardLaunchSpeed !== undefined
          ? { billiardLaunchSpeed: options.billiardLaunchSpeed }
          : {}),
        ...(boulderCastId ? { boulderCastId } : {}),
        ...(options?.boulderFriction !== undefined
          ? {
              boulderFriction: options.boulderFriction,
              boulderSpinAngle: shot.angle,
            }
          : {}),
        ...(centerPosition ? { centerPosition } : {}),
        damage,
        ...(eruptDuration > 0 ||
        stationarySeconds > 0 ||
        (options?.boulderFriction ?? 0) > 0
          ? {
              eruptDurationSeconds:
                eruptDuration > 0 ? eruptDuration : undefined,
              maxLifetimeSeconds:
                stationarySeconds > 0
                  ? eruptDuration + stationarySeconds
                  : (options?.boulderFriction ?? 0) > 0
                    ? eruptDuration +
                      Math.max(4.0, 5.0 / (options?.boulderFriction ?? 1)) +
                      (options?.restAsBarrierSeconds ?? 0)
                    : shot.maxLifetimeSeconds + eruptDuration,
            }
          : {}),
        ...(stationarySeconds > 0
          ? {
              isStationaryBoulder: true,
              speed: 0,
              velocity: { x: 0, y: 0 },
            }
          : {}),
        ...(options?.knockbackMultiplier !== undefined
          ? { knockbackMultiplier: options.knockbackMultiplier }
          : {}),
        position,
        ...(options?.projectileRadius !== undefined
          ? { radius: options.projectileRadius }
          : {}),
        ...(options?.restAsBarrierSeconds !== undefined
          ? { restAsBarrierSeconds: options.restAsBarrierSeconds }
          : {}),
        statusEffects: shot.statusEffects?.map((status) =>
          status.kind === "chill"
            ? status
            : { ...status, magnitude: statusDamage },
        ),
        ...(options?.explosionVfx
          ? { explosionVisualSlot: options.explosionVfx }
          : {}),
        ...(options?.extendedBehaviors && options.extendedBehaviors.length > 0
          ? {
              extendedBehaviors: options.extendedBehaviors,
              extendedState: createExtendedProjectileState(
                options.extendedBehaviors,
                damage,
                options?.projectileRadius ?? shot.radius,
                shot.speed,
                shot.depth ?? 0,
                {
                  castId: shot.castId,
                  originEntityKind: shot.originEntityKind,
                  ownerActorId: shot.ownerActorId,
                },
              ),
              maxLifetimeSeconds: Math.max(
                shot.maxLifetimeSeconds,
                options.extendedBehaviors.find((b) => b.kind === "orbit-seeker")
                  ?.maxLifetimeSeconds ?? 0,
              ),
            }
          : {}),
        ...(options?.visualSlot ? { visualSlot: options.visualSlot } : {}),
      };
    }),
    rangedCooldownSeconds: before.rangedCooldownSeconds,
  };
}

/**
 * Computes the signed shortest angular delta from `from` to `to` in `[-π, π]`.
 * @param from - Starting angle in radians
 * @param to - Target angle in radians
 * @returns Shortest signed delta in radians
 */
function shortestAngleDelta(from: number, to: number): number {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/**
 * Computes an orbiting Ember Wisp's world position around an anchor point.
 * @param center - Anchor world position (player position)
 * @param angle - Orbit angle in radians
 * @returns World position on the orbit ring
 */
function emberWispPositionAt(center: GridPoint, angle: number): GridPoint {
  return {
    x: center.x + Math.cos(angle) * EMBER_WISP_ORBIT_RADIUS,
    y: center.y + Math.sin(angle) * EMBER_WISP_ORBIT_RADIUS,
  };
}

/**
 * Adds an Echo, retiring the oldest one when the cap is reached.
 * Ember Echoes ignite as floating Fire Wisps orbiting the player; Frost Echoes
 * hover as auto-firing Crystal Pylons; Earth Echoes rest as Seeds on the ground.
 * @param gameplay - Current state
 * @param affinity - Echo element
 * @param position - Anchor or resting world position
 * @param pylon - Optional Frost Crystal Pylon turret & dash-shatter tuning
 * @returns Updated state
 */
export function plantEcho(
  gameplay: GameplayState,
  affinity: AffinityPath,
  position: GridPoint,
  pylon?: FrostPylonSpec,
): GameplayState {
  const runtime = gameplay.evolutionRuntime ?? EMPTY_RUNTIME;
  const pylonMaxHealth = pylon?.maxHealth ?? DEFAULT_FROST_PYLON_SPEC.maxHealth;
  const pylonLifetime = Math.min(
    FROST_PYLON_MAX_LIFETIME_SECONDS,
    Math.max(1, pylon?.lifetimeSeconds ?? FROST_PYLON_MAX_LIFETIME_SECONDS),
  );
  const newEcho: EvolutionEcho = {
    affinity,
    id: `echo-${runtime.nextEchoId}`,
    position: { ...position },
    remainingSeconds:
      affinity === "frost" ? pylonLifetime : ECHO_LIFETIME_SECONDS,
    ...(affinity === "frost"
      ? {
          fireCooldownSeconds: FROST_PYLON_INITIAL_FIRE_DELAY,
          health: pylonMaxHealth,
          maxHealth: pylonMaxHealth,
          maxLifetimeSeconds: pylonLifetime,
          ...(pylon ? { pylon } : {}),
        }
      : {}),
  };
  const nextEchoes = [...runtime.echoes, newEcho].slice(-MAX_ECHOES);
  if (affinity !== "ember") {
    return {
      ...gameplay,
      evolutionRuntime: {
        ...runtime,
        echoes: nextEchoes,
        nextEchoId: runtime.nextEchoId + 1,
      },
    };
  }

  const emberEchoes = nextEchoes.filter((echo) => echo.affinity === "ember");
  const emberCount = emberEchoes.length;
  const baseAngle = emberEchoes[0]?.orbitAngle ?? 0;
  let emberIdx = 0;
  const positionedEchoes = nextEchoes.map((echo) => {
    if (echo.affinity !== "ember") return echo;
    const targetAngle = baseAngle + (emberIdx / emberCount) * Math.PI * 2;
    emberIdx += 1;
    if (echo.id === newEcho.id) {
      return {
        ...echo,
        orbitAngle: targetAngle,
        position: emberWispPositionAt(position, targetAngle),
      };
    }
    return echo.orbitAngle === undefined
      ? { ...echo, orbitAngle: targetAngle }
      : echo;
  });

  return {
    ...gameplay,
    evolutionRuntime: {
      ...runtime,
      echoes: positionedEchoes,
      nextEchoId: runtime.nextEchoId + 1,
    },
  };
}

/**
 * Makes the equipped movement skill ready again.
 * @param gameplay - Current state
 * @returns State with the movement cooldown cleared, or one charge restored
 */
function readyMovement(gameplay: GameplayState): GameplayState {
  const id = gameplay.equippedMovementAbility?.id;
  if (!id) return gameplay;
  const charge = gameplay.abilityCharges[id];
  if (!charge) {
    return {
      ...gameplay,
      abilityCooldowns: { ...gameplay.abilityCooldowns, [id]: 0 },
    };
  }
  return {
    ...gameplay,
    abilityCharges: {
      ...gameplay.abilityCharges,
      [id]: {
        ...charge,
        charges: Math.min(charge.maxCharges, charge.charges + 1),
      },
    },
  };
}

/** Radius in world units within which a dying enemy refreshes Space movement when Briar Guillotine is equipped. */
export const BRIAR_GUILLOTINE_NEARBY_KILL_RADIUS = 8;

/**
 * Checks whether Briar Guillotine (`evo-class-verdant-briar`) is equipped in any hotbar slot.
 * @param gameplay - Current gameplay state
 * @returns `true` if Briar Guillotine is equipped
 */
export function hasBriarGuillotineEquipped(gameplay: GameplayState): boolean {
  if (
    gameplay.equippedAbilities.some(
      (ability) => ability.id === "evo-class-verdant-briar",
    )
  ) {
    return true;
  }
  return Object.values(gameplay.equippedAbilitySlotMap ?? {}).some(
    (ability) => ability?.id === "evo-class-verdant-briar",
  );
}

/**
 * Refreshes the equipped Space movement cooldown whenever an enemy within
 * `BRIAR_GUILLOTINE_NEARBY_KILL_RADIUS` of the player dies while Briar
 * Guillotine is equipped.
 * @param previousEnemies - Enemies alive before the action or simulation tick
 * @param gameplay - Updated gameplay state after the action or simulation tick
 * @param playerPos - Current player world position
 * @returns Gameplay state with Space movement refreshed if a nearby enemy died
 */
export function applyBriarGuillotineNearbyKillRefresh(
  previousEnemies: readonly EnemyInstance[],
  gameplay: GameplayState,
  playerPos: GridPoint,
): GameplayState {
  if (!hasBriarGuillotineEquipped(gameplay)) return gameplay;
  if (!gameplay.equippedMovementAbility) return gameplay;
  if (previousEnemies.length <= gameplay.enemies.length) return gameplay;

  const survivors = new Set(gameplay.enemies.map((enemy) => enemy.id));
  const nearbySlain = previousEnemies.some((enemy) => {
    if (survivors.has(enemy.id)) return false;
    const dist = Math.hypot(
      enemy.position.x - playerPos.x,
      enemy.position.y - playerPos.y,
    );
    return dist <= BRIAR_GUILLOTINE_NEARBY_KILL_RADIUS;
  });
  if (!nearbySlain) return gameplay;
  return readyMovement(gameplay);
}

/**
 * Finds where a beat lands and which way it faces.
 * @param beat - Queued beat
 * @param gameplay - Current state
 * @param playerPos - Current player position
 * @returns World point and aim direction
 */
function resolveBeat(
  beat: PendingEvolutionBeat,
  gameplay: GameplayState,
  playerPos: GridPoint,
): { aim: GridPoint; point: GridPoint } {
  let base = beat.point;
  if (beat.anchor === "self") base = playerPos;
  if (beat.anchor === "target") {
    const ahead = {
      x: beat.castOrigin.x + beat.aim.x * 3.5,
      y: beat.castOrigin.y + beat.aim.y * 3.5,
    };
    base =
      nearestEnemy(gameplay.enemies, ahead, TARGET_REACH)?.position ?? ahead;
  }
  const point = { x: base.x + beat.offset.x, y: base.y + beat.offset.y };
  if (!beat.fromEcho || beat.strike.kind !== "volley") {
    return { aim: beat.aim, point };
  }
  const prey = nearestEnemy(gameplay.enemies, point, TARGET_REACH);
  if (!prey) return { aim: beat.aim, point };
  return {
    aim: normalizeDir({
      x: prey.position.x - point.x,
      y: prey.position.y - point.y,
    }),
    point,
  };
}

/**
 * Carries out one beat.
 * @param gameplay - Current state
 * @param beat - Beat that is due
 * @param playerPos - Current player position
 * @param execute - Shared effect executor
 * @returns Updated state, heal amount and events
 */
function fireBeat(
  gameplay: GameplayState,
  beat: PendingEvolutionBeat,
  playerPos: GridPoint,
  execute: EvolutionEffectExecutor,
  resolveCollision: (point: GridPoint) => GridPoint = (p) => p,
): { events: GameplayEvent[]; gameplay: GameplayState; heal: number } {
  const { aim, point } = resolveBeat(beat, gameplay, playerPos);
  const cue = beat.cue;
  const events: GameplayEvent[] = cue ? [cue] : [];
  let state = gameplay;
  if (beat.sproutFx && beat.sproutFx.cue !== cue) {
    events.push(beat.sproutFx.cue);
  }
  if (beat.sproutFx) {
    // When a remote echo zone or mini-citadel already spawns its own persistent
    // upright sprite/fortress, avoid stacking a duplicate one-shot burst on top.
    const echoZoneCarriesSprite =
      beat.fromEcho &&
      (beat.strike.kind === "zone" || beat.strike.kind === "citadel") &&
      Boolean(beat.vfx);
    if (!echoZoneCarriesSprite) {
      state = appendSproutBurstEffect(state, beat.sproutFx);
    }
  }
  const { strike } = beat;
  if (strike.kind === "summon") {
    const potency = evolutionPotency(state.level);
    const scaledStatus = scaleStatus(strike.status, state.stats, potency);
    const biteDamage = Math.max(
      1,
      Math.round(state.stats.attackDamage * strike.scale * potency),
    );
    const maxHealth = Math.max(40, Math.round(state.stats.maxHealth * 0.45));
    const visualSet = getEvolutionCompanionVisualSet(strike.archetypeId);
    const existingOthers = state.companions.filter(
      (comp) => comp.archetypeId !== strike.archetypeId,
    );
    const existingSame = state.companions.filter(
      (comp) => comp.archetypeId === strike.archetypeId,
    );
    const spawned: CompanionInstance[] = [];
    let nextEffectId = state.nextEffectId;
    const nextEffects = [...state.activeEffects];
    const spawnRing = strike.count > 1 ? 0.72 : 0;

    for (let i = 0; i < strike.count; i += 1) {
      const angle =
        Math.atan2(aim.y, aim.x) +
        (i * Math.PI * 2) / Math.max(1, strike.count);
      const spawnPos = resolveCollision({
        x: point.x + Math.cos(angle) * spawnRing,
        y: point.y + Math.sin(angle) * spawnRing,
      });
      const id = `comp-${strike.archetypeId}-${nextEffectId}`;
      nextEffectId += 1;
      spawned.push({
        accentColor: "#bef264",
        affinity: beat.affinity,
        archetypeId: strike.archetypeId,
        attackCooldownRemaining: 0.18 + i * 0.06,
        attackFlashSeconds: 0,
        attackStyle: "melee-bite",
        bodyColor: "#4d7c0f",
        buffs: [],
        combatRole: "melee",
        dismissOnDeath: true,
        facing: Math.cos(angle) >= 0 ? 1 : -1,
        health: maxHealth,
        id,
        isTemporary: true,
        maxLifetimeSeconds: strike.lifetimeSeconds,
        name: "Grove Leshy",
        ownerPlayerId: "player",
        position: spawnPos,
        radius: 0.46,
        rangedModifiers: [],
        remainingLifetimeSeconds: strike.lifetimeSeconds,
        reviveRemainingSeconds: 0,
        slotIndex: existingSame.length + i,
        stats: {
          aggroRadius: 11,
          attackCooldownSeconds: 0.72,
          attackDamage: biteDamage,
          attackRange: 1.45,
          critChance: 0.08,
          critMultiplier: 1.5,
          knockbackDistance: 0.25,
          maxHealth,
          moveSpeed: 5.8,
          reviveSeconds: 0,
        },
        statusEffects: scaledStatus ? [scaledStatus] : [],
        ...(visualSet ? { visualSet } : {}),
      });
      if (beat.vfx) {
        nextEffects.push({
          affinity: beat.affinity,
          angle: 0,
          color: beat.color,
          durationSeconds: 0.48,
          id: `evo-summon-${nextEffectId}`,
          kind: "nova",
          origin: { ...spawnPos },
          radius: 1.15,
          remainingSeconds: 0.48,
          visualParticleSlot: beat.vfx,
          visualSourceKey: "player-ability",
        });
        nextEffectId += 1;
      }
    }

    const cappedSame = [...existingSame, ...spawned].slice(-strike.maxActive);
    const reindexedCompanions = [...existingOthers, ...cappedSame].map(
      (comp, idx) =>
        comp.slotIndex === idx ? comp : { ...comp, slotIndex: idx },
    );
    return {
      events,
      gameplay: {
        ...state,
        activeEffects: nextEffects,
        companions: reindexedCompanions,
        nextEffectId,
      },
      heal: 0,
    };
  }
  if (strike.kind === "plant") {
    if (!cue) events.push(ECHO_LOOK[beat.affinity].plantCue);
    const safePoint = resolveCollision(point);
    return {
      events,
      gameplay: plantEcho(state, beat.affinity, safePoint, strike.pylon),
      heal: 0,
    };
  }
  if (strike.kind === "paint-line") {
    const effectId = `evo-line-${state.nextEffectId}`;
    return {
      events,
      gameplay: {
        ...state,
        activeEffects: [
          ...state.activeEffects,
          {
            affinity: beat.affinity,
            angle: Math.atan2(aim.y, aim.x),
            color: beat.color,
            durationSeconds: strike.seconds,
            id: effectId,
            kind: "nova",
            origin: { ...point },
            radius: strike.length,
            remainingSeconds: strike.seconds,
            singleSpriteScale: strike.width,
            visualParticleSlot: beat.vfx ?? "evo-tectonic-line",
            visualSourceKey: "player-ability",
          },
        ],
        nextEffectId: state.nextEffectId + 1,
      },
      heal: 0,
    };
  }
  if (strike.kind === "mend") {
    const nextState = beat.vfx
      ? appendSproutBurstEffect(state, {
          color: beat.color,
          cue: cue ?? "evo-seed-bloom",
          durationSeconds: 0.7,
          point,
          radius: 2.6,
          vfx: beat.vfx,
        })
      : state;
    return {
      events,
      gameplay: nextState,
      heal: Math.max(1, Math.round(state.stats.maxHealth * strike.healthRatio)),
    };
  }

  if (strike.kind === "obelisk-form") {
    const rawBarrier = Math.round(state.stats.maxHealth * strike.healthRatio);
    const scaledBarrier = computeDefenseScaledBarrier(rawBarrier, state.stats);
    const runtime = state.evolutionRuntime ?? EMPTY_RUNTIME;
    const obeliskForm: ActiveObeliskForm = {
      barrierAmount: scaledBarrier,
      barrierDurationSeconds: strike.shieldSeconds,
      durationSeconds: strike.seconds,
      elapsedSeconds: 0,
      position: { ...point },
      remainingSeconds: strike.seconds,
    };
    const nextState: GameplayState = {
      ...state,
      activeEffects: [
        ...state.activeEffects,
        {
          affinity: beat.affinity,
          angle: 0,
          color: beat.color,
          durationSeconds: 0.6,
          id: `obelisk-erupt-${state.nextEffectId}`,
          kind: "nova",
          origin: { ...point },
          radius: 3.6,
          remainingSeconds: 0.6,
          visualParticleSlot: "evo-quake-crater",
          visualSourceKey: "player-ability",
        },
      ],
      evolutionRuntime: {
        ...runtime,
        obeliskForm,
      },
      nextEffectId: state.nextEffectId + 1,
      playerInvulnSeconds: Math.max(state.playerInvulnSeconds, strike.seconds),
      screenShakeIntensity: Math.max(state.screenShakeIntensity, 0.45),
      screenShakeSeconds: Math.max(state.screenShakeSeconds, 0.18),
    };
    return { events, gameplay: nextState, heal: 0 };
  }
  const potency = evolutionPotency(state.level);
  if (strike.kind === "citadel") {
    const rawBarrier = Math.round(state.stats.maxHealth * strike.healthRatio);
    const scaledBarrier = computeDefenseScaledBarrier(rawBarrier, state.stats);
    const runtime = state.evolutionRuntime ?? EMPTY_RUNTIME;
    const citadel = createRuneCitadel({
      barrierAmount: scaledBarrier,
      barrierDurationSeconds: strike.barrierSeconds,
      center: point,
      durationSeconds: strike.seconds,
      id: `citadel-${state.nextEffectId}`,
      pillarCount: strike.pillarCount,
      playerPos,
      radius: strike.radius,
    });
    state = {
      ...state,
      evolutionRuntime: {
        ...runtime,
        citadels: [...(runtime.citadels ?? []), citadel].slice(
          -MAX_ACTIVE_CITADELS,
        ),
      },
      nextEffectId: state.nextEffectId + 1,
      playerBarrier: beat.fromEcho
        ? state.playerBarrier
        : {
            amount: Math.max(state.playerBarrier.amount, scaledBarrier),
            remainingSeconds: Math.max(
              state.playerBarrier.remainingSeconds,
              strike.barrierSeconds,
            ),
            thornsDamage: state.playerBarrier.thornsDamage,
          },
      screenShakeIntensity: Math.max(
        state.screenShakeIntensity,
        beat.fromEcho ? 0.35 : 0.55,
      ),
      screenShakeSeconds: Math.max(
        state.screenShakeSeconds,
        beat.fromEcho ? 0.16 : 0.24,
      ),
    };
    events.push("evo-obelisk");
  }
  const effect = strikeToEffect(beat, state.stats, potency);
  if (!effect) return { events, gameplay: state, heal: 0 };
  const result = execute(state, effect, point, aim);
  let next = result.gameplay;
  if (beat.shake) {
    next = {
      ...next,
      screenShakeIntensity: Math.max(
        next.screenShakeIntensity,
        beat.shake.intensity,
      ),
      screenShakeSeconds: Math.max(next.screenShakeSeconds, beat.shake.seconds),
    };
  }
  if (strike.kind === "volley") {
    next = scaleVolley(state, next, strike.scale * potency, {
      billiardLaunchSpeed: strike.billiardLaunchSpeed,
      boulderFriction: strike.boulderFriction,
      eruptDurationSeconds: strike.eruptDurationSeconds,
      explosionVfx: strike.explosionVfx,
      extendedBehaviors: strike.extendedBehaviors,
      knockbackMultiplier: strike.knockbackMultiplier,
      projectileRadius: strike.projectileRadius,
      restAsBarrierSeconds: strike.restAsBarrierSeconds,
      spawnRingRadius: strike.spawnRingRadius,
      stationarySeconds: strike.stationarySeconds,
      visualSlot: strike.visualSlot ?? beat.vfx,
    });
  } else {
    events.push(...result.events);
  }

  if (beat.onKill) {
    const survivors = new Set(next.enemies.map((enemy) => enemy.id));
    const slain = state.enemies.filter((enemy) => !survivors.has(enemy.id));
    if (beat.onKill === "plant") {
      for (const enemy of slain) {
        next = plantEcho(next, beat.affinity, enemy.position);
      }
    } else if (slain.length > 0) {
      next = readyMovement(next);
    }
  }
  return { events, gameplay: next, heal: result.playerHealAmount };
}

/**
 * Stores deferred arrival steps for a variable-duration held movement (`bull-rush`,
 * `holdToCharge` leap/roll) so Echoes, barriers, and landing bursts fire at the
 * exact touchdown coordinate rather than drifting on a fixed timer.
 * @param gameplay - Current gameplay state
 * @param arrival - Deferred arrival payload (or `undefined` to clear)
 * @returns Updated gameplay state
 */
export function setPendingMovementArrival(
  gameplay: GameplayState,
  arrival: PendingMovementArrival | undefined,
): GameplayState {
  const runtime = gameplay.evolutionRuntime ?? EMPTY_RUNTIME;
  return {
    ...gameplay,
    evolutionRuntime: {
      ...runtime,
      pendingMovementArrival: arrival,
    },
  };
}

/**
 * Resolves the active element affinity for an evolution movement event,
 * honoring cross-tier or custom movement loadouts without hardcoding `"verdant"`.
 */
function resolveMovementEventAffinity(gameplay: GameplayState): AffinityPath {
  const pending = gameplay.evolutionRuntime?.pendingMovementArrival;
  if (pending) return pending.affinity;
  const moveSkill = findEvolutionSkillByAbilityId(
    gameplay.equippedMovementAbility?.id,
  );
  if (moveSkill) return getSkillAffinity(moveSkill.key);
  return gameplay.affinityPath ?? "verdant";
}

/**
 * Flushes any deferred arrival steps stored on `evolutionRuntime.pendingMovementArrival`
 * at the actual touchdown/slam `origin`.
 */
function flushPendingMovementArrival(
  gameplay: GameplayState,
  origin: GridPoint,
): GameplayState {
  const pending = gameplay.evolutionRuntime?.pendingMovementArrival;
  if (!pending) return gameplay;
  const cleared = setPendingMovementArrival(gameplay, undefined);
  if (pending.steps.length === 0) return cleared;
  return queueEvolutionSteps(
    cleared,
    pending.steps,
    origin,
    pending.aim,
    pending.affinity,
    pending.color,
  ).gameplay;
}

/**
 * Applies evolution movement domain events (`airborne-launched`, `airborne-landed`,
 * `mycelium-seed-offshoot`, `roll-detonate`, `bull-rush-slam`) cleanly in one
 * element-agnostic place instead of scattering hardcoded `"verdant"` checks in
 * `stepGameplayLoop`.
 * @param gameplay - Gameplay state after stepping Power Lab movement
 * @param domainEvents - Domain events emitted during this tick
 * @returns Updated gameplay state and any emitted audio/gameplay cues
 */
export function applyEvolutionMovementEvents(
  gameplay: GameplayState,
  domainEvents: readonly WanderersDomainEvent[],
): { events: GameplayEvent[]; gameplay: GameplayState } {
  if (domainEvents.length === 0) {
    return { events: [], gameplay };
  }
  let nextGameplay = gameplay;
  const events: GameplayEvent[] = [];

  for (const ev of domainEvents) {
    const moveAffinity = resolveMovementEventAffinity(nextGameplay);
    if (
      ev.kind === "airborne-launched" &&
      ev.tags.includes("visual:monolith")
    ) {
      events.push("evo-monolith-launch");
    } else if (
      ev.kind === "airborne-landed" &&
      ev.tags.includes("visual:monolith")
    ) {
      const chargeRatio = Math.min(1, Math.max(0, ev.amount ?? 0));
      nextGameplay = setPendingMovementArrival(
        {
          ...nextGameplay,
          playerInvulnSeconds: Math.max(nextGameplay.playerInvulnSeconds, 0.18),
          screenShakeIntensity: Math.max(
            nextGameplay.screenShakeIntensity,
            9 + chargeRatio * 10,
          ),
          screenShakeSeconds: Math.max(
            nextGameplay.screenShakeSeconds,
            0.36 + chargeRatio * 0.28,
          ),
        },
        undefined,
      );
      nextGameplay = plantEcho(nextGameplay, moveAffinity, ev.origin);
      events.push("evo-monolith-crash");
    } else if (
      ev.kind === "airborne-landed" &&
      ev.tags.includes("movement:leap") &&
      nextGameplay.evolutionRuntime?.pendingMovementArrival
    ) {
      nextGameplay = {
        ...flushPendingMovementArrival(nextGameplay, ev.origin),
        playerInvulnSeconds: Math.max(nextGameplay.playerInvulnSeconds, 0.16),
      };
    } else if (
      ev.kind === "movement-executed" &&
      ev.tags.includes("mycelium-seed-offshoot")
    ) {
      nextGameplay = plantEcho(nextGameplay, moveAffinity, ev.origin);
      events.push("evo-seed-plant");
    } else if (
      ev.kind === "airborne-landed" &&
      ev.tags.includes("visual:mycelium")
    ) {
      nextGameplay = setPendingMovementArrival(
        {
          ...nextGameplay,
          playerInvulnSeconds: Math.max(nextGameplay.playerInvulnSeconds, 0.16),
          screenShakeIntensity: Math.max(
            nextGameplay.screenShakeIntensity,
            6.5,
          ),
          screenShakeSeconds: Math.max(nextGameplay.screenShakeSeconds, 0.24),
        },
        undefined,
      );
      nextGameplay = plantEcho(nextGameplay, moveAffinity, ev.origin);
      events.push("evo-seed-bloom");
    } else if (
      ev.kind === "movement-executed" &&
      ev.tags.includes("crag-detonate")
    ) {
      const chargeRatio = Math.min(1, Math.max(0, ev.amount ?? 0));
      const blastRadius = 2.8 + chargeRatio * 2.0;
      const blasted = pushBouldersWithCragRoll(
        nextGameplay.playerProjectiles,
        ev.origin,
        blastRadius,
        14 + chargeRatio * 6,
      );
      const blastEffects = blasted.clacks.map((pt, idx) => ({
        affinity: moveAffinity,
        angle: 0,
        color: "#fbbf24",
        durationSeconds: 0.32,
        id: `billiard-clack-${nextGameplay.nextEffectId + idx}`,
        kind: "nova" as const,
        origin: { ...pt },
        radius: 1.9,
        remainingSeconds: 0.32,
      }));
      nextGameplay = setPendingMovementArrival(
        {
          ...nextGameplay,
          activeEffects:
            blastEffects.length > 0
              ? [...nextGameplay.activeEffects, ...blastEffects]
              : nextGameplay.activeEffects,
          nextEffectId: nextGameplay.nextEffectId + blastEffects.length,
          playerInvulnSeconds: Math.max(nextGameplay.playerInvulnSeconds, 0.2),
          playerProjectiles: blasted.projectiles,
          screenShakeIntensity: Math.max(
            nextGameplay.screenShakeIntensity,
            8 + chargeRatio * 9,
          ),
          screenShakeSeconds: Math.max(
            nextGameplay.screenShakeSeconds,
            0.32 + chargeRatio * 0.24,
          ),
        },
        undefined,
      );
      nextGameplay = plantEcho(nextGameplay, moveAffinity, ev.origin);
      events.push("evo-crag-detonate");
    } else if (
      ev.kind === "movement-executed" &&
      ev.tags.includes("roll-detonate") &&
      nextGameplay.evolutionRuntime?.pendingMovementArrival
    ) {
      nextGameplay = {
        ...flushPendingMovementArrival(nextGameplay, ev.origin),
        playerInvulnSeconds: Math.max(nextGameplay.playerInvulnSeconds, 0.16),
      };
    } else if (
      ev.kind === "movement-executed" &&
      ev.tags.includes("bull-rush-slam") &&
      nextGameplay.evolutionRuntime?.pendingMovementArrival
    ) {
      nextGameplay = {
        ...flushPendingMovementArrival(nextGameplay, ev.origin),
        playerInvulnSeconds: Math.max(nextGameplay.playerInvulnSeconds, 0.16),
      };
    }
  }

  return { events, gameplay: nextGameplay };
}

/**
 * Shortest distance from a point to a line segment `segStart -> segEnd`.
 * @param point - World point to test
 * @param segStart - Segment start
 * @param segEnd - Segment end
 * @returns Euclidean distance in world units
 */
function pointToSegmentDistance(
  point: GridPoint,
  segStart: GridPoint,
  segEnd: GridPoint,
): number {
  const dx = segEnd.x - segStart.x;
  const dy = segEnd.y - segStart.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-6) {
    return Math.hypot(point.x - segStart.x, point.y - segStart.y);
  }
  const t = clamp(
    ((point.x - segStart.x) * dx + (point.y - segStart.y) * dy) / lenSq,
    0,
    1,
  );
  return Math.hypot(
    point.x - (segStart.x + dx * t),
    point.y - (segStart.y + dy * t),
  );
}

/**
 * Builds the 360-degree ice shard ring modifiers for a shattered Frost Pylon.
 * @param pylon - Optional pylon spec
 * @param forceHoming - Override homing flag for delayed astral echoes
 * @returns Projectile modifier list for one outward ice shard
 */
function buildFrostShatterShardModifiers(
  pylon?: FrostPylonSpec,
  forceHoming = false,
): ProjectileModifier[] {
  const chillSeconds =
    pylon?.boltChillSeconds ?? DEFAULT_FROST_PYLON_SPEC.boltChillSeconds;
  const chillSlow =
    pylon?.boltChillSlow ?? DEFAULT_FROST_PYLON_SPEC.boltChillSlow;
  const mods: ProjectileModifier[] = [
    { kind: "speed", multiplier: 1.45 },
    {
      effect: {
        durationSeconds: Math.max(3, chillSeconds),
        kind: "chill",
        magnitude: chillSlow,
      },
      kind: "status",
    },
  ];
  if (pylon?.shatterPierce && pylon.shatterPierce > 0) {
    mods.push({ bonusTargets: pylon.shatterPierce, kind: "pierce" });
  }
  if (forceHoming || pylon?.shatterHoming) {
    mods.push({ acquireRadius: 8.5, kind: "homing", turnRateRadPerSec: 6.5 });
  }
  return mods;
}

/**
 * Builds the radial ice-shard explosion + any signature downstream shatter
 * beats when the player dashes into a Frost Crystal Pylon.
 * @param echo - Detonated Frost Crystal Pylon
 * @returns Immediate (and optional delayed) beats to execute
 */
function buildFrostPylonShatterBeats(
  echo: EvolutionEcho,
): PendingEvolutionBeat[] {
  const pylon = echo.pylon;
  const shardCount = Math.max(
    4,
    pylon?.shatterShardCount ?? DEFAULT_FROST_PYLON_SPEC.shatterShardCount,
  );
  const shardScale =
    pylon?.shatterShardScale ?? DEFAULT_FROST_PYLON_SPEC.shatterShardScale;
  const shatterVfx = pylon?.shatterVfx ?? "evo-frost-star";
  const shardModifiers = buildFrostShatterShardModifiers(pylon);
  const beats: PendingEvolutionBeat[] = [];

  for (let i = 0; i < shardCount; i += 1) {
    const angle = (i / shardCount) * Math.PI * 2;
    const dir = { x: Math.cos(angle), y: Math.sin(angle) };
    beats.push({
      affinity: "frost",
      aim: dir,
      anchor: "point",
      castOrigin: echo.position,
      color: ECHO_LOOK.frost.color,
      cue: i === 0 ? "evo-crystal-pop" : undefined,
      delaySeconds: 0,
      fromEcho: false,
      offset: { x: dir.x * 0.25, y: dir.y * 0.25 },
      point: echo.position,
      strike: {
        kind: "volley",
        ...(pylon?.shatterKnockback !== undefined
          ? { knockbackMultiplier: pylon.shatterKnockback }
          : {}),
        modifiers: shardModifiers,
        projectileRadius: 0.26,
        scale: shardScale,
      },
      vfx: i === 0 ? shatterVfx : undefined,
    });
  }

  const extra = pylon?.extraShatter;
  if (!extra) return beats;

  if (extra.kind === "burst") {
    beats.push({
      affinity: "frost",
      aim: { x: 1, y: 0 },
      anchor: "point",
      castOrigin: echo.position,
      color: ECHO_LOOK.frost.color,
      delaySeconds: 0,
      fromEcho: false,
      offset: { x: 0, y: 0 },
      point: echo.position,
      strike: {
        kind: "burst",
        push: extra.push,
        radius: extra.radius,
        scale: extra.scale,
        status: extra.status,
        versus: extra.versus,
      },
      vfx: extra.vfx ?? shatterVfx,
    });
  } else if (extra.kind === "ward") {
    beats.push({
      affinity: "frost",
      aim: { x: 1, y: 0 },
      anchor: "self",
      castOrigin: echo.position,
      color: ECHO_LOOK.frost.color,
      delaySeconds: 0,
      fromEcho: false,
      offset: { x: 0, y: 0 },
      point: echo.position,
      strike: {
        healthRatio: extra.healthRatio,
        kind: "ward",
        seconds: extra.seconds,
      },
      vfx: extra.vfx,
    });
  } else if (extra.kind === "zone") {
    beats.push({
      affinity: "frost",
      aim: { x: 1, y: 0 },
      anchor: "point",
      castOrigin: echo.position,
      color: ECHO_LOOK.frost.color,
      delaySeconds: 0,
      fromEcho: false,
      offset: { x: 0, y: 0 },
      point: echo.position,
      strike: {
        every: extra.every,
        kind: "zone",
        pull: extra.pull,
        radius: extra.radius,
        seconds: extra.seconds,
        status: extra.status,
        tick: extra.tick,
        zone: "web",
      },
      vfx: extra.vfx ?? "evo-blizzard",
    });
  } else if (extra.kind === "aegis") {
    beats.push(
      {
        affinity: "frost",
        aim: { x: 1, y: 0 },
        anchor: "point",
        castOrigin: echo.position,
        color: ECHO_LOOK.frost.color,
        delaySeconds: 0,
        fromEcho: false,
        offset: { x: 0, y: 0 },
        point: echo.position,
        strike: {
          kind: "clear-shots",
          push: extra.clearPush,
          radius: extra.clearRadius,
        },
        vfx: extra.vfx ?? "evo-aegis",
      },
      {
        affinity: "frost",
        aim: { x: 1, y: 0 },
        anchor: "self",
        castOrigin: echo.position,
        color: ECHO_LOOK.frost.color,
        delaySeconds: 0,
        fromEcho: false,
        offset: { x: 0, y: 0 },
        point: echo.position,
        strike: { healthRatio: extra.healRatio, kind: "mend" },
      },
      {
        affinity: "frost",
        aim: { x: 1, y: 0 },
        anchor: "self",
        castOrigin: echo.position,
        color: ECHO_LOOK.frost.color,
        delaySeconds: 0,
        fromEcho: false,
        offset: { x: 0, y: 0 },
        point: echo.position,
        strike: {
          healthRatio: extra.wardRatio,
          kind: "ward",
          seconds: extra.wardSeconds,
        },
      },
    );
  } else if (extra.kind === "haste-wave") {
    beats.push(
      {
        affinity: "frost",
        aim: { x: 1, y: 0 },
        anchor: "point",
        castOrigin: echo.position,
        color: ECHO_LOOK.frost.color,
        delaySeconds: 0,
        fromEcho: false,
        offset: { x: 0, y: 0 },
        point: echo.position,
        strike: {
          kind: "burst",
          push: extra.push,
          radius: extra.radius,
          scale: extra.scale,
          status: extra.status,
        },
        vfx: extra.vfx ?? "evo-aurora",
      },
      {
        affinity: "frost",
        aim: { x: 1, y: 0 },
        anchor: "self",
        castOrigin: echo.position,
        color: ECHO_LOOK.frost.color,
        delaySeconds: 0,
        fromEcho: false,
        offset: { x: 0, y: 0 },
        point: echo.position,
        strike: {
          kind: "haste",
          ratio: extra.hasteRatio,
          seconds: extra.hasteSeconds,
        },
      },
    );
  } else if (extra.kind === "zap") {
    beats.push({
      affinity: "frost",
      aim: { x: 1, y: 0 },
      anchor: "point",
      castOrigin: echo.position,
      color: ECHO_LOOK.frost.color,
      delaySeconds: 0,
      fromEcho: false,
      offset: { x: 0, y: 0 },
      point: echo.position,
      strike: {
        kind: "zap",
        radius: extra.radius,
        scale: extra.scale,
        status: extra.status,
        targets: extra.targets,
      },
      vfx: extra.vfx ?? "evo-frost-star",
    });
  } else if (extra.kind === "echo-volley") {
    const echoMods = buildFrostShatterShardModifiers(
      pylon,
      Boolean(extra.homing),
    );
    for (let i = 0; i < extra.shardCount; i += 1) {
      const angle = ((i + 0.5) / extra.shardCount) * Math.PI * 2;
      const dir = { x: Math.cos(angle), y: Math.sin(angle) };
      beats.push({
        affinity: "frost",
        aim: dir,
        anchor: "point",
        castOrigin: echo.position,
        color: ECHO_LOOK.frost.color,
        cue: i === 0 ? "evo-aurora" : undefined,
        delaySeconds: extra.delaySeconds,
        fromEcho: false,
        offset: { x: dir.x * 0.25, y: dir.y * 0.25 },
        point: echo.position,
        strike: {
          kind: "volley",
          modifiers: echoMods,
          projectileRadius: 0.24,
          scale: extra.shardScale,
        },
        vfx: i === 0 ? (extra.vfx ?? "evo-frost-star") : undefined,
      });
    }
  }

  return beats;
}

/**
 * Builds one automatic chilling crystal projectile fired by a live Frost Pylon
 * toward the nearest enemy in range.
 * @param echo - Live Frost Crystal Pylon
 * @param targetPos - World position of the target enemy
 * @returns Immediate volley beat aimed at `targetPos`
 */
function buildFrostPylonAutoBoltBeat(
  echo: EvolutionEcho,
  targetPos: GridPoint,
): PendingEvolutionBeat {
  const pylon = echo.pylon;
  const chillSeconds =
    pylon?.boltChillSeconds ?? DEFAULT_FROST_PYLON_SPEC.boltChillSeconds;
  const chillSlow =
    pylon?.boltChillSlow ?? DEFAULT_FROST_PYLON_SPEC.boltChillSlow;
  const boltScale = pylon?.boltScale ?? DEFAULT_FROST_PYLON_SPEC.boltScale;
  const mods: ProjectileModifier[] = [
    { kind: "speed", multiplier: 1.4 },
    {
      effect: {
        durationSeconds: chillSeconds,
        kind: "chill",
        magnitude: chillSlow,
      },
      kind: "status",
    },
  ];
  if (pylon?.boltHoming) {
    mods.push({ acquireRadius: 9, kind: "homing", turnRateRadPerSec: 6.5 });
  }
  const aim = normalizeDir({
    x: targetPos.x - echo.position.x,
    y: targetPos.y - echo.position.y,
  });
  return {
    affinity: "frost",
    aim,
    anchor: "point",
    castOrigin: echo.position,
    color: ECHO_LOOK.frost.color,
    delaySeconds: 0,
    fromEcho: false,
    offset: { x: 0, y: 0 },
    point: echo.position,
    strike: {
      kind: "volley",
      modifiers: mods,
      projectileRadius: 0.22,
      scale: boltScale,
    },
  };
}

/**
 * Detonates any live Frost Crystal Pylons intersected by a player dash path
 * (`from -> to`), queueing their 360-degree ice shard explosions and
 * immediately resetting the player's equipped movement dash.
 * @param gameplay - Current gameplay state
 * @param from - Dash start position
 * @param to - Dash end position
 * @returns Number of pylons detonated and updated gameplay state
 */
export function detonateFrostPylonsAlongDash(
  gameplay: GameplayState,
  from: GridPoint,
  to: GridPoint,
): { detonatedCount: number; gameplay: GameplayState } {
  const runtime = gameplay.evolutionRuntime;
  if (!runtime || runtime.echoes.length === 0) {
    return { detonatedCount: 0, gameplay };
  }
  const surviving: EvolutionEcho[] = [];
  const detonated: EvolutionEcho[] = [];
  for (const echo of runtime.echoes) {
    if (
      echo.affinity === "frost" &&
      pointToSegmentDistance(echo.position, from, to) <=
        FROST_PYLON_DASH_TRIGGER_RADIUS
    ) {
      detonated.push(echo);
    } else {
      surviving.push(echo);
    }
  }
  if (detonated.length === 0) {
    return { detonatedCount: 0, gameplay };
  }
  const shatterBeats = detonated.flatMap((echo) =>
    buildFrostPylonShatterBeats(echo),
  );
  const resetTextId = gameplay.nextEffectId;
  let nextGameplay: GameplayState = {
    ...gameplay,
    evolutionRuntime: {
      ...runtime,
      beats: [...runtime.beats, ...shatterBeats].slice(0, MAX_PENDING_BEATS),
      echoes: surviving,
    },
    floatingTexts: [
      ...gameplay.floatingTexts,
      {
        color: "#7dd3fc",
        durationSeconds: 0.75,
        emphasis: "normal",
        id: `pylon-reset-${resetTextId}`,
        point: { x: to.x, y: to.y - 0.85 },
        remainingSeconds: 0.75,
        text: "DASH RESET!",
      },
    ],
    nextEffectId: resetTextId + 1,
    screenShakeIntensity: Math.max(gameplay.screenShakeIntensity, 3.8),
    screenShakeSeconds: Math.max(gameplay.screenShakeSeconds, 0.14),
  };
  nextGameplay = readyMovement(nextGameplay);
  return { detonatedCount: detonated.length, gameplay: nextGameplay };
}

/**
 * Advances queued skill steps and resting Echoes by one tick.
 * Also ticks Frost Crystal Pylon auto-firing bolts and dash-into-pylon
 * detonations + dash resets.
 * @param gameplay - Current state
 * @param dtSeconds - Elapsed seconds
 * @param playerPos - Current player position
 * @param execute - Shared effect executor
 * @param resolveCollision - Optional world collision clamp for spawned summons
 * @param isPlayerDashing - True while the player is dashing/evading/gliding
 * @returns Updated state, total heal, emitted events, and dodge-reset flag
 */
export function stepEvolutionRuntime(
  gameplay: GameplayState,
  dtSeconds: number,
  playerPos: GridPoint,
  execute: EvolutionEffectExecutor,
  resolveCollision: (point: GridPoint) => GridPoint = (p) => p,
  isPlayerDashing = false,
): {
  events: GameplayEvent[];
  gameplay: GameplayState;
  heal: number;
  resetDodgeCooldown: boolean;
} {
  let workingGameplay = gameplay;
  let resetDodgeCooldown = false;
  const initialRuntime = workingGameplay.evolutionRuntime;
  if (
    !initialRuntime ||
    (initialRuntime.beats.length === 0 && initialRuntime.echoes.length === 0)
  ) {
    return { events: [], gameplay, heal: 0, resetDodgeCooldown: false };
  }

  // Detonate any Frost Crystal Pylons the player dashed through this tick
  if (isPlayerDashing) {
    const dashResult = detonateFrostPylonsAlongDash(
      workingGameplay,
      initialRuntime.lastPlayerPos ?? playerPos,
      playerPos,
    );
    if (dashResult.detonatedCount > 0) {
      workingGameplay = dashResult.gameplay;
      resetDodgeCooldown = true;
    }
  }

  const runtime = workingGameplay.evolutionRuntime ?? initialRuntime;
  const dt = clamp(dtSeconds, 0, 0.25);
  const due: PendingEvolutionBeat[] = [];
  const waiting: PendingEvolutionBeat[] = [];
  for (const beat of runtime.beats) {
    const delaySeconds = beat.delaySeconds - dt;
    if (delaySeconds <= 0) due.push(beat);
    else waiting.push({ ...beat, delaySeconds });
  }

  const surviving: EvolutionEcho[] = [];
  for (const echo of runtime.echoes) {
    const remainingSeconds = echo.remainingSeconds - dt;
    if (remainingSeconds > 0) {
      if (echo.affinity === "frost") {
        let nextFireCooldown =
          (echo.fireCooldownSeconds ?? FROST_PYLON_INITIAL_FIRE_DELAY) - dt;
        const maxHealth =
          echo.maxHealth ??
          echo.pylon?.maxHealth ??
          DEFAULT_FROST_PYLON_SPEC.maxHealth;
        let nextHealth = echo.health ?? maxHealth;
        if (nextFireCooldown <= 0) {
          const fireRange =
            echo.pylon?.fireRange ?? DEFAULT_FROST_PYLON_SPEC.fireRange;
          const prey = nearestEnemy(
            workingGameplay.enemies,
            echo.position,
            fireRange,
          );
          if (prey) {
            due.push(buildFrostPylonAutoBoltBeat(echo, prey.position));
            const fireCost =
              echo.pylon?.fireHealthCost ??
              DEFAULT_FROST_PYLON_SPEC.fireHealthCost;
            nextHealth = Math.max(0, nextHealth - fireCost);
            nextFireCooldown =
              echo.pylon?.fireIntervalSeconds ??
              DEFAULT_FROST_PYLON_SPEC.fireIntervalSeconds;
          } else {
            nextFireCooldown = 0.15;
          }
        }
        if (nextHealth > 0) {
          surviving.push({
            ...echo,
            fireCooldownSeconds: nextFireCooldown,
            health: nextHealth,
            maxHealth,
            remainingSeconds,
          });
          continue;
        }
        // Pylon drained its HP to 0 by firing — fall through to pop/expire
      } else {
        surviving.push({ ...echo, remainingSeconds });
        continue;
      }
    }
    const look = ECHO_LOOK[echo.affinity];
    const expiryPos =
      echo.affinity === "ember"
        ? emberWispPositionAt(
            playerPos,
            (echo.orbitAngle ?? 0) + EMBER_WISP_ORBIT_SPEED * dt,
          )
        : echo.position;
    due.push({
      affinity: echo.affinity,
      aim: { x: 1, y: 0 },
      anchor: "point",
      castOrigin: expiryPos,
      color: look.color,
      cue: look.popCue,
      delaySeconds: 0,
      fromEcho: true,
      offset: { x: 0, y: 0 },
      point: expiryPos,
      strike: {
        kind: "burst",
        radius: ECHO_EXPIRY_RADIUS,
        scale: ECHO_EXPIRY_SCALE,
      },
      vfx: look.vfx,
    });
  }

  const emberSurviving = surviving.filter((echo) => echo.affinity === "ember");
  const emberCount = emberSurviving.length;
  const leadAngle =
    (emberSurviving[0]?.orbitAngle ?? 0) + EMBER_WISP_ORBIT_SPEED * dt;
  const ease = Math.min(1, dt * 8);
  let emberIdx = 0;
  const resting: EvolutionEcho[] = surviving.map((echo) => {
    if (echo.affinity !== "ember") return echo;
    const targetAngle = leadAngle + (emberIdx / emberCount) * Math.PI * 2;
    const nextAngle =
      emberIdx === 0 || echo.orbitAngle === undefined
        ? targetAngle
        : echo.orbitAngle +
          EMBER_WISP_ORBIT_SPEED * dt +
          shortestAngleDelta(
            echo.orbitAngle + EMBER_WISP_ORBIT_SPEED * dt,
            targetAngle,
          ) *
            ease;
    emberIdx += 1;
    return {
      ...echo,
      orbitAngle: nextAngle,
      position: emberWispPositionAt(playerPos, nextAngle),
    };
  });

  let next: GameplayState = {
    ...workingGameplay,
    evolutionRuntime: {
      ...runtime,
      beats: waiting,
      echoes: resting,
      lastPlayerPos: { ...playerPos },
    },
  };
  const events: GameplayEvent[] = [];
  let heal = 0;
  for (const beat of due) {
    const result = fireBeat(next, beat, playerPos, execute, resolveCollision);
    next = result.gameplay;
    heal += result.heal;
    events.push(...result.events);
  }
  return { events, gameplay: next, heal, resetDodgeCooldown };
}
