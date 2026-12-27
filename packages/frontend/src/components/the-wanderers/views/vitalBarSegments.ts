/** Geometry for drawing a shield/barrier segment on a horizontal HP bar. */
export interface ShieldBarSegments {
  /** Whether the shield is close to expiring and should pulse. */
  expiring: boolean;
  /** Red HP fill width as a percentage (`0..100`). */
  healthPercent: number;
  /** True when `health + shield > maxHealth` (wraps right-to-left over HP). */
  overflow: boolean;
  /** Left offset of the shield layer as a percentage (`0..100`). */
  shieldLeftPercent: number;
  /** Width of the shield layer as a percentage (`0..100`). */
  shieldWidthPercent: number;
  /** Display shield value rounded to the nearest whole number. */
  shieldValue: number;
}

/** Remaining seconds below which a shield begins pulsing to warn of expiry. */
export const SHIELD_EXPIRY_WARNING_SECONDS = 1.5;

/**
 * Computes contiguous stacked HP + shield bar geometry using the League/Grid2/Hades II
 * hybrid pattern: shields attach to the right of current HP when they fit, and wrap
 * cleanly from the right edge across the bar when they overflow Max HP so the true
 * Health percentage never visually shrinks.
 * @param health - Current player HP
 * @param maxHealth - Player maximum HP
 * @param shield - Current temporary barrier/shield amount
 * @param remainingSeconds - Remaining duration of the active shield in seconds
 * @returns Percentage layout and warning flags for the HP + shield bar
 */
export function computeShieldBarSegments(
  health: number,
  maxHealth: number,
  shield = 0,
  remainingSeconds = 0,
): ShieldBarSegments {
  const safeMax = Math.max(1, maxHealth);
  const safeHp = Math.min(safeMax, Math.max(0, health));
  const safeShield = Math.max(0, shield);
  const healthPercent = (safeHp / safeMax) * 100;
  if (safeShield <= 0) {
    return {
      expiring: false,
      healthPercent,
      overflow: false,
      shieldLeftPercent: healthPercent,
      shieldValue: 0,
      shieldWidthPercent: 0,
    };
  }
  const rawShieldPercent = (safeShield / safeMax) * 100;
  const overflow = safeHp + safeShield > safeMax;
  const shieldWidthPercent = Math.min(100, rawShieldPercent);
  const shieldLeftPercent = overflow ? 100 - shieldWidthPercent : healthPercent;
  return {
    expiring:
      remainingSeconds > 0 && remainingSeconds <= SHIELD_EXPIRY_WARNING_SECONDS,
    healthPercent,
    overflow,
    shieldLeftPercent,
    shieldValue: Math.max(1, Math.round(safeShield)),
    shieldWidthPercent,
  };
}
