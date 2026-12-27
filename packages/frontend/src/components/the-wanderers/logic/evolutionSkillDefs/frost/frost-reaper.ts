import { chill } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Frost evolution skill pair for `frost-reaper` (Frostbite Reaper). */
export const frostReaperSkills = {
  ability: {
    combo:
      "Leaves a Reaper Pylon and spawns extra Pylons on kills; dash into one for piercing shards plus an execute scythe ring.",
    cooldownSeconds: 3.8,
    description:
      "Sweep a huge chilling scythe that executes wounded enemies and plants a Reaper Pylon.",
    manaCost: 18,
    name: "Scythe Reap",
    steps: [
      {
        at: "self",
        cue: "evo-reap",
        delay: 0.12,
        onKill: "plant",
        strike: {
          kind: "burst",
          push: -0.5,
          radius: 3.9,
          scale: 1.15,
          status: chill(),
          versus: { multiplier: 2.2, state: "wounded" },
        },
        vfx: "evo-reap",
      },
      {
        at: "aim",
        cue: "evo-crystal-plant",
        distance: 2.4,
        strike: {
          kind: "plant",
          pylon: {
            boltChillSeconds: 3,
            boltChillSlow: 0.35,
            boltScale: 0.16,
            extraShatter: {
              kind: "burst",
              radius: 2.8,
              scale: 0.65,
              versus: { multiplier: 2.2, state: "wounded" },
              vfx: "evo-reap",
            },
            fireIntervalSeconds: 1.8,
            fireRange: 7.5,
            shatterPierce: 2,
            shatterShardCount: 8,
            shatterShardScale: 0.45,
            shatterVfx: "evo-reap",
          },
        },
      },
    ],
  },
  movement: {
    combo:
      "Dashing through a Crystal Pylon or scoring a kill resets Reaper Step.",
    cooldownSeconds: 2.6,
    description:
      "Step through enemies with a cold slash. A kill readies it again.",
    mechanic: "reset-dash",
    name: "Reaper Step",
    params: { distance: 4.8, radius: 1 },
    range: 4.8,
    steps: [],
  },
} satisfies EvolutionSkillPair;
