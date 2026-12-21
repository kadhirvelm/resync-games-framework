import { COOLDOWN_LOOP_CATALOG } from "../../cooldownLoops";
import {
  RESOURCE_MECHANIC_CATALOG,
  type ResourceMechanicKind,
} from "../../resourceMechanics";
import type {
  PowerNodeDescriptor,
  PowerParameterSpec,
  PowerRecipe,
} from "../types";
import type { ResourceModifierConfig } from "./types";

function numericParam(
  key: string,
  label: string,
  defaultValue: number,
  min: number,
  max: number,
  step: number,
  explanation: string,
  unit?: string,
): PowerParameterSpec {
  return {
    defaultValue,
    explanation,
    key,
    kind: "number",
    label,
    max,
    min,
    step,
    unit,
  };
}

const RESOURCE_PARAMETERS: Record<
  ResourceMechanicKind,
  readonly PowerParameterSpec[]
> = {
  "alternating-attacks": [
    numericParam(
      "bonusMultiplier",
      "Alternate Bonus",
      1.3,
      1.05,
      3,
      0.05,
      "Damage multiplier when switching between melee and ranged.",
      "x",
    ),
  ],
  "blood-magic": [
    numericParam(
      "hpPerMana",
      "HP per Mana",
      0.6,
      0.1,
      2,
      0.05,
      "Health spent per converted mana point (strictly enforces >= 1 HP).",
      "hp/mp",
    ),
  ],
  "combo-meter": [
    numericParam(
      "perHitBonus",
      "Bonus per Hit",
      0.04,
      0.01,
      0.2,
      0.01,
      "Damage bonus added for each consecutive hit.",
      "x",
    ),
    numericParam(
      "resetWindowSeconds",
      "Reset Window",
      4,
      1,
      12,
      0.5,
      "Seconds without hitting before the combo meter resets.",
      "s",
    ),
  ],
  "glass-cannon": [
    numericParam(
      "hpMultiplier",
      "Max HP Mult",
      0.65,
      0.2,
      0.95,
      0.05,
      "Multiplier applied to maximum health.",
      "x",
    ),
    numericParam(
      "damageMultiplier",
      "Damage Mult",
      1.45,
      1.05,
      3,
      0.05,
      "Multiplier applied to attack damage.",
      "x",
    ),
  ],
  heat: [
    numericParam(
      "heatPerCast",
      "Heat per Cast",
      20,
      1,
      100,
      1,
      "Heat added to the gauge per cast.",
      "heat",
    ),
    numericParam(
      "overheatDurationSeconds",
      "Overheat Lock",
      2,
      0.25,
      8,
      0.25,
      "Seconds casts remain locked after hitting max heat.",
      "s",
    ),
    numericParam(
      "coolRatePerSec",
      "Cool Rate",
      25,
      5,
      100,
      5,
      "Heat removed per second while not overheated.",
      "heat/s",
    ),
  ],
  "kill-stacking": [
    numericParam(
      "durationSeconds",
      "Stack Duration",
      6,
      1,
      20,
      0.5,
      "Seconds before kill stacks expire without a kill.",
      "s",
    ),
    numericParam(
      "speedPerStack",
      "Speed per Stack",
      0.07,
      0.01,
      0.25,
      0.01,
      "Movement/attack speed bonus per stack.",
      "x",
    ),
    numericParam(
      "sizePerStack",
      "Size per Stack",
      0.04,
      0.01,
      0.2,
      0.01,
      "Character/attack size bonus per stack.",
      "x",
    ),
  ],
  "mana-scaling": [
    numericParam(
      "maxBonusRatio",
      "Max Bonus",
      0.55,
      0.1,
      2,
      0.05,
      "Maximum bonus damage ratio at 100% unspent mana.",
      "x",
    ),
  ],
  "missing-hp-scaling": [
    numericParam(
      "maxBonusRatio",
      "Max Bonus",
      0.9,
      0.1,
      3,
      0.05,
      "Maximum bonus damage ratio approaching 0 HP.",
      "x",
    ),
  ],
  overcharge: [
    numericParam(
      "maxOvercharge",
      "Max Overcharge",
      1.5,
      1.1,
      2.5,
      0.05,
      "Maximum normalized charge ratio past 100%.",
      "x",
    ),
    numericParam(
      "selfDmgPerExtra",
      "Self Dmg / Extra",
      12,
      0,
      60,
      1,
      "Health cost per unit of charge above 1.0 (strictly enforces >= 1 HP).",
      "hp",
    ),
  ],
  "overheal-conversion": [
    numericParam(
      "ratio",
      "Overflow Ratio",
      0.75,
      0.1,
      2,
      0.05,
      "Fraction of actual heal overflow converted into barrier shield.",
      "x",
    ),
  ],
  "perfect-rhythm": [
    numericParam(
      "targetIntervalSeconds",
      "Beat Interval",
      0.5,
      0.2,
      3,
      0.05,
      "Target seconds between consecutive casts to hit the beat.",
      "s",
    ),
    numericParam(
      "toleranceSeconds",
      "Beat Tolerance",
      0.1,
      0.02,
      0.4,
      0.01,
      "Allowed timing deviation around the target beat interval.",
      "s",
    ),
    numericParam(
      "bonusMultiplier",
      "On-Beat Bonus",
      1.35,
      1.05,
      3,
      0.05,
      "Damage multiplier granted when casting on beat.",
      "x",
    ),
  ],
  "shield-conversion": [
    numericParam(
      "damagePerShield",
      "Dmg per Shield",
      0.85,
      0.1,
      3,
      0.05,
      "Flat bonus damage gained per point of barrier spent.",
      "dmg/shd",
    ),
    numericParam(
      "maxConsumeRatio",
      "Consume Ratio",
      1,
      0.1,
      1,
      0.05,
      "Fraction of active barrier consumed on burst cast.",
      "x",
    ),
  ],
  "stored-damage": [
    numericParam(
      "ratio",
      "Absorb Ratio",
      0.4,
      0.05,
      1,
      0.05,
      "Fraction of incoming damage stored in the release pool.",
      "x",
    ),
    numericParam(
      "maxStored",
      "Pool Cap",
      150,
      20,
      500,
      10,
      "Maximum damage held in the stored pool.",
      "dmg",
    ),
    numericParam(
      "decayPerSecond",
      "Decay Rate",
      0,
      0,
      50,
      1,
      "Stored damage lost per second when idle (`0` = no decay).",
      "dmg/s",
    ),
    {
      defaultValue: "pre-mitigation",
      explanation: "Whether pre- or post-mitigation damage feeds the pool.",
      key: "damageBasis",
      kind: "enum",
      label: "Damage Basis",
      options: ["pre-mitigation", "post-mitigation"],
    },
  ],
};

const RESOURCE_COMPATIBILITY: Record<
  ResourceMechanicKind,
  PowerNodeDescriptor["compatibility"]
> = {
  "alternating-attacks": {
    situationalNote:
      "Empowers attacks only after switching between melee and ranged.",
  },
  "blood-magic": {
    synergyWith: ["resource:missing-hp-scaling", "resource:mana-scaling"],
  },
  "combo-meter": {
    situationalNote:
      "Resets only on actual post-mitigation damage taken (> 0).",
    synergyWith: ["resource:perfect-rhythm"],
  },
  "glass-cannon": {
    synergyWith: ["resource:missing-hp-scaling", "resource:shield-conversion"],
  },
  heat: {
    situationalNote:
      "Blocks casts during overheat lock until cooling timer expires.",
    synergyWith: ["resource:perfect-rhythm"],
  },
  "kill-stacking": {
    synergyWith: ["resource:combo-meter"],
  },
  "mana-scaling": {
    synergyWith: ["resource:blood-magic"],
  },
  "missing-hp-scaling": {
    synergyWith: ["resource:blood-magic", "resource:overcharge"],
  },
  overcharge: {
    synergyWith: ["resource:missing-hp-scaling"],
  },
  "overheal-conversion": {
    synergyWith: ["resource:shield-conversion"],
  },
  "perfect-rhythm": {
    synergyWith: ["resource:combo-meter", "resource:heat"],
  },
  "shield-conversion": {
    situationalNote:
      "Spends active barrier from abilities, items, allies, or Overheal Shield.",
    synergyWith: ["resource:overheal-conversion"],
  },
  "stored-damage": {
    synergyWith: ["resource:shield-conversion"],
  },
};

function readNumericParam(
  params: Record<string, unknown>,
  key: string,
): number | undefined {
  const val = params[key];
  return typeof val === "number" && Number.isFinite(val) ? val : undefined;
}

/**
 * Builds verified `PowerNodeDescriptor` entries for all 13 `resource:*` mechanics.
 * @returns Array of 13 verified resource descriptors
 */
export function createResourceNodeDescriptors(): PowerNodeDescriptor[] {
  const kinds = Object.keys(
    RESOURCE_MECHANIC_CATALOG,
  ) as ResourceMechanicKind[];

  return kinds.map((kind) => {
    const entry = RESOURCE_MECHANIC_CATALOG[kind];
    return {
      applicableSources: ["ability", "item", "character-passive"],
      category: "resource",
      compatibility: RESOURCE_COMPATIBILITY[kind],
      compileStep: (stats, node) => {
        const nextResourceMechanics = stats.resourceMechanics.includes(kind)
          ? stats.resourceMechanics
          : [...stats.resourceMechanics, kind];
        const nextTags = stats.providesTags.includes(`resource:${kind}`)
          ? stats.providesTags
          : [...stats.providesTags, `resource:${kind}`];
        let nextManaCost = stats.manaCost;
        let nextModifiedDamage = stats.modifiedDamage;

        if (kind === "blood-magic") {
          nextManaCost = 0;
        }
        if (kind === "glass-cannon") {
          const dmgMult =
            readNumericParam(node.params, "damageMultiplier") ?? 1.45;
          nextModifiedDamage = Math.round(stats.modifiedDamage * dmgMult);
        }

        return {
          ...stats,
          manaCost: nextManaCost,
          modifiedDamage: nextModifiedDamage,
          providesTags: nextTags,
          resourceMechanics: nextResourceMechanics,
        };
      },
      explanation: entry.hint,
      id: `resource:${kind}`,
      label: entry.label,
      parameters: RESOURCE_PARAMETERS[kind],
      presentationCue: `resource-${kind}`,
      providesTags: [`resource:${kind}`],
      runtimeHandler: (ctx) => {
        const cueColor =
          kind === "blood-magic" || kind === "overcharge"
            ? "#dc2626"
            : "#d97706";
        return {
          emittedEvents: [
            {
              kind: "ability-cast",
              tags: [`resource:${kind}`],
              targetId: ctx.targetEnemyId,
            },
          ],
          spawnedCues: [
            {
              color: cueColor,
              durationSeconds: 0.35,
              kind: "status-badge",
              label: entry.label,
              layer: "cast",
              origin: ctx.origin,
              remainingSeconds: 0.35,
            },
          ],
        };
      },
      status: "verified",
    };
  });
}

/**
 * Builds verified `PowerNodeDescriptor` entries for all 5 `cooldown-loop:*` rules.
 * @returns Array of 5 verified cooldown-loop descriptors
 */
export function createCooldownLoopNodeDescriptors(): PowerNodeDescriptor[] {
  return Object.entries(COOLDOWN_LOOP_CATALOG).map(([key, rule]) => ({
    applicableSources: ["item", "ability"],
    category: "cooldown-loop",
    compatibility: {
      situationalNote: `Deduplicated per event ID with ${rule.internalCooldownSeconds}s internal cooldown.`,
    },
    compileStep: (stats) => ({
      ...stats,
      providesTags: stats.providesTags.includes(`cooldown-loop:${key}`)
        ? stats.providesTags
        : [...stats.providesTags, `cooldown-loop:${key}`],
    }),
    explanation: rule.description,
    id: `cooldown-loop:${key}`,
    label: rule.name,
    parameters: [
      numericParam(
        "internalCooldownSeconds",
        "Internal CD",
        rule.internalCooldownSeconds,
        0,
        5,
        0.05,
        "Minimum seconds between consecutive procs of this rule.",
        "s",
      ),
    ],
    presentationCue: "cooldown-shimmer",
    providesTags: [`cooldown-loop:${key}`, `refund:${rule.onEvent}`],
    runtimeHandler: (ctx) => ({
      emittedEvents: [
        {
          kind: "ability-cast",
          tags: [`cooldown-loop:${key}`, rule.onEvent],
          targetId: ctx.targetEnemyId,
        },
      ],
      spawnedCues: [
        {
          color: "#0284c7",
          durationSeconds: 0.3,
          kind: "status-badge",
          label: rule.name,
          layer: "status",
          origin: ctx.origin,
          remainingSeconds: 0.3,
        },
      ],
    }),
    status: "verified",
  }));
}

/**
 * Extracts a typed `ResourceModifierConfig` directly from a `PowerRecipe`'s nodes.
 * @param recipe - Authored power recipe
 * @returns Parsed `ResourceModifierConfig` for runtime transactions and meters
 */
export function extractResourceConfigFromRecipe(
  recipe: PowerRecipe,
): ResourceModifierConfig {
  const config: ResourceModifierConfig = {};
  for (const node of recipe.nodes) {
    if (!node.featureId.startsWith("resource:")) continue;
    const kind = node.featureId.slice(
      "resource:".length,
    ) as ResourceMechanicKind;
    if (!(kind in RESOURCE_MECHANIC_CATALOG)) continue;

    switch (kind) {
      case "blood-magic":
        config["blood-magic"] = {
          hpPerMana: readNumericParam(node.params, "hpPerMana"),
        };
        break;
      case "overcharge":
        config.overcharge = {
          maxOvercharge: readNumericParam(node.params, "maxOvercharge"),
          selfDmgPerExtra: readNumericParam(node.params, "selfDmgPerExtra"),
        };
        break;
      case "heat":
        config.heat = {
          coolRatePerSec: readNumericParam(node.params, "coolRatePerSec"),
          heatPerCast: readNumericParam(node.params, "heatPerCast"),
          overheatDurationSeconds: readNumericParam(
            node.params,
            "overheatDurationSeconds",
          ),
        };
        break;
      case "combo-meter":
        config["combo-meter"] = {
          perHitBonus: readNumericParam(node.params, "perHitBonus"),
          resetWindowSeconds: readNumericParam(
            node.params,
            "resetWindowSeconds",
          ),
        };
        break;
      case "stored-damage": {
        const rawBasis = node.params.damageBasis;
        config["stored-damage"] = {
          damageBasis:
            rawBasis === "post-mitigation"
              ? "post-mitigation"
              : "pre-mitigation",
          decayPerSecond: readNumericParam(node.params, "decayPerSecond"),
          maxStored: readNumericParam(node.params, "maxStored"),
          ratio: readNumericParam(node.params, "ratio"),
        };
        break;
      }
      case "overheal-conversion":
        config["overheal-conversion"] = {
          ratio: readNumericParam(node.params, "ratio"),
        };
        break;
      case "shield-conversion":
        config["shield-conversion"] = {
          damagePerShield: readNumericParam(node.params, "damagePerShield"),
          maxConsumeRatio: readNumericParam(node.params, "maxConsumeRatio"),
        };
        break;
      case "missing-hp-scaling":
        config["missing-hp-scaling"] = {
          maxBonusRatio: readNumericParam(node.params, "maxBonusRatio"),
        };
        break;
      case "mana-scaling":
        config["mana-scaling"] = {
          maxBonusRatio: readNumericParam(node.params, "maxBonusRatio"),
        };
        break;
      case "glass-cannon":
        config["glass-cannon"] = {
          damageMultiplier: readNumericParam(node.params, "damageMultiplier"),
          hpMultiplier: readNumericParam(node.params, "hpMultiplier"),
        };
        break;
      case "kill-stacking":
        config["kill-stacking"] = {
          durationSeconds: readNumericParam(node.params, "durationSeconds"),
          sizePerStack: readNumericParam(node.params, "sizePerStack"),
          speedPerStack: readNumericParam(node.params, "speedPerStack"),
        };
        break;
      case "alternating-attacks":
        config["alternating-attacks"] = {
          bonusMultiplier: readNumericParam(node.params, "bonusMultiplier"),
        };
        break;
      case "perfect-rhythm":
        config["perfect-rhythm"] = {
          bonusMultiplier: readNumericParam(node.params, "bonusMultiplier"),
          targetIntervalSeconds: readNumericParam(
            node.params,
            "targetIntervalSeconds",
          ),
          toleranceSeconds: readNumericParam(node.params, "toleranceSeconds"),
        };
        break;
    }
  }
  return config;
}
