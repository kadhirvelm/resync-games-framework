import { describe, expect, test } from "bun:test";
import {
  addRangedModifiers,
  createInitialGameplayState,
  stepGameplayLoop,
  triggerRangedAttack,
} from "../logic/gameplayLoop";
import {
  advanceRangedCharge,
  applyChargeToSpec,
  BASE_RANGED_ATTACK_SPEC,
  beginRangedCharge,
  composeRangedSpec,
  computeMultiShotOffsets,
  getChargeRatio,
  RANGED_MODIFIER_PRESETS,
  spawnRangedProjectiles,
  stepPlayerProjectiles,
} from "../logic/rangedProjectiles";

describe("rangedProjectiles", () => {
  test("1. scales distance and flight speed via range & speed modifiers", () => {
    const composed = composeRangedSpec(BASE_RANGED_ATTACK_SPEC, [
      { kind: "range", multiplier: 1.6 },
      { kind: "speed", multiplier: 1.5 },
    ]);
    expect(composed.maxRange).toBeCloseTo(
      BASE_RANGED_ATTACK_SPEC.maxRange * 1.6,
      5,
    );
    expect(composed.speed).toBeCloseTo(BASE_RANGED_ATTACK_SPEC.speed * 1.5, 5);
  });

  test("2. hold-to-charge scales damage, speed, range, radius, and bonus pierce at full charge", () => {
    const charge0 = beginRangedCharge(BASE_RANGED_ATTACK_SPEC, { x: 1, y: 0 });
    expect(getChargeRatio(charge0)).toBe(0);

    // Quick tap below minChargeSeconds stays at 0
    const tap = advanceRangedCharge(charge0, 0.08, { x: 1, y: 0 });
    expect(getChargeRatio(tap)).toBe(0);

    // Full hold reaches ratio 1.0
    const full = advanceRangedCharge(charge0, 1.0, { x: 1, y: 0 });
    expect(getChargeRatio(full)).toBe(1);

    const chargedSpec = applyChargeToSpec(
      BASE_RANGED_ATTACK_SPEC,
      getChargeRatio(full),
    );
    expect(chargedSpec.damage).toBeGreaterThan(BASE_RANGED_ATTACK_SPEC.damage);
    expect(chargedSpec.speed).toBeGreaterThan(BASE_RANGED_ATTACK_SPEC.speed);
    expect(chargedSpec.maxRange).toBeGreaterThan(
      BASE_RANGED_ATTACK_SPEC.maxRange,
    );
    expect(chargedSpec.radius).toBeGreaterThan(BASE_RANGED_ATTACK_SPEC.radius);
    expect(chargedSpec.pierceCount).toBe(
      BASE_RANGED_ATTACK_SPEC.pierceCount +
        (BASE_RANGED_ATTACK_SPEC.charge?.bonusPierceAtFull ?? 0),
    );
  });

  test("3. piercing projectiles pass through multiple targets before dissipating", () => {
    const spec = composeRangedSpec(BASE_RANGED_ATTACK_SPEC, [
      { bonusTargets: 2, kind: "pierce" },
    ]);
    const idRef = { value: 1 };
    const spawned = spawnRangedProjectiles(
      spec,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      0,
      idRef,
    );
    const targets = [
      { id: "e1", position: { x: 1, y: 0 }, radius: 0.5 },
      { id: "e2", position: { x: 2.2, y: 0 }, radius: 0.5 },
      { id: "e3", position: { x: 3.4, y: 0 }, radius: 0.5 },
    ];

    let projectiles = spawned.projectiles;
    let pending = spawned.pending;
    const hitIds: string[] = [];

    for (let i = 0; i < 12; i += 1) {
      const step = stepPlayerProjectiles(
        projectiles,
        pending,
        targets,
        { x: 0, y: 0 },
        0.05,
        idRef,
      );
      projectiles = step.nextProjectiles;
      pending = step.nextPending;
      for (const hit of step.hits) hitIds.push(hit.enemyId);
    }

    expect(hitIds).toEqual(["e1", "e2", "e3"]);
    expect(projectiles).toHaveLength(0);
  });

  test("4. boomerang projectiles travel out, reverse back to the player, and can hit again on return", () => {
    const spec = composeRangedSpec(
      { ...BASE_RANGED_ATTACK_SPEC, maxRange: 3, speed: 10 },
      [
        {
          kind: "boomerang",
          resetHitsOnReturn: true,
          returnCatchRadius: 0.6,
          returnSpeedMultiplier: 1.2,
        },
        { bonusTargets: 2, kind: "pierce" },
      ],
    );
    const idRef = { value: 1 };
    const spawned = spawnRangedProjectiles(
      spec,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      0,
      idRef,
    );
    const targets = [{ id: "e1", position: { x: 1.8, y: 0 }, radius: 0.45 }];

    let projectiles = spawned.projectiles;
    let pending = spawned.pending;
    let hitCount = 0;
    let sawReturning = false;

    for (let i = 0; i < 20; i += 1) {
      const step = stepPlayerProjectiles(
        projectiles,
        pending,
        targets,
        { x: 0, y: 0 },
        0.05,
        idRef,
      );
      projectiles = step.nextProjectiles;
      pending = step.nextPending;
      hitCount += step.hits.length;
      if (projectiles.some((p) => p.phase === "returning")) {
        sawReturning = true;
      }
    }

    expect(sawReturning).toBe(true);
    expect(hitCount).toBe(2);
    expect(projectiles).toHaveLength(0);
  });

  test("5. homing projectiles steer smoothly toward an off-axis enemy", () => {
    const spec = composeRangedSpec(BASE_RANGED_ATTACK_SPEC, [
      { acquireRadius: 8, kind: "homing", turnRateRadPerSec: 6 },
    ]);
    const idRef = { value: 1 };
    const spawned = spawnRangedProjectiles(
      spec,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      0,
      idRef,
    );
    const targets = [{ id: "target", position: { x: 3, y: 2.2 }, radius: 0.5 }];

    let projectiles = spawned.projectiles;
    let pending = spawned.pending;
    let hitTarget = false;

    for (let i = 0; i < 16; i += 1) {
      const step = stepPlayerProjectiles(
        projectiles,
        pending,
        targets,
        { x: 0, y: 0 },
        0.05,
        idRef,
      );
      projectiles = step.nextProjectiles;
      pending = step.nextPending;
      if (step.hits.some((h) => h.enemyId === "target")) {
        hitTarget = true;
        break;
      }
    }

    expect(hitTarget).toBe(true);
  });

  test("6. multi-shot supports cone, parallel, ring, and staggered burst patterns", () => {
    const cone = computeMultiShotOffsets(
      { count: 3, pattern: "cone", spreadRad: 0.6, staggerSeconds: 0.1 },
      0,
    );
    expect(cone).toHaveLength(3);
    expect(cone[0]?.angle).toBeCloseTo(-0.3, 5);
    expect(cone[1]?.angle).toBeCloseTo(0, 5);
    expect(cone[2]?.angle).toBeCloseTo(0.3, 5);

    const parallel = computeMultiShotOffsets(
      { count: 3, pattern: "parallel", spreadRad: 0, staggerSeconds: 0.1 },
      0,
    );
    expect(parallel.map((p) => p.lateralOffset)).toEqual([-0.55, 0, 0.55]);

    const ring = computeMultiShotOffsets(
      { count: 4, pattern: "ring", spreadRad: Math.PI * 2, staggerSeconds: 0 },
      0,
    );
    expect(ring).toHaveLength(4);
    expect(ring[2]?.angle).toBeCloseTo(Math.PI, 5);

    const burstSpec = composeRangedSpec(BASE_RANGED_ATTACK_SPEC, [
      { count: 3, kind: "multi-shot", pattern: "burst", staggerSeconds: 0.08 },
    ]);
    const idRef = { value: 1 };
    const spawned = spawnRangedProjectiles(
      burstSpec,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      0,
      idRef,
    );
    expect(spawned.projectiles).toHaveLength(1);
    expect(spawned.pending).toHaveLength(2);
  });

  test("7. orbiting projectiles revolve around the live player position and damage enemies repeatedly", () => {
    const spec = composeRangedSpec(BASE_RANGED_ATTACK_SPEC, [
      RANGED_MODIFIER_PRESETS.orbitGuard,
      { count: 2, kind: "multi-shot", pattern: "ring" },
    ]);
    const idRef = { value: 1 };
    const spawned = spawnRangedProjectiles(
      spec,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      0,
      idRef,
    );
    expect(spawned.projectiles).toHaveLength(2);
    expect(spawned.projectiles.every((p) => p.phase === "orbit")).toBe(true);

    // Move the player to (5, 2) and ensure the orb stays at orbit radius around the new position
    const step = stepPlayerProjectiles(
      spawned.projectiles,
      [],
      [],
      { x: 5, y: 2 },
      0.1,
      idRef,
    );
    const orb = step.nextProjectiles[0];
    expect(orb).toBeDefined();
    if (!orb) return;
    const dist = Math.hypot(orb.position.x - 5, orb.position.y - 2);
    expect(dist).toBeCloseTo(2.1, 4);
  });

  test("integrates with gameplayLoop to throw ranged projectiles and damage/kill enemies", () => {
    let state = addRangedModifiers(createInitialGameplayState(), [
      { kind: "speed", multiplier: 1.5 },
      { bonusTargets: 1, kind: "pierce" },
    ]);
    const slime = state.enemies.find((e) => e.kind === "slime");
    expect(slime).toBeDefined();
    if (!slime) return;

    const playerPos = { x: slime.position.x - 2.5, y: slime.position.y };
    const thrown = triggerRangedAttack(
      state,
      playerPos,
      { x: 1, y: 0 },
      {
        chargeRatio: 1,
      },
    );
    expect(thrown.events).toContain("ranged-attack");
    expect(thrown.gameplay.playerProjectiles).toHaveLength(1);

    state = thrown.gameplay;
    let damaged = false;
    for (let i = 0; i < 8; i += 1) {
      const res = stepGameplayLoop(state, playerPos, false, 0.05);
      state = res.gameplay;
      if (res.events.includes("enemy-hit")) {
        damaged = true;
        break;
      }
    }
    expect(damaged).toBe(true);
  });
});
