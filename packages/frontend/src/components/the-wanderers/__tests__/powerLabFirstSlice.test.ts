import { describe, expect, test } from "bun:test";
import { ABILITY_CATALOG } from "../logic/abilities";
import {
  getEquippedAbilityInSlot,
  setEquippedAbilityAtSlot,
} from "../logic/gameplayLoop";
import {
  applyCompatibilityAutoFix,
  createConductThreeTargetScenario,
  createLaunchBounceScenario,
  createSeededRng,
  DEMO_BOUNCE_WITHOUT_LAUNCH_RECIPE,
  DEMO_CONDUCT_RECIPE,
  DEMO_LAUNCH_BOUNCE_AFTERSHOCK_RECIPE,
  DEMO_WET_ONLY_RECIPE,
  draftToPowerRecipe,
  executePowerCommand,
  type KeyValueStorageLike,
  loadSavedRecipesFromStorage,
  powerRecipeToDraft,
  saveRecipeToStorage,
  stepDeterministicCombat,
  validateRecipeCompatibility,
  type WanderersDomainEvent,
} from "../logic/powerLab";
import { buildPowerStudy, STUDY_FPS } from "../logic/powerStudy";
import {
  buildCustomAbilityFromDraft,
  createDefaultSandboxDraft,
} from "../logic/sandboxBuilder";

function createMemoryStorage(): KeyValueStorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, val) => {
      map.set(key, val);
    },
  };
}

describe("Power Lab Wave A1 · First Vertical Slice & Parity", () => {
  test("Demo 1: Cone x3 + Homing + [Wet, Shock] equips in Slot 2, triggers Conduct to wet targets, skips dry control target, and saves/reloads", () => {
    const baseDraft = createDefaultSandboxDraft();
    const assembledDraft = {
      ...baseDraft,
      abilityFamily: "ranged" as const,
      rangedImpactStatuses: ["wet", "shock"] as const,
      rangedKeys: ["coneTriple", "homing"] as const,
      root: "ability" as const,
    };

    // Save and reload round-trip
    const storage = createMemoryStorage();
    const authored = draftToPowerRecipe(
      {
        ...assembledDraft,
        rangedImpactStatuses: [...assembledDraft.rangedImpactStatuses],
        rangedKeys: [...assembledDraft.rangedKeys],
      },
      "slot2-conduct",
    );
    const saved = saveRecipeToStorage(authored, {
      name: "Conduct Triad",
      scenarioSeed: 42,
      storage,
    });
    expect(saved.ok).toBe(true);
    const reloadedEntries = loadSavedRecipesFromStorage(storage);
    expect(reloadedEntries).toHaveLength(1);
    const firstReloaded = reloadedEntries[0];
    if (!firstReloaded) throw new Error("Expected saved entry");
    const reloadedDraft = powerRecipeToDraft(firstReloaded.recipe, baseDraft);
    expect(reloadedDraft.rangedKeys).toEqual(["coneTriple", "homing"]);
    expect(reloadedDraft.rangedImpactStatuses).toEqual(["wet", "shock"]);

    // Equip in Slot 2 (slotIndex: 1) while Slot 1 (slotIndex: 0) stays empty!
    let state = createConductThreeTargetScenario();
    const rng = createSeededRng(42);
    const equipStep = executePowerCommand(
      state.wanderer,
      state.gameplay,
      state.runtime,
      {
        actorId: "player",
        clientTick: 0,
        kind: "equip-recipe",
        recipe: firstReloaded.recipe,
        seq: 1,
        slotIndex: 1,
      },
      undefined,
      rng,
    );
    expect(getEquippedAbilityInSlot(equipStep.gameplay, 0)).toBeUndefined();
    expect(getEquippedAbilityInSlot(equipStep.gameplay, 1)?.id).toBe(
      "slot2-conduct",
    );

    // Fire through hotbar Slot 2 (`slot: 1`) and step 60 frames @ 30 FPS
    state = {
      gameplay: equipStep.gameplay,
      runtime: equipStep.runtime,
      wanderer: equipStep.wanderer,
    };
    const liveEvents: WanderersDomainEvent[] = [];
    let sawConductCue = false;

    for (let tick = 0; tick <= STUDY_FPS * 2; tick += 1) {
      const commands =
        tick === 0
          ? ([
              {
                actorId: "player",
                aim: { x: 1, y: 0 },
                clientTick: 0,
                inputPhase: "press",
                kind: "cast-slot",
                seq: 2,
                slot: 1,
              },
            ] as const)
          : [];
      if (tick === 0) {
        const castOnly = executePowerCommand(
          state.wanderer,
          state.gameplay,
          state.runtime,
          commands[0],
          undefined,
          rng,
        );
        state = {
          gameplay: castOnly.gameplay,
          runtime: castOnly.runtime,
          wanderer: castOnly.wanderer,
        };
        liveEvents.push(...castOnly.domainEvents);
        continue;
      }
      const stepped = stepDeterministicCombat(state, [], 1 / STUDY_FPS, rng);
      state = {
        gameplay: stepped.gameplay,
        runtime: stepped.runtime,
        wanderer: stepped.wanderer,
      };
      liveEvents.push(...stepped.domainEvents);
      if (stepped.visualCues.some((c) => c.kind === "conduct-arc")) {
        sawConductCue = true;
      }
    }

    // Conduct reaction fired, jumped to wet targets 2 & 3, and left dry control target untouched!
    const conductEvents = liveEvents.filter(
      (e) => e.kind === "reaction-triggered" && e.reactionId === "conduct",
    );
    expect(conductEvents.length).toBeGreaterThanOrEqual(1);
    expect(sawConductCue).toBe(true);

    const secondaryJumpHits = liveEvents.filter(
      (e) => e.kind === "damage-dealt" && e.tags.includes("secondary-jump"),
    );
    expect(secondaryJumpHits.length).toBeGreaterThanOrEqual(2);
    expect(
      secondaryJumpHits.some((e) => e.targetId === "target-dry-control"),
    ).toBe(false);

    const dryTarget = state.gameplay.enemies.find(
      (e) => e.id === "target-dry-control",
    );
    expect(dryTarget?.health).toBe(160);

    // Parity check against `buildPowerStudy` with identical draft & seed 42
    const previewStudy = buildPowerStudy(reloadedDraft, { seed: 42 });
    expect(previewStudy.contact).toBeGreaterThan(0);
    const lastFrame = previewStudy.frames[previewStudy.frames.length - 1];
    if (!lastFrame) throw new Error("Expected final study frame");
    const previewFinalEnemies = lastFrame.enemies;
    expect(
      previewFinalEnemies.map((e) => ({ health: e.health, id: e.id })),
    ).toEqual(
      state.gameplay.enemies.map((e) => ({ health: e.health, id: e.id })),
    );
    expect(
      previewStudy.domainEvents.map((e) => ({
        damage: e.damage,
        kind: e.kind,
        reactionId: e.reactionId,
        statusId: e.statusId,
        targetId: e.targetId,
      })),
    ).toEqual(
      liveEvents.map((e) => ({
        damage: e.damage,
        kind: e.kind,
        reactionId: e.reactionId,
        statusId: e.statusId,
        targetId: e.targetId,
      })),
    );
  });

  test("Demo 1 negative control: Wet alone applies Wet status without triggering Conduct", () => {
    let state = createConductThreeTargetScenario();
    const rng = createSeededRng(42);
    const castRes = executePowerCommand(
      state.wanderer,
      state.gameplay,
      state.runtime,
      {
        actorId: "player",
        aim: { x: 1, y: 0 },
        clientTick: 0,
        kind: "test-cast",
        recipe: DEMO_WET_ONLY_RECIPE,
        seq: 1,
      },
      undefined,
      rng,
    );
    state = {
      gameplay: castRes.gameplay,
      runtime: castRes.runtime,
      wanderer: castRes.wanderer,
    };
    const events: WanderersDomainEvent[] = [...castRes.domainEvents];
    for (let i = 0; i < 45; i += 1) {
      const step = stepDeterministicCombat(state, [], 1 / 30, rng);
      state = {
        gameplay: step.gameplay,
        runtime: step.runtime,
        wanderer: step.wanderer,
      };
      events.push(...step.domainEvents);
    }

    expect(
      events.some((e) => e.kind === "status-applied" && e.statusId === "wet"),
    ).toBe(true);
    expect(
      events.some(
        (e) => e.kind === "reaction-triggered" && e.reactionId === "conduct",
      ),
    ).toBe(false);
  });

  test("Demo 2: Launch -> Ground Bounce -> delayed Aftershock triggers airborne, delayed aftershock, and exactly one landing bounce per launch", () => {
    let state = createLaunchBounceScenario();
    const rng = createSeededRng(7);
    const castRes = executePowerCommand(
      state.wanderer,
      state.gameplay,
      state.runtime,
      {
        actorId: "player",
        aim: { x: 1, y: 0 },
        clientTick: 0,
        kind: "test-cast",
        recipe: DEMO_LAUNCH_BOUNCE_AFTERSHOCK_RECIPE,
        seq: 1,
      },
      undefined,
      rng,
    );
    state = {
      gameplay: castRes.gameplay,
      runtime: castRes.runtime,
      wanderer: castRes.wanderer,
    };
    const allEvents: WanderersDomainEvent[] = [...castRes.domainEvents];

    // Immediately after cast: target-launch is airborne
    expect(
      allEvents.filter(
        (e) => e.kind === "airborne-launched" && e.targetId === "target-launch",
      ),
    ).toHaveLength(1);
    expect(
      state.runtime.enemyRuntime["target-launch"]?.airborne,
    ).not.toBeNull();

    // Advance 45 frames (1.5s @ 30Hz) past both Aftershock (0.45s) and Landing (0.75s)
    for (let i = 0; i < 45; i += 1) {
      const step = stepDeterministicCombat(state, [], 1 / 30, rng);
      state = {
        gameplay: step.gameplay,
        runtime: step.runtime,
        wanderer: step.wanderer,
      };
      allEvents.push(...step.domainEvents);
    }

    // Exactly ONE landing event per launched enemy, ONE aftershock per hit, and Ground Bounce hit nearby peer!
    const landings = allEvents.filter(
      (e) => e.kind === "airborne-landed" && e.targetId === "target-launch",
    );
    expect(landings).toHaveLength(1);

    const aftershocks = allEvents.filter(
      (e) => e.kind === "scheduled-strike-fired",
    );
    expect(aftershocks.length).toBeGreaterThanOrEqual(1);

    const bounceDamageEvents = allEvents.filter(
      (e) =>
        e.kind === "damage-dealt" &&
        e.tags.includes("melee-behavior:ground-bounce"),
    );
    expect(bounceDamageEvents.length).toBeGreaterThanOrEqual(2);
    expect(bounceDamageEvents.some((e) => e.targetId === "target-nearby")).toBe(
      true,
    );
  });

  test("Demo 2 prerequisite check: removing Launch explains why Ground Bounce needs an airborne source and supports 1-click auto-fix", () => {
    const diagnostics = validateRecipeCompatibility(
      DEMO_BOUNCE_WITHOUT_LAUNCH_RECIPE,
    );
    const reqDiag = diagnostics.find((d) => d.kind === "requires");
    expect(reqDiag).toBeDefined();
    expect(reqDiag?.featureId).toBe("melee-behavior:ground-bounce");
    expect(reqDiag?.message).toContain("Launch");
    expect(reqDiag?.autoFixFeatureId).toBe("melee-behavior:launch");

    // Rejected cast spends zero mana
    const scene = createLaunchBounceScenario();
    const rejected = executePowerCommand(
      scene.wanderer,
      scene.gameplay,
      scene.runtime,
      {
        actorId: "player",
        aim: { x: 1, y: 0 },
        clientTick: 0,
        kind: "test-cast",
        recipe: DEMO_BOUNCE_WITHOUT_LAUNCH_RECIPE,
        seq: 1,
      },
    );
    expect(rejected.resourceDeltas.manaSpent).toBe(0);
    expect(rejected.wanderer.mana).toBe(scene.wanderer.mana);
    expect(
      rejected.domainEvents.some((e) => e.kind === "ability-rejected"),
    ).toBe(true);

    if (!reqDiag?.autoFixFeatureId) {
      throw new Error("Expected autoFixFeatureId on requires diagnostic");
    }
    // 1-click auto-fix adds Launch and passes validation
    const fixed = applyCompatibilityAutoFix(
      DEMO_BOUNCE_WITHOUT_LAUNCH_RECIPE,
      reqDiag.autoFixFeatureId,
    );
    const afterFixDiagnostics = validateRecipeCompatibility(fixed);
    expect(
      afterFixDiagnostics.some(
        (d) => d.kind === "requires" || d.kind === "incompatible",
      ),
    ).toBe(false);
  });

  test("isolated test-cast never overwrites equipped slots or clears unrelated cooldowns", () => {
    const scene = createConductThreeTargetScenario();
    let g = setEquippedAbilityAtSlot(
      scene.gameplay,
      0,
      ABILITY_CATALOG["ink-brand"],
    );
    g = {
      ...g,
      abilityCooldowns: { "ink-brand": 3.5 },
    };

    const testCast = executePowerCommand(scene.wanderer, g, scene.runtime, {
      actorId: "player",
      aim: { x: 1, y: 0 },
      clientTick: 0,
      kind: "test-cast",
      recipe: DEMO_CONDUCT_RECIPE,
      seq: 10,
    });

    expect(getEquippedAbilityInSlot(testCast.gameplay, 0)?.id).toBe(
      "ink-brand",
    );
    expect(testCast.gameplay.abilityCooldowns["ink-brand"]).toBe(3.5);
    expect(testCast.resourceDeltas.manaSpent).toBe(
      DEMO_CONDUCT_RECIPE.costs.manaCost,
    );

    // Also verify buildCustomAbilityFromDraft preserves recipe
    const customAb = buildCustomAbilityFromDraft(
      {
        ...createDefaultSandboxDraft(),
        rangedImpactStatuses: ["wet", "shock"],
        rangedKeys: ["coneTriple", "homing"],
      },
      "draft-check",
    );
    expect(customAb.powerRecipe).toBeDefined();
  });
});
