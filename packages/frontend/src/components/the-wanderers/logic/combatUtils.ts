import type { GridPoint } from "./wandererSimulation";

/** Minimal timed status shape accepted by shared status-merge utilities. */
export interface StatusLike {
  durationSeconds: number;
  kind: string;
  magnitude: number;
}

/** Minimal positioned entity accepted by shared target-selection utilities. */
export interface PositionedEntity {
  id: string;
  position: GridPoint;
}

/** Minimal ring-effect shape accepted by `pushRingEffect`. */
export interface RingEffectLike {
  affinity: unknown;
  angle: number;
  color: string;
  durationSeconds: number;
  id: string;
  kind: string;
  origin: GridPoint;
  radius: number;
  remainingSeconds: number;
}

/**
 * Clamps a finite numeric value into `[min, max]`.
 * @param value - Input value
 * @param min - Lower bound
 * @param max - Upper bound
 * @returns Clamped value
 */
export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * Normalizes a 2D vector, falling back to `fallback` (default `(1, 0)`) when degenerate.
 * @param vec - Input 2D vector
 * @param fallback - Returned when length is below `1e-4`
 * @returns Unit direction vector
 */
export function normalizeDir(
  vec: GridPoint,
  fallback: GridPoint = { x: 1, y: 0 },
): GridPoint {
  const len = Math.hypot(vec.x, vec.y);
  if (len < 0.0001) return { x: fallback.x, y: fallback.y };
  return { x: vec.x / len, y: vec.y / len };
}

/**
 * Merges a status application into a mutable array, keeping the longest duration
 * and strongest magnitude when the same `kind` is already present.
 * @param list - Mutable array of status entries
 * @param incoming - Incoming status entry to merge
 */
export function mergeStatusInto<T extends StatusLike>(
  list: T[],
  incoming: T,
): void {
  const existing = list.find((item) => item.kind === incoming.kind);
  if (!existing) {
    list.push({ ...incoming });
    return;
  }
  existing.durationSeconds = Math.max(
    existing.durationSeconds,
    incoming.durationSeconds,
  );
  existing.magnitude = Math.max(existing.magnitude, incoming.magnitude);
}

/**
 * Immutably merges `incoming` status applications onto `base`, keeping the
 * longest duration and strongest magnitude per status `kind`.
 * @param base - Starting status list
 * @param incoming - Additional statuses to merge
 * @returns New merged array (or shallow clone of `base` when `incoming` is empty)
 */
export function mergeStatuses<T extends StatusLike>(
  base: readonly T[],
  incoming?: readonly T[],
): T[] {
  const merged = base.map((item) => ({ ...item }));
  if (!incoming || incoming.length === 0) return merged;
  for (const status of incoming) {
    mergeStatusInto(merged, status);
  }
  return merged;
}

/**
 * Returns the nearest entity to `origin` within optional `maxRadius`,
 * excluding optional IDs and breaking exact ties deterministically by `id`.
 * @param origin - Reference world coordinate
 * @param candidates - Entities to search
 * @param options - Optional radius limit and excluded IDs
 * @returns Nearest match plus distance, or `null` if none qualify
 */
export function findNearestEntity<T extends PositionedEntity>(
  origin: GridPoint,
  candidates: readonly T[],
  options?: { excludeIds?: ReadonlySet<string>; maxRadius?: number },
): { dist: number; entity: T } | null {
  const maxRadius = options?.maxRadius ?? Number.POSITIVE_INFINITY;
  const excludeIds = options?.excludeIds;
  let best: T | null = null;
  let bestDist = maxRadius;

  for (const candidate of candidates) {
    if (excludeIds?.has(candidate.id)) continue;
    const dist = Math.hypot(
      candidate.position.x - origin.x,
      candidate.position.y - origin.y,
    );
    if (dist > bestDist) continue;
    if (
      dist < bestDist ||
      (best !== null && candidate.id.localeCompare(best.id) < 0)
    ) {
      best = candidate;
      bestDist = dist;
    }
  }
  return best ? { dist: bestDist, entity: best } : null;
}

/**
 * Picks the best target within `maxRange` favoring proximity and alignment with
 * `aimDir` (used by Pack Command, Possess, and directional target locks).
 * @param origin - Cast origin
 * @param aimDir - Aim vector (normalized internally)
 * @param candidates - Candidate targets
 * @param maxRange - Maximum selection distance in world units
 * @returns Best matching entity or `null` if none are in range
 */
export function pickBestTargetAlongAim<T extends PositionedEntity>(
  origin: GridPoint,
  aimDir: GridPoint,
  candidates: readonly T[],
  maxRange: number,
): T | null {
  const dir = normalizeDir(aimDir);
  let best: T | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const candidate of candidates) {
    const dx = candidate.position.x - origin.x;
    const dy = candidate.position.y - origin.y;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRange) continue;
    const alignment = dist > 0.001 ? (dx * dir.x + dy * dir.y) / dist : 1;
    const score = dist * (1.35 - Math.max(-0.5, alignment) * 0.65);
    if (score < bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}

/**
 * Appends a radial `"nova"` visual ring effect and increments `nextIdRef`.
 * @param effects - Mutable active effects list
 * @param nextIdRef - Mutable ID counter
 * @param idPrefix - ID prefix (e.g. `"pack-rally"`)
 * @param origin - World coordinate center
 * @param radius - Ring radius in world units
 * @param color - CSS color string
 * @param durationSeconds - Ring duration in seconds
 * @param affinity - Optional affinity tint
 */
export function pushRingEffect<TEffect extends RingEffectLike>(
  effects: TEffect[],
  nextIdRef: { value: number },
  idPrefix: string,
  origin: GridPoint,
  radius: number,
  color: string,
  durationSeconds: number,
  affinity: TEffect["affinity"],
): void {
  effects.push({
    affinity,
    angle: 0,
    color,
    durationSeconds,
    id: `${idPrefix}-${nextIdRef.value}`,
    kind: "nova",
    origin: { ...origin },
    radius,
    remainingSeconds: durationSeconds,
  } as TEffect);
  nextIdRef.value += 1;
}
