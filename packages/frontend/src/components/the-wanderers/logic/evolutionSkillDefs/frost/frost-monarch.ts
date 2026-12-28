import { chill, stun } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Frost evolution skill pair for `frost-monarch` (Rime Monarch). */
export const frostMonarchSkills = {
  ability: {
    combo:
      "Leaves a rapid-fire Crown Pylon; dash into it to explode 12 regal lances and a 1s stunning shockwave.",
    cooldownSeconds: 4.8,
    description:
      "Pass judgment with six chilling spears and a stunning seventh, leaving a Crown Pylon behind.",
    manaCost: 20,
    name: "Glacial Decree",
    steps: [
      {
        at: "target",
        cue: "evo-shards",
        delay: 0.25,
        repeat: { count: 6, every: 0.09 },
        strike: { kind: "burst", radius: 1.6, scale: 0.12, status: chill(4) },
        vfx: "evo-frost-star",
      },
      {
        at: "target",
        cue: "evo-glacier",
        delay: 0.9,
        strike: {
          kind: "burst",
          push: 0.6,
          radius: 2.8,
          scale: 0.62,
          status: stun(1.1),
        },
        vfx: "evo-ice-spires",
      },
      {
        at: "aim",
        cue: "evo-crystal-plant",
        distance: 2.6,
        strike: {
          kind: "plant",
          pylon: {
            boltChillSeconds: 3.5,
            boltChillSlow: 0.42,
            boltScale: 0.13,
            extraShatter: {
              kind: "burst",
              push: 0.7,
              radius: 2.8,
              scale: 0.6,
              status: stun(1),
              vfx: "evo-ice-spires",
            },
            fireIntervalSeconds: 1.6,
            fireRange: 8.5,
            shatterPierce: 1,
            shatterShardCount: 12,
            shatterShardScale: 0.42,
            shatterVfx: "evo-frost-star",
          },
        },
      },
    ],
  },
  movement: {
    combo:
      "Swapping through or onto a Crystal Pylon shatters it and resets Royal Exchange.",
    cooldownSeconds: 2.6,
    description:
      "Trade places with the enemy you aim at. It arrives chilled in the spot you left.",
    mechanic: "position-swap",
    name: "Royal Exchange",
    params: { maxRange: 7 },
    range: 7,
    steps: [
      {
        at: "cast",
        delay: 0.05,
        strike: {
          kind: "burst",
          radius: 2,
          scale: 0.6,
          status: chill(4),
        },
        vfx: "evo-frost-star",
      },
    ],
  },
} satisfies EvolutionSkillPair;
