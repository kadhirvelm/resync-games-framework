/** Default bundled hero portrait sprite used across HUD and preview modals. */
export const DUMMY_CHARACTER_SRC = "/the-wanderers/hero/portrait.png";

/** A coordinate on the 2D X-Y grid plane (+X right, +Y up). */
export interface GridPoint {
  x: number;
  y: number;
}

/** Inclusive integer bounds of the walkable grid plane. */
export interface GridBounds {
  maxX: number;
  maxY: number;
  minX: number;
  minY: number;
}

/** Whether the character roams automatically or waits for manual controls. */
type WandererMode = "auto" | "paused";

/** High-level locomotion state used by animation and the HUD. */
export type WandererActivity = "dodging" | "idle" | "walking" | "wandering";

/** Fading silhouette spawned while dodging across the world. */
interface DodgeAfterimage {
  alpha: number;
  facing: -1 | 1;
  point: GridPoint;
}

/** Tunable parameters for walking, wandering, dodging, and resources. */
export interface WandererConfig {
  bounds: GridBounds;
  dodgeBufferSeconds: number;
  dodgeCooldownSeconds: number;
  dodgeDistanceCells: number;
  dodgeDurationSeconds: number;
  dodgeManaCost: number;
  manaRegenPerSecond: number;
  maxHealth: number;
  maxMana: number;
  maxPauseSeconds: number;
  maxTrailLength: number;
  minPauseSeconds: number;
  speedCellsPerSecond: number;
  turnAccelerationMultiplier: number;
  walkAcceleration: number;
  walkDeceleration: number;
  walkSpeedCellsPerSecond: number;
}

/** Immutable snapshot of the character wandering across the X-Y plane. */
export interface WandererState {
  activity: WandererActivity;
  afterimages: DodgeAfterimage[];
  dodgeBufferRemainingSeconds: number;
  bufferedDodgeDirection?: GridPoint;
  dodgeCooldownRemainingSeconds: number;
  dodgeDirection: GridPoint;
  dodgeReadyFlashSeconds: number;
  dodgeRemainingSeconds: number;
  facing: -1 | 1;
  health: number;
  idlePhase: number;
  isMoving: boolean;
  lungeRemainingSeconds: number;
  lungeVelocity: GridPoint;
  mana: number;
  maxHealth: number;
  maxMana: number;
  mode: WandererMode;
  pauseRemainingSeconds: number;
  position: GridPoint;
  target: GridPoint;
  trail: GridPoint[];
  velocity: GridPoint;
  walkPhase: number;
}

/**
 * Camera state mirroring Phaser's `startFollow` pattern: integer `zoom`,
 * frame-rate-independent `lerp`, centered `deadzone` box, and `roundPixels`.
 */
export interface WorldCamera {
  deadzoneHeight: number;
  deadzoneWidth: number;
  lerpX: number;
  lerpY: number;
  pixelsPerUnit: number;
  roundPixels: boolean;
  x: number;
  y: number;
  zoom: number;
}

/** Default open-world bounds centered on the origin (0, 0). */
export const DEFAULT_GRID_BOUNDS: GridBounds = {
  maxX: 24,
  maxY: 18,
  minX: -24,
  minY: -18,
};

/** Default simulation settings tuned for Celeste/Hades-style snappy pivots, crisp stops, and buffered dodge. */
export const DEFAULT_WANDERER_CONFIG: WandererConfig = {
  bounds: DEFAULT_GRID_BOUNDS,
  dodgeBufferSeconds: 0.18,
  dodgeCooldownSeconds: 0.85,
  dodgeDistanceCells: 3.0,
  dodgeDurationSeconds: 0.2,
  dodgeManaCost: 12,
  manaRegenPerSecond: 16,
  maxHealth: 100,
  maxMana: 100,
  maxPauseSeconds: 1.6,
  maxTrailLength: 36,
  minPauseSeconds: 0.55,
  speedCellsPerSecond: 2.35,
  turnAccelerationMultiplier: 2.25,
  walkAcceleration: 62,
  walkDeceleration: 56,
  walkSpeedCellsPerSecond: 4.8,
};

const ARRIVAL_EPSILON = 0.001;
const MAX_STEP_DT_SECONDS = 0.1;
const MANUAL_IDLE_RESUME_SECONDS = 1.1;

/**
 * Clamps a numeric value to the inclusive range `[min, max]`.
 * @param value - Number to clamp
 * @param min - Lower bound
 * @param max - Upper bound
 * @returns The clamped value
 */
function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Normalizes a 2D vector, returning `null` when its length is negligible.
 * @param vector - Raw direction vector
 * @returns Unit vector or `null`
 */
function normalizeVector(vector: GridPoint): GridPoint | null {
  const magnitude = Math.hypot(vector.x, vector.y);
  if (magnitude < ARRIVAL_EPSILON) return null;
  return { x: vector.x / magnitude, y: vector.y / magnitude };
}

/**
 * Clamps a point to stay inside the grid plane bounds.
 * @param point - Candidate grid coordinate
 * @param bounds - Walkable plane bounds
 * @returns Clamped coordinate
 */
export function clampToBounds(point: GridPoint, bounds: GridBounds): GridPoint {
  return {
    x: clamp(point.x, bounds.minX, bounds.maxX),
    y: clamp(point.y, bounds.minY, bounds.maxY),
  };
}

/**
 * Creates the initial wanderer snapshot placed at the grid origin `(0, 0)`.
 * @param bounds - Walkable grid bounds
 * @param config - Simulation config providing starting health and mana caps
 * @returns Starting simulation state
 */
export function createInitialWandererState(
  bounds: GridBounds = DEFAULT_GRID_BOUNDS,
  config: WandererConfig = DEFAULT_WANDERER_CONFIG,
): WandererState {
  const start = clampToBounds({ x: 0, y: 0 }, bounds);
  return {
    activity: "idle",
    afterimages: [],
    dodgeBufferRemainingSeconds: 0,
    dodgeCooldownRemainingSeconds: 0,
    dodgeDirection: { x: 1, y: 0 },
    dodgeReadyFlashSeconds: 0,
    dodgeRemainingSeconds: 0,
    facing: 1,
    health: config.maxHealth,
    idlePhase: 0,
    isMoving: false,
    lungeRemainingSeconds: 0,
    lungeVelocity: { x: 0, y: 0 },
    mana: config.maxMana,
    maxHealth: config.maxHealth,
    maxMana: config.maxMana,
    mode: "auto",
    pauseRemainingSeconds: 0.4,
    position: start,
    target: start,
    trail: [start],
    velocity: { x: 0, y: 0 },
    walkPhase: 0,
  };
}

/**
 * Computes candidate integer grid cells near the current point.
 * Prefers steps of 1-2 cells within bounds so the character wanders naturally.
 * @param current - Current character coordinate
 * @param bounds - Walkable grid bounds
 * @returns Non-empty list of reachable integer coordinates
 */
function getCandidateTargets(
  current: GridPoint,
  bounds: GridBounds,
): GridPoint[] {
  const currentX = Math.round(current.x);
  const currentY = Math.round(current.y);
  const candidates: GridPoint[] = [];

  for (let dx = -2; dx <= 2; dx += 1) {
    for (let dy = -2; dy <= 2; dy += 1) {
      if (dx === 0 && dy === 0) continue;
      if (Math.abs(dx) + Math.abs(dy) > 3) continue;
      const x = currentX + dx;
      const y = currentY + dy;
      if (x < bounds.minX || x > bounds.maxX) continue;
      if (y < bounds.minY || y > bounds.maxY) continue;
      candidates.push({ x, y });
    }
  }

  return candidates;
}

/**
 * Picks a new wandering destination within a comfortable strolling radius.
 * @param current - Current world coordinate
 * @param bounds - Walkable world bounds
 * @param rng - Random source returning a number in `[0, 1)`
 * @returns Next target world coordinate
 */
export function pickNextWanderTarget(
  current: GridPoint,
  bounds: GridBounds,
  rng: () => number = Math.random,
): GridPoint {
  const angle = rng() * Math.PI * 2;
  const distance = 2.6 + rng() * 3.8;
  const candidate = clampToBounds(
    {
      x: Math.round(current.x + Math.cos(angle) * distance),
      y: Math.round(current.y + Math.sin(angle) * distance),
    },
    bounds,
  );
  if (Math.hypot(candidate.x - current.x, candidate.y - current.y) >= 0.9) {
    return candidate;
  }
  const fallback = getCandidateTargets(current, bounds);
  if (fallback.length === 0) {
    return clampToBounds(
      { x: Math.round(current.x), y: Math.round(current.y) },
      bounds,
    );
  }
  const index = clamp(
    Math.floor(rng() * fallback.length),
    0,
    fallback.length - 1,
  );
  return fallback[index] ?? candidate;
}

/**
 * Appends a cell to the breadcrumb trail when it differs from the last entry.
 * @param trail - Existing trail points
 * @param point - New grid coordinate to record
 * @param maxLength - Maximum points retained in the trail
 * @returns Updated trail array
 */
function appendTrailPoint(
  trail: readonly GridPoint[],
  point: GridPoint,
  maxLength: number,
): GridPoint[] {
  const last = trail[trail.length - 1];
  const isSame =
    last !== undefined && Math.hypot(point.x - last.x, point.y - last.y) < 0.08;
  if (isSame) {
    return trail as GridPoint[];
  }
  const next = [...trail, point];
  if (next.length <= maxLength) {
    return next;
  }
  return next.slice(next.length - maxLength);
}

/**
 * Fades dodge afterimages over time and drops fully transparent entries.
 * @param afterimages - Current active afterimages
 * @param dt - Elapsed time in seconds
 * @returns Filtered faded afterimages
 */
function fadeAfterimages(
  afterimages: readonly DodgeAfterimage[],
  dt: number,
): DodgeAfterimage[] {
  if (afterimages.length === 0) return afterimages as DodgeAfterimage[];
  const decay = dt * 3.4;
  return afterimages
    .map((entry) => ({ ...entry, alpha: entry.alpha - decay }))
    .filter((entry) => entry.alpha > 0.02);
}

/**
 * Resolves the facing direction given a horizontal velocity delta.
 * @param current - Current facing sign
 * @param dx - Horizontal displacement
 * @returns Updated facing sign (`-1` left, `1` right)
 */
function nextFacing(current: -1 | 1, dx: number): -1 | 1 {
  if (Math.abs(dx) < ARRIVAL_EPSILON) return current;
  return dx > 0 ? 1 : -1;
}

/**
 * Reports whether the character can trigger a dodge right now.
 * @param state - Current simulation state
 * @param config - Simulation configuration
 * @returns True when not dodging, off cooldown, and enough mana is available
 */
export function canTriggerDodge(
  state: WandererState,
  config: WandererConfig = DEFAULT_WANDERER_CONFIG,
): boolean {
  if (state.dodgeRemainingSeconds > 0) return false;
  if (state.dodgeCooldownRemainingSeconds > 0) return false;
  return state.mana >= config.dodgeManaCost;
}

/**
 * Initiates a quick dodge dash if off cooldown and enough mana is available.
 * @param state - Current simulation state
 * @param moveInput - Current keyboard directional input vector
 * @param config - Dodge distance, duration, cooldown, and mana cost settings
 * @returns Updated state with active dodge, or the unchanged state if unavailable
 */
export function triggerDodge(
  state: WandererState,
  moveInput: GridPoint = { x: 0, y: 0 },
  config: WandererConfig = DEFAULT_WANDERER_CONFIG,
): WandererState {
  if (!canTriggerDodge(state, config)) {
    return state;
  }

  const targetVector = {
    x: state.target.x - state.position.x,
    y: state.target.y - state.position.y,
  };
  const direction = normalizeVector(moveInput) ??
    normalizeVector(targetVector) ?? { x: state.facing, y: 0 };
  const facing = nextFacing(state.facing, direction.x);

  return {
    ...state,
    activity: "dodging",
    afterimages: [
      ...state.afterimages,
      { alpha: 0.58, facing, point: { ...state.position } },
    ].slice(-6),
    dodgeBufferRemainingSeconds: 0,
    dodgeCooldownRemainingSeconds: config.dodgeCooldownSeconds,
    dodgeDirection: direction,
    dodgeReadyFlashSeconds: 0,
    dodgeRemainingSeconds: config.dodgeDurationSeconds,
    facing,
    isMoving: true,
    lungeRemainingSeconds: 0,
    lungeVelocity: { x: 0, y: 0 },
    mana: clamp(state.mana - config.dodgeManaCost, 0, state.maxMana),
    pauseRemainingSeconds: 0,
    target: clampToBounds(
      {
        x: state.position.x + direction.x * config.dodgeDistanceCells,
        y: state.position.y + direction.y * config.dodgeDistanceCells,
      },
      config.bounds,
    ),
    velocity: {
      x:
        (direction.x * config.dodgeDistanceCells) /
        Math.max(0.01, config.dodgeDurationSeconds),
      y:
        (direction.y * config.dodgeDistanceCells) /
        Math.max(0.01, config.dodgeDurationSeconds),
    },
  };
}

/**
 * Triggers a dodge immediately if ready, or buffers the press briefly so
 * tapping Space slightly before cooldown ends fires on the first valid frame.
 * @param state - Current simulation state
 * @param moveInput - Current keyboard directional input vector
 * @param config - Simulation configuration including buffer duration
 * @returns Updated state with active dodge or queued buffer
 */
export function requestDodge(
  state: WandererState,
  moveInput: GridPoint = { x: 0, y: 0 },
  config: WandererConfig = DEFAULT_WANDERER_CONFIG,
): WandererState {
  if (canTriggerDodge(state, config)) {
    return triggerDodge(state, moveInput, config);
  }
  return {
    ...state,
    bufferedDodgeDirection: normalizeVector(moveInput) ?? undefined,
    dodgeBufferRemainingSeconds: config.dodgeBufferSeconds,
  };
}

/**
 * Applies a short forward combat micro-lunge along `direction` so melee swings
 * step tactically into the strike without locking out WASD or dodge cancels.
 * @param state - Current wanderer state
 * @param direction - Strike aim vector
 * @param distanceCells - Total forward step distance in world units
 * @param durationSeconds - Lunge duration in seconds
 * @returns Updated state with active lunge impulse
 */
export function applyAttackLunge(
  state: WandererState,
  direction: GridPoint,
  distanceCells = 0.32,
  durationSeconds = 0.085,
): WandererState {
  const unit = normalizeVector(direction) ?? { x: state.facing, y: 0 };
  const safeDuration = Math.max(0.02, durationSeconds);
  return {
    ...state,
    facing: nextFacing(state.facing, unit.x),
    lungeRemainingSeconds: safeDuration,
    lungeVelocity: {
      x: (unit.x * distanceCells) / safeDuration,
      y: (unit.y * distanceCells) / safeDuration,
    },
    mode: "paused",
    target: state.position,
  };
}

/**
 * Applies a short backward recoil impulse opposite `aimDirection` when firing
 * ranged or beam weapons while keeping the character facing toward the target
 * and never interrupting an active dodge.
 * @param state - Current wanderer state
 * @param aimDirection - Shot aim vector (recoil pushes opposite this vector)
 * @param recoilDistanceCells - Total backward push distance in world units
 * @param durationSeconds - Recoil impulse duration in seconds
 * @returns Updated state with active backward recoil impulse
 */
export function applyRangedRecoil(
  state: WandererState,
  aimDirection: GridPoint,
  recoilDistanceCells: number,
  durationSeconds = 0.09,
): WandererState {
  if (recoilDistanceCells <= 0 || state.dodgeRemainingSeconds > 0) {
    return state;
  }
  const unit = normalizeVector(aimDirection) ?? { x: state.facing, y: 0 };
  const safeDuration = Math.max(0.02, durationSeconds);
  return {
    ...state,
    facing: nextFacing(state.facing, unit.x),
    lungeRemainingSeconds: safeDuration,
    lungeVelocity: {
      x: (-unit.x * recoilDistanceCells) / safeDuration,
      y: (-unit.y * recoilDistanceCells) / safeDuration,
    },
    mode: "paused",
    target: state.position,
  };
}

/**
 * Cancels the tail of an active dodge early into an offensive Dash-Strike,
 * trading remaining dodge immunity for immediate forward strike momentum
 * (mirroring Hades's dash-strike commitment rule).
 * @param state - Current wanderer state
 * @param strikeDirection - Aim vector for the dash-strike
 * @param lungeDistanceCells - Forward thrust distance
 * @returns Updated state exited out of dodge into a crisp strike lunge
 */
export function cancelDodgeIntoStrike(
  state: WandererState,
  strikeDirection: GridPoint,
  lungeDistanceCells = 0.62,
): WandererState {
  const unit = normalizeVector(strikeDirection) ??
    normalizeVector(state.dodgeDirection) ?? { x: state.facing, y: 0 };
  return applyAttackLunge(
    {
      ...state,
      activity: "walking",
      dodgeRemainingSeconds: 0,
      velocity: {
        x: unit.x * 3.2,
        y: unit.y * 3.2,
      },
    },
    unit,
    lungeDistanceCells,
    0.1,
  );
}

/**
 * Moves a velocity vector smoothly toward a target vector by at most `maxDelta`.
 * @param current - Current velocity
 * @param target - Desired velocity
 * @param maxDelta - Maximum speed change this frame
 * @returns Interpolated velocity
 */
function moveTowardsVelocity(
  current: GridPoint,
  target: GridPoint,
  maxDelta: number,
): GridPoint {
  const dx = target.x - current.x;
  const dy = target.y - current.y;
  const distance = Math.hypot(dx, dy);
  if (distance <= maxDelta || distance < ARRIVAL_EPSILON) {
    return target;
  }
  return {
    x: current.x + (dx / distance) * maxDelta,
    y: current.y + (dy / distance) * maxDelta,
  };
}

/**
 * Sends the character toward a player-chosen destination immediately.
 * @param state - Current simulation state
 * @param target - Desired world coordinate
 * @param bounds - Walkable world bounds
 * @returns Updated state with clamped destination
 */
export function setWandererTarget(
  state: WandererState,
  target: GridPoint,
  bounds: GridBounds = DEFAULT_GRID_BOUNDS,
): WandererState {
  const clamped = clampToBounds(
    { x: Math.round(target.x * 2) / 2, y: Math.round(target.y * 2) / 2 },
    bounds,
  );
  const dx = clamped.x - state.position.x;
  const dy = clamped.y - state.position.y;
  const moving = Math.hypot(dx, dy) > ARRIVAL_EPSILON;
  const facing = nextFacing(state.facing, dx);

  return {
    ...state,
    activity: moving ? "walking" : "idle",
    facing,
    isMoving: moving,
    pauseRemainingSeconds: 0,
    target: clamped,
  };
}

/**
 * Advances cooldowns, mana regeneration, and visual afterimages by `dt`.
 * @param state - Current simulation state
 * @param dt - Clamped frame step in seconds
 * @param config - Simulation configuration
 * @returns Base state fields updated for this frame
 */
function tickTimers(
  state: WandererState,
  dt: number,
  config: WandererConfig,
): Pick<
  WandererState,
  | "afterimages"
  | "dodgeBufferRemainingSeconds"
  | "dodgeCooldownRemainingSeconds"
  | "dodgeReadyFlashSeconds"
  | "idlePhase"
  | "mana"
> {
  const prevCooldown = state.dodgeCooldownRemainingSeconds;
  const nextCooldown = Math.max(0, prevCooldown - dt);
  const justReady = prevCooldown > 0 && nextCooldown === 0;
  return {
    afterimages: fadeAfterimages(state.afterimages, dt),
    dodgeBufferRemainingSeconds: Math.max(
      0,
      state.dodgeBufferRemainingSeconds - dt,
    ),
    dodgeCooldownRemainingSeconds: nextCooldown,
    dodgeReadyFlashSeconds: justReady
      ? 0.35
      : Math.max(0, state.dodgeReadyFlashSeconds - dt),
    idlePhase: state.idlePhase + dt * 3.1,
    mana: clamp(state.mana + config.manaRegenPerSecond * dt, 0, state.maxMana),
  };
}

/**
 * Advances the wandering character simulation by one elapsed frame.
 * Priority: active dodge > buffered dodge > fluid WASD walking > deceleration
 * > clicked target > auto-wander.
 * @param state - Previous simulation state
 * @param dtSeconds - Elapsed time since last frame in seconds
 * @param config - Movement, dodge, and resource parameters
 * @param rng - Random source returning a number in `[0, 1)`
 * @param moveInput - Optional WASD/Arrow movement vector
 * @param resolvePosition - Optional collision resolver for world props/water
 * @returns Next immutable simulation state
 */
export function stepWanderer(
  state: WandererState,
  dtSeconds: number,
  config: WandererConfig = DEFAULT_WANDERER_CONFIG,
  rng: () => number = Math.random,
  moveInput: GridPoint = { x: 0, y: 0 },
  resolvePosition?: (point: GridPoint, from: GridPoint) => GridPoint,
): WandererState {
  const dt = clamp(dtSeconds, 0, MAX_STEP_DT_SECONDS);
  if (dt === 0) return state;

  const applyBounds = (
    point: GridPoint,
    from: GridPoint = state.position,
  ): GridPoint =>
    resolvePosition
      ? resolvePosition(point, from)
      : clampToBounds(point, config.bounds);

  const timers = tickTimers(state, dt, config);

  // Execute a buffered Spacebar dodge on the very first valid frame.
  if (
    state.dodgeRemainingSeconds <= 0 &&
    timers.dodgeBufferRemainingSeconds > 0 &&
    timers.dodgeCooldownRemainingSeconds <= 0 &&
    timers.mana >= config.dodgeManaCost
  ) {
    return triggerDodge(
      { ...state, ...timers },
      normalizeVector(moveInput) ?? state.bufferedDodgeDirection ?? moveInput,
      config,
    );
  }

  // 1. Active dodge dash with shaped burst curve & seamless exit handoff
  if (state.dodgeRemainingSeconds > 0) {
    const totalDur = Math.max(0.01, config.dodgeDurationSeconds);
    const stepTime = Math.min(dt, state.dodgeRemainingSeconds);
    const progress = clamp(1 - state.dodgeRemainingSeconds / totalDur, 0, 1);
    // Explosive early burst (1.24x) easing smoothly into exit (0.76x), mean = 1.0
    const curveMult = 1.24 - 0.48 * progress;
    const baseDodgeSpeed = config.dodgeDistanceCells / totalDur;
    const instantSpeed = baseDodgeSpeed * curveMult;
    const nextPosition = applyBounds({
      x: state.position.x + state.dodgeDirection.x * instantSpeed * stepTime,
      y: state.position.y + state.dodgeDirection.y * instantSpeed * stepTime,
    });
    const nextRemaining = Math.max(0, state.dodgeRemainingSeconds - dt);
    const finished = nextRemaining <= 0;
    const heldExitDir = finished ? normalizeVector(moveInput) : null;
    const exitVelocity = heldExitDir
      ? {
          x: heldExitDir.x * config.walkSpeedCellsPerSecond,
          y: heldExitDir.y * config.walkSpeedCellsPerSecond,
        }
      : {
          x: state.dodgeDirection.x * config.walkSpeedCellsPerSecond * 0.55,
          y: state.dodgeDirection.y * config.walkSpeedCellsPerSecond * 0.55,
        };
    let exitActivity: WandererActivity = "dodging";
    if (finished) {
      exitActivity = heldExitDir ? "walking" : "idle";
    }
    const spawnedAfterimage =
      timers.afterimages.length < 6
        ? [
            ...timers.afterimages,
            { alpha: 0.45, facing: state.facing, point: { ...state.position } },
          ]
        : timers.afterimages;

    return {
      ...state,
      ...timers,
      activity: exitActivity,
      afterimages: spawnedAfterimage,
      dodgeRemainingSeconds: nextRemaining,
      facing: heldExitDir
        ? nextFacing(state.facing, heldExitDir.x)
        : state.facing,
      isMoving: !finished || Boolean(heldExitDir),
      lungeRemainingSeconds: 0,
      lungeVelocity: { x: 0, y: 0 },
      pauseRemainingSeconds: finished && !heldExitDir ? 0.2 : 0,
      position: nextPosition,
      target: finished ? nextPosition : state.target,
      trail: appendTrailPoint(state.trail, nextPosition, config.maxTrailLength),
      velocity: finished ? exitVelocity : state.velocity,
      walkPhase: finished ? state.walkPhase : state.walkPhase + dt * 20,
    };
  }

  // Advance any short combat micro-lunge displacement
  const lungeStep = Math.min(dt, Math.max(0, state.lungeRemainingSeconds));
  const nextLungeRemaining = Math.max(0, state.lungeRemainingSeconds - dt);
  const nextLungeVel =
    nextLungeRemaining > 0 ? state.lungeVelocity : { x: 0, y: 0 };
  const lungeDx = state.lungeVelocity.x * lungeStep;
  const lungeDy = state.lungeVelocity.y * lungeStep;

  // 2. Fluid manual walking with snappy turn-around boost & corner sliding
  const manualDirection = normalizeVector(moveInput);
  if (manualDirection) {
    const targetVelocity = {
      x: manualDirection.x * config.walkSpeedCellsPerSecond,
      y: manualDirection.y * config.walkSpeedCellsPerSecond,
    };
    const dot =
      state.velocity.x * manualDirection.x +
      state.velocity.y * manualDirection.y;
    const accelRate =
      dot < 0
        ? config.walkAcceleration * (config.turnAccelerationMultiplier || 2.25)
        : config.walkAcceleration;
    const nextVelocity = moveTowardsVelocity(
      state.velocity,
      targetVelocity,
      accelRate * dt,
    );
    const nextPosition = applyBounds({
      x: state.position.x + nextVelocity.x * dt + lungeDx,
      y: state.position.y + nextVelocity.y * dt + lungeDy,
    });
    const speed = Math.hypot(nextVelocity.x, nextVelocity.y);
    const moving = speed > 0.15;
    return {
      ...state,
      ...timers,
      activity: moving ? "walking" : "idle",
      facing: nextFacing(state.facing, manualDirection.x),
      isMoving: moving,
      lungeRemainingSeconds: nextLungeRemaining,
      lungeVelocity: nextLungeVel,
      pauseRemainingSeconds: MANUAL_IDLE_RESUME_SECONDS,
      position: nextPosition,
      target: nextPosition,
      trail: appendTrailPoint(state.trail, nextPosition, config.maxTrailLength),
      velocity: nextVelocity,
      walkPhase: state.walkPhase + dt * (6 + speed * 1.9),
    };
  }

  // Apply combat micro-lunge when standing still without WASD held
  if (lungeStep > 0) {
    const lungedPos = applyBounds({
      x: state.position.x + lungeDx,
      y: state.position.y + lungeDy,
    });
    return {
      ...state,
      ...timers,
      activity: "walking",
      isMoving: nextLungeRemaining > 0,
      lungeRemainingSeconds: nextLungeRemaining,
      lungeVelocity: nextLungeVel,
      position: lungedPos,
      target: lungedPos,
      trail: appendTrailPoint(state.trail, lungedPos, config.maxTrailLength),
      velocity: moveTowardsVelocity(
        state.velocity,
        { x: 0, y: 0 },
        config.walkDeceleration * dt,
      ),
      walkPhase: state.walkPhase + dt * 10,
    };
  }

  // 3. Move toward active target (auto-wander or click-to-move)
  const dx = state.target.x - state.position.x;
  const dy = state.target.y - state.position.y;
  const distance = Math.hypot(dx, dy);

  if (distance > ARRIVAL_EPSILON) {
    if (state.mode === "paused") {
      return {
        ...state,
        ...timers,
        activity: "idle",
        isMoving: false,
        velocity: { x: 0, y: 0 },
      };
    }
    const maxStep = config.speedCellsPerSecond * dt;
    const arrived = distance <= maxStep;
    const rawNext = arrived
      ? { ...state.target }
      : {
          x: state.position.x + (dx / distance) * maxStep,
          y: state.position.y + (dy / distance) * maxStep,
        };
    const nextPosition = applyBounds(rawNext);
    const blocked =
      !arrived &&
      Math.hypot(
        nextPosition.x - state.position.x,
        nextPosition.y - state.position.y,
      ) <
        maxStep * 0.2;
    const completed = arrived || blocked;
    const pauseDuration = completed
      ? config.minPauseSeconds +
        clamp(rng(), 0, 1) * (config.maxPauseSeconds - config.minPauseSeconds)
      : 0;

    return {
      ...state,
      ...timers,
      activity: completed ? "idle" : "wandering",
      facing: nextFacing(state.facing, dx),
      isMoving: !completed,
      pauseRemainingSeconds: pauseDuration,
      position: nextPosition,
      target: blocked ? nextPosition : state.target,
      trail: appendTrailPoint(state.trail, nextPosition, config.maxTrailLength),
      velocity: completed
        ? { x: 0, y: 0 }
        : {
            x: (dx / distance) * config.speedCellsPerSecond,
            y: (dy / distance) * config.speedCellsPerSecond,
          },
      walkPhase: completed ? 0 : state.walkPhase + dt * 11,
    };
  }

  // 4. Smooth deceleration settle after releasing manual movement keys
  const lingeringSpeed = Math.hypot(state.velocity.x, state.velocity.y);
  if (lingeringSpeed > 0.08) {
    const nextVelocity = moveTowardsVelocity(
      state.velocity,
      { x: 0, y: 0 },
      config.walkDeceleration * dt,
    );
    const nextPosition = applyBounds({
      x: state.position.x + nextVelocity.x * dt,
      y: state.position.y + nextVelocity.y * dt,
    });
    const stillSliding = Math.hypot(nextVelocity.x, nextVelocity.y) > 0.2;
    return {
      ...state,
      ...timers,
      activity: stillSliding ? "walking" : "idle",
      isMoving: stillSliding,
      pauseRemainingSeconds: Math.max(0, state.pauseRemainingSeconds - dt),
      position: nextPosition,
      target: nextPosition,
      trail: appendTrailPoint(state.trail, nextPosition, config.maxTrailLength),
      velocity: nextVelocity,
      walkPhase: stillSliding ? state.walkPhase + dt * 7 : 0,
    };
  }

  // 5. Waiting at destination or paused in manual mode
  if (state.mode === "paused") {
    return {
      ...state,
      ...timers,
      activity: "idle",
      isMoving: false,
      velocity: { x: 0, y: 0 },
      walkPhase: 0,
    };
  }

  const remaining = state.pauseRemainingSeconds - dt;
  if (remaining > 0) {
    return {
      ...state,
      ...timers,
      activity: "idle",
      isMoving: false,
      pauseRemainingSeconds: remaining,
      velocity: { x: 0, y: 0 },
      walkPhase: 0,
    };
  }

  const nextTarget = applyBounds(
    pickNextWanderTarget(state.position, config.bounds, rng),
  );
  return {
    ...state,
    ...timers,
    activity: "wandering",
    facing: nextFacing(state.facing, nextTarget.x - state.position.x),
    isMoving: true,
    pauseRemainingSeconds: 0,
    target: nextTarget,
    velocity: { x: 0, y: 0 },
  };
}

/** Canonical slot identifier reserving `Space` dodge separately from numbered ability slots (`0 | 1 | 2`). */
export const DODGE_ACTION_SLOT = "dodge" as const;

/** Numbered active ability slot indices. Dodge is never assigned to these slots. */
export type NumberedAbilitySlot = 0 | 1 | 2;

/**
 * Checks whether a slot identifier refers to a numbered ability slot (`0 | 1 | 2`)
 * rather than the dedicated `Space` dodge slot.
 * @param slot - Slot identifier to inspect
 * @returns True only for numbered ability slots `0`, `1`, or `2`
 */
export function isNumberedAbilitySlot(
  slot: NumberedAbilitySlot | typeof DODGE_ACTION_SLOT,
): slot is NumberedAbilitySlot {
  return slot === 0 || slot === 1 || slot === 2;
}

/** Dash lifecycle transition emitted strictly once at dash start and once at dash end. */
export type DashLifecycleEventKind = "on-dash-end" | "on-dash-start";

/** Swept segment and dash lifecycle telemetry emitted alongside a simulation step. */
export interface WandererStepTelemetry {
  dashEnded: boolean;
  dashStarted: boolean;
  distanceMoved: number;
  events: DashLifecycleEventKind[];
  from: GridPoint;
  nextState: WandererState;
  sweptSegment: { from: GridPoint; to: GridPoint };
  to: GridPoint;
}

/**
 * Detects dash start/end transitions between two consecutive `WandererState` snapshots.
 * Guarantees a single `on-dash-start` when entering dodge and a single `on-dash-end`
 * when exiting dodge (including early `cancelDodgeIntoStrike` cancels).
 * @param prev - Previous simulation state
 * @param next - Next simulation state
 * @returns Ordered dash lifecycle events (`[]`, `["on-dash-start"]`, or `["on-dash-end"]`)
 */
export function detectDashLifecycleTransition(
  prev: WandererState,
  next: WandererState,
): DashLifecycleEventKind[] {
  const wasDodging = prev.dodgeRemainingSeconds > 0;
  const isDodging = next.dodgeRemainingSeconds > 0;
  if (!wasDodging && isDodging) return ["on-dash-start"];
  if (wasDodging && !isDodging) return ["on-dash-end"];
  return [];
}

/**
 * Runs `stepWanderer` without altering locomotion defaults while returning
 * swept movement geometry, distance moved, and exact dash start/end transitions.
 * @param state - Previous simulation state
 * @param dtSeconds - Elapsed time since last frame in seconds
 * @param config - Movement, dodge, and resource parameters
 * @param rng - Random source returning a number in `[0, 1)`
 * @param moveInput - Optional WASD/Arrow movement vector
 * @param resolvePosition - Optional collision resolver for world props/water
 * @returns Next state paired with swept segment and dash lifecycle telemetry
 */
export function stepWandererWithTelemetry(
  state: WandererState,
  dtSeconds: number,
  config: WandererConfig = DEFAULT_WANDERER_CONFIG,
  rng: () => number = Math.random,
  moveInput: GridPoint = { x: 0, y: 0 },
  resolvePosition?: (point: GridPoint, from: GridPoint) => GridPoint,
): WandererStepTelemetry {
  const from = { ...state.position };
  const nextState = stepWanderer(
    state,
    dtSeconds,
    config,
    rng,
    moveInput,
    resolvePosition,
  );
  const to = { ...nextState.position };
  const events = detectDashLifecycleTransition(state, nextState);
  return {
    dashEnded: events.includes("on-dash-end"),
    dashStarted: events.includes("on-dash-start"),
    distanceMoved: Math.hypot(to.x - from.x, to.y - from.y),
    events,
    from,
    nextState,
    sweptSegment: { from, to },
    to,
  };
}

/**
 * Returns effective screen pixels per world unit (`pixelsPerUnit * zoom`).
 * @param camera - Active camera
 * @returns Scaled pixels per world unit
 */
function effectiveScale(camera: WorldCamera): number {
  return Math.max(1, camera.pixelsPerUnit * Math.max(0.1, camera.zoom));
}

/**
 * Smoothly moves the camera toward the character using Phaser-style deadzone,
 * 60fps-normalized lerp, and world-bounds clamping so empty void never shows.
 * @param camera - Previous camera state
 * @param focus - Target world point (usually the character)
 * @param width - Canvas CSS width in pixels
 * @param height - Canvas CSS height in pixels
 * @param bounds - Full world bounds
 * @param dtSeconds - Elapsed frame step in seconds
 * @returns Updated camera state
 */
export function stepCamera(
  camera: WorldCamera,
  focus: GridPoint,
  width: number,
  height: number,
  bounds: GridBounds,
  dtSeconds: number,
  lookaheadOffset: GridPoint = { x: 0, y: 0 },
): WorldCamera {
  const dt = clamp(dtSeconds, 0, MAX_STEP_DT_SECONDS);
  const scale = effectiveScale(camera);
  const halfViewW = width / (2 * scale);
  const halfViewH = height / (2 * scale);
  const worldW = bounds.maxX - bounds.minX;
  const worldH = bounds.maxY - bounds.minY;
  const targetFocus = {
    x: focus.x + lookaheadOffset.x,
    y: focus.y + lookaheadOffset.y,
  };

  // Deadzone: camera holds still until target steps outside the centered box.
  const halfDeadW = camera.deadzoneWidth / (2 * scale);
  const halfDeadH = camera.deadzoneHeight / (2 * scale);
  let desiredX = camera.x;
  let desiredY = camera.y;

  if (targetFocus.x < camera.x - halfDeadW) {
    desiredX = targetFocus.x + halfDeadW;
  } else if (targetFocus.x > camera.x + halfDeadW) {
    desiredX = targetFocus.x - halfDeadW;
  }

  if (targetFocus.y < camera.y - halfDeadH) {
    desiredY = targetFocus.y + halfDeadH;
  } else if (targetFocus.y > camera.y + halfDeadH) {
    desiredY = targetFocus.y - halfDeadH;
  }

  // Clamp desired camera center to world bounds.
  desiredX =
    worldW <= halfViewW * 2
      ? (bounds.minX + bounds.maxX) / 2
      : clamp(desiredX, bounds.minX + halfViewW, bounds.maxX - halfViewW);
  desiredY =
    worldH <= halfViewH * 2
      ? (bounds.minY + bounds.maxY) / 2
      : clamp(desiredY, bounds.minY + halfViewH, bounds.maxY - halfViewH);

  // Frame-rate-independent exponential smoothing matching Phaser 4.3 lerp semantics.
  const alphaX = 1 - (1 - clamp(camera.lerpX, 0, 1)) ** (dt * 60);
  const alphaY = 1 - (1 - clamp(camera.lerpY, 0, 1)) ** (dt * 60);

  return {
    ...camera,
    x: camera.x + (desiredX - camera.x) * alphaX,
    y: camera.y + (desiredY - camera.y) * alphaY,
  };
}

/**
 * Projects a world coordinate (`+Y` up) into screen pixels through the camera,
 * applying `roundPixels` snapping to avoid sub-pixel shimmer on strokes.
 * @param point - World coordinate
 * @param camera - Active camera
 * @param width - Canvas CSS width in pixels
 * @param height - Canvas CSS height in pixels
 * @returns Pixel coordinates on screen
 */
export function worldToScreen(
  point: GridPoint,
  camera: WorldCamera,
  width: number,
  height: number,
): { x: number; y: number } {
  const scale = effectiveScale(camera);
  const sx = width / 2 + (point.x - camera.x) * scale;
  const sy = height / 2 - (point.y - camera.y) * scale;
  if (!camera.roundPixels) {
    return { x: sx, y: sy };
  }
  return { x: Math.round(sx), y: Math.round(sy) };
}

/**
 * Unprojects a screen pixel position back to clamped world coordinates.
 * @param px - Pointer X in canvas CSS pixels
 * @param py - Pointer Y in canvas CSS pixels
 * @param camera - Active camera
 * @param width - Canvas CSS width in pixels
 * @param height - Canvas CSS height in pixels
 * @param bounds - Full world bounds
 * @returns Clamped world coordinate
 */
export function screenToWorld(
  px: number,
  py: number,
  camera: WorldCamera,
  width: number,
  height: number,
  bounds: GridBounds,
): GridPoint {
  const scale = effectiveScale(camera);
  return clampToBounds(
    {
      x: camera.x + (px - width / 2) / scale,
      y: camera.y - (py - height / 2) / scale,
    },
    bounds,
  );
}

/**
 * Projects a stored cursor position onto the ground beneath the current camera,
 * so a motionless cursor keeps its on-screen aim while the camera moves.
 * @param screenPoint - Cursor in canvas CSS pixels, or `null` when off-canvas
 * @param camera - Current world camera
 * @param width - Viewport width in CSS pixels
 * @param height - Viewport height in CSS pixels
 * @param bounds - World bounds the result is clamped to
 * @returns Hovered world point, or `null` when the cursor is off-canvas
 */
export function projectHoverPoint(
  screenPoint: GridPoint | null,
  camera: WorldCamera,
  width: number,
  height: number,
  bounds: GridBounds,
): GridPoint | null {
  if (!screenPoint) return null;
  return screenToWorld(
    screenPoint.x,
    screenPoint.y,
    camera,
    width,
    height,
    bounds,
  );
}
