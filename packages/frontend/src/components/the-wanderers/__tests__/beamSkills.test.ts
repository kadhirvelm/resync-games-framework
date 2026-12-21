import { describe, expect, test } from "bun:test";
import {
  type ActiveBeamState,
  applyChargeToBeamSpec,
  BASE_BEAM_SKILL_SPEC,
  BEAM_MODIFIER_PRESETS,
  composeBeamSpec,
  computeBeamRayDirections,
  evaluateBeamRamp,
  getBeamPreviewTiming,
  getLiveBeamCuePrefix,
  stepActiveBeamState,
} from "../logic/beamSkills";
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
import { createSpatialEntity } from "../logic/spatialFields";

describe("beamSkills (Echoes of Mystralia foundations)", () => {
  test("composes continuous, power-up ramp, overflow, area, range, multi-beam, sweeping, static arc, and charge", () => {
    const spec = composeBeamSpec(BASE_BEAM_SKILL_SPEC, [
      BEAM_MODIFIER_PRESETS.continuous,
      BEAM_MODIFIER_PRESETS.rampUp,
      BEAM_MODIFIER_PRESETS.overflow,
      BEAM_MODIFIER_PRESETS.wideBeam,
      BEAM_MODIFIER_PRESETS.farReach,
      BEAM_MODIFIER_PRESETS.multiCone,
      BEAM_MODIFIER_PRESETS.sweeping,
      BEAM_MODIFIER_PRESETS.staticArc,
      BEAM_MODIFIER_PRESETS.charge,
    ]);

    expect(spec.isContinuous).toBe(true);
    expect(spec.durationSeconds).toBe(2.0);
    expect(spec.baseWidth).toBeGreaterThan(BASE_BEAM_SKILL_SPEC.baseWidth);
    expect(spec.baseLength).toBeGreaterThan(BASE_BEAM_SKILL_SPEC.baseLength);
    expect(spec.beamCount).toBe(3);
    expect(spec.sweepRadPerSec).toBeGreaterThan(0);
    expect(spec.staticArcTargets).toBe(2);
    expect(spec.overflowDamageMultiplier).toBe(2.0);

    const charged = applyChargeToBeamSpec(spec, 20, 1);
    expect(charged.damage).toBe(44);
    expect(charged.spec.baseLength).toBeGreaterThan(spec.baseLength);
    expect(charged.spec.baseWidth).toBeGreaterThan(spec.baseWidth);
    expect(charged.spec.durationSeconds).toBeGreaterThan(spec.durationSeconds);
  });

  test("ramps damage and width monotonically and rotates multi-beam rays while sweeping", () => {
    const spec = composeBeamSpec(BASE_BEAM_SKILL_SPEC, [
      BEAM_MODIFIER_PRESETS.rampUp,
      BEAM_MODIFIER_PRESETS.multiCone,
      BEAM_MODIFIER_PRESETS.sweeping,
    ]);
    const start = evaluateBeamRamp(spec, 0);
    const mid = evaluateBeamRamp(spec, spec.durationSeconds * 0.5);
    const end = evaluateBeamRamp(spec, spec.durationSeconds);
    expect(start.damageMultiplier).toBe(1);
    expect(mid.damageMultiplier).toBeGreaterThan(start.damageMultiplier);
    expect(end.damageMultiplier).toBe(spec.rampDamageMultiplierMax);
    expect(end.widthMultiplier).toBe(spec.rampWidthMultiplierMax);

    const dirs0 = computeBeamRayDirections({ x: 1, y: 0 }, spec, 0);
    const dirs1 = computeBeamRayDirections({ x: 1, y: 0 }, spec, 0.5);
    expect(dirs0).toHaveLength(3);
    expect(dirs1).toHaveLength(3);
    expect(Math.abs((dirs1[1]?.y ?? 0) - (dirs0[1]?.y ?? 0))).toBeGreaterThan(
      0.1,
    );
  });

  test("continuous beam ticks repeatedly, matches visual half-width, ramps damage, and triggers Overflow once at end", () => {
    const draft = {
      ...createDefaultSandboxDraft(),
      abilityFamily: "beam" as const,
      beamKeys: ["continuous" as const, "rampUp" as const, "overflow" as const],
      beamWidth: 1.0,
    };
    const recipe = draftToPowerRecipe(draft, "beam-overflow-test");
    let g: GameplayState = {
      ...createInitialGameplayState(),
      enemies: [],
    };
    g = spawnDebugEnemy(g, "slime", { x: 3.0, y: 0 });
    g = spawnDebugEnemy(g, "slime", { x: -2.0, y: 0 });
    g = {
      ...g,
      enemies: g.enemies.map((e) => ({ ...e, health: 500, maxHealth: 500 })),
    };

    const rng = createSeededRng(7);
    const cast = executeRecipeCast(
      g,
      createInitialPowerLabRuntime(),
      recipe,
      "player",
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      0,
      (p) => p,
      rng,
    );

    expect(cast.runtime.activeBeams).toHaveLength(1);
    const beamCue = cast.runtime.visualCues.find((c) => c.kind === "beam");
    expect(beamCue?.radius).toBeCloseTo(0.5, 4);

    let gameplay = cast.gameplay;
    let runtime = cast.runtime;
    const frontAfterTick0 = gameplay.enemies.find(
      (e) => e.position.x > 0,
    )?.health;
    const rearAfterTick0 = gameplay.enemies.find(
      (e) => e.position.x < 0,
    )?.health;
    expect(frontAfterTick0).toBeLessThan(500);
    expect(rearAfterTick0).toBe(500);

    let sawOverflowRing = false;
    for (let i = 0; i < 70; i += 1) {
      const stepped = stepPowerLabTick(
        gameplay,
        runtime,
        [],
        1 / 30,
        (p) => p,
        rng,
        { playerPos: { x: 0, y: 0 } },
      );
      gameplay = {
        ...gameplay,
        activeEffects: stepped.activeEffects,
        dyingEnemies: stepped.dyingEnemies,
        enemies: stepped.enemies,
        floatingTexts: stepped.floatingTexts,
        nextEffectId: stepped.nextEffectId,
      };
      runtime = stepped.runtime;
      if (
        runtime.visualCues.some(
          (c) => c.kind === "aftershock-ring" && c.label === "Overflow!",
        )
      ) {
        sawOverflowRing = true;
      }
    }

    expect(runtime.activeBeams).toHaveLength(0);
    expect(sawOverflowRing).toBe(true);
    const rearAfterOverflow = gameplay.enemies.find(
      (e) => e.position.x < 0,
    )?.health;
    expect(rearAfterOverflow).toBeLessThan(500);
  });

  test("multiCone, staticArc, and reflective-wall bounce hit off-axis and corner enemies", () => {
    const rng = createSeededRng(11);
    const draft = {
      ...createDefaultSandboxDraft(),
      abilityFamily: "beam" as const,
      beamKeys: ["multiCone" as const, "staticArc" as const],
    };
    const recipe = draftToPowerRecipe(draft, "beam-arc-test");
    let g: GameplayState = {
      ...createInitialGameplayState(),
      enemies: [],
    };
    g = spawnDebugEnemy(g, "slime", { x: 4, y: 0 });
    g = spawnDebugEnemy(g, "slime", { x: 4, y: 2.2 });
    g = {
      ...g,
      enemies: g.enemies.map((e) => ({ ...e, health: 200, maxHealth: 200 })),
    };

    const res = executeRecipeCast(
      g,
      createInitialPowerLabRuntime(),
      recipe,
      "player",
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      0,
      (p) => p,
      rng,
    );
    expect(res.gameplay.enemies.every((e) => e.health < 200)).toBe(true);
    expect(res.runtime.visualCues.some((c) => c.kind === "conduct-arc")).toBe(
      true,
    );

    // Reflective wall redirects a single beam upward toward a hidden enemy
    const reflectDraft = {
      ...createDefaultSandboxDraft(),
      abilityFamily: "beam" as const,
      abilityRangeOverride: 10,
      beamKeys: [],
    };
    let rg: GameplayState = { ...createInitialGameplayState(), enemies: [] };
    rg = spawnDebugEnemy(rg, "slime", { x: 5, y: 3 });
    rg = {
      ...rg,
      enemies: rg.enemies.map((e) => ({ ...e, health: 200, maxHealth: 200 })),
    };
    const wallRuntime = {
      ...createInitialPowerLabRuntime(),
      spatialEntities: [
        createSpatialEntity(
          "reflective-wall",
          "rw-1",
          { x: 5, y: 0 },
          {
            anchorB: { x: 7, y: 2 },
            radius: 1.5,
          },
        ),
      ],
    };
    const reflected = executeRecipeCast(
      rg,
      wallRuntime,
      draftToPowerRecipe(reflectDraft, "beam-reflect"),
      "player",
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      0,
      (p) => p,
      rng,
    );
    expect(
      reflected.runtime.visualCues.filter((c) => c.kind === "beam").length,
    ).toBeGreaterThanOrEqual(2);
    expect(reflected.gameplay.enemies[0]?.health).toBeLessThan(200);
  });

  test("stepActiveBeamState fires ticks deterministically and expires cleanly", () => {
    const beam = {
      actorId: "player",
      aimDir: { x: 1, y: 0 },
      baseDamage: 10,
      castId: "c-1",
      color: "#38bdf8",
      critChance: 0,
      critMultiplier: 1.5,
      elapsedSeconds: 0,
      id: "b-1",
      impactStatuses: [],
      overflowConsumed: false,
      recipeId: "r-1",
      recipeName: "Beam",
      spec: composeBeamSpec(BASE_BEAM_SKILL_SPEC, [
        BEAM_MODIFIER_PRESETS.continuous,
        BEAM_MODIFIER_PRESETS.overflow,
      ]),
      tags: [],
      tickAccumulator: 0,
    };
    const first = stepActiveBeamState(beam, 0.22);
    expect(first.tickFired).toBe(true);
    expect(first.overflowTriggered).toBe(false);
    expect(first.beam).not.toBeNull();

    const end = stepActiveBeamState(first.beam ?? beam, 2.0);
    expect(end.beam).toBeNull();
    expect(end.overflowTriggered).toBe(true);
  });

  test("stepActiveBeamState expires cleanly at 60 ticks of 1/30s despite float precision", () => {
    let beam: ActiveBeamState = {
      actorId: "player",
      aimDir: { x: 1, y: 0 },
      baseDamage: 10,
      castId: "c-float",
      color: "#38bdf8",
      critChance: 0,
      critMultiplier: 1.5,
      elapsedSeconds: 0,
      id: "b-float",
      impactStatuses: [],
      overflowConsumed: false,
      recipeId: "r-float",
      recipeName: "Beam",
      spec: composeBeamSpec(BASE_BEAM_SKILL_SPEC, [
        BEAM_MODIFIER_PRESETS.continuous,
        BEAM_MODIFIER_PRESETS.overflow,
      ]),
      tags: [],
      tickAccumulator: 0,
    };
    let overflowCount = 0;
    for (let i = 0; i < 60; i += 1) {
      const res = stepActiveBeamState(beam, 1 / 30);
      if (res.overflowTriggered) overflowCount += 1;
      if (!res.beam) {
        expect(i).toBe(59);
        expect(overflowCount).toBe(1);
        return;
      }
      beam = res.beam;
    }
    throw new Error("Expected continuous 2.0s beam to expire on tick 60");
  });

  test("continuous beam refreshes a single live cue smoothly (no overlap/strobe), sweeping rotates and rampUp widens every frame", () => {
    const draft = {
      ...createDefaultSandboxDraft(),
      abilityFamily: "beam" as const,
      beamKeys: ["continuous" as const, "sweeping" as const, "rampUp" as const],
      beamWidth: 0.8,
    };
    const recipe = draftToPowerRecipe(draft, "beam-smooth-test");
    const rng = createSeededRng(13);
    const cast = executeRecipeCast(
      { ...createInitialGameplayState(), enemies: [] },
      createInitialPowerLabRuntime(),
      recipe,
      "player",
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      0,
      (p) => p,
      rng,
    );
    const beamId = cast.runtime.activeBeams?.[0]?.id ?? "";
    const prefix = getLiveBeamCuePrefix(beamId);
    let gameplay = cast.gameplay;
    let runtime = cast.runtime;
    const widths: number[] = [];
    const tipYs: number[] = [];
    const alphas: number[] = [];

    // Sample 10 consecutive ticks across non-tick and tick boundaries
    for (let i = 0; i < 10; i += 1) {
      const stepped = stepPowerLabTick(
        gameplay,
        runtime,
        [],
        1 / 30,
        (p) => p,
        rng,
        { playerPos: { x: 0, y: 0 } },
      );
      gameplay = { ...gameplay, enemies: stepped.enemies };
      runtime = stepped.runtime;
      const liveCues = runtime.visualCues.filter((c) =>
        c.id.startsWith(prefix),
      );
      expect(liveCues).toHaveLength(1);
      const cue = liveCues[0];
      expect(cue).toBeDefined();
      if (cue?.target) {
        widths.push(cue.radius ?? 0);
        tipYs.push(cue.target.y);
        alphas.push(cue.remainingSeconds / cue.durationSeconds);
      }
    }

    // No strobing opacity dips; stays at full intensity every frame
    expect(alphas.every((a) => a === 1)).toBe(true);
    // Smooth per-frame sweep rotation (every consecutive frame moves angle)
    for (let i = 1; i < tipYs.length; i += 1) {
      expect(tipYs[i] ?? 0).toBeGreaterThan(tipYs[i - 1] ?? 0);
    }
    // Smooth per-frame ramp-up width growth
    for (let i = 1; i < widths.length; i += 1) {
      expect(widths[i] ?? 0).toBeGreaterThan(widths[i - 1] ?? 0);
    }
  });

  test("charge beam compiles as charge-release, shows charge buildup then devastating release + overflow in preview", () => {
    const draft = {
      ...createDefaultSandboxDraft(),
      abilityFamily: "beam" as const,
      beamKeys: ["charge" as const, "continuous" as const, "overflow" as const],
      beamWidth: 0.8,
    };
    const recipe = draftToPowerRecipe(draft, "beam-charge-preview");
    expect(recipe.activation.mode).toBe("charge-release");

    const timing = getBeamPreviewTiming(recipe);
    expect(timing.chargeSeconds).toBeCloseTo(1.2, 4);
    expect(timing.activeSeconds).toBeCloseTo(2.8, 4);
    expect(timing.totalSeconds).toBeGreaterThan(4.5);

    const study = buildPowerStudy(draft, { seed: 42 });
    const chargeFrames = study.frames.filter((f) =>
      f.powerLab?.visualCues.some((c) => c.kind === "beam-charge"),
    );
    expect(chargeFrames.length).toBeGreaterThanOrEqual(30);

    const firstCharge = chargeFrames[0]?.powerLab?.visualCues.find(
      (c) => c.kind === "beam-charge",
    );
    const lastCharge = chargeFrames[
      chargeFrames.length - 1
    ]?.powerLab?.visualCues.find((c) => c.kind === "beam-charge");
    expect((lastCharge?.progress ?? 0) > (firstCharge?.progress ?? 1)).toBe(
      true,
    );
    expect((lastCharge?.radius ?? 0) > (firstCharge?.radius ?? 99)).toBe(true);
    expect((lastCharge?.target?.x ?? 0) > (firstCharge?.target?.x ?? 99)).toBe(
      true,
    );
    expect(lastCharge?.label).toBe("MAX CHARGE!");

    const sawReleaseFlash = study.frames.some((f) =>
      f.powerLab?.visualCues.some(
        (c) => c.kind === "aftershock-ring" && c.label === "FULL CHARGE!",
      ),
    );
    const sawOverflowBurst = study.frames.some((f) =>
      f.powerLab?.visualCues.some(
        (c) => c.kind === "aftershock-ring" && c.label === "Overflow!",
      ),
    );
    expect(sawReleaseFlash).toBe(true);
    expect(sawOverflowBurst).toBe(true);
  });
});
