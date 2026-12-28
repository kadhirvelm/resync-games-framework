import { plantAtCast, plantOnArrival } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Fire evolution skill pair for `ember-blitz`. */
export const emberBlitzSkills = {
  ability: {
    combo:
      "Consumes every orbiting Wisp. Each Wisp unleashes an extra living fire phantom.",
    cooldownSeconds: 4,
    description:
      "Unleash 2 living fire phantoms that hop between different nearby enemies up to 10 times, stacking Burn on every hit. Phantoms cannot re-hit the same target and fizzle out after 1.2s if no other foe is in range. Any phantom kill makes your movement skill ready again.",
    manaCost: 16,
    name: "Wildfire Phantoms",
    steps: [
      {
        at: "cast",
        cue: "evo-wildfire-burst",
        onKill: "reset-movement",
        strike: {
          baseCount: 2,
          extraPerEcho: 1,
          hitCue: "evo-wildfire-phantom-hit",
          hopSpeed: 8.2,
          hops: 10,
          kind: "chain-phantoms",
          lifetimeSeconds: 6.5,
          popVfx: "evo-cinder",
          scale: 0.24,
          searchRadius: 7.5,
          statusKind: "burn",
          statusSeconds: 4.2,
          statusStackRatio: 0.065,
        },
        vfx: "evo-wildfire-phantom",
      },
    ],
  },
  movement: {
    combo: "Ignites two orbiting Wisps.",
    cooldownSeconds: 2.6,
    description:
      "Press Space to flash to an enemy and strike it. Press again within 1.5s to hop to a different foe, up to five times (cannot re-hit the same target in one burst). Any kill resets the cooldown and hop count.",
    mechanic: "flicker-strike",
    name: "Wildfire Flash",
    params: {
      hops: 5,
      manualBurst: 1,
      maxHopRange: 5.5,
      recastWindowSeconds: 1.5,
    },
    range: 5.5,
    steps: [plantAtCast("evo-cinder-plant"), plantOnArrival(0.4)],
  },
} satisfies EvolutionSkillPair;
