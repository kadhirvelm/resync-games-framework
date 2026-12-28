import { chill } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Frost evolution skill pair for `frost-paladin` (Crystal Aegis). */
export const frostPaladinSkills = {
  ability: {
    combo:
      "Leaves a Prism Pylon; dash into it to explode shards, clear enemy shots, heal, and gain a 4s barrier.",
    cooldownSeconds: 5,
    description:
      "Clear incoming shots, gain a 4.5s barrier, release a chilling blast, and leave a Prism Pylon.",
    manaCost: 20,
    name: "Aegis Radiance",
    steps: [
      {
        at: "self",
        cue: "evo-obelisk",
        strike: { kind: "clear-shots", push: 0.8, radius: 4 },
        vfx: "evo-aegis",
      },
      {
        at: "self",
        strike: { healthRatio: 0.14, kind: "ward", seconds: 4.5 },
      },
      {
        at: "self",
        cue: "evo-aurora",
        delay: 0.85,
        strike: {
          kind: "burst",
          push: 1.4,
          radius: 4.2,
          scale: 1.9,
          status: chill(4),
        },
        vfx: "evo-aegis",
      },
      {
        at: "aim",
        cue: "evo-crystal-plant",
        distance: 2.2,
        strike: {
          kind: "plant",
          pylon: {
            boltChillSeconds: 3,
            boltChillSlow: 0.38,
            boltScale: 0.2,
            extraShatter: {
              clearPush: 1.1,
              clearRadius: 3.6,
              healRatio: 0.05,
              kind: "aegis",
              vfx: "evo-aegis",
              wardRatio: 0.1,
              wardSeconds: 4,
            },
            fireIntervalSeconds: 2.4,
            fireRange: 8,
            shatterShardCount: 8,
            shatterShardScale: 0.45,
            shatterVfx: "evo-aegis",
          },
        },
      },
    ],
  },
  movement: {
    combo:
      "Dashing into a Crystal Pylon triggers its radiant shatter and resets Aegis Blink.",
    cooldownSeconds: 2.6,
    description:
      "Blink to safety, wipe out enemy shots around you, and gain a small 2.5s barrier.",
    mechanic: "blink",
    name: "Aegis Blink",
    params: { distance: 4.4 },
    range: 4.4,
    steps: [
      {
        at: "self",
        cue: "evo-move-frost",
        delay: 0.04,
        strike: { kind: "clear-shots", push: 0.9, radius: 3 },
        vfx: "evo-aegis",
      },
      {
        at: "self",
        delay: 0.04,
        strike: { healthRatio: 0.05, kind: "ward", seconds: 2.5 },
      },
    ],
  },
} satisfies EvolutionSkillPair;
