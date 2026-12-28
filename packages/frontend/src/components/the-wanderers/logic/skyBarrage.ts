import type { AffinityPath } from "../data/regionContent";
import type {
  EvolutionCue,
  EvolutionStatus,
  EvolutionVfxSlot,
} from "./evolutionSkillDefs/types";
import type { EnemyInstance } from "./gameplayTypes";
import type { GridPoint } from "./wandererSimulation";

/** Maximum number of concurrent sky barrages active at once. */
export const MAX_ACTIVE_SKY_BARRAGES = 3;

/** Minimum interval floor in seconds between sky projectile launches. */
export const SKY_BARRAGE_MIN_INTERVAL_SECONDS = 0.085;

/** Default altitude range (world units) from which sky projectiles plunge. */
const SKY_BARRAGE_MIN_START_HEIGHT = 6.2;
const SKY_BARRAGE_MAX_START_HEIGHT = 8.4;

/** Maximum trail points recorded behind each falling projectile. */
const SKY_BARRAGE_TRAIL_LENGTH = 8;

/** One spinning projectile plummeting from the sky inside an active sky barrage. */
export interface ActiveSkyBarrageProjectile {
  elapsedSeconds: number;
  flightSeconds: number;
  id: string;
  impactRadius: number;
  /** Starting diagonal offset relative to `targetPos` so drops swoop dynamically. */
  lateralOffset: GridPoint;
  spinRad: number;
  spinSpeedRadPerSec: number;
  startHeight: number;
  targetPos: GridPoint;
  trail: Array<{ h: number; x: number; y: number }>;
  visualScale: number;
}

/**
 * Reusable element-agnostic sky barrage / meteor storm state.
 * Rains slanted, spinning projectiles across a circle (optionally following the caster)
 * with golden-angle coverage blended with enemy targeting bias.
 */
export interface ActiveSkyBarrage {
  affinity: AffinityPath;
  burnRatio: number;
  burnSeconds: number;
  center: GridPoint;
  circleVfx?: EvolutionVfxSlot;
  color: string;
  consumedEchoCount: number;
  durationSeconds: number;
  elapsedSeconds: number;
  enemyBiasRatio: number;
  fireIntervalSeconds: number;
  fireballScale: number;
  followCaster: boolean;
  id: string;
  impactCue?: EvolutionCue;
  impactRadius: number;
  impactVfx?: EvolutionVfxSlot;
  meteors: ActiveSkyBarrageProjectile[];
  nextMeteorIndex: number;
  projectileVfx?: EvolutionVfxSlot;
  radius: number;
  remainingSeconds: number;
  seed: number;
  spawnCooldownSeconds: number;
  spawnedFireballs: number;
  status?: EvolutionStatus;
  totalFireballs: number;
}

/** One sky-barrage impact due to explode on the ground this simulation tick. */
export interface SkyBarrageImpact {
  affinity: AffinityPath;
  burnRatio: number;
  burnSeconds: number;
  color: string;
  impactCue?: EvolutionCue;
  impactVfx?: EvolutionVfxSlot;
  point: GridPoint;
  radius: number;
  scale: number;
  status?: EvolutionStatus;
  stormId: string;
}

/** Spec passed when creating a new {@link ActiveSkyBarrage}. */
export interface CreateSkyBarrageParams {
  affinity?: AffinityPath;
  baseFireballs: number;
  baseIntervalSeconds: number;
  baseRadius: number;
  burnRatio?: number;
  burnSeconds?: number;
  center: GridPoint;
  circleVfx?: EvolutionVfxSlot;
  color?: string;
  consumedEchoCount: number;
  durationSeconds: number;
  enemyBiasRatio?: number;
  extraFireballsPerEcho: number;
  extraRadiusPerEcho: number;
  fireballScale: number;
  followCaster?: boolean;
  id: string;
  impactCue?: EvolutionCue;
  impactRadius: number;
  impactVfx?: EvolutionVfxSlot;
  intervalReductionPerEcho: number;
  minIntervalSeconds?: number;
  projectileVfx?: EvolutionVfxSlot;
  seed: number;
  status?: EvolutionStatus;
}

/**
 * Computes a deterministic pseudo-random value in `[0, 1)`.
 * @param seed - Positive integer seed value
 * @returns Uniform float in `[0, 1)`
 */
function hash01(seed: number): number {
  let x = (seed | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

/**
 * Computes the world-space position and sky height of a falling barrage projectile.
 * Uses gravity-like acceleration so drops whip faster as they near impact.
 * @param projectile - Active falling projectile descriptor
 * @returns Current ground projection (`x`, `y`), altitude `h`, and normalized progress `t`
 */
export function evaluateSkyBarrageProjectilePose(
  projectile: ActiveSkyBarrageProjectile,
): {
  h: number;
  t: number;
  x: number;
  y: number;
} {
  const t = Math.max(
    0,
    Math.min(
      1,
      projectile.elapsedSeconds / Math.max(0.05, projectile.flightSeconds),
    ),
  );
  const easeFall = t * t * 0.72 + t * 0.28;
  const inv = 1 - easeFall;
  return {
    h: projectile.startHeight * inv,
    t,
    x: projectile.targetPos.x + projectile.lateralOffset.x * inv,
    y: projectile.targetPos.y + projectile.lateralOffset.y * inv,
  };
}

/**
 * Instantiates a new element-agnostic {@link ActiveSkyBarrage} scaled by consumed Echoes.
 * @param params - Authored barrage parameters and consumed Echo count
 * @returns Newly created active sky barrage state
 */
export function createSkyBarrage(
  params: CreateSkyBarrageParams,
): ActiveSkyBarrage {
  const echoes = Math.max(0, Math.floor(params.consumedEchoCount));
  const minInterval = Math.max(
    0.05,
    params.minIntervalSeconds ?? SKY_BARRAGE_MIN_INTERVAL_SECONDS,
  );
  const fireIntervalSeconds = Math.max(
    minInterval,
    params.baseIntervalSeconds - echoes * params.intervalReductionPerEcho,
  );
  const totalFireballs = Math.max(
    1,
    Math.round(params.baseFireballs + echoes * params.extraFireballsPerEcho),
  );
  const radius = Math.max(
    2.5,
    params.baseRadius + echoes * params.extraRadiusPerEcho,
  );
  const spawnSpan = Math.max(0, totalFireballs - 1) * fireIntervalSeconds;
  const durationSeconds = Math.max(params.durationSeconds, spawnSpan + 0.62);
  const burnRatio = params.burnRatio ?? params.status?.power ?? 0;
  const burnSeconds = params.burnSeconds ?? params.status?.seconds ?? 0;

  return {
    affinity: params.affinity ?? "ember",
    burnRatio,
    burnSeconds,
    center: { ...params.center },
    circleVfx: params.circleVfx,
    color: params.color ?? "#f97316",
    consumedEchoCount: echoes,
    durationSeconds,
    elapsedSeconds: 0,
    enemyBiasRatio: params.enemyBiasRatio ?? 0.35,
    fireballScale: params.fireballScale,
    fireIntervalSeconds,
    followCaster: params.followCaster ?? true,
    id: params.id,
    impactCue: params.impactCue,
    impactRadius: params.impactRadius,
    impactVfx: params.impactVfx,
    meteors: [],
    nextMeteorIndex: 0,
    projectileVfx: params.projectileVfx,
    radius,
    remainingSeconds: durationSeconds,
    seed: params.seed,
    spawnCooldownSeconds: 0,
    spawnedFireballs: 0,
    status: params.status,
    totalFireballs,
  };
}

/**
 * Selects the landing spot for the next falling projectile inside `barrage`.
 * Blends wide golden-angle coverage with a configurable bias toward living enemies.
 * @param barrage - Active barrage state
 * @param projectileIndex - Sequential index of this projectile
 * @param enemies - Current enemies in the arena
 * @returns Landing coordinates inside the barrage circle
 */
function pickSkyBarrageDropPoint(
  barrage: ActiveSkyBarrage,
  projectileIndex: number,
  enemies: readonly EnemyInstance[],
): GridPoint {
  const s = barrage.seed + projectileIndex * 73;
  const inside = enemies.filter((enemy) => {
    if (enemy.health <= 0) return false;
    return (
      Math.hypot(
        enemy.position.x - barrage.center.x,
        enemy.position.y - barrage.center.y,
      ) <=
      barrage.radius * 0.92
    );
  });

  if (inside.length > 0 && hash01(s + 11) < barrage.enemyBiasRatio) {
    const picked = inside[Math.floor(hash01(s + 17) * inside.length)];
    if (picked) {
      const jitterAngle = hash01(s + 23) * Math.PI * 2;
      const jitterDist = 0.2 + hash01(s + 29) * 0.95;
      return {
        x: picked.position.x + Math.cos(jitterAngle) * jitterDist,
        y: picked.position.y + Math.sin(jitterAngle) * jitterDist,
      };
    }
  }

  const angle = projectileIndex * 2.3999632297 + (hash01(s + 3) - 0.5) * 0.65;
  const radialUnit = Math.sqrt(0.14 + hash01(s + 7) * 0.82);
  const dist = barrage.radius * radialUnit;
  return {
    x: barrage.center.x + Math.cos(angle) * dist,
    y: barrage.center.y + Math.sin(angle) * dist,
  };
}

/**
 * Spawns one spinning sky-drop projectile inside `barrage`.
 * @param barrage - Active barrage state
 * @param enemies - Current enemies in the arena
 * @returns Newly launched sky projectile descriptor
 */
function spawnSkyBarrageProjectile(
  barrage: ActiveSkyBarrage,
  enemies: readonly EnemyInstance[],
): ActiveSkyBarrageProjectile {
  const idx = barrage.nextMeteorIndex;
  const s = barrage.seed + idx * 101;
  const targetPos = pickSkyBarrageDropPoint(barrage, idx, enemies);
  const startHeight =
    SKY_BARRAGE_MIN_START_HEIGHT +
    hash01(s + 31) *
      (SKY_BARRAGE_MAX_START_HEIGHT - SKY_BARRAGE_MIN_START_HEIGHT);
  const slantAngle = -2.25 + (hash01(s + 37) - 0.5) * 0.7;
  const slantDist = 1.65 + hash01(s + 41) * 1.15;
  const flightSeconds = 0.4 + hash01(s + 43) * 0.14;
  const spinSign = idx % 2 === 0 ? 1 : -1;
  const spinSpeedRadPerSec = spinSign * (11.5 + hash01(s + 47) * 6.5);
  const lateralOffset: GridPoint = {
    x: Math.cos(slantAngle) * slantDist,
    y: Math.sin(slantAngle) * slantDist * 0.65,
  };
  const projectile: ActiveSkyBarrageProjectile = {
    elapsedSeconds: 0,
    flightSeconds,
    id: `${barrage.id}-m-${idx}`,
    impactRadius: barrage.impactRadius,
    lateralOffset,
    spinRad: hash01(s + 53) * Math.PI * 2,
    spinSpeedRadPerSec,
    startHeight,
    targetPos,
    trail: [],
    visualScale: 0.92 + hash01(s + 59) * 0.28,
  };
  const startPose = evaluateSkyBarrageProjectilePose(projectile);
  projectile.trail = [{ h: startPose.h, x: startPose.x, y: startPose.y }];
  return projectile;
}

/**
 * Advances every active sky barrage by `dt` seconds and collects impacts due this tick.
 * @param barrages - Currently active barrages
 * @param dt - Simulation timestep in seconds
 * @param playerPos - Current player world position (used when `followCaster` is true)
 * @param enemies - Current enemies in the arena
 * @returns Remaining active barrages and any ground impacts due this tick
 */
export function stepSkyBarrages(
  barrages: readonly ActiveSkyBarrage[],
  dt: number,
  playerPos: GridPoint,
  enemies: readonly EnemyInstance[],
): { firestorms: ActiveSkyBarrage[]; impacts: SkyBarrageImpact[] } {
  if (barrages.length === 0) {
    return { firestorms: [], impacts: [] };
  }

  const remaining: ActiveSkyBarrage[] = [];
  const impacts: SkyBarrageImpact[] = [];

  for (const storm of barrages) {
    const elapsedSeconds = storm.elapsedSeconds + dt;
    const remainingSeconds = storm.remainingSeconds - dt;
    let spawnCooldownSeconds = storm.spawnCooldownSeconds - dt;
    let spawnedFireballs = storm.spawnedFireballs;
    let nextMeteorIndex = storm.nextMeteorIndex;
    const nextMeteors: ActiveSkyBarrageProjectile[] = [];

    const workingStorm: ActiveSkyBarrage = {
      ...storm,
      center: storm.followCaster ? { ...playerPos } : storm.center,
      elapsedSeconds,
      remainingSeconds,
    };

    for (const meteor of storm.meteors) {
      const nextElapsed = meteor.elapsedSeconds + dt;
      if (nextElapsed >= meteor.flightSeconds) {
        impacts.push({
          affinity: storm.affinity,
          burnRatio: storm.burnRatio,
          burnSeconds: storm.burnSeconds,
          color: storm.color,
          impactCue: storm.impactCue,
          impactVfx: storm.impactVfx,
          point: { ...meteor.targetPos },
          radius: meteor.impactRadius,
          scale: storm.fireballScale,
          status: storm.status,
          stormId: storm.id,
        });
        continue;
      }
      const advanced: ActiveSkyBarrageProjectile = {
        ...meteor,
        elapsedSeconds: nextElapsed,
        spinRad: meteor.spinRad + meteor.spinSpeedRadPerSec * dt,
      };
      const pose = evaluateSkyBarrageProjectilePose(advanced);
      advanced.trail = [
        ...meteor.trail,
        { h: pose.h, x: pose.x, y: pose.y },
      ].slice(-SKY_BARRAGE_TRAIL_LENGTH);
      nextMeteors.push(advanced);
    }

    let spawnsThisTick = 0;
    while (
      spawnedFireballs < storm.totalFireballs &&
      spawnCooldownSeconds <= 0 &&
      spawnsThisTick < 6
    ) {
      nextMeteors.push(
        spawnSkyBarrageProjectile(
          { ...workingStorm, nextMeteorIndex },
          enemies,
        ),
      );
      spawnedFireballs += 1;
      nextMeteorIndex += 1;
      spawnsThisTick += 1;
      spawnCooldownSeconds += storm.fireIntervalSeconds;
    }

    if (
      remainingSeconds > 0 ||
      nextMeteors.length > 0 ||
      spawnedFireballs < storm.totalFireballs
    ) {
      remaining.push({
        ...workingStorm,
        meteors: nextMeteors,
        nextMeteorIndex,
        spawnCooldownSeconds,
        spawnedFireballs,
      });
    }
  }

  return { firestorms: remaining, impacts };
}
