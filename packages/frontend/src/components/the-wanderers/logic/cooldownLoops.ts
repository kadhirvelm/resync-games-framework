/** Combat event that can refund cooldowns or restore ability charges. */
export type CooldownRefundEvent =
  | "on-crit"
  | "on-detonate"
  | "on-dodge"
  | "on-hit"
  | "on-kill"
  | "on-perfect-dodge";

/** Which cooldown/charge bucket a refund rule accelerates. */
export type CooldownRefundTarget =
  "all-abilities" | "dodge" | "nova" | "ranged";

/**
 * Event-driven cooldown & charge-refund loop (inspired by Shape of Dreams
 * Essence of Flow and Sephiria Academy Fountain Pen / Rock Elephant).
 */
export interface CooldownRefundRule {
  description: string;
  id: string;
  /** Minimum seconds between procs of this rule (`0` = every event). */
  internalCooldownSeconds: number;
  name: string;
  onEvent: CooldownRefundEvent;
  /** Charges restored immediately on multi-charge abilities (default `0`). */
  refundCharges?: number;
  /** Fraction of remaining cooldown shaved off (`0.35` = -35% remaining CD). */
  refundPercent?: number;
  /** Flat seconds shaved off remaining cooldown. */
  refundSeconds?: number;
  target: CooldownRefundTarget;
}

/** Multi-charge runtime state for a slotted ability. */
export interface AbilityChargeState {
  charges: number;
  maxCharges: number;
  rechargeRemainingSeconds: number;
  rechargeSeconds: number;
}

/** Starter catalog of cooldown & charge-refund loop rules. */
export const COOLDOWN_LOOP_CATALOG = {
  "crit-surge": {
    description: "Critical hits refund 0.75s off all active ability cooldowns.",
    id: "crit-surge",
    internalCooldownSeconds: 0.25,
    name: "Crit Surge",
    onEvent: "on-crit",
    refundSeconds: 0.75,
    target: "all-abilities",
  },
  "essence-of-flow": {
    description: "Landing hits shaves 0.35s off all active ability cooldowns.",
    id: "essence-of-flow",
    internalCooldownSeconds: 0.2,
    name: "Essence of Flow",
    onEvent: "on-hit",
    refundSeconds: 0.35,
    target: "all-abilities",
  },
  "kinetic-recall": {
    description: "Dodging immediately resets your ranged attack cooldown.",
    id: "kinetic-recall",
    internalCooldownSeconds: 0.4,
    name: "Kinetic Recall",
    onEvent: "on-dodge",
    refundPercent: 1,
    target: "ranged",
  },
  "reaper-reset": {
    description: "Defeating an enemy refunds 1.2s off Ink Nova & abilities.",
    id: "reaper-reset",
    internalCooldownSeconds: 0,
    name: "Reaper Reset",
    onEvent: "on-kill",
    refundSeconds: 1.2,
    target: "all-abilities",
  },
  "shadow-fountain-pen": {
    description:
      "Perfect-dodging an attack refunds 40% of all ability cooldowns & restores +1 charge.",
    id: "shadow-fountain-pen",
    internalCooldownSeconds: 0.5,
    name: "Shadow Fountain Pen",
    onEvent: "on-perfect-dodge",
    refundCharges: 1,
    refundPercent: 0.4,
    target: "all-abilities",
  },
} satisfies Record<string, CooldownRefundRule>;

/** Canonical cooldown-loop catalog keys. */
export type CooldownLoopId = keyof typeof COOLDOWN_LOOP_CATALOG;

/**
 * Applies a flat-second and/or percentage refund to a remaining cooldown.
 * @param remaining - Current cooldown in seconds
 * @param refundSeconds - Flat seconds to subtract
 * @param refundPercent - Fraction of remaining cooldown to remove (`0..1`)
 * @returns Clamped remaining cooldown `>= 0`
 */
export function applyCooldownRefund(
  remaining: number,
  refundSeconds = 0,
  refundPercent = 0,
): number {
  if (remaining <= 0) return 0;
  const afterPercent =
    remaining * (1 - Math.min(1, Math.max(0, refundPercent)));
  return Math.max(0, afterPercent - Math.max(0, refundSeconds));
}

/**
 * Advances a multi-charge ability state by `dtSeconds`, recharging charges one
 * by one up to `maxCharges`.
 * @param state - Current charge state
 * @param dtSeconds - Elapsed time in seconds
 * @returns Updated charge state
 */
export function stepAbilityCharges(
  state: AbilityChargeState,
  dtSeconds: number,
): AbilityChargeState {
  if (dtSeconds <= 0 || state.charges >= state.maxCharges) {
    return state.charges >= state.maxCharges &&
      state.rechargeRemainingSeconds > 0
      ? { ...state, rechargeRemainingSeconds: 0 }
      : state;
  }

  let charges = state.charges;
  let remaining = state.rechargeRemainingSeconds - dtSeconds;
  while (remaining <= 0 && charges < state.maxCharges) {
    charges += 1;
    remaining =
      charges < state.maxCharges ? remaining + state.rechargeSeconds : 0;
  }
  return {
    ...state,
    charges,
    rechargeRemainingSeconds: Math.max(0, remaining),
  };
}

/**
 * Consumes 1 charge from a multi-charge ability state and starts the recharge
 * clock if it was previously full.
 * @param state - Current charge state
 * @returns Updated charge state (or unchanged if empty)
 */
export function consumeAbilityCharge(
  state: AbilityChargeState,
): AbilityChargeState {
  if (state.charges <= 0) return state;
  const nextCharges = state.charges - 1;
  return {
    ...state,
    charges: nextCharges,
    rechargeRemainingSeconds:
      state.rechargeRemainingSeconds > 0
        ? state.rechargeRemainingSeconds
        : state.rechargeSeconds,
  };
}

/**
 * Refunds charges and/or recharge time on a multi-charge ability state.
 * @param state - Current charge state
 * @param refundSeconds - Flat seconds to shave off current recharge
 * @param refundPercent - Fraction of current recharge to shave off
 * @param refundCharges - Whole charges to restore immediately
 * @returns Updated charge state
 */
export function refundAbilityCharges(
  state: AbilityChargeState,
  refundSeconds = 0,
  refundPercent = 0,
  refundCharges = 0,
): AbilityChargeState {
  const safeCharges = Math.max(0, Math.floor(refundCharges));
  const safeSeconds = Math.max(0, refundSeconds);
  const safePercent = Math.min(1, Math.max(0, refundPercent));
  let charges = Math.min(state.maxCharges, state.charges + safeCharges);
  let remaining =
    charges >= state.maxCharges
      ? 0
      : applyCooldownRefund(
          state.rechargeRemainingSeconds,
          safeSeconds,
          safePercent,
        );
  if (
    charges < state.maxCharges &&
    remaining <= 0 &&
    safeSeconds + safePercent > 0
  ) {
    charges = Math.min(state.maxCharges, charges + 1);
    remaining = charges < state.maxCharges ? state.rechargeSeconds : 0;
  }
  return {
    ...state,
    charges,
    rechargeRemainingSeconds: remaining,
  };
}

/** Default maximum number of processed refund event IDs retained for dedup. */
export const DEFAULT_MAX_TRACKED_REFUND_EVENTS = 256;

const COOLDOWN_EPSILON = 1e-9;

/** Bounded, deterministic ledger preventing replay/duplicate event double-refunds. */
export interface CooldownRefundLedger {
  maxTrackedEvents: number;
  /** Oldest-to-newest processed event IDs for deterministic bounded eviction. */
  processedEventIds: string[];
  /** Remaining internal cooldowns keyed by cooldown-refund rule ID. */
  ruleCooldowns: Record<string, number>;
}

/** Cooldown bucket snapshot passed into `applyCooldownRefundsSafely`. */
export interface CooldownBuckets {
  abilityCooldowns: Record<string, number>;
  dodgeCooldownSeconds?: number;
  novaCooldownSeconds: number;
  rangedCooldownSeconds: number;
}

/** Input payload for replay-safe cooldown & charge refund evaluation. */
export interface ReplaySafeRefundInput {
  abilityCharges: Record<string, AbilityChargeState>;
  cooldowns: CooldownBuckets;
  event: CooldownRefundEvent;
  /** Unique deterministic identifier for this event occurrence (e.g. `ev-12-4`). */
  eventId: string;
  ledger: CooldownRefundLedger;
  rules: readonly CooldownRefundRule[];
}

/** Outcome returned by `applyCooldownRefundsSafely`. */
export interface ReplaySafeRefundResult {
  abilityCharges: Record<string, AbilityChargeState>;
  applied: boolean;
  appliedRuleIds: string[];
  cooldowns: CooldownBuckets;
  deduplicated: boolean;
  ledger: CooldownRefundLedger;
  refundSummary: {
    totalChargesRestored: number;
    totalSecondsRefunded: number;
  };
  skippedRuleIds: string[];
}

/**
 * Creates an empty bounded replay-safe cooldown refund ledger.
 * @param maxTrackedEvents - Maximum event IDs retained before FIFO eviction
 * @returns Initialized `CooldownRefundLedger`
 */
export function createCooldownRefundLedger(
  maxTrackedEvents = DEFAULT_MAX_TRACKED_REFUND_EVENTS,
): CooldownRefundLedger {
  return {
    maxTrackedEvents: Math.max(1, Math.floor(maxTrackedEvents)),
    processedEventIds: [],
    ruleCooldowns: {},
  };
}

/**
 * Checks whether a deterministic `eventId` has already been processed in the ledger.
 * @param ledger - Refund deduplication ledger
 * @param eventId - Event identifier to check
 * @returns `true` if the event ID is already recorded
 */
export function hasProcessedRefundEvent(
  ledger: CooldownRefundLedger,
  eventId: string,
): boolean {
  return ledger.processedEventIds.includes(eventId);
}

/**
 * Advances all internal rule cooldown timers inside a `CooldownRefundLedger`.
 * @param ledger - Current refund ledger
 * @param dtSeconds - Elapsed simulation seconds
 * @returns Updated ledger with expired internal cooldowns pruned
 */
export function stepCooldownRefundLedger(
  ledger: CooldownRefundLedger,
  dtSeconds: number,
): CooldownRefundLedger {
  const dt = Math.max(0, Number.isFinite(dtSeconds) ? dtSeconds : 0);
  if (dt === 0) return ledger;
  const nextRuleCooldowns: Record<string, number> = {};
  let changed = false;
  for (const [ruleId, remaining] of Object.entries(ledger.ruleCooldowns)) {
    const next = remaining - dt;
    if (next > COOLDOWN_EPSILON) {
      nextRuleCooldowns[ruleId] = next;
    }
    if (next !== remaining) {
      changed = true;
    }
  }
  if (!changed) return ledger;
  return {
    ...ledger,
    ruleCooldowns: nextRuleCooldowns,
  };
}

function recordProcessedEventId(
  ledger: CooldownRefundLedger,
  eventId: string,
): string[] {
  const next = [...ledger.processedEventIds, eventId];
  if (next.length > ledger.maxTrackedEvents) {
    return next.slice(next.length - ledger.maxTrackedEvents);
  }
  return next;
}

/**
 * Applies matching cooldown and charge refunds deterministically at most once
 * per unique `eventId`. Replayed, duplicate, or blank event IDs perform zero
 * mutations to cooldowns or charges.
 * @param input - Event payload, active rules, cooldown/charge snapshots, and ledger
 * @returns Updated cooldowns, charges, ledger, and audit summary
 */
export function applyCooldownRefundsSafely(
  input: ReplaySafeRefundInput,
): ReplaySafeRefundResult {
  const normalizedEventId = input.eventId.trim();
  if (normalizedEventId.length === 0) {
    return {
      abilityCharges: input.abilityCharges,
      applied: false,
      appliedRuleIds: [],
      cooldowns: input.cooldowns,
      deduplicated: false,
      ledger: input.ledger,
      refundSummary: { totalChargesRestored: 0, totalSecondsRefunded: 0 },
      skippedRuleIds: [],
    };
  }

  if (hasProcessedRefundEvent(input.ledger, normalizedEventId)) {
    return {
      abilityCharges: input.abilityCharges,
      applied: false,
      appliedRuleIds: [],
      cooldowns: input.cooldowns,
      deduplicated: true,
      ledger: input.ledger,
      refundSummary: { totalChargesRestored: 0, totalSecondsRefunded: 0 },
      skippedRuleIds: [],
    };
  }

  const appliedRuleIds: string[] = [];
  const skippedRuleIds: string[] = [];
  const matchingRules = input.rules.filter((r) => r.onEvent === input.event);
  const nextRuleCooldowns: Record<string, number> = {
    ...input.ledger.ruleCooldowns,
  };
  let novaCooldownSeconds = input.cooldowns.novaCooldownSeconds;
  let rangedCooldownSeconds = input.cooldowns.rangedCooldownSeconds;
  let dodgeCooldownSeconds = input.cooldowns.dodgeCooldownSeconds;
  const abilityCooldowns: Record<string, number> = {
    ...input.cooldowns.abilityCooldowns,
  };
  const abilityCharges: Record<string, AbilityChargeState> = {
    ...input.abilityCharges,
  };

  let totalChargesRestored = 0;
  let totalSecondsRefunded = 0;

  for (const rule of matchingRules) {
    const icdRemaining = nextRuleCooldowns[rule.id] ?? 0;
    if (icdRemaining > COOLDOWN_EPSILON) {
      skippedRuleIds.push(rule.id);
      continue;
    }

    appliedRuleIds.push(rule.id);
    if (rule.internalCooldownSeconds > 0) {
      nextRuleCooldowns[rule.id] = rule.internalCooldownSeconds;
    }

    const sec = rule.refundSeconds ?? 0;
    const pct = rule.refundPercent ?? 0;
    const chg = rule.refundCharges ?? 0;

    if (rule.target === "nova" || rule.target === "all-abilities") {
      const nextNova = applyCooldownRefund(novaCooldownSeconds, sec, pct);
      totalSecondsRefunded += novaCooldownSeconds - nextNova;
      novaCooldownSeconds = nextNova;
    }

    if (rule.target === "ranged" || rule.target === "all-abilities") {
      const nextRanged = applyCooldownRefund(rangedCooldownSeconds, sec, pct);
      totalSecondsRefunded += rangedCooldownSeconds - nextRanged;
      rangedCooldownSeconds = nextRanged;
    }

    if (rule.target === "dodge" && dodgeCooldownSeconds !== undefined) {
      const nextDodge = applyCooldownRefund(dodgeCooldownSeconds, sec, pct);
      totalSecondsRefunded += dodgeCooldownSeconds - nextDodge;
      dodgeCooldownSeconds = nextDodge;
    }

    if (rule.target === "all-abilities") {
      for (const [abilityId, cd] of Object.entries(abilityCooldowns)) {
        const nextCd = applyCooldownRefund(cd, sec, pct);
        totalSecondsRefunded += cd - nextCd;
        abilityCooldowns[abilityId] = nextCd;
      }
      for (const [abilityId, chargeState] of Object.entries(abilityCharges)) {
        const updated = refundAbilityCharges(chargeState, sec, pct, chg);
        totalChargesRestored += Math.max(
          0,
          updated.charges - chargeState.charges,
        );
        abilityCharges[abilityId] = updated;
      }
    }
  }

  const nextLedger: CooldownRefundLedger = {
    ...input.ledger,
    processedEventIds: recordProcessedEventId(input.ledger, normalizedEventId),
    ruleCooldowns: nextRuleCooldowns,
  };

  if (appliedRuleIds.length === 0) {
    return {
      abilityCharges: input.abilityCharges,
      applied: false,
      appliedRuleIds,
      cooldowns: input.cooldowns,
      deduplicated: false,
      ledger: nextLedger,
      refundSummary: { totalChargesRestored: 0, totalSecondsRefunded: 0 },
      skippedRuleIds,
    };
  }

  const nextCooldowns: CooldownBuckets =
    dodgeCooldownSeconds !== undefined
      ? {
          abilityCooldowns,
          dodgeCooldownSeconds,
          novaCooldownSeconds,
          rangedCooldownSeconds,
        }
      : {
          abilityCooldowns,
          novaCooldownSeconds,
          rangedCooldownSeconds,
        };

  return {
    abilityCharges,
    applied: true,
    appliedRuleIds,
    cooldowns: nextCooldowns,
    deduplicated: false,
    ledger: nextLedger,
    refundSummary: { totalChargesRestored, totalSecondsRefunded },
    skippedRuleIds,
  };
}
