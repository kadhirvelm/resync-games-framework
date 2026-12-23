import { describe, expect, it } from "bun:test";
import type { GroundHazard } from "../logic/abilities";
import {
  createBossSignatureSlot,
  createInitialBossRuntime,
  createMossrootGolemBossConstruct,
  executeBossAttackSlot,
  projectBossPhaseToEnemyConstruct,
  stepBossEncounter,
} from "../logic/bossLab";
import { createInitialBehaviorRuntime } from "../logic/enemyLab";
import {
  groupGroundHazardsForRender,
  sampleRibbonSpine,
} from "../views/canvas/groundTrailRenderer";

function makeHazard(overrides: Partial<GroundHazard>): GroundHazard {
  return {
    color: "#366931",
    damagePerTick: 4,
    durationSeconds: 2.2,
    id: "h-1",
    kind: "flame",
    ownerTeam: "enemy",
    position: { x: 0, y: 0 },
    radius: 0.78,
    remainingSeconds: 2.0,
    tickAccumulator: 0,
    tickIntervalSeconds: 0.65,
    ...overrides,
  };
}

describe("groundTrailRenderer", () => {
  it("groups trailGroupId hazards chronologically while leaving standalone decals untouched", () => {
    const hazards: GroundHazard[] = [
      makeHazard({ id: "bperim-1", position: { x: 5, y: 0 } }),
      makeHazard({
        id: "bdashtrail-1",
        position: { x: 0, y: 0 },
        trailGroupId: "pass-1",
      }),
      makeHazard({
        id: "bdashtrail-2",
        position: { x: 1, y: 0 },
        trailGroupId: "pass-1",
      }),
      makeHazard({
        id: "bdashtrail-3",
        position: { x: 0, y: 2 },
        trailGroupId: "pass-2",
      }),
    ];

    const grouped = groupGroundHazardsForRender(hazards);
    expect(grouped.standalone.map((h) => h.id)).toEqual(["bperim-1"]);
    expect(grouped.trails).toHaveLength(2);
    expect(grouped.trails[0]?.map((h) => h.id)).toEqual([
      "bdashtrail-1",
      "bdashtrail-2",
    ]);
    expect(grouped.trails[1]?.map((h) => h.id)).toEqual(["bdashtrail-3"]);
  });

  it("resamples a polyline into evenly spaced arc-length spine samples with tangent angles", () => {
    const samples = sampleRibbonSpine(
      [
        { ageSeconds: 0.6, fade: 0.8, halfWidthPx: 20, x: 0, y: 0 },
        { ageSeconds: 0.3, fade: 0.9, halfWidthPx: 22, x: 100, y: 0 },
        { ageSeconds: 0.1, fade: 1.0, halfWidthPx: 24, x: 200, y: 0 },
      ],
      40,
    );
    expect(samples.length).toBe(6);
    expect(samples[0]?.x).toBe(0);
    expect(samples[samples.length - 1]?.x).toBe(200);
    for (const sample of samples) {
      expect(sample.angle).toBeCloseTo(0, 5);
    }
  });

  it("throttles triple-dash-chain trail nodes by spacing and tags each pass with a shared trailGroupId", () => {
    const boss = createMossrootGolemBossConstruct();
    const dashSlot = createBossSignatureSlot("triple-dash-chain");

    const nextIdRef = { value: 1 };
    const exec = executeBossAttackSlot(
      boss,
      dashSlot,
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      nextIdRef,
      0,
    );
    const runtime = createInitialBossRuntime();
    runtime.activeMechanic = exec.activeMechanic ?? null;

    let pos = { x: 0, y: 0 };
    const projected = projectBossPhaseToEnemyConstruct(boss, 1);
    let bState = createInitialBehaviorRuntime(projected, 1);
    let bossRuntime = runtime;
    const emitted: GroundHazard[] = [];

    // Simulate 18 frames (~0.30s) of pass 1 at 60fps
    for (let i = 0; i < 18; i += 1) {
      const step = stepBossEncounter({
        attackCooldownSeconds: 0,
        behaviorState: bState,
        boss,
        bossPos: pos,
        bossRuntime,
        dt: 1 / 60,
        facing: 1,
        health: 1000,
        homePoint: { x: 0, y: 0 },
        livingEnemyIds: new Set(),
        maxHealth: 1000,
        nextIdRef,
        patrolPhase: 0,
        playerPos: { x: 10, y: 0 },
        resolveCollision: (p) => p,
        speedMult: 1,
        stunRemainingSeconds: 0,
        telegraphRemainingSeconds: 0,
        telegraphTarget: null,
      });
      pos = step.position;
      bState = step.behaviorState;
      bossRuntime = step.bossRuntime;
      emitted.push(
        ...step.groundHazards.filter((h) => h.id.startsWith("bdashtrail-")),
      );
    }

    // Well-spaced spine nodes (~6–10), NOT 18 stacked concentric circles
    expect(emitted.length).toBeGreaterThanOrEqual(4);
    expect(emitted.length).toBeLessThan(15);
    const groupIds = new Set(emitted.map((h) => h.trailGroupId));
    expect(groupIds.size).toBe(1);
    expect(emitted[0]?.trailGroupId).toBeDefined();
  });
});
