import {
  POWER_MAX_NODE_DEPTH,
  type PowerEffectNode,
  type PowerRecipe,
} from "@resync-game-framework/api";
import type { ConditionalTriggerRule } from "../../conditionalTriggers";
import type { PowerNodeRegistry } from "../registry";
import { validateRegisteredNodeOrFail } from "../registry";
import { validateTriggerRulesAndTemplates } from "../triggers/validation";
import type { CompatibilityDiagnostic } from "../types";
import {
  createEmptyGearContext,
  type ValidationGearContext,
  validateEffectivePowerRecipe,
} from "../validation";

/**
 * Recursively collects all nodes in a recipe tree up to a safe traversal bound.
 * Detects cycles when callers pass mutated graphs containing repeated node refs.
 *
 * @param nodes - Root effect nodes
 * @returns Flattened ordered node list with nesting depth and cycle/depth errors
 */
export function collectRecipeNodesRecursive(
  nodes: readonly PowerEffectNode[],
): {
  cycleNodeIds: string[];
  depthViolations: Array<{ depth: number; node: PowerEffectNode }>;
  duplicateNodeIds: string[];
  entries: Array<{ depth: number; node: PowerEffectNode }>;
} {
  const entries: Array<{ depth: number; node: PowerEffectNode }> = [];
  const depthViolations: Array<{ depth: number; node: PowerEffectNode }> = [];
  const duplicateNodeIds: string[] = [];
  const cycleNodeIds: string[] = [];
  const seenIds = new Set<string>();
  const visitingRefs = new WeakSet<PowerEffectNode>();

  const visit = (node: PowerEffectNode, depth: number): void => {
    if (visitingRefs.has(node)) {
      cycleNodeIds.push(node.nodeId);
      return;
    }
    if (seenIds.has(node.nodeId)) {
      duplicateNodeIds.push(node.nodeId);
    } else {
      seenIds.add(node.nodeId);
    }
    entries.push({ depth, node });
    if (depth > POWER_MAX_NODE_DEPTH) {
      depthViolations.push({ depth, node });
      return;
    }
    if (!node.children || node.children.length === 0) return;

    visitingRefs.add(node);
    for (const child of node.children) {
      visit(child, depth + 1);
    }
    visitingRefs.delete(node);
  };

  for (const root of nodes) {
    visit(root, 0);
  }

  return { cycleNodeIds, depthViolations, duplicateNodeIds, entries };
}

/**
 * Validates a `PowerRecipe` recursively across `node.children`, enforcing:
 * - `POWER_MAX_NODE_DEPTH` (max depth 3)
 * - No object-graph cycles or duplicate `nodeId`s
 * - Every nested node exists in the registry and has a real handler
 * - Cost sanity (finite non-negative mana/cooldown, integer maxCharges >= 1)
 * - Trigger rule cycle/predicate validation when trigger rules are supplied
 * - Full `validateEffectivePowerRecipe` compatibility & gear prerequisite checks
 *
 * @param recipe - Candidate recipe
 * @param registry - Active `PowerNodeRegistry`
 * @param gear - Optional equipped gear context
 * @param triggerRules - Optional compiled trigger rules to validate for cycles
 * @returns Ordered `CompatibilityDiagnostic` list
 */
export function validateRecipeDeep(
  recipe: PowerRecipe,
  registry: PowerNodeRegistry,
  gear: ValidationGearContext = createEmptyGearContext(),
  triggerRules: readonly ConditionalTriggerRule[] = [],
): CompatibilityDiagnostic[] {
  const diagnostics: CompatibilityDiagnostic[] = [];

  // 1. Cost sanity checks (reject NaN, Infinity, negative costs)
  if (
    !Number.isFinite(recipe.costs.manaCost) ||
    recipe.costs.manaCost < 0 ||
    !Number.isFinite(recipe.costs.cooldownSeconds) ||
    recipe.costs.cooldownSeconds < 0 ||
    !Number.isFinite(recipe.costs.maxCharges) ||
    recipe.costs.maxCharges < 1
  ) {
    diagnostics.push({
      featureId: recipe.id,
      kind: "incompatible",
      message:
        "Recipe costs must be finite (manaCost >= 0, cooldownSeconds >= 0, maxCharges >= 1).",
    });
  }

  // 2. Recursive node traversal (children, depth cap, duplicates, cycles)
  const walked = collectRecipeNodesRecursive(recipe.nodes);
  for (const cycleId of walked.cycleNodeIds) {
    diagnostics.push({
      featureId: cycleId,
      kind: "incompatible",
      message: `Cyclic child node reference detected at '${cycleId}'.`,
      nodeId: cycleId,
    });
  }
  for (const dupId of walked.duplicateNodeIds) {
    diagnostics.push({
      featureId: dupId,
      kind: "incompatible",
      message: `Duplicate nodeId '${dupId}' found in recipe tree.`,
      nodeId: dupId,
    });
  }
  for (const violation of walked.depthViolations) {
    diagnostics.push({
      featureId: violation.node.featureId,
      kind: "incompatible",
      message: `Node '${violation.node.nodeId}' exceeds maximum nesting depth (${POWER_MAX_NODE_DEPTH}).`,
      nodeId: violation.node.nodeId,
    });
  }

  // 3. Validate all nested nodes exist in registry & have executable handlers
  const allPresentIds = new Set<string>();
  for (const entry of walked.entries) {
    allPresentIds.add(entry.node.featureId);
    if (entry.depth > 0) {
      const check = validateRegisteredNodeOrFail(registry, entry.node);
      if (!check.ok) {
        diagnostics.push({
          featureId: entry.node.featureId,
          kind: "incompatible",
          message: check.message,
          nodeId: entry.node.nodeId,
        });
      }
    }
  }

  // 4. Run full centralized compatibility/prerequisite/gear engine
  const report = validateEffectivePowerRecipe(recipe, gear, {
    checkAutoFixSafety: true,
    entryPath: "compile",
    registry,
  });
  diagnostics.push(...report.diagnostics);

  // 5. Validate compiled conditional trigger rules for cycles & bad predicates
  if (triggerRules.length > 0) {
    const trigValidation = validateTriggerRulesAndTemplates(triggerRules);
    for (const err of trigValidation.errors) {
      diagnostics.push({
        featureId: err.ruleId ?? err.templateId ?? "trigger",
        kind: "incompatible",
        message: err.message,
      });
    }
  }

  // 6. Ordered reaction synergies (ensure Conduct/Freeze/Launch hints stay visible)
  const statusSeq = walked.entries
    .filter((e) => e.node.featureId.startsWith("status:"))
    .map((e) => e.node.featureId.slice("status:".length));
  const hasDiag = (featureId: string, kind: CompatibilityDiagnostic["kind"]) =>
    diagnostics.some((d) => d.featureId === featureId && d.kind === kind);

  if (
    statusSeq.includes("wet") &&
    statusSeq.includes("shock") &&
    !hasDiag("reaction:conduct", "synergy")
  ) {
    diagnostics.push({
      featureId: "reaction:conduct",
      kind: "synergy",
      message:
        "Synergy (Conduct): Applying Wet + Shock chains lightning to nearby Wet enemies.",
      relatedFeatureId: "status:shock",
    });
  }
  if (
    statusSeq.includes("wet") &&
    statusSeq.includes("chill") &&
    !hasDiag("reaction:freeze", "synergy")
  ) {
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
    allPresentIds.has("melee-behavior:ground-bounce") &&
    !hasDiag("melee-behavior:ground-bounce", "synergy")
  ) {
    diagnostics.push({
      featureId: "melee-behavior:ground-bounce",
      kind: "synergy",
      message:
        "Synergy: Launch lifts foes airborne so Ground Bounce triggers a landing shockwave once per launch.",
      relatedFeatureId: "melee-behavior:launch",
    });
  }

  return diagnostics;
}
