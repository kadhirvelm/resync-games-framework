import {
  getTriggerEventFamily,
  TRIGGER_EVENT_FAMILIES,
  type TriggerEventKind,
  type TriggerOriginMode,
  type TriggerTargetMode,
} from "../../conditionalTriggers";
import { PASSIVE_CATALOG, type PassiveDefinition } from "../../passives";
import type {
  CompiledPowerStats,
  PowerEffectNode,
  PowerNodeDescriptor,
  PowerNodeRuntimeContext,
  PowerNodeRuntimeDelta,
} from "../types";

const ALL_TRIGGER_SOURCES = [
  "ability",
  "item",
  "companion",
  "movement",
  "aura",
  "character-passive",
] as const;

const TRIGGER_FAMILY_COLORS: Readonly<Record<string, string>> = {
  attack: "#f97316",
  companion: "#34d399",
  enemy: "#ef4444",
  environment: "#10b981",
  movement: "#38bdf8",
  player: "#facc15",
  projectile: "#60a5fa",
  team: "#a855f7",
  time: "#94a3b8",
};

function readNumberParam(
  node: PowerEffectNode,
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const val = node.params[key];
  if (typeof val !== "number" || !Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

function readBooleanParam(
  node: PowerEffectNode,
  key: string,
  fallback: boolean,
): boolean {
  const val = node.params[key];
  return typeof val === "boolean" ? val : fallback;
}

function readStringParam(
  node: PowerEffectNode,
  key: string,
  fallback: string,
): string {
  const val = node.params[key];
  return typeof val === "string" && val.trim().length > 0 ? val : fallback;
}

function createTriggerEventDescriptor(
  event: TriggerEventKind,
): PowerNodeDescriptor {
  const family = getTriggerEventFamily(event) ?? "attack";
  const color = TRIGGER_FAMILY_COLORS[family] ?? "#facc15";

  return {
    applicableSources: ALL_TRIGGER_SOURCES,
    category: "trigger",
    compatibility: {},
    compileStep: (stats: CompiledPowerStats, node: PowerEffectNode) => {
      const cooldownSeconds = readNumberParam(
        node,
        "cooldownSeconds",
        node.internalCooldownSeconds ?? 0.5,
        0,
        60,
      );
      const chance = readNumberParam(node, "chance", node.chance ?? 1, 0, 1);
      const canChain = readBooleanParam(
        node,
        "canChain",
        Boolean(node.canChain),
      );
      const effectId = readStringParam(
        node,
        "effectId",
        node.children?.[0]?.featureId ?? `${event}-proc`,
      );
      const originMode = readStringParam(
        node,
        "originMode",
        node.originMode ?? "caster",
      ) as TriggerOriginMode;
      const targetMode = readStringParam(
        node,
        "targetMode",
        node.targetMode ?? "hit-target",
      ) as TriggerTargetMode;

      return {
        ...stats,
        providesTags: [
          ...stats.providesTags,
          `trigger:${event}`,
          `trigger-family:${family}`,
        ],
        triggerRules: [
          ...stats.triggerRules,
          {
            canChain,
            chance,
            cooldownSeconds,
            effectId,
            effects: node.children?.map((child) => ({
              damageRatio: Number(child.params.damageRatio ?? 1),
              delaySeconds: Number(child.params.delaySeconds ?? 0),
              effectId: child.featureId,
              originMode: child.originMode,
              radius: Number(child.params.radius ?? 2),
              targetMode: child.targetMode,
            })),
            event,
            id: node.nodeId,
            originMode,
            predicate: node.predicate ?? { kind: "always" },
            sourceKind: stats.source,
            targetMode,
          },
        ],
      };
    },
    explanation: `Conditional ${family}-family trigger firing child effects on '${event}' with predicate, chance, cooldown, origin mode, and shared tick-budget guards.`,
    id: `trigger:${event}`,
    label: event,
    parameters: [
      {
        defaultValue: 1,
        explanation: "Trigger probability in [0, 1] evaluated with SeededRng.",
        key: "chance",
        kind: "number",
        label: "Chance",
        max: 1,
        min: 0,
        step: 0.05,
      },
      {
        defaultValue: 0.5,
        explanation: "Internal per-rule cooldown in seconds.",
        key: "cooldownSeconds",
        kind: "number",
        label: "Cooldown",
        max: 60,
        min: 0,
        step: 0.1,
        unit: "s",
      },
      {
        defaultValue: false,
        explanation:
          "Opt-in re-entry allowing events at depth > 0 to fire this rule.",
        key: "canChain",
        kind: "boolean",
        label: "Can Chain",
      },
      {
        defaultValue: "caster",
        explanation: "Where spawned child effects originate in world space.",
        key: "originMode",
        kind: "enum",
        label: "Origin",
        options: ["caster", "victim", "impact-point", "companion"],
      },
      {
        defaultValue: "hit-target",
        explanation: "Deterministic target selector for spawned child effects.",
        key: "targetMode",
        kind: "enum",
        label: "Target",
        options: [
          "self",
          "hit-target",
          "nearest-enemy",
          "enemies-in-radius",
          "allies-in-radius",
        ],
      },
    ],
    presentationCue: `trigger-${event}`,
    providesTags: [`trigger:${event}`, `trigger-family:${family}`],
    runtimeHandler: (ctx: PowerNodeRuntimeContext): PowerNodeRuntimeDelta => ({
      emittedEvents: [
        {
          kind: "trigger-fired",
          tags: [`event:${event}`, `trigger-family:${family}`],
          targetId: ctx.targetEnemyId,
        },
      ],
      spawnedCues: [
        {
          color,
          durationSeconds: 0.35,
          kind: "reaction-pop",
          label: event,
          layer: "hit",
          origin: { ...ctx.origin },
          radius: 0.85,
          remainingSeconds: 0.35,
        },
      ],
    }),
    status: "verified",
  };
}

function createPassiveNodeDescriptor(
  passive: PassiveDefinition,
): PowerNodeDescriptor {
  return {
    applicableSources: ["item", "character-passive", "ability", "companion"],
    category: "passive",
    compatibility: {},
    compileStep: (stats: CompiledPowerStats) => {
      const nextTags = [...stats.providesTags, `passive:${passive.id}`];
      switch (passive.effect.kind) {
        case "crit-chance":
          return {
            ...stats,
            critChance: Math.min(
              1,
              stats.critChance + passive.effect.bonusChance,
            ),
            providesTags: nextTags,
          };
        case "crit-damage":
          return {
            ...stats,
            critMultiplier:
              stats.critMultiplier + passive.effect.bonusMultiplier,
            providesTags: nextTags,
          };
        default:
          return { ...stats, providesTags: nextTags };
      }
    },
    explanation: `${passive.description} Evaluated cleanly across melee, ranged, area, and companion hits.`,
    id: `passive:${passive.id}`,
    label: passive.name,
    parameters: [],
    presentationCue: `passive-${passive.id}`,
    providesTags: [`passive:${passive.id}`],
    runtimeHandler: (ctx: PowerNodeRuntimeContext): PowerNodeRuntimeDelta => ({
      spawnedCues: [
        {
          color: passive.color,
          durationSeconds: 0.3,
          kind: "status-badge",
          label: passive.name,
          layer: "status",
          origin: { ...ctx.origin },
          radius: 0.55,
          remainingSeconds: 0.3,
        },
      ],
    }),
    status: "verified",
  };
}

/** Verified `PowerNodeDescriptor`s for all 47 `trigger:*` event IDs. */
export const TRIGGER_EVENT_DESCRIPTORS: readonly PowerNodeDescriptor[] =
  Object.values(TRIGGER_EVENT_FAMILIES)
    .flat()
    .map((ev) => createTriggerEventDescriptor(ev));

/** Verified upgraded `PowerNodeDescriptor`s for all 12 `passive:*` catalog IDs. */
export const PASSIVE_NODE_DESCRIPTORS: readonly PowerNodeDescriptor[] =
  Object.values(PASSIVE_CATALOG).map((passive) =>
    createPassiveNodeDescriptor(passive),
  );
