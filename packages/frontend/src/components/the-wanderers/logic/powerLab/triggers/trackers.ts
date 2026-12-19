import {
  MAX_COUNTER_KEYS,
  type TriggerEventKind,
} from "../../conditionalTriggers";
import type {
  HitCountScope,
  IntervalRuleConfig,
  MultiHitCountMode,
  ThresholdCrossingConfig,
  ThresholdCrossingState,
  ThresholdStepResult,
  TriggerCounterState,
  TriggerTimerState,
} from "./types";

/** Default vital threshold crossing configuration. */
export const DEFAULT_THRESHOLD_CONFIG: ThresholdCrossingConfig = {
  emitOnInitialSample: false,
  fullHpRatio: 1,
  lowHpRatio: 0.3,
  manaEmptyRatio: 0,
  manaFullRatio: 1,
};

/** Default interval timer configuration. */
export const DEFAULT_INTERVAL_RULE_CONFIG: IntervalRuleConfig = {
  intervalSeconds: 2,
  noDamageRepeat: false,
  noDamageSeconds: 5,
  standStillRepeat: false,
  standStillSeconds: 1.5,
};

const RATIO_EPSILON = 0.0001;

/**
 * Creates an uninitialized threshold crossing tracker state.
 * @returns Initial `ThresholdCrossingState`
 */
export function createThresholdCrossingTracker(): ThresholdCrossingState {
  return {
    hasShield: false,
    initialized: false,
    isFullHp: false,
    isLowHp: false,
    isManaEmpty: false,
    isManaFull: false,
  };
}

/**
 * Advances vital threshold crossing detection and emits events ONLY on
 * threshold crossings (never every frame while remaining above or below).
 * @param state - Previous crossing latch state
 * @param sample - Current vital ratios and optional shield/overheal snapshot
 * @param config - Threshold boundaries
 * @returns Newly emitted threshold events and updated latch state
 */
export function stepThresholdCrossings(
  state: ThresholdCrossingState,
  sample: {
    hpRatio: number;
    manaRatio: number;
    overhealAmount?: number;
    shieldAmount?: number;
  },
  config: ThresholdCrossingConfig = DEFAULT_THRESHOLD_CONFIG,
): ThresholdStepResult {
  const safeHp = Number.isFinite(sample.hpRatio)
    ? Math.min(1, Math.max(0, sample.hpRatio))
    : state.initialized
      ? state.isLowHp
        ? 0
        : 1
      : 1;
  const safeMp = Number.isFinite(sample.manaRatio)
    ? Math.min(1, Math.max(0, sample.manaRatio))
    : 1;
  const nextHasShield =
    sample.shieldAmount !== undefined && Number.isFinite(sample.shieldAmount)
      ? sample.shieldAmount > 0
      : state.hasShield;

  const nextState: ThresholdCrossingState = {
    hasShield: nextHasShield,
    initialized: true,
    isFullHp: safeHp >= config.fullHpRatio - RATIO_EPSILON,
    isLowHp: safeHp <= config.lowHpRatio + RATIO_EPSILON,
    isManaEmpty: safeMp <= config.manaEmptyRatio + RATIO_EPSILON,
    isManaFull: safeMp >= config.manaFullRatio - RATIO_EPSILON,
  };

  const emittedEvents: TriggerEventKind[] = [];

  if (!state.initialized && !config.emitOnInitialSample) {
    if (sample.overhealAmount !== undefined && sample.overhealAmount > 0) {
      emittedEvents.push("on-overheal");
    }
    return { emittedEvents, state: nextState };
  }

  if (!state.isLowHp && nextState.isLowHp) {
    emittedEvents.push("on-low-hp");
  }
  if (!state.isFullHp && nextState.isFullHp) {
    emittedEvents.push("on-full-hp");
  }
  if (!state.isManaEmpty && nextState.isManaEmpty) {
    emittedEvents.push("on-mana-empty");
  }
  if (!state.isManaFull && nextState.isManaFull) {
    emittedEvents.push("on-mana-full");
  }
  if (state.hasShield && !nextState.hasShield) {
    emittedEvents.push("on-shield-broken");
  }
  if (sample.overhealAmount !== undefined && sample.overhealAmount > 0) {
    emittedEvents.push("on-overheal");
  }

  return { emittedEvents, state: nextState };
}

/**
 * Creates a bounded hit counter tracker supporting `global`, `per-cast`, and `per-target` scopes.
 * @param maxKeys - Maximum distinct cast/target IDs retained
 * @returns Empty `TriggerCounterState`
 */
export function createTriggerCounterState(
  maxKeys: number = MAX_COUNTER_KEYS,
): TriggerCounterState {
  return {
    countedCastIds: [],
    globalCastHits: 0,
    globalTargetHits: 0,
    maxKeys: Math.max(1, Math.floor(maxKeys)),
    perCastHits: {},
    perTargetHits: {},
  };
}

function pruneRecordIfNeeded(
  record: Record<string, number>,
  maxKeys: number,
): Record<string, number> {
  const keys = Object.keys(record);
  if (keys.length <= maxKeys) return record;
  const trimmed: Record<string, number> = {};
  for (const key of keys.slice(keys.length - maxKeys)) {
    const value = record[key];
    if (value !== undefined) trimmed[key] = value;
  }
  return trimmed;
}

/**
 * Records a hit in the counter tracker and returns the updated counter state
 * plus the effective hit count for the chosen `multiHitCountMode`.
 * @param state - Previous counter state
 * @param hit - Cast and target identifiers
 * @param multiHitCountMode - Whether multi-hit casts count once per cast or once per target
 * @returns Updated counter state and resolved count
 */
export function recordTriggerHit(
  state: TriggerCounterState,
  hit: { castId: string; targetId: string },
  multiHitCountMode: MultiHitCountMode = "per-cast",
): {
  isFirstHitOnCast: boolean;
  resolvedGlobalCount: number;
  state: TriggerCounterState;
} {
  const nextPerTarget: Record<string, number> = {
    ...state.perTargetHits,
    [hit.targetId]: (state.perTargetHits[hit.targetId] ?? 0) + 1,
  };
  const nextPerCast: Record<string, number> = {
    ...state.perCastHits,
    [hit.castId]: (state.perCastHits[hit.castId] ?? 0) + 1,
  };

  const alreadyCountedCast = state.countedCastIds.includes(hit.castId);
  const nextCountedCastIds = alreadyCountedCast
    ? state.countedCastIds
    : [...state.countedCastIds, hit.castId].slice(-state.maxKeys);

  const nextGlobalCastHits = alreadyCountedCast
    ? state.globalCastHits
    : state.globalCastHits + 1;
  const nextGlobalTargetHits = state.globalTargetHits + 1;

  const nextState: TriggerCounterState = {
    countedCastIds: nextCountedCastIds,
    globalCastHits: nextGlobalCastHits,
    globalTargetHits: nextGlobalTargetHits,
    maxKeys: state.maxKeys,
    perCastHits: pruneRecordIfNeeded(nextPerCast, state.maxKeys),
    perTargetHits: pruneRecordIfNeeded(nextPerTarget, state.maxKeys),
  };

  return {
    isFirstHitOnCast: !alreadyCountedCast,
    resolvedGlobalCount:
      multiHitCountMode === "per-cast"
        ? nextGlobalCastHits
        : nextGlobalTargetHits,
    state: nextState,
  };
}

/**
 * Reads the deterministic hit count for a given `HitCountScope` and `multiHitCountMode`.
 * @param state - Active counter state
 * @param scope - Scope to read (`global`, `per-cast`, `per-target`)
 * @param ids - Optional cast/target IDs for scoped lookups
 * @param multiHitCountMode - Counting rule used when `scope === "global"`
 * @returns Non-negative integer hit count
 */
export function resolveHitCountForScope(
  state: TriggerCounterState,
  scope: HitCountScope,
  ids: { castId?: string; targetId?: string },
  multiHitCountMode: MultiHitCountMode = "per-cast",
): number {
  if (scope === "per-cast") {
    return ids.castId ? (state.perCastHits[ids.castId] ?? 0) : 0;
  }
  if (scope === "per-target") {
    return ids.targetId ? (state.perTargetHits[ids.targetId] ?? 0) : 0;
  }
  return multiHitCountMode === "per-cast"
    ? state.globalCastHits
    : state.globalTargetHits;
}

/**
 * Creates a fresh timer accumulator state for interval, no-damage, and stand-still rules.
 * @returns Initial `TriggerTimerState`
 */
export function createTriggerTimerState(): TriggerTimerState {
  return {
    intervalElapsedSeconds: 0,
    noDamageElapsedSeconds: 0,
    noDamageFired: false,
    standStillElapsedSeconds: 0,
    standStillFired: false,
  };
}

/**
 * Advances time- and movement-based trigger timers with deterministic reset rules:
 * - `on-interval`: advances and subtracts `intervalSeconds` on fire (at most once per tick).
 * - `on-no-damage-taken`: resets immediately to `0` when `tookDamage` is true.
 * - `on-stand-still`: resets immediately to `0` when `isMoving` is true.
 * @param state - Current timer state
 * @param dtSeconds - Elapsed simulation step in seconds
 * @param flags - Per-tick movement/damage flags
 * @param config - Interval thresholds and repeat rules
 * @returns Emitted timer events and updated timer state
 */
export function stepTriggerTimers(
  state: TriggerTimerState,
  dtSeconds: number,
  flags: { isMoving: boolean; tookDamage: boolean },
  config: IntervalRuleConfig = DEFAULT_INTERVAL_RULE_CONFIG,
): { emittedEvents: TriggerEventKind[]; state: TriggerTimerState } {
  const dt = Number.isFinite(dtSeconds) ? Math.max(0, dtSeconds) : 0;
  const emittedEvents: TriggerEventKind[] = [];

  // 1. on-interval (fixed periodic rhythm, max 1 fire per step)
  let intervalElapsed = state.intervalElapsedSeconds + dt;
  if (config.intervalSeconds > 0 && intervalElapsed >= config.intervalSeconds) {
    emittedEvents.push("on-interval");
    intervalElapsed = Math.max(
      0,
      Math.min(
        intervalElapsed - config.intervalSeconds,
        config.intervalSeconds,
      ),
    );
  }

  // 2. on-no-damage-taken (resets to 0 on any damage taken)
  let noDamageElapsed = flags.tookDamage
    ? 0
    : state.noDamageElapsedSeconds + dt;
  let noDamageFired = flags.tookDamage ? false : state.noDamageFired;
  if (
    !flags.tookDamage &&
    config.noDamageSeconds > 0 &&
    noDamageElapsed >= config.noDamageSeconds &&
    (!noDamageFired || config.noDamageRepeat)
  ) {
    emittedEvents.push("on-no-damage-taken");
    if (config.noDamageRepeat) {
      noDamageElapsed = Math.max(0, noDamageElapsed - config.noDamageSeconds);
    } else {
      noDamageFired = true;
    }
  }

  // 3. on-stand-still (resets to 0 on any movement)
  let standStillElapsed = flags.isMoving
    ? 0
    : state.standStillElapsedSeconds + dt;
  let standStillFired = flags.isMoving ? false : state.standStillFired;
  if (
    !flags.isMoving &&
    config.standStillSeconds > 0 &&
    standStillElapsed >= config.standStillSeconds &&
    (!standStillFired || config.standStillRepeat)
  ) {
    emittedEvents.push("on-stand-still");
    if (config.standStillRepeat) {
      standStillElapsed = Math.max(
        0,
        standStillElapsed - config.standStillSeconds,
      );
    } else {
      standStillFired = true;
    }
  }

  return {
    emittedEvents,
    state: {
      intervalElapsedSeconds: intervalElapsed,
      noDamageElapsedSeconds: noDamageElapsed,
      noDamageFired,
      standStillElapsedSeconds: standStillElapsed,
      standStillFired,
    },
  };
}
