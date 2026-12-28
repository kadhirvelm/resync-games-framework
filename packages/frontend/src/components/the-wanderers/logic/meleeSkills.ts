import {
  mergeStatusInto as mergeStatusEffect,
  normalizeDir,
} from "./combatUtils";
import type { GridPoint } from "./wandererSimulation";

/** Supported close-up melee weapon archetypes. */
export type MeleeWeaponKind =
  | "anchor"
  | "claws"
  | "greatsword"
  | "katana"
  | "nunchucks"
  | "polearm"
  | "punch"
  | "scythe"
  | "shield"
  | "spear"
  | "twin-daggers"
  | "warhammer"
  | "whip";

/** Spatial hit-volume family giving each melee weapon a distinct physical footprint. */
export type MeleeHitboxShape =
  "cleave-arc" | "corridor" | "lash-line" | "slam-crater";

/** Innate tactical signature attached to each close-up weapon. */
export type MeleeWeaponSignatureKind =
  | "backstab-blades"
  | "cleave-heft"
  | "combo-rhythm"
  | "crater-stagger"
  | "iaido-dash"
  | "rapid-flurry"
  | "reaper-pull"
  | "rending-claws"
  | "shield-bash"
  | "tip-crack"
  | "tip-sweet-spot";

/** Weapon blueprint defining hitbox geometry, footwork lunge, cadence, signature feel, and visuals. */
export interface MeleeWeaponDefinition {
  color: string;
  critChanceBonus: number;
  critMultiplierBonus?: number;
  damageMultiplier: number;
  defaultMultiStrike?: MeleeMultiStrikeConfig;
  description: string;
  hint: string;
  hitboxShape: MeleeHitboxShape;
  id: MeleeWeaponKind;
  /** Positive pushes enemies away; negative (e.g. scythe) pulls enemies inward. */
  knockbackMultiplier: number;
  label: string;
  /** Forward footwork / gap-closing lunge distance in world units on swing. */
  lungeDistance: number;
  rangeMultiplier: number;
  signatureLabel: string;
  signatureTrait: MeleeWeaponSignatureKind;
  speedMultiplier: number;
  /** Scales the lateral corridor or angular cleave span relative to baseline. */
  widthMultiplier: number;
}

/** Canonical catalog of close-up melee weapons composable with attributes & statuses. */
export const MELEE_WEAPON_CATALOG: Record<
  MeleeWeaponKind,
  MeleeWeaponDefinition
> = {
  anchor: {
    color: "#0284c7",
    critChanceBonus: 0.08,
    critMultiplierBonus: 0.25,
    damageMultiplier: 1.54,
    description:
      "Heavy iron ship anchor with a wide swing whose outer edge hits hardest.",
    hint: "Heavy arc · outer sweet spot",
    hitboxShape: "cleave-arc",
    id: "anchor",
    knockbackMultiplier: 1.75,
    label: "Anchor",
    lungeDistance: 0.24,
    rangeMultiplier: 1.44,
    signatureLabel:
      "Outer Swing: +35% damage & +25% crit at the outer 40% of the arc",
    signatureTrait: "tip-sweet-spot",
    speedMultiplier: 0.66,
    widthMultiplier: 1.7,
  },
  claws: {
    color: "#ef4444",
    critChanceBonus: 0.14,
    critMultiplierBonus: 0.2,
    damageMultiplier: 0.74,
    defaultMultiStrike: {
      count: 2,
      pattern: "cross",
      spreadRad: 0.78,
      staggerSeconds: 0.055,
    },
    description:
      "Fast lunging claws with twin swipes that cause bleed and deal extra damage to bleeding foes.",
    hint: "Lunge · twin bleed swipes",
    hitboxShape: "cleave-arc",
    id: "claws",
    knockbackMultiplier: 0.5,
    label: "Claws",
    lungeDistance: 0.46,
    rangeMultiplier: 0.94,
    signatureLabel:
      "Bleed Rend: twin X-swipes inflict bleed & deal +25% damage to bleeding foes",
    signatureTrait: "rending-claws",
    speedMultiplier: 1.34,
    widthMultiplier: 1.2,
  },
  greatsword: {
    color: "#f97316",
    critChanceBonus: 0.06,
    critMultiplierBonus: 0.15,
    damageMultiplier: 1.58,
    description:
      "Heavy broadsword with a wide 160° sweeping cleave and strong pushback.",
    hint: "Slow · wide 160° cleave",
    hitboxShape: "cleave-arc",
    id: "greatsword",
    knockbackMultiplier: 1.55,
    label: "Greatsword",
    lungeDistance: 0.26,
    rangeMultiplier: 1.38,
    signatureLabel:
      "Wide Cleave: 160° arc deals +20% bonus damage when hitting 2+ foes",
    signatureTrait: "cleave-heft",
    speedMultiplier: 0.7,
    widthMultiplier: 1.85,
  },
  katana: {
    color: "#e11d48",
    critChanceBonus: 0.22,
    critMultiplierBonus: 0.35,
    damageMultiplier: 1.08,
    description:
      "Lightning-fast dashing blade with snappy rapid slashes that bleed targets on crits.",
    hint: "Snappy · rapid dash cuts",
    hitboxShape: "corridor",
    id: "katana",
    knockbackMultiplier: 0.75,
    label: "Katana",
    lungeDistance: 0.68,
    rangeMultiplier: 1.38,
    signatureLabel:
      "Draw Cut: snappy 0.68m forward lunge · crits inflict bleed",
    signatureTrait: "iaido-dash",
    speedMultiplier: 2.1,
    widthMultiplier: 0.94,
  },
  nunchucks: {
    color: "#f59e0b",
    critChanceBonus: 0.08,
    damageMultiplier: 0.6,
    defaultMultiStrike: {
      count: 3,
      pattern: "flurry",
      spreadRad: 0.65,
      staggerSeconds: 0.065,
    },
    description:
      "Rapid 3-hit spinning baton flurry with quick forward footwork.",
    hint: "Fast · 3-hit flurry",
    hitboxShape: "cleave-arc",
    id: "nunchucks",
    knockbackMultiplier: 0.55,
    label: "Nunchucks",
    lungeDistance: 0.34,
    rangeMultiplier: 0.96,
    signatureLabel: "Rapid Flurry: 3 quick staggered strikes per swing",
    signatureTrait: "rapid-flurry",
    speedMultiplier: 1.42,
    widthMultiplier: 1.28,
  },
  polearm: {
    color: "#0ea5e9",
    critChanceBonus: 0.07,
    damageMultiplier: 1.24,
    description:
      "Long sweeping halberd for mid-range control with an outer-blade bonus.",
    hint: "Long · outer-blade sweep",
    hitboxShape: "cleave-arc",
    id: "polearm",
    knockbackMultiplier: 1.35,
    label: "Polearm",
    lungeDistance: 0.22,
    rangeMultiplier: 1.52,
    signatureLabel: "Long Sweep: +22% damage & +15% crit past 55% reach",
    signatureTrait: "tip-sweet-spot",
    speedMultiplier: 0.86,
    widthMultiplier: 1.55,
  },
  punch: {
    color: "#3b82f6",
    critChanceBonus: 0,
    damageMultiplier: 1.0,
    description:
      "Balanced unarmed strikes with a crisp jab-cross-haymaker cadence.",
    hint: "Balanced · crisp corridor",
    hitboxShape: "corridor",
    id: "punch",
    knockbackMultiplier: 1.0,
    label: "Punch",
    lungeDistance: 0.24,
    rangeMultiplier: 1.0,
    signatureLabel: "Combo Rhythm: focused corridor with steady 3-hit tempo",
    signatureTrait: "combo-rhythm",
    speedMultiplier: 1.0,
    widthMultiplier: 1.0,
  },
  scythe: {
    color: "#a855f7",
    critChanceBonus: 0.1,
    damageMultiplier: 1.2,
    description:
      "Wide hooked blade that pulls foes inward and hits low-HP targets harder.",
    hint: "Wide hook · pulls foes in",
    hitboxShape: "cleave-arc",
    id: "scythe",
    knockbackMultiplier: -0.75,
    label: "Scythe",
    lungeDistance: 0.2,
    rangeMultiplier: 1.42,
    signatureLabel:
      "Hook Pull: pulls foes inward & deals +25% damage below 40% HP",
    signatureTrait: "reaper-pull",
    speedMultiplier: 0.9,
    widthMultiplier: 1.75,
  },
  shield: {
    color: "#38bdf8",
    critChanceBonus: 0.05,
    damageMultiplier: 1.18,
    description:
      "Heavy charging shield that shoves foes back, interrupts attacks, and grants a brief guard barrier on hit.",
    hint: "Charge bash · stun & barrier",
    hitboxShape: "corridor",
    id: "shield",
    knockbackMultiplier: 2.05,
    label: "Shield",
    lungeDistance: 0.55,
    rangeMultiplier: 1.05,
    signatureLabel: "Shield Bash: stuns for 0.45s & grants +8 barrier on hit",
    signatureTrait: "shield-bash",
    speedMultiplier: 0.92,
    widthMultiplier: 1.38,
  },
  spear: {
    color: "#14b8a6",
    critChanceBonus: 0.12,
    critMultiplierBonus: 0.15,
    damageMultiplier: 1.12,
    description:
      "Long thrusting spear with extra damage and crit chance at the tip.",
    hint: "Long · tip sweet spot",
    hitboxShape: "corridor",
    id: "spear",
    knockbackMultiplier: 1.15,
    label: "Spear",
    lungeDistance: 0.34,
    rangeMultiplier: 1.68,
    signatureLabel: "Tip Strike: +30% damage & +25% crit at tip range (65%+)",
    signatureTrait: "tip-sweet-spot",
    speedMultiplier: 1.06,
    widthMultiplier: 0.7,
  },
  "twin-daggers": {
    color: "#ec4899",
    critChanceBonus: 0.18,
    critMultiplierBonus: 0.2,
    damageMultiplier: 0.74,
    defaultMultiStrike: {
      count: 2,
      pattern: "cross",
      spreadRad: 0.72,
      staggerSeconds: 0.055,
    },
    description:
      "Fast dual daggers with twin X-slashes and bonus damage from behind.",
    hint: "Rapid · twin X + backstab",
    hitboxShape: "cleave-arc",
    id: "twin-daggers",
    knockbackMultiplier: 0.45,
    label: "Twin Daggers",
    lungeDistance: 0.42,
    rangeMultiplier: 0.92,
    signatureLabel:
      "Backstab: twin X-slashes hit twice & deal +45% damage from behind",
    signatureTrait: "backstab-blades",
    speedMultiplier: 1.38,
    widthMultiplier: 1.15,
  },
  warhammer: {
    color: "#eab308",
    critChanceBonus: 0.06,
    critMultiplierBonus: 0.2,
    damageMultiplier: 1.64,
    description:
      "Heavy hammer that slams an impact zone ahead, staggering foes and cancelling attacks.",
    hint: "Heavy · slam & stun",
    hitboxShape: "slam-crater",
    id: "warhammer",
    knockbackMultiplier: 1.85,
    label: "Warhammer",
    lungeDistance: 0.2,
    rangeMultiplier: 1.16,
    signatureLabel:
      "Ground Slam: circular impact ahead interrupts attacks (0.38s stun)",
    signatureTrait: "crater-stagger",
    speedMultiplier: 0.66,
    widthMultiplier: 1.32,
  },
  whip: {
    color: "#f43f5e",
    critChanceBonus: 0.09,
    critMultiplierBonus: 0.25,
    damageMultiplier: 0.98,
    description:
      "Long curved lash that deals a sharp high-crit snap at the tip.",
    hint: "Max reach · tip snap",
    hitboxShape: "lash-line",
    id: "whip",
    knockbackMultiplier: 1.25,
    label: "Whip",
    lungeDistance: 0.08,
    rangeMultiplier: 1.78,
    signatureLabel:
      "Tip Snap: +35% damage & +30% crit in the outer 32% of the lash",
    signatureTrait: "tip-crack",
    speedMultiplier: 1.08,
    widthMultiplier: 0.85,
  },
};

/** Ordered list of weapon kinds shown in the Power Builder weapon selector. */
export const MELEE_WEAPON_ORDER: readonly MeleeWeaponKind[] = [
  "punch",
  "spear",
  "katana",
  "twin-daggers",
  "claws",
  "nunchucks",
  "polearm",
  "greatsword",
  "scythe",
  "warhammer",
  "anchor",
  "shield",
  "whip",
];

/** Supported multi-strike close-up layouts (modeled after Sephiria Cleave / Barrage / Whirlwind). */
export type MeleeMultiStrikePattern = "cone" | "cross" | "flurry" | "ring";

/** Maximum stacks for stacking Poison DoT (modeled after Hades Hangover). */
export const MAX_POISON_STACKS = 5;

/** Maximum stacks for stacking Burn DoT (e.g. Wildfire Phantom hops). */
export const MAX_BURN_STACKS = 10;

/** Buildup gauge threshold (0..100) that triggers full Confusion on an enemy. */
export const CONFUSION_BUILDUP_THRESHOLD = 100;

/** Elemental & physical status effects that attacks, companions, and hazards can inflict. */
export type MeleeStatusEffectId =
  "bleed" | "burn" | "chill" | "confusion" | "poison" | "stun";

/** Status effect payload attached to a close-up, ranged, or companion attack. */
export interface MeleeStatusApplication {
  durationSeconds: number;
  kind: MeleeStatusEffectId;
  /** DPS for burn/bleed/poison, slow ratio for chill, buildup (0..100) for confusion, or unused for stun. */
  magnitude: number;
  /** When `true` on burn, stacks additively up to `MAX_BURN_STACKS` instead of only taking `max`. */
  stack?: boolean;
}

/** Composable modifier applied to a base close-up melee skill spec. */
export type MeleeModifier =
  | {
      /** Enables hold-to-charge power-up scaling damage, reach, knockback, crit, and optional whirlwind. */
      bonusCritChanceAtFull?: number;
      damageMultiplierMax?: number;
      kind: "charge";
      knockbackMultiplierMax?: number;
      maxChargeSeconds?: number;
      minChargeSeconds?: number;
      rangeMultiplierMax?: number;
      whirlwindAtFull?: boolean;
    }
  | {
      /** Multi-hit slash pattern: cone fan, cross X-slash, 360° ring, or staggered flurry barrage. */
      count: number;
      kind: "multi-strike";
      pattern: MeleeMultiStrikePattern;
      spreadRad?: number;
      staggerSeconds?: number;
    }
  | {
      /** Extends melee reach and cleave arc width (`1.4` = +40% reach). */
      kind: "range";
      multiplier: number;
    }
  | {
      /** Increases swing speed (`1.3` = 30% faster swings / shorter cooldown). */
      kind: "speed";
      multiplier: number;
    }
  | {
      /** Increases raw strike damage via multiplier and/or flat bonus. */
      damageMultiplier?: number;
      flatBonus?: number;
      kind: "power";
    }
  | {
      /** Adds critical strike chance (`0..1`) and/or extra crit damage multiplier. */
      bonusChance: number;
      bonusMultiplier?: number;
      kind: "crit";
    }
  | {
      /** Attaches a status effect (burn, chill, bleed, stun) applied on every hit. */
      effect: MeleeStatusApplication;
      kind: "status";
    }
  | {
      /** Scales knockback distance on hit (`1.6` = +60% knockback). */
      kind: "knockback";
      multiplier: number;
    }
  | {
      /** Selects a base close-up weapon archetype (hitbox, cadence, and visuals). */
      kind: "weapon";
      weaponKind: MeleeWeaponKind;
    };

/** Hold-to-charge tuning for close-up melee attacks. */
export interface MeleeChargeConfig {
  bonusCritChanceAtFull: number;
  damageMultiplierMax: number;
  knockbackMultiplierMax: number;
  maxChargeSeconds: number;
  minChargeSeconds: number;
  rangeMultiplierMax: number;
  whirlwindAtFull: boolean;
}

/** Multi-strike configuration for close-up melee attacks. */
export interface MeleeMultiStrikeConfig {
  count: number;
  pattern: MeleeMultiStrikePattern;
  spreadRad: number;
  staggerSeconds: number;
}

/** Fully resolved close-up melee skill blueprint after applying all modifiers. */
export interface MeleeSkillSpec {
  charge: MeleeChargeConfig | null;
  critChance: number;
  critMultiplier: number;
  damageMultiplier: number;
  flatDamageBonus: number;
  fullCircle: boolean;
  knockbackMultiplier: number;
  multiStrike: MeleeMultiStrikeConfig;
  rangeMultiplier: number;
  speedMultiplier: number;
  statusEffects: MeleeStatusApplication[];
  weaponKind: MeleeWeaponKind;
  widthMultiplier: number;
}

/** Queued follow-up strike generated by a `"flurry"` multi-strike pattern. */
export interface PendingMeleeStrike {
  aimDir: GridPoint;
  chargeRatio: number;
  delaySeconds: number;
  id: string;
  spec: MeleeSkillSpec;
}

/** Captured charge release waiting for cooldown/hit-stop to clear. */
export interface BufferedMeleeRelease {
  active: boolean;
  aimDir: GridPoint;
  chargeRatio: number;
  elapsedAtRelease: number;
  expiresInSeconds: number;
}

/** Frozen per-strike geometry and timing snapshot derived at cast time. */
export interface MeleeStrikeAngleSnapshot {
  angle: number;
  chargeRatio: number;
  delaySeconds: number;
  fullCircle: boolean;
  halfArcRad: number;
  origin: GridPoint;
  reach: number;
  sweepDirection: -1 | 1;
  weaponKind: MeleeWeaponKind;
  widthMultiplier: number;
}

/** Active hold-to-charge state for close-up attacks. */
export interface MeleeChargeState {
  active: boolean;
  aimDir: GridPoint;
  elapsedSeconds: number;
  maxChargeSeconds: number;
  minChargeSeconds: number;
}

/** Per-strike spawn offset returned by `computeMeleeStrikeOffsets`. */
export interface MeleeStrikeOffset {
  angle: number;
  delaySeconds: number;
  sweepDirection: -1 | 1;
}

const MAX_MULTI_STRIKE_COUNT = 8;
const MAX_RANGE_MULTIPLIER = 3.2;
const MAX_SPEED_MULTIPLIER = 3.0;
const MAX_KNOCKBACK_MULTIPLIER = 4.0;

/** Baseline close-up melee spec (instant strike by default; slot Charge Strike gem for hold-to-charge). */
export const BASE_MELEE_SKILL_SPEC: MeleeSkillSpec = {
  charge: null,
  critChance: 0.08,
  critMultiplier: 1.75,
  damageMultiplier: 1,
  flatDamageBonus: 0,
  fullCircle: false,
  knockbackMultiplier: 1,
  multiStrike: {
    count: 1,
    pattern: "cone",
    spreadRad: 0.65,
    staggerSeconds: 0.08,
  },
  rangeMultiplier: 1,
  speedMultiplier: 1,
  statusEffects: [],
  weaponKind: "punch",
  widthMultiplier: 1,
};

/** Reusable Sephiria-inspired close-up modifier presets. */
export const MELEE_MODIFIER_PRESETS = {
  bleedEdge: {
    effect: { durationSeconds: 3, kind: "bleed", magnitude: 6 },
    kind: "status",
  },
  chargeStrike: {
    bonusCritChanceAtFull: 0.35,
    damageMultiplierMax: 2.35,
    kind: "charge",
    knockbackMultiplierMax: 2.0,
    maxChargeSeconds: 0.72,
    minChargeSeconds: 0.14,
    rangeMultiplierMax: 1.55,
    whirlwindAtFull: false,
  },
  critEdge: {
    bonusChance: 0.25,
    bonusMultiplier: 0.4,
    kind: "crit",
  },
  crossSlash: {
    count: 2,
    kind: "multi-strike",
    pattern: "cross",
    spreadRad: 0.8,
  },
  daggerFlurry: {
    count: 3,
    kind: "multi-strike",
    pattern: "flurry",
    staggerSeconds: 0.075,
  },
  fastSwings: {
    kind: "speed",
    multiplier: 1.35,
  },
  greatswordPower: {
    damageMultiplier: 1.45,
    flatBonus: 4,
    kind: "power",
  },
  heavyKnockback: {
    kind: "knockback",
    multiplier: 1.85,
  },
  ringWhirlwind: {
    count: 4,
    kind: "multi-strike",
    pattern: "ring",
  },
  stunSlam: {
    effect: { durationSeconds: 1.1, kind: "stun", magnitude: 1 },
    kind: "status",
  },
  wideCleave: {
    kind: "range",
    multiplier: 1.45,
  },
} satisfies Record<string, MeleeModifier>;

/** Canonical melee preset keys pulled directly from `MELEE_MODIFIER_PRESETS`. */
export type MeleePresetKey = keyof typeof MELEE_MODIFIER_PRESETS;

/** Friendly display metadata for close-up melee modifiers. */
export const MELEE_PRESET_LABELS: Record<
  MeleePresetKey,
  { hint: string; label: string }
> = {
  bleedEdge: { hint: "Bleed DoT on hit", label: "Bleed" },
  chargeStrike: {
    hint: "Hold to charge up to 2.35× dmg & +35% crit",
    label: "Charge Strike",
  },
  critEdge: { hint: "+25% crit, +40% mult", label: "Crit Edge" },
  crossSlash: { hint: "Double X-slash", label: "Cross ×2" },
  daggerFlurry: { hint: "Rapid 3-hit flurry", label: "Flurry ×3" },
  fastSwings: { hint: "+35% swing speed", label: "Fast Swings" },
  greatswordPower: { hint: "+45% dmg & +4 flat", label: "Heavy Power" },
  heavyKnockback: { hint: "+85% knockback", label: "Knockback" },
  ringWhirlwind: { hint: "360° spin cleave", label: "Whirlwind" },
  stunSlam: { hint: "Stuns & cancels", label: "Stun" },
  wideCleave: { hint: "+45% reach & arc", label: "Wide Cleave" },
};

/**
 * Composes an ordered list of melee modifiers onto a base close-up skill spec.
 * @param base - Starting melee skill blueprint
 * @param modifiers - Ordered modifiers to apply
 * @returns Fully resolved melee skill spec
 */
export function composeMeleeSpec(
  base: MeleeSkillSpec,
  modifiers: readonly MeleeModifier[],
): MeleeSkillSpec {
  let charge = base.charge ? { ...base.charge } : null;
  let critChance = base.critChance;
  let critMultiplier = base.critMultiplier;
  let damageMultiplier = base.damageMultiplier;
  let flatDamageBonus = base.flatDamageBonus;
  let knockbackMultiplier = base.knockbackMultiplier;
  let multiStrike = { ...base.multiStrike };
  let rangeMultiplier = base.rangeMultiplier;
  let speedMultiplier = base.speedMultiplier;
  let weaponKind: MeleeWeaponKind = base.weaponKind;
  let widthMultiplier = base.widthMultiplier;
  const statusEffects = base.statusEffects.map((item) => ({ ...item }));

  for (const mod of modifiers) {
    switch (mod.kind) {
      case "weapon": {
        const weapon = MELEE_WEAPON_CATALOG[mod.weaponKind];
        weaponKind = weapon.id;
        damageMultiplier *= weapon.damageMultiplier;
        rangeMultiplier = Math.min(
          MAX_RANGE_MULTIPLIER,
          rangeMultiplier * weapon.rangeMultiplier,
        );
        speedMultiplier = Math.min(
          MAX_SPEED_MULTIPLIER,
          speedMultiplier * weapon.speedMultiplier,
        );
        widthMultiplier *= weapon.widthMultiplier;
        critChance = Math.min(
          1,
          Math.max(0, critChance + weapon.critChanceBonus),
        );
        critMultiplier = Math.max(
          1.1,
          critMultiplier + (weapon.critMultiplierBonus ?? 0),
        );
        knockbackMultiplier *= weapon.knockbackMultiplier;
        if (weapon.defaultMultiStrike) {
          multiStrike = { ...weapon.defaultMultiStrike };
        }
        break;
      }
      case "charge": {
        charge = {
          bonusCritChanceAtFull:
            mod.bonusCritChanceAtFull ?? charge?.bonusCritChanceAtFull ?? 0.35,
          damageMultiplierMax:
            mod.damageMultiplierMax ?? charge?.damageMultiplierMax ?? 2.35,
          knockbackMultiplierMax:
            mod.knockbackMultiplierMax ?? charge?.knockbackMultiplierMax ?? 2.0,
          maxChargeSeconds: Math.max(
            0.2,
            mod.maxChargeSeconds ?? charge?.maxChargeSeconds ?? 0.72,
          ),
          minChargeSeconds: Math.max(
            0.05,
            mod.minChargeSeconds ?? charge?.minChargeSeconds ?? 0.14,
          ),
          rangeMultiplierMax:
            mod.rangeMultiplierMax ?? charge?.rangeMultiplierMax ?? 1.55,
          whirlwindAtFull:
            mod.whirlwindAtFull ?? charge?.whirlwindAtFull ?? true,
        };
        break;
      }
      case "multi-strike": {
        multiStrike = {
          count: Math.min(
            MAX_MULTI_STRIKE_COUNT,
            Math.max(1, Math.floor(mod.count)),
          ),
          pattern: mod.pattern,
          spreadRad: mod.spreadRad ?? multiStrike.spreadRad,
          staggerSeconds: Math.max(
            0.03,
            mod.staggerSeconds ?? multiStrike.staggerSeconds,
          ),
        };
        break;
      }
      case "range": {
        rangeMultiplier = Math.min(
          MAX_RANGE_MULTIPLIER,
          rangeMultiplier * Math.max(0.5, mod.multiplier),
        );
        break;
      }
      case "speed": {
        speedMultiplier = Math.min(
          MAX_SPEED_MULTIPLIER,
          speedMultiplier * Math.max(0.4, mod.multiplier),
        );
        break;
      }
      case "power": {
        damageMultiplier *= Math.max(0.25, mod.damageMultiplier ?? 1);
        flatDamageBonus += mod.flatBonus ?? 0;
        break;
      }
      case "crit": {
        critChance = Math.min(1, Math.max(0, critChance + mod.bonusChance));
        critMultiplier = Math.max(
          1.1,
          critMultiplier + (mod.bonusMultiplier ?? 0),
        );
        break;
      }
      case "status": {
        mergeStatusEffect(statusEffects, mod.effect);
        break;
      }
      case "knockback": {
        const sign = knockbackMultiplier < 0 ? -1 : 1;
        const scaled = Math.min(
          MAX_KNOCKBACK_MULTIPLIER,
          Math.abs(knockbackMultiplier) * Math.max(0.25, mod.multiplier),
        );
        knockbackMultiplier = sign * scaled;
        break;
      }
    }
  }

  return {
    charge,
    critChance,
    critMultiplier,
    damageMultiplier,
    flatDamageBonus,
    fullCircle: base.fullCircle || multiStrike.pattern === "ring",
    knockbackMultiplier,
    multiStrike,
    rangeMultiplier,
    speedMultiplier,
    statusEffects,
    weaponKind,
    widthMultiplier,
  };
}

/**
 * Resolves the effective melee spec for a recipe's node list by applying any
 * `melee-weapon:*` and `melee-preset:*` modifiers on top of `baseSpec`.
 * Matches `simulationAdapter.ts` so charge timing stays consistent with release scaling.
 * @param baseSpec - Baseline melee skill spec from the player's global state
 * @param nodes - Optional Power Recipe node list for the equipped melee ability
 * @returns Effective composed melee skill spec
 */
export function resolveMeleeSpecFromRecipeNodes(
  baseSpec: MeleeSkillSpec,
  nodes?: ReadonlyArray<{ featureId: string }>,
): MeleeSkillSpec {
  if (!nodes || nodes.length === 0) return baseSpec;
  const modifiers: MeleeModifier[] = [];
  for (const node of nodes) {
    if (node.featureId.startsWith("melee-weapon:")) {
      modifiers.push({
        kind: "weapon",
        weaponKind: node.featureId.slice(
          "melee-weapon:".length,
        ) as MeleeWeaponKind,
      });
    } else if (node.featureId.startsWith("melee-preset:")) {
      const key = node.featureId.slice(
        "melee-preset:".length,
      ) as MeleePresetKey;
      const preset = MELEE_MODIFIER_PRESETS[key];
      if (preset) modifiers.push(preset);
    }
  }
  return modifiers.length > 0
    ? composeMeleeSpec(baseSpec, modifiers)
    : baseSpec;
}

/**
 * Starts a hold-to-charge state for a close-up melee skill.
 * @param spec - Effective melee skill spec
 * @param aimDir - Initial aim direction
 * @returns Active melee charge state
 */
export function beginMeleeCharge(
  spec: MeleeSkillSpec,
  aimDir: GridPoint,
): MeleeChargeState {
  return {
    active: true,
    aimDir: normalizeDir(aimDir),
    elapsedSeconds: 0,
    maxChargeSeconds: spec.charge?.maxChargeSeconds ?? 0.72,
    minChargeSeconds: spec.charge?.minChargeSeconds ?? 0.14,
  };
}

/**
 * Advances an active close-up melee charge timer.
 * @param charge - Current charge state
 * @param dtSeconds - Elapsed frame time
 * @param aimDir - Latest aim direction
 * @returns Updated charge state
 */
export function advanceMeleeCharge(
  charge: MeleeChargeState,
  dtSeconds: number,
  aimDir: GridPoint,
): MeleeChargeState {
  if (!charge.active) return charge;
  return {
    ...charge,
    aimDir: normalizeDir(aimDir),
    elapsedSeconds: Math.min(
      charge.maxChargeSeconds,
      charge.elapsedSeconds + Math.max(0, dtSeconds),
    ),
  };
}

/**
 * Converts a melee charge state into a normalized `[0, 1]` power ratio.
 * Quick taps below `minChargeSeconds` cleanly return `0`.
 * @param charge - Charge state at release
 * @returns Normalized charge ratio in `[0, 1]`
 */
export function getMeleeChargeRatio(charge: MeleeChargeState): number {
  if (charge.elapsedSeconds < charge.minChargeSeconds) return 0;
  const span = Math.max(
    0.01,
    charge.maxChargeSeconds - charge.minChargeSeconds,
  );
  return Math.min(1, (charge.elapsedSeconds - charge.minChargeSeconds) / span);
}

/**
 * Scales a melee skill spec by a normalized `chargeRatio` in `[0, 1]`.
 * At full charge (`>= 0.99`), grants bonus crit chance and optional 360° whirlwind cleave.
 * @param spec - Composed melee skill spec
 * @param chargeRatio - Normalized release charge ratio in `[0, 1]`
 * @returns Charge-scaled melee skill spec
 */
export function applyChargeToMeleeSpec(
  spec: MeleeSkillSpec,
  chargeRatio: number,
): MeleeSkillSpec {
  const ratio = Math.min(1, Math.max(0, chargeRatio));
  if (!spec.charge || ratio <= 0) return spec;
  const cfg = spec.charge;
  const isFull = ratio >= 0.99;

  return {
    ...spec,
    critChance: Math.min(
      1,
      spec.critChance + (isFull ? cfg.bonusCritChanceAtFull : 0),
    ),
    damageMultiplier:
      spec.damageMultiplier * (1 + (cfg.damageMultiplierMax - 1) * ratio),
    fullCircle: spec.fullCircle || (isFull && cfg.whirlwindAtFull),
    knockbackMultiplier:
      spec.knockbackMultiplier * (1 + (cfg.knockbackMultiplierMax - 1) * ratio),
    rangeMultiplier:
      spec.rangeMultiplier * (1 + (cfg.rangeMultiplierMax - 1) * ratio),
  };
}

/**
 * Computes strike angles, stagger delays, and sweep directions for a melee multi-strike pattern.
 * @param multiStrike - Multi-strike pattern configuration
 * @param aimAngle - Base world aim angle in radians
 * @returns Ordered strike offset list of length `multiStrike.count`
 */
export function computeMeleeStrikeOffsets(
  multiStrike: MeleeMultiStrikeConfig,
  aimAngle: number,
): MeleeStrikeOffset[] {
  const count = Math.max(1, Math.floor(multiStrike.count));
  if (count === 1) {
    return [{ angle: aimAngle, delaySeconds: 0, sweepDirection: 1 }];
  }

  const offsets: MeleeStrikeOffset[] = [];
  for (let i = 0; i < count; i += 1) {
    const sweepDirection: -1 | 1 = i % 2 === 0 ? 1 : -1;
    if (multiStrike.pattern === "ring") {
      offsets.push({
        angle: aimAngle + (i * Math.PI * 2) / count,
        delaySeconds: 0,
        sweepDirection,
      });
      continue;
    }
    if (multiStrike.pattern === "flurry") {
      offsets.push({
        angle: aimAngle + (i % 2 === 0 ? -0.08 : 0.08),
        delaySeconds: i * multiStrike.staggerSeconds,
        sweepDirection,
      });
      continue;
    }
    if (multiStrike.pattern === "cross") {
      const sign = i % 2 === 0 ? -1 : 1;
      offsets.push({
        angle: aimAngle + sign * (multiStrike.spreadRad * 0.35),
        delaySeconds: 0,
        sweepDirection,
      });
      continue;
    }
    // Symmetric "cone" fan centered on `aimAngle`
    const t = i / (count - 1) - 0.5;
    offsets.push({
      angle: aimAngle + t * multiStrike.spreadRad,
      delaySeconds: 0,
      sweepDirection,
    });
  }
  return offsets;
}

/**
 * Rolls a critical hit deterministically using the supplied RNG.
 * @param baseDamage - Pre-crit damage amount
 * @param critChance - Probability in `[0, 1]`
 * @param critMultiplier - Damage multiplier when a crit lands
 * @param rng - Random number generator returning `[0, 1)`
 * @returns Final rounded damage and whether the hit crit
 */
export function rollCriticalHit(
  baseDamage: number,
  critChance: number,
  critMultiplier: number,
  rng: () => number = Math.random,
): { damage: number; isCrit: boolean } {
  const clampedChance = Math.min(1, Math.max(0, critChance));
  const isCrit = clampedChance > 0 && rng() < clampedChance;
  return {
    damage: isCrit
      ? Math.max(1, Math.round(baseDamage * critMultiplier))
      : Math.max(1, Math.round(baseDamage)),
    isCrit,
  };
}

/** Default window (seconds) for keeping a buffered melee charge release alive. */
export const DEFAULT_MELEE_RELEASE_BUFFER_SECONDS = 0.22;

/**
 * Captures a charge release into an input buffer so releasing during cooldown
 * or hit-stop preserves exact charge ratio and aim direction (including
 * perfect-timing windows).
 * @param charge - Charge state at the moment the player releases input
 * @param bufferWindowSeconds - Time before the buffered release expires
 * @returns Buffered release record
 */
export function bufferMeleeChargeRelease(
  charge: MeleeChargeState,
  bufferWindowSeconds = DEFAULT_MELEE_RELEASE_BUFFER_SECONDS,
): BufferedMeleeRelease {
  return {
    active: true,
    aimDir: normalizeDir(charge.aimDir),
    chargeRatio: getMeleeChargeRatio(charge),
    elapsedAtRelease: charge.elapsedSeconds,
    expiresInSeconds: Math.max(0, bufferWindowSeconds),
  };
}

/**
 * Advances a buffered melee charge release TTL and expires it cleanly at zero.
 * @param buffered - Active or inactive buffered release
 * @param dtSeconds - Elapsed simulation step
 * @returns Updated buffered release state
 */
export function stepBufferedMeleeRelease(
  buffered: BufferedMeleeRelease | null,
  dtSeconds: number,
): BufferedMeleeRelease | null {
  if (!buffered?.active) return null;
  const remaining = buffered.expiresInSeconds - Math.max(0, dtSeconds);
  if (remaining <= 0) return null;
  return { ...buffered, expiresInSeconds: remaining };
}

/**
 * Consumes a buffered melee release if active, preserving captured aim and
 * charge ratio.
 * @param buffered - Buffered release candidate
 * @returns Captured release payload or `null` if unavailable
 */
export function consumeBufferedMeleeRelease(
  buffered: BufferedMeleeRelease | null,
): {
  aimDir: GridPoint;
  chargeRatio: number;
  elapsedAtRelease: number;
} | null {
  if (!buffered?.active) return null;
  return {
    aimDir: { ...buffered.aimDir },
    chargeRatio: buffered.chargeRatio,
    elapsedAtRelease: buffered.elapsedAtRelease,
  };
}

/**
 * Computes effective weapon reach, lateral width multiplier, and half-arc
 * angle for a composed melee skill spec.
 * @param baseReach - Baseline close-up reach in world units
 * @param spec - Composed melee skill spec (typically after charge scaling)
 * @param baseHalfArcRad - Baseline half-angle arc in radians
 * @returns Effective geometry values for hit detection and sweet-spot checks
 */
export function computeEffectiveMeleeGeometry(
  baseReach: number,
  spec: MeleeSkillSpec,
  baseHalfArcRad = 0.62,
): {
  halfArcRad: number;
  reach: number;
  widthMultiplier: number;
} {
  const reach = Math.max(
    0.25,
    baseReach * Math.max(0.25, spec.rangeMultiplier),
  );
  const widthMultiplier = Math.max(0.25, spec.widthMultiplier);
  const halfArcRad = spec.fullCircle
    ? Math.PI
    : Math.min(Math.PI, baseHalfArcRad * Math.max(0.5, widthMultiplier));
  return { halfArcRad, reach, widthMultiplier };
}

/**
 * Checks whether a target circle intersects a melee swing arc or full-circle
 * whirlwind centered on `attackerPos`.
 * @param attackerPos - Attacker origin in world units
 * @param targetPos - Target center in world units
 * @param targetRadius - Target collision radius
 * @param aimAngle - Strike direction angle in radians
 * @param reach - Effective weapon reach
 * @param halfArcRad - Half angular span of the swing cone
 * @param fullCircle - True for 360-degree swings
 * @returns Whether the target is inside the melee hit volume
 */
export function isTargetInMeleeArc(
  attackerPos: GridPoint,
  targetPos: GridPoint,
  targetRadius: number,
  aimAngle: number,
  reach: number,
  halfArcRad: number,
  fullCircle: boolean,
): boolean {
  const dx = targetPos.x - attackerPos.x;
  const dy = targetPos.y - attackerPos.y;
  const dist = Math.hypot(dx, dy);
  if (dist > reach + Math.max(0, targetRadius)) return false;
  if (fullCircle || dist < 0.35) return true;
  const angleToTarget = Math.atan2(dy, dx);
  let diff = Math.abs(angleToTarget - aimAngle);
  if (diff > Math.PI) diff = Math.PI * 2 - diff;
  return diff <= halfArcRad + 0.15;
}

/**
 * Builds frozen strike snapshots for every swing in a multi-strike pattern
 * (`cone`, `cross`, `ring`, `flurry`) using the cast-time origin, aim, and
 * charge ratio.
 * @param baseReach - Baseline melee reach
 * @param spec - Composed melee skill spec (pre-charge or already charged)
 * @param castOrigin - World position when the attack was committed
 * @param aimDir - Aim vector when the attack was committed
 * @param chargeRatio - Normalized release charge ratio in `[0, 1]`
 * @param baseHalfArcRad - Baseline half-angle arc in radians
 * @returns Ordered list of strike angle snapshots
 */
export function resolveMeleeStrikeSnapshots(
  baseReach: number,
  spec: MeleeSkillSpec,
  castOrigin: GridPoint,
  aimDir: GridPoint,
  chargeRatio: number,
  baseHalfArcRad = 0.62,
): MeleeStrikeAngleSnapshot[] {
  const normalizedAim = normalizeDir(aimDir);
  const aimAngle = Math.atan2(normalizedAim.y, normalizedAim.x);
  const chargedSpec = applyChargeToMeleeSpec(spec, chargeRatio);
  const geometry = computeEffectiveMeleeGeometry(
    baseReach,
    chargedSpec,
    baseHalfArcRad,
  );
  const offsets = computeMeleeStrikeOffsets(chargedSpec.multiStrike, aimAngle);

  return offsets.map((offset) => ({
    angle: offset.angle,
    chargeRatio: Math.min(1, Math.max(0, chargeRatio)),
    delaySeconds: offset.delaySeconds,
    fullCircle: chargedSpec.fullCircle,
    halfArcRad: geometry.halfArcRad,
    origin: { ...castOrigin },
    reach: geometry.reach,
    sweepDirection: offset.sweepDirection,
    weaponKind: chargedSpec.weaponKind,
    widthMultiplier: geometry.widthMultiplier,
  }));
}

/**
 * Evaluates whether an enemy circle intersects the weapon-specific spatial hit
 * volume (`corridor`, `cleave-arc`, `slam-crater`, or `lash-line`) for a single
 * swing angle.
 * @param attackerPos - Attacker origin in world units
 * @param targetPos - Target center in world units
 * @param targetRadius - Target collision radius
 * @param strikeAngle - World strike angle in radians
 * @param reach - Effective reach in world units
 * @param widthMultiplier - Effective weapon width/arc scalar
 * @param weaponKind - Active melee weapon archetype
 * @param fullCircle - True when a 360-degree whirlwind is active
 * @param baseCorridorHalfWidth - Baseline corridor half-width for linear strikes
 * @returns True if the target is struck by this swing
 */
export function isTargetInWeaponHitVolume(
  attackerPos: GridPoint,
  targetPos: GridPoint,
  targetRadius: number,
  strikeAngle: number,
  reach: number,
  widthMultiplier: number,
  weaponKind: MeleeWeaponKind,
  fullCircle: boolean,
  baseCorridorHalfWidth = 0.54,
): boolean {
  const dx = targetPos.x - attackerPos.x;
  const dy = targetPos.y - attackerPos.y;
  const dist = Math.hypot(dx, dy);
  const safeTargetRadius = Math.max(0, targetRadius);

  if (fullCircle) {
    return dist <= reach + safeTargetRadius;
  }

  const weapon = MELEE_WEAPON_CATALOG[weaponKind];
  const sx = Math.cos(strikeAngle);
  const sy = Math.sin(strikeAngle);
  const forwardProj = dx * sx + dy * sy;
  const lateralDist = Math.abs(-dx * sy + dy * sx);

  if (weapon.hitboxShape === "slam-crater") {
    const craterDist = reach * 0.68;
    const craterRadius = Math.max(
      0.72,
      reach * 0.44 * Math.max(0.8, widthMultiplier * 0.85),
    );
    const craterX = attackerPos.x + sx * craterDist;
    const craterY = attackerPos.y + sy * craterDist;
    const distToCrater = Math.hypot(
      targetPos.x - craterX,
      targetPos.y - craterY,
    );
    if (distToCrater <= craterRadius + safeTargetRadius) {
      return true;
    }
    // Also catch enemies pressed directly against the haft during the wind-down
    return (
      forwardProj >= -0.15 &&
      forwardProj <= craterDist &&
      lateralDist <= 0.52 + safeTargetRadius
    );
  }

  if (weapon.hitboxShape === "cleave-arc") {
    const halfArc = Math.min(
      Math.PI * 0.92,
      Math.max(0.45, 0.52 * widthMultiplier),
    );
    return isTargetInMeleeArc(
      attackerPos,
      targetPos,
      safeTargetRadius,
      strikeAngle,
      reach,
      halfArc,
      false,
    );
  }

  if (weapon.hitboxShape === "lash-line") {
    const lashHalfWidth =
      baseCorridorHalfWidth * Math.max(0.75, widthMultiplier) + 0.14;
    return (
      forwardProj >= -0.15 &&
      forwardProj <= reach + safeTargetRadius &&
      lateralDist <= lashHalfWidth + safeTargetRadius
    );
  }

  // Crisp focused corridor ("punch", "spear", "katana", "shield")
  const scaledCorridor =
    baseCorridorHalfWidth * Math.max(0.55, widthMultiplier);
  return (
    forwardProj >= -0.2 &&
    forwardProj <= reach + safeTargetRadius &&
    lateralDist <= scaledCorridor + safeTargetRadius
  );
}

/**
 * Computes a body-stop forward lunge position for a melee swing:
 * steps along `aimDir` by `lungeDistance`, stopping cleanly `stopGap` units in
 * front of the nearest living target in the forward lane so the wielder never
 * slides inside an enemy's collision circle.
 * @param origin - Starting attacker position
 * @param aimDir - Desired attack direction
 * @param lungeDistance - Desired forward step in world units
 * @param targets - Living enemy positions and radii
 * @param resolveCollision - World collision clamp
 * @param stopGap - Minimum body separation kept in front of nearest foe
 * @returns Clamped post-lunge attacker position and actual distance stepped
 */
export function computeWeaponLungeEndpoint(
  origin: GridPoint,
  aimDir: GridPoint,
  lungeDistance: number,
  targets: ReadonlyArray<{ position: GridPoint; radius: number }>,
  resolveCollision: (point: GridPoint) => GridPoint = (p) => p,
  stopGap = 0.78,
): { distanceStepped: number; position: GridPoint } {
  if (lungeDistance <= 0.001) {
    return { distanceStepped: 0, position: { ...origin } };
  }
  const dir = normalizeDir(aimDir);
  let allowedDist = lungeDistance;

  for (const target of targets) {
    const dx = target.position.x - origin.x;
    const dy = target.position.y - origin.y;
    const forward = dx * dir.x + dy * dir.y;
    const lateral = Math.abs(-dx * dir.y + dy * dir.x);
    if (forward > 0 && lateral <= Math.max(0.75, target.radius + 0.45)) {
      const maxBeforeBody = Math.max(0, forward - (target.radius + stopGap));
      allowedDist = Math.min(allowedDist, maxBeforeBody);
    }
  }

  if (allowedDist <= 0.001) {
    return { distanceStepped: 0, position: { ...origin } };
  }

  const resolved = resolveCollision({
    x: origin.x + dir.x * allowedDist,
    y: origin.y + dir.y * allowedDist,
  });
  return {
    distanceStepped: Math.hypot(resolved.x - origin.x, resolved.y - origin.y),
    position: resolved,
  };
}

/** Context required to evaluate a melee weapon's innate tactical signature on hit. */
export interface WeaponSignatureHitInput {
  attackerPos: GridPoint;
  hitTargetCount: number;
  reach: number;
  targetFacing: -1 | 1;
  targetHasBleed: boolean;
  targetHealth: number;
  targetMaxHealth: number;
  targetPos: GridPoint;
  weaponKind: MeleeWeaponKind;
}

/** Computed per-hit modifiers and tactical side-effects from a weapon's innate signature. */
export interface WeaponSignatureHitResult {
  applyBleedOnCrit: boolean;
  applyBleedOnHit: boolean;
  bonusBarrierAmount: number;
  bonusCritChance: number;
  bonusStunSeconds: number;
  damageMultiplier: number;
  signatureTag: string | null;
}

/**
 * Evaluates a melee weapon's innate tactical signature against one struck
 * enemy (Tip Sweet-Spot, Tip Snap, Backstab, Slam Stagger, Shield Bash,
 * Bleed Claws, Low-HP Harvest, Crit-Bleed Cut, and Multi-Foe Cleave).
 * @param input - Hit geometry and target state snapshot
 * @returns Signature multipliers and status/barrier triggers
 */
export function evaluateWeaponSignatureHit(
  input: WeaponSignatureHitInput,
): WeaponSignatureHitResult {
  const weapon = MELEE_WEAPON_CATALOG[input.weaponKind];
  const dx = input.targetPos.x - input.attackerPos.x;
  const dy = input.targetPos.y - input.attackerPos.y;
  const dist = Math.hypot(dx, dy);
  const reachRatio = input.reach > 0.01 ? dist / input.reach : 0;
  const hpRatio =
    input.targetMaxHealth > 0 ? input.targetHealth / input.targetMaxHealth : 1;

  const base: WeaponSignatureHitResult = {
    applyBleedOnCrit: false,
    applyBleedOnHit: false,
    bonusBarrierAmount: 0,
    bonusCritChance: 0,
    bonusStunSeconds: 0,
    damageMultiplier: 1,
    signatureTag: null,
  };

  switch (weapon.signatureTrait) {
    case "tip-sweet-spot": {
      const minRatio =
        input.weaponKind === "polearm"
          ? 0.55
          : input.weaponKind === "anchor"
            ? 0.6
            : 0.65;
      if (reachRatio >= minRatio) {
        return {
          ...base,
          bonusCritChance: input.weaponKind === "polearm" ? 0.15 : 0.25,
          damageMultiplier:
            input.weaponKind === "anchor"
              ? 1.35
              : input.weaponKind === "polearm"
                ? 1.22
                : 1.3,
          signatureTag: "weapon:sweet-spot",
        };
      }
      return base;
    }
    case "tip-crack": {
      if (reachRatio >= 0.68) {
        return {
          ...base,
          bonusCritChance: 0.3,
          damageMultiplier: 1.35,
          signatureTag: "weapon:tip-crack",
        };
      }
      return base;
    }
    case "backstab-blades": {
      // Enemy facing +1 looks +X (back is -X); facing -1 looks -X (back is +X).
      const attackerRelativeX = input.attackerPos.x - input.targetPos.x;
      const isBehind = attackerRelativeX * input.targetFacing < -0.05;
      if (isBehind) {
        return {
          ...base,
          bonusCritChance: 0.25,
          damageMultiplier: 1.45,
          signatureTag: "weapon:backstab",
        };
      }
      return base;
    }
    case "rending-claws": {
      return {
        ...base,
        applyBleedOnHit: true,
        damageMultiplier: input.targetHasBleed ? 1.25 : 1,
        signatureTag: input.targetHasBleed ? "weapon:maim-rend" : "weapon:rend",
      };
    }
    case "iaido-dash": {
      return {
        ...base,
        applyBleedOnCrit: true,
        signatureTag: "weapon:iaido-cut",
      };
    }
    case "crater-stagger": {
      return {
        ...base,
        bonusStunSeconds: 0.38,
        signatureTag: "weapon:crater-slam",
      };
    }
    case "shield-bash": {
      return {
        ...base,
        bonusBarrierAmount: 8,
        bonusStunSeconds: 0.45,
        signatureTag: "weapon:shield-bash",
      };
    }
    case "reaper-pull": {
      if (hpRatio <= 0.4) {
        return {
          ...base,
          damageMultiplier: 1.25,
          signatureTag: "weapon:reaper-harvest",
        };
      }
      return {
        ...base,
        signatureTag: "weapon:soul-hook",
      };
    }
    case "cleave-heft": {
      if (input.hitTargetCount >= 2) {
        return {
          ...base,
          damageMultiplier: 1.2,
          signatureTag: "weapon:cleave-heft",
        };
      }
      return base;
    }
    default:
      return base;
  }
}

/**
 * Clamps inward pull distance so pulled enemies stop cleanly at `minGap` in
 * front of the attacker instead of overshooting behind the player.
 * @param attackerPos - Attacker world coordinates
 * @param targetPos - Target world coordinates
 * @param signedKnockbackDist - Positive for pushback, negative for pull-in
 * @param minGap - Closest distance from attacker allowed after a pull
 * @returns Safe signed displacement distance along the attacker->target vector
 */
export function clampSignedKnockbackDistance(
  attackerPos: GridPoint,
  targetPos: GridPoint,
  signedKnockbackDist: number,
  minGap = 0.78,
): number {
  if (signedKnockbackDist >= 0) return signedKnockbackDist;
  const dist = Math.hypot(
    targetPos.x - attackerPos.x,
    targetPos.y - attackerPos.y,
  );
  const maxPullInward = Math.max(0, dist - minGap);
  return -Math.min(Math.abs(signedKnockbackDist), maxPullInward);
}
