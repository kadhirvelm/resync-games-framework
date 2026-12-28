/**
 * @file Hotbar ability loadout, movement slot assignment, unlock slot routing,
 * and effective melee/ranged spec helpers extracted from `gameplayLoop.ts`.
 */

import { type VisualSetDefinition } from "@resync-game-framework/api";
import { type ActiveAbilityDefinition } from "../abilities";
import {
  BASIC_ATTACK_COOLDOWN_SECONDS,
  type CustomBossEncounterSpawn,
  type CustomCompanionSpawn,
  type CustomEnemySpawn,
  type CustomEvolutionChoice,
  type CustomPassiveGrant,
  type CustomTerrainLayerRuntime,
  type CustomWorldPropRuntime,
  type GameplayState,
  getUnlockedHotbarSlots,
  HOTBAR_SLOT_INDICES,
  type HotbarSlotIndex,
  type WorldBoostPickup,
  type WorldItemPickup,
} from "../gameplayTypes";
import {
  BASE_MELEE_SKILL_SPEC,
  composeMeleeSpec,
  type MeleeModifier,
  type MeleeSkillSpec,
} from "../meleeSkills";
import { createInitialPowerLabRuntime } from "../powerLab/dispatcher";
import {
  BASE_RANGED_ATTACK_SPEC,
  composeRangedSpec,
  type ProjectileModifier,
  type RangedAttackSpec,
} from "../rangedProjectiles";
import { applyMovementGemsToAbility } from "../weaponGems/runtime";
import { computeEffectiveMaxCompanions } from "./companionsRuntime";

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
 * Type guard checking whether a world item pickup carries an authored `unlockAbility`.
 * @param pickup - World item pickup to inspect
 * @returns `true` if `pickup` unlocks an active ability
 */
export function isAbilityUnlockPickup(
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
 * @param gameplay - Current gameplay state
 * @param abilityId - Identifier of the ability being unlocked
 * @param preferredSlot - Optional preferred slot index
 * @returns Destination hotbar slot index (`0..3`)
 */
export function pickUnlockHotbarSlot(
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
