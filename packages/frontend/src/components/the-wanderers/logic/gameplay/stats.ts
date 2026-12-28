/**
 * @file Pure character stat computation, XP thresholds, and stat-point allocation
 * helpers extracted from `gameplayLoop.ts`.
 */

import {
  type AffinityPath,
  getCharacterVisualStage,
  type ItemDefinition,
} from "../../data/regionContent";
import { type ActiveEvolutionTier, getEvolutionTierSpec } from "../evolutions";
import {
  type ActiveCustomPassive,
  type AllocatedStats,
  type BaseStats,
  type CustomEvolutionChoice,
  type DerivedCharacterStats,
  EMPTY_ALLOCATED_STATS,
  type EvolutionTier,
  type GameplayState,
  type StatAllocationKey,
} from "../gameplayTypes";
import {
  DEFAULT_WANDERER_CONFIG,
  type WandererConfig,
} from "../wandererSimulation";

/** Minimal gameplay state slice required to compute or preview character stats. */
export type StatsCalculationSlice = Pick<
  GameplayState,
  | "activeCustomPassives"
  | "affinityPath"
  | "allocatedStats"
  | "chosenCustomEvolutionId"
  | "collectedItems"
  | "customEvolutions"
  | "level"
> &
  Partial<
    Pick<
      GameplayState,
      | "evolutionFormId"
      | "evolutionTier"
      | "evolutionTier2FormId"
      | "evolutionTier3FormId"
    >
  >;

/**
 * Returns the XP required to advance from `level` to `level + 1`.
 * @param level - Current character level (1-indexed)
 * @returns XP threshold for the next level
 */
export function getXpForNextLevel(level: number): number {
  const safeLevel = Math.max(1, Math.floor(level));
  return 50 + (safeLevel - 1) * 50;
}

/**
 * Computes the 5 root core stats from character level and direct allocations.
 * Everything in combat and boosts scales directly off these 5 stats.
 * @param level - Current character level
 * @param allocatedStats - Direct points in Health / Mana / Defense / Attack / Speed
 * @param baseConfig - Starting wanderer movement/resource defaults
 * @returns Level-and-allocation-scaled base stats
 */
export function computeBaseStats(
  level: number,
  allocatedStats: AllocatedStats = EMPTY_ALLOCATED_STATS,
  baseConfig: WandererConfig = DEFAULT_WANDERER_CONFIG,
): BaseStats {
  const levelsAboveOne = Math.max(0, Math.floor(level) - 1);
  return {
    baseAttack: Math.round(
      12 + levelsAboveOne * 2 + allocatedStats.attack * 2.5,
    ),
    baseDefense: Math.floor(levelsAboveOne * 0.5) + allocatedStats.defense * 2,
    baseManaRegen: baseConfig.manaRegenPerSecond + allocatedStats.mana * 4,
    baseMaxHealth:
      baseConfig.maxHealth + levelsAboveOne * 10 + allocatedStats.health * 12,
    baseMaxMana:
      baseConfig.maxMana + levelsAboveOne * 5 + allocatedStats.mana * 25,
    baseMoveSpeed:
      baseConfig.walkSpeedCellsPerSecond +
      levelsAboveOne * 0.06 +
      allocatedStats.speed * 0.35,
  };
}

/**
 * Computes final character stats from Level, Direct Stat Allocations, fixed Items,
 * and Boost evolution. Boost strength scales off `baseStats`, while items add
 * fixed flat upgrades.
 * @param level - Current character level
 * @param items - Collected fixed-upgrade items
 * @param affinityPath - Chosen wild evolution path (or `null`)
 * @param baseConfig - Base movement/resource config
 * @param allocatedStats - Direct points in Health / Mana / Defense / Attack / Speed
 * @param activeCustomPassives - Active custom passives from content releases
 * @param chosenCustomEvolution - Active custom evolution choice, if any
 * @param evolutionTier - Current evolution tier (`0..3`)
 * @param evolutionFormId - Active evolution form ID
 * @param evolutionTier2FormId - Tier-2 branching form ID
 * @param evolutionTier3FormId - Tier-3 branching form ID
 * @returns Complete derived stats used by combat and rendering
 */
export function computeDerivedStats(
  level: number,
  items: readonly ItemDefinition[],
  affinityPath: AffinityPath | null,
  baseConfig: WandererConfig = DEFAULT_WANDERER_CONFIG,
  allocatedStats: AllocatedStats = EMPTY_ALLOCATED_STATS,
  activeCustomPassives: readonly ActiveCustomPassive[] = [],
  chosenCustomEvolution: CustomEvolutionChoice | null = null,
  evolutionTier?: EvolutionTier,
  evolutionFormId?: string | null,
  evolutionTier2FormId?: string | null,
  evolutionTier3FormId?: string | null,
): DerivedCharacterStats {
  const base = computeBaseStats(level, allocatedStats, baseConfig);
  const stage = getCharacterVisualStage(level);

  let itemAttack = 0;
  let itemMaxHealth = 0;
  let itemMoveSpeed = 0;
  for (const item of items) {
    itemAttack += item.attackBonus;
    itemMaxHealth += item.maxHealthBonus;
    itemMoveSpeed += item.moveSpeedBonus;
  }

  let passiveAttack = 0;
  let passiveDefense = 0;
  let passiveMaxHealth = 0;
  let passiveMoveSpeed = 0;
  for (const passive of activeCustomPassives) {
    const stacks = Math.max(1, passive.stacks);
    const bonuses = passive.statBonuses;
    if (!bonuses) continue;
    passiveAttack += (bonuses.attackBonus ?? 0) * stacks;
    passiveDefense += (bonuses.defenseBonus ?? 0) * stacks;
    passiveMaxHealth += (bonuses.maxHealthBonus ?? 0) * stacks;
    passiveMoveSpeed += (bonuses.moveSpeedBonus ?? 0) * stacks;
  }

  const resolvedTier: EvolutionTier =
    affinityPath === null
      ? 0
      : ((evolutionTier && evolutionTier > 0
          ? evolutionTier
          : 1) as EvolutionTier);
  const activeTier: ActiveEvolutionTier | null =
    affinityPath && resolvedTier > 0
      ? (Math.min(3, Math.max(1, resolvedTier)) as ActiveEvolutionTier)
      : null;
  const tierSpec =
    affinityPath && activeTier
      ? getEvolutionTierSpec(
          affinityPath,
          activeTier,
          evolutionFormId,
          evolutionTier2FormId,
          evolutionTier3FormId,
        )
      : null;

  const affinityScale = tierSpec?.characterScale ?? 1;
  const affinitySpeed = tierSpec?.moveSpeedBonus ?? 0;
  const affinityMaxHealth = tierSpec?.maxHealthBonus ?? 0;
  const affinityDefense = tierSpec?.defenseBonus ?? 0;
  const baseAttackMult = tierSpec?.baseAttackMult ?? 1;
  let attackColor = tierSpec?.color ?? "#334155";

  const evoMults = chosenCustomEvolution?.statMultipliers;
  const evoAttackMult =
    evoMults && typeof evoMults.attack === "number" && evoMults.attack > 0
      ? evoMults.attack
      : 1;
  const evoHealthMult =
    evoMults && typeof evoMults.maxHealth === "number" && evoMults.maxHealth > 0
      ? evoMults.maxHealth
      : 1;
  const evoDefenseMult =
    evoMults && typeof evoMults.defense === "number" && evoMults.defense > 0
      ? evoMults.defense
      : 1;
  const evoSpeedMult =
    evoMults && typeof evoMults.moveSpeed === "number" && evoMults.moveSpeed > 0
      ? evoMults.moveSpeed
      : 1;

  if (chosenCustomEvolution?.accentColor) {
    attackColor = chosenCustomEvolution.accentColor;
  }

  const rawMoveSpeed =
    (base.baseMoveSpeed + itemMoveSpeed + affinitySpeed + passiveMoveSpeed) *
    evoSpeedMult;
  // Soft cap above 7.2 u/s with diminishing returns and a hard ceiling at 8.8 u/s
  const softCappedMoveSpeed =
    rawMoveSpeed > 7.2 ? 7.2 + (rawMoveSpeed - 7.2) * 0.35 : rawMoveSpeed;
  const moveSpeed = Math.min(8.8, softCappedMoveSpeed);
  // Investing in Speed makes both movement and punch tempo noticeably snappier
  const attackCooldownMultiplier = Math.max(
    0.7,
    1 - allocatedStats.speed * 0.05,
  );

  return {
    attackColor,
    attackCooldownMultiplier,
    attackDamage: Math.round(
      (Math.round(base.baseAttack * baseAttackMult) +
        itemAttack +
        passiveAttack) *
        evoAttackMult,
    ),
    base,
    burnDamagePerSecond:
      tierSpec && tierSpec.burnRatio > 0
        ? Math.max(4, Math.round(base.baseAttack * tierSpec.burnRatio))
        : 0,
    characterScale: Number((stage.scaleBonus * affinityScale).toFixed(3)),
    defense: Math.round(
      (base.baseDefense + affinityDefense + passiveDefense) * evoDefenseMult,
    ),
    frostBonusDamage:
      tierSpec && tierSpec.frostRatio > 0
        ? Math.max(3, Math.round(base.baseAttack * tierSpec.frostRatio))
        : 0,
    inkNovaDamage:
      Math.round(base.baseAttack * 1.8) + Math.round(itemAttack * 0.5),
    leechHealPerHit:
      tierSpec && tierSpec.leechRatio > 0
        ? Math.max(
            tierSpec.leechMin,
            Math.round(base.baseAttack * tierSpec.leechRatio),
          )
        : 0,
    manaRegenPerSecond: base.baseManaRegen,
    maxHealth: Math.round(
      (base.baseMaxHealth +
        itemMaxHealth +
        affinityMaxHealth +
        passiveMaxHealth) *
        evoHealthMult,
    ),
    maxMana: base.baseMaxMana,
    moveSpeed,
    visualStage: stage.stage,
    wildsTraits: items.flatMap((item) =>
      item.wildsTrait ? [item.wildsTrait] : [],
    ),
  };
}

/**
 * Resolves the active `CustomEvolutionChoice` selected during this run, if any.
 * @param gameplay - Gameplay state slice containing custom evolution metadata
 * @returns Matched custom evolution choice or `null`
 */
export function getChosenCustomEvolution(
  gameplay: Pick<GameplayState, "chosenCustomEvolutionId" | "customEvolutions">,
): CustomEvolutionChoice | null {
  if (!gameplay.chosenCustomEvolutionId || !gameplay.customEvolutions) {
    return null;
  }
  return (
    gameplay.customEvolutions.find(
      (entry) => entry.contentDefId === gameplay.chosenCustomEvolutionId,
    ) ?? null
  );
}

/**
 * Recomputes `DerivedCharacterStats` from authoritative run state so expired
 * passives and resets can never leak residual stat bonuses.
 * @param gameplay - Gameplay state slice
 * @param baseConfig - Optional wanderer movement/resource defaults
 * @returns Freshly derived character stats
 */
export function recomputeGameplayStats(
  gameplay: StatsCalculationSlice,
  baseConfig: WandererConfig = DEFAULT_WANDERER_CONFIG,
): DerivedCharacterStats {
  return computeDerivedStats(
    gameplay.level,
    gameplay.collectedItems,
    gameplay.affinityPath,
    baseConfig,
    gameplay.allocatedStats,
    gameplay.activeCustomPassives ?? [],
    getChosenCustomEvolution(gameplay),
    gameplay.evolutionTier,
    gameplay.evolutionFormId,
    gameplay.evolutionTier2FormId,
    gameplay.evolutionTier3FormId,
  );
}

/**
 * Sum total points across all 5 core stat allocation buckets.
 * @param allocation - Allocated points per core stat
 * @returns Total allocated stat points
 */
export function sumAllocatedStats(allocation: AllocatedStats): number {
  return (
    allocation.health +
    allocation.mana +
    allocation.defense +
    allocation.attack +
    allocation.speed
  );
}

/**
 * Checks whether a pending stat allocation draft can be committed without
 * spending more points than available or refunding already-committed stats.
 * @param pending - Staged points per core stat
 * @param unspentStatPoints - Current unspent stat point balance
 * @returns True when every value is a non-negative integer and 1..unspent total
 */
function isValidPendingAllocation(
  pending: AllocatedStats,
  unspentStatPoints: number,
): boolean {
  const values = [
    pending.health,
    pending.mana,
    pending.defense,
    pending.attack,
    pending.speed,
  ];
  if (values.some((v) => !Number.isInteger(v) || v < 0)) {
    return false;
  }
  const total = sumAllocatedStats(pending);
  return total > 0 && total <= unspentStatPoints;
}

/**
 * Calculates derived stats for a staged batch of pending stat allocations
 * without mutating gameplay state.
 * @param gameplay - Current gameplay state or HUD snapshot
 * @param pending - Staged points to preview on top of committed allocations
 * @returns Combined allocation, derived stats, total staged points, and HP/MP refills
 */
export function previewStatAllocations(
  gameplay: StatsCalculationSlice,
  pending: AllocatedStats,
) {
  const nextAllocated: AllocatedStats = {
    attack: gameplay.allocatedStats.attack + pending.attack,
    defense: gameplay.allocatedStats.defense + pending.defense,
    health: gameplay.allocatedStats.health + pending.health,
    mana: gameplay.allocatedStats.mana + pending.mana,
    speed: gameplay.allocatedStats.speed + pending.speed,
  };
  const nextStats = computeDerivedStats(
    gameplay.level,
    gameplay.collectedItems,
    gameplay.affinityPath,
    DEFAULT_WANDERER_CONFIG,
    nextAllocated,
    gameplay.activeCustomPassives ?? [],
    getChosenCustomEvolution(gameplay),
    gameplay.evolutionTier,
    gameplay.evolutionFormId,
    gameplay.evolutionTier2FormId,
    gameplay.evolutionTier3FormId,
  );
  return {
    healAmount: pending.health * 12,
    manaAmount: pending.mana * 25,
    nextAllocated,
    nextStats,
    totalPending: sumAllocatedStats(pending),
  };
}

/**
 * Calculates the exact one-point upgrade for the character sheet and the actual spend.
 * @param gameplay - Current gameplay state or HUD snapshot
 * @param stat - Single core stat to preview incrementing by 1
 * @returns Combined allocation and derived stats
 */
export function previewStatPoint(
  gameplay: StatsCalculationSlice,
  stat: StatAllocationKey,
) {
  const { nextAllocated, nextStats } = previewStatAllocations(gameplay, {
    ...EMPTY_ALLOCATED_STATS,
    [stat]: 1,
  });
  return { nextAllocated, nextStats };
}

/**
 * Atomically commits a confirmed batch of stat points on Health, Mana, Defense,
 * Attack, or Speed and recomputes stats immediately. Rejects dead runs, negative
 * entries (no undoing committed stats), or totals exceeding `unspentStatPoints`.
 * @param gameplay - Current gameplay state
 * @param pending - Staged points per core stat to permanently commit
 * @returns Updated gameplay state plus immediate HP/MP refills
 */
export function allocateStatPoints(
  gameplay: GameplayState,
  pending: AllocatedStats,
): { gameplay: GameplayState; healAmount: number; manaAmount: number } {
  if (
    gameplay.runStatus === "dead" ||
    !isValidPendingAllocation(pending, gameplay.unspentStatPoints)
  ) {
    return { gameplay, healAmount: 0, manaAmount: 0 };
  }
  const { healAmount, manaAmount, nextAllocated, nextStats, totalPending } =
    previewStatAllocations(gameplay, pending);
  return {
    gameplay: {
      ...gameplay,
      allocatedStats: nextAllocated,
      stats: nextStats,
      unspentStatPoints: gameplay.unspentStatPoints - totalPending,
    },
    healAmount,
    manaAmount,
  };
}

/**
 * Spends 1 unspent stat point directly on Health, Mana, Defense, Attack, or
 * Speed and recomputes stats immediately. Health heals +12 HP; Mana refills +25 MP.
 * @param gameplay - Current gameplay state
 * @param stat - Core stat to increase
 * @returns Updated gameplay state plus immediate HP/MP refills
 */
export function allocateStatPoint(
  gameplay: GameplayState,
  stat: StatAllocationKey,
): { gameplay: GameplayState; healAmount: number; manaAmount: number } {
  return allocateStatPoints(gameplay, {
    ...EMPTY_ALLOCATED_STATS,
    [stat]: 1,
  });
}
