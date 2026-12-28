import { createSeededRng, hashSeedString } from "@resync-game-framework/api";
import {
  type GameplayEvent,
  type GameplayState,
  isRunControllable,
  type WorldLootPickup,
} from "./gameplayTypes";
import {
  addItemToBackpack,
  type BackpackItemCategory,
  type BackpackItemDefinition,
  type BackpackStack,
  type BackpackState,
  createEmptyBackpack,
  getBackpackState,
  getItemSellPrice,
  removeFromBackpackSlot,
} from "./inventory";
import {
  getPackLootCategoryLabel,
  getPackLootDestinationNote,
} from "./relicReveal";
import type { GridPoint } from "./wandererSimulation";
import {
  getWeaponBaseById,
  getWeaponGemById,
  type WeaponArsenalState,
  type WeaponInstance,
} from "./weaponGems";

/** Default slot count for the persistent Haven Town storage chest (4×6 grid). */
export const HOME_STASH_CAPACITY = 24;

/** LocalStorage key for persisting the player's Haven Town storage chest. */
export const HOME_STASH_STORAGE_KEY = "the-wanderers:home-stash:v1";

/** LocalStorage key for persisting the player's Pack across sessions. */
export const PACK_STORAGE_KEY = "the-wanderers:pack:v1";

/** LocalStorage key for persisting the player's Weapons & socketed Gems across Haven returns and refreshes. */
export const ARSENAL_STORAGE_KEY = "the-wanderers:arsenal:v1";

/** Biome affinity tag used when rolling biome-weighted loot in the Wilds. */
export type LootBiomeTag = "ember" | "frost" | "verdant" | "any";

/**
 * Curated Moonlighter-inspired catalog of Wilds treasures, crafting supplies,
 * and field consumables that travel home in the player's Pack and can be stored
 * in Haven Town's Storage Chest.
 */
export const WILDS_LOOT_CATALOG: readonly BackpackItemDefinition[] = [
  // ── VALUABLES (High-value treasures to haul back & stash) ───────────────
  {
    baseValue: 120,
    category: "valuable",
    color: "#f59e0b",
    description:
      "A miniature sun-forged figurine humming with warm ancient light. Merchants in Haven Town pay top coin for it.",
    id: "sunstone-idol",
    loreNote: "Carved before the Caldera split the sky.",
    maxStack: 10,
    name: "Sunstone Idol",
    rarity: "relic",
    sellable: true,
    tags: ["treasure", "ancient", "ember"],
  },
  {
    baseValue: 85,
    category: "valuable",
    color: "#a855f7",
    description:
      "An ornate brass compass whose needle always points toward the nearest Haven portal.",
    id: "gilded-compass",
    loreNote: "Prized by veteran explorers who refuse to get lost.",
    maxStack: 10,
    name: "Gilded Wayfinder",
    rarity: "epic",
    sellable: true,
    tags: ["treasure", "relic", "any"],
  },
  {
    baseValue: 55,
    category: "valuable",
    color: "#ea580c",
    description:
      "Translucent volcano resin holding a tiny flickering spark inside.",
    id: "ember-amber",
    loreNote: "Warm to the touch even in winter.",
    maxStack: 20,
    name: "Ember-Trapped Amber",
    rarity: "rare",
    sellable: true,
    tags: ["treasure", "gem", "ember"],
  },
  {
    baseValue: 55,
    category: "valuable",
    color: "#0ea5e9",
    description:
      "A faceted shard of eternal ice that splits torchlight into seven cold rainbows.",
    id: "frostglass-prism",
    loreNote: "Never melts inside a leather satchel.",
    maxStack: 20,
    name: "Frostglass Prism",
    rarity: "rare",
    sellable: true,
    tags: ["treasure", "gem", "frost"],
  },
  {
    baseValue: 50,
    category: "valuable",
    color: "#16a34a",
    description:
      "A polished jade beetle shell prized by collectors for its emerald sheen.",
    id: "moss-jade-scarab",
    loreNote: "Found curled beneath ancient Mossroot bark.",
    maxStack: 20,
    name: "Moss-Jade Scarab",
    rarity: "rare",
    sellable: true,
    tags: ["treasure", "curio", "verdant"],
  },
  {
    baseValue: 30,
    category: "valuable",
    color: "#eab308",
    description:
      "A knotted velvet sack heavy with stamped coins from a forgotten expedition.",
    id: "ancient-coin-pouch",
    maxStack: 50,
    name: "Tarnished Coin Pouch",
    rarity: "uncommon",
    sellable: true,
    tags: ["treasure", "coins", "any"],
  },
  {
    baseValue: 18,
    category: "valuable",
    color: "#94a3b8",
    description:
      "A painted ceramic mask fragment dropped by wandering Wilds constructs.",
    id: "porcelain-mask-shard",
    maxStack: 50,
    name: "Porcelain Mask Shard",
    rarity: "common",
    sellable: true,
    tags: ["treasure", "curio", "any"],
  },

  // ── INGREDIENTS & SUPPLIES (Stackable crafting & town materials) ────────
  {
    baseValue: 22,
    category: "ingredient",
    color: "#dc2626",
    description:
      "Dense volcanic iron veined with glowing embers. Ideal for forging.",
    id: "cinder-ore",
    maxStack: 99,
    name: "Cinder Iron Ore",
    rarity: "uncommon",
    sellable: true,
    tags: ["supply", "ore", "ember"],
  },
  {
    baseValue: 24,
    category: "ingredient",
    color: "#38bdf8",
    description:
      "Crystalline frost mineral chipped from the spires of Frostspire Reach.",
    id: "glacial-crystal",
    maxStack: 99,
    name: "Glacial Shard",
    rarity: "uncommon",
    sellable: true,
    tags: ["supply", "crystal", "frost"],
  },
  {
    baseValue: 14,
    category: "ingredient",
    color: "#22c55e",
    description:
      "Bioluminescent mushroom spores gathered from mossy hollow trunks.",
    id: "glowcap-spore",
    maxStack: 99,
    name: "Glowcap Spores",
    rarity: "common",
    sellable: true,
    tags: ["supply", "herb", "verdant"],
  },
  {
    baseValue: 12,
    category: "ingredient",
    color: "#b45309",
    description:
      "Seasoned dark-grain timber sturdy enough for town stalls and shields.",
    id: "ironwood-timber",
    maxStack: 99,
    name: "Ironwood Plank",
    rarity: "common",
    sellable: true,
    tags: ["supply", "wood", "verdant", "any"],
  },
  {
    baseValue: 38,
    category: "ingredient",
    color: "#818cf8",
    description:
      "Silvery gossamer thread spun by nocturnal moths near the glacial lake.",
    id: "weaver-silk",
    maxStack: 99,
    name: "Moonweaver Thread",
    rarity: "rare",
    sellable: true,
    tags: ["supply", "cloth", "frost", "any"],
  },
  {
    baseValue: 15,
    category: "ingredient",
    color: "#78716c",
    description:
      "A razor-sharp fang snapped off during a skirmish in the Wilds.",
    id: "monster-fang",
    maxStack: 99,
    name: "Jagged Beast Fang",
    rarity: "common",
    sellable: true,
    tags: ["supply", "monster", "any"],
  },

  // ── CONSUMABLES (Usable in the Wilds or stashed at home for future runs) ─
  {
    baseValue: 16,
    category: "consumable",
    color: "#f97316",
    consumeOnUse: true,
    description:
      "Savory trail rations cured over cedar coals. Restores 35 HP when eaten.",
    effects: [{ healthAmount: 35, kind: "restore" }],
    id: "hearth-jerky",
    maxStack: 20,
    name: "Hearth-Spiced Jerky",
    rarity: "common",
    sellable: true,
    tags: ["food", "supply", "any"],
  },
  {
    baseValue: 25,
    category: "consumable",
    color: "#3b82f6",
    consumeOnUse: true,
    description:
      "A chilled botanical draught that refreshes spirit energy. Restores 45 MP.",
    effects: [{ kind: "restore", manaAmount: 45 }],
    id: "bluebell-tonic",
    maxStack: 20,
    name: "Bluebell Mana Tonic",
    rarity: "uncommon",
    sellable: true,
    tags: ["potion", "supply", "frost", "any"],
  },
  {
    baseValue: 48,
    category: "consumable",
    color: "#ec4899",
    consumeOnUse: true,
    description:
      "A gleaming ruby flask brewed from wild sunberries. Restores 60 HP and 35 MP.",
    effects: [{ healthAmount: 60, kind: "restore", manaAmount: 35 }],
    id: "sunberry-elixir",
    maxStack: 10,
    name: "Sunberry Field Elixir",
    rarity: "rare",
    sellable: true,
    tags: ["potion", "elixir", "any"],
  },
];

/** Fast lookup map of every curated Wilds loot item by id. */
export const WILDS_LOOT_BY_ID: Readonly<
  Record<string, BackpackItemDefinition>
> = Object.fromEntries(WILDS_LOOT_CATALOG.map((item) => [item.id, item]));

/** Summary of everything currently carried in a container (Pack or Chest). */
export interface ContainerHaulSummary {
  capacity: number;
  itemCount: number;
  stackCount: number;
  topStacks: BackpackStack[];
  totalValue: number;
}

/** Result returned when transferring a stack between Pack and Home Chest. */
export interface ContainerTransferResult {
  movedQuantity: number;
  ok: boolean;
  reason?: string;
  source: BackpackState;
  target: BackpackState;
}

/** Result returned by `depositAllToStash`. */
export interface DepositAllResult {
  backpack: BackpackState;
  depositedItems: number;
  depositedStacks: number;
  remainingStacks: number;
  stash: BackpackState;
}

let lootPickupNonce = 0;

/**
 * Creates a fresh empty Haven Town storage chest (`24` slots).
 * @param capacity - Slot count (defaults to `HOME_STASH_CAPACITY`)
 * @returns Empty storage chest container state
 */
export function createEmptyHomeStash(
  capacity: number = HOME_STASH_CAPACITY,
): BackpackState {
  return createEmptyBackpack(capacity);
}

/**
 * Picks a random curated Wilds treasure, supply, or consumable, optionally
 * weighted toward a biome (`ember`, `frost`, `verdant`) or filtered by category.
 * @param options - Optional biome preference, category filter, and RNG function
 * @returns Chosen `BackpackItemDefinition`
 */
export function pickRandomWildsLoot(options?: {
  biome?: LootBiomeTag;
  category?: BackpackItemCategory;
  rng?: () => number;
}): BackpackItemDefinition {
  const rng = options?.rng ?? Math.random;
  const category = options?.category;
  const biome = options?.biome ?? "any";

  const categoryPool = category
    ? WILDS_LOOT_CATALOG.filter((item) => item.category === category)
    : WILDS_LOOT_CATALOG;

  const basePool = categoryPool.length > 0 ? categoryPool : WILDS_LOOT_CATALOG;

  // Give biome-matched items 2x weight so each Wilds wedge feels distinct
  const weighted: BackpackItemDefinition[] = [];
  for (const item of basePool) {
    weighted.push(item);
    if (biome !== "any" && item.tags?.includes(biome)) {
      weighted.push(item);
      weighted.push(item);
    }
  }

  const idx = Math.floor(
    Math.min(0.999999, Math.max(0, rng())) * weighted.length,
  );
  const chosen = weighted[idx] ?? WILDS_LOOT_CATALOG[0];
  if (!chosen) {
    throw new Error("WILDS_LOOT_CATALOG must contain at least one item.");
  }
  return chosen;
}

/** Curated spawn points for scattered Wilds treasure caches & supply bundles across Acts 1–3 (Sanctum entry stays clear). */
const WILDS_LOOT_SPAWN_POINTS: ReadonlyArray<{
  biome: LootBiomeTag;
  preferredCategory?: BackpackItemCategory;
  point: GridPoint;
  quantity: number;
}> = [
  // Act 1 · Mossroot Hollow (Earth, x ∈ [-224, -76])
  {
    biome: "verdant",
    point: { x: -214, y: 14.5 },
    preferredCategory: "ingredient",
    quantity: 2,
  },
  {
    biome: "verdant",
    point: { x: -187, y: -5.5 },
    preferredCategory: "valuable",
    quantity: 1,
  },
  {
    biome: "verdant",
    point: { x: -162, y: 14.0 },
    preferredCategory: "consumable",
    quantity: 1,
  },
  { biome: "verdant", point: { x: -115, y: -14.5 }, quantity: 1 },
  // Act 2 · Frostspire Reach (Frost, x ∈ [-76, 72])
  {
    biome: "frost",
    point: { x: -66, y: 14.5 },
    preferredCategory: "ingredient",
    quantity: 2,
  },
  {
    biome: "frost",
    point: { x: -39, y: -5.5 },
    preferredCategory: "valuable",
    quantity: 1,
  },
  {
    biome: "frost",
    point: { x: -7, y: -12.5 },
    preferredCategory: "consumable",
    quantity: 1,
  },
  { biome: "frost", point: { x: 40, y: -14.5 }, quantity: 2 },
  // Act 3 · Ember Caldera (Fire, x ∈ [72, 228])
  {
    biome: "ember",
    point: { x: 85, y: -14.5 },
    preferredCategory: "ingredient",
    quantity: 2,
  },
  {
    biome: "ember",
    point: { x: 109, y: 6.5 },
    preferredCategory: "valuable",
    quantity: 1,
  },
  {
    biome: "ember",
    point: { x: 135, y: -14.5 },
    preferredCategory: "consumable",
    quantity: 1,
  },
  { biome: "ember", point: { x: 186, y: 15.5 }, quantity: 2 },
];

/**
 * Generates initial scattered Wilds loot pickups across all three biomes so
 * players always discover a varied mix of treasures, supplies, and consumables.
 * @param rng - Optional deterministic RNG for tests
 * @returns Initial list of world loot pickups
 */
export function createWildsInitialLootPickups(
  rng: () => number = Math.random,
): WorldLootPickup[] {
  let prevId: string | null = null;
  return WILDS_LOOT_SPAWN_POINTS.map((spot, index) => {
    let definition = pickRandomWildsLoot({
      biome: spot.biome,
      category: spot.preferredCategory,
      rng,
    });
    if (definition.id === prevId) {
      definition = pickRandomWildsLoot({
        biome: spot.biome,
        category: spot.preferredCategory,
        rng,
      });
    }
    prevId = definition.id;
    const qty =
      definition.category === "valuable" && definition.rarity === "relic"
        ? 1
        : spot.quantity;
    return {
      definition,
      id: `wilds-loot-init-${index + 1}-${definition.id}`,
      point: { ...spot.point },
      quantity: qty,
    };
  });
}

/**
 * Maps a Wilds world position along the linear West → East gauntlet to its biome loot tag.
 * @param point - World position
 * @returns Biome tag for weighted enemy loot drops
 */
export function getLootBiomeAtPoint(point: GridPoint): LootBiomeTag {
  if (point.x <= -224 || point.x >= 228) return "any";
  if (point.x < -76) return "verdant";
  if (point.x < 72) return "frost";
  return "ember";
}

/**
 * Spawns a single physical `WorldLootPickup` into `gameplay.lootPickups` at
 * `point` (works in both Haven Town and the Wilds).
 * @param gameplay - Current gameplay state
 * @param itemOrId - Either a `BackpackItemDefinition` or a curated catalog id
 * @param point - World coordinates where the pickup drops
 * @param quantity - Stack quantity (clamped to `>= 1`)
 * @param resolvePoint - Optional collision resolver snapping the spawn out of walls
 * @returns Updated gameplay state with the new pickup appended
 */
export function spawnWorldLootPickup(
  gameplay: GameplayState,
  itemOrId: BackpackItemDefinition | string,
  point: GridPoint,
  quantity = 1,
  resolvePoint?: (point: GridPoint) => GridPoint,
): GameplayState {
  const definition =
    typeof itemOrId === "string" ? WILDS_LOOT_BY_ID[itemOrId] : itemOrId;
  if (!definition) return gameplay;
  const qty = Math.max(1, Math.floor(quantity));
  const resolved = resolvePoint ? resolvePoint(point) : point;
  lootPickupNonce += 1;
  const pickup: WorldLootPickup = {
    definition,
    id: `loot-${definition.id}-${lootPickupNonce}`,
    point: { x: resolved.x, y: resolved.y },
    quantity: qty,
  };
  return {
    ...gameplay,
    lootPickups: [...(gameplay.lootPickups ?? []), pickup],
  };
}

/**
 * Spawns a ring/scatter of `count` random Wilds treasures or supplies around
 * `origin` (great for Admin town testing or boss loot showers).
 * @param gameplay - Current gameplay state
 * @param origin - Center point to scatter drops around
 * @param count - Number of drops to spawn
 * @param options - Optional category/biome filter, `resolvePoint` snapper, and RNG
 * @returns Updated gameplay state and list of spawned item names
 */
export function spawnRandomLootBundle(
  gameplay: GameplayState,
  origin: GridPoint,
  count = 1,
  options?: {
    biome?: LootBiomeTag;
    category?: BackpackItemCategory;
    radius?: number;
    resolvePoint?: (point: GridPoint) => GridPoint;
    rng?: () => number;
  },
): { gameplay: GameplayState; spawned: BackpackItemDefinition[] } {
  const rng = options?.rng ?? Math.random;
  const safeCount = Math.max(1, Math.min(20, Math.floor(count)));
  const radius = options?.radius ?? 1.85;
  let next = gameplay;
  const spawned: BackpackItemDefinition[] = [];

  for (let i = 0; i < safeCount; i += 1) {
    const def = pickRandomWildsLoot({
      biome: options?.biome,
      category: options?.category,
      rng,
    });
    const angle =
      safeCount === 1
        ? rng() * Math.PI * 2
        : (i / safeCount) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    const dist = safeCount === 1 ? radius : radius * (0.75 + rng() * 0.55);
    const dropPoint: GridPoint = {
      x: origin.x + Math.cos(angle) * dist,
      y: origin.y + Math.sin(angle) * dist,
    };
    const qty =
      def.category === "ingredient" ? Math.max(1, Math.ceil(rng() * 3)) : 1;
    next = spawnWorldLootPickup(
      next,
      def,
      dropPoint,
      qty,
      options?.resolvePoint,
    );
    spawned.push(def);
  }

  return { gameplay: next, spawned };
}

/** Reach radius (world units) for highlighting and collecting treasures, supplies, and consumables with `[G]`. */
export const WORLD_LOOT_INTERACT_RADIUS = 2.6;

/** Result of attempting to collect a nearby world loot pickup via `[G]`. */
export interface CollectWorldLootResult {
  collected: boolean;
  events: GameplayEvent[];
  gameplay: GameplayState;
  lootId?: string;
  remaining: number;
}

/**
 * Collects the nearest (or explicitly targeted) treasure, supply, or consumable
 * world pickup within `radius` into the player's Pack. Never mutates state when
 * nothing is in range or the run is not controllable. When the Pack is full,
 * leaves the pickup on the ground and posts a `Pack Full` toast.
 * @param gameplay - Active gameplay state
 * @param position - Current player world position
 * @param radius - Interaction reach radius (defaults to `WORLD_LOOT_INTERACT_RADIUS`)
 * @param preferredLootId - Optional pickup ID to prioritize when clicked from the `[G]` bar
 * @returns Updated gameplay state, events, and collection status
 */
export function collectNearestWorldLoot(
  gameplay: GameplayState,
  position: GridPoint,
  radius: number = WORLD_LOOT_INTERACT_RADIUS,
  preferredLootId?: string,
): CollectWorldLootResult {
  if (!isRunControllable(gameplay.runStatus)) {
    return { collected: false, events: [], gameplay, remaining: 0 };
  }
  const pickups = gameplay.lootPickups ?? [];
  if (pickups.length === 0) {
    return { collected: false, events: [], gameplay, remaining: 0 };
  }

  let target: WorldLootPickup | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const loot of pickups) {
    const dist = Math.hypot(
      loot.point.x - position.x,
      loot.point.y - position.y,
    );
    if (dist > radius) continue;
    if (preferredLootId && loot.id === preferredLootId) {
      target = loot;
      break;
    }
    if (dist < bestDist) {
      bestDist = dist;
      target = loot;
    }
  }

  if (!target) {
    return { collected: false, events: [], gameplay, remaining: 0 };
  }

  const nextEffectId = gameplay.nextEffectId + 1;
  const added = addItemToBackpack(
    getBackpackState(gameplay),
    target.definition,
    target.quantity,
    target.instanceData,
  );
  const accent = target.definition.color ?? "#f59e0b";

  if (added.added === 0) {
    return {
      collected: false,
      events: [],
      gameplay: {
        ...gameplay,
        nextEffectId,
        toast: {
          accentColor: "#f59e0b",
          body: "Your Pack is full! Open Pack [B] or return to Haven Town to store items in your chest.",
          id: `pack-full:${target.id}:${nextEffectId}`,
          remainingSeconds: 3,
          target: { page: "Pack" },
          title: "Pack Full",
        },
      },
      lootId: target.id,
      remaining: added.remaining,
    };
  }

  const qtyLabel = added.added > 1 ? ` ×${added.added}` : "";
  const categoryLabel = getPackLootCategoryLabel(target.definition.category);
  const destinationNote = getPackLootDestinationNote(
    target.definition.category,
  );
  const remainingLootPickups: WorldLootPickup[] = [];
  for (const loot of pickups) {
    if (loot.id !== target.id) {
      remainingLootPickups.push(loot);
      continue;
    }
    if (added.remaining > 0) {
      remainingLootPickups.push({
        ...loot,
        quantity: added.remaining,
      });
    }
  }

  return {
    collected: true,
    events: ["pickup"],
    gameplay: {
      ...gameplay,
      backpack: added.backpack,
      floatingTexts: [
        ...gameplay.floatingTexts,
        {
          color: accent,
          durationSeconds: 0.95,
          emphasis: "normal",
          id: `loot-ft-${nextEffectId}`,
          point: { x: target.point.x, y: target.point.y + 0.35 },
          remainingSeconds: 0.95,
          text: `+${target.definition.name}${qtyLabel} (${categoryLabel})`,
        },
      ],
      lootPickups: remainingLootPickups,
      nextEffectId,
      toast: {
        accentColor: accent,
        body: `${target.definition.description} ${destinationNote}`,
        id: `pack:${target.id}:${nextEffectId}`,
        remainingSeconds: 3.6,
        target: {
          itemId: target.definition.id,
          page: "Pack",
        },
        title: `${categoryLabel} · ${target.definition.name}${qtyLabel} → Pack`,
      },
    },
    lootId: target.id,
    remaining: added.remaining,
  };
}

/**
 * Computes a clean Moonlighter-style haul summary (total items, occupied slots,
 * estimated total gold value, and highest-value stacks) for a Pack or Chest.
 * @param container - Backpack or Home Chest state
 * @returns Aggregate haul summary
 */
export function summarizeBackpackHaul(
  container: BackpackState | undefined,
): ContainerHaulSummary {
  const bag = container ?? createEmptyBackpack();
  const occupied = bag.slots.filter(
    (slot): slot is BackpackStack => slot !== null,
  );
  let itemCount = 0;
  let totalValue = 0;
  for (const stack of occupied) {
    itemCount += stack.quantity;
    totalValue +=
      getItemSellPrice(stack.definition, stack.instanceData) * stack.quantity;
  }
  const topStacks = [...occupied].sort((a, b) => {
    const valA = getItemSellPrice(a.definition, a.instanceData) * a.quantity;
    const valB = getItemSellPrice(b.definition, b.instanceData) * b.quantity;
    return valB - valA;
  });

  return {
    capacity: bag.capacity,
    itemCount,
    stackCount: occupied.length,
    topStacks,
    totalValue,
  };
}

/**
 * Moves a stack (or partial quantity) from `source` container slot into `target`
 * container, merging cleanly into compatible stacks and leaving any overflow
 * behind in `source`.
 * @param source - Origin container (e.g. Pack)
 * @param target - Destination container (e.g. Haven Storage Chest)
 * @param slotIndex - Slot index in `source`
 * @param quantity - Optional quantity to transfer (defaults to entire stack)
 * @returns Updated containers and transferred quantity
 */
export function transferSlotBetweenContainers(
  source: BackpackState,
  target: BackpackState,
  slotIndex: number,
  quantity?: number,
): ContainerTransferResult {
  const slot = source.slots[slotIndex];
  if (!slot) {
    return {
      movedQuantity: 0,
      ok: false,
      reason: "That slot is empty.",
      source,
      target,
    };
  }
  const requested =
    quantity === undefined
      ? slot.quantity
      : Math.max(1, Math.min(slot.quantity, Math.floor(quantity)));

  const added = addItemToBackpack(
    target,
    slot.definition,
    requested,
    slot.instanceData,
  );
  if (added.added <= 0) {
    return {
      movedQuantity: 0,
      ok: false,
      reason: "Destination container is full.",
      source,
      target,
    };
  }

  const removed = removeFromBackpackSlot(source, slotIndex, added.added);
  return {
    movedQuantity: added.added,
    ok: true,
    source: removed.backpack,
    target: added.backpack,
  };
}

/**
 * One-click Moonlighter QoL helper: stores every stack from the player's Pack
 * into the Haven Town Storage Chest until the Pack is empty or the Chest fills.
 * @param backpack - Player's Pack
 * @param stash - Haven Town Storage Chest
 * @returns Updated Pack & Chest along with transfer counts
 */
export function depositAllToStash(
  backpack: BackpackState,
  stash: BackpackState,
): DepositAllResult {
  let nextPack = backpack;
  let nextStash = stash;
  let depositedItems = 0;
  let depositedStacks = 0;

  for (let i = 0; i < nextPack.slots.length; i += 1) {
    const slot = nextPack.slots[i];
    if (!slot) continue;
    const res = transferSlotBetweenContainers(nextPack, nextStash, i);
    if (res.ok && res.movedQuantity > 0) {
      nextPack = res.source;
      nextStash = res.target;
      depositedItems += res.movedQuantity;
      depositedStacks += 1;
    }
  }

  const remainingStacks = nextPack.slots.filter((s) => s !== null).length;
  return {
    backpack: nextPack,
    depositedItems,
    depositedStacks,
    remainingStacks,
    stash: nextStash,
  };
}

/**
 * Quick-stack helper: moves stacks from the player's Pack into the Haven
 * Storage Chest ONLY when an item with the same `itemId` already lives in the
 * Chest (classic Stardew/Terraria "Stack to Nearby" QoL).
 * @param backpack - Player's Pack
 * @param stash - Haven Town Storage Chest
 * @returns Updated containers and transfer counts
 */
export function autoStackToStash(
  backpack: BackpackState,
  stash: BackpackState,
): DepositAllResult {
  const existingIds = new Set(
    stash.slots
      .filter((slot): slot is BackpackStack => slot !== null)
      .map((slot) => slot.itemId),
  );
  if (existingIds.size === 0) {
    return {
      backpack,
      depositedItems: 0,
      depositedStacks: 0,
      remainingStacks: backpack.slots.filter((s) => s !== null).length,
      stash,
    };
  }

  let nextPack = backpack;
  let nextStash = stash;
  let depositedItems = 0;
  let depositedStacks = 0;

  for (let i = 0; i < nextPack.slots.length; i += 1) {
    const slot = nextPack.slots[i];
    if (!slot || !existingIds.has(slot.itemId)) continue;
    const res = transferSlotBetweenContainers(nextPack, nextStash, i);
    if (res.ok && res.movedQuantity > 0) {
      nextPack = res.source;
      nextStash = res.target;
      depositedItems += res.movedQuantity;
      depositedStacks += 1;
    }
  }

  const remainingStacks = nextPack.slots.filter((s) => s !== null).length;
  return {
    backpack: nextPack,
    depositedItems,
    depositedStacks,
    remainingStacks,
    stash: nextStash,
  };
}

/**
 * Moves as many stacks as fit from the Haven Storage Chest back into the
 * player's Pack.
 * @param backpack - Player's Pack
 * @param stash - Haven Town Storage Chest
 * @returns Updated containers and transfer counts
 */
export function withdrawAllFromStash(
  backpack: BackpackState,
  stash: BackpackState,
): DepositAllResult {
  let nextPack = backpack;
  let nextStash = stash;
  let movedItems = 0;
  let movedStacks = 0;

  for (let i = 0; i < nextStash.slots.length; i += 1) {
    const slot = nextStash.slots[i];
    if (!slot) continue;
    const res = transferSlotBetweenContainers(nextStash, nextPack, i);
    if (res.ok && res.movedQuantity > 0) {
      nextStash = res.source;
      nextPack = res.target;
      movedItems += res.movedQuantity;
      movedStacks += 1;
    }
  }

  const remainingStacks = nextStash.slots.filter((s) => s !== null).length;
  return {
    backpack: nextPack,
    depositedItems: movedItems,
    depositedStacks: movedStacks,
    remainingStacks,
    stash: nextStash,
  };
}

/**
 * Persists a container (`BackpackState` or Home Chest) to browser `localStorage`.
 * Safely no-ops in non-browser environments or when storage is unavailable.
 * @param storageKey - Storage key
 * @param container - Container state to persist
 */
export function saveContainerToStorage(
  storageKey: string,
  container: BackpackState,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(container));
  } catch {
    // Ignore quota or privacy mode errors
  }
}

/**
 * Loads a previously persisted container (`BackpackState` or Home Chest) from
 * `localStorage`, falling back to a fresh empty container if missing or invalid.
 * @param storageKey - Storage key
 * @param fallbackCapacity - Slot count when creating a fresh container
 * @returns Hydrated container state
 */
export function loadContainerFromStorage(
  storageKey: string,
  fallbackCapacity: number,
): BackpackState {
  if (typeof window === "undefined") {
    return createEmptyBackpack(fallbackCapacity);
  }
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return createEmptyBackpack(fallbackCapacity);
    const parsed = JSON.parse(raw) as Partial<BackpackState>;
    if (!Array.isArray(parsed.slots)) {
      return createEmptyBackpack(fallbackCapacity);
    }
    const capacity = Math.max(
      fallbackCapacity,
      typeof parsed.capacity === "number"
        ? Math.floor(parsed.capacity)
        : fallbackCapacity,
    );
    const slots: Array<BackpackStack | null> = Array.from(
      { length: capacity },
      (_, idx) => {
        const entry = parsed.slots?.[idx];
        if (
          !entry ||
          typeof entry.itemId !== "string" ||
          typeof entry.quantity !== "number" ||
          !entry.definition ||
          typeof entry.definition.name !== "string"
        ) {
          return null;
        }
        return {
          definition: entry.definition,
          instanceData: entry.instanceData,
          itemId: entry.itemId,
          quantity: Math.max(1, Math.floor(entry.quantity)),
          slotIndex: idx,
        };
      },
    );
    return {
      capacity,
      maxWeight: parsed.maxWeight,
      slots,
    };
  } catch {
    return createEmptyBackpack(fallbackCapacity);
  }
}

/**
 * Convenience helper to summarize the Pack directly from `GameplayState`.
 * @param gameplay - Live gameplay state
 * @returns Haul summary for `gameplay.backpack`
 */
export function getGameplayHaulSummary(
  gameplay: GameplayState,
): ContainerHaulSummary {
  return summarizeBackpackHaul(getBackpackState(gameplay));
}

/**
 * Persists the player's equipped `WeaponArsenalState` (weapons & socketed gems)
 * to `localStorage` so gear survives returning to Haven Town and browser reloads.
 * @param arsenal - Weapon arsenal state to persist
 */
export function saveWeaponArsenalToStorage(
  arsenal: WeaponArsenalState | undefined,
): void {
  if (typeof window === "undefined") return;
  try {
    if (!arsenal) {
      window.localStorage.removeItem(ARSENAL_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(ARSENAL_STORAGE_KEY, JSON.stringify(arsenal));
  } catch {
    // Ignore quota or privacy mode errors
  }
}

/**
 * Loads and validates a previously saved `WeaponArsenalState` from `localStorage`,
 * returning `undefined` when nothing valid has been saved yet.
 * @returns Validated `WeaponArsenalState` or `undefined`
 */
export function loadWeaponArsenalFromStorage(): WeaponArsenalState | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = window.localStorage.getItem(ARSENAL_STORAGE_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Partial<WeaponArsenalState>;
    if (!Array.isArray(parsed.weapons) || parsed.weapons.length === 0) {
      return undefined;
    }
    const validWeapons: WeaponInstance[] = [];
    for (const w of parsed.weapons) {
      if (!w || typeof w.baseId !== "string" || !getWeaponBaseById(w.baseId)) {
        continue;
      }
      const rawSockets = Array.isArray(w.sockets) ? w.sockets : [];
      const normalizeSocket = (idx: 0 | 1 | 2) => {
        const entry = rawSockets[idx];
        if (
          !entry ||
          typeof entry.gemId !== "string" ||
          !getWeaponGemById(entry.gemId)
        ) {
          return null;
        }
        return {
          gemId: entry.gemId,
          instanceId:
            typeof entry.instanceId === "string"
              ? entry.instanceId
              : `gem-${idx + 1}`,
        };
      };
      validWeapons.push({
        ...w,
        sockets: [normalizeSocket(0), normalizeSocket(1), normalizeSocket(2)],
      });
    }
    if (validWeapons.length === 0) return undefined;
    return {
      gemPouch: [],
      nextInstanceId:
        typeof parsed.nextInstanceId === "number"
          ? Math.max(2, Math.floor(parsed.nextInstanceId))
          : validWeapons.length + 2,
      weapons: validWeapons,
    };
  } catch {
    return undefined;
  }
}

/** Roll once per enemy, independently of the killing weapon, frame rate or order of kills. */
export function rollWildsSpoils(
  seed: number,
  enemyId: string,
  point: GridPoint,
  isBoss: boolean,
  isAlpha: boolean,
  resolve: (p: GridPoint) => GridPoint,
): WorldLootPickup[] {
  const rng = createSeededRng(seed ^ hashSeedString(enemyId));
  if (!isBoss && !isAlpha && rng() >= 0.28) return [];
  const biome = getLootBiomeAtPoint(point);
  const angle = rng() * Math.PI * 2;
  return Array.from({ length: isBoss ? 2 : 1 }, (_, i) => {
    const definition = pickRandomWildsLoot({ biome, rng });
    const distance = isBoss ? 0.9 : 0.35;
    return {
      definition,
      id: `enemy-drop-${enemyId}-${i}`,
      point: resolve({
        x: point.x + Math.cos(angle + i * Math.PI) * distance,
        y: point.y + Math.sin(angle + i * Math.PI) * distance,
      }),
      quantity: definition.category === "ingredient" ? 2 : 1,
    };
  });
}
