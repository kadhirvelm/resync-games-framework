import {
  ENEMY_ARCHETYPES,
  type ItemDefinition,
  type ItemRarity,
} from "../data/regionContent";
import type { ActiveAbilityDefinition } from "./abilities";
import type { GameplayState } from "./gameplayLoop";
import { BASIC_ATTACK_COOLDOWN_SECONDS } from "./gameplayLoop";
import { computePassiveEvasionChance, evaluatePassiveHit } from "./passives";
import { DEFAULT_WANDERER_CONFIG } from "./wandererSimulation";

/** Balance health status for an item or ability against its tier target. */
export type BalanceVerdict = "balanced" | "over-budget" | "under-budget";

/**
 * Reusable blueprint schema for dropping future hand-drawn assets + powers
 * into The Wanderers with automatic animation, effect, and balance wiring.
 */
export interface AssetPowerBlueprint {
  animationProfile: "bounce" | "float" | "heavy" | "spin";
  audioCue?: string;
  id: string;
  name: string;
  rarity: ItemRarity;
  role: "ability" | "companion" | "enemy" | "evolution" | "item" | "passive";
  spriteSrc: string;
  summary: string;
}

/** Scored power-budget breakdown for a world item. */
export interface ItemBudgetReport {
  budgetScore: number;
  id: string;
  name: string;
  rarity: ItemRarity;
  targetMax: number;
  targetMin: number;
  verdict: BalanceVerdict;
}

/** Scored DPS, efficiency, and survivability breakdown for an active ability. */
export interface AbilityBudgetReport {
  dpsPerMana: number;
  effectiveDps: number;
  ehpValue: number;
  id: string;
  name: string;
  powerScore: number;
  verdict: BalanceVerdict;
}

/** Live Time-to-Kill (TTK) and survivability snapshot for the active build. */
export interface BuildBalanceSnapshot {
  effectiveHp: number;
  expectedMeleeDps: number;
  ttkBossSeconds: number;
  ttkSlimeSeconds: number;
  ttkSpriteSeconds: number;
}

const ITEM_BUDGET_BANDS: Record<ItemRarity, { max: number; min: number }> = {
  rare: { max: 95, min: 45 },
  relic: { max: 185, min: 105 },
};

/**
 * Scores an item's stat budget in unified points:
 * - `+1 ATK` = 10 pts
 * - `+1 Max HP` = 1.6 pts
 * - `+0.1 Move Speed` = 6 pts
 * @param item - World item definition
 * @returns Budget score and verdict against its rarity band
 */
export function scoreItemBudget(item: ItemDefinition): ItemBudgetReport {
  const score = Math.round(
    item.attackBonus * 10 +
      item.maxHealthBonus * 1.6 +
      item.moveSpeedBonus * 60,
  );
  const band = ITEM_BUDGET_BANDS[item.rarity];
  let verdict: BalanceVerdict = "balanced";
  if (score < band.min) verdict = "under-budget";
  else if (score > band.max) verdict = "over-budget";

  return {
    budgetScore: score,
    id: item.id,
    name: item.name,
    rarity: item.rarity,
    targetMax: band.max,
    targetMin: band.min,
    verdict,
  };
}

/**
 * Scores an active ability's expected DPS, mana efficiency, and eHP value
 * against a reference player Attack & Max HP.
 * @param ability - Active ability definition
 * @param refAttack - Reference player attack damage (default `12`)
 * @param refMaxHp - Reference player max health (default `100`)
 * @returns Quantitative ability balance breakdown
 */
export function scoreAbilityBudget(
  ability: ActiveAbilityDefinition,
  refAttack = 12,
  refMaxHp = 100,
): AbilityBudgetReport {
  const cd = Math.max(0.5, ability.cooldownSeconds);
  const mana = Math.max(1, ability.manaCost);
  const eff = ability.effect;

  let expectedDamage = 0;
  let ehpValue = 0;
  let utilityBonus = 0;

  switch (eff.kind) {
    case "aoe-burst":
      expectedDamage =
        refAttack * eff.damageScale + refMaxHp * (eff.hpScale ?? 0);
      if (eff.statusEffect) utilityBonus += 15;
      break;
    case "lightning-zap":
      expectedDamage =
        refAttack * eff.damageScale * Math.min(2, eff.maxTargets);
      if (eff.statusEffect) utilityBonus += 12;
      break;
    case "ground-zone": {
      const ticks =
        eff.durationSeconds / Math.max(0.2, eff.tickIntervalSeconds);
      expectedDamage = eff.damagePerTick * ticks * 0.65;
      if (eff.statusEffect) utilityBonus += 15;
      break;
    }
    case "apply-mark":
      expectedDamage =
        refAttack *
        ((eff.damageScale ?? 0) +
          (eff.mark.stacks ?? 1) * eff.mark.damageScalePerStack * 0.6);
      utilityBonus += 12;
      break;
    case "detonate-marks":
      expectedDamage = refAttack * 2.5 * (eff.bonusDamageScale ?? 1);
      ehpValue = (eff.healPerConsumedStack ?? 0) * 3;
      break;
    case "barrier":
      ehpValue = eff.amount + (eff.thornsDamage ?? 0) * 1.5;
      break;
    case "heal":
      ehpValue =
        eff.flatAmount +
        refMaxHp * (eff.percentMaxHp ?? 0) +
        (eff.regenPerSecond ?? 0) * (eff.regenDurationSeconds ?? 0);
      break;
    case "reflect-ward":
      ehpValue = 35 * eff.damageMultiplier;
      utilityBonus += 18;
      break;
    case "fortify":
      ehpValue =
        refMaxHp * eff.damageReductionRatio * 0.6 + (eff.barrierAmount ?? 0);
      break;
    case "parry-stance":
      expectedDamage = refAttack * eff.counterDamageScale;
      ehpValue = 25;
      utilityBonus += eff.manaRefund * 0.6;
      break;
    case "ranged-cast":
      expectedDamage = refAttack * 1.65;
      utilityBonus += eff.modifiers.length * 10;
      break;
    case "melee-cast":
      expectedDamage = refAttack * 1.5;
      utilityBonus += eff.modifiers.length * 10;
      break;
    case "activate-aura":
    case "summon-companion":
    case "buff-companions":
    case "command-companions":
    case "rally-companions":
    case "fuse-companions":
    case "possess-enemy":
      utilityBonus += 55;
      break;
    case "sacrifice-companion":
      expectedDamage = refAttack * eff.damageMultiplier;
      utilityBonus += 35;
      break;
  }

  const effectiveDps = Number((expectedDamage / cd).toFixed(1));
  const dpsPerMana = Number((expectedDamage / mana).toFixed(2));
  const powerScore = Math.round(
    effectiveDps * 4.5 + ehpValue * 1.1 + utilityBonus,
  );

  let verdict: BalanceVerdict = "balanced";
  if (powerScore < 30) verdict = "under-budget";
  else if (powerScore > 135) verdict = "over-budget";

  return {
    dpsPerMana,
    effectiveDps,
    ehpValue: Math.round(ehpValue),
    id: ability.id,
    name: ability.name,
    powerScore,
    verdict,
  };
}

/**
 * Computes live Expected DPS, Effective HP (eHP), and Time-to-Kill (TTK)
 * against Region 1 enemies for the player's current build.
 * @param gameplay - Active gameplay state
 * @returns Live build balance snapshot
 */
export function computeBuildBalanceSnapshot(
  gameplay: GameplayState,
): BuildBalanceSnapshot {
  const passiveEval = evaluatePassiveHit(gameplay.passives, {
    activeStatuses: [],
    bonusMoveSpeed: Math.max(
      0,
      gameplay.stats.moveSpeed -
        DEFAULT_WANDERER_CONFIG.walkSpeedCellsPerSecond,
    ),
    distanceToTarget: 1.5,
    enemyHealth: 50,
    enemyMaxHealth: 100,
    hasMarks: false,
    isFinisherOrHeavy: false,
    playerHealthRatio: 1,
  });

  // 3-hit average multiplier: (1.0 + 1.15 + 1.5) / 3 = 1.217; average CD: (0.40 + 0.38 + 0.62) / 3 = 0.467s
  const avgMult = 1.217 * passiveEval.damageMultiplier;
  const avgInterval = Math.max(
    0.18,
    BASIC_ATTACK_COOLDOWN_SECONDS *
      1.167 *
      gameplay.stats.attackCooldownMultiplier,
  );
  const critChance = Math.min(1, 0.08 + passiveEval.bonusCritChance);
  const critMult = 1.75 + passiveEval.bonusCritMultiplier;
  const critExpectedFactor = 1 + critChance * (critMult - 1);

  const expectedMeleeDps = Number(
    (
      (gameplay.stats.attackDamage * avgMult * critExpectedFactor) /
      avgInterval
    ).toFixed(1),
  );

  // eHP factoring Defense against a reference 16-DMG Sprite hit + passive evasion
  const refHit = 16;
  const mitigatedHit = Math.max(2, refHit - gameplay.stats.defense);
  const defenseMult = refHit / mitigatedHit;
  const evasion = computePassiveEvasionChance(gameplay.passives);
  const effectiveHp = Math.round(
    (gameplay.stats.maxHealth * defenseMult) / Math.max(0.25, 1 - evasion),
  );

  const safeDps = Math.max(1, expectedMeleeDps);
  return {
    effectiveHp,
    expectedMeleeDps,
    ttkBossSeconds: Number(
      (ENEMY_ARCHETYPES["meadow-boss"].maxHealth / safeDps).toFixed(1),
    ),
    ttkSlimeSeconds: Number(
      (ENEMY_ARCHETYPES.slime.maxHealth / safeDps).toFixed(1),
    ),
    ttkSpriteSeconds: Number(
      (ENEMY_ARCHETYPES.sprite.maxHealth / safeDps).toFixed(1),
    ),
  };
}

export {
  computePowerMetricsBreakdown,
  computePowerMetricsSummary,
  type MeasuredPowerMetrics,
  type PowerMetricsBreakdown,
  type PowerMetricsInput,
  type TheoreticalPowerMetrics,
  type TheoreticalTriggerBudgets,
} from "./powerLab/metrics";
