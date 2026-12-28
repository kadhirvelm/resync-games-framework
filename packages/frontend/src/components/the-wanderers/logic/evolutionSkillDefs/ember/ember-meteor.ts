import { burn, plantAtCast, plantOnArrival } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Fire evolution skill pair for `ember-meteor`. */
export const emberMeteorSkills = {
  ability: {
    combo:
      "Each orbiting Wisp consumed drops an extra crashing star and shaves 0.25s off the cooldown. Space hops straight to the nearest crashed star on a reduced cooldown.",
    cooldownPerEcho: 0.25,
    cooldownSeconds: 3.8,
    description:
      "Call five falling stars spread widely around your target. Each star explodes burning star fragments on impact, leaves a cracked crater, and stays on the ground for 10s so Meteor Streak can hop between them.",
    manaCost: 18,
    name: "Starfall",
    steps: [
      {
        at: "target",
        cue: "evo-starfall-impact",
        delay: 0.35,
        repeat: { count: 5, every: 0.17 },
        shake: { intensity: 2.8, seconds: 0.1 },
        strike: {
          kind: "burst",
          plantBeacon: {
            craterVfx: "evo-starfall-crater",
            durationSeconds: 10,
            scatterRadius: 4.3,
            visualSlot: "evo-starfall-star",
          },
          push: 0.3,
          radius: 2.65,
          scale: 0.78,
          status: burn(0.12),
        },
        vfx: "evo-starfall-comet",
      },
      {
        at: "echoes",
        cue: "evo-starfall-impact",
        delay: 0.43,
        shake: { intensity: 2.8, seconds: 0.1 },
        strike: {
          kind: "burst",
          plantBeacon: {
            craterVfx: "evo-starfall-crater",
            durationSeconds: 10,
            scatterRadius: 4.3,
            visualSlot: "evo-starfall-star",
          },
          push: 0.3,
          radius: 2.65,
          scale: 0.78,
          status: burn(0.12),
        },
        vfx: "evo-starfall-comet",
      },
    ],
  },
  movement: {
    combo:
      "Hops ignite 1 orbiting Wisp; calling a fresh star ignites 2 orbiting Wisps.",
    cooldownSeconds: 2.2,
    description:
      "Hop straight to the crashed star closest to your cursor for a much shorter cooldown (0.4s), exploding burning star fragments around it on landing. If no star is available, call one crashing down ahead and then hop onto it (2.2s cooldown).",
    mechanic: "delayed-warp",
    name: "Meteor Streak",
    params: {
      distance: 5.4,
      durationSeconds: 0.24,
      radius: 2.0,
      reducedCooldownSeconds: 0.4,
      visualTheme: "starfall-hop",
    },
    range: 5.4,
    steps: [plantAtCast("evo-move-ember"), plantOnArrival(0.45)],
  },
} satisfies EvolutionSkillPair;
