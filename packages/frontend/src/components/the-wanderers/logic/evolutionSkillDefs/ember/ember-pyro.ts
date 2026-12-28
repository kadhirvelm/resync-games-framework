import { burn, plantAtCast, statusSeed, volley } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Fire evolution skill pair for `ember-pyro`. */
export const emberPyroSkills = {
  ability: {
    charge: {
      absorbCue: "evo-cinder-pop",
      absorbEchoes: true,
      baseDamageScale: 0.95,
      baseRadius: 0.56,
      color: "#f97316",
      cue: "evo-erupt",
      damageScalePerEcho: 0.36,
      echoAbsorbIntervalSeconds: 0.16,
      explosionRadiusMultiplier: 1.85,
      explosionVfx: "evo-meteor",
      knockbackDist: 0.65,
      maxChargeSeconds: 1.5,
      maxDamageScale: 2.3,
      maxRadius: 1.08,
      maxRange: 14,
      projectileSpeed: 13.8,
      radiusPerEcho: 0.18,
      status: burn(0.12, 3),
      visualSlot: "evo-pyre-cannonball",
    },
    combo:
      "Absorbs orbiting Wisps while charging, growing the cannonball larger and hotter.",
    cooldownSeconds: 4.2,
    description:
      "Hold to build a growing cannonball of fire; release to fire it toward your cursor, blasting foes on impact.",
    manaCost: 18,
    name: "Pyre Mortar",
    steps: [
      {
        at: "aim",
        cue: "evo-erupt",
        distance: 0.95,
        strike: {
          consumeEchoes: {
            radiusPerEcho: 0.18,
            scalePerEcho: 0.36,
          },
          explosionVfx: "evo-meteor",
          extendedBehaviors: [
            {
              damageMultiplier: 0.72,
              delaySeconds: 0.04,
              kind: "delayed-explosion",
              knockbackDist: 0.65,
              radius: 1.38,
            },
          ],
          kind: "volley",
          modifiers: volley(
            1,
            0,
            { kind: "speed", multiplier: 1.45 },
            { kind: "range", multiplier: 1.47 },
            { effect: statusSeed("burn", 3), kind: "status" },
          ),
          projectileRadius: 0.56,
          scale: 0.95,
          visualSlot: "evo-pyre-cannonball",
        },
        vfx: "evo-pyre-cannonball",
      },
    ],
  },
  movement: {
    combo: "Ignites an orbiting Wisp.",
    cooldownSeconds: 2.4,
    description:
      "Leap forward and drop burning bombs where you were standing. Bombs tick for 1.5s before detonating.",
    mechanic: "backstep",
    name: "Flashpoint Retreat",
    params: {
      bombRadius: 1.75,
      color: "#f97316",
      distance: 4.0,
      durationSeconds: 1.5,
      explosionVfx: "evo-meteor",
      forward: 1,
      label: "Pyre Bomb",
      leapDurationSeconds: 0.36,
      peakHeight: 1.35,
      statusId: "burn",
      visualSlot: "evo-pyre-bomb",
    },
    range: 4.0,
    steps: [plantAtCast("evo-move-ember")],
  },
} satisfies EvolutionSkillPair;
