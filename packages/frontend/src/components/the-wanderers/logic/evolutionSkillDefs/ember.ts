import {
  burn,
  plantAtCast,
  plantOnArrival,
  statusSeed,
  volley,
} from "./shared";
import type { EvolutionSkillPair } from "./types";

export const emberSkills = {
  "ember-1": {
    ability: {
      combo:
        "Every orbiting Wisp seeks the nearest enemy and detonates in a burning blast.",
      cooldownSeconds: 4,
      description:
        "Launch a seeking fire wisp that hunts the nearest enemy and detonates on impact, burning nearby foes.",
      manaCost: 18,
      name: "Wisp Detonation",
      steps: [
        {
          at: "cast",
          cue: "evo-erupt",
          strike: {
            explosionVfx: "evo-meteor",
            extendedBehaviors: [
              {
                damageMultiplier: 1.65,
                delaySeconds: 0.06,
                kind: "delayed-explosion",
                knockbackDist: 0.9,
                radius: 2.5,
              },
            ],
            kind: "volley",
            modifiers: volley(
              1,
              0,
              {
                acquireRadius: 13,
                kind: "homing",
                turnRateRadPerSec: 12,
              },
              { kind: "speed", multiplier: 1.2 },
              { effect: statusSeed("burn", 3), kind: "status" },
            ),
            projectileRadius: 0.42,
            scale: 0.72,
            visualSlot: "evo-cinder",
          },
        },
        {
          at: "echoes",
          cue: "evo-cinder-pop",
          delay: 0.08,
          strike: {
            explosionVfx: "evo-meteor",
            extendedBehaviors: [
              {
                damageMultiplier: 1.55,
                delaySeconds: 0.06,
                kind: "delayed-explosion",
                knockbackDist: 0.7,
                radius: 2.2,
              },
            ],
            kind: "volley",
            modifiers: volley(
              1,
              0,
              {
                acquireRadius: 14,
                kind: "homing",
                turnRateRadPerSec: 13,
              },
              { kind: "speed", multiplier: 1.25 },
              { effect: statusSeed("burn", 3), kind: "status" },
            ),
            projectileRadius: 0.38,
            scale: 0.48,
            visualSlot: "evo-cinder",
          },
        },
      ],
    },
    movement: {
      combo: "Ignites an orbiting Wisp.",
      cooldownSeconds: 2.2,
      description:
        "Dash forward, leaving a burning trail and igniting an orbiting Wisp.",
      mechanic: "dash-trail",
      name: "Blaze Trail",
      params: {
        durationSeconds: 2.4,
        element: "fire",
        radius: 0.75,
        statusId: "burn",
      },
      range: 3.6,
      steps: [plantAtCast("evo-move-ember")],
      trail: 0.08,
    },
  },
  "ember-archmage": {
    ability: {
      combo:
        "Each orbiting Wisp joins the swarm as a burning homing orb and shaves 0.3s off the cooldown.",
      cooldownPerEcho: 0.3,
      cooldownSeconds: 4,
      description:
        "Five flame orbs circle you as a moving shield, then five more hunt down enemies.",
      manaCost: 18,
      name: "Five-Orb Orbit",
      steps: [
        {
          at: "cast",
          cue: "evo-sun",
          strike: {
            kind: "volley",
            modifiers: volley(5, 0, {
              durationSeconds: 2.2,
              kind: "orbit",
              radius: 2.1,
            }),
            scale: 0.2,
          },
        },
        {
          at: "self",
          cue: "evo-cinder-pop",
          delay: 1.1,
          strike: {
            kind: "volley",
            modifiers: volley(5, 0.9, {
              acquireRadius: 9,
              kind: "homing",
              turnRateRadPerSec: 8,
            }),
            scale: 0.24,
          },
        },
        {
          at: "echoes",
          delay: 0.2,
          strike: {
            kind: "volley",
            modifiers: volley(
              1,
              0.1,
              {
                acquireRadius: 11,
                kind: "homing",
                turnRateRadPerSec: 10,
              },
              { effect: statusSeed("burn", 3), kind: "status" },
            ),
            scale: 0.7,
            visualSlot: "evo-cinder",
          },
        },
      ],
    },
    movement: {
      combo: "Ignites two orbiting Wisps.",
      cooldownSeconds: 2.4,
      description:
        "Blink through flame. A burst goes off where you left and where you land.",
      mechanic: "blink",
      name: "Arcane Drift",
      params: { distance: 4.4 },
      range: 4.4,
      steps: [
        plantAtCast("evo-move-ember"),
        {
          at: "cast",
          strike: { kind: "burst", push: 0.5, radius: 1.7, scale: 0.35 },
        },
        plantOnArrival(0.05),
        {
          at: "self",
          delay: 0.05,
          strike: { kind: "burst", push: 0.5, radius: 1.7, scale: 0.35 },
        },
      ],
    },
  },
  "ember-blitz": {
    ability: {
      combo:
        "Each orbiting Wisp arcs a burning chain onto nearby foes and resets movement on kill.",
      cooldownSeconds: 3.4,
      description:
        "Wildfire strikes three times, leaping between up to six enemies and burning them. Any kill makes your movement skill ready again.",
      manaCost: 16,
      name: "Wildfire Lash",
      steps: [
        {
          at: "cast",
          cue: "evo-phoenix",
          onKill: "reset-movement",
          repeat: { count: 3, every: 0.14 },
          strike: {
            kind: "zap",
            radius: 6.5,
            scale: 0.62,
            status: burn(0.14),
            targets: 6,
          },
        },
        {
          at: "echoes",
          cue: "evo-cinder-pop",
          delay: 0.2,
          onKill: "reset-movement",
          strike: {
            kind: "zap",
            radius: 4.5,
            scale: 0.6,
            status: burn(0.14),
            targets: 3,
          },
          vfx: "evo-meteor",
        },
      ],
    },
    movement: {
      combo: "Ignites two orbiting Wisps.",
      cooldownSeconds: 2.6,
      description: "Flash between up to three enemies, striking each one.",
      mechanic: "flicker-strike",
      name: "Wildfire Flash",
      params: { hops: 3, maxHopRange: 5.5 },
      range: 5.5,
      steps: [plantAtCast("evo-move-ember"), plantOnArrival(0.4)],
    },
  },
  "ember-caldera": {
    ability: {
      combo:
        "Orbiting Wisps detach into drifting 3s lava pools that drag enemies in.",
      cooldownSeconds: 5,
      description:
        "Become a walking volcano for 4s. Lava follows you and spits at nearby enemies.",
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
            status: burn(0.1),
            tick: 0.17,
            zone: "flame",
          },
          vfx: "evo-lava-pool",
        },
        {
          at: "self",
          cue: "evo-cinder-pop",
          delay: 0.8,
          repeat: { count: 4, every: 0.8 },
          strike: { kind: "zap", radius: 5.5, scale: 0.22, targets: 2 },
        },
        {
          at: "echoes",
          strike: {
            drift: 1.2,
            every: 0.5,
            kind: "zone",
            pull: 0.45,
            radius: 2.2,
            seconds: 3,
            status: burn(0.1),
            tick: 0.12,
            zone: "flame",
          },
          vfx: "evo-lava-pool",
        },
      ],
    },
    movement: {
      combo: "Ignites an orbiting Wisp when the roll ends.",
      cooldownSeconds: 2.6,
      description:
        "Roll forward as a ball of magma, scattering enemies and ending in a 2.5s lava pool.",
      mechanic: "ramming-roll",
      name: "Magma Roll",
      params: { durationSeconds: 0.7, knockbackDist: 2, speed: 7.5 },
      range: 5,
      steps: [
        {
          at: "self",
          cue: "evo-magma",
          delay: 0.7,
          strike: {
            every: 0.5,
            kind: "zone",
            radius: 1.9,
            seconds: 2.5,
            status: burn(0.1),
            tick: 0.1,
            zone: "flame",
          },
          vfx: "evo-lava-pool",
        },
        plantOnArrival(0.7),
      ],
    },
  },
  "ember-comet": {
    ability: {
      combo:
        "Orbiting Wisps streak out as piercing comets that burn enemies for your next flare.",
      cooldownSeconds: 3.5,
      description:
        "Detonate the burn on nearby enemies for heavy damage. Kills ignite fresh orbiting Wisps.",
      manaCost: 16,
      name: "Comet Flare",
      steps: [
        {
          at: "cast",
          cue: "evo-erupt",
          onKill: "plant",
          strike: {
            kind: "burst",
            push: 0.6,
            radius: 3.3,
            scale: 1.15,
            versus: { consume: true, multiplier: 1.8, state: "burn" },
          },
          vfx: "evo-meteor",
        },
        {
          at: "echoes",
          cue: "evo-cinder-pop",
          delay: 0.1,
          strike: {
            kind: "volley",
            modifiers: volley(
              1,
              0,
              { bonusTargets: 2, kind: "pierce" },
              { kind: "speed", multiplier: 1.4 },
              { effect: statusSeed("burn", 4), kind: "status" },
            ),
            scale: 0.55,
            visualSlot: "evo-cinder",
          },
        },
      ],
    },
    movement: {
      combo: "Ignites an orbiting Wisp.",
      cooldownSeconds: 2.4,
      description:
        "Slash through enemies. A hit returns part of the cooldown and a kill returns all of it.",
      mechanic: "reset-dash",
      name: "Comet Dash",
      params: { distance: 4.4, radius: 0.9 },
      range: 4.4,
      steps: [plantAtCast("evo-move-ember")],
    },
  },
  "ember-hellfire": {
    ability: {
      combo:
        "Orbiting Wisps seek out nearby enemies to spread the bluefire curse before it ruptures.",
      cooldownSeconds: 4.6,
      description:
        "Curse nearby enemies with blue fire. After two seconds the curse ruptures anyone still burning, and kills ignite orbiting Wisps.",
      manaCost: 20,
      name: "Bluefire Curse",
      steps: [
        {
          at: "cast",
          cue: "evo-curse",
          strike: {
            kind: "burst",
            radius: 4.2,
            scale: 0.4,
            status: burn(0.2, 4),
          },
          vfx: "evo-bluefire",
        },
        {
          at: "echoes",
          strike: {
            kind: "volley",
            modifiers: volley(
              1,
              0,
              {
                acquireRadius: 12,
                kind: "homing",
                turnRateRadPerSec: 11,
              },
              { effect: statusSeed("burn", 4), kind: "status" },
            ),
            scale: 0.42,
            visualSlot: "evo-bluefire",
          },
        },
        {
          at: "self",
          cue: "evo-curse",
          delay: 2,
          onKill: "plant",
          strike: {
            kind: "burst",
            radius: 7,
            scale: 0.6,
            versus: { consume: true, multiplier: 2.6, state: "burn" },
          },
          vfx: "evo-bluefire",
        },
      ],
    },
    movement: {
      combo: "Ignites three orbiting Wisps along the way.",
      cooldownSeconds: 3,
      description:
        "Turn into a wisp for a moment, moving fast and passing through enemies and walls.",
      mechanic: "transformation",
      name: "Wisp Walk",
      params: {
        durationSeconds: 1.2,
        speedMultiplier: 1.5,
        transformKind: "spirit",
      },
      range: 2.6,
      steps: [
        plantAtCast("evo-curse"),
        plantOnArrival(0.5),
        plantOnArrival(1.1),
      ],
    },
  },
  "ember-inferno": {
    ability: {
      combo:
        "Orbiting Wisps amplify the inhale, then detonate outward with you.",
      cooldownSeconds: 5,
      description:
        "Inhale, dragging everything toward you, then release it all in one enormous burning blast.",
      manaCost: 20,
      name: "Cataclysm",
      steps: [
        {
          at: "self",
          cue: "evo-freeze",
          repeat: { count: 3, every: 0.22 },
          strike: { kind: "burst", push: -1.3, radius: 5.6, scale: 0.12 },
          vfx: "evo-sun",
        },
        {
          at: "self",
          cue: "evo-meteor",
          delay: 0.8,
          strike: {
            kind: "burst",
            push: 2.4,
            radius: 4.6,
            scale: 2.1,
            status: burn(0.16),
          },
          vfx: "evo-meteor",
        },
        {
          at: "echoes",
          strike: { kind: "burst", push: -1.4, radius: 3.6, scale: 0.15 },
        },
        {
          at: "echoes",
          cue: "evo-cinder-pop",
          delay: 0.8,
          strike: { kind: "burst", push: 1, radius: 2.6, scale: 0.8 },
          vfx: "evo-meteor",
        },
      ],
    },
    movement: {
      combo: "Ignites three orbiting Wisps on landing.",
      cooldownSeconds: 2.8,
      description: "Leap over danger and crash down with a fiery slam.",
      mechanic: "leap",
      name: "Inferno Leap",
      params: {
        distance: 4.6,
        durationSeconds: 0.45,
        slamDamageRatio: 0.7,
        slamRadius: 2.4,
      },
      range: 4.6,
      steps: [
        {
          at: "self",
          cue: "evo-erupt",
          delay: 0.48,
          pattern: { count: 3, kind: "ring", radius: 1.8 },
          strike: { kind: "plant" },
        },
      ],
    },
  },
  "ember-meteor": {
    ability: {
      combo:
        "Each orbiting Wisp rockets into a homing star blast and shaves 0.25s off the cooldown.",
      cooldownPerEcho: 0.25,
      cooldownSeconds: 4.4,
      description:
        "Call five falling stars onto your target. They track it until they land.",
      manaCost: 18,
      name: "Starfall",
      steps: [
        {
          at: "target",
          cue: "evo-meteor",
          delay: 0.35,
          repeat: { count: 5, every: 0.17 },
          strike: {
            kind: "burst",
            push: 0.3,
            radius: 1.9,
            scale: 0.48,
            status: burn(0.12),
          },
          vfx: "evo-meteor",
        },
        {
          at: "echoes",
          cue: "evo-cinder-pop",
          delay: 0.35,
          strike: {
            explosionVfx: "evo-meteor",
            extendedBehaviors: [
              {
                damageMultiplier: 1.5,
                delaySeconds: 0.06,
                kind: "delayed-explosion",
                knockbackDist: 0.4,
                radius: 2.3,
              },
            ],
            kind: "volley",
            modifiers: volley(
              1,
              0,
              {
                acquireRadius: 13,
                kind: "homing",
                turnRateRadPerSec: 12,
              },
              { kind: "speed", multiplier: 1.35 },
              { effect: statusSeed("burn", 3), kind: "status" },
            ),
            scale: 0.45,
            visualSlot: "evo-cinder",
          },
        },
      ],
    },
    movement: {
      combo: "Ignites two orbiting Wisps.",
      cooldownSeconds: 2.6,
      description:
        "Send a star ahead, then warp to it. Both ends explode when you arrive.",
      mechanic: "delayed-warp",
      name: "Meteor Streak",
      params: { distance: 5.4, durationSeconds: 0.4, radius: 1.8 },
      range: 5.4,
      steps: [plantAtCast("evo-move-ember"), plantOnArrival(0.45)],
    },
  },
  "ember-obsidian": {
    ability: {
      combo:
        "Each orbiting Wisp slams down a basalt pillar around you and thickens your 4s barrier.",
      cooldownSeconds: 4.8,
      description:
        "Raise a crown of six basalt pillars that throws enemies out, and gain a 4s barrier.",
      manaCost: 20,
      name: "Basalt Crown",
      steps: [
        {
          at: "cast",
          cue: "evo-magma",
          strike: { kind: "burst", push: 1.6, radius: 2.4, scale: 0.9 },
          vfx: "evo-basalt",
        },
        {
          at: "cast",
          delay: 0.16,
          pattern: { count: 6, kind: "ring", radius: 2.8, stagger: 0.04 },
          strike: { kind: "burst", push: 0.4, radius: 1.5, scale: 0.75 },
          vfx: "evo-basalt",
        },
        {
          at: "self",
          strike: { healthRatio: 0.12, kind: "ward", seconds: 4 },
        },
        {
          at: "echoes",
          cue: "evo-cinder-pop",
          delay: 0.2,
          strike: { kind: "burst", radius: 2, scale: 0.75 },
          vfx: "evo-basalt",
        },
        {
          at: "echoes",
          delay: 0.2,
          strike: { healthRatio: 0.04, kind: "ward", seconds: 4 },
        },
      ],
    },
    movement: {
      combo: "Ignites an orbiting Wisp when the charge ends.",
      cooldownSeconds: 2.8,
      description:
        "Charge ahead, carrying enemies with you, while basalt erupts along your path. Hold Space (up to 2.4s) to accelerate; release to slam.",
      mechanic: "bull-rush",
      name: "Warlord Stampede",
      params: {
        accelPerSecond: 12,
        baseSpeed: 8.5,
        distance: 8.0,
        durationSeconds: 0.95,
        maxHoldDurationSeconds: 2.4,
        maxSpeed: 20,
        minHoldDurationSeconds: 0.38,
        shockwaveRadius: 2.4,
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
        plantOnArrival(0.52),
      ],
    },
  },
  "ember-phoenix": {
    ability: {
      combo:
        "Each orbiting Wisp launches as a returning phoenix feather and heals you.",
      cooldownSeconds: 4,
      description:
        "Throw five burning feathers that pierce, then fly back to you and hit again.",
      manaCost: 18,
      name: "Phoenix Barrage",
      steps: [
        {
          at: "cast",
          cue: "evo-phoenix",
          strike: {
            kind: "volley",
            modifiers: volley(
              5,
              0.75,
              { bonusTargets: 4, kind: "pierce" },
              { kind: "boomerang", resetHitsOnReturn: true },
              { kind: "speed", multiplier: 1.35 },
              { effect: statusSeed("burn", 3), kind: "status" },
            ),
            scale: 0.4,
          },
        },
        {
          at: "echoes",
          cue: "evo-cinder-pop",
          strike: {
            kind: "volley",
            modifiers: volley(
              1,
              0,
              { bonusTargets: 3, kind: "pierce" },
              { kind: "boomerang", resetHitsOnReturn: true },
              { kind: "speed", multiplier: 1.35 },
              { effect: statusSeed("burn", 3), kind: "status" },
            ),
            scale: 0.38,
            visualSlot: "evo-phoenix",
          },
        },
        { at: "echoes", strike: { healthRatio: 0.03, kind: "mend" } },
      ],
    },
    movement: {
      combo: "Ignites an orbiting Wisp at takeoff and landing.",
      cooldownSeconds: 3,
      description:
        "Take wing for a moment, flying fast over hazards and landing in a burning burst.",
      mechanic: "transformation",
      name: "Phoenix Flight",
      params: {
        durationSeconds: 1.3,
        speedMultiplier: 1.6,
        transformKind: "bat",
      },
      range: 3,
      steps: [
        plantAtCast("evo-phoenix"),
        plantOnArrival(1.25),
        {
          at: "self",
          delay: 1.25,
          strike: {
            kind: "burst",
            push: 0.8,
            radius: 2.2,
            scale: 0.6,
            status: burn(0.12),
          },
          vfx: "evo-phoenix",
        },
      ],
    },
  },
  "ember-pyro": {
    ability: {
      combo:
        "Orbiting Wisps lock on and fire three homing firebolts at the nearest enemy.",
      cooldownSeconds: 4.2,
      description:
        "Lob three fireballs onto the enemy you are aiming at, leaving 2.5s burning ground where they land.",
      manaCost: 18,
      name: "Pyre Mortar",
      steps: [
        {
          at: "target",
          cue: "evo-meteor",
          delay: 0.35,
          repeat: { count: 3, every: 0.2 },
          strike: { kind: "burst", radius: 1.9, scale: 0.5 },
          vfx: "evo-meteor",
        },
        {
          at: "target",
          delay: 0.75,
          strike: {
            every: 0.5,
            kind: "zone",
            radius: 2.1,
            seconds: 2.5,
            status: burn(0.1),
            tick: 0.1,
            zone: "flame",
          },
          vfx: "evo-lava-pool",
        },
        {
          at: "echoes",
          cue: "evo-cinder-pop",
          delay: 0.2,
          repeat: { count: 3, every: 0.25 },
          strike: {
            kind: "volley",
            modifiers: volley(
              1,
              0.08,
              {
                acquireRadius: 11,
                kind: "homing",
                turnRateRadPerSec: 9,
              },
              { kind: "speed", multiplier: 1.25 },
            ),
            scale: 0.3,
            visualSlot: "evo-cinder",
          },
        },
      ],
    },
    movement: {
      combo: "Ignites an orbiting Wisp.",
      cooldownSeconds: 2.4,
      description: "Leap away and drop bombs where you were standing.",
      mechanic: "backstep",
      name: "Flashpoint Retreat",
      params: { bombRadius: 1.6, distance: 3.8, durationSeconds: 0.5 },
      range: 3.8,
      steps: [plantAtCast("evo-move-ember")],
    },
  },
  "ember-sovereign": {
    ability: {
      combo:
        "Orbiting Wisps unleash piercing homing solar flares that burn enemies as the sun forms.",
      cooldownSeconds: 5,
      description:
        "Launch a small sun that drifts forward for 2.1s, dragging enemies in before it goes nova.",
      manaCost: 20,
      name: "Newborn Sun",
      steps: [
        {
          at: "aim",
          cue: "evo-sun",
          distance: 1.4,
          strike: {
            drift: 1.5,
            every: 0.35,
            kind: "zone",
            pull: 0.5,
            radius: 2.5,
            seconds: 2.1,
            status: burn(0.14),
            tick: 0.19,
            zone: "flame",
          },
          vfx: "evo-sun",
        },
        {
          at: "aim",
          cue: "evo-meteor",
          delay: 2.1,
          distance: 4.55,
          strike: { kind: "burst", push: 1.8, radius: 3.6, scale: 1.4 },
          vfx: "evo-sun",
        },
        {
          at: "echoes",
          cue: "evo-cinder-pop",
          strike: {
            kind: "volley",
            modifiers: volley(
              1,
              0,
              {
                acquireRadius: 12,
                kind: "homing",
                turnRateRadPerSec: 10,
              },
              { bonusTargets: 2, kind: "pierce" },
              { effect: statusSeed("burn", 3), kind: "status" },
            ),
            scale: 0.65,
            visualSlot: "evo-sun",
          },
        },
      ],
    },
    movement: {
      combo: "Ignites an orbiting Wisp mid-spin.",
      cooldownSeconds: 2.8,
      description: "Spin forward in a wheel of fire, hitting everything close.",
      mechanic: "cyclone",
      name: "Solar Wheel",
      params: { distance: 4, durationSeconds: 0.6, radius: 1.8 },
      range: 4,
      steps: [
        {
          at: "self",
          cue: "evo-move-ember",
          delay: 0.3,
          strike: { kind: "plant" },
        },
      ],
    },
  },
  "ember-titan": {
    ability: {
      combo: "Orbiting Wisps slam straight down into 3s lava pools.",
      cooldownSeconds: 4.4,
      description:
        "Slam the ground and send three burning molten slabs marching toward your aim.",
      manaCost: 18,
      name: "Molten Faultline",
      steps: [
        {
          at: "aim",
          cue: "evo-magma",
          distance: 1.6,
          pattern: { count: 3, kind: "line", radius: 2, stagger: 0.16 },
          shake: { intensity: 7.5, seconds: 0.22 },
          strike: {
            kind: "burst",
            push: 0.7,
            radius: 2.1,
            scale: 1.05,
            status: burn(0.12),
          },
          vfx: "evo-fissure",
        },
        {
          at: "echoes",
          cue: "evo-erupt",
          shake: { intensity: 4.5, seconds: 0.16 },
          strike: {
            every: 0.5,
            kind: "zone",
            radius: 1.9,
            seconds: 3,
            status: burn(0.1),
            tick: 0.14,
            zone: "flame",
          },
          vfx: "evo-lava-pool",
        },
      ],
    },
    movement: {
      combo: "Ignites an orbiting Wisp when the charge ends.",
      cooldownSeconds: 2.6,
      description:
        "Charge and carry enemies with you. Hold Space (up to 2.2s) to accelerate; release for a slam and 2.5s barrier.",
      mechanic: "bull-rush",
      name: "Magma Charge",
      params: {
        accelPerSecond: 11.5,
        baseSpeed: 8.0,
        distance: 7.2,
        durationSeconds: 0.85,
        maxHoldDurationSeconds: 2.2,
        maxSpeed: 19,
        minHoldDurationSeconds: 0.35,
        shockwaveRadius: 2.3,
      },
      range: 7.2,
      steps: [
        {
          at: "self",
          cue: "evo-magma",
          delay: 0.44,
          strike: { healthRatio: 0.05, kind: "ward", seconds: 2.5 },
        },
        plantOnArrival(0.44),
      ],
    },
  },
} satisfies Record<string, EvolutionSkillPair>;
