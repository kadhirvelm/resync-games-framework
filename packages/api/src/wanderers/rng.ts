import {
  type DurationSpec,
  POWER_MAX_IMPORT_BYTES,
  POWER_MAX_NODE_DEPTH,
  POWER_RECIPE_SCHEMA_VERSION,
  type PowerEffectNode,
  type PowerRecipe,
  type WanderersPoint,
} from "./types";

/** Deterministic PRNG function returning uniform floats in `[0, 1)`. */
export type SeededRng = () => number;

/**
 * Hashes an arbitrary string into a non-negative 32-bit integer seed (FNV-1a).
 * @param text - Seed label or identifier
 * @returns Unsigned 32-bit seed integer
 */
export function hashSeedString(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Creates a fast, reproducible Mulberry32 PRNG from a numeric seed.
 * @param seed - Numeric seed (coerced to unsigned 32-bit integer)
 * @returns Stateful PRNG returning floats in `[0, 1)`
 */
export function createSeededRng(seed: number): SeededRng {
  let state = Math.floor(Number.isFinite(seed) ? seed : 1) >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Checks whether a value is a finite 2D `WanderersPoint`.
 * @param value - Candidate point
 * @returns True when `x` and `y` are finite numbers
 */
export function isFinitePoint(value: unknown): value is WanderersPoint {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.x === "number" &&
    Number.isFinite(candidate.x) &&
    typeof candidate.y === "number" &&
    Number.isFinite(candidate.y)
  );
}

/**
 * Normalizes a 2D vector, falling back to `{ x: 1, y: 0 }` when near-zero.
 * @param point - Raw direction vector
 * @returns Unit direction vector
 */
export function normalizePoint(point: WanderersPoint): WanderersPoint {
  const len = Math.hypot(point.x, point.y);
  if (!Number.isFinite(len) || len < 0.0001) {
    return { x: 1, y: 0 };
  }
  return { x: point.x / len, y: point.y / len };
}

/**
 * Resolves a `DurationSpec` into finite seconds or `"persistent"`.
 * @param spec - Duration specification
 * @param fallbackSeconds - Default seconds when `spec` is omitted
 * @returns Non-negative seconds or `"persistent"`
 */
export function resolveDurationSeconds(
  spec: DurationSpec | undefined,
  fallbackSeconds: number,
): number | "persistent" {
  if (!spec) return Math.max(0, fallbackSeconds);
  if (spec.kind === "instant") return 0;
  if (spec.kind === "persistent") return "persistent";
  return Number.isFinite(spec.seconds) ? Math.max(0, spec.seconds) : 0;
}

/** Validation outcome for unknown serialized `PowerRecipe` payloads. */
export type RecipeEnvelopeValidationResult =
  { ok: true; recipe: PowerRecipe } | { errors: string[]; ok: false };

function validateEffectNodeTree(
  nodes: unknown,
  depth: number,
  seenNodeIds: Set<string>,
  errors: string[],
): void {
  if (!Array.isArray(nodes)) {
    errors.push("Effect nodes must be an array.");
    return;
  }
  if (depth > POWER_MAX_NODE_DEPTH) {
    errors.push(
      `Effect tree exceeds maximum depth of ${POWER_MAX_NODE_DEPTH}.`,
    );
    return;
  }
  if (nodes.length > 32) {
    errors.push("Effect node fan-out exceeds 32 siblings.");
    return;
  }
  for (const raw of nodes) {
    if (!raw || typeof raw !== "object") {
      errors.push("Each effect node must be an object.");
      continue;
    }
    const node = raw as Partial<PowerEffectNode>;
    if (typeof node.nodeId !== "string" || node.nodeId.trim().length === 0) {
      errors.push("Effect node is missing a non-empty string nodeId.");
    } else if (seenNodeIds.has(node.nodeId)) {
      errors.push(`Duplicate or cyclic effect nodeId '${node.nodeId}'.`);
    } else {
      seenNodeIds.add(node.nodeId);
    }
    if (
      typeof node.featureId !== "string" ||
      node.featureId.trim().length === 0
    ) {
      errors.push(
        `Node '${node.nodeId ?? "?"}' is missing a non-empty featureId.`,
      );
    }
    if (!node.params || typeof node.params !== "object") {
      errors.push(`Node '${node.nodeId ?? "?"}' must include a params object.`);
    } else {
      for (const [key, val] of Object.entries(node.params)) {
        if (typeof val === "number" && !Number.isFinite(val)) {
          errors.push(
            `Node '${node.nodeId ?? "?"}' param '${key}' must be a finite number (not Infinity/NaN).`,
          );
        }
      }
    }
    if (
      node.duration?.kind === "seconds" &&
      !Number.isFinite(node.duration.seconds)
    ) {
      errors.push(
        `Node '${node.nodeId ?? "?"}' duration.seconds must be finite.`,
      );
    }
    if (node.children !== undefined) {
      validateEffectNodeTree(node.children, depth + 1, seenNodeIds, errors);
    }
  }
}

/**
 * Validates structural safety, schema version, finite numbers, depth bounds,
 * and unique node IDs on an unknown JSON input before compilation.
 * @param input - Parsed JSON candidate or raw JSON string
 * @returns Validated `PowerRecipe` or structured error messages
 */
export function validatePowerRecipeEnvelope(
  input: unknown,
): RecipeEnvelopeValidationResult {
  let candidate: unknown = input;
  if (typeof input === "string") {
    if (input.length > POWER_MAX_IMPORT_BYTES) {
      return {
        errors: [
          `Serialized recipe exceeds ${POWER_MAX_IMPORT_BYTES} byte limit.`,
        ],
        ok: false,
      };
    }
    try {
      candidate = JSON.parse(input);
    } catch {
      return { errors: ["Invalid JSON syntax."], ok: false };
    }
  }

  if (!candidate || typeof candidate !== "object") {
    return { errors: ["Recipe must be a JSON object."], ok: false };
  }

  const rawJson = JSON.stringify(candidate);
  if (rawJson.length > POWER_MAX_IMPORT_BYTES) {
    return {
      errors: [
        `Serialized recipe exceeds ${POWER_MAX_IMPORT_BYTES} byte limit.`,
      ],
      ok: false,
    };
  }

  const errors: string[] = [];
  const r = candidate as Partial<PowerRecipe>;
  if (r.schemaVersion !== POWER_RECIPE_SCHEMA_VERSION) {
    errors.push(
      `Unsupported schemaVersion '${String(r.schemaVersion)}' (expected ${POWER_RECIPE_SCHEMA_VERSION}).`,
    );
  }
  if (typeof r.id !== "string" || r.id.trim().length === 0) {
    errors.push("Recipe id must be a non-empty string.");
  }
  if (typeof r.name !== "string" || r.name.trim().length === 0) {
    errors.push("Recipe name must be a non-empty string.");
  }
  if (!r.costs || typeof r.costs !== "object") {
    errors.push("Recipe costs block is required.");
  } else {
    if (
      typeof r.costs.manaCost !== "number" ||
      !Number.isFinite(r.costs.manaCost) ||
      r.costs.manaCost < 0
    ) {
      errors.push("costs.manaCost must be a finite number >= 0.");
    }
    if (
      typeof r.costs.cooldownSeconds !== "number" ||
      !Number.isFinite(r.costs.cooldownSeconds) ||
      r.costs.cooldownSeconds < 0
    ) {
      errors.push("costs.cooldownSeconds must be a finite number >= 0.");
    }
    if (
      typeof r.costs.maxCharges !== "number" ||
      !Number.isFinite(r.costs.maxCharges) ||
      r.costs.maxCharges < 1
    ) {
      errors.push("costs.maxCharges must be a finite integer >= 1.");
    }
  }

  const seenNodeIds = new Set<string>();
  validateEffectNodeTree(r.nodes, 0, seenNodeIds, errors);

  if (errors.length > 0) {
    return { errors, ok: false };
  }
  return { ok: true, recipe: candidate as PowerRecipe };
}
