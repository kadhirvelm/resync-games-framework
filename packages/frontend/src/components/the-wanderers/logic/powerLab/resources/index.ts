import {
  applyCooldownRefundsSafely,
  createCooldownRefundLedger,
  stepCooldownRefundLedger,
} from "../../cooldownLoops";
import {
  createCooldownLoopNodeDescriptors,
  createResourceNodeDescriptors,
  extractResourceConfigFromRecipe,
} from "./descriptors";
import { buildResourceMeters } from "./meters";
import {
  applyHealWithResourceConversion,
  applyIncomingDamageToResources,
  recordKillForResources,
  resetResourceMechanics,
  stepResourceMechanics,
  validateAndExecuteResourceCast,
} from "./transactions";
import type { ResourceLaneRuntimeExtension } from "./types";

const resourceDescriptors = createResourceNodeDescriptors();
const cooldownLoopDescriptors = createCooldownLoopNodeDescriptors();

/**
 * B6 Resource Lane Extension exporting verified `PowerNodeDescriptor`s for all
 * 13 `resource:*` mechanics and 5 `cooldown-loop:*` rules, plus pure atomic
 * transaction, decay/step, meter, and replay-safe refund functions.
 */
export const RESOURCE_LANE_EXTENSION: ResourceLaneRuntimeExtension = {
  applyCooldownRefundsSafely,
  applyHealWithResourceConversion,
  applyIncomingDamageToResources,
  buildResourceMeters,
  cooldownLoopDescriptors,
  createCooldownRefundLedger,
  descriptors: [...resourceDescriptors, ...cooldownLoopDescriptors],
  extractResourceConfigFromRecipe,
  recordKillForResources,
  resetResourceMechanics,
  resourceDescriptors,
  stepCooldownRefundLedger,
  stepResourceMechanics,
  validateAndExecuteResourceCast,
};

export type {
  AlternatingAttacksConfig,
  BloodMagicConfig,
  ComboMeterConfig,
  GlassCannonConfig,
  HealResourceInput,
  HealResourceResult,
  HeatConfig,
  IncomingDamageResourceInput,
  IncomingDamageResourceResult,
  KillResourceResult,
  KillStackingConfig,
  ManaScalingConfig,
  MissingHpScalingConfig,
  OverchargeConfig,
  OverhealConversionConfig,
  PerfectRhythmConfig,
  ResourceAccountState,
  ResourceCastRejectionReason,
  ResourceCastRequest,
  ResourceCastTransactionResult,
  ResourceDamageBreakdown,
  ResourceDomainEventHint,
  ResourceLaneRuntimeExtension,
  ResourceMeterDescriptor,
  ResourceModifierConfig,
  ResourceRuntimeSlice,
  ResourceStepResult,
  ShieldConversionConfig,
  StoredDamageConfig,
} from "./types";
export {
  applyHealWithResourceConversion,
  applyIncomingDamageToResources,
  buildResourceMeters,
  createCooldownLoopNodeDescriptors,
  createResourceNodeDescriptors,
  extractResourceConfigFromRecipe,
  recordKillForResources,
  resetResourceMechanics,
  stepResourceMechanics,
  validateAndExecuteResourceCast,
};
