import type { PowerRecipe } from "@resync-game-framework/api";
import { BASIC_ATTACK_RANGE } from "../../gameplayLoop";
import { BASE_MELEE_SKILL_SPEC, composeMeleeSpec } from "../../meleeSkills";
import {
  BASE_RANGED_ATTACK_SPEC,
  composeRangedSpec,
} from "../../rangedProjectiles";
import {
  createDefaultPowerRegistry,
  type PowerNodeRegistry,
} from "../registry";
import type { CompiledPowerStats } from "../types";
import type {
  EffectiveStatBreakdown,
  StatBreakdownGameplayContext,
  StatBreakdownLayer,
} from "./types";

function makeLayer(
  id: string,
  label: string,
  source: StatBreakdownLayer["source"],
  prev: {
    cooldownSeconds: number;
    critChance: number;
    critMultiplier: number;
    damage: number;
    effectiveRange: number;
    manaCost: number;
    projectileSpeed: number;
    radius: number;
    shotCount: number;
  } | null,
  curr: {
    cooldownSeconds: number;
    critChance: number;
    critMultiplier: number;
    damage: number;
    effectiveRange: number;
    manaCost: number;
    projectileSpeed: number;
    radius: number;
    shotCount: number;
  },
  notes: string[],
): StatBreakdownLayer {
  return {
    cooldownSeconds: curr.cooldownSeconds,
    critChance: curr.critChance,
    critChanceDelta: prev ? curr.critChance - prev.critChance : curr.critChance,
    critMultiplier: curr.critMultiplier,
    critMultiplierDelta: prev
      ? curr.critMultiplier - prev.critMultiplier
      : curr.critMultiplier,
    damage: curr.damage,
    damageDelta: prev ? curr.damage - prev.damage : curr.damage,
    effectiveRange: curr.effectiveRange,
    id,
    label,
    manaCost: curr.manaCost,
    notes,
    projectileSpeed: curr.projectileSpeed,
    radius: curr.radius,
    rangeDelta: prev
      ? curr.effectiveRange - prev.effectiveRange
      : curr.effectiveRange,
    shotCount: curr.shotCount,
    shotCountDelta: prev ? curr.shotCount - prev.shotCount : curr.shotCount,
    source,
  };
}

/**
 * Computes a step-by-step effective stat breakdown matching the canonical
 * `compilePowerRecipe` resolution order:
 * 1. Base character stats (`gameplay.stats`)
 * 2. Delivery defaults (`BASE_MELEE_SKILL_SPEC` / `BASE_RANGED_ATTACK_SPEC`)
 * 3. Equipped gear (`meleeModifiers`, `rangedModifiers`, `passives`)
 * 4. Character affinity (`ember` / `frost`)
 * 5. Ordered `recipe.nodes` via registered `compileStep`s
 *
 * @param recipe - Authored `PowerRecipe`
 * @param gameplay - Current character stat & gear context
 * @param registry - Optional feature registry (defaults to canonical registry)
 * @returns Effective compiled stats and per-layer stat deltas
 */
export function computeEffectiveStatBreakdown(
  recipe: PowerRecipe,
  gameplay: StatBreakdownGameplayContext,
  registry: PowerNodeRegistry = createDefaultPowerRegistry(),
): EffectiveStatBreakdown {
  const layers: StatBreakdownLayer[] = [];
  const baseDamage = Math.max(1, gameplay.stats.attackDamage);

  // Step 1: Base level stats
  const baseSnapshot = {
    cooldownSeconds: recipe.costs.cooldownSeconds,
    critChance: BASE_MELEE_SKILL_SPEC.critChance,
    critMultiplier: BASE_MELEE_SKILL_SPEC.critMultiplier,
    damage: baseDamage,
    effectiveRange:
      recipe.delivery === "melee"
        ? BASIC_ATTACK_RANGE
        : BASE_RANGED_ATTACK_SPEC.maxRange,
    manaCost: recipe.costs.manaCost,
    projectileSpeed: BASE_RANGED_ATTACK_SPEC.speed,
    radius: recipe.geometry.radius,
    shotCount: recipe.geometry.count,
  };
  layers.push(
    makeLayer("base-stats", "Base Level Stats", "base", null, baseSnapshot, [
      `ATK ${baseDamage}`,
      `${recipe.costs.manaCost} MP`,
      `${recipe.costs.cooldownSeconds}s CD`,
    ]),
  );

  // Step 2: Delivery defaults
  const deliveryDamage =
    recipe.delivery === "melee"
      ? Math.max(
          1,
          Math.round(
            baseDamage * BASE_MELEE_SKILL_SPEC.damageMultiplier +
              BASE_MELEE_SKILL_SPEC.flatDamageBonus,
          ),
        )
      : Math.max(1, Math.round(baseDamage * 0.85));
  const deliverySnapshot = {
    ...baseSnapshot,
    damage: deliveryDamage,
    effectiveRange:
      recipe.delivery === "melee"
        ? BASIC_ATTACK_RANGE * BASE_MELEE_SKILL_SPEC.rangeMultiplier
        : BASE_RANGED_ATTACK_SPEC.maxRange,
  };
  layers.push(
    makeLayer(
      "delivery-defaults",
      `Delivery (${recipe.delivery})`,
      "delivery",
      baseSnapshot,
      deliverySnapshot,
      recipe.delivery === "melee"
        ? [`Melee reach ${deliverySnapshot.effectiveRange.toFixed(2)}u`]
        : [
            `Ranged scalar 0.85x`,
            `Base range ${deliverySnapshot.effectiveRange.toFixed(2)}u`,
            `Base speed ${deliverySnapshot.projectileSpeed.toFixed(2)}u/s`,
          ],
    ),
  );

  // Step 3: Equipped gear modifiers
  const rangedSpec = composeRangedSpec(
    BASE_RANGED_ATTACK_SPEC,
    gameplay.rangedModifiers,
  );
  const meleeSpec = composeMeleeSpec(
    BASE_MELEE_SKILL_SPEC,
    gameplay.meleeModifiers,
  );

  let passiveCritBonus = 0;
  let passiveCritMultBonus = 0;
  const gearNotes: string[] = [];
  for (const p of gameplay.passives) {
    if (p.effect.kind === "crit-chance") {
      passiveCritBonus += p.effect.bonusChance;
      gearNotes.push(
        `${p.name}: +${Math.round(p.effect.bonusChance * 100)}% crit`,
      );
    } else if (p.effect.kind === "crit-damage") {
      passiveCritMultBonus += p.effect.bonusMultiplier;
      gearNotes.push(
        `${p.name}: +${Math.round(p.effect.bonusMultiplier * 100)}% crit mult`,
      );
    }
  }
  if (gameplay.rangedModifiers.length > 0 && recipe.delivery !== "melee") {
    gearNotes.push(
      `${gameplay.rangedModifiers.length} ranged gear modifier(s)`,
    );
  }
  if (gameplay.meleeModifiers.length > 0 && recipe.delivery === "melee") {
    gearNotes.push(`${gameplay.meleeModifiers.length} melee gear modifier(s)`);
  }

  const gearDamage =
    recipe.delivery === "melee"
      ? Math.max(
          1,
          Math.round(
            baseDamage * meleeSpec.damageMultiplier + meleeSpec.flatDamageBonus,
          ),
        )
      : deliveryDamage;
  const gearSnapshot = {
    cooldownSeconds: recipe.costs.cooldownSeconds,
    critChance: Math.min(1, meleeSpec.critChance + passiveCritBonus),
    critMultiplier: meleeSpec.critMultiplier + passiveCritMultBonus,
    damage: gearDamage,
    effectiveRange:
      recipe.delivery === "melee"
        ? BASIC_ATTACK_RANGE * meleeSpec.rangeMultiplier
        : rangedSpec.maxRange,
    manaCost: recipe.costs.manaCost,
    projectileSpeed: rangedSpec.speed,
    radius: recipe.geometry.radius,
    shotCount: recipe.geometry.count,
  };
  layers.push(
    makeLayer(
      "equipped-gear",
      "Equipped Gear & Passives",
      "gear",
      deliverySnapshot,
      gearSnapshot,
      gearNotes.length > 0 ? gearNotes : ["No active stat-modifying gear"],
    ),
  );

  // Step 4: Character affinity
  const affinityFlatBonus =
    gameplay.affinityPath === "frost" ? gameplay.stats.frostBonusDamage : 0;
  const affinityDamage =
    recipe.delivery === "melee"
      ? Math.max(
          1,
          Math.round(
            baseDamage * meleeSpec.damageMultiplier +
              meleeSpec.flatDamageBonus +
              affinityFlatBonus,
          ),
        )
      : Math.max(1, Math.round(baseDamage * 0.85 + affinityFlatBonus));
  const affinitySnapshot = {
    ...gearSnapshot,
    damage: affinityDamage,
  };
  const affinityNotes: string[] = [];
  if (gameplay.affinityPath === "frost") {
    affinityNotes.push(`Frost affinity: +${affinityFlatBonus} flat damage`);
  } else if (gameplay.affinityPath === "ember") {
    affinityNotes.push("Ember affinity: burn scaling active on status hits");
  } else {
    affinityNotes.push("No affinity selected");
  }
  layers.push(
    makeLayer(
      "character-affinity",
      gameplay.affinityPath
        ? `Affinity (${gameplay.affinityPath})`
        : "Affinity (none)",
      "affinity",
      gearSnapshot,
      affinitySnapshot,
      affinityNotes,
    ),
  );

  // Step 5: Ordered recipe nodes
  let stats: CompiledPowerStats = {
    baseDamage,
    companionRelations: [],
    cooldownSeconds: recipe.costs.cooldownSeconds,
    critChance: affinitySnapshot.critChance,
    critMultiplier: affinitySnapshot.critMultiplier,
    delivery: recipe.delivery,
    effectiveRange: affinitySnapshot.effectiveRange,
    manaCost: recipe.costs.manaCost,
    maxCharges: recipe.costs.maxCharges,
    meleeBehaviors: [],
    modifiedDamage: affinitySnapshot.damage,
    movementMechanics: [],
    orderedImpactStatuses: [],
    projectileBehaviors: [],
    projectileSpeed: affinitySnapshot.projectileSpeed,
    providesTags: [],
    radius: recipe.geometry.radius,
    recipeId: recipe.id,
    resourceMechanics: [],
    shotCount: recipe.geometry.count,
    source: recipe.source,
    spatialEntities: [],
    triggerRules: [],
  };

  let prevSnap = affinitySnapshot;
  for (const node of recipe.nodes) {
    const desc = registry.nodes.get(node.featureId);
    if (desc?.compileStep) {
      stats = desc.compileStep(stats, node);
    }
    const nextSnap = {
      cooldownSeconds: stats.cooldownSeconds,
      critChance: stats.critChance,
      critMultiplier: stats.critMultiplier,
      damage: stats.modifiedDamage,
      effectiveRange: stats.effectiveRange,
      manaCost: stats.manaCost,
      projectileSpeed: stats.projectileSpeed,
      radius: stats.radius,
      shotCount: stats.shotCount,
    };
    const notes: string[] = [];
    if (desc) {
      notes.push(desc.explanation);
    } else {
      notes.push(`Unregistered node (${node.featureId})`);
    }
    layers.push(
      makeLayer(
        node.nodeId,
        desc?.label ?? node.featureId,
        "node",
        prevSnap,
        nextSnap,
        notes,
      ),
    );
    prevSnap = nextSnap;
  }

  return {
    compiled: stats,
    effective: {
      cooldownSeconds: stats.cooldownSeconds,
      critChance: stats.critChance,
      critMultiplier: stats.critMultiplier,
      damage: stats.modifiedDamage,
      effectiveRange: stats.effectiveRange,
      manaCost: stats.manaCost,
      maxCharges: stats.maxCharges,
      orderedImpactStatuses: stats.orderedImpactStatuses,
      projectileSpeed: stats.projectileSpeed,
      providesTags: stats.providesTags,
      radius: stats.radius,
      shotCount: stats.shotCount,
    },
    layers,
  };
}
