import { plantAtCast, statusSeed, volley } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Fire evolution skill pair for `ember-1`. */
export const ember1Skills = {
  ability: {
    combo:
      "Every orbiting Wisp seeks the nearest enemy and detonates in a burning blast.",
    cooldownSeconds: 4,
    description:
      "Launch a seeking fire wisp that hunts the nearest enemy and detonates on impact, burning nearby foes.",
    manaCost: 18,
    name: "Wisp Detonation",
    steps: [
      {
        at: "cast",
        cue: "evo-erupt",
        strike: {
          explosionVfx: "evo-meteor",
          extendedBehaviors: [
            {
              damageMultiplier: 1.65,
              delaySeconds: 0.06,
              kind: "delayed-explosion",
              knockbackDist: 0.9,
              radius: 2.5,
            },
          ],
          kind: "volley",
          modifiers: volley(
            1,
            0,
            {
              acquireRadius: 13,
              kind: "homing",
              turnRateRadPerSec: 12,
            },
            { kind: "speed", multiplier: 1.2 },
            { effect: statusSeed("burn", 3), kind: "status" },
          ),
          projectileRadius: 0.42,
          scale: 0.72,
          visualSlot: "evo-cinder",
        },
      },
      {
        at: "echoes",
        cue: "evo-cinder-pop",
        delay: 0.08,
        strike: {
          explosionVfx: "evo-meteor",
          extendedBehaviors: [
            {
              damageMultiplier: 1.55,
              delaySeconds: 0.06,
              kind: "delayed-explosion",
              knockbackDist: 0.7,
              radius: 2.2,
            },
          ],
          kind: "volley",
          modifiers: volley(
            1,
            0,
            {
              acquireRadius: 14,
              kind: "homing",
              turnRateRadPerSec: 13,
            },
            { kind: "speed", multiplier: 1.25 },
            { effect: statusSeed("burn", 3), kind: "status" },
          ),
          projectileRadius: 0.38,
          scale: 0.48,
          visualSlot: "evo-cinder",
        },
      },
    ],
  },
  movement: {
    combo: "Ignites an orbiting Wisp.",
    cooldownSeconds: 2.2,
    description:
      "Dash forward, leaving a burning trail and igniting an orbiting Wisp.",
    mechanic: "dash-trail",
    name: "Blaze Trail",
    params: {
      durationSeconds: 2.4,
      element: "fire",
      radius: 0.75,
      statusId: "burn",
    },
    range: 3.6,
    steps: [plantAtCast("evo-move-ember")],
    trail: 0.08,
  },
} satisfies EvolutionSkillPair;
