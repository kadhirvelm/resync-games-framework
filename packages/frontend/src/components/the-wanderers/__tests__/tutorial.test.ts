import { describe, expect, test } from "bun:test";
import { createHomeTownNpcs } from "../logic/homeTown";
import {
  ACTION_REPLAY_TUTORIAL,
  caveFocus,
  clampTutorialPosition,
  createInitialTutorialState,
  createTutorialGameplayState,
  createTutorialWorld,
  getTutorialMaxWalkableX,
  stepTutorialProgress,
  TUTORIAL_DODGE_WAVE_X,
  TUTORIAL_ENEMY_IDS,
  TUTORIAL_EVOLVE_SHRINE_X,
  TUTORIAL_EXIT_PORTAL_POS,
  TUTORIAL_RANGED_STREAM_X,
  TUTORIAL_SPAWN,
  takeCaveFind,
} from "../logic/tutorial";
import {
  createInitialWandererState,
  DEFAULT_WANDERER_CONFIG,
} from "../logic/wandererSimulation";

describe("The Wanderers interactive tutorial", () => {
  test("initializes new game with wake-up cutscene and replay without intro", () => {
    const fresh = createInitialTutorialState(false);
    expect(fresh.introOpen).toBe(true);
    expect(fresh.stage).toBe("move");

    const replay = createInitialTutorialState(true);
    expect(replay.introOpen).toBe(false);
    expect(replay.isReplay).toBe(true);
  });

  test("Haven Town includes the replayable Awakening Cave", () => {
    const npcs = createHomeTownNpcs(0);
    const arch = npcs.find((n) => n.id === "npc-training-arch");
    expect(arch).toBeDefined();
    expect(arch?.definition.interactions[0]?.kind).toBe("custom");
    if (arch?.definition.interactions[0]?.kind === "custom") {
      expect(arch.definition.interactions[0].actionTag).toBe(
        ACTION_REPLAY_TUTORIAL,
      );
    }
  });

  test("advances through all 7 stages from movement to evolution and exit", () => {
    const world = createTutorialWorld();
    let tut = { ...createInitialTutorialState(false), introOpen: false };
    let gameplay = createTutorialGameplayState();
    let actor = {
      ...createInitialWandererState(world.bounds, DEFAULT_WANDERER_CONFIG),
      mode: "paused" as const,
      position: { ...TUTORIAL_SPAWN },
    };

    // Gate 1 blocks moving straight past the move chamber
    expect(getTutorialMaxWalkableX(tut)).toBeLessThan(-22);
    expect(clampTutorialPosition({ x: 10, y: 0 }, tut).x).toBeLessThan(-22);

    // 1. Moving only right (D) does not unlock dodge yet; all 4 directions (W/A/S/D) light up first
    actor = {
      ...actor,
      position: { x: -25.0, y: 0 },
      velocity: { x: 4, y: 0 },
    };
    let step = stepTutorialProgress(tut, gameplay, actor, 0.016);
    tut = step.tutorial;
    expect(tut.movedDirs.d).toBe(true);
    expect(tut.stage).toBe("move");

    actor = {
      ...actor,
      position: { x: -25.0, y: 0.5 },
      velocity: { x: 0, y: 4 },
    };
    tut = stepTutorialProgress(tut, gameplay, actor, 0.016).tutorial;
    actor = {
      ...actor,
      position: { x: -25.5, y: 0.5 },
      velocity: { x: -4, y: 0 },
    };
    tut = stepTutorialProgress(tut, gameplay, actor, 0.016).tutorial;
    actor = {
      ...actor,
      position: { x: -25.5, y: 0 },
      velocity: { x: 0, y: -4 },
    };
    tut = stepTutorialProgress(tut, gameplay, actor, 0.016).tutorial;
    expect(tut.movedDirs).toEqual({ a: true, d: true, s: true, w: true });
    expect(tut.stage).toBe("move");

    actor = {
      ...actor,
      position: { x: -25.0, y: 0 },
      velocity: { x: 4, y: 0 },
    };
    step = stepTutorialProgress(tut, gameplay, actor, 0.016);
    tut = step.tutorial;
    expect(tut.stage).toBe("dodge");
    expect(caveFocus(tut, gameplay, actor.position).hint).toContain("Space");

    const crossing = { x: TUTORIAL_DODGE_WAVE_X + 0.2, y: 0 };
    expect(clampTutorialPosition(crossing, tut).x).toBeLessThan(
      TUTORIAL_DODGE_WAVE_X,
    );
    expect(clampTutorialPosition(crossing, tut, true).x).toBe(crossing.x);
    expect(
      stepTutorialProgress(
        tut,
        gameplay,
        { ...actor, dodgeRemainingSeconds: 0.1 },
        0.016,
      ).tutorial.stage,
    ).toBe("dodge");
    // 2. Dodge in dodge chamber
    actor = {
      ...actor,
      dodgeRemainingSeconds: 0.2,
      position: { x: -16, y: 0 },
    };
    step = stepTutorialProgress(tut, gameplay, actor, 0.016);
    tut = step.tutorial;
    expect(tut.stage).toBe("melee");
    expect(tut.meleeDefeated).toBe(0);

    // 3. Equip the Katana first; only then do the 2 Ink Puffs appear
    step = stepTutorialProgress(tut, gameplay, actor, 0.016);
    tut = step.tutorial;
    gameplay = step.gameplay;
    expect(tut.spawnedMeleeEnemies).toBe(false);
    expect(gameplay.enemies).toHaveLength(0);
    expect(caveFocus(tut, gameplay, actor.position).cue).toBe("interact");
    const katana = takeCaveFind(gameplay, { x: -6.8, y: 0 }, "tut-wpn-katana");
    if (!katana?.ok) throw Error(katana?.message);
    step = stepTutorialProgress(tut, katana.gameplay, actor, 0.016);
    tut = step.tutorial;
    gameplay = step.gameplay;
    expect(tut.spawnedMeleeEnemies).toBe(true);
    expect(gameplay.enemies).toHaveLength(2);
    expect(caveFocus(tut, gameplay, actor.position).cue).toBe("attack");
    gameplay = {
      ...gameplay,
      enemies: gameplay.enemies.filter(
        (e) =>
          e.id !== TUTORIAL_ENEMY_IDS.meleePuffA &&
          e.id !== TUTORIAL_ENEMY_IDS.meleePuffB,
      ),
    };
    step = stepTutorialProgress(tut, gameplay, actor, 0.016);
    tut = step.tutorial;
    gameplay = step.gameplay;
    expect(tut.stage).toBe("ranged");
    // Stream prevents walking right over the hover spores
    expect(getTutorialMaxWalkableX(tut)).toBeLessThan(TUTORIAL_RANGED_STREAM_X);

    // No ranged targets until the real bow is equipped.
    expect(
      stepTutorialProgress(tut, gameplay, actor, 0.016).gameplay.enemies,
    ).toHaveLength(0);
    gameplay = stepTutorialProgress(tut, gameplay, actor, 0.016).gameplay;
    const bow = takeCaveFind(gameplay, { x: 5.8, y: 0 }, "tut-wpn-bow");
    if (!bow?.ok) throw Error(bow?.message);
    step = stepTutorialProgress(tut, bow.gameplay, actor, 0.016);
    expect(step.gameplay.enemies).toHaveLength(2);
    step = stepTutorialProgress(
      step.tutorial,
      { ...step.gameplay, enemies: [] },
      actor,
      0.016,
    );
    expect(step.tutorial.stage).toBe("gem");
    expect(
      stepTutorialProgress(step.tutorial, step.gameplay, actor, 0.016).gameplay
        .enemies,
    ).toHaveLength(0);
    step = stepTutorialProgress(step.tutorial, step.gameplay, actor, 0.016);
    const gem = takeCaveFind(
      step.gameplay,
      { x: 19, y: 0 },
      "tut-gem-cone-triple",
    );
    if (!gem?.ok) throw Error(gem?.message);
    step = stepTutorialProgress(step.tutorial, gem.gameplay, actor, 0.016);
    expect(step.tutorial.socketedGem).toBe(true);
    expect(step.gameplay.enemies).toHaveLength(3);
    expect(step.gameplay.enemies[0]?.id).toBe(TUTORIAL_ENEMY_IDS.gemBrute);
    step = stepTutorialProgress(
      step.tutorial,
      { ...step.gameplay, enemies: [] },
      actor,
      0.016,
    );
    tut = step.tutorial;
    gameplay = step.gameplay;
    expect(tut.stage).toBe("level");
    expect(gameplay.unspentStatPoints).toBeGreaterThanOrEqual(2);
    expect(caveFocus(tut, gameplay, actor.position).cue).toBe("level");

    // Spending at least 1 stat point unlocks the Echo Shrine evolution preview
    gameplay = {
      ...gameplay,
      allocatedStats: { ...gameplay.allocatedStats, attack: 1 },
      unspentStatPoints: gameplay.unspentStatPoints - 1,
    };
    step = stepTutorialProgress(tut, gameplay, actor, 0.016);
    tut = step.tutorial;
    gameplay = step.gameplay;
    expect(tut.stage).toBe("evolve");
    expect(gameplay.npcs).toHaveLength(0);
    // 6. Step into Echo Shrine -> grants Lv. 10 preview & spawns 3 Evolution Gems
    actor = { ...actor, position: { x: TUTORIAL_EVOLVE_SHRINE_X, y: 0 } };
    step = stepTutorialProgress(tut, gameplay, actor, 0.016);
    tut = step.tutorial;
    gameplay = step.gameplay;
    expect(tut.triggeredEvolutionPreview).toBe(true);
    expect(gameplay.level).toBe(10);
    expect(gameplay.evolutionGemPickups?.length).toBe(3);

    // Picking an evolution advances to exit
    gameplay = {
      ...gameplay,
      affinityPath: "ember",
      evolutionTier: 1,
    };
    step = stepTutorialProgress(tut, gameplay, actor, 0.016);
    tut = step.tutorial;
    expect(tut.stage).toBe("exit");

    // 7. Step onto Haven Waystone portal -> completes tutorial
    actor = {
      ...actor,
      position: { ...TUTORIAL_EXIT_PORTAL_POS },
    };
    step = stepTutorialProgress(tut, gameplay, actor, 0.016);
    expect(step.completedNow).toBe(true);
  });

  test("protects players with a safe HP floor and tracks time for delayed hints", () => {
    const world = createTutorialWorld();
    let tut = { ...createInitialTutorialState(false), introOpen: false };
    const gameplay = createTutorialGameplayState();
    const actor = {
      ...createInitialWandererState(world.bounds, DEFAULT_WANDERER_CONFIG),
      health: 1,
      maxHealth: DEFAULT_WANDERER_CONFIG.maxHealth,
      mode: "paused" as const,
      position: { ...TUTORIAL_SPAWN },
    };

    const step = stepTutorialProgress(tut, gameplay, actor, 6.2);
    expect(step.wanderer.health).toBeGreaterThan(10);
    tut = step.tutorial;
    expect(tut.stageElapsedSeconds).toBeGreaterThan(6);
  });
});
