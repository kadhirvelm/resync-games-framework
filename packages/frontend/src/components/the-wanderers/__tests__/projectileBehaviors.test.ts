import { describe, expect, test } from "bun:test";
import {
  computeSatellitePositions,
  createExtendedProjectileState,
  createPayloadBudget,
  evaluateConvergingAngle,
  MAX_PAYLOAD_DEPTH,
  PROJECTILE_BEHAVIOR_CATALOG,
  reflectVelocityOffNormal,
  resolveProjectilePayloads,
  stepExtendedProjectileState,
} from "../logic/projectileBehaviors";
import {
  BASE_RANGED_ATTACK_SPEC,
  composeRangedSpec,
  spawnRangedProjectiles,
  stepPlayerProjectiles,
} from "../logic/rangedProjectiles";

describe("projectileBehaviors", () => {
  test("catalog defines all 15 advanced ranged behaviors", () => {
    expect(Object.keys(PROJECTILE_BEHAVIOR_CATALOG)).toHaveLength(15);
  });

  test("accelerating, growing, oscillating, spiral, trailing, and intercepting behave cleanly", () => {
    const state = createExtendedProjectileState(
      [
        PROJECTILE_BEHAVIOR_CATALOG.accelerating.defaultBehavior,
        PROJECTILE_BEHAVIOR_CATALOG.growing.defaultBehavior,
        PROJECTILE_BEHAVIOR_CATALOG.oscillating.defaultBehavior,
        PROJECTILE_BEHAVIOR_CATALOG.spiral.defaultBehavior,
        PROJECTILE_BEHAVIOR_CATALOG.trailing.defaultBehavior,
        PROJECTILE_BEHAVIOR_CATALOG.intercepting.defaultBehavior,
      ],
      10,
      0.3,
      10,
    );

    const step1 = stepExtendedProjectileState(
      state,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      0.2,
      {
        enemyProjectiles: [{ id: "ep1", position: { x: 0.4, y: 0 } }],
      },
    );
    expect(step1.interceptedIds).toEqual(["ep1"]);
    expect(step1.trails.length).toBeGreaterThan(0);
    expect(step1.lateralOffset.y).not.toBe(0);

    const step2 = stepExtendedProjectileState(
      step1.state,
      { x: 3, y: 0 },
      { x: 1, y: 0 },
      0.4,
    );
    expect(step2.speed).toBeGreaterThan(step1.speed);
    expect(step2.radius).toBeGreaterThan(0.3);
    expect(step2.damage).toBeGreaterThan(10);
  });

  test("sticky + delayed explosion latches on hit and detonates after delay", () => {
    const state = createExtendedProjectileState(
      [
        PROJECTILE_BEHAVIOR_CATALOG.sticky.defaultBehavior,
        PROJECTILE_BEHAVIOR_CATALOG["delayed-explosion"].defaultBehavior,
      ],
      20,
      0.3,
      10,
    );
    const stuck = stepExtendedProjectileState(
      state,
      { x: 2, y: 0 },
      { x: 1, y: 0 },
      0.05,
      { hitEnemyId: "slime-1" },
    );
    expect(stuck.state.phase).toBe("attached");
    expect(stuck.state.attachedEnemyId).toBe("slime-1");
    expect(stuck.explosions).toHaveLength(0);

    const boom = stepExtendedProjectileState(
      stuck.state,
      { x: 2, y: 0 },
      { x: 1, y: 0 },
      1.3,
    );
    expect(boom.state.phase).toBe("expired");
    expect(boom.explosions).toHaveLength(1);
    expect(boom.explosions[0]?.damage).toBeGreaterThan(20);
  });

  test("mine arms after delay and detonates when enemy enters triggerRadius", () => {
    const state = createExtendedProjectileState(
      [PROJECTILE_BEHAVIOR_CATALOG.mine.defaultBehavior],
      15,
      0.3,
      0,
    );
    expect(state.phase).toBe("mine-waiting");
    const armed = stepExtendedProjectileState(
      state,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      0.4,
    );
    expect(armed.state.mineArmed).toBe(true);
    const popped = stepExtendedProjectileState(
      armed.state,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      0.05,
      { enemyPositions: [{ x: 0.5, y: 0 }] },
    );
    expect(popped.explosions).toHaveLength(1);
  });

  test("lingering hovers and ticks at max range", () => {
    const state = createExtendedProjectileState(
      [PROJECTILE_BEHAVIOR_CATALOG.lingering.defaultBehavior],
      12,
      0.3,
      8,
    );
    const enter = stepExtendedProjectileState(
      state,
      { x: 5, y: 0 },
      { x: 1, y: 0 },
      0.05,
      { reachedMaxRange: true },
    );
    expect(enter.state.phase).toBe("lingering");
    expect(enter.lingerTick).toBe(true);
  });

  test("wall-bounce reflects off bounds and adds bounce damage", () => {
    const reflected = reflectVelocityOffNormal({ x: 5, y: 0 }, { x: -1, y: 0 });
    expect(reflected.x).toBeCloseTo(-5, 5);

    const state = createExtendedProjectileState(
      [PROJECTILE_BEHAVIOR_CATALOG["wall-bounce"].defaultBehavior],
      10,
      0.2,
      8,
    );
    const bounced = stepExtendedProjectileState(
      state,
      { x: 10, y: 0 },
      { x: 1, y: 0 },
      0.05,
      { bounds: { maxX: 10, maxY: 10, minX: -10, minY: -10 } },
    );
    expect(bounced.triggeredBounce).toBe(true);
    expect(bounced.velocityOverride?.x).toBeLessThan(0);
    expect(bounced.damage).toBeGreaterThan(10);
  });

  test("converging bends side shots inward and satellite computes orbiting mini-orbs", () => {
    expect(evaluateConvergingAngle(0, 1, 5)).toBeLessThan(0);
    expect(evaluateConvergingAngle(0, -1, 5)).toBeGreaterThan(0);
    const orbs = computeSatellitePositions({ x: 0, y: 0 }, 0, {
      angularSpeedRadPerSec: 6,
      count: 3,
      damageRatio: 0.35,
      kind: "satellite",
      orbitRadius: 1,
    });
    expect(orbs).toHaveLength(3);
  });

  test("nested payload enforces depth cap, activation budget, and canChain flag", () => {
    const chainPayload = {
      kind: "payload" as const,
      payload: {
        canChain: true,
        damageRatio: 0.5,
        effectId: "nova",
        hook: "on-impact" as const,
        radius: 2,
      },
    };
    const nonChainPayload = {
      kind: "payload" as const,
      payload: {
        canChain: false,
        damageRatio: 0.5,
        effectId: "spark",
        hook: "on-impact" as const,
        radius: 1,
      },
    };
    const budget = createPayloadBudget(2);
    const rootState = createExtendedProjectileState(
      [chainPayload, nonChainPayload],
      10,
      0.3,
      8,
      0,
    );
    expect(
      resolveProjectilePayloads(rootState, "on-impact", { x: 0, y: 0 }, budget),
    ).toHaveLength(2);
    expect(budget.remaining).toBe(0);

    // Exhausted budget blocks further triggers
    const freshBudget = createPayloadBudget(5);
    const childState = createExtendedProjectileState(
      [chainPayload, nonChainPayload],
      10,
      0.3,
      8,
      1,
    );
    const childActs = resolveProjectilePayloads(
      childState,
      "on-impact",
      { x: 0, y: 0 },
      freshBudget,
    );
    expect(childActs).toHaveLength(1);
    expect(childActs[0]?.effectId).toBe("nova");

    // At MAX_PAYLOAD_DEPTH no payloads fire
    const maxState = createExtendedProjectileState(
      [chainPayload],
      10,
      0.3,
      8,
      MAX_PAYLOAD_DEPTH,
    );
    expect(
      resolveProjectilePayloads(
        maxState,
        "on-impact",
        { x: 0, y: 0 },
        freshBudget,
      ),
    ).toHaveLength(0);
  });

  test("standalone delayed-explosion detonates once at impact spot without sticky", () => {
    const state = createExtendedProjectileState(
      [PROJECTILE_BEHAVIOR_CATALOG["delayed-explosion"].defaultBehavior],
      25,
      0.3,
      10,
      0,
      { castId: "c-1", originEntityKind: "companion", ownerActorId: "pup-1" },
    );

    const impacted = stepExtendedProjectileState(
      state,
      { x: 4, y: 2 },
      { x: 1, y: 0 },
      0.05,
      { impactPoint: { x: 4, y: 2 } },
    );
    expect(impacted.state.phase).toBe("attached");
    expect(impacted.state.attachedEnemyId).toBeNull();
    expect(impacted.explosions).toHaveLength(0);

    const boom = stepExtendedProjectileState(
      impacted.state,
      { x: 9, y: 9 },
      { x: 1, y: 0 },
      1.3,
    );
    expect(boom.explosions).toHaveLength(1);
    expect(boom.explosions[0]?.position).toEqual({ x: 4, y: 2 });
    expect(boom.explosions[0]?.cause).toBe("delayed-explosion");
    expect(boom.explosions[0]?.ownerActorId).toBe("pup-1");
    expect(boom.explosions[0]?.originEntityKind).toBe("companion");

    // Subsequent step on expired state must NEVER detonate again
    const replay = stepExtendedProjectileState(
      boom.state,
      { x: 4, y: 2 },
      { x: 1, y: 0 },
      5,
    );
    expect(replay.explosions).toHaveLength(0);
  });

  test("orbit-seeker + homing + sticky + delayed-explosion works as a reusable ranged foundation", () => {
    const spec = composeRangedSpec(BASE_RANGED_ATTACK_SPEC, [
      { kind: "weapon", weaponKind: "arcane-bolt" },
      { count: 3, kind: "multi-shot", pattern: "cone", spreadRad: 0.7 },
      { acquireRadius: 12, kind: "homing", turnRateRadPerSec: 12 },
      {
        effect: { durationSeconds: 4, kind: "poison", magnitude: 6 },
        kind: "status",
      },
    ]);
    const idRef = { value: 1 };
    const spawned = spawnRangedProjectiles(
      spec,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      0,
      idRef,
      {
        extendedBehaviors: [
          {
            angularSpeedRadPerSec: 3.4,
            kind: "orbit-seeker",
            maxLifetimeSeconds: 10,
            orbitRadius: 2.35,
          },
          { attachDurationSeconds: 0.5, detonateOnDeath: true, kind: "sticky" },
          {
            damageMultiplier: 2,
            delaySeconds: 0.5,
            kind: "delayed-explosion",
            knockbackDist: 1.8,
            radius: 2.5,
          },
        ],
      },
    );

    // Step 2s with no enemies: projectiles stay alive in guard orbit around the moving player
    let projs = spawned.projectiles;
    let pending = spawned.pending;
    const playerPos = { x: 2, y: 1 };
    for (let i = 0; i < 120; i += 1) {
      const step = stepPlayerProjectiles(
        projs,
        pending,
        [],
        playerPos,
        1 / 60,
        idRef,
      );
      projs = step.nextProjectiles;
      pending = step.nextPending;
    }
    expect(projs).toHaveLength(3);
    expect(projs.every((p) => p.isOrbitWaiting)).toBe(true);

    // Enemy enters range: projectiles break orbit, latch onto enemy, and detonate with knockback + poison
    const enemy = { id: "e-1", position: { x: 7, y: 1 }, radius: 0.6 };
    let sawAttached = false;
    let detonations = 0;
    let lastKnockback = 0;
    let lastHasPoison = false;
    for (let i = 0; i < 120; i += 1) {
      const step = stepPlayerProjectiles(
        projs,
        pending,
        [enemy],
        playerPos,
        1 / 60,
        idRef,
      );
      projs = step.nextProjectiles;
      pending = step.nextPending;
      if (projs.some((p) => p.extendedState?.attachedEnemyId === "e-1")) {
        sawAttached = true;
      }
      for (const exp of step.explosions ?? []) {
        detonations += 1;
        lastKnockback = exp.knockbackDist ?? 0;
        lastHasPoison =
          exp.statusEffects?.some((s) => s.kind === "poison") ?? false;
      }
    }
    expect(sawAttached).toBe(true);
    expect(detonations).toBeGreaterThanOrEqual(1);
    expect(lastKnockback).toBe(1.8);
    expect(lastHasPoison).toBe(true);
  });
});
