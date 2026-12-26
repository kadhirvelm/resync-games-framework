import { plantAtCast, plantOnArrival, poison } from "../shared";
import type { EvolutionSkillPair, EvolutionStep } from "../types";

interface IronwoodWaveSpec {
  burstRadius: number;
  count: number;
  delay: number;
  minOuterPushRadius?: number;
  onKill?: EvolutionStep["onKill"];
  push: number;
  ringRadius: number;
  scale: number;
  /** Visual spire height scale in world units (grows dramatically outward, shrinks back in). */
  singleSpriteScale: number;
}

const REGENT_CROWN_WAVES: readonly IronwoodWaveSpec[] = [
  // Outgoing expansion (small center bud -> colossal outer wall)
  {
    burstRadius: 0.95,
    count: 1,
    delay: 0,
    minOuterPushRadius: 1.9,
    push: 1.2,
    ringRadius: 0,
    scale: 0.14,
    singleSpriteScale: 0.82,
  },
  {
    burstRadius: 1.15,
    count: 6,
    delay: 0.22,
    minOuterPushRadius: 3.1,
    push: 1.35,
    ringRadius: 1.6,
    scale: 0.16,
    singleSpriteScale: 1.16,
  },
  {
    burstRadius: 1.35,
    count: 8,
    delay: 0.44,
    minOuterPushRadius: 4.35,
    push: 1.55,
    ringRadius: 2.75,
    scale: 0.19,
    singleSpriteScale: 1.54,
  },
  {
    burstRadius: 1.55,
    count: 10,
    delay: 0.66,
    minOuterPushRadius: 5.65,
    push: 1.75,
    ringRadius: 4.0,
    scale: 0.22,
    singleSpriteScale: 1.96,
  },
  {
    burstRadius: 1.75,
    count: 12,
    delay: 0.88,
    minOuterPushRadius: 7.0,
    push: 1.95,
    ringRadius: 5.3,
    scale: 0.26,
    singleSpriteScale: 2.42,
  },
  {
    burstRadius: 2.0,
    count: 14,
    delay: 1.1,
    minOuterPushRadius: 7.9,
    onKill: "plant",
    push: 2.3,
    ringRadius: 6.6,
    scale: 0.32,
    singleSpriteScale: 2.9,
  },
  // Return wave (sweeps back in from the outer crest, shrinking down while pulling enemies inward)
  {
    burstRadius: 2.1,
    count: 12,
    delay: 1.36,
    push: -1.8,
    ringRadius: 6.2,
    scale: 0.22,
    singleSpriteScale: 2.24,
  },
  {
    burstRadius: 1.5,
    count: 10,
    delay: 1.58,
    push: -1.6,
    ringRadius: 4.0,
    scale: 0.19,
    singleSpriteScale: 1.78,
  },
  {
    burstRadius: 1.3,
    count: 8,
    delay: 1.8,
    push: -1.4,
    ringRadius: 2.75,
    scale: 0.16,
    singleSpriteScale: 1.38,
  },
  {
    burstRadius: 1.12,
    count: 6,
    delay: 2.02,
    push: -1.2,
    ringRadius: 1.6,
    scale: 0.14,
    singleSpriteScale: 1.04,
  },
  {
    burstRadius: 0.9,
    count: 1,
    delay: 2.24,
    push: -0.95,
    ringRadius: 0,
    scale: 0.12,
    singleSpriteScale: 0.74,
  },
];

const SEED_SPROUT_CROWN_WAVES: readonly IronwoodWaveSpec[] = [
  // Outgoing expansion from each sprouted Seed
  {
    burstRadius: 0.9,
    count: 1,
    delay: 0.5,
    minOuterPushRadius: 1.8,
    push: 1.2,
    ringRadius: 0,
    scale: 0.18,
    singleSpriteScale: 0.78,
  },
  {
    burstRadius: 1.1,
    count: 5,
    delay: 0.72,
    minOuterPushRadius: 2.85,
    push: 1.35,
    ringRadius: 1.45,
    scale: 0.2,
    singleSpriteScale: 1.1,
  },
  {
    burstRadius: 1.28,
    count: 6,
    delay: 0.94,
    minOuterPushRadius: 3.95,
    push: 1.5,
    ringRadius: 2.45,
    scale: 0.23,
    singleSpriteScale: 1.45,
  },
  {
    burstRadius: 1.46,
    count: 8,
    delay: 1.16,
    minOuterPushRadius: 5.1,
    push: 1.65,
    ringRadius: 3.55,
    scale: 0.26,
    singleSpriteScale: 1.84,
  },
  {
    burstRadius: 1.66,
    count: 8,
    delay: 1.38,
    minOuterPushRadius: 6.3,
    push: 1.85,
    ringRadius: 4.7,
    scale: 0.3,
    singleSpriteScale: 2.26,
  },
  {
    burstRadius: 1.9,
    count: 10,
    delay: 1.6,
    minOuterPushRadius: 7.2,
    push: 2.15,
    ringRadius: 5.9,
    scale: 0.36,
    singleSpriteScale: 2.68,
  },
  // Return wave closing back toward each Seed
  {
    burstRadius: 2.0,
    count: 8,
    delay: 1.86,
    push: -1.65,
    ringRadius: 5.6,
    scale: 0.26,
    singleSpriteScale: 2.08,
  },
  {
    burstRadius: 1.4,
    count: 8,
    delay: 2.08,
    push: -1.45,
    ringRadius: 3.55,
    scale: 0.22,
    singleSpriteScale: 1.64,
  },
  {
    burstRadius: 1.22,
    count: 6,
    delay: 2.3,
    push: -1.25,
    ringRadius: 2.45,
    scale: 0.19,
    singleSpriteScale: 1.28,
  },
  {
    burstRadius: 1.06,
    count: 5,
    delay: 2.52,
    push: -1.05,
    ringRadius: 1.45,
    scale: 0.16,
    singleSpriteScale: 0.98,
  },
  {
    burstRadius: 0.85,
    count: 1,
    delay: 2.74,
    push: -0.85,
    ringRadius: 0,
    scale: 0.14,
    singleSpriteScale: 0.7,
  },
];

/**
 * Expands a sequence of concentric ironwood wave specs into executable evolution steps.
 * @param at - Anchor (`"cast"` for the Regent, `"echoes"` for every sprouted Seed)
 * @param cue - Audio cue played as each wave erupts
 * @param specs - Ordered expanding and returning ring specifications
 * @returns Timed step list bursting radially outward then pulling back inward
 */
const IRONWOOD_CROWN_SOUND_WAVE_INDICES = new Set([0, 2, 5, 6]);

function buildIronwoodCrownWaves(
  at: "cast" | "echoes",
  cue: EvolutionStep["cue"],
  specs: readonly IronwoodWaveSpec[],
): EvolutionStep[] {
  return specs.map((wave, index) => ({
    at,
    ...(IRONWOOD_CROWN_SOUND_WAVE_INDICES.has(index) ? { cue } : {}),
    ...(wave.delay > 0 ? { delay: wave.delay } : {}),
    ...(wave.onKill ? { onKill: wave.onKill } : {}),
    ...(wave.count > 1
      ? {
          pattern: {
            count: wave.count,
            kind: "ring" as const,
            radius: wave.ringRadius,
          },
        }
      : {}),
    strike: {
      kind: "burst" as const,
      ...(wave.minOuterPushRadius !== undefined
        ? { minOuterPushRadius: wave.minOuterPushRadius }
        : {}),
      push: wave.push,
      pushFromCenter: true,
      radius: wave.burstRadius,
      scale: wave.scale,
      singleSpriteScale: wave.singleSpriteScale,
      status: poison(0.05),
    },
    vfx: "evo-roots" as const,
  }));
}

/** Earth evolution skill pair for `verdant-stag`. */
export const verdantStagSkills = {
  ability: {
    combo:
      "Sprouts all Seeds into their own expanding and returning 360° waves that hurl enemies outward then pull them back in, empowering your waves for 1.8x damage and wider antlers. Peak wave kills drop fresh Seeds.",
    cooldownSeconds: 4.4,
    description:
      "Erupt 6 swelling 360° waves of poisoning ironwood from the center outward, pushing nearby enemies all the way out, then sweep 5 shrinking waves back in to pull them home, and gain speed.",
    manaCost: 18,
    name: "Ironwood Crown",
    sprout: {
      anchor: "cast",
      cue: "evo-seed-bloom",
      damageMultiplier: 1.8,
      note: "1.8x damage, wider antlers, and chain-sprouts all live Seeds",
      radius: 3.5,
      radiusBonus: 0.4,
      vfx: "evo-roots",
    },
    steps: [
      ...buildIronwoodCrownWaves(
        "cast",
        "evo-ironwood-crown",
        REGENT_CROWN_WAVES,
      ),
      {
        at: "self",
        strike: { kind: "haste", ratio: 0.25, seconds: 2.5 },
      },
      ...buildIronwoodCrownWaves(
        "echoes",
        "evo-seed-bloom",
        SEED_SPROUT_CROWN_WAVES,
      ),
    ],
  },
  movement: {
    combo: "Leaves a Seed at both ends.",
    cooldownSeconds: 2.8,
    description:
      "Lower your antlers and charge, carrying enemies. Hold Space to keep dashing faster; release to stop and slam.",
    mechanic: "bull-rush",
    name: "Stag Charge",
    params: {
      accelPerSecond: 12.5,
      baseSpeed: 8.5,
      distance: 8.5,
      durationSeconds: 0.95,
      maxSpeed: 21,
      minHoldDurationSeconds: 0.38,
      shockwaveRadius: 2.6,
    },
    range: 8.5,
    steps: [plantAtCast("evo-stag-charge"), plantOnArrival(0.95)],
  },
} satisfies EvolutionSkillPair;
