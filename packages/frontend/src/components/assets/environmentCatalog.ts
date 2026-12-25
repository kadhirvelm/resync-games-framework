import { THE_WANDERERS_PICKUP_VISUALS } from "../the-wanderers/data/pickupVisualSet";
import {
  MOSSROOT_TERRAIN_PATHS,
  SANCTUM_TERRAIN_PATHS,
  TOWER_TERRAIN_PATHS,
} from "../the-wanderers/data/terrainVisualSet";

/** Category filter buckets displayed in the Workshop Environment tab. */
export type EnvironmentCategoryKey =
  "pickups" | "sanctum" | "mossroot" | "tower" | "portals";

/** One shipped environmental prop, pickup, terrain tile, or landmark asset. */
export interface EnvironmentCatalogEntry {
  category: EnvironmentCategoryKey;
  id: string;
  label: string;
  subtitle: string;
  url: string;
}

/** One un-drawn environmental slot displayed in the awaiting-art checklist. */
export interface PendingEnvironmentSlot {
  category: EnvironmentCategoryKey;
  detail: string;
  id: string;
  label: string;
}

const PICKUP_DESCRIPTIONS: Readonly<
  Record<
    keyof typeof THE_WANDERERS_PICKUP_VISUALS,
    { label: string; subtitle: string }
  >
> = {
  consumablePotion: {
    label: "Consumable Potion",
    subtitle: "drawLootPickup · tinted per item color",
  },
  evolutionOrbEmber: {
    label: "Ember Evolution Orb",
    subtitle: "drawEvolutionGemPickup · Fire evolution drop",
  },
  evolutionOrbFrost: {
    label: "Frost Evolution Orb",
    subtitle: "drawEvolutionGemPickup · Frost evolution drop",
  },
  evolutionOrbVerdant: {
    label: "Verdant Evolution Orb",
    subtitle: "drawEvolutionGemPickup · Earth evolution drop",
  },
  forageCluster: {
    label: "Forage Cluster",
    subtitle: "drawForageSpot · berries & mushroom",
  },
  fountainBubble: {
    label: "Fountain Bubble",
    subtitle: "drawForageSpot (fountain) · rising aqua bubble",
  },
  fountainBubblePop: {
    label: "Fountain Bubble Pop",
    subtitle: "drawForageSpot (fountain) · bursting droplet ring",
  },
  healingFountain: {
    label: "Healing Fountain",
    subtitle: "drawForageSpot (fountain) · bubbling basin base",
  },
  loreStone: {
    label: "Lore Stone",
    subtitle: "drawLoreSpots · carved rune tablet",
  },
  relicEmblem: {
    label: "Relic / Boost Emblem",
    subtitle: "drawItemPickup & drawBoostPickup floater",
  },
  supplyPouch: {
    label: "Supply Pouch",
    subtitle: "drawLootPickup · ingredient drops",
  },
  treasureChest: {
    label: "Treasure Chest",
    subtitle: "drawLootPickup · valuable drops",
  },
  weaponGem: {
    label: "Weapon Gem (Full)",
    subtitle: "Original hand-drawn composite",
  },
  weaponGemCrystal: {
    label: "Weapon Gem Crystal",
    subtitle: "drawGemPickup · tinted bobbing crystal",
  },
  weaponGemPlinth: {
    label: "Mossy Cube Plinth",
    subtitle: "Shared base for gems, relics & boosts",
  },
  weaponPedestal: {
    label: "Weapon Pedestal",
    subtitle: "drawWeaponPickup · wide mossy stone altar",
  },
  xpOrb: {
    label: "XP Spirit Orb",
    subtitle: "Preloaded · ready for physical XP drops",
  },
};

const PORTAL_AND_UI_ITEMS: readonly EnvironmentCatalogEntry[] = [
  {
    category: "portals",
    id: "portal-haven",
    label: "Haven Portal",
    subtitle: "Return Home portal illustration",
    url: "/the-wanderers/ui/haven-portal.png",
  },
  {
    category: "portals",
    id: "portal-wilds",
    label: "Wilds Portal",
    subtitle: "Enter Wilds portal illustration",
    url: "/the-wanderers/ui/wilds-portal.png",
  },
  {
    category: "portals",
    id: "portal-arch-frame",
    label: "Portal Arch Frame",
    subtitle: "Shared stone archway overlay",
    url: "/the-wanderers/ui/portal-arch-frame.png",
  },
  {
    category: "portals",
    id: "ui-pack-satchel",
    label: "Pack Satchel",
    subtitle: "Inventory centerpiece icon",
    url: "/the-wanderers/ui/pack-satchel.png",
  },
  {
    category: "portals",
    id: "ui-boosts-charm",
    label: "Boosts Charm",
    subtitle: "Passive boosts centerpiece icon",
    url: "/the-wanderers/ui/boosts-charm.png",
  },
];

/** Remaining environmental slots without dedicated hand-drawn art yet. */
export const PENDING_ENVIRONMENT_SLOTS: readonly PendingEnvironmentSlot[] = [
  {
    category: "sanctum",
    detail: "Ground, path, walls, boss arena floor, gate pillar & decals",
    id: "pending-frostspire-terrain",
    label: "Act 2 · Frostspire Reach terrain",
  },
  {
    category: "mossroot",
    detail: "Ground, path, walls, boss arena floor, gate pillar & decals",
    id: "pending-ember-terrain",
    label: "Act 3 · Ember Caldera terrain",
  },
  {
    category: "tower",
    detail: "Cosmic floor, walls, boss arena floor & scatter decals",
    id: "pending-astral-terrain",
    label: "Act 4 · Astral Threshold terrain",
  },
  {
    category: "pickups",
    detail: "Frostwell, Ember & Astral themed basin variants",
    id: "pending-biome-fountains",
    label: "3 Biome Healing Fountain variants",
  },
  {
    category: "pickups",
    detail: "Dewcap, Frostberry, Snowmint, Ashbloom & Cinder Fig",
    id: "pending-biome-forage",
    label: "5 Biome Forage Cluster variants",
  },
];

/**
 * Formats a camelCase key (e.g. `"dirtPathTile"`) into a readable title.
 * @param key - CamelCase object key
 * @returns Space-separated capitalized label
 */
function formatEntryLabel(key: string): string {
  return key
    .replace(/([A-Z])/g, " $1")
    .replace(/^./, (ch) => ch.toUpperCase())
    .trim();
}

/**
 * Builds the live environment & pickup catalog pulled directly from The
 * Wanderers' canonical asset manifests.
 * @returns Ordered list of shipped environmental entries for inspection
 */
export function buildEnvironmentCatalog(): EnvironmentCatalogEntry[] {
  const entries: EnvironmentCatalogEntry[] = [];

  for (const [key, url] of Object.entries(THE_WANDERERS_PICKUP_VISUALS)) {
    const typedKey = key as keyof typeof THE_WANDERERS_PICKUP_VISUALS;
    const meta = PICKUP_DESCRIPTIONS[typedKey];
    entries.push({
      category: "pickups",
      id: `pickup-${key}`,
      label: meta.label,
      subtitle: meta.subtitle,
      url,
    });
  }

  for (const [key, url] of Object.entries(SANCTUM_TERRAIN_PATHS)) {
    if (key === "npcMayorRowan") continue;
    if (typeof url !== "string") {
      url.forEach((decalUrl, idx) => {
        entries.push({
          category: "sanctum",
          id: `sanctum-scatter-${idx + 1}`,
          label: `Sanctum Scatter #${idx + 1}`,
          subtitle: "Sanctum ground decal",
          url: decalUrl,
        });
      });
      continue;
    }
    entries.push({
      category: "sanctum",
      id: `sanctum-${key}`,
      label: formatEntryLabel(key),
      subtitle: "Haven Town & Origin Clearing",
      url,
    });
  }

  for (const [key, url] of Object.entries(MOSSROOT_TERRAIN_PATHS)) {
    if (typeof url !== "string") {
      url.forEach((decalUrl, idx) => {
        entries.push({
          category: "mossroot",
          id: `mossroot-scatter-${idx + 1}`,
          label: `Mossroot Scatter #${idx + 1}`,
          subtitle: "Act 1 ground decal",
          url: decalUrl,
        });
      });
      continue;
    }
    entries.push({
      category: "mossroot",
      id: `mossroot-${key}`,
      label: formatEntryLabel(key),
      subtitle: "Act 1 · Earth biome",
      url,
    });
  }

  for (const [key, url] of Object.entries(TOWER_TERRAIN_PATHS)) {
    entries.push({
      category: "tower",
      id: `tower-${key}`,
      label: formatEntryLabel(key),
      subtitle: "Tower Ascension architecture",
      url,
    });
  }

  entries.push(...PORTAL_AND_UI_ITEMS);
  return entries;
}
