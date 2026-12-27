import {
  type VisualMediaImageLike,
  type VisualSetMediaCache,
  wanderersMediaCache,
} from "../views/canvas/visualSetResolver";

/** Public root-relative URLs for simplistic hand-drawn material, treasure, and consumable icons. */
export const THE_WANDERERS_MATERIAL_ICONS: Readonly<Record<string, string>> = {
  // ── Treasures (Valuables) ───────────────────────────────────────────────
  "ancient-coin-pouch": "/the-wanderers/materials/ancient-coin-pouch.png",

  // ── Consumables ─────────────────────────────────────────────────────────
  "bluebell-tonic": "/the-wanderers/materials/bluebell-tonic.png",

  // ── Tower Materials (Ingredients) ───────────────────────────────────────
  "cinder-ore": "/the-wanderers/materials/cinder-ore.png",
  "ember-amber": "/the-wanderers/materials/ember-amber.png",
  "frostglass-prism": "/the-wanderers/materials/frostglass-prism.png",
  "gilded-compass": "/the-wanderers/materials/gilded-compass.png",
  "glacial-crystal": "/the-wanderers/materials/glacial-crystal.png",
  "glowcap-spore": "/the-wanderers/materials/glowcap-spore.png",
  "hearth-jerky": "/the-wanderers/materials/hearth-jerky.png",
  "ironwood-timber": "/the-wanderers/materials/ironwood-timber.png",
  "monster-fang": "/the-wanderers/materials/monster-fang.png",
  "moss-jade-scarab": "/the-wanderers/materials/moss-jade-scarab.png",
  "porcelain-mask-shard": "/the-wanderers/materials/porcelain-mask-shard.png",
  "sunberry-elixir": "/the-wanderers/materials/sunberry-elixir.png",
  "sunstone-idol": "/the-wanderers/materials/sunstone-idol.png",
  "weaver-silk": "/the-wanderers/materials/weaver-silk.png",
};

/** Public root-relative URLs for Haven Town & Sanctum station structures. */
export const THE_WANDERERS_TOWN_STRUCTURE_VISUALS = {
  blacksmithTent: "/the-wanderers/town/blacksmith-tent.png?v=4",
  gemologistTent: "/the-wanderers/town/gemologist-tent.png?v=3",
  gemPedestal: "/the-wanderers/town/gem-pedestal.png?v=1",
  merchantTent: "/the-wanderers/town/merchant-tent.png?v=3",
  relicPedestal: "/the-wanderers/town/relic-pedestal.png?v=1",
  sanctumArmory: "/the-wanderers/town/sanctum-armory.png?v=1",
} as const;

export type TownStructureVisualKey =
  keyof typeof THE_WANDERERS_TOWN_STRUCTURE_VISUALS;

/**
 * Resolves the hand-drawn icon URL for a curated Wilds material, treasure, or
 * consumable by catalog item ID.
 * @param itemId - `BackpackItemDefinition.id`
 * @returns Public URL when mapped, or `undefined` for custom/unknown items
 */
export function getMaterialIconUrl(itemId: string): string | undefined {
  return THE_WANDERERS_MATERIAL_ICONS[itemId];
}

function resolveFrontendAssetUrl(assetPath: string): string {
  if (
    typeof window === "undefined" ||
    !window.location?.origin ||
    window.location.origin === "null"
  ) {
    return assetPath;
  }
  return `${window.location.origin}${assetPath}`;
}

/**
 * Fetches a decoded hand-drawn material icon from the shared media cache for
 * canvas world drops without blocking the render loop.
 * @param itemId - Curated Wilds item ID
 * @param cache - Target media cache (defaults to `wanderersMediaCache`)
 * @returns Decoded image element when ready, or `null` while loading
 */
export function getMaterialIconImage(
  itemId: string,
  cache: VisualSetMediaCache = wanderersMediaCache,
): VisualMediaImageLike | null {
  const assetPath = THE_WANDERERS_MATERIAL_ICONS[itemId];
  if (!assetPath) return null;
  return cache.getImage(resolveFrontendAssetUrl(assetPath));
}

/**
 * Fetches a decoded Haven Town or Sanctum structure image from the shared media cache.
 * @param key - Structure key (`blacksmithTent`, `gemPedestal`, `gemologistTent`, `merchantTent`, `relicPedestal`, `sanctumArmory`)
 * @param cache - Target media cache (defaults to `wanderersMediaCache`)
 * @returns Decoded image element when ready, or `null` while loading
 */
export function getTownStructureImage(
  key: TownStructureVisualKey,
  cache: VisualSetMediaCache = wanderersMediaCache,
): VisualMediaImageLike | null {
  const assetPath = THE_WANDERERS_TOWN_STRUCTURE_VISUALS[key];
  return cache.getImage(resolveFrontendAssetUrl(assetPath));
}

/**
 * Preloads all hand-drawn material icons and Haven Town tent sprites into the
 * shared media cache on mount so drops and village stalls pop in instantly.
 * @param cache - Target media cache (defaults to `wanderersMediaCache`)
 * @returns Total number of asset URLs queued/checked
 */
export function ensureMaterialAndTownVisualSetsRegistered(
  cache: VisualSetMediaCache = wanderersMediaCache,
): number {
  let count = 0;
  for (const path of Object.values(THE_WANDERERS_MATERIAL_ICONS)) {
    cache.getImage(resolveFrontendAssetUrl(path));
    count += 1;
  }
  for (const path of Object.values(THE_WANDERERS_TOWN_STRUCTURE_VISUALS)) {
    cache.getImage(resolveFrontendAssetUrl(path));
    count += 1;
  }
  return count;
}
