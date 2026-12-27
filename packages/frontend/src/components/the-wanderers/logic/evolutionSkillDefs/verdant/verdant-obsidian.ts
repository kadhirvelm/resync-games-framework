import { plantOnArrival, volley } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Earth evolution skill pair for `verdant-obsidian`. */
export const verdantObsidianSkills = {
  ability: {
    combo:
      "Sprouts all Seeds into damaging magma boulders for 1.8x damage and a wider stomp. Smash them with E or Crag Roll to send boulders flying like billiard balls and reset their 10s timer. Stomp kills drop fresh Seeds.",
    cooldownSeconds: 4.4,
    description:
      "Stomp the ground and pop eight colossal boulders up around you, rolling smoothly outward with massive knockback and momentum before resting as solid stone barriers for 10s. Knocking a boulder resets its 10s timer.",
    manaCost: 18,
    name: "Crag Cataclysm",
    sprout: {
      anchor: "cast",
      cue: "evo-seed-bloom",
      damageMultiplier: 1.8,
      note: "1.8x damage, wider stomp, and sprouts all live Seeds into boulders",
      radius: 3.5,
      radiusBonus: 0.6,
      sproutAllSeeds: true,
      vfx: "evo-quake-crater",
    },
    steps: [
      {
        at: "cast",
        cue: "evo-crag-stomp",
        onKill: "plant",
        strike: { kind: "burst", push: 2.2, radius: 2.8, scale: 0.85 },
        vfx: "evo-quake-crater",
      },
      {
        at: "cast",
        delay: 0.12,
        strike: {
          billiardLaunchSpeed: 13,
          boulderFriction: 1.35,
          eruptDurationSeconds: 0.28,
          kind: "volley",
          knockbackMultiplier: 11.5,
          modifiers: volley(
            8,
            0,
            { bonusTargets: 5, kind: "pierce" },
            { kind: "speed", multiplier: 1.35 },
            { kind: "range", multiplier: 1.05 },
          ),
          projectileRadius: 1.56,
          restAsBarrierSeconds: 10.0,
          scale: 0.24,
          spawnRingRadius: 2.0,
          visualSlot: "evo-crag-boulder",
        },
        vfx: "evo-crag-boulder",
      },
      {
        at: "echoes",
        cue: "evo-seed-bloom",
        strike: { kind: "burst", push: 1.8, radius: 2.3, scale: 0.65 },
        vfx: "evo-quake-crater",
      },
      {
        at: "echoes",
        strike: {
          billiardLaunchSpeed: 13,
          boulderFriction: 1.35,
          eruptDurationSeconds: 0.22,
          kind: "volley",
          knockbackMultiplier: 11.5,
          modifiers: volley(1, 0, { bonusTargets: 6, kind: "pierce" }),
          projectileRadius: 1.33,
          restAsBarrierSeconds: 10.0,
          scale: 0.65,
          stationarySeconds: 10.0,
          visualSlot: "evo-crag-boulder",
        },
        vfx: "evo-crag-boulder",
      },
    ],
  },
  movement: {
    combo: "Leaves a Seed at the explosion.",
    cooldownSeconds: 2.8,
    description:
      "Hold Space to swell bigger and roll further and faster (5–22 units). Release toward the cursor to knock back and stun foes, push boulders around, and explode (2.8–4.8 radius). Immediately explodes on walls.",
    mechanic: "ramming-roll",
    name: "Crag Roll",
    params: {
      baseDamageRatio: 0.75,
      baseRadius: 0.95,
      baseSpeed: 11,
      blastRadius: 2.8,
      durationSeconds: 0.5,
      holdToCharge: 1,
      knockbackDist: 3.0,
      maxBlastRadius: 4.8,
      maxChargeSeconds: 1.35,
      maxDamageRatio: 1.65,
      maxDurationSeconds: 1.15,
      maxKnockbackDist: 5.8,
      maxRadius: 2.15,
      maxSpeed: 21,
      speed: 11,
      visualTheme: "crag",
    },
    range: 22,
    steps: [plantOnArrival(0.5)],
  },
} satisfies EvolutionSkillPair;
