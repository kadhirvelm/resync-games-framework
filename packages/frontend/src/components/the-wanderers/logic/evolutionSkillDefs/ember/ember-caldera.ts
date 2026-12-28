import { burn, plantOnArrival } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Fire evolution skill pair for `ember-caldera`. */
export const emberCalderaSkills = {
  ability: {
    combo:
      "Consumes every orbiting Wisp. Each Wisp spits an extra fireball around the Caldera Core on every wave.",
    cooldownSeconds: 5,
    description:
      "Become a walking volcano for 4s, continually spitting fireballs around you that damage enemies on landing and leave small 2.4s lava pools.",
    manaCost: 20,
    name: "Walking Volcano",
    steps: [
      {
        at: "cast",
        cue: "evo-magma",
        strike: {
          every: 0.4,
          follow: true,
          kind: "zone",
          radius: 2.9,
          seconds: 4,
          status: burn(0.08),
          tick: 0.14,
          zone: "flame",
        },
        vfx: "evo-walking-volcano",
      },
      {
        at: "self",
        cue: "evo-cinder-pop",
        delay: 0.25,
        pattern: {
          count: 2,
          extraCountPerEcho: 1,
          kind: "ring",
          radius: 3.1,
          spinRad: 0.72,
        },
        repeat: { count: 6, every: 0.58 },
        strike: {
          flightSeconds: 0.42,
          impactRadius: 1.55,
          impactScale: 0.42,
          impactVfx: "evo-meteor",
          kind: "lob",
          knockbackDist: 0.85,
          landingZone: {
            every: 0.5,
            radius: 1.35,
            seconds: 2.4,
            status: burn(0.06),
            tick: 0.08,
            vfx: "evo-lava-pool",
            zone: "flame",
          },
          peakHeight: 1.85,
          status: burn(0.1, 3),
          visualSlot: "evo-pyre-cannonball",
        },
        vfx: "evo-pyre-cannonball",
      },
    ],
  },
  movement: {
    combo: "Ignites two orbiting Wisps when you are pulled in.",
    cooldownSeconds: 2.6,
    description:
      "Spit a ball of magma forward that pushes enemies away and burns them, then rapidly pull yourself into it.",
    mechanic: "delayed-warp",
    name: "Magma Roll",
    params: {
      color: "#ea580c",
      damageRatio: 0.75,
      distance: 5.2,
      durationSeconds: 0.48,
      knockbackDist: 2.2,
      pullDurationSeconds: 0.16,
      radius: 1.35,
      spitDurationSeconds: 0.32,
      statusId: "burn",
      visualSlot: "evo-pyre-cannonball",
      visualTheme: "magma-pull",
    },
    range: 5.2,
    steps: [plantOnArrival(0.48), plantOnArrival(0.5)],
  },
} satisfies EvolutionSkillPair;
