import type { MeleeWeaponKind } from "./meleeSkills";
import type { ExtendedStatusId } from "./statusReactions";
import type { GridPoint } from "./wandererSimulation";

/** Composable advanced close-up combat mechanic union. */
export type ExtendedMeleeBehavior =
  | {
      /** Drags hit enemies toward the attacker or target focus point. */
      kind: "pull";
      pullDistance: number;
    }
  | {
      /** Knocks enemies airborne for `airDurationSeconds`, disabling actions. */
      airDurationSeconds: number;
      kind: "launch";
      peakHeight: number;
    }
  | {
      /** Landing impact burst when an airborne enemy touches down. */
      damageMultiplier: number;
      kind: "ground-bounce";
      radius: number;
    }
  | {
      /** Bonus damage when knocking an enemy into another enemy or a wall. */
      collisionRadius: number;
      damageMultiplier: number;
      kind: "collision-damage";
    }
  | {
      /** Delayed second strike at the original impact point. */
      damageRatio: number;
      delaySeconds: number;
      kind: "aftershock";
      radius: number;
    }
  | {
      /** Ghost repeat of the melee strike after a short offset. */
      damageRatio: number;
      delaySeconds: number;
      kind: "echo-strike";
      offsetDistance: number;
    }
  | {
      /** Spawns a traveling ink/energy wave from the strike arc. */
      damageRatio: number;
      kind: "shockwave";
      maxRange: number;
      speed: number;
    }
  | {
      /** Extra multiplier when hitting from behind the target's facing direction. */
      damageMultiplier: number;
      kind: "backstab";
    }
  | {
      /** Bonus multiplier when hitting inside the outer tip band of reach. */
      damageMultiplier: number;
      kind: "sweet-spot";
      minReachRatio: number;
    }
  | {
      /** Extra damage/crit when releasing charge inside the sweet window. */
      bonusCritChance: number;
      damageMultiplier: number;
      kind: "perfect-timing";
      windowEndRatio: number;
      windowStartRatio: number;
    }
  | {
      /** Hold input to continuously strike/spin while draining mana. */
      kind: "channeling";
      manaPerSecond: number;
      tickIntervalSeconds: number;
    }
  | {
      /** Bonus damage or instant execute against targets below `hpThreshold`. */
      damageMultiplier: number;
      hpThreshold: number;
      instantKillNonBoss: boolean;
      kind: "execution";
    }
  | {
      /** Grabs a weakened enemy and projects a damaging throw trajectory. */
      kind: "grab-and-throw";
      maxTargetHpRatio: number;
      throwDistance: number;
      throwDamageRatio: number;
    }
  | {
      /** Scales damage with attacker velocity immediately before impact. */
      bonusPerSpeedUnit: number;
      kind: "momentum";
      maxBonusRatio: number;
    };

/** Discriminant key for every extended melee behavior. */
export type ExtendedMeleeBehaviorKind = ExtendedMeleeBehavior["kind"];

/** Catalog entry for Sketchbook display and safe default instantiation. */
export interface MeleeBehaviorCatalogEntry {
  category: "displacement" | "followup" | "positional" | "timing";
  defaultBehavior: ExtendedMeleeBehavior;
  hint: string;
  label: string;
}

/** Canonical catalog of all 14 extended close-up combat behaviors. */
export const MELEE_BEHAVIOR_CATALOG = {
  aftershock: {
    category: "followup",
    defaultBehavior: {
      damageRatio: 0.6,
      delaySeconds: 0.45,
      kind: "aftershock",
      radius: 1.8,
    },
    hint: "Second delayed strike at impact",
    label: "Aftershock",
  },
  backstab: {
    category: "positional",
    defaultBehavior: { damageMultiplier: 1.65, kind: "backstab" },
    hint: "Bonus damage from behind",
    label: "Backstab",
  },
  channeling: {
    category: "timing",
    defaultBehavior: {
      kind: "channeling",
      manaPerSecond: 14,
      tickIntervalSeconds: 0.22,
    },
    hint: "Hold to continuously strike",
    label: "Channeling",
  },
  "collision-damage": {
    category: "displacement",
    defaultBehavior: {
      collisionRadius: 0.85,
      damageMultiplier: 0.75,
      kind: "collision-damage",
    },
    hint: "Slamming foes deals bonus dmg",
    label: "Collision Slam",
  },
  "echo-strike": {
    category: "followup",
    defaultBehavior: {
      damageRatio: 0.55,
      delaySeconds: 0.28,
      kind: "echo-strike",
      offsetDistance: 0.5,
    },
    hint: "Ghost repeats your strike",
    label: "Echo Strike",
  },
  execution: {
    category: "positional",
    defaultBehavior: {
      damageMultiplier: 2.0,
      hpThreshold: 0.25,
      instantKillNonBoss: true,
      kind: "execution",
    },
    hint: "Finishes low-HP targets",
    label: "Execution",
  },
  "grab-and-throw": {
    category: "displacement",
    defaultBehavior: {
      kind: "grab-and-throw",
      maxTargetHpRatio: 0.5,
      throwDamageRatio: 1.25,
      throwDistance: 4.5,
    },
    hint: "Throws weaker foes into packs",
    label: "Grab & Throw",
  },
  "ground-bounce": {
    category: "displacement",
    defaultBehavior: {
      damageMultiplier: 0.65,
      kind: "ground-bounce",
      radius: 1.9,
    },
    hint: "Landing sends out a shock ring",
    label: "Ground Bounce",
  },
  launch: {
    category: "displacement",
    defaultBehavior: {
      airDurationSeconds: 0.75,
      kind: "launch",
      peakHeight: 1.4,
    },
    hint: "Pops enemies airborne",
    label: "Launch",
  },
  momentum: {
    category: "positional",
    defaultBehavior: {
      bonusPerSpeedUnit: 0.12,
      kind: "momentum",
      maxBonusRatio: 0.85,
    },
    hint: "Faster movement = harder hit",
    label: "Momentum",
  },
  "perfect-timing": {
    category: "timing",
    defaultBehavior: {
      bonusCritChance: 0.5,
      damageMultiplier: 1.45,
      kind: "perfect-timing",
      windowEndRatio: 0.88,
      windowStartRatio: 0.68,
    },
    hint: "Gold release window bonus",
    label: "Perfect Timing",
  },
  pull: {
    category: "displacement",
    defaultBehavior: { kind: "pull", pullDistance: 1.8 },
    hint: "Drags enemies closer",
    label: "Pull",
  },
  shockwave: {
    category: "followup",
    defaultBehavior: {
      damageRatio: 0.65,
      kind: "shockwave",
      maxRange: 5.5,
      speed: 10,
    },
    hint: "Launches a traveling wave",
    label: "Shockwave",
  },
  "sweet-spot": {
    category: "positional",
    defaultBehavior: {
      damageMultiplier: 1.4,
      kind: "sweet-spot",
      minReachRatio: 0.68,
    },
    hint: "Outer tip deals bonus damage",
    label: "Sweet Spot",
  },
} satisfies Record<ExtendedMeleeBehaviorKind, MeleeBehaviorCatalogEntry>;

/** Reason a channeled melee attack stopped. */
export type ChannelStopReason =
  | "death"
  | "downed"
  | "insufficient-mana"
  | "interrupted"
  | "manual"
  | "release"
  | "stunned"
  | "window-blur";

/** Airborne state for a launched enemy. */
export interface AirborneState {
  airDurationSeconds: number;
  elapsedSeconds: number;
  height: number;
  peakHeight: number;
}

/** Extended airborne state with disable flag and once-only landing guard. */
export interface ExtendedAirborneState extends AirborneState {
  castId: string;
  disabled: boolean;
  landingConsumed: boolean;
  pendingBounce: {
    baseDamage: number;
    damageMultiplier: number;
    radius: number;
  } | null;
  sourceActorId: string;
}

/** Frozen cast snapshot retained by delayed strikes and traveling shockwaves. */
export interface MeleeStrikeSnapshot {
  actorId: string;
  aimDir: GridPoint;
  baseDamage: number;
  castId: string;
  chargeRatio: number;
  critChance: number;
  critMultiplier: number;
  depth: number;
  fullCircle: boolean;
  origin: GridPoint;
  reach: number;
  statuses: ExtendedStatusId[];
  weaponKind: MeleeWeaponKind;
  widthMultiplier: number;
}

/** Scheduled follow-up strike descriptor (aftershock / echo). */
export interface ScheduledMeleeStrike {
  damageRatio: number;
  delayRemainingSeconds: number;
  id: string;
  kind: "aftershock" | "echo-strike";
  position: GridPoint;
  radius: number;
}

/** Scheduled follow-up strike retaining the original cast snapshot. */
export interface ExtendedScheduledMeleeStrike extends ScheduledMeleeStrike {
  offsetDirection?: GridPoint;
  snapshot: MeleeStrikeSnapshot;
}

/** Live traveling shockwave spawned from a melee cast snapshot. */
export interface TravelingShockwaveState {
  alive: boolean;
  damage: number;
  damageRatio: number;
  direction: GridPoint;
  hitEnemyIds: string[];
  id: string;
  maxRange: number;
  origin: GridPoint;
  position: GridPoint;
  radius: number;
  snapshot: MeleeStrikeSnapshot;
  speed: number;
  traveledDistance: number;
}

/** Live channeling melee state while player holds attack. */
export interface ChannelingMeleeState {
  active: boolean;
  elapsedSeconds: number;
  stopReason?: ChannelStopReason;
  tickAccumulator: number;
}

/** Guard inputs that terminate an active channeled melee attack immediately. */
export interface ChannelStopGuards {
  dead?: boolean;
  downed?: boolean;
  interrupted?: boolean;
  released?: boolean;
  stunned?: boolean;
  windowBlurred?: boolean;
}

/** Peer collision candidate passed to swept displacement resolution. */
export interface DisplacementPeerTarget {
  id: string;
  position: GridPoint;
  radius: number;
}

/** Outcome of resolving a swept pull, knockback, or grab-and-throw move. */
export interface DisplacementResolutionResult {
  clampedByWall: boolean;
  collidedPeerIds: string[];
  distanceMoved: number;
  endPos: GridPoint;
  startPos: GridPoint;
}

/** Combined positional and timing modifier breakdown for a single melee hit. */
export interface MeleeHitModifierEvaluation {
  backstabTriggered: boolean;
  bonusCritChance: number;
  bossResistedExecution: boolean;
  executionTriggered: boolean;
  instantKill: boolean;
  momentumMultiplier: number;
  perfectTimingTriggered: boolean;
  sweetSpotTriggered: boolean;
  totalDamageMultiplier: number;
}

/**
 * Computes a world-space displacement dragging `targetPos` toward `anchorPos`.
 * @param targetPos - Struck enemy position
 * @param anchorPos - Pull destination (usually attacker)
 * @param pullDistance - Desired pull units
 * @param stopGap - Minimum gap preserved between attacker and enemy
 * @returns Delta vector to add to `targetPos`
 */
export function computePullVector(
  targetPos: GridPoint,
  anchorPos: GridPoint,
  pullDistance: number,
  stopGap = 0.75,
): GridPoint {
  const dx = anchorPos.x - targetPos.x;
  const dy = anchorPos.y - targetPos.y;
  const dist = Math.hypot(dx, dy);
  if (dist <= stopGap || pullDistance <= 0) return { x: 0, y: 0 };
  const clamped = Math.min(pullDistance, dist - stopGap);
  return { x: (dx / dist) * clamped, y: (dy / dist) * clamped };
}

/**
 * Advances an airborne enemy along a parabolic arc and reports landing.
 * @param current - Existing airborne state
 * @param dtSeconds - Elapsed time step
 * @returns Next airborne state (or `null` when landed) plus `landed` flag
 */
export function stepAirborneState(
  current: AirborneState,
  dtSeconds: number,
): { landed: boolean; state: AirborneState | null } {
  const elapsed = current.elapsedSeconds + Math.max(0, dtSeconds);
  if (elapsed >= current.airDurationSeconds) {
    return { landed: true, state: null };
  }
  const t = elapsed / Math.max(0.01, current.airDurationSeconds);
  const height = Math.sin(t * Math.PI) * current.peakHeight;
  return {
    landed: false,
    state: { ...current, elapsedSeconds: elapsed, height },
  };
}

/**
 * Evaluates collision slam damage when a knocked-back enemy hits a wall or peer.
 * @param baseDamage - Original strike damage
 * @param collidedWithWall - Whether target slammed into a world boundary
 * @param collidedEnemyIds - IDs of other enemies struck during knockback
 * @param multiplier - Collision damage ratio
 * @returns Bonus self-damage and per-peer collision damage
 */
export function evaluateCollisionDamage(
  baseDamage: number,
  collidedWithWall: boolean,
  collidedEnemyIds: readonly string[],
  multiplier: number,
): { peerDamage: number; peerIds: string[]; selfDamage: number } {
  const impact = Math.max(1, Math.round(baseDamage * Math.max(0, multiplier)));
  const hitAny = collidedWithWall || collidedEnemyIds.length > 0;
  return {
    peerDamage: collidedEnemyIds.length > 0 ? impact : 0,
    peerIds: [...collidedEnemyIds],
    selfDamage: hitAny ? impact : 0,
  };
}

/**
 * Returns `multiplier` when attacking from behind the target's horizontal facing.
 * @param attackerPos - Attacker position
 * @param targetPos - Target position
 * @param targetFacing - Target horizontal facing (`-1` left, `1` right)
 * @param multiplier - Backstab damage multiplier
 * @returns `multiplier` on backstab, otherwise `1`
 */
export function evaluateBackstabMultiplier(
  attackerPos: GridPoint,
  targetPos: GridPoint,
  targetFacing: -1 | 1,
  multiplier: number,
): number {
  const dx = attackerPos.x - targetPos.x;
  const isBehind = targetFacing === 1 ? dx < -0.1 : dx > 0.1;
  return isBehind ? Math.max(1, multiplier) : 1;
}

/**
 * Grants a sweet-spot bonus when hitting near the outer tip of weapon reach.
 * @param hitDistance - Distance from attacker to target
 * @param maxReach - Effective melee reach
 * @param minReachRatio - Threshold fraction (e.g. `0.68`)
 * @param multiplier - Sweet-spot damage multiplier
 * @returns `multiplier` inside sweet spot, otherwise `1`
 */
export function evaluateSweetSpotMultiplier(
  hitDistance: number,
  maxReach: number,
  minReachRatio: number,
  multiplier: number,
): number {
  if (maxReach <= 0) return 1;
  const ratio = hitDistance / maxReach;
  return ratio >= minReachRatio && ratio <= 1.15 ? Math.max(1, multiplier) : 1;
}

/**
 * Checks whether a released charge falls inside the perfect-timing window.
 * @param chargeRatio - Normalized charge `[0, 1]`
 * @param windowStartRatio - Window start fraction
 * @param windowEndRatio - Window end fraction
 * @param damageMultiplier - Bonus damage multiplier inside window
 * @param bonusCritChance - Extra crit chance inside window
 * @returns Whether timing was perfect and the bonuses earned
 */
export function evaluatePerfectTimingCharge(
  chargeRatio: number,
  windowStartRatio: number,
  windowEndRatio: number,
  damageMultiplier: number,
  bonusCritChance: number,
): { bonusCritChance: number; damageMultiplier: number; isPerfect: boolean } {
  const isPerfect =
    chargeRatio >= windowStartRatio && chargeRatio <= windowEndRatio;
  return {
    bonusCritChance: isPerfect ? bonusCritChance : 0,
    damageMultiplier: isPerfect ? damageMultiplier : 1,
    isPerfect,
  };
}

/**
 * Evaluates execution bonus damage or instant-kill eligibility for low-HP targets.
 * @param targetHealth - Current target HP
 * @param targetMaxHealth - Target max HP
 * @param isBoss - Bosses resist instant kills
 * @param config - Execution configuration
 * @returns Whether to instant-kill and what damage multiplier applies
 */
export function evaluateExecutionBonus(
  targetHealth: number,
  targetMaxHealth: number,
  isBoss: boolean,
  config: Extract<ExtendedMeleeBehavior, { kind: "execution" }>,
): { damageMultiplier: number; instantKill: boolean } {
  if (targetMaxHealth <= 0) return { damageMultiplier: 1, instantKill: false };
  const hpRatio = targetHealth / targetMaxHealth;
  if (hpRatio > config.hpThreshold) {
    return { damageMultiplier: 1, instantKill: false };
  }
  return {
    damageMultiplier: Math.max(1, config.damageMultiplier),
    instantKill: config.instantKillNonBoss && !isBoss,
  };
}

/**
 * Scales melee damage based on attacker velocity magnitude prior to impact.
 * @param velocity - Attacker velocity vector
 * @param bonusPerSpeedUnit - Extra multiplier per unit/s of speed
 * @param maxBonusRatio - Maximum added ratio (`0.85` = up to `1.85x`)
 * @returns Total damage multiplier `>= 1`
 */
export function evaluateMomentumMultiplier(
  velocity: GridPoint,
  bonusPerSpeedUnit: number,
  maxBonusRatio: number,
): number {
  const speed = Math.hypot(velocity.x, velocity.y);
  const bonus = Math.min(maxBonusRatio, speed * Math.max(0, bonusPerSpeedUnit));
  return 1 + bonus;
}

/**
 * Advances a channeled melee attack while draining mana per second.
 * @param state - Active channeling state
 * @param availableMana - Current player mana
 * @param dtSeconds - Elapsed time step
 * @param config - Channeling configuration
 * @returns Updated state, mana spent, and whether a strike tick fired
 */
export function stepChannelingMelee(
  state: ChannelingMeleeState,
  availableMana: number,
  dtSeconds: number,
  config: Extract<ExtendedMeleeBehavior, { kind: "channeling" }>,
): {
  manaSpent: number;
  shouldStop: boolean;
  state: ChannelingMeleeState;
  tickFired: boolean;
} {
  if (!state.active) {
    return { manaSpent: 0, shouldStop: false, state, tickFired: false };
  }
  const dt = Math.max(0, dtSeconds);
  const manaNeeded = config.manaPerSecond * dt;
  if (availableMana < manaNeeded) {
    return {
      manaSpent: 0,
      shouldStop: true,
      state: { ...state, active: false },
      tickFired: false,
    };
  }
  let acc = state.tickAccumulator + dt;
  let tickFired = false;
  if (acc >= config.tickIntervalSeconds) {
    acc -= config.tickIntervalSeconds;
    tickFired = true;
  }
  return {
    manaSpent: manaNeeded,
    shouldStop: false,
    state: {
      active: true,
      elapsedSeconds: state.elapsedSeconds + dt,
      tickAccumulator: acc,
    },
    tickFired,
  };
}

/**
 * Validates grab eligibility and computes the projected landing point for a throw.
 * @param targetHpRatio - Target current HP / max HP
 * @param startPos - Starting position
 * @param aimDir - Throw direction vector
 * @param config - Grab-and-throw configuration
 * @returns Whether grab succeeds and landing position
 */
export function computeGrabThrowTrajectory(
  targetHpRatio: number,
  startPos: GridPoint,
  aimDir: GridPoint,
  config: Extract<ExtendedMeleeBehavior, { kind: "grab-and-throw" }>,
): { canGrab: boolean; endPos: GridPoint } {
  if (targetHpRatio > config.maxTargetHpRatio) {
    return { canGrab: false, endPos: { ...startPos } };
  }
  const len = Math.hypot(aimDir.x, aimDir.y);
  const dx = len > 0.0001 ? aimDir.x / len : 1;
  const dy = len > 0.0001 ? aimDir.y / len : 0;
  return {
    canGrab: true,
    endPos: {
      x: startPos.x + dx * config.throwDistance,
      y: startPos.y + dy * config.throwDistance,
    },
  };
}

/**
 * Advances scheduled delayed melee strikes (aftershocks & echo strikes).
 * @param queue - Pending scheduled strikes
 * @param dtSeconds - Elapsed time step
 * @returns Strikes ready to fire this tick and remaining queue
 */
export function stepScheduledMeleeStrikes(
  queue: readonly ScheduledMeleeStrike[],
  dtSeconds: number,
): { ready: ScheduledMeleeStrike[]; remaining: ScheduledMeleeStrike[] } {
  const dt = Math.max(0, dtSeconds);
  const ready: ScheduledMeleeStrike[] = [];
  const remaining: ScheduledMeleeStrike[] = [];
  for (const item of queue) {
    const nextDelay = item.delayRemainingSeconds - dt;
    if (nextDelay <= 0) {
      ready.push({ ...item, delayRemainingSeconds: 0 });
    } else {
      remaining.push({ ...item, delayRemainingSeconds: nextDelay });
    }
  }
  return { ready, remaining };
}

/**
 * Computes the closest point projection parameter `t` in `[0, 1]` and
 * perpendicular distance from `point` to segment `a -> b`.
 */
function segmentPointDistance(
  a: GridPoint,
  b: GridPoint,
  point: GridPoint,
): { dist: number; t: number } {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abLenSq = abx * abx + aby * aby;
  if (abLenSq <= 0.000001) {
    return { dist: Math.hypot(point.x - a.x, point.y - a.y), t: 0 };
  }
  const t = Math.max(
    0,
    Math.min(1, ((point.x - a.x) * abx + (point.y - a.y) * aby) / abLenSq),
  );
  const cx = a.x + abx * t;
  const cy = a.y + aby * t;
  return { dist: Math.hypot(point.x - cx, point.y - cy), t };
}

/**
 * Resolves a swept displacement (knockback, pull, or grab-and-throw) against
 * walls and peer entities, stopping cleanly at the first wall clamp and
 * returning every peer struck along the segment in travel order.
 * @param startPos - Starting world position
 * @param desiredEndPos - Unclamped destination position
 * @param peers - Nearby peers eligible for collision damage
 * @param collisionRadius - Swept radius of the displaced entity
 * @param resolveCollision - World boundary / obstacle clamping function
 * @param isWalkable - Optional walkability test for solid walls
 * @param excludedIds - Entity IDs to ignore (typically the displaced target)
 * @returns Clamped landing point, wall hit flag, and ordered peer IDs hit
 */
export function resolveSweptDisplacement(
  startPos: GridPoint,
  desiredEndPos: GridPoint,
  peers: readonly DisplacementPeerTarget[],
  collisionRadius: number,
  resolveCollision: (point: GridPoint) => GridPoint,
  isWalkable?: (point: GridPoint) => boolean,
  excludedIds: readonly string[] = [],
): DisplacementResolutionResult {
  const excluded = new Set(excludedIds);
  const dx = desiredEndPos.x - startPos.x;
  const dy = desiredEndPos.y - startPos.y;
  const totalDist = Math.hypot(dx, dy);

  let endPos = { ...startPos };
  let clampedByWall = false;

  if (totalDist > 0.0001) {
    const steps = Math.max(1, Math.ceil(totalDist / 0.25));
    let lastValid = { ...startPos };
    for (let i = 1; i <= steps; i += 1) {
      const frac = i / steps;
      const candidate = {
        x: startPos.x + dx * frac,
        y: startPos.y + dy * frac,
      };
      const resolved = resolveCollision(candidate);
      const movedOffLine =
        Math.hypot(resolved.x - candidate.x, resolved.y - candidate.y) > 0.01;
      const blocked = isWalkable ? !isWalkable(resolved) : false;
      if (blocked) {
        clampedByWall = true;
        break;
      }
      if (movedOffLine) {
        lastValid = { ...resolved };
        clampedByWall = true;
        break;
      }
      lastValid = { ...resolved };
    }
    endPos = lastValid;
  }

  const hits: Array<{ id: string; t: number }> = [];
  for (const peer of peers) {
    if (excluded.has(peer.id)) continue;
    const hitRange = Math.max(0, collisionRadius) + Math.max(0, peer.radius);
    const { dist, t } = segmentPointDistance(startPos, endPos, peer.position);
    if (dist <= hitRange) {
      hits.push({ id: peer.id, t });
    }
  }
  hits.sort((a, b) => a.t - b.t || a.id.localeCompare(b.id));

  return {
    clampedByWall,
    collidedPeerIds: hits.map((h) => h.id),
    distanceMoved: Math.hypot(endPos.x - startPos.x, endPos.y - startPos.y),
    endPos,
    startPos: { ...startPos },
  };
}

/**
 * Creates a fresh airborne state for a launched enemy with disable active and
 * the once-only landing guard unarmed.
 * @param config - Launch behavior configuration
 * @param castId - Originating cast ID
 * @param sourceActorId - Attacking actor ID
 * @param bounce - Optional ground-bounce payload armed on this launch
 * @returns Initialized `ExtendedAirborneState`
 */
export function createAirborneLaunchState(
  config: Extract<ExtendedMeleeBehavior, { kind: "launch" }>,
  castId: string,
  sourceActorId: string,
  bounce: {
    baseDamage: number;
    damageMultiplier: number;
    radius: number;
  } | null = null,
): ExtendedAirborneState {
  return {
    airDurationSeconds: Math.max(0.05, config.airDurationSeconds),
    castId,
    disabled: true,
    elapsedSeconds: 0,
    height: 0.05,
    landingConsumed: false,
    peakHeight: Math.max(0.1, config.peakHeight),
    pendingBounce: bounce ? { ...bounce } : null,
    sourceActorId,
  };
}

/**
 * Advances an extended airborne state while guaranteeing landing and any
 * ground-bounce burst fire **at most once** per launch.
 * @param current - Current extended airborne state
 * @param dtSeconds - Elapsed time step
 * @returns Updated state (`null` once landed), disable flag, and bounce payload once
 */
export function stepAirborneWithLandingGuard(
  current: ExtendedAirborneState,
  dtSeconds: number,
): {
  disabled: boolean;
  landed: boolean;
  state: ExtendedAirborneState | null;
  triggerBounce: {
    baseDamage: number;
    damageMultiplier: number;
    radius: number;
  } | null;
} {
  if (current.landingConsumed) {
    return {
      disabled: false,
      landed: false,
      state: null,
      triggerBounce: null,
    };
  }
  const stepped = stepAirborneState(current, dtSeconds);
  if (stepped.landed || !stepped.state) {
    const bounce = current.pendingBounce ? { ...current.pendingBounce } : null;
    return {
      disabled: false,
      landed: true,
      state: null,
      triggerBounce: bounce,
    };
  }
  return {
    disabled: true,
    landed: false,
    state: {
      ...current,
      elapsedSeconds: stepped.state.elapsedSeconds,
      height: stepped.state.height,
    },
    triggerBounce: null,
  };
}

/**
 * Stops a channeled melee attack cleanly with an explicit stop reason.
 * @param state - Active channeling state
 * @param reason - Cause of termination
 * @returns Stopped channel state
 */
export function stopChannelingMelee(
  state: ChannelingMeleeState,
  reason: ChannelStopReason,
): ChannelingMeleeState {
  return {
    active: false,
    elapsedSeconds: state.elapsedSeconds,
    stopReason: reason,
    tickAccumulator: 0,
  };
}

/**
 * Advances a channeled melee attack while enforcing stop guards for release,
 * interruption, stun, death, downed state, window blur, and insufficient mana.
 * @param state - Active channeling state
 * @param availableMana - Current player mana
 * @param dtSeconds - Elapsed time step
 * @param config - Channeling behavior configuration
 * @param guards - External cancellation/interruption flags
 * @returns Updated state, mana spent, tick flag, and optional stop reason
 */
export function stepChannelingMeleeWithGuards(
  state: ChannelingMeleeState,
  availableMana: number,
  dtSeconds: number,
  config: Extract<ExtendedMeleeBehavior, { kind: "channeling" }>,
  guards: ChannelStopGuards = {},
): {
  manaSpent: number;
  shouldStop: boolean;
  state: ChannelingMeleeState;
  stopReason?: ChannelStopReason;
  tickFired: boolean;
} {
  if (!state.active) {
    return {
      manaSpent: 0,
      shouldStop: false,
      state,
      stopReason: state.stopReason,
      tickFired: false,
    };
  }

  let guardReason: ChannelStopReason | undefined;
  if (guards.dead) guardReason = "death";
  else if (guards.downed) guardReason = "downed";
  else if (guards.stunned) guardReason = "stunned";
  else if (guards.interrupted) guardReason = "interrupted";
  else if (guards.windowBlurred) guardReason = "window-blur";
  else if (guards.released) guardReason = "release";

  if (guardReason) {
    return {
      manaSpent: 0,
      shouldStop: true,
      state: stopChannelingMelee(state, guardReason),
      stopReason: guardReason,
      tickFired: false,
    };
  }

  const baseStep = stepChannelingMelee(state, availableMana, dtSeconds, config);
  if (baseStep.shouldStop) {
    return {
      manaSpent: 0,
      shouldStop: true,
      state: stopChannelingMelee(state, "insufficient-mana"),
      stopReason: "insufficient-mana",
      tickFired: false,
    };
  }
  return {
    manaSpent: baseStep.manaSpent,
    shouldStop: false,
    state: baseStep.state,
    tickFired: baseStep.tickFired,
  };
}

/**
 * Creates a delayed aftershock anchored at the original impact point and
 * carrying the original cast snapshot.
 * @param id - Unique scheduled strike ID
 * @param impactPos - Original impact position
 * @param config - Aftershock configuration
 * @param snapshot - Frozen cast snapshot
 * @returns Extended scheduled melee strike descriptor
 */
export function createScheduledAftershock(
  id: string,
  impactPos: GridPoint,
  config: Extract<ExtendedMeleeBehavior, { kind: "aftershock" }>,
  snapshot: MeleeStrikeSnapshot,
): ExtendedScheduledMeleeStrike {
  return {
    damageRatio: Math.max(0.05, config.damageRatio),
    delayRemainingSeconds: Math.max(0, config.delaySeconds),
    id,
    kind: "aftershock",
    position: { ...impactPos },
    radius: Math.max(0.25, config.radius),
    snapshot: {
      ...snapshot,
      aimDir: { ...snapshot.aimDir },
      origin: { ...snapshot.origin },
      statuses: [...snapshot.statuses],
    },
  };
}

/**
 * Creates a delayed ghost echo strike offset along the original cast aim
 * direction and carrying the original cast snapshot.
 * @param id - Unique scheduled strike ID
 * @param origin - Original cast origin position
 * @param aimDir - Original cast aim vector
 * @param config - Echo-strike configuration
 * @param snapshot - Frozen cast snapshot
 * @returns Extended scheduled melee strike descriptor
 */
export function createScheduledEchoStrike(
  id: string,
  origin: GridPoint,
  aimDir: GridPoint,
  config: Extract<ExtendedMeleeBehavior, { kind: "echo-strike" }>,
  snapshot: MeleeStrikeSnapshot,
): ExtendedScheduledMeleeStrike {
  const len = Math.hypot(aimDir.x, aimDir.y);
  const dx = len > 0.0001 ? aimDir.x / len : 1;
  const dy = len > 0.0001 ? aimDir.y / len : 0;
  return {
    damageRatio: Math.max(0.05, config.damageRatio),
    delayRemainingSeconds: Math.max(0, config.delaySeconds),
    id,
    kind: "echo-strike",
    offsetDirection: { x: dx, y: dy },
    position: {
      x: origin.x + dx * config.offsetDistance,
      y: origin.y + dy * config.offsetDistance,
    },
    radius: Math.max(0.5, snapshot.reach),
    snapshot: {
      ...snapshot,
      aimDir: { x: dx, y: dy },
      origin: { ...snapshot.origin },
      statuses: [...snapshot.statuses],
    },
  };
}

/**
 * Spawns a traveling shockwave initialized from the original melee cast
 * snapshot.
 * @param id - Unique shockwave ID
 * @param origin - Spawn position
 * @param direction - Travel direction vector
 * @param config - Shockwave behavior configuration
 * @param snapshot - Frozen cast snapshot
 * @param waveRadius - Lateral hit radius of the traveling wave
 * @returns Initialized `TravelingShockwaveState`
 */
export function createShockwaveState(
  id: string,
  origin: GridPoint,
  direction: GridPoint,
  config: Extract<ExtendedMeleeBehavior, { kind: "shockwave" }>,
  snapshot: MeleeStrikeSnapshot,
  waveRadius = 0.85,
): TravelingShockwaveState {
  const len = Math.hypot(direction.x, direction.y);
  const dx = len > 0.0001 ? direction.x / len : 1;
  const dy = len > 0.0001 ? direction.y / len : 0;
  return {
    alive: true,
    damage: Math.max(1, Math.round(snapshot.baseDamage * config.damageRatio)),
    damageRatio: Math.max(0.05, config.damageRatio),
    direction: { x: dx, y: dy },
    hitEnemyIds: [],
    id,
    maxRange: Math.max(0.5, config.maxRange),
    origin: { ...origin },
    position: { ...origin },
    radius: Math.max(0.25, waveRadius),
    snapshot: {
      ...snapshot,
      aimDir: { x: dx, y: dy },
      origin: { ...snapshot.origin },
      statuses: [...snapshot.statuses],
    },
    speed: Math.max(0.5, config.speed),
    traveledDistance: 0,
  };
}

/**
 * Advances a traveling melee shockwave along its cast direction, matching
 * newly crossed enemies at most once per wave and stopping cleanly at walls
 * or `maxRange`.
 * @param wave - Active traveling shockwave
 * @param dtSeconds - Elapsed time step
 * @param enemies - Live enemy targets with positions and radii
 * @param resolveCollision - Optional wall/bounds clamping callback
 * @param isWalkable - Optional walkability predicate for solid walls
 * @returns Updated wave state, newly hit enemy IDs, wall/expiry flags
 */
export function stepTravelingShockwave(
  wave: TravelingShockwaveState,
  dtSeconds: number,
  enemies: readonly DisplacementPeerTarget[],
  resolveCollision?: (point: GridPoint) => GridPoint,
  isWalkable?: (point: GridPoint) => boolean,
): {
  expired: boolean;
  hitEnemyIds: string[];
  hitWall: boolean;
  wave: TravelingShockwaveState;
} {
  if (!wave.alive) {
    return { expired: true, hitEnemyIds: [], hitWall: false, wave };
  }
  const dt = Math.max(0, dtSeconds);
  const remaining = Math.max(0, wave.maxRange - wave.traveledDistance);
  const stepDist = Math.min(remaining, wave.speed * dt);
  const startPos = { ...wave.position };
  const desiredEnd = {
    x: startPos.x + wave.direction.x * stepDist,
    y: startPos.y + wave.direction.y * stepDist,
  };

  let endPos = desiredEnd;
  let hitWall = false;
  if (resolveCollision) {
    const swept = resolveSweptDisplacement(
      startPos,
      desiredEnd,
      [],
      wave.radius * 0.25,
      resolveCollision,
      isWalkable,
    );
    endPos = swept.endPos;
    hitWall = swept.clampedByWall;
  }

  const moved = Math.hypot(endPos.x - startPos.x, endPos.y - startPos.y);
  const nextTraveled = wave.traveledDistance + moved;
  const expired = hitWall || nextTraveled >= wave.maxRange - 0.001;
  const alreadyHit = new Set(wave.hitEnemyIds);
  const newlyHit: Array<{ id: string; t: number }> = [];

  for (const enemy of enemies) {
    if (alreadyHit.has(enemy.id)) continue;
    const { dist, t } = segmentPointDistance(startPos, endPos, enemy.position);
    if (dist <= wave.radius + Math.max(0, enemy.radius)) {
      newlyHit.push({ id: enemy.id, t });
    }
  }
  newlyHit.sort((a, b) => a.t - b.t || a.id.localeCompare(b.id));
  const hitIds = newlyHit.map((h) => h.id);

  return {
    expired,
    hitEnemyIds: hitIds,
    hitWall,
    wave: {
      ...wave,
      alive: !expired,
      hitEnemyIds: [...wave.hitEnemyIds, ...hitIds],
      position: endPos,
      traveledDistance: nextTraveled,
    },
  };
}

/**
 * Evaluates all positional and timing melee modifiers (`backstab`,
 * `sweet-spot`, `perfect-timing`, `momentum`, `execution`) for a single hit.
 * Bosses always resist instant execution while still taking bonus multiplier
 * damage when below `hpThreshold`.
 * @param params - Hit geometry, attacker velocity, charge ratio, target HP, and behaviors
 * @returns Composed multiplier, bonus crit chance, instant-kill flag, and trigger breakdown
 */
export function evaluateMeleeHitModifiers(params: {
  attackerPos: GridPoint;
  attackerVelocity: GridPoint;
  behaviors: readonly ExtendedMeleeBehavior[];
  chargeRatio: number;
  isBoss: boolean;
  maxReach: number;
  targetFacing: -1 | 1;
  targetHealth: number;
  targetMaxHealth: number;
  targetPos: GridPoint;
}): MeleeHitModifierEvaluation {
  let totalDamageMultiplier = 1;
  let bonusCritChance = 0;
  let instantKill = false;
  let backstabTriggered = false;
  let sweetSpotTriggered = false;
  let perfectTimingTriggered = false;
  let executionTriggered = false;
  let bossResistedExecution = false;
  let momentumMultiplier = 1;

  const hitDistance = Math.hypot(
    params.targetPos.x - params.attackerPos.x,
    params.targetPos.y - params.attackerPos.y,
  );

  for (const beh of params.behaviors) {
    if (beh.kind === "backstab") {
      const mult = evaluateBackstabMultiplier(
        params.attackerPos,
        params.targetPos,
        params.targetFacing,
        beh.damageMultiplier,
      );
      if (mult > 1) {
        backstabTriggered = true;
        totalDamageMultiplier *= mult;
      }
    } else if (beh.kind === "sweet-spot") {
      const mult = evaluateSweetSpotMultiplier(
        hitDistance,
        params.maxReach,
        beh.minReachRatio,
        beh.damageMultiplier,
      );
      if (mult > 1) {
        sweetSpotTriggered = true;
        totalDamageMultiplier *= mult;
      }
    } else if (beh.kind === "perfect-timing") {
      const timing = evaluatePerfectTimingCharge(
        params.chargeRatio,
        beh.windowStartRatio,
        beh.windowEndRatio,
        beh.damageMultiplier,
        beh.bonusCritChance,
      );
      if (timing.isPerfect) {
        perfectTimingTriggered = true;
        totalDamageMultiplier *= timing.damageMultiplier;
        bonusCritChance += timing.bonusCritChance;
      }
    } else if (beh.kind === "momentum") {
      const mult = evaluateMomentumMultiplier(
        params.attackerVelocity,
        beh.bonusPerSpeedUnit,
        beh.maxBonusRatio,
      );
      momentumMultiplier = Math.max(momentumMultiplier, mult);
      totalDamageMultiplier *= mult;
    } else if (beh.kind === "execution") {
      const exec = evaluateExecutionBonus(
        params.targetHealth,
        params.targetMaxHealth,
        params.isBoss,
        beh,
      );
      if (exec.damageMultiplier > 1 || exec.instantKill) {
        executionTriggered = true;
        totalDamageMultiplier *= exec.damageMultiplier;
      }
      if (
        params.isBoss &&
        beh.instantKillNonBoss &&
        params.targetMaxHealth > 0 &&
        params.targetHealth / params.targetMaxHealth <= beh.hpThreshold
      ) {
        bossResistedExecution = true;
      }
      if (exec.instantKill) {
        instantKill = true;
      }
    }
  }

  return {
    backstabTriggered,
    bonusCritChance,
    bossResistedExecution,
    executionTriggered,
    instantKill,
    momentumMultiplier,
    perfectTimingTriggered,
    sweetSpotTriggered,
    totalDamageMultiplier,
  };
}

/**
 * Validates grab-and-throw eligibility and resolves the thrown target's swept
 * trajectory against walls and peer enemies.
 * @param targetId - ID of the thrown target
 * @param targetHpRatio - Target HP ratio in `[0, 1]`
 * @param isBoss - Bosses receive reduced throw distance (`0.25x`)
 * @param startPos - Starting position of the thrown target
 * @param throwDir - Throw direction vector
 * @param config - Grab-and-throw configuration
 * @param peers - Nearby peers eligible for throw collisions
 * @param collisionRadius - Radius used for swept collision checks
 * @param resolveCollision - World boundary / obstacle resolver
 * @param isWalkable - Optional walkability predicate
 * @returns Grab eligibility and swept displacement outcome
 */
export function resolveGrabAndThrowDisplacement(
  targetId: string,
  targetHpRatio: number,
  isBoss: boolean,
  startPos: GridPoint,
  throwDir: GridPoint,
  config: Extract<ExtendedMeleeBehavior, { kind: "grab-and-throw" }>,
  peers: readonly DisplacementPeerTarget[],
  collisionRadius: number,
  resolveCollision: (point: GridPoint) => GridPoint,
  isWalkable?: (point: GridPoint) => boolean,
): {
  canGrab: boolean;
  displacement: DisplacementResolutionResult | null;
} {
  const effectiveConfig = isBoss
    ? { ...config, throwDistance: config.throwDistance * 0.25 }
    : config;
  const traj = computeGrabThrowTrajectory(
    targetHpRatio,
    startPos,
    throwDir,
    effectiveConfig,
  );
  if (!traj.canGrab) {
    return { canGrab: false, displacement: null };
  }
  const displacement = resolveSweptDisplacement(
    startPos,
    traj.endPos,
    peers,
    collisionRadius,
    resolveCollision,
    isWalkable,
    [targetId],
  );
  return { canGrab: true, displacement };
}
