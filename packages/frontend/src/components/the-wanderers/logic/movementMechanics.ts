import type {
  MeleeStatusApplication,
  MeleeStatusEffectId,
} from "./meleeSkills";
import type { GridPoint } from "./wandererSimulation";

/** All 24 movement mechanic identifiers. */
export type MovementMechanicKind =
  | "attack-hop"
  | "backstep"
  | "blast-launch"
  | "blink"
  | "bull-rush"
  | "burrow"
  | "cyclone"
  | "dash-clone"
  | "dash-slash"
  | "dash-trail"
  | "delayed-warp"
  | "flicker-strike"
  | "grapple"
  | "leap"
  | "momentum-storage"
  | "perfect-dodge"
  | "phase"
  | "position-swap"
  | "ramming-roll"
  | "reset-dash"
  | "reverse-grapple"
  | "rewind"
  | "shadow-step"
  | "transformation";

/** Metadata catalog for all 24 movement mechanics. */
export const MOVEMENT_MECHANIC_CATALOG: Record<
  MovementMechanicKind,
  { color: string; hint: string; label: string }
> = {
  "attack-hop": {
    color: "#0ea5e9",
    hint: "Quick kiting hop while firing a dart",
    label: "Attack Hop",
  },
  backstep: {
    color: "#6366f1",
    hint: "Leap back & drop shock bombs at origin",
    label: "Retreat Leap",
  },
  "blast-launch": {
    color: "#ef4444",
    hint: "Explode to blast you & foes apart",
    label: "Blast Launch",
  },
  blink: { color: "#a855f7", hint: "Instant short teleport", label: "Blink" },
  "bull-rush": {
    color: "#b45309",
    hint: "Charge & drag foes into a stun shockwave",
    label: "Drag Charge",
  },
  burrow: {
    color: "#a16207",
    hint: "Tunnel underground, disrupt foes & erupt with knockback",
    label: "Burrow",
  },
  cyclone: {
    color: "#06b6d4",
    hint: "Spin & slash nearby foes while traveling",
    label: "Spin Travel",
  },
  "dash-clone": {
    color: "#38bdf8",
    hint: "Leaves decoy clone on dash",
    label: "Dash Clone",
  },
  "dash-slash": {
    color: "#f43f5e",
    hint: "Dash through foes, slashing the path",
    label: "Dash Slash",
  },
  "dash-trail": {
    color: "#f97316",
    hint: "Leaves damaging trail on dash",
    label: "Dash Trail",
  },
  "delayed-warp": {
    color: "#8b5cf6",
    hint: "Send anchor ahead, then warp & burst",
    label: "Delayed Warp",
  },
  "flicker-strike": {
    color: "#d946ef",
    hint: "Chain-teleport strikes across nearby foes",
    label: "Chain Hop",
  },
  grapple: {
    color: "#eab308",
    hint: "Pulls you toward a target",
    label: "Grapple",
  },
  leap: { color: "#22c55e", hint: "Jump over hazards & slam", label: "Leap" },
  "momentum-storage": {
    color: "#0284c7",
    hint: "Movement fuels next attack",
    label: "Momentum Store",
  },
  "perfect-dodge": {
    color: "#facc15",
    hint: "Late dodge rewards bonus",
    label: "Perfect Dodge",
  },
  phase: {
    color: "#818cf8",
    hint: "Pass through foes & walls",
    label: "Phase",
  },
  "position-swap": {
    color: "#ec4899",
    hint: "Swap places with target",
    label: "Position Swap",
  },
  "ramming-roll": {
    color: "#f59e0b",
    hint: "Accelerating ball that knocks foes back",
    label: "Ramming Roll",
  },
  "reset-dash": {
    color: "#10b981",
    hint: "Dash slash; hit refunds 40%, kill resets",
    label: "Reset Dash",
  },
  "reverse-grapple": {
    color: "#f59e0b",
    hint: "Pulls target to you",
    label: "Reverse Grapple",
  },
  rewind: {
    color: "#14b8a6",
    hint: "Return to past pos & HP",
    label: "Rewind",
  },
  "shadow-step": {
    color: "#334155",
    hint: "Blink behind enemy facing",
    label: "Behind Step",
  },
  transformation: {
    color: "#65a30d",
    hint: "Temporary movement form shift",
    label: "Transform",
  },
};

/** Ring-buffer sample recorded for the Rewind mechanic. */
export interface RewindSnapshot {
  health: number;
  position: GridPoint;
  timeSeconds: number;
}

/** Ring-buffer history used by `rewind`. */
export interface RewindBuffer {
  /** Accumulated fractional elapsed time since last fixed-interval sample. */
  lastSampleTimeSeconds?: number;
  maxDurationSeconds: number;
  /** Maximum retained snapshots (hard bound preventing unbounded growth). */
  maxSamples?: number;
  sampleAccumulatorSeconds?: number;
  /** Fixed elapsed-time interval between snapshots (never frame count). */
  sampleIntervalSeconds?: number;
  samples: RewindSnapshot[];
}

/** Default fixed elapsed-time interval between Rewind snapshots in seconds. */
export const DEFAULT_REWIND_SAMPLE_INTERVAL_SECONDS = 0.1;

/** Default hard cap on retained Rewind snapshots. */
export const DEFAULT_REWIND_MAX_SAMPLES = 90;

/** Default cap on active dash trail segments. */
export const MAX_MOVEMENT_TRAIL_SEGMENTS = 16;

/** Default cap on active dash decoy clones. */
export const MAX_DASH_CLONES = 4;

/** Transformation form identifier. */
export type MovementTransformKind = "bat" | "burrow" | "spirit";

/** Form behavior metadata for temporary transformations. */
export const TRANSFORM_FORM_DEFAULTS: Record<
  MovementTransformKind,
  {
    canFlyOverHazards: boolean;
    color: string;
    defaultDurationSeconds: number;
    passesWalls: boolean;
    speedMultiplier: number;
  }
> = {
  bat: {
    canFlyOverHazards: true,
    color: "#4338ca",
    defaultDurationSeconds: 2.5,
    passesWalls: false,
    speedMultiplier: 1.45,
  },
  burrow: {
    canFlyOverHazards: true,
    color: "#854d0e",
    defaultDurationSeconds: 2.0,
    passesWalls: false,
    speedMultiplier: 1.35,
  },
  spirit: {
    canFlyOverHazards: true,
    color: "#818cf8",
    defaultDurationSeconds: 2.2,
    passesWalls: true,
    speedMultiplier: 1.5,
  },
};

/** Live momentum-storage accumulator. */
export interface MomentumStorageState {
  maxStoredPower: number;
  storedPower: number;
}

/** Optional surge dash triggered right after morphing into a transformation form. */
export interface TransformDashState {
  /** Brief morph-in pause before surging forward (seconds). */
  delayRemainingSeconds: number;
  /** Total duration of the surge movement (seconds). */
  durationSeconds: number;
  /** Elapsed seconds spent surging from `from` to `to`. */
  elapsedSeconds: number;
  /** Start point of the surge. */
  from: GridPoint;
  /** End point of the surge. */
  to: GridPoint;
}

/** Optional burn-on-contact aura applied to enemies phased through in transformation form. */
export interface TransformContactBurnState {
  /** Seconds before the same enemy can be re-ignited with contact damage. */
  cooldownSeconds: number;
  /** Burn damage per second as a ratio of current Attack. */
  damagePerSecondRatio: number;
  /** Burn duration in seconds applied to touched enemies. */
  durationSeconds: number;
  /** Remaining contact cooldown per enemy ID. */
  hitCooldowns: Record<string, number>;
}

/** Active temporary phase or transformation state. */
export interface MovementFormState {
  phaseRemainingSeconds: number;
  /** Optional contact burn applied when phasing through enemies while transformed. */
  transformContactBurn?: TransformContactBurnState;
  /** Optional surge dash executed right after morphing into the form. */
  transformDash?: TransformDashState;
  /** Original full duration of the active transformation (`undefined` when inactive). */
  transformDurationSeconds?: number;
  transformKind: MovementTransformKind | null;
  transformRemainingSeconds: number;
  transformSpeedMultiplier: number;
  /** Optional visual theme override for active transformations (e.g. `"beast-shift"`). */
  transformVisualTheme?: string;
}

/** Parabolic jump arc state for the `leap` mechanic. */
export interface LeapState {
  active: boolean;
  /** Live normalized aim direction while charging a held leap. */
  aimDir?: GridPoint;
  /** Air time at minimum (tap) charge in seconds. */
  baseDurationSeconds?: number;
  /** Apex height at minimum (tap) charge in world units. */
  basePeakHeight?: number;
  /** Slam damage ratio at minimum (tap) charge. */
  baseSlamDamageRatio?: number;
  /** Slam radius at minimum (tap) charge in world units. */
  baseSlamRadius?: number;
  /** Elapsed time holding Space before launching (seconds). */
  chargeElapsedSeconds?: number;
  /** Normalized hold charge progress in `[0, 1]`. */
  chargeRatio?: number;
  /** True while holding Space to extend the leap further before launching. */
  charging?: boolean;
  /** Current computed landing distance while charging (world units). */
  currentDistance?: number;
  /** Ability ID whose cooldown is deferred until this leap lands. */
  deferredCooldownAbilityId?: string;
  /** Cooldown seconds to start once this leap lands. */
  deferredCooldownSeconds?: number;
  durationSeconds: number;
  elapsedSeconds: number;
  from: GridPoint;
  height: number;
  /** Enables hold-to-charge distance scaling before launching. */
  holdToCharge?: boolean;
  /** Target point of ground impact for Phoenix Flight before sliding forward into `to`. */
  impactPoint?: GridPoint;
  /** Hold time in seconds required to reach maximum leap distance. */
  maxChargeSeconds?: number;
  /** Maximum leap distance reached at full charge (world units). */
  maxDistance?: number;
  /** Air time at full charge in seconds. */
  maxDurationSeconds?: number;
  /** Apex height reached at full charge (world units). */
  maxPeakHeight?: number;
  /** Slam damage ratio reached at full charge. */
  maxSlamDamageRatio?: number;
  /** Slam radius reached at full charge (world units). */
  maxSlamRadius?: number;
  /** Minimum leap distance on a quick tap (world units). */
  minDistance?: number;
  peakHeight: number;
  /** Set when Space is released to launch a charging leap. */
  releaseRequested?: boolean;
  slamDamageRatio: number;
  slamRadius: number;
  /** Tracks how many forward burning fire-trail segments Phoenix Flight has dropped during its slide. */
  slideSegmentsEmitted?: number;
  /** Tracks whether the Phoenix Flight touchdown impact burst & shake have fired. */
  touchdownEmitted?: boolean;
  to: GridPoint;
  /** Optional visual theme override (`"monolith"` launches sky-high and crashes with tectonic ripples; `"phoenix"` launches high, swoops down to `impactPoint`, and slides forward burning to `to`). */
  visualTheme?: "default" | "monolith" | "phoenix";
}

/** Branching side tendril spawned during a `mycelium` burrow to drop a Seed. */
export interface BurrowOffshoot {
  /** Seconds elapsed since the offshoot branched out (drives smooth animated growth). */
  growSeconds: number;
  /** Root anchor along the main tunnel where this offshoot branches out. */
  origin: GridPoint;
  /** Side offset sign (`-1` or `1`) perpendicular to tunnel travel direction. */
  side: -1 | 1;
  /** Whether this offshoot has already fired its Seed-drop event. */
  spawned: boolean;
  /** Final tip location where the Seed drops. */
  tip: GridPoint;
  /** Normalized burrow progress (`0..1`) when this offshoot branches out. */
  triggerProgress: number;
}

/** Supported visual theme overrides for the `burrow` mechanic. */
export type BurrowVisualTheme =
  "default" | "mycelium" | "obelisk" | "quake" | "worldtree";

/** Underground tunnel state for the `burrow` mechanic. */
export interface BurrowState {
  active: boolean;
  durationSeconds: number;
  elapsedSeconds: number;
  eruptDamageRatio: number;
  eruptKnockbackDist: number;
  eruptRadius: number;
  from: GridPoint;
  /** Branching mycelium offshoots scheduled along a `mycelium` burrow passage. */
  offshoots?: BurrowOffshoot[];
  passDamageRatio: number;
  passedEnemyIds: string[];
  passRadius: number;
  position: GridPoint;
  to: GridPoint;
  /** Optional visual theme override (`"worldtree"` for emerald rootway, `"quake"` for Stone Colossus, `"obelisk"` for Rune Citadel, `"mycelium"` for branching fungal passage). */
  visualTheme?: BurrowVisualTheme;
}

/** Multi-tick animated movement effect tracked inside `PowerLabRuntimeState.activeMovementEffects`. */
export type ActiveMovementEffect =
  | {
      bombs: GridPoint[];
      color?: string;
      damageRatio: number;
      explosionVfx?: string;
      id: string;
      kind: "backstep-bombs";
      label?: string;
      maxFuseSeconds?: number;
      radius: number;
      remainingSeconds: number;
      statusId?: MeleeStatusEffectId | "shock";
      visualSlot?: string;
    }
  | {
      /** Speed increase per second while holding Space (world units/s²). */
      accelPerSecond?: number;
      /** Current normalized heading during held bull-rush steering. */
      aimDir?: GridPoint;
      /** Base speed when entering a held bull-rush (world units/s). */
      baseSpeed?: number;
      /** When `false`, charges right past enemies without carrying/dragging them along. Defaults to `true`. */
      carryEnemies?: boolean;
      /** Optional accent color for themed bull-rush cues and end bursts. */
      color?: string;
      /** Current instantaneous dash speed (world units/s). */
      currentSpeed?: number;
      damageRatio: number;
      /** Ability ID whose cooldown is deferred until this charge completes. */
      deferredCooldownAbilityId?: string;
      /** Cooldown seconds to start once this charge completes. */
      deferredCooldownSeconds?: number;
      draggedEnemyIds: string[];
      durationSeconds: number;
      elapsedSeconds: number;
      /** Optional VFX sprite rendered as a mini explosion at the stop point (e.g. `"evo-meteor"`). */
      explosionVfx?: string;
      from: GridPoint;
      /** When true, keeps accelerating forward until `releaseRequested` or `maxHoldDurationSeconds`. */
      heldMode?: boolean;
      id: string;
      kind: "bull-rush";
      /** Maximum charge duration while holding Space in seconds (omit for continuous hold until release or wall impact). */
      maxHoldDurationSeconds?: number;
      /** Top dash speed reached during a sustained hold (world units/s). */
      maxSpeed?: number;
      /** Minimum charge time before a quick release triggers the end slam (seconds). */
      minHoldDurationSeconds?: number;
      /** Bounded breadcrumb trail for rendering the curved bulldozing wake. */
      pathPoints?: GridPoint[];
      position: GridPoint;
      radius: number;
      /** Set when the player releases the movement button or cancels the hold. */
      releaseRequested?: boolean;
      shockwaveRadius: number;
      /** Normalized speed ramp in `[0, 1]` driving VFX & slam intensity. */
      speedRatio?: number;
      /** Optional status applied to enemies hit by the end slam (e.g. `"burn"`). */
      statusId?: MeleeStatusEffectId | "shock";
      to: GridPoint;
      /** Optional visual theme override (`"flame"` renders fiery trails, aura, and bow wave). */
      visualTheme?: string;
    }
  | {
      angle: number;
      damageRatio: number;
      /** Ability id whose cooldown stays paused until a held cyclone finishes. */
      deferredCooldownAbilityId?: string;
      /** Cooldown seconds applied once a held cyclone completes. */
      deferredCooldownSeconds?: number;
      /** Current unit steering heading for held cyclone movement. */
      dir?: GridPoint;
      durationSeconds: number;
      /** Seconds accumulated toward planting the next orbiting Echo while spinning. */
      echoAccumulator?: number;
      /** Interval in seconds between Echo plants while a held cyclone keeps spinning. */
      echoIntervalSeconds?: number;
      elapsedSeconds: number;
      from: GridPoint;
      /** When true, continues spinning and steering until `releaseRequested` or `maxHoldDurationSeconds`. */
      heldMode?: boolean;
      id: string;
      kind: "cyclone";
      /** Maximum hold duration in seconds for held cyclones. */
      maxHoldDurationSeconds?: number;
      /** Minimum spin duration in seconds before a quick-tap release stops the cyclone. */
      minHoldDurationSeconds?: number;
      position: GridPoint;
      /** Optional inward vortex suction radius in world units. */
      pullRadius?: number;
      /** Optional continuous inward suction speed in world units per second. */
      pullStrength?: number;
      radius: number;
      /** Set when the player releases Space to end a held cyclone. */
      releaseRequested?: boolean;
      /** Forward travel speed in world units per second for held cyclones. */
      speed?: number;
      /** Optional status effect applied to enemies hit by each spin tick. */
      statusEffect?: MeleeStatusApplication;
      tickAccumulator: number;
      /** Optional seconds between hit ticks (defaults to `0.18`). */
      tickIntervalSeconds?: number;
      to: GridPoint;
      /** Recent world-space breadcrumb points for curved wake rendering. */
      trailPoints?: GridPoint[];
      /** Optional custom visual theme (e.g. `"solar-wheel"`). */
      visualTheme?: string;
    }
  | {
      arrivalPos: GridPoint;
      /** Current world position of a traveling magma-pull ball. */
      ballPosition?: GridPoint;
      /** Optional accent color override for themed delayed warps (e.g. `"magma-pull"`). */
      color?: string;
      damageRatio: number;
      durationSeconds: number;
      elapsedSeconds: number;
      /** Enemies already knocked/damaged by a traveling magma-pull ball. */
      hitEnemyIds?: string[];
      id: string;
      kind: "delayed-warp";
      /** Knockback applied to enemies swept by a magma-pull ball. */
      knockbackDist?: number;
      originPos: GridPoint;
      /** Duration of the rapid player pull-in phase for `"magma-pull"`. */
      pullDurationSeconds?: number;
      /** Player position captured right when the pull-in phase begins. */
      pullStartPos?: GridPoint;
      radius: number;
      /** Duration of the fireball spit-out phase for `"magma-pull"`. */
      spitDurationSeconds?: number;
      /** Status rider applied on hit (defaults to `"shock"` for standard delayed-warp). */
      statusId?: MeleeStatusEffectId | "shock";
      /** Optional hand-drawn VFX sprite drawn on the traveling magma ball. */
      visualSlot?: string;
      /** Optional visual/behavior theme (`"magma-pull"` spits a burning knockback ball then rapidly pulls the player in). */
      visualTheme?: "default" | "magma-pull";
    }
  | {
      damageRatio: number;
      hopIntervalSeconds: number;
      hopsRemaining: number;
      id: string;
      kind: "flicker-strike";
      lastPos: GridPoint;
      maxHopRange: number;
      pathPoints: GridPoint[];
      tickAccumulator: number;
      visitedEnemyIds: string[];
    }
  | {
      /** Live aim heading updated while holding Space during a charged `ramming-roll`. */
      aimDir?: GridPoint;
      baseBlastRadius?: number;
      baseDamageRatio?: number;
      baseDurationSeconds?: number;
      baseKnockbackDist?: number;
      baseRadius: number;
      baseSpeed?: number;
      /** Accumulated hold-to-charge ratio (`0..1`). */
      chargeRatio?: number;
      damageRatio: number;
      deferredCooldownAbilityId?: string;
      deferredCooldownSeconds?: number;
      dir: GridPoint;
      durationSeconds: number;
      elapsedSeconds: number;
      /** True when hold-to-charge mode swells the player before releasing into the roll. */
      heldMode?: boolean;
      id: string;
      kind: "ramming-roll";
      knockbackDist: number;
      maxBlastRadius?: number;
      maxChargeSeconds?: number;
      maxDamageRatio?: number;
      maxDurationSeconds?: number;
      maxKnockbackDist?: number;
      maxRadius: number;
      maxSpeed?: number;
      /** Active sub-phase for held `ramming-roll` (`"charging"` -> `"rolling"`). */
      phase?: "charging" | "rolling";
      position: GridPoint;
      releaseRequested?: boolean;
      rollElapsedSeconds?: number;
      speed: number;
      /** Optional visual theme override (`"crag"` for Geo Behemoth magma boulder roll & burst). */
      visualTheme?: string;
      visitedEnemyIds?: string[];
    };

/** Swept damaging/status trail segment spawned by `dash-trail`. */
export interface MovementTrailSegment {
  damagePerTick: number;
  durationSeconds: number;
  element?: "fire" | "frost" | "lightning" | "poison" | "shadow";
  from: GridPoint;
  id: string;
  radius: number;
  remainingSeconds: number;
  statusId?: string;
  to: GridPoint;
}

/** Decoy clone spawned at dash origin by `dash-clone`. */
export interface MovementDashClone {
  durationSeconds: number;
  explodeDamageRatio: number;
  explodeRadius: number;
  facing: -1 | 1;
  health: number;
  id: string;
  position: GridPoint;
  remainingSeconds: number;
}

/** Reward descriptor emitted when `perfect-dodge` succeeds inside its window. */
export interface PerfectDodgeReward {
  bonusDamageMultiplier: number;
  cooldownRefundSeconds: number;
  invulnerabilityExtensionSeconds: number;
  manaRefund: number;
  triggered: boolean;
}

/** Options controlling safe, permitted-state-only rewind restoration. */
export interface SafeRewindOptions {
  currentRunStatus?: "dead" | "downed" | "playing" | "victory";
  hpRestoreRatio?: number;
  /** Optional absolute cap on HP restored by one rewind. */
  maxHpRestore?: number;
}

/** Permitted-state-only rewind outcome. Never contains pickups, XP, kills, or deaths. */
export interface SafeRewindResult {
  healthRestored: number;
  /** Explicit contract flag guaranteeing only position + bounded recent HP loss are restored. */
  permittedStateOnly: true;
  position: GridPoint;
  restoredHealth: number;
  rewoundToTimeSeconds: number;
}

const SAMPLE_TIME_EPSILON = 1e-6;

/**
 * Rounds elapsed snapshot timestamps to millisecond precision to eliminate
 * cumulative floating-point drift across different frame rates.
 */
function roundSampleTime(seconds: number): number {
  return Math.round(seconds * 1000) / 1000;
}

/**
 * Creates an empty Rewind history buffer.
 * @param maxDurationSeconds - Maximum rewind window in seconds
 * @param sampleIntervalSeconds - Fixed elapsed-time sampling interval in seconds
 */
export function createRewindBuffer(
  maxDurationSeconds = 3.5,
  sampleIntervalSeconds = DEFAULT_REWIND_SAMPLE_INTERVAL_SECONDS,
): RewindBuffer {
  const safeDuration = Math.max(0.1, maxDurationSeconds);
  const safeInterval = Math.max(0.02, sampleIntervalSeconds);
  const maxSamples = Math.min(
    DEFAULT_REWIND_MAX_SAMPLES,
    Math.max(2, Math.ceil(safeDuration / safeInterval) + 1),
  );
  return {
    lastSampleTimeSeconds: undefined,
    maxDurationSeconds: safeDuration,
    maxSamples,
    sampleAccumulatorSeconds: 0,
    sampleIntervalSeconds: safeInterval,
    samples: [],
  };
}

/**
 * Records a new player sample into the Rewind history ring buffer and trims old samples.
 * @param buffer - Existing buffer
 * @param timeSeconds - Current monotonic clock
 * @param position - Current player world coordinate
 * @param health - Current player HP
 * @returns Updated rewind buffer
 */
export function recordRewindSample(
  buffer: RewindBuffer,
  timeSeconds: number,
  position: GridPoint,
  health: number,
): RewindBuffer {
  const maxSamples = buffer.maxSamples ?? DEFAULT_REWIND_MAX_SAMPLES;
  const cutoff = timeSeconds - buffer.maxDurationSeconds - SAMPLE_TIME_EPSILON;
  const kept = buffer.samples.filter((s) => s.timeSeconds >= cutoff);
  kept.push({ health, position: { ...position }, timeSeconds });
  if (kept.length > maxSamples) {
    kept.splice(0, kept.length - maxSamples);
  }
  return {
    ...buffer,
    lastSampleTimeSeconds: timeSeconds,
    samples: kept,
  };
}

/**
 * Advances the Rewind history buffer strictly by elapsed simulation time using
 * a fixed interval accumulator and linear interpolation across each step.
 * Calling this over the same total simulated duration at 30 FPS, 60 FPS, or
 * 120 FPS produces identical snapshot timestamps and interpolated positions.
 *
 * @param buffer - Existing rewind buffer
 * @param dtSeconds - Elapsed simulation step in seconds
 * @param prevPosition - Actor position at start of step
 * @param nextPosition - Actor position at end of step
 * @param prevHealth - Actor HP at start of step
 * @param nextHealth - Actor HP at end of step
 * @returns Updated bounded rewind buffer
 */
export function stepRewindBufferByElapsedTime(
  buffer: RewindBuffer,
  dtSeconds: number,
  prevPosition: GridPoint,
  nextPosition: GridPoint,
  prevHealth: number,
  nextHealth: number,
): RewindBuffer {
  const interval = Math.max(
    0.02,
    buffer.sampleIntervalSeconds ?? DEFAULT_REWIND_SAMPLE_INTERVAL_SECONDS,
  );
  const maxSamples = Math.min(
    buffer.maxSamples ?? DEFAULT_REWIND_MAX_SAMPLES,
    Math.max(2, Math.ceil(buffer.maxDurationSeconds / interval) + 1),
  );
  const dt = Math.max(0, Number.isFinite(dtSeconds) ? dtSeconds : 0);

  let samples = buffer.samples;
  let lastTime = buffer.lastSampleTimeSeconds;
  let accumulator = buffer.sampleAccumulatorSeconds ?? 0;

  // Always seed the initial t=0 sample before advancing the accumulator.
  if (samples.length === 0 || lastTime === undefined) {
    samples = [
      {
        health: prevHealth,
        position: { ...prevPosition },
        timeSeconds: 0,
      },
    ];
    lastTime = 0;
    accumulator = 0;
  }

  if (dt === 0) {
    return {
      ...buffer,
      lastSampleTimeSeconds: lastTime,
      maxSamples,
      sampleAccumulatorSeconds: accumulator,
      sampleIntervalSeconds: interval,
      samples,
    };
  }

  const startElapsed = lastTime + accumulator;
  accumulator += dt;
  const working = [...samples];

  while (accumulator + SAMPLE_TIME_EPSILON >= interval) {
    accumulator = Math.max(0, accumulator - interval);
    const sampleTime = roundSampleTime(lastTime + interval);
    const offsetInStep = Math.min(dt, Math.max(0, sampleTime - startElapsed));
    const ratio = dt > SAMPLE_TIME_EPSILON ? offsetInStep / dt : 1;
    const interpPos: GridPoint = {
      x: prevPosition.x + (nextPosition.x - prevPosition.x) * ratio,
      y: prevPosition.y + (nextPosition.y - prevPosition.y) * ratio,
    };
    const interpHealth =
      ratio >= 1 - SAMPLE_TIME_EPSILON ? nextHealth : prevHealth;

    working.push({
      health: interpHealth,
      position: interpPos,
      timeSeconds: sampleTime,
    });
    lastTime = sampleTime;
  }

  // Trim by elapsed duration window relative to the latest recorded sample.
  const latestSample = working[working.length - 1];
  const horizonTime = latestSample ? latestSample.timeSeconds : lastTime;
  const cutoff = horizonTime - buffer.maxDurationSeconds - SAMPLE_TIME_EPSILON;
  const trimmed = working.filter((s) => s.timeSeconds >= cutoff);
  if (trimmed.length > maxSamples) {
    trimmed.splice(0, trimmed.length - maxSamples);
  }

  return {
    ...buffer,
    lastSampleTimeSeconds: lastTime,
    maxSamples,
    sampleAccumulatorSeconds:
      accumulator < SAMPLE_TIME_EPSILON ? 0 : accumulator,
    sampleIntervalSeconds: interval,
    samples: trimmed,
  };
}

/**
 * Computes the destination and restored HP for a Rewind activation.
 * @param buffer - History buffer
 * @param currentHealth - Player's current HP
 * @param hpRestoreRatio - Fraction of recent lost HP restored (`0.5` = 50%)
 * @returns Rewind snapshot or `null` if history is empty
 */
export function computeRewindResult(
  buffer: RewindBuffer,
  currentHealth: number,
  hpRestoreRatio = 0.5,
): { position: GridPoint; restoredHealth: number } | null {
  const oldest = buffer.samples[0];
  if (!oldest) return null;
  const lost = Math.max(0, oldest.health - currentHealth);
  return {
    position: { ...oldest.position },
    restoredHealth:
      currentHealth +
      Math.round(lost * Math.min(1, Math.max(0, hpRestoreRatio))),
  };
}

/**
 * Safely computes a permitted-state-only Rewind result.
 * Blocks dead/downed actors so Rewind can never undo team or run deaths.
 *
 * @param buffer - Elapsed-time-sampled rewind history buffer
 * @param currentHealth - Current living HP of the actor
 * @param options - Restore ratio, absolute cap, and run status guard
 * @returns Permitted-state-only rewind delta or `null` if blocked/empty
 */
export function computeSafeRewindResult(
  buffer: RewindBuffer,
  currentHealth: number,
  options: SafeRewindOptions = {},
): SafeRewindResult | null {
  if (
    currentHealth <= 0 ||
    options.currentRunStatus === "dead" ||
    options.currentRunStatus === "downed"
  ) {
    return null;
  }
  const oldest = buffer.samples[0];
  if (!oldest) return null;
  const ratio = Math.min(1, Math.max(0, options.hpRestoreRatio ?? 0.5));
  const lost = Math.max(0, oldest.health - currentHealth);
  let restored = Math.round(lost * ratio);
  if (options.maxHpRestore !== undefined) {
    restored = Math.min(
      restored,
      Math.max(0, Math.round(options.maxHpRestore)),
    );
  }
  return {
    healthRestored: restored,
    permittedStateOnly: true,
    position: { ...oldest.position },
    restoredHealth: currentHealth + restored,
    rewoundToTimeSeconds: oldest.timeSeconds,
  };
}

/**
 * Resets a rewind buffer after activation to a single current snapshot so
 * repeated rewinds cannot repeatedly duplicate HP restoration from old history.
 *
 * @param buffer - Buffer to reset
 * @param position - Safe landed position after rewind
 * @param health - Post-rewind HP
 * @returns Fresh single-sample buffer preserving configuration
 */
export function resetRewindBufferAfterUse(
  buffer: RewindBuffer,
  position: GridPoint,
  health: number,
): RewindBuffer {
  const freshTime = buffer.lastSampleTimeSeconds ?? 0;
  return {
    ...buffer,
    lastSampleTimeSeconds: freshTime,
    sampleAccumulatorSeconds: 0,
    samples: [{ health, position: { ...position }, timeSeconds: freshTime }],
  };
}

/** Computes an instant Blink destination clamped to `distance`. */
export function computeBlinkDestination(
  origin: GridPoint,
  aimDir: GridPoint,
  distance: number,
): GridPoint {
  const len = Math.hypot(aimDir.x, aimDir.y);
  const dx = len > 0.0001 ? aimDir.x / len : 1;
  const dy = len > 0.0001 ? aimDir.y / len : 0;
  return { x: origin.x + dx * distance, y: origin.y + dy * distance };
}

/** Computes a Shadow Step landing point behind a target's facing direction. */
export function computeShadowStepDestination(
  targetPos: GridPoint,
  targetFacing: -1 | 1,
  behindOffset = 1.0,
): GridPoint {
  return {
    x: targetPos.x - targetFacing * behindOffset,
    y: targetPos.y,
  };
}

/**
 * Computes ordered Shadow Step landing candidates: behind the target first,
 * then opposite flank if behind is blocked or out of bounds.
 * @param targetPos - Target world coordinate
 * @param targetFacing - Target facing sign (`-1` left, `1` right)
 * @param behindOffset - Desired offset behind target in world units
 * @returns Ordered candidate landing points
 */
export function computeShadowStepCandidates(
  targetPos: GridPoint,
  targetFacing: -1 | 1,
  behindOffset = 1.0,
): GridPoint[] {
  const safeOffset = Math.max(0.25, behindOffset);
  return [
    { x: targetPos.x - targetFacing * safeOffset, y: targetPos.y },
    { x: targetPos.x + targetFacing * safeOffset, y: targetPos.y },
    { x: targetPos.x, y: targetPos.y + safeOffset },
    { x: targetPos.x, y: targetPos.y - safeOffset },
  ];
}

/** Exchanges positions between two entities. */
export function computePositionSwap(
  posA: GridPoint,
  posB: GridPoint,
): { nextA: GridPoint; nextB: GridPoint } {
  return { nextA: { ...posB }, nextB: { ...posA } };
}

/**
 * Pulls either the caster toward target (`grapple`) or target toward caster (`reverse-grapple`).
 */
export function computeGrappleStep(
  casterPos: GridPoint,
  targetPos: GridPoint,
  mode: "grapple" | "reverse-grapple",
  stopGap = 0.9,
): { nextCaster: GridPoint; nextTarget: GridPoint } {
  const dx = targetPos.x - casterPos.x;
  const dy = targetPos.y - casterPos.y;
  const dist = Math.hypot(dx, dy);
  if (dist <= stopGap) {
    return { nextCaster: { ...casterPos }, nextTarget: { ...targetPos } };
  }
  const travel = dist - stopGap;
  const ux = dx / dist;
  const uy = dy / dist;
  if (mode === "grapple") {
    return {
      nextCaster: {
        x: casterPos.x + ux * travel,
        y: casterPos.y + uy * travel,
      },
      nextTarget: { ...targetPos },
    };
  }
  return {
    nextCaster: { ...casterPos },
    nextTarget: { x: targetPos.x - ux * travel, y: targetPos.y - uy * travel },
  };
}

/** Normalized flight progress when Phoenix Flight slams down onto `impactPoint` and begins sliding forward. */
export const PHOENIX_TOUCHDOWN_PROGRESS = 0.6;

/** Evaluates height for a Leap arc at progress `t` in `[0, 1]`. */
export function computeLeapHeight(
  t: number,
  peakHeight = 2.0,
  launchMode: "parabolic" | "phoenix-swoop" | "sky-crash" = "parabolic",
): number {
  const clamped = Math.min(1, Math.max(0, t));
  if (launchMode === "phoenix-swoop") {
    // 0.00->0.26 jump steeply skyward, 0.26->0.38 apex hang, 0.38->0.60 swoop down onto impactPoint,
    // 0.60->1.00 skim low right over the burning ground sliding forward.
    if (clamped < 0.26) {
      const u = clamped / 0.26;
      return (1 - (1 - u) ** 2.4) * peakHeight;
    }
    if (clamped <= 0.38) {
      const u = (clamped - 0.26) / 0.12;
      return (1 + Math.sin(u * Math.PI) * 0.08) * peakHeight;
    }
    if (clamped < PHOENIX_TOUCHDOWN_PROGRESS) {
      const u = (clamped - 0.38) / (PHOENIX_TOUCHDOWN_PROGRESS - 0.38);
      return Math.max(0, 1 - u ** 2.1) * peakHeight;
    }
    const u =
      (clamped - PHOENIX_TOUCHDOWN_PROGRESS) / (1 - PHOENIX_TOUCHDOWN_PROGRESS);
    return Math.sin(u * Math.PI) * 0.38;
  }
  if (launchMode === "sky-crash") {
    // Rocket straight above the screen, hang briefly at zenith, then slam down like a meteor.
    if (clamped < 0.34) {
      const u = clamped / 0.34;
      return (1 - (1 - u) ** 2.6) * peakHeight;
    }
    if (clamped <= 0.54) {
      const u = (clamped - 0.34) / 0.2;
      return (1 + Math.sin(u * Math.PI) * 0.14) * peakHeight;
    }
    const u = (clamped - 0.54) / 0.46;
    return Math.max(0, 1 - u ** 3.2) * peakHeight;
  }
  return Math.sin(clamped * Math.PI) * peakHeight;
}

/**
 * Computes horizontal travel progress `[0, 1]` for a leap arc.
 * Monolith sky-crashes travel over the crater before plunging straight down;
 * Phoenix swoops climb steeply then dive forward across the ground leaving fire.
 * @param t - Normalized flight time in `[0, 1]`
 * @param launchMode - Arc profile (`"parabolic"`, `"phoenix-swoop"`, or `"sky-crash"`)
 * @returns Horizontal interpolation factor in `[0, 1]`
 */
export function computeLeapHorizontalProgress(
  t: number,
  launchMode: "parabolic" | "phoenix-swoop" | "sky-crash" = "parabolic",
): number {
  const clamped = Math.min(1, Math.max(0, t));
  if (launchMode === "phoenix-swoop") {
    // Steep climb near origin then dive into `impactPoint` at t = 0.60.
    // (The caller maps t > 0.60 from `impactPoint` -> `to` for the forward burning slide.)
    if (clamped >= PHOENIX_TOUCHDOWN_PROGRESS) return 1;
    if (clamped < 0.26) {
      const u = clamped / 0.26;
      return u ** 1.5 * 0.16;
    }
    if (clamped <= 0.38) {
      const u = (clamped - 0.26) / 0.12;
      return 0.16 + u * 0.14;
    }
    const u = (clamped - 0.38) / (PHOENIX_TOUCHDOWN_PROGRESS - 0.38);
    return 0.3 + u * 0.7;
  }
  if (launchMode !== "sky-crash") return clamped;
  const arrivalT = 0.86;
  if (clamped >= arrivalT) return 1;
  const u = clamped / arrivalT;
  return 1 - (1 - u) ** 1.65;
}

/**
 * Interpolates a charging leap's dynamic reach, arc height, duration, and slam
 * power from a normalized hold `chargeRatio` in `[0, 1]`.
 * @param state - Charging `LeapState`
 * @param chargeRatio - Normalized hold progress in `[0, 1]`
 * @returns Derived leap tuning values for the current charge level
 */
export function computeChargedLeapStats(
  state: LeapState,
  chargeRatio: number,
): {
  distance: number;
  durationSeconds: number;
  peakHeight: number;
  slamDamageRatio: number;
  slamRadius: number;
} {
  const r = Math.min(1, Math.max(0, chargeRatio));
  const minDist = state.minDistance ?? 4.6;
  const maxDist = Math.max(minDist, state.maxDistance ?? minDist);
  const baseDur = state.baseDurationSeconds ?? state.durationSeconds;
  const maxDur = Math.max(baseDur, state.maxDurationSeconds ?? baseDur);
  const basePeak = state.basePeakHeight ?? state.peakHeight;
  const maxPeak = Math.max(basePeak, state.maxPeakHeight ?? basePeak);
  const baseRadius = state.baseSlamRadius ?? state.slamRadius;
  const maxRadius = Math.max(baseRadius, state.maxSlamRadius ?? baseRadius);
  const baseDmg = state.baseSlamDamageRatio ?? state.slamDamageRatio;
  const maxDmg = Math.max(baseDmg, state.maxSlamDamageRatio ?? baseDmg);
  return {
    distance: minDist + (maxDist - minDist) * r,
    durationSeconds: baseDur + (maxDur - baseDur) * r,
    peakHeight: basePeak + (maxPeak - basePeak) * r,
    slamDamageRatio: baseDmg + (maxDmg - baseDmg) * r,
    slamRadius: baseRadius + (maxRadius - baseRadius) * r,
  };
}

/**
 * Creates a live parabolic (or hold-to-charge sky-crash) Leap arc state from `from` to `to`.
 * @param from - Starting ground position
 * @param to - Validated landing ground position
 * @param options - Arc duration, peak height, landing slam, and optional hold-to-charge tuning
 * @returns Initialized `LeapState`
 */
export function createLeapState(
  from: GridPoint,
  to: GridPoint,
  options?: {
    aimDir?: GridPoint;
    durationSeconds?: number;
    holdToCharge?: boolean;
    maxChargeSeconds?: number;
    maxDistance?: number;
    maxDurationSeconds?: number;
    maxPeakHeight?: number;
    maxSlamDamageRatio?: number;
    maxSlamRadius?: number;
    minDistance?: number;
    peakHeight?: number;
    slamDamageRatio?: number;
    slamRadius?: number;
    visualTheme?: "default" | "monolith" | "phoenix";
  },
): LeapState {
  const durationSeconds = Math.max(0.05, options?.durationSeconds ?? 0.45);
  const peakHeight = Math.max(0.2, options?.peakHeight ?? 2.0);
  const slamDamageRatio = Math.max(0, options?.slamDamageRatio ?? 0.8);
  const slamRadius = Math.max(0.4, options?.slamRadius ?? 2.2);
  const holdToCharge = Boolean(options?.holdToCharge);
  const baseDist = Math.hypot(to.x - from.x, to.y - from.y);
  const minDistance = Math.max(0.5, options?.minDistance ?? baseDist);
  const maxDistance = Math.max(
    minDistance,
    options?.maxDistance ?? minDistance,
  );
  return {
    active: true,
    ...(options?.aimDir ? { aimDir: { ...options.aimDir } } : {}),
    durationSeconds,
    elapsedSeconds: 0,
    from: { ...from },
    height: 0,
    peakHeight,
    slamDamageRatio,
    slamRadius,
    to: { ...to },
    ...(options?.visualTheme ? { visualTheme: options.visualTheme } : {}),
    ...(holdToCharge
      ? {
          baseDurationSeconds: durationSeconds,
          basePeakHeight: peakHeight,
          baseSlamDamageRatio: slamDamageRatio,
          baseSlamRadius: slamRadius,
          chargeElapsedSeconds: 0,
          chargeRatio: 0,
          charging: true,
          currentDistance: minDistance,
          holdToCharge: true,
          maxChargeSeconds: Math.max(0.15, options?.maxChargeSeconds ?? 1.25),
          maxDistance,
          maxDurationSeconds: Math.max(
            durationSeconds,
            options?.maxDurationSeconds ?? durationSeconds,
          ),
          maxPeakHeight: Math.max(
            peakHeight,
            options?.maxPeakHeight ?? peakHeight,
          ),
          maxSlamDamageRatio: Math.max(
            slamDamageRatio,
            options?.maxSlamDamageRatio ?? slamDamageRatio,
          ),
          maxSlamRadius: Math.max(
            slamRadius,
            options?.maxSlamRadius ?? slamRadius,
          ),
          minDistance,
          releaseRequested: false,
        }
      : {}),
  };
}

/**
 * Transitions a charging leap into its airborne launch phase at the current charge level.
 * @param state - Charging `LeapState`
 * @returns Launched `LeapState` ready to soar into the sky
 */
export function launchChargingLeap(state: LeapState): LeapState {
  if (!state.charging) return state;
  const stats = computeChargedLeapStats(state, state.chargeRatio ?? 0);
  return {
    ...state,
    charging: false,
    currentDistance: stats.distance,
    durationSeconds: stats.durationSeconds,
    elapsedSeconds: 0,
    height: 0,
    peakHeight: stats.peakHeight,
    releaseRequested: true,
    slamDamageRatio: stats.slamDamageRatio,
    slamRadius: stats.slamRadius,
  };
}

/**
 * Advances a Leap arc by `dtSeconds` and reports `landed: true` strictly once.
 * @param state - Active or idle leap state
 * @param dtSeconds - Elapsed time step in seconds
 * @returns Updated leap state, interpolated ground position, and landing flag
 */
export function stepLeapState(
  state: LeapState,
  dtSeconds: number,
): { landed: boolean; position: GridPoint; state: LeapState } {
  if (!state.active) {
    return { landed: false, position: { ...state.to }, state };
  }
  if (state.charging) {
    return { landed: false, position: { ...state.from }, state };
  }
  const dt = Math.max(0, dtSeconds);
  const nextElapsed = Math.min(
    state.durationSeconds,
    state.elapsedSeconds + dt,
  );
  const progress = nextElapsed / state.durationSeconds;
  const landed = nextElapsed >= state.durationSeconds;
  const launchMode =
    state.visualTheme === "monolith"
      ? "sky-crash"
      : state.visualTheme === "phoenix"
        ? "phoenix-swoop"
        : "parabolic";
  let position: GridPoint;
  if (state.visualTheme === "phoenix" && state.impactPoint) {
    if (progress < PHOENIX_TOUCHDOWN_PROGRESS) {
      const horiz = computeLeapHorizontalProgress(progress, "phoenix-swoop");
      position = {
        x: state.from.x + (state.impactPoint.x - state.from.x) * horiz,
        y: state.from.y + (state.impactPoint.y - state.from.y) * horiz,
      };
    } else {
      const slideU =
        (progress - PHOENIX_TOUCHDOWN_PROGRESS) /
        (1 - PHOENIX_TOUCHDOWN_PROGRESS);
      const slideEase = 1 - (1 - slideU) ** 1.45;
      position = {
        x: state.impactPoint.x + (state.to.x - state.impactPoint.x) * slideEase,
        y: state.impactPoint.y + (state.to.y - state.impactPoint.y) * slideEase,
      };
    }
  } else {
    const horizontalProgress = computeLeapHorizontalProgress(
      progress,
      launchMode,
    );
    position = {
      x: state.from.x + (state.to.x - state.from.x) * horizontalProgress,
      y: state.from.y + (state.to.y - state.from.y) * horizontalProgress,
    };
  }
  return {
    landed,
    position,
    state: {
      ...state,
      active: !landed,
      elapsedSeconds: nextElapsed,
      height: landed
        ? 0
        : computeLeapHeight(progress, state.peakHeight, launchMode),
    },
  };
}

/**
 * Creates a live underground `BurrowState` tunneling from `from` to `to`.
 * @param from - Dive-in origin
 * @param to - Validated eruption destination
 * @param options - Tunnel duration, pass-through disruption, and eruption knockback tuning
 * @returns Initialized `BurrowState`
 */
/**
 * Precomputes three alternating branching offshoots along a `mycelium` burrow tunnel.
 * Each branch forks outward perpendicular to travel with a slight forward lean so
 * the fungal network reads organically as it races beneath the soil.
 * @param from - Burrow start point
 * @param to - Burrow exit point
 * @returns Scheduled `BurrowOffshoot` entries ordered by `triggerProgress`
 */
function buildMyceliumBurrowOffshoots(
  from: GridPoint,
  to: GridPoint,
): BurrowOffshoot[] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  const dirX = len > 0.05 ? dx / len : 1;
  const dirY = len > 0.05 ? dy / len : 0;
  const perpX = -dirY;
  const perpY = dirX;
  const schedule: ReadonlyArray<{
    forwardLean: number;
    reach: number;
    side: -1 | 1;
    triggerProgress: number;
  }> = [
    { forwardLean: 0.45, reach: 1.9, side: -1, triggerProgress: 0.24 },
    { forwardLean: 0.5, reach: 2.15, side: 1, triggerProgress: 0.52 },
    { forwardLean: 0.4, reach: 1.85, side: -1, triggerProgress: 0.78 },
  ];
  return schedule.map(({ forwardLean, reach, side, triggerProgress }) => {
    const origin: GridPoint = {
      x: from.x + dx * triggerProgress,
      y: from.y + dy * triggerProgress,
    };
    const tip: GridPoint = {
      x: origin.x + perpX * side * reach + dirX * forwardLean,
      y: origin.y + perpY * side * reach + dirY * forwardLean,
    };
    return {
      growSeconds: 0,
      origin,
      side,
      spawned: false,
      tip,
      triggerProgress,
    };
  });
}

/**
 * Creates a `BurrowState` tunnel from `from` to `to`.
 * @param from - Burrow entry point
 * @param to - Burrow exit point
 * @param options - Tunnel duration, pass-through disruption, and eruption knockback tuning
 * @returns Initialized `BurrowState`
 */
export function createBurrowState(
  from: GridPoint,
  to: GridPoint,
  options?: {
    durationSeconds?: number;
    eruptDamageRatio?: number;
    eruptKnockbackDist?: number;
    eruptRadius?: number;
    passDamageRatio?: number;
    passRadius?: number;
    visualTheme?: BurrowVisualTheme;
  },
): BurrowState {
  const offshoots =
    options?.visualTheme === "mycelium"
      ? buildMyceliumBurrowOffshoots(from, to)
      : undefined;
  return {
    active: true,
    durationSeconds: Math.max(0.1, options?.durationSeconds ?? 0.55),
    elapsedSeconds: 0,
    eruptDamageRatio: Math.max(0, options?.eruptDamageRatio ?? 1.15),
    eruptKnockbackDist: Math.max(0.2, options?.eruptKnockbackDist ?? 2.0),
    eruptRadius: Math.max(0.5, options?.eruptRadius ?? 2.4),
    from: { ...from },
    ...(offshoots ? { offshoots } : {}),
    passDamageRatio: Math.max(0, options?.passDamageRatio ?? 0.55),
    passedEnemyIds: [],
    passRadius: Math.max(0.3, options?.passRadius ?? 1.05),
    position: { ...from },
    to: { ...to },
    ...(options?.visualTheme ? { visualTheme: options.visualTheme } : {}),
  };
}

/**
 * Advances a `BurrowState` tunnel by `dtSeconds`, reporting `emerged: true` strictly once
 * and listing any `mycelium` branching offshoots that fired on this tick.
 * @param state - Active or finished burrow state
 * @param dtSeconds - Elapsed time step in seconds
 * @returns Updated burrow state, previous/current positions, emergence flag, and newly spawned offshoots
 */
export function stepBurrowState(
  state: BurrowState,
  dtSeconds: number,
): {
  emerged: boolean;
  position: GridPoint;
  prevPosition: GridPoint;
  spawnedOffshoots: BurrowOffshoot[];
  state: BurrowState;
} {
  if (!state.active) {
    return {
      emerged: false,
      position: { ...state.to },
      prevPosition: { ...state.position },
      spawnedOffshoots: [],
      state,
    };
  }
  const dt = Math.max(0, dtSeconds);
  const prevPosition = { ...state.position };
  const nextElapsed = Math.min(
    state.durationSeconds,
    state.elapsedSeconds + dt,
  );
  const progress = nextElapsed / state.durationSeconds;
  const emerged = nextElapsed >= state.durationSeconds;
  const position: GridPoint = {
    x: state.from.x + (state.to.x - state.from.x) * progress,
    y: state.from.y + (state.to.y - state.from.y) * progress,
  };
  const spawnedOffshoots: BurrowOffshoot[] = [];
  const nextOffshoots = state.offshoots?.map((branch) => {
    if (branch.spawned) {
      return { ...branch, growSeconds: branch.growSeconds + dt };
    }
    if (progress >= branch.triggerProgress || emerged) {
      const fired: BurrowOffshoot = {
        ...branch,
        growSeconds: dt,
        spawned: true,
      };
      spawnedOffshoots.push(fired);
      return fired;
    }
    return branch;
  });
  return {
    emerged,
    position,
    prevPosition,
    spawnedOffshoots,
    state: {
      ...state,
      active: !emerged,
      elapsedSeconds: nextElapsed,
      ...(nextOffshoots ? { offshoots: nextOffshoots } : {}),
      position,
    },
  };
}

/** Checks if a dodge happened inside the perfect-dodge reaction window before an attack lands. */
export function isPerfectDodgeTiming(
  secondsUntilAttackLands: number,
  windowSeconds = 0.25,
): boolean {
  return (
    secondsUntilAttackLands >= 0 && secondsUntilAttackLands <= windowSeconds
  );
}

/**
 * Evaluates a `perfect-dodge` trigger against incoming threat timing.
 * Ensures bonus rewards are only granted inside the window and at most once per dash.
 * @param secondsUntilAttackLands - Remaining seconds before an incoming attack lands
 * @param alreadyRewardedThisDash - True if this dodge already triggered a perfect-dodge bonus
 * @param options - Reaction window and bonus reward tuning
 * @returns Reward descriptor
 */
export function evaluatePerfectDodge(
  secondsUntilAttackLands: number,
  alreadyRewardedThisDash: boolean,
  options?: {
    bonusDamageMultiplier?: number;
    cooldownRefundSeconds?: number;
    invulnerabilityExtensionSeconds?: number;
    manaRefund?: number;
    windowSeconds?: number;
  },
): PerfectDodgeReward {
  const windowSeconds = Math.max(0.05, options?.windowSeconds ?? 0.25);
  const hitWindow =
    !alreadyRewardedThisDash &&
    isPerfectDodgeTiming(secondsUntilAttackLands, windowSeconds);
  if (!hitWindow) {
    return {
      bonusDamageMultiplier: 1,
      cooldownRefundSeconds: 0,
      invulnerabilityExtensionSeconds: 0,
      manaRefund: 0,
      triggered: false,
    };
  }
  return {
    bonusDamageMultiplier: Math.max(1, options?.bonusDamageMultiplier ?? 1.4),
    cooldownRefundSeconds: Math.max(0, options?.cooldownRefundSeconds ?? 0.5),
    invulnerabilityExtensionSeconds: Math.max(
      0,
      options?.invulnerabilityExtensionSeconds ?? 0.2,
    ),
    manaRefund: Math.max(0, options?.manaRefund ?? 12),
    triggered: true,
  };
}

/**
 * Creates a bounded damaging/status trail segment along a swept dash path.
 * @param id - Unique segment ID
 * @param from - Dash start position
 * @param to - Dash end position
 * @param options - Segment tuning
 * @returns Initialized `MovementTrailSegment`
 */
export function createMovementTrailSegment(
  id: string,
  from: GridPoint,
  to: GridPoint,
  options?: {
    damagePerTick?: number;
    durationSeconds?: number;
    element?: MovementTrailSegment["element"];
    radius?: number;
    statusId?: string;
  },
): MovementTrailSegment {
  const durationSeconds = Math.max(0.1, options?.durationSeconds ?? 2.2);
  return {
    damagePerTick: Math.max(0, options?.damagePerTick ?? 8),
    durationSeconds,
    element: options?.element ?? "fire",
    from: { ...from },
    id,
    radius: Math.max(0.2, options?.radius ?? 0.65),
    remainingSeconds: durationSeconds,
    statusId: options?.statusId,
    to: { ...to },
  };
}

/**
 * Advances active trail segments by `dtSeconds`, removing expired entries and
 * capping total retained count.
 * @param segments - Live trail segments
 * @param dtSeconds - Elapsed time step in seconds
 * @param maxSegments - Hard cap on active segments
 * @returns Surviving trail segments
 */
export function stepMovementTrailSegments(
  segments: readonly MovementTrailSegment[],
  dtSeconds: number,
  maxSegments = MAX_MOVEMENT_TRAIL_SEGMENTS,
): MovementTrailSegment[] {
  const dt = Math.max(0, dtSeconds);
  const alive = segments
    .map((s) => ({ ...s, remainingSeconds: s.remainingSeconds - dt }))
    .filter((s) => s.remainingSeconds > 0);
  if (alive.length <= maxSegments) return alive;
  return alive.slice(alive.length - maxSegments);
}

/**
 * Creates a decoy clone spawned at a dash origin.
 * @param id - Unique clone ID
 * @param position - Spawn coordinate
 * @param facing - Clone facing sign
 * @param options - Clone duration and detonation tuning
 * @returns Initialized `MovementDashClone`
 */
export function createMovementDashClone(
  id: string,
  position: GridPoint,
  facing: -1 | 1,
  options?: {
    durationSeconds?: number;
    explodeDamageRatio?: number;
    explodeRadius?: number;
    health?: number;
  },
): MovementDashClone {
  const durationSeconds = Math.max(0.2, options?.durationSeconds ?? 2.5);
  return {
    durationSeconds,
    explodeDamageRatio: Math.max(0, options?.explodeDamageRatio ?? 0.75),
    explodeRadius: Math.max(0.5, options?.explodeRadius ?? 1.8),
    facing,
    health: Math.max(1, options?.health ?? 30),
    id,
    position: { ...position },
    remainingSeconds: durationSeconds,
  };
}

/**
 * Advances active dash decoy clones by `dtSeconds` and returns expired bursts.
 * @param clones - Active clones
 * @param dtSeconds - Elapsed time step
 * @param maxClones - Maximum concurrent clones
 * @returns Surviving clones and detonation burst descriptors
 */
export function stepMovementDashClones(
  clones: readonly MovementDashClone[],
  dtSeconds: number,
  maxClones = MAX_DASH_CLONES,
): {
  clones: MovementDashClone[];
  expiredBursts: Array<{
    explodeDamageRatio: number;
    explodeRadius: number;
    id: string;
    position: GridPoint;
  }>;
} {
  const dt = Math.max(0, dtSeconds);
  const surviving: MovementDashClone[] = [];
  const expiredBursts: Array<{
    explodeDamageRatio: number;
    explodeRadius: number;
    id: string;
    position: GridPoint;
  }> = [];

  for (const clone of clones) {
    const remaining = clone.remainingSeconds - dt;
    if (remaining <= 0) {
      expiredBursts.push({
        explodeDamageRatio: clone.explodeDamageRatio,
        explodeRadius: clone.explodeRadius,
        id: clone.id,
        position: { ...clone.position },
      });
      continue;
    }
    surviving.push({ ...clone, remainingSeconds: remaining });
  }

  return {
    clones:
      surviving.length <= maxClones
        ? surviving
        : surviving.slice(surviving.length - maxClones),
    expiredBursts,
  };
}

/** Accumulates movement distance into stored bonus attack power. */
export function addStoredMomentum(
  state: MomentumStorageState,
  distanceMoved: number,
  powerPerUnit = 4,
): MomentumStorageState {
  return {
    ...state,
    storedPower: Math.min(
      state.maxStoredPower,
      state.storedPower + Math.max(0, distanceMoved) * powerPerUnit,
    ),
  };
}

/** Consumes stored momentum power and returns bonus damage. */
export function consumeStoredMomentum(state: MomentumStorageState): {
  bonusDamage: number;
  state: MomentumStorageState;
} {
  return {
    bonusDamage: Math.round(state.storedPower),
    state: { ...state, storedPower: 0 },
  };
}

/** Steps active phase & transformation timers. */
export function stepMovementForm(
  state: MovementFormState,
  dtSeconds: number,
): MovementFormState {
  const dt = Math.max(0, dtSeconds);
  const phaseRemaining = Math.max(0, state.phaseRemainingSeconds - dt);
  const transformRemaining = Math.max(0, state.transformRemainingSeconds - dt);
  let nextDash: TransformDashState | undefined;
  if (transformRemaining > 0 && state.transformDash) {
    const d = state.transformDash;
    if (d.delayRemainingSeconds > 0) {
      const nextDelay = Math.max(0, d.delayRemainingSeconds - dt);
      nextDash = { ...d, delayRemainingSeconds: nextDelay };
    } else if (d.elapsedSeconds < d.durationSeconds) {
      const nextElapsed = Math.min(d.durationSeconds, d.elapsedSeconds + dt);
      if (nextElapsed < d.durationSeconds) {
        nextDash = { ...d, elapsedSeconds: nextElapsed };
      }
    }
  }
  let nextContactBurn: TransformContactBurnState | undefined;
  if (transformRemaining > 0 && state.transformContactBurn) {
    const hitCooldowns: Record<string, number> = {};
    for (const [id, cd] of Object.entries(
      state.transformContactBurn.hitCooldowns,
    )) {
      const nextCd = cd - dt;
      if (nextCd > 0) hitCooldowns[id] = nextCd;
    }
    nextContactBurn = { ...state.transformContactBurn, hitCooldowns };
  }
  return {
    phaseRemainingSeconds: phaseRemaining,
    ...(nextContactBurn ? { transformContactBurn: nextContactBurn } : {}),
    ...(nextDash ? { transformDash: nextDash } : {}),
    ...(transformRemaining > 0 && state.transformDurationSeconds !== undefined
      ? { transformDurationSeconds: state.transformDurationSeconds }
      : {}),
    transformKind: transformRemaining > 0 ? state.transformKind : null,
    transformRemainingSeconds: transformRemaining,
    transformSpeedMultiplier:
      transformRemaining > 0 ? state.transformSpeedMultiplier : 1,
    ...(transformRemaining > 0 && state.transformVisualTheme
      ? { transformVisualTheme: state.transformVisualTheme }
      : {}),
  };
}

/**
 * Computes the interpolated world position along an active `TransformDashState`.
 * @param dash - Active transformation dash state
 * @returns Interpolated point, or `null` while still inside the brief morph-in pause
 */
export function computeTransformDashPosition(
  dash: TransformDashState,
): GridPoint | null {
  if (dash.delayRemainingSeconds > 0) return { ...dash.from };
  const raw =
    dash.durationSeconds > 0 ? dash.elapsedSeconds / dash.durationSeconds : 1;
  const t = Math.max(0, Math.min(1, raw));
  const eased = 1 - (1 - t) ** 3;
  return {
    x: dash.from.x + (dash.to.x - dash.from.x) * eased,
    y: dash.from.y + (dash.to.y - dash.from.y) * eased,
  };
}

/**
 * Activates a temporary `phase` state allowing passage through interior walls
 * and enemies while remaining clamped inside world bounds.
 * @param state - Current movement form state
 * @param durationSeconds - Phase duration in seconds
 * @returns Updated movement form state
 */
export function activatePhaseForm(
  state: MovementFormState,
  durationSeconds = 0.85,
): MovementFormState {
  return {
    ...state,
    phaseRemainingSeconds: Math.max(
      state.phaseRemainingSeconds,
      Math.max(0.05, durationSeconds),
    ),
  };
}

/**
 * Activates a temporary movement transformation (`bat`, `burrow`, or `spirit`).
 * @param state - Current movement form state
 * @param kind - Target transformation form
 * @param durationSeconds - Optional duration override
 * @param speedMultiplier - Optional speed multiplier override
 * @param visualTheme - Optional visual theme override (e.g. `"beast-shift"`, `"wisp-walk"`)
 * @param extra - Optional post-morph surge dash and contact-burn behavior
 * @returns Updated movement form state
 */
export function activateTransformationForm(
  state: MovementFormState,
  kind: MovementTransformKind,
  durationSeconds?: number,
  speedMultiplier?: number,
  visualTheme?: string,
  extra?: {
    contactBurn?: TransformContactBurnState;
    dash?: TransformDashState;
  },
): MovementFormState {
  const meta = TRANSFORM_FORM_DEFAULTS[kind];
  const resolvedDuration = Math.max(
    0.1,
    durationSeconds ?? meta.defaultDurationSeconds,
  );
  return {
    ...state,
    ...(extra?.contactBurn ? { transformContactBurn: extra.contactBurn } : {}),
    ...(extra?.dash ? { transformDash: extra.dash } : {}),
    transformDurationSeconds: resolvedDuration,
    transformKind: kind,
    transformRemainingSeconds: resolvedDuration,
    transformSpeedMultiplier: Math.max(
      0.5,
      speedMultiplier ?? meta.speedMultiplier,
    ),
    ...(visualTheme ? { transformVisualTheme: visualTheme } : {}),
  };
}

/**
 * Reports whether the actor can currently phase through interior walls and enemies.
 * @param state - Current movement form state
 * @returns True when `phase` or a wall-passing transformation (e.g. `spirit`) is active
 */
export function canPhaseThroughObstacles(state: MovementFormState): boolean {
  if (state.phaseRemainingSeconds > 0) return true;
  if (state.transformKind && state.transformRemainingSeconds > 0) {
    return TRANSFORM_FORM_DEFAULTS[state.transformKind].passesWalls;
  }
  return false;
}

/**
 * Reports whether the actor can currently fly/burrow over ground hazards.
 * @param state - Current movement form state
 * @returns True when `phase` or any hazard-evading transformation is active
 */
export function canCrossHazards(state: MovementFormState): boolean {
  if (state.phaseRemainingSeconds > 0) return true;
  if (state.transformKind && state.transformRemainingSeconds > 0) {
    return TRANSFORM_FORM_DEFAULTS[state.transformKind].canFlyOverHazards;
  }
  return false;
}
