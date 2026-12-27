import {
  chill,
  plantAtCast,
  plantOnArrival,
  statusSeed,
  stun,
  volley,
} from "./shared";
import type { EvolutionSkillPair } from "./types";

export const frostSkills = {
  "frost-1": {
    ability: {
      combo: "Every Crystal fires its own shards at the nearest enemy.",
      cooldownSeconds: 3.6,
      description:
        "Fire a fan of ice shards that pierce, split and slow enemies.",
      manaCost: 16,
      name: "Glacial Shatter",
      steps: [
        {
          at: "cast",
          cue: "evo-shards",
          strike: {
            kind: "volley",
            modifiers: volley(
              3,
              0.42,
              { bonusTargets: 1, kind: "pierce" },
              {
                damageMultiplier: 0.45,
                kind: "split",
                splitCount: 2,
                splitSpreadRad: 0.9,
              },
              { kind: "speed", multiplier: 1.35 },
              { effect: statusSeed("chill", 3.5), kind: "status" },
            ),
            scale: 0.7,
          },
        },
        {
          at: "echoes",
          cue: "evo-crystal-pop",
          delay: 0.1,
          strike: {
            kind: "volley",
            modifiers: volley(2, 0.25, { kind: "speed", multiplier: 1.35 }),
            scale: 0.5,
          },
          vfx: "evo-frost-star",
        },
      ],
    },
    movement: {
      combo: "Leaves a Crystal where you started.",
      cooldownSeconds: 2,
      description: "Blink through space in a puff of frost.",
      mechanic: "blink",
      name: "Crystal Blink",
      params: { distance: 3.8 },
      range: 3.8,
      steps: [plantAtCast("evo-move-frost")],
    },
  },
  "frost-astral": {
    ability: {
      combo: "Crystals join both volleys.",
      cooldownSeconds: 4.4,
      description:
        "Six stars seek out enemies. Moments later the whole cast repeats from wherever you are.",
      manaCost: 18,
      name: "Foretold Stars",
      steps: [
        {
          at: "self",
          cue: "evo-aurora",
          repeat: { count: 2, every: 1.2 },
          strike: {
            kind: "volley",
            modifiers: volley(
              6,
              0,
              { acquireRadius: 9, kind: "homing", turnRateRadPerSec: 7 },
              { effect: statusSeed("chill", 3), kind: "status" },
            ),
            scale: 0.14,
          },
          vfx: "evo-frost-star",
        },
        {
          at: "echoes",
          cue: "evo-crystal-pop",
          repeat: { count: 2, every: 1.2 },
          strike: {
            kind: "volley",
            modifiers: volley(2, 0.4, {
              acquireRadius: 9,
              kind: "homing",
              turnRateRadPerSec: 7,
            }),
            scale: 0.25,
          },
        },
      ],
    },
    movement: {
      combo: "Leaves a Crystal in the present you left.",
      cooldownSeconds: 4,
      description:
        "Step back to where you were three seconds ago, chilling foes you leave behind and recovering some lost Health.",
      mechanic: "rewind",
      name: "Astral Rewind",
      params: { hpRestoreRatio: 0.3, maxDurationSeconds: 3, maxHpRestore: 120 },
      range: 4.5,
      steps: [
        plantAtCast("evo-aurora"),
        {
          at: "cast",
          strike: {
            kind: "burst",
            radius: 2.2,
            scale: 0.5,
            status: chill(),
          },
          vfx: "evo-frost-star",
        },
      ],
    },
  },
  "frost-bastion": {
    ability: {
      combo: "Crystals burst and knock enemies back.",
      cooldownSeconds: 4.4,
      description:
        "Slam up a curved wall of five ice pillars in front of you and gain a 4s barrier.",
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
            scale: 0.6,
            status: chill(4),
          },
          vfx: "evo-ice-spires",
        },
        {
          at: "self",
          strike: { healthRatio: 0.12, kind: "ward", seconds: 4 },
        },
        {
          at: "echoes",
          cue: "evo-crystal-pop",
          strike: {
            kind: "burst",
            push: 1.2,
            radius: 2.3,
            scale: 0.6,
            status: chill(),
          },
          vfx: "evo-ice-spires",
        },
      ],
    },
    movement: {
      combo: "Leaves a Crystal where you arrive.",
      cooldownSeconds: 2.4,
      description: "Blink in with a shockwave that pushes and chills enemies.",
      mechanic: "blink",
      name: "Bastion Step",
      params: { distance: 4 },
      range: 4,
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
        plantOnArrival(0.04),
      ],
    },
  },
  "frost-juggernaut": {
    ability: {
      combo: "Crystals join the slide with bursts of their own.",
      cooldownSeconds: 4.8,
      description:
        "Send a chilling avalanche down your aim that pushes enemies along and stuns them at the end.",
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
            scale: 0.75,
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
            scale: 0.9,
            status: stun(1.1),
          },
          vfx: "evo-ice-spires",
        },
        {
          at: "echoes",
          cue: "evo-crystal-pop",
          delay: 0.3,
          strike: { kind: "burst", push: 0.8, radius: 2.4, scale: 0.75 },
          vfx: "evo-ice-spires",
        },
      ],
    },
    movement: {
      combo: "Leaves a Crystal where you land.",
      cooldownSeconds: 2.8,
      description:
        "Leap like a falling glacier. Landing stuns enemies and grants a 3s barrier.",
      mechanic: "leap",
      name: "Glacier Drop",
      params: {
        distance: 4.2,
        durationSeconds: 0.5,
        slamDamageRatio: 0.6,
        slamRadius: 2.3,
      },
      range: 4.2,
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
        plantOnArrival(0.52),
      ],
    },
  },
  "frost-mirage": {
    ability: {
      combo: "Your own Crystals act as extra mirrors.",
      cooldownSeconds: 4.4,
      description:
        "Summon four mirrors around you. They fire together, then shatter.",
      manaCost: 18,
      name: "Hall of Mirrors",
      steps: [
        {
          at: "cast",
          cue: "evo-crystal-plant",
          pattern: { count: 4, kind: "ring", radius: 2.4 },
          strike: { kind: "burst", radius: 1.4, scale: 0.15, status: chill() },
          vfx: "evo-crystal",
        },
        {
          at: "cast",
          cue: "evo-shards",
          delay: 0.35,
          pattern: { count: 4, kind: "ring", radius: 2.4, stagger: 0.07 },
          strike: {
            kind: "volley",
            modifiers: volley(1, 0.1, {
              acquireRadius: 8,
              kind: "homing",
              turnRateRadPerSec: 6,
            }),
            scale: 0.5,
          },
        },
        {
          at: "cast",
          cue: "evo-crystal-pop",
          delay: 0.9,
          pattern: { count: 4, kind: "ring", radius: 2.4, stagger: 0.05 },
          strike: { kind: "burst", push: 0.4, radius: 1.9, scale: 0.4 },
          vfx: "evo-mirror",
        },
        {
          at: "echoes",
          delay: 0.35,
          strike: {
            kind: "volley",
            modifiers: volley(2, 0.3, {
              acquireRadius: 8,
              kind: "homing",
              turnRateRadPerSec: 6,
            }),
            scale: 0.4,
          },
          vfx: "evo-mirror",
        },
      ],
    },
    movement: {
      charges: 2,
      combo: "Leaves a Crystal beside each decoy.",
      cooldownSeconds: 3.2,
      description:
        "Dash away and leave a decoy that explodes. Holds two charges.",
      mechanic: "dash-clone",
      name: "Mirage Step",
      params: {
        durationSeconds: 1.6,
        explodeDamageRatio: 0.6,
        explodeRadius: 1.9,
      },
      range: 3.8,
      steps: [plantAtCast("evo-move-frost")],
    },
  },
  "frost-monarch": {
    ability: {
      combo:
        "Each Crystal strikes with a bolt and shaves 0.25s off the cooldown.",
      cooldownPerEcho: 0.25,
      cooldownSeconds: 4.8,
      description:
        "Pass judgment on one enemy. Six chilling spears fall on it, followed by a stunning seventh.",
      manaCost: 20,
      name: "Glacial Decree",
      steps: [
        {
          at: "target",
          cue: "evo-shards",
          delay: 0.3,
          repeat: { count: 6, every: 0.09 },
          strike: { kind: "burst", radius: 1.6, scale: 0.2, status: chill(4) },
          vfx: "evo-frost-star",
        },
        {
          at: "target",
          cue: "evo-glacier",
          delay: 1,
          strike: {
            kind: "burst",
            push: 0.6,
            radius: 2.8,
            scale: 1,
            status: stun(1.2),
          },
          vfx: "evo-ice-spires",
        },
        {
          at: "echoes",
          cue: "evo-crystal-pop",
          delay: 0.4,
          strike: { kind: "zap", radius: 7, scale: 0.7, targets: 1 },
          vfx: "evo-frost-star",
        },
      ],
    },
    movement: {
      combo: "Leaves a Crystal on the throne you gave up.",
      cooldownSeconds: 2.6,
      description:
        "Trade places with the enemy you aim at. It arrives chilled in the spot you left.",
      mechanic: "position-swap",
      name: "Royal Exchange",
      params: { maxRange: 7 },
      range: 7,
      steps: [
        plantAtCast("evo-move-frost"),
        {
          at: "cast",
          delay: 0.05,
          strike: {
            kind: "burst",
            radius: 2,
            scale: 0.6,
            status: chill(4),
          },
          vfx: "evo-frost-star",
        },
      ],
    },
  },
  "frost-oracle": {
    ability: {
      combo: "Each Crystal grows a small 2.4s storm.",
      cooldownSeconds: 4.6,
      description:
        "Send a snowstorm rolling forward for 3.6s. It slows enemies and pulls them along.",
      manaCost: 18,
      name: "Rolling Blizzard",
      steps: [
        {
          at: "aim",
          cue: "evo-blizzard",
          distance: 1.2,
          strike: {
            drift: 1.1,
            every: 0.4,
            kind: "zone",
            pull: 0.28,
            radius: 2.9,
            seconds: 3.6,
            status: chill(3),
            tick: 0.27,
            zone: "web",
          },
          vfx: "evo-blizzard",
        },
        {
          at: "echoes",
          cue: "evo-crystal-pop",
          strike: {
            every: 0.4,
            kind: "zone",
            radius: 1.8,
            seconds: 2.4,
            status: chill(3),
            tick: 0.13,
            zone: "web",
          },
          vfx: "evo-blizzard",
        },
      ],
    },
    movement: {
      combo: "Leaves a Crystal at both ends.",
      cooldownSeconds: 2.6,
      description:
        "Mark a spot ahead and warp to it a moment later in a burst of snow.",
      mechanic: "delayed-warp",
      name: "Snowdrift Warp",
      params: { distance: 4.8, durationSeconds: 0.4, radius: 1.7 },
      range: 4.8,
      steps: [plantAtCast("evo-move-frost"), plantOnArrival(0.45)],
    },
  },
  "frost-paladin": {
    ability: {
      combo: "Each Crystal heals you and adds to your 4.5s barrier.",
      cooldownSeconds: 5,
      description:
        "Clear incoming shots and gain a 4.5s barrier, then release a chilling blast.",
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
          strike: { healthRatio: 0.15, kind: "ward", seconds: 4.5 },
        },
        {
          at: "self",
          cue: "evo-aurora",
          delay: 0.9,
          strike: {
            kind: "burst",
            push: 1.4,
            radius: 4.2,
            scale: 2.4,
            status: chill(4),
          },
          vfx: "evo-aegis",
        },
        {
          at: "echoes",
          cue: "evo-crystal-pop",
          strike: { healthRatio: 0.025, kind: "mend" },
          vfx: "evo-aegis",
        },
        {
          at: "echoes",
          strike: { healthRatio: 0.03, kind: "ward", seconds: 4.5 },
        },
      ],
    },
    movement: {
      combo: "Leaves a Crystal where you arrive.",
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
        plantOnArrival(0.04),
      ],
    },
  },
  "frost-reaper": {
    ability: {
      combo: "Crystals reap wounded enemies wherever they stand.",
      cooldownSeconds: 3.8,
      description:
        "Sweep a huge chilling scythe around you. It devastates enemies below a third of their Health, and kills leave Crystals.",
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
            scale: 1.7,
            status: chill(),
            versus: { multiplier: 2.2, state: "wounded" },
          },
          vfx: "evo-reap",
        },
        {
          at: "echoes",
          cue: "evo-crystal-pop",
          delay: 0.3,
          strike: {
            kind: "burst",
            radius: 2.6,
            scale: 0.55,
            versus: { multiplier: 2.2, state: "wounded" },
          },
          vfx: "evo-reap",
        },
      ],
    },
    movement: {
      combo: "Leaves a Crystal where you started.",
      cooldownSeconds: 2.6,
      description:
        "Step through enemies with a cold slash. A kill readies it again.",
      mechanic: "reset-dash",
      name: "Reaper Step",
      params: { distance: 4.6, radius: 1 },
      range: 4.6,
      steps: [plantAtCast("evo-move-frost")],
    },
  },
  "frost-shade": {
    ability: {
      combo: "Crystals shatter for more damage against chilled enemies.",
      cooldownSeconds: 3.6,
      description:
        "Throw a fan of ice blades that return to your hand, cutting enemies twice.",
      manaCost: 16,
      name: "Shard Flurry",
      steps: [
        {
          at: "cast",
          cue: "evo-shards",
          strike: {
            kind: "volley",
            modifiers: volley(
              4,
              0.5,
              { bonusTargets: 3, kind: "pierce" },
              { kind: "boomerang", resetHitsOnReturn: true },
              { kind: "speed", multiplier: 1.5 },
              { effect: statusSeed("chill", 3), kind: "status" },
            ),
            scale: 0.24,
          },
        },
        {
          at: "echoes",
          cue: "evo-crystal-pop",
          delay: 0.35,
          strike: {
            kind: "burst",
            radius: 2.1,
            scale: 0.45,
            versus: { multiplier: 1.7, state: "chill" },
          },
          vfx: "evo-mirror",
        },
      ],
    },
    movement: {
      combo: "Leaves a Crystal where you vanished.",
      cooldownSeconds: 2.2,
      description: "Vanish and reappear behind the enemy you are aiming at.",
      mechanic: "shadow-step",
      name: "Shade Step",
      params: { behindOffset: 1.1 },
      range: 5.5,
      steps: [plantAtCast("evo-move-frost")],
    },
  },
  "frost-tempest": {
    ability: {
      combo: "Crystals call bolts onto enemies near them.",
      cooldownSeconds: 5,
      description:
        "Wrap yourself in a 3.8s storm. It travels with you and strikes seven times.",
      manaCost: 20,
      name: "Seven-Spire Storm",
      steps: [
        {
          at: "cast",
          cue: "evo-blizzard",
          strike: {
            every: 0.5,
            follow: true,
            kind: "zone",
            radius: 3.2,
            seconds: 3.8,
            status: chill(3),
            tick: 0.12,
            zone: "web",
          },
          vfx: "evo-blizzard",
        },
        {
          at: "self",
          cue: "evo-crystal-pop",
          delay: 0.4,
          repeat: { count: 7, every: 0.45 },
          strike: { kind: "zap", radius: 6, scale: 0.23, targets: 3 },
        },
        {
          at: "echoes",
          delay: 0.2,
          strike: { kind: "zap", radius: 5, scale: 0.6, targets: 2 },
          vfx: "evo-frost-star",
        },
      ],
    },
    movement: {
      combo: "Leaves a Crystal in the eye of the storm.",
      cooldownSeconds: 2.8,
      description: "Ride a whirlwind forward, cutting everything around you.",
      mechanic: "cyclone",
      name: "Tempest Ride",
      params: { distance: 4.8, durationSeconds: 0.6, radius: 1.9 },
      range: 4.8,
      steps: [
        {
          at: "self",
          cue: "evo-blizzard",
          delay: 0.3,
          strike: { kind: "plant" },
        },
      ],
    },
  },
  "frost-valkyrie": {
    ability: {
      combo: "Each Crystal bursts into aurora light.",
      cooldownSeconds: 4.4,
      description:
        "Beat your wings three times in widening waves that chill enemies, and gain speed.",
      manaCost: 18,
      name: "Aurora Wings",
      steps: [
        {
          at: "self",
          cue: "evo-aurora",
          strike: { kind: "burst", push: 0.4, radius: 2.4, scale: 0.6 },
          vfx: "evo-aurora",
        },
        {
          at: "self",
          delay: 0.3,
          strike: {
            kind: "burst",
            push: 0.4,
            radius: 3.5,
            scale: 0.6,
            status: chill(),
          },
          vfx: "evo-aurora",
        },
        {
          at: "self",
          cue: "evo-aurora",
          delay: 0.6,
          strike: {
            kind: "burst",
            push: 1,
            radius: 4.8,
            scale: 0.75,
            status: chill(4),
          },
          vfx: "evo-aurora",
        },
        { at: "self", strike: { kind: "haste", ratio: 0.25, seconds: 2.5 } },
        {
          at: "echoes",
          cue: "evo-crystal-pop",
          delay: 0.3,
          strike: { kind: "burst", radius: 2.6, scale: 0.6 },
          vfx: "evo-aurora",
        },
      ],
    },
    movement: {
      combo: "Leaves a Crystal at takeoff and landing.",
      cooldownSeconds: 3,
      description: "Glide on aurora light, moving fast over hazards.",
      mechanic: "transformation",
      name: "Aurora Glide",
      params: {
        durationSeconds: 1.4,
        speedMultiplier: 1.55,
        transformKind: "bat",
      },
      range: 2.8,
      steps: [plantAtCast("evo-aurora"), plantOnArrival(1.35)],
    },
  },
  "frost-wraith": {
    ability: {
      combo: "Crystals freeze enemies around them too.",
      cooldownSeconds: 5,
      description:
        "Draw enemies in and stop them cold. The freeze then breaks, hitting chilled enemies harder.",
      manaCost: 20,
      name: "Absolute Zero",
      steps: [
        {
          at: "cast",
          cue: "evo-freeze",
          strike: {
            kind: "burst",
            push: -1.6,
            radius: 4.8,
            scale: 0.25,
            status: chill(4, 0.65),
          },
          vfx: "evo-blizzard",
        },
        {
          at: "cast",
          delay: 0.3,
          strike: {
            kind: "burst",
            radius: 4,
            scale: 0.25,
            status: stun(1.4),
          },
          vfx: "evo-ice-spires",
        },
        {
          at: "cast",
          cue: "evo-crystal-pop",
          delay: 1.3,
          strike: {
            kind: "burst",
            push: 1,
            radius: 4,
            scale: 0.95,
            versus: { multiplier: 1.7, state: "chill" },
          },
          vfx: "evo-mirror",
        },
        {
          at: "echoes",
          delay: 0.3,
          strike: { kind: "burst", radius: 2.4, scale: 0.5, status: stun(1) },
          vfx: "evo-ice-spires",
        },
      ],
    },
    movement: {
      combo: "Leaves a Crystal at both ends.",
      cooldownSeconds: 2.8,
      description:
        "Slip out of time for an instant, passing through walls and attacks.",
      mechanic: "phase",
      name: "Zero Flash",
      params: { durationSeconds: 0.7 },
      range: 4.4,
      steps: [plantAtCast("evo-freeze"), plantOnArrival(0.1)],
    },
  },
} satisfies Record<string, EvolutionSkillPair>;
