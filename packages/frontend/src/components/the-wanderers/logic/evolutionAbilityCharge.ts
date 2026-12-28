import type { AffinityPath } from "../data/regionContent";
import { clamp, normalizeDir } from "./combatUtils";
import type { PendingEvolutionBeat } from "./evolutionRuntime";
import {
  type EvolutionAbilityChargeSpec,
  findEvolutionSkillByAbilityId,
} from "./evolutionSkills";
import type { GameplayEvent, GameplayState } from "./gameplayTypes";
import type { ProjectileModifier } from "./rangedProjectiles";
import type { GridPoint } from "./wandererSimulation";

/** Maximum queued evolution beats retained when appending charged release beats. */
const MAX_CHARGED_PENDING_BEATS = 80;

/** Live state for a hold-to-charge evolution class ability (`projectile` or `inhale-burst`). */
export interface ActiveEvolutionAbilityCharge {
  abilityId: string;
  absorbedEchoCount: number;
  affinity: AffinityPath;
  aimDir: GridPoint;
  color: string;
  elapsedSeconds: number;
  nextEchoAbsorbSeconds: number;
  /** Next elapsed hold timestamp to emit an inward suction pull (`inhale-burst` mode). */
  nextPullSeconds?: number;
  slotIndex: number;
  spec: EvolutionAbilityChargeSpec;
}

/**
 * Resolves the element affinity from an evolution skill key.
 * @param key - Skill key such as `ember-pyro`
 * @returns Element affinity
 */
function affinityFromSkillKey(key: string): AffinityPath {
  if (key.startsWith("ember")) return "ember";
  if (key.startsWith("frost")) return "frost";
  return "verdant";
}

/**
 * Returns the hold-to-charge spec for an evolution class ability, if it uses
 * press-and-hold charging (e.g. Pyre Mortar or Cataclysm).
 * @param abilityId - Equipped ability ID
 * @returns Charge specification, or `undefined` for instant-cast abilities
 */
export function getEvolutionAbilityChargeSpec(
  abilityId: string | undefined,
): EvolutionAbilityChargeSpec | undefined {
  if (!abilityId || !abilityId.startsWith("evo-class-")) return undefined;
  return findEvolutionSkillByAbilityId(abilityId)?.pair.ability.charge;
}

/**
 * Computes the live radius, damage scale, and explosion radius for a charging
 * evolution ability at the given elapsed hold time and absorbed Echo count.
 * @param spec - Charge configuration
 * @param elapsedSeconds - Hold duration elapsed so far
 * @param absorbedEchoCount - Number of orbiting Echoes absorbed into the charge
 * @returns Live ratio, radius, damage ratio, and impact blast radius
 */
export function computeEvolutionChargedShotStats(
  spec: EvolutionAbilityChargeSpec,
  elapsedSeconds: number,
  absorbedEchoCount: number,
): {
  chargeRatio: number;
  damageScale: number;
  explosionRadius: number;
  radius: number;
} {
  const chargeRatio = clamp(
    elapsedSeconds / Math.max(0.15, spec.maxChargeSeconds),
    0,
    1,
  );
  const radius =
    spec.baseRadius +
    (spec.maxRadius - spec.baseRadius) * chargeRatio +
    absorbedEchoCount * (spec.radiusPerEcho ?? 0);
  const damageScale =
    spec.baseDamageScale +
    (spec.maxDamageScale - spec.baseDamageScale) * chargeRatio +
    absorbedEchoCount * (spec.damageScalePerEcho ?? 0);
  if (spec.mode === "inhale-burst") {
    const baseExp = spec.baseExplosionRadius ?? spec.baseRadius;
    const maxExp = spec.maxExplosionRadius ?? spec.maxRadius;
    const explosionRadius =
      baseExp +
      (maxExp - baseExp) * chargeRatio +
      absorbedEchoCount * (spec.radiusPerEcho ?? 0);
    return {
      chargeRatio,
      damageScale,
      explosionRadius,
      radius: explosionRadius,
    };
  }
  const explosionRadius =
    radius * (spec.explosionRadiusMultiplier ?? 1.85) + 0.35;
  return { chargeRatio, damageScale, explosionRadius, radius };
}

/**
 * Begins holding a chargeable evolution ability (`projectile` or `inhale-burst`).
 * Returns `null` when the ability is not a chargeable evolution skill.
 * @param gameplay - Current gameplay state
 * @param abilityId - Equipped ability ID
 * @param slotIndex - Hotbar slot index that initiated the hold
 * @param aimDir - Initial aim vector toward the cursor
 * @param color - Skill accent color
 * @returns Updated gameplay state with `activeCharge` started, or `null`
 */
export function beginEvolutionAbilityCharge(
  gameplay: GameplayState,
  abilityId: string,
  slotIndex: number,
  aimDir: GridPoint,
  color: string,
): GameplayState | null {
  const skill = findEvolutionSkillByAbilityId(abilityId);
  const spec = skill?.pair.ability.charge;
  if (!skill || !spec || !abilityId.startsWith("evo-class-")) return null;
  const runtime = gameplay.evolutionRuntime ?? {
    beats: [],
    echoes: [],
    nextEchoId: 1,
  };
  const normAim = normalizeDir(aimDir);
  return {
    ...gameplay,
    evolutionRuntime: {
      ...runtime,
      activeCharge: {
        abilityId,
        absorbedEchoCount: 0,
        affinity: affinityFromSkillKey(skill.key),
        aimDir: normAim,
        color: spec.color ?? color,
        elapsedSeconds: 0,
        nextEchoAbsorbSeconds: 0.06,
        nextPullSeconds: spec.mode === "inhale-burst" ? 0.04 : undefined,
        slotIndex,
        spec,
      },
    },
  };
}

/**
 * Updates the live cursor aim vector of an active evolution ability charge.
 * @param gameplay - Current gameplay state
 * @param aimDir - Live vector from the player to the cursor
 * @returns Updated gameplay state
 */
export function aimEvolutionAbilityCharge(
  gameplay: GameplayState,
  aimDir: GridPoint,
): GameplayState {
  const runtime = gameplay.evolutionRuntime;
  if (!runtime?.activeCharge) return gameplay;
  if (Math.hypot(aimDir.x, aimDir.y) <= 0.01) return gameplay;
  return {
    ...gameplay,
    evolutionRuntime: {
      ...runtime,
      activeCharge: {
        ...runtime.activeCharge,
        aimDir: normalizeDir(aimDir),
      },
    },
  };
}

/**
 * Cancels an active evolution ability charge without firing or spending mana.
 * @param gameplay - Current gameplay state
 * @returns State with `activeCharge` cleared
 */
export function cancelEvolutionAbilityCharge(
  gameplay: GameplayState,
): GameplayState {
  const runtime = gameplay.evolutionRuntime;
  if (!runtime?.activeCharge) return gameplay;
  return {
    ...gameplay,
    evolutionRuntime: {
      ...runtime,
      activeCharge: undefined,
    },
  };
}

/**
 * Releases an active evolution ability charge, pulling in any remaining live
 * Echoes of the skill's affinity and queuing the release beats (`inhale-burst`
 * blast + scorched ground, or `projectile` growing cannonball along cursor).
 * @param gameplay - Current gameplay state
 * @param origin - Player world position at release
 * @param aimDir - Cursor direction at release
 * @returns Shot metadata and updated state, or `null` when nothing is charging
 */
export function releaseEvolutionAbilityCharge(
  gameplay: GameplayState,
  origin: GridPoint,
  aimDir: GridPoint,
): {
  absorbedEchoCount: number;
  chargeRatio: number;
  events: GameplayEvent[];
  gameplay: GameplayState;
} | null {
  const runtime = gameplay.evolutionRuntime;
  const charge = runtime?.activeCharge;
  if (!runtime || !charge) return null;

  const { spec } = charge;
  let echoes = runtime.echoes;
  let totalAbsorbed = charge.absorbedEchoCount;
  if (spec.absorbEchoes) {
    const remainingMatching = echoes.filter(
      (echo) => echo.affinity === charge.affinity,
    );
    if (remainingMatching.length > 0) {
      totalAbsorbed += remainingMatching.length;
      const spentIds = new Set(remainingMatching.map((echo) => echo.id));
      echoes = echoes.filter((echo) => !spentIds.has(echo.id));
    }
  }

  const normAim =
    Math.hypot(aimDir.x, aimDir.y) > 0.01
      ? normalizeDir(aimDir)
      : charge.aimDir;
  const stats = computeEvolutionChargedShotStats(
    spec,
    charge.elapsedSeconds,
    totalAbsorbed,
  );

  if (spec.mode === "inhale-burst") {
    const basePush = spec.knockbackBase ?? 1.5;
    const maxPush = spec.knockbackMax ?? 3.1;
    const burstBeat: PendingEvolutionBeat = {
      affinity: charge.affinity,
      aim: normAim,
      anchor: "self",
      castOrigin: { ...origin },
      color: charge.color,
      cue: spec.cue,
      delaySeconds: 0,
      fromEcho: false,
      offset: { x: 0, y: 0 },
      point: { ...origin },
      shake: {
        intensity: 0.38 + stats.chargeRatio * 0.55 + totalAbsorbed * 0.08,
        seconds: 0.18 + stats.chargeRatio * 0.18,
      },
      strike: {
        kind: "burst",
        push:
          basePush +
          (maxPush - basePush) * stats.chargeRatio +
          totalAbsorbed * 0.18,
        radius: stats.explosionRadius,
        scale: stats.damageScale,
        status: spec.status,
      },
      vfx: spec.explosionVfx ?? spec.visualSlot,
    };
    const scorchBase = spec.scorchSecondsBase ?? 1.0;
    const scorchMax = spec.scorchSecondsMax ?? 2.2;
    const scorchSeconds =
      scorchBase +
      (scorchMax - scorchBase) * stats.chargeRatio +
      totalAbsorbed * (spec.scorchSecondsPerEcho ?? 0.2);
    const scorchBeat: PendingEvolutionBeat = {
      affinity: charge.affinity,
      aim: normAim,
      anchor: "self",
      castOrigin: { ...origin },
      color: charge.color,
      delaySeconds: 0,
      fromEcho: false,
      offset: { x: 0, y: 0 },
      point: { ...origin },
      strike: {
        every: 0.35,
        kind: "zone",
        radius: stats.explosionRadius,
        seconds: scorchSeconds,
        status: spec.status,
        tick: spec.scorchTickScale ?? 0.14,
        zone: "flame",
      },
      vfx: spec.scorchVfx ?? "evo-lava-pool",
    };
    const events: GameplayEvent[] = [];
    if (spec.cue) events.push(spec.cue);
    return {
      absorbedEchoCount: totalAbsorbed,
      chargeRatio: stats.chargeRatio,
      events,
      gameplay: {
        ...gameplay,
        evolutionRuntime: {
          ...runtime,
          activeCharge: undefined,
          beats: [...runtime.beats, burstBeat, scorchBeat].slice(
            -MAX_CHARGED_PENDING_BEATS,
          ),
          echoes,
        },
      },
    };
  }

  const spawnOffset = 0.65 + stats.radius * 0.55;
  const spawnPoint: GridPoint = {
    x: origin.x + normAim.x * spawnOffset,
    y: origin.y + normAim.y * spawnOffset,
  };
  const speedMult = spec.projectileSpeed / 9.5;
  const modifiers: ProjectileModifier[] = [
    { kind: "weapon", weaponKind: "arcane-bolt" },
    { count: 1, kind: "multi-shot", pattern: "ring", spreadRad: 0 },
    { kind: "speed", multiplier: speedMult },
    {
      kind: "range",
      multiplier: Math.max(0.8, spec.maxRange / 9.5),
    },
  ];
  if (spec.status) {
    modifiers.push({
      effect: {
        durationSeconds: spec.status.seconds,
        kind: spec.status.kind,
        magnitude: spec.status.power,
      },
      kind: "status",
    });
  }

  const cannonballBeat: PendingEvolutionBeat = {
    affinity: charge.affinity,
    aim: normAim,
    anchor: "point",
    castOrigin: { ...origin },
    color: charge.color,
    cue: spec.cue,
    delaySeconds: 0,
    fromEcho: false,
    offset: { x: 0, y: 0 },
    point: spawnPoint,
    shake:
      stats.chargeRatio > 0.45 || totalAbsorbed > 0
        ? {
            intensity: 0.25 + stats.chargeRatio * 0.35 + totalAbsorbed * 0.06,
            seconds: 0.14 + stats.chargeRatio * 0.1,
          }
        : undefined,
    strike: {
      explosionVfx: spec.explosionVfx,
      extendedBehaviors: [
        {
          damageMultiplier: 0.72,
          delaySeconds: 0.04,
          kind: "delayed-explosion",
          knockbackDist:
            (spec.knockbackDist ?? 0.65) +
            stats.chargeRatio * 0.65 +
            totalAbsorbed * 0.12,
          radius: stats.explosionRadius,
        },
      ],
      kind: "volley",
      knockbackMultiplier: 1 + stats.chargeRatio * 0.6 + totalAbsorbed * 0.12,
      modifiers,
      projectileRadius: stats.radius,
      scale: stats.damageScale,
      visualSlot: spec.visualSlot,
    },
    vfx: spec.visualSlot,
  };

  const events: GameplayEvent[] = [];
  if (spec.cue) events.push(spec.cue);
  return {
    absorbedEchoCount: totalAbsorbed,
    chargeRatio: stats.chargeRatio,
    events,
    gameplay: {
      ...gameplay,
      evolutionRuntime: {
        ...runtime,
        activeCharge: undefined,
        beats: [...runtime.beats, cannonballBeat].slice(
          -MAX_CHARGED_PENDING_BEATS,
        ),
        echoes,
      },
    },
  };
}
