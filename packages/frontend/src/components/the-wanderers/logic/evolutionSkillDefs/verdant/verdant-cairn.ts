import { plantOnArrival, stun } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Earth evolution skill pair for `verdant-cairn`. */
export const verdantCairnSkills = {
  ability: {
    combo:
      "Sprouts all Seeds into stone bursts for 1.8x damage and wider quakes. Ring kills drop fresh Seeds.",
    cooldownSeconds: 4.4,
    description:
      "Slam the ground and stun enemies beside you. A ring of stone then erupts around that slam.",
    manaCost: 18,
    name: "Bedrock Quake",
    sprout: {
      anchor: "cast",
      cue: "evo-seed-bloom",
      damageMultiplier: 1.8,
      note: "1.8x damage, wider quakes, and chain-sprouts all live Seeds",
      radius: 3.5,
      radiusBonus: 0.5,
      vfx: "evo-quake-crater",
    },
    steps: [
      {
        at: "cast",
        cue: "evo-quake",
        strike: {
          kind: "burst",
          radius: 2.4,
          scale: 1.5,
          status: stun(0.8),
        },
        vfx: "evo-quake-crater",
      },
      {
        at: "cast",
        delay: 0.35,
        onKill: "plant",
        pattern: { count: 8, kind: "ring", radius: 3.6 },
        strike: { kind: "burst", push: 0.4, radius: 1.5, scale: 0.6 },
        vfx: "evo-quake-wave",
      },
      {
        at: "echoes",
        cue: "evo-seed-bloom",
        delay: 0.2,
        strike: { kind: "burst", push: 0.8, radius: 2.3, scale: 0.75 },
        vfx: "evo-quake-crater",
      },
    ],
  },
  movement: {
    combo: "Leaves a Seed where you surface.",
    cooldownSeconds: 2.8,
    description:
      "Tunnel slowly but erupt in a wide quake, gaining a small 3s barrier.",
    mechanic: "burrow",
    name: "Quake Burrow",
    params: {
      distance: 3.8,
      durationSeconds: 0.55,
      eruptDamageRatio: 1,
      eruptKnockbackDist: 2.6,
      eruptRadius: 3,
      passDamageRatio: 0.3,
      passRadius: 1.2,
      visualTheme: "quake",
    },
    range: 3.8,
    steps: [
      {
        at: "self",
        cue: "evo-quake",
        delay: 0.57,
        strike: { healthRatio: 0.06, kind: "ward", seconds: 3 },
      },
      plantOnArrival(0.57),
    ],
  },
} satisfies EvolutionSkillPair;
