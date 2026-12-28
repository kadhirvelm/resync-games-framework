import type { EvolutionVfxSlot } from "./evolutionSkillDefs/types";
import type { LeapState } from "./movementMechanics";
import type { GridPoint } from "./wandererSimulation";

/** How long a crashed Starfall star stays embedded in the ground (matches Geo Behemoth boulders). */
export const FALLEN_STAR_DURATION_SECONDS = 10;
/** Final seconds over which an expiring star sinks and fades cleanly away. */
export const FALLEN_STAR_FADE_SECONDS = 0.65;
/** Brief pop-in duration as a newly crashed star embeds into the ground crack. */
export const FALLEN_STAR_RISE_SECONDS = 0.22;
/** Maximum concurrent fallen stars kept on the field. */
export const MAX_ACTIVE_FALLEN_STARS = 12;
/** Visual/collision footprint radius of one embedded fallen star in world units. */
export const FALLEN_STAR_RADIUS = 0.92;

/** Cooldown for Meteor Streak (`Space`) when jumping to an existing fallen star. */
export const STARFALL_HOP_REDUCED_COOLDOWN_SECONDS = 0.4;
/** Cooldown for Meteor Streak (`Space`) when calling a new star down before hopping. */
export const STARFALL_HOP_CALL_COOLDOWN_SECONDS = 2.2;
/** Delay for the called star to plummet from the sky and slam the ground. */
export const STARFALL_CALL_STAR_DROP_SECONDS = 0.32;
/** Flight duration of the hero's comet hop arc onto a fallen star. */
export const STARFALL_HOP_FLIGHT_SECONDS = 0.24;
/** Distance along aim where a new star slams when no fallen star is available. */
export const STARFALL_CALL_DISTANCE = 5.4;
/** Minimum distance for a star to count as a hop target (avoids hopping in place). */
export const STARFALL_STAR_SEARCH_MIN_DIST = 1.1;
/** Maximum distance for Space to snap to an existing fallen star. */
export const STARFALL_STAR_SEARCH_MAX_DIST = 18.0;
/** Minimum spacing between adjacent fallen stars so craters never stack on top of each other. */
export const STARFALL_MIN_SEPARATION = 3.4;

/** One crashed grounded beacon embedded in the arena floor (e.g. Starfall star). */
export interface ActiveFallenStar {
  /** Deterministic crack angle/style seed. */
  craterSeed: number;
  /** Optional hand-drawn ground crater decal VFX slot. */
  craterVfx?: EvolutionVfxSlot;
  /** Total active duration in seconds before fading out. */
  durationSeconds: number;
  /** Elapsed time since crashing into the ground. */
  elapsedSeconds: number;
  /** Unique fallen-star identifier. */
  id: string;
  /** World-space position where the star landed. */
  position: GridPoint;
  /** Countdown pulse intensity (`0..1`) triggered when the hero hops onto this star. */
  pulseTimer: number;
  /** World-space footprint radius for rendering. */
  radius: number;
  /** Remaining lifetime in seconds. */
  remainingSeconds: number;
  /** Subtle deterministic lean angle in radians so constellations look organic. */
  rotationRad: number;
  /** Relative visual size multiplier (`1.0` default). */
  scale: number;
  /** Optional hand-drawn upright beacon sprite VFX slot. */
  visualSlot?: EvolutionVfxSlot;
}

/** Multi-phase runtime state for Starfall Striker's `Meteor Streak` (`Space`). */
export interface ActiveStarfallHop {
  /** Normalized cast direction captured when `Space` was pressed. */
  aim: GridPoint;
  /** True when this hop called down a fresh star (plants 2 Wisps vs 1 Wisp on quick hop). */
  calledNewStar: boolean;
  /** Total cooldown assigned to this cast (for HUD/debug/test inspection). */
  cooldownSeconds: number;
  /** Starting world coordinate of the current hop arc. */
  from: GridPoint;
  /** Unique hop instance ID. */
  id: string;
  /** Landing AoE damage ratio of Attack. */
  landingDamageScale: number;
  /** Landing AoE blast radius in world units. */
  landingRadius: number;
  /** Tracks whether the initial launch audio cue has been emitted. */
  launchSoundEmitted?: boolean;
  /** Peak visual arc height of the comet hop in world units. */
  peakHeight: number;
  /** Total duration of the current phase in seconds. */
  phaseDurationSeconds: number;
  /** Current step: waiting for a called star to slam, or leaping onto the star. */
  phase: "calling-star" | "hopping";
  /** ID of the grounded fallen star being targeted (once present). */
  starId?: string;
  /** World-space crash/landing coordinate. */
  target: GridPoint;
  /** Remaining seconds in the current phase. */
  timerSeconds: number;
}

/** Options for creating a grounded {@link ActiveFallenStar}. */
export interface CreateFallenStarParams {
  craterVfx?: EvolutionVfxSlot;
  durationSeconds?: number;
  id: string;
  position: GridPoint;
  radius?: number;
  scale?: number;
  seed?: number;
  visualSlot?: EvolutionVfxSlot;
}

/**
 * Creates a newly crashed grounded beacon embedded on the arena floor.
 * @param params - Beacon identifier, position, optional duration/scale/seed/VFX
 * @returns Initialized {@link ActiveFallenStar}
 */
export function createFallenStar(
  params: CreateFallenStarParams,
): ActiveFallenStar {
  const durationSeconds =
    params.durationSeconds ?? FALLEN_STAR_DURATION_SECONDS;
  const seed = params.seed ?? 1;
  // Deterministic subtle lean between -0.24 and +0.24 radians.
  const rotationRad = (((seed * 73 + 19) % 100) / 100 - 0.5) * 0.48;
  return {
    craterSeed: seed,
    craterVfx: params.craterVfx,
    durationSeconds,
    elapsedSeconds: 0,
    id: params.id,
    position: { ...params.position },
    pulseTimer: 0.45,
    radius: params.radius ?? FALLEN_STAR_RADIUS,
    remainingSeconds: durationSeconds,
    rotationRad,
    scale: params.scale ?? 1,
    visualSlot: params.visualSlot,
  };
}

/**
 * Advances all grounded fallen stars by `dt` and drops expired ones.
 * @param stars - Currently active fallen stars
 * @param dt - Frame delta seconds
 * @returns Surviving stars and IDs that expired this tick
 */
export function stepFallenStars(
  stars: readonly ActiveFallenStar[],
  dt: number,
): { expiredIds: string[]; stars: ActiveFallenStar[] } {
  if (stars.length === 0) {
    return { expiredIds: [], stars: [] };
  }
  const surviving: ActiveFallenStar[] = [];
  const expiredIds: string[] = [];
  for (const star of stars) {
    const remainingSeconds = star.remainingSeconds - dt;
    if (remainingSeconds <= 0) {
      expiredIds.push(star.id);
      continue;
    }
    surviving.push({
      ...star,
      elapsedSeconds: star.elapsedSeconds + dt,
      pulseTimer: Math.max(0, star.pulseTimer - dt),
      remainingSeconds,
    });
  }
  return { expiredIds, stars: surviving };
}

/**
 * Selects the eligible living fallen star within `[minDistance, maxDistance]` of
 * `origin` that is closest to `cursor` (or closest to `origin` when no cursor is given).
 * @param stars - Active fallen stars on the field
 * @param origin - Player world position
 * @param options - Optional minimum/maximum search distances and cursor target
 * @returns Best eligible star, or `undefined` if none qualify
 */
export function findNearestFallenStar(
  stars: readonly ActiveFallenStar[] | undefined,
  origin: GridPoint,
  options?: { cursor?: GridPoint; maxDistance?: number; minDistance?: number },
): ActiveFallenStar | undefined {
  if (!stars || stars.length === 0) return undefined;
  const minDist = options?.minDistance ?? STARFALL_STAR_SEARCH_MIN_DIST;
  const maxDist = options?.maxDistance ?? STARFALL_STAR_SEARCH_MAX_DIST;
  const anchor = options?.cursor ?? origin;
  let best: ActiveFallenStar | undefined;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const star of stars) {
    if (star.remainingSeconds <= 0.12) continue;
    const distFromPlayer = Math.hypot(
      star.position.x - origin.x,
      star.position.y - origin.y,
    );
    if (distFromPlayer < minDist || distFromPlayer > maxDist) continue;
    const distFromAnchor = Math.hypot(
      star.position.x - anchor.x,
      star.position.y - anchor.y,
    );
    if (distFromAnchor < bestDist) {
      bestDist = distFromAnchor;
      best = star;
    }
  }
  return best;
}

/**
 * Projects an active `"hopping"` {@link ActiveStarfallHop} into a synthetic
 * {@link LeapState} so `drawCharacter` lifts the hero along a smooth comet parabola.
 * @param hop - Active Starfall hop (or `undefined`)
 * @returns Synthetic leap visual state while airborne, otherwise `undefined`
 */
export function starfallHopToLeapState(
  hop: ActiveStarfallHop | undefined,
): LeapState | undefined {
  if (hop?.phase !== "hopping") return undefined;
  const duration = Math.max(0.05, hop.phaseDurationSeconds);
  const elapsed = Math.max(0, Math.min(duration, duration - hop.timerSeconds));
  const t = elapsed / duration;
  const height = Math.sin(t * Math.PI) * hop.peakHeight;
  return {
    active: true,
    durationSeconds: duration,
    elapsedSeconds: elapsed,
    from: hop.from,
    height,
    peakHeight: hop.peakHeight,
    slamDamageRatio: 0,
    slamRadius: 0,
    to: hop.target,
    visualTheme: "default",
  };
}
