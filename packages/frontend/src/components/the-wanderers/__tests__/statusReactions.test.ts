import { describe, expect, test } from "bun:test";
import {
  applyExtendedStatus,
  computeGravityStatusPull,
  computeStatusModifiers,
  ELEMENTAL_REACTIONS,
  evaluateReaction,
  resolveLinkedDamageShares,
  STATUS_CATALOG,
  stepExtendedStatuses,
} from "../logic/statusReactions";

describe("statusReactions", () => {
  test("defines all 28 statuses and 12 elemental reactions", () => {
    expect(Object.keys(STATUS_CATALOG)).toHaveLength(28);
    expect(ELEMENTAL_REACTIONS).toHaveLength(12);
  });

  test("panic doubles bleed damage while moving, doom detonates on expiry, infection spreads on death", () => {
    let statuses = applyExtendedStatus([], "bleed", { magnitude: 10 });
    statuses = applyExtendedStatus(statuses, "fear");
    const stillStep = stepExtendedStatuses(statuses, 0.5, false, false);
    const movingStep = stepExtendedStatuses(statuses, 0.5, true, false);
    expect(movingStep.damageDealt).toBeGreaterThan(stillStep.damageDealt);

    const doomList = applyExtendedStatus([], "doom", {
      durationSeconds: 0.4,
      magnitude: 30,
    });
    const boom = stepExtendedStatuses(doomList, 0.5, false, false);
    expect(boom.damageDealt).toBe(30);
    expect(boom.statuses).toHaveLength(0);

    const infected = applyExtendedStatus([], "infection");
    expect(
      stepExtendedStatuses(infected, 0.1, false, true).spreadInfection,
    ).toBe(true);
  });

  test("evaluates key elemental reactions and linked damage sharing", () => {
    const wetList = applyExtendedStatus([], "wet");
    expect(evaluateReaction(wetList, "shock")[0]?.reaction.id).toBe("conduct");
    const frozen = evaluateReaction(wetList, "chill");
    expect(frozen[0]?.reaction.id).toBe("freeze");
    expect(frozen[0]?.grantStatus).toBe("freeze");

    const freezeList = applyExtendedStatus([], "freeze");
    expect(evaluateReaction(freezeList, "heavy-melee")[0]?.reaction.id).toBe(
      "shatter",
    );
    expect(evaluateReaction([], "crit", true)[0]?.reaction.id).toBe("rupture");

    const shares = resolveLinkedDamageShares("e1", 40, [
      { id: "e1", shareRatio: 0.5 },
      { id: "e2", shareRatio: 0.5 },
    ]);
    expect(shares).toEqual([{ damage: 20, enemyId: "e2" }]);
  });

  test("computes status modifiers and gravity pull vector", () => {
    let statuses = applyExtendedStatus([], "corrosion", { stacks: 3 });
    statuses = applyExtendedStatus(statuses, "root");
    statuses = applyExtendedStatus(statuses, "silence");
    statuses = applyExtendedStatus(statuses, "blind");
    const mods = computeStatusModifiers(statuses);
    expect(mods.defenseReduction).toBe(6);
    expect(mods.canMove).toBe(false);
    expect(mods.canAttack).toBe(true);
    expect(mods.canCastSpecial).toBe(false);
    expect(mods.accuracyMultiplier).toBeLessThan(1);

    const pull = computeGravityStatusPull({ x: 4, y: 0 }, { x: 0, y: 0 }, 1.5);
    expect(pull.x).toBeCloseTo(-1.5, 5);
  });
});
