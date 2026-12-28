import { plantAtCast, plantOnArrival, statusSeed, volley } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Fire evolution skill pair for `ember-phoenix`. */
export const emberPhoenixSkills = {
  ability: {
    combo:
      "Consumes every orbiting Wisp to summon an extra burning feather for 8s and heal you for 3.5% max Health per Wisp.",
    cooldownSeconds: 5,
    description:
      "Summon four large burning feathers that orbit you for 8s, darting out to burn enemies and returning to orbit when foes fall or between strikes.",
    manaCost: 20,
    name: "Phoenix Barrage",
    steps: [
      {
        at: "cast",
        cue: "evo-phoenix",
        strike: {
          explosionVfx: "evo-phoenix",
          extendedBehaviors: [
            {
              angularSpeedRadPerSec: 3.1,
              kind: "orbit-seeker",
              maxLifetimeSeconds: 8,
              orbitRadius: 2.35,
              rehitCooldownSeconds: 0.85,
              returnToOrbitAfterHit: true,
            },
          ],
          kind: "volley",
          modifiers: volley(
            4,
            1.35,
            {
              acquireRadius: 12.5,
              kind: "homing",
              turnRateRadPerSec: 13,
            },
            { kind: "speed", multiplier: 1.3 },
            { effect: statusSeed("burn", 3.5), kind: "status" },
          ),
          projectileRadius: 0.72,
          scale: 0.11,
          visualSlot: "evo-phoenix-feather",
        },
      },
      {
        at: "echoes",
        cue: "evo-cinder-pop",
        strike: {
          explosionVfx: "evo-phoenix",
          extendedBehaviors: [
            {
              angularSpeedRadPerSec: -3.35,
              kind: "orbit-seeker",
              maxLifetimeSeconds: 8,
              orbitRadius: 2.7,
              rehitCooldownSeconds: 0.85,
              returnToOrbitAfterHit: true,
            },
          ],
          kind: "volley",
          modifiers: volley(
            1,
            0,
            {
              acquireRadius: 13,
              kind: "homing",
              turnRateRadPerSec: 13,
            },
            { kind: "speed", multiplier: 1.35 },
            { effect: statusSeed("burn", 3.5), kind: "status" },
          ),
          projectileRadius: 0.74,
          scale: 0.12,
          visualSlot: "evo-phoenix-feather",
        },
      },
      { at: "echoes", strike: { healthRatio: 0.035, kind: "mend" } },
    ],
  },
  movement: {
    combo:
      "Ignites a Wisp at takeoff and 1–4 more on landing based on charge time.",
    cooldownSeconds: 3,
    description:
      "Hold to jump and transform into a phoenix, plunge onto the impact circle in a burning burst, and slide forward scorching fire that burns enemies for 3.5s.",
    mechanic: "leap",
    name: "Phoenix Flight",
    params: {
      distance: 5.2,
      durationSeconds: 0.72,
      holdToCharge: 1,
      maxChargeSeconds: 1.2,
      maxDistance: 13.5,
      maxDurationSeconds: 1.05,
      maxPeakHeight: 11.2,
      maxSlamDamageRatio: 1.65,
      maxSlamRadius: 4.1,
      peakHeight: 5.6,
      slamDamageRatio: 0.95,
      slamRadius: 2.6,
      visualTheme: "phoenix",
    },
    range: 13.5,
    steps: [plantAtCast("evo-phoenix"), plantOnArrival(0.72)],
  },
} satisfies EvolutionSkillPair;
