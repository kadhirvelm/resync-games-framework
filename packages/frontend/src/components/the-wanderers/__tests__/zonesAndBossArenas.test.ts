import { describe, expect, test } from "bun:test";
import { BOSS_STARTER_PRESETS, cloneBossConstruct } from "../logic/bossLab";
import {
  BOSS_REVEAL_DURATION_SECONDS,
  createInitialGameplayState,
  getVisibleBoss,
  isBossDormant,
  spawnBossConstruct,
  stepGameplayLoop,
  triggerBasicAttack,
} from "../logic/gameplayLoop";
import {
  ascendTowerStaircasePortal,
  createWildsGameplayState,
} from "../logic/homeTown";
import { createInitialWandererState } from "../logic/wandererSimulation";
import {
  generateSketchWorld,
  getBiomeElementAt,
  getDividerGateCenter,
  getRegionName,
  getTowerFloorForX,
  getZoneForPoint,
  isDividerGateUnlocked,
  isPointInSafeZone,
  isTowerStaircaseUnlocked,
  resolveWorldPosition,
  TOWER_STAIRCASE_PORTALS,
  WILDS_CORRIDOR_BOUNDS,
  WILDS_DIVIDER_GATES,
  WILDS_FINALE_MAX_X,
  WILDS_SANCTUM_MAX_X,
  WILDS_STAGE_1_MAX_X,
  WILDS_STAGE_2_MAX_X,
  WILDS_STAGE_3_MAX_X,
} from "../logic/worldMap";

const identityResolve = (p: { x: number; y: number }) => p;

/**
 * Shoelace polygon area helper used to verify the Voronoi zone partition covers
 * the full Wilds map with zero overlap and zero gaps.
 */
function polygonArea(polygon: Array<{ x: number; y: number }>): number {
  let sum = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    if (!a || !b) continue;
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) * 0.5;
}

describe("World Zone Delineation", () => {
  test("partitions the rectangular West -> East gauntlet into Sanctum, 3 stages, and Exit Home Alcove", () => {
    const world = generateSketchWorld();
    expect(world.corridorBounds).toEqual(WILDS_CORRIDOR_BOUNDS);
    expect(world.safeZoneMaxX).toBe(WILDS_SANCTUM_MAX_X);
    expect(world.zoneCells).toBeDefined();
    expect(world.zoneCells?.length).toBe(9);

    const expectedArea =
      (WILDS_CORRIDOR_BOUNDS.maxX - WILDS_CORRIDOR_BOUNDS.minX) *
      (WILDS_CORRIDOR_BOUNDS.maxY - WILDS_CORRIDOR_BOUNDS.minY);
    let totalArea = 0;
    for (const cell of world.zoneCells ?? []) {
      expect(cell.polygon.length).toBe(4);
      expect(cell.landmark.fillColor).toBeDefined();
      expect(cell.landmark.borderColor).toBeDefined();
      totalArea += polygonArea(cell.polygon);
    }
    expect(totalArea).toBeCloseTo(expectedArea, 1);

    expect(isPointInSafeZone({ x: -236, y: 0 }, world)).toBe(true);
    expect(getBiomeElementAt({ x: -236, y: 0 }, world)).toBeNull();
    expect(getRegionName({ x: -236, y: 0 }, world)).toBe("Origin Clearing");
    expect(getBiomeElementAt({ x: -150, y: 0 }, world)).toBe("earth");
    expect(getRegionName({ x: -150, y: 0 }, world)).toBe("Mossroot Hollow");
    expect(getBiomeElementAt({ x: -2, y: 0 }, world)).toBe("frost");
    expect(getRegionName({ x: -2, y: 0 }, world)).toBe("Frostspire Reach");
    expect(getBiomeElementAt({ x: 150, y: 0 }, world)).toBe("fire");
    expect(getRegionName({ x: 150, y: 0 }, world)).toBe("Ember Caldera");
    expect(getBiomeElementAt({ x: 252, y: 0 }, world)).toBeNull();
    expect(getRegionName({ x: 252, y: 0 }, world)).toBe("Astral Threshold");
    expect(getBiomeElementAt({ x: 277.5, y: 0 }, world)).toBeNull();
    expect(getRegionName({ x: 277.5, y: 0 }, world)).toBe("Haven Return Gate");
    expect(isPointInSafeZone({ x: 300, y: 0 }, world)).toBe(true);
    expect(getBiomeElementAt({ x: 300, y: 0 }, world)).toBeNull();
    expect(getRegionName({ x: 300, y: 0 }, world)).toBe("Moss-Frost Landing");
    expect(isPointInSafeZone({ x: 324, y: 0 }, world)).toBe(true);
    expect(getBiomeElementAt({ x: 324, y: 0 }, world)).toBeNull();
    expect(getRegionName({ x: 324, y: 0 }, world)).toBe("Frost-Ember Landing");
    expect(isPointInSafeZone({ x: 348, y: 0 }, world)).toBe(true);
    expect(getBiomeElementAt({ x: 348, y: 0 }, world)).toBeNull();
    expect(getRegionName({ x: 348, y: 0 }, world)).toBe("Threshold Landing");
    // Glacial Mirror Lake sits inside Frost
    expect(getBiomeElementAt(world.pond.center, world)).toBe("frost");

    // Rooms have varied heights and staggered non-collinear doorway exits
    const uniqueRoomHeights = new Set(
      (world.rooms ?? []).map((r) => `${r.minY}:${r.maxY}`),
    );
    expect(uniqueRoomHeights.size).toBeGreaterThanOrEqual(6);
    for (let i = 1; i < WILDS_DIVIDER_GATES.length; i += 1) {
      const prevGate = WILDS_DIVIDER_GATES[i - 1];
      const currGate = WILDS_DIVIDER_GATES[i];
      expect(currGate?.centerY).not.toBe(prevGate?.centerY);
    }
    expect((world.interiorWalls ?? []).length).toBeGreaterThanOrEqual(9);
  });

  test("enforces open intra-floor room archways, solid inter-floor Tower walls, and 8 Staircase Portals with Rest Landings", () => {
    const world = generateSketchWorld();
    expect(world.hasLinearWalls).toBe(true);
    expect(world.rooms?.length).toBe(24);
    expect(WILDS_DIVIDER_GATES).toHaveLength(23);

    const openRoomArches = WILDS_DIVIDER_GATES.filter(
      (g) => !g.isFloorBoundary,
    );
    const solidFloorWalls = WILDS_DIVIDER_GATES.filter((g) =>
      Boolean(g.isFloorBoundary),
    );
    expect(openRoomArches).toHaveLength(15);
    expect(solidFloorWalls).toHaveLength(8);

    // Non-radial open room arches are freely walkable (Floors 1–3 now use fluid radial doorways)
    for (const arch of openRoomArches) {
      expect(isDividerGateUnlocked(arch, [])).toBe(true);
      if (
        arch.wallX > WILDS_SANCTUM_MAX_X &&
        arch.wallX <= WILDS_STAGE_3_MAX_X
      ) {
        continue;
      }
      const center = getDividerGateCenter(arch);
      const resolved = resolveWorldPosition(center, world, 0.42, []);
      expect(
        Math.hypot(resolved.x - center.x, resolved.y - center.y),
      ).toBeLessThan(0.05);
    }

    // All 8 inter-floor boundaries are solid Tower walls (never walked across directly)
    for (const floorWall of solidFloorWalls) {
      const center = getDividerGateCenter(floorWall);
      const blockedBefore = resolveWorldPosition(center, world, 0.42, []);
      expect(Math.abs(blockedBefore.x - center.x)).toBeGreaterThan(0.5);
      const blockedAfter = resolveWorldPosition(center, world, 0.42, [
        floorWall.requiredEncounterId ?? "",
      ]);
      expect(Math.abs(blockedAfter.x - center.x)).toBeGreaterThan(0.5);
    }

    // Ascending between floors passes through intermediate breathing-room Rest Landings
    expect(TOWER_STAIRCASE_PORTALS).toHaveLength(8);
    const wildsGame = createWildsGameplayState();
    const wanderer = createInitialWandererState();

    // Sanctum -> Floor 1 portal is immediately open
    const sanctumPortal = TOWER_STAIRCASE_PORTALS[0];
    expect(sanctumPortal?.id).toBe("npc-stairs-floor-1");
    expect(isTowerStaircaseUnlocked(sanctumPortal!, [])).toBe(true);
    const step1 = ascendTowerStaircasePortal(
      wildsGame,
      wanderer,
      "npc-stairs-floor-1",
    );
    expect(step1.ok).toBe(true);
    expect(getTowerFloorForX(step1.wanderer.position.x).floorNumber).toBe(1);

    // Floor 1 -> Rest Landing I is sealed until Mossroot Golem is defeated
    const lockedStep2 = ascendTowerStaircasePortal(
      step1.gameplay,
      step1.wanderer,
      "npc-stairs-floor-2",
    );
    expect(lockedStep2.ok).toBe(false);

    const toLanding1 = ascendTowerStaircasePortal(
      {
        ...step1.gameplay,
        defeatedEncounterIds: ["boss-meadow-golem"],
      },
      step1.wanderer,
      "npc-stairs-floor-2",
    );
    expect(toLanding1.ok).toBe(true);
    expect(
      getTowerFloorForX(toLanding1.wanderer.position.x).isRestLanding,
    ).toBe(true);
    expect(getRegionName(toLanding1.wanderer.position, world)).toBe(
      "Moss-Frost Landing",
    );

    // Rest Landing I has zero enemies and a full-restore healing fountain
    const restFountain1 = toLanding1.gameplay.foragePickups.find(
      (spot) => spot.id === "fountain-rest-1-2",
    );
    expect(restFountain1).toBeDefined();
    expect(restFountain1?.kind).toBe("fountain");
    const healedInLanding = stepGameplayLoop(
      toLanding1.gameplay,
      restFountain1?.point ?? { x: 300, y: 0 },
      false,
      0.08,
    );
    expect(healedInLanding.playerHealAmount).toBeGreaterThanOrEqual(9999);
    expect(healedInLanding.playerManaRefund ?? 0).toBeGreaterThanOrEqual(9999);
    expect(healedInLanding.gameplay.toast?.title).toBe(
      "Restored at Healing Fountain",
    );
    expect(
      toLanding1.gameplay.enemies.filter((e) => e.position.x > 288),
    ).toHaveLength(0);

    // Rest Landing I -> Floor 2 (Frostspire Reach)
    const unlockedStep2 = ascendTowerStaircasePortal(
      toLanding1.gameplay,
      toLanding1.wanderer,
      "npc-stairs-landing-1-2",
    );
    expect(unlockedStep2.ok).toBe(true);
    expect(
      getTowerFloorForX(unlockedStep2.wanderer.position.x).floorNumber,
    ).toBe(2);
    expect(getRegionName(unlockedStep2.wanderer.position, world)).toBe(
      "Frostspire Reach",
    );
  });

  test("getRegionName matches each stage boss and keeps all gameplay spawns inside the corridor", () => {
    const world = generateSketchWorld();
    const expectedBossZones: Record<string, { wallX: number; zone: string }> = {
      "boss-meadow-golem": {
        wallX: WILDS_STAGE_1_MAX_X,
        zone: "Mossroot Hollow",
      },
      "zone-boss-ember-wyrm": {
        wallX: WILDS_STAGE_3_MAX_X,
        zone: "Ember Caldera",
      },
      "zone-boss-final-archon": {
        wallX: WILDS_FINALE_MAX_X,
        zone: "Astral Threshold",
      },
      "zone-boss-frost-colossus": {
        wallX: WILDS_STAGE_2_MAX_X,
        zone: "Frostspire Reach",
      },
    };

    const state = createInitialGameplayState();
    for (const [bossId, expected] of Object.entries(expectedBossZones)) {
      const boss = state.enemies.find((e) => e.id === bossId);
      expect(boss).toBeDefined();
      if (!boss) continue;
      expect(getZoneForPoint(boss.homePoint, world)?.name).toBe(expected.zone);
      expect(getRegionName(boss.homePoint, world)).toBe(expected.zone);
      // Boss stands centered inside its arena room (radial hub center on Floors 1–3, ahead of gate on Floor 4)
      expect(boss.homePoint.x).toBeLessThan(expected.wallX);
    }

    const insideCorridor = (p: { x: number; y: number }) =>
      p.x > WILDS_SANCTUM_MAX_X &&
      p.x < WILDS_FINALE_MAX_X &&
      Math.abs(p.y) < WILDS_CORRIDOR_BOUNDS.maxY;

    for (const enemy of state.enemies) {
      expect(insideCorridor(enemy.homePoint)).toBe(true);
    }
    for (const item of state.itemPickups) {
      expect(insideCorridor(item.point)).toBe(true);
    }
    for (const wpn of state.weaponPickups ?? []) {
      expect(insideCorridor(wpn.point)).toBe(true);
    }
    for (const gem of state.gemPickups ?? []) {
      expect(insideCorridor(gem.point)).toBe(true);
    }
    const insideRestLanding = (p: { x: number; y: number }) =>
      p.x > 288 && p.x < 360 && Math.abs(p.y) < 7.5;

    for (const forage of state.foragePickups) {
      const isRestFountain = forage.id.startsWith("fountain-rest-");
      expect(
        isRestFountain
          ? insideRestLanding(forage.point)
          : insideCorridor(forage.point),
      ).toBe(true);
    }
  });
});

describe("Boss Arena Zone Activation", () => {
  test("all 4 biome & finale bosses spawn dormant inside arena zones and stay hidden from HUD and attacks", () => {
    const state = createInitialGameplayState();
    const bosses = state.enemies.filter((e) => e.isBoss);
    expect(bosses.length).toBe(4);

    // Final boss (Astral Archon) is strictly harder than Act 3 boss (Cinder Wyrm)
    const wyrm = bosses.find((b) => b.id === "zone-boss-ember-wyrm");
    const archon = bosses.find((b) => b.id === "zone-boss-final-archon");
    expect(archon?.maxHealth).toBeGreaterThan(wyrm?.maxHealth ?? 0);
    expect(archon?.bossConstruct?.phases).toHaveLength(3);
    expect(archon?.bossConstruct?.phases[2]?.transition).toBe("rebirth-bar");

    for (const boss of bosses) {
      expect(boss.bossZoneRadius).toBeGreaterThan(0);
      expect(isBossDormant(boss)).toBe(true);
      expect(getVisibleBoss(state, boss.homePoint)).toBeNull();
    }

    const meadowBoss = bosses.find((b) => b.id === "boss-meadow-golem");
    expect(meadowBoss).toBeDefined();
    if (!meadowBoss) return;

    const outsidePoint = {
      x: meadowBoss.homePoint.x - (meadowBoss.bossZoneRadius ?? 5.5) - 2.0,
      y: meadowBoss.homePoint.y,
    };

    // Standing outside the arena circle keeps the boss dormant and unmoved
    const stepped = stepGameplayLoop(
      state,
      outsidePoint,
      false,
      0.5,
      identityResolve,
    );
    const afterOutside = stepped.gameplay.enemies.find(
      (e) => e.id === meadowBoss.id,
    );
    expect(afterOutside).toBeDefined();
    expect(afterOutside ? isBossDormant(afterOutside) : false).toBe(true);
    expect(afterOutside?.position).toEqual(meadowBoss.homePoint);
    expect(stepped.events).not.toContain("boss-awakened");

    // Trying to strike a dormant boss deals zero damage
    const swing = triggerBasicAttack(
      stepped.gameplay,
      { x: meadowBoss.homePoint.x - 0.8, y: meadowBoss.homePoint.y },
      { x: 1, y: 0 },
      identityResolve,
    );
    const afterSwing = swing.gameplay.enemies.find(
      (e) => e.id === meadowBoss.id,
    );
    expect(afterSwing?.health).toBe(meadowBoss.maxHealth);
    expect(afterSwing ? isBossDormant(afterSwing) : false).toBe(true);
  });

  test("entering a boss arena circle awakens the boss, emits boss-awakened, and shows its HP bar", () => {
    const state = createInitialGameplayState();
    const meadowBoss = state.enemies.find((b) => b.id === "boss-meadow-golem");
    expect(meadowBoss).toBeDefined();
    if (!meadowBoss) return;

    const insideEdge = {
      x: meadowBoss.homePoint.x - ((meadowBoss.bossZoneRadius ?? 5.5) - 0.25),
      y: meadowBoss.homePoint.y,
    };

    const awakenStep = stepGameplayLoop(
      state,
      insideEdge,
      false,
      0.05,
      identityResolve,
    );
    const awakened = awakenStep.gameplay.enemies.find(
      (e) => e.id === meadowBoss.id,
    );
    expect(awakenStep.events).toContain("boss-awakened");
    expect(awakened?.bossActivated).toBe(true);
    expect(awakened?.bossRevealSeconds).toBeCloseTo(
      BOSS_REVEAL_DURATION_SECONDS,
      3,
    );
    expect(awakened ? isBossDormant(awakened) : true).toBe(false);
    expect(getVisibleBoss(awakenStep.gameplay, insideEdge)?.id).toBe(
      meadowBoss.id,
    );
    expect(awakenStep.gameplay.toast?.title ?? "").not.toContain("Awakened");

    // After the intro roar cutscene finishes, attacks damage the awakened boss normally
    let postRevealState = awakenStep.gameplay;
    const stepsPastReveal = Math.ceil(BOSS_REVEAL_DURATION_SECONDS / 0.1) + 2;
    for (let i = 0; i < stepsPastReveal; i += 1) {
      postRevealState = stepGameplayLoop(
        postRevealState,
        { x: meadowBoss.homePoint.x - 1, y: meadowBoss.homePoint.y },
        false,
        0.1,
        identityResolve,
      ).gameplay;
    }
    const hit = triggerBasicAttack(
      postRevealState,
      { x: meadowBoss.homePoint.x - 1, y: meadowBoss.homePoint.y },
      { x: 1, y: 0 },
      identityResolve,
    );
    const hurtBoss = hit.gameplay.enemies.find((e) => e.id === meadowBoss.id);
    expect(hurtBoss?.health).toBeLessThan(meadowBoss.maxHealth);
  });

  test("wild biome enemies do not aggro or chase a player standing inside the Sanctum Safe Zone", () => {
    const state = createInitialGameplayState();
    const slime = state.enemies.find((e) => e.id === "slime-1");
    expect(slime).toBeDefined();
    if (!slime) return;

    // Place slime just east of the Sanctum wall while player rests inside
    const edgeSlime = {
      ...slime,
      position: { x: WILDS_SANCTUM_MAX_X + 0.8, y: 0 },
    };
    const testState = {
      ...state,
      enemies: state.enemies.map((e) => (e.id === slime.id ? edgeSlime : e)),
    };
    const stepped = stepGameplayLoop(
      testState,
      { x: WILDS_SANCTUM_MAX_X - 2.0, y: 0 },
      false,
      0.5,
      identityResolve,
    );
    const afterSlime = stepped.gameplay.enemies.find((e) => e.id === slime.id);
    expect(afterSlime).toBeDefined();
    expect(stepped.playerDamageTaken).toBe(0);
    // Moves back east toward its home point rather than west into the Sanctum
    expect(afterSlime ? afterSlime.position.x : -999).toBeGreaterThanOrEqual(
      edgeSlime.position.x,
    );
  });

  test("Boss Lab manually summoned bosses start immediately active", () => {
    const preset = BOSS_STARTER_PRESETS[0];
    expect(preset).toBeDefined();
    if (!preset) return;

    const base = { ...createInitialGameplayState(), enemies: [] };
    const spawnedState = spawnBossConstruct(base, cloneBossConstruct(preset), {
      x: 4,
      y: 0,
    });
    const boss = spawnedState.enemies[0];
    expect(boss).toBeDefined();
    expect(boss ? isBossDormant(boss) : true).toBe(false);
    expect(getVisibleBoss(spawnedState, { x: 0, y: 0 })?.id).toBe(boss?.id);
  });

  test("swept movement segment never bypasses solid inter-floor Tower walls even when phasing", async () => {
    const { resolveWorldSegment } = await import("../logic/worldMap");
    const world = generateSketchWorld();
    const bossGate = WILDS_DIVIDER_GATES.find((g) => g.requiredEncounterId);
    expect(bossGate).toBeDefined();
    if (!bossGate) return;
    const center = getDividerGateCenter(bossGate);
    const from = { x: center.x - 1.5, y: center.y };
    const to = { x: center.x + 3.0, y: center.y };

    const normalStopped = resolveWorldSegment(from, to, world, 0.42, []);
    expect(normalStopped.x).toBeLessThan(center.x);

    const phaseStopped = resolveWorldSegment(from, to, world, 0.42, [], {
      ignoreInteriorWalls: true,
    });
    expect(phaseStopped.x).toBeLessThan(center.x);

    // Even after defeating the floor boss, the stone floor boundary stays solid (players ascend via the Staircase Portal)
    const afterBossStopped = resolveWorldSegment(
      from,
      to,
      world,
      0.42,
      [bossGate.requiredEncounterId ?? ""],
      { ignoreInteriorWalls: true },
    );
    expect(afterBossStopped.x).toBeLessThan(center.x);
  });

  test("sanitizeWildsSpawnPositions guarantees no Wilds enemies or pickups start inside walls", async () => {
    const { sanitizeWildsSpawnPositions } = await import(
      "../logic/gameplayLoop"
    );
    const world = generateSketchWorld();
    const state = sanitizeWildsSpawnPositions(
      createInitialGameplayState(),
      world,
    );
    const checkPoints = [
      ...state.enemies.map((e) => ({
        point: e.position,
        radius: e.footprintRadius ?? 0.42,
      })),
      ...state.itemPickups.map((p) => ({ point: p.point, radius: 0.35 })),
      ...(state.gemPickups ?? []).map((p) => ({
        point: p.point,
        radius: 0.35,
      })),
      ...(state.weaponPickups ?? []).map((p) => ({
        point: p.point,
        radius: 0.35,
      })),
      ...(state.lootPickups ?? []).map((p) => ({
        point: p.point,
        radius: 0.35,
      })),
    ];
    for (const entry of checkPoints) {
      const resolved = resolveWorldPosition(entry.point, world, entry.radius);
      expect(
        Math.hypot(resolved.x - entry.point.x, resolved.y - entry.point.y),
      ).toBeLessThan(0.05);
    }
  });

  test("applies 90% dodge cooldown reduction in town or when current map/floor has no living enemies", async () => {
    const {
      SAFE_ZONE_DODGE_COOLDOWN_MULT,
      getEffectiveDodgeConfig,
      isSafeZoneForFastDodge,
    } = await import("../logic/livePower");
    const { generateHomeTownWorld } = await import("../logic/homeTown");
    const { DEFAULT_WANDERER_CONFIG } = await import(
      "../logic/wandererSimulation"
    );

    const homeWorld = generateHomeTownWorld();
    const emptyState = { enemies: [] };
    expect(isSafeZoneForFastDodge(emptyState, homeWorld, { x: 0, y: 0 })).toBe(
      true,
    );
    expect(
      getEffectiveDodgeConfig(
        emptyState,
        homeWorld,
        { x: 0, y: 0 },
        DEFAULT_WANDERER_CONFIG,
      ).dodgeCooldownSeconds,
    ).toBeCloseTo(
      DEFAULT_WANDERER_CONFIG.dodgeCooldownSeconds *
        SAFE_ZONE_DODGE_COOLDOWN_MULT,
      5,
    );

    const towerWorld = generateSketchWorld();
    const state = createInitialGameplayState();
    const floor1Pos = { x: -150, y: 0 };
    expect(isSafeZoneForFastDodge(state, towerWorld, floor1Pos)).toBe(false);
    expect(
      getEffectiveDodgeConfig(
        state,
        towerWorld,
        floor1Pos,
        DEFAULT_WANDERER_CONFIG,
      ).dodgeCooldownSeconds,
    ).toBe(DEFAULT_WANDERER_CONFIG.dodgeCooldownSeconds);

    // Clearing all enemies on Floor 1 grants 90% CDR there while Floor 2 still has living enemies
    const floor1Cleared = {
      enemies: state.enemies.map((e) =>
        e.position.x <= -224 || (e.position.x > -224 && e.position.x <= -48)
          ? { ...e, health: 0 }
          : e,
      ),
    };
    expect(isSafeZoneForFastDodge(floor1Cleared, towerWorld, floor1Pos)).toBe(
      true,
    );
    expect(
      isSafeZoneForFastDodge(floor1Cleared, towerWorld, { x: 10, y: 0 }),
    ).toBe(false);
  });

  test("blink teleports through interior walls while stopping at outer Tower floor boundaries", async () => {
    const { resolveWallPhaseTeleport } = await import(
      "../logic/powerLab/movement/raycast"
    );
    const { liveCollision } = await import("../logic/livePower");
    const world = generateSketchWorld();
    const collision = liveCollision(world, []);

    // Interior partition wall (`chicane-earth-1`): blink cleanly across it
    const wall = world.interiorWalls?.[0];
    expect(wall).toBeDefined();
    if (wall) {
      const minX = Math.min(wall.from.x, wall.to.x);
      const maxX = Math.max(wall.from.x, wall.to.x);
      const minY = Math.min(wall.from.y, wall.to.y);
      const maxY = Math.max(wall.from.y, wall.to.y);
      const midX = (minX + maxX) / 2;
      const midY = (minY + maxY) / 2;
      const isHorizontal = maxX - minX > maxY - minY;
      const from = isHorizontal
        ? { x: midX, y: minY - 2 }
        : { x: minX - 2, y: midY };
      const to = isHorizontal
        ? { x: midX, y: maxY + 2 }
        : { x: maxX + 2, y: midY };
      const res = resolveWallPhaseTeleport(from, to, { collision });
      expect(collision.isWalkable(res.position)).toBe(true);
      if (isHorizontal) {
        expect(res.position.y).toBeGreaterThan(maxY);
      } else {
        expect(res.position.x).toBeGreaterThan(maxX);
      }
      expect(res.phaseBypassed).toBe(true);
    }

    // Solid inter-floor boundary: blink MUST stop before crossing
    const bossGate = WILDS_DIVIDER_GATES.find((g) => g.isFloorBoundary);
    expect(bossGate).toBeDefined();
    if (bossGate) {
      const center = getDividerGateCenter(bossGate);
      const from = { x: center.x - 1.5, y: center.y };
      const to = { x: center.x + 3.0, y: center.y };
      const res = resolveWallPhaseTeleport(from, to, { collision });
      expect(res.position.x).toBeLessThan(center.x);
      expect(res.blocked).toBe(true);
    }
  });
});
