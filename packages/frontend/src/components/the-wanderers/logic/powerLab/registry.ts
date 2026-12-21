import { ABILITY_CATALOG, PASSIVE_TRIGGER_CATALOG } from "../abilities";
import { AURA_CATALOG } from "../auras";
import {
  BEAM_MODIFIER_PRESETS,
  BEAM_PRESET_LABELS,
  type BeamPresetKey,
} from "../beamSkills";
import { COMPANION_RELATION_CATALOG } from "../companionRelations";
import {
  COMPANION_ARCHETYPES,
  COMPANION_MODIFIER_PRESETS,
} from "../companions";
import type { TriggerEventKind } from "../conditionalTriggers";
import { COOLDOWN_LOOP_CATALOG } from "../cooldownLoops";
import type { EnemyMarkKind } from "../marks";
import {
  type ExtendedMeleeBehaviorKind,
  MELEE_BEHAVIOR_CATALOG,
} from "../meleeBehaviors";
import { MELEE_MODIFIER_PRESETS, MELEE_WEAPON_CATALOG } from "../meleeSkills";
import { MOVEMENT_MECHANIC_CATALOG } from "../movementMechanics";
import { PASSIVE_CATALOG } from "../passives";
import { PROJECTILE_BEHAVIOR_CATALOG } from "../projectileBehaviors";
import {
  RANGED_MODIFIER_PRESETS,
  RANGED_WEAPON_CATALOG,
} from "../rangedProjectiles";
import { RESOURCE_MECHANIC_CATALOG } from "../resourceMechanics";
import { FIELD_COMBO_MATRIX, SPATIAL_ENTITY_CATALOG } from "../spatialFields";
import {
  ELEMENTAL_REACTIONS,
  type ExtendedStatusId,
  STATUS_CATALOG,
} from "../statusReactions";
import { COMPANION_LANE_EXTENSION } from "./companions";
import { MELEE_LANE_EXTENSION } from "./melee";
import { MOVEMENT_LANE_EXTENSION } from "./movement";
import { PROJECTILE_LANE_EXTENSION } from "./projectiles";
import { RESOURCE_LANE_EXTENSION } from "./resources";
import { SPATIAL_LANE_EXTENSION } from "./spatial";
import { STATUS_LANE_EXTENSION } from "./statuses";
import { TRIGGER_LANE_EXTENSION } from "./triggers";
import type {
  CompiledPowerStats,
  PowerEffectNode,
  PowerNodeDescriptor,
  PowerNodeRuntimeDelta,
  PowerParameterSpec,
} from "./types";

/** Canonical list of all 5 enemy mark kinds for coverage & registry indexing. */
export const ALL_MARK_KINDS: readonly EnemyMarkKind[] = [
  "ink-mark",
  "ember-brand",
  "frost-rune",
  "bleed-mark",
  "wound",
];

/** Canonical list of all 47 conditional trigger events across 9 families. */
export const ALL_TRIGGER_EVENT_KINDS: readonly TriggerEventKind[] = [
  "on-combo-finisher",
  "on-first-hit",
  "on-full-charge",
  "on-nth-hit",
  "on-whiff",
  "on-proj-bounce",
  "on-proj-distance",
  "on-proj-expire",
  "on-proj-field-cross",
  "on-proj-impact",
  "on-proj-return",
  "on-proj-spawn",
  "on-enemy-interrupt",
  "on-enemy-kill",
  "on-enemy-wall-hit",
  "on-status-applied",
  "on-status-expired",
  "on-full-hp",
  "on-hurt",
  "on-low-hp",
  "on-mana-empty",
  "on-mana-full",
  "on-overheal",
  "on-shield-broken",
  "on-dash-end",
  "on-dash-start",
  "on-direction-change",
  "on-distance-traveled",
  "on-stand-still",
  "on-companion-attack",
  "on-companion-death",
  "on-companion-near",
  "on-companion-revive",
  "on-companion-summon",
  "on-ally-crit",
  "on-ally-downed",
  "on-ally-hit",
  "on-ally-revived",
  "on-coord-attack",
  "on-obstacle-break",
  "on-trail-cross",
  "on-water-touch",
  "on-zone-enter",
  "on-zone-exit",
  "on-idle-attack",
  "on-interval",
  "on-no-damage-taken",
];

const FIRST_SLICE_PLAYABLE_STATUSES = new Set<ExtendedStatusId>([
  "burn",
  "chill",
  "bleed",
  "poison",
  "confusion",
  "stun",
  "wet",
  "shock",
  "freeze",
]);

const FIRST_SLICE_PLAYABLE_MELEE_BEHAVIORS = new Set<ExtendedMeleeBehaviorKind>(
  ["launch", "ground-bounce", "aftershock"],
);

const FIRST_SLICE_PLAYABLE_REACTIONS = new Set<string>(["conduct", "freeze"]);

/** Coordinator-owned feature registry map keyed by canonical `featureId`. */
export interface PowerNodeRegistry {
  nodes: Map<string, PowerNodeDescriptor>;
}

/** Explicit error result when a node is unknown or lacks an executable handler. */
export type NodeValidationOutcome =
  | { descriptor: PowerNodeDescriptor; ok: true }
  | {
      code: "UNKNOWN_POWER_NODE" | "UNSUPPORTED_POWER_NODE";
      featureId: string;
      message: string;
      ok: false;
    };

function noopRuntimeDelta(): PowerNodeRuntimeDelta {
  return {};
}

function inferParametersFromDefaultObject(
  obj: Record<string, unknown>,
): PowerParameterSpec[] {
  const specs: PowerParameterSpec[] = [];
  for (const [key, val] of Object.entries(obj)) {
    if (key === "kind") continue;
    if (typeof val === "number") {
      specs.push({
        defaultValue: val,
        explanation: `Numeric tuning parameter (${key}).`,
        key,
        kind: "number",
        label: key,
        max: Math.max(10, val * 4),
        min: 0,
        step: val < 1 ? 0.05 : 0.25,
      });
    } else if (typeof val === "boolean") {
      specs.push({
        defaultValue: val,
        explanation: `Toggle ${key}.`,
        key,
        kind: "boolean",
        label: key,
      });
    } else if (typeof val === "string") {
      specs.push({
        defaultValue: val,
        explanation: `Mode selection (${key}).`,
        key,
        kind: "enum",
        label: key,
        options: [val],
      });
    }
  }
  return specs;
}

/**
 * Registers or replaces one feature node descriptor in a `PowerNodeRegistry`.
 * @param registry - Target registry
 * @param descriptor - Feature descriptor supplied by coordinator or Wave B lane
 */
export function registerPowerNode(
  registry: PowerNodeRegistry,
  descriptor: PowerNodeDescriptor,
): void {
  registry.nodes.set(descriptor.id, descriptor);
}

/**
 * Registers multiple feature node descriptors into a `PowerNodeRegistry`.
 * @param registry - Target registry
 * @param descriptors - Array of descriptors
 */
export function registerPowerNodes(
  registry: PowerNodeRegistry,
  descriptors: readonly PowerNodeDescriptor[],
): void {
  for (const descriptor of descriptors) {
    registry.nodes.set(descriptor.id, descriptor);
  }
}

/**
 * Looks up a registered `PowerNodeDescriptor` by its canonical `featureId`.
 * @param registry - Target registry
 * @param featureId - Canonical node feature identifier
 * @returns Matching descriptor or `undefined`
 */
export function getPowerNode(
  registry: PowerNodeRegistry,
  featureId: string,
): PowerNodeDescriptor | undefined {
  return registry.nodes.get(featureId);
}

/**
 * Validates that an `EffectNode` exists in the registry and is executable.
 * Unknown or reference-only nodes fail explicitly rather than silently succeeding.
 * @param registry - Active feature registry
 * @param node - Effect node to validate
 * @returns Descriptor on success, or explicit structured failure
 */
export function validateRegisteredNodeOrFail(
  registry: PowerNodeRegistry,
  node: Pick<PowerEffectNode, "featureId">,
): NodeValidationOutcome {
  const descriptor = registry.nodes.get(node.featureId);
  if (!descriptor) {
    return {
      code: "UNKNOWN_POWER_NODE",
      featureId: node.featureId,
      message: `Unknown power feature '${node.featureId}'.`,
      ok: false,
    };
  }
  if (
    descriptor.status === "reference" ||
    !descriptor.compileStep ||
    !descriptor.runtimeHandler
  ) {
    return {
      code: "UNSUPPORTED_POWER_NODE",
      featureId: node.featureId,
      message: `Feature '${descriptor.label}' (${node.featureId}) is registered as '${descriptor.status}' and has no active runtime handler yet.`,
      ok: false,
    };
  }
  return { descriptor, ok: true };
}

/**
 * Builds the canonical coordinator `PowerNodeRegistry` populated from live
 * catalog exports across all Wanderers power modules.
 * @returns Initialized `PowerNodeRegistry`
 */
export function createDefaultPowerRegistry(): PowerNodeRegistry {
  const registry: PowerNodeRegistry = { nodes: new Map() };

  // 1. Ranged modifier presets (12) — playable
  for (const [key, mod] of Object.entries(RANGED_MODIFIER_PRESETS)) {
    const id = `ranged-preset:${key}`;
    const incompatible: string[] = [];
    if (key === "boomerang") {
      incompatible.push("ranged-preset:recallBlade");
    }
    if (key === "recallBlade") {
      incompatible.push("ranged-preset:boomerang");
    }
    if (key === "orbitGuard") {
      incompatible.push(
        "ranged-preset:boomerang",
        "ranged-preset:homing",
        "ranged-preset:recallBlade",
        "ranged-preset:fastBolt",
        "ranged-preset:farRange",
        "ranged-preset:pierceTwo",
        "ranged-preset:chainLightning",
        "ranged-preset:splitShards",
      );
    }
    if (
      key === "coneTriple" ||
      key === "ringBurst" ||
      key === "staggeredBurst"
    ) {
      for (const peer of ["coneTriple", "ringBurst", "staggeredBurst"]) {
        if (peer !== key) incompatible.push(`ranged-preset:${peer}`);
      }
    }
    registerPowerNode(registry, {
      applicableSources: ["ability", "item"],
      category: "preset",
      compatibility: { incompatibleWith: incompatible },
      compileStep: (stats) => {
        let next = {
          ...stats,
          providesTags:
            mod.kind === "multi-shot"
              ? [...stats.providesTags, "multi-shot"]
              : stats.providesTags,
          shotCount: mod.kind === "multi-shot" ? mod.count : stats.shotCount,
        };
        if (mod.kind === "speed") {
          next = {
            ...next,
            projectileSpeed: next.projectileSpeed * mod.multiplier,
          };
        } else if (mod.kind === "range") {
          next = {
            ...next,
            effectiveRange: next.effectiveRange * mod.multiplier,
          };
        }
        return next;
      },
      explanation: `Ranged projectile modifier (${key}).`,
      id,
      label: key,
      parameters: [],
      presentationCue: "projectile-silhouette",
      providesTags: mod.kind === "multi-shot" ? ["multi-shot"] : [],
      runtimeHandler: noopRuntimeDelta,
      status: "playable",
    });
  }

  // 1b. Ranged weapons (14) — playable
  for (const [key, weapon] of Object.entries(RANGED_WEAPON_CATALOG)) {
    registerPowerNode(registry, {
      applicableSources: ["ability"],
      category: "weapon",
      compatibility: {},
      compileStep: (stats) => {
        const nextStatuses = [...stats.orderedImpactStatuses];
        const nextStatusSpecs = [...(stats.orderedImpactStatusSpecs ?? [])];
        if (weapon.defaultStatusEffect) {
          nextStatuses.push(weapon.defaultStatusEffect.kind);
          nextStatusSpecs.push({
            durationSeconds: weapon.defaultStatusEffect.durationSeconds,
            id: weapon.defaultStatusEffect.kind,
            magnitude: weapon.defaultStatusEffect.magnitude,
          });
        }
        const rawCooldown =
          weapon.cooldownMultiplier !== undefined
            ? stats.cooldownSeconds * weapon.cooldownMultiplier
            : stats.cooldownSeconds / Math.max(0.35, weapon.speedMultiplier);
        return {
          ...stats,
          cooldownSeconds: Math.max(0.14, Number(rawCooldown.toFixed(3))),
          critChance: Math.min(
            1,
            Math.max(0, stats.critChance + weapon.critChanceBonus),
          ),
          critMultiplier:
            stats.critMultiplier + (weapon.critMultiplierBonus ?? 0),
          effectiveRange: stats.effectiveRange * weapon.rangeMultiplier,
          modifiedDamage: Math.max(
            1,
            Math.round(stats.modifiedDamage * weapon.damageMultiplier),
          ),
          orderedImpactStatuses: nextStatuses,
          orderedImpactStatusSpecs: nextStatusSpecs,
          projectileBehaviors: weapon.defaultExtendedBehaviors?.length
            ? [...stats.projectileBehaviors, ...weapon.defaultExtendedBehaviors]
            : stats.projectileBehaviors,
          projectileSpeed: stats.projectileSpeed * weapon.speedMultiplier,
          providesTags: weapon.defaultMultiShot
            ? [...stats.providesTags, "multi-shot"]
            : stats.providesTags,
          radius: stats.radius * weapon.radiusMultiplier,
          shotCount: weapon.defaultMultiShot
            ? weapon.defaultMultiShot.count
            : stats.shotCount,
        };
      },
      explanation: weapon.description,
      id: `ranged-weapon:${key}`,
      label: weapon.label,
      parameters: [],
      presentationCue: `proj-weapon-${key}`,
      providesTags: weapon.defaultMultiShot ? ["multi-shot"] : [],
      runtimeHandler: noopRuntimeDelta,
      status: "playable",
    });
  }

  // 2. Melee weapons (13) — playable
  for (const [key, weapon] of Object.entries(MELEE_WEAPON_CATALOG)) {
    registerPowerNode(registry, {
      applicableSources: ["ability"],
      category: "weapon",
      compatibility: {},
      compileStep: (stats) => ({
        ...stats,
        cooldownSeconds: Math.max(
          0.18,
          Number(
            (
              stats.cooldownSeconds / Math.max(0.35, weapon.speedMultiplier)
            ).toFixed(3),
          ),
        ),
        critChance: Math.min(
          1,
          Math.max(0, stats.critChance + weapon.critChanceBonus),
        ),
        critMultiplier:
          stats.critMultiplier + (weapon.critMultiplierBonus ?? 0),
        effectiveRange: stats.effectiveRange * weapon.rangeMultiplier,
        modifiedDamage: Math.max(
          1,
          Math.round(stats.modifiedDamage * weapon.damageMultiplier),
        ),
        providesTags: weapon.defaultMultiStrike
          ? [...stats.providesTags, "multi-strike"]
          : stats.providesTags,
        shotCount: weapon.defaultMultiStrike
          ? weapon.defaultMultiStrike.count
          : stats.shotCount,
      }),
      explanation: weapon.description,
      id: `melee-weapon:${key}`,
      label: weapon.label,
      parameters: [],
      presentationCue: `slash-${key}`,
      providesTags: weapon.defaultMultiStrike ? ["multi-strike"] : [],
      runtimeHandler: noopRuntimeDelta,
      status: "playable",
    });
  }

  // 3. Melee modifier presets (10) — playable
  for (const [key, mod] of Object.entries(MELEE_MODIFIER_PRESETS)) {
    const incompatible = ["crossSlash", "daggerFlurry", "ringWhirlwind"]
      .filter(
        (peer) =>
          peer !== key &&
          ["crossSlash", "daggerFlurry", "ringWhirlwind"].includes(key),
      )
      .map((peer) => `melee-preset:${peer}`);
    if (key === "heavyKnockback") {
      incompatible.push("melee-behavior:pull");
    }
    registerPowerNode(registry, {
      applicableSources: ["ability", "item"],
      category: "preset",
      compatibility: { incompatibleWith: incompatible },
      compileStep: (stats) => {
        if (mod.kind === "power") {
          const mult = mod.damageMultiplier ?? 1;
          const flat = mod.flatBonus ?? 0;
          return {
            ...stats,
            modifiedDamage: Math.max(
              1,
              Math.round(stats.modifiedDamage * mult + flat),
            ),
          };
        }
        if (mod.kind === "crit") {
          return {
            ...stats,
            critChance: Math.min(
              1,
              Math.max(0, stats.critChance + mod.bonusChance),
            ),
            critMultiplier: stats.critMultiplier + (mod.bonusMultiplier ?? 0),
          };
        }
        if (mod.kind === "range") {
          return {
            ...stats,
            effectiveRange: stats.effectiveRange * mod.multiplier,
          };
        }
        if (mod.kind === "speed") {
          return {
            ...stats,
            cooldownSeconds: Math.max(
              0.15,
              stats.cooldownSeconds / Math.max(0.25, mod.multiplier),
            ),
          };
        }
        if (mod.kind === "multi-strike") {
          return {
            ...stats,
            providesTags: [...stats.providesTags, "multi-strike"],
            shotCount: Math.max(1, mod.count),
          };
        }
        if (mod.kind === "status") {
          return {
            ...stats,
            orderedImpactStatuses: [
              ...stats.orderedImpactStatuses,
              mod.effect.kind,
            ],
            orderedImpactStatusSpecs: [
              ...(stats.orderedImpactStatusSpecs ?? []),
              {
                durationSeconds: mod.effect.durationSeconds,
                id: mod.effect.kind,
                magnitude: mod.effect.magnitude,
              },
            ],
          };
        }
        return stats;
      },
      explanation: `Melee strike modifier (${key}).`,
      id: `melee-preset:${key}`,
      label: key,
      parameters: [],
      presentationCue: "melee-slash",
      runtimeHandler: noopRuntimeDelta,
      status: "playable",
    });
  }

  // 4. Extended projectile behaviors (14) — Wave B1 target
  for (const [key, entry] of Object.entries(PROJECTILE_BEHAVIOR_CATALOG)) {
    registerPowerNode(registry, {
      applicableSources: ["ability", "companion"],
      category: "behavior",
      compatibility: {
        incompatibleWith:
          key === "mine" ? ["proj-behavior:accelerating"] : undefined,
        requiresAnyOf:
          key === "converging"
            ? [
                "ranged-preset:coneTriple",
                "ranged-preset:ringBurst",
                "ranged-preset:staggeredBurst",
              ]
            : undefined,
        synergyWith:
          key === "sticky" ? ["proj-behavior:delayed-explosion"] : undefined,
      },
      explanation: entry.hint,
      id: `proj-behavior:${key}`,
      label: entry.label,
      parameters: inferParametersFromDefaultObject(
        entry.defaultBehavior as unknown as Record<string, unknown>,
      ),
      presentationCue: `proj-${key}`,
      status: "reference",
    });
  }

  // 5. Extended melee behaviors (14) — Launch, Ground Bounce, Aftershock playable in A1; rest Wave B2
  for (const [key, entry] of Object.entries(MELEE_BEHAVIOR_CATALOG)) {
    const typedKey = key as ExtendedMeleeBehaviorKind;
    const isPlayable = FIRST_SLICE_PLAYABLE_MELEE_BEHAVIORS.has(typedKey);
    registerPowerNode(registry, {
      applicableSources: ["ability"],
      category: "behavior",
      compatibility: {
        autoFixFeatureId:
          typedKey === "ground-bounce" ? "melee-behavior:launch" : undefined,
        reasonByTarget:
          typedKey === "ground-bounce"
            ? {
                "melee-behavior:launch":
                  "Ground Bounce requires Launch (or another airborne source) so hit enemies become airborne and trigger a landing shockwave.",
              }
            : undefined,
        requiresAnyOf:
          typedKey === "ground-bounce"
            ? ["melee-behavior:launch", "status:suspension"]
            : undefined,
        synergyWith:
          typedKey === "launch"
            ? ["melee-behavior:ground-bounce", "melee-behavior:aftershock"]
            : undefined,
      },
      compileStep: isPlayable
        ? (stats: CompiledPowerStats, node: PowerEffectNode) => {
            const def = entry.defaultBehavior;
            let behavior = def;
            if (typedKey === "launch") {
              behavior = {
                airDurationSeconds:
                  typeof node.params.airDurationSeconds === "number"
                    ? node.params.airDurationSeconds
                    : 0.75,
                kind: "launch",
                peakHeight:
                  typeof node.params.peakHeight === "number"
                    ? node.params.peakHeight
                    : 1.4,
              };
            } else if (typedKey === "ground-bounce") {
              behavior = {
                damageMultiplier:
                  typeof node.params.damageMultiplier === "number"
                    ? node.params.damageMultiplier
                    : 0.65,
                kind: "ground-bounce",
                radius:
                  typeof node.params.radius === "number"
                    ? node.params.radius
                    : 1.9,
              };
            } else if (typedKey === "aftershock") {
              behavior = {
                damageRatio:
                  typeof node.params.damageRatio === "number"
                    ? node.params.damageRatio
                    : 0.6,
                delaySeconds:
                  typeof node.params.delaySeconds === "number"
                    ? node.params.delaySeconds
                    : 0.45,
                kind: "aftershock",
                radius:
                  typeof node.params.radius === "number"
                    ? node.params.radius
                    : 1.8,
              };
            }
            return {
              ...stats,
              meleeBehaviors: [...stats.meleeBehaviors, behavior],
              providesTags:
                typedKey === "launch"
                  ? [...stats.providesTags, "airborne-source"]
                  : stats.providesTags,
            };
          }
        : undefined,
      explanation: entry.hint,
      id: `melee-behavior:${key}`,
      label: entry.label,
      parameters: inferParametersFromDefaultObject(
        entry.defaultBehavior as unknown as Record<string, unknown>,
      ),
      presentationCue: `melee-${key}`,
      providesTags: typedKey === "launch" ? ["airborne-source"] : undefined,
      runtimeHandler: isPlayable ? noopRuntimeDelta : undefined,
      status: isPlayable ? "verified" : "reference",
    });
  }

  // 6. Extended statuses (28) — First-slice + legacy playable in A1; rest Wave B3
  for (const [key, entry] of Object.entries(STATUS_CATALOG)) {
    const statusId = key as ExtendedStatusId;
    const isPlayable = FIRST_SLICE_PLAYABLE_STATUSES.has(statusId);
    const synergy: string[] = [];
    if (statusId === "wet") synergy.push("status:shock", "status:chill");
    if (statusId === "shock") synergy.push("status:wet", "status:stun");
    registerPowerNode(registry, {
      applicableSources: ["ability", "aura", "companion", "item"],
      category: "status",
      compatibility: { synergyWith: synergy },
      compileStep: isPlayable
        ? (stats) => ({
            ...stats,
            orderedImpactStatuses: [...stats.orderedImpactStatuses, statusId],
          })
        : undefined,
      explanation: entry.hint,
      id: `status:${key}`,
      label: entry.label,
      parameters: [
        {
          defaultValue: entry.defaultDurationSeconds,
          explanation: "How long the status lasts on the target.",
          key: "durationSeconds",
          kind: "number",
          label: "Duration",
          max: 12,
          min: 0.25,
          step: 0.25,
          unit: "s",
        },
        {
          defaultValue: entry.defaultMagnitude,
          explanation: "Potency or damage per tick.",
          key: "magnitude",
          kind: "number",
          label: "Magnitude",
          max: 100,
          min: 0.1,
          step: 0.5,
        },
      ],
      presentationCue: `status-badge-${key}`,
      runtimeHandler: isPlayable
        ? () => ({ addedStatuses: [statusId] })
        : undefined,
      status:
        statusId === "wet" || statusId === "shock"
          ? "verified"
          : isPlayable
            ? "playable"
            : "reference",
    });
  }

  // 7. Elemental reactions (12) — Conduct & Freeze verified/playable in A1; rest Wave B3
  for (const rx of ELEMENTAL_REACTIONS) {
    const isPlayable = FIRST_SLICE_PLAYABLE_REACTIONS.has(rx.id);
    registerPowerNode(registry, {
      applicableSources: ["ability", "item"],
      category: "status",
      compatibility: {},
      compileStep: isPlayable ? (stats) => stats : undefined,
      explanation: rx.effectSummary,
      id: `reaction:${rx.id}`,
      label: rx.label,
      parameters: [],
      presentationCue: `reaction-${rx.id}`,
      runtimeHandler: isPlayable ? noopRuntimeDelta : undefined,
      status:
        rx.id === "conduct"
          ? "verified"
          : isPlayable
            ? "playable"
            : "reference",
    });
  }

  // 8. Spatial entities (16) & 7x3 Field Combos (21) — Wave B4
  for (const [key, entry] of Object.entries(SPATIAL_ENTITY_CATALOG)) {
    registerPowerNode(registry, {
      applicableSources: ["ability"],
      category: "spatial",
      compatibility: {},
      explanation: entry.hint,
      id: `spatial:${key}`,
      label: entry.label,
      parameters: [
        {
          defaultValue: entry.defaultRadius,
          explanation: "Radius of the spatial construct.",
          key: "radius",
          kind: "number",
          label: "Radius",
          max: 8,
          min: 0.5,
          step: 0.2,
          unit: "u",
        },
        {
          defaultValue: entry.defaultDuration,
          explanation: "Active lifetime in seconds.",
          key: "durationSeconds",
          kind: "number",
          label: "Duration",
          max: 15,
          min: 1,
          step: 0.5,
          unit: "s",
        },
      ],
      presentationCue: `spatial-${key}`,
      status: "reference",
    });
  }

  for (const [el, actions] of Object.entries(FIELD_COMBO_MATRIX)) {
    for (const [act, outcome] of Object.entries(actions)) {
      registerPowerNode(registry, {
        applicableSources: ["ability", "movement"],
        category: "spatial",
        compatibility: {},
        explanation: outcome.effectSummary,
        id: `field-combo:${el}:${act}`,
        label: outcome.label,
        parameters: [],
        presentationCue: `combo-${el}-${act}`,
        status: "reference",
      });
    }
  }

  // 9. Movement mechanics (13) — Wave B5
  for (const [key, entry] of Object.entries(MOVEMENT_MECHANIC_CATALOG)) {
    registerPowerNode(registry, {
      applicableSources: ["ability", "movement"],
      category: "movement",
      compatibility: {},
      explanation: entry.hint,
      id: `movement:${key}`,
      label: entry.label,
      parameters: [],
      presentationCue: `move-${key}`,
      status: "reference",
    });
  }

  // 10. Resource mechanics (13) — Wave B6
  for (const [key, entry] of Object.entries(RESOURCE_MECHANIC_CATALOG)) {
    registerPowerNode(registry, {
      applicableSources: ["ability", "item", "character-passive"],
      category: "resource",
      compatibility: {
        situationalNote:
          key === "shield-conversion"
            ? "Spends active barrier from abilities, items, or allies."
            : undefined,
      },
      explanation: entry.hint,
      id: `resource:${key}`,
      label: entry.label,
      parameters: [],
      presentationCue: `resource-${key}`,
      status: "reference",
    });
  }

  // 11. Companion archetypes (4), presets (5), and relations (15) — Wave B7
  for (const [key, comp] of Object.entries(COMPANION_ARCHETYPES)) {
    registerPowerNode(registry, {
      applicableSources: ["companion", "ability"],
      category: "companion",
      compatibility: {},
      compileStep: (stats) => stats,
      explanation: `${comp.combatRole} companion (${comp.attackStyle}).`,
      id: `companion-archetype:${key}`,
      label: comp.name,
      parameters: [],
      presentationCue: `companion-${key}`,
      runtimeHandler: noopRuntimeDelta,
      status: "playable",
    });
  }

  for (const key of Object.keys(COMPANION_MODIFIER_PRESETS)) {
    registerPowerNode(registry, {
      applicableSources: ["companion", "item"],
      category: "companion",
      compatibility: {},
      compileStep: (stats) => stats,
      explanation: `Companion upgrade (${key}).`,
      id: `companion-mod:${key}`,
      label: key,
      parameters: [],
      presentationCue: "companion-buff",
      runtimeHandler: noopRuntimeDelta,
      status: "playable",
    });
  }

  for (const [key, entry] of Object.entries(COMPANION_RELATION_CATALOG)) {
    registerPowerNode(registry, {
      applicableSources: ["companion", "ability"],
      category: "companion",
      compatibility: {},
      explanation: entry.hint,
      id: `companion-relation:${key}`,
      label: entry.label,
      parameters: [],
      presentationCue: `relation-${key}`,
      status: "reference",
    });
  }

  // 12. Auras (4) — playable
  for (const [key, aura] of Object.entries(AURA_CATALOG)) {
    registerPowerNode(registry, {
      applicableSources: ["aura", "ability", "item"],
      category: "aura",
      compatibility: {},
      compileStep: (stats) => ({ ...stats, radius: aura.radius }),
      explanation: aura.description,
      id: `aura:${key}`,
      label: aura.name,
      parameters: [],
      presentationCue: `aura-${key}`,
      runtimeHandler: noopRuntimeDelta,
      status: "playable",
    });
  }

  // 13. Passives (12), legacy triggers (4), catalog abilities (19), cooldown loops (5), marks (5)
  for (const [key, passive] of Object.entries(PASSIVE_CATALOG)) {
    registerPowerNode(registry, {
      applicableSources: ["item", "character-passive"],
      category: "passive",
      compatibility: {},
      compileStep: (stats) => stats,
      explanation: passive.description,
      id: `passive:${key}`,
      label: passive.name,
      parameters: [],
      presentationCue: "passive-glow",
      runtimeHandler: noopRuntimeDelta,
      status: "partial",
    });
  }

  for (const [key, trig] of Object.entries(PASSIVE_TRIGGER_CATALOG)) {
    registerPowerNode(registry, {
      applicableSources: ["item"],
      category: "trigger",
      compatibility: {},
      compileStep: (stats) => stats,
      explanation: trig.description,
      id: `legacy-trigger:${key}`,
      label: trig.name,
      parameters: [],
      presentationCue: "trigger-flash",
      runtimeHandler: noopRuntimeDelta,
      status: "partial",
    });
  }

  for (const [key, ab] of Object.entries(ABILITY_CATALOG)) {
    registerPowerNode(registry, {
      applicableSources: ["ability"],
      category: "preset",
      compatibility: {},
      compileStep: (stats) => ({
        ...stats,
        cooldownSeconds: ab.cooldownSeconds,
        manaCost: ab.manaCost,
      }),
      explanation: ab.description,
      id: `catalog-ability:${key}`,
      label: ab.name,
      parameters: [],
      presentationCue: "catalog-ability",
      runtimeHandler: noopRuntimeDelta,
      status: "partial",
    });
  }

  for (const [key, loop] of Object.entries(COOLDOWN_LOOP_CATALOG)) {
    registerPowerNode(registry, {
      applicableSources: ["item", "ability"],
      category: "cooldown-loop",
      compatibility: {},
      compileStep: (stats) => stats,
      explanation: loop.description,
      id: `cooldown-loop:${key}`,
      label: loop.name,
      parameters: [],
      presentationCue: "cooldown-shimmer",
      runtimeHandler: noopRuntimeDelta,
      status: "partial",
    });
  }

  for (const markKind of ALL_MARK_KINDS) {
    registerPowerNode(registry, {
      applicableSources: ["ability"],
      category: "mark",
      compatibility: {},
      compileStep: (stats) => stats,
      explanation: `Applies stackable ${markKind} mark.`,
      id: `mark:${markKind}`,
      label: markKind,
      parameters: [],
      presentationCue: `mark-${markKind}`,
      runtimeHandler: noopRuntimeDelta,
      status: "playable",
    });
  }

  // 14. Conditional trigger events (47) — Wave B8
  for (const ev of ALL_TRIGGER_EVENT_KINDS) {
    registerPowerNode(registry, {
      applicableSources: [
        "ability",
        "item",
        "companion",
        "movement",
        "aura",
        "character-passive",
      ],
      category: "trigger",
      compatibility: {},
      explanation: `Fires conditional child effects on ${ev}.`,
      id: `trigger:${ev}`,
      label: ev,
      parameters: [],
      presentationCue: `trigger-${ev}`,
      status: "reference",
    });
  }

  // 15. Beam modifier presets (9) — Echoes of Mystralia Exae Aura foundations
  for (const [key, mod] of Object.entries(BEAM_MODIFIER_PRESETS) as Array<
    [BeamPresetKey, (typeof BEAM_MODIFIER_PRESETS)[BeamPresetKey]]
  >) {
    const meta = BEAM_PRESET_LABELS[key];
    registerPowerNode(registry, {
      applicableSources: ["ability"],
      category: "preset",
      compatibility: {},
      compileStep: (stats) => ({
        ...stats,
        beamModifiers: [...(stats.beamModifiers ?? []), mod],
        providesTags: [...stats.providesTags, `beam:${key}`],
      }),
      explanation: meta.hint,
      id: `beam-preset:${key}`,
      label: `Beam: ${meta.label}`,
      parameters: [],
      presentationCue: `beam-preset-${key}`,
      providesTags: [`beam:${key}`],
      runtimeHandler: noopRuntimeDelta,
      status: "playable",
    });
  }

  // Register all 8 integrated Wave B lane extensions in dependency order:
  // B8 (triggers/passives) -> B3 (statuses/reactions) -> B6 (resources/loops) ->
  // B5 (movement) -> B1 (projectiles) -> B2 (melee) -> B4 (spatial/combos) -> B7 (companions)
  registerPowerNodes(registry, TRIGGER_LANE_EXTENSION.descriptors);
  registerPowerNodes(registry, STATUS_LANE_EXTENSION.descriptors);
  registerPowerNodes(registry, RESOURCE_LANE_EXTENSION.descriptors);
  registerPowerNodes(registry, MOVEMENT_LANE_EXTENSION.descriptors);
  registerPowerNodes(registry, PROJECTILE_LANE_EXTENSION.descriptors);
  registerPowerNodes(registry, MELEE_LANE_EXTENSION.descriptors);
  registerPowerNodes(registry, SPATIAL_LANE_EXTENSION.descriptors);
  registerPowerNodes(registry, COMPANION_LANE_EXTENSION.descriptors);

  return registry;
}
