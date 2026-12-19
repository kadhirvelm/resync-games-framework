import { describe, expect, test } from "bun:test";
import {
  POWER_RECIPE_SCHEMA_VERSION,
  type PowerRecipe,
} from "@resync-game-framework/api";
import { createInitialGameplayState } from "../logic/gameplayLoop";
import { MELEE_MODIFIER_PRESETS } from "../logic/meleeSkills";
import { PASSIVE_CATALOG } from "../logic/passives";
import {
  compilePowerRecipe,
  createDefaultPowerRegistry,
  DEMO_BOUNCE_WITHOUT_LAUNCH_RECIPE,
  DEMO_CONDUCT_RECIPE,
  DEMO_LAUNCH_BOUNCE_AFTERSHOCK_RECIPE,
  serializePowerRecipe,
} from "../logic/powerLab";
import { draftToPowerRecipe } from "../logic/powerLab/compiler";
import {
  applyPrerequisiteFix,
  checkNodeCompatibility,
  computeEffectiveStatBreakdown,
  isAutoFixSafe,
  revalidateDraftAgainstLoadout,
  type ValidationEntryPath,
  validateEffectivePowerRecipe,
  validateForEntryPath,
} from "../logic/powerLab/validation";
import { RANGED_MODIFIER_PRESETS } from "../logic/rangedProjectiles";
import {
  buildSandboxSearchIndex,
  createDefaultSandboxDraft,
  sandboxLocks,
  searchSandboxEntries,
} from "../logic/sandboxBuilder";

function makeRecipe(
  id: string,
  delivery: PowerRecipe["delivery"],
  featureIds: string[],
  overrides?: Partial<PowerRecipe>,
): PowerRecipe {
  return {
    activation: { mode: "active-press" },
    costs: { cooldownSeconds: 1.5, manaCost: 10, maxCharges: 1 },
    delivery,
    description: `Fixture ${id}`,
    geometry: {
      count: 1,
      pattern: delivery === "melee" ? "arc" : "single",
      radius: 0.5,
      range: delivery === "melee" ? 2.5 : 8,
    },
    id,
    name: id,
    nodes: featureIds.map((featureId, idx) => ({
      category: featureId.startsWith("status:")
        ? "status"
        : featureId.startsWith("melee-behavior:") ||
            featureId.startsWith("proj-behavior:")
          ? "behavior"
          : featureId.startsWith("resource:")
            ? "resource"
            : "preset",
      featureId,
      nodeId: `n-${idx}`,
      params: {},
      timing: featureId.startsWith("status:") ? "on-impact" : "on-cast",
    })),
    presentation: { accentColor: "#38bdf8", stageCues: ["cast", "hit"] },
    schemaVersion: POWER_RECIPE_SCHEMA_VERSION,
    source: "ability",
    tags: ["test"],
    targeting: { maxRange: 8, mode: "aim-direction" },
    ...overrides,
  };
}

const ALL_ENTRY_PATHS: readonly ValidationEntryPath[] = [
  "ui",
  "search",
  "preset",
  "import",
  "compile",
  "equip",
];

describe("C1 validation · centralized entry paths & diagnostics", () => {
  const registry = createDefaultPowerRegistry();
  const baseGameplay = createInitialGameplayState();

  test("identical fixtures yield identical diagnostics across UI, search, preset, import, compile, and equip", () => {
    const fixtures: PowerRecipe[] = [
      DEMO_CONDUCT_RECIPE,
      DEMO_LAUNCH_BOUNCE_AFTERSHOCK_RECIPE,
      DEMO_BOUNCE_WITHOUT_LAUNCH_RECIPE,
      makeRecipe("orbit-plus-accel", "projectile", [
        "ranged-preset:orbitGuard",
        "proj-behavior:accelerating",
      ]),
      makeRecipe("mine-plus-accel", "projectile", [
        "proj-behavior:mine",
        "proj-behavior:accelerating",
      ]),
      makeRecipe("converging-single", "projectile", [
        "proj-behavior:converging",
      ]),
      makeRecipe("sticky-delayed", "projectile", [
        "proj-behavior:sticky",
        "proj-behavior:delayed-explosion",
      ]),
      makeRecipe(
        "shield-conversion-only",
        "ability" as PowerRecipe["delivery"],
        ["resource:shield-conversion"],
      ),
      makeRecipe("homing-pierce-cone", "projectile", [
        "ranged-preset:homing",
        "ranged-preset:pierceTwo",
        "ranged-preset:coneTriple",
      ]),
    ].map((r) =>
      r.id === "shield-conversion-only"
        ? { ...r, delivery: "defense" as const }
        : r,
    );

    for (const fixture of fixtures) {
      const baseline = validateForEntryPath(
        "compile",
        fixture,
        baseGameplay,
        registry,
      );
      for (const path of ALL_ENTRY_PATHS) {
        const input =
          path === "import" ? serializePowerRecipe(fixture) : fixture;
        const result = validateForEntryPath(
          path,
          input,
          baseGameplay,
          registry,
        );
        expect(result.status).toBe(baseline.status);
        expect(result.canEquip).toBe(baseline.canEquip);
        expect(result.canApply).toBe(baseline.canApply);
        expect(
          result.diagnostics.map((d) => `${d.kind}:${d.featureId}`),
        ).toEqual(baseline.diagnostics.map((d) => `${d.kind}:${d.featureId}`));
      }
    }
  });

  test("distinguishes impossible builds from situational team setups and synergies", () => {
    // 1. Orbit + flight-only extended behavior (impossible)
    const orbitFlight = makeRecipe("orbit-spiral", "projectile", [
      "ranged-preset:orbitGuard",
      "proj-behavior:spiral",
    ]);
    const orbitRep = validateEffectivePowerRecipe(orbitFlight, baseGameplay, {
      registry,
    });
    expect(orbitRep.status).toBe("blocked");
    expect(orbitRep.canEquip).toBe(false);
    expect(orbitRep.incompatibleDiagnostics.length).toBeGreaterThan(0);

    // 2. Mine + Acceleration (impossible)
    const mineAccel = makeRecipe("mine-accel", "projectile", [
      "proj-behavior:mine",
      "proj-behavior:accelerating",
    ]);
    const mineRep = validateEffectivePowerRecipe(mineAccel, baseGameplay, {
      registry,
    });
    expect(mineRep.status).toBe("blocked");
    expect(mineRep.canEquip).toBe(false);
    expect(
      mineRep.incompatibleDiagnostics.some(
        (d) => d.featureId === "proj-behavior:mine",
      ),
    ).toBe(true);

    // 3. Ground Bounce without airborne source (requires + auto-fix)
    const bounceRep = validateEffectivePowerRecipe(
      DEMO_BOUNCE_WITHOUT_LAUNCH_RECIPE,
      baseGameplay,
      { registry },
    );
    expect(bounceRep.status).toBe("blocked");
    expect(bounceRep.canEquip).toBe(false);
    expect(bounceRep.requiresDiagnostics[0]?.autoFixFeatureId).toBe(
      "melee-behavior:launch",
    );
    expect(bounceRep.autoFixes[0]?.safe).toBe(true);

    // 4. Convergence without multi-shot (requires + auto-fix)
    const convRep = validateEffectivePowerRecipe(
      makeRecipe("conv-single", "projectile", ["proj-behavior:converging"]),
      baseGameplay,
      { registry },
    );
    expect(convRep.status).toBe("blocked");
    expect(convRep.canEquip).toBe(false);
    expect(convRep.requiresDiagnostics[0]?.autoFixFeatureId).toBe(
      "ranged-preset:coneTriple",
    );
    expect(convRep.autoFixes[0]?.safe).toBe(true);

    // 5. Shield Conversion is SITUATIONAL (NOT prohibited!)
    const shieldRep = validateEffectivePowerRecipe(
      makeRecipe("shield-conv", "defense", ["resource:shield-conversion"]),
      baseGameplay,
      { registry },
    );
    expect(shieldRep.status).toBe("situational");
    expect(shieldRep.canEquip).toBe(true);
    expect(shieldRep.blockingDiagnostics).toHaveLength(0);
    expect(shieldRep.situationalDiagnostics.length).toBeGreaterThan(0);
    expect(shieldRep.situationalDiagnostics[0]?.message).toContain("allies");
    expect(shieldRep.compatibleDiagnostics).toHaveLength(1);

    // 6. Sticky + Delayed Blast synergy (compatible + synergy)
    const stickyRep = validateEffectivePowerRecipe(
      makeRecipe("sticky-blast", "projectile", [
        "proj-behavior:sticky",
        "proj-behavior:delayed-explosion",
      ]),
      baseGameplay,
      { registry },
    );
    expect(stickyRep.canEquip).toBe(true);
    expect(
      stickyRep.synergyDiagnostics.some((d) =>
        d.message.includes("Sticky + Delayed Blast"),
      ),
    ).toBe(true);

    // 7. Homing + Pierce + Cone (working combination)
    const classicRep = validateEffectivePowerRecipe(
      makeRecipe("homing-pierce-cone", "projectile", [
        "ranged-preset:homing",
        "ranged-preset:pierceTwo",
        "ranged-preset:coneTriple",
      ]),
      baseGameplay,
      { registry },
    );
    expect(classicRep.status).toBe("compatible");
    expect(classicRep.canEquip).toBe(true);
    expect(classicRep.blockingDiagnostics).toHaveLength(0);
    expect(classicRep.compatibleDiagnostics).toHaveLength(1);

    // 8. Wet + Shock Conduct synergy
    const conductRep = validateEffectivePowerRecipe(
      DEMO_CONDUCT_RECIPE,
      baseGameplay,
      { registry },
    );
    expect(conductRep.canEquip).toBe(true);
    expect(
      conductRep.synergyDiagnostics.some(
        (d) => d.featureId === "reaction:conduct",
      ),
    ).toBe(true);
  });

  test("import entry path validates JSON envelope without duplicating compiler", () => {
    const badJson = validateForEntryPath(
      "import",
      "{not valid json",
      baseGameplay,
      registry,
    );
    expect(badJson.status).toBe("blocked");
    expect(badJson.canEquip).toBe(false);
    expect(badJson.envelopeErrors.length).toBeGreaterThan(0);
  });
});

describe("C1 validation · gear context, auto-fix & stale draft revalidation", () => {
  const registry = createDefaultPowerRegistry();
  const baseGameplay = createInitialGameplayState();

  test("evaluates effective recipe with equipped ranged, melee, passive, companion, and aura gear", () => {
    const orbitGear = {
      ...baseGameplay,
      rangedModifiers: [RANGED_MODIFIER_PRESETS.orbitGuard],
    };
    const homingWithOrbitGear = makeRecipe(
      "homing-vs-orbit-gear",
      "projectile",
      ["ranged-preset:homing"],
    );
    const orbitConflict = validateEffectivePowerRecipe(
      homingWithOrbitGear,
      orbitGear,
      { registry },
    );
    expect(orbitConflict.status).toBe("blocked");
    expect(orbitConflict.incompatibleDiagnostics[0]?.message).toContain(
      "Gear Orbit",
    );

    // Equipped multi-shot gear satisfies Convergence prerequisite!
    const multiShotGear = {
      ...baseGameplay,
      rangedModifiers: [RANGED_MODIFIER_PRESETS.coneTriple],
    };
    const convWithGear = makeRecipe("conv-gear", "projectile", [
      "proj-behavior:converging",
    ]);
    const convOk = validateEffectivePowerRecipe(convWithGear, multiShotGear, {
      registry,
    });
    expect(convOk.canEquip).toBe(true);
    expect(convOk.requiresDiagnostics).toHaveLength(0);
    expect(convOk.gearFeatureIds).toContain("ranged-preset:coneTriple");
    expect(convOk.gearTags).toContain("multi-shot");

    // Gear aura status creates Wet + Shock Conduct synergy
    const wetAuraGear = {
      ...baseGameplay,
      auraModifiers: [
        {
          effect: { durationSeconds: 4, kind: "burn" as const, magnitude: 6 },
          kind: "status" as const,
        },
      ],
      passives: [PASSIVE_CATALOG["keen-edge"]],
    };
    const rep = validateEffectivePowerRecipe(DEMO_CONDUCT_RECIPE, wetAuraGear, {
      registry,
    });
    expect(rep.gearFeatureIds).toContain("passive:keen-edge");
    expect(rep.gearFeatureIds).toContain("status:burn");
    expect(rep.gearTags).toContain("aura-status:burn");
  });

  test("never discards choices, allows deselection, and applies only safe 1-click fixes", () => {
    // Deselection is always allowed even in blocked recipes
    const blocked = makeRecipe("orbit-homing", "projectile", [
      "ranged-preset:orbitGuard",
      "ranged-preset:homing",
    ]);
    expect(
      checkNodeCompatibility(
        blocked,
        "ranged-preset:orbitGuard",
        baseGameplay,
        registry,
      ).allowed,
    ).toBe(true);
    expect(
      checkNodeCompatibility(
        blocked,
        "ranged-preset:homing",
        baseGameplay,
        registry,
      ).allowed,
    ).toBe(true);

    // Safe auto-fix for Ground Bounce -> inserts Launch without dropping Ground Bounce
    const fixedBounce = applyPrerequisiteFix(
      DEMO_BOUNCE_WITHOUT_LAUNCH_RECIPE,
      "melee-behavior:launch",
      baseGameplay,
      registry,
    );
    expect(
      fixedBounce.nodes.some((n) => n.featureId === "melee-behavior:launch"),
    ).toBe(true);
    expect(
      fixedBounce.nodes.some(
        (n) => n.featureId === "melee-behavior:ground-bounce",
      ),
    ).toBe(true);
    expect(
      validateEffectivePowerRecipe(fixedBounce, baseGameplay, { registry })
        .canEquip,
    ).toBe(true);

    // Safe auto-fix for Convergence -> inserts Cone x3 and updates geometry.count >= 3
    const convRecipe = makeRecipe("conv-fix", "projectile", [
      "proj-behavior:converging",
    ]);
    const fixedConv = applyPrerequisiteFix(
      convRecipe,
      "ranged-preset:coneTriple",
      baseGameplay,
      registry,
    );
    expect(fixedConv.geometry.count).toBeGreaterThanOrEqual(3);
    expect(
      validateEffectivePowerRecipe(fixedConv, baseGameplay, { registry })
        .canEquip,
    ).toBe(true);

    // Unsafe auto-fix (would introduce a NEW Orbit + Boomerang conflict) is refused
    const orbitOnly = makeRecipe("orbit-only", "projectile", [
      "ranged-preset:orbitGuard",
    ]);
    expect(
      isAutoFixSafe(
        orbitOnly,
        "ranged-preset:boomerang",
        baseGameplay,
        registry,
      ).safe,
    ).toBe(false);
    expect(
      applyPrerequisiteFix(
        orbitOnly,
        "ranged-preset:boomerang",
        baseGameplay,
        registry,
      ).nodes,
    ).toHaveLength(1);
  });

  test("revalidates stale drafts after loadout changes while preserving user selections", () => {
    const draft = {
      ...createDefaultSandboxDraft(),
      abilityFamily: "ranged" as const,
      rangedKeys: ["homing" as const, "pierceTwo" as const],
      root: "ability" as const,
    };

    // Valid initially
    const initial = revalidateDraftAgainstLoadout(
      draft,
      baseGameplay,
      draftToPowerRecipe,
      registry,
    );
    expect(initial.isStale).toBe(false);
    expect(initial.canApply).toBe(true);

    // Player equips Orbit gear -> draft becomes stale, nothing silently removed!
    const changedGear = {
      ...baseGameplay,
      rangedModifiers: [RANGED_MODIFIER_PRESETS.orbitGuard],
    };
    const stale = revalidateDraftAgainstLoadout(
      draft,
      changedGear,
      draftToPowerRecipe,
      registry,
    );
    expect(stale.isStale).toBe(true);
    expect(stale.canApply).toBe(false);
    expect(stale.issues.length).toBeGreaterThan(0);
    expect(draft.rangedKeys).toEqual(["homing", "pierceTwo"]);

    // sandboxLocks exposes identical revalidation and still lets the user remove homing
    const locks = sandboxLocks(draft, changedGear);
    expect(locks.revalidation.isStale).toBe(true);
    expect(locks.action).toBeDefined();
    expect(locks.ranged("homing")).toBeUndefined();
  });
});

describe("C1 validation · effective stat breakdown", () => {
  const registry = createDefaultPowerRegistry();
  const baseGameplay = createInitialGameplayState();

  test("matches compilePowerRecipe exactly and exposes ordered layers with deltas", () => {
    const geared = {
      ...baseGameplay,
      affinityPath: "frost" as const,
      meleeModifiers: [MELEE_MODIFIER_PRESETS.greatswordPower],
      passives: [PASSIVE_CATALOG["keen-edge"]],
      rangedModifiers: [RANGED_MODIFIER_PRESETS.fastBolt],
    };

    for (const recipe of [
      DEMO_CONDUCT_RECIPE,
      DEMO_LAUNCH_BOUNCE_AFTERSHOCK_RECIPE,
    ]) {
      const compiled = compilePowerRecipe(recipe, geared, registry);
      const breakdown = computeEffectiveStatBreakdown(recipe, geared, registry);

      expect(breakdown.effective.damage).toBe(compiled.modifiedDamage);
      expect(breakdown.effective.effectiveRange).toBe(compiled.effectiveRange);
      expect(breakdown.effective.critChance).toBe(compiled.critChance);
      expect(breakdown.effective.critMultiplier).toBe(compiled.critMultiplier);
      expect(breakdown.effective.shotCount).toBe(compiled.shotCount);
      expect(breakdown.effective.projectileSpeed).toBe(
        compiled.projectileSpeed,
      );
      expect(breakdown.effective.orderedImpactStatuses).toEqual(
        compiled.orderedImpactStatuses,
      );

      expect(breakdown.layers.slice(0, 4).map((l) => l.source)).toEqual([
        "base",
        "delivery",
        "gear",
        "affinity",
      ]);
      expect(breakdown.layers.length).toBe(4 + recipe.nodes.length);
    }
  });
});

describe("C1 validation · expanded search index", () => {
  test("searches by effect, synonym, trigger, status, reaction, spatial entity, movement, resource, companion relation, and combination", () => {
    const index = buildSandboxSearchIndex();
    const registry = createDefaultPowerRegistry();

    // Every registered node in PowerNodeRegistry is discoverable in the search index
    const indexedIds = new Set(
      index.map((e) => e.featureId).filter((id): id is string => Boolean(id)),
    );
    for (const nodeId of registry.nodes.keys()) {
      expect(indexedIds.has(nodeId)).toBe(true);
    }

    // Synonym searches
    expect(
      searchSandboxEntries(index, "teleport").some(
        (e) => e.featureId === "movement:blink",
      ),
    ).toBe(true);
    expect(
      searchSandboxEntries(index, "landmine").some(
        (e) => e.featureId === "proj-behavior:mine",
      ),
    ).toBe(true);
    expect(
      searchSandboxEntries(index, "uppercut").some(
        (e) => e.featureId === "melee-behavior:launch",
      ),
    ).toBe(true);

    // Trigger, status, reaction, spatial, movement, resource, companion relation
    expect(
      searchSandboxEntries(index, "on-dash-end").some(
        (e) => e.featureId === "trigger:on-dash-end",
      ),
    ).toBe(true);
    expect(
      searchSandboxEntries(index, "oiled").some(
        (e) => e.featureId === "status:oiled",
      ),
    ).toBe(true);
    expect(
      searchSandboxEntries(index, "singularity").some(
        (e) => e.featureId === "reaction:singularity",
      ),
    ).toBe(true);
    expect(
      searchSandboxEntries(index, "gravity-well").some(
        (e) => e.featureId === "spatial:gravity-well",
      ),
    ).toBe(true);
    expect(
      searchSandboxEntries(index, "rewind").some(
        (e) => e.featureId === "movement:rewind",
      ),
    ).toBe(true);
    expect(
      searchSandboxEntries(index, "shield-conversion").some(
        (e) => e.featureId === "resource:shield-conversion",
      ),
    ).toBe(true);
    expect(
      searchSandboxEntries(index, "pack-tactics").some(
        (e) => e.featureId === "companion-relation:pack-tactics",
      ),
    ).toBe(true);

    // Combination searches
    expect(
      searchSandboxEntries(index, "sticky delayed").some((e) =>
        e.label.includes("Sticky + Delayed Blast"),
      ),
    ).toBe(true);
    expect(
      searchSandboxEntries(index, "wet shock conduct").some((e) =>
        e.label.includes("Conduct"),
      ),
    ).toBe(true);
  });
});
