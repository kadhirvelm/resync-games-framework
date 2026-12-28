import { getEvolutionCompanionVisualSet } from "../data/companionVisualSet";
import type { AffinityPath } from "../data/regionContent";
import type { AbilityEffect, BluefireCurseConfig } from "./abilities";
import { clamp, normalizeDir } from "./combatUtils";
import type { CompanionInstance } from "./companions";
import {
  applySproutEmpowerToStrike,
  DEFAULT_FROST_PYLON_SPEC,
  ECHO_EXPIRY_RADIUS,
  ECHO_EXPIRY_SCALE,
  ECHO_LIFETIME_SECONDS,
  type EvolutionBluefireCurse,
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

import {
  type ActiveChainPhantom,
  pickChainPhantomTarget,
  stepChainPhantoms,
} from "./chainPhantoms";
import {
  type ActiveEvolutionAbilityCharge,
  aimEvolutionAbilityCharge,
  beginEvolutionAbilityCharge,
  cancelEvolutionAbilityCharge,
  computeEvolutionChargedShotStats,
  getEvolutionAbilityChargeSpec,
  releaseEvolutionAbilityCharge,
} from "./evolutionAbilityCharge";
import {
  type ActivePillarFormation,
  createPillarFormation,
  MAX_ACTIVE_PILLAR_FORMATIONS,
  stepPillarFormations,
} from "./pillarFormation";
import {
  type ActiveSkyBarrage,
  createSkyBarrage,
  MAX_ACTIVE_SKY_BARRAGES,
  stepSkyBarrages,
} from "./skyBarrage";

export {
  type ActiveEvolutionAbilityCharge,
  aimEvolutionAbilityCharge,
  beginEvolutionAbilityCharge,
  cancelEvolutionAbilityCharge,
  computeEvolutionChargedShotStats,
  getEvolutionAbilityChargeSpec,
  releaseEvolutionAbilityCharge,
};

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
import {
  type ActiveFallenStar,
  type ActiveStarfallHop,
  createFallenStar,
  FALLEN_STAR_DURATION_SECONDS,
  findNearestFallenStar,
  MAX_ACTIVE_FALLEN_STARS,
  STARFALL_CALL_DISTANCE,
  STARFALL_CALL_STAR_DROP_SECONDS,
  STARFALL_HOP_CALL_COOLDOWN_SECONDS,
  STARFALL_HOP_FLIGHT_SECONDS,
  STARFALL_HOP_REDUCED_COOLDOWN_SECONDS,
  STARFALL_MIN_SEPARATION,
  STARFALL_STAR_SEARCH_MAX_DIST,
  STARFALL_STAR_SEARCH_MIN_DIST,
  stepFallenStars,
} from "./starfallStars";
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
  /** Number of Echoes consumed at cast time (used by `fire-phantoms`). */
  consumedEchoCount?: number;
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
  /** Launch origin captured for directional swoops like Phoenix Flight. */
  from?: GridPoint;
  steps: readonly EvolutionStep[];
}

/** Active short burst recast window for manual `flicker-strike` (e.g. Wildfire Flash). */
export interface ActiveFlickerBurst {
  abilityId: string;
  color: string;
  cooldownSeconds: number;
  damageRatio: number;
  hopsRemaining: number;
  maxHopRange: number;
  maxHops: number;
  remainingSeconds: number;
  visitedEnemyIds: string[];
  windowSeconds: number;
}

/** A living miniature Wildfire Phantom hopping from enemy to enemy (backed by {@link ActiveChainPhantom}). */
export type ActiveFirePhantom = ActiveChainPhantom;

/** Transient evolution skill state carried on `GameplayState`. */
export interface EvolutionRuntimeState {
  activeCharge?: ActiveEvolutionAbilityCharge;
  basaltCrowns?: ActivePillarFormation[];
  beats: PendingEvolutionBeat[];
  citadels?: ActiveRuneCitadel[];
  echoes: EvolutionEcho[];
  fallenStars?: ActiveFallenStar[];
  firePhantoms?: ActiveFirePhantom[];
  firestorms?: ActiveSkyBarrage[];
  flickerBurst?: ActiveFlickerBurst;
  /** Previous simulation-tick player position used to detect dash paths through Frost Pylons. */
  lastPlayerPos?: GridPoint;
  nextEchoId: number;
  obeliskForm?: ActiveObeliskForm;
  pendingMovementArrival?: PendingMovementArrival;
  starfallHop?: ActiveStarfallHop;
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
 * @param consumedEchoes - Count of consumed Echoes scaling `extraCountPerEcho`
 * @returns One entry per strike, in firing order
 */
function expandPattern(
  step: EvolutionStep,
  aim: GridPoint,
  consumedEchoes = 0,
): Array<{ aim: GridPoint; delay: number; offset: GridPoint }> {
  const pattern = step.pattern;
  if (!pattern) return [{ aim, delay: 0, offset: { x: 0, y: 0 } }];
  const stagger = pattern.stagger ?? 0;
  const count =
    pattern.count +
    Math.max(0, consumedEchoes * (pattern.extraCountPerEcho ?? 0));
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
      for (let index = 0; index < count; index += 1) {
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
  return Array.from({ length: count }, (_, index) => {
    const delay = index * stagger;
    if (pattern.kind === "line") {
      const reach = index * pattern.radius;
      return { aim, delay, offset: { x: aim.x * reach, y: aim.y * reach } };
    }
    let angle = (index / count) * Math.PI * 2;
    if (pattern.kind === "fan") {
      const spread = pattern.spreadRad ?? 1.2;
      angle = count > 1 ? (index / (count - 1) - 0.5) * spread : 0;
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
 * Scales a `zone` or `haste` strike by the number of matching Echoes consumed
 * on cast.
 * @param strike - Authored strike definition
 * @param consumedCount - Number of live matching Echoes consumed into the cast
 * @returns Scaled strike, or the original strike when unchanged
 */
function applyConsumedEchoesToStrike(
  strike: EvolutionStrike,
  consumedCount: number,
): EvolutionStrike {
  if (consumedCount <= 0) {
    return strike;
  }
  if (strike.kind === "zone" && strike.consumeEchoes) {
    const {
      durationSecondsPerEcho,
      radiusPerEcho,
      statusPowerPerEcho = 0,
      tickPerEcho = 0,
    } = strike.consumeEchoes;
    return {
      ...strike,
      radius: strike.radius + consumedCount * radiusPerEcho,
      seconds: strike.seconds + consumedCount * durationSecondsPerEcho,
      status:
        strike.status && statusPowerPerEcho !== 0
          ? {
              ...strike.status,
              power: strike.status.power + consumedCount * statusPowerPerEcho,
            }
          : strike.status,
      tick: strike.tick + consumedCount * tickPerEcho,
    };
  }
  if (strike.kind === "haste" && strike.consumeEchoes) {
    const { durationSecondsPerEcho, ratioPerEcho } = strike.consumeEchoes;
    return {
      ...strike,
      ratio: strike.ratio + consumedCount * ratioPerEcho,
      seconds: strike.seconds + consumedCount * durationSecondsPerEcho,
    };
  }
  if (strike.kind === "volley" && strike.consumeEchoes) {
    const { radiusPerEcho, scalePerEcho } = strike.consumeEchoes;
    const extendedBehaviors = strike.extendedBehaviors?.map((beh) =>
      beh.kind === "delayed-explosion"
        ? {
            ...beh,
            radius: beh.radius + consumedCount * radiusPerEcho * 1.85,
          }
        : beh,
    );
    return {
      ...strike,
      ...(extendedBehaviors ? { extendedBehaviors } : {}),
      projectileRadius:
        (strike.projectileRadius ?? 0.45) + consumedCount * radiusPerEcho,
      scale: strike.scale + consumedCount * scalePerEcho,
    };
  }
  if (strike.kind === "pillar-formation") {
    return {
      ...strike,
      basePillars:
        strike.basePillars + consumedCount * strike.extraPillarsPerEcho,
    };
  }
  if (strike.kind === "ward" && strike.consumeEchoes) {
    const { durationSecondsPerEcho = 0, healthRatioPerEcho = 0 } =
      strike.consumeEchoes;
    return {
      ...strike,
      healthRatio: strike.healthRatio + consumedCount * healthRatioPerEcho,
      seconds: strike.seconds + consumedCount * durationSecondsPerEcho,
    };
  }
  return strike;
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
  const consumesEchoes = steps.some(
    (step) =>
      ((step.strike.kind === "zone" ||
        step.strike.kind === "haste" ||
        step.strike.kind === "volley" ||
        step.strike.kind === "ward") &&
        Boolean(step.strike.consumeEchoes)) ||
      step.strike.kind === "pillar-formation" ||
      step.strike.kind === "chain-phantoms" ||
      step.strike.kind === "sky-barrage" ||
      Boolean(step.pattern?.extraCountPerEcho),
  );
  const usesEchoes =
    steps.some((step) => step.at === "echoes") || consumesEchoes;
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
    const isEchoStarfall =
      isEchoStep &&
      step.strike.kind === "burst" &&
      Boolean(step.strike.plantBeacon);
    let anchor: "point" | "self" | "target" = "point";
    if (isEchoStarfall || step.at === "target") {
      anchor = "target";
    } else if (step.at === "self") {
      anchor = "self";
    }
    const repeats = step.repeat ?? { count: 1, every: 0 };
    const shouldEmpowerStep =
      Boolean(sprout && sproutSeed) &&
      (!isEchoStep || step.strike.kind === "mend");
    const baseStrike =
      shouldEmpowerStep && sprout
        ? applySproutEmpowerToStrike(step.strike, sprout)
        : step.strike;
    const strike = applyConsumedEchoesToStrike(baseStrike, remoteSpent.length);
    for (const [pointIndex, point] of points.entries()) {
      const sourceEcho = isEchoStep ? remoteSpent[pointIndex] : undefined;
      for (const slot of expandPattern(step, aim, remoteSpent.length)) {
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
          const spinAngle = (step.pattern?.spinRad ?? 0) * i;
          const beatOffset =
            spinAngle !== 0 ? rotate(slot.offset, spinAngle) : slot.offset;
          const spunAim =
            spinAngle !== 0 ? rotate(beatAim, spinAngle) : beatAim;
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
            aim: spunAim,
            anchor,
            castOrigin: isEchoStep ? { ...point } : { ...origin },
            color,
            ...(strike.kind === "chain-phantoms" ||
            strike.kind === "sky-barrage" ||
            (strike.kind === "zone" && Boolean(strike.consumeEchoes))
              ? { consumedEchoCount: remoteSpent.length }
              : {}),
            cue: step.cue,
            delaySeconds:
              (step.delay ?? 0) +
              slot.delay +
              i * repeats.every +
              (isEchoStarfall ? pointIndex * 0.15 : 0),
            fromEcho: isEchoStep,
            offset: beatOffset,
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
 * Scales an authored `EvolutionBluefireCurse` rider into runtime damage numbers.
 * @param curse - Authored blue-fire curse rider
 * @param stats - Current derived player stats
 * @param potency - Level-based evolution skill potency
 * @returns Runtime `BluefireCurseConfig` scaled from Attack
 */
function scaleBluefireCurse(
  curse: EvolutionBluefireCurse,
  stats: DerivedCharacterStats,
  potency: number,
): BluefireCurseConfig {
  return {
    damagePerSecond: Math.max(
      1,
      Math.round(stats.attackDamage * curse.damagePerSecondRatio * potency),
    ),
    generations: curse.generations,
    maxSkulls: curse.maxSkulls,
    seconds: curse.seconds,
    skullBoltDamage: Math.max(
      1,
      Math.round(stats.attackDamage * curse.skullBoltScale * potency),
    ),
    skullLifetimeSeconds: curse.skullLifetimeSeconds,
    spreadRadius: curse.spreadRadius,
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
        ...(strike.deathCurse
          ? {
              bluefireCurse: scaleBluefireCurse(
                strike.deathCurse,
                stats,
                potency,
              ),
            }
          : {}),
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
        ...(strike.burnRadiusMultiplier !== undefined
          ? { burnRadiusMultiplier: strike.burnRadiusMultiplier }
          : {}),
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
        ...(strike.radiusEase ? { radiusEase: strike.radiusEase } : {}),
        ...(beat.consumedEchoCount && beat.consumedEchoCount > 0
          ? { ringEchoCount: beat.consumedEchoCount }
          : {}),
        ...(strike.scorchTrail ? { scorchTrail: strike.scorchTrail } : {}),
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
    bluefireCurse?: BluefireCurseConfig;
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
        ...(options?.bluefireCurse
          ? { bluefireCurse: options.bluefireCurse }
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
  const clearedBurst = gameplay.evolutionRuntime?.flickerBurst
    ? {
        ...gameplay.evolutionRuntime,
        flickerBurst: undefined,
      }
    : gameplay.evolutionRuntime;
  const charge = gameplay.abilityCharges[id];
  if (!charge) {
    return {
      ...gameplay,
      abilityCooldowns: { ...gameplay.abilityCooldowns, [id]: 0 },
      ...(clearedBurst !== gameplay.evolutionRuntime
        ? { evolutionRuntime: clearedBurst }
        : {}),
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
    ...(clearedBurst !== gameplay.evolutionRuntime
      ? { evolutionRuntime: clearedBurst }
      : {}),
  };
}

/**
 * Stores or clears the active manual `flicker-strike` burst recast window.
 * @param gameplay - Current gameplay state
 * @param burst - Active burst state, or `undefined` to clear
 * @returns Updated gameplay state
 */
export function setActiveFlickerBurst(
  gameplay: GameplayState,
  burst: ActiveFlickerBurst | undefined,
): GameplayState {
  const runtime = gameplay.evolutionRuntime ?? EMPTY_RUNTIME;
  return {
    ...gameplay,
    evolutionRuntime: {
      ...runtime,
      flickerBurst: burst,
    },
  };
}

/** Seconds a Wildfire Phantom lingers searching for another enemy before fizzling out. */

/**
 * Steps all living chain-hopping phantoms via the reusable {@link stepChainPhantoms}
 * foundation, resolving bounce damage, stacking status, kill-reset rewards, and retire VFX.
 */
function stepActiveFirePhantoms(
  gameplay: GameplayState,
  dt: number,
  playerPos: GridPoint,
  execute: EvolutionEffectExecutor,
  _resolveCollision: (point: GridPoint) => GridPoint,
): { events: GameplayEvent[]; gameplay: GameplayState; heal: number } {
  const initialPhantoms = gameplay.evolutionRuntime?.firePhantoms;
  if (!initialPhantoms || initialPhantoms.length === 0) {
    return { events: [], gameplay, heal: 0 };
  }

  const stepped = stepChainPhantoms(
    initialPhantoms,
    dt,
    playerPos,
    gameplay.enemies,
  );
  let state = gameplay;
  let heal = 0;
  let playedPopThisTick = false;
  const events: GameplayEvent[] = [];

  for (const hit of stepped.hits) {
    const potency = evolutionPotency(state.level);
    const statusMag = Math.max(
      1,
      Math.round(state.stats.attackDamage * hit.statusStackRatio * potency),
    );
    const beforeIds = new Set(state.enemies.map((e) => e.id));
    const strikeRes = execute(
      state,
      {
        color: hit.color,
        damageScale: hit.damageScale * potency,
        kind: "aoe-burst",
        knockbackDist: 0.22,
        radius: 0.72,
        statusEffect: {
          durationSeconds: hit.statusSeconds,
          kind: hit.statusKind,
          magnitude: statusMag,
          stack: true,
        },
        targetEnemyId: hit.targetEnemyId,
      },
      hit.position,
      { x: hit.facing, y: 0 },
    );
    state = strikeRes.gameplay;
    heal += strikeRes.playerHealAmount;
    events.push(...strikeRes.events);
    if (!playedPopThisTick) {
      events.push(hit.hitCue);
      playedPopThisTick = true;
    }
    if (hit.onKill === "reset-movement") {
      const afterIds = new Set(state.enemies.map((e) => e.id));
      const killed = [...beforeIds].some((id) => !afterIds.has(id));
      if (killed) {
        state = readyMovement(state);
      }
    }
  }

  let nextEffectId = state.nextEffectId;
  const addedEffects: ActiveAttackEffect[] = stepped.pops.map((pop) => ({
    affinity: pop.affinity,
    angle: 0,
    color: pop.color,
    durationSeconds: pop.durationSeconds,
    id: `phantom-${pop.reason}-${nextEffectId++}`,
    kind: "nova",
    origin: pop.position,
    radius: pop.radius,
    remainingSeconds: pop.durationSeconds,
    visualParticleSlot: pop.vfx,
  }));

  const runtime = state.evolutionRuntime ?? EMPTY_RUNTIME;
  return {
    events,
    gameplay: {
      ...state,
      activeEffects:
        addedEffects.length > 0
          ? [...state.activeEffects, ...addedEffects]
          : state.activeEffects,
      evolutionRuntime: {
        ...runtime,
        firePhantoms:
          stepped.phantoms.length > 0 ? stepped.phantoms : undefined,
      },
      nextEffectId,
    },
    heal,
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
  if (!gameplay.equippedMovementAbility) return gameplay;
  if (previousEnemies.length <= gameplay.enemies.length) return gameplay;

  const survivors = new Set(gameplay.enemies.map((enemy) => enemy.id));
  // Wildfire Flash resets both cooldown and hop count on any kill
  if (gameplay.equippedMovementAbility.id === "evo-move-ember-blitz") {
    const anySlain = previousEnemies.some((enemy) => !survivors.has(enemy.id));
    if (anySlain) return readyMovement(gameplay);
  }
  if (!hasBriarGuillotineEquipped(gameplay)) return gameplay;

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
  if (strike.kind === "chain-phantoms") {
    const runtime = state.evolutionRuntime ?? EMPTY_RUNTIME;
    const count =
      strike.baseCount + (beat.consumedEchoCount ?? 0) * strike.extraPerEcho;
    const existing = runtime.firePhantoms ?? [];
    const spawned: ActiveFirePhantom[] = [];
    const claimedCounts = new Map<string, number>();
    let nextId = runtime.nextEchoId;
    const vfx = beat.vfx ?? "evo-wildfire-phantom";
    const popVfx = strike.popVfx ?? "evo-cinder";
    const baseAngle = Math.atan2(aim.y, aim.x);

    for (let i = 0; i < count; i += 1) {
      const fanAngle =
        baseAngle + ((i - (count - 1) / 2) * Math.PI * 2) / Math.max(3, count);
      const target = pickChainPhantomTarget(
        state.enemies,
        point,
        strike.searchRadius,
        undefined,
        claimedCounts,
      );
      if (target) {
        claimedCounts.set(target.id, (claimedCounts.get(target.id) ?? 0) + 1);
      }
      const fallbackSpot = resolveCollision({
        x: point.x + Math.cos(fanAngle) * 2.1,
        y: point.y + Math.sin(fanAngle) * 1.65,
      });
      const hopTo = target ? { ...target.position } : fallbackSpot;
      const dist = Math.hypot(hopTo.x - point.x, hopTo.y - point.y);
      spawned.push({
        affinity: beat.affinity,
        burnSeconds: strike.statusSeconds,
        burnStackRatio: strike.statusStackRatio,
        color: beat.color,
        damageScale: strike.scale,
        facing: hopTo.x >= point.x ? 1 : -1,
        hitCue: strike.hitCue,
        hopArcHeight: Math.min(2.2, 1.05 + dist * 0.22),
        hopDuration: Math.max(0.26, dist / Math.max(4, strike.hopSpeed)),
        hopElapsed: 0,
        hopFrom: { ...point },
        hopSpeed: strike.hopSpeed,
        hopsRemaining: strike.hops,
        hopTo,
        id: `chain-phantom-${nextId++}`,
        onKill: beat.onKill,
        pauseSeconds: 0,
        popVfx,
        position: { ...point },
        remainingSeconds: strike.lifetimeSeconds,
        searchRadius: strike.searchRadius,
        statusKind: strike.statusKind,
        targetEnemyId: target?.id,
        trail: [{ h: 0, x: point.x, y: point.y }],
        vfx,
        visualHeight: 0,
      });
    }

    const burstRingId = `phantom-cast-${state.nextEffectId}`;
    state = {
      ...state,
      activeEffects: [
        ...state.activeEffects,
        {
          affinity: beat.affinity,
          angle: 0,
          color: beat.color,
          durationSeconds: 0.38,
          id: burstRingId,
          kind: "nova",
          origin: { ...point },
          radius: 1.85,
          remainingSeconds: 0.38,
          visualParticleSlot: popVfx,
        },
      ],
      evolutionRuntime: {
        ...runtime,
        firePhantoms: [...existing, ...spawned].slice(-14),
        nextEchoId: nextId,
      },
      nextEffectId: state.nextEffectId + 1,
      screenShakeIntensity: Math.max(state.screenShakeIntensity, 4.5),
      screenShakeSeconds: Math.max(state.screenShakeSeconds, 0.16),
    };
    return { events, gameplay: state, heal: 0 };
  }
  if (strike.kind === "summon") {
    const potency = evolutionPotency(state.level);
    const scaledStatus = scaleStatus(strike.status, state.stats, potency);
    const biteDamage = Math.max(
      1,
      Math.round(state.stats.attackDamage * strike.scale * potency),
    );
    const isSkull = strike.archetypeId === "bluefire-skull";
    const maxHealth = isSkull
      ? Math.max(30, Math.round(state.stats.maxHealth * 0.28))
      : Math.max(40, Math.round(state.stats.maxHealth * 0.45));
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
        accentColor: isSkull ? "#0ea5e9" : "#bef264",
        affinity: beat.affinity,
        archetypeId: strike.archetypeId,
        attackCooldownRemaining: isSkull ? 0.25 : 0.18 + i * 0.06,
        attackFlashSeconds: 0,
        attackStyle: isSkull ? "ranged-bolt" : "melee-bite",
        bodyColor: isSkull ? "#38bdf8" : "#4d7c0f",
        buffs: [],
        combatRole: isSkull ? "ranged" : "melee",
        dismissOnDeath: true,
        facing: Math.cos(angle) >= 0 ? 1 : -1,
        health: maxHealth,
        id,
        isTemporary: true,
        maxLifetimeSeconds: strike.lifetimeSeconds,
        name: isSkull ? "Bluefire Skull" : "Grove Leshy",
        ownerPlayerId: "player",
        position: spawnPos,
        radius: isSkull ? 0.44 : 0.46,
        rangedModifiers: [],
        remainingLifetimeSeconds: strike.lifetimeSeconds,
        reviveRemainingSeconds: 0,
        slotIndex: existingSame.length + i,
        stats: {
          aggroRadius: 11,
          attackCooldownSeconds: isSkull ? 0.95 : 0.72,
          attackDamage: biteDamage,
          attackRange: isSkull ? 8.5 : 1.45,
          critChance: 0.08,
          critMultiplier: 1.5,
          knockbackDistance: isSkull ? 0.2 : 0.25,
          maxHealth,
          moveSpeed: isSkull ? 6.4 : 5.8,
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
  if (strike.kind === "lob") {
    const landingPos = resolveCollision(point);
    const flightSeconds = Math.max(0.1, strike.flightSeconds);
    const peakHeight = Math.max(0.4, strike.peakHeight ?? 1.85);
    const runtime = state.evolutionRuntime ?? EMPTY_RUNTIME;
    const followUpBeats: PendingEvolutionBeat[] = [
      {
        affinity: beat.affinity,
        aim,
        anchor: "point",
        castOrigin: { ...playerPos },
        color: beat.color,
        cue: "evo-erupt",
        delaySeconds: flightSeconds,
        fromEcho: false,
        offset: { x: 0, y: 0 },
        onKill: beat.onKill,
        point: landingPos,
        strike: {
          kind: "burst",
          push: strike.knockbackDist ?? 0.85,
          radius: strike.impactRadius,
          scale: strike.impactScale,
          status: strike.status,
        },
        vfx: strike.impactVfx ?? "evo-meteor",
      },
    ];
    if (strike.landingZone) {
      const lz = strike.landingZone;
      followUpBeats.push({
        affinity: beat.affinity,
        aim,
        anchor: "point",
        castOrigin: { ...playerPos },
        color: beat.color,
        delaySeconds: flightSeconds,
        fromEcho: false,
        offset: { x: 0, y: 0 },
        point: landingPos,
        strike: {
          every: lz.every,
          kind: "zone",
          radius: lz.radius,
          seconds: lz.seconds,
          status: lz.status,
          tick: lz.tick,
          zone: lz.zone,
        },
        vfx: lz.vfx ?? "evo-lava-pool",
      });
    }
    const arcEffect: ActiveAttackEffect = {
      affinity: beat.affinity,
      angle: Math.atan2(landingPos.y - playerPos.y, landingPos.x - playerPos.x),
      arc: {
        from: { ...playerPos },
        peakHeight,
        to: { ...landingPos },
      },
      color: beat.color,
      durationSeconds: flightSeconds,
      id: `evo-lob-${state.nextEffectId}`,
      kind: "nova",
      origin: { ...landingPos },
      radius: strike.impactRadius,
      remainingSeconds: flightSeconds,
      visualParticleSlot:
        strike.visualSlot ?? beat.vfx ?? "evo-pyre-cannonball",
      visualSourceKey: "player-ability",
    };
    return {
      events,
      gameplay: {
        ...state,
        activeEffects: [...state.activeEffects, arcEffect],
        evolutionRuntime: {
          ...runtime,
          beats: [...runtime.beats, ...followUpBeats].slice(-MAX_PENDING_BEATS),
        },
        nextEffectId: state.nextEffectId + 1,
      },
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
  if (strike.kind === "sky-barrage") {
    const runtime = state.evolutionRuntime ?? EMPTY_RUNTIME;
    const consumed = beat.consumedEchoCount ?? 0;
    const storm = createSkyBarrage({
      affinity: beat.affinity,
      baseFireballs: strike.baseCount,
      baseIntervalSeconds: strike.baseIntervalSeconds,
      baseRadius: strike.baseRadius,
      center: strike.followCaster === false ? point : playerPos,
      circleVfx: strike.circleVfx ?? beat.vfx,
      color: beat.color,
      consumedEchoCount: consumed,
      durationSeconds: strike.durationSeconds,
      extraFireballsPerEcho: strike.extraCountPerEcho,
      extraRadiusPerEcho: strike.extraRadiusPerEcho,
      fireballScale: strike.projectileScale,
      followCaster: strike.followCaster ?? true,
      id: `sky-barrage-${state.nextEffectId}`,
      impactCue: strike.impactCue,
      impactRadius: strike.impactRadius,
      impactVfx: strike.impactVfx,
      intervalReductionPerEcho: strike.intervalReductionPerEcho,
      minIntervalSeconds: strike.minIntervalSeconds,
      projectileVfx: strike.projectileVfx,
      seed: state.nextEffectId * 97 + consumed * 31 + runtime.nextEchoId * 17,
      status: strike.status,
    });
    const attackSpeedRatio =
      (strike.attackSpeedRatio ?? 0) +
      consumed * (strike.attackSpeedRatioPerEcho ?? 0);
    const nextDefenseState =
      attackSpeedRatio > 0 && (strike.attackSpeedSeconds ?? 0) > 0
        ? {
            ...state.playerDefenseState,
            tempAttackSpeedRatio: Math.max(
              state.playerDefenseState.tempAttackSpeedRatio ?? 0,
              attackSpeedRatio,
            ),
            tempAttackSpeedRemainingSeconds: Math.max(
              state.playerDefenseState.tempAttackSpeedRemainingSeconds ?? 0,
              strike.attackSpeedSeconds ?? 0,
            ),
          }
        : state.playerDefenseState;
    const nextState: GameplayState = {
      ...state,
      activeEffects: [
        ...state.activeEffects,
        {
          affinity: beat.affinity,
          angle: 0,
          color: beat.color,
          durationSeconds: 0.55,
          id: `sky-barrage-cast-${state.nextEffectId}`,
          kind: "nova",
          origin: { ...storm.center },
          radius: storm.radius * 0.58,
          remainingSeconds: 0.55,
          visualParticleSlot: strike.impactVfx ?? beat.vfx,
          visualSourceKey: "player-ability",
        },
      ],
      evolutionRuntime: {
        ...runtime,
        firestorms: [...(runtime.firestorms ?? []), storm].slice(
          -MAX_ACTIVE_SKY_BARRAGES,
        ),
      },
      nextEffectId: state.nextEffectId + 1,
      playerDefenseState: nextDefenseState,
      screenShakeIntensity: Math.max(
        state.screenShakeIntensity,
        beat.shake?.intensity ?? 4.2,
      ),
      screenShakeSeconds: Math.max(
        state.screenShakeSeconds,
        beat.shake?.seconds ?? 0.18,
      ),
    };
    return { events, gameplay: nextState, heal: 0 };
  }
  if (strike.kind === "pillar-formation") {
    const runtime = state.evolutionRuntime ?? EMPTY_RUNTIME;
    const crown = createPillarFormation({
      affinity: beat.affinity,
      center: point,
      color: beat.color,
      durationSeconds: strike.seconds,
      fireballScale: strike.projectileScale,
      fireIntervalSeconds: strike.fireIntervalSeconds,
      fireRange: strike.fireRange,
      id: `pillar-formation-${state.nextEffectId}`,
      pillarCount: strike.basePillars,
      pillarVfx: strike.pillarVfx ?? beat.vfx,
      projectileVfx: strike.projectileVfx,
      shotCue: strike.shotCue,
      status: strike.status,
    });
    const nextState: GameplayState = {
      ...state,
      activeEffects: [
        ...state.activeEffects,
        {
          affinity: beat.affinity,
          angle: 0,
          color: beat.color,
          durationSeconds: 0.45,
          id: `pillar-formation-cast-${state.nextEffectId}`,
          kind: "nova",
          origin: { ...point },
          radius: 2.2,
          remainingSeconds: 0.45,
          visualParticleSlot: "ember-nova-ring",
          visualSourceKey: "player-ability",
        },
      ],
      evolutionRuntime: {
        ...runtime,
        basaltCrowns: [...(runtime.basaltCrowns ?? []), crown].slice(
          -MAX_ACTIVE_PILLAR_FORMATIONS,
        ),
      },
      nextEffectId: state.nextEffectId + 1,
      screenShakeIntensity: Math.max(
        state.screenShakeIntensity,
        beat.shake?.intensity ?? 4.5,
      ),
      screenShakeSeconds: Math.max(
        state.screenShakeSeconds,
        beat.shake?.seconds ?? 0.16,
      ),
    };
    return { events, gameplay: nextState, heal: 0 };
  }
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
  let impactPoint = point;
  if (
    strike.kind === "burst" &&
    strike.plantBeacon &&
    (strike.plantBeacon.scatterRadius ?? 0) > 0
  ) {
    impactPoint = pickSpreadStarfallPoint(
      point,
      state.evolutionRuntime?.fallenStars ?? [],
      strike.plantBeacon.scatterRadius ?? 0,
      state.nextEffectId,
      resolveCollision,
    );
  }
  const result = execute(state, effect, impactPoint, aim);
  let next = result.gameplay;
  if (strike.kind === "burst" && strike.plantBeacon) {
    next = plantFallenStarWithCrater(
      next,
      impactPoint,
      strike.plantBeacon.durationSeconds ?? FALLEN_STAR_DURATION_SECONDS,
      1.0,
      strike.plantBeacon,
    );
    const fragRes = spawnStarfallFragmentRing(next, impactPoint, aim, execute, {
      burnScale: 0.08,
      count: 4,
      damageScale: 0.18,
      knockbackMultiplier: 0.7,
      projectileRadius: 0.38,
      rangeMultiplier: 0.62,
      speedMultiplier: 1.15,
    });
    next = fragRes.gameplay;
  }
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
      ...(strike.deathCurse
        ? {
            bluefireCurse: scaleBluefireCurse(
              strike.deathCurse,
              state.stats,
              potency,
            ),
          }
        : {}),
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
      ev.kind === "airborne-launched" &&
      ev.tags.includes("visual:phoenix")
    ) {
      nextGameplay = plantEcho(nextGameplay, moveAffinity, ev.origin);
      events.push("evo-phoenix-launch");
    } else if (
      ev.kind === "airborne-landed" &&
      ev.tags.includes("visual:phoenix-impact")
    ) {
      const chargeRatio = Math.min(1, Math.max(0, ev.amount ?? 0));
      const potency = evolutionPotency(nextGameplay.level);
      const tickDamage = Math.max(
        1,
        Math.round(nextGameplay.stats.attackDamage * 0.11 * potency),
      );
      const burnDamage = Math.max(
        1,
        Math.round(nextGameplay.stats.attackDamage * 0.12 * potency),
      );
      const trailDuration = 3.5;
      const trailRadius = 1.65 + chargeRatio * 0.35;
      const activeLeap = nextGameplay.powerLab?.activeLeap;
      const aimVec = activeLeap?.aimDir ?? { x: 1, y: 0 };
      const trailAngle = Math.atan2(aimVec.y, aimVec.x);
      const patch = {
        angle: trailAngle,
        color: "#f97316",
        damagePerTick: tickDamage,
        durationSeconds: trailDuration,
        id: `phoenix-trail-impact-${nextGameplay.evolutionRuntime?.nextEchoId ?? 0}-${ev.origin.x.toFixed(1)}-${ev.origin.y.toFixed(1)}`,
        kind: "flame" as const,
        ownerTeam: "player" as const,
        position: { ...ev.origin },
        radius: trailRadius,
        remainingSeconds: trailDuration,
        statusEffect: {
          durationSeconds: 3.5,
          kind: "burn" as const,
          magnitude: burnDamage,
          source: "player-melee" as const,
        },
        tickAccumulator: 0,
        tickIntervalSeconds: 0.45,
        visualParticleSlot: "evo-phoenix-fire-trail",
        visualSourceKey: "player-ability",
      };
      nextGameplay = {
        ...nextGameplay,
        groundHazards: [...nextGameplay.groundHazards, patch],
        playerInvulnSeconds: Math.max(nextGameplay.playerInvulnSeconds, 0.25),
        screenShakeIntensity: Math.max(
          nextGameplay.screenShakeIntensity,
          10.5 + chargeRatio * 7,
        ),
        screenShakeSeconds: Math.max(
          nextGameplay.screenShakeSeconds,
          0.32 + chargeRatio * 0.16,
        ),
      };
      events.push("evo-phoenix-land");
    } else if (
      ev.kind === "movement-executed" &&
      ev.tags.includes("visual:phoenix-trail")
    ) {
      const chargeRatio = Math.min(1, Math.max(0, ev.amount ?? 0));
      const potency = evolutionPotency(nextGameplay.level);
      const tickDamage = Math.max(
        1,
        Math.round(nextGameplay.stats.attackDamage * 0.1 * potency),
      );
      const burnDamage = Math.max(
        1,
        Math.round(nextGameplay.stats.attackDamage * 0.12 * potency),
      );
      const trailDuration = 3.5;
      const activeLeap = nextGameplay.powerLab?.activeLeap;
      const aimVec = activeLeap?.aimDir ?? { x: 1, y: 0 };
      const trailAngle = Math.atan2(aimVec.y, aimVec.x);
      const patch = {
        angle: trailAngle,
        color: "#fb923c",
        damagePerTick: tickDamage,
        durationSeconds: trailDuration,
        id: `phoenix-trail-${ev.castId ?? "seg"}-${nextGameplay.groundHazards.length}-${ev.origin.x.toFixed(1)}`,
        kind: "flame" as const,
        ownerTeam: "player" as const,
        position: { ...ev.origin },
        radius: 1.45 + chargeRatio * 0.3,
        remainingSeconds: trailDuration,
        statusEffect: {
          durationSeconds: 3,
          kind: "burn" as const,
          magnitude: burnDamage,
          source: "player-melee" as const,
        },
        tickAccumulator: 0,
        tickIntervalSeconds: 0.45,
        visualParticleSlot: "evo-phoenix-fire-trail",
        visualSourceKey: "player-ability",
      };
      nextGameplay = {
        ...nextGameplay,
        groundHazards: [...nextGameplay.groundHazards, patch],
      };
    } else if (
      ev.kind === "airborne-landed" &&
      ev.tags.includes("visual:phoenix-finish")
    ) {
      const chargeRatio = Math.min(1, Math.max(0, ev.amount ?? 0));
      const landingWispCount = Math.min(
        4,
        Math.max(1, 1 + Math.round(chargeRatio * 3)),
      );
      nextGameplay = setPendingMovementArrival(
        {
          ...nextGameplay,
          playerInvulnSeconds: Math.max(nextGameplay.playerInvulnSeconds, 0.22),
          screenShakeIntensity: Math.max(
            nextGameplay.screenShakeIntensity,
            5 + chargeRatio * 4,
          ),
          screenShakeSeconds: Math.max(
            nextGameplay.screenShakeSeconds,
            0.18 + chargeRatio * 0.1,
          ),
        },
        undefined,
      );
      for (let i = 0; i < landingWispCount; i += 1) {
        const angle = (i / landingWispCount) * Math.PI * 2;
        const offset = landingWispCount > 1 ? 0.65 : 0;
        nextGameplay = plantEcho(nextGameplay, moveAffinity, {
          x: ev.origin.x + Math.cos(angle) * offset,
          y: ev.origin.y + Math.sin(angle) * offset,
        });
      }
      events.push("evo-phoenix");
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
      ev.tags.includes("cyclone-wisp")
    ) {
      nextGameplay = plantEcho(nextGameplay, moveAffinity, ev.origin);
      events.push("evo-move-ember");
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
      ev.tags.includes("bull-rush-slam")
    ) {
      if (nextGameplay.evolutionRuntime?.pendingMovementArrival) {
        nextGameplay = {
          ...flushPendingMovementArrival(nextGameplay, ev.origin),
          playerInvulnSeconds: Math.max(nextGameplay.playerInvulnSeconds, 0.16),
        };
      }
      if (ev.tags.includes("flame-rush")) {
        events.push("evo-warlord-blast");
      }
    } else if (
      ev.kind === "movement-executed" &&
      ev.tags.includes("backstep-bomb-detonate")
    ) {
      events.push("evo-meteor");
    } else if (
      ev.kind === "movement-executed" &&
      ev.tags.includes("magma-pull-arrived")
    ) {
      events.push("evo-erupt");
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
  playerPositionOverride?: GridPoint;
  resetDodgeCooldown: boolean;
} {
  let workingGameplay = gameplay;
  let resetDodgeCooldown = false;
  const initialRuntime = workingGameplay.evolutionRuntime;
  if (
    !initialRuntime ||
    (initialRuntime.beats.length === 0 &&
      initialRuntime.echoes.length === 0 &&
      !initialRuntime.activeCharge &&
      !initialRuntime.flickerBurst &&
      (initialRuntime.firePhantoms?.length ?? 0) === 0 &&
      (initialRuntime.firestorms?.length ?? 0) === 0 &&
      (initialRuntime.basaltCrowns?.length ?? 0) === 0 &&
      (initialRuntime.fallenStars?.length ?? 0) === 0 &&
      !initialRuntime.starfallHop)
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

  const events: GameplayEvent[] = [];
  let nextActiveCharge = runtime.activeCharge;
  let finalEchoes = resting;
  if (nextActiveCharge) {
    const nextElapsed = Math.min(
      nextActiveCharge.spec.maxChargeSeconds,
      nextActiveCharge.elapsedSeconds + dt,
    );
    let nextAbsorbAt = nextActiveCharge.nextEchoAbsorbSeconds;
    let absorbedCount = nextActiveCharge.absorbedEchoCount;
    let nextPullAt = nextActiveCharge.nextPullSeconds;
    if (nextActiveCharge.spec.absorbEchoes && nextElapsed >= nextAbsorbAt) {
      const idx = finalEchoes.findIndex(
        (echo) => echo.affinity === nextActiveCharge?.affinity,
      );
      if (idx >= 0) {
        finalEchoes = finalEchoes.filter((_, i) => i !== idx);
        absorbedCount += 1;
        nextAbsorbAt =
          nextElapsed +
          (nextActiveCharge.spec.echoAbsorbIntervalSeconds ?? 0.16);
        if (nextActiveCharge.spec.absorbCue) {
          events.push(nextActiveCharge.spec.absorbCue);
        }
      }
    }
    if (
      nextActiveCharge.spec.mode === "inhale-burst" &&
      nextPullAt !== undefined &&
      nextElapsed >= nextPullAt
    ) {
      const pullInterval =
        nextActiveCharge.spec.inhalePullIntervalSeconds ?? 0.22;
      nextPullAt = nextElapsed + pullInterval;
      const pullBeat: PendingEvolutionBeat = {
        affinity: nextActiveCharge.affinity,
        aim: nextActiveCharge.aimDir,
        anchor: "self",
        castOrigin: { ...playerPos },
        color: nextActiveCharge.color,
        delaySeconds: 0,
        fromEcho: false,
        offset: { x: 0, y: 0 },
        point: { ...playerPos },
        strike: {
          kind: "burst",
          push: nextActiveCharge.spec.inhalePullPush ?? -1.1,
          radius: nextActiveCharge.spec.inhalePullRadius ?? 7.4,
          scale: nextActiveCharge.spec.inhalePullScale ?? 0.05,
        },
      };
      due.push(pullBeat);
    }
    nextActiveCharge = {
      ...nextActiveCharge,
      absorbedEchoCount: absorbedCount,
      elapsedSeconds: nextElapsed,
      nextEchoAbsorbSeconds: nextAbsorbAt,
      nextPullSeconds: nextPullAt,
    };
  }

  let nextFlickerBurst = runtime.flickerBurst;
  let nextCooldowns = workingGameplay.abilityCooldowns;
  if (nextFlickerBurst) {
    const remainingBurst = nextFlickerBurst.remainingSeconds - dt;
    if (remainingBurst <= 0) {
      nextCooldowns = {
        ...nextCooldowns,
        [nextFlickerBurst.abilityId]: Math.max(
          nextCooldowns[nextFlickerBurst.abilityId] ?? 0,
          nextFlickerBurst.cooldownSeconds,
        ),
      };
      nextFlickerBurst = undefined;
    } else {
      nextFlickerBurst = {
        ...nextFlickerBurst,
        remainingSeconds: remainingBurst,
      };
    }
  }

  const crownStep = stepPillarFormations(
    runtime.basaltCrowns ?? [],
    dt,
    workingGameplay.enemies,
  );
  for (const shot of crownStep.shots) {
    const shotStatus = shot.status ?? {
      kind: "burn",
      power: 0.08,
      seconds: 2.5,
    };
    due.push({
      affinity: shot.affinity,
      aim: shot.aim,
      anchor: "point",
      castOrigin: shot.from,
      color: shot.color,
      cue: shot.shotCue ?? "evo-basalt-fireball",
      delaySeconds: 0,
      fromEcho: false,
      offset: { x: 0, y: 0 },
      point: shot.from,
      strike: {
        kind: "volley",
        modifiers: [
          { kind: "speed", multiplier: 1.35 },
          {
            effect: {
              durationSeconds: shotStatus.seconds,
              kind: shotStatus.kind,
              magnitude: Math.max(
                1,
                Math.round(
                  workingGameplay.stats.attackDamage * shotStatus.power,
                ),
              ),
            },
            kind: "status",
          },
        ],
        projectileRadius: 0.28,
        scale: shot.scale,
        visualSlot: shot.projectileVfx ?? "evo-cinder",
      },
    });
  }

  const stormStep = stepSkyBarrages(
    runtime.firestorms ?? [],
    dt,
    playerPos,
    workingGameplay.enemies,
  );
  for (const impact of stormStep.impacts) {
    const impactStatus =
      impact.status ??
      (impact.burnRatio > 0 && impact.burnSeconds > 0
        ? {
            kind: "burn" as const,
            power: impact.burnRatio,
            seconds: impact.burnSeconds,
          }
        : undefined);
    due.push({
      affinity: impact.affinity,
      aim: { x: 1, y: 0 },
      anchor: "point",
      castOrigin: impact.point,
      color: impact.color,
      cue: impact.impactCue ?? "evo-archmage-impact",
      delaySeconds: 0,
      fromEcho: false,
      offset: { x: 0, y: 0 },
      point: impact.point,
      shake: { intensity: 2.1, seconds: 0.08 },
      strike: {
        kind: "burst",
        push: 0.35,
        radius: impact.radius,
        scale: impact.scale,
        status: impactStatus,
      },
      vfx: impact.impactVfx ?? "evo-archmage-burst",
    });
  }

  const starStep = stepFallenStars(runtime.fallenStars ?? [], dt);
  let nextFallenStars = starStep.stars;
  let nextStarfallHop = runtime.starfallHop;
  let playerPositionOverride: GridPoint | undefined;

  let next: GameplayState = {
    ...workingGameplay,
    abilityCooldowns: nextCooldowns,
    evolutionRuntime: {
      ...runtime,
      activeCharge: nextActiveCharge,
      basaltCrowns: crownStep.crowns,
      beats: waiting,
      echoes: finalEchoes,
      fallenStars: nextFallenStars.length > 0 ? nextFallenStars : undefined,
      firestorms:
        stormStep.firestorms.length > 0 ? stormStep.firestorms : undefined,
      flickerBurst: nextFlickerBurst,
      lastPlayerPos: { ...playerPos },
      starfallHop: nextStarfallHop,
    },
  };
  let heal = 0;
  for (const beat of due) {
    const result = fireBeat(next, beat, playerPos, execute, resolveCollision);
    next = result.gameplay;
    heal += result.heal;
    events.push(...result.events);
  }
  // Keep any fallen stars newly planted by due beats this tick.
  nextFallenStars = next.evolutionRuntime?.fallenStars ?? [];
  nextStarfallHop = next.evolutionRuntime?.starfallHop;

  if (nextStarfallHop) {
    const hopStep = stepActiveStarfallHop(
      next,
      nextStarfallHop,
      nextFallenStars,
      dt,
      playerPos,
      execute,
    );
    next = hopStep.gameplay;
    heal += hopStep.heal;
    events.push(...hopStep.events);
    playerPositionOverride = hopStep.playerPositionOverride;
  }

  if ((next.evolutionRuntime?.firePhantoms?.length ?? 0) > 0) {
    const phantomStep = stepActiveFirePhantoms(
      next,
      dt,
      playerPos,
      execute,
      resolveCollision,
    );
    next = phantomStep.gameplay;
    heal += phantomStep.heal;
    events.push(...phantomStep.events);
  }
  return {
    events,
    gameplay: next,
    heal,
    ...(playerPositionOverride ? { playerPositionOverride } : {}),
    resetDodgeCooldown,
  };
}

/**
 * Picks a wide, collision-safe landing spot for a crashing Starfall star that
 * stays well separated from existing live stars so craters never stack.
 */
function pickSpreadStarfallPoint(
  center: GridPoint,
  existingStars: readonly ActiveFallenStar[],
  scatterRadius: number,
  seed: number,
  resolveCollision: (point: GridPoint) => GridPoint,
): GridPoint {
  const minDistToStars = (pt: GridPoint): number => {
    if (existingStars.length === 0) return Number.POSITIVE_INFINITY;
    let minD = Number.POSITIVE_INFINITY;
    for (const s of existingStars) {
      const d = Math.hypot(pt.x - s.position.x, pt.y - s.position.y);
      if (d < minD) minD = d;
    }
    return minD;
  };

  // First star lands cleanly near the target if no other star is already there.
  if (minDistToStars(center) >= STARFALL_MIN_SEPARATION) {
    return resolveCollision({ x: center.x, y: center.y });
  }

  // Test evenly spaced angles across expanding rings so constellations stay crisp and wide.
  const baseAngle = seed * 2.3999632;
  const radii = [
    scatterRadius * 0.85,
    scatterRadius * 1.05,
    scatterRadius * 1.3,
    scatterRadius * 1.55,
  ];
  let bestPoint = resolveCollision({
    x: center.x + Math.cos(baseAngle) * scatterRadius,
    y: center.y + Math.sin(baseAngle) * scatterRadius,
  });
  let bestMinDist = minDistToStars(bestPoint);

  for (const r of radii) {
    for (let i = 0; i < 12; i += 1) {
      const angle = baseAngle + (i / 12) * Math.PI * 2;
      const candidate = resolveCollision({
        x: center.x + Math.cos(angle) * r,
        y: center.y + Math.sin(angle) * r,
      });
      // Ignore candidates that walls pushed back onto the center/existing stars.
      const clearDist = minDistToStars(candidate);
      if (clearDist >= STARFALL_MIN_SEPARATION) {
        return candidate;
      }
      if (clearDist > bestMinDist) {
        bestMinDist = clearDist;
        bestPoint = candidate;
      }
    }
  }
  return bestPoint;
}

/**
 * Emits a 360° ring of burning golden star-fragment projectiles from `point`.
 * Shared by `Starfall` (`E`) star impacts and `Meteor Streak` (`Space`) hop landings.
 */
function spawnStarfallFragmentRing(
  gameplay: GameplayState,
  point: GridPoint,
  aim: GridPoint,
  execute: EvolutionEffectExecutor,
  options: {
    burnScale: number;
    count: number;
    damageScale: number;
    knockbackMultiplier: number;
    projectileRadius: number;
    rangeMultiplier: number;
    speedMultiplier: number;
  },
): { gameplay: GameplayState; playerHealAmount: number } {
  const potency = evolutionPotency(gameplay.level);
  const result = execute(
    gameplay,
    {
      kind: "ranged-cast",
      modifiers: [
        { kind: "weapon", weaponKind: "arcane-bolt" },
        {
          count: options.count,
          kind: "multi-shot",
          pattern: "ring",
          spreadRad: 0,
        },
        { kind: "speed", multiplier: options.speedMultiplier },
        { kind: "range", multiplier: options.rangeMultiplier },
        {
          effect: {
            durationSeconds: 3,
            kind: "burn",
            magnitude: Math.max(
              1,
              Math.round(
                gameplay.stats.attackDamage * options.burnScale * potency,
              ),
            ),
          },
          kind: "status",
        },
      ],
    },
    point,
    aim,
  );
  return {
    gameplay: scaleVolley(
      gameplay,
      result.gameplay,
      options.damageScale * potency,
      {
        knockbackMultiplier: options.knockbackMultiplier,
        projectileRadius: options.projectileRadius,
        visualSlot: "evo-starfall-comet",
      },
    ),
    playerHealAmount: result.playerHealAmount,
  };
}

/**
 * Spawns a cracked ground crater decal and embeds a 10s Fallen Star at `point`.
 * @param gameplay - Current gameplay state
 * @param point - World coordinate where the star slammed into the ground
 * @param durationSeconds - Active ground duration (default 10s)
 * @param scale - Visual scale multiplier
 * @returns Updated gameplay state with the new star and crater decal
 */
function plantFallenStarWithCrater(
  gameplay: GameplayState,
  point: GridPoint,
  durationSeconds = FALLEN_STAR_DURATION_SECONDS,
  scale = 1,
  beacon?: { craterVfx?: EvolutionVfxSlot; visualSlot?: EvolutionVfxSlot },
): GameplayState {
  const runtime = gameplay.evolutionRuntime ?? EMPTY_RUNTIME;
  const idNum = gameplay.nextEffectId;
  const craterVfx = beacon?.craterVfx ?? "evo-starfall-crater";
  const star = createFallenStar({
    craterVfx,
    durationSeconds,
    id: `fallen-star-${idNum}`,
    position: point,
    scale,
    seed: idNum,
    visualSlot: beacon?.visualSlot ?? "evo-starfall-star",
  });
  const stars = [...(runtime.fallenStars ?? []), star].slice(
    -MAX_ACTIVE_FALLEN_STARS,
  );
  const craterEffect: ActiveAttackEffect = {
    affinity: "ember",
    angle: star.rotationRad,
    color: "#f59e0b",
    durationSeconds: 1.5,
    id: `starfall-crater-${idNum}`,
    kind: "nova",
    origin: { ...point },
    radius: 1.85 * scale,
    remainingSeconds: 1.5,
    visualParticleSlot: craterVfx,
    visualSourceKey: "player-ability",
  };
  return {
    ...gameplay,
    activeEffects: [...gameplay.activeEffects, craterEffect],
    evolutionRuntime: {
      ...runtime,
      fallenStars: stars,
    },
    nextEffectId: idNum + 1,
  };
}

/**
 * Starts Starfall Striker's `Meteor Streak` (`Space`):
 * - If an active Fallen Star is within range, immediately hops to the nearest
 *   star on a much reduced cooldown (`0.9s`).
 * - Otherwise, calls a fresh star crashing down ahead (`0.36s`), slams it
 *   into cracked stone, and hops onto it (`0.28s`) on a longer cooldown (`3.2s`).
 * @param gameplay - Current gameplay state
 * @param origin - Player world position at cast time
 * @param aim - Cast direction vector
 * @param abilityId - Movement ability ID for cooldown assignment
 * @param cooldownMultiplier - Active cooldown multiplier (`1` default)
 * @param resolveCollision - World collision clamp for called star target
 * @param cursorWorld - Optional live mouse world position to pick the star closest to cursor
 * @returns Updated state, emitted audio cues, and chosen cooldown duration
 */
export function startStarfallHop(
  gameplay: GameplayState,
  origin: GridPoint,
  aim: GridPoint,
  abilityId: string,
  cooldownMultiplier = 1,
  resolveCollision: (point: GridPoint) => GridPoint = (p) => p,
  cursorWorld?: GridPoint,
): {
  calledNewStar: boolean;
  cooldownSeconds: number;
  events: GameplayEvent[];
  gameplay: GameplayState;
} {
  const runtime = gameplay.evolutionRuntime ?? EMPTY_RUNTIME;
  const dir = normalizeDir(aim);
  const nearest = findNearestFallenStar(runtime.fallenStars, origin, {
    cursor: cursorWorld,
    maxDistance: STARFALL_STAR_SEARCH_MAX_DIST,
    minDistance: STARFALL_STAR_SEARCH_MIN_DIST,
  });
  const safeMult =
    Number.isFinite(cooldownMultiplier) && cooldownMultiplier > 0
      ? cooldownMultiplier
      : 1;
  const idNum = gameplay.nextEffectId;

  if (nearest) {
    const cooldownSeconds = STARFALL_HOP_REDUCED_COOLDOWN_SECONDS * safeMult;
    const dist = Math.hypot(
      nearest.position.x - origin.x,
      nearest.position.y - origin.y,
    );
    const hop: ActiveStarfallHop = {
      aim: dir,
      calledNewStar: false,
      cooldownSeconds,
      from: { ...origin },
      id: `starfall-hop-${idNum}`,
      landingDamageScale: 0.42,
      landingRadius: 2.0,
      launchSoundEmitted: false,
      peakHeight: Math.min(3.0, Math.max(1.6, dist * 0.36)),
      phase: "hopping",
      phaseDurationSeconds: STARFALL_HOP_FLIGHT_SECONDS,
      starId: nearest.id,
      target: { ...nearest.position },
      timerSeconds: STARFALL_HOP_FLIGHT_SECONDS,
    };
    const nextStars = (runtime.fallenStars ?? []).map((s) =>
      s.id === nearest.id ? { ...s, pulseTimer: 0.55 } : s,
    );
    return {
      calledNewStar: false,
      cooldownSeconds,
      events: ["evo-starfall-hop"],
      gameplay: {
        ...gameplay,
        abilityCooldowns: {
          ...gameplay.abilityCooldowns,
          [abilityId]: cooldownSeconds,
        },
        evolutionRuntime: {
          ...runtime,
          fallenStars: nextStars,
          starfallHop: hop,
        },
        nextEffectId: idNum + 1,
        playerInvulnSeconds: Math.max(
          gameplay.playerInvulnSeconds,
          STARFALL_HOP_FLIGHT_SECONDS + 0.12,
        ),
      },
    };
  }

  const cooldownSeconds = STARFALL_HOP_CALL_COOLDOWN_SECONDS * safeMult;
  const target = resolveCollision({
    x: origin.x + dir.x * STARFALL_CALL_DISTANCE,
    y: origin.y + dir.y * STARFALL_CALL_DISTANCE,
  });
  const hop: ActiveStarfallHop = {
    aim: dir,
    calledNewStar: true,
    cooldownSeconds,
    from: { ...origin },
    id: `starfall-hop-${idNum}`,
    landingDamageScale: 0.45,
    landingRadius: 2.2,
    launchSoundEmitted: false,
    peakHeight: 2.35,
    phase: "calling-star",
    phaseDurationSeconds: STARFALL_CALL_STAR_DROP_SECONDS,
    target,
    timerSeconds: STARFALL_CALL_STAR_DROP_SECONDS,
  };
  return {
    calledNewStar: true,
    cooldownSeconds,
    events: ["evo-move-ember"],
    gameplay: {
      ...gameplay,
      abilityCooldowns: {
        ...gameplay.abilityCooldowns,
        [abilityId]: cooldownSeconds,
      },
      evolutionRuntime: {
        ...runtime,
        starfallHop: hop,
      },
      nextEffectId: idNum + 1,
      playerInvulnSeconds: Math.max(
        gameplay.playerInvulnSeconds,
        STARFALL_CALL_STAR_DROP_SECONDS + STARFALL_HOP_FLIGHT_SECONDS + 0.15,
      ),
    },
  };
}

/** Advances an active Starfall Striker `Meteor Streak` hop through star-drop and leap landing. */
function stepActiveStarfallHop(
  gameplay: GameplayState,
  hop: ActiveStarfallHop,
  fallenStars: readonly ActiveFallenStar[],
  dt: number,
  playerPos: GridPoint,
  execute: EvolutionEffectExecutor,
): {
  events: GameplayEvent[];
  gameplay: GameplayState;
  heal: number;
  playerPositionOverride?: GridPoint;
} {
  const events: GameplayEvent[] = [];
  let next = gameplay;
  let heal = 0;
  const runtime = next.evolutionRuntime ?? EMPTY_RUNTIME;
  const nextTimer = hop.timerSeconds - dt;
  if (!hop.launchSoundEmitted) {
    events.push(
      hop.phase === "calling-star" ? "evo-move-ember" : "evo-starfall-hop",
    );
  }
  const activeHop: ActiveStarfallHop = hop.launchSoundEmitted
    ? hop
    : { ...hop, launchSoundEmitted: true };

  if (activeHop.phase === "calling-star") {
    if (nextTimer > 0) {
      return {
        events,
        gameplay: {
          ...next,
          evolutionRuntime: {
            ...runtime,
            starfallHop: { ...activeHop, timerSeconds: nextTimer },
          },
          playerInvulnSeconds: Math.max(next.playerInvulnSeconds, 0.1),
        },
        heal,
      };
    }

    // Star slammed down! Deal crash damage + burn, crack the earth, plant the 10s Fallen Star.
    const potency = evolutionPotency(next.level);
    const slamResult = execute(
      next,
      {
        color: "#f97316",
        damageScale: 0.42 * potency,
        kind: "aoe-burst",
        knockbackDist: 0.55,
        radius: 2.0,
        statusEffect: {
          durationSeconds: 3,
          kind: "burn",
          magnitude: Math.max(
            1,
            Math.round(next.stats.attackDamage * 0.1 * potency),
          ),
        },
        visualSlot: "evo-starfall-comet",
      },
      hop.target,
      hop.aim,
    );
    next = slamResult.gameplay;
    heal += slamResult.playerHealAmount;
    events.push("evo-starfall-impact", ...slamResult.events);
    next = plantFallenStarWithCrater(
      next,
      hop.target,
      FALLEN_STAR_DURATION_SECONDS,
      1.12,
    );
    const nextStars = [...(next.evolutionRuntime?.fallenStars ?? fallenStars)];
    const createdStar = nextStars[nextStars.length - 1];
    const nextHop: ActiveStarfallHop = {
      ...activeHop,
      from: { ...playerPos },
      launchSoundEmitted: true,
      phase: "hopping",
      phaseDurationSeconds: STARFALL_HOP_FLIGHT_SECONDS,
      starId: createdStar?.id,
      timerSeconds: STARFALL_HOP_FLIGHT_SECONDS,
    };
    return {
      events: [...events, "evo-starfall-hop"],
      gameplay: {
        ...next,
        evolutionRuntime: {
          ...(next.evolutionRuntime ?? EMPTY_RUNTIME),
          fallenStars: nextStars,
          starfallHop: nextHop,
        },
        playerInvulnSeconds: Math.max(
          next.playerInvulnSeconds,
          STARFALL_HOP_FLIGHT_SECONDS + 0.12,
        ),
        screenShakeIntensity: Math.max(next.screenShakeIntensity, 4.2),
        screenShakeSeconds: Math.max(next.screenShakeSeconds, 0.16),
      },
      heal,
    };
  }

  // phase === "hopping"
  const duration = Math.max(0.05, hop.phaseDurationSeconds);
  const clampedRemaining = Math.max(0, nextTimer);
  const rawProgress = 1 - clampedRemaining / duration;
  const eased =
    rawProgress < 0.5
      ? 2 * rawProgress * rawProgress
      : 1 - (-2 * rawProgress + 2) ** 2 / 2;
  const pos: GridPoint = {
    x: hop.from.x + (hop.target.x - hop.from.x) * eased,
    y: hop.from.y + (hop.target.y - hop.from.y) * eased,
  };

  if (nextTimer > 0) {
    return {
      events,
      gameplay: {
        ...next,
        evolutionRuntime: {
          ...runtime,
          starfallHop: { ...activeHop, timerSeconds: clampedRemaining },
        },
        playerInvulnSeconds: Math.max(next.playerInvulnSeconds, 0.1),
      },
      heal,
      playerPositionOverride: pos,
    };
  }

  // Touchdown on the fallen star!
  const potency = evolutionPotency(next.level);
  const landResult = execute(
    next,
    {
      color: "#fbbf24",
      damageScale: hop.landingDamageScale * potency,
      kind: "aoe-burst",
      knockbackDist: 0.45,
      radius: hop.landingRadius,
      statusEffect: {
        durationSeconds: 2.8,
        kind: "burn",
        magnitude: Math.max(
          1,
          Math.round(next.stats.attackDamage * 0.08 * potency),
        ),
      },
      visualSlot: "ember-nova-ring",
    },
    hop.target,
    hop.aim,
  );
  next = landResult.gameplay;
  heal += landResult.playerHealAmount;
  events.push(...landResult.events);

  // Explode a radial ring of 6 burning star fragments outward from the star on touchdown.
  const fragmentResult = spawnStarfallFragmentRing(
    next,
    hop.target,
    hop.aim,
    execute,
    {
      burnScale: 0.1,
      count: 6,
      damageScale: 0.24,
      knockbackMultiplier: 0.85,
      projectileRadius: 0.44,
      rangeMultiplier: 0.72,
      speedMultiplier: 1.25,
    },
  );
  next = fragmentResult.gameplay;
  heal += fragmentResult.playerHealAmount;

  const landedStars = (next.evolutionRuntime?.fallenStars ?? fallenStars).map(
    (star) => (star.id === hop.starId ? { ...star, pulseTimer: 0.6 } : star),
  );
  next = {
    ...next,
    evolutionRuntime: {
      ...(next.evolutionRuntime ?? EMPTY_RUNTIME),
      fallenStars: landedStars.length > 0 ? landedStars : undefined,
      starfallHop: undefined,
    },
    screenShakeIntensity: Math.max(next.screenShakeIntensity, 2.8),
    screenShakeSeconds: Math.max(next.screenShakeSeconds, 0.11),
  };

  // Ignite orbiting Wisps on arrival (1 on quick hop, 2 when calling a fresh star).
  const wispCount = hop.calledNewStar ? 2 : 1;
  for (let i = 0; i < wispCount; i += 1) {
    next = plantEcho(next, "ember", hop.target);
  }

  return {
    events,
    gameplay: next,
    heal,
    playerPositionOverride: { ...hop.target },
  };
}
