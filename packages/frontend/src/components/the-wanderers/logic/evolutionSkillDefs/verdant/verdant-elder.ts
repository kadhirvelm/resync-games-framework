import { plantAtCast, plantOnArrival, poison, stun } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Earth evolution skill pair for `verdant-elder`. */
export const verdantElderSkills = {
  ability: {
    combo:
      "Sprouts all Seeds into stunning roots for 1.8x damage, +1.5s duration, and 1.5x healing. Root kills drop fresh Seeds.",
    cooldownSeconds: 4.6,
    description:
      "Grow a living 4s heart of brambles that pulls in and poisons enemies while healing you over time.",
    manaCost: 18,
    name: "Bramble Heart",
    sprout: {
      anchor: "cast",
      cue: "evo-seed-bloom",
      damageMultiplier: 1.8,
      durationBonusSeconds: 1.5,
      note: "1.8x damage, +1.5s duration, 1.5x healing, and chain-sprouts all live Seeds",
      radius: 3.5,
      supportMultiplier: 1.5,
      vfx: "evo-roots",
    },
    steps: [
      {
        at: "cast",
        cue: "evo-bramble",
        strike: {
          every: 0.5,
          kind: "zone",
          pull: 0.4,
          radius: 3.2,
          seconds: 4,
          status: poison(0.05),
          tick: 0.2,
          zone: "poison",
        },
        vfx: "evo-snare",
      },
      {
        at: "self",
        delay: 1,
        repeat: { count: 3, every: 1 },
        strike: { healthRatio: 0.015, kind: "mend" },
      },
      {
        at: "echoes",
        cue: "evo-seed-bloom",
        onKill: "plant",
        strike: {
          kind: "burst",
          radius: 2.3,
          scale: 0.5,
          status: stun(0.8),
        },
        vfx: "evo-roots",
      },
    ],
  },
  movement: {
    combo: "Leaves a Seed at both ends.",
    cooldownSeconds: 2.6,
    description: "Tunnel farther and drag passing enemies toward your exit.",
    mechanic: "burrow",
    name: "Gathering Roots",
    params: {
      distance: 4.4,
      durationSeconds: 0.5,
      eruptDamageRatio: 0.6,
      eruptKnockbackDist: 0.3,
      eruptRadius: 2.6,
      passDamageRatio: 0.35,
      passRadius: 1.2,
    },
    range: 4.4,
    steps: [
      plantAtCast("evo-move-verdant"),
      {
        at: "self",
        cue: "evo-bramble",
        delay: 0.53,
        strike: { kind: "burst", push: -1.8, radius: 3.8, scale: 0.2 },
        vfx: "evo-snare",
      },
      plantOnArrival(0.53),
    ],
  },
} satisfies EvolutionSkillPair;
