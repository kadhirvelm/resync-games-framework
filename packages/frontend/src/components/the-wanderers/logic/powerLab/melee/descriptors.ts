import {
  type ExtendedMeleeBehavior,
  type ExtendedMeleeBehaviorKind,
  MELEE_BEHAVIOR_CATALOG,
} from "../../meleeBehaviors";
import type {
  CompiledPowerStats,
  PowerEffectNode,
  PowerNodeDescriptor,
  PowerNodeRuntimeContext,
  PowerNodeRuntimeDelta,
  PowerParameterSpec,
} from "../types";

function readNumberParam(
  node: PowerEffectNode,
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = node.params[key];
  if (typeof raw !== "number" || !Number.isFinite(raw)) return fallback;
  return Math.min(max, Math.max(min, raw));
}

function readBooleanParam(
  node: PowerEffectNode,
  key: string,
  fallback: boolean,
): boolean {
  const raw = node.params[key];
  return typeof raw === "boolean" ? raw : fallback;
}

/**
 * Builds the concrete typed `ExtendedMeleeBehavior` payload from a recipe node
 * using safe bounded defaults matching `MELEE_BEHAVIOR_CATALOG`.
 */
export function buildMeleeBehaviorFromNode(
  kind: ExtendedMeleeBehaviorKind,
  node: PowerEffectNode,
): ExtendedMeleeBehavior {
  switch (kind) {
    case "pull":
      return {
        kind: "pull",
        pullDistance: readNumberParam(node, "pullDistance", 1.8, 0.25, 6),
      };
    case "launch":
      return {
        airDurationSeconds: readNumberParam(
          node,
          "airDurationSeconds",
          0.75,
          0.2,
          2.5,
        ),
        kind: "launch",
        peakHeight: readNumberParam(node, "peakHeight", 1.4, 0.4, 4),
      };
    case "ground-bounce":
      return {
        damageMultiplier: readNumberParam(
          node,
          "damageMultiplier",
          0.65,
          0.1,
          3,
        ),
        kind: "ground-bounce",
        radius: readNumberParam(node, "radius", 1.9, 0.5, 5),
      };
    case "collision-damage":
      return {
        collisionRadius: readNumberParam(
          node,
          "collisionRadius",
          0.85,
          0.3,
          2.5,
        ),
        damageMultiplier: readNumberParam(
          node,
          "damageMultiplier",
          0.75,
          0.1,
          3,
        ),
        kind: "collision-damage",
      };
    case "aftershock":
      return {
        damageRatio: readNumberParam(node, "damageRatio", 0.6, 0.1, 2.5),
        delaySeconds: readNumberParam(node, "delaySeconds", 0.45, 0.05, 3),
        kind: "aftershock",
        radius: readNumberParam(node, "radius", 1.8, 0.5, 5),
      };
    case "echo-strike":
      return {
        damageRatio: readNumberParam(node, "damageRatio", 0.55, 0.1, 2),
        delaySeconds: readNumberParam(node, "delaySeconds", 0.28, 0.05, 2),
        kind: "echo-strike",
        offsetDistance: readNumberParam(node, "offsetDistance", 0.5, 0, 3),
      };
    case "shockwave":
      return {
        damageRatio: readNumberParam(node, "damageRatio", 0.65, 0.1, 2.5),
        kind: "shockwave",
        maxRange: readNumberParam(node, "maxRange", 5.5, 1, 14),
        speed: readNumberParam(node, "speed", 10, 2, 24),
      };
    case "backstab":
      return {
        damageMultiplier: readNumberParam(node, "damageMultiplier", 1.65, 1, 4),
        kind: "backstab",
      };
    case "sweet-spot":
      return {
        damageMultiplier: readNumberParam(
          node,
          "damageMultiplier",
          1.4,
          1,
          3.5,
        ),
        kind: "sweet-spot",
        minReachRatio: readNumberParam(node, "minReachRatio", 0.68, 0.25, 0.95),
      };
    case "perfect-timing": {
      const start = readNumberParam(node, "windowStartRatio", 0.68, 0.1, 0.95);
      const end = Math.max(
        start,
        readNumberParam(node, "windowEndRatio", 0.88, 0.15, 1),
      );
      return {
        bonusCritChance: readNumberParam(node, "bonusCritChance", 0.5, 0, 1),
        damageMultiplier: readNumberParam(
          node,
          "damageMultiplier",
          1.45,
          1,
          3.5,
        ),
        kind: "perfect-timing",
        windowEndRatio: end,
        windowStartRatio: start,
      };
    }
    case "channeling":
      return {
        kind: "channeling",
        manaPerSecond: readNumberParam(node, "manaPerSecond", 14, 1, 60),
        tickIntervalSeconds: readNumberParam(
          node,
          "tickIntervalSeconds",
          0.22,
          0.08,
          1,
        ),
      };
    case "execution":
      return {
        damageMultiplier: readNumberParam(node, "damageMultiplier", 2.0, 1, 5),
        hpThreshold: readNumberParam(node, "hpThreshold", 0.25, 0.05, 0.75),
        instantKillNonBoss: readBooleanParam(node, "instantKillNonBoss", true),
        kind: "execution",
      };
    case "grab-and-throw":
      return {
        kind: "grab-and-throw",
        maxTargetHpRatio: readNumberParam(
          node,
          "maxTargetHpRatio",
          0.5,
          0.1,
          1,
        ),
        throwDamageRatio: readNumberParam(
          node,
          "throwDamageRatio",
          1.25,
          0.25,
          3.5,
        ),
        throwDistance: readNumberParam(node, "throwDistance", 4.5, 1, 10),
      };
    case "momentum":
      return {
        bonusPerSpeedUnit: readNumberParam(
          node,
          "bonusPerSpeedUnit",
          0.12,
          0.01,
          1,
        ),
        kind: "momentum",
        maxBonusRatio: readNumberParam(node, "maxBonusRatio", 0.85, 0.1, 3),
      };
  }
}

const MELEE_BEHAVIOR_PARAMETERS: Record<
  ExtendedMeleeBehaviorKind,
  readonly PowerParameterSpec[]
> = {
  aftershock: [
    {
      defaultValue: 0.6,
      explanation:
        "Fraction of original strike damage dealt by the aftershock.",
      key: "damageRatio",
      kind: "number",
      label: "Damage Ratio",
      max: 2.5,
      min: 0.1,
      step: 0.05,
    },
    {
      defaultValue: 0.45,
      explanation: "Seconds after impact before the aftershock erupts.",
      key: "delaySeconds",
      kind: "number",
      label: "Delay",
      max: 3,
      min: 0.05,
      step: 0.05,
      unit: "s",
    },
    {
      defaultValue: 1.8,
      explanation: "Blast radius centered on the original impact point.",
      key: "radius",
      kind: "number",
      label: "Radius",
      max: 5,
      min: 0.5,
      step: 0.1,
      unit: "u",
    },
  ],
  backstab: [
    {
      defaultValue: 1.65,
      explanation: "Multiplier applied when striking behind target facing.",
      key: "damageMultiplier",
      kind: "number",
      label: "Backstab Multiplier",
      max: 4,
      min: 1,
      step: 0.05,
      unit: "x",
    },
  ],
  channeling: [
    {
      defaultValue: 14,
      explanation: "Mana drained per second while channeling continues.",
      key: "manaPerSecond",
      kind: "number",
      label: "Mana / Second",
      max: 60,
      min: 1,
      step: 1,
      unit: "MP/s",
    },
    {
      defaultValue: 0.22,
      explanation: "Seconds between repeated channeled strike ticks.",
      key: "tickIntervalSeconds",
      kind: "number",
      label: "Tick Interval",
      max: 1,
      min: 0.08,
      step: 0.02,
      unit: "s",
    },
  ],
  "collision-damage": [
    {
      defaultValue: 0.85,
      explanation: "Swept collision radius for hitting walls or peer enemies.",
      key: "collisionRadius",
      kind: "number",
      label: "Collision Radius",
      max: 2.5,
      min: 0.3,
      step: 0.05,
      unit: "u",
    },
    {
      defaultValue: 0.75,
      explanation: "Bonus damage ratio dealt on wall or peer slam.",
      key: "damageMultiplier",
      kind: "number",
      label: "Slam Ratio",
      max: 3,
      min: 0.1,
      step: 0.05,
      unit: "x",
    },
  ],
  "echo-strike": [
    {
      defaultValue: 0.55,
      explanation: "Fraction of original snapshot damage dealt by the echo.",
      key: "damageRatio",
      kind: "number",
      label: "Damage Ratio",
      max: 2,
      min: 0.1,
      step: 0.05,
    },
    {
      defaultValue: 0.28,
      explanation: "Delay before the ghost echo strike replays.",
      key: "delaySeconds",
      kind: "number",
      label: "Delay",
      max: 2,
      min: 0.05,
      step: 0.05,
      unit: "s",
    },
    {
      defaultValue: 0.5,
      explanation: "Forward offset along original aim vector.",
      key: "offsetDistance",
      kind: "number",
      label: "Offset Distance",
      max: 3,
      min: 0,
      step: 0.1,
      unit: "u",
    },
  ],
  execution: [
    {
      defaultValue: 2.0,
      explanation: "Damage multiplier applied below the HP threshold.",
      key: "damageMultiplier",
      kind: "number",
      label: "Execute Multiplier",
      max: 5,
      min: 1,
      step: 0.1,
      unit: "x",
    },
    {
      defaultValue: 0.25,
      explanation: "Target HP fraction required to trigger execution.",
      key: "hpThreshold",
      kind: "number",
      label: "HP Threshold",
      max: 0.75,
      min: 0.05,
      step: 0.05,
    },
    {
      defaultValue: true,
      explanation:
        "Instant-kills non-boss enemies below threshold; bosses resist.",
      key: "instantKillNonBoss",
      kind: "boolean",
      label: "Instant Kill Non-Boss",
    },
  ],
  "grab-and-throw": [
    {
      defaultValue: 0.5,
      explanation: "Maximum target HP ratio eligible to be grabbed.",
      key: "maxTargetHpRatio",
      kind: "number",
      label: "Max Target HP Ratio",
      max: 1,
      min: 0.1,
      step: 0.05,
    },
    {
      defaultValue: 1.25,
      explanation: "Damage ratio applied from the throw impact.",
      key: "throwDamageRatio",
      kind: "number",
      label: "Throw Damage Ratio",
      max: 3.5,
      min: 0.25,
      step: 0.05,
      unit: "x",
    },
    {
      defaultValue: 4.5,
      explanation: "Target throw travel distance before wall clamping.",
      key: "throwDistance",
      kind: "number",
      label: "Throw Distance",
      max: 10,
      min: 1,
      step: 0.25,
      unit: "u",
    },
  ],
  "ground-bounce": [
    {
      defaultValue: 0.65,
      explanation: "Landing AoE damage multiplier from original launch hit.",
      key: "damageMultiplier",
      kind: "number",
      label: "Bounce Multiplier",
      max: 3,
      min: 0.1,
      step: 0.05,
      unit: "x",
    },
    {
      defaultValue: 1.9,
      explanation: "Landing shockwave radius in world units.",
      key: "radius",
      kind: "number",
      label: "Radius",
      max: 5,
      min: 0.5,
      step: 0.1,
      unit: "u",
    },
  ],
  launch: [
    {
      defaultValue: 0.75,
      explanation: "Seconds target stays airborne and action-disabled.",
      key: "airDurationSeconds",
      kind: "number",
      label: "Air Duration",
      max: 2.5,
      min: 0.2,
      step: 0.05,
      unit: "s",
    },
    {
      defaultValue: 1.4,
      explanation: "Peak parabolic visual height in world units.",
      key: "peakHeight",
      kind: "number",
      label: "Peak Height",
      max: 4,
      min: 0.4,
      step: 0.1,
      unit: "u",
    },
  ],
  momentum: [
    {
      defaultValue: 0.12,
      explanation: "Extra damage ratio gained per unit/s of pre-hit speed.",
      key: "bonusPerSpeedUnit",
      kind: "number",
      label: "Bonus / Speed",
      max: 1,
      min: 0.01,
      step: 0.01,
    },
    {
      defaultValue: 0.85,
      explanation: "Maximum bonus ratio added from attacker speed.",
      key: "maxBonusRatio",
      kind: "number",
      label: "Max Bonus Ratio",
      max: 3,
      min: 0.1,
      step: 0.05,
    },
  ],
  "perfect-timing": [
    {
      defaultValue: 0.5,
      explanation: "Bonus critical chance when releasing inside the window.",
      key: "bonusCritChance",
      kind: "number",
      label: "Bonus Crit Chance",
      max: 1,
      min: 0,
      step: 0.05,
    },
    {
      defaultValue: 1.45,
      explanation: "Damage multiplier awarded on a perfect release.",
      key: "damageMultiplier",
      kind: "number",
      label: "Timing Multiplier",
      max: 3.5,
      min: 1,
      step: 0.05,
      unit: "x",
    },
    {
      defaultValue: 0.88,
      explanation: "Normalized charge ratio where the sweet window closes.",
      key: "windowEndRatio",
      kind: "number",
      label: "Window End",
      max: 1,
      min: 0.15,
      step: 0.02,
    },
    {
      defaultValue: 0.68,
      explanation: "Normalized charge ratio where the sweet window opens.",
      key: "windowStartRatio",
      kind: "number",
      label: "Window Start",
      max: 0.95,
      min: 0.1,
      step: 0.02,
    },
  ],
  pull: [
    {
      defaultValue: 1.8,
      explanation: "Maximum world distance to drag hit targets inward.",
      key: "pullDistance",
      kind: "number",
      label: "Pull Distance",
      max: 6,
      min: 0.25,
      step: 0.1,
      unit: "u",
    },
  ],
  shockwave: [
    {
      defaultValue: 0.65,
      explanation: "Fraction of cast snapshot damage dealt per wave hit.",
      key: "damageRatio",
      kind: "number",
      label: "Damage Ratio",
      max: 2.5,
      min: 0.1,
      step: 0.05,
    },
    {
      defaultValue: 5.5,
      explanation: "Maximum travel distance before dissipating.",
      key: "maxRange",
      kind: "number",
      label: "Max Range",
      max: 14,
      min: 1,
      step: 0.25,
      unit: "u",
    },
    {
      defaultValue: 10,
      explanation: "Travel speed in world units per second.",
      key: "speed",
      kind: "number",
      label: "Speed",
      max: 24,
      min: 2,
      step: 0.5,
      unit: "u/s",
    },
  ],
  "sweet-spot": [
    {
      defaultValue: 1.4,
      explanation: "Bonus multiplier when landing inside the outer tip band.",
      key: "damageMultiplier",
      kind: "number",
      label: "Sweet-Spot Multiplier",
      max: 3.5,
      min: 1,
      step: 0.05,
      unit: "x",
    },
    {
      defaultValue: 0.68,
      explanation: "Minimum fraction of effective weapon reach for tip bonus.",
      key: "minReachRatio",
      kind: "number",
      label: "Min Reach Ratio",
      max: 0.95,
      min: 0.25,
      step: 0.02,
    },
  ],
};

const MELEE_BEHAVIOR_EXAMPLE_RECIPE: Record<ExtendedMeleeBehaviorKind, string> =
  {
    aftershock: "melee-sample-skybreaker",
    backstab: "melee-sample-precision-strike",
    channeling: "melee-sample-echo-cyclone",
    "collision-damage": "melee-sample-tempest-throw",
    "echo-strike": "melee-sample-echo-cyclone",
    execution: "melee-sample-precision-strike",
    "grab-and-throw": "melee-sample-tempest-throw",
    "ground-bounce": "melee-sample-skybreaker",
    launch: "melee-sample-skybreaker",
    momentum: "melee-sample-precision-strike",
    "perfect-timing": "melee-sample-precision-strike",
    pull: "melee-sample-tempest-throw",
    shockwave: "melee-sample-echo-cyclone",
    "sweet-spot": "melee-sample-precision-strike",
  };

const MELEE_BEHAVIOR_COMPATIBILITY: Record<
  ExtendedMeleeBehaviorKind,
  PowerNodeDescriptor["compatibility"]
> = {
  aftershock: {
    synergyWith: [
      "melee-behavior:launch",
      "melee-behavior:pull",
      "melee-behavior:shockwave",
    ],
  },
  backstab: {
    synergyWith: ["melee-behavior:execution", "melee-behavior:sweet-spot"],
  },
  channeling: {
    situationalNote:
      "Stops automatically on release, interruption/stun, death/downed, window blur, or insufficient mana.",
    synergyWith: ["melee-behavior:echo-strike", "melee-behavior:shockwave"],
  },
  "collision-damage": {
    synergyWith: [
      "melee-behavior:grab-and-throw",
      "melee-behavior:pull",
      "melee-behavior:launch",
    ],
  },
  "echo-strike": {
    synergyWith: ["melee-behavior:channeling", "melee-behavior:momentum"],
  },
  execution: {
    situationalNote:
      "Bosses resist instant kill but still take the execution damage multiplier below the HP threshold.",
    synergyWith: ["melee-behavior:backstab", "melee-behavior:sweet-spot"],
  },
  "grab-and-throw": {
    incompatibleWith: ["melee-behavior:pull"],
    reasonByTarget: {
      "melee-behavior:pull":
        "Grab & Throw hurls foes away from you while Pull drags them inward.",
    },
    synergyWith: [
      "melee-behavior:collision-damage",
      "melee-behavior:ground-bounce",
    ],
  },
  "ground-bounce": {
    autoFixFeatureId: "melee-behavior:launch",
    reasonByTarget: {
      "melee-behavior:launch":
        "Ground Bounce requires Launch (or another airborne source) so hit enemies become airborne and trigger a landing shockwave.",
    },
    requiresAnyOf: ["melee-behavior:launch", "status:suspension"],
    synergyWith: ["melee-behavior:launch", "melee-behavior:aftershock"],
  },
  launch: {
    synergyWith: [
      "melee-behavior:ground-bounce",
      "melee-behavior:aftershock",
      "melee-behavior:collision-damage",
    ],
  },
  momentum: {
    synergyWith: ["melee-behavior:perfect-timing", "melee-behavior:shockwave"],
  },
  "perfect-timing": {
    situationalNote:
      "Buffered charge releases preserve the exact charge ratio inside the golden timing window.",
    synergyWith: ["melee-behavior:sweet-spot", "melee-behavior:momentum"],
  },
  pull: {
    incompatibleWith: [
      "melee-behavior:grab-and-throw",
      "melee-preset:heavyKnockback",
    ],
    reasonByTarget: {
      "melee-behavior:grab-and-throw":
        "Pull drags foes inward while Grab & Throw hurls them away from you.",
      "melee-preset:heavyKnockback":
        "Pull drags foes inward while Heavy Knockback shoves them away.",
    },
    synergyWith: [
      "melee-behavior:aftershock",
      "melee-behavior:collision-damage",
    ],
  },
  shockwave: {
    synergyWith: ["melee-behavior:aftershock", "melee-behavior:momentum"],
  },
  "sweet-spot": {
    synergyWith: ["melee-behavior:perfect-timing", "melee-behavior:backstab"],
  },
};

function createMeleeBehaviorRuntimeHandler(
  kind: ExtendedMeleeBehaviorKind,
): (ctx: PowerNodeRuntimeContext) => PowerNodeRuntimeDelta {
  return (ctx: PowerNodeRuntimeContext): PowerNodeRuntimeDelta => {
    const behavior = buildMeleeBehaviorFromNode(kind, ctx.node);
    const baseCueOrigin = { ...ctx.origin };

    if (kind === "aftershock") {
      return {
        spawnedCues: [
          {
            color: "#a855f7",
            durationSeconds: 0.4,
            kind: "aftershock-ring",
            label: "Aftershock",
            layer: "hit",
            origin: baseCueOrigin,
            radius: behavior.kind === "aftershock" ? behavior.radius : 1.8,
            remainingSeconds: 0.4,
          },
        ],
      };
    }

    if (kind === "ground-bounce") {
      return {
        spawnedCues: [
          {
            color: "#f97316",
            durationSeconds: 0.4,
            kind: "ground-bounce-ring",
            label: "Ground Bounce",
            layer: "hit",
            origin: baseCueOrigin,
            radius: behavior.kind === "ground-bounce" ? behavior.radius : 1.9,
            remainingSeconds: 0.4,
          },
        ],
      };
    }

    if (kind === "launch") {
      return {
        emittedEvents: [
          {
            kind: "airborne-launched",
            tags: ["melee-behavior:launch", "airborne"],
            targetId: ctx.targetEnemyId,
          },
        ],
        spawnedCues: [
          {
            color: "#fb923c",
            durationSeconds: 0.35,
            kind: "airborne-shadow",
            label: "Launch",
            layer: "status",
            origin: baseCueOrigin,
            radius: 0.7,
            remainingSeconds: 0.35,
          },
        ],
      };
    }

    if (kind === "echo-strike") {
      return {
        spawnedCues: [
          {
            color: "#38bdf8",
            durationSeconds: 0.32,
            kind: "aftershock-ring",
            label: "Echo Strike",
            layer: "travel",
            origin: baseCueOrigin,
            radius: ctx.compiled.effectiveRange,
            remainingSeconds: 0.32,
          },
        ],
      };
    }

    if (kind === "shockwave") {
      return {
        spawnedCues: [
          {
            color: "#0ea5e9",
            durationSeconds: 0.35,
            kind: "beam",
            label: "Shockwave",
            layer: "travel",
            origin: baseCueOrigin,
            radius: 0.85,
            remainingSeconds: 0.35,
            target: {
              x:
                baseCueOrigin.x +
                ctx.aim.x *
                  (behavior.kind === "shockwave" ? behavior.maxRange : 5.5),
              y:
                baseCueOrigin.y +
                ctx.aim.y *
                  (behavior.kind === "shockwave" ? behavior.maxRange : 5.5),
            },
          },
        ],
      };
    }

    if (kind === "backstab" && behavior.kind === "backstab") {
      return { damageMultiplier: behavior.damageMultiplier };
    }
    if (kind === "sweet-spot" && behavior.kind === "sweet-spot") {
      return { damageMultiplier: behavior.damageMultiplier };
    }
    if (kind === "perfect-timing" && behavior.kind === "perfect-timing") {
      return { damageMultiplier: behavior.damageMultiplier };
    }
    if (kind === "execution" && behavior.kind === "execution") {
      return { damageMultiplier: behavior.damageMultiplier };
    }

    return {
      spawnedCues: [
        {
          color: "#f59e0b",
          durationSeconds: 0.28,
          kind: "reaction-pop",
          label: MELEE_BEHAVIOR_CATALOG[kind].label,
          layer: "hit",
          origin: baseCueOrigin,
          radius: 0.65,
          remainingSeconds: 0.28,
        },
      ],
    };
  };
}

function createMeleeBehaviorDescriptor(
  kind: ExtendedMeleeBehaviorKind,
): PowerNodeDescriptor {
  const entry = MELEE_BEHAVIOR_CATALOG[kind];
  const providesTags: string[] = [`melee-behavior:${kind}`];
  if (kind === "launch") providesTags.push("airborne-source");
  if (kind === "pull" || kind === "grab-and-throw") {
    providesTags.push("displacement-source");
  }
  if (kind === "channeling") providesTags.push("channel-source");

  return {
    applicableSources: ["ability"],
    category: "behavior",
    compatibility: MELEE_BEHAVIOR_COMPATIBILITY[kind],
    compileStep: (
      stats: CompiledPowerStats,
      node: PowerEffectNode,
    ): CompiledPowerStats => {
      const behavior = buildMeleeBehaviorFromNode(kind, node);
      return {
        ...stats,
        meleeBehaviors: [...stats.meleeBehaviors, behavior],
        providesTags: [...stats.providesTags, ...providesTags],
      };
    },
    exampleRecipeId: MELEE_BEHAVIOR_EXAMPLE_RECIPE[kind],
    explanation: entry.hint,
    id: `melee-behavior:${kind}`,
    label: entry.label,
    parameters: MELEE_BEHAVIOR_PARAMETERS[kind],
    presentationCue: `melee-${kind}`,
    providesTags,
    runtimeHandler: createMeleeBehaviorRuntimeHandler(kind),
    status: "verified",
  };
}

/** Complete ordered list of all 14 verified B2 `melee-behavior:*` descriptors. */
export const MELEE_BEHAVIOR_DESCRIPTORS: readonly PowerNodeDescriptor[] = (
  Object.keys(MELEE_BEHAVIOR_CATALOG) as ExtendedMeleeBehaviorKind[]
).map((kind) => createMeleeBehaviorDescriptor(kind));
