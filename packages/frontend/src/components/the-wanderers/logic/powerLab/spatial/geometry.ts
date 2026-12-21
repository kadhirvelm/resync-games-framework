import {
  evaluateReflectiveWall,
  type SpatialEntity,
} from "../../spatialFields";
import type { GridPoint } from "../../wandererSimulation";
import type { PowerVisualCue, WorldCollisionAdapter } from "../types";

const EPSILON = 1e-9;

/** Default half-thickness applied to `temporary-wall` and `reflective-wall` segments. */
export const DEFAULT_WALL_HALF_THICKNESS = 0.25;

/** Default corridor half-width applied to `tether` segments. */
export const DEFAULT_TETHER_HALF_WIDTH = 0.35;

/** Result of intersecting a swept movement segment `[a, b]` with a wall/wire segment `[c, d]`. */
export interface SegmentCrossingResult {
  crossed: boolean;
  normal: GridPoint;
  point: GridPoint;
  t: number;
  u: number;
}

/** Result of intersecting a swept movement segment `[prevPos, nextPos]` with a circle. */
export interface SweptCircleCrossingResult {
  crossed: boolean;
  entered: boolean;
  entryPoint?: GridPoint;
  entryT?: number;
  exited: boolean;
  insideAfter: boolean;
  insideBefore: boolean;
}

/** Input specification for a beam / line delivery cast. */
export interface BeamSpec {
  color?: string;
  direction: GridPoint;
  durationSeconds?: number;
  length: number;
  origin: GridPoint;
  /** Full visual display width; hit corridor half-width is strictly `width / 2`. */
  width: number;
}

/** Resolved beam geometry guaranteeing matching hit corridor and visual width. */
export interface ResolvedBeamGeometry {
  blockedByWallId?: string;
  color: string;
  direction: GridPoint;
  displayWidth: number;
  durationSeconds: number;
  end: GridPoint;
  hitCorridorHalfWidth: number;
  length: number;
  origin: GridPoint;
  reflectedByWallId?: string;
  reflectedDirection?: GridPoint;
  visualCue: Omit<PowerVisualCue, "id">;
}

/** Candidate target tested against a beam corridor. */
export interface BeamTargetCandidate {
  id: string;
  position: GridPoint;
  radius?: number;
}

/** Ordered hit record along a beam corridor. */
export interface BeamHitResult {
  closestPoint: GridPoint;
  distanceAlongBeam: number;
  perpendicularDistance: number;
  t: number;
  targetId: string;
}

/** Complete beam resolution result including ordered hits and matching visual cue. */
export interface BeamResolutionResult {
  beam: ResolvedBeamGeometry;
  hits: BeamHitResult[];
}

/**
 * Normalizes a 2D vector, returning `{ x: 1, y: 0 }` when magnitude is near zero.
 * @param vec - Vector to normalize
 * @returns Unit vector
 */
export function normalizeVector(vec: GridPoint): GridPoint {
  const len = Math.hypot(vec.x, vec.y);
  if (len <= EPSILON) return { x: 1, y: 0 };
  return { x: vec.x / len, y: vec.y / len };
}

/**
 * Returns the two endpoints `[a, b]` of a segment-based spatial entity
 * (`temporary-wall`, `reflective-wall`, `tripwire`, `tether`, or `portal-pair`).
 * Falls back to a horizontal segment centered on `entity.position` when `anchorB` is omitted.
 * @param entity - Spatial entity
 * @returns Segment endpoints `{ a, b }`
 */
export function getSpatialSegmentEndpoints(entity: SpatialEntity): {
  a: GridPoint;
  b: GridPoint;
} {
  if (entity.anchorB) {
    return {
      a: { ...entity.position },
      b: { ...entity.anchorB },
    };
  }
  const halfLen = Math.max(0.1, entity.radius);
  return {
    a: { x: entity.position.x - halfLen, y: entity.position.y },
    b: { x: entity.position.x + halfLen, y: entity.position.y },
  };
}

/**
 * Projects a point onto segment `[a, b]` and returns the closest point,
 * normalized parameter `t` in `[0, 1]`, and Euclidean distance.
 * @param point - Query point
 * @param a - Segment start
 * @param b - Segment end
 * @returns Closest point projection details
 */
export function closestPointOnSegment(
  point: GridPoint,
  a: GridPoint,
  b: GridPoint,
): { distance: number; point: GridPoint; t: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= EPSILON) {
    return {
      distance: Math.hypot(point.x - a.x, point.y - a.y),
      point: { ...a },
      t: 0,
    };
  }
  const rawT = ((point.x - a.x) * dx + (point.y - a.y) * dy) / lenSq;
  const t = Math.max(0, Math.min(1, rawT));
  const closest = { x: a.x + dx * t, y: a.y + dy * t };
  return {
    distance: Math.hypot(point.x - closest.x, point.y - closest.y),
    point: closest,
    t,
  };
}

/**
 * Tests whether a swept segment `[prevPos, nextPos]` crosses a wall or wire segment `[a, b]`.
 * Returns exact intersection parameter `t`, hit point, and unit normal facing `prevPos`.
 * @param prevPos - Previous frame position
 * @param nextPos - Next frame position
 * @param a - Wall/wire start
 * @param b - Wall/wire end
 * @returns Segment crossing record or `null` if no crossing occurs
 */
export function evaluateWallSegmentCrossing(
  prevPos: GridPoint,
  nextPos: GridPoint,
  a: GridPoint,
  b: GridPoint,
): SegmentCrossingResult | null {
  const rx = nextPos.x - prevPos.x;
  const ry = nextPos.y - prevPos.y;
  const sx = b.x - a.x;
  const sy = b.y - a.y;
  const wallLen = Math.hypot(sx, sy);
  if (wallLen <= EPSILON) return null;

  let nx = -sy / wallLen;
  let ny = sx / wallLen;
  const prevOffset = (prevPos.x - a.x) * nx + (prevPos.y - a.y) * ny;
  if (prevOffset < 0) {
    nx = -nx;
    ny = -ny;
  }

  const denom = rx * sy - ry * sx;
  const qpx = a.x - prevPos.x;
  const qpy = a.y - prevPos.y;

  if (Math.abs(denom) <= EPSILON) {
    const cross = qpx * ry - qpy * rx;
    if (Math.abs(cross) > EPSILON) return null;
    const projA = closestPointOnSegment(prevPos, a, b);
    if (projA.distance > 1e-6) return null;
    return {
      crossed: true,
      normal: { x: nx, y: ny },
      point: projA.point,
      t: 0,
      u: projA.t,
    };
  }

  const t = (qpx * sy - qpy * sx) / denom;
  const u = (qpx * ry - qpy * rx) / denom;
  if (t < -EPSILON || t > 1 + EPSILON || u < -EPSILON || u > 1 + EPSILON) {
    return null;
  }

  const clampedT = Math.max(0, Math.min(1, t));
  const clampedU = Math.max(0, Math.min(1, u));
  return {
    crossed: true,
    normal: { x: nx, y: ny },
    point: {
      x: prevPos.x + rx * clampedT,
      y: prevPos.y + ry * clampedT,
    },
    t: clampedT,
    u: clampedU,
  };
}

/**
 * Performs swept segment-to-circle intersection between `[prevPos, nextPos]` and `(center, radius)`.
 * Catches arbitrarily fast projectiles that start and end outside the circle while crossing through it,
 * and distinguishes initial entry from remaining inside.
 * @param prevPos - Previous frame position
 * @param nextPos - Current frame position
 * @param center - Field center position
 * @param radius - Field radius
 * @param wasInside - Prior occupancy state if tracked externally
 * @returns Swept crossing and entry/exit flags
 */
export function evaluateSweptCircleCrossing(
  prevPos: GridPoint,
  nextPos: GridPoint,
  center: GridPoint,
  radius: number,
  wasInside?: boolean,
): SweptCircleCrossingResult {
  const safeRadius = Math.max(0, radius);
  const insideBefore =
    wasInside ??
    Math.hypot(prevPos.x - center.x, prevPos.y - center.y) <= safeRadius;
  const insideAfter =
    Math.hypot(nextPos.x - center.x, nextPos.y - center.y) <= safeRadius;

  const dx = nextPos.x - prevPos.x;
  const dy = nextPos.y - prevPos.y;
  const fx = prevPos.x - center.x;
  const fy = prevPos.y - center.y;
  const a = dx * dx + dy * dy;

  if (a <= EPSILON) {
    return {
      crossed: insideBefore || insideAfter,
      entered: !insideBefore && insideAfter,
      entryPoint: !insideBefore && insideAfter ? { ...nextPos } : undefined,
      entryT: !insideBefore && insideAfter ? 0 : undefined,
      exited: insideBefore && !insideAfter,
      insideAfter,
      insideBefore,
    };
  }

  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - safeRadius * safeRadius;
  const disc = b * b - 4 * a * c;

  if (disc < 0) {
    return {
      crossed: false,
      entered: false,
      exited: insideBefore && !insideAfter,
      insideAfter,
      insideBefore,
    };
  }

  const sqrtDisc = Math.sqrt(Math.max(0, disc));
  const t1 = (-b - sqrtDisc) / (2 * a);
  const t2 = (-b + sqrtDisc) / (2 * a);
  const hitsSegment = t2 >= 0 && t1 <= 1;

  if (!hitsSegment) {
    return {
      crossed: false,
      entered: false,
      exited: insideBefore && !insideAfter,
      insideAfter,
      insideBefore,
    };
  }

  const entryT = Math.max(0, Math.min(1, t1));
  const entryPoint = {
    x: prevPos.x + dx * entryT,
    y: prevPos.y + dy * entryT,
  };
  const entered = !insideBefore && hitsSegment;
  const exited = insideBefore && !insideAfter;
  return {
    crossed: true,
    entered,
    entryPoint: entered ? entryPoint : undefined,
    entryT: entered ? entryT : undefined,
    exited,
    insideAfter,
    insideBefore,
  };
}

/**
 * Resolves a moving circle (actor or enemy) against a `temporary-wall` segment so it cannot pass through.
 * @param prevPos - Previous position
 * @param nextPos - Desired next position
 * @param entityRadius - Radius of the moving actor/enemy
 * @param wall - Temporary wall entity
 * @returns Collision-resolved position and blocked flag
 */
export function resolveActorAgainstTemporaryWall(
  prevPos: GridPoint,
  nextPos: GridPoint,
  entityRadius: number,
  wall: SpatialEntity,
): { blocked: boolean; position: GridPoint } {
  const { a, b } = getSpatialSegmentEndpoints(wall);
  const minSeparation =
    Math.max(0, entityRadius) +
    (wall.wallHalfThickness ?? DEFAULT_WALL_HALF_THICKNESS);

  const crossing = evaluateWallSegmentCrossing(prevPos, nextPos, a, b);
  if (crossing) {
    const safePos = {
      x: crossing.point.x + crossing.normal.x * minSeparation,
      y: crossing.point.y + crossing.normal.y * minSeparation,
    };
    return { blocked: true, position: safePos };
  }

  const proj = closestPointOnSegment(nextPos, a, b);
  if (proj.distance < minSeparation) {
    const prevProj = closestPointOnSegment(prevPos, a, b);
    const dirX =
      proj.distance > EPSILON
        ? (nextPos.x - proj.point.x) / proj.distance
        : prevProj.distance > EPSILON
          ? (prevPos.x - prevProj.point.x) / prevProj.distance
          : 0;
    const dirY =
      proj.distance > EPSILON
        ? (nextPos.y - proj.point.y) / proj.distance
        : prevProj.distance > EPSILON
          ? (prevPos.y - prevProj.point.y) / prevProj.distance
          : 1;
    return {
      blocked: true,
      position: {
        x: proj.point.x + dirX * minSeparation,
        y: proj.point.y + dirY * minSeparation,
      },
    };
  }

  return { blocked: false, position: nextPos };
}

/**
 * Computes beam geometry clamping against `WorldCollisionAdapter` bounds and
 * spatial walls (`temporary-wall` blocks; `reflective-wall` reports a reflection vector).
 * Guarantees `hitCorridorHalfWidth === displayWidth / 2`.
 * @param spec - Authored beam specification
 * @param obstacles - Active spatial entities (walls checked for occlusion/reflection)
 * @param world - Optional world collision adapter for bounds clamping
 * @returns Resolved beam geometry with matching visual cue
 */
export function computeBeamGeometry(
  spec: BeamSpec,
  obstacles: readonly SpatialEntity[] = [],
  world?: WorldCollisionAdapter,
): ResolvedBeamGeometry {
  const dir = normalizeVector(spec.direction);
  const displayWidth = Math.max(0.05, spec.width);
  const hitCorridorHalfWidth = displayWidth / 2;
  const maxLength = Math.max(0.05, spec.length);
  const origin = { ...spec.origin };

  let bestLength = maxLength;
  let blockedByWallId: string | undefined;
  let reflectedByWallId: string | undefined;
  let reflectedDirection: GridPoint | undefined;

  const nominalEnd: GridPoint = {
    x: origin.x + dir.x * maxLength,
    y: origin.y + dir.y * maxLength,
  };

  // Clamp to world bounds ray-AABB intersection when world adapter is provided.
  if (world) {
    const { minX, maxX, minY, maxY } = world.bounds;
    const candidateEnds: number[] = [];
    if (dir.x > EPSILON) candidateEnds.push((maxX - origin.x) / dir.x);
    if (dir.x < -EPSILON) candidateEnds.push((minX - origin.x) / dir.x);
    if (dir.y > EPSILON) candidateEnds.push((maxY - origin.y) / dir.y);
    if (dir.y < -EPSILON) candidateEnds.push((minY - origin.y) / dir.y);
    for (const dist of candidateEnds) {
      if (dist >= 0 && dist < bestLength) {
        bestLength = dist;
      }
    }
  }

  for (const wall of obstacles) {
    if (wall.kind !== "temporary-wall" && wall.kind !== "reflective-wall") {
      continue;
    }
    const { a, b } = getSpatialSegmentEndpoints(wall);
    const hit = evaluateWallSegmentCrossing(origin, nominalEnd, a, b);
    if (!hit) continue;
    const dist = hit.t * maxLength;
    if (dist < bestLength) {
      bestLength = dist;
      if (wall.kind === "temporary-wall") {
        blockedByWallId = wall.id;
        reflectedByWallId = undefined;
        reflectedDirection = undefined;
      } else {
        blockedByWallId = undefined;
        reflectedByWallId = wall.id;
        reflectedDirection = normalizeVector(evaluateReflectiveWall(dir, a, b));
      }
    }
  }

  const end: GridPoint = {
    x: origin.x + dir.x * bestLength,
    y: origin.y + dir.y * bestLength,
  };
  const color = spec.color ?? "#38bdf8";
  const durationSeconds = Math.max(0.05, spec.durationSeconds ?? 0.25);

  return {
    blockedByWallId,
    color,
    direction: dir,
    displayWidth,
    durationSeconds,
    end,
    hitCorridorHalfWidth,
    length: bestLength,
    origin,
    reflectedByWallId,
    reflectedDirection,
    visualCue: {
      color,
      durationSeconds,
      kind: "beam",
      label: `w:${displayWidth.toFixed(2)}`,
      layer: "travel",
      origin,
      // Visual radius stores the exact half-width matching the hit corridor.
      radius: hitCorridorHalfWidth,
      remainingSeconds: durationSeconds,
      target: end,
    },
  };
}

/**
 * Resolves all targets struck by a beam corridor using the exact same half-width
 * (`beam.hitCorridorHalfWidth === beam.displayWidth / 2`) emitted in `beam.visualCue.radius`.
 * Hits are sorted closest-first along the beam direction.
 * @param spec - Authored beam specification
 * @param targets - Candidate targets
 * @param obstacles - Spatial entities (walls) that block/reflect the beam
 * @param world - Optional world collision adapter
 * @returns Resolved beam geometry and ordered hit records
 */
export function resolveBeamHits(
  spec: BeamSpec,
  targets: readonly BeamTargetCandidate[],
  obstacles: readonly SpatialEntity[] = [],
  world?: WorldCollisionAdapter,
): BeamResolutionResult {
  const beam = computeBeamGeometry(spec, obstacles, world);
  const hits: BeamHitResult[] = [];

  for (const target of targets) {
    const targetRadius = Math.max(0, target.radius ?? 0);
    const proj = closestPointOnSegment(target.position, beam.origin, beam.end);
    const threshold = beam.hitCorridorHalfWidth + targetRadius;
    if (proj.distance <= threshold) {
      hits.push({
        closestPoint: proj.point,
        distanceAlongBeam: proj.t * beam.length,
        perpendicularDistance: proj.distance,
        t: proj.t,
        targetId: target.id,
      });
    }
  }

  hits.sort((a, b) => a.distanceAlongBeam - b.distanceAlongBeam);
  return { beam, hits };
}
