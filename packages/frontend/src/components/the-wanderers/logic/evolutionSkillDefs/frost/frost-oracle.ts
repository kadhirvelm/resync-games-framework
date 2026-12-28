import { chill } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Frost evolution skill pair for `frost-oracle` (Blizzard Caller). */
export const frostOracleSkills = {
  ability: {
    combo:
      "Leaves a Storm Pylon that fires long-range chill bolts; dash into it to explode shards and leave a 2.6s mini-blizzard.",
    cooldownSeconds: 4.6,
    description:
      "Send a snowstorm rolling forward for 3.6s and leave a floating Storm Pylon behind.",
    manaCost: 18,
    name: "Rolling Blizzard",
    steps: [
      {
        at: "aim",
        cue: "evo-blizzard",
        distance: 1.2,
        strike: {
          drift: 1.1,
          every: 0.4,
          kind: "zone",
          pull: 0.28,
          radius: 2.9,
          seconds: 3.6,
          status: chill(3),
          tick: 0.22,
          zone: "web",
        },
        vfx: "evo-blizzard",
      },
      {
        at: "aim",
        cue: "evo-crystal-plant",
        distance: 2.6,
        strike: {
          kind: "plant",
          pylon: {
            boltChillSeconds: 3,
            boltChillSlow: 0.4,
            boltScale: 0.18,
            extraShatter: {
              every: 0.4,
              kind: "zone",
              pull: 0.2,
              radius: 2.2,
              seconds: 2.6,
              status: chill(3),
              tick: 0.15,
              vfx: "evo-blizzard",
            },
            fireIntervalSeconds: 1.1,
            fireRange: 9,
            shatterShardCount: 8,
            shatterShardScale: 0.42,
            shatterVfx: "evo-blizzard",
          },
        },
      },
    ],
  },
  movement: {
    combo:
      "Warping onto a Crystal Pylon detonates it into a blizzard burst and resets Snowdrift Warp.",
    cooldownSeconds: 2.6,
    description:
      "Mark a spot ahead and warp to it a moment later in a burst of snow.",
    mechanic: "delayed-warp",
    name: "Snowdrift Warp",
    params: { distance: 4.8, durationSeconds: 0.4, radius: 1.7 },
    range: 4.8,
    steps: [],
  },
} satisfies EvolutionSkillPair;
