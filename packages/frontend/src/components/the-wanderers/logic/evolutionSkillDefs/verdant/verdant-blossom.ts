import { burn, plantAtCast, poison, statusSeed, volley } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Earth evolution skill pair for `verdant-blossom`. */
export const verdantBlossomSkills = {
  ability: {
    combo:
      "Sprouts every scattered Seed into an explosion + 3 homing sticky Solstice missiles (1.6x damage, 1.75x healing) that orbit you for 12s until an enemy enters range, then latch, knock back, and poison.",
    cooldownSeconds: 4.8,
    description:
      "Detonate all scattered Seeds into a swarm of homing Day and Night missiles that stick to enemies and explode with knockback and poison. With no enemy nearby, they orbit you for up to 12s waiting to strike.",
    manaCost: 20,
    name: "Solstice Petals",
    sprout: {
      anchor: "cast",
      cue: "evo-seed-bloom",
      damageMultiplier: 1.6,
      note: "1.6x damage, 1.75x healing, wider blasts, and chain-sprouts all live Seeds",
      radius: 4.2,
      radiusBonus: 0.45,
      supportMultiplier: 1.75,
      vfx: "evo-solstice-burst",
    },
    steps: [
      {
        at: "self",
        cue: "evo-petals",
        onKill: "plant",
        strike: {
          kind: "burst",
          push: 1.1,
          radius: 3.4,
          scale: 0.22,
          status: burn(0.08),
        },
        vfx: "evo-solstice-burst",
      },
      {
        at: "self",
        cue: "evo-sun",
        onKill: "plant",
        strike: {
          explosionVfx: "evo-solstice-burst",
          extendedBehaviors: [
            {
              angularSpeedRadPerSec: 3.4,
              kind: "orbit-seeker",
              maxLifetimeSeconds: 12,
              orbitRadius: 2.35,
            },
            {
              attachDurationSeconds: 0.55,
              detonateOnDeath: true,
              kind: "sticky",
            },
            {
              damageMultiplier: 2,
              delaySeconds: 0.55,
              kind: "delayed-explosion",
              knockbackDist: 1.7,
              radius: 2.5,
            },
          ],
          kind: "volley",
          knockbackMultiplier: 0.3,
          modifiers: volley(
            2,
            0.9,
            {
              acquireRadius: 13,
              kind: "homing",
              turnRateRadPerSec: 12,
            },
            { effect: statusSeed("poison", 4), kind: "status" },
          ),
          projectileRadius: 0.44,
          scale: 0.14,
          visualSlot: "evo-solstice-day-petal",
        },
      },
      {
        at: "echoes",
        cue: "evo-seed-bloom",
        delay: 0.12,
        onKill: "plant",
        strike: {
          kind: "burst",
          push: 0.7,
          radius: 2.4,
          scale: 0.18,
          status: poison(0.08),
        },
        vfx: "evo-solstice-burst",
      },
      {
        at: "echoes",
        cue: "evo-sun",
        delay: 0.16,
        onKill: "plant",
        strike: {
          explosionVfx: "evo-solstice-burst",
          extendedBehaviors: [
            {
              angularSpeedRadPerSec: 3.4,
              kind: "orbit-seeker",
              maxLifetimeSeconds: 12,
              orbitRadius: 2.35,
            },
            {
              attachDurationSeconds: 0.55,
              detonateOnDeath: true,
              kind: "sticky",
            },
            {
              damageMultiplier: 2.5,
              delaySeconds: 0.55,
              kind: "delayed-explosion",
              knockbackDist: 1.9,
              radius: 2.6,
            },
          ],
          kind: "volley",
          knockbackMultiplier: 0.25,
          modifiers: volley(
            2,
            0,
            {
              acquireRadius: 14,
              kind: "homing",
              turnRateRadPerSec: 13,
            },
            { effect: statusSeed("poison", 4), kind: "status" },
          ),
          projectileRadius: 0.44,
          scale: 0.08,
          visualSlot: "evo-solstice-day-petal",
        },
      },
      {
        at: "echoes",
        cue: "evo-petals",
        delay: 0.2,
        onKill: "plant",
        strike: {
          explosionVfx: "evo-solstice-burst",
          extendedBehaviors: [
            {
              angularSpeedRadPerSec: -2.8,
              kind: "orbit-seeker",
              maxLifetimeSeconds: 12,
              orbitRadius: 3.2,
            },
            {
              attachDurationSeconds: 0.62,
              detonateOnDeath: true,
              kind: "sticky",
            },
            {
              damageMultiplier: 2.75,
              delaySeconds: 0.62,
              kind: "delayed-explosion",
              knockbackDist: 2.1,
              radius: 2.8,
            },
          ],
          kind: "volley",
          knockbackMultiplier: 0.25,
          modifiers: volley(
            1,
            0,
            {
              acquireRadius: 15,
              kind: "homing",
              turnRateRadPerSec: 13,
            },
            { effect: statusSeed("poison", 4), kind: "status" },
          ),
          projectileRadius: 0.48,
          scale: 0.08,
          visualSlot: "evo-solstice-night-petal",
        },
      },
      {
        at: "echoes",
        delay: 0.16,
        strike: { healthRatio: 0.02, kind: "mend" },
      },
    ],
  },
  movement: {
    combo:
      "Zooms forward and spits 5 Seeds across departure, mid-dash, and arrival ring.",
    cooldownSeconds: 2.7,
    description:
      "Zoom forward in a petal flash, exploding at both ends while spitting 5 Seeds along the path and around your landing.",
    mechanic: "delayed-warp",
    name: "Petal Shift",
    params: { distance: 8.2, durationSeconds: 0.3, radius: 2.6 },
    range: 8.2,
    steps: [
      {
        at: "cast",
        cue: "evo-petals",
        strike: {
          kind: "burst",
          push: 1.1,
          radius: 2.6,
          scale: 0.32,
          status: burn(0.08),
        },
        vfx: "evo-solstice-burst",
      },
      plantAtCast("evo-seed-plant"),
      {
        at: "aim",
        cue: "evo-seed-plant",
        delay: 0.14,
        distance: 3.8,
        strike: { kind: "plant" },
      },
      {
        at: "self",
        cue: "evo-seed-bloom",
        delay: 0.3,
        onKill: "plant",
        strike: {
          kind: "burst",
          push: 1.6,
          radius: 3.8,
          scale: 0.48,
          status: poison(0.08),
        },
        vfx: "evo-solstice-burst",
      },
      {
        at: "self",
        cue: "evo-seed-plant",
        delay: 0.3,
        pattern: { count: 3, kind: "ring", radius: 2.3, stagger: 0.03 },
        strike: { kind: "plant" },
      },
    ],
  },
} satisfies EvolutionSkillPair;
