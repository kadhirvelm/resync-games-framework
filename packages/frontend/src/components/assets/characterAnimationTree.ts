import type { CharacterAnimationAsset } from "@resync-game-framework/api";
import { getEvolutionOrbVisualPath } from "../the-wanderers/data/pickupVisualSet";

/** Elemental branch key used for grouping evolution animations. */
export type AnimationBranchElement = "earth" | "fire" | "frost";

/** One Lv. 20 specialization paired with its child Lv. 30 apex forms. */
export interface AnimationBranchRow {
  children: CharacterAnimationAsset[];
  displayName: string;
  tier2: CharacterAnimationAsset;
}

/** One complete elemental evolution branch (Lv. 10 -> 3× Lv. 20 -> 9× Lv. 30). */
export interface AnimationBranchGroup {
  element: AnimationBranchElement;
  label: string;
  rows: AnimationBranchRow[];
  tier1: CharacterAnimationAsset | null;
}

/** Structured evolution tree derived from stored character animation titles. */
export interface CharacterAnimationTree {
  branches: AnimationBranchGroup[];
  root: CharacterAnimationAsset | null;
  standalone: CharacterAnimationAsset[];
}

const BRANCH_ORDER: ReadonlyArray<{
  element: AnimationBranchElement;
  label: string;
}> = [
  { element: "fire", label: "Fire" },
  { element: "frost", label: "Frost" },
  { element: "earth", label: "Earth" },
];

const TIER_RE =
  /^(Fire|Frost|Earth)\s+Lv\.(\d+)\s*·\s*([^(]+?)(?:\s*\(from\s+([^)]+)\))?$/i;

const EVOLUTION_GEM_ID_RE =
  /^wanderers-(ember|frost|verdant|earth)-(hero|[a-z0-9-]+)$/;

/**
 * Resolves the matching evolution orb / gem PNG for a character animation asset
 * using The Wanderers' canonical pickup visual map.
 * @param assetId - Stored character animation folder id (e.g. `"wanderers-frost-monarch"`)
 * @returns Root-relative gem PNG path for evolved forms, or `null` for base/custom uploads
 */
export function getEvolutionGemUrl(assetId: string): string | null {
  const match = EVOLUTION_GEM_ID_RE.exec(assetId.trim().toLowerCase());
  if (!match) return null;
  const rawElement = match[1];
  const suffix = match[2];
  if (!rawElement || !suffix) return null;
  const affinity: "ember" | "frost" | "verdant" =
    rawElement === "earth" ? "verdant" : (rawElement as "ember" | "frost");
  if (suffix === "hero") {
    return getEvolutionOrbVisualPath(affinity);
  }
  return getEvolutionOrbVisualPath(affinity, `${affinity}-${suffix}`);
}

/**
 * Extracts a concise card display name from a full evolution manifest title.
 * @param title - Full manifest title (e.g. `"Fire Lv.30 · Solar Sovereign (from Pyre Caller)"`)
 * @returns Short form name (e.g. `"Solar Sovereign"`)
 */
export function getShortAnimationName(title: string): string {
  const match = TIER_RE.exec(title.trim());
  if (match?.[3]) return match[3].trim();
  return title.replace(/^Base\s*·\s*/i, "").trim();
}

/**
 * Extracts the level badge text (e.g. `"Lv.10"`) from a manifest title when present.
 * @param title - Full manifest title
 * @returns Level label or `null`
 */
export function getAnimationLevelBadge(title: string): string | null {
  const match = /\bLv\.(\d+)\b/i.exec(title);
  return match?.[1] ? `Lv.${match[1]}` : null;
}

/**
 * Organizes flat `CharacterAnimationAsset` records into a visual branching
 * evolution tree (`Base -> Fire/Frost/Earth Lv.10 -> Lv.20 -> Lv.30`).
 * Any asset that does not match the evolution naming pattern is preserved under `standalone`.
 * @param assets - All loaded character animation assets
 * @returns Structured tree plus standalone extras
 */
export function buildCharacterAnimationTree(
  assets: readonly CharacterAnimationAsset[],
): CharacterAnimationTree {
  let root: CharacterAnimationAsset | null = null;
  const standalone: CharacterAnimationAsset[] = [];

  const tier1ByEl = new Map<AnimationBranchElement, CharacterAnimationAsset>();
  const tier2ByEl = new Map<
    AnimationBranchElement,
    Map<string, CharacterAnimationAsset>
  >();
  const tier3ByEl = new Map<
    AnimationBranchElement,
    Array<{ asset: CharacterAnimationAsset; parentName: string }>
  >();

  for (const { element } of BRANCH_ORDER) {
    tier2ByEl.set(element, new Map());
    tier3ByEl.set(element, []);
  }

  for (const asset of assets) {
    const trimmed = asset.title.trim();
    if (
      !root &&
      (asset.id === "wanderers-egg-hero-procreate" ||
        /^Base\s*·/i.test(trimmed))
    ) {
      root = asset;
      continue;
    }

    const match = TIER_RE.exec(trimmed);
    if (!match) {
      standalone.push(asset);
      continue;
    }

    const element = match[1]?.toLowerCase() as AnimationBranchElement;
    const level = Number(match[2]);
    const name = match[3]?.trim() ?? trimmed;
    const parentName = match[4]?.trim() ?? "";

    if (level <= 10) {
      tier1ByEl.set(element, asset);
    } else if (level <= 20) {
      tier2ByEl.get(element)?.set(name.toLowerCase(), asset);
    } else {
      tier3ByEl.get(element)?.push({ asset, parentName });
    }
  }

  const branches: AnimationBranchGroup[] = [];
  for (const { element, label } of BRANCH_ORDER) {
    const tier1 = tier1ByEl.get(element) ?? null;
    const tier2Map = tier2ByEl.get(element) ?? new Map();
    const tier3List = tier3ByEl.get(element) ?? [];

    const rows: AnimationBranchRow[] = [];
    const matchedTier3Ids = new Set<string>();
    for (const [lowerName, tier2Asset] of [...tier2Map.entries()].sort((a, b) =>
      a[0].localeCompare(b[0]),
    )) {
      const children = tier3List
        .filter((entry) => entry.parentName.toLowerCase() === lowerName)
        .sort((a, b) =>
          getShortAnimationName(a.asset.title).localeCompare(
            getShortAnimationName(b.asset.title),
          ),
        )
        .map((entry) => {
          matchedTier3Ids.add(entry.asset.id);
          return entry.asset;
        });

      rows.push({
        children,
        displayName: getShortAnimationName(tier2Asset.title),
        tier2: tier2Asset,
      });
    }

    for (const entry of tier3List) {
      if (!matchedTier3Ids.has(entry.asset.id)) {
        standalone.push(entry.asset);
      }
    }

    if (tier1 || rows.length > 0) {
      branches.push({ element, label, rows, tier1 });
    }
  }

  return { branches, root, standalone };
}

/** Positioned node inside the visual left-to-right evolution graph. */
export interface GraphLayoutNode {
  accent: AnimationBranchElement | "base";
  asset: CharacterAnimationAsset;
  column: 0 | 1 | 2 | 3;
  height: number;
  id: string;
  parentId: string | null;
  width: number;
  x: number;
  y: number;
}

/** Cubic Bézier edge connecting a parent node's right port to a child node's left port. */
export interface GraphLayoutEdge {
  accent: AnimationBranchElement | "base";
  fromId: string;
  id: string;
  pathD: string;
  toId: string;
  x1: number;
  x2: number;
  y1: number;
  y2: number;
}

/** Complete computed pixel geometry for the SVG edges + HTML node cards. */
export interface CharacterGraphLayout {
  columnHeaders: Array<{ label: string; sublabel: string; x: number }>;
  edges: GraphLayoutEdge[];
  height: number;
  nodes: GraphLayoutNode[];
  width: number;
}

const NODE_WIDTH = 224;
const NODE_HEIGHT = 76;
const ROOT_WIDTH = 182;
const ROOT_HEIGHT = 96;
const COL_GAP = 72;
const LEAF_GAP_Y = 10;
const ROW_GROUP_GAP_Y = 18;
const BRANCH_GAP_Y = 36;
const PAD_X = 24;
const PAD_TOP = 54;
const PAD_BOTTOM = 24;

function buildCubicPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): string {
  const dx = Math.max(24, (x2 - x1) * 0.52);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

/**
 * Computes deterministic 2D coordinates for all visible evolution graph nodes
 * and smooth cubic Bézier connector edges (`Lv.1 -> Lv.10 -> Lv.20 -> Lv.30`).
 * @param root - Optional base Lv.1 character asset
 * @param branches - Visible elemental branches to lay out
 * @returns Positioned nodes, edges, column headers, and total canvas dimensions
 */
export function computeCharacterGraphLayout(
  root: CharacterAnimationAsset | null,
  branches: readonly AnimationBranchGroup[],
): CharacterGraphLayout {
  const nodes: GraphLayoutNode[] = [];
  const edges: GraphLayoutEdge[] = [];

  const col0X = PAD_X;
  const col1X = col0X + ROOT_WIDTH + COL_GAP;
  const col2X = col1X + NODE_WIDTH + COL_GAP;
  const col3X = col2X + NODE_WIDTH + COL_GAP;

  let cursorY = PAD_TOP;
  const tier1NodeList: GraphLayoutNode[] = [];

  for (let bIdx = 0; bIdx < branches.length; bIdx += 1) {
    const branch = branches[bIdx];
    if (!branch) continue;
    if (bIdx > 0) cursorY += BRANCH_GAP_Y;

    const branchTopY = cursorY;
    const tier2NodesInBranch: GraphLayoutNode[] = [];

    for (let rIdx = 0; rIdx < branch.rows.length; rIdx += 1) {
      const row = branch.rows[rIdx];
      if (!row) continue;
      if (rIdx > 0) cursorY += ROW_GROUP_GAP_Y;

      const rowTopY = cursorY;
      const leafNodes: GraphLayoutNode[] = [];
      const childCount = row.children.length;

      if (childCount > 0) {
        for (let cIdx = 0; cIdx < childCount; cIdx += 1) {
          const child = row.children[cIdx];
          if (!child) continue;
          const y = cursorY;
          leafNodes.push({
            accent: branch.element,
            asset: child,
            column: 3,
            height: NODE_HEIGHT,
            id: child.id,
            parentId: row.tier2.id,
            width: NODE_WIDTH,
            x: col3X,
            y,
          });
          cursorY += NODE_HEIGHT + (cIdx < childCount - 1 ? LEAF_GAP_Y : 0);
        }
      } else {
        cursorY += NODE_HEIGHT;
      }

      const rowBottomY = cursorY;
      const tier2Y = (rowTopY + rowBottomY - NODE_HEIGHT) * 0.5;
      const tier2Node: GraphLayoutNode = {
        accent: branch.element,
        asset: row.tier2,
        column: 2,
        height: NODE_HEIGHT,
        id: row.tier2.id,
        parentId: branch.tier1?.id ?? root?.id ?? null,
        width: NODE_WIDTH,
        x: col2X,
        y: tier2Y,
      };
      nodes.push(tier2Node, ...leafNodes);
      tier2NodesInBranch.push(tier2Node);

      const t2OutX = tier2Node.x + tier2Node.width;
      const t2OutY = tier2Node.y + tier2Node.height * 0.5;
      for (const leaf of leafNodes) {
        const lInX = leaf.x;
        const lInY = leaf.y + leaf.height * 0.5;
        edges.push({
          accent: branch.element,
          fromId: tier2Node.id,
          id: `${tier2Node.id}->${leaf.id}`,
          pathD: buildCubicPath(t2OutX, t2OutY, lInX, lInY),
          toId: leaf.id,
          x1: t2OutX,
          x2: lInX,
          y1: t2OutY,
          y2: lInY,
        });
      }
    }

    if (branch.rows.length === 0) {
      cursorY += NODE_HEIGHT;
    }

    const branchBottomY = cursorY;
    if (branch.tier1) {
      const tier1Y = (branchTopY + branchBottomY - NODE_HEIGHT) * 0.5;
      const tier1Node: GraphLayoutNode = {
        accent: branch.element,
        asset: branch.tier1,
        column: 1,
        height: NODE_HEIGHT,
        id: branch.tier1.id,
        parentId: root?.id ?? null,
        width: NODE_WIDTH,
        x: col1X,
        y: tier1Y,
      };
      nodes.push(tier1Node);
      tier1NodeList.push(tier1Node);

      const t1OutX = tier1Node.x + tier1Node.width;
      const t1OutY = tier1Node.y + tier1Node.height * 0.5;
      for (const t2 of tier2NodesInBranch) {
        const t2InX = t2.x;
        const t2InY = t2.y + t2.height * 0.5;
        edges.push({
          accent: branch.element,
          fromId: tier1Node.id,
          id: `${tier1Node.id}->${t2.id}`,
          pathD: buildCubicPath(t1OutX, t1OutY, t2InX, t2InY),
          toId: t2.id,
          x1: t1OutX,
          x2: t2InX,
          y1: t1OutY,
          y2: t2InY,
        });
      }
    }
  }

  const totalHeight = Math.max(PAD_TOP + ROOT_HEIGHT, cursorY) + PAD_BOTTOM;

  if (root) {
    const firstT1 = tier1NodeList[0];
    const lastT1 = tier1NodeList[tier1NodeList.length - 1];
    const rootCenterY =
      firstT1 && lastT1
        ? (firstT1.y + firstT1.height * 0.5 + lastT1.y + lastT1.height * 0.5) *
          0.5
        : PAD_TOP + ROOT_HEIGHT * 0.5;
    const rootNode: GraphLayoutNode = {
      accent: "base",
      asset: root,
      column: 0,
      height: ROOT_HEIGHT,
      id: root.id,
      parentId: null,
      width: ROOT_WIDTH,
      x: col0X,
      y: Math.max(PAD_TOP, rootCenterY - ROOT_HEIGHT * 0.5),
    };
    nodes.unshift(rootNode);

    const rOutX = rootNode.x + rootNode.width;
    const rOutY = rootNode.y + rootNode.height * 0.5;
    for (const t1 of tier1NodeList) {
      const t1InX = t1.x;
      const t1InY = t1.y + t1.height * 0.5;
      edges.push({
        accent: t1.accent,
        fromId: rootNode.id,
        id: `${rootNode.id}->${t1.id}`,
        pathD: buildCubicPath(rOutX, rOutY, t1InX, t1InY),
        toId: t1.id,
        x1: rOutX,
        x2: t1InX,
        y1: rOutY,
        y2: t1InY,
      });
    }
  }

  return {
    columnHeaders: [
      { label: "Base", sublabel: "Lv. 1", x: col0X },
      { label: "Element Path", sublabel: "Lv. 10", x: col1X },
      { label: "Specialization", sublabel: "Lv. 20", x: col2X },
      { label: "Apex Ascension", sublabel: "Lv. 30 MAX", x: col3X },
    ],
    edges,
    height: totalHeight,
    nodes,
    width: col3X + NODE_WIDTH + PAD_X,
  };
}

/**
 * Returns the set of node IDs connected to `hoveredId` (itself, all ancestors up
 * to Base, and all descendants down to Lv.30) for instant lineage path highlighting.
 * @param hoveredId - Currently hovered node ID
 * @param nodes - All positioned graph nodes
 * @returns Set of node IDs in the active lineage
 */
export function getLineageNodeIds(
  hoveredId: string | null,
  nodes: readonly GraphLayoutNode[],
): Set<string> {
  const active = new Set<string>();
  if (!hoveredId) return active;

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const childrenByParent = new Map<string, string[]>();
  for (const node of nodes) {
    if (!node.parentId) continue;
    const list = childrenByParent.get(node.parentId) ?? [];
    list.push(node.id);
    childrenByParent.set(node.parentId, list);
  }

  // Walk ancestors up to root
  let cur: GraphLayoutNode | undefined = byId.get(hoveredId);
  while (cur) {
    active.add(cur.id);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }

  // Walk descendants down to leaves
  const queue = [hoveredId];
  while (queue.length > 0) {
    const id = queue.shift();
    if (!id) continue;
    for (const childId of childrenByParent.get(id) ?? []) {
      if (active.has(childId)) continue;
      active.add(childId);
      queue.push(childId);
    }
  }

  return active;
}
