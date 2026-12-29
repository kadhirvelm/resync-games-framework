import { describe, expect, test } from "bun:test";
import { getEvolutionOrbVisualPath } from "../data/pickupVisualSet";
import {
  ENEMY_ARCHETYPES,
  REGION_CONSTRUCT_BOSS_SPAWNS,
  REGION_CONSTRUCT_ENEMY_SPAWNS,
  REGION_ENEMY_SPAWNS,
  REGION_ITEMS,
} from "../data/regionContent";
import {
  backfillCompendiumFromMetaFlags,
  COMPENDIUM_CATALOG,
  COMPENDIUM_CATALOG_BY_CATEGORY,
  COMPENDIUM_CATALOG_BY_ID,
  createCompendiumRunTracker,
  createEmptyCompendiumState,
  getBranchEvolutionCompendiumId,
  getCompendiumEntryState,
  getGemCompendiumId,
  getRelicCompendiumId,
  getTier1EvolutionCompendiumId,
  getWeaponCompendiumId,
  META_FLAG_COMPENDIUM,
  markAllCompendiumEntriesViewed,
  markCompendiumEntryViewed,
  readCompendiumFromFlags,
  recordCompendiumDiscovery,
  recordCompendiumSighting,
  recordEvolutionChosen,
  recordEvolutionOptionsOffered,
  resolveEnemyCompendiumId,
  summarizeCompendiumProgress,
  syncCompendiumFromGameplay,
  writeCompendiumToFlags,
} from "../logic/compendium";
import {
  browseChapter,
  recentPages,
  relatedGear,
} from "../logic/compendium/browse";
import {
  adjacentGem,
  evolutionRoute,
  evolutionTrees,
  gemLabel,
} from "../logic/compendium/evolutionTree";
import {
  EVOLUTION_BRANCH_ORDER,
  EVOLUTION_TIER3_BY_PARENT,
  type EvolutionTier2FormId,
} from "../logic/evolutions";
import { advanceToNextEvolutionMilestone } from "../logic/gameplay/evolutionProgression";
import { createWildsGameplayState } from "../logic/homeTown";
import {
  META_FLAG_CRAFTED_GEMS,
  META_FLAG_CRAFTED_WEAPONS,
  META_FLAG_UNLOCKED_RELICS,
} from "../logic/metaProgression";
import {
  createFreshSaveSlot,
  loadSaveSlot,
  type SaveSlotStorage,
  saveSaveSlot,
} from "../logic/saveSlots";
import {
  STARTER_WEAPON_BASE_ID,
  WEAPON_BASE_LIST,
  WEAPON_GEM_LIST,
} from "../logic/weaponGems/catalog";
import { dealWildsEnemies } from "../logic/wildsRun";

/** Provide isolated browser storage for slot round trips. */
function createMemoryStorage(): SaveSlotStorage {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    removeItem: (key) => {
      map.delete(key);
    },
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

describe("Wanderer's Compendium catalog", () => {
  test("covers all weapons, gems, evolutions, enemies/bosses, and relics with unique IDs", () => {
    const expectedWeapons = WEAPON_BASE_LIST.map((w) =>
      getWeaponCompendiumId(w.id),
    );
    const expectedGems = WEAPON_GEM_LIST.map((g) => getGemCompendiumId(g.id));
    const expectedRelics = Object.keys(REGION_ITEMS).map(getRelicCompendiumId);
    const expectedEvolutions = (["ember", "frost", "verdant"] as const).flatMap(
      (affinity) => {
        const t2Ids = EVOLUTION_BRANCH_ORDER[affinity][2];
        return [
          getTier1EvolutionCompendiumId(affinity),
          ...t2Ids.flatMap((t2) => [
            getBranchEvolutionCompendiumId(t2),
            ...(
              EVOLUTION_TIER3_BY_PARENT[t2 as EvolutionTier2FormId] ?? []
            ).map(getBranchEvolutionCompendiumId),
          ]),
        ];
      },
    );
    const expectedEnemyNames = new Set<string>();
    const expectedAlphaIds = new Set<string>();
    for (const spawn of REGION_ENEMY_SPAWNS) {
      const name = ENEMY_ARCHETYPES[spawn.kind]?.name;
      if (!name) continue;
      expectedEnemyNames.add(name);
      if (spawn.isAlpha) {
        const id = resolveEnemyCompendiumId(name, false);
        if (id) expectedAlphaIds.add(id);
      }
    }
    for (const spawn of [
      ...REGION_CONSTRUCT_ENEMY_SPAWNS,
      ...dealWildsEnemies(() => 0),
      ...dealWildsEnemies(() => 0.9999),
    ]) {
      const name = spawn.nameOverride ?? spawn.presetId;
      expectedEnemyNames.add(name);
      if (spawn.isAlpha) {
        const id = resolveEnemyCompendiumId(name, false);
        if (id) expectedAlphaIds.add(id);
      }
    }
    for (const boss of REGION_CONSTRUCT_BOSS_SPAWNS) {
      expectedEnemyNames.add(boss.nameOverride ?? boss.id);
    }

    for (const id of [
      ...expectedWeapons,
      ...expectedGems,
      ...expectedEvolutions,
      ...expectedRelics,
    ]) {
      expect(COMPENDIUM_CATALOG_BY_ID[id]).toBeDefined();
    }
    for (const name of expectedEnemyNames) {
      expect(resolveEnemyCompendiumId(name)).not.toBeNull();
    }
    for (const alphaId of expectedAlphaIds) {
      expect(COMPENDIUM_CATALOG_BY_ID[alphaId]?.enemy?.enemyTier).toBe("alpha");
    }

    expect(COMPENDIUM_CATALOG_BY_CATEGORY.weapons.length).toBe(
      expectedWeapons.length,
    );
    expect(COMPENDIUM_CATALOG_BY_CATEGORY.gems.length).toBe(
      expectedGems.length,
    );
    expect(COMPENDIUM_CATALOG_BY_CATEGORY.evolutions.length).toBe(
      expectedEvolutions.length,
    );
    expect(COMPENDIUM_CATALOG_BY_CATEGORY.enemies.length).toBe(
      expectedEnemyNames.size,
    );
    expect(COMPENDIUM_CATALOG_BY_CATEGORY.relics.length).toBe(
      expectedRelics.length,
    );

    const uniqueIds = new Set(COMPENDIUM_CATALOG.map((e) => e.id));
    expect(uniqueIds.size).toBe(COMPENDIUM_CATALOG.length);

    for (const entry of COMPENDIUM_CATALOG) {
      expect(entry.mysteryHint.length).toBeGreaterThan(10);
      expect(entry.seenHint.length).toBeGreaterThan(10);
    }
  });

  test("preserves full 3 -> 9 -> 27 evolution lineage links", () => {
    const tier1 = COMPENDIUM_CATALOG_BY_CATEGORY.evolutions.filter(
      (e) => e.evolution?.tier === 1,
    );
    const tier2 = COMPENDIUM_CATALOG_BY_CATEGORY.evolutions.filter(
      (e) => e.evolution?.tier === 2,
    );
    const tier3 = COMPENDIUM_CATALOG_BY_CATEGORY.evolutions.filter(
      (e) => e.evolution?.tier === 3,
    );
    expect(tier1.length).toBe(3);
    expect(tier2.length).toBe(9);
    expect(tier3.length).toBe(27);

    for (const t1 of tier1) {
      expect(t1.evolution?.parentId).toBeNull();
      expect(t1.evolution?.childIds.length).toBe(3);
      for (const childId of t1.evolution?.childIds ?? []) {
        const child = COMPENDIUM_CATALOG_BY_ID[childId];
        expect(child?.evolution?.parentId).toBe(t1.id);
        expect(child?.evolution?.childIds.length).toBe(3);
      }
    }
  });
});

describe("Wanderer's Compendium state machine", () => {
  test("transitions unseen -> seen -> recorded and never downgrades recorded to seen", () => {
    const weaponId = getWeaponCompendiumId("melee:katana");
    let state = createEmptyCompendiumState();
    expect(getCompendiumEntryState(state, weaponId)).toBe("unseen");

    // Sighting transitions unseen -> seen and marks unviewed
    state = recordCompendiumSighting(
      state,
      weaponId,
      "2026-01-01T00:00:00.000Z",
    );
    expect(getCompendiumEntryState(state, weaponId)).toBe("seen");
    expect(state.entries[weaponId]?.unviewed).toBe(true);
    expect(state.entries[weaponId]?.seenCount).toBe(1);

    // Repeat sighting without increment returns exact same reference
    const sameRef = recordCompendiumSighting(state, weaponId);
    expect(sameRef).toBe(state);

    // Discovery upgrades seen -> recorded
    state = recordCompendiumDiscovery(
      state,
      weaponId,
      "2026-01-01T00:05:00.000Z",
    );
    expect(getCompendiumEntryState(state, weaponId)).toBe("recorded");
    expect(state.entries[weaponId]?.count).toBe(1);
    expect(state.entries[weaponId]?.unviewed).toBe(true);

    // Sighting after recorded does not downgrade
    const afterSight = recordCompendiumSighting(state, weaponId);
    expect(afterSight).toBe(state);
    expect(getCompendiumEntryState(afterSight, weaponId)).toBe("recorded");

    // Mark viewed clears NEW badge
    state = markCompendiumEntryViewed(state, weaponId);
    expect(state.entries[weaponId]?.unviewed).toBeUndefined();
  });

  test("records offered evolution siblings as seen and chosen evolution as recorded", () => {
    let state = createEmptyCompendiumState();
    state = recordEvolutionOptionsOffered(state, [
      { affinity: "ember", tier: 1 },
      { affinity: "frost", tier: 1 },
      { affinity: "verdant", tier: 1 },
    ]);
    expect(
      getCompendiumEntryState(state, getTier1EvolutionCompendiumId("ember")),
    ).toBe("seen");
    expect(
      getCompendiumEntryState(state, getTier1EvolutionCompendiumId("frost")),
    ).toBe("seen");
    expect(
      getCompendiumEntryState(state, getTier1EvolutionCompendiumId("verdant")),
    ).toBe("seen");

    state = recordEvolutionChosen(state, "ember", 1);
    expect(
      getCompendiumEntryState(state, getTier1EvolutionCompendiumId("ember")),
    ).toBe("recorded");
    expect(
      getCompendiumEntryState(state, getTier1EvolutionCompendiumId("frost")),
    ).toBe("seen");

    state = recordEvolutionChosen(state, "ember", 2, "ember-titan");
    expect(
      getCompendiumEntryState(
        state,
        getBranchEvolutionCompendiumId("ember-titan"),
      ),
    ).toBe("recorded");

    state = markAllCompendiumEntriesViewed(state);
    expect(summarizeCompendiumProgress(state).unviewed).toBe(0);
  });
});

describe("Wanderer's Compendium gameplay sync & save-slot persistence", () => {
  test("tracks nearby enemy sightings and enemy defeats without double-counting", () => {
    const gameplay = createWildsGameplayState(1);
    const firstEnemy = gameplay.enemies.find(
      (e) =>
        e.health > 0 && resolveEnemyCompendiumId(e.name, e.isBoss) !== null,
    );
    expect(firstEnemy).toBeDefined();
    if (!firstEnemy) return;

    expect(resolveEnemyCompendiumId("Alpha Bramble Sprite", false)).toBe(
      "enemy:bramble-sprite",
    );

    const compId = resolveEnemyCompendiumId(firstEnemy.name, firstEnemy.isBoss);
    expect(compId).not.toBeNull();
    if (!compId) return;

    const tracker = createCompendiumRunTracker();
    let state = createEmptyCompendiumState();

    // Stand right next to enemy -> marked as seen
    state = syncCompendiumFromGameplay(
      state,
      gameplay,
      firstEnemy.position,
      tracker,
    );
    expect(getCompendiumEntryState(state, compId)).toBe("seen");

    // Defeat enemy (removed from gameplay.enemies by stepGameplayLoop) -> recorded with count = 1
    gameplay.enemies = gameplay.enemies.filter((e) => e.id !== firstEnemy.id);
    state = syncCompendiumFromGameplay(
      state,
      gameplay,
      firstEnemy.position,
      tracker,
    );
    expect(getCompendiumEntryState(state, compId)).toBe("recorded");
    expect(state.entries[compId]?.count).toBe(1);

    // Syncing again does not double-count the same defeated enemy
    const resynced = syncCompendiumFromGameplay(
      state,
      gameplay,
      firstEnemy.position,
      tracker,
    );
    expect(resynced).toBe(state);
    expect(resynced.entries[compId]?.count).toBe(1);
  });

  test("backfills existing metaFlags and round-trips per isolated save slot", () => {
    const storage = createMemoryStorage();
    const sampleGem = WEAPON_GEM_LIST[0];
    expect(sampleGem).toBeDefined();
    if (!sampleGem) return;

    const metaFlags = {
      [META_FLAG_CRAFTED_WEAPONS]: JSON.stringify(["melee:katana"]),
      [META_FLAG_CRAFTED_GEMS]: JSON.stringify([sampleGem.id]),
      [META_FLAG_UNLOCKED_RELICS]: JSON.stringify(["ember-heart"]),
    };

    let comp = backfillCompendiumFromMetaFlags(
      createEmptyCompendiumState(),
      metaFlags,
    );
    expect(
      getCompendiumEntryState(
        comp,
        getWeaponCompendiumId(STARTER_WEAPON_BASE_ID),
      ),
    ).toBe("recorded");
    expect(
      getCompendiumEntryState(comp, getWeaponCompendiumId("melee:katana")),
    ).toBe("recorded");
    expect(
      getCompendiumEntryState(comp, getGemCompendiumId(sampleGem.id)),
    ).toBe("recorded");
    expect(
      getCompendiumEntryState(comp, getRelicCompendiumId("ember-heart")),
    ).toBe("recorded");

    comp = recordEvolutionChosen(comp, "frost", 1);

    // Save into slot-1 while slot-2 remains untouched
    const slot1 = createFreshSaveSlot("slot-1", "player-a");
    slot1.progression.metaFlags = writeCompendiumToFlags(
      slot1.progression.metaFlags,
      comp,
    );
    saveSaveSlot(slot1, storage);

    const slot2 = createFreshSaveSlot("slot-2", "player-a");
    saveSaveSlot(slot2, storage);

    const loaded1 = loadSaveSlot("slot-1", storage);
    const loaded2 = loadSaveSlot("slot-2", storage);
    expect(loaded1?.progression.metaFlags[META_FLAG_COMPENDIUM]).toBeDefined();

    const hydrated1 = readCompendiumFromFlags(loaded1?.progression.metaFlags);
    const hydrated2 = readCompendiumFromFlags(loaded2?.progression.metaFlags);

    expect(
      getCompendiumEntryState(
        hydrated1,
        getTier1EvolutionCompendiumId("frost"),
      ),
    ).toBe("recorded");
    expect(
      getCompendiumEntryState(
        hydrated2,
        getTier1EvolutionCompendiumId("frost"),
      ),
    ).toBe("unseen");
  });
});

describe("Compendium browsing", () => {
  test("keeps hidden results and gear out of search and cross-links", () => {
    const weapon = COMPENDIUM_CATALOG_BY_ID["weapon:melee:punch"];
    const gem = COMPENDIUM_CATALOG_BY_CATEGORY.gems[0];
    if (!weapon || !gem) throw new Error("Missing starter gear");
    let book = recordCompendiumDiscovery(
      createEmptyCompendiumState(),
      weapon.id,
      "2025-03-01",
    );
    book = recordCompendiumSighting(book, gem.id, "2025-03-02");
    expect(recentPages(book)[0]).toBe(gem);
    expect(browseChapter(book, "gems", "All", "all", gem.name)).toEqual([]);
    expect(browseChapter(book, "gems", "Sighted", "all", "")).toEqual([gem]);
    expect(relatedGear(book, weapon)).toEqual([]);
    book = recordCompendiumDiscovery(book, gem.id);
    expect(relatedGear(book, weapon)).toEqual([gem]);
    expect(relatedGear(book, gem)).toEqual([weapon]);
    expect(browseChapter(book, "gems", "Recorded", "melee", gem.name)).toEqual([
      gem,
    ]);
    expect(
      browseChapter(book, "gems", "Missing", "all", "").includes(gem),
    ).toBe(false);
    expect(browseChapter(book, "enemies", "All", "floor-4", "")).toHaveLength(
      1,
    );
  });
  test("does not reveal distant party kills, through-wall sightings, or predicted kills", () => {
    const game = createWildsGameplayState(1);
    const enemy = game.enemies[0];
    if (!enemy) throw new Error("Missing enemy");
    game.enemies = [enemy];
    enemy.position = { x: 3, y: 0 };
    const tracker = createCompendiumRunTracker();
    const origin = { x: 0, y: 0 };
    const id = resolveEnemyCompendiumId(enemy.name, enemy.isBoss);
    if (!id) throw new Error("Unknown species");
    let state = syncCompendiumFromGameplay(
      createEmptyCompendiumState(),
      game,
      origin,
      tracker,
      undefined,
      [{ a: { x: 2, y: -4 }, b: { x: 2, y: 4 } }],
    );
    expect(state.entries[id]).toBeUndefined();
    game.enemies = [];
    state = syncCompendiumFromGameplay(state, game, origin, tracker);
    expect(state.entries[id]).toBeUndefined();
    game.enemies = [enemy];
    state = syncCompendiumFromGameplay(state, game, origin, tracker);
    game.enemies = [];
    state = syncCompendiumFromGameplay(
      state,
      game,
      origin,
      tracker,
      undefined,
      [],
      new Set(),
    );
    expect(state.entries[id]?.state).toBe("seen");
    state = syncCompendiumFromGameplay(
      state,
      game,
      origin,
      tracker,
      undefined,
      [],
      new Set([enemy.id]),
    );
    expect(state.entries[id]?.count).toBe(1);
  });
  test("includes alternate enemy rolls and flags newly earned field notes once", () => {
    expect(resolveEnemyCompendiumId("Icebound Relay")).toBeTruthy();
    expect(resolveEnemyCompendiumId("Briar Sniper")).toBeTruthy();
    const id = "enemy:moss-slime";
    let book = createEmptyCompendiumState();
    for (let i = 0; i < 5; i++)
      book = recordCompendiumDiscovery(
        markAllCompendiumEntriesViewed(book),
        id,
        undefined,
        true,
      );
    expect(book.entries[id]?.unviewed).toBe(true);
    book = recordCompendiumDiscovery(
      markAllCompendiumEntriesViewed(book),
      id,
      undefined,
      true,
    );
    expect(book.entries[id]?.unviewed).toBeUndefined();
  });
});

describe("Evolution gem trees", () => {
  test("connects every apex to exactly one specialization and element using distinct gem art", () => {
    const art = new Set<string>();
    expect(evolutionTrees).toHaveLength(3);
    for (const tree of evolutionTrees) {
      expect(tree.nodes).toHaveLength(13);
      expect(new Set(tree.nodes.map((n) => `${n.row}:${n.column}`)).size).toBe(
        13,
      );
      for (const { entry, column } of tree.nodes) {
        const form = entry.evolution;
        if (!form) throw new Error("Missing form");
        art.add(getEvolutionOrbVisualPath(form.affinity, form.formId));
        const route = evolutionRoute(entry);
        expect(route).toHaveLength(column);
        expect(route[0]).toBe(tree.root);
        if (column === 3) {
          expect(route.map((e) => e.evolution?.unlockLevel)).toEqual([
            10, 20, 30,
          ]);
          expect(adjacentGem(tree, entry, "ArrowLeft")).toBe(route[1]?.id);
        }
      }
    }
    expect(art.size).toBe(39);
  });
  test("visible offers reveal only their gems, not their forms or descendants", () => {
    const point = { x: 0, y: 0 };
    const { gameplay } = advanceToNextEvolutionMilestone(
      createWildsGameplayState(1),
      point,
    );
    const book = syncCompendiumFromGameplay(
      createEmptyCompendiumState(),
      gameplay,
      point,
      createCompendiumRunTracker(),
    );
    expect(summarizeCompendiumProgress(book).byCategory.evolutions.seen).toBe(
      3,
    );
    for (const tree of evolutionTrees) {
      expect(gemLabel(book, tree.root)).toBe("Sighted");
      for (const node of tree.nodes.slice(1))
        expect(gemLabel(book, node.entry)).toBe("Unknown");
      expect(
        gemLabel(recordCompendiumDiscovery(book, tree.root.id), tree.root),
      ).toBe(tree.root.name);
    }
  });
});
