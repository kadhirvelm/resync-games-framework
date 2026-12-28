/**
 * @file Wild Evolution selection, milestone progression/revert, evolution gem
 * orb spawning, and custom content-release evolution/passive/prop/companion
 * handlers extracted from `gameplayLoop.ts`.
 */

import { type AffinityPath } from "../../data/regionContent";
import { type ActiveAbilityDefinition } from "../abilities";
import {
  COMPANION_ARCHETYPES,
  type CompanionInstance,
  createCompanionInstance,
} from "../companions";
import {
  type ActiveEvolutionTier,
  buildClassAbilityForEvolution,
  buildClassMovementAbilityForEvolution,
  getEvolutionBranchOptions,
  getEvolutionTierSpec,
  getNextEvolutionMilestoneLevel,
  getUnlockedEvolutionTierForLevel,
  hasUnpickedEvolutionMilestone,
} from "../evolutions";
import {
  type ActiveAttackEffect,
  type ActiveCustomPassive,
  type CustomCompanionSpawn,
  type CustomPassiveGrant,
  type CustomWorldPropRuntime,
  EVOLUTION_MILESTONE_LEVELS,
  type EvolutionTier,
  type GameplayEvent,
  type GameplayState,
  getHotbarSlotForEvolutionTier,
  HOTBAR_SLOT_INDICES,
  HOTBAR_SLOT_LABELS,
  type HotbarSlotIndex,
  isClassAbility,
  isHotbarSlotUnlocked,
  MAX_CHARACTER_LEVEL,
  STAT_POINTS_PER_LEVEL,
  type WorldEvolutionGemPickup,
} from "../gameplayTypes";
import { type PowerLabRuntimeState } from "../powerLab/types";
import { DEFAULT_WANDERER_CONFIG, type GridPoint } from "../wandererSimulation";
import { applyXpGain } from "./combatDamage";
import { pushFloatingText } from "./combatEffects";
import {
  DEFAULT_PUNCH_ABILITY,
  setEquippedAbilityAtSlot,
  setEquippedMovementAbility,
} from "./loadout";
import { activateAura, addPassive } from "./modifiersAndAuras";
import {
  computeDerivedStats,
  getXpForNextLevel,
  recomputeGameplayStats,
} from "./stats";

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
