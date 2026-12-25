import {
  type VisualMediaImageLike,
  type VisualSetMediaCache,
  wanderersMediaCache,
} from "../views/canvas/visualSetResolver";

/** Keys for hand-drawn world pickup & prop sprites stored under `public/the-wanderers/pickups/`. */
export type PickupVisualKey =
  | "consumablePotion"
  | "evolutionOrbEmber"
  | "evolutionOrbFrost"
  | "evolutionOrbVerdant"
  | "forageCluster"
  | "fountainBubble"
  | "fountainBubblePop"
  | "healingFountain"
  | "loreStone"
  | "relicEmblem"
  | "supplyPouch"
  | "treasureChest"
  | "weaponGem"
  | "weaponGemCrystal"
  | "weaponGemPlinth"
  | "weaponPedestal"
  | "xpOrb";

/** Public asset paths for hand-drawn world pickup, shrine, flora, and prop art. */
export const THE_WANDERERS_PICKUP_VISUALS: Readonly<
  Record<PickupVisualKey, string>
> = {
  consumablePotion: "/the-wanderers/pickups/consumable-potion.png",
  evolutionOrbEmber: "/the-wanderers/pickups/evolution-orb-ember.png",
  evolutionOrbFrost: "/the-wanderers/pickups/evolution-orb-frost.png",
  evolutionOrbVerdant: "/the-wanderers/pickups/evolution-orb-verdant.png",
  forageCluster: "/the-wanderers/pickups/forage-cluster.png",
  fountainBubble: "/the-wanderers/pickups/fountain-bubble.png?v=1",
  fountainBubblePop: "/the-wanderers/pickups/fountain-bubble-pop.png?v=1",
  healingFountain: "/the-wanderers/pickups/healing-fountain.png?v=2",
  loreStone: "/the-wanderers/pickups/lore-stone.png",
  relicEmblem: "/the-wanderers/pickups/relic-emblem.png",
  supplyPouch: "/the-wanderers/pickups/supply-pouch.png",
  treasureChest: "/the-wanderers/pickups/treasure-chest.png",
  weaponGem: "/the-wanderers/pickups/weapon-gem.png",
  weaponGemCrystal: "/the-wanderers/pickups/weapon-gem-crystal.png",
  weaponGemPlinth: "/the-wanderers/pickups/weapon-gem-plinth.png",
  weaponPedestal: "/the-wanderers/pickups/weapon-pedestal.png",
  xpOrb: "/the-wanderers/pickups/xp-orb.png",
};

/**
 * Resolves a frontend-public asset path against the active browser origin when
 * available so `VisualSetMediaCache` loads from Next.js `public/` rather than
 * the API server origin.
 * @param assetPath - Root-relative path under `packages/frontend/public`
 * @returns Absolute URL in the browser, or root-relative path in SSR/tests
 */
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
 * Fetches a decoded hand-drawn pickup image from the shared Wanderers media
 * cache without blocking canvas draw calls.
 * @param key - Canonical pickup visual key
 * @param cache - Target media cache (defaults to `wanderersMediaCache`)
 * @returns Decoded image element when ready, or `null` while loading
 */
export function getPickupVisualImage(
  key: PickupVisualKey,
  cache: VisualSetMediaCache = wanderersMediaCache,
): VisualMediaImageLike | null {
  const assetPath = THE_WANDERERS_PICKUP_VISUALS[key];
  return cache.getImage(resolveFrontendAssetUrl(assetPath));
}

/**
 * Preloads every registered hand-drawn pickup sprite into the shared Wanderers
 * media cache so world drops show custom art on their first visible frame.
 * @param cache - Target media cache (defaults to `wanderersMediaCache`)
 * @returns Number of pickup sprite URLs queued/checked
 */
export function ensurePickupVisualSetsRegistered(
  cache: VisualSetMediaCache = wanderersMediaCache,
): number {
  let count = 0;
  for (const assetPath of Object.values(THE_WANDERERS_PICKUP_VISUALS)) {
    cache.getImage(resolveFrontendAssetUrl(assetPath));
    count += 1;
  }
  return count;
}
