import { describe, expect, test } from "bun:test";
import {
  createInitialGameplayState,
  grantDebugItem,
  spawnDebugItem,
  stepGameplayLoop,
} from "../logic/gameplayLoop";
import {
  buildCustomAbilityFromDraft,
  buildCustomItemFromDraft,
  buildSandboxSearchIndex,
  createDefaultSandboxDraft,
  getSandboxDraftSummary,
  searchSandboxEntries,
} from "../logic/sandboxBuilder";

describe("sandboxBuilder", () => {
  test("searches across every root branch and attribute preset", () => {
    const index = buildSandboxSearchIndex();
    const homingMatches = searchSandboxEntries(index, "homing");
    expect(homingMatches.some((e) => e.family === "ranged")).toBe(true);

    const bleedMatches = searchSandboxEntries(index, "bleed");
    expect(bleedMatches.some((e) => e.family === "melee")).toBe(true);

    const stormMatches = searchSandboxEntries(index, "storm");
    expect(stormMatches.length).toBeGreaterThan(0);
  });

  test("compiles a custom ranged ability with stacked projectile modifiers", () => {
    const draft = {
      ...createDefaultSandboxDraft(),
      abilityCooldown: 1.5,
      abilityFamily: "ranged" as const,
      abilityManaCost: 12,
      abilityMaxCharges: 2,
      rangedKeys: [
        "homing" as const,
        "pierceTwo" as const,
        "coneTriple" as const,
      ],
      root: "ability" as const,
    };
    const ability = buildCustomAbilityFromDraft(draft, "test-1");
    expect(ability.effect.kind).toBe("ranged-cast");
    if (ability.effect.kind === "ranged-cast") {
      expect(ability.effect.modifiers).toHaveLength(3);
    }
    expect(ability.maxCharges).toBe(2);
    expect(getSandboxDraftSummary(draft).tags).toContain("2 chg");
  });

  test("builds and spawns a custom item pedestal whose attached passives/triggers/mods activate on pickup", () => {
    const draft = {
      ...createDefaultSandboxDraft(),
      itemAttackBonus: 8,
      itemCooldownLoopIds: ["essence-of-flow" as const],
      itemHpBonus: 25,
      itemPassiveIds: ["keen-edge" as const],
      itemRangedKeys: ["boomerang" as const],
      itemTriggerIds: ["jet-slime-dodge" as const],
      root: "item" as const,
    };
    const { item, onPickup } = buildCustomItemFromDraft(draft, "relic-1");

    // 1. Grant directly applies stats + attached effects immediately
    const base = createInitialGameplayState();
    const granted = grantDebugItem(base, item, onPickup);
    expect(granted.gameplay.stats.attackDamage).toBe(
      base.stats.attackDamage + 8,
    );
    expect(granted.gameplay.passives.some((p) => p.id === "keen-edge")).toBe(
      true,
    );
    expect(
      granted.gameplay.passiveTriggers.some((t) => t.id === "jet-slime-dodge"),
    ).toBe(true);
    expect(
      granted.gameplay.cooldownRefundRules.some(
        (r) => r.id === "essence-of-flow",
      ),
    ).toBe(true);
    expect(
      granted.gameplay.rangedModifiers.some((m) => m.kind === "boomerang"),
    ).toBe(true);

    // 2. Dropping in world spawns a pedestal that applies effects when walked over
    const dropped = spawnDebugItem(base, item, { x: 0, y: 0 }, onPickup);
    const picked = stepGameplayLoop(dropped, { x: 0, y: 0 }, false, 0.05);
    expect(picked.events).toContain("pickup");
    expect(picked.gameplay.passives.some((p) => p.id === "keen-edge")).toBe(
      true,
    );
    expect(
      picked.gameplay.rangedModifiers.some((m) => m.kind === "boomerang"),
    ).toBe(true);
  });
});

import { RANGED_MODIFIER_PRESETS } from "../logic/rangedProjectiles";
import {
  flightGroups,
  sandboxLocks,
  selectModifier,
  strikeGroups,
} from "../logic/sandboxBuilder";

describe("sketchbook compatibility", () => {
  const g = createInitialGameplayState();
  test("orbit blocks flight-only traits in either order, allows volley counts, and unlocks on removal", () => {
    const d = createDefaultSandboxDraft();
    d.rangedKeys = ["orbitGuard"];
    for (const key of [
      "fastBolt",
      "farRange",
      "pierceTwo",
      "chainLightning",
      "splitShards",
      "homing",
      "recallBlade",
      "boomerang",
    ] as const) {
      expect(sandboxLocks(d, g).ranged(key)).toContain("Orbit");
      expect(
        sandboxLocks({ ...d, rangedKeys: [key] }, g).ranged("orbitGuard"),
      ).toBeDefined();
    }
    expect(sandboxLocks(d, g).ranged("ringBurst")).toBeUndefined();
    expect(sandboxLocks(d, g).ranged("orbitGuard")).toBeUndefined();
    d.rangedKeys = selectModifier(d.rangedKeys, "orbitGuard", flightGroups);
    expect(sandboxLocks(d, g).ranged("homing")).toBeUndefined();
  });
  test("item, ability and search choices use separate selections but identical restrictions", () => {
    const d = createDefaultSandboxDraft();
    d.itemRangedKeys = ["coneTriple"];
    d.meleeKeys = ["daggerFlurry", "stunSlam"];
    const locks = sandboxLocks(d, g);
    expect(locks.ranged("ringBurst", true)).toContain("Cone");
    expect(locks.ranged("ringBurst")).toBeUndefined();
    expect(locks.melee("crossSlash")).toContain("Flurry");
    expect(locks.status("stun")).toBeDefined();
    expect(locks.status("burn")).toBeUndefined();
    expect(selectModifier(d.meleeKeys, "ringWhirlwind", strikeGroups)).toEqual(
      d.meleeKeys,
    );
    const entry = buildSandboxSearchIndex().find((e) =>
      e.patch?.meleeKeys?.includes("crossSlash"),
    );
    if (!entry) throw Error("missing search shortcut");
    expect(locks.search(entry)).toBe(locks.melee("crossSlash"));
    expect(
      sandboxLocks({ ...d, sharedStatus: "bleed" }, g).melee("bleedEdge"),
    ).toBeDefined();
  });
  test("gear caps and stale drafts block application, not deselection", () => {
    const d = createDefaultSandboxDraft();
    const run = {
      ...g,
      rangedModifiers: Array(5).fill(RANGED_MODIFIER_PRESETS.fastBolt),
    };
    expect(sandboxLocks(d, run).ranged("fastBolt")).toContain("capped");
    d.rangedKeys = ["orbitGuard"];
    const locks = sandboxLocks(d, run);
    expect(locks.action).toBeDefined();
    expect(locks.ranged("orbitGuard")).toBeUndefined();
  });
  test("companion locks follow current pack roles", () => {
    const d = createDefaultSandboxDraft();
    expect(sandboxLocks(d, g).pack("rangedMultiShot")).toBeDefined();
    d.companionArchetypeId = "ember-wisp";
    expect(sandboxLocks(d, g).pack("rangedMultiShot")).toBeUndefined();
    expect(sandboxLocks(d, g).packStatus("bleed")).toBeUndefined();
    expect(sandboxLocks(d, g).packStatus("poison")).toBeUndefined();
    expect(sandboxLocks(d, g).packStatus("confusion")).toBeUndefined();
  });
});

test("non-stacking passives and persistent aura statuses stay removable after applying", () => {
  const d = createDefaultSandboxDraft();
  d.itemPassiveIds = ["keen-edge"];
  d.root = "item";
  const { item, onPickup } = buildCustomItemFromDraft(d, "lock");
  const g = grantDebugItem(
    createInitialGameplayState(),
    item,
    onPickup,
  ).gameplay;
  const locks = sandboxLocks(d, g);
  expect(locks.action).toContain("already active");
  expect(locks.unique("itemPassiveIds", "keen-edge")).toBeUndefined();
  d.itemPassiveIds = [];
  g.auraModifiers = [
    {
      effect: { durationSeconds: 4, kind: "burn", magnitude: 10 },
      kind: "status",
    },
  ];
  const fresh = sandboxLocks(d, g);
  expect(fresh.unique("itemPassiveIds", "keen-edge")).toContain(
    "already active",
  );
  expect(fresh.auraStatus("burn")).toBeDefined();
  expect(fresh.auraStatus("stun")).toBeUndefined();
});

import {
  compilePowerRecipe,
  draftToPowerRecipe,
  powerRecipeToDraft,
} from "../logic/powerLab";
import { buildPowerStudy } from "../logic/powerStudy";

describe("Build tab parity with Recipe high-impact options", () => {
  test("round-trips ranged projectile behaviors, extended ordered statuses, resource mods, and range/count overrides", () => {
    const base = createDefaultSandboxDraft();
    const draft = {
      ...base,
      abilityCountOverride: 5,
      abilityFamily: "ranged" as const,
      abilityRangeOverride: 11.5,
      projectileBehaviorKeys: ["sticky" as const, "delayed-explosion" as const],
      rangedImpactStatuses: [
        "oiled" as const,
        "burn" as const,
        "doom" as const,
      ],
      rangedKeys: ["homing" as const],
      resourceKeys: ["blood-magic" as const, "combo-meter" as const],
    };

    const recipe = draftToPowerRecipe(draft, "ranged-parity");
    expect(recipe.delivery).toBe("projectile");
    expect(recipe.tags).toContain("override:range");
    expect(recipe.tags).toContain("override:count");

    const compiled = compilePowerRecipe(recipe, createInitialGameplayState());
    expect(compiled.effectiveRange).toBe(11.5);
    expect(compiled.shotCount).toBe(5);
    expect(compiled.projectileBehaviors.map((b) => b.kind)).toEqual([
      "sticky",
      "delayed-explosion",
    ]);
    expect(compiled.orderedImpactStatuses).toEqual(["oiled", "burn", "doom"]);
    expect(compiled.resourceMechanics).toEqual(["blood-magic", "combo-meter"]);

    const restored = powerRecipeToDraft(recipe, base);
    expect(restored.projectileBehaviorKeys).toEqual([
      "sticky",
      "delayed-explosion",
    ]);
    expect(restored.rangedImpactStatuses).toEqual(["oiled", "burn", "doom"]);
    expect(restored.resourceKeys).toEqual(["blood-magic", "combo-meter"]);
    expect(restored.abilityRangeOverride).toBe(11.5);
    expect(restored.abilityCountOverride).toBe(5);

    const ability = buildCustomAbilityFromDraft(draft, "ranged-parity");
    expect(ability.powerRecipe).toBeDefined();
  });

  test("round-trips melee extended behaviors & statuses, beam, movement, construct, and companion relations", () => {
    const base = createDefaultSandboxDraft();

    const meleeDraft = {
      ...base,
      abilityFamily: "melee" as const,
      meleeBehaviorKeys: [
        "pull" as const,
        "backstab" as const,
        "execution" as const,
      ],
      meleeImpactStatuses: ["brittle" as const, "exposed" as const],
    };
    const meleeRestored = powerRecipeToDraft(
      draftToPowerRecipe(meleeDraft, "melee-parity"),
      base,
    );
    expect(meleeRestored.meleeBehaviorKeys).toEqual([
      "pull",
      "backstab",
      "execution",
    ]);
    expect(meleeRestored.meleeImpactStatuses).toEqual(["brittle", "exposed"]);
    expect(
      buildCustomAbilityFromDraft(meleeDraft, "mp").powerRecipe,
    ).toBeDefined();

    const beamDraft = {
      ...base,
      abilityFamily: "beam" as const,
      beamImpactStatuses: ["wet" as const, "shock" as const],
      beamKeys: [
        "continuous" as const,
        "rampUp" as const,
        "overflow" as const,
        "staticArc" as const,
      ],
      beamWidth: 1.4,
    };
    const beamRecipe = draftToPowerRecipe(beamDraft, "beam-parity");
    const beamRestored = powerRecipeToDraft(beamRecipe, base);
    expect(beamRecipe.delivery).toBe("beam");
    expect(beamRestored.abilityFamily).toBe("beam");
    expect(beamRestored.beamKeys).toEqual([
      "continuous",
      "rampUp",
      "overflow",
      "staticArc",
    ]);
    expect(beamRestored.beamWidth).toBe(1.4);
    expect(beamRestored.beamImpactStatuses).toEqual(["wet", "shock"]);
    expect(
      buildCustomAbilityFromDraft(beamDraft, "bp").powerRecipe,
    ).toBeDefined();

    const moveDraft = {
      ...base,
      abilityFamily: "movement" as const,
      movementMechanicKeys: [
        "blink" as const,
        "phase" as const,
        "rewind" as const,
      ],
    };
    const moveRecipe = draftToPowerRecipe(moveDraft, "move-parity");
    const moveRestored = powerRecipeToDraft(moveRecipe, base);
    expect(moveRecipe.delivery).toBe("movement");
    expect(moveRestored.movementMechanicKeys).toEqual([
      "blink",
      "phase",
      "rewind",
    ]);

    const constructDraft = {
      ...base,
      abilityFamily: "construct" as const,
      constructEntityKeys: ["turret" as const, "elemental-field" as const],
      constructFieldElement: "gravity" as const,
    };
    const constructRecipe = draftToPowerRecipe(
      constructDraft,
      "construct-parity",
    );
    const constructRestored = powerRecipeToDraft(constructRecipe, base);
    expect(constructRecipe.delivery).toBe("construct");
    expect(constructRestored.constructEntityKeys).toEqual([
      "turret",
      "elemental-field",
    ]);
    expect(constructRestored.constructFieldElement).toBe("gravity");

    const emptyConstruct = { ...constructDraft, constructEntityKeys: [] };
    expect(
      sandboxLocks(emptyConstruct, createInitialGameplayState()).action,
    ).toContain("construct");

    const packDraft = {
      ...base,
      abilityFamily: "companion-skill" as const,
      companionRelationKeys: ["mimic" as const, "bodyguard" as const],
    };
    const packRestored = powerRecipeToDraft(
      draftToPowerRecipe(packDraft, "pack-parity"),
      base,
    );
    expect(packRestored.companionRelationKeys).toEqual(["mimic", "bodyguard"]);
  });

  test("search jumps directly to new Build options and Build preview runs beam/movement/construct cleanly", () => {
    const index = buildSandboxSearchIndex();
    expect(
      searchSandboxEntries(index, "sticky").some((e) =>
        e.patch?.projectileBehaviorKeys?.includes("sticky"),
      ),
    ).toBe(true);
    expect(
      searchSandboxEntries(index, "black hole").some((e) =>
        e.patch?.constructEntityKeys?.includes("black-hole"),
      ),
    ).toBe(true);
    expect(
      searchSandboxEntries(index, "rewind").some((e) =>
        e.patch?.movementMechanicKeys?.includes("rewind"),
      ),
    ).toBe(true);
    expect(
      searchSandboxEntries(index, "blood magic").some((e) =>
        e.patch?.resourceKeys?.includes("blood-magic"),
      ),
    ).toBe(true);
    expect(
      searchSandboxEntries(index, "backstab").some((e) =>
        e.patch?.meleeBehaviorKeys?.includes("backstab"),
      ),
    ).toBe(true);
    expect(
      searchSandboxEntries(index, "oiled").some((e) =>
        e.patch?.rangedImpactStatuses?.includes("oiled"),
      ),
    ).toBe(true);
    expect(
      searchSandboxEntries(index, "overflow").some((e) =>
        e.patch?.beamKeys?.includes("overflow"),
      ),
    ).toBe(true);
    expect(
      searchSandboxEntries(index, "sweeping").some((e) =>
        e.patch?.beamKeys?.includes("sweeping"),
      ),
    ).toBe(true);

    const base = createDefaultSandboxDraft();
    for (const family of ["beam", "movement", "construct"] as const) {
      const study = buildPowerStudy({ ...base, abilityFamily: family });
      expect(study.frames.length).toBeGreaterThan(10);
    }
  });

  test("blocks contradictory ranged and melee combinations in both directions while keeping valid synergies", () => {
    const g = createInitialGameplayState();
    const base = {
      ...createDefaultSandboxDraft(),
      abilityFamily: "ranged" as const,
      root: "ability" as const,
    };

    // Boomerang <-> Recall Blade
    expect(
      sandboxLocks({ ...base, rangedKeys: ["boomerang"] }, g).ranged(
        "recallBlade",
      ),
    ).toBeDefined();
    expect(
      sandboxLocks({ ...base, rangedKeys: ["recallBlade"] }, g).ranged(
        "boomerang",
      ),
    ).toBeDefined();

    // Mine Trap blocks flight, distance, return, orbit, lingering & sticky modifiers
    const withMine = { ...base, projectileBehaviorKeys: ["mine" as const] };
    const mineLocks = sandboxLocks(withMine, g);
    for (const preset of [
      "orbitGuard",
      "boomerang",
      "homing",
      "recallBlade",
      "fastBolt",
      "farRange",
      "pierceTwo",
      "chainLightning",
      "splitShards",
    ] as const) {
      expect(mineLocks.ranged(preset)).toBeDefined();
    }
    for (const behavior of [
      "accelerating",
      "converging",
      "growing",
      "lingering",
      "oscillating",
      "spiral",
      "sticky",
      "trailing",
      "wall-bounce",
    ] as const) {
      expect(mineLocks.projectileBehavior(behavior)).toBeDefined();
    }
    // Removing Mine is never blocked, and valid trap combos stay allowed
    expect(mineLocks.projectileBehavior("mine")).toBeUndefined();
    expect(mineLocks.projectileBehavior("delayed-explosion")).toBeUndefined();
    expect(mineLocks.projectileBehavior("payload")).toBeUndefined();
    expect(mineLocks.ranged("coneTriple")).toBeUndefined();

    // Orbit blocks mine, growing, lingering & sticky in both directions
    const withOrbit = { ...base, rangedKeys: ["orbitGuard" as const] };
    const orbitLocks = sandboxLocks(withOrbit, g);
    for (const behavior of [
      "mine",
      "growing",
      "lingering",
      "sticky",
    ] as const) {
      expect(orbitLocks.projectileBehavior(behavior)).toBeDefined();
      expect(
        sandboxLocks({ ...base, projectileBehaviorKeys: [behavior] }, g).ranged(
          "orbitGuard",
        ),
      ).toBeDefined();
    }
    expect(orbitLocks.ranged("coneTriple")).toBeUndefined();
    expect(orbitLocks.projectileBehavior("intercepting")).toBeUndefined();

    // Oscillating <-> Spiral
    expect(
      sandboxLocks(
        { ...base, projectileBehaviorKeys: ["oscillating"] },
        g,
      ).projectileBehavior("spiral"),
    ).toBeDefined();
    expect(
      sandboxLocks(
        { ...base, projectileBehaviorKeys: ["spiral"] },
        g,
      ).projectileBehavior("oscillating"),
    ).toBeDefined();

    // Sticky blocks lingering, boomerang & recallBlade, keeps delayed-explosion
    const withSticky = { ...base, projectileBehaviorKeys: ["sticky" as const] };
    const stickyLocks = sandboxLocks(withSticky, g);
    expect(stickyLocks.projectileBehavior("lingering")).toBeDefined();
    expect(stickyLocks.ranged("boomerang")).toBeDefined();
    expect(stickyLocks.ranged("recallBlade")).toBeDefined();
    expect(stickyLocks.projectileBehavior("delayed-explosion")).toBeUndefined();

    // Melee Pull <-> Grab & Throw and Pull <-> Heavy Knockback
    const meleeBase = {
      ...createDefaultSandboxDraft(),
      abilityFamily: "melee" as const,
      root: "ability" as const,
    };
    const withPull = { ...meleeBase, meleeBehaviorKeys: ["pull" as const] };
    expect(
      sandboxLocks(withPull, g).meleeBehavior("grab-and-throw"),
    ).toBeDefined();
    expect(sandboxLocks(withPull, g).melee("heavyKnockback")).toBeDefined();
    expect(
      sandboxLocks(
        { ...meleeBase, meleeBehaviorKeys: ["grab-and-throw"] },
        g,
      ).meleeBehavior("pull"),
    ).toBeDefined();
    expect(
      sandboxLocks(
        { ...meleeBase, meleeKeys: ["heavyKnockback"] },
        g,
      ).meleeBehavior("pull"),
    ).toBeDefined();
    expect(sandboxLocks(withPull, g).meleeBehavior("pull")).toBeUndefined();
    expect(
      sandboxLocks(withPull, g).meleeBehavior("aftershock"),
    ).toBeUndefined();
  });
});
