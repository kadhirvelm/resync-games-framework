import { type ItemDefinition, REGION_ITEMS } from "../data/regionContent";
import type { GameplayState } from "./gameplayTypes";
import {
  addItemToBackpack,
  type BackpackItemDefinition,
  type BackpackState,
  getBackpackState,
  getItemSellPrice,
  removeFromBackpackSlot,
} from "./inventory";
import {
  DEFAULT_CURRENCY_ID,
  getCurrencyBalance,
  type NpcWorldFlags,
} from "./npc";
import {
  checkGemCompatibilityForWeapon,
  createInitialWeaponArsenal,
  getWeaponBaseById,
  getWeaponGemById,
  MAX_WEAPON_GEM_SOCKETS,
  STARTER_WEAPON_BASE_ID,
  WEAPON_BASE_LIST,
  WEAPON_GEM_LIST,
  type WeaponBaseDefinition,
  type WeaponBaseFamily,
  type WeaponGemDefinition,
  type WeaponGemSockets,
  type WeaponInstance,
  weaponToHotbarAbility,
} from "./weaponGems";
import { WILDS_LOOT_BY_ID, WILDS_LOOT_CATALOG } from "./wildsLoot";

/** Persistent `worldFlags`/`metaFlags` key storing JSON array of crafted weapon base IDs. */
export const META_FLAG_CRAFTED_WEAPONS = "meta_crafted_weapons";

/** Persistent `worldFlags`/`metaFlags` key storing JSON array of crafted gem IDs. */
export const META_FLAG_CRAFTED_GEMS = "meta_crafted_gems";

/** Persistent `worldFlags`/`metaFlags` key storing JSON array of unlocked relic IDs. */
export const META_FLAG_UNLOCKED_RELICS = "meta_unlocked_relics";

/** Persistent `worldFlags`/`metaFlags` key storing the Sanctum starting weapon base ID. */
export const META_FLAG_STARTING_WEAPON = "meta_starting_weapon";

/** Persistent `worldFlags`/`metaFlags` key storing JSON array of Sanctum starting gem IDs. */
export const META_FLAG_STARTING_GEMS = "meta_starting_gems";

/** Persistent `worldFlags`/`metaFlags` key storing the Sanctum starting relic ID. */
export const META_FLAG_STARTING_RELIC = "meta_starting_relic";

/** Material ingredient cost entry inside a Blacksmith or Gemologist recipe. */
export interface MetaMaterialCost {
  itemId: string;
  quantity: number;
}

/** Crafting recipe for unlocking a weapon at the Blacksmith or a gem at the Gemologist. */
export interface MetaCraftRecipe {
  coinCost: number;
  id: string;
  kind: "gem" | "weapon";
  materials: readonly MetaMaterialCost[];
  targetId: string;
}

/** Merchant buyable offer (materials and consumables purchasable with coins). */
export interface MerchantBuyOffer {
  buyPrice: number;
  definition: BackpackItemDefinition;
  id: string;
}

/** Hydrated snapshot of persistent meta-progression stored in `worldFlags` / `metaFlags`. */
export interface WanderersMetaProgressionState {
  craftedGemIds: string[];
  craftedWeaponIds: string[];
  startingGemIds: string[];
  startingRelicId: string | null;
  startingWeaponId: string;
  unlockedRelicIds: string[];
}

/** Result returned by crafting a weapon or gem at the Blacksmith or Gemologist. */
export interface MetaCraftResult {
  backpack: BackpackState;
  gameplay: GameplayState;
  ok: boolean;
  reason?: string;
  stash: BackpackState;
}

/** Result returned when selling a Pack or Town Vault stack to the Merchant. */
export interface MerchantSellResult {
  backpack: BackpackState;
  earnedCoins: number;
  gameplay: GameplayState;
  ok: boolean;
  reason?: string;
  soldQuantity: number;
  stash: BackpackState;
}

/** Result returned when buying a material or consumable from the Merchant. */
export interface MerchantBuyResult {
  backpack: BackpackState;
  boughtQuantity: number;
  gameplay: GameplayState;
  ok: boolean;
  reason?: string;
  spentCoins: number;
  stash: BackpackState;
  storedInVault: number;
}

/** Coin buy-price multipliers ensuring selling never yields infinite profit. */
const MERCHANT_BUY_PRICE_OVERRIDES: Readonly<Record<string, number>> = {
  "bluebell-tonic": 45,
  "cinder-ore": 40,
  "glacial-crystal": 44,
  "glowcap-spore": 26,
  "hearth-jerky": 30,
  "ironwood-timber": 22,
  "monster-fang": 28,
  "sunberry-elixir": 85,
  "weaver-silk": 68,
};

/**
 * Safely parses a JSON string array from `worldFlags`, dropping invalid entries.
 */
function parseStringArrayFlag(
  flags: NpcWorldFlags | undefined,
  key: string,
): string[] {
  const raw = flags?.[key];
  if (typeof raw !== "string" || raw.length === 0) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const entry of parsed) {
      if (typeof entry !== "string" || entry.length === 0 || seen.has(entry)) {
        continue;
      }
      seen.add(entry);
      out.push(entry);
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Serializes a deduplicated string array into a flag-safe JSON string.
 */
function serializeStringArray(values: readonly string[]): string {
  return JSON.stringify(Array.from(new Set(values.filter(Boolean))));
}

/**
 * Reads the player's persistent meta-progression state from `worldFlags` / `metaFlags`.
 * The starter weapon (`melee:punch`) is always unlocked.
 * @param flags - `gameplay.worldFlags` or `progression.metaFlags`
 * @returns Normalized meta-progression snapshot
 */
export function getMetaProgressionState(
  flags: NpcWorldFlags | undefined,
): WanderersMetaProgressionState {
  const craftedWeaponIds = Array.from(
    new Set([
      STARTER_WEAPON_BASE_ID,
      ...parseStringArrayFlag(flags, META_FLAG_CRAFTED_WEAPONS).filter((id) =>
        Boolean(getWeaponBaseById(id)),
      ),
    ]),
  );
  const craftedGemIds = parseStringArrayFlag(
    flags,
    META_FLAG_CRAFTED_GEMS,
  ).filter((id) => Boolean(getWeaponGemById(id)));
  const unlockedRelicIds = parseStringArrayFlag(
    flags,
    META_FLAG_UNLOCKED_RELICS,
  ).filter((id) => Boolean(REGION_ITEMS[id]));

  const rawWeaponId = flags?.[META_FLAG_STARTING_WEAPON];
  const startingWeaponId =
    typeof rawWeaponId === "string" && craftedWeaponIds.includes(rawWeaponId)
      ? rawWeaponId
      : STARTER_WEAPON_BASE_ID;

  const startingGemIds = parseStringArrayFlag(flags, META_FLAG_STARTING_GEMS)
    .filter((id) => craftedGemIds.includes(id))
    .slice(0, MAX_WEAPON_GEM_SOCKETS);

  const rawRelicId = flags?.[META_FLAG_STARTING_RELIC];
  const startingRelicId =
    typeof rawRelicId === "string" &&
    rawRelicId.length > 0 &&
    unlockedRelicIds.includes(rawRelicId)
      ? rawRelicId
      : null;

  return {
    craftedGemIds,
    craftedWeaponIds,
    startingGemIds,
    startingRelicId,
    startingWeaponId,
    unlockedRelicIds,
  };
}

/**
 * Writes an updated `WanderersMetaProgressionState` into a `worldFlags` copy.
 * @param flags - Existing flags object
 * @param state - Updated meta-progression state
 * @returns New flags object preserving all unrelated town/story flags
 */
export function writeMetaProgressionToFlags(
  flags: NpcWorldFlags | undefined,
  state: WanderersMetaProgressionState,
): NpcWorldFlags {
  return {
    ...(flags ?? {}),
    [META_FLAG_CRAFTED_GEMS]: serializeStringArray(state.craftedGemIds),
    [META_FLAG_CRAFTED_WEAPONS]: serializeStringArray(
      state.craftedWeaponIds.filter((id) => id !== STARTER_WEAPON_BASE_ID),
    ),
    [META_FLAG_STARTING_GEMS]: serializeStringArray(
      state.startingGemIds.slice(0, MAX_WEAPON_GEM_SOCKETS),
    ),
    [META_FLAG_STARTING_RELIC]: state.startingRelicId ?? "",
    [META_FLAG_STARTING_WEAPON]: state.startingWeaponId,
    [META_FLAG_UNLOCKED_RELICS]: serializeStringArray(state.unlockedRelicIds),
  };
}

/**
 * Permanently unlocks one or more tower relics inside `metaFlags`/`worldFlags`
 * so the player can equip them in the Level 0 Sanctum before future runs.
 * @param flags - Existing flags object
 * @param relicIds - Relic IDs discovered in the tower
 * @returns Updated flags object (unchanged reference when nothing new unlocked)
 */
export function unlockRelicsInFlags(
  flags: NpcWorldFlags | undefined,
  relicIds: readonly string[],
): NpcWorldFlags {
  const validNew = relicIds.filter((id) => Boolean(REGION_ITEMS[id]));
  if (validNew.length === 0) return flags ?? {};
  const meta = getMetaProgressionState(flags);
  const existing = new Set(meta.unlockedRelicIds);
  let changed = false;
  for (const id of validNew) {
    if (!existing.has(id)) {
      existing.add(id);
      changed = true;
    }
  }
  if (!changed) return flags ?? {};
  return writeMetaProgressionToFlags(flags, {
    ...meta,
    unlockedRelicIds: Array.from(existing),
  });
}

/** Deterministic theme-matched Blacksmith recipe for a weapon base. */
function buildWeaponRecipe(weapon: WeaponBaseDefinition): MetaCraftRecipe {
  const lower = `${weapon.id} ${weapon.name}`.toLowerCase();
  const materials: MetaMaterialCost[] = [];
  let coinCost = 55;

  if (weapon.family === "melee") {
    materials.push({ itemId: "cinder-ore", quantity: 2 });
    if (
      lower.includes("spear") ||
      lower.includes("polearm") ||
      lower.includes("anchor") ||
      lower.includes("shield") ||
      lower.includes("whip")
    ) {
      materials.push({ itemId: "ironwood-timber", quantity: 2 });
      coinCost = 50;
    } else if (
      lower.includes("claw") ||
      lower.includes("dagger") ||
      lower.includes("scythe")
    ) {
      materials.push({ itemId: "monster-fang", quantity: 2 });
      coinCost = 65;
    } else if (
      lower.includes("greatsword") ||
      lower.includes("warhammer") ||
      lower.includes("katana")
    ) {
      materials.push({ itemId: "cinder-ore", quantity: 1 });
      materials.push({ itemId: "monster-fang", quantity: 2 });
      coinCost = 85;
    } else {
      materials.push({ itemId: "ironwood-timber", quantity: 1 });
      materials.push({ itemId: "monster-fang", quantity: 1 });
      coinCost = 55;
    }
  } else if (weapon.family === "ranged") {
    materials.push({ itemId: "ironwood-timber", quantity: 2 });
    if (
      lower.includes("pistol") ||
      lower.includes("machine") ||
      lower.includes("shotgun") ||
      lower.includes("cannon") ||
      lower.includes("sniper") ||
      lower.includes("grenade")
    ) {
      materials.push({ itemId: "cinder-ore", quantity: 3 });
      coinCost = 90;
    } else if (
      lower.includes("arcane") ||
      lower.includes("cards") ||
      lower.includes("chakram")
    ) {
      materials.push({ itemId: "weaver-silk", quantity: 2 });
      coinCost = 70;
    } else if (lower.includes("skull") || lower.includes("torch")) {
      materials.push({ itemId: "cinder-ore", quantity: 2 });
      materials.push({ itemId: "glowcap-spore", quantity: 1 });
      coinCost = 65;
    } else {
      materials.push({ itemId: "weaver-silk", quantity: 1 });
      materials.push({ itemId: "monster-fang", quantity: 1 });
      coinCost = 55;
    }
  } else {
    // Beam weapons
    materials.push({ itemId: "glacial-crystal", quantity: 2 });
    if (lower.includes("void") || lower.includes("solar")) {
      materials.push({ itemId: "weaver-silk", quantity: 2 });
      materials.push({ itemId: "cinder-ore", quantity: 1 });
      coinCost = 105;
    } else {
      materials.push({ itemId: "weaver-silk", quantity: 1 });
      materials.push({ itemId: "glowcap-spore", quantity: 2 });
      coinCost = 80;
    }
  }

  return {
    coinCost,
    id: `craft:weapon:${weapon.id}`,
    kind: "weapon",
    materials: mergeDuplicateCosts(materials),
    targetId: weapon.id,
  };
}

function makeWeaponInstanceFromBase(
  base: WeaponBaseDefinition,
  gemIds: readonly string[],
  instanceId = "wpn-1",
): WeaponInstance {
  const sockets: WeaponGemSockets = [null, null, null];
  let filled = 0;
  for (const gemId of gemIds) {
    if (filled >= MAX_WEAPON_GEM_SOCKETS) break;
    const gemDef = getWeaponGemById(gemId);
    if (!gemDef) continue;
    const previewWeapon: WeaponInstance = {
      baseId: base.id,
      color: base.color,
      equippedSlot: 0,
      family: base.family,
      instanceId,
      name: base.name,
      sockets,
      weaponKey: base.weaponKey,
    };
    const compat = checkGemCompatibilityForWeapon(
      previewWeapon,
      gemDef,
      filled as 0 | 1 | 2,
    );
    if (!compat.allowed) continue;
    sockets[filled] = { gemId, instanceId: `meta-gem-${filled + 1}` };
    filled += 1;
  }
  return {
    baseId: base.id,
    color: base.color,
    equippedSlot: 0,
    family: base.family,
    instanceId,
    name: base.name,
    sockets,
    weaponKey: base.weaponKey,
  };
}

/** Deterministic rarity & theme-matched Gemologist recipe for a weapon gem. */
function buildGemRecipe(gem: WeaponGemDefinition): MetaCraftRecipe {
  const lower = `${gem.id} ${gem.name} ${gem.tagline}`.toLowerCase();
  const baseQty = gem.rarity === "epic" ? 3 : gem.rarity === "rare" ? 2 : 1;
  const coinCost = gem.rarity === "epic" ? 95 : gem.rarity === "rare" ? 60 : 35;

  const materials: MetaMaterialCost[] = [];
  if (
    lower.includes("burn") ||
    lower.includes("fire") ||
    lower.includes("blast") ||
    lower.includes("aftershock") ||
    lower.includes("heavy")
  ) {
    materials.push({ itemId: "cinder-ore", quantity: baseQty });
    materials.push({ itemId: "glacial-crystal", quantity: 1 });
  } else if (
    lower.includes("chill") ||
    lower.includes("wet") ||
    lower.includes("shock") ||
    lower.includes("chain") ||
    lower.includes("gravity") ||
    lower.includes("beam")
  ) {
    materials.push({ itemId: "glacial-crystal", quantity: baseQty });
    materials.push({ itemId: "weaver-silk", quantity: 1 });
  } else if (
    lower.includes("poison") ||
    lower.includes("siphon") ||
    lower.includes("lingering") ||
    lower.includes("spore") ||
    lower.includes("mine")
  ) {
    materials.push({ itemId: "glowcap-spore", quantity: baseQty + 1 });
    materials.push({ itemId: "glacial-crystal", quantity: 1 });
  } else if (
    lower.includes("bleed") ||
    lower.includes("crit") ||
    lower.includes("stun") ||
    lower.includes("execution") ||
    lower.includes("flurry")
  ) {
    materials.push({ itemId: "monster-fang", quantity: baseQty + 1 });
    materials.push({ itemId: "cinder-ore", quantity: 1 });
  } else if (
    lower.includes("orbit") ||
    lower.includes("homing") ||
    lower.includes("spiral") ||
    lower.includes("echo") ||
    lower.includes("boomerang")
  ) {
    materials.push({ itemId: "weaver-silk", quantity: baseQty });
    materials.push({ itemId: "glacial-crystal", quantity: 1 });
  } else {
    materials.push({ itemId: "glacial-crystal", quantity: 1 });
    materials.push({ itemId: "glowcap-spore", quantity: baseQty });
  }

  return {
    coinCost,
    id: `craft:gem:${gem.id}`,
    kind: "gem",
    materials: mergeDuplicateCosts(materials),
    targetId: gem.id,
  };
}

function mergeDuplicateCosts(
  costs: readonly MetaMaterialCost[],
): MetaMaterialCost[] {
  const byId = new Map<string, number>();
  for (const c of costs) {
    byId.set(c.itemId, (byId.get(c.itemId) ?? 0) + c.quantity);
  }
  return Array.from(byId.entries()).map(([itemId, quantity]) => ({
    itemId,
    quantity,
  }));
}

/**
 * Curated starter weapon blueprints offered by Bram the Blacksmith before
 * additional recipe unlocks are discovered: 2 Melee, 2 Ranged, 2 Beam.
 */
export const BLACKSMITH_STARTER_WEAPON_IDS: readonly string[] = [
  "melee:spear",
  "melee:greatsword",
  "ranged:bow",
  "ranged:arcane-bolt",
  "beam:prism-staff",
  "beam:frost-ray",
];

/**
 * Curated starter gem recipes offered by Lyra the Gemologist before
 * additional lapidary recipes are discovered: 2 Melee, 2 Ranged, 2 Beam,
 * and 2 universal elemental gems.
 */
export const GEMOLOGIST_STARTER_GEM_IDS: readonly string[] = [
  "gem:melee-preset:wideCleave",
  "gem:melee-preset:fastSwings",
  "gem:ranged-preset:coneTriple",
  "gem:ranged-preset:pierceTwo",
  "gem:beam-preset:farReach",
  "gem:beam-preset:wideBeam",
  "gem:status:burn",
  "gem:status:chill",
];

const BLACKSMITH_STARTER_SET = new Set(BLACKSMITH_STARTER_WEAPON_IDS);
const GEMOLOGIST_STARTER_SET = new Set(GEMOLOGIST_STARTER_GEM_IDS);

/** Basic weapon recipes currently offered by Bram the Blacksmith. */
export const BLACKSMITH_WEAPON_RECIPES: readonly MetaCraftRecipe[] =
  WEAPON_BASE_LIST.filter(
    (w) => w.id !== STARTER_WEAPON_BASE_ID && BLACKSMITH_STARTER_SET.has(w.id),
  ).map(buildWeaponRecipe);

/** Basic gem recipes currently offered by Lyra the Gemologist. */
export const GEMOLOGIST_GEM_RECIPES: readonly MetaCraftRecipe[] =
  WEAPON_GEM_LIST.filter((g) => GEMOLOGIST_STARTER_SET.has(g.id)).map(
    buildGemRecipe,
  );

/** Lookup table for currently offered Blacksmith & Gemologist recipes by target ID. */
export const META_RECIPE_BY_TARGET_ID: Readonly<
  Record<string, MetaCraftRecipe>
> = Object.fromEntries(
  [...BLACKSMITH_WEAPON_RECIPES, ...GEMOLOGIST_GEM_RECIPES].map((r) => [
    r.targetId,
    r,
  ]),
);

/** All tower materials and consumables sold by Milo the Merchant. */
export const MERCHANT_BUY_OFFERS: readonly MerchantBuyOffer[] =
  WILDS_LOOT_CATALOG.filter(
    (item) => item.category === "ingredient" || item.category === "consumable",
  ).map((definition) => ({
    buyPrice:
      MERCHANT_BUY_PRICE_OVERRIDES[definition.id] ??
      Math.max((definition.baseValue ?? 10) * 2, 20),
    definition,
    id: `merchant-buy:${definition.id}`,
  }));

/**
 * Counts how many units of `itemId` the player owns across BOTH Pack and Town Vault.
 * @param backpack - Player's Pack
 * @param stash - Haven Town Storage Chest
 * @param itemId - Material catalog ID
 * @returns Total owned quantity
 */
export function countMaterialAcrossContainers(
  backpack: BackpackState,
  stash: BackpackState,
  itemId: string,
): number {
  let total = 0;
  for (const container of [backpack, stash]) {
    for (const slot of container.slots) {
      if (slot && slot.itemId === itemId) {
        total += slot.quantity;
      }
    }
  }
  return total;
}

/**
 * Evaluates whether the player can afford a crafting recipe using coins plus
 * materials drawn from Pack and Town Vault combined.
 * @param gameplay - Current gameplay state (for wallet balance)
 * @param backpack - Player's Pack
 * @param stash - Haven Town Storage Chest
 * @param recipe - Target crafting recipe
 * @returns Affordability breakdown with human-readable shortage reason
 */
export function canAffordMetaRecipe(
  gameplay: GameplayState,
  backpack: BackpackState,
  stash: BackpackState,
  recipe: MetaCraftRecipe,
): {
  affordable: boolean;
  missingCoins: number;
  missingMaterials: MetaMaterialCost[];
  reason?: string;
} {
  const coins = getCurrencyBalance(gameplay, DEFAULT_CURRENCY_ID);
  const missingCoins = Math.max(0, recipe.coinCost - coins);
  const missingMaterials: MetaMaterialCost[] = [];

  for (const mat of recipe.materials) {
    const owned = countMaterialAcrossContainers(backpack, stash, mat.itemId);
    if (owned < mat.quantity) {
      missingMaterials.push({
        itemId: mat.itemId,
        quantity: mat.quantity - owned,
      });
    }
  }

  if (missingCoins === 0 && missingMaterials.length === 0) {
    return { affordable: true, missingCoins: 0, missingMaterials: [] };
  }

  const parts: string[] = [];
  if (missingCoins > 0) parts.push(`${missingCoins}g`);
  for (const m of missingMaterials) {
    const name = WILDS_LOOT_BY_ID[m.itemId]?.name ?? m.itemId;
    parts.push(`${m.quantity}× ${name}`);
  }
  return {
    affordable: false,
    missingCoins,
    missingMaterials,
    reason: `Need ${parts.join(", ")}.`,
  };
}

/**
 * Deducts `materials` from Pack first, then Town Vault, returning updated containers.
 * Caller must verify affordability first via `canAffordMetaRecipe`.
 */
function deductMaterialsAcrossContainers(
  backpack: BackpackState,
  stash: BackpackState,
  materials: readonly MetaMaterialCost[],
): { backpack: BackpackState; stash: BackpackState } {
  let nextPack = backpack;
  let nextStash = stash;

  for (const cost of materials) {
    let remaining = cost.quantity;
    for (let i = 0; i < nextPack.slots.length && remaining > 0; i += 1) {
      const slot = nextPack.slots[i];
      if (!slot || slot.itemId !== cost.itemId) continue;
      const take = Math.min(remaining, slot.quantity);
      nextPack = removeFromBackpackSlot(nextPack, i, take).backpack;
      remaining -= take;
    }
    for (let i = 0; i < nextStash.slots.length && remaining > 0; i += 1) {
      const slot = nextStash.slots[i];
      if (!slot || slot.itemId !== cost.itemId) continue;
      const take = Math.min(remaining, slot.quantity);
      nextStash = removeFromBackpackSlot(nextStash, i, take).backpack;
      remaining -= take;
    }
  }

  return { backpack: nextPack, stash: nextStash };
}

/**
 * Crafts a weapon or gem recipe, deducting coins and materials from combined
 * Pack + Town Vault and permanently unlocking it in `worldFlags` so it appears
 * inside the Level 0 Sanctum.
 * @param gameplay - Current gameplay state
 * @param backpack - Player's Pack
 * @param stash - Haven Town Storage Chest
 * @param recipe - Blacksmith weapon or Gemologist gem recipe
 * @returns Updated containers and gameplay state
 */
export function craftMetaRecipe(
  gameplay: GameplayState,
  backpack: BackpackState,
  stash: BackpackState,
  recipe: MetaCraftRecipe,
): MetaCraftResult {
  const meta = getMetaProgressionState(gameplay.worldFlags);
  if (
    recipe.kind === "weapon" &&
    meta.craftedWeaponIds.includes(recipe.targetId)
  ) {
    return {
      backpack,
      gameplay,
      ok: false,
      reason: "Already forged — available in the Sanctum!",
      stash,
    };
  }
  if (recipe.kind === "gem" && meta.craftedGemIds.includes(recipe.targetId)) {
    return {
      backpack,
      gameplay,
      ok: false,
      reason: "Already cut — available in the Sanctum!",
      stash,
    };
  }

  const afford = canAffordMetaRecipe(gameplay, backpack, stash, recipe);
  if (!afford.affordable) {
    return {
      backpack,
      gameplay,
      ok: false,
      reason: afford.reason ?? "Not enough materials.",
      stash,
    };
  }

  const deducted = deductMaterialsAcrossContainers(
    backpack,
    stash,
    recipe.materials,
  );
  const currentCoins = getCurrencyBalance(gameplay, DEFAULT_CURRENCY_ID);
  const nextWallet = {
    ...(gameplay.wallet ?? {}),
    [DEFAULT_CURRENCY_ID]: Math.max(0, currentCoins - recipe.coinCost),
  };
  const nextMeta: WanderersMetaProgressionState =
    recipe.kind === "weapon"
      ? {
          ...meta,
          craftedWeaponIds: [...meta.craftedWeaponIds, recipe.targetId],
        }
      : {
          ...meta,
          craftedGemIds: [...meta.craftedGemIds, recipe.targetId],
        };
  const targetName =
    recipe.kind === "weapon"
      ? (getWeaponBaseById(recipe.targetId)?.name ?? recipe.targetId)
      : (getWeaponGemById(recipe.targetId)?.name ?? recipe.targetId);
  const nextGameplay: GameplayState = {
    ...gameplay,
    backpack: deducted.backpack,
    toast: {
      accentColor: recipe.kind === "weapon" ? "#f97316" : "#a855f7",
      body:
        recipe.kind === "weapon"
          ? "Ready to equip at the Armory Rack inside the Tower Sanctum."
          : "Ready to socket into your starting weapon inside the Tower Sanctum.",
      id: `meta-craft:${recipe.targetId}:${Date.now()}`,
      remainingSeconds: 4.2,
      title: `${recipe.kind === "weapon" ? "Forged" : "Crafted"} · ${targetName}`,
    },
    wallet: nextWallet,
    worldFlags: writeMetaProgressionToFlags(gameplay.worldFlags, nextMeta),
  };
  return {
    backpack: deducted.backpack,
    gameplay: nextGameplay,
    ok: true,
    stash: deducted.stash,
  };
}

/**
 * Sells a stack (or partial quantity) of a sellable item from either the Pack
 * or the Town Vault to Milo the Merchant for coins.
 * @param gameplay - Current gameplay state
 * @param backpack - Player's Pack
 * @param stash - Haven Town Storage Chest
 * @param source - `"pack"` or `"vault"`
 * @param slotIndex - Source slot index
 * @param quantity - Quantity to sell (defaults to entire stack)
 * @returns Updated containers, wallet, and coin earnings
 */
export function sellContainerSlotToMerchant(
  gameplay: GameplayState,
  backpack: BackpackState,
  stash: BackpackState,
  source: "pack" | "vault",
  slotIndex: number,
  quantity?: number,
): MerchantSellResult {
  const container = source === "pack" ? backpack : stash;
  const stack = container.slots[slotIndex];
  if (!stack) {
    return {
      backpack,
      earnedCoins: 0,
      gameplay,
      ok: false,
      reason: "That slot is empty.",
      soldQuantity: 0,
      stash,
    };
  }
  if (stack.definition.sellable === false || stack.definition.questBound) {
    return {
      backpack,
      earnedCoins: 0,
      gameplay,
      ok: false,
      reason: `${stack.definition.name} cannot be sold.`,
      soldQuantity: 0,
      stash,
    };
  }

  const sellQty =
    quantity === undefined
      ? stack.quantity
      : Math.max(1, Math.min(stack.quantity, Math.floor(quantity)));
  const unitPrice = getItemSellPrice(stack.definition, stack.instanceData);
  const earnedCoins = unitPrice * sellQty;
  const updatedContainer = removeFromBackpackSlot(
    container,
    slotIndex,
    sellQty,
  ).backpack;
  const nextPack = source === "pack" ? updatedContainer : backpack;
  const nextStash = source === "vault" ? updatedContainer : stash;
  const currentCoins = getCurrencyBalance(gameplay, DEFAULT_CURRENCY_ID);
  const nextWallet = {
    ...(gameplay.wallet ?? {}),
    [DEFAULT_CURRENCY_ID]: currentCoins + earnedCoins,
  };
  return {
    backpack: nextPack,
    earnedCoins,
    gameplay: {
      ...gameplay,
      backpack: nextPack,
      wallet: nextWallet,
    },
    ok: true,
    soldQuantity: sellQty,
    stash: nextStash,
  };
}

/**
 * Sells every `valuable` treasure across Pack (and optionally Town Vault) to
 * Milo the Merchant in one convenient click.
 * @param gameplay - Current gameplay state
 * @param backpack - Player's Pack
 * @param stash - Haven Town Storage Chest
 * @param includeVault - Whether to include treasures stored in the Town Vault
 * @returns Updated containers and aggregate earnings
 */
export function sellAllTreasuresToMerchant(
  gameplay: GameplayState,
  backpack: BackpackState,
  stash: BackpackState,
  includeVault = true,
): MerchantSellResult {
  let nextGameplay = gameplay;
  let nextPack = backpack;
  let nextStash = stash;
  let totalCoins = 0;
  let totalItems = 0;

  for (let i = 0; i < nextPack.slots.length; i += 1) {
    const slot = nextPack.slots[i];
    if (
      slot?.definition.category !== "valuable" ||
      slot.definition.sellable === false
    ) {
      continue;
    }
    const res = sellContainerSlotToMerchant(
      nextGameplay,
      nextPack,
      nextStash,
      "pack",
      i,
    );
    if (res.ok) {
      nextGameplay = res.gameplay;
      nextPack = res.backpack;
      nextStash = res.stash;
      totalCoins += res.earnedCoins;
      totalItems += res.soldQuantity;
    }
  }

  if (includeVault) {
    for (let i = 0; i < nextStash.slots.length; i += 1) {
      const slot = nextStash.slots[i];
      if (
        slot?.definition.category !== "valuable" ||
        slot.definition.sellable === false
      ) {
        continue;
      }
      const res = sellContainerSlotToMerchant(
        nextGameplay,
        nextPack,
        nextStash,
        "vault",
        i,
      );
      if (res.ok) {
        nextGameplay = res.gameplay;
        nextPack = res.backpack;
        nextStash = res.stash;
        totalCoins += res.earnedCoins;
        totalItems += res.soldQuantity;
      }
    }
  }

  if (totalItems === 0) {
    return {
      backpack,
      earnedCoins: 0,
      gameplay,
      ok: false,
      reason: "No treasures to sell right now.",
      soldQuantity: 0,
      stash,
    };
  }

  return {
    backpack: nextPack,
    earnedCoins: totalCoins,
    gameplay: nextGameplay,
    ok: true,
    soldQuantity: totalItems,
    stash: nextStash,
  };
}

/**
 * Buys a tower material or consumable from Milo the Merchant for coins,
 * placing items into Pack first and spilling any overflow into Town Vault.
 * @param gameplay - Current gameplay state
 * @param backpack - Player's Pack
 * @param stash - Haven Town Storage Chest
 * @param offer - Target merchant buy offer
 * @param quantity - Number of units to buy (default `1`)
 * @returns Updated containers, wallet, and storage breakdown
 */
export function buyFromMerchant(
  gameplay: GameplayState,
  backpack: BackpackState,
  stash: BackpackState,
  offer: MerchantBuyOffer,
  quantity = 1,
): MerchantBuyResult {
  const safeQty = Math.max(1, Math.min(25, Math.floor(quantity)));
  const totalCost = offer.buyPrice * safeQty;
  const currentCoins = getCurrencyBalance(gameplay, DEFAULT_CURRENCY_ID);
  if (currentCoins < totalCost) {
    return {
      backpack,
      boughtQuantity: 0,
      gameplay,
      ok: false,
      reason: `Need ${totalCost}g (you have ${currentCoins}g). Sell treasures to earn coins!`,
      spentCoins: 0,
      stash,
      storedInVault: 0,
    };
  }

  const packAdd = addItemToBackpack(backpack, offer.definition, safeQty);
  let nextStash = stash;
  let storedInVault = 0;
  if (packAdd.remaining > 0) {
    const vaultAdd = addItemToBackpack(
      stash,
      offer.definition,
      packAdd.remaining,
    );
    nextStash = vaultAdd.backpack;
    storedInVault = vaultAdd.added;
    if (vaultAdd.remaining > 0) {
      return {
        backpack,
        boughtQuantity: 0,
        gameplay,
        ok: false,
        reason: "Both your Pack and Town Vault are full.",
        spentCoins: 0,
        stash,
        storedInVault: 0,
      };
    }
  }

  const nextWallet = {
    ...(gameplay.wallet ?? {}),
    [DEFAULT_CURRENCY_ID]: currentCoins - totalCost,
  };
  return {
    backpack: packAdd.backpack,
    boughtQuantity: safeQty,
    gameplay: {
      ...gameplay,
      backpack: packAdd.backpack,
      wallet: nextWallet,
    },
    ok: true,
    spentCoins: totalCost,
    stash: nextStash,
    storedInVault,
  };
}

/**
 * Sets the player's saved Sanctum starting weapon (and strips any incompatible
 * starting gems automatically).
 * @param flags - Existing `worldFlags`/`metaFlags`
 * @param weaponBaseId - Unlocked weapon base ID
 * @returns Updated flags and normalized starting gem list
 */
export function setStartingWeaponInFlags(
  flags: NpcWorldFlags | undefined,
  weaponBaseId: string,
): { flags: NpcWorldFlags; ok: boolean; reason?: string } {
  const meta = getMetaProgressionState(flags);
  if (!meta.craftedWeaponIds.includes(weaponBaseId)) {
    return {
      flags: flags ?? {},
      ok: false,
      reason: "Forge this weapon at Bram the Blacksmith first.",
    };
  }
  const weaponDef = getWeaponBaseById(weaponBaseId);
  if (!weaponDef) {
    return { flags: flags ?? {}, ok: false, reason: "Unknown weapon." };
  }
  const validated = makeWeaponInstanceFromBase(
    weaponDef,
    meta.startingGemIds,
    "sanctum-check",
  );
  const compatibleGems = validated.sockets
    .filter((s): s is NonNullable<typeof s> => s !== null)
    .map((s) => s.gemId);
  return {
    flags: writeMetaProgressionToFlags(flags, {
      ...meta,
      startingGemIds: compatibleGems,
      startingWeaponId: weaponBaseId,
    }),
    ok: true,
  };
}

/**
 * Installs a crafted gem into the Sanctum starting weapon loadout (max 3 sockets,
 * strictly enforcing Power Lab family & duplicate compatibility).
 */
export function addStartingGemInFlags(
  flags: NpcWorldFlags | undefined,
  gemId: string,
): { flags: NpcWorldFlags; ok: boolean; reason?: string } {
  const meta = getMetaProgressionState(flags);
  if (!meta.craftedGemIds.includes(gemId)) {
    return {
      flags: flags ?? {},
      ok: false,
      reason: "Craft this gem at Lyra the Gemologist first.",
    };
  }
  if (meta.startingGemIds.length >= MAX_WEAPON_GEM_SOCKETS) {
    return {
      flags: flags ?? {},
      ok: false,
      reason: `All ${MAX_WEAPON_GEM_SOCKETS} weapon sockets are filled.`,
    };
  }
  const weaponDef = getWeaponBaseById(meta.startingWeaponId);
  const gemDef = getWeaponGemById(gemId);
  if (!weaponDef || !gemDef) {
    return { flags: flags ?? {}, ok: false, reason: "Unknown weapon or gem." };
  }
  const weapon = makeWeaponInstanceFromBase(
    weaponDef,
    meta.startingGemIds,
    "sanctum-check",
  );
  const compat = checkGemCompatibilityForWeapon(
    weapon,
    gemDef,
    meta.startingGemIds.length as 0 | 1 | 2,
  );
  if (!compat.allowed) {
    return {
      flags: flags ?? {},
      ok: false,
      reason: compat.reason ?? "Incompatible with this weapon.",
    };
  }
  return {
    flags: writeMetaProgressionToFlags(flags, {
      ...meta,
      startingGemIds: [...meta.startingGemIds, gemId],
    }),
    ok: true,
  };
}

/**
 * Removes one gem socket entry from the Sanctum starting weapon loadout.
 */
export function removeStartingGemInFlags(
  flags: NpcWorldFlags | undefined,
  socketIndex: number,
): NpcWorldFlags {
  const meta = getMetaProgressionState(flags);
  if (socketIndex < 0 || socketIndex >= meta.startingGemIds.length) {
    return flags ?? {};
  }
  const nextGems = meta.startingGemIds.filter((_, idx) => idx !== socketIndex);
  return writeMetaProgressionToFlags(flags, {
    ...meta,
    startingGemIds: nextGems,
  });
}

/**
 * Sets (or clears) the player's equipped Sanctum starting relic.
 */
export function setStartingRelicInFlags(
  flags: NpcWorldFlags | undefined,
  relicId: string | null,
): { flags: NpcWorldFlags; ok: boolean; reason?: string } {
  const meta = getMetaProgressionState(flags);
  if (relicId === null) {
    return {
      flags: writeMetaProgressionToFlags(flags, {
        ...meta,
        startingRelicId: null,
      }),
      ok: true,
    };
  }
  if (!meta.unlockedRelicIds.includes(relicId) || !REGION_ITEMS[relicId]) {
    return {
      flags: flags ?? {},
      ok: false,
      reason: "Discover this relic inside the Tower first.",
    };
  }
  return {
    flags: writeMetaProgressionToFlags(flags, {
      ...meta,
      startingRelicId: relicId,
    }),
    ok: true,
  };
}

/**
 * Builds the live starter `WeaponInstance` reflecting the player's Sanctum
 * meta-loadout selection (weapon base + socketed crafted gems).
 */
export function buildSanctumStarterWeapon(
  flags: NpcWorldFlags | undefined,
): WeaponInstance {
  const meta = getMetaProgressionState(flags);
  const base =
    getWeaponBaseById(meta.startingWeaponId) ??
    getWeaponBaseById(STARTER_WEAPON_BASE_ID);
  if (!base) {
    throw new Error(`Missing starter weapon base: ${STARTER_WEAPON_BASE_ID}`);
  }
  return makeWeaponInstanceFromBase(base, meta.startingGemIds, "wpn-1");
}

/**
 * Applies the player's saved Sanctum meta loadout (starting weapon + gems +
 * starting relic) cleanly onto a `GameplayState`, updating hotbar slot 0 and
 * `collectedItems` without duplicating the starter relic.
 * @param gameplay - Target Wilds gameplay state
 * @param recomputeStats - Stat calculator callback from `gameplayLoop.ts`
 * @returns Updated gameplay state with Sanctum loadout active
 */
export function applySanctumMetaLoadout(
  gameplay: GameplayState,
  recomputeStats?: (next: GameplayState) => GameplayState["stats"],
): GameplayState {
  const meta = getMetaProgressionState(gameplay.worldFlags);
  const starterWeapon = buildSanctumStarterWeapon(gameplay.worldFlags);
  const baseArsenal = gameplay.weaponArsenal ?? createInitialWeaponArsenal();
  const nextArsenal = {
    ...baseArsenal,
    nextInstanceId: Math.max(baseArsenal.nextInstanceId, 2),
    weapons: [starterWeapon],
  };

  // Replace any prior Sanctum-tagged starting relic cleanly while keeping run-found relics.
  const withoutPriorStarterRelic = gameplay.collectedItems.filter(
    (item) =>
      !item.id.startsWith("sanctum-starter:") &&
      !item.contentDefId?.startsWith("sanctum-starter:"),
  );
  const chosenRelic: ItemDefinition | undefined = meta.startingRelicId
    ? REGION_ITEMS[meta.startingRelicId]
    : undefined;
  const nextCollected = chosenRelic
    ? [
        ...withoutPriorStarterRelic.filter((i) => i.id !== chosenRelic.id),
        { ...chosenRelic, contentDefId: `sanctum-starter:${chosenRelic.id}` },
      ]
    : withoutPriorStarterRelic;

  const starterAbility = weaponToHotbarAbility(starterWeapon);
  const nextSlotMap = {
    ...(gameplay.equippedAbilitySlotMap ?? {}),
    0: starterAbility,
  };
  const nextEquippedAbilities = [...gameplay.equippedAbilities];
  nextEquippedAbilities[0] = starterAbility;

  const updated: GameplayState = {
    ...gameplay,
    backpack: getBackpackState(gameplay),
    collectedItems: nextCollected,
    equippedAbilities: nextEquippedAbilities,
    equippedAbilitySlotMap: nextSlotMap,
    weaponArsenal: nextArsenal,
  };
  return recomputeStats
    ? { ...updated, stats: recomputeStats(updated) }
    : updated;
}

/** Convenience list of all relics available in the Tower for Sanctum display. */
export const SANCTUM_RELIC_CATALOG: readonly ItemDefinition[] = Object.values(
  REGION_ITEMS,
).sort((a, b) => a.name.localeCompare(b.name));

/**
 * Returns only the weapons currently unlocked/available to equip at the Level 0
 * Sanctum Armory (always includes starter Punch plus any weapons forged by Bram).
 * @param flags - `gameplay.worldFlags` or `progression.metaFlags`
 * @returns Unlocked weapon base definitions
 */
export function getAvailableSanctumWeapons(
  flags: NpcWorldFlags | undefined,
): WeaponBaseDefinition[] {
  const unlocked = new Set(getMetaProgressionState(flags).craftedWeaponIds);
  return WEAPON_BASE_LIST.filter((weapon) => unlocked.has(weapon.id));
}

/**
 * Returns only the weapon gems currently crafted/available to socket at the
 * Level 0 Sanctum Armory.
 * @param flags - `gameplay.worldFlags` or `progression.metaFlags`
 * @returns Unlocked weapon gem definitions
 */
export function getAvailableSanctumGems(
  flags: NpcWorldFlags | undefined,
): WeaponGemDefinition[] {
  const unlocked = new Set(getMetaProgressionState(flags).craftedGemIds);
  return WEAPON_GEM_LIST.filter((gem) => unlocked.has(gem.id));
}

/**
 * Returns only the tower relics currently discovered/available to equip at the
 * Level 0 Sanctum Relic Pedestal.
 * @param flags - `gameplay.worldFlags` or `progression.metaFlags`
 * @returns Unlocked relic definitions sorted alphabetically
 */
export function getAvailableSanctumRelics(
  flags: NpcWorldFlags | undefined,
): ItemDefinition[] {
  const unlocked = new Set(getMetaProgressionState(flags).unlockedRelicIds);
  return SANCTUM_RELIC_CATALOG.filter((relic) => unlocked.has(relic.id));
}

/** Human-readable weapon family label for Blacksmith & Sanctum filters. */
export const WEAPON_FAMILY_LABELS: Readonly<Record<WeaponBaseFamily, string>> =
  {
    beam: "Beam",
    melee: "Melee",
    ranged: "Ranged",
  };
