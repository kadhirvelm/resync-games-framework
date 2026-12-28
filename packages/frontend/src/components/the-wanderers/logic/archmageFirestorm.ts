import {
  type ActiveSkyBarrage,
  type ActiveSkyBarrageProjectile,
  type CreateSkyBarrageParams,
  createSkyBarrage,
  evaluateSkyBarrageProjectilePose,
  MAX_ACTIVE_SKY_BARRAGES,
  SKY_BARRAGE_MIN_INTERVAL_SECONDS,
  type SkyBarrageImpact,
  stepSkyBarrages,
} from "./skyBarrage";

/** Maximum number of concurrent Ember Archmage firestorms active at once. */
export const MAX_ACTIVE_FIRESTORMS = MAX_ACTIVE_SKY_BARRAGES;

/** Minimum interval floor in seconds between spinning fireball launches. */
export const FIRESTORM_MIN_INTERVAL_SECONDS = SKY_BARRAGE_MIN_INTERVAL_SECONDS;

/** One spinning fireball plummeting down from the sky inside an active firestorm. */
export type ActiveFirestormMeteor = ActiveSkyBarrageProjectile;

/** One active Ember Archmage firestorm raining spinning fireballs around the caster. */
export type ActiveFirestorm = ActiveSkyBarrage;

/** One fireball impact due to explode on the ground this simulation tick. */
export type FirestormImpact = SkyBarrageImpact;

/** Spec passed when creating a new {@link ActiveFirestorm} from a skill beat. */
export type CreateArchmageFirestormParams = CreateSkyBarrageParams;

/**
 * Computes the world-space position and sky height of a falling fireball at progress `t`.
 * Delegates to {@link evaluateSkyBarrageProjectilePose}.
 * @param meteor - Active meteor descriptor
 * @returns Current ground projection (`x`, `y`), altitude `h`, and normalized progress `t`
 */
export const evaluateFirestormMeteorPose = evaluateSkyBarrageProjectilePose;

/**
 * Instantiates a new Ember Archmage firestorm using the reusable {@link createSkyBarrage} foundation.
 * @param params - Authored storm parameters and consumed Wisp count
 * @returns Newly created active firestorm state
 */
export function createArchmageFirestorm(
  params: CreateArchmageFirestormParams,
): ActiveFirestorm {
  return createSkyBarrage({
    affinity: "ember",
    circleVfx: "evo-archmage-circle",
    color: "#f97316",
    impactCue: "evo-archmage-impact",
    impactVfx: "evo-archmage-burst",
    projectileVfx: "evo-archmage-fireball",
    status:
      params.burnRatio && params.burnSeconds
        ? {
            kind: "burn",
            power: params.burnRatio,
            seconds: params.burnSeconds,
          }
        : params.status,
    ...params,
  });
}

/**
 * Advances every active Ember Archmage firestorm by `dt` seconds.
 * Delegates to {@link stepSkyBarrages}.
 */
export const stepArchmageFirestorms = stepSkyBarrages;
