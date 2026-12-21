/** All 13 resource & risk-reward mechanic identifiers. */
export type ResourceMechanicKind =
  | "alternating-attacks"
  | "blood-magic"
  | "combo-meter"
  | "glass-cannon"
  | "heat"
  | "kill-stacking"
  | "mana-scaling"
  | "missing-hp-scaling"
  | "overcharge"
  | "overheal-conversion"
  | "perfect-rhythm"
  | "shield-conversion"
  | "stored-damage";

/** Metadata catalog for all 13 resource & risk-reward mechanics. */
export const RESOURCE_MECHANIC_CATALOG: Record<
  ResourceMechanicKind,
  { hint: string; label: string }
> = {
  "alternating-attacks": {
    hint: "Melee <-> Ranged empowers next",
    label: "Alternating",
  },
  "blood-magic": { hint: "Pay HP instead of mana", label: "Blood Magic" },
  "combo-meter": { hint: "Hits ramp dmg; drops on hurt", label: "Combo Meter" },
  "glass-cannon": { hint: "Lower max HP for big dmg", label: "Glass Cannon" },
  heat: { hint: "Rapid shots risk overheat", label: "Heat Gauge" },
  "kill-stacking": { hint: "Kills boost speed & size", label: "Kill Stack" },
  "mana-scaling": { hint: "Unspent mana adds power", label: "Mana Scaling" },
  "missing-hp-scaling": {
    hint: "Lower HP = stronger strikes",
    label: "Berserker HP",
  },
  overcharge: { hint: "Charge past max at HP cost", label: "Overcharge" },
  "overheal-conversion": {
    hint: "Excess healing becomes shield",
    label: "Overheal Shield",
  },
  "perfect-rhythm": {
    hint: "On-beat casts deal bonus",
    label: "Perfect Rhythm",
  },
  "shield-conversion": {
    hint: "Spend barrier for burst dmg",
    label: "Shield Burst",
  },
  "stored-damage": {
    hint: "Absorb hits, release later",
    label: "Stored Damage",
  },
};

/** Heat gauge runtime state. */
export interface HeatState {
  heat: number;
  maxHeat: number;
  overheated: boolean;
  overheatRemainingSeconds: number;
}

/** Combo meter runtime state (resets on taking damage). */
export interface ComboMeterState {
  hits: number;
  maxHits: number;
  resetTimerSeconds: number;
}

/** Kill-stacking buff state. */
export interface KillStackState {
  maxStacks: number;
  remainingSeconds: number;
  stacks: number;
}

/** Floating-point epsilon used for exact rhythmic timing boundary comparisons. */
export const RHYTHM_TIMING_EPSILON = 1e-9;

/** Default strict minimum HP preserved after self-cost resource mechanics. */
export const MIN_HEALTH_FLOOR = 1;

/** Creates a fresh heat gauge state. */
export function createHeatState(maxHeat = 100): HeatState {
  return {
    heat: 0,
    maxHeat: Math.max(1, maxHeat),
    overheated: false,
    overheatRemainingSeconds: 0,
  };
}

/** Resets a heat gauge back to zero heat and clears any overheat lock. */
export function resetHeatState(state: HeatState): HeatState {
  return {
    ...state,
    heat: 0,
    overheated: false,
    overheatRemainingSeconds: 0,
  };
}

/** Creates a fresh combo meter state. */
export function createComboMeterState(maxHits = 25): ComboMeterState {
  return {
    hits: 0,
    maxHits: Math.max(1, maxHits),
    resetTimerSeconds: 0,
  };
}

/** Resets the combo meter back to zero hits and timer. */
export function resetComboMeter(state: ComboMeterState): ComboMeterState {
  return {
    ...state,
    hits: 0,
    resetTimerSeconds: 0,
  };
}

/** Advances combo meter decay and clears hits once the reset window expires. */
export function stepComboMeter(
  state: ComboMeterState,
  dtSeconds: number,
): ComboMeterState {
  if (state.hits <= 0 && state.resetTimerSeconds <= 0) return state;
  const dt = Math.max(0, Number.isFinite(dtSeconds) ? dtSeconds : 0);
  if (dt === 0) return state;
  const nextTimer = state.resetTimerSeconds - dt;
  if (nextTimer <= RHYTHM_TIMING_EPSILON) {
    return resetComboMeter(state);
  }
  return { ...state, resetTimerSeconds: nextTimer };
}

/** Computes the current combo damage multiplier without mutating hit count. */
export function getComboDamageMultiplier(
  state: ComboMeterState,
  perHitBonus = 0.04,
): number {
  const clampedHits = Math.min(state.maxHits, Math.max(0, state.hits));
  return 1 + clampedHits * Math.max(0, perHitBonus);
}

/** Creates a fresh kill-stack state. */
export function createKillStackState(maxStacks = 10): KillStackState {
  return {
    maxStacks: Math.max(1, maxStacks),
    remainingSeconds: 0,
    stacks: 0,
  };
}

/** Resets kill stacks back to zero. */
export function resetKillStacks(state: KillStackState): KillStackState {
  return {
    ...state,
    remainingSeconds: 0,
    stacks: 0,
  };
}

/** Advances kill-stack duration and clears stacks when the window expires. */
export function stepKillStacks(
  state: KillStackState,
  dtSeconds: number,
): KillStackState {
  if (state.stacks <= 0 && state.remainingSeconds <= 0) return state;
  const dt = Math.max(0, Number.isFinite(dtSeconds) ? dtSeconds : 0);
  if (dt === 0) return state;
  const nextRemaining = state.remainingSeconds - dt;
  if (nextRemaining <= RHYTHM_TIMING_EPSILON) {
    return resetKillStacks(state);
  }
  return { ...state, remainingSeconds: nextRemaining };
}

/** Computes current size and speed multipliers for a kill-stack state. */
export function getKillStackMultipliers(
  state: KillStackState,
  sizePerStack = 0.04,
  speedPerStack = 0.07,
): { sizeMult: number; speedMult: number } {
  const clampedStacks = Math.min(state.maxStacks, Math.max(0, state.stacks));
  return {
    sizeMult: 1 + clampedStacks * Math.max(0, sizePerStack),
    speedMult: 1 + clampedStacks * Math.max(0, speedPerStack),
  };
}

/**
 * Pays a cost from HP instead of mana while strictly preserving at least 1 HP.
 * Zero or non-positive mana costs succeed with `hpSpent: 0` when HP >= 1.
 * @param currentHealth - Actor's current HP
 * @param manaCost - Mana cost to convert into HP
 * @param hpPerMana - Conversion ratio of HP paid per point of mana
 * @returns Transaction outcome with `allowed`, `hpSpent`, and `nextHealth`
 */
export function payBloodMagicCost(
  currentHealth: number,
  manaCost: number,
  hpPerMana = 0.6,
): { allowed: boolean; hpSpent: number; nextHealth: number } {
  if (!Number.isFinite(currentHealth) || currentHealth < MIN_HEALTH_FLOOR) {
    return { allowed: false, hpSpent: 0, nextHealth: currentHealth };
  }
  if (
    !Number.isFinite(manaCost) ||
    manaCost <= 0 ||
    !Number.isFinite(hpPerMana) ||
    hpPerMana <= 0
  ) {
    return { allowed: true, hpSpent: 0, nextHealth: currentHealth };
  }
  const hpCost = Math.max(1, Math.round(manaCost * hpPerMana));
  if (currentHealth - hpCost < MIN_HEALTH_FLOOR) {
    return { allowed: false, hpSpent: 0, nextHealth: currentHealth };
  }
  return { allowed: true, hpSpent: hpCost, nextHealth: currentHealth - hpCost };
}

/**
 * Evaluates overcharge beyond 100%, trading self-damage for bonus power.
 * @param chargeRatio - Normalized charge level (`1.0` = full base charge)
 * @param maxOvercharge - Maximum allowed charge ratio cap
 * @param selfDmgPerExtra - Self-damage per unit of charge above `1.0`
 * @returns Bonus damage multiplier and raw self-damage
 */
export function evaluateOvercharge(
  chargeRatio: number,
  maxOvercharge = 1.5,
  selfDmgPerExtra = 12,
): { damageMultiplier: number; selfDamage: number } {
  if (!Number.isFinite(chargeRatio) || chargeRatio <= 1) {
    return { damageMultiplier: 1, selfDamage: 0 };
  }
  const cap = Math.max(0, maxOvercharge - 1);
  const extra = Math.min(cap, chargeRatio - 1);
  return {
    damageMultiplier: 1 + extra * 1.6,
    selfDamage: Math.max(0, Math.round(extra * Math.max(0, selfDmgPerExtra))),
  };
}

/**
 * Applies overcharge self-damage while strictly preserving the `>= 1` HP floor.
 * In reject mode, fails atomically if full self-damage would break the floor.
 * In clamp mode, caps self-damage so HP stops at `1`.
 * @param currentHealth - Actor's current HP
 * @param chargeRatio - Normalized charge ratio
 * @param maxOvercharge - Maximum overcharge cap
 * @param selfDmgPerExtra - Self-damage per extra charge unit above `1.0`
 * @param mode - `"reject"` to block lethal overcharge, `"clamp"` to stop at 1 HP
 * @returns Overcharge outcome with preserved health floor
 */
export function applyOverchargeCost(
  currentHealth: number,
  chargeRatio: number,
  maxOvercharge = 1.5,
  selfDmgPerExtra = 12,
  mode: "clamp" | "reject" = "reject",
): {
  allowed: boolean;
  damageMultiplier: number;
  hpSpent: number;
  nextHealth: number;
  selfDamage: number;
} {
  if (!Number.isFinite(currentHealth) || currentHealth < MIN_HEALTH_FLOOR) {
    return {
      allowed: false,
      damageMultiplier: 1,
      hpSpent: 0,
      nextHealth: currentHealth,
      selfDamage: 0,
    };
  }
  const over = evaluateOvercharge(chargeRatio, maxOvercharge, selfDmgPerExtra);
  if (over.selfDamage <= 0) {
    return {
      allowed: true,
      damageMultiplier: over.damageMultiplier,
      hpSpent: 0,
      nextHealth: currentHealth,
      selfDamage: 0,
    };
  }
  const maxSpendable = Math.max(0, currentHealth - MIN_HEALTH_FLOOR);
  if (mode === "reject" && over.selfDamage > maxSpendable) {
    return {
      allowed: false,
      damageMultiplier: 1,
      hpSpent: 0,
      nextHealth: currentHealth,
      selfDamage: over.selfDamage,
    };
  }
  const hpSpent = Math.min(over.selfDamage, maxSpendable);
  return {
    allowed: true,
    damageMultiplier: over.damageMultiplier,
    hpSpent,
    nextHealth: Math.max(MIN_HEALTH_FLOOR, currentHealth - hpSpent),
    selfDamage: over.selfDamage,
  };
}

/**
 * Adds heat and triggers a temporary overheat lock if gauge reaches maxHeat.
 * Rejects additions while an overheat lock is still active.
 * @param state - Current heat gauge state
 * @param amount - Heat units to add
 * @param overheatDurationSeconds - Lock duration once `maxHeat` is reached
 * @returns Whether the addition was allowed and the resulting heat state
 */
export function addHeat(
  state: HeatState,
  amount: number,
  overheatDurationSeconds = 2.0,
): { allowed: boolean; state: HeatState } {
  if (state.overheated || state.overheatRemainingSeconds > 0) {
    return { allowed: false, state };
  }
  const delta = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  if (delta === 0) {
    return { allowed: true, state };
  }
  const nextHeat = Math.min(state.maxHeat, state.heat + delta);
  if (nextHeat >= state.maxHeat) {
    return {
      allowed: true,
      state: {
        ...state,
        heat: state.maxHeat,
        overheated: true,
        overheatRemainingSeconds: Math.max(0, overheatDurationSeconds),
      },
    };
  }
  return { allowed: true, state: { ...state, heat: nextHeat } };
}

/**
 * Cools down heat or ticks overheat lock duration down to exact expiration.
 * @param state - Current heat gauge state
 * @param dtSeconds - Elapsed simulation seconds
 * @param coolRatePerSec - Cooling rate when not overheated
 * @returns Updated heat gauge state
 */
export function stepHeat(
  state: HeatState,
  dtSeconds: number,
  coolRatePerSec = 25,
): HeatState {
  const dt = Math.max(0, Number.isFinite(dtSeconds) ? dtSeconds : 0);
  if (state.overheated) {
    const rawRem = state.overheatRemainingSeconds - dt;
    const rem = rawRem <= RHYTHM_TIMING_EPSILON ? 0 : rawRem;
    return {
      ...state,
      heat: rem > 0 ? state.heat : 0,
      overheated: rem > 0,
      overheatRemainingSeconds: rem,
    };
  }
  const cool = Math.max(0, coolRatePerSec) * dt;
  const nextHeat = state.heat - cool;
  return {
    ...state,
    heat: nextHeat <= RHYTHM_TIMING_EPSILON ? 0 : nextHeat,
  };
}

/**
 * Increments combo meter on hit and returns current damage multiplier.
 * @param state - Current combo meter state
 * @param resetWindowSeconds - Seconds before combo resets without a hit
 * @param perHitBonus - Damage multiplier bonus added per combo hit
 * @returns Updated multiplier and combo state
 */
export function recordComboHit(
  state: ComboMeterState,
  resetWindowSeconds = 4.0,
  perHitBonus = 0.04,
): { damageMultiplier: number; state: ComboMeterState } {
  const nextHits = Math.min(state.maxHits, Math.max(0, state.hits) + 1);
  return {
    damageMultiplier: 1 + nextHits * Math.max(0, perHitBonus),
    state: {
      ...state,
      hits: nextHits,
      resetTimerSeconds: Math.max(0, resetWindowSeconds),
    },
  };
}

/**
 * Converts excess heal above maxHealth into temporary barrier shield.
 * @param currentHealth - Actor's current HP
 * @param maxHealth - Actor's maximum HP
 * @param healAmount - Requested heal amount
 * @param ratio - Fraction of actual heal overflow converted into barrier
 * @returns Gained barrier and clamped resulting health
 */
export function convertOverhealToBarrier(
  currentHealth: number,
  maxHealth: number,
  healAmount: number,
  ratio = 0.75,
): { barrierGained: number; nextHealth: number } {
  const safeMax = Math.max(0, Number.isFinite(maxHealth) ? maxHealth : 0);
  const safeCurrent = Math.min(
    safeMax,
    Math.max(0, Number.isFinite(currentHealth) ? currentHealth : 0),
  );
  const safeHeal = Math.max(0, Number.isFinite(healAmount) ? healAmount : 0);
  const raw = safeCurrent + safeHeal;
  const overflow = Math.max(0, raw - safeMax);
  const safeRatio = Math.max(0, Number.isFinite(ratio) ? ratio : 0);
  return {
    barrierGained: Math.round(overflow * safeRatio),
    nextHealth: Math.min(safeMax, raw),
  };
}

/**
 * Converts actual heal overflow into barrier while respecting an optional barrier cap.
 * @param params - Current health/barrier snapshot and heal amount
 * @returns Detailed heal, overflow, and capped barrier outcome
 */
export function applyOverhealConversion(params: {
  currentBarrier: number;
  currentHealth: number;
  healAmount: number;
  maxBarrier?: number;
  maxHealth: number;
  ratio?: number;
}): {
  actualHealed: number;
  barrierGained: number;
  nextBarrier: number;
  nextHealth: number;
  overflow: number;
} {
  const ratio = params.ratio ?? 0.75;
  const safeMax = Math.max(
    0,
    Number.isFinite(params.maxHealth) ? params.maxHealth : 0,
  );
  const safeCurrent = Math.min(
    safeMax,
    Math.max(
      0,
      Number.isFinite(params.currentHealth) ? params.currentHealth : 0,
    ),
  );
  const safeHeal = Math.max(
    0,
    Number.isFinite(params.healAmount) ? params.healAmount : 0,
  );
  const safeBarrier = Math.max(
    0,
    Number.isFinite(params.currentBarrier) ? params.currentBarrier : 0,
  );
  const raw = safeCurrent + safeHeal;
  const nextHealth = Math.min(safeMax, raw);
  const actualHealed = nextHealth - safeCurrent;
  const overflow = Math.max(0, raw - safeMax);
  const converted = Math.round(overflow * Math.max(0, ratio));
  const rawNextBarrier = safeBarrier + converted;
  const nextBarrier =
    params.maxBarrier !== undefined && Number.isFinite(params.maxBarrier)
      ? Math.min(Math.max(0, params.maxBarrier), rawNextBarrier)
      : rawNextBarrier;
  return {
    actualHealed,
    barrierGained: nextBarrier - safeBarrier,
    nextBarrier,
    nextHealth,
    overflow,
  };
}

/**
 * Consumes current barrier shield to add flat bonus damage.
 * @param barrierAmount - Available barrier shield
 * @param damagePerShield - Flat bonus damage granted per barrier point spent
 * @returns Bonus damage and remaining barrier (`0`)
 */
export function convertShieldToDamage(
  barrierAmount: number,
  damagePerShield = 0.85,
): { bonusDamage: number; nextBarrier: number } {
  const safeBarrier = Math.max(
    0,
    Number.isFinite(barrierAmount) ? barrierAmount : 0,
  );
  const safeRatio = Math.max(
    0,
    Number.isFinite(damagePerShield) ? damagePerShield : 0,
  );
  return {
    bonusDamage: Math.round(safeBarrier * safeRatio),
    nextBarrier: 0,
  };
}

/**
 * Consumes part or all of the current barrier shield up to optional ratio/cap limits.
 * @param barrierAmount - Available barrier shield
 * @param damagePerShield - Bonus damage per barrier point spent
 * @param maxConsumeRatio - Maximum fraction of current barrier to consume (`0..1`)
 * @param maxBarrierSpent - Optional hard cap on barrier consumed
 * @returns Barrier spent, flat bonus damage, and remaining barrier
 */
export function consumeBarrierForBurst(
  barrierAmount: number,
  damagePerShield = 0.85,
  maxConsumeRatio = 1,
  maxBarrierSpent?: number,
): { barrierSpent: number; bonusDamage: number; nextBarrier: number } {
  const safeBarrier = Math.max(
    0,
    Number.isFinite(barrierAmount) ? barrierAmount : 0,
  );
  const clampedRatio = Math.min(1, Math.max(0, maxConsumeRatio));
  const rawSpend = safeBarrier * clampedRatio;
  const cappedSpend =
    maxBarrierSpent !== undefined && Number.isFinite(maxBarrierSpent)
      ? Math.min(rawSpend, Math.max(0, maxBarrierSpent))
      : rawSpend;
  const barrierSpent = Math.min(safeBarrier, Math.round(cappedSpend));
  const safeRatio = Math.max(
    0,
    Number.isFinite(damagePerShield) ? damagePerShield : 0,
  );
  return {
    barrierSpent,
    bonusDamage: Math.round(barrierSpent * safeRatio),
    nextBarrier: Math.max(0, safeBarrier - barrierSpent),
  };
}

/** Computes damage multiplier based on missing HP fraction. */
export function evaluateMissingHpScaling(
  currentHealth: number,
  maxHealth: number,
  maxBonusRatio = 0.9,
): number {
  if (!Number.isFinite(maxHealth) || maxHealth <= 0) return 1;
  const safeHealth = Number.isFinite(currentHealth) ? currentHealth : 0;
  const missing = Math.min(1, Math.max(0, 1 - safeHealth / maxHealth));
  return 1 + missing * Math.max(0, maxBonusRatio);
}

/** Computes damage multiplier based on unspent mana fraction. */
export function evaluateManaScaling(
  currentMana: number,
  maxMana: number,
  maxBonusRatio = 0.55,
): number {
  if (!Number.isFinite(maxMana) || maxMana <= 0) return 1;
  const safeMana = Number.isFinite(currentMana) ? currentMana : 0;
  const filled = Math.min(1, Math.max(0, safeMana / maxMana));
  return 1 + filled * Math.max(0, maxBonusRatio);
}

/** Applies Glass Cannon tradeoff (lower max HP, higher damage). */
export function applyGlassCannon(
  maxHealth: number,
  attackDamage: number,
  hpMultiplier = 0.65,
  damageMultiplier = 1.45,
): { attackDamage: number; maxHealth: number } {
  const safeHpMult = Math.max(0.05, hpMultiplier);
  const safeDmgMult = Math.max(0, damageMultiplier);
  return {
    attackDamage: Math.round(Math.max(0, attackDamage) * safeDmgMult),
    maxHealth: Math.max(10, Math.round(Math.max(1, maxHealth) * safeHpMult)),
  };
}

/** Adds one kill stack and computes speed & size multipliers. */
export function addKillStack(
  state: KillStackState,
  durationSeconds = 6.0,
  sizePerStack = 0.04,
  speedPerStack = 0.07,
): { sizeMult: number; speedMult: number; state: KillStackState } {
  const stacks = Math.min(state.maxStacks, Math.max(0, state.stacks) + 1);
  const nextState: KillStackState = {
    ...state,
    remainingSeconds: Math.max(0, durationSeconds),
    stacks,
  };
  return {
    ...getKillStackMultipliers(nextState, sizePerStack, speedPerStack),
    state: nextState,
  };
}

/** Checks alternating melee <-> ranged attack bonus. */
export function evaluateAlternatingBonus(
  lastKind: "melee" | "ranged" | null,
  currentKind: "melee" | "ranged",
  bonusMultiplier = 1.3,
): number {
  if (!lastKind || lastKind === currentKind) return 1;
  return Math.max(1, bonusMultiplier);
}

/**
 * Checks whether an attack landed within the target rhythmic cadence window.
 * Uses `RHYTHM_TIMING_EPSILON` so decimal boundary tests (e.g. `1.1 - 1.0`)
 * are not rejected by IEEE-754 rounding drift.
 * @param secondsSinceLastAttack - Elapsed seconds since previous attack
 * @param targetIntervalSeconds - Desired beat interval in seconds
 * @param toleranceSeconds - Symmetric allowed deviation around target interval
 * @param bonusMultiplier - Damage multiplier applied when on beat
 * @returns Multiplier and boolean beat match flag
 */
export function evaluatePerfectRhythm(
  secondsSinceLastAttack: number,
  targetIntervalSeconds: number,
  toleranceSeconds = 0.1,
  bonusMultiplier = 1.35,
): { damageMultiplier: number; isOnBeat: boolean } {
  if (
    !Number.isFinite(secondsSinceLastAttack) ||
    secondsSinceLastAttack < 0 ||
    !Number.isFinite(targetIntervalSeconds) ||
    targetIntervalSeconds <= 0
  ) {
    return { damageMultiplier: 1, isOnBeat: false };
  }
  const tolerance = Math.max(0, toleranceSeconds);
  const isOnBeat =
    Math.abs(secondsSinceLastAttack - targetIntervalSeconds) <=
    tolerance + RHYTHM_TIMING_EPSILON;
  return {
    damageMultiplier: isOnBeat ? Math.max(1, bonusMultiplier) : 1,
    isOnBeat,
  };
}

/** Stores incoming damage into a capped release pool. */
export function storeDamage(
  currentStored: number,
  incomingDamage: number,
  ratio = 0.4,
  maxStored = 150,
): number {
  const safeStored = Math.max(
    0,
    Number.isFinite(currentStored) ? currentStored : 0,
  );
  const safeIncoming = Math.max(
    0,
    Number.isFinite(incomingDamage) ? incomingDamage : 0,
  );
  const safeRatio = Math.max(0, Number.isFinite(ratio) ? ratio : 0);
  const safeCap = Math.max(0, Number.isFinite(maxStored) ? maxStored : 0);
  return Math.min(safeCap, safeStored + Math.round(safeIncoming * safeRatio));
}

/** Releases the full stored-damage pool as flat bonus damage and resets it to zero. */
export function releaseStoredDamage(
  currentStored: number,
  bonusMultiplier = 1,
): { bonusDamage: number; nextStored: number } {
  const safeStored = Math.max(
    0,
    Number.isFinite(currentStored) ? currentStored : 0,
  );
  const safeMult = Math.max(
    0,
    Number.isFinite(bonusMultiplier) ? bonusMultiplier : 1,
  );
  return {
    bonusDamage: Math.round(safeStored * safeMult),
    nextStored: 0,
  };
}

/** Decays stored damage over time down to zero. */
export function decayStoredDamage(
  currentStored: number,
  dtSeconds: number,
  decayPerSecond = 8,
): number {
  const safeStored = Math.max(
    0,
    Number.isFinite(currentStored) ? currentStored : 0,
  );
  const dt = Math.max(0, Number.isFinite(dtSeconds) ? dtSeconds : 0);
  if (safeStored <= 0 || dt === 0) return safeStored;
  const next = safeStored - Math.max(0, decayPerSecond) * dt;
  return next <= RHYTHM_TIMING_EPSILON ? 0 : next;
}

/** Resets stored damage pool back to zero. */
export function resetStoredDamage(): number {
  return 0;
}
