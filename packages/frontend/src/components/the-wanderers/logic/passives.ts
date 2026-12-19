import type { MeleeStatusEffectId } from "./meleeSkills";

/** Status condition category checked by status-conditional passives. */
export type PassiveStatusCondition = MeleeStatusEffectId | "any" | "marked";

/** Attack delivery source evaluated by passives (melee, ranged, area, companion, or DoT). */
export type PassiveHitKind = "area" | "companion" | "dot" | "melee" | "ranged";

/**
 * Discriminated passive effect inspired by Hades (Mirror of Night & Boons),
 * Shape of Dreams (Essences), and Sephiria (Artifacts).
 */
export type PassiveEffect =
  | {
      /** Flat critical strike chance (`0.15` = +15% crit chance). */
      bonusChance: number;
      kind: "crit-chance";
    }
  | {
      /** Extra critical damage multiplier (`0.4` = +40% crit damage). */
      bonusMultiplier: number;
      kind: "crit-damage";
    }
  | {
      /** Bonus crit chance on combo finisher / heavy strikes (Sephiria Golden Crown of Arrogance). */
      bonusChance: number;
      kind: "finisher-crit";
    }
  | {
      /** Bonus damage multiplier vs enemies afflicted by a specific status (Shape of Dreams Bleakness / Charcoal). */
      bonusDamageRatio: number;
      kind: "bonus-vs-status";
      status: PassiveStatusCondition;
    }
  | {
      /** Bonus damage vs enemies with `minStatuses`+ distinct debuffs (Hades Privileged Status). */
      bonusDamageRatio: number;
      kind: "privileged-status";
      minStatuses: number;
    }
  | {
      /** Scales damage up as target's missing HP increases (Shape of Dreams Essence of Contempt). */
      kind: "execute-low-hp";
      maxBonusDamageRatio: number;
    }
  | {
      /** Bonus damage on the first hit against an undamaged foe (Hades Fiery Presence). */
      bonusDamageRatio: number;
      kind: "first-strike";
    }
  | {
      /** Bonus damage while player HP ratio >= `minPlayerHpRatio` (Hades High Confidence). */
      bonusDamageRatio: number;
      kind: "high-confidence";
      minPlayerHpRatio: number;
    }
  | {
      /** Bonus damage to enemies within `maxDistance` units (Shape of Dreams Confidence / Sephiria Balisong). */
      bonusDamageRatio: number;
      kind: "close-quarters";
      maxDistance: number;
    }
  | {
      /** Heals for `ratio` of damage dealt on hits (Shape of Dreams Clemency / Sephiria Amulet of Courage). */
      kind: "lifesteal";
      ratio: number;
    }
  | {
      /** Percentage chance to evade an incoming hit (Hades Greater Evasion / Sephiria Charm of Skill). */
      chance: number;
      kind: "evasion";
    }
  | {
      /** Converts bonus move speed above base speed into bonus damage (Hades Rush Delivery). */
      damageRatioPerSpeedUnit: number;
      kind: "speed-to-damage";
    };

/** Named passive upgrade definition that can be collected during a run. */
export interface PassiveDefinition {
  color: string;
  description: string;
  effect: PassiveEffect;
  id: string;
  name: string;
}

/** Combat snapshot passed into `evaluatePassiveHit` when resolving a hit. */
export interface PassiveHitContext {
  /** Active status IDs on the target (supports both legacy and extended statuses). */
  activeStatuses: readonly string[];
  bonusMoveSpeed: number;
  distanceToTarget: number;
  enemyHealth: number;
  enemyMaxHealth: number;
  hasMarks: boolean;
  /** Optional delivery source (`melee`, `ranged`, `area`, `companion`, `dot`). */
  hitKind?: PassiveHitKind;
  isFinisherOrHeavy: boolean;
  playerHealthRatio: number;
}

/** Aggregated passive modifiers computed for a single outgoing hit. */
export interface EvaluatedPassiveHit {
  bonusCritChance: number;
  bonusCritMultiplier: number;
  damageMultiplier: number;
  lifestealRatio: number;
}

/** Curated catalog of iconic roguelike passives (Hades, Shape of Dreams, Sephiria). */
export const PASSIVE_CATALOG = {
  "bleak-shatter": {
    color: "#38bdf8",
    description: "+35% damage against Chilled or Stunned enemies.",
    effect: {
      bonusDamageRatio: 0.35,
      kind: "bonus-vs-status",
      status: "chill",
    },
    id: "bleak-shatter",
    name: "Essence of Bleakness",
  },
  "blood-clemency": {
    color: "#22c55e",
    description: "Restore 8% of all outgoing damage dealt as Health.",
    effect: { kind: "lifesteal", ratio: 0.08 },
    id: "blood-clemency",
    name: "Essence of Clemency",
  },
  "close-quarters": {
    color: "#fb923c",
    description: "+25% damage to enemies within 2.6 units.",
    effect: {
      bonusDamageRatio: 0.25,
      kind: "close-quarters",
      maxDistance: 2.6,
    },
    id: "close-quarters",
    name: "Close Quarters",
  },
  "contempt-execute": {
    color: "#dc2626",
    description: "Deal up to +45% bonus damage as an enemy's Health drops.",
    effect: { kind: "execute-low-hp", maxBonusDamageRatio: 0.45 },
    id: "contempt-execute",
    name: "Essence of Contempt",
  },
  "fiery-presence": {
    color: "#f97316",
    description: "+40% damage on your first strike against an undamaged enemy.",
    effect: { bonusDamageRatio: 0.4, kind: "first-strike" },
    id: "fiery-presence",
    name: "Fiery Presence",
  },
  "golden-crown": {
    color: "#facc15",
    description: "+45% Critical Chance on Combo Finishers & Heavy Strikes.",
    effect: { bonusChance: 0.45, kind: "finisher-crit" },
    id: "golden-crown",
    name: "Crown of Arrogance",
  },
  "greater-evasion": {
    color: "#67e8f9",
    description: "18% chance to completely evade incoming enemy damage.",
    effect: { chance: 0.18, kind: "evasion" },
    id: "greater-evasion",
    name: "Greater Evasion",
  },
  "high-confidence": {
    color: "#fde047",
    description: "+22% damage while your Health is at 80% or above.",
    effect: {
      bonusDamageRatio: 0.22,
      kind: "high-confidence",
      minPlayerHpRatio: 0.8,
    },
    id: "high-confidence",
    name: "High Confidence",
  },
  "keen-edge": {
    color: "#f59e0b",
    description: "+14% Critical Strike Chance on all attacks.",
    effect: { bonusChance: 0.14, kind: "crit-chance" },
    id: "keen-edge",
    name: "Keen Edge",
  },
  "privileged-status": {
    color: "#a855f7",
    description:
      "+35% damage to enemies afflicted by 2 or more distinct statuses or marks.",
    effect: {
      bonusDamageRatio: 0.35,
      kind: "privileged-status",
      minStatuses: 2,
    },
    id: "privileged-status",
    name: "Privileged Status",
  },
  "rush-delivery": {
    color: "#34d399",
    description: "Gain +18% bonus damage for every +1.0 bonus Move Speed.",
    effect: { damageRatioPerSpeedUnit: 0.18, kind: "speed-to-damage" },
    id: "rush-delivery",
    name: "Rush Delivery",
  },
  "warm-stone": {
    color: "#ef4444",
    description: "+45% Critical Strike Damage.",
    effect: { bonusMultiplier: 0.45, kind: "crit-damage" },
    id: "warm-stone",
    name: "Warm Stone",
  },
} satisfies Record<string, PassiveDefinition>;

/** Canonical passive catalog keys. */
export type PassiveCatalogId = keyof typeof PASSIVE_CATALOG;

/**
 * Builds a sanitized `PassiveHitContext` for melee, ranged, area, companion, or DoT hits.
 * @param input - Raw hit context fields
 * @returns Sanitized `PassiveHitContext` safe against NaN or negative values
 */
export function buildPassiveHitContext(input: {
  activeStatuses?: readonly string[];
  bonusMoveSpeed?: number;
  distanceToTarget?: number;
  enemyHealth: number;
  enemyMaxHealth: number;
  hasMarks?: boolean;
  hitKind: PassiveHitKind;
  isFinisherOrHeavy?: boolean;
  playerHealthRatio?: number;
}): PassiveHitContext {
  const safeMaxHp =
    Number.isFinite(input.enemyMaxHealth) && input.enemyMaxHealth > 0
      ? input.enemyMaxHealth
      : 1;
  const safeHp = Number.isFinite(input.enemyHealth)
    ? Math.max(0, input.enemyHealth)
    : safeMaxHp;
  const safeDistance =
    input.distanceToTarget !== undefined &&
    Number.isFinite(input.distanceToTarget)
      ? Math.max(0, input.distanceToTarget)
      : Number.POSITIVE_INFINITY;
  const safeBonusSpeed =
    input.bonusMoveSpeed !== undefined && Number.isFinite(input.bonusMoveSpeed)
      ? Math.max(0, input.bonusMoveSpeed)
      : 0;
  const safePlayerRatio =
    input.playerHealthRatio !== undefined &&
    Number.isFinite(input.playerHealthRatio)
      ? Math.min(1, Math.max(0, input.playerHealthRatio))
      : 0;

  return {
    activeStatuses: input.activeStatuses ?? [],
    bonusMoveSpeed: safeBonusSpeed,
    distanceToTarget: safeDistance,
    enemyHealth: safeHp,
    enemyMaxHealth: safeMaxHp,
    hasMarks: Boolean(input.hasMarks),
    hitKind: input.hitKind,
    isFinisherOrHeavy: Boolean(input.isFinisherOrHeavy),
    playerHealthRatio: safePlayerRatio,
  };
}

/**
 * Evaluates all collected passives for a single outgoing hit across melee,
 * ranged, area, companion, or DoT delivery types.
 * @param passives - Active passives owned by the player
 * @param ctx - Snapshot of attacker/target combat state
 * @returns Combined damage multiplier, crit bonuses, and lifesteal ratio
 */
export function evaluatePassiveHit(
  passives: readonly PassiveDefinition[],
  ctx: PassiveHitContext,
): EvaluatedPassiveHit {
  let damageBonus = 0;
  let bonusCritChance = 0;
  let bonusCritMultiplier = 0;
  let lifestealRatio = 0;

  const safeBonusSpeed = Number.isFinite(ctx.bonusMoveSpeed)
    ? Math.max(0, ctx.bonusMoveSpeed)
    : 0;
  const safeDistance = Number.isFinite(ctx.distanceToTarget)
    ? Math.max(0, ctx.distanceToTarget)
    : Number.POSITIVE_INFINITY;
  const safeEnemyHp = Number.isFinite(ctx.enemyHealth) ? ctx.enemyHealth : 0;
  const safeEnemyMaxHp =
    Number.isFinite(ctx.enemyMaxHealth) && ctx.enemyMaxHealth > 0
      ? ctx.enemyMaxHealth
      : 0;
  const safePlayerRatio = Number.isFinite(ctx.playerHealthRatio)
    ? Math.min(1, Math.max(0, ctx.playerHealthRatio))
    : 0;

  const distinctStatusCount =
    new Set(ctx.activeStatuses).size + (ctx.hasMarks ? 1 : 0);

  for (const passive of passives) {
    const eff = passive.effect;
    switch (eff.kind) {
      case "crit-chance":
        bonusCritChance += eff.bonusChance;
        break;
      case "crit-damage":
        bonusCritMultiplier += eff.bonusMultiplier;
        break;
      case "finisher-crit":
        if (ctx.isFinisherOrHeavy) {
          bonusCritChance += eff.bonusChance;
        }
        break;
      case "bonus-vs-status": {
        const matches =
          (eff.status === "any" && distinctStatusCount > 0) ||
          (eff.status === "marked" && ctx.hasMarks) ||
          (eff.status !== "any" &&
            eff.status !== "marked" &&
            ctx.activeStatuses.includes(eff.status));
        if (matches) {
          damageBonus += eff.bonusDamageRatio;
        }
        break;
      }
      case "privileged-status":
        if (distinctStatusCount >= eff.minStatuses) {
          damageBonus += eff.bonusDamageRatio;
        }
        break;
      case "execute-low-hp": {
        const missingRatio =
          safeEnemyMaxHp > 0
            ? Math.min(1, Math.max(0, 1 - safeEnemyHp / safeEnemyMaxHp))
            : 0;
        damageBonus += missingRatio * eff.maxBonusDamageRatio;
        break;
      }
      case "first-strike":
        if (safeEnemyMaxHp > 0 && safeEnemyHp >= safeEnemyMaxHp) {
          damageBonus += eff.bonusDamageRatio;
        }
        break;
      case "high-confidence":
        if (safePlayerRatio >= eff.minPlayerHpRatio) {
          damageBonus += eff.bonusDamageRatio;
        }
        break;
      case "close-quarters":
        if (safeDistance <= eff.maxDistance) {
          damageBonus += eff.bonusDamageRatio;
        }
        break;
      case "lifesteal":
        lifestealRatio += Math.max(0, eff.ratio);
        break;
      case "speed-to-damage":
        if (safeBonusSpeed > 0) {
          damageBonus += safeBonusSpeed * eff.damageRatioPerSpeedUnit;
        }
        break;
      case "evasion":
        break;
    }
  }

  return {
    bonusCritChance,
    bonusCritMultiplier,
    damageMultiplier: 1 + damageBonus,
    lifestealRatio: Math.min(0.5, lifestealRatio),
  };
}

/**
 * Evaluates all collected passives for a specific hit kind (`melee`, `ranged`,
 * `area`, `companion`, `dot`), normalizing missing optional fields safely.
 * @param passives - Active passives owned by the player
 * @param input - Hit snapshot including `hitKind`
 * @returns Combined damage multiplier, crit bonuses, and lifesteal ratio
 */
export function evaluatePassiveHitForSource(
  passives: readonly PassiveDefinition[],
  input: {
    activeStatuses?: readonly string[];
    bonusMoveSpeed?: number;
    distanceToTarget?: number;
    enemyHealth: number;
    enemyMaxHealth: number;
    hasMarks?: boolean;
    hitKind: PassiveHitKind;
    isFinisherOrHeavy?: boolean;
    playerHealthRatio?: number;
  },
): EvaluatedPassiveHit {
  return evaluatePassiveHit(passives, buildPassiveHitContext(input));
}

/**
 * Computes integer lifesteal healing for any hit source (melee, ranged, area, companion).
 * @param damageDealt - Final post-mitigation damage dealt to target
 * @param lifestealRatio - Combined lifesteal ratio in `[0, 0.5]`
 * @returns Non-negative integer HP to restore
 */
export function computePassiveLifestealHeal(
  damageDealt: number,
  lifestealRatio: number,
): number {
  if (
    !Number.isFinite(damageDealt) ||
    damageDealt <= 0 ||
    !Number.isFinite(lifestealRatio) ||
    lifestealRatio <= 0
  ) {
    return 0;
  }
  return Math.max(1, Math.round(damageDealt * Math.min(0.5, lifestealRatio)));
}

/**
 * Computes total passive evasion chance capped at `0.75` (75%).
 * @param passives - Active player passives
 * @returns Combined evasion probability in `[0, 0.75]`
 */
export function computePassiveEvasionChance(
  passives: readonly PassiveDefinition[],
): number {
  let chance = 0;
  for (const passive of passives) {
    if (passive.effect.kind === "evasion") {
      chance += passive.effect.chance;
    }
  }
  return Math.min(0.75, Math.max(0, chance));
}

/**
 * Rolls passive evasion deterministically using a provided `SeededRng`.
 * Does not consume RNG when evasion chance is `0`.
 * @param passives - Active player passives
 * @param rng - Seeded RNG returning uniform floats in `[0, 1)`
 * @returns True if the incoming hit is evaded
 */
export function rollPassiveEvasion(
  passives: readonly PassiveDefinition[],
  rng: () => number,
): boolean {
  const chance = computePassiveEvasionChance(passives);
  if (chance <= 0) return false;
  return rng() < chance;
}
