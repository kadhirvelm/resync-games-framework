import {
  POWER_RECIPE_SCHEMA_VERSION,
  type PowerDeliveryKind,
  type PowerEffectNode,
  type PowerGeometrySpec,
  type PowerRecipe,
} from "@resync-game-framework/api";
import { AURA_CATALOG } from "../auras";
import {
  BEAM_MODIFIER_PRESETS,
  BEAM_PRESET_LABELS,
  type BeamPresetKey,
} from "../beamSkills";
import {
  COMBO_MAX_DELAY_SECONDS,
  COMBO_MAX_STEPS,
  COMBO_MIN_DELAY_SECONDS,
  COMBO_MIN_STEPS,
  type ComboMovementOverlay,
  type ComboWeaponConfig,
  type ComboWeaponMode,
  type ComboWeaponPool,
  createDefaultComboWeaponConfig,
  decodeComboSteps,
  describeComboWeaponConfig,
  encodeComboSteps,
} from "../comboWeapons";
import {
  COMPANION_RELATION_CATALOG,
  type CompanionRelationKind,
} from "../companionRelations";
import { COMPANION_ARCHETYPES } from "../companions";
import { BASIC_ATTACK_RANGE, type GameplayState } from "../gameplayLoop";
import {
  type ExtendedMeleeBehaviorKind,
  MELEE_BEHAVIOR_CATALOG,
} from "../meleeBehaviors";
import {
  BASE_MELEE_SKILL_SPEC,
  composeMeleeSpec,
  MELEE_MODIFIER_PRESETS,
  MELEE_WEAPON_CATALOG,
} from "../meleeSkills";
import {
  MOVEMENT_MECHANIC_CATALOG,
  type MovementMechanicKind,
} from "../movementMechanics";
import {
  type ExtendedProjectileBehaviorKind,
  PROJECTILE_BEHAVIOR_CATALOG,
} from "../projectileBehaviors";
import {
  BASE_RANGED_ATTACK_SPEC,
  composeRangedSpec,
  type ProjectileModifier,
  RANGED_MODIFIER_PRESETS,
  RANGED_WEAPON_CATALOG,
} from "../rangedProjectiles";
import {
  RESOURCE_MECHANIC_CATALOG,
  type ResourceMechanicKind,
} from "../resourceMechanics";
import type {
  MeleePresetKey,
  RangedPresetKey,
  SandboxDraft,
} from "../sandboxBuilder";
import {
  type ComboFieldElement,
  SPATIAL_ENTITY_CATALOG,
  type SpatialEntityKind,
} from "../spatialFields";
import { type ExtendedStatusId, STATUS_CATALOG } from "../statusReactions";
import { computeScaledCooldownSeconds } from "../weaponGems/scaling";
import { extractStatusSpecFromNode } from "./integration/statusesAndReactions";
import {
  collectRecipeNodesRecursive,
  validateRecipeDeep,
} from "./integration/validation";
import { createDefaultPowerRegistry, type PowerNodeRegistry } from "./registry";
import { extractResourceConfigFromRecipe } from "./resources/descriptors";
import type { CompatibilityDiagnostic, CompiledPowerStats } from "./types";
import type { ValidationGearContext } from "./validation";

const defenseCatalog = {
  "attack-haste": "battle-frenzy",
  barrier: "turtle-barrier",
  berserk: "war-cry",
  cleanse: "purify-pulse",
  "death-ward": "undying-ward",
  "denial-wave": "denial-wave",
  "directional-shield": "vanguard-shield",
  "evasion-veil": "mist-veil",
  fortify: "iron-bastion",
  "frost-armor": "frost-armor",
  haste: "windrush-haste",
  heal: "mending-bloom",
  "heroic-tonic": "heroic-tonic",
  invulnerability: "crystal-aegis",
  "iron-skin": "stone-skin",
  "mana-shield": "arcane-cloak",
  "orbiting-shields": "orbiting-shields",
  "parry-stance": "riposte-guard",
  "reflect-ward": "mirror-ward",
  "temp-max-hp": "vitality-surge",
} satisfies Record<SandboxDraft["defenseMode"], string>;

/** Look up the defense selected by a builder or library recipe. */
function defenseSelection(featureId: string) {
  return (Object.keys(defenseCatalog) as SandboxDraft["defenseMode"][]).find(
    (key) => featureId === `catalog-ability:${defenseCatalog[key]}`,
  );
}

/** Pulls canonical default parameter values for a descriptor ID so Build matches Recipe. */
function getDescriptorDefaultParams(
  registry: PowerNodeRegistry,
  featureId: string,
): Record<string, boolean | number | string> {
  const descriptor = registry.nodes.get(featureId);
  if (!descriptor) return {};
  const params: Record<string, boolean | number | string> = {};
  for (const spec of descriptor.parameters) {
    params[spec.key] = spec.defaultValue;
  }
  return params;
}

/** Builds an ordered `status:*` node preserving duration/magnitude defaults. */
function buildStatusNode(
  statusId: ExtendedStatusId,
  nodeId: string,
  timing: PowerEffectNode["timing"],
): PowerEffectNode {
  const meta = STATUS_CATALOG[statusId];
  return {
    category: "status",
    duration: { kind: "seconds", seconds: meta.defaultDurationSeconds },
    featureId: `status:${statusId}`,
    nodeId,
    originMode: "impact-point",
    params: {
      durationSeconds: meta.defaultDurationSeconds,
      magnitude: meta.defaultMagnitude,
    },
    stackingMode: "add-stacks",
    targetMode: "hit-target",
    timing,
  };
}

/**
 * Converts a `SandboxDraft` into a versioned, JSON-safe `PowerRecipe`.
 * Preserves exact array ordering on impact statuses and melee behaviors.
 *
 * @param draft - Current editor draft
 * @param idOverride - Optional deterministic recipe ID
 * @returns Serialized `PowerRecipe`
 */
export function draftToPowerRecipe(
  draft: SandboxDraft,
  idOverride = "recipe-draft",
): PowerRecipe {
  const nodes: PowerEffectNode[] = [];
  let cachedRegistry: PowerNodeRegistry | null = null;
  const getRegistry = () => {
    if (!cachedRegistry) cachedRegistry = createDefaultPowerRegistry();
    return cachedRegistry;
  };
  let delivery: PowerDeliveryKind = "projectile";
  let geometry: PowerGeometrySpec = {
    count: 1,
    pattern: "single",
    radius: 0.4,
    range: BASE_RANGED_ATTACK_SPEC.maxRange,
  };
  let accentColor = "#3b82f6";
  let name = "Experimental Bolt";
  let description = "Composable experimental power recipe.";
  const tags: string[] = [draft.root];

  if (draft.root === "ability") {
    tags.push(draft.abilityFamily);
    if (draft.abilityFamily === "ranged") {
      delivery = "projectile";
      const rangedWeaponKey = draft.rangedWeapon ?? "arcane-bolt";
      const rangedWeapon = RANGED_WEAPON_CATALOG[rangedWeaponKey];
      const specMods: ProjectileModifier[] = [
        ...(rangedWeaponKey !== "arcane-bolt"
          ? [{ kind: "weapon" as const, weaponKind: rangedWeaponKey }]
          : []),
        ...draft.rangedKeys.map((k) => RANGED_MODIFIER_PRESETS[k]),
      ];
      const spec = composeRangedSpec(BASE_RANGED_ATTACK_SPEC, specMods);
      geometry = {
        count: spec.multiShot.count,
        pattern: spec.orbit ? "orbit" : spec.multiShot.pattern,
        radius: spec.radius,
        range: spec.maxRange,
        spreadRad: spec.multiShot.spreadRad,
      };
      accentColor = spec.color;
      if (rangedWeaponKey !== "arcane-bolt") {
        nodes.push({
          category: "weapon",
          featureId: `ranged-weapon:${rangedWeaponKey}`,
          nodeId: `node-ranged-weapon-${rangedWeaponKey}`,
          params: {},
          timing: "on-cast",
        });
      }
      for (const [idx, key] of draft.rangedKeys.entries()) {
        nodes.push({
          category: "preset",
          featureId: `ranged-preset:${key}`,
          nodeId: `node-ranged-${idx}-${key}`,
          params: {},
          timing: "on-cast",
        });
      }
      for (const [idx, bKey] of (
        draft.projectileBehaviorKeys ?? []
      ).entries()) {
        const featureId = `proj-behavior:${bKey}`;
        nodes.push({
          category: "behavior",
          featureId,
          nodeId: `node-proj-beh-${idx}-${bKey}`,
          originMode: "impact-point",
          params: getDescriptorDefaultParams(getRegistry(), featureId),
          targetMode: "hit-target",
          timing: "on-hit",
        });
      }
      for (const [idx, statusId] of (
        draft.rangedImpactStatuses ?? []
      ).entries()) {
        nodes.push(
          buildStatusNode(
            statusId,
            `node-impact-status-${idx}-${statusId}`,
            "on-impact",
          ),
        );
      }
      const statusLabels = (draft.rangedImpactStatuses ?? []).map(
        (s) => STATUS_CATALOG[s].label,
      );
      const behLabels = (draft.projectileBehaviorKeys ?? []).map(
        (b) => PROJECTILE_BEHAVIOR_CATALOG[b].label,
      );
      const parts = [...draft.rangedKeys, ...behLabels, ...statusLabels];
      const baseLabel =
        rangedWeaponKey === "arcane-bolt" ? "Bolt" : rangedWeapon.label;
      name =
        parts.length > 0
          ? `${baseLabel} (${parts.slice(0, 3).join(" + ")})`
          : rangedWeaponKey === "arcane-bolt"
            ? "Basic Bolt"
            : rangedWeapon.label;
      description =
        statusLabels.length > 0
          ? `${rangedWeapon.label} applying ${statusLabels.join(" -> ")} on impact.`
          : rangedWeaponKey === "arcane-bolt"
            ? "Composable ranged projectile cast."
            : rangedWeapon.description;
    } else if (draft.abilityFamily === "melee") {
      delivery = "melee";
      const weapon = MELEE_WEAPON_CATALOG[draft.meleeWeapon];
      accentColor = weapon.color;
      geometry = {
        count: weapon.defaultMultiStrike?.count ?? 1,
        pattern: weapon.defaultMultiStrike?.pattern ?? "arc",
        radius: 0.7,
        range: BASIC_ATTACK_RANGE * weapon.rangeMultiplier,
      };
      nodes.push({
        category: "weapon",
        featureId: `melee-weapon:${draft.meleeWeapon}`,
        nodeId: `node-weapon-${draft.meleeWeapon}`,
        params: {},
        timing: "on-cast",
      });
      for (const [idx, key] of draft.meleeKeys.entries()) {
        nodes.push({
          category: "preset",
          featureId: `melee-preset:${key}`,
          nodeId: `node-melee-${idx}-${key}`,
          params: {},
          timing: "on-cast",
        });
      }
      if (draft.sharedStatus) {
        nodes.push(
          buildStatusNode(
            draft.sharedStatus,
            `node-melee-status-${draft.sharedStatus}`,
            "on-hit",
          ),
        );
      }
      for (const [idx, statusId] of (
        draft.meleeImpactStatuses ?? []
      ).entries()) {
        if (statusId === draft.sharedStatus) continue;
        nodes.push(
          buildStatusNode(
            statusId,
            `node-melee-ext-status-${idx}-${statusId}`,
            "on-hit",
          ),
        );
      }
      for (const [idx, bKey] of (draft.meleeBehaviorKeys ?? []).entries()) {
        const meta = MELEE_BEHAVIOR_CATALOG[bKey];
        const params: Record<string, boolean | number | string> = {};
        for (const [pk, pv] of Object.entries(meta.defaultBehavior)) {
          if (
            pk !== "kind" &&
            (typeof pv === "number" ||
              typeof pv === "boolean" ||
              typeof pv === "string")
          ) {
            params[pk] = pv;
          }
        }
        nodes.push({
          category: "behavior",
          featureId: `melee-behavior:${bKey}`,
          nodeId: `node-melee-beh-${idx}-${bKey}`,
          originMode: "impact-point",
          params,
          targetMode:
            bKey === "ground-bounce" || bKey === "aftershock"
              ? "enemies-in-radius"
              : "hit-target",
          timing: bKey === "ground-bounce" ? "on-land" : "on-hit",
        });
      }
      const behLabels = (draft.meleeBehaviorKeys ?? []).map(
        (b) => MELEE_BEHAVIOR_CATALOG[b].label,
      );
      const parts = [...draft.meleeKeys, ...behLabels];
      name =
        parts.length > 0
          ? `${weapon.label} (${parts.slice(0, 3).join(" + ")})`
          : weapon.label;
      description =
        behLabels.length > 0
          ? `${weapon.label} with ${behLabels.join(" -> ")}.`
          : weapon.description;
    } else if (draft.abilityFamily === "combo-weapon") {
      delivery = "melee";
      const combo = draft.comboWeapon ?? createDefaultComboWeaponConfig();
      accentColor = combo.mode === "chaos" ? "#ec4899" : "#f59e0b";
      geometry = {
        count: combo.mode === "chaos" ? combo.stepCount : combo.steps.length,
        pattern: "flurry",
        radius: 0.75,
        range: 6.5,
      };
      nodes.push({
        category: "weapon",
        featureId: "melee-weapon:punch",
        nodeId: "node-combo-config",
        params: {
          comboMode: combo.mode,
          comboMovementOverlay: combo.movementOverlay,
          comboPool: combo.pool,
          comboStepCount: combo.stepCount,
          comboStepDelaySeconds: combo.stepDelaySeconds,
          comboSteps: encodeComboSteps(combo.steps),
        },
        timing: "on-cast",
      });
      if (draft.sharedStatus) {
        nodes.push(
          buildStatusNode(
            draft.sharedStatus,
            `node-melee-status-${draft.sharedStatus}`,
            "on-hit",
          ),
        );
      }
      for (const [idx, statusId] of (
        draft.meleeImpactStatuses ?? []
      ).entries()) {
        if (statusId === draft.sharedStatus) continue;
        nodes.push(
          buildStatusNode(
            statusId,
            `node-melee-ext-status-${idx}-${statusId}`,
            "on-hit",
          ),
        );
      }
      name =
        combo.mode === "chaos"
          ? `Chaos Combo ×${combo.stepCount}`
          : `Combo Chain ×${combo.steps.length}`;
      description = describeComboWeaponConfig(combo);
    } else if (draft.abilityFamily === "beam") {
      delivery = "beam";
      accentColor = "#38bdf8";
      const beamRange = draft.abilityRangeOverride ?? 7.5;
      geometry = {
        count: (draft.beamKeys ?? []).includes("multiCone") ? 3 : 1,
        pattern: (draft.beamKeys ?? []).includes("multiCone")
          ? "cone"
          : "single",
        radius: Math.max(0.35, draft.beamWidth || 0.7),
        range: beamRange,
      };
      for (const [idx, bKey] of (draft.beamKeys ?? []).entries()) {
        nodes.push({
          category: "preset",
          featureId: `beam-preset:${bKey}`,
          nodeId: `node-beam-preset-${idx}-${bKey}`,
          params: {},
          timing: "on-cast",
        });
      }
      for (const [idx, statusId] of (
        draft.beamImpactStatuses ?? []
      ).entries()) {
        nodes.push(
          buildStatusNode(
            statusId,
            `node-beam-status-${idx}-${statusId}`,
            "on-impact",
          ),
        );
      }
      const beamLabels = (draft.beamKeys ?? []).map(
        (k) => BEAM_PRESET_LABELS[k].label,
      );
      const statusLabels = (draft.beamImpactStatuses ?? []).map(
        (s) => STATUS_CATALOG[s].label,
      );
      const allLabels = [...beamLabels, ...statusLabels];
      name =
        allLabels.length > 0
          ? `Beam (${allLabels.slice(0, 3).join(" + ")})`
          : "Arc Beam";
      description =
        allLabels.length > 0
          ? `Beam with ${allLabels.join(" -> ")}.`
          : "Piercing line beam.";
    } else if (draft.abilityFamily === "movement") {
      delivery = "movement";
      const keys =
        draft.movementMechanicKeys.length > 0
          ? draft.movementMechanicKeys
          : (["blink"] as MovementMechanicKind[]);
      accentColor = MOVEMENT_MECHANIC_CATALOG[keys[0] ?? "blink"].color;
      geometry = {
        count: 1,
        pattern: "point",
        radius: 1,
        range: draft.abilityRangeOverride ?? 4,
      };
      for (const [idx, mKey] of keys.entries()) {
        const featureId = `movement:${mKey}`;
        const params = getDescriptorDefaultParams(getRegistry(), featureId);
        if (
          draft.abilityRangeOverride !== null &&
          Number.isFinite(draft.abilityRangeOverride)
        ) {
          if (
            mKey === "attack-hop" ||
            mKey === "backstep" ||
            mKey === "blast-launch" ||
            mKey === "blink" ||
            mKey === "bull-rush" ||
            mKey === "burrow" ||
            mKey === "cyclone" ||
            mKey === "dash-slash" ||
            mKey === "delayed-warp" ||
            mKey === "leap" ||
            mKey === "reset-dash"
          ) {
            params.distance = Math.max(0.5, draft.abilityRangeOverride);
          } else if (mKey === "flicker-strike") {
            params.maxHopRange = Math.max(2, draft.abilityRangeOverride);
          } else if (mKey === "position-swap") {
            params.maxRange = Math.max(1, draft.abilityRangeOverride);
          }
        }
        nodes.push({
          category: "movement",
          featureId,
          nodeId: `node-movement-${idx}-${mKey}`,
          originMode: "caster",
          params,
          targetMode: "self",
          timing: "on-cast",
        });
      }
      const labels = keys.map((k) => MOVEMENT_MECHANIC_CATALOG[k].label);
      name = `Move (${labels.slice(0, 3).join(" + ")})`;
      description = `Movement skill with ${labels.join(", ")}.`;
    } else if (draft.abilityFamily === "construct") {
      delivery = "construct";
      const keys = draft.constructEntityKeys ?? [];
      const first = keys[0];
      accentColor = first ? SPATIAL_ENTITY_CATALOG[first].color : "#0284c7";
      geometry = {
        count: Math.max(1, keys.length),
        pattern: "point",
        radius: 1.5,
        range: draft.abilityRangeOverride ?? 6,
      };
      for (const [idx, sKey] of keys.entries()) {
        const featureId = `spatial:${sKey}`;
        const params = getDescriptorDefaultParams(getRegistry(), featureId);
        if (sKey === "elemental-field" && draft.constructFieldElement) {
          params.fieldElement = draft.constructFieldElement;
        }
        nodes.push({
          category: "spatial",
          featureId,
          nodeId: `node-spatial-${idx}-${sKey}`,
          originMode: "impact-point",
          params,
          targetMode: "enemies-in-radius",
          timing: "on-cast",
        });
      }
      const labels = keys.map((k) => SPATIAL_ENTITY_CATALOG[k].label);
      name =
        labels.length > 0
          ? `Construct (${labels.slice(0, 3).join(" + ")})`
          : "Construct";
      description =
        labels.length > 0
          ? `Deploys ${labels.join(", ")}.`
          : "Construct ability (pick an entity).";
    } else if (draft.abilityFamily === "burst-zone") {
      delivery = "area";
      accentColor = "#f97316";
      geometry = {
        count: 1,
        pattern: "ring",
        radius: draft.burstRadius,
        range: draft.burstRadius,
      };
      name = `Area (${draft.burstZoneMode})`;
      description = `Area / mark ability (${draft.burstZoneMode}).`;
      if (draft.burstZoneMode === "apply-mark") {
        nodes.push({
          category: "mark",
          featureId: `mark:${draft.markKind}`,
          nodeId: `node-mark-${draft.markKind}`,
          params: { radius: draft.burstRadius },
          timing: "on-cast",
        });
      }
      if (draft.zoneStatus) {
        nodes.push(
          buildStatusNode(
            draft.zoneStatus,
            `node-zone-status-${draft.zoneStatus}`,
            "on-hit",
          ),
        );
      }
      for (const [idx, statusId] of (
        draft.areaImpactStatuses ?? []
      ).entries()) {
        if (statusId === draft.zoneStatus) continue;
        nodes.push(
          buildStatusNode(
            statusId,
            `node-area-ext-status-${idx}-${statusId}`,
            "on-hit",
          ),
        );
      }
    } else if (draft.abilityFamily === "defense") {
      delivery = "defense";
      accentColor = "#22c55e";
      geometry = { count: 1, pattern: "point", radius: 1.2, range: 0 };
      name = `Defense (${draft.defenseMode})`;
      const defenseId = defenseCatalog[draft.defenseMode];
      nodes.push({
        category: "preset",
        featureId: `catalog-ability:${defenseId}`,
        nodeId: "defense-mode",
        params: {},
        timing: "on-cast",
      });
    } else if (draft.abilityFamily === "aura-cast") {
      delivery = "aura";
      const aura = AURA_CATALOG[draft.auraId];
      accentColor = aura.color;
      geometry = {
        count: 1,
        pattern: "ring",
        radius: Number((aura.radius * draft.auraSizeMult).toFixed(2)),
        range: Number((aura.radius * draft.auraSizeMult).toFixed(2)),
      };
      name = `Cast ${aura.name}`;
      description = aura.description;
      nodes.push({
        category: "aura",
        duration: { kind: "persistent" },
        featureId: `aura:${draft.auraId}`,
        nodeId: `node-aura-${draft.auraId}`,
        params: {
          extraStatus: draft.auraExtraStatus ?? "",
          potencyMult: draft.auraPotencyMult,
          sizeMult: draft.auraSizeMult,
          tickSpeedMult: draft.auraTickSpeedMult,
        },
        timing: "on-cast",
      });
    } else {
      delivery = "companion";
      const comp = COMPANION_ARCHETYPES[draft.summonId];
      accentColor = comp.bodyColor;
      geometry = {
        count: 1,
        pattern: "point",
        radius: 1,
        range: comp.stats.attackRange,
      };
      if (draft.companionSkillMode !== "summon") {
        tags.push(`pack-mode:${draft.companionSkillMode}`);
      }
      name =
        draft.companionSkillMode === "summon"
          ? `Call ${comp.name}`
          : `Pack ${draft.companionSkillMode}`;
      nodes.push({
        category: "companion",
        duration: { kind: "persistent" },
        featureId: `companion-archetype:${draft.summonId}`,
        nodeId: `node-summon-${draft.summonId}`,
        params: {},
        timing: "on-cast",
      });
      for (const [idx, relKey] of (
        draft.companionRelationKeys ?? []
      ).entries()) {
        const featureId = `companion-relation:${relKey}`;
        nodes.push({
          category: "companion",
          featureId,
          nodeId: `node-comp-rel-${idx}-${relKey}`,
          originMode: "companion",
          params: getDescriptorDefaultParams(getRegistry(), featureId),
          targetMode: "self",
          timing: "passive",
        });
      }
    }

    for (const [idx, rKey] of (draft.resourceKeys ?? []).entries()) {
      const featureId = `resource:${rKey}`;
      nodes.push({
        category: "resource",
        featureId,
        nodeId: `node-resource-${idx}-${rKey}`,
        originMode: "caster",
        params: getDescriptorDefaultParams(getRegistry(), featureId),
        targetMode: "self",
        timing: "passive",
      });
    }

    if (
      draft.abilityRangeOverride !== null &&
      Number.isFinite(draft.abilityRangeOverride)
    ) {
      geometry = {
        ...geometry,
        range: Math.max(0.5, draft.abilityRangeOverride),
      };
      tags.push("override:range");
    }
    if (
      draft.abilityCountOverride !== null &&
      Number.isFinite(draft.abilityCountOverride)
    ) {
      geometry = {
        ...geometry,
        count: Math.max(1, Math.round(draft.abilityCountOverride)),
      };
      tags.push("override:count");
    }
  } else if (draft.root === "aura") {
    delivery = "aura";
    const aura = AURA_CATALOG[draft.auraId];
    accentColor = aura.color;
    name = aura.name;
    nodes.push({
      category: "aura",
      duration: { kind: "persistent" },
      featureId: `aura:${draft.auraId}`,
      nodeId: `node-root-aura-${draft.auraId}`,
      params: {
        potencyMult: draft.auraPotencyMult,
        sizeMult: draft.auraSizeMult,
        tickSpeedMult: draft.auraTickSpeedMult,
      },
      timing: "passive",
    });
  } else if (draft.root === "companion") {
    delivery = "companion";
    const comp = COMPANION_ARCHETYPES[draft.companionArchetypeId];
    accentColor = comp.bodyColor;
    name = comp.name;
    nodes.push({
      category: "companion",
      duration: { kind: "persistent" },
      featureId: `companion-archetype:${draft.companionArchetypeId}`,
      nodeId: `node-root-comp-${draft.companionArchetypeId}`,
      params: {},
      timing: "on-cast",
    });
    for (const [idx, relKey] of (draft.companionRelationKeys ?? []).entries()) {
      const featureId = `companion-relation:${relKey}`;
      nodes.push({
        category: "companion",
        featureId,
        nodeId: `node-root-comp-rel-${idx}-${relKey}`,
        originMode: "companion",
        params: getDescriptorDefaultParams(getRegistry(), featureId),
        targetMode: "self",
        timing: "passive",
      });
    }
  }

  const hasBeamCharge =
    delivery === "beam" &&
    nodes.some((n) => n.featureId === "beam-preset:charge");
  let activationMode: PowerRecipe["activation"]["mode"] = "active-press";
  if (draft.root === "aura" || draft.root === "item") {
    activationMode = "passive";
  } else if (hasBeamCharge) {
    activationMode = "charge-release";
  }

  return {
    activation: {
      mode: activationMode,
    },
    costs: {
      cooldownSeconds: Math.max(0.2, draft.abilityCooldown),
      manaCost: Math.max(0, draft.abilityManaCost),
      maxCharges: Math.max(1, Math.floor(draft.abilityMaxCharges)),
    },
    delivery,
    description,
    geometry,
    id: idOverride,
    name,
    nodes,
    presentation: {
      accentColor,
      stageCues: ["cast", "travel", "hit", "dissipation"],
    },
    schemaVersion: POWER_RECIPE_SCHEMA_VERSION,
    source: draft.root === "enemy" ? "ability" : draft.root,
    tags,
    targeting: {
      maxRange: geometry.range,
      mode:
        delivery === "defense" || delivery === "aura"
          ? "self"
          : "aim-direction",
    },
  };
}

/**
 * Reconstructs a `SandboxDraft` from a saved/imported `PowerRecipe` so any
 * recipe can be reloaded into the editor controls and preview without loss.
 *
 * @param recipe - Validated `PowerRecipe`
 * @param baseDraft - Fallback draft template
 * @returns Hydrated `SandboxDraft`
 */
export function powerRecipeToDraft(
  recipe: PowerRecipe,
  baseDraft: SandboxDraft,
): SandboxDraft {
  const next: SandboxDraft = {
    ...baseDraft,
    abilityCooldown: recipe.costs.cooldownSeconds,
    abilityCountOverride: recipe.tags.includes("override:count")
      ? recipe.geometry.count
      : null,
    abilityManaCost: recipe.costs.manaCost,
    abilityMaxCharges: recipe.costs.maxCharges,
    abilityRangeOverride: recipe.tags.includes("override:range")
      ? recipe.geometry.range
      : null,
    areaImpactStatuses: [],
    beamImpactStatuses: [],
    beamKeys: [],
    beamWidth:
      recipe.delivery === "beam"
        ? Math.max(0.35, recipe.geometry.radius)
        : baseDraft.beamWidth,
    companionRelationKeys: [],
    constructEntityKeys: [],
    constructFieldElement: null,
    meleeBehaviorKeys: [],
    meleeImpactStatuses: [],
    meleeKeys: [],
    movementMechanicKeys: [],
    projectileBehaviorKeys: [],
    rangedImpactStatuses: [],
    rangedKeys: [],
    rangedWeapon: "arcane-bolt",
    resourceKeys: [],
    sharedStatus: null,
    zoneStatus: null,
  };

  if (recipe.delivery === "projectile") {
    next.root = "ability";
    next.abilityFamily = "ranged";
  } else if (recipe.tags.includes("combo-weapon")) {
    next.root = "ability";
    next.abilityFamily = "combo-weapon";
    next.comboWeapon = parseComboWeaponConfigFromRecipe(recipe);
  } else if (recipe.delivery === "melee") {
    next.root = "ability";
    next.abilityFamily = "melee";
  } else if (recipe.delivery === "beam") {
    next.root = "ability";
    next.abilityFamily = "beam";
  } else if (recipe.delivery === "movement") {
    next.root = "ability";
    next.abilityFamily = "movement";
  } else if (recipe.delivery === "construct") {
    next.root = "ability";
    next.abilityFamily = "construct";
  } else if (recipe.delivery === "area") {
    next.root = "ability";
    next.abilityFamily = "burst-zone";
    next.burstRadius = Math.max(1.5, recipe.geometry.radius);
  } else if (recipe.delivery === "defense") {
    next.root = "ability";
    next.abilityFamily = "defense";
    const mode = recipe.nodes.find((n) =>
      n.featureId.startsWith("catalog-ability:"),
    )?.featureId;
    next.defenseMode = defenseSelection(mode ?? "") ?? "barrier";
  } else if (recipe.delivery === "aura") {
    next.root = recipe.source === "aura" ? "aura" : "ability";
    if (next.root === "ability") next.abilityFamily = "aura-cast";
  } else if (recipe.delivery === "companion") {
    next.root = recipe.source === "companion" ? "companion" : "ability";
    if (next.root === "ability") next.abilityFamily = "companion-skill";
  }

  for (const node of recipe.nodes) {
    if (node.featureId.startsWith("beam-preset:")) {
      const bKey = node.featureId.slice("beam-preset:".length) as BeamPresetKey;
      if (bKey in BEAM_MODIFIER_PRESETS) {
        next.beamKeys.push(bKey);
      }
    } else if (node.featureId.startsWith("ranged-weapon:")) {
      const rwKey = node.featureId.slice(
        "ranged-weapon:".length,
      ) as SandboxDraft["rangedWeapon"];
      if (rwKey in RANGED_WEAPON_CATALOG) {
        next.rangedWeapon = rwKey;
      }
    } else if (node.featureId.startsWith("ranged-preset:")) {
      const key = node.featureId.slice(
        "ranged-preset:".length,
      ) as RangedPresetKey;
      if (key in RANGED_MODIFIER_PRESETS) {
        next.rangedKeys.push(key);
      }
    } else if (node.featureId.startsWith("proj-behavior:")) {
      const pKey = node.featureId.slice(
        "proj-behavior:".length,
      ) as ExtendedProjectileBehaviorKind;
      if (pKey in PROJECTILE_BEHAVIOR_CATALOG) {
        next.projectileBehaviorKeys.push(pKey);
      }
    } else if (node.featureId.startsWith("melee-weapon:")) {
      const wKey = node.featureId.slice(
        "melee-weapon:".length,
      ) as SandboxDraft["meleeWeapon"];
      if (wKey in MELEE_WEAPON_CATALOG) {
        next.meleeWeapon = wKey;
      }
    } else if (node.featureId.startsWith("melee-preset:")) {
      const mKey = node.featureId.slice(
        "melee-preset:".length,
      ) as MeleePresetKey;
      if (mKey in MELEE_MODIFIER_PRESETS) {
        next.meleeKeys.push(mKey);
      }
    } else if (node.featureId.startsWith("melee-behavior:")) {
      const bKey = node.featureId.slice(
        "melee-behavior:".length,
      ) as ExtendedMeleeBehaviorKind;
      if (bKey in MELEE_BEHAVIOR_CATALOG) {
        next.meleeBehaviorKeys.push(bKey);
      }
    } else if (node.featureId.startsWith("movement:")) {
      const mvKey = node.featureId.slice(
        "movement:".length,
      ) as MovementMechanicKind;
      if (mvKey in MOVEMENT_MECHANIC_CATALOG) {
        next.movementMechanicKeys.push(mvKey);
      }
    } else if (node.featureId.startsWith("spatial:")) {
      const spKey = node.featureId.slice(
        "spatial:".length,
      ) as SpatialEntityKind;
      if (spKey in SPATIAL_ENTITY_CATALOG) {
        next.constructEntityKeys.push(spKey);
        if (
          spKey === "elemental-field" &&
          typeof node.params.fieldElement === "string"
        ) {
          next.constructFieldElement = node.params
            .fieldElement as ComboFieldElement;
        }
      }
    } else if (node.featureId.startsWith("resource:")) {
      const rKey = node.featureId.slice(
        "resource:".length,
      ) as ResourceMechanicKind;
      if (rKey in RESOURCE_MECHANIC_CATALOG) {
        next.resourceKeys.push(rKey);
      }
    } else if (node.featureId.startsWith("companion-relation:")) {
      const cKey = node.featureId.slice(
        "companion-relation:".length,
      ) as CompanionRelationKind;
      if (cKey in COMPANION_RELATION_CATALOG) {
        next.companionRelationKeys.push(cKey);
      }
    } else if (node.featureId.startsWith("status:")) {
      const sKey = node.featureId.slice("status:".length) as ExtendedStatusId;
      if (sKey in STATUS_CATALOG) {
        if (recipe.delivery === "projectile") {
          next.rangedImpactStatuses.push(sKey);
        } else if (recipe.delivery === "beam") {
          next.beamImpactStatuses.push(sKey);
        } else if (recipe.delivery === "area") {
          next.areaImpactStatuses.push(sKey);
        } else if (node.nodeId.startsWith("node-melee-ext-status-")) {
          next.meleeImpactStatuses.push(sKey);
        } else if (
          sKey === "burn" ||
          sKey === "chill" ||
          sKey === "bleed" ||
          sKey === "poison" ||
          sKey === "confusion" ||
          sKey === "stun"
        ) {
          next.sharedStatus = sKey;
        } else {
          next.meleeImpactStatuses.push(sKey);
        }
      }
    }
  }

  return next;
}

/**
 * Extracts a validated `ComboWeaponConfig` from a `PowerRecipe` tagged `"combo-weapon"`.
 * Falls back cleanly to `createDefaultComboWeaponConfig()` for missing or invalid params.
 * @param recipe - Recipe carrying `node-combo-config` params
 * @returns Parsed `ComboWeaponConfig`
 */
export function parseComboWeaponConfigFromRecipe(
  recipe: PowerRecipe,
): ComboWeaponConfig {
  const defaults = createDefaultComboWeaponConfig();
  const cfgNode = recipe.nodes.find((n) => n.nodeId === "node-combo-config");
  if (!cfgNode) return defaults;

  const rawMode = cfgNode.params.comboMode;
  const mode: ComboWeaponMode =
    rawMode === "chain" || rawMode === "chaos" ? rawMode : defaults.mode;

  const rawPool = cfgNode.params.comboPool;
  const pool: ComboWeaponPool =
    rawPool === "all" || rawPool === "melee" || rawPool === "ranged"
      ? rawPool
      : defaults.pool;

  const rawCount = cfgNode.params.comboStepCount;
  const stepCount =
    typeof rawCount === "number" && Number.isFinite(rawCount)
      ? Math.min(
          COMBO_MAX_STEPS,
          Math.max(COMBO_MIN_STEPS, Math.round(rawCount)),
        )
      : defaults.stepCount;

  const rawDelay = cfgNode.params.comboStepDelaySeconds;
  const stepDelaySeconds =
    typeof rawDelay === "number" && Number.isFinite(rawDelay)
      ? Math.min(
          COMBO_MAX_DELAY_SECONDS,
          Math.max(COMBO_MIN_DELAY_SECONDS, rawDelay),
        )
      : defaults.stepDelaySeconds;

  const rawOverlay = cfgNode.params.comboMovementOverlay;
  let movementOverlay: ComboMovementOverlay = defaults.movementOverlay;
  if (
    rawOverlay === "none" ||
    rawOverlay === "per-step" ||
    rawOverlay === "random-melee" ||
    (typeof rawOverlay === "string" && rawOverlay in MELEE_WEAPON_CATALOG)
  ) {
    movementOverlay = rawOverlay as ComboMovementOverlay;
  }

  const rawSteps = cfgNode.params.comboSteps;
  const steps =
    typeof rawSteps === "string" ? decodeComboSteps(rawSteps) : defaults.steps;

  return {
    mode,
    movementOverlay,
    pool,
    stepCount,
    stepDelaySeconds,
    steps,
  };
}

/**
 * Compiles a `PowerRecipe` into effective combat stats in documented order:
 * 1. Base character stats (`gameplay.stats`)
 * 2. Delivery / weapon defaults
 * 3. Equipped gear modifiers (`gameplay.rangedModifiers`, `gameplay.meleeModifiers`, `gameplay.passives`)
 * 4. Character affinity (`ember` / `frost`)
 * 5. Ordered `recipe.nodes` via registered `compileStep`s
 *
 * @param recipe - Authored `PowerRecipe`
 * @param gameplay - Current character stat & gear context
 * @param registry - Optional feature registry (defaults to canonical registry)
 * @returns Effective `CompiledPowerStats`
 */
export function compilePowerRecipe(
  recipe: PowerRecipe,
  gameplay: Pick<
    GameplayState,
    "affinityPath" | "meleeModifiers" | "passives" | "rangedModifiers" | "stats"
  >,
  registry: PowerNodeRegistry = createDefaultPowerRegistry(),
): CompiledPowerStats {
  const baseDamage = Math.max(1, gameplay.stats.attackDamage);

  // Step 2 + 3: Delivery defaults + Gear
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
  for (const p of gameplay.passives) {
    if (p.effect.kind === "crit-chance") {
      passiveCritBonus += p.effect.bonusChance;
    } else if (p.effect.kind === "crit-damage") {
      passiveCritMultBonus += p.effect.bonusMultiplier;
    }
  }

  // Step 4: Affinity bonus
  const affinityFlatBonus =
    gameplay.affinityPath === "frost" ? gameplay.stats.frostBonusDamage : 0;

  const walked = collectRecipeNodesRecursive(recipe.nodes);
  const resourceModifiers = extractResourceConfigFromRecipe(recipe);

  let stats: CompiledPowerStats = {
    baseDamage,
    companionRelationNodes: [],
    companionRelations: [],
    cooldownLoopIds: [],
    cooldownSeconds: recipe.costs.cooldownSeconds,
    critChance: Math.min(1, meleeSpec.critChance + passiveCritBonus),
    critMultiplier: meleeSpec.critMultiplier + passiveCritMultBonus,
    delivery: recipe.delivery,
    effectiveRange:
      recipe.delivery === "melee"
        ? BASIC_ATTACK_RANGE * meleeSpec.rangeMultiplier
        : rangedSpec.maxRange,
    manaCost: recipe.costs.manaCost,
    maxCharges: recipe.costs.maxCharges,
    meleeBehaviors: [],
    modifiedDamage:
      recipe.delivery === "melee"
        ? Math.max(
            1,
            Math.round(
              baseDamage * meleeSpec.damageMultiplier +
                meleeSpec.flatDamageBonus +
                affinityFlatBonus,
            ),
          )
        : Math.max(1, Math.round(baseDamage * 0.85 + affinityFlatBonus)),
    movementMechanicNodes: [],
    movementMechanics: [],
    orderedImpactStatuses: [],
    orderedImpactStatusSpecs: [],
    projectileBehaviors: [],
    projectileSpeed: rangedSpec.speed,
    providesTags: [],
    radius: recipe.geometry.radius,
    recipeId: recipe.id,
    resourceMechanics: [],
    resourceModifiers:
      Object.keys(resourceModifiers).length > 0 ? resourceModifiers : undefined,
    shotCount: recipe.geometry.count,
    source: recipe.source,
    spatialEntities: [],
    spatialEntityConfigs: [],
    triggerRules: [],
  };

  // Step 5: Ordered recipe nodes (including nested children up to POWER_MAX_NODE_DEPTH)
  let triggerDepth: number | undefined;
  for (const { depth, node } of walked.entries) {
    if (depth > 3) continue;
    if (triggerDepth !== undefined && depth > triggerDepth) continue;
    triggerDepth = node.featureId.startsWith("trigger:") ? depth : undefined;
    const desc = registry.nodes.get(node.featureId);
    if (desc?.compileStep) {
      stats = desc.compileStep(stats, node);
    }
    if (
      recipe.delivery === "defense" &&
      node.featureId.startsWith("catalog-ability:")
    ) {
      const mode = defenseSelection(node.featureId);
      if (mode)
        stats = {
          ...stats,
          cooldownSeconds: recipe.costs.cooldownSeconds,
          defenseMode: mode,
          manaCost: recipe.costs.manaCost,
        };
    }
    if (node.featureId.startsWith("status:")) {
      const statusId = node.featureId.slice(
        "status:".length,
      ) as ExtendedStatusId;
      if (statusId in STATUS_CATALOG) {
        stats = {
          ...stats,
          orderedImpactStatusSpecs: [
            ...(stats.orderedImpactStatusSpecs ?? []),
            extractStatusSpecFromNode(node, statusId),
          ],
        };
      }
    } else if (node.featureId.startsWith("spatial:")) {
      const kind = node.featureId.slice(
        "spatial:".length,
      ) as CompiledPowerStats["spatialEntities"][number];
      stats = {
        ...stats,
        spatialEntityConfigs: [
          ...(stats.spatialEntityConfigs ?? []),
          { kind, node },
        ],
      };
    } else if (node.featureId.startsWith("movement:")) {
      const kind = node.featureId.slice(
        "movement:".length,
      ) as CompiledPowerStats["movementMechanics"][number];
      stats = {
        ...stats,
        movementMechanicNodes: [
          ...(stats.movementMechanicNodes ?? []),
          { kind, node },
        ],
      };
    } else if (node.featureId.startsWith("companion-relation:")) {
      const kind = node.featureId.slice(
        "companion-relation:".length,
      ) as CompiledPowerStats["companionRelations"][number];
      stats = {
        ...stats,
        companionRelationNodes: [
          ...(stats.companionRelationNodes ?? []),
          { kind, node },
        ],
      };
    } else if (node.featureId.startsWith("cooldown-loop:")) {
      const id = node.featureId.slice("cooldown-loop:".length);
      stats = {
        ...stats,
        cooldownLoopIds: [...(stats.cooldownLoopIds ?? []), id],
      };
    } else if (node.featureId.startsWith("aura:")) {
      stats = {
        ...stats,
        auraId: node.featureId.slice("aura:".length),
      };
    } else if (node.featureId.startsWith("companion-archetype:")) {
      stats = {
        ...stats,
        companionArchetypeId: node.featureId.slice(
          "companion-archetype:".length,
        ),
      };
    } else if (node.featureId.startsWith("mark:")) {
      stats = {
        ...stats,
        areaEffectKind: node.featureId.slice("mark:".length),
      };
    }
    if (
      recipe.delivery === "defense" &&
      typeof node.params.defenseMode === "string"
    ) {
      stats = {
        ...stats,
        defenseMode: node.params.defenseMode,
      };
    }
  }

  if (recipe.tags.includes("override:range") && recipe.geometry.range > 0) {
    stats = { ...stats, effectiveRange: recipe.geometry.range };
  }
  if (recipe.tags.includes("override:count") && recipe.geometry.count > 0) {
    stats = {
      ...stats,
      shotCount: Math.max(1, Math.round(recipe.geometry.count)),
    };
  }

  stats = {
    ...stats,
    cooldownSeconds: computeScaledCooldownSeconds(
      stats.cooldownSeconds,
      gameplay.stats,
    ),
  };

  return stats;
}

/**
 * Validates compatibility, unmet prerequisites, incompatibilities, recursive
 * `node.children` depth/cycles, cost sanity, trigger rule cycles, and reaction
 * synergies across a `PowerRecipe`.
 *
 * @param recipe - Candidate `PowerRecipe`
 * @param registry - Optional feature registry
 * @param gear - Optional equipped gear context
 * @returns Ordered `CompatibilityDiagnostic` list
 */
export function validateRecipeCompatibility(
  recipe: PowerRecipe,
  registry: PowerNodeRegistry = createDefaultPowerRegistry(),
  gear?: ValidationGearContext,
): CompatibilityDiagnostic[] {
  return validateRecipeDeep(recipe, registry, gear);
}

/**
 * Inserts a missing prerequisite feature (e.g. `melee-behavior:launch` before
 * `melee-behavior:ground-bounce`) via a 1-click safe auto-fix.
 *
 * @param recipe - Recipe missing a prerequisite
 * @param autoFixFeatureId - Canonical feature ID to prepend/insert
 * @returns Updated `PowerRecipe`
 */
export function applyCompatibilityAutoFix(
  recipe: PowerRecipe,
  autoFixFeatureId: string,
): PowerRecipe {
  if (recipe.nodes.some((n) => n.featureId === autoFixFeatureId)) {
    return recipe;
  }
  if (autoFixFeatureId.startsWith("melee-behavior:")) {
    const bKey = autoFixFeatureId.slice(
      "melee-behavior:".length,
    ) as ExtendedMeleeBehaviorKind;
    const meta = MELEE_BEHAVIOR_CATALOG[bKey];
    if (!meta) return recipe;
    const params: Record<string, boolean | number | string> = {};
    for (const [pk, pv] of Object.entries(meta.defaultBehavior)) {
      if (
        pk !== "kind" &&
        (typeof pv === "number" ||
          typeof pv === "boolean" ||
          typeof pv === "string")
      ) {
        params[pk] = pv;
      }
    }
    const inserted: PowerEffectNode = {
      category: "behavior",
      featureId: autoFixFeatureId,
      nodeId: `node-autofix-${bKey}`,
      originMode: "impact-point",
      params,
      targetMode: "hit-target",
      timing: "on-hit",
    };
    return {
      ...recipe,
      nodes: [inserted, ...recipe.nodes],
    };
  }
  return recipe;
}
