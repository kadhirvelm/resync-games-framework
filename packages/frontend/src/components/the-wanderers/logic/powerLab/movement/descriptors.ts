import {
  MOVEMENT_MECHANIC_CATALOG,
  type MovementMechanicKind,
} from "../../movementMechanics";
import type {
  CompiledPowerStats,
  PowerEffectNode,
  PowerNodeDescriptor,
  PowerNodeRuntimeContext,
  PowerNodeRuntimeDelta,
} from "../types";

/** Helper appending a movement mechanic kind and tags cleanly without duplicates. */
function appendMovementMechanic(
  stats: CompiledPowerStats,
  kind: MovementMechanicKind,
  extraTags: readonly string[] = [],
): CompiledPowerStats {
  const movementMechanics = stats.movementMechanics.includes(kind)
    ? stats.movementMechanics
    : [...stats.movementMechanics, kind];
  const providesTags = [...stats.providesTags];
  for (const tag of extraTags) {
    if (!providesTags.includes(tag)) providesTags.push(tag);
  }
  return {
    ...stats,
    movementMechanics,
    providesTags,
  };
}

function numericParam(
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

function makeMovementRuntimeHandler(
  kind: MovementMechanicKind,
  cueKind: PowerNodeRuntimeDelta["spawnedCues"] extends
    | Array<infer T>
    | undefined
    ? NonNullable<T> extends { kind: infer K }
      ? K
      : "field-ring"
    : "field-ring",
  cueLayer: "cast" | "hit" | "trail" | "travel",
  extraTags: readonly string[] = [],
) {
  return (ctx: PowerNodeRuntimeContext): PowerNodeRuntimeDelta => {
    const color = MOVEMENT_MECHANIC_CATALOG[kind].color;
    return {
      emittedEvents: [
        {
          kind: "movement-executed",
          tags: [`movement:${kind}`, ...extraTags],
          targetId: ctx.targetEnemyId,
        },
      ],
      spawnedCues: [
        {
          color,
          durationSeconds: 0.35,
          kind: cueKind,
          label: MOVEMENT_MECHANIC_CATALOG[kind].label,
          layer: cueLayer,
          origin: { ...ctx.origin },
          radius: 0.85,
          remainingSeconds: 0.35,
        },
      ],
    };
  };
}

/** Complete set of 24 verified `PowerNodeDescriptor` definitions for Lane B5 (`movement:*`). */
export const MOVEMENT_NODE_DESCRIPTORS: readonly PowerNodeDescriptor[] = [
  {
    applicableSources: ["movement", "ability"],
    category: "movement",
    compatibility: {
      synergyWith: ["movement:phase", "movement:momentum-storage"],
    },
    compileStep: (stats, node) =>
      appendMovementMechanic(
        {
          ...stats,
          effectiveRange: numericParam(node, "distance", 3.8, 0.5, 12),
        },
        "blink",
        ["displacement", "mobility"],
      ),
    exampleRecipeId: "movement-sample-blink",
    explanation:
      "Instant short teleport clamped to bounds, walkability, and occupancy (unless phasing).",
    id: "movement:blink",
    label: MOVEMENT_MECHANIC_CATALOG.blink.label,
    parameters: [
      {
        defaultValue: 3.8,
        explanation: "Maximum teleport distance in world units.",
        key: "distance",
        kind: "number",
        label: "Distance",
        max: 12,
        min: 0.5,
        step: 0.25,
        unit: "u",
      },
    ],
    presentationCue: "move-blink",
    providesTags: ["displacement", "mobility"],
    runtimeHandler: makeMovementRuntimeHandler(
      "blink",
      "trail-segment",
      "trail",
    ),
    status: "verified",
  },
  {
    applicableSources: ["movement", "ability"],
    category: "movement",
    compatibility: {
      synergyWith: [
        "movement:momentum-storage",
        "melee-behavior:aftershock",
        "melee-behavior:ground-bounce",
      ],
    },
    compileStep: (stats, node) =>
      appendMovementMechanic(
        {
          ...stats,
          effectiveRange: numericParam(node, "distance", 4.2, 1, 10),
          radius: numericParam(node, "eruptRadius", 2.4, 0.6, 6),
        },
        "burrow",
        ["displacement", "mobility", "underground"],
      ),
    exampleRecipeId: "movement-sample-burrow",
    explanation:
      "Dives underground, disrupts enemies along the tunnel path, and erupts upward at the destination with AoE knockback.",
    id: "movement:burrow",
    label: MOVEMENT_MECHANIC_CATALOG.burrow.label,
    parameters: [
      {
        defaultValue: 4.2,
        explanation: "Underground tunnel reach in world units.",
        key: "distance",
        kind: "number",
        label: "Distance",
        max: 10,
        min: 1,
        step: 0.25,
        unit: "u",
      },
      {
        defaultValue: 0.55,
        explanation: "Time spent tunneling underground before erupting.",
        key: "durationSeconds",
        kind: "number",
        label: "Tunnel Time",
        max: 2,
        min: 0.15,
        step: 0.05,
        unit: "s",
      },
      {
        defaultValue: 1.05,
        explanation: "Width radius of the underground disruption corridor.",
        key: "passRadius",
        kind: "number",
        label: "Tunnel Width",
        max: 3,
        min: 0.3,
        step: 0.1,
        unit: "u",
      },
      {
        defaultValue: 2.4,
        explanation: "AoE eruption radius when shooting back up.",
        key: "eruptRadius",
        kind: "number",
        label: "Erupt Radius",
        max: 6,
        min: 0.6,
        step: 0.2,
        unit: "u",
      },
      {
        defaultValue: 2.0,
        explanation: "Outward knockback distance applied on eruption.",
        key: "eruptKnockbackDist",
        kind: "number",
        label: "Knockback",
        max: 5,
        min: 0.3,
        step: 0.2,
        unit: "u",
      },
    ],
    presentationCue: "move-burrow",
    providesTags: ["displacement", "mobility", "underground"],
    runtimeHandler: makeMovementRuntimeHandler(
      "burrow",
      "trail-segment",
      "travel",
    ),
    status: "verified",
  },
  {
    applicableSources: ["movement", "ability"],
    category: "movement",
    compatibility: {
      synergyWith: ["movement:blink", "movement:shadow-step"],
    },
    compileStep: (stats) =>
      appendMovementMechanic(stats, "phase", ["phase-source", "mobility"]),
    exampleRecipeId: "movement-sample-phase",
    explanation:
      "Temporarily pass through enemies and interior walls while staying inside world bounds.",
    id: "movement:phase",
    label: MOVEMENT_MECHANIC_CATALOG.phase.label,
    parameters: [
      {
        defaultValue: 0.85,
        explanation:
          "Seconds during which interior collision and occupancy are bypassed.",
        key: "durationSeconds",
        kind: "number",
        label: "Duration",
        max: 5,
        min: 0.1,
        step: 0.05,
        unit: "s",
      },
    ],
    presentationCue: "move-phase",
    providesTags: ["phase-source", "mobility"],
    runtimeHandler: makeMovementRuntimeHandler("phase", "field-ring", "cast", [
      "phase-active",
    ]),
    status: "verified",
  },
  {
    applicableSources: ["movement", "ability"],
    category: "movement",
    compatibility: {
      synergyWith: [
        "melee-behavior:aftershock",
        "melee-behavior:ground-bounce",
        "movement:momentum-storage",
      ],
    },
    compileStep: (stats, node) =>
      appendMovementMechanic(
        {
          ...stats,
          effectiveRange: numericParam(node, "distance", 4.0, 0.5, 10),
          radius: numericParam(node, "slamRadius", 2.2, 0.4, 6),
        },
        "leap",
        ["airborne-source", "displacement", "mobility"],
      ),
    exampleRecipeId: "movement-sample-leap",
    explanation:
      "Parabolic jump over hazards onto a validated walkable landing surface with landing slam radius.",
    id: "movement:leap",
    label: MOVEMENT_MECHANIC_CATALOG.leap.label,
    parameters: [
      {
        defaultValue: 4.0,
        explanation: "Horizontal leap reach in world units.",
        key: "distance",
        kind: "number",
        label: "Distance",
        max: 10,
        min: 0.5,
        step: 0.25,
        unit: "u",
      },
      {
        defaultValue: 0.45,
        explanation: "Airborne travel duration.",
        key: "durationSeconds",
        kind: "number",
        label: "Air Time",
        max: 2,
        min: 0.1,
        step: 0.05,
        unit: "s",
      },
      {
        defaultValue: 2.0,
        explanation: "Apex height of the parabolic leap arc.",
        key: "peakHeight",
        kind: "number",
        label: "Peak Height",
        max: 5,
        min: 0.3,
        step: 0.1,
        unit: "u",
      },
      {
        defaultValue: 2.2,
        explanation: "Landing impact radius.",
        key: "slamRadius",
        kind: "number",
        label: "Slam Radius",
        max: 6,
        min: 0.4,
        step: 0.2,
        unit: "u",
      },
    ],
    presentationCue: "move-leap",
    providesTags: ["airborne-source", "displacement", "mobility"],
    runtimeHandler: makeMovementRuntimeHandler(
      "leap",
      "airborne-shadow",
      "travel",
    ),
    status: "verified",
  },
  {
    applicableSources: ["movement", "ability"],
    category: "movement",
    compatibility: {
      incompatibleWith: ["movement:reverse-grapple"],
      reasonByTarget: {
        "movement:reverse-grapple":
          "Grapple pulls the caster to the target, while Reverse Grapple pulls the target to the caster.",
      },
      synergyWith: ["movement:momentum-storage"],
    },
    compileStep: (stats) =>
      appendMovementMechanic(stats, "grapple", ["displacement", "mobility"]),
    exampleRecipeId: "movement-sample-grapple",
    explanation:
      "Pulls the caster toward a target along a collision-checked ray up to the stop gap.",
    id: "movement:grapple",
    label: MOVEMENT_MECHANIC_CATALOG.grapple.label,
    parameters: [
      {
        defaultValue: 0.9,
        explanation: "Minimum gap preserved between caster and target.",
        key: "stopGap",
        kind: "number",
        label: "Stop Gap",
        max: 4,
        min: 0.3,
        step: 0.1,
        unit: "u",
      },
    ],
    presentationCue: "move-grapple",
    providesTags: ["displacement", "mobility"],
    runtimeHandler: makeMovementRuntimeHandler("grapple", "beam", "travel"),
    status: "verified",
  },
  {
    applicableSources: ["movement", "ability"],
    category: "movement",
    compatibility: {
      incompatibleWith: ["movement:grapple"],
      reasonByTarget: {
        "movement:grapple":
          "Reverse Grapple pulls the target to the caster, while Grapple pulls the caster to the target.",
      },
      synergyWith: ["melee-behavior:aftershock"],
    },
    compileStep: (stats) =>
      appendMovementMechanic(stats, "reverse-grapple", ["displacement"]),
    exampleRecipeId: "movement-sample-reverse-grapple",
    explanation:
      "Pulls a target toward the caster along a bounds- and collision-checked ray.",
    id: "movement:reverse-grapple",
    label: MOVEMENT_MECHANIC_CATALOG["reverse-grapple"].label,
    parameters: [
      {
        defaultValue: 0.9,
        explanation: "Minimum gap preserved between target and caster.",
        key: "stopGap",
        kind: "number",
        label: "Stop Gap",
        max: 4,
        min: 0.3,
        step: 0.1,
        unit: "u",
      },
    ],
    presentationCue: "move-reverse-grapple",
    providesTags: ["displacement"],
    runtimeHandler: makeMovementRuntimeHandler(
      "reverse-grapple",
      "beam",
      "travel",
    ),
    status: "verified",
  },
  {
    applicableSources: ["movement", "ability"],
    category: "movement",
    compatibility: {
      synergyWith: ["movement:phase"],
    },
    compileStep: (stats) =>
      appendMovementMechanic(stats, "position-swap", [
        "displacement",
        "mobility",
      ]),
    exampleRecipeId: "movement-sample-position-swap",
    explanation:
      "Atomically swaps positions with a target only when both resulting spots are valid landing surfaces.",
    id: "movement:position-swap",
    label: MOVEMENT_MECHANIC_CATALOG["position-swap"].label,
    parameters: [
      {
        defaultValue: 6.5,
        explanation: "Maximum range to initiate a position swap.",
        key: "maxRange",
        kind: "number",
        label: "Max Range",
        max: 12,
        min: 1,
        step: 0.5,
        unit: "u",
      },
    ],
    presentationCue: "move-position-swap",
    providesTags: ["displacement", "mobility"],
    runtimeHandler: makeMovementRuntimeHandler(
      "position-swap",
      "beam",
      "travel",
    ),
    status: "verified",
  },
  {
    applicableSources: ["movement", "ability"],
    category: "movement",
    compatibility: {
      situationalNote:
        "Restores position and bounded recent HP loss only; never duplicates pickups or undoes deaths.",
    },
    compileStep: (stats) =>
      appendMovementMechanic(stats, "rewind", ["mobility", "time-history"]),
    exampleRecipeId: "movement-sample-rewind",
    explanation:
      "Returns to an elapsed-time-sampled past position and restores a bounded portion of recent HP loss.",
    id: "movement:rewind",
    label: MOVEMENT_MECHANIC_CATALOG.rewind.label,
    parameters: [
      {
        defaultValue: 3.5,
        explanation:
          "History window length sampled strictly by elapsed simulation time.",
        key: "maxDurationSeconds",
        kind: "number",
        label: "History Window",
        max: 6,
        min: 0.5,
        step: 0.5,
        unit: "s",
      },
      {
        defaultValue: 0.5,
        explanation: "Fraction of recent lost HP restored while alive.",
        key: "hpRestoreRatio",
        kind: "number",
        label: "HP Restore Ratio",
        max: 1,
        min: 0,
        step: 0.05,
      },
      {
        defaultValue: 50,
        explanation: "Optional absolute ceiling on HP restored by one rewind.",
        key: "maxHpRestore",
        kind: "number",
        label: "Max HP Restore",
        max: 200,
        min: 0,
        step: 5,
      },
    ],
    presentationCue: "move-rewind",
    providesTags: ["mobility", "time-history"],
    runtimeHandler: makeMovementRuntimeHandler("rewind", "field-ring", "cast", [
      "permitted-state-only",
    ]),
    status: "verified",
  },
  {
    applicableSources: ["movement", "ability"],
    category: "movement",
    compatibility: {
      synergyWith: ["melee-behavior:backstab", "movement:phase"],
    },
    compileStep: (stats) =>
      appendMovementMechanic(stats, "shadow-step", [
        "displacement",
        "mobility",
      ]),
    exampleRecipeId: "movement-sample-shadow-step",
    explanation:
      "Teleports behind a target's facing direction with flank/ray fallback if behind is blocked.",
    id: "movement:shadow-step",
    label: MOVEMENT_MECHANIC_CATALOG["shadow-step"].label,
    parameters: [
      {
        defaultValue: 1.0,
        explanation:
          "Offset behind the target facing direction in world units.",
        key: "behindOffset",
        kind: "number",
        label: "Behind Offset",
        max: 4,
        min: 0.3,
        step: 0.1,
        unit: "u",
      },
    ],
    presentationCue: "move-shadow-step",
    providesTags: ["displacement", "mobility"],
    runtimeHandler: makeMovementRuntimeHandler(
      "shadow-step",
      "trail-segment",
      "trail",
    ),
    status: "verified",
  },
  {
    applicableSources: ["movement", "ability", "item"],
    category: "movement",
    compatibility: {
      synergyWith: ["movement:momentum-storage", "movement:dash-clone"],
    },
    compileStep: (stats, node) =>
      appendMovementMechanic(
        {
          ...stats,
          radius: numericParam(node, "radius", 0.65, 0.2, 3),
        },
        "dash-trail",
        ["dash-modifier"],
      ),
    exampleRecipeId: "movement-sample-dash-trail",
    explanation:
      "Spawns a bounded damaging/status trail segment along the swept dash path.",
    id: "movement:dash-trail",
    label: MOVEMENT_MECHANIC_CATALOG["dash-trail"].label,
    parameters: [
      {
        defaultValue: 8,
        explanation: "Damage dealt per tick inside the trail.",
        key: "damagePerTick",
        kind: "number",
        label: "Tick Damage",
        max: 60,
        min: 0,
        step: 1,
      },
      {
        defaultValue: 2.2,
        explanation: "Seconds the trail persists.",
        key: "durationSeconds",
        kind: "number",
        label: "Duration",
        max: 8,
        min: 0.2,
        step: 0.2,
        unit: "s",
      },
      {
        defaultValue: 0.65,
        explanation: "Half-width radius of the swept trail.",
        key: "radius",
        kind: "number",
        label: "Radius",
        max: 3,
        min: 0.2,
        step: 0.05,
        unit: "u",
      },
      {
        defaultValue: "fire",
        explanation: "Elemental theme for trail status and field visuals.",
        key: "element",
        kind: "enum",
        label: "Element",
        options: ["fire", "frost", "lightning", "poison", "shadow"],
      },
    ],
    presentationCue: "move-dash-trail",
    providesTags: ["dash-modifier"],
    runtimeHandler: makeMovementRuntimeHandler(
      "dash-trail",
      "trail-segment",
      "trail",
    ),
    status: "verified",
  },
  {
    applicableSources: ["movement", "ability", "item"],
    category: "movement",
    compatibility: {
      synergyWith: ["movement:dash-trail", "movement:perfect-dodge"],
    },
    compileStep: (stats, node) =>
      appendMovementMechanic(
        {
          ...stats,
          radius: numericParam(node, "explodeRadius", 1.8, 0.5, 5),
        },
        "dash-clone",
        ["dash-modifier"],
      ),
    exampleRecipeId: "movement-sample-dash-clone",
    explanation:
      "Leaves a bounded decoy clone at the dash origin that detonates on expiration.",
    id: "movement:dash-clone",
    label: MOVEMENT_MECHANIC_CATALOG["dash-clone"].label,
    parameters: [
      {
        defaultValue: 2.5,
        explanation: "Seconds before the decoy expires and bursts.",
        key: "durationSeconds",
        kind: "number",
        label: "Duration",
        max: 8,
        min: 0.2,
        step: 0.2,
        unit: "s",
      },
      {
        defaultValue: 1.8,
        explanation: "Explosion radius on clone expiry.",
        key: "explodeRadius",
        kind: "number",
        label: "Burst Radius",
        max: 5,
        min: 0.5,
        step: 0.1,
        unit: "u",
      },
      {
        defaultValue: 0.75,
        explanation: "Explosion damage multiplier.",
        key: "explodeDamageRatio",
        kind: "number",
        label: "Burst Ratio",
        max: 3,
        min: 0,
        step: 0.05,
      },
    ],
    presentationCue: "move-dash-clone",
    providesTags: ["dash-modifier"],
    runtimeHandler: makeMovementRuntimeHandler(
      "dash-clone",
      "field-ring",
      "cast",
    ),
    status: "verified",
  },
  {
    applicableSources: ["movement", "ability", "item", "character-passive"],
    category: "movement",
    compatibility: {
      synergyWith: ["movement:momentum-storage", "movement:dash-clone"],
    },
    compileStep: (stats) =>
      appendMovementMechanic(stats, "perfect-dodge", ["dash-modifier"]),
    exampleRecipeId: "movement-sample-perfect-dodge",
    explanation:
      "Rewards dodging right before an attack lands (at most once per dash).",
    id: "movement:perfect-dodge",
    label: MOVEMENT_MECHANIC_CATALOG["perfect-dodge"].label,
    parameters: [
      {
        defaultValue: 0.25,
        explanation: "Late reaction window before impact.",
        key: "windowSeconds",
        kind: "number",
        label: "Window",
        max: 0.6,
        min: 0.05,
        step: 0.05,
        unit: "s",
      },
      {
        defaultValue: 1.4,
        explanation: "Bonus damage multiplier granted on next counterattack.",
        key: "bonusDamageMultiplier",
        kind: "number",
        label: "Bonus Damage Mult",
        max: 3,
        min: 1,
        step: 0.1,
      },
      {
        defaultValue: 12,
        explanation: "Mana refunded on a successful perfect dodge.",
        key: "manaRefund",
        kind: "number",
        label: "Mana Refund",
        max: 50,
        min: 0,
        step: 2,
      },
      {
        defaultValue: 0.5,
        explanation: "Dodge cooldown trimmed on success.",
        key: "cooldownRefundSeconds",
        kind: "number",
        label: "CD Refund",
        max: 2,
        min: 0,
        step: 0.1,
        unit: "s",
      },
    ],
    presentationCue: "move-perfect-dodge",
    providesTags: ["dash-modifier"],
    runtimeHandler: makeMovementRuntimeHandler(
      "perfect-dodge",
      "reaction-pop",
      "hit",
      ["on-perfect-dodge"],
    ),
    status: "verified",
  },
  {
    applicableSources: ["movement", "ability", "item", "character-passive"],
    category: "movement",
    compatibility: {
      synergyWith: [
        "movement:blink",
        "movement:leap",
        "movement:dash-trail",
        "movement:transformation",
      ],
    },
    compileStep: (stats) =>
      appendMovementMechanic(stats, "momentum-storage", ["dash-modifier"]),
    exampleRecipeId: "movement-sample-momentum-storage",
    explanation:
      "Stores resolved travel distance as bonus damage consumed by the next attack.",
    id: "movement:momentum-storage",
    label: MOVEMENT_MECHANIC_CATALOG["momentum-storage"].label,
    parameters: [
      {
        defaultValue: 4,
        explanation:
          "Bonus power accumulated per resolved world unit traveled.",
        key: "powerPerUnit",
        kind: "number",
        label: "Power / Unit",
        max: 20,
        min: 0.5,
        step: 0.5,
      },
      {
        defaultValue: 40,
        explanation: "Maximum stored bonus damage cap.",
        key: "maxStoredPower",
        kind: "number",
        label: "Max Stored",
        max: 200,
        min: 5,
        step: 5,
      },
    ],
    presentationCue: "move-momentum-storage",
    providesTags: ["dash-modifier"],
    runtimeHandler: makeMovementRuntimeHandler(
      "momentum-storage",
      "reaction-pop",
      "hit",
    ),
    status: "verified",
  },
  {
    applicableSources: ["movement", "ability"],
    category: "movement",
    compatibility: {
      synergyWith: ["movement:momentum-storage", "movement:phase"],
    },
    compileStep: (stats) =>
      appendMovementMechanic(stats, "transformation", [
        "mobility",
        "form-shift",
      ]),
    exampleRecipeId: "movement-sample-transformation",
    explanation:
      "Temporarily shifts into Bat, Burrow, or Spirit form with adjusted speed and traversal rules.",
    id: "movement:transformation",
    label: MOVEMENT_MECHANIC_CATALOG.transformation.label,
    parameters: [
      {
        defaultValue: "bat",
        explanation: "Temporary movement form archetype.",
        key: "transformKind",
        kind: "enum",
        label: "Form",
        options: ["bat", "burrow", "spirit"],
      },
      {
        defaultValue: 2.5,
        explanation: "Active transformation duration in seconds.",
        key: "durationSeconds",
        kind: "number",
        label: "Duration",
        max: 8,
        min: 0.25,
        step: 0.25,
        unit: "s",
      },
      {
        defaultValue: 1.45,
        explanation: "Movement speed multiplier while transformed.",
        key: "speedMultiplier",
        kind: "number",
        label: "Speed Mult",
        max: 2.5,
        min: 0.8,
        step: 0.05,
      },
    ],
    presentationCue: "move-transformation",
    providesTags: ["mobility", "form-shift"],
    runtimeHandler: makeMovementRuntimeHandler(
      "transformation",
      "field-ring",
      "cast",
      ["form-shift"],
    ),
    status: "verified",
  },
  {
    applicableSources: ["movement", "ability"],
    category: "movement",
    compatibility: { synergyWith: ["movement:momentum-storage"] },
    compileStep: (stats, node) =>
      appendMovementMechanic(
        {
          ...stats,
          effectiveRange: numericParam(node, "distance", 3.6, 1, 8),
          radius: numericParam(node, "bombRadius", 1.5, 0.5, 4),
        },
        "backstep",
        ["displacement", "mobility"],
      ),
    exampleRecipeId: "movement-sample-backstep",
    explanation:
      "Leaps backward away from aim and leaves 3 delayed shock bombs at your origin.",
    id: "movement:backstep",
    label: MOVEMENT_MECHANIC_CATALOG.backstep.label,
    parameters: [
      {
        defaultValue: 3.6,
        explanation: "Backward leap distance in world units.",
        key: "distance",
        kind: "number",
        label: "Distance",
        max: 8,
        min: 1,
        step: 0.25,
        unit: "u",
      },
      {
        defaultValue: 0.55,
        explanation: "Fuse delay before the origin bombs detonate.",
        key: "durationSeconds",
        kind: "number",
        label: "Fuse",
        max: 2.5,
        min: 0.2,
        step: 0.05,
        unit: "s",
      },
      {
        defaultValue: 1.5,
        explanation: "Explosion radius of each shock bomb.",
        key: "bombRadius",
        kind: "number",
        label: "Bomb Radius",
        max: 4,
        min: 0.5,
        step: 0.1,
        unit: "u",
      },
    ],
    presentationCue: "move-backstep",
    providesTags: ["displacement", "mobility"],
    runtimeHandler: makeMovementRuntimeHandler(
      "backstep",
      "trail-segment",
      "travel",
    ),
    status: "verified",
  },
  {
    applicableSources: ["movement", "ability"],
    category: "movement",
    compatibility: {
      synergyWith: ["melee-behavior:aftershock", "movement:momentum-storage"],
    },
    compileStep: (stats, node) =>
      appendMovementMechanic(
        {
          ...stats,
          effectiveRange: numericParam(node, "distance", 5.0, 1.5, 10),
          radius: numericParam(node, "shockwaveRadius", 2.3, 0.8, 5),
        },
        "bull-rush",
        ["displacement", "mobility"],
      ),
    exampleRecipeId: "movement-sample-bull-rush",
    explanation:
      "Charges forward dragging enemies along your path, then slams into a stunning shockwave at the wall or end.",
    id: "movement:bull-rush",
    label: MOVEMENT_MECHANIC_CATALOG["bull-rush"].label,
    parameters: [
      {
        defaultValue: 5.0,
        explanation: "Maximum charge distance in world units.",
        key: "distance",
        kind: "number",
        label: "Distance",
        max: 10,
        min: 1.5,
        step: 0.25,
        unit: "u",
      },
      {
        defaultValue: 0.45,
        explanation: "Duration of the charge.",
        key: "durationSeconds",
        kind: "number",
        label: "Charge Time",
        max: 1.8,
        min: 0.15,
        step: 0.05,
        unit: "s",
      },
      {
        defaultValue: 2.3,
        explanation: "Radius of the end shockwave.",
        key: "shockwaveRadius",
        kind: "number",
        label: "Shockwave",
        max: 5,
        min: 0.8,
        step: 0.2,
        unit: "u",
      },
    ],
    presentationCue: "move-bull-rush",
    providesTags: ["displacement", "mobility"],
    runtimeHandler: makeMovementRuntimeHandler(
      "bull-rush",
      "trail-segment",
      "travel",
    ),
    status: "verified",
  },
  {
    applicableSources: ["movement", "ability"],
    category: "movement",
    compatibility: { synergyWith: ["melee-behavior:backstab"] },
    compileStep: (stats, node) =>
      appendMovementMechanic(
        {
          ...stats,
          effectiveRange: numericParam(node, "maxHopRange", 5.5, 2, 10),
        },
        "flicker-strike",
        ["displacement", "mobility"],
      ),
    exampleRecipeId: "movement-sample-flicker-strike",
    explanation:
      "Rapidly teleports between nearby enemies, striking each one in a chain.",
    id: "movement:flicker-strike",
    label: MOVEMENT_MECHANIC_CATALOG["flicker-strike"].label,
    parameters: [
      {
        defaultValue: 4,
        explanation: "Number of teleport strikes in the chain.",
        key: "hops",
        kind: "number",
        label: "Hops",
        max: 8,
        min: 2,
        step: 1,
      },
      {
        defaultValue: 5.5,
        explanation: "Maximum hop search radius.",
        key: "maxHopRange",
        kind: "number",
        label: "Hop Range",
        max: 10,
        min: 2,
        step: 0.5,
        unit: "u",
      },
    ],
    presentationCue: "move-flicker-strike",
    providesTags: ["displacement", "mobility"],
    runtimeHandler: makeMovementRuntimeHandler(
      "flicker-strike",
      "trail-segment",
      "travel",
    ),
    status: "verified",
  },
  {
    applicableSources: ["movement", "ability"],
    category: "movement",
    compatibility: { synergyWith: ["movement:momentum-storage"] },
    compileStep: (stats, node) =>
      appendMovementMechanic(
        {
          ...stats,
          effectiveRange: numericParam(node, "distance", 4.2, 1, 9),
          radius: numericParam(node, "radius", 1.85, 0.8, 4.5),
        },
        "cyclone",
        ["displacement", "mobility"],
      ),
    exampleRecipeId: "movement-sample-cyclone",
    explanation:
      "Moves smoothly forward while spinning continuously and slashing nearby enemies.",
    id: "movement:cyclone",
    label: MOVEMENT_MECHANIC_CATALOG.cyclone.label,
    parameters: [
      {
        defaultValue: 4.2,
        explanation: "Travel distance during the spin.",
        key: "distance",
        kind: "number",
        label: "Distance",
        max: 9,
        min: 1,
        step: 0.25,
        unit: "u",
      },
      {
        defaultValue: 1.0,
        explanation: "Spin duration in seconds.",
        key: "durationSeconds",
        kind: "number",
        label: "Duration",
        max: 3,
        min: 0.3,
        step: 0.1,
        unit: "s",
      },
      {
        defaultValue: 1.85,
        explanation: "Spinning slash radius.",
        key: "radius",
        kind: "number",
        label: "Radius",
        max: 4.5,
        min: 0.8,
        step: 0.1,
        unit: "u",
      },
    ],
    presentationCue: "move-cyclone",
    providesTags: ["displacement", "mobility"],
    runtimeHandler: makeMovementRuntimeHandler("cyclone", "field-ring", "cast"),
    status: "verified",
  },
  {
    applicableSources: ["movement", "ability"],
    category: "movement",
    compatibility: { synergyWith: ["movement:momentum-storage"] },
    compileStep: (stats, node) =>
      appendMovementMechanic(
        {
          ...stats,
          effectiveRange: numericParam(node, "speed", 7.5, 3, 14),
          radius: numericParam(node, "maxRadius", 1.5, 0.6, 3.5),
        },
        "ramming-roll",
        ["displacement", "mobility"],
      ),
    exampleRecipeId: "movement-sample-ramming-roll",
    explanation:
      "Accelerates forward as a growing rolling ball, stopping on first enemy or wall with a knockback pop.",
    id: "movement:ramming-roll",
    label: MOVEMENT_MECHANIC_CATALOG["ramming-roll"].label,
    parameters: [
      {
        defaultValue: 7.5,
        explanation: "Peak rolling speed in units/s.",
        key: "speed",
        kind: "number",
        label: "Speed",
        max: 14,
        min: 3,
        step: 0.5,
        unit: "u/s",
      },
      {
        defaultValue: 0.9,
        explanation: "Maximum roll duration before stopping.",
        key: "durationSeconds",
        kind: "number",
        label: "Duration",
        max: 2.5,
        min: 0.25,
        step: 0.05,
        unit: "s",
      },
      {
        defaultValue: 2.4,
        explanation: "Knockback distance on collision.",
        key: "knockbackDist",
        kind: "number",
        label: "Knockback",
        max: 5,
        min: 0.5,
        step: 0.2,
        unit: "u",
      },
    ],
    presentationCue: "move-ramming-roll",
    providesTags: ["displacement", "mobility"],
    runtimeHandler: makeMovementRuntimeHandler(
      "ramming-roll",
      "field-ring",
      "travel",
    ),
    status: "verified",
  },
  {
    applicableSources: ["movement", "ability"],
    category: "movement",
    compatibility: { synergyWith: ["movement:phase"] },
    compileStep: (stats, node) =>
      appendMovementMechanic(
        {
          ...stats,
          effectiveRange: numericParam(node, "distance", 4.6, 1, 10),
          radius: numericParam(node, "radius", 1.9, 0.6, 4.5),
        },
        "delayed-warp",
        ["displacement", "mobility"],
      ),
    exampleRecipeId: "movement-sample-delayed-warp",
    explanation:
      "Projects an anchor ahead, then warps to it after a short delay with departure and arrival bursts.",
    id: "movement:delayed-warp",
    label: MOVEMENT_MECHANIC_CATALOG["delayed-warp"].label,
    parameters: [
      {
        defaultValue: 4.6,
        explanation: "Projection distance in world units.",
        key: "distance",
        kind: "number",
        label: "Distance",
        max: 10,
        min: 1,
        step: 0.25,
        unit: "u",
      },
      {
        defaultValue: 0.55,
        explanation: "Delay before snapping to the anchor.",
        key: "durationSeconds",
        kind: "number",
        label: "Delay",
        max: 2,
        min: 0.15,
        step: 0.05,
        unit: "s",
      },
      {
        defaultValue: 1.9,
        explanation: "Burst radius at both departure and arrival.",
        key: "radius",
        kind: "number",
        label: "Burst Radius",
        max: 4.5,
        min: 0.6,
        step: 0.1,
        unit: "u",
      },
    ],
    presentationCue: "move-delayed-warp",
    providesTags: ["displacement", "mobility"],
    runtimeHandler: makeMovementRuntimeHandler(
      "delayed-warp",
      "field-ring",
      "cast",
    ),
    status: "verified",
  },
  {
    applicableSources: ["movement", "ability"],
    category: "movement",
    compatibility: { synergyWith: ["movement:momentum-storage"] },
    compileStep: (stats, node) =>
      appendMovementMechanic(
        {
          ...stats,
          effectiveRange: numericParam(node, "distance", 3.8, 1, 9),
          radius: numericParam(node, "radius", 0.95, 0.3, 3),
        },
        "dash-slash",
        ["displacement", "mobility"],
      ),
    exampleRecipeId: "movement-sample-dash-slash",
    explanation:
      "Dashes straight through enemies, dealing instant swept-corridor slash damage between start and end.",
    id: "movement:dash-slash",
    label: MOVEMENT_MECHANIC_CATALOG["dash-slash"].label,
    parameters: [
      {
        defaultValue: 3.8,
        explanation: "Slash dash reach in world units.",
        key: "distance",
        kind: "number",
        label: "Distance",
        max: 9,
        min: 1,
        step: 0.25,
        unit: "u",
      },
      {
        defaultValue: 0.95,
        explanation: "Corridor half-width for slash hits.",
        key: "radius",
        kind: "number",
        label: "Width",
        max: 3,
        min: 0.3,
        step: 0.05,
        unit: "u",
      },
    ],
    presentationCue: "move-dash-slash",
    providesTags: ["displacement", "mobility"],
    runtimeHandler: makeMovementRuntimeHandler(
      "dash-slash",
      "trail-segment",
      "travel",
    ),
    status: "verified",
  },
  {
    applicableSources: ["movement", "ability"],
    category: "movement",
    compatibility: { synergyWith: ["movement:momentum-storage"] },
    compileStep: (stats, node) =>
      appendMovementMechanic(
        {
          ...stats,
          effectiveRange: numericParam(node, "distance", 2.2, 0.8, 5),
        },
        "attack-hop",
        ["displacement", "mobility"],
      ),
    exampleRecipeId: "movement-sample-attack-hop",
    explanation:
      "Performs a crisp kiting hop backward while firing a quick strike dart at the nearest target.",
    id: "movement:attack-hop",
    label: MOVEMENT_MECHANIC_CATALOG["attack-hop"].label,
    parameters: [
      {
        defaultValue: 2.2,
        explanation: "Hop lunge distance in world units.",
        key: "distance",
        kind: "number",
        label: "Distance",
        max: 5,
        min: 0.8,
        step: 0.2,
        unit: "u",
      },
    ],
    presentationCue: "move-attack-hop",
    providesTags: ["displacement", "mobility"],
    runtimeHandler: makeMovementRuntimeHandler(
      "attack-hop",
      "trail-segment",
      "travel",
    ),
    status: "verified",
  },
  {
    applicableSources: ["movement", "ability"],
    category: "movement",
    compatibility: { synergyWith: ["movement:dash-slash"] },
    compileStep: (stats, node) =>
      appendMovementMechanic(
        {
          ...stats,
          effectiveRange: numericParam(node, "distance", 4.0, 1, 9),
          radius: numericParam(node, "radius", 0.9, 0.3, 3),
        },
        "reset-dash",
        ["displacement", "mobility"],
      ),
    exampleRecipeId: "movement-sample-reset-dash",
    explanation:
      "Swift dash slash: hitting an enemy refunds 40% cooldown; killing one resets the cooldown.",
    id: "movement:reset-dash",
    label: MOVEMENT_MECHANIC_CATALOG["reset-dash"].label,
    parameters: [
      {
        defaultValue: 4.0,
        explanation: "Dash reach in world units.",
        key: "distance",
        kind: "number",
        label: "Distance",
        max: 9,
        min: 1,
        step: 0.25,
        unit: "u",
      },
      {
        defaultValue: 0.9,
        explanation: "Slash corridor half-width.",
        key: "radius",
        kind: "number",
        label: "Width",
        max: 3,
        min: 0.3,
        step: 0.05,
        unit: "u",
      },
    ],
    presentationCue: "move-reset-dash",
    providesTags: ["displacement", "mobility"],
    runtimeHandler: makeMovementRuntimeHandler(
      "reset-dash",
      "trail-segment",
      "travel",
    ),
    status: "verified",
  },
  {
    applicableSources: ["movement", "ability"],
    category: "movement",
    compatibility: { synergyWith: ["movement:backstep"] },
    compileStep: (stats, node) =>
      appendMovementMechanic(
        {
          ...stats,
          effectiveRange: numericParam(node, "distance", 3.4, 1, 8),
          radius: numericParam(node, "radius", 2.5, 1, 5),
        },
        "blast-launch",
        ["displacement", "mobility"],
      ),
    exampleRecipeId: "movement-sample-blast-launch",
    explanation:
      "Detonates at your feet to blast you backward and knock nearby enemies away.",
    id: "movement:blast-launch",
    label: MOVEMENT_MECHANIC_CATALOG["blast-launch"].label,
    parameters: [
      {
        defaultValue: 3.4,
        explanation: "Self recoil launch distance.",
        key: "distance",
        kind: "number",
        label: "Launch Dist",
        max: 8,
        min: 1,
        step: 0.25,
        unit: "u",
      },
      {
        defaultValue: 2.5,
        explanation: "Blast radius pushing enemies away.",
        key: "radius",
        kind: "number",
        label: "Blast Radius",
        max: 5,
        min: 1,
        step: 0.2,
        unit: "u",
      },
    ],
    presentationCue: "move-blast-launch",
    providesTags: ["displacement", "mobility"],
    runtimeHandler: makeMovementRuntimeHandler(
      "blast-launch",
      "field-ring",
      "hit",
    ),
    status: "verified",
  },
];
