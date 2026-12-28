import { chill } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Frost evolution skill pair for `frost-valkyrie` (Aurora Valkyrie). */
export const frostValkyrieSkills = {
  ability: {
    combo:
      "Leaves an Aurora Pylon; dash into it to explode 10 aurora shards, a wide wave, and 2.5s Haste.",
    cooldownSeconds: 4.4,
    description:
      "Beat your wings in widening chilling waves for 2.5s Haste and leave an Aurora Pylon behind.",
    manaCost: 18,
    name: "Aurora Wings",
    steps: [
      {
        at: "self",
        cue: "evo-aurora",
        strike: { kind: "burst", push: 0.4, radius: 2.6, scale: 0.55 },
        vfx: "evo-aurora",
      },
      {
        at: "self",
        cue: "evo-aurora",
        delay: 0.35,
        strike: {
          kind: "burst",
          push: 0.9,
          radius: 4.4,
          scale: 0.72,
          status: chill(4),
        },
        vfx: "evo-aurora",
      },
      { at: "self", strike: { kind: "haste", ratio: 0.25, seconds: 2.5 } },
      {
        at: "aim",
        cue: "evo-crystal-plant",
        distance: 2.6,
        strike: {
          kind: "plant",
          pylon: {
            boltChillSeconds: 3,
            boltChillSlow: 0.38,
            boltScale: 0.2,
            extraShatter: {
              hasteRatio: 0.3,
              hasteSeconds: 2.5,
              kind: "haste-wave",
              push: 0.8,
              radius: 3.4,
              scale: 0.55,
              status: chill(3.5),
              vfx: "evo-aurora",
            },
            fireIntervalSeconds: 2.4,
            fireRange: 8.5,
            shatterShardCount: 10,
            shatterShardScale: 0.44,
            shatterVfx: "evo-aurora",
          },
        },
      },
    ],
  },
  movement: {
    combo:
      "Gliding through a Crystal Pylon explodes it in aurora light and resets Aurora Glide.",
    cooldownSeconds: 3,
    description: "Glide on aurora light, moving fast over hazards.",
    mechanic: "transformation",
    name: "Aurora Glide",
    params: {
      durationSeconds: 1.4,
      speedMultiplier: 1.55,
      transformKind: "bat",
    },
    range: 3.2,
    steps: [],
  },
} satisfies EvolutionSkillPair;
