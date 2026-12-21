import type { PowerEffectNode, PowerRecipe } from "@resync-game-framework/api";
import type {
  PowerRecipeComparison,
  PowerRecipeDiff,
  RecipeFieldDiff,
  RecipeNodeDiff,
  RecipeNodePropertyChange,
  SideBySideComparisonRow,
} from "./types";

interface FlattenedNode {
  depth: number;
  index: number;
  node: PowerEffectNode;
  parentNodeId: string | null;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(",")}}`;
}

function formatValue(value: unknown): string {
  if (value === undefined) return "—";
  if (value === null) return "null";
  if (typeof value === "number") {
    return Number.isInteger(value) ? String(value) : value.toFixed(2);
  }
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.length === 0 ? "[]" : value.join(", ");
  return stableStringify(value);
}

function formatDelta(delta: number | undefined): string | undefined {
  if (delta === undefined || !Number.isFinite(delta) || delta === 0) {
    return undefined;
  }
  const rounded = Number.isInteger(delta) ? String(delta) : delta.toFixed(2);
  return delta > 0 ? `+${rounded}` : rounded;
}

function pushFieldDiff(
  diffs: RecipeFieldDiff[],
  section: RecipeFieldDiff["section"],
  field: string,
  left: unknown,
  right: unknown,
): void {
  if (stableStringify(left) === stableStringify(right)) return;
  const numericDelta =
    typeof left === "number" &&
    typeof right === "number" &&
    Number.isFinite(left) &&
    Number.isFinite(right)
      ? Number((right - left).toFixed(6))
      : undefined;
  diffs.push({
    field,
    left,
    numericDelta,
    right,
    section,
  });
}

function flattenEffectNodes(
  nodes: readonly PowerEffectNode[],
  depth = 0,
  parentNodeId: string | null = null,
  out: FlattenedNode[] = [],
): FlattenedNode[] {
  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    if (!node) continue;
    out.push({ depth, index: i, node, parentNodeId });
    if (node.children && node.children.length > 0) {
      flattenEffectNodes(node.children, depth + 1, node.nodeId, out);
    }
  }
  return out;
}

function diffSingleNode(
  left: PowerEffectNode,
  right: PowerEffectNode,
): RecipeNodePropertyChange[] {
  const changes: RecipeNodePropertyChange[] = [];
  const check = (field: string, l: unknown, r: unknown) => {
    if (stableStringify(l) === stableStringify(r)) return;
    const numericDelta =
      typeof l === "number" &&
      typeof r === "number" &&
      Number.isFinite(l) &&
      Number.isFinite(r)
        ? Number((r - l).toFixed(6))
        : undefined;
    changes.push({ field, left: l, numericDelta, right: r });
  };

  check("featureId", left.featureId, right.featureId);
  check("category", left.category, right.category);
  check("timing", left.timing, right.timing);
  check("duration", left.duration, right.duration);
  check("originMode", left.originMode, right.originMode);
  check("targetMode", left.targetMode, right.targetMode);
  check("stackingMode", left.stackingMode, right.stackingMode);
  check("chance", left.chance, right.chance);
  check(
    "internalCooldownSeconds",
    left.internalCooldownSeconds,
    right.internalCooldownSeconds,
  );
  check("canChain", left.canChain, right.canChain);
  check("predicate", left.predicate, right.predicate);

  const paramKeys = new Set([
    ...Object.keys(left.params ?? {}),
    ...Object.keys(right.params ?? {}),
  ]);
  for (const key of Array.from(paramKeys).sort()) {
    check(`params.${key}`, left.params?.[key], right.params?.[key]);
  }

  return changes;
}

/**
 * Computes a deterministic structural diff between two `PowerRecipe`s.
 * Matches effect nodes across trees by `nodeId` and records numeric deltas,
 * reordering, additions, removals, and parameter modifications.
 *
 * @param left - Baseline recipe
 * @param right - Candidate recipe to compare against baseline
 * @returns Structured `PowerRecipeDiff`
 */
export function diffPowerRecipes(
  left: PowerRecipe,
  right: PowerRecipe,
): PowerRecipeDiff {
  const fieldDiffs: RecipeFieldDiff[] = [];

  pushFieldDiff(fieldDiffs, "meta", "name", left.name, right.name);
  pushFieldDiff(
    fieldDiffs,
    "meta",
    "description",
    left.description,
    right.description,
  );
  pushFieldDiff(fieldDiffs, "meta", "source", left.source, right.source);
  pushFieldDiff(fieldDiffs, "meta", "delivery", left.delivery, right.delivery);
  pushFieldDiff(fieldDiffs, "meta", "tags", left.tags, right.tags);
  pushFieldDiff(
    fieldDiffs,
    "meta",
    "conditions",
    left.conditions,
    right.conditions,
  );

  pushFieldDiff(
    fieldDiffs,
    "activation",
    "activation.mode",
    left.activation.mode,
    right.activation.mode,
  );
  pushFieldDiff(
    fieldDiffs,
    "activation",
    "activation.slotHint",
    left.activation.slotHint,
    right.activation.slotHint,
  );
  pushFieldDiff(
    fieldDiffs,
    "activation",
    "activation.chargeMaxSeconds",
    left.activation.chargeMaxSeconds,
    right.activation.chargeMaxSeconds,
  );
  pushFieldDiff(
    fieldDiffs,
    "activation",
    "activation.channelTickSeconds",
    left.activation.channelTickSeconds,
    right.activation.channelTickSeconds,
  );

  pushFieldDiff(
    fieldDiffs,
    "targeting",
    "targeting.mode",
    left.targeting.mode,
    right.targeting.mode,
  );
  pushFieldDiff(
    fieldDiffs,
    "targeting",
    "targeting.maxRange",
    left.targeting.maxRange,
    right.targeting.maxRange,
  );

  pushFieldDiff(
    fieldDiffs,
    "geometry",
    "geometry.pattern",
    left.geometry.pattern,
    right.geometry.pattern,
  );
  pushFieldDiff(
    fieldDiffs,
    "geometry",
    "geometry.count",
    left.geometry.count,
    right.geometry.count,
  );
  pushFieldDiff(
    fieldDiffs,
    "geometry",
    "geometry.radius",
    left.geometry.radius,
    right.geometry.radius,
  );
  pushFieldDiff(
    fieldDiffs,
    "geometry",
    "geometry.range",
    left.geometry.range,
    right.geometry.range,
  );
  pushFieldDiff(
    fieldDiffs,
    "geometry",
    "geometry.spreadRad",
    left.geometry.spreadRad,
    right.geometry.spreadRad,
  );
  pushFieldDiff(
    fieldDiffs,
    "geometry",
    "geometry.width",
    left.geometry.width,
    right.geometry.width,
  );

  pushFieldDiff(
    fieldDiffs,
    "costs",
    "costs.manaCost",
    left.costs.manaCost,
    right.costs.manaCost,
  );
  pushFieldDiff(
    fieldDiffs,
    "costs",
    "costs.cooldownSeconds",
    left.costs.cooldownSeconds,
    right.costs.cooldownSeconds,
  );
  pushFieldDiff(
    fieldDiffs,
    "costs",
    "costs.maxCharges",
    left.costs.maxCharges,
    right.costs.maxCharges,
  );
  pushFieldDiff(
    fieldDiffs,
    "costs",
    "costs.heatCost",
    left.costs.heatCost,
    right.costs.heatCost,
  );
  pushFieldDiff(
    fieldDiffs,
    "costs",
    "costs.bloodMagicHpRatio",
    left.costs.bloodMagicHpRatio,
    right.costs.bloodMagicHpRatio,
  );
  pushFieldDiff(
    fieldDiffs,
    "costs",
    "costs.consumeShieldRatio",
    left.costs.consumeShieldRatio,
    right.costs.consumeShieldRatio,
  );

  pushFieldDiff(
    fieldDiffs,
    "presentation",
    "presentation.accentColor",
    left.presentation.accentColor,
    right.presentation.accentColor,
  );
  pushFieldDiff(
    fieldDiffs,
    "presentation",
    "presentation.iconKey",
    left.presentation.iconKey,
    right.presentation.iconKey,
  );
  pushFieldDiff(
    fieldDiffs,
    "presentation",
    "presentation.stageCues",
    left.presentation.stageCues,
    right.presentation.stageCues,
  );

  const leftFlat = flattenEffectNodes(left.nodes);
  const rightFlat = flattenEffectNodes(right.nodes);
  const leftById = new Map(leftFlat.map((entry) => [entry.node.nodeId, entry]));
  const rightById = new Map(
    rightFlat.map((entry) => [entry.node.nodeId, entry]),
  );

  const nodeDiffs: RecipeNodeDiff[] = [];
  const nodeSummary = {
    added: 0,
    modified: 0,
    removed: 0,
    reordered: 0,
    unchanged: 0,
  };

  for (const lEntry of leftFlat) {
    const rEntry = rightById.get(lEntry.node.nodeId);
    if (!rEntry) {
      nodeSummary.removed += 1;
      nodeDiffs.push({
        changes: [],
        depth: lEntry.depth,
        featureId: lEntry.node.featureId,
        kind: "removed",
        leftIndex: lEntry.index,
        nodeId: lEntry.node.nodeId,
        parentNodeId: lEntry.parentNodeId,
        rightIndex: null,
      });
      continue;
    }

    const changes = diffSingleNode(lEntry.node, rEntry.node);
    const moved =
      lEntry.index !== rEntry.index ||
      lEntry.parentNodeId !== rEntry.parentNodeId;
    if (changes.length > 0) {
      nodeSummary.modified += 1;
      nodeDiffs.push({
        changes,
        depth: rEntry.depth,
        featureId: rEntry.node.featureId,
        kind: "modified",
        leftIndex: lEntry.index,
        nodeId: rEntry.node.nodeId,
        parentNodeId: rEntry.parentNodeId,
        rightIndex: rEntry.index,
      });
    } else if (moved) {
      nodeSummary.reordered += 1;
      nodeDiffs.push({
        changes: [
          {
            field: "order",
            left: `${lEntry.parentNodeId ?? "root"}#${lEntry.index}`,
            right: `${rEntry.parentNodeId ?? "root"}#${rEntry.index}`,
          },
        ],
        depth: rEntry.depth,
        featureId: rEntry.node.featureId,
        kind: "reordered",
        leftIndex: lEntry.index,
        nodeId: rEntry.node.nodeId,
        parentNodeId: rEntry.parentNodeId,
        rightIndex: rEntry.index,
      });
    } else {
      nodeSummary.unchanged += 1;
      nodeDiffs.push({
        changes: [],
        depth: rEntry.depth,
        featureId: rEntry.node.featureId,
        kind: "unchanged",
        leftIndex: lEntry.index,
        nodeId: rEntry.node.nodeId,
        parentNodeId: rEntry.parentNodeId,
        rightIndex: rEntry.index,
      });
    }
  }

  for (const rEntry of rightFlat) {
    if (leftById.has(rEntry.node.nodeId)) continue;
    nodeSummary.added += 1;
    nodeDiffs.push({
      changes: [],
      depth: rEntry.depth,
      featureId: rEntry.node.featureId,
      kind: "added",
      leftIndex: null,
      nodeId: rEntry.node.nodeId,
      parentNodeId: rEntry.parentNodeId,
      rightIndex: rEntry.index,
    });
  }

  const hasNodeChanges =
    nodeSummary.added > 0 ||
    nodeSummary.removed > 0 ||
    nodeSummary.modified > 0 ||
    nodeSummary.reordered > 0;

  return {
    changedFieldCount: fieldDiffs.length,
    fieldDiffs,
    hasDifferences: fieldDiffs.length > 0 || hasNodeChanges,
    leftId: left.id,
    leftName: left.name,
    nodeDiffs,
    nodeSummary,
    rightId: right.id,
    rightName: right.name,
  };
}

/**
 * Builds a side-by-side comparison table and human-readable summary between
 * two recipes for D4 library UI rendering.
 *
 * @param left - Baseline recipe
 * @param right - Candidate recipe
 * @returns Structured `PowerRecipeComparison`
 */
export function compareRecipesSideBySide(
  left: PowerRecipe,
  right: PowerRecipe,
): PowerRecipeComparison {
  const diff = diffPowerRecipes(left, right);
  const rows: SideBySideComparisonRow[] = [];

  const addRow = (
    group: string,
    label: string,
    l: unknown,
    r: unknown,
    isNumeric = false,
  ) => {
    const changed = stableStringify(l) !== stableStringify(r);
    const deltaLabel =
      isNumeric && typeof l === "number" && typeof r === "number"
        ? formatDelta(r - l)
        : undefined;
    rows.push({
      changed,
      deltaLabel,
      group,
      label,
      leftValue: formatValue(l),
      rightValue: formatValue(r),
    });
  };

  addRow("Overview", "Name", left.name, right.name);
  addRow("Overview", "Source", left.source, right.source);
  addRow("Overview", "Delivery", left.delivery, right.delivery);
  addRow("Overview", "Tags", left.tags, right.tags);

  addRow("Costs", "Mana Cost", left.costs.manaCost, right.costs.manaCost, true);
  addRow(
    "Costs",
    "Cooldown (s)",
    left.costs.cooldownSeconds,
    right.costs.cooldownSeconds,
    true,
  );
  addRow(
    "Costs",
    "Max Charges",
    left.costs.maxCharges,
    right.costs.maxCharges,
    true,
  );

  addRow("Geometry", "Pattern", left.geometry.pattern, right.geometry.pattern);
  addRow("Geometry", "Count", left.geometry.count, right.geometry.count, true);
  addRow(
    "Geometry",
    "Radius",
    left.geometry.radius,
    right.geometry.radius,
    true,
  );
  addRow("Geometry", "Range", left.geometry.range, right.geometry.range, true);

  addRow("Targeting", "Mode", left.targeting.mode, right.targeting.mode);
  addRow(
    "Targeting",
    "Max Range",
    left.targeting.maxRange,
    right.targeting.maxRange,
    true,
  );

  addRow("Activation", "Mode", left.activation.mode, right.activation.mode);
  addRow(
    "Activation",
    "Slot Hint",
    left.activation.slotHint,
    right.activation.slotHint,
  );

  for (const nd of diff.nodeDiffs) {
    if (nd.kind === "unchanged") continue;
    if (nd.kind === "added") {
      rows.push({
        changed: true,
        deltaLabel: "added",
        group: "Effect Nodes",
        label: nd.nodeId,
        leftValue: "—",
        rightValue: nd.featureId,
      });
    } else if (nd.kind === "removed") {
      rows.push({
        changed: true,
        deltaLabel: "removed",
        group: "Effect Nodes",
        label: nd.nodeId,
        leftValue: nd.featureId,
        rightValue: "—",
      });
    } else if (nd.kind === "reordered") {
      rows.push({
        changed: true,
        deltaLabel: "reordered",
        group: "Effect Nodes",
        label: nd.nodeId,
        leftValue: `${nd.featureId} (#${nd.leftIndex ?? "?"})`,
        rightValue: `${nd.featureId} (#${nd.rightIndex ?? "?"})`,
      });
    } else {
      const changeSummary = nd.changes
        .map((c) => {
          const delta = formatDelta(c.numericDelta);
          return delta ? `${c.field} (${delta})` : c.field;
        })
        .join(", ");
      rows.push({
        changed: true,
        deltaLabel: changeSummary || "modified",
        group: "Effect Nodes",
        label: nd.nodeId,
        leftValue: nd.changes
          .map((c) => `${c.field}: ${formatValue(c.left)}`)
          .join("; "),
        rightValue: nd.changes
          .map((c) => `${c.field}: ${formatValue(c.right)}`)
          .join("; "),
      });
    }
  }

  let summary = "Recipes are identical.";
  if (diff.hasDifferences) {
    const parts: string[] = [];
    if (diff.changedFieldCount > 0) {
      parts.push(`${diff.changedFieldCount} field(s) changed`);
    }
    if (diff.nodeSummary.added > 0) {
      parts.push(`${diff.nodeSummary.added} node(s) added`);
    }
    if (diff.nodeSummary.removed > 0) {
      parts.push(`${diff.nodeSummary.removed} node(s) removed`);
    }
    if (diff.nodeSummary.modified > 0) {
      parts.push(`${diff.nodeSummary.modified} node(s) modified`);
    }
    if (diff.nodeSummary.reordered > 0) {
      parts.push(`${diff.nodeSummary.reordered} node(s) reordered`);
    }
    summary = parts.join(", ");
  }

  return { diff, rows, summary };
}
