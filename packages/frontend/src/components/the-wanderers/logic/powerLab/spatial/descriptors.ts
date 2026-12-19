import {
  type ComboActionKind,
  type ComboFieldElement,
  FIELD_COMBO_MATRIX,
  SPATIAL_ENTITY_CATALOG,
  type SpatialEntityKind,
} from "../../spatialFields";
import type { ExtendedStatusId } from "../../statusReactions";
import {
  POWER_RECIPE_SCHEMA_VERSION,
  type PowerCompatibilityRule,
  type PowerNodeDescriptor,
  type PowerParameterSpec,
  type PowerRecipe,
} from "../types";
import { executeFieldComboOutcome } from "./combos";

const ALL_COMBO_ELEMENTS: readonly ComboFieldElement[] = [
  "fire",
  "frost",
  "gravity",
  "healing",
  "lightning",
  "poison",
  "shadow",
];

const STATUS_ID_SET = new Set<ExtendedStatusId>([
  "burn",
  "chill",
  "freeze",
  "poison",
  "shock",
]);

function buildSpatialParameters(kind: SpatialEntityKind): PowerParameterSpec[] {
  const meta = SPATIAL_ENTITY_CATALOG[kind];
  const params: PowerParameterSpec[] = [
    {
      defaultValue: meta.defaultRadius,
      explanation: "Active radius or half-length of the spatial construct.",
      key: "radius",
      kind: "number",
      label: "Radius",
      max: 8,
      min: 0.5,
      step: 0.2,
      unit: "u",
    },
    {
      defaultValue: meta.defaultDuration,
      explanation: "Active lifetime in seconds before expiry.",
      key: "durationSeconds",
      kind: "number",
      label: "Duration",
      max: 15,
      min: 0.5,
      step: 0.5,
      unit: "s",
    },
  ];

  if (kind === "elemental-field") {
    params.push({
      defaultValue: "fire",
      explanation: "Element determining the 7x3 field combo outcome.",
      key: "fieldElement",
      kind: "enum",
      label: "Element",
      options: ALL_COMBO_ELEMENTS,
    });
  }
  if (kind === "amplification-field") {
    params.push({
      defaultValue: 1.35,
      explanation: "Damage multiplier applied once when a shot enters.",
      key: "amplificationMultiplier",
      kind: "number",
      label: "Damage Mult",
      max: 3,
      min: 1.05,
      step: 0.05,
      unit: "x",
    });
  }
  if (kind === "time-bubble") {
    params.push({
      defaultValue: 0.35,
      explanation: "Speed factor applied to enemy movement and shots inside.",
      key: "slowFactor",
      kind: "number",
      label: "Slow Factor",
      max: 0.9,
      min: 0.1,
      step: 0.05,
      unit: "x",
    });
  }
  if (kind === "portal-pair") {
    params.push({
      defaultValue: 0.5,
      explanation: "Per-entity cooldown preventing infinite teleport loops.",
      key: "portalCooldownSeconds",
      kind: "number",
      label: "Warp Cooldown",
      max: 3,
      min: 0.15,
      step: 0.05,
      unit: "s",
    });
  }
  if (kind === "totem" || kind === "turret" || kind === "sanctuary") {
    params.push({
      defaultValue: 0.8,
      explanation: "Interval between periodic pulses or shots.",
      key: "tickIntervalSeconds",
      kind: "number",
      label: "Pulse Interval",
      max: 4,
      min: 0.2,
      step: 0.1,
      unit: "s",
    });
  }
  if (kind === "decoy") {
    params.push({
      defaultValue: 5.5,
      explanation: "Distance within which enemies redirect aggro to the decoy.",
      key: "tauntRadius",
      kind: "number",
      label: "Taunt Radius",
      max: 12,
      min: 2,
      step: 0.5,
      unit: "u",
    });
  }

  return params;
}

function buildSpatialCompatibility(
  kind: SpatialEntityKind,
): PowerCompatibilityRule {
  switch (kind) {
    case "black-hole":
      return {
        situationalNote:
          "Absorbs incoming projectiles and detonates once on expiry scaling with absorbed count.",
        synergyWith: ["spatial:gravity-well", "spatial:amplification-field"],
      };
    case "elemental-field":
      return {
        synergyWith: [
          "field-combo:fire:projectile",
          "field-combo:lightning:projectile",
          "field-combo:frost:melee",
        ],
      };
    case "portal-pair":
      return {
        situationalNote:
          "Enforces a per-entity cooldown guard so teleported actors/shots do not ping-pong.",
      };
    case "reflective-wall":
      return {
        situationalNote:
          "Reflects incoming projectiles along the wall normal using swept segment crossing.",
      };
    case "temporary-wall":
      return {
        situationalNote:
          "Blocks enemy movement, projectiles, and beam line-of-sight.",
      };
    case "tripwire":
      return {
        situationalNote:
          "Uses swept segment crossing to catch fast projectiles jumping over the line in one tick.",
      };
    default:
      return {};
  }
}

function buildSpatialEntityDescriptors(): PowerNodeDescriptor[] {
  const descriptors: PowerNodeDescriptor[] = [];

  for (const [rawKind, meta] of Object.entries(SPATIAL_ENTITY_CATALOG)) {
    const kind = rawKind as SpatialEntityKind;
    descriptors.push({
      applicableSources: ["ability"],
      category: "spatial",
      compatibility: buildSpatialCompatibility(kind),
      compileStep: (stats, node) => {
        const radius =
          typeof node.params.radius === "number"
            ? Math.max(0.5, node.params.radius)
            : meta.defaultRadius;
        const fieldElement =
          kind === "elemental-field" &&
          typeof node.params.fieldElement === "string" &&
          ALL_COMBO_ELEMENTS.includes(
            node.params.fieldElement as ComboFieldElement,
          )
            ? (node.params.fieldElement as ComboFieldElement)
            : stats.spatialFieldElement;
        return {
          ...stats,
          providesTags: [...stats.providesTags, `spatial:${kind}`],
          radius: Math.max(stats.radius, radius),
          spatialEntities: [...stats.spatialEntities, kind],
          spatialFieldElement: fieldElement,
        };
      },
      explanation: meta.hint,
      id: `spatial:${kind}`,
      label: meta.label,
      parameters: buildSpatialParameters(kind),
      presentationCue: `spatial-${kind}`,
      providesTags: [`spatial:${kind}`],
      runtimeHandler: (ctx) => {
        const radius =
          typeof ctx.node.params.radius === "number"
            ? ctx.node.params.radius
            : meta.defaultRadius;
        const durationSeconds =
          typeof ctx.node.params.durationSeconds === "number"
            ? ctx.node.params.durationSeconds
            : meta.defaultDuration;
        return {
          emittedEvents: [
            {
              kind: "ability-cast",
              tags: [`spatial:${kind}`, ctx.castId],
              targetId: ctx.targetEnemyId ?? ctx.actorId,
            },
          ],
          spawnedCues: [
            {
              color: meta.color,
              durationSeconds,
              kind: "field-ring",
              label: meta.label,
              layer: "cast",
              origin: { ...ctx.origin },
              radius,
              remainingSeconds: durationSeconds,
            },
          ],
        };
      },
      status: "verified",
    });
  }

  return descriptors;
}

function buildFieldComboDescriptors(): PowerNodeDescriptor[] {
  const descriptors: PowerNodeDescriptor[] = [];

  for (const [rawElement, actions] of Object.entries(FIELD_COMBO_MATRIX)) {
    const element = rawElement as ComboFieldElement;
    for (const [rawAction, outcome] of Object.entries(actions)) {
      const action = rawAction as ComboActionKind;
      const synergyWith: string[] = ["spatial:elemental-field"];
      if (element === "lightning") synergyWith.push("status:wet");
      if (element === "frost") synergyWith.push("status:wet");

      descriptors.push({
        applicableSources: ["ability", "movement"],
        category: "spatial",
        compatibility: {
          synergyWith,
        },
        compileStep: (stats) => {
          const damageMult = 1 + (outcome.damageBonusRatio ?? 0);
          const nextStatuses =
            outcome.statusKind &&
            STATUS_ID_SET.has(outcome.statusKind as ExtendedStatusId)
              ? [
                  ...stats.orderedImpactStatuses,
                  outcome.statusKind as ExtendedStatusId,
                ]
              : stats.orderedImpactStatuses;
          return {
            ...stats,
            modifiedDamage: Math.round(stats.modifiedDamage * damageMult),
            orderedImpactStatuses: nextStatuses,
            providesTags: [
              ...stats.providesTags,
              `field-combo:${element}:${action}`,
            ],
            spatialFieldElement: element,
          };
        },
        explanation: outcome.effectSummary,
        id: `field-combo:${element}:${action}`,
        label: outcome.label,
        parameters: [],
        presentationCue: `combo-${element}-${action}`,
        providesTags: [`field-combo:${element}:${action}`],
        runtimeHandler: (ctx) => {
          const result = executeFieldComboOutcome(element, action, {
            actorId: ctx.actorId,
            baseDamage: ctx.compiled.modifiedDamage,
            direction: ctx.aim,
            position: ctx.origin,
          });
          const addedStatuses =
            result.appliedStatus &&
            STATUS_ID_SET.has(result.appliedStatus as ExtendedStatusId)
              ? [result.appliedStatus as ExtendedStatusId]
              : undefined;
          return {
            addedStatuses,
            bonusDamage:
              result.modifiedDamage > ctx.compiled.modifiedDamage
                ? result.modifiedDamage - ctx.compiled.modifiedDamage
                : undefined,
            damageMultiplier:
              result.damageBonusRatio > 0
                ? 1 + result.damageBonusRatio
                : undefined,
            emittedEvents: result.events.map((ev) => ({
              kind: ev.kind,
              tags: ev.tags,
              targetId: ev.targetId,
            })),
            spawnedCues: result.visualCues,
          };
        },
        status: "verified",
      });
    }
  }

  return descriptors;
}

/** All 37 verified B4-spatial descriptors (16 `spatial:*` + 21 `field-combo:*:*`). */
export const SPATIAL_NODE_DESCRIPTORS: readonly PowerNodeDescriptor[] = [
  ...buildSpatialEntityDescriptors(),
  ...buildFieldComboDescriptors(),
];

/** Sample B4 recipe demonstrating Black Hole absorption + Elemental Field combo. */
export const SAMPLE_SPATIAL_SINGULARITY_RECIPE: PowerRecipe = {
  activation: { mode: "active-press", slotHint: 2 },
  costs: { cooldownSeconds: 6, manaCost: 28, maxCharges: 1 },
  delivery: "area",
  description:
    "Deploys a Black Hole that absorbs incoming shots and triggers a single scaling burst on expiry, paired with a Fire Elemental Field.",
  geometry: { count: 1, pattern: "ring", radius: 3, range: 7.5 },
  id: "demo-spatial-black-hole",
  name: "Singularity Crucible",
  nodes: [
    {
      category: "spatial",
      duration: { kind: "seconds", seconds: 4 },
      featureId: "spatial:black-hole",
      nodeId: "n-bh",
      params: { durationSeconds: 4, radius: 3 },
      timing: "on-cast",
    },
    {
      category: "spatial",
      duration: { kind: "seconds", seconds: 6 },
      featureId: "spatial:elemental-field",
      nodeId: "n-fire-field",
      params: { durationSeconds: 6, fieldElement: "fire", radius: 2.8 },
      timing: "on-cast",
    },
    {
      category: "spatial",
      featureId: "field-combo:fire:projectile",
      nodeId: "n-fire-proj",
      params: {},
      timing: "on-hit",
    },
  ],
  presentation: {
    accentColor: "#6366f1",
    stageCues: ["cast", "travel", "hit", "dissipation"],
  },
  schemaVersion: POWER_RECIPE_SCHEMA_VERSION,
  source: "ability",
  tags: ["spatial", "b4", "black-hole", "field-combo"],
  targeting: { maxRange: 7.5, mode: "aim-direction" },
};
