import type { AffinityPath } from "../data/regionContent";
import type { MeleeStatusApplication } from "./meleeSkills";
import {
  findFirstWallHit,
  findSweptProjectileInterceptions,
  type SweptCircleTarget,
  type WallSegment,
} from "./powerLab/projectiles/sweptCollision";
import type { GridPoint } from "./wandererSimulation";

/** Maximum nested payload trigger depth to prevent infinite spell chains. */
export const MAX_PAYLOAD_DEPTH = 3;

/** Maximum nested payload activations allowed in a single simulation step. */
export const MAX_PAYLOAD_ACTIVATIONS_PER_STEP = 16;

/** Lifecycle hook when a nested payload can fire. */
export type PayloadTriggerHook =
  "on-bounce" | "on-expire" | "on-impact" | "on-return" | "on-spawn";

/** Descriptor for a nested ability/effect emitted by a projectile payload. */
export interface ProjectilePayloadDescriptor {
  /** Whether payloads emitted by this hook are allowed to trigger child payloads. */
  canChain: boolean;
  /** Effect identifier executed by the host gameplay loop (e.g. `"ice-nova"`, `"lightning-zap"`). */
  effectId: string;
  hook: PayloadTriggerHook;
  /** Optional damage scaling ratio relative to the parent projectile. */
  damageRatio: number;
  /** Optional AoE radius override in world units. */
  radius: number;
}

/** Composable advanced ranged projectile behavior union. */
export type ExtendedProjectileBehavior =
  | {
      /** Attaches to the hit enemy or landing spot until triggered/expired. */
      attachDurationSeconds: number;
      detonateOnDeath: boolean;
      kind: "sticky";
    }
  | {
      /** Detonates in an AoE after `delaySeconds` following impact or stick. */
      damageMultiplier: number;
      delaySeconds: number;
      kind: "delayed-explosion";
      /** Optional radial knockback distance applied to enemies caught in the blast. */
      knockbackDist?: number;
      radius: number;
    }
  | {
      /** Orbits the player when no enemy is within homing range, breaking orbit to chase the next target. */
      angularSpeedRadPerSec: number;
      kind: "orbit-seeker";
      maxLifetimeSeconds: number;
      orbitRadius: number;
      /** Per-enemy cooldown in seconds before a returning seeker can strike that enemy again. */
      rehitCooldownSeconds?: number;
      /** When `true`, after hitting an enemy the seeker curves back into orbit around the player instead of disappearing. */
      returnToOrbitAfterHit?: boolean;
    }
  | {
      /** Expands size and damage smoothly over travel distance. */
      kind: "growing";
      maxDamageMultiplier: number;
      maxRadiusMultiplier: number;
      rampDistance: number;
    }
  | {
      /** Starts slower and accelerates up to `maxSpeedMultiplier`. */
      accelerationPerSecond: number;
      kind: "accelerating";
      maxSpeedMultiplier: number;
      startSpeedMultiplier: number;
    }
  | {
      /** Travels in a sinusoidal wave perpendicular to forward trajectory. */
      amplitude: number;
      frequencyRadPerSec: number;
      kind: "oscillating";
    }
  | {
      /** Orbits around its advancing forward center axis. */
      angularSpeedRadPerSec: number;
      kind: "spiral";
      spiralRadius: number;
    }
  | {
      /** Spawns smaller satellite orbs revolving around the parent projectile. */
      angularSpeedRadPerSec: number;
      count: number;
      damageRatio: number;
      kind: "satellite";
      orbitRadius: number;
    }
  | {
      /** Ricochets off world boundaries or wall normals up to `maxBounces`. */
      damageBonusPerBounce: number;
      kind: "wall-bounce";
      maxBounces: number;
    }
  | {
      /** Leaves a trail hazard descriptor every `intervalSeconds`. */
      hazardKind: "flame" | "frost" | "poison";
      intervalSeconds: number;
      kind: "trailing";
      trailRadius: number;
    }
  | {
      /** Remains suspended at max range dealing periodic damage. */
      durationSeconds: number;
      kind: "lingering";
      tickIntervalSeconds: number;
    }
  | {
      /** Destroys hostile enemy projectiles within `interceptRadius`. */
      interceptRadius: number;
      kind: "intercepting";
      maxIntercepts: number;
    }
  | {
      /** Waits stationary until an enemy enters `triggerRadius`. */
      armDelaySeconds: number;
      kind: "mine";
      maxWaitSeconds: number;
      triggerRadius: number;
    }
  | {
      /** Multi-shot projectiles fan outward then converge on `focusDistance`. */
      focusDistance: number;
      kind: "converging";
      spreadMultiplier: number;
    }
  | {
      /** Releases a nested payload on a projectile lifecycle hook. */
      kind: "payload";
      payload: ProjectilePayloadDescriptor;
    };

/** Discriminant key for every extended projectile behavior. */
export type ExtendedProjectileBehaviorKind = ExtendedProjectileBehavior["kind"];

/** Catalog metadata entry for Sketchbook display and safe default creation. */
export interface ProjectileBehaviorCatalogEntry {
  category: "flight" | "impact" | "payload" | "spatial" | "timing";
  defaultBehavior: ExtendedProjectileBehavior;
  hint: string;
  label: string;
}

/** Canonical catalog of all 14 advanced ranged projectile behaviors. */
export const PROJECTILE_BEHAVIOR_CATALOG = {
  accelerating: {
    category: "flight",
    defaultBehavior: {
      accelerationPerSecond: 1.8,
      kind: "accelerating",
      maxSpeedMultiplier: 2.2,
      startSpeedMultiplier: 0.45,
    },
    hint: "Starts slow, ramps up speed",
    label: "Accelerating",
  },
  converging: {
    category: "flight",
    defaultBehavior: {
      focusDistance: 5.5,
      kind: "converging",
      spreadMultiplier: 1.35,
    },
    hint: "Fans out then meets at a point",
    label: "Converging",
  },
  "delayed-explosion": {
    category: "impact",
    defaultBehavior: {
      damageMultiplier: 1.4,
      delaySeconds: 1.2,
      kind: "delayed-explosion",
      knockbackDist: 0.45,
      radius: 2.2,
    },
    hint: "Explodes shortly after impact",
    label: "Delayed Blast",
  },
  growing: {
    category: "impact",
    defaultBehavior: {
      kind: "growing",
      maxDamageMultiplier: 1.8,
      maxRadiusMultiplier: 2.1,
      rampDistance: 6.0,
    },
    hint: "Larger & stronger over distance",
    label: "Growing",
  },
  intercepting: {
    category: "spatial",
    defaultBehavior: {
      interceptRadius: 0.9,
      kind: "intercepting",
      maxIntercepts: 3,
    },
    hint: "Destroys enemy projectiles",
    label: "Intercepting",
  },
  lingering: {
    category: "timing",
    defaultBehavior: {
      durationSeconds: 2.5,
      kind: "lingering",
      tickIntervalSeconds: 0.45,
    },
    hint: "Hovers at end dealing ticks",
    label: "Lingering",
  },
  mine: {
    category: "timing",
    defaultBehavior: {
      armDelaySeconds: 0.35,
      kind: "mine",
      maxWaitSeconds: 10.0,
      triggerRadius: 1.5,
    },
    hint: "Waits until a foe steps near",
    label: "Mine Trap",
  },
  "orbit-seeker": {
    category: "flight",
    defaultBehavior: {
      angularSpeedRadPerSec: 3.4,
      kind: "orbit-seeker",
      maxLifetimeSeconds: 10,
      orbitRadius: 2.35,
    },
    hint: "Orbits you until an enemy enters homing range, then chases",
    label: "Orbit Seeker",
  },
  oscillating: {
    category: "flight",
    defaultBehavior: {
      amplitude: 0.85,
      frequencyRadPerSec: 9.0,
      kind: "oscillating",
    },
    hint: "Travels in a sine wave",
    label: "Oscillating",
  },
  payload: {
    category: "payload",
    defaultBehavior: {
      kind: "payload",
      payload: {
        canChain: false,
        damageRatio: 0.75,
        effectId: "frost-nova",
        hook: "on-impact",
        radius: 2.4,
      },
    },
    hint: "Releases another spell on hook",
    label: "Payload",
  },
  satellite: {
    category: "spatial",
    defaultBehavior: {
      angularSpeedRadPerSec: 7.5,
      count: 2,
      damageRatio: 0.35,
      kind: "satellite",
      orbitRadius: 0.95,
    },
    hint: "Mini-orbs orbit the shot",
    label: "Satellite",
  },
  spiral: {
    category: "flight",
    defaultBehavior: {
      angularSpeedRadPerSec: 8.5,
      kind: "spiral",
      spiralRadius: 0.75,
    },
    hint: "Coils around travel axis",
    label: "Spiral",
  },
  sticky: {
    category: "impact",
    defaultBehavior: {
      attachDurationSeconds: 2.0,
      detonateOnDeath: true,
      kind: "sticky",
    },
    hint: "Latches onto target or ground",
    label: "Sticky",
  },
  trailing: {
    category: "spatial",
    defaultBehavior: {
      hazardKind: "flame",
      intervalSeconds: 0.16,
      kind: "trailing",
      trailRadius: 0.85,
    },
    hint: "Leaves a hazard trail behind",
    label: "Trailing",
  },
  "wall-bounce": {
    category: "flight",
    defaultBehavior: {
      damageBonusPerBounce: 0.2,
      kind: "wall-bounce",
      maxBounces: 3,
    },
    hint: "Ricochets off walls/bounds",
    label: "Wall Bounce",
  },
} satisfies Record<
  ExtendedProjectileBehaviorKind,
  ProjectileBehaviorCatalogEntry
>;

/** Runtime state for extended projectile behaviors attached to one shot. */
export interface ExtendedProjectileState {
  attachedEnemyId: string | null;
  attachedOffset: GridPoint;
  attachedPosition?: GridPoint;
  baseDamage: number;
  baseRadius: number;
  baseSpeed: number;
  behaviors: readonly ExtendedProjectileBehavior[];
  bouncesUsed: number;
  castId?: string;
  depth: number;
  detonated?: boolean;
  distanceTraveled: number;
  elapsedSeconds: number;
  explosionTimerSeconds: number | null;
  hasImpacted?: boolean;
  impactPosition?: GridPoint | null;
  interceptsUsed: number;
  lingerTickAccumulator: number;
  lingerTimerSeconds: number | null;
  mineArmed: boolean;
  mineTimerSeconds: number | null;
  originEntityKind?: "companion" | "player";
  ownerActorId?: string;
  phase: "attached" | "expired" | "flying" | "lingering" | "mine-waiting";
  satelliteHitCooldowns?: Record<string, number>;
  trailAccumulator: number;
}

/** Optional ownership/lineage metadata preserved across child spawns & hooks. */
export interface ProjectileOwnership {
  castId?: string;
  originEntityKind?: "companion" | "player";
  ownerActorId?: string;
}

/** Descriptor emitted when a trailing projectile drops a segment. */
export interface TrailEmission {
  castId?: string;
  hazardKind: "flame" | "frost" | "poison";
  originEntityKind?: "companion" | "player";
  ownerActorId?: string;
  position: GridPoint;
  radius: number;
}

/** Descriptor emitted when a delayed explosion or mine detonates. */
export interface DelayedExplosionEvent {
  affinity?: AffinityPath | null;
  castId?: string;
  cause?: "delayed-explosion" | "mine" | "sticky-death" | "sticky-expire";
  color?: string;
  damage: number;
  depth?: number;
  knockbackDist?: number;
  originEntityKind?: "companion" | "player";
  ownerActorId?: string;
  position: GridPoint;
  radius: number;
  statusEffects?: readonly MeleeStatusApplication[];
  visualSlot?: string;
}

/** Real hit emitted when an orbiting satellite orb collides with an enemy. */
export interface SatelliteHitEvent {
  castId?: string;
  damage: number;
  enemyId: string;
  orbIndex: number;
  orbPosition: GridPoint;
  originEntityKind?: "companion" | "player";
  ownerActorId?: string;
}

/** Emitted payload execution request bounded by depth & step budget. */
export interface PayloadActivation {
  castId?: string;
  damageRatio: number;
  depth: number;
  effectId: string;
  hook: PayloadTriggerHook;
  originEntityKind?: "companion" | "player";
  ownerActorId?: string;
  position: GridPoint;
  radius: number;
}

/** Payload resolution output including how many hooks hit the step budget. */
export interface PayloadResolutionResult {
  activations: PayloadActivation[];
  exhaustedCount: number;
}

/** Shared step-level activation budget guarding against exponential chains. */
export interface PayloadBudget {
  remaining: number;
}

/**
 * Creates a fresh per-simulation-step payload budget.
 * @param maxActivations - Optional cap override
 * @returns Budget tracker
 */
export function createPayloadBudget(
  maxActivations: number = MAX_PAYLOAD_ACTIVATIONS_PER_STEP,
): PayloadBudget {
  return { remaining: Math.max(0, Math.floor(maxActivations)) };
}

/**
 * Initializes runtime state for a projectile carrying extended behaviors.
 * @param behaviors - Composed extended behaviors
 * @param baseDamage - Initial damage
 * @param baseRadius - Initial collision radius
 * @param baseSpeed - Initial flight speed
 * @param depth - Nesting depth (0 for player-cast shots)
 * @param ownership - Optional actor/companion lineage preserved across child hooks
 * @returns Initialized extended projectile state
 */
export function createExtendedProjectileState(
  behaviors: readonly ExtendedProjectileBehavior[],
  baseDamage: number,
  baseRadius: number,
  baseSpeed: number,
  depth = 0,
  ownership?: ProjectileOwnership,
): ExtendedProjectileState {
  const hasMine = behaviors.some((b) => b.kind === "mine");
  return {
    attachedEnemyId: null,
    attachedOffset: { x: 0, y: 0 },
    baseDamage,
    baseRadius,
    baseSpeed,
    behaviors,
    bouncesUsed: 0,
    castId: ownership?.castId,
    depth,
    detonated: false,
    distanceTraveled: 0,
    elapsedSeconds: 0,
    explosionTimerSeconds: null,
    hasImpacted: false,
    impactPosition: null,
    interceptsUsed: 0,
    lingerTickAccumulator: 0,
    lingerTimerSeconds: null,
    mineArmed: false,
    mineTimerSeconds: hasMine ? 0 : null,
    originEntityKind: ownership?.originEntityKind,
    ownerActorId: ownership?.ownerActorId,
    phase: hasMine ? "mine-waiting" : "flying",
    satelliteHitCooldowns: {},
    trailAccumulator: 0,
  };
}

/**
 * Reflects a 2D velocity vector across a unit wall normal.
 * @param velocity - Incoming velocity
 * @param normal - Wall normal vector (will be normalized)
 * @returns Reflected velocity preserving speed
 */
export function reflectVelocityOffNormal(
  velocity: GridPoint,
  normal: GridPoint,
): GridPoint {
  const len = Math.hypot(normal.x, normal.y);
  if (len < 0.0001) return { x: -velocity.x, y: -velocity.y };
  const nx = normal.x / len;
  const ny = normal.y / len;
  const dot = velocity.x * nx + velocity.y * ny;
  return {
    x: velocity.x - 2 * dot * nx,
    y: velocity.y - 2 * dot * ny,
  };
}

/**
 * Computes the launch angle and inward angular correction so fanned shots
 * converge onto a focus point at `focusDistance` along `aimAngle`.
 * @param aimAngle - Center aim angle in radians
 * @param lateralOffset - Starting perpendicular offset from aim line
 * @param focusDistance - Distance ahead where paths converge
 * @returns Aim angle directed at the focus point
 */
export function evaluateConvergingAngle(
  aimAngle: number,
  lateralOffset: number,
  focusDistance: number,
): number {
  const safeFocus = Math.max(0.5, focusDistance);
  return aimAngle - Math.atan2(lateralOffset, safeFocus);
}

/**
 * Computes world positions of satellite mini-orbs orbiting a parent projectile.
 * @param parentPos - Parent projectile world coordinate
 * @param elapsedSeconds - Parent flight time
 * @param config - Satellite behavior configuration
 * @returns Array of satellite world coordinates
 */
export function computeSatellitePositions(
  parentPos: GridPoint,
  elapsedSeconds: number,
  config: Extract<ExtendedProjectileBehavior, { kind: "satellite" }>,
): GridPoint[] {
  const count = Math.max(1, Math.floor(config.count));
  const out: GridPoint[] = [];
  for (let i = 0; i < count; i += 1) {
    const angle =
      elapsedSeconds * config.angularSpeedRadPerSec + (i * Math.PI * 2) / count;
    out.push({
      x: parentPos.x + Math.cos(angle) * config.orbitRadius,
      y: parentPos.y + Math.sin(angle) * config.orbitRadius,
    });
  }
  return out;
}

/**
 * Resolves satellite mini-orb collisions against living enemy targets with per-orb
 * hit cooldown tracking and lineage preservation.
 * @param parentPos - Current parent projectile world position
 * @param state - Extended projectile state carrying satellite config and cooldowns
 * @param elapsedSeconds - Elapsed parent flight time used to compute orb angles
 * @param targets - Living circular targets
 * @param parentDamage - Effective parent projectile damage at this step
 * @param dtSeconds - Elapsed tick duration in seconds
 * @param hitCooldownSeconds - Per-(orb, enemy) hit cooldown (defaults to `0.35s`)
 * @returns Satellite hit events and updated cooldown dictionary
 */
export function resolveSatelliteHits(
  parentPos: GridPoint,
  state: ExtendedProjectileState,
  elapsedSeconds: number,
  targets: readonly SweptCircleTarget[],
  parentDamage: number,
  dtSeconds: number,
  hitCooldownSeconds = 0.35,
): { hits: SatelliteHitEvent[]; nextCooldowns: Record<string, number> } {
  const satCfg = state.behaviors.find((b) => b.kind === "satellite");
  if (!satCfg) {
    return { hits: [], nextCooldowns: {} };
  }

  const dt = Math.max(0, dtSeconds);
  const nextCooldowns: Record<string, number> = {};
  for (const [key, remaining] of Object.entries(
    state.satelliteHitCooldowns ?? {},
  )) {
    const next = remaining - dt;
    if (next > 0) nextCooldowns[key] = next;
  }

  const orbPositions = computeSatellitePositions(
    parentPos,
    elapsedSeconds,
    satCfg,
  );
  const orbRadius = Math.max(0.22, state.baseRadius * 0.65);
  const orbDamage = Math.max(1, Math.round(parentDamage * satCfg.damageRatio));
  const hits: SatelliteHitEvent[] = [];

  for (let orbIndex = 0; orbIndex < orbPositions.length; orbIndex += 1) {
    const orbPos = orbPositions[orbIndex];
    if (!orbPos) continue;
    for (const target of targets) {
      const cdKey = `${orbIndex}:${target.id}`;
      if (nextCooldowns[cdKey]) continue;
      const dist = Math.hypot(
        orbPos.x - target.position.x,
        orbPos.y - target.position.y,
      );
      if (dist > orbRadius + target.radius) continue;
      nextCooldowns[cdKey] = Math.max(0.05, hitCooldownSeconds);
      hits.push({
        castId: state.castId,
        damage: orbDamage,
        enemyId: target.id,
        orbIndex,
        orbPosition: { ...orbPos },
        originEntityKind: state.originEntityKind,
        ownerActorId: state.ownerActorId,
      });
    }
  }

  return { hits, nextCooldowns };
}

/**
 * Evaluates nested payloads firing on `hook` while reporting how many matched
 * hooks were dropped due to an exhausted shared step budget.
 * @param state - Extended projectile state
 * @param hook - Lifecycle hook that occurred
 * @param position - World position where payload fires
 * @param budget - Mutable step-level budget tracker shared across all projectiles
 * @returns Approved payload activations and exhausted hook count
 */
export function resolveProjectilePayloadsWithDiagnostics(
  state: ExtendedProjectileState,
  hook: PayloadTriggerHook,
  position: GridPoint,
  budget: PayloadBudget,
): PayloadResolutionResult {
  if (state.depth >= MAX_PAYLOAD_DEPTH) {
    return { activations: [], exhaustedCount: 0 };
  }
  const activations: PayloadActivation[] = [];
  let exhaustedCount = 0;

  for (const behavior of state.behaviors) {
    if (behavior.kind !== "payload" || behavior.payload.hook !== hook) continue;
    if (state.depth > 0 && !behavior.payload.canChain) continue;
    if (budget.remaining <= 0) {
      exhaustedCount += 1;
      continue;
    }
    budget.remaining -= 1;
    activations.push({
      castId: state.castId,
      damageRatio: behavior.payload.damageRatio,
      depth: state.depth + 1,
      effectId: behavior.payload.effectId,
      hook,
      originEntityKind: state.originEntityKind,
      ownerActorId: state.ownerActorId,
      position: { ...position },
      radius: behavior.payload.radius,
    });
  }

  return { activations, exhaustedCount };
}

/**
 * Evaluates and filters nested payloads firing on `hook`, respecting depth
 * cap, step activation budget, and `canChain` flags.
 * @param state - Extended projectile state
 * @param hook - Lifecycle hook that occurred
 * @param position - World position where payload fires
 * @param budget - Mutable step-level budget tracker
 * @returns Approved payload activations
 */
export function resolveProjectilePayloads(
  state: ExtendedProjectileState,
  hook: PayloadTriggerHook,
  position: GridPoint,
  budget: PayloadBudget,
): PayloadActivation[] {
  return resolveProjectilePayloadsWithDiagnostics(state, hook, position, budget)
    .activations;
}

const MAX_TRAIL_EMISSIONS_PER_STEP = 8;

/**
 * Builds a `DelayedExplosionEvent` inheriting ownership metadata from `state`.
 */
function buildExplosionEvent(
  state: ExtendedProjectileState,
  position: GridPoint,
  damage: number,
  radius: number,
  cause: NonNullable<DelayedExplosionEvent["cause"]>,
  knockbackDist?: number,
): DelayedExplosionEvent {
  return {
    castId: state.castId,
    cause,
    damage: Math.max(1, Math.round(damage)),
    depth: state.depth,
    ...(knockbackDist !== undefined ? { knockbackDist } : {}),
    originEntityKind: state.originEntityKind,
    ownerActorId: state.ownerActorId,
    position: { ...position },
    radius,
  };
}

/**
 * Advances extended projectile state for one simulation tick.
 *
 * Handles all 14 behaviors including:
 * - Once-only detonation for `sticky` (with target follow & death/expiry semantics),
 *   standalone or sticky `delayed-explosion`, and `mine`.
 * - Axis-aligned lateral offsets for `oscillating` and `spiral`.
 * - Swept interception and wall-segment normal bounce when `prevPosition`/`walls` are given.
 * - Real `satellite` hit resolution when `targets` are supplied.
 * - Ownership/lineage preservation across trails, explosions, and satellite hits.
 *
 * @param state - Current extended behavior state
 * @param position - Current projectile position (or candidate centerline position)
 * @param baseDir - Normalized forward direction vector
 * @param dtSeconds - Elapsed time step in seconds
 * @param context - Optional nearby enemies, enemy projectiles, wall bounds/segments, and live target lookup
 * @returns Updated state, effective stats, position offset, and emitted events
 */
export function stepExtendedProjectileState(
  state: ExtendedProjectileState,
  position: GridPoint,
  baseDir: GridPoint,
  dtSeconds: number,
  context?: {
    aliveEnemyIds?: ReadonlySet<string>;
    attachedOffset?: GridPoint;
    attachedTargetDead?: boolean;
    attachedTargetPosition?: GridPoint;
    bounds?: { maxX: number; maxY: number; minX: number; minY: number };
    enemyPositions?: readonly GridPoint[];
    enemyProjectiles?: readonly {
      id: string;
      position: GridPoint;
      radius?: number;
    }[];
    hitEnemyId?: string | null;
    impactPoint?: GridPoint;
    prevPosition?: GridPoint;
    reachedMaxRange?: boolean;
    satelliteHitCooldownSeconds?: number;
    targets?: readonly SweptCircleTarget[];
    walls?: readonly WallSegment[];
  },
): {
  attachedPosition?: GridPoint;
  bouncePoint?: GridPoint;
  damage: number;
  explosions: DelayedExplosionEvent[];
  interceptedIds: string[];
  lateralOffset: GridPoint;
  lingerTick: boolean;
  radius: number;
  satelliteHits?: SatelliteHitEvent[];
  speed: number;
  state: ExtendedProjectileState;
  trails: TrailEmission[];
  triggeredBounce: boolean;
  velocityOverride: GridPoint | null;
} {
  const dt = Math.max(0, dtSeconds);
  const elapsed = state.elapsedSeconds + dt;
  const trails: TrailEmission[] = [];
  const explosions: DelayedExplosionEvent[] = [];
  const interceptedIds: string[] = [];
  let lingerTick = false;
  let triggeredBounce = false;
  let bouncePoint: GridPoint | undefined;
  let velocityOverride: GridPoint | null = null;
  let satelliteHits: SatelliteHitEvent[] | undefined;

  // Already expired/detonated shots never emit duplicate events
  if (state.phase === "expired") {
    return {
      damage: state.baseDamage,
      explosions,
      interceptedIds,
      lateralOffset: { x: 0, y: 0 },
      lingerTick: false,
      radius: state.baseRadius,
      speed: 0,
      state: { ...state, elapsedSeconds: elapsed },
      trails,
      triggeredBounce: false,
      velocityOverride: { x: 0, y: 0 },
    };
  }

  let phase: ExtendedProjectileState["phase"] = state.phase;
  let attachedEnemyId = state.attachedEnemyId;
  let attachedOffset = state.attachedOffset;
  let attachedPosition = state.attachedPosition;
  let detonated = Boolean(state.detonated);
  let hasImpacted = Boolean(state.hasImpacted);
  let impactPosition = state.impactPosition ?? null;
  let explosionTimer = state.explosionTimerSeconds;
  let lingerTimer = state.lingerTimerSeconds;
  let lingerAcc = state.lingerTickAccumulator;
  let mineTimer = state.mineTimerSeconds;
  let mineArmed = state.mineArmed;
  let trailAcc = state.trailAccumulator;
  let bouncesUsed = state.bouncesUsed;
  let interceptsUsed = state.interceptsUsed;
  let satelliteHitCooldowns = state.satelliteHitCooldowns ?? {};

  let speed = state.baseSpeed;
  let radius = state.baseRadius;
  let damage = state.baseDamage;
  let lateralOffset: GridPoint = { x: 0, y: 0 };

  const dirLen = Math.hypot(baseDir.x, baseDir.y);
  const fwdX = dirLen > 1e-6 ? baseDir.x / dirLen : 1;
  const fwdY = dirLen > 1e-6 ? baseDir.y / dirLen : 0;
  const perpX = -fwdY;
  const perpY = fwdX;

  // Mine waiting logic
  const mineCfg = state.behaviors.find((b) => b.kind === "mine");
  if (phase === "mine-waiting" && mineCfg) {
    mineTimer = (mineTimer ?? 0) + dt;
    if (mineTimer >= mineCfg.armDelaySeconds) mineArmed = true;
    const candidates =
      context?.enemyPositions ??
      (context?.targets ?? []).map((t) => t.position);
    const triggered =
      mineArmed &&
      candidates.some(
        (ep) =>
          Math.hypot(ep.x - position.x, ep.y - position.y) <=
          mineCfg.triggerRadius,
      );
    if (triggered || mineTimer >= mineCfg.maxWaitSeconds) {
      phase = "expired";
      if (triggered && !detonated) {
        detonated = true;
        explosions.push(
          buildExplosionEvent(
            state,
            position,
            state.baseDamage * 1.4,
            mineCfg.triggerRadius,
            "mine",
          ),
        );
      }
    }
    return {
      damage,
      explosions,
      interceptedIds,
      lateralOffset,
      lingerTick,
      radius,
      speed: 0,
      state: {
        ...state,
        detonated,
        elapsedSeconds: elapsed,
        mineArmed,
        mineTimerSeconds: mineTimer,
        phase,
      },
      trails,
      triggeredBounce,
      velocityOverride: { x: 0, y: 0 },
    };
  }

  // Handle impact -> sticky OR standalone delayed-explosion
  const stickyCfg = state.behaviors.find((b) => b.kind === "sticky");
  const delayCfg = state.behaviors.find((b) => b.kind === "delayed-explosion");
  const impactPos = context?.impactPoint ?? position;

  if (
    phase === "flying" &&
    stickyCfg &&
    (context?.hitEnemyId || context?.impactPoint)
  ) {
    phase = "attached";
    attachedEnemyId = context?.hitEnemyId ?? null;
    attachedOffset = context?.attachedOffset
      ? { ...context.attachedOffset }
      : { x: 0, y: 0 };
    attachedPosition = { ...impactPos };
    hasImpacted = true;
    impactPosition = { ...impactPos };
    explosionTimer = delayCfg
      ? delayCfg.delaySeconds
      : stickyCfg.attachDurationSeconds;
  } else if (
    phase === "flying" &&
    !stickyCfg &&
    delayCfg &&
    (context?.hitEnemyId || context?.impactPoint || context?.reachedMaxRange)
  ) {
    // Standalone delayed-explosion: anchors at impact spot (no attached target needed)
    phase = "attached";
    attachedEnemyId = null;
    attachedOffset = { x: 0, y: 0 };
    attachedPosition = { ...impactPos };
    hasImpacted = true;
    impactPosition = { ...impactPos };
    explosionTimer = delayCfg.delaySeconds;
  }

  if (phase === "attached") {
    // Resolve live follow position for attached enemy target
    let followPos: GridPoint = attachedPosition
      ? { ...attachedPosition }
      : { ...position };
    let targetIsDead = Boolean(context?.attachedTargetDead);

    if (attachedEnemyId) {
      if (context?.attachedTargetPosition) {
        followPos = {
          x: context.attachedTargetPosition.x + attachedOffset.x,
          y: context.attachedTargetPosition.y + attachedOffset.y,
        };
      } else if (context?.targets) {
        const liveTarget = context.targets.find(
          (t) => t.id === attachedEnemyId,
        );
        if (liveTarget) {
          followPos = {
            x: liveTarget.position.x + attachedOffset.x,
            y: liveTarget.position.y + attachedOffset.y,
          };
        } else {
          targetIsDead = true;
        }
      }
      if (
        context?.aliveEnemyIds &&
        !context.aliveEnemyIds.has(attachedEnemyId)
      ) {
        targetIsDead = true;
      }
    }

    attachedPosition = followPos;

    if (targetIsDead && attachedEnemyId && stickyCfg) {
      if (stickyCfg.detonateOnDeath) {
        phase = "expired";
        if (!detonated) {
          detonated = true;
          explosions.push(
            buildExplosionEvent(
              state,
              followPos,
              state.baseDamage * (delayCfg?.damageMultiplier ?? 1.2),
              delayCfg?.radius ?? 2.0,
              "sticky-death",
              delayCfg?.knockbackDist,
            ),
          );
        }
        return {
          attachedPosition: followPos,
          damage,
          explosions,
          interceptedIds,
          lateralOffset,
          lingerTick,
          radius,
          speed: 0,
          state: {
            ...state,
            attachedEnemyId,
            attachedOffset,
            attachedPosition: followPos,
            detonated,
            elapsedSeconds: elapsed,
            explosionTimerSeconds: 0,
            hasImpacted,
            impactPosition,
            phase,
          },
          trails,
          triggeredBounce,
          velocityOverride: { x: 0, y: 0 },
        };
      }
      // Target died with detonateOnDeath=false: detach to last known spot
      attachedEnemyId = null;
    }

    explosionTimer = Math.max(0, (explosionTimer ?? 0) - dt);
    if (explosionTimer <= 0) {
      phase = "expired";
      if (!detonated) {
        const shouldDetonate = Boolean(delayCfg || stickyCfg);
        if (shouldDetonate) {
          detonated = true;
          const cause = delayCfg ? "delayed-explosion" : "sticky-expire";
          explosions.push(
            buildExplosionEvent(
              state,
              followPos,
              state.baseDamage * (delayCfg?.damageMultiplier ?? 1.2),
              delayCfg?.radius ?? 2.0,
              cause,
              delayCfg?.knockbackDist,
            ),
          );
        }
      }
    }
    return {
      attachedPosition: followPos,
      damage,
      explosions,
      interceptedIds,
      lateralOffset,
      lingerTick,
      radius,
      speed: 0,
      state: {
        ...state,
        attachedEnemyId,
        attachedOffset,
        attachedPosition: followPos,
        detonated,
        elapsedSeconds: elapsed,
        explosionTimerSeconds: explosionTimer,
        hasImpacted,
        impactPosition,
        phase,
      },
      trails,
      triggeredBounce,
      velocityOverride: { x: 0, y: 0 },
    };
  }

  // Max-range transition -> lingering
  const lingerCfg = state.behaviors.find((b) => b.kind === "lingering");
  if (context?.reachedMaxRange && lingerCfg && phase === "flying") {
    phase = "lingering";
    lingerTimer = lingerCfg.durationSeconds;
    lingerAcc = lingerCfg.tickIntervalSeconds;
  }

  if (phase === "lingering" && lingerCfg) {
    lingerTimer = Math.max(0, (lingerTimer ?? 0) - dt);
    lingerAcc += dt;
    if (lingerAcc >= lingerCfg.tickIntervalSeconds) {
      lingerAcc -= lingerCfg.tickIntervalSeconds;
      lingerTick = true;
    }
    if (lingerTimer <= 0) phase = "expired";
    return {
      damage,
      explosions,
      interceptedIds,
      lateralOffset,
      lingerTick,
      radius,
      speed: 0,
      state: {
        ...state,
        detonated,
        elapsedSeconds: elapsed,
        lingerTickAccumulator: lingerAcc,
        lingerTimerSeconds: lingerTimer,
        phase,
      },
      trails,
      triggeredBounce,
      velocityOverride: { x: 0, y: 0 },
    };
  }

  // Flying modifiers
  for (const b of state.behaviors) {
    if (b.kind === "accelerating") {
      const mult = Math.min(
        b.maxSpeedMultiplier,
        b.startSpeedMultiplier + b.accelerationPerSecond * elapsed,
      );
      speed = state.baseSpeed * mult;
    } else if (b.kind === "growing") {
      const frac = Math.min(
        1,
        state.distanceTraveled / Math.max(0.5, b.rampDistance),
      );
      radius *= 1 + (b.maxRadiusMultiplier - 1) * frac;
      damage = Math.round(damage * (1 + (b.maxDamageMultiplier - 1) * frac));
    } else if (b.kind === "oscillating") {
      const wave = Math.sin(elapsed * b.frequencyRadPerSec) * b.amplitude;
      lateralOffset = {
        x: lateralOffset.x + perpX * wave,
        y: lateralOffset.y + perpY * wave,
      };
    } else if (b.kind === "spiral") {
      const angle = elapsed * b.angularSpeedRadPerSec;
      const sinOffset = Math.sin(angle) * b.spiralRadius;
      const cosOffset = Math.cos(angle) * 0.45 * b.spiralRadius;
      lateralOffset = {
        x: lateralOffset.x + perpX * sinOffset + fwdX * cosOffset,
        y: lateralOffset.y + perpY * sinOffset + fwdY * cosOffset,
      };
    } else if (b.kind === "trailing") {
      trailAcc += dt;
      let emitted = 0;
      while (
        trailAcc >= b.intervalSeconds &&
        emitted < MAX_TRAIL_EMISSIONS_PER_STEP
      ) {
        trailAcc -= b.intervalSeconds;
        emitted += 1;
        trails.push({
          castId: state.castId,
          hazardKind: b.hazardKind,
          originEntityKind: state.originEntityKind,
          ownerActorId: state.ownerActorId,
          position: { ...position },
          radius: b.trailRadius,
        });
      }
    } else if (b.kind === "intercepting" && context?.enemyProjectiles) {
      if (context.prevPosition) {
        const swept = findSweptProjectileInterceptions(
          context.prevPosition,
          position,
          b.interceptRadius,
          context.enemyProjectiles,
        );
        for (const hit of swept) {
          if (interceptsUsed >= b.maxIntercepts) break;
          interceptedIds.push(hit.id);
          interceptsUsed += 1;
        }
      } else {
        for (const ep of context.enemyProjectiles) {
          if (interceptsUsed >= b.maxIntercepts) break;
          const dist = Math.hypot(
            ep.position.x - position.x,
            ep.position.y - position.y,
          );
          if (dist <= b.interceptRadius + Math.max(0, ep.radius ?? 0)) {
            interceptedIds.push(ep.id);
            interceptsUsed += 1;
          }
        }
      }
    } else if (
      b.kind === "wall-bounce" &&
      (context?.bounds || context?.walls)
    ) {
      if (bouncesUsed < b.maxBounces) {
        const sweepStart = context.prevPosition ?? {
          x: position.x - fwdX * 0.001,
          y: position.y - fwdY * 0.001,
        };
        const wallHit = findFirstWallHit(
          sweepStart,
          position,
          context.bounds,
          context.walls,
        );
        if (wallHit) {
          bouncesUsed += 1;
          triggeredBounce = true;
          bouncePoint = {
            x: wallHit.hitPoint.x + wallHit.normal.x * 0.05,
            y: wallHit.hitPoint.y + wallHit.normal.y * 0.05,
          };
          velocityOverride = reflectVelocityOffNormal(
            { x: fwdX * speed, y: fwdY * speed },
            wallHit.normal,
          );
        } else if (context.bounds && !context.prevPosition) {
          // Exact-boundary stationary check for point-only callers
          const { maxX, maxY, minX, minY } = context.bounds;
          let normal: GridPoint | null = null;
          if (position.x <= minX && fwdX < 0) normal = { x: 1, y: 0 };
          else if (position.x >= maxX && fwdX > 0) normal = { x: -1, y: 0 };
          else if (position.y <= minY && fwdY < 0) normal = { x: 0, y: 1 };
          else if (position.y >= maxY && fwdY > 0) normal = { x: 0, y: -1 };
          if (normal) {
            bouncesUsed += 1;
            triggeredBounce = true;
            bouncePoint = { ...position };
            velocityOverride = reflectVelocityOffNormal(
              { x: fwdX * speed, y: fwdY * speed },
              normal,
            );
          }
        }
      }
    }
  }

  const bounceCfg = state.behaviors.find((b) => b.kind === "wall-bounce");
  if (bounceCfg && bouncesUsed > 0) {
    damage = Math.round(
      damage * (1 + bounceCfg.damageBonusPerBounce * bouncesUsed),
    );
  }

  // Real satellite orb hit detection when caller provides target list
  if (context?.targets && state.behaviors.some((b) => b.kind === "satellite")) {
    const satRes = resolveSatelliteHits(
      position,
      { ...state, satelliteHitCooldowns },
      elapsed,
      context.targets,
      damage,
      dt,
      context.satelliteHitCooldownSeconds,
    );
    satelliteHits = satRes.hits;
    satelliteHitCooldowns = satRes.nextCooldowns;
  }

  return {
    attachedPosition,
    bouncePoint,
    damage,
    explosions,
    interceptedIds,
    lateralOffset,
    lingerTick,
    radius,
    satelliteHits,
    speed,
    state: {
      ...state,
      attachedEnemyId,
      attachedOffset,
      attachedPosition,
      bouncesUsed,
      detonated,
      distanceTraveled: state.distanceTraveled + speed * dt,
      elapsedSeconds: elapsed,
      explosionTimerSeconds: explosionTimer,
      hasImpacted,
      impactPosition,
      interceptsUsed,
      lingerTickAccumulator: lingerAcc,
      lingerTimerSeconds: lingerTimer,
      phase,
      satelliteHitCooldowns,
      trailAccumulator: trailAcc,
    },
    trails,
    triggeredBounce,
    velocityOverride,
  };
}
