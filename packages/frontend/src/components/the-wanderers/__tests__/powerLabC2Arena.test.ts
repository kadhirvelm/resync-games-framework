import { describe, expect, test } from "bun:test";
import {
  ARENA_PRESET_CATALOG,
  type ArenaPlaybackSpeed,
  type ArenaPresetId,
  ArenaScenarioDriver,
  buildArenaPanelAdapterState,
  buildArenaPreset,
  CONFINED_ARENA_BOUNDS,
  createDefaultArenaOptions,
  createRebuildCoordinator,
  FIELD_COMBO_ACTIONS,
  FIELD_COMBO_ELEMENTS,
  INFINITE_DUMMY_HP,
  runFieldComboBench,
  runFullFieldComboMatrix,
  runReactionBench,
} from "../logic/powerLab/arena";
import {
  DEMO_CONDUCT_RECIPE,
  DEMO_LAUNCH_BOUNCE_AFTERSHOCK_RECIPE,
} from "../logic/powerLab/fixtures";
import { buildPowerStudy, STUDY_FPS } from "../logic/powerStudy";
import { createDefaultSandboxDraft } from "../logic/sandboxBuilder";

const ALL_PRESET_IDS: readonly ArenaPresetId[] = [
  "single-dummy",
  "infinite-dummy",
  "line",
  "cluster",
  "surround",
  "moving-targets",
  "firing-squad",
  "boss",
  "confined-arena",
  "elemental-arena",
  "companion-pack",
  "simulated-coop",
  "conduct-triad",
  "ambush",
  "boss-with-adds",
  "low-hp-executes",
  "flank-pincer",
  "long-range-sniper",
  "elite-pack",
];

describe("C2-arena · Presets & Isolation", () => {
  test("supports all 19 required Arena presets with zero network writes", () => {
    expect(ARENA_PRESET_CATALOG.map((p) => p.id).sort()).toEqual(
      [...ALL_PRESET_IDS].sort(),
    );

    for (const presetId of ALL_PRESET_IDS) {
      const options = createDefaultArenaOptions(presetId, {
        seed: 77,
        targetCount: 4,
      });
      const built = buildArenaPreset(options);
      expect(built.presetId).toBe(presetId);
      expect(built.networkWrites).toBe(0);
      expect(built.gameplay.enemies.length).toBeGreaterThan(0);

      if (
        presetId === "single-dummy" ||
        presetId === "infinite-dummy" ||
        presetId === "boss"
      ) {
        expect(built.gameplay.enemies).toHaveLength(1);
      }
      if (presetId === "infinite-dummy") {
        expect(built.gameplay.enemies[0]?.maxHealth).toBe(INFINITE_DUMMY_HP);
      }
      if (presetId === "boss") {
        expect(built.gameplay.enemies[0]?.isBoss).toBe(true);
      }
      if (presetId === "confined-arena") {
        expect(built.bounds).toEqual(CONFINED_ARENA_BOUNDS);
        for (const e of built.gameplay.enemies) {
          expect(e.position.x).toBeLessThanOrEqual(CONFINED_ARENA_BOUNDS.maxX);
          expect(e.position.x).toBeGreaterThanOrEqual(
            CONFINED_ARENA_BOUNDS.minX,
          );
          expect(e.position.y).toBeLessThanOrEqual(CONFINED_ARENA_BOUNDS.maxY);
          expect(e.position.y).toBeGreaterThanOrEqual(
            CONFINED_ARENA_BOUNDS.minY,
          );
        }
      }
      if (presetId === "elemental-arena") {
        expect(built.runtime.spatialEntities.length).toBeGreaterThanOrEqual(3);
      }
      if (presetId === "companion-pack") {
        expect(built.gameplay.companions.length).toBeGreaterThanOrEqual(2);
      }
      if (presetId === "simulated-coop") {
        expect(built.simulatedAllies).toHaveLength(3);
        for (const ally of built.simulatedAllies) {
          expect(ally.isSimulated).toBe(true);
          expect(ally.label.toLowerCase()).toContain("simulated");
          expect(ally.label.toLowerCase()).toContain("no network");
        }
      }
      if (presetId === "conduct-triad") {
        expect(built.gameplay.enemies).toHaveLength(4);
        expect(
          built.gameplay.enemies.some((e) => e.id === "target-dry-control"),
        ).toBe(true);
      }
    }
  });

  test("simulated-coop scales enemy HP across party sizes 1..4 without network writes", () => {
    const solo = buildArenaPreset(
      createDefaultArenaOptions("simulated-coop", {
        simulatedPartySize: 1,
        targetCount: 1,
        targetHpOverride: 100,
      }),
    );
    const duo = buildArenaPreset(
      createDefaultArenaOptions("simulated-coop", {
        simulatedPartySize: 2,
        targetCount: 1,
        targetHpOverride: 100,
      }),
    );
    const quad = buildArenaPreset(
      createDefaultArenaOptions("simulated-coop", {
        simulatedPartySize: 4,
        targetCount: 1,
        targetHpOverride: 100,
      }),
    );

    expect(solo.simulatedAllies).toHaveLength(0);
    expect(duo.simulatedAllies).toHaveLength(1);
    expect(quad.simulatedAllies).toHaveLength(3);
    expect(solo.gameplay.enemies[0]?.maxHealth).toBe(100);
    expect(duo.gameplay.enemies[0]?.maxHealth).toBeGreaterThan(100);
    expect(quad.gameplay.enemies[0]?.maxHealth).toBeGreaterThan(
      duo.gameplay.enemies[0]?.maxHealth ?? 0,
    );
  });

  test("supports configurable spacing, distance, facing, pre-applied statuses, stacks, gear, and ally loadouts", () => {
    const built = buildArenaPreset(
      createDefaultArenaOptions("line", {
        allies: [
          {
            archetypeId: "ember-wisp",
            buffKind: "haste",
            statuses: ["burn"],
          },
        ],
        distanceUnits: 2.5,
        gear: {
          passives: [
            {
              color: "#f97316",
              description: "Test crit bonus",
              effect: { bonusChance: 0.25, kind: "crit-chance" },
              id: "test-gear-crit",
              name: "Test Lens",
            },
          ],
        },
        includeDryControlTarget: false,
        initialStatusStacks: { bleed: 3 },
        playerFacing: -1,
        preAppliedStatuses: ["bleed", "wet"],
        statusImmunities: { "line-2": ["wet"] },
        targetCount: 3,
        targetFacing: 1,
        targetHpOverride: 250,
        targetSpacingUnits: 1.75,
      }),
    );

    expect(built.wanderer.facing).toBe(-1);
    expect(built.gameplay.enemies).toHaveLength(3);
    expect(built.gameplay.enemies[0]?.position.x).toBeCloseTo(2.5, 5);
    expect(built.gameplay.enemies[1]?.position.x).toBeCloseTo(4.25, 5);
    expect(built.gameplay.enemies[2]?.position.x).toBeCloseTo(6.0, 5);
    expect(built.gameplay.enemies[0]?.facing).toBe(1);
    expect(built.gameplay.enemies[0]?.maxHealth).toBe(250);
    expect(built.gameplay.companions).toHaveLength(1);
    expect(built.gameplay.passives.some((p) => p.id === "test-gear-crit")).toBe(
      true,
    );

    const e1Statuses =
      built.runtime.enemyRuntime["line-1"]?.extendedStatuses ?? [];
    const e2Statuses =
      built.runtime.enemyRuntime["line-2"]?.extendedStatuses ?? [];
    expect(e1Statuses.find((s) => s.id === "bleed")?.stacks).toBe(3);
    expect(e1Statuses.some((s) => s.id === "wet")).toBe(true);
    expect(e2Statuses.some((s) => s.id === "wet")).toBe(false);
  });

  test("preserves existing powerStudy exports and behavior", () => {
    const study = buildPowerStudy(createDefaultSandboxDraft());
    expect(study.frames).toHaveLength(2 * STUDY_FPS + 1);
  });
});

describe("C2-arena · Controls, Checkpoints, Replay & Playback Speed", () => {
  test("bounded checkpoints + deterministic seek/scrub match live run without mutating live ticks", () => {
    const options = createDefaultArenaOptions("conduct-triad", {
      checkpointIntervalTicks: 5,
      maxCheckpoints: 6,
      seed: 123,
    });
    const driverA = new ArenaScenarioDriver(options);
    const driverB = new ArenaScenarioDriver(options);

    // Cast Conduct on tick 0 in both drivers and step 45 ticks
    driverA.step([
      {
        actorId: "player",
        aim: { x: 1, y: 0 },
        clientTick: 0,
        kind: "test-cast",
        recipe: DEMO_CONDUCT_RECIPE,
        seq: 1,
      },
    ]);
    driverB.step([
      {
        actorId: "player",
        aim: { x: 1, y: 0 },
        clientTick: 0,
        kind: "test-cast",
        recipe: DEMO_CONDUCT_RECIPE,
        seq: 1,
      },
    ]);

    const snapshotAt22 = driverA.stepMany(21);
    const finalA = driverA.stepMany(23);
    driverB.stepMany(44);

    // Bounded checkpoint limit enforced
    expect(driverA.getCheckpointTicks().length).toBeLessThanOrEqual(6);
    expect(driverA.getCheckpointTicks()[0]).toBe(0);

    // previewSeek must match tick 22 without moving driverA cursor from tick 45
    const preview22 = driverA.previewSeek(22);
    expect(driverA.getFrameView().currentTick).toBe(45);
    expect(preview22.currentTick).toBe(22);
    expect(preview22.gameplay.enemies.map((e) => e.health)).toEqual(
      snapshotAt22.gameplay.enemies.map((e) => e.health),
    );
    expect(preview22.targetDamageTakenById).toEqual(
      snapshotAt22.targetDamageTakenById,
    );

    // seek backward and scrub back forward produces bit-identical final state
    const scrubbedBack = driverA.scrub(12);
    expect(scrubbedBack.currentTick).toBe(12);
    const scrubbedForward = driverA.seek(45);
    expect(scrubbedForward.gameplay.enemies.map((e) => e.health)).toEqual(
      finalA.gameplay.enemies.map((e) => e.health),
    );
    expect(scrubbedForward.gameplay.enemies.map((e) => e.health)).toEqual(
      driverB.getFrameView().gameplay.enemies.map((e) => e.health),
    );
    expect(scrubbedForward.targetDamageTakenById).toEqual(
      driverB.getFrameView().targetDamageTakenById,
    );
    expect(driverA.getAllRecordedEvents()).toEqual(
      driverB.getAllRecordedEvents(),
    );
  });

  test("playback speeds 0.25x / 0.5x / 1x affect playback rate ONLY, never simulation math", () => {
    const speeds: ArenaPlaybackSpeed[] = [0.25, 0.5, 1];
    const results = speeds.map((speed) => {
      const d = new ArenaScenarioDriver(
        createDefaultArenaOptions("conduct-triad", {
          fixedDtSeconds: 1 / 30,
          seed: 99,
        }),
      );
      d.setPlaybackSpeed(speed);
      d.step([
        {
          actorId: "player",
          aim: { x: 1, y: 0 },
          clientTick: 0,
          kind: "test-cast",
          recipe: DEMO_CONDUCT_RECIPE,
          seq: 1,
        },
      ]);
      // Step via wall-clock playback until tick 16 is reached
      let steps = 1;
      let loops = 0;
      while (d.getFrameView().currentTick < 16 && loops < 200) {
        steps += d.advancePlayback(1 / 30).stepsExecuted;
        loops += 1;
      }
      return {
        frame: d.getFrameView(),
        loops,
        speed,
        steps,
      };
    });

    const slow = results[0];
    const half = results[1];
    const full = results[2];
    expect(slow?.frame.currentTick).toBe(16);
    expect(half?.frame.currentTick).toBe(16);
    expect(full?.frame.currentTick).toBe(16);

    // Slower playback required more wall-clock ticks, yet sim math is 100% identical!
    expect((slow?.loops ?? 0) > (half?.loops ?? 0)).toBe(true);
    expect((half?.loops ?? 0) > (full?.loops ?? 0)).toBe(true);
    expect(slow?.frame.elapsedSeconds).toBeCloseTo(
      full?.frame.elapsedSeconds ?? 0,
      8,
    );
    expect(slow?.frame.gameplay.enemies.map((e) => e.health)).toEqual(
      full?.frame.gameplay.enemies.map((e) => e.health),
    );
    expect(half?.frame.targetDamageTakenById).toEqual(
      full?.frame.targetDamageTakenById,
    );
  });

  test("pause, stop, and hidden stop playback immediately; rebuild coordinator cancels stale work", () => {
    const driver = new ArenaScenarioDriver(
      createDefaultArenaOptions("single-dummy"),
    );
    driver.pause();
    expect(driver.advancePlayback(0.2).stepsExecuted).toBe(0);
    driver.resume();
    driver.setVisible(false);
    expect(driver.advancePlayback(0.2).stepsExecuted).toBe(0);
    driver.setVisible(true);
    expect(driver.advancePlayback(0.1).stepsExecuted).toBeGreaterThan(0);
    driver.stop();
    expect(driver.advancePlayback(0.2).stepsExecuted).toBe(0);

    const coordinator = createRebuildCoordinator();
    const staleToken = coordinator.requestRebuild();
    const freshToken = coordinator.requestRebuild();
    expect(coordinator.isCurrent(staleToken)).toBe(false);
    expect(coordinator.isCurrent(freshToken)).toBe(true);
    coordinator.cancelPending();
    expect(coordinator.isCurrent(freshToken)).toBe(false);
  });

  test("supports infinite dummy, resistance, unlimited mana, cooldown bypass, forced crit, invincible player, repeat cast, respawn, and reset", () => {
    const driver = new ArenaScenarioDriver(
      createDefaultArenaOptions("infinite-dummy", {
        cooldownBypass: true,
        distanceUnits: 1.5,
        forcedCrit: true,
        infiniteTargetHp: true,
        invinciblePlayer: true,
        repeatCastRecipe: DEMO_LAUNCH_BOUNCE_AFTERSHOCK_RECIPE,
        seed: 42,
        targetResistances: { "*": 0.5 },
        unlimitedMana: true,
      }),
    );

    const cast1 = driver.repeatCast();
    expect(cast1.wanderer.mana).toBe(cast1.wanderer.maxMana);
    expect(cast1.gameplay.enemies[0]?.health).toBe(INFINITE_DUMMY_HP);
    expect(
      cast1.targetDamageTakenById["infinite-dummy-1"] ?? 0,
    ).toBeGreaterThan(0);
    expect(
      cast1.domainEvents.some(
        (ev) => ev.kind === "damage-dealt" && ev.isCrit === true,
      ),
    ).toBe(true);

    // Repeat cast works immediately with unlimited mana + cooldown bypass
    const dmgAfter1 = cast1.targetDamageTakenById["infinite-dummy-1"] ?? 0;
    const cast2 = driver.repeatCast();
    expect(
      (cast2.targetDamageTakenById["infinite-dummy-1"] ?? 0) > dmgAfter1,
    ).toBe(true);

    // Respawn & reset restore clean state
    const respawned = driver.respawnTargets();
    expect(respawned.gameplay.enemies[0]?.health).toBe(INFINITE_DUMMY_HP);

    const reset = driver.reset();
    expect(reset.currentTick).toBe(0);
    expect(reset.targetDamageTakenById).toEqual({});
    expect(driver.getAllRecordedEvents()).toHaveLength(0);
  });

  test("firing-squad with attacks disabled blocks enemy projectiles; moving-targets move unless frozen", () => {
    const moving = new ArenaScenarioDriver(
      createDefaultArenaOptions("moving-targets", { targetCount: 2 }),
    );
    const initialY = moving.getFrameView().gameplay.enemies[0]?.position.y ?? 0;
    moving.stepMany(15);
    const movedY = moving.getFrameView().gameplay.enemies[0]?.position.y ?? 0;
    expect(movedY).not.toBe(initialY);

    const frozen = new ArenaScenarioDriver(
      createDefaultArenaOptions("moving-targets", {
        freezeEnemyMovement: true,
        targetCount: 2,
      }),
    );
    const frozenInitialY =
      frozen.getFrameView().gameplay.enemies[0]?.position.y ?? 0;
    frozen.stepMany(15);
    expect(frozen.getFrameView().gameplay.enemies[0]?.position.y).toBe(
      frozenInitialY,
    );

    const safeSquad = new ArenaScenarioDriver(
      createDefaultArenaOptions("firing-squad", {
        disableEnemyAttacks: true,
        invinciblePlayer: true,
        targetCount: 2,
      }),
    );
    safeSquad.stepMany(20);
    expect(safeSquad.getFrameView().gameplay.projectiles).toHaveLength(0);
    expect(safeSquad.getFrameView().wanderer.health).toBe(
      safeSquad.getFrameView().wanderer.maxHealth,
    );
  });

  test("panel adapter exposes D3-compatible pure snapshot", () => {
    const driver = new ArenaScenarioDriver(
      createDefaultArenaOptions("simulated-coop"),
    );
    driver.stepMany(3);
    const adapter = buildArenaPanelAdapterState(driver);
    expect(adapter.currentFrame).toBe(3);
    expect(adapter.totalFrames).toBe(4);
    expect(adapter.presetCatalog).toHaveLength(19);
    expect(adapter.simulatedAllies).toHaveLength(3);
  });
});

describe("C2-arena · Interactive Reaction Bench & Field Combo Bench", () => {
  test("Reaction Bench handles symmetric pairs, consumption, triad chain damage, and order", () => {
    const wetThenShock = runReactionBench({
      baseAttack: 24,
      first: "wet",
      firstStacks: 1,
      mode: "play-chain",
      order: "a-then-b",
      second: "shock",
      secondStacks: 2,
      targetGroup: "triad",
    });
    const shockThenWet = runReactionBench({
      baseAttack: 24,
      first: "wet",
      mode: "play-chain",
      order: "b-then-a",
      second: "shock",
      targetGroup: "triad",
    });

    expect(wetThenShock.triggeredReactionIds).toContain("conduct");
    expect(shockThenWet.triggeredReactionIds).toContain("conduct");
    expect(wetThenShock.consumedStatuses).toContain("shock");
    expect(wetThenShock.consumedStatuses).not.toContain("wet");
    expect(wetThenShock.totalDamage).toBeGreaterThan(0);
    expect(
      wetThenShock.targets[0]?.remainingStatuses.some((s) => s.id === "wet"),
    ).toBe(true);
    expect(
      wetThenShock.targets[0]?.remainingStatuses.some((s) => s.id === "shock"),
    ).toBe(false);
    expect(wetThenShock.targets[1]?.totalDamage).toBeGreaterThan(0);
    expect(wetThenShock.targets[2]?.totalDamage).toBeGreaterThan(0);
  });

  test("Reaction Bench reports unmet event requirements and executes event reactions (shatter, rupture, demolition)", () => {
    // Missing heavy-melee event for Shatter
    const missingEvent = runReactionBench({
      first: "freeze",
      mode: "step-first",
      second: "heavy-melee",
      targetGroup: "single",
    });
    expect(missingEvent.triggeredReactionIds).toEqual([]);
    const shatterReq = missingEvent.requirements.find(
      (r) => r.id === "shatter",
    );
    expect(shatterReq?.satisfied).toBe(false);
    expect(shatterReq?.missingRequirement).toBeDefined();

    // Full chain freeze -> heavy-melee triggers Shatter
    const shatter = runReactionBench({
      baseAttack: 30,
      first: "freeze",
      mode: "play-chain",
      order: "a-then-b",
      second: "heavy-melee",
      targetGroup: "single",
    });
    expect(shatter.triggeredReactionIds).toContain("shatter");
    expect(shatter.consumedStatuses).toContain("freeze");
    expect(shatter.totalDamage).toBeGreaterThan(0);

    // mark + crit triggers Rupture
    const rupture = runReactionBench({
      baseAttack: 30,
      first: "mark",
      firstStacks: 2,
      second: "crit",
      targetGroup: "single",
    });
    expect(rupture.triggeredReactionIds).toContain("rupture");
    expect(rupture.totalDamage).toBeGreaterThan(0);

    // petrified + knockback triggers Demolition
    const demolition = runReactionBench({
      baseAttack: 30,
      first: "petrified",
      second: "knockback",
      targetGroup: "single",
    });
    expect(demolition.triggeredReactionIds).toContain("demolition");
  });

  test("Reaction Bench enforces status immunities and target damage resistance", () => {
    const blocked = runReactionBench({
      customTargets: [
        {
          damageResistance: 0.5,
          hp: 160,
          id: "immune-dummy",
          immuneStatuses: ["shock"],
          position: { x: 0, y: 0 },
        },
      ],
      first: "wet",
      second: "shock",
      targetGroup: "custom",
    });

    expect(blocked.triggeredReactionIds).toEqual([]);
    expect(blocked.immunityBlocks).toEqual([
      { statusId: "shock", targetId: "immune-dummy" },
    ]);
    expect(blocked.targets[0]?.blockedStatuses).toContain("shock");
    expect(
      blocked.targets[0]?.remainingStatuses.some((s) => s.id === "wet"),
    ).toBe(true);
  });

  test("Field Combo Bench covers all 7 elements x 3 actions = 21 unique combos", () => {
    const matrix = runFullFieldComboMatrix(24);
    expect(matrix).toHaveLength(
      FIELD_COMBO_ELEMENTS.length * FIELD_COMBO_ACTIONS.length,
    );
    expect(matrix).toHaveLength(21);
    expect(new Set(matrix.map((m) => m.comboId)).size).toBe(21);

    const fireDodge = runFieldComboBench({ action: "dodge", element: "fire" });
    expect(fireDodge.spawnedTrail).toBeDefined();
    expect(fireDodge.appliedStatus).toBe("burn");

    const healingProj = runFieldComboBench({
      action: "projectile",
      element: "healing",
    });
    expect(healingProj.healApplied).toBeGreaterThan(0);

    const shadowDodge = runFieldComboBench({
      action: "dodge",
      element: "shadow",
    });
    expect(shadowDodge.grantsStealth).toBe(true);

    const shadowProj = runFieldComboBench({
      action: "projectile",
      element: "shadow",
    });
    expect(shadowProj.pierceBonus).toBe(2);

    const lightningProj = runFieldComboBench({
      action: "projectile",
      element: "lightning",
    });
    expect(lightningProj.chainHits.length).toBeGreaterThan(0);

    const gravityMelee = runFieldComboBench({
      action: "melee",
      element: "gravity",
    });
    expect(gravityMelee.pulledTargets.length).toBeGreaterThan(0);
  });
});
