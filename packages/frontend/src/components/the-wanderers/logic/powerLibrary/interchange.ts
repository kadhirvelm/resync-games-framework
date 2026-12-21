import {
  POWER_MAX_IMPORT_BYTES,
  type PowerEffectNode,
  type PowerRecipe,
} from "@resync-game-framework/api";
import {
  POWER_LIBRARY_SCHEMA_VERSION,
  type PowerLibraryBundle,
  type PowerLibraryResult,
  type PowerLibraryValidationOptions,
} from "./types";
import {
  cloneJsonSafe,
  getUtf8ByteLength,
  validatePowerEffectSubtree,
  validateUntrustedLibraryBundle,
  validateUntrustedPowerRecipe,
} from "./validation";

/**
 * Validates and exports a single `PowerRecipe` to formatted JSON.
 * Rejects recipes exceeding `POWER_MAX_IMPORT_BYTES` or containing invalid data.
 *
 * @param recipe - Recipe to export
 * @param options - Optional validation options
 * @returns Formatted JSON string or validation error
 */
export function exportRecipeJson(
  recipe: PowerRecipe,
  options?: PowerLibraryValidationOptions,
): PowerLibraryResult<string> {
  const checked = validateUntrustedPowerRecipe(recipe, options);
  if (!checked.ok) {
    return checked;
  }
  const serialized = JSON.stringify(checked.value, null, 2);
  const maxBytes = options?.maxBytes ?? POWER_MAX_IMPORT_BYTES;
  const byteLength = getUtf8ByteLength(serialized);
  if (byteLength > maxBytes) {
    return {
      code: "VALIDATION_FAILED",
      errors: [
        `Exported recipe (${byteLength} bytes) exceeds maximum limit of ${maxBytes} bytes.`,
      ],
      ok: false,
    };
  }
  return { data: serialized, ok: true };
}

/**
 * Strictly parses and validates an untrusted recipe JSON string or object.
 * @param rawInput - Raw JSON string or candidate object
 * @param options - Optional validation bounds and injected `PowerNodeRegistry`
 * @returns Validated deep-cloned `PowerRecipe` or actionable error details
 */
export function importRecipeJson(
  rawInput: unknown,
  options?: PowerLibraryValidationOptions,
): PowerLibraryResult<PowerRecipe> {
  const checked = validateUntrustedPowerRecipe(rawInput, options);
  if (!checked.ok) {
    return checked;
  }
  return { data: checked.value, ok: true };
}

/**
 * Validates and exports a reusable effect node subtree (`PowerEffectNode[]`) to formatted JSON.
 * @param nodes - Effect node subtree to export
 * @param options - Optional validation options
 * @returns Formatted JSON string or validation error
 */
export function exportSubtreeJson(
  nodes: readonly PowerEffectNode[],
  options?: PowerLibraryValidationOptions,
): PowerLibraryResult<string> {
  const checked = validatePowerEffectSubtree(nodes, options);
  if (!checked.ok) {
    return checked;
  }
  const serialized = JSON.stringify(checked.value, null, 2);
  const maxBytes = options?.maxBytes ?? POWER_MAX_IMPORT_BYTES;
  const byteLength = getUtf8ByteLength(serialized);
  if (byteLength > maxBytes) {
    return {
      code: "VALIDATION_FAILED",
      errors: [
        `Exported subtree (${byteLength} bytes) exceeds maximum limit of ${maxBytes} bytes.`,
      ],
      ok: false,
    };
  }
  return { data: serialized, ok: true };
}

/**
 * Strictly parses and validates an untrusted effect node subtree JSON payload.
 * @param rawInput - Raw JSON string or candidate array
 * @param options - Optional validation bounds and injected `PowerNodeRegistry`
 * @returns Validated deep-cloned node array or actionable errors
 */
export function importSubtreeJson(
  rawInput: unknown,
  options?: PowerLibraryValidationOptions,
): PowerLibraryResult<PowerEffectNode[]> {
  const checked = validatePowerEffectSubtree(rawInput, options);
  if (!checked.ok) {
    return checked;
  }
  return { data: checked.value, ok: true };
}

/**
 * Validates and exports a full `PowerLibraryBundle` to formatted JSON.
 * @param bundle - Library bundle to serialize
 * @param options - Optional validation options
 * @returns Formatted JSON string or validation error
 */
export function exportLibraryBundleJson(
  bundle: Omit<PowerLibraryBundle, "kind" | "schemaVersion"> &
    Partial<Pick<PowerLibraryBundle, "kind" | "schemaVersion">>,
  options?: PowerLibraryValidationOptions,
): PowerLibraryResult<string> {
  const normalized: PowerLibraryBundle = {
    ...cloneJsonSafe(bundle),
    kind: "power-library-bundle",
    schemaVersion: POWER_LIBRARY_SCHEMA_VERSION,
  };
  const checked = validateUntrustedLibraryBundle(normalized, options);
  if (!checked.ok) {
    return checked;
  }
  const serialized = JSON.stringify(checked.value, null, 2);
  const maxBytes = options?.maxBytes ?? POWER_MAX_IMPORT_BYTES;
  const byteLength = getUtf8ByteLength(serialized);
  if (byteLength > maxBytes) {
    return {
      code: "VALIDATION_FAILED",
      errors: [
        `Exported library bundle (${byteLength} bytes) exceeds maximum limit of ${maxBytes} bytes.`,
      ],
      ok: false,
    };
  }
  return { data: serialized, ok: true };
}

/**
 * Strictly parses and validates an untrusted `PowerLibraryBundle` JSON string or object.
 * @param rawInput - Raw JSON string or candidate bundle object
 * @param options - Optional validation bounds, injected registry, and existing IDs for merge mode
 * @returns Validated deep-cloned `PowerLibraryBundle` or actionable errors
 */
export function importLibraryBundleJson(
  rawInput: unknown,
  options?: PowerLibraryValidationOptions & {
    existingItemIds?: ReadonlySet<string>;
    existingRecipeIds?: ReadonlySet<string>;
    existingScenarioIds?: ReadonlySet<string>;
  },
): PowerLibraryResult<PowerLibraryBundle> {
  const checked = validateUntrustedLibraryBundle(rawInput, options);
  if (!checked.ok) {
    return checked;
  }
  return { data: checked.value, ok: true };
}
