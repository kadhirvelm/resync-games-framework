import type { GameplayState } from "../gameplayTypes";
import {
  type BackpackExchangeSpec,
  type BackpackInstanceData,
  type BackpackItemCategory,
  type BackpackItemDefinition,
  type BackpackItemRarity,
  type BackpackItemRequirement,
  type BackpackStack,
  type BackpackState,
  DEFAULT_BACKPACK_CAPACITY,
  DEFAULT_ITEM_MAX_STACK,
  ITEM_QUALITY_MULTIPLIERS,
} from "./types";

const CATEGORY_SORT_ORDER: Record<BackpackItemCategory, number> = {
  consumable: 2,
  gem: 5,
  ingredient: 3,
  key: 1,
  misc: 6,
  quest: 0,
  valuable: 4,
};

const RARITY_SORT_ORDER: Record<BackpackItemRarity, number> = {
  common: 4,
  epic: 1,
  rare: 2,
  relic: 0,
  uncommon: 3,
};

/** Result returned when adding items to a backpack. */
export interface AddBackpackItemResult {
  added: number;
  backpack: BackpackState;
  ok: boolean;
  remaining: number;
}

/** Result returned when removing items matching a requirement. */
export interface RemoveBackpackItemResult {
  backpack: BackpackState;
  missing: number;
  ok: boolean;
  removed: number;
}

/** Result returned when removing from a specific backpack slot. */
export interface RemoveBackpackSlotResult {
  backpack: BackpackState;
  ok: boolean;
  removedItem: BackpackItemDefinition | null;
  removedQuantity: number;
}

/** Result returned by an atomic multi-item exchange (crafting, quest turn-in, barter). */
export interface BackpackExchangeResult {
  backpack: BackpackState;
  missingRequirements: BackpackItemRequirement[];
  ok: boolean;
  reason?: string;
}

/** Result returned when activating a consumable/usable backpack slot. */
export interface UseBackpackSlotResult {
  customActions: Array<{ actionTag: string; data?: Record<string, unknown> }>;
  fullHeal: boolean;
  gameplay: GameplayState;
  healAmount: number;
  manaAmount: number;
  ok: boolean;
  reason?: string;
  usedItem: BackpackItemDefinition | null;
}

/** Compartment identifier separating the Pack into four primary sections (+ optional Other). */
export type BackpackSectionId =
  "consumables" | "gems" | "materials" | "other" | "treasures";

/** One rendered compartment inside the Pack modal. */
export interface BackpackSectionGroup {
  entries: Array<{ slotIndex: number; stack: BackpackStack }>;
  id: BackpackSectionId;
  label: string;
}

/**
 * Separates occupied backpack slots into the four core compartments:
 * Consumables, Materials, Treasures, and Gems (plus an optional `Other`
 * group only when quest, key, or misc items are present).
 * @param backpack - Player's backpack state
 * @returns Ordered list of section groups
 */
export function groupBackpackIntoSections(
  backpack: BackpackState,
): BackpackSectionGroup[] {
  const consumables: Array<{ slotIndex: number; stack: BackpackStack }> = [];
  const materials: Array<{ slotIndex: number; stack: BackpackStack }> = [];
  const treasures: Array<{ slotIndex: number; stack: BackpackStack }> = [];
  const gems: Array<{ slotIndex: number; stack: BackpackStack }> = [];
  const other: Array<{ slotIndex: number; stack: BackpackStack }> = [];

  for (let slotIndex = 0; slotIndex < backpack.slots.length; slotIndex += 1) {
    const stack = backpack.slots[slotIndex];
    if (!stack) continue;
    const entry = { slotIndex, stack };
    switch (stack.definition.category) {
      case "consumable":
        consumables.push(entry);
        break;
      case "ingredient":
        materials.push(entry);
        break;
      case "valuable":
        treasures.push(entry);
        break;
      case "gem":
        gems.push(entry);
        break;
      default:
        other.push(entry);
        break;
    }
  }

  const sections: BackpackSectionGroup[] = [
    { entries: consumables, id: "consumables", label: "Consumables" },
    { entries: materials, id: "materials", label: "Materials" },
    { entries: treasures, id: "treasures", label: "Treasures" },
    { entries: gems, id: "gems", label: "Gems" },
  ];
  if (other.length > 0) {
    sections.push({ entries: other, id: "other", label: "Other" });
  }
  return sections;
}

/**
 * Creates a fresh empty backpack with fixed slot capacity.
 * @param capacity - Starting slot count (defaults to `12`)
 * @param maxWeight - Optional total weight cap
 * @returns Empty backpack state
 */
export function createEmptyBackpack(
  capacity: number = DEFAULT_BACKPACK_CAPACITY,
  maxWeight?: number,
): BackpackState {
  const safeCap = Math.max(1, Math.floor(capacity));
  return {
    capacity: safeCap,
    maxWeight,
    slots: Array.from({ length: safeCap }, () => null),
  };
}

/**
 * Resolves the effective backpack state from `GameplayState`, creating an empty default if omitted.
 */
export function getBackpackState(gameplay: GameplayState): BackpackState {
  return gameplay.backpack ?? createEmptyBackpack();
}

/**
 * Resolves the maximum stack size for an item definition.
 */
export function getItemMaxStack(definition: BackpackItemDefinition): number {
  if (
    definition.maxStack !== undefined &&
    Number.isFinite(definition.maxStack)
  ) {
    return Math.max(1, Math.floor(definition.maxStack));
  }
  if (definition.category === "quest" || definition.category === "key") {
    return 1;
  }
  return DEFAULT_ITEM_MAX_STACK;
}

/**
 * Returns whether an item is sellable to merchants under its definition flags.
 */
export function isItemSellable(definition: BackpackItemDefinition): boolean {
  if (definition.sellable !== undefined) return definition.sellable;
  if (definition.questBound) return false;
  if (definition.category === "quest" || definition.category === "key") {
    return false;
  }
  return (definition.baseValue ?? 0) > 0;
}

/**
 * Returns whether an item can be discarded/dropped by the player.
 */
export function isItemDroppable(definition: BackpackItemDefinition): boolean {
  if (definition.droppable !== undefined) return definition.droppable;
  if (definition.questBound) return false;
  if (definition.category === "quest" || definition.category === "key") {
    return false;
  }
  return true;
}

/**
 * Returns whether an item can be used in NPC barter costs.
 */
export function isItemTradable(definition: BackpackItemDefinition): boolean {
  if (definition.tradable !== undefined) return definition.tradable;
  return !definition.questBound;
}

/**
 * Computes the unit sell price for a backpack item, factoring in quality and merchant ratio.
 * @param definition - Item blueprint
 * @param instanceData - Optional per-stack instance data (quality override)
 * @param ratio - Merchant price multiplier (default `1`)
 * @returns Non-negative integer sell value (`0` if unsellable)
 */
export function getItemSellPrice(
  definition: BackpackItemDefinition,
  instanceData?: BackpackInstanceData,
  ratio = 1,
): number {
  if (!isItemSellable(definition)) return 0;
  const base = definition.baseValue ?? 0;
  if (base <= 0 || !Number.isFinite(base)) return 0;
  const quality = instanceData?.quality ?? definition.quality ?? "standard";
  const qualityMult = ITEM_QUALITY_MULTIPLIERS[quality] ?? 1;
  return Math.max(0, Math.floor(base * qualityMult * Math.max(0, ratio)));
}

/**
 * Deep-compares two optional `BackpackInstanceData` objects for stack merge compatibility.
 */
function instanceDataMatches(
  a: BackpackInstanceData | undefined,
  b: BackpackInstanceData | undefined,
): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  if (
    a.quality !== b.quality ||
    a.charges !== b.charges ||
    a.durability !== b.durability ||
    a.maxDurability !== b.maxDurability ||
    a.label !== b.label ||
    a.note !== b.note
  ) {
    return false;
  }
  const aKeys = Object.keys(a.custom ?? {});
  const bKeys = Object.keys(b.custom ?? {});
  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every((key) => a.custom?.[key] === b.custom?.[key]);
}

/**
 * Returns `true` when two stacks share the same `itemId` and identical `instanceData`.
 */
export function canStackMerge(
  a: Pick<BackpackStack, "instanceData" | "itemId">,
  b: Pick<BackpackStack, "instanceData" | "itemId">,
): boolean {
  return (
    a.itemId === b.itemId && instanceDataMatches(a.instanceData, b.instanceData)
  );
}

/**
 * Checks whether a stack satisfies a flexible `BackpackItemRequirement` matcher.
 * Supports matching by exact `itemId`, `tag`, and/or `category`.
 */
export function matchesItemRequirement(
  stack: BackpackStack,
  req: BackpackItemRequirement,
): boolean {
  if (req.itemId !== undefined && stack.itemId !== req.itemId) return false;
  if (
    req.category !== undefined &&
    stack.definition.category !== req.category
  ) {
    return false;
  }
  if (req.tag !== undefined) {
    const tags = stack.definition.tags;
    if (!tags?.includes(req.tag)) return false;
  }
  return true;
}

/**
 * Counts how many occupied slots are currently inside the backpack.
 */
export function getBackpackUsedSlots(backpack: BackpackState): number {
  let used = 0;
  for (const slot of backpack.slots) {
    if (slot) used += 1;
  }
  return used;
}

/**
 * Computes the total carry weight across all occupied slots in the backpack.
 */
export function getBackpackTotalWeight(backpack: BackpackState): number {
  let total = 0;
  for (const slot of backpack.slots) {
    if (!slot) continue;
    total += (slot.definition.weight ?? 0) * slot.quantity;
  }
  return total;
}

/**
 * Counts total quantity of an exact `itemId` across all stacks.
 */
export function countBackpackItem(
  backpack: BackpackState | undefined,
  itemId: string,
): number {
  if (!backpack) return 0;
  let total = 0;
  for (const slot of backpack.slots) {
    if (slot?.itemId === itemId) total += slot.quantity;
  }
  return total;
}

/**
 * Counts total quantity matching a flexible requirement (`itemId`, `tag`, and/or `category`).
 */
export function countBackpackByRequirement(
  backpack: BackpackState | undefined,
  req: BackpackItemRequirement,
): number {
  if (!backpack) return 0;
  let total = 0;
  for (const slot of backpack.slots) {
    if (!slot) continue;
    if (matchesItemRequirement(slot, req)) total += slot.quantity;
  }
  return total;
}

/**
 * Returns every occupied stack matching a requirement or predicate.
 */
export function findBackpackStacks(
  backpack: BackpackState | undefined,
  matcher: BackpackItemRequirement | ((stack: BackpackStack) => boolean),
): BackpackStack[] {
  if (!backpack) return [];
  const results: BackpackStack[] = [];
  for (const slot of backpack.slots) {
    if (!slot) continue;
    const matched =
      typeof matcher === "function"
        ? matcher(slot)
        : matchesItemRequirement(slot, matcher);
    if (matched) results.push(slot);
  }
  return results;
}

/**
 * Evaluates which requirements in `requirements` are missing from the backpack.
 */
export function findMissingBackpackRequirements(
  backpack: BackpackState | undefined,
  requirements: readonly BackpackItemRequirement[] | undefined,
): BackpackItemRequirement[] {
  if (!requirements || requirements.length === 0) return [];
  const missing: BackpackItemRequirement[] = [];
  for (const req of requirements) {
    const needed = Math.max(1, Math.floor(req.quantity ?? 1));
    if (countBackpackByRequirement(backpack, req) < needed) {
      missing.push(req);
    }
  }
  return missing;
}

/**
 * Returns `true` if the backpack satisfies every item requirement.
 */
export function hasBackpackItems(
  backpack: BackpackState | undefined,
  requirements: readonly BackpackItemRequirement[],
): boolean {
  return findMissingBackpackRequirements(backpack, requirements).length === 0;
}

/**
 * Formats a concise human-readable label for a `BackpackItemRequirement`.
 */
export function formatBackpackRequirement(
  req: BackpackItemRequirement,
): string {
  const qty = Math.max(1, Math.floor(req.quantity ?? 1));
  const prefix = qty > 1 ? `${qty}× ` : "";
  if (req.itemId) return `${prefix}${req.itemId}`;
  if (req.tag) return `${prefix}any #${req.tag}`;
  if (req.category) return `${prefix}any ${req.category}`;
  return `${prefix}item`;
}

/**
 * Adds up to `quantity` of an item into the backpack immutably.
 * Merges into existing compatible stacks first, then populates empty slots.
 * Honors `maxStack`, slot `capacity`, and optional `maxWeight`.
 */
export function addItemToBackpack(
  backpack: BackpackState,
  definition: BackpackItemDefinition,
  quantity = 1,
  instanceData?: BackpackInstanceData,
): AddBackpackItemResult {
  const requested = Math.floor(quantity);
  if (requested <= 0) {
    return { added: 0, backpack, ok: true, remaining: 0 };
  }

  const maxStack = getItemMaxStack(definition);
  const unitWeight = Math.max(0, definition.weight ?? 0);
  let budgetByWeight = requested;
  if (backpack.maxWeight !== undefined && unitWeight > 0) {
    const roomWeight = Math.max(
      0,
      backpack.maxWeight - getBackpackTotalWeight(backpack),
    );
    budgetByWeight = Math.min(requested, Math.floor(roomWeight / unitWeight));
  }

  let toAdd = budgetByWeight;
  let added = 0;
  const nextSlots = [...backpack.slots];
  const candidate = { instanceData, itemId: definition.id };

  // 1. Top up existing compatible stacks first.
  for (let i = 0; i < nextSlots.length && toAdd > 0; i += 1) {
    const slot = nextSlots[i];
    if (!slot || !canStackMerge(slot, candidate)) continue;
    const room = maxStack - slot.quantity;
    if (room <= 0) continue;
    const transfer = Math.min(room, toAdd);
    nextSlots[i] = { ...slot, quantity: slot.quantity + transfer };
    toAdd -= transfer;
    added += transfer;
  }

  // 2. Fill empty slots for any remainder.
  for (let i = 0; i < nextSlots.length && toAdd > 0; i += 1) {
    if (nextSlots[i] !== null) continue;
    const transfer = Math.min(maxStack, toAdd);
    nextSlots[i] = {
      definition,
      instanceData: instanceData ? { ...instanceData } : undefined,
      itemId: definition.id,
      quantity: transfer,
      slotIndex: i,
    };
    toAdd -= transfer;
    added += transfer;
  }

  const remaining = requested - added;
  return {
    added,
    backpack: added > 0 ? { ...backpack, slots: nextSlots } : backpack,
    ok: remaining === 0,
    remaining,
  };
}

/**
 * Removes items matching `req` from the backpack (from the end backward so partial stacks clear cleanly).
 * When `quantity` is insufficient, leaves the backpack unchanged and returns `ok: false`.
 */
export function removeItemFromBackpack(
  backpack: BackpackState,
  req: BackpackItemRequirement,
  quantityOverride?: number,
): RemoveBackpackItemResult {
  const needed = Math.max(1, Math.floor(quantityOverride ?? req.quantity ?? 1));
  const available = countBackpackByRequirement(backpack, req);
  if (available < needed) {
    return {
      backpack,
      missing: needed - available,
      ok: false,
      removed: 0,
    };
  }

  let left = needed;
  const nextSlots = [...backpack.slots];
  for (let i = nextSlots.length - 1; i >= 0 && left > 0; i -= 1) {
    const slot = nextSlots[i];
    if (!slot || !matchesItemRequirement(slot, req)) continue;
    if (slot.quantity <= left) {
      left -= slot.quantity;
      nextSlots[i] = null;
    } else {
      nextSlots[i] = { ...slot, quantity: slot.quantity - left };
      left = 0;
    }
  }

  return {
    backpack: { ...backpack, slots: nextSlots },
    missing: 0,
    ok: true,
    removed: needed,
  };
}

/**
 * Removes up to `quantity` items from a specific backpack slot index.
 */
export function removeFromBackpackSlot(
  backpack: BackpackState,
  slotIndex: number,
  quantity = 1,
): RemoveBackpackSlotResult {
  const slot = backpack.slots[slotIndex];
  const take = Math.floor(quantity);
  if (!slot || take <= 0) {
    return {
      backpack,
      ok: false,
      removedItem: null,
      removedQuantity: 0,
    };
  }

  const removedQuantity = Math.min(slot.quantity, take);
  const nextSlots = [...backpack.slots];
  if (removedQuantity >= slot.quantity) {
    nextSlots[slotIndex] = null;
  } else {
    nextSlots[slotIndex] = {
      ...slot,
      quantity: slot.quantity - removedQuantity,
    };
  }

  return {
    backpack: { ...backpack, slots: nextSlots },
    ok: true,
    removedItem: slot.definition,
    removedQuantity,
  };
}

/**
 * Moves a stack into an empty slot, merges compatible stacks, or swaps two slots.
 */
export function moveOrSwapBackpackSlots(
  backpack: BackpackState,
  fromSlot: number,
  toSlot: number,
): BackpackState {
  if (
    fromSlot === toSlot ||
    fromSlot < 0 ||
    toSlot < 0 ||
    fromSlot >= backpack.slots.length ||
    toSlot >= backpack.slots.length
  ) {
    return backpack;
  }
  const source = backpack.slots[fromSlot];
  if (!source) return backpack;
  const target = backpack.slots[toSlot];
  const nextSlots = [...backpack.slots];

  if (!target) {
    nextSlots[toSlot] = { ...source, slotIndex: toSlot };
    nextSlots[fromSlot] = null;
    return { ...backpack, slots: nextSlots };
  }

  if (canStackMerge(source, target)) {
    const maxStack = getItemMaxStack(target.definition);
    const room = maxStack - target.quantity;
    if (room > 0) {
      const moved = Math.min(room, source.quantity);
      nextSlots[toSlot] = { ...target, quantity: target.quantity + moved };
      nextSlots[fromSlot] =
        moved >= source.quantity
          ? null
          : { ...source, quantity: source.quantity - moved };
      return { ...backpack, slots: nextSlots };
    }
  }

  nextSlots[toSlot] = { ...source, slotIndex: toSlot };
  nextSlots[fromSlot] = { ...target, slotIndex: fromSlot };
  return { ...backpack, slots: nextSlots };
}

/**
 * Splits `amount` units from `fromSlot` into an empty `toSlot` (or compatible stack with room).
 */
export function splitBackpackStack(
  backpack: BackpackState,
  fromSlot: number,
  toSlot: number,
  amount: number,
): BackpackState {
  const count = Math.floor(amount);
  const source = backpack.slots[fromSlot];
  if (
    !source ||
    count <= 0 ||
    count >= source.quantity ||
    fromSlot === toSlot ||
    toSlot < 0 ||
    toSlot >= backpack.slots.length
  ) {
    return backpack;
  }
  const target = backpack.slots[toSlot];
  const nextSlots = [...backpack.slots];

  if (!target) {
    nextSlots[fromSlot] = { ...source, quantity: source.quantity - count };
    nextSlots[toSlot] = {
      ...source,
      instanceData: source.instanceData
        ? { ...source.instanceData }
        : undefined,
      quantity: count,
      slotIndex: toSlot,
    };
    return { ...backpack, slots: nextSlots };
  }

  if (!canStackMerge(source, target)) return backpack;
  const maxStack = getItemMaxStack(target.definition);
  if (target.quantity + count > maxStack) return backpack;

  nextSlots[fromSlot] = { ...source, quantity: source.quantity - count };
  nextSlots[toSlot] = { ...target, quantity: target.quantity + count };
  return { ...backpack, slots: nextSlots };
}

/**
 * Sorts occupied backpack slots by category, rarity, name, and compacts empty slots to the end.
 */
export function sortBackpack(backpack: BackpackState): BackpackState {
  const occupied = backpack.slots.filter(
    (slot): slot is BackpackStack => slot !== null,
  );
  occupied.sort((a, b) => {
    const catDiff =
      CATEGORY_SORT_ORDER[a.definition.category] -
      CATEGORY_SORT_ORDER[b.definition.category];
    if (catDiff !== 0) return catDiff;
    const rarDiff =
      RARITY_SORT_ORDER[a.definition.rarity ?? "common"] -
      RARITY_SORT_ORDER[b.definition.rarity ?? "common"];
    if (rarDiff !== 0) return rarDiff;
    return a.definition.name.localeCompare(b.definition.name);
  });

  const nextSlots: Array<BackpackStack | null> = Array.from(
    { length: backpack.capacity },
    (_, idx) => {
      const entry = occupied[idx];
      return entry ? { ...entry, slotIndex: idx } : null;
    },
  );
  return { ...backpack, slots: nextSlots };
}

/**
 * Expands backpack capacity by `extraSlots` (e.g. backpack upgrades sold by merchants).
 */
export function expandBackpackCapacity(
  backpack: BackpackState,
  extraSlots: number,
): BackpackState {
  const delta = Math.floor(extraSlots);
  if (delta <= 0) return backpack;
  return {
    ...backpack,
    capacity: backpack.capacity + delta,
    slots: [...backpack.slots, ...Array.from({ length: delta }, () => null)],
  };
}

/**
 * Atomically executes a multi-item exchange (all-or-nothing crafting, quest turn-in, or barter).
 * Removes all `take` requirements and inserts all `give` grants only if everything fits.
 */
export function executeBackpackExchange(
  backpack: BackpackState,
  spec: BackpackExchangeSpec,
): BackpackExchangeResult {
  const missingRequirements = findMissingBackpackRequirements(
    backpack,
    spec.take,
  );
  if (missingRequirements.length > 0) {
    const firstMissing = missingRequirements[0];
    return {
      backpack,
      missingRequirements,
      ok: false,
      reason: firstMissing
        ? `Need ${formatBackpackRequirement(firstMissing)}`
        : "Missing required item",
    };
  }

  let working = backpack;
  for (const req of spec.take) {
    const res = removeItemFromBackpack(working, req);
    if (!res.ok) {
      return {
        backpack,
        missingRequirements: [req],
        ok: false,
        reason: `Need ${formatBackpackRequirement(req)}`,
      };
    }
    working = res.backpack;
  }

  for (const grant of spec.give) {
    const res = addItemToBackpack(
      working,
      grant.definition,
      grant.quantity,
      grant.instanceData,
    );
    if (!res.ok) {
      return {
        backpack,
        missingRequirements: [],
        ok: false,
        reason: "Backpack full",
      };
    }
    working = res.backpack;
  }

  return {
    backpack: working,
    missingRequirements: [],
    ok: true,
  };
}

/**
 * Convenience helper to grant an item directly into `gameplay.backpack`.
 */
export function giveBackpackItem(
  gameplay: GameplayState,
  definition: BackpackItemDefinition,
  quantity = 1,
  instanceData?: BackpackInstanceData,
): AddBackpackItemResult & { gameplay: GameplayState } {
  const res = addItemToBackpack(
    getBackpackState(gameplay),
    definition,
    quantity,
    instanceData,
  );
  return {
    ...res,
    gameplay:
      res.added > 0 ? { ...gameplay, backpack: res.backpack } : gameplay,
  };
}

/**
 * Convenience helper to remove items matching a requirement directly from `gameplay.backpack`.
 */
export function takeBackpackItem(
  gameplay: GameplayState,
  req: BackpackItemRequirement,
  quantityOverride?: number,
): RemoveBackpackItemResult & { gameplay: GameplayState } {
  const res = removeItemFromBackpack(
    getBackpackState(gameplay),
    req,
    quantityOverride,
  );
  return {
    ...res,
    gameplay: res.ok ? { ...gameplay, backpack: res.backpack } : gameplay,
  };
}

/**
 * Drops items from a backpack slot if the item is droppable.
 */
export function dropBackpackSlot(
  gameplay: GameplayState,
  slotIndex: number,
  quantity = 1,
): RemoveBackpackSlotResult & { gameplay: GameplayState } {
  const bag = getBackpackState(gameplay);
  const slot = bag.slots[slotIndex];
  if (!slot || !isItemDroppable(slot.definition)) {
    return {
      backpack: bag,
      gameplay,
      ok: false,
      removedItem: null,
      removedQuantity: 0,
    };
  }
  const res = removeFromBackpackSlot(bag, slotIndex, quantity);
  return {
    ...res,
    gameplay: res.ok ? { ...gameplay, backpack: res.backpack } : gameplay,
  };
}

/**
 * Uses a backpack slot item, applying its structured `effects` and consuming 1 unit when `consumeOnUse !== false`.
 */
export function consumeBackpackSlot(
  gameplay: GameplayState,
  slotIndex: number,
): UseBackpackSlotResult {
  const bag = getBackpackState(gameplay);
  const slot = bag.slots[slotIndex];
  if (!slot?.definition.effects || slot.definition.effects.length === 0) {
    return {
      customActions: [],
      fullHeal: false,
      gameplay,
      healAmount: 0,
      manaAmount: 0,
      ok: false,
      reason: "Item cannot be used",
      usedItem: null,
    };
  }

  let nextGameplay = gameplay;
  let fullHeal = false;
  let healAmount = 0;
  let manaAmount = 0;
  const customActions: UseBackpackSlotResult["customActions"] = [];

  for (const effect of slot.definition.effects) {
    if (effect.kind === "restore") {
      if (effect.fullHeal) fullHeal = true;
      healAmount += Math.max(0, effect.healthAmount ?? 0);
      manaAmount += Math.max(0, effect.manaAmount ?? 0);
    } else if (effect.kind === "currency") {
      const cid = effect.currencyId ?? "coins";
      const cur = Math.max(0, Math.floor(nextGameplay.wallet?.[cid] ?? 0));
      nextGameplay = {
        ...nextGameplay,
        wallet: {
          ...nextGameplay.wallet,
          [cid]: cur + Math.max(0, Math.floor(effect.amount)),
        },
      };
    } else if (effect.kind === "stat-points") {
      nextGameplay = {
        ...nextGameplay,
        unspentStatPoints:
          nextGameplay.unspentStatPoints +
          Math.max(0, Math.floor(effect.amount)),
      };
    } else if (effect.kind === "xp") {
      nextGameplay = {
        ...nextGameplay,
        xp: nextGameplay.xp + Math.max(0, Math.floor(effect.amount)),
      };
    } else if (effect.kind === "set-flag") {
      nextGameplay = {
        ...nextGameplay,
        worldFlags: {
          ...nextGameplay.worldFlags,
          [effect.key]: effect.value,
        },
      };
    } else {
      customActions.push({
        actionTag: effect.actionTag,
        data: effect.data,
      });
    }
  }

  const shouldConsume = slot.definition.consumeOnUse ?? true;
  if (shouldConsume) {
    const removed = removeFromBackpackSlot(bag, slotIndex, 1);
    nextGameplay = { ...nextGameplay, backpack: removed.backpack };
  }

  return {
    customActions,
    fullHeal,
    gameplay: nextGameplay,
    healAmount,
    manaAmount,
    ok: true,
    usedItem: slot.definition,
  };
}
