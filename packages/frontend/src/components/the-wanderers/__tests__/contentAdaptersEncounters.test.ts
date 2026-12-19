import { describe, expect, it } from "bun:test";
import {
  type AssetRenditionRecord,
  type BossMechanicsPayload,
  type ContentDefinitionRecord,
  type ContentPlacementRecord,
  type ContentReleaseManifest,
  type EnemyMechanicsPayload,
  THISTLE_BELL_RENDITION,
  THISTLE_BELL_SOURCE_ASSET,
  WANDERERS_CONTENT_COMPATIBILITY_VERSION,
  WANDERERS_CONTENT_SCHEMA_VERSION,
} from "@resync-game-framework/api";
import { ENEMY_ARCHETYPES } from "../data/regionContent";
import {
  buildDefaultVisualSetForRole,
  buildWanderersReleaseOverlay,
  createRoleTemplateDefinition,
  getDefaultRoleAdapterRegistry,
} from "../logic/contentStudio";
import {
  createInitialGameplayState,
  getVisibleBoss,
  isRegionVictoryBoss,
  stepGameplayLoop,
  triggerBasicAttack,
} from "../logic/gameplayLoop";
import {
  createInitialWandererState,
  DEFAULT_WANDERER_CONFIG,
} from "../logic/wandererSimulation";

function makeRendition(id: string, publicUrl: string): AssetRenditionRecord {
  return {
    ...THISTLE_BELL_RENDITION,
    id,
    publicUrl,
    storageKey: `wanderers/test/${id}.png`,
  };
}

function makePlacement(
  id: string,
  def: ContentDefinitionRecord,
  x: number,
  y: number,
): ContentPlacementRecord {
  return {
    compatibilityVersion: WANDERERS_CONTENT_COMPATIBILITY_VERSION,
    contentId: def.id,
    contentRevision: def.revision,
    createdAt: "2026-01-15T12:00:00.000Z",
    enabled: true,
    id,
    position: { x, y },
    regionId: "sunlit-meadow",
    revision: 1,
    scale: 1,
    schemaVersion: WANDERERS_CONTENT_SCHEMA_VERSION,
    updatedAt: "2026-01-15T12:00:00.000Z",
  };
}

function makeManifest(
  releaseId: string,
  definitions: ContentDefinitionRecord[],
  placements: ContentPlacementRecord[],
  renditions: AssetRenditionRecord[],
): ContentReleaseManifest {
  return {
    compatibilityVersion: WANDERERS_CONTENT_COMPATIBILITY_VERSION,
    definitions,
    label: `Lane G Release ${releaseId}`,
    placements,
    previousReleaseId: null,
    publishedAt: "2026-01-15T12:05:00.000Z",
    releaseId,
    releaseVersion: 1,
    renditions,
    schemaVersion: WANDERERS_CONTENT_SCHEMA_VERSION,
    sourceAssets: [{ ...THISTLE_BELL_SOURCE_ASSET, id: "asset-lane-g" }],
  };
}

function makeEnemyDef(
  id: string,
  name: string,
  mechanicsOverrides: Partial<EnemyMechanicsPayload> & {
    dropTable?: Array<{ contentId: string; weight: number }>;
    resistances?: Record<string, number>;
    telegraphSeconds?: number;
  } = {},
  scale = 1,
  renditionId = "rend-enemy",
): ContentDefinitionRecord {
  const base = createRoleTemplateDefinition("enemy", {
    id,
    name,
  });
  const baseMechanics = base.mechanics as EnemyMechanicsPayload;
  return {
    ...base,
    id,
    mechanics: {
      ...baseMechanics,
      ...mechanicsOverrides,
      role: "enemy",
    } as EnemyMechanicsPayload,
    name,
    status: "published",
    tags: ["enemy", "beetle"],
    visualSet: {
      ...buildDefaultVisualSetForRole("enemy", {
        name,
        renditionId,
        scale,
      }),
      fallbackIconRenditionId: renditionId,
    },
  };
}

function makeBossDef(
  id: string,
  name: string,
  victoryPolicy: "encounter-reward" | "region-victory",
  overrides: Partial<BossMechanicsPayload> & {
    dropTable?: Array<{ contentId: string; weight: number }>;
    rewardXp?: number;
  } = {},
  scale = 2.2,
  renditionId = "rend-boss",
): ContentDefinitionRecord {
  const base = createRoleTemplateDefinition("boss", {
    id,
    name,
  });
  const baseMechanics = base.mechanics as BossMechanicsPayload;
  return {
    ...base,
    id,
    mechanics: {
      ...baseMechanics,
      arenaCenter: { x: 2, y: 0 },
      arenaRadius: 12,
      encounterId: `enc-${id}`,
      maxHealth: 200,
      moveSpeedTilesPerSec: 2.0,
      phases: [
        {
          abilityIds: ["slam"],
          hpThresholdRatio: 1.0,
          name: "Phase 1 · Awakening",
          phaseIndex: 0,
        },
        {
          abilityIds: ["summon-adds"],
          hpThresholdRatio: 0.7,
          name: "Phase 2 · Call the Swarm",
          phaseIndex: 1,
        },
        {
          abilityIds: ["shockwave"],
          hpThresholdRatio: 0.35,
          name: "Phase 3 · Final Surge",
          phaseIndex: 2,
        },
      ],
      rewardId: `reward-${id}`,
      role: "boss",
      triggerRadius: 14,
      victoryPolicy,
      ...overrides,
    } as BossMechanicsPayload,
    name,
    status: "published",
    tags: ["boss", "dread-dragon"],
    visualSet: {
      ...buildDefaultVisualSetForRole("boss", {
        name,
        renditionId,
        scale,
      }),
      fallbackIconRenditionId: renditionId,
    },
  };
}

describe("Lane G encounter adapters (enemy, elite, boss)", () => {
  it("registers enemy and boss adapters in the default role registry", () => {
    const registry = getDefaultRoleAdapterRegistry();
    expect(registry.has("enemy")).toBe(true);
    expect(registry.has("boss")).toBe(true);
  });

  it("preserves full backward compatibility when releaseOverlay is omitted or null", () => {
    const omitted = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    const nulled = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1, null);
    expect(omitted.enemies.length).toBe(nulled.enemies.length);
    expect(omitted.customEnemySpawns).toEqual([]);
    expect(omitted.customBossEncounters).toEqual([]);
    expect(omitted.defeatedEncounterIds).toEqual([]);
    expect(nulled.runStatus).toBe("playing");
  });

  it("hydrates custom enemies and elites with blueprint, resistances, drop table, and fixed hitbox radius", () => {
    const normalRendition = makeRendition(
      "rend-enemy",
      "/assets/enemy/briar-beetle.png",
    );
    const unsafeRendition = makeRendition(
      "rend-unsafe",
      "data:image/png;base64,iVBORw0KGgo=",
    );

    const enemySmallArt = makeEnemyDef(
      "def-beetle-small",
      "Briar Beetle",
      {
        aggroRadiusTiles: 9,
        archetypeId: "beetle",
        attackRangeTiles: 2.0,
        baseDamage: 11,
        dropTable: [{ contentId: "item-shell", weight: 3 }],
        isAlpha: false,
        maxHealth: 42,
        moveSpeedTilesPerSec: 2.8,
        resistances: { physical: 0.5 },
        rewardXp: 35,
        telegraphSeconds: 0.55,
      },
      0.25,
      "rend-enemy",
    );
    const eliteHugeArt = makeEnemyDef(
      "def-beetle-elite",
      "Elder Briar Beetle",
      {
        aggroRadiusTiles: 10,
        archetypeId: "beetle",
        attackRangeTiles: 2.2,
        baseDamage: 18,
        dropTable: [{ contentId: "item-core", weight: 1 }],
        isAlpha: true,
        maxHealth: 95,
        moveSpeedTilesPerSec: 3.1,
        rewardXp: 80,
      },
      9.5,
      "rend-unsafe",
    );

    const manifest = makeManifest(
      "rel-enemy-1",
      [enemySmallArt, eliteHugeArt],
      [
        makePlacement("pl-1", enemySmallArt, 1.5, 0),
        makePlacement("pl-2", eliteHugeArt, 4.5, 0),
      ],
      [normalRendition, unsafeRendition],
    );

    const overlay = buildWanderersReleaseOverlay(manifest);
    expect(overlay).not.toBeNull();
    expect(overlay?.customEnemySpawns).toHaveLength(2);

    const smallSpawn = overlay?.customEnemySpawns?.[0];
    const eliteSpawn = overlay?.customEnemySpawns?.[1];
    expect(smallSpawn?.footprintRadius).toBe(ENEMY_ARCHETYPES.slime.radius);
    expect(eliteSpawn?.footprintRadius).toBe(
      ENEMY_ARCHETYPES.slime.radius * 1.28,
    );
    // Unsafe data: URL must be rejected
    expect(smallSpawn?.iconUrl).toBe("/assets/enemy/briar-beetle.png");
    expect(eliteSpawn?.iconUrl).toBeUndefined();

    const state = createInitialGameplayState(
      DEFAULT_WANDERER_CONFIG,
      1,
      overlay,
    );
    const hydratedSmall = state.enemies.find(
      (e) => e.contentDefId === "def-beetle-small",
    );
    const hydratedElite = state.enemies.find(
      (e) => e.contentDefId === "def-beetle-elite",
    );
    expect(hydratedSmall).toBeDefined();
    expect(hydratedElite).toBeDefined();
    expect(hydratedSmall?.construct?.stats.aggroRadius).toBe(9);
    expect(hydratedSmall?.construct?.stats.telegraphSeconds).toBe(0.55);
    expect(hydratedSmall?.resistances?.physical).toBe(0.5);
    expect(hydratedSmall?.dropTable).toEqual([
      { contentId: "item-shell", weight: 3 },
    ]);
    expect(hydratedElite?.isAlpha).toBe(true);
    expect(hydratedElite?.name).toBe("Alpha Elder Briar Beetle");

    // Attacking the resistant enemy deals reduced damage (physical 0.5)
    const beforeHp = hydratedSmall?.health ?? 0;
    const hitRes = triggerBasicAttack(
      state,
      { x: 0.4, y: 0 },
      { x: 1, y: 0 },
      (p) => p,
    );
    const afterHit = hitRes.gameplay.enemies.find(
      (e) => e.contentDefId === "def-beetle-small",
    );
    const rawDamage = state.stats.attackDamage;
    const dealt = beforeHp - (afterHit?.health ?? 0);
    expect(dealt).toBeLessThan(rawDamage);
    expect(dealt).toBeGreaterThan(0);

    // Stepping while inside aggro/attack range triggers telegraph
    const steppedState = {
      ...hitRes.gameplay,
      enemies: hitRes.gameplay.enemies.map((e) =>
        e.contentDefId === "def-beetle-small"
          ? { ...e, attackCooldownSeconds: 0 }
          : e,
      ),
      hitStopSeconds: 0,
    };
    const stepRes = stepGameplayLoop(
      steppedState,
      { x: 0.5, y: 0 },
      false,
      0.1,
      (p) => p,
      () => 0.5,
    );
    const steppedSmall = stepRes.gameplay.enemies.find(
      (e) => e.contentDefId === "def-beetle-small",
    );
    expect(steppedSmall?.telegraphRemainingSeconds).toBeGreaterThan(0);

    // Killing the custom enemy awards configured XP and keeps runStatus playing
    const lowHpState = {
      ...state,
      enemies: state.enemies.map((e) =>
        e.contentDefId === "def-beetle-small" ? { ...e, health: 1 } : e,
      ),
    };
    const killRes = triggerBasicAttack(
      lowHpState,
      { x: 0.4, y: 0 },
      { x: 1, y: 0 },
      (p) => p,
    );
    expect(
      killRes.gameplay.enemies.some(
        (e) => e.contentDefId === "def-beetle-small",
      ),
    ).toBe(false);
    expect(killRes.gameplay.xp).toBeGreaterThanOrEqual(35);
    expect(killRes.gameplay.runStatus).toBe("playing");
  });

  it("transitions custom boss phases strictly ONCE per threshold", () => {
    const bossRendition = makeRendition(
      "rend-boss",
      "/assets/boss/ember-wyrm.png",
    );
    const bossDef = makeBossDef("def-wyrm", "Ember Wyrm", "encounter-reward", {
      maxHealth: 200,
    });
    const manifest = makeManifest(
      "rel-boss-phase",
      [bossDef],
      [makePlacement("pl-b1", bossDef, 1.5, 0)],
      [bossRendition],
    );
    const overlay = buildWanderersReleaseOverlay(manifest);
    const initial = createInitialGameplayState(
      DEFAULT_WANDERER_CONFIG,
      1,
      overlay,
    );
    const boss = initial.enemies.find((e) => e.contentDefId === "def-wyrm");
    expect(boss).toBeDefined();
    expect(boss?.footprintRadius).toBe(ENEMY_ARCHETYPES["meadow-boss"].radius);
    expect(boss?.bossPhases).toHaveLength(3);

    const wanderer = {
      ...createInitialWandererState(
        DEFAULT_WANDERER_CONFIG.bounds,
        DEFAULT_WANDERER_CONFIG,
      ),
      position: { x: 0, y: 0 },
    };

    // Drop HP to 65% (crosses Phase 2 threshold 0.70)
    const at65 = {
      ...initial,
      enemies: initial.enemies.map((e) =>
        e.id === boss?.id ? { ...e, health: 130 } : e,
      ),
    };
    const tick1 = stepGameplayLoop(
      at65,
      { x: 0, y: 0 },
      false,
      0.05,
      (p) => p,
      () => 0.5,
      wanderer,
    );
    const boss1 = tick1.gameplay.enemies.find((e) => e.id === boss?.id);
    expect(boss1?.triggeredPhaseIds).toEqual(["enc-def-wyrm-phase-1"]);
    expect(tick1.gameplay.toast?.title).toContain("Phase 2");

    // Step again at same HP — Phase 2 must NOT re-trigger
    const clearedToast = { ...tick1.gameplay, toast: null };
    const tick2 = stepGameplayLoop(
      clearedToast,
      { x: 0, y: 0 },
      false,
      0.05,
      (p) => p,
      () => 0.5,
      wanderer,
    );
    const boss2 = tick2.gameplay.enemies.find((e) => e.id === boss?.id);
    expect(boss2?.triggeredPhaseIds).toEqual(["enc-def-wyrm-phase-1"]);
    expect(tick2.gameplay.toast).toBeNull();

    // Heal back above 70% then drop below 30% (crosses Phase 3; Phase 2 stays unique)
    const at25 = {
      ...tick2.gameplay,
      enemies: tick2.gameplay.enemies.map((e) =>
        e.id === boss?.id ? { ...e, health: 50 } : e,
      ),
    };
    const tick3 = stepGameplayLoop(
      at25,
      { x: 0, y: 0 },
      false,
      0.05,
      (p) => p,
      () => 0.5,
      wanderer,
    );
    const boss3 = tick3.gameplay.enemies.find((e) => e.id === boss?.id);
    expect(boss3?.triggeredPhaseIds).toEqual([
      "enc-def-wyrm-phase-1",
      "enc-def-wyrm-phase-2",
    ]);
    expect(tick3.gameplay.toast?.title).toContain("Phase 3");

    // No duplicate phase IDs
    const uniqueIds = new Set(boss3?.triggeredPhaseIds);
    expect(uniqueIds.size).toBe(boss3?.triggeredPhaseIds?.length);
  });

  it("decouples encounter-reward custom boss defeat from Meadow Golem victory and awards once", () => {
    const bossRendition = makeRendition(
      "rend-boss",
      "/assets/boss/cinder-stag.png",
    );
    const bossDef = makeBossDef(
      "def-cinder-stag",
      "Cinder Stag",
      "encounter-reward",
      {
        maxHealth: 180,
        rewardId: "relic-cinder-antler",
        rewardXp: 110,
      },
    );
    const manifest = makeManifest(
      "rel-boss-reward",
      [bossDef],
      [makePlacement("pl-stag", bossDef, 1.4, 0)],
      [bossRendition],
    );
    const overlay = buildWanderersReleaseOverlay(manifest);
    const state = createInitialGameplayState(
      DEFAULT_WANDERER_CONFIG,
      1,
      overlay,
    );
    const boss = state.enemies.find(
      (e) => e.contentDefId === "def-cinder-stag",
    );
    expect(boss).toBeDefined();
    expect(boss ? isRegionVictoryBoss(boss) : true).toBe(false);

    // Visible boss name reflects actual boss name (not Meadow Golem)
    const visible = getVisibleBoss(state, { x: 0, y: 0 });
    expect(visible?.name).toContain("Cinder Stag");

    // Kill the encounter-reward boss
    const lethalState = {
      ...state,
      enemies: state.enemies.map((e) =>
        e.id === boss?.id ? { ...e, health: 1 } : e,
      ),
    };
    const killRes = triggerBasicAttack(
      lethalState,
      { x: 0.2, y: 0 },
      { x: 1, y: 0 },
      (p) => p,
    );

    expect(killRes.gameplay.runStatus).toBe("playing");
    expect(killRes.gameplay.runStats.bossDefeated).toBe(false);
    expect(killRes.gameplay.defeatedEncounterIds).toEqual([
      "enc-def-cinder-stag",
    ]);
    expect(killRes.gameplay.enemies.some((e) => e.id === boss?.id)).toBe(false);
    expect(killRes.gameplay.dyingEnemies.some((e) => e.id === boss?.id)).toBe(
      false,
    );
    expect(killRes.gameplay.dyingEnemies.some((e) => e.isBoss)).toBe(true);
    expect(killRes.gameplay.toast?.title).toBe("Cinder Stag Defeated!");
    expect(killRes.gameplay.toast?.body).toContain("relic-cinder-antler");
    expect(killRes.events).toContain("boss-defeated");

    // Verify reward XP awarded exactly once even if a duplicate encounter entity dies
    const xpAfterFirstKill = killRes.gameplay.xp;
    const levelAfterFirstKill = killRes.gameplay.level;
    const dupState = {
      ...killRes.gameplay,
      attackCooldownSeconds: 0,
      enemies: [
        ...(boss ? [{ ...boss, health: 1, id: "dup-boss" }] : []),
        ...killRes.gameplay.enemies,
      ],
    };
    const secondKill = triggerBasicAttack(
      dupState,
      { x: 0.2, y: 0 },
      { x: 1, y: 0 },
      (p) => p,
    );
    expect(secondKill.gameplay.defeatedEncounterIds).toEqual([
      "enc-def-cinder-stag",
    ]);
    expect(secondKill.gameplay.level).toBe(levelAfterFirstKill);
    expect(secondKill.gameplay.xp).toBe(xpAfterFirstKill);
  });

  it("triggers region victory with the custom boss name when victoryPolicy is region-victory", () => {
    const bossRendition = makeRendition(
      "rend-boss",
      "/assets/boss/crown-hydra.png",
    );
    const bossDef = makeBossDef(
      "def-crown-hydra",
      "Crown Hydra",
      "region-victory",
      { maxHealth: 200 },
    );
    const manifest = makeManifest(
      "rel-boss-victory",
      [bossDef],
      [makePlacement("pl-hydra", bossDef, 1.4, 0)],
      [bossRendition],
    );
    const overlay = buildWanderersReleaseOverlay(manifest);
    const state = createInitialGameplayState(
      DEFAULT_WANDERER_CONFIG,
      1,
      overlay,
    );
    const boss = state.enemies.find(
      (e) => e.contentDefId === "def-crown-hydra",
    );
    expect(boss).toBeDefined();
    expect(boss ? isRegionVictoryBoss(boss) : false).toBe(true);

    const lethalState = {
      ...state,
      enemies: state.enemies.map((e) =>
        e.id === boss?.id ? { ...e, health: 1 } : e,
      ),
    };
    const killRes = triggerBasicAttack(
      lethalState,
      { x: 0.2, y: 0 },
      { x: 1, y: 0 },
      (p) => p,
    );

    expect(killRes.gameplay.runStatus).toBe("victory");
    expect(killRes.gameplay.runStats.bossDefeated).toBe(true);
    expect(killRes.gameplay.defeatedEncounterIds).toEqual([
      "enc-def-crown-hydra",
    ]);
    expect(killRes.gameplay.toast?.title).toBe("Region Boss Defeated!");
    expect(killRes.gameplay.toast?.body).toContain("Crown Hydra");
    expect(killRes.gameplay.toast?.body).not.toContain("Meadow Golem");
  });

  it("resets encounter state cleanly on wipe/retry", () => {
    const bossRendition = makeRendition(
      "rend-boss",
      "/assets/boss/ember-wyrm.png",
    );
    const bossDef = makeBossDef(
      "def-retry-boss",
      "Ashen Warden",
      "encounter-reward",
    );
    const manifest = makeManifest(
      "rel-boss-retry",
      [bossDef],
      [makePlacement("pl-retry", bossDef, 1.4, 0)],
      [bossRendition],
    );
    const overlay = buildWanderersReleaseOverlay(manifest);

    // Run 1: trigger phase + defeat boss
    const run1 = createInitialGameplayState(
      DEFAULT_WANDERER_CONFIG,
      1,
      overlay,
    );
    const boss = run1.enemies.find((e) => e.contentDefId === "def-retry-boss");
    expect(boss).toBeDefined();
    const afterKill = triggerBasicAttack(
      {
        ...run1,
        enemies: run1.enemies.map((e) =>
          e.id === boss?.id
            ? { ...e, health: 1, triggeredPhaseIds: ["p1"] }
            : e,
        ),
      },
      { x: 0.2, y: 0 },
      { x: 1, y: 0 },
      (p) => p,
    );
    expect(afterKill.gameplay.defeatedEncounterIds).toEqual([
      "enc-def-retry-boss",
    ]);

    // Run 2 (wipe/retry): fresh state restores boss cleanly
    const run2 = createInitialGameplayState(
      DEFAULT_WANDERER_CONFIG,
      1,
      overlay,
    );
    const freshBoss = run2.enemies.find(
      (e) => e.contentDefId === "def-retry-boss",
    );
    expect(run2.runStatus).toBe("playing");
    expect(run2.runStats.bossDefeated).toBe(false);
    expect(run2.defeatedEncounterIds).toEqual([]);
    expect(freshBoss).toBeDefined();
    expect(freshBoss?.health).toBe(freshBoss?.maxHealth);
    expect(freshBoss?.triggeredPhaseIds).toEqual([]);
  });

  it("keeps built-in Meadow Golem triggering region victory with Meadow Golem toast", () => {
    const state = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    const golem = state.enemies.find((e) => e.kind === "meadow-boss");
    expect(golem).toBeDefined();
    expect(golem ? isRegionVictoryBoss(golem) : false).toBe(true);

    const killRes = triggerBasicAttack(
      {
        ...state,
        enemies: state.enemies.map((e) =>
          e.id === golem?.id
            ? { ...e, health: 1, position: { x: 1.2, y: 0 } }
            : e,
        ),
      },
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      (p) => p,
    );
    expect(killRes.gameplay.runStatus).toBe("victory");
    expect(killRes.gameplay.runStats.bossDefeated).toBe(true);
    expect(killRes.gameplay.toast?.body).toContain("Meadow Golem");
  });

  it("keeps encounter-reward boss DoT deaths from triggering region victory", () => {
    const bossRendition = makeRendition(
      "rend-boss",
      "/assets/boss/dot-boss.png",
    );
    const bossDef = makeBossDef(
      "def-dot-boss",
      "Spore Monarch",
      "encounter-reward",
      {
        maxHealth: 100,
      },
    );
    const manifest = makeManifest(
      "rel-boss-dot",
      [bossDef],
      [makePlacement("pl-dot", bossDef, 8, 0)],
      [bossRendition],
    );
    const overlay = buildWanderersReleaseOverlay(manifest);
    const state = createInitialGameplayState(
      DEFAULT_WANDERER_CONFIG,
      1,
      overlay,
    );
    const boss = state.enemies.find((e) => e.contentDefId === "def-dot-boss");
    expect(boss).toBeDefined();

    const burningState = {
      ...state,
      enemies: state.enemies.map((e) =>
        e.id === boss?.id
          ? {
              ...e,
              burnDamagePerSecond: 100,
              burnRemainingSeconds: 2,
              burnTickAccumulator: 0.48,
              health: 1,
            }
          : e,
      ),
    };
    const tick = stepGameplayLoop(
      burningState,
      { x: 0, y: 0 },
      false,
      0.1,
      (p) => p,
      () => 0.5,
    );
    expect(tick.gameplay.runStatus).toBe("playing");
    expect(tick.gameplay.runStats.bossDefeated).toBe(false);
    expect(tick.gameplay.defeatedEncounterIds).toEqual(["enc-def-dot-boss"]);
    expect(tick.gameplay.enemies.some((e) => e.id === boss?.id)).toBe(false);
  });

  it("sets activeBossName dynamically when a custom boss is visible", () => {
    const bossRendition = makeRendition(
      "rend-boss",
      "/assets/boss/iron-king.png",
    );
    const bossDef = makeBossDef(
      "def-iron-king",
      "Iron King",
      "encounter-reward",
    );
    const manifest = makeManifest(
      "rel-boss-name",
      [bossDef],
      [makePlacement("pl-king", bossDef, 3, 0)],
      [bossRendition],
    );
    const overlay = buildWanderersReleaseOverlay(manifest);
    const state = createInitialGameplayState(
      DEFAULT_WANDERER_CONFIG,
      1,
      overlay,
    );
    const tick = stepGameplayLoop(
      state,
      { x: 0, y: 0 },
      false,
      0.05,
      (p) => p,
      () => 0.5,
    );
    expect(tick.gameplay.activeBossName).toContain("Iron King");
  });
});
