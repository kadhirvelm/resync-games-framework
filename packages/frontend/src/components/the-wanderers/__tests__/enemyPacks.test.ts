import { describe, expect, test } from "bun:test";
import {
  createInitialGameplayState,
  sanitizeWildsSpawnPositions,
  stepGameplayLoop,
} from "../logic/gameplayLoop";
import {
  getDiscreteRoomAtPoint,
  RADIAL_FLOOR_PLANS,
} from "../logic/towerRoomLayouts";
import { DEFAULT_WANDERER_CONFIG } from "../logic/wandererSimulation";
import {
  generateSketchWorld,
  TOWER_STAIRCASE_PORTALS,
} from "../logic/worldMap";

const identityResolve = (pt: { x: number; y: number }) => pt;

describe("The Wanderers · Curated Enemy Packs & Spatial Distribution", () => {
  test("spawns 134 explicitly authored non-boss enemies across all 23 Tower encounter rooms with zero blind -pair clones", () => {
    const state = createInitialGameplayState(
      DEFAULT_WANDERER_CONFIG,
      1,
      null,
      13,
    );
    const nonBosses = state.enemies.filter((e) => !e.isBoss);
    expect(nonBosses).toHaveLength(134);

    const uniqueIds = new Set(nonBosses.map((e) => e.id));
    expect(uniqueIds.size).toBe(134);
    expect(nonBosses.some((e) => e.id.endsWith("-pair"))).toBe(false);

    const byBiome = { earth: 0, fire: 0, frost: 0 };
    for (const enemy of nonBosses) {
      const room = getDiscreteRoomAtPoint(enemy.position);
      expect(room).toBeDefined();
      if (!room) continue;
      expect(["combat", "treasure", "relic", "elite"]).toContain(room.role);
      byBiome[room.biome] += 1;
    }
    expect(byBiome).toEqual({ earth: 56, fire: 39, frost: 39 });

    // Every outer encounter room across all 3 radial floors has >= 4 enemies; entry/fountain/boss rooms have 0 non-bosses.
    for (const plan of RADIAL_FLOOR_PLANS) {
      for (const room of plan.rooms) {
        const count = nonBosses.filter(
          (e) => getDiscreteRoomAtPoint(e.position)?.id === room.id,
        ).length;
        if (
          room.role === "entry" ||
          room.role === "fountain" ||
          room.role === "boss"
        ) {
          expect(count).toBe(0);
        } else {
          expect(count).toBeGreaterThanOrEqual(4);
        }
      }
    }
  });

  test("distributes enemies with >= 3.5u separation, wall clearance, and safe staircase survey pockets", () => {
    const world = generateSketchWorld();
    const raw = createInitialGameplayState(
      DEFAULT_WANDERER_CONFIG,
      1,
      null,
      13,
    );
    const sanitized = sanitizeWildsSpawnPositions(raw, world);
    const nonBosses = raw.enemies.filter((e) => !e.isBoss);

    // Zero stacked enemies: minimum pairwise spacing >= 3.5 world units
    let minPairDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < nonBosses.length; i += 1) {
      const a = nonBosses[i];
      if (!a) continue;
      for (let j = i + 1; j < nonBosses.length; j += 1) {
        const b = nonBosses[j];
        if (!b) continue;
        const d = Math.hypot(
          a.position.x - b.position.x,
          a.position.y - b.position.y,
        );
        if (d < minPairDist) minPairDist = d;
      }
    }
    expect(minPairDist).toBeGreaterThanOrEqual(3.5);

    // Every authored spawn starts cleanly clear of walls and interior chicanes
    for (const enemy of nonBosses) {
      const after = sanitized.enemies.find((e) => e.id === enemy.id);
      expect(after).toBeDefined();
      if (!after) continue;
      const shift = Math.hypot(
        after.position.x - enemy.position.x,
        after.position.y - enemy.position.y,
      );
      expect(shift).toBeLessThan(0.05);
    }

    // Floor 1, 2, 3 staircase arrival points have a clean survey pocket (>= 7.5u)
    const combatFloorPortals = TOWER_STAIRCASE_PORTALS.filter(
      (p) => p.destinationFloorNumber >= 1 && p.destinationFloorNumber <= 3,
    );
    for (const portal of combatFloorPortals) {
      for (const enemy of nonBosses) {
        const dist = Math.hypot(
          enemy.position.x - portal.destinationPoint.x,
          enemy.position.y - portal.destinationPoint.y,
        );
        expect(dist).toBeGreaterThanOrEqual(7.5);
      }
    }
  });

  test("groups all 134 enemies into synergistic 2–4 enemy packs with mixed roles and staggered opening cooldowns", () => {
    const state = createInitialGameplayState(
      DEFAULT_WANDERER_CONFIG,
      1,
      null,
      13,
    );
    const nonBosses = state.enemies.filter((e) => !e.isBoss);
    const packs = new Map<string, typeof nonBosses>();

    for (const enemy of nonBosses) {
      expect(enemy.packId).toBeDefined();
      expect(enemy.packRole).toBeDefined();
      if (!enemy.packId) continue;
      const list = packs.get(enemy.packId) ?? [];
      list.push(enemy);
      packs.set(enemy.packId, list);
    }

    expect(packs.size).toBeGreaterThanOrEqual(40);
    for (const [, members] of packs) {
      expect(members.length).toBeGreaterThanOrEqual(2);
      expect(members.length).toBeLessThanOrEqual(4);
      const roles = new Set(members.map((m) => m.packRole));
      expect(roles.size).toBeGreaterThanOrEqual(2);
      const archetypes = new Set(
        members.map((m) => m.construct?.id ?? `builtin:${m.kind}`),
      );
      expect(archetypes.size).toBeGreaterThanOrEqual(2);
    }

    const frontline = nonBosses.find((e) => e.packRole === "frontline");
    const backline = nonBosses.find((e) => e.packRole === "backline");
    const support = nonBosses.find((e) => e.packRole === "support");
    expect(frontline).toBeDefined();
    expect(backline).toBeDefined();
    expect(support).toBeDefined();
    if (frontline && backline && support) {
      expect(frontline.attackCooldownSeconds).toBeLessThan(
        backline.attackCooldownSeconds,
      );
      expect(backline.attackCooldownSeconds).toBeLessThan(
        support.attackCooldownSeconds,
      );
    }
  });

  test("engaging one member of a pack alerts its packmates while leaving distant packs undisturbed", () => {
    const state = createInitialGameplayState(
      DEFAULT_WANDERER_CONFIG,
      1,
      null,
      13,
    );
    // Isolate two Frost Room 2A packs:
    // - Pack 2A-1 (south): frost-shell-1b (-66.5, -9.5), frost-wing-1 (-70.5, -15.5), frost-wing-2 (-58.5, -14.5)
    // - Pack 2A-2 (north): frost-shell-1 (-56.5, 7.5), frost-prism-0 (-53.5, 15.5), frost-wing-1b (-61.5, 16.5)
    const testEnemies = state.enemies.filter(
      (e) =>
        e.packId === "frost-2a-south-flank" ||
        e.packId === "frost-2a-north-gate",
    );
    expect(testEnemies).toHaveLength(6);

    // Place player west of frost-wing-1 (-70.5, -15.5): within frost-wing-1's aggro (11u),
    // but > 11u away from frost-wing-2 (-58.5, -14.5) and far from the northern pack.
    const playerPos = { x: -75.0, y: -15.5 };
    const stepped = stepGameplayLoop(
      { ...state, enemies: testEnemies },
      playerPos,
      false,
      0.1,
      identityResolve,
    ).gameplay;

    const wing1 = stepped.enemies.find((e) => e.id === "frost-wing-1");
    // Find the far-east packmate of frost-2a-south-flank (> 11u individual aggro from player)
    const farPackmate = stepped.enemies.find(
      (e) =>
        e.packId === "frost-2a-south-flank" &&
        e.id !== "frost-wing-1" &&
        Math.hypot(e.position.x - playerPos.x, e.position.y - playerPos.y) >
          (e.construct?.stats.aggroRadius ?? 11),
    );
    const northPrism = stepped.enemies.find((e) => e.id === "frost-prism-0");

    // Far packmate (> 11u individual aggro) wakes immediately via pack callout!
    expect(wing1?.behaviorState?.isAggroed).toBe(true);
    expect(farPackmate).toBeDefined();
    expect(farPackmate?.behaviorState?.isAggroed).toBe(true);
    // Distant northern pack stays calm
    expect(northPrism?.behaviorState?.isAggroed).toBe(false);
  });
});
