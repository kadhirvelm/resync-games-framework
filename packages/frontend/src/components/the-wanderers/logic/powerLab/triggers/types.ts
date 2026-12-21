import type {
  ConditionalTriggerRule,
  TriggerContext,
  TriggerEventKind,
  TriggerOriginMode,
  TriggerRuleSourceKind,
  TriggerTargetMode,
  UnifiedTriggerEventKind,
} from "../../conditionalTriggers";
import type { GridPoint } from "../../wandererSimulation";
import type { CombatTeam, TickActivationBudgets } from "../types";

/** Deterministic reason why a candidate trigger activation was skipped or rejected. */
export type TriggerRejectionReason =
  | "chance-missed"
  | "conditional-budget-exhausted"
  | "cooldown-active"
  | "fanout-cap-exceeded"
  | "live-entity-cap"
  | "max-depth-exceeded"
  | "non-chainable-rule"
  | "payload-budget-exhausted"
  | "pending-queue-full"
  | "predicate-failed";

/** Logged rejection record emitted for every skipped secondary trigger activation. */
export interface TriggerRejectionRecord {
  castId: string;
  depth: number;
  event: UnifiedTriggerEventKind;
  parentEventId?: string;
  rejectedReason: TriggerRejectionReason;
  ruleId: string;
}

/** One activated sibling effect produced by a firing trigger rule. */
export interface FiredTriggerActivation {
  actorId: string;
  castId: string;
  damageRatio: number;
  depth: number;
  effectId: string;
  event: UnifiedTriggerEventKind;
  eventId: string;
  fallbackOriginUsed: boolean;
  isPayload: boolean;
  origin: GridPoint;
  originMode: TriggerOriginMode;
  parentEventId?: string;
  radius?: number;
  resolvedOriginFrom: TriggerOriginMode;
  ruleId: string;
  sourceKind?: TriggerRuleSourceKind;
  targetIds: string[];
  targetMode: TriggerTargetMode;
  team: CombatTeam;
}

/** Bounded trace entry recorded inside `TriggerTraceBuffer`. */
export interface TriggerTraceEntry {
  castId: string;
  depth: number;
  effectId?: string;
  event: UnifiedTriggerEventKind;
  outcome: "fired" | "queued-delayed" | "rejected";
  parentEventId?: string;
  rejectedReason?: TriggerRejectionReason;
  ruleId: string;
  tick: number;
}

/** Fixed-capacity ring-like trace buffer preventing unbounded event history growth. */
export interface TriggerTraceBuffer {
  entries: TriggerTraceEntry[];
  maxEntries: number;
  totalDropped: number;
}

/** Configurable thresholds for edge-triggered player vital events. */
export interface ThresholdCrossingConfig {
  emitOnInitialSample?: boolean;
  fullHpRatio: number;
  lowHpRatio: number;
  manaEmptyRatio: number;
  manaFullRatio: number;
}

/** Edge-detection state preventing per-frame re-emission while staying across a threshold. */
export interface ThresholdCrossingState {
  hasShield: boolean;
  initialized: boolean;
  isFullHp: boolean;
  isLowHp: boolean;
  isManaEmpty: boolean;
  isManaFull: boolean;
}

/** Result of evaluating one vital snapshot against `ThresholdCrossingState`. */
export interface ThresholdStepResult {
  emittedEvents: TriggerEventKind[];
  state: ThresholdCrossingState;
}

/** Deterministic counting scope used by `on-nth-hit` and `nth-count`. */
export type HitCountScope = "global" | "per-cast" | "per-target";

/** Whether a single multi-hit cast increments the hit counter once per cast or per target hit. */
export type MultiHitCountMode = "per-cast" | "per-target";

/** Bounded counter state tracking hit counts across global, per-cast, and per-target scopes. */
export interface TriggerCounterState {
  countedCastIds: string[];
  globalCastHits: number;
  globalTargetHits: number;
  maxKeys: number;
  perCastHits: Record<string, number>;
  perTargetHits: Record<string, number>;
}

/** Reset rule configuration for `on-interval`, `on-no-damage-taken`, and `on-stand-still`. */
export interface IntervalRuleConfig {
  /** Seconds between periodic `on-interval` fires. */
  intervalSeconds: number;
  /** Quiet window required before `on-no-damage-taken` fires. */
  noDamageSeconds: number;
  /** Whether `on-no-damage-taken` repeats after each full quiet window or fires once per reset. */
  noDamageRepeat: boolean;
  /** Stationary duration required before `on-stand-still` fires. */
  standStillSeconds: number;
  /** Whether `on-stand-still` repeats after each stationary window or fires once per stop. */
  standStillRepeat: boolean;
}

/** Timer accumulator state for time- and movement-based interval triggers. */
export interface TriggerTimerState {
  intervalElapsedSeconds: number;
  noDamageElapsedSeconds: number;
  noDamageFired: boolean;
  standStillElapsedSeconds: number;
  standStillFired: boolean;
}

/** Delayed trigger queued for a future tick while preserving full lineage and depth. */
export interface PendingDelayedTrigger {
  actorId: string;
  canChain: boolean;
  castId: string;
  damageRatio: number;
  /** Carried nesting depth (`sourceDepth + 1`) so delayed events cannot reset depth to 0. */
  depth: number;
  effectId: string;
  event: UnifiedTriggerEventKind;
  isPayload: boolean;
  maxLifetimeSeconds: number;
  origin: GridPoint;
  originMode: TriggerOriginMode;
  parentEventId?: string;
  radius?: number;
  remainingSeconds: number;
  ruleId: string;
  sourceKind?: TriggerRuleSourceKind;
  targetIds: string[];
  targetMode: TriggerTargetMode;
  team: CombatTeam;
}

/** Validation error codes emitted at compile/import time. */
export type TriggerValidationErrorCode =
  | "CYCLE_DETECTED"
  | "DUPLICATE_RULE_ID"
  | "INVALID_CHANCE"
  | "INVALID_COOLDOWN"
  | "INVALID_DELAY"
  | "INVALID_EVENT"
  | "INVALID_PREDICATE"
  | "MAX_FANOUT_EXCEEDED"
  | "MISSING_TEMPLATE"
  | "TEMPLATE_CYCLE";

/** Structured compile/import validation error. */
export interface TriggerValidationError {
  code: TriggerValidationErrorCode;
  cyclePath?: string[];
  message: string;
  ruleId?: string;
  templateId?: string;
}

/** Result returned by compile/import validation of trigger rules and templates. */
export type TriggerValidationResult =
  | {
      errors: [];
      expandedRules: ConditionalTriggerRule[];
      ok: true;
    }
  | {
      errors: TriggerValidationError[];
      expandedRules: ConditionalTriggerRule[];
      ok: false;
    };

/** Input parameters for unified trigger dispatch sharing coordinator tick budgets. */
export interface UnifiedTriggerDispatchInput {
  actorId?: string;
  budgets: TickActivationBudgets;
  castId: string;
  context: TriggerContext;
  cooldowns: Readonly<Record<string, number>>;
  depth?: number;
  event: UnifiedTriggerEventKind;
  /** Optional current live entity count checked against `budgets.maxLiveProjectiles`. */
  liveEntityCount?: number;
  parentEventId?: string;
  pendingDelayedQueue?: PendingDelayedTrigger[];
  rng: () => number;
  rules: readonly ConditionalTriggerRule[];
  team?: CombatTeam;
  tick: number;
  traceBuffer?: TriggerTraceBuffer;
}

/** Output returned by `dispatchUnifiedTriggerEvent`. */
export interface UnifiedTriggerDispatchResult {
  activations: FiredTriggerActivation[];
  cooldowns: Record<string, number>;
  expiredDelayedCount?: number;
  nextDepth: number;
  pendingDelayed: PendingDelayedTrigger[];
  rejections: TriggerRejectionRecord[];
}

/** Result demonstrating/enforcing that primary hits survive exhausted secondary budgets. */
export interface PrimaryHitProtectionResult<TPrimaryHit> {
  primaryHit: TPrimaryHit;
  primaryHitApplied: true;
  secondaryDispatch: UnifiedTriggerDispatchResult;
  visualCueSkippedReason?: "visual-cue-budget-exhausted";
}
