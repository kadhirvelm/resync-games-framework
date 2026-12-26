import { plantAtCast, plantOnArrival, poison } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Earth evolution skill pair for `verdant-myth`. */
export const verdantMythSkills = {
  ability: {
    combo:
      "Every live Seed sprouts into an extra Grove Leshy and empowers the main pack for 1.6x bite and poison damage.",
    cooldownSeconds: 4.4,
    description:
      "Summon 3 Grove Leshies for 5.5s that chase enemies and poison them on every bite.",
    manaCost: 18,
    name: "Wild Swarm",
    sprout: {
      anchor: "cast",
      cue: "evo-seed-bloom",
      damageMultiplier: 1.6,
      note: "1.6x bite and poison damage and every live Seed sprouts into an extra Grove Leshy",
      radius: 3.5,
      sproutAllSeeds: true,
      vfx: "evo-spores",
    },
    steps: [
      {
        at: "self",
        cue: "evo-spores",
        strike: {
          archetypeId: "grove-leshy",
          count: 3,
          kind: "summon",
          lifetimeSeconds: 5.5,
          maxActive: 8,
          scale: 0.14,
          status: poison(0.06, 4),
        },
        vfx: "evo-spores",
      },
      {
        at: "echoes",
        cue: "evo-seed-bloom",
        strike: {
          archetypeId: "grove-leshy",
          count: 1,
          kind: "summon",
          lifetimeSeconds: 5.5,
          maxActive: 8,
          scale: 0.14,
          status: poison(0.06, 4),
        },
        vfx: "evo-spores",
      },
      { at: "echoes", strike: { kind: "haste", ratio: 0.2, seconds: 2.5 } },
    ],
  },
  movement: {
    combo: "Drops three Seeds along the sprint.",
    cooldownSeconds: 3.2,
    description: "Shift into a burrowing beast and run fast over hazards.",
    mechanic: "transformation",
    name: "Beast Shift",
    params: {
      durationSeconds: 1.5,
      speedMultiplier: 1.55,
      transformKind: "burrow",
      visualTheme: "beast-shift",
    },
    range: 2.8,
    steps: [
      plantAtCast("evo-move-verdant"),
      plantOnArrival(0.7),
      plantOnArrival(1.45),
    ],
  },
} satisfies EvolutionSkillPair;
