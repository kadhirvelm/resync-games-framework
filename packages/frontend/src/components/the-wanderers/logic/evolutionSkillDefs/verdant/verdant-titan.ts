import { plantOnArrival, stun } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Earth evolution skill pair for `verdant-titan`. */
export const verdantTitanSkills = {
  ability: {
    combo:
      "Sprouts all Seeds into crystal eruptions for 1.8x damage and wider blasts. Eruption kills drop fresh Seeds.",
    cooldownSeconds: 4.8,
    description:
      "Paint three glowing fault lines in a threefold cone. Moments later all three lines erupt outward in golden crystal explosions that stun enemies.",
    manaCost: 20,
    name: "Tectonic Rupture",
    sprout: {
      anchor: "aim",
      cue: "evo-seed-bloom",
      damageMultiplier: 1.8,
      note: "1.8x damage, wider blasts, and chain-sprouts all live Seeds",
      radius: 3.5,
      radiusBonus: 0.5,
      vfx: "evo-tectonic-burst",
    },
    steps: [
      {
        at: "cast",
        cue: "evo-tectonic-tear",
        pattern: {
          branches: 3,
          count: 1,
          kind: "line-fan",
          radius: 0,
          spreadRad: 1.04,
          startDistance: 1.05,
        },
        strike: { kind: "paint-line", length: 8.6, seconds: 1.35, width: 2.35 },
        vfx: "evo-tectonic-line",
      },
      {
        at: "cast",
        cue: "evo-tectonic-burst",
        delay: 0.58,
        onKill: "plant",
        pattern: {
          branches: 3,
          count: 4,
          kind: "line-fan",
          radius: 2.15,
          spreadRad: 1.04,
          stagger: 0.085,
          startDistance: 1.8,
        },
        strike: {
          kind: "burst",
          push: 0.55,
          radius: 1.85,
          scale: 0.72,
          status: stun(0.6),
        },
        vfx: "evo-tectonic-burst",
      },
      {
        at: "echoes",
        cue: "evo-seed-bloom",
        delay: 0.58,
        strike: { kind: "burst", push: 0.65, radius: 2.6, scale: 0.9 },
        vfx: "evo-tectonic-burst",
      },
    ],
  },
  movement: {
    combo: "Leaves a Seed in the crater.",
    cooldownSeconds: 3,
    description:
      "Hold to leap further and further, rocketing high above the sky before crashing down in a rippling quake.",
    mechanic: "leap",
    name: "Monolith Crash",
    params: {
      distance: 4.6,
      durationSeconds: 0.78,
      holdToCharge: 1,
      maxChargeSeconds: 1.25,
      maxDistance: 14.5,
      maxDurationSeconds: 1.12,
      maxPeakHeight: 11.5,
      maxSlamDamageRatio: 1.9,
      maxSlamRadius: 4.8,
      peakHeight: 5.8,
      slamDamageRatio: 1.1,
      slamRadius: 3,
      visualTheme: "monolith",
    },
    range: 14.5,
    steps: [
      {
        at: "self",
        cue: "evo-monolith-crash",
        delay: 0.78,
        strike: { kind: "burst", push: 0.8, radius: 3, scale: 0.15 },
        vfx: "evo-quake-crater",
      },
      plantOnArrival(0.78),
    ],
  },
} satisfies EvolutionSkillPair;
