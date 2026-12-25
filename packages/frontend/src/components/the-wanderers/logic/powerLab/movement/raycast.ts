import {
  type ComboActionKind,
  type ComboFieldElement,
  evaluateFieldCombo,
  evaluateTripwireCrossing,
  type FieldComboOutcome,
  type SpatialEntity,
  type SpatialEntityKind,
} from "../../spatialFields";
import {
  clampToBounds,
  type GridBounds,
  type GridPoint,
} from "../../wandererSimulation";
import type { WorldCollisionAdapter } from "../types";

/** Solid actor footprint tested during occupancy-aware movement resolution. */
export interface MovementActorOccupancy {
  id: string;
  position: GridPoint;
  radius: number;
  solid?: boolean;
}

/** World, collision, occupancy, and phasing context for movement execution. */
export interface MovementValidationContext {
  actorRadius?: number;
  collision: WorldCollisionAdapter;
  ignoreActorIds?: readonly string[];
  maxRaySteps?: number;
  occupied?: readonly MovementActorOccupancy[];
  phaseActive?: boolean;
}

/** Result of resolving a candidate landing point or movement ray. */
export interface SafeLandingResult {
  blocked: boolean;
  blockedReason?: "collision" | "occupied" | "out-of-bounds" | "unwalkable";
  clamped: boolean;
  phaseBypassed: boolean;
  position: GridPoint;
  surface: string;
}

/** Swept field/hazard crossing descriptor emitted through the frozen contract. */
export interface SweptFieldCrossingDescriptor {
  action: ComboActionKind;
  alreadyCrossed: boolean;
  comboOutcome?: FieldComboOutcome;
  element?: ComboFieldElement;
  entityId: string;
  entityKind: SpatialEntityKind;
  entryPoint: GridPoint;
  exitPoint?: GridPoint;
}

const DEFAULT_ACTOR_RADIUS = 0.35;
const DEFAULT_RAY_STEP_LENGTH = 0.18;
const LANDING_EPSILON = 1e-4;

/**
 * Checks whether a point lies inclusively inside `bounds`.
 * @param point - World coordinate
 * @param bounds - Inclusive world bounds
 * @returns True when inside bounds
 */
export function isWithinBounds(point: GridPoint, bounds: GridBounds): boolean {
  return (
    Number.isFinite(point.x) &&
    Number.isFinite(point.y) &&
    point.x >= bounds.minX - LANDING_EPSILON &&
    point.x <= bounds.maxX + LANDING_EPSILON &&
    point.y >= bounds.minY - LANDING_EPSILON &&
    point.y <= bounds.maxY + LANDING_EPSILON
  );
}

/**
 * Tests whether a candidate landing position overlaps any solid occupied actor.
 * @param point - Candidate world coordinate
 * @param occupied - Other actors occupying space
 * @param actorRadius - Moving actor radius
 * @param ignoreActorIds - Actor IDs excluded from collision (e.g. self or swap partner)
 * @returns True when blocked by another solid actor
 */
export function isPointOccupied(
  point: GridPoint,
  occupied: readonly MovementActorOccupancy[] | undefined,
  actorRadius = DEFAULT_ACTOR_RADIUS,
  ignoreActorIds?: readonly string[],
): boolean {
  if (!occupied || occupied.length === 0) return false;
  const ignoreSet =
    ignoreActorIds && ignoreActorIds.length > 0
      ? new Set(ignoreActorIds)
      : null;
  for (const actor of occupied) {
    if (actor.solid === false) continue;
    if (ignoreSet?.has(actor.id)) continue;
    const minDist = Math.max(0, actorRadius) + Math.max(0, actor.radius);
    if (
      Math.hypot(point.x - actor.position.x, point.y - actor.position.y) <
      minDist - LANDING_EPSILON
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Validates whether a single point is a legal landing spot for an actor.
 * @param point - Candidate world coordinate
 * @param ctx - World collision, bounds, and occupancy context
 * @param allowPhaseInterior - When true and `ctx.phaseActive` is true, ignores interior obstacles/occupancy
 * @returns Validity flag and specific rejection reason when invalid
 */
export function checkLandingValidity(
  point: GridPoint,
  ctx: MovementValidationContext,
  allowPhaseInterior = true,
): {
  reason?: "collision" | "occupied" | "out-of-bounds" | "unwalkable";
  valid: boolean;
} {
  if (!isWithinBounds(point, ctx.collision.bounds)) {
    return { reason: "out-of-bounds", valid: false };
  }
  if (allowPhaseInterior && ctx.phaseActive) {
    return { valid: true };
  }
  if (!ctx.collision.isWalkable(point)) {
    return { reason: "unwalkable", valid: false };
  }
  if (
    isPointOccupied(
      point,
      ctx.occupied,
      ctx.actorRadius ?? DEFAULT_ACTOR_RADIUS,
      ctx.ignoreActorIds,
    )
  ) {
    return { reason: "occupied", valid: false };
  }
  const resolved = ctx.collision.resolveCollision(point);
  if (
    Math.hypot(resolved.x - point.x, resolved.y - point.y) >
    LANDING_EPSILON * 20
  ) {
    return { reason: "collision", valid: false };
  }
  return { valid: true };
}

/**
 * Resolves a swept movement ray `[from, to]` respecting world bounds, collision,
 * walkability, and actor occupancy. When the target point is illegal, steps back
 * along the ray to the last valid landing surface (unless `phaseActive` permits
 * traversing interior obstacles).
 *
 * @param from - Starting world position
 * @param to - Desired destination world position
 * @param ctx - World collision, bounds, occupancy, and phase context
 * @returns Safe resolved destination with clamping/blocking metadata
 */
export function resolveMovementRay(
  from: GridPoint,
  to: GridPoint,
  ctx: MovementValidationContext,
): SafeLandingResult {
  const bounds = ctx.collision.bounds;
  const clampedTarget = clampToBounds(to, bounds);
  const clamped =
    Math.hypot(clampedTarget.x - to.x, clampedTarget.y - to.y) >
    LANDING_EPSILON;

  // Phase lets the actor pass through interior walls and enemies while staying inside world bounds
  // and respecting hard boundaries (corridor envelope & sealed boss gates).
  if (ctx.phaseActive) {
    const hardPos = ctx.collision.resolveHardBoundary
      ? ctx.collision.resolveHardBoundary(from, clampedTarget)
      : clampedTarget;
    const hardBlocked =
      Math.hypot(hardPos.x - clampedTarget.x, hardPos.y - clampedTarget.y) >
      LANDING_EPSILON;
    const crossedInterior =
      !ctx.collision.isWalkable(hardPos) ||
      isPointOccupied(
        hardPos,
        ctx.occupied,
        ctx.actorRadius ?? DEFAULT_ACTOR_RADIUS,
        ctx.ignoreActorIds,
      );
    return {
      blocked: hardBlocked,
      blockedReason: hardBlocked
        ? "collision"
        : clamped
          ? "out-of-bounds"
          : undefined,
      clamped,
      phaseBypassed: crossedInterior,
      position: hardPos,
      surface: ctx.collision.getSurface(hardPos),
    };
  }

  const dist = Math.hypot(clampedTarget.x - from.x, clampedTarget.y - from.y);
  const dynamicSteps = Math.max(1, Math.ceil(dist / DEFAULT_RAY_STEP_LENGTH));
  const steps =
    ctx.maxRaySteps !== undefined
      ? Math.min(Math.max(1, ctx.maxRaySteps), dynamicSteps)
      : dynamicSteps;

  // Sweep from origin toward target stopping at the first blocked sample.
  let lastValid: GridPoint = isWithinBounds(from, bounds)
    ? { ...from }
    : clampToBounds(from, bounds);
  let blockedReason: SafeLandingResult["blockedReason"] = clamped
    ? "out-of-bounds"
    : undefined;
  let blocked = false;

  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const sample: GridPoint = {
      x: from.x + (clampedTarget.x - from.x) * t,
      y: from.y + (clampedTarget.y - from.y) * t,
    };
    const check = checkLandingValidity(sample, ctx, false);
    if (!check.valid) {
      blocked = true;
      blockedReason = check.reason;
      break;
    }
    if (ctx.collision.resolveHardBoundary) {
      const hardSample = ctx.collision.resolveHardBoundary(lastValid, sample);
      if (
        Math.hypot(hardSample.x - sample.x, hardSample.y - sample.y) >
        LANDING_EPSILON
      ) {
        blocked = true;
        blockedReason = "collision";
        lastValid = hardSample;
        break;
      }
    }
    lastValid = sample;
  }

  // Final safety pass through collision adapter in case step resolution straddled a lip.
  const finalCheck = checkLandingValidity(lastValid, ctx, false);
  const resolvedPos = finalCheck.valid
    ? lastValid
    : clampToBounds(ctx.collision.resolveCollision(lastValid), bounds);
  const finalPos = ctx.collision.resolveHardBoundary
    ? ctx.collision.resolveHardBoundary(from, resolvedPos)
    : resolvedPos;
  const finalHardBlocked =
    Math.hypot(finalPos.x - resolvedPos.x, finalPos.y - resolvedPos.y) >
    LANDING_EPSILON;

  return {
    blocked: blocked || finalHardBlocked,
    blockedReason: finalHardBlocked ? "collision" : blockedReason,
    clamped,
    phaseBypassed: false,
    position: finalPos,
    surface: ctx.collision.getSurface(finalPos),
  };
}

/**
 * Resolves a discrete teleport destination (e.g. Blink, Shadow Step, Rewind)
 * by always sweeping `[from, to]` via `resolveMovementRay` in `<= 0.18u` steps
 * so teleports never bypass walls or sealed boss gates.
 *
 * @param from - Starting world coordinate
 * @param to - Desired teleport target
 * @param ctx - Validation context
 * @returns Safe landing result
 */
export function resolveTeleportLanding(
  from: GridPoint,
  to: GridPoint,
  ctx: MovementValidationContext,
): SafeLandingResult {
  return resolveMovementRay(from, to, ctx);
}

/**
 * Resolves a blink-like teleport destination allowing passage through interior
 * walls, rocks, and ponds while STILL respecting hard boundaries (outer tower
 * floor walls and sealed boss gates). If the landing spot falls inside an
 * interior obstacle, snaps cleanly to the nearest legal walkable tile without
 * crossing any hard boundary.
 *
 * @param from - Starting world coordinate
 * @param to - Desired teleport target
 * @param ctx - Validation context
 * @returns Safe landing result
 */
export function resolveWallPhaseTeleport(
  from: GridPoint,
  to: GridPoint,
  ctx: MovementValidationContext,
): SafeLandingResult {
  const bounds = ctx.collision.bounds;
  const clampedTarget = clampToBounds(to, bounds);
  const clamped =
    Math.hypot(clampedTarget.x - to.x, clampedTarget.y - to.y) >
    LANDING_EPSILON;

  const hardPos = ctx.collision.resolveHardBoundary
    ? ctx.collision.resolveHardBoundary(from, clampedTarget)
    : clampedTarget;
  const hardBlocked =
    Math.hypot(hardPos.x - clampedTarget.x, hardPos.y - clampedTarget.y) >
    LANDING_EPSILON;

  const nonPhaseCtx: MovementValidationContext = { ...ctx, phaseActive: false };
  const rayBlocked = resolveMovementRay(from, hardPos, nonPhaseCtx).blocked;

  if (checkLandingValidity(hardPos, nonPhaseCtx, false).valid) {
    return {
      blocked: hardBlocked,
      blockedReason: hardBlocked
        ? "collision"
        : clamped
          ? "out-of-bounds"
          : undefined,
      clamped,
      phaseBypassed: rayBlocked,
      position: hardPos,
      surface: ctx.collision.getSurface(hardPos),
    };
  }

  const nearest = resolveNearestWalkableLanding(hardPos, nonPhaseCtx, 4.0);
  return {
    blocked: hardBlocked || nearest.blocked,
    blockedReason: hardBlocked ? "collision" : nearest.blockedReason,
    clamped: clamped || nearest.clamped,
    phaseBypassed: true,
    position: nearest.position,
    surface: nearest.surface,
  };
}

/**
 * Searches expanding rings around `point` for the nearest legal walkable landing
 * spot inside bounds (used when `phase` or a wall-passing `transformation` ends).
 *
 * @param point - Current position (potentially inside an obstacle)
 * @param ctx - Validation context (evaluated with `phaseActive: false`)
 * @param maxSearchRadius - Maximum ring search radius in world units
 * @returns Nearest safe landing result
 */
export function resolveNearestWalkableLanding(
  point: GridPoint,
  ctx: MovementValidationContext,
  maxSearchRadius = 4.0,
): SafeLandingResult {
  const nonPhaseCtx: MovementValidationContext = { ...ctx, phaseActive: false };
  const clamped = clampToBounds(point, ctx.collision.bounds);
  if (checkLandingValidity(clamped, nonPhaseCtx, false).valid) {
    return {
      blocked: false,
      clamped:
        Math.hypot(clamped.x - point.x, clamped.y - point.y) > LANDING_EPSILON,
      phaseBypassed: false,
      position: clamped,
      surface: ctx.collision.getSurface(clamped),
    };
  }

  const radialStep = 0.4;
  const maxRings = Math.max(1, Math.ceil(maxSearchRadius / radialStep));
  for (let ring = 1; ring <= maxRings; ring += 1) {
    const r = ring * radialStep;
    const angles = 8 + ring * 4;
    for (let a = 0; a < angles; a += 1) {
      const theta = (a / angles) * Math.PI * 2;
      const candidate = clampToBounds(
        {
          x: clamped.x + Math.cos(theta) * r,
          y: clamped.y + Math.sin(theta) * r,
        },
        ctx.collision.bounds,
      );
      if (checkLandingValidity(candidate, nonPhaseCtx, false).valid) {
        if (ctx.collision.resolveHardBoundary) {
          const hardCandidate = ctx.collision.resolveHardBoundary(
            clamped,
            candidate,
          );
          if (
            Math.hypot(
              hardCandidate.x - candidate.x,
              hardCandidate.y - candidate.y,
            ) > LANDING_EPSILON
          ) {
            continue;
          }
        }
        return {
          blocked: true,
          blockedReason: "unwalkable",
          clamped: false,
          phaseBypassed: false,
          position: candidate,
          surface: ctx.collision.getSurface(candidate),
        };
      }
    }
  }

  const fallback = clampToBounds(
    ctx.collision.resolveCollision(clamped),
    ctx.collision.bounds,
  );
  return {
    blocked: true,
    blockedReason: "unwalkable",
    clamped: true,
    phaseBypassed: false,
    position: fallback,
    surface: ctx.collision.getSurface(fallback),
  };
}

/** Computes exact intersection parameters `t` in `[0, 1]` for segment `[from, to]` against a circle. */
function intersectSegmentCircle(
  from: GridPoint,
  to: GridPoint,
  center: GridPoint,
  radius: number,
): { entryPoint: GridPoint; exitPoint?: GridPoint; hit: boolean } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const fx = from.x - center.x;
  const fy = from.y - center.y;
  const a = dx * dx + dy * dy;
  if (a < 1e-8) {
    const inside = fx * fx + fy * fy <= radius * radius;
    return { entryPoint: { ...from }, hit: inside };
  }
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - radius * radius;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return { entryPoint: { ...from }, hit: false };
  const sqrtDisc = Math.sqrt(disc);
  const t1 = (-b - sqrtDisc) / (2 * a);
  const t2 = (-b + sqrtDisc) / (2 * a);
  if (t2 < 0 || t1 > 1) return { entryPoint: { ...from }, hit: false };
  const entryT = Math.min(1, Math.max(0, t1));
  const exitT = Math.min(1, Math.max(0, t2));
  return {
    entryPoint: { x: from.x + dx * entryT, y: from.y + dy * entryT },
    exitPoint:
      t2 <= 1 ? { x: from.x + dx * exitT, y: from.y + dy * exitT } : undefined,
    hit: true,
  };
}

/**
 * Detects swept crossings between a movement segment `[from, to]` and active
 * spatial entities (elemental fields, zones, tripwires, tethers) with an
 * entry-once guard keyed by `entity.id`. Emits `FIELD_COMBO_MATRIX` outcomes
 * when crossing combo-capable elemental fields.
 *
 * @param from - Movement start coordinate
 * @param to - Movement end coordinate
 * @param entities - Active spatial battlefield entities
 * @param alreadyEnteredIds - Set of entity IDs already triggered during this dash/step
 * @param action - Interacting action kind (defaults to `"dodge"`)
 * @returns Newly crossed field/spatial descriptors
 */
export function detectSweptFieldCrossings(
  from: GridPoint,
  to: GridPoint,
  entities: readonly SpatialEntity[] | undefined,
  alreadyEnteredIds: ReadonlySet<string> = new Set(),
  action: ComboActionKind = "dodge",
): SweptFieldCrossingDescriptor[] {
  if (!entities || entities.length === 0) return [];
  const crossings: SweptFieldCrossingDescriptor[] = [];

  for (const entity of entities) {
    if (entity.remainingSeconds <= 0) continue;

    if (
      (entity.kind === "tripwire" || entity.kind === "tether") &&
      entity.anchorB
    ) {
      const crossed = evaluateTripwireCrossing(
        from,
        to,
        entity.position,
        entity.anchorB,
      );
      if (!crossed) continue;
      const alreadyCrossed = alreadyEnteredIds.has(entity.id);
      if (alreadyCrossed) continue;
      crossings.push({
        action,
        alreadyCrossed: false,
        element: entity.fieldElement,
        entityId: entity.id,
        entityKind: entity.kind,
        entryPoint: {
          x: (from.x + to.x) / 2,
          y: (from.y + to.y) / 2,
        },
      });
      continue;
    }

    const hit = intersectSegmentCircle(
      from,
      to,
      entity.position,
      entity.radius,
    );
    if (!hit.hit) continue;
    const alreadyCrossed = alreadyEnteredIds.has(entity.id);
    if (alreadyCrossed) continue;

    const comboOutcome = entity.fieldElement
      ? evaluateFieldCombo(entity.fieldElement, action)
      : undefined;

    crossings.push({
      action,
      alreadyCrossed: false,
      comboOutcome,
      element: entity.fieldElement,
      entityId: entity.id,
      entityKind: entity.kind,
      entryPoint: hit.entryPoint,
      exitPoint: hit.exitPoint,
    });
  }

  return crossings;
}
