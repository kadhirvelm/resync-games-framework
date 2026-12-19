import {
  POWER_MAX_IMPORT_BYTES,
  POWER_MAX_NODE_DEPTH,
  POWER_RECIPE_SCHEMA_VERSION,
  type PowerEffectNode,
  type PowerRecipe,
  type PowerTriggerPredicateNode,
  validatePowerRecipeEnvelope,
} from "@resync-game-framework/api";
import type { ItemDefinition } from "../../data/regionContent";
import {
  createDefaultPowerRegistry,
  getPowerNode,
  type PowerNodeRegistry,
  validateRegisteredNodeOrFail,
} from "../powerLab/registry";
import type {
  ArenaScenarioConfig,
  SavedPowerBuildEntry,
} from "../powerLab/types";
import {
  type LibraryValidationResult,
  POWER_LIBRARY_MAX_BUNDLE_ENTRIES,
  POWER_LIBRARY_MAX_FANOUT,
  POWER_LIBRARY_MAX_ID_LENGTH,
  POWER_LIBRARY_MAX_PARAMS_PER_NODE,
  POWER_LIBRARY_MAX_PREDICATE_DEPTH,
  POWER_LIBRARY_MAX_RAW_DEPTH,
  POWER_LIBRARY_MAX_REVISIONS,
  POWER_LIBRARY_MAX_STRING_LENGTH,
  POWER_LIBRARY_MAX_TAGS,
  POWER_LIBRARY_MAX_TOTAL_NODES,
  POWER_LIBRARY_SCHEMA_VERSION,
  type PowerLibraryBundle,
  type PowerLibraryErrorCode,
  type PowerLibraryPersistedPayload,
  type PowerLibraryValidationOptions,
  type RecentTestRecord,
  type SavedItemDefinitionEntry,
  type SavedLoadoutEntry,
  type SavedPowerSubtreeEntry,
  type SavedScenarioEntry,
} from "./types";

const SAFE_ID_PATTERN = /^[A-Za-z0-9._:-]+$/;
const SAFE_COLOR_PATTERN =
  /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

const FORBIDDEN_OBJECT_KEYS = new Set([
  "__proto__",
  "constructor",
  "prototype",
]);

const FORBIDDEN_CREDENTIAL_KEYS = new Set([
  "accesstoken",
  "apikey",
  "authorization",
  "bearer",
  "cookie",
  "credential",
  "credentials",
  "passwd",
  "password",
  "privatekey",
  "refreshtoken",
  "secret",
  "token",
]);

const ALLOWED_SOURCES = new Set([
  "ability",
  "aura",
  "character-passive",
  "companion",
  "item",
  "movement",
]);

const ALLOWED_ACTIVATION_MODES = new Set([
  "active-press",
  "charge-release",
  "channel",
  "passive",
  "periodic",
  "recast",
  "triggered",
]);

const ALLOWED_SLOT_HINTS = new Set<string | number>([
  0,
  1,
  2,
  "basic-melee",
  "basic-ranged",
  "dodge",
]);

const ALLOWED_TARGETING_MODES = new Set([
  "aim-direction",
  "ally-lowest-hp",
  "cursor-point",
  "nearest-enemy",
  "self",
]);

const ALLOWED_DELIVERIES = new Set([
  "area",
  "aura",
  "beam",
  "companion",
  "construct",
  "defense",
  "melee",
  "movement",
  "projectile",
]);

const ALLOWED_GEOMETRY_PATTERNS = new Set([
  "arc",
  "beam",
  "burst",
  "cone",
  "cross",
  "flurry",
  "line",
  "orbit",
  "parallel",
  "point",
  "ring",
  "single",
]);

const ALLOWED_NODE_CATEGORIES = new Set([
  "aura",
  "behavior",
  "companion",
  "construct",
  "cooldown-loop",
  "damage",
  "defense",
  "mark",
  "movement",
  "passive",
  "payload",
  "preset",
  "resource",
  "spatial",
  "status",
  "trigger",
  "weapon",
]);

const ALLOWED_NODE_TIMINGS = new Set([
  "on-bounce",
  "on-cast",
  "on-channel-tick",
  "on-dash-end",
  "on-dash-start",
  "on-detonate",
  "on-expire",
  "on-field-cross",
  "on-hit",
  "on-hurt",
  "on-impact",
  "on-kill",
  "on-land",
  "on-perfect-dodge",
  "on-periodic",
  "on-return",
  "on-spawn",
  "passive",
]);

const ALLOWED_ORIGIN_MODES = new Set([
  "caster",
  "companion",
  "impact-point",
  "victim",
]);

const ALLOWED_TARGET_MODES = new Set([
  "allies-in-radius",
  "enemies-in-radius",
  "hit-target",
  "nearest-enemy",
  "self",
]);

const ALLOWED_STACKING_MODES = new Set([
  "add-stacks",
  "independent",
  "max-magnitude",
  "refresh-duration",
  "replace",
]);

const ALLOWED_DURATION_KINDS = new Set(["instant", "persistent", "seconds"]);

const ALLOWED_ITEM_RARITIES = new Set(["rare", "relic"]);

const ALLOWED_ARENA_PRESETS = new Set([
  "boss",
  "cluster",
  "companion-pack",
  "conduct-triad",
  "confined-arena",
  "elemental-arena",
  "firing-squad",
  "infinite-dummy",
  "line",
  "moving-targets",
  "simulated-coop",
  "single-dummy",
  "surround",
]);

const ALLOWED_ENEMY_ARCHETYPES = new Set(["meadow-boss", "slime", "sprite"]);

const ALLOWED_PARTY_SIZES = new Set([1, 2, 3, 4]);

const utf8Encoder = new TextEncoder();

/**
 * Measures the UTF-8 byte length of a string.
 * @param text - Input string
 * @returns Encoded UTF-8 byte count
 */
export function getUtf8ByteLength(text: string): number {
  return utf8Encoder.encode(text).byteLength;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function normalizeCredentialKey(key: string): string {
  return key.toLowerCase().replace(/[-_]/g, "");
}

function isForbiddenNonJsonInstance(value: object): string | null {
  if (value instanceof Date) return "Date instance";
  if (value instanceof RegExp) return "RegExp instance";
  if (value instanceof Map) return "Map instance";
  if (value instanceof Set) return "Set instance";
  if (value instanceof WeakMap) return "WeakMap instance";
  if (value instanceof WeakSet) return "WeakSet instance";
  if (value instanceof Error) return "Error instance";
  if (value instanceof Promise) return "Promise instance";
  if (typeof ArrayBuffer !== "undefined") {
    if (value instanceof ArrayBuffer) return "ArrayBuffer/media buffer";
    if (ArrayBuffer.isView(value)) return "TypedArray/DataView buffer";
  }
  if (typeof Blob !== "undefined" && value instanceof Blob) {
    return "Blob/media buffer";
  }
  return null;
}

function scanJsonSafety(
  value: unknown,
  path: string,
  depth: number,
  ancestors: WeakSet<object>,
  errors: string[],
): void {
  if (errors.length >= 20) return;

  if (
    value === null ||
    typeof value === "boolean" ||
    typeof value === "string"
  ) {
    return;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      errors.push(
        `${path} must be a finite number (rejected ${String(value)}).`,
      );
    }
    return;
  }
  if (
    typeof value === "function" ||
    typeof value === "symbol" ||
    typeof value === "bigint"
  ) {
    errors.push(`${path} contains non-serializable ${typeof value}.`);
    return;
  }
  if (typeof value === "undefined") {
    return;
  }

  const obj = value as object;
  const forbiddenInstance = isForbiddenNonJsonInstance(obj);
  if (forbiddenInstance) {
    errors.push(`${path} contains forbidden ${forbiddenInstance}.`);
    return;
  }

  if (ancestors.has(obj)) {
    errors.push(`${path} contains a circular reference cycle.`);
    return;
  }

  if (depth > POWER_LIBRARY_MAX_RAW_DEPTH) {
    errors.push(
      `${path} exceeds maximum JSON nesting depth (${POWER_LIBRARY_MAX_RAW_DEPTH}).`,
    );
    return;
  }

  ancestors.add(obj);
  try {
    if (Array.isArray(obj)) {
      for (let i = 0; i < obj.length; i += 1) {
        scanJsonSafety(obj[i], `${path}[${i}]`, depth + 1, ancestors, errors);
        if (errors.length >= 20) break;
      }
      return;
    }

    if (!isPlainRecord(obj)) {
      errors.push(
        `${path} must be a plain JSON object (rejected non-plain object/ref).`,
      );
      return;
    }

    const keys = Object.getOwnPropertyNames(obj);
    for (const key of keys) {
      if (FORBIDDEN_OBJECT_KEYS.has(key)) {
        errors.push(`${path}.${key} uses forbidden prototype key '${key}'.`);
        continue;
      }
      if (FORBIDDEN_CREDENTIAL_KEYS.has(normalizeCredentialKey(key))) {
        errors.push(
          `${path}.${key} uses forbidden credential-like key '${key}'.`,
        );
        continue;
      }
      if (key === "current" && keys.length === 1) {
        errors.push(
          `${path} appears to be a React ref object and cannot be serialized.`,
        );
        continue;
      }
      scanJsonSafety(obj[key], `${path}.${key}`, depth + 1, ancestors, errors);
      if (errors.length >= 20) break;
    }
  } finally {
    ancestors.delete(obj);
  }
}

/**
 * Parses an untrusted JSON string or inspects an unknown JS value for byte
 * limits, JSON syntax, cycles, prototype pollution, forbidden credential keys,
 * and non-JSON-safe types (functions, refs, buffers, Infinity/NaN).
 *
 * @param input - Untrusted JSON string or unknown object
 * @param maxBytes - Maximum permitted UTF-8 byte size
 * @returns Parsed safe root value or fail-closed errors
 */
export function parseAndCheckJsonEnvelope(
  input: unknown,
  maxBytes: number = POWER_MAX_IMPORT_BYTES,
): LibraryValidationResult<unknown> {
  if (typeof input === "string") {
    const byteLength = getUtf8ByteLength(input);
    if (byteLength > maxBytes) {
      return {
        code: "VALIDATION_FAILED",
        errors: [
          `Serialized payload (${byteLength} bytes) exceeds maximum limit of ${maxBytes} bytes.`,
        ],
        ok: false,
      };
    }

    let parsed: unknown;
    try {
      // Reject __proto__ / constructor / prototype even before constructing objects
      parsed = JSON.parse(input, (key, value) => {
        if (FORBIDDEN_OBJECT_KEYS.has(key)) {
          throw new Error(`Forbidden prototype key '${key}' in JSON.`);
        }
        return value;
      });
    } catch (err) {
      const detail =
        err instanceof Error ? err.message : "Invalid JSON syntax.";
      return {
        code: "INVALID_DATA",
        errors: [detail],
        ok: false,
      };
    }

    const safetyErrors: string[] = [];
    scanJsonSafety(parsed, "$", 0, new WeakSet<object>(), safetyErrors);
    if (safetyErrors.length > 0) {
      return {
        code: "VALIDATION_FAILED",
        errors: safetyErrors,
        ok: false,
      };
    }
    return { ok: true, value: parsed };
  }

  const safetyErrors: string[] = [];
  scanJsonSafety(input, "$", 0, new WeakSet<object>(), safetyErrors);
  if (safetyErrors.length > 0) {
    return {
      code: "VALIDATION_FAILED",
      errors: safetyErrors,
      ok: false,
    };
  }

  let serialized: string;
  try {
    serialized = JSON.stringify(input);
  } catch {
    return {
      code: "INVALID_DATA",
      errors: ["Payload could not be safely serialized as JSON."],
      ok: false,
    };
  }
  const byteLength = getUtf8ByteLength(serialized);
  if (byteLength > maxBytes) {
    return {
      code: "VALIDATION_FAILED",
      errors: [
        `Serialized payload (${byteLength} bytes) exceeds maximum limit of ${maxBytes} bytes.`,
      ],
      ok: false,
    };
  }

  return { ok: true, value: input };
}

/**
 * Produces a deep JSON-safe clone without sharing mutable references.
 * @param value - JSON-safe value to clone
 * @returns Independent deep copy
 */
export function cloneJsonSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function validateId(
  value: unknown,
  label: string,
  errors: string[],
): value is string {
  if (typeof value !== "string" || value.length === 0) {
    errors.push(`${label} must be a non-empty string identifier.`);
    return false;
  }
  if (value.length > POWER_LIBRARY_MAX_ID_LENGTH) {
    errors.push(
      `${label} exceeds maximum length of ${POWER_LIBRARY_MAX_ID_LENGTH} characters.`,
    );
    return false;
  }
  if (!SAFE_ID_PATTERN.test(value)) {
    errors.push(
      `${label} '${value}' contains invalid characters (allowed: letters, digits, '.', '_', ':', '-').`,
    );
    return false;
  }
  return true;
}

function validateBoundedString(
  value: unknown,
  label: string,
  errors: string[],
  options?: { allowEmpty?: boolean; maxLength?: number },
): value is string {
  const maxLength = options?.maxLength ?? POWER_LIBRARY_MAX_STRING_LENGTH;
  if (typeof value !== "string") {
    errors.push(`${label} must be a string.`);
    return false;
  }
  if (!options?.allowEmpty && value.trim().length === 0) {
    errors.push(`${label} must be a non-empty string.`);
    return false;
  }
  if (value.length > maxLength) {
    errors.push(`${label} exceeds maximum length of ${maxLength} characters.`);
    return false;
  }
  return true;
}

function validateIsoTimestamp(
  value: unknown,
  label: string,
  errors: string[],
): value is string {
  if (!validateBoundedString(value, label, errors, { maxLength: 64 })) {
    return false;
  }
  if (Number.isNaN(Date.parse(value))) {
    errors.push(`${label} '${value}' is not a valid ISO timestamp.`);
    return false;
  }
  return true;
}

function validateFiniteNumberInRange(
  value: unknown,
  label: string,
  min: number,
  max: number,
  errors: string[],
  options?: { integer?: boolean; optional?: boolean },
): boolean {
  if (value === undefined && options?.optional) return true;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    errors.push(`${label} must be a finite number.`);
    return false;
  }
  if (options?.integer && !Number.isInteger(value)) {
    errors.push(`${label} must be an integer.`);
    return false;
  }
  if (value < min || value > max) {
    errors.push(`${label} must be between ${min} and ${max} (got ${value}).`);
    return false;
  }
  return true;
}

function validateTags(value: unknown, label: string, errors: string[]): void {
  if (!Array.isArray(value)) {
    errors.push(`${label} must be an array of strings.`);
    return;
  }
  if (value.length > POWER_LIBRARY_MAX_TAGS) {
    errors.push(`${label} exceeds maximum count of ${POWER_LIBRARY_MAX_TAGS}.`);
    return;
  }
  for (let i = 0; i < value.length; i += 1) {
    validateBoundedString(value[i], `${label}[${i}]`, errors, {
      allowEmpty: false,
      maxLength: 64,
    });
  }
}

function validateTriggerPredicate(
  value: unknown,
  label: string,
  depth: number,
  errors: string[],
): void {
  if (depth > POWER_LIBRARY_MAX_PREDICATE_DEPTH) {
    errors.push(
      `${label} exceeds maximum predicate nesting depth (${POWER_LIBRARY_MAX_PREDICATE_DEPTH}).`,
    );
    return;
  }
  if (!isPlainRecord(value)) {
    errors.push(`${label} must be a predicate object.`);
    return;
  }
  const pred = value as Partial<PowerTriggerPredicateNode>;
  switch (pred.kind) {
    case "always":
      return;
    case "target-has-status":
      validateBoundedString(pred.status, `${label}.status`, errors, {
        maxLength: 64,
      });
      return;
    case "target-hp-below":
    case "player-hp-below":
    case "player-hp-above":
    case "mana-below":
      validateFiniteNumberInRange(pred.ratio, `${label}.ratio`, 0, 1, errors);
      return;
    case "combo-step-equals":
      validateFiniteNumberInRange(pred.step, `${label}.step`, 0, 20, errors, {
        integer: true,
      });
      return;
    case "distance-below":
      validateFiniteNumberInRange(
        pred.distance,
        `${label}.distance`,
        0,
        100,
        errors,
      );
      return;
    case "nth-count":
      validateFiniteNumberInRange(pred.n, `${label}.n`, 1, 1000, errors, {
        integer: true,
      });
      return;
    case "and":
    case "or":
      if (!Array.isArray(pred.predicates)) {
        errors.push(`${label}.predicates must be an array.`);
        return;
      }
      if (pred.predicates.length > POWER_LIBRARY_MAX_FANOUT) {
        errors.push(
          `${label}.predicates exceeds maximum fan-out of ${POWER_LIBRARY_MAX_FANOUT}.`,
        );
        return;
      }
      for (let i = 0; i < pred.predicates.length; i += 1) {
        validateTriggerPredicate(
          pred.predicates[i],
          `${label}.predicates[${i}]`,
          depth + 1,
          errors,
        );
      }
      return;
    case "not":
      validateTriggerPredicate(
        pred.predicate,
        `${label}.predicate`,
        depth + 1,
        errors,
      );
      return;
    default:
      errors.push(
        `${label}.kind '${String(pred.kind)}' is not a supported trigger predicate.`,
      );
  }
}

interface NodeValidationState {
  maxDepth: number;
  maxFanOut: number;
  maxTotalNodes: number;
  registry?: PowerNodeRegistry;
  requireExecutableNodes: boolean;
  seenNodeIds: Set<string>;
  skipParameterBounds: boolean;
  totalNodes: number;
}

function validateEffectNodeParams(
  node: Partial<PowerEffectNode>,
  label: string,
  state: NodeValidationState,
  errors: string[],
): void {
  if (!isPlainRecord(node.params)) {
    errors.push(`${label}.params must be a plain object.`);
    return;
  }
  const paramEntries = Object.entries(node.params);
  if (paramEntries.length > POWER_LIBRARY_MAX_PARAMS_PER_NODE) {
    errors.push(
      `${label}.params exceeds maximum key count of ${POWER_LIBRARY_MAX_PARAMS_PER_NODE}.`,
    );
    return;
  }

  const descriptor =
    state.registry && typeof node.featureId === "string"
      ? getPowerNode(state.registry, node.featureId)
      : undefined;
  const specByKey = new Map(
    (descriptor?.parameters ?? []).map((spec) => [spec.key, spec]),
  );

  for (const [key, val] of paramEntries) {
    if (typeof val === "number") {
      if (!Number.isFinite(val)) {
        errors.push(`${label}.params.${key} must be a finite number.`);
        continue;
      }
      const spec = specByKey.get(key);
      if (spec && !state.skipParameterBounds && spec.kind === "number") {
        if (spec.min !== undefined && val < spec.min) {
          errors.push(
            `${label}.params.${key} (${val}) is below minimum ${spec.min}.`,
          );
        }
        if (spec.max !== undefined && val > spec.max) {
          errors.push(
            `${label}.params.${key} (${val}) exceeds maximum ${spec.max}.`,
          );
        }
      }
      continue;
    }
    if (typeof val === "boolean") continue;
    if (typeof val === "string") {
      if (val.length > POWER_LIBRARY_MAX_STRING_LENGTH) {
        errors.push(
          `${label}.params.${key} exceeds maximum length of ${POWER_LIBRARY_MAX_STRING_LENGTH}.`,
        );
      }
      continue;
    }
    errors.push(
      `${label}.params.${key} must be a boolean, finite number, or string.`,
    );
  }
}

function validateEffectNodeTreeInternal(
  nodes: unknown,
  label: string,
  depth: number,
  state: NodeValidationState,
  errors: string[],
): void {
  if (!Array.isArray(nodes)) {
    errors.push(`${label} must be an array of effect nodes.`);
    return;
  }
  if (depth > state.maxDepth) {
    errors.push(
      `${label} exceeds maximum effect tree depth of ${state.maxDepth}.`,
    );
    return;
  }
  if (nodes.length > state.maxFanOut) {
    errors.push(
      `${label} exceeds maximum fan-out of ${state.maxFanOut} sibling nodes.`,
    );
    return;
  }

  for (let i = 0; i < nodes.length; i += 1) {
    const raw = nodes[i];
    const nodeLabel = `${label}[${i}]`;
    state.totalNodes += 1;
    if (state.totalNodes > state.maxTotalNodes) {
      errors.push(
        `${label} exceeds maximum total node count of ${state.maxTotalNodes}.`,
      );
      return;
    }
    if (!isPlainRecord(raw)) {
      errors.push(`${nodeLabel} must be an effect node object.`);
      continue;
    }
    const node = raw as Partial<PowerEffectNode>;

    if (validateId(node.nodeId, `${nodeLabel}.nodeId`, errors)) {
      if (state.seenNodeIds.has(node.nodeId)) {
        errors.push(
          `Duplicate or cyclic effect nodeId '${node.nodeId}' at ${nodeLabel}.`,
        );
      } else {
        state.seenNodeIds.add(node.nodeId);
      }
    }

    if (
      validateId(node.featureId, `${nodeLabel}.featureId`, errors) &&
      state.registry
    ) {
      const reg = validateRegisteredNodeOrFail(state.registry, {
        featureId: node.featureId,
      });
      if (!reg.ok) {
        if (reg.code === "UNKNOWN_POWER_NODE") {
          errors.push(`${nodeLabel}: ${reg.message}`);
        } else if (state.requireExecutableNodes) {
          errors.push(`${nodeLabel}: ${reg.message}`);
        }
      }
    }

    if (!ALLOWED_NODE_CATEGORIES.has(String(node.category))) {
      errors.push(
        `${nodeLabel}.category '${String(node.category)}' is not a valid effect node category.`,
      );
    }

    if (!ALLOWED_NODE_TIMINGS.has(String(node.timing))) {
      errors.push(
        `${nodeLabel}.timing '${String(node.timing)}' is not a valid effect timing.`,
      );
    }

    if (
      node.originMode !== undefined &&
      !ALLOWED_ORIGIN_MODES.has(String(node.originMode))
    ) {
      errors.push(
        `${nodeLabel}.originMode '${String(node.originMode)}' is not valid.`,
      );
    }

    if (
      node.targetMode !== undefined &&
      !ALLOWED_TARGET_MODES.has(String(node.targetMode))
    ) {
      errors.push(
        `${nodeLabel}.targetMode '${String(node.targetMode)}' is not valid.`,
      );
    }

    if (
      node.stackingMode !== undefined &&
      !ALLOWED_STACKING_MODES.has(String(node.stackingMode))
    ) {
      errors.push(
        `${nodeLabel}.stackingMode '${String(node.stackingMode)}' is not valid.`,
      );
    }

    if (node.canChain !== undefined && typeof node.canChain !== "boolean") {
      errors.push(`${nodeLabel}.canChain must be a boolean.`);
    }

    validateFiniteNumberInRange(
      node.chance,
      `${nodeLabel}.chance`,
      0,
      1,
      errors,
      { optional: true },
    );
    validateFiniteNumberInRange(
      node.internalCooldownSeconds,
      `${nodeLabel}.internalCooldownSeconds`,
      0,
      300,
      errors,
      { optional: true },
    );

    if (node.duration !== undefined) {
      if (!isPlainRecord(node.duration)) {
        errors.push(`${nodeLabel}.duration must be an object.`);
      } else {
        const dur = node.duration as { kind?: unknown; seconds?: unknown };
        if (!ALLOWED_DURATION_KINDS.has(String(dur.kind))) {
          errors.push(
            `${nodeLabel}.duration.kind '${String(dur.kind)}' is not valid.`,
          );
        } else if (dur.kind === "seconds") {
          validateFiniteNumberInRange(
            dur.seconds,
            `${nodeLabel}.duration.seconds`,
            0,
            600,
            errors,
          );
        }
      }
    }

    if (node.predicate !== undefined) {
      validateTriggerPredicate(
        node.predicate,
        `${nodeLabel}.predicate`,
        0,
        errors,
      );
    }

    validateEffectNodeParams(node, nodeLabel, state, errors);

    if (node.children !== undefined) {
      validateEffectNodeTreeInternal(
        node.children,
        `${nodeLabel}.children`,
        depth + 1,
        state,
        errors,
      );
    }
  }
}

function validateRecipeObject(
  candidate: unknown,
  label: string,
  options: PowerLibraryValidationOptions,
  errors: string[],
): PowerLibraryErrorCode | null {
  if (!isPlainRecord(candidate)) {
    errors.push(`${label} must be a JSON object.`);
    return "INVALID_DATA";
  }

  const r = candidate as Partial<PowerRecipe>;
  if (r.schemaVersion !== POWER_RECIPE_SCHEMA_VERSION) {
    errors.push(
      `${label}.schemaVersion '${String(r.schemaVersion)}' is unsupported (expected ${POWER_RECIPE_SCHEMA_VERSION}).`,
    );
    return "UNSUPPORTED_VERSION";
  }

  validateId(r.id, `${label}.id`, errors);
  validateBoundedString(r.name, `${label}.name`, errors, { maxLength: 128 });
  validateBoundedString(r.description, `${label}.description`, errors, {
    allowEmpty: true,
    maxLength: POWER_LIBRARY_MAX_STRING_LENGTH,
  });

  if (!ALLOWED_SOURCES.has(String(r.source))) {
    errors.push(`${label}.source '${String(r.source)}' is not a valid source.`);
  }
  if (!ALLOWED_DELIVERIES.has(String(r.delivery))) {
    errors.push(
      `${label}.delivery '${String(r.delivery)}' is not a valid delivery kind.`,
    );
  }

  if (!isPlainRecord(r.activation)) {
    errors.push(`${label}.activation must be an object.`);
  } else {
    if (!ALLOWED_ACTIVATION_MODES.has(String(r.activation.mode))) {
      errors.push(
        `${label}.activation.mode '${String(r.activation.mode)}' is not valid.`,
      );
    }
    if (
      r.activation.slotHint !== undefined &&
      !ALLOWED_SLOT_HINTS.has(r.activation.slotHint)
    ) {
      errors.push(
        `${label}.activation.slotHint '${String(r.activation.slotHint)}' is not valid.`,
      );
    }
    validateFiniteNumberInRange(
      r.activation.chargeMaxSeconds,
      `${label}.activation.chargeMaxSeconds`,
      0,
      30,
      errors,
      { optional: true },
    );
    validateFiniteNumberInRange(
      r.activation.channelTickSeconds,
      `${label}.activation.channelTickSeconds`,
      0.01,
      30,
      errors,
      { optional: true },
    );
  }

  if (!isPlainRecord(r.targeting)) {
    errors.push(`${label}.targeting must be an object.`);
  } else {
    if (!ALLOWED_TARGETING_MODES.has(String(r.targeting.mode))) {
      errors.push(
        `${label}.targeting.mode '${String(r.targeting.mode)}' is not valid.`,
      );
    }
    validateFiniteNumberInRange(
      r.targeting.maxRange,
      `${label}.targeting.maxRange`,
      0,
      100,
      errors,
    );
  }

  if (!isPlainRecord(r.geometry)) {
    errors.push(`${label}.geometry must be an object.`);
  } else {
    if (!ALLOWED_GEOMETRY_PATTERNS.has(String(r.geometry.pattern))) {
      errors.push(
        `${label}.geometry.pattern '${String(r.geometry.pattern)}' is not valid.`,
      );
    }
    validateFiniteNumberInRange(
      r.geometry.count,
      `${label}.geometry.count`,
      1,
      64,
      errors,
      { integer: true },
    );
    validateFiniteNumberInRange(
      r.geometry.radius,
      `${label}.geometry.radius`,
      0,
      50,
      errors,
    );
    validateFiniteNumberInRange(
      r.geometry.range,
      `${label}.geometry.range`,
      0,
      100,
      errors,
    );
    validateFiniteNumberInRange(
      r.geometry.spreadRad,
      `${label}.geometry.spreadRad`,
      0,
      Math.PI * 2,
      errors,
      { optional: true },
    );
    validateFiniteNumberInRange(
      r.geometry.width,
      `${label}.geometry.width`,
      0,
      50,
      errors,
      { optional: true },
    );
  }

  if (!isPlainRecord(r.costs)) {
    errors.push(`${label}.costs must be an object.`);
  } else {
    validateFiniteNumberInRange(
      r.costs.manaCost,
      `${label}.costs.manaCost`,
      0,
      10000,
      errors,
    );
    validateFiniteNumberInRange(
      r.costs.cooldownSeconds,
      `${label}.costs.cooldownSeconds`,
      0,
      300,
      errors,
    );
    validateFiniteNumberInRange(
      r.costs.maxCharges,
      `${label}.costs.maxCharges`,
      1,
      20,
      errors,
      { integer: true },
    );
    validateFiniteNumberInRange(
      r.costs.heatCost,
      `${label}.costs.heatCost`,
      0,
      1000,
      errors,
      { optional: true },
    );
    validateFiniteNumberInRange(
      r.costs.bloodMagicHpRatio,
      `${label}.costs.bloodMagicHpRatio`,
      0,
      1,
      errors,
      { optional: true },
    );
    validateFiniteNumberInRange(
      r.costs.consumeShieldRatio,
      `${label}.costs.consumeShieldRatio`,
      0,
      1,
      errors,
      { optional: true },
    );
  }

  if (r.conditions !== undefined) {
    validateTriggerPredicate(r.conditions, `${label}.conditions`, 0, errors);
  }

  if (!isPlainRecord(r.presentation)) {
    errors.push(`${label}.presentation must be an object.`);
  } else {
    if (
      typeof r.presentation.accentColor !== "string" ||
      !SAFE_COLOR_PATTERN.test(r.presentation.accentColor)
    ) {
      errors.push(
        `${label}.presentation.accentColor '${String(r.presentation.accentColor)}' must be a valid hex color.`,
      );
    }
    if (r.presentation.iconKey !== undefined) {
      validateId(
        r.presentation.iconKey,
        `${label}.presentation.iconKey`,
        errors,
      );
    }
    if (r.presentation.stageCues !== undefined) {
      validateTags(
        r.presentation.stageCues,
        `${label}.presentation.stageCues`,
        errors,
      );
    }
  }

  validateTags(r.tags, `${label}.tags`, errors);

  const nodeState: NodeValidationState = {
    maxDepth: options.maxDepth ?? POWER_MAX_NODE_DEPTH,
    maxFanOut: options.maxFanOut ?? POWER_LIBRARY_MAX_FANOUT,
    maxTotalNodes: options.maxTotalNodes ?? POWER_LIBRARY_MAX_TOTAL_NODES,
    registry: options.registry,
    requireExecutableNodes: Boolean(options.requireExecutableNodes),
    seenNodeIds: new Set<string>(),
    skipParameterBounds: Boolean(options.skipParameterBounds),
    totalNodes: 0,
  };
  validateEffectNodeTreeInternal(
    r.nodes,
    `${label}.nodes`,
    0,
    nodeState,
    errors,
  );

  return errors.length > 0 ? "VALIDATION_FAILED" : null;
}

/**
 * Strictly validates an untrusted JSON string or object as a `PowerRecipe`.
 * Runs JSON safety scanning, delegates to `@resync-game-framework/api`'s
 * `validatePowerRecipeEnvelope`, validates all enums/bounds/predicates/IDs,
 * and validates every `featureId` against the injected `PowerNodeRegistry`.
 *
 * @param input - Untrusted JSON string or parsed unknown object
 * @param options - Validation bounds and optional injected `PowerNodeRegistry`
 * @returns Validated deep-cloned `PowerRecipe` or structured failure errors
 */
export function validateUntrustedPowerRecipe(
  input: unknown,
  options?: PowerLibraryValidationOptions,
): LibraryValidationResult<PowerRecipe> {
  const maxBytes = options?.maxBytes ?? POWER_MAX_IMPORT_BYTES;
  const registry = options?.registry ?? createDefaultPowerRegistry();
  const parsed = parseAndCheckJsonEnvelope(input, maxBytes);
  if (!parsed.ok) {
    return parsed;
  }

  if (!isPlainRecord(parsed.value)) {
    return {
      code: "INVALID_DATA",
      errors: ["Recipe must be a JSON object."],
      ok: false,
    };
  }

  if (parsed.value.schemaVersion !== POWER_RECIPE_SCHEMA_VERSION) {
    return {
      code: "UNSUPPORTED_VERSION",
      errors: [
        `Unsupported recipe schemaVersion '${String(parsed.value.schemaVersion)}' (expected ${POWER_RECIPE_SCHEMA_VERSION}).`,
      ],
      ok: false,
    };
  }

  // Shared API contract check
  const envelope = validatePowerRecipeEnvelope(parsed.value);
  const errors: string[] = envelope.ok ? [] : [...envelope.errors];

  const code = validateRecipeObject(
    parsed.value,
    "recipe",
    { ...options, registry },
    errors,
  );
  if (errors.length > 0 || !envelope.ok) {
    const deduped = Array.from(new Set(errors));
    return {
      code: code ?? "VALIDATION_FAILED",
      errors: deduped,
      ok: false,
    };
  }

  return { ok: true, value: cloneJsonSafe(envelope.recipe) };
}

/**
 * Validates an untrusted effect node subtree array (`PowerEffectNode[]`).
 * @param input - Raw JSON string or array
 * @param options - Validation options including injected registry
 * @returns Validated deep-cloned node array or failure errors
 */
export function validatePowerEffectSubtree(
  input: unknown,
  options?: PowerLibraryValidationOptions,
): LibraryValidationResult<PowerEffectNode[]> {
  const maxBytes = options?.maxBytes ?? POWER_MAX_IMPORT_BYTES;
  const registry = options?.registry ?? createDefaultPowerRegistry();
  const parsed = parseAndCheckJsonEnvelope(input, maxBytes);
  if (!parsed.ok) return parsed;

  const errors: string[] = [];
  const state: NodeValidationState = {
    maxDepth: options?.maxDepth ?? POWER_MAX_NODE_DEPTH,
    maxFanOut: options?.maxFanOut ?? POWER_LIBRARY_MAX_FANOUT,
    maxTotalNodes: options?.maxTotalNodes ?? POWER_LIBRARY_MAX_TOTAL_NODES,
    registry,
    requireExecutableNodes: Boolean(options?.requireExecutableNodes),
    seenNodeIds: new Set<string>(),
    skipParameterBounds: Boolean(options?.skipParameterBounds),
    totalNodes: 0,
  };
  validateEffectNodeTreeInternal(parsed.value, "nodes", 0, state, errors);

  if (errors.length > 0) {
    return { code: "VALIDATION_FAILED", errors, ok: false };
  }
  return { ok: true, value: cloneJsonSafe(parsed.value as PowerEffectNode[]) };
}

function validateSavedRecipeEntry(
  raw: unknown,
  label: string,
  options: PowerLibraryValidationOptions,
  errors: string[],
): PowerLibraryErrorCode | null {
  if (!isPlainRecord(raw)) {
    errors.push(`${label} must be an object.`);
    return "INVALID_DATA";
  }
  validateId(raw.id, `${label}.id`, errors);
  validateBoundedString(raw.name, `${label}.name`, errors, { maxLength: 128 });
  if (typeof raw.favorite !== "boolean") {
    errors.push(`${label}.favorite must be a boolean.`);
  }
  validateFiniteNumberInRange(
    raw.scenarioSeed,
    `${label}.scenarioSeed`,
    0,
    0xffffffff,
    errors,
    { integer: true },
  );
  validateIsoTimestamp(raw.createdAtIso, `${label}.createdAtIso`, errors);
  validateIsoTimestamp(raw.updatedAtIso, `${label}.updatedAtIso`, errors);

  const recipeCode = validateRecipeObject(
    raw.recipe,
    `${label}.recipe`,
    options,
    errors,
  );
  if (recipeCode === "UNSUPPORTED_VERSION") {
    return "UNSUPPORTED_VERSION";
  }

  if (!Array.isArray(raw.revisions)) {
    errors.push(`${label}.revisions must be an array.`);
  } else if (raw.revisions.length > POWER_LIBRARY_MAX_REVISIONS) {
    errors.push(
      `${label}.revisions exceeds maximum count of ${POWER_LIBRARY_MAX_REVISIONS}.`,
    );
  } else {
    for (let i = 0; i < raw.revisions.length; i += 1) {
      const rev = raw.revisions[i];
      if (!isPlainRecord(rev)) {
        errors.push(`${label}.revisions[${i}] must be an object.`);
        continue;
      }
      validateIsoTimestamp(
        rev.savedAtIso,
        `${label}.revisions[${i}].savedAtIso`,
        errors,
      );
      const revCode = validateRecipeObject(
        rev.recipe,
        `${label}.revisions[${i}].recipe`,
        options,
        errors,
      );
      if (revCode === "UNSUPPORTED_VERSION") {
        return "UNSUPPORTED_VERSION";
      }
    }
  }

  return errors.length > 0 ? "VALIDATION_FAILED" : null;
}

function validateSavedSubtreeEntry(
  raw: unknown,
  label: string,
  options: PowerLibraryValidationOptions,
  errors: string[],
): void {
  if (!isPlainRecord(raw)) {
    errors.push(`${label} must be an object.`);
    return;
  }
  validateId(raw.id, `${label}.id`, errors);
  validateBoundedString(raw.name, `${label}.name`, errors, { maxLength: 128 });
  validateBoundedString(raw.description, `${label}.description`, errors, {
    allowEmpty: true,
  });
  if (typeof raw.favorite !== "boolean") {
    errors.push(`${label}.favorite must be a boolean.`);
  }
  validateTags(raw.tags, `${label}.tags`, errors);
  validateIsoTimestamp(raw.createdAtIso, `${label}.createdAtIso`, errors);
  validateIsoTimestamp(raw.updatedAtIso, `${label}.updatedAtIso`, errors);

  const state: NodeValidationState = {
    maxDepth: options.maxDepth ?? POWER_MAX_NODE_DEPTH,
    maxFanOut: options.maxFanOut ?? POWER_LIBRARY_MAX_FANOUT,
    maxTotalNodes: options.maxTotalNodes ?? POWER_LIBRARY_MAX_TOTAL_NODES,
    registry: options.registry,
    requireExecutableNodes: Boolean(options.requireExecutableNodes),
    seenNodeIds: new Set<string>(),
    skipParameterBounds: Boolean(options.skipParameterBounds),
    totalNodes: 0,
  };
  validateEffectNodeTreeInternal(raw.nodes, `${label}.nodes`, 0, state, errors);
}

/**
 * Validates a JSON-safe `ItemDefinition`.
 * @param raw - Unknown candidate object
 * @param label - Diagnostic field path
 * @param errors - Mutable error accumulator
 */
export function validateItemDefinition(
  raw: unknown,
  label: string,
  errors: string[],
): raw is ItemDefinition {
  if (!isPlainRecord(raw)) {
    errors.push(`${label} must be an object.`);
    return false;
  }
  validateId(raw.id, `${label}.id`, errors);
  validateBoundedString(raw.name, `${label}.name`, errors, { maxLength: 128 });
  validateBoundedString(raw.description, `${label}.description`, errors, {
    allowEmpty: true,
  });
  validateBoundedString(raw.flavor, `${label}.flavor`, errors, {
    allowEmpty: true,
  });
  validateBoundedString(raw.shortTag, `${label}.shortTag`, errors, {
    maxLength: 32,
  });
  if (typeof raw.color !== "string" || !SAFE_COLOR_PATTERN.test(raw.color)) {
    errors.push(`${label}.color must be a valid hex color.`);
  }
  if (!ALLOWED_ITEM_RARITIES.has(String(raw.rarity))) {
    errors.push(`${label}.rarity '${String(raw.rarity)}' is not valid.`);
  }
  validateFiniteNumberInRange(
    raw.attackBonus,
    `${label}.attackBonus`,
    -1000,
    10000,
    errors,
  );
  validateFiniteNumberInRange(
    raw.maxHealthBonus,
    `${label}.maxHealthBonus`,
    -1000,
    100000,
    errors,
  );
  validateFiniteNumberInRange(
    raw.moveSpeedBonus,
    `${label}.moveSpeedBonus`,
    -100,
    100,
    errors,
  );
  return errors.length === 0;
}

function validateSavedItemEntry(
  raw: unknown,
  label: string,
  errors: string[],
): void {
  if (!isPlainRecord(raw)) {
    errors.push(`${label} must be an object.`);
    return;
  }
  validateId(raw.id, `${label}.id`, errors);
  if (typeof raw.favorite !== "boolean") {
    errors.push(`${label}.favorite must be a boolean.`);
  }
  if (raw.linkedRecipeId !== undefined) {
    validateId(raw.linkedRecipeId, `${label}.linkedRecipeId`, errors);
  }
  validateTags(raw.tags, `${label}.tags`, errors);
  validateIsoTimestamp(raw.createdAtIso, `${label}.createdAtIso`, errors);
  validateIsoTimestamp(raw.updatedAtIso, `${label}.updatedAtIso`, errors);
  validateItemDefinition(raw.item, `${label}.item`, errors);
}

/**
 * Validates an `ArenaScenarioConfig` object.
 * @param raw - Unknown candidate object
 * @param label - Diagnostic field path
 * @param errors - Mutable error accumulator
 */
export function validateArenaScenarioConfig(
  raw: unknown,
  label: string,
  errors: string[],
): raw is ArenaScenarioConfig {
  if (!isPlainRecord(raw)) {
    errors.push(`${label} must be an object.`);
    return false;
  }
  if (!ALLOWED_ARENA_PRESETS.has(String(raw.presetId))) {
    errors.push(`${label}.presetId '${String(raw.presetId)}' is not valid.`);
  }
  if (!ALLOWED_ENEMY_ARCHETYPES.has(String(raw.enemyArchetype))) {
    errors.push(
      `${label}.enemyArchetype '${String(raw.enemyArchetype)}' is not valid.`,
    );
  }
  if (!ALLOWED_PARTY_SIZES.has(raw.simulatedPartySize as number)) {
    errors.push(`${label}.simulatedPartySize must be 1, 2, 3, or 4.`);
  }
  const boolFields = [
    "cooldownBypass",
    "disableEnemyAttacks",
    "forcedCrit",
    "freezeEnemyMovement",
    "includeDryControlTarget",
    "infiniteTargetHp",
    "invinciblePlayer",
    "unlimitedMana",
  ];
  for (const field of boolFields) {
    if (typeof raw[field] !== "boolean") {
      errors.push(`${label}.${field} must be a boolean.`);
    }
  }
  validateFiniteNumberInRange(
    raw.distanceUnits,
    `${label}.distanceUnits`,
    0,
    50,
    errors,
  );
  validateFiniteNumberInRange(
    raw.targetCount,
    `${label}.targetCount`,
    0,
    64,
    errors,
    { integer: true },
  );
  validateFiniteNumberInRange(
    raw.targetSpacingUnits,
    `${label}.targetSpacingUnits`,
    0,
    25,
    errors,
  );
  validateFiniteNumberInRange(
    raw.targetHpOverride,
    `${label}.targetHpOverride`,
    1,
    1_000_000,
    errors,
    { optional: true },
  );
  validateFiniteNumberInRange(
    raw.seed,
    `${label}.seed`,
    0,
    0xffffffff,
    errors,
    { integer: true },
  );
  if (!Array.isArray(raw.preAppliedStatuses)) {
    errors.push(`${label}.preAppliedStatuses must be an array.`);
  } else if (raw.preAppliedStatuses.length > 32) {
    errors.push(`${label}.preAppliedStatuses exceeds maximum of 32.`);
  } else {
    for (let i = 0; i < raw.preAppliedStatuses.length; i += 1) {
      validateBoundedString(
        raw.preAppliedStatuses[i],
        `${label}.preAppliedStatuses[${i}]`,
        errors,
        { maxLength: 64 },
      );
    }
  }
  return errors.length === 0;
}

function validateSavedScenarioEntry(
  raw: unknown,
  label: string,
  errors: string[],
): void {
  if (!isPlainRecord(raw)) {
    errors.push(`${label} must be an object.`);
    return;
  }
  validateId(raw.id, `${label}.id`, errors);
  validateBoundedString(raw.name, `${label}.name`, errors, { maxLength: 128 });
  validateBoundedString(raw.description, `${label}.description`, errors, {
    allowEmpty: true,
  });
  if (typeof raw.favorite !== "boolean") {
    errors.push(`${label}.favorite must be a boolean.`);
  }
  validateIsoTimestamp(raw.createdAtIso, `${label}.createdAtIso`, errors);
  validateIsoTimestamp(raw.updatedAtIso, `${label}.updatedAtIso`, errors);
  validateArenaScenarioConfig(raw.config, `${label}.config`, errors);
}

function validateSavedLoadoutEntry(
  raw: unknown,
  label: string,
  errors: string[],
): void {
  if (!isPlainRecord(raw)) {
    errors.push(`${label} must be an object.`);
    return;
  }
  validateId(raw.id, `${label}.id`, errors);
  validateBoundedString(raw.name, `${label}.name`, errors, { maxLength: 128 });
  validateBoundedString(raw.description, `${label}.description`, errors, {
    allowEmpty: true,
  });
  if (typeof raw.favorite !== "boolean") {
    errors.push(`${label}.favorite must be a boolean.`);
  }
  validateFiniteNumberInRange(
    raw.seed,
    `${label}.seed`,
    0,
    0xffffffff,
    errors,
    {
      integer: true,
    },
  );
  validateTags(raw.tags, `${label}.tags`, errors);
  validateIsoTimestamp(raw.createdAtIso, `${label}.createdAtIso`, errors);
  validateIsoTimestamp(raw.updatedAtIso, `${label}.updatedAtIso`, errors);

  if (!Array.isArray(raw.slotRecipeIds) || raw.slotRecipeIds.length !== 3) {
    errors.push(`${label}.slotRecipeIds must be a 3-element tuple.`);
  } else {
    for (let i = 0; i < 3; i += 1) {
      const slotId = raw.slotRecipeIds[i];
      if (slotId !== null) {
        validateId(slotId, `${label}.slotRecipeIds[${i}]`, errors);
      }
    }
  }

  for (const listKey of [
    "auraRecipeIds",
    "passiveRecipeIds",
    "itemIds",
  ] as const) {
    const arr = raw[listKey];
    if (!Array.isArray(arr)) {
      errors.push(`${label}.${listKey} must be an array.`);
    } else if (arr.length > 32) {
      errors.push(`${label}.${listKey} exceeds maximum of 32 entries.`);
    } else {
      for (let i = 0; i < arr.length; i += 1) {
        validateId(arr[i], `${label}.${listKey}[${i}]`, errors);
      }
    }
  }

  if (raw.scenarioId !== undefined) {
    validateId(raw.scenarioId, `${label}.scenarioId`, errors);
  }
}

function validateRecentTestRecord(
  raw: unknown,
  label: string,
  errors: string[],
): void {
  if (!isPlainRecord(raw)) {
    errors.push(`${label} must be an object.`);
    return;
  }
  validateId(raw.id, `${label}.id`, errors);
  validateId(raw.recipeId, `${label}.recipeId`, errors);
  validateBoundedString(raw.recipeName, `${label}.recipeName`, errors, {
    maxLength: 128,
  });
  if (!ALLOWED_ARENA_PRESETS.has(String(raw.scenarioPresetId))) {
    errors.push(
      `${label}.scenarioPresetId '${String(raw.scenarioPresetId)}' is not valid.`,
    );
  }
  validateFiniteNumberInRange(
    raw.scenarioSeed,
    `${label}.scenarioSeed`,
    0,
    0xffffffff,
    errors,
    { integer: true },
  );
  validateIsoTimestamp(raw.testedAtIso, `${label}.testedAtIso`, errors);
  validateFiniteNumberInRange(
    raw.measuredDps,
    `${label}.measuredDps`,
    0,
    1_000_000_000,
    errors,
    { optional: true },
  );
  validateFiniteNumberInRange(
    raw.measuredTotalDamage,
    `${label}.measuredTotalDamage`,
    0,
    1_000_000_000,
    errors,
    { optional: true },
  );
}

function checkUniqueIds(
  entries: readonly unknown[],
  label: string,
  errors: string[],
): Set<string> {
  const seen = new Set<string>();
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    if (!isPlainRecord(entry) || typeof entry.id !== "string") continue;
    if (seen.has(entry.id)) {
      errors.push(`Duplicate id '${entry.id}' found in ${label}.`);
    } else {
      seen.add(entry.id);
    }
  }
  return seen;
}

function validateCrossReferences(
  items: readonly SavedItemDefinitionEntry[],
  loadouts: readonly SavedLoadoutEntry[],
  knownRecipeIds: ReadonlySet<string>,
  knownItemIds: ReadonlySet<string>,
  knownScenarioIds: ReadonlySet<string>,
  errors: string[],
): void {
  for (const item of items) {
    if (item.linkedRecipeId && !knownRecipeIds.has(item.linkedRecipeId)) {
      errors.push(
        `Item '${item.id}' references missing linkedRecipeId '${item.linkedRecipeId}'.`,
      );
    }
  }
  for (const loadout of loadouts) {
    for (const [idx, slotId] of loadout.slotRecipeIds.entries()) {
      if (slotId && !knownRecipeIds.has(slotId)) {
        errors.push(
          `Loadout '${loadout.id}' slot ${idx} references missing recipeId '${slotId}'.`,
        );
      }
    }
    for (const auraId of loadout.auraRecipeIds) {
      if (!knownRecipeIds.has(auraId)) {
        errors.push(
          `Loadout '${loadout.id}' references missing auraRecipeId '${auraId}'.`,
        );
      }
    }
    for (const passiveId of loadout.passiveRecipeIds) {
      if (!knownRecipeIds.has(passiveId)) {
        errors.push(
          `Loadout '${loadout.id}' references missing passiveRecipeId '${passiveId}'.`,
        );
      }
    }
    for (const itemId of loadout.itemIds) {
      if (!knownItemIds.has(itemId)) {
        errors.push(
          `Loadout '${loadout.id}' references missing itemId '${itemId}'.`,
        );
      }
    }
    if (loadout.scenarioId && !knownScenarioIds.has(loadout.scenarioId)) {
      errors.push(
        `Loadout '${loadout.id}' references missing scenarioId '${loadout.scenarioId}'.`,
      );
    }
  }
}

function validateCollectionShape(
  root: Record<string, unknown>,
  options: PowerLibraryValidationOptions,
  errors: string[],
): PowerLibraryErrorCode | null {
  const collectionKeys = [
    "recipes",
    "subtrees",
    "items",
    "loadouts",
    "scenarios",
    "recentTests",
  ] as const;

  for (const key of collectionKeys) {
    const col = root[key];
    if (!Array.isArray(col)) {
      errors.push(`${key} must be an array.`);
      continue;
    }
    if (col.length > POWER_LIBRARY_MAX_BUNDLE_ENTRIES) {
      errors.push(
        `${key} exceeds maximum entry count of ${POWER_LIBRARY_MAX_BUNDLE_ENTRIES}.`,
      );
    }
  }
  if (errors.length > 0) return "VALIDATION_FAILED";

  const recipes = root.recipes as unknown[];
  const subtrees = root.subtrees as unknown[];
  const items = root.items as unknown[];
  const loadouts = root.loadouts as unknown[];
  const scenarios = root.scenarios as unknown[];
  const recentTests = root.recentTests as unknown[];

  for (let i = 0; i < recipes.length; i += 1) {
    const code = validateSavedRecipeEntry(
      recipes[i],
      `recipes[${i}]`,
      options,
      errors,
    );
    if (code === "UNSUPPORTED_VERSION") return "UNSUPPORTED_VERSION";
  }
  for (let i = 0; i < subtrees.length; i += 1) {
    validateSavedSubtreeEntry(subtrees[i], `subtrees[${i}]`, options, errors);
  }
  for (let i = 0; i < items.length; i += 1) {
    validateSavedItemEntry(items[i], `items[${i}]`, errors);
  }
  for (let i = 0; i < loadouts.length; i += 1) {
    validateSavedLoadoutEntry(loadouts[i], `loadouts[${i}]`, errors);
  }
  for (let i = 0; i < scenarios.length; i += 1) {
    validateSavedScenarioEntry(scenarios[i], `scenarios[${i}]`, errors);
  }
  for (let i = 0; i < recentTests.length; i += 1) {
    validateRecentTestRecord(recentTests[i], `recentTests[${i}]`, errors);
  }

  const recipeIds = checkUniqueIds(recipes, "recipes", errors);
  checkUniqueIds(subtrees, "subtrees", errors);
  const itemIds = checkUniqueIds(items, "items", errors);
  checkUniqueIds(loadouts, "loadouts", errors);
  const scenarioIds = checkUniqueIds(scenarios, "scenarios", errors);
  checkUniqueIds(recentTests, "recentTests", errors);

  if (errors.length > 0) return "VALIDATION_FAILED";

  const refErrors: string[] = [];
  validateCrossReferences(
    items as SavedItemDefinitionEntry[],
    loadouts as SavedLoadoutEntry[],
    recipeIds,
    itemIds,
    scenarioIds,
    refErrors,
  );
  if (refErrors.length > 0) {
    errors.push(...refErrors);
    return "REFERENCE_ERROR";
  }
  return null;
}

/**
 * Strictly validates an untrusted `PowerLibraryBundle` JSON string or object,
 * including schema version, byte size, node registries, uniqueness, and
 * cross-collection reference integrity.
 *
 * @param input - Raw JSON string or candidate bundle object
 * @param options - Validation options and optional extra known IDs for merge mode
 * @returns Validated deep-cloned `PowerLibraryBundle` or fail-closed errors
 */
export function validateUntrustedLibraryBundle(
  input: unknown,
  options?: PowerLibraryValidationOptions & {
    existingItemIds?: ReadonlySet<string>;
    existingRecipeIds?: ReadonlySet<string>;
    existingScenarioIds?: ReadonlySet<string>;
  },
): LibraryValidationResult<PowerLibraryBundle> {
  const maxBytes = options?.maxBytes ?? POWER_MAX_IMPORT_BYTES;
  const registry = options?.registry ?? createDefaultPowerRegistry();
  const parsed = parseAndCheckJsonEnvelope(input, maxBytes);
  if (!parsed.ok) return parsed;

  if (!isPlainRecord(parsed.value)) {
    return {
      code: "INVALID_DATA",
      errors: ["Library bundle must be a JSON object."],
      ok: false,
    };
  }

  const root = parsed.value;
  if (root.schemaVersion !== POWER_LIBRARY_SCHEMA_VERSION) {
    return {
      code: "UNSUPPORTED_VERSION",
      errors: [
        `Unsupported library bundle schemaVersion '${String(root.schemaVersion)}' (expected ${POWER_LIBRARY_SCHEMA_VERSION}).`,
      ],
      ok: false,
    };
  }

  const errors: string[] = [];
  if (root.kind !== "power-library-bundle") {
    errors.push("Bundle kind must be 'power-library-bundle'.");
  }
  validateFiniteNumberInRange(
    root.defaultSeed,
    "defaultSeed",
    0,
    0xffffffff,
    errors,
    { integer: true },
  );
  validateIsoTimestamp(root.exportedAtIso, "exportedAtIso", errors);

  // Merge existing IDs when validating in merge mode so partial bundles can link to existing entries.
  if (
    options?.existingRecipeIds ||
    options?.existingItemIds ||
    options?.existingScenarioIds
  ) {
    const preErrors: string[] = [];
    const colOpts: PowerLibraryValidationOptions = { ...options, registry };
    const recipes = Array.isArray(root.recipes) ? root.recipes : [];
    const subtrees = Array.isArray(root.subtrees) ? root.subtrees : [];
    const items = Array.isArray(root.items) ? root.items : [];
    const loadouts = Array.isArray(root.loadouts) ? root.loadouts : [];
    const scenarios = Array.isArray(root.scenarios) ? root.scenarios : [];
    const recentTests = Array.isArray(root.recentTests) ? root.recentTests : [];

    for (const key of [
      "recipes",
      "subtrees",
      "items",
      "loadouts",
      "scenarios",
      "recentTests",
    ]) {
      if (!Array.isArray(root[key])) {
        preErrors.push(`${key} must be an array.`);
      } else if (
        (root[key] as unknown[]).length > POWER_LIBRARY_MAX_BUNDLE_ENTRIES
      ) {
        preErrors.push(
          `${key} exceeds maximum entry count of ${POWER_LIBRARY_MAX_BUNDLE_ENTRIES}.`,
        );
      }
    }
    if (preErrors.length === 0) {
      for (let i = 0; i < recipes.length; i += 1) {
        const code = validateSavedRecipeEntry(
          recipes[i],
          `recipes[${i}]`,
          colOpts,
          preErrors,
        );
        if (code === "UNSUPPORTED_VERSION") {
          return { code, errors: preErrors, ok: false };
        }
      }
      for (let i = 0; i < subtrees.length; i += 1) {
        validateSavedSubtreeEntry(
          subtrees[i],
          `subtrees[${i}]`,
          colOpts,
          preErrors,
        );
      }
      for (let i = 0; i < items.length; i += 1) {
        validateSavedItemEntry(items[i], `items[${i}]`, preErrors);
      }
      for (let i = 0; i < loadouts.length; i += 1) {
        validateSavedLoadoutEntry(loadouts[i], `loadouts[${i}]`, preErrors);
      }
      for (let i = 0; i < scenarios.length; i += 1) {
        validateSavedScenarioEntry(scenarios[i], `scenarios[${i}]`, preErrors);
      }
      for (let i = 0; i < recentTests.length; i += 1) {
        validateRecentTestRecord(
          recentTests[i],
          `recentTests[${i}]`,
          preErrors,
        );
      }
      const recipeIds = new Set<string>([
        ...(options.existingRecipeIds ?? []),
        ...checkUniqueIds(recipes, "recipes", preErrors),
      ]);
      checkUniqueIds(subtrees, "subtrees", preErrors);
      const itemIds = new Set<string>([
        ...(options.existingItemIds ?? []),
        ...checkUniqueIds(items, "items", preErrors),
      ]);
      checkUniqueIds(loadouts, "loadouts", preErrors);
      const scenarioIds = new Set<string>([
        ...(options.existingScenarioIds ?? []),
        ...checkUniqueIds(scenarios, "scenarios", preErrors),
      ]);
      checkUniqueIds(recentTests, "recentTests", preErrors);

      if (preErrors.length === 0) {
        const refErrors: string[] = [];
        validateCrossReferences(
          items as SavedItemDefinitionEntry[],
          loadouts as SavedLoadoutEntry[],
          recipeIds,
          itemIds,
          scenarioIds,
          refErrors,
        );
        if (refErrors.length > 0) {
          return {
            code: "REFERENCE_ERROR",
            errors: [...errors, ...refErrors],
            ok: false,
          };
        }
      }
    }
    errors.push(...preErrors);
    if (errors.length > 0) {
      return { code: "VALIDATION_FAILED", errors, ok: false };
    }
    return {
      ok: true,
      value: cloneJsonSafe(root as unknown as PowerLibraryBundle),
    };
  }

  const colCode = validateCollectionShape(
    root,
    { ...options, registry },
    errors,
  );
  if (errors.length > 0) {
    return {
      code: colCode ?? "VALIDATION_FAILED",
      errors,
      ok: false,
    };
  }

  return {
    ok: true,
    value: cloneJsonSafe(root as unknown as PowerLibraryBundle),
  };
}

/**
 * Validates a persisted `PowerLibraryPersistedPayload` read from storage.
 * @param raw - Parsed unknown storage payload
 * @param options - Validation options and injected registry
 * @returns Validated payload or failure errors
 */
export function validatePersistedLibraryPayload(
  raw: unknown,
  options?: PowerLibraryValidationOptions,
): LibraryValidationResult<PowerLibraryPersistedPayload> {
  const maxBytes = options?.maxBytes ?? POWER_MAX_IMPORT_BYTES * 8;
  const registry = options?.registry ?? createDefaultPowerRegistry();
  const parsed = parseAndCheckJsonEnvelope(raw, maxBytes);
  if (!parsed.ok) return parsed;

  if (!isPlainRecord(parsed.value)) {
    return {
      code: "INVALID_DATA",
      errors: ["Persisted library payload must be an object."],
      ok: false,
    };
  }

  const root = parsed.value;
  if (root.schemaVersion !== POWER_LIBRARY_SCHEMA_VERSION) {
    return {
      code: "UNSUPPORTED_VERSION",
      errors: [
        `Unsupported persisted library schemaVersion '${String(root.schemaVersion)}' (expected ${POWER_LIBRARY_SCHEMA_VERSION}).`,
      ],
      ok: false,
    };
  }

  const errors: string[] = [];
  validateFiniteNumberInRange(
    root.defaultSeed,
    "defaultSeed",
    0,
    0xffffffff,
    errors,
    { integer: true },
  );
  validateIsoTimestamp(root.updatedAtIso, "updatedAtIso", errors);

  if (root.activeDraft !== null && root.activeDraft !== undefined) {
    const draftCode = validateRecipeObject(
      root.activeDraft,
      "activeDraft",
      { ...options, registry },
      errors,
    );
    if (draftCode === "UNSUPPORTED_VERSION") {
      return { code: draftCode, errors, ok: false };
    }
  }

  const colCode = validateCollectionShape(
    root,
    { ...options, registry },
    errors,
  );
  if (errors.length > 0) {
    return {
      code: colCode ?? "VALIDATION_FAILED",
      errors,
      ok: false,
    };
  }

  const normalized: PowerLibraryPersistedPayload = {
    activeDraft: root.activeDraft ? (root.activeDraft as PowerRecipe) : null,
    defaultSeed: root.defaultSeed as number,
    items: root.items as SavedItemDefinitionEntry[],
    loadouts: root.loadouts as SavedLoadoutEntry[],
    recentTests: root.recentTests as RecentTestRecord[],
    recipes: root.recipes as SavedPowerBuildEntry[],
    scenarios: root.scenarios as SavedScenarioEntry[],
    schemaVersion: POWER_LIBRARY_SCHEMA_VERSION,
    subtrees: root.subtrees as SavedPowerSubtreeEntry[],
    updatedAtIso: root.updatedAtIso as string,
  };

  return { ok: true, value: cloneJsonSafe(normalized) };
}
