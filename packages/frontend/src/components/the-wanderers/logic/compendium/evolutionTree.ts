import {
  COMPENDIUM_CATALOG_BY_CATEGORY,
  COMPENDIUM_CATALOG_BY_ID,
} from "./catalog";
import type { CompendiumCatalogEntry, CompendiumState } from "./types";

/** Lay out the three milestones by child links, independent of discovery and search order. */
export const evolutionTrees = COMPENDIUM_CATALOG_BY_CATEGORY.evolutions
  .filter((e) => e.evolution?.tier === 1)
  .map((root) => {
    const nodes = [{ column: 1, entry: root, row: 5 }];
    root.evolution?.childIds.forEach((id, i) => {
      const branch = COMPENDIUM_CATALOG_BY_ID[id];
      if (!branch) return;
      nodes.push({ column: 2, entry: branch, row: i * 3 + 2 });
      branch.evolution?.childIds.forEach((leafId, j) => {
        const leaf = COMPENDIUM_CATALOG_BY_ID[leafId];
        if (leaf) nodes.push({ column: 3, entry: leaf, row: i * 3 + j + 1 });
      });
    });
    return { nodes, root };
  });
export type EvolutionTreeModel = (typeof evolutionTrees)[number];

/** Return the root-to-gem route, including undiscovered steps for masked previews. */
export function evolutionRoute(entry: CompendiumCatalogEntry) {
  const route = [entry];
  let parent = entry.evolution?.parentId;
  while (parent) {
    const page = COMPENDIUM_CATALOG_BY_ID[parent];
    if (!page || route.includes(page)) break;
    route.unshift(page);
    parent = page.evolution?.parentId;
  }
  return route;
}

/** Give each discovery state its own artwork and label without revealing unseen identities. */
export function gemLabel(book: CompendiumState, entry: CompendiumCatalogEntry) {
  const state = book.entries[entry.id]?.state;
  if (state === "recorded") return entry.name;
  if (state === "seen") return "Sighted";
  return "Unknown";
}

/** Left/right follow the lineage, up/down move between peers at the same level. */
export function adjacentGem(
  tree: EvolutionTreeModel,
  current: CompendiumCatalogEntry,
  key: string,
) {
  if (key === "ArrowLeft") return current.evolution?.parentId;
  if (key === "ArrowRight") return current.evolution?.childIds[0];
  const peers = tree.nodes.filter((n) => n.column === current.evolution?.tier);
  const i = peers.findIndex((n) => n.entry === current);
  if (key === "ArrowUp") return peers[i - 1]?.entry.id;
  if (key === "ArrowDown") return peers[i + 1]?.entry.id;
  return undefined;
}
