import { describe, expect, test } from "bun:test";
import {
  POWER_MAX_IMPORT_BYTES,
  POWER_MAX_NODE_DEPTH,
  type PowerEffectNode,
  type PowerRecipe,
} from "@resync-game-framework/api";
import type { ItemDefinition } from "../data/regionContent";
import {
  createDefaultPowerRegistry,
  DEFAULT_ARENA_SCENARIO_CONFIG,
  DEMO_CONDUCT_RECIPE,
  DEMO_LAUNCH_BOUNCE_AFTERSHOCK_RECIPE,
  type KeyValueStorageLike,
  POWER_LAB_STORAGE_KEY,
  type PowerNodeRegistry,
  registerPowerNode,
  saveRecipeToStorage,
} from "../logic/powerLab";
import {
  cloneJsonSafe,
  compareRecipesSideBySide,
  createPowerLibraryStore,
  diffPowerRecipes,
  exportLibraryBundleJson,
  exportRecipeJson,
  exportSubtreeJson,
  importLibraryBundleJson,
  importRecipeJson,
  importSubtreeJson,
  migrateLibraryStoragePayload,
  migratePowerRecipe,
  POWER_LIBRARY_MAX_HISTORY,
  POWER_LIBRARY_MAX_RECENT_TESTS,
  POWER_LIBRARY_MAX_REVISIONS,
  POWER_LIBRARY_SCHEMA_VERSION,
  POWER_LIBRARY_STORAGE_KEY,
  type PowerLibraryBundle,
  validatePowerEffectSubtree,
  validateUntrustedPowerRecipe,
} from "../logic/powerLibrary";

function createMemoryStorage(initial?: Record<string, string>): {
  data: Map<string, string>;
  storage: KeyValueStorageLike;
} {
  const data = new Map<string, string>(
    initial ? Object.entries(initial) : undefined,
  );
  return {
    data,
    storage: {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, val) => {
        data.set(key, val);
      },
    },
  };
}

function createQuotaThrowingStorage(
  initial?: Record<string, string>,
  throwAfterWrites = 0,
): {
  data: Map<string, string>;
  storage: KeyValueStorageLike;
  writesAttempted: () => number;
} {
  const data = new Map<string, string>(
    initial ? Object.entries(initial) : undefined,
  );
  let writes = 0;
  return {
    data,
    storage: {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, val) => {
        writes += 1;
        if (writes > throwAfterWrites) {
          const err = new Error("Simulated storage quota exceeded");
          err.name = "QuotaExceededError";
          throw err;
        }
        data.set(key, val);
      },
    },
    writesAttempted: () => writes,
  };
}

function makeClock(
  startMs = Date.parse("2026-01-01T00:00:00.000Z"),
): () => string {
  let ms = startMs;
  return () => {
    const iso = new Date(ms).toISOString();
    ms += 1000;
    return iso;
  };
}

const SAMPLE_ITEM: ItemDefinition = {
  attackBonus: 4,
  color: "#38bdf8",
  description: "Boosts storm arcs.",
  flavor: "Smells like rain.",
  id: "storm-signet",
  maxHealthBonus: 15,
  moveSpeedBonus: 0.25,
  name: "Storm Signet",
  rarity: "relic",
  shortTag: "STRM",
};

function makeNestedNodes(depth: number, prefix = "n"): PowerEffectNode[] {
  const node: PowerEffectNode = {
    category: "status",
    duration: { kind: "seconds", seconds: 2 },
    featureId: "status:wet",
    nodeId: `${prefix}-${depth}`,
    params: { durationSeconds: 2, magnitude: 1 },
    timing: "on-impact",
  };
  if (depth > 0) {
    node.children = makeNestedNodes(depth - 1, prefix);
  }
  return [node];
}

describe("Power Lab Wave C4 · PowerLibraryStore & Interchange", () => {
  test("full round-trip persistence across store instances for recipes, subtrees, items, loadouts, scenarios, seeds, and recent tests", () => {
    const mem = createMemoryStorage();
    const clock = makeClock();
    const store = createPowerLibraryStore({
      initialSeed: 123,
      now: clock,
      storage: mem.storage,
    });

    const r1 = store.saveRecipe(DEMO_CONDUCT_RECIPE, {
      favorite: true,
      id: "build-conduct",
      name: "Conduct Build",
      scenarioSeed: 99,
    });
    expect(r1.ok).toBe(true);

    const r2 = store.saveRecipe(DEMO_LAUNCH_BOUNCE_AFTERSHOCK_RECIPE, {
      id: "build-slam",
      name: "Slam Build",
    });
    expect(r2.ok).toBe(true);

    const sub = store.saveSubtree({
      description: "Wet then Shock combo pair",
      favorite: true,
      id: "sub-wet-shock",
      name: "Wet + Shock Pair",
      nodes: DEMO_CONDUCT_RECIPE.nodes.slice(2),
      tags: ["reaction", "conduct"],
    });
    expect(sub.ok).toBe(true);

    const item = store.saveItem({
      favorite: true,
      item: SAMPLE_ITEM,
      linkedRecipeId: "build-conduct",
      tags: ["relic"],
    });
    expect(item.ok).toBe(true);

    const scenario = store.saveScenario({
      config: { ...DEFAULT_ARENA_SCENARIO_CONFIG, seed: 777, targetCount: 4 },
      description: "Four-target test bench",
      favorite: true,
      id: "scen-quad",
      name: "Quad Triad",
    });
    expect(scenario.ok).toBe(true);

    const loadout = store.saveLoadout({
      auraRecipeIds: [],
      description: "Demo loadout",
      favorite: true,
      id: "loadout-main",
      itemIds: ["storm-signet"],
      name: "Storm Slammer",
      passiveRecipeIds: [],
      scenarioId: "scen-quad",
      seed: 777,
      slotRecipeIds: ["build-conduct", "build-slam", null],
      tags: ["demo"],
    });
    expect(loadout.ok).toBe(true);

    const rec = store.recordRecentTest({
      measuredDps: 42.5,
      measuredTotalDamage: 120,
      recipeId: "build-conduct",
      recipeName: "Conduct Build",
      scenarioPresetId: "conduct-triad",
      scenarioSeed: 777,
    });
    expect(rec.ok).toBe(true);

    expect(store.setActiveDraft(DEMO_CONDUCT_RECIPE, "Load conduct").ok).toBe(
      true,
    );
    expect(store.setDefaultSeed(2026).ok).toBe(true);

    // Reload into a brand new store instance
    const reloaded = createPowerLibraryStore({
      now: clock,
      storage: mem.storage,
    });
    const snap = reloaded.getSnapshot();
    expect(snap.schemaVersion).toBe(POWER_LIBRARY_SCHEMA_VERSION);
    expect(snap.storageStatus).toBe("ready");
    expect(snap.defaultSeed).toBe(2026);
    expect(snap.recipes).toHaveLength(2);
    expect(snap.subtrees).toHaveLength(1);
    expect(snap.items).toHaveLength(1);
    expect(snap.scenarios).toHaveLength(1);
    expect(snap.loadouts).toHaveLength(1);
    expect(snap.recentTests).toHaveLength(1);
    expect(snap.activeDraft?.id).toBe(DEMO_CONDUCT_RECIPE.id);
    expect(snap.loadouts[0]?.slotRecipeIds).toEqual([
      "build-conduct",
      "build-slam",
      null,
    ]);
  });

  test("named save, duplicate, favorite toggle, filtering, revision cap & restore, and delete reference cleanup", () => {
    const mem = createMemoryStorage();
    const store = createPowerLibraryStore({
      now: makeClock(),
      storage: mem.storage,
    });

    // Save initial and perform more updates than POWER_LIBRARY_MAX_REVISIONS
    const base = cloneJsonSafe(DEMO_CONDUCT_RECIPE);
    expect(store.saveRecipe(base, { id: "rev-build", name: "Rev v0" }).ok).toBe(
      true,
    );
    for (let i = 1; i <= POWER_LIBRARY_MAX_REVISIONS + 5; i += 1) {
      const next: PowerRecipe = {
        ...cloneJsonSafe(base),
        costs: { ...base.costs, manaCost: 10 + i },
      };
      expect(
        store.saveRecipe(next, { id: "rev-build", name: `Rev v${i}` }).ok,
      ).toBe(true);
    }

    const revisions = store.listRevisions("rev-build");
    expect(revisions).toHaveLength(POWER_LIBRARY_MAX_REVISIONS);
    const oldestMana = revisions[0]?.recipe.costs.manaCost;
    const currentBeforeRestore =
      store.getRecipe("rev-build")?.recipe.costs.manaCost;
    expect(currentBeforeRestore).toBe(10 + POWER_LIBRARY_MAX_REVISIONS + 5);

    // Restore oldest retained revision (current version becomes archived)
    const restored = store.restoreRevision("rev-build", 0);
    expect(restored.ok).toBe(true);
    expect(store.getRecipe("rev-build")?.recipe.costs.manaCost).toBe(
      oldestMana,
    );
    const afterRestoreRevs = store.listRevisions("rev-build");
    expect(
      afterRestoreRevs[afterRestoreRevs.length - 1]?.recipe.costs.manaCost,
    ).toBe(currentBeforeRestore);

    // Duplicate & favorite
    const dup1 = store.duplicateRecipe("rev-build");
    const dup2 = store.duplicateRecipe("rev-build");
    expect(dup1.ok).toBe(true);
    expect(dup2.ok).toBe(true);
    if (dup1.ok && dup2.ok) {
      expect(dup1.data.id).not.toBe(dup2.data.id);
      expect(dup1.data.favorite).toBe(false);
      expect(dup1.data.revisions).toHaveLength(0);
    }

    expect(store.toggleFavoriteRecipe("rev-build").ok).toBe(true);
    expect(store.listRecipes({ favoriteOnly: true })).toHaveLength(1);
    expect(store.listRecipes({ search: "copy" })).toHaveLength(2);
    expect(store.listRecipes({ tag: "demo-1" })).toHaveLength(3);

    // Link item & loadout then delete recipe -> references cleaned cleanly
    expect(
      store.saveItem({ item: SAMPLE_ITEM, linkedRecipeId: "rev-build" }).ok,
    ).toBe(true);
    expect(
      store.saveLoadout({
        itemIds: ["storm-signet"],
        name: "Linked Loadout",
        slotRecipeIds: ["rev-build", null, null],
      }).ok,
    ).toBe(true);

    expect(store.deleteRecipe("rev-build").ok).toBe(true);
    expect(store.getRecipe("rev-build")).toBeUndefined();
    expect(store.getItem("storm-signet")?.linkedRecipeId).toBeUndefined();
    expect(store.listLoadouts()[0]?.slotRecipeIds).toEqual([null, null, null]);
  });

  test("recent tests ring buffer and bounded undo/redo draft history stack", () => {
    const mem = createMemoryStorage();
    const store = createPowerLibraryStore({
      now: makeClock(),
      storage: mem.storage,
    });

    for (let i = 0; i < POWER_LIBRARY_MAX_RECENT_TESTS + 7; i += 1) {
      const res = store.recordRecentTest({
        id: `run-${i}`,
        measuredDps: i * 10,
        recipeId: "demo-wet-shock-conduct",
        recipeName: "Stormwake Triad",
        scenarioPresetId: "conduct-triad",
        scenarioSeed: i,
      });
      expect(res.ok).toBe(true);
    }
    const recent = store.listRecentTests();
    expect(recent).toHaveLength(POWER_LIBRARY_MAX_RECENT_TESTS);
    expect(recent[0]?.id).toBe(`run-${POWER_LIBRARY_MAX_RECENT_TESTS + 6}`);
    expect(recent[recent.length - 1]?.id).toBe("run-7");

    // Draft undo/redo bounded stack
    for (let i = 0; i <= POWER_LIBRARY_MAX_HISTORY + 5; i += 1) {
      const next: PowerRecipe = {
        ...cloneJsonSafe(DEMO_CONDUCT_RECIPE),
        costs: { ...DEMO_CONDUCT_RECIPE.costs, manaCost: i },
      };
      expect(store.setActiveDraft(next, `Edit ${i}`).ok).toBe(true);
    }
    expect(store.getSnapshot().history.past).toHaveLength(
      POWER_LIBRARY_MAX_HISTORY,
    );
    expect(store.canUndo()).toBe(true);
    expect(store.canRedo()).toBe(false);

    const u1 = store.undo();
    expect(u1.ok).toBe(true);
    if (u1.ok) {
      expect(u1.data.costs.manaCost).toBe(POWER_LIBRARY_MAX_HISTORY + 4);
    }
    expect(store.canRedo()).toBe(true);

    const r1 = store.redo();
    expect(r1.ok).toBe(true);
    if (r1.ok) {
      expect(r1.data.costs.manaCost).toBe(POWER_LIBRARY_MAX_HISTORY + 5);
    }

    // Branching after undo clears redo
    expect(store.undo().ok).toBe(true);
    expect(store.canRedo()).toBe(true);
    expect(
      store.setActiveDraft({
        ...cloneJsonSafe(DEMO_CONDUCT_RECIPE),
        costs: { ...DEMO_CONDUCT_RECIPE.costs, manaCost: 99 },
      }).ok,
    ).toBe(true);
    expect(store.canRedo()).toBe(false);

    store.clearHistory();
    expect(store.canUndo()).toBe(false);
    expect(store.getActiveDraft()?.costs.manaCost).toBe(99);
  });

  test("side-by-side recipe diff detects metadata, numeric deltas, added/removed/modified/reordered nodes", () => {
    const left = cloneJsonSafe(DEMO_CONDUCT_RECIPE);
    const right = cloneJsonSafe(DEMO_CONDUCT_RECIPE);
    right.name = "Stormwake Quad";
    right.costs.manaCost = 22;
    right.geometry.count = 4;

    // Reorder wet/shock, tweak wet duration, remove homing, add burn
    const cone = right.nodes.find((n) => n.nodeId === "n-cone-3");
    const wet = right.nodes.find((n) => n.nodeId === "n-wet");
    const shock = right.nodes.find((n) => n.nodeId === "n-shock");
    if (!cone || !wet || !shock) throw new Error("Expected demo nodes");
    wet.params = { ...wet.params, durationSeconds: 6.5 };
    right.nodes = [
      cone,
      shock,
      wet,
      {
        category: "status",
        duration: { kind: "seconds", seconds: 3 },
        featureId: "status:burn",
        nodeId: "n-burn",
        params: { durationSeconds: 3, magnitude: 5 },
        timing: "on-impact",
      },
    ];

    const identical = diffPowerRecipes(left, cloneJsonSafe(left));
    expect(identical.hasDifferences).toBe(false);

    const diff = diffPowerRecipes(left, right);
    expect(diff.hasDifferences).toBe(true);
    expect(diff.nodeSummary).toEqual({
      added: 1,
      modified: 1,
      removed: 1,
      reordered: 1,
      unchanged: 1,
    });
    const manaDiff = diff.fieldDiffs.find((f) => f.field === "costs.manaCost");
    expect(manaDiff?.numericDelta).toBe(7);

    const comparison = compareRecipesSideBySide(left, right);
    expect(comparison.summary).toContain("3 field(s) changed");
    expect(comparison.summary).toContain("1 node(s) added");
    expect(comparison.summary).toContain("1 node(s) removed");
    expect(comparison.summary).toContain("1 node(s) modified");
    expect(comparison.summary).toContain("1 node(s) reordered");
    expect(
      comparison.rows.some(
        (r) => r.label === "Mana Cost" && r.deltaLabel === "+7",
      ),
    ).toBe(true);
  });

  test("strict fail-closed validation rejects stale versions, bad IDs, non-finite numbers, bad enums, cycles, depth, size, fan-out, prototype pollution, credentials, buffers, and unknown featureIds", () => {
    // 1. Stale & future schemaVersion
    for (const badVersion of [0, 2, 99, "1", null, undefined]) {
      const candidate = {
        ...cloneJsonSafe(DEMO_CONDUCT_RECIPE),
        schemaVersion: badVersion,
      };
      const res = validateUntrustedPowerRecipe(candidate);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.code).toBe("UNSUPPORTED_VERSION");
    }

    // 2. Non-finite numbers (NaN, Infinity, -Infinity) & out-of-range bounds
    for (const badMana of [Number.NaN, Number.POSITIVE_INFINITY, -5, 999999]) {
      const candidate = {
        ...cloneJsonSafe(DEMO_CONDUCT_RECIPE),
        costs: { ...DEMO_CONDUCT_RECIPE.costs, manaCost: badMana },
      };
      expect(validateUntrustedPowerRecipe(candidate).ok).toBe(false);
    }

    // 3. Invalid IDs & enums
    const badId = {
      ...cloneJsonSafe(DEMO_CONDUCT_RECIPE),
      id: "invalid id with spaces!",
    };
    expect(validateUntrustedPowerRecipe(badId).ok).toBe(false);

    const badEnum = {
      ...cloneJsonSafe(DEMO_CONDUCT_RECIPE),
      delivery: "teleport-laser",
    };
    expect(validateUntrustedPowerRecipe(badEnum).ok).toBe(false);

    // 4. Duplicate nodeIds
    const dupNode = cloneJsonSafe(DEMO_CONDUCT_RECIPE);
    const first = dupNode.nodes[0];
    if (first) dupNode.nodes.push({ ...first });
    const dupRes = validateUntrustedPowerRecipe(dupNode);
    expect(dupRes.ok).toBe(false);

    // 5. Max depth exceeded (> POWER_MAX_NODE_DEPTH)
    const okDepth = cloneJsonSafe(DEMO_CONDUCT_RECIPE);
    okDepth.nodes = makeNestedNodes(POWER_MAX_NODE_DEPTH, "ok");
    expect(validateUntrustedPowerRecipe(okDepth).ok).toBe(true);

    const tooDeep = cloneJsonSafe(DEMO_CONDUCT_RECIPE);
    tooDeep.nodes = makeNestedNodes(POWER_MAX_NODE_DEPTH + 1, "deep");
    expect(validateUntrustedPowerRecipe(tooDeep).ok).toBe(false);

    // 6. Excessive fan-out (> 32 siblings)
    const tooWide = cloneJsonSafe(DEMO_CONDUCT_RECIPE);
    tooWide.nodes = Array.from({ length: 33 }, (_, i) => ({
      category: "status" as const,
      duration: { kind: "seconds" as const, seconds: 1 },
      featureId: "status:wet",
      nodeId: `wide-${i}`,
      params: { durationSeconds: 1, magnitude: 1 },
      timing: "on-impact" as const,
    }));
    expect(validateUntrustedPowerRecipe(tooWide).ok).toBe(false);

    // 7. Excessive byte size (> POWER_MAX_IMPORT_BYTES) including UTF-8 multibyte
    const huge = cloneJsonSafe(DEMO_CONDUCT_RECIPE);
    huge.description = "x";
    const rawHuge = JSON.stringify({
      ...huge,
      extra: "🔥".repeat(Math.ceil(POWER_MAX_IMPORT_BYTES / 3)),
    });
    expect(importRecipeJson(rawHuge).ok).toBe(false);

    // 8. Circular JS reference cycle
    const cyclic = cloneJsonSafe(DEMO_CONDUCT_RECIPE) as unknown as Record<
      string,
      unknown
    >;
    cyclic.self = cyclic;
    const cyclicRes = validateUntrustedPowerRecipe(cyclic);
    expect(cyclicRes.ok).toBe(false);
    if (!cyclicRes.ok) {
      expect(cyclicRes.errors.join(" ")).toContain("circular");
    }

    // 9. Prototype pollution keys
    const protoJson = `{"__proto__":{"polluted":true},"schemaVersion":1,"id":"x","name":"x"}`;
    expect(importRecipeJson(protoJson).ok).toBe(false);

    // 10. Non-JSON-safe objects (functions, media buffers, React refs, credentials)
    const withFn = cloneJsonSafe(DEMO_CONDUCT_RECIPE) as unknown as Record<
      string,
      unknown
    >;
    withFn.callback = () => {};
    expect(validateUntrustedPowerRecipe(withFn).ok).toBe(false);

    const withBuffer = cloneJsonSafe(DEMO_CONDUCT_RECIPE) as unknown as Record<
      string,
      unknown
    >;
    withBuffer.audio = new Uint8Array([1, 2, 3]);
    expect(validateUntrustedPowerRecipe(withBuffer).ok).toBe(false);

    const withRef = cloneJsonSafe(DEMO_CONDUCT_RECIPE) as unknown as Record<
      string,
      unknown
    >;
    withRef.domRef = { current: null };
    expect(validateUntrustedPowerRecipe(withRef).ok).toBe(false);

    const withCredential = cloneJsonSafe(
      DEMO_CONDUCT_RECIPE,
    ) as unknown as Record<string, unknown>;
    withCredential.apiKey = "secret-value";
    expect(validateUntrustedPowerRecipe(withCredential).ok).toBe(false);

    // 11. Unknown featureId via injected PowerNodeRegistry seam
    const unknownFeature = cloneJsonSafe(DEMO_CONDUCT_RECIPE);
    unknownFeature.nodes.push({
      category: "status",
      featureId: "status:totally-fake-effect",
      nodeId: "n-fake",
      params: {},
      timing: "on-impact",
    });
    expect(validateUntrustedPowerRecipe(unknownFeature).ok).toBe(false);

    // Custom injected registry accepts custom featureId that default registry rejects
    const customRegistry: PowerNodeRegistry = createDefaultPowerRegistry();
    registerPowerNode(customRegistry, {
      applicableSources: ["ability"],
      category: "status",
      compatibility: {},
      compileStep: (stats) => stats,
      explanation: "Custom test feature.",
      id: "status:custom-lab-test",
      label: "Custom Test",
      parameters: [
        {
          defaultValue: 2,
          explanation: "Bounded power",
          key: "power",
          kind: "number",
          label: "Power",
          max: 10,
          min: 1,
        },
      ],
      presentationCue: "status-badge",
      runtimeHandler: () => ({}),
      status: "playable",
    });
    const customRecipe = cloneJsonSafe(DEMO_CONDUCT_RECIPE);
    customRecipe.nodes.push({
      category: "status",
      featureId: "status:custom-lab-test",
      nodeId: "n-custom",
      params: { power: 5 },
      timing: "on-impact",
    });
    expect(validateUntrustedPowerRecipe(customRecipe).ok).toBe(false);
    expect(
      validateUntrustedPowerRecipe(customRecipe, { registry: customRegistry })
        .ok,
    ).toBe(true);

    // Parameter out-of-range rejected by injected registry descriptor bounds
    const lastCustomNode = customRecipe.nodes[customRecipe.nodes.length - 1];
    if (!lastCustomNode) throw new Error("Expected custom node");
    lastCustomNode.params = { power: 99 };
    expect(
      validateUntrustedPowerRecipe(customRecipe, { registry: customRegistry })
        .ok,
    ).toBe(false);

    // Subtree export/import round-trip & invalid rejection
    const exportedSub = exportSubtreeJson(DEMO_CONDUCT_RECIPE.nodes.slice(2));
    expect(exportedSub.ok).toBe(true);
    if (exportedSub.ok) {
      const importedSub = importSubtreeJson(exportedSub.data);
      expect(importedSub.ok).toBe(true);
    }
    expect(validatePowerEffectSubtree(makeNestedNodes(5, "bad")).ok).toBe(
      false,
    );
  });

  test("failed import (recipe, draft, bundle) leaves current library, active draft, history, and storage completely unchanged", () => {
    const mem = createMemoryStorage();
    const store = createPowerLibraryStore({
      initialDraft: DEMO_CONDUCT_RECIPE,
      now: makeClock(),
      storage: mem.storage,
    });
    expect(
      store.saveRecipe(DEMO_LAUNCH_BOUNCE_AFTERSHOCK_RECIPE, {
        id: "existing-slam",
      }).ok,
    ).toBe(true);

    const beforeSnapshot = store.getSnapshot();
    const beforeStorageRaw = mem.data.get(POWER_LIBRARY_STORAGE_KEY);

    // Bad recipe import
    const badRecipeRes = store.importRecipeIntoLibrary(
      JSON.stringify({
        ...cloneJsonSafe(DEMO_CONDUCT_RECIPE),
        schemaVersion: 99,
      }),
      { setAsActiveDraft: true },
    );
    expect(badRecipeRes.ok).toBe(false);
    expect(store.getSnapshot()).toEqual(beforeSnapshot);
    expect(mem.data.get(POWER_LIBRARY_STORAGE_KEY)).toBe(beforeStorageRaw);

    // Bad draft import
    const badDraftRes = store.importRecipeAsDraft("{ not valid json at all");
    expect(badDraftRes.ok).toBe(false);
    expect(store.getSnapshot()).toEqual(beforeSnapshot);
    expect(mem.data.get(POWER_LIBRARY_STORAGE_KEY)).toBe(beforeStorageRaw);

    // Bundle with dangling reference in replace mode
    const badBundle: PowerLibraryBundle = {
      defaultSeed: 1,
      exportedAtIso: new Date(0).toISOString(),
      items: [],
      kind: "power-library-bundle",
      loadouts: [
        {
          auraRecipeIds: [],
          createdAtIso: new Date(0).toISOString(),
          description: "",
          favorite: false,
          id: "broken-loadout",
          itemIds: [],
          name: "Broken",
          passiveRecipeIds: [],
          seed: 1,
          slotRecipeIds: ["non-existent-recipe", null, null],
          tags: [],
          updatedAtIso: new Date(0).toISOString(),
        },
      ],
      recentTests: [],
      recipes: [],
      scenarios: [],
      schemaVersion: POWER_LIBRARY_SCHEMA_VERSION,
      subtrees: [],
    };
    const badBundleRes = store.importBundleIntoLibrary(
      JSON.stringify(badBundle),
      { mode: "replace" },
    );
    expect(badBundleRes.ok).toBe(false);
    if (!badBundleRes.ok) expect(badBundleRes.code).toBe("REFERENCE_ERROR");
    expect(store.getSnapshot()).toEqual(beforeSnapshot);
    expect(mem.data.get(POWER_LIBRARY_STORAGE_KEY)).toBe(beforeStorageRaw);

    // Export/import valid bundle round-trip + merge referencing existing recipe
    const exportedBundle = store.exportBundle();
    expect(exportedBundle.ok).toBe(true);
    if (exportedBundle.ok) {
      const checked = importLibraryBundleJson(exportedBundle.data);
      expect(checked.ok).toBe(true);

      const otherStore = createPowerLibraryStore({
        now: makeClock(),
        storage: createMemoryStorage().storage,
      });
      const merged = otherStore.importBundleIntoLibrary(exportedBundle.data, {
        mode: "replace",
      });
      expect(merged.ok).toBe(true);
      expect(otherStore.listRecipes()).toHaveLength(1);
    }

    // Export helper round-trip
    const exportedRecipe = exportRecipeJson(DEMO_CONDUCT_RECIPE);
    expect(exportedRecipe.ok).toBe(true);
    if (exportedRecipe.ok) {
      expect(importRecipeJson(exportedRecipe.data).ok).toBe(true);
    }

    const validBundleJson = exportLibraryBundleJson({
      defaultSeed: 42,
      exportedAtIso: new Date(0).toISOString(),
      items: [],
      loadouts: [],
      recentTests: [],
      recipes: [],
      scenarios: [],
      subtrees: [],
    });
    expect(validBundleJson.ok).toBe(true);
  });

  test("migrations handle legacy v0 storage array, v0 object envelope, corrupted entries, and reject unsupported future versions", () => {
    // 1. Legacy v0 raw array written by coordinator storage.ts under POWER_LAB_STORAGE_KEY
    const mem = createMemoryStorage();
    const saved = saveRecipeToStorage(DEMO_CONDUCT_RECIPE, {
      favorite: true,
      name: "Legacy Build",
      scenarioSeed: 55,
      storage: mem.storage,
    });
    expect(saved.ok).toBe(true);

    const store = createPowerLibraryStore({
      now: makeClock(),
      storage: mem.storage,
    });
    expect(store.getStorageStatus()).toBe("migrated");
    expect(store.listRecipes()).toHaveLength(1);
    expect(store.listRecipes()[0]?.name).toBe("Legacy Build");
    expect(store.listRecipes()[0]?.scenarioSeed).toBe(55);
    expect(store.getWarnings().join(" ")).toContain("legacy v0 array");

    // 2. Explicit v0 recipe migration succeeds while v2 fails closed
    const v0Recipe = {
      ...cloneJsonSafe(DEMO_CONDUCT_RECIPE),
      schemaVersion: 0,
    };
    const migrated = migratePowerRecipe(v0Recipe);
    expect(migrated.ok).toBe(true);
    if (migrated.ok) {
      expect(migrated.migratedFromVersion).toBe(0);
      expect(migrated.recipe.schemaVersion).toBe(1);
    }

    const v2Recipe = {
      ...cloneJsonSafe(DEMO_CONDUCT_RECIPE),
      schemaVersion: 2,
    };
    expect(migratePowerRecipe(v2Recipe).ok).toBe(false);

    // 3. Corrupted entry inside legacy array is skipped cleanly while valid entry survives
    const mixedLegacy = migrateLibraryStoragePayload(
      JSON.stringify([
        { id: "bad", recipe: { broken: true } },
        {
          createdAtIso: new Date(0).toISOString(),
          favorite: false,
          id: "good-entry",
          name: "Good",
          recipe: DEMO_CONDUCT_RECIPE,
          revisions: [],
          scenarioSeed: 42,
          updatedAtIso: new Date(0).toISOString(),
        },
      ]),
    );
    expect(mixedLegacy.status).toBe("migrated");
    expect(mixedLegacy.payload.recipes).toHaveLength(1);
    expect(mixedLegacy.warnings.some((w) => w.includes("Skipped"))).toBe(true);

    // 4. Unsupported future stored library version degrades cleanly with warning
    const future = migrateLibraryStoragePayload(
      JSON.stringify({ recipes: [], schemaVersion: 99 }),
    );
    expect(future.status).toBe("corrupted");
    expect(future.warnings.join(" ")).toContain("Unsupported");
  });

  test("handles corrupted JSON storage, unavailable storage, and QuotaExceededError atomically without state corruption", () => {
    // 1. Corrupted JSON in primary storage
    const corruptedMem = createMemoryStorage({
      [POWER_LIBRARY_STORAGE_KEY]: "{not-valid-json",
      [POWER_LAB_STORAGE_KEY]: "also-broken",
    });
    const corruptedStore = createPowerLibraryStore({
      now: makeClock(),
      storage: corruptedMem.storage,
    });
    expect(corruptedStore.getStorageStatus()).toBe("corrupted");
    expect(corruptedStore.listRecipes()).toEqual([]);
    expect(corruptedStore.getWarnings().length).toBeGreaterThan(0);

    // 2. Unavailable storage (null) degrades gracefully to in-memory
    const memless = createPowerLibraryStore({
      now: makeClock(),
      storage: null,
    });
    expect(memless.getStorageStatus()).toBe("unavailable");
    const memlessSave = memless.saveRecipe(DEMO_CONDUCT_RECIPE);
    expect(memlessSave.ok).toBe(true);
    expect(memless.listRecipes()).toHaveLength(1);

    // 3. Throwing getItem behaves as unavailable
    const throwingReadStore = createPowerLibraryStore({
      now: makeClock(),
      storage: {
        getItem: () => {
          throw new Error("SecurityError: blocked");
        },
        setItem: () => {
          throw new Error("SecurityError: blocked");
        },
      },
    });
    expect(throwingReadStore.getStorageStatus()).toBe("unavailable");

    // 4. QuotaExceededError leaves existing library, active draft, history, and storage untouched
    const quota = createQuotaThrowingStorage(undefined, 1);
    const quotaStore = createPowerLibraryStore({
      now: makeClock(),
      storage: quota.storage,
    });
    expect(
      quotaStore.saveRecipe(DEMO_CONDUCT_RECIPE, { id: "first-build" }).ok,
    ).toBe(true);
    const snapBeforeQuota = quotaStore.getSnapshot();
    const rawBeforeQuota = quota.data.get(POWER_LIBRARY_STORAGE_KEY);

    const failSave = quotaStore.importRecipeIntoLibrary(
      DEMO_LAUNCH_BOUNCE_AFTERSHOCK_RECIPE,
      { id: "second-build", setAsActiveDraft: true },
    );
    expect(failSave.ok).toBe(false);
    if (!failSave.ok) {
      expect(failSave.code).toBe("QUOTA_EXCEEDED");
    }
    expect(quotaStore.getSnapshot()).toEqual(snapBeforeQuota);
    expect(quota.data.get(POWER_LIBRARY_STORAGE_KEY)).toBe(rawBeforeQuota);
  });
});
