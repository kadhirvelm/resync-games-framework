import { chill, statusSeed, volley } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Frost evolution skill pair for `frost-astral` (Permafrost Oracle). */
export const frostAstralSkills = {
  ability: {
    combo:
      "Leaves an Astral Pylon firing homing bolts; dash into it for homing star-shards that echo a second burst 0.75s later.",
    cooldownSeconds: 4.4,
    description:
      "Launch six homing frost stars that repeat moments later and leave an Astral Pylon behind.",
    manaCost: 18,
    name: "Foretold Stars",
    steps: [
      {
        at: "self",
        cue: "evo-aurora",
        repeat: { count: 2, every: 1.2 },
        strike: {
          kind: "volley",
          modifiers: volley(
            6,
            0,
            { acquireRadius: 9, kind: "homing", turnRateRadPerSec: 7 },
            { effect: statusSeed("chill", 3), kind: "status" },
          ),
          scale: 0.1,
        },
        vfx: "evo-frost-star",
      },
      {
        at: "aim",
        cue: "evo-crystal-plant",
        distance: 2.6,
        strike: {
          kind: "plant",
          pylon: {
            boltChillSeconds: 3,
            boltChillSlow: 0.35,
            boltHoming: true,
            boltScale: 0.13,
            extraShatter: {
              delaySeconds: 0.75,
              homing: true,
              kind: "echo-volley",
              shardCount: 6,
              shardScale: 0.35,
              vfx: "evo-aurora",
            },
            fireIntervalSeconds: 1.8,
            fireRange: 9.5,
            shatterHoming: true,
            shatterShardCount: 8,
            shatterShardScale: 0.4,
            shatterVfx: "evo-aurora",
          },
        },
      },
    ],
  },
  movement: {
    combo:
      "Rewinding through or onto a Crystal Pylon detonates echoing stars and resets Astral Rewind.",
    cooldownSeconds: 4,
    description:
      "Step back to where you were three seconds ago, chilling foes you leave behind and recovering some lost Health.",
    mechanic: "rewind",
    name: "Astral Rewind",
    params: { hpRestoreRatio: 0.3, maxDurationSeconds: 3, maxHpRestore: 120 },
    range: 4.5,
    steps: [
      {
        at: "cast",
        strike: {
          kind: "burst",
          radius: 2.2,
          scale: 0.5,
          status: chill(),
        },
        vfx: "evo-frost-star",
      },
    ],
  },
} satisfies EvolutionSkillPair;
