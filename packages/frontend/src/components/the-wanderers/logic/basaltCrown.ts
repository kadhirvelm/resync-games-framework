import {
  type ActivePillarFormation,
  buildCrownFormationPillars,
  type CreatePillarFormationParams,
  createPillarFormation,
  type FormationPillar,
  MAX_ACTIVE_PILLAR_FORMATIONS,
  PILLAR_FORMATION_RISE_DURATION_SECONDS,
  PILLAR_FORMATION_SINK_DURATION_SECONDS,
  type PillarFormationShot,
  stepPillarFormations,
} from "./pillarFormation";

/** Seconds for a crown pillar to erupt up out of the ground seam. */
export const BASALT_CROWN_RISE_DURATION_SECONDS =
  PILLAR_FORMATION_RISE_DURATION_SECONDS;
/** Seconds at the end of a crown's lifetime for pillars to sink back into the ground. */
export const BASALT_CROWN_SINK_DURATION_SECONDS =
  PILLAR_FORMATION_SINK_DURATION_SECONDS;
/** Maximum number of simultaneous active Basalt Crowns. */
export const MAX_ACTIVE_BASALT_CROWNS = MAX_ACTIVE_PILLAR_FORMATIONS;

/** One volcanic basalt spire inside an {@link ActiveBasaltCrown}. */
export type BasaltCrownPillar = FormationPillar;

/** One active volcanic Basalt Crown spawned by `ember-obsidian`. */
export type ActiveBasaltCrown = ActivePillarFormation;

/** One fireball shot emitted by a Basalt Crown pillar this tick. */
export type BasaltCrownShot = PillarFormationShot;

/** Input parameters for creating a new {@link ActiveBasaltCrown}. */
export type CreateBasaltCrownParams = CreatePillarFormationParams;

/**
 * Builds the world-space basalt crown pillars flanking the caster left and right.
 * Delegates to {@link buildCrownFormationPillars}.
 */
export const buildBasaltCrownPillars = buildCrownFormationPillars;

/**
 * Creates a fresh {@link ActiveBasaltCrown} using the reusable {@link createPillarFormation} foundation.
 * @param params - Spawn configuration
 * @returns Initialized crown state
 */
export function createBasaltCrown(
  params: CreateBasaltCrownParams,
): ActiveBasaltCrown {
  return createPillarFormation({
    affinity: "ember",
    color: "#f97316",
    pillarVfx: "evo-basalt-pillar",
    projectileVfx: "evo-cinder",
    shotCue: "evo-basalt-fireball",
    status: { kind: "burn", power: 0.08, seconds: 3 },
    ...params,
  });
}

/**
 * Advances all active Basalt Crowns by one simulation tick and collects fireball shots.
 * Delegates to {@link stepPillarFormations}.
 */
export const stepBasaltCrowns = stepPillarFormations;
