import { chill } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Frost evolution skill pair for `frost-tempest` (Tempest Sovereign). */
export const frostTempestSkills = {
  ability: {
    combo:
      "Plants two flanking Spire Pylons; dash into one to explode storm shards and call down chaining lightning bolts.",
    cooldownSeconds: 5,
    description:
      "Wrap yourself in a 3.6s storm that strikes five times and plant two Spire Pylons beside you.",
    manaCost: 20,
    name: "Seven-Spire Storm",
    steps: [
      {
        at: "cast",
        cue: "evo-blizzard",
        strike: {
          every: 0.5,
          follow: true,
          kind: "zone",
          radius: 3.2,
          seconds: 3.6,
          status: chill(3),
          tick: 0.12,
          zone: "web",
        },
        vfx: "evo-blizzard",
      },
      {
        at: "self",
        cue: "evo-crystal-pop",
        delay: 0.4,
        repeat: { count: 5, every: 0.5 },
        strike: { kind: "zap", radius: 6, scale: 0.13, targets: 3 },
      },
      {
        at: "cast",
        cue: "evo-crystal-plant",
        pattern: { count: 2, kind: "fan", radius: 2.5, spreadRad: 1.35 },
        strike: {
          kind: "plant",
          pylon: {
            boltChillSeconds: 3,
            boltChillSlow: 0.4,
            boltScale: 0.12,
            extraShatter: {
              kind: "zap",
              radius: 6.5,
              scale: 0.65,
              status: chill(3.5),
              targets: 3,
              vfx: "evo-frost-star",
            },
            fireIntervalSeconds: 2.6,
            fireRange: 8.5,
            shatterShardCount: 8,
            shatterShardScale: 0.4,
            shatterVfx: "evo-blizzard",
          },
        },
      },
    ],
  },
  movement: {
    combo:
      "Spinning through a Crystal Pylon calls down lightning shards and resets Tempest Ride.",
    cooldownSeconds: 2.8,
    description: "Ride a whirlwind forward, cutting everything around you.",
    mechanic: "cyclone",
    name: "Tempest Ride",
    params: { distance: 4.8, durationSeconds: 0.6, radius: 1.9 },
    range: 4.8,
    steps: [],
  },
} satisfies EvolutionSkillPair;
