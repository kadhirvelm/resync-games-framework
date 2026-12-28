import { chill, stun } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Frost evolution skill pair for `frost-juggernaut` (Glacier Dreadnought). */
export const frostJuggernautSkills = {
  ability: {
    combo:
      "Leaves a Glacier Pylon ahead; dash into it to erupt heavy knockback shards and a 1s stunning slam.",
    cooldownSeconds: 4.8,
    description:
      "Send a chilling avalanche down your aim that pushes and stuns enemies, leaving a Glacier Pylon.",
    manaCost: 20,
    name: "Avalanche",
    steps: [
      {
        at: "aim",
        cue: "evo-glacier",
        distance: 1.5,
        pattern: { count: 4, kind: "line", radius: 1.9, stagger: 0.13 },
        strike: {
          kind: "burst",
          push: 1.1,
          radius: 2.3,
          scale: 0.62,
          status: chill(4),
        },
        vfx: "evo-ice-spires",
      },
      {
        at: "aim",
        delay: 0.6,
        distance: 7.4,
        strike: {
          kind: "burst",
          push: 0.8,
          radius: 3.4,
          scale: 0.8,
          status: stun(1.1),
        },
        vfx: "evo-ice-spires",
      },
      {
        at: "aim",
        cue: "evo-crystal-plant",
        delay: 0.35,
        distance: 3.8,
        strike: {
          kind: "plant",
          pylon: {
            boltChillSeconds: 3.5,
            boltChillSlow: 0.45,
            boltScale: 0.22,
            extraShatter: {
              kind: "burst",
              push: 1.5,
              radius: 3.2,
              scale: 0.75,
              status: stun(1),
              vfx: "evo-ice-spires",
            },
            fireIntervalSeconds: 1.15,
            fireRange: 8,
            shatterKnockback: 2.2,
            shatterShardCount: 8,
            shatterShardScale: 0.5,
            shatterVfx: "evo-ice-spires",
          },
        },
      },
    ],
  },
  movement: {
    combo:
      "Crashing onto a Crystal Pylon triggers a massive shatter and resets Glacier Drop.",
    cooldownSeconds: 2.8,
    description:
      "Leap like a falling glacier. Landing stuns enemies and grants a 3s barrier.",
    mechanic: "leap",
    name: "Glacier Drop",
    params: {
      distance: 4.5,
      durationSeconds: 0.5,
      slamDamageRatio: 0.6,
      slamRadius: 2.3,
    },
    range: 4.5,
    steps: [
      {
        at: "self",
        cue: "evo-glacier",
        delay: 0.52,
        strike: {
          kind: "burst",
          radius: 2.3,
          scale: 0.2,
          status: stun(0.7),
        },
        vfx: "evo-ice-spires",
      },
      {
        at: "self",
        delay: 0.52,
        strike: { healthRatio: 0.06, kind: "ward", seconds: 3 },
      },
    ],
  },
} satisfies EvolutionSkillPair;
