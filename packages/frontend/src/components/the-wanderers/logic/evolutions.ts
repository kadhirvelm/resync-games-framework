import {
  POWER_RECIPE_SCHEMA_VERSION,
  type PowerRecipe,
} from "@resync-game-framework/api";
import type { AffinityPath } from "../data/regionContent";
import type { AbilityEffect, ActiveAbilityDefinition } from "./abilities";
import {
  EXTRA_EVOLUTION_TIER3_FORMS,
  type ExtraEvolutionTier3FormId,
} from "./evolutionTier3Forms";
import {
  EVOLUTION_MILESTONE_LEVELS,
  type EvolutionTier,
} from "./gameplayTypes";
import type { MovementMechanicKind } from "./movementMechanics";

/** Non-zero evolution tier corresponding to Levels 5, 10, and 15. */
export type ActiveEvolutionTier = 1 | 2 | 3;

/** Tier-2 (Lv. 10) branching specialization form IDs (3 per elemental path = 9 total). */
export type EvolutionTier2FormId =
  | "ember-titan"
  | "ember-pyro"
  | "ember-comet"
  | "frost-shade"
  | "frost-bastion"
  | "frost-oracle"
  | "verdant-elder"
  | "verdant-cairn"
  | "verdant-bloom";

/** All 36 branching evolution form IDs (9 Lv. 10 + 27 Lv. 15 — 12 options per branch after Lv. 5). */
export type EvolutionBranchFormId =
  | EvolutionTier2FormId
  | "ember-sovereign"
  | "ember-inferno"
  | "ember-phoenix"
  | "frost-monarch"
  | "frost-wraith"
  | "frost-valkyrie"
  | "verdant-worldtree"
  | "verdant-titan"
  | "verdant-myth"
  | ExtraEvolutionTier3FormId;

/** Perk pill rendered on Evolution Choice cards. */
export interface EvolutionPerkBadge {
  kind: "buff" | "tradeoff";
  label: string;
}

/** Optional class movement ability granted on Space when evolving. */
export interface EvolutionMovementSpec {
  color: string;
  cooldownSeconds: number;
  description: string;
  manaCost: number;
  mechanic: MovementMechanicKind;
  name: string;
  params: Record<string, number | string>;
  range: number;
}

/** Class main ability spec bound to RMB (`slot 1`) that levels up per evolution tier. */
export interface EvolutionClassAbilitySpec {
  color: string;
  cooldownSeconds: number;
  description: string;
  effect: AbilityEffect;
  iconUrl?: string;
  id: string;
  manaCost: number;
  name: string;
  rankLabel: "I" | "II" | "III";
}

/** Stat bonuses, elemental identity, and class abilities for one evolution tier. */
export interface EvolutionTierSpec {
  accentBg: string;
  affinity: AffinityPath;
  baseAttackMult: number;
  burnRatio: number;
  characterScale: number;
  classAbility: EvolutionClassAbilitySpec;
  color: string;
  defenseBonus: number;
  /** Optional branching form ID for Tier-2 (Lv. 10) and Tier-3 (Lv. 15) forms. */
  formId?: EvolutionBranchFormId;
  frostRatio: number;
  leechMin: number;
  leechRatio: number;
  maxHealthBonus: number;
  mechanicalNote: string;
  movementAbility?: EvolutionMovementSpec;
  moveSpeedBonus: number;
  name: string;
  /** Optional short perk badges describing what compounds at this tier. */
  perks?: readonly EvolutionPerkBadge[];
  scaleLabel: string;
  tagline: string;
  tier: ActiveEvolutionTier;
  unlockLevel: 10 | 20 | 30;
}

/** Incremental stat delta added by a Tier-2 or Tier-3 branching form (compounds onto lower tiers). */
export interface EvolutionBranchDelta {
  attackMultBonus: number;
  burnRatioBonus: number;
  defenseBonus: number;
  frostRatioBonus: number;
  leechMinBonus: number;
  leechRatioBonus: number;
  maxHealthBonus: number;
  moveSpeedBonus: number;
}

/** Branching specialization/apex form selectable at Level 10 or Level 15. */
export interface EvolutionBranchFormSpec extends EvolutionTierSpec {
  /** Role badge summarizing the playstyle (e.g. `Juggernaut`, `Mage`, `Striker`). */
  archetypeLabel: string;
  /** Incremental bonuses stacked cleanly on top of the previous tier(s). */
  delta: EvolutionBranchDelta;
  formId: EvolutionBranchFormId;
  /** Parent Lv. 10 form ID for Tier-3 (Lv. 15) dedicated evolutions. */
  parentFormId?: EvolutionTier2FormId;
}

/**
 * Full 3-tier Egg Critter evolution catalog across Ember, Frost, and Earth
 * paths, unlocking at Levels 5, 10, and 15.
 */
export const EVOLUTION_CLASS_CATALOG: Record<
  AffinityPath,
  Record<ActiveEvolutionTier, EvolutionTierSpec>
> = {
  ember: {
    1: {
      accentBg: "#ffedd5",
      affinity: "ember",
      baseAttackMult: 1.22,
      burnRatio: 0.35,
      characterScale: 1.18,
      classAbility: {
        color: "#f97316",
        cooldownSeconds: 4.0,
        description:
          "Erupt in flames around you, knocking foes back and setting them on fire.",
        effect: {
          color: "#f97316",
          damageScale: 1.7,
          kind: "aoe-burst",
          knockbackDist: 1.0,
          radius: 3.2,
          statusEffect: {
            durationSeconds: 3.0,
            kind: "burn",
            magnitude: 6,
          },
        },
        iconUrl: "/the-wanderers/abilities/evo-ember.png",
        id: "evo-class-ember-1",
        manaCost: 18,
        name: "Cinder Eruption I",
        rankLabel: "I",
      },
      color: "#f97316",
      defenseBonus: 2,
      frostRatio: 0,
      leechMin: 0,
      leechRatio: 0,
      maxHealthBonus: 15,
      mechanicalNote:
        "A living hearth of roaring cinders—slow to step, devastating when it lands.",
      movementAbility: {
        color: "#f97316",
        cooldownSeconds: 2.2,
        description:
          "Dash forward leaving a scorching trail of embers that burn foes.",
        manaCost: 10,
        mechanic: "dash-trail",
        name: "Blaze Trail I",
        params: {
          color: "#f97316",
          damagePerTick: 8,
          distance: 3.6,
          durationSeconds: 2.4,
          element: "fire",
          radius: 0.75,
          statusId: "burn",
        },
        range: 3.6,
      },
      moveSpeedBonus: -0.2,
      name: "Ember Giant",
      scaleLabel: "Heavy (118%)",
      tagline: "Towering apex bruiser",
      tier: 1,
      unlockLevel: 10,
    },
    2: {
      accentBg: "#ffedd5",
      affinity: "ember",
      baseAttackMult: 1.36,
      burnRatio: 0.5,
      characterScale: 1.23,
      classAbility: {
        color: "#ea580c",
        cooldownSeconds: 3.5,
        description:
          "Wider molten blast with heavier damage and a longer Burn.",
        effect: {
          color: "#ea580c",
          damageScale: 2.25,
          kind: "aoe-burst",
          knockbackDist: 1.35,
          radius: 3.9,
          statusEffect: {
            durationSeconds: 4.0,
            kind: "burn",
            magnitude: 10,
          },
        },
        id: "evo-class-ember-2",
        manaCost: 18,
        name: "Cinder Eruption II",
        rankLabel: "II",
      },
      color: "#ea580c",
      defenseBonus: 2,
      frostRatio: 0,
      leechMin: 0,
      leechRatio: 0,
      maxHealthBonus: 20,
      mechanicalNote:
        "Forged in molten armor, trading haste for crushing weight and scorching wrath.",
      movementAbility: {
        color: "#ea580c",
        cooldownSeconds: 1.8,
        description:
          "Longer, faster fiery dash leaving a hotter trail of embers.",
        manaCost: 10,
        mechanic: "dash-trail",
        name: "Blaze Trail II",
        params: {
          color: "#ea580c",
          damagePerTick: 12,
          distance: 4.2,
          durationSeconds: 3.0,
          element: "fire",
          radius: 0.9,
          statusId: "burn",
        },
        range: 4.2,
      },
      moveSpeedBonus: -0.1,
      name: "Cinder Titan",
      scaleLabel: "Colossal (123%)",
      tagline: "Molten-plated vanguard",
      tier: 2,
      unlockLevel: 20,
    },
    3: {
      accentBg: "#ffedd5",
      affinity: "ember",
      baseAttackMult: 1.52,
      burnRatio: 0.68,
      characterScale: 1.28,
      classAbility: {
        color: "#dc2626",
        cooldownSeconds: 3.0,
        description:
          "Massive solar blast with heavy knockback and fierce Burn.",
        effect: {
          color: "#dc2626",
          damageScale: 2.9,
          kind: "aoe-burst",
          knockbackDist: 1.7,
          radius: 4.6,
          statusEffect: {
            durationSeconds: 5.0,
            kind: "burn",
            magnitude: 15,
          },
        },
        id: "evo-class-ember-3",
        manaCost: 18,
        name: "Cinder Eruption III",
        rankLabel: "III",
      },
      color: "#dc2626",
      defenseBonus: 5,
      frostRatio: 0,
      leechMin: 0,
      leechRatio: 0,
      maxHealthBonus: 45,
      mechanicalNote:
        "A walking sun wearing a crown of white-hot flame, turning every skirmish to ash.",
      movementAbility: {
        color: "#dc2626",
        cooldownSeconds: 1.45,
        description: "Apex solar charge carving a long, roaring flame wake.",
        manaCost: 10,
        mechanic: "dash-trail",
        name: "Blaze Trail III",
        params: {
          color: "#dc2626",
          damagePerTick: 16,
          distance: 4.5,
          durationSeconds: 3.6,
          element: "fire",
          radius: 1.05,
          statusId: "burn",
        },
        range: 4.5,
      },
      moveSpeedBonus: 0,
      name: "Solar Sovereign",
      scaleLabel: "Apex (128%)",
      tagline: "Crowned furnace incarnate",
      tier: 3,
      unlockLevel: 30,
    },
  },
  frost: {
    1: {
      accentBg: "#e0f2fe",
      affinity: "frost",
      baseAttackMult: 1.1,
      burnRatio: 0,
      characterScale: 0.88,
      classAbility: {
        color: "#38bdf8",
        cooldownSeconds: 3.6,
        description:
          "Fire a fan of piercing ice shards that split on hit and slow foes.",
        effect: {
          kind: "ranged-cast",
          modifiers: [
            { kind: "weapon", weaponKind: "arcane-bolt" },
            {
              count: 3,
              kind: "multi-shot",
              pattern: "cone",
              spreadRad: 0.42,
            },
            { bonusTargets: 1, kind: "pierce" },
            {
              damageMultiplier: 0.45,
              kind: "split",
              splitCount: 2,
              splitSpreadRad: 0.9,
            },
            { kind: "speed", multiplier: 1.35 },
            { kind: "range", multiplier: 1.1 },
            {
              effect: {
                durationSeconds: 3.5,
                kind: "chill",
                magnitude: 0.45,
              },
              kind: "status",
            },
          ],
        },
        iconUrl: "/the-wanderers/abilities/evo-frost.png",
        id: "evo-class-frost-1",
        manaCost: 16,
        name: "Glacial Shatter I",
        rankLabel: "I",
      },
      color: "#38bdf8",
      defenseBonus: 1,
      frostRatio: 0.25,
      leechMin: 0,
      leechRatio: 0,
      maxHealthBonus: 10,
      mechanicalNote:
        "Light as drifting snow and sharp as icicles, dancing just beyond every swing.",
      movementAbility: {
        color: "#38bdf8",
        cooldownSeconds: 2.0,
        description: "Instantly blink through space in a burst of frost mist.",
        manaCost: 10,
        mechanic: "blink",
        name: "Crystal Blink I",
        params: { color: "#38bdf8", distance: 3.8 },
        range: 3.8,
      },
      moveSpeedBonus: 0.45,
      name: "Frost Wisp",
      scaleLabel: "Nimble (88%)",
      tagline: "Swift crystal-ringed striker",
      tier: 1,
      unlockLevel: 10,
    },
    2: {
      accentBg: "#e0f2fe",
      affinity: "frost",
      baseAttackMult: 1.12,
      burnRatio: 0,
      characterScale: 0.9,
      classAbility: {
        color: "#0284c7",
        cooldownSeconds: 3.1,
        description:
          "Wider volley of piercing ice shards that shatter for heavier chill.",
        effect: {
          kind: "ranged-cast",
          modifiers: [
            { kind: "weapon", weaponKind: "arcane-bolt" },
            {
              count: 5,
              kind: "multi-shot",
              pattern: "cone",
              spreadRad: 0.56,
            },
            { bonusTargets: 2, kind: "pierce" },
            {
              damageMultiplier: 0.55,
              kind: "split",
              splitCount: 2,
              splitSpreadRad: 1.0,
            },
            { kind: "speed", multiplier: 1.45 },
            { kind: "range", multiplier: 1.2 },
            {
              effect: {
                durationSeconds: 4.5,
                kind: "chill",
                magnitude: 0.5,
              },
              kind: "status",
            },
          ],
        },
        id: "evo-class-frost-2",
        manaCost: 16,
        name: "Glacial Shatter II",
        rankLabel: "II",
      },
      color: "#0284c7",
      defenseBonus: 2,
      frostRatio: 0.4,
      leechMin: 0,
      leechRatio: 0,
      maxHealthBonus: 15,
      mechanicalNote:
        "A phantom swept along the winter gale—blinking in, shattering foes, gone before they turn.",
      movementAbility: {
        color: "#0284c7",
        cooldownSeconds: 1.6,
        description: "Long-range crystalline warp with faster recovery.",
        manaCost: 10,
        mechanic: "blink",
        name: "Crystal Blink II",
        params: { color: "#0284c7", distance: 4.5 },
        range: 4.5,
      },
      moveSpeedBonus: 0.75,
      name: "Glacier Shade",
      scaleLabel: "Agile (90%)",
      tagline: "Phantom of winter wind",
      tier: 2,
      unlockLevel: 20,
    },
    3: {
      accentBg: "#e0f2fe",
      affinity: "frost",
      baseAttackMult: 1.26,
      burnRatio: 0,
      characterScale: 0.92,
      classAbility: {
        color: "#0369a1",
        cooldownSeconds: 2.6,
        description:
          "Sweeping barrage of frost lances that shatter into crystalline splinters.",
        effect: {
          kind: "ranged-cast",
          modifiers: [
            { kind: "weapon", weaponKind: "arcane-bolt" },
            {
              count: 7,
              kind: "multi-shot",
              pattern: "cone",
              spreadRad: 0.72,
            },
            { bonusTargets: 3, kind: "pierce" },
            {
              damageMultiplier: 0.65,
              kind: "split",
              splitCount: 3,
              splitSpreadRad: 1.1,
            },
            { kind: "speed", multiplier: 1.55 },
            { kind: "range", multiplier: 1.3 },
            {
              effect: {
                durationSeconds: 5.5,
                kind: "chill",
                magnitude: 0.55,
              },
              kind: "status",
            },
          ],
        },
        id: "evo-class-frost-3",
        manaCost: 16,
        name: "Glacial Shatter III",
        rankLabel: "III",
      },
      color: "#0369a1",
      defenseBonus: 4,
      frostRatio: 0.58,
      leechMin: 0,
      leechRatio: 0,
      maxHealthBonus: 35,
      mechanicalNote:
        "Ruler of the silent tundra, commanding storms that turn the battlefield to glass.",
      movementAbility: {
        color: "#0369a1",
        cooldownSeconds: 1.45,
        description: "Glacial phase-warp across the arena.",
        manaCost: 11,
        mechanic: "blink",
        name: "Crystal Blink III",
        params: { color: "#0369a1", distance: 4.6 },
        range: 4.6,
      },
      moveSpeedBonus: 1.05,
      name: "Rime Monarch",
      scaleLabel: "Sleek (92%)",
      tagline: "Sovereign of the stillness",
      tier: 3,
      unlockLevel: 30,
    },
  },
  verdant: {
    1: {
      accentBg: "#dcfce7",
      affinity: "verdant",
      baseAttackMult: 1.08,
      burnRatio: 0,
      characterScale: 1.06,
      classAbility: {
        color: "#22c55e",
        cooldownSeconds: 4.0,
        description:
          "Sprout a lasting patch of thorny brambles that damages and poisons foes inside.",
        effect: {
          color: "#22c55e",
          damagePerTick: 8,
          durationSeconds: 4.0,
          kind: "ground-zone",
          radius: 3.2,
          statusEffect: {
            durationSeconds: 3.5,
            kind: "poison",
            magnitude: 5,
          },
          tickIntervalSeconds: 0.5,
          zoneKind: "poison",
        },
        iconUrl: "/the-wanderers/abilities/evo-verdant.png",
        id: "evo-class-verdant-1",
        manaCost: 16,
        name: "Bramble Surge I",
        rankLabel: "I",
      },
      color: "#22c55e",
      defenseBonus: 3,
      frostRatio: 0,
      leechMin: 3,
      leechRatio: 0.25,
      maxHealthBonus: 25,
      mechanicalNote:
        "Antlered spirit of the deep meadow whose roots drink life straight from every foe.",
      movementAbility: {
        color: "#22c55e",
        cooldownSeconds: 2.4,
        description:
          "Tunnel beneath the meadow and erupt at your target with knockback.",
        manaCost: 10,
        mechanic: "burrow",
        name: "Root Burrow I",
        params: {
          color: "#22c55e",
          distance: 3.6,
          durationSeconds: 0.5,
          eruptDamageRatio: 1.0,
          eruptKnockbackDist: 2.0,
          eruptRadius: 2.4,
          passDamageRatio: 0.5,
          passRadius: 1.05,
        },
        range: 3.6,
      },
      moveSpeedBonus: 0,
      name: "Earth Warden",
      scaleLabel: "Sturdy (106%)",
      tagline: "Antlered meadow guardian",
      tier: 1,
      unlockLevel: 10,
    },
    2: {
      accentBg: "#dcfce7",
      affinity: "verdant",
      baseAttackMult: 1.1,
      burnRatio: 0,
      characterScale: 1.1,
      classAbility: {
        color: "#16a34a",
        cooldownSeconds: 3.5,
        description:
          "Wider, longer-lasting thorny sanctuary with stronger venom.",
        effect: {
          color: "#16a34a",
          damagePerTick: 13,
          durationSeconds: 5.0,
          kind: "ground-zone",
          radius: 3.9,
          statusEffect: {
            durationSeconds: 4.5,
            kind: "poison",
            magnitude: 8,
          },
          tickIntervalSeconds: 0.45,
          zoneKind: "poison",
        },
        id: "evo-class-verdant-2",
        manaCost: 16,
        name: "Bramble Surge II",
        rankLabel: "II",
      },
      color: "#16a34a",
      defenseBonus: 3,
      frostRatio: 0,
      leechMin: 5,
      leechRatio: 0.35,
      maxHealthBonus: 55,
      mechanicalNote:
        "Wreathed in stubborn thorns and living bark, refusing to fall as the grove fights beside it.",
      movementAbility: {
        color: "#16a34a",
        cooldownSeconds: 2.0,
        description: "Deeper root tunnel with longer travel and faster emerge.",
        manaCost: 10,
        mechanic: "burrow",
        name: "Root Burrow II",
        params: {
          color: "#16a34a",
          distance: 4.3,
          durationSeconds: 0.44,
          eruptDamageRatio: 1.3,
          eruptKnockbackDist: 2.35,
          eruptRadius: 2.8,
          passDamageRatio: 0.65,
          passRadius: 1.2,
        },
        range: 4.3,
      },
      moveSpeedBonus: 0.1,
      name: "Bramble Elder",
      scaleLabel: "Bulwark (110%)",
      tagline: "Thorn-crowned protector",
      tier: 2,
      unlockLevel: 20,
    },
    3: {
      accentBg: "#dcfce7",
      affinity: "verdant",
      baseAttackMult: 1.22,
      burnRatio: 0,
      characterScale: 1.15,
      classAbility: {
        color: "#15803d",
        cooldownSeconds: 3.0,
        description:
          "Massive canopy of stinging brambles that poisons and melts nearby foes.",
        effect: {
          color: "#15803d",
          damagePerTick: 19,
          durationSeconds: 6.0,
          kind: "ground-zone",
          radius: 4.6,
          statusEffect: {
            durationSeconds: 5.5,
            kind: "poison",
            magnitude: 12,
          },
          tickIntervalSeconds: 0.4,
          zoneKind: "poison",
        },
        id: "evo-class-verdant-3",
        manaCost: 16,
        name: "Bramble Surge III",
        rankLabel: "III",
      },
      color: "#15803d",
      defenseBonus: 7,
      frostRatio: 0,
      leechMin: 8,
      leechRatio: 0.48,
      maxHealthBonus: 95,
      mechanicalNote:
        "The ancient pulse of the wilds awakened—towering, relentless, and endlessly renewing.",
      movementAbility: {
        color: "#15803d",
        cooldownSeconds: 1.6,
        description: "Swift subterranean root surge erupting in a wide tremor.",
        manaCost: 10,
        mechanic: "burrow",
        name: "Root Burrow III",
        params: {
          color: "#15803d",
          distance: 5.0,
          durationSeconds: 0.38,
          eruptDamageRatio: 1.65,
          eruptKnockbackDist: 2.75,
          eruptRadius: 3.2,
          passDamageRatio: 0.85,
          passRadius: 1.35,
        },
        range: 5.0,
      },
      moveSpeedBonus: 0.25,
      name: "Worldtree Avatar",
      scaleLabel: "Titanic (115%)",
      tagline: "Living heart of the wilds",
      tier: 3,
      unlockLevel: 30,
    },
  },
};

/**
 * Returns the 3 default branching form IDs for an affinity at Tier 2 or Tier 3.
 */
export const EVOLUTION_BRANCH_ORDER: Record<
  AffinityPath,
  Record<
    2 | 3,
    readonly [
      EvolutionBranchFormId,
      EvolutionBranchFormId,
      EvolutionBranchFormId,
    ]
  >
> = {
  ember: {
    2: ["ember-titan", "ember-pyro", "ember-comet"],
    3: ["ember-sovereign", "ember-inferno", "ember-phoenix"],
  },
  frost: {
    2: ["frost-shade", "frost-bastion", "frost-oracle"],
    3: ["frost-monarch", "frost-wraith", "frost-valkyrie"],
  },
  verdant: {
    2: ["verdant-elder", "verdant-cairn", "verdant-bloom"],
    3: ["verdant-worldtree", "verdant-titan", "verdant-myth"],
  },
};

/**
 * Full 18-form branching evolution catalog (9 Tier-2 Lv. 10 specializations +
 * 9 Tier-3 Lv. 15 Apex Ascensions). Each choice compounds on your base path and
 * previous tier's bonuses like a traditional roguelike RPG.
 */
export const EVOLUTION_BRANCH_FORMS: Record<
  EvolutionBranchFormId,
  EvolutionBranchFormSpec
> = {
  "ember-comet": {
    accentBg: "#fee2e2",
    affinity: "ember",
    archetypeLabel: "Striker",
    baseAttackMult: 1.38,
    burnRatio: 0.45,
    characterScale: 1.12,
    classAbility: {
      color: "#dc2626",
      cooldownSeconds: 2.8,
      description:
        "Fast explosive flare knocking back foes around you with crisp Burn.",
      effect: {
        color: "#dc2626",
        damageScale: 2.05,
        kind: "aoe-burst",
        knockbackDist: 1.15,
        radius: 3.4,
        statusEffect: { durationSeconds: 3.5, kind: "burn", magnitude: 9 },
      },
      id: "evo-class-ember-comet",
      manaCost: 15,
      name: "Comet Flare II",
      rankLabel: "II",
    },
    color: "#dc2626",
    defenseBonus: 1,
    delta: {
      attackMultBonus: 0.16,
      burnRatioBonus: 0.1,
      defenseBonus: 1,
      frostRatioBonus: 0,
      leechMinBonus: 0,
      leechRatioBonus: 0,
      maxHealthBonus: 10,
      moveSpeedBonus: 0.65,
    },
    formId: "ember-comet",
    frostRatio: 0,
    leechMin: 0,
    leechRatio: 0,
    maxHealthBonus: 10,
    mechanicalNote:
      "All of Ember's fury compressed into a shooting star that never stops moving.",
    movementAbility: {
      color: "#dc2626",
      cooldownSeconds: 1.35,
      description: "Blazing high-speed comet sprint leaving a burning trail.",
      manaCost: 8,
      mechanic: "dash-trail",
      name: "Comet Dash II",
      params: {
        color: "#dc2626",
        damagePerTick: 11,
        distance: 4.8,
        durationSeconds: 2.8,
        element: "fire",
        radius: 0.85,
        statusId: "burn",
      },
      range: 4.8,
    },
    moveSpeedBonus: 0.45,
    name: "Ash Runner",
    perks: [
      { kind: "buff", label: "+0.65 SPD" },
      { kind: "buff", label: "Fast Dash" },
      { kind: "buff", label: "+16% ATK" },
    ],
    scaleLabel: "Swift (112%)",
    tagline: "Blazing comet skinner",
    tier: 2,
    unlockLevel: 20,
  },
  "ember-inferno": {
    accentBg: "#fee2e2",
    affinity: "ember",
    archetypeLabel: "Behemoth",
    baseAttackMult: 1.5,
    burnRatio: 0.62,
    characterScale: 1.32,
    classAbility: {
      color: "#dc2626",
      cooldownSeconds: 3.1,
      description:
        "Detonate molten obsidian plates around you for colossal knockback.",
      effect: {
        color: "#dc2626",
        damageScale: 3.1,
        kind: "aoe-burst",
        knockbackDist: 2.1,
        radius: 4.8,
        statusEffect: { durationSeconds: 5.5, kind: "burn", magnitude: 15 },
      },
      id: "evo-class-ember-inferno",
      manaCost: 18,
      name: "Cataclysm Slam III",
      rankLabel: "III",
    },
    color: "#dc2626",
    defenseBonus: 8,
    delta: {
      attackMultBonus: 0.16,
      burnRatioBonus: 0.15,
      defenseBonus: 6,
      frostRatioBonus: 0,
      leechMinBonus: 0,
      leechRatioBonus: 0,
      maxHealthBonus: 70,
      moveSpeedBonus: 0,
    },
    formId: "ember-inferno",
    frostRatio: 0,
    leechMin: 0,
    leechRatio: 0,
    maxHealthBonus: 75,
    mechanicalNote:
      "An unstoppable volcano given legs, shrugging off blows while the earth melts beneath it.",
    movementAbility: {
      color: "#dc2626",
      cooldownSeconds: 1.5,
      description: "Furnace stampede blasting scorching magma waves behind.",
      manaCost: 10,
      mechanic: "dash-trail",
      name: "Inferno Charge III",
      params: {
        color: "#dc2626",
        damagePerTick: 16,
        distance: 4.5,
        durationSeconds: 3.8,
        element: "fire",
        radius: 1.2,
        statusId: "burn",
      },
      range: 4.5,
    },
    moveSpeedBonus: -0.1,
    name: "Inferno Behemoth",
    perks: [
      { kind: "buff", label: "+70 HP" },
      { kind: "buff", label: "+6 DEF" },
      { kind: "buff", label: "Titan Slam" },
    ],
    scaleLabel: "Titanic (132%)",
    tagline: "Furnace-hearted titan",
    tier: 3,
    unlockLevel: 30,
  },
  "ember-phoenix": {
    accentBg: "#ffedd5",
    affinity: "ember",
    archetypeLabel: "Winged Apex",
    baseAttackMult: 1.6,
    burnRatio: 0.72,
    characterScale: 1.24,
    classAbility: {
      color: "#ea580c",
      cooldownSeconds: 2.5,
      description:
        "Unleash a sweeping fan of piercing phoenix flames that split on hit.",
      effect: {
        kind: "ranged-cast",
        modifiers: [
          { kind: "weapon", weaponKind: "arcane-bolt" },
          { count: 5, kind: "multi-shot", pattern: "cone", spreadRad: 0.65 },
          { bonusTargets: 2, kind: "pierce" },
          {
            damageMultiplier: 0.55,
            kind: "split",
            splitCount: 2,
            splitSpreadRad: 0.95,
          },
          { kind: "speed", multiplier: 1.5 },
          {
            effect: { durationSeconds: 5.0, kind: "burn", magnitude: 16 },
            kind: "status",
          },
        ],
      },
      id: "evo-class-ember-phoenix",
      manaCost: 16,
      name: "Phoenix Barrage III",
      rankLabel: "III",
    },
    color: "#ea580c",
    defenseBonus: 3,
    delta: {
      attackMultBonus: 0.26,
      burnRatioBonus: 0.24,
      defenseBonus: 1,
      frostRatioBonus: 0,
      leechMinBonus: 0,
      leechRatioBonus: 0,
      maxHealthBonus: 25,
      moveSpeedBonus: 0.5,
    },
    formId: "ember-phoenix",
    frostRatio: 0,
    leechMin: 0,
    leechRatio: 0,
    maxHealthBonus: 30,
    mechanicalNote:
      "Reborn on burning wings, tearing across the sky in a dazzling torrent of sparks.",
    movementAbility: {
      color: "#ea580c",
      cooldownSeconds: 1.2,
      description: "Blazing phoenix dive painting the ground in golden fire.",
      manaCost: 9,
      mechanic: "dash-trail",
      name: "Phoenix Dive III",
      params: {
        color: "#ea580c",
        damagePerTick: 18,
        distance: 5.2,
        durationSeconds: 3.4,
        element: "fire",
        radius: 1.0,
        statusId: "burn",
      },
      range: 5.2,
    },
    moveSpeedBonus: 0.4,
    name: "Phoenix Ascendant",
    perks: [
      { kind: "buff", label: "+26% ATK" },
      { kind: "buff", label: "+0.5 SPD" },
      { kind: "buff", label: "Flame Wings" },
    ],
    scaleLabel: "Majestic (124%)",
    tagline: "Reborn wing of flame",
    tier: 3,
    unlockLevel: 30,
  },
  "ember-pyro": {
    accentBg: "#fef3c7",
    affinity: "ember",
    archetypeLabel: "Pyromancer",
    baseAttackMult: 1.44,
    burnRatio: 0.58,
    characterScale: 1.18,
    classAbility: {
      color: "#f97316",
      cooldownSeconds: 3.1,
      description:
        "Launch a fanning volley of fierce ember orbs that ignite targets.",
      effect: {
        kind: "ranged-cast",
        modifiers: [
          { kind: "weapon", weaponKind: "arcane-bolt" },
          { count: 3, kind: "multi-shot", pattern: "cone", spreadRad: 0.45 },
          { bonusTargets: 1, kind: "pierce" },
          { kind: "speed", multiplier: 1.3 },
          {
            effect: { durationSeconds: 4.2, kind: "burn", magnitude: 11 },
            kind: "status",
          },
        ],
      },
      id: "evo-class-ember-pyro",
      manaCost: 16,
      name: "Pyre Volley II",
      rankLabel: "II",
    },
    color: "#f59e0b",
    defenseBonus: 1,
    delta: {
      attackMultBonus: 0.22,
      burnRatioBonus: 0.23,
      defenseBonus: 1,
      frostRatioBonus: 0,
      leechMinBonus: 0,
      leechRatioBonus: 0,
      maxHealthBonus: 15,
      moveSpeedBonus: 0.15,
    },
    formId: "ember-pyro",
    frostRatio: 0,
    leechMin: 0,
    leechRatio: 0,
    maxHealthBonus: 15,
    mechanicalNote:
      "A fire-tongued mystic who turns open ground into a roaring sea of embers.",
    movementAbility: {
      color: "#f59e0b",
      cooldownSeconds: 1.75,
      description: "Scorching blink-dash scattering blazing ember trails.",
      manaCost: 10,
      mechanic: "dash-trail",
      name: "Flame Drift II",
      params: {
        color: "#f59e0b",
        damagePerTick: 14,
        distance: 4.3,
        durationSeconds: 3.2,
        element: "fire",
        radius: 0.85,
        statusId: "burn",
      },
      range: 4.3,
    },
    moveSpeedBonus: -0.05,
    name: "Pyre Caller",
    perks: [
      { kind: "buff", label: "+22% ATK" },
      { kind: "buff", label: "Fire Volley" },
      { kind: "buff", label: "Fierce Burn" },
    ],
    scaleLabel: "Towering (118%)",
    tagline: "Horned flame conjurer",
    tier: 2,
    unlockLevel: 20,
  },

  // ── FIRE · Lv. 15 (Tier 3 Apex) ────────────────────────────────────────────
  "ember-sovereign": {
    accentBg: "#fef3c7",
    affinity: "ember",
    archetypeLabel: "Solar Apex",
    baseAttackMult: 1.54,
    burnRatio: 0.7,
    characterScale: 1.28,
    classAbility: {
      color: "#f59e0b",
      cooldownSeconds: 2.9,
      description:
        "Unleash a blinding solar nova that knocks back and scorches the arena.",
      effect: {
        color: "#f59e0b",
        damageScale: 2.95,
        kind: "aoe-burst",
        knockbackDist: 1.75,
        radius: 4.7,
        statusEffect: { durationSeconds: 5.0, kind: "burn", magnitude: 16 },
      },
      id: "evo-class-ember-sovereign",
      manaCost: 18,
      name: "Solar Nova III",
      rankLabel: "III",
    },
    color: "#f59e0b",
    defenseBonus: 5,
    delta: {
      attackMultBonus: 0.2,
      burnRatioBonus: 0.22,
      defenseBonus: 3,
      frostRatioBonus: 0,
      leechMinBonus: 0,
      leechRatioBonus: 0,
      maxHealthBonus: 35,
      moveSpeedBonus: 0.2,
    },
    formId: "ember-sovereign",
    frostRatio: 0,
    leechMin: 0,
    leechRatio: 0,
    maxHealthBonus: 45,
    mechanicalNote:
      "The pinnacle of flame—crowned in solar fire where every strike echoes like a sunrise.",
    movementAbility: {
      color: "#f59e0b",
      cooldownSeconds: 1.4,
      description: "Radiant solar dash carving a massive golden flame wake.",
      manaCost: 10,
      mechanic: "dash-trail",
      name: "Solar Wake III",
      params: {
        color: "#f59e0b",
        damagePerTick: 17,
        distance: 4.7,
        durationSeconds: 3.6,
        element: "fire",
        radius: 1.1,
        statusId: "burn",
      },
      range: 4.7,
    },
    moveSpeedBonus: 0,
    name: "Solar Sovereign",
    perks: [
      { kind: "buff", label: "Solar Nova" },
      { kind: "buff", label: "+20% ATK" },
      { kind: "buff", label: "Apex Burn" },
    ],
    scaleLabel: "Apex (128%)",
    tagline: "Crowned sun monarch",
    tier: 3,
    unlockLevel: 30,
  },
  // ── FIRE · Lv. 10 (Tier 2) ─────────────────────────────────────────────────
  "ember-titan": {
    accentBg: "#ffedd5",
    affinity: "ember",
    archetypeLabel: "Juggernaut",
    baseAttackMult: 1.36,
    burnRatio: 0.5,
    characterScale: 1.24,
    classAbility: {
      color: "#ea580c",
      cooldownSeconds: 3.5,
      description:
        "Wider molten shockwave with crushing knockback and heavy Burn.",
      effect: {
        color: "#ea580c",
        damageScale: 2.25,
        kind: "aoe-burst",
        knockbackDist: 1.45,
        radius: 3.9,
        statusEffect: { durationSeconds: 4.0, kind: "burn", magnitude: 10 },
      },
      id: "evo-class-ember-titan",
      manaCost: 18,
      name: "Molten Slam II",
      rankLabel: "II",
    },
    color: "#ea580c",
    defenseBonus: 4,
    delta: {
      attackMultBonus: 0.14,
      burnRatioBonus: 0.15,
      defenseBonus: 4,
      frostRatioBonus: 0,
      leechMinBonus: 0,
      leechRatioBonus: 0,
      maxHealthBonus: 35,
      moveSpeedBonus: 0,
    },
    formId: "ember-titan",
    frostRatio: 0,
    leechMin: 0,
    leechRatio: 0,
    maxHealthBonus: 35,
    mechanicalNote:
      "Hardened in magma stone, marching through hits that would flatten lesser forms.",
    movementAbility: {
      color: "#ea580c",
      cooldownSeconds: 1.85,
      description: "Volcanic tackle plowing through foes in a wide magma wake.",
      manaCost: 10,
      mechanic: "dash-trail",
      name: "Magma Charge II",
      params: {
        color: "#ea580c",
        damagePerTick: 12,
        distance: 4.1,
        durationSeconds: 3.0,
        element: "fire",
        radius: 0.95,
        statusId: "burn",
      },
      range: 4.1,
    },
    moveSpeedBonus: -0.2,
    name: "Cinder Titan",
    perks: [
      { kind: "buff", label: "+35 HP" },
      { kind: "buff", label: "+4 DEF" },
      { kind: "buff", label: "Heavy Burn" },
    ],
    scaleLabel: "Colossal (124%)",
    tagline: "Molten-plated vanguard",
    tier: 2,
    unlockLevel: 20,
  },
  "frost-bastion": {
    accentBg: "#cffafe",
    affinity: "frost",
    archetypeLabel: "Ice Knight",
    baseAttackMult: 1.12,
    burnRatio: 0,
    characterScale: 1.04,
    classAbility: {
      color: "#0891b2",
      cooldownSeconds: 3.4,
      description:
        "Shatter a ring of frosted crystal armor around you, chilling foes.",
      effect: {
        color: "#0891b2",
        damageScale: 2.0,
        kind: "aoe-burst",
        knockbackDist: 1.35,
        radius: 3.7,
        statusEffect: { durationSeconds: 4.5, kind: "chill", magnitude: 0.55 },
      },
      id: "evo-class-frost-bastion",
      manaCost: 16,
      name: "Glacier Nova II",
      rankLabel: "II",
    },
    color: "#0891b2",
    defenseBonus: 5,
    delta: {
      attackMultBonus: 0.12,
      burnRatioBonus: 0,
      defenseBonus: 5,
      frostRatioBonus: 0.15,
      leechMinBonus: 0,
      leechRatioBonus: 0,
      maxHealthBonus: 40,
      moveSpeedBonus: 0.1,
    },
    formId: "frost-bastion",
    frostRatio: 0.4,
    leechMin: 0,
    leechRatio: 0,
    maxHealthBonus: 40,
    mechanicalNote:
      "Wrapped in glacial plate that turns your swift spirit into an unbreakable crystal wall.",
    movementAbility: {
      color: "#0891b2",
      cooldownSeconds: 1.8,
      description: "Steady crystalline blink leaving a biting frost shock.",
      manaCost: 10,
      mechanic: "blink",
      name: "Bastion Step II",
      params: { color: "#0891b2", distance: 4.2 },
      range: 4.2,
    },
    moveSpeedBonus: 0.55,
    name: "Rime Bastion",
    perks: [
      { kind: "buff", label: "+40 HP" },
      { kind: "buff", label: "+5 DEF" },
      { kind: "buff", label: "Chill Nova" },
    ],
    scaleLabel: "Armored (104%)",
    tagline: "Crystal-plated sentinel",
    tier: 2,
    unlockLevel: 20,
  },

  // ── FROST · Lv. 15 (Tier 3 Apex) ───────────────────────────────────────────
  "frost-monarch": {
    accentBg: "#e0f2fe",
    affinity: "frost",
    archetypeLabel: "Frost Apex",
    baseAttackMult: 1.26,
    burnRatio: 0,
    characterScale: 1.08,
    classAbility: {
      color: "#0369a1",
      cooldownSeconds: 2.6,
      description:
        "Sweeping royal barrage of frost lances that shatter into splinters.",
      effect: {
        kind: "ranged-cast",
        modifiers: [
          { kind: "weapon", weaponKind: "arcane-bolt" },
          { count: 7, kind: "multi-shot", pattern: "cone", spreadRad: 0.72 },
          { bonusTargets: 3, kind: "pierce" },
          {
            damageMultiplier: 0.65,
            kind: "split",
            splitCount: 3,
            splitSpreadRad: 1.1,
          },
          { kind: "speed", multiplier: 1.55 },
          {
            effect: { durationSeconds: 5.5, kind: "chill", magnitude: 0.55 },
            kind: "status",
          },
        ],
      },
      id: "evo-class-frost-monarch",
      manaCost: 16,
      name: "Glacial Decree III",
      rankLabel: "III",
    },
    color: "#0369a1",
    defenseBonus: 4,
    delta: {
      attackMultBonus: 0.16,
      burnRatioBonus: 0,
      defenseBonus: 4,
      frostRatioBonus: 0.22,
      leechMinBonus: 0,
      leechRatioBonus: 0,
      maxHealthBonus: 40,
      moveSpeedBonus: 0.25,
    },
    formId: "frost-monarch",
    frostRatio: 0.58,
    leechMin: 0,
    leechRatio: 0,
    maxHealthBonus: 40,
    mechanicalNote:
      "Crowned in eternal frost, commanding a regal fan of shattering crystal lances.",
    movementAbility: {
      color: "#0369a1",
      cooldownSeconds: 1.45,
      description: "Regal glacier phase-warp.",
      manaCost: 11,
      mechanic: "blink",
      name: "Sovereign Warp III",
      params: { color: "#0369a1", distance: 4.6 },
      range: 4.6,
    },
    moveSpeedBonus: 0.95,
    name: "Rime Monarch",
    perks: [
      { kind: "buff", label: "7-Lance Volley" },
      { kind: "buff", label: "+40 HP" },
      { kind: "buff", label: "+4 DEF" },
    ],
    scaleLabel: "Regal (108%)",
    tagline: "Sovereign of stillness",
    tier: 3,
    unlockLevel: 30,
  },
  "frost-oracle": {
    accentBg: "#e0e7ff",
    affinity: "frost",
    archetypeLabel: "Stormcaller",
    baseAttackMult: 1.18,
    burnRatio: 0,
    characterScale: 0.94,
    classAbility: {
      color: "#4f46e5",
      cooldownSeconds: 3.2,
      description:
        "Conjure a freezing blizzard vortex that chills and shreds foes inside.",
      effect: {
        color: "#38bdf8",
        damagePerTick: 12,
        durationSeconds: 4.2,
        kind: "ground-zone",
        radius: 3.6,
        statusEffect: { durationSeconds: 4.5, kind: "chill", magnitude: 0.55 },
        tickIntervalSeconds: 0.45,
        zoneKind: "web",
      },
      id: "evo-class-frost-oracle",
      manaCost: 17,
      name: "Blizzard Ring II",
      rankLabel: "II",
    },
    color: "#3b82f6",
    defenseBonus: 2,
    delta: {
      attackMultBonus: 0.18,
      burnRatioBonus: 0,
      defenseBonus: 2,
      frostRatioBonus: 0.25,
      leechMinBonus: 0,
      leechRatioBonus: 0,
      maxHealthBonus: 20,
      moveSpeedBonus: 0.25,
    },
    formId: "frost-oracle",
    frostRatio: 0.5,
    leechMin: 0,
    leechRatio: 0,
    maxHealthBonus: 20,
    mechanicalNote:
      "Hears the song of coming blizzards and calls down biting snowstorms across the arena.",
    movementAbility: {
      color: "#3b82f6",
      cooldownSeconds: 1.65,
      description: "Slip through drifting snow shards to reposition cleanly.",
      manaCost: 10,
      mechanic: "blink",
      name: "Snowdrift Warp II",
      params: { color: "#3b82f6", distance: 4.5 },
      range: 4.5,
    },
    moveSpeedBonus: 0.7,
    name: "Blizzard Caller",
    perks: [
      { kind: "buff", label: "Blizzard Zone" },
      { kind: "buff", label: "+18% ATK" },
      { kind: "buff", label: "Deep Chill" },
    ],
    scaleLabel: "Poised (94%)",
    tagline: "Haloed storm mystic",
    tier: 2,
    unlockLevel: 20,
  },

  // ── FROST · Lv. 10 (Tier 2) ────────────────────────────────────────────────
  "frost-shade": {
    accentBg: "#e0f2fe",
    affinity: "frost",
    archetypeLabel: "Assassin",
    baseAttackMult: 1.16,
    burnRatio: 0,
    characterScale: 0.9,
    classAbility: {
      color: "#0284c7",
      cooldownSeconds: 2.9,
      description:
        "Fast piercing cone of frost daggers that shatter for heavy chill.",
      effect: {
        kind: "ranged-cast",
        modifiers: [
          { kind: "weapon", weaponKind: "arcane-bolt" },
          { count: 5, kind: "multi-shot", pattern: "cone", spreadRad: 0.56 },
          { bonusTargets: 2, kind: "pierce" },
          {
            damageMultiplier: 0.55,
            kind: "split",
            splitCount: 2,
            splitSpreadRad: 1.0,
          },
          { kind: "speed", multiplier: 1.5 },
          {
            effect: { durationSeconds: 4.5, kind: "chill", magnitude: 0.5 },
            kind: "status",
          },
        ],
      },
      id: "evo-class-frost-shade",
      manaCost: 15,
      name: "Shard Flurry II",
      rankLabel: "II",
    },
    color: "#0284c7",
    defenseBonus: 1,
    delta: {
      attackMultBonus: 0.16,
      burnRatioBonus: 0,
      defenseBonus: 1,
      frostRatioBonus: 0.18,
      leechMinBonus: 0,
      leechRatioBonus: 0,
      maxHealthBonus: 10,
      moveSpeedBonus: 0.45,
    },
    formId: "frost-shade",
    frostRatio: 0.43,
    leechMin: 0,
    leechRatio: 0,
    maxHealthBonus: 10,
    mechanicalNote:
      "A razor-keen flicker in the blizzard, striking from blind spots before vanishing in mist.",
    movementAbility: {
      color: "#0284c7",
      cooldownSeconds: 1.4,
      description: "Razor-fast phase blink slicing through winter mist.",
      manaCost: 9,
      mechanic: "blink",
      name: "Shade Blink II",
      params: { color: "#0284c7", distance: 4.8 },
      range: 4.8,
    },
    moveSpeedBonus: 0.9,
    name: "Glacier Shade",
    perks: [
      { kind: "buff", label: "+0.45 SPD" },
      { kind: "buff", label: "Quick Blink" },
      { kind: "buff", label: "+Shatter" },
    ],
    scaleLabel: "Agile (90%)",
    tagline: "Phantom of winter wind",
    tier: 2,
    unlockLevel: 20,
  },
  "frost-valkyrie": {
    accentBg: "#f3e8ff",
    affinity: "frost",
    archetypeLabel: "Winged Apex",
    baseAttackMult: 1.24,
    burnRatio: 0,
    characterScale: 1.14,
    classAbility: {
      color: "#0ea5e9",
      cooldownSeconds: 2.7,
      description:
        "Shatter a radiant aurora blast across the battlefield chilling all foes.",
      effect: {
        color: "#38bdf8",
        damageScale: 2.8,
        kind: "aoe-burst",
        knockbackDist: 1.65,
        radius: 4.5,
        statusEffect: { durationSeconds: 5.5, kind: "chill", magnitude: 0.6 },
      },
      id: "evo-class-frost-valkyrie",
      manaCost: 16,
      name: "Aurora Crash III",
      rankLabel: "III",
    },
    color: "#38bdf8",
    defenseBonus: 5,
    delta: {
      attackMultBonus: 0.14,
      burnRatioBonus: 0,
      defenseBonus: 5,
      frostRatioBonus: 0.18,
      leechMinBonus: 0,
      leechRatioBonus: 0,
      maxHealthBonus: 50,
      moveSpeedBonus: 0.4,
    },
    formId: "frost-valkyrie",
    frostRatio: 0.55,
    leechMin: 0,
    leechRatio: 0,
    maxHealthBonus: 50,
    mechanicalNote:
      "Soaring on shimmering aurora wings, descending with the bright fury of northern light.",
    movementAbility: {
      color: "#38bdf8",
      cooldownSeconds: 1.45,
      description: "Aurora-winged phase leap across the arena.",
      manaCost: 11,
      mechanic: "blink",
      name: "Aurora Glide III",
      params: { color: "#38bdf8", distance: 4.7 },
      range: 4.7,
    },
    moveSpeedBonus: 1.1,
    name: "Aurora Valkyrie",
    perks: [
      { kind: "buff", label: "Crystal Wings" },
      { kind: "buff", label: "+50 HP" },
      { kind: "buff", label: "+5 DEF" },
    ],
    scaleLabel: "Radiant (114%)",
    tagline: "Sky-borne frost champion",
    tier: 3,
    unlockLevel: 30,
  },
  "frost-wraith": {
    accentBg: "#dbeafe",
    affinity: "frost",
    archetypeLabel: "Zero Apex",
    baseAttackMult: 1.32,
    burnRatio: 0,
    characterScale: 1.0,
    classAbility: {
      color: "#1d4ed8",
      cooldownSeconds: 2.8,
      description:
        "Conjure an absolute-zero storm freezing and shredding every foe inside.",
      effect: {
        color: "#0ea5e9",
        damagePerTick: 19,
        durationSeconds: 5.2,
        kind: "ground-zone",
        radius: 4.5,
        statusEffect: { durationSeconds: 6.0, kind: "chill", magnitude: 0.65 },
        tickIntervalSeconds: 0.4,
        zoneKind: "web",
      },
      id: "evo-class-frost-wraith",
      manaCost: 17,
      name: "Absolute Zero III",
      rankLabel: "III",
    },
    color: "#1d4ed8",
    defenseBonus: 2,
    delta: {
      attackMultBonus: 0.24,
      burnRatioBonus: 0,
      defenseBonus: 2,
      frostRatioBonus: 0.3,
      leechMinBonus: 0,
      leechRatioBonus: 0,
      maxHealthBonus: 20,
      moveSpeedBonus: 0.45,
    },
    formId: "frost-wraith",
    frostRatio: 0.65,
    leechMin: 0,
    leechRatio: 0,
    maxHealthBonus: 20,
    mechanicalNote:
      "The stillness at the end of winter—freezing breath, air, and motion into silence.",
    movementAbility: {
      color: "#1d4ed8",
      cooldownSeconds: 1.38,
      description: "Blink cleanly through biting sub-zero vapor.",
      manaCost: 11,
      mechanic: "blink",
      name: "Zero Flash III",
      params: { color: "#1d4ed8", distance: 4.7 },
      range: 4.7,
    },
    moveSpeedBonus: 1.15,
    name: "Absolute Zero",
    perks: [
      { kind: "buff", label: "Zero Vortex" },
      { kind: "buff", label: "+24% ATK" },
      { kind: "buff", label: "+0.45 SPD" },
    ],
    scaleLabel: "Spectral (100%)",
    tagline: "Avatar of endless winter",
    tier: 3,
    unlockLevel: 30,
  },
  "verdant-bloom": {
    accentBg: "#ecfccb",
    affinity: "verdant",
    archetypeLabel: "Spore Mystic",
    baseAttackMult: 1.18,
    burnRatio: 0,
    characterScale: 1.06,
    classAbility: {
      color: "#65a30d",
      cooldownSeconds: 3.0,
      description:
        "Hurl a bursting fan of venom spores that pierce and coat foes.",
      effect: {
        kind: "ranged-cast",
        modifiers: [
          { kind: "weapon", weaponKind: "arcane-bolt" },
          { count: 3, kind: "multi-shot", pattern: "cone", spreadRad: 0.46 },
          { bonusTargets: 1, kind: "pierce" },
          { kind: "speed", multiplier: 1.25 },
          {
            effect: { durationSeconds: 5.0, kind: "poison", magnitude: 11 },
            kind: "status",
          },
        ],
      },
      id: "evo-class-verdant-bloom",
      manaCost: 15,
      name: "Spore Volley II",
      rankLabel: "II",
    },
    color: "#65a30d",
    defenseBonus: 2,
    delta: {
      attackMultBonus: 0.18,
      burnRatioBonus: 0,
      defenseBonus: 2,
      frostRatioBonus: 0,
      leechMinBonus: 2,
      leechRatioBonus: 0.1,
      maxHealthBonus: 25,
      moveSpeedBonus: 0.3,
    },
    formId: "verdant-bloom",
    frostRatio: 0,
    leechMin: 5,
    leechRatio: 0.35,
    maxHealthBonus: 50,
    mechanicalNote:
      "Playful toadstool mystic drifting through the thicket on clouds of glowing venom spores.",
    movementAbility: {
      color: "#65a30d",
      cooldownSeconds: 1.75,
      description:
        "Swiftly tunnel beneath foes leaving blooming poison spores.",
      manaCost: 10,
      mechanic: "burrow",
      name: "Spore Tunnel II",
      params: {
        color: "#65a30d",
        distance: 4.5,
        durationSeconds: 0.4,
        eruptDamageRatio: 1.25,
        eruptKnockbackDist: 2.2,
        eruptRadius: 2.7,
        passDamageRatio: 0.7,
        passRadius: 1.25,
      },
      range: 4.5,
    },
    moveSpeedBonus: 0.3,
    name: "Spore Warden",
    perks: [
      { kind: "buff", label: "Spore Volley" },
      { kind: "buff", label: "+18% ATK" },
      { kind: "buff", label: "+0.3 SPD" },
    ],
    scaleLabel: "Wild (106%)",
    tagline: "Toadstool-crowned druid",
    tier: 2,
    unlockLevel: 20,
  },
  "verdant-cairn": {
    accentBg: "#fef3c7",
    affinity: "verdant",
    archetypeLabel: "Juggernaut",
    baseAttackMult: 1.1,
    burnRatio: 0,
    characterScale: 1.2,
    classAbility: {
      color: "#a16207",
      cooldownSeconds: 3.6,
      description:
        "Shatter mossy bedrock around you, launching enemies backward.",
      effect: {
        color: "#ca8a04",
        damageScale: 2.15,
        kind: "aoe-burst",
        knockbackDist: 1.8,
        radius: 3.8,
        statusEffect: { durationSeconds: 3.5, kind: "poison", magnitude: 7 },
      },
      id: "evo-class-verdant-cairn",
      manaCost: 16,
      name: "Bedrock Quake II",
      rankLabel: "II",
    },
    color: "#a16207",
    defenseBonus: 6,
    delta: {
      attackMultBonus: 0.1,
      burnRatioBonus: 0,
      defenseBonus: 6,
      frostRatioBonus: 0,
      leechMinBonus: 2,
      leechRatioBonus: 0.06,
      maxHealthBonus: 55,
      moveSpeedBonus: -0.05,
    },
    formId: "verdant-cairn",
    frostRatio: 0,
    leechMin: 5,
    leechRatio: 0.31,
    maxHealthBonus: 80,
    mechanicalNote:
      "A walking monument of moss and carved stone whose footsteps tremble like bedrock.",
    movementAbility: {
      color: "#a16207",
      cooldownSeconds: 2.1,
      description: "Crash underground and burst up as a slab of stone.",
      manaCost: 10,
      mechanic: "burrow",
      name: "Quake Burrow II",
      params: {
        color: "#a16207",
        distance: 4.1,
        durationSeconds: 0.45,
        eruptDamageRatio: 1.45,
        eruptKnockbackDist: 2.6,
        eruptRadius: 3.0,
        passDamageRatio: 0.7,
        passRadius: 1.3,
      },
      range: 4.1,
    },
    moveSpeedBonus: -0.05,
    name: "Stone Colossus",
    perks: [
      { kind: "buff", label: "+55 HP" },
      { kind: "buff", label: "+6 DEF" },
      { kind: "buff", label: "Quake Slam" },
    ],
    scaleLabel: "Massive (120%)",
    tagline: "Rune-carved living cairn",
    tier: 2,
    unlockLevel: 20,
  },

  // ── EARTH · Lv. 10 (Tier 2) ────────────────────────────────────────────────
  "verdant-elder": {
    accentBg: "#dcfce7",
    affinity: "verdant",
    archetypeLabel: "Guardian",
    baseAttackMult: 1.12,
    burnRatio: 0,
    characterScale: 1.12,
    classAbility: {
      color: "#16a34a",
      cooldownSeconds: 3.5,
      description: "Wider thorny sanctuary with stronger poison and sustain.",
      effect: {
        color: "#16a34a",
        damagePerTick: 13,
        durationSeconds: 5.0,
        kind: "ground-zone",
        radius: 3.9,
        statusEffect: { durationSeconds: 4.5, kind: "poison", magnitude: 8 },
        tickIntervalSeconds: 0.45,
        zoneKind: "poison",
      },
      id: "evo-class-verdant-elder",
      manaCost: 16,
      name: "Bramble Surge II",
      rankLabel: "II",
    },
    color: "#16a34a",
    defenseBonus: 3,
    delta: {
      attackMultBonus: 0.12,
      burnRatioBonus: 0,
      defenseBonus: 3,
      frostRatioBonus: 0,
      leechMinBonus: 3,
      leechRatioBonus: 0.12,
      maxHealthBonus: 35,
      moveSpeedBonus: 0.1,
    },
    formId: "verdant-elder",
    frostRatio: 0,
    leechMin: 6,
    leechRatio: 0.37,
    maxHealthBonus: 60,
    mechanicalNote:
      "Sworn protector of the wildwood, turning every wound into fresh roots and vigor.",
    movementAbility: {
      color: "#16a34a",
      cooldownSeconds: 2.0,
      description: "Deeper root tunnel erupting with thorny knockback.",
      manaCost: 10,
      mechanic: "burrow",
      name: "Root Burrow II",
      params: {
        color: "#16a34a",
        distance: 4.3,
        durationSeconds: 0.44,
        eruptDamageRatio: 1.3,
        eruptKnockbackDist: 2.35,
        eruptRadius: 2.8,
        passDamageRatio: 0.65,
        passRadius: 1.2,
      },
      range: 4.3,
    },
    moveSpeedBonus: 0.1,
    name: "Bramble Elder",
    perks: [
      { kind: "buff", label: "+Heal on Hit" },
      { kind: "buff", label: "+35 HP" },
      { kind: "buff", label: "Wide Thorns" },
    ],
    scaleLabel: "Bulwark (112%)",
    tagline: "Antlered grove protector",
    tier: 2,
    unlockLevel: 20,
  },
  "verdant-myth": {
    accentBg: "#ecfccb",
    affinity: "verdant",
    archetypeLabel: "Archdruid Apex",
    baseAttackMult: 1.32,
    burnRatio: 0,
    characterScale: 1.16,
    classAbility: {
      color: "#4d7c0f",
      cooldownSeconds: 2.5,
      description:
        "Unleash a wide fan of splitting toxic spore orbs that melt packs.",
      effect: {
        kind: "ranged-cast",
        modifiers: [
          { kind: "weapon", weaponKind: "arcane-bolt" },
          { count: 5, kind: "multi-shot", pattern: "cone", spreadRad: 0.65 },
          { bonusTargets: 2, kind: "pierce" },
          {
            damageMultiplier: 0.55,
            kind: "split",
            splitCount: 2,
            splitSpreadRad: 0.95,
          },
          { kind: "speed", multiplier: 1.4 },
          {
            effect: { durationSeconds: 6.0, kind: "poison", magnitude: 15 },
            kind: "status",
          },
        ],
      },
      id: "evo-class-verdant-myth",
      manaCost: 15,
      name: "Mycelium Storm III",
      rankLabel: "III",
    },
    color: "#4d7c0f",
    defenseBonus: 4,
    delta: {
      attackMultBonus: 0.22,
      burnRatioBonus: 0,
      defenseBonus: 2,
      frostRatioBonus: 0,
      leechMinBonus: 4,
      leechRatioBonus: 0.14,
      maxHealthBonus: 40,
      moveSpeedBonus: 0.4,
    },
    formId: "verdant-myth",
    frostRatio: 0,
    leechMin: 7,
    leechRatio: 0.42,
    maxHealthBonus: 70,
    mechanicalNote:
      "Keeper of forbidden woodland blooms, filling the air with swirling emerald spores.",
    movementAbility: {
      color: "#4d7c0f",
      cooldownSeconds: 1.4,
      description: "Swift luminous spore tunnel erupting into poison blossoms.",
      manaCost: 9,
      mechanic: "burrow",
      name: "Grove Shift III",
      params: {
        color: "#4d7c0f",
        distance: 5.3,
        durationSeconds: 0.34,
        eruptDamageRatio: 1.5,
        eruptKnockbackDist: 2.5,
        eruptRadius: 3.0,
        passDamageRatio: 0.8,
        passRadius: 1.3,
      },
      range: 5.3,
    },
    moveSpeedBonus: 0.4,
    name: "Grove Archdruid",
    perks: [
      { kind: "buff", label: "Spore Storm" },
      { kind: "buff", label: "+22% ATK" },
      { kind: "buff", label: "+0.4 SPD" },
    ],
    scaleLabel: "Mythic (116%)",
    tagline: "Ancient spore sovereign",
    tier: 3,
    unlockLevel: 30,
  },
  "verdant-titan": {
    accentBg: "#fef3c7",
    affinity: "verdant",
    archetypeLabel: "Bedrock Apex",
    baseAttackMult: 1.26,
    burnRatio: 0,
    characterScale: 1.28,
    classAbility: {
      color: "#b45309",
      cooldownSeconds: 3.0,
      description:
        "Trigger a tectonic shockwave shattering earth plates across a wide radius.",
      effect: {
        color: "#b45309",
        damageScale: 2.85,
        kind: "aoe-burst",
        knockbackDist: 2.2,
        radius: 4.8,
        statusEffect: { durationSeconds: 5.0, kind: "poison", magnitude: 10 },
      },
      id: "evo-class-verdant-titan",
      manaCost: 16,
      name: "Tectonic Rupture III",
      rankLabel: "III",
    },
    color: "#b45309",
    defenseBonus: 9,
    delta: {
      attackMultBonus: 0.16,
      burnRatioBonus: 0,
      defenseBonus: 7,
      frostRatioBonus: 0,
      leechMinBonus: 2,
      leechRatioBonus: 0.08,
      maxHealthBonus: 85,
      moveSpeedBonus: 0,
    },
    formId: "verdant-titan",
    frostRatio: 0,
    leechMin: 5,
    leechRatio: 0.35,
    maxHealthBonus: 120,
    mechanicalNote:
      "A sovereign shaped from living ridges, answering every challenge with shaking earth.",
    movementAbility: {
      color: "#b45309",
      cooldownSeconds: 1.65,
      description:
        "Plunge underground and detonate a mountain-cracking tremor.",
      manaCost: 10,
      mechanic: "burrow",
      name: "Monolith Crash III",
      params: {
        color: "#b45309",
        distance: 4.8,
        durationSeconds: 0.4,
        eruptDamageRatio: 1.8,
        eruptKnockbackDist: 3.0,
        eruptRadius: 3.5,
        passDamageRatio: 0.9,
        passRadius: 1.4,
      },
      range: 4.8,
    },
    moveSpeedBonus: 0.05,
    name: "Tectonic Monarch",
    perks: [
      { kind: "buff", label: "+85 HP" },
      { kind: "buff", label: "+7 DEF" },
      { kind: "buff", label: "Titan Quake" },
    ],
    scaleLabel: "Colossal (128%)",
    tagline: "Mountain-crowned king",
    tier: 3,
    unlockLevel: 30,
  },

  // ── EARTH · Lv. 15 (Tier 3 Apex) ───────────────────────────────────────────
  "verdant-worldtree": {
    accentBg: "#dcfce7",
    affinity: "verdant",
    archetypeLabel: "Life Apex",
    baseAttackMult: 1.24,
    burnRatio: 0,
    characterScale: 1.2,
    classAbility: {
      color: "#15803d",
      cooldownSeconds: 2.9,
      description:
        "Bloom an immense canopy of thorns that melts nearby enemies.",
      effect: {
        color: "#15803d",
        damagePerTick: 20,
        durationSeconds: 6.0,
        kind: "ground-zone",
        radius: 4.8,
        statusEffect: { durationSeconds: 5.5, kind: "poison", magnitude: 13 },
        tickIntervalSeconds: 0.4,
        zoneKind: "poison",
      },
      id: "evo-class-verdant-worldtree",
      manaCost: 16,
      name: "Worldtree Bloom III",
      rankLabel: "III",
    },
    color: "#15803d",
    defenseBonus: 6,
    delta: {
      attackMultBonus: 0.14,
      burnRatioBonus: 0,
      defenseBonus: 4,
      frostRatioBonus: 0,
      leechMinBonus: 5,
      leechRatioBonus: 0.18,
      maxHealthBonus: 55,
      moveSpeedBonus: 0.15,
    },
    formId: "verdant-worldtree",
    frostRatio: 0,
    leechMin: 8,
    leechRatio: 0.48,
    maxHealthBonus: 95,
    mechanicalNote:
      "Ancient heart of the forest reborn, anchoring the field with boundless renewal.",
    movementAbility: {
      color: "#15803d",
      cooldownSeconds: 1.55,
      description: "Erupt from titanic ancient roots sending foes flying.",
      manaCost: 10,
      mechanic: "burrow",
      name: "Worldtree Surge III",
      params: {
        color: "#15803d",
        distance: 5.0,
        durationSeconds: 0.38,
        eruptDamageRatio: 1.65,
        eruptKnockbackDist: 2.8,
        eruptRadius: 3.3,
        passDamageRatio: 0.85,
        passRadius: 1.35,
      },
      range: 5.0,
    },
    moveSpeedBonus: 0.25,
    name: "Worldtree Avatar",
    perks: [
      { kind: "buff", label: "Huge Lifesteal" },
      { kind: "buff", label: "+55 HP" },
      { kind: "buff", label: "Grand Canopy" },
    ],
    scaleLabel: "Titanic (120%)",
    tagline: "Living heart of the wilds",
    tier: 3,
    unlockLevel: 30,
  },
  ...EXTRA_EVOLUTION_TIER3_FORMS,
};

/**
 * Exact 3 → 9 → 27 lineage map: every one of the 9 Lv. 10 forms has its OWN
 * 3 dedicated Lv. 15 apex evolutions (12 options per element after Lv. 5).
 */
export const EVOLUTION_TIER3_BY_PARENT: Record<
  EvolutionTier2FormId,
  readonly [EvolutionBranchFormId, EvolutionBranchFormId, EvolutionBranchFormId]
> = {
  "ember-comet": ["ember-phoenix", "ember-meteor", "ember-blitz"],
  "ember-pyro": ["ember-sovereign", "ember-archmage", "ember-hellfire"],
  "ember-titan": ["ember-inferno", "ember-obsidian", "ember-caldera"],
  "frost-bastion": ["frost-monarch", "frost-juggernaut", "frost-paladin"],
  "frost-oracle": ["frost-valkyrie", "frost-tempest", "frost-astral"],
  "frost-shade": ["frost-wraith", "frost-reaper", "frost-mirage"],
  "verdant-bloom": ["verdant-myth", "verdant-mycelium", "verdant-blossom"],
  "verdant-cairn": ["verdant-titan", "verdant-bastion", "verdant-obsidian"],
  "verdant-elder": ["verdant-worldtree", "verdant-stag", "verdant-briar"],
};

/** Returns `true` when `formId` is a valid branching Tier-2/Tier-3 evolution form. */
export function isEvolutionBranchFormId(
  formId: string | null | undefined,
): formId is EvolutionBranchFormId {
  return Boolean(formId && formId in EVOLUTION_BRANCH_FORMS);
}

/**
 * Returns the 3 branching specialization/apex choices for `affinity` at `tier`.
 * At Tier 3 (`Lv. 15`), returns the 3 **dedicated** evolutions descending from
 * `parentTier2FormId` (falling back to the element's flagship 3 if omitted).
 * @param affinity - Locked elemental base path
 * @param tier - Target milestone tier (`2` for Lv. 10, `3` for Lv. 15)
 * @param parentTier2FormId - Optional chosen Lv. 10 specialization form ID
 * @returns Ordered tuple of 3 distinct `EvolutionBranchFormSpec` choices
 */
export function getEvolutionBranchOptions(
  affinity: AffinityPath,
  tier: 2 | 3,
  parentTier2FormId?: string | null,
): readonly EvolutionBranchFormSpec[] {
  if (
    tier === 3 &&
    parentTier2FormId &&
    parentTier2FormId in EVOLUTION_TIER3_BY_PARENT
  ) {
    const t2Key = parentTier2FormId as EvolutionTier2FormId;
    if (EVOLUTION_BRANCH_FORMS[t2Key].affinity === affinity) {
      return EVOLUTION_TIER3_BY_PARENT[t2Key].map(
        (id) => EVOLUTION_BRANCH_FORMS[id],
      );
    }
  }
  return EVOLUTION_BRANCH_ORDER[affinity][tier].map(
    (id) => EVOLUTION_BRANCH_FORMS[id],
  );
}

/**
 * Returns the flagship default branching form ID for `affinity` at `tier`.
 */
export function getDefaultBranchFormId(
  affinity: AffinityPath,
  tier: 2 | 3,
): EvolutionBranchFormId {
  return EVOLUTION_BRANCH_ORDER[affinity][tier][0];
}

/**
 * Returns the highest evolution tier (`0..3`) unlocked for `level` based on the
 * Level 5 / 10 / 15 milestones.
 * @param level - Current character level
 * @returns Unlocked evolution tier (`0` below Lv.5, `1` at Lv.5–9, `2` at Lv.10–14, `3` at Lv.15+)
 */
export function getUnlockedEvolutionTierForLevel(level: number): EvolutionTier {
  if (level >= EVOLUTION_MILESTONE_LEVELS[2]) return 3;
  if (level >= EVOLUTION_MILESTONE_LEVELS[1]) return 2;
  if (level >= EVOLUTION_MILESTONE_LEVELS[0]) return 1;
  return 0;
}

/**
 * Returns the next milestone level (`5`, `10`, or `15`) after `currentTier`,
 * or `null` when already at apex Tier 3.
 * @param currentTier - Player's current evolution tier (`0..3`)
 * @returns Next milestone level or `null`
 */
export function getNextEvolutionMilestoneLevel(
  currentTier: EvolutionTier,
): number | null {
  if (currentTier === 0) return EVOLUTION_MILESTONE_LEVELS[0];
  if (currentTier === 1) return EVOLUTION_MILESTONE_LEVELS[1];
  if (currentTier === 2) return EVOLUTION_MILESTONE_LEVELS[2];
  return null;
}

/**
 * Resolves the evolution tier spec for `affinity` at `tier`, optionally selecting
 * a specific branching form and compounding stats from Tier 1 → Tier 2 → Tier 3.
 * @param affinity - Chosen elemental affinity path
 * @param tier - Active evolution tier (`1`, `2`, or `3`)
 * @param formId - Optional active branching form ID (e.g. `ember-titan`, `frost-monarch`)
 * @param tier2FormId - Optional Tier-2 specialization ID compounded into Tier 3
 * @param tier3FormId - Optional Tier-3 apex ID
 * @returns Effective evolution tier specification
 */
export function getEvolutionTierSpec(
  affinity: AffinityPath,
  tier: ActiveEvolutionTier,
  formId?: string | null,
  tier2FormId?: string | null,
  tier3FormId?: string | null,
): EvolutionTierSpec {
  const baseTier1 = EVOLUTION_CLASS_CATALOG[affinity][1];
  if (tier === 1) {
    return baseTier1;
  }

  const candidateId =
    tier === 3 ? (formId ?? tier3FormId) : (formId ?? tier2FormId);
  const chosenForm =
    isEvolutionBranchFormId(candidateId) &&
    EVOLUTION_BRANCH_FORMS[candidateId].affinity === affinity &&
    EVOLUTION_BRANCH_FORMS[candidateId].tier === tier
      ? EVOLUTION_BRANCH_FORMS[candidateId]
      : undefined;

  if (!chosenForm) {
    return EVOLUTION_CLASS_CATALOG[affinity][tier];
  }

  // Compound Tier 1 + chosen Tier 2 (+ chosen Tier 3) deltas cleanly like a roguelike RPG.
  const t2Id = tier === 2 ? chosenForm.formId : tier2FormId;
  const t2Form =
    isEvolutionBranchFormId(t2Id) &&
    EVOLUTION_BRANCH_FORMS[t2Id].affinity === affinity &&
    EVOLUTION_BRANCH_FORMS[t2Id].tier === 2
      ? EVOLUTION_BRANCH_FORMS[t2Id]
      : undefined;
  const t3Form = tier === 3 ? chosenForm : undefined;

  const baseAttackMult = Number(
    (
      baseTier1.baseAttackMult +
      (t2Form?.delta.attackMultBonus ?? 0) +
      (t3Form?.delta.attackMultBonus ?? 0)
    ).toFixed(3),
  );
  const burnRatio = Number(
    (
      baseTier1.burnRatio +
      (t2Form?.delta.burnRatioBonus ?? 0) +
      (t3Form?.delta.burnRatioBonus ?? 0)
    ).toFixed(3),
  );
  const frostRatio = Number(
    (
      baseTier1.frostRatio +
      (t2Form?.delta.frostRatioBonus ?? 0) +
      (t3Form?.delta.frostRatioBonus ?? 0)
    ).toFixed(3),
  );
  const defenseBonus =
    baseTier1.defenseBonus +
    (t2Form?.delta.defenseBonus ?? 0) +
    (t3Form?.delta.defenseBonus ?? 0);
  const maxHealthBonus =
    baseTier1.maxHealthBonus +
    (t2Form?.delta.maxHealthBonus ?? 0) +
    (t3Form?.delta.maxHealthBonus ?? 0);
  const moveSpeedBonus = Number(
    (
      baseTier1.moveSpeedBonus +
      (t2Form?.delta.moveSpeedBonus ?? 0) +
      (t3Form?.delta.moveSpeedBonus ?? 0)
    ).toFixed(3),
  );
  const leechMin =
    baseTier1.leechMin +
    (t2Form?.delta.leechMinBonus ?? 0) +
    (t3Form?.delta.leechMinBonus ?? 0);
  const leechRatio = Number(
    (
      baseTier1.leechRatio +
      (t2Form?.delta.leechRatioBonus ?? 0) +
      (t3Form?.delta.leechRatioBonus ?? 0)
    ).toFixed(3),
  );

  return {
    ...chosenForm,
    baseAttackMult,
    burnRatio,
    defenseBonus,
    frostRatio,
    leechMin,
    leechRatio,
    maxHealthBonus,
    moveSpeedBonus,
  };
}

/**
 * Builds the playable RMB class main ability for `affinity` at `tier`.
 * @param affinity - Chosen elemental affinity path
 * @param tier - Active evolution tier (`1`, `2`, or `3`)
 * @param formId - Optional branching form ID
 * @returns Playable `ActiveAbilityDefinition` bound to RMB (`slot 1`)
 */
export function buildClassAbilityForEvolution(
  affinity: AffinityPath,
  tier: ActiveEvolutionTier,
  formId?: string | null,
): ActiveAbilityDefinition {
  const spec = getEvolutionTierSpec(affinity, tier, formId).classAbility;
  return {
    color: spec.color,
    cooldownSeconds: spec.cooldownSeconds,
    description: spec.description,
    effect: spec.effect,
    iconUrl: spec.iconUrl,
    id: spec.id,
    manaCost: spec.manaCost,
    name: spec.name,
  };
}

/**
 * Builds the optional Space movement ability for `affinity` at `tier`, or
 * returns `undefined` if that evolution tier has no custom movement override.
 * @param affinity - Chosen elemental affinity path
 * @param tier - Active evolution tier (`1`, `2`, or `3`)
 * @param formId - Optional branching form ID
 * @returns Movement `ActiveAbilityDefinition` with compiled `PowerRecipe`, or `undefined`
 */
export function buildClassMovementAbilityForEvolution(
  affinity: AffinityPath,
  tier: ActiveEvolutionTier,
  formId?: string | null,
): ActiveAbilityDefinition | undefined {
  const spec = getEvolutionTierSpec(affinity, tier, formId);
  const moveSpec = spec.movementAbility;
  if (!moveSpec) return undefined;

  const id = spec.formId
    ? `evo-move-${spec.formId}`
    : `evo-move-${affinity}-${tier}`;
  const recipe: PowerRecipe = {
    activation: { mode: "active-press" },
    costs: {
      cooldownSeconds: moveSpec.cooldownSeconds,
      manaCost: moveSpec.manaCost,
      maxCharges: 1,
    },
    delivery: "movement",
    description: moveSpec.description,
    geometry: {
      count: 1,
      pattern: "point",
      radius: 1,
      range: moveSpec.range,
    },
    id,
    name: moveSpec.name,
    nodes: [
      {
        category: "movement",
        featureId: `movement:${moveSpec.mechanic}`,
        nodeId: `node-movement-0-${moveSpec.mechanic}`,
        originMode: "caster",
        params: { ...moveSpec.params },
        targetMode: "self",
        timing: "on-cast",
      },
    ],
    presentation: {
      accentColor: moveSpec.color,
      stageCues: ["cast", "travel", "hit", "dissipation"],
    },
    schemaVersion: POWER_RECIPE_SCHEMA_VERSION,
    source: "ability",
    tags: ["evolution-class-movement", `evolution-tier:${tier}`, affinity],
    targeting: {
      maxRange: moveSpec.range,
      mode: "aim-direction",
    },
  };

  return {
    color: moveSpec.color,
    cooldownSeconds: moveSpec.cooldownSeconds,
    description: moveSpec.description,
    effect: {
      color: moveSpec.color,
      damageScale: 0,
      kind: "aoe-burst",
      radius: 1,
    },
    id,
    manaCost: moveSpec.manaCost,
    name: moveSpec.name,
    powerRecipe: recipe,
  };
}
