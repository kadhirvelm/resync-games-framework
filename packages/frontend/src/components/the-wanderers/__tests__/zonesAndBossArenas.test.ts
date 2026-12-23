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
  generateSketchWorld,
  getBiomeElementAt,
  getDividerGateCenter,
  getRegionName,
  getZoneForPoint,
  isDividerGateUnlocked,
  isPointInSafeZone,
  resolveWorldPosition,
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
    expect(world.zoneCells?.length).toBe(6);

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

  test("enforces open archways between all rooms and 4 boss-sealed act/finale gates ending at the Exit Home Gate", () => {
    const world = generateSketchWorld();
    expect(world.hasLinearWalls).toBe(true);
    expect(world.rooms?.length).toBe(21);
    expect(WILDS_DIVIDER_GATES).toHaveLength(20);

    const openRoomArches = WILDS_DIVIDER_GATES.filter(
      (g) => !g.requiredEncounterId,
    );
    const bossSealedGates = WILDS_DIVIDER_GATES.filter((g) =>
      Boolean(g.requiredEncounterId),
    );
    expect(openRoomArches).toHaveLength(16);
    expect(bossSealedGates).toHaveLength(4);

    // Every intermediate room archway is freely walkable (no hard blocks between rooms)
    for (const arch of openRoomArches) {
      expect(isDividerGateUnlocked(arch, [])).toBe(true);
      const center = getDividerGateCenter(arch);
      const resolved = resolveWorldPosition(center, world, 0.42, []);
      expect(
        Math.hypot(resolved.x - center.x, resolved.y - center.y),
      ).toBeLessThan(0.05);
    }

    // Solid side wall next to a doorway still pushes the player back
    const sideWall = { x: WILDS_SANCTUM_MAX_X, y: 10 };
    const pushedSide = resolveWorldPosition(sideWall, world, 0.42, []);
    expect(Math.abs(pushedSide.x - WILDS_SANCTUM_MAX_X)).toBeGreaterThan(0.5);

    // The 3 Act Boss gates start SEALED and open strictly after their boss is defeated
    for (const gate of bossSealedGates) {
      const center = getDividerGateCenter(gate);
      expect(isDividerGateUnlocked(gate, [])).toBe(false);
      const blockedPos = resolveWorldPosition(center, world, 0.42, []);
      expect(Math.abs(blockedPos.x - center.x)).toBeGreaterThan(0.5);

      expect(
        isDividerGateUnlocked(gate, [gate.requiredEncounterId ?? ""]),
      ).toBe(true);
      const openPos = resolveWorldPosition(center, world, 0.42, [
        gate.requiredEncounterId ?? "",
      ]);
      expect(
        Math.hypot(openPos.x - center.x, openPos.y - center.y),
      ).toBeLessThan(0.05);
    }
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
      // Boss stands centered inside its arena room ahead of its sealed gate
      expect(Math.abs(expected.wallX - boss.homePoint.x)).toBeLessThanOrEqual(
        20,
      );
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
    for (const forage of state.foragePickups) {
      expect(insideCorridor(forage.point)).toBe(true);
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

  test("swept movement segment never bypasses sealed boss gates even when phasing", async () => {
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

    const unsealed = resolveWorldSegment(from, to, world, 0.42, [
      bossGate.requiredEncounterId ?? "",
    ]);
    expect(unsealed.x).toBeGreaterThan(center.x);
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
});
