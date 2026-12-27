import {
  type PowerEffectNode,
  type PowerRecipe,
  validatePowerRecipeEnvelope,
} from "@resync-game-framework/api";
import { MELEE_BEHAVIOR_CATALOG } from "../../meleeBehaviors";
import { MELEE_MODIFIER_PRESETS } from "../../meleeSkills";
import { RANGED_MODIFIER_PRESETS } from "../../rangedProjectiles";
import type { SandboxDraft } from "../../sandboxBuilder";
import {
  createDefaultPowerRegistry,
  type PowerNodeRegistry,
  validateRegisteredNodeOrFail,
} from "../registry";
import type { CompatibilityDiagnostic } from "../types";
import {
  buildEffectiveRecipeContext,
  createEmptyGearContext,
  getCappedMeleeStatByGear,
  getCappedRangedStatByGear,
} from "./effectiveRecipe";
import type {
  DraftRevalidationResult,
  NodeCompatibilityCheck,
  PrerequisiteFixOption,
  StaleDraftIssue,
  ValidationEntryPath,
  ValidationGearContext,
  ValidationReport,
} from "./types";

/** Flight-only extended projectile behaviors that conflict with Orbit motion. */
export const ORBIT_EXCLUDED_FLIGHT_BEHAVIORS: readonly string[] = [
  "proj-behavior:accelerating",
  "proj-behavior:converging",
  "proj-behavior:growing",
  "proj-behavior:lingering",
  "proj-behavior:mine",
  "proj-behavior:orbit-seeker",
  "proj-behavior:oscillating",
  "proj-behavior:spiral",
  "proj-behavior:sticky",
  "proj-behavior:wall-bounce",
];

/** Canonical flight-only ranged presets that conflict with Orbit motion. */
export const ORBIT_EXCLUDED_RANGED_PRESETS: readonly string[] = [
  "ranged-preset:boomerang",
  "ranged-preset:chainLightning",
  "ranged-preset:farRange",
  "ranged-preset:fastBolt",
  "ranged-preset:homing",
  "ranged-preset:pierceTwo",
  "ranged-preset:recallBlade",
  "ranged-preset:splitShards",
];

const ALL_ORBIT_EXCLUDED = new Set<string>([
  ...ORBIT_EXCLUDED_RANGED_PRESETS,
  ...ORBIT_EXCLUDED_FLIGHT_BEHAVIORS,
]);

const AIRBORNE_SOURCE_FEATURE_IDS = new Set<string>([
  "melee-behavior:launch",
  "status:suspension",
]);

/**
 * Resolves a human-readable label for a feature ID, preferring gear labels when
 * the feature originates from equipped gear rather than the authored recipe.
 */
function resolveLabel(
  featureId: string,
  registry: PowerNodeRegistry,
  gearLabels: Readonly<Record<string, string>>,
  recipeIds: ReadonlySet<string>,
): string {
  if (!recipeIds.has(featureId) && gearLabels[featureId]) {
    return gearLabels[featureId];
  }
  return registry.nodes.get(featureId)?.label ?? featureId;
}

/**
 * Builds a deterministic deduplication key for an unordered feature pair.
 */
function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * Evaluates whether a `requiresAnyOf` constraint is satisfied by the active
 * recipe + gear features, capability tags, or recipe geometry.
 */
function isRequirementSatisfied(
  featureId: string,
  requiresAnyOf: readonly string[],
  allPresentIds: ReadonlySet<string>,
  allProvidedTags: ReadonlySet<string>,
  effectiveRecipe: PowerRecipe,
): boolean {
  if (requiresAnyOf.some((reqId) => allPresentIds.has(reqId))) {
    return true;
  }
  if (
    featureId === "proj-behavior:converging" &&
    (effectiveRecipe.geometry.count > 1 ||
      allProvidedTags.has("multi-shot") ||
      requiresAnyOf.some((id) => allPresentIds.has(id)))
  ) {
    return true;
  }
  if (
    featureId === "melee-behavior:ground-bounce" &&
    (allProvidedTags.has("airborne-source") ||
      Array.from(AIRBORNE_SOURCE_FEATURE_IDS).some((id) =>
        allPresentIds.has(id),
      ))
  ) {
    return true;
  }
  return false;
}

/**
 * Collects all `providesTags` contributed by nodes present in the recipe or gear.
 */
function collectProvidedTags(
  allPresentIds: ReadonlySet<string>,
  gearTags: readonly string[],
  registry: PowerNodeRegistry,
): Set<string> {
  const tags = new Set<string>(gearTags);
  for (const id of allPresentIds) {
    const desc = registry.nodes.get(id);
    if (desc?.providesTags) {
      for (const t of desc.providesTags) {
        tags.add(t);
      }
    }
  }
  return tags;
}

/**
 * Builds a valid `PowerEffectNode` from a registered descriptor's default parameters.
 */
function buildDefaultNodeForFeature(
  featureId: string,
  registry: PowerNodeRegistry,
): PowerEffectNode | null {
  const descriptor = registry.nodes.get(featureId);
  if (!descriptor) return null;
  const params: Record<string, boolean | number | string> = {};
  for (const spec of descriptor.parameters) {
    params[spec.key] = spec.defaultValue;
  }
  if (featureId.startsWith("melee-behavior:")) {
    const bKey = featureId.slice(
      "melee-behavior:".length,
    ) as keyof typeof MELEE_BEHAVIOR_CATALOG;
    const meta = MELEE_BEHAVIOR_CATALOG[bKey];
    if (meta) {
      for (const [pk, pv] of Object.entries(meta.defaultBehavior)) {
        if (
          pk !== "kind" &&
          (typeof pv === "number" ||
            typeof pv === "boolean" ||
            typeof pv === "string")
        ) {
          params[pk] = pv;
        }
      }
    }
  }
  const slug = featureId.replace(/[^a-zA-Z0-9_-]/g, "-");
  const timing: PowerEffectNode["timing"] = (() => {
    if (descriptor.category === "status") return "on-impact";
    if (descriptor.category === "behavior") return "on-hit";
    return "on-cast";
  })();
  return {
    category: descriptor.category,
    featureId,
    nodeId: `node-autofix-${slug}`,
    originMode:
      descriptor.category === "status" || descriptor.category === "behavior"
        ? "impact-point"
        : undefined,
    params,
    targetMode:
      descriptor.category === "status" || descriptor.category === "behavior"
        ? "hit-target"
        : undefined,
    timing,
  };
}

/**
 * Checks whether inserting `autoFixFeatureId` into `recipe` is safe:
 * - Feature must exist in `registry` and have active runtime handlers.
 * - Feature must not already be present.
 * - Inserting it must not introduce any NEW incompatible conflict with existing
 *   recipe or gear features.
 *
 * @param recipe - Target recipe needing a prerequisite
 * @param autoFixFeatureId - Candidate prerequisite feature ID
 * @param gear - Current gameplay loadout context
 * @param registry - Active `PowerNodeRegistry`
 * @returns Safety decision with optional explanation
 */
export function isAutoFixSafe(
  recipe: PowerRecipe,
  autoFixFeatureId: string,
  gear: ValidationGearContext = createEmptyGearContext(),
  registry: PowerNodeRegistry = createDefaultPowerRegistry(),
): { reason?: string; safe: boolean } {
  if (recipe.nodes.some((n) => n.featureId === autoFixFeatureId)) {
    return { reason: "Prerequisite is already present.", safe: false };
  }
  const regCheck = validateRegisteredNodeOrFail(registry, {
    featureId: autoFixFeatureId,
  });
  if (!regCheck.ok) {
    return { reason: regCheck.message, safe: false };
  }
  const candidate = insertPrerequisiteNodeUnchecked(
    recipe,
    autoFixFeatureId,
    registry,
  );
  if (!candidate) {
    return {
      reason: `Could not construct node for '${autoFixFeatureId}'.`,
      safe: false,
    };
  }
  const before = validateEffectivePowerRecipe(recipe, gear, {
    checkAutoFixSafety: false,
    entryPath: "compile",
    registry,
  });
  const after = validateEffectivePowerRecipe(candidate, gear, {
    checkAutoFixSafety: false,
    entryPath: "compile",
    registry,
  });
  const beforePairs = new Set(
    before.incompatibleDiagnostics.map((d) =>
      pairKey(d.featureId, d.relatedFeatureId ?? ""),
    ),
  );
  const introduced = after.incompatibleDiagnostics.find(
    (d) => !beforePairs.has(pairKey(d.featureId, d.relatedFeatureId ?? "")),
  );
  if (introduced) {
    return {
      reason: `Adding ${regCheck.descriptor.label} would conflict: ${introduced.message}`,
      safe: false,
    };
  }
  return { safe: true };
}

function insertPrerequisiteNodeUnchecked(
  recipe: PowerRecipe,
  autoFixFeatureId: string,
  registry: PowerNodeRegistry,
): PowerRecipe | null {
  const inserted = buildDefaultNodeForFeature(autoFixFeatureId, registry);
  if (!inserted) return null;
  let nextGeometry = recipe.geometry;
  if (autoFixFeatureId === "ranged-preset:coneTriple") {
    nextGeometry = {
      ...recipe.geometry,
      count: Math.max(3, recipe.geometry.count),
      pattern: recipe.geometry.pattern === "orbit" ? "orbit" : "cone",
      spreadRad: recipe.geometry.spreadRad ?? 0.42,
    };
  } else if (autoFixFeatureId === "ranged-preset:ringBurst") {
    nextGeometry = {
      ...recipe.geometry,
      count: Math.max(6, recipe.geometry.count),
      pattern: recipe.geometry.pattern === "orbit" ? "orbit" : "ring",
    };
  }
  return {
    ...recipe,
    geometry: nextGeometry,
    nodes: [inserted, ...recipe.nodes],
  };
}

/**
 * Safely applies a 1-click prerequisite fix by inserting the missing feature
 * before dependent nodes without discarding any existing user selections.
 * Returns the original recipe unchanged if the fix is unsafe or already present.
 *
 * @param recipe - Recipe missing a prerequisite
 * @param autoFixFeatureId - Canonical prerequisite feature ID
 * @param gear - Optional gameplay loadout context
 * @param registry - Optional feature registry
 * @returns Updated `PowerRecipe` (or original if unsafe / duplicate)
 */
export function applyPrerequisiteFix(
  recipe: PowerRecipe,
  autoFixFeatureId: string,
  gear: ValidationGearContext = createEmptyGearContext(),
  registry: PowerNodeRegistry = createDefaultPowerRegistry(),
): PowerRecipe {
  if (recipe.nodes.some((n) => n.featureId === autoFixFeatureId)) {
    return recipe;
  }
  const safety = isAutoFixSafe(recipe, autoFixFeatureId, gear, registry);
  if (!safety.safe) {
    return recipe;
  }
  return (
    insertPrerequisiteNodeUnchecked(recipe, autoFixFeatureId, registry) ??
    recipe
  );
}

/**
 * Centralized compatibility validation engine evaluating a `PowerRecipe`
 * together with equipped gear across all 5 diagnostic kinds:
 * `compatible`, `synergy`, `requires`, `situational`, and `incompatible`.
 *
 * Never mutates or silently drops any authored choice.
 *
 * @param recipe - Candidate `PowerRecipe`
 * @param gear - Equipped gear and companion/aura context
 * @param options - Optional registry and entry path tag
 * @returns Structured `ValidationReport`
 */
export function validateEffectivePowerRecipe(
  recipe: PowerRecipe,
  gear: ValidationGearContext = createEmptyGearContext(),
  options?: {
    checkAutoFixSafety?: boolean;
    entryPath?: ValidationEntryPath;
    registry?: PowerNodeRegistry;
  },
): ValidationReport {
  const registry = options?.registry ?? createDefaultPowerRegistry();
  const entryPath = options?.entryPath ?? "compile";
  const checkAutoFixSafety = options?.checkAutoFixSafety ?? true;
  const { effectiveRecipe, gearInfo, gearNodes } = buildEffectiveRecipeContext(
    recipe,
    gear,
  );

  const recipeIds = new Set(recipe.nodes.map((n) => n.featureId));
  const gearNodeIds = new Set(gearNodes.map((n) => n.featureId));
  const allPresentIds = new Set<string>([...recipeIds, ...gearNodeIds]);
  const allProvidedTags = collectProvidedTags(
    allPresentIds,
    gearInfo.tags,
    registry,
  );

  const diagnostics: CompatibilityDiagnostic[] = [];
  const emittedIncompatPairs = new Set<string>();
  const emittedSynergyPairs = new Set<string>();
  const emittedSituationalIds = new Set<string>();
  const autoFixes: PrerequisiteFixOption[] = [];

  const pushIncompatible = (
    featureId: string,
    relatedFeatureId: string,
    message: string,
    nodeId?: string,
  ) => {
    const key = pairKey(featureId, relatedFeatureId);
    if (emittedIncompatPairs.has(key)) return;
    emittedIncompatPairs.add(key);
    diagnostics.push({
      featureId,
      kind: "incompatible",
      message,
      nodeId,
      relatedFeatureId,
    });
  };

  const pushSynergy = (
    featureId: string,
    relatedFeatureId: string,
    message: string,
    nodeId?: string,
  ) => {
    const key = pairKey(featureId, relatedFeatureId);
    if (emittedSynergyPairs.has(key)) return;
    emittedSynergyPairs.add(key);
    diagnostics.push({
      featureId,
      kind: "synergy",
      message,
      nodeId,
      relatedFeatureId,
    });
  };

  // Highlight canonical named combos & reactions BEFORE the generic loop so
  // their richer explanations win deduplication.
  if (allPresentIds.has("status:wet") && allPresentIds.has("status:shock")) {
    diagnostics.push({
      featureId: "reaction:conduct",
      kind: "synergy",
      message:
        "Synergy (Conduct): Applying Wet + Shock chains lightning to nearby Wet enemies.",
      relatedFeatureId: "status:shock",
    });
  }
  if (allPresentIds.has("status:wet") && allPresentIds.has("status:chill")) {
    diagnostics.push({
      featureId: "reaction:freeze",
      kind: "synergy",
      message:
        "Synergy (Freeze): Applying Wet + Chill encases the target in solid Freeze.",
      relatedFeatureId: "status:chill",
    });
  }
  if (
    allPresentIds.has("melee-behavior:launch") &&
    allPresentIds.has("melee-behavior:ground-bounce")
  ) {
    pushSynergy(
      "melee-behavior:launch",
      "melee-behavior:ground-bounce",
      "Synergy: Launch lifts foes airborne so Ground Bounce triggers a landing shockwave once per launch.",
    );
  }
  if (
    allPresentIds.has("proj-behavior:sticky") &&
    allPresentIds.has("proj-behavior:delayed-explosion")
  ) {
    pushSynergy(
      "proj-behavior:sticky",
      "proj-behavior:delayed-explosion",
      "Synergy (Sticky + Delayed Blast): Sticky attaches the projectile to moving targets so Delayed Explosion detonates on them.",
    );
  }

  // Check every authored node against the registry + effective feature set
  for (const node of recipe.nodes) {
    const regCheck = validateRegisteredNodeOrFail(registry, node);
    if (!regCheck.ok) {
      diagnostics.push({
        featureId: node.featureId,
        kind: "incompatible",
        message: regCheck.message,
        nodeId: node.nodeId,
      });
      continue;
    }

    const { compatibility, label } = regCheck.descriptor;

    // 1. Registry-declared incompatibilities (against recipe + gear)
    if (compatibility.incompatibleWith) {
      for (const badId of compatibility.incompatibleWith) {
        if (!allPresentIds.has(badId)) continue;
        const badLabel = resolveLabel(
          badId,
          registry,
          gearInfo.labelsByFeatureId,
          recipeIds,
        );
        const customReason = compatibility.reasonByTarget?.[badId];
        pushIncompatible(
          node.featureId,
          badId,
          customReason ??
            `${label} is incompatible with ${badLabel}. Remove ${badLabel} first.`,
          node.nodeId,
        );
      }
    }

    // 2. Orbit vs flight-only exclusion (covers both ranged presets and extended behaviors)
    if (
      node.featureId === "ranged-preset:orbitGuard" ||
      ALL_ORBIT_EXCLUDED.has(node.featureId)
    ) {
      const orbitPresent = allPresentIds.has("ranged-preset:orbitGuard");
      if (orbitPresent && node.featureId === "ranged-preset:orbitGuard") {
        for (const flightId of ALL_ORBIT_EXCLUDED) {
          if (!allPresentIds.has(flightId)) continue;
          const flightLabel = resolveLabel(
            flightId,
            registry,
            gearInfo.labelsByFeatureId,
            recipeIds,
          );
          pushIncompatible(
            node.featureId,
            flightId,
            `Orbit uses circular tether motion around the caster and cannot combine with flight-only property ${flightLabel}. Remove ${flightLabel} first.`,
            node.nodeId,
          );
        }
      } else if (orbitPresent && ALL_ORBIT_EXCLUDED.has(node.featureId)) {
        const orbitLabel = resolveLabel(
          "ranged-preset:orbitGuard",
          registry,
          gearInfo.labelsByFeatureId,
          recipeIds,
        );
        pushIncompatible(
          node.featureId,
          "ranged-preset:orbitGuard",
          `${label} is a flight-only property and cannot combine with ${orbitLabel}. Remove ${orbitLabel} first.`,
          node.nodeId,
        );
      }
    }

    // 3. Unmet prerequisites (`requiresAnyOf`) + safe 1-click auto-fix metadata
    if (
      compatibility.requiresAnyOf &&
      compatibility.requiresAnyOf.length > 0 &&
      !isRequirementSatisfied(
        node.featureId,
        compatibility.requiresAnyOf,
        allPresentIds,
        allProvidedTags,
        effectiveRecipe,
      )
    ) {
      const primaryReq = compatibility.requiresAnyOf[0] ?? "";
      const autoFixId = compatibility.autoFixFeatureId ?? primaryReq;
      const customReason = compatibility.reasonByTarget?.[primaryReq];
      const reqLabel = registry.nodes.get(primaryReq)?.label ?? primaryReq;
      const message =
        customReason ??
        `${label} requires ${reqLabel} in the recipe (or equipped gear) to function.`;

      const safety = checkAutoFixSafety
        ? isAutoFixSafe(recipe, autoFixId, gear, registry)
        : { safe: false };
      diagnostics.push({
        autoFixFeatureId: autoFixId,
        featureId: node.featureId,
        kind: "requires",
        message,
        nodeId: node.nodeId,
        relatedFeatureId: primaryReq,
      });
      if (checkAutoFixSafety) {
        autoFixes.push({
          autoFixFeatureId: autoFixId,
          label: `Add ${registry.nodes.get(autoFixId)?.label ?? autoFixId}`,
          reason: message,
          safe: safety.safe,
          targetFeatureId: node.featureId,
          unsafeReason: safety.reason,
        });
      }
    }

    // 4. Situational notes (NEVER blocking — allows valid team / ally setups!)
    if (
      compatibility.situationalNote &&
      !emittedSituationalIds.has(node.featureId)
    ) {
      emittedSituationalIds.add(node.featureId);
      diagnostics.push({
        featureId: node.featureId,
        kind: "situational",
        message: compatibility.situationalNote,
        nodeId: node.nodeId,
      });
    }

    // 5. Explicit registry synergies with other present recipe/gear features
    if (compatibility.synergyWith) {
      for (const synId of compatibility.synergyWith) {
        if (!allPresentIds.has(synId)) continue;
        // Skip self-pairs or reaction pseudo-synergies handled with richer messages below
        if (synId === node.featureId) continue;
        if (synId.startsWith("reaction:")) continue;
        const synLabel = resolveLabel(
          synId,
          registry,
          gearInfo.labelsByFeatureId,
          recipeIds,
        );
        pushSynergy(
          node.featureId,
          synId,
          `Synergy: ${label} pairs well with ${synLabel}.`,
          node.nodeId,
        );
      }
    }
  }

  // Partition diagnostics by kind
  const incompatibleDiagnostics = diagnostics.filter(
    (d) => d.kind === "incompatible",
  );
  const requiresDiagnostics = diagnostics.filter((d) => d.kind === "requires");
  const situationalDiagnostics = diagnostics.filter(
    (d) => d.kind === "situational",
  );
  const synergyDiagnostics = diagnostics.filter((d) => d.kind === "synergy");
  const blockingDiagnostics = [
    ...incompatibleDiagnostics,
    ...requiresDiagnostics,
  ];

  // Emit explicit `compatible` diagnostic when nothing blocks the recipe
  const compatibleDiagnostics: CompatibilityDiagnostic[] = [];
  if (blockingDiagnostics.length === 0) {
    const compatDiag: CompatibilityDiagnostic = {
      featureId: recipe.id,
      kind: "compatible",
      message:
        situationalDiagnostics.length > 0
          ? "Compatible (with situational notes): no conflicts or missing prerequisites."
          : "Compatible: all recipe nodes and equipped gear modifiers work together.",
    };
    compatibleDiagnostics.push(compatDiag);
    diagnostics.push(compatDiag);
  }

  let status: ValidationReport["status"] = "compatible";
  if (blockingDiagnostics.length > 0) {
    status = "blocked";
  } else if (situationalDiagnostics.length > 0) {
    status = "situational";
  }

  return {
    autoFixes,
    blockingDiagnostics,
    canApply: blockingDiagnostics.length === 0,
    canEquip: blockingDiagnostics.length === 0,
    compatibleDiagnostics,
    diagnostics,
    effectiveRecipe,
    entryPath,
    envelopeErrors: [],
    gearFeatureIds: gearInfo.featureIds,
    gearTags: gearInfo.tags,
    incompatibleDiagnostics,
    requiresDiagnostics,
    situationalDiagnostics,
    status,
    synergyDiagnostics,
  };
}

/**
 * Single centralized entry point for validating across UI, search, presets,
 * JSON import, compilation, and live equip. Guarantees identical diagnostics
 * and blocking rules across every path without duplicating the compiler.
 *
 * @param entryPath - Caller entry path (`ui`, `search`, `preset`, `import`, `compile`, `equip`)
 * @param input - `PowerRecipe` (or raw JSON string / unknown object for `"import"`)
 * @param gear - Current equipped gear context
 * @param registry - Optional feature registry
 * @returns Standardized `ValidationReport`
 */
export function validateForEntryPath(
  entryPath: ValidationEntryPath,
  input: PowerRecipe | string | unknown,
  gear: ValidationGearContext = createEmptyGearContext(),
  registry: PowerNodeRegistry = createDefaultPowerRegistry(),
): ValidationReport {
  if (entryPath === "import") {
    const envelope = validatePowerRecipeEnvelope(input);
    if (!envelope.ok) {
      const envDiags: CompatibilityDiagnostic[] = envelope.errors.map(
        (err) => ({
          featureId: "recipe-envelope",
          kind: "incompatible",
          message: err,
        }),
      );
      return {
        autoFixes: [],
        blockingDiagnostics: envDiags,
        canApply: false,
        canEquip: false,
        compatibleDiagnostics: [],
        diagnostics: envDiags,
        effectiveRecipe: {
          activation: { mode: "active-press" },
          costs: { cooldownSeconds: 1, manaCost: 0, maxCharges: 1 },
          delivery: "projectile",
          description: "",
          geometry: { count: 1, pattern: "single", radius: 0.4, range: 6 },
          id: "invalid-import",
          name: "Invalid Import",
          nodes: [],
          presentation: { accentColor: "#ef4444", stageCues: [] },
          schemaVersion: 1,
          source: "ability",
          tags: [],
          targeting: { maxRange: 6, mode: "aim-direction" },
        },
        entryPath,
        envelopeErrors: envelope.errors,
        gearFeatureIds: [],
        gearTags: [],
        incompatibleDiagnostics: envDiags,
        requiresDiagnostics: [],
        situationalDiagnostics: [],
        status: "blocked",
        synergyDiagnostics: [],
      };
    }
    return validateEffectivePowerRecipe(envelope.recipe, gear, {
      entryPath,
      registry,
    });
  }

  return validateEffectivePowerRecipe(input as PowerRecipe, gear, {
    entryPath,
    registry,
  });
}

/**
 * Checks whether toggling/adding `candidateFeatureId` in `recipe` is compatible,
 * synergistic, situational, missing a prerequisite, or incompatible.
 * Deselecting an already-present feature is ALWAYS allowed.
 *
 * @param recipe - Current authored `PowerRecipe`
 * @param candidateFeatureId - Feature ID to check
 * @param gear - Current equipped gear context
 * @param registry - Optional feature registry
 * @returns Actionable `NodeCompatibilityCheck`
 */
export function checkNodeCompatibility(
  recipe: PowerRecipe,
  candidateFeatureId: string,
  gear: ValidationGearContext = createEmptyGearContext(),
  registry: PowerNodeRegistry = createDefaultPowerRegistry(),
): NodeCompatibilityCheck {
  // Always allow deselection of an already-present node
  if (recipe.nodes.some((n) => n.featureId === candidateFeatureId)) {
    return {
      allowed: true,
      diagnostics: [],
      featureId: candidateFeatureId,
      kind: "compatible",
      reason: "Already selected — click to remove.",
    };
  }

  const regCheck = validateRegisteredNodeOrFail(registry, {
    featureId: candidateFeatureId,
  });
  if (!regCheck.ok) {
    return {
      allowed: false,
      diagnostics: [
        {
          featureId: candidateFeatureId,
          kind: "incompatible",
          message: regCheck.message,
        },
      ],
      featureId: candidateFeatureId,
      kind: "incompatible",
      reason: regCheck.message,
    };
  }

  const candidateNode = buildDefaultNodeForFeature(
    candidateFeatureId,
    registry,
  );
  if (!candidateNode) {
    return {
      allowed: false,
      diagnostics: [],
      featureId: candidateFeatureId,
      kind: "incompatible",
      reason: `Could not construct preview node for '${candidateFeatureId}'.`,
    };
  }

  const before = validateEffectivePowerRecipe(recipe, gear, {
    entryPath: "ui",
    registry,
  });
  const after = validateEffectivePowerRecipe(
    { ...recipe, nodes: [...recipe.nodes, candidateNode] },
    gear,
    { entryPath: "ui", registry },
  );

  // Only attribute diagnostics that touch the candidate feature
  const relevant = after.diagnostics.filter(
    (d) =>
      d.featureId === candidateFeatureId ||
      d.relatedFeatureId === candidateFeatureId,
  );
  const newIncompat = relevant.find(
    (d) =>
      d.kind === "incompatible" &&
      !before.incompatibleDiagnostics.some(
        (b) =>
          pairKey(b.featureId, b.relatedFeatureId ?? "") ===
          pairKey(d.featureId, d.relatedFeatureId ?? ""),
      ),
  );
  if (newIncompat) {
    return {
      allowed: false,
      diagnostics: relevant,
      featureId: candidateFeatureId,
      kind: "incompatible",
      reason: newIncompat.message,
    };
  }
  const reqDiag = relevant.find(
    (d) => d.kind === "requires" && d.featureId === candidateFeatureId,
  );
  if (reqDiag) {
    const autoFix = after.autoFixes.find(
      (f) => f.targetFeatureId === candidateFeatureId,
    );
    return {
      allowed: false,
      autoFix,
      diagnostics: relevant,
      featureId: candidateFeatureId,
      kind: "requires",
      reason: reqDiag.message,
    };
  }
  const sitDiag = relevant.find((d) => d.kind === "situational");
  if (sitDiag) {
    return {
      allowed: true,
      diagnostics: relevant,
      featureId: candidateFeatureId,
      kind: "situational",
      reason: sitDiag.message,
    };
  }
  const synDiag = relevant.find((d) => d.kind === "synergy");
  if (synDiag) {
    return {
      allowed: true,
      diagnostics: relevant,
      featureId: candidateFeatureId,
      kind: "synergy",
      reason: synDiag.message,
    };
  }

  return {
    allowed: true,
    diagnostics: relevant,
    featureId: candidateFeatureId,
    kind: "compatible",
    reason: "Compatible with current recipe and gear.",
  };
}

/**
 * Revalidates a potentially stale `SandboxDraft` after loadout/gear changes.
 * Flags every incompatible, capped, duplicate, or prerequisite-missing selection
 * while preserving the user's draft intact so nothing is silently discarded.
 *
 * @param draft - Current editor draft (never mutated)
 * @param gear - Current gameplay loadout context
 * @param recipeBuilder - Function converting `draft` into a `PowerRecipe`
 * @param registry - Optional feature registry
 * @returns Revalidation report listing all stale issues
 */
export function revalidateDraftAgainstLoadout(
  draft: SandboxDraft,
  gear: ValidationGearContext,
  recipeBuilder: (d: SandboxDraft, idOverride?: string) => PowerRecipe,
  registry: PowerNodeRegistry = createDefaultPowerRegistry(),
): DraftRevalidationResult {
  const recipe = recipeBuilder(draft, "draft-revalidation");
  const report = validateEffectivePowerRecipe(recipe, gear, {
    entryPath: "ui",
    registry,
  });
  const issues: StaleDraftIssue[] = [];

  // Surface recipe-level blocking diagnostics
  for (const diag of report.blockingDiagnostics) {
    let category: StaleDraftIssue["category"] = "ranged";
    if (diag.featureId.startsWith("melee-behavior:")) {
      category = "melee-behavior";
    } else if (diag.featureId.startsWith("melee-preset:")) {
      category = "melee";
    } else if (
      diag.featureId.startsWith("status:") &&
      draft.abilityFamily === "ranged"
    ) {
      category = "ranged-status";
    }
    issues.push({
      autoFixFeatureId: diag.autoFixFeatureId,
      category,
      featureId: diag.featureId,
      key: diag.featureId.includes(":")
        ? diag.featureId.slice(diag.featureId.indexOf(":") + 1)
        : diag.featureId,
      kind: diag.kind,
      message: diag.message,
      removable: true,
    });
  }

  // Check gear stat caps on active ranged/melee selections (ability or item)
  const rangedKeys =
    draft.root === "item" ? draft.itemRangedKeys : draft.rangedKeys;
  if (draft.root === "item" || draft.abilityFamily === "ranged") {
    for (const key of rangedKeys) {
      const capped = getCappedRangedStatByGear(
        gear.rangedModifiers,
        RANGED_MODIFIER_PRESETS[key],
      );
      if (capped) {
        issues.push({
          category: draft.root === "item" ? "item-ranged" : "ranged",
          featureId: `ranged-preset:${key}`,
          key,
          kind: "incompatible",
          message: `Gear has capped ${capped}; remove ${key} or swap gear.`,
          removable: true,
        });
      }
    }
  }

  const meleeKeys =
    draft.root === "item" ? draft.itemMeleeKeys : draft.meleeKeys;
  if (draft.root === "item" || draft.abilityFamily === "melee") {
    for (const key of meleeKeys) {
      const capped = getCappedMeleeStatByGear(
        gear.meleeModifiers,
        MELEE_MODIFIER_PRESETS[key],
      );
      if (capped) {
        issues.push({
          category: draft.root === "item" ? "item-melee" : "melee",
          featureId: `melee-preset:${key}`,
          key,
          kind: "incompatible",
          message: `Gear has capped ${capped}; remove ${key} or swap gear.`,
          removable: true,
        });
      }
    }
  }

  // Check unique non-stacking item selections against equipped gear
  if (draft.root === "item") {
    for (const id of draft.itemPassiveIds) {
      const match = gear.passives.find((p) => p.id === id);
      if (match) {
        issues.push({
          category: "item-passive",
          featureId: `passive:${id}`,
          key: id,
          kind: "incompatible",
          message: `${match.name} is already active on equipped gear.`,
          removable: true,
        });
      }
    }
    for (const id of draft.itemTriggerIds) {
      const match = gear.passiveTriggers.find((t) => t.id === id);
      if (match) {
        issues.push({
          category: "item-trigger",
          featureId: `legacy-trigger:${id}`,
          key: id,
          kind: "incompatible",
          message: `${match.name} is already active on equipped gear.`,
          removable: true,
        });
      }
    }
    for (const id of draft.itemCooldownLoopIds) {
      const match = gear.cooldownRefundRules.find((r) => r.id === id);
      if (match) {
        issues.push({
          category: "item-cooldown-loop",
          featureId: `cooldown-loop:${id}`,
          key: id,
          kind: "incompatible",
          message: `${match.name} is already active on equipped gear.`,
          removable: true,
        });
      }
    }
  }

  // Check aura extra status against active global aura modifiers
  if (draft.root === "aura" && draft.auraExtraStatus) {
    const duplicate = gear.auraModifiers.some(
      (m) => m.kind === "status" && m.effect.kind === draft.auraExtraStatus,
    );
    if (duplicate) {
      issues.push({
        category: "aura-status",
        featureId: `status:${draft.auraExtraStatus}`,
        key: draft.auraExtraStatus,
        kind: "incompatible",
        message: `Auras already apply ${draft.auraExtraStatus}.`,
        removable: true,
      });
    }
  }

  return {
    canApply: issues.length === 0,
    isStale: issues.length > 0,
    issues,
    report,
  };
}
