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

/** Active temporary phase or transformation state. */
export interface MovementFormState {
  phaseRemainingSeconds: number;
  transformKind: MovementTransformKind | null;
  transformRemainingSeconds: number;
  transformSpeedMultiplier: number;
}

/** Parabolic jump arc state for the `leap` mechanic. */
export interface LeapState {
  active: boolean;
  durationSeconds: number;
  elapsedSeconds: number;
  from: GridPoint;
  height: number;
  peakHeight: number;
  slamDamageRatio: number;
  slamRadius: number;
  to: GridPoint;
}

/** Underground tunnel state for the `burrow` mechanic. */
export interface BurrowState {
  active: boolean;
  durationSeconds: number;
  elapsedSeconds: number;
  eruptDamageRatio: number;
  eruptKnockbackDist: number;
  eruptRadius: number;
  from: GridPoint;
  passDamageRatio: number;
  passedEnemyIds: string[];
  passRadius: number;
  position: GridPoint;
  to: GridPoint;
}

/** Multi-tick animated movement effect tracked inside `PowerLabRuntimeState.activeMovementEffects`. */
export type ActiveMovementEffect =
  | {
      bombs: GridPoint[];
      damageRatio: number;
      id: string;
      kind: "backstep-bombs";
      radius: number;
      remainingSeconds: number;
    }
  | {
      damageRatio: number;
      draggedEnemyIds: string[];
      durationSeconds: number;
      elapsedSeconds: number;
      from: GridPoint;
      id: string;
      kind: "bull-rush";
      position: GridPoint;
      radius: number;
      shockwaveRadius: number;
      to: GridPoint;
    }
  | {
      angle: number;
      damageRatio: number;
      durationSeconds: number;
      elapsedSeconds: number;
      from: GridPoint;
      id: string;
      kind: "cyclone";
      position: GridPoint;
      radius: number;
      tickAccumulator: number;
      to: GridPoint;
    }
  | {
      arrivalPos: GridPoint;
      damageRatio: number;
      durationSeconds: number;
      elapsedSeconds: number;
      id: string;
      kind: "delayed-warp";
      originPos: GridPoint;
      radius: number;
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
      baseRadius: number;
      damageRatio: number;
      dir: GridPoint;
      durationSeconds: number;
      elapsedSeconds: number;
      id: string;
      kind: "ramming-roll";
      knockbackDist: number;
      maxRadius: number;
      position: GridPoint;
      speed: number;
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

/** Evaluates parabolic height for a Leap arc at progress `t` in `[0, 1]`. */
export function computeLeapHeight(t: number, peakHeight = 2.0): number {
  const clamped = Math.min(1, Math.max(0, t));
  return Math.sin(clamped * Math.PI) * peakHeight;
}

/**
 * Creates a live parabolic Leap arc state from `from` to `to`.
 * @param from - Starting ground position
 * @param to - Validated landing ground position
 * @param options - Arc duration, peak height, and landing slam tuning
 * @returns Initialized `LeapState`
 */
export function createLeapState(
  from: GridPoint,
  to: GridPoint,
  options?: {
    durationSeconds?: number;
    peakHeight?: number;
    slamDamageRatio?: number;
    slamRadius?: number;
  },
): LeapState {
  return {
    active: true,
    durationSeconds: Math.max(0.05, options?.durationSeconds ?? 0.45),
    elapsedSeconds: 0,
    from: { ...from },
    height: 0,
    peakHeight: Math.max(0.2, options?.peakHeight ?? 2.0),
    slamDamageRatio: Math.max(0, options?.slamDamageRatio ?? 0.8),
    slamRadius: Math.max(0.4, options?.slamRadius ?? 2.2),
    to: { ...to },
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
  const dt = Math.max(0, dtSeconds);
  const nextElapsed = Math.min(
    state.durationSeconds,
    state.elapsedSeconds + dt,
  );
  const progress = nextElapsed / state.durationSeconds;
  const landed = nextElapsed >= state.durationSeconds;
  const position: GridPoint = {
    x: state.from.x + (state.to.x - state.from.x) * progress,
    y: state.from.y + (state.to.y - state.from.y) * progress,
  };
  return {
    landed,
    position,
    state: {
      ...state,
      active: !landed,
      elapsedSeconds: nextElapsed,
      height: landed ? 0 : computeLeapHeight(progress, state.peakHeight),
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
  },
): BurrowState {
  return {
    active: true,
    durationSeconds: Math.max(0.1, options?.durationSeconds ?? 0.55),
    elapsedSeconds: 0,
    eruptDamageRatio: Math.max(0, options?.eruptDamageRatio ?? 1.15),
    eruptKnockbackDist: Math.max(0.2, options?.eruptKnockbackDist ?? 2.0),
    eruptRadius: Math.max(0.5, options?.eruptRadius ?? 2.4),
    from: { ...from },
    passDamageRatio: Math.max(0, options?.passDamageRatio ?? 0.55),
    passedEnemyIds: [],
    passRadius: Math.max(0.3, options?.passRadius ?? 1.05),
    position: { ...from },
    to: { ...to },
  };
}

/**
 * Advances a `BurrowState` tunnel by `dtSeconds`, reporting `emerged: true` strictly once.
 * @param state - Active or finished burrow state
 * @param dtSeconds - Elapsed time step in seconds
 * @returns Updated burrow state, previous/current positions, and emergence flag
 */
export function stepBurrowState(
  state: BurrowState,
  dtSeconds: number,
): {
  emerged: boolean;
  position: GridPoint;
  prevPosition: GridPoint;
  state: BurrowState;
} {
  if (!state.active) {
    return {
      emerged: false,
      position: { ...state.to },
      prevPosition: { ...state.position },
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
  return {
    emerged,
    position,
    prevPosition,
    state: {
      ...state,
      active: !emerged,
      elapsedSeconds: nextElapsed,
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
  return {
    phaseRemainingSeconds: phaseRemaining,
    transformKind: transformRemaining > 0 ? state.transformKind : null,
    transformRemainingSeconds: transformRemaining,
    transformSpeedMultiplier:
      transformRemaining > 0 ? state.transformSpeedMultiplier : 1,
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
 * @returns Updated movement form state
 */
export function activateTransformationForm(
  state: MovementFormState,
  kind: MovementTransformKind,
  durationSeconds?: number,
  speedMultiplier?: number,
): MovementFormState {
  const meta = TRANSFORM_FORM_DEFAULTS[kind];
  return {
    ...state,
    transformKind: kind,
    transformRemainingSeconds: Math.max(
      0.1,
      durationSeconds ?? meta.defaultDurationSeconds,
    ),
    transformSpeedMultiplier: Math.max(
      0.5,
      speedMultiplier ?? meta.speedMultiplier,
    ),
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
