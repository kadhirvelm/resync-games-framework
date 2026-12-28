import { describe, expect, test } from "bun:test";
import {
  ENEMY_ARCHETYPES,
  REGION_FORAGE_SPOTS,
  REGION_ITEMS,
} from "../data/regionContent";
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
  getXpForNextLevel,
  setEquippedAbilityAtSlot,
  spawnDebugEnemy,
} from "../logic/gameplayLoop";
import { PASSIVE_CATALOG } from "../logic/passives";
import { generateSketchWorld, getBiomeElementAt } from "../logic/worldMap";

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

  test("tunes Act 1 (Earth Lv 1–10) -> Act 2 (Frost Lv 10–20) -> Act 3 (Fire Lv 20–30 MAX) XP, HP, damage, and boss progression monotonically", () => {
    const world = generateSketchWorld();
    const state = createInitialGameplayState();
    const stages = ["earth", "frost", "fire"] as const;
    const cumulativeXpToLevel = (targetLevel: number) => {
      let total = 0;
      for (let lv = 1; lv < targetLevel; lv += 1) {
        total += getXpForNextLevel(lv);
      }
      return total;
    };
    expect(cumulativeXpToLevel(10)).toBe(2250);
    expect(cumulativeXpToLevel(20)).toBe(9500);
    expect(cumulativeXpToLevel(30)).toBe(21750);

    const stageStats: Array<{
      avgMobDmg: number;
      avgMobHp: number;
      bossDmg: number;
      bossHp: number;
      bossXp: number;
      preBossXp: number;
    }> = [];
    const itemBudgetByBiome: number[] = [];

    for (const biome of stages) {
      const biomeEnemies = state.enemies.filter(
        (e) => getBiomeElementAt(e.position, world) === biome,
      );
      const mobs = biomeEnemies.filter((e) => !e.isBoss);
      const bosses = biomeEnemies.filter((e) => e.isBoss);
      const forage = REGION_FORAGE_SPOTS.filter(
        (f) => getBiomeElementAt(f.point, world) === biome,
      );

      // Earth & Frost have 1 Alpha elite; Fire has 2 Alpha elites (Phoenix + Fire Elemental)
      expect(mobs.filter((e) => e.isAlpha).length).toBe(
        biome === "fire" ? 2 : 1,
      );
      expect(bosses.length).toBe(1);

      const enemyXp = (e: (typeof state.enemies)[number]) => {
        const arch = ENEMY_ARCHETYPES[e.kind];
        const base =
          e.encounterRewardXp ?? e.construct?.stats.xpReward ?? arch.xpReward;
        return e.isAlpha && e.encounterRewardXp === undefined ? base * 2 : base;
      };
      const enemyDmg = (e: (typeof state.enemies)[number]) => {
        const arch = ENEMY_ARCHETYPES[e.kind];
        return (
          e.construct?.stats.attackDamage ??
          (e.isAlpha ? Math.round(arch.attackDamage * 1.2) : arch.attackDamage)
        );
      };

      const preBossXp =
        mobs.reduce((sum, e) => sum + enemyXp(e), 0) +
        forage.reduce((sum, f) => sum + f.xpAmount, 0);
      const bossXp = bosses.reduce((sum, e) => sum + enemyXp(e), 0);

      // Monotonic average HP & damage progression within each stage: Ring 1 < Ring 2 < Ring 3 < Boss
      const avgOf = (
        list: typeof mobs,
        fn: (e: (typeof mobs)[number]) => number,
      ) => list.reduce((s, e) => s + fn(e), 0) / Math.max(1, list.length);
      const r1 = mobs.filter((e) => e.ring === 1);
      const r2 = mobs.filter((e) => e.ring === 2);
      const r3 = mobs.filter((e) => e.ring === 3);
      expect(avgOf(r1, (e) => e.maxHealth)).toBeLessThan(
        avgOf(r2, (e) => e.maxHealth),
      );
      expect(avgOf(r2, (e) => e.maxHealth)).toBeLessThan(
        avgOf(r3, (e) => e.maxHealth),
      );
      expect(avgOf(r3, (e) => e.maxHealth)).toBeLessThan(
        avgOf(bosses, (e) => e.maxHealth),
      );
      expect(avgOf(r1, enemyDmg)).toBeLessThan(avgOf(r2, enemyDmg));
      expect(avgOf(r2, enemyDmg)).toBeLessThan(avgOf(r3, enemyDmg));
      expect(avgOf(r3, enemyDmg)).toBeLessThan(avgOf(bosses, enemyDmg));

      stageStats.push({
        avgMobDmg: avgOf(mobs, enemyDmg),
        avgMobHp: avgOf(mobs, (e) => e.maxHealth),
        bossDmg: avgOf(bosses, enemyDmg),
        bossHp: avgOf(bosses, (e) => e.maxHealth),
        bossXp,
        preBossXp,
      });

      const biomeItemScore = state.itemPickups
        .filter((p) => getBiomeElementAt(p.point, world) === biome)
        .reduce((sum, p) => sum + scoreItemBudget(p.item).budgetScore, 0);
      itemBudgetByBiome.push(biomeItemScore);
    }

    const [stage1, stage2, stage3] = stageStats;
    expect(stage1).toBeDefined();
    expect(stage2).toBeDefined();
    expect(stage3).toBeDefined();
    if (!stage1 || !stage2 || !stage3) return;

    // Clearing Act 1 pre-boss reaches Lv. 10 (2,250 XP)
    expect(stage1.preBossXp).toBeGreaterThanOrEqual(cumulativeXpToLevel(10));
    // Clearing Act 1 + Act 2 pre-boss reaches Lv. 20 (9,500 XP)
    expect(
      stage1.preBossXp + stage1.bossXp + stage2.preBossXp,
    ).toBeGreaterThanOrEqual(cumulativeXpToLevel(20));
    // Clearing Act 1 + Act 2 + Act 3 pre-boss reaches Lv. 30 MAX (21,750 XP)
    expect(
      stage1.preBossXp +
        stage1.bossXp +
        stage2.preBossXp +
        stage2.bossXp +
        stage3.preBossXp,
    ).toBeGreaterThanOrEqual(cumulativeXpToLevel(30));

    // Strict stage-by-stage power ramp: Stage 1 (Lv 5) < Stage 2 (Lv 10) < Stage 3 (Lv 15)
    expect(stage1.avgMobHp).toBeLessThan(stage2.avgMobHp);
    expect(stage2.avgMobHp).toBeLessThan(stage3.avgMobHp);
    expect(stage1.avgMobDmg).toBeLessThan(stage2.avgMobDmg);
    expect(stage2.avgMobDmg).toBeLessThan(stage3.avgMobDmg);
    expect(stage1.bossHp).toBeLessThan(stage2.bossHp);
    expect(stage2.bossHp).toBeLessThan(stage3.bossHp);
    expect(stage1.bossDmg).toBeLessThan(stage2.bossDmg);
    expect(stage2.bossDmg).toBeLessThan(stage3.bossDmg);

    expect(
      Math.max(...itemBudgetByBiome) - Math.min(...itemBudgetByBiome),
    ).toBeLessThanOrEqual(15);
  });
});
