import { describe, expect, it } from "bun:test";
import { createInitialGameplayState } from "../logic/gameplayLoop";
import {
  addItemToBackpack,
  type BackpackItemDefinition,
  consumeBackpackSlot,
  countBackpackByRequirement,
  countBackpackItem,
  createEmptyBackpack,
  DEFAULT_BACKPACK_CAPACITY,
  dropBackpackSlot,
  executeBackpackExchange,
  expandBackpackCapacity,
  findBackpackStacks,
  getBackpackTotalWeight,
  getBackpackUsedSlots,
  getItemMaxStack,
  getItemSellPrice,
  giveBackpackItem,
  groupBackpackIntoSections,
  hasBackpackItems,
  isItemDroppable,
  isItemSellable,
  isItemTradable,
  moveOrSwapBackpackSlots,
  removeItemFromBackpack,
  sortBackpack,
  splitBackpackStack,
} from "../logic/inventory";
import {
  addCurrency,
  getAvailableDialogueChoices,
  getCurrencyBalance,
  isNpcAvailable,
  type NpcDefinition,
  purchaseNpcShopOffer,
  sellBackpackItemToNpc,
  spawnNpc,
} from "../logic/npc";
import { DEFAULT_WANDERER_CONFIG } from "../logic/wandererSimulation";

const AMBER_GEM: BackpackItemDefinition = {
  baseValue: 40,
  category: "valuable",
  description: "Warm resin gem coveted by traders.",
  id: "amber-gem",
  maxStack: 10,
  name: "Amber Gem",
  rarity: "rare",
  tags: ["gem", "shiny"],
};

const MEADOW_HERB: BackpackItemDefinition = {
  baseValue: 10,
  category: "ingredient",
  description: "Fragrant leaf used in tonics.",
  id: "meadow-herb",
  maxStack: 5,
  name: "Meadow Herb",
  rarity: "common",
  tags: ["herb", "alchemy"],
};

const SUN_FLOWER: BackpackItemDefinition = {
  baseValue: 12,
  category: "ingredient",
  description: "Bright petal with mild warmth.",
  id: "sun-flower",
  maxStack: 10,
  name: "Sun Flower",
  rarity: "common",
  tags: ["herb", "flora"],
};

const SEALED_LETTER: BackpackItemDefinition = {
  category: "quest",
  description: "A wax-sealed note meant for the bridge keeper.",
  id: "sealed-letter",
  name: "Sealed Letter",
  questBound: true,
  questId: "q-bridge",
  rarity: "relic",
  tags: ["letter", "quest:bridge"],
};

const IRON_KEY: BackpackItemDefinition = {
  category: "key",
  description: "Opens the western storehouse.",
  id: "iron-key",
  name: "Storehouse Key",
  tags: ["key"],
};

const HEALING_BREW: BackpackItemDefinition = {
  baseValue: 20,
  category: "consumable",
  description: "Restores health and mana.",
  effects: [
    { healthAmount: 35, kind: "restore", manaAmount: 20 },
    { key: "drank_brew", kind: "set-flag", value: true },
  ],
  id: "healing-brew",
  name: "Healing Brew",
  rarity: "uncommon",
  tags: ["potion", "alchemy"],
};

function createBaseState() {
  return createInitialGameplayState(DEFAULT_WANDERER_CONFIG);
}

describe("Inventory Foundation — defaults, flags & valuation", () => {
  it("initializes an empty 12-slot backpack on fresh gameplay state", () => {
    const state = createBaseState();
    expect(state.backpack?.capacity).toBe(DEFAULT_BACKPACK_CAPACITY);
    expect(state.backpack ? getBackpackUsedSlots(state.backpack) : -1).toBe(0);
  });

  it("enforces sensible defaults for quest, key, valuable, and ingredient items", () => {
    expect(getItemMaxStack(SEALED_LETTER)).toBe(1);
    expect(getItemMaxStack(IRON_KEY)).toBe(1);
    expect(isItemSellable(SEALED_LETTER)).toBe(false);
    expect(isItemDroppable(SEALED_LETTER)).toBe(false);
    expect(isItemTradable(SEALED_LETTER)).toBe(false);
    expect(isItemSellable(IRON_KEY)).toBe(false);
    expect(isItemDroppable(IRON_KEY)).toBe(false);

    expect(isItemSellable(AMBER_GEM)).toBe(true);
    expect(isItemDroppable(AMBER_GEM)).toBe(true);
    expect(isItemTradable(AMBER_GEM)).toBe(true);
    expect(getItemSellPrice(AMBER_GEM)).toBe(40);
    expect(getItemSellPrice(AMBER_GEM, { quality: "silver" })).toBe(50);
    expect(getItemSellPrice(AMBER_GEM, { quality: "gold" })).toBe(60);
    expect(getItemSellPrice(AMBER_GEM, { quality: "pristine" })).toBe(80);
    expect(getItemSellPrice(AMBER_GEM, { quality: "gold" }, 0.5)).toBe(30);
  });
});

describe("Inventory Foundation — stacking, weight, slots & sorting", () => {
  it("merges identical stacks, overflows into new slots, and keeps differing instanceData separate", () => {
    let bag = createEmptyBackpack(4);
    const addedHerbs = addItemToBackpack(bag, MEADOW_HERB, 7);
    expect(addedHerbs.ok).toBe(true);
    expect(addedHerbs.added).toBe(7);
    bag = addedHerbs.backpack;
    expect(getBackpackUsedSlots(bag)).toBe(2);
    expect(bag.slots[0]?.quantity).toBe(5);
    expect(bag.slots[1]?.quantity).toBe(2);

    const goldGem = addItemToBackpack(bag, AMBER_GEM, 1, { quality: "gold" });
    bag = goldGem.backpack;
    const stdGem = addItemToBackpack(bag, AMBER_GEM, 1);
    bag = stdGem.backpack;
    expect(getBackpackUsedSlots(bag)).toBe(4);
    expect(countBackpackItem(bag, "amber-gem")).toBe(2);

    const full = addItemToBackpack(bag, SUN_FLOWER, 2);
    expect(full.ok).toBe(false);
    expect(full.added).toBe(0);
    expect(full.remaining).toBe(2);
  });

  it("enforces optional carry-weight cap when adding weighted items", () => {
    const heavyOre: BackpackItemDefinition = {
      baseValue: 8,
      category: "ingredient",
      description: "Heavy stone.",
      id: "ore",
      name: "Ore",
      weight: 3,
    };
    const bag = createEmptyBackpack(6, 7);
    const res = addItemToBackpack(bag, heavyOre, 4);
    expect(res.ok).toBe(false);
    expect(res.added).toBe(2);
    expect(res.remaining).toBe(2);
    expect(getBackpackTotalWeight(res.backpack)).toBe(6);
  });

  it("supports split, move/merge/swap, sort, and capacity expansion", () => {
    let bag = createEmptyBackpack(4);
    bag = addItemToBackpack(bag, AMBER_GEM, 4).backpack;
    bag = addItemToBackpack(bag, SEALED_LETTER, 1).backpack;

    bag = splitBackpackStack(bag, 0, 2, 1);
    expect(bag.slots[0]?.quantity).toBe(3);
    expect(bag.slots[2]?.quantity).toBe(1);

    bag = moveOrSwapBackpackSlots(bag, 2, 0);
    expect(bag.slots[0]?.quantity).toBe(4);
    expect(bag.slots[2]).toBeNull();

    bag = sortBackpack(bag);
    expect(bag.slots[0]?.itemId).toBe("sealed-letter");
    expect(bag.slots[1]?.itemId).toBe("amber-gem");

    bag = expandBackpackCapacity(bag, 4);
    expect(bag.capacity).toBe(8);
    expect(bag.slots).toHaveLength(8);
  });

  it("matches & removes by itemId, tag, or category (e.g. 'any herb')", () => {
    let bag = createEmptyBackpack(6);
    bag = addItemToBackpack(bag, MEADOW_HERB, 2).backpack;
    bag = addItemToBackpack(bag, SUN_FLOWER, 3).backpack;

    expect(countBackpackByRequirement(bag, { tag: "herb" })).toBe(5);
    expect(findBackpackStacks(bag, { category: "ingredient" })).toHaveLength(2);
    expect(hasBackpackItems(bag, [{ quantity: 4, tag: "herb" }])).toBe(true);

    const removed = removeItemFromBackpack(bag, { quantity: 4, tag: "herb" });
    expect(removed.ok).toBe(true);
    expect(removed.removed).toBe(4);
    expect(countBackpackByRequirement(removed.backpack, { tag: "herb" })).toBe(
      1,
    );
  });
});

describe("Inventory Foundation — atomic exchanges & item usage", () => {
  it("performs atomic all-or-nothing crafting/quest exchanges", () => {
    let bag = createEmptyBackpack(2);
    bag = addItemToBackpack(bag, MEADOW_HERB, 2).backpack;
    bag = addItemToBackpack(bag, AMBER_GEM, 1).backpack;

    const failMissing = executeBackpackExchange(bag, {
      give: [{ definition: HEALING_BREW, quantity: 1 }],
      take: [{ itemId: "meadow-herb", quantity: 5 }],
    });
    expect(failMissing.ok).toBe(false);
    expect(countBackpackItem(failMissing.backpack, "meadow-herb")).toBe(2);

    const success = executeBackpackExchange(bag, {
      give: [{ definition: HEALING_BREW, quantity: 1 }],
      take: [{ itemId: "meadow-herb", quantity: 2 }],
    });
    expect(success.ok).toBe(true);
    expect(countBackpackItem(success.backpack, "meadow-herb")).toBe(0);
    expect(countBackpackItem(success.backpack, "healing-brew")).toBe(1);
  });

  it("uses consumable effects and blocks dropping quest-bound items", () => {
    let state = createBaseState();
    state = giveBackpackItem(state, HEALING_BREW, 1).gameplay;
    state = giveBackpackItem(state, SEALED_LETTER, 1).gameplay;

    const dropQuest = dropBackpackSlot(state, 1, 1);
    expect(dropQuest.ok).toBe(false);
    expect(
      countBackpackItem(dropQuest.gameplay.backpack, "sealed-letter"),
    ).toBe(1);

    const used = consumeBackpackSlot(state, 0);
    expect(used.ok).toBe(true);
    expect(used.healAmount).toBe(35);
    expect(used.manaAmount).toBe(20);
    expect(used.gameplay.worldFlags?.drank_brew).toBe(true);
    expect(countBackpackItem(used.gameplay.backpack, "healing-brew")).toBe(0);
  });
});

describe("Inventory Foundation — NPC & shop integration", () => {
  it("gates NPCs/dialogue on backpack items, sells valuables, and barters by tag", () => {
    const traderDef: NpcDefinition = {
      availability: {
        requiresItems: [{ itemId: "sealed-letter", quantity: 1 }],
      },
      category: "character",
      id: "alchemist",
      interactions: [
        {
          id: "talk",
          kind: "dialogue",
          nodes: [
            {
              choices: [
                {
                  id: "secret-shop",
                  label: "Deliver letter & browse wares",
                  openInteractionId: "shop",
                  requiresItems: [{ itemId: "sealed-letter" }],
                },
                {
                  close: true,
                  id: "leave",
                  label: "Leave",
                },
              ],
              id: "start",
              text: "Do you carry the sealed note?",
            },
          ],
          startNodeId: "start",
        },
        {
          id: "shop",
          kind: "shop",
          offers: [
            {
              costs: [
                { amount: 15, kind: "currency" },
                { kind: "backpack-item", quantity: 2, tag: "herb" },
              ],
              id: "craft-brew",
              name: "Brew Tonic",
              reward: {
                definition: HEALING_BREW,
                kind: "backpack-item",
                quantity: 1,
              },
            },
          ],
          sellPolicy: {
            allowBackpackItems: true,
            enabled: true,
            sellValueRatio: 1,
          },
        },
      ],
      name: "Alchemist",
    };

    let state = spawnNpc(createBaseState(), traderDef, { x: 0, y: 0 });
    const npcBefore = state.npcs?.[0];
    expect(npcBefore ? isNpcAvailable(npcBefore, state) : true).toBe(false);

    state = giveBackpackItem(state, SEALED_LETTER, 1).gameplay;
    state = giveBackpackItem(state, AMBER_GEM, 1, {
      quality: "silver",
    }).gameplay;
    state = giveBackpackItem(state, MEADOW_HERB, 1).gameplay;
    state = giveBackpackItem(state, SUN_FLOWER, 1).gameplay;
    state = addCurrency(state, 15);

    const npcAfter = state.npcs?.[0];
    expect(npcAfter ? isNpcAvailable(npcAfter, state) : false).toBe(true);

    const dialogue = traderDef.interactions[0];
    if (dialogue?.kind === "dialogue") {
      const startNode = dialogue.nodes[0];
      if (startNode) {
        const choices = getAvailableDialogueChoices(
          startNode,
          state.worldFlags,
          state.backpack,
        );
        expect(choices.map((c) => c.id)).toContain("secret-shop");
      }
    }

    // Cannot sell quest-bound letter
    const denyQuestSale = sellBackpackItemToNpc(state, "alchemist", 0, 1);
    expect(denyQuestSale.ok).toBe(false);

    // Sell silver-quality Amber Gem (40 * 1.25 = 50 coins)
    const soldGem = sellBackpackItemToNpc(state, "alchemist", 1, 1);
    expect(soldGem.ok).toBe(true);
    expect(soldGem.earned).toBe(50);
    expect(getCurrencyBalance(soldGem.gameplay)).toBe(65);

    // Barter 15 coins + any 2 herbs for 1 Healing Brew into backpack
    const bought = purchaseNpcShopOffer(
      soldGem.gameplay,
      "alchemist",
      "craft-brew",
    );
    expect(bought.ok).toBe(true);
    expect(getCurrencyBalance(bought.gameplay)).toBe(50);
    expect(
      countBackpackByRequirement(bought.gameplay.backpack, { tag: "herb" }),
    ).toBe(0);
    expect(countBackpackItem(bought.gameplay.backpack, "healing-brew")).toBe(1);
  });

  it("separates the Pack into four distinct sections: Consumables, Materials, Treasures, and Gems", () => {
    const weaponGem: BackpackItemDefinition = {
      baseValue: 55,
      category: "gem",
      description: "Faceted socketable gem.",
      id: "gem:status:burn",
      maxStack: 10,
      metadata: { gemId: "gem:status:burn" },
      name: "Burn Gem",
      rarity: "rare",
    };

    let bag = createEmptyBackpack(12);
    bag = addItemToBackpack(bag, HEALING_BREW, 1).backpack;
    bag = addItemToBackpack(bag, MEADOW_HERB, 3).backpack;
    bag = addItemToBackpack(bag, AMBER_GEM, 2).backpack;
    bag = addItemToBackpack(bag, weaponGem, 1).backpack;

    const sections = groupBackpackIntoSections(bag);
    expect(sections.map((s) => s.label)).toEqual([
      "Consumables",
      "Materials",
      "Treasures",
      "Gems",
    ]);
    expect(sections[0]?.entries.map((e) => e.stack.itemId)).toEqual([
      "healing-brew",
    ]);
    expect(sections[1]?.entries.map((e) => e.stack.itemId)).toEqual([
      "meadow-herb",
    ]);
    expect(sections[2]?.entries.map((e) => e.stack.itemId)).toEqual([
      "amber-gem",
    ]);
    expect(sections[3]?.entries.map((e) => e.stack.itemId)).toEqual([
      "gem:status:burn",
    ]);

    // Optional Other group appears only when quest/key/misc items are carried
    const withKey = addItemToBackpack(bag, IRON_KEY, 1).backpack;
    const sectionsWithKey = groupBackpackIntoSections(withKey);
    expect(sectionsWithKey.map((s) => s.label)).toEqual([
      "Consumables",
      "Materials",
      "Treasures",
      "Gems",
      "Other",
    ]);
  });
});
