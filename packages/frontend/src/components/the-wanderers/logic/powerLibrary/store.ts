import type { PowerEffectNode, PowerRecipe } from "@resync-game-framework/api";
import type { ItemDefinition } from "../../data/regionContent";
import {
  createDefaultPowerRegistry,
  type PowerNodeRegistry,
} from "../powerLab/registry";
import {
  type KeyValueStorageLike,
  POWER_LAB_STORAGE_KEY,
} from "../powerLab/storage";
import type {
  ArenaScenarioConfig,
  SavedPowerBuildEntry,
} from "../powerLab/types";
import { compareRecipesSideBySide } from "./diff";
import {
  exportLibraryBundleJson,
  exportRecipeJson,
  exportSubtreeJson,
  importLibraryBundleJson,
  importRecipeJson,
  importSubtreeJson,
} from "./interchange";
import {
  createEmptyLibraryPayload,
  migrateLibraryStoragePayload,
} from "./migrations";
import {
  type DraftHistorySnapshot,
  type LibraryBundleImportOptions,
  POWER_LIBRARY_MAX_HISTORY,
  POWER_LIBRARY_MAX_RECENT_TESTS,
  POWER_LIBRARY_MAX_REVISIONS,
  POWER_LIBRARY_SCHEMA_VERSION,
  POWER_LIBRARY_STORAGE_KEY,
  type PowerDraftHistoryState,
  type PowerLibraryBundle,
  type PowerLibraryPersistedPayload,
  type PowerLibraryResult,
  type PowerLibrarySnapshot,
  type PowerLibraryStorageStatus,
  type PowerLibraryStoreOptions,
  type PowerLibraryValidationOptions,
  type PowerRecipeComparison,
  type RecentTestRecord,
  type SavedItemDefinitionEntry,
  type SavedLoadoutEntry,
  type SavedPowerSubtreeEntry,
  type SavedScenarioEntry,
  type SaveRecipeCommandOptions,
} from "./types";
import {
  cloneJsonSafe,
  validateArenaScenarioConfig,
  validateItemDefinition,
  validatePowerEffectSubtree,
  validateUntrustedPowerRecipe,
} from "./validation";

function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const candidate = err as {
    code?: unknown;
    message?: unknown;
    name?: unknown;
  };
  if (
    candidate.name === "QuotaExceededError" ||
    candidate.name === "NS_ERROR_DOM_QUOTA_REACHED"
  ) {
    return true;
  }
  if (candidate.code === 22 || candidate.code === 1014) {
    return true;
  }
  if (
    typeof candidate.message === "string" &&
    /quota/i.test(candidate.message)
  ) {
    return true;
  }
  return false;
}

function resolveBrowserStorage(): KeyValueStorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

function makeUniqueCopyId(
  baseId: string,
  existingIds: ReadonlySet<string>,
): string {
  const sanitized =
    baseId.replace(/[^A-Za-z0-9._:-]/g, "-").slice(0, 112) || "entry";
  let candidate = `${sanitized}-copy`;
  let counter = 2;
  while (existingIds.has(candidate)) {
    candidate = `${sanitized}-copy-${counter}`;
    counter += 1;
  }
  return candidate;
}

function sanitizeIdFragment(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._:-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned.slice(0, 96) || "item";
}

/**
 * Versioned local-first library store for The Wanderers Power Lab.
 * Manages saved `PowerRecipe` builds, reusable effect subtrees, JSON-safe item
 * definitions, loadouts, scenario settings, deterministic seeds, recent tests,
 * bounded draft undo/redo history, revisions, and fail-closed JSON interchange.
 *
 * Keeps editor drafts strictly separated from live run state and never
 * serializes refs, functions, media buffers, credentials, or transient actors.
 */
export class PowerLibraryStore {
  private readonly storage: KeyValueStorageLike | null;
  private readonly storageKey: string;
  private readonly legacyStorageKey: string;
  private readonly registry: PowerNodeRegistry;
  private readonly now: () => string;

  private payload: PowerLibraryPersistedPayload;
  private history: PowerDraftHistoryState;
  private storageStatus: PowerLibraryStorageStatus;
  private warnings: string[];
  private sequenceCounter = 1;

  /**
   * Creates and initializes a `PowerLibraryStore` from local storage (if available).
   * @param options - Optional storage adapter, registry seam, keys, seed, and clock
   */
  constructor(options: PowerLibraryStoreOptions = {}) {
    this.storage =
      options.storage === undefined ? resolveBrowserStorage() : options.storage;
    this.storageKey = options.storageKey ?? POWER_LIBRARY_STORAGE_KEY;
    this.legacyStorageKey = options.legacyStorageKey ?? POWER_LAB_STORAGE_KEY;
    this.registry = options.registry ?? createDefaultPowerRegistry();
    this.now = options.now ?? (() => new Date().toISOString());

    const nowIso = this.now();
    this.payload = createEmptyLibraryPayload(options.initialSeed ?? 42, nowIso);
    this.history = {
      future: [],
      limit: POWER_LIBRARY_MAX_HISTORY,
      past: [],
      present: null,
    };
    this.storageStatus = this.storage ? "ready" : "unavailable";
    this.warnings = this.storage
      ? []
      : ["Local storage is unavailable; operating in memory-only mode."];

    this.loadFromStorage(options.initialSeed ?? 42, nowIso);

    if (!this.payload.activeDraft && options.initialDraft) {
      const checked = validateUntrustedPowerRecipe(options.initialDraft, {
        registry: this.registry,
      });
      if (checked.ok) {
        this.payload.activeDraft = cloneJsonSafe(checked.value);
        this.history.present = {
          label: "Initial draft",
          recipe: cloneJsonSafe(checked.value),
          savedAtIso: nowIso,
        };
      } else {
        this.warnings.push(
          `Ignored invalid initialDraft: ${checked.errors.join(" ")}`,
        );
      }
    } else if (this.payload.activeDraft) {
      this.history.present = {
        label: "Loaded draft",
        recipe: cloneJsonSafe(this.payload.activeDraft),
        savedAtIso: this.payload.updatedAtIso,
      };
    }
  }

  private loadFromStorage(defaultSeed: number, nowIso: string): void {
    if (!this.storage) return;

    let rawPrimary: string | null = null;
    try {
      rawPrimary = this.storage.getItem(this.storageKey);
    } catch (err) {
      this.storageStatus = "unavailable";
      this.warnings = [
        err instanceof Error
          ? `Local storage read failed: ${err.message}`
          : "Local storage is unavailable.",
      ];
      return;
    }

    if (rawPrimary !== null) {
      const migrated = migrateLibraryStoragePayload(rawPrimary, {
        defaultSeed,
        nowIso,
        registry: this.registry,
      });
      this.payload = migrated.payload;
      this.storageStatus = migrated.status;
      this.warnings = migrated.warnings;
      return;
    }

    if (this.legacyStorageKey === this.storageKey) return;

    try {
      const rawLegacy = this.storage.getItem(this.legacyStorageKey);
      if (!rawLegacy) return;
      const migrated = migrateLibraryStoragePayload(rawLegacy, {
        defaultSeed,
        nowIso,
        registry: this.registry,
      });
      if (migrated.status === "migrated") {
        this.payload = migrated.payload;
        this.storageStatus = "migrated";
        this.warnings = migrated.warnings;
      }
    } catch {
      // Legacy read failure is non-fatal; keep clean empty v1 store.
    }
  }

  private commitPayload(
    nextPayload: PowerLibraryPersistedPayload,
    nextHistory?: PowerDraftHistoryState,
  ): PowerLibraryResult<void> {
    if (!this.storage) {
      this.payload = nextPayload;
      if (nextHistory) this.history = nextHistory;
      return {
        data: undefined,
        ok: true,
        warnings: [
          "Local storage is unavailable; changes are kept in memory only.",
        ],
      };
    }

    const serialized = JSON.stringify(nextPayload);
    try {
      this.storage.setItem(this.storageKey, serialized);
    } catch (err) {
      if (isQuotaExceededError(err)) {
        return {
          code: "QUOTA_EXCEEDED",
          errors: [
            err instanceof Error
              ? err.message
              : "Storage quota exceeded. Existing library and active build were left unchanged.",
          ],
          ok: false,
        };
      }
      return {
        code: "STORAGE_WRITE_FAILED",
        errors: [
          err instanceof Error
            ? err.message
            : "Failed to persist Power Library to local storage.",
        ],
        ok: false,
      };
    }

    this.payload = nextPayload;
    if (nextHistory) this.history = nextHistory;
    this.storageStatus = "ready";
    return { data: undefined, ok: true };
  }

  private nextGeneratedId(prefix: string): string {
    const id = `${prefix}-${this.sequenceCounter}`;
    this.sequenceCounter += 1;
    return id;
  }

  /**
   * Returns a defensive deep-cloned snapshot of the entire library state.
   * @returns Cloned `PowerLibrarySnapshot`
   */
  public getSnapshot(): PowerLibrarySnapshot {
    return {
      activeDraft: this.payload.activeDraft
        ? cloneJsonSafe(this.payload.activeDraft)
        : null,
      canRedo: this.history.future.length > 0,
      canUndo: this.history.past.length > 0,
      defaultSeed: this.payload.defaultSeed,
      history: cloneJsonSafe(this.history),
      items: cloneJsonSafe(this.payload.items),
      loadouts: cloneJsonSafe(this.payload.loadouts),
      recentTests: cloneJsonSafe(this.payload.recentTests),
      recipes: cloneJsonSafe(this.payload.recipes),
      scenarios: cloneJsonSafe(this.payload.scenarios),
      schemaVersion: POWER_LIBRARY_SCHEMA_VERSION,
      storageStatus: this.storageStatus,
      subtrees: cloneJsonSafe(this.payload.subtrees),
      warnings: [...this.warnings],
    };
  }

  /** Returns the current storage health status. */
  public getStorageStatus(): PowerLibraryStorageStatus {
    return this.storageStatus;
  }

  /** Returns accumulated non-fatal migration or storage warnings. */
  public getWarnings(): string[] {
    return [...this.warnings];
  }

  // ==========================================================================
  // Active Draft & Bounded Undo/Redo History (Separate from Run State)
  // ==========================================================================

  /** Returns a clone of the current active draft recipe, if any. */
  public getActiveDraft(): PowerRecipe | null {
    return this.payload.activeDraft
      ? cloneJsonSafe(this.payload.activeDraft)
      : null;
  }

  /**
   * Validates and updates the active draft, pushing the prior draft onto the
   * bounded undo stack and clearing redo history. Leaves state untouched if
   * validation or storage quota fails.
   *
   * @param recipe - Next draft `PowerRecipe`
   * @param label - Optional human-readable edit label
   * @returns Stored draft clone or fail-closed error
   */
  public setActiveDraft(
    recipe: PowerRecipe,
    label = "Edit draft",
  ): PowerLibraryResult<PowerRecipe> {
    const checked = validateUntrustedPowerRecipe(recipe, {
      registry: this.registry,
    });
    if (!checked.ok) {
      return checked;
    }

    const nowIso = this.now();
    const nextSnapshot: DraftHistorySnapshot = {
      label,
      recipe: cloneJsonSafe(checked.value),
      savedAtIso: nowIso,
    };

    const nextPast = this.history.present
      ? [...this.history.past, this.history.present].slice(-this.history.limit)
      : [...this.history.past];

    const nextHistory: PowerDraftHistoryState = {
      future: [],
      limit: this.history.limit,
      past: nextPast,
      present: nextSnapshot,
    };
    const nextPayload: PowerLibraryPersistedPayload = {
      ...this.payload,
      activeDraft: cloneJsonSafe(checked.value),
      updatedAtIso: nowIso,
    };

    const committed = this.commitPayload(nextPayload, nextHistory);
    if (!committed.ok) return committed;
    return {
      data: cloneJsonSafe(checked.value),
      ok: true,
      warnings: committed.warnings,
    };
  }

  /** Returns true when an undo step is available on the draft history stack. */
  public canUndo(): boolean {
    return this.history.past.length > 0;
  }

  /** Returns true when a redo step is available on the draft history stack. */
  public canRedo(): boolean {
    return this.history.future.length > 0;
  }

  /**
   * Steps the active draft backward by one snapshot in the undo stack.
   * @returns Restored draft recipe or error if stack is empty
   */
  public undo(): PowerLibraryResult<PowerRecipe> {
    if (this.history.past.length === 0) {
      return {
        code: "NOT_FOUND",
        errors: ["Nothing to undo."],
        ok: false,
      };
    }

    const prevSnapshot = this.history.past[this.history.past.length - 1];
    if (!prevSnapshot) {
      return { code: "NOT_FOUND", errors: ["Nothing to undo."], ok: false };
    }

    const nextPast = this.history.past.slice(0, -1);
    const nextFuture = this.history.present
      ? [this.history.present, ...this.history.future].slice(
          0,
          this.history.limit,
        )
      : [...this.history.future];

    const nextHistory: PowerDraftHistoryState = {
      future: nextFuture,
      limit: this.history.limit,
      past: nextPast,
      present: cloneJsonSafe(prevSnapshot),
    };
    const nextPayload: PowerLibraryPersistedPayload = {
      ...this.payload,
      activeDraft: cloneJsonSafe(prevSnapshot.recipe),
      updatedAtIso: this.now(),
    };

    const committed = this.commitPayload(nextPayload, nextHistory);
    if (!committed.ok) return committed;
    return {
      data: cloneJsonSafe(prevSnapshot.recipe),
      ok: true,
      warnings: committed.warnings,
    };
  }

  /**
   * Steps the active draft forward by one snapshot in the redo stack.
   * @returns Restored draft recipe or error if redo stack is empty
   */
  public redo(): PowerLibraryResult<PowerRecipe> {
    if (this.history.future.length === 0) {
      return {
        code: "NOT_FOUND",
        errors: ["Nothing to redo."],
        ok: false,
      };
    }

    const nextSnapshot = this.history.future[0];
    if (!nextSnapshot) {
      return { code: "NOT_FOUND", errors: ["Nothing to redo."], ok: false };
    }

    const nextFuture = this.history.future.slice(1);
    const nextPast = this.history.present
      ? [...this.history.past, this.history.present].slice(-this.history.limit)
      : [...this.history.past];

    const nextHistory: PowerDraftHistoryState = {
      future: nextFuture,
      limit: this.history.limit,
      past: nextPast,
      present: cloneJsonSafe(nextSnapshot),
    };
    const nextPayload: PowerLibraryPersistedPayload = {
      ...this.payload,
      activeDraft: cloneJsonSafe(nextSnapshot.recipe),
      updatedAtIso: this.now(),
    };

    const committed = this.commitPayload(nextPayload, nextHistory);
    if (!committed.ok) return committed;
    return {
      data: cloneJsonSafe(nextSnapshot.recipe),
      ok: true,
      warnings: committed.warnings,
    };
  }

  /** Clears undo/redo history while retaining the current active draft. */
  public clearHistory(): void {
    this.history = {
      future: [],
      limit: this.history.limit,
      past: [],
      present: this.payload.activeDraft
        ? {
            label: "Current draft",
            recipe: cloneJsonSafe(this.payload.activeDraft),
            savedAtIso: this.now(),
          }
        : null,
    };
  }

  // ==========================================================================
  // Saved Recipes, Revisions, Favorites & Duplication
  // ==========================================================================

  /**
   * Lists saved build entries with optional filtering by favorite status, tag, or search text.
   * @param filter - Optional query filter
   * @returns Cloned matching `SavedPowerBuildEntry[]`
   */
  public listRecipes(filter?: {
    favoriteOnly?: boolean;
    search?: string;
    tag?: string;
  }): SavedPowerBuildEntry[] {
    const query = filter?.search?.trim().toLowerCase() ?? "";
    return this.payload.recipes
      .filter((entry) => {
        if (filter?.favoriteOnly && !entry.favorite) return false;
        if (filter?.tag && !entry.recipe.tags.includes(filter.tag))
          return false;
        if (query.length > 0) {
          const haystack = [
            entry.name,
            entry.recipe.description,
            entry.recipe.id,
            ...entry.recipe.tags,
          ]
            .join(" ")
            .toLowerCase();
          if (!haystack.includes(query)) return false;
        }
        return true;
      })
      .map((entry) => cloneJsonSafe(entry));
  }

  /** Looks up one saved build entry by ID. */
  public getRecipe(id: string): SavedPowerBuildEntry | undefined {
    const found = this.payload.recipes.find((entry) => entry.id === id);
    return found ? cloneJsonSafe(found) : undefined;
  }

  private prepareRecipeUpsert(
    recipe: PowerRecipe,
    options: SaveRecipeCommandOptions,
    nowIso: string,
  ): PowerLibraryResult<{
    nextRecipes: SavedPowerBuildEntry[];
    savedEntry: SavedPowerBuildEntry;
  }> {
    const targetId = options.id?.trim() || recipe.id;
    const displayName = options.name?.trim() || recipe.name;
    const seed =
      options.scenarioSeed !== undefined &&
      Number.isFinite(options.scenarioSeed)
        ? Math.max(0, Math.floor(options.scenarioSeed))
        : this.payload.defaultSeed;

    const normalizedRecipe: PowerRecipe = {
      ...cloneJsonSafe(recipe),
      id: targetId,
      name: displayName,
    };

    const recheck = validateUntrustedPowerRecipe(normalizedRecipe, {
      registry: this.registry,
    });
    if (!recheck.ok) return recheck;

    const existingIdx = this.payload.recipes.findIndex(
      (e) => e.id === targetId,
    );
    if (existingIdx >= 0 && this.payload.recipes[existingIdx]) {
      const prev = this.payload.recipes[existingIdx];
      const savedEntry: SavedPowerBuildEntry = {
        ...prev,
        favorite: options.favorite ?? prev.favorite,
        name: displayName,
        recipe: recheck.value,
        revisions: [
          ...prev.revisions.slice(-(POWER_LIBRARY_MAX_REVISIONS - 1)),
          { recipe: cloneJsonSafe(prev.recipe), savedAtIso: prev.updatedAtIso },
        ],
        scenarioSeed:
          options.scenarioSeed !== undefined ? seed : prev.scenarioSeed,
        updatedAtIso: nowIso,
      };
      return {
        data: {
          nextRecipes: this.payload.recipes.map((entry, idx) =>
            idx === existingIdx ? savedEntry : entry,
          ),
          savedEntry,
        },
        ok: true,
      };
    }

    const savedEntry: SavedPowerBuildEntry = {
      createdAtIso: nowIso,
      favorite: Boolean(options.favorite),
      id: targetId,
      name: displayName,
      recipe: recheck.value,
      revisions: [],
      scenarioSeed: seed,
      updatedAtIso: nowIso,
    };
    return {
      data: {
        nextRecipes: [savedEntry, ...this.payload.recipes],
        savedEntry,
      },
      ok: true,
    };
  }

  /**
   * Saves or updates a named `PowerRecipe` build entry. When updating an
   * existing ID, archives the previous recipe in the bounded revision log.
   *
   * @param recipe - Recipe to validate and store
   * @param options - Optional custom ID, name, favorite flag, and scenario seed
   * @returns Saved entry or fail-closed error
   */
  public saveRecipe(
    recipe: PowerRecipe,
    options: SaveRecipeCommandOptions = {},
  ): PowerLibraryResult<SavedPowerBuildEntry> {
    const checked = validateUntrustedPowerRecipe(recipe, {
      registry: this.registry,
    });
    if (!checked.ok) return checked;

    const nowIso = this.now();
    const prepared = this.prepareRecipeUpsert(checked.value, options, nowIso);
    if (!prepared.ok) return prepared;

    const committed = this.commitPayload({
      ...this.payload,
      recipes: prepared.data.nextRecipes,
      updatedAtIso: nowIso,
    });
    if (!committed.ok) return committed;
    return {
      data: cloneJsonSafe(prepared.data.savedEntry),
      ok: true,
      warnings: committed.warnings,
    };
  }

  /**
   * Duplicates a saved build entry under a fresh unique ID and optional name.
   * @param id - Source entry ID
   * @param options - Optional new ID and display name
   * @returns Newly created duplicate entry or error
   */
  public duplicateRecipe(
    id: string,
    options?: { id?: string; name?: string },
  ): PowerLibraryResult<SavedPowerBuildEntry> {
    const source = this.payload.recipes.find((entry) => entry.id === id);
    if (!source) {
      return {
        code: "NOT_FOUND",
        errors: [`Saved recipe '${id}' was not found.`],
        ok: false,
      };
    }

    const existingIds = new Set(this.payload.recipes.map((entry) => entry.id));
    const newId = options?.id?.trim() || makeUniqueCopyId(id, existingIds);
    if (existingIds.has(newId)) {
      return {
        code: "VALIDATION_FAILED",
        errors: [`Recipe ID '${newId}' already exists.`],
        ok: false,
      };
    }

    const newName = options?.name?.trim() || `${source.name} (Copy)`;
    return this.saveRecipe(
      {
        ...cloneJsonSafe(source.recipe),
        id: newId,
        name: newName,
      },
      {
        favorite: false,
        id: newId,
        name: newName,
        scenarioSeed: source.scenarioSeed,
      },
    );
  }

  /**
   * Deletes a saved build entry and clears any dangling references from loadouts and items.
   * @param id - Entry ID to remove
   * @returns Deleted ID or `NOT_FOUND` error
   */
  public deleteRecipe(id: string): PowerLibraryResult<string> {
    if (!this.payload.recipes.some((entry) => entry.id === id)) {
      return {
        code: "NOT_FOUND",
        errors: [`Saved recipe '${id}' was not found.`],
        ok: false,
      };
    }

    const nextRecipes = this.payload.recipes.filter((entry) => entry.id !== id);
    const nextItems = this.payload.items.map((item) =>
      item.linkedRecipeId === id
        ? { ...item, linkedRecipeId: undefined }
        : item,
    );
    const nextLoadouts = this.payload.loadouts.map((loadout) => ({
      ...loadout,
      auraRecipeIds: loadout.auraRecipeIds.filter((refId) => refId !== id),
      passiveRecipeIds: loadout.passiveRecipeIds.filter(
        (refId) => refId !== id,
      ),
      slotRecipeIds: [
        loadout.slotRecipeIds[0] === id ? null : loadout.slotRecipeIds[0],
        loadout.slotRecipeIds[1] === id ? null : loadout.slotRecipeIds[1],
        loadout.slotRecipeIds[2] === id ? null : loadout.slotRecipeIds[2],
      ] as [string | null, string | null, string | null],
    }));

    const committed = this.commitPayload({
      ...this.payload,
      items: nextItems,
      loadouts: nextLoadouts,
      recipes: nextRecipes,
      updatedAtIso: this.now(),
    });
    if (!committed.ok) return committed;
    return { data: id, ok: true, warnings: committed.warnings };
  }

  /** Toggles the `favorite` flag on a saved build entry. */
  public toggleFavoriteRecipe(
    id: string,
  ): PowerLibraryResult<SavedPowerBuildEntry> {
    const idx = this.payload.recipes.findIndex((entry) => entry.id === id);
    if (idx < 0 || !this.payload.recipes[idx]) {
      return {
        code: "NOT_FOUND",
        errors: [`Saved recipe '${id}' was not found.`],
        ok: false,
      };
    }
    const current = this.payload.recipes[idx];
    const updated: SavedPowerBuildEntry = {
      ...current,
      favorite: !current.favorite,
      updatedAtIso: this.now(),
    };
    const nextRecipes = this.payload.recipes.map((entry, i) =>
      i === idx ? updated : entry,
    );
    const committed = this.commitPayload({
      ...this.payload,
      recipes: nextRecipes,
      updatedAtIso: updated.updatedAtIso,
    });
    if (!committed.ok) return committed;
    return {
      data: cloneJsonSafe(updated),
      ok: true,
      warnings: committed.warnings,
    };
  }

  /** Lists archived revision snapshots for a saved build entry. */
  public listRevisions(id: string): SavedPowerBuildEntry["revisions"] {
    const entry = this.payload.recipes.find((r) => r.id === id);
    return entry ? cloneJsonSafe(entry.revisions) : [];
  }

  /**
   * Restores a previous revision snapshot onto a saved build entry while
   * archiving the current version so the restore itself is reversible.
   *
   * @param id - Target build entry ID
   * @param revisionIndex - Index inside `entry.revisions`
   * @returns Updated entry or error
   */
  public restoreRevision(
    id: string,
    revisionIndex: number,
  ): PowerLibraryResult<SavedPowerBuildEntry> {
    const idx = this.payload.recipes.findIndex((entry) => entry.id === id);
    if (idx < 0 || !this.payload.recipes[idx]) {
      return {
        code: "NOT_FOUND",
        errors: [`Saved recipe '${id}' was not found.`],
        ok: false,
      };
    }
    const current = this.payload.recipes[idx];
    const targetRev = current.revisions[revisionIndex];
    if (!targetRev) {
      return {
        code: "NOT_FOUND",
        errors: [
          `Revision index ${revisionIndex} does not exist for recipe '${id}'.`,
        ],
        ok: false,
      };
    }

    const nowIso = this.now();
    const updated: SavedPowerBuildEntry = {
      ...current,
      name: targetRev.recipe.name,
      recipe: cloneJsonSafe(targetRev.recipe),
      revisions: [
        ...current.revisions.slice(-(POWER_LIBRARY_MAX_REVISIONS - 1)),
        {
          recipe: cloneJsonSafe(current.recipe),
          savedAtIso: current.updatedAtIso,
        },
      ],
      updatedAtIso: nowIso,
    };
    const nextRecipes = this.payload.recipes.map((entry, i) =>
      i === idx ? updated : entry,
    );
    const committed = this.commitPayload({
      ...this.payload,
      recipes: nextRecipes,
      updatedAtIso: nowIso,
    });
    if (!committed.ok) return committed;
    return {
      data: cloneJsonSafe(updated),
      ok: true,
      warnings: committed.warnings,
    };
  }

  // ==========================================================================
  // Reusable Effect Subtrees
  // ==========================================================================

  /** Lists all saved reusable effect subtrees. */
  public listSubtrees(): SavedPowerSubtreeEntry[] {
    return cloneJsonSafe(this.payload.subtrees);
  }

  /** Looks up a saved subtree by ID. */
  public getSubtree(id: string): SavedPowerSubtreeEntry | undefined {
    const found = this.payload.subtrees.find((s) => s.id === id);
    return found ? cloneJsonSafe(found) : undefined;
  }

  /** Saves or updates a reusable `PowerEffectNode[]` subtree. */
  public saveSubtree(input: {
    description?: string;
    favorite?: boolean;
    id?: string;
    name: string;
    nodes: PowerEffectNode[];
    tags?: string[];
  }): PowerLibraryResult<SavedPowerSubtreeEntry> {
    const checkedNodes = validatePowerEffectSubtree(input.nodes, {
      registry: this.registry,
    });
    if (!checkedNodes.ok) return checkedNodes;

    const name = input.name.trim();
    if (name.length === 0) {
      return {
        code: "VALIDATION_FAILED",
        errors: ["Subtree name must be non-empty."],
        ok: false,
      };
    }

    const nowIso = this.now();
    const id =
      input.id?.trim() ||
      this.nextGeneratedId(`subtree-${sanitizeIdFragment(name)}`);
    const existingIdx = this.payload.subtrees.findIndex((s) => s.id === id);
    const prev =
      existingIdx >= 0 ? this.payload.subtrees[existingIdx] : undefined;

    const entry: SavedPowerSubtreeEntry = {
      createdAtIso: prev?.createdAtIso ?? nowIso,
      description: input.description ?? prev?.description ?? "",
      favorite: input.favorite ?? prev?.favorite ?? false,
      id,
      name,
      nodes: checkedNodes.value,
      tags: [...(input.tags ?? prev?.tags ?? [])],
      updatedAtIso: nowIso,
    };

    const nextSubtrees = prev
      ? this.payload.subtrees.map((s, i) => (i === existingIdx ? entry : s))
      : [entry, ...this.payload.subtrees];

    const committed = this.commitPayload({
      ...this.payload,
      subtrees: nextSubtrees,
      updatedAtIso: nowIso,
    });
    if (!committed.ok) return committed;
    return {
      data: cloneJsonSafe(entry),
      ok: true,
      warnings: committed.warnings,
    };
  }

  /** Deletes a saved effect subtree by ID. */
  public deleteSubtree(id: string): PowerLibraryResult<string> {
    if (!this.payload.subtrees.some((s) => s.id === id)) {
      return {
        code: "NOT_FOUND",
        errors: [`Saved subtree '${id}' was not found.`],
        ok: false,
      };
    }
    const committed = this.commitPayload({
      ...this.payload,
      subtrees: this.payload.subtrees.filter((s) => s.id !== id),
      updatedAtIso: this.now(),
    });
    if (!committed.ok) return committed;
    return { data: id, ok: true, warnings: committed.warnings };
  }

  /** Toggles the `favorite` flag on a saved effect subtree. */
  public toggleFavoriteSubtree(
    id: string,
  ): PowerLibraryResult<SavedPowerSubtreeEntry> {
    const idx = this.payload.subtrees.findIndex((s) => s.id === id);
    if (idx < 0 || !this.payload.subtrees[idx]) {
      return {
        code: "NOT_FOUND",
        errors: [`Saved subtree '${id}' was not found.`],
        ok: false,
      };
    }
    const current = this.payload.subtrees[idx];
    const updated: SavedPowerSubtreeEntry = {
      ...current,
      favorite: !current.favorite,
      updatedAtIso: this.now(),
    };
    const nextSubtrees = this.payload.subtrees.map((s, i) =>
      i === idx ? updated : s,
    );
    const committed = this.commitPayload({
      ...this.payload,
      subtrees: nextSubtrees,
      updatedAtIso: updated.updatedAtIso,
    });
    if (!committed.ok) return committed;
    return {
      data: cloneJsonSafe(updated),
      ok: true,
      warnings: committed.warnings,
    };
  }

  // ==========================================================================
  // Item Definitions
  // ==========================================================================

  /** Lists all saved JSON-safe item definitions. */
  public listItems(): SavedItemDefinitionEntry[] {
    return cloneJsonSafe(this.payload.items);
  }

  /** Looks up a saved item definition entry by ID. */
  public getItem(id: string): SavedItemDefinitionEntry | undefined {
    const found = this.payload.items.find((item) => item.id === id);
    return found ? cloneJsonSafe(found) : undefined;
  }

  /** Saves or updates a JSON-safe item definition entry. */
  public saveItem(input: {
    favorite?: boolean;
    id?: string;
    item: ItemDefinition;
    linkedRecipeId?: string;
    tags?: string[];
  }): PowerLibraryResult<SavedItemDefinitionEntry> {
    const errors: string[] = [];
    validateItemDefinition(input.item, "item", errors);
    if (errors.length > 0) {
      return { code: "VALIDATION_FAILED", errors, ok: false };
    }
    if (
      input.linkedRecipeId &&
      !this.payload.recipes.some((r) => r.id === input.linkedRecipeId)
    ) {
      return {
        code: "REFERENCE_ERROR",
        errors: [
          `linkedRecipeId '${input.linkedRecipeId}' does not match any saved recipe.`,
        ],
        ok: false,
      };
    }

    const nowIso = this.now();
    const id = input.id?.trim() || input.item.id;
    const existingIdx = this.payload.items.findIndex((i) => i.id === id);
    const prev = existingIdx >= 0 ? this.payload.items[existingIdx] : undefined;

    const entry: SavedItemDefinitionEntry = {
      createdAtIso: prev?.createdAtIso ?? nowIso,
      favorite: input.favorite ?? prev?.favorite ?? false,
      id,
      item: cloneJsonSafe(input.item),
      linkedRecipeId: input.linkedRecipeId,
      tags: [...(input.tags ?? prev?.tags ?? [])],
      updatedAtIso: nowIso,
    };
    const nextItems = prev
      ? this.payload.items.map((item, i) => (i === existingIdx ? entry : item))
      : [entry, ...this.payload.items];

    const committed = this.commitPayload({
      ...this.payload,
      items: nextItems,
      updatedAtIso: nowIso,
    });
    if (!committed.ok) return committed;
    return {
      data: cloneJsonSafe(entry),
      ok: true,
      warnings: committed.warnings,
    };
  }

  /** Deletes a saved item definition and strips dangling references from loadouts. */
  public deleteItem(id: string): PowerLibraryResult<string> {
    if (!this.payload.items.some((item) => item.id === id)) {
      return {
        code: "NOT_FOUND",
        errors: [`Saved item '${id}' was not found.`],
        ok: false,
      };
    }
    const nextLoadouts = this.payload.loadouts.map((loadout) => ({
      ...loadout,
      itemIds: loadout.itemIds.filter((itemId) => itemId !== id),
    }));
    const committed = this.commitPayload({
      ...this.payload,
      items: this.payload.items.filter((item) => item.id !== id),
      loadouts: nextLoadouts,
      updatedAtIso: this.now(),
    });
    if (!committed.ok) return committed;
    return { data: id, ok: true, warnings: committed.warnings };
  }

  // ==========================================================================
  // Scenarios & Seeds
  // ==========================================================================

  /** Returns the library default deterministic seed. */
  public getDefaultSeed(): number {
    return this.payload.defaultSeed;
  }

  /** Updates the library default deterministic seed. */
  public setDefaultSeed(seed: number): PowerLibraryResult<number> {
    if (
      typeof seed !== "number" ||
      !Number.isFinite(seed) ||
      !Number.isInteger(seed) ||
      seed < 0 ||
      seed > 0xffffffff
    ) {
      return {
        code: "VALIDATION_FAILED",
        errors: ["Seed must be a finite integer between 0 and 4294967295."],
        ok: false,
      };
    }
    const committed = this.commitPayload({
      ...this.payload,
      defaultSeed: seed,
      updatedAtIso: this.now(),
    });
    if (!committed.ok) return committed;
    return { data: seed, ok: true, warnings: committed.warnings };
  }

  /** Lists all saved arena scenario presets. */
  public listScenarios(): SavedScenarioEntry[] {
    return cloneJsonSafe(this.payload.scenarios);
  }

  /** Looks up a saved scenario entry by ID. */
  public getScenario(id: string): SavedScenarioEntry | undefined {
    const found = this.payload.scenarios.find((s) => s.id === id);
    return found ? cloneJsonSafe(found) : undefined;
  }

  /** Saves or updates an `ArenaScenarioConfig` entry. */
  public saveScenario(input: {
    config: ArenaScenarioConfig;
    description?: string;
    favorite?: boolean;
    id?: string;
    name: string;
  }): PowerLibraryResult<SavedScenarioEntry> {
    const errors: string[] = [];
    validateArenaScenarioConfig(input.config, "config", errors);
    if (errors.length > 0) {
      return { code: "VALIDATION_FAILED", errors, ok: false };
    }
    const name = input.name.trim();
    if (name.length === 0) {
      return {
        code: "VALIDATION_FAILED",
        errors: ["Scenario name must be non-empty."],
        ok: false,
      };
    }

    const nowIso = this.now();
    const id =
      input.id?.trim() ||
      this.nextGeneratedId(`scenario-${sanitizeIdFragment(name)}`);
    const existingIdx = this.payload.scenarios.findIndex((s) => s.id === id);
    const prev =
      existingIdx >= 0 ? this.payload.scenarios[existingIdx] : undefined;

    const entry: SavedScenarioEntry = {
      config: cloneJsonSafe(input.config),
      createdAtIso: prev?.createdAtIso ?? nowIso,
      description: input.description ?? prev?.description ?? "",
      favorite: input.favorite ?? prev?.favorite ?? false,
      id,
      name,
      updatedAtIso: nowIso,
    };
    const nextScenarios = prev
      ? this.payload.scenarios.map((s, i) => (i === existingIdx ? entry : s))
      : [entry, ...this.payload.scenarios];

    const committed = this.commitPayload({
      ...this.payload,
      scenarios: nextScenarios,
      updatedAtIso: nowIso,
    });
    if (!committed.ok) return committed;
    return {
      data: cloneJsonSafe(entry),
      ok: true,
      warnings: committed.warnings,
    };
  }

  /** Deletes a saved scenario and clears dangling references from loadouts. */
  public deleteScenario(id: string): PowerLibraryResult<string> {
    if (!this.payload.scenarios.some((s) => s.id === id)) {
      return {
        code: "NOT_FOUND",
        errors: [`Saved scenario '${id}' was not found.`],
        ok: false,
      };
    }
    const nextLoadouts = this.payload.loadouts.map((loadout) =>
      loadout.scenarioId === id
        ? { ...loadout, scenarioId: undefined }
        : loadout,
    );
    const committed = this.commitPayload({
      ...this.payload,
      loadouts: nextLoadouts,
      scenarios: this.payload.scenarios.filter((s) => s.id !== id),
      updatedAtIso: this.now(),
    });
    if (!committed.ok) return committed;
    return { data: id, ok: true, warnings: committed.warnings };
  }

  // ==========================================================================
  // Loadouts
  // ==========================================================================

  /** Lists all saved build loadouts. */
  public listLoadouts(): SavedLoadoutEntry[] {
    return cloneJsonSafe(this.payload.loadouts);
  }

  /** Looks up a saved loadout by ID. */
  public getLoadout(id: string): SavedLoadoutEntry | undefined {
    const found = this.payload.loadouts.find((l) => l.id === id);
    return found ? cloneJsonSafe(found) : undefined;
  }

  /** Saves or updates a loadout after verifying all referenced IDs exist. */
  public saveLoadout(input: {
    auraRecipeIds?: string[];
    description?: string;
    favorite?: boolean;
    id?: string;
    itemIds?: string[];
    name: string;
    passiveRecipeIds?: string[];
    scenarioId?: string;
    seed?: number;
    slotRecipeIds: [string | null, string | null, string | null];
    tags?: string[];
  }): PowerLibraryResult<SavedLoadoutEntry> {
    const name = input.name.trim();
    if (name.length === 0) {
      return {
        code: "VALIDATION_FAILED",
        errors: ["Loadout name must be non-empty."],
        ok: false,
      };
    }
    const knownRecipes = new Set(this.payload.recipes.map((r) => r.id));
    const knownItems = new Set(this.payload.items.map((i) => i.id));
    const knownScenarios = new Set(this.payload.scenarios.map((s) => s.id));
    const refErrors: string[] = [];

    for (const [idx, slotId] of input.slotRecipeIds.entries()) {
      if (slotId && !knownRecipes.has(slotId)) {
        refErrors.push(`Slot ${idx} references missing recipeId '${slotId}'.`);
      }
    }
    for (const id of input.auraRecipeIds ?? []) {
      if (!knownRecipes.has(id)) {
        refErrors.push(`Missing auraRecipeId '${id}'.`);
      }
    }
    for (const id of input.passiveRecipeIds ?? []) {
      if (!knownRecipes.has(id)) {
        refErrors.push(`Missing passiveRecipeId '${id}'.`);
      }
    }
    for (const id of input.itemIds ?? []) {
      if (!knownItems.has(id)) {
        refErrors.push(`Missing itemId '${id}'.`);
      }
    }
    if (input.scenarioId && !knownScenarios.has(input.scenarioId)) {
      refErrors.push(`Missing scenarioId '${input.scenarioId}'.`);
    }
    if (refErrors.length > 0) {
      return { code: "REFERENCE_ERROR", errors: refErrors, ok: false };
    }

    const seed = input.seed ?? this.payload.defaultSeed;
    if (
      typeof seed !== "number" ||
      !Number.isFinite(seed) ||
      !Number.isInteger(seed) ||
      seed < 0 ||
      seed > 0xffffffff
    ) {
      return {
        code: "VALIDATION_FAILED",
        errors: [
          "Loadout seed must be a finite integer between 0 and 4294967295.",
        ],
        ok: false,
      };
    }

    const nowIso = this.now();
    const id =
      input.id?.trim() ||
      this.nextGeneratedId(`loadout-${sanitizeIdFragment(name)}`);
    const existingIdx = this.payload.loadouts.findIndex((l) => l.id === id);
    const prev =
      existingIdx >= 0 ? this.payload.loadouts[existingIdx] : undefined;

    const entry: SavedLoadoutEntry = {
      auraRecipeIds: [...(input.auraRecipeIds ?? [])],
      createdAtIso: prev?.createdAtIso ?? nowIso,
      description: input.description ?? prev?.description ?? "",
      favorite: input.favorite ?? prev?.favorite ?? false,
      id,
      itemIds: [...(input.itemIds ?? [])],
      name,
      passiveRecipeIds: [...(input.passiveRecipeIds ?? [])],
      scenarioId: input.scenarioId,
      seed,
      slotRecipeIds: [
        input.slotRecipeIds[0],
        input.slotRecipeIds[1],
        input.slotRecipeIds[2],
      ],
      tags: [...(input.tags ?? prev?.tags ?? [])],
      updatedAtIso: nowIso,
    };

    const nextLoadouts = prev
      ? this.payload.loadouts.map((l, i) => (i === existingIdx ? entry : l))
      : [entry, ...this.payload.loadouts];

    const committed = this.commitPayload({
      ...this.payload,
      loadouts: nextLoadouts,
      updatedAtIso: nowIso,
    });
    if (!committed.ok) return committed;
    return {
      data: cloneJsonSafe(entry),
      ok: true,
      warnings: committed.warnings,
    };
  }

  /** Deletes a saved loadout by ID. */
  public deleteLoadout(id: string): PowerLibraryResult<string> {
    if (!this.payload.loadouts.some((l) => l.id === id)) {
      return {
        code: "NOT_FOUND",
        errors: [`Saved loadout '${id}' was not found.`],
        ok: false,
      };
    }
    const committed = this.commitPayload({
      ...this.payload,
      loadouts: this.payload.loadouts.filter((l) => l.id !== id),
      updatedAtIso: this.now(),
    });
    if (!committed.ok) return committed;
    return { data: id, ok: true, warnings: committed.warnings };
  }

  // ==========================================================================
  // Recent Tests Ring Buffer
  // ==========================================================================

  /** Lists recent test records newest-first. */
  public listRecentTests(): RecentTestRecord[] {
    return cloneJsonSafe(this.payload.recentTests);
  }

  /**
   * Appends a test record to the bounded recent-tests ring buffer, evicting
   * the oldest entry when capacity (`POWER_LIBRARY_MAX_RECENT_TESTS`) is reached.
   */
  public recordRecentTest(input: {
    id?: string;
    measuredDps?: number;
    measuredTotalDamage?: number;
    recipeId: string;
    recipeName: string;
    scenarioPresetId: ArenaScenarioConfig["presetId"];
    scenarioSeed: number;
  }): PowerLibraryResult<RecentTestRecord> {
    if (
      typeof input.scenarioSeed !== "number" ||
      !Number.isFinite(input.scenarioSeed) ||
      input.scenarioSeed < 0
    ) {
      return {
        code: "VALIDATION_FAILED",
        errors: ["scenarioSeed must be a finite non-negative number."],
        ok: false,
      };
    }
    if (
      input.measuredDps !== undefined &&
      !Number.isFinite(input.measuredDps)
    ) {
      return {
        code: "VALIDATION_FAILED",
        errors: ["measuredDps must be finite."],
        ok: false,
      };
    }
    if (
      input.measuredTotalDamage !== undefined &&
      !Number.isFinite(input.measuredTotalDamage)
    ) {
      return {
        code: "VALIDATION_FAILED",
        errors: ["measuredTotalDamage must be finite."],
        ok: false,
      };
    }

    const nowIso = this.now();
    const record: RecentTestRecord = {
      id: input.id?.trim() || this.nextGeneratedId("test"),
      measuredDps: input.measuredDps,
      measuredTotalDamage: input.measuredTotalDamage,
      recipeId: input.recipeId,
      recipeName: input.recipeName,
      scenarioPresetId: input.scenarioPresetId,
      scenarioSeed: Math.floor(input.scenarioSeed),
      testedAtIso: nowIso,
    };

    const nextRecent = [record, ...this.payload.recentTests].slice(
      0,
      POWER_LIBRARY_MAX_RECENT_TESTS,
    );
    const committed = this.commitPayload({
      ...this.payload,
      recentTests: nextRecent,
      updatedAtIso: nowIso,
    });
    if (!committed.ok) return committed;
    return {
      data: cloneJsonSafe(record),
      ok: true,
      warnings: committed.warnings,
    };
  }

  /** Clears the recent tests ring buffer. */
  public clearRecentTests(): PowerLibraryResult<void> {
    return this.commitPayload({
      ...this.payload,
      recentTests: [],
      updatedAtIso: this.now(),
    });
  }

  // ==========================================================================
  // JSON Export / Import (Strictly Fail-Closed Before Mutation)
  // ==========================================================================

  /** Exports one saved recipe by ID as validated JSON. */
  public exportRecipe(id: string): PowerLibraryResult<string> {
    const entry = this.payload.recipes.find((r) => r.id === id);
    if (!entry) {
      return {
        code: "NOT_FOUND",
        errors: [`Saved recipe '${id}' was not found.`],
        ok: false,
      };
    }
    return exportRecipeJson(entry.recipe, { registry: this.registry });
  }

  /** Exports the current active draft recipe as validated JSON. */
  public exportActiveDraft(): PowerLibraryResult<string> {
    if (!this.payload.activeDraft) {
      return {
        code: "NOT_FOUND",
        errors: ["No active draft to export."],
        ok: false,
      };
    }
    return exportRecipeJson(this.payload.activeDraft, {
      registry: this.registry,
    });
  }

  /** Exports one saved effect subtree by ID as validated JSON. */
  public exportSubtree(id: string): PowerLibraryResult<string> {
    const entry = this.payload.subtrees.find((s) => s.id === id);
    if (!entry) {
      return {
        code: "NOT_FOUND",
        errors: [`Saved subtree '${id}' was not found.`],
        ok: false,
      };
    }
    return exportSubtreeJson(entry.nodes, { registry: this.registry });
  }

  /** Exports the full saved library bundle as validated JSON. */
  public exportBundle(): PowerLibraryResult<string> {
    const bundle: PowerLibraryBundle = {
      defaultSeed: this.payload.defaultSeed,
      exportedAtIso: this.now(),
      items: cloneJsonSafe(this.payload.items),
      kind: "power-library-bundle",
      loadouts: cloneJsonSafe(this.payload.loadouts),
      recentTests: cloneJsonSafe(this.payload.recentTests),
      recipes: cloneJsonSafe(this.payload.recipes),
      scenarios: cloneJsonSafe(this.payload.scenarios),
      schemaVersion: POWER_LIBRARY_SCHEMA_VERSION,
      subtrees: cloneJsonSafe(this.payload.subtrees),
    };
    return exportLibraryBundleJson(bundle, { registry: this.registry });
  }

  /**
   * Validates an untrusted recipe JSON string/object and imports it into saved
   * recipes (and optionally sets it as the active draft). Zero state mutation
   * occurs if validation or persistence fails.
   *
   * @param rawInput - Raw JSON string or candidate object
   * @param options - Validation options, optional rename/load flags
   * @returns Saved entry or fail-closed error
   */
  public importRecipeIntoLibrary(
    rawInput: unknown,
    options?: PowerLibraryValidationOptions & {
      favorite?: boolean;
      id?: string;
      name?: string;
      scenarioSeed?: number;
      setAsActiveDraft?: boolean;
    },
  ): PowerLibraryResult<SavedPowerBuildEntry> {
    const parsed = importRecipeJson(rawInput, {
      ...options,
      registry: options?.registry ?? this.registry,
    });
    if (!parsed.ok) {
      return parsed;
    }

    const nowIso = this.now();
    const prepared = this.prepareRecipeUpsert(
      parsed.data,
      {
        favorite: options?.favorite,
        id: options?.id,
        name: options?.name,
        scenarioSeed: options?.scenarioSeed,
      },
      nowIso,
    );
    if (!prepared.ok) return prepared;

    const nextHistory = options?.setAsActiveDraft
      ? {
          future: [],
          limit: this.history.limit,
          past: this.history.present
            ? [...this.history.past, this.history.present].slice(
                -this.history.limit,
              )
            : [...this.history.past],
          present: {
            label: "Import recipe",
            recipe: cloneJsonSafe(prepared.data.savedEntry.recipe),
            savedAtIso: nowIso,
          },
        }
      : undefined;

    const nextPayload: PowerLibraryPersistedPayload = {
      ...this.payload,
      activeDraft: options?.setAsActiveDraft
        ? cloneJsonSafe(prepared.data.savedEntry.recipe)
        : this.payload.activeDraft,
      recipes: prepared.data.nextRecipes,
      updatedAtIso: nowIso,
    };

    const committed = this.commitPayload(nextPayload, nextHistory);
    if (!committed.ok) return committed;
    return {
      data: cloneJsonSafe(prepared.data.savedEntry),
      ok: true,
      warnings: committed.warnings,
    };
  }

  /**
   * Validates an untrusted recipe JSON payload and loads it directly as the
   * active draft. Leaves existing draft, history, and library completely
   * unchanged on failure.
   */
  public importRecipeAsDraft(
    rawInput: unknown,
    options?: PowerLibraryValidationOptions,
  ): PowerLibraryResult<PowerRecipe> {
    const parsed = importRecipeJson(rawInput, {
      ...options,
      registry: options?.registry ?? this.registry,
    });
    if (!parsed.ok) {
      return parsed;
    }
    return this.setActiveDraft(parsed.data, "Import draft");
  }

  /**
   * Validates an untrusted subtree JSON payload and stores it in `subtrees`.
   * Leaves store completely unchanged on failure.
   */
  public importSubtreeIntoLibrary(
    rawInput: unknown,
    metadata: {
      description?: string;
      id?: string;
      name: string;
      tags?: string[];
    },
    options?: PowerLibraryValidationOptions,
  ): PowerLibraryResult<SavedPowerSubtreeEntry> {
    const parsed = importSubtreeJson(rawInput, {
      ...options,
      registry: options?.registry ?? this.registry,
    });
    if (!parsed.ok) return parsed;
    return this.saveSubtree({
      description: metadata.description,
      id: metadata.id,
      name: metadata.name,
      nodes: parsed.data,
      tags: metadata.tags,
    });
  }

  /**
   * Strictly validates an untrusted `PowerLibraryBundle` JSON payload and
   * atomically merges or replaces the library state. Any validation, cycle,
   * reference, version, size, or quota error leaves the current library and
   * active build completely unchanged.
   *
   * @param rawInput - Untrusted JSON string or candidate bundle object
   * @param options - Import mode (`"merge"` or `"replace"`) and validation options
   * @returns Imported bundle summary or fail-closed error
   */
  public importBundleIntoLibrary(
    rawInput: unknown,
    options?: LibraryBundleImportOptions,
  ): PowerLibraryResult<PowerLibraryBundle> {
    const mode = options?.mode ?? "merge";
    const parsed = importLibraryBundleJson(rawInput, {
      ...options,
      existingItemIds:
        mode === "merge"
          ? new Set(this.payload.items.map((i) => i.id))
          : undefined,
      existingRecipeIds:
        mode === "merge"
          ? new Set(this.payload.recipes.map((r) => r.id))
          : undefined,
      existingScenarioIds:
        mode === "merge"
          ? new Set(this.payload.scenarios.map((s) => s.id))
          : undefined,
      registry: options?.registry ?? this.registry,
    });
    if (!parsed.ok) {
      return parsed;
    }

    const incoming = parsed.data;
    const nowIso = this.now();
    const mergeById = <T extends { id: string }>(
      existing: readonly T[],
      added: readonly T[],
    ): T[] => {
      const map = new Map<string, T>();
      for (const item of existing) map.set(item.id, cloneJsonSafe(item));
      for (const item of added) map.set(item.id, cloneJsonSafe(item));
      return Array.from(map.values());
    };

    const nextPayload: PowerLibraryPersistedPayload =
      mode === "replace"
        ? {
            activeDraft: this.payload.activeDraft
              ? cloneJsonSafe(this.payload.activeDraft)
              : null,
            defaultSeed: incoming.defaultSeed,
            items: cloneJsonSafe(incoming.items),
            loadouts: cloneJsonSafe(incoming.loadouts),
            recentTests: cloneJsonSafe(
              incoming.recentTests.slice(0, POWER_LIBRARY_MAX_RECENT_TESTS),
            ),
            recipes: cloneJsonSafe(incoming.recipes),
            scenarios: cloneJsonSafe(incoming.scenarios),
            schemaVersion: POWER_LIBRARY_SCHEMA_VERSION,
            subtrees: cloneJsonSafe(incoming.subtrees),
            updatedAtIso: nowIso,
          }
        : {
            activeDraft: this.payload.activeDraft
              ? cloneJsonSafe(this.payload.activeDraft)
              : null,
            defaultSeed: incoming.defaultSeed,
            items: mergeById(this.payload.items, incoming.items),
            loadouts: mergeById(this.payload.loadouts, incoming.loadouts),
            recentTests: mergeById(
              incoming.recentTests,
              this.payload.recentTests,
            ).slice(0, POWER_LIBRARY_MAX_RECENT_TESTS),
            recipes: mergeById(this.payload.recipes, incoming.recipes),
            scenarios: mergeById(this.payload.scenarios, incoming.scenarios),
            schemaVersion: POWER_LIBRARY_SCHEMA_VERSION,
            subtrees: mergeById(this.payload.subtrees, incoming.subtrees),
            updatedAtIso: nowIso,
          };

    const committed = this.commitPayload(nextPayload);
    if (!committed.ok) return committed;
    return {
      data: cloneJsonSafe(incoming),
      ok: true,
      warnings: committed.warnings,
    };
  }

  // ==========================================================================
  // Side-by-Side Comparison Helper
  // ==========================================================================

  /**
   * Computes a side-by-side comparison between two saved recipe IDs or inline `PowerRecipe`s.
   * @param left - Baseline saved recipe ID or `PowerRecipe`
   * @param right - Candidate saved recipe ID or `PowerRecipe`
   * @returns Structured `PowerRecipeComparison` or `NOT_FOUND` error
   */
  public compareRecipes(
    left: PowerRecipe | string,
    right: PowerRecipe | string,
  ): PowerLibraryResult<PowerRecipeComparison> {
    const leftRecipe =
      typeof left === "string" ? this.getRecipe(left)?.recipe : left;
    if (!leftRecipe) {
      return {
        code: "NOT_FOUND",
        errors: [`Left recipe '${String(left)}' was not found.`],
        ok: false,
      };
    }
    const rightRecipe =
      typeof right === "string" ? this.getRecipe(right)?.recipe : right;
    if (!rightRecipe) {
      return {
        code: "NOT_FOUND",
        errors: [`Right recipe '${String(right)}' was not found.`],
        ok: false,
      };
    }
    return {
      data: compareRecipesSideBySide(leftRecipe, rightRecipe),
      ok: true,
    };
  }
}

/**
 * Factory helper creating a configured `PowerLibraryStore`.
 * @param options - Optional storage adapter, registry seam, seed, and clock
 * @returns Initialized `PowerLibraryStore`
 */
export function createPowerLibraryStore(
  options: PowerLibraryStoreOptions = {},
): PowerLibraryStore {
  return new PowerLibraryStore(options);
}
