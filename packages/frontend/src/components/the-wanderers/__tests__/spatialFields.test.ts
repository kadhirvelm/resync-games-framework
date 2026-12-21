import { describe, expect, test } from "bun:test";
import {
  createInitialGameplayState,
  type GameplayState,
  spawnDebugEnemy,
} from "../logic/gameplayLoop";
import {
  createInitialPowerLabRuntime,
  createSeededRng,
  draftToPowerRecipe,
  executeRecipeCast,
  stepPowerLabTick,
} from "../logic/powerLab";
import { buildPowerStudy } from "../logic/powerStudy";
import { createDefaultSandboxDraft } from "../logic/sandboxBuilder";
import {
  applyGravityPull,
  type ComboActionKind,
  type ComboFieldElement,
  createSpatialEntity,
  ELEMENTAL_FIELD_COLORS,
  evaluateFieldCombo,
  evaluatePortalTeleport,
  evaluateReflectiveWall,
  evaluateTimeBubbleMultiplier,
  evaluateTripwireCrossing,
  getConstructPlacement,
  getConstructPreviewDurationSeconds,
  getElementalFieldColor,
  SPATIAL_ENTITY_CATALOG,
  stepSpatialEntities,
} from "../logic/spatialFields";

describe("spatialFields", () => {
  test("catalog defines all 16 spatial entities and full 7x3 combo matrix", () => {
    expect(Object.keys(SPATIAL_ENTITY_CATALOG)).toHaveLength(16);
    const elements: ComboFieldElement[] = [
      "fire",
      "frost",
      "gravity",
      "healing",
      "lightning",
      "poison",
      "shadow",
    ];
    const actions: ComboActionKind[] = ["dodge", "melee", "projectile"];
    let count = 0;
    for (const el of elements) {
      for (const act of actions) {
        expect(evaluateFieldCombo(el, act).id).toBeTruthy();
        count += 1;
      }
    }
    expect(count).toBe(21);
  });

  test("black-hole absorbs scaling burst, moving & resizing zones animate, turret fires periodically", () => {
    const bh = createSpatialEntity(
      "black-hole",
      "bh1",
      { x: 0, y: 0 },
      {
        durationSeconds: 0.2,
      },
    );
    bh.absorbedProjectiles = 4;
    const moving = createSpatialEntity(
      "moving-zone",
      "mv1",
      { x: 0, y: 0 },
      {
        velocity: { x: 5, y: 0 },
      },
    );
    const resizing = createSpatialEntity(
      "resizing-zone",
      "rz1",
      { x: 0, y: 0 },
      {
        durationSeconds: 2,
        maxRadius: 4,
        minRadius: 1,
      },
    );
    const turret = createSpatialEntity(
      "turret",
      "t1",
      { x: 0, y: 0 },
      {
        tickIntervalSeconds: 0.2,
      },
    );

    const step = stepSpatialEntities([bh, moving, resizing, turret], 0.25);
    expect(step.expirationBursts[0]?.damageMultiplier).toBeGreaterThan(2);
    expect(step.periodicFires.some((f) => f.id === "t1")).toBe(true);
    expect(step.entities.find((e) => e.id === "mv1")?.position.x).toBeCloseTo(
      1.25,
      5,
    );
    expect(step.entities.find((e) => e.id === "rz1")?.radius).toBeGreaterThan(
      1.5,
    );
  });

  test("gravity pull, portal anti-loop, reflective wall, tripwire, and time bubble", () => {
    const pulled = applyGravityPull({ x: 3, y: 0 }, { x: 0, y: 0 }, 5, 4, 0.25);
    expect(pulled.x).toBeCloseTo(2, 5);

    const portal = createSpatialEntity(
      "portal-pair",
      "p1",
      { x: 0, y: 0 },
      {
        anchorB: { x: 8, y: 0 },
      },
    );
    const tp = evaluatePortalTeleport({ x: 0.2, y: 0 }, portal, false);
    expect(tp.teleported).toBe(true);
    expect(tp.position.x).toBe(8);
    expect(evaluatePortalTeleport(tp.position, portal, true).teleported).toBe(
      false,
    );

    const refl = evaluateReflectiveWall(
      { x: 0, y: -5 },
      { x: -3, y: 0 },
      { x: 3, y: 0 },
    );
    expect(refl.y).toBeCloseTo(5, 5);

    expect(
      evaluateTripwireCrossing(
        { x: 0, y: -1 },
        { x: 0, y: 1 },
        { x: -2, y: 0 },
        { x: 2, y: 0 },
      ),
    ).toBe(true);

    const bubble = createSpatialEntity("time-bubble", "tb", { x: 0, y: 0 });
    expect(evaluateTimeBubbleMultiplier({ x: 1, y: 0 }, [bubble], 0.3)).toBe(
      0.3,
    );
    expect(evaluateTimeBubbleMultiplier({ x: 9, y: 0 }, [bubble], 0.3)).toBe(1);
  });

  test("hasDetonated suppresses duplicate expiry bursts and tripwire catches fast and collinear crossings", () => {
    const alreadyDetonated = createSpatialEntity(
      "black-hole",
      "bh-done",
      { x: 0, y: 0 },
      { absorbedProjectiles: 5, durationSeconds: 0.1, hasDetonated: true },
    );
    const step = stepSpatialEntities([alreadyDetonated], 0.5);
    expect(step.expirationBursts).toHaveLength(0);

    // Very fast crossing across wire [-2, 0] -> [2, 0]
    expect(
      evaluateTripwireCrossing(
        { x: 0, y: -50 },
        { x: 0, y: 50 },
        { x: -2, y: 0 },
        { x: 2, y: 0 },
      ),
    ).toBe(true);

    // Collinear overlap along wire segment
    expect(
      evaluateTripwireCrossing(
        { x: -5, y: 0 },
        { x: 0, y: 0 },
        { x: -2, y: 0 },
        { x: 2, y: 0 },
      ),
    ).toBe(true);

    // Parallel non-overlapping line
    expect(
      evaluateTripwireCrossing(
        { x: -2, y: 1 },
        { x: 2, y: 1 },
        { x: -2, y: 0 },
        { x: 2, y: 0 },
      ),
    ).toBe(false);
  });

  test("getConstructPlacement centers walls/tripwires, aims tethers forward, fans multi-constructs, and tints elemental fields", () => {
    const wall = getConstructPlacement(
      "temporary-wall",
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      1.8,
    );
    expect(wall.position.x).toBeCloseTo(1.5, 4);
    expect(wall.anchorB?.x).toBeCloseTo(1.5, 4);
    expect(wall.position.y).toBeCloseTo(-1.8, 4);
    expect(wall.anchorB?.y).toBeCloseTo(1.8, 4);

    const tripwire = getConstructPlacement(
      "tripwire",
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      0.6,
    );
    expect(tripwire.position.y).toBeLessThan(-1.5);
    expect(tripwire.anchorB?.y).toBeGreaterThan(1.5);

    const tether = getConstructPlacement(
      "tether",
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      3.5,
    );
    expect((tether.anchorB?.x ?? 0) - tether.position.x).toBeGreaterThan(2.5);

    const multi0 = getConstructPlacement(
      "turret",
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      undefined,
      0,
      2,
    );
    const multi1 = getConstructPlacement(
      "turret",
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      undefined,
      1,
      2,
    );
    expect(Math.abs(multi0.position.y - multi1.position.y)).toBeGreaterThan(
      0.5,
    );

    const colors = Object.values(ELEMENTAL_FIELD_COLORS);
    expect(new Set(colors).size).toBe(7);
    expect(getElementalFieldColor("fire")).toBe("#f97316");
    expect(getElementalFieldColor("frost")).toBe("#38bdf8");
  });

  test("gravity-well pulls enemies inward, sanctuary grants shield + heal, and tripwire catches moving enemies", () => {
    const rng = createSeededRng(17);

    // 1. Gravity Well pulls enemy visibly closer across stepPowerLabTick
    const gravDraft = {
      ...createDefaultSandboxDraft(),
      abilityFamily: "construct" as const,
      constructEntityKeys: ["gravity-well" as const],
    };
    const gravRecipe = draftToPowerRecipe(gravDraft, "grav-pull");
    let gg: GameplayState = { ...createInitialGameplayState(), enemies: [] };
    gg = spawnDebugEnemy(gg, "slime", { x: 4.5, y: 0 });
    const gravCast = executeRecipeCast(
      gg,
      createInitialPowerLabRuntime(),
      gravRecipe,
      "player",
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      0,
      (p) => p,
      rng,
    );
    const startX = gravCast.gameplay.enemies[0]?.position.x ?? 4.5;
    let gr = gravCast.runtime;
    let gState = gravCast.gameplay;
    for (let i = 0; i < 15; i += 1) {
      const stepped = stepPowerLabTick(gState, gr, [], 1 / 30, (p) => p, rng, {
        playerPos: { x: 0, y: 0 },
      });
      gState = { ...gState, enemies: stepped.enemies };
      gr = stepped.runtime;
    }
    expect(gState.enemies[0]?.position.x ?? 99).toBeLessThan(startX - 0.5);

    // 2. Sanctuary grants both HP heal and barrier shield inside its radius
    const sancDraft = {
      ...createDefaultSandboxDraft(),
      abilityFamily: "construct" as const,
      constructEntityKeys: ["sanctuary" as const],
    };
    const sancRecipe = draftToPowerRecipe(sancDraft, "sanc-shield");
    const sancCast = executeRecipeCast(
      { ...createInitialGameplayState(), enemies: [] },
      createInitialPowerLabRuntime(),
      sancRecipe,
      "player",
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      0,
      (p) => p,
      rng,
    );
    let sr = sancCast.runtime;
    let totalHeal = 0;
    let totalShield = 0;
    for (let i = 0; i < 30; i += 1) {
      const stepped = stepPowerLabTick(
        sancCast.gameplay,
        sr,
        [],
        1 / 30,
        (p) => p,
        rng,
        { playerPos: { x: 2.0, y: 0 } },
      );
      totalHeal += stepped.playerHealAmount ?? 0;
      totalShield += stepped.playerShieldAmount ?? 0;
      sr = stepped.runtime;
    }
    expect(totalHeal).toBeGreaterThan(0);
    expect(totalShield).toBeGreaterThan(0);

    // 3. Tripwire catches moving enemy crossing between ticks via prevActorPositions
    const wireDraft = {
      ...createDefaultSandboxDraft(),
      abilityFamily: "construct" as const,
      constructEntityKeys: ["tripwire" as const],
    };
    const wireRecipe = draftToPowerRecipe(wireDraft, "wire-cross");
    let wg: GameplayState = { ...createInitialGameplayState(), enemies: [] };
    wg = spawnDebugEnemy(wg, "slime", { x: 2.5, y: 0 });
    const wireCast = executeRecipeCast(
      wg,
      createInitialPowerLabRuntime(),
      wireRecipe,
      "player",
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      0,
      (p) => p,
      rng,
    );
    // Tick 1 records enemy at x = 2.5
    const step1 = stepPowerLabTick(
      wireCast.gameplay,
      wireCast.runtime,
      [],
      1 / 30,
      (p) => p,
      rng,
      { playerPos: { x: 0, y: 0 } },
    );
    // Tick 2 moves enemy across wire at x = 1.5 -> x = 0.5
    const crossedGame: GameplayState = {
      ...wireCast.gameplay,
      enemies: step1.enemies.map((e) => ({ ...e, position: { x: 0.5, y: 0 } })),
    };
    const step2 = stepPowerLabTick(
      crossedGame,
      step1.runtime,
      [],
      1 / 30,
      (p) => p,
      rng,
      { playerPos: { x: 0, y: 0 } },
    );
    expect(
      step2.runtime.visualCues.some(
        (c) => c.kind === "reaction-pop" && c.label === "SNARED!",
      ),
    ).toBe(true);
  });

  test("black-hole and elemental-field previews run long enough for expiration burst and preserve element color", () => {
    const bhDraft = {
      ...createDefaultSandboxDraft(),
      abilityFamily: "construct" as const,
      constructEntityKeys: ["black-hole" as const],
    };
    const bhRecipe = draftToPowerRecipe(bhDraft, "bh-preview");
    expect(getConstructPreviewDurationSeconds(bhRecipe)).toBeGreaterThan(4.2);

    const study = buildPowerStudy(bhDraft, { seed: 42 });
    const sawDetonation = study.frames.some((f) =>
      f.powerLab?.visualCues.some((c) => c.kind === "aftershock-ring"),
    );
    expect(sawDetonation).toBe(true);

    const fireDraft = {
      ...createDefaultSandboxDraft(),
      abilityFamily: "construct" as const,
      constructEntityKeys: ["elemental-field" as const],
      constructFieldElement: "fire" as const,
    };
    const fireCast = executeRecipeCast(
      { ...createInitialGameplayState(), enemies: [] },
      createInitialPowerLabRuntime(),
      draftToPowerRecipe(fireDraft, "fire-field"),
      "player",
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      0,
      (p) => p,
      createSeededRng(3),
    );
    expect(fireCast.runtime.spatialEntities[0]?.color).toBe("#f97316");
  });
});
