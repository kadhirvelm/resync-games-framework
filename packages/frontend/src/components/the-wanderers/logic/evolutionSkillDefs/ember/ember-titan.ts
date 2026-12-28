import { burn, plantOnArrival } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Fire evolution skill pair for `ember-titan`. */
export const emberTitanSkills = {
  ability: {
    combo:
      "Consumes every orbiting Wisp. Each Wisp adds +0.6 radius and +0.6s duration to the pool.",
    cooldownSeconds: 4.4,
    description:
      "Form a 4s molten pool right around you that burns and deals ongoing damage to enemies inside.",
    manaCost: 18,
    name: "Molten Faultline",
    steps: [
      {
        at: "cast",
        cue: "evo-magma",
        shake: { intensity: 7.5, seconds: 0.22 },
        strike: {
          consumeEchoes: {
            durationSecondsPerEcho: 0.6,
            radiusPerEcho: 0.6,
          },
          every: 0.4,
          kind: "zone",
          radius: 2.6,
          seconds: 4,
          status: burn(0.12),
          tick: 0.2,
          zone: "flame",
        },
        vfx: "evo-lava-pool",
      },
    ],
  },
  movement: {
    combo: "Ignites an orbiting Wisp when the charge ends.",
    cooldownSeconds: 2.6,
    description:
      "Charge and carry enemies with you. Hold Space (up to 2.2s) to accelerate; release for a slam and 2.5s barrier.",
    mechanic: "bull-rush",
    name: "Magma Charge",
    params: {
      accelPerSecond: 11.5,
      baseSpeed: 8.0,
      distance: 7.2,
      durationSeconds: 0.85,
      maxHoldDurationSeconds: 2.2,
      maxSpeed: 19,
      minHoldDurationSeconds: 0.35,
      shockwaveRadius: 2.3,
    },
    range: 7.2,
    steps: [
      {
        at: "self",
        cue: "evo-magma",
        delay: 0.44,
        strike: { healthRatio: 0.05, kind: "ward", seconds: 2.5 },
      },
      plantOnArrival(0.44),
    ],
  },
} satisfies EvolutionSkillPair;
