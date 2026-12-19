import type {
  CompiledPowerStatusSpec,
  PowerRecipe,
  PowerVisualCue,
} from "./powerLab/types";
import type { ExtendedStatusId } from "./statusReactions";
import type { GridPoint } from "./wandererSimulation";

/** Maximum number of simultaneous active beams stepped per simulation tick. */
export const MAX_ACTIVE_BEAMS = 6;

/** ID prefix used for continuously refreshed sustained-beam visual cues. */
export const LIVE_BEAM_CUE_PREFIX = "beam-live:";

/** Float tolerance so `N * (1/30)` ticks expire cleanly on the exact target duration. */
const DURATION_EPSILON = 1e-6;

/** Composable beam modifier inspired by Echoes of Mystralia's Exae Aura & spellcrafting. */
export type BeamModifier =
  | {
      /** Sustains the beam across `durationSeconds`, ticking every `tickIntervalSeconds`. */
      durationSeconds?: number;
      kind: "continuous";
      tickIntervalSeconds?: number;
    }
  | {
      /** Scales damage, width, length, and duration when held to charge before release. */
      damageMultiplierMax?: number;
      durationMultiplierMax?: number;
      kind: "charge";
      lengthMultiplierMax?: number;
      maxChargeSeconds?: number;
      widthMultiplierMax?: number;
    }
  | {
      /** Continuously ramps beam damage and width the longer it stays active. */
      kind: "ramp-up";
      maxDamageMultiplier?: number;
      maxWidthMultiplier?: number;
    }
  | {
      /** Triggers a radial Overflow burst around the caster when the full beam cycle completes. */
      burstRadius?: number;
      damageMultiplier?: number;
      kind: "overflow";
    }
  | {
      /** Expands beam width and length for bigger area coverage. */
      kind: "area";
      lengthMultiplier?: number;
      widthMultiplier?: number;
    }
  | {
      /** Increases maximum beam travel length. */
      kind: "range";
      multiplier: number;
    }
  | {
      /** Splits the cast into multiple rays fanned evenly across `spreadRad`. */
      count: number;
      kind: "multi-beam";
      spreadRad?: number;
    }
  | {
      /** Rotates active beam(s) smoothly around the caster while channeling. */
      angularSpeedRadPerSec?: number;
      kind: "sweeping";
    }
  | {
      /** Every hit arcs chain lightning to nearby unhit targets. */
      damageRatio?: number;
      kind: "static-arc";
      maxTargets?: number;
      radius?: number;
    };

/** Canonical key names for `BEAM_MODIFIER_PRESETS`. */
export type BeamPresetKey = keyof typeof BEAM_MODIFIER_PRESETS;

/** Compiled beam behavior specification consumed identically by preview and live combat. */
export interface BeamSkillSpec {
  baseLength: number;
  baseWidth: number;
  beamCount: number;
  charge: {
    damageMultiplierMax: number;
    durationMultiplierMax: number;
    lengthMultiplierMax: number;
    maxChargeSeconds: number;
    widthMultiplierMax: number;
  } | null;
  coneSpreadRad: number;
  durationSeconds: number;
  isContinuous: boolean;
  maxWallReflections: number;
  overflowBurstRadius: number;
  overflowDamageMultiplier: number;
  rampDamageMultiplierMax: number;
  rampWidthMultiplierMax: number;
  reflectionDamageBonus: number;
  staticArcDamageRatio: number;
  staticArcRadius: number;
  staticArcTargets: number;
  sweepRadPerSec: number;
  tickIntervalSeconds: number;
}

/** Runtime state for an active sustained, sweeping, ramping, or overflowing beam. */
export interface ActiveBeamState {
  actorId: string;
  aimDir: GridPoint;
  baseDamage: number;
  castId: string;
  color: string;
  critChance: number;
  critMultiplier: number;
  elapsedSeconds: number;
  id: string;
  impactStatusSpecs?: CompiledPowerStatusSpec[];
  impactStatuses: ExtendedStatusId[];
  overflowConsumed: boolean;
  recipeId: string;
  recipeName: string;
  spec: BeamSkillSpec;
  tags: string[];
  tickAccumulator: number;
}

/** Safe baseline beam specification matching an un-modified piercing ray. */
export const BASE_BEAM_SKILL_SPEC: BeamSkillSpec = {
  baseLength: 7.5,
  baseWidth: 0.7,
  beamCount: 1,
  charge: null,
  coneSpreadRad: 0,
  durationSeconds: 0.35,
  isContinuous: false,
  maxWallReflections: 2,
  overflowBurstRadius: 0,
  overflowDamageMultiplier: 0,
  rampDamageMultiplierMax: 1,
  rampWidthMultiplierMax: 1,
  reflectionDamageBonus: 0.2,
  staticArcDamageRatio: 0,
  staticArcRadius: 3.5,
  staticArcTargets: 0,
  sweepRadPerSec: 0,
  tickIntervalSeconds: 0.22,
};

/**
 * Canonical catalog of composable beam modifiers inspired by Echoes of Mystralia's
 * Exae Aura beam spell (continuous channel, overflow, ramp-up, area, multi-beam,
 * sweeping rotation, static chain arcs, and hold-to-charge).
 */
export const BEAM_MODIFIER_PRESETS = {
  charge: {
    damageMultiplierMax: 2.2,
    durationMultiplierMax: 1.4,
    kind: "charge",
    lengthMultiplierMax: 1.45,
    maxChargeSeconds: 1.2,
    widthMultiplierMax: 1.6,
  },
  continuous: {
    durationSeconds: 2.0,
    kind: "continuous",
    tickIntervalSeconds: 0.22,
  },
  farReach: {
    kind: "range",
    multiplier: 1.5,
  },
  multiCone: {
    count: 3,
    kind: "multi-beam",
    spreadRad: 0.72,
  },
  overflow: {
    burstRadius: 3.6,
    damageMultiplier: 2.0,
    kind: "overflow",
  },
  rampUp: {
    kind: "ramp-up",
    maxDamageMultiplier: 2.2,
    maxWidthMultiplier: 1.8,
  },
  staticArc: {
    damageRatio: 0.55,
    kind: "static-arc",
    maxTargets: 2,
    radius: 3.6,
  },
  sweeping: {
    angularSpeedRadPerSec: 1.9,
    kind: "sweeping",
  },
  wideBeam: {
    kind: "area",
    lengthMultiplier: 1.2,
    widthMultiplier: 1.65,
  },
} as const satisfies Record<string, BeamModifier>;

/** Concise Build-tab display labels and hints for every beam preset. */
export const BEAM_PRESET_LABELS: Record<
  BeamPresetKey,
  { hint: string; label: string }
> = {
  charge: { hint: "Hold scales dmg, width, length & time", label: "Charge" },
  continuous: {
    hint: "Sustained 2.0s ray ticking every 0.22s",
    label: "Continuous",
  },
  farReach: { hint: "+50% beam travel length", label: "Long Ray" },
  multiCone: { hint: "Fans out 3 piercing beams in a cone", label: "Cone ×3" },
  overflow: {
    hint: "Full cycle erupts in a radial burst",
    label: "Overflow",
  },
  rampUp: {
    hint: "Grows up to 2.2× dmg & 1.8× width over time",
    label: "Power Up",
  },
  staticArc: {
    hint: "Hits arc chain lightning to nearby foes",
    label: "Static Chain",
  },
  sweeping: {
    hint: "Rotates the beam continuously around you",
    label: "Sweeping",
  },
  wideBeam: {
    hint: "+65% beam width & +20% length",
    label: "Wide Area",
  },
};

/** Ordered list of all beam preset keys. */
export const ALL_BEAM_PRESET_KEYS = Object.keys(
  BEAM_MODIFIER_PRESETS,
) as BeamPresetKey[];

/**
 * Composes an ordered list of `BeamModifier`s onto a base `BeamSkillSpec`.
 * Pure and deterministic so preview and live combat resolve identically.
 * @param base - Starting beam spec
 * @param modifiers - Ordered modifiers to apply
 * @returns Effective `BeamSkillSpec`
 */
export function composeBeamSpec(
  base: BeamSkillSpec,
  modifiers: readonly BeamModifier[],
): BeamSkillSpec {
  let next: BeamSkillSpec = {
    ...base,
    charge: base.charge ? { ...base.charge } : null,
  };

  for (const mod of modifiers) {
    if (mod.kind === "continuous") {
      next = {
        ...next,
        durationSeconds: Math.max(
          next.durationSeconds,
          mod.durationSeconds ?? 2.0,
        ),
        isContinuous: true,
        tickIntervalSeconds: Math.max(0.08, mod.tickIntervalSeconds ?? 0.22),
      };
    } else if (mod.kind === "charge") {
      next = {
        ...next,
        charge: {
          damageMultiplierMax: Math.max(1, mod.damageMultiplierMax ?? 2.2),
          durationMultiplierMax: Math.max(1, mod.durationMultiplierMax ?? 1.4),
          lengthMultiplierMax: Math.max(1, mod.lengthMultiplierMax ?? 1.45),
          maxChargeSeconds: Math.max(0.2, mod.maxChargeSeconds ?? 1.2),
          widthMultiplierMax: Math.max(1, mod.widthMultiplierMax ?? 1.6),
        },
      };
    } else if (mod.kind === "ramp-up") {
      next = {
        ...next,
        rampDamageMultiplierMax: Math.max(
          next.rampDamageMultiplierMax,
          mod.maxDamageMultiplier ?? 2.2,
        ),
        rampWidthMultiplierMax: Math.max(
          next.rampWidthMultiplierMax,
          mod.maxWidthMultiplier ?? 1.8,
        ),
      };
    } else if (mod.kind === "overflow") {
      next = {
        ...next,
        overflowBurstRadius: Math.max(
          next.overflowBurstRadius,
          mod.burstRadius ?? 3.6,
        ),
        overflowDamageMultiplier: Math.max(
          next.overflowDamageMultiplier,
          mod.damageMultiplier ?? 2.0,
        ),
      };
    } else if (mod.kind === "area") {
      next = {
        ...next,
        baseLength: next.baseLength * Math.max(0.5, mod.lengthMultiplier ?? 1),
        baseWidth: next.baseWidth * Math.max(0.5, mod.widthMultiplier ?? 1.65),
      };
    } else if (mod.kind === "range") {
      next = {
        ...next,
        baseLength: next.baseLength * Math.max(0.3, mod.multiplier),
      };
    } else if (mod.kind === "multi-beam") {
      next = {
        ...next,
        beamCount: Math.max(next.beamCount, Math.max(1, Math.round(mod.count))),
        coneSpreadRad: Math.max(next.coneSpreadRad, mod.spreadRad ?? 0.72),
      };
    } else if (mod.kind === "sweeping") {
      next = {
        ...next,
        sweepRadPerSec: mod.angularSpeedRadPerSec ?? 1.9,
      };
    } else if (mod.kind === "static-arc") {
      next = {
        ...next,
        staticArcDamageRatio: Math.max(
          next.staticArcDamageRatio,
          mod.damageRatio ?? 0.55,
        ),
        staticArcRadius: Math.max(next.staticArcRadius, mod.radius ?? 3.6),
        staticArcTargets: Math.max(
          next.staticArcTargets,
          Math.max(1, Math.round(mod.maxTargets ?? 2)),
        ),
      };
    }
  }

  // Sweeping, ramp-up, and overflow need a multi-tick lifecycle even if the user
  // didn't explicitly toggle `continuous`.
  if (
    !next.isContinuous &&
    (next.sweepRadPerSec !== 0 ||
      next.rampDamageMultiplierMax > 1 ||
      next.rampWidthMultiplierMax > 1 ||
      next.overflowDamageMultiplier > 0)
  ) {
    next = {
      ...next,
      durationSeconds: Math.max(next.durationSeconds, 1.5),
      isContinuous: true,
    };
  }

  return next;
}

/**
 * Scales a `BeamSkillSpec` and base damage by normalized hold-to-charge ratio `[0, 1]`.
 * @param spec - Effective beam spec
 * @param baseDamage - Uncharged beam tick damage
 * @param chargeRatio - Clamped charge ratio `[0, 1]`
 * @returns Scaled spec and scaled damage
 */
export function applyChargeToBeamSpec(
  spec: BeamSkillSpec,
  baseDamage: number,
  chargeRatio: number,
): { damage: number; spec: BeamSkillSpec } {
  const ratio = Math.max(0, Math.min(1, chargeRatio));
  if (!spec.charge || ratio <= 0) {
    return { damage: baseDamage, spec };
  }
  const lerp = (max: number) => 1 + (max - 1) * ratio;
  return {
    damage: Math.max(
      1,
      Math.round(baseDamage * lerp(spec.charge.damageMultiplierMax)),
    ),
    spec: {
      ...spec,
      baseLength: spec.baseLength * lerp(spec.charge.lengthMultiplierMax),
      baseWidth: spec.baseWidth * lerp(spec.charge.widthMultiplierMax),
      durationSeconds:
        spec.durationSeconds * lerp(spec.charge.durationMultiplierMax),
    },
  };
}

/**
 * Returns the ramp multipliers at `elapsedSeconds` inside a beam's cycle.
 * @param spec - Beam spec containing ramp targets
 * @param elapsedSeconds - Elapsed beam runtime
 * @returns Smooth damage and width multipliers (`>= 1`)
 */
export function evaluateBeamRamp(
  spec: BeamSkillSpec,
  elapsedSeconds: number,
): { damageMultiplier: number; progress: number; widthMultiplier: number } {
  const duration = Math.max(0.05, spec.durationSeconds);
  const progress = Math.max(0, Math.min(1, elapsedSeconds / duration));
  return {
    damageMultiplier: 1 + (spec.rampDamageMultiplierMax - 1) * progress,
    progress,
    widthMultiplier: 1 + (spec.rampWidthMultiplierMax - 1) * progress,
  };
}

/**
 * Computes unit direction vectors for every ray emitted by a beam cast at
 * `elapsedSeconds`, applying multi-beam cone spread and sweeping rotation.
 * @param aimDir - Initial cast aim vector
 * @param spec - Effective beam spec
 * @param elapsedSeconds - Elapsed beam time driving sweep rotation
 * @returns Array of normalized ray direction vectors
 */
export function computeBeamRayDirections(
  aimDir: GridPoint,
  spec: BeamSkillSpec,
  elapsedSeconds: number,
): GridPoint[] {
  const len = Math.hypot(aimDir.x, aimDir.y);
  const baseAngle = len > 1e-6 ? Math.atan2(aimDir.y, aimDir.x) : 0;
  const sweepOffset = spec.sweepRadPerSec * Math.max(0, elapsedSeconds);
  const count = Math.max(1, Math.round(spec.beamCount));
  const directions: GridPoint[] = [];

  for (let i = 0; i < count; i += 1) {
    const spreadOffset =
      count === 1
        ? 0
        : (i / (count - 1) - 0.5) * Math.max(0.1, spec.coneSpreadRad);
    const angle = baseAngle + sweepOffset + spreadOffset;
    directions.push({ x: Math.cos(angle), y: Math.sin(angle) });
  }

  return directions;
}

/**
 * Advances an active sustained beam by `dtSeconds`, reporting whether a damage
 * tick fired, whether the beam expired, and whether its Overflow burst triggered.
 * @param beam - Current active beam state
 * @param dtSeconds - Elapsed time step in seconds
 * @returns Updated beam (or `null` if finished), tick flag, and overflow flag
 */
export function stepActiveBeamState(
  beam: ActiveBeamState,
  dtSeconds: number,
): {
  beam: ActiveBeamState | null;
  overflowTriggered: boolean;
  tickFired: boolean;
} {
  const dt = Math.max(0, dtSeconds);
  const nextElapsed = beam.elapsedSeconds + dt;
  const interval = Math.max(0.08, beam.spec.tickIntervalSeconds);
  let nextAcc = beam.tickAccumulator + dt;
  let tickFired = false;

  if (nextAcc >= interval - 1e-9) {
    nextAcc = Math.max(0, nextAcc - interval);
    tickFired = true;
  }

  if (nextElapsed >= beam.spec.durationSeconds - DURATION_EPSILON) {
    const overflowTriggered =
      !beam.overflowConsumed &&
      beam.spec.overflowDamageMultiplier > 0 &&
      beam.spec.overflowBurstRadius > 0;
    return { beam: null, overflowTriggered, tickFired };
  }

  return {
    beam: {
      ...beam,
      elapsedSeconds: nextElapsed,
      tickAccumulator: nextAcc,
    },
    overflowTriggered: false,
    tickFired,
  };
}

/**
 * Returns the deterministic cue ID prefix shared by a sustained beam's live visual segments.
 * @param beamId - Active beam state ID
 * @returns Cue ID prefix
 */
export function getLiveBeamCuePrefix(beamId: string): string {
  return `${LIVE_BEAM_CUE_PREFIX}${beamId}:`;
}

/**
 * Extracts the composed `BeamSkillSpec` from a beam `PowerRecipe` so preview,
 * compilation, and live hold-to-charge share identical parameters.
 * @param recipe - Beam recipe to inspect
 * @returns Composed `BeamSkillSpec`
 */
export function getBeamSpecFromRecipe(recipe: PowerRecipe): BeamSkillSpec {
  const modifiers: BeamModifier[] = [];
  for (const node of recipe.nodes) {
    if (!node.featureId.startsWith("beam-preset:")) continue;
    const key = node.featureId.slice("beam-preset:".length);
    if (key in BEAM_MODIFIER_PRESETS) {
      modifiers.push(BEAM_MODIFIER_PRESETS[key as BeamPresetKey]);
    }
  }
  const baseLength = Math.max(
    1,
    recipe.geometry.range || BASE_BEAM_SKILL_SPEC.baseLength,
  );
  const baseWidth = Math.max(
    0.35,
    recipe.geometry.radius || BASE_BEAM_SKILL_SPEC.baseWidth,
  );
  return composeBeamSpec(
    { ...BASE_BEAM_SKILL_SPEC, baseLength, baseWidth },
    modifiers,
  );
}

/** Preview timing plan ensuring the full charge, beam cycle, and Overflow burst stay visible. */
export interface BeamPreviewTiming {
  activeSeconds: number;
  chargeRatioOnRelease: number;
  chargeSeconds: number;
  spec: BeamSkillSpec;
  tailSeconds: number;
  totalSeconds: number;
}

/**
 * Computes how long a beam preview should run so charge windup, full beam
 * duration, and any Overflow burst always play to completion.
 * @param recipe - Beam recipe to preview
 * @returns Timing breakdown in seconds
 */
export function getBeamPreviewTiming(recipe: PowerRecipe): BeamPreviewTiming {
  const spec = getBeamSpecFromRecipe(recipe);
  const hasCharge = spec.charge !== null;
  const chargeRatioOnRelease = hasCharge ? 1 : 0;
  const chargeSeconds = spec.charge ? spec.charge.maxChargeSeconds : 0;
  const charged = applyChargeToBeamSpec(spec, 1, chargeRatioOnRelease);
  const activeSeconds = charged.spec.isContinuous
    ? charged.spec.durationSeconds
    : Math.max(0.45, charged.spec.durationSeconds);
  const tailSeconds = charged.spec.overflowDamageMultiplier > 0 ? 0.65 : 0.35;
  const rawTotal = chargeSeconds + activeSeconds + tailSeconds;
  const totalSeconds = Math.max(2.0, Math.min(6.0, rawTotal));
  return {
    activeSeconds,
    chargeRatioOnRelease,
    chargeSeconds,
    spec: charged.spec,
    tailSeconds,
    totalSeconds,
  };
}

/**
 * Builds the canonical `beam-charge` visual cue showing the converging ring,
 * growing muzzle orb, and expanding aim corridor while charging a beam.
 * @param origin - Caster world position
 * @param aimDir - Normalized or raw aim vector
 * @param spec - Base (uncharged) beam specification containing `.charge`
 * @param chargeRatio - Normalized charge progress in `[0, 1]`
 * @param color - Base beam accent color
 * @returns Visual cue payload without `id`
 */
export function buildBeamChargeVisualCue(
  origin: GridPoint,
  aimDir: GridPoint,
  spec: BeamSkillSpec,
  chargeRatio: number,
  color: string,
): Omit<PowerVisualCue, "id"> {
  const ratio = Math.max(0, Math.min(1, chargeRatio));
  const scaled = applyChargeToBeamSpec(spec, 1, ratio).spec;
  const len = Math.hypot(aimDir.x, aimDir.y);
  const dir =
    len > 1e-6 ? { x: aimDir.x / len, y: aimDir.y / len } : { x: 1, y: 0 };
  const pct = Math.round(ratio * 100);
  return {
    color: ratio >= 0.99 ? "#facc15" : color,
    durationSeconds: 0.12,
    kind: "beam-charge",
    label: ratio >= 0.99 ? "MAX CHARGE!" : `Charging ${pct}%`,
    layer: "charge",
    origin: { ...origin },
    progress: ratio,
    radius: Math.max(0.2, scaled.baseWidth / 2),
    remainingSeconds: 0.12,
    target: {
      x: origin.x + dir.x * scaled.baseLength,
      y: origin.y + dir.y * scaled.baseLength,
    },
  };
}
