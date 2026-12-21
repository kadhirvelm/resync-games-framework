import {
  ASSET_RENDITION_PURPOSES,
  BOSS_VICTORY_POLICIES,
  CONTENT_LIFECYCLE_STATUSES,
  CONTENT_ROLE_KINDS,
  type ContentErrorCode,
  type ContentValidationIssue,
  type ContentValidationResult,
  SOURCE_ASSET_ACCESS_SCOPES,
  SOURCE_ASSET_MIME_TYPES,
  SOURCE_ASSET_ORIGINS,
  VISUAL_DRAW_LAYERS,
  VISUAL_EVENT_CUE_KINDS,
  VISUAL_FACINGS,
  VISUAL_SOCKET_NAMES,
  WANDERERS_CONTENT_COMPATIBILITY_VERSION,
  WANDERERS_CONTENT_MAX_DEPTH,
  WANDERERS_CONTENT_SCHEMA_VERSION,
  WANDERERS_MIN_FRAME_DURATION_MS,
} from "./content";
import { POWER_RECIPE_SCHEMA_VERSION } from "./types";

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const FORBIDDEN_STRING_PATTERN = /<script\b|javascript:/i;
const DATA_URL_PATTERN = /^\s*data:/i;
const HTTP_URL_PATTERN = /^https?:\/\//i;
const STORAGE_KEY_FIELD_NAMES = new Set([
  "storageKey",
  "sourceKey",
  "filePath",
  "relativePath",
  "path",
]);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function addIssue(
  issues: ContentValidationIssue[],
  code: ContentErrorCode,
  path: string,
  message: string,
  severity: "error" | "warning" = "error",
): void {
  issues.push({ code, message, path, severity });
}

function buildResult(
  issues: ContentValidationIssue[],
): ContentValidationResult {
  const hasError = issues.some((issue) => issue.severity === "error");
  return { issues, valid: !hasError };
}

function hasUnsafePath(value: string): boolean {
  if (value.includes("\0")) {
    return true;
  }
  if (value.includes("\\")) {
    return true;
  }
  if (value.startsWith("/")) {
    return true;
  }
  const segments = value.split("/");
  return segments.some((segment) => segment === "..");
}

function hasUnsafeStorageKey(value: string): boolean {
  if (value.trim().length === 0) {
    return true;
  }
  if (HTTP_URL_PATTERN.test(value)) {
    return value.includes("\\") || value.split("/").includes("..");
  }
  return hasUnsafePath(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function checkVersionPair(
  record: Record<string, unknown>,
  path: string,
  issues: ContentValidationIssue[],
): void {
  if (record.schemaVersion !== WANDERERS_CONTENT_SCHEMA_VERSION) {
    addIssue(
      issues,
      "UNSUPPORTED_SCHEMA_VERSION",
      `${path}.schemaVersion`,
      `Expected schemaVersion ${WANDERERS_CONTENT_SCHEMA_VERSION}, received ${String(record.schemaVersion)}.`,
    );
  }
  if (record.compatibilityVersion !== WANDERERS_CONTENT_COMPATIBILITY_VERSION) {
    addIssue(
      issues,
      "UNSUPPORTED_COMPATIBILITY_VERSION",
      `${path}.compatibilityVersion`,
      `Expected compatibilityVersion ${WANDERERS_CONTENT_COMPATIBILITY_VERSION}, received ${String(record.compatibilityVersion)}.`,
    );
  }
}

function checkRequiredString(
  record: Record<string, unknown>,
  key: string,
  path: string,
  issues: ContentValidationIssue[],
): string | null {
  const value = record[key];
  if (!isNonEmptyString(value)) {
    addIssue(
      issues,
      "MISSING_REQUIRED_FIELD",
      `${path}.${key}`,
      `Field "${key}" must be a non-empty string.`,
    );
    return null;
  }
  return value;
}

function checkFiniteNumber(
  value: unknown,
  path: string,
  issues: ContentValidationIssue[],
  options?: {
    min?: number;
    max?: number;
    integer?: boolean;
    exclusiveMin?: number;
  },
): boolean {
  if (typeof value !== "number") {
    addIssue(issues, "INVALID_TYPE", path, "Expected a number.");
    return false;
  }
  if (!Number.isFinite(value)) {
    addIssue(issues, "NON_FINITE_NUMBER", path, "Number must be finite.");
    return false;
  }
  if (options?.integer && !Number.isInteger(value)) {
    addIssue(issues, "INVALID_TYPE", path, "Number must be an integer.");
    return false;
  }
  if (options?.exclusiveMin !== undefined && value <= options.exclusiveMin) {
    addIssue(
      issues,
      "OUT_OF_RANGE",
      path,
      `Number must be greater than ${options.exclusiveMin}.`,
    );
    return false;
  }
  if (options?.min !== undefined && value < options.min) {
    addIssue(
      issues,
      "OUT_OF_RANGE",
      path,
      `Number must be at least ${options.min}.`,
    );
    return false;
  }
  if (options?.max !== undefined && value > options.max) {
    addIssue(
      issues,
      "OUT_OF_RANGE",
      path,
      `Number must be at most ${options.max}.`,
    );
    return false;
  }
  return true;
}

function checkEnumString<T extends readonly string[]>(
  value: unknown,
  allowed: T,
  path: string,
  issues: ContentValidationIssue[],
  errorCode: ContentErrorCode = "INVALID_TYPE",
): value is T[number] {
  if (typeof value !== "string" || !allowed.includes(value)) {
    addIssue(
      issues,
      errorCode,
      path,
      `Expected one of: ${allowed.join(", ")}.`,
    );
    return false;
  }
  return true;
}

function checkStringArray(
  value: unknown,
  path: string,
  issues: ContentValidationIssue[],
): string[] {
  if (!Array.isArray(value)) {
    addIssue(issues, "INVALID_TYPE", path, "Expected an array of strings.");
    return [];
  }
  const result: string[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const entry = value[index];
    if (typeof entry !== "string") {
      addIssue(
        issues,
        "INVALID_TYPE",
        `${path}[${index}]`,
        "Expected a string.",
      );
      continue;
    }
    result.push(entry);
  }
  return result;
}

function scanPayloadSafety(
  value: unknown,
  path: string,
  depth: number,
  ancestors: Set<object>,
  issues: ContentValidationIssue[],
  options: { rejectDataUrls: boolean; rejectUnsafeStorageKeys: boolean },
  currentKey?: string,
): void {
  if (depth > WANDERERS_CONTENT_MAX_DEPTH) {
    addIssue(
      issues,
      "EXCESSIVE_NESTING",
      path,
      `Maximum nesting depth of ${WANDERERS_CONTENT_MAX_DEPTH} exceeded.`,
    );
    return;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      addIssue(issues, "NON_FINITE_NUMBER", path, "Number must be finite.");
    }
    return;
  }

  if (typeof value === "string") {
    if (FORBIDDEN_STRING_PATTERN.test(value)) {
      addIssue(
        issues,
        "FORBIDDEN_PAYLOAD",
        path,
        "Executable script or javascript: payload is forbidden.",
      );
    }
    if (options.rejectDataUrls && DATA_URL_PATTERN.test(value)) {
      addIssue(
        issues,
        "BASE64_DATA_URL_FORBIDDEN",
        path,
        "Inline data: URLs are forbidden in persisted content records.",
      );
    }
    if (
      options.rejectUnsafeStorageKeys &&
      currentKey !== undefined &&
      STORAGE_KEY_FIELD_NAMES.has(currentKey) &&
      hasUnsafeStorageKey(value)
    ) {
      addIssue(
        issues,
        "PATH_TRAVERSAL",
        path,
        `Storage path "${value}" contains disallowed traversal or prefix characters.`,
      );
    }
    return;
  }

  if (typeof value === "function" || typeof value === "symbol") {
    addIssue(
      issues,
      "FORBIDDEN_PAYLOAD",
      path,
      `Unsupported value type "${typeof value}" is forbidden in JSON content.`,
    );
    return;
  }

  if (typeof value !== "object" || value === null) {
    return;
  }

  if (ancestors.has(value)) {
    addIssue(
      issues,
      "CIRCULAR_REFERENCE",
      path,
      "Circular object reference detected.",
    );
    return;
  }

  ancestors.add(value);

  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      scanPayloadSafety(
        value[index],
        `${path}[${index}]`,
        depth + 1,
        ancestors,
        issues,
        options,
      );
    }
    ancestors.delete(value);
    return;
  }

  const keys = Object.getOwnPropertyNames(value);
  const record = value as Record<string, unknown>;
  for (const key of keys) {
    const childPath = `${path}.${key}`;
    if (FORBIDDEN_KEYS.has(key)) {
      addIssue(
        issues,
        "FORBIDDEN_PAYLOAD",
        childPath,
        `Forbidden prototype-pollution key "${key}" detected.`,
      );
      continue;
    }
    scanPayloadSafety(
      record[key],
      childPath,
      depth + 1,
      ancestors,
      issues,
      options,
      key,
    );
  }

  ancestors.delete(value);
}

/**
 * Inspects an arbitrary JSON-like payload for prototype-pollution keys,
 * executable script strings, non-finite numbers, circular references, and
 * nesting deeper than `WANDERERS_CONTENT_MAX_DEPTH`.
 */
export function assertNoForbiddenPayload(
  value: unknown,
  path = "$",
): ContentValidationResult {
  const issues: ContentValidationIssue[] = [];
  scanPayloadSafety(value, path, 0, new Set<object>(), issues, {
    rejectDataUrls: false,
    rejectUnsafeStorageKeys: false,
  });
  return buildResult(issues);
}

function validateNormalizedPoint(
  value: unknown,
  path: string,
  issues: ContentValidationIssue[],
  errorCode: ContentErrorCode,
): void {
  if (!isPlainRecord(value)) {
    addIssue(
      issues,
      errorCode,
      path,
      "Expected an object with normalized x and y coordinates.",
    );
    return;
  }
  if (!isFiniteNumber(value.x) || value.x < 0 || value.x > 1) {
    addIssue(
      issues,
      errorCode,
      `${path}.x`,
      "Normalized coordinate x must be a finite number in [0, 1].",
    );
  }
  if (!isFiniteNumber(value.y) || value.y < 0 || value.y > 1) {
    addIssue(
      issues,
      errorCode,
      `${path}.y`,
      "Normalized coordinate y must be a finite number in [0, 1].",
    );
  }
}

function validateWorldPoint(
  value: unknown,
  path: string,
  issues: ContentValidationIssue[],
): void {
  if (!isPlainRecord(value)) {
    addIssue(
      issues,
      "INVALID_TYPE",
      path,
      "Expected a world coordinate object { x, y }.",
    );
    return;
  }
  checkFiniteNumber(value.x, `${path}.x`, issues);
  checkFiniteNumber(value.y, `${path}.y`, issues);
}

function validatePowerRecipeSummary(
  value: unknown,
  path: string,
  issues: ContentValidationIssue[],
): void {
  if (!isPlainRecord(value)) {
    addIssue(issues, "INVALID_ROLE_PAYLOAD", path, "Recipe must be an object.");
    return;
  }
  if (value.schemaVersion !== POWER_RECIPE_SCHEMA_VERSION) {
    addIssue(
      issues,
      "UNSUPPORTED_SCHEMA_VERSION",
      `${path}.schemaVersion`,
      `Expected recipe schemaVersion ${POWER_RECIPE_SCHEMA_VERSION}, received ${String(value.schemaVersion)}.`,
    );
  }
  checkRequiredString(value, "id", path, issues);
  checkRequiredString(value, "name", path, issues);
  if (!Array.isArray(value.nodes)) {
    addIssue(
      issues,
      "INVALID_ROLE_PAYLOAD",
      `${path}.nodes`,
      "Recipe nodes must be an array.",
    );
  }
  if (isPlainRecord(value.costs)) {
    checkFiniteNumber(
      value.costs.cooldownSeconds,
      `${path}.costs.cooldownSeconds`,
      issues,
      { min: 0 },
    );
    checkFiniteNumber(value.costs.manaCost, `${path}.costs.manaCost`, issues, {
      min: 0,
    });
    checkFiniteNumber(
      value.costs.maxCharges,
      `${path}.costs.maxCharges`,
      issues,
      { integer: true, min: 1 },
    );
  } else {
    addIssue(
      issues,
      "MISSING_REQUIRED_FIELD",
      `${path}.costs`,
      "Recipe costs object is required.",
    );
  }
}

function validateVisualSetInternal(
  visualSet: unknown,
  path: string,
  issues: ContentValidationIssue[],
  knownRenditionIds?: ReadonlySet<string>,
): void {
  if (!isPlainRecord(visualSet)) {
    addIssue(issues, "INVALID_TYPE", path, "Visual set must be an object.");
    return;
  }

  checkVersionPair(visualSet, path, issues);
  checkRequiredString(visualSet, "id", path, issues);
  checkRequiredString(visualSet, "name", path, issues);
  checkEnumString(
    visualSet.defaultFacing,
    VISUAL_FACINGS,
    `${path}.defaultFacing`,
    issues,
  );

  if (typeof visualSet.allowMirrorX !== "boolean") {
    addIssue(
      issues,
      "INVALID_TYPE",
      `${path}.allowMirrorX`,
      "allowMirrorX must be a boolean.",
    );
  }

  if (visualSet.fallbackIconRenditionId !== undefined) {
    if (!isNonEmptyString(visualSet.fallbackIconRenditionId)) {
      addIssue(
        issues,
        "INVALID_TYPE",
        `${path}.fallbackIconRenditionId`,
        "fallbackIconRenditionId must be a non-empty string when provided.",
      );
    } else if (
      knownRenditionIds &&
      !knownRenditionIds.has(visualSet.fallbackIconRenditionId)
    ) {
      addIssue(
        issues,
        "DANGLING_REFERENCE",
        `${path}.fallbackIconRenditionId`,
        `Fallback icon rendition "${visualSet.fallbackIconRenditionId}" does not exist.`,
      );
    }
  }

  if (!Array.isArray(visualSet.slots)) {
    addIssue(
      issues,
      "INVALID_TYPE",
      `${path}.slots`,
      "Visual set slots must be an array.",
    );
    return;
  }

  const seenSlotIds = new Set<string>();
  for (let slotIndex = 0; slotIndex < visualSet.slots.length; slotIndex += 1) {
    const slot: unknown = visualSet.slots[slotIndex];
    const slotPath = `${path}.slots[${slotIndex}]`;
    if (!isPlainRecord(slot)) {
      addIssue(
        issues,
        "INVALID_TYPE",
        slotPath,
        "Visual slot binding must be an object.",
      );
      continue;
    }

    const slotId = checkRequiredString(slot, "slotId", slotPath, issues);
    if (slotId !== null) {
      if (seenSlotIds.has(slotId)) {
        addIssue(
          issues,
          "DUPLICATE_ID",
          `${slotPath}.slotId`,
          `Duplicate slotId "${slotId}".`,
        );
      }
      seenSlotIds.add(slotId);
    }

    const renditionId = checkRequiredString(
      slot,
      "renditionId",
      slotPath,
      issues,
    );
    if (
      renditionId !== null &&
      knownRenditionIds &&
      !knownRenditionIds.has(renditionId)
    ) {
      addIssue(
        issues,
        "DANGLING_REFERENCE",
        `${slotPath}.renditionId`,
        `Referenced rendition "${renditionId}" does not exist.`,
      );
    }

    checkEnumString(
      slot.layer,
      VISUAL_DRAW_LAYERS,
      `${slotPath}.layer`,
      issues,
    );
    checkEnumString(slot.facing, VISUAL_FACINGS, `${slotPath}.facing`, issues);

    if (typeof slot.allowMirrorX !== "boolean") {
      addIssue(
        issues,
        "INVALID_TYPE",
        `${slotPath}.allowMirrorX`,
        "allowMirrorX must be a boolean.",
      );
    }
    if (typeof slot.loop !== "boolean") {
      addIssue(
        issues,
        "INVALID_TYPE",
        `${slotPath}.loop`,
        "loop must be a boolean.",
      );
    }

    validateNormalizedPoint(
      slot.pivot,
      `${slotPath}.pivot`,
      issues,
      "INVALID_PIVOT",
    );

    if (slot.scale !== undefined) {
      checkFiniteNumber(slot.scale, `${slotPath}.scale`, issues, {
        exclusiveMin: 0,
      });
    }
    if (slot.opacity !== undefined) {
      checkFiniteNumber(slot.opacity, `${slotPath}.opacity`, issues, {
        max: 1,
        min: 0,
      });
    }

    let frameCount = 0;
    if (!Array.isArray(slot.frames) || slot.frames.length === 0) {
      addIssue(
        issues,
        "MISSING_REQUIRED_FIELD",
        `${slotPath}.frames`,
        "Slot must include at least one frame.",
      );
    } else {
      frameCount = slot.frames.length;
      for (
        let frameIndex = 0;
        frameIndex < slot.frames.length;
        frameIndex += 1
      ) {
        const frame = slot.frames[frameIndex];
        const framePath = `${slotPath}.frames[${frameIndex}]`;
        if (!isPlainRecord(frame)) {
          addIssue(
            issues,
            "INVALID_TYPE",
            framePath,
            "Frame rect must be an object.",
          );
          continue;
        }
        checkFiniteNumber(frame.x, `${framePath}.x`, issues, { min: 0 });
        checkFiniteNumber(frame.y, `${framePath}.y`, issues, { min: 0 });
        checkFiniteNumber(frame.width, `${framePath}.width`, issues, {
          exclusiveMin: 0,
        });
        checkFiniteNumber(frame.height, `${framePath}.height`, issues, {
          exclusiveMin: 0,
        });
        if (!isFiniteNumber(frame.durationMs)) {
          addIssue(
            issues,
            "NON_FINITE_NUMBER",
            `${framePath}.durationMs`,
            "Frame durationMs must be a finite number.",
          );
        } else if (frame.durationMs < WANDERERS_MIN_FRAME_DURATION_MS) {
          addIssue(
            issues,
            "INVALID_FRAME_DURATION",
            `${framePath}.durationMs`,
            `Frame durationMs must be at least ${WANDERERS_MIN_FRAME_DURATION_MS}ms.`,
          );
        }
      }
    }

    if (slot.sockets !== undefined) {
      if (!isPlainRecord(slot.sockets)) {
        addIssue(
          issues,
          "INVALID_SOCKET",
          `${slotPath}.sockets`,
          "Sockets must be an object map.",
        );
      } else {
        for (const [socketName, socketPoint] of Object.entries(slot.sockets)) {
          if (
            !VISUAL_SOCKET_NAMES.includes(
              socketName as (typeof VISUAL_SOCKET_NAMES)[number],
            )
          ) {
            addIssue(
              issues,
              "INVALID_SOCKET",
              `${slotPath}.sockets.${socketName}`,
              `Unknown socket name "${socketName}".`,
            );
            continue;
          }
          validateNormalizedPoint(
            socketPoint,
            `${slotPath}.sockets.${socketName}`,
            issues,
            "INVALID_SOCKET",
          );
        }
      }
    }

    if (slot.eventCues !== undefined) {
      if (!Array.isArray(slot.eventCues)) {
        addIssue(
          issues,
          "INVALID_TYPE",
          `${slotPath}.eventCues`,
          "eventCues must be an array.",
        );
      } else {
        for (
          let cueIndex = 0;
          cueIndex < slot.eventCues.length;
          cueIndex += 1
        ) {
          const cue: unknown = slot.eventCues[cueIndex];
          const cuePath = `${slotPath}.eventCues[${cueIndex}]`;
          if (!isPlainRecord(cue)) {
            addIssue(
              issues,
              "INVALID_TYPE",
              cuePath,
              "Event cue must be an object.",
            );
            continue;
          }
          checkRequiredString(cue, "id", cuePath, issues);
          checkEnumString(
            cue.kind,
            VISUAL_EVENT_CUE_KINDS,
            `${cuePath}.kind`,
            issues,
          );
          if (frameCount > 0) {
            checkFiniteNumber(cue.frameIndex, `${cuePath}.frameIndex`, issues, {
              integer: true,
              max: frameCount - 1,
              min: 0,
            });
          } else {
            checkFiniteNumber(cue.frameIndex, `${cuePath}.frameIndex`, issues, {
              integer: true,
              min: 0,
            });
          }
          if (cue.socket !== undefined) {
            checkEnumString(
              cue.socket,
              VISUAL_SOCKET_NAMES,
              `${cuePath}.socket`,
              issues,
              "INVALID_SOCKET",
            );
          }
        }
      }
    }
  }
}

/**
 * Validates a `VisualSetDefinition`, including schema/compatibility versions,
 * frame durations, normalized pivots/sockets, event cues, path/data-URL safety,
 * and optional rendition ID references.
 */
export function validateVisualSet(
  visualSet: unknown,
  knownRenditionIds?: ReadonlySet<string>,
): ContentValidationResult {
  const issues: ContentValidationIssue[] = [];
  scanPayloadSafety(visualSet, "$", 0, new Set<object>(), issues, {
    rejectDataUrls: true,
    rejectUnsafeStorageKeys: true,
  });
  validateVisualSetInternal(visualSet, "$", issues, knownRenditionIds);
  return buildResult(issues);
}

function validateMechanicsPayload(
  role: string,
  mechanics: unknown,
  path: string,
  issues: ContentValidationIssue[],
): void {
  if (!isPlainRecord(mechanics)) {
    addIssue(
      issues,
      "INVALID_ROLE_PAYLOAD",
      path,
      "Mechanics payload must be an object.",
    );
    return;
  }

  if (mechanics.role !== role) {
    addIssue(
      issues,
      "INVALID_ROLE_PAYLOAD",
      `${path}.role`,
      `Mechanics role "${String(mechanics.role)}" does not match definition role "${role}".`,
    );
    return;
  }

  switch (role) {
    case "ability": {
      if (mechanics.mode !== "new" && mechanics.mode !== "reskin") {
        addIssue(
          issues,
          "INVALID_ROLE_PAYLOAD",
          `${path}.mode`,
          'Ability mode must be "new" or "reskin".',
        );
      }
      if (
        mechanics.mode === "reskin" &&
        !isNonEmptyString(mechanics.targetId)
      ) {
        addIssue(
          issues,
          "INVALID_ROLE_PAYLOAD",
          `${path}.targetId`,
          "Ability reskin requires a non-empty targetId.",
        );
      }
      checkFiniteNumber(mechanics.manaCost, `${path}.manaCost`, issues, {
        min: 0,
      });
      checkFiniteNumber(
        mechanics.cooldownSeconds,
        `${path}.cooldownSeconds`,
        issues,
        { min: 0 },
      );
      validatePowerRecipeSummary(mechanics.recipe, `${path}.recipe`, issues);
      checkStringArray(mechanics.displayTags, `${path}.displayTags`, issues);
      return;
    }
    case "passive": {
      if (mechanics.mode !== "new" && mechanics.mode !== "reskin") {
        addIssue(
          issues,
          "INVALID_ROLE_PAYLOAD",
          `${path}.mode`,
          'Passive mode must be "new" or "reskin".',
        );
      }
      if (
        mechanics.mode === "reskin" &&
        !isNonEmptyString(mechanics.targetId)
      ) {
        addIssue(
          issues,
          "INVALID_ROLE_PAYLOAD",
          `${path}.targetId`,
          "Passive reskin requires a non-empty targetId.",
        );
      }
      validatePowerRecipeSummary(mechanics.recipe, `${path}.recipe`, issues);
      checkStringArray(mechanics.displayTags, `${path}.displayTags`, issues);
      return;
    }
    case "player-skin": {
      if (mechanics.skinOnly !== true) {
        addIssue(
          issues,
          "INVALID_ROLE_PAYLOAD",
          `${path}.skinOnly`,
          "player-skin must set skinOnly to true.",
        );
      }
      checkStringArray(mechanics.displayTags, `${path}.displayTags`, issues);
      return;
    }
    case "evolution": {
      checkRequiredString(mechanics, "targetId", path, issues);
      checkFiniteNumber(mechanics.tier, `${path}.tier`, issues, {
        integer: true,
        min: 1,
      });
      if (mechanics.recipe !== undefined) {
        validatePowerRecipeSummary(mechanics.recipe, `${path}.recipe`, issues);
      }
      checkStringArray(mechanics.displayTags, `${path}.displayTags`, issues);
      return;
    }
    case "item": {
      checkEnumString(
        mechanics.itemKind,
        ["consumable", "relic", "equipment", "quest"] as const,
        `${path}.itemKind`,
        issues,
        "INVALID_ROLE_PAYLOAD",
      );
      checkEnumString(
        mechanics.rarity,
        ["common", "uncommon", "rare", "epic", "legendary"] as const,
        `${path}.rarity`,
        issues,
        "INVALID_ROLE_PAYLOAD",
      );
      checkFiniteNumber(mechanics.maxStacks, `${path}.maxStacks`, issues, {
        integer: true,
        min: 1,
      });
      if (mechanics.recipe !== undefined) {
        validatePowerRecipeSummary(mechanics.recipe, `${path}.recipe`, issues);
      }
      checkStringArray(mechanics.displayTags, `${path}.displayTags`, issues);
      return;
    }
    case "companion": {
      checkFiniteNumber(mechanics.maxHealth, `${path}.maxHealth`, issues, {
        exclusiveMin: 0,
      });
      checkFiniteNumber(
        mechanics.moveSpeedTilesPerSec,
        `${path}.moveSpeedTilesPerSec`,
        issues,
        { min: 0 },
      );
      checkFiniteNumber(
        mechanics.attackRangeTiles,
        `${path}.attackRangeTiles`,
        issues,
        { min: 0 },
      );
      if (mechanics.recipe !== undefined) {
        validatePowerRecipeSummary(mechanics.recipe, `${path}.recipe`, issues);
      }
      checkStringArray(mechanics.displayTags, `${path}.displayTags`, issues);
      return;
    }
    case "enemy": {
      checkRequiredString(mechanics, "archetypeId", path, issues);
      checkFiniteNumber(mechanics.maxHealth, `${path}.maxHealth`, issues, {
        exclusiveMin: 0,
      });
      checkFiniteNumber(
        mechanics.moveSpeedTilesPerSec,
        `${path}.moveSpeedTilesPerSec`,
        issues,
        { min: 0 },
      );
      checkFiniteNumber(
        mechanics.aggroRadiusTiles,
        `${path}.aggroRadiusTiles`,
        issues,
        { min: 0 },
      );
      checkFiniteNumber(
        mechanics.attackRangeTiles,
        `${path}.attackRangeTiles`,
        issues,
        { min: 0 },
      );
      checkFiniteNumber(mechanics.baseDamage, `${path}.baseDamage`, issues, {
        min: 0,
      });
      checkStringArray(mechanics.displayTags, `${path}.displayTags`, issues);
      return;
    }
    case "boss": {
      checkRequiredString(mechanics, "encounterId", path, issues);
      validateWorldPoint(mechanics.arenaCenter, `${path}.arenaCenter`, issues);
      checkFiniteNumber(mechanics.arenaRadius, `${path}.arenaRadius`, issues, {
        exclusiveMin: 0,
      });
      checkFiniteNumber(
        mechanics.triggerRadius,
        `${path}.triggerRadius`,
        issues,
        { min: 0 },
      );
      checkFiniteNumber(mechanics.maxHealth, `${path}.maxHealth`, issues, {
        exclusiveMin: 0,
      });
      checkFiniteNumber(
        mechanics.moveSpeedTilesPerSec,
        `${path}.moveSpeedTilesPerSec`,
        issues,
        { min: 0 },
      );
      checkEnumString(
        mechanics.victoryPolicy,
        BOSS_VICTORY_POLICIES,
        `${path}.victoryPolicy`,
        issues,
        "INVALID_ROLE_PAYLOAD",
      );
      if (!Array.isArray(mechanics.phases) || mechanics.phases.length === 0) {
        addIssue(
          issues,
          "INVALID_ROLE_PAYLOAD",
          `${path}.phases`,
          "Boss must define at least one phase.",
        );
      } else {
        for (
          let phaseIndex = 0;
          phaseIndex < mechanics.phases.length;
          phaseIndex += 1
        ) {
          const phase = mechanics.phases[phaseIndex];
          const phasePath = `${path}.phases[${phaseIndex}]`;
          if (!isPlainRecord(phase)) {
            addIssue(
              issues,
              "INVALID_ROLE_PAYLOAD",
              phasePath,
              "Boss phase must be an object.",
            );
            continue;
          }
          checkRequiredString(phase, "name", phasePath, issues);
          checkFiniteNumber(
            phase.phaseIndex,
            `${phasePath}.phaseIndex`,
            issues,
            { integer: true, min: 0 },
          );
          checkFiniteNumber(
            phase.hpThresholdRatio,
            `${phasePath}.hpThresholdRatio`,
            issues,
            { max: 1, min: 0 },
          );
          checkStringArray(phase.abilityIds, `${phasePath}.abilityIds`, issues);
        }
      }
      checkStringArray(mechanics.displayTags, `${path}.displayTags`, issues);
      return;
    }
    case "terrain-layer": {
      checkEnumString(
        mechanics.layer,
        ["terrain-bg", "terrain-fg"] as const,
        `${path}.layer`,
        issues,
        "INVALID_ROLE_PAYLOAD",
      );
      if (typeof mechanics.hasCollision !== "boolean") {
        addIssue(
          issues,
          "INVALID_ROLE_PAYLOAD",
          `${path}.hasCollision`,
          "hasCollision must be a boolean.",
        );
      }
      checkFiniteNumber(mechanics.tileWidth, `${path}.tileWidth`, issues, {
        exclusiveMin: 0,
      });
      checkFiniteNumber(mechanics.tileHeight, `${path}.tileHeight`, issues, {
        exclusiveMin: 0,
      });
      if (mechanics.parallaxFactor !== undefined) {
        checkFiniteNumber(
          mechanics.parallaxFactor,
          `${path}.parallaxFactor`,
          issues,
          { min: 0 },
        );
      }
      return;
    }
    case "prop": {
      if (typeof mechanics.hasCollision !== "boolean") {
        addIssue(
          issues,
          "INVALID_ROLE_PAYLOAD",
          `${path}.hasCollision`,
          "hasCollision must be a boolean.",
        );
      }
      if (mechanics.collisionRadiusTiles !== undefined) {
        checkFiniteNumber(
          mechanics.collisionRadiusTiles,
          `${path}.collisionRadiusTiles`,
          issues,
          { min: 0 },
        );
      }
      if (mechanics.maxHealth !== undefined) {
        checkFiniteNumber(mechanics.maxHealth, `${path}.maxHealth`, issues, {
          exclusiveMin: 0,
        });
      }
      return;
    }
    case "standalone-media": {
      checkEnumString(
        mechanics.usage,
        [
          "cutscene",
          "hud",
          "loading-screen",
          "lore-card",
          "stamp",
          "other",
        ] as const,
        `${path}.usage`,
        issues,
        "INVALID_ROLE_PAYLOAD",
      );
      checkRequiredString(mechanics, "altText", path, issues);
      return;
    }
    default: {
      addIssue(
        issues,
        "INVALID_ROLE_PAYLOAD",
        path,
        `Unsupported content role "${role}".`,
      );
    }
  }
}

function validateContentDefinitionInternal(
  definition: unknown,
  path: string,
  issues: ContentValidationIssue[],
  knownRenditionIds?: ReadonlySet<string>,
  knownSourceAssetIds?: ReadonlySet<string>,
): void {
  if (!isPlainRecord(definition)) {
    addIssue(
      issues,
      "INVALID_TYPE",
      path,
      "Content definition must be an object.",
    );
    return;
  }

  checkVersionPair(definition, path, issues);
  checkRequiredString(definition, "id", path, issues);
  checkRequiredString(definition, "slug", path, issues);
  checkRequiredString(definition, "name", path, issues);
  if (typeof definition.description !== "string") {
    addIssue(
      issues,
      "INVALID_TYPE",
      `${path}.description`,
      "description must be a string.",
    );
  }
  checkFiniteNumber(definition.revision, `${path}.revision`, issues, {
    integer: true,
    min: 1,
  });
  checkEnumString(
    definition.status,
    CONTENT_LIFECYCLE_STATUSES,
    `${path}.status`,
    issues,
  );
  checkRequiredString(definition, "createdAt", path, issues);
  checkRequiredString(definition, "updatedAt", path, issues);
  checkStringArray(definition.tags, `${path}.tags`, issues);

  const sourceAssetIds = checkStringArray(
    definition.sourceAssetIds,
    `${path}.sourceAssetIds`,
    issues,
  );
  if (knownSourceAssetIds) {
    for (let index = 0; index < sourceAssetIds.length; index += 1) {
      const assetId = sourceAssetIds[index];
      if (assetId !== undefined && !knownSourceAssetIds.has(assetId)) {
        addIssue(
          issues,
          "DANGLING_REFERENCE",
          `${path}.sourceAssetIds[${index}]`,
          `Referenced source asset "${assetId}" does not exist.`,
        );
      }
    }
  }

  const validRole = checkEnumString(
    definition.role,
    CONTENT_ROLE_KINDS,
    `${path}.role`,
    issues,
  );
  if (validRole) {
    validateMechanicsPayload(
      definition.role as string,
      definition.mechanics,
      `${path}.mechanics`,
      issues,
    );
  }

  validateVisualSetInternal(
    definition.visualSet,
    `${path}.visualSet`,
    issues,
    knownRenditionIds,
  );
}

/**
 * Validates a `ContentDefinitionRecord` including version checks, role-specific
 * mechanics invariants, embedded visual set validation, and payload safety checks.
 */
export function validateContentDefinition(
  definition: unknown,
  knownRenditionIds?: ReadonlySet<string>,
): ContentValidationResult {
  const issues: ContentValidationIssue[] = [];
  scanPayloadSafety(definition, "$", 0, new Set<object>(), issues, {
    rejectDataUrls: true,
    rejectUnsafeStorageKeys: true,
  });
  validateContentDefinitionInternal(definition, "$", issues, knownRenditionIds);
  return buildResult(issues);
}

function validateContentPlacementInternal(
  placement: unknown,
  path: string,
  issues: ContentValidationIssue[],
): void {
  if (!isPlainRecord(placement)) {
    addIssue(
      issues,
      "INVALID_TYPE",
      path,
      "Content placement must be an object.",
    );
    return;
  }

  checkVersionPair(placement, path, issues);
  checkRequiredString(placement, "id", path, issues);
  checkRequiredString(placement, "contentId", path, issues);
  checkRequiredString(placement, "regionId", path, issues);
  checkRequiredString(placement, "createdAt", path, issues);
  checkRequiredString(placement, "updatedAt", path, issues);
  checkFiniteNumber(placement.revision, `${path}.revision`, issues, {
    integer: true,
    min: 1,
  });
  checkFiniteNumber(
    placement.contentRevision,
    `${path}.contentRevision`,
    issues,
    { integer: true, min: 1 },
  );
  validateWorldPoint(placement.position, `${path}.position`, issues);

  if (typeof placement.enabled !== "boolean") {
    addIssue(
      issues,
      "INVALID_TYPE",
      `${path}.enabled`,
      "enabled must be a boolean.",
    );
  }
  if (placement.rotationDeg !== undefined) {
    checkFiniteNumber(placement.rotationDeg, `${path}.rotationDeg`, issues);
  }
  if (placement.scale !== undefined) {
    checkFiniteNumber(placement.scale, `${path}.scale`, issues, {
      exclusiveMin: 0,
    });
  }
  if (placement.layerOverride !== undefined) {
    checkEnumString(
      placement.layerOverride,
      VISUAL_DRAW_LAYERS,
      `${path}.layerOverride`,
      issues,
    );
  }
  if (placement.spawnWeight !== undefined) {
    checkFiniteNumber(placement.spawnWeight, `${path}.spawnWeight`, issues, {
      min: 0,
    });
  }
  if (placement.maxCount !== undefined) {
    checkFiniteNumber(placement.maxCount, `${path}.maxCount`, issues, {
      integer: true,
      min: 1,
    });
  }
}

/**
 * Validates a `ContentPlacementRecord`, ensuring safe coordinates, versions,
 * revision numbers, and absence of forbidden payloads.
 */
export function validateContentPlacement(
  placement: unknown,
): ContentValidationResult {
  const issues: ContentValidationIssue[] = [];
  scanPayloadSafety(placement, "$", 0, new Set<object>(), issues, {
    rejectDataUrls: true,
    rejectUnsafeStorageKeys: true,
  });
  validateContentPlacementInternal(placement, "$", issues);
  return buildResult(issues);
}

function validateSourceAssetInternal(
  asset: unknown,
  path: string,
  issues: ContentValidationIssue[],
): void {
  if (!isPlainRecord(asset)) {
    addIssue(
      issues,
      "INVALID_TYPE",
      path,
      "Source asset record must be an object.",
    );
    return;
  }

  checkRequiredString(asset, "id", path, issues);
  checkRequiredString(asset, "originalFilename", path, issues);
  checkRequiredString(asset, "sha256", path, issues);
  checkRequiredString(asset, "createdAt", path, issues);
  checkRequiredString(asset, "updatedAt", path, issues);
  const storageKey = checkRequiredString(asset, "storageKey", path, issues);
  if (storageKey !== null && hasUnsafeStorageKey(storageKey)) {
    addIssue(
      issues,
      "PATH_TRAVERSAL",
      `${path}.storageKey`,
      `Invalid storageKey "${storageKey}".`,
    );
  }
  checkEnumString(
    asset.mimeType,
    SOURCE_ASSET_MIME_TYPES,
    `${path}.mimeType`,
    issues,
    "INVALID_MIME_TYPE",
  );
  checkEnumString(
    asset.accessScope,
    SOURCE_ASSET_ACCESS_SCOPES,
    `${path}.accessScope`,
    issues,
  );
  checkEnumString(asset.origin, SOURCE_ASSET_ORIGINS, `${path}.origin`, issues);
  checkFiniteNumber(asset.width, `${path}.width`, issues, {
    exclusiveMin: 0,
    integer: true,
  });
  checkFiniteNumber(asset.height, `${path}.height`, issues, {
    exclusiveMin: 0,
    integer: true,
  });
  checkFiniteNumber(asset.byteSize, `${path}.byteSize`, issues, {
    integer: true,
    min: 0,
  });
  checkFiniteNumber(asset.revision, `${path}.revision`, issues, {
    integer: true,
    min: 1,
  });
  checkStringArray(asset.tags, `${path}.tags`, issues);
}

function validateRenditionInternal(
  rendition: unknown,
  path: string,
  issues: ContentValidationIssue[],
  knownSourceAssetIds: ReadonlySet<string>,
): void {
  if (!isPlainRecord(rendition)) {
    addIssue(
      issues,
      "INVALID_TYPE",
      path,
      "Asset rendition record must be an object.",
    );
    return;
  }

  checkRequiredString(rendition, "id", path, issues);
  const sourceAssetId = checkRequiredString(
    rendition,
    "sourceAssetId",
    path,
    issues,
  );
  if (sourceAssetId !== null && !knownSourceAssetIds.has(sourceAssetId)) {
    addIssue(
      issues,
      "DANGLING_REFERENCE",
      `${path}.sourceAssetId`,
      `Rendition references missing source asset "${sourceAssetId}".`,
    );
  }
  checkRequiredString(rendition, "sha256", path, issues);
  checkRequiredString(rendition, "createdAt", path, issues);
  const storageKey = checkRequiredString(rendition, "storageKey", path, issues);
  if (storageKey !== null && hasUnsafeStorageKey(storageKey)) {
    addIssue(
      issues,
      "PATH_TRAVERSAL",
      `${path}.storageKey`,
      `Invalid storageKey "${storageKey}".`,
    );
  }
  checkEnumString(
    rendition.mimeType,
    SOURCE_ASSET_MIME_TYPES,
    `${path}.mimeType`,
    issues,
    "INVALID_MIME_TYPE",
  );
  checkEnumString(
    rendition.purpose,
    ASSET_RENDITION_PURPOSES,
    `${path}.purpose`,
    issues,
  );
  checkFiniteNumber(rendition.width, `${path}.width`, issues, {
    exclusiveMin: 0,
    integer: true,
  });
  checkFiniteNumber(rendition.height, `${path}.height`, issues, {
    exclusiveMin: 0,
    integer: true,
  });
  checkFiniteNumber(rendition.byteSize, `${path}.byteSize`, issues, {
    integer: true,
    min: 0,
  });
  checkFiniteNumber(rendition.revision, `${path}.revision`, issues, {
    integer: true,
    min: 1,
  });
  if (!isPlainRecord(rendition.provenance)) {
    addIssue(
      issues,
      "MISSING_REQUIRED_FIELD",
      `${path}.provenance`,
      "Rendition provenance is required.",
    );
  }
  if (!isPlainRecord(rendition.transforms)) {
    addIssue(
      issues,
      "MISSING_REQUIRED_FIELD",
      `${path}.transforms`,
      "Rendition transforms object is required.",
    );
  }
}

/**
 * Validates a complete `ContentReleaseManifest`, including payload safety,
 * versions, MIME types, storage keys, duplicate IDs, and cross-entity
 * referential integrity across source assets, renditions, definitions, and placements.
 */
export function validateReleaseManifest(
  manifest: unknown,
): ContentValidationResult {
  const issues: ContentValidationIssue[] = [];
  scanPayloadSafety(manifest, "$", 0, new Set<object>(), issues, {
    rejectDataUrls: true,
    rejectUnsafeStorageKeys: true,
  });

  if (!isPlainRecord(manifest)) {
    addIssue(
      issues,
      "INVALID_TYPE",
      "$",
      "Release manifest must be an object.",
    );
    return buildResult(issues);
  }

  checkVersionPair(manifest, "$", issues);
  checkRequiredString(manifest, "releaseId", "$", issues);
  checkRequiredString(manifest, "label", "$", issues);
  checkRequiredString(manifest, "publishedAt", "$", issues);
  checkFiniteNumber(manifest.releaseVersion, "$.releaseVersion", issues, {
    integer: true,
    min: 1,
  });

  const sourceAssetIds = new Set<string>();
  const renditionIds = new Set<string>();
  const definitionRevisions = new Map<string, Set<number>>();

  if (!Array.isArray(manifest.sourceAssets)) {
    addIssue(
      issues,
      "INVALID_TYPE",
      "$.sourceAssets",
      "sourceAssets must be an array.",
    );
  } else {
    for (let index = 0; index < manifest.sourceAssets.length; index += 1) {
      const asset = manifest.sourceAssets[index];
      const assetPath = `$.sourceAssets[${index}]`;
      if (isPlainRecord(asset) && isNonEmptyString(asset.id)) {
        if (sourceAssetIds.has(asset.id)) {
          addIssue(
            issues,
            "DUPLICATE_ID",
            `${assetPath}.id`,
            `Duplicate sourceAsset id "${asset.id}".`,
          );
        }
        sourceAssetIds.add(asset.id);
      }
      validateSourceAssetInternal(asset, assetPath, issues);
    }
  }

  if (!Array.isArray(manifest.renditions)) {
    addIssue(
      issues,
      "INVALID_TYPE",
      "$.renditions",
      "renditions must be an array.",
    );
  } else {
    for (let index = 0; index < manifest.renditions.length; index += 1) {
      const rendition = manifest.renditions[index];
      const renditionPath = `$.renditions[${index}]`;
      if (isPlainRecord(rendition) && isNonEmptyString(rendition.id)) {
        if (renditionIds.has(rendition.id)) {
          addIssue(
            issues,
            "DUPLICATE_ID",
            `${renditionPath}.id`,
            `Duplicate rendition id "${rendition.id}".`,
          );
        }
        renditionIds.add(rendition.id);
      }
      validateRenditionInternal(
        rendition,
        renditionPath,
        issues,
        sourceAssetIds,
      );
    }
  }

  if (!Array.isArray(manifest.definitions)) {
    addIssue(
      issues,
      "INVALID_TYPE",
      "$.definitions",
      "definitions must be an array.",
    );
  } else {
    const seenDefKeys = new Set<string>();
    for (let index = 0; index < manifest.definitions.length; index += 1) {
      const definition = manifest.definitions[index];
      const defPath = `$.definitions[${index}]`;
      if (
        isPlainRecord(definition) &&
        isNonEmptyString(definition.id) &&
        isFiniteNumber(definition.revision)
      ) {
        const key = `${definition.id}@${definition.revision}`;
        if (seenDefKeys.has(key)) {
          addIssue(
            issues,
            "DUPLICATE_ID",
            defPath,
            `Duplicate definition revision "${key}".`,
          );
        }
        seenDefKeys.add(key);
        const existingRevisions =
          definitionRevisions.get(definition.id) ?? new Set<number>();
        existingRevisions.add(definition.revision);
        definitionRevisions.set(definition.id, existingRevisions);
      }
      validateContentDefinitionInternal(
        definition,
        defPath,
        issues,
        renditionIds,
        sourceAssetIds,
      );
    }
  }

  if (!Array.isArray(manifest.placements)) {
    addIssue(
      issues,
      "INVALID_TYPE",
      "$.placements",
      "placements must be an array.",
    );
  } else {
    const placementIds = new Set<string>();
    for (let index = 0; index < manifest.placements.length; index += 1) {
      const placement = manifest.placements[index];
      const placementPath = `$.placements[${index}]`;
      validateContentPlacementInternal(placement, placementPath, issues);
      if (!isPlainRecord(placement)) {
        continue;
      }
      if (isNonEmptyString(placement.id)) {
        if (placementIds.has(placement.id)) {
          addIssue(
            issues,
            "DUPLICATE_ID",
            `${placementPath}.id`,
            `Duplicate placement id "${placement.id}".`,
          );
        }
        placementIds.add(placement.id);
      }
      if (
        isNonEmptyString(placement.contentId) &&
        isFiniteNumber(placement.contentRevision)
      ) {
        const revisions = definitionRevisions.get(placement.contentId);
        if (!revisions?.has(placement.contentRevision)) {
          addIssue(
            issues,
            "DANGLING_REFERENCE",
            placementPath,
            `Placement references missing definition "${placement.contentId}@${placement.contentRevision}".`,
          );
        }
      }
    }
  }

  return buildResult(issues);
}
