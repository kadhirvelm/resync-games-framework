import type { ProjectileModifier } from "../rangedProjectiles";
import type { EvolutionCue, EvolutionStatus, EvolutionStep } from "./types";

export const burn = (power: number, seconds = 3): EvolutionStatus => ({
  kind: "burn",
  power,
  seconds,
});
export const chill = (seconds = 3, power = 0.5): EvolutionStatus => ({
  kind: "chill",
  power,
  seconds,
});
export const poison = (power: number, seconds = 4): EvolutionStatus => ({
  kind: "poison",
  power,
  seconds,
});
export const stun = (seconds: number): EvolutionStatus => ({
  kind: "stun",
  power: 1,
  seconds,
});

/**
 * Builds the projectile modifiers for a class volley.
 * @param count - Projectiles fired
 * @param spreadRad - Cone width, or `0` for an even ring
 * @param extra - Additional flight behavior
 * @returns Modifier list for a `volley` strike
 */
export function volley(
  count: number,
  spreadRad: number,
  ...extra: ProjectileModifier[]
): ProjectileModifier[] {
  return [
    { kind: "weapon", weaponKind: "arcane-bolt" },
    {
      count,
      kind: "multi-shot",
      pattern: spreadRad > 0 ? "cone" : "ring",
      spreadRad,
    },
    ...extra,
  ];
}

export const plantAtCast = (cue: EvolutionCue): EvolutionStep => ({
  at: "cast",
  cue,
  strike: { kind: "plant" },
});
export const plantOnArrival = (delay: number): EvolutionStep => ({
  at: "self",
  delay,
  strike: { kind: "plant" },
});

/**
 * Status rider for projectiles. The runtime replaces the magnitude at cast time
 * so projectile burns and poisons follow Attack like everything else.
 * @param kind - Status applied on hit
 * @param durationSeconds - Status duration
 * @returns Status application with a placeholder magnitude
 */
export function statusSeed(
  kind: "burn" | "chill" | "poison",
  durationSeconds: number,
) {
  return { durationSeconds, kind, magnitude: 0.5 };
}
