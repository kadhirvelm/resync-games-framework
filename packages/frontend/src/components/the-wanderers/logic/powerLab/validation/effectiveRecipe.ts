import type { PowerEffectNode, PowerRecipe } from "@resync-game-framework/api";
import {
  BASE_MELEE_SKILL_SPEC,
  composeMeleeSpec,
  type MeleeModifier,
} from "../../meleeSkills";
import {
  BASE_RANGED_ATTACK_SPEC,
  composeRangedSpec,
  type ProjectileModifier,
} from "../../rangedProjectiles";
import type { ExtractedGearInfo, ValidationGearContext } from "./types";

/**
 * Maps a single equipped `ProjectileModifier` to canonical feature IDs,
 * tags, and human-readable gear labels for compatibility validation.
 */
function describeRangedGearModifier(mod: ProjectileModifier): {
  featureIds: string[];
  label: string;
  tags: string[];
} {
  if (mod.kind === "orbit") {
    return {
      featureIds: ["ranged-preset:orbitGuard"],
      label: "Gear Orbit",
      tags: ["orbit"],
    };
  }
  if (mod.kind === "boomerang") {
    return {
      featureIds: ["ranged-preset:boomerang"],
      label: "Gear Boomerang",
      tags: ["flight-only"],
    };
  }
  if (mod.kind === "homing") {
    return {
      featureIds: ["ranged-preset:homing"],
      label: "Gear Homing",
      tags: ["flight-only"],
    };
  }
  if (mod.kind === "recall") {
    return {
      featureIds: ["ranged-preset:recallBlade"],
      label: "Gear Recall",
      tags: ["flight-only"],
    };
  }
  if (mod.kind === "speed") {
    return {
      featureIds: ["ranged-preset:fastBolt"],
      label: "Gear Projectile Speed",
      tags: ["flight-only"],
    };
  }
  if (mod.kind === "range") {
    return {
      featureIds: ["ranged-preset:farRange"],
      label: "Gear Projectile Range",
      tags: ["flight-only"],
    };
  }
  if (mod.kind === "pierce") {
    return {
      featureIds: ["ranged-preset:pierceTwo"],
      label: "Gear Pierce",
      tags: ["flight-only"],
    };
  }
  if (mod.kind === "chain") {
    return {
      featureIds: ["ranged-preset:chainLightning"],
      label: "Gear Chain",
      tags: ["flight-only"],
    };
  }
  if (mod.kind === "split") {
    return {
      featureIds: ["ranged-preset:splitShards"],
      label: "Gear Split",
      tags: ["flight-only"],
    };
  }
  if (mod.kind === "multi-shot") {
    let id = "ranged-preset:coneTriple";
    if (mod.pattern === "ring") {
      id = "ranged-preset:ringBurst";
    } else if (mod.pattern === "burst") {
      id = "ranged-preset:staggeredBurst";
    }
    return {
      featureIds: [id],
      label: `Gear Multi-Shot (${mod.pattern} x${mod.count})`,
      tags: mod.count > 1 ? ["multi-shot"] : [],
    };
  }
  if (mod.kind === "weapon") {
    return {
      featureIds: [`ranged-weapon:${mod.weaponKind}`],
      label: `Gear Ranged Weapon (${mod.weaponKind})`,
      tags: [`ranged-weapon:${mod.weaponKind}`],
    };
  }
  if (mod.kind === "status") {
    return {
      featureIds: [`status:${mod.effect.kind}`],
      label: `Gear Status (${mod.effect.kind})`,
      tags: [`status:${mod.effect.kind}`],
    };
  }
  return {
    featureIds: [],
    label: `Gear Ranged (${mod.kind})`,
    tags: [],
  };
}

/**
 * Maps a single equipped `MeleeModifier` to canonical feature IDs, tags, and labels.
 */
function describeMeleeGearModifier(mod: MeleeModifier): {
  featureIds: string[];
  label: string;
  tags: string[];
} {
  if (mod.kind === "multi-strike") {
    let id = "";
    if (mod.pattern === "cross") {
      id = "melee-preset:crossSlash";
    } else if (mod.pattern === "flurry") {
      id = "melee-preset:daggerFlurry";
    } else if (mod.pattern === "ring") {
      id = "melee-preset:ringWhirlwind";
    }
    return {
      featureIds: id ? [id] : [],
      label: `Gear Strike Pattern (${mod.pattern})`,
      tags: ["multi-strike"],
    };
  }
  if (mod.kind === "weapon") {
    return {
      featureIds: [`melee-weapon:${mod.weaponKind}`],
      label: `Gear Weapon (${mod.weaponKind})`,
      tags: [`weapon:${mod.weaponKind}`],
    };
  }
  if (mod.kind === "status") {
    return {
      featureIds: [`status:${mod.effect.kind}`],
      label: `Gear Status (${mod.effect.kind})`,
      tags: [`status:${mod.effect.kind}`],
    };
  }
  return {
    featureIds: [],
    label: `Gear Melee (${mod.kind})`,
    tags: [],
  };
}

/**
 * Builds an empty `ValidationGearContext` when no live gameplay loadout is supplied.
 */
export function createEmptyGearContext(): ValidationGearContext {
  return {
    auraModifiers: [],
    companions: [],
    cooldownRefundRules: [],
    meleeModifiers: [],
    passives: [],
    passiveTriggers: [],
    rangedModifiers: [],
  };
}

/**
 * Extracts canonical feature IDs, capability tags, and source labels from
 * equipped gear (`rangedModifiers`, `meleeModifiers`, `passives`,
 * `passiveTriggers`, `cooldownRefundRules`, `companions`, `auraModifiers`).
 *
 * @param gear - Current gameplay loadout context
 * @returns Normalized `ExtractedGearInfo`
 */
export function extractGearInfo(
  gear: ValidationGearContext = createEmptyGearContext(),
): ExtractedGearInfo {
  const featureIdSet = new Set<string>();
  const tagSet = new Set<string>();
  const labelsByFeatureId: Record<string, string> = {};

  const record = (id: string, label: string) => {
    featureIdSet.add(id);
    if (!labelsByFeatureId[id]) {
      labelsByFeatureId[id] = label;
    }
  };

  for (const mod of gear.rangedModifiers) {
    const desc = describeRangedGearModifier(mod);
    for (const id of desc.featureIds) {
      record(id, desc.label);
    }
    for (const tag of desc.tags) {
      tagSet.add(tag);
    }
  }

  for (const mod of gear.meleeModifiers) {
    const desc = describeMeleeGearModifier(mod);
    for (const id of desc.featureIds) {
      record(id, desc.label);
    }
    for (const tag of desc.tags) {
      tagSet.add(tag);
    }
  }

  for (const passive of gear.passives) {
    record(`passive:${passive.id}`, `Gear Passive (${passive.name})`);
  }

  for (const trig of gear.passiveTriggers) {
    record(`legacy-trigger:${trig.id}`, `Gear Trigger (${trig.name})`);
  }

  for (const loop of gear.cooldownRefundRules) {
    record(`cooldown-loop:${loop.id}`, `Gear Loop (${loop.name})`);
  }

  for (const mod of gear.auraModifiers) {
    if (mod.kind === "status") {
      record(
        `status:${mod.effect.kind}`,
        `Gear Aura Status (${mod.effect.kind})`,
      );
      tagSet.add(`aura-status:${mod.effect.kind}`);
    }
  }

  let hasRangedCompanion = false;
  for (const companion of gear.companions) {
    record(
      `companion-archetype:${companion.archetypeId}`,
      `Active Companion (${companion.name})`,
    );
    if (companion.combatRole === "ranged") {
      hasRangedCompanion = true;
      tagSet.add("has-ranged-companion");
    }
    tagSet.add("has-companion");
  }

  return {
    auraModifiers: gear.auraModifiers,
    companions: gear.companions,
    featureIds: Array.from(featureIdSet),
    hasRangedCompanion,
    labelsByFeatureId,
    meleeModifiers: gear.meleeModifiers,
    rangedModifiers: gear.rangedModifiers,
    tags: Array.from(tagSet),
  };
}

/**
 * Checks whether adding a `ProjectileModifier` from a preset is already capped
 * by existing equipped ranged gear (e.g. max speed / range / pierce caps).
 *
 * @param gearRanged - Equipped ranged modifiers
 * @param candidate - Candidate modifier to test
 * @returns Capped stat name if unchanged, otherwise `undefined`
 */
export function getCappedRangedStatByGear(
  gearRanged: readonly ProjectileModifier[],
  candidate: ProjectileModifier,
): string | undefined {
  if (gearRanged.length === 0) return undefined;
  if (
    candidate.kind !== "speed" &&
    candidate.kind !== "range" &&
    candidate.kind !== "pierce"
  ) {
    return undefined;
  }
  const statMap = {
    pierce: "pierceCount",
    range: "maxRange",
    speed: "speed",
  } as const;
  const stat = statMap[candidate.kind];
  const before = composeRangedSpec(BASE_RANGED_ATTACK_SPEC, [...gearRanged]);
  const after = composeRangedSpec(BASE_RANGED_ATTACK_SPEC, [
    ...gearRanged,
    candidate,
  ]);
  return before[stat] === after[stat] ? candidate.kind : undefined;
}

/**
 * Checks whether adding a `MeleeModifier` from a preset is already capped
 * by existing equipped melee gear (e.g. max speed / range / knockback caps).
 *
 * @param gearMelee - Equipped melee modifiers
 * @param candidate - Candidate modifier to test
 * @returns Capped stat name if unchanged, otherwise `undefined`
 */
export function getCappedMeleeStatByGear(
  gearMelee: readonly MeleeModifier[],
  candidate: MeleeModifier,
): string | undefined {
  if (gearMelee.length === 0) return undefined;
  if (
    candidate.kind !== "speed" &&
    candidate.kind !== "range" &&
    candidate.kind !== "knockback"
  ) {
    return undefined;
  }
  const statMap = {
    knockback: "knockbackMultiplier",
    range: "rangeMultiplier",
    speed: "speedMultiplier",
  } as const;
  const stat = statMap[candidate.kind];
  const before = composeMeleeSpec(BASE_MELEE_SKILL_SPEC, [...gearMelee]);
  const after = composeMeleeSpec(BASE_MELEE_SKILL_SPEC, [
    ...gearMelee,
    candidate,
  ]);
  return before[stat] === after[stat] ? candidate.kind : undefined;
}

/**
 * Builds the effective `PowerRecipe` by annotating its `geometry` and merging
 * delivery-relevant gear tags without silently discarding any authored node.
 *
 * Gear-derived nodes are NOT injected into `recipe.nodes` (so authored recipes
 * stay pure and serializable), and are returned separately via `gearNodes` for
 * effective compatibility evaluation.
 *
 * @param recipe - Authored `PowerRecipe`
 * @param gear - Current gameplay loadout context
 * @returns Effective recipe snapshot plus synthetic gear nodes and extracted info
 */
export function buildEffectiveRecipeContext(
  recipe: PowerRecipe,
  gear: ValidationGearContext = createEmptyGearContext(),
): {
  effectiveRecipe: PowerRecipe;
  gearInfo: ExtractedGearInfo;
  gearNodes: PowerEffectNode[];
} {
  const gearInfo = extractGearInfo(gear);
  const gearNodes: PowerEffectNode[] = [];
  const recipeFeatureIds = new Set(recipe.nodes.map((n) => n.featureId));

  // Only include gear modifiers relevant to the recipe's delivery when evaluating
  // delivery-specific conflicts (e.g. ranged gear affects projectile recipes,
  // melee gear affects melee recipes; global aura/passive/companion context applies everywhere).
  for (const mod of gear.rangedModifiers) {
    if (recipe.delivery !== "projectile") continue;
    const desc = describeRangedGearModifier(mod);
    for (const id of desc.featureIds) {
      if (recipeFeatureIds.has(id)) continue;
      if (gearNodes.some((n) => n.featureId === id)) continue;
      let category: PowerEffectNode["category"] = "preset";
      if (id.startsWith("status:")) {
        category = "status";
      } else if (id.startsWith("ranged-weapon:")) {
        category = "weapon";
      }
      gearNodes.push({
        category,
        featureId: id,
        nodeId: `gear-ranged-${id}`,
        params: {},
        timing: id.startsWith("status:") ? "on-impact" : "on-cast",
      });
    }
  }

  for (const mod of gear.meleeModifiers) {
    if (recipe.delivery !== "melee") continue;
    const desc = describeMeleeGearModifier(mod);
    for (const id of desc.featureIds) {
      if (recipeFeatureIds.has(id)) continue;
      if (gearNodes.some((n) => n.featureId === id)) continue;
      let category: PowerEffectNode["category"] = "preset";
      if (id.startsWith("status:")) {
        category = "status";
      } else if (id.startsWith("melee-weapon:")) {
        category = "weapon";
      }
      gearNodes.push({
        category,
        featureId: id,
        nodeId: `gear-melee-${id}`,
        params: {},
        timing: id.startsWith("status:") ? "on-hit" : "on-cast",
      });
    }
  }

  for (const mod of gear.auraModifiers) {
    if (mod.kind !== "status") continue;
    const id = `status:${mod.effect.kind}`;
    if (recipeFeatureIds.has(id) || gearNodes.some((n) => n.featureId === id)) {
      continue;
    }
    gearNodes.push({
      category: "status",
      featureId: id,
      nodeId: `gear-aura-${id}`,
      params: {},
      timing: "passive",
    });
  }

  const effectiveShotCount =
    recipe.delivery === "projectile"
      ? composeRangedSpec(BASE_RANGED_ATTACK_SPEC, [...gear.rangedModifiers])
          .multiShot.count
      : recipe.geometry.count;

  const effectiveRecipe: PowerRecipe = {
    ...recipe,
    geometry: {
      ...recipe.geometry,
      count: Math.max(recipe.geometry.count, effectiveShotCount),
    },
    nodes: [...recipe.nodes],
  };

  return { effectiveRecipe, gearInfo, gearNodes };
}
