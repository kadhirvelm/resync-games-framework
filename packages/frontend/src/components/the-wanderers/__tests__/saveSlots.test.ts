import { describe, expect, test } from "bun:test";
import { createEmptyBackpack } from "../logic/inventory/runtime";
import {
  createFreshSaveSlot,
  deleteSaveSlot,
  formatSaveSlotUpdatedAt,
  getMostRecentSaveSlotId,
  hasLegacyWanderersProgress,
  hasStoredWanderersSave,
  listSaveSlotSummaries,
  loadSaveSlot,
  readActiveSaveSlotId,
  type SaveSlotStorage,
  saveSaveSlot,
  WANDERERS_ACTIVE_SAVE_SLOT_STORAGE_KEY,
  WANDERERS_SAVE_SLOTS_STORAGE_KEY,
  writeActiveSaveSlotId,
} from "../logic/saveSlots";

function createMemoryStorage(): SaveSlotStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    map,
    removeItem: (key) => {
      map.delete(key);
    },
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

describe("The Wanderers save slots", () => {
  test("lists three empty slots before any save exists", () => {
    const storage = createMemoryStorage();
    const list = listSaveSlotSummaries(storage);
    expect(list).toHaveLength(3);
    expect(list.map((e) => e.slotId)).toEqual(["slot-1", "slot-2", "slot-3"]);
    expect(list.every((e) => e.summary === null)).toBe(true);
    expect(hasStoredWanderersSave(storage)).toBe(false);
    expect(readActiveSaveSlotId(storage)).toBeNull();
  });

  test("isolates independent save slots across saves and deletes", () => {
    const storage = createMemoryStorage();
    const slot1 = createFreshSaveSlot(
      "slot-1",
      "player-a",
      "2026-12-26T10:00:00.000Z",
    );
    slot1.progression.metaWallet = { coins: 120 };
    slot1.progression.currentZone = "wilds";
    slot1.regionName = "Mossroot Hollow";
    slot1.progression.activeRunSnapshot = {
      affinityPath: "verdant",
      allocatedStats: { attack: 2, defense: 1, health: 1, mana: 0, speed: 0 },
      collectedItemIds: [],
      defeatedEnemyIds: [],
      discoveredLoreIds: [],
      evolutionFormId: "verdant-stag",
      health: 95,
      level: 12,
      mana: 40,
      pendingEvolutionChoice: false,
      pickedUpBoostSpawnIds: [],
      pickedUpItemSpawnIds: [],
      position: { x: 10, y: 20 },
      runStats: {
        bossesDefeated: 0,
        enemiesDefeated: 8,
        itemsFound: 1,
        loreFound: 0,
      },
      runStatus: "playing",
      schemaVersion: 1,
      unlockedAbilities: [],
      unspentStatPoints: 0,
      xp: 35,
    };
    saveSaveSlot(slot1, storage);

    const slot2 = createFreshSaveSlot(
      "slot-2",
      "player-a",
      "2026-12-26T12:00:00.000Z",
    );
    saveSaveSlot(slot2, storage);

    const loaded1 = loadSaveSlot("slot-1", storage);
    const loaded2 = loadSaveSlot("slot-2", storage);
    expect(loaded1?.progression.metaWallet.coins).toBe(120);
    expect(loaded2?.progression.metaWallet.coins).toBeUndefined();
    expect(hasStoredWanderersSave(storage)).toBe(true);
    expect(getMostRecentSaveSlotId(storage)).toBe("slot-2");

    const summaries = listSaveSlotSummaries(storage);
    expect(summaries[0]?.summary?.level).toBe(12);
    expect(summaries[0]?.summary?.affinityPath).toBe("verdant");
    expect(summaries[0]?.summary?.evolutionFormId).toBe("verdant-stag");
    expect(summaries[0]?.summary?.coins).toBe(120);
    expect(summaries[1]?.summary?.level).toBe(1);
    expect(summaries[1]?.summary?.currentZone).toBe("home");
    expect(summaries[2]?.summary).toBeNull();

    writeActiveSaveSlotId("slot-1", storage);
    expect(readActiveSaveSlotId(storage)).toBe("slot-1");

    deleteSaveSlot("slot-1", storage);
    expect(loadSaveSlot("slot-1", storage)).toBeNull();
    expect(readActiveSaveSlotId(storage)).toBeNull();
    expect(loadSaveSlot("slot-2", storage)).not.toBeNull();
  });

  test("ignores invalid or orphaned active slot pointers", () => {
    const storage = createMemoryStorage();
    storage.setItem(WANDERERS_ACTIVE_SAVE_SLOT_STORAGE_KEY, "slot-2");
    expect(readActiveSaveSlotId(storage)).toBeNull();

    storage.setItem(WANDERERS_ACTIVE_SAVE_SLOT_STORAGE_KEY, "bogus-slot");
    expect(readActiveSaveSlotId(storage)).toBeNull();

    storage.setItem(WANDERERS_SAVE_SLOTS_STORAGE_KEY, "{not-valid-json");
    expect(hasStoredWanderersSave(storage)).toBe(false);
    expect(
      listSaveSlotSummaries(storage).every((e) => e.summary === null),
    ).toBe(true);
  });

  test("detects legacy progress worth migrating into Slot 1", () => {
    expect(
      hasLegacyWanderersProgress({
        backpack: createEmptyBackpack(12),
        homeStash: createEmptyBackpack(24),
        progression: null,
        weaponArsenal: null,
      }),
    ).toBe(false);

    const slot = createFreshSaveSlot("slot-1", "p");
    expect(
      hasLegacyWanderersProgress({
        backpack: createEmptyBackpack(12),
        homeStash: createEmptyBackpack(24),
        progression: slot.progression,
        weaponArsenal: null,
      }),
    ).toBe(false);

    slot.progression.metaWallet = { coins: 15 };
    expect(
      hasLegacyWanderersProgress({
        backpack: createEmptyBackpack(12),
        homeStash: createEmptyBackpack(24),
        progression: slot.progression,
        weaponArsenal: null,
      }),
    ).toBe(true);
  });

  test("formats relative updatedAt labels concisely", () => {
    const now = Date.parse("2026-12-26T12:00:00.000Z");
    expect(formatSaveSlotUpdatedAt("2026-12-26T11:59:30.000Z", now)).toBe(
      "Just now",
    );
    expect(formatSaveSlotUpdatedAt("2026-12-26T11:45:00.000Z", now)).toBe(
      "15m ago",
    );
    expect(formatSaveSlotUpdatedAt("2026-12-26T09:00:00.000Z", now)).toBe(
      "3h ago",
    );
    expect(formatSaveSlotUpdatedAt("2026-12-24T12:00:00.000Z", now)).toBe(
      "2d ago",
    );
  });
});
