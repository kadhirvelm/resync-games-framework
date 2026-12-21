import { describe, expect, test } from "bun:test";
import {
  computeGrabThrowTrajectory,
  computePullVector,
  createAirborneLaunchState,
  createShockwaveState,
  evaluateBackstabMultiplier,
  evaluateCollisionDamage,
  evaluateExecutionBonus,
  evaluateMeleeHitModifiers,
  evaluateMomentumMultiplier,
  evaluatePerfectTimingCharge,
  evaluateSweetSpotMultiplier,
  MELEE_BEHAVIOR_CATALOG,
  resolveGrabAndThrowDisplacement,
  resolveSweptDisplacement,
  stepAirborneState,
  stepAirborneWithLandingGuard,
  stepChannelingMelee,
  stepChannelingMeleeWithGuards,
  stepScheduledMeleeStrikes,
  stepTravelingShockwave,
} from "../logic/meleeBehaviors";

describe("meleeBehaviors", () => {
  test("catalog defines all 14 close-up combat behaviors", () => {
    expect(Object.keys(MELEE_BEHAVIOR_CATALOG)).toHaveLength(14);
  });

  test("pull drags enemy toward attacker respecting stopGap", () => {
    const pull = computePullVector({ x: 4, y: 0 }, { x: 0, y: 0 }, 2, 0.75);
    expect(pull.x).toBeCloseTo(-2, 5);
    const blocked = computePullVector(
      { x: 0.5, y: 0 },
      { x: 0, y: 0 },
      2,
      0.75,
    );
    expect(blocked.x).toBe(0);
  });

  test("launch and ground-bounce track airborne arc and landing", () => {
    const mid = stepAirborneState(
      {
        airDurationSeconds: 0.8,
        elapsedSeconds: 0,
        height: 0,
        peakHeight: 1.5,
      },
      0.4,
    );
    expect(mid.landed).toBe(false);
    expect(mid.state?.height).toBeCloseTo(1.5, 4);

    if (!mid.state) return;
    const land = stepAirborneState(mid.state, 0.45);
    expect(land.landed).toBe(true);
    expect(land.state).toBeNull();
  });

  test("collision-damage deals bonus slam damage on wall or peer hits", () => {
    const slam = evaluateCollisionDamage(20, true, ["e2", "e3"], 0.75);
    expect(slam.selfDamage).toBe(15);
    expect(slam.peerDamage).toBe(15);
    expect(slam.peerIds).toEqual(["e2", "e3"]);
  });

  test("backstab, sweet-spot, perfect-timing, execution, and momentum multipliers", () => {
    expect(
      evaluateBackstabMultiplier({ x: -1, y: 0 }, { x: 0, y: 0 }, 1, 1.65),
    ).toBe(1.65);
    expect(
      evaluateBackstabMultiplier({ x: 1, y: 0 }, { x: 0, y: 0 }, 1, 1.65),
    ).toBe(1);

    expect(evaluateSweetSpotMultiplier(2.2, 2.5, 0.68, 1.4)).toBe(1.4);
    expect(evaluateSweetSpotMultiplier(1.0, 2.5, 0.68, 1.4)).toBe(1);

    expect(
      evaluatePerfectTimingCharge(0.75, 0.68, 0.88, 1.45, 0.5).isPerfect,
    ).toBe(true);
    expect(
      evaluatePerfectTimingCharge(0.99, 0.68, 0.88, 1.45, 0.5).isPerfect,
    ).toBe(false);

    const exec = evaluateExecutionBonus(20, 100, false, {
      damageMultiplier: 2,
      hpThreshold: 0.25,
      instantKillNonBoss: true,
      kind: "execution",
    });
    expect(exec.instantKill).toBe(true);
    const bossExec = evaluateExecutionBonus(20, 100, true, {
      damageMultiplier: 2,
      hpThreshold: 0.25,
      instantKillNonBoss: true,
      kind: "execution",
    });
    expect(bossExec.instantKill).toBe(false);
    expect(bossExec.damageMultiplier).toBe(2);

    expect(evaluateMomentumMultiplier({ x: 5, y: 0 }, 0.1, 0.85)).toBeCloseTo(
      1.5,
      5,
    );
  });

  test("channeling drains mana, grab-and-throw checks HP threshold, and scheduled strikes fire", () => {
    const ch = stepChannelingMelee(
      { active: true, elapsedSeconds: 0, tickAccumulator: 0.2 },
      20,
      0.05,
      { kind: "channeling", manaPerSecond: 10, tickIntervalSeconds: 0.22 },
    );
    expect(ch.tickFired).toBe(true);
    expect(ch.shouldStop).toBe(false);

    const grab = computeGrabThrowTrajectory(
      0.3,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      {
        kind: "grab-and-throw",
        maxTargetHpRatio: 0.5,
        throwDamageRatio: 1.25,
        throwDistance: 4.5,
      },
    );
    expect(grab.canGrab).toBe(true);
    expect(grab.endPos.x).toBeCloseTo(4.5, 5);

    const sched = stepScheduledMeleeStrikes(
      [
        {
          damageRatio: 0.6,
          delayRemainingSeconds: 0.05,
          id: "a1",
          kind: "aftershock",
          position: { x: 1, y: 0 },
          radius: 1.8,
        },
        {
          damageRatio: 0.5,
          delayRemainingSeconds: 0.5,
          id: "e1",
          kind: "echo-strike",
          position: { x: 1, y: 0 },
          radius: 1.8,
        },
      ],
      0.1,
    );
    expect(sched.ready).toHaveLength(1);
    expect(sched.remaining).toHaveLength(1);
  });

  test("swept displacement, once-only airborne landing, channel guards, shockwave, and combined hit modifiers", () => {
    const swept = resolveSweptDisplacement(
      { x: 0, y: 0 },
      { x: 8, y: 0 },
      [
        { id: "p2", position: { x: 4, y: 0 }, radius: 0.4 },
        { id: "p1", position: { x: 2, y: 0 }, radius: 0.4 },
      ],
      0.5,
      (p) => ({ x: Math.min(5, p.x), y: p.y }),
      (p) => p.x <= 5,
    );
    expect(swept.clampedByWall).toBe(true);
    expect(swept.endPos.x).toBeLessThanOrEqual(5);
    expect(swept.collidedPeerIds).toEqual(["p1", "p2"]);

    const air = createAirborneLaunchState(
      { airDurationSeconds: 0.5, kind: "launch", peakHeight: 1.5 },
      "cast-1",
      "player",
      { baseDamage: 20, damageMultiplier: 0.65, radius: 1.8 },
    );
    const landed = stepAirborneWithLandingGuard(air, 0.6);
    expect(landed.landed).toBe(true);
    expect(landed.disabled).toBe(false);
    expect(landed.triggerBounce?.damageMultiplier).toBe(0.65);

    const repeat = stepAirborneWithLandingGuard(
      { ...air, landingConsumed: true },
      0.1,
    );
    expect(repeat.landed).toBe(false);
    expect(repeat.triggerBounce).toBeNull();

    const blurStop = stepChannelingMeleeWithGuards(
      { active: true, elapsedSeconds: 0.1, tickAccumulator: 0.1 },
      100,
      0.05,
      { kind: "channeling", manaPerSecond: 10, tickIntervalSeconds: 0.2 },
      { windowBlurred: true },
    );
    expect(blurStop.shouldStop).toBe(true);
    expect(blurStop.stopReason).toBe("window-blur");
    expect(blurStop.manaSpent).toBe(0);

    const wave = createShockwaveState(
      "w-1",
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { damageRatio: 0.65, kind: "shockwave", maxRange: 6, speed: 10 },
      {
        actorId: "player",
        aimDir: { x: 1, y: 0 },
        baseDamage: 20,
        castId: "cast-1",
        chargeRatio: 0,
        critChance: 0,
        critMultiplier: 1.5,
        depth: 0,
        fullCircle: false,
        origin: { x: 0, y: 0 },
        reach: 2,
        statuses: [],
        weaponKind: "polearm",
        widthMultiplier: 1,
      },
    );
    const wStep1 = stepTravelingShockwave(wave, 0.4, [
      { id: "e1", position: { x: 2, y: 0 }, radius: 0.5 },
    ]);
    expect(wStep1.hitEnemyIds).toEqual(["e1"]);
    const wStep2 = stepTravelingShockwave(wStep1.wave, 0.3, [
      { id: "e1", position: { x: 2, y: 0 }, radius: 0.5 },
    ]);
    expect(wStep2.hitEnemyIds).toEqual([]);
    expect(wStep2.expired).toBe(true);

    const mods = evaluateMeleeHitModifiers({
      attackerPos: { x: 0, y: 0 },
      attackerVelocity: { x: 5, y: 0 },
      behaviors: [
        { damageMultiplier: 1.5, kind: "backstab" },
        { damageMultiplier: 1.4, kind: "sweet-spot", minReachRatio: 0.68 },
        {
          bonusCritChance: 0.5,
          damageMultiplier: 1.4,
          kind: "perfect-timing",
          windowEndRatio: 0.88,
          windowStartRatio: 0.68,
        },
        { bonusPerSpeedUnit: 0.1, kind: "momentum", maxBonusRatio: 0.85 },
        {
          damageMultiplier: 2,
          hpThreshold: 0.25,
          instantKillNonBoss: true,
          kind: "execution",
        },
      ],
      chargeRatio: 0.75,
      isBoss: true,
      maxReach: 2.5,
      targetFacing: 1,
      targetHealth: 50,
      targetMaxHealth: 400,
      targetPos: { x: 2.1, y: 0 },
    });
    expect(mods.backstabTriggered).toBe(true);
    expect(mods.sweetSpotTriggered).toBe(true);
    expect(mods.perfectTimingTriggered).toBe(true);
    expect(mods.executionTriggered).toBe(true);
    expect(mods.bossResistedExecution).toBe(true);
    expect(mods.instantKill).toBe(false);

    const throwBoss = resolveGrabAndThrowDisplacement(
      "boss",
      0.3,
      true,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      {
        kind: "grab-and-throw",
        maxTargetHpRatio: 0.5,
        throwDamageRatio: 1.25,
        throwDistance: 4,
      },
      [],
      0.5,
      (p) => p,
    );
    expect(throwBoss.canGrab).toBe(true);
    expect(throwBoss.displacement?.endPos.x).toBeCloseTo(1, 5);
  });
});
