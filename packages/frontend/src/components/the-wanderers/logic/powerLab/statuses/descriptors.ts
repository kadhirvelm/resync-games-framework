import {
  ELEMENTAL_REACTIONS,
  type ElementalReactionId,
  type ExtendedStatusId,
  STATUS_CATALOG,
} from "../../statusReactions";
import type {
  PowerNodeDescriptor,
  PowerNodeRuntimeContext,
  PowerNodeRuntimeDelta,
} from "../types";
import { ELEMENTAL_REACTION_SPECS } from "./reactions";

const STATUS_SYNERGIES: Partial<Record<ExtendedStatusId, readonly string[]>> = {
  bleed: ["status:fear", "reaction:panic"],
  burn: ["status:oiled", "status:poison", "status:chill", "status:root"],
  chill: ["status:wet", "status:burn", "reaction:freeze", "reaction:steam"],
  fear: ["status:bleed", "reaction:panic"],
  freeze: ["reaction:shatter"],
  gravity: ["reaction:singularity"],
  oiled: ["status:burn", "reaction:ignite"],
  petrified: ["reaction:demolition"],
  poison: ["status:burn", "reaction:combust"],
  root: ["status:burn", "reaction:wildfire"],
  shock: ["status:wet", "status:stun", "reaction:conduct", "reaction:overload"],
  stun: ["status:shock", "reaction:overload"],
  wet: ["status:shock", "status:chill", "reaction:conduct", "reaction:freeze"],
};

const REACTION_PREREQUISITES: Record<ElementalReactionId, readonly string[]> = {
  combust: ["status:poison", "status:burn"],
  conduct: ["status:wet", "status:shock"],
  demolition: ["status:petrified"],
  freeze: ["status:wet", "status:chill"],
  ignite: ["status:oiled", "status:burn"],
  overload: ["status:shock", "status:stun"],
  panic: ["status:bleed", "status:fear"],
  rupture: [
    "mark:ink-mark",
    "mark:ember-brand",
    "mark:frost-rune",
    "mark:bleed-mark",
    "mark:wound",
  ],
  shatter: ["status:freeze"],
  singularity: ["status:gravity"],
  steam: ["status:burn", "status:chill"],
  wildfire: ["status:root", "status:burn"],
};

/** Builds verified `PowerNodeDescriptor` entries for all 28 `status:*` IDs. */
export function buildStatusNodeDescriptors(): PowerNodeDescriptor[] {
  const descriptors: PowerNodeDescriptor[] = [];

  for (const [key, entry] of Object.entries(STATUS_CATALOG)) {
    const statusId = key as ExtendedStatusId;
    const providesTags = entry.isControl
      ? [`status:${statusId}`, "status-control"]
      : [`status:${statusId}`, `status-${entry.category}`];

    descriptors.push({
      applicableSources: ["ability", "aura", "companion", "item"],
      category: "status",
      compatibility: {
        synergyWith: STATUS_SYNERGIES[statusId],
      },
      compileStep: (stats) => ({
        ...stats,
        orderedImpactStatuses: [...stats.orderedImpactStatuses, statusId],
        providesTags: [...stats.providesTags, ...providesTags],
      }),
      explanation: entry.hint,
      id: `status:${statusId}`,
      label: entry.label,
      parameters: [
        {
          defaultValue: entry.defaultDurationSeconds,
          explanation: "How long the status remains active on the target.",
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
          explanation: "Potency, scaling factor, or damage per tick.",
          key: "magnitude",
          kind: "number",
          label: "Magnitude",
          max: 100,
          min: 0.1,
          step: 0.5,
        },
        ...(entry.maxStacks > 1
          ? [
              {
                defaultValue: 1,
                explanation: `Stacks applied per hit (cap ${entry.maxStacks}).`,
                key: "stacks",
                kind: "number" as const,
                label: "Stacks",
                max: entry.maxStacks,
                min: 1,
                step: 1,
              },
            ]
          : []),
      ],
      presentationCue: `status-badge-${statusId}`,
      providesTags,
      runtimeHandler: (
        ctx: PowerNodeRuntimeContext,
      ): PowerNodeRuntimeDelta => ({
        addedStatuses: [statusId],
        emittedEvents: [
          {
            kind: "status-applied",
            tags: [`status:${statusId}`],
            targetId: ctx.targetEnemyId,
          },
        ],
        spawnedCues: [
          {
            color: entry.color,
            durationSeconds: 0.55,
            kind: "status-badge",
            label: entry.label,
            layer: "status",
            origin: { ...ctx.origin },
            radius: 0.45,
            remainingSeconds: 0.55,
          },
        ],
      }),
      status: "verified",
    });
  }

  return descriptors;
}

/** Builds verified `PowerNodeDescriptor` entries for all 12 `reaction:*` IDs. */
export function buildReactionNodeDescriptors(): PowerNodeDescriptor[] {
  const descriptors: PowerNodeDescriptor[] = [];

  for (const rx of ELEMENTAL_REACTIONS) {
    const spec = ELEMENTAL_REACTION_SPECS[rx.id];
    const requiresAnyOf = REACTION_PREREQUISITES[rx.id];
    const providesTags = [`reaction:${rx.id}`, "reaction"];

    descriptors.push({
      applicableSources: ["ability", "item"],
      category: "status",
      compatibility: {
        requiresAnyOf,
        situationalNote: rx.requiresEvent
          ? `Requires '${rx.requiresEvent}' event while target meets prerequisite status.`
          : `Triggers when both ${rx.primary} and ${rx.secondary} coincide${rx.symmetric ? " (either order)." : "."}`,
        synergyWith: requiresAnyOf,
      },
      compileStep: (stats) => ({
        ...stats,
        providesTags: [...stats.providesTags, ...providesTags],
      }),
      explanation: rx.effectSummary,
      id: `reaction:${rx.id}`,
      label: rx.label,
      parameters: [
        ...(spec.splashRadius > 0
          ? [
              {
                defaultValue: spec.splashRadius,
                explanation: "Radius for secondary spread/chain/burst effects.",
                key: "splashRadius",
                kind: "number" as const,
                label: "Splash Radius",
                max: 8,
                min: 0.5,
                step: 0.25,
                unit: "u",
              },
            ]
          : []),
        ...(spec.baseBurstDamage > 0
          ? [
              {
                defaultValue: spec.baseBurstDamage,
                explanation: "Base burst damage contributed when triggered.",
                key: "baseBurstDamage",
                kind: "number" as const,
                label: "Burst Damage",
                max: 200,
                min: 1,
                step: 1,
              },
            ]
          : []),
      ],
      presentationCue: `reaction-${rx.id}`,
      providesTags,
      runtimeHandler: (
        ctx: PowerNodeRuntimeContext,
      ): PowerNodeRuntimeDelta => ({
        bonusDamage: spec.baseBurstDamage,
        damageMultiplier:
          spec.secondaryDamageRatio > 0
            ? 1 + spec.secondaryDamageRatio * 0.25
            : 1,
        emittedEvents: [
          {
            kind: "reaction-triggered",
            tags: [`reaction:${rx.id}`],
            targetId: ctx.targetEnemyId,
          },
        ],
        spawnedCues: [
          {
            color:
              rx.id === "conduct" || rx.id === "overload"
                ? "#facc15"
                : rx.id === "freeze" || rx.id === "shatter"
                  ? "#7dd3fc"
                  : "#f97316",
            durationSeconds: 0.45,
            kind: "reaction-pop",
            label: rx.label,
            layer: "hit",
            origin: { ...ctx.origin },
            radius: Math.max(0.9, spec.splashRadius),
            remainingSeconds: 0.45,
          },
        ],
      }),
      status: "verified",
    });
  }

  return descriptors;
}

/** Complete ordered list of all 40 verified B3 status & reaction descriptors. */
export const STATUS_AND_REACTION_DESCRIPTORS: readonly PowerNodeDescriptor[] = [
  ...buildStatusNodeDescriptors(),
  ...buildReactionNodeDescriptors(),
];
