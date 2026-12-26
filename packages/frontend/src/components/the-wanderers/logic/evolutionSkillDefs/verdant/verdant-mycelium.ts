import { poison } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Earth evolution skill pair for `verdant-mycelium`. */
export const verdantMyceliumSkills = {
  ability: {
    combo:
      "Sprouts all Seeds into wide 4s royal poison courts and doubles court, canopy ring, poison, and spreading infection damage.",
    cooldownSeconds: 5,
    description:
      "Spreads a sprawling 5s fungal court and cascading double mushroom ring that infects enemies; infected foes take continual damage, spread the mycelium to nearby enemies, and explode into another Royal Mycelium at 50% power on death (halving each cascade).",
    manaCost: 20,
    name: "Royal Mycelium",
    sprout: {
      anchor: "cast",
      cue: "evo-seed-bloom",
      damageMultiplier: 2,
      durationBonusSeconds: 0.8,
      note: "doubles court, ring, poison, and infection damage, widens the court, and chain-sprouts all live Seeds into royal poison courts",
      radius: 4.0,
      radiusBonus: 0.65,
      vfx: "evo-mycelium-bloom",
    },
    steps: [
      {
        at: "cast",
        cue: "evo-spores",
        strike: {
          every: 0.5,
          infect: {
            damagePerSecondRatio: 0.24,
            generations: 4,
            seconds: 5.5,
            spreadRadius: 4.8,
          },
          kind: "zone",
          radius: 3.4,
          seconds: 5.0,
          status: poison(0.06, 5),
          tick: 0.17,
          zone: "poison",
        },
        vfx: "evo-mycelium-court",
      },
      {
        at: "cast",
        cue: "evo-seed-bloom",
        delay: 0.34,
        onKill: "plant",
        pattern: { count: 6, kind: "ring", radius: 3.2, stagger: 0.045 },
        strike: {
          infect: {
            damagePerSecondRatio: 0.24,
            generations: 4,
            seconds: 5.5,
            spreadRadius: 4.8,
          },
          kind: "burst",
          push: 0.45,
          radius: 1.9,
          scale: 0.45,
          status: poison(0.06, 5),
        },
        vfx: "evo-mycelium-bloom",
      },
      {
        at: "cast",
        cue: "evo-seed-bloom",
        delay: 0.72,
        onKill: "plant",
        pattern: { count: 10, kind: "ring", radius: 5.6, stagger: 0.032 },
        strike: {
          infect: {
            damagePerSecondRatio: 0.24,
            generations: 4,
            seconds: 5.5,
            spreadRadius: 4.8,
          },
          kind: "burst",
          push: 0.6,
          radius: 2.15,
          scale: 0.45,
          status: poison(0.06, 5),
        },
        vfx: "evo-mycelium-bloom",
      },
      {
        at: "echoes",
        cue: "evo-seed-bloom",
        strike: {
          every: 0.5,
          infect: {
            damagePerSecondRatio: 0.18,
            generations: 3,
            seconds: 5.0,
            spreadRadius: 4.0,
          },
          kind: "zone",
          radius: 2.9,
          seconds: 4.0,
          status: poison(0.06, 5),
          tick: 0.12,
          zone: "poison",
        },
        vfx: "evo-mycelium-court",
      },
    ],
  },
  movement: {
    combo:
      "Branches three glowing offshoots that drop Seeds as you burrow, then drops a fourth Seed on emergence.",
    cooldownSeconds: 2.8,
    description:
      "Glide through the underground fungal web, shooting branching offshoots sideways to sow Seeds before bursting out in royal growth.",
    mechanic: "burrow",
    name: "Fungal Passage",
    params: {
      distance: 5.4,
      durationSeconds: 0.56,
      eruptDamageRatio: 0.6,
      eruptKnockbackDist: 1.6,
      eruptRadius: 2.8,
      passDamageRatio: 0.3,
      passRadius: 1.4,
      visualTheme: "mycelium",
    },
    range: 5.4,
    steps: [
      {
        at: "self",
        cue: "evo-spores",
        delay: 0.56,
        strike: { kind: "plant" },
      },
    ],
  },
} satisfies EvolutionSkillPair;
