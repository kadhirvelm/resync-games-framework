/**
 * @file Core enemy damage resolution, death recording, XP/level-up progression,
 * and dodge combo-reset helpers extracted from `gameplayLoop.ts`.
 */

import {
  type AffinityPath,
  ENEMY_ARCHETYPES,
  getCharacterVisualStage,
  type ItemDefinition,
} from "../../data/regionContent";
import { evaluateBossIncomingHit } from "../bossLab/runtime";
import { normalizeDir } from "../combatUtils";
import {
  evaluateIncomingDamageTraits,
  resolveEnemyBodyShape,
} from "../enemyLab";
import { getUnlockedEvolutionTierForLevel } from "../evolutions";
import {
  type ActiveAttackEffect,
  type ActiveCustomPassive,
  ALPHA_DEATH_DURATION_SECONDS,
  type AllocatedStats,
  BOSS_DEATH_DURATION_SECONDS,
  BOSS_DEATH_HITSTOP_SECONDS,
  COMBAT_SHARD_KILL_MANA,
  type CombatShard,
  type CustomEvolutionChoice,
  type DerivedCharacterStats,
  type DiscoveryToast,
  type DyingEnemy,
  ENEMY_DEATH_DURATION_SECONDS,
  ENEMY_DEATH_HITSTOP_SECONDS,
  ENEMY_HIT_FLASH_SECONDS,
  type EnemyInstance,
  type EvolutionTier,
  enemyImpactMaterial,
  type FloatingText,
  type GameplayEvent,
  type GameplayState,
  MAX_CHARACTER_LEVEL,
  STAT_POINTS_PER_LEVEL,
} from "../gameplayTypes";
import {
  CONFUSION_BUILDUP_THRESHOLD,
  MAX_BURN_STACKS,
  MAX_POISON_STACKS,
  type MeleeStatusApplication,
} from "../meleeSkills";
import { DEFAULT_WANDERER_CONFIG, type GridPoint } from "../wandererSimulation";
import { enemyKillXp, relicDamageMultiplier } from "../wildsRun";
import {
  isBossDormant,
  isRegionVictoryBoss,
  LEVEL_UP_HEAL_AMOUNT,
  pushFloatingText,
  spawnCombatShards,
} from "./combatEffects";
import { computeDerivedStats, getXpForNextLevel } from "./stats";

const ENEMY_DEATH_SHAKE_SECONDS = 0.18;
const ENEMY_DEATH_SHAKE_INTENSITY = 6;
const BOSS_DEATH_SHAKE_SECONDS = 0.42;
const BOSS_DEATH_SHAKE_INTENSITY = 14;

/**
 * Records a defeated enemy's visual death entry and impact shockwave ring,
 * returning updated hit-stop and camera shake parameters.
 * @param enemy - Enemy defeated on this frame
 * @param knockbackDir - Normalized recoil direction away from the killing blow
 * @param dyingEnemies - Mutable list receiving the visual death record
 * @param activeEffects - Mutable list receiving the radial death burst effect
 * @param nextIdRef - Mutable id counter
 * @param combatShards - Optional mutable Ink Shard list to populate on kill
 * @returns Hit-stop duration, shake duration, and shake intensity for this kill
 */
export function recordEnemyDeath(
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
 * Applies XP gains and handles one or more level-ups cleanly, awarding
 * allocatable stat points and spawning a golden shockwave celebration.
 */
export function applyXpGain(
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

function resolveDamageTextColor(
  isCrit: boolean,
  affinity: AffinityPath | null,
  stats: DerivedCharacterStats,
): string {
  if (isCrit) return "#facc15";
  if (affinity) return stats.attackColor;
  return "#ef4444";
}

/**
 * Applies damage + affinity status effect + knockback to a single enemy,
 * returning updated enemy or `null` if defeated.
 */
export function damageEnemy(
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
  const dmgColor = resolveDamageTextColor(isCrit, affinity, stats);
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
