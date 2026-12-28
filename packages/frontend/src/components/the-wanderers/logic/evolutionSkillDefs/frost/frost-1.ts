import { statusSeed, volley } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Frost evolution skill pair for `frost-1` (Frost Wisp). */
export const frost1Skills = {
  ability: {
    combo:
      "Leaves a floating Crystal Pylon that auto-fires chilling bolts; dash into it to explode 8 ice shards in all directions and reset your dash.",
    cooldownSeconds: 4,
    description:
      "Fire a chilling cone of five ice shards and leave a floating Crystal Pylon behind.",
    manaCost: 16,
    name: "Glacial Shatter",
    steps: [
      {
        at: "cast",
        cue: "evo-shards",
        strike: {
          kind: "volley",
          modifiers: volley(
            5,
            1.65,
            { bonusTargets: 1, kind: "pierce" },
            { kind: "speed", multiplier: 1.35 },
            { effect: statusSeed("chill", 3.5), kind: "status" },
          ),
          scale: 0.5,
        },
        vfx: "evo-frost-star",
      },
      {
        at: "aim",
        cue: "evo-crystal-plant",
        distance: 2.4,
        strike: {
          kind: "plant",
          pylon: {
            boltChillSeconds: 2.5,
            boltChillSlow: 0.35,
            boltScale: 0.34,
            fireHealthCost: 25,
            fireIntervalSeconds: 4.2,
            fireRange: 7.5,
            shatterShardCount: 8,
            shatterShardScale: 0.45,
          },
        },
      },
    ],
  },
  movement: {
    combo:
      "Dashing into a Crystal Pylon explodes it into ice shards in all directions and resets your dash.",
    cooldownSeconds: 2,
    description: "Blink through space in a burst of frost.",
    mechanic: "blink",
    name: "Crystal Blink",
    params: { distance: 4.2 },
    range: 4.2,
    steps: [],
  },
} satisfies EvolutionSkillPair;
