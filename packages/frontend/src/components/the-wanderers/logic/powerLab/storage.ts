import {
  type PowerRecipe,
  validatePowerRecipeEnvelope,
} from "@resync-game-framework/api";
import {
  createDefaultPowerRegistry,
  type PowerNodeRegistry,
  validateRegisteredNodeOrFail,
} from "./registry";
import type { SavedPowerBuildEntry } from "./types";

/** Canonical localStorage key used by Power Lab saved builds. */
export const POWER_LAB_STORAGE_KEY = "resync:the-wanderers:power-lab:v1";

/** Minimal synchronous key-value storage adapter compatible with `localStorage`. */
export interface KeyValueStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

/**
 * Serializes a `PowerRecipe` to formatted JSON after verifying its envelope.
 * @param recipe - Recipe to serialize
 * @returns Formatted JSON string
 */
export function serializePowerRecipe(recipe: PowerRecipe): string {
  return JSON.stringify(recipe, null, 2);
}

/**
 * Parses and validates an untrusted JSON string or object against both the
 * `@resync-game-framework/api` envelope schema and the active `PowerNodeRegistry`.
 *
 * @param input - Raw JSON string or parsed unknown object
 * @param registry - Optional feature registry
 * @returns Validated `PowerRecipe` or actionable error messages
 */
export function parseValidatedPowerRecipe(
  input: unknown,
  registry: PowerNodeRegistry = createDefaultPowerRegistry(),
): { ok: true; recipe: PowerRecipe } | { errors: string[]; ok: false } {
  const envelope = validatePowerRecipeEnvelope(input);
  if (!envelope.ok) {
    return envelope;
  }

  const nodeErrors: string[] = [];
  const checkNodes = (nodes: readonly PowerRecipe["nodes"][number][]) => {
    for (const node of nodes) {
      const reg = validateRegisteredNodeOrFail(registry, node);
      if (!reg.ok && reg.code === "UNKNOWN_POWER_NODE") {
        nodeErrors.push(reg.message);
      }
      if (node.children) {
        checkNodes(node.children);
      }
    }
  };
  checkNodes(envelope.recipe.nodes);

  if (nodeErrors.length > 0) {
    return { errors: nodeErrors, ok: false };
  }
  return { ok: true, recipe: envelope.recipe };
}

/**
 * Loads saved `SavedPowerBuildEntry` records safely from storage, recovering
 * cleanly with an empty array if storage is unavailable or corrupted.
 *
 * @param storage - Optional `localStorage`-compatible store
 * @param registry - Optional feature registry
 * @returns Validated saved build entries
 */
export function loadSavedRecipesFromStorage(
  storage?: KeyValueStorageLike | null,
  registry: PowerNodeRegistry = createDefaultPowerRegistry(),
): SavedPowerBuildEntry[] {
  const store =
    storage ??
    (typeof window !== "undefined" ? window.localStorage : undefined);
  if (!store) return [];

  try {
    const raw = store.getItem(POWER_LAB_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const valid: SavedPowerBuildEntry[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const entry = item as Partial<SavedPowerBuildEntry>;
      const recipeRes = parseValidatedPowerRecipe(entry.recipe, registry);
      if (!recipeRes.ok || typeof entry.id !== "string") continue;
      valid.push({
        createdAtIso:
          typeof entry.createdAtIso === "string"
            ? entry.createdAtIso
            : new Date(0).toISOString(),
        favorite: Boolean(entry.favorite),
        id: entry.id,
        name:
          typeof entry.name === "string" && entry.name.trim().length > 0
            ? entry.name
            : recipeRes.recipe.name,
        recipe: recipeRes.recipe,
        revisions: Array.isArray(entry.revisions) ? entry.revisions : [],
        scenarioSeed:
          typeof entry.scenarioSeed === "number" &&
          Number.isFinite(entry.scenarioSeed)
            ? entry.scenarioSeed
            : 42,
        updatedAtIso:
          typeof entry.updatedAtIso === "string"
            ? entry.updatedAtIso
            : new Date(0).toISOString(),
      });
    }
    return valid;
  } catch {
    return [];
  }
}

/**
 * Saves or updates a `PowerRecipe` inside storage without mutating existing
 * entries if validation or storage quota fails.
 *
 * @param recipe - Recipe to save
 * @param options - Optional custom name, seed, favorite flag, and storage target
 * @returns Updated list or error message on failure
 */
export function saveRecipeToStorage(
  recipe: PowerRecipe,
  options?: {
    favorite?: boolean;
    id?: string;
    name?: string;
    nowIso?: string;
    registry?: PowerNodeRegistry;
    scenarioSeed?: number;
    storage?: KeyValueStorageLike | null;
  },
):
  | { entries: SavedPowerBuildEntry[]; entry: SavedPowerBuildEntry; ok: true }
  | { error: string; ok: false } {
  const registry = options?.registry ?? createDefaultPowerRegistry();
  const checked = parseValidatedPowerRecipe(recipe, registry);
  if (!checked.ok) {
    return { error: checked.errors.join(" "), ok: false };
  }

  const store =
    options?.storage ??
    (typeof window !== "undefined" ? window.localStorage : undefined);
  if (!store) {
    return { error: "Local storage is unavailable.", ok: false };
  }

  const existing = loadSavedRecipesFromStorage(store, registry);
  const nowIso = options?.nowIso ?? new Date().toISOString();
  const targetId = options?.id ?? checked.recipe.id;
  const displayName = options?.name?.trim() || checked.recipe.name;
  const prevIdx = existing.findIndex((e) => e.id === targetId);

  let savedEntry: SavedPowerBuildEntry;
  let nextEntries: SavedPowerBuildEntry[];
  if (prevIdx >= 0 && existing[prevIdx]) {
    const prev = existing[prevIdx];
    savedEntry = {
      ...prev,
      favorite: options?.favorite ?? prev.favorite,
      name: displayName,
      recipe: { ...checked.recipe, name: displayName },
      revisions: [
        ...prev.revisions.slice(-9),
        { recipe: prev.recipe, savedAtIso: prev.updatedAtIso },
      ],
      scenarioSeed: options?.scenarioSeed ?? prev.scenarioSeed,
      updatedAtIso: nowIso,
    };
    nextEntries = existing.map((item, idx) =>
      idx === prevIdx ? savedEntry : item,
    );
  } else {
    savedEntry = {
      createdAtIso: nowIso,
      favorite: Boolean(options?.favorite),
      id: targetId,
      name: displayName,
      recipe: { ...checked.recipe, id: targetId, name: displayName },
      revisions: [],
      scenarioSeed: options?.scenarioSeed ?? 42,
      updatedAtIso: nowIso,
    };
    nextEntries = [savedEntry, ...existing];
  }

  try {
    store.setItem(POWER_LAB_STORAGE_KEY, JSON.stringify(nextEntries));
    return { entries: nextEntries, entry: savedEntry, ok: true };
  } catch (err) {
    return {
      error:
        err instanceof Error
          ? err.message
          : "Storage quota exceeded while saving recipe.",
      ok: false,
    };
  }
}
