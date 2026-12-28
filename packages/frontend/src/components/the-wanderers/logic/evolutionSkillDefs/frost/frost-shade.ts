import { statusSeed, volley } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Frost evolution skill pair for `frost-shade` (Glacier Shade). */
export const frostShadeSkills = {
  ability: {
    combo:
      "Leaves a Razor Pylon that auto-fires chilling needles; dash into it for 10 shards plus a shatter burst that hits chilled foes harder.",
    cooldownSeconds: 3.6,
    description:
      "Throw a returning cone of ice blades that cut enemies twice and plant a Razor Pylon.",
    manaCost: 16,
    name: "Shard Flurry",
    steps: [
      {
        at: "cast",
        cue: "evo-shards",
        strike: {
          kind: "volley",
          modifiers: volley(
            4,
            0.55,
            { bonusTargets: 3, kind: "pierce" },
            { kind: "boomerang", resetHitsOnReturn: true },
            { kind: "speed", multiplier: 1.5 },
            { effect: statusSeed("chill", 3), kind: "status" },
          ),
          scale: 0.12,
        },
      },
      {
        at: "aim",
        cue: "evo-crystal-plant",
        distance: 2.6,
        strike: {
          kind: "plant",
          pylon: {
            boltChillSeconds: 3,
            boltChillSlow: 0.38,
            boltScale: 0.13,
            extraShatter: {
              kind: "burst",
              radius: 2.4,
              scale: 0.55,
              versus: { multiplier: 1.7, state: "chill" },
              vfx: "evo-mirror",
            },
            fireIntervalSeconds: 2.4,
            fireRange: 7.5,
            shatterPierce: 1,
            shatterShardCount: 10,
            shatterShardScale: 0.42,
            shatterVfx: "evo-mirror",
          },
        },
      },
    ],
  },
  movement: {
    combo: "Dashing through a Crystal Pylon shatters it and resets Shade Step.",
    cooldownSeconds: 2.2,
    description: "Vanish and reappear behind the enemy you are aiming at.",
    mechanic: "shadow-step",
    name: "Shade Step",
    params: { behindOffset: 1.1 },
    range: 5.5,
    steps: [],
  },
} satisfies EvolutionSkillPair;
