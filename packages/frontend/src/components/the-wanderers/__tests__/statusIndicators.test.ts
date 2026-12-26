import { describe, expect, test } from "bun:test";
import { EMPTY_DEFENSIVE_STATE } from "../logic/abilities";
import {
  createInitialGameplayState,
  type EnemyInstance,
} from "../logic/gameplayLoop";
import {
  collectEnemyStatusBadges,
  collectPlayerStatusBadges,
  formatStatusSignature,
  statusDurationRatio,
} from "../logic/statusIndicators";
import { DEFAULT_WANDERER_CONFIG } from "../logic/wandererSimulation";

function makeEnemy(overrides: Partial<EnemyInstance> = {}): EnemyInstance {
  return {
    attackCooldownSeconds: 1,
    bleedDamagePerSecond: 0,
    bleedRemainingSeconds: 0,
    bleedTickAccumulator: 0,
    burnDamagePerSecond: 0,
    burnRemainingSeconds: 0,
    burnTickAccumulator: 0,
    chillRemainingSeconds: 0,
    confusionBuildup: 0,
    confusionRemainingSeconds: 0,
    facing: 1,
    health: 80,
    hitFlashSeconds: 0,
    hitRecoilDir: { x: 0, y: 0 },
    homePoint: { x: 0, y: 0 },
    id: "enemy-1",
    isAlpha: false,
    isBoss: false,
    kind: "slime",
    marks: [],
    maxHealth: 100,
    name: "Slime",
    patrolPhase: 0,
    poisonDamagePerSecond: 0,
    poisonRemainingSeconds: 0,
    poisonStacks: 0,
    poisonTickAccumulator: 0,
    position: { x: 0, y: 0 },
    ring: 1,
    stunRemainingSeconds: 0,
    telegraphRemainingSeconds: 0,
    telegraphTarget: null,
    velocity: { x: 0, y: 0 },
    ...overrides,
  };
}

describe("statusIndicators", () => {
  test("collects and priority-sorts enemy statuses and stacked marks simultaneously", () => {
    const enemy = makeEnemy({
      bleedDamagePerSecond: 6,
      bleedRemainingSeconds: 2.2,
      burnDamagePerSecond: 9,
      burnRemainingSeconds: 3.1,
      chillRemainingSeconds: 1.8,
      marks: [
        {
          damageScalePerStack: 0.5,
          kind: "ember-brand",
          maxStacks: 5,
          remainingSeconds: 4.5,
          stacks: 3,
        },
      ],
      stunRemainingSeconds: 1.2,
    });

    const badges = collectEnemyStatusBadges(enemy);
    expect(badges.map((b) => b.id)).toEqual([
      "stun",
      "mark-ember-brand",
      "burn",
      "bleed",
      "chill",
    ]);
    expect(badges[1]?.stacks).toBe(3);
    expect(badges[2]?.valueText).toBe("9/s");
    const first = badges[0];
    expect(first).toBeDefined();
    if (first) {
      expect(statusDurationRatio(first)).toBeGreaterThan(0);
      expect(statusDurationRatio(first)).toBeLessThanOrEqual(1);
    }
  });

  test("collects player defensive buffs with values and priority ordering", () => {
    const gameplay = createInitialGameplayState(DEFAULT_WANDERER_CONFIG);
    gameplay.playerBarrier = {
      amount: 42.4,
      remainingSeconds: 4.5,
      thornsDamage: 8,
    };
    gameplay.playerDefenseState = {
      fortifyDamageReduction: 0.35,
      fortifyRemainingSeconds: 3.0,
      parryCounterDamageScale: 1.5,
      parryManaRefund: 10,
      parryRemainingSeconds: 1.2,
      reflectDamageMultiplier: 1.0,
      reflectRemainingSeconds: 2.5,
      regenPerSecond: 6,
      regenRemainingSeconds: 5.0,
    };

    const badges = collectPlayerStatusBadges(gameplay);
    expect(badges.map((b) => b.id)).toEqual([
      "barrier",
      "parry",
      "reflect",
      "fortify",
      "regen",
    ]);
    expect(badges[0]?.valueText).toBe("43");
    if (badges[0]) {
      expect(statusDurationRatio(badges[0])).toBe(1);
    }
    expect(badges[3]?.valueText).toBe("-35%");
    expect(badges[4]?.valueText).toBe("+6/s");
    expect(formatStatusSignature(badges)).toContain("barrier::43:");

    gameplay.playerBarrier.remainingSeconds = 2.5;
    const citadelBarrier = collectPlayerStatusBadges(gameplay).find(
      (b) => b.id === "barrier",
    );
    expect(citadelBarrier).toBeDefined();
    if (citadelBarrier) {
      expect(statusDurationRatio(citadelBarrier)).toBe(1);
    }
  });

  test("displays stacking poison and confusion buildup / active confused badges", () => {
    const building = makeEnemy({
      confusionBuildup: 70,
      poisonDamagePerSecond: 4,
      poisonRemainingSeconds: 3.6,
      poisonStacks: 4,
    });
    const buildingBadges = collectEnemyStatusBadges(building);
    expect(buildingBadges.map((b) => b.id)).toEqual([
      "poison",
      "confusion-buildup",
    ]);
    expect(buildingBadges[0]?.stacks).toBe(4);
    expect(buildingBadges[0]?.valueText).toBe("16/s");
    expect(buildingBadges[1]?.valueText).toBe("70%");

    const confused = makeEnemy({
      confusionRemainingSeconds: 2.8,
    });
    const confusedBadges = collectEnemyStatusBadges(confused);
    expect(confusedBadges.map((b) => b.id)).toEqual(["confusion"]);
  });

  test("emits a Swift player badge with accurate max duration for the radial timer", () => {
    const gameplay = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    gameplay.playerDefenseState = {
      ...EMPTY_DEFENSIVE_STATE,
      tempMoveSpeedMaxSeconds: 2.5,
      tempMoveSpeedRatio: 0.25,
      tempMoveSpeedRemainingSeconds: 2.5,
    };

    const badges = collectPlayerStatusBadges(gameplay);
    expect(badges).toHaveLength(1);
    expect(badges[0]).toMatchObject({
      glyph: "swift",
      id: "temp-move-speed",
      label: "Swift",
      maxSeconds: 2.5,
      remainingSeconds: 2.5,
      valueText: "+25%",
    });
    const swift = badges[0];
    expect(swift ? statusDurationRatio(swift) : 0).toBe(1);
  });
});
