import { describe, expect, test } from "bun:test";
import { type GameplayState, stepGameplayLoop } from "../logic/gameplayLoop";
import {
  createHomeTownGameplayState,
  createWildsGameplayState,
} from "../logic/homeTown";
import { addItemToBackpack, createEmptyBackpack } from "../logic/inventory";
import {
  autoStackToStash,
  collectNearestWorldLoot,
  createEmptyHomeStash,
  createWildsInitialLootPickups,
  depositAllToStash,
  HOME_STASH_CAPACITY,
  pickRandomWildsLoot,
  spawnRandomLootBundle,
  spawnWorldLootPickup,
  summarizeBackpackHaul,
  transferSlotBetweenContainers,
  WILDS_LOOT_BY_ID,
  WILDS_LOOT_CATALOG,
  withdrawAllFromStash,
} from "../logic/wildsLoot";

describe("Wilds Loot, Pack Haul & Haven Storage Chest", () => {
  test("provides a curated catalog of treasures, supplies, and consumables", () => {
    const categories = new Set(WILDS_LOOT_CATALOG.map((item) => item.category));
    expect(categories.has("valuable")).toBe(true);
    expect(categories.has("ingredient")).toBe(true);
    expect(categories.has("consumable")).toBe(true);
    expect(WILDS_LOOT_CATALOG.length).toBeGreaterThanOrEqual(12);
    expect(WILDS_LOOT_BY_ID["sunstone-idol"]?.baseValue).toBe(120);
  });

  test("filters random loot picks by category and initializes Wilds loot spawns", () => {
    const treasure = pickRandomWildsLoot({
      category: "valuable",
      rng: () => 0.2,
    });
    expect(treasure.category).toBe("valuable");

    const consumable = pickRandomWildsLoot({
      category: "consumable",
      rng: () => 0.5,
    });
    expect(consumable.category).toBe("consumable");

    const initialSpawns = createWildsInitialLootPickups(() => 0.35);
    expect(initialSpawns.length).toBeGreaterThanOrEqual(10);
    expect(initialSpawns.every((spawn) => spawn.point.x > -224)).toBe(true);
  });

  test("leaves world loot pickups on the ground on walkover and collects them on explicit [G]", () => {
    let town = createHomeTownGameplayState();
    town = spawnWorldLootPickup(town, "sunstone-idol", { x: 0, y: 0 }, 2);
    expect(town.lootPickups?.length).toBe(1);

    const walkover = stepGameplayLoop(
      town,
      { x: 0.2, y: 0.1 },
      false,
      0.016,
      (p) => p,
    );

    expect(walkover.events).not.toContain("pickup");
    expect(walkover.gameplay.lootPickups?.length).toBe(1);
    expect(summarizeBackpackHaul(walkover.gameplay.backpack).itemCount).toBe(0);

    const grabbed = collectNearestWorldLoot(walkover.gameplay, {
      x: 0.2,
      y: 0.1,
    });
    expect(grabbed.collected).toBe(true);
    expect(grabbed.events).toContain("pickup");
    expect(grabbed.gameplay.lootPickups?.length).toBe(0);
    const haul = summarizeBackpackHaul(grabbed.gameplay.backpack);
    expect(haul.itemCount).toBe(2);
    expect(haul.stackCount).toBe(1);
    expect(haul.totalValue).toBe(240);
  });

  test("ignores loot pickups outside [G] reach radius", () => {
    let town = createHomeTownGameplayState();
    town = spawnWorldLootPickup(town, "sunstone-idol", { x: 10, y: 0 }, 1);

    const grabbed = collectNearestWorldLoot(town, { x: 0, y: 0 });
    expect(grabbed.collected).toBe(false);
    expect(grabbed.lootId).toBeUndefined();
    expect(grabbed.gameplay.lootPickups?.length).toBe(1);
  });

  test("spawns a random loot bundle around the player for Admin town testing", () => {
    const town = createHomeTownGameplayState();
    const res = spawnRandomLootBundle(town, { x: 0, y: -2 }, 5, {
      rng: () => 0.4,
    });
    expect(res.spawned.length).toBe(5);
    expect(res.gameplay.lootPickups?.length).toBe(5);
  });

  test("leaves overflow loot on the ground when Pack is completely full", () => {
    let fullPack = createEmptyBackpack(1);
    const fang = WILDS_LOOT_BY_ID["monster-fang"];
    const idol = WILDS_LOOT_BY_ID["sunstone-idol"];
    expect(fang).toBeDefined();
    expect(idol).toBeDefined();
    if (!fang || !idol) return;

    fullPack = addItemToBackpack(fullPack, fang, 1).backpack;
    let state: GameplayState = {
      ...createWildsGameplayState(),
      backpack: fullPack,
      enemies: [],
      lootPickups: [],
      toast: null,
    };
    state = spawnWorldLootPickup(state, idol, { x: 0, y: 0 }, 1);

    const walkover = stepGameplayLoop(
      state,
      { x: 0, y: 0 },
      false,
      0.016,
      (p) => p,
    );
    expect(walkover.gameplay.lootPickups?.length).toBe(1);
    expect(walkover.gameplay.toast).toBeNull();

    const grabbed = collectNearestWorldLoot(walkover.gameplay, { x: 0, y: 0 });
    expect(grabbed.collected).toBe(false);
    expect(grabbed.gameplay.lootPickups?.length).toBe(1);
    expect(grabbed.gameplay.toast?.title).toBe("Pack Full");
  });

  test("transfers items between Pack and Haven Storage Chest and supports Store All", () => {
    const idol = WILDS_LOOT_BY_ID["sunstone-idol"];
    const ore = WILDS_LOOT_BY_ID["cinder-ore"];
    expect(idol).toBeDefined();
    expect(ore).toBeDefined();
    if (!idol || !ore) return;

    let pack = createEmptyBackpack(12);
    pack = addItemToBackpack(pack, idol, 2).backpack;
    pack = addItemToBackpack(pack, ore, 4).backpack;

    const stash = createEmptyHomeStash();
    expect(stash.capacity).toBe(HOME_STASH_CAPACITY);

    // Deposit all into Haven Chest
    const deposited = depositAllToStash(pack, stash);
    expect(deposited.depositedItems).toBe(6);
    expect(deposited.depositedStacks).toBe(2);
    expect(deposited.remainingStacks).toBe(0);
    expect(summarizeBackpackHaul(deposited.backpack).itemCount).toBe(0);
    expect(summarizeBackpackHaul(deposited.stash).itemCount).toBe(6);

    // Withdraw one stack back into Pack
    const withdrawn = transferSlotBetweenContainers(
      deposited.stash,
      deposited.backpack,
      0,
    );
    expect(withdrawn.ok).toBe(true);
    expect(withdrawn.movedQuantity).toBeGreaterThan(0);
    expect(summarizeBackpackHaul(withdrawn.target).stackCount).toBe(1);
  });

  test("auto-stacks matching items into the Chest and supports Take All", () => {
    const idol = WILDS_LOOT_BY_ID["sunstone-idol"];
    const ore = WILDS_LOOT_BY_ID["cinder-ore"];
    const spore = WILDS_LOOT_BY_ID["glowcap-spore"];
    expect(idol && ore && spore).toBeDefined();
    if (!idol || !ore || !spore) return;

    // Chest already has ore, NOT idol or spore
    let stash = createEmptyHomeStash();
    stash = addItemToBackpack(stash, ore, 2).backpack;

    let pack = createEmptyBackpack(12);
    pack = addItemToBackpack(pack, ore, 3).backpack;
    pack = addItemToBackpack(pack, idol, 1).backpack;

    const stacked = autoStackToStash(pack, stash);
    expect(stacked.depositedItems).toBe(3);
    expect(stacked.depositedStacks).toBe(1);
    // Only ore moved; idol stays in Pack
    expect(summarizeBackpackHaul(stacked.backpack).itemCount).toBe(1);
    expect(summarizeBackpackHaul(stacked.stash).itemCount).toBe(5);

    const taken = withdrawAllFromStash(stacked.backpack, stacked.stash);
    expect(taken.depositedItems).toBe(5);
    expect(summarizeBackpackHaul(taken.stash).itemCount).toBe(0);
    expect(summarizeBackpackHaul(taken.backpack).itemCount).toBe(6);
  });
});
