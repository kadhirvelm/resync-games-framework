import type { AffinityPath } from "../../data/regionContent";
import type { MovementMechanicKind } from "../movementMechanics";
import type {
  WeaponBaseFamily,
  WeaponGemCut,
  WeaponGemRarity,
} from "../weaponGems/types";

/** Top-level category tabs inside the Wanderer's Compendium. */
export type CompendiumCategory =
  "weapons" | "gems" | "evolutions" | "enemies" | "relics";

/** Ordered list of Compendium category tabs. */
export const COMPENDIUM_CATEGORIES: readonly CompendiumCategory[] = [
  "weapons",
  "gems",
  "evolutions",
  "enemies",
  "relics",
] as const;

/**
 * Three-tier discovery state modeled after Slotbound, Enter the Gungeon, and Hades:
 * - `"unseen"` — Never encountered; renders as a category-tinted `?` mystery slot.
 * - `"seen"` — Sighted in the world or glimpsed in an evolution/loot choice; renders as a flat silhouette.
 * - `"recorded"` — Collected, crafted, evolved into, or defeated; renders full color art and field guide details.
 */
export type CompendiumDiscoveryState = "unseen" | "seen" | "recorded";

/** Persisted per-entry discovery record stored inside a save slot's `metaFlags`. */
export interface CompendiumEntryProgress {
  /** Times collected, socketed, evolved into, or defeated (`>= 1` when `"recorded"`). */
  count: number;
  /** ISO timestamp when this entry was first fully recorded. */
  firstRecordedAt?: string;
  /** ISO timestamp when this entry was first sighted. */
  firstSeenAt?: string;
  /** Times sighted/encountered in the world. */
  seenCount: number;
  /** Highest discovery state reached (`"seen"` never overwrites `"recorded"`). */
  state: "seen" | "recorded";
  /** Whether the player has not yet inspected this newly discovered/updated entry. */
  unviewed?: boolean;
}

/** Root persisted Compendium state stored per save slot. */
export interface CompendiumState {
  entries: Record<string, CompendiumEntryProgress>;
  schemaVersion: 1;
}

/** Enemy tier classification inside the Compendium bestiary. */
export type CompendiumEnemyTier = "regular" | "alpha" | "boss";

/** Tower floor / habitat classification for bestiary entries. */
export type CompendiumFloorKey = "floor-1" | "floor-2" | "floor-3" | "floor-4";

/** Weapon-specific metadata for a Compendium entry. */
export interface CompendiumWeaponDetail {
  baseCooldown: number;
  baseId: string;
  baseManaCost: number;
  family: WeaponBaseFamily;
  familyLabel: string;
  rarity: WeaponGemRarity;
  tagline: string;
}

/** Gem-specific metadata for a Compendium entry. */
export interface CompendiumGemDetail {
  compatibleFamilies: readonly WeaponBaseFamily[];
  cut: WeaponGemCut;
  family: WeaponBaseFamily | "universal";
  gemId: string;
  rarity: WeaponGemRarity;
  reactionHint?: string;
  tagline: string;
}

/** Evolution-specific metadata for a Compendium entry (3 → 9 → 27 lineage tree). */
export interface CompendiumEvolutionDetail {
  affinity: AffinityPath;
  archetypeLabel?: string;
  childIds: readonly string[];
  classAbilityCombo: string;
  classAbilityDescription: string;
  classAbilityIconUrl: string;
  classAbilityName: string;
  formId?: string;
  mechanicalNote: string;
  movementCombo?: string;
  movementDescription?: string;
  movementMechanic?: MovementMechanicKind;
  movementName?: string;
  parentId: string | null;
  perks: readonly { kind: "buff" | "tradeoff"; label: string }[];
  statSummary: readonly string[];
  tagline: string;
  tier: 1 | 2 | 3;
  unlockLevel: 10 | 20 | 30;
}

/** Enemy / Boss-specific metadata for a Compendium bestiary entry. */
export interface CompendiumEnemyDetail {
  enemyTier: CompendiumEnemyTier;
  floorKey: CompendiumFloorKey;
  floorLabel: string;
  masteryThreshold: number;
  roleLabel: string;
  subtitle?: string;
  veteranNote: string;
}

/** Relic-specific metadata for a Compendium entry. */
export interface CompendiumRelicDetail {
  attackBonus: number;
  flavor: string;
  maxHealthBonus: number;
  moveSpeedBonus: number;
  rarity: "common" | "rare" | "relic";
  relicId: string;
  shortTag: string;
}

/** Unified catalog definition for one browsable entry in the Compendium. */
export interface CompendiumCatalogEntry {
  accentBg: string;
  accentColor: string;
  category: CompendiumCategory;
  /** Full mechanics / field guide description shown once `"recorded"`. */
  description: string;
  /** Category-specific detail payload. */
  enemy?: CompendiumEnemyDetail;
  evolution?: CompendiumEvolutionDetail;
  /** Sub-group filter key (e.g. `"melee"`, `"ember"`, `"floor-1"`, `"boss"`). */
  filterGroup: string;
  gem?: CompendiumGemDetail;
  /** Stable unique Compendium ID (e.g. `"weapon:melee:sword"`, `"evo:ember-titan"`). */
  id: string;
  /** Optional portrait or icon URL used for full art (`"recorded"`) and silhouette (`"seen"`). */
  imageUrl?: string;
  /** Non-spoiler hint shown when `"unseen"` to communicate world depth without spoiling identity. */
  mysteryHint: string;
  /** Canonical display name (hidden as `"???"` while `"unseen"` or `"seen"`). */
  name: string;
  relic?: CompendiumRelicDetail;
  /** Short non-spoiler hint shown when `"seen"` explaining how to record the full entry. */
  seenHint: string;
  /** Short secondary label shown under the title once `"recorded"`. */
  subtitle: string;
  weapon?: CompendiumWeaponDetail;
}

/** Per-category completion counters. */
export interface CompendiumCategorySummary {
  category: CompendiumCategory;
  percent: number;
  recorded: number;
  seen: number;
  total: number;
  unviewed: number;
}

/** Overall + per-category Compendium completion summary. */
export interface CompendiumProgressSummary {
  byCategory: Record<CompendiumCategory, CompendiumCategorySummary>;
  percent: number;
  recorded: number;
  seen: number;
  total: number;
  unviewed: number;
}
