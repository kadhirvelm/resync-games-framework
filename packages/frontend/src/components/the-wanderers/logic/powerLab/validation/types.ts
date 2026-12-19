import type { PowerRecipe } from "@resync-game-framework/api";
import type { AuraModifier } from "../../auras";
import type { CompanionInstance } from "../../companions";
import type { GameplayState } from "../../gameplayLoop";
import type { MeleeModifier } from "../../meleeSkills";
import type { ProjectileModifier } from "../../rangedProjectiles";
import type { ExtendedStatusId } from "../../statusReactions";
import type { CompatibilityDiagnostic, CompiledPowerStats } from "../types";

/** Entry paths validated by the centralized Power Lab compatibility engine. */
export type ValidationEntryPath =
  "compile" | "equip" | "import" | "preset" | "search" | "ui";

/** Subset of `GameplayState` relevant to effective recipe validation and gear checks. */
export type ValidationGearContext = Pick<
  GameplayState,
  | "auraModifiers"
  | "companions"
  | "cooldownRefundRules"
  | "meleeModifiers"
  | "passives"
  | "passiveTriggers"
  | "rangedModifiers"
>;

/** Subset of `GameplayState` needed for effective stat breakdown compilation. */
export type StatBreakdownGameplayContext = Pick<
  GameplayState,
  "affinityPath" | "meleeModifiers" | "passives" | "rangedModifiers" | "stats"
>;

/** Actionable 1-click fix metadata for an unmet prerequisite diagnostic. */
export interface PrerequisiteFixOption {
  autoFixFeatureId: string;
  label: string;
  reason: string;
  safe: boolean;
  targetFeatureId: string;
  unsafeReason?: string;
}

/** Structured compatibility report returned across every entry path. */
export interface ValidationReport {
  autoFixes: PrerequisiteFixOption[];
  blockingDiagnostics: CompatibilityDiagnostic[];
  canApply: boolean;
  canEquip: boolean;
  compatibleDiagnostics: CompatibilityDiagnostic[];
  diagnostics: CompatibilityDiagnostic[];
  effectiveRecipe: PowerRecipe;
  entryPath: ValidationEntryPath;
  envelopeErrors: string[];
  gearFeatureIds: string[];
  gearTags: string[];
  incompatibleDiagnostics: CompatibilityDiagnostic[];
  requiresDiagnostics: CompatibilityDiagnostic[];
  situationalDiagnostics: CompatibilityDiagnostic[];
  status: "blocked" | "compatible" | "situational";
  synergyDiagnostics: CompatibilityDiagnostic[];
}

/** Result of checking whether a single candidate feature can be added/toggled. */
export interface NodeCompatibilityCheck {
  allowed: boolean;
  autoFix?: PrerequisiteFixOption;
  diagnostics: CompatibilityDiagnostic[];
  featureId: string;
  kind: CompatibilityDiagnostic["kind"];
  reason: string;
}

/** One resolved layer inside `EffectiveStatBreakdown`. */
export interface StatBreakdownLayer {
  cooldownSeconds: number;
  critChance: number;
  critChanceDelta: number;
  critMultiplier: number;
  critMultiplierDelta: number;
  damage: number;
  damageDelta: number;
  effectiveRange: number;
  id: string;
  label: string;
  manaCost: number;
  notes: string[];
  projectileSpeed: number;
  radius: number;
  rangeDelta: number;
  shotCount: number;
  shotCountDelta: number;
  source: "affinity" | "base" | "delivery" | "gear" | "node";
}

/** Complete effective stat compilation breakdown in documented contract order. */
export interface EffectiveStatBreakdown {
  compiled: CompiledPowerStats;
  effective: {
    cooldownSeconds: number;
    critChance: number;
    critMultiplier: number;
    damage: number;
    effectiveRange: number;
    manaCost: number;
    maxCharges: number;
    orderedImpactStatuses: ExtendedStatusId[];
    projectileSpeed: number;
    providesTags: string[];
    radius: number;
    shotCount: number;
  };
  layers: StatBreakdownLayer[];
}

/** One stale selection detected when revalidating a saved draft against new gear. */
export interface StaleDraftIssue {
  autoFixFeatureId?: string;
  category:
    | "aura-status"
    | "companion"
    | "item-cooldown-loop"
    | "item-melee"
    | "item-passive"
    | "item-ranged"
    | "item-trigger"
    | "melee"
    | "melee-behavior"
    | "melee-status"
    | "ranged"
    | "ranged-status";
  featureId: string;
  key: string;
  kind: CompatibilityDiagnostic["kind"];
  message: string;
  removable: boolean;
}

/** Summary returned by `revalidateDraftAgainstLoadout`. */
export interface DraftRevalidationResult {
  canApply: boolean;
  isStale: boolean;
  issues: StaleDraftIssue[];
  report: ValidationReport;
}

/** Normalized metadata extracted from equipped gear for validation. */
export interface ExtractedGearInfo {
  auraModifiers: readonly AuraModifier[];
  companions: readonly CompanionInstance[];
  featureIds: string[];
  hasRangedCompanion: boolean;
  labelsByFeatureId: Record<string, string>;
  meleeModifiers: readonly MeleeModifier[];
  rangedModifiers: readonly ProjectileModifier[];
  tags: string[];
}
