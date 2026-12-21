import type { ActiveAbilityDefinition } from "../../abilities";
import type { AuraCatalogId, AuraModifier } from "../../auras";
import type {
  COMPANION_MODIFIER_PRESETS,
  CompanionArchetypeId,
  CompanionBuffKind,
  CompanionModifier,
} from "../../companions";
import type { GameplayState, ItemPickupEffects } from "../../gameplayLoop";
import type { MeleeModifier, MeleeStatusEffectId } from "../../meleeSkills";
import type { PassiveDefinition } from "../../passives";
import type { ProjectileModifier } from "../../rangedProjectiles";
import type {
  ComboActionKind,
  ComboFieldElement,
  FieldComboOutcome,
} from "../../spatialFields";
import type {
  ActiveExtendedStatus,
  ElementalReactionId,
  ExtendedStatusId,
  ReactionTriggerEvent,
} from "../../statusReactions";
import type {
  GridBounds,
  GridPoint,
  WandererState,
} from "../../wandererSimulation";
import type { FieldComboExecutionResult } from "../spatial/combos";
import type { ResolvedReactionEffect } from "../statuses/reactions";
import type {
  ArenaScenarioConfig,
  PowerLabRuntimeState,
  PowerMetricsSummary,
  PowerRecipe,
  PowerVisualCue,
  WanderersCombatCommand,
  WanderersDomainEvent,
} from "../types";

/** Playback speed multipliers affecting playback rate ONLY (never simulation math). */
export type ArenaPlaybackSpeed = 0.25 | 0.5 | 1;

/** All preset identifiers supported by `ArenaScenarioDriver`. */
export type ArenaPresetId = ArenaScenarioConfig["presetId"];

/** Display/debug flags owned by the Arena scenario config. */
export interface ArenaDisplayFlags {
  manualControl: boolean;
  showHitboxes: boolean;
  showPaths: boolean;
}

/** Optional gear loadout attached strictly to the isolated Arena state. */
export interface ArenaGearLoadout {
  abilities?: readonly ActiveAbilityDefinition[];
  auraIds?: readonly AuraCatalogId[];
  auraModifiers?: readonly AuraModifier[];
  itemEffects?: readonly ItemPickupEffects[];
  meleeModifiers?: readonly MeleeModifier[];
  passives?: readonly PassiveDefinition[];
  rangedModifiers?: readonly ProjectileModifier[];
}

/** Optional simulated companion loadout spawned inside the Arena. */
export interface ArenaAllyLoadout {
  archetypeId: CompanionArchetypeId;
  buffKind?: CompanionBuffKind;
  modKeys?: readonly (keyof typeof COMPANION_MODIFIER_PRESETS)[];
  modifiers?: readonly CompanionModifier[];
  positionOffset?: GridPoint;
  statuses?: readonly MeleeStatusEffectId[];
}

/** Descriptor for a simulated co-op ally (always local, zero network writes). */
export interface SimulatedCoopAllyDescriptor {
  color: string;
  id: string;
  isSimulated: true;
  label: string;
  position: GridPoint;
  seatIndex: number;
}

/**
 * Arena combat rules forwarded to the combat lane resolver via `runtime.arenaRules`.
 * Matches the coordinator-approved E1/M1 contract.
 */
export interface ArenaCombatRules {
  damageResistance: number;
  forcedCrit: boolean;
  statusImmunities: readonly ExtendedStatusId[];
}

/** Full Arena scenario options extending frozen `ArenaScenarioConfig`. */
export interface ArenaScenarioOptions extends ArenaScenarioConfig {
  /** Overrides enemy attack blocking specifically for firing-squad drills. */
  allowFiringSquadAttacks?: boolean;
  /** Optional simulated companion loadouts. */
  allies?: readonly ArenaAllyLoadout[];
  /** Number of ticks between periodic checkpoints (bounded by `maxCheckpoints`). */
  checkpointIntervalTicks?: number;
  /** Display flags for hitboxes, paths, and manual control. */
  display?: Partial<ArenaDisplayFlags>;
  /** Fixed simulation timestep in seconds (independent of playback speed). */
  fixedDtSeconds?: number;
  /** Optional isolated gear loadout. */
  gear?: ArenaGearLoadout;
  /** Optional initial stack counts per pre-applied status. */
  initialStatusStacks?: Partial<Record<ExtendedStatusId, number>>;
  /** Maximum retained periodic checkpoints for bounded memory. */
  maxCheckpoints?: number;
  /** Maximum retained command/respawn log entries for bounded memory. */
  maxCommandLogEntries?: number;
  /** Maximum retained per-tick event buckets for bounded memory. */
  maxEventTicks?: number;
  /** Maximum retained status immunity block log entries for bounded memory. */
  maxImmunityBlocks?: number;
  /** Maximum total retained domain events across all ticks for bounded memory. */
  maxRecordedEvents?: number;
  /** Optional initial player facing direction. */
  playerFacing?: -1 | 1;
  /** Optional recipe cast automatically when `repeatCast` is triggered. */
  repeatCastRecipe?: PowerRecipe;
  /** Optional per-target or `"*"` default status immunities. */
  statusImmunities?: Partial<Record<string, readonly ExtendedStatusId[]>>;
  /** Optional default facing for spawned targets. */
  targetFacing?: -1 | 1;
  /** Optional per-target or `"*"` default damage resistances in `[-1, 1]` (`1` = immune). */
  targetResistances?: Partial<Record<string, number>>;
}

/** Pure immutable snapshot of Arena simulation state at one tick. */
export interface ArenaStateSnapshot {
  allEventsCount: number;
  gameplay: GameplayState;
  playerDamagePrevented: number;
  rngCalls: number;
  runtime: PowerLabRuntimeState;
  targetDamageTakenById: Record<string, number>;
  tick: number;
  wanderer: WandererState;
}

/** Periodic bounded checkpoint stored for deterministic seek/scrub replay. */
export interface ArenaCheckpoint {
  rngCalls: number;
  snapshot: ArenaStateSnapshot;
  tick: number;
}

/** Per-tick command log entry retained for exact replay. */
export interface ArenaCommandLogEntry {
  commands: WanderersCombatCommand[];
  tick: number;
}

/** Summary emitted by each `ArenaScenarioDriver` step or seek. */
export interface ArenaFrameView {
  arenaBounds: GridBounds;
  checkpointsRetained: number;
  currentTick: number;
  display: ArenaDisplayFlags;
  domainEvents: WanderersDomainEvent[];
  elapsedSeconds: number;
  gameplay: GameplayState;
  isPaused: boolean;
  isStopped: boolean;
  isVisible: boolean;
  maxRecordedTick: number;
  networkWrites: 0;
  playbackSpeed: ArenaPlaybackSpeed;
  playerDamagePrevented: number;
  presetId: ArenaPresetId;
  presetLabel: string;
  runtime: PowerLabRuntimeState;
  simulatedAllies: SimulatedCoopAllyDescriptor[];
  statusImmunityBlocks: Array<{
    enemyId: string;
    statusId: ExtendedStatusId;
    tick: number;
  }>;
  targetDamageTakenById: Record<string, number>;
  visualCues: PowerVisualCue[];
  wanderer: WandererState;
}

/** Result metadata describing one initialized Arena preset. */
export interface BuiltArenaPreset {
  bounds: GridBounds;
  description: string;
  gameplay: GameplayState;
  label: string;
  networkWrites: 0;
  presetId: ArenaPresetId;
  runtime: PowerLabRuntimeState;
  simulatedAllies: SimulatedCoopAllyDescriptor[];
  wanderer: WandererState;
}

// ============================================================================
// Reaction Bench Types
// ============================================================================

/** Target group presets supported by the interactive Reaction Bench. */
export type ReactionBenchTargetGroup =
  "custom" | "mixed-control" | "pair" | "single" | "triad";

/** Application order mode for two inputs on the Reaction Bench. */
export type ReactionBenchOrder = "a-then-b" | "b-then-a";

/** Playback mode for applying statuses/events in the Reaction Bench. */
export type ReactionBenchMode =
  "apply-individually" | "play-chain" | "step-first" | "step-second";

/** One target definition inside the Reaction Bench. */
export interface ReactionBenchTargetInput {
  damageResistance?: number;
  hasMarks?: boolean;
  hp?: number;
  id: string;
  immuneStatuses?: readonly ExtendedStatusId[];
  initialStatuses?: readonly ExtendedStatusId[];
  position: GridPoint;
}

/** Selectable operand in the Reaction Bench: any of the 28 statuses, `"mark"`, or a combat event. */
export type ReactionBenchInput =
  ExtendedStatusId | ReactionTriggerEvent | "mark";

/** Input request for `runReactionBench`. */
export interface ReactionBenchRequest {
  baseAttack?: number;
  customTargets?: readonly ReactionBenchTargetInput[];
  first: ReactionBenchInput;
  firstStacks?: number;
  mode?: ReactionBenchMode;
  order?: ReactionBenchOrder;
  second?: ReactionBenchInput;
  secondStacks?: number;
  targetGroup?: ReactionBenchTargetGroup;
}

/** Trace record for one step in the Reaction Bench sequence. */
export interface ReactionBenchStepTrace {
  appliedInput: ReactionBenchInput;
  blockedByImmunity: boolean;
  consumedIds: ExtendedStatusId[];
  damageDealt: number;
  grantedStatus?: ExtendedStatusId;
  remainingStatuses: ActiveExtendedStatus[];
  stepIndex: number;
  targetId: string;
  triggeredReactions: ResolvedReactionEffect[];
}

/** Requirement metadata explaining what a matching reaction requires. */
export interface ReactionBenchRequirement {
  consumePrimary: boolean;
  consumeSecondary: boolean;
  effectSummary: string;
  id: ElementalReactionId;
  label: string;
  missingRequirement?: string;
  primary: ExtendedStatusId | "mark";
  requiresEvent?: ReactionTriggerEvent;
  satisfied: boolean;
  secondary: ExtendedStatusId | ReactionTriggerEvent;
  symmetric: boolean;
}

/** Per-target final outcome returned by `runReactionBench`. */
export interface ReactionBenchTargetResult {
  blockedStatuses: ExtendedStatusId[];
  consumedStatuses: ExtendedStatusId[];
  damageResistance: number;
  finalHp: number;
  initialHp: number;
  remainingStatuses: ActiveExtendedStatus[];
  targetId: string;
  totalDamage: number;
}

/** Complete output returned by `runReactionBench`. */
export interface ReactionBenchResult {
  appliedOrder: ReactionBenchInput[];
  consumedStatuses: ExtendedStatusId[];
  immunityBlocks: Array<{ statusId: ExtendedStatusId; targetId: string }>;
  mode: ReactionBenchMode;
  requirements: ReactionBenchRequirement[];
  steps: ReactionBenchStepTrace[];
  targets: ReactionBenchTargetResult[];
  totalDamage: number;
  triggeredReactionIds: ElementalReactionId[];
}

// ============================================================================
// Field Combo Bench Types
// ============================================================================

/** Input request for `runFieldComboBench`. */
export interface FieldComboBenchRequest {
  action: ComboActionKind;
  actorId?: string;
  allies?: ReadonlyArray<{
    hp: number;
    id: string;
    maxHp: number;
    position: GridPoint;
  }>;
  baseDamage?: number;
  element: ComboFieldElement;
  position?: GridPoint;
  targets?: ReadonlyArray<{
    id: string;
    position: GridPoint;
    team?: "enemy" | "neutral" | "player";
  }>;
}

/** Result returned by `runFieldComboBench`. */
export interface FieldComboBenchResult extends FieldComboExecutionResult {
  fieldLabel: string;
  matrixOutcome: FieldComboOutcome;
}

// ============================================================================
// Panel Adapter Types
// ============================================================================

/** Pure adapter state passed to D3 arena & bench views without coupling React to sim math. */
export interface ArenaPanelAdapterState {
  currentFrame: number;
  display: ArenaDisplayFlags;
  events: readonly WanderersDomainEvent[];
  isPaused: boolean;
  metrics: PowerMetricsSummary;
  playbackSpeed: ArenaPlaybackSpeed;
  presetCatalog: ReadonlyArray<{
    description: string;
    id: ArenaPresetId;
    label: string;
  }>;
  reactionBenchDefaults: ReactionBenchRequest;
  scenario: ArenaScenarioConfig;
  simulatedAllies: readonly SimulatedCoopAllyDescriptor[];
  totalFrames: number;
}
