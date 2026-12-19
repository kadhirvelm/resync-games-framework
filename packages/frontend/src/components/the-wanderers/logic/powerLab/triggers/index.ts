import type { TriggerLaneExtension } from "../types";
import {
  PASSIVE_NODE_DESCRIPTORS,
  TRIGGER_EVENT_DESCRIPTORS,
} from "./descriptors";

export {
  PASSIVE_NODE_DESCRIPTORS,
  TRIGGER_EVENT_DESCRIPTORS,
} from "./descriptors";
export {
  appendTriggerTrace,
  createTriggerTraceBuffer,
  DEFAULT_DELAYED_MAX_LIFETIME_SECONDS,
  dispatchLegacyTriggerEvent,
  dispatchPrimaryHitWithSecondaries,
  dispatchProjectileHook,
  dispatchUnifiedTriggerEvent,
  stepDelayedTriggers,
} from "./dispatcher";
export {
  createThresholdCrossingTracker,
  createTriggerCounterState,
  createTriggerTimerState,
  DEFAULT_INTERVAL_RULE_CONFIG,
  DEFAULT_THRESHOLD_CONFIG,
  recordTriggerHit,
  resolveHitCountForScope,
  stepThresholdCrossings,
  stepTriggerTimers,
} from "./trackers";
export type {
  FiredTriggerActivation,
  HitCountScope,
  IntervalRuleConfig,
  MultiHitCountMode,
  PendingDelayedTrigger,
  PrimaryHitProtectionResult,
  ThresholdCrossingConfig,
  ThresholdCrossingState,
  ThresholdStepResult,
  TriggerCounterState,
  TriggerRejectionReason,
  TriggerRejectionRecord,
  TriggerTimerState,
  TriggerTraceBuffer,
  TriggerTraceEntry,
  TriggerValidationError,
  TriggerValidationErrorCode,
  TriggerValidationResult,
  UnifiedTriggerDispatchInput,
  UnifiedTriggerDispatchResult,
} from "./types";
export {
  expandRuleTemplates,
  validateTriggerRulesAndTemplates,
} from "./validation";

/**
 * Frozen B8 coordinator seam exporting verified descriptors for all 47
 * `trigger:*` event IDs and all 12 upgraded `passive:*` catalog entries.
 */
export const TRIGGER_LANE_EXTENSION: TriggerLaneExtension = {
  descriptors: [...TRIGGER_EVENT_DESCRIPTORS, ...PASSIVE_NODE_DESCRIPTORS],
};
