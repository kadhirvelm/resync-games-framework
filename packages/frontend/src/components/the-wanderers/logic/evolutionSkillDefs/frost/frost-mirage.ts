import { chill } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Frost evolution skill pair for `frost-mirage` (Winter Mirage). */
export const frostMirageSkills = {
  ability: {
    combo:
      "Each Mirror Pylon auto-fires chilling bolts; dash through them to explode 6 homing crystal shards and refund a dash charge.",
    cooldownSeconds: 4.4,
    description:
      "Summon a triangle of three Mirror Pylons around you in a chilling frost pulse.",
    manaCost: 18,
    name: "Hall of Mirrors",
    steps: [
      {
        at: "cast",
        cue: "evo-crystal-plant",
        pattern: { count: 3, kind: "ring", radius: 2.5 },
        strike: { kind: "burst", radius: 1.6, scale: 0.45, status: chill(3) },
        vfx: "evo-mirror",
      },
      {
        at: "cast",
        pattern: { count: 3, kind: "ring", radius: 2.5, stagger: 0.04 },
        strike: {
          kind: "plant",
          pylon: {
            boltChillSeconds: 2.5,
            boltChillSlow: 0.35,
            boltScale: 0.14,
            fireIntervalSeconds: 2.5,
            fireRange: 8,
            shatterHoming: true,
            shatterShardCount: 6,
            shatterShardScale: 0.4,
            shatterVfx: "evo-mirror",
          },
        },
      },
    ],
  },
  movement: {
    charges: 2,
    combo:
      "Dashing through a Crystal Pylon explodes it and restores a Mirage Step charge.",
    cooldownSeconds: 3.2,
    description:
      "Dash away and leave a decoy that explodes. Holds two charges.",
    mechanic: "dash-clone",
    name: "Mirage Step",
    params: {
      durationSeconds: 1.6,
      explodeDamageRatio: 0.6,
      explodeRadius: 1.9,
    },
    range: 4,
    steps: [],
  },
} satisfies EvolutionSkillPair;
