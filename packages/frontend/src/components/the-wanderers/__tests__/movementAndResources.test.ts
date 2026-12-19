import { describe, expect, test } from "bun:test";
import {
  addStoredMomentum,
  computeBlinkDestination,
  computeGrappleStep,
  computeLeapHeight,
  computePositionSwap,
  computeRewindResult,
  computeShadowStepDestination,
  consumeStoredMomentum,
  createRewindBuffer,
  isPerfectDodgeTiming,
  MOVEMENT_MECHANIC_CATALOG,
  recordRewindSample,
  stepMovementForm,
} from "../logic/movementMechanics";
import {
  addHeat,
  addKillStack,
  applyGlassCannon,
  convertOverhealToBarrier,
  convertShieldToDamage,
  evaluateAlternatingBonus,
  evaluateManaScaling,
  evaluateMissingHpScaling,
  evaluateOvercharge,
  evaluatePerfectRhythm,
  payBloodMagicCost,
  RESOURCE_MECHANIC_CATALOG,
  recordComboHit,
  stepHeat,
  storeDamage,
} from "../logic/resourceMechanics";

describe("movementMechanics & resourceMechanics", () => {
  test("catalogs define all 24 movement and 13 resource mechanics", () => {
    expect(Object.keys(MOVEMENT_MECHANIC_CATALOG)).toHaveLength(24);
    expect(Object.keys(RESOURCE_MECHANIC_CATALOG)).toHaveLength(13);
  });

  test("rewind, blink, shadow-step, swap, grapple, leap, perfect-dodge, momentum, and form", () => {
    let buf = createRewindBuffer(3);
    buf = recordRewindSample(buf, 0, { x: 0, y: 0 }, 100);
    buf = recordRewindSample(buf, 1.5, { x: 4, y: 2 }, 60);
    const rew = computeRewindResult(buf, 60, 0.5);
    expect(rew?.position).toEqual({ x: 0, y: 0 });
    expect(rew?.restoredHealth).toBe(80);

    expect(computeBlinkDestination({ x: 0, y: 0 }, { x: 1, y: 0 }, 4)).toEqual({
      x: 4,
      y: 0,
    });
    expect(computeShadowStepDestination({ x: 5, y: 0 }, 1, 1).x).toBe(4);
    expect(computePositionSwap({ x: 1, y: 0 }, { x: 5, y: 0 }).nextA.x).toBe(5);

    const gr = computeGrappleStep({ x: 0, y: 0 }, { x: 5, y: 0 }, "grapple", 1);
    expect(gr.nextCaster.x).toBeCloseTo(4, 5);
    const rev = computeGrappleStep(
      { x: 0, y: 0 },
      { x: 5, y: 0 },
      "reverse-grapple",
      1,
    );
    expect(rev.nextTarget.x).toBeCloseTo(1, 5);

    expect(computeLeapHeight(0.5, 2)).toBeCloseTo(2, 5);
    expect(isPerfectDodgeTiming(0.15, 0.25)).toBe(true);

    const mom = addStoredMomentum({ maxStoredPower: 25, storedPower: 0 }, 5, 4);
    expect(consumeStoredMomentum(mom).bonusDamage).toBe(20);

    const form = stepMovementForm(
      {
        phaseRemainingSeconds: 0.2,
        transformKind: "bat",
        transformRemainingSeconds: 0.2,
        transformSpeedMultiplier: 1.5,
      },
      0.3,
    );
    expect(form.transformKind).toBeNull();
    expect(form.transformSpeedMultiplier).toBe(1);
  });

  test("all 13 resource & risk-reward helpers calculate cleanly", () => {
    expect(payBloodMagicCost(50, 20, 0.5).nextHealth).toBe(40);
    expect(evaluateOvercharge(1.25).selfDamage).toBeGreaterThan(0);

    const h1 = addHeat(
      {
        heat: 90,
        maxHeat: 100,
        overheated: false,
        overheatRemainingSeconds: 0,
      },
      20,
      1.5,
    );
    expect(h1.state.overheated).toBe(true);
    expect(stepHeat(h1.state, 2).overheated).toBe(false);

    expect(
      recordComboHit({ hits: 4, maxHits: 10, resetTimerSeconds: 0 })
        .damageMultiplier,
    ).toBeCloseTo(1.2, 5);
    expect(convertOverhealToBarrier(90, 100, 30, 0.5).barrierGained).toBe(10);
    expect(convertShieldToDamage(40, 0.5).bonusDamage).toBe(20);
    expect(evaluateMissingHpScaling(50, 100, 0.8)).toBeCloseTo(1.4, 5);
    expect(evaluateManaScaling(100, 100, 0.5)).toBeCloseTo(1.5, 5);
    expect(applyGlassCannon(100, 20).attackDamage).toBe(29);
    expect(
      addKillStack({ maxStacks: 5, remainingSeconds: 0, stacks: 2 }).speedMult,
    ).toBeCloseTo(1.21, 5);
    expect(evaluateAlternatingBonus("melee", "ranged", 1.3)).toBe(1.3);
    expect(evaluatePerfectRhythm(0.52, 0.5, 0.1).isOnBeat).toBe(true);
    expect(storeDamage(10, 50, 0.4)).toBe(30);
  });
});
