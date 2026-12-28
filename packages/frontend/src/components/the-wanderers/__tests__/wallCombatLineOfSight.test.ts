import { describe, expect, test } from "bun:test";
import {
  createInitialGameplayState,
  requestBasicAttack,
  stepGameplayLoop,
} from "../logic/gameplayLoop";
import type { WallSegment } from "../logic/powerLab/projectiles/sweptCollision";
import {
  BASE_RANGED_ATTACK_SPEC,
  spawnRangedProjectiles,
  stepPlayerProjectiles,
} from "../logic/rangedProjectiles";
import {
  createInitialWandererState,
  DEFAULT_WANDERER_CONFIG,
} from "../logic/wandererSimulation";

const SOLID_WALL: WallSegment = {
  a: { x: 0, y: -10 },
  b: { x: 0, y: 10 },
  id: "test-room-wall",
};

describe("Wall & room line-of-sight combat blocking", () => {
  test("player projectiles shatter on solid walls and cannot hit enemies behind them", () => {
    const nextIdRef = { value: 1 };
    const spawned = spawnRangedProjectiles(
      { ...BASE_RANGED_ATTACK_SPEC, maxRange: 12, speed: 12 },
      { x: -1.5, y: 0 },
      { x: 1, y: 0 },
      0,
      nextIdRef,
    );
    const step = stepPlayerProjectiles(
      spawned.projectiles,
      spawned.pending,
      [
        {
          id: "behind-wall",
          position: { x: 1.5, y: 0 },
          radius: 0.6,
        },
      ],
      { x: -1.5, y: 0 },
      0.2,
      nextIdRef,
      { walls: [SOLID_WALL] },
    );

    expect(step.hits).toHaveLength(0);
    expect(step.nextProjectiles).toHaveLength(0);
  });

  test("enemy projectiles shatter on solid walls and cannot hit players behind them", () => {
    const base = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    const actor = {
      ...createInitialWandererState(
        { maxX: 20, maxY: 20, minX: -20, minY: -20 },
        DEFAULT_WANDERER_CONFIG,
      ),
      position: { x: -1.2, y: 0 },
    };
    const game = {
      ...base,
      enemies: [],
      projectiles: [
        {
          color: "#ef4444",
          damage: 20,
          id: "enemy-shot-1",
          position: { x: 1.2, y: 0 },
          radius: 0.3,
          remainingSeconds: 2,
          velocity: { x: -14, y: 0 },
        },
      ],
    };

    const res = stepGameplayLoop(
      game,
      actor.position,
      false,
      0.2,
      (p) => p,
      () => 0.5,
      actor,
      {
        bounds: { maxX: 20, maxY: 20, minX: -20, minY: -20 },
        getSurface: () => "stone",
        isWalkable: () => true,
        resolveCollision: (p) => p,
        walls: [SOLID_WALL],
      },
    );

    expect(res.playerDamageTaken).toBe(0);
    expect(res.gameplay.projectiles).toHaveLength(0);
  });

  test("basic melee attacks cannot hit enemies through a solid wall", () => {
    const base = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    const target = base.enemies[0];
    expect(target).toBeDefined();
    if (!target) return;

    const game = {
      ...base,
      attackCooldownSeconds: 0,
      enemies: [
        {
          ...target,
          health: 100,
          maxHealth: 100,
          position: { x: 0.8, y: 0 },
        },
      ],
    };

    const blocked = requestBasicAttack(
      game,
      { x: -0.8, y: 0 },
      { x: 1, y: 0 },
      (p) => p,
      undefined,
      0,
      () => 0.5,
      [SOLID_WALL],
    );
    expect(blocked.gameplay.enemies[0]?.health).toBe(100);

    const open = requestBasicAttack(
      game,
      { x: -0.8, y: 0 },
      { x: 1, y: 0 },
      (p) => p,
      undefined,
      0,
      () => 0.5,
      [],
    );
    expect(open.gameplay.enemies[0]?.health).toBeLessThan(100);
  });

  test("enemies behind a solid wall cannot hit players through it", () => {
    const base = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    const slime = base.enemies.find((e) => !e.isBoss && !e.construct);
    expect(slime).toBeDefined();
    if (!slime) return;

    const actor = {
      ...createInitialWandererState(
        { maxX: 20, maxY: 20, minX: -20, minY: -20 },
        DEFAULT_WANDERER_CONFIG,
      ),
      position: { x: -0.9, y: 0 },
    };
    const game = {
      ...base,
      enemies: [
        {
          ...slime,
          homePoint: { x: 1.0, y: 0 },
          position: { x: 0.9, y: 0 },
          telegraphRemainingSeconds: 0.05,
          telegraphTarget: { x: -0.9, y: 0 },
        },
      ],
    };

    const res = stepGameplayLoop(
      game,
      actor.position,
      false,
      0.1,
      (p) => p,
      () => 0.5,
      actor,
      {
        bounds: { maxX: 20, maxY: 20, minX: -20, minY: -20 },
        getSurface: () => "stone",
        isWalkable: () => true,
        resolveCollision: (p) => p,
        walls: [SOLID_WALL],
      },
    );

    expect(res.playerDamageTaken).toBe(0);
  });
});
