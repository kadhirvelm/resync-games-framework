import {
  type CombatTeam,
  createSeededRng,
  type DurationSpec,
  hashSeedString,
  isFinitePoint,
  normalizePoint,
  POWER_MAX_IMPORT_BYTES,
  POWER_MAX_NODE_DEPTH,
  POWER_RECIPE_SCHEMA_VERSION,
  type PowerActivationSpec,
  type PowerCostSpec,
  type PowerDeliveryKind,
  type PowerEffectNode,
  type PowerEffectNodeCategory,
  type PowerEffectTiming,
  type PowerGeometrySpec,
  type PowerParamScalar,
  type PowerPresentationSpec,
  type PowerRecipe,
  type PowerSourceKind,
  type PowerTargetingSpec,
  type PowerTriggerPredicateNode,
  type RecipeEnvelopeValidationResult,
  resolveDurationSeconds,
  type SeededRng,
  validatePowerRecipeEnvelope,
  WANDERERS_GAME_ID,
  WANDERERS_MAX_PLAYERS,
  type WanderersActorSummary,
  type WanderersAdminActionPayload,
  type WanderersCombatCommand,
  WanderersCombatEventsDefinition,
  type WanderersCommandAck,
  type WanderersCompactSnapshot,
  type WanderersDeltaFrame,
  type WanderersDomainEvent,
  type WanderersDomainEventKind,
  type WanderersEnemySummary,
  type WanderersPoint,
  type WanderersRequestSyncPayload,
  type WanderersServerRoomState,
  type WanderersStartRunPayload,
  type WanderersSubmitCommandPayload,
  type WanderersWebsocketEvents,
} from "@resync-game-framework/api";
import type { ActiveBeamState, BeamModifier } from "../beamSkills";
import type { PendingComboStepRuntime } from "../comboWeapons";
import type {
  CompanionEchoAction,
  CompanionRelationKind,
  PossessionState,
} from "../companionRelations";
import type { ConditionalTriggerRule } from "../conditionalTriggers";
import type { GameplayState } from "../gameplayLoop";
import type {
  AirborneState,
  ChannelingMeleeState,
  ExtendedMeleeBehavior,
  ScheduledMeleeStrike,
  TravelingShockwaveState,
} from "../meleeBehaviors";
import type { MeleeWeaponKind } from "../meleeSkills";
import type {
  ActiveMovementEffect,
  BurrowState,
  LeapState,
  MomentumStorageState,
  MovementDashClone,
  MovementFormState,
  MovementMechanicKind,
  MovementTrailSegment,
  RewindBuffer,
} from "../movementMechanics";
import type {
  DelayedExplosionEvent,
  ExtendedProjectileBehavior,
  ExtendedProjectileState,
  PayloadActivation,
  SatelliteHitEvent,
  TrailEmission,
} from "../projectileBehaviors";
import type { LingerTickEvent, ProjectileHit } from "../rangedProjectiles";
import type {
  ComboMeterState,
  HeatState,
  KillStackState,
  ResourceMechanicKind,
} from "../resourceMechanics";
import type {
  ComboFieldElement,
  SpatialEntity,
  SpatialEntityKind,
} from "../spatialFields";
import type {
  ActiveExtendedStatus,
  ElementalReactionId,
  ExtendedStatusId,
} from "../statusReactions";
import type {
  GridBounds,
  GridPoint,
  WandererState,
} from "../wandererSimulation";
import type { CompanionRelationRuntimeState } from "./companions/runtime";
import type { ResourceModifierConfig } from "./resources/types";
import type { SpatialRuntimeState } from "./spatial/runtime";
import type {
  PendingDelayedTrigger,
  TriggerCounterState,
  TriggerTimerState,
} from "./triggers/types";

export {
  type CombatTeam,
  createSeededRng,
  type DurationSpec,
  hashSeedString,
  isFinitePoint,
  normalizePoint,
  POWER_MAX_IMPORT_BYTES,
  POWER_MAX_NODE_DEPTH,
  POWER_RECIPE_SCHEMA_VERSION,
  type PowerActivationSpec,
  type PowerCostSpec,
  type PowerDeliveryKind,
  type PowerEffectNode,
  type PowerEffectNodeCategory,
  type PowerEffectTiming,
  type PowerGeometrySpec,
  type PowerParamScalar,
  type PowerPresentationSpec,
  type PowerRecipe,
  type PowerSourceKind,
  type PowerTargetingSpec,
  type PowerTriggerPredicateNode,
  type RecipeEnvelopeValidationResult,
  resolveDurationSeconds,
  type SeededRng,
  validatePowerRecipeEnvelope,
  WANDERERS_GAME_ID,
  WANDERERS_MAX_PLAYERS,
  type WanderersActorSummary,
  type WanderersAdminActionPayload,
  type WanderersCombatCommand,
  WanderersCombatEventsDefinition,
  type WanderersCommandAck,
  type WanderersCompactSnapshot,
  type WanderersDeltaFrame,
  type WanderersDomainEvent,
  type WanderersDomainEventKind,
  type WanderersEnemySummary,
  type WanderersPoint,
  type WanderersRequestSyncPayload,
  type WanderersServerRoomState,
  type WanderersStartRunPayload,
  type WanderersSubmitCommandPayload,
  type WanderersWebsocketEvents,
};

/** Registry implementation tier; live behavior is tested separately. */
export type CoverageTier = "partial" | "playable" | "reference" | "verified";

/** Metadata describing one editable parameter on a registered `PowerNodeDescriptor`. */
export interface PowerParameterSpec {
  defaultValue: PowerParamScalar;
  explanation: string;
  key: string;
  kind: "boolean" | "enum" | "number";
  label: string;
  max?: number;
  min?: number;
  options?: readonly string[];
  step?: number;
  unit?: string;
}

/** Declarative compatibility, prerequisite, and synergy metadata for a node. */
export interface PowerCompatibilityRule {
  autoFixFeatureId?: string;
  incompatibleWith?: readonly string[];
  reasonByTarget?: Readonly<Record<string, string>>;
  requiresAnyOf?: readonly string[];
  situationalNote?: string;
  synergyWith?: readonly string[];
}

/** Structured diagnostic returned by recipe compatibility validation (C1 / D1). */
export interface CompatibilityDiagnostic {
  autoFixFeatureId?: string;
  featureId: string;
  kind: "compatible" | "incompatible" | "requires" | "situational" | "synergy";
  message: string;
  nodeId?: string;
  relatedFeatureId?: string;
}

/** Authored status application metadata compiled from a `PowerEffectNode`. */
export interface CompiledPowerStatusSpec {
  durationSeconds?: number;
  id: ExtendedStatusId;
  linkedGroupId?: string;
  magnitude?: number;
  sourceActorId?: string;
  sourcePosition?: GridPoint;
  stacks?: number;
}

/** Optional live Arena rule overrides honored authoritatively inside hit resolution. */
export interface ArenaRulesState {
  /** Damage mitigation ratio clamped to `[0, 1]` (`0.5` = 50% damage reduction). */
  damageResistance: number;
  /** When true, upgrades non-crit hits to critical hits before death resolution. */
  forcedCrit: boolean;
  /** Statuses blocked before application or reaction evaluation. */
  statusImmunities: readonly ExtendedStatusId[];
}

/** Optional extra context supplied to `executeRecipeCast` for movement/world rules. */
export interface ExecuteRecipeCastContext {
  wanderer?: WandererState;
  world?: WorldCollisionAdapter;
}

/** Extended ranged projectile step payload forwarded into `stepPowerLabTick`. */
export interface PowerLabRangedStepSnapshot {
  explosions?: readonly DelayedExplosionEvent[];
  hits?: readonly ProjectileHit[];
  interceptedEnemyProjectileIds?: readonly string[];
  lingerTicks?: readonly LingerTickEvent[];
  payloadActivations?: readonly PayloadActivation[];
  payloadBudgetExhaustedCount?: number;
  satelliteHits?: readonly SatelliteHitEvent[];
  trails?: readonly TrailEmission[];
}

/** Optional 7th context argument supplied to `stepPowerLabTick`. */
export interface StepPowerLabTickContext {
  actor?: WandererState;
  world?: WorldCollisionAdapter;
  relations?: import("./companions/runtime").CompanionRelationStepResult;
  fieldEvents?: import("./spatial/runtime").SpatialDomainEvent[];
  playerDamageTaken?: number;
  playerHealAmount?: number;
  playerIsDodging?: boolean;
  /** Optional live directional input for steering held movement abilities such as `bull-rush`. */
  playerMoveInput?: GridPoint;
  playerPos?: GridPoint;
  rangedStep?: PowerLabRangedStepSnapshot;
  sharedBudgets?: TickActivationBudgets;
}

/** Compiled effective stat snapshot produced in documented resolution order. */
export interface CompiledPowerStats {
  areaEffectKind?: string;
  auraId?: string;
  baseDamage: number;
  beamModifiers?: BeamModifier[];
  companionArchetypeId?: string;
  companionRelationNodes?: Array<{
    kind: CompanionRelationKind;
    node: PowerEffectNode;
  }>;
  companionRelations: CompanionRelationKind[];
  cooldownLoopIds?: string[];
  cooldownSeconds: number;
  critChance: number;
  critMultiplier: number;
  defenseMode?: string;
  delivery: PowerDeliveryKind;
  effectiveRange: number;
  manaCost: number;
  maxCharges: number;
  meleeBehaviors: ExtendedMeleeBehavior[];
  modifiedDamage: number;
  movementMechanicNodes?: Array<{
    kind: MovementMechanicKind;
    node: PowerEffectNode;
  }>;
  movementMechanics: MovementMechanicKind[];
  orderedImpactStatusSpecs?: CompiledPowerStatusSpec[];
  orderedImpactStatuses: ExtendedStatusId[];
  projectileBehaviors: ExtendedProjectileBehavior[];
  projectileSpeed: number;
  providesTags: string[];
  radius: number;
  recipeId: string;
  resourceMechanics: ResourceMechanicKind[];
  resourceModifiers?: ResourceModifierConfig;
  shotCount: number;
  source: PowerSourceKind;
  spatialEntities: SpatialEntityKind[];
  spatialEntityConfigs?: Array<{
    kind: SpatialEntityKind;
    node: PowerEffectNode;
  }>;
  spatialFieldElement?: ComboFieldElement;
  triggerRules: ConditionalTriggerRule[];
}

/** Runtime invocation context passed to a registered node's `runtimeHandler`. */
export interface PowerNodeRuntimeContext {
  actorId: string;
  aim: GridPoint;
  castId: string;
  compiled: CompiledPowerStats;
  depth: number;
  node: PowerEffectNode;
  origin: GridPoint;
  rng: SeededRng;
  targetEnemyId?: string;
  tick: number;
}

/** Side-effect-free delta returned by a node's `runtimeHandler`. */
export interface PowerNodeRuntimeDelta {
  addedStatuses?: ExtendedStatusId[];
  bonusDamage?: number;
  damageMultiplier?: number;
  emittedEvents?: Array<{
    kind: WanderersDomainEventKind;
    tags?: string[];
    targetId?: string;
  }>;
  spawnedCues?: Omit<PowerVisualCue, "id">[];
}

/** Feature contribution registered in the coordinator-owned `PowerNodeRegistry`. */
export interface PowerNodeDescriptor {
  applicableSources: readonly PowerSourceKind[];
  category: PowerEffectNodeCategory;
  compatibility: PowerCompatibilityRule;
  compileStep?: (
    stats: CompiledPowerStats,
    node: PowerEffectNode,
  ) => CompiledPowerStats;
  exampleRecipeId?: string;
  explanation: string;
  id: string;
  label: string;
  parameters: readonly PowerParameterSpec[];
  presentationCue: string;
  providesTags?: readonly string[];
  runtimeHandler?: (ctx: PowerNodeRuntimeContext) => PowerNodeRuntimeDelta;
  status: CoverageTier;
}

/** Render-layer visual cue mapped onto Canvas 2D without coupling sim to DOM. */
export interface PowerVisualCue {
  color: string;
  durationSeconds: number;
  id: string;
  kind:
    | "aftershock-ring"
    | "airborne-shadow"
    | "beam"
    | "beam-charge"
    | "conduct-arc"
    | "field-ring"
    | "ground-bounce-ring"
    | "reaction-pop"
    | "status-badge"
    | "trail-segment";
  label?: string;
  layer:
    | "cast"
    | "charge"
    | "debug"
    | "dissipation"
    | "hit"
    | "status"
    | "trail"
    | "travel";
  origin: GridPoint;
  progress?: number;
  radius?: number;
  remainingSeconds: number;
  target?: GridPoint;
}

/** Pure collision and surface query adapter passed into deterministic steps. */
export interface WorldCollisionAdapter {
  bounds: GridBounds;
  getSurface: (point: GridPoint) => string;
  isWalkable: (point: GridPoint) => boolean;
  resolveCollision: (point: GridPoint) => GridPoint;
  /** Enforces outer corridor bounds and sealed boss gates even during `phaseActive: true`. */
  resolveHardBoundary?: (from: GridPoint, to: GridPoint) => GridPoint;
  /** Solid wall segments for exact projectile and beam reflections. */
  walls?: ReadonlyArray<{ a: GridPoint; b: GridPoint; id?: string }>;
}

/** Per-enemy extended Power Lab state (statuses, airborne arc, landing payload). */
export interface PowerLabEnemyRuntime {
  airborne: AirborneState | null;
  airborneCastId: string | null;
  airborneSourceActorId: string | null;
  extendedStatuses: ActiveExtendedStatus[];
  facing: -1 | 1;
  pendingBounceBaseDamage: number;
  pendingBounceDamageMultiplier: number | null;
  pendingBounceRadius: number | null;
}

/** Per-projectile extended Power Lab state (ordered impact statuses, B1 state, lineage). */
export interface PowerLabProjectileRuntime {
  castId: string;
  critChance?: number;
  critMultiplier?: number;
  depth: number;
  extendedState: ExtendedProjectileState;
  orderedStatusSpecs?: CompiledPowerStatusSpec[];
  orderedStatuses: ExtendedStatusId[];
  originEntityKind: "companion" | "player";
  ownerActorId: string;
}

/** Scheduled melee follow-up strike retaining its snapshot stats and lineage. */
export interface ScheduledMeleeStrikeRuntime extends ScheduledMeleeStrike {
  actorId: string;
  angle?: number;
  baseDamage: number;
  castId: string;
  color?: string;
  critChance?: number;
  critMultiplier?: number;
  depth: number;
  knockbackMultiplier?: number;
  statusSpecs?: CompiledPowerStatusSpec[];
  statuses: ExtendedStatusId[];
  sweepDirection?: -1 | 1;
  weaponKind?: MeleeWeaponKind;
  widthMultiplier?: number;
}

/** Complete pure runtime sidecar stepped alongside `WandererState` and `GameplayState`. */
export interface PowerLabRuntimeState {
  activeBeams?: ActiveBeamState[];
  activeBurrow?: BurrowState | null;
  activeLeap?: LeapState | null;
  activeMovementEffects?: ActiveMovementEffect[];
  dashClones?: MovementDashClone[];
  movementTrailSegments?: MovementTrailSegment[];
  movementTrailTickAccumulator?: number;
  pendingPerfectDodgeWindowSeconds?: number;
  perfectDodgeNextHitBonusMult?: number;
  pendingCopies?: import("../companionRelations").CompanionCopySourceAction[];
  channelAimDir?: GridPoint;
  channelColor?: string;
  channelConfig?: Extract<ExtendedMeleeBehavior, { kind: "channeling" }>;
  channelDamage?: number;
  channelReach?: number;
  channelWeaponKind?: import("../meleeSkills").MeleeWeaponKind;
  activeResourceModifiers?: ResourceModifierConfig;
  activeTickBudgets?: TickActivationBudgets;
  arenaRules?: ArenaRulesState;
  channelingMelee: ChannelingMeleeState;
  comboMeter: ComboMeterState;
  companionEchoes: CompanionEchoAction[];
  companionRelationState?: CompanionRelationRuntimeState;
  conditionalCooldowns: Record<string, number>;
  conditionalRules: ConditionalTriggerRule[];
  dashActive?: boolean;
  previousPosition?: GridPoint;
  previousHealth?: number;
  defeatedEnemyIds: Record<string, true>;
  delayedTriggers?: PendingDelayedTrigger[];
  elapsedSeconds: number;
  enemyRuntime: Record<string, PowerLabEnemyRuntime>;
  equippedRecipes: Partial<Record<0 | 1 | 2 | 3, PowerRecipe>>;
  heat: HeatState;
  killStacks: KillStackState;
  lastAttackKind: "melee" | "ranged" | null;
  lastAttackTimeSeconds: number | null;
  meleeShockwaves?: TravelingShockwaveState[];
  momentumStorage: MomentumStorageState;
  movementForm: MovementFormState;
  nextCastCounter: number;
  nextCueCounter: number;
  nextSeq: number;
  perfectDodgedThisDash?: boolean;
  pendingComboSteps?: PendingComboStepRuntime[];
  possessions: PossessionState[];
  projectileRuntime: Record<string, PowerLabProjectileRuntime>;
  rewindBuffer: RewindBuffer;
  rewindElapsedSeconds?: number;
  scheduledMeleeStrikes: ScheduledMeleeStrikeRuntime[];
  spatialEntities: SpatialEntity[];
  spatialRuntimeState?: SpatialRuntimeState;
  storedDamage: number;
  tick: number;
  triggerCounters?: TriggerCounterState;
  triggerTimers?: TriggerTimerState;
  visualCues: PowerVisualCue[];
}

/** Resource delta summary produced by one deterministic step or command. */
export interface PowerResourceDelta {
  barrierDelta: number;
  chargesSpent: number;
  heatDelta: number;
  hpHealed: number;
  hpSpent: number;
  manaRefunded: number;
  manaSpent: number;
}

/** Output returned by one deterministic combat step (`stepDeterministicCombat`). */
export interface DeterministicCombatStepResult {
  domainEvents: WanderersDomainEvent[];
  gameplay: GameplayState;
  playerPositionOverride?: GridPoint;
  resourceDeltas: PowerResourceDelta;
  runtime: PowerLabRuntimeState;
  visualCues: PowerVisualCue[];
  wanderer: WandererState;
}

/** Shared per-tick recursion and secondary-effect activation budgets (B1 / B8). */
export interface TickActivationBudgets {
  conditionalRemaining: number;
  maxDepth: number;
  maxLiveProjectiles: number;
  maxSpatialEntities: number;
  maxVisualCues: number;
  payloadRemaining: number;
}

// ============================================================================
// Frozen Wave B, C, and D Extension Seams
// ============================================================================

/** B1 extension seam: projectile motion, swept hits, and lifecycle payloads. */
export interface ProjectileLaneExtension {
  descriptors: readonly PowerNodeDescriptor[];
}

/** B2 extension seam: melee timing, displacement, airborne, and channels. */
export interface MeleeLaneExtension {
  descriptors: readonly PowerNodeDescriptor[];
}

/** B3 extension seam: 28 statuses, AI control modifiers, and 12 reactions. */
export interface StatusLaneExtension {
  descriptors: readonly PowerNodeDescriptor[];
  evaluateReactionChain?: (
    statuses: readonly ActiveExtendedStatus[],
    incoming: ExtendedStatusId | string,
    hasMarks: boolean,
  ) => {
    consumedIds: ExtendedStatusId[];
    grantStatus?: ExtendedStatusId;
    reactionId: ElementalReactionId;
    secondaryDamageRatio: number;
    splashRadius: number;
  }[];
}

/** B4 extension seam: 16 spatial constructs, beams, and 7x3 field combos. */
export interface SpatialLaneExtension {
  descriptors: readonly PowerNodeDescriptor[];
}

/** B5 extension seam: 13 movement actions, bounded time-sampled rewind, crossings. */
export interface MovementLaneExtension {
  descriptors: readonly PowerNodeDescriptor[];
}

/** B6 extension seam: 13 resource transactions, risk-reward scalers, refunds. */
export interface ResourceLaneExtension {
  descriptors: readonly PowerNodeDescriptor[];
}

/** B7 extension seam: 15 companion relationships, personal vs pack rules, non-recursive mimic. */
export interface CompanionLaneExtension {
  descriptors: readonly PowerNodeDescriptor[];
}

/** B8 extension seam: 9 trigger event families, predicates, and tick budgets. */
export interface TriggerLaneExtension {
  descriptors: readonly PowerNodeDescriptor[];
}

/** C2 Arena scenario configuration shared by headless replay, D2, and D3. */
export interface ArenaScenarioConfig {
  cooldownBypass: boolean;
  disableEnemyAttacks: boolean;
  distanceUnits: number;
  enemyArchetype: "meadow-boss" | "slime" | "sprite";
  forcedCrit: boolean;
  freezeEnemyMovement: boolean;
  includeDryControlTarget: boolean;
  infiniteTargetHp: boolean;
  invinciblePlayer: boolean;
  presetId:
    | "ambush"
    | "boss"
    | "boss-with-adds"
    | "cluster"
    | "companion-pack"
    | "conduct-triad"
    | "confined-arena"
    | "elemental-arena"
    | "elite-pack"
    | "firing-squad"
    | "flank-pincer"
    | "infinite-dummy"
    | "line"
    | "long-range-sniper"
    | "low-hp-executes"
    | "moving-targets"
    | "simulated-coop"
    | "single-dummy"
    | "surround";
  preAppliedStatuses: ExtendedStatusId[];
  seed: number;
  simulatedPartySize: 1 | 2 | 3 | 4;
  targetCount: number;
  targetHpOverride?: number;
  targetSpacingUnits: number;
  unlimitedMana: boolean;
}

/** C3 measured vs theoretical metrics snapshot consumed by D3 and D4. */
export interface PowerMetricsSummary {
  baseDamage: number;
  cooldownSeconds: number;
  critChance: number;
  critMultiplier: number;
  effectiveRange: number;
  expectedSingleHitDamage: number;
  manaCost: number;
  maxCharges: number;
  measuredDps: number;
  measuredOverkillDamage: number;
  measuredTotalDamage: number;
  mitigatedDamage: number;
  modifiedDamage: number;
  observationWindowSeconds: number;
  observedPeakEntities: number;
  observedStepCostMs: number;
  seed: number;
  shotCount: number;
  targetCount: number;
  worstCaseDescendants: number;
}

/** C4 saved recipe entry consumed by D4. */
export interface SavedPowerBuildEntry {
  createdAtIso: string;
  favorite: boolean;
  id: string;
  name: string;
  recipe: PowerRecipe;
  revisions: Array<{ savedAtIso: string; recipe: PowerRecipe }>;
  scenarioSeed: number;
  updatedAtIso: string;
}

/** D1 Editor panel props mounted by coordinator inside `AdminDebugDrawer`. */
export interface EditorPanelProps {
  diagnostics: readonly CompatibilityDiagnostic[];
  onApplyAutoFix?: (featureId: string) => void;
  onEquipSlot: (slotIndex: 0 | 1 | 2 | 3) => void;
  onRecipeChange: (next: PowerRecipe) => void;
  onTestCastInRun: () => void;
  recipe: PowerRecipe;
}

/** D2 Artist tools panel props mounted by coordinator alongside preview. */
export interface ArtistToolsPanelProps {
  currentFrame: number;
  onSeekFrame: (frameIndex: number) => void;
  recipe: PowerRecipe;
  totalFrames: number;
}

/** D3 Arena & event inspector panel props mounted by coordinator. */
export interface ArenaInspectorPanelProps {
  currentFrame: number;
  events: readonly WanderersDomainEvent[];
  metrics: PowerMetricsSummary;
  onScenarioChange: (next: ArenaScenarioConfig) => void;
  onSeekFrame: (frameIndex: number) => void;
  scenario: ArenaScenarioConfig;
}

/** D4 Saved library & comparison panel props mounted by coordinator. */
export interface PowerLibraryPanelProps {
  activeRecipe: PowerRecipe;
  entries: readonly SavedPowerBuildEntry[];
  onImportJson: (rawJson: string) => { errors?: string[]; ok: boolean };
  onLoadRecipe: (recipe: PowerRecipe) => void;
  onSaveRecipe: (name: string) => void;
}
