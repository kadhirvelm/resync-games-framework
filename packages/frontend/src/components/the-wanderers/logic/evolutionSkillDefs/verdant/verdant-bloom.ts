import { plantAtCast, poison } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Earth evolution skill pair for `verdant-bloom`. */
export const verdantBloomSkills = {
  ability: {
    combo:
      "Sprouts all Seeds into 2.5s poison clouds for 2x damage and wider spores.",
    cooldownSeconds: 4,
    description:
      "Blow a massive, fast-moving 2.4s spore cloud forward that slows and shrinks as it travels.",
    manaCost: 16,
    name: "Spore Contagion",
    sprout: {
      anchor: "aim",
      cue: "evo-seed-bloom",
      damageMultiplier: 2,
      note: "2x damage, wider spores, and chain-sprouts all live Seeds into poison clouds",
      radius: 3.5,
      radiusBonus: 0.6,
      sproutAllSeeds: true,
      vfx: "evo-spores",
    },
    steps: [
      {
        at: "aim",
        cue: "evo-spores",
        distance: 1.5,
        strike: {
          drift: 5.8,
          driftDecelerates: true,
          endRadiusRatio: 0.28,
          every: 0.4,
          kind: "zone",
          radius: 3.6,
          seconds: 2.4,
          status: poison(0.06, 5),
          tick: 0.16,
          zone: "poison",
        },
        vfx: "evo-spores",
      },
      {
        at: "echoes",
        cue: "evo-seed-bloom",
        strike: {
          every: 0.5,
          kind: "zone",
          radius: 2.2,
          seconds: 2.5,
          status: poison(0.06, 5),
          tick: 0.11,
          zone: "poison",
        },
        vfx: "evo-spores",
      },
    ],
  },
  movement: {
    charges: 2,
    combo: "Leaves a Seed where you dug in.",
    cooldownSeconds: 3.2,
    description:
      "Take a short tunnel that ends in a 2s cloud of spores. Holds two charges.",
    mechanic: "burrow",
    name: "Spore Tunnel",
    params: {
      distance: 3.4,
      durationSeconds: 0.34,
      eruptDamageRatio: 0.35,
      eruptKnockbackDist: 1,
      eruptRadius: 2,
      passDamageRatio: 0.2,
      passRadius: 1.1,
    },
    range: 3.4,
    steps: [
      plantAtCast("evo-move-verdant"),
      {
        at: "self",
        cue: "evo-spores",
        delay: 0.36,
        strike: {
          every: 0.5,
          kind: "zone",
          radius: 1.7,
          seconds: 2,
          status: poison(0.05),
          tick: 0.06,
          zone: "poison",
        },
        vfx: "evo-spores",
      },
    ],
  },
} satisfies EvolutionSkillPair;
