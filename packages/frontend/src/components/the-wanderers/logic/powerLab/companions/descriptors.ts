import {
  COMPANION_RELATION_CATALOG,
  type CompanionRelationKind,
  DEFAULT_BREEDER_LIFETIME_SECONDS,
  DEFAULT_POSSESSION_DURATION_SECONDS,
  MAX_BREEDER_OFFSPRING_PER_PARENT,
  MAX_BREEDER_OFFSPRING_TOTAL,
} from "../../companionRelations";
import type {
  CompiledPowerStats,
  PowerCompatibilityRule,
  PowerEffectNode,
  PowerNodeDescriptor,
  PowerNodeRuntimeContext,
  PowerNodeRuntimeDelta,
  PowerParameterSpec,
} from "../types";

const RELATION_PARAMETERS: Record<
  CompanionRelationKind,
  readonly PowerParameterSpec[]
> = {
  bodyguard: [
    {
      defaultValue: 0.45,
      explanation:
        "Fraction of incoming player damage absorbed by the bodyguard.",
      key: "interceptRatio",
      kind: "number",
      label: "Intercept Ratio",
      max: 0.9,
      min: 0.1,
      step: 0.05,
    },
    {
      defaultValue: 6.5,
      explanation:
        "Maximum distance from player at which bodyguard intercepts.",
      key: "maxRange",
      kind: "number",
      label: "Intercept Range",
      max: 12,
      min: 1,
      step: 0.5,
      unit: "u",
    },
  ],
  breeder: [
    {
      defaultValue: MAX_BREEDER_OFFSPRING_PER_PARENT,
      explanation: "Maximum simultaneous mini-allies maintained by one parent.",
      key: "maxOffspringPerParent",
      kind: "number",
      label: "Per-Parent Cap",
      max: MAX_BREEDER_OFFSPRING_TOTAL,
      min: 1,
      step: 1,
    },
    {
      defaultValue: DEFAULT_BREEDER_LIFETIME_SECONDS,
      explanation: "Duration before a temporary mini-ally expires.",
      key: "lifetimeSeconds",
      kind: "number",
      label: "Offspring Lifetime",
      max: 20,
      min: 1,
      step: 0.5,
      unit: "s",
    },
    {
      defaultValue: 0.45,
      explanation: "Attack and HP scale relative to the breeder parent.",
      key: "statScale",
      kind: "number",
      label: "Stat Scale",
      max: 0.9,
      min: 0.25,
      step: 0.05,
    },
  ],
  carrier: [
    {
      defaultValue: 2.8,
      explanation: "Radius of the aura ring carried by the companion.",
      key: "radius",
      kind: "number",
      label: "Aura Radius",
      max: 7,
      min: 1,
      step: 0.2,
      unit: "u",
    },
    {
      defaultValue: 0.6,
      explanation: "Interval between aura damage/heal pulses.",
      key: "tickIntervalSeconds",
      kind: "number",
      label: "Tick Interval",
      max: 3,
      min: 0.2,
      step: 0.1,
      unit: "s",
    },
  ],
  command: [
    {
      defaultValue: "focus-target",
      explanation: "Whether command orders direct focus fire or movement.",
      key: "orderMode",
      kind: "enum",
      label: "Order Mode",
      options: ["focus-target", "move-to"],
    },
  ],
  echo: [
    {
      defaultValue: 0.35,
      explanation:
        "Delay before the copied non-recursive echo attack executes.",
      key: "delaySeconds",
      kind: "number",
      label: "Echo Delay",
      max: 2.5,
      min: 0.05,
      step: 0.05,
      unit: "s",
    },
    {
      defaultValue: 0.55,
      explanation: "Damage ratio applied to the snapshot base damage.",
      key: "damageRatio",
      kind: "number",
      label: "Damage Ratio",
      max: 1.5,
      min: 0.1,
      step: 0.05,
    },
  ],
  evolution: [
    {
      defaultValue: 5,
      explanation: "Kills or XP progress required to reach Stage 2.",
      key: "stage2Threshold",
      kind: "number",
      label: "Stage 2 Goal",
      max: 30,
      min: 1,
      step: 1,
    },
    {
      defaultValue: 15,
      explanation: "Kills or XP progress required to reach Stage 3.",
      key: "stage3Threshold",
      kind: "number",
      label: "Stage 3 Goal",
      max: 60,
      min: 2,
      step: 1,
    },
  ],
  fusion: [
    {
      defaultValue: 1.25,
      explanation: "Multiplier applied after summing merged companion stats.",
      key: "synergyBonus",
      kind: "number",
      label: "Synergy Bonus",
      max: 2,
      min: 1,
      step: 0.05,
    },
  ],
  link: [
    {
      defaultValue: 0.45,
      explanation:
        "Half-width of the damaging beam between player and companion.",
      key: "beamHalfWidth",
      kind: "number",
      label: "Beam Width",
      max: 1.5,
      min: 0.15,
      step: 0.05,
      unit: "u",
    },
    {
      defaultValue: 8,
      explanation: "Damage dealt to enemies crossing the beam each tick.",
      key: "damagePerTick",
      kind: "number",
      label: "Tick Damage",
      max: 60,
      min: 1,
      step: 1,
    },
  ],
  medic: [
    {
      defaultValue: 0.18,
      explanation: "Fraction of target max HP healed per medic pulse.",
      key: "healRatio",
      kind: "number",
      label: "Heal Ratio",
      max: 0.6,
      min: 0.05,
      step: 0.02,
    },
    {
      defaultValue: 6.5,
      explanation: "Maximum reach when selecting the lowest-HP living ally.",
      key: "range",
      kind: "number",
      label: "Heal Range",
      max: 12,
      min: 1.5,
      step: 0.5,
      unit: "u",
    },
  ],
  mimic: [
    {
      defaultValue: 0.65,
      explanation:
        "Damage ratio applied to copied non-recursive mimic actions.",
      key: "damageRatio",
      kind: "number",
      label: "Damage Ratio",
      max: 1.5,
      min: 0.1,
      step: 0.05,
    },
  ],
  "pack-tactics": [
    {
      defaultValue: 0.2,
      explanation:
        "Bonus damage ratio per additional living ally on the same target.",
      key: "bonusPerAlly",
      kind: "number",
      label: "Bonus / Ally",
      max: 0.75,
      min: 0.05,
      step: 0.05,
    },
  ],
  possession: [
    {
      defaultValue: DEFAULT_POSSESSION_DURATION_SECONDS,
      explanation: "Temporary enemy control duration before release.",
      key: "durationSeconds",
      kind: "number",
      label: "Duration",
      max: 12,
      min: 0.5,
      step: 0.5,
      unit: "s",
    },
  ],
  rebirth: [
    {
      defaultValue: 2.6,
      explanation: "Shockwave radius emitted when a downed companion revives.",
      key: "radius",
      kind: "number",
      label: "Burst Radius",
      max: 6,
      min: 1,
      step: 0.2,
      unit: "u",
    },
    {
      defaultValue: 0.2,
      explanation: "Ally heal ratio emitted on revival burst.",
      key: "allyHealRatio",
      kind: "number",
      label: "Ally Heal Ratio",
      max: 0.8,
      min: 0,
      step: 0.05,
    },
  ],
  sacrifice: [
    {
      defaultValue: 3.2,
      explanation: "Explosion radius when consuming a living companion.",
      key: "radius",
      kind: "number",
      label: "Burst Radius",
      max: 7,
      min: 1,
      step: 0.2,
      unit: "u",
    },
  ],
  scavenger: [
    {
      defaultValue: 5.5,
      explanation:
        "Pickup claim range; at most one companion claims each pickup ID per tick.",
      key: "range",
      kind: "number",
      label: "Claim Range",
      max: 12,
      min: 1,
      step: 0.5,
      unit: "u",
    },
  ],
};

const RELATION_COMPATIBILITY: Record<
  CompanionRelationKind,
  PowerCompatibilityRule
> = {
  bodyguard: {
    synergyWith: ["companion-relation:rebirth", "companion-relation:medic"],
  },
  breeder: {
    situationalNote:
      "Bounded to per-parent and pack-wide offspring caps; mini-allies cannot breed.",
    synergyWith: [
      "companion-relation:sacrifice",
      "companion-relation:pack-tactics",
    ],
  },
  carrier: {
    synergyWith: ["companion-relation:link", "companion-relation:bodyguard"],
  },
  command: {
    synergyWith: ["companion-relation:pack-tactics"],
  },
  echo: {
    situationalNote:
      "Copied casts are strictly non-recursive (depth 1) and retain snapshot owner/stats/statuses.",
    synergyWith: ["companion-relation:mimic"],
  },
  evolution: {
    synergyWith: ["companion-relation:fusion"],
  },
  fusion: {
    situationalNote:
      "Requires at least 2 living non-temporary companions; removes consumed member refs.",
    synergyWith: ["companion-relation:evolution"],
  },
  link: {
    situationalNote:
      "Beam expires automatically if either endpoint disappears or is downed.",
    synergyWith: ["companion-relation:carrier"],
  },
  medic: {
    synergyWith: ["companion-relation:bodyguard"],
  },
  mimic: {
    situationalNote:
      "Strictly non-recursive: copied companion actions cannot trigger another mimic or echo.",
    synergyWith: ["companion-relation:echo"],
  },
  "pack-tactics": {
    synergyWith: ["companion-relation:command", "companion-relation:breeder"],
  },
  possession: {
    situationalNote:
      "Bounded simultaneous possessions; obsolete references are removed if target dies or timer expires.",
  },
  rebirth: {
    synergyWith: ["companion-relation:bodyguard"],
  },
  sacrifice: {
    situationalNote:
      "Consumes a living companion and purges obsolete link/command/possession references.",
    synergyWith: ["companion-relation:breeder"],
  },
  scavenger: {
    situationalNote:
      "Simultaneous pickup claims resolve deterministically so at most one companion claims each pickup ID per tick.",
  },
};

const RELATION_CUE_MAP: Record<
  CompanionRelationKind,
  {
    color: string;
    kind:
      | "aftershock-ring"
      | "beam"
      | "conduct-arc"
      | "field-ring"
      | "reaction-pop"
      | "status-badge";
    layer: "cast" | "hit" | "status" | "travel";
  }
> = {
  bodyguard: { color: "#60a5fa", kind: "field-ring", layer: "status" },
  breeder: { color: "#84cc16", kind: "reaction-pop", layer: "cast" },
  carrier: { color: "#22d3ee", kind: "field-ring", layer: "travel" },
  command: { color: "#f59e0b", kind: "status-badge", layer: "status" },
  echo: { color: "#c084fc", kind: "conduct-arc", layer: "travel" },
  evolution: { color: "#fbbf24", kind: "aftershock-ring", layer: "cast" },
  fusion: { color: "#a855f7", kind: "aftershock-ring", layer: "cast" },
  link: { color: "#38bdf8", kind: "beam", layer: "travel" },
  medic: { color: "#4ade80", kind: "field-ring", layer: "status" },
  mimic: { color: "#e879f9", kind: "conduct-arc", layer: "cast" },
  "pack-tactics": { color: "#fb7185", kind: "status-badge", layer: "hit" },
  possession: { color: "#818cf8", kind: "beam", layer: "status" },
  rebirth: { color: "#f97316", kind: "aftershock-ring", layer: "hit" },
  sacrifice: { color: "#ef4444", kind: "aftershock-ring", layer: "hit" },
  scavenger: { color: "#fde047", kind: "status-badge", layer: "travel" },
};

const RELATION_KEYS: readonly CompanionRelationKind[] = [
  "bodyguard",
  "breeder",
  "carrier",
  "command",
  "echo",
  "evolution",
  "fusion",
  "link",
  "medic",
  "mimic",
  "pack-tactics",
  "possession",
  "rebirth",
  "sacrifice",
  "scavenger",
];

/** Builds a `compileStep` attaching `relation` cleanly without duplicates. */
function makeRelationCompileStep(relation: CompanionRelationKind) {
  return (
    stats: CompiledPowerStats,
    _node: PowerEffectNode,
  ): CompiledPowerStats => {
    const nextRelations = stats.companionRelations.includes(relation)
      ? stats.companionRelations
      : [...stats.companionRelations, relation];
    const tag = `companion-relation:${relation}`;
    const nextTags = stats.providesTags.includes(tag)
      ? stats.providesTags
      : [...stats.providesTags, tag];
    return {
      ...stats,
      companionRelations: nextRelations,
      providesTags: nextTags,
    };
  };
}

/** Builds a real `runtimeHandler` emitting visual cues and a `companion-action` event. */
function makeRelationRuntimeHandler(relation: CompanionRelationKind) {
  const cueMeta = RELATION_CUE_MAP[relation];
  const label = COMPANION_RELATION_CATALOG[relation].label;
  return (ctx: PowerNodeRuntimeContext): PowerNodeRuntimeDelta => ({
    emittedEvents: [
      {
        kind: "companion-action",
        tags: [`companion-relation:${relation}`],
        targetId: ctx.targetEnemyId,
      },
    ],
    spawnedCues: [
      {
        color: cueMeta.color,
        durationSeconds: 0.45,
        kind: cueMeta.kind,
        label,
        layer: cueMeta.layer,
        origin: { ...ctx.origin },
        radius: 1.8,
        remainingSeconds: 0.45,
        target:
          cueMeta.kind === "beam" || cueMeta.kind === "conduct-arc"
            ? {
                x: ctx.origin.x + ctx.aim.x * 2.5,
                y: ctx.origin.y + ctx.aim.y * 2.5,
              }
            : undefined,
      },
    ],
  });
}

/** Verified `PowerNodeDescriptor` catalog for all 15 `companion-relation:*` IDs. */
export const COMPANION_RELATION_DESCRIPTORS: readonly PowerNodeDescriptor[] =
  RELATION_KEYS.map((relation) => {
    const meta = COMPANION_RELATION_CATALOG[relation];
    return {
      applicableSources: ["companion", "ability"],
      category: "companion",
      compatibility: RELATION_COMPATIBILITY[relation],
      compileStep: makeRelationCompileStep(relation),
      exampleRecipeId:
        relation === "mimic" || relation === "echo"
          ? "demo-companion-mimic-echo"
          : "demo-companion-pack-relations",
      explanation: meta.hint,
      id: `companion-relation:${relation}`,
      label: meta.label,
      parameters: RELATION_PARAMETERS[relation],
      presentationCue: `relation-${relation}`,
      providesTags: [`companion-relation:${relation}`],
      runtimeHandler: makeRelationRuntimeHandler(relation),
      status: "verified",
    };
  });
