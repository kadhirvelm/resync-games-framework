import { burn } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Fire evolution skill pair for `ember-obsidian`. */
export const emberObsidianSkills = {
  ability: {
    combo:
      "Each consumed Wisp adds an extra crown pillar (+1 pillar firing fireballs) and thickens your 4s barrier.",
    cooldownSeconds: 5.2,
    description:
      "Raise a 5s crown of five basalt pillars left and right of you — tallest at the center and shorter outward — that fire burning fireballs at nearby foes before sinking back into the ground, and gain a 4s barrier.",
    manaCost: 20,
    name: "Basalt Crown",
    steps: [
      {
        at: "cast",
        cue: "evo-basalt-crown-rise",
        shake: { intensity: 4.5, seconds: 0.16 },
        strike: {
          basePillars: 5,
          extraPillarsPerEcho: 1,
          fireIntervalSeconds: 1.45,
          fireRange: 9,
          kind: "pillar-formation",
          pillarVfx: "evo-basalt-pillar",
          projectileScale: 0.14,
          projectileVfx: "evo-cinder",
          seconds: 5,
          shotCue: "evo-basalt-fireball",
          status: burn(0.08, 2.5),
        },
        vfx: "evo-basalt-pillar",
      },
      {
        at: "self",
        strike: {
          consumeEchoes: { healthRatioPerEcho: 0.04 },
          healthRatio: 0.12,
          kind: "ward",
          seconds: 4,
        },
      },
    ],
  },
  movement: {
    combo: "Ignites three orbiting Wisps when the charge ends.",
    cooldownSeconds: 2.8,
    description:
      "Blaze past enemies in a flaming charge while basalt erupts behind you. Hold Space (up to 2.4s) to accelerate; release to set off a burning mini explosion.",
    mechanic: "bull-rush",
    name: "Warlord Stampede",
    params: {
      accelPerSecond: 12,
      baseSpeed: 8.5,
      carryEnemies: 0,
      distance: 8.0,
      durationSeconds: 0.95,
      explosionVfx: "evo-meteor",
      maxHoldDurationSeconds: 2.4,
      maxSpeed: 20,
      minHoldDurationSeconds: 0.38,
      shockwaveRadius: 2.4,
      statusId: "burn",
      visualTheme: "flame",
    },
    range: 8.0,
    steps: [
      {
        at: "self",
        cue: "evo-magma",
        delay: 0.14,
        repeat: { count: 3, every: 0.14 },
        strike: { kind: "burst", radius: 1.4, scale: 0.22 },
        vfx: "evo-basalt",
      },
      {
        at: "self",
        delay: 0.52,
        pattern: { count: 3, kind: "ring", radius: 1.6 },
        strike: { kind: "plant" },
      },
    ],
  },
} satisfies EvolutionSkillPair;
