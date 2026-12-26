import { plantAtCast, plantOnArrival, poison } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Earth evolution skill pair for `verdant-worldtree`. */
export const verdantWorldtreeSkills = {
  ability: {
    combo:
      "Sprouts all Seeds into 3s healing poison saplings for 1.7x damage, 1.75x healing, +2s duration, and wider roots. Root kills drop fresh Seeds.",
    cooldownSeconds: 5.4,
    description:
      "Grow a great 5s poisoning tree that pulls enemies in with its roots and heals you while it stands.",
    manaCost: 20,
    name: "Worldtree",
    sprout: {
      anchor: "cast",
      cue: "evo-seed-bloom",
      damageMultiplier: 1.7,
      durationBonusSeconds: 2,
      note: "1.7x damage, 1.75x healing, +2s duration, wider roots, and chain-sprouts all live Seeds",
      radius: 3.8,
      radiusBonus: 0.7,
      supportMultiplier: 1.75,
      vfx: "evo-worldtree",
    },
    steps: [
      {
        at: "cast",
        cue: "evo-worldtree",
        strike: {
          every: 0.5,
          kind: "zone",
          radius: 3.8,
          seconds: 5,
          status: poison(0.05),
          tick: 0.13,
          zone: "poison",
        },
        vfx: "evo-worldtree",
      },
      {
        at: "cast",
        cue: "evo-bramble",
        delay: 0.8,
        onKill: "plant",
        repeat: { count: 4, every: 1.1 },
        strike: { kind: "burst", push: -0.4, radius: 4, scale: 0.3 },
      },
      {
        at: "self",
        delay: 0.5,
        repeat: { count: 5, every: 1 },
        strike: { healthRatio: 0.012, kind: "mend" },
      },
      {
        at: "echoes",
        cue: "evo-seed-bloom",
        strike: {
          every: 0.5,
          kind: "zone",
          radius: 1.9,
          seconds: 3,
          status: poison(0.05),
          tick: 0.12,
          zone: "poison",
        },
        vfx: "evo-worldtree",
      },
      {
        at: "echoes",
        delay: 1,
        strike: { healthRatio: 0.015, kind: "mend" },
      },
    ],
  },
  movement: {
    combo: "Leaves a Seed at both ends.",
    cooldownSeconds: 2.8,
    description:
      "Travel the roots and surface in a healing bloom that pushes enemies off you.",
    mechanic: "burrow",
    name: "Rootway",
    params: {
      distance: 4.8,
      durationSeconds: 0.45,
      eruptDamageRatio: 0.55,
      eruptKnockbackDist: 2.4,
      eruptRadius: 2.8,
      passDamageRatio: 0.3,
      passRadius: 1.2,
      visualTheme: "worldtree",
    },
    range: 4.8,
    steps: [
      plantAtCast("evo-move-verdant"),
      plantOnArrival(0.48),
      {
        at: "self",
        cue: "evo-seed-bloom",
        delay: 0.48,
        strike: { healthRatio: 0.015, kind: "mend" },
      },
    ],
  },
} satisfies EvolutionSkillPair;
