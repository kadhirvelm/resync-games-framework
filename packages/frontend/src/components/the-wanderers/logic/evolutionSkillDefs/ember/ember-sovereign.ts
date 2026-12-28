import { burn } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Fire evolution skill pair for `ember-sovereign`. */
export const emberSovereignSkills = {
  ability: {
    combo:
      "Consumes orbiting Wisps to forge a wider, fiercer burning ring around the giant sun.",
    cooldownSeconds: 5,
    description:
      "Launch a tiny sun that rapidly grows into a giant star over 4s, scorching a long blazing path forward. Consumed Wisps orbit it in a burning ring.",
    manaCost: 20,
    name: "Newborn Sun",
    steps: [
      {
        at: "aim",
        cue: "evo-solar-sun",
        distance: 1.4,
        strike: {
          burnRadiusMultiplier: 1.9,
          consumeEchoes: {
            durationSecondsPerEcho: 0,
            radiusPerEcho: 0.28,
            statusPowerPerEcho: 0.04,
            tickPerEcho: 0.025,
          },
          drift: 4.2,
          endRadiusRatio: 4.0,
          every: 0.24,
          kind: "zone",
          pull: 0.45,
          radius: 0.95,
          radiusEase: "rapid-grow",
          scorchTrail: true,
          seconds: 4.0,
          status: burn(0.24),
          tick: 0.23,
          zone: "flame",
        },
        vfx: "evo-sun",
      },
      {
        at: "aim",
        cue: "evo-cataclysm-burst",
        delay: 4.0,
        distance: 18.2,
        strike: { kind: "burst", push: 1.9, radius: 4.6, scale: 1.4 },
        vfx: "evo-sun",
      },
    ],
  },
  movement: {
    combo:
      "Ignites an orbiting Wisp mid-spin and another every 0.65s while held.",
    cooldownSeconds: 2.8,
    description:
      "Hold Space to stay transformed as a blazing fire tornado for up to 3.6s, pulling enemies in and igniting more Wisps the longer you spin. Releasing starts cooldown.",
    mechanic: "cyclone",
    name: "Solar Wheel",
    params: {
      damageRatio: 0.3,
      distance: 5.8,
      durationSeconds: 3.6,
      holdToChannel: 1,
      maxHoldDurationSeconds: 3.6,
      minHoldDurationSeconds: 0.25,
      pullRadius: 4.2,
      pullStrength: 6.0,
      radius: 2.45,
      speed: 9.2,
      tickIntervalSeconds: 0.12,
      visualTheme: "solar-wheel",
    },
    range: 5.8,
    steps: [
      {
        at: "self",
        cue: "evo-move-ember",
        delay: 0.22,
        strike: { kind: "plant" },
      },
    ],
  },
} satisfies EvolutionSkillPair;
