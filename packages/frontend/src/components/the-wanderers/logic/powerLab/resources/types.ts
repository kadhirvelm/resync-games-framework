import type { AbilityChargeState } from "../../cooldownLoops";
import type {
  ComboMeterState,
  HeatState,
  KillStackState,
  ResourceMechanicKind,
} from "../../resourceMechanics";
import type {
  PowerResourceDelta,
  ResourceLaneExtension,
  WanderersDomainEventKind,
} from "../types";

/** Snapshot of an actor's mutable resource pools participating in an atomic transaction. */
export interface ResourceAccountState {
  attackDamage: number;
  barrier: number;
  chargeState?: AbilityChargeState;
  cooldownRemainingSeconds?: number;
  health: number;
  mana: number;
  maxBarrier?: number;
  maxHealth: number;
  maxMana: number;
}

/** Mutable resource mechanic state slice stored in `PowerLabRuntimeState`. */
export interface ResourceRuntimeSlice {
  comboMeter: ComboMeterState;
  elapsedSeconds: number;
  heat: HeatState;
  killStacks: KillStackState;
  lastAttackKind: "melee" | "ranged" | null;
  lastAttackTimeSeconds: number | null;
  storedDamage: number;
}

/** Configuration for Blood Magic HP-for-mana payment. */
export interface BloodMagicConfig {
  hpPerMana?: number;
}

/** Configuration for Overcharge beyond 100% charge ratio. */
export interface OverchargeConfig {
  maxOvercharge?: number;
  /** `"reject"` blocks casts that would break the 1 HP floor; `"clamp"` stops at 1 HP. */
  overflowMode?: "clamp" | "reject";
  selfDmgPerExtra?: number;
}

/** Configuration for Heat gauge accumulation and overheat lock. */
export interface HeatConfig {
  coolRatePerSec?: number;
  heatPerCast?: number;
  overheatDurationSeconds?: number;
}

/** Configuration for Combo Meter scaling and reset window. */
export interface ComboMeterConfig {
  perHitBonus?: number;
  resetWindowSeconds?: number;
}

/** Configuration for Stored Damage absorption, release, and decay. */
export interface StoredDamageConfig {
  bonusMultiplier?: number;
  /** Controls whether pre-mitigation or post-mitigation incoming damage feeds the pool. */
  damageBasis?: "post-mitigation" | "pre-mitigation";
  decayPerSecond?: number;
  maxStored?: number;
  ratio?: number;
  releaseOnCast?: boolean;
}

/** Configuration for Overheal-to-Barrier conversion. */
export interface OverhealConversionConfig {
  ratio?: number;
}

/** Configuration for Shield-to-Burst-Damage consumption. */
export interface ShieldConversionConfig {
  damagePerShield?: number;
  maxBarrierSpent?: number;
  maxConsumeRatio?: number;
  minBarrierRequired?: number;
}

/** Configuration for Missing-HP damage scaling. */
export interface MissingHpScalingConfig {
  evaluateAfterCost?: boolean;
  maxBonusRatio?: number;
}

/** Configuration for Mana damage scaling. */
export interface ManaScalingConfig {
  evaluateAfterCost?: boolean;
  maxBonusRatio?: number;
}

/** Configuration for Glass Cannon max HP vs damage tradeoff. */
export interface GlassCannonConfig {
  damageMultiplier?: number;
  hpMultiplier?: number;
}

/** Configuration for Kill Stacking speed/size buffs. */
export interface KillStackingConfig {
  durationSeconds?: number;
  sizePerStack?: number;
  speedPerStack?: number;
}

/** Configuration for Alternating Attacks bonus. */
export interface AlternatingAttacksConfig {
  bonusMultiplier?: number;
}

/** Configuration for Perfect Rhythm cadence window. */
export interface PerfectRhythmConfig {
  bonusMultiplier?: number;
  targetIntervalSeconds?: number;
  toleranceSeconds?: number;
}

/** Typed configuration map for any subset of the 13 active resource mechanics. */
export interface ResourceModifierConfig {
  "alternating-attacks"?: AlternatingAttacksConfig;
  "blood-magic"?: BloodMagicConfig;
  "combo-meter"?: ComboMeterConfig;
  "glass-cannon"?: GlassCannonConfig;
  heat?: HeatConfig;
  "kill-stacking"?: KillStackingConfig;
  "mana-scaling"?: ManaScalingConfig;
  "missing-hp-scaling"?: MissingHpScalingConfig;
  overcharge?: OverchargeConfig;
  "overheal-conversion"?: OverhealConversionConfig;
  "perfect-rhythm"?: PerfectRhythmConfig;
  "shield-conversion"?: ShieldConversionConfig;
  "stored-damage"?: StoredDamageConfig;
}

/** Explicit rejection reason emitted when an atomic resource cast fails. */
export type ResourceCastRejectionReason =
  | "cooldown-active"
  | "heat-overheated"
  | "insufficient-barrier"
  | "insufficient-charges"
  | "insufficient-health-floor"
  | "insufficient-mana"
  | "invalid-cost";

/** Cast request fed into `validateAndExecuteResourceCast`. */
export interface ResourceCastRequest {
  attackKind: "melee" | "ranged";
  /** Normalized charge ratio (`1.0` = base full charge, `> 1.0` = overcharge). */
  chargeRatio?: number;
  /** Mana cost before Blood Magic conversion. */
  manaCost: number;
  /** Active resource modifiers participating in this cast. */
  modifiers: ResourceModifierConfig;
  /** Optional explicit release flag overriding `stored-damage.releaseOnCast`. */
  releaseStoredDamage?: boolean;
  /** Optional explicit shield spend flag. */
  spendShield?: boolean;
}

/** Lightweight domain event descriptor returned by pure B6 resource helpers. */
export interface ResourceDomainEventHint {
  kind: WanderersDomainEventKind;
  tags: string[];
}

/** Visible meter state suitable for HUD, PowerStudy, and Arena Inspector rendering. */
export interface ResourceMeterDescriptor {
  detail?: string;
  id: ResourceMechanicKind;
  label: string;
  max: number;
  ratio: number;
  remainingSeconds?: number;
  state: "active" | "locked" | "normal" | "ready" | "warning";
  unit: string;
  value: number;
}

/** Per-cast damage and stat multiplier breakdown produced by active resource mechanics. */
export interface ResourceDamageBreakdown {
  alternatingMultiplier: number;
  comboMultiplier: number;
  effectiveAttackDamage: number;
  effectiveMaxHealth: number;
  flatBonusDamage: number;
  glassCannonDamageMultiplier: number;
  isOnBeat: boolean;
  killSizeMultiplier: number;
  killSpeedMultiplier: number;
  manaScalingMultiplier: number;
  missingHpMultiplier: number;
  overchargeMultiplier: number;
  perfectRhythmMultiplier: number;
  shieldBonusDamage: number;
  storedBonusDamage: number;
  totalDamageMultiplier: number;
}

/** Output returned by `validateAndExecuteResourceCast`. */
export interface ResourceCastTransactionResult {
  allowed: boolean;
  damageContext: ResourceDamageBreakdown;
  emittedEvents: ResourceDomainEventHint[];
  meters: ResourceMeterDescriptor[];
  nextAccount: ResourceAccountState;
  nextRuntime: ResourceRuntimeSlice;
  rejectionReason?: ResourceCastRejectionReason;
  resourceDelta: PowerResourceDelta;
  triggeredOverheat: boolean;
}

/** Input describing an incoming hit with both pre- and post-mitigation values. */
export interface IncomingDamageResourceInput {
  modifiers: ResourceModifierConfig;
  postMitigationDamage: number;
  preMitigationDamage: number;
}

/** Outcome of applying an incoming hit to combo-meter and stored-damage state. */
export interface IncomingDamageResourceResult {
  comboDropped: boolean;
  damageBasisUsed: "post-mitigation" | "pre-mitigation";
  meters: ResourceMeterDescriptor[];
  nextRuntime: ResourceRuntimeSlice;
  storedAdded: number;
}

/** Input describing a heal event for overheal-to-barrier conversion. */
export interface HealResourceInput {
  healAmount: number;
  modifiers: ResourceModifierConfig;
}

/** Outcome of applying a heal with optional overheal-to-barrier conversion. */
export interface HealResourceResult {
  actualHealed: number;
  barrierGained: number;
  meters: ResourceMeterDescriptor[];
  nextAccount: ResourceAccountState;
  overflow: number;
}

/** Outcome of recording an enemy kill against kill-stacking state. */
export interface KillResourceResult {
  meters: ResourceMeterDescriptor[];
  nextRuntime: ResourceRuntimeSlice;
  sizeMult: number;
  speedMult: number;
}

/** Outcome of stepping time-based resource mechanics forward by `dtSeconds`. */
export interface ResourceStepResult {
  comboExpired: boolean;
  killStacksExpired: boolean;
  meters: ResourceMeterDescriptor[];
  nextRuntime: ResourceRuntimeSlice;
  overheatExpired: boolean;
}

/** Extended B6 lane export compatible with coordinator `ResourceLaneExtension`. */
export interface ResourceLaneRuntimeExtension extends ResourceLaneExtension {
  applyCooldownRefundsSafely: typeof import("../../cooldownLoops").applyCooldownRefundsSafely;
  applyHealWithResourceConversion: typeof import("./transactions").applyHealWithResourceConversion;
  applyIncomingDamageToResources: typeof import("./transactions").applyIncomingDamageToResources;
  buildResourceMeters: typeof import("./meters").buildResourceMeters;
  cooldownLoopDescriptors: readonly import("../types").PowerNodeDescriptor[];
  createCooldownRefundLedger: typeof import("../../cooldownLoops").createCooldownRefundLedger;
  extractResourceConfigFromRecipe: typeof import("./descriptors").extractResourceConfigFromRecipe;
  recordKillForResources: typeof import("./transactions").recordKillForResources;
  resetResourceMechanics: typeof import("./transactions").resetResourceMechanics;
  resourceDescriptors: readonly import("../types").PowerNodeDescriptor[];
  stepCooldownRefundLedger: typeof import("../../cooldownLoops").stepCooldownRefundLedger;
  stepResourceMechanics: typeof import("./transactions").stepResourceMechanics;
  validateAndExecuteResourceCast: typeof import("./transactions").validateAndExecuteResourceCast;
}
