import type { GridPoint } from "./wandererSimulation";

/** Cursor travel (CSS px) that counts as re-aiming rather than hand jitter. */
const REAIM_DISTANCE_PX = 12;
const MIN_AIM_DISTANCE = 0.1;
const MIN_RUN_SPEED = 0.15;

/** Direction of the last cursor-aimed movement and where the cursor was then. */
export interface MovementAimLock {
  abilityId?: string;
  castAtMs: number;
  direction: GridPoint;
  screenPoint: GridPoint;
}

/** Live inputs that decide where a movement ability goes. */
export interface MovementAimInput {
  abilityId?: string;
  nowMs?: number;
  facing: -1 | 1;
  hoverPoint: GridPoint | null;
  hoverScreenPoint: GridPoint | null;
  lock: MovementAimLock | null;
  moveInput: GridPoint;
  playerPos: GridPoint;
  velocity: GridPoint;
}

/**
 * Aims at the cursor, but keeps the previous direction while the mouse rests.
 * A dash can carry the player past a nearby cursor, and re-aiming at it would
 * turn every following dash around and bounce between the same two spots.
 * @param input - Cursor, player position, and the previous aim lock
 * @returns Cursor direction, or `null` when there is no usable cursor
 */
export function resolveCursorMovementAim(
  input: Pick<
    MovementAimInput,
    | "hoverPoint"
    | "hoverScreenPoint"
    | "lock"
    | "playerPos"
    | "abilityId"
    | "nowMs"
  >,
): GridPoint | null {
  const { hoverPoint, hoverScreenPoint, lock, playerPos } = input;
  if (!hoverPoint || !hoverScreenPoint) return null;
  if (
    lock &&
    lock.abilityId === input.abilityId &&
    (input.nowMs ?? performance.now()) - lock.castAtMs <= 450 &&
    !hasReaimed(lock, hoverScreenPoint)
  ) {
    return lock.direction;
  }
  const direction = {
    x: hoverPoint.x - playerPos.x,
    y: hoverPoint.y - playerPos.y,
  };
  return Math.hypot(direction.x, direction.y) > MIN_AIM_DISTANCE
    ? direction
    : null;
}

/**
 * Picks a movement ability's direction. Most follow the run: held keys, then
 * current motion, then cursor, then facing. Hold-to-charge ones put the cursor
 * first because they are steered with the mouse.
 * @param input - Live movement, cursor, and facing state
 * @param cursorFirst - Whether the cursor outranks keys and motion
 * @returns Direction to cast in, and the lock to remember for the next cast
 */
export function resolveMovementAim(
  input: MovementAimInput,
  cursorFirst = false,
): { direction: GridPoint; lock: MovementAimLock | null } {
  const { facing, hoverScreenPoint, moveInput, velocity } = input;
  const cursorAim = resolveCursorMovementAim(
    cursorFirst ? { ...input, lock: null } : input,
  );
  const isSteering = moveInput.x !== 0 || moveInput.y !== 0;
  const isRunning = Math.hypot(velocity.x, velocity.y) > MIN_RUN_SPEED;
  const canUseCursor = cursorFirst || (!isSteering && !isRunning);
  if (cursorAim && hoverScreenPoint && canUseCursor) {
    return {
      direction: cursorAim,
      lock: cursorFirst
        ? null
        : {
            abilityId: input.abilityId,
            castAtMs: input.nowMs ?? performance.now(),
            direction: cursorAim,
            screenPoint: { ...hoverScreenPoint },
          },
    };
  }
  if (isSteering) return { direction: moveInput, lock: null };
  if (isRunning) return { direction: velocity, lock: null };
  return { direction: { x: facing, y: 0 }, lock: null };
}

/** Whether the pointer moved beyond the chain's jitter tolerance. */
export function hasReaimed(lock: MovementAimLock, point: GridPoint): boolean {
  return (
    Math.hypot(point.x - lock.screenPoint.x, point.y - lock.screenPoint.y) >=
    REAIM_DISTANCE_PX
  );
}

/** Pick the best aligned living target in a 90° forward cone, breaking ties by distance. */
export function pickMovementTarget<
  T extends {
    position: GridPoint;
    health: number;
    behaviorState?: { isUntargetable: boolean };
  },
>(
  origin: GridPoint,
  aim: GridPoint,
  range: number,
  enemies: readonly T[],
): T | undefined {
  const length = Math.hypot(aim.x, aim.y);
  if (!length) return undefined;
  let best: T | undefined;
  let bestScore = Infinity;
  for (const enemy of enemies) {
    if (enemy.health <= 0 || enemy.behaviorState?.isUntargetable) continue;
    const dx = enemy.position.x - origin.x;
    const dy = enemy.position.y - origin.y;
    const distance = Math.hypot(dx, dy);
    if (distance > range || distance < 0.001) continue;
    const alignment = (dx * aim.x + dy * aim.y) / (length * distance);
    if (alignment < Math.SQRT1_2) continue;
    const score = 1 - alignment + (0.05 * distance) / range;
    if (score < bestScore) {
      best = enemy;
      bestScore = score;
    }
  }
  return best;
}
