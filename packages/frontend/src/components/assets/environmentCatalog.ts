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
    subtitle: "Fire Lv.10 base evolution orb & ceremony backdrop",
  },
  evolutionOrbEmberArchmage: {
    label: "Ember Archmage Orb",
    subtitle: "Fire Lv.30 Apex orb · from Pyre Caller",
  },
  evolutionOrbEmberBlitz: {
    label: "Wildfire Phantom Orb",
    subtitle: "Fire Lv.30 Apex orb · from Ash Runner",
  },
  evolutionOrbEmberCaldera: {
    label: "Caldera Core Orb",
    subtitle: "Fire Lv.30 Apex orb · from Cinder Titan",
  },
  evolutionOrbEmberComet: {
    label: "Ash Runner Orb",
    subtitle: "Fire Lv.20 evolution orb · Evolution ceremony backdrop",
  },
  evolutionOrbEmberHellfire: {
    label: "Cinder Witchking Orb",
    subtitle: "Fire Lv.30 Apex orb · from Pyre Caller",
  },
  evolutionOrbEmberInferno: {
    label: "Inferno Behemoth Orb",
    subtitle: "Fire Lv.30 Apex orb · from Cinder Titan",
  },
  evolutionOrbEmberMeteor: {
    label: "Starfall Striker Orb",
    subtitle: "Fire Lv.30 Apex orb · from Ash Runner",
  },
  evolutionOrbEmberObsidian: {
    label: "Basalt Warlord Orb",
    subtitle: "Fire Lv.30 Apex orb · from Cinder Titan",
  },
  evolutionOrbEmberPhoenix: {
    label: "Phoenix Ascendant Orb",
    subtitle: "Fire Lv.30 Apex orb · from Ash Runner",
  },
  evolutionOrbEmberPyro: {
    label: "Pyre Caller Orb",
    subtitle: "Fire Lv.20 evolution orb · Evolution ceremony backdrop",
  },
  evolutionOrbEmberSovereign: {
    label: "Solar Sovereign Orb",
    subtitle: "Fire Lv.30 Apex orb · from Pyre Caller",
  },
  evolutionOrbEmberTitan: {
    label: "Cinder Titan Orb",
    subtitle: "Fire Lv.20 evolution orb · Evolution ceremony backdrop",
  },
  evolutionOrbFrost: {
    label: "Frost Evolution Orb",
    subtitle: "Frost Lv.10 base evolution orb & ceremony backdrop",
  },
  evolutionOrbFrostAstral: {
    label: "Permafrost Oracle Orb",
    subtitle: "Frost Lv.30 Apex orb · from Blizzard Caller",
  },
  evolutionOrbFrostBastion: {
    label: "Rime Bastion Orb",
    subtitle: "Frost Lv.20 evolution orb · Evolution ceremony backdrop",
  },
  evolutionOrbFrostJuggernaut: {
    label: "Glacier Dreadnought Orb",
    subtitle: "Frost Lv.30 Apex orb · from Rime Bastion",
  },
  evolutionOrbFrostMirage: {
    label: "Winter Mirage Orb",
    subtitle: "Frost Lv.30 Apex orb · from Glacier Shade",
  },
  evolutionOrbFrostMonarch: {
    label: "Rime Monarch Orb",
    subtitle: "Frost Lv.30 Apex orb · from Rime Bastion",
  },
  evolutionOrbFrostOracle: {
    label: "Blizzard Caller Orb",
    subtitle: "Frost Lv.20 evolution orb · Evolution ceremony backdrop",
  },
  evolutionOrbFrostPaladin: {
    label: "Crystal Aegis Orb",
    subtitle: "Frost Lv.30 Apex orb · from Rime Bastion",
  },
  evolutionOrbFrostReaper: {
    label: "Frostbite Reaper Orb",
    subtitle: "Frost Lv.30 Apex orb · from Glacier Shade",
  },
  evolutionOrbFrostShade: {
    label: "Glacier Shade Orb",
    subtitle: "Frost Lv.20 evolution orb · Evolution ceremony backdrop",
  },
  evolutionOrbFrostTempest: {
    label: "Tempest Sovereign Orb",
    subtitle: "Frost Lv.30 Apex orb · from Blizzard Caller",
  },
  evolutionOrbFrostValkyrie: {
    label: "Aurora Valkyrie Orb",
    subtitle: "Frost Lv.30 Apex orb · from Blizzard Caller",
  },
  evolutionOrbFrostWraith: {
    label: "Absolute Zero Orb",
    subtitle: "Frost Lv.30 Apex orb · from Glacier Shade",
  },
  evolutionOrbVerdant: {
    label: "Verdant Evolution Orb",
    subtitle: "Earth Lv.10 base evolution orb & ceremony backdrop",
  },
  evolutionOrbVerdantBastion: {
    label: "Rune Citadel Orb",
    subtitle: "Earth Lv.30 Apex orb · from Stone Colossus",
  },
  evolutionOrbVerdantBloom: {
    label: "Spore Warden Orb",
    subtitle: "Earth Lv.20 evolution orb · Evolution ceremony backdrop",
  },
  evolutionOrbVerdantBlossom: {
    label: "Solstice Keeper Orb",
    subtitle: "Earth Lv.30 Apex orb · from Spore Warden",
  },
  evolutionOrbVerdantBriar: {
    label: "Briar Executioner Orb",
    subtitle: "Earth Lv.30 Apex orb · from Bramble Elder",
  },
  evolutionOrbVerdantCairn: {
    label: "Stone Colossus Orb",
    subtitle: "Earth Lv.20 evolution orb · Evolution ceremony backdrop",
  },
  evolutionOrbVerdantElder: {
    label: "Bramble Elder Orb",
    subtitle: "Earth Lv.20 evolution orb · Evolution ceremony backdrop",
  },
  evolutionOrbVerdantMycelium: {
    label: "Mycelium Sovereign Orb",
    subtitle: "Earth Lv.30 Apex orb · from Spore Warden",
  },
  evolutionOrbVerdantMyth: {
    label: "Grove Archdruid Orb",
    subtitle: "Earth Lv.30 Apex orb · from Spore Warden",
  },
  evolutionOrbVerdantObsidian: {
    label: "Geo Behemoth Orb",
    subtitle: "Earth Lv.30 Apex orb · from Stone Colossus",
  },
  evolutionOrbVerdantStag: {
    label: "Ironwood Regent Orb",
    subtitle: "Earth Lv.30 Apex orb · from Bramble Elder",
  },
  evolutionOrbVerdantTitan: {
    label: "Tectonic Monarch Orb",
    subtitle: "Earth Lv.30 Apex orb · from Stone Colossus",
  },
  evolutionOrbVerdantWorldtree: {
    label: "Worldtree Avatar Orb",
    subtitle: "Earth Lv.30 Apex orb · from Bramble Elder",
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
