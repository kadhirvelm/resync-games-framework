import type { CompanionBuff } from "./companions";
import type { MeleeStatusApplication } from "./meleeSkills";
import type { GridPoint } from "./wandererSimulation";

/** Visual/thematic aura family. */
export type AuraKind =
  | "drain"
  | "ember"
  | "frost"
  | "gravity"
  | "pack"
  | "pulse"
  | "repulsion"
  | "sanctuary"
  | "shield"
  | "storm"
  | "tempo"
  | "venom";

/** Static blueprint defining a player-centered aura. */
export interface AuraDefinition {
  /** Optional buff pulsed onto nearby companions on every tick. */
  allyBuff?: Omit<CompanionBuff, "remainingSeconds">;
  /** Optional HP healed on nearby companions each tick. */
  allyHealPerTick?: number;
  color: string;
  /** Optional bonus cooldown recovery rate (`0.35` = +35% faster cooldowns while active). */
  cooldownHasteBonus?: number;
  /** Optional damage dealt to enemies inside the aura each tick (scaled by ATK). */
  damageScalePerTick?: number;
  description: string;
  /** When true, enemy projectiles entering the aura radius are destroyed. */
  destroysEnemyProjectiles?: boolean;
  /** Duration in seconds (`Infinity` for permanent passive auras). */
  durationSeconds: number;
  /** Passive slow applied to enemies inside the aura (`0..0.75`). */
  enemySlowRatio?: number;
  /** Optional status effect applied to enemies inside the aura each tick. */
  enemyStatus?: MeleeStatusApplication;
  id: string;
  kind: AuraKind;
  /** Positive pushes enemies outward on tick; negative pulls them inward. */
  knockbackPerTick?: number;
  /** Fraction of damage dealt per tick returned to the player as HP (`0..1`). */
  lifeDrainRatio?: number;
  /** Optional ramp cap multiplier (e.g. `3.0` = grows up to 3× damage). */
  maxRampMultiplier?: number;
  /** Optional limit on enemies struck per tick (nearest first). */
  maxTargetsPerTick?: number;
  name: string;
  /** Optional barrier granted to the player each tick. */
  playerBarrierPerTick?: number;
  /** Bonus defense granted to the player while the aura is active. */
  playerDefenseBonus?: number;
  /** Optional HP healed on the player each tick. */
  playerHealPerTick?: number;
  /** Bonus move speed granted to the player while the aura is active. */
  playerSpeedBonus?: number;
  /** Multiplier applied at the center of the aura, tapering to `1.0` at the edge. */
  proximityDamageScaleMax?: number;
  /** Base radius in world units. */
  radius: number;
  /** Optional damage multiplier added after each tick (`0.2` = +20% per pulse). */
  rampPerTick?: number;
  /** Seconds between periodic aura ticks. */
  tickIntervalSeconds: number;
}

/** Composable modifiers that grow aura size, tick speed, potency, or attach statuses. */
export type AuraModifier =
  | {
      /** Multiplies aura radius (`1.35` = +35% larger ring). */
      kind: "size";
      multiplier: number;
    }
  | {
      /** Multiplies aura tick frequency (`1.3` = 30% faster ticks). */
      kind: "tick-speed";
      multiplier: number;
    }
  | {
      /** Scales aura damage, heal, slow, and stat bonuses (`1.25` = +25% potency). */
      kind: "potency";
      multiplier: number;
    }
  | {
      /** Extends timed aura duration (`1.5` = +50% duration). */
      kind: "duration";
      multiplier: number;
    }
  | {
      /** Attaches an extra status effect to all enemy-affecting aura ticks. */
      effect: MeleeStatusApplication;
      kind: "status";
    };

/** Live aura instance active around the player. */
export interface AuraInstance {
  allyBuff?: Omit<CompanionBuff, "remainingSeconds">;
  allyHealPerTick: number;
  color: string;
  cooldownHasteBonus: number;
  damageScalePerTick: number;
  definitionId: string;
  destroysEnemyProjectiles: boolean;
  durationSeconds: number;
  enemySlowRatio: number;
  enemyStatuses: MeleeStatusApplication[];
  id: string;
  kind: AuraKind;
  knockbackPerTick: number;
  lifeDrainRatio: number;
  maxRampMultiplier: number;
  maxTargetsPerTick?: number;
  name: string;
  playerBarrierPerTick: number;
  playerDefenseBonus: number;
  playerHealPerTick: number;
  playerSpeedBonus: number;
  proximityDamageScaleMax: number;
  /** Completed pulse count (drives ramping intensity and visual rings). */
  pulseCount: number;
  /** Short decaying flash timer triggered each time the aura pulses. */
  pulseFlashSeconds: number;
  radius: number;
  rampPerTick: number;
  /** World coordinates of enemies hit on the most recent pulse (for arcs/tethers). */
  recentTargets: GridPoint[];
  remainingSeconds: number;
  tickAccumulator: number;
  tickIntervalSeconds: number;
}

/** Aggregated passive bonuses granted to the player by all active auras. */
export interface ActiveAuraPlayerBonuses {
  cooldownHasteBonus: number;
  defenseBonus: number;
  speedBonus: number;
}

/** Enemy hit record emitted when an aura pulses. */
export interface AuraEnemyTickHit {
  auraColor: string;
  auraId: string;
  damageScale: number;
  enemyId: string;
  /** Positive pushes outward; negative pulls inward toward the player. */
  knockbackDist: number;
  lifeDrainRatio: number;
  statuses: MeleeStatusApplication[];
}

/** Result returned by `stepAuras`. */
export interface AuraStepResult {
  allyBuffsToApply: Array<Omit<CompanionBuff, "remainingSeconds">>;
  cooldownHasteBonus: number;
  /** Largest active radius that destroys incoming enemy projectiles (`0` if none). */
  destroyProjectilesRadius: number;
  enemyHits: AuraEnemyTickHit[];
  enemySlowMap: Record<string, number>;
  nextAuras: AuraInstance[];
  playerBarrierGain: number;
  playerHealAmount: number;
}

/** Curated catalog of 12 distinct, generically named player-centered auras. */
export const AURA_CATALOG = {
  "deflect-aura": {
    color: "#0ea5e9",
    description:
      "Defensive field that destroys incoming enemy projectiles and pulses a flat barrier.",
    destroysEnemyProjectiles: true,
    durationSeconds: 7.0,
    id: "deflect-aura",
    kind: "shield",
    name: "Deflect Field",
    playerBarrierPerTick: 10,
    radius: 3.1,
    tickIntervalSeconds: 1.1,
  },
  "drain-tether-aura": {
    color: "#be123c",
    damageScalePerTick: 0.34,
    description:
      "Links crimson threads to nearby enemies, damaging them and siphoning HP back to you.",
    durationSeconds: 7.0,
    id: "drain-tether-aura",
    kind: "drain",
    lifeDrainRatio: 0.35,
    maxTargetsPerTick: 3,
    name: "Drain Tether",
    radius: 3.8,
    tickIntervalSeconds: 0.75,
  },
  "ember-halo-aura": {
    color: "#f97316",
    damageScalePerTick: 0.35,
    description:
      "Ring of embers that periodically scorches and burns nearby enemies.",
    durationSeconds: 7.0,
    enemyStatus: { durationSeconds: 2.5, kind: "burn", magnitude: 5 },
    id: "ember-halo-aura",
    kind: "ember",
    name: "Ember Halo",
    radius: 3.1,
    tickIntervalSeconds: 0.65,
  },
  "frost-veil-aura": {
    color: "#38bdf8",
    damageScalePerTick: 0.18,
    description:
      "Chilling mist that slows nearby enemies by 38% and chills them each pulse.",
    durationSeconds: Number.POSITIVE_INFINITY,
    enemySlowRatio: 0.38,
    enemyStatus: { durationSeconds: 2.0, kind: "chill", magnitude: 0.38 },
    id: "frost-veil-aura",
    kind: "frost",
    name: "Frost Veil",
    radius: 3.5,
    tickIntervalSeconds: 0.9,
  },
  "pack-banner-aura": {
    allyBuff: { durationSeconds: 2.2, kind: "haste", magnitude: 0.35 },
    color: "#eab308",
    description:
      "Rallying aura that boosts your speed and hastens nearby companions.",
    durationSeconds: Number.POSITIVE_INFINITY,
    id: "pack-banner-aura",
    kind: "pack",
    name: "Pack Banner",
    playerSpeedBonus: 0.45,
    radius: 4.5,
    tickIntervalSeconds: 1.5,
  },
  "pull-field-aura": {
    color: "#7c3aed",
    damageScalePerTick: 0.18,
    description:
      "Inward gravity pulse that drags nearby enemies together for follow-up combos.",
    durationSeconds: 6.5,
    id: "pull-field-aura",
    kind: "gravity",
    knockbackPerTick: -1.15,
    name: "Pull Field",
    radius: 4.2,
    tickIntervalSeconds: 0.85,
  },
  "repulsion-aura": {
    color: "#06b6d4",
    damageScalePerTick: 0.25,
    description:
      "Outward force wave that damages and knocks approaching enemies back every pulse.",
    durationSeconds: 6.5,
    id: "repulsion-aura",
    kind: "repulsion",
    knockbackPerTick: 1.45,
    name: "Repulsion Ring",
    radius: 3.2,
    tickIntervalSeconds: 0.8,
  },
  "rising-pulse-aura": {
    color: "#db2777",
    damageScalePerTick: 0.24,
    description:
      "Ramping damage ring: every pulse grows 20% stronger (up to 3×) while active.",
    durationSeconds: 9.0,
    id: "rising-pulse-aura",
    kind: "pulse",
    maxRampMultiplier: 3.0,
    name: "Rising Pulse",
    radius: 3.4,
    rampPerTick: 0.2,
    tickIntervalSeconds: 0.7,
  },
  "sanctuary-aura": {
    allyHealPerTick: 6,
    color: "#22c55e",
    description:
      "Soothing meadow ring that grants +3 Defense and heals you & allies every second.",
    durationSeconds: 6.0,
    id: "sanctuary-aura",
    kind: "sanctuary",
    name: "Healing Ring",
    playerDefenseBonus: 3,
    playerHealPerTick: 5,
    radius: 3.4,
    tickIntervalSeconds: 1.0,
  },
  "static-field-aura": {
    color: "#facc15",
    damageScalePerTick: 0.42,
    description:
      "Crackling field that zaps the 2 closest enemies per pulse — up to 1.8× harder up close.",
    durationSeconds: 7.0,
    enemyStatus: { durationSeconds: 0.45, kind: "stun", magnitude: 1 },
    id: "static-field-aura",
    kind: "storm",
    maxTargetsPerTick: 2,
    name: "Spark Field",
    proximityDamageScaleMax: 1.8,
    radius: 3.8,
    tickIntervalSeconds: 0.7,
  },
  "tempo-aura": {
    allyBuff: { durationSeconds: 2.0, kind: "haste", magnitude: 0.4 },
    color: "#2563eb",
    cooldownHasteBonus: 0.35,
    description:
      "Tempo field that speeds up movement, active cooldown recovery (+35%), and nearby allies.",
    durationSeconds: 7.5,
    id: "tempo-aura",
    kind: "tempo",
    name: "Tempo Ring",
    playerSpeedBonus: 0.65,
    radius: 3.8,
    tickIntervalSeconds: 1.1,
  },
  "toxic-cloud-aura": {
    color: "#65a30d",
    damageScalePerTick: 0.16,
    description:
      "Lingering poison haze that rapidly stacks poison on enemies inside every half-second.",
    durationSeconds: 7.5,
    enemyStatus: { durationSeconds: 3.0, kind: "poison", magnitude: 4 },
    id: "toxic-cloud-aura",
    kind: "venom",
    name: "Toxic Cloud",
    radius: 3.5,
    tickIntervalSeconds: 0.5,
  },
} satisfies Record<string, AuraDefinition>;

/** Canonical aura catalog keys. */
export type AuraCatalogId = keyof typeof AURA_CATALOG;

/**
 * Instantiates a live `AuraInstance` from a definition and global `AuraModifier`s.
 * @param definition - Static aura blueprint
 * @param modifiers - Persistent aura modifiers (size, tick-speed, potency, status)
 * @param id - Unique runtime instance id
 * @returns Composed live aura instance
 */
export function createAuraInstance(
  definition: AuraDefinition,
  modifiers: readonly AuraModifier[],
  id: string,
): AuraInstance {
  let sizeMult = 1;
  let tickSpeedMult = 1;
  let potencyMult = 1;
  let durationMult = 1;
  const extraStatuses: MeleeStatusApplication[] = [];

  for (const mod of modifiers) {
    switch (mod.kind) {
      case "size":
        sizeMult *= mod.multiplier;
        break;
      case "tick-speed":
        tickSpeedMult *= mod.multiplier;
        break;
      case "potency":
        potencyMult *= mod.multiplier;
        break;
      case "duration":
        durationMult *= mod.multiplier;
        break;
      case "status":
        extraStatuses.push(mod.effect);
        break;
    }
  }

  const clampedSize = Math.min(2.6, Math.max(0.5, sizeMult));
  const clampedTick = Math.min(3.0, Math.max(0.4, tickSpeedMult));
  const clampedPotency = Math.min(3.0, Math.max(0.5, potencyMult));
  const durationSeconds = Number.isFinite(definition.durationSeconds)
    ? definition.durationSeconds * durationMult
    : Number.POSITIVE_INFINITY;

  const enemyStatuses: MeleeStatusApplication[] = [];
  if (definition.enemyStatus) {
    enemyStatuses.push(definition.enemyStatus);
  }
  enemyStatuses.push(...extraStatuses);

  return {
    allyBuff: definition.allyBuff
      ? {
          ...definition.allyBuff,
          magnitude: definition.allyBuff.magnitude * clampedPotency,
        }
      : undefined,
    allyHealPerTick: Math.round(
      (definition.allyHealPerTick ?? 0) * clampedPotency,
    ),
    color: definition.color,
    cooldownHasteBonus: (definition.cooldownHasteBonus ?? 0) * clampedPotency,
    damageScalePerTick: (definition.damageScalePerTick ?? 0) * clampedPotency,
    definitionId: definition.id,
    destroysEnemyProjectiles: Boolean(definition.destroysEnemyProjectiles),
    durationSeconds,
    enemySlowRatio: Math.min(
      0.75,
      (definition.enemySlowRatio ?? 0) * clampedPotency,
    ),
    enemyStatuses,
    id,
    kind: definition.kind,
    knockbackPerTick: (definition.knockbackPerTick ?? 0) * clampedPotency,
    lifeDrainRatio: Math.min(
      1,
      (definition.lifeDrainRatio ?? 0) * clampedPotency,
    ),
    maxRampMultiplier: definition.maxRampMultiplier ?? 1,
    maxTargetsPerTick: definition.maxTargetsPerTick,
    name: definition.name,
    playerBarrierPerTick: Math.round(
      (definition.playerBarrierPerTick ?? 0) * clampedPotency,
    ),
    playerDefenseBonus: Math.round(
      (definition.playerDefenseBonus ?? 0) * clampedPotency,
    ),
    playerHealPerTick: Math.round(
      (definition.playerHealPerTick ?? 0) * clampedPotency,
    ),
    playerSpeedBonus: Number(
      ((definition.playerSpeedBonus ?? 0) * clampedPotency).toFixed(2),
    ),
    proximityDamageScaleMax: definition.proximityDamageScaleMax ?? 1,
    pulseCount: 0,
    pulseFlashSeconds: 0.25,
    radius: Number((definition.radius * clampedSize).toFixed(2)),
    rampPerTick: definition.rampPerTick ?? 0,
    recentTargets: [],
    remainingSeconds: durationSeconds,
    tickAccumulator: 0,
    tickIntervalSeconds: Math.max(
      0.15,
      definition.tickIntervalSeconds / clampedTick,
    ),
  };
}

/**
 * Sums passive player Defense, Move Speed, and Cooldown Haste bonuses from all active auras.
 * @param auras - Active player auras
 * @returns Combined defense, speed, and cooldown haste bonuses
 */
export function computeAuraPlayerBonuses(
  auras: readonly AuraInstance[],
): ActiveAuraPlayerBonuses {
  let defenseBonus = 0;
  let speedBonus = 0;
  let cooldownHasteBonus = 0;
  for (const aura of auras) {
    defenseBonus += aura.playerDefenseBonus;
    speedBonus += aura.playerSpeedBonus;
    cooldownHasteBonus += aura.cooldownHasteBonus;
  }
  return {
    cooldownHasteBonus: Math.min(1.5, cooldownHasteBonus),
    defenseBonus,
    speedBonus,
  };
}

/**
 * Advances all active auras by `dtSeconds`, emitting periodic enemy hits,
 * pull/push knockback, projectile-clear radius, ramping damage, barrier pulses,
 * continuous slow factors per enemy id, ally buffs, and player heals.
 * @param auras - Active auras centered on `playerPos`
 * @param playerPos - Current player world coordinate
 * @param enemies - Minimal enemy descriptors (`id`, `position`, `radius`)
 * @param dtSeconds - Elapsed step in seconds
 * @returns Updated auras and all emitted effects for this tick
 */
export function stepAuras(
  auras: readonly AuraInstance[],
  playerPos: GridPoint,
  enemies: ReadonlyArray<{ id: string; position: GridPoint; radius: number }>,
  dtSeconds: number,
): AuraStepResult {
  if (auras.length === 0 || dtSeconds <= 0) {
    return {
      allyBuffsToApply: [],
      cooldownHasteBonus: 0,
      destroyProjectilesRadius: 0,
      enemyHits: [],
      enemySlowMap: {},
      nextAuras: auras as AuraInstance[],
      playerBarrierGain: 0,
      playerHealAmount: 0,
    };
  }

  const nextAuras: AuraInstance[] = [];
  const enemyHits: AuraEnemyTickHit[] = [];
  const enemySlowMap: Record<string, number> = {};
  const allyBuffsToApply: Array<Omit<CompanionBuff, "remainingSeconds">> = [];
  let playerHealAmount = 0;
  let playerBarrierGain = 0;
  let destroyProjectilesRadius = 0;
  let cooldownHasteBonus = 0;

  for (const aura of auras) {
    const remaining = Number.isFinite(aura.remainingSeconds)
      ? aura.remainingSeconds - dtSeconds
      : Number.POSITIVE_INFINITY;
    if (remaining <= 0) continue;

    if (aura.destroysEnemyProjectiles) {
      destroyProjectilesRadius = Math.max(
        destroyProjectilesRadius,
        aura.radius,
      );
    }
    cooldownHasteBonus += aura.cooldownHasteBonus;

    // Continuous slow field for enemies inside the aura ring
    if (aura.enemySlowRatio > 0) {
      for (const enemy of enemies) {
        const dist = Math.hypot(
          enemy.position.x - playerPos.x,
          enemy.position.y - playerPos.y,
        );
        if (dist <= aura.radius + enemy.radius) {
          enemySlowMap[enemy.id] = Math.max(
            enemySlowMap[enemy.id] ?? 0,
            aura.enemySlowRatio,
          );
        }
      }
    }

    let acc = aura.tickAccumulator + dtSeconds;
    let pulseCount = aura.pulseCount;
    let pulseFlashSeconds = Math.max(0, aura.pulseFlashSeconds - dtSeconds);
    let recentTargets = pulseFlashSeconds > 0 ? aura.recentTargets : [];

    if (acc >= aura.tickIntervalSeconds) {
      acc -= aura.tickIntervalSeconds;
      const rampMult =
        aura.rampPerTick > 0
          ? Math.min(aura.maxRampMultiplier, 1 + pulseCount * aura.rampPerTick)
          : 1;
      pulseCount += 1;
      pulseFlashSeconds = Math.min(0.45, aura.tickIntervalSeconds * 0.65);
      recentTargets = [];

      if (aura.playerHealPerTick > 0) {
        playerHealAmount += aura.playerHealPerTick;
      }
      if (aura.playerBarrierPerTick > 0) {
        playerBarrierGain += aura.playerBarrierPerTick;
      }
      if (aura.allyBuff) {
        allyBuffsToApply.push(aura.allyBuff);
      }
      if (
        aura.damageScalePerTick > 0 ||
        aura.enemyStatuses.length > 0 ||
        Math.abs(aura.knockbackPerTick) > 0
      ) {
        const inRange = enemies
          .map((enemy) => ({
            dist: Math.hypot(
              enemy.position.x - playerPos.x,
              enemy.position.y - playerPos.y,
            ),
            enemy,
          }))
          .filter(({ dist, enemy }) => dist <= aura.radius + enemy.radius)
          .sort((a, b) => a.dist - b.dist);
        const selected = aura.maxTargetsPerTick
          ? inRange.slice(0, aura.maxTargetsPerTick)
          : inRange;

        for (const { dist, enemy } of selected) {
          const proximityRatio =
            aura.proximityDamageScaleMax > 1
              ? 1 +
                (aura.proximityDamageScaleMax - 1) *
                  Math.max(0, 1 - dist / Math.max(0.1, aura.radius))
              : 1;
          recentTargets.push({ ...enemy.position });
          enemyHits.push({
            auraColor: aura.color,
            auraId: aura.id,
            damageScale: aura.damageScalePerTick * rampMult * proximityRatio,
            enemyId: enemy.id,
            knockbackDist: aura.knockbackPerTick,
            lifeDrainRatio: aura.lifeDrainRatio,
            statuses: aura.enemyStatuses,
          });
        }
      }
    }

    nextAuras.push({
      ...aura,
      pulseCount,
      pulseFlashSeconds,
      recentTargets,
      remainingSeconds: remaining,
      tickAccumulator: acc,
    });
  }

  return {
    allyBuffsToApply,
    cooldownHasteBonus: Math.min(1.5, cooldownHasteBonus),
    destroyProjectilesRadius,
    enemyHits,
    enemySlowMap,
    nextAuras,
    playerBarrierGain,
    playerHealAmount,
  };
}
