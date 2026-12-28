import { burn, plantAtCast, plantOnArrival } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Fire evolution skill pair for `ember-archmage`. */
export const emberArchmageSkills = {
  ability: {
    combo:
      "Consumes every orbiting Wisp. Each Wisp rains 5 extra spinning fireballs, speeds up the storm rain, widens the circle, and boosts your attack speed by +10%.",
    cooldownSeconds: 5.2,
    description:
      "Summon a massive arcane firestorm around you that rains spinning fireballs across a wide radius, burning everything they hit and surging your attack speed.",
    manaCost: 22,
    name: "Arcane Firestorm",
    steps: [
      {
        at: "self",
        cue: "evo-archmage-storm",
        shake: { intensity: 4.2, seconds: 0.18 },
        strike: {
          attackSpeedRatio: 0.15,
          attackSpeedRatioPerEcho: 0.1,
          attackSpeedSeconds: 4.5,
          baseCount: 16,
          baseIntervalSeconds: 0.22,
          baseRadius: 6.6,
          circleVfx: "evo-archmage-circle",
          durationSeconds: 3.6,
          extraCountPerEcho: 5,
          extraRadiusPerEcho: 0.28,
          followCaster: true,
          impactCue: "evo-archmage-impact",
          impactRadius: 1.65,
          impactVfx: "evo-archmage-burst",
          intervalReductionPerEcho: 0.026,
          kind: "sky-barrage",
          minIntervalSeconds: 0.085,
          projectileScale: 0.28,
          projectileVfx: "evo-archmage-fireball",
          status: burn(0.12, 3.0),
        },
        vfx: "evo-archmage-circle",
      },
    ],
  },
  movement: {
    combo: "Ignites two orbiting Wisps.",
    cooldownSeconds: 2.4,
    description:
      "Blink through flame. Both where you left and where you land burst and leave a small pulsating patch of arcane fire for 2.6s that burns enemies.",
    mechanic: "blink",
    name: "Arcane Drift",
    params: { distance: 7.2 },
    range: 7.2,
    steps: [
      plantAtCast("evo-archmage-drift"),
      {
        at: "cast",
        strike: { kind: "burst", push: 0.45, radius: 1.75, scale: 0.24 },
        vfx: "evo-archmage-burst",
      },
      {
        at: "cast",
        strike: {
          every: 0.45,
          kind: "zone",
          radius: 1.75,
          seconds: 2.6,
          status: burn(0.11, 2.6),
          tick: 0.08,
          zone: "flame",
        },
        vfx: "evo-archmage-pyre",
      },
      plantOnArrival(0.05),
      {
        at: "self",
        cue: "evo-archmage-drift",
        delay: 0.05,
        strike: { kind: "burst", push: 0.45, radius: 1.75, scale: 0.24 },
        vfx: "evo-archmage-burst",
      },
      {
        at: "self",
        delay: 0.05,
        strike: {
          every: 0.45,
          kind: "zone",
          radius: 1.75,
          seconds: 2.6,
          status: burn(0.11, 2.6),
          tick: 0.08,
          zone: "flame",
        },
        vfx: "evo-archmage-pyre",
      },
    ],
  },
} satisfies EvolutionSkillPair;
