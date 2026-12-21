import {
  POWER_MAX_NODE_DEPTH,
  type PowerDeliveryKind,
  type PowerEffectNode,
  type PowerEffectTiming,
  type PowerParamScalar,
  type PowerRecipe,
  type PowerSourceKind,
} from "@resync-game-framework/api";
import type { PowerNodeRegistry } from "../../logic/powerLab/registry";
import type {
  CompatibilityDiagnostic,
  PowerNodeDescriptor,
  PowerParameterSpec,
} from "../../logic/powerLab/types";
import { buildRegistrySearchEntries } from "../../logic/powerLab/validation";

/** Top-level navigation groups required by D1 (`Create`, `Modify`, `Test`). */
export type EditorNavGroupId = "create" | "modify" | "test";

/** Specific destination items inside the grouped navigation rail. */
export type EditorNavItemId =
  | "area"
  | "arena"
  | "aura"
  | "beam"
  | "construct"
  | "defense"
  | "item"
  | "loadout"
  | "melee"
  | "movement"
  | "passive"
  | "ranged"
  | "reactions"
  | "resource"
  | "status"
  | "summon"
  | "trigger";

/** Metadata for one navigation item in the Power Editor rail. */
export interface EditorNavItem {
  delivery?: PowerDeliveryKind;
  description: string;
  group: EditorNavGroupId;
  id: EditorNavItemId;
  keywords: string;
  label: string;
  source?: PowerSourceKind;
}

/** Metadata for one top-level navigation group. */
export interface EditorNavGroup {
  id: EditorNavGroupId;
  items: readonly EditorNavItem[];
  label: string;
}

/** Canonical grouped navigation tree for the D1 Power Editor. */
export const EDITOR_NAV_GROUPS: readonly EditorNavGroup[] = [
  {
    id: "create",
    items: [
      {
        delivery: "melee",
        description: "Close-range strikes, weapons, launches, and slams.",
        group: "create",
        id: "melee",
        keywords: "melee sword hammer arc slash cleave close launch bounce",
        label: "Melee",
        source: "ability",
      },
      {
        delivery: "projectile",
        description: "Bolts, cones, homing, pierce, orbit, and payloads.",
        group: "create",
        id: "ranged",
        keywords: "ranged projectile bolt cone homing pierce orbit mine sticky",
        label: "Ranged",
        source: "ability",
      },
      {
        delivery: "beam",
        description: "Continuous lines, lasers, and sweeping ray deliveries.",
        group: "create",
        id: "beam",
        keywords: "beam ray laser line channel sweep",
        label: "Beam",
        source: "ability",
      },
      {
        delivery: "area",
        description: "Zones, novas, hazards, and ground field combos.",
        group: "create",
        id: "area",
        keywords: "area zone nova hazard field ground circle",
        label: "Area",
        source: "ability",
      },
      {
        delivery: "movement",
        description: "Blinks, leaps, grapples, rewinds, and dash trails.",
        group: "create",
        id: "movement",
        keywords: "movement dash blink leap grapple rewind phase dodge",
        label: "Movement",
        source: "movement",
      },
      {
        delivery: "defense",
        description: "Barriers, fortify, reflect wards, parry, and heals.",
        group: "create",
        id: "defense",
        keywords: "defense shield barrier ward parry fortify heal",
        label: "Defense",
        source: "ability",
      },
      {
        delivery: "companion",
        description: "Summoned allies, packs, mimicry, and companion bonds.",
        group: "create",
        id: "summon",
        keywords: "summon companion pet ally pack minion mimic",
        label: "Summon",
        source: "companion",
      },
      {
        delivery: "construct",
        description: "Turrets, totems, traps, walls, and spatial entities.",
        group: "create",
        id: "construct",
        keywords: "construct turret totem trap wall mine spatial entity",
        label: "Construct",
        source: "ability",
      },
    ],
    label: "Create",
  },
  {
    id: "modify",
    items: [
      {
        description: "Relics and equipment modifiers attached to gear.",
        group: "modify",
        id: "item",
        keywords: "item relic gear equipment drop grant",
        label: "Item",
        source: "item",
      },
      {
        description: "Always-on combat passives and scaling bonuses.",
        group: "modify",
        id: "passive",
        keywords: "passive crit execute lifesteal evasion bonus",
        label: "Passive",
        source: "character-passive",
      },
      {
        description:
          "Player-centered auras affecting enemies, allies, or self.",
        group: "modify",
        id: "aura",
        keywords: "aura ring field tick slow buff heal",
        label: "Aura",
        source: "aura",
      },
      {
        description:
          "Elemental and control statuses applied in authored order.",
        group: "modify",
        id: "status",
        keywords: "status wet shock burn chill bleed poison stun freeze",
        label: "Status",
      },
      {
        description: "Conditional when/if/then event triggers and loops.",
        group: "modify",
        id: "trigger",
        keywords: "trigger event conditional when if then cooldown loop",
        label: "Trigger",
      },
      {
        description: "Blood magic, heat, overcharge, combo, and shield costs.",
        group: "modify",
        id: "resource",
        keywords: "resource mana hp blood heat overcharge combo shield",
        label: "Resource",
      },
    ],
    label: "Modify",
  },
  {
    id: "test",
    items: [
      {
        description: "Review active recipe readiness and cast in run.",
        group: "test",
        id: "arena",
        keywords: "test arena preview cast dummy scenario",
        label: "Arena",
      },
      {
        description: "Inspect status reactions and elemental combo synergies.",
        group: "test",
        id: "reactions",
        keywords: "test reactions conduct freeze shatter ignite combo matrix",
        label: "Reactions",
      },
      {
        description: "Inspect slot replacements and live gear compatibility.",
        group: "test",
        id: "loadout",
        keywords: "test loadout slot equip replace gear validation",
        label: "Loadout",
      },
    ],
    label: "Test",
  },
];

/** Flat lookup list of all navigation items. */
export const EDITOR_NAV_ITEMS: readonly EditorNavItem[] =
  EDITOR_NAV_GROUPS.flatMap((group) => group.items);

/** Selectable node lifecycle timings in editor dropdowns. */
export const EFFECT_TIMING_OPTIONS: readonly PowerEffectTiming[] = [
  "on-cast",
  "on-impact",
  "on-hit",
  "on-land",
  "on-bounce",
  "on-return",
  "on-expire",
  "on-detonate",
  "on-field-cross",
  "on-channel-tick",
  "on-dash-start",
  "on-dash-end",
  "on-perfect-dodge",
  "on-kill",
  "on-hurt",
  "on-periodic",
  "on-spawn",
  "passive",
];

/** Selectable origin modes for effect nodes. */
export const ORIGIN_MODE_OPTIONS: readonly NonNullable<
  PowerEffectNode["originMode"]
>[] = ["caster", "companion", "impact-point", "victim"];

/** Selectable target modes for effect nodes. */
export const TARGET_MODE_OPTIONS: readonly NonNullable<
  PowerEffectNode["targetMode"]
>[] = [
  "hit-target",
  "enemies-in-radius",
  "allies-in-radius",
  "nearest-enemy",
  "self",
];

/** Selectable stacking modes for effect nodes. */
export const STACKING_MODE_OPTIONS: readonly NonNullable<
  PowerEffectNode["stackingMode"]
>[] = [
  "refresh-duration",
  "add-stacks",
  "replace",
  "max-magnitude",
  "independent",
];

/** Selectable recipe delivery kinds. */
export const DELIVERY_OPTIONS: readonly PowerDeliveryKind[] = [
  "melee",
  "projectile",
  "beam",
  "area",
  "movement",
  "defense",
  "companion",
  "construct",
  "aura",
];

/** Selectable recipe sources. */
export const SOURCE_OPTIONS: readonly PowerSourceKind[] = [
  "ability",
  "item",
  "aura",
  "character-passive",
  "companion",
  "movement",
];

/** Scopes supported by the editor's explicit reset controls. */
export type EditorResetScope = "all" | "costs" | "delivery" | "nodes";

/** Unified search hit inside the Power Editor navigation rail. */
export interface EditorSearchHit {
  description: string;
  featureId?: string;
  id: string;
  kind: "combination" | "feature" | "nav";
  label: string;
  navItemId: EditorNavItemId;
}

const FALLBACK_NAV_ITEM: EditorNavItem = {
  delivery: "projectile",
  description: "Bolts, cones, homing, pierce, orbit, and payloads.",
  group: "create",
  id: "ranged",
  keywords: "ranged projectile bolt cone homing pierce orbit mine sticky",
  label: "Ranged",
  source: "ability",
};

/**
 * Looks up a navigation item by ID.
 */
export function findNavItemById(id: EditorNavItemId): EditorNavItem {
  return EDITOR_NAV_ITEMS.find((item) => item.id === id) ?? FALLBACK_NAV_ITEM;
}

/**
 * Infers the most relevant default navigation item for a `PowerRecipe`.
 */
export function inferNavItemFromRecipe(recipe: PowerRecipe): EditorNavItemId {
  if (recipe.source === "item") return "item";
  if (recipe.source === "aura") return "aura";
  if (recipe.source === "character-passive") return "passive";
  if (recipe.delivery === "companion") return "summon";
  if (recipe.delivery === "projectile") return "ranged";
  if (recipe.delivery === "melee") return "melee";
  if (recipe.delivery === "beam") return "beam";
  if (recipe.delivery === "area") return "area";
  if (recipe.delivery === "movement") return "movement";
  if (recipe.delivery === "defense") return "defense";
  if (recipe.delivery === "construct") return "construct";
  if (recipe.delivery === "aura") return "aura";
  return "ranged";
}

/**
 * Maps a canonical `PowerNodeRegistry` feature ID to the matching editor
 * navigation destination so deep links land in the right inspector section.
 */
export function mapFeatureIdToNavItem(featureId: string): EditorNavItemId {
  if (featureId.startsWith("melee-")) return "melee";
  if (
    featureId.startsWith("ranged-") ||
    featureId.startsWith("proj-behavior:")
  ) {
    return "ranged";
  }
  if (featureId.startsWith("status:")) return "status";
  if (featureId.startsWith("reaction:")) return "reactions";
  if (
    featureId.startsWith("spatial:") ||
    featureId.startsWith("field-combo:")
  ) {
    return "construct";
  }
  if (featureId.startsWith("movement:")) return "movement";
  if (
    featureId.startsWith("resource:") ||
    featureId.startsWith("cooldown-loop:")
  ) {
    return "resource";
  }
  if (featureId.startsWith("companion-")) return "summon";
  if (
    featureId.startsWith("trigger:") ||
    featureId.startsWith("legacy-trigger:")
  ) {
    return "trigger";
  }
  if (featureId.startsWith("aura:")) return "aura";
  if (featureId.startsWith("passive:")) return "passive";
  return "ranged";
}

/**
 * Builds human-readable breadcrumbs for the current nav item and optional focused node.
 */
export function getNavBreadcrumbs(
  navItemId: EditorNavItemId,
  focusedNodeLabel?: string,
): Array<{ id: string; label: string; targetNavItemId?: EditorNavItemId }> {
  const item = findNavItemById(navItemId);
  const group = EDITOR_NAV_GROUPS.find((g) => g.id === item.group);
  const crumbs: Array<{
    id: string;
    label: string;
    targetNavItemId?: EditorNavItemId;
  }> = [
    {
      id: `group-${item.group}`,
      label: group?.label ?? item.group,
      targetNavItemId: group?.items[0]?.id,
    },
    {
      id: `item-${item.id}`,
      label: item.label,
      targetNavItemId: item.id,
    },
  ];
  if (focusedNodeLabel) {
    crumbs.push({ id: "node-focus", label: focusedNodeLabel });
  }
  return crumbs;
}

/**
 * Returns registered descriptors relevant to the active editor navigation item.
 */
export function getDescriptorsForNavItem(
  registry: PowerNodeRegistry,
  navItemId: EditorNavItemId,
): PowerNodeDescriptor[] {
  const all = Array.from(registry.nodes.values());
  return all.filter((desc) => {
    switch (navItemId) {
      case "melee":
        return (
          desc.id.startsWith("melee-behavior:") ||
          desc.id.startsWith("melee-preset:") ||
          desc.id.startsWith("melee-weapon:")
        );
      case "ranged":
        return (
          desc.id.startsWith("proj-behavior:") ||
          desc.id.startsWith("ranged-preset:") ||
          desc.id.startsWith("ranged-weapon:")
        );
      case "beam":
        return (
          desc.id.includes("beam") ||
          desc.category === "spatial" ||
          desc.id.startsWith("proj-behavior:")
        );
      case "area":
        return (
          desc.id.startsWith("spatial:") ||
          desc.id.startsWith("field-combo:") ||
          desc.id.startsWith("mark:")
        );
      case "movement":
        return desc.id.startsWith("movement:");
      case "defense":
        return (
          desc.category === "defense" ||
          desc.id.includes("shield") ||
          desc.id.includes("barrier") ||
          desc.id.includes("ward")
        );
      case "summon":
        return desc.id.startsWith("companion-");
      case "construct":
        return (
          desc.id.startsWith("spatial:") ||
          desc.id.startsWith("field-combo:") ||
          desc.category === "construct"
        );
      case "item":
        return (
          desc.category === "passive" ||
          desc.category === "cooldown-loop" ||
          desc.applicableSources.includes("item")
        );
      case "passive":
        return desc.id.startsWith("passive:");
      case "aura":
        return desc.id.startsWith("aura:") || desc.id.startsWith("status:");
      case "status":
        return desc.id.startsWith("status:");
      case "trigger":
        return (
          desc.id.startsWith("trigger:") ||
          desc.id.startsWith("legacy-trigger:") ||
          desc.id.startsWith("cooldown-loop:")
        );
      case "resource":
        return desc.id.startsWith("resource:");
      case "reactions":
        return (
          desc.id.startsWith("reaction:") ||
          desc.id.startsWith("status:") ||
          desc.id.startsWith("field-combo:")
        );
      case "arena":
      case "loadout":
        return desc.status === "verified" || desc.status === "playable";
      default:
        return true;
    }
  });
}

/**
 * Searches navigation items, registered features, synonyms, triggers, and
 * curated combinations using C1's `buildRegistrySearchEntries`.
 */
export function searchEditorCatalog(
  registry: PowerNodeRegistry,
  query: string,
  limit = 20,
): EditorSearchHit[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [];
  const tokens = normalized.split(/\s+/).filter(Boolean);
  const hits: Array<{ hit: EditorSearchHit; score: number }> = [];

  for (const item of EDITOR_NAV_ITEMS) {
    const haystack =
      `${item.label} ${item.group} ${item.description} ${item.keywords}`.toLowerCase();
    if (!tokens.every((token) => haystack.includes(token))) continue;
    const score = item.label.toLowerCase().includes(normalized) ? 10 : 5;
    hits.push({
      hit: {
        description: item.description,
        id: `nav:${item.id}`,
        kind: "nav",
        label: `${item.group === "create" ? "Create" : item.group === "modify" ? "Modify" : "Test"} · ${item.label}`,
        navItemId: item.id,
      },
      score,
    });
  }

  for (const entry of buildRegistrySearchEntries(registry)) {
    const haystack =
      `${entry.label} ${entry.description} ${entry.keywords} ${entry.synonyms ?? ""} ${entry.featureId ?? ""}`.toLowerCase();
    if (!tokens.every((token) => haystack.includes(token))) continue;
    const isCombo = entry.label.startsWith("Combo ·");
    let score = isCombo ? 9 : 4;
    if (entry.label.toLowerCase().includes(normalized)) {
      score += 4;
    }
    if (entry.featureId?.toLowerCase().includes(normalized)) {
      score += 3;
    }
    hits.push({
      hit: {
        description: entry.description,
        featureId: entry.featureId,
        id: entry.featureId ?? entry.label,
        kind: isCombo ? "combination" : "feature",
        label: entry.label,
        navItemId: entry.featureId
          ? mapFeatureIdToNavItem(entry.featureId)
          : "ranged",
      },
      score,
    });
  }

  hits.sort(
    (a, b) => b.score - a.score || a.hit.label.localeCompare(b.hit.label),
  );
  return hits.slice(0, limit).map((entry) => entry.hit);
}

/** Counts total nodes in a nested effect tree. */
export function countNodesInTree(nodes: readonly PowerEffectNode[]): number {
  let count = 0;
  for (const node of nodes) {
    count += 1;
    if (node.children) {
      count += countNodesInTree(node.children);
    }
  }
  return count;
}

/**
 * Generates a unique `nodeId` within the recipe tree without relying on random RNG.
 */
function nextUniqueNodeId(
  nodes: readonly PowerEffectNode[],
  baseSlug: string,
): string {
  const existing = new Set<string>();
  const collect = (list: readonly PowerEffectNode[]) => {
    for (const n of list) {
      existing.add(n.nodeId);
      if (n.children) collect(n.children);
    }
  };
  collect(nodes);
  const clean = baseSlug.replace(/[^a-zA-Z0-9_-]/g, "-") || "node";
  let index = 1;
  while (existing.has(`${clean}-${index}`)) {
    index += 1;
  }
  return `${clean}-${index}`;
}

/**
 * Clones a node and all descendants with fresh unique IDs.
 */
function cloneSubtreeWithFreshIds(
  source: PowerEffectNode,
  allExistingNodes: readonly PowerEffectNode[],
): PowerEffectNode {
  const allocated = [...allExistingNodes];
  const clone = (node: PowerEffectNode): PowerEffectNode => {
    const newId = nextUniqueNodeId(allocated, `${node.nodeId}-copy`);
    const clonedChildren = node.children?.map((child) => clone(child));
    const result: PowerEffectNode = {
      ...node,
      children: clonedChildren,
      nodeId: newId,
      params: { ...node.params },
    };
    allocated.push({ ...result, children: undefined });
    return result;
  };
  return clone(source);
}

/**
 * Creates a default `PowerEffectNode` populated from `descriptor.parameters`.
 */
export function createEffectNodeFromDescriptor(
  descriptor: PowerNodeDescriptor,
  existingNodes: readonly PowerEffectNode[],
): PowerEffectNode {
  const params: Record<string, PowerParamScalar> = {};
  for (const spec of descriptor.parameters) {
    params[spec.key] = spec.defaultValue;
  }
  let timing: PowerEffectTiming = "on-cast";
  if (descriptor.category === "status") {
    timing = "on-impact";
  } else if (descriptor.category === "behavior") {
    timing = "on-hit";
  } else if (descriptor.category === "trigger") {
    timing = "on-hit";
  } else if (
    descriptor.category === "passive" ||
    descriptor.category === "aura"
  ) {
    timing = "passive";
  }

  return {
    category: descriptor.category,
    featureId: descriptor.id,
    nodeId: nextUniqueNodeId(existingNodes, descriptor.id),
    originMode:
      descriptor.category === "status" || descriptor.category === "behavior"
        ? "impact-point"
        : "caster",
    params,
    stackingMode:
      descriptor.category === "status" ? "refresh-duration" : undefined,
    targetMode:
      descriptor.category === "status" || descriptor.category === "behavior"
        ? "hit-target"
        : "self",
    timing,
  };
}

/**
 * Adds a new effect node at root level or as a child of `parentNodeId`.
 * Respects `POWER_MAX_NODE_DEPTH` — refuses inserting deeper than the cap.
 */
export function addEffectNode(
  recipe: PowerRecipe,
  descriptor: PowerNodeDescriptor,
  parentNodeId?: string,
): { addedNodeId?: string; reason?: string; recipe: PowerRecipe } {
  const newNode = createEffectNodeFromDescriptor(descriptor, recipe.nodes);
  if (!parentNodeId) {
    return {
      addedNodeId: newNode.nodeId,
      recipe: { ...recipe, nodes: [...recipe.nodes, newNode] },
    };
  }

  let added = false;
  let depthExceeded = false;

  const insert = (
    nodes: readonly PowerEffectNode[],
    depth: number,
  ): PowerEffectNode[] =>
    nodes.map((node) => {
      if (node.nodeId === parentNodeId) {
        if (depth >= POWER_MAX_NODE_DEPTH) {
          depthExceeded = true;
          return node;
        }
        added = true;
        return {
          ...node,
          children: [...(node.children ?? []), newNode],
        };
      }
      if (!node.children || node.children.length === 0) return node;
      return {
        ...node,
        children: insert(node.children, depth + 1),
      };
    });

  const nextNodes = insert(recipe.nodes, 1);
  if (depthExceeded) {
    return {
      reason: `Max nesting depth (${POWER_MAX_NODE_DEPTH}) reached.`,
      recipe,
    };
  }
  if (!added) {
    return {
      reason: `Parent node '${parentNodeId}' was not found.`,
      recipe,
    };
  }
  return {
    addedNodeId: newNode.nodeId,
    recipe: { ...recipe, nodes: nextNodes },
  };
}

/**
 * Immutably updates the node matching `nodeId` anywhere in the tree.
 */
export function updateEffectNode(
  recipe: PowerRecipe,
  nodeId: string,
  updater: (node: PowerEffectNode) => PowerEffectNode,
): PowerRecipe {
  const visit = (nodes: readonly PowerEffectNode[]): PowerEffectNode[] =>
    nodes.map((node) => {
      if (node.nodeId === nodeId) {
        return updater(node);
      }
      if (!node.children || node.children.length === 0) return node;
      return { ...node, children: visit(node.children) };
    });

  return { ...recipe, nodes: visit(recipe.nodes) };
}

/**
 * Duplicates a node immediately after itself among its siblings with fresh IDs.
 */
export function duplicateEffectNode(
  recipe: PowerRecipe,
  nodeId: string,
): PowerRecipe {
  const visit = (nodes: readonly PowerEffectNode[]): PowerEffectNode[] => {
    const out: PowerEffectNode[] = [];
    for (const node of nodes) {
      out.push(
        node.children ? { ...node, children: visit(node.children) } : node,
      );
      if (node.nodeId === nodeId) {
        out.push(cloneSubtreeWithFreshIds(node, recipe.nodes));
      }
    }
    return out;
  };
  return { ...recipe, nodes: visit(recipe.nodes) };
}

/**
 * Moves a node one position up or down among its siblings.
 */
export function reorderEffectNode(
  recipe: PowerRecipe,
  nodeId: string,
  direction: "down" | "up",
): PowerRecipe {
  const reorderList = (
    nodes: readonly PowerEffectNode[],
  ): PowerEffectNode[] => {
    const index = nodes.findIndex((n) => n.nodeId === nodeId);
    if (index !== -1) {
      const targetIndex = direction === "up" ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= nodes.length) {
        return [...nodes];
      }
      const next = [...nodes];
      const [moved] = next.splice(index, 1);
      if (moved) {
        next.splice(targetIndex, 0, moved);
      }
      return next;
    }
    return nodes.map((node) =>
      node.children ? { ...node, children: reorderList(node.children) } : node,
    );
  };
  return { ...recipe, nodes: reorderList(recipe.nodes) };
}

/**
 * Removes the node matching `nodeId` (always allowed even when conflicted).
 */
export function removeEffectNode(
  recipe: PowerRecipe,
  nodeId: string,
): PowerRecipe {
  const visit = (nodes: readonly PowerEffectNode[]): PowerEffectNode[] =>
    nodes
      .filter((node) => node.nodeId !== nodeId)
      .map((node) =>
        node.children ? { ...node, children: visit(node.children) } : node,
      );
  return { ...recipe, nodes: visit(recipe.nodes) };
}

/**
 * Clamps a numeric parameter value to its declared `min`/`max` bounds.
 */
export function clampParameterValue(
  spec: PowerParameterSpec,
  value: PowerParamScalar,
): PowerParamScalar {
  if (spec.kind !== "number" || typeof value !== "number") {
    return value;
  }
  if (!Number.isFinite(value)) {
    return typeof spec.defaultValue === "number" ? spec.defaultValue : 0;
  }
  let next = value;
  if (spec.min !== undefined) next = Math.max(spec.min, next);
  if (spec.max !== undefined) next = Math.min(spec.max, next);
  return next;
}

/**
 * Updates one parameter value on a node.
 */
export function updateNodeParameter(
  recipe: PowerRecipe,
  nodeId: string,
  spec: PowerParameterSpec,
  value: PowerParamScalar,
): PowerRecipe {
  const clamped = clampParameterValue(spec, value);
  return updateEffectNode(recipe, nodeId, (node) => ({
    ...node,
    params: {
      ...node.params,
      [spec.key]: clamped,
    },
  }));
}

/**
 * Resets one parameter on a node back to its descriptor default value.
 */
export function resetNodeParameter(
  recipe: PowerRecipe,
  nodeId: string,
  spec: PowerParameterSpec,
): PowerRecipe {
  return updateEffectNode(recipe, nodeId, (node) => ({
    ...node,
    params: {
      ...node.params,
      [spec.key]: spec.defaultValue,
    },
  }));
}

/**
 * Finds a node by ID anywhere in the nested tree.
 */
export function findEffectNode(
  nodes: readonly PowerEffectNode[],
  nodeId: string,
): PowerEffectNode | undefined {
  for (const node of nodes) {
    if (node.nodeId === nodeId) return node;
    if (node.children) {
      const found = findEffectNode(node.children, nodeId);
      if (found) return found;
    }
  }
  return undefined;
}

/**
 * Constructs an isolated `PowerRecipe` containing only the chosen node and its
 * descendants so preview-subtree runs without losing the surrounding draft.
 */
export function buildSubtreePreviewRecipe(
  recipe: PowerRecipe,
  rootNodeId: string,
): PowerRecipe | null {
  const target = findEffectNode(recipe.nodes, rootNodeId);
  if (!target) return null;
  return {
    ...recipe,
    id: `${recipe.id}::subtree::${target.nodeId}`,
    name: `${recipe.name} · Subtree (${target.featureId})`,
    nodes: [target],
    tags: [...recipe.tags, "subtree-preview"],
  };
}

/**
 * Resets only the requested scope of a `PowerRecipe` without wiping unrelated work.
 */
export function applyScopedReset(
  recipe: PowerRecipe,
  scope: EditorResetScope,
  baseRecipe?: PowerRecipe,
): PowerRecipe {
  const defaults = baseRecipe ?? {
    ...recipe,
    costs: { cooldownSeconds: 1.5, manaCost: 10, maxCharges: 1 },
    delivery: "projectile" as PowerDeliveryKind,
    geometry: { count: 1, pattern: "single" as const, radius: 0.4, range: 7.5 },
    nodes: [],
    targeting: { maxRange: 7.5, mode: "aim-direction" as const },
  };

  if (scope === "all") {
    return {
      ...defaults,
      costs: { ...defaults.costs },
      geometry: { ...defaults.geometry },
      nodes: [...defaults.nodes],
      presentation: { ...defaults.presentation },
      tags: [...defaults.tags],
      targeting: { ...defaults.targeting },
    };
  }
  if (scope === "costs") {
    return { ...recipe, costs: { ...defaults.costs } };
  }
  if (scope === "delivery") {
    return {
      ...recipe,
      delivery: defaults.delivery,
      geometry: { ...defaults.geometry },
      targeting: { ...defaults.targeting },
    };
  }
  return { ...recipe, nodes: [...defaults.nodes] };
}

/**
 * Deduplicates diagnostics from the C1 engine and any coordinator-supplied list.
 */
export function mergeDiagnostics(
  primary: readonly CompatibilityDiagnostic[],
  secondary: readonly CompatibilityDiagnostic[],
): CompatibilityDiagnostic[] {
  const seen = new Set<string>();
  const out: CompatibilityDiagnostic[] = [];
  for (const diag of [...primary, ...secondary]) {
    const key = `${diag.kind}|${diag.featureId}|${diag.relatedFeatureId ?? ""}|${diag.nodeId ?? ""}|${diag.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(diag);
  }
  return out;
}

/**
 * Returns diagnostics directly associated with a specific effect node.
 */
export function getDiagnosticsForNode(
  diagnostics: readonly CompatibilityDiagnostic[],
  node: PowerEffectNode,
): CompatibilityDiagnostic[] {
  return diagnostics.filter(
    (d) =>
      d.kind !== "compatible" &&
      (d.nodeId === node.nodeId ||
        d.featureId === node.featureId ||
        d.relatedFeatureId === node.featureId),
  );
}
