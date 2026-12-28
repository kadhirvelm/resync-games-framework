import {
  createSeededRng,
  type VisualSetDefinition,
} from "@resync-game-framework/api";
import {
  extractBossVisualKey,
  tagBossVfxOutputs,
} from "../data/bossParticleSet";
import { getEvolutionCompanionVisualSet } from "../data/companionVisualSet";
import { getEnemyVisualSet } from "../data/enemyVisualSet";
import {
  type AffinityPath,
  ENEMY_ARCHETYPES,
  type EnemyArchetype,
  type EnemyPackRole,
  type ForageSpot,
  getCharacterVisualStage,
  type ItemDefinition,
  REGION_BOOST_SPAWNS,
  REGION_BOOSTS,
  REGION_CONSTRUCT_BOSS_SPAWNS,
  REGION_ENEMY_SPAWNS,
  REGION_FORAGE_SPOTS,
} from "../data/regionContent";
import {
  type AbilityEffect,
  type ActiveAbilityDefinition,
  absorbDamageWithBarrier,
  applyPlayerSlow,
  type BluefireCurseConfig,
  EMPTY_BARRIER_STATE,
  EMPTY_DEFENSIVE_STATE,
  type GroundHazard,
  getOrbitShieldPositions,
  getTempBuffBonuses,
  isPointInsideShieldArc,
  type PassiveTriggerDefinition,
  type PlayerBarrierState,
  type PlayerDefensiveState,
  type TriggerCondition,
} from "./abilities";
import {
  AURA_CATALOG,
  type AuraCatalogId,
  type AuraModifier,
  computeAuraPlayerBonuses,
  createAuraInstance,
  stepAuras,
} from "./auras";
import {
  BOSS_INTRO_CUTSCENE_SECONDS,
  findActiveBossIntro,
} from "./bossIntroCutscene";
import {
  BOSS_ATTACK_GEOMETRY,
  BOSS_STARTER_PRESETS,
  type BossConstructBlueprint,
  cloneBossConstruct,
  createAstralArchonFinalBossConstruct,
  createBossWardPylonBlueprint,
  createInitialBossRuntime,
  createMossrootGolemBossConstruct,
  evaluateBossIncomingHit,
  executeBossAttackSlot,
  getActiveBossAttackSlot,
  getActiveBossPhase,
  projectBossPhaseToEnemyConstruct,
  stepBossEncounter,
} from "./bossLab";
import {
  mergeStatuses,
  normalizeDir,
  pickBestTargetAlongAim,
  pushRingEffect,
} from "./combatUtils";
import {
  type CompanionCommandOrder,
  type CompanionRelationKind,
  clampPossessions,
  createPossession,
  evaluateFusionPlan,
  evaluateRebirthBurstHits,
  executeSacrificeBurst,
} from "./companionRelations";
import {
  applyBuffToCompanion,
  applyDamageToCompanion,
  BASE_MAX_COMPANIONS,
  COMPANION_ARCHETYPES,
  type CompanionArchetypeId,
  type CompanionBuff,
  type CompanionInstance,
  type CompanionModifier,
  composeCompanionConfig,
  computeMaxCompanions,
  createCompanionInstance,
  createFusedCompanion,
  getCompanionFormationAnchor,
  hydrateCompanionRelations,
  type PackFormation,
  stepCompanions,
} from "./companions";
import {
  type AbilityChargeState,
  applyCooldownRefund,
  type CooldownRefundEvent,
  type CooldownRefundRule,
  consumeAbilityCharge,
  refundAbilityCharges,
  stepAbilityCharges,
} from "./cooldownLoops";
import { getCoopScalingProfile } from "./coopMultiplayer";
import {
  cloneEnemyConstruct,
  createInitialBehaviorRuntime,
  createSplitChildBlueprint,
  createSwarmerMinionBlueprint,
  ENEMY_STARTER_PRESETS,
  type EnemyAllySupportPulse,
  type EnemyConstructBlueprint,
  evaluateIncomingDamageTraits,
  executeEnemyPowerSlot,
  pointToSegmentDistance,
  resolveEnemyBodyShape,
  stepEnemyConstructBehavior,
} from "./enemyLab";
import {
  applyBriarGuillotineNearbyKillRefresh,
  applyEvolutionMovementEvents,
  castEvolutionAbility,
  detonateFrostPylonsAlongDash,
  MAX_MYCELIUM_CASCADES_PER_TICK,
  queueMyceliumCorpseCascade,
  stepEvolutionRuntime,
} from "./evolutionRuntime";
import type { EvolutionVersus } from "./evolutionSkills";
import {
  type ActiveEvolutionTier,
  buildClassAbilityForEvolution,
  buildClassMovementAbilityForEvolution,
  buildEvolutionAbilityById,
  buildEvolutionMovementAbilityById,
  EVOLUTION_CLASS_CATALOG,
  type EvolutionClassAbilitySpec,
  type EvolutionMovementSpec,
  type EvolutionTierSpec,
  getEvolutionBranchOptions,
  getEvolutionTierSpec,
  getNextEvolutionMilestoneLevel,
  getUnlockedEvolutionTierForLevel,
  hasUnpickedEvolutionMilestone,
} from "./evolutions";
import {
  type ActiveAttackEffect,
  type ActiveCustomPassive,
  ALPHA_DEATH_DURATION_SECONDS,
  type AllocatedStats,
  ATTACK_BUFFER_SECONDS,
  BASIC_ATTACK_COOLDOWN_SECONDS,
  BASIC_ATTACK_HALF_ANGLE_RAD,
  BASIC_ATTACK_RANGE,
  type BaseStats,
  type BluefireCurseState,
  BOSS_DEATH_DURATION_SECONDS,
  BOSS_DEATH_HITSTOP_SECONDS,
  CLASS_ABILITY_SLOT_INDEX,
  COMBAT_SHARD_COLLECT_RADIUS,
  COMBAT_SHARD_HIT_MANA,
  COMBAT_SHARD_KILL_MANA,
  COMBAT_SHARD_LIFETIME_SECONDS,
  COMBAT_SHARD_MAGNET_RADIUS,
  COMBO_FINISHER_COOLDOWN_SECONDS,
  COMBO_WINDOW_SECONDS,
  type CollectedItemDefinition,
  type CombatShard,
  type CustomBossEncounterSpawn,
  type CustomBossPhaseRuntime,
  type CustomCompanionSpawn,
  type CustomEnemyDropEntry,
  type CustomEnemySpawn,
  type CustomEvolutionChoice,
  type CustomPassiveGrant,
  type CustomPassiveStatBonuses,
  type CustomTerrainLayerRuntime,
  type CustomTerrainTiling,
  type CustomWorldPropRuntime,
  DASH_STRIKE_RANGE,
  DASH_STRIKE_WINDOW_SECONDS,
  type DerivedCharacterStats,
  type DiscoveryToast,
  type DyingEnemy,
  EMPTY_ALLOCATED_STATS,
  ENEMY_DEATH_DURATION_SECONDS,
  ENEMY_DEATH_HITSTOP_SECONDS,
  ENEMY_HIT_FLASH_SECONDS,
  type EnemyInstance,
  type EnemyProjectile,
  EVOLUTION_MILESTONE_LEVELS,
  EVOLUTION_MODAL_KEY_CODE,
  EVOLUTION_MODAL_KEY_LABEL,
  type EvolutionTier,
  enemyImpactMaterial,
  type FloatingText,
  findClassAbilitySlot,
  type GameplayEvent,
  type GameplayState,
  type GameplayStepResult,
  getHotbarSlotForEvolutionTier,
  getHotbarSlotUnlockLevel,
  getUnlockedHotbarSlots,
  HOTBAR_SLOT_INDICES,
  HOTBAR_SLOT_LABELS,
  HOTBAR_SLOT_UNLOCK_LEVEL,
  HOTBAR_SLOT_UNLOCK_TIER,
  type HotbarSlotIndex,
  INK_NOVA_COOLDOWN_SECONDS,
  INK_NOVA_MANA_COST,
  INK_NOVA_RADIUS,
  type ItemPickupEffects,
  isClassAbility,
  isHotbarSlotUnlocked,
  isRunControllable,
  isWeaponHotbarSlot,
  MAX_CHARACTER_LEVEL,
  NOVA_BUFFER_SECONDS,
  PERFECT_DODGE_COOLDOWN_SECONDS,
  PERFECT_DODGE_DAMAGE_MULTIPLIER,
  PERFECT_DODGE_EMPOWER_SECONDS,
  PERFECT_DODGE_HITSTOP_SECONDS,
  PERFECT_DODGE_MANA_REFUND,
  PLAYER_HURT_FLASH_SECONDS,
  PLAYER_HURT_HITSTOP_SECONDS,
  type PropPlacementSafetyIssue,
  type PropPlacementSafetyResult,
  type PropRepeatPolicy,
  type RunStats,
  type RunStatus,
  STAT_POINTS_PER_LEVEL,
  type StatAllocationKey,
  type ToastTarget,
  WEAPON_HOTBAR_SLOT_INDICES,
  type WorldBoostPickup,
  type WorldEvolutionGemPickup,
  type WorldItemPickup,
  type WorldLootPickup,
} from "./gameplayTypes";
import { createEmptyBackpack, getBackpackState } from "./inventory/runtime";
import {
  applyMarkToList,
  detonateMarksOnList,
  type EnemyMarkKind,
  isWithinMarkRadius,
  stepEnemyMarks,
} from "./marks";
import {
  applyChargeToMeleeSpec,
  BASE_MELEE_SKILL_SPEC,
  CONFUSION_BUILDUP_THRESHOLD,
  clampSignedKnockbackDistance,
  composeMeleeSpec,
  computeMeleeStrikeOffsets,
  evaluateWeaponSignatureHit,
  isTargetInWeaponHitVolume,
  MAX_BURN_STACKS,
  MAX_POISON_STACKS,
  MELEE_WEAPON_CATALOG,
  type MeleeModifier,
  type MeleeSkillSpec,
  type MeleeStatusApplication,
  type MeleeStatusEffectId,
  type PendingMeleeStrike,
  rollCriticalHit,
} from "./meleeSkills";
import { stepNpcs } from "./npc/runtime";
import {
  computePassiveEvasionChance,
  evaluatePassiveHit,
  type PassiveDefinition,
} from "./passives";
import {
  createInitialCompanionRelationState,
  stepCompanionRelations,
} from "./powerLab/companions/runtime";
import {
  createInitialPowerLabRuntime,
  createTickActivationBudgets,
} from "./powerLab/dispatcher";
import { prepareFieldShots } from "./powerLab/integration/fieldShots";
import {
  findFirstWallHit,
  hasLineOfSight,
  type WallSegment,
} from "./powerLab/projectiles/sweptCollision";
import {
  executeRecipeCast,
  stepPowerLabTick,
} from "./powerLab/simulationAdapter";
import { evaluateEnemyControlDecision } from "./powerLab/statuses/aiControl";
import type {
  PowerLabRuntimeState,
  WanderersDomainEvent,
  WorldCollisionAdapter,
} from "./powerLab/types";
import {
  applyChargeToSpec,
  BASE_RANGED_ATTACK_SPEC,
  composeRangedSpec,
  type PlayerProjectile,
  type ProjectileModifier,
  pushBouldersWithCragRoll,
  RANGED_WEAPON_CATALOG,
  type RangedAttackSpec,
  recallPlayerProjectiles,
  resolveBoulderBarrierCollision,
  spawnRangedProjectiles,
  stepPlayerProjectiles,
} from "./rangedProjectiles";
import {
  doesSegmentCrossCitadelInward,
  stepObeliskForm,
  stepRuneCitadels,
} from "./runeCitadel";
import type { WandererState } from "./wandererSimulation";
import {
  DEFAULT_WANDERER_CONFIG,
  type GridPoint,
  type WandererConfig,
} from "./wandererSimulation";
import {
  applyMovementGemsToAbility,
  computeDefenseScaledBarrier,
  computeScaledCooldownSeconds,
  createInitialWeaponArsenal,
  getEquippedWeaponDefenseBonus,
} from "./weaponGems";
import { createWildsInitialLootPickups, rollWildsSpoils } from "./wildsLoot";
import {
  damageAfterArmor,
  dealWildsEnemies,
  dealWildsRewards,
  enemyKillXp,
  relicDamageMultiplier,
  rollWildsCombatGearDrops,
  tuneWildsBoss,
} from "./wildsRun";
import {
  getRoomAtPoint,
  isPointInWildsSafeZone,
  resolveWorldPosition,
  type WorldMapData,
} from "./worldMap";

export {
  type ActiveAttackEffect,
  type ActiveCustomPassive,
  type ActiveEvolutionTier,
  ALPHA_DEATH_DURATION_SECONDS,
  type AllocatedStats,
  ATTACK_BUFFER_SECONDS,
  BASIC_ATTACK_COOLDOWN_SECONDS,
  BASIC_ATTACK_HALF_ANGLE_RAD,
  BASIC_ATTACK_RANGE,
  type BaseStats,
  BOSS_DEATH_DURATION_SECONDS,
  BOSS_DEATH_HITSTOP_SECONDS,
  buildClassAbilityForEvolution,
  buildClassMovementAbilityForEvolution,
  buildEvolutionAbilityById,
  buildEvolutionMovementAbilityById,
  CLASS_ABILITY_SLOT_INDEX,
  COMBAT_SHARD_COLLECT_RADIUS,
  COMBAT_SHARD_HIT_MANA,
  COMBAT_SHARD_KILL_MANA,
  COMBAT_SHARD_LIFETIME_SECONDS,
  COMBAT_SHARD_MAGNET_RADIUS,
  COMBO_FINISHER_COOLDOWN_SECONDS,
  COMBO_WINDOW_SECONDS,
  type CollectedItemDefinition,
  type CombatShard,
  type CustomBossEncounterSpawn,
  type CustomBossPhaseRuntime,
  type CustomCompanionSpawn,
  type CustomEnemyDropEntry,
  type CustomEnemySpawn,
  type CustomEvolutionChoice,
  type CustomPassiveGrant,
  type CustomPassiveStatBonuses,
  type CustomTerrainLayerRuntime,
  type CustomTerrainTiling,
  type CustomWorldPropRuntime,
  DASH_STRIKE_RANGE,
  DASH_STRIKE_WINDOW_SECONDS,
  type DerivedCharacterStats,
  type DiscoveryToast,
  type DyingEnemy,
  EMPTY_ALLOCATED_STATS,
  ENEMY_DEATH_DURATION_SECONDS,
  ENEMY_DEATH_HITSTOP_SECONDS,
  ENEMY_HIT_FLASH_SECONDS,
  type EnemyInstance,
  type EnemyProjectile,
  EVOLUTION_CLASS_CATALOG,
  EVOLUTION_MILESTONE_LEVELS,
  EVOLUTION_MODAL_KEY_CODE,
  EVOLUTION_MODAL_KEY_LABEL,
  type EvolutionClassAbilitySpec,
  type EvolutionMovementSpec,
  type EvolutionTier,
  type EvolutionTierSpec,
  type FloatingText,
  findClassAbilitySlot,
  type GameplayEvent,
  type GameplayState,
  type GameplayStepResult,
  getEvolutionTierSpec,
  getHotbarSlotForEvolutionTier,
  getHotbarSlotUnlockLevel,
  getNextEvolutionMilestoneLevel,
  getUnlockedEvolutionTierForLevel,
  getUnlockedHotbarSlots,
  HOTBAR_SLOT_INDICES,
  HOTBAR_SLOT_LABELS,
  HOTBAR_SLOT_UNLOCK_LEVEL,
  HOTBAR_SLOT_UNLOCK_TIER,
  type HotbarSlotIndex,
  hasUnpickedEvolutionMilestone,
  INK_NOVA_COOLDOWN_SECONDS,
  INK_NOVA_MANA_COST,
  INK_NOVA_RADIUS,
  type ItemPickupEffects,
  isClassAbility,
  isHotbarSlotUnlocked,
  isRunControllable,
  isWeaponHotbarSlot,
  MAX_CHARACTER_LEVEL,
  NOVA_BUFFER_SECONDS,
  PERFECT_DODGE_COOLDOWN_SECONDS,
  PERFECT_DODGE_DAMAGE_MULTIPLIER,
  PERFECT_DODGE_EMPOWER_SECONDS,
  PERFECT_DODGE_HITSTOP_SECONDS,
  PERFECT_DODGE_MANA_REFUND,
  PLAYER_HURT_FLASH_SECONDS,
  PLAYER_HURT_HITSTOP_SECONDS,
  type PropPlacementSafetyIssue,
  type PropPlacementSafetyResult,
  type PropRepeatPolicy,
  type RunStats,
  type RunStatus,
  STAT_POINTS_PER_LEVEL,
  type StatAllocationKey,
  type ToastTarget,
  WEAPON_HOTBAR_SLOT_INDICES,
  type WorldBoostPickup,
  type WorldEvolutionGemPickup,
  type WorldItemPickup,
};

const PUNCH_CORRIDOR_HALF_WIDTH = 0.54;
const HEAVY_PUNCH_CORRIDOR_HALF_WIDTH = 0.72;
const LIGHT_HIT_HITSTOP_SECONDS = 0.032;
const HEAVY_HIT_HITSTOP_SECONDS = 0.052;
const LIGHT_HIT_SHAKE_SECONDS = 0.09;
const LIGHT_HIT_SHAKE_INTENSITY = 2.6;
const HEAVY_HIT_SHAKE_SECONDS = 0.14;
const HEAVY_HIT_SHAKE_INTENSITY = 4.6;
const PLAYER_HIT_INVULN_SECONDS = 0.65;
const PLAYER_HURT_SHAKE_SECONDS = 0.26;
const PLAYER_HURT_SHAKE_INTENSITY = 9;
const PICKUP_RADIUS = 1.05;
export const LEVEL_UP_HEAL_AMOUNT = 25;
const ENEMY_DEATH_SHAKE_SECONDS = 0.18;
const ENEMY_DEATH_SHAKE_INTENSITY = 6;
const BOSS_DEATH_SHAKE_SECONDS = 0.42;
const BOSS_DEATH_SHAKE_INTENSITY = 14;
const ENEMY_DEATH_KNOCKBACK_SPEED = 3.2;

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
 */
function getChosenCustomEvolution(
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
 */
function recomputeGameplayStats(
  gameplay: Pick<
    GameplayState,
    | "activeCustomPassives"
    | "affinityPath"
    | "allocatedStats"
    | "chosenCustomEvolutionId"
    | "collectedItems"
    | "customEvolutions"
    | "level"
  > & {
    evolutionFormId?: string | null;
    evolutionTier?: EvolutionTier;
    evolutionTier2FormId?: string | null;
    evolutionTier3FormId?: string | null;
  },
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

/** World item pickup extended to optionally unlock & equip an authored active ability. */
export interface GameplayAbilityUnlockPickup extends WorldItemPickup {
  /** Optional preferred hotbar slot (`0..3`); falls back to first open slot or slot `3`. */
  preferredSlot?: HotbarSlotIndex;
  /** Custom active ability unlocked and equipped when walked over. */
  unlockAbility?: ActiveAbilityDefinition;
}

/** Optional art-only override applied to matching abilities without changing mechanics. */
export interface AbilityVisualOverride {
  contentDefId?: string;
  iconUrl?: string;
  visualSet?: VisualSetDefinition;
}

/** Optional release hydration overlay applied by `createInitialGameplayState`. */
export interface WanderersReleaseOverlay {
  /** Art-only ability overrides keyed by target ability id or `contentDefId`. */
  abilityOverrides?: Record<string, AbilityVisualOverride>;
  /** Additional boost shrines injected by the active release. */
  boostPickups?: WorldBoostPickup[];
  /** Custom boss encounters hydrated into the world by `encounterAdapters`. */
  customBossEncounters?: CustomBossEncounterSpawn[];
  /** Custom companion spawn descriptors injected by the active release. */
  customCompanionSpawns?: CustomCompanionSpawn[];
  /** Custom enemy/elite spawns hydrated into the world by `encounterAdapters`. */
  customEnemySpawns?: CustomEnemySpawn[];
  /** Custom evolution choices registered by the active release. */
  customEvolutions?: CustomEvolutionChoice[];
  /** Custom passive/aura grants registered by the active release. */
  customPassives?: CustomPassiveGrant[];
  /** Custom world props (obstacles, shrines, NPCs, lore markers) from the active release. */
  customProps?: CustomWorldPropRuntime[];
  /** Custom terrain layers from the active release. */
  customTerrainLayers?: CustomTerrainLayerRuntime[];
  /** Additional item or ability-unlock pedestals injected by the active release. */
  itemPickups?: GameplayAbilityUnlockPickup[];
  /** Art-only player character skin visual set (never mutates combat stats). */
  playerVisualSet?: VisualSetDefinition;
  /** Active release identifier metadata. */
  releaseId?: string;
}

/**
 * Returns `true` when defeating `enemy` should end the run with region victory.
 * - Built-in Meadow Golem (`isBoss && !bossConstruct && victoryPolicy === undefined`): `true`.
 * - Custom bosses with `victoryPolicy === "region-victory"`: `true`.
 * - Custom bosses with `victoryPolicy === "encounter-reward"`: `false`.
 * - Boss Lab sandbox constructs (`bossConstruct && victoryPolicy === undefined`): `false`.
 *
 * @param enemy - Enemy instance to evaluate
 * @returns `true` if defeating this boss triggers region victory
 */
export function isRegionVictoryBoss(
  enemy: Pick<EnemyInstance, "bossConstruct" | "isBoss" | "victoryPolicy">,
): boolean {
  if (!enemy.isBoss) return false;
  if (enemy.victoryPolicy === "encounter-reward") return false;
  if (enemy.victoryPolicy === "region-victory") return true;
  return !enemy.bossConstruct;
}

/**
 * Duration (in seconds) of a zone-sealed boss's full entrance cutscene (camera pan-in,
 * roar animation with title slam, and pan-out). Bosses remain untouchable and nearby
 * players are protected & locked while this plays.
 */
export const BOSS_REVEAL_DURATION_SECONDS = BOSS_INTRO_CUTSCENE_SECONDS;

/**
 * Returns `true` while a boss is sealed inside its arena zone waiting for the
 * player to wander inside and awaken it. Damaged or already-telegraphing bosses
 * (including debug/test setups) are never treated as dormant.
 * @param enemy - Enemy instance to inspect
 * @returns `true` if the boss is dormant inside its arena zone
 */
export function isBossDormant(
  enemy: Pick<
    EnemyInstance,
    | "bossActivated"
    | "bossZoneRadius"
    | "health"
    | "isBoss"
    | "maxHealth"
    | "telegraphRemainingSeconds"
  >,
): boolean {
  if (!enemy.isBoss) return false;
  if (!enemy.bossZoneRadius || enemy.bossZoneRadius <= 0) return false;
  if (enemy.bossActivated) return false;
  if (enemy.health < enemy.maxHealth) return false;
  if (enemy.telegraphRemainingSeconds > 0) return false;
  return true;
}

/**
 * Records a defeated boss outcome: appends `encounterId` to `defeatedEncounterIds`
 * once, awards an encounter-reward toast without ending the run when
 * `victoryPolicy === "encounter-reward"`, and sets `bossDefeated = true` only
 * for region-victory bosses (including the built-in Meadow Golem).
 */
export function recordDefeatedBossOutcome(
  enemy: EnemyInstance,
  defeatedEncounterIds: string[],
  alreadyBossDefeated: boolean,
): {
  alreadyAwardedEncounter: boolean;
  bossDefeated: boolean;
  toast: DiscoveryToast | null;
} {
  let bossDefeated = alreadyBossDefeated;
  let toast: DiscoveryToast | null = null;
  let alreadyAwardedEncounter = false;
  if (!enemy.isBoss) {
    return { alreadyAwardedEncounter, bossDefeated, toast };
  }
  const regionVictory = isRegionVictoryBoss(enemy);
  if (enemy.encounterId) {
    if (defeatedEncounterIds.includes(enemy.encounterId)) {
      alreadyAwardedEncounter = true;
    } else {
      defeatedEncounterIds.push(enemy.encounterId);
      if (!regionVictory) {
        let body = enemy.encounterRewardId
          ? `Defeated ${enemy.name} and claimed ${enemy.encounterRewardId}!`
          : `Defeated ${enemy.name} and claimed the encounter reward!`;
        let title = `${enemy.name} Defeated!`;
        if (enemy.encounterId === "boss-meadow-golem") {
          body =
            "The ascending stairs are unsealed — climb higher to Floor 2 · Frostspire Reach (Lv. 10–20)!";
          title = `${enemy.name} Defeated · Floor 2 Stairs Unsealed!`;
        } else if (enemy.encounterId === "boss-frost-colossus") {
          body =
            "The ascending stairs are unsealed — climb higher to Floor 3 · Ember Caldera (Lv. 20–30)!";
          title = `${enemy.name} Defeated · Floor 3 Stairs Unsealed!`;
        } else if (enemy.encounterId === "boss-ember-wyrm") {
          body =
            "The Summit stairs are unsealed — climb to Floor 4 · Astral Threshold and face the Astral Archon!";
          title = `${enemy.name} Defeated · Summit Stairs Unsealed!`;
        }
        toast = {
          accentColor: enemy.bossConstruct?.accentColor ?? "#22c55e",
          body,
          remainingSeconds: 6,
          title,
        };
      }
    }
  }
  if (regionVictory && !bossDefeated) {
    bossDefeated = true;
    const isBuiltInGolem = !enemy.bossConstruct && enemy.kind === "meadow-boss";
    toast = {
      accentColor: "#22c55e",
      body: isBuiltInGolem
        ? "You felled the Mossroot Golem and cleared Floor 1 of the Tower!"
        : `You felled ${enemy.name} and ascended to the Tower Summit! Climb the final stairs to the Return Gate.`,
      remainingSeconds: 6,
      title: "Tower Summit Conquered!",
    };
  }
  return { alreadyAwardedEncounter, bossDefeated, toast };
}

/**
 * Evaluates authored `bossPhases` HP thresholds strictly ONCE per phase,
 * emitting a floating banner and toast when a boss crosses into a new phase.
 */
function stepCustomBossPhases(
  enemy: EnemyInstance,
  currentHealth: number,
  floatingTexts: FloatingText[],
  nextIdRef: { value: number },
): {
  bannerToast: DiscoveryToast | null;
  triggeredPhaseIds: string[];
} {
  const existing = enemy.triggeredPhaseIds ? [...enemy.triggeredPhaseIds] : [];
  if (!enemy.bossPhases || enemy.bossPhases.length === 0) {
    return { bannerToast: null, triggeredPhaseIds: existing };
  }
  const hpRatio = currentHealth / Math.max(1, enemy.maxHealth);
  let bannerToast: DiscoveryToast | null = null;
  const ordered = [...enemy.bossPhases].sort(
    (a, b) => b.hpThresholdRatio - a.hpThresholdRatio,
  );
  for (const phase of ordered) {
    if (phase.hpThresholdRatio >= 1) continue;
    if (hpRatio > phase.hpThresholdRatio) continue;
    if (existing.includes(phase.id)) continue;
    existing.push(phase.id);
    pushFloatingText(
      floatingTexts,
      nextIdRef,
      { x: enemy.position.x, y: enemy.position.y + 0.85 },
      phase.name.toUpperCase(),
      enemy.bossConstruct?.accentColor ?? "#f59e0b",
      "heavy",
    );
    bannerToast = {
      accentColor: enemy.bossConstruct?.accentColor ?? "#f59e0b",
      body: `${enemy.name} entered ${phase.name}!`,
      remainingSeconds: 3.2,
      title: `${enemy.name} · ${phase.name}`,
    };
  }
  return { bannerToast, triggeredPhaseIds: existing };
}

function isAbilityUnlockPickup(
  pickup: WorldItemPickup,
): pickup is GameplayAbilityUnlockPickup {
  return (
    "unlockAbility" in pickup &&
    typeof (pickup as GameplayAbilityUnlockPickup).unlockAbility === "object" &&
    (pickup as GameplayAbilityUnlockPickup).unlockAbility !== null
  );
}

/**
 * Picks the destination unlocked hotbar slot when unlocking an authored ability.
 * Prefers `preferredSlot` if unlocked and empty, otherwise the first empty
 * unlocked slot, and falls back to the last unlocked slot when all unlocked
 * slots are occupied.
 */
function pickUnlockHotbarSlot(
  gameplay: GameplayState,
  abilityId: string,
  preferredSlot?: HotbarSlotIndex,
): HotbarSlotIndex {
  const unlockedSlots = getUnlockedHotbarSlots(gameplay);
  for (const idx of unlockedSlots) {
    if (getEquippedAbilityInSlot(gameplay, idx)?.id === abilityId) {
      return idx;
    }
  }
  if (
    preferredSlot !== undefined &&
    unlockedSlots.includes(preferredSlot) &&
    !getEquippedAbilityInSlot(gameplay, preferredSlot)
  ) {
    return preferredSlot;
  }
  const order: HotbarSlotIndex[] = [1, 2, 3, 0].filter(
    (idx): idx is HotbarSlotIndex =>
      unlockedSlots.includes(idx as HotbarSlotIndex),
  );
  for (const idx of order) {
    if (!getEquippedAbilityInSlot(gameplay, idx)) {
      return idx;
    }
  }
  return unlockedSlots[unlockedSlots.length - 1] ?? 0;
}

/** Maximum distance (in world units) a pack callout propagates to alert living packmates. */
const PACK_ALERT_CALLOUT_RADIUS = 14.5;

/**
 * Returns a role-staggered opening attack cooldown so members of a coordinated
 * pack do not fire overlapping frame-1 telegraphs simultaneously.
 * @param role - Optional tactical role inside an enemy pack
 * @returns Opening attack cooldown in seconds
 */
function resolveInitialPackCooldown(role?: EnemyPackRole): number {
  switch (role) {
    case "frontline":
      return 0.45;
    case "leader":
      return 0.55;
    case "flanker":
      return 0.75;
    case "backline":
      return 1.0;
    case "support":
      return 1.15;
    default:
      return 0.55;
  }
}

/**
 * Identifies living enemies whose coordinated pack (`packId`) has been alerted
 * by an aggroed or damaged packmate within `PACK_ALERT_CALLOUT_RADIUS`.
 * @param enemies - Current living enemies in the simulation tick
 * @param livingPartyPositions - Active player positions (solo or co-op)
 * @param world - Optional world layout for Sanctum Safe Zone checks
 * @returns Set of enemy IDs alerted by their pack
 */
function computePackAlertedEnemyIds(
  enemies: readonly EnemyInstance[],
  livingPartyPositions: readonly GridPoint[],
  walls?: readonly WallSegment[],
): Set<string> {
  const alertedPackOrigins = new Map<string, GridPoint[]>();
  for (const enemy of enemies) {
    if (enemy.health <= 0 || enemy.isBoss || !enemy.packId) continue;
    const enemyOutsideSafe = !isPointInWildsSafeZone(enemy.homePoint);
    const validTargets = enemyOutsideSafe
      ? livingPartyPositions.filter(
          (pt) =>
            !isPointInWildsSafeZone(pt) &&
            hasLineOfSight(enemy.position, pt, walls),
        )
      : livingPartyPositions.filter((pt) =>
          hasLineOfSight(enemy.position, pt, walls),
        );
    if (validTargets.length === 0) continue;

    let nearestDist = Number.POSITIVE_INFINITY;
    for (const target of validTargets) {
      const d = Math.hypot(
        target.x - enemy.position.x,
        target.y - enemy.position.y,
      );
      if (d < nearestDist) nearestDist = d;
    }

    const aggroRadius = enemy.construct
      ? enemy.construct.stats.aggroRadius
      : ENEMY_ARCHETYPES[enemy.kind].aggroRadius;
    const isCaller =
      Boolean(enemy.behaviorState?.isAggroed) ||
      enemy.telegraphRemainingSeconds > 0 ||
      enemy.hitFlashSeconds > 0 ||
      nearestDist <= aggroRadius;
    if (!isCaller) continue;

    const origins = alertedPackOrigins.get(enemy.packId) ?? [];
    origins.push(enemy.position);
    alertedPackOrigins.set(enemy.packId, origins);
  }

  const alertedIds = new Set<string>();
  if (alertedPackOrigins.size === 0) return alertedIds;

  for (const enemy of enemies) {
    if (enemy.health <= 0 || enemy.isBoss || !enemy.packId) continue;
    const origins = alertedPackOrigins.get(enemy.packId);
    if (!origins) continue;
    const withinCallout = origins.some(
      (origin) =>
        Math.hypot(origin.x - enemy.position.x, origin.y - enemy.position.y) <=
          PACK_ALERT_CALLOUT_RADIUS &&
        hasLineOfSight(origin, enemy.position, walls),
    );
    if (withinCallout) {
      alertedIds.add(enemy.id);
    }
  }
  return alertedIds;
}

/**
 * Creates a fresh run gameplay state with all curated region enemies, items,
 * wild boosts, and lore spots placed at their static coordinates.
 * @param baseConfig - Starting wanderer config
 * @param partySize - Active party size for co-op HP scaling (default `1`)
 * @param releaseOverlay - Optional published content release overlay; omitted/`null` keeps built-ins untouched
 * @returns Initialized level-1 gameplay state
 */
export function createInitialGameplayState(
  baseConfig: WandererConfig = DEFAULT_WANDERER_CONFIG,
  partySize = 1,
  releaseOverlay?: WanderersReleaseOverlay | null,
  seed?: number,
): GameplayState {
  const coopScale = getCoopScalingProfile(partySize);
  const wildsSeed = seed ?? Math.floor(Math.random() * 0x100000000);
  const initialLootRng = createSeededRng(wildsSeed);
  const rewards = dealWildsRewards(
    createSeededRng(wildsSeed ^ 0x45ad),
    partySize,
  );
  const spawns = dealWildsEnemies(createSeededRng(wildsSeed ^ 0xe137));
  const enemies: EnemyInstance[] = [];
  for (const [idx, spawn] of REGION_ENEMY_SPAWNS.entries()) {
    const arch = ENEMY_ARCHETYPES[spawn.kind];
    const isAlpha = Boolean(spawn.isAlpha);
    const alphaHpMult = spawn.kind === "sprite" ? 5.0 : 1.75;
    const baseHp = isAlpha
      ? Math.round(arch.maxHealth * alphaHpMult)
      : arch.maxHealth;
    const hpMult = arch.isBoss
      ? coopScale.bossHealthMultiplier
      : coopScale.mobHealthMultiplier;
    const maxHealth = Math.round(baseHp * hpMult);
    const bossZoneRadius = arch.isBoss ? (spawn.arenaRadius ?? 5.5) : undefined;
    const baseXp =
      spawn.xpRewardOverride !== undefined
        ? Math.max(1, Math.round(spawn.xpRewardOverride))
        : arch.xpReward;
    const totalSpawnXp = baseXp * (isAlpha ? 2 : 1);
    const visualSet = getEnemyVisualSet(
      spawn.visualSetKey ?? (spawn.kind === "slime" ? "moss-slime" : undefined),
    );
    enemies.push({
      attackCooldownSeconds: resolveInitialPackCooldown(spawn.packRole),
      bleedDamagePerSecond: 0,
      bleedRemainingSeconds: 0,
      bleedTickAccumulator: 0,
      ...(bossZoneRadius !== undefined
        ? {
            bossActivated: false,
            bossRevealSeconds: 0,
            bossZoneRadius,
            triggerRadius: bossZoneRadius,
          }
        : {}),
      burnDamagePerSecond: 0,
      burnRemainingSeconds: 0,
      burnTickAccumulator: 0,
      chillRemainingSeconds: 0,
      confusionBuildup: 0,
      confusionRemainingSeconds: 0,
      ...(spawn.encounterId ? { encounterId: spawn.encounterId } : {}),
      ...(spawn.encounterRewardId
        ? { encounterRewardId: spawn.encounterRewardId }
        : {}),
      ...(spawn.xpRewardOverride !== undefined
        ? { encounterRewardXp: totalSpawnXp }
        : {}),
      facing: idx % 2 === 0 ? 1 : -1,
      health: maxHealth,
      hitFlashSeconds: 0,
      hitRecoilDir: { x: 0, y: 0 },
      homePoint: { ...spawn.point },
      id: spawn.id,
      isAlpha,
      isBoss: arch.isBoss,
      kind: spawn.kind,
      marks: [],
      maxHealth,
      name: isAlpha ? `Alpha ${arch.name}` : arch.name,
      ...(spawn.packId ? { packId: spawn.packId } : {}),
      ...(spawn.packRole ? { packRole: spawn.packRole } : {}),
      patrolPhase: idx * 1.37,
      poisonDamagePerSecond: 0,
      poisonRemainingSeconds: 0,
      poisonStacks: 0,
      poisonTickAccumulator: 0,
      position: { ...spawn.point },
      ring: arch.ring,
      stunRemainingSeconds: 0,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
      velocity: { x: 0, y: 0 },
      ...(spawn.victoryPolicy ? { victoryPolicy: spawn.victoryPolicy } : {}),
      visualSet,
    });
  }

  // Populate Tower floors with curated, role-synergistic Enemy Lab packs
  for (const [idx, spawn] of spawns.entries()) {
    const preset = ENEMY_STARTER_PRESETS.find((p) => p.id === spawn.presetId);
    if (!preset) continue;
    const cloned = cloneEnemyConstruct(preset);
    if (spawn.nameOverride) cloned.name = spawn.nameOverride;
    if (spawn.accentColorOverride) {
      cloned.accentColor = spawn.accentColorOverride;
    }
    if (spawn.scaleOverride) cloned.scale = spawn.scaleOverride;
    const progressionDamageMult =
      spawn.ring >= 2 || spawn.point.x >= -76 ? 1.25 : 1;
    const baseAttackDamage = spawn.damageScale
      ? Math.max(
          1,
          Math.round(
            cloned.stats.attackDamage *
              spawn.damageScale *
              progressionDamageMult,
          ),
        )
      : Math.max(
          1,
          Math.round(cloned.stats.attackDamage * progressionDamageMult),
        );
    const baseMaxHealth = spawn.healthScale
      ? Math.max(1, Math.round(cloned.stats.maxHealth * spawn.healthScale))
      : cloned.stats.maxHealth;
    const baseXp =
      spawn.xpRewardOverride !== undefined
        ? Math.max(1, Math.round(spawn.xpRewardOverride))
        : cloned.stats.xpReward;
    const scaledBaseXp = spawn.isAlpha
      ? baseXp
      : Math.max(1, Math.round(baseXp * coopScale.normalMobXpMultiplier));
    const totalKillXp = spawn.isAlpha ? scaledBaseXp * 2 : scaledBaseXp;
    cloned.stats = {
      ...cloned.stats,
      aggroRadius: Math.max(11, cloned.stats.aggroRadius),
      attackDamage: Math.max(
        1,
        Math.round(baseAttackDamage * coopScale.mobDamageMultiplier),
      ),
      leashRadius: Math.max(20, cloned.stats.leashRadius),
      maxHealth: baseMaxHealth,
      xpReward: scaledBaseXp,
    };
    const maxHealth = Math.round(
      cloned.stats.maxHealth * coopScale.mobHealthMultiplier,
    );
    const visualSet = spawn.visualSetKey
      ? getEnemyVisualSet(spawn.visualSetKey)
      : undefined;
    enemies.push({
      attackCooldownSeconds: resolveInitialPackCooldown(spawn.packRole),
      behaviorState: createInitialBehaviorRuntime(cloned, idx + 100, 0),
      bleedDamagePerSecond: 0,
      bleedRemainingSeconds: 0,
      bleedTickAccumulator: 0,
      burnDamagePerSecond: 0,
      burnRemainingSeconds: 0,
      burnTickAccumulator: 0,
      chillRemainingSeconds: 0,
      confusionBuildup: 0,
      confusionRemainingSeconds: 0,
      construct: cloned,
      encounterRewardXp: totalKillXp,
      facing: idx % 2 === 0 ? 1 : -1,
      health: maxHealth,
      hitFlashSeconds: 0,
      hitRecoilDir: { x: 0, y: 0 },
      homePoint: { ...spawn.point },
      id: spawn.id,
      isAlpha: Boolean(spawn.isAlpha),
      isBoss: false,
      kind: cloned.baseKind,
      marks: [],
      maxHealth,
      name: cloned.name,
      ...(spawn.packId ? { packId: spawn.packId } : {}),
      ...(spawn.packRole ? { packRole: spawn.packRole } : {}),
      patrolPhase: (idx + 3) * 0.85,
      poisonDamagePerSecond: 0,
      poisonRemainingSeconds: 0,
      poisonStacks: 0,
      poisonTickAccumulator: 0,
      position: { ...spawn.point },
      ring: spawn.ring,
      stunRemainingSeconds: 0,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
      velocity: { x: 0, y: 0 },
      ...(visualSet ? { visualSet } : {}),
    });
  }

  // Populate Act 1, 2, 3 & Astral Threshold boss arenas with multi-phase Boss Lab bosses
  for (const [idx, spawn] of REGION_CONSTRUCT_BOSS_SPAWNS.entries()) {
    let baseConstruct = BOSS_STARTER_PRESETS.find(
      (p) => p.id === spawn.presetId,
    );
    if (spawn.id === "boss-meadow-golem") {
      baseConstruct = createMossrootGolemBossConstruct();
    } else if (spawn.id === "zone-boss-final-archon") {
      baseConstruct = createAstralArchonFinalBossConstruct();
    }
    if (!baseConstruct) continue;
    const cloned = cloneBossConstruct(baseConstruct);
    if (spawn.nameOverride) cloned.name = spawn.nameOverride;
    if (spawn.accentColorOverride) {
      cloned.accentColor = spawn.accentColorOverride;
    }
    if (spawn.subtitleOverride) cloned.subtitle = spawn.subtitleOverride;
    if (
      spawn.healthScale ||
      spawn.damageScale ||
      spawn.xpRewardOverride !== undefined
    ) {
      cloned.stats = {
        ...cloned.stats,
        attackDamage: spawn.damageScale
          ? Math.max(
              1,
              Math.round(cloned.stats.attackDamage * spawn.damageScale),
            )
          : cloned.stats.attackDamage,
        maxHealth: spawn.healthScale
          ? Math.max(1, Math.round(cloned.stats.maxHealth * spawn.healthScale))
          : cloned.stats.maxHealth,
        xpReward:
          spawn.xpRewardOverride !== undefined
            ? Math.max(1, Math.round(spawn.xpRewardOverride))
            : cloned.stats.xpReward,
      };
    }
    if (coopScale.bossDamageMultiplier > 1) {
      cloned.stats = {
        ...cloned.stats,
        attackDamage: Math.max(
          1,
          Math.round(
            cloned.stats.attackDamage * coopScale.bossDamageMultiplier,
          ),
        ),
      };
    }
    tuneWildsBoss(cloned, spawn.encounterId);
    const projected = projectBossPhaseToEnemyConstruct(cloned, 0);
    const maxHealth = Math.round(
      cloned.stats.maxHealth * coopScale.bossHealthMultiplier,
    );
    const bossZoneRadius = spawn.arenaRadius ?? 5.2;
    enemies.push({
      attackCooldownSeconds: 0.75,
      behaviorState: createInitialBehaviorRuntime(projected, idx + 200, 0),
      bleedDamagePerSecond: 0,
      bleedRemainingSeconds: 0,
      bleedTickAccumulator: 0,
      bossActivated: false,
      bossConstruct: cloned,
      bossRevealSeconds: 0,
      bossRuntime: createInitialBossRuntime(),
      bossZoneRadius,
      burnDamagePerSecond: 0,
      burnRemainingSeconds: 0,
      burnTickAccumulator: 0,
      chillRemainingSeconds: 0,
      confusionBuildup: 0,
      confusionRemainingSeconds: 0,
      construct: projected,
      encounterId: spawn.encounterId,
      encounterRewardId: spawn.rewardId,
      encounterRewardXp: cloned.stats.xpReward,
      facing: -1,
      health: maxHealth,
      hitFlashSeconds: 0,
      hitRecoilDir: { x: 0, y: 0 },
      homePoint: { ...spawn.point },
      id: spawn.id,
      isAlpha: false,
      isBoss: true,
      kind: "meadow-boss",
      marks: [],
      maxHealth,
      name: cloned.name,
      patrolPhase: idx * 0.6,
      poisonDamagePerSecond: 0,
      poisonRemainingSeconds: 0,
      poisonStacks: 0,
      poisonTickAccumulator: 0,
      position: { ...spawn.point },
      ring: 3,
      stunRemainingSeconds: 0,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
      triggerRadius: bossZoneRadius,
      velocity: { x: 0, y: 0 },
      victoryPolicy: spawn.victoryPolicy ?? "encounter-reward",
      ...(spawn.visualSetKey
        ? { visualSet: getEnemyVisualSet(spawn.visualSetKey) }
        : {}),
    });
  }

  // Scale normal (non-Alpha, non-boss) mob packs deterministically in 2–4 player co-op
  // using a prefix-consistent seeded shuffle (2P ⊂ 3P ⊂ 4P) so late-joining guests
  // match every host mob ID identically on recovery snapshot sync.
  if (coopScale.extraNormalMobRatio > 0) {
    const normalPool = enemies.filter((e) => !e.isBoss && !e.isAlpha);
    const extraCount = Math.round(
      normalPool.length * coopScale.extraNormalMobRatio,
    );
    const packRng = createSeededRng(wildsSeed ^ 0xc009);
    const shuffledPool = [...normalPool];
    for (let i = shuffledPool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(packRng() * (i + 1));
      const tmp = shuffledPool[i];
      const swap = shuffledPool[j];
      if (tmp && swap) {
        shuffledPool[i] = swap;
        shuffledPool[j] = tmp;
      }
    }
    for (let i = 0; i < extraCount; i += 1) {
      const source = shuffledPool[i];
      if (!source) continue;
      const angle = packRng() * Math.PI * 2;
      const dist = 1.6 + packRng() * 1.4;
      const spawnPt = {
        x: source.homePoint.x + Math.cos(angle) * dist,
        y: source.homePoint.y + Math.sin(angle) * dist,
      };
      const clonedConstruct = source.construct
        ? cloneEnemyConstruct(source.construct)
        : undefined;
      enemies.push({
        ...source,
        ...(clonedConstruct
          ? {
              behaviorState: createInitialBehaviorRuntime(
                clonedConstruct,
                i + 400,
                0,
              ),
              construct: clonedConstruct,
            }
          : {}),
        facing: i % 2 === 0 ? 1 : -1,
        hitRecoilDir: { x: 0, y: 0 },
        homePoint: { ...spawnPt },
        id: `${source.id}-coop-${i + 1}`,
        marks: [],
        patrolPhase: source.patrolPhase + 0.9 + i * 0.37,
        position: { ...spawnPt },
        telegraphTarget: null,
        velocity: { x: 0, y: 0 },
      });
    }
  }

  const { itemPickups } = rewards;
  const boostPickups: WorldBoostPickup[] = REGION_BOOST_SPAWNS.flatMap(
    (spawn) => {
      const boost = REGION_BOOSTS[spawn.boostId];
      if (!boost) return [];
      return [{ boost, id: spawn.id, point: { ...spawn.point } }];
    },
  );

  if (releaseOverlay?.itemPickups && releaseOverlay.itemPickups.length > 0) {
    for (const extra of releaseOverlay.itemPickups) {
      itemPickups.push({
        ...extra,
        point: { ...extra.point },
      });
    }
  }

  if (releaseOverlay?.boostPickups && releaseOverlay.boostPickups.length > 0) {
    for (const extra of releaseOverlay.boostPickups) {
      boostPickups.push({
        ...extra,
        point: { ...extra.point },
      });
    }
  }

  let nextEffectId = 1;

  if (
    releaseOverlay?.customEnemySpawns &&
    releaseOverlay.customEnemySpawns.length > 0
  ) {
    for (const spawn of releaseOverlay.customEnemySpawns) {
      const clonedBp = cloneEnemyConstruct(spawn.blueprint);
      const maxHealth = Math.max(
        1,
        Math.round(clonedBp.stats.maxHealth * coopScale.mobHealthMultiplier),
      );
      clonedBp.stats.maxHealth = maxHealth;
      const seed = nextEffectId++;
      enemies.push({
        attackCooldownSeconds: 0.6,
        behaviorState: createInitialBehaviorRuntime(clonedBp, seed, 0),
        bleedDamagePerSecond: 0,
        bleedRemainingSeconds: 0,
        bleedTickAccumulator: 0,
        burnDamagePerSecond: 0,
        burnRemainingSeconds: 0,
        burnTickAccumulator: 0,
        chillRemainingSeconds: 0,
        confusionBuildup: 0,
        confusionRemainingSeconds: 0,
        construct: clonedBp,
        contentDefId: spawn.contentDefId,
        dropTable: spawn.dropTable
          ? spawn.dropTable.map((entry) => ({ ...entry }))
          : undefined,
        facing: 1,
        footprintRadius: spawn.footprintRadius,
        health: maxHealth,
        hitFlashSeconds: 0,
        hitRecoilDir: { x: 0, y: 0 },
        homePoint: { ...spawn.point },
        iconUrl: spawn.iconUrl,
        id: spawn.id,
        isAlpha: spawn.isAlpha,
        isBoss: false,
        kind: clonedBp.baseKind,
        marks: [],
        maxHealth,
        name: spawn.isAlpha ? `Alpha ${clonedBp.name}` : clonedBp.name,
        patrolPhase: seed * 0.7,
        poisonDamagePerSecond: 0,
        poisonRemainingSeconds: 0,
        poisonStacks: 0,
        poisonTickAccumulator: 0,
        position: { ...spawn.point },
        resistances: spawn.resistances ? { ...spawn.resistances } : undefined,
        ring: spawn.ring,
        stunRemainingSeconds: 0,
        telegraphRemainingSeconds: 0,
        telegraphTarget: null,
        velocity: { x: 0, y: 0 },
        visualSet: spawn.visualSet,
      });
    }
  }

  if (
    releaseOverlay?.customBossEncounters &&
    releaseOverlay.customBossEncounters.length > 0
  ) {
    for (const bossSpawn of releaseOverlay.customBossEncounters) {
      const clonedBoss = cloneBossConstruct(bossSpawn.bossConstruct);
      const maxHealth = Math.max(
        1,
        Math.round(clonedBoss.stats.maxHealth * coopScale.bossHealthMultiplier),
      );
      clonedBoss.stats.maxHealth = maxHealth;
      const projected = projectBossPhaseToEnemyConstruct(clonedBoss, 0);
      const seed = nextEffectId++;
      enemies.push({
        arenaCenter: { ...bossSpawn.arenaCenter },
        arenaRadius: bossSpawn.arenaRadius,
        attackCooldownSeconds: 0.75,
        behaviorState: createInitialBehaviorRuntime(projected, seed, 0),
        bleedDamagePerSecond: 0,
        bleedRemainingSeconds: 0,
        bleedTickAccumulator: 0,
        bossConstruct: clonedBoss,
        bossPhases: bossSpawn.phases.map((phase) => ({
          ...phase,
          abilityIds: [...phase.abilityIds],
        })),
        bossRuntime: createInitialBossRuntime(),
        burnDamagePerSecond: 0,
        burnRemainingSeconds: 0,
        burnTickAccumulator: 0,
        chillRemainingSeconds: 0,
        confusionBuildup: 0,
        confusionRemainingSeconds: 0,
        construct: projected,
        contentDefId: bossSpawn.contentDefId,
        dropTable: bossSpawn.dropTable
          ? bossSpawn.dropTable.map((entry) => ({ ...entry }))
          : undefined,
        encounterId: bossSpawn.encounterId,
        encounterRewardId: bossSpawn.rewardId,
        encounterRewardXp: bossSpawn.rewardXp,
        facing: -1,
        footprintRadius: bossSpawn.footprintRadius,
        health: maxHealth,
        hitFlashSeconds: 0,
        hitRecoilDir: { x: 0, y: 0 },
        homePoint: { ...bossSpawn.arenaCenter },
        iconUrl: bossSpawn.iconUrl,
        id: bossSpawn.id,
        isAlpha: false,
        isBoss: true,
        kind: "meadow-boss",
        marks: [],
        maxHealth,
        name: bossSpawn.healthBarName,
        patrolPhase: seed * 0.5,
        poisonDamagePerSecond: 0,
        poisonRemainingSeconds: 0,
        poisonStacks: 0,
        poisonTickAccumulator: 0,
        position: { ...bossSpawn.point },
        ring: bossSpawn.ring,
        stunRemainingSeconds: 0,
        telegraphRemainingSeconds: 0,
        telegraphTarget: null,
        triggeredPhaseIds: [],
        triggerRadius: bossSpawn.triggerRadius,
        velocity: { x: 0, y: 0 },
        victoryPolicy: bossSpawn.victoryPolicy,
        visualSet: bossSpawn.visualSet,
      });
    }
  }

  return {
    abilityCharges: {},
    abilityCooldowns: {},
    activeAuras: [],
    activeBossName: undefined,
    activeCustomPassives: [],
    activeEffects: [],
    activeNpcInteraction: null,
    affinityPath: null,
    allocatedStats: { ...EMPTY_ALLOCATED_STATS },
    attackBufferSeconds: 0,
    attackCooldownSeconds: 0,
    auraModifiers: [],
    backpack: createEmptyBackpack(),
    boostPickups,
    bufferedAttackAim: { x: 1, y: 0 },
    chosenCustomEvolutionId: null,
    collectedItems: [],
    combatShards: [],
    comboResetSeconds: 0,
    comboStep: 1,
    companionModifiers: [],
    companions: [],
    cooldownRefundCooldowns: {},
    cooldownRefundRules: [],
    customBossEncounters: releaseOverlay?.customBossEncounters
      ? releaseOverlay.customBossEncounters.map((entry) => ({
          ...entry,
          arenaCenter: { ...entry.arenaCenter },
          phases: entry.phases.map((p) => ({
            ...p,
            abilityIds: [...p.abilityIds],
          })),
          point: { ...entry.point },
        }))
      : [],
    customCompanionSpawns: releaseOverlay?.customCompanionSpawns
      ? releaseOverlay.customCompanionSpawns.map((entry) => ({
          ...entry,
          point: { ...entry.point },
        }))
      : [],
    customEnemySpawns: releaseOverlay?.customEnemySpawns
      ? releaseOverlay.customEnemySpawns.map((entry) => ({
          ...entry,
          point: { ...entry.point },
        }))
      : [],
    customEvolutions: releaseOverlay?.customEvolutions
      ? releaseOverlay.customEvolutions.map((entry) => ({ ...entry }))
      : [],
    customPassives: releaseOverlay?.customPassives
      ? releaseOverlay.customPassives.map((entry) => ({ ...entry }))
      : [],
    customProps: releaseOverlay?.customProps
      ? releaseOverlay.customProps.map((entry) => ({
          ...entry,
          position: { ...entry.position },
        }))
      : [],
    customTerrainLayers: releaseOverlay?.customTerrainLayers
      ? releaseOverlay.customTerrainLayers.map((entry) => ({
          ...entry,
          position: { ...entry.position },
          tiling: { ...entry.tiling },
          worldBounds: { ...entry.worldBounds },
        }))
      : [],
    defeatedEncounterIds: [],
    discoveredCustomPropIds: [],
    discoveredLoreIds: [],
    dyingEnemies: [],
    enemies,
    equippedAbilities: [],
    evolutionGemPickups: [],
    evolutionTier: 0,
    floatingTexts: [],
    foragePickups: REGION_FORAGE_SPOTS.map((spot) => ({
      ...spot,
      point: { ...spot.point },
    })),
    gemPickups: rewards.gemPickups,
    groundHazards: [],
    hitStopSeconds: 0,
    itemPickups,
    level: 1,
    levelUpCelebrationSeconds: 0,
    lootPickups: createWildsInitialLootPickups(initialLootRng),
    maxCompanions: BASE_MAX_COMPANIONS,
    meleeModifiers: [],
    nextEffectId,
    novaBufferSeconds: 0,
    novaCooldownSeconds: 0,
    npcs: [],
    packFormation: "flank",
    passives: [],
    passiveTriggers: [],
    pendingEvolutionChoice: false,
    pendingMeleeStrikes: [],
    pendingProjectiles: [],
    perfectDodgeCooldownSeconds: 0,
    perfectDodgeEmpowerSeconds: 0,
    playerBarrier: { ...EMPTY_BARRIER_STATE },
    playerDefenseState: { ...EMPTY_DEFENSIVE_STATE },
    playerHurtDir: { x: 0, y: 0 },
    playerHurtFlashSeconds: 0,
    playerInvulnSeconds: 0,
    playerProjectiles: [],
    playerVisualSet: releaseOverlay?.playerVisualSet,
    projectiles: [],
    rangedCooldownSeconds: 0,
    rangedModifiers: [],
    runStats: {
      bossDefeated: false,
      enemiesDefeated: 0,
      itemsFound: 0,
      loreFound: 0,
    },
    runStatus: "playing",
    screenShakeIntensity: 0,
    screenShakeSeconds: 0,
    stats: computeDerivedStats(1, [], null, baseConfig, EMPTY_ALLOCATED_STATS),
    toast: {
      accentColor: "#e89c3d",
      body: "Tower Base · Ascend: Floor 1 Mossroot (Lv. 10) → Floor 2 Frostspire (Lv. 20) → Floor 3 Ember Caldera (Lv. 30) → Summit!",
      id: "tower-base-welcome",
      remainingSeconds: 6,
      title: "Tower Base · Entry Hall",
    },
    triggerCooldowns: {},
    unlockedAbilities: [],
    unspentStatPoints: 0,
    wallet: {},
    weaponArsenal: createInitialWeaponArsenal(),
    weaponPickups: rewards.weaponPickups,
    wildsSeed,
    worldFlags: {},
    xp: 0,
    xpToNextLevel: getXpForNextLevel(1),
  };
}

/**
 * Creates a lightweight, zero-Tower `GameplayState` with empty combat/loot
 * lists for safe towns (Haven Town, Bramblewick) and standalone overworld road
 * screens — avoiding the heavy 24-room Tower construct & boss initialization.
 * @param baseConfig - Base wanderer config
 * @returns Instant empty gameplay state ready for town/overworld population
 */
export function createEmptyGameplayState(
  baseConfig: WandererConfig = DEFAULT_WANDERER_CONFIG,
): GameplayState {
  return {
    abilityCharges: {},
    abilityCooldowns: {},
    activeAuras: [],
    activeBossName: undefined,
    activeCustomPassives: [],
    activeEffects: [],
    activeNpcInteraction: null,
    affinityPath: null,
    allocatedStats: { ...EMPTY_ALLOCATED_STATS },
    attackBufferSeconds: 0,
    attackCooldownSeconds: 0,
    auraModifiers: [],
    backpack: createEmptyBackpack(),
    boostPickups: [],
    bufferedAttackAim: { x: 1, y: 0 },
    chosenCustomEvolutionId: null,
    collectedItems: [],
    combatShards: [],
    comboResetSeconds: 0,
    comboStep: 1,
    companionModifiers: [],
    companions: [],
    cooldownRefundCooldowns: {},
    cooldownRefundRules: [],
    customBossEncounters: [],
    customCompanionSpawns: [],
    customEnemySpawns: [],
    customEvolutions: [],
    customPassives: [],
    customProps: [],
    customTerrainLayers: [],
    defeatedEncounterIds: [],
    discoveredCustomPropIds: [],
    discoveredLoreIds: [],
    dyingEnemies: [],
    enemies: [],
    equippedAbilities: [],
    evolutionGemPickups: [],
    evolutionTier: 0,
    floatingTexts: [],
    foragePickups: [],
    gemPickups: [],
    groundHazards: [],
    hitStopSeconds: 0,
    itemPickups: [],
    level: 1,
    levelUpCelebrationSeconds: 0,
    lootPickups: [],
    maxCompanions: BASE_MAX_COMPANIONS,
    meleeModifiers: [],
    nextEffectId: 1,
    novaBufferSeconds: 0,
    novaCooldownSeconds: 0,
    npcs: [],
    packFormation: "flank",
    passives: [],
    passiveTriggers: [],
    pendingEvolutionChoice: false,
    pendingMeleeStrikes: [],
    pendingProjectiles: [],
    perfectDodgeCooldownSeconds: 0,
    perfectDodgeEmpowerSeconds: 0,
    playerBarrier: { ...EMPTY_BARRIER_STATE },
    playerDefenseState: { ...EMPTY_DEFENSIVE_STATE },
    playerHurtDir: { x: 0, y: 0 },
    playerHurtFlashSeconds: 0,
    playerInvulnSeconds: 0,
    playerProjectiles: [],
    projectiles: [],
    rangedCooldownSeconds: 0,
    rangedModifiers: [],
    runStats: {
      bossDefeated: false,
      enemiesDefeated: 0,
      itemsFound: 0,
      loreFound: 0,
    },
    runStatus: "playing",
    screenShakeIntensity: 0,
    screenShakeSeconds: 0,
    stats: computeDerivedStats(1, [], null, baseConfig, EMPTY_ALLOCATED_STATS),
    toast: null,
    triggerCooldowns: {},
    unlockedAbilities: [],
    unspentStatPoints: 0,
    wallet: {},
    weaponArsenal: createInitialWeaponArsenal(),
    weaponPickups: [],
    worldFlags: {},
    xp: 0,
    xpToNextLevel: getXpForNextLevel(1),
  };
}

/**
 * Clamps all initial Wilds enemies and pickups out of walls, dividers, and ponds
 * using `resolveWorldPosition` so spawns never trap loot or actors inside terrain.
 * @param gameplay - Gameplay state whose enemies and pickups should be sanitized
 * @param world - Active generated world map
 * @returns Gameplay state with wall-safe enemy and pickup positions
 */
export function sanitizeWildsSpawnPositions(
  gameplay: GameplayState,
  world: WorldMapData,
): GameplayState {
  const defeatedEncounterIds = gameplay.defeatedEncounterIds;
  const clampPickup = (pt: GridPoint): GridPoint =>
    resolveWorldPosition(pt, world, 0.42, defeatedEncounterIds);
  const clampEnemy = (pt: GridPoint, radius: number): GridPoint =>
    resolveWorldPosition(
      pt,
      world,
      Math.min(0.75, radius),
      defeatedEncounterIds,
    );

  return {
    ...gameplay,
    boostPickups: gameplay.boostPickups.map((pickup) => ({
      ...pickup,
      point: clampPickup(pickup.point),
    })),
    enemies: gameplay.enemies.map((enemy) => {
      const r = enemy.footprintRadius ?? 0.42;
      return {
        ...enemy,
        homePoint: clampEnemy(enemy.homePoint, r),
        position: clampEnemy(enemy.position, r),
      };
    }),
    foragePickups: gameplay.foragePickups.map((pickup) => ({
      ...pickup,
      point: clampPickup(pickup.point),
    })),
    gemPickups: (gameplay.gemPickups ?? []).map((pickup) => ({
      ...pickup,
      point: clampPickup(pickup.point),
    })),
    itemPickups: gameplay.itemPickups.map((pickup) => ({
      ...pickup,
      point: clampPickup(pickup.point),
    })),
    lootPickups: (gameplay.lootPickups ?? []).map((pickup) => ({
      ...pickup,
      point: clampPickup(pickup.point),
    })),
    weaponPickups: (gameplay.weaponPickups ?? []).map((pickup) => ({
      ...pickup,
      point: clampPickup(pickup.point),
    })),
  };
}

/** Sum total points across all 5 core stat allocation buckets. */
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
  gameplay: Pick<
    GameplayState,
    | "activeCustomPassives"
    | "allocatedStats"
    | "chosenCustomEvolutionId"
    | "collectedItems"
    | "customEvolutions"
    | "level"
    | "affinityPath"
  >,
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
    (gameplay as { evolutionTier?: EvolutionTier }).evolutionTier,
    (gameplay as { evolutionFormId?: string | null }).evolutionFormId,
    (gameplay as { evolutionTier2FormId?: string | null }).evolutionTier2FormId,
    (gameplay as { evolutionTier3FormId?: string | null }).evolutionTier3FormId,
  );
  return {
    healAmount: pending.health * 12,
    manaAmount: pending.mana * 25,
    nextAllocated,
    nextStats,
    totalPending: sumAllocatedStats(pending),
  };
}

/** Calculate the exact one-point upgrade for the sheet and the actual spend. */
export function previewStatPoint(
  gameplay: Pick<
    GameplayState,
    | "activeCustomPassives"
    | "allocatedStats"
    | "chosenCustomEvolutionId"
    | "collectedItems"
    | "customEvolutions"
    | "level"
    | "affinityPath"
  >,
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

/**
 * Applies the player's chosen 1-of-3 evolution path (at Lv. 5, 10, 15 or an
 * Evolution Altar), advances the evolution tier, recomputes derived stats,
 * binds the class main ability to RMB (slot 1), equips the optional class
 * movement ability on Space, and spawns an evolution shockwave ring.
 * @param gameplay - Current gameplay state
 * @param choice - Selected evolution path (`ember`, `frost`, or `verdant`)
 * @param playerPos - Current player world coordinate for the visual burst
/**
 * Explicit player loadout choices made in the Evolution modal:
 * players can drag the offered class ability into any hotbar slot (or leave it
 * `null` to forgo it) and drag the offered movement into `SPACE` (or leave it
 * `false` to keep their current movement).
 */
export interface EvolutionLoadoutChoice {
  classAbilitySlot: HotbarSlotIndex | null;
  equipMovement: boolean;
}

/**
 * Applies the player's chosen wild evolution path and optional branching form
 * at Levels 10, 20, or 30, compounding stats and optionally equipping the
 * offered class ability and/or movement ability according to `loadoutChoice`.
 * @param gameplay - Current gameplay state
 * @param choice - Chosen affinity path (`ember`, `frost`, or `verdant`)
 * @param playerPos - Current player world position for celebration VFX
 * @param formId - Optional Tier-2 / Tier-3 branching form ID
 * @param loadoutChoice - Optional explicit slot/movement assignments (omitting auto-equips for legacy callers)
 * @returns Updated gameplay state and any immediate bonus HP heal
 */
export function selectEvolutionChoice(
  gameplay: GameplayState,
  choice: AffinityPath,
  playerPos: GridPoint = { x: 0, y: 0 },
  formId?: string | null,
  loadoutChoice?: EvolutionLoadoutChoice,
): { gameplay: GameplayState; healAmount: number } {
  const clearStaleGems = (): {
    gameplay: GameplayState;
    healAmount: number;
  } => {
    if (
      !gameplay.pendingEvolutionChoice &&
      (gameplay.evolutionGemPickups?.length ?? 0) === 0
    ) {
      return { gameplay, healAmount: 0 };
    }
    return {
      gameplay: {
        ...gameplay,
        evolutionGemPickups: [],
        pendingEvolutionChoice: false,
      },
      healAmount: 0,
    };
  };

  if (gameplay.runStatus === "dead" || gameplay.chosenCustomEvolutionId) {
    return clearStaleGems();
  }

  const currentTier: EvolutionTier =
    gameplay.evolutionTier ?? (gameplay.affinityPath ? 1 : 0);
  const unlockedTier = getUnlockedEvolutionTierForLevel(gameplay.level);

  let nextTier: ActiveEvolutionTier;
  if (currentTier === 0 && gameplay.affinityPath === null) {
    nextTier = 1;
  } else if (currentTier < 3 && unlockedTier > currentTier) {
    nextTier = (currentTier + 1) as ActiveEvolutionTier;
  } else {
    return clearStaleGems();
  }

  // Once the base elemental path is picked at Tier 1, keep compounding on it.
  const resolvedAffinity: AffinityPath =
    nextTier === 1 ? choice : (gameplay.affinityPath ?? choice);
  const nextTier2FormId =
    nextTier === 2 ? (formId ?? null) : (gameplay.evolutionTier2FormId ?? null);
  const nextTier3FormId =
    nextTier === 3 ? (formId ?? null) : (gameplay.evolutionTier3FormId ?? null);
  const nextFormId =
    nextTier === 1
      ? null
      : (formId ?? (nextTier === 2 ? nextTier2FormId : nextTier3FormId));

  const spec = getEvolutionTierSpec(
    resolvedAffinity,
    nextTier,
    nextFormId,
    nextTier2FormId,
    nextTier3FormId,
  );
  const nextStats = computeDerivedStats(
    gameplay.level,
    gameplay.collectedItems,
    resolvedAffinity,
    DEFAULT_WANDERER_CONFIG,
    gameplay.allocatedStats,
    gameplay.activeCustomPassives ?? [],
    null,
    nextTier,
    nextFormId,
    nextTier2FormId,
    nextTier3FormId,
  );
  const healAmount = Math.max(
    0,
    nextStats.maxHealth - gameplay.stats.maxHealth,
  );
  const nextIdRef = { value: gameplay.nextEffectId };
  const floatingTexts = [...gameplay.floatingTexts];
  const color = spec.color;
  const label = spec.name;

  pushFloatingText(
    floatingTexts,
    nextIdRef,
    { x: playerPos.x, y: playerPos.y + 0.6 },
    `EVOLVED · ${label.toUpperCase()}!`,
    color,
  );
  const burstEffect: ActiveAttackEffect = {
    affinity: resolvedAffinity,
    angle: 0,
    color,
    durationSeconds: 1.65,
    id: `evo-${nextIdRef.value}`,
    kind: "evolution",
    origin: { ...playerPos },
    radius: 5.4,
    remainingSeconds: 1.65,
  };
  nextIdRef.value += 1;

  const classAbility = buildClassAbilityForEvolution(
    resolvedAffinity,
    nextTier,
    nextFormId,
  );
  const movementAbility = buildClassMovementAbilityForEvolution(
    resolvedAffinity,
    nextTier,
    nextFormId,
  );
  const hasAnotherMilestone = unlockedTier > nextTier;
  const newlyUnlockedSlot = getHotbarSlotForEvolutionTier(nextTier);
  const requestedSlot =
    loadoutChoice !== undefined ? loadoutChoice.classAbilitySlot : undefined;
  let targetClassSlot: HotbarSlotIndex | null;
  if (loadoutChoice !== undefined) {
    targetClassSlot =
      requestedSlot !== null &&
      requestedSlot !== undefined &&
      isHotbarSlotUnlocked(nextTier, requestedSlot)
        ? requestedSlot
        : null;
  } else {
    targetClassSlot = newlyUnlockedSlot;
  }
  const shouldEquipMovement =
    Boolean(movementAbility) &&
    (loadoutChoice !== undefined ? loadoutChoice.equipMovement : true);

  // If the player chose to place the offered ability onto a slot holding a weapon,
  // drop the displaced weapon cleanly to the ground so nothing is silently lost.
  const displacedWeapon =
    targetClassSlot !== null
      ? gameplay.weaponArsenal?.weapons.find(
          (w) => w.equippedSlot === targetClassSlot,
        )
      : undefined;
  let nextArsenal = gameplay.weaponArsenal;
  let nextWeaponPickups = gameplay.weaponPickups;
  if (displacedWeapon && nextArsenal) {
    const displacedGemIds = displacedWeapon.sockets
      .filter((s): s is NonNullable<typeof s> => s !== null)
      .map((s) => s.gemId);
    nextArsenal = {
      ...nextArsenal,
      weapons: nextArsenal.weapons.filter(
        (w) => w.instanceId !== displacedWeapon.instanceId,
      ),
    };
    nextWeaponPickups = [
      ...(gameplay.weaponPickups ?? []),
      {
        baseId: displacedWeapon.baseId,
        id: `world-wpn-${nextIdRef.value++}`,
        point: { x: playerPos.x, y: playerPos.y },
        preInstalledGemIds:
          displacedGemIds.length > 0 ? displacedGemIds : undefined,
      },
    ];
  }

  const toastParts: string[] = [];
  if (targetClassSlot !== null) {
    toastParts.push(
      `${HOTBAR_SLOT_LABELS[targetClassSlot]}: ${classAbility.name}`,
    );
  }
  if (shouldEquipMovement && movementAbility) {
    toastParts.push(`Space: ${movementAbility.name}`);
  }
  if (toastParts.length === 0) {
    toastParts.push("Kept current loadout");
  }
  toastParts.push(spec.mechanicalNote);

  // Fade-out bursts on the unchosen evolution orbs as they disappear.
  const vanishEffects: ActiveAttackEffect[] = (
    gameplay.evolutionGemPickups ?? []
  )
    .filter(
      (orb) =>
        orb.affinity !== resolvedAffinity || (formId && orb.formId !== formId),
    )
    .map((orb) => ({
      affinity: orb.affinity,
      angle: 0,
      color: orb.color,
      durationSeconds: 0.45,
      id: `evo-vanish-${nextIdRef.value++}`,
      kind: "nova" as const,
      origin: { ...orb.point },
      radius: 1.5,
      remainingSeconds: 0.45,
    }));

  let nextGameplay: GameplayState = {
    ...gameplay,
    activeEffects: [...gameplay.activeEffects, burstEffect, ...vanishEffects],
    affinityPath: resolvedAffinity,
    evolutionFormId: spec.formId ?? nextFormId,
    evolutionGemPickups: [],
    evolutionTier: nextTier,
    evolutionTier2FormId: nextTier2FormId,
    evolutionTier3FormId: nextTier3FormId,
    floatingTexts,
    levelUpCelebrationSeconds: Math.max(
      gameplay.levelUpCelebrationSeconds,
      2.4,
    ),
    nextEffectId: nextIdRef.value,
    pendingEvolutionChoice: hasAnotherMilestone,
    screenShakeIntensity: Math.max(gameplay.screenShakeIntensity, 10),
    screenShakeSeconds: Math.max(gameplay.screenShakeSeconds, 0.42),
    stats: nextStats,
    toast: {
      accentColor: color,
      body: toastParts.join(" · "),
      id: `evo-tier:${nextTier}:${nextIdRef.value}`,
      remainingSeconds: 5.5,
      target: { page: "Character" },
      title: `Tier ${nextTier} Evolution · ${label}`,
    },
    weaponArsenal: nextArsenal,
    weaponPickups: nextWeaponPickups,
  };

  if (targetClassSlot !== null) {
    nextGameplay = setEquippedAbilityAtSlot(
      nextGameplay,
      targetClassSlot,
      classAbility,
    );
  }
  if (shouldEquipMovement && movementAbility) {
    nextGameplay = setEquippedMovementAbility(nextGameplay, movementAbility);
  }
  if (hasAnotherMilestone) {
    nextGameplay = ensureEvolutionGemOrbsSpawned(nextGameplay, playerPos);
  }

  return {
    gameplay: nextGameplay,
    healAmount,
  };
}

const EVOLUTION_GEM_DROP_OFFSETS: readonly GridPoint[] = [
  { x: -1.75, y: 0.9 },
  { x: 0, y: 1.65 },
  { x: 1.75, y: 0.9 },
];

/**
 * Ensures 3 physical Evolution Gem orbs (one per available evolution path) are
 * dropped near `playerPos` whenever `gameplay.pendingEvolutionChoice` is true
 * and the current milestone tier has not yet spawned its orbs.
 * @param gameplay - Current gameplay state
 * @param playerPos - World coordinate where the player leveled up
 * @param resolveCollision - Optional wall/prop collision resolver
 * @returns Updated gameplay state with 3 evolution gem orbs on the ground
 */
export function ensureEvolutionGemOrbsSpawned(
  gameplay: GameplayState,
  playerPos: GridPoint,
  resolveCollision: (point: GridPoint) => GridPoint = (p) => p,
): GameplayState {
  const currentTier = gameplay.evolutionTier ?? 0;
  const unlockedTier = getUnlockedEvolutionTierForLevel(gameplay.level);
  const canEvolve =
    gameplay.pendingEvolutionChoice &&
    currentTier < 3 &&
    !gameplay.chosenCustomEvolutionId &&
    (currentTier === 0 || unlockedTier > currentTier);
  if (!canEvolve) {
    if (
      (gameplay.evolutionGemPickups?.length ?? 0) > 0 ||
      gameplay.pendingEvolutionChoice
    ) {
      return {
        ...gameplay,
        evolutionGemPickups: [],
        pendingEvolutionChoice: false,
      };
    }
    return gameplay;
  }
  const nextTier = Math.min(3, currentTier + 1) as ActiveEvolutionTier;
  const existing = gameplay.evolutionGemPickups ?? [];
  if (existing.length > 0 && existing.every((gem) => gem.tier === nextTier)) {
    return gameplay;
  }

  let nextId = gameplay.nextEffectId;
  const orbs: WorldEvolutionGemPickup[] = [];
  if (nextTier === 1 || !gameplay.affinityPath) {
    const affinities: readonly AffinityPath[] = ["ember", "frost", "verdant"];
    affinities.forEach((affinity, idx) => {
      const spec = getEvolutionTierSpec(affinity, 1);
      const offset = EVOLUTION_GEM_DROP_OFFSETS[idx] ?? { x: 0, y: 1.5 };
      const point = resolveCollision({
        x: playerPos.x + offset.x,
        y: playerPos.y + offset.y,
      });
      orbs.push({
        affinity,
        color: spec.color,
        id: `evo-gem-t${nextTier}-${affinity}-${nextId++}`,
        label: spec.name,
        orbVariant: affinity,
        point,
        tier: nextTier,
      });
    });
  } else {
    const branches = getEvolutionBranchOptions(
      gameplay.affinityPath,
      nextTier as 2 | 3,
      gameplay.evolutionTier2FormId,
    );
    branches.slice(0, 3).forEach((branch, idx) => {
      const offset = EVOLUTION_GEM_DROP_OFFSETS[idx] ?? { x: 0, y: 1.5 };
      const point = resolveCollision({
        x: playerPos.x + offset.x,
        y: playerPos.y + offset.y,
      });
      orbs.push({
        affinity: branch.affinity,
        color: branch.color,
        formId: branch.formId,
        id: `evo-gem-t${nextTier}-${branch.formId}-${nextId++}`,
        label: branch.name,
        orbVariant: branch.affinity,
        point,
        tier: nextTier,
      });
    });
  }

  return {
    ...gameplay,
    evolutionGemPickups: orbs,
    nextEffectId: nextId,
  };
}

/**
 * Admin testing helper: grants exactly enough XP to reach the next evolution
 * milestone level (`10`, `20`, or `30`), awards stat points, recalculates
 * derived stats, sets `pendingEvolutionChoice`, and spawns the 3 physical
 * Evolution Gem orbs near `playerPos` so the gem flow can be tested directly.
 * @param gameplay - Current gameplay state
 * @param playerPos - Current player world position for orb placement & VFX
 * @param resolveCollision - Optional wall/prop collision resolver
 * @returns Updated gameplay state, target milestone level, and HP heal delta
 */
export function advanceToNextEvolutionMilestone(
  gameplay: GameplayState,
  playerPos: GridPoint,
  resolveCollision: (point: GridPoint) => GridPoint = (p) => p,
): { gameplay: GameplayState; healAmount: number; targetLevel: number } {
  // Never let a player skip straight from Lv. 10 -> 20 or 20 -> 30 without
  // picking their currently unlocked evolution first.
  if (hasUnpickedEvolutionMilestone(gameplay)) {
    const owedTier = getUnlockedEvolutionTierForLevel(gameplay.level);
    const owedLevel =
      EVOLUTION_MILESTONE_LEVELS[owedTier - 1] ?? gameplay.level;
    const withOrbs = ensureEvolutionGemOrbsSpawned(
      {
        ...gameplay,
        pendingEvolutionChoice: true,
        toast: {
          accentColor: "#e89c3d",
          body: `Pick your Lv. ${owedLevel} evolution before advancing further.`,
          remainingSeconds: 3.5,
          title: "Evolution Pending",
        },
      },
      playerPos,
      resolveCollision,
    );
    return { gameplay: withOrbs, healAmount: 0, targetLevel: gameplay.level };
  }

  const nextMilestone =
    EVOLUTION_MILESTONE_LEVELS.find(
      (milestone) => milestone > gameplay.level,
    ) ??
    getNextEvolutionMilestoneLevel(gameplay.evolutionTier ?? 0) ??
    MAX_CHARACTER_LEVEL;

  let xpNeeded = 0;
  if (gameplay.level < nextMilestone) {
    xpNeeded += Math.max(0, gameplay.xpToNextLevel - gameplay.xp);
    for (let lv = gameplay.level + 1; lv < nextMilestone; lv += 1) {
      xpNeeded += getXpForNextLevel(lv);
    }
  }

  if (xpNeeded <= 0) {
    const canEvolve =
      (gameplay.evolutionTier ?? 0) < 3 &&
      getUnlockedEvolutionTierForLevel(gameplay.level) >
        (gameplay.evolutionTier ?? 0);
    const withOrbs = ensureEvolutionGemOrbsSpawned(
      { ...gameplay, pendingEvolutionChoice: canEvolve },
      playerPos,
      resolveCollision,
    );
    return { gameplay: withOrbs, healAmount: 0, targetLevel: gameplay.level };
  }

  const nextIdRef = { value: gameplay.nextEffectId };
  const floatingTexts = [...gameplay.floatingTexts];
  const activeEffects = [...gameplay.activeEffects];
  const events: GameplayEvent[] = [];

  const xpResult = applyXpGain(
    gameplay.level,
    gameplay.xp,
    gameplay.xpToNextLevel,
    xpNeeded,
    gameplay.collectedItems,
    gameplay.affinityPath,
    gameplay.allocatedStats,
    gameplay.unspentStatPoints,
    playerPos,
    floatingTexts,
    activeEffects,
    nextIdRef,
    events,
    gameplay.evolutionTier ?? 0,
    Boolean(gameplay.chosenCustomEvolutionId),
    gameplay.activeCustomPassives ?? [],
    null,
    gameplay.evolutionFormId,
    gameplay.evolutionTier2FormId,
    gameplay.evolutionTier3FormId,
  );

  const nextGameplay = ensureEvolutionGemOrbsSpawned(
    {
      ...gameplay,
      activeEffects,
      floatingTexts,
      level: xpResult.level,
      levelUpCelebrationSeconds: Math.max(
        gameplay.levelUpCelebrationSeconds,
        xpResult.celebrationSeconds,
      ),
      nextEffectId: nextIdRef.value,
      pendingEvolutionChoice:
        xpResult.triggeredEvolution || gameplay.pendingEvolutionChoice,
      stats: xpResult.stats,
      toast: xpResult.toast ?? gameplay.toast,
      unspentStatPoints: xpResult.unspentStatPoints,
      xp: xpResult.xp,
      xpToNextLevel: xpResult.xpToNextLevel,
    },
    playerPos,
    resolveCollision,
  );

  return {
    gameplay: nextGameplay,
    healAmount: xpResult.healAmount,
    targetLevel: xpResult.level,
  };
}

/** Target result returned by `getPreviousEvolutionTarget`. */
export interface PreviousEvolutionTarget {
  canRevert: boolean;
  targetLevel: number;
  targetTier: EvolutionTier;
}

function getMilestoneLevelForTier(tier: EvolutionTier): number {
  if (tier === 3) return EVOLUTION_MILESTONE_LEVELS[2];
  if (tier === 2) return EVOLUTION_MILESTONE_LEVELS[1];
  if (tier === 1) return EVOLUTION_MILESTONE_LEVELS[0];
  return 1;
}

/**
 * Computes the target level and evolution tier when stepping backward from
 * the current level/tier without spawning Evolution Gems.
 * @param level - Current character level
 * @param currentTier - Current active evolution tier (`0..3`)
 * @returns Target level, target evolution tier, and whether a revert is possible
 */
export function getPreviousEvolutionTarget(
  level: number,
  currentTier: EvolutionTier,
): PreviousEvolutionTarget {
  if (currentTier === 0 && level <= 1) {
    return { canRevert: false, targetLevel: 1, targetTier: 0 };
  }
  const unlockedTier = getUnlockedEvolutionTierForLevel(level);
  // If level sits at/above a higher milestone than the chosen tier (e.g.
  // pending Evolution Gems not yet picked), drop back to the current tier's
  // milestone first without spawning gems.
  if (unlockedTier > currentTier) {
    return {
      canRevert: true,
      targetLevel: getMilestoneLevelForTier(currentTier),
      targetTier: currentTier,
    };
  }
  if (currentTier === 3) {
    return {
      canRevert: true,
      targetLevel: EVOLUTION_MILESTONE_LEVELS[1],
      targetTier: 2,
    };
  }
  if (currentTier === 2) {
    return {
      canRevert: true,
      targetLevel: EVOLUTION_MILESTONE_LEVELS[0],
      targetTier: 1,
    };
  }
  return { canRevert: true, targetLevel: 1, targetTier: 0 };
}

/**
 * Admin testing helper: levels the player down to the previous evolution
 * milestone (`20`, `10`, or base `1`), clears any pending/unpicked Evolution
 * Gems without spawning new ones, trims newly unspent stat points, reverts
 * evolution tier/form and class movement ability, removes class abilities from
 * locked hotbar slots, and recalculates derived stats.
 * @param gameplay - Current gameplay state
 * @returns Updated gameplay state, target milestone level, and resulting tier
 */
export function revertToPreviousEvolutionMilestone(gameplay: GameplayState): {
  gameplay: GameplayState;
  targetLevel: number;
  targetTier: EvolutionTier;
} {
  const currentTier: EvolutionTier =
    gameplay.evolutionTier ?? (gameplay.affinityPath ? 1 : 0);
  const target = getPreviousEvolutionTarget(gameplay.level, currentTier);

  if (!target.canRevert) {
    if (
      !gameplay.pendingEvolutionChoice &&
      (gameplay.evolutionGemPickups?.length ?? 0) === 0
    ) {
      return { gameplay, targetLevel: gameplay.level, targetTier: currentTier };
    }
    return {
      gameplay: {
        ...gameplay,
        evolutionGemPickups: [],
        pendingEvolutionChoice: false,
      },
      targetLevel: gameplay.level,
      targetTier: currentTier,
    };
  }

  const nextTier = target.targetTier;
  const nextLevel = target.targetLevel;
  const nextAffinity: AffinityPath | null =
    nextTier === 0 ? null : gameplay.affinityPath;
  const nextTier2FormId =
    nextTier >= 2 ? (gameplay.evolutionTier2FormId ?? null) : null;
  const nextTier3FormId =
    nextTier >= 3 ? (gameplay.evolutionTier3FormId ?? null) : null;
  let nextFormId: string | null = null;
  if (nextTier === 2) {
    nextFormId = nextTier2FormId;
  } else if (nextTier === 3) {
    nextFormId = nextTier3FormId;
  }

  const levelsLost = Math.max(0, gameplay.level - nextLevel);
  const nextUnspentStatPoints = Math.max(
    0,
    gameplay.unspentStatPoints - levelsLost * STAT_POINTS_PER_LEVEL,
  );
  const nextStats = computeDerivedStats(
    nextLevel,
    gameplay.collectedItems,
    nextAffinity,
    DEFAULT_WANDERER_CONFIG,
    gameplay.allocatedStats,
    gameplay.activeCustomPassives ?? [],
    null,
    nextTier,
    nextFormId,
    nextTier2FormId,
    nextTier3FormId,
  );

  // Strip evolution class abilities from slots locked at `nextTier` (and all
  // slots when returning to base Tier 0, restoring Punch if LMB is emptied).
  const baseMap: Partial<Record<HotbarSlotIndex, ActiveAbilityDefinition>> = {
    ...(gameplay.equippedAbilitySlotMap ?? {}),
  };
  if (!gameplay.equippedAbilitySlotMap) {
    for (const [idx, existing] of gameplay.equippedAbilities.entries()) {
      if (idx <= 3) {
        baseMap[idx as HotbarSlotIndex] = existing;
      }
    }
  }
  for (const slot of HOTBAR_SLOT_INDICES) {
    if (isClassAbility(baseMap[slot]) && (nextTier === 0 || slot > nextTier)) {
      delete baseMap[slot];
    }
  }
  if (nextTier === 0 && !baseMap[0]) {
    baseMap[0] = DEFAULT_PUNCH_ABILITY;
  }
  const dense: ActiveAbilityDefinition[] = [];
  for (const slot of HOTBAR_SLOT_INDICES) {
    const slotAbility = baseMap[slot];
    if (slotAbility) dense.push(slotAbility);
  }

  const spec =
    nextTier !== 0 && nextAffinity
      ? getEvolutionTierSpec(
          nextAffinity,
          nextTier,
          nextFormId,
          nextTier2FormId,
          nextTier3FormId,
        )
      : null;

  const cleanedPowerLab: PowerLabRuntimeState | undefined = gameplay.powerLab
    ? {
        ...gameplay.powerLab,
        activeBurrow: null,
        activeLeap: null,
        activeMovementEffects: [],
        movementForm: {
          phaseRemainingSeconds: 0,
          transformKind: null,
          transformRemainingSeconds: 0,
          transformSpeedMultiplier: 1,
        },
      }
    : undefined;

  let nextGameplay: GameplayState = {
    ...gameplay,
    affinityPath: nextAffinity,
    companions: gameplay.companions.filter((comp) => !comp.isTemporary),
    equippedAbilities: dense,
    equippedAbilitySlotMap: baseMap,
    evolutionFormId: spec ? (spec.formId ?? nextFormId) : null,
    evolutionGemPickups: [],
    evolutionRuntime: undefined,
    evolutionTier: nextTier,
    evolutionTier2FormId: nextTier2FormId,
    evolutionTier3FormId: nextTier3FormId,
    level: nextLevel,
    levelUpCelebrationSeconds: 0,
    nextEffectId: gameplay.nextEffectId + 1,
    pendingEvolutionChoice: false,
    playerProjectiles: gameplay.playerProjectiles.filter(
      (proj) =>
        !proj.isStationaryBoulder && !proj.visualSlot?.startsWith("evo-"),
    ),
    powerLab: cleanedPowerLab,
    stats: nextStats,
    toast: {
      accentColor: spec?.color ?? "#64748b",
      body: spec
        ? `Reverted to ${spec.name} · Lv. ${nextLevel}`
        : `Reverted to base form · Lv. ${nextLevel}`,
      id: `evo-revert:${nextTier}:${gameplay.nextEffectId}`,
      remainingSeconds: 3.5,
      target: { page: "Character" },
      title: spec
        ? `Tier ${nextTier} Evolution · Lv. ${nextLevel}`
        : `Base Form · Lv. ${nextLevel}`,
    },
    unspentStatPoints: nextUnspentStatPoints,
    xp: 0,
    xpToNextLevel: getXpForNextLevel(nextLevel),
  };

  if (gameplay.equippedMovementAbility?.id.startsWith("evo-move-")) {
    const restoredMove =
      nextTier !== 0 && nextAffinity
        ? buildClassMovementAbilityForEvolution(
            nextAffinity,
            nextTier,
            nextFormId,
          )
        : undefined;
    nextGameplay = setEquippedMovementAbility(nextGameplay, restoredMove);
  }

  return {
    gameplay: nextGameplay,
    targetLevel: nextLevel,
    targetTier: nextTier,
  };
}

/**
 * Selects an authored custom evolution choice registered by a release overlay.
 * Enforces branch lock (cannot re-choose once an evolution is chosen) and
 * unlock level gating, and cleanly resets on a new run.
 * @param gameplay - Current gameplay state
 * @param evolutionId - `contentDefId` or `branchId` of the custom evolution choice
 * @param playerPos - Current player position for visual burst effect
 * @returns Updated gameplay state and any immediate max-HP heal delta
 */
export function selectCustomEvolutionChoice(
  gameplay: GameplayState,
  evolutionId: string,
  playerPos: GridPoint = { x: 0, y: 0 },
): { gameplay: GameplayState; healAmount: number } {
  if (
    gameplay.runStatus === "dead" ||
    gameplay.chosenCustomEvolutionId ||
    gameplay.affinityPath !== null
  ) {
    return { gameplay, healAmount: 0 };
  }
  const choice = gameplay.customEvolutions?.find(
    (entry) =>
      entry.contentDefId === evolutionId || entry.branchId === evolutionId,
  );
  if (!choice) {
    return { gameplay, healAmount: 0 };
  }
  if (gameplay.level < choice.unlockLevel) {
    return { gameplay, healAmount: 0 };
  }
  const nextAffinity: AffinityPath | null =
    choice.parentBranch !== "any" ? choice.parentBranch : gameplay.affinityPath;
  const nextStats = computeDerivedStats(
    gameplay.level,
    gameplay.collectedItems,
    nextAffinity,
    DEFAULT_WANDERER_CONFIG,
    gameplay.allocatedStats,
    gameplay.activeCustomPassives ?? [],
    choice,
    gameplay.evolutionTier,
    gameplay.evolutionFormId,
    gameplay.evolutionTier2FormId,
    gameplay.evolutionTier3FormId,
  );
  const hpDelta = Math.max(0, nextStats.maxHealth - gameplay.stats.maxHealth);
  const nextIdRef = { value: gameplay.nextEffectId };
  const floatingTexts = [...gameplay.floatingTexts];
  pushFloatingText(
    floatingTexts,
    nextIdRef,
    { x: playerPos.x, y: playerPos.y + 0.6 },
    `EVOLVED · ${choice.name.toUpperCase()}!`,
    choice.accentColor,
  );
  const burstEffect: ActiveAttackEffect = {
    affinity: nextAffinity,
    angle: 0,
    color: choice.accentColor,
    durationSeconds: 0.65,
    id: `custom-evo-${nextIdRef.value}`,
    kind: "nova",
    origin: { ...playerPos },
    radius: 3.6,
    remainingSeconds: 0.65,
  };
  nextIdRef.value += 1;
  return {
    gameplay: {
      ...gameplay,
      activeEffects: [...gameplay.activeEffects, burstEffect],
      affinityPath: nextAffinity,
      chosenCustomEvolutionId: choice.contentDefId,
      evolutionGemPickups: [],
      floatingTexts,
      nextEffectId: nextIdRef.value,
      pendingEvolutionChoice: false,
      stats: nextStats,
      toast: {
        accentColor: choice.accentColor,
        body: choice.description,
        id: `evo-choice:${choice.contentDefId}:${nextIdRef.value}`,
        remainingSeconds: 5,
        target: { page: "Character" },
        title: `Evolution Chosen · ${choice.name}`,
      },
    },
    healAmount: hpDelta,
  };
}

/**
 * Grants or refreshes a custom passive/aura from a release overlay.
 * Enforces `maxStacks`, refreshes finite durations cleanly, activates any
 * linked passive or aura, and recomputes stats deterministically.
 * @param gameplay - Current gameplay state
 * @param grant - Custom passive grant descriptor
 * @returns Updated gameplay state with active passive and recomputed stats
 */
export function grantCustomPassive(
  gameplay: GameplayState,
  grant: CustomPassiveGrant,
): GameplayState {
  if (grant.mode === "reskin") {
    return gameplay;
  }
  const existingList = gameplay.activeCustomPassives ?? [];
  const existingIdx = existingList.findIndex((entry) => entry.id === grant.id);
  const maxStacks = Math.max(1, grant.maxStacks ?? 1);
  let nextList: ActiveCustomPassive[];

  if (existingIdx >= 0) {
    const existing = existingList[existingIdx];
    if (!existing) return gameplay;
    const nextStacks = Math.min(maxStacks, existing.stacks + 1);
    const refreshed: ActiveCustomPassive = {
      ...grant,
      remainingSeconds: grant.durationSeconds,
      stacks: nextStacks,
    };
    nextList = existingList.map((entry, idx) =>
      idx === existingIdx ? refreshed : entry,
    );
  } else {
    nextList = [
      ...existingList,
      {
        ...grant,
        remainingSeconds: grant.durationSeconds,
        stacks: 1,
      },
    ];
  }

  let next: GameplayState = {
    ...gameplay,
    activeCustomPassives: nextList,
  };
  if (grant.passive) {
    next = addPassive(next, grant.passive);
  }
  if (grant.auraId) {
    next = activateAura(next, grant.auraId);
  }
  return {
    ...next,
    stats: recomputeGameplayStats(next),
  };
}

/** Result returned by `interactWithCustomProp`. */
export interface CustomPropInteractionResult {
  gameplay: GameplayState;
  interacted: boolean;
  prop: CustomWorldPropRuntime | null;
  rewardContentId?: string;
}

/**
 * Interacts with the closest eligible custom world prop (shrine, NPC, or lore
 * marker) inside its `interactionRadius`.
 * - Enforces `repeatPolicy: "once"` vs `"repeatable"`.
 * - Records first discovery in `discoveredCustomPropIds` without duplicates.
 * - Updates `runStats.loreFound` on first discovery and emits a discovery `toast`.
 *
 * @param gameplay - Current gameplay state
 * @param playerPos - Current player world coordinate
 * @returns Updated gameplay state, interaction flag, matched prop, and optional reward content id
 */
export function interactWithCustomProp(
  gameplay: GameplayState,
  playerPos: GridPoint,
): CustomPropInteractionResult {
  if (gameplay.runStatus === "dead") {
    return { gameplay, interacted: false, prop: null };
  }
  const props = gameplay.customProps;
  if (!props || props.length === 0) {
    return { gameplay, interacted: false, prop: null };
  }

  const discovered = gameplay.discoveredCustomPropIds ?? [];
  let closestProp: CustomWorldPropRuntime | null = null;
  let closestDist = Number.POSITIVE_INFINITY;

  for (const prop of props) {
    if (!prop.interactable || prop.interactionRadius <= 0) continue;
    const alreadyDiscovered = discovered.includes(prop.id);
    if (prop.repeatPolicy === "once" && alreadyDiscovered) continue;
    const dist = Math.hypot(
      playerPos.x - prop.position.x,
      playerPos.y - prop.position.y,
    );
    if (dist <= prop.interactionRadius && dist < closestDist) {
      closestDist = dist;
      closestProp = prop;
    }
  }

  if (!closestProp) {
    return { gameplay, interacted: false, prop: null };
  }

  const isFirstDiscovery = !discovered.includes(closestProp.id);
  const nextDiscovered = isFirstDiscovery
    ? [...discovered, closestProp.id]
    : discovered;
  const nextLoreFound = isFirstDiscovery
    ? gameplay.runStats.loreFound + 1
    : gameplay.runStats.loreFound;
  const body =
    closestProp.loreText ??
    closestProp.promptText ??
    `Discovered ${closestProp.name}.`;

  return {
    gameplay: {
      ...gameplay,
      discoveredCustomPropIds: nextDiscovered,
      runStats: {
        ...gameplay.runStats,
        loreFound: nextLoreFound,
      },
      toast: {
        accentColor: "#9f7a4d",
        body,
        remainingSeconds: 5.5,
        title: closestProp.name,
      },
    },
    interacted: true,
    prop: closestProp,
    rewardContentId: closestProp.rewardContentId,
  };
}

/**
 * Summons a custom authored companion while honoring `maxCompanions`,
 * wiring its `visualSet`, combat role, stats, range, and optional lifespan.
 * @param gameplay - Current gameplay state
 * @param spawn - Custom companion spawn descriptor
 * @param playerPos - Current player position used for formation anchoring
 * @param resolveCollision - Optional world collision clamp for the spawn point
 * @returns Updated gameplay state (unchanged if at companion slot cap)
 */
export function summonCustomCompanion(
  gameplay: GameplayState,
  spawn: CustomCompanionSpawn,
  playerPos: GridPoint = spawn.point,
  resolveCollision?: (point: GridPoint) => GridPoint,
): GameplayState {
  const maxCap = Math.max(1, gameplay.maxCompanions);
  const permanentCompanions = gameplay.companions.filter((c) => !c.isTemporary);
  if (permanentCompanions.length >= maxCap) {
    return gameplay;
  }
  const anchorPos = resolveCollision ? resolveCollision(playerPos) : playerPos;
  const archetype =
    COMPANION_ARCHETYPES[spawn.archetypeId] ??
    COMPANION_ARCHETYPES["meadow-pup"];
  const nextIdRef = { value: gameplay.nextEffectId };
  const totalAfter = gameplay.companions.length + 1;
  const created = createCompanionInstance(
    {
      ...archetype,
      bodyColor: spawn.color,
      combatRole: spawn.combatRole,
      id: spawn.id,
      lifetimeSeconds: spawn.lifetimeSeconds,
      name: spawn.name,
      stats: {
        ...archetype.stats,
        attackDamage: Math.max(1, spawn.attackDamage),
        attackRange: Math.max(0.8, spawn.attackRange),
        maxHealth: Math.max(1, spawn.maxHealth),
        moveSpeed: Math.max(0.5, spawn.moveSpeed),
      },
    },
    gameplay.companionModifiers,
    anchorPos,
    gameplay.companions.length,
    totalAfter,
    nextIdRef,
  );
  const customComp: CompanionInstance = {
    ...created,
    contentDefId: spawn.contentDefId,
    iconUrl: spawn.iconUrl,
    ownerPlayerId: "player",
    position: resolveCollision
      ? resolveCollision(created.position)
      : created.position,
    visualSet: spawn.visualSet,
  };
  return {
    ...gameplay,
    companions: [...gameplay.companions, customComp],
    nextEffectId: nextIdRef.value,
  };
}

const MAX_FLOATING_TEXTS = 28;
const MAX_ACTIVE_EFFECTS = 32;

/**
 * Appends a floating text and increments the id counter on a mutable draft,
 * enforcing a strict frame-budget cap so heavy combat bursts never stall GC.
 */
function pushFloatingText(
  texts: FloatingText[],
  nextIdRef: { value: number },
  point: GridPoint,
  text: string,
  color: string,
  emphasis: FloatingText["emphasis"] = "normal",
): void {
  const durationSeconds = emphasis === "player-hurt" ? 0.8 : 0.7;
  texts.push({
    color,
    durationSeconds,
    emphasis,
    id: `ft-${nextIdRef.value}`,
    point: { x: point.x, y: point.y + 0.55 },
    remainingSeconds: durationSeconds,
    text,
  });
  if (texts.length > MAX_FLOATING_TEXTS) {
    texts.shift();
  }
  nextIdRef.value += 1;
}

/**
 * Records a defeated enemy's visual death entry and impact shockwave ring,
 * returning updated hit-stop and camera shake parameters.
 * @param enemy - Enemy defeated on this frame
 * @param knockbackDir - Normalized recoil direction away from the killing blow
 * @param dyingEnemies - Mutable list receiving the visual death record
 * @param activeEffects - Mutable list receiving the radial death burst effect
 * @param nextIdRef - Mutable id counter
 * @returns Hit-stop duration, shake duration, and shake intensity for this kill
 */
const COMBAT_SHARD_COLOR = "#38bdf8";

/**
 * Spawns deterministic Ink Shards bursting outward from a struck or defeated enemy.
 * @param shards - Mutable target shard array
 * @param nextIdRef - Monotonic effect id counter
 * @param origin - World coordinate where the shards pop loose
 * @param count - Number of shards to spawn
 * @param manaValue - Mana granted by each collected shard
 * @param color - Visual accent color of the shard
 */
function spawnCombatShards(
  shards: CombatShard[],
  nextIdRef: { value: number },
  origin: GridPoint,
  count: number,
  manaValue: number,
  color = COMBAT_SHARD_COLOR,
): void {
  const safeCount = Math.max(0, Math.floor(count));
  const baseAngle = nextIdRef.value * 1.17;
  for (let i = 0; i < safeCount; i += 1) {
    const angle = baseAngle + (i * Math.PI * 2) / Math.max(1, safeCount);
    const speed = 2.1 + (i % 3) * 0.45;
    shards.push({
      color,
      id: `shard-${nextIdRef.value}`,
      manaValue,
      position: { ...origin },
      remainingSeconds: COMBAT_SHARD_LIFETIME_SECONDS,
      velocity: {
        x: Math.cos(angle) * speed,
        y: Math.sin(angle) * speed,
      },
    });
    nextIdRef.value += 1;
  }
}

/**
 * Advances active Ink Shards: damps pop-out velocity, magnetically pulls nearby
 * shards into the player (even wider while dodging), and collects shards in range.
 * @param shards - Current active shards
 * @param dt - Elapsed tick seconds
 * @param playerPos - Current player world position
 * @param playerIsDodging - Whether the player is mid-dodge (widens magnet pull)
 * @returns Collected mana total and remaining uncollected shards
 */
function stepCombatShards(
  shards: readonly CombatShard[],
  dt: number,
  playerPos: GridPoint,
  playerIsDodging: boolean,
): { collectedMana: number; remainingShards: CombatShard[] } {
  if (shards.length === 0) {
    return { collectedMana: 0, remainingShards: [] };
  }
  const magnetRadius = playerIsDodging
    ? COMBAT_SHARD_MAGNET_RADIUS * 1.45
    : COMBAT_SHARD_MAGNET_RADIUS;
  const damping = Math.exp(-dt * 5.2);
  let collectedMana = 0;
  const remainingShards: CombatShard[] = [];

  for (const shard of shards) {
    const nextRemaining = shard.remainingSeconds - dt;
    if (nextRemaining <= 0) continue;

    let vx = shard.velocity.x * damping;
    let vy = shard.velocity.y * damping;
    const dx = playerPos.x - shard.position.x;
    const dy = playerPos.y - shard.position.y;
    const dist = Math.hypot(dx, dy);

    if (dist <= COMBAT_SHARD_COLLECT_RADIUS) {
      collectedMana += shard.manaValue;
      continue;
    }

    if (dist <= magnetRadius && dist > 0.001) {
      const pullSpeed = playerIsDodging ? 11.5 : 8.2;
      const pullBlend = Math.min(1, dt * 10);
      vx += ((dx / dist) * pullSpeed - vx) * pullBlend;
      vy += ((dy / dist) * pullSpeed - vy) * pullBlend;
    }

    const nextPos = {
      x: shard.position.x + vx * dt,
      y: shard.position.y + vy * dt,
    };
    const postDist = Math.hypot(
      playerPos.x - nextPos.x,
      playerPos.y - nextPos.y,
    );
    if (postDist <= COMBAT_SHARD_COLLECT_RADIUS) {
      collectedMana += shard.manaValue;
      continue;
    }

    remainingShards.push({
      ...shard,
      position: nextPos,
      remainingSeconds: nextRemaining,
      velocity: { x: vx, y: vy },
    });
  }

  return { collectedMana, remainingShards };
}

function recordEnemyDeath(
  enemy: EnemyInstance,
  knockbackDir: GridPoint,
  dyingEnemies: DyingEnemy[],
  activeEffects: ActiveAttackEffect[],
  nextIdRef: { value: number },
  combatShards?: CombatShard[],
): {
  hitStopSeconds: number;
  screenShakeIntensity: number;
  screenShakeSeconds: number;
} {
  const arch = ENEMY_ARCHETYPES[enemy.kind];
  const hasCustomDeathStrip = Boolean(
    enemy.visualSet?.slots.some((slot) => slot.slotId === "death"),
  );
  const deferDropUntilComplete =
    enemy.isAlpha && !enemy.isBoss && hasCustomDeathStrip;
  let durationSeconds = ENEMY_DEATH_DURATION_SECONDS;
  if (enemy.isBoss) {
    durationSeconds = BOSS_DEATH_DURATION_SECONDS;
  } else if (deferDropUntilComplete) {
    durationSeconds = ALPHA_DEATH_DURATION_SECONDS;
  }
  const seed = nextIdRef.value * 1.6180339;
  const dir = normalizeDir(knockbackDir);

  const bodyShape = enemy.construct
    ? resolveEnemyBodyShape(enemy.construct)
    : undefined;
  dyingEnemies.push({
    accentColor: enemy.construct?.accentColor,
    bodyShape,
    deferDropUntilComplete,
    durationSeconds,
    enemyId: enemy.id,
    facing: enemy.facing,
    id: `dying-${enemy.id}-${nextIdRef.value}`,
    isAlpha: enemy.isAlpha,
    isBoss: enemy.isBoss,
    kind: enemy.kind,
    knockbackDir: dir,
    pendingDrop: { enemyId: enemy.id, isAlpha: Boolean(enemy.isAlpha) },
    position: { ...enemy.position },
    remainingSeconds: durationSeconds,
    seed,
    visualSet: enemy.visualSet,
  });
  nextIdRef.value += 1;

  activeEffects.push({
    affinity: null,
    angle: Math.atan2(dir.y, dir.x),
    color: arch.bodyColor,
    durationSeconds: enemy.isBoss ? 0.62 : 0.36,
    id: `death-fx-${nextIdRef.value}`,
    kind: "death",
    origin: { ...enemy.position },
    radius: enemy.isBoss ? arch.radius * 3.1 : arch.radius * 2.6,
    remainingSeconds: enemy.isBoss ? 0.62 : 0.36,
  });
  nextIdRef.value += 1;

  if (combatShards) {
    const shardCount = enemy.isBoss || enemy.isAlpha ? 4 : 2;
    spawnCombatShards(
      combatShards,
      nextIdRef,
      enemy.position,
      shardCount,
      COMBAT_SHARD_KILL_MANA,
    );
  }

  return {
    hitStopSeconds: enemy.isBoss
      ? BOSS_DEATH_HITSTOP_SECONDS
      : ENEMY_DEATH_HITSTOP_SECONDS,
    screenShakeIntensity: enemy.isBoss
      ? BOSS_DEATH_SHAKE_INTENSITY
      : ENEMY_DEATH_SHAKE_INTENSITY,
    screenShakeSeconds: enemy.isBoss
      ? BOSS_DEATH_SHAKE_SECONDS
      : ENEMY_DEATH_SHAKE_SECONDS,
  };
}

/**
 * Merges a new kill's shake into the current camera shake state.
 * @param currentSeconds - Remaining shake duration
 * @param currentIntensity - Current shake pixel amplitude
 * @param nextSeconds - Candidate shake duration
 * @param nextIntensity - Candidate shake pixel amplitude
 * @returns Combined shake duration and intensity
 */
function mergeShake(
  currentSeconds: number,
  currentIntensity: number,
  nextSeconds: number,
  nextIntensity: number,
): { intensity: number; seconds: number } {
  return {
    intensity: Math.max(currentIntensity, nextIntensity),
    seconds: Math.max(currentSeconds, nextSeconds),
  };
}

/**
 * Applies XP gains and handles one or more level-ups cleanly, awarding
 * allocatable stat points and spawning a golden shockwave celebration.
 */
function applyXpGain(
  level: number,
  xp: number,
  xpToNextLevel: number,
  gainedXp: number,
  collectedItems: readonly ItemDefinition[],
  affinityPath: AffinityPath | null,
  allocatedStats: AllocatedStats,
  unspentStatPoints: number,
  playerPos: GridPoint,
  floatingTexts: FloatingText[],
  activeEffects: ActiveAttackEffect[],
  nextIdRef: { value: number },
  events: GameplayEvent[],
  evolutionTier: EvolutionTier = affinityPath ? 1 : 0,
  hasCustomEvolution = false,
  activeCustomPassives: readonly ActiveCustomPassive[] = [],
  chosenCustomEvolution: CustomEvolutionChoice | null = null,
  evolutionFormId?: string | null,
  evolutionTier2FormId?: string | null,
  evolutionTier3FormId?: string | null,
): {
  celebrationSeconds: number;
  healAmount: number;
  level: number;
  stats: DerivedCharacterStats;
  toast: DiscoveryToast | null;
  triggeredEvolution: boolean;
  unspentStatPoints: number;
  xp: number;
  xpToNextLevel: number;
} {
  let nextLevel = level;
  let nextXp = xp + gainedXp;
  let nextThreshold = xpToNextLevel;
  let nextUnspent = unspentStatPoints;
  let healAmount = 0;
  let celebrationSeconds = 0;
  let toast: DiscoveryToast | null = null;
  let triggeredEvolution = false;

  while (nextLevel < MAX_CHARACTER_LEVEL && nextXp >= nextThreshold) {
    nextXp -= nextThreshold;
    nextLevel += 1;
    nextThreshold = getXpForNextLevel(nextLevel);
    nextUnspent += STAT_POINTS_PER_LEVEL;
    healAmount += LEVEL_UP_HEAL_AMOUNT;
    celebrationSeconds = 4.5;
    events.push("level-up");
    const stage = getCharacterVisualStage(nextLevel);
    const unlockedTier = getUnlockedEvolutionTierForLevel(nextLevel);
    const unlockedNewEvolution =
      !hasCustomEvolution && unlockedTier > evolutionTier;
    if (unlockedNewEvolution) {
      triggeredEvolution = true;
    }
    activeEffects.push({
      affinity: null,
      angle: 0,
      color: "#facc15",
      durationSeconds: 1.45,
      id: `lvlup-${nextIdRef.value}`,
      kind: "levelup",
      origin: { ...playerPos },
      radius: 3.4,
      remainingSeconds: 1.45,
    });
    nextIdRef.value += 1;
    let levelUpLabel = `LEVEL ${nextLevel}! +${STAT_POINTS_PER_LEVEL} PTS`;
    if (unlockedNewEvolution) {
      levelUpLabel = `LEVEL ${nextLevel}! EVOLUTION READY!`;
    } else if (nextLevel === MAX_CHARACTER_LEVEL) {
      levelUpLabel = `LEVEL ${MAX_CHARACTER_LEVEL} · MAX!`;
    }
    pushFloatingText(
      floatingTexts,
      nextIdRef,
      { x: playerPos.x, y: playerPos.y + 0.5 },
      levelUpLabel,
      "#facc15",
    );
    toast = unlockedNewEvolution
      ? {
          accentColor: "#eab308",
          body: `Tier ${unlockedTier} Evolution unlocked! Click the Evolution banner to upgrade your class & RMB ability.`,
          id: `level-evo:${nextLevel}:${nextIdRef.value}`,
          remainingSeconds: 6,
          target: { page: "Character" },
          title: `EVOLUTION READY — Level ${nextLevel}!`,
        }
      : {
          accentColor: "#eab308",
          body: `+${STAT_POINTS_PER_LEVEL} Stat Points · Click your portrait or press [C] to allocate (${stage.label})`,
          id: `level-up:${nextLevel}:${nextIdRef.value}`,
          remainingSeconds: 5,
          target: { page: "Character" },
          title: `LEVEL UP — Level ${nextLevel}!`,
        };
  }
  if (nextLevel >= MAX_CHARACTER_LEVEL) {
    nextLevel = MAX_CHARACTER_LEVEL;
    nextXp = 0;
    nextThreshold = getXpForNextLevel(MAX_CHARACTER_LEVEL);
  }

  // Self-heal evolution eligibility if a milestone was reached earlier without opening the prompt
  const postLoopUnlockedTier = getUnlockedEvolutionTierForLevel(nextLevel);
  if (!hasCustomEvolution && postLoopUnlockedTier > evolutionTier) {
    triggeredEvolution = true;
    if (!toast) {
      celebrationSeconds = Math.max(celebrationSeconds, 4.5);
      toast = {
        accentColor: "#eab308",
        body: `Tier ${postLoopUnlockedTier} Evolution unlocked! Click the Evolution banner to upgrade your class & RMB ability.`,
        id: `level-evo-post:${nextLevel}:${nextIdRef.value}`,
        remainingSeconds: 6,
        target: { page: "Character" },
        title: `EVOLUTION READY — Level ${nextLevel}!`,
      };
    }
  }

  return {
    celebrationSeconds,
    healAmount,
    level: nextLevel,
    stats: computeDerivedStats(
      nextLevel,
      collectedItems,
      affinityPath,
      DEFAULT_WANDERER_CONFIG,
      allocatedStats,
      activeCustomPassives,
      chosenCustomEvolution,
      evolutionTier,
      evolutionFormId,
      evolutionTier2FormId,
      evolutionTier3FormId,
    ),
    toast,
    triggeredEvolution,
    unspentStatPoints: nextUnspent,
    xp: nextXp,
    xpToNextLevel: nextThreshold,
  };
}

/**
 * Applies damage + affinity status effect + knockback to a single enemy,
 * returning updated enemy or `null` if defeated.
 */
function damageEnemy(
  enemy: EnemyInstance,
  damage: number,
  affinity: AffinityPath | null,
  stats: DerivedCharacterStats,
  knockbackDir: GridPoint,
  knockbackDist: number,
  resolveCollision: (point: GridPoint) => GridPoint,
  floatingTexts: FloatingText[],
  nextIdRef: { value: number },
  events: GameplayEvent[],
  options?: {
    extraStatuses?: readonly MeleeStatusApplication[];
    isCrit?: boolean;
  },
): {
  alphaBonusPoints: number;
  enemy: EnemyInstance | null;
  wasBoss: boolean;
  xpAwarded: number;
} {
  if (
    isBossDormant(enemy) ||
    (enemy.isBoss && enemy.bossActivated && (enemy.bossRevealSeconds ?? 0) > 0)
  ) {
    return {
      alphaBonusPoints: 0,
      enemy,
      wasBoss: false,
      xpAwarded: 0,
    };
  }
  let totalDamage = Math.round(
    damage * relicDamageMultiplier(stats.wildsTraits, enemy),
  );
  let nextBehaviorState = enemy.behaviorState;
  let nextBossRuntime = enemy.bossRuntime;
  let traitKnockbackMult = 1;
  if (enemy.bossConstruct && enemy.bossRuntime) {
    const incomingAngle = Math.atan2(-knockbackDir.y, -knockbackDir.x);
    const bossHit = evaluateBossIncomingHit(
      enemy.bossConstruct,
      enemy.bossRuntime,
      incomingAngle,
    );
    if (bossHit.feedbackText) {
      pushFloatingText(
        floatingTexts,
        nextIdRef,
        { x: enemy.position.x, y: enemy.position.y + 0.6 },
        bossHit.feedbackText,
        bossHit.feedbackColor,
        "heavy",
      );
    }
    if (bossHit.absorbed) {
      return {
        alphaBonusPoints: 0,
        enemy,
        wasBoss: false,
        xpAwarded: 0,
      };
    }
    if (bossHit.nextPostureMeter !== undefined || bossHit.postureBroken) {
      nextBossRuntime = {
        ...enemy.bossRuntime,
        postureMeter:
          bossHit.nextPostureMeter ?? enemy.bossRuntime.postureMeter,
        vulnerableRemainingSeconds: bossHit.postureBroken
          ? Math.max(enemy.bossRuntime.vulnerableRemainingSeconds, 2.4)
          : enemy.bossRuntime.vulnerableRemainingSeconds,
      };
    }
    totalDamage = Math.max(
      1,
      Math.round(totalDamage * bossHit.damageMultiplier),
    );
    traitKnockbackMult *= bossHit.knockbackMultiplier;
  }
  if (enemy.construct && enemy.behaviorState) {
    const attackOrigin = {
      x: enemy.position.x - knockbackDir.x * 1.6,
      y: enemy.position.y - knockbackDir.y * 1.6,
    };
    const traitRes = evaluateIncomingDamageTraits(
      enemy.construct,
      enemy.behaviorState,
      totalDamage,
      attackOrigin,
      enemy.position,
      enemy.stunRemainingSeconds > 0,
    );
    nextBehaviorState = traitRes.nextRuntime;
    traitKnockbackMult *= traitRes.knockbackMult;
    if (traitRes.feedbackText) {
      pushFloatingText(
        floatingTexts,
        nextIdRef,
        { x: enemy.position.x, y: enemy.position.y + 0.45 },
        traitRes.feedbackText,
        traitRes.feedbackColor,
      );
    }
    if (traitRes.absorbed) {
      return {
        alphaBonusPoints: 0,
        enemy: {
          ...enemy,
          behaviorState: nextBehaviorState,
        },
        wasBoss: false,
        xpAwarded: 0,
      };
    }
    totalDamage = traitRes.finalDamage;
  }

  let burnRemaining = enemy.burnRemainingSeconds;
  let burnDps = enemy.burnDamagePerSecond;
  let burnStacks =
    enemy.burnRemainingSeconds > 0 ? Math.max(1, enemy.burnStacks ?? 1) : 0;
  let chillRemaining = enemy.chillRemainingSeconds;
  let bleedRemaining = enemy.bleedRemainingSeconds;
  let bleedDps = enemy.bleedDamagePerSecond;
  let poisonRemaining = enemy.poisonRemainingSeconds;
  let poisonDps = enemy.poisonDamagePerSecond;
  let poisonStacks = enemy.poisonStacks;
  let confusionBuildup = enemy.confusionBuildup;
  let confusionRemaining = enemy.confusionRemainingSeconds;
  let stunRemaining = enemy.stunRemainingSeconds;
  let telegraphRemaining = enemy.telegraphRemainingSeconds;
  let telegraphTarget = enemy.telegraphTarget;

  if (affinity === "ember") {
    burnRemaining = Math.max(burnRemaining, 2.5);
    burnDps = Math.max(burnDps, stats.burnDamagePerSecond);
    burnStacks = Math.max(burnStacks, 1);
  } else if (affinity === "frost") {
    chillRemaining = Math.max(chillRemaining, 2.5);
    totalDamage += stats.frostBonusDamage;
  }

  for (const status of options?.extraStatuses ?? []) {
    if (status.kind === "burn") {
      if (status.stack) {
        const prevStacks = burnRemaining > 0 ? Math.max(1, burnStacks) : 0;
        burnStacks = Math.min(MAX_BURN_STACKS, prevStacks + 1);
        const stackedCap = Math.max(
          burnDps,
          status.magnitude * MAX_BURN_STACKS,
        );
        burnDps =
          prevStacks > 0
            ? Math.min(stackedCap, burnDps + status.magnitude)
            : Math.max(burnDps, status.magnitude);
        burnRemaining = Math.max(burnRemaining, status.durationSeconds);
        if (burnStacks > 1) {
          pushFloatingText(
            floatingTexts,
            nextIdRef,
            { x: enemy.position.x, y: enemy.position.y + 0.42 },
            `BURN ×${burnStacks}`,
            "#fb923c",
          );
        }
      } else {
        burnRemaining = Math.max(burnRemaining, status.durationSeconds);
        burnDps = Math.max(burnDps, status.magnitude);
        burnStacks = Math.max(burnStacks, 1);
      }
    } else if (status.kind === "chill") {
      chillRemaining = Math.max(chillRemaining, status.durationSeconds);
    } else if (status.kind === "bleed") {
      bleedRemaining = Math.max(bleedRemaining, status.durationSeconds);
      bleedDps = Math.max(bleedDps, status.magnitude);
    } else if (status.kind === "poison") {
      poisonStacks = Math.min(MAX_POISON_STACKS, poisonStacks + 1);
      poisonRemaining = Math.max(poisonRemaining, status.durationSeconds);
      poisonDps = Math.max(poisonDps, status.magnitude);
    } else if (status.kind === "confusion") {
      if (confusionRemaining <= 0) {
        const gain = enemy.isBoss ? status.magnitude * 0.65 : status.magnitude;
        confusionBuildup = Math.min(
          CONFUSION_BUILDUP_THRESHOLD,
          confusionBuildup + Math.max(10, gain),
        );
        if (confusionBuildup >= CONFUSION_BUILDUP_THRESHOLD) {
          confusionBuildup = 0;
          confusionRemaining = enemy.isBoss
            ? status.durationSeconds * 0.55
            : status.durationSeconds;
          telegraphRemaining = 0;
          telegraphTarget = null;
          pushFloatingText(
            floatingTexts,
            nextIdRef,
            { x: enemy.position.x, y: enemy.position.y + 0.35 },
            "CONFUSED!",
            "#c084fc",
            "heavy",
          );
        }
      }
    } else if (status.kind === "stun") {
      const stunDuration = enemy.isBoss
        ? status.durationSeconds * 0.4
        : status.durationSeconds;
      stunRemaining = Math.max(stunRemaining, stunDuration);
      telegraphRemaining = 0;
      telegraphTarget = null;
    }
  }

  if (enemy.resistances) {
    const damageKey = affinity ?? "physical";
    const resistance =
      enemy.resistances[damageKey] ?? enemy.resistances.all ?? 0;
    if (
      typeof resistance === "number" &&
      Number.isFinite(resistance) &&
      resistance !== 0
    ) {
      totalDamage = Math.max(1, Math.round(totalDamage * (1 - resistance)));
    }
  }

  const hasPendingRebirth =
    Boolean(
      enemy.bossConstruct?.phases
        .slice(1)
        .some((p) => p.transition === "rebirth-bar"),
    ) && !enemy.bossRuntime?.rebirthTriggered;
  const isImmortalDummy = Boolean(
    enemy.construct?.interactionTraits.includes("target-dummy"),
  );
  const nextHealth =
    hasPendingRebirth || isImmortalDummy
      ? Math.max(1, enemy.health - totalDamage)
      : Math.max(0, enemy.health - totalDamage);
  const isCrit = Boolean(options?.isCrit);
  const dmgColor = isCrit
    ? "#facc15"
    : affinity
      ? stats.attackColor
      : "#ef4444";
  pushFloatingText(
    floatingTexts,
    nextIdRef,
    enemy.position,
    isCrit ? `CRIT -${totalDamage}!` : `-${totalDamage}`,
    dmgColor,
    "heavy",
  );
  events.push("enemy-hit");
  const material = enemyImpactMaterial(enemy);
  if (material) events.push(material);
  if (isCrit) events.push("crit");

  if (nextHealth <= 0) {
    const xpAwarded = enemyKillXp(enemy);
    if (xpAwarded > 0 || enemy.isAlpha) {
      const bonusText = enemy.isAlpha
        ? `+${xpAwarded} XP · +1 PT!`
        : `+${xpAwarded} XP`;
      pushFloatingText(
        floatingTexts,
        nextIdRef,
        { x: enemy.position.x, y: enemy.position.y + 0.3 },
        bonusText,
        "#f59e0b",
      );
    }
    events.push("enemy-killed");
    if (enemy.isBoss) {
      events.push("boss-defeated");
    }
    return {
      alphaBonusPoints: enemy.isAlpha ? 1 : 0,
      enemy: null,
      wasBoss: isRegionVictoryBoss(enemy),
      xpAwarded,
    };
  }

  let resistance = 1;
  if (enemy.isBoss) resistance = 0.25;
  else if (enemy.isAlpha) resistance = 0.6;
  const pushed = resolveCollision({
    x:
      enemy.position.x +
      knockbackDir.x * knockbackDist * resistance * traitKnockbackMult,
    y:
      enemy.position.y +
      knockbackDir.y * knockbackDist * resistance * traitKnockbackMult,
  });

  return {
    alphaBonusPoints: 0,
    enemy: {
      ...enemy,
      behaviorState: nextBehaviorState,
      bleedDamagePerSecond: bleedDps,
      bleedRemainingSeconds: bleedRemaining,
      bossRuntime: nextBossRuntime,
      burnDamagePerSecond: burnDps,
      burnRemainingSeconds: burnRemaining,
      burnStacks,
      chillRemainingSeconds: chillRemaining,
      confusionBuildup,
      confusionRemainingSeconds: confusionRemaining,
      health: nextHealth,
      hitFlashSeconds: ENEMY_HIT_FLASH_SECONDS,
      hitRecoilDir: { ...knockbackDir },
      poisonDamagePerSecond: poisonDps,
      poisonRemainingSeconds: poisonRemaining,
      poisonStacks,
      position: pushed,
      stunRemainingSeconds: stunRemaining,
      telegraphRemainingSeconds: telegraphRemaining,
      telegraphTarget,
    },
    wasBoss: false,
    xpAwarded: 0,
  };
}

/**
 * Cancels active melee recovery cooldown when the player initiates a dodge dash
 * (Hades / The Eternal Die dash-cancel) while preserving active combo momentum
 * so Hit 1 -> Hit 2 -> Dodge -> Finisher flows seamlessly.
 * @param gameplay - Current gameplay state
 * @returns Gameplay state ready to act immediately out of the dodge
 */
export function resetComboOnDodge(gameplay: GameplayState): GameplayState {
  const preserveCombo = gameplay.comboResetSeconds > 0;
  return {
    ...gameplay,
    attackBufferSeconds: 0,
    attackCooldownSeconds: 0,
    comboResetSeconds: preserveCombo
      ? Math.max(gameplay.comboResetSeconds, 0.55)
      : 0,
    comboStep: preserveCombo ? gameplay.comboStep : 1,
  };
}

/**
 * Triggers a basic melee arc attack (3-hit rhythmic combo or Dash-Strike)
 * toward `aimDir`.
 * @param gameplay - Current gameplay state
 * @param playerPos - Current player world position
 * @param aimDir - Desired attack direction vector
 * @param resolveCollision - World collision resolver for enemy knockback
 * @param options - Optional Dash-Strike override flag
 * @returns Updated gameplay state, forward lunge distance, heal, and events
 */
export function triggerBasicAttack(
  gameplay: GameplayState,
  playerPos: GridPoint,
  aimDir: GridPoint,
  resolveCollision: (point: GridPoint) => GridPoint = (p) => p,
  options?: {
    chargeRatio?: number;
    extraModifiers?: readonly MeleeModifier[];
    ignoreCooldown?: boolean;
    isDashStrike?: boolean;
    rng?: () => number;
    walls?: readonly WallSegment[];
  },
): {
  events: GameplayEvent[];
  gameplay: GameplayState;
  lungeDirection: GridPoint;
  lungeDistance: number;
  playerHealAmount: number;
} {
  const dir = normalizeDir(aimDir);
  const isDashStrike = Boolean(options?.isDashStrike);
  const chargeRatio = Math.min(1, Math.max(0, options?.chargeRatio ?? 0));
  if (
    gameplay.runStatus === "dead" ||
    (!isDashStrike &&
      !options?.ignoreCooldown &&
      gameplay.attackCooldownSeconds > 0)
  ) {
    return {
      events: [],
      gameplay,
      lungeDirection: dir,
      lungeDistance: 0,
      playerHealAmount: 0,
    };
  }

  const composedSpec = getEffectiveMeleeSpec(
    gameplay,
    options?.extraModifiers ?? [],
  );
  const chargedSpec = applyChargeToMeleeSpec(composedSpec, chargeRatio);
  // Keep charged melee weapons strictly directional (bigger, wider, harder strike along aim)
  // unless a modifier/gem explicitly enabled fullCircle.
  const finalSpec = !composedSpec.fullCircle
    ? {
        ...chargedSpec,
        fullCircle: false,
        widthMultiplier: chargedSpec.widthMultiplier * (1 + chargeRatio * 0.45),
      }
    : chargedSpec;

  const activeStep: 1 | 2 | 3 =
    !isDashStrike && gameplay.comboResetSeconds > 0 ? gameplay.comboStep : 1;
  const isFinisher = !isDashStrike && activeStep === 3;
  const isHeavyStrike = isDashStrike || isFinisher || chargeRatio >= 0.45;

  const weaponDef = MELEE_WEAPON_CATALOG[finalSpec.weaponKind];
  let variant: ActiveAttackEffect["variant"] = "combo-1";
  let sweepDirection: -1 | 1 = 1;
  let dmgMult = 1;
  let lungeDistance = weaponDef.lungeDistance;
  let baseRange = BASIC_ATTACK_RANGE;
  let corridorHalfWidth = PUNCH_CORRIDOR_HALF_WIDTH;
  let nextComboStep: 1 | 2 | 3 = 2;
  let cooldown = BASIC_ATTACK_COOLDOWN_SECONDS;

  if (isDashStrike) {
    variant = "dash-strike";
    sweepDirection = 1;
    dmgMult = 1.4;
    lungeDistance = Math.max(0.62, weaponDef.lungeDistance * 1.45);
    baseRange = DASH_STRIKE_RANGE;
    corridorHalfWidth = HEAVY_PUNCH_CORRIDOR_HALF_WIDTH;
    nextComboStep = 2;
    cooldown = BASIC_ATTACK_COOLDOWN_SECONDS * 1.1;
  } else if (activeStep === 2) {
    variant = "combo-2";
    sweepDirection = -1;
    dmgMult = 1.15;
    lungeDistance = Math.max(0.1, weaponDef.lungeDistance * 1.15);
    nextComboStep = 3;
    cooldown = BASIC_ATTACK_COOLDOWN_SECONDS * 0.95;
  } else if (isFinisher || chargeRatio >= 0.45) {
    variant = "finisher";
    sweepDirection = 1;
    dmgMult = isFinisher ? 1.5 : 1.15;
    lungeDistance =
      Math.max(0.32, weaponDef.lungeDistance * 1.35) + chargeRatio * 0.25;
    baseRange = BASIC_ATTACK_RANGE + 0.25;
    corridorHalfWidth = HEAVY_PUNCH_CORRIDOR_HALF_WIDTH;
    nextComboStep = 1;
    cooldown = COMBO_FINISHER_COOLDOWN_SECONDS;
  }

  const hasPerfectDodgeEmpower = (gameplay.perfectDodgeEmpowerSeconds ?? 0) > 0;
  if (hasPerfectDodgeEmpower) {
    dmgMult *= PERFECT_DODGE_DAMAGE_MULTIPLIER;
  }

  const attackRange = baseRange * finalSpec.rangeMultiplier;
  const effectiveWidthMult =
    finalSpec.widthMultiplier * Math.max(1, finalSpec.rangeMultiplier * 0.85);
  const tempBuffs = getTempBuffBonuses(gameplay.playerDefenseState);
  const scaledCooldown = Number(
    (
      (cooldown * gameplay.stats.attackCooldownMultiplier) /
      Math.max(
        0.25,
        finalSpec.speedMultiplier * tempBuffs.attackSpeedMultiplier,
      )
    ).toFixed(3),
  );
  const preCritDamage = Math.max(
    1,
    Math.round(
      gameplay.stats.attackDamage *
        dmgMult *
        finalSpec.damageMultiplier *
        tempBuffs.attackMultiplier +
        finalSpec.flatDamageBonus,
    ),
  );
  const knockbackDist =
    (isHeavyStrike ? 1.05 : 0.72) * finalSpec.knockbackMultiplier;
  const weaponColor = gameplay.affinityPath
    ? gameplay.stats.attackColor
    : weaponDef.color;

  const aimAngle = Math.atan2(dir.y, dir.x);
  const nextIdRef = { value: gameplay.nextEffectId };
  const events: GameplayEvent[] = ["attack"];
  if (isDashStrike) events.push("dash-strike");
  if (isFinisher) events.push("combo-finisher");
  const floatingTexts = [...gameplay.floatingTexts];

  const strikeOffsets = computeMeleeStrikeOffsets(
    finalSpec.multiStrike,
    aimAngle,
  );
  const immediateOffsets = strikeOffsets.filter((o) => o.delaySeconds <= 0);
  const delayedOffsets = strikeOffsets.filter((o) => o.delaySeconds > 0);
  const nextPendingMelee = [...gameplay.pendingMeleeStrikes];
  for (const delayed of delayedOffsets) {
    nextPendingMelee.push({
      aimDir: { x: Math.cos(delayed.angle), y: Math.sin(delayed.angle) },
      chargeRatio,
      delaySeconds: delayed.delaySeconds,
      id: `flurry-${nextIdRef.value}`,
      spec: {
        ...finalSpec,
        multiStrike: { ...finalSpec.multiStrike, count: 1 },
      },
    });
    nextIdRef.value += 1;
  }

  const nextEffects = [...gameplay.activeEffects];
  if (finalSpec.fullCircle) {
    nextEffects.push({
      affinity: gameplay.affinityPath,
      angle: aimAngle,
      color: gameplay.affinityPath ? gameplay.stats.attackColor : "#f59e0b",
      durationSeconds: 0.3,
      id: `whirlwind-${nextIdRef.value}`,
      kind: "nova",
      origin: { ...playerPos },
      radius: attackRange,
      remainingSeconds: 0.3,
      weaponKind: finalSpec.weaponKind,
    });
    nextIdRef.value += 1;
  }
  for (const offset of immediateOffsets) {
    nextEffects.push({
      affinity: gameplay.affinityPath,
      angle: offset.angle,
      color: weaponColor,
      durationSeconds: isHeavyStrike ? 0.27 : 0.2,
      id: `atk-${nextIdRef.value}`,
      kind: "slash",
      origin: { ...playerPos },
      radius: attackRange,
      remainingSeconds: isHeavyStrike ? 0.27 : 0.2,
      sweepDirection: offset.sweepDirection * sweepDirection < 0 ? -1 : 1,
      variant,
      weaponKind: finalSpec.weaponKind,
    });
    nextIdRef.value += 1;
  }

  let totalXp = 0;
  let alphaBonusPts = 0;
  let kills = 0;
  let hitCount = 0;
  let passiveLifestealHeal = 0;
  let bossDefeated = gameplay.runStats.bossDefeated;
  const defeatedEncounterIds = [...(gameplay.defeatedEncounterIds ?? [])];
  let bossOutcomeToast: DiscoveryToast | null = null;
  let hitStopSeconds = gameplay.hitStopSeconds;
  let shake = {
    intensity:
      gameplay.screenShakeSeconds > 0 ? gameplay.screenShakeIntensity : 0,
    seconds: gameplay.screenShakeSeconds,
  };
  const remainingEnemies: EnemyInstance[] = [];
  const nextDyingEnemies = [...gameplay.dyingEnemies];
  const nextCombatShards = [...(gameplay.combatShards ?? [])];
  const rng = options?.rng ?? Math.random;
  let nextPlayerBarrier = gameplay.playerBarrier;

  const matchedEntries: Array<{
    enemy: EnemyInstance;
    strikeHits: number;
  }> = [];

  for (const enemy of gameplay.enemies) {
    if (!hasLineOfSight(playerPos, enemy.position, options?.walls)) {
      remainingEnemies.push(enemy);
      continue;
    }
    const arch = ENEMY_ARCHETYPES[enemy.kind];
    const enemyRadius = arch.radius * (enemy.isAlpha ? 1.28 : 1);
    let strikeHits = 0;

    if (finalSpec.fullCircle) {
      const dist = Math.hypot(
        enemy.position.x - playerPos.x,
        enemy.position.y - playerPos.y,
      );
      if (dist <= attackRange + enemyRadius) {
        strikeHits = 1;
      }
    } else {
      for (const offset of immediateOffsets) {
        if (
          isTargetInWeaponHitVolume(
            playerPos,
            enemy.position,
            enemyRadius,
            offset.angle,
            attackRange,
            effectiveWidthMult,
            finalSpec.weaponKind,
            false,
            corridorHalfWidth,
          )
        ) {
          strikeHits += 1;
          if (finalSpec.multiStrike.pattern !== "cross") {
            break;
          }
        }
      }
      strikeHits = Math.min(2, strikeHits);
    }

    if (strikeHits <= 0) {
      remainingEnemies.push(enemy);
    } else {
      matchedEntries.push({ enemy, strikeHits });
    }
  }

  for (const entry of matchedEntries) {
    let workingEnemy: EnemyInstance | null = entry.enemy;
    for (let hitIdx = 0; hitIdx < entry.strikeHits; hitIdx += 1) {
      if (!workingEnemy) break;
      const dx = workingEnemy.position.x - playerPos.x;
      const dy = workingEnemy.position.y - playerPos.y;
      const dist = Math.hypot(dx, dy);
      hitCount += 1;
      const hitDir = normalizeDir({ x: dx, y: dy });
      const enemyStatuses: MeleeStatusEffectId[] = [];
      if (workingEnemy.burnRemainingSeconds > 0) enemyStatuses.push("burn");
      if (workingEnemy.chillRemainingSeconds > 0) enemyStatuses.push("chill");
      if (workingEnemy.bleedRemainingSeconds > 0) enemyStatuses.push("bleed");
      if (workingEnemy.poisonRemainingSeconds > 0) enemyStatuses.push("poison");
      if (workingEnemy.confusionRemainingSeconds > 0)
        enemyStatuses.push("confusion");
      if (workingEnemy.stunRemainingSeconds > 0) enemyStatuses.push("stun");

      const sigEval = evaluateWeaponSignatureHit({
        attackerPos: playerPos,
        hitTargetCount: matchedEntries.length,
        reach: attackRange,
        targetFacing: workingEnemy.facing,
        targetHasBleed: workingEnemy.bleedRemainingSeconds > 0,
        targetHealth: workingEnemy.health,
        targetMaxHealth: workingEnemy.maxHealth,
        targetPos: workingEnemy.position,
        weaponKind: finalSpec.weaponKind,
      });

      const passiveEval =
        gameplay.passives.length > 0
          ? evaluatePassiveHit(gameplay.passives, {
              activeStatuses: enemyStatuses,
              bonusMoveSpeed: Math.max(
                0,
                gameplay.stats.moveSpeed -
                  DEFAULT_WANDERER_CONFIG.walkSpeedCellsPerSecond,
              ),
              distanceToTarget: dist,
              enemyHealth: workingEnemy.health,
              enemyMaxHealth: workingEnemy.maxHealth,
              hasMarks: workingEnemy.marks.length > 0,
              isFinisherOrHeavy: isHeavyStrike,
              playerHealthRatio: 1,
            })
          : {
              bonusCritChance: 0,
              bonusCritMultiplier: 0,
              damageMultiplier: 1,
              lifestealRatio: 0,
            };
      const boostedDamage = Math.max(
        1,
        Math.round(
          preCritDamage *
            passiveEval.damageMultiplier *
            sigEval.damageMultiplier,
        ),
      );
      const critRoll = rollCriticalHit(
        boostedDamage,
        finalSpec.critChance +
          passiveEval.bonusCritChance +
          sigEval.bonusCritChance +
          tempBuffs.critChanceBonus,
        finalSpec.critMultiplier + passiveEval.bonusCritMultiplier,
        rng,
      );
      const heavyImpact =
        isHeavyStrike || critRoll.isCrit || sigEval.bonusStunSeconds > 0;
      if (passiveEval.lifestealRatio > 0) {
        passiveLifestealHeal += Math.max(
          1,
          Math.round(critRoll.damage * passiveEval.lifestealRatio),
        );
      }

      if (sigEval.bonusBarrierAmount > 0 && hitIdx === 0) {
        const scaledBarrier = computeDefenseScaledBarrier(
          sigEval.bonusBarrierAmount,
          gameplay.stats,
          0.6,
        );
        nextPlayerBarrier = {
          amount: Math.min(
            gameplay.stats.maxHealth,
            nextPlayerBarrier.amount + scaledBarrier,
          ),
          remainingSeconds: Math.max(nextPlayerBarrier.remainingSeconds, 2.2),
          thornsDamage: nextPlayerBarrier.thornsDamage,
        };
      }

      const extraStatuses: MeleeStatusApplication[] = [
        ...finalSpec.statusEffects,
      ];
      if (
        sigEval.applyBleedOnHit ||
        (sigEval.applyBleedOnCrit && critRoll.isCrit)
      ) {
        extraStatuses.push({
          durationSeconds: 2.5,
          kind: "bleed",
          magnitude: 5,
        });
      }
      if (sigEval.bonusStunSeconds > 0) {
        extraStatuses.push({
          durationSeconds: sigEval.bonusStunSeconds,
          kind: "stun",
          magnitude: 1,
        });
      }

      nextEffects.push({
        affinity: gameplay.affinityPath,
        angle: Math.atan2(hitDir.y, hitDir.x),
        color: critRoll.isCrit
          ? "#facc15"
          : gameplay.affinityPath
            ? gameplay.stats.attackColor
            : weaponColor,
        durationSeconds: 0.16,
        id: `spark-${nextIdRef.value}`,
        kind: "hit-spark",
        origin: { ...workingEnemy.position },
        radius: heavyImpact ? 1.2 : 0.85,
        remainingSeconds: 0.16,
      });
      nextIdRef.value += 1;

      const perStrikeKnockback =
        hitIdx === entry.strikeHits - 1
          ? clampSignedKnockbackDistance(
              playerPos,
              workingEnemy.position,
              knockbackDist,
              0.92,
            )
          : 0;

      const hit = damageEnemy(
        workingEnemy,
        critRoll.damage,
        gameplay.affinityPath,
        gameplay.stats,
        hitDir,
        perStrikeKnockback,
        resolveCollision,
        floatingTexts,
        nextIdRef,
        events,
        {
          extraStatuses,
          isCrit: critRoll.isCrit,
        },
      );
      if (hit.enemy) {
        workingEnemy = hit.enemy;
        hitStopSeconds = Math.max(
          hitStopSeconds,
          heavyImpact ? HEAVY_HIT_HITSTOP_SECONDS : LIGHT_HIT_HITSTOP_SECONDS,
        );
        shake = mergeShake(
          shake.seconds,
          shake.intensity,
          heavyImpact ? HEAVY_HIT_SHAKE_SECONDS : LIGHT_HIT_SHAKE_SECONDS,
          heavyImpact ? HEAVY_HIT_SHAKE_INTENSITY : LIGHT_HIT_SHAKE_INTENSITY,
        );
      } else {
        const deathFx = recordEnemyDeath(
          workingEnemy,
          hitDir,
          nextDyingEnemies,
          nextEffects,
          nextIdRef,
          nextCombatShards,
        );
        hitStopSeconds = Math.max(hitStopSeconds, deathFx.hitStopSeconds);
        shake = mergeShake(
          shake.seconds,
          shake.intensity,
          deathFx.screenShakeSeconds,
          deathFx.screenShakeIntensity,
        );
        const outcome = recordDefeatedBossOutcome(
          workingEnemy,
          defeatedEncounterIds,
          bossDefeated,
        );
        bossDefeated = outcome.bossDefeated;
        if (outcome.toast) bossOutcomeToast = outcome.toast;
        if (!outcome.alreadyAwardedEncounter) {
          totalXp += hit.xpAwarded;
          alphaBonusPts += hit.alphaBonusPoints;
        }
        kills += 1;
        workingEnemy = null;
      }
    }
    if (workingEnemy) {
      remainingEnemies.push(workingEnemy);
    }
  }

  const xpResult =
    totalXp > 0
      ? applyXpGain(
          gameplay.level,
          gameplay.xp,
          gameplay.xpToNextLevel,
          totalXp,
          gameplay.collectedItems,
          gameplay.affinityPath,
          gameplay.allocatedStats,
          gameplay.unspentStatPoints + alphaBonusPts,
          playerPos,
          floatingTexts,
          nextEffects,
          nextIdRef,
          events,
          gameplay.evolutionTier,
          Boolean(gameplay.chosenCustomEvolutionId),
          gameplay.activeCustomPassives ?? [],
          getChosenCustomEvolution(gameplay),
          gameplay.evolutionFormId,
          gameplay.evolutionTier2FormId,
          gameplay.evolutionTier3FormId,
        )
      : {
          celebrationSeconds: 0,
          healAmount: 0,
          level: gameplay.level,
          stats: gameplay.stats,
          toast: null,
          triggeredEvolution: false,
          unspentStatPoints: gameplay.unspentStatPoints + alphaBonusPts,
          xp: gameplay.xp,
          xpToNextLevel: gameplay.xpToNextLevel,
        };

  const consumedPerfectDodgeEmpower = hasPerfectDodgeEmpower && hitCount > 0;
  if (consumedPerfectDodgeEmpower) {
    pushRingEffect(
      nextEffects,
      nextIdRef,
      "nova",
      playerPos,
      1.6,
      "#facc15",
      0.24,
      gameplay.affinityPath,
    );
    pushFloatingText(
      floatingTexts,
      nextIdRef,
      playerPos,
      "FATED STRIKE!",
      "#facc15",
      "heavy",
    );
  }

  const victoryToast: DiscoveryToast | null = bossOutcomeToast;

  const nextAttackGameplay = ensureEvolutionGemOrbsSpawned(
    {
      ...gameplay,
      activeEffects: nextEffects,
      attackBufferSeconds: 0,
      attackCooldownSeconds: scaledCooldown,
      bufferedAttackChargeRatio: 0,
      combatShards: nextCombatShards,
      comboResetSeconds: COMBO_WINDOW_SECONDS,
      comboStep: nextComboStep,
      defeatedEncounterIds,
      dyingEnemies: nextDyingEnemies,
      enemies: remainingEnemies,
      floatingTexts,
      hitStopSeconds,
      level: xpResult.level,
      levelUpCelebrationSeconds: Math.max(
        gameplay.levelUpCelebrationSeconds,
        xpResult.celebrationSeconds,
      ),
      nextEffectId: nextIdRef.value,
      pendingEvolutionChoice:
        gameplay.pendingEvolutionChoice || xpResult.triggeredEvolution,
      pendingMeleeStrikes: nextPendingMelee,
      perfectDodgeEmpowerSeconds: consumedPerfectDodgeEmpower
        ? 0
        : (gameplay.perfectDodgeEmpowerSeconds ?? 0),
      playerBarrier: nextPlayerBarrier,
      runStats: {
        ...gameplay.runStats,
        bossDefeated,
        enemiesDefeated: gameplay.runStats.enemiesDefeated + kills,
      },
      runStatus: bossDefeated ? "victory" : gameplay.runStatus,
      screenShakeIntensity: shake.intensity,
      screenShakeSeconds: shake.seconds,
      stats: xpResult.stats,
      toast: victoryToast ?? xpResult.toast ?? gameplay.toast,
      unspentStatPoints: xpResult.unspentStatPoints,
      xp: xpResult.xp,
      xpToNextLevel: xpResult.xpToNextLevel,
    },
    playerPos,
    resolveCollision,
  );

  const refreshedAttackGameplay = applyBriarGuillotineNearbyKillRefresh(
    gameplay.enemies,
    nextAttackGameplay,
    playerPos,
  );

  return {
    events,
    gameplay: refreshedAttackGameplay,
    lungeDirection: dir,
    lungeDistance,
    playerHealAmount:
      xpResult.healAmount +
      hitCount * gameplay.stats.leechHealPerHit +
      passiveLifestealHeal,
  };
}

/**
 * Fires a melee strike immediately if legal, converts the tail of an active
 * dodge into a Dash-Strike, or buffers the input for `ATTACK_BUFFER_SECONDS`
 * so early presses never drop (Hollow Knight / Hades input-queue rule).
 * @param gameplay - Current gameplay state
 * @param playerPos - Current player world position
 * @param aimDir - Desired strike direction
 * @param resolveCollision - World collision resolver
 * @param dodgeContext - Current dodge state (`isDodging` & `dodgeRemainingSeconds`)
 * @returns Updated gameplay, whether dodge was cancelled into Dash-Strike, lunge, heal, and events
 */
export function requestBasicAttack(
  gameplay: GameplayState,
  playerPos: GridPoint,
  aimDir: GridPoint,
  resolveCollision: (point: GridPoint) => GridPoint = (p) => p,
  dodgeContext?: { dodgeRemainingSeconds: number; isDodging: boolean },
  chargeRatio = 0,
  rng: () => number = Math.random,
  walls?: readonly WallSegment[],
): {
  cancelledDodge: boolean;
  events: GameplayEvent[];
  gameplay: GameplayState;
  lungeDirection: GridPoint;
  lungeDistance: number;
  playerHealAmount: number;
} {
  const dir = normalizeDir(aimDir);
  if (
    gameplay.runStatus === "dead" ||
    gameplay.runStatus === "downed" ||
    gameplay.evolutionRuntime?.obeliskForm
  ) {
    return {
      cancelledDodge: false,
      events: [],
      gameplay,
      lungeDirection: dir,
      lungeDistance: 0,
      playerHealAmount: 0,
    };
  }

  const isDodging = Boolean(dodgeContext?.isDodging);
  const dodgeRem = dodgeContext?.dodgeRemainingSeconds ?? 0;

  // Mid-to-late dodge -> cancel dodge immediately into an offensive Dash-Strike!
  if (isDodging && dodgeRem <= DASH_STRIKE_WINDOW_SECONDS) {
    const strike = triggerBasicAttack(
      gameplay,
      playerPos,
      dir,
      resolveCollision,
      chargeRatio > 0
        ? { chargeRatio, isDashStrike: true, rng, walls }
        : { isDashStrike: true, rng, walls },
    );
    return { ...strike, cancelledDodge: true };
  }

  // Opening frames of dodge, active hitstop, or remaining attack cooldown -> buffer it!
  if (
    isDodging ||
    gameplay.hitStopSeconds > 0 ||
    gameplay.attackCooldownSeconds > 0
  ) {
    return {
      cancelledDodge: false,
      events: [],
      gameplay: {
        ...gameplay,
        attackBufferSeconds: ATTACK_BUFFER_SECONDS,
        bufferedAttackAim: dir,
        bufferedAttackChargeRatio: Math.max(0, Math.min(1, chargeRatio)),
      },
      lungeDirection: dir,
      lungeDistance: 0,
      playerHealAmount: 0,
    };
  }

  const strike = triggerBasicAttack(
    gameplay,
    playerPos,
    dir,
    resolveCollision,
    chargeRatio > 0 ? { chargeRatio, rng, walls } : { rng, walls },
  );
  return { ...strike, cancelledDodge: false };
}

/**
 * Triggers the Slot `1` **Ink Nova** boost ability if unlocked, off cooldown,
 * and affordable. Damage scales off the character's Base Attack.
 * @param gameplay - Current gameplay state
 * @param playerPos - Current player position
 * @param playerMana - Current player mana
 * @param resolveCollision - World collision resolver for enemy knockback
 * @returns Updated gameplay state, mana spent, heal from level-up, and events
 */
export function triggerInkNova(
  gameplay: GameplayState,
  playerPos: GridPoint,
  playerMana: number,
  resolveCollision: (point: GridPoint) => GridPoint = (p) => p,
): {
  events: GameplayEvent[];
  gameplay: GameplayState;
  manaSpent: number;
  playerHealAmount: number;
} {
  if (
    gameplay.runStatus === "dead" ||
    !gameplay.unlockedAbilities.includes("ink-nova") ||
    gameplay.novaCooldownSeconds > 0 ||
    playerMana < INK_NOVA_MANA_COST
  ) {
    return { events: [], gameplay, manaSpent: 0, playerHealAmount: 0 };
  }

  const nextIdRef = { value: gameplay.nextEffectId };
  const events: GameplayEvent[] = ["nova"];
  const floatingTexts = [...gameplay.floatingTexts];
  const color = "#a855f7";
  const novaParticleSlot = "ink-nova-ring";
  const effect: ActiveAttackEffect = {
    affinity: gameplay.affinityPath,
    angle: 0,
    color,
    durationSeconds: 0.42,
    id: `nova-${nextIdRef.value}`,
    kind: "nova",
    origin: { ...playerPos },
    radius: INK_NOVA_RADIUS,
    remainingSeconds: 0.42,
    visualParticleSlot: novaParticleSlot,
    visualSourceKey: "player-ability",
  };
  nextIdRef.value += 1;

  let totalXp = 0;
  let novaAlphaPts = 0;
  let kills = 0;
  let bossDefeated = gameplay.runStats.bossDefeated;
  const defeatedEncounterIds = [...(gameplay.defeatedEncounterIds ?? [])];
  let novaBossToast: DiscoveryToast | null = null;
  let hitStopSeconds = gameplay.hitStopSeconds;
  let shake = {
    intensity:
      gameplay.screenShakeSeconds > 0 ? gameplay.screenShakeIntensity : 0,
    seconds: gameplay.screenShakeSeconds,
  };
  const remainingEnemies: EnemyInstance[] = [];
  const nextDyingEnemies = [...gameplay.dyingEnemies];
  const nextEffects = [...gameplay.activeEffects, effect];

  for (const enemy of gameplay.enemies) {
    const dx = enemy.position.x - playerPos.x;
    const dy = enemy.position.y - playerPos.y;
    const dist = Math.hypot(dx, dy);
    const arch = ENEMY_ARCHETYPES[enemy.kind];

    if (dist > INK_NOVA_RADIUS + arch.radius) {
      remainingEnemies.push(enemy);
      continue;
    }

    const hitDir = normalizeDir({ x: dx, y: dy });
    const hit = damageEnemy(
      enemy,
      gameplay.stats.inkNovaDamage,
      gameplay.affinityPath,
      gameplay.stats,
      hitDir,
      1.25,
      resolveCollision,
      floatingTexts,
      nextIdRef,
      events,
    );
    if (hit.enemy) {
      remainingEnemies.push(hit.enemy);
      hitStopSeconds = Math.max(hitStopSeconds, HEAVY_HIT_HITSTOP_SECONDS);
      shake = mergeShake(
        shake.seconds,
        shake.intensity,
        HEAVY_HIT_SHAKE_SECONDS,
        HEAVY_HIT_SHAKE_INTENSITY,
      );
    } else {
      const deathFx = recordEnemyDeath(
        enemy,
        hitDir,
        nextDyingEnemies,
        nextEffects,
        nextIdRef,
      );
      hitStopSeconds = Math.max(hitStopSeconds, deathFx.hitStopSeconds);
      shake = mergeShake(
        shake.seconds,
        shake.intensity,
        deathFx.screenShakeSeconds,
        deathFx.screenShakeIntensity,
      );
      const outcome = recordDefeatedBossOutcome(
        enemy,
        defeatedEncounterIds,
        bossDefeated,
      );
      bossDefeated = outcome.bossDefeated;
      if (outcome.toast) novaBossToast = outcome.toast;
      if (!outcome.alreadyAwardedEncounter) {
        totalXp += hit.xpAwarded;
        novaAlphaPts += hit.alphaBonusPoints;
      }
      kills += 1;
    }
  }

  const xpResult =
    totalXp > 0
      ? applyXpGain(
          gameplay.level,
          gameplay.xp,
          gameplay.xpToNextLevel,
          totalXp,
          gameplay.collectedItems,
          gameplay.affinityPath,
          gameplay.allocatedStats,
          gameplay.unspentStatPoints + novaAlphaPts,
          playerPos,
          floatingTexts,
          nextEffects,
          nextIdRef,
          events,
          gameplay.evolutionTier,
          Boolean(gameplay.chosenCustomEvolutionId),
          gameplay.activeCustomPassives ?? [],
          getChosenCustomEvolution(gameplay),
          gameplay.evolutionFormId,
          gameplay.evolutionTier2FormId,
          gameplay.evolutionTier3FormId,
        )
      : {
          celebrationSeconds: 0,
          healAmount: 0,
          level: gameplay.level,
          stats: gameplay.stats,
          toast: null,
          triggeredEvolution: false,
          unspentStatPoints: gameplay.unspentStatPoints + novaAlphaPts,
          xp: gameplay.xp,
          xpToNextLevel: gameplay.xpToNextLevel,
        };

  const nextNovaGameplay = applyBriarGuillotineNearbyKillRefresh(
    gameplay.enemies,
    {
      ...gameplay,
      activeEffects: nextEffects,
      defeatedEncounterIds,
      dyingEnemies: nextDyingEnemies,
      enemies: remainingEnemies,
      floatingTexts,
      hitStopSeconds,
      level: xpResult.level,
      levelUpCelebrationSeconds: Math.max(
        gameplay.levelUpCelebrationSeconds,
        xpResult.celebrationSeconds,
      ),
      nextEffectId: nextIdRef.value,
      novaBufferSeconds: 0,
      novaCooldownSeconds: INK_NOVA_COOLDOWN_SECONDS,
      pendingEvolutionChoice:
        gameplay.pendingEvolutionChoice || xpResult.triggeredEvolution,
      runStats: {
        ...gameplay.runStats,
        bossDefeated,
        enemiesDefeated: gameplay.runStats.enemiesDefeated + kills,
      },
      runStatus: bossDefeated ? "victory" : gameplay.runStatus,
      screenShakeIntensity: shake.intensity,
      screenShakeSeconds: shake.seconds,
      stats: xpResult.stats,
      toast: novaBossToast ?? xpResult.toast ?? gameplay.toast,
      unspentStatPoints: xpResult.unspentStatPoints,
      xp: xpResult.xp,
      xpToNextLevel: xpResult.xpToNextLevel,
    },
    playerPos,
  );

  return {
    events,
    gameplay: nextNovaGameplay,
    manaSpent: INK_NOVA_MANA_COST,
    playerHealAmount: xpResult.healAmount,
  };
}

/**
 * Casts Ink Nova immediately if ready, or buffers the press briefly so tapping
 * `1` / `Q` just before cooldown finishes fires on the first valid frame.
 * @param gameplay - Current gameplay state
 * @param playerPos - Current player position
 * @param playerMana - Current player mana
 * @param resolveCollision - World collision resolver
 * @returns Updated gameplay, mana spent, heal, and events
 */
export function requestInkNova(
  gameplay: GameplayState,
  playerPos: GridPoint,
  playerMana: number,
  resolveCollision: (point: GridPoint) => GridPoint = (p) => p,
): {
  events: GameplayEvent[];
  gameplay: GameplayState;
  manaSpent: number;
  playerHealAmount: number;
} {
  if (
    gameplay.runStatus === "dead" ||
    gameplay.runStatus === "downed" ||
    !gameplay.unlockedAbilities.includes("ink-nova")
  ) {
    return { events: [], gameplay, manaSpent: 0, playerHealAmount: 0 };
  }
  if (
    gameplay.hitStopSeconds <= 0 &&
    gameplay.novaCooldownSeconds <= 0 &&
    playerMana >= INK_NOVA_MANA_COST
  ) {
    return triggerInkNova(gameplay, playerPos, playerMana, resolveCollision);
  }
  return {
    events: [],
    gameplay: {
      ...gameplay,
      novaBufferSeconds: NOVA_BUFFER_SECONDS,
    },
    manaSpent: 0,
    playerHealAmount: 0,
  };
}

/**
 * Creates the two smaller enemies left behind by a defeated `splitter`.
 * @param parent - Enemy that was just defeated
 * @param resolveCollision - World collision resolver
 * @param nextIdRef - Shared entity id counter, advanced per child
 * @returns Split children, or an empty list when the enemy does not split
 */
export function createSplitChildren(
  parent: EnemyInstance,
  resolveCollision: (point: GridPoint) => GridPoint,
  nextIdRef: { value: number },
): EnemyInstance[] {
  if (
    !parent.construct?.interactionTraits.includes("splitter") ||
    (parent.behaviorState?.splitGeneration ?? 0) !== 0
  ) {
    return [];
  }
  const childBp = createSplitChildBlueprint(parent.construct);
  return [
    { x: -0.75, y: 0.35 },
    { x: 0.75, y: -0.35 },
  ].map((offset): EnemyInstance => {
    const spawnPt = resolveCollision({
      x: parent.position.x + offset.x,
      y: parent.position.y + offset.y,
    });
    const idNum = nextIdRef.value;
    nextIdRef.value += 1;
    return {
      attackCooldownSeconds: 0.65,
      behaviorState: createInitialBehaviorRuntime(childBp, idNum, 1),
      bleedDamagePerSecond: 0,
      bleedRemainingSeconds: 0,
      bleedTickAccumulator: 0,
      burnDamagePerSecond: 0,
      burnRemainingSeconds: 0,
      burnTickAccumulator: 0,
      chillRemainingSeconds: 0,
      confusionBuildup: 0,
      confusionRemainingSeconds: 0,
      construct: childBp,
      facing: offset.x >= 0 ? 1 : -1,
      health: childBp.stats.maxHealth,
      hitFlashSeconds: 0,
      hitRecoilDir: { x: 0, y: 0 },
      homePoint: { ...spawnPt },
      id: `split-${idNum}`,
      isAlpha: false,
      isBoss: false,
      kind: childBp.baseKind,
      marks: [],
      maxHealth: childBp.stats.maxHealth,
      name: childBp.name,
      patrolPhase: idNum * 0.8,
      poisonDamagePerSecond: 0,
      poisonRemainingSeconds: 0,
      poisonStacks: 0,
      poisonTickAccumulator: 0,
      position: spawnPt,
      ring: parent.ring,
      stunRemainingSeconds: 0,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
      velocity: { x: 0, y: 0 },
    };
  });
}

/**
 * Advances the entire gameplay loop by `dtSeconds`: enemy AI, telegraphs,
 * projectiles, burn/chill status effects, item/boost pickups, and lore checks.
 * @param gameplay - Current gameplay state
 * @param playerPos - Current player world position
 * @param playerIsDodging - Whether the player is mid-dodge (grants i-frames)
 * @param dtSeconds - Elapsed time in seconds
 * @param resolveCollision - World collision resolver
 * @returns Next gameplay state, damage/healing for the player, and events
 */
/** Optional co-op synchronization hooks passed into `stepGameplayLoop`. */
export interface CoopGameplayStepOptions {
  allies?: ReadonlyArray<{
    id: string;
    position: GridPoint;
    status: "alive" | "downed";
  }>;
  capturedEnemyAoes?: Array<{
    beamEnd?: GridPoint;
    center: GridPoint;
    damage: number;
    radius: number;
    shape: "beam" | "circle";
  }>;
  role: "client" | "host";
}

export function stepGameplayLoop(
  gameplay: GameplayState,
  playerPos: GridPoint,
  playerIsDodging: boolean,
  dtSeconds: number,
  resolveCollision: (point: GridPoint) => GridPoint = (p) => p,
  rng: () => number = Math.random,
  actor?: WandererState,
  world?: WorldCollisionAdapter,
  coopOptions?: CoopGameplayStepOptions,
  playerMoveInput?: GridPoint,
): GameplayStepResult {
  const dt = Math.min(0.1, Math.max(0, dtSeconds));
  if (dt === 0 || gameplay.runStatus === "dead") {
    return { events: [], gameplay, playerDamageTaken: 0, playerHealAmount: 0 };
  }

  const nextShakeSeconds = Math.max(0, gameplay.screenShakeSeconds - dt);
  const nextShakeIntensity =
    nextShakeSeconds > 0 ? gameplay.screenShakeIntensity : 0;
  let playerHurtFlashSeconds = Math.max(
    0,
    gameplay.playerHurtFlashSeconds - dt,
  );
  let playerHurtDir = gameplay.playerHurtDir;

  // Brief micro-freeze on heavy impacts so the blow lands clearly before motion resumes.
  if (gameplay.hitStopSeconds > 0) {
    return {
      events: [],
      gameplay: {
        ...gameplay,
        hitStopSeconds: Math.max(0, gameplay.hitStopSeconds - dt),
        playerHurtFlashSeconds,
        screenShakeIntensity: nextShakeIntensity,
        screenShakeSeconds: nextShakeSeconds,
      },
      playerDamageTaken: 0,
      playerHealAmount: 0,
    };
  }

  const nextIdRef = { value: gameplay.nextEffectId };
  const enemyActions: NonNullable<GameplayStepResult["enemyActions"]> = [];
  const events: GameplayEvent[] = [];
  let playerDamageTaken = 0;
  let playerHealAmount = 0;
  let playerInvuln = Math.max(0, gameplay.playerInvulnSeconds - dt);

  const spoils: WorldLootPickup[] = [];
  const droppedWeapons: NonNullable<GameplayState["weaponPickups"]> = [];
  const droppedGems: NonNullable<GameplayState["gemPickups"]> = [];
  const deferredRevealEffects: ActiveAttackEffect[] = [];
  const dyingEnemies: DyingEnemy[] = [];
  for (const dying of gameplay.dyingEnemies) {
    const remaining = dying.remainingSeconds - dt;
    const isFinished = remaining <= 0;
    const shouldDropNow =
      Boolean(dying.pendingDrop) &&
      (!dying.deferDropUntilComplete || isFinished);
    if (
      shouldDropNow &&
      dying.pendingDrop &&
      !dying.pendingDrop.enemyId.startsWith("summon-") &&
      coopOptions?.role !== "client" &&
      gameplay.wildsSeed !== undefined
    ) {
      spoils.push(
        ...rollWildsSpoils(
          gameplay.wildsSeed,
          dying.pendingDrop.enemyId,
          dying.position,
          dying.isBoss,
          dying.pendingDrop.isAlpha,
          resolveCollision,
        ),
      );
      const gearDrops = rollWildsCombatGearDrops(
        gameplay.wildsSeed,
        dying.pendingDrop.enemyId,
        dying.position,
        dying.isBoss,
        dying.pendingDrop.isAlpha,
        resolveCollision,
      );
      droppedWeapons.push(...gearDrops.weapons);
      droppedGems.push(...gearDrops.gems);
      if (dying.deferDropUntilComplete) {
        deferredRevealEffects.push({
          affinity: null,
          angle: 0,
          color: "#f59e0b",
          durationSeconds: 0.45,
          id: `loot-reveal-${nextIdRef.value++}`,
          kind: "nova",
          origin: { ...dying.position },
          radius: 1.9,
          remainingSeconds: 0.45,
        });
      }
    }
    if (isFinished) continue;
    const progress = 1 - remaining / Math.max(0.01, dying.durationSeconds);
    const slideFactor = Math.max(0, 1 - progress * 2.4);
    const resistance = dying.isBoss || dying.deferDropUntilComplete ? 0.35 : 1;
    const nextPos = resolveCollision({
      x:
        dying.position.x +
        dying.knockbackDir.x *
          ENEMY_DEATH_KNOCKBACK_SPEED *
          slideFactor *
          resistance *
          dt,
      y:
        dying.position.y +
        dying.knockbackDir.y *
          ENEMY_DEATH_KNOCKBACK_SPEED *
          slideFactor *
          resistance *
          dt,
    });
    dyingEnemies.push({
      ...dying,
      pendingDrop: shouldDropNow ? undefined : dying.pendingDrop,
      position: nextPos,
      remainingSeconds: remaining,
    });
  }

  const floatingTexts = gameplay.floatingTexts
    .map((entry) => ({
      ...entry,
      point: { x: entry.point.x, y: entry.point.y + dt * 0.75 },
      remainingSeconds: entry.remainingSeconds - dt,
    }))
    .filter((entry) => entry.remainingSeconds > 0);

  const activeEffects = gameplay.activeEffects
    .map((effect) => ({
      ...effect,
      remainingSeconds: effect.remainingSeconds - dt,
    }))
    .filter((effect) => effect.remainingSeconds > 0);
  if (deferredRevealEffects.length > 0) {
    activeEffects.push(...deferredRevealEffects);
  }
  if (activeEffects.length > MAX_ACTIVE_EFFECTS) {
    activeEffects.splice(0, activeEffects.length - MAX_ACTIVE_EFFECTS);
  }

  let toast =
    gameplay.toast && gameplay.toast.remainingSeconds - dt > 0
      ? {
          ...gameplay.toast,
          remainingSeconds: gameplay.toast.remainingSeconds - dt,
        }
      : null;

  let hitStopSeconds = 0;
  let shake = {
    intensity: nextShakeIntensity,
    seconds: nextShakeSeconds,
  };
  let playerBarrier: PlayerBarrierState =
    gameplay.playerBarrier.remainingSeconds - dt > 0 &&
    gameplay.playerBarrier.amount > 0
      ? {
          ...gameplay.playerBarrier,
          remainingSeconds: gameplay.playerBarrier.remainingSeconds - dt,
        }
      : { ...EMPTY_BARRIER_STATE };
  let playerDefenseState: PlayerDefensiveState = {
    ailmentImmuneRemainingSeconds: Math.max(
      0,
      (gameplay.playerDefenseState.ailmentImmuneRemainingSeconds ?? 0) - dt,
    ),
    deathWardRemainingSeconds: Math.max(
      0,
      (gameplay.playerDefenseState.deathWardRemainingSeconds ?? 0) - dt,
    ),
    directionalShieldAngleRad:
      gameplay.playerDefenseState.directionalShieldAngleRad ?? 0,
    directionalShieldArcRad:
      (gameplay.playerDefenseState.directionalShieldRemainingSeconds ?? 0) -
        dt >
        0 && (gameplay.playerDefenseState.directionalShieldHp ?? 0) > 0
        ? (gameplay.playerDefenseState.directionalShieldArcRad ?? 2.1)
        : 0,
    directionalShieldHp:
      (gameplay.playerDefenseState.directionalShieldRemainingSeconds ?? 0) -
        dt >
      0
        ? (gameplay.playerDefenseState.directionalShieldHp ?? 0)
        : 0,
    directionalShieldMaxHp:
      (gameplay.playerDefenseState.directionalShieldRemainingSeconds ?? 0) -
        dt >
      0
        ? (gameplay.playerDefenseState.directionalShieldMaxHp ?? 0)
        : 0,
    directionalShieldRemainingSeconds:
      (gameplay.playerDefenseState.directionalShieldHp ?? 0) > 0
        ? Math.max(
            0,
            (gameplay.playerDefenseState.directionalShieldRemainingSeconds ??
              0) - dt,
          )
        : 0,
    evasionBonusRatio:
      (gameplay.playerDefenseState.evasionRemainingSeconds ?? 0) - dt > 0
        ? (gameplay.playerDefenseState.evasionBonusRatio ?? 0)
        : 0,
    evasionRemainingSeconds: Math.max(
      0,
      (gameplay.playerDefenseState.evasionRemainingSeconds ?? 0) - dt,
    ),
    fortifyDamageReduction:
      gameplay.playerDefenseState.fortifyRemainingSeconds - dt > 0
        ? gameplay.playerDefenseState.fortifyDamageReduction
        : 0,
    fortifyRemainingSeconds: Math.max(
      0,
      gameplay.playerDefenseState.fortifyRemainingSeconds - dt,
    ),
    frostArmorRemainingSeconds: Math.max(
      0,
      (gameplay.playerDefenseState.frostArmorRemainingSeconds ?? 0) - dt,
    ),
    invulnRemainingSeconds: Math.max(
      0,
      (gameplay.playerDefenseState.invulnRemainingSeconds ?? 0) - dt,
    ),
    manaShieldRatio:
      (gameplay.playerDefenseState.manaShieldRemainingSeconds ?? 0) - dt > 0
        ? (gameplay.playerDefenseState.manaShieldRatio ?? 0)
        : 0,
    manaShieldRemainingSeconds: Math.max(
      0,
      (gameplay.playerDefenseState.manaShieldRemainingSeconds ?? 0) - dt,
    ),
    orbitShieldAngleRad:
      (gameplay.playerDefenseState.orbitShieldAngleRad ?? 0) + dt * 2.8,
    orbitShieldCount:
      (gameplay.playerDefenseState.orbitShieldRemainingSeconds ?? 0) - dt > 0
        ? (gameplay.playerDefenseState.orbitShieldCount ?? 0)
        : 0,
    orbitShieldRadius: gameplay.playerDefenseState.orbitShieldRadius ?? 1.25,
    orbitShieldRemainingSeconds:
      (gameplay.playerDefenseState.orbitShieldCount ?? 0) > 0
        ? Math.max(
            0,
            (gameplay.playerDefenseState.orbitShieldRemainingSeconds ?? 0) - dt,
          )
        : 0,
    parryCounterDamageScale:
      gameplay.playerDefenseState.parryRemainingSeconds - dt > 0
        ? gameplay.playerDefenseState.parryCounterDamageScale
        : 0,
    parryManaRefund:
      gameplay.playerDefenseState.parryRemainingSeconds - dt > 0
        ? gameplay.playerDefenseState.parryManaRefund
        : 0,
    parryRemainingSeconds: Math.max(
      0,
      gameplay.playerDefenseState.parryRemainingSeconds - dt,
    ),
    reflectDamageMultiplier:
      gameplay.playerDefenseState.reflectRemainingSeconds - dt > 0
        ? gameplay.playerDefenseState.reflectDamageMultiplier
        : 0,
    reflectRemainingSeconds: Math.max(
      0,
      gameplay.playerDefenseState.reflectRemainingSeconds - dt,
    ),
    regenPerSecond:
      gameplay.playerDefenseState.regenRemainingSeconds - dt > 0
        ? gameplay.playerDefenseState.regenPerSecond
        : 0,
    regenRemainingSeconds: Math.max(
      0,
      gameplay.playerDefenseState.regenRemainingSeconds - dt,
    ),
    slowRatio:
      (gameplay.playerDefenseState.slowRemainingSeconds ?? 0) - dt > 0
        ? (gameplay.playerDefenseState.slowRatio ?? 0)
        : 0,
    slowRemainingSeconds: Math.max(
      0,
      (gameplay.playerDefenseState.slowRemainingSeconds ?? 0) - dt,
    ),
    tempAttackBonusRatio:
      (gameplay.playerDefenseState.tempAttackRemainingSeconds ?? 0) - dt > 0
        ? (gameplay.playerDefenseState.tempAttackBonusRatio ?? 0)
        : 0,
    tempAttackRemainingSeconds: Math.max(
      0,
      (gameplay.playerDefenseState.tempAttackRemainingSeconds ?? 0) - dt,
    ),
    tempAttackSpeedRatio:
      (gameplay.playerDefenseState.tempAttackSpeedRemainingSeconds ?? 0) - dt >
      0
        ? (gameplay.playerDefenseState.tempAttackSpeedRatio ?? 0)
        : 0,
    tempAttackSpeedRemainingSeconds: Math.max(
      0,
      (gameplay.playerDefenseState.tempAttackSpeedRemainingSeconds ?? 0) - dt,
    ),
    tempCritBonus:
      (gameplay.playerDefenseState.tempAttackRemainingSeconds ?? 0) - dt > 0
        ? (gameplay.playerDefenseState.tempCritBonus ?? 0)
        : 0,
    tempDefenseBonus:
      (gameplay.playerDefenseState.tempDefenseRemainingSeconds ?? 0) - dt > 0
        ? (gameplay.playerDefenseState.tempDefenseBonus ?? 0)
        : 0,
    tempDefenseRemainingSeconds: Math.max(
      0,
      (gameplay.playerDefenseState.tempDefenseRemainingSeconds ?? 0) - dt,
    ),
    tempMaxHealthBonus:
      (gameplay.playerDefenseState.tempMaxHealthRemainingSeconds ?? 0) - dt > 0
        ? (gameplay.playerDefenseState.tempMaxHealthBonus ?? 0)
        : 0,
    tempMaxHealthRemainingSeconds: Math.max(
      0,
      (gameplay.playerDefenseState.tempMaxHealthRemainingSeconds ?? 0) - dt,
    ),
    tempMoveSpeedMaxSeconds:
      (gameplay.playerDefenseState.tempMoveSpeedRemainingSeconds ?? 0) - dt > 0
        ? (gameplay.playerDefenseState.tempMoveSpeedMaxSeconds ?? 0)
        : 0,
    tempMoveSpeedRatio:
      (gameplay.playerDefenseState.tempMoveSpeedRemainingSeconds ?? 0) - dt > 0
        ? (gameplay.playerDefenseState.tempMoveSpeedRatio ?? 0)
        : 0,
    tempMoveSpeedRemainingSeconds: Math.max(
      0,
      (gameplay.playerDefenseState.tempMoveSpeedRemainingSeconds ?? 0) - dt,
    ),
  };
  let playerManaRefund = 0;
  let perfectDodgeCooldown = Math.max(
    0,
    (gameplay.perfectDodgeCooldownSeconds ?? 0) - dt,
  );
  let perfectDodgeEmpower = Math.max(
    0,
    (gameplay.perfectDodgeEmpowerSeconds ?? 0) - dt,
  );
  const shardStep = stepCombatShards(
    gameplay.combatShards ?? [],
    dt,
    playerPos,
    playerIsDodging,
  );
  const activeCombatShards = shardStep.remainingShards;
  if (shardStep.collectedMana > 0) {
    playerManaRefund += shardStep.collectedMana;
    events.push("pickup");
    pushFloatingText(
      floatingTexts,
      nextIdRef,
      playerPos,
      `+${shardStep.collectedMana} MP`,
      "#38bdf8",
    );
  }
  if (playerDefenseState.regenPerSecond > 0) {
    playerHealAmount += playerDefenseState.regenPerSecond * dt;
  }
  const auraBonuses = computeAuraPlayerBonuses(gameplay.activeAuras);
  const thornsCounterEvents: Array<{ damage: number; sourcePos: GridPoint }> =
    [];
  const myceliumSpreadQueue: Array<{
    cascadePower: number;
    damagePerSecond: number;
    fromPos: GridPoint;
    generations: number;
    maxTargets: number;
    seconds: number;
    sourceId: string;
    spreadRadius: number;
  }> = [];
  const myceliumCorpseCascades: Array<{
    generations: number;
    position: GridPoint;
    powerMultiplier: number;
    spreadRadius: number;
  }> = [];
  const bluefireDeaths: BluefireDeathEvent[] = [];

  const tryDamagePlayer = (amount: number, sourcePos?: GridPoint): void => {
    if (
      sourcePos &&
      world?.walls &&
      world.walls.length > 0 &&
      !hasLineOfSight(sourcePos, playerPos, world.walls)
    ) {
      return;
    }
    if (playerIsDodging) {
      events.push("player-dodged");
      if (perfectDodgeCooldown <= 0) {
        perfectDodgeCooldown = PERFECT_DODGE_COOLDOWN_SECONDS;
        perfectDodgeEmpower = PERFECT_DODGE_EMPOWER_SECONDS;
        playerManaRefund += PERFECT_DODGE_MANA_REFUND;
        hitStopSeconds = Math.max(
          hitStopSeconds,
          PERFECT_DODGE_HITSTOP_SECONDS,
        );
        pushRingEffect(
          activeEffects,
          nextIdRef,
          "nova",
          playerPos,
          1.45,
          "#38bdf8",
          0.24,
          gameplay.affinityPath,
        );
        pushFloatingText(
          floatingTexts,
          nextIdRef,
          playerPos,
          `PERFECT DODGE! +${PERFECT_DODGE_MANA_REFUND} MP`,
          "#38bdf8",
          "heavy",
        );
      } else {
        pushFloatingText(
          floatingTexts,
          nextIdRef,
          playerPos,
          "DODGED!",
          "#38bdf8",
        );
      }
      return;
    }
    if (playerInvuln > 0) return;

    // 0. Crystal Aegis / Invulnerability — blocks all incoming damage
    if ((playerDefenseState.invulnRemainingSeconds ?? 0) > 0) {
      playerInvuln = PLAYER_HIT_INVULN_SECONDS * 0.35;
      events.push("player-dodged");
      pushFloatingText(
        floatingTexts,
        nextIdRef,
        playerPos,
        "IMMUNE!",
        "#facc15",
        "heavy",
      );
      return;
    }

    // 1. Parry Stance — negates hit, unleashes counter-burst, refunds mana
    if (playerDefenseState.parryRemainingSeconds > 0) {
      const counterDmg = Math.max(
        4,
        Math.round(
          gameplay.stats.attackDamage *
            playerDefenseState.parryCounterDamageScale,
        ),
      );
      playerManaRefund += playerDefenseState.parryManaRefund;
      playerDefenseState = {
        ...playerDefenseState,
        parryCounterDamageScale: 0,
        parryManaRefund: 0,
        parryRemainingSeconds: 0,
      };
      playerInvuln = PLAYER_HIT_INVULN_SECONDS * 0.6;
      events.push("player-parried");
      if (sourcePos) {
        thornsCounterEvents.push({ damage: counterDmg, sourcePos });
      }
      pushFloatingText(
        floatingTexts,
        nextIdRef,
        playerPos,
        "PARRIED!",
        "#facc15",
        "heavy",
      );
      return;
    }

    // 2. Reflect Ward — reflects melee hits back onto the attacker
    if (playerDefenseState.reflectRemainingSeconds > 0 && sourcePos) {
      const reflectedDmg = Math.max(
        3,
        Math.round(amount * playerDefenseState.reflectDamageMultiplier),
      );
      thornsCounterEvents.push({ damage: reflectedDmg, sourcePos });
      playerInvuln = PLAYER_HIT_INVULN_SECONDS * 0.5;
      events.push("player-reflected");
      pushFloatingText(
        floatingTexts,
        nextIdRef,
        playerPos,
        "REFLECTED!",
        "#38bdf8",
      );
      return;
    }

    // 3. Passive Evasion chance + active Mist Veil evasion bonus
    const veilBonus =
      (playerDefenseState.evasionRemainingSeconds ?? 0) > 0
        ? (playerDefenseState.evasionBonusRatio ?? 0)
        : 0;
    const evasionChance = Math.min(
      0.85,
      computePassiveEvasionChance(gameplay.passives) + veilBonus,
    );
    if (evasionChance > 0 && rng() < evasionChance) {
      playerInvuln = PLAYER_HIT_INVULN_SECONDS * 0.4;
      if (veilBonus > 0) playerManaRefund += 8;
      events.push("player-dodged");
      pushFloatingText(
        floatingTexts,
        nextIdRef,
        playerPos,
        "EVADED!",
        "#67e8f9",
      );
      return;
    }

    const totalDefense =
      gameplay.stats.defense +
      getEquippedWeaponDefenseBonus(gameplay) +
      auraBonuses.defenseBonus +
      getTempBuffBonuses(playerDefenseState).defenseBonus;
    const afterDefense = damageAfterArmor(amount, totalDefense);
    const mitigated =
      playerDefenseState.fortifyDamageReduction > 0
        ? Math.max(
            2,
            Math.round(
              afterDefense * (1 - playerDefenseState.fortifyDamageReduction),
            ),
          )
        : afterDefense;

    // Frost Armor — chill nearby attacker when struck
    if ((playerDefenseState.frostArmorRemainingSeconds ?? 0) > 0 && sourcePos) {
      for (let ei = 0; ei < nextEnemies.length; ei += 1) {
        const attacker = nextEnemies[ei];
        if (!attacker) continue;
        if (
          Math.hypot(
            attacker.position.x - sourcePos.x,
            attacker.position.y - sourcePos.y,
          ) <= 1.2
        ) {
          nextEnemies[ei] = {
            ...attacker,
            chillRemainingSeconds: Math.max(
              attacker.chillRemainingSeconds,
              3.0,
            ),
          };
          break;
        }
      }
    }

    // Arcane Cloak / Mana Shield — divert a share of damage to Mana pool
    let postManaDamage = mitigated;

    // Directional Vanguard Shield — absorbs up to 70% of frontal melee damage
    if (
      sourcePos &&
      (playerDefenseState.directionalShieldRemainingSeconds ?? 0) > 0 &&
      (playerDefenseState.directionalShieldHp ?? 0) > 0 &&
      isPointInsideShieldArc(
        playerPos,
        playerDefenseState.directionalShieldAngleRad ?? 0,
        playerDefenseState.directionalShieldArcRad ?? 2.1,
        sourcePos,
      )
    ) {
      const shieldHp = playerDefenseState.directionalShieldHp ?? 0;
      const blockCap = Math.round(postManaDamage * 0.7);
      const absorbedByShield = Math.min(shieldHp, blockCap);
      if (absorbedByShield > 0) {
        const nextShieldHp = Math.max(0, shieldHp - absorbedByShield);
        postManaDamage = Math.max(0, postManaDamage - absorbedByShield);
        playerDefenseState = {
          ...playerDefenseState,
          directionalShieldHp: nextShieldHp,
          directionalShieldRemainingSeconds:
            nextShieldHp > 0
              ? playerDefenseState.directionalShieldRemainingSeconds
              : 0,
        };
        pushFloatingText(
          floatingTexts,
          nextIdRef,
          playerPos,
          "GUARDED!",
          "#38bdf8",
        );
      }
    }
    if (
      (playerDefenseState.manaShieldRemainingSeconds ?? 0) > 0 &&
      (playerDefenseState.manaShieldRatio ?? 0) > 0 &&
      actor &&
      actor.mana + playerManaRefund > 0
    ) {
      const availableMana = Math.max(0, actor.mana + playerManaRefund);
      const desiredAbsorb = Math.round(
        mitigated * (playerDefenseState.manaShieldRatio ?? 0.5),
      );
      const absorbedByMana = Math.min(desiredAbsorb, availableMana);
      if (absorbedByMana > 0) {
        playerManaRefund -= absorbedByMana;
        postManaDamage = Math.max(0, mitigated - absorbedByMana);
        pushFloatingText(
          floatingTexts,
          nextIdRef,
          { x: playerPos.x, y: playerPos.y + 0.45 },
          `-${absorbedByMana} MP`,
          "#3b82f6",
        );
      }
    }

    const absorbed = absorbDamageWithBarrier(playerBarrier, postManaDamage);
    playerBarrier = absorbed.nextBarrier;
    if (absorbed.thornsReflected > 0 && sourcePos) {
      thornsCounterEvents.push({
        damage: absorbed.thornsReflected,
        sourcePos,
      });
    }
    if (absorbed.remainingDamage <= 0) {
      playerInvuln = PLAYER_HIT_INVULN_SECONDS * 0.5;
      pushFloatingText(
        floatingTexts,
        nextIdRef,
        playerPos,
        "BLOCKED!",
        "#22c55e",
      );
      return;
    }

    // Death Ward / Undying — prevent the next lethal hit, restore 30% Max HP & grant brief immunity
    if (
      (playerDefenseState.deathWardRemainingSeconds ?? 0) > 0 &&
      actor &&
      actor.health - playerDamageTaken - absorbed.remainingDamage <= 0
    ) {
      const restoreHp = Math.max(
        10,
        Math.round(gameplay.stats.maxHealth * 0.3),
      );
      playerDefenseState = {
        ...playerDefenseState,
        deathWardRemainingSeconds: 0,
        invulnRemainingSeconds: Math.max(
          playerDefenseState.invulnRemainingSeconds ?? 0,
          1.5,
        ),
      };
      playerHealAmount += restoreHp;
      playerDamageTaken = Math.max(0, actor.health - 1);
      playerInvuln = Math.max(playerInvuln, 1.5);
      pushFloatingText(
        floatingTexts,
        nextIdRef,
        playerPos,
        "LAST STAND!",
        "#c084fc",
        "heavy",
      );
      return;
    }

    playerDamageTaken += absorbed.remainingDamage;
    playerInvuln = PLAYER_HIT_INVULN_SECONDS;
    playerHurtFlashSeconds = PLAYER_HURT_FLASH_SECONDS;
    playerHurtDir = sourcePos
      ? normalizeDir({
          x: playerPos.x - sourcePos.x,
          y: playerPos.y - sourcePos.y,
        })
      : { x: 0, y: -1 };
    hitStopSeconds = Math.max(hitStopSeconds, PLAYER_HURT_HITSTOP_SECONDS);
    shake = mergeShake(
      shake.seconds,
      shake.intensity,
      PLAYER_HURT_SHAKE_SECONDS,
      PLAYER_HURT_SHAKE_INTENSITY,
    );
    activeEffects.push({
      affinity: null,
      angle: Math.atan2(playerHurtDir.y, playerHurtDir.x),
      color: "#ef4444",
      durationSeconds: 0.3,
      id: `player-hit-${nextIdRef.value}`,
      kind: "player-hit",
      origin: { ...playerPos },
      radius: 1.35,
      remainingSeconds: 0.3,
    });
    nextIdRef.value += 1;
    events.push("player-hurt");
    pushFloatingText(
      floatingTexts,
      nextIdRef,
      playerPos,
      `-${absorbed.remainingDamage}`,
      "#ef4444",
      "player-hurt",
    );
  };

  // 1. Check item pickups (fixed upgrades + optional attached sandbox effects & authored ability unlocks)
  let collectedItems = gameplay.collectedItems;
  let itemsFound = gameplay.runStats.itemsFound;
  const remainingItems: WorldItemPickup[] = [];
  const pendingItemEffects: ItemPickupEffects[] = [];
  const pendingCustomPassives: CustomPassiveGrant[] = [];
  const pendingAbilityUnlocks: Array<{
    ability: ActiveAbilityDefinition;
    preferredSlot?: HotbarSlotIndex;
  }> = [];
  let statsDirty = false;

  for (const pickup of gameplay.itemPickups) {
    const dist = Math.hypot(
      pickup.point.x - playerPos.x,
      pickup.point.y - playerPos.y,
    );
    const guardianStillActive =
      gameplay.enemies.some((e) => e.id === pickup.guardianId) ||
      dyingEnemies.some(
        (d) => d.enemyId === pickup.guardianId && d.deferDropUntilComplete,
      );
    if (dist <= PICKUP_RADIUS && !guardianStillActive) {
      // Ability-unlock pickups (auras, constructs, defenses, etc.) use the explicit
      // [G] Pick up & compare -> Equip menu so walking over them never overwrites a slot.
      if (isAbilityUnlockPickup(pickup) && pickup.unlockAbility) {
        remainingItems.push(pickup);
        continue;
      }
      if (pickup.customPassive) {
        pendingCustomPassives.push(pickup.customPassive);
        if (pickup.onPickup) {
          pendingItemEffects.push(pickup.onPickup);
        }
        events.push("pickup");
        pushFloatingText(
          floatingTexts,
          nextIdRef,
          pickup.point,
          pickup.customPassive.name,
          pickup.item.color,
        );
        toast = {
          accentColor: pickup.item.color,
          body: pickup.item.description,
          id: `custom-passive:${pickup.id}:${nextIdRef.value}`,
          remainingSeconds: 4.0,
          target: {
            customPassiveId: pickup.customPassive.id,
            page: "Boosts",
          },
          title: `Passive Granted · ${pickup.customPassive.name}`,
        };
        if (pickup.item.id.startsWith("passive-token-")) {
          continue;
        }
      }
      if (
        pickup.id.startsWith("dropped-passive-") &&
        pickup.onPickup?.passives?.length
      ) {
        pendingItemEffects.push(pickup.onPickup);
        events.push("pickup");
        pushFloatingText(
          floatingTexts,
          nextIdRef,
          pickup.point,
          pickup.item.shortTag,
          pickup.item.color,
        );
        toast = {
          accentColor: pickup.item.color,
          body: pickup.item.description,
          id: `dropped-passive:${pickup.id}:${nextIdRef.value}`,
          remainingSeconds: 3.6,
          target: {
            page: "Boosts",
            passiveId: pickup.onPickup?.passives?.[0]?.id,
          },
          title: `Passive Picked Up · ${pickup.item.name}`,
        };
        continue;
      }
      const stackCap = pickup.maxStacks ?? pickup.item.maxStacks;
      if (stackCap !== undefined) {
        const currentStacks = collectedItems.filter(
          (entry) => entry.id === pickup.item.id,
        ).length;
        if (currentStacks >= stackCap) {
          toast = {
            accentColor: pickup.item.color,
            body: `Already holding maximum stacks (${stackCap}) of ${pickup.item.name}.`,
            id: `max-stacks:${pickup.id}:${nextIdRef.value}`,
            remainingSeconds: 2.8,
            target: {
              page: "Boosts",
              relicId: pickup.item.id,
            },
            title: `Max Stacks · ${pickup.item.name}`,
          };
          continue;
        }
      }
      const onPickupPassiveIds = pickup.onPickup?.passives?.map((p) => p.id);
      const collectedEntry: CollectedItemDefinition = {
        ...pickup.item,
        ...(onPickupPassiveIds?.length
          ? { attachedPassiveIds: onPickupPassiveIds }
          : {}),
        contentDefId: pickup.contentDefId ?? pickup.item.contentDefId,
        iconUrl: pickup.iconUrl ?? pickup.item.iconUrl,
        itemKind: pickup.itemKind ?? pickup.item.itemKind,
        maxStacks: stackCap,
      };
      collectedItems = [...collectedItems, collectedEntry];
      itemsFound += 1;
      statsDirty = true;
      if (pickup.item.maxHealthBonus > 0) {
        playerHealAmount += pickup.item.maxHealthBonus;
      }
      if (pickup.onPickup) {
        pendingItemEffects.push(pickup.onPickup);
      }
      events.push("pickup");
      pushFloatingText(
        floatingTexts,
        nextIdRef,
        pickup.point,
        pickup.item.shortTag,
        pickup.item.color,
      );
      toast = {
        accentColor: pickup.item.color,
        body: `${pickup.item.description} · Active this run (Boosts [U]).`,
        id: `relic:${pickup.id}:${nextIdRef.value}`,
        remainingSeconds: 3.6,
        target: {
          page: "Boosts",
          relicId: pickup.item.id,
        },
        title: `Relic · ${pickup.item.name} → Boosts`,
      };
      continue;
    }
    remainingItems.push(pickup);
  }

  // 2. Check wild boost pickups (evolution altar, direct evolution gem, or active ability)
  const affinityPath = gameplay.affinityPath;
  let pendingEvolutionChoice = gameplay.pendingEvolutionChoice;
  let pendingDirectEvolution: {
    affinity: AffinityPath;
    point: GridPoint;
  } | null = null;
  let unlockedAbilities = gameplay.unlockedAbilities;
  const remainingBoosts: WorldBoostPickup[] = [];

  for (const pickup of gameplay.boostPickups) {
    const dist = Math.hypot(
      pickup.point.x - playerPos.x,
      pickup.point.y - playerPos.y,
    );
    const isLockedBranch =
      pickup.boost.kind === "evolution" &&
      (affinityPath !== null || Boolean(gameplay.chosenCustomEvolutionId));

    // Ability boosts (e.g. Ink Nova) never auto-equip on walkover — players inspect
    // via [G] and explicitly drag them into a hotbar slot like weapons & gems.
    if (pickup.boost.kind === "ability") {
      remainingBoosts.push(pickup);
      continue;
    }

    if (dist <= PICKUP_RADIUS && !isLockedBranch) {
      if (pickup.boost.kind === "evolution" && pickup.boost.affinity) {
        pendingDirectEvolution = {
          affinity: pickup.boost.affinity,
          point: pickup.point,
        };
        events.push("pickup");
        continue;
      }
      if (pickup.boost.kind === "evolution") {
        pendingEvolutionChoice = true;
      } else if (
        pickup.boost.kind === "ability" &&
        pickup.boost.abilityId &&
        !unlockedAbilities.includes(pickup.boost.abilityId)
      ) {
        unlockedAbilities = [...unlockedAbilities, pickup.boost.abilityId];
      }
      events.push("pickup");
      pushFloatingText(
        floatingTexts,
        nextIdRef,
        pickup.point,
        pickup.boost.shortTag,
        pickup.boost.color,
      );
      let boostTarget: ToastTarget = { page: "Boosts" };
      if (pickup.boost.kind === "evolution") {
        boostTarget = { page: "Character" };
      } else if (pickup.boost.kind === "ability") {
        boostTarget = { page: "Weapons" };
      }
      toast = {
        accentColor: pickup.boost.color,
        body:
          pickup.boost.kind === "evolution"
            ? "Evolution ready! Walk up to one of the 3 Evolution Orbs and press [G]."
            : pickup.boost.description,
        id: `boost:${pickup.id}:${nextIdRef.value}`,
        remainingSeconds: 4.5,
        target: boostTarget,
        title: `Boost Discovered · ${pickup.boost.name}`,
      };
      continue;
    }
    remainingBoosts.push(pickup);
  }

  // Tower lore signs are now interactive signposts read with [G] (`NpcInteractionModal`).
  const discoveredLoreIds = gameplay.discoveredLoreIds;
  const loreFound = gameplay.runStats.loreFound;

  const survivingCustomPassives: ActiveCustomPassive[] = [];
  const expiredCustomPassives: ActiveCustomPassive[] = [];
  for (const cp of gameplay.activeCustomPassives ?? []) {
    if (cp.remainingSeconds === undefined) {
      survivingCustomPassives.push(cp);
      continue;
    }
    const nextRemaining = cp.remainingSeconds - dt;
    if (nextRemaining <= 0) {
      expiredCustomPassives.push(cp);
      statsDirty = true;
      continue;
    }
    survivingCustomPassives.push({
      ...cp,
      remainingSeconds: nextRemaining,
    });
  }

  const chosenCustomEvolution = getChosenCustomEvolution(gameplay);
  let currentStats = statsDirty
    ? computeDerivedStats(
        gameplay.level,
        collectedItems,
        affinityPath,
        DEFAULT_WANDERER_CONFIG,
        gameplay.allocatedStats,
        survivingCustomPassives,
        chosenCustomEvolution,
        gameplay.evolutionTier,
        gameplay.evolutionFormId,
        gameplay.evolutionTier2FormId,
        gameplay.evolutionTier3FormId,
      )
    : gameplay.stats;

  // Helper tracking direct enemy damage against active companions across projectiles, hazards, slams, and bursts
  let damageableCompanions = [...gameplay.companions];
  const damageCompanionAt = (
    compIndex: number,
    rawDamage: number,
    sourcePos: GridPoint,
  ): boolean => {
    const target = damageableCompanions[compIndex];
    if (!target || target.health <= 0 || target.reviveRemainingSeconds > 0) {
      return false;
    }
    const res = applyDamageToCompanion(target, rawDamage);
    if (res.damageApplied <= 0 && res.shieldAbsorbed <= 0) {
      return false;
    }
    if (res.expired) {
      damageableCompanions.splice(compIndex, 1);
      pushFloatingText(
        floatingTexts,
        nextIdRef,
        { x: target.position.x, y: target.position.y + 0.35 },
        "FALL!",
        "#f87171",
      );
    } else {
      damageableCompanions[compIndex] = res.companion;
      const label =
        res.damageApplied > 0
          ? `-${res.damageApplied}`
          : `(${res.shieldAbsorbed})`;
      pushFloatingText(
        floatingTexts,
        nextIdRef,
        { x: target.position.x, y: target.position.y + 0.25 },
        label,
        res.damageApplied > 0 ? "#f87171" : "#38bdf8",
      );
    }
    const hitAngle = Math.atan2(
      target.position.y - sourcePos.y,
      target.position.x - sourcePos.x,
    );
    activeEffects.push({
      affinity: null,
      angle: hitAngle,
      color: "#f87171",
      durationSeconds: 0.18,
      id: `comp-hurt-${nextIdRef.value}`,
      kind: "hit-spark",
      origin: { ...target.position },
      radius: Math.max(0.45, target.radius * 1.15),
      remainingSeconds: 0.18,
    });
    nextIdRef.value += 1;
    return true;
  };
  const damageCompanionsInRadius = (
    center: GridPoint,
    radius: number,
    rawDamage: number,
  ): void => {
    for (let i = damageableCompanions.length - 1; i >= 0; i -= 1) {
      const comp = damageableCompanions[i];
      if (!comp || comp.health <= 0 || comp.reviveRemainingSeconds > 0) {
        continue;
      }
      const d = Math.hypot(
        comp.position.x - center.x,
        comp.position.y - center.y,
      );
      if (d <= radius + comp.radius) {
        damageCompanionAt(i, rawDamage, center);
      }
    }
  };

  // 4. Step enemy projectiles (reflecting them as player projectiles if Reflect Ward is active)
  const nextProjectiles: EnemyProjectile[] = [];
  const reflectedProjectiles: PlayerProjectile[] = [];
  const activeCitadels = gameplay.evolutionRuntime?.citadels ?? [];
  const blockedCitadelIds = new Set<string>();
  for (const proj of gameplay.projectiles) {
    const remaining = proj.remainingSeconds - dt;
    if (remaining <= 0) continue;
    let vx = proj.velocity.x;
    let vy = proj.velocity.y;
    const speed = Math.hypot(vx, vy);
    let boomerangReturning = proj.boomerangReturning ?? false;
    const stepDist = speed * dt;
    const distanceTraveled = (proj.distanceTraveled ?? 0) + stepDist;

    if (proj.boomerangOrigin && !boomerangReturning) {
      const turnRange = (proj.maxRange ?? 7) * 0.52;
      if (distanceTraveled >= turnRange) {
        boomerangReturning = true;
      }
    }
    if (proj.boomerangOrigin && boomerangReturning) {
      const back = normalizeDir({
        x: proj.boomerangOrigin.x - proj.position.x,
        y: proj.boomerangOrigin.y - proj.position.y,
      });
      vx = back.x * speed;
      vy = back.y * speed;
    } else if (proj.homingTurnRate && proj.homingTurnRate > 0 && speed > 0.1) {
      const curAngle = Math.atan2(vy, vx);
      const desiredAngle = Math.atan2(
        playerPos.y - proj.position.y,
        playerPos.x - proj.position.x,
      );
      let diff = desiredAngle - curAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const maxTurn = proj.homingTurnRate * dt;
      const nextAngle = curAngle + Math.max(-maxTurn, Math.min(maxTurn, diff));
      vx = Math.cos(nextAngle) * speed;
      vy = Math.sin(nextAngle) * speed;
    }

    const nextPos = {
      x: proj.position.x + vx * dt,
      y: proj.position.y + vy * dt,
    };

    // Solid stone walls & closed room doors shatter enemy projectiles.
    if (
      world?.walls &&
      world.walls.length > 0 &&
      findFirstWallHit(proj.position, nextPos, undefined, world.walls)
    ) {
      continue;
    }

    // Rune Citadel fortress walls shatter incoming enemy projectiles (outgoing player shots pass freely)
    if (activeCitadels.length > 0) {
      let wardHitPoint: GridPoint | null = null;
      for (const citadel of activeCitadels) {
        const hit = doesSegmentCrossCitadelInward(
          proj.position,
          nextPos,
          proj.radius,
          citadel,
        );
        if (!hit) continue;
        wardHitPoint = hit;
        blockedCitadelIds.add(citadel.id);
        break;
      }
      if (wardHitPoint) {
        activeEffects.push({
          affinity: "verdant",
          angle: 0,
          color: "#f59e0b",
          durationSeconds: 0.28,
          id: `citadel-ward-${nextIdRef.value}`,
          kind: "nova",
          origin: { ...wardHitPoint },
          radius: 0.68,
          remainingSeconds: 0.28,
        });
        nextIdRef.value += 1;
        pushFloatingText(
          floatingTexts,
          nextIdRef,
          wardHitPoint,
          "WARDED!",
          "#fbbf24",
        );
        events.push("evo-citadel-ward");
        continue;
      }
    }

    // Orbiting Shields — revolving plates intercept and shatter incoming projectiles
    const orbitPlates = getOrbitShieldPositions(playerPos, playerDefenseState);
    if (orbitPlates.length > 0) {
      const struckPlate = orbitPlates.some(
        (plate) =>
          Math.hypot(nextPos.x - plate.x, nextPos.y - plate.y) <=
          proj.radius + 0.48,
      );
      if (struckPlate) {
        const nextCount = Math.max(
          0,
          (playerDefenseState.orbitShieldCount ?? 0) - 1,
        );
        playerDefenseState = {
          ...playerDefenseState,
          orbitShieldCount: nextCount,
          orbitShieldRemainingSeconds:
            nextCount > 0 ? playerDefenseState.orbitShieldRemainingSeconds : 0,
        };
        events.push("player-parried");
        pushFloatingText(
          floatingTexts,
          nextIdRef,
          nextPos,
          "INTERCEPTED!",
          "#f59e0b",
        );
        continue;
      }
    }

    // Directional Vanguard Shield — intercepts enemy projectiles inside the shield arc
    if (
      (playerDefenseState.directionalShieldRemainingSeconds ?? 0) > 0 &&
      (playerDefenseState.directionalShieldHp ?? 0) > 0 &&
      Math.hypot(nextPos.x - playerPos.x, nextPos.y - playerPos.y) <=
        proj.radius + 1.08 &&
      isPointInsideShieldArc(
        playerPos,
        playerDefenseState.directionalShieldAngleRad ?? 0,
        playerDefenseState.directionalShieldArcRad ?? 2.1,
        nextPos,
      )
    ) {
      const nextShieldHp = Math.max(
        0,
        (playerDefenseState.directionalShieldHp ?? 0) - proj.damage,
      );
      playerDefenseState = {
        ...playerDefenseState,
        directionalShieldHp: nextShieldHp,
        directionalShieldRemainingSeconds:
          nextShieldHp > 0
            ? playerDefenseState.directionalShieldRemainingSeconds
            : 0,
      };
      pushFloatingText(
        floatingTexts,
        nextIdRef,
        nextPos,
        "BLOCKED!",
        "#38bdf8",
      );
      continue;
    }

    const hitDist = Math.hypot(
      nextPos.x - playerPos.x,
      nextPos.y - playerPos.y,
    );
    if (hitDist <= proj.radius + 0.42) {
      if (playerDefenseState.reflectRemainingSeconds > 0) {
        const revSpeed = Math.max(8, speed * 1.35);
        const revAngle = Math.atan2(-vy, -vx);
        const revDmg = Math.max(
          4,
          Math.round(proj.damage * playerDefenseState.reflectDamageMultiplier),
        );
        reflectedProjectiles.push({
          affinity: gameplay.affinityPath,
          angle: revAngle,
          baseSpeed: revSpeed,
          boomerang: null,
          chain: null,
          chainRemaining: 0,
          chargeRatio: 0,
          color: "#38bdf8",
          damage: revDmg,
          distanceTraveled: 0,
          elapsedSeconds: 0,
          hitCooldowns: {},
          hitEnemyIds: [],
          homing: { acquireRadius: 8, turnRateRadPerSec: 6 },
          id: `reflect-${nextIdRef.value}`,
          isSplitChild: false,
          maxLifetimeSeconds: 1.6,
          maxRange: 10,
          orbit: null,
          orbitAngle: 0,
          phase: "outbound",
          pierceRemaining: 0,
          position: { ...nextPos },
          radius: Math.max(0.24, proj.radius),
          recall: null,
          speed: revSpeed,
          split: null,
          trail: [{ ...nextPos }],
          velocity: {
            x: Math.cos(revAngle) * revSpeed,
            y: Math.sin(revAngle) * revSpeed,
          },
        });
        nextIdRef.value += 1;
        events.push("player-reflected");
        pushFloatingText(
          floatingTexts,
          nextIdRef,
          playerPos,
          "REFLECT!",
          "#38bdf8",
        );
        continue;
      }
      tryDamagePlayer(proj.damage, proj.position);
      if (proj.slowRatio && proj.slowRatio > 0 && !playerIsDodging) {
        playerDefenseState = applyPlayerSlow(
          playerDefenseState,
          proj.slowRatio,
          proj.slowDurationSeconds ?? 1.9,
        );
        pushFloatingText(
          floatingTexts,
          nextIdRef,
          { x: playerPos.x, y: playerPos.y + 0.5 },
          "WEBBED!",
          "#94a3b8",
          "heavy",
        );
      }
      if (proj.spawnWebOnHit) {
        gameplay.groundHazards.push({
          color: "#cbd5e1",
          damagePerTick: Math.max(2, Math.round(proj.damage * 0.25)),
          durationSeconds: 3.8,
          id: `eweb-${nextIdRef.value++}`,
          kind: "web",
          ownerTeam: "enemy",
          position: { ...nextPos },
          radius: 1.45,
          remainingSeconds: 3.8,
          slowRatio: proj.slowRatio ?? 0.5,
          tickAccumulator: 0,
          tickIntervalSeconds: 0.75,
          ...(proj.visualSourceKey
            ? {
                visualParticleSlot: "bramble-web-zone",
                visualSourceKey: proj.visualSourceKey,
              }
            : {}),
        });
      }
      if (!proj.piercing) {
        continue;
      }
    }

    // Check enemy projectile collision against living companions
    let hitCompanion = false;
    for (let ci = damageableCompanions.length - 1; ci >= 0; ci -= 1) {
      const comp = damageableCompanions[ci];
      if (!comp || comp.health <= 0 || comp.reviveRemainingSeconds > 0) {
        continue;
      }
      const compDist = Math.hypot(
        nextPos.x - comp.position.x,
        nextPos.y - comp.position.y,
      );
      if (compDist <= proj.radius + comp.radius) {
        damageCompanionAt(ci, proj.damage, proj.position);
        hitCompanion = true;
        if (!proj.piercing) break;
      }
    }
    if (hitCompanion && !proj.piercing) {
      continue;
    }
    nextProjectiles.push({
      ...proj,
      boomerangReturning,
      distanceTraveled,
      position: nextPos,
      remainingSeconds: remaining,
      velocity: { x: vx, y: vy },
    });
  }

  // 4b. Check wild forage clusters (safe sustenance: small HP + XP)
  let foragedXp = 0;
  const remainingForage: ForageSpot[] = [];
  for (const spot of gameplay.foragePickups) {
    const dist = Math.hypot(
      spot.point.x - playerPos.x,
      spot.point.y - playerPos.y,
    );
    if (dist <= (spot.kind === "fountain" ? 1.55 : 0.95)) {
      playerHealAmount += spot.healAmount;
      if (spot.manaAmount && spot.manaAmount > 0) {
        playerManaRefund += spot.manaAmount;
      }
      foragedXp += spot.xpAmount;
      events.push("pickup");
      if (spot.kind === "fountain") {
        if (spot.id.startsWith("fountain-rest-")) {
          toast = {
            accentColor: "#38bdf8",
            body: "Full HP & MP restored. Ascend the staircase whenever you are ready.",
            remainingSeconds: 4.5,
            title: "Restored at Healing Fountain",
          };
        } else if (spot.id.endsWith("-entry")) {
          toast = {
            accentColor: "#38bdf8",
            body: "Full HP & MP restored. Step through an archway when you are ready to explore this floor.",
            remainingSeconds: 4.5,
            title: "Entry Sanctum · Restored",
          };
        } else if (spot.id !== "fountain-finale") {
          toast = {
            accentColor: "#38bdf8",
            body: "Take the upper trail for a guarded relic, or follow the lower trail to the boss.",
            remainingSeconds: 5,
            title: "Fork ahead · Elite hunt",
          };
        }
        activeEffects.push({
          affinity: null,
          angle: 0,
          color: "#38bdf8",
          durationSeconds: 0.75,
          id: `fountain-${nextIdRef.value++}`,
          kind: "nova",
          origin: { ...spot.point },
          radius: 2.6,
          remainingSeconds: 0.75,
        });
        pushFloatingText(
          floatingTexts,
          nextIdRef,
          spot.point,
          "FOUNTAIN · FULL HP & MP!",
          "#38bdf8",
          "heavy",
        );
      } else {
        pushFloatingText(
          floatingTexts,
          nextIdRef,
          spot.point,
          `+${spot.healAmount} HP · +${spot.xpAmount} XP`,
          "#4ade80",
        );
      }
      continue;
    }
    remainingForage.push(spot);
  }

  // 4c. Wilds treasures, supplies, and consumables stay on the ground until
  // the player presses [G] (`collectNearestWorldLoot`) — never auto-collect on walkover.
  const nextBackpack = getBackpackState(gameplay);
  const remainingLootPickups: WorldLootPickup[] = [
    ...(gameplay.lootPickups ?? []),
    ...spoils,
  ];

  // 5. Step enemies (DoTs, aggro, telegraphed attacks, living patrol)
  let totalXpFromDots = foragedXp;
  let dotAlphaPts = 0;
  let dotKills = 0;
  let bossDefeated = gameplay.runStats.bossDefeated;
  const defeatedEncounterIds = [...(gameplay.defeatedEncounterIds ?? [])];
  const nextEnemies: EnemyInstance[] = [];

  // 4b. Step player ranged projectiles (orbit, homing, boomerang, pierce, burst spawns)
  const sharedBudgets =
    gameplay.powerLab?.activeTickBudgets ?? createTickActivationBudgets();
  const fieldShots = prepareFieldShots(gameplay, dt, world);
  const rangedStep = stepPlayerProjectiles(
    fieldShots.shots,
    gameplay.pendingProjectiles,
    gameplay.enemies
      .filter((enemy) => !isBossDormant(enemy))
      .map((enemy) => ({
        id: enemy.id,
        position: enemy.position,
        radius:
          ENEMY_ARCHETYPES[enemy.kind].radius * (enemy.isAlpha ? 1.28 : 1),
      })),
    playerPos,
    dt,
    nextIdRef,
    {
      bounds: world?.bounds ?? DEFAULT_WANDERER_CONFIG.bounds,
      ...(gameplay.powerLab
        ? {
            enemyProjectiles: nextProjectiles,
            payloadBudget: { remaining: sharedBudgets.payloadRemaining },
          }
        : {}),
      ...(world ? { resolveWallCollision: world.resolveCollision } : {}),
      ...(world?.walls ? { walls: world.walls } : {}),
    },
  );
  const nextPendingProjectiles = [...rangedStep.nextPending];
  const nextPlayerProjectiles = [
    ...rangedStep.nextProjectiles,
    ...reflectedProjectiles,
  ];
  if (rangedStep.billiardClacks && rangedStep.billiardClacks.length > 0) {
    for (const pt of rangedStep.billiardClacks) {
      activeEffects.push({
        affinity: "verdant",
        angle: 0,
        color: "#fbbf24",
        durationSeconds: 0.32,
        id: `billiard-clack-${nextIdRef.value}`,
        kind: "nova",
        origin: { ...pt },
        radius: 1.9,
        remainingSeconds: 0.32,
      });
      nextIdRef.value += 1;
    }
    shake = mergeShake(shake.seconds, shake.intensity, 0.16, 6);
    events.push("evo-boulder-clack");
  }
  if (rangedStep.boulderCrumbles && rangedStep.boulderCrumbles.length > 0) {
    for (const crumble of rangedStep.boulderCrumbles) {
      activeEffects.push({
        affinity: "verdant",
        angle: 0,
        color: "#57534e",
        durationSeconds: 0.65,
        id: `boulder-crumble-${nextIdRef.value}`,
        kind: "nova",
        origin: { ...crumble.position },
        radius: crumble.radius,
        remainingSeconds: 0.65,
      });
      nextIdRef.value += 1;
    }
    events.push("evo-boulder-crumble");
  }

  const workingEnemies = [...gameplay.enemies];
  const shotRuntime: PowerLabRuntimeState["projectileRuntime"] = {
    ...fieldShots.runtime?.projectileRuntime,
  };
  const owners = new Map(Object.values(shotRuntime).map((r) => [r.castId, r]));
  for (const shot of [...rangedStep.nextProjectiles, ...rangedStep.hits]) {
    const id = "projectileId" in shot ? shot.projectileId : shot.id;
    const owner = shot.castId && owners.get(shot.castId);
    if (owner && !shotRuntime[id]) shotRuntime[id] = owner;
  }
  const directHits = rangedStep.hits.filter(
    (h) => h.sourceKind !== "satellite",
  );
  const powerLabHits = directHits.filter((h) => shotRuntime[h.projectileId]);
  const standardRangedHits = directHits.filter(
    (h) => !shotRuntime[h.projectileId],
  );
  if (standardRangedHits.length > 0) {
    for (const hit of standardRangedHits) {
      const idx = workingEnemies.findIndex((enemy) => enemy.id === hit.enemyId);
      if (idx === -1) continue;
      const targetEnemy = workingEnemies[idx];
      if (!targetEnemy) continue;
      if (targetEnemy.construct && targetEnemy.behaviorState) {
        const reflCheck = evaluateIncomingDamageTraits(
          targetEnemy.construct,
          targetEnemy.behaviorState,
          hit.damage,
          playerPos,
          targetEnemy.position,
          targetEnemy.stunRemainingSeconds > 0,
          true,
        );
        if (reflCheck.reflectedProjectile) {
          const backDir = normalizeDir({
            x: playerPos.x - targetEnemy.position.x,
            y: playerPos.y - targetEnemy.position.y,
          });
          nextProjectiles.push({
            color: "#ec4899",
            damage: Math.max(6, Math.round(hit.damage * 0.7)),
            id: `ereflect-${nextIdRef.value}`,
            position: { ...targetEnemy.position },
            radius: 0.26,
            remainingSeconds: 1.8,
            velocity: { x: backDir.x * 8.2, y: backDir.y * 8.2 },
          });
          nextIdRef.value += 1;
          pushFloatingText(
            floatingTexts,
            nextIdRef,
            { x: targetEnemy.position.x, y: targetEnemy.position.y + 0.45 },
            "REFLECTED!",
            "#ec4899",
            "heavy",
          );
          workingEnemies[idx] = {
            ...targetEnemy,
            behaviorState: reflCheck.nextRuntime,
          };
          continue;
        }
      }
      const arch = ENEMY_ARCHETYPES[targetEnemy.kind];
      const sourceShot = fieldShots.shots.find(
        (s) => s.id === hit.projectileId,
      );
      const weaponDef =
        sourceShot?.weaponKind && sourceShot.weaponKind !== "arcane-bolt"
          ? RANGED_WEAPON_CATALOG[sourceShot.weaponKind]
          : null;
      const critRoll =
        weaponDef && weaponDef.critChanceBonus > 0
          ? rollCriticalHit(
              hit.damage,
              weaponDef.critChanceBonus,
              1.75 + (weaponDef.critMultiplierBonus ?? 0),
              rng,
            )
          : { damage: hit.damage, isCrit: false };
      const dmgRes = damageEnemy(
        targetEnemy,
        critRoll.damage,
        hit.affinity,
        currentStats,
        hit.knockbackDir,
        hit.knockbackDist,
        resolveCollision,
        floatingTexts,
        nextIdRef,
        events,
        {
          extraStatuses:
            hit.statusEffects && hit.statusEffects.length > 0
              ? hit.statusEffects
              : undefined,
          isCrit: critRoll.isCrit,
        },
      );
      if (currentStats.leechHealPerHit > 0) {
        playerHealAmount += currentStats.leechHealPerHit;
      }
      if (dmgRes.enemy) {
        const updatedEnemy = hit.bluefireCurse
          ? applyBluefireCurse(dmgRes.enemy, hit.bluefireCurse)
          : dmgRes.enemy;
        activeEffects.push({
          affinity: hit.affinity,
          angle: Math.atan2(hit.knockbackDir.y, hit.knockbackDir.x),
          color: hit.bluefireCurse
            ? "#38bdf8"
            : hit.affinity
              ? currentStats.attackColor
              : "#3b82f6",
          durationSeconds: 0.2,
          id: `ranged-hit-${nextIdRef.value}`,
          kind: "hit-spark",
          origin: { ...updatedEnemy.position },
          radius: Math.max(0.55, arch.radius * 1.25),
          remainingSeconds: 0.2,
        });
        nextIdRef.value += 1;
        workingEnemies[idx] = updatedEnemy;
      } else {
        maybeQueueBluefireDeath(targetEnemy, hit.bluefireCurse, bluefireDeaths);
        const deathFx = recordEnemyDeath(
          targetEnemy,
          hit.knockbackDir,
          dyingEnemies,
          activeEffects,
          nextIdRef,
        );
        hitStopSeconds = Math.max(hitStopSeconds, deathFx.hitStopSeconds);
        shake = mergeShake(
          shake.seconds,
          shake.intensity,
          deathFx.screenShakeSeconds,
          deathFx.screenShakeIntensity,
        );
        const outcome = recordDefeatedBossOutcome(
          targetEnemy,
          defeatedEncounterIds,
          bossDefeated,
        );
        bossDefeated = outcome.bossDefeated;
        if (outcome.toast) toast = outcome.toast;
        if (!outcome.alreadyAwardedEncounter) {
          totalXpFromDots += dmgRes.xpAwarded;
          dotAlphaPts += dmgRes.alphaBonusPoints;
        }
        dotKills += 1;
        workingEnemies.splice(idx, 1);
      }
    }
  }

  // 4c. Step active companions (melee pursuit/strikes, formations & companion relations)
  const companionTargets = workingEnemies
    .filter((enemy) => !isBossDormant(enemy))
    .map((enemy) => ({
      health: enemy.health,
      id: enemy.id,
      position: enemy.position,
      radius: ENEMY_ARCHETYPES[enemy.kind].radius * (enemy.isAlpha ? 1.28 : 1),
    }));
  const bonded = damageableCompanions.filter((c) => c.relations?.length);
  const relationState =
    gameplay.powerLab?.companionRelationState ??
    createInitialCompanionRelationState();
  // Trigger breeder spawns once per 3.5s interval when living breeder companions are in combat
  const timeSec = gameplay.powerLab?.elapsedSeconds ?? 0;
  const prevTimeSec = Math.max(0, timeSec - dt);
  const breederIntervalSeconds = 3.5;
  const breederTickDue =
    companionTargets.length > 0 &&
    timeSec >= breederIntervalSeconds &&
    Math.floor(prevTimeSec / breederIntervalSeconds) !==
      Math.floor(timeSec / breederIntervalSeconds);
  const breederSpawnRequests = breederTickDue
    ? bonded
        .filter(
          (c) =>
            c.health > 0 &&
            c.reviveRemainingSeconds <= 0 &&
            !c.isTemporary &&
            c.relations?.includes("breeder"),
        )
        .map((c) => c.id)
    : [];
  const scavengerPickups = bonded.some((c) =>
    c.relations?.includes("scavenger"),
  )
    ? [
        ...gameplay.itemPickups.map((p) => ({ id: p.id, point: p.point })),
        ...gameplay.foragePickups.map((p) => ({ id: p.id, point: p.point })),
        ...gameplay.boostPickups.map((p) => ({ id: p.id, point: p.point })),
      ]
    : undefined;
  const activeFormation: PackFormation = gameplay.packFormation ?? "flank";
  const relations = bonded.length
    ? stepCompanionRelations({
        aimDir: gameplay.bufferedAttackAim,
        breederSpawnRequests,
        companions: damageableCompanions,
        dtSeconds: dt,
        enemies: companionTargets,
        formation: activeFormation,
        incomingPlayerDamage: playerDamageTaken
          ? [{ amount: playerDamageTaken, playerId: "player" }]
          : [],
        maxTotalCompanions: gameplay.maxCompanions,
        pickups: scavengerPickups,
        playerHealthById: {
          player: {
            health: actor?.health ?? currentStats.maxHealth,
            maxHealth: currentStats.maxHealth,
          },
        },
        playerPositions: { player: playerPos },
        primaryPlayerId: "player",
        resolveCollision,
        rng,
        sourceActions: gameplay.powerLab?.pendingCopies,
        state: {
          ...relationState,
          nextId: nextIdRef.value,
        },
        timeSeconds: timeSec,
      })
    : undefined;
  const companionStep =
    relations ??
    stepCompanions(
      damageableCompanions,
      companionTargets,
      playerPos,
      dt,
      resolveCollision,
      nextIdRef,
      rng,
      {
        aimDir: gameplay.bufferedAttackAim,
        commandOrders: relationState.commands,
        formation: activeFormation,
        timeSeconds: timeSec,
      },
    );
  if (relations) {
    nextIdRef.value = relations.state.nextId;
    playerHealAmount += relations.playerHeals.reduce((n, h) => n + h.amount, 0);
    playerDamageTaken = relations.playerDamageTaken.player ?? playerDamageTaken;
  }
  const nextCompanions =
    "nextCompanions" in companionStep
      ? companionStep.nextCompanions
      : companionStep.companions;
  damageableCompanions = nextCompanions;
  nextPlayerProjectiles.push(...companionStep.spawnedProjectiles);
  nextPendingProjectiles.push(...companionStep.spawnedPending);

  for (const hit of companionStep.meleeHits) {
    const idx = workingEnemies.findIndex((enemy) => enemy.id === hit.enemyId);
    if (idx === -1) continue;
    const targetEnemy = workingEnemies[idx];
    if (!targetEnemy) continue;
    const arch = ENEMY_ARCHETYPES[targetEnemy.kind];
    const dmgRes = damageEnemy(
      targetEnemy,
      hit.damage,
      hit.affinity,
      currentStats,
      hit.knockbackDir,
      hit.knockbackDist,
      resolveCollision,
      floatingTexts,
      nextIdRef,
      events,
      { extraStatuses: hit.statuses, isCrit: hit.isCrit },
    );
    const hitAngle = Math.atan2(hit.knockbackDir.y, hit.knockbackDir.x);
    activeEffects.push({
      affinity: hit.affinity,
      angle: hitAngle,
      color: hit.isCrit ? "#facc15" : "#fde68a",
      durationSeconds: 0.22,
      id: `comp-slash-${nextIdRef.value}`,
      kind: "slash",
      origin: { ...hit.origin },
      radius: Math.max(
        1.1,
        Math.hypot(
          targetEnemy.position.x - hit.origin.x,
          targetEnemy.position.y - hit.origin.y,
        ),
      ),
      remainingSeconds: 0.22,
    });
    nextIdRef.value += 1;
    if (dmgRes.enemy) {
      activeEffects.push({
        affinity: hit.affinity,
        angle: hitAngle,
        color: hit.isCrit ? "#facc15" : "#f59e0b",
        durationSeconds: 0.22,
        id: `comp-hit-${nextIdRef.value}`,
        kind: "hit-spark",
        origin: { ...dmgRes.enemy.position },
        radius: Math.max(0.75, arch.radius * 1.35),
        remainingSeconds: 0.22,
      });
      nextIdRef.value += 1;
      workingEnemies[idx] = dmgRes.enemy;
    } else {
      maybeQueueBluefireDeath(targetEnemy, undefined, bluefireDeaths);
      const deathFx = recordEnemyDeath(
        targetEnemy,
        hit.knockbackDir,
        dyingEnemies,
        activeEffects,
        nextIdRef,
      );
      hitStopSeconds = Math.max(hitStopSeconds, deathFx.hitStopSeconds);
      shake = mergeShake(
        shake.seconds,
        shake.intensity,
        deathFx.screenShakeSeconds,
        deathFx.screenShakeIntensity,
      );
      const outcome = recordDefeatedBossOutcome(
        targetEnemy,
        defeatedEncounterIds,
        bossDefeated,
      );
      bossDefeated = outcome.bossDefeated;
      if (outcome.toast) toast = outcome.toast;
      if (!outcome.alreadyAwardedEncounter) {
        totalXpFromDots += dmgRes.xpAwarded;
        dotAlphaPts += dmgRes.alphaBonusPoints;
      }
      dotKills += 1;
      workingEnemies.splice(idx, 1);
      // Award evolution progress to the killing companion if bonded with `evolution`
      const killerIdx = nextCompanions.findIndex(
        (c) => c.id === hit.companionId,
      );
      const killer = killerIdx !== -1 ? nextCompanions[killerIdx] : undefined;
      if (killer?.relations?.includes("evolution")) {
        nextCompanions[killerIdx] = {
          ...killer,
          evolutionProgress: (killer.evolutionProgress ?? 0) + 1,
        };
      }
    }
  }

  // Apply companion relation hits (Link Beam, Carried Aura, Sacrifice, Rebirth)
  for (const rHit of relations?.relationHits ?? []) {
    const idx = workingEnemies.findIndex((enemy) => enemy.id === rHit.enemyId);
    if (idx === -1) continue;
    const targetEnemy = workingEnemies[idx];
    if (!targetEnemy) continue;
    const arch = ENEMY_ARCHETYPES[targetEnemy.kind];
    const dmgRes = damageEnemy(
      targetEnemy,
      rHit.damage,
      null,
      currentStats,
      { x: 1, y: 0 },
      0.25,
      resolveCollision,
      floatingTexts,
      nextIdRef,
      events,
      { extraStatuses: rHit.statuses },
    );
    if (dmgRes.enemy) {
      activeEffects.push({
        affinity: null,
        angle: 0,
        color: rHit.relation === "link" ? "#38bdf8" : "#c084fc",
        durationSeconds: 0.2,
        id: `comp-rel-hit-${nextIdRef.value}`,
        kind: "hit-spark",
        origin: { ...dmgRes.enemy.position },
        radius: Math.max(0.55, arch.radius * 1.15),
        remainingSeconds: 0.2,
      });
      nextIdRef.value += 1;
      workingEnemies[idx] = dmgRes.enemy;
    } else {
      maybeQueueBluefireDeath(targetEnemy, undefined, bluefireDeaths);
      const deathFx = recordEnemyDeath(
        targetEnemy,
        { x: 1, y: 0 },
        dyingEnemies,
        activeEffects,
        nextIdRef,
      );
      hitStopSeconds = Math.max(hitStopSeconds, deathFx.hitStopSeconds);
      shake = mergeShake(
        shake.seconds,
        shake.intensity,
        deathFx.screenShakeSeconds,
        deathFx.screenShakeIntensity,
      );
      const outcome = recordDefeatedBossOutcome(
        targetEnemy,
        defeatedEncounterIds,
        bossDefeated,
      );
      bossDefeated = outcome.bossDefeated;
      if (outcome.toast) toast = outcome.toast;
      if (!outcome.alreadyAwardedEncounter) {
        totalXpFromDots += dmgRes.xpAwarded;
        dotAlphaPts += dmgRes.alphaBonusPoints;
      }
      dotKills += 1;
      workingEnemies.splice(idx, 1);
    }
  }

  // Standard / evolution delayed-explosion & sticky-bomb detonations
  // (Power Lab-owned casts are resolved inside `consumeRangedStepEvents` via `waveBRuntime`)
  const standardExplosions = (rangedStep.explosions ?? []).filter(
    (exp) => !gameplay.powerLab || !exp.castId || !owners.has(exp.castId),
  );
  if (standardExplosions.length > 0) {
    let sawVerdantBloom = false;
    let sawFireBlast = false;
    for (const det of standardExplosions) {
      const pushDist = det.knockbackDist ?? 0.85;
      const explosionAffinity = det.affinity ?? affinityPath;
      if (
        explosionAffinity === "verdant" ||
        det.visualSlot === "evo-solstice-burst"
      ) {
        sawVerdantBloom = true;
      } else if (
        explosionAffinity === "ember" ||
        det.visualSlot === "evo-meteor"
      ) {
        sawFireBlast = true;
      }
      activeEffects.push({
        affinity: explosionAffinity,
        angle: 0,
        color: det.color ?? "#f97316",
        durationSeconds: 0.52,
        id: `delayed-boom-${nextIdRef.value}`,
        kind: "nova",
        origin: { ...det.position },
        radius: det.radius,
        remainingSeconds: 0.52,
        ...(det.visualSlot ? { visualParticleSlot: det.visualSlot } : {}),
        visualSourceKey: "player-ability",
      });
      nextIdRef.value += 1;

      for (let i = workingEnemies.length - 1; i >= 0; i -= 1) {
        const enemy = workingEnemies[i];
        if (!enemy || isBossDormant(enemy)) continue;
        const arch = ENEMY_ARCHETYPES[enemy.kind];
        const enemyRadius = arch.radius * (enemy.isAlpha ? 1.28 : 1);
        const dx = enemy.position.x - det.position.x;
        const dy = enemy.position.y - det.position.y;
        const dist = Math.hypot(dx, dy);
        if (dist > det.radius + enemyRadius) continue;

        const knockDir =
          dist > 0.01
            ? { x: dx / dist, y: dy / dist }
            : normalizeDir({
                x: enemy.position.x - playerPos.x,
                y: enemy.position.y - playerPos.y,
              });
        const dmgRes = damageEnemy(
          enemy,
          det.damage,
          explosionAffinity,
          currentStats,
          knockDir,
          pushDist,
          resolveCollision,
          floatingTexts,
          nextIdRef,
          events,
          {
            extraStatuses:
              det.statusEffects && det.statusEffects.length > 0
                ? det.statusEffects
                : undefined,
          },
        );
        if (dmgRes.enemy) {
          workingEnemies[i] = dmgRes.enemy;
        } else {
          maybeQueueBluefireDeath(enemy, undefined, bluefireDeaths);
          const deathFx = recordEnemyDeath(
            enemy,
            knockDir,
            dyingEnemies,
            activeEffects,
            nextIdRef,
            activeCombatShards,
          );
          hitStopSeconds = Math.max(hitStopSeconds, deathFx.hitStopSeconds);
          shake = mergeShake(
            shake.seconds,
            shake.intensity,
            deathFx.screenShakeSeconds,
            deathFx.screenShakeIntensity,
          );
          const outcome = recordDefeatedBossOutcome(
            enemy,
            defeatedEncounterIds,
            bossDefeated,
          );
          bossDefeated = outcome.bossDefeated;
          if (outcome.toast) toast = outcome.toast;
          if (!outcome.alreadyAwardedEncounter) {
            totalXpFromDots += dmgRes.xpAwarded;
            dotAlphaPts += dmgRes.alphaBonusPoints;
          }
          dotKills += 1;
          workingEnemies.splice(i, 1);
        }
      }
    }
    shake = mergeShake(shake.seconds, shake.intensity, 0.14, 4.5);
    if (sawVerdantBloom) {
      events.push("evo-seed-bloom");
    }
    if (sawFireBlast) {
      events.push("evo-meteor");
    }
  }

  // 4d. Step persistent ground hazards (flame pools, spiderwebs, toxic slime trails)
  const nextGroundHazards: GroundHazard[] = [];
  if (rangedStep.trails && rangedStep.trails.length > 0) {
    const maxTrails = Math.max(0, 48 - gameplay.groundHazards.length);
    for (const trail of rangedStep.trails.slice(0, maxTrails)) {
      const isFrost = trail.hazardKind === "frost";
      const isPoison = trail.hazardKind === "poison";
      const trailColor = isFrost ? "#38bdf8" : isPoison ? "#84cc16" : "#f97316";
      const trailDmg = Math.max(
        3,
        Math.round(currentStats.attackDamage * 0.28),
      );
      nextGroundHazards.push({
        color: trailColor,
        damagePerTick: trailDmg,
        durationSeconds: 2.2,
        id: `proj-trail-${nextIdRef.value++}`,
        kind: isFrost ? "web" : isPoison ? "poison" : "flame",
        ownerTeam: "player",
        position: { ...trail.position },
        radius: Math.max(0.45, trail.radius),
        remainingSeconds: 2.2,
        slowRatio: isFrost ? 0.35 : undefined,
        statusEffect: isFrost
          ? { durationSeconds: 1.4, kind: "chill", magnitude: 0.35 }
          : isPoison
            ? { durationSeconds: 2.0, kind: "poison", magnitude: trailDmg }
            : { durationSeconds: 1.8, kind: "burn", magnitude: trailDmg },
        tickAccumulator: 0.35,
        tickIntervalSeconds: 0.45,
      });
    }
  }
  const damagedEnemyTrailGroups = new Set<string>();
  for (const restingHazard of gameplay.groundHazards) {
    const remaining = restingHazard.remainingSeconds - dt;
    if (remaining <= 0) continue;
    const hazard = moveGroundHazard(restingHazard, playerPos, dt, remaining);
    // Apply sticky/web slow continuously while standing in an enemy web/sticky hazard
    if (
      hazard.ownerTeam === "enemy" &&
      !playerIsDodging &&
      (hazard.kind === "web" || (hazard.slowRatio ?? 0) > 0)
    ) {
      const d = Math.hypot(
        playerPos.x - hazard.position.x,
        playerPos.y - hazard.position.y,
      );
      if (d <= hazard.radius + 0.35) {
        playerDefenseState = applyPlayerSlow(
          playerDefenseState,
          hazard.slowRatio ?? 0.5,
          0.65,
        );
      }
    }
    let acc = hazard.tickAccumulator + dt;
    if (acc >= hazard.tickIntervalSeconds) {
      acc -= hazard.tickIntervalSeconds;
      if (hazard.ownerTeam === "enemy") {
        const distToPlayer = Math.hypot(
          playerPos.x - hazard.position.x,
          playerPos.y - hazard.position.y,
        );
        const trailKey = hazard.trailGroupId;
        if (
          distToPlayer <= hazard.radius + 0.42 &&
          (!trailKey || !damagedEnemyTrailGroups.has(trailKey))
        ) {
          if (trailKey) damagedEnemyTrailGroups.add(trailKey);
          tryDamagePlayer(hazard.damagePerTick, hazard.position);
        }
        damageCompanionsInRadius(
          hazard.position,
          hazard.radius,
          hazard.damagePerTick,
        );
        nextGroundHazards.push({
          ...hazard,
          remainingSeconds: remaining,
          tickAccumulator: acc,
        });
        continue;
      }
      const outerBurnRadius =
        hazard.burnRadiusMultiplier &&
        hazard.burnRadiusMultiplier > 1 &&
        hazard.statusEffect
          ? hazard.radius * hazard.burnRadiusMultiplier
          : hazard.radius;
      for (let i = workingEnemies.length - 1; i >= 0; i -= 1) {
        const enemy = workingEnemies[i];
        if (!enemy) continue;
        const arch = ENEMY_ARCHETYPES[enemy.kind];
        const enemyR = arch.radius * (enemy.isAlpha ? 1.28 : 1);
        const dist = Math.hypot(
          enemy.position.x - hazard.position.x,
          enemy.position.y - hazard.position.y,
        );
        if (dist > outerBurnRadius + enemyR) continue;
        if (dist > hazard.radius + enemyR) {
          // Outer solar corona halo: apply burning status without extra core tick/pull damage
          if (hazard.statusEffect?.kind === "burn") {
            const burnMag = Math.max(1, hazard.statusEffect.magnitude);
            workingEnemies[i] = {
              ...enemy,
              burnDamagePerSecond: Math.max(enemy.burnDamagePerSecond, burnMag),
              burnRemainingSeconds: Math.max(
                enemy.burnRemainingSeconds,
                hazard.statusEffect.durationSeconds,
              ),
            };
          }
          continue;
        }
        const pull = Math.min(hazard.pullPerTick ?? 0, dist * 0.85);
        const dmgRes = damageEnemy(
          enemy,
          hazard.damagePerTick,
          null,
          currentStats,
          pull > 0
            ? {
                x: (hazard.position.x - enemy.position.x) / dist,
                y: (hazard.position.y - enemy.position.y) / dist,
              }
            : { x: 0, y: 0 },
          pull,
          resolveCollision,
          floatingTexts,
          nextIdRef,
          events,
          hazard.statusEffect
            ? { extraStatuses: [hazard.statusEffect] }
            : hazard.kind === "web"
              ? {
                  extraStatuses: [
                    { durationSeconds: 1.4, kind: "chill", magnitude: 0.5 },
                  ],
                }
              : undefined,
        );
        if (dmgRes.enemy) {
          workingEnemies[i] = hazard.myceliumInfect
            ? applyMyceliumInfection(dmgRes.enemy, hazard.myceliumInfect)
            : dmgRes.enemy;
        } else {
          maybeQueueBluefireDeath(enemy, undefined, bluefireDeaths);
          const deathFx = recordEnemyDeath(
            enemy,
            { x: 0, y: 1 },
            dyingEnemies,
            activeEffects,
            nextIdRef,
          );
          hitStopSeconds = Math.max(hitStopSeconds, deathFx.hitStopSeconds);
          shake = mergeShake(
            shake.seconds,
            shake.intensity,
            deathFx.screenShakeSeconds,
            deathFx.screenShakeIntensity,
          );
          const outcome = recordDefeatedBossOutcome(
            enemy,
            defeatedEncounterIds,
            bossDefeated,
          );
          bossDefeated = outcome.bossDefeated;
          if (outcome.toast) toast = outcome.toast;
          if (!outcome.alreadyAwardedEncounter) {
            totalXpFromDots += dmgRes.xpAwarded;
            dotAlphaPts += dmgRes.alphaBonusPoints;
          }
          dotKills += 1;
          const killInfect = enemy.myceliumInfection ?? hazard.myceliumInfect;
          if (killInfect) {
            const gen =
              "generationsRemaining" in killInfect
                ? killInfect.generationsRemaining
                : killInfect.generations;
            if (gen > 0) {
              myceliumCorpseCascades.push({
                generations: gen,
                position: { ...enemy.position },
                powerMultiplier: (killInfect.cascadePower ?? 1) * 0.5,
                spreadRadius: killInfect.spreadRadius,
              });
            }
          }
          workingEnemies.splice(i, 1);
        }
      }
    }
    nextGroundHazards.push({
      ...hazard,
      remainingSeconds: remaining,
      tickAccumulator: acc,
    });
  }

  // 4e. Step player-centered Auras (slows, periodic enemy ticks, ally buffs, player heals)
  const auraStep = stepAuras(
    gameplay.activeAuras,
    playerPos,
    workingEnemies.map((e) => {
      const arch = ENEMY_ARCHETYPES[e.kind];
      return {
        id: e.id,
        position: e.position,
        radius: arch.radius * (e.isAlpha ? 1.28 : 1),
      };
    }),
    dt,
  );
  const nextActiveAuras = auraStep.nextAuras;
  playerHealAmount += auraStep.playerHealAmount;
  if (auraStep.playerBarrierGain > 0) {
    playerBarrier = {
      amount: Math.min(
        Math.max(80, currentStats.maxHealth * 0.5),
        playerBarrier.amount + auraStep.playerBarrierGain,
      ),
      remainingSeconds: Math.max(playerBarrier.remainingSeconds, 3.0),
      thornsDamage: playerBarrier.thornsDamage,
    };
  }
  if (auraStep.destroyProjectilesRadius > 0 && nextProjectiles.length > 0) {
    for (let i = nextProjectiles.length - 1; i >= 0; i -= 1) {
      const proj = nextProjectiles[i];
      if (!proj) continue;
      if (
        Math.hypot(
          proj.position.x - playerPos.x,
          proj.position.y - playerPos.y,
        ) <=
        auraStep.destroyProjectilesRadius + proj.radius
      ) {
        activeEffects.push({
          affinity: null,
          angle: 0,
          color: "#0ea5e9",
          durationSeconds: 0.22,
          id: `aura-deflect-${nextIdRef.value}`,
          kind: "hit-spark",
          origin: { ...proj.position },
          radius: 0.55,
          remainingSeconds: 0.22,
        });
        nextIdRef.value += 1;
        nextProjectiles.splice(i, 1);
      }
    }
  }
  if (auraStep.allyBuffsToApply.length > 0 && nextCompanions.length > 0) {
    for (let i = 0; i < nextCompanions.length; i += 1) {
      let comp = nextCompanions[i];
      if (!comp) continue;
      for (const buff of auraStep.allyBuffsToApply) {
        comp = applyBuffToCompanion(comp, buff);
      }
      nextCompanions[i] = comp;
    }
  }
  if (auraStep.enemyHits.length > 0) {
    for (const hit of auraStep.enemyHits) {
      const idx = workingEnemies.findIndex((e) => e.id === hit.enemyId);
      if (idx === -1) continue;
      const target = workingEnemies[idx];
      if (!target) continue;
      const auraDmg = Math.max(
        hit.damageScale > 0 ? 1 : 0,
        Math.round(currentStats.attackDamage * hit.damageScale),
      );
      if (auraDmg > 0 || Math.abs(hit.knockbackDist) > 0) {
        const outDir = normalizeDir({
          x: target.position.x - playerPos.x,
          y: target.position.y - playerPos.y,
        });
        const pushDir =
          hit.knockbackDist < 0 ? { x: -outDir.x, y: -outDir.y } : outDir;
        const pushMag = Math.abs(hit.knockbackDist) || 0.12;
        const res = damageEnemy(
          target,
          auraDmg,
          null,
          currentStats,
          pushDir,
          pushMag,
          resolveCollision,
          floatingTexts,
          nextIdRef,
          events,
          { extraStatuses: hit.statuses },
        );
        if (hit.lifeDrainRatio > 0 && auraDmg > 0) {
          playerHealAmount += Math.max(
            1,
            Math.round(auraDmg * hit.lifeDrainRatio),
          );
        }
        if (res.enemy) {
          workingEnemies[idx] = res.enemy;
        } else {
          workingEnemies.splice(idx, 1);
          const deathFx = recordEnemyDeath(
            target,
            { x: 1, y: 0 },
            dyingEnemies,
            activeEffects,
            nextIdRef,
          );
          hitStopSeconds = Math.max(hitStopSeconds, deathFx.hitStopSeconds);
          shake = mergeShake(
            shake.seconds,
            shake.intensity,
            deathFx.screenShakeSeconds,
            deathFx.screenShakeIntensity,
          );
          const outcome = recordDefeatedBossOutcome(
            target,
            defeatedEncounterIds,
            bossDefeated,
          );
          bossDefeated = outcome.bossDefeated;
          if (outcome.toast) toast = outcome.toast;
          if (!outcome.alreadyAwardedEncounter) {
            totalXpFromDots += res.xpAwarded;
            dotAlphaPts += res.alphaBonusPoints;
          }
          dotKills += 1;
        }
      }
    }
  }

  const livingWorkingIds = new Set(workingEnemies.map((e) => e.id));
  let bossPlayerPullX = 0;
  let bossPlayerPullY = 0;
  const pendingBossPylons: Array<{
    boss: BossConstructBlueprint;
    bossId: string;
    count: number;
    origin: GridPoint;
    ring: 1 | 2 | 3;
  }> = [];
  const pendingSupportPulses: Array<{
    pulse: EnemyAllySupportPulse;
    sourceId: string;
  }> = [];
  const pendingSummons: Array<{
    blueprint: EnemyConstructBlueprint;
    count: number;
    origin: GridPoint;
    ring: 1 | 2 | 3;
  }> = [];

  const livingPartyPositions: GridPoint[] = [];
  if (gameplay.runStatus !== "downed") {
    livingPartyPositions.push(playerPos);
  }
  if (coopOptions?.allies) {
    for (const ally of coopOptions.allies) {
      if (ally.status === "alive") {
        livingPartyPositions.push(ally.position);
      }
    }
  }
  if (livingPartyPositions.length === 0) {
    livingPartyPositions.push(playerPos);
  }
  const alertedPackEnemyIds = computePackAlertedEnemyIds(
    workingEnemies,
    livingPartyPositions,
    world?.walls,
  );

  for (const enemy of workingEnemies) {
    if (coopOptions?.role === "client") {
      const arch = ENEMY_ARCHETYPES[enemy.kind];
      if (enemy.health <= 0) {
        const xpAwarded = enemyKillXp(enemy);
        const outcome = recordDefeatedBossOutcome(
          enemy,
          defeatedEncounterIds,
          bossDefeated,
        );
        bossDefeated = outcome.bossDefeated;
        if (outcome.toast) toast = outcome.toast;
        if (!outcome.alreadyAwardedEncounter) {
          totalXpFromDots += xpAwarded;
          if (enemy.isAlpha) dotAlphaPts += 1;
        }
        dotKills += 1;
        events.push("enemy-killed");
        recordEnemyDeath(
          enemy,
          normalizeDir({
            x: enemy.position.x - playerPos.x,
            y: enemy.position.y - playerPos.y,
          }),
          dyingEnemies,
          activeEffects,
          nextIdRef,
        );
        continue;
      }

      let nextTelegraph = enemy.telegraphRemainingSeconds;
      if (
        nextTelegraph > 0 &&
        nextTelegraph - dt <= 0 &&
        arch.projectileSpeed === 0 &&
        !enemy.construct &&
        !enemy.bossConstruct
      ) {
        const slamCenter = enemy.isBoss
          ? enemy.position
          : (enemy.telegraphTarget ?? enemy.position);
        const slamDist = Math.hypot(
          playerPos.x - slamCenter.x,
          playerPos.y - slamCenter.y,
        );
        const attackDmg = enemy.isAlpha
          ? Math.round(arch.attackDamage * 1.2)
          : arch.attackDamage;
        if (slamDist <= arch.slamRadius) {
          tryDamagePlayer(attackDmg, enemy.position);
        }
      }
      nextTelegraph = Math.max(0, nextTelegraph - dt);
      const prevReveal = enemy.bossRevealSeconds ?? 0;
      const nextReveal = Math.max(0, prevReveal - dt);
      const nextFlash = Math.max(0, enemy.hitFlashSeconds - dt);

      let clientBehavior = enemy.behaviorState;
      if (clientBehavior && clientBehavior.phaseRemainingSeconds > 0) {
        clientBehavior = {
          ...clientBehavior,
          phaseRemainingSeconds: Math.max(
            0,
            clientBehavior.phaseRemainingSeconds - dt,
          ),
        };
      }

      let clientBossRuntime = enemy.bossRuntime;
      if (clientBossRuntime?.activeMechanic) {
        const mech = clientBossRuntime.activeMechanic;
        if ("remainingSeconds" in mech && mech.remainingSeconds > 0) {
          clientBossRuntime = {
            ...clientBossRuntime,
            activeMechanic: {
              ...mech,
              remainingSeconds: Math.max(0, mech.remainingSeconds - dt),
            },
          };
        } else if (
          "passRemainingSeconds" in mech &&
          mech.passRemainingSeconds > 0
        ) {
          clientBossRuntime = {
            ...clientBossRuntime,
            activeMechanic: {
              ...mech,
              passRemainingSeconds: Math.max(0, mech.passRemainingSeconds - dt),
            },
          };
        }
      }

      const nearLocalView =
        Math.abs(enemy.position.x - playerPos.x) <= 26 &&
        Math.abs(enemy.position.y - playerPos.y) <= 22;
      if (
        !nearLocalView &&
        nextTelegraph === enemy.telegraphRemainingSeconds &&
        nextReveal === prevReveal &&
        nextFlash === enemy.hitFlashSeconds &&
        clientBehavior === enemy.behaviorState &&
        clientBossRuntime === enemy.bossRuntime
      ) {
        nextEnemies.push(enemy);
        continue;
      }

      // Co-op playback owns client enemy movement; moving here too would jitter.
      nextEnemies.push({
        ...enemy,
        behaviorState: clientBehavior,
        bossRevealSeconds: nextReveal,
        bossRuntime: clientBossRuntime,
        hitFlashSeconds: nextFlash,
        patrolPhase: enemy.patrolPhase + dt * (enemy.isBoss ? 0.55 : 0.9),
        telegraphRemainingSeconds: nextTelegraph,
      });
      continue;
    }

    // Fast-path: untouched non-boss enemies far from every living party member
    // stay dormant without running construct AI or world/door collision sweeps.
    if (
      !enemy.isBoss &&
      enemy.health >= enemy.maxHealth &&
      enemy.telegraphRemainingSeconds <= 0 &&
      enemy.hitFlashSeconds <= 0 &&
      enemy.burnRemainingSeconds <= 0 &&
      enemy.bleedRemainingSeconds <= 0 &&
      enemy.poisonRemainingSeconds <= 0 &&
      enemy.chillRemainingSeconds <= 0 &&
      enemy.stunRemainingSeconds <= 0 &&
      enemy.confusionRemainingSeconds <= 0 &&
      enemy.confusionBuildup <= 0 &&
      enemy.marks.length === 0 &&
      !enemy.myceliumInfection &&
      !enemy.bluefireCurse &&
      !enemy.behaviorState?.isAggroed &&
      !alertedPackEnemyIds.has(enemy.id) &&
      !livingPartyPositions.some(
        (pt) =>
          Math.abs(pt.x - enemy.position.x) <= 42 &&
          Math.abs(pt.y - enemy.position.y) <= 36,
      )
    ) {
      nextEnemies.push(enemy);
      continue;
    }

    // Zone-sealed bosses remain hidden & inert until ANY living party member enters their arena circle
    if (isBossDormant(enemy)) {
      const zoneRadius = enemy.bossZoneRadius ?? 5.5;
      const anyInsideZone = livingPartyPositions.some(
        (candidatePos) =>
          Math.hypot(
            candidatePos.x - enemy.homePoint.x,
            candidatePos.y - enemy.homePoint.y,
          ) <= zoneRadius,
      );
      if (anyInsideZone) {
        events.push("boss-awakened");
        nextEnemies.push({
          ...enemy,
          attackCooldownSeconds: Math.max(enemy.attackCooldownSeconds, 1.05),
          bossActivated: true,
          bossRevealSeconds: BOSS_REVEAL_DURATION_SECONDS,
        });
      } else {
        nextEnemies.push(enemy);
      }
      continue;
    }

    const arch = ENEMY_ARCHETYPES[enemy.kind];
    let health = enemy.health;
    let nextBehaviorState = enemy.behaviorState;
    const burnRemaining = Math.max(0, enemy.burnRemainingSeconds - dt);
    const burnDps =
      burnRemaining > 0
        ? Math.max(enemy.burnDamagePerSecond, currentStats.burnDamagePerSecond)
        : 0;
    const burnStacks = burnRemaining > 0 ? enemy.burnStacks : 0;
    let burnAcc = enemy.burnTickAccumulator;
    const bleedRemaining = Math.max(0, enemy.bleedRemainingSeconds - dt);
    const bleedDps = bleedRemaining > 0 ? enemy.bleedDamagePerSecond : 0;
    let bleedAcc = enemy.bleedTickAccumulator;
    const poisonRemaining = Math.max(0, enemy.poisonRemainingSeconds - dt);
    const poisonStacks = poisonRemaining > 0 ? enemy.poisonStacks : 0;
    const poisonDps = poisonRemaining > 0 ? enemy.poisonDamagePerSecond : 0;
    let poisonAcc = enemy.poisonTickAccumulator;
    const confusionRemaining = Math.max(
      0,
      enemy.confusionRemainingSeconds - dt,
    );
    const confusionBuildup =
      confusionRemaining > 0
        ? 0
        : Math.max(0, enemy.confusionBuildup - 12 * dt);
    const chillRemaining = Math.max(0, enemy.chillRemainingSeconds - dt);
    const stunRemaining = Math.max(0, enemy.stunRemainingSeconds - dt);
    const nextMarks = stepEnemyMarks(enemy.marks, dt);
    const nextPatrolPhase =
      enemy.patrolPhase + dt * (enemy.isBoss ? 0.55 : 0.9);
    // Sephiria-style poison bonus: +20% DoT damage while poisoned
    const warded = Boolean(
      enemy.bossRuntime &&
        (enemy.bossRuntime.pylonEnemyIds.length ||
          enemy.bossRuntime.invulnerableTransitionSeconds > 0),
    );
    const dotAmp = poisonStacks > 0 ? 1.2 : 1;

    // Track cumulative DoT damage & reset idle timer for immortal Training Dummies
    let dotDamageDealt = 0;
    const isImmortalDummyDot = Boolean(
      enemy.construct?.interactionTraits.includes("target-dummy"),
    );

    // Burn DoT tick every 0.5s
    if (!warded && enemy.burnRemainingSeconds > 0 && burnDps > 0) {
      burnAcc += dt;
      if (burnAcc >= 0.5) {
        burnAcc -= 0.5;
        const tickDmg = Math.max(2, Math.round(burnDps * 0.5 * dotAmp));
        health = Math.max(isImmortalDummyDot ? 1 : 0, health - tickDmg);
        dotDamageDealt += tickDmg;
        pushFloatingText(
          floatingTexts,
          nextIdRef,
          enemy.position,
          `-${tickDmg}`,
          "#f97316",
        );
      }
    } else {
      burnAcc = 0;
    }

    // Bleed DoT tick every 0.5s
    if (
      !warded &&
      enemy.bleedRemainingSeconds > 0 &&
      bleedDps > 0 &&
      health > 0
    ) {
      bleedAcc += dt;
      if (bleedAcc >= 0.5) {
        bleedAcc -= 0.5;
        const tickDmg = Math.max(2, Math.round(bleedDps * 0.5 * dotAmp));
        health = Math.max(isImmortalDummyDot ? 1 : 0, health - tickDmg);
        dotDamageDealt += tickDmg;
        pushFloatingText(
          floatingTexts,
          nextIdRef,
          { x: enemy.position.x + 0.15, y: enemy.position.y },
          `-${tickDmg}`,
          "#dc2626",
        );
      }
    } else {
      bleedAcc = 0;
    }

    // Stacking Poison DoT tick every 0.5s (scales with stack count 1..5)
    if (
      !warded &&
      enemy.poisonRemainingSeconds > 0 &&
      poisonStacks > 0 &&
      poisonDps > 0 &&
      health > 0
    ) {
      poisonAcc += dt;
      if (poisonAcc >= 0.5) {
        poisonAcc -= 0.5;
        const tickDmg = Math.max(2, Math.round(poisonDps * poisonStacks * 0.5));
        health = Math.max(isImmortalDummyDot ? 1 : 0, health - tickDmg);
        dotDamageDealt += tickDmg;
        pushFloatingText(
          floatingTexts,
          nextIdRef,
          { x: enemy.position.x - 0.15, y: enemy.position.y + 0.1 },
          `-${tickDmg}`,
          "#22c55e",
        );
      }
    } else {
      poisonAcc = 0;
    }

    // Contagious Mycelium Infection: continual damage every 0.5s and periodic neighbor spread
    let nextMyceliumInfection = enemy.myceliumInfection;
    let nextBluefireCurse = enemy.bluefireCurse;
    if (nextBluefireCurse && health > 0) {
      let bfTickAcc = nextBluefireCurse.tickAccumulator;
      if (!warded && nextBluefireCurse.damagePerSecond > 0) {
        bfTickAcc += dt;
        if (bfTickAcc >= 0.5) {
          bfTickAcc -= 0.5;
          const bfTickDmg = Math.max(
            2,
            Math.round(nextBluefireCurse.damagePerSecond * 0.5 * dotAmp),
          );
          health = Math.max(isImmortalDummyDot ? 1 : 0, health - bfTickDmg);
          dotDamageDealt += bfTickDmg;
          pushFloatingText(
            floatingTexts,
            nextIdRef,
            enemy.position,
            `-${bfTickDmg}`,
            "#38bdf8",
          );
        }
      }
      const nextBfRemaining = Math.max(
        0,
        nextBluefireCurse.remainingSeconds - dt,
      );
      nextBluefireCurse =
        nextBfRemaining > 0
          ? {
              ...nextBluefireCurse,
              remainingSeconds: nextBfRemaining,
              tickAccumulator: bfTickAcc,
            }
          : undefined;
    } else if (health > 0) {
      nextBluefireCurse = undefined;
    }
    if (nextMyceliumInfection && nextMyceliumInfection.remainingSeconds > 0) {
      const nextRemaining = Math.max(
        0,
        nextMyceliumInfection.remainingSeconds - dt,
      );
      let nextTickAcc = nextMyceliumInfection.tickAccumulator;
      let nextSpreadCd = nextMyceliumInfection.spreadCooldownSeconds - dt;
      if (!warded && health > 0) {
        nextTickAcc += dt;
        if (nextTickAcc >= MYCELIUM_TICK_INTERVAL_SECONDS) {
          nextTickAcc -= MYCELIUM_TICK_INTERVAL_SECONDS;
          const tickDmg = Math.max(
            2,
            Math.round(
              nextMyceliumInfection.damagePerSecond *
                MYCELIUM_TICK_INTERVAL_SECONDS *
                dotAmp,
            ),
          );
          health = Math.max(isImmortalDummyDot ? 1 : 0, health - tickDmg);
          dotDamageDealt += tickDmg;
          pushFloatingText(
            floatingTexts,
            nextIdRef,
            { x: enemy.position.x + 0.18, y: enemy.position.y + 0.16 },
            `-${tickDmg}`,
            "#c084fc",
          );
        }
      }
      if (
        nextMyceliumInfection.generationsRemaining > 0 &&
        nextSpreadCd <= 0 &&
        nextRemaining > 0
      ) {
        nextSpreadCd = MYCELIUM_SPREAD_INTERVAL_SECONDS;
        myceliumSpreadQueue.push({
          cascadePower: nextMyceliumInfection.cascadePower ?? 1,
          damagePerSecond: nextMyceliumInfection.damagePerSecond,
          fromPos: { ...enemy.position },
          generations: nextMyceliumInfection.generationsRemaining - 1,
          maxTargets: 1,
          seconds: 5.5,
          sourceId: enemy.id,
          spreadRadius: nextMyceliumInfection.spreadRadius,
        });
      }
      nextMyceliumInfection =
        nextRemaining > 0
          ? {
              ...nextMyceliumInfection,
              remainingSeconds: nextRemaining,
              spreadCooldownSeconds: nextSpreadCd,
              tickAccumulator: nextTickAcc,
            }
          : undefined;
      // On death, splash the infection outward onto up to 2 nearby uninfected neighbors
      // and explode a cascading Royal Mycelium right on top of the corpse.
      if (
        health <= 0 &&
        enemy.myceliumInfection &&
        enemy.myceliumInfection.generationsRemaining > 0
      ) {
        myceliumSpreadQueue.push({
          cascadePower: enemy.myceliumInfection.cascadePower ?? 1,
          damagePerSecond: enemy.myceliumInfection.damagePerSecond,
          fromPos: { ...enemy.position },
          generations: enemy.myceliumInfection.generationsRemaining - 1,
          maxTargets: 2,
          seconds: 5.5,
          sourceId: enemy.id,
          spreadRadius: enemy.myceliumInfection.spreadRadius,
        });
        myceliumCorpseCascades.push({
          generations: enemy.myceliumInfection.generationsRemaining,
          position: { ...enemy.position },
          powerMultiplier: (enemy.myceliumInfection.cascadePower ?? 1) * 0.5,
          spreadRadius: enemy.myceliumInfection.spreadRadius,
        });
      }
    } else {
      nextMyceliumInfection = undefined;
    }

    if (isImmortalDummyDot && dotDamageDealt > 0 && nextBehaviorState) {
      const prevTotal = nextBehaviorState.dummyTotalDamage ?? 0;
      nextBehaviorState = {
        ...nextBehaviorState,
        dummyCombatSeconds:
          (nextBehaviorState.dummyCombatSeconds ?? 0) +
          (prevTotal > 0
            ? Math.min(1.5, nextBehaviorState.timeSinceDamagedSeconds)
            : 0),
        dummyPendingReport: null,
        dummyTotalDamage: prevTotal + dotDamageDealt,
        timeSinceDamagedSeconds: 0,
      };
    }

    if (
      health <= 0 &&
      (enemy.construct?.interactionTraits.includes("target-dummy") ||
        (enemy.bossConstruct?.phases
          .slice(1)
          .some((p) => p.transition === "rebirth-bar") &&
          !enemy.bossRuntime?.rebirthTriggered))
    ) {
      health = 1;
    }

    if (health <= 0) {
      maybeQueueBluefireDeath(enemy, undefined, bluefireDeaths);
      const xpAwarded = enemyKillXp(enemy);
      const outcome = recordDefeatedBossOutcome(
        enemy,
        defeatedEncounterIds,
        bossDefeated,
      );
      bossDefeated = outcome.bossDefeated;
      if (outcome.toast) toast = outcome.toast;
      if (!outcome.alreadyAwardedEncounter) {
        totalXpFromDots += xpAwarded;
        if (enemy.isAlpha) dotAlphaPts += 1;
      }
      dotKills += 1;
      events.push("enemy-killed");
      const awayDir = normalizeDir({
        x: enemy.position.x - playerPos.x,
        y: enemy.position.y - playerPos.y,
      });
      const deathFx = recordEnemyDeath(
        enemy,
        awayDir,
        dyingEnemies,
        activeEffects,
        nextIdRef,
      );
      hitStopSeconds = Math.max(hitStopSeconds, deathFx.hitStopSeconds);
      shake = mergeShake(
        shake.seconds,
        shake.intensity,
        deathFx.screenShakeSeconds,
        deathFx.screenShakeIntensity,
      );
      if (xpAwarded > 0 || enemy.isAlpha) {
        pushFloatingText(
          floatingTexts,
          nextIdRef,
          { x: enemy.position.x, y: enemy.position.y + 0.3 },
          enemy.isAlpha ? `+${xpAwarded} XP · +1 PT!` : `+${xpAwarded} XP`,
          "#f59e0b",
        );
      }
      if (enemy.isBoss) {
        events.push("boss-defeated");
      }
      continue;
    }

    const hitFlashSeconds = Math.max(0, enemy.hitFlashSeconds - dt);
    const bossRevealSeconds = Math.max(0, (enemy.bossRevealSeconds ?? 0) - dt);
    let attackCooldown = Math.max(0, enemy.attackCooldownSeconds - dt);
    let attackAnimRemaining = Math.max(
      0,
      (enemy.attackAnimRemainingSeconds ?? 0) - dt,
    );
    let attackAnimSlot =
      attackAnimRemaining > 0 || enemy.telegraphRemainingSeconds > 0
        ? enemy.attackAnimSlot
        : undefined;
    let attackPatternIndex = enemy.attackPatternIndex ?? 0;
    let telegraphKind = enemy.telegraphKind;
    let telegraphDuration = enemy.telegraphDurationSeconds;
    let telegraphRadius = enemy.telegraphRadius;
    let telegraphRemaining = enemy.telegraphRemainingSeconds;
    let telegraphTarget = enemy.telegraphTarget;
    const prevPos = enemy.position;
    let pos = enemy.position;
    let facing = enemy.facing;
    let nextBossRuntime = enemy.bossRuntime;
    let nextConstruct = enemy.construct;

    const effects = gameplay.powerLab?.enemyRuntime[enemy.id]?.extendedStatuses;
    const control = effects?.length
      ? evaluateEnemyControlDecision({
          actorId: enemy.id,
          actorPosition: pos,
          actorTeam: "enemy",
          allUnits: [
            {
              health: actor?.health ?? 100,
              id: "player",
              position: playerPos,
              team: "player",
            },
            ...workingEnemies.map((e) => ({
              health: e.health,
              id: e.id,
              position: e.position,
              team: "enemy" as const,
            })),
          ],
          defaultTargetId: "player",
          gravityCenter: playerPos,
          rng,
          statuses: effects,
          taunterId: "player",
        })
      : undefined;
    if (control?.canMove && effects?.some((e) => e.id === "gravity"))
      pos = resolveCollision({
        x: pos.x + control.gravityDisplacement.x * dt,
        y: pos.y + control.gravityDisplacement.y * dt,
      });
    const enemyOutsideSafeZone =
      !enemy.isBoss && !isPointInWildsSafeZone(enemy.homePoint);
    // A room boundary ends pursuit: no charging through the armory or sniping into a rest stop.
    const homeRoom = enemyOutsideSafeZone
      ? getRoomAtPoint(enemy.homePoint)
      : undefined;
    const validTargets = enemyOutsideSafeZone
      ? livingPartyPositions.filter(
          (candidatePos) =>
            !isPointInWildsSafeZone(candidatePos) &&
            (homeRoom?.kind !== "combat" ||
              (candidatePos.x >= homeRoom.minX &&
                candidatePos.x <= homeRoom.maxX)) &&
            hasLineOfSight(pos, candidatePos, world?.walls),
        )
      : livingPartyPositions.filter((candidatePos) =>
          hasLineOfSight(pos, candidatePos, world?.walls),
        );
    let aiTargetPos =
      gameplay.runStatus === "downed"
        ? (livingPartyPositions[0] ?? enemy.homePoint)
        : playerPos;
    if (validTargets.length > 0) {
      let bestTarget = validTargets[0] ?? playerPos;
      let bestTargetDist = Number.POSITIVE_INFINITY;
      for (const candidatePos of validTargets) {
        const d = Math.hypot(candidatePos.x - pos.x, candidatePos.y - pos.y);
        if (d < bestTargetDist) {
          bestTargetDist = d;
          bestTarget = candidatePos;
        }
      }
      aiTargetPos = bestTarget;
    }

    const toPlayerX = aiTargetPos.x - pos.x;
    const toPlayerY = aiTargetPos.y - pos.y;
    const distToPlayer = Math.hypot(toPlayerX, toPlayerY);
    const distFromHome = Math.hypot(
      pos.x - enemy.homePoint.x,
      pos.y - enemy.homePoint.y,
    );
    const auraSlow = auraStep.enemySlowMap[enemy.id] ?? 0;
    const baseChillMult = chillRemaining > 0 ? 0.55 : 1;
    const speedMult = Math.max(0.25, baseChillMult * (1 - auraSlow));

    if (
      bossRevealSeconds > 0 &&
      enemy.telegraphRemainingSeconds <= 0 &&
      enemy.health >= enemy.maxHealth
    ) {
      // Brief dramatic awakening pause while the boss rises inside its arena
      nextEnemies.push({
        ...enemy,
        attackCooldownSeconds: attackCooldown,
        bossActivated: true,
        bossRevealSeconds,
        health,
        hitFlashSeconds,
        patrolPhase: nextPatrolPhase,
      });
      continue;
    }

    if (enemy.bossConstruct && nextBossRuntime && nextBehaviorState) {
      const bStep = stepBossEncounter({
        attackCooldownSeconds: enemy.attackCooldownSeconds,
        behaviorState: nextBehaviorState,
        boss: enemy.bossConstruct,
        bossPos: pos,
        bossRuntime: nextBossRuntime,
        dt,
        facing,
        health,
        homePoint: enemy.homePoint,
        livingEnemyIds: livingWorkingIds,
        maxHealth: enemy.maxHealth,
        nextIdRef,
        patrolPhase: nextPatrolPhase,
        playerPos: aiTargetPos,
        resolveCollision,
        speedMult,
        stunRemainingSeconds: stunRemaining,
        telegraphRemainingSeconds: telegraphRemaining,
        telegraphTarget,
      });
      pos = bStep.position;
      health = bStep.health;
      facing = bStep.facing;
      attackCooldown = bStep.attackCooldownSeconds;
      telegraphRemaining = bStep.telegraphRemainingSeconds;
      telegraphTarget = bStep.telegraphTarget;
      nextBehaviorState = bStep.behaviorState;
      nextBossRuntime = bStep.bossRuntime;
      nextConstruct = bStep.enemyConstruct;
      tagBossVfxOutputs(extractBossVisualKey(enemy.visualSet), bStep);
      if (bStep.events.length > 0) {
        events.push(...bStep.events);
        for (const ev of bStep.events) {
          enemyActions.push({ action: ev, origin: pos });
          if (ev === "boss-roar") {
            shake = mergeShake(shake.seconds, shake.intensity, 0.48, 7.5);
          } else if (ev === "boss-slam") {
            shake = mergeShake(shake.seconds, shake.intensity, 0.28, 7.0);
          } else if (ev === "boss-donut-ring") {
            shake = mergeShake(shake.seconds, shake.intensity, 0.28, 6.0);
          } else if (ev === "boss-fissure") {
            shake = mergeShake(shake.seconds, shake.intensity, 0.22, 4.8);
          } else if (ev === "boss-dash") {
            shake = mergeShake(shake.seconds, shake.intensity, 0.16, 3.6);
          }
        }
      }
      nextProjectiles.push(...bStep.projectiles);
      nextGroundHazards.push(...bStep.groundHazards);
      activeEffects.push(...bStep.effects);
      if (bStep.spawnPylonCount > 0) {
        pendingBossPylons.push({
          boss: enemy.bossConstruct,
          bossId: enemy.id,
          count: bStep.spawnPylonCount,
          origin: { ...pos },
          ring: enemy.ring,
        });
      }
      if (bStep.summonedAdds > 0) {
        pendingSummons.push({
          blueprint: bStep.enemyConstruct,
          count: bStep.summonedAdds,
          origin: { ...pos },
          ring: enemy.ring,
        });
      }
      if (
        !playerIsDodging &&
        (bStep.playerPullDisplacement.x !== 0 ||
          bStep.playerPullDisplacement.y !== 0)
      ) {
        bossPlayerPullX += bStep.playerPullDisplacement.x;
        bossPlayerPullY += bStep.playerPullDisplacement.y;
      }
      for (const burst of bStep.aoeBursts) {
        coopOptions?.capturedEnemyAoes?.push({
          center: { ...burst.center },
          damage: burst.damage,
          radius: burst.radius,
          shape: "circle",
        });
        const d = Math.hypot(
          playerPos.x - burst.center.x,
          playerPos.y - burst.center.y,
        );
        if (d <= burst.radius + 0.38) {
          tryDamagePlayer(burst.damage, burst.center);
        }
      }
      for (const beam of bStep.beamStrikes) {
        coopOptions?.capturedEnemyAoes?.push({
          beamEnd: { ...beam.endPoint },
          center: { ...beam.origin },
          damage: beam.damage,
          radius: beam.width * 0.55,
          shape: "beam",
        });
        const d = pointToSegmentDistance(playerPos, beam.origin, beam.endPoint);
        if (d <= beam.width * 0.55 + 0.38) {
          tryDamagePlayer(beam.damage, beam.origin);
        }
      }
    } else if (
      control &&
      stunRemaining <= 0 &&
      (control.targetMode === "flee" || control.effectiveTeam === "player")
    ) {
      telegraphRemaining = 0;
      telegraphTarget = null;
      if (control.canMove)
        pos = resolveCollision({
          x: pos.x + control.moveDirection.x * arch.moveSpeed * dt,
          y: pos.y + control.moveDirection.y * arch.moveSpeed * dt,
        });
    } else if (
      stunRemaining > 0 ||
      control?.actionBlocked ||
      (control &&
        !control.canCastSpecial &&
        (enemy.isBoss || arch.projectileSpeed > 0))
    ) {
      telegraphRemaining = 0;
      telegraphTarget = null;
    } else if (enemyOutsideSafeZone && validTargets.length === 0) {
      // Wild biome enemies respect the central Safe Zone and gently patrol home
      telegraphRemaining = 0;
      telegraphTarget = null;
      const toHomeX = enemy.homePoint.x - pos.x;
      const toHomeY = enemy.homePoint.y - pos.y;
      if (Math.hypot(toHomeX, toHomeY) > 0.8) {
        const dir = normalizeDir({ x: toHomeX, y: toHomeY });
        if (Math.abs(dir.x) > 0.15) facing = dir.x > 0 ? 1 : -1;
        pos = resolveCollision({
          x: pos.x + dir.x * arch.moveSpeed * 0.55 * speedMult * dt,
          y: pos.y + dir.y * arch.moveSpeed * 0.55 * speedMult * dt,
        });
      }
    } else if (confusionRemaining > 0 && !enemy.isBoss) {
      // Confused non-boss enemies wander erratically and cannot attack the player
      telegraphRemaining = 0;
      telegraphTarget = null;
      const wanderAngle =
        nextPatrolPhase * 3.8 + Math.sin(nextPatrolPhase * 7.1) * 1.4;
      const wx = Math.cos(wanderAngle);
      const wy = Math.sin(wanderAngle);
      if (Math.abs(wx) > 0.15) facing = wx > 0 ? 1 : -1;
      pos = resolveCollision({
        x: pos.x + wx * arch.moveSpeed * 0.65 * speedMult * dt,
        y: pos.y + wy * arch.moveSpeed * 0.65 * speedMult * dt,
      });
    } else if (
      enemy.construct &&
      nextBehaviorState &&
      enemy.visualSet?.id !== "the-wanderers-enemy-hoarfrost-warden" &&
      enemy.visualSet?.id !== "the-wanderers-enemy-fire-elemental" &&
      enemy.visualSet?.id !== "the-wanderers-enemy-phoenix"
    ) {
      const cStep = stepEnemyConstructBehavior({
        attackCooldownSeconds: enemy.attackCooldownSeconds,
        blueprint: enemy.construct,
        dt,
        enemyPos: pos,
        facing,
        forceAggro: alertedPackEnemyIds.has(enemy.id),
        health,
        homePoint: enemy.homePoint,
        maxHealth: enemy.maxHealth,
        nextIdRef,
        patrolPhase: nextPatrolPhase,
        playerPos: aiTargetPos,
        resolveCollision,
        runtime: nextBehaviorState,
        speedMult,
        telegraphRemainingSeconds: telegraphRemaining,
        telegraphTarget,
      });
      pos = cStep.position;
      health = cStep.health;
      facing = cStep.facing;
      attackCooldown = cStep.attackCooldownSeconds;
      telegraphRemaining = cStep.telegraphRemainingSeconds;
      telegraphTarget = cStep.telegraphTarget;
      // A dash may overlap a target for several frames. Sound its release only once.
      if (
        cStep.runtime.patternStep !== nextBehaviorState.patternStep ||
        (nextBehaviorState.phase === "emerging" &&
          cStep.runtime.phase === "recovering") ||
        cStep.allySupportPulses.length > 0 ||
        cStep.projectiles.length > 0 ||
        cStep.summonedAdds > 0
      ) {
        let action: (typeof enemyActions)[number]["action"] = "thorn";
        const lowerName = enemy.name.toLowerCase();
        const visualId = enemy.visualSet?.id ?? "";
        if (enemy.name === "Briar Sniper") action = "briar";
        else if (
          visualId.endsWith("-rootcaller") ||
          lowerName.includes("rootcaller")
        ) {
          action = "root";
        } else if (
          visualId.endsWith("-loam-burrower") ||
          lowerName.includes("burrower")
        ) {
          action = "burrow";
        } else if (
          visualId.endsWith("-stoneback-mimic") ||
          lowerName.includes("mimic")
        ) {
          action = "mimic";
        } else if (lowerName.includes("slime")) {
          action = "slime";
        } else if (
          (cStep.projectiles.length > 0 || cStep.beamStrikes.length > 0) &&
          (lowerName.includes("ember") ||
            lowerName.includes("cinder") ||
            lowerName.includes("brimstone") ||
            lowerName.includes("magma"))
        ) {
          action = "volley";
        } else if (!cStep.projectiles.length && !cStep.beamStrikes.length) {
          action = "lunge";
        }
        enemyActions.push({ action, origin: pos });
      }
      nextBehaviorState = cStep.runtime;
      if (nextBehaviorState.dummyPendingReport) {
        const report = nextBehaviorState.dummyPendingReport;
        pushFloatingText(
          floatingTexts,
          nextIdRef,
          { x: pos.x, y: pos.y + 0.9 },
          `TOTAL ${report.totalDamage.toLocaleString()} DMG (${report.dps.toLocaleString()} DPS)`,
          "#ffe494",
          "heavy",
        );
        nextBehaviorState = {
          ...nextBehaviorState,
          dummyPendingReport: null,
        };
      }
      const isMushroomArcher =
        enemy.visualSet?.id === "the-wanderers-enemy-mushroom-archer";
      if (isMushroomArcher) {
        for (const proj of cStep.projectiles) {
          proj.color = "#4ade80";
          proj.radius = Math.max(proj.radius, 0.34);
          proj.visualParticleSlot = "bramble-web-projectile";
          proj.visualSourceKey = "mushroom-archer";
        }
      }
      nextProjectiles.push(...cStep.projectiles);
      nextGroundHazards.push(...cStep.groundHazards);
      activeEffects.push(...cStep.effects);
      for (const pulse of cStep.allySupportPulses) {
        pendingSupportPulses.push({ pulse, sourceId: enemy.id });
      }
      if (cStep.summonedAdds > 0) {
        pendingSummons.push({
          blueprint: enemy.construct,
          count: cStep.summonedAdds,
          origin: { ...pos },
          ring: enemy.ring,
        });
      }
      for (const burst of cStep.aoeBursts) {
        coopOptions?.capturedEnemyAoes?.push({
          center: { ...burst.center },
          damage: burst.damage,
          radius: burst.radius,
          shape: "circle",
        });
        const d = Math.hypot(
          playerPos.x - burst.center.x,
          playerPos.y - burst.center.y,
        );
        if (d <= burst.radius + 0.38) {
          tryDamagePlayer(burst.damage, burst.center);
        }
        damageCompanionsInRadius(burst.center, burst.radius, burst.damage);
      }
      for (const beam of cStep.beamStrikes) {
        coopOptions?.capturedEnemyAoes?.push({
          beamEnd: { ...beam.endPoint },
          center: { ...beam.origin },
          damage: beam.damage,
          radius: beam.width * 0.55,
          shape: "beam",
        });
        const d = pointToSegmentDistance(playerPos, beam.origin, beam.endPoint);
        if (d <= beam.width * 0.55 + 0.38) {
          tryDamagePlayer(beam.damage, beam.origin);
        }
        for (let ci = damageableCompanions.length - 1; ci >= 0; ci -= 1) {
          const comp = damageableCompanions[ci];
          if (!comp || comp.health <= 0 || comp.reviveRemainingSeconds > 0) {
            continue;
          }
          const cd = pointToSegmentDistance(
            comp.position,
            beam.origin,
            beam.endPoint,
          );
          if (cd <= beam.width * 0.55 + comp.radius) {
            damageCompanionAt(ci, beam.damage, beam.origin);
          }
        }
      }
      if (cStep.runtime.selfDestructed || health <= 0) {
        totalXpFromDots += enemyKillXp(enemy);
        dotKills += 1;
        events.push("enemy-killed");
        recordEnemyDeath(
          enemy,
          normalizeDir({ x: pos.x - playerPos.x, y: pos.y - playerPos.y }),
          dyingEnemies,
          activeEffects,
          nextIdRef,
        );
        continue;
      }
    } else if (telegraphRemaining > 0) {
      telegraphRemaining -= dt;
      if (telegraphRemaining <= 0) {
        // Execute telegraphed attack!
        const target = telegraphTarget ?? playerPos;
        const isAlphaSprite = enemy.isAlpha && enemy.kind === "sprite";
        const isHoarfrostWarden =
          enemy.visualSet?.id === "the-wanderers-enemy-hoarfrost-warden";
        const isFireElemental =
          enemy.visualSet?.id === "the-wanderers-enemy-fire-elemental";
        const isPhoenix = enemy.visualSet?.id === "the-wanderers-enemy-phoenix";
        const isCustomAlphaGuardian =
          isHoarfrostWarden || isFireElemental || isPhoenix;
        let alphaDmgMult = 1.0;
        if (isAlphaSprite) {
          alphaDmgMult = 1.9;
        } else if (enemy.isAlpha && !isCustomAlphaGuardian) {
          alphaDmgMult = 1.2;
        }
        const attackDmg = isCustomAlphaGuardian
          ? (enemy.construct?.stats.attackDamage ?? arch.attackDamage)
          : Math.round(arch.attackDamage * alphaDmgMult);
        if (control && control.missChance > 0 && rng() < control.missChance) {
          events.push("player-dodged");
        } else if (isHoarfrostWarden && telegraphKind === "glacier-cleave") {
          enemyActions.push({ action: "lunge", origin: pos });
          const baseDir = normalizeDir({
            x: target.x - pos.x,
            y: target.y - pos.y,
          });
          const baseAngle = Math.atan2(baseDir.y, baseDir.x);
          const reach = telegraphRadius ?? 3.1;
          const pDist = Math.hypot(playerPos.x - pos.x, playerPos.y - pos.y);
          const pAngle = Math.atan2(playerPos.y - pos.y, playerPos.x - pos.x);
          const diff = Math.abs(
            Math.atan2(
              Math.sin(pAngle - baseAngle),
              Math.cos(pAngle - baseAngle),
            ),
          );
          activeEffects.push({
            affinity: "frost",
            angle: baseAngle,
            color: "#38bdf8",
            durationSeconds: 0.34,
            id: `gcleave-${nextIdRef.value++}`,
            kind: "slash",
            origin: { ...pos },
            radius: reach,
            remainingSeconds: 0.34,
          });
          const cleaveCenter = {
            x: pos.x + baseDir.x * (reach * 0.45),
            y: pos.y + baseDir.y * (reach * 0.45),
          };
          coopOptions?.capturedEnemyAoes?.push({
            center: cleaveCenter,
            damage: Math.round(attackDmg * 1.15),
            radius: reach * 0.62,
            shape: "circle",
          });
          if (pDist <= reach && diff <= 0.92) {
            tryDamagePlayer(Math.round(attackDmg * 1.15), pos);
          }
          damageCompanionsInRadius(pos, reach, attackDmg);
          attackAnimRemaining = 0.24;
        } else if (isHoarfrostWarden && telegraphKind === "frost-nova") {
          enemyActions.push({ action: "snare", origin: pos });
          const novaRadius = telegraphRadius ?? 3.2;
          activeEffects.push({
            affinity: "frost",
            angle: 0,
            color: "#0ea5e9",
            durationSeconds: 0.42,
            id: `fnova-${nextIdRef.value++}`,
            kind: "nova",
            origin: { ...pos },
            radius: novaRadius,
            remainingSeconds: 0.42,
          });
          nextGroundHazards.push({
            color: "#38bdf8",
            damagePerTick: Math.max(6, Math.round(attackDmg * 0.22)),
            durationSeconds: 3.4,
            id: `fzone-${nextIdRef.value++}`,
            kind: "web",
            ownerTeam: "enemy",
            position: { ...pos },
            radius: novaRadius * 0.88,
            remainingSeconds: 3.4,
            slowRatio: 0.4,
            tickAccumulator: 0,
            tickIntervalSeconds: 0.7,
          });
          coopOptions?.capturedEnemyAoes?.push({
            center: { ...pos },
            damage: Math.round(attackDmg * 1.05),
            radius: novaRadius,
            shape: "circle",
          });
          if (
            Math.hypot(playerPos.x - pos.x, playerPos.y - pos.y) <= novaRadius
          ) {
            tryDamagePlayer(Math.round(attackDmg * 1.05), pos);
          }
          damageCompanionsInRadius(pos, novaRadius, attackDmg);
          attackAnimRemaining = 0.28;
        } else if (isHoarfrostWarden && telegraphKind === "ice-charge") {
          enemyActions.push({ action: "lunge", origin: pos });
          const dir = normalizeDir({
            x: target.x - pos.x,
            y: target.y - pos.y,
          });
          const dashDist = Math.min(
            5.2,
            Math.max(
              2.6,
              Math.hypot(target.x - pos.x, target.y - pos.y) * 0.96,
            ),
          );
          pos = resolveCollision({
            x: pos.x + dir.x * dashDist,
            y: pos.y + dir.y * dashDist,
          });
          if (Math.abs(dir.x) > 0.05) facing = dir.x > 0 ? 1 : -1;
          const impactRadius = 1.95;
          activeEffects.push({
            affinity: "frost",
            angle: Math.atan2(dir.y, dir.x),
            color: "#7dd3fc",
            durationSeconds: 0.3,
            id: `icharge-${nextIdRef.value++}`,
            kind: "nova",
            origin: { ...pos },
            radius: impactRadius,
            remainingSeconds: 0.3,
          });
          coopOptions?.capturedEnemyAoes?.push({
            center: { ...pos },
            damage: Math.round(attackDmg * 1.25),
            radius: impactRadius,
            shape: "circle",
          });
          if (
            Math.hypot(playerPos.x - pos.x, playerPos.y - pos.y) <= impactRadius
          ) {
            tryDamagePlayer(Math.round(attackDmg * 1.25), pos);
          }
          damageCompanionsInRadius(pos, impactRadius, attackDmg);
          attackAnimRemaining = 0.22;
        } else if (isFireElemental && telegraphKind === "magma-slam") {
          enemyActions.push({ action: "boss-slam", origin: pos });
          const enraged = enemy.health <= enemy.maxHealth * 0.5;
          const slamRadius = telegraphRadius ?? (enraged ? 3.8 : 3.2);
          activeEffects.push({
            affinity: "ember",
            angle: 0,
            color: "#f97316",
            durationSeconds: 0.44,
            id: `mslam-${nextIdRef.value++}`,
            kind: "nova",
            origin: { ...pos },
            radius: slamRadius,
            remainingSeconds: 0.44,
            visualParticleSlot: "ember-nova-ring",
            visualSourceKey: "player-ability",
          });
          nextGroundHazards.push({
            color: "#ea580c",
            damagePerTick: Math.max(10, Math.round(attackDmg * 0.26)),
            durationSeconds: 3.6,
            id: `mzone-${nextIdRef.value++}`,
            kind: "flame",
            ownerTeam: "enemy",
            position: { ...pos },
            radius: slamRadius * 0.88,
            remainingSeconds: 3.6,
            slowRatio: 0.15,
            tickAccumulator: 0,
            tickIntervalSeconds: 0.65,
          });
          coopOptions?.capturedEnemyAoes?.push({
            center: { ...pos },
            damage: Math.round(attackDmg * 1.18),
            radius: slamRadius,
            shape: "circle",
          });
          if (
            Math.hypot(playerPos.x - pos.x, playerPos.y - pos.y) <= slamRadius
          ) {
            tryDamagePlayer(Math.round(attackDmg * 1.18), pos);
          }
          damageCompanionsInRadius(pos, slamRadius, attackDmg);
          attackAnimRemaining = 0.28;
        } else if (isFireElemental && telegraphKind === "cinder-fissure") {
          enemyActions.push({ action: "volley", origin: pos });
          const baseDir = normalizeDir({
            x: target.x - pos.x,
            y: target.y - pos.y,
          });
          const baseAngle = Math.atan2(baseDir.y, baseDir.x);
          const enraged = enemy.health <= enemy.maxHealth * 0.5;
          const offsets = enraged
            ? [-0.34, -0.17, 0, 0.17, 0.34]
            : [-0.22, 0, 0.22];
          for (const offset of offsets) {
            const ang = baseAngle + offset;
            nextProjectiles.push({
              color: "#fb923c",
              damage: Math.round(attackDmg * 0.95),
              id: `fissure-${nextIdRef.value++}`,
              position: { ...pos },
              radius: 0.34,
              remainingSeconds: 1.55,
              velocity: {
                x: Math.cos(ang) * 9.8,
                y: Math.sin(ang) * 9.8,
              },
            });
          }
          activeEffects.push({
            affinity: "ember",
            angle: baseAngle,
            color: "#fbbf24",
            durationSeconds: 0.32,
            id: `fissurefx-${nextIdRef.value++}`,
            kind: "slash",
            origin: { ...pos },
            radius: 2.3,
            remainingSeconds: 0.32,
          });
          attackAnimRemaining = 0.24;
        } else if (isFireElemental && telegraphKind === "ember-charge") {
          enemyActions.push({ action: "lunge", origin: pos });
          const enraged = enemy.health <= enemy.maxHealth * 0.5;
          const dir = normalizeDir({
            x: target.x - pos.x,
            y: target.y - pos.y,
          });
          const dashDist = Math.min(
            enraged ? 6.2 : 5.4,
            Math.max(
              2.8,
              Math.hypot(target.x - pos.x, target.y - pos.y) * 0.96,
            ),
          );
          const startPos = { ...pos };
          pos = resolveCollision({
            x: pos.x + dir.x * dashDist,
            y: pos.y + dir.y * dashDist,
          });
          if (Math.abs(dir.x) > 0.05) facing = dir.x > 0 ? 1 : -1;
          // Leave a scorching ember patch at the origin when charging
          nextGroundHazards.push({
            color: "#f97316",
            damagePerTick: Math.max(8, Math.round(attackDmg * 0.22)),
            durationSeconds: 2.6,
            id: `echarge-wake-${nextIdRef.value++}`,
            kind: "flame",
            ownerTeam: "enemy",
            position: {
              x: (startPos.x + pos.x) * 0.5,
              y: (startPos.y + pos.y) * 0.5,
            },
            radius: 1.4,
            remainingSeconds: 2.6,
            slowRatio: 0,
            tickAccumulator: 0,
            tickIntervalSeconds: 0.7,
          });
          const impactRadius = enraged ? 2.45 : 2.15;
          activeEffects.push({
            affinity: "ember",
            angle: Math.atan2(dir.y, dir.x),
            color: "#38bdf8",
            durationSeconds: 0.34,
            id: `echarge-${nextIdRef.value++}`,
            kind: "nova",
            origin: { ...pos },
            radius: impactRadius,
            remainingSeconds: 0.34,
            visualParticleSlot: "ember-nova-ring",
            visualSourceKey: "player-ability",
          });
          const echargeDmg = Math.round(attackDmg * 1.25);
          coopOptions?.capturedEnemyAoes?.push({
            center: { ...pos },
            damage: echargeDmg,
            radius: impactRadius,
            shape: "circle",
          });
          if (
            Math.hypot(playerPos.x - pos.x, playerPos.y - pos.y) <= impactRadius
          ) {
            tryDamagePlayer(echargeDmg, pos);
          }
          damageCompanionsInRadius(pos, impactRadius, attackDmg);
          attackAnimRemaining = 0.24;
        } else if (isPhoenix && telegraphKind === "solar-feather-fan") {
          enemyActions.push({ action: "volley", origin: pos });
          const baseDir = normalizeDir({
            x: target.x - pos.x,
            y: target.y - pos.y,
          });
          const baseAngle = Math.atan2(baseDir.y, baseDir.x);
          const enraged = enemy.health <= enemy.maxHealth * 0.5;
          const offsets = enraged
            ? [-0.54, -0.36, -0.18, 0, 0.18, 0.36, 0.54]
            : [-0.42, -0.21, 0, 0.21, 0.42];
          for (const offset of offsets) {
            const ang = baseAngle + offset;
            nextProjectiles.push({
              color: "#fbbf24",
              damage: Math.round(attackDmg * 0.88),
              id: `feather-${nextIdRef.value++}`,
              position: { ...pos },
              radius: 0.28,
              remainingSeconds: 1.75,
              velocity: {
                x: Math.cos(ang) * 10.6,
                y: Math.sin(ang) * 10.6,
              },
            });
          }
          attackAnimRemaining = 0.24;
        } else if (isPhoenix && telegraphKind === "phoenix-dive") {
          enemyActions.push({ action: "lunge", origin: pos });
          const enraged = enemy.health <= enemy.maxHealth * 0.5;
          const dir = normalizeDir({
            x: target.x - pos.x,
            y: target.y - pos.y,
          });
          const dashDist = Math.min(
            enraged ? 6.8 : 6.0,
            Math.max(
              3.0,
              Math.hypot(target.x - pos.x, target.y - pos.y) * 0.98,
            ),
          );
          const startPos = { ...pos };
          pos = resolveCollision({
            x: pos.x + dir.x * dashDist,
            y: pos.y + dir.y * dashDist,
          });
          if (Math.abs(dir.x) > 0.05) facing = dir.x > 0 ? 1 : -1;
          if (enraged) {
            nextGroundHazards.push({
              color: "#f59e0b",
              damagePerTick: Math.max(8, Math.round(attackDmg * 0.22)),
              durationSeconds: 3.0,
              id: `pdive-trail-${nextIdRef.value++}`,
              kind: "flame",
              ownerTeam: "enemy",
              position: {
                x: (startPos.x + pos.x) * 0.5,
                y: (startPos.y + pos.y) * 0.5,
              },
              radius: 1.55,
              remainingSeconds: 3.0,
              slowRatio: 0,
              tickAccumulator: 0,
              tickIntervalSeconds: 0.65,
            });
          }
          const impactRadius = enraged ? 2.55 : 2.25;
          activeEffects.push({
            affinity: "ember",
            angle: Math.atan2(dir.y, dir.x),
            color: "#f97316",
            durationSeconds: 0.36,
            id: `pdive-${nextIdRef.value++}`,
            kind: "nova",
            origin: { ...pos },
            radius: impactRadius,
            remainingSeconds: 0.36,
            visualParticleSlot: "ember-nova-ring",
            visualSourceKey: "player-ability",
          });
          coopOptions?.capturedEnemyAoes?.push({
            center: { ...pos },
            damage: Math.round(attackDmg * 1.28),
            radius: impactRadius,
            shape: "circle",
          });
          if (
            Math.hypot(playerPos.x - pos.x, playerPos.y - pos.y) <= impactRadius
          ) {
            tryDamagePlayer(Math.round(attackDmg * 1.28), pos);
          }
          damageCompanionsInRadius(pos, impactRadius, attackDmg);
          attackAnimRemaining = 0.26;
        } else if (isPhoenix && telegraphKind === "supernova-ring") {
          enemyActions.push({ action: "boss-slam", origin: pos });
          const enraged = enemy.health <= enemy.maxHealth * 0.5;
          const novaRadius = telegraphRadius ?? (enraged ? 4.3 : 3.6);
          activeEffects.push({
            affinity: "ember",
            angle: 0,
            color: "#fbbf24",
            durationSeconds: 0.48,
            id: `snova-${nextIdRef.value++}`,
            kind: "nova",
            origin: { ...pos },
            radius: novaRadius,
            remainingSeconds: 0.48,
            visualParticleSlot: "ember-nova-ring",
            visualSourceKey: "player-ability",
          });
          nextGroundHazards.push({
            color: "#f97316",
            damagePerTick: Math.max(9, Math.round(attackDmg * 0.24)),
            durationSeconds: 3.4,
            id: `szone-${nextIdRef.value++}`,
            kind: "flame",
            ownerTeam: "enemy",
            position: { ...pos },
            radius: novaRadius * 0.86,
            remainingSeconds: 3.4,
            slowRatio: 0,
            tickAccumulator: 0,
            tickIntervalSeconds: 0.65,
          });
          coopOptions?.capturedEnemyAoes?.push({
            center: { ...pos },
            damage: Math.round(attackDmg * 1.15),
            radius: novaRadius,
            shape: "circle",
          });
          if (
            Math.hypot(playerPos.x - pos.x, playerPos.y - pos.y) <= novaRadius
          ) {
            tryDamagePlayer(Math.round(attackDmg * 1.15), pos);
          }
          damageCompanionsInRadius(pos, novaRadius, attackDmg);
          attackAnimRemaining = 0.3;
        } else if (isAlphaSprite && telegraphKind === "ember-volley") {
          enemyActions.push({ action: "volley", origin: pos });
          const baseDir = normalizeDir({
            x: target.x - pos.x,
            y: target.y - pos.y,
          });
          const baseAngle = Math.atan2(baseDir.y, baseDir.x);
          const enraged = enemy.health <= enemy.maxHealth * 0.5;
          const offsets = enraged
            ? [-0.36, -0.18, 0, 0.18, 0.36]
            : [-0.26, 0, 0.26];
          for (const offset of offsets) {
            const ang = baseAngle + offset;
            nextProjectiles.push({
              color: "#ea580c",
              damage: attackDmg,
              id: `proj-${nextIdRef.value}`,
              position: { ...pos },
              radius: 0.27,
              remainingSeconds: 1.65,
              velocity: {
                x: Math.cos(ang) * (arch.projectileSpeed * 1.42),
                y: Math.sin(ang) * (arch.projectileSpeed * 1.42),
              },
            });
            nextIdRef.value += 1;
          }
          attackAnimRemaining = 0.22;
        } else if (isAlphaSprite && telegraphKind === "bramble-snare") {
          enemyActions.push({ action: "snare", origin: pos });
          const snareRadius = telegraphRadius ?? 2.4;
          const dist = Math.hypot(
            playerPos.x - target.x,
            playerPos.y - target.y,
          );
          activeEffects.push({
            affinity: "verdant",
            angle: 0,
            color: "#65a30d",
            durationSeconds: 0.38,
            id: `snare-${nextIdRef.value++}`,
            kind: "nova",
            origin: { ...target },
            radius: snareRadius,
            remainingSeconds: 0.38,
            visualParticleSlot: "verdant-zone",
            visualSourceKey: "player-ability",
          });
          nextGroundHazards.push({
            color: "#65a30d",
            damagePerTick: Math.max(4, Math.round(attackDmg * 0.28)),
            durationSeconds: 3.4,
            id: `bsnare-${nextIdRef.value++}`,
            kind: "web",
            ownerTeam: "enemy",
            position: { ...target },
            radius: snareRadius * 0.9,
            remainingSeconds: 3.4,
            slowRatio: 0.42,
            tickAccumulator: 0,
            tickIntervalSeconds: 0.7,
            visualParticleSlot: "verdant-zone",
            visualSourceKey: "player-ability",
          });
          coopOptions?.capturedEnemyAoes?.push({
            center: { ...target },
            damage: Math.round(attackDmg * 1.15),
            radius: snareRadius,
            shape: "circle",
          });
          if (dist <= snareRadius) {
            tryDamagePlayer(Math.round(attackDmg * 1.15), target);
          }
          damageCompanionsInRadius(target, snareRadius, attackDmg);
          attackAnimRemaining = 0.28;
        } else if (isAlphaSprite && telegraphKind === "thorn-lunge") {
          enemyActions.push({ action: "lunge", origin: pos });
          const dir = normalizeDir({
            x: target.x - pos.x,
            y: target.y - pos.y,
          });
          const dashDist = Math.min(
            4.6,
            Math.max(
              2.2,
              Math.hypot(target.x - pos.x, target.y - pos.y) * 0.96,
            ),
          );
          pos = resolveCollision({
            x: pos.x + dir.x * dashDist,
            y: pos.y + dir.y * dashDist,
          });
          if (Math.abs(dir.x) > 0.05) facing = dir.x > 0 ? 1 : -1;
          const impactRadius = 1.68;
          activeEffects.push({
            affinity: null,
            angle: Math.atan2(dir.y, dir.x),
            color: "#f59e0b",
            durationSeconds: 0.3,
            id: `lunge-${nextIdRef.value++}`,
            kind: "nova",
            origin: { ...pos },
            radius: impactRadius,
            remainingSeconds: 0.3,
            visualParticleSlot: "ember-nova-ring",
            visualSourceKey: "player-ability",
          });
          coopOptions?.capturedEnemyAoes?.push({
            center: { ...pos },
            damage: Math.round(attackDmg * 1.25),
            radius: impactRadius,
            shape: "circle",
          });
          const slamDist = Math.hypot(playerPos.x - pos.x, playerPos.y - pos.y);
          if (slamDist <= impactRadius) {
            tryDamagePlayer(Math.round(attackDmg * 1.25), pos);
          }
          damageCompanionsInRadius(pos, impactRadius, attackDmg);
          attackAnimRemaining = 0.24;
        } else if (arch.projectileSpeed > 0) {
          enemyActions.push({ action: "thorn", origin: pos });
          const dir = normalizeDir({
            x: target.x - pos.x,
            y: target.y - pos.y,
          });
          nextProjectiles.push({
            color: "#c2410c",
            damage: attackDmg,
            id: `proj-${nextIdRef.value}`,
            position: { ...pos },
            radius: 0.24,
            remainingSeconds: 1.6,
            velocity: {
              x: dir.x * arch.projectileSpeed,
              y: dir.y * arch.projectileSpeed,
            },
          });
          nextIdRef.value += 1;
        } else {
          enemyActions.push({
            action: enemy.isBoss ? "boss-slam" : "slime",
            origin: pos,
          });
          const slamCenter = enemy.isBoss ? pos : target;
          const slamDist = Math.hypot(
            playerPos.x - slamCenter.x,
            playerPos.y - slamCenter.y,
          );
          if (enemy.isBoss) {
            events.push("boss-slam");
            activeEffects.push({
              affinity: null,
              angle: 0,
              color: "#dc2626",
              durationSeconds: 0.28,
              id: `slam-${nextIdRef.value}`,
              kind: "nova",
              origin: { ...slamCenter },
              radius: arch.slamRadius,
              remainingSeconds: 0.28,
            });
            nextIdRef.value += 1;
          }
          if (slamDist <= arch.slamRadius) {
            tryDamagePlayer(attackDmg, pos);
          }
          damageCompanionsInRadius(slamCenter, arch.slamRadius, attackDmg);
        }
        telegraphRemaining = 0;
        telegraphTarget = null;
        telegraphKind = undefined;
        telegraphDuration = undefined;
        telegraphRadius = undefined;
        const alphaEnraged =
          isAlphaSprite && enemy.health <= enemy.maxHealth * 0.5;
        let resolvedCooldown = arch.attackCooldownSeconds;
        const isWardenEnraged =
          isHoarfrostWarden && enemy.health <= enemy.maxHealth * 0.5;
        const isElementalEnraged =
          isFireElemental && enemy.health <= enemy.maxHealth * 0.5;
        const isPhoenixEnraged =
          isPhoenix && enemy.health <= enemy.maxHealth * 0.5;
        if (isPhoenixEnraged) {
          resolvedCooldown = 1.25;
        } else if (isPhoenix) {
          resolvedCooldown = 1.68;
        } else if (isElementalEnraged) {
          resolvedCooldown = 1.32;
        } else if (isFireElemental) {
          resolvedCooldown = 1.75;
        } else if (isWardenEnraged) {
          resolvedCooldown = 1.45;
        } else if (isHoarfrostWarden) {
          resolvedCooldown = 1.85;
        } else if (alphaEnraged) {
          resolvedCooldown = 0.3;
        } else if (isAlphaSprite) {
          resolvedCooldown = 0.46;
        }
        attackCooldown = resolvedCooldown;
      }
    } else if (
      (distToPlayer <= arch.aggroRadius || alertedPackEnemyIds.has(enemy.id)) &&
      distFromHome <= arch.leashRadius
    ) {
      if (Math.abs(toPlayerX) > 0.05) {
        facing = toPlayerX > 0 ? 1 : -1;
      }
      let customAttackRange = arch.attackRange;
      if (enemy.visualSet?.id === "the-wanderers-enemy-hoarfrost-warden") {
        customAttackRange = 6.4;
      } else if (enemy.visualSet?.id === "the-wanderers-enemy-fire-elemental") {
        customAttackRange = 6.8;
      } else if (enemy.visualSet?.id === "the-wanderers-enemy-phoenix") {
        customAttackRange = 7.2;
      }
      if (distToPlayer <= customAttackRange && attackCooldown <= 0) {
        if (enemy.visualSet?.id === "the-wanderers-enemy-fire-elemental") {
          const elementalEnraged = enemy.health <= enemy.maxHealth * 0.5;
          const patternCycle: ReadonlyArray<{
            duration: number;
            kind: "magma-slam" | "cinder-fissure" | "ember-charge";
            radius: number;
            slot: string;
          }> = [
            {
              duration: 0.5,
              kind: "magma-slam",
              radius: elementalEnraged ? 3.8 : 3.2,
              slot: "attack-magma-slam",
            },
            {
              duration: 0.42,
              kind: "cinder-fissure",
              radius: 6.4,
              slot: "attack-cinder-fissure",
            },
            {
              duration: 0.4,
              kind: "ember-charge",
              radius: elementalEnraged ? 2.45 : 2.15,
              slot: "attack-ember-charge",
            },
          ];
          const chosenIdx =
            distToPlayer > 4.2 && attackPatternIndex % 3 !== 2
              ? 2
              : attackPatternIndex % patternCycle.length;
          const chosen = patternCycle[chosenIdx] ?? patternCycle[0];
          if (chosen) {
            telegraphKind = chosen.kind;
            telegraphDuration = chosen.duration;
            telegraphRadius = chosen.radius;
            telegraphRemaining = chosen.duration;
            attackAnimSlot = chosen.slot;
            attackAnimRemaining = chosen.duration + 0.24;
          }
          telegraphTarget = { ...aiTargetPos };
          attackPatternIndex = (attackPatternIndex + 1) % patternCycle.length;
        } else if (enemy.visualSet?.id === "the-wanderers-enemy-phoenix") {
          const phoenixEnraged = enemy.health <= enemy.maxHealth * 0.5;
          const patternCycle: ReadonlyArray<{
            duration: number;
            kind: "solar-feather-fan" | "phoenix-dive" | "supernova-ring";
            radius: number;
            slot: string;
          }> = [
            {
              duration: 0.44,
              kind: "solar-feather-fan",
              radius: 6.6,
              slot: "attack-solar-feather-fan",
            },
            {
              duration: 0.42,
              kind: "phoenix-dive",
              radius: phoenixEnraged ? 2.55 : 2.25,
              slot: "attack-phoenix-dive",
            },
            {
              duration: 0.52,
              kind: "supernova-ring",
              radius: phoenixEnraged ? 4.3 : 3.6,
              slot: "attack-supernova-ring",
            },
          ];
          const chosenIdx =
            distToPlayer > 4.4 && attackPatternIndex % 3 !== 1
              ? 1
              : attackPatternIndex % patternCycle.length;
          const chosen = patternCycle[chosenIdx] ?? patternCycle[0];
          if (chosen) {
            telegraphKind = chosen.kind;
            telegraphDuration = chosen.duration;
            telegraphRadius = chosen.radius;
            telegraphRemaining = chosen.duration;
            attackAnimSlot = chosen.slot;
            attackAnimRemaining = chosen.duration + 0.26;
          }
          telegraphTarget = { ...aiTargetPos };
          attackPatternIndex = (attackPatternIndex + 1) % patternCycle.length;
        } else if (
          enemy.visualSet?.id === "the-wanderers-enemy-hoarfrost-warden"
        ) {
          const wardenEnraged = enemy.health <= enemy.maxHealth * 0.5;
          const patternCycle: ReadonlyArray<{
            duration: number;
            kind: "glacier-cleave" | "frost-nova" | "ice-charge";
            radius: number;
            slot: string;
          }> = [
            {
              duration: 0.42,
              kind: "glacier-cleave",
              radius: 3.1,
              slot: "attack-glacier-cleave",
            },
            {
              duration: 0.52,
              kind: "frost-nova",
              radius: wardenEnraged ? 3.8 : 3.2,
              slot: "attack-frost-nova",
            },
            {
              duration: 0.4,
              kind: "ice-charge",
              radius: 1.95,
              slot: "attack-ice-charge",
            },
          ];
          const chosenIdx =
            distToPlayer > 4.2 && attackPatternIndex % 3 !== 2
              ? 2
              : attackPatternIndex % patternCycle.length;
          const chosen = patternCycle[chosenIdx] ?? patternCycle[0];
          if (chosen) {
            telegraphKind = chosen.kind;
            telegraphDuration = chosen.duration;
            telegraphRadius = chosen.radius;
            telegraphRemaining = chosen.duration;
            attackAnimSlot = chosen.slot;
            attackAnimRemaining = chosen.duration + 0.24;
          }
          telegraphTarget = { ...aiTargetPos };
          attackPatternIndex = (attackPatternIndex + 1) % patternCycle.length;
        } else if (enemy.isAlpha && enemy.kind === "sprite") {
          // Cycle 3 signature Alpha Bramble Sprite patterns:
          // 0: Ember Fork Volley (3-bolt spread; 5-bolt enraged), 1: Bramble Snare Ring (AoE + hazard), 2: Horned Mask Charge (gap-closer)
          const patternCycle: ReadonlyArray<{
            duration: number;
            kind: "ember-volley" | "bramble-snare" | "thorn-lunge";
            radius?: number;
            slot: string;
          }> = [
            {
              duration: 0.36,
              kind: "ember-volley",
              slot: "attack-ember-volley",
            },
            {
              duration: 0.46,
              kind: "bramble-snare",
              radius: 2.4,
              slot: "attack-bramble-snare",
            },
            {
              duration: 0.34,
              kind: "thorn-lunge",
              radius: 1.68,
              slot: "attack-thorn-lunge",
            },
          ];
          // Prefer Thorn Lunge immediately when the player is kiting far away on non-volley turns
          const chosenIdx =
            distToPlayer > 5.0 && attackPatternIndex % 3 !== 2
              ? 2
              : attackPatternIndex % patternCycle.length;
          const chosen = patternCycle[chosenIdx] ?? patternCycle[0];
          if (chosen) {
            telegraphKind = chosen.kind;
            telegraphDuration = chosen.duration;
            telegraphRadius = chosen.radius;
            telegraphRemaining = chosen.duration;
            attackAnimSlot = chosen.slot;
            attackAnimRemaining = chosen.duration + 0.24;
          }
          telegraphTarget = { ...aiTargetPos };
          attackPatternIndex = (attackPatternIndex + 1) % patternCycle.length;
        } else {
          telegraphRemaining = arch.telegraphSeconds;
          telegraphTarget = { ...aiTargetPos };
        }
      } else if (distToPlayer > Math.max(0.85, arch.attackRange * 0.72)) {
        const dir = normalizeDir({ x: toPlayerX, y: toPlayerY });
        const alphaMoveMult =
          enemy.isAlpha && enemy.kind === "sprite" ? 1.5 : 1.0;
        pos = resolveCollision({
          x: pos.x + dir.x * arch.moveSpeed * alphaMoveMult * speedMult * dt,
          y: pos.y + dir.y * arch.moveSpeed * speedMult * dt,
        });
      }
    } else {
      // Living ecosystem grazing patrol around curated home territory
      const patrolRadius = enemy.isBoss ? 0.65 : 1.15;
      const goalX =
        enemy.homePoint.x + Math.cos(nextPatrolPhase) * patrolRadius;
      const goalY =
        enemy.homePoint.y +
        Math.sin(nextPatrolPhase * 1.4) * patrolRadius * 0.72;
      const toGoalX = goalX - pos.x;
      const toGoalY = goalY - pos.y;
      if (Math.hypot(toGoalX, toGoalY) > 0.12) {
        const dir = normalizeDir({ x: toGoalX, y: toGoalY });
        if (Math.abs(dir.x) > 0.15) {
          facing = dir.x > 0 ? 1 : -1;
        }
        pos = resolveCollision({
          x: pos.x + dir.x * arch.moveSpeed * 0.42 * dt,
          y: pos.y + dir.y * arch.moveSpeed * 0.42 * dt,
        });
      }
    }

    if (control && !control.canMove) pos = enemy.position;
    const phaseStep = stepCustomBossPhases(
      enemy,
      health,
      floatingTexts,
      nextIdRef,
    );
    if (phaseStep.bannerToast) {
      toast = phaseStep.bannerToast;
    }

    const safeDt = Math.max(0.001, dt);
    const nextVelocity =
      enemy.isAlpha && enemy.kind === "sprite"
        ? {
            x: (pos.x - prevPos.x) / safeDt,
            y: (pos.y - prevPos.y) / safeDt,
          }
        : enemy.velocity;

    nextEnemies.push({
      ...enemy,
      attackAnimRemainingSeconds: attackAnimRemaining,
      attackAnimSlot,
      attackCooldownSeconds: attackCooldown,
      attackPatternIndex,
      behaviorState: nextBehaviorState,
      bleedDamagePerSecond: bleedDps,
      bleedRemainingSeconds: bleedRemaining,
      bleedTickAccumulator: bleedAcc,
      bluefireCurse: nextBluefireCurse,
      bossActivated:
        enemy.isBoss && enemy.bossZoneRadius ? true : enemy.bossActivated,
      bossRevealSeconds,
      bossRuntime: nextBossRuntime,
      burnDamagePerSecond: burnDps,
      burnRemainingSeconds: burnRemaining,
      burnStacks,
      burnTickAccumulator: burnAcc,
      chillRemainingSeconds: chillRemaining,
      confusionBuildup,
      confusionRemainingSeconds: confusionRemaining,
      construct: nextConstruct,
      facing,
      health,
      hitFlashSeconds,
      marks: nextMarks,
      myceliumInfection: nextMyceliumInfection,
      patrolPhase: nextPatrolPhase,
      poisonDamagePerSecond: poisonDps,
      poisonRemainingSeconds: poisonRemaining,
      poisonStacks,
      poisonTickAccumulator: poisonAcc,
      position: pos,
      stunRemainingSeconds: stunRemaining,
      telegraphDurationSeconds: telegraphDuration,
      telegraphKind,
      telegraphRadius,
      telegraphRemainingSeconds: telegraphRemaining,
      telegraphTarget,
      triggeredPhaseIds: phaseStep.triggeredPhaseIds,
      velocity: nextVelocity,
    });
  }

  // Apply enemy-only ally support pulses (`ally-shield-pulse` & `ally-healer`)
  for (const { pulse, sourceId } of pendingSupportPulses) {
    for (let i = 0; i < nextEnemies.length; i += 1) {
      const ally = nextEnemies[i];
      if (!ally || ally.id === sourceId) continue;
      const dist = Math.hypot(
        ally.position.x - pulse.origin.x,
        ally.position.y - pulse.origin.y,
      );
      if (dist > pulse.radius) continue;
      if (pulse.kind === "heal") {
        // Sephiria-style guard: medics do not infinitely heal other medics
        if (ally.construct?.interactionTraits.includes("ally-healer")) continue;
        if (ally.health >= ally.maxHealth) continue;
        const healed = Math.min(ally.maxHealth - ally.health, pulse.amount);
        nextEnemies[i] = { ...ally, health: ally.health + healed };
        pushFloatingText(
          floatingTexts,
          nextIdRef,
          { x: ally.position.x, y: ally.position.y + 0.35 },
          `+${Math.round(healed)} HP`,
          "#22c55e",
        );
      } else if (pulse.kind === "shield" && ally.behaviorState) {
        nextEnemies[i] = {
          ...ally,
          behaviorState: {
            ...ally.behaviorState,
            barrierAmount: Math.max(
              ally.behaviorState.barrierAmount,
              pulse.amount,
            ),
          },
        };
        pushFloatingText(
          floatingTexts,
          nextIdRef,
          { x: ally.position.x, y: ally.position.y + 0.35 },
          "SHIELDED!",
          "#facc15",
        );
      }
    }
  }

  // Spawn Tethered Ward Pylons around bosses and attach their IDs onto `bossRuntime.pylonEnemyIds`
  for (const req of pendingBossPylons) {
    const pylonBp = createBossWardPylonBlueprint(req.boss);
    const spawnedIds: string[] = [];
    for (let p = 0; p < req.count; p += 1) {
      const angle = -Math.PI / 2 + (p * Math.PI * 2) / Math.max(1, req.count);
      const pt = resolveCollision({
        x:
          req.origin.x +
          Math.cos(angle) * BOSS_ATTACK_GEOMETRY.pylonSpawnRadius,
        y:
          req.origin.y +
          Math.sin(angle) * BOSS_ATTACK_GEOMETRY.pylonSpawnRadius,
      });
      const idNum = nextIdRef.value++;
      const pylonId = `pylon-${idNum}`;
      spawnedIds.push(pylonId);
      nextEnemies.push({
        attackCooldownSeconds: 1.5,
        behaviorState: createInitialBehaviorRuntime(pylonBp, idNum, 1),
        bleedDamagePerSecond: 0,
        bleedRemainingSeconds: 0,
        bleedTickAccumulator: 0,
        burnDamagePerSecond: 0,
        burnRemainingSeconds: 0,
        burnTickAccumulator: 0,
        chillRemainingSeconds: 0,
        confusionBuildup: 0,
        confusionRemainingSeconds: 0,
        construct: pylonBp,
        facing: 1,
        health: pylonBp.stats.maxHealth,
        hitFlashSeconds: 0,
        hitRecoilDir: { x: 0, y: 0 },
        homePoint: { ...pt },
        id: pylonId,
        isAlpha: false,
        isBoss: false,
        kind: pylonBp.baseKind,
        marks: [],
        maxHealth: pylonBp.stats.maxHealth,
        name: pylonBp.name,
        patrolPhase: idNum * 0.5,
        poisonDamagePerSecond: 0,
        poisonRemainingSeconds: 0,
        poisonStacks: 0,
        poisonTickAccumulator: 0,
        position: pt,
        ring: req.ring,
        stunRemainingSeconds: 0,
        telegraphRemainingSeconds: 0,
        telegraphTarget: null,
        velocity: { x: 0, y: 0 },
      });
    }
    const bossIdx = nextEnemies.findIndex((e) => e.id === req.bossId);
    const bossInst = bossIdx >= 0 ? nextEnemies[bossIdx] : undefined;
    if (bossInst?.bossRuntime) {
      nextEnemies[bossIdx] = {
        ...bossInst,
        bossRuntime: {
          ...bossInst.bossRuntime,
          pylonEnemyIds: [...bossInst.bossRuntime.pylonEnemyIds, ...spawnedIds],
        },
      };
    }
  }

  // Cap summoned adds per room/summoner area (never against total enemies across
  // all 4 Tower floors, which previously kept `nextEnemies.length >= 12` always true).
  const MAX_NEARBY_SUMMONED_ADDS = 4;
  const SUMMON_CAP_RADIUS = 14;
  for (const summon of pendingSummons) {
    const nearbySummons = nextEnemies.filter(
      (e) =>
        e.id.startsWith("summon-") &&
        Math.hypot(
          e.position.x - summon.origin.x,
          e.position.y - summon.origin.y,
        ) <= SUMMON_CAP_RADIUS,
    ).length;
    const allowedToSpawn = Math.max(
      0,
      MAX_NEARBY_SUMMONED_ADDS - nearbySummons,
    );
    if (allowedToSpawn <= 0) continue;
    const swarmerBp = createSwarmerMinionBlueprint(summon.blueprint);
    const spawnCount = Math.min(summon.count, allowedToSpawn);
    for (let s = 0; s < spawnCount; s += 1) {
      const angle = (s * Math.PI * 2) / Math.max(1, spawnCount) + 0.5;
      const pt = resolveCollision({
        x: summon.origin.x + Math.cos(angle) * 1.15,
        y: summon.origin.y + Math.sin(angle) * 1.15,
      });
      const idNum = nextIdRef.value;
      nextIdRef.value += 1;
      let swarmerVisualKey:
        | "acorn-sproutling"
        | "moss-slime"
        | "frost-slime"
        | "ember-slime" =
        summon.blueprint.id === "preset-brood-caller"
          ? "acorn-sproutling"
          : "moss-slime";
      if (pt.x > 72) {
        swarmerVisualKey = "ember-slime";
      } else if (pt.x > -76) {
        swarmerVisualKey = "frost-slime";
      }
      nextEnemies.push({
        attackCooldownSeconds: 0.55,
        behaviorState: createInitialBehaviorRuntime(swarmerBp, idNum, 1),
        bleedDamagePerSecond: 0,
        bleedRemainingSeconds: 0,
        bleedTickAccumulator: 0,
        burnDamagePerSecond: 0,
        burnRemainingSeconds: 0,
        burnTickAccumulator: 0,
        chillRemainingSeconds: 0,
        confusionBuildup: 0,
        confusionRemainingSeconds: 0,
        construct: swarmerBp,
        encounterRewardXp: 0,
        facing: playerPos.x >= pt.x ? 1 : -1,
        health: swarmerBp.stats.maxHealth,
        hitFlashSeconds: 0,
        hitRecoilDir: { x: 0, y: 0 },
        homePoint: { ...pt },
        id: `summon-${idNum}`,
        isAlpha: false,
        isBoss: false,
        kind: swarmerBp.baseKind,
        marks: [],
        maxHealth: swarmerBp.stats.maxHealth,
        name: swarmerBp.name,
        patrolPhase: idNum * 0.7,
        poisonDamagePerSecond: 0,
        poisonRemainingSeconds: 0,
        poisonStacks: 0,
        poisonTickAccumulator: 0,
        position: pt,
        ring: summon.ring,
        stunRemainingSeconds: 0,
        telegraphRemainingSeconds: 0,
        telegraphTarget: null,
        velocity: { x: 0, y: 0 },
        visualSet: getEnemyVisualSet(swarmerVisualKey),
      });
    }
  }

  // Trigger construct death traits (`death-burst`, `splitter`, and `avenger-enrage`) for enemies defeated this tick
  const survivingIds = new Set(nextEnemies.map((e) => e.id));
  for (const prevEnemy of gameplay.enemies) {
    if (survivingIds.has(prevEnemy.id)) continue;
    // Escalate nearby surviving `avenger-enrage` allies (Trigger Twins mechanic)
    for (let i = 0; i < nextEnemies.length; i += 1) {
      const survivor = nextEnemies[i];
      if (
        !survivor?.construct?.interactionTraits.includes("avenger-enrage") ||
        !survivor.behaviorState
      ) {
        continue;
      }
      const dist = Math.hypot(
        survivor.position.x - prevEnemy.position.x,
        survivor.position.y - prevEnemy.position.y,
      );
      if (dist > 8.5) continue;
      const healAmt = Math.round(survivor.maxHealth * 0.15);
      nextEnemies[i] = {
        ...survivor,
        behaviorState: {
          ...survivor.behaviorState,
          avengerStacks: Math.min(4, survivor.behaviorState.avengerStacks + 1),
          enraged: true,
        },
        health: Math.min(survivor.maxHealth, survivor.health + healAmt),
      };
      pushFloatingText(
        floatingTexts,
        nextIdRef,
        { x: survivor.position.x, y: survivor.position.y + 0.45 },
        "AVENGED!",
        "#f43f5e",
        "heavy",
      );
    }
    if (!prevEnemy.construct) continue;
    if (prevEnemy.construct.interactionTraits.includes("death-burst")) {
      const burstRadius = 2.55;
      const burstDmg = Math.max(
        6,
        Math.round(prevEnemy.construct.stats.attackDamage * 1.15),
      );
      activeEffects.push({
        affinity: null,
        angle: 0,
        color: prevEnemy.construct.accentColor,
        durationSeconds: 0.42,
        id: `edburst-${nextIdRef.value}`,
        kind: "nova",
        origin: { ...prevEnemy.position },
        radius: burstRadius,
        remainingSeconds: 0.42,
      });
      nextIdRef.value += 1;
      coopOptions?.capturedEnemyAoes?.push({
        center: { ...prevEnemy.position },
        damage: burstDmg,
        radius: burstRadius,
        shape: "circle",
      });
      const d = Math.hypot(
        playerPos.x - prevEnemy.position.x,
        playerPos.y - prevEnemy.position.y,
      );
      if (d <= burstRadius + 0.35) {
        tryDamagePlayer(burstDmg, prevEnemy.position);
      }
      damageCompanionsInRadius(prevEnemy.position, burstRadius, burstDmg);
    }
    // Co-op clients receive split children from the host instead.
    if (coopOptions?.role !== "client") {
      nextEnemies.push(
        ...createSplitChildren(prevEnemy, resolveCollision, nextIdRef),
      );
    }
  }

  // Spread queued Mycelium Infections to nearest uninfected neighbors with painted root tendrils
  for (const spread of myceliumSpreadQueue) {
    const candidates: Array<{ dist: number; index: number }> = [];
    for (let i = 0; i < nextEnemies.length; i += 1) {
      const target = nextEnemies[i];
      if (!target || target.id === spread.sourceId || target.health <= 0) {
        continue;
      }
      if (
        target.myceliumInfection &&
        target.myceliumInfection.remainingSeconds > 1.5
      ) {
        continue;
      }
      const dist = Math.hypot(
        target.position.x - spread.fromPos.x,
        target.position.y - spread.fromPos.y,
      );
      if (dist <= spread.spreadRadius) {
        candidates.push({ dist, index: i });
      }
    }
    candidates.sort((a, b) => a.dist - b.dist);
    for (const pick of candidates.slice(0, spread.maxTargets)) {
      const target = nextEnemies[pick.index];
      if (!target) continue;
      nextEnemies[pick.index] = applyMyceliumInfection(target, {
        cascadePower: spread.cascadePower,
        damagePerSecond: spread.damagePerSecond,
        generations: spread.generations,
        seconds: spread.seconds,
        spreadRadius: spread.spreadRadius,
      });
      const dx = target.position.x - spread.fromPos.x;
      const dy = target.position.y - spread.fromPos.y;
      const len = Math.max(0.4, Math.hypot(dx, dy));
      activeEffects.push({
        affinity: "verdant",
        angle: Math.atan2(dy, dx),
        color: "#c084fc",
        durationSeconds: 0.95,
        id: `mycelium-spread-${nextIdRef.value}`,
        kind: "nova",
        origin: { ...spread.fromPos },
        radius: len,
        remainingSeconds: 0.95,
        visualParticleSlot: "evo-mycelium-bloom",
        visualSourceKey: "player-ability",
      });
      nextIdRef.value += 1;
      activeEffects.push({
        affinity: "verdant",
        angle: 0,
        color: "#c084fc",
        durationSeconds: 0.58,
        id: `mycelium-infect-pop-${nextIdRef.value}`,
        kind: "nova",
        origin: { ...target.position },
        radius: 1.05,
        remainingSeconds: 0.58,
        visualParticleSlot: "evo-mycelium-bloom",
        visualSourceKey: "player-ability",
      });
      nextIdRef.value += 1;
    }
  }

  // Apply barrier thorns damage back to attackers that just hit the player
  for (const thorns of thornsCounterEvents) {
    let bestIdx = -1;
    let bestDist = 3.2;
    for (let i = 0; i < nextEnemies.length; i += 1) {
      const candidate = nextEnemies[i];
      if (!candidate) continue;
      const d = Math.hypot(
        candidate.position.x - thorns.sourcePos.x,
        candidate.position.y - thorns.sourcePos.y,
      );
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestIdx !== -1) {
      const attacker = nextEnemies[bestIdx];
      if (attacker) {
        const dmgRes = damageEnemy(
          attacker,
          thorns.damage,
          null,
          currentStats,
          normalizeDir({
            x: attacker.position.x - playerPos.x,
            y: attacker.position.y - playerPos.y,
          }),
          0.55,
          resolveCollision,
          floatingTexts,
          nextIdRef,
          events,
        );
        if (dmgRes.enemy) {
          nextEnemies[bestIdx] = dmgRes.enemy;
        } else {
          const deathFx = recordEnemyDeath(
            attacker,
            { x: 0, y: 1 },
            dyingEnemies,
            activeEffects,
            nextIdRef,
          );
          hitStopSeconds = Math.max(hitStopSeconds, deathFx.hitStopSeconds);
          const outcome = recordDefeatedBossOutcome(
            attacker,
            defeatedEncounterIds,
            bossDefeated,
          );
          bossDefeated = outcome.bossDefeated;
          if (outcome.toast) toast = outcome.toast;
          if (!outcome.alreadyAwardedEncounter) {
            totalXpFromDots += dmgRes.xpAwarded;
            dotAlphaPts += dmgRes.alphaBonusPoints;
          }
          dotKills += 1;
          nextEnemies.splice(bestIdx, 1);
        }
      }
    }
  }

  let nextLevel = gameplay.level;
  let nextXp = gameplay.xp;
  let nextXpThreshold = gameplay.xpToNextLevel;
  let nextUnspent = gameplay.unspentStatPoints + dotAlphaPts;
  let nextCelebration = Math.max(0, gameplay.levelUpCelebrationSeconds - dt);

  if (totalXpFromDots > 0) {
    const xpResult = applyXpGain(
      nextLevel,
      nextXp,
      nextXpThreshold,
      totalXpFromDots,
      collectedItems,
      affinityPath,
      gameplay.allocatedStats,
      nextUnspent,
      playerPos,
      floatingTexts,
      activeEffects,
      nextIdRef,
      events,
      gameplay.evolutionTier,
      Boolean(gameplay.chosenCustomEvolutionId),
      gameplay.activeCustomPassives ?? [],
      getChosenCustomEvolution(gameplay),
      gameplay.evolutionFormId,
      gameplay.evolutionTier2FormId,
      gameplay.evolutionTier3FormId,
    );
    nextLevel = xpResult.level;
    nextXp = xpResult.xp;
    nextXpThreshold = xpResult.xpToNextLevel;
    nextUnspent = xpResult.unspentStatPoints;
    nextCelebration = Math.max(nextCelebration, xpResult.celebrationSeconds);
    currentStats = xpResult.stats;
    playerHealAmount += xpResult.healAmount;
    if (xpResult.triggeredEvolution) pendingEvolutionChoice = true;
    if (xpResult.toast) toast = xpResult.toast;
  }

  const nextAttackCooldown = Math.max(0, gameplay.attackCooldownSeconds - dt);
  const nextAttackBuffer = Math.max(0, gameplay.attackBufferSeconds - dt);
  const nextComboReset = Math.max(0, gameplay.comboResetSeconds - dt);
  const nextComboStep: 1 | 2 | 3 = nextComboReset > 0 ? gameplay.comboStep : 1;
  const nextNovaCooldown = Math.max(0, gameplay.novaCooldownSeconds - dt);
  const nextNovaBuffer = Math.max(0, gameplay.novaBufferSeconds - dt);
  const nextRangedCooldown = Math.max(0, gameplay.rangedCooldownSeconds - dt);

  // Step queued flurry follow-up melee strikes
  const readyFlurry: PendingMeleeStrike[] = [];
  const nextPendingMelee: PendingMeleeStrike[] = [];
  for (const pendingStrike of gameplay.pendingMeleeStrikes) {
    const remainingDelay = pendingStrike.delaySeconds - dt;
    if (remainingDelay <= 0) {
      readyFlurry.push(pendingStrike);
    } else {
      nextPendingMelee.push({
        ...pendingStrike,
        delaySeconds: remainingDelay,
      });
    }
  }

  const cdStep = dt * (1 + auraStep.cooldownHasteBonus);
  const pausedChargeAbilityIds = new Set<string>();
  for (const fx of gameplay.powerLab?.activeMovementEffects ?? []) {
    if (
      (fx.kind === "bull-rush" ||
        fx.kind === "ramming-roll" ||
        fx.kind === "cyclone") &&
      fx.deferredCooldownAbilityId
    ) {
      pausedChargeAbilityIds.add(fx.deferredCooldownAbilityId);
    }
  }
  if (
    gameplay.powerLab?.activeLeap?.active &&
    gameplay.powerLab.activeLeap.deferredCooldownAbilityId
  ) {
    pausedChargeAbilityIds.add(
      gameplay.powerLab.activeLeap.deferredCooldownAbilityId,
    );
  }
  const nextAbilityCooldowns: Record<string, number> = {};
  for (const [id, cd] of Object.entries(gameplay.abilityCooldowns)) {
    const nextCd = cd - cdStep;
    if (nextCd > 0) nextAbilityCooldowns[id] = nextCd;
  }
  const nextAbilityCharges: Record<string, AbilityChargeState> = {};
  for (const [id, ch] of Object.entries(gameplay.abilityCharges)) {
    nextAbilityCharges[id] = pausedChargeAbilityIds.has(id)
      ? ch
      : stepAbilityCharges(ch, cdStep);
  }
  const nextTriggerCooldowns: Record<string, number> = {};
  for (const [id, cd] of Object.entries(gameplay.triggerCooldowns)) {
    const nextCd = cd - dt;
    if (nextCd > 0) nextTriggerCooldowns[id] = nextCd;
  }
  const nextRefundCooldowns: Record<string, number> = {};
  for (const [id, cd] of Object.entries(gameplay.cooldownRefundCooldowns)) {
    const nextCd = cd - dt;
    if (nextCd > 0) nextRefundCooldowns[id] = nextCd;
  }

  const expiredPassiveDefIds = new Set<string>();
  const expiredAuraDefIds = new Set<string>();
  if (expiredCustomPassives.length > 0) {
    const activePassiveDefIds = new Set(
      survivingCustomPassives
        .map((cp) => cp.passive?.id)
        .filter((id): id is string => Boolean(id)),
    );
    const activeAuraDefIds = new Set(
      survivingCustomPassives
        .map((cp) => cp.auraId)
        .filter((id): id is AuraCatalogId => Boolean(id)),
    );
    for (const expired of expiredCustomPassives) {
      if (expired.passive && !activePassiveDefIds.has(expired.passive.id)) {
        expiredPassiveDefIds.add(expired.passive.id);
      }
      if (expired.auraId && !activeAuraDefIds.has(expired.auraId)) {
        expiredAuraDefIds.add(expired.auraId);
      }
    }
  }
  const finalActiveAuras =
    expiredAuraDefIds.size > 0
      ? nextActiveAuras.filter((a) => !expiredAuraDefIds.has(a.definitionId))
      : nextActiveAuras;
  const finalPassives =
    expiredPassiveDefIds.size > 0
      ? gameplay.passives.filter((p) => !expiredPassiveDefIds.has(p.id))
      : gameplay.passives;

  const enemiesUnchanged =
    workingEnemies === gameplay.enemies &&
    nextEnemies.length === workingEnemies.length &&
    nextEnemies.every((entry, idx) => entry === workingEnemies[idx]);

  let nextGameplay: GameplayState = {
    ...gameplay,
    abilityCharges: nextAbilityCharges,
    abilityCooldowns: nextAbilityCooldowns,
    activeAuras: finalActiveAuras,
    activeCustomPassives: survivingCustomPassives,
    activeEffects,
    affinityPath,
    attackBufferSeconds: nextAttackBuffer,
    attackCooldownSeconds: nextAttackCooldown,
    backpack: nextBackpack,
    boostPickups: remainingBoosts,
    collectedItems,
    combatShards: activeCombatShards,
    comboResetSeconds: nextComboReset,
    comboStep: nextComboStep,
    companions: damageableCompanions.filter(
      (c) => !(c.health <= 0 && c.reviveRemainingSeconds <= 0),
    ),
    cooldownRefundCooldowns: nextRefundCooldowns,
    defeatedEncounterIds,
    discoveredLoreIds,
    dyingEnemies,
    enemies: enemiesUnchanged ? gameplay.enemies : nextEnemies,
    floatingTexts,
    foragePickups: remainingForage,
    ...(droppedGems.length > 0
      ? { gemPickups: [...(gameplay.gemPickups ?? []), ...droppedGems] }
      : {}),
    groundHazards: nextGroundHazards,
    hitStopSeconds,
    itemPickups: remainingItems,
    level: nextLevel,
    levelUpCelebrationSeconds: nextCelebration,
    lootPickups: remainingLootPickups,
    ...(droppedWeapons.length > 0
      ? {
          weaponPickups: [...(gameplay.weaponPickups ?? []), ...droppedWeapons],
        }
      : {}),
    nextEffectId: nextIdRef.value,
    novaBufferSeconds: nextNovaBuffer,
    novaCooldownSeconds: nextNovaCooldown,
    passives: finalPassives,
    pendingEvolutionChoice,
    pendingMeleeStrikes: nextPendingMelee,
    pendingProjectiles: nextPendingProjectiles,
    perfectDodgeCooldownSeconds: perfectDodgeCooldown,
    perfectDodgeEmpowerSeconds: perfectDodgeEmpower,
    playerBarrier,
    playerDefenseState,
    playerHurtDir,
    playerHurtFlashSeconds,
    playerInvulnSeconds: playerInvuln,
    playerProjectiles: nextPlayerProjectiles,
    projectiles: nextProjectiles,
    rangedCooldownSeconds: nextRangedCooldown,
    runStats: {
      bossDefeated,
      enemiesDefeated: gameplay.runStats.enemiesDefeated + dotKills,
      itemsFound,
      loreFound,
    },
    runStatus: bossDefeated ? "victory" : gameplay.runStatus,
    screenShakeIntensity: shake.intensity,
    screenShakeSeconds: shake.seconds,
    stats: currentStats,
    toast,
    triggerCooldowns: nextTriggerCooldowns,
    unlockedAbilities,
    unspentStatPoints: nextUnspent,
    xp: nextXp,
    xpToNextLevel: nextXpThreshold,
  };

  for (const fx of pendingItemEffects) {
    nextGameplay = applyItemPickupEffects(nextGameplay, fx);
  }
  if (pendingDirectEvolution) {
    const evoRes = selectEvolutionChoice(
      nextGameplay,
      pendingDirectEvolution.affinity,
      pendingDirectEvolution.point,
    );
    nextGameplay = evoRes.gameplay;
    playerHealAmount += evoRes.healAmount;
  }

  for (const cp of pendingCustomPassives) {
    nextGameplay = grantCustomPassive(nextGameplay, cp);
  }

  if (
    nextGameplay.level !== gameplay.level &&
    ((nextGameplay.activeCustomPassives?.length ?? 0) > 0 ||
      Boolean(nextGameplay.chosenCustomEvolutionId))
  ) {
    nextGameplay = {
      ...nextGameplay,
      stats: recomputeGameplayStats(nextGameplay),
    };
  }

  for (const unlock of pendingAbilityUnlocks) {
    const targetSlot = pickUnlockHotbarSlot(
      nextGameplay,
      unlock.ability.id,
      unlock.preferredSlot,
    );
    nextGameplay = setEquippedAbilityAtSlot(
      nextGameplay,
      targetSlot,
      unlock.ability,
    );
  }

  for (const strike of readyFlurry) {
    if (!isRunControllable(nextGameplay.runStatus)) break;
    const flurryModifiers: MeleeModifier[] = [
      { kind: "weapon", weaponKind: strike.spec.weaponKind },
      ...strike.spec.statusEffects.map(
        (effect): MeleeModifier => ({ effect, kind: "status" }),
      ),
      { count: 1, kind: "multi-strike", pattern: "cone" },
    ];
    const flurryRes = triggerBasicAttack(
      nextGameplay,
      playerPos,
      strike.aimDir,
      resolveCollision,
      {
        chargeRatio: strike.chargeRatio,
        extraModifiers: flurryModifiers,
        ignoreCooldown: true,
        rng,
        walls: world?.walls,
      },
    );
    nextGameplay = flurryRes.gameplay;
    playerHealAmount += flurryRes.playerHealAmount;
    events.push(...flurryRes.events);
  }

  let lungeDirection: GridPoint | undefined;
  let lungeDistance: number | undefined;

  // Consume buffered basic attack on the exact first frame cooldown clears!
  if (
    !playerIsDodging &&
    isRunControllable(nextGameplay.runStatus) &&
    nextAttackCooldown <= 0 &&
    nextAttackBuffer > 0
  ) {
    const queuedChargeRatio = nextGameplay.bufferedAttackChargeRatio ?? 0;
    const queued = triggerBasicAttack(
      nextGameplay,
      playerPos,
      nextGameplay.bufferedAttackAim,
      resolveCollision,
      queuedChargeRatio > 0
        ? { chargeRatio: queuedChargeRatio, rng, walls: world?.walls }
        : { rng, walls: world?.walls },
    );
    nextGameplay = queued.gameplay;
    playerHealAmount += queued.playerHealAmount;
    events.push(...queued.events);
    lungeDirection = queued.lungeDirection;
    lungeDistance = queued.lungeDistance;
  }

  // Fire passive artifact triggers for periodic, on-hurt, on-kill, on-hit, on-crit, on-detonate, and on-perfect-dodge
  if (
    nextGameplay.passiveTriggers.length > 0 &&
    nextGameplay.runStatus !== "dead"
  ) {
    const conditions: TriggerCondition[] = ["periodic"];
    if (events.includes("player-hurt")) conditions.push("on-hurt");
    if (events.includes("enemy-killed")) conditions.push("on-kill");
    if (events.includes("enemy-hit")) conditions.push("on-hit");
    if (events.includes("crit")) conditions.push("on-crit");
    if (events.includes("mark-detonated")) conditions.push("on-detonate");
    if (events.includes("player-dodged")) conditions.push("on-perfect-dodge");
    for (const cond of conditions) {
      const proc = firePassiveTriggers(
        nextGameplay,
        cond,
        playerPos,
        { x: 1, y: 0 },
        resolveCollision,
        rng,
      );
      nextGameplay = proc.gameplay;
      playerHealAmount += proc.playerHealAmount;
      events.push(...proc.events);
    }
  }

  let stepDomainEvents: WanderersDomainEvent[] | undefined;
  let playerPositionOverride: GridPoint | undefined;
  let playerPositionOverrideIgnoresInterior = false;
  if (nextGameplay.powerLab || powerLabHits.length > 0) {
    const labTick = stepPowerLabTick(
      nextGameplay,
      {
        ...(fieldShots.runtime ??
          nextGameplay.powerLab ??
          createInitialPowerLabRuntime()),
        companionRelationState:
          relations?.state ?? nextGameplay.powerLab?.companionRelationState,
        projectileRuntime: shotRuntime,
      },
      powerLabHits,
      dt,
      resolveCollision,
      rng,
      {
        actor,
        fieldEvents: fieldShots.events,
        playerDamageTaken,
        playerHealAmount,
        playerIsDodging,
        playerMoveInput,
        playerPos,
        rangedStep,
        relations,
        sharedBudgets,
        world,
      },
    );
    playerHealAmount += labTick.playerHealAmount ?? 0;
    playerManaRefund +=
      (labTick.playerManaRefund ?? 0) - labTick.channelManaSpent;
    playerPositionOverride = labTick.playerPositionOverride;
    playerPositionOverrideIgnoresInterior = Boolean(
      labTick.playerPositionOverrideIgnoresInterior,
    );
    events.push(...labTick.legacyEvents);
    stepDomainEvents = labTick.domainEvents;

    let labLevel = nextGameplay.level;
    let labXp = nextGameplay.xp;
    let labXpThreshold = nextGameplay.xpToNextLevel;
    let labUnspent = nextGameplay.unspentStatPoints + labTick.alphaBonusPoints;
    let labStats = nextGameplay.stats;
    let labCelebration = nextGameplay.levelUpCelebrationSeconds;
    let labToast = nextGameplay.toast;
    const labFloating = [...labTick.floatingTexts];
    const labEffects = [...labTick.activeEffects];
    const labIdRef = { value: labTick.nextEffectId };

    let labPendingEvo = nextGameplay.pendingEvolutionChoice;
    if (labTick.totalXpAwarded > 0) {
      const xpRes = applyXpGain(
        labLevel,
        labXp,
        labXpThreshold,
        labTick.totalXpAwarded,
        nextGameplay.collectedItems,
        nextGameplay.affinityPath,
        nextGameplay.allocatedStats,
        labUnspent,
        playerPos,
        labFloating,
        labEffects,
        labIdRef,
        events,
        nextGameplay.evolutionTier,
        Boolean(nextGameplay.chosenCustomEvolutionId),
        nextGameplay.activeCustomPassives ?? [],
        getChosenCustomEvolution(nextGameplay),
        nextGameplay.evolutionFormId,
        nextGameplay.evolutionTier2FormId,
        nextGameplay.evolutionTier3FormId,
      );
      labLevel = xpRes.level;
      labXp = xpRes.xp;
      labXpThreshold = xpRes.xpToNextLevel;
      labUnspent = xpRes.unspentStatPoints;
      labStats = xpRes.stats;
      labCelebration = Math.max(labCelebration, xpRes.celebrationSeconds);
      playerHealAmount += xpRes.healAmount;
      if (xpRes.triggeredEvolution) labPendingEvo = true;
      if (xpRes.toast) labToast = xpRes.toast;
    }

    const labSurvivingIds = new Set(labTick.enemies.map((e) => e.id));
    const labDefeatedEncounterIds = [
      ...(nextGameplay.defeatedEncounterIds ?? []),
    ];
    let labBossDefeated = nextGameplay.runStats.bossDefeated;
    for (const prevEnemy of nextGameplay.enemies) {
      if (labSurvivingIds.has(prevEnemy.id)) continue;
      const outcome = recordDefeatedBossOutcome(
        prevEnemy,
        labDefeatedEncounterIds,
        labBossDefeated,
      );
      labBossDefeated = outcome.bossDefeated;
      if (outcome.toast) labToast = outcome.toast;
    }

    const labAbilityCooldowns =
      labTick.completedCooldowns && labTick.completedCooldowns.length > 0
        ? (() => {
            const merged = { ...nextGameplay.abilityCooldowns };
            for (const entry of labTick.completedCooldowns) {
              merged[entry.abilityId] = Math.max(
                merged[entry.abilityId] ?? 0,
                entry.cooldownSeconds,
              );
            }
            return merged;
          })()
        : nextGameplay.abilityCooldowns;

    nextGameplay = {
      ...nextGameplay,
      abilityCooldowns: labAbilityCooldowns,
      activeEffects: labEffects,
      defeatedEncounterIds: labDefeatedEncounterIds,
      dyingEnemies: labTick.dyingEnemies,
      enemies: labTick.enemies,
      floatingTexts: labFloating,
      level: labLevel,
      levelUpCelebrationSeconds: labCelebration,
      nextEffectId: labIdRef.value,
      pendingEvolutionChoice: labPendingEvo,
      pendingProjectiles: labTick.spawnedPendingProjectiles
        ? [
            ...nextGameplay.pendingProjectiles,
            ...labTick.spawnedPendingProjectiles,
          ]
        : nextGameplay.pendingProjectiles,
      playerBarrier:
        (labTick.playerShieldAmount ?? 0) > 0
          ? {
              ...nextGameplay.playerBarrier,
              amount: Math.max(
                nextGameplay.playerBarrier.amount,
                Math.min(
                  nextGameplay.stats.maxHealth,
                  nextGameplay.playerBarrier.amount +
                    (labTick.playerShieldAmount ?? 0),
                ),
              ),
              remainingSeconds: Math.max(
                nextGameplay.playerBarrier.remainingSeconds,
                2.5,
              ),
            }
          : nextGameplay.playerBarrier,
      playerProjectiles: labTick.spawnedProjectiles
        ? [...nextGameplay.playerProjectiles, ...labTick.spawnedProjectiles]
        : nextGameplay.playerProjectiles,
      powerLab: { ...labTick.runtime, pendingCopies: [] },
      projectiles: nextGameplay.projectiles.filter(
        (p) => !labTick.interceptedEnemyProjectileIds?.includes(p.id),
      ),
      runStats: {
        ...nextGameplay.runStats,
        bossDefeated: labBossDefeated,
        enemiesDefeated: nextGameplay.runStats.enemiesDefeated + labTick.kills,
      },
      runStatus: labBossDefeated ? "victory" : nextGameplay.runStatus,
      stats: labStats,
      toast: labToast,
      unspentStatPoints: labUnspent,
      xp: labXp,
      xpToNextLevel: labXpThreshold,
    };

    const nextLeapAfterTick = labTick.runtime.activeLeap;
    const hasUntouchableMoveAfterTick =
      Boolean(nextLeapAfterTick?.active && !nextLeapAfterTick.charging) ||
      Boolean(labTick.runtime.activeBurrow?.active) ||
      Boolean(
        labTick.runtime.activeMovementEffects?.some(
          (fx) =>
            fx.kind === "cyclone" ||
            fx.kind === "flicker-strike" ||
            (fx.kind === "ramming-roll" &&
              (!fx.heldMode || fx.phase === "rolling")),
        ),
      );
    if (hasUntouchableMoveAfterTick) {
      nextGameplay = {
        ...nextGameplay,
        playerInvulnSeconds: Math.max(nextGameplay.playerInvulnSeconds, 0.15),
      };
    }

    const moveEventResult = applyEvolutionMovementEvents(
      nextGameplay,
      labTick.domainEvents,
    );
    nextGameplay = moveEventResult.gameplay;
    events.push(...moveEventResult.events);
  }

  // Contact burn while phasing through enemies in Wisp Walk form
  const wispForm = nextGameplay.powerLab?.movementForm;
  if (
    wispForm &&
    wispForm.transformRemainingSeconds > 0 &&
    wispForm.transformContactBurn &&
    nextGameplay.runStatus !== "dead"
  ) {
    const contactCfg = wispForm.transformContactBurn;
    const hitCooldowns = { ...contactCfg.hitCooldowns };
    const touchPos = playerPositionOverride ?? playerPos;
    const wispEnemies = [...nextGameplay.enemies];
    const wispFloating = [...nextGameplay.floatingTexts];
    const wispEffects = [...nextGameplay.activeEffects];
    const wispDying = [...nextGameplay.dyingEnemies];
    const wispIdRef = { value: nextGameplay.nextEffectId };
    const wispDefeated = [...(nextGameplay.defeatedEncounterIds ?? [])];
    let wispBossDefeated = nextGameplay.runStats.bossDefeated;
    let wispToast = nextGameplay.toast;
    let wispKills = 0;
    let wispXp = 0;
    let wispAlphaPts = 0;
    let touchedAny = false;
    const burnDps = Math.max(
      2,
      Math.round(
        nextGameplay.stats.attackDamage * contactCfg.damagePerSecondRatio,
      ),
    );
    const touchDmg = Math.max(
      1,
      Math.round(nextGameplay.stats.attackDamage * 0.14),
    );
    for (let i = wispEnemies.length - 1; i >= 0; i -= 1) {
      const target = wispEnemies[i];
      if (!target || isBossDormant(target)) continue;
      if ((hitCooldowns[target.id] ?? 0) > 0) continue;
      const arch = ENEMY_ARCHETYPES[target.kind];
      const eRadius = arch.radius * (target.isAlpha ? 1.28 : 1);
      if (
        Math.hypot(
          target.position.x - touchPos.x,
          target.position.y - touchPos.y,
        ) >
        eRadius + 0.95
      ) {
        continue;
      }
      touchedAny = true;
      hitCooldowns[target.id] = contactCfg.cooldownSeconds;
      const dmgRes = damageEnemy(
        target,
        touchDmg,
        "ember",
        nextGameplay.stats,
        normalizeDir({
          x: target.position.x - touchPos.x,
          y: target.position.y - touchPos.y,
        }),
        0.15,
        resolveCollision,
        wispFloating,
        wispIdRef,
        events,
        {
          extraStatuses: [
            {
              durationSeconds: contactCfg.durationSeconds,
              kind: "burn",
              magnitude: burnDps,
            },
          ],
        },
      );
      wispEffects.push({
        affinity: "ember",
        angle: 0,
        color: "#38bdf8",
        durationSeconds: 0.36,
        id: `wisp-burn-${wispIdRef.value}`,
        kind: "hit-spark",
        origin: { ...target.position },
        radius: Math.max(0.85, eRadius * 1.4),
        remainingSeconds: 0.36,
        visualParticleSlot: "evo-bluefire",
        visualSourceKey: "player-ability",
      });
      wispIdRef.value += 1;
      if (dmgRes.enemy) {
        wispEnemies[i] = dmgRes.enemy;
      } else {
        maybeQueueBluefireDeath(target, undefined, bluefireDeaths);
        recordEnemyDeath(
          target,
          normalizeDir({
            x: target.position.x - touchPos.x,
            y: target.position.y - touchPos.y,
          }),
          wispDying,
          wispEffects,
          wispIdRef,
        );
        const outcome = recordDefeatedBossOutcome(
          target,
          wispDefeated,
          wispBossDefeated,
        );
        wispBossDefeated = outcome.bossDefeated;
        if (outcome.toast) wispToast = outcome.toast;
        if (!outcome.alreadyAwardedEncounter) {
          wispXp += dmgRes.xpAwarded;
          wispAlphaPts += dmgRes.alphaBonusPoints;
        }
        wispKills += 1;
        wispEnemies.splice(i, 1);
      }
    }
    if (touchedAny) {
      const nextLab = nextGameplay.powerLab;
      nextGameplay = {
        ...nextGameplay,
        activeEffects: wispEffects,
        defeatedEncounterIds: wispDefeated,
        dyingEnemies: wispDying,
        enemies: wispEnemies,
        floatingTexts: wispFloating,
        nextEffectId: wispIdRef.value,
        powerLab: nextLab
          ? {
              ...nextLab,
              movementForm: {
                ...wispForm,
                transformContactBurn: { ...contactCfg, hitCooldowns },
              },
            }
          : undefined,
        runStats: {
          ...nextGameplay.runStats,
          bossDefeated: wispBossDefeated,
          enemiesDefeated: nextGameplay.runStats.enemiesDefeated + wispKills,
        },
        runStatus: wispBossDefeated ? "victory" : nextGameplay.runStatus,
        toast: wispToast,
        unspentStatPoints: nextGameplay.unspentStatPoints + wispAlphaPts,
        xp: nextGameplay.xp + wispXp,
      };
    }
  }

  // Spread Bluefire Curse infection and raise Burning Skull companions for cursed deaths
  if (bluefireDeaths.length > 0) {
    nextGameplay = resolveBluefireCurseDeaths(
      nextGameplay,
      bluefireDeaths,
      resolveCollision,
      events,
    );
  }

  // Land queued corpse-explosion Royal Mycelium cascades (capped per tick)
  for (const cascade of myceliumCorpseCascades.slice(
    0,
    MAX_MYCELIUM_CASCADES_PER_TICK,
  )) {
    nextGameplay = queueMyceliumCorpseCascade(
      nextGameplay,
      cascade.position,
      cascade.generations,
      cascade.spreadRadius,
      cascade.powerMultiplier,
    );
  }

  // Land queued evolution skill steps before refunds, so their hits and kills count
  let resetDodgeCooldown = false;
  if (nextGameplay.runStatus !== "dead") {
    const isMovementDashing =
      playerIsDodging ||
      (nextGameplay.powerLab?.movementForm.transformRemainingSeconds ?? 0) >
        0 ||
      Boolean(playerPositionOverride);
    if (playerPositionOverride) {
      const warpPylons = detonateFrostPylonsAlongDash(
        nextGameplay,
        playerPos,
        playerPositionOverride,
      );
      if (warpPylons.detonatedCount > 0) {
        nextGameplay = warpPylons.gameplay;
        resetDodgeCooldown = true;
      }
    }
    const evolutionStep = stepEvolutionRuntime(
      nextGameplay,
      dt,
      playerPositionOverride ?? playerPos,
      (state, effect, origin, aim) =>
        executeAbilityEffect(state, effect, origin, aim, resolveCollision, rng),
      resolveCollision,
      isMovementDashing,
    );
    nextGameplay = evolutionStep.gameplay;
    playerHealAmount += evolutionStep.heal;
    events.push(...evolutionStep.events);
    if (evolutionStep.playerPositionOverride && !playerPositionOverride) {
      playerPositionOverride = evolutionStep.playerPositionOverride;
    }
    if (evolutionStep.resetDodgeCooldown) {
      resetDodgeCooldown = true;
    }
  }

  // Advance Rune Citadel fortresses and refresh barrier whenever the player crosses in or out
  const liveCitadels = nextGameplay.evolutionRuntime?.citadels;
  if (
    liveCitadels &&
    liveCitadels.length > 0 &&
    nextGameplay.runStatus !== "dead"
  ) {
    const citadelStep = stepRuneCitadels(
      liveCitadels,
      dt,
      playerPos,
      nextGameplay.playerBarrier,
      blockedCitadelIds,
    );
    const nextCitadelRuntime = nextGameplay.evolutionRuntime;
    let nextFloating = nextGameplay.floatingTexts;
    const refreshIdRef = { value: nextGameplay.nextEffectId };
    if (citadelStep.refreshedBarrierToast) {
      nextFloating = [...nextGameplay.floatingTexts];
      pushFloatingText(
        nextFloating,
        refreshIdRef,
        playerPos,
        "BARRIER!",
        "#fde68a",
      );
      events.push("evo-citadel-ward");
    }
    nextGameplay = {
      ...nextGameplay,
      evolutionRuntime: nextCitadelRuntime
        ? { ...nextCitadelRuntime, citadels: citadelStep.citadels }
        : undefined,
      floatingTexts: nextFloating,
      ...(citadelStep.refreshedBarrierToast
        ? { nextEffectId: refreshIdRef.value }
        : {}),
      playerBarrier: citadelStep.playerBarrier,
    };
  }

  // Advance invulnerable obelisk shell from Obelisk Drop; shatter into a heavy shield when complete
  const activeObeliskForm = nextGameplay.evolutionRuntime?.obeliskForm;
  if (activeObeliskForm && nextGameplay.runStatus !== "dead") {
    const obeliskStep = stepObeliskForm(
      activeObeliskForm,
      dt,
      nextGameplay.playerBarrier,
    );
    const nextObeliskRuntime = nextGameplay.evolutionRuntime;
    let nextEffects = nextGameplay.activeEffects;
    let nextFloating = nextGameplay.floatingTexts;
    const fxIdRef = { value: nextGameplay.nextEffectId };
    let nextShakeIntensity = nextGameplay.screenShakeIntensity;
    let nextShakeSeconds = nextGameplay.screenShakeSeconds;
    let nextInvuln = nextGameplay.playerInvulnSeconds;

    if (obeliskStep.obeliskForm) {
      nextInvuln = Math.max(nextInvuln, 0.08);
      if (!playerPositionOverride) {
        playerPositionOverride = { ...obeliskStep.obeliskForm.position };
      }
    } else if (obeliskStep.shatteredAt) {
      nextEffects = [
        ...nextEffects,
        {
          affinity: "verdant",
          angle: 0,
          color: "#f59e0b",
          durationSeconds: 0.52,
          id: `obelisk-shatter-${fxIdRef.value}`,
          kind: "nova",
          origin: { ...obeliskStep.shatteredAt },
          radius: 4.2,
          remainingSeconds: 0.52,
          visualParticleSlot: "evo-obelisk-shatter",
          visualSourceKey: "player-ability",
        },
      ];
      fxIdRef.value += 1;
      nextFloating = [...nextFloating];
      pushFloatingText(
        nextFloating,
        fxIdRef,
        obeliskStep.shatteredAt,
        "SHIELDED!",
        "#fde68a",
        "heavy",
      );
      events.push("evo-obelisk-shatter");
      nextShakeIntensity = Math.max(nextShakeIntensity, 0.42);
      nextShakeSeconds = Math.max(nextShakeSeconds, 0.18);
    }

    nextGameplay = {
      ...nextGameplay,
      activeEffects: nextEffects,
      evolutionRuntime: nextObeliskRuntime
        ? { ...nextObeliskRuntime, obeliskForm: obeliskStep.obeliskForm }
        : undefined,
      floatingTexts: nextFloating,
      nextEffectId: fxIdRef.value,
      playerBarrier: obeliskStep.playerBarrier,
      playerInvulnSeconds: nextInvuln,
      screenShakeIntensity: nextShakeIntensity,
      screenShakeSeconds: nextShakeSeconds,
    };
  }

  // Apply event-driven cooldown & charge-refund loops
  if (
    nextGameplay.cooldownRefundRules.length > 0 &&
    nextGameplay.runStatus !== "dead"
  ) {
    const refundEvents: CooldownRefundEvent[] = [];
    if (events.includes("enemy-hit")) refundEvents.push("on-hit");
    if (events.includes("crit")) refundEvents.push("on-crit");
    if (events.includes("enemy-killed")) refundEvents.push("on-kill");
    if (events.includes("player-dodged")) refundEvents.push("on-perfect-dodge");
    if (events.includes("mark-detonated")) refundEvents.push("on-detonate");
    for (const ev of refundEvents) {
      nextGameplay = applyCooldownRefundsForEvent(nextGameplay, ev);
    }
  }

  // Briar Guillotine passive: nearby enemy deaths refresh Space movement cooldown
  if (nextGameplay.runStatus !== "dead") {
    nextGameplay = applyBriarGuillotineNearbyKillRefresh(
      gameplay.enemies,
      nextGameplay,
      playerPos,
    );
  }

  if (
    !playerPositionOverride &&
    (bossPlayerPullX !== 0 || bossPlayerPullY !== 0)
  ) {
    playerPositionOverride = resolveCollision({
      x: playerPos.x + bossPlayerPullX,
      y: playerPos.y + bossPlayerPullY,
    });
  }

  const visibleBoss = getVisibleBoss(nextGameplay, playerPos);
  if (nextGameplay.activeBossName !== visibleBoss?.name) {
    nextGameplay = {
      ...nextGameplay,
      activeBossName: visibleBoss?.name,
    };
  }

  if (nextGameplay.npcs && nextGameplay.npcs.length > 0) {
    const steppedNpcs = stepNpcs(nextGameplay.npcs, dt, playerPos);
    if (steppedNpcs !== nextGameplay.npcs) {
      nextGameplay = {
        ...nextGameplay,
        npcs: steppedNpcs,
      };
    }
  }

  const activeBossIntro = findActiveBossIntro(nextGameplay, playerPos);
  if (activeBossIntro) {
    // Protect players from stray enemy/hazard hits while their screen & controls
    // are locked inside the boss entrance cutscene.
    playerDamageTaken = 0;
  }

  if (
    nextGameplay.pendingEvolutionChoice ||
    (nextGameplay.evolutionGemPickups?.length ?? 0) > 0
  ) {
    nextGameplay = ensureEvolutionGemOrbsSpawned(
      nextGameplay,
      playerPos,
      resolveCollision,
    );
  }

  // Let rolling Crag Roll ram and launch magma boulders like bowling balls!
  for (const fx of nextGameplay.powerLab?.activeMovementEffects ?? []) {
    if (
      fx.kind !== "ramming-roll" ||
      !fx.heldMode ||
      fx.phase !== "rolling" ||
      fx.visualTheme !== "crag"
    ) {
      continue;
    }
    const shoved = pushBouldersWithCragRoll(
      nextGameplay.playerProjectiles,
      fx.position,
      fx.maxRadius,
      Math.max(13, fx.speed * 1.15),
      fx.dir,
    );
    if (shoved.clacks.length > 0) {
      const clackEffects = shoved.clacks.map((pt, idx) => ({
        affinity: "verdant" as const,
        angle: 0,
        color: "#fbbf24",
        durationSeconds: 0.28,
        id: `billiard-clack-${nextGameplay.nextEffectId + idx}`,
        kind: "nova" as const,
        origin: { ...pt },
        radius: 1.7,
        remainingSeconds: 0.28,
      }));
      nextGameplay = {
        ...nextGameplay,
        activeEffects: [...nextGameplay.activeEffects, ...clackEffects],
        nextEffectId: nextGameplay.nextEffectId + clackEffects.length,
        playerProjectiles: shoved.projectiles,
        screenShakeIntensity: Math.max(nextGameplay.screenShakeIntensity, 6.5),
        screenShakeSeconds: Math.max(nextGameplay.screenShakeSeconds, 0.16),
      };
      events.push("evo-boulder-clack");
    }
  }

  if (nextGameplay.playerProjectiles.some((proj) => proj.isStationaryBoulder)) {
    let movedAny = false;
    const pushedEnemies = nextGameplay.enemies.map((enemy) => {
      const enemyRadius =
        ENEMY_ARCHETYPES[enemy.kind].radius * (enemy.isAlpha ? 1.28 : 1);
      const pushedPos = resolveBoulderBarrierCollision(
        enemy.position,
        enemyRadius,
        nextGameplay.playerProjectiles,
      );
      if (pushedPos === enemy.position) return enemy;
      const nextPos = world
        ? world.resolveCollision(pushedPos)
        : resolveCollision(pushedPos);
      movedAny = true;
      return { ...enemy, position: nextPos };
    });
    if (movedAny) {
      nextGameplay = { ...nextGameplay, enemies: pushedEnemies };
    }
  }

  return {
    domainEvents: stepDomainEvents,
    enemyActions,
    events,
    gameplay: nextGameplay,
    lungeDirection,
    lungeDistance,
    playerDamageTaken,
    playerHealAmount,
    playerManaRefund,
    playerPositionOverride: activeBossIntro
      ? undefined
      : playerPositionOverride,
    playerPositionOverrideIgnoresInterior:
      !activeBossIntro && playerPositionOverrideIgnoresInterior,
    ...(resetDodgeCooldown ? { resetDodgeCooldown: true } : {}),
  };
}

/**
 * Moves a ground zone that follows the player or drifts on its own, and
 * optionally decelerates and shrinks it over its lifetime.
 * @param hazard - Zone before this tick
 * @param playerPos - Current player position
 * @param dt - Elapsed seconds
 * @param remainingSeconds - Remaining lifetime after this tick
 * @returns The same zone when it is stationary and fixed-size, otherwise an updated copy
 */
function moveGroundHazard(
  hazard: GroundHazard,
  playerPos: GridPoint,
  dt: number,
  remainingSeconds: number,
): GroundHazard {
  const duration = Math.max(0.001, hazard.durationSeconds);
  const progress = Math.max(0, Math.min(1, 1 - remainingSeconds / duration));
  const radiusT =
    hazard.radiusEase === "rapid-grow" ? 1 - (1 - progress) ** 3 : progress;
  const nextRadius =
    hazard.endRadiusRatio !== undefined && hazard.startRadius !== undefined
      ? hazard.startRadius * (1 + (hazard.endRadiusRatio - 1) * radiusT)
      : hazard.radius;
  if (hazard.followPlayer) {
    return { ...hazard, position: { ...playerPos }, radius: nextRadius };
  }
  if (!hazard.velocity) {
    return nextRadius === hazard.radius
      ? hazard
      : { ...hazard, radius: nextRadius };
  }
  const speedScale = hazard.driftDecelerates ? (1 - progress) ** 2 : 1;
  return {
    ...hazard,
    position: {
      x: hazard.position.x + hazard.velocity.x * speedScale * dt,
      y: hazard.position.y + hazard.velocity.y * speedScale * dt,
    },
    radius: nextRadius,
  };
}

/** Health ratio under which an enemy counts as wounded. */
const WOUNDED_HEALTH_RATIO = 1 / 3;

/** Seconds between continual mycelium infection damage ticks. */
const MYCELIUM_TICK_INTERVAL_SECONDS = 0.5;
/** Seconds between attempts by an infected host to spread to a nearby neighbor. */
const MYCELIUM_SPREAD_INTERVAL_SECONDS = 0.85;
/** Maximum neighboring enemies infected by a single Bluefire Curse death. */
const BLUEFIRE_DEATH_SPREAD_TARGETS = 3;

interface BluefireDeathEvent {
  curse: BluefireCurseConfig | BluefireCurseState;
  position: GridPoint;
  sourceId: string;
}

/**
 * Records a cursed enemy death so Bluefire Curse spreads to nearby enemies and
 * raises a temporary burning skull companion.
 */
function maybeQueueBluefireDeath(
  enemy: EnemyInstance,
  fallbackCurse: BluefireCurseConfig | undefined,
  queue: BluefireDeathEvent[],
): void {
  const curse = enemy.bluefireCurse ?? fallbackCurse;
  if (!curse) return;
  queue.push({
    curse,
    position: { ...enemy.position },
    sourceId: enemy.id,
  });
}

/**
 * Applies or refreshes a contagious Bluefire Curse on an enemy without
 * weakening an existing stronger curse, and ensures the enemy is burning.
 * @param enemy - Target enemy
 * @param config - Bluefire Curse configuration
 * @returns Enemy with updated `bluefireCurse` and `burn` timers
 */
function applyBluefireCurse(
  enemy: EnemyInstance,
  config: BluefireCurseConfig | BluefireCurseState,
): EnemyInstance {
  const prev = enemy.bluefireCurse;
  const incomingGen =
    "generationsRemaining" in config
      ? config.generationsRemaining
      : config.generations;
  const incomingSeconds =
    "remainingSeconds" in config ? config.remainingSeconds : config.seconds;
  return {
    ...enemy,
    bluefireCurse: {
      damagePerSecond: Math.max(
        prev?.damagePerSecond ?? 0,
        config.damagePerSecond,
      ),
      generationsRemaining: Math.max(
        prev?.generationsRemaining ?? 0,
        incomingGen,
      ),
      maxSkulls: Math.max(prev?.maxSkulls ?? 0, config.maxSkulls),
      remainingSeconds: Math.max(prev?.remainingSeconds ?? 0, incomingSeconds),
      skullBoltDamage: Math.max(
        prev?.skullBoltDamage ?? 0,
        config.skullBoltDamage,
      ),
      skullLifetimeSeconds: Math.max(
        prev?.skullLifetimeSeconds ?? 0,
        config.skullLifetimeSeconds,
      ),
      spreadRadius: Math.max(prev?.spreadRadius ?? 0, config.spreadRadius),
      tickAccumulator: prev?.tickAccumulator ?? 0,
    },
    burnDamagePerSecond: Math.max(
      enemy.burnDamagePerSecond,
      config.damagePerSecond,
    ),
    burnRemainingSeconds: Math.max(enemy.burnRemainingSeconds, incomingSeconds),
  };
}

/**
 * Resolves all cursed deaths for this tick: spreads the Bluefire Curse like an
 * infection to nearby living enemies and raises floating burning skull companions
 * that follow the Cinder Witchking and fire blue fire bolts.
 * @param state - Current gameplay state
 * @param deaths - Collected cursed enemy deaths
 * @param resolveCollision - World collision clamp for spawned skulls
 * @param events - Sound event sink
 * @returns Updated gameplay state with spread curses and raised burning skulls
 */
function resolveBluefireCurseDeaths(
  state: GameplayState,
  deaths: readonly BluefireDeathEvent[],
  resolveCollision: (point: GridPoint) => GridPoint,
  events: GameplayEvent[],
): GameplayState {
  if (deaths.length === 0) return state;
  const nextEnemies = [...state.enemies];
  const nextEffects = [...state.activeEffects];
  let nextEffectId = state.nextEffectId;
  const existingOthers = state.companions.filter(
    (c) => c.archetypeId !== "bluefire-skull",
  );
  const existingSkulls = state.companions.filter(
    (c) => c.archetypeId === "bluefire-skull",
  );
  const spawnedSkulls: CompanionInstance[] = [];
  const skullVisualSet = getEvolutionCompanionVisualSet("bluefire-skull");
  let maxSkullsCap = 6;

  for (const death of deaths) {
    const curse = death.curse;
    maxSkullsCap = Math.max(maxSkullsCap, curse.maxSkulls);
    const gen =
      "generationsRemaining" in curse
        ? curse.generationsRemaining
        : curse.generations;

    // 1. Spread Bluefire Curse infection to nearest living neighbors on kill
    if (gen > 0) {
      const candidates: Array<{ dist: number; index: number }> = [];
      for (let i = 0; i < nextEnemies.length; i += 1) {
        const target = nextEnemies[i];
        if (!target || target.id === death.sourceId || target.health <= 0) {
          continue;
        }
        if (target.bluefireCurse && target.bluefireCurse.remainingSeconds > 2) {
          continue;
        }
        const dist = Math.hypot(
          target.position.x - death.position.x,
          target.position.y - death.position.y,
        );
        if (dist <= curse.spreadRadius) {
          candidates.push({ dist, index: i });
        }
      }
      candidates.sort((a, b) => a.dist - b.dist);
      for (const pick of candidates.slice(0, BLUEFIRE_DEATH_SPREAD_TARGETS)) {
        const target = nextEnemies[pick.index];
        if (!target) continue;
        nextEnemies[pick.index] = applyBluefireCurse(target, {
          damagePerSecond: curse.damagePerSecond,
          generations: gen - 1,
          maxSkulls: curse.maxSkulls,
          seconds: 5,
          skullBoltDamage: curse.skullBoltDamage,
          skullLifetimeSeconds: curse.skullLifetimeSeconds,
          spreadRadius: curse.spreadRadius,
        });
        nextEffects.push({
          affinity: "ember",
          angle: Math.atan2(
            target.position.y - death.position.y,
            target.position.x - death.position.x,
          ),
          color: "#38bdf8",
          durationSeconds: 0.56,
          id: `bluefire-spread-${nextEffectId}`,
          kind: "nova",
          origin: { ...target.position },
          radius: 1.25,
          remainingSeconds: 0.56,
          visualParticleSlot: "evo-bluefire",
          visualSourceKey: "player-ability",
        });
        nextEffectId += 1;
      }
    }

    // 2. Raise a floating burning skull companion at the fallen enemy's spot
    const spawnPos = resolveCollision({ ...death.position });
    const skullHealth = Math.max(30, Math.round(state.stats.maxHealth * 0.28));
    const burnMagnitude = Math.max(2, Math.round(curse.skullBoltDamage * 0.45));
    spawnedSkulls.push({
      accentColor: "#0ea5e9",
      affinity: "ember",
      archetypeId: "bluefire-skull",
      attackCooldownRemaining: 0.25,
      attackFlashSeconds: 0,
      attackStyle: "ranged-bolt",
      bodyColor: "#38bdf8",
      buffs: [],
      combatRole: "ranged",
      dismissOnDeath: true,
      facing: 1,
      health: skullHealth,
      id: `comp-bluefire-skull-${nextEffectId}`,
      isTemporary: true,
      maxLifetimeSeconds: curse.skullLifetimeSeconds,
      name: "Bluefire Skull",
      ownerPlayerId: "player",
      position: spawnPos,
      radius: 0.44,
      rangedModifiers: [],
      remainingLifetimeSeconds: curse.skullLifetimeSeconds,
      reviveRemainingSeconds: 0,
      slotIndex: existingSkulls.length + spawnedSkulls.length,
      stats: {
        aggroRadius: 11,
        attackCooldownSeconds: 0.95,
        attackDamage: curse.skullBoltDamage,
        attackRange: 8.5,
        critChance: 0.08,
        critMultiplier: 1.5,
        knockbackDistance: 0.2,
        maxHealth: skullHealth,
        moveSpeed: 6.4,
        reviveSeconds: 0,
      },
      statusEffects: [
        {
          durationSeconds: 3,
          kind: "burn",
          magnitude: burnMagnitude,
        },
      ],
      ...(skullVisualSet ? { visualSet: skullVisualSet } : {}),
    });
    nextEffectId += 1;
    nextEffects.push({
      affinity: "ember",
      angle: 0,
      color: "#38bdf8",
      durationSeconds: 0.52,
      id: `bluefire-skull-rise-${nextEffectId}`,
      kind: "nova",
      origin: { ...spawnPos },
      radius: 1.35,
      remainingSeconds: 0.52,
      visualParticleSlot: "evo-bluefire",
      visualSourceKey: "player-ability",
    });
    nextEffectId += 1;
    events.push("evo-curse");
  }

  const cappedSkulls = [...existingSkulls, ...spawnedSkulls].slice(
    -maxSkullsCap,
  );
  const reindexedCompanions = [...existingOthers, ...cappedSkulls].map(
    (comp, idx) => ({ ...comp, slotIndex: idx }),
  );
  return {
    ...state,
    activeEffects: nextEffects,
    companions: reindexedCompanions,
    enemies: nextEnemies,
    nextEffectId,
  };
}

/**
 * Applies or refreshes a contagious mycelium infection on an enemy without
 * weakening an existing stronger infection.
 * @param enemy - Target enemy
 * @param config - Infection payload from a burst, court, or neighboring host
 * @returns Enemy with updated `myceliumInfection`
 */
function applyMyceliumInfection(
  enemy: EnemyInstance,
  config: {
    cascadePower?: number;
    damagePerSecond: number;
    generations: number;
    seconds: number;
    spreadRadius: number;
  },
): EnemyInstance {
  const prev = enemy.myceliumInfection;
  const incomingPower = config.cascadePower ?? 1;
  return {
    ...enemy,
    myceliumInfection: {
      cascadePower: Math.max(prev?.cascadePower ?? 0, incomingPower),
      damagePerSecond: Math.max(
        prev?.damagePerSecond ?? 0,
        config.damagePerSecond,
      ),
      generationsRemaining: Math.max(
        prev?.generationsRemaining ?? 0,
        config.generations,
      ),
      remainingSeconds: Math.max(prev?.remainingSeconds ?? 0, config.seconds),
      spreadCooldownSeconds: prev
        ? Math.min(prev.spreadCooldownSeconds, MYCELIUM_SPREAD_INTERVAL_SECONDS)
        : MYCELIUM_SPREAD_INTERVAL_SECONDS,
      spreadRadius: Math.max(prev?.spreadRadius ?? 0, config.spreadRadius),
      tickAccumulator: prev?.tickAccumulator ?? 0,
    },
  };
}

/**
 * Checks a burst's bonus condition and spends the status it asks for.
 * @param enemy - Enemy about to be hit
 * @param versus - Required state and its multiplier
 * @returns Enemy to damage and the multiplier to apply
 */
function applyBurstVersus(
  enemy: EnemyInstance,
  versus: EvolutionVersus,
): { enemy: EnemyInstance; multiplier: number } {
  const active = {
    burn: enemy.burnRemainingSeconds > 0,
    chill: enemy.chillRemainingSeconds > 0,
    poison: enemy.poisonRemainingSeconds > 0,
    wounded: enemy.health <= enemy.maxHealth * WOUNDED_HEALTH_RATIO,
  }[versus.state];
  if (!active) return { enemy, multiplier: 1 };
  if (!versus.consume) return { enemy, multiplier: versus.multiplier };
  return {
    enemy: {
      ...enemy,
      burnRemainingSeconds:
        versus.state === "burn" ? 0 : enemy.burnRemainingSeconds,
      chillRemainingSeconds:
        versus.state === "chill" ? 0 : enemy.chillRemainingSeconds,
      poisonRemainingSeconds:
        versus.state === "poison" ? 0 : enemy.poisonRemainingSeconds,
    },
    multiplier: versus.multiplier,
  };
}

/**
 * Executes a single `AbilityEffect` payload (shared by slotted active abilities
 * and passive event triggers).
/**
 * Applies a single targeted ability burst onto one specific enemy (reusing full
 * XP, death, floating-text, and status handling from `executeAbilityEffect`).
 * @param gameplay - Current gameplay state
 * @param targetEnemyId - Locked enemy ID to strike
 * @param origin - Attack origin position
 * @param damageScale - Attack damage multiplier
 * @param color - Burst accent color
 * @param resolveCollision - World collision clamp
 * @param options - Optional knockback, visual slot, and status effect
 * @returns Updated gameplay state, events, and heal delta
 */
export function executeTargetedAbilityStrike(
  gameplay: GameplayState,
  targetEnemyId: string,
  origin: GridPoint,
  damageScale: number,
  color: string,
  resolveCollision: (point: GridPoint) => GridPoint,
  options?: {
    knockbackDist?: number;
    statusEffect?: MeleeStatusApplication;
    visualSlot?: string;
  },
): {
  events: GameplayEvent[];
  gameplay: GameplayState;
  playerHealAmount: number;
} {
  return executeAbilityEffect(
    gameplay,
    {
      color,
      damageScale,
      kind: "aoe-burst",
      knockbackDist: options?.knockbackDist ?? 0.25,
      radius: 1.15,
      statusEffect: options?.statusEffect,
      targetEnemyId,
      visualSlot: options?.visualSlot,
    },
    origin,
    { x: 1, y: 0 },
    resolveCollision,
  );
}

/**
 * Resolves a single `AbilityEffect` against the live gameplay state.
 */
function executeAbilityEffect(
  gameplay: GameplayState,
  effect: AbilityEffect,
  playerPos: GridPoint,
  aimDir: GridPoint,
  resolveCollision: (point: GridPoint) => GridPoint,
  rng: () => number = Math.random,
): {
  events: GameplayEvent[];
  gameplay: GameplayState;
  playerHealAmount: number;
} {
  const nextIdRef = { value: gameplay.nextEffectId };
  const events: GameplayEvent[] = [];

  switch (effect.kind) {
    case "barrier": {
      const scaledBarrier = computeDefenseScaledBarrier(
        effect.amount,
        gameplay.stats,
      );
      return {
        events,
        gameplay: {
          ...gameplay,
          playerBarrier: {
            amount: Math.max(gameplay.playerBarrier.amount, scaledBarrier),
            remainingSeconds: Math.max(
              gameplay.playerBarrier.remainingSeconds,
              effect.durationSeconds,
            ),
            thornsDamage: Math.max(
              gameplay.playerBarrier.thornsDamage,
              effect.thornsDamage ?? 0,
            ),
          },
        },
        playerHealAmount: 0,
      };
    }
    case "ground-zone": {
      let zoneParticleSlot: string | undefined;
      if (effect.zoneKind === "poison") {
        zoneParticleSlot = "verdant-zone";
      } else if (effect.zoneKind === "web") {
        zoneParticleSlot = "frost-zone";
      }
      if (effect.visualSlot) zoneParticleSlot = effect.visualSlot;
      const hazard: GroundHazard = {
        ...(effect.burnRadiusMultiplier !== undefined
          ? { burnRadiusMultiplier: effect.burnRadiusMultiplier }
          : {}),
        color: effect.color,
        damagePerTick: effect.damagePerTick,
        driftDecelerates: effect.driftDecelerates,
        durationSeconds: effect.durationSeconds,
        endRadiusRatio: effect.endRadiusRatio,
        followPlayer: effect.followPlayer,
        id: `hazard-${nextIdRef.value}`,
        kind: effect.zoneKind,
        ...(effect.myceliumInfect
          ? { myceliumInfect: effect.myceliumInfect }
          : {}),
        originPosition: { ...playerPos },
        position: { ...playerPos },
        pullPerTick: effect.pullPerTick,
        radius: effect.radius,
        ...(effect.radiusEase ? { radiusEase: effect.radiusEase } : {}),
        remainingSeconds: effect.durationSeconds,
        ...(effect.ringEchoCount !== undefined
          ? { ringEchoCount: effect.ringEchoCount }
          : {}),
        ...(effect.scorchTrail ? { scorchTrail: effect.scorchTrail } : {}),
        startRadius:
          effect.endRadiusRatio !== undefined ? effect.radius : undefined,
        statusEffect: effect.statusEffect,
        tickAccumulator: effect.tickIntervalSeconds,
        tickIntervalSeconds: effect.tickIntervalSeconds,
        velocity: effect.velocity,
        ...(zoneParticleSlot
          ? {
              visualParticleSlot: zoneParticleSlot,
              visualSourceKey: "player-ability",
            }
          : {}),
      };
      nextIdRef.value += 1;
      // Teammates see bursts but not ground zones, so evolution zones open with one.
      const opening: ActiveAttackEffect[] = effect.visualSlot
        ? [
            {
              affinity: gameplay.affinityPath,
              angle: 0,
              color: effect.color,
              durationSeconds: 0.45,
              id: `zone-open-${nextIdRef.value++}`,
              kind: "nova",
              origin: { ...playerPos },
              radius: effect.radius,
              remainingSeconds: 0.45,
              visualParticleSlot: effect.visualSlot,
              visualSourceKey: "player-ability",
            },
          ]
        : [];
      return {
        events,
        gameplay: {
          ...gameplay,
          activeEffects: [...gameplay.activeEffects, ...opening],
          groundHazards: [...gameplay.groundHazards, hazard],
          nextEffectId: nextIdRef.value,
        },
        playerHealAmount: 0,
      };
    }
    case "summon-companion": {
      // Never stack capacity modifiers globally on repeated casts: capacity is derived from
      // persistent companionModifiers + equipped hotbar abilities. Non-capacity modifiers apply
      // strictly to the newly summoned companion instance.
      const personalMods = (effect.modifiers ?? []).filter(
        (m) => m.kind !== "capacity",
      );
      return {
        events,
        gameplay: summonCompanion(gameplay, effect.archetypeId, playerPos, {
          formation: effect.formation,
          personalModifiers: personalMods.length > 0 ? personalMods : undefined,
          relations: effect.relations,
          resolveCollision,
          statuses: effect.statuses,
        }),
        playerHealAmount: 0,
      };
    }
    case "buff-companions": {
      return {
        events,
        gameplay: infuseCompanions(
          gameplay,
          effect.buff,
          effect.infuseStatuses,
        ),
        playerHealAmount: 0,
      };
    }
    case "command-companions": {
      return {
        events,
        gameplay: commandCompanions(gameplay, playerPos, aimDir, {
          color: effect.color,
          focusRadius: effect.focusRadius,
          hasteSeconds: effect.hasteSeconds,
          markKind: effect.markKind,
        }),
        playerHealAmount: 0,
      };
    }
    case "rally-companions": {
      return {
        events,
        gameplay: rallyCompanions(gameplay, playerPos, {
          color: effect.color,
          formation: effect.formation,
          healRatio: effect.healRatio,
          shieldAmount: effect.shieldAmount,
          shockwaveRadius: effect.shockwaveRadius,
        }),
        playerHealAmount: 0,
      };
    }
    case "sacrifice-companion": {
      const res = sacrificeWeakestCompanion(gameplay, playerPos, {
        blastRadius: effect.blastRadius,
        color: effect.color,
        damageMultiplier: effect.damageMultiplier,
        healRatio: effect.healRatio,
        resolveCollision,
      });
      return {
        events: [...events, ...res.events],
        gameplay: res.gameplay,
        playerHealAmount: res.playerHealAmount,
      };
    }
    case "fuse-companions": {
      return {
        events,
        gameplay: fuseActiveCompanions(
          gameplay,
          playerPos,
          effect.synergyBonus,
          effect.color,
        ),
        playerHealAmount: 0,
      };
    }
    case "possess-enemy": {
      return {
        events,
        gameplay: possessTargetEnemy(
          gameplay,
          playerPos,
          aimDir,
          effect.range,
          effect.durationSeconds,
          effect.color,
        ),
        playerHealAmount: 0,
      };
    }
    case "activate-aura": {
      return {
        events,
        gameplay: activateAura(gameplay, effect.auraId),
        playerHealAmount: 0,
      };
    }
    case "heal": {
      const instantHeal = Math.round(
        effect.flatAmount +
          gameplay.stats.maxHealth * (effect.percentMaxHp ?? 0),
      );
      const floatingTexts = [...gameplay.floatingTexts];
      pushFloatingText(
        floatingTexts,
        nextIdRef,
        playerPos,
        `+${instantHeal} HP`,
        "#4ade80",
        "heavy",
      );
      return {
        events,
        gameplay: {
          ...gameplay,
          floatingTexts,
          nextEffectId: nextIdRef.value,
          playerDefenseState: {
            ...gameplay.playerDefenseState,
            regenPerSecond: Math.max(
              gameplay.playerDefenseState.regenPerSecond,
              effect.regenPerSecond ?? 0,
            ),
            regenRemainingSeconds: Math.max(
              gameplay.playerDefenseState.regenRemainingSeconds,
              effect.regenDurationSeconds ?? 0,
            ),
          },
        },
        playerHealAmount: instantHeal,
      };
    }
    case "reflect-ward": {
      return {
        events,
        gameplay: {
          ...gameplay,
          playerDefenseState: {
            ...gameplay.playerDefenseState,
            reflectDamageMultiplier: Math.max(
              gameplay.playerDefenseState.reflectDamageMultiplier,
              effect.damageMultiplier,
            ),
            reflectRemainingSeconds: Math.max(
              gameplay.playerDefenseState.reflectRemainingSeconds,
              effect.durationSeconds,
            ),
          },
        },
        playerHealAmount: 0,
      };
    }
    case "fortify": {
      const nextBarrier =
        effect.barrierAmount && effect.barrierAmount > 0
          ? {
              amount: Math.max(
                gameplay.playerBarrier.amount,
                effect.barrierAmount,
              ),
              remainingSeconds: Math.max(
                gameplay.playerBarrier.remainingSeconds,
                effect.durationSeconds,
              ),
              thornsDamage: gameplay.playerBarrier.thornsDamage,
            }
          : gameplay.playerBarrier;
      return {
        events,
        gameplay: {
          ...gameplay,
          playerBarrier: nextBarrier,
          playerDefenseState: {
            ...gameplay.playerDefenseState,
            fortifyDamageReduction: Math.min(
              0.75,
              Math.max(
                gameplay.playerDefenseState.fortifyDamageReduction,
                effect.damageReductionRatio,
              ),
            ),
            fortifyRemainingSeconds: Math.max(
              gameplay.playerDefenseState.fortifyRemainingSeconds,
              effect.durationSeconds,
            ),
          },
        },
        playerHealAmount: 0,
      };
    }
    case "parry-stance": {
      return {
        events,
        gameplay: {
          ...gameplay,
          playerDefenseState: {
            ...gameplay.playerDefenseState,
            parryCounterDamageScale: Math.max(
              gameplay.playerDefenseState.parryCounterDamageScale,
              effect.counterDamageScale,
            ),
            parryManaRefund: Math.max(
              gameplay.playerDefenseState.parryManaRefund,
              effect.manaRefund,
            ),
            parryRemainingSeconds: Math.max(
              gameplay.playerDefenseState.parryRemainingSeconds,
              effect.durationSeconds,
            ),
          },
        },
        playerHealAmount: 0,
      };
    }
    case "cleanse": {
      const floatingTexts = [...gameplay.floatingTexts];
      const nextIdRef = { value: gameplay.nextEffectId };
      pushFloatingText(
        floatingTexts,
        nextIdRef,
        playerPos,
        "CLEANSED!",
        "#6ee7b7",
        "heavy",
      );
      return {
        events,
        gameplay: {
          ...gameplay,
          floatingTexts,
          nextEffectId: nextIdRef.value,
          playerDefenseState: {
            ...gameplay.playerDefenseState,
            ailmentImmuneRemainingSeconds: Math.max(
              gameplay.playerDefenseState.ailmentImmuneRemainingSeconds ?? 0,
              effect.ailmentImmuneDurationSeconds,
            ),
          },
        },
        playerHealAmount: effect.healAmount,
      };
    }
    case "invulnerability": {
      const floatingTexts = [...gameplay.floatingTexts];
      const nextIdRef = { value: gameplay.nextEffectId };
      pushFloatingText(
        floatingTexts,
        nextIdRef,
        playerPos,
        "IMMUNE!",
        "#facc15",
        "heavy",
      );
      return {
        events,
        gameplay: {
          ...gameplay,
          floatingTexts,
          nextEffectId: nextIdRef.value,
          playerDefenseState: {
            ...gameplay.playerDefenseState,
            invulnRemainingSeconds: Math.max(
              gameplay.playerDefenseState.invulnRemainingSeconds ?? 0,
              effect.durationSeconds,
            ),
          },
        },
        playerHealAmount: 0,
      };
    }
    case "frost-armor": {
      const nextEffects = [...gameplay.activeEffects];
      const nextIdRef = { value: gameplay.nextEffectId };
      nextEffects.push({
        affinity: null,
        angle: 0,
        color: "#7dd3fc",
        durationSeconds: 0.4,
        id: `frost-armor-${nextIdRef.value}`,
        kind: "nova",
        origin: { ...playerPos },
        radius: effect.pulseRadius,
        remainingSeconds: 0.4,
      });
      nextIdRef.value += 1;
      const nextEnemies = gameplay.enemies.map((enemy) => {
        if (
          Math.hypot(
            enemy.position.x - playerPos.x,
            enemy.position.y - playerPos.y,
          ) > effect.pulseRadius
        ) {
          return enemy;
        }
        return {
          ...enemy,
          chillRemainingSeconds: Math.max(
            enemy.chillRemainingSeconds,
            effect.chillDurationSeconds,
          ),
          hitFlashSeconds: Math.max(enemy.hitFlashSeconds, 0.14),
        };
      });
      return {
        events,
        gameplay: {
          ...gameplay,
          activeEffects: nextEffects,
          enemies: nextEnemies,
          nextEffectId: nextIdRef.value,
          playerBarrier: {
            amount: Math.max(
              gameplay.playerBarrier.amount,
              effect.barrierAmount,
            ),
            remainingSeconds: Math.max(
              gameplay.playerBarrier.remainingSeconds,
              effect.durationSeconds,
            ),
            thornsDamage: gameplay.playerBarrier.thornsDamage,
          },
          playerDefenseState: {
            ...gameplay.playerDefenseState,
            fortifyDamageReduction: Math.max(
              gameplay.playerDefenseState.fortifyDamageReduction,
              effect.damageReductionRatio,
            ),
            fortifyRemainingSeconds: Math.max(
              gameplay.playerDefenseState.fortifyRemainingSeconds,
              effect.durationSeconds,
            ),
            frostArmorRemainingSeconds: Math.max(
              gameplay.playerDefenseState.frostArmorRemainingSeconds ?? 0,
              effect.durationSeconds,
            ),
          },
        },
        playerHealAmount: 0,
      };
    }
    case "denial-wave": {
      const nextEffects = [...gameplay.activeEffects];
      const nextIdRef = { value: gameplay.nextEffectId };
      nextEffects.push({
        affinity: null,
        angle: 0,
        color: "#06b6d4",
        durationSeconds: 0.45,
        id: `denial-${nextIdRef.value}`,
        kind: "nova",
        origin: { ...playerPos },
        radius: effect.radius,
        remainingSeconds: 0.45,
      });
      nextIdRef.value += 1;
      const nextEnemies = gameplay.enemies.map((enemy) => {
        const dx = enemy.position.x - playerPos.x;
        const dy = enemy.position.y - playerPos.y;
        const dist = Math.hypot(dx, dy);
        if (dist > effect.radius || dist < 1e-4) return enemy;
        const nx = dx / dist;
        const ny = dy / dist;
        return {
          ...enemy,
          hitFlashSeconds: Math.max(enemy.hitFlashSeconds, 0.16),
          hitRecoilDir: { x: nx, y: ny },
          position: resolveCollision({
            x: enemy.position.x + nx * effect.knockbackDist,
            y: enemy.position.y + ny * effect.knockbackDist,
          }),
        };
      });
      return {
        events,
        gameplay: {
          ...gameplay,
          activeEffects: nextEffects,
          enemies: nextEnemies,
          nextEffectId: nextIdRef.value,
          playerBarrier: {
            amount: Math.max(
              gameplay.playerBarrier.amount,
              effect.barrierAmount,
            ),
            remainingSeconds: Math.max(
              gameplay.playerBarrier.remainingSeconds,
              3.0,
            ),
            thornsDamage: gameplay.playerBarrier.thornsDamage,
          },
          projectiles: gameplay.projectiles.filter(
            (proj) =>
              Math.hypot(
                proj.position.x - playerPos.x,
                proj.position.y - playerPos.y,
              ) > effect.radius,
          ),
        },
        playerHealAmount: 0,
      };
    }
    case "death-ward": {
      return {
        events,
        gameplay: {
          ...gameplay,
          playerDefenseState: {
            ...gameplay.playerDefenseState,
            deathWardRemainingSeconds: Math.max(
              gameplay.playerDefenseState.deathWardRemainingSeconds ?? 0,
              effect.durationSeconds,
            ),
          },
        },
        playerHealAmount: 0,
      };
    }
    case "evasion-veil": {
      return {
        events,
        gameplay: {
          ...gameplay,
          playerDefenseState: {
            ...gameplay.playerDefenseState,
            evasionBonusRatio: Math.max(
              gameplay.playerDefenseState.evasionBonusRatio ?? 0,
              effect.evasionBonusRatio,
            ),
            evasionRemainingSeconds: Math.max(
              gameplay.playerDefenseState.evasionRemainingSeconds ?? 0,
              effect.durationSeconds,
            ),
          },
        },
        playerHealAmount: 0,
      };
    }
    case "mana-shield": {
      return {
        events,
        gameplay: {
          ...gameplay,
          playerDefenseState: {
            ...gameplay.playerDefenseState,
            manaShieldRatio: Math.max(
              gameplay.playerDefenseState.manaShieldRatio ?? 0,
              effect.redirectRatio,
            ),
            manaShieldRemainingSeconds: Math.max(
              gameplay.playerDefenseState.manaShieldRemainingSeconds ?? 0,
              effect.durationSeconds,
            ),
          },
        },
        playerHealAmount: 0,
      };
    }
    case "stat-buff": {
      const floatingTexts = [...gameplay.floatingTexts];
      const nextIdRef = { value: gameplay.nextEffectId };
      const bonusHp = Math.max(
        effect.maxHealthFlat ?? 0,
        effect.maxHealthRatio
          ? Math.round(gameplay.stats.maxHealth * effect.maxHealthRatio)
          : 0,
      );
      pushFloatingText(
        floatingTexts,
        nextIdRef,
        playerPos,
        effect.label.toUpperCase(),
        "#38bdf8",
        "heavy",
      );
      return {
        events,
        gameplay: {
          ...gameplay,
          floatingTexts,
          nextEffectId: nextIdRef.value,
          playerDefenseState: {
            ...gameplay.playerDefenseState,
            tempAttackBonusRatio: effect.attackBonusRatio
              ? Math.max(
                  gameplay.playerDefenseState.tempAttackBonusRatio ?? 0,
                  effect.attackBonusRatio,
                )
              : gameplay.playerDefenseState.tempAttackBonusRatio,
            tempAttackRemainingSeconds: effect.attackBonusRatio
              ? Math.max(
                  gameplay.playerDefenseState.tempAttackRemainingSeconds ?? 0,
                  effect.durationSeconds,
                )
              : gameplay.playerDefenseState.tempAttackRemainingSeconds,
            tempAttackSpeedRatio: effect.attackSpeedRatio
              ? Math.max(
                  gameplay.playerDefenseState.tempAttackSpeedRatio ?? 0,
                  effect.attackSpeedRatio,
                )
              : gameplay.playerDefenseState.tempAttackSpeedRatio,
            tempAttackSpeedRemainingSeconds: effect.attackSpeedRatio
              ? Math.max(
                  gameplay.playerDefenseState.tempAttackSpeedRemainingSeconds ??
                    0,
                  effect.durationSeconds,
                )
              : gameplay.playerDefenseState.tempAttackSpeedRemainingSeconds,
            tempCritBonus: effect.critBonus
              ? Math.max(
                  gameplay.playerDefenseState.tempCritBonus ?? 0,
                  effect.critBonus,
                )
              : gameplay.playerDefenseState.tempCritBonus,
            tempDefenseBonus: effect.defenseBonus
              ? Math.max(
                  gameplay.playerDefenseState.tempDefenseBonus ?? 0,
                  effect.defenseBonus,
                )
              : gameplay.playerDefenseState.tempDefenseBonus,
            tempDefenseRemainingSeconds: effect.defenseBonus
              ? Math.max(
                  gameplay.playerDefenseState.tempDefenseRemainingSeconds ?? 0,
                  effect.durationSeconds,
                )
              : gameplay.playerDefenseState.tempDefenseRemainingSeconds,
            tempMaxHealthBonus:
              bonusHp > 0
                ? Math.max(
                    gameplay.playerDefenseState.tempMaxHealthBonus ?? 0,
                    bonusHp,
                  )
                : gameplay.playerDefenseState.tempMaxHealthBonus,
            tempMaxHealthRemainingSeconds:
              bonusHp > 0
                ? Math.max(
                    gameplay.playerDefenseState.tempMaxHealthRemainingSeconds ??
                      0,
                    effect.durationSeconds,
                  )
                : gameplay.playerDefenseState.tempMaxHealthRemainingSeconds,
            tempMoveSpeedMaxSeconds: effect.moveSpeedRatio
              ? Math.max(
                  (gameplay.playerDefenseState.tempMoveSpeedRemainingSeconds ??
                    0) > 0
                    ? (gameplay.playerDefenseState.tempMoveSpeedMaxSeconds ?? 0)
                    : 0,
                  effect.durationSeconds,
                )
              : gameplay.playerDefenseState.tempMoveSpeedMaxSeconds,
            tempMoveSpeedRatio: effect.moveSpeedRatio
              ? Math.max(
                  gameplay.playerDefenseState.tempMoveSpeedRatio ?? 0,
                  effect.moveSpeedRatio,
                )
              : gameplay.playerDefenseState.tempMoveSpeedRatio,
            tempMoveSpeedRemainingSeconds: effect.moveSpeedRatio
              ? Math.max(
                  gameplay.playerDefenseState.tempMoveSpeedRemainingSeconds ??
                    0,
                  effect.durationSeconds,
                )
              : gameplay.playerDefenseState.tempMoveSpeedRemainingSeconds,
          },
        },
        playerHealAmount: bonusHp,
      };
    }
    case "directional-shield": {
      return {
        events,
        gameplay: {
          ...gameplay,
          playerDefenseState: {
            ...gameplay.playerDefenseState,
            directionalShieldArcRad: effect.arcRad,
            directionalShieldHp: Math.max(
              gameplay.playerDefenseState.directionalShieldHp ?? 0,
              effect.shieldHp,
            ),
            directionalShieldMaxHp: Math.max(
              gameplay.playerDefenseState.directionalShieldMaxHp ?? 0,
              effect.shieldHp,
            ),
            directionalShieldRemainingSeconds: Math.max(
              gameplay.playerDefenseState.directionalShieldRemainingSeconds ??
                0,
              effect.durationSeconds,
            ),
          },
        },
        playerHealAmount: 0,
      };
    }
    case "orbiting-shields": {
      return {
        events,
        gameplay: {
          ...gameplay,
          playerDefenseState: {
            ...gameplay.playerDefenseState,
            orbitShieldCount: Math.max(
              gameplay.playerDefenseState.orbitShieldCount ?? 0,
              effect.count,
            ),
            orbitShieldRadius: effect.radius,
            orbitShieldRemainingSeconds: Math.max(
              gameplay.playerDefenseState.orbitShieldRemainingSeconds ?? 0,
              effect.durationSeconds,
            ),
          },
        },
        playerHealAmount: 0,
      };
    }
    case "apply-mark": {
      const floatingTexts = [...gameplay.floatingTexts];
      const nextEffects = [...gameplay.activeEffects];
      const nextDying = [...gameplay.dyingEnemies];
      const remainingEnemies: EnemyInstance[] = [];
      let totalXp = 0;
      let alphaPts = 0;
      let kills = 0;
      let bossDefeated = gameplay.runStats.bossDefeated;
      const defeatedEncounterIds = [...(gameplay.defeatedEncounterIds ?? [])];
      let caseBossToast: DiscoveryToast | null = null;
      const minorDmg =
        effect.damageScale && effect.damageScale > 0
          ? Math.max(
              1,
              Math.round(gameplay.stats.attackDamage * effect.damageScale),
            )
          : 0;

      for (const enemy of gameplay.enemies) {
        const arch = ENEMY_ARCHETYPES[enemy.kind];
        const r = arch.radius * (enemy.isAlpha ? 1.28 : 1);
        if (!isWithinMarkRadius(playerPos, enemy.position, effect.radius, r)) {
          remainingEnemies.push(enemy);
          continue;
        }
        const markedEnemy: EnemyInstance = {
          ...enemy,
          marks: applyMarkToList(enemy.marks, effect.mark),
        };
        pushFloatingText(
          floatingTexts,
          nextIdRef,
          { x: enemy.position.x, y: enemy.position.y + 0.35 },
          "MARKED!",
          effect.color,
        );
        if (minorDmg > 0) {
          const hit = damageEnemy(
            markedEnemy,
            minorDmg,
            null,
            gameplay.stats,
            normalizeDir({
              x: enemy.position.x - playerPos.x,
              y: enemy.position.y - playerPos.y,
            }),
            0.25,
            resolveCollision,
            floatingTexts,
            nextIdRef,
            events,
          );
          if (hit.enemy) {
            remainingEnemies.push(hit.enemy);
          } else {
            recordEnemyDeath(
              markedEnemy,
              { x: 1, y: 0 },
              nextDying,
              nextEffects,
              nextIdRef,
            );
            const outcome = recordDefeatedBossOutcome(
              markedEnemy,
              defeatedEncounterIds,
              bossDefeated,
            );
            bossDefeated = outcome.bossDefeated;
            if (outcome.toast) caseBossToast = outcome.toast;
            if (!outcome.alreadyAwardedEncounter) {
              totalXp += hit.xpAwarded;
              alphaPts += hit.alphaBonusPoints;
            }
            kills += 1;
          }
        } else {
          remainingEnemies.push(markedEnemy);
        }
      }

      const xpRes =
        totalXp > 0
          ? applyXpGain(
              gameplay.level,
              gameplay.xp,
              gameplay.xpToNextLevel,
              totalXp,
              gameplay.collectedItems,
              gameplay.affinityPath,
              gameplay.allocatedStats,
              gameplay.unspentStatPoints + alphaPts,
              playerPos,
              floatingTexts,
              nextEffects,
              nextIdRef,
              events,
              gameplay.evolutionTier,
              Boolean(gameplay.chosenCustomEvolutionId),
              gameplay.activeCustomPassives ?? [],
              getChosenCustomEvolution(gameplay),
              gameplay.evolutionFormId,
              gameplay.evolutionTier2FormId,
              gameplay.evolutionTier3FormId,
            )
          : {
              celebrationSeconds: 0,
              healAmount: 0,
              level: gameplay.level,
              stats: gameplay.stats,
              toast: null,
              triggeredEvolution: false,
              unspentStatPoints: gameplay.unspentStatPoints + alphaPts,
              xp: gameplay.xp,
              xpToNextLevel: gameplay.xpToNextLevel,
            };

      return {
        events,
        gameplay: {
          ...gameplay,
          activeEffects: nextEffects,
          defeatedEncounterIds,
          dyingEnemies: nextDying,
          enemies: remainingEnemies,
          floatingTexts,
          level: xpRes.level,
          levelUpCelebrationSeconds: Math.max(
            gameplay.levelUpCelebrationSeconds,
            xpRes.celebrationSeconds,
          ),
          nextEffectId: nextIdRef.value,
          pendingEvolutionChoice:
            gameplay.pendingEvolutionChoice || xpRes.triggeredEvolution,
          runStats: {
            ...gameplay.runStats,
            bossDefeated,
            enemiesDefeated: gameplay.runStats.enemiesDefeated + kills,
          },
          runStatus: bossDefeated ? "victory" : gameplay.runStatus,
          stats: xpRes.stats,
          toast: caseBossToast ?? xpRes.toast ?? gameplay.toast,
          unspentStatPoints: xpRes.unspentStatPoints,
          xp: xpRes.xp,
          xpToNextLevel: xpRes.xpToNextLevel,
        },
        playerHealAmount: xpRes.healAmount,
      };
    }
    case "detonate-marks": {
      const floatingTexts = [...gameplay.floatingTexts];
      const nextEffects = [...gameplay.activeEffects];
      const nextDying = [...gameplay.dyingEnemies];
      const remainingEnemies: EnemyInstance[] = [];
      let totalXp = 0;
      let alphaPts = 0;
      let kills = 0;
      let totalStacksPopped = 0;
      let bossDefeated = gameplay.runStats.bossDefeated;
      const defeatedEncounterIds = [...(gameplay.defeatedEncounterIds ?? [])];
      let detonateBossToast: DiscoveryToast | null = null;

      for (const enemy of gameplay.enemies) {
        const arch = ENEMY_ARCHETYPES[enemy.kind];
        const r = arch.radius * (enemy.isAlpha ? 1.28 : 1);
        if (
          enemy.marks.length === 0 ||
          !isWithinMarkRadius(playerPos, enemy.position, effect.radius, r)
        ) {
          remainingEnemies.push(enemy);
          continue;
        }
        const det = detonateMarksOnList(
          enemy.marks,
          gameplay.stats.attackDamage,
          effect.bonusDamageScale ?? 1,
          effect.filterKind,
        );
        if (det.consumedStacks <= 0) {
          remainingEnemies.push(enemy);
          continue;
        }
        totalStacksPopped += det.consumedStacks;
        events.push("mark-detonated");
        nextEffects.push({
          affinity: gameplay.affinityPath,
          angle: 0,
          color: effect.color,
          durationSeconds: 0.3,
          id: `detonate-${nextIdRef.value}`,
          kind: "nova",
          origin: { ...enemy.position },
          radius: 1.6,
          remainingSeconds: 0.3,
        });
        nextIdRef.value += 1;

        const clearedEnemy: EnemyInstance = {
          ...enemy,
          marks: det.remainingMarks,
        };
        const hit = damageEnemy(
          clearedEnemy,
          det.damage,
          gameplay.affinityPath,
          gameplay.stats,
          normalizeDir({
            x: enemy.position.x - playerPos.x,
            y: enemy.position.y - playerPos.y,
          }),
          0.95,
          resolveCollision,
          floatingTexts,
          nextIdRef,
          events,
        );
        if (hit.enemy) {
          remainingEnemies.push(hit.enemy);
        } else {
          recordEnemyDeath(
            clearedEnemy,
            { x: 1, y: 0 },
            nextDying,
            nextEffects,
            nextIdRef,
          );
          const outcome = recordDefeatedBossOutcome(
            clearedEnemy,
            defeatedEncounterIds,
            bossDefeated,
          );
          bossDefeated = outcome.bossDefeated;
          if (outcome.toast) detonateBossToast = outcome.toast;
          if (!outcome.alreadyAwardedEncounter) {
            totalXp += hit.xpAwarded;
            alphaPts += hit.alphaBonusPoints;
          }
          kills += 1;
        }
      }

      const detonateHeal =
        totalStacksPopped * (effect.healPerConsumedStack ?? 0);
      const xpRes =
        totalXp > 0
          ? applyXpGain(
              gameplay.level,
              gameplay.xp,
              gameplay.xpToNextLevel,
              totalXp,
              gameplay.collectedItems,
              gameplay.affinityPath,
              gameplay.allocatedStats,
              gameplay.unspentStatPoints + alphaPts,
              playerPos,
              floatingTexts,
              nextEffects,
              nextIdRef,
              events,
              gameplay.evolutionTier,
              Boolean(gameplay.chosenCustomEvolutionId),
              gameplay.activeCustomPassives ?? [],
              getChosenCustomEvolution(gameplay),
              gameplay.evolutionFormId,
              gameplay.evolutionTier2FormId,
              gameplay.evolutionTier3FormId,
            )
          : {
              celebrationSeconds: 0,
              healAmount: 0,
              level: gameplay.level,
              stats: gameplay.stats,
              toast: null,
              triggeredEvolution: false,
              unspentStatPoints: gameplay.unspentStatPoints + alphaPts,
              xp: gameplay.xp,
              xpToNextLevel: gameplay.xpToNextLevel,
            };

      return {
        events,
        gameplay: {
          ...gameplay,
          activeEffects: nextEffects,
          defeatedEncounterIds,
          dyingEnemies: nextDying,
          enemies: remainingEnemies,
          floatingTexts,
          level: xpRes.level,
          levelUpCelebrationSeconds: Math.max(
            gameplay.levelUpCelebrationSeconds,
            xpRes.celebrationSeconds,
          ),
          nextEffectId: nextIdRef.value,
          pendingEvolutionChoice:
            gameplay.pendingEvolutionChoice || xpRes.triggeredEvolution,
          runStats: {
            ...gameplay.runStats,
            bossDefeated,
            enemiesDefeated: gameplay.runStats.enemiesDefeated + kills,
          },
          runStatus: bossDefeated ? "victory" : gameplay.runStatus,
          stats: xpRes.stats,
          toast: detonateBossToast ?? xpRes.toast ?? gameplay.toast,
          unspentStatPoints: xpRes.unspentStatPoints,
          xp: xpRes.xp,
          xpToNextLevel: xpRes.xpToNextLevel,
        },
        playerHealAmount: xpRes.healAmount + detonateHeal,
      };
    }
    case "ranged-cast": {
      const res = triggerRangedAttack(
        { ...gameplay, rangedCooldownSeconds: 0 },
        playerPos,
        aimDir,
        {
          extraModifiers: effect.modifiers,
          projectileVisualSet: effect.projectileVisualSet,
        },
      );
      return {
        events: res.events,
        gameplay: {
          ...res.gameplay,
          rangedCooldownSeconds: gameplay.rangedCooldownSeconds,
        },
        playerHealAmount: 0,
      };
    }
    case "melee-cast": {
      const res = triggerBasicAttack(
        gameplay,
        playerPos,
        aimDir,
        resolveCollision,
        { extraModifiers: effect.modifiers, ignoreCooldown: true, rng },
      );
      return {
        events: res.events,
        gameplay: res.gameplay,
        playerHealAmount: res.playerHealAmount,
      };
    }
    case "aoe-burst":
    case "lightning-zap": {
      const floatingTexts = [...gameplay.floatingTexts];
      const nextEffects = [...gameplay.activeEffects];
      const nextDying = [...gameplay.dyingEnemies];
      const baseDmg =
        effect.kind === "aoe-burst"
          ? Math.max(
              1,
              Math.round(
                gameplay.stats.attackDamage * effect.damageScale +
                  gameplay.stats.maxHealth * (effect.hpScale ?? 0),
              ),
            )
          : Math.max(
              1,
              Math.round(gameplay.stats.attackDamage * effect.damageScale),
            );

      const candidates = gameplay.enemies
        .map((enemy) => ({
          dist: Math.hypot(
            enemy.position.x - playerPos.x,
            enemy.position.y - playerPos.y,
          ),
          enemy,
        }))
        .filter((item) => {
          const arch = ENEMY_ARCHETYPES[item.enemy.kind];
          const r = arch.radius * (item.enemy.isAlpha ? 1.28 : 1);
          return item.dist <= effect.radius + r;
        })
        .sort((a, b) => a.dist - b.dist);

      const selectedIds = new Set(
        effect.kind === "aoe-burst" && effect.targetEnemyId
          ? gameplay.enemies
              .filter((enemy) => enemy.id === effect.targetEnemyId)
              .map((enemy) => enemy.id)
          : (effect.kind === "lightning-zap"
              ? candidates.slice(0, effect.maxTargets)
              : candidates
            ).map((item) => item.enemy.id),
      );

      let quakeSlamShake = false;
      if (effect.kind === "aoe-burst") {
        let burstSeconds = 0.4;
        if (effect.visualSlot === "evo-guillotine-blade") {
          burstSeconds = 0.85;
        } else if (effect.visualSlot === "evo-quake-crater") {
          burstSeconds = 1.05;
          quakeSlamShake = true;
        } else if (effect.visualSlot === "evo-quake-wave") {
          burstSeconds = 0.5;
        } else if (effect.visualSlot === "evo-tectonic-burst") {
          burstSeconds = 0.72;
          quakeSlamShake = true;
        } else if (effect.visualSlot === "evo-mycelium-bloom") {
          burstSeconds = 0.72;
        } else if (effect.visualSlot === "evo-mycelium-court") {
          burstSeconds = 0.95;
        } else if (effect.visualSlot) {
          burstSeconds = 0.55;
        }
        let burstSlot: string = "ink-nova-ring";
        const c = effect.color.toLowerCase();
        if (
          c === "#a855f7" ||
          c === "#9333ea" ||
          c === "#7c3aed" ||
          c === "#8b5cf6"
        ) {
          burstSlot = "ink-nova-ring";
        } else if (
          c === "#f97316" ||
          c === "#ea580c" ||
          c === "#dc2626" ||
          c === "#f59e0b"
        ) {
          burstSlot = "ember-nova-ring";
        } else if (
          c === "#38bdf8" ||
          c === "#0284c7" ||
          c === "#0891b2" ||
          c === "#0369a1"
        ) {
          burstSlot = "frost-nova-ring";
        } else if (
          c === "#22c55e" ||
          c === "#16a34a" ||
          c === "#15803d" ||
          c === "#ca8a04"
        ) {
          burstSlot = "verdant-zone";
        } else if (gameplay.affinityPath === "ember") {
          burstSlot = "ember-nova-ring";
        } else if (gameplay.affinityPath === "frost") {
          burstSlot = "frost-nova-ring";
        } else if (gameplay.affinityPath === "verdant") {
          burstSlot = "verdant-zone";
        }
        if (effect.visualSlot) burstSlot = effect.visualSlot;
        const contracts = (effect.knockbackDist ?? 0) < -0.3;
        const attachBurstSprite =
          Boolean(effect.visualSlot) ||
          !(contracts && burstSlot === "verdant-zone");
        nextEffects.push({
          affinity: gameplay.affinityPath,
          angle: 0,
          color: effect.color,
          contracts,
          durationSeconds: burstSeconds,
          id: `burst-${nextIdRef.value}`,
          kind: "nova",
          origin: { ...playerPos },
          radius: effect.radius,
          remainingSeconds: burstSeconds,
          ...(effect.singleSpriteScale !== undefined
            ? { singleSpriteScale: effect.singleSpriteScale }
            : {}),
          ...(attachBurstSprite
            ? {
                visualParticleSlot: burstSlot,
                visualSourceKey: "player-ability" as const,
              }
            : {}),
        });
        nextIdRef.value += 1;
      }

      let totalXp = 0;
      let alphaPts = 0;
      let kills = 0;
      let bossDefeated = gameplay.runStats.bossDefeated;
      const defeatedEncounterIds = [...(gameplay.defeatedEncounterIds ?? [])];
      let burstBossToast: DiscoveryToast | null = null;
      const remainingEnemies: EnemyInstance[] = [];
      const nextBurstShards = [...(gameplay.combatShards ?? [])];
      const burstCorpseCascades: Array<{
        generations: number;
        position: GridPoint;
        powerMultiplier: number;
        spreadRadius: number;
      }> = [];
      const burstBluefireDeaths: BluefireDeathEvent[] = [];

      for (const enemy of gameplay.enemies) {
        if (!selectedIds.has(enemy.id)) {
          remainingEnemies.push(enemy);
          continue;
        }
        const pushOrigin =
          effect.kind === "aoe-burst" && effect.pushFromOrigin
            ? effect.pushFromOrigin
            : playerPos;
        const rawDirX = enemy.position.x - pushOrigin.x;
        const rawDirY = enemy.position.y - pushOrigin.y;
        const rawCenterDist = Math.hypot(rawDirX, rawDirY);
        const dir =
          rawCenterDist < 0.05 &&
          effect.kind === "aoe-burst" &&
          effect.fallbackPushDir
            ? normalizeDir(effect.fallbackPushDir)
            : normalizeDir({ x: rawDirX, y: rawDirY });
        if (effect.kind === "lightning-zap") {
          nextEffects.push({
            affinity: null,
            angle: Math.atan2(dir.y, dir.x),
            color: effect.color,
            durationSeconds: 0.24,
            id: `zap-${nextIdRef.value}`,
            kind: "hit-spark",
            origin: { ...enemy.position },
            radius: 1.35,
            remainingSeconds: 0.24,
          });
          nextIdRef.value += 1;
        }
        const versus =
          effect.kind === "aoe-burst" && effect.versus
            ? applyBurstVersus(enemy, effect.versus)
            : { enemy, multiplier: 1 };
        const basePush =
          effect.kind === "aoe-burst" ? (effect.knockbackDist ?? 1.0) : 0.35;
        const push =
          effect.kind === "aoe-burst" &&
          basePush > 0 &&
          effect.minOuterPushRadius !== undefined
            ? Math.max(0, effect.minOuterPushRadius - rawCenterDist)
            : basePush;
        const centerDistance = rawCenterDist;
        const hit = damageEnemy(
          versus.enemy,
          Math.round(baseDmg * versus.multiplier),
          gameplay.affinityPath,
          gameplay.stats,
          dir,
          // A pull stops short of the center instead of throwing enemies past it.
          push < 0 ? -Math.min(-push, centerDistance * 0.85) : push,
          resolveCollision,
          floatingTexts,
          nextIdRef,
          events,
          effect.statusEffect
            ? { extraStatuses: [effect.statusEffect] }
            : undefined,
        );
        if (hit.enemy) {
          let nextHitEnemy = hit.enemy;
          if (effect.kind === "aoe-burst" && effect.myceliumInfect) {
            nextHitEnemy = applyMyceliumInfection(
              nextHitEnemy,
              effect.myceliumInfect,
            );
          }
          if (effect.kind === "aoe-burst" && effect.bluefireCurse) {
            nextHitEnemy = applyBluefireCurse(
              nextHitEnemy,
              effect.bluefireCurse,
            );
          }
          remainingEnemies.push(nextHitEnemy);
        } else {
          maybeQueueBluefireDeath(
            enemy,
            effect.kind === "aoe-burst" ? effect.bluefireCurse : undefined,
            burstBluefireDeaths,
          );
          recordEnemyDeath(
            enemy,
            dir,
            nextDying,
            nextEffects,
            nextIdRef,
            nextBurstShards,
          );
          const outcome = recordDefeatedBossOutcome(
            enemy,
            defeatedEncounterIds,
            bossDefeated,
          );
          bossDefeated = outcome.bossDefeated;
          if (outcome.toast) burstBossToast = outcome.toast;
          if (!outcome.alreadyAwardedEncounter) {
            totalXp += hit.xpAwarded;
            alphaPts += hit.alphaBonusPoints;
          }
          kills += 1;
          const burstInfect =
            enemy.myceliumInfection ??
            (effect.kind === "aoe-burst" ? effect.myceliumInfect : undefined);
          if (burstInfect) {
            const gen =
              "generationsRemaining" in burstInfect
                ? burstInfect.generationsRemaining
                : burstInfect.generations;
            if (gen > 0) {
              burstCorpseCascades.push({
                generations: gen,
                position: { ...enemy.position },
                powerMultiplier: (burstInfect.cascadePower ?? 1) * 0.5,
                spreadRadius: burstInfect.spreadRadius,
              });
            }
          }
        }
      }

      const xpRes =
        totalXp > 0
          ? applyXpGain(
              gameplay.level,
              gameplay.xp,
              gameplay.xpToNextLevel,
              totalXp,
              gameplay.collectedItems,
              gameplay.affinityPath,
              gameplay.allocatedStats,
              gameplay.unspentStatPoints + alphaPts,
              playerPos,
              floatingTexts,
              nextEffects,
              nextIdRef,
              events,
              gameplay.evolutionTier,
              Boolean(gameplay.chosenCustomEvolutionId),
              gameplay.activeCustomPassives ?? [],
              getChosenCustomEvolution(gameplay),
              gameplay.evolutionFormId,
              gameplay.evolutionTier2FormId,
              gameplay.evolutionTier3FormId,
            )
          : {
              celebrationSeconds: 0,
              healAmount: 0,
              level: gameplay.level,
              stats: gameplay.stats,
              toast: null,
              triggeredEvolution: false,
              unspentStatPoints: gameplay.unspentStatPoints + alphaPts,
              xp: gameplay.xp,
              xpToNextLevel: gameplay.xpToNextLevel,
            };

      let nextBurstGameplay: GameplayState = {
        ...gameplay,
        activeEffects: nextEffects,
        combatShards: nextBurstShards,
        defeatedEncounterIds,
        dyingEnemies: nextDying,
        enemies: remainingEnemies,
        floatingTexts,
        level: xpRes.level,
        levelUpCelebrationSeconds: Math.max(
          gameplay.levelUpCelebrationSeconds,
          xpRes.celebrationSeconds,
        ),
        nextEffectId: nextIdRef.value,
        pendingEvolutionChoice:
          gameplay.pendingEvolutionChoice || xpRes.triggeredEvolution,
        runStats: {
          ...gameplay.runStats,
          bossDefeated,
          enemiesDefeated: gameplay.runStats.enemiesDefeated + kills,
        },
        runStatus: bossDefeated ? "victory" : gameplay.runStatus,
        ...(quakeSlamShake
          ? {
              screenShakeIntensity: Math.max(
                gameplay.screenShakeIntensity,
                5.5,
              ),
              screenShakeSeconds: Math.max(gameplay.screenShakeSeconds, 0.24),
            }
          : {}),
        stats: xpRes.stats,
        toast: burstBossToast ?? xpRes.toast ?? gameplay.toast,
        unspentStatPoints: xpRes.unspentStatPoints,
        xp: xpRes.xp,
        xpToNextLevel: xpRes.xpToNextLevel,
      };
      for (const cascade of burstCorpseCascades.slice(
        0,
        MAX_MYCELIUM_CASCADES_PER_TICK,
      )) {
        nextBurstGameplay = queueMyceliumCorpseCascade(
          nextBurstGameplay,
          cascade.position,
          cascade.generations,
          cascade.spreadRadius,
          cascade.powerMultiplier,
        );
      }
      if (burstBluefireDeaths.length > 0) {
        nextBurstGameplay = resolveBluefireCurseDeaths(
          nextBurstGameplay,
          burstBluefireDeaths,
          resolveCollision,
          events,
        );
      }
      return {
        events,
        gameplay: nextBurstGameplay,
        playerHealAmount: xpRes.healAmount,
      };
    }
  }
  return { events, gameplay, playerHealAmount: 0 };
}

/** Default basic attack ability equipped to Left-Click (`LMB`, slot `0`) on run start. */
export const DEFAULT_PUNCH_ABILITY: ActiveAbilityDefinition = {
  color: "#3b82f6",
  cooldownSeconds: BASIC_ATTACK_COOLDOWN_SECONDS,
  description:
    "Balanced unarmed strikes with a crisp jab-cross-haymaker cadence.",
  effect: {
    kind: "melee-cast",
    modifiers: [{ kind: "weapon", weaponKind: "punch" }],
  },
  id: "default-punch",
  manaCost: 0,
  name: "Punch",
};

/**
 * Equips the default `Punch` ability onto Left-Click (`LMB`, slot `0`) for a fresh run.
 * @param gameplay - Clean initial gameplay state
 * @returns Gameplay state with `Punch` assigned to slot `0`
 */
export function withDefaultLoadout(gameplay: GameplayState): GameplayState {
  return setEquippedAbilityAtSlot(gameplay, 0, DEFAULT_PUNCH_ABILITY);
}

/**
 * Equips an active ability into the player's slotted ability bar (up to 4 slots).
 * @param gameplay - Current gameplay state
 * @param ability - Active ability definition to equip
 * @returns Updated gameplay state
 */
export function equipAbility(
  gameplay: GameplayState,
  ability: ActiveAbilityDefinition,
): GameplayState {
  if (gameplay.equippedAbilities.some((a) => a.id === ability.id)) {
    return gameplay;
  }
  const next = [...gameplay.equippedAbilities, ability].slice(0, 4);
  const nextCharges = { ...gameplay.abilityCharges };
  if (ability.maxCharges && ability.maxCharges > 1) {
    nextCharges[ability.id] = {
      charges: ability.maxCharges,
      maxCharges: ability.maxCharges,
      rechargeRemainingSeconds: 0,
      rechargeSeconds: ability.cooldownSeconds,
    };
  }
  return {
    ...gameplay,
    abilityCharges: nextCharges,
    equippedAbilities: next,
  };
}

/**
 * Reads the equipped ability at a specific hotbar slot (`0..3`), honoring
 * sparse slot assignments (`equippedAbilitySlotMap`) as well as dense arrays.
 * @param gameplay - Current gameplay state
 * @param slotIndex - Zero-based slot index (`0` = LMB, `1` = RMB, `2` = Q, `3` = E)
 * @returns Ability in that slot, or `undefined` if empty
 */
export function getEquippedAbilityInSlot(
  gameplay: GameplayState,
  slotIndex: number,
): ActiveAbilityDefinition | undefined {
  if (slotIndex < 0 || slotIndex > 3) return undefined;
  const typedSlot = slotIndex as HotbarSlotIndex;
  if (gameplay.equippedAbilitySlotMap) {
    return gameplay.equippedAbilitySlotMap[typedSlot];
  }
  return gameplay.equippedAbilities[typedSlot];
}

/**
 * Assigns an active ability directly into a specific ability bar slot (`0..3`),
 * replacing whatever was there (supports sparse equipping into any slot even
 * when earlier slots are empty).
 * @param gameplay - Current gameplay state
 * @param slotIndex - Zero-based slot index (`0` = LMB, `1` = RMB, `2` = Q, `3` = E)
 * @param ability - Ability definition to assign
 * @returns Updated gameplay state
 */
export function setEquippedAbilityAtSlot(
  gameplay: GameplayState,
  slotIndex: number,
  ability: ActiveAbilityDefinition,
): GameplayState {
  const clampedSlot = Math.min(
    3,
    Math.max(0, Math.floor(slotIndex)),
  ) as HotbarSlotIndex;
  const baseMap: Partial<Record<HotbarSlotIndex, ActiveAbilityDefinition>> = {
    ...(gameplay.equippedAbilitySlotMap ?? {}),
  };
  if (!gameplay.equippedAbilitySlotMap) {
    for (const [idx, existing] of gameplay.equippedAbilities.entries()) {
      if (idx <= 3) {
        baseMap[idx as HotbarSlotIndex] = existing;
      }
    }
  }
  baseMap[clampedSlot] = ability;

  const dense: ActiveAbilityDefinition[] = [];
  for (const idx of HOTBAR_SLOT_INDICES) {
    const slotAb = baseMap[idx];
    if (slotAb) dense.push(slotAb);
  }

  const nextCharges = { ...gameplay.abilityCharges };
  if (ability.maxCharges && ability.maxCharges > 1) {
    nextCharges[ability.id] = {
      charges: ability.maxCharges,
      maxCharges: ability.maxCharges,
      rechargeRemainingSeconds: 0,
      rechargeSeconds: ability.cooldownSeconds,
    };
  }
  const nextLab = ability.powerRecipe
    ? {
        ...(gameplay.powerLab ?? createInitialPowerLabRuntime()),
        equippedRecipes: {
          ...(gameplay.powerLab?.equippedRecipes ?? {}),
          [clampedSlot]: ability.powerRecipe,
        },
      }
    : gameplay.powerLab;
  const arsenal = gameplay.weaponArsenal;
  const nextMapState = {
    ...gameplay,
    abilityCharges: nextCharges,
    abilityCooldowns: { ...gameplay.abilityCooldowns, [ability.id]: 0 },
    equippedAbilities: dense,
    equippedAbilitySlotMap: baseMap,
    powerLab: nextLab,
    weaponArsenal: arsenal && {
      ...arsenal,
      weapons: arsenal.weapons.map((weapon) => {
        if (
          weapon.equippedSlot !== clampedSlot ||
          ability.id === `weapon-${weapon.instanceId}`
        )
          return weapon;
        if (
          ability.id === DEFAULT_PUNCH_ABILITY.id &&
          weapon.instanceId === "wpn-1" &&
          weapon.sockets.every((g) => !g)
        )
          return weapon;
        return { ...weapon, equippedSlot: null };
      }),
    },
  };
  return {
    ...nextMapState,
    maxCompanions: computeEffectiveMaxCompanions(nextMapState),
  };
}

/**
 * Reads the equipped custom movement ability assigned to the Space dodge slot.
 * Returns `undefined` when the default Dodge dash is active.
 * @param gameplay - Current gameplay state
 * @returns Custom movement ability, or `undefined` for default Dodge
 */
export function getEquippedMovementAbility(
  gameplay: GameplayState,
): ActiveAbilityDefinition | undefined {
  return gameplay.equippedMovementAbility;
}

/**
 * Replaces the Space dodge slot with a single custom movement ability, or
 * resets it back to the default Dodge dash when `ability` is `undefined`.
 * @param gameplay - Current gameplay state
 * @param ability - Movement ability definition to assign, or `undefined` to reset
 * @returns Updated gameplay state
 */
export function setEquippedMovementAbility(
  gameplay: GameplayState,
  ability: ActiveAbilityDefinition | undefined,
): GameplayState {
  if (!ability) {
    return {
      ...gameplay,
      equippedMovementAbility: undefined,
    };
  }
  const movementSockets = gameplay.weaponArsenal?.movementSockets;
  const effectiveAbility =
    ability.powerRecipe && movementSockets
      ? applyMovementGemsToAbility(ability, movementSockets)
      : ability;
  const nextCharges = { ...gameplay.abilityCharges };
  if (effectiveAbility.maxCharges && effectiveAbility.maxCharges > 1) {
    nextCharges[effectiveAbility.id] = {
      charges: effectiveAbility.maxCharges,
      maxCharges: effectiveAbility.maxCharges,
      rechargeRemainingSeconds: 0,
      rechargeSeconds: effectiveAbility.cooldownSeconds,
    };
  }
  return {
    ...gameplay,
    abilityCharges: nextCharges,
    abilityCooldowns: {
      ...gameplay.abilityCooldowns,
      [effectiveAbility.id]: 0,
    },
    equippedMovementAbility: effectiveAbility,
  };
}

/**
 * Applies attached item pickup effects (passives, triggers, cooldown loops,
 * auras, and ranged/melee/companion modifiers) onto a gameplay state.
 * @param gameplay - Current gameplay state
 * @param effects - Effect bundle attached to a custom/sandbox item
 * @returns Updated gameplay state with all attached effects active
 */
export function applyItemPickupEffects(
  gameplay: GameplayState,
  effects: ItemPickupEffects,
): GameplayState {
  let next = gameplay;
  if (effects.passives) {
    for (const passive of effects.passives) {
      next = addPassive(next, passive);
    }
  }
  if (effects.passiveTriggers) {
    for (const trigger of effects.passiveTriggers) {
      next = addPassiveTrigger(next, trigger);
    }
  }
  if (effects.cooldownRefundRules) {
    for (const rule of effects.cooldownRefundRules) {
      next = addCooldownRefundRule(next, rule);
    }
  }
  if (effects.auraModifiers && effects.auraModifiers.length > 0) {
    next = addAuraModifiers(next, effects.auraModifiers);
  }
  if (effects.auraIds) {
    for (const auraId of effects.auraIds) {
      next = activateAura(next, auraId);
    }
  }
  if (effects.rangedModifiers && effects.rangedModifiers.length > 0) {
    next = addRangedModifiers(next, effects.rangedModifiers);
  }
  if (effects.meleeModifiers && effects.meleeModifiers.length > 0) {
    next = addMeleeModifiers(next, effects.meleeModifiers);
  }
  if (effects.companionModifiers && effects.companionModifiers.length > 0) {
    next = addCompanionModifiers(next, effects.companionModifiers);
  }
  return next;
}

/**
 * Drops a collected relic from `gameplay.collectedItems` back into the world as a
 * physical `WorldItemPickup` (optionally near a chosen ally for co-op gifting).
 * Removes any passives tied to that relic via `attachedPassiveIds` and re-attaches
 * them onto the dropped pickup so ownership transfers cleanly.
 * @param gameplay - Current gameplay state
 * @param itemIndex - Zero-based index inside `gameplay.collectedItems`
 * @param dropPoint - World coordinate where the dropped relic lands
 * @param recipientLabel - Optional ally name when gifting in co-op
 * @returns Updated gameplay state, status flag, and feedback message
 */
export function dropCollectedRelic(
  gameplay: GameplayState,
  itemIndex: number,
  dropPoint: GridPoint,
  recipientLabel?: string,
): { gameplay: GameplayState; message: string; ok: boolean } {
  const item = gameplay.collectedItems[itemIndex];
  if (!item) {
    return { gameplay, message: "Relic not found.", ok: false };
  }

  const nextCollected = gameplay.collectedItems.filter(
    (_, idx) => idx !== itemIndex,
  );
  const detachedIds = new Set(item.attachedPassiveIds ?? []);
  // Only drop a passive if no remaining collected relic still grants that same passive ID
  const stillHeldIds = new Set(
    nextCollected.flatMap((entry) => entry.attachedPassiveIds ?? []),
  );
  const detachedPassives = gameplay.passives.filter(
    (p) => detachedIds.has(p.id) && !stillHeldIds.has(p.id),
  );
  const nextPassives =
    detachedPassives.length > 0
      ? gameplay.passives.filter(
          (p) => !(detachedIds.has(p.id) && !stillHeldIds.has(p.id)),
        )
      : gameplay.passives;

  const chosenEvo = getChosenCustomEvolution(gameplay);
  const nextStats = computeDerivedStats(
    gameplay.level,
    nextCollected,
    gameplay.affinityPath,
    DEFAULT_WANDERER_CONFIG,
    gameplay.allocatedStats,
    gameplay.activeCustomPassives ?? [],
    chosenEvo,
    gameplay.evolutionTier,
    gameplay.evolutionFormId,
    gameplay.evolutionTier2FormId,
    gameplay.evolutionTier3FormId,
  );

  const pickupId = `dropped-item-${item.id}-${gameplay.nextEffectId}`;
  const droppedPickup: WorldItemPickup = {
    hidden: false,
    id: pickupId,
    item,
    ...(detachedPassives.length > 0
      ? { onPickup: { passives: detachedPassives } }
      : {}),
    point: { ...dropPoint },
  };
  const message = recipientLabel
    ? `Sent ${item.name} to ${recipientLabel}.`
    : `Dropped ${item.name}.`;

  return {
    gameplay: {
      ...gameplay,
      collectedItems: nextCollected,
      itemPickups: [...gameplay.itemPickups, droppedPickup],
      nextEffectId: gameplay.nextEffectId + 1,
      passives: nextPassives,
      stats: nextStats,
      toast: {
        accentColor: item.color,
        body: recipientLabel
          ? `${item.name} landed beside ${recipientLabel}.`
          : `${item.name} is on the ground for you or an ally to pick up.`,
        remainingSeconds: 3,
        title: recipientLabel
          ? `Gifted · ${item.name}`
          : `Dropped · ${item.name}`,
      },
    },
    message,
    ok: true,
  };
}

/**
 * Drops a standalone passive from `gameplay.passives` into the world as a
 * physical token pickup so you or an ally can pick it up.
 * @param gameplay - Current gameplay state
 * @param passiveId - ID of the passive to drop
 * @param dropPoint - World coordinate where the token lands
 * @param recipientLabel - Optional ally name when gifting in co-op
 * @returns Updated gameplay state, status flag, and feedback message
 */
export function dropStandalonePassive(
  gameplay: GameplayState,
  passiveId: string,
  dropPoint: GridPoint,
  recipientLabel?: string,
): { gameplay: GameplayState; message: string; ok: boolean } {
  const passive = gameplay.passives.find((p) => p.id === passiveId);
  if (!passive) {
    return { gameplay, message: "Passive not found.", ok: false };
  }
  const nextPassives = gameplay.passives.filter((p) => p.id !== passiveId);
  const pickupId = `dropped-passive-${passive.id}-${gameplay.nextEffectId}`;
  const tokenPickup: WorldItemPickup = {
    hidden: false,
    id: pickupId,
    item: {
      attachedPassiveIds: [passive.id],
      attackBonus: 0,
      color: passive.color,
      description: passive.description,
      flavor: "A crystallized combat passive.",
      id: `passive-token-${passive.id}`,
      maxHealthBonus: 0,
      moveSpeedBonus: 0,
      name: passive.name,
      rarity: "rare",
      shortTag: passive.name,
    },
    onPickup: { passives: [passive] },
    point: { ...dropPoint },
  };
  const message = recipientLabel
    ? `Sent ${passive.name} to ${recipientLabel}.`
    : `Dropped ${passive.name}.`;

  return {
    gameplay: {
      ...gameplay,
      itemPickups: [...gameplay.itemPickups, tokenPickup],
      nextEffectId: gameplay.nextEffectId + 1,
      passives: nextPassives,
      toast: {
        accentColor: passive.color,
        body: recipientLabel
          ? `${passive.name} landed beside ${recipientLabel}.`
          : `${passive.name} is on the ground for you or an ally to pick up.`,
        remainingSeconds: 3,
        title: recipientLabel
          ? `Gifted · ${passive.name}`
          : `Dropped · ${passive.name}`,
      },
    },
    message,
    ok: true,
  };
}

/**
 * Grants a custom item immediately (bypassing the ground pickup) and applies
 * its flat stat bonuses and attached `ItemPickupEffects`.
 * @param gameplay - Current gameplay state
 * @param item - Item definition to grant
 * @param onPickup - Optional effect bundle attached to the item
 * @returns Updated gameplay state and any HP heal from `maxHealthBonus`
 */
export function grantDebugItem(
  gameplay: GameplayState,
  item: ItemDefinition,
  onPickup?: ItemPickupEffects,
): { gameplay: GameplayState; healAmount: number } {
  const collectedItems = [...gameplay.collectedItems, item];
  const stats = computeDerivedStats(
    gameplay.level,
    collectedItems,
    gameplay.affinityPath,
    DEFAULT_WANDERER_CONFIG,
    gameplay.allocatedStats,
    gameplay.activeCustomPassives ?? [],
    getChosenCustomEvolution(gameplay),
    gameplay.evolutionTier,
    gameplay.evolutionFormId,
    gameplay.evolutionTier2FormId,
    gameplay.evolutionTier3FormId,
  );
  let next: GameplayState = {
    ...gameplay,
    collectedItems,
    runStats: {
      ...gameplay.runStats,
      itemsFound: gameplay.runStats.itemsFound + 1,
    },
    stats,
    toast: {
      accentColor: item.color,
      body: item.description,
      id: `granted-relic:${item.id}:${gameplay.nextEffectId}`,
      remainingSeconds: 3.6,
      target: {
        page: "Boosts",
        relicId: item.id,
      },
      title: `Granted · ${item.name}`,
    },
  };
  if (onPickup) {
    next = applyItemPickupEffects(next, onPickup);
  }
  return { gameplay: next, healAmount: Math.max(0, item.maxHealthBonus) };
}

/**
 * Drops a custom item pedestal into the world at `point` with optional
 * passive/trigger/modifier effects attached on pickup.
 * @param gameplay - Current gameplay state
 * @param item - Item definition displayed on the pedestal
 * @param point - World coordinate to drop the pedestal
 * @param onPickup - Optional effect bundle applied when walked over
 * @returns Updated gameplay state containing the new world item pickup
 */
export function spawnDebugItem(
  gameplay: GameplayState,
  item: ItemDefinition,
  point: GridPoint,
  onPickup?: ItemPickupEffects,
): GameplayState {
  const pickup: WorldItemPickup = {
    hidden: false,
    id: `debug-item-${gameplay.nextEffectId}`,
    item,
    onPickup,
    point: { ...point },
  };
  return {
    ...gameplay,
    itemPickups: [...gameplay.itemPickups, pickup],
    nextEffectId: gameplay.nextEffectId + 1,
  };
}

/**
 * Spawns an enemy directly at `point` for sandbox/admin combat testing.
 * @param gameplay - Current gameplay state
 * @param kind - Enemy archetype (`slime`, `sprite`, `meadow-boss`)
 * @param point - World spawn coordinate
 * @param isAlpha - Whether to spawn as an Alpha variant
 * @returns Updated gameplay state with the spawned enemy
 */
export function spawnDebugEnemy(
  gameplay: GameplayState,
  kind: EnemyArchetype["kind"],
  point: GridPoint,
  isAlpha = false,
): GameplayState {
  const arch = ENEMY_ARCHETYPES[kind];
  const maxHealth = isAlpha
    ? Math.round(arch.maxHealth * 1.75)
    : arch.maxHealth;
  const spawned: EnemyInstance = {
    attackCooldownSeconds: 0.5,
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
    health: maxHealth,
    hitFlashSeconds: 0,
    hitRecoilDir: { x: 0, y: 0 },
    homePoint: { ...point },
    id: `debug-${kind}-${gameplay.nextEffectId}`,
    isAlpha,
    isBoss: arch.isBoss,
    kind,
    marks: [],
    maxHealth,
    name: isAlpha ? `Alpha ${arch.name}` : arch.name,
    patrolPhase: gameplay.nextEffectId * 0.7,
    poisonDamagePerSecond: 0,
    poisonRemainingSeconds: 0,
    poisonStacks: 0,
    poisonTickAccumulator: 0,
    position: { ...point },
    ring: arch.ring,
    stunRemainingSeconds: 0,
    telegraphRemainingSeconds: 0,
    telegraphTarget: null,
    velocity: { x: 0, y: 0 },
  };
  return {
    ...gameplay,
    enemies: [...gameplay.enemies, spawned],
    nextEffectId: gameplay.nextEffectId + 1,
  };
}

/**
 * Spawns a custom Enemy Lab construct at the given world point with its full
 * movement behavior, interaction traits, and Power Lab loadout.
 * @param gameplay - Current gameplay state
 * @param blueprint - Authored enemy construct blueprint
 * @param point - World spawn coordinates
 * @param splitGeneration - Optional split depth (`0` for original)
 * @returns Updated gameplay state with the spawned enemy construct
 */
/**
 * Maps an authored Enemy Lab construct blueprint to its shipped hand-drawn
 * visual set key when one exists so Enemy Lab spawns & debug summons match
 * the live world artwork instead of falling back to procedural shapes.
 */
function resolveConstructVisualSetKey(
  blueprint: EnemyConstructBlueprint,
):
  | "acorn-sproutling"
  | "rootcaller"
  | "loam-burrower"
  | "stoneback-mimic"
  | "mushroom-archer"
  | "moss-slime"
  | "training-dummy"
  | undefined {
  if (blueprint.id === "preset-brood-caller-swarmer") {
    return "acorn-sproutling";
  }
  if (blueprint.id.endsWith("-swarmer")) return "moss-slime";
  switch (blueprint.id) {
    case "preset-brood-caller":
      return "rootcaller";
    case "preset-burrow-mole":
      return "loam-burrower";
    case "preset-chest-mimic":
      return "stoneback-mimic";
    case "preset-target-dummy":
      return "training-dummy";
    case "preset-thorn-skirmisher":
      return "mushroom-archer";
    default:
      return undefined;
  }
}

export function spawnEnemyConstruct(
  gameplay: GameplayState,
  blueprint: EnemyConstructBlueprint,
  point: GridPoint,
  splitGeneration = 0,
): GameplayState {
  const cloned = cloneEnemyConstruct(blueprint);
  const arch = ENEMY_ARCHETYPES[cloned.baseKind];
  const idNum = gameplay.nextEffectId;
  const visualSetKey = resolveConstructVisualSetKey(cloned);
  const spawned: EnemyInstance = {
    attackCooldownSeconds: 0.6,
    behaviorState: createInitialBehaviorRuntime(cloned, idNum, splitGeneration),
    bleedDamagePerSecond: 0,
    bleedRemainingSeconds: 0,
    bleedTickAccumulator: 0,
    burnDamagePerSecond: 0,
    burnRemainingSeconds: 0,
    burnTickAccumulator: 0,
    chillRemainingSeconds: 0,
    confusionBuildup: 0,
    confusionRemainingSeconds: 0,
    construct: cloned,
    ...(cloned.id.endsWith("-swarmer") ? { encounterRewardXp: 0 } : {}),
    facing: 1,
    health: cloned.stats.maxHealth,
    hitFlashSeconds: 0,
    hitRecoilDir: { x: 0, y: 0 },
    homePoint: { ...point },
    id: `construct-${cloned.id}-${idNum}`,
    isAlpha: false,
    isBoss: arch.isBoss,
    kind: cloned.baseKind,
    marks: [],
    maxHealth: cloned.stats.maxHealth,
    name: cloned.name,
    patrolPhase: idNum * 0.7,
    poisonDamagePerSecond: 0,
    poisonRemainingSeconds: 0,
    poisonStacks: 0,
    poisonTickAccumulator: 0,
    position: { ...point },
    ring: arch.ring,
    stunRemainingSeconds: 0,
    telegraphRemainingSeconds: 0,
    telegraphTarget: null,
    velocity: { x: 0, y: 0 },
    ...(visualSetKey ? { visualSet: getEnemyVisualSet(visualSetKey) } : {}),
  };
  return {
    ...gameplay,
    enemies: [...gameplay.enemies, spawned],
    nextEffectId: idNum + 1,
  };
}

/**
 * Forces spawned Enemy Lab construct(s) to immediately execute their active
 * attack pattern (`spiral-barrage`, `cross-volley`, `mortar-lob`, `summon-adds`,
 * melee, ranged, beam, area, ward, or pulse) toward `playerPos`, rotating
 * `nextPowerSlotIndex` and `patternStep` on each call.
 *
 * @param gameplay - Current gameplay state
 * @param playerPos - Current player position used as target
 * @param resolveCollision - World collision clamp for summoned minions
 * @param targetEnemyId - Optional single enemy ID; when omitted, triggers every spawned construct
 * @returns Updated gameplay state and how many enemies fired
 */
export function triggerEnemyConstructAttack(
  gameplay: GameplayState,
  playerPos: GridPoint,
  resolveCollision: (point: GridPoint) => GridPoint = (p) => p,
  targetEnemyId?: string,
): { gameplay: GameplayState; triggeredCount: number } {
  const nextIdRef = { value: gameplay.nextEffectId };
  const nextProjectiles = [...gameplay.projectiles];
  const nextGroundHazards = [...gameplay.groundHazards];
  const nextEffects = [...gameplay.activeEffects];
  const pendingSummons: Array<{
    blueprint: EnemyConstructBlueprint;
    count: number;
    origin: GridPoint;
    ring: 1 | 2 | 3;
  }> = [];
  let triggeredCount = 0;

  const updatedEnemies = gameplay.enemies.map((enemy) => {
    if (targetEnemyId && enemy.id !== targetEnemyId) return enemy;
    if (!enemy.construct || !enemy.behaviorState) return enemy;
    if (enemy.health <= 0) return enemy;
    const slots = enemy.construct.powerSlots;
    if (slots.length === 0) return enemy;

    const slotIndex = enemy.behaviorState.nextPowerSlotIndex % slots.length;
    const slot = slots[slotIndex];
    if (!slot) return enemy;

    const exec = executeEnemyPowerSlot(
      slot,
      enemy.position,
      playerPos,
      enemy.construct.stats.attackDamage,
      enemy.construct.accentColor,
      nextIdRef,
      enemy.behaviorState.patternStep,
    );
    nextProjectiles.push(...exec.projectiles);
    nextGroundHazards.push(...exec.groundHazards);
    nextEffects.push(...exec.effects);
    if (exec.summonedAdds > 0) {
      pendingSummons.push({
        blueprint: enemy.construct,
        count: exec.summonedAdds,
        origin: { ...enemy.position },
        ring: enemy.ring,
      });
    }
    triggeredCount += 1;

    const dx = playerPos.x - enemy.position.x;
    return {
      ...enemy,
      attackCooldownSeconds: enemy.construct.stats.attackCooldownSeconds,
      behaviorState: {
        ...enemy.behaviorState,
        barrierAmount: enemy.behaviorState.barrierAmount + exec.barrierGain,
        nextPowerSlotIndex: (slotIndex + 1) % slots.length,
        patternStep: enemy.behaviorState.patternStep + 1,
      },
      facing:
        Math.abs(dx) > 0.05 ? ((dx > 0 ? 1 : -1) as -1 | 1) : enemy.facing,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
    };
  });

  let nextGameplay: GameplayState = {
    ...gameplay,
    activeEffects: nextEffects,
    enemies: updatedEnemies,
    groundHazards: nextGroundHazards,
    nextEffectId: nextIdRef.value,
    projectiles: nextProjectiles,
  };

  for (const sum of pendingSummons) {
    const minionBp = createSwarmerMinionBlueprint(sum.blueprint);
    for (let i = 0; i < sum.count; i += 1) {
      const angle = (i / Math.max(1, sum.count)) * Math.PI * 2;
      const pt = resolveCollision({
        x: sum.origin.x + Math.cos(angle) * 1.35,
        y: sum.origin.y + Math.sin(angle) * 1.35,
      });
      nextGameplay = spawnEnemyConstruct(nextGameplay, minionBp, pt, 1);
    }
  }

  return { gameplay: nextGameplay, triggeredCount };
}

/**
 * Casts an equipped active ability by slot index (`0..2`) if off cooldown
 * (or has a charge available) and affordable. Recasting a recallable ranged
 * ability while its projectiles are active recalls them instead of spending mana.
 * @param gameplay - Current gameplay state
 * @param slotIndex - Zero-based ability bar slot index
 * @param playerPos - Current player world position
 * @param aimDir - Current aim vector
 * @param playerMana - Current player mana
 * @param resolveCollision - World collision resolver
 * @returns Updated gameplay, mana spent, heal amount, and emitted events
 */
export function castEquippedAbility(
  gameplay: GameplayState,
  slotIndex: number,
  playerPos: GridPoint,
  aimDir: GridPoint,
  playerMana: number,
  resolveCollision: (point: GridPoint) => GridPoint = (p) => p,
  rng: () => number = Math.random,
  testAbility?: ActiveAbilityDefinition,
): {
  domainEvents?: WanderersDomainEvent[];
  events: GameplayEvent[];
  gameplay: GameplayState;
  manaSpent: number;
  playerHealAmount: number;
} {
  const ability = testAbility ?? getEquippedAbilityInSlot(gameplay, slotIndex);
  if (
    !ability ||
    gameplay.runStatus === "dead" ||
    gameplay.runStatus === "downed" ||
    gameplay.evolutionRuntime?.obeliskForm
  ) {
    return { events: [], gameplay, manaSpent: 0, playerHealAmount: 0 };
  }

  // Recast-to-recall shortcut for recallable ranged abilities
  if (
    ability.effect.kind === "ranged-cast" &&
    ability.effect.modifiers.some((m) => m.kind === "recall")
  ) {
    const recalled = recallActiveProjectiles(gameplay, playerPos);
    if (recalled.recalledCount > 0) {
      return {
        events: ["projectile-recalled"],
        gameplay: recalled.gameplay,
        manaSpent: 0,
        playerHealAmount: 0,
      };
    }
  }

  const chargeState = gameplay.abilityCharges[ability.id];
  const canCast = chargeState
    ? chargeState.charges > 0
    : (gameplay.abilityCooldowns[ability.id] ?? 0) <= 0;

  if (!canCast || playerMana < ability.manaCost) {
    return { events: [], gameplay, manaSpent: 0, playerHealAmount: 0 };
  }

  const evolutionCast = castEvolutionAbility(
    gameplay,
    ability.id,
    playerPos,
    aimDir,
    ability.color,
  );
  if (evolutionCast) {
    const cooldown = computeScaledCooldownSeconds(
      ability.cooldownSeconds,
      gameplay.stats,
    );
    return {
      // The queued steps play their own sounds when they land.
      events: [],
      gameplay: {
        ...evolutionCast.gameplay,
        abilityCooldowns: {
          ...evolutionCast.gameplay.abilityCooldowns,
          [ability.id]: Math.max(
            cooldown * 0.5,
            cooldown - evolutionCast.cooldownRefundSeconds,
          ),
        },
      },
      manaSpent: ability.manaCost,
      playerHealAmount: 0,
    };
  }

  if (ability.powerRecipe) {
    const runtime = gameplay.powerLab ?? createInitialPowerLabRuntime();
    const recipeExec = executeRecipeCast(
      gameplay,
      runtime,
      ability.powerRecipe,
      "player",
      playerPos,
      aimDir,
      0,
      resolveCollision,
      rng,
      undefined,
      { visualSet: ability.visualSet },
    );
    if (recipeExec.rejected) {
      return {
        domainEvents: recipeExec.domainEvents,
        events: [],
        gameplay: { ...gameplay, powerLab: recipeExec.runtime },
        manaSpent: 0,
        playerHealAmount: 0,
      };
    }
    const nextCharges = chargeState
      ? {
          ...recipeExec.gameplay.abilityCharges,
          [ability.id]: consumeAbilityCharge(chargeState),
        }
      : recipeExec.gameplay.abilityCharges;
    const nextCooldowns = chargeState
      ? recipeExec.gameplay.abilityCooldowns
      : {
          ...recipeExec.gameplay.abilityCooldowns,
          [ability.id]: computeScaledCooldownSeconds(
            ability.cooldownSeconds,
            recipeExec.gameplay.stats,
          ),
        };
    const refreshedRecipeGameplay = applyBriarGuillotineNearbyKillRefresh(
      gameplay.enemies,
      {
        ...recipeExec.gameplay,
        abilityCharges: nextCharges,
        abilityCooldowns: nextCooldowns,
        powerLab: recipeExec.runtime,
      },
      playerPos,
    );
    return {
      domainEvents: recipeExec.domainEvents,
      events: ["ability-cast", ...recipeExec.legacyEvents],
      gameplay: refreshedRecipeGameplay,
      manaSpent: ability.manaCost,
      playerHealAmount: recipeExec.playerHealAmount,
    };
  }

  const exec = executeAbilityEffect(
    gameplay,
    ability.effect,
    playerPos,
    aimDir,
    resolveCollision,
    rng,
  );
  const nextCharges = chargeState
    ? {
        ...exec.gameplay.abilityCharges,
        [ability.id]: consumeAbilityCharge(chargeState),
      }
    : exec.gameplay.abilityCharges;
  const nextCooldowns = chargeState
    ? exec.gameplay.abilityCooldowns
    : {
        ...exec.gameplay.abilityCooldowns,
        [ability.id]: computeScaledCooldownSeconds(
          ability.cooldownSeconds,
          exec.gameplay.stats,
        ),
      };

  const nextCastGameplay = applyBriarGuillotineNearbyKillRefresh(
    gameplay.enemies,
    {
      ...exec.gameplay,
      abilityCharges: nextCharges,
      abilityCooldowns: nextCooldowns,
    },
    playerPos,
  );

  return {
    events: ["ability-cast", ...exec.events],
    gameplay: nextCastGameplay,
    manaSpent: ability.manaCost,
    playerHealAmount: exec.playerHealAmount,
  };
}

/**
 * Registers a passive upgrade (crit, status-conditional damage, execute, lifesteal, evasion).
 * @param gameplay - Current gameplay state
 * @param passive - Passive definition to add
 * @returns Updated gameplay state
 */
export function addPassive(
  gameplay: GameplayState,
  passive: PassiveDefinition,
): GameplayState {
  if (gameplay.passives.some((p) => p.id === passive.id)) {
    return gameplay;
  }
  return {
    ...gameplay,
    passives: [...gameplay.passives, passive],
  };
}

/**
 * Registers an event-driven cooldown or charge-refund rule.
 * @param gameplay - Current gameplay state
 * @param rule - Cooldown refund rule to register
 * @returns Updated gameplay state
 */
export function addCooldownRefundRule(
  gameplay: GameplayState,
  rule: CooldownRefundRule,
): GameplayState {
  if (gameplay.cooldownRefundRules.some((r) => r.id === rule.id)) {
    return gameplay;
  }
  return {
    ...gameplay,
    cooldownRefundRules: [...gameplay.cooldownRefundRules, rule],
  };
}

/**
 * Applies all matching cooldown & charge-refund rules for `event`.
 * @param gameplay - Current gameplay state
 * @param event - Combat event that just occurred
 * @returns Updated gameplay state with refunded cooldowns and charges
 */
export function applyCooldownRefundsForEvent(
  gameplay: GameplayState,
  event: CooldownRefundEvent,
): GameplayState {
  const matching = gameplay.cooldownRefundRules.filter(
    (r) =>
      r.onEvent === event && (gameplay.cooldownRefundCooldowns[r.id] ?? 0) <= 0,
  );
  if (matching.length === 0) return gameplay;

  let novaCooldownSeconds = gameplay.novaCooldownSeconds;
  let rangedCooldownSeconds = gameplay.rangedCooldownSeconds;
  const abilityCooldowns = { ...gameplay.abilityCooldowns };
  const abilityCharges = { ...gameplay.abilityCharges };
  const refundCds = { ...gameplay.cooldownRefundCooldowns };

  for (const rule of matching) {
    if (rule.internalCooldownSeconds > 0) {
      refundCds[rule.id] = rule.internalCooldownSeconds;
    }
    const sec = rule.refundSeconds ?? 0;
    const pct = rule.refundPercent ?? 0;
    const chg = rule.refundCharges ?? 0;

    if (rule.target === "nova" || rule.target === "all-abilities") {
      novaCooldownSeconds = applyCooldownRefund(novaCooldownSeconds, sec, pct);
    }
    if (rule.target === "ranged") {
      rangedCooldownSeconds = applyCooldownRefund(
        rangedCooldownSeconds,
        sec,
        pct,
      );
    }
    if (rule.target === "all-abilities") {
      for (const [id, cd] of Object.entries(abilityCooldowns)) {
        abilityCooldowns[id] = applyCooldownRefund(cd, sec, pct);
      }
      for (const [id, ch] of Object.entries(abilityCharges)) {
        abilityCharges[id] = refundAbilityCharges(ch, sec, pct, chg);
      }
    }
  }

  return {
    ...gameplay,
    abilityCharges,
    abilityCooldowns,
    cooldownRefundCooldowns: refundCds,
    novaCooldownSeconds,
    rangedCooldownSeconds,
  };
}

/**
 * Activates or refreshes a player-centered aura from `AURA_CATALOG`, folding
 * in all persistent `auraModifiers` (size, tick-speed, potency, status).
 * @param gameplay - Current gameplay state
 * @param auraId - Catalog aura identifier
 * @returns Updated gameplay state with the active aura
 */
export function activateAura(
  gameplay: GameplayState,
  auraId: AuraCatalogId,
): GameplayState {
  const def = AURA_CATALOG[auraId];
  if (!def) return gameplay;
  const id = `aura-${auraId}-${gameplay.nextEffectId}`;
  const created = createAuraInstance(def, gameplay.auraModifiers, id);
  const filtered = gameplay.activeAuras.filter(
    (a) => a.definitionId !== auraId,
  );
  return {
    ...gameplay,
    activeAuras: [...filtered, created],
    nextEffectId: gameplay.nextEffectId + 1,
  };
}

/**
 * Appends persistent aura modifiers (size, tick-speed, potency, duration, status)
 * and recomposes all currently active auras immediately.
 * @param gameplay - Current gameplay state
 * @param modifiers - Aura modifiers to attach
 * @returns Updated gameplay state
 */
export function addAuraModifiers(
  gameplay: GameplayState,
  modifiers: readonly AuraModifier[],
): GameplayState {
  if (modifiers.length === 0) return gameplay;
  const nextModifiers = [...gameplay.auraModifiers, ...modifiers];
  const recomposed = gameplay.activeAuras.map((aura) => {
    const def = AURA_CATALOG[aura.definitionId as AuraCatalogId];
    if (!def) return aura;
    const rebuilt = createAuraInstance(def, nextModifiers, aura.id);
    return {
      ...rebuilt,
      remainingSeconds: Math.min(
        rebuilt.durationSeconds,
        aura.remainingSeconds,
      ),
    };
  });
  return {
    ...gameplay,
    activeAuras: recomposed,
    auraModifiers: nextModifiers,
  };
}

/**
 * Recalls all active outbound recallable player projectiles back toward `playerPos`.
 * @param gameplay - Current gameplay state
 * @param playerPos - Current player world position
 * @returns Updated gameplay state and count of recalled projectiles
 */
export function recallActiveProjectiles(
  gameplay: GameplayState,
  playerPos: GridPoint,
): { gameplay: GameplayState; recalledCount: number } {
  const res = recallPlayerProjectiles(gameplay.playerProjectiles, playerPos);
  if (res.recalledCount === 0) {
    return { gameplay, recalledCount: 0 };
  }
  return {
    gameplay: {
      ...gameplay,
      playerProjectiles: res.projectiles,
    },
    recalledCount: res.recalledCount,
  };
}

/**
 * Adds a passive trigger / artifact proc (`on-dodge`, `on-hit`, `on-kill`, `on-hurt`, `periodic`).
 * @param gameplay - Current gameplay state
 * @param trigger - Passive trigger definition to register
 * @returns Updated gameplay state
 */
export function addPassiveTrigger(
  gameplay: GameplayState,
  trigger: PassiveTriggerDefinition,
): GameplayState {
  if (gameplay.passiveTriggers.some((t) => t.id === trigger.id)) {
    return gameplay;
  }
  return {
    ...gameplay,
    passiveTriggers: [...gameplay.passiveTriggers, trigger],
  };
}

/**
 * Evaluates and fires all registered passive triggers matching `condition`
 * whose individual cooldown has elapsed.
 * @param gameplay - Current gameplay state
 * @param condition - Trigger event that just occurred
 * @param playerPos - Current player world position
 * @param aimDir - Current aim vector
 * @param resolveCollision - World collision resolver
 * @param rng - Optional RNG for probabilistic triggers
 * @returns Updated gameplay state, heal amount, and emitted events
 */
export function firePassiveTriggers(
  gameplay: GameplayState,
  condition: TriggerCondition,
  playerPos: GridPoint,
  aimDir: GridPoint = { x: 1, y: 0 },
  resolveCollision: (point: GridPoint) => GridPoint = (p) => p,
  rng: () => number = Math.random,
): {
  events: GameplayEvent[];
  gameplay: GameplayState;
  playerHealAmount: number;
} {
  let current = gameplay;
  let totalHeal = 0;
  const emitted: GameplayEvent[] = [];

  for (const trigger of gameplay.passiveTriggers) {
    if (trigger.trigger !== condition) continue;
    if ((current.triggerCooldowns[trigger.id] ?? 0) > 0) continue;
    const chance = trigger.chance ?? 1;
    if (chance < 1 && rng() >= chance) continue;

    const exec = executeAbilityEffect(
      current,
      trigger.effect,
      playerPos,
      aimDir,
      resolveCollision,
      rng,
    );
    const cd =
      condition === "periodic"
        ? (trigger.intervalSeconds ?? trigger.cooldownSeconds)
        : trigger.cooldownSeconds;
    current = {
      ...exec.gameplay,
      triggerCooldowns: {
        ...exec.gameplay.triggerCooldowns,
        [trigger.id]: cd,
      },
    };
    totalHeal += exec.playerHealAmount;
    emitted.push(...exec.events);
  }

  return { events: emitted, gameplay: current, playerHealAmount: totalHeal };
}

/** Optional configuration applied when summoning a companion. */
export interface SummonCompanionOptions {
  /** Optional pack formation to switch to immediately on summon. */
  formation?: PackFormation;
  /** Optional modifiers scoped strictly to this summoned companion (never stacked onto the pack). */
  personalModifiers?: readonly CompanionModifier[];
  /** Optional relation bonds to attach and hydrate on the summoned companion. */
  relations?: readonly CompanionRelationKind[];
  /** Optional world collision clamp for the companion spawn point. */
  resolveCollision?: (point: GridPoint) => GridPoint;
  /** Optional extra on-hit statuses merged onto the summoned companion. */
  statuses?: readonly MeleeStatusApplication[];
}

/**
 * Computes the effective maximum companion cap from persistent pack modifiers
 * plus deduplicated `+Slot` bonuses declared on currently equipped hotbar abilities.
 * @param gameplay - Current gameplay state
 * @returns Clamped effective max companion count
 */
export function computeEffectiveMaxCompanions(
  gameplay: Pick<
    GameplayState,
    "companionModifiers" | "equippedAbilities" | "equippedAbilitySlotMap"
  >,
): number {
  const slotMap = gameplay.equippedAbilitySlotMap;
  const equipped = slotMap
    ? HOTBAR_SLOT_INDICES.map((idx) => slotMap[idx]).filter(
        (ab): ab is ActiveAbilityDefinition => Boolean(ab),
      )
    : gameplay.equippedAbilities;

  const abilityCapMods: CompanionModifier[] = [];
  for (const ab of equipped) {
    if (ab.effect.kind === "summon-companion" && ab.effect.modifiers) {
      for (const mod of ab.effect.modifiers) {
        if (mod.kind === "capacity") {
          abilityCapMods.push(mod);
        }
      }
    } else if (ab.powerRecipe?.delivery === "companion") {
      for (const node of ab.powerRecipe.nodes) {
        if (node.featureId === "companion-mod:extraCompanionSlot") {
          abilityCapMods.push({ bonusSlots: 1, kind: "capacity" });
        }
      }
    }
  }
  return computeMaxCompanions([
    ...gameplay.companionModifiers,
    ...abilityCapMods,
  ]);
}

/**
 * Summons a new companion of `archetypeId` up to `gameplay.maxCompanions`,
 * applying all active global `companionModifiers` automatically and hydrating
 * any innate or requested companion relation bonds (`carrier`, `link`, etc.).
 * @param gameplay - Current gameplay state
 * @param archetypeId - Key from `COMPANION_ARCHETYPES`
 * @param playerPos - Current player world coordinate
 * @param options - Optional formation, personal modifiers, relation bonds, and bonus statuses
 * @returns Updated gameplay state (unchanged if already at companion capacity)
 */
export function summonCompanion(
  gameplay: GameplayState,
  archetypeId: CompanionArchetypeId,
  playerPos: GridPoint,
  options?: SummonCompanionOptions,
): GameplayState {
  const maxCap = Math.max(1, gameplay.maxCompanions);
  const permanentCompanions = gameplay.companions.filter((c) => !c.isTemporary);
  if (permanentCompanions.length >= maxCap) {
    return gameplay;
  }
  const archetype = COMPANION_ARCHETYPES[archetypeId];
  const nextIdRef = { value: gameplay.nextEffectId };
  const totalAfter = gameplay.companions.length + 1;
  const personalMods = (options?.personalModifiers ?? []).filter(
    (m) => m.kind !== "capacity",
  );
  const anchorPos = options?.resolveCollision
    ? options.resolveCollision(playerPos)
    : playerPos;
  let created = createCompanionInstance(
    archetype,
    [...gameplay.companionModifiers, ...personalMods],
    anchorPos,
    gameplay.companions.length,
    totalAfter,
    nextIdRef,
  );
  if (options?.resolveCollision) {
    created = {
      ...created,
      position: options.resolveCollision(created.position),
    };
  }
  if (personalMods.length > 0) {
    created = {
      ...created,
      personalModifiers: personalMods.map((m) => ({
        ...m,
        scope: "personal" as const,
        targetCompanionId: created.id,
      })),
    };
  }
  if (options?.relations && options.relations.length > 0) {
    created = hydrateCompanionRelations(created, options.relations);
  }
  if (options?.statuses && options.statuses.length > 0) {
    created = {
      ...created,
      statusEffects: mergeStatuses(created.statusEffects, options.statuses),
    };
  }
  const nextComp: CompanionInstance = { ...created, ownerPlayerId: "player" };
  let nextPowerLab = gameplay.powerLab;
  if (
    nextComp.relations?.includes("link") ||
    nextComp.relations?.includes("breeder")
  ) {
    const baseRuntime = nextPowerLab ?? createInitialPowerLabRuntime();
    const baseRel =
      baseRuntime.companionRelationState ??
      createInitialCompanionRelationState();
    const shouldAddLink =
      nextComp.relations.includes("link") &&
      !baseRel.links.some((l) => l.companionId === nextComp.id);
    nextPowerLab = {
      ...baseRuntime,
      companionRelationState: shouldAddLink
        ? {
            ...baseRel,
            links: [
              ...baseRel.links,
              {
                beamHalfWidth: 0.45,
                companionId: nextComp.id,
                damagePerTick: Math.max(
                  6,
                  Math.round(nextComp.stats.attackDamage * 0.65),
                ),
                playerId: "player",
                tickIntervalSeconds: 0.45,
                tickRemainingSeconds: 0.1,
              },
            ],
          }
        : baseRel,
    };
  }
  return {
    ...gameplay,
    companions: [...gameplay.companions, nextComp],
    nextEffectId: nextIdRef.value,
    packFormation: options?.formation ?? gameplay.packFormation ?? "flank",
    powerLab: nextPowerLab,
  };
}

/**
 * Updates the active tactical formation (`flank`, `vanguard`, `orbit`, `ring`)
 * governing where companions anchor around the player.
 * @param gameplay - Current gameplay state
 * @param formation - Target pack formation
 * @returns Updated gameplay state
 */
export function setPackFormation(
  gameplay: GameplayState,
  formation: PackFormation,
): GameplayState {
  return {
    ...gameplay,
    packFormation: formation,
  };
}

/**
 * Applies a timed buff to all active companions and optionally infuses their
 * attacks with bonus elemental statuses for reaction priming.
 * @param gameplay - Current gameplay state
 * @param buff - Timed companion buff (`frenzy`, `haste`, `shield`, `stun`)
 * @param infuseStatuses - Optional statuses merged onto every active companion
 * @returns Updated gameplay state
 */
export function infuseCompanions(
  gameplay: GameplayState,
  buff: Omit<CompanionBuff, "remainingSeconds">,
  infuseStatuses?: readonly MeleeStatusApplication[],
): GameplayState {
  const next = applyCompanionBuff(gameplay, buff);
  if (!infuseStatuses || infuseStatuses.length === 0) return next;
  return {
    ...next,
    companions: next.companions.map((comp) => ({
      ...comp,
      statusEffects: mergeStatuses(comp.statusEffects, infuseStatuses),
    })),
  };
}

/**
 * Issues a Pack Command (`focus-target` on the best enemy near the aim line, or
 * `move-to` ahead if no enemy is in range), stamps a Pack Mark on the target,
 * and grants a brief haste surge so the entire pack converges together.
 * @param gameplay - Current gameplay state
 * @param playerPos - Current player position
 * @param aimDir - Normalized aim direction
 * @param options - Radius, mark kind, haste duration, and accent color
 * @returns Updated gameplay state with active commands, mark, and visual cue
 */
export function commandCompanions(
  gameplay: GameplayState,
  playerPos: GridPoint,
  aimDir: GridPoint,
  options?: {
    color?: string;
    focusRadius?: number;
    hasteSeconds?: number;
    markKind?: EnemyMarkKind;
  },
): GameplayState {
  const focusRadius = options?.focusRadius ?? 10.5;
  const hasteSeconds = options?.hasteSeconds ?? 3.0;
  const color = options?.color ?? "#f59e0b";
  const dir = normalizeDir(aimDir);
  const bestEnemyId =
    pickBestTargetAlongAim(playerPos, dir, gameplay.enemies, focusRadius)?.id ??
    null;

  const baseRuntime = gameplay.powerLab ?? createInitialPowerLabRuntime();
  const baseRel =
    baseRuntime.companionRelationState ?? createInitialCompanionRelationState();
  const targetPoint = {
    x: playerPos.x + dir.x * 4.5,
    y: playerPos.y + dir.y * 4.5,
  };
  const nextIdRef = { value: gameplay.nextEffectId };
  const floatingTexts = [...gameplay.floatingTexts];
  const activeEffects = [...gameplay.activeEffects];

  const orders: CompanionCommandOrder[] = gameplay.companions.map((comp) =>
    bestEnemyId
      ? {
          companionId: comp.id,
          enemyId: bestEnemyId,
          issuedAtTick: baseRel.tick,
          kind: "focus-target",
        }
      : {
          companionId: comp.id,
          issuedAtTick: baseRel.tick,
          kind: "move-to",
          point: targetPoint,
        },
  );

  let nextEnemies = gameplay.enemies;
  if (bestEnemyId) {
    const markKind: EnemyMarkKind = options?.markKind ?? "ink-mark";
    nextEnemies = gameplay.enemies.map((enemy) => {
      if (enemy.id !== bestEnemyId) return enemy;
      pushFloatingText(
        floatingTexts,
        nextIdRef,
        enemy.position,
        "PACK MARK",
        color,
        "normal",
      );
      pushRingEffect(
        activeEffects,
        nextIdRef,
        "pack-cmd",
        enemy.position,
        1.35,
        color,
        0.45,
        null,
      );
      return {
        ...enemy,
        marks: applyMarkToList(enemy.marks, {
          damageScalePerStack: 0.35,
          durationSeconds: 5.5,
          kind: markKind,
          maxStacks: 3,
          stacks: 1,
        }),
      };
    });
  } else {
    pushRingEffect(
      activeEffects,
      nextIdRef,
      "pack-move",
      targetPoint,
      1.1,
      color,
      0.45,
      null,
    );
  }

  const nextCompanions = gameplay.companions.map((comp) =>
    hasteSeconds > 0
      ? applyBuffToCompanion(comp, {
          durationSeconds: hasteSeconds,
          kind: "haste",
          magnitude: 0.35,
        })
      : comp,
  );

  return {
    ...gameplay,
    activeEffects,
    companions: nextCompanions,
    enemies: nextEnemies,
    floatingTexts,
    nextEffectId: nextIdRef.value,
    powerLab: {
      ...baseRuntime,
      companionRelationState: {
        ...baseRel,
        commands: orders,
      },
    },
  };
}

/**
 * Recalls all living companions to tight formation around the player, healing
 * them, cleansing stun debuffs, granting a shield buff, and emitting a rally
 * shockwave ring (Wildfrost-inspired tactical recall).
 * @param gameplay - Current gameplay state
 * @param playerPos - Current player position
 * @param options - Heal ratio, shield amount, optional formation switch, shockwave radius, color
 * @returns Updated gameplay state
 */
export function rallyCompanions(
  gameplay: GameplayState,
  playerPos: GridPoint,
  options?: {
    color?: string;
    formation?: PackFormation;
    healRatio?: number;
    shieldAmount?: number;
    shockwaveRadius?: number;
  },
): GameplayState {
  const healRatio = options?.healRatio ?? 0.35;
  const shieldAmount = options?.shieldAmount ?? 24;
  const shockwaveRadius = options?.shockwaveRadius ?? 2.8;
  const color = options?.color ?? "#10b981";
  const formation = options?.formation ?? gameplay.packFormation ?? "flank";
  const nextIdRef = { value: gameplay.nextEffectId };
  const floatingTexts = [...gameplay.floatingTexts];
  const activeEffects = [...gameplay.activeEffects];
  const total = Math.max(1, gameplay.companions.length);

  const nextCompanions = gameplay.companions.map((comp) => {
    if (comp.reviveRemainingSeconds > 0 || comp.health <= 0) return comp;
    const anchor = getCompanionFormationAnchor(
      playerPos,
      comp.slotIndex,
      total,
      comp.combatRole,
      formation,
    );
    const healed = Math.min(
      comp.stats.maxHealth,
      comp.health + Math.max(1, Math.round(comp.stats.maxHealth * healRatio)),
    );
    const cleansed = comp.buffs.filter((b) => b.kind !== "stun");
    const withShield = applyBuffToCompanion(
      { ...comp, buffs: cleansed, health: healed, position: anchor },
      { durationSeconds: 4.5, kind: "shield", magnitude: shieldAmount },
    );
    return withShield;
  });

  if (nextCompanions.length > 0) {
    pushFloatingText(
      floatingTexts,
      nextIdRef,
      playerPos,
      "PACK RALLY",
      color,
      "normal",
    );
  }
  pushRingEffect(
    activeEffects,
    nextIdRef,
    "pack-rally",
    playerPos,
    shockwaveRadius,
    color,
    0.42,
    null,
  );

  return {
    ...gameplay,
    activeEffects,
    companions: nextCompanions,
    floatingTexts,
    nextEffectId: nextIdRef.value,
    packFormation: formation,
  };
}

/**
 * Sacrifices the lowest-HP (or temporary breeder offspring first) living
 * companion for an AoE burst + player heal, also triggering `rebirth` bursts
 * if the companion is bonded with `rebirth`.
 * @param gameplay - Current gameplay state
 * @param playerPos - Current player position
 * @param options - Blast radius, damage multiplier, heal ratio, color, collision resolver
 * @returns Updated gameplay state, player heal amount, and emitted events
 */
export function sacrificeWeakestCompanion(
  gameplay: GameplayState,
  playerPos: GridPoint,
  options?: {
    blastRadius?: number;
    color?: string;
    damageMultiplier?: number;
    healRatio?: number;
    resolveCollision?: (point: GridPoint) => GridPoint;
  },
): {
  events: GameplayEvent[];
  gameplay: GameplayState;
  playerHealAmount: number;
} {
  const living = gameplay.companions.filter(
    (c) => c.health > 0 && c.reviveRemainingSeconds <= 0,
  );
  if (living.length === 0) {
    return { events: [], gameplay, playerHealAmount: 0 };
  }
  // Prefer sacrificing temporary mini-allies first, then lowest-HP persistent companion
  const sorted = [...living].sort((a, b) => {
    const tempDiff =
      Number(Boolean(b.isTemporary)) - Number(Boolean(a.isTemporary));
    if (tempDiff !== 0) return tempDiff;
    return a.health - b.health;
  });
  const target = sorted[0];
  if (!target) return { events: [], gameplay, playerHealAmount: 0 };

  const blastRadius = options?.blastRadius ?? 3.8;
  const damageMultiplier = options?.damageMultiplier ?? 3.2;
  const healRatio = options?.healRatio ?? 0.35;
  const color = options?.color ?? "#ef4444";
  const resolveCollision = options?.resolveCollision ?? ((p) => p);

  const enemyTargets = gameplay.enemies.map((e) => ({
    id: e.id,
    position: e.position,
    radius: ENEMY_ARCHETYPES[e.kind].radius * (e.isAlpha ? 1.28 : 1),
  }));
  const compRef = {
    attackDamage: target.stats.attackDamage,
    health: target.health,
    id: target.id,
    isTemporary: target.isTemporary,
    maxHealth: target.stats.maxHealth,
    ownerPlayerId: target.ownerPlayerId ?? "player",
    position: target.position,
    relations: target.relations,
    reviveRemainingSeconds: target.reviveRemainingSeconds,
    statusEffects: target.statusEffects,
  };
  const burst = executeSacrificeBurst(compRef, enemyTargets, blastRadius);
  const scaleFactor = Math.max(0.5, damageMultiplier / 3.2);
  const scaledBurstHits = (burst?.hits ?? []).map((h) => ({
    ...h,
    damage: Math.max(1, Math.round(h.damage * scaleFactor)),
  }));
  const rebirthHits = target.relations?.includes("rebirth")
    ? evaluateRebirthBurstHits(compRef, enemyTargets).hits
    : [];
  const allHits = [...scaledBurstHits, ...rebirthHits];

  const nextIdRef = { value: gameplay.nextEffectId };
  const floatingTexts = [...gameplay.floatingTexts];
  const activeEffects = [...gameplay.activeEffects];
  const dyingEnemies = [...gameplay.dyingEnemies];
  const events: GameplayEvent[] = [];
  const workingEnemies = [...gameplay.enemies];

  for (const hit of allHits) {
    const idx = workingEnemies.findIndex((e) => e.id === hit.enemyId);
    if (idx === -1) continue;
    const enemy = workingEnemies[idx];
    if (!enemy) continue;
    const dmgRes = damageEnemy(
      enemy,
      hit.damage,
      target.affinity,
      gameplay.stats,
      { x: 1, y: 0 },
      0.85,
      resolveCollision,
      floatingTexts,
      nextIdRef,
      events,
      { extraStatuses: hit.statuses },
    );
    if (dmgRes.enemy) {
      workingEnemies[idx] = dmgRes.enemy;
    } else {
      recordEnemyDeath(
        enemy,
        { x: 1, y: 0 },
        dyingEnemies,
        activeEffects,
        nextIdRef,
      );
      workingEnemies.splice(idx, 1);
    }
  }

  pushRingEffect(
    activeEffects,
    nextIdRef,
    "pack-sac",
    target.position,
    blastRadius,
    color,
    0.45,
    target.affinity,
  );
  pushFloatingText(
    floatingTexts,
    nextIdRef,
    target.position,
    "SACRIFICE!",
    color,
    "heavy",
  );

  // Temporary offspring vanish; persistent companions enter revive cooldown
  const nextCompanions = target.isTemporary
    ? gameplay.companions.filter((c) => c.id !== target.id)
    : gameplay.companions.map((c) =>
        c.id === target.id
          ? {
              ...c,
              health: 0,
              reviveRemainingSeconds: c.stats.reviveSeconds,
            }
          : c,
      );

  const healAmt =
    burst?.healAmount ?? Math.round(target.stats.maxHealth * healRatio);
  if (healAmt > 0) {
    pushFloatingText(
      floatingTexts,
      nextIdRef,
      playerPos,
      `+${healAmt} HP`,
      "#4ade80",
      "normal",
    );
  }

  return {
    events,
    gameplay: {
      ...gameplay,
      activeEffects,
      companions: nextCompanions,
      dyingEnemies,
      enemies: workingEnemies,
      floatingTexts,
      nextEffectId: nextIdRef.value,
    },
    playerHealAmount: healAmt,
  };
}

/**
 * Merges 2+ living companions into a single Alpha Fused Giant combining their
 * stats, statuses, ranged modifiers, and relation bonds with a synergy bonus.
 * @param gameplay - Current gameplay state
 * @param playerPos - Current player position
 * @param synergyBonus - Multiplier applied to merged stats (default `1.3`)
 * @param color - Visual shockwave accent color
 * @returns Updated gameplay state (unchanged if fewer than 2 living companions)
 */
export function fuseActiveCompanions(
  gameplay: GameplayState,
  playerPos: GridPoint,
  synergyBonus = 1.3,
  color = "#a855f7",
): GameplayState {
  const living = gameplay.companions.filter(
    (c) => c.health > 0 && c.reviveRemainingSeconds <= 0,
  );
  if (living.length < 2) return gameplay;
  const plan = evaluateFusionPlan(
    living.map((c) => ({
      attackDamage: c.stats.attackDamage,
      health: c.health,
      id: c.id,
      maxHealth: c.stats.maxHealth,
      position: c.position,
      reviveRemainingSeconds: c.reviveRemainingSeconds,
    })),
    synergyBonus,
  );
  if (!plan) return gameplay;

  const nextIdRef = { value: gameplay.nextEffectId };
  const memberIds = new Set(living.map((c) => c.id));
  const remaining = gameplay.companions.filter((c) => !memberIds.has(c.id));
  const fused = createFusedCompanion(living, plan, remaining.length, nextIdRef);
  if (!fused) return gameplay;
  const activeEffects = [...gameplay.activeEffects];
  const floatingTexts = [...gameplay.floatingTexts];
  pushRingEffect(
    activeEffects,
    nextIdRef,
    "pack-fuse",
    fused.position,
    2.2,
    color,
    0.55,
    fused.affinity,
  );
  pushFloatingText(
    floatingTexts,
    nextIdRef,
    playerPos,
    "ALPHA FUSION!",
    color,
    "heavy",
  );

  return {
    ...gameplay,
    activeEffects,
    companions: [...remaining, { ...fused, ownerPlayerId: "player" }],
    floatingTexts,
    nextEffectId: nextIdRef.value,
  };
}

/**
 * Temporarily possesses/charms the closest enemy in the aim direction within
 * `range`, registering it in `companionRelationState.possessions`.
 * @param gameplay - Current gameplay state
 * @param playerPos - Current player position
 * @param aimDir - Normalized aim direction
 * @param range - Maximum cast range
 * @param durationSeconds - Possession duration
 * @param color - Visual ring color
 * @returns Updated gameplay state
 */
export function possessTargetEnemy(
  gameplay: GameplayState,
  playerPos: GridPoint,
  aimDir: GridPoint,
  range = 8.5,
  durationSeconds = 5.0,
  color = "#ec4899",
): GameplayState {
  const bestEnemy = pickBestTargetAlongAim(
    playerPos,
    aimDir,
    gameplay.enemies,
    range,
  );
  if (!bestEnemy) return gameplay;

  const baseRuntime = gameplay.powerLab ?? createInitialPowerLabRuntime();
  const baseRel =
    baseRuntime.companionRelationState ?? createInitialCompanionRelationState();
  const ownerCompanionId = gameplay.companions[0]?.id ?? "player-charm";
  const nextPoss = clampPossessions([
    ...baseRel.possessions,
    createPossession(bestEnemy.id, ownerCompanionId, durationSeconds, "player"),
  ]).active;
  const nextIdRef = { value: gameplay.nextEffectId };
  const floatingTexts = [...gameplay.floatingTexts];
  const activeEffects = [...gameplay.activeEffects];
  pushFloatingText(
    floatingTexts,
    nextIdRef,
    bestEnemy.position,
    "CHARMED!",
    color,
    "normal",
  );
  pushRingEffect(
    activeEffects,
    nextIdRef,
    "pack-poss",
    bestEnemy.position,
    1.25,
    color,
    0.45,
    null,
  );

  return {
    ...gameplay,
    activeEffects,
    floatingTexts,
    nextEffectId: nextIdRef.value,
    powerLab: {
      ...baseRuntime,
      companionRelationState: {
        ...baseRel,
        possessions: nextPoss,
      },
    },
  };
}

/**
 * Adds persistent companion modifiers (capacity, damage, attack speed, move
 * speed, range, crit, status effects, or ranged projectile modifiers) and
 * immediately recomputes stats on all active companions.
 * @param gameplay - Current gameplay state
 * @param modifiers - Companion modifiers to append
 * @returns Updated gameplay state with recomputed companions & max capacity
 */
export function addCompanionModifiers(
  gameplay: GameplayState,
  modifiers: readonly CompanionModifier[],
): GameplayState {
  if (modifiers.length === 0) return gameplay;
  const nextModifiers = [...gameplay.companionModifiers, ...modifiers];
  const recomputed = gameplay.companions.map((comp) => {
    const archetype =
      COMPANION_ARCHETYPES[comp.archetypeId as CompanionArchetypeId];
    if (!archetype) return comp;
    const composed = composeCompanionConfig(archetype, nextModifiers, {
      companionId: comp.id,
      personalModifiers: comp.personalModifiers,
    });
    return {
      ...comp,
      health: Math.min(composed.stats.maxHealth, comp.health),
      rangedModifiers: composed.rangedModifiers,
      stats: composed.stats,
      statusEffects: composed.statusEffects,
    };
  });
  const nextState: GameplayState = {
    ...gameplay,
    companionModifiers: nextModifiers,
    companions: recomputed,
  };
  return {
    ...nextState,
    maxCompanions: computeEffectiveMaxCompanions(nextState),
  };
}

/**
 * Applies a timed buff or status (`haste`, `frenzy`, `shield`, `stun`) to one
 * specific companion or to all active companions when `companionId` is omitted.
 * @param gameplay - Current gameplay state
 * @param buff - Timed buff payload to apply
 * @param companionId - Optional target companion id
 * @returns Updated gameplay state
 */
export function applyCompanionBuff(
  gameplay: GameplayState,
  buff: Omit<CompanionBuff, "remainingSeconds">,
  companionId?: string,
): GameplayState {
  return {
    ...gameplay,
    companions: gameplay.companions.map((comp) =>
      !companionId || comp.id === companionId
        ? applyBuffToCompanion(comp, buff)
        : comp,
    ),
  };
}

/**
 * Builds the player's current composed close-up melee skill spec by combining
 * `BASE_MELEE_SKILL_SPEC`, persistent `meleeModifiers`, and any per-skill overrides.
 * @param gameplay - Current gameplay state
 * @param extraModifiers - Optional per-skill modifiers layered on top
 * @returns Fully resolved close-up melee skill spec
 */
export function getEffectiveMeleeSpec(
  gameplay: GameplayState,
  extraModifiers: readonly MeleeModifier[] = [],
): MeleeSkillSpec {
  return composeMeleeSpec(BASE_MELEE_SKILL_SPEC, [
    ...gameplay.meleeModifiers,
    ...extraModifiers,
  ]);
}

/**
 * Appends persistent close-up melee modifiers (from items, evolutions, or skills)
 * to the player's run state.
 * @param gameplay - Current gameplay state
 * @param modifiers - Modifiers to attach to future melee strikes
 * @returns Updated gameplay state
 */
export function addMeleeModifiers(
  gameplay: GameplayState,
  modifiers: readonly MeleeModifier[],
): GameplayState {
  if (modifiers.length === 0) return gameplay;
  return {
    ...gameplay,
    meleeModifiers: [...gameplay.meleeModifiers, ...modifiers],
  };
}

/**
 * Builds the player's current composed ranged attack spec by combining
 * `BASE_RANGED_ATTACK_SPEC`, derived ATK/affinity, persistent `rangedModifiers`,
 * and any per-skill override modifiers.
 * @param gameplay - Current gameplay state
 * @param extraModifiers - Optional per-skill modifiers layered on top
 * @returns Fully resolved ranged attack spec
 */
export function getEffectiveRangedSpec(
  gameplay: GameplayState,
  extraModifiers: readonly ProjectileModifier[] = [],
): RangedAttackSpec {
  const baseSpec: RangedAttackSpec = {
    ...BASE_RANGED_ATTACK_SPEC,
    affinity: gameplay.affinityPath,
    color: gameplay.affinityPath
      ? gameplay.stats.attackColor
      : BASE_RANGED_ATTACK_SPEC.color,
    damage: Math.max(8, Math.round(gameplay.stats.attackDamage * 0.85)),
  };
  return composeRangedSpec(baseSpec, [
    ...gameplay.rangedModifiers,
    ...extraModifiers,
  ]);
}

/**
 * Appends persistent projectile modifiers (from items, evolutions, or skills)
 * to the player's run state.
 * @param gameplay - Current gameplay state
 * @param modifiers - Modifiers to attach to future ranged attacks
 * @returns Updated gameplay state
 */
export function addRangedModifiers(
  gameplay: GameplayState,
  modifiers: readonly ProjectileModifier[],
): GameplayState {
  if (modifiers.length === 0) return gameplay;
  return {
    ...gameplay,
    rangedModifiers: [...gameplay.rangedModifiers, ...modifiers],
  };
}

/**
 * Launches a ranged attack using the player's active projectile modifiers
 * (range/speed, charge, pierce, boomerang, homing, multi-shot, orbit).
 * @param gameplay - Current gameplay state
 * @param playerPos - Current player world position
 * @param aimDir - Desired throw vector
 * @param options - Optional normalized charge ratio (`0..1`) and per-cast modifiers
 * @returns Updated gameplay state and emitted events
 */
export function triggerRangedAttack(
  gameplay: GameplayState,
  playerPos: GridPoint,
  aimDir: GridPoint,
  options?: {
    chargeRatio?: number;
    extraModifiers?: readonly ProjectileModifier[];
    projectileVisualSet?: VisualSetDefinition;
  },
): { events: GameplayEvent[]; gameplay: GameplayState } {
  if (gameplay.runStatus === "dead") {
    return { events: [], gameplay };
  }
  // If any recallable projectiles are active, recasting pulls them back immediately!
  const recalled = recallActiveProjectiles(gameplay, playerPos);
  if (recalled.recalledCount > 0) {
    return {
      events: ["projectile-recalled"],
      gameplay: recalled.gameplay,
    };
  }
  if (gameplay.rangedCooldownSeconds > 0) {
    return { events: [], gameplay };
  }
  const chargeRatio = Math.min(1, Math.max(0, options?.chargeRatio ?? 0));
  const composed = getEffectiveRangedSpec(
    gameplay,
    options?.extraModifiers ?? [],
  );
  const finalSpec = applyChargeToSpec(composed, chargeRatio);
  const nextIdRef = { value: gameplay.nextEffectId };
  const spawned = spawnRangedProjectiles(
    finalSpec,
    { x: playerPos.x, y: playerPos.y + 0.15 },
    aimDir,
    chargeRatio,
    nextIdRef,
  );
  const visualSet = options?.projectileVisualSet;
  const projectiles = visualSet
    ? spawned.projectiles.map((proj) => ({ ...proj, visualSet }))
    : spawned.projectiles;
  const rangedKey = finalSpec.weaponKind ?? "arcane-bolt";
  const rangedCastEffect: ActiveAttackEffect = {
    affinity: gameplay.affinityPath,
    angle: Math.atan2(aimDir.y, aimDir.x),
    color: RANGED_WEAPON_CATALOG[rangedKey].color,
    durationSeconds: 0.28,
    id: `rcast-${nextIdRef.value}`,
    kind: "ranged-cast",
    origin: { ...playerPos },
    radius: 1,
    rangedWeaponKind: rangedKey,
    remainingSeconds: 0.28,
  };
  nextIdRef.value += 1;
  return {
    events: ["ranged-attack"],
    gameplay: {
      ...gameplay,
      activeEffects: [
        ...gameplay.activeEffects.filter((e) => e.kind !== "ranged-cast"),
        rangedCastEffect,
      ],
      nextEffectId: nextIdRef.value,
      pendingProjectiles: [...gameplay.pendingProjectiles, ...spawned.pending],
      playerProjectiles: [...gameplay.playerProjectiles, ...projectiles],
      rangedCooldownSeconds:
        finalSpec.cooldownSeconds * gameplay.stats.attackCooldownMultiplier,
    },
  };
}

/**
 * Returns the active boss instance if the player is near or fighting it.
 * @param gameplay - Current gameplay state
 * @param playerPos - Current player world position
 * @returns Boss enemy instance when within display range, otherwise `null`
 */
export function getVisibleBoss(
  gameplay: GameplayState,
  playerPos: GridPoint,
): EnemyInstance | null {
  let bestBoss: EnemyInstance | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const enemy of gameplay.enemies) {
    if (!enemy.isBoss) continue;
    if (isBossDormant(enemy)) continue;
    const dist = Math.hypot(
      enemy.position.x - playerPos.x,
      enemy.position.y - playerPos.y,
    );
    const visibleRange = enemy.triggerRadius ?? (enemy.bossConstruct ? 15 : 11);
    if (dist > visibleRange && enemy.health >= enemy.maxHealth) continue;
    if (dist < bestDist) {
      bestDist = dist;
      bestBoss = enemy;
    }
  }
  if (!bestBoss) return null;
  if (bestBoss.bossConstruct && bestBoss.bossRuntime) {
    const suffix =
      bestBoss.bossRuntime.pylonEnemyIds.length > 0
        ? " · SHIELDED (BREAK PYLONS)"
        : bestBoss.bossRuntime.vulnerableRemainingSeconds > 0
          ? " · VULNERABLE!"
          : "";
    return {
      ...bestBoss,
      name: `${bestBoss.name}${suffix}`,
    };
  }
  return bestBoss;
}

/**
 * Spawns a custom Boss Lab encounter at the given world point with its full
 * multi-phase deck, cadence punish window, and colossal silhouette.
 * @param gameplay - Current gameplay state
 * @param blueprint - Authored boss construct blueprint
 * @param point - World spawn coordinates
 * @returns Updated gameplay state with the spawned boss
 */
export function spawnBossConstruct(
  gameplay: GameplayState,
  blueprint: BossConstructBlueprint,
  point: GridPoint,
): GameplayState {
  const cloned = cloneBossConstruct(blueprint);
  const projected = projectBossPhaseToEnemyConstruct(cloned, 0);
  const idNum = gameplay.nextEffectId;
  const spawned: EnemyInstance = {
    attackCooldownSeconds: 0.75,
    behaviorState: createInitialBehaviorRuntime(projected, idNum, 0),
    bleedDamagePerSecond: 0,
    bleedRemainingSeconds: 0,
    bleedTickAccumulator: 0,
    bossActivated: true,
    bossConstruct: cloned,
    bossRuntime: createInitialBossRuntime(),
    burnDamagePerSecond: 0,
    burnRemainingSeconds: 0,
    burnTickAccumulator: 0,
    chillRemainingSeconds: 0,
    confusionBuildup: 0,
    confusionRemainingSeconds: 0,
    construct: projected,
    facing: -1,
    health: cloned.stats.maxHealth,
    hitFlashSeconds: 0,
    hitRecoilDir: { x: 0, y: 0 },
    homePoint: { ...point },
    id: `boss-${cloned.id}-${idNum}`,
    isAlpha: false,
    isBoss: true,
    kind: "meadow-boss",
    marks: [],
    maxHealth: cloned.stats.maxHealth,
    name: cloned.name,
    patrolPhase: idNum * 0.5,
    poisonDamagePerSecond: 0,
    poisonRemainingSeconds: 0,
    poisonStacks: 0,
    poisonTickAccumulator: 0,
    position: { ...point },
    ring: 3,
    stunRemainingSeconds: 0,
    telegraphRemainingSeconds: 0,
    telegraphTarget: null,
    velocity: { x: 0, y: 0 },
  };
  return {
    ...gameplay,
    enemies: [...gameplay.enemies, spawned],
    nextEffectId: idNum + 1,
    toast: {
      accentColor: cloned.accentColor,
      body: cloned.tagline,
      remainingSeconds: 3.6,
      title: `${cloned.name} · ${cloned.subtitle}`,
    },
  };
}

/**
 * Forces active Boss Lab construct(s) in the live world to either fire their
 * next rotation attack immediately (`"attack"`) or jump to their next HP phase (`"next-phase"`).
 */
export function triggerBossConstructAction(
  gameplay: GameplayState,
  playerPos: GridPoint,
  action: "attack" | "next-phase",
): { gameplay: GameplayState; triggeredCount: number } {
  const nextIdRef = { value: gameplay.nextEffectId };
  const nextProjectiles = [...gameplay.projectiles];
  const nextGroundHazards = [...gameplay.groundHazards];
  const nextEffects = [...gameplay.activeEffects];
  let triggeredCount = 0;

  const updated = gameplay.enemies.map((enemy) => {
    if (!enemy.bossConstruct || !enemy.bossRuntime || enemy.health <= 0) {
      return enemy;
    }
    if (action === "next-phase") {
      const phase =
        enemy.bossConstruct.phases[enemy.bossRuntime.activePhaseIndex + 1];
      if (!phase) return enemy;
      triggeredCount += 1;
      const targetHp =
        phase.transition === "rebirth-bar"
          ? 1
          : Math.floor((enemy.maxHealth * phase.triggerHpPercent) / 100);
      return { ...enemy, health: Math.min(enemy.health, targetHp) };
    }
    triggeredCount += 1;

    const slot = getActiveBossAttackSlot(
      enemy.bossConstruct,
      enemy.bossRuntime,
    );
    if (!slot) return enemy;
    const exec = executeBossAttackSlot(
      enemy.bossConstruct,
      slot,
      enemy.position,
      playerPos,
      nextIdRef,
      enemy.bossRuntime.patternStep,
    );
    tagBossVfxOutputs(extractBossVisualKey(enemy.visualSet), exec);
    nextProjectiles.push(...exec.projectiles);
    nextGroundHazards.push(...exec.groundHazards);
    nextEffects.push(...exec.effects);
    const phaseSlotsLen = Math.max(
      1,
      getActiveBossPhase(
        enemy.bossConstruct,
        enemy.bossRuntime.activePhaseIndex,
      ).attackSlots.length,
    );
    return {
      ...enemy,
      bossRuntime: {
        ...enemy.bossRuntime,
        activeMechanic: exec.activeMechanic ?? enemy.bossRuntime.activeMechanic,
        nextSlotIndex: (enemy.bossRuntime.nextSlotIndex + 1) % phaseSlotsLen,
        patternStep: enemy.bossRuntime.patternStep + 1,
        vulnerableRemainingSeconds: 0,
      },
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
    };
  });

  return {
    gameplay: {
      ...gameplay,
      activeEffects: nextEffects,
      enemies: updated,
      groundHazards: nextGroundHazards,
      nextEffectId: nextIdRef.value,
      projectiles: nextProjectiles,
    },
    triggeredCount,
  };
}

/**
 * Awards shared co-op kill XP (and optional Alpha stat point) using the exact
 * solo level-up curve, stat-point grant, heal burst, and Level 5/10/15
 * Evolution Choice trigger.
 * @param gameplay - Current local gameplay state
 * @param playerPos - Local player position for floating text / level-up burst
 * @param gainedXp - Shared XP reward from the defeated enemy
 * @param isAlpha - Whether the defeated enemy was an Alpha predator (+1 stat point)
 * @returns Updated gameplay state and optional level-up heal amount
 */
export function grantSharedKillXp(
  gameplay: GameplayState,
  playerPos: GridPoint,
  gainedXp: number,
  isAlpha = false,
  options?: { countKill?: boolean },
): { gameplay: GameplayState; healAmount: number } {
  if (gainedXp <= 0) {
    return { gameplay, healAmount: 0 };
  }
  const countKill = options?.countKill ?? true;
  const alreadyMaxLevel = gameplay.level >= MAX_CHARACTER_LEVEL;
  if (alreadyMaxLevel && !isAlpha && !countKill) {
    return { gameplay, healAmount: 0 };
  }
  const floatingTexts = [...gameplay.floatingTexts];
  const activeEffects = [...gameplay.activeEffects];
  const nextIdRef = { value: gameplay.nextEffectId };
  const events: GameplayEvent[] = [];
  const xpResult = applyXpGain(
    gameplay.level,
    gameplay.xp,
    gameplay.xpToNextLevel,
    gainedXp,
    gameplay.collectedItems,
    gameplay.affinityPath,
    gameplay.allocatedStats,
    gameplay.unspentStatPoints + (isAlpha ? 1 : 0),
    playerPos,
    floatingTexts,
    activeEffects,
    nextIdRef,
    events,
    gameplay.evolutionTier,
    Boolean(gameplay.chosenCustomEvolutionId),
    gameplay.activeCustomPassives ?? [],
    getChosenCustomEvolution(gameplay),
    gameplay.evolutionFormId,
    gameplay.evolutionTier2FormId,
    gameplay.evolutionTier3FormId,
  );
  if (!alreadyMaxLevel) {
    pushFloatingText(
      floatingTexts,
      nextIdRef,
      { x: playerPos.x, y: playerPos.y + 0.45 },
      isAlpha ? `+${gainedXp} XP · +1 PT!` : `+${gainedXp} XP`,
      "#f59e0b",
    );
  } else if (isAlpha) {
    pushFloatingText(
      floatingTexts,
      nextIdRef,
      { x: playerPos.x, y: playerPos.y + 0.45 },
      "+1 PT!",
      "#f59e0b",
    );
  }
  return {
    gameplay: ensureEvolutionGemOrbsSpawned(
      {
        ...gameplay,
        activeEffects,
        floatingTexts,
        level: xpResult.level,
        levelUpCelebrationSeconds: Math.max(
          gameplay.levelUpCelebrationSeconds,
          xpResult.celebrationSeconds,
        ),
        nextEffectId: nextIdRef.value,
        pendingEvolutionChoice:
          gameplay.pendingEvolutionChoice || xpResult.triggeredEvolution,
        runStats: {
          ...gameplay.runStats,
          enemiesDefeated:
            gameplay.runStats.enemiesDefeated + (countKill ? 1 : 0),
        },
        stats: xpResult.stats,
        toast: xpResult.toast ?? gameplay.toast,
        unspentStatPoints: xpResult.unspentStatPoints,
        xp: xpResult.xp,
        xpToNextLevel: xpResult.xpToNextLevel,
      },
      playerPos,
    ),
    healAmount: xpResult.healAmount,
  };
}
