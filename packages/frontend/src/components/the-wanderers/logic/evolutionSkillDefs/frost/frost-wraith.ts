import { chill, stun } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Frost evolution skill pair for `frost-wraith` (Absolute Zero). */
export const frostWraithSkills = {
  ability: {
    combo:
      "Leaves a Zero Pylon with heavy-slow bolts; dash into it to flash-freeze (1.2s stun) and shatter chilled foes.",
    cooldownSeconds: 5,
    description:
      "Draw enemies in, freeze them cold, and leave a floating Zero Pylon behind.",
    manaCost: 20,
    name: "Absolute Zero",
    steps: [
      {
        at: "cast",
        cue: "evo-freeze",
        strike: {
          kind: "burst",
          push: -1.6,
          radius: 4.6,
          scale: 0.25,
          status: chill(4, 0.6),
        },
        vfx: "evo-blizzard",
      },
      {
        at: "cast",
        delay: 0.3,
        strike: {
          kind: "burst",
          radius: 3.8,
          scale: 0.85,
          status: stun(1.2),
          versus: { multiplier: 1.6, state: "chill" },
        },
        vfx: "evo-ice-spires",
      },
      {
        at: "aim",
        cue: "evo-crystal-plant",
        distance: 2.4,
        strike: {
          kind: "plant",
          pylon: {
            boltChillSeconds: 3.5,
            boltChillSlow: 0.55,
            boltScale: 0.22,
            extraShatter: {
              kind: "burst",
              push: 0.8,
              radius: 2.8,
              scale: 0.65,
              status: stun(1.2),
              versus: { multiplier: 1.7, state: "chill" },
              vfx: "evo-ice-spires",
            },
            fireIntervalSeconds: 2.4,
            fireRange: 8,
            shatterShardCount: 10,
            shatterShardScale: 0.45,
            shatterVfx: "evo-mirror",
          },
        },
      },
    ],
  },
  movement: {
    combo:
      "Phasing through a Crystal Pylon flash-freezes, shatters it, and resets Zero Flash.",
    cooldownSeconds: 2.8,
    description:
      "Slip out of time for an instant, passing through walls and attacks.",
    mechanic: "phase",
    name: "Zero Flash",
    params: { durationSeconds: 0.7 },
    range: 4.6,
    steps: [],
  },
} satisfies EvolutionSkillPair;
