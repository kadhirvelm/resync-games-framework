import { describe, expect, test } from "bun:test";
import { REGION_ITEMS } from "../data/regionContent";
import { ABILITY_CATALOG } from "../logic/abilities";
import {
  computeBuildBalanceSnapshot,
  scoreAbilityBudget,
  scoreItemBudget,
} from "../logic/balanceCalculator";
import {
  addPassive,
  allocateStatPoint,
  createInitialGameplayState,
  setEquippedAbilityAtSlot,
  spawnDebugEnemy,
} from "../logic/gameplayLoop";
import { PASSIVE_CATALOG } from "../logic/passives";

describe("balanceCalculator & sandbox helpers", () => {
  test("scores all curated Region 1 items within their rarity power budgets", () => {
    for (const item of Object.values(REGION_ITEMS)) {
      const report = scoreItemBudget(item);
      expect(report.budgetScore).toBeGreaterThan(0);
      expect(report.verdict).toBe("balanced");
    }
  });

  test("scores catalog abilities with DPS, mana efficiency, and eHP metrics", () => {
    const slam = scoreAbilityBudget(ABILITY_CATALOG["body-slam"], 12, 100);
    expect(slam.effectiveDps).toBeGreaterThan(0);
    expect(slam.dpsPerMana).toBeGreaterThan(0);

    const bloom = scoreAbilityBudget(ABILITY_CATALOG["mending-bloom"], 12, 100);
    expect(bloom.ehpValue).toBeGreaterThan(30);
  });

  test("computeBuildBalanceSnapshot reflects Attack, Defense, and Passive upgrades on DPS/eHP/TTK", () => {
    const base = createInitialGameplayState();
    const baseSnap = computeBuildBalanceSnapshot(base);

    let upgraded = { ...base, unspentStatPoints: 4 };
    upgraded = allocateStatPoint(upgraded, "attack").gameplay;
    upgraded = allocateStatPoint(upgraded, "attack").gameplay;
    upgraded = allocateStatPoint(upgraded, "defense").gameplay;
    upgraded = allocateStatPoint(upgraded, "speed").gameplay;
    upgraded = addPassive(upgraded, PASSIVE_CATALOG["keen-edge"]);
    upgraded = addPassive(upgraded, PASSIVE_CATALOG["greater-evasion"]);

    const upSnap = computeBuildBalanceSnapshot(upgraded);
    expect(upSnap.expectedMeleeDps).toBeGreaterThan(baseSnap.expectedMeleeDps);
    expect(upSnap.effectiveHp).toBeGreaterThan(baseSnap.effectiveHp);
    expect(upSnap.ttkSlimeSeconds).toBeLessThan(baseSnap.ttkSlimeSeconds);
    expect(upSnap.ttkBossSeconds).toBeLessThan(baseSnap.ttkBossSeconds);
  });

  test("setEquippedAbilityAtSlot and spawnDebugEnemy let the admin sandbox swap loadouts and spawn enemies", () => {
    let state = createInitialGameplayState();
    state = setEquippedAbilityAtSlot(state, 0, ABILITY_CATALOG["ink-brand"]);
    state = setEquippedAbilityAtSlot(
      state,
      1,
      ABILITY_CATALOG["crimson-detonate"],
    );
    state = setEquippedAbilityAtSlot(state, 2, ABILITY_CATALOG["mirror-ward"]);
    expect(state.equippedAbilities.map((a) => a.id)).toEqual([
      "ink-brand",
      "crimson-detonate",
      "mirror-ward",
    ]);

    const beforeCount = state.enemies.length;
    state = spawnDebugEnemy(state, "sprite", { x: 3, y: 0 }, true);
    expect(state.enemies.length).toBe(beforeCount + 1);
    expect(state.enemies[state.enemies.length - 1]?.isAlpha).toBe(true);
  });
});
