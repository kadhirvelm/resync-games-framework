import { chill } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Frost evolution skill pair for `frost-bastion` (Rime Bastion). */
export const frostBastionSkills = {
  ability: {
    combo:
      "Leaves a Bastion Pylon; dash into it to explode knockback shards and gain a 4s barrier.",
    cooldownSeconds: 4.4,
    description:
      "Slam up a curved wall of five ice pillars for a 4s barrier and leave a Bastion Pylon behind.",
    manaCost: 18,
    name: "Glacier Wall",
    steps: [
      {
        at: "cast",
        cue: "evo-glacier",
        pattern: {
          count: 5,
          kind: "fan",
          radius: 2.4,
          spreadRad: 1.9,
          stagger: 0.03,
        },
        strike: {
          kind: "burst",
          push: 0.7,
          radius: 1.5,
          scale: 0.52,
          status: chill(4),
        },
        vfx: "evo-ice-spires",
      },
      {
        at: "self",
        strike: { healthRatio: 0.1, kind: "ward", seconds: 4 },
      },
      {
        at: "aim",
        cue: "evo-crystal-plant",
        distance: 2.4,
        strike: {
          kind: "plant",
          pylon: {
            boltChillSeconds: 3,
            boltChillSlow: 0.4,
            boltScale: 0.14,
            extraShatter: {
              healthRatio: 0.12,
              kind: "ward",
              seconds: 4,
              vfx: "evo-ice-spires",
            },
            fireIntervalSeconds: 2.6,
            fireRange: 7.5,
            shatterKnockback: 1.8,
            shatterShardCount: 8,
            shatterShardScale: 0.48,
            shatterVfx: "evo-ice-spires",
          },
        },
      },
    ],
  },
  movement: {
    combo:
      "Dashing into a Crystal Pylon shatters it for shards and resets Bastion Step.",
    cooldownSeconds: 2.4,
    description: "Blink in with a shockwave that pushes and chills enemies.",
    mechanic: "blink",
    name: "Bastion Step",
    params: { distance: 4.2 },
    range: 4.2,
    steps: [
      {
        at: "self",
        cue: "evo-move-frost",
        delay: 0.04,
        strike: {
          kind: "burst",
          push: 1.1,
          radius: 2,
          scale: 0.45,
          status: chill(),
        },
        vfx: "evo-ice-spires",
      },
    ],
  },
} satisfies EvolutionSkillPair;
