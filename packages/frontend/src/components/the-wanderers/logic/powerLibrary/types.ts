import type { PowerEffectNode, PowerRecipe } from "@resync-game-framework/api";
import type { ItemDefinition } from "../../data/regionContent";
import type { KeyValueStorageLike, PowerNodeRegistry } from "../powerLab";
import type {
  ArenaScenarioConfig,
  SavedPowerBuildEntry,
} from "../powerLab/types";

/** Canonical localStorage key for the versioned Power Library store. */
export const POWER_LIBRARY_STORAGE_KEY =
  "resync:the-wanderers:power-library:v1";

/** Current schema version for the persisted Power Library envelope & bundles. */
export const POWER_LIBRARY_SCHEMA_VERSION = 1 as const;

/** Maximum revision snapshots retained per saved build entry. */
export const POWER_LIBRARY_MAX_REVISIONS = 20 as const;

/** Maximum undo/redo history entries retained for active draft editing. */
export const POWER_LIBRARY_MAX_HISTORY = 50 as const;

/** Maximum entries retained in the recent tests ring buffer. */
export const POWER_LIBRARY_MAX_RECENT_TESTS = 25 as const;

/** Maximum sibling nodes allowed at any single level of an effect tree. */
export const POWER_LIBRARY_MAX_FANOUT = 32 as const;

/** Maximum total effect nodes allowed in a single recipe or subtree. */
export const POWER_LIBRARY_MAX_TOTAL_NODES = 128 as const;

/** Maximum nesting depth allowed for composable boolean trigger predicates. */
export const POWER_LIBRARY_MAX_PREDICATE_DEPTH = 4 as const;

/** Maximum allowed character length for identifiers. */
export const POWER_LIBRARY_MAX_ID_LENGTH = 128 as const;

/** Maximum allowed character length for free-text metadata strings. */
export const POWER_LIBRARY_MAX_STRING_LENGTH = 512 as const;

/** Maximum allowed parameter keys on a single effect node. */
export const POWER_LIBRARY_MAX_PARAMS_PER_NODE = 32 as const;

/** Maximum allowed tags on a recipe, subtree, item, or loadout. */
export const POWER_LIBRARY_MAX_TAGS = 32 as const;

/** Maximum allowed saved entries per collection inside an imported bundle. */
export const POWER_LIBRARY_MAX_BUNDLE_ENTRIES = 100 as const;

/** Maximum allowed object nesting depth during raw JSON safety scanning. */
export const POWER_LIBRARY_MAX_RAW_DEPTH = 16 as const;

/** Reusable, JSON-safe saved effect node subtree entry. */
export interface SavedPowerSubtreeEntry {
  createdAtIso: string;
  description: string;
  favorite: boolean;
  id: string;
  name: string;
  nodes: PowerEffectNode[];
  tags: string[];
  updatedAtIso: string;
}

/** JSON-safe saved item definition with an optional reference to an item recipe. */
export interface SavedItemDefinitionEntry {
  createdAtIso: string;
  favorite: boolean;
  id: string;
  item: ItemDefinition;
  linkedRecipeId?: string;
  tags: string[];
  updatedAtIso: string;
}

/** JSON-safe saved scenario preset and seed configuration. */
export interface SavedScenarioEntry {
  config: ArenaScenarioConfig;
  createdAtIso: string;
  description: string;
  favorite: boolean;
  id: string;
  name: string;
  updatedAtIso: string;
}

/** JSON-safe saved build loadout referencing recipes, items, and a scenario. */
export interface SavedLoadoutEntry {
  auraRecipeIds: string[];
  createdAtIso: string;
  description: string;
  favorite: boolean;
  id: string;
  itemIds: string[];
  name: string;
  passiveRecipeIds: string[];
  scenarioId?: string;
  seed: number;
  slotRecipeIds: [string | null, string | null, string | null];
  tags: string[];
  updatedAtIso: string;
}

/** Ring-buffer record summarizing one recent Power Lab test execution. */
export interface RecentTestRecord {
  id: string;
  measuredDps?: number;
  measuredTotalDamage?: number;
  recipeId: string;
  recipeName: string;
  scenarioPresetId: ArenaScenarioConfig["presetId"];
  scenarioSeed: number;
  testedAtIso: string;
}

/** Undo/redo snapshot for the active draft (strictly separated from run state). */
export interface DraftHistorySnapshot {
  label: string;
  recipe: PowerRecipe;
  savedAtIso: string;
}

/** Bounded undo/redo stack state for active draft edits. */
export interface PowerDraftHistoryState {
  limit: number;
  past: DraftHistorySnapshot[];
  present: DraftHistorySnapshot | null;
  future: DraftHistorySnapshot[];
}

/** Versioned persisted payload stored locally for the Power Library. */
export interface PowerLibraryPersistedPayload {
  activeDraft: PowerRecipe | null;
  defaultSeed: number;
  items: SavedItemDefinitionEntry[];
  loadouts: SavedLoadoutEntry[];
  recentTests: RecentTestRecord[];
  recipes: SavedPowerBuildEntry[];
  scenarios: SavedScenarioEntry[];
  schemaVersion: typeof POWER_LIBRARY_SCHEMA_VERSION;
  subtrees: SavedPowerSubtreeEntry[];
  updatedAtIso: string;
}

/** Portable JSON interchange bundle for importing/exporting library state. */
export interface PowerLibraryBundle {
  defaultSeed: number;
  exportedAtIso: string;
  items: SavedItemDefinitionEntry[];
  kind: "power-library-bundle";
  loadouts: SavedLoadoutEntry[];
  recentTests: RecentTestRecord[];
  recipes: SavedPowerBuildEntry[];
  scenarios: SavedScenarioEntry[];
  schemaVersion: typeof POWER_LIBRARY_SCHEMA_VERSION;
  subtrees: SavedPowerSubtreeEntry[];
}

/** Storage health status reported by `PowerLibraryStore`. */
export type PowerLibraryStorageStatus =
  "corrupted" | "migrated" | "ready" | "unavailable";

/** Failure codes returned by store operations and validators. */
export type PowerLibraryErrorCode =
  | "INVALID_DATA"
  | "NOT_FOUND"
  | "QUOTA_EXCEEDED"
  | "REFERENCE_ERROR"
  | "STORAGE_UNAVAILABLE"
  | "STORAGE_WRITE_FAILED"
  | "UNSUPPORTED_VERSION"
  | "VALIDATION_FAILED";

/** Discriminated result type returned by store mutations and imports. */
export type PowerLibraryResult<T> =
  | { data: T; ok: true; warnings?: string[] }
  | { code: PowerLibraryErrorCode; errors: string[]; ok: false };

/** Validation options controlling strictness and the injected registry seam. */
export interface PowerLibraryValidationOptions {
  /** Maximum serialized UTF-8 byte size permitted (defaults to `POWER_MAX_IMPORT_BYTES`). */
  maxBytes?: number;
  /** Maximum effect tree depth (defaults to `POWER_MAX_NODE_DEPTH`). */
  maxDepth?: number;
  /** Maximum sibling effect nodes per array (defaults to `POWER_LIBRARY_MAX_FANOUT`). */
  maxFanOut?: number;
  /** Maximum total effect nodes allowed (defaults to `POWER_LIBRARY_MAX_TOTAL_NODES`). */
  maxTotalNodes?: number;
  /** Optional injected feature registry for validating `featureId` and parameter bounds. */
  registry?: PowerNodeRegistry;
  /** When true, also reject registered nodes lacking executable runtime handlers. */
  requireExecutableNodes?: boolean;
  /** When true, skip parameter range enforcement against descriptor specs. */
  skipParameterBounds?: boolean;
}

/** Constructor options for `PowerLibraryStore`. */
export interface PowerLibraryStoreOptions {
  /** Optional initial active draft recipe when storage has none. */
  initialDraft?: PowerRecipe | null;
  /** Optional initial default seed (defaults to `42`). */
  initialSeed?: number;
  /** Legacy key checked for v0 array migration (defaults to `POWER_LAB_STORAGE_KEY`). */
  legacyStorageKey?: string;
  /** Optional clock provider for deterministic tests. */
  now?: () => string;
  /** Injected `PowerNodeRegistry` seam for fail-closed node validation. */
  registry?: PowerNodeRegistry;
  /** Optional `localStorage`-compatible adapter; `null` forces in-memory mode. */
  storage?: KeyValueStorageLike | null;
  /** Primary versioned storage key (defaults to `POWER_LIBRARY_STORAGE_KEY`). */
  storageKey?: string;
}

/** Read-only diagnostic summary of a field change between two recipes. */
export interface RecipeFieldDiff {
  field: string;
  left: unknown;
  numericDelta?: number;
  right: unknown;
  section:
    | "activation"
    | "costs"
    | "geometry"
    | "meta"
    | "presentation"
    | "targeting";
}

/** Status of an effect node when diffing two recipes by `nodeId`. */
export type RecipeNodeDiffKind =
  "added" | "modified" | "removed" | "reordered" | "unchanged";

/** Field-level change inside one matched effect node. */
export interface RecipeNodePropertyChange {
  field: string;
  left: unknown;
  numericDelta?: number;
  right: unknown;
}

/** Diff entry for one effect node identified by `nodeId` and tree path. */
export interface RecipeNodeDiff {
  changes: RecipeNodePropertyChange[];
  depth: number;
  featureId: string;
  kind: RecipeNodeDiffKind;
  leftIndex: number | null;
  nodeId: string;
  parentNodeId: string | null;
  rightIndex: number | null;
}

/** Complete structured diff between a left (baseline) and right (candidate) recipe. */
export interface PowerRecipeDiff {
  changedFieldCount: number;
  fieldDiffs: RecipeFieldDiff[];
  hasDifferences: boolean;
  leftId: string;
  leftName: string;
  nodeDiffs: RecipeNodeDiff[];
  nodeSummary: {
    added: number;
    modified: number;
    removed: number;
    reordered: number;
    unchanged: number;
  };
  rightId: string;
  rightName: string;
}

/** Formatted row optimized for side-by-side D4 UI comparison tables. */
export interface SideBySideComparisonRow {
  changed: boolean;
  deltaLabel?: string;
  group: string;
  label: string;
  leftValue: string;
  rightValue: string;
}

/** Structured side-by-side comparison payload for two recipes. */
export interface PowerRecipeComparison {
  diff: PowerRecipeDiff;
  rows: SideBySideComparisonRow[];
  summary: string;
}

/** Error returned when validating untrusted JSON payloads. */
export type LibraryValidationResult<T> =
  | { ok: true; value: T }
  | { code: PowerLibraryErrorCode; errors: string[]; ok: false };

/** In-memory state snapshot exposed by `PowerLibraryStore.getSnapshot()`. */
export interface PowerLibrarySnapshot {
  activeDraft: PowerRecipe | null;
  canRedo: boolean;
  canUndo: boolean;
  defaultSeed: number;
  history: PowerDraftHistoryState;
  items: SavedItemDefinitionEntry[];
  loadouts: SavedLoadoutEntry[];
  recentTests: RecentTestRecord[];
  recipes: SavedPowerBuildEntry[];
  scenarios: SavedScenarioEntry[];
  schemaVersion: typeof POWER_LIBRARY_SCHEMA_VERSION;
  storageStatus: PowerLibraryStorageStatus;
  subtrees: SavedPowerSubtreeEntry[];
  warnings: string[];
}

/** Mode controlling how an imported library bundle merges with existing entries. */
export type LibraryBundleImportMode = "merge" | "replace";

/** Options for importing a library bundle into `PowerLibraryStore`. */
export interface LibraryBundleImportOptions
  extends PowerLibraryValidationOptions {
  /** Merge by ID (default) or replace all saved library collections atomically. */
  mode?: LibraryBundleImportMode;
}

/** Options for saving a recipe into `PowerLibraryStore`. */
export interface SaveRecipeCommandOptions {
  favorite?: boolean;
  id?: string;
  name?: string;
  scenarioSeed?: number;
}
