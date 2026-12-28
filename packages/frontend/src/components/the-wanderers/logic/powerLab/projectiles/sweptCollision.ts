import type { GridBounds, GridPoint } from "../../wandererSimulation";

/** Minimal circular target descriptor for swept hit detection. */
export interface SweptCircleTarget {
  id: string;
  position: GridPoint;
  radius: number;
}

/** Ordered hit record emitted by swept segment-circle collision. */
export interface SweptCircleHit {
  distance: number;
  enemyId: string;
  hitPoint: GridPoint;
  t: number;
}

/** Arbitrarily oriented solid wall segment used for normal bounce reflection. */
export interface WallSegment {
  a: GridPoint;
  b: GridPoint;
  id?: string;
}

/** Earliest collision between a moving segment and a world boundary or wall. */
export interface SweptWallHit {
  hitPoint: GridPoint;
  normal: GridPoint;
  t: number;
  wallId?: string;
}

/** Minimal hostile enemy projectile descriptor for interception sweeps. */
export interface SweptEnemyProjectile {
  id: string;
  position: GridPoint;
  radius?: number;
}

const EPSILON = 1e-9;

/**
 * Computes the earliest parametric time `t` in `[0, 1]` where the segment
 * `start -> end` enters or touches the circle `(center, radius)`.
 *
 * Returns `0` if `start` is already inside or touching the circle, and `null`
 * if the segment never reaches the circle.
 *
 * @param start - Segment start point
 * @param end - Segment end point
 * @param center - Circle center point
 * @param radius - Circle radius (must be non-negative)
 * @returns Earliest parametric hit time in `[0, 1]`, or `null`
 */
export function segmentCircleHitTime(
  start: GridPoint,
  end: GridPoint,
  center: GridPoint,
  radius: number,
): number | null {
  const safeRadius = Math.max(0, radius);
  const fx = start.x - center.x;
  const fy = start.y - center.y;
  const rSq = safeRadius * safeRadius;
  const c = fx * fx + fy * fy - rSq;

  // Already inside or touching at t = 0
  if (c <= 0) return 0;

  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const a = dx * dx + dy * dy;
  if (a < EPSILON) return null;

  const b = 2 * (fx * dx + fy * dy);
  // Moving away from circle while starting outside
  if (b >= 0) return null;

  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return null;

  const sqrtDisc = Math.sqrt(discriminant);
  const t = (-b - sqrtDisc) / (2 * a);
  if (t < 0 || t > 1) return null;
  return t;
}

/**
 * Detects every target crossed by the swept segment `start -> end` with radius
 * `projectileRadius`, sorted strictly by parametric distance along the segment
 * (tie-breaking lexicographically by `enemyId` for determinism).
 *
 * @param start - Previous projectile world position
 * @param end - Candidate next projectile world position
 * @param projectileRadius - Effective projectile collision radius
 * @param targets - Candidate circular targets
 * @returns Distance-ordered swept hit list
 */
export function findSweptHitsOrdered(
  start: GridPoint,
  end: GridPoint,
  projectileRadius: number,
  targets: readonly SweptCircleTarget[],
): SweptCircleHit[] {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const segLen = Math.hypot(dx, dy);
  const hits: SweptCircleHit[] = [];

  for (const target of targets) {
    const t = segmentCircleHitTime(
      start,
      end,
      target.position,
      projectileRadius + target.radius,
    );
    if (t === null) continue;
    hits.push({
      distance: t * segLen,
      enemyId: target.id,
      hitPoint: {
        x: start.x + dx * t,
        y: start.y + dy * t,
      },
      t,
    });
  }

  hits.sort((a, b) => a.t - b.t || a.enemyId.localeCompare(b.enemyId));
  return hits;
}

/**
 * Detects hostile enemy projectiles intercepted along the swept segment
 * `start -> end`, ordered by earliest contact time.
 *
 * @param start - Previous interceptor position
 * @param end - Next interceptor position
 * @param interceptRadius - Interception capture radius
 * @param enemyProjectiles - Active hostile projectiles
 * @returns Ordered intercepted projectile descriptors
 */
export function findSweptProjectileInterceptions(
  start: GridPoint,
  end: GridPoint,
  interceptRadius: number,
  enemyProjectiles: readonly SweptEnemyProjectile[],
): Array<{ id: string; t: number }> {
  const hits: Array<{ id: string; t: number }> = [];
  for (const ep of enemyProjectiles) {
    const combinedRadius = interceptRadius + Math.max(0, ep.radius ?? 0);
    const t = segmentCircleHitTime(start, end, ep.position, combinedRadius);
    if (t === null) continue;
    hits.push({ id: ep.id, t });
  }
  hits.sort((a, b) => a.t - b.t || a.id.localeCompare(b.id));
  return hits;
}

/**
 * Finds the earliest inward boundary wall hit for a segment moving against
 * the edges of `bounds`. Only collides when moving outward (`dot < 0`).
 *
 * @param start - Segment start point
 * @param end - Segment end point
 * @param bounds - Axis-aligned world bounds
 * @returns Earliest boundary wall hit, or `null`
 */
export function segmentIntersectBounds(
  start: GridPoint,
  end: GridPoint,
  bounds: GridBounds,
): SweptWallHit | null {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  let best: SweptWallHit | null = null;

  const consider = (t: number, normal: GridPoint, wallId: string) => {
    if (t < 0 || t > 1) return;
    if (dx * normal.x + dy * normal.y >= -EPSILON) return;
    if (!best || t < best.t) {
      best = {
        hitPoint: { x: start.x + dx * t, y: start.y + dy * t },
        normal,
        t,
        wallId,
      };
    }
  };

  if (dx < -EPSILON) {
    const t = start.x <= bounds.minX ? 0 : (bounds.minX - start.x) / dx;
    consider(t, { x: 1, y: 0 }, "bounds-minX");
  } else if (dx > EPSILON) {
    const t = start.x >= bounds.maxX ? 0 : (bounds.maxX - start.x) / dx;
    consider(t, { x: -1, y: 0 }, "bounds-maxX");
  }

  if (dy < -EPSILON) {
    const t = start.y <= bounds.minY ? 0 : (bounds.minY - start.y) / dy;
    consider(t, { x: 0, y: 1 }, "bounds-minY");
  } else if (dy > EPSILON) {
    const t = start.y >= bounds.maxY ? 0 : (bounds.maxY - start.y) / dy;
    consider(t, { x: 0, y: -1 }, "bounds-maxY");
  }

  return best;
}

/**
 * Intersects a moving segment `start -> end` with a solid line-segment wall,
 * returning the earliest contact point and unit normal opposing the motion.
 *
 * @param start - Segment start point
 * @param end - Segment end point
 * @param wall - Solid wall segment
 * @returns Wall hit metadata, or `null` when non-intersecting
 */
export function segmentIntersectWallSegment(
  start: GridPoint,
  end: GridPoint,
  wall: WallSegment,
): SweptWallHit | null {
  const rx = end.x - start.x;
  const ry = end.y - start.y;
  const sx = wall.b.x - wall.a.x;
  const sy = wall.b.y - wall.a.y;
  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) < EPSILON) return null;

  const qpx = wall.a.x - start.x;
  const qpy = wall.a.y - start.y;
  const t = (qpx * sy - qpy * sx) / denom;
  const u = (qpx * ry - qpy * rx) / denom;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;

  const segLen = Math.hypot(sx, sy);
  if (segLen < EPSILON) return null;
  let nx = -sy / segLen;
  let ny = sx / segLen;
  // Flip normal so it always faces into the incoming ray
  if (rx * nx + ry * ny > 0) {
    nx = -nx;
    ny = -ny;
  }

  return {
    hitPoint: { x: start.x + rx * t, y: start.y + ry * t },
    normal: { x: nx, y: ny },
    t,
    wallId: wall.id,
  };
}

/**
 * Finds the earliest wall collision across world boundaries and custom wall
 * segments along the swept segment `start -> end`.
 *
 * @param start - Previous centerline position
 * @param end - Candidate next centerline position
 * @param bounds - Optional world boundary box
 * @param walls - Optional arbitrary wall segments
 * @returns Earliest wall collision, or `null`
 */
export function findFirstWallHit(
  start: GridPoint,
  end: GridPoint,
  bounds?: GridBounds,
  walls?: readonly WallSegment[],
): SweptWallHit | null {
  let best = bounds ? segmentIntersectBounds(start, end, bounds) : null;
  if (!walls || walls.length === 0) return best;

  for (const wall of walls) {
    const hit = segmentIntersectWallSegment(start, end, wall);
    if (!hit) continue;
    if (!best || hit.t < best.t) {
      best = hit;
    }
  }
  return best;
}

/**
 * Returns `true` when the straight line from `from` to `to` does not intersect
 * any solid wall segment (stone room walls, closed doors, or sealed gates).
 * @param from - Attacker or observer world coordinate
 * @param to - Target world coordinate
 * @param walls - Solid wall segments for the current world
 * @returns `true` if unobstructed line of sight exists
 */
export function hasLineOfSight(
  from: GridPoint,
  to: GridPoint,
  walls?: readonly WallSegment[],
): boolean {
  if (!walls || walls.length === 0) return true;
  // Runs for every enemy and player each frame, so it stops at the first wall
  // and skips walls outside the sight line's box without building hit data.
  const minX = Math.min(from.x, to.x);
  const maxX = Math.max(from.x, to.x);
  const minY = Math.min(from.y, to.y);
  const maxY = Math.max(from.y, to.y);
  const rx = to.x - from.x;
  const ry = to.y - from.y;
  for (const { a, b } of walls) {
    if (a.x < minX && b.x < minX) continue;
    if (a.x > maxX && b.x > maxX) continue;
    if (a.y < minY && b.y < minY) continue;
    if (a.y > maxY && b.y > maxY) continue;
    const sx = b.x - a.x;
    const sy = b.y - a.y;
    const denom = rx * sy - ry * sx;
    if (Math.abs(denom) < EPSILON) continue;
    const qpx = a.x - from.x;
    const qpy = a.y - from.y;
    const t = (qpx * sy - qpy * sx) / denom;
    if (t < 0 || t > 1) continue;
    const u = (qpx * ry - qpy * rx) / denom;
    if (u >= 0 && u <= 1) return false;
  }
  return true;
}
