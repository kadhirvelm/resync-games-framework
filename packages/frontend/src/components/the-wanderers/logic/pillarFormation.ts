import type { AffinityPath } from "../data/regionContent";
import { normalizeDir } from "./combatUtils";
import type {
  EvolutionCue,
  EvolutionStatus,
  EvolutionVfxSlot,
} from "./evolutionSkillDefs/types";
import type { EnemyInstance } from "./gameplayTypes";
import type { GridPoint } from "./wandererSimulation";

/** Seconds for a formation pillar to erupt up out of the ground seam. */
export const PILLAR_FORMATION_RISE_DURATION_SECONDS = 0.28;
/** Seconds at the end of a formation's lifetime for pillars to sink back into the ground. */
export const PILLAR_FORMATION_SINK_DURATION_SECONDS = 0.72;
/** Maximum number of simultaneous active turret pillar formations. */
export const MAX_ACTIVE_PILLAR_FORMATIONS = 3;

const CROWN_PILLAR_SPACING_X = 1.25;
const CROWN_CENTER_OFFSET_Y = 0.72;
const CROWN_ARC_DROP_Y = 0.24;
const CROWN_CENTER_HEIGHT_SCALE = 1.56;
const CROWN_HEIGHT_STEP = 0.26;
const CROWN_MIN_HEIGHT_SCALE = 0.54;
const CROWN_INITIAL_FIRE_DELAY_SECONDS = 0.42;

/** One turret spire inside an {@link ActivePillarFormation}. */
export interface FormationPillar {
  /** Seconds until this pillar fires its next shot. */
  fireCooldownSeconds: number;
  /** Flash intensity (`0..1`) pulsed on the pillar core when firing. */
  fireFlash: number;
  /** Visual height multiplier (`1.56` center, stepping smaller outward). */
  heightScale: number;
  /** World coordinate at the base of this pillar. */
  position: GridPoint;
  /** Stagger delay in seconds before this pillar erupts from the ground. */
  riseDelaySeconds: number;
  /** Signed slot index relative to center (`0`, `±1`, `±2`, ...). */
  slotIndex: number;
  /** Subtle outward splay angle in radians. */
  tiltRad: number;
}

/**
 * Reusable element-agnostic turret pillar formation (e.g. Obsidian Warlord's
 * Basalt Crown, Frost ice-spire arc, or Earth totem ring).
 */
export interface ActivePillarFormation {
  affinity: AffinityPath;
  /** World anchor point (caster position at time of cast). */
  center: GridPoint;
  color: string;
  /** Total active duration in seconds before sinking finishes. */
  durationSeconds: number;
  /** Elapsed seconds since cast. */
  elapsedSeconds: number;
  /** Seconds between shots per pillar. */
  fireIntervalSeconds: number;
  /** Target acquisition range in world units for pillar shots. */
  fireRange: number;
  /** Damage ratio of Attack per fired projectile. */
  fireballScale: number;
  /** Unique formation identifier. */
  id: string;
  /** Optional hand-drawn VFX slot for the pillar sprite. */
  pillarVfx?: EvolutionVfxSlot;
  /** Ordered formation pillars (center first, alternating right & left flanks). */
  pillars: FormationPillar[];
  /** Optional hand-drawn VFX slot for fired projectiles. */
  projectileVfx?: EvolutionVfxSlot;
  /** Remaining lifetime in seconds. */
  remainingSeconds: number;
  /** Deterministic visual seed for pulse variation. */
  seed: number;
  /** Optional audio cue played when a pillar fires. */
  shotCue?: EvolutionCue;
  /** Optional status rider applied by fired projectiles. */
  status?: EvolutionStatus;
}

/** One projectile shot emitted by a turret pillar formation this tick. */
export interface PillarFormationShot {
  affinity: AffinityPath;
  aim: GridPoint;
  color: string;
  crownId: string;
  from: GridPoint;
  projectileVfx?: EvolutionVfxSlot;
  scale: number;
  shotCue?: EvolutionCue;
  status?: EvolutionStatus;
}

/** Input parameters for creating a new {@link ActivePillarFormation}. */
export interface CreatePillarFormationParams {
  affinity?: AffinityPath;
  center: GridPoint;
  color?: string;
  durationSeconds: number;
  fireIntervalSeconds: number;
  fireRange: number;
  fireballScale: number;
  id: string;
  pillarCount: number;
  pillarVfx?: EvolutionVfxSlot;
  projectileVfx?: EvolutionVfxSlot;
  shotCue?: EvolutionCue;
  status?: EvolutionStatus;
}

/**
 * Generates signed crown slot indices radiating outward from center:
 * `0, 1, -1, 2, -2, 3, -3, ...`
 * @param count - Total number of pillars
 * @returns Ordered signed slot offsets
 */
function buildCrownSlotIndices(count: number): number[] {
  const safeCount = Math.max(1, Math.round(count));
  const slots: number[] = [0];
  let step = 1;
  while (slots.length < safeCount) {
    slots.push(step);
    if (slots.length < safeCount) {
      slots.push(-step);
    }
    step += 1;
  }
  return slots;
}

/**
 * Builds world-space crown pillars flanking `center` left and right,
 * tallest at the center and progressively shorter outward.
 * @param center - Cast anchor position in world coordinates
 * @param pillarCount - Total number of pillars (base + consumed Echoes)
 * @returns Initialized formation pillar descriptors
 */
export function buildCrownFormationPillars(
  center: GridPoint,
  pillarCount: number,
): FormationPillar[] {
  const slots = buildCrownSlotIndices(pillarCount);
  const spacingX =
    pillarCount > 7
      ? Math.max(0.92, (CROWN_PILLAR_SPACING_X * 7) / pillarCount)
      : CROWN_PILLAR_SPACING_X;

  return slots.map((slotIndex) => {
    const absSlot = Math.abs(slotIndex);
    const heightScale = Math.max(
      CROWN_MIN_HEIGHT_SCALE,
      CROWN_CENTER_HEIGHT_SCALE - absSlot * CROWN_HEIGHT_STEP,
    );
    const tiltRad = Math.max(-0.26, Math.min(0.26, slotIndex * 0.08));
    return {
      fireCooldownSeconds:
        CROWN_INITIAL_FIRE_DELAY_SECONDS +
        absSlot * 0.14 +
        (slotIndex < 0 ? 0.07 : 0),
      fireFlash: 0,
      heightScale,
      position: {
        x: center.x + slotIndex * spacingX,
        y: center.y + CROWN_CENTER_OFFSET_Y - absSlot * CROWN_ARC_DROP_Y,
      },
      riseDelaySeconds: absSlot * 0.065,
      slotIndex,
      tiltRad,
    };
  });
}

/**
 * Creates a fresh element-agnostic {@link ActivePillarFormation} instance.
 * @param params - Spawn configuration
 * @returns Initialized pillar formation state
 */
export function createPillarFormation(
  params: CreatePillarFormationParams,
): ActivePillarFormation {
  return {
    affinity: params.affinity ?? "ember",
    center: { ...params.center },
    color: params.color ?? "#f97316",
    durationSeconds: params.durationSeconds,
    elapsedSeconds: 0,
    fireballScale: params.fireballScale,
    fireIntervalSeconds: params.fireIntervalSeconds,
    fireRange: params.fireRange,
    id: params.id,
    pillars: buildCrownFormationPillars(params.center, params.pillarCount),
    pillarVfx: params.pillarVfx,
    projectileVfx: params.projectileVfx,
    remainingSeconds: params.durationSeconds,
    seed: params.center.x * 1.73 + params.center.y * 2.41,
    shotCue: params.shotCue,
    status: params.status,
  };
}

/**
 * Finds the nearest living enemy within `maxRange` of `origin`.
 * @param enemies - Candidate enemies
 * @param origin - Search origin
 * @param maxRange - Maximum reach in world units
 * @returns Nearest living enemy, or `undefined` if none are in range
 */
function findNearestEnemyInRange(
  enemies: readonly EnemyInstance[],
  origin: GridPoint,
  maxRange: number,
): EnemyInstance | undefined {
  let best: EnemyInstance | undefined;
  let bestDist = maxRange;
  for (const enemy of enemies) {
    if (enemy.health <= 0) continue;
    const dist = Math.hypot(
      enemy.position.x - origin.x,
      enemy.position.y - origin.y,
    );
    if (dist > bestDist) continue;
    best = enemy;
    bestDist = dist;
  }
  return best;
}

/**
 * Advances all active turret pillar formations by one simulation tick and collects
 * projectile shots fired by risen pillars toward nearby enemies.
 * @param formations - Active formations before this tick
 * @param dt - Clamped elapsed seconds
 * @param enemies - Live enemies to target
 * @returns Remaining formations and projectile shots due this tick
 */
export function stepPillarFormations(
  formations: readonly ActivePillarFormation[],
  dt: number,
  enemies: readonly EnemyInstance[],
): { crowns: ActivePillarFormation[]; shots: PillarFormationShot[] } {
  if (formations.length === 0) {
    return { crowns: [], shots: [] };
  }

  const remaining: ActivePillarFormation[] = [];
  const shots: PillarFormationShot[] = [];

  for (const formation of formations) {
    const remainingSeconds = formation.remainingSeconds - dt;
    if (remainingSeconds <= 0) continue;

    const elapsedSeconds = formation.elapsedSeconds + dt;
    const isSinking =
      remainingSeconds <= PILLAR_FORMATION_SINK_DURATION_SECONDS;

    const nextPillars = formation.pillars.map((pillar) => {
      const fireFlash = Math.max(0, pillar.fireFlash - dt * 3.4);
      const isRisen =
        elapsedSeconds >=
        pillar.riseDelaySeconds + PILLAR_FORMATION_RISE_DURATION_SECONDS;
      if (!isRisen || isSinking) {
        return { ...pillar, fireFlash };
      }

      const nextCooldown = pillar.fireCooldownSeconds - dt;
      if (nextCooldown > 0) {
        return { ...pillar, fireCooldownSeconds: nextCooldown, fireFlash };
      }

      const muzzle: GridPoint = {
        x: pillar.position.x,
        y: pillar.position.y + 0.65 * pillar.heightScale,
      };
      const target = findNearestEnemyInRange(
        enemies,
        muzzle,
        formation.fireRange,
      );
      if (!target) {
        return { ...pillar, fireCooldownSeconds: 0.16, fireFlash };
      }

      const aim = normalizeDir({
        x: target.position.x - muzzle.x,
        y: target.position.y - muzzle.y,
      });
      shots.push({
        affinity: formation.affinity,
        aim,
        color: formation.color,
        crownId: formation.id,
        from: muzzle,
        projectileVfx: formation.projectileVfx,
        scale: formation.fireballScale,
        shotCue: formation.shotCue,
        status: formation.status,
      });
      return {
        ...pillar,
        fireCooldownSeconds: formation.fireIntervalSeconds,
        fireFlash: 1,
      };
    });

    remaining.push({
      ...formation,
      elapsedSeconds,
      pillars: nextPillars,
      remainingSeconds,
    });
  }

  return { crowns: remaining, shots };
}
