import { plantAtCast, poison } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Earth evolution skill pair for `verdant-1`. */
export const verdant1Skills = {
  ability: {
    combo: "Sprouts all Seeds into 3s bramble patches.",
    cooldownSeconds: 4,
    description:
      "Grow a 4s bramble patch around you that poisons enemies inside.",
    manaCost: 16,
    name: "Bramble Surge",
    steps: [
      {
        at: "cast",
        cue: "evo-bramble",
        strike: {
          every: 0.5,
          kind: "zone",
          radius: 3.2,
          seconds: 4,
          status: poison(0.05),
          tick: 0.2,
          zone: "poison",
        },
      },
      {
        at: "echoes",
        cue: "evo-seed-bloom",
        strike: {
          every: 0.5,
          kind: "zone",
          radius: 2,
          seconds: 3,
          status: poison(0.05),
          tick: 0.13,
          zone: "poison",
        },
        vfx: "evo-roots",
      },
    ],
  },
  movement: {
    combo: "Leaves a Seed where you dug in.",
    cooldownSeconds: 2.4,
    description: "Tunnel underground and erupt, knocking enemies away.",
    mechanic: "burrow",
    name: "Root Burrow",
    params: {
      distance: 3.6,
      durationSeconds: 0.5,
      eruptDamageRatio: 0.7,
      eruptKnockbackDist: 2,
      eruptRadius: 2.4,
      passDamageRatio: 0.35,
      passRadius: 1.05,
    },
    range: 3.6,
    steps: [plantAtCast("evo-move-verdant")],
  },
} satisfies EvolutionSkillPair;
