import {
  POWER_RECIPE_SCHEMA_VERSION,
  type PowerEffectNode,
  type PowerRecipe,
} from "@resync-game-framework/api";
import {
  type ExtendedProjectileBehavior,
  type ExtendedProjectileBehaviorKind,
  type PayloadTriggerHook,
  PROJECTILE_BEHAVIOR_CATALOG,
} from "../../projectileBehaviors";
import type {
  CompiledPowerStats,
  PowerCompatibilityRule,
  PowerNodeDescriptor,
  PowerNodeRuntimeContext,
  PowerNodeRuntimeDelta,
  PowerParameterSpec,
  PowerVisualCue,
} from "../types";

const PAYLOAD_HOOK_OPTIONS: readonly PayloadTriggerHook[] = [
  "on-spawn",
  "on-impact",
  "on-bounce",
  "on-return",
  "on-expire",
];

const TRAIL_HAZARD_OPTIONS = ["flame", "frost", "poison"] as const;

const PAYLOAD_EFFECT_OPTIONS = [
  "frost-nova",
  "ember-burst",
  "spark-arc",
  "poison-cloud",
] as const;

/**
 * Safely reads a finite numeric parameter from a node's params map with clamping.
 */
function readNumber(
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

/**
 * Safely reads a boolean parameter from a node's params map.
 */
function readBoolean(
  node: PowerEffectNode,
  key: string,
  fallback: boolean,
): boolean {
  const raw = node.params[key];
  return typeof raw === "boolean" ? raw : fallback;
}

/**
 * Safely reads a validated enum string parameter from a node's params map.
 */
function readEnum<T extends string>(
  node: PowerEffectNode,
  key: string,
  options: readonly T[],
  fallback: T,
): T {
  const raw = node.params[key];
  if (typeof raw === "string" && (options as readonly string[]).includes(raw)) {
    return raw as T;
  }
  return fallback;
}

/**
 * Builds a typed `ExtendedProjectileBehavior` from a `PowerEffectNode`'s params.
 * Falls back cleanly to `PROJECTILE_BEHAVIOR_CATALOG` defaults for omitted fields.
 *
 * @param kind - Canonical behavior discriminant
 * @param node - Authored recipe effect node
 * @returns Clamped, validated `ExtendedProjectileBehavior`
 */
export function buildProjectileBehaviorFromNode(
  kind: ExtendedProjectileBehaviorKind,
  node: PowerEffectNode,
): ExtendedProjectileBehavior {
  const def = PROJECTILE_BEHAVIOR_CATALOG[kind].defaultBehavior;
  switch (kind) {
    case "sticky": {
      const base = def as Extract<
        ExtendedProjectileBehavior,
        { kind: "sticky" }
      >;
      return {
        attachDurationSeconds: readNumber(
          node,
          "attachDurationSeconds",
          base.attachDurationSeconds,
          0.25,
          10,
        ),
        detonateOnDeath: readBoolean(
          node,
          "detonateOnDeath",
          base.detonateOnDeath,
        ),
        kind: "sticky",
      };
    }
    case "delayed-explosion": {
      const base = def as Extract<
        ExtendedProjectileBehavior,
        { kind: "delayed-explosion" }
      >;
      return {
        damageMultiplier: readNumber(
          node,
          "damageMultiplier",
          base.damageMultiplier,
          0.5,
          5,
        ),
        delaySeconds: readNumber(
          node,
          "delaySeconds",
          base.delaySeconds,
          0.1,
          6,
        ),
        kind: "delayed-explosion",
        knockbackDist: readNumber(
          node,
          "knockbackDist",
          base.knockbackDist ?? 0.45,
          0,
          4,
        ),
        radius: readNumber(node, "radius", base.radius, 0.5, 6),
      };
    }
    case "orbit-seeker": {
      const base = def as Extract<
        ExtendedProjectileBehavior,
        { kind: "orbit-seeker" }
      >;
      return {
        angularSpeedRadPerSec: readNumber(
          node,
          "angularSpeedRadPerSec",
          base.angularSpeedRadPerSec,
          -12,
          12,
        ),
        kind: "orbit-seeker",
        maxLifetimeSeconds: readNumber(
          node,
          "maxLifetimeSeconds",
          base.maxLifetimeSeconds,
          2,
          20,
        ),
        orbitRadius: readNumber(node, "orbitRadius", base.orbitRadius, 1, 6),
      };
    }
    case "growing": {
      const base = def as Extract<
        ExtendedProjectileBehavior,
        { kind: "growing" }
      >;
      return {
        kind: "growing",
        maxDamageMultiplier: readNumber(
          node,
          "maxDamageMultiplier",
          base.maxDamageMultiplier,
          1,
          5,
        ),
        maxRadiusMultiplier: readNumber(
          node,
          "maxRadiusMultiplier",
          base.maxRadiusMultiplier,
          1,
          4,
        ),
        rampDistance: readNumber(
          node,
          "rampDistance",
          base.rampDistance,
          0.5,
          20,
        ),
      };
    }
    case "accelerating": {
      const base = def as Extract<
        ExtendedProjectileBehavior,
        { kind: "accelerating" }
      >;
      const startSpeedMultiplier = readNumber(
        node,
        "startSpeedMultiplier",
        base.startSpeedMultiplier,
        0.1,
        2,
      );
      const maxSpeedMultiplier = Math.max(
        startSpeedMultiplier,
        readNumber(node, "maxSpeedMultiplier", base.maxSpeedMultiplier, 0.5, 5),
      );
      return {
        accelerationPerSecond: readNumber(
          node,
          "accelerationPerSecond",
          base.accelerationPerSecond,
          0.1,
          10,
        ),
        kind: "accelerating",
        maxSpeedMultiplier,
        startSpeedMultiplier,
      };
    }
    case "oscillating": {
      const base = def as Extract<
        ExtendedProjectileBehavior,
        { kind: "oscillating" }
      >;
      return {
        amplitude: readNumber(node, "amplitude", base.amplitude, 0.1, 3),
        frequencyRadPerSec: readNumber(
          node,
          "frequencyRadPerSec",
          base.frequencyRadPerSec,
          1,
          25,
        ),
        kind: "oscillating",
      };
    }
    case "spiral": {
      const base = def as Extract<
        ExtendedProjectileBehavior,
        { kind: "spiral" }
      >;
      return {
        angularSpeedRadPerSec: readNumber(
          node,
          "angularSpeedRadPerSec",
          base.angularSpeedRadPerSec,
          1,
          25,
        ),
        kind: "spiral",
        spiralRadius: readNumber(
          node,
          "spiralRadius",
          base.spiralRadius,
          0.1,
          3,
        ),
      };
    }
    case "satellite": {
      const base = def as Extract<
        ExtendedProjectileBehavior,
        { kind: "satellite" }
      >;
      return {
        angularSpeedRadPerSec: readNumber(
          node,
          "angularSpeedRadPerSec",
          base.angularSpeedRadPerSec,
          1,
          20,
        ),
        count: Math.round(readNumber(node, "count", base.count, 1, 6)),
        damageRatio: readNumber(node, "damageRatio", base.damageRatio, 0.1, 2),
        kind: "satellite",
        orbitRadius: readNumber(node, "orbitRadius", base.orbitRadius, 0.3, 4),
      };
    }
    case "wall-bounce": {
      const base = def as Extract<
        ExtendedProjectileBehavior,
        { kind: "wall-bounce" }
      >;
      return {
        damageBonusPerBounce: readNumber(
          node,
          "damageBonusPerBounce",
          base.damageBonusPerBounce,
          0,
          2,
        ),
        kind: "wall-bounce",
        maxBounces: Math.round(
          readNumber(node, "maxBounces", base.maxBounces, 1, 10),
        ),
      };
    }
    case "trailing": {
      const base = def as Extract<
        ExtendedProjectileBehavior,
        { kind: "trailing" }
      >;
      return {
        hazardKind: readEnum(
          node,
          "hazardKind",
          TRAIL_HAZARD_OPTIONS,
          base.hazardKind,
        ),
        intervalSeconds: readNumber(
          node,
          "intervalSeconds",
          base.intervalSeconds,
          0.05,
          2,
        ),
        kind: "trailing",
        trailRadius: readNumber(node, "trailRadius", base.trailRadius, 0.25, 3),
      };
    }
    case "lingering": {
      const base = def as Extract<
        ExtendedProjectileBehavior,
        { kind: "lingering" }
      >;
      return {
        durationSeconds: readNumber(
          node,
          "durationSeconds",
          base.durationSeconds,
          0.25,
          10,
        ),
        kind: "lingering",
        tickIntervalSeconds: readNumber(
          node,
          "tickIntervalSeconds",
          base.tickIntervalSeconds,
          0.1,
          2,
        ),
      };
    }
    case "intercepting": {
      const base = def as Extract<
        ExtendedProjectileBehavior,
        { kind: "intercepting" }
      >;
      return {
        interceptRadius: readNumber(
          node,
          "interceptRadius",
          base.interceptRadius,
          0.25,
          4,
        ),
        kind: "intercepting",
        maxIntercepts: Math.round(
          readNumber(node, "maxIntercepts", base.maxIntercepts, 1, 12),
        ),
      };
    }
    case "mine": {
      const base = def as Extract<ExtendedProjectileBehavior, { kind: "mine" }>;
      return {
        armDelaySeconds: readNumber(
          node,
          "armDelaySeconds",
          base.armDelaySeconds,
          0,
          4,
        ),
        kind: "mine",
        maxWaitSeconds: readNumber(
          node,
          "maxWaitSeconds",
          base.maxWaitSeconds,
          0.5,
          30,
        ),
        triggerRadius: readNumber(
          node,
          "triggerRadius",
          base.triggerRadius,
          0.4,
          5,
        ),
      };
    }
    case "converging": {
      const base = def as Extract<
        ExtendedProjectileBehavior,
        { kind: "converging" }
      >;
      return {
        focusDistance: readNumber(
          node,
          "focusDistance",
          base.focusDistance,
          1,
          20,
        ),
        kind: "converging",
        spreadMultiplier: readNumber(
          node,
          "spreadMultiplier",
          base.spreadMultiplier,
          0.5,
          3,
        ),
      };
    }
    case "payload": {
      const base = def as Extract<
        ExtendedProjectileBehavior,
        { kind: "payload" }
      >;
      return {
        kind: "payload",
        payload: {
          canChain: readBoolean(node, "canChain", base.payload.canChain),
          damageRatio: readNumber(
            node,
            "damageRatio",
            base.payload.damageRatio,
            0.1,
            3,
          ),
          effectId: readEnum(
            node,
            "effectId",
            PAYLOAD_EFFECT_OPTIONS,
            base.payload.effectId as (typeof PAYLOAD_EFFECT_OPTIONS)[number],
          ),
          hook: readEnum(node, "hook", PAYLOAD_HOOK_OPTIONS, base.payload.hook),
          radius: readNumber(node, "radius", base.payload.radius, 0.5, 6),
        },
      };
    }
  }
}

const PARAMETER_SPECS: Record<
  ExtendedProjectileBehaviorKind,
  readonly PowerParameterSpec[]
> = {
  accelerating: [
    {
      defaultValue: 0.45,
      explanation: "Initial flight speed multiplier at launch.",
      key: "startSpeedMultiplier",
      kind: "number",
      label: "Start Speed",
      max: 2,
      min: 0.1,
      step: 0.05,
      unit: "x",
    },
    {
      defaultValue: 1.8,
      explanation: "Multiplier gained per second of flight.",
      key: "accelerationPerSecond",
      kind: "number",
      label: "Acceleration",
      max: 10,
      min: 0.1,
      step: 0.1,
      unit: "x/s",
    },
    {
      defaultValue: 2.2,
      explanation: "Maximum speed multiplier cap.",
      key: "maxSpeedMultiplier",
      kind: "number",
      label: "Max Speed",
      max: 5,
      min: 0.5,
      step: 0.1,
      unit: "x",
    },
  ],
  converging: [
    {
      defaultValue: 5.5,
      explanation: "Distance ahead where fanned shots intersect.",
      key: "focusDistance",
      kind: "number",
      label: "Focus Distance",
      max: 20,
      min: 1,
      step: 0.25,
      unit: "u",
    },
    {
      defaultValue: 1.35,
      explanation: "Lateral launch fan multiplier before curving inward.",
      key: "spreadMultiplier",
      kind: "number",
      label: "Spread Multiplier",
      max: 3,
      min: 0.5,
      step: 0.05,
      unit: "x",
    },
  ],
  "delayed-explosion": [
    {
      defaultValue: 1.2,
      explanation: "Fuse time after impact or stick before detonation.",
      key: "delaySeconds",
      kind: "number",
      label: "Fuse Delay",
      max: 6,
      min: 0.1,
      step: 0.1,
      unit: "s",
    },
    {
      defaultValue: 2.2,
      explanation: "Blast radius in world units.",
      key: "radius",
      kind: "number",
      label: "Blast Radius",
      max: 6,
      min: 0.5,
      step: 0.1,
      unit: "u",
    },
    {
      defaultValue: 1.4,
      explanation: "Explosion damage relative to base projectile damage.",
      key: "damageMultiplier",
      kind: "number",
      label: "Damage Multiplier",
      max: 5,
      min: 0.5,
      step: 0.1,
      unit: "x",
    },
    {
      defaultValue: 0.45,
      explanation:
        "Radial knockback distance applied to enemies caught in the blast.",
      key: "knockbackDist",
      kind: "number",
      label: "Knockback",
      max: 4,
      min: 0,
      step: 0.15,
      unit: "u",
    },
  ],
  growing: [
    {
      defaultValue: 6,
      explanation: "Travel distance needed to reach full size and power.",
      key: "rampDistance",
      kind: "number",
      label: "Ramp Distance",
      max: 20,
      min: 0.5,
      step: 0.5,
      unit: "u",
    },
    {
      defaultValue: 2.1,
      explanation: "Collision radius multiplier at full growth.",
      key: "maxRadiusMultiplier",
      kind: "number",
      label: "Max Radius",
      max: 4,
      min: 1,
      step: 0.1,
      unit: "x",
    },
    {
      defaultValue: 1.8,
      explanation: "Damage multiplier at full growth.",
      key: "maxDamageMultiplier",
      kind: "number",
      label: "Max Damage",
      max: 5,
      min: 1,
      step: 0.1,
      unit: "x",
    },
  ],
  intercepting: [
    {
      defaultValue: 0.9,
      explanation:
        "Radius around the swept flight path that destroys enemy shots.",
      key: "interceptRadius",
      kind: "number",
      label: "Intercept Radius",
      max: 4,
      min: 0.25,
      step: 0.05,
      unit: "u",
    },
    {
      defaultValue: 3,
      explanation: "Maximum hostile projectiles destroyed per shot.",
      key: "maxIntercepts",
      kind: "number",
      label: "Max Intercepts",
      max: 12,
      min: 1,
      step: 1,
    },
  ],
  lingering: [
    {
      defaultValue: 2.5,
      explanation: "Seconds the projectile hovers after reaching max range.",
      key: "durationSeconds",
      kind: "number",
      label: "Duration",
      max: 10,
      min: 0.25,
      step: 0.25,
      unit: "s",
    },
    {
      defaultValue: 0.45,
      explanation: "Seconds between periodic lingering damage ticks.",
      key: "tickIntervalSeconds",
      kind: "number",
      label: "Tick Interval",
      max: 2,
      min: 0.1,
      step: 0.05,
      unit: "s",
    },
  ],
  mine: [
    {
      defaultValue: 0.35,
      explanation: "Delay after placement before proximity trigger arms.",
      key: "armDelaySeconds",
      kind: "number",
      label: "Arm Delay",
      max: 4,
      min: 0,
      step: 0.05,
      unit: "s",
    },
    {
      defaultValue: 1.5,
      explanation: "Proximity detection and blast radius.",
      key: "triggerRadius",
      kind: "number",
      label: "Trigger Radius",
      max: 5,
      min: 0.4,
      step: 0.1,
      unit: "u",
    },
    {
      defaultValue: 10,
      explanation: "Seconds before an untriggered mine silently expires.",
      key: "maxWaitSeconds",
      kind: "number",
      label: "Max Wait",
      max: 30,
      min: 0.5,
      step: 0.5,
      unit: "s",
    },
  ],
  "orbit-seeker": [
    {
      defaultValue: 2.35,
      explanation:
        "Radius of the guard orbit around you while waiting for a target.",
      key: "orbitRadius",
      kind: "number",
      label: "Orbit Radius",
      max: 6,
      min: 1,
      step: 0.15,
      unit: "u",
    },
    {
      defaultValue: 3.4,
      explanation:
        "Angular speed while orbiting (negative spins counter-clockwise).",
      key: "angularSpeedRadPerSec",
      kind: "number",
      label: "Orbit Speed",
      max: 12,
      min: -12,
      step: 0.2,
      unit: "rad/s",
    },
    {
      defaultValue: 10,
      explanation:
        "Seconds the seeker stays alive waiting in orbit or chasing prey.",
      key: "maxLifetimeSeconds",
      kind: "number",
      label: "Wait Lifetime",
      max: 20,
      min: 2,
      step: 0.5,
      unit: "s",
    },
  ],
  oscillating: [
    {
      defaultValue: 0.85,
      explanation: "Lateral sine-wave swing from the forward centerline.",
      key: "amplitude",
      kind: "number",
      label: "Amplitude",
      max: 3,
      min: 0.1,
      step: 0.05,
      unit: "u",
    },
    {
      defaultValue: 9,
      explanation: "Angular oscillation frequency.",
      key: "frequencyRadPerSec",
      kind: "number",
      label: "Frequency",
      max: 25,
      min: 1,
      step: 0.5,
      unit: "rad/s",
    },
  ],
  payload: [
    {
      defaultValue: "on-impact",
      explanation:
        "Projectile lifecycle hook that triggers this nested payload.",
      key: "hook",
      kind: "enum",
      label: "Trigger Hook",
      options: PAYLOAD_HOOK_OPTIONS,
    },
    {
      defaultValue: "frost-nova",
      explanation: "Nested effect executed when the hook fires.",
      key: "effectId",
      kind: "enum",
      label: "Effect ID",
      options: PAYLOAD_EFFECT_OPTIONS,
    },
    {
      defaultValue: 0.75,
      explanation: "Payload damage ratio relative to parent projectile.",
      key: "damageRatio",
      kind: "number",
      label: "Damage Ratio",
      max: 3,
      min: 0.1,
      step: 0.05,
      unit: "x",
    },
    {
      defaultValue: 2.4,
      explanation: "Effect area radius in world units.",
      key: "radius",
      kind: "number",
      label: "Radius",
      max: 6,
      min: 0.5,
      step: 0.1,
      unit: "u",
    },
    {
      defaultValue: false,
      explanation:
        "Whether nested child payloads may trigger further payloads.",
      key: "canChain",
      kind: "boolean",
      label: "Allow Chaining",
    },
  ],
  satellite: [
    {
      defaultValue: 2,
      explanation: "Number of orbiting mini-orbs revolving around the shot.",
      key: "count",
      kind: "number",
      label: "Orb Count",
      max: 6,
      min: 1,
      step: 1,
    },
    {
      defaultValue: 0.95,
      explanation: "Orbit radius around the parent projectile.",
      key: "orbitRadius",
      kind: "number",
      label: "Orbit Radius",
      max: 4,
      min: 0.3,
      step: 0.05,
      unit: "u",
    },
    {
      defaultValue: 7.5,
      explanation: "Angular velocity of orbiting satellite orbs.",
      key: "angularSpeedRadPerSec",
      kind: "number",
      label: "Angular Speed",
      max: 20,
      min: 1,
      step: 0.5,
      unit: "rad/s",
    },
    {
      defaultValue: 0.35,
      explanation: "Damage ratio dealt per satellite orb hit.",
      key: "damageRatio",
      kind: "number",
      label: "Damage Ratio",
      max: 2,
      min: 0.1,
      step: 0.05,
      unit: "x",
    },
  ],
  spiral: [
    {
      defaultValue: 0.75,
      explanation: "Radius of the coil around the advancing centerline.",
      key: "spiralRadius",
      kind: "number",
      label: "Spiral Radius",
      max: 3,
      min: 0.1,
      step: 0.05,
      unit: "u",
    },
    {
      defaultValue: 8.5,
      explanation: "Angular coil speed around the travel axis.",
      key: "angularSpeedRadPerSec",
      kind: "number",
      label: "Coil Speed",
      max: 25,
      min: 1,
      step: 0.5,
      unit: "rad/s",
    },
  ],
  sticky: [
    {
      defaultValue: 2,
      explanation: "Duration attached before automatic expiry detonation.",
      key: "attachDurationSeconds",
      kind: "number",
      label: "Attach Duration",
      max: 10,
      min: 0.25,
      step: 0.25,
      unit: "s",
    },
    {
      defaultValue: true,
      explanation:
        "Detonate immediately once if the attached target dies early.",
      key: "detonateOnDeath",
      kind: "boolean",
      label: "Detonate on Death",
    },
  ],
  trailing: [
    {
      defaultValue: "flame",
      explanation: "Elemental hazard left along the travel path.",
      key: "hazardKind",
      kind: "enum",
      label: "Hazard Kind",
      options: TRAIL_HAZARD_OPTIONS,
    },
    {
      defaultValue: 0.16,
      explanation: "Seconds between emitted hazard trail segments.",
      key: "intervalSeconds",
      kind: "number",
      label: "Drop Interval",
      max: 2,
      min: 0.05,
      step: 0.02,
      unit: "s",
    },
    {
      defaultValue: 0.85,
      explanation: "Radius of each dropped hazard segment.",
      key: "trailRadius",
      kind: "number",
      label: "Trail Radius",
      max: 3,
      min: 0.25,
      step: 0.05,
      unit: "u",
    },
  ],
  "wall-bounce": [
    {
      defaultValue: 3,
      explanation: "Maximum ricochets off world bounds or wall segments.",
      key: "maxBounces",
      kind: "number",
      label: "Max Bounces",
      max: 10,
      min: 1,
      step: 1,
    },
    {
      defaultValue: 0.2,
      explanation: "Fractional damage bonus gained on each bounce.",
      key: "damageBonusPerBounce",
      kind: "number",
      label: "Bounce Bonus",
      max: 2,
      min: 0,
      step: 0.05,
      unit: "x",
    },
  ],
};

const COMPATIBILITY_RULES: Record<
  ExtendedProjectileBehaviorKind,
  PowerCompatibilityRule
> = {
  accelerating: {
    incompatibleWith: ["proj-behavior:mine", "ranged-preset:orbitGuard"],
    reasonByTarget: {
      "proj-behavior:mine":
        "Mines sit stationary and cannot accelerate in flight.",
      "ranged-preset:orbitGuard":
        "Orbit revolves at a fixed speed around you and cannot accelerate.",
    },
    synergyWith: ["proj-behavior:growing", "ranged-preset:pierceTwo"],
  },
  converging: {
    autoFixFeatureId: "ranged-preset:coneTriple",
    incompatibleWith: ["proj-behavior:mine", "ranged-preset:orbitGuard"],
    reasonByTarget: {
      "proj-behavior:mine":
        "Mines sit stationary and cannot converge toward a focus point.",
      "ranged-preset:coneTriple":
        "Converging bends multiple fanned projectiles toward a shared focus point; add a multi-shot pattern such as Cone x3.",
      "ranged-preset:orbitGuard":
        "Orbit revolves around you and cannot converge toward a focus point.",
    },
    requiresAnyOf: [
      "ranged-preset:coneTriple",
      "ranged-preset:ringBurst",
      "ranged-preset:staggeredBurst",
    ],
    synergyWith: ["ranged-preset:coneTriple", "proj-behavior:growing"],
  },
  "delayed-explosion": {
    situationalNote:
      "Works standalone (detonates at the impact spot after the delay) or attached to moving foes when paired with Sticky.",
    synergyWith: ["proj-behavior:sticky", "proj-behavior:payload"],
  },
  growing: {
    incompatibleWith: ["proj-behavior:mine", "ranged-preset:orbitGuard"],
    reasonByTarget: {
      "proj-behavior:mine":
        "Mines do not travel, so distance-based Growing never scales.",
      "ranged-preset:orbitGuard":
        "Orbit uses a fixed radius around you instead of travel distance.",
    },
    synergyWith: [
      "proj-behavior:accelerating",
      "proj-behavior:wall-bounce",
      "ranged-preset:farRange",
    ],
  },
  intercepting: {
    synergyWith: ["ranged-preset:orbitGuard", "proj-behavior:lingering"],
  },
  lingering: {
    incompatibleWith: [
      "proj-behavior:mine",
      "proj-behavior:sticky",
      "ranged-preset:orbitGuard",
    ],
    reasonByTarget: {
      "proj-behavior:mine":
        "Mines already wait stationary in place until triggered.",
      "proj-behavior:sticky":
        "Sticky latches onto a target while Lingering hovers at max range.",
      "ranged-preset:orbitGuard":
        "Orbit revolves around you continuously and never stops to linger.",
    },
    synergyWith: ["proj-behavior:intercepting", "proj-behavior:satellite"],
  },
  mine: {
    incompatibleWith: [
      "proj-behavior:accelerating",
      "proj-behavior:converging",
      "proj-behavior:growing",
      "proj-behavior:lingering",
      "proj-behavior:oscillating",
      "proj-behavior:spiral",
      "proj-behavior:sticky",
      "proj-behavior:trailing",
      "proj-behavior:wall-bounce",
      "ranged-preset:boomerang",
      "ranged-preset:chainLightning",
      "ranged-preset:farRange",
      "ranged-preset:fastBolt",
      "ranged-preset:homing",
      "ranged-preset:orbitGuard",
      "ranged-preset:pierceTwo",
      "ranged-preset:recallBlade",
      "ranged-preset:splitShards",
    ],
    synergyWith: ["proj-behavior:payload", "proj-behavior:delayed-explosion"],
  },
  "orbit-seeker": {
    autoFixFeatureId: "ranged-preset:homing",
    incompatibleWith: [
      "proj-behavior:lingering",
      "proj-behavior:mine",
      "ranged-preset:boomerang",
      "ranged-preset:orbitGuard",
      "ranged-preset:recallBlade",
    ],
    reasonByTarget: {
      "ranged-preset:homing":
        "Orbit Seeker needs Homing so orbiting projectiles lock onto and chase enemies entering range.",
      "ranged-preset:orbitGuard":
        "Orbit Seeker already provides its own guard orbit before breaking out to home on targets.",
    },
    requiresAnyOf: ["ranged-preset:homing"],
    synergyWith: [
      "ranged-preset:homing",
      "proj-behavior:sticky",
      "proj-behavior:delayed-explosion",
    ],
  },
  oscillating: {
    incompatibleWith: [
      "proj-behavior:mine",
      "proj-behavior:spiral",
      "ranged-preset:orbitGuard",
    ],
    reasonByTarget: {
      "proj-behavior:spiral":
        "Pick one lateral flight path: Oscillating (sine wave) or Spiral (coil).",
    },
    synergyWith: ["proj-behavior:trailing", "proj-behavior:satellite"],
  },
  payload: {
    synergyWith: [
      "proj-behavior:wall-bounce",
      "proj-behavior:sticky",
      "proj-behavior:mine",
    ],
  },
  satellite: {
    synergyWith: ["proj-behavior:lingering", "proj-behavior:oscillating"],
  },
  spiral: {
    incompatibleWith: [
      "proj-behavior:mine",
      "proj-behavior:oscillating",
      "ranged-preset:orbitGuard",
    ],
    reasonByTarget: {
      "proj-behavior:oscillating":
        "Pick one lateral flight path: Spiral (coil) or Oscillating (sine wave).",
    },
    synergyWith: ["proj-behavior:trailing", "ranged-preset:pierceTwo"],
  },
  sticky: {
    incompatibleWith: [
      "proj-behavior:lingering",
      "proj-behavior:mine",
      "ranged-preset:boomerang",
      "ranged-preset:orbitGuard",
      "ranged-preset:recallBlade",
    ],
    reasonByTarget: {
      "ranged-preset:boomerang":
        "Sticky latches onto a target or the ground and cannot boomerang back.",
      "ranged-preset:orbitGuard":
        "Sticky latches onto a hit target instead of orbiting around you.",
      "ranged-preset:recallBlade":
        "Sticky latches onto a target or the ground and cannot be recalled.",
    },
    synergyWith: ["proj-behavior:delayed-explosion", "proj-behavior:payload"],
  },
  trailing: {
    incompatibleWith: ["proj-behavior:mine"],
    reasonByTarget: {
      "proj-behavior:mine":
        "Mines sit stationary and cannot leave a hazard trail behind.",
    },
    synergyWith: [
      "proj-behavior:wall-bounce",
      "proj-behavior:oscillating",
      "proj-behavior:spiral",
    ],
  },
  "wall-bounce": {
    incompatibleWith: ["proj-behavior:mine", "ranged-preset:orbitGuard"],
    reasonByTarget: {
      "proj-behavior:mine": "Mines sit stationary and cannot bounce off walls.",
      "ranged-preset:orbitGuard":
        "Orbit follows a fixed circle around you and cannot bounce off walls.",
    },
    synergyWith: [
      "proj-behavior:growing",
      "proj-behavior:payload",
      "proj-behavior:trailing",
    ],
  },
};

const CUE_COLOR_BY_KIND: Record<ExtendedProjectileBehaviorKind, string> = {
  accelerating: "#fbbf24",
  converging: "#38bdf8",
  "delayed-explosion": "#f97316",
  growing: "#a855f7",
  intercepting: "#22c55e",
  lingering: "#6366f1",
  mine: "#ef4444",
  "orbit-seeker": "#eab308",
  oscillating: "#06b6d4",
  payload: "#ec4899",
  satellite: "#8b5cf6",
  spiral: "#0ea5e9",
  sticky: "#84cc16",
  trailing: "#f59e0b",
  "wall-bounce": "#14b8a6",
};

const CUE_KIND_BY_BEHAVIOR: Record<
  ExtendedProjectileBehaviorKind,
  PowerVisualCue["kind"]
> = {
  accelerating: "trail-segment",
  converging: "beam",
  "delayed-explosion": "aftershock-ring",
  growing: "field-ring",
  intercepting: "field-ring",
  lingering: "field-ring",
  mine: "field-ring",
  "orbit-seeker": "field-ring",
  oscillating: "trail-segment",
  payload: "reaction-pop",
  satellite: "field-ring",
  spiral: "trail-segment",
  sticky: "status-badge",
  trailing: "trail-segment",
  "wall-bounce": "ground-bounce-ring",
};

const ALL_BEHAVIOR_KINDS = Object.keys(
  PROJECTILE_BEHAVIOR_CATALOG,
) as ExtendedProjectileBehaviorKind[];

function getExampleTargetMode(
  kind: ExtendedProjectileBehaviorKind,
): PowerEffectNode["targetMode"] {
  if (kind === "mine" || kind === "delayed-explosion" || kind === "lingering") {
    return "enemies-in-radius";
  }
  return "hit-target";
}

function getExampleTiming(
  kind: ExtendedProjectileBehaviorKind,
): PowerEffectNode["timing"] {
  if (kind === "sticky" || kind === "delayed-explosion") return "on-impact";
  if (kind === "wall-bounce") return "on-bounce";
  return "on-cast";
}

function getCueLayer(
  kind: ExtendedProjectileBehaviorKind,
): PowerVisualCue["layer"] {
  if (
    kind === "trailing" ||
    kind === "oscillating" ||
    kind === "spiral" ||
    kind === "accelerating"
  ) {
    return "trail";
  }
  return "travel";
}

function buildExampleRecipe(kind: ExtendedProjectileBehaviorKind): PowerRecipe {
  const meta = PROJECTILE_BEHAVIOR_CATALOG[kind];
  const nodes: PowerEffectNode[] = [];

  if (kind === "converging") {
    nodes.push({
      category: "preset",
      featureId: "ranged-preset:coneTriple",
      nodeId: `ex-${kind}-cone`,
      params: {},
      timing: "on-cast",
    });
  }

  const defaultParams: Record<string, boolean | number | string> = {};
  for (const param of PARAMETER_SPECS[kind]) {
    defaultParams[param.key] = param.defaultValue;
  }

  if (kind === "orbit-seeker") {
    nodes.push({
      category: "preset",
      featureId: "ranged-preset:homing",
      nodeId: "ex-orbit-seeker-homing",
      originMode: "caster",
      params: {},
      targetMode: "hit-target",
      timing: "on-cast",
    });
  }

  nodes.push({
    category: "behavior",
    featureId: `proj-behavior:${kind}`,
    nodeId: `ex-${kind}-node`,
    originMode: "impact-point",
    params: defaultParams,
    targetMode: getExampleTargetMode(kind),
    timing: getExampleTiming(kind),
  });

  if (kind === "sticky") {
    nodes.push({
      category: "behavior",
      featureId: "proj-behavior:delayed-explosion",
      nodeId: "ex-sticky-delay",
      originMode: "impact-point",
      params: { damageMultiplier: 1.5, delaySeconds: 0.8, radius: 2.2 },
      targetMode: "enemies-in-radius",
      timing: "on-impact",
    });
  }

  return {
    activation: { mode: "active-press" },
    costs: { cooldownSeconds: 1.5, manaCost: 10, maxCharges: 1 },
    delivery: "projectile",
    description: `${meta.label}: ${meta.hint}.`,
    geometry: {
      count: kind === "converging" ? 3 : 1,
      pattern: kind === "converging" ? "cone" : "single",
      radius: 0.35,
      range: 8.5,
      spreadRad: kind === "converging" ? 0.52 : undefined,
    },
    id: `example-proj-${kind}`,
    name: `${meta.label} Bolt`,
    nodes,
    presentation: {
      accentColor: CUE_COLOR_BY_KIND[kind],
      stageCues: ["cast", "travel", "hit", `proj-${kind}`],
    },
    schemaVersion: POWER_RECIPE_SCHEMA_VERSION,
    source: "ability",
    tags: ["ability", "ranged", "b1-example", kind],
    targeting: { maxRange: 8.5, mode: "aim-direction" },
  };
}

/** Valid JSON-safe example recipes demonstrating every B1 projectile behavior. */
export const PROJECTILE_EXAMPLE_RECIPES: readonly PowerRecipe[] =
  ALL_BEHAVIOR_KINDS.map((kind) => buildExampleRecipe(kind));

function createDescriptor(
  kind: ExtendedProjectileBehaviorKind,
): PowerNodeDescriptor {
  const entry = PROJECTILE_BEHAVIOR_CATALOG[kind];
  const featureId = `proj-behavior:${kind}`;
  const exampleRecipeId = `example-proj-${kind}`;

  return {
    applicableSources: ["ability", "companion"],
    category: "behavior",
    compatibility: COMPATIBILITY_RULES[kind],
    compileStep: (
      stats: CompiledPowerStats,
      node: PowerEffectNode,
    ): CompiledPowerStats => {
      const behavior = buildProjectileBehaviorFromNode(kind, node);
      const provided = new Set(stats.providesTags);
      provided.add(`proj-behavior:${kind}`);
      if (kind === "sticky") provided.add("sticky-anchor");
      if (kind === "mine") provided.add("stationary-trap");
      if (kind === "satellite") provided.add("orbiting-satellites");
      return {
        ...stats,
        projectileBehaviors: [...stats.projectileBehaviors, behavior],
        providesTags: [...provided],
      };
    },
    exampleRecipeId,
    explanation: entry.hint,
    id: featureId,
    label: entry.label,
    parameters: PARAMETER_SPECS[kind],
    presentationCue: `proj-${kind}`,
    providesTags: [`proj-behavior:${kind}`],
    runtimeHandler: (ctx: PowerNodeRuntimeContext): PowerNodeRuntimeDelta => {
      const eventKind =
        kind === "payload" ? "payload-fired" : "projectile-spawned";
      return {
        emittedEvents: [
          {
            kind: eventKind,
            tags: [featureId, entry.category],
            targetId: ctx.targetEnemyId,
          },
        ],
        spawnedCues: [
          {
            color: CUE_COLOR_BY_KIND[kind],
            durationSeconds: 0.35,
            kind: CUE_KIND_BY_BEHAVIOR[kind],
            label: entry.label,
            layer: getCueLayer(kind),
            origin: { ...ctx.origin },
            radius: Math.max(0.4, ctx.compiled.radius),
            remainingSeconds: 0.35,
          },
        ],
      };
    },
    status: "verified",
  };
}

/** Canonical verified `PowerNodeDescriptor` list for all 14 `proj-behavior:*` IDs. */
export const PROJECTILE_NODE_DESCRIPTORS: readonly PowerNodeDescriptor[] =
  ALL_BEHAVIOR_KINDS.map((kind) => createDescriptor(kind));
