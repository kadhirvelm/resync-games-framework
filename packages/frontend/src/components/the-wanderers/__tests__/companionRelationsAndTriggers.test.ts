import { describe, expect, test } from "bun:test";
import {
  COMPANION_RELATION_CATALOG,
  computeFusionStats,
  computeRebirthBurst,
  computeSacrificePayload,
  evaluateBodyguardIntercept,
  evaluateCompanionEvolution,
  evaluatePackTacticsMultiplier,
  isPointOnLinkBeam,
  selectMedicTarget,
  selectScavengerPickup,
  stepCompanionEchoes,
  stepPossessions,
} from "../logic/companionRelations";
import {
  createTriggerBudget,
  dispatchTriggerEvent,
  evaluateTriggerPredicate,
  MAX_TRIGGER_DEPTH,
  stepTriggerCooldowns,
} from "../logic/conditionalTriggers";

describe("companionRelations & conditionalTriggers", () => {
  test("catalog defines all 15 companion relations and helpers work cleanly", () => {
    expect(Object.keys(COMPANION_RELATION_CATALOG)).toHaveLength(15);
    expect(evaluateBodyguardIntercept(20, 50, 0.5)).toEqual({
      companionDamage: 10,
      playerDamage: 10,
    });
    expect(
      selectMedicTarget([
        { health: 90, id: "a", maxHealth: 100 },
        { health: 30, id: "b", maxHealth: 100 },
      ]),
    ).toBe("b");
    expect(
      selectScavengerPickup({ x: 0, y: 0 }, [
        { id: "p1", point: { x: 2, y: 0 } },
        { id: "p2", point: { x: 8, y: 0 } },
      ]),
    ).toBe("p1");
    expect(
      computeFusionStats([
        { attackDamage: 10, maxHealth: 50 },
        { attackDamage: 10, maxHealth: 50 },
      ]).attackDamage,
    ).toBe(25);
    expect(evaluatePackTacticsMultiplier(3, 0.2)).toBeCloseTo(1.4, 5);
    expect(computeSacrificePayload(10, 50).burstDamage).toBeGreaterThan(40);
    expect(computeRebirthBurst(10).damage).toBe(18);
    expect(
      isPointOnLinkBeam({ x: 2, y: 0.1 }, { x: 0, y: 0 }, { x: 4, y: 0 }),
    ).toBe(true);
    expect(
      stepCompanionEchoes(
        [
          {
            aimDir: { x: 1, y: 0 },
            damageRatio: 0.5,
            delayRemainingSeconds: 0.1,
            kind: "melee",
          },
        ],
        0.15,
      ).ready,
    ).toHaveLength(1);
    expect(evaluateCompanionEvolution(1, 6).nextStage).toBe(2);
    expect(
      stepPossessions([{ enemyId: "e1", remainingSeconds: 0.1 }], 0.2)
        .expiredIds,
    ).toEqual(["e1"]);
  });

  test("conditional trigger predicates and safety guardrails (depth cap, budget, cooldown, canChain)", () => {
    expect(
      evaluateTriggerPredicate(
        {
          kind: "and",
          predicates: [
            { kind: "target-has-status", status: "burn" },
            { kind: "player-hp-below", ratio: 0.5 },
            { kind: "nth-count", n: 3 },
          ],
        },
        {
          hitCount: 6,
          playerHpRatio: 0.35,
          targetStatuses: ["burn"],
        },
      ),
    ).toBe(true);

    const rules = [
      {
        canChain: false,
        cooldownSeconds: 1.5,
        effectId: "fire-tornado",
        event: "on-nth-hit" as const,
        id: "r1",
        predicate: { kind: "target-has-status" as const, status: "burn" },
      },
      {
        canChain: true,
        cooldownSeconds: 1.0,
        effectId: "chain-spark",
        event: "on-nth-hit" as const,
        id: "r2",
        predicate: { kind: "always" as const },
      },
    ];

    const budget = createTriggerBudget(2);
    const first = dispatchTriggerEvent(
      rules,
      {},
      "on-nth-hit",
      { targetStatuses: ["burn"] },
      budget,
      0,
    );
    expect(first.firedEffectIds).toEqual(["fire-tornado", "chain-spark"]);
    expect(budget.remaining).toBe(0);

    // Cooldown blocks re-fire until stepped
    const cooling = dispatchTriggerEvent(
      rules,
      first.cooldowns,
      "on-nth-hit",
      { targetStatuses: ["burn"] },
      createTriggerBudget(5),
      0,
    );
    expect(cooling.firedEffectIds).toHaveLength(0);
    expect(stepTriggerCooldowns(first.cooldowns, 2)).toEqual({});

    // Depth > 0 blocks non-chaining rules
    const nested = dispatchTriggerEvent(
      rules,
      {},
      "on-nth-hit",
      { targetStatuses: ["burn"] },
      createTriggerBudget(5),
      1,
    );
    expect(nested.firedEffectIds).toEqual(["chain-spark"]);

    // MAX_TRIGGER_DEPTH stops recursion completely
    const capped = dispatchTriggerEvent(
      rules,
      {},
      "on-nth-hit",
      { targetStatuses: ["burn"] },
      createTriggerBudget(5),
      MAX_TRIGGER_DEPTH,
    );
    expect(capped.firedEffectIds).toHaveLength(0);
  });

  test("missing predicate context fails closed and chance boundaries 0/1 skip RNG", () => {
    // Missing context fails closed even for boundary ratios and NOT(...)
    expect(
      evaluateTriggerPredicate({ kind: "player-hp-below", ratio: 1 }, {}),
    ).toBe(false);
    expect(
      evaluateTriggerPredicate({ kind: "player-hp-above", ratio: 0 }, {}),
    ).toBe(false);
    expect(
      evaluateTriggerPredicate({ kind: "target-hp-below", ratio: 1 }, {}),
    ).toBe(false);
    expect(evaluateTriggerPredicate({ kind: "mana-below", ratio: 1 }, {})).toBe(
      false,
    );
    expect(
      evaluateTriggerPredicate(
        { kind: "not", predicate: { kind: "target-hp-below", ratio: 0.5 } },
        {},
      ),
    ).toBe(false);

    let rngCalls = 0;
    const countingRng = () => {
      rngCalls += 1;
      return 0.5;
    };
    const zeroRule = {
      canChain: false,
      chance: 0,
      cooldownSeconds: 0,
      effectId: "never",
      event: "on-first-hit" as const,
      id: "zero",
      predicate: { kind: "always" as const },
    };
    const oneRule = {
      ...zeroRule,
      chance: 1,
      effectId: "always",
      id: "one",
    };
    const res = dispatchTriggerEvent(
      [zeroRule, oneRule],
      {},
      "on-first-hit",
      {},
      createTriggerBudget(5),
      0,
      countingRng,
    );
    expect(res.firedEffectIds).toEqual(["always"]);
    expect(rngCalls).toBe(0);
  });
});
