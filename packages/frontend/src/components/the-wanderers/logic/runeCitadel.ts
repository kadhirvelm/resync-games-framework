import type { PlayerBarrierState } from "./abilities";
import { normalizeDir } from "./combatUtils";
import type { GridPoint } from "./wandererSimulation";

/** Seconds for obelisks to smash down from the sky onto the ring. */
export const CITADEL_SLAM_DURATION_SECONDS = 0.22;
/** Seconds after cast until energy beams finish sealing the hexagonal wall. */
export const CITADEL_LINK_COMPLETE_SECONDS = 0.36;
/** Maximum number of simultaneous Rune Citadels alive at once (main + sprouted Seeds). */
export const MAX_ACTIVE_CITADELS = 6;
/** Cooldown between barrier-refresh callouts while weaving across the perimeter. */
const REFRESH_TOAST_COOLDOWN_SECONDS = 0.55;

/** One active hexagonal Rune Citadel fortress dropped by `verdant-bastion`. */
export interface ActiveRuneCitadel {
  /** Defense-scaled barrier amount granted on cast and on crossing the wall. */
  barrierAmount: number;
  /** Duration in seconds of the refreshed player barrier. */
  barrierDurationSeconds: number;
  /** World center of the fortress ring. */
  center: GridPoint;
  /** Total active duration in seconds. */
  durationSeconds: number;
  /** Elapsed seconds since cast (drives slam drop and link-up animations). */
  elapsedSeconds: number;
  /** Unique citadel identifier. */
  id: string;
  /** Cooldown preventing toast spam when hovering on the wall perimeter. */
  lastRefreshToastCooldown: number;
  /** Number of obelisks arranged around the perimeter. */
  pillarCount: number;
  /** Exact world coordinates for each obelisk pillar. */
  pillars: GridPoint[];
  /** Whether the player was inside the citadel on the prior tick. */
  playerWasInside: boolean;
  /** Fortress perimeter radius in world units. */
  radius: number;
  /** Remaining active duration in seconds. */
  remainingSeconds: number;
  /** Deterministic visual seed for subtle rune offsets. */
  seed: number;
  /** Normalized flash intensity (`0..1`) pulsed when blocking shots or refreshing barrier. */
  wallFlash: number;
}

/** Input parameters for spawning a new {@link ActiveRuneCitadel}. */
export interface CreateRuneCitadelParams {
  barrierAmount: number;
  barrierDurationSeconds: number;
  center: GridPoint;
  durationSeconds: number;
  id: string;
  pillarCount: number;
  playerPos: GridPoint;
  radius: number;
}

/**
 * Builds world-space pillar coordinates evenly spaced around a fortress ring.
 * @param center - Ring center in world coordinates
 * @param radius - Ring radius in world units
 * @param count - Number of obelisk pillars
 * @returns Array of pillar coordinates starting from the top (`-pi/2`)
 */
export function buildCitadelPillars(
  center: GridPoint,
  radius: number,
  count: number,
): GridPoint[] {
  const safeCount = Math.max(3, Math.round(count));
  return Array.from({ length: safeCount }, (_, index) => {
    const angle = (index / safeCount) * Math.PI * 2 - Math.PI / 2;
    return {
      x: center.x + Math.cos(angle) * radius,
      y: center.y + Math.sin(angle) * radius,
    };
  });
}

/**
 * Creates a fresh {@link ActiveRuneCitadel} fortress instance.
 * @param params - Spawn configuration and resolved barrier strength
 * @returns Initialized active citadel state
 */
export function createRuneCitadel(
  params: CreateRuneCitadelParams,
): ActiveRuneCitadel {
  const distToPlayer = Math.hypot(
    params.playerPos.x - params.center.x,
    params.playerPos.y - params.center.y,
  );
  return {
    barrierAmount: params.barrierAmount,
    barrierDurationSeconds: params.barrierDurationSeconds,
    center: { ...params.center },
    durationSeconds: params.durationSeconds,
    elapsedSeconds: 0,
    id: params.id,
    lastRefreshToastCooldown: REFRESH_TOAST_COOLDOWN_SECONDS,
    pillarCount: Math.max(3, Math.round(params.pillarCount)),
    pillars: buildCitadelPillars(
      params.center,
      params.radius,
      params.pillarCount,
    ),
    playerWasInside: distToPlayer <= params.radius,
    radius: params.radius,
    remainingSeconds: params.durationSeconds,
    seed: params.center.x * 1.37 + params.center.y * 2.11,
    wallFlash: 1,
  };
}

/**
 * Checks whether an enemy projectile moving from `prevPos` to `nextPos` enters
 * or impacts a citadel's outer barrier wall. Uses a swept segment-vs-circle
 * check so fast shots never tunnel through the wall.
 * Outgoing player shots are never passed to this function.
 * @param prevPos - Projectile position before this step
 * @param nextPos - Projectile position after this step
 * @param projectileRadius - Collision radius of the enemy projectile
 * @param citadel - Active fortress barrier
 * @returns Impact coordinate along the wall, or `null` if not blocked
 */
export function doesSegmentCrossCitadelInward(
  prevPos: GridPoint,
  nextPos: GridPoint,
  projectileRadius: number,
  citadel: ActiveRuneCitadel,
): GridPoint | null {
  const wallRadius = citadel.radius + Math.max(0, projectileRadius);
  const startDx = prevPos.x - citadel.center.x;
  const startDy = prevPos.y - citadel.center.y;
  const startDistSq = startDx * startDx + startDy * startDy;
  const endDx = nextPos.x - citadel.center.x;
  const endDy = nextPos.y - citadel.center.y;
  const endDistSq = endDx * endDx + endDy * endDy;
  const wallRadiusSq = wallRadius * wallRadius;

  // Already strictly inside the fortress (e.g., shot spawned before pushout) — let it clear outward.
  if (startDistSq < wallRadiusSq * 0.92 && endDistSq > startDistSq) {
    return null;
  }

  const segX = nextPos.x - prevPos.x;
  const segY = nextPos.y - prevPos.y;
  const segLenSq = segX * segX + segY * segY;
  if (segLenSq <= 1e-8) {
    if (endDistSq <= wallRadiusSq) {
      const dir = normalizeDir({ x: endDx || 1, y: endDy });
      return {
        x: citadel.center.x + dir.x * citadel.radius,
        y: citadel.center.y + dir.y * citadel.radius,
      };
    }
    return null;
  }

  // Closest parameter t on [0, 1] along the swept segment to citadel center.
  const t = Math.max(
    0,
    Math.min(1, -(startDx * segX + startDy * segY) / segLenSq),
  );
  const closestX = startDx + segX * t;
  const closestY = startDy + segY * t;
  if (closestX * closestX + closestY * closestY > wallRadiusSq) {
    return null;
  }

  // Compute earliest entry intersection along [0, 1] so sparks appear right on the wall face.
  const a = segLenSq;
  const b = 2 * (startDx * segX + startDy * segY);
  const c = startDistSq - wallRadiusSq;
  const disc = Math.max(0, b * b - 4 * a * c);
  const enterT = Math.max(0, Math.min(1, (-b - Math.sqrt(disc)) / (2 * a)));
  const hitX = prevPos.x + segX * enterT;
  const hitY = prevPos.y + segY * enterT;
  const dir = normalizeDir({
    x: hitX - citadel.center.x,
    y: hitY - citadel.center.y,
  });
  return {
    x: citadel.center.x + dir.x * citadel.radius,
    y: citadel.center.y + dir.y * citadel.radius,
  };
}

/** Result of advancing active Rune Citadels by one simulation tick. */
export interface StepRuneCitadelsResult {
  /** Live citadels remaining after this tick. */
  citadels: ActiveRuneCitadel[];
  /** Updated player barrier state (refreshed on entering or exiting a citadel). */
  playerBarrier: PlayerBarrierState;
  /** True if the player crossed a citadel wall and should see a refresh callout. */
  refreshedBarrierToast: boolean;
  /** Flash intensity triggered on crossing a wall (used for wall pulse feedback). */
  refreshedBarrier: boolean;
}

/**
 * Advances all active Rune Citadels and refreshes the player's barrier whenever
 * the player runs in or out across a fortress perimeter.
 * @param citadels - Active citadels before this tick
 * @param dt - Clamped elapsed seconds
 * @param playerPos - Current player world position
 * @param playerBarrier - Current player barrier state
 * @param blockedCitadelIds - Citadel IDs that blocked an enemy projectile this tick
 * @returns Updated citadels, barrier state, and refresh feedback flags
 */
export function stepRuneCitadels(
  citadels: readonly ActiveRuneCitadel[],
  dt: number,
  playerPos: GridPoint,
  playerBarrier: PlayerBarrierState,
  blockedCitadelIds?: ReadonlySet<string>,
): StepRuneCitadelsResult {
  if (citadels.length === 0) {
    return {
      citadels: [],
      playerBarrier,
      refreshedBarrier: false,
      refreshedBarrierToast: false,
    };
  }

  let nextBarrier = playerBarrier;
  let refreshedBarrier = false;
  let refreshedBarrierToast = false;
  const remaining: ActiveRuneCitadel[] = [];

  for (const citadel of citadels) {
    const remainingSeconds = citadel.remainingSeconds - dt;
    if (remainingSeconds <= 0) continue;

    const elapsedSeconds = citadel.elapsedSeconds + dt;
    const isInside =
      Math.hypot(
        playerPos.x - citadel.center.x,
        playerPos.y - citadel.center.y,
      ) <= citadel.radius;
    const crossedThreshold = isInside !== citadel.playerWasInside;
    let lastRefreshToastCooldown = Math.max(
      0,
      citadel.lastRefreshToastCooldown - dt,
    );
    let wallFlash = Math.max(0, citadel.wallFlash - dt * 2.8);
    if (blockedCitadelIds?.has(citadel.id)) {
      wallFlash = 1;
    }

    if (isInside || crossedThreshold) {
      nextBarrier = {
        amount: Math.max(nextBarrier.amount, citadel.barrierAmount),
        remainingSeconds: Math.max(
          nextBarrier.remainingSeconds,
          citadel.barrierDurationSeconds,
        ),
        thornsDamage: nextBarrier.thornsDamage,
      };
      refreshedBarrier = true;
    }

    if (crossedThreshold) {
      wallFlash = Math.max(wallFlash, 0.85);
      if (lastRefreshToastCooldown <= 0) {
        refreshedBarrierToast = true;
        lastRefreshToastCooldown = REFRESH_TOAST_COOLDOWN_SECONDS;
      }
    }

    remaining.push({
      ...citadel,
      elapsedSeconds,
      lastRefreshToastCooldown,
      playerWasInside: isInside,
      remainingSeconds,
      wallFlash,
    });
  }

  return {
    citadels: remaining,
    playerBarrier: nextBarrier,
    refreshedBarrier,
    refreshedBarrierToast,
  };
}

/** Temporary invulnerable obelisk cocoon encapsulating the player after Obelisk Drop surfaces. */
export interface ActiveObeliskForm {
  /** Defense-scaled heavy barrier amount granted when the shell shatters. */
  barrierAmount: number;
  /** Duration in seconds of the heavy barrier granted on shatter. */
  barrierDurationSeconds: number;
  /** Total duration in seconds of the invulnerable obelisk shell. */
  durationSeconds: number;
  /** Elapsed seconds since emerging into obelisk form. */
  elapsedSeconds: number;
  /** World coordinate where the obelisk stands until it shatters. */
  position: GridPoint;
  /** Remaining duration in seconds before shattering open. */
  remainingSeconds: number;
}

/** Result of advancing the player's active obelisk shell by one tick. */
export interface StepObeliskFormResult {
  /** Remaining active obelisk shell, or `undefined` once shattered. */
  obeliskForm: ActiveObeliskForm | undefined;
  /** Updated player barrier state (heavy shield applied on shatter). */
  playerBarrier: PlayerBarrierState;
  /** World coordinate where the shell just shattered, if it finished this tick. */
  shatteredAt: GridPoint | undefined;
}

/**
 * Advances the player's invulnerable obelisk shell by one tick. When it ends,
 * it shatters and applies the heavy barrier shield.
 * @param obeliskForm - Active obelisk shell, if any
 * @param dt - Clamped elapsed seconds
 * @param playerBarrier - Current player barrier state
 * @returns Updated obelisk shell, barrier state, and shatter coordinate when complete
 */
export function stepObeliskForm(
  obeliskForm: ActiveObeliskForm | undefined,
  dt: number,
  playerBarrier: PlayerBarrierState,
): StepObeliskFormResult {
  if (!obeliskForm) {
    return { obeliskForm: undefined, playerBarrier, shatteredAt: undefined };
  }
  const remainingSeconds = obeliskForm.remainingSeconds - dt;
  if (remainingSeconds > 0) {
    return {
      obeliskForm: {
        ...obeliskForm,
        elapsedSeconds: obeliskForm.elapsedSeconds + dt,
        remainingSeconds,
      },
      playerBarrier,
      shatteredAt: undefined,
    };
  }
  return {
    obeliskForm: undefined,
    playerBarrier: {
      amount: Math.max(playerBarrier.amount, obeliskForm.barrierAmount),
      remainingSeconds: Math.max(
        playerBarrier.remainingSeconds,
        obeliskForm.barrierDurationSeconds,
      ),
      thornsDamage: playerBarrier.thornsDamage,
    },
    shatteredAt: { ...obeliskForm.position },
  };
}
