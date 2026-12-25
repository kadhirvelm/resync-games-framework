import type { DerivedCharacterStats, GameplayState } from "../gameplayTypes";
import type { WeaponBaseFamily, WeaponInstance } from "./types";

/**
 * Baseline Lv. 1 character Attack (`allocatedStats.attack === 0`, no items/evo).
 * Used to separate a weapon's intrinsic base damage from additional character
 * Attack scaling in UI breakdowns.
 */
export const BASE_REFERENCE_ATTACK = 12;

/**
 * Per-weapon defense/guard profile describing the flat base defense granted
 * while equipped plus how strongly it scales with the character's Defense stat.
 */
export interface WeaponDefenseProfile {
  baseDefense: number;
  defenseScale: number;
}

/** Evaluated defense contribution for a specific weapon + character stats. */
export interface WeaponDefenseEvaluation {
  baseDefense: number;
  characterDefense: number;
  defenseScale: number;
  effectiveDefense: number;
  fromCharacterDefense: number;
}

const WEAPON_DEFENSE_OVERRIDES: Readonly<Record<string, WeaponDefenseProfile>> =
  {
    anchor: { baseDefense: 4, defenseScale: 0.25 },
    "arc-conduit": { baseDefense: 2, defenseScale: 0.15 },
    "arcane-bolt": { baseDefense: 1, defenseScale: 0.12 },
    bow: { baseDefense: 1, defenseScale: 0.12 },
    chakram: { baseDefense: 2, defenseScale: 0.15 },
    claws: { baseDefense: 2, defenseScale: 0.18 },
    crossbow: { baseDefense: 2, defenseScale: 0.14 },
    "frost-ray": { baseDefense: 3, defenseScale: 0.18 },
    greatsword: { baseDefense: 4, defenseScale: 0.25 },
    "grenade-launcher": { baseDefense: 2, defenseScale: 0.15 },
    "hand-cannon": { baseDefense: 2, defenseScale: 0.15 },
    katana: { baseDefense: 3, defenseScale: 0.2 },
    "machine-gun": { baseDefense: 2, defenseScale: 0.14 },
    nunchucks: { baseDefense: 3, defenseScale: 0.2 },
    pistol: { baseDefense: 1, defenseScale: 0.12 },
    polearm: { baseDefense: 4, defenseScale: 0.24 },
    "prism-staff": { baseDefense: 2, defenseScale: 0.15 },
    punch: { baseDefense: 2, defenseScale: 0.18 },
    "repeater-crossbow": { baseDefense: 2, defenseScale: 0.14 },
    scythe: { baseDefense: 3, defenseScale: 0.2 },
    shield: { baseDefense: 6, defenseScale: 0.35 },
    shotgun: { baseDefense: 2, defenseScale: 0.16 },
    "skull-cannon": { baseDefense: 2, defenseScale: 0.16 },
    "sniper-rifle": { baseDefense: 1, defenseScale: 0.12 },
    "solar-lance": { baseDefense: 3, defenseScale: 0.18 },
    spear: { baseDefense: 3, defenseScale: 0.2 },
    "throwing-cards": { baseDefense: 1, defenseScale: 0.12 },
    torches: { baseDefense: 1, defenseScale: 0.12 },
    "twin-daggers": { baseDefense: 2, defenseScale: 0.18 },
    "void-siphon": { baseDefense: 2, defenseScale: 0.15 },
    warhammer: { baseDefense: 4, defenseScale: 0.25 },
    whip: { baseDefense: 2, defenseScale: 0.18 },
  };

const DEFAULT_FAMILY_DEFENSE: Readonly<
  Record<WeaponBaseFamily, WeaponDefenseProfile>
> = {
  beam: { baseDefense: 2, defenseScale: 0.15 },
  melee: { baseDefense: 2, defenseScale: 0.18 },
  ranged: { baseDefense: 1, defenseScale: 0.12 },
};

/**
 * Returns the canonical defense/guard scaling profile for any weapon.
 * @param weaponKey - Weapon key (e.g. `"greatsword"`, `"shield"`, `"bow"`)
 * @param family - Weapon family fallback (`"melee"`, `"ranged"`, or `"beam"`)
 * @returns Weapon's base defense and character Defense scaling ratio
 */
export function getWeaponDefenseProfile(
  weaponKey: string,
  family: WeaponBaseFamily,
): WeaponDefenseProfile {
  return WEAPON_DEFENSE_OVERRIDES[weaponKey] ?? DEFAULT_FAMILY_DEFENSE[family];
}

/**
 * Computes a weapon's effective Defense/Guard contribution combining its base
 * guard rating with the character's Defense stat.
 * @param weapon - Weapon key and family (or full `WeaponInstance`)
 * @param stats - Character derived stats (requires `defense`)
 * @returns Detailed base + character-scaled defense evaluation
 */
export function computeWeaponDefenseBonus(
  weapon: Pick<WeaponInstance, "family" | "weaponKey">,
  stats: Pick<DerivedCharacterStats, "defense">,
): WeaponDefenseEvaluation {
  const profile = getWeaponDefenseProfile(weapon.weaponKey, weapon.family);
  const characterDefense = Math.max(0, Math.round(stats.defense));
  const fromCharacterDefense = Math.round(
    characterDefense * profile.defenseScale,
  );
  return {
    baseDefense: profile.baseDefense,
    characterDefense,
    defenseScale: profile.defenseScale,
    effectiveDefense: profile.baseDefense + fromCharacterDefense,
    fromCharacterDefense,
  };
}

/**
 * Returns the active weapon defense bonus granted by the player's equipped
 * loadout (takes the highest-guard equipped weapon so equipping multiple
 * weapons never double-stacks defense).
 * @param gameplay - Current gameplay state
 * @returns Effective bonus Defense points added to armor mitigation
 */
export function getEquippedWeaponDefenseBonus(
  gameplay: Pick<GameplayState, "stats" | "weaponArsenal">,
): number {
  const weapons = gameplay.weaponArsenal?.weapons;
  if (!weapons || weapons.length === 0) return 0;
  let best = 0;
  for (const weapon of weapons) {
    if (weapon.equippedSlot === null) continue;
    const bonus = computeWeaponDefenseBonus(
      weapon,
      gameplay.stats,
    ).effectiveDefense;
    if (bonus > best) best = bonus;
  }
  return best;
}

/**
 * Applies the character's Speed-driven cooldown multiplier to any weapon or
 * ability base cooldown, clamped to a crisp playable floor (`0.14s`).
 * @param baseCooldownSeconds - Unscaled weapon or ability cooldown in seconds
 * @param stats - Character derived stats (requires `attackCooldownMultiplier`)
 * @returns Effective cooldown in seconds rounded to 2 decimals
 */
export function computeScaledCooldownSeconds(
  baseCooldownSeconds: number,
  stats: Pick<DerivedCharacterStats, "attackCooldownMultiplier">,
): number {
  if (baseCooldownSeconds <= 0) return 0;
  const mult = Math.min(1, Math.max(0.25, stats.attackCooldownMultiplier ?? 1));
  return Math.max(0.14, Number((baseCooldownSeconds * mult).toFixed(2)));
}

/**
 * Scales a barrier or guard-shield HP amount with the character's Defense stat.
 * @param baseBarrierHp - Base barrier HP before Defense scaling
 * @param stats - Character derived stats (requires `defense`)
 * @param defenseScale - Multiplier applied to `stats.defense` (default `1.2`)
 * @returns Effective barrier HP
 */
export function computeDefenseScaledBarrier(
  baseBarrierHp: number,
  stats: Pick<DerivedCharacterStats, "defense">,
  defenseScale = 1.2,
): number {
  const def = Math.max(0, stats.defense);
  return Math.max(1, Math.round(baseBarrierHp + def * defenseScale));
}
