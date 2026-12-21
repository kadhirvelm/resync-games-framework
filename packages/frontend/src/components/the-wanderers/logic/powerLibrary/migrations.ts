import {
  POWER_RECIPE_SCHEMA_VERSION,
  type PowerRecipe,
} from "@resync-game-framework/api";
import {
  createDefaultPowerRegistry,
  type PowerNodeRegistry,
} from "../powerLab/registry";
import type { SavedPowerBuildEntry } from "../powerLab/types";
import {
  POWER_LIBRARY_MAX_REVISIONS,
  POWER_LIBRARY_SCHEMA_VERSION,
  type PowerLibraryPersistedPayload,
  type PowerLibraryStorageStatus,
  type PowerLibraryValidationOptions,
} from "./types";
import {
  cloneJsonSafe,
  parseAndCheckJsonEnvelope,
  validatePersistedLibraryPayload,
  validateUntrustedPowerRecipe,
} from "./validation";

/** Outcome returned when loading or migrating a persisted library payload. */
export interface LibraryMigrationResult {
  migratedFromVersion: number | null;
  payload: PowerLibraryPersistedPayload;
  status: PowerLibraryStorageStatus;
  warnings: string[];
}

/**
 * Builds an empty, valid `v1` persisted library payload.
 * @param defaultSeed - Default deterministic simulation seed
 * @param nowIso - ISO timestamp
 * @returns Fresh empty `PowerLibraryPersistedPayload`
 */
export function createEmptyLibraryPayload(
  defaultSeed = 42,
  nowIso: string = new Date(0).toISOString(),
): PowerLibraryPersistedPayload {
  return {
    activeDraft: null,
    defaultSeed:
      typeof defaultSeed === "number" && Number.isFinite(defaultSeed)
        ? Math.max(0, Math.floor(defaultSeed))
        : 42,
    items: [],
    loadouts: [],
    recentTests: [],
    recipes: [],
    scenarios: [],
    schemaVersion: POWER_LIBRARY_SCHEMA_VERSION,
    subtrees: [],
    updatedAtIso: nowIso,
  };
}

/**
 * Explicitly migrates a legacy `schemaVersion: 0` recipe object to the current
 * `POWER_RECIPE_SCHEMA_VERSION` (`1`) and validates the resulting recipe.
 * Unsupported future versions (`> 1`) and invalid structures fail closed.
 *
 * @param raw - Unknown recipe JSON string or object
 * @param options - Optional validation options and injected registry
 * @returns Migrated `PowerRecipe` or actionable error message
 */
export function migratePowerRecipe(
  raw: unknown,
  options?: PowerLibraryValidationOptions,
):
  | { migratedFromVersion: number | null; ok: true; recipe: PowerRecipe }
  | { error: string; ok: false } {
  const checked = parseAndCheckJsonEnvelope(raw, options?.maxBytes);
  if (!checked.ok) {
    return { error: checked.errors.join(" "), ok: false };
  }
  if (
    !checked.value ||
    typeof checked.value !== "object" ||
    Array.isArray(checked.value)
  ) {
    return { error: "Recipe payload must be a JSON object.", ok: false };
  }

  const candidate = checked.value as Record<string, unknown>;
  const version = candidate.schemaVersion;

  if (version === POWER_RECIPE_SCHEMA_VERSION) {
    const validated = validateUntrustedPowerRecipe(candidate, options);
    if (!validated.ok) {
      return { error: validated.errors.join(" "), ok: false };
    }
    return { migratedFromVersion: null, ok: true, recipe: validated.value };
  }

  if (version === 0 || version === undefined) {
    const upgraded: Record<string, unknown> = {
      ...cloneJsonSafe(candidate),
      description:
        typeof candidate.description === "string" ? candidate.description : "",
      schemaVersion: POWER_RECIPE_SCHEMA_VERSION,
      tags: Array.isArray(candidate.tags) ? candidate.tags : [],
    };
    const validated = validateUntrustedPowerRecipe(upgraded, options);
    if (!validated.ok) {
      return {
        error: `Failed to migrate v0 recipe: ${validated.errors.join(" ")}`,
        ok: false,
      };
    }
    return {
      migratedFromVersion: typeof version === "number" ? version : 0,
      ok: true,
      recipe: validated.value,
    };
  }

  return {
    error: `Unsupported recipe schemaVersion '${String(version)}' (latest supported is ${POWER_RECIPE_SCHEMA_VERSION}).`,
    ok: false,
  };
}

function recoverLegacyRecipeArray(
  entries: readonly unknown[],
  registry: PowerNodeRegistry,
  nowIso: string,
): { recipes: SavedPowerBuildEntry[]; warnings: string[] } {
  const recipes: SavedPowerBuildEntry[] = [];
  const warnings: string[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < entries.length; i += 1) {
    const raw = entries[i];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      warnings.push(`Skipped invalid legacy entry at index ${i}.`);
      continue;
    }
    const item = raw as Record<string, unknown>;
    const migratedRecipe = migratePowerRecipe(item.recipe, { registry });
    if (!migratedRecipe.ok) {
      warnings.push(
        `Skipped corrupted legacy entry at index ${i}: ${migratedRecipe.error}`,
      );
      continue;
    }
    const entryId =
      typeof item.id === "string" && item.id.trim().length > 0
        ? item.id
        : migratedRecipe.recipe.id;
    if (seenIds.has(entryId)) {
      warnings.push(`Skipped duplicate legacy entry id '${entryId}'.`);
      continue;
    }
    seenIds.add(entryId);

    const safeRevisions: SavedPowerBuildEntry["revisions"] = [];
    if (Array.isArray(item.revisions)) {
      for (const rev of item.revisions.slice(-POWER_LIBRARY_MAX_REVISIONS)) {
        if (!rev || typeof rev !== "object" || Array.isArray(rev)) continue;
        const revObj = rev as Record<string, unknown>;
        const revRecipe = migratePowerRecipe(revObj.recipe, { registry });
        if (!revRecipe.ok) continue;
        const savedAtIso =
          typeof revObj.savedAtIso === "string" &&
          !Number.isNaN(Date.parse(revObj.savedAtIso))
            ? revObj.savedAtIso
            : nowIso;
        safeRevisions.push({ recipe: revRecipe.recipe, savedAtIso });
      }
    }

    const createdAtIso =
      typeof item.createdAtIso === "string" &&
      !Number.isNaN(Date.parse(item.createdAtIso))
        ? item.createdAtIso
        : nowIso;
    const updatedAtIso =
      typeof item.updatedAtIso === "string" &&
      !Number.isNaN(Date.parse(item.updatedAtIso))
        ? item.updatedAtIso
        : createdAtIso;
    const scenarioSeed =
      typeof item.scenarioSeed === "number" &&
      Number.isFinite(item.scenarioSeed) &&
      item.scenarioSeed >= 0
        ? Math.floor(item.scenarioSeed)
        : 42;
    const name =
      typeof item.name === "string" && item.name.trim().length > 0
        ? item.name.trim().slice(0, 128)
        : migratedRecipe.recipe.name;

    recipes.push({
      createdAtIso,
      favorite: Boolean(item.favorite),
      id: entryId,
      name,
      recipe: migratedRecipe.recipe,
      revisions: safeRevisions,
      scenarioSeed,
      updatedAtIso,
    });
  }

  return { recipes, warnings };
}

/**
 * Parses and migrates a raw JSON string from local storage into a validated
 * `v1` `PowerLibraryPersistedPayload`. Handles:
 * - Current `v1` payloads (validated strictly)
 * - Legacy `v0` raw `SavedPowerBuildEntry[]` arrays from `powerLab/storage.ts`
 * - Legacy `v0` object envelopes `{ schemaVersion: 0, recipes: [...] }`
 * - Corrupted JSON or unsupported future versions (fails safely to empty payload with warnings)
 *
 * @param rawJson - Raw JSON string read from storage
 * @param options - Optional registry, default seed, and clock timestamp
 * @returns Migrated payload, storage status, and actionable warnings
 */
export function migrateLibraryStoragePayload(
  rawJson: string,
  options?: {
    defaultSeed?: number;
    nowIso?: string;
    registry?: PowerNodeRegistry;
  },
): LibraryMigrationResult {
  const registry = options?.registry ?? createDefaultPowerRegistry();
  const nowIso = options?.nowIso ?? new Date(0).toISOString();
  const defaultSeed = options?.defaultSeed ?? 42;

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      migratedFromVersion: null,
      payload: createEmptyLibraryPayload(defaultSeed, nowIso),
      status: "corrupted",
      warnings: [
        "Stored Power Library JSON is corrupted and could not be parsed. Starting with an empty library.",
      ],
    };
  }

  // Case 1: Legacy v0 raw SavedPowerBuildEntry[] array (coordinator storage.ts format)
  if (Array.isArray(parsed)) {
    const recovered = recoverLegacyRecipeArray(parsed, registry, nowIso);
    const payload = createEmptyLibraryPayload(defaultSeed, nowIso);
    payload.recipes = recovered.recipes;
    return {
      migratedFromVersion: 0,
      payload,
      status: "migrated",
      warnings: [
        `Migrated ${recovered.recipes.length} saved recipe(s) from legacy v0 array format to schema v${POWER_LIBRARY_SCHEMA_VERSION}.`,
        ...recovered.warnings,
      ],
    };
  }

  if (!parsed || typeof parsed !== "object") {
    return {
      migratedFromVersion: null,
      payload: createEmptyLibraryPayload(defaultSeed, nowIso),
      status: "corrupted",
      warnings: [
        "Stored Power Library payload is not a JSON object or legacy array. Starting with an empty library.",
      ],
    };
  }

  const root = parsed as Record<string, unknown>;
  const version = root.schemaVersion;

  // Case 2: Current v1 payload
  if (version === POWER_LIBRARY_SCHEMA_VERSION) {
    const validated = validatePersistedLibraryPayload(root, { registry });
    if (validated.ok) {
      return {
        migratedFromVersion: null,
        payload: validated.value,
        status: "ready",
        warnings: [],
      };
    }
    return {
      migratedFromVersion: null,
      payload: createEmptyLibraryPayload(defaultSeed, nowIso),
      status: "corrupted",
      warnings: [
        `Stored Power Library v${POWER_LIBRARY_SCHEMA_VERSION} payload failed validation: ${validated.errors.join(" ")}`,
      ],
    };
  }

  // Case 3: Legacy v0 object envelope
  if (version === 0) {
    const rawRecipes = Array.isArray(root.recipes) ? root.recipes : [];
    const recovered = recoverLegacyRecipeArray(rawRecipes, registry, nowIso);
    const payload = createEmptyLibraryPayload(
      typeof root.defaultSeed === "number" ? root.defaultSeed : defaultSeed,
      nowIso,
    );
    payload.recipes = recovered.recipes;
    return {
      migratedFromVersion: 0,
      payload,
      status: "migrated",
      warnings: [
        `Migrated Power Library from schema v0 to v${POWER_LIBRARY_SCHEMA_VERSION}.`,
        ...recovered.warnings,
      ],
    };
  }

  // Case 4: Unsupported future or unknown schemaVersion
  return {
    migratedFromVersion: null,
    payload: createEmptyLibraryPayload(defaultSeed, nowIso),
    status: "corrupted",
    warnings: [
      `Unsupported stored Power Library schemaVersion '${String(version)}' (supported: ${POWER_LIBRARY_SCHEMA_VERSION}).`,
    ],
  };
}
