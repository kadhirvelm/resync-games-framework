import type { VisualSetDefinition } from "@resync-game-framework/api";
import type { AffinityPath } from "../data/regionContent";
import { findNearestEntity, normalizeDir } from "./combatUtils";
import type { MeleeStatusApplication } from "./meleeSkills";
import {
  findFirstWallHit,
  findSweptHitsOrdered,
  type WallSegment,
} from "./powerLab/projectiles/sweptCollision";
import {
  createExtendedProjectileState,
  createPayloadBudget,
  type DelayedExplosionEvent,
  type ExtendedProjectileBehavior,
  type ExtendedProjectileState,
  evaluateConvergingAngle,
  type PayloadActivation,
  type PayloadBudget,
  resolveProjectilePayloadsWithDiagnostics,
  type SatelliteHitEvent,
  stepExtendedProjectileState,
  type TrailEmission,
} from "./projectileBehaviors";
import type { GridBounds, GridPoint } from "./wandererSimulation";

/** Supported multi-shot spawn layouts (modeled after Magicraft Volley / Multi-Shot / Over Scatter). */
export type MultiShotPattern = "burst" | "cone" | "parallel" | "ring";

/** Supported ranged weapon archetypes. */
export type RangedWeaponKind =
  | "arcane-bolt"
  | "bow"
  | "chakram"
  | "crossbow"
  | "grenade-launcher"
  | "hand-cannon"
  | "machine-gun"
  | "pistol"
  | "repeater-crossbow"
  | "shotgun"
  | "skull-cannon"
  | "sniper-rifle"
  | "throwing-cards"
  | "torches";

/** Ranged weapon blueprint defining projectile silhouette, cadence, flight traits, and signature feel. */
export interface RangedWeaponDefinition {
  color: string;
  /** Optional fire-cadence multiplier (`< 1` fires faster, `> 1` fires slower). */
  cooldownMultiplier?: number;
  critChanceBonus: number;
  critMultiplierBonus?: number;
  damageMultiplier: number;
  defaultBoomerang?: BoomerangConfig;
  defaultCharge?: ChargeConfig;
  defaultExtendedBehaviors?: readonly ExtendedProjectileBehavior[];
  defaultHoming?: HomingConfig;
  defaultMultiShot?: MultiShotConfig;
  defaultPierceBonus?: number;
  defaultStatusEffect?: MeleeStatusApplication;
  description: string;
  hint: string;
  id: RangedWeaponKind;
  knockbackMultiplier: number;
  label: string;
  radiusMultiplier: number;
  rangeMultiplier: number;
  /** Backward kickback push distance (in world units) applied to the shooter on fire. */
  recoilDistance: number;
  signatureLabel: string;
  speedMultiplier: number;
  weaponClass?: "classic" | "firearm";
}

/** Composable modifier applied to a base ranged attack spec. */
export type ProjectileModifier =
  | {
      /** Multiplier applied to max travel distance (`1.5` = +50% range). */
      kind: "range";
      multiplier: number;
    }
  | {
      /** Multiplier applied to flight speed (`1.4` = +40% speed). */
      kind: "speed";
      multiplier: number;
    }
  | {
      /** Enables hold-to-charge scaling on damage, speed, range, size, and pierce. */
      bonusPierceAtFull?: number;
      damageMultiplierMax?: number;
      kind: "charge";
      maxChargeSeconds?: number;
      minChargeSeconds?: number;
      radiusMultiplierMax?: number;
      rangeMultiplierMax?: number;
      speedMultiplierMax?: number;
    }
  | {
      /** Number of extra enemies a projectile passes through (`Infinity` = pierce all). */
      bonusTargets: number;
      kind: "pierce";
    }
  | {
      /** Travels outward to maxRange, then tracks back to the player. */
      kind: "boomerang";
      resetHitsOnReturn?: boolean;
      returnCatchRadius?: number;
      returnSpeedMultiplier?: number;
    }
  | {
      /** Steers smoothly toward the nearest living enemy inside `acquireRadius`. */
      acquireRadius?: number;
      kind: "homing";
      turnRateRadPerSec?: number;
    }
  | {
      /** Adds extra projectiles arranged in a cone, parallel lanes, ring, or staggered burst. */
      count: number;
      kind: "multi-shot";
      pattern: MultiShotPattern;
      spreadRad?: number;
      staggerSeconds?: number;
    }
  | {
      /** Revolves around the live player position for `durationSeconds`. */
      angularSpeedRadPerSec?: number;
      durationSeconds?: number;
      hitCooldownSeconds?: number;
      kind: "orbit";
      radius?: number;
    }
  | {
      /** Ricochets to the nearest unhit enemy within `bounceRadius` up to `maxBounces` times. */
      bounceRadius?: number;
      damageFalloff?: number;
      kind: "chain";
      maxBounces: number;
    }
  | {
      /** Splits into `splitCount` smaller child shards fanning out upon hitting an enemy. */
      damageMultiplier?: number;
      kind: "split";
      splitCount: number;
      splitRangeMultiplier?: number;
      splitSpreadRad?: number;
    }
  | {
      /** Allows recasting within `recallWindowSeconds` to yank active projectiles back like a boomerang. */
      kind: "recall";
      recallWindowSeconds?: number;
      resetHitsOnRecall?: boolean;
      returnCatchRadius?: number;
      returnDamageMultiplier?: number;
      returnSpeedMultiplier?: number;
    }
  | {
      /** Attaches an ongoing status effect (burn, chill, bleed, stun, poison, confusion) on hit. */
      effect: MeleeStatusApplication;
      kind: "status";
    }
  | {
      /** Selects a base ranged weapon archetype (silhouette, cadence, pierce/flight, and feel). */
      kind: "weapon";
      weaponKind: RangedWeaponKind;
    };

/** Hold-to-charge tuning attached to a resolved ranged attack spec. */
export interface ChargeConfig {
  bonusPierceAtFull: number;
  damageMultiplierMax: number;
  maxChargeSeconds: number;
  minChargeSeconds: number;
  radiusMultiplierMax: number;
  rangeMultiplierMax: number;
  speedMultiplierMax: number;
}

/** Boomerang trajectory configuration. */
export interface BoomerangConfig {
  resetHitsOnReturn: boolean;
  returnCatchRadius: number;
  returnSpeedMultiplier: number;
}

/** Homing steering configuration (bounded angular velocity, like Magicraft's Automatic Navigate). */
export interface HomingConfig {
  acquireRadius: number;
  turnRateRadPerSec: number;
}

/** Multi-shot launch pattern configuration. */
export interface MultiShotConfig {
  count: number;
  pattern: MultiShotPattern;
  spreadRad: number;
  staggerSeconds: number;
}

/** Orbit trajectory configuration revolving around the live caster position. */
export interface OrbitConfig {
  angularSpeedRadPerSec: number;
  durationSeconds: number;
  hitCooldownSeconds: number;
  radius: number;
}

/** Chain/ricochet configuration bouncing between nearby unhit enemies. */
export interface ChainConfig {
  bounceRadius: number;
  /** Multiplier per bounce (`0.85` = 15% falloff per hop). */
  damageFalloff: number;
  maxBounces: number;
}

/** Split-on-hit configuration spawning child shards on first enemy impact. */
export interface SplitConfig {
  damageMultiplier: number;
  splitCount: number;
  splitRangeMultiplier: number;
  splitSpreadRad: number;
}

/** Recast-to-recall configuration pulling active shots back toward the player. */
export interface RecallConfig {
  recallWindowSeconds: number;
  resetHitsOnRecall: boolean;
  returnCatchRadius: number;
  returnDamageMultiplier: number;
  returnSpeedMultiplier: number;
}

/** Fully resolved ranged attack blueprint after applying all modifiers. */
export interface RangedAttackSpec {
  affinity: AffinityPath | null;
  boomerang: BoomerangConfig | null;
  chain: ChainConfig | null;
  charge: ChargeConfig | null;
  color: string;
  cooldownSeconds: number;
  critChanceBonus?: number;
  critMultiplierBonus?: number;
  damage: number;
  extendedBehaviors?: readonly ExtendedProjectileBehavior[];
  homing: HomingConfig | null;
  knockbackMultiplier?: number;
  manaCost: number;
  maxRange: number;
  multiShot: MultiShotConfig;
  orbit: OrbitConfig | null;
  pierceCount: number;
  radius: number;
  recall: RecallConfig | null;
  speed: number;
  split: SplitConfig | null;
  statusEffects?: readonly MeleeStatusApplication[];
  weaponKind?: RangedWeaponKind;
}

/** Flight phase for a live player projectile. */
export type PlayerProjectilePhase = "orbit" | "outbound" | "returning";

/** Contagious blue-fire curse payload attached to bursts and evolution projectiles. */
export interface BluefireCurseConfig {
  damagePerSecond: number;
  generations: number;
  maxSkulls: number;
  seconds: number;
  skullBoltDamage: number;
  skullLifetimeSeconds: number;
  spreadRadius: number;
}

/** Live player-thrown projectile active in the world simulation. */
export interface PlayerProjectile {
  affinity: AffinityPath | null;
  angle: number;
  baseSpeed: number;
  /** Optional contagious blue-fire curse applied on hit. */
  bluefireCurse?: BluefireCurseConfig;
  /** Per-boulder cooldowns (seconds) preventing billiard re-collision jitter. */
  billiardHitCooldowns?: Record<string, number>;
  /** Launch speed when this boulder is struck like a billiard ball. */
  billiardLaunchSpeed?: number;
  /** Shared ID for boulders erupted in the same radial burst so siblings don't collide on launch. */
  boulderCastId?: string;
  /** Smooth rolling ground friction per second for momentum-driven boulders. */
  boulderFriction?: number;
  /** Accumulated visual spin angle (radians) tied directly to rolling speed. */
  boulderSpinAngle?: number;
  boomerang: BoomerangConfig | null;
  castId?: string;
  centerPosition?: GridPoint;
  chain: ChainConfig | null;
  chainRemaining: number;
  chargeRatio: number;
  color: string;
  /** Optional authored content definition identifier bound to this projectile. */
  contentDefId?: string;
  damage: number;
  depth?: number;
  distanceTraveled: number;
  elapsedSeconds: number;
  /** Brief ground pop-up emergence phase before launching outward. */
  eruptDurationSeconds?: number;
  /** Optional hand-drawn evolution VFX sprite slot rendered on delayed/sticky detonation. */
  explosionVisualSlot?: string;
  extendedBehaviors?: readonly ExtendedProjectileBehavior[];
  extendedState?: ExtendedProjectileState;
  hitCooldowns: Record<string, number>;
  hitEnemyIds: string[];
  homing: HomingConfig | null;
  /** Optional safe icon URL for HUD previews. */
  iconUrl?: string;
  id: string;
  /** True while an `orbit-seeker` projectile has no target in range and is orbiting the player awaiting prey. */
  isOrbitWaiting?: boolean;
  isSplitChild: boolean;
  /** Parked boulder waiting on the ground to be launched by another boulder. */
  isStationaryBoulder?: boolean;
  knockbackMultiplier?: number;
  lateralOffset?: GridPoint;
  maxLifetimeSeconds: number;
  maxRange: number;
  orbit: OrbitConfig | null;
  orbitAngle: number;
  originEntityKind?: "companion" | "player";
  ownerActorId?: string;
  phase: PlayerProjectilePhase;
  pierceRemaining: number;
  position: GridPoint;
  radius: number;
  recall: RecallConfig | null;
  /** Seconds this boulder rests as a solid barrier after reaching max range. */
  restAsBarrierSeconds?: number;
  speed: number;
  split: SplitConfig | null;
  statusEffects?: readonly MeleeStatusApplication[];
  trail: GridPoint[];
  velocity: GridPoint;
  /** Optional renderer-neutral visual set overriding procedural projectile art. */
  visualSet?: VisualSetDefinition;
  /** Optional hand-drawn evolution VFX sprite slot for this projectile. */
  visualSlot?: string;
  weaponKind?: RangedWeaponKind;
}

/** Queued delayed shot produced by a `"burst"` multi-shot pattern. */
export interface PendingProjectileSpawn {
  aimDir: GridPoint;
  castId?: string;
  chargeRatio: number;
  delaySeconds: number;
  depth?: number;
  extendedBehaviors?: readonly ExtendedProjectileBehavior[];
  id: string;
  lateralOffset?: number;
  orbitPhaseOffset: number;
  originEntityKind?: "companion" | "player";
  ownerActorId?: string;
  spec: RangedAttackSpec;
}

/** Lightweight enemy target shape required for steering and hit detection. */
export interface ProjectileTarget {
  id: string;
  position: GridPoint;
  radius: number;
}

/** Hit event emitted by `stepPlayerProjectiles` for the gameplay loop to resolve damage. */
export interface ProjectileHit {
  affinity: AffinityPath | null;
  /** Optional contagious blue-fire curse carried by the projectile. */
  bluefireCurse?: BluefireCurseConfig;
  castId?: string;
  damage: number;
  enemyId: string;
  hitPoint?: GridPoint;
  knockbackDir: GridPoint;
  knockbackDist: number;
  originEntityKind?: "companion" | "player";
  ownerActorId?: string;
  projectileId: string;
  sourceKind?: "projectile" | "satellite";
  statusEffects?: readonly MeleeStatusApplication[];
}

/** Periodic AoE tick emitted by a lingering projectile at max range. */
export interface LingerTickEvent {
  castId?: string;
  damage: number;
  originEntityKind?: "companion" | "player";
  ownerActorId?: string;
  position: GridPoint;
  projectileId: string;
  radius: number;
}

/** Optional lineage and extended-behavior configuration passed when spawning shots. */
export interface SpawnRangedOptions {
  castId?: string;
  depth?: number;
  extendedBehaviors?: readonly ExtendedProjectileBehavior[];
  originEntityKind?: "companion" | "player";
  ownerActorId?: string;
  payloadBudget?: PayloadBudget;
}

/** Optional world/budget context passed when stepping projectiles. */
export interface StepPlayerProjectilesOptions {
  bounds?: GridBounds;
  enemyProjectiles?: readonly {
    id: string;
    position: GridPoint;
    radius?: number;
  }[];
  payloadBudget?: PayloadBudget;
  /** Optional world-wall resolver (without parked boulder barriers) for bouncing boulders off interior walls, pillars, and gates. */
  resolveWallCollision?: (point: GridPoint) => GridPoint;
  satelliteHitCooldownSeconds?: number;
  walls?: readonly WallSegment[];
}

/** Active hold-to-charge state managed by the input layer. */
export interface RangedChargeState {
  active: boolean;
  aimDir: GridPoint;
  elapsedSeconds: number;
  maxChargeSeconds: number;
  minChargeSeconds: number;
}

/** Computed per-shot offset emitted by `computeMultiShotOffsets`. */
export interface ShotSpawnOffset {
  angle: number;
  delaySeconds: number;
  lateralOffset: number;
  orbitPhaseOffset: number;
}

const MAX_MULTI_SHOT_COUNT = 12;
const MAX_SPEED_MULTIPLIER = 4;
const MAX_RANGE_MULTIPLIER = 4;
const MAX_TRAIL_POINTS = 6;

/** Canonical catalog of ranged weapon archetypes composable with flight, patterns & statuses. */
export const RANGED_WEAPON_CATALOG: Record<
  RangedWeaponKind,
  RangedWeaponDefinition
> = {
  "arcane-bolt": {
    color: "#3b82f6",
    critChanceBonus: 0,
    damageMultiplier: 1.0,
    description: "Balanced magic bolt with clean flight and steady tempo.",
    hint: "Balanced · magic bolt",
    id: "arcane-bolt",
    knockbackMultiplier: 1.0,
    label: "Wand",
    radiusMultiplier: 1.0,
    rangeMultiplier: 1.0,
    recoilDistance: 0.1,
    signatureLabel: "Steady Bolt: balanced speed, hit size, and charge scaling",
    speedMultiplier: 1.0,
  },
  bow: {
    color: "#10b981",
    critChanceBonus: 0.18,
    critMultiplierBonus: 0.3,
    damageMultiplier: 1.24,
    defaultPierceBonus: 1,
    description:
      "Fast long-range bow whose arrows pierce one extra target and crit often.",
    hint: "Long range · pierces + crits",
    id: "bow",
    knockbackMultiplier: 1.15,
    label: "Bow",
    radiusMultiplier: 0.92,
    rangeMultiplier: 1.42,
    recoilDistance: 0.14,
    signatureLabel:
      "Piercing Shot: +1 pierce, +42% range, +38% speed & +18% crit",
    speedMultiplier: 1.38,
  },
  chakram: {
    color: "#f59e0b",
    critChanceBonus: 0.12,
    damageMultiplier: 0.92,
    defaultBoomerang: {
      resetHitsOnReturn: true,
      returnCatchRadius: 0.78,
      returnSpeedMultiplier: 1.22,
    },
    defaultPierceBonus: 3,
    description:
      "Spinning disc that slices through crowds and boomerangs back to hit again.",
    hint: "Piercing disc · returns",
    id: "chakram",
    knockbackMultiplier: 0.75,
    label: "Chakram",
    radiusMultiplier: 1.42,
    rangeMultiplier: 1.05,
    recoilDistance: 0.11,
    signatureLabel:
      "Return Pass: pierces up to 4 targets & boomerangs back to hit again",
    speedMultiplier: 1.12,
  },
  crossbow: {
    color: "#f97316",
    critChanceBonus: 0.2,
    critMultiplierBonus: 0.45,
    damageMultiplier: 1.65,
    defaultPierceBonus: 1,
    description:
      "Heavy crossbow firing a fast, hard-hitting bolt with pierce and strong knockback.",
    hint: "Heavy bolt · pierces & shoves",
    id: "crossbow",
    knockbackMultiplier: 2.1,
    label: "Crossbow",
    radiusMultiplier: 1.15,
    rangeMultiplier: 1.28,
    recoilDistance: 0.24,
    signatureLabel:
      "Heavy Bolt: +65% damage, fast flight, +1 pierce & 2.1× knockback",
    speedMultiplier: 1.55,
  },
  "grenade-launcher": {
    color: "#ea580c",
    cooldownMultiplier: 1.45,
    critChanceBonus: 0.08,
    damageMultiplier: 1.35,
    defaultExtendedBehaviors: [
      {
        damageMultiplier: 0.85,
        delaySeconds: 0.12,
        kind: "delayed-explosion",
        radius: 2.35,
      },
    ],
    defaultStatusEffect: {
      durationSeconds: 2.5,
      kind: "chill",
      magnitude: 0.45,
    },
    description:
      "Lobbed explosive shell that detonates in a wide blast zone and slows caught enemies.",
    hint: "Explosive shell · wide blast & slow",
    id: "grenade-launcher",
    knockbackMultiplier: 1.7,
    label: "Grenade Launcher",
    radiusMultiplier: 1.38,
    rangeMultiplier: 1.02,
    recoilDistance: 0.42,
    signatureLabel:
      "Dirty Gunpowder: detonates in a 2.35m blast radius & slows targets",
    speedMultiplier: 0.94,
    weaponClass: "firearm",
  },
  "hand-cannon": {
    color: "#f97316",
    cooldownMultiplier: 1.32,
    critChanceBonus: 0.24,
    critMultiplierBonus: 0.5,
    damageMultiplier: 1.72,
    defaultPierceBonus: 1,
    defaultStatusEffect: {
      durationSeconds: 2.4,
      kind: "burn",
      magnitude: 6,
    },
    description:
      "Heavy-caliber blazing revolver slug with massive knockback, piercing punch, and burn.",
    hint: "Heavy slug · huge knockback & burn",
    id: "hand-cannon",
    knockbackMultiplier: 2.35,
    label: "Hand Cannon",
    radiusMultiplier: 1.22,
    rangeMultiplier: 0.92,
    recoilDistance: 0.54,
    signatureLabel:
      "Blazing Slug: +72% damage, 2.35× knockback, +1 pierce & applies burn",
    speedMultiplier: 1.48,
    weaponClass: "firearm",
  },
  "machine-gun": {
    color: "#f59e0b",
    cooldownMultiplier: 0.82,
    critChanceBonus: 0.06,
    damageMultiplier: 0.34,
    defaultMultiShot: {
      count: 5,
      pattern: "burst",
      spreadRad: 0.14,
      staggerSeconds: 0.048,
    },
    description:
      "Sustained rapid-fire automatic gun unleashing a tight 5-round suppression stream.",
    hint: "Rapid 5-round auto stream",
    id: "machine-gun",
    knockbackMultiplier: 0.35,
    label: "Machine Gun",
    radiusMultiplier: 0.64,
    rangeMultiplier: 1.05,
    recoilDistance: 0.18,
    signatureLabel:
      "Suppression Barrage: fires 5 rapid automatic rounds per trigger pull",
    speedMultiplier: 1.5,
    weaponClass: "firearm",
  },
  pistol: {
    color: "#eab308",
    cooldownMultiplier: 0.65,
    critChanceBonus: 0.22,
    critMultiplierBonus: 0.3,
    damageMultiplier: 0.96,
    description:
      "Nimble, fast-drawing sidearm with crisp bullet velocity, snappy cooldown, and sharp crits.",
    hint: "Fast sidearm · snappy & high crit",
    id: "pistol",
    knockbackMultiplier: 0.75,
    label: "Pistol",
    radiusMultiplier: 0.72,
    rangeMultiplier: 1.1,
    recoilDistance: 0.28,
    signatureLabel:
      "Quick Draw: 35% faster cadence, +58% bullet speed & +22% crit chance",
    speedMultiplier: 1.58,
    weaponClass: "firearm",
  },
  "repeater-crossbow": {
    color: "#fb923c",
    critChanceBonus: 0.1,
    damageMultiplier: 0.56,
    defaultMultiShot: {
      count: 3,
      pattern: "burst",
      spreadRad: 0.18,
      staggerSeconds: 0.065,
    },
    description:
      "Rapid-fire crossbow that shoots a quick 3-bolt burst per attack.",
    hint: "Rapid 3-bolt burst",
    id: "repeater-crossbow",
    knockbackMultiplier: 0.65,
    label: "Repeater",
    radiusMultiplier: 0.86,
    rangeMultiplier: 1.12,
    recoilDistance: 0.16,
    signatureLabel: "Quick Volley: fires 3 staggered bolts per cast",
    speedMultiplier: 1.32,
  },
  shotgun: {
    color: "#fb923c",
    cooldownMultiplier: 1.28,
    critChanceBonus: 0.1,
    critMultiplierBonus: 0.2,
    damageMultiplier: 0.48,
    defaultMultiShot: {
      count: 5,
      pattern: "cone",
      spreadRad: 0.56,
      staggerSeconds: 0.02,
    },
    description:
      "Close-quarters scattergun firing a wide 5-pellet buckshot blast with heavy knockback.",
    hint: "Close range · 5-pellet blast",
    id: "shotgun",
    knockbackMultiplier: 1.85,
    label: "Shotgun",
    radiusMultiplier: 0.72,
    rangeMultiplier: 0.68,
    recoilDistance: 0.5,
    signatureLabel:
      "Buckshot Blast: 5-pellet cone at close range with 1.85× knockback",
    speedMultiplier: 1.38,
    weaponClass: "firearm",
  },
  "skull-cannon": {
    color: "#e11d48",
    critChanceBonus: 0.08,
    damageMultiplier: 1.45,
    defaultExtendedBehaviors: [
      {
        damageMultiplier: 0.65,
        delaySeconds: 0.08,
        kind: "delayed-explosion",
        radius: 1.85,
      },
    ],
    defaultStatusEffect: {
      durationSeconds: 2.5,
      kind: "burn",
      magnitude: 6,
    },
    description:
      "Heavy flaming skull that explodes in a small area on hit and applies burn.",
    hint: "Heavy · explodes & burns",
    id: "skull-cannon",
    knockbackMultiplier: 1.65,
    label: "Fire Skull",
    radiusMultiplier: 1.6,
    rangeMultiplier: 0.96,
    recoilDistance: 0.36,
    signatureLabel: "Blast Hit: explodes in a 1.85m area & burns hit targets",
    speedMultiplier: 0.86,
  },
  "sniper-rifle": {
    color: "#38bdf8",
    cooldownMultiplier: 1.65,
    critChanceBonus: 0.32,
    critMultiplierBonus: 0.65,
    damageMultiplier: 2.05,
    defaultCharge: {
      bonusPierceAtFull: 2,
      damageMultiplierMax: 2.8,
      maxChargeSeconds: 1.0,
      minChargeSeconds: 0.16,
      radiusMultiplierMax: 1.25,
      rangeMultiplierMax: 1.5,
      speedMultiplierMax: 1.35,
    },
    defaultPierceBonus: 3,
    defaultStatusEffect: {
      durationSeconds: 0.8,
      kind: "stun",
      magnitude: 1,
    },
    description:
      "Long-range high-velocity rifle firing a penetrating round that stuns and scales hard with charge.",
    hint: "Extreme range · pierces & stuns",
    id: "sniper-rifle",
    knockbackMultiplier: 1.45,
    label: "Sniper Rifle",
    radiusMultiplier: 0.78,
    rangeMultiplier: 1.85,
    recoilDistance: 0.6,
    signatureLabel:
      "Precision Shot: +3 pierce, +85% range, +32% crit, stun & 2.8× full-charge shot",
    speedMultiplier: 2.25,
    weaponClass: "firearm",
  },
  "throwing-cards": {
    color: "#ec4899",
    critChanceBonus: 0.22,
    critMultiplierBonus: 0.25,
    damageMultiplier: 0.62,
    defaultMultiShot: {
      count: 3,
      pattern: "cone",
      spreadRad: 0.34,
      staggerSeconds: 0.06,
    },
    description:
      "Fast throwing cards fanned out in a tight 3-card cone with high crit chance.",
    hint: "Fast 3-card fan",
    id: "throwing-cards",
    knockbackMultiplier: 0.55,
    label: "Throwing Cards",
    radiusMultiplier: 0.9,
    rangeMultiplier: 1.05,
    recoilDistance: 0.08,
    signatureLabel:
      "Card Fan: throws 3 cards in a tight cone with +22% crit chance",
    speedMultiplier: 1.28,
  },
  torches: {
    color: "#a855f7",
    critChanceBonus: 0.08,
    damageMultiplier: 0.68,
    defaultHoming: {
      acquireRadius: 6.5,
      turnRateRadPerSec: 3.2,
    },
    defaultMultiShot: {
      count: 2,
      pattern: "parallel",
      spreadRad: 0.28,
      staggerSeconds: 0.06,
    },
    defaultStatusEffect: {
      durationSeconds: 3.0,
      kind: "burn",
      magnitude: 5,
    },
    description:
      "Twin fire bolts that gently steer toward nearby foes and apply burn.",
    hint: "Twin seeking flames",
    id: "torches",
    knockbackMultiplier: 0.5,
    label: "Torches",
    radiusMultiplier: 1.08,
    rangeMultiplier: 1.02,
    recoilDistance: 0.12,
    signatureLabel:
      "Seeking Flames: twin parallel flames steer toward foes & apply burn",
    speedMultiplier: 0.92,
  },
};

/** Ordered list of ranged weapons shown in the Power Builder Ranged selector. */
export const RANGED_WEAPON_ORDER: readonly RangedWeaponKind[] = [
  "arcane-bolt",
  "bow",
  "crossbow",
  "repeater-crossbow",
  "chakram",
  "throwing-cards",
  "skull-cannon",
  "torches",
  "pistol",
  "machine-gun",
  "shotgun",
  "hand-cannon",
  "sniper-rifle",
  "grenade-launcher",
];

/** Baseline ranged bolt spec (supports hold-to-charge out of the box). */
export const BASE_RANGED_ATTACK_SPEC: RangedAttackSpec = {
  affinity: null,
  boomerang: null,
  chain: null,
  charge: {
    bonusPierceAtFull: 1,
    damageMultiplierMax: 2.25,
    maxChargeSeconds: 0.75,
    minChargeSeconds: 0.14,
    radiusMultiplierMax: 1.55,
    rangeMultiplierMax: 1.45,
    speedMultiplierMax: 1.35,
  },
  color: "#3b82f6",
  cooldownSeconds: 0.34,
  critChanceBonus: 0,
  critMultiplierBonus: 0,
  damage: 14,
  homing: null,
  knockbackMultiplier: 1,
  manaCost: 0,
  maxRange: 7.5,
  multiShot: {
    count: 1,
    pattern: "cone",
    spreadRad: 0.32,
    staggerSeconds: 0.09,
  },
  orbit: null,
  pierceCount: 0,
  radius: 0.26,
  recall: null,
  speed: 9.5,
  split: null,
  weaponKind: "arcane-bolt",
};

/** Reusable modifier presets modeled after Magicraft / Echoes of Mystralia runes. */
export const RANGED_MODIFIER_PRESETS = {
  boomerang: {
    kind: "boomerang",
    resetHitsOnReturn: true,
    returnCatchRadius: 0.75,
    returnSpeedMultiplier: 1.15,
  },
  chainLightning: {
    bounceRadius: 5.5,
    damageFalloff: 0.85,
    kind: "chain",
    maxBounces: 3,
  },
  coneTriple: {
    count: 3,
    kind: "multi-shot",
    pattern: "cone",
    spreadRad: 0.52,
  },
  farRange: {
    kind: "range",
    multiplier: 1.55,
  },
  fastBolt: {
    kind: "speed",
    multiplier: 1.45,
  },
  homing: {
    acquireRadius: 8,
    kind: "homing",
    turnRateRadPerSec: 4.8,
  },
  orbitGuard: {
    angularSpeedRadPerSec: 3.4,
    durationSeconds: 4.5,
    hitCooldownSeconds: 0.45,
    kind: "orbit",
    radius: 2.1,
  },
  pierceTwo: {
    bonusTargets: 2,
    kind: "pierce",
  },
  recallBlade: {
    kind: "recall",
    recallWindowSeconds: 1.6,
    resetHitsOnRecall: true,
    returnCatchRadius: 0.8,
    returnDamageMultiplier: 1.25,
    returnSpeedMultiplier: 1.35,
  },
  ringBurst: {
    count: 6,
    kind: "multi-shot",
    pattern: "ring",
    spreadRad: Math.PI * 2,
  },
  splitShards: {
    damageMultiplier: 0.55,
    kind: "split",
    splitCount: 3,
    splitRangeMultiplier: 0.55,
    splitSpreadRad: 1.1,
  },
  staggeredBurst: {
    count: 3,
    kind: "multi-shot",
    pattern: "burst",
    staggerSeconds: 0.1,
  },
} satisfies Record<string, ProjectileModifier>;

/** Canonical ranged preset keys pulled directly from `RANGED_MODIFIER_PRESETS`. */
export type RangedPresetKey = keyof typeof RANGED_MODIFIER_PRESETS;

/** Friendly display metadata for ranged projectile modifiers. */
export const RANGED_PRESET_LABELS: Record<
  RangedPresetKey,
  { hint: string; label: string }
> = {
  boomerang: { hint: "Flies out & returns", label: "Boomerang" },
  chainLightning: { hint: "Bounces between foes", label: "Chain" },
  coneTriple: { hint: "3-shot fan cone", label: "Cone ×3" },
  farRange: { hint: "+55% travel distance", label: "Far Range" },
  fastBolt: { hint: "+45% flight speed", label: "Fast Bolt" },
  homing: { hint: "Steers toward enemies", label: "Homing" },
  orbitGuard: { hint: "Orbits around player", label: "Orbit" },
  pierceTwo: { hint: "Pierces +2 targets", label: "Pierce +2" },
  recallBlade: { hint: "Recast pulls back", label: "Recall" },
  ringBurst: { hint: "6-shot 360° ring", label: "Ring ×6" },
  splitShards: { hint: "Splits on hit", label: "Split" },
  staggeredBurst: { hint: "Sequential 3-shot", label: "Burst ×3" },
};

/**
 * Wraps an angular delta into `[-PI, PI]`.
 */
function wrapAngleDelta(delta: number): number {
  let diff = delta;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/**
 * Applies a list of composable projectile modifiers onto a base ranged attack spec.
 * Later modifiers stack cleanly (multipliers multiply, pierce adds, trajectory flags merge).
 * @param base - Starting ranged attack blueprint
 * @param modifiers - Ordered list of modifiers to fold in
 * @returns Fully resolved ranged attack spec
 */
export function composeRangedSpec(
  base: RangedAttackSpec,
  modifiers: readonly ProjectileModifier[],
): RangedAttackSpec {
  let speedMult = 1;
  let rangeMult = 1;
  let damageMult = 1;
  let radiusMult = 1;
  let cooldownMult = 1;
  let color = base.color;
  let weaponKind: RangedWeaponKind = base.weaponKind ?? "arcane-bolt";
  let critChanceBonus = base.critChanceBonus ?? 0;
  let critMultiplierBonus = base.critMultiplierBonus ?? 0;
  let knockbackMultiplier = base.knockbackMultiplier ?? 1;
  let pierceCount = base.pierceCount;
  let charge = base.charge ? { ...base.charge } : null;
  let boomerang = base.boomerang ? { ...base.boomerang } : null;
  let chain = base.chain ? { ...base.chain } : null;
  let homing = base.homing ? { ...base.homing } : null;
  let orbit = base.orbit ? { ...base.orbit } : null;
  let recall = base.recall ? { ...base.recall } : null;
  let split = base.split ? { ...base.split } : null;
  const extendedBehaviors: ExtendedProjectileBehavior[] = [
    ...(base.extendedBehaviors ?? []),
  ];
  const statusEffects: MeleeStatusApplication[] = (
    base.statusEffects ?? []
  ).map((s) => ({ ...s }));
  let multiShot = { ...base.multiShot };

  for (const mod of modifiers) {
    switch (mod.kind) {
      case "weapon": {
        const weapon = RANGED_WEAPON_CATALOG[mod.weaponKind];
        weaponKind = weapon.id;
        if (!base.affinity) {
          color = weapon.color;
        }
        damageMult *= weapon.damageMultiplier;
        speedMult = Math.min(
          MAX_SPEED_MULTIPLIER,
          speedMult * weapon.speedMultiplier,
        );
        rangeMult = Math.min(
          MAX_RANGE_MULTIPLIER,
          rangeMult * weapon.rangeMultiplier,
        );
        radiusMult *= weapon.radiusMultiplier;
        cooldownMult *= weapon.cooldownMultiplier ?? 1;
        critChanceBonus = Math.min(
          1,
          Math.max(0, critChanceBonus + weapon.critChanceBonus),
        );
        critMultiplierBonus += weapon.critMultiplierBonus ?? 0;
        knockbackMultiplier *= weapon.knockbackMultiplier;
        if (weapon.defaultPierceBonus) {
          pierceCount = Number.isFinite(pierceCount)
            ? pierceCount + weapon.defaultPierceBonus
            : Number.POSITIVE_INFINITY;
        }
        if (weapon.defaultCharge) {
          charge = { ...weapon.defaultCharge };
        }
        if (weapon.defaultBoomerang) {
          boomerang = { ...weapon.defaultBoomerang };
        }
        if (weapon.defaultHoming) {
          homing = { ...weapon.defaultHoming };
        }
        if (weapon.defaultMultiShot) {
          multiShot = { ...weapon.defaultMultiShot };
        }
        if (weapon.defaultExtendedBehaviors?.length) {
          for (const beh of weapon.defaultExtendedBehaviors) {
            if (!extendedBehaviors.some((b) => b.kind === beh.kind)) {
              extendedBehaviors.push({ ...beh });
            }
          }
        }
        if (weapon.defaultStatusEffect) {
          const existing = statusEffects.find(
            (s) => s.kind === weapon.defaultStatusEffect?.kind,
          );
          if (!existing) {
            statusEffects.push({ ...weapon.defaultStatusEffect });
          }
        }
        break;
      }
      case "range": {
        rangeMult = Math.min(
          MAX_RANGE_MULTIPLIER,
          rangeMult * Math.max(0.25, mod.multiplier),
        );
        break;
      }
      case "speed": {
        speedMult = Math.min(
          MAX_SPEED_MULTIPLIER,
          speedMult * Math.max(0.25, mod.multiplier),
        );
        break;
      }
      case "pierce": {
        if (
          !Number.isFinite(mod.bonusTargets) ||
          !Number.isFinite(pierceCount)
        ) {
          pierceCount = Number.POSITIVE_INFINITY;
        } else {
          pierceCount = Math.max(0, pierceCount + Math.floor(mod.bonusTargets));
        }
        break;
      }
      case "charge": {
        charge = {
          bonusPierceAtFull:
            mod.bonusPierceAtFull ?? charge?.bonusPierceAtFull ?? 1,
          damageMultiplierMax:
            mod.damageMultiplierMax ?? charge?.damageMultiplierMax ?? 2.25,
          maxChargeSeconds: Math.max(
            0.2,
            mod.maxChargeSeconds ?? charge?.maxChargeSeconds ?? 0.75,
          ),
          minChargeSeconds: Math.max(
            0.05,
            mod.minChargeSeconds ?? charge?.minChargeSeconds ?? 0.14,
          ),
          radiusMultiplierMax:
            mod.radiusMultiplierMax ?? charge?.radiusMultiplierMax ?? 1.55,
          rangeMultiplierMax:
            mod.rangeMultiplierMax ?? charge?.rangeMultiplierMax ?? 1.45,
          speedMultiplierMax:
            mod.speedMultiplierMax ?? charge?.speedMultiplierMax ?? 1.35,
        };
        break;
      }
      case "boomerang": {
        boomerang = {
          resetHitsOnReturn:
            mod.resetHitsOnReturn ?? boomerang?.resetHitsOnReturn ?? true,
          returnCatchRadius: Math.max(
            0.25,
            mod.returnCatchRadius ?? boomerang?.returnCatchRadius ?? 0.75,
          ),
          returnSpeedMultiplier: Math.max(
            0.5,
            mod.returnSpeedMultiplier ??
              boomerang?.returnSpeedMultiplier ??
              1.15,
          ),
        };
        break;
      }
      case "homing": {
        homing = {
          acquireRadius: Math.max(
            1,
            mod.acquireRadius ?? homing?.acquireRadius ?? 8,
          ),
          turnRateRadPerSec: Math.max(
            0.5,
            mod.turnRateRadPerSec ?? homing?.turnRateRadPerSec ?? 4.8,
          ),
        };
        break;
      }
      case "multi-shot": {
        multiShot = {
          count: Math.min(
            MAX_MULTI_SHOT_COUNT,
            Math.max(1, Math.floor(mod.count)),
          ),
          pattern: mod.pattern,
          spreadRad: mod.spreadRad ?? multiShot.spreadRad,
          staggerSeconds: Math.max(
            0.02,
            mod.staggerSeconds ?? multiShot.staggerSeconds,
          ),
        };
        break;
      }
      case "orbit": {
        orbit = {
          angularSpeedRadPerSec:
            mod.angularSpeedRadPerSec ?? orbit?.angularSpeedRadPerSec ?? 3.4,
          durationSeconds: Math.max(
            0.5,
            mod.durationSeconds ?? orbit?.durationSeconds ?? 4.5,
          ),
          hitCooldownSeconds: Math.max(
            0.1,
            mod.hitCooldownSeconds ?? orbit?.hitCooldownSeconds ?? 0.45,
          ),
          radius: Math.max(0.8, mod.radius ?? orbit?.radius ?? 2.1),
        };
        break;
      }
      case "chain": {
        chain = {
          bounceRadius: Math.max(
            1.5,
            mod.bounceRadius ?? chain?.bounceRadius ?? 5.5,
          ),
          damageFalloff: Math.min(
            1,
            Math.max(0.3, mod.damageFalloff ?? chain?.damageFalloff ?? 0.85),
          ),
          maxBounces: Math.min(
            8,
            Math.max(1, Math.floor((chain?.maxBounces ?? 0) + mod.maxBounces)),
          ),
        };
        break;
      }
      case "split": {
        split = {
          damageMultiplier: Math.min(
            1,
            Math.max(
              0.2,
              mod.damageMultiplier ?? split?.damageMultiplier ?? 0.55,
            ),
          ),
          splitCount: Math.min(6, Math.max(2, Math.floor(mod.splitCount))),
          splitRangeMultiplier: Math.min(
            1,
            Math.max(
              0.25,
              mod.splitRangeMultiplier ?? split?.splitRangeMultiplier ?? 0.55,
            ),
          ),
          splitSpreadRad: mod.splitSpreadRad ?? split?.splitSpreadRad ?? 1.1,
        };
        break;
      }
      case "recall": {
        recall = {
          recallWindowSeconds: Math.max(
            0.4,
            mod.recallWindowSeconds ?? recall?.recallWindowSeconds ?? 1.6,
          ),
          resetHitsOnRecall:
            mod.resetHitsOnRecall ?? recall?.resetHitsOnRecall ?? true,
          returnCatchRadius: Math.max(
            0.3,
            mod.returnCatchRadius ?? recall?.returnCatchRadius ?? 0.8,
          ),
          returnDamageMultiplier: Math.max(
            0.5,
            mod.returnDamageMultiplier ??
              recall?.returnDamageMultiplier ??
              1.25,
          ),
          returnSpeedMultiplier: Math.max(
            0.6,
            mod.returnSpeedMultiplier ?? recall?.returnSpeedMultiplier ?? 1.35,
          ),
        };
        break;
      }
      case "status": {
        const existing = statusEffects.find((s) => s.kind === mod.effect.kind);
        if (!existing) {
          statusEffects.push({ ...mod.effect });
        } else {
          existing.durationSeconds = Math.max(
            existing.durationSeconds,
            mod.effect.durationSeconds,
          );
          existing.magnitude = Math.max(
            existing.magnitude,
            mod.effect.magnitude,
          );
        }
        break;
      }
    }
  }

  if (orbit) {
    boomerang = null;
    homing = null;
    recall = null;
  }

  return {
    ...base,
    boomerang,
    chain,
    charge,
    color,
    cooldownSeconds: Math.max(
      0.14,
      Number((base.cooldownSeconds * cooldownMult).toFixed(3)),
    ),
    critChanceBonus,
    critMultiplierBonus,
    damage: Math.max(1, Math.round(base.damage * damageMult)),
    extendedBehaviors:
      extendedBehaviors.length > 0 ? extendedBehaviors : base.extendedBehaviors,
    homing,
    knockbackMultiplier,
    maxRange: base.maxRange * rangeMult,
    multiShot,
    orbit,
    pierceCount,
    radius: base.radius * radiusMult,
    recall,
    speed: base.speed * speedMult,
    split,
    statusEffects,
    weaponKind,
  };
}

/**
 * Starts a hold-to-charge state using the spec's charge configuration.
 * @param spec - Resolved ranged attack spec
 * @param aimDir - Initial aim direction
 * @returns Active charge state
 */
export function beginRangedCharge(
  spec: RangedAttackSpec,
  aimDir: GridPoint,
): RangedChargeState {
  return {
    active: true,
    aimDir: normalizeDir(aimDir),
    elapsedSeconds: 0,
    maxChargeSeconds: spec.charge?.maxChargeSeconds ?? 0.75,
    minChargeSeconds: spec.charge?.minChargeSeconds ?? 0.14,
  };
}

/**
 * Advances an active hold-to-charge timer and keeps aim direction fresh.
 * @param charge - Current charge state
 * @param dtSeconds - Elapsed frame time
 * @param aimDir - Latest aim direction
 * @returns Updated charge state
 */
export function advanceRangedCharge(
  charge: RangedChargeState,
  dtSeconds: number,
  aimDir: GridPoint,
): RangedChargeState {
  if (!charge.active) return charge;
  return {
    ...charge,
    aimDir: normalizeDir(aimDir),
    elapsedSeconds: Math.min(
      charge.maxChargeSeconds,
      charge.elapsedSeconds + Math.max(0, dtSeconds),
    ),
  };
}

/**
 * Converts a charge state into a normalized `[0, 1]` power ratio.
 * Quick taps below `minChargeSeconds` cleanly return `0`.
 * @param charge - Charge state at release
 * @returns Normalized charge power in `[0, 1]`
 */
export function getChargeRatio(charge: RangedChargeState): number {
  if (charge.elapsedSeconds < charge.minChargeSeconds) return 0;
  const span = Math.max(
    0.01,
    charge.maxChargeSeconds - charge.minChargeSeconds,
  );
  return Math.min(1, (charge.elapsedSeconds - charge.minChargeSeconds) / span);
}

/**
 * Scales a ranged attack spec by a normalized `chargeRatio` in `[0, 1]`.
 * @param spec - Base composed ranged attack spec
 * @param chargeRatio - Release charge ratio in `[0, 1]`
 * @returns Charge-scaled ranged attack spec
 */
export function applyChargeToSpec(
  spec: RangedAttackSpec,
  chargeRatio: number,
): RangedAttackSpec {
  const ratio = Math.min(1, Math.max(0, chargeRatio));
  if (!spec.charge || ratio <= 0) return spec;
  const cfg = spec.charge;
  const bonusPierce = ratio >= 0.99 ? cfg.bonusPierceAtFull : 0;
  const nextPierce = Number.isFinite(spec.pierceCount)
    ? spec.pierceCount + bonusPierce
    : Number.POSITIVE_INFINITY;

  return {
    ...spec,
    damage: Math.round(
      spec.damage * (1 + (cfg.damageMultiplierMax - 1) * ratio),
    ),
    maxRange: spec.maxRange * (1 + (cfg.rangeMultiplierMax - 1) * ratio),
    pierceCount: nextPierce,
    radius: spec.radius * (1 + (cfg.radiusMultiplierMax - 1) * ratio),
    speed: spec.speed * (1 + (cfg.speedMultiplierMax - 1) * ratio),
  };
}

/**
 * Computes per-shot angles, lateral lane offsets, stagger delays, and orbit phases
 * for all supported multi-shot patterns.
 * @param multiShot - Multi-shot configuration
 * @param aimAngle - Base world aim angle in radians
 * @returns Ordered spawn offset list of length `multiShot.count`
 */
export function computeMultiShotOffsets(
  multiShot: MultiShotConfig,
  aimAngle: number,
): ShotSpawnOffset[] {
  const count = Math.max(1, Math.floor(multiShot.count));
  if (count === 1) {
    return [
      {
        angle: aimAngle,
        delaySeconds: 0,
        lateralOffset: 0,
        orbitPhaseOffset: 0,
      },
    ];
  }

  const offsets: ShotSpawnOffset[] = [];
  for (let i = 0; i < count; i += 1) {
    const orbitPhaseOffset = (i * Math.PI * 2) / count;
    if (multiShot.pattern === "ring") {
      offsets.push({
        angle: aimAngle + orbitPhaseOffset,
        delaySeconds: 0,
        lateralOffset: 0,
        orbitPhaseOffset,
      });
      continue;
    }
    if (multiShot.pattern === "parallel") {
      const centered = i - (count - 1) / 2;
      offsets.push({
        angle: aimAngle,
        delaySeconds: 0,
        lateralOffset: centered * 0.55,
        orbitPhaseOffset,
      });
      continue;
    }
    if (multiShot.pattern === "burst") {
      offsets.push({
        angle: aimAngle,
        delaySeconds: i * multiShot.staggerSeconds,
        lateralOffset: 0,
        orbitPhaseOffset,
      });
      continue;
    }
    // Default: symmetric "cone" fan centered on `aimAngle`
    const t = i / (count - 1) - 0.5;
    offsets.push({
      angle: aimAngle + t * multiShot.spreadRad,
      delaySeconds: 0,
      lateralOffset: 0,
      orbitPhaseOffset,
    });
  }
  return offsets;
}

/**
 * Instantiates a single live projectile at `origin` with the given spawn offset.
 */
function buildSingleProjectile(
  spec: RangedAttackSpec,
  origin: GridPoint,
  angle: number,
  lateralOffset: number,
  orbitPhaseOffset: number,
  chargeRatio: number,
  nextIdRef: { value: number },
  options?: {
    castId?: string;
    depth?: number;
    extendedBehaviors?: readonly ExtendedProjectileBehavior[];
    originEntityKind?: "companion" | "player";
    ownerActorId?: string;
  },
): PlayerProjectile {
  const perpX = -Math.sin(angle);
  const perpY = Math.cos(angle);
  const id = `ranged-${nextIdRef.value}`;
  nextIdRef.value += 1;
  const extendedBehaviors =
    options?.extendedBehaviors ?? spec.extendedBehaviors;
  const depth = options?.depth ?? 0;
  const hasExtended =
    extendedBehaviors !== undefined && extendedBehaviors.length > 0;
  const ownership = {
    castId: options?.castId,
    originEntityKind: options?.originEntityKind,
    ownerActorId: options?.ownerActorId,
  };

  if (spec.orbit) {
    // Use pure orbit phase offset when caller passes base aim angle so every
    // multi-shot layout (cone/parallel/ring/burst) produces distinct orb slots.
    const startAngle =
      spec.multiShot.pattern === "ring" ? angle : angle + orbitPhaseOffset;
    const pos = {
      x: origin.x + Math.cos(startAngle) * spec.orbit.radius,
      y: origin.y + Math.sin(startAngle) * spec.orbit.radius,
    };
    const tangentSpeed = spec.orbit.radius * spec.orbit.angularSpeedRadPerSec;
    return {
      affinity: spec.affinity,
      angle: startAngle + Math.PI / 2,
      baseSpeed: tangentSpeed,
      boomerang: null,
      castId: options?.castId,
      centerPosition: { ...pos },
      chain: null,
      chainRemaining: 0,
      chargeRatio,
      color: spec.color,
      damage: spec.damage,
      depth,
      distanceTraveled: 0,
      elapsedSeconds: 0,
      extendedBehaviors,
      extendedState: hasExtended
        ? createExtendedProjectileState(
            extendedBehaviors,
            spec.damage,
            spec.radius,
            tangentSpeed,
            depth,
            ownership,
          )
        : undefined,
      hitCooldowns: {},
      hitEnemyIds: [],
      homing: null,
      id,
      isSplitChild: false,
      knockbackMultiplier: spec.knockbackMultiplier ?? 1,
      lateralOffset: { x: 0, y: 0 },
      maxLifetimeSeconds: spec.orbit.durationSeconds,
      maxRange: spec.maxRange,
      orbit: spec.orbit,
      orbitAngle: startAngle,
      originEntityKind: options?.originEntityKind,
      ownerActorId: options?.ownerActorId,
      phase: "orbit",
      pierceRemaining: Number.POSITIVE_INFINITY,
      position: pos,
      radius: spec.radius,
      recall: null,
      speed: tangentSpeed,
      split: null,
      statusEffects: spec.statusEffects,
      trail: [{ ...pos }],
      velocity: {
        x: -Math.sin(startAngle) * tangentSpeed,
        y: Math.cos(startAngle) * tangentSpeed,
      },
      weaponKind: spec.weaponKind ?? "arcane-bolt",
    };
  }

  const startPos = {
    x: origin.x + perpX * lateralOffset,
    y: origin.y + perpY * lateralOffset,
  };
  const extendedState = hasExtended
    ? createExtendedProjectileState(
        extendedBehaviors,
        spec.damage,
        spec.radius,
        spec.speed,
        depth,
        ownership,
      )
    : undefined;
  const stickyCfg = extendedBehaviors?.find((b) => b.kind === "sticky");
  const delayCfg = extendedBehaviors?.find(
    (b) => b.kind === "delayed-explosion",
  );
  const lingerCfg = extendedBehaviors?.find((b) => b.kind === "lingering");
  const mineCfg = extendedBehaviors?.find((b) => b.kind === "mine");
  const orbitSeekerCfg = extendedBehaviors?.find(
    (b) => b.kind === "orbit-seeker",
  );
  const bounceCfg = extendedBehaviors?.find((b) => b.kind === "wall-bounce");
  const accelCfg = extendedBehaviors?.find((b) => b.kind === "accelerating");

  const effectiveSpeed = accelCfg
    ? spec.speed * accelCfg.startSpeedMultiplier
    : spec.speed;
  const travelLifetime = spec.maxRange / Math.max(0.5, spec.speed);
  let maxLifetimeSeconds = travelLifetime + 0.25;
  if (orbitSeekerCfg) {
    maxLifetimeSeconds = Math.max(
      maxLifetimeSeconds,
      orbitSeekerCfg.maxLifetimeSeconds,
    );
  }
  if (spec.boomerang) {
    maxLifetimeSeconds = travelLifetime * 2.6 + 0.6;
  } else if (spec.recall) {
    maxLifetimeSeconds = Math.max(
      travelLifetime + 0.4,
      spec.recall.recallWindowSeconds + 0.5,
    );
  }
  if (mineCfg) {
    maxLifetimeSeconds = Math.max(
      maxLifetimeSeconds,
      mineCfg.maxWaitSeconds + 0.5,
    );
  }
  if (stickyCfg || delayCfg) {
    const holdTime = Math.max(
      stickyCfg?.attachDurationSeconds ?? 0,
      delayCfg?.delaySeconds ?? 0,
    );
    maxLifetimeSeconds = Math.max(
      maxLifetimeSeconds,
      travelLifetime + holdTime + 0.8,
    );
  }
  if (lingerCfg) {
    maxLifetimeSeconds = Math.max(
      maxLifetimeSeconds,
      travelLifetime + lingerCfg.durationSeconds + 0.6,
    );
  }
  if (bounceCfg) {
    maxLifetimeSeconds = Math.max(
      maxLifetimeSeconds,
      travelLifetime * (bounceCfg.maxBounces + 1.5),
    );
  }

  return {
    affinity: spec.affinity,
    angle,
    baseSpeed: spec.speed,
    boomerang: spec.boomerang,
    castId: options?.castId,
    centerPosition: { ...startPos },
    chain: spec.chain,
    chainRemaining: spec.chain ? spec.chain.maxBounces : 0,
    chargeRatio,
    color: spec.color,
    damage: spec.damage,
    depth,
    distanceTraveled: 0,
    elapsedSeconds: 0,
    extendedBehaviors,
    extendedState,
    hitCooldowns: {},
    hitEnemyIds: [],
    homing: spec.homing,
    id,
    isSplitChild: false,
    knockbackMultiplier: spec.knockbackMultiplier ?? 1,
    lateralOffset: { x: 0, y: 0 },
    maxLifetimeSeconds,
    maxRange: spec.maxRange,
    orbit: null,
    orbitAngle: 0,
    originEntityKind: options?.originEntityKind,
    ownerActorId: options?.ownerActorId,
    phase: "outbound",
    pierceRemaining: spec.pierceCount,
    position: startPos,
    radius: spec.radius,
    recall: spec.recall,
    speed: effectiveSpeed,
    split: spec.split,
    statusEffects: spec.statusEffects,
    trail: [{ ...startPos }],
    velocity: mineCfg
      ? { x: 0, y: 0 }
      : {
          x: Math.cos(angle) * effectiveSpeed,
          y: Math.sin(angle) * effectiveSpeed,
        },
    weaponKind: spec.weaponKind ?? "arcane-bolt",
  };
}

/**
 * Spawns immediate projectiles and queues any staggered burst shots for a ranged cast.
 * Composes `converging` cleanly with multi-shot patterns and preserves ownership lineage
 * as well as distinct orbit phases across all layouts.
 * @param spec - Composed (and charge-scaled) ranged attack spec
 * @param origin - World origin of the cast
 * @param aimDir - Aim vector
 * @param chargeRatio - Normalized release charge in `[0, 1]`
 * @param nextIdRef - Mutable id counter
 * @param options - Optional lineage, extended behaviors, and shared payload budget
 * @returns Immediate live projectiles, delayed pending spawns, and optional spawn payloads
 */
export function spawnRangedProjectiles(
  spec: RangedAttackSpec,
  origin: GridPoint,
  aimDir: GridPoint,
  chargeRatio: number,
  nextIdRef: { value: number },
  options?: SpawnRangedOptions,
): {
  pending: PendingProjectileSpawn[];
  projectiles: PlayerProjectile[];
  spawnPayloads?: PayloadActivation[];
} {
  const dir = normalizeDir(aimDir);
  const aimAngle = Math.atan2(dir.y, dir.x);
  const offsets = computeMultiShotOffsets(spec.multiShot, aimAngle);
  const extendedBehaviors =
    options?.extendedBehaviors ?? spec.extendedBehaviors;
  const convergingCfg = extendedBehaviors?.find((b) => b.kind === "converging");
  const projectiles: PlayerProjectile[] = [];
  const pending: PendingProjectileSpawn[] = [];
  const spawnPayloads: PayloadActivation[] = [];
  const perpX = -Math.sin(aimAngle);
  const perpY = Math.cos(aimAngle);
  const shotCount = offsets.length;

  for (let i = 0; i < shotCount; i += 1) {
    const offset = offsets[i];
    if (!offset) continue;

    let spawnAngle =
      spec.orbit && spec.multiShot.pattern !== "ring" ? aimAngle : offset.angle;
    let spawnLateralOffset = offset.lateralOffset;

    if (
      convergingCfg &&
      !spec.orbit &&
      spec.multiShot.pattern !== "ring" &&
      shotCount > 1
    ) {
      if (spec.multiShot.pattern === "parallel") {
        spawnLateralOffset =
          offset.lateralOffset * convergingCfg.spreadMultiplier;
      } else {
        // Fan cone / burst shots symmetrically outward from aim line so they meet at focusDistance
        const centered = i / (shotCount - 1) - 0.5;
        const baseSpan =
          Math.max(0.6, convergingCfg.focusDistance * 0.36) *
          convergingCfg.spreadMultiplier;
        spawnLateralOffset = centered * baseSpan;
      }
      spawnAngle = evaluateConvergingAngle(
        aimAngle,
        spawnLateralOffset,
        convergingCfg.focusDistance,
      );
    }

    if (offset.delaySeconds > 0) {
      pending.push({
        aimDir: { x: Math.cos(spawnAngle), y: Math.sin(spawnAngle) },
        castId: options?.castId,
        chargeRatio,
        delaySeconds: offset.delaySeconds,
        depth: options?.depth,
        extendedBehaviors,
        id: `pending-ranged-${nextIdRef.value}`,
        lateralOffset: spawnLateralOffset,
        orbitPhaseOffset: offset.orbitPhaseOffset,
        originEntityKind: options?.originEntityKind,
        ownerActorId: options?.ownerActorId,
        spec: {
          ...spec,
          extendedBehaviors,
          multiShot: { ...spec.multiShot, count: 1 },
        },
      });
      nextIdRef.value += 1;
      continue;
    }

    // Offset converging shots perpendicular to base aimAngle (not skewed launch angle)
    const startOrigin =
      convergingCfg && spawnLateralOffset !== 0 && !spec.orbit
        ? {
            x: origin.x + perpX * spawnLateralOffset,
            y: origin.y + perpY * spawnLateralOffset,
          }
        : origin;
    const effectiveLateral =
      convergingCfg && !spec.orbit ? 0 : spawnLateralOffset;

    const proj = buildSingleProjectile(
      spec,
      startOrigin,
      spawnAngle,
      effectiveLateral,
      offset.orbitPhaseOffset,
      chargeRatio,
      nextIdRef,
      {
        castId: options?.castId,
        depth: options?.depth,
        extendedBehaviors,
        originEntityKind: options?.originEntityKind,
        ownerActorId: options?.ownerActorId,
      },
    );
    projectiles.push(proj);

    if (proj.extendedState && options?.payloadBudget) {
      const res = resolveProjectilePayloadsWithDiagnostics(
        proj.extendedState,
        "on-spawn",
        proj.position,
        options.payloadBudget,
      );
      spawnPayloads.push(...res.activations);
    }
  }

  return spawnPayloads.length > 0
    ? { pending, projectiles, spawnPayloads }
    : { pending, projectiles };
}

/**
 * Finds the nearest living enemy within `acquireRadius` for homing projectiles.
 */
function findNearestTarget(
  pos: GridPoint,
  targets: readonly ProjectileTarget[],
  acquireRadius: number,
  excludedIds: readonly string[],
): ProjectileTarget | null {
  const excludeIds = excludedIds.length > 0 ? new Set(excludedIds) : undefined;
  return (
    findNearestEntity(pos, targets, { excludeIds, maxRadius: acquireRadius })
      ?.entity ?? null
  );
}

/**
 * Appends a trail position sample while capping history length.
 */
function appendTrail(
  trail: readonly GridPoint[],
  point: GridPoint,
): GridPoint[] {
  const next = [...trail, { ...point }];
  if (next.length > MAX_TRAIL_POINTS) {
    next.shift();
  }
  return next;
}

/**
 * Advances all active player projectiles and pending staggered burst spawns by `dtSeconds`.
 * Uses swept segment hit detection ordered strictly by distance along the travel
 * segment, separates forward centerline motion from oscillating/spiral lateral
 * offsets, consumes one shared `PayloadBudget` per step, and preserves ownership
 * lineage across split children, satellites, trails, explosions, and payloads.
 *
 * @param projectiles - Active live player projectiles
 * @param pending - Queued delayed burst spawns
 * @param targets - Living enemy targets in the world
 * @param playerPos - Current player world position (used by Orbit and Boomerang return)
 * @param dtSeconds - Elapsed time step in seconds
 * @param nextIdRef - Mutable id counter for spawning pending shots
 * @param options - Optional world bounds, walls, enemy projectiles, and shared payload budget
 * @returns Next projectiles, next pending queue, hit events, and optional extended behavior events
 */
export function stepPlayerProjectiles(
  projectiles: readonly PlayerProjectile[],
  pending: readonly PendingProjectileSpawn[],
  targets: readonly ProjectileTarget[],
  playerPos: GridPoint,
  dtSeconds: number,
  nextIdRef: { value: number },
  options?: StepPlayerProjectilesOptions,
): {
  billiardClacks?: GridPoint[];
  boulderCrumbles?: Array<{ position: GridPoint; radius: number }>;
  explosions?: DelayedExplosionEvent[];
  hits: ProjectileHit[];
  interceptedEnemyProjectileIds?: string[];
  lingerTicks?: LingerTickEvent[];
  nextPending: PendingProjectileSpawn[];
  nextProjectiles: PlayerProjectile[];
  payloadActivations?: PayloadActivation[];
  payloadBudgetExhaustedCount?: number;
  satelliteHits?: SatelliteHitEvent[];
  trails?: TrailEmission[];
} {
  const dt = Math.max(0, dtSeconds);
  const activePool: PlayerProjectile[] = [...projectiles];
  const nextPending: PendingProjectileSpawn[] = [];
  const payloadBudget = options?.payloadBudget ?? createPayloadBudget();
  const payloadActivations: PayloadActivation[] = [];
  let payloadBudgetExhaustedCount = 0;

  const firePayloadHook = (
    extState: ExtendedProjectileState | undefined,
    hook: "on-bounce" | "on-expire" | "on-impact" | "on-return" | "on-spawn",
    atPos: GridPoint,
  ) => {
    if (!extState) return;
    const res = resolveProjectilePayloadsWithDiagnostics(
      extState,
      hook,
      atPos,
      payloadBudget,
    );
    if (res.activations.length > 0) {
      payloadActivations.push(...res.activations);
    }
    payloadBudgetExhaustedCount += res.exhaustedCount;
  };

  for (const item of pending) {
    const remainingDelay = item.delaySeconds - dt;
    if (remainingDelay <= 0) {
      const aimAngle = Math.atan2(item.aimDir.y, item.aimDir.x);
      const spawned = buildSingleProjectile(
        item.spec,
        playerPos,
        aimAngle,
        item.lateralOffset ?? 0,
        item.orbitPhaseOffset,
        item.chargeRatio,
        nextIdRef,
        {
          castId: item.castId,
          depth: item.depth,
          extendedBehaviors: item.extendedBehaviors,
          originEntityKind: item.originEntityKind,
          ownerActorId: item.ownerActorId,
        },
      );
      activePool.push(spawned);
      firePayloadHook(spawned.extendedState, "on-spawn", spawned.position);
      continue;
    }
    nextPending.push({ ...item, delaySeconds: remainingDelay });
  }

  const nextProjectiles: PlayerProjectile[] = [];
  const splitChildren: PlayerProjectile[] = [];
  const hits: ProjectileHit[] = [];
  const wallClacks: GridPoint[] = [];
  const boulderCrumbles: Array<{ position: GridPoint; radius: number }> = [];
  const explosions: DelayedExplosionEvent[] = [];
  const trails: TrailEmission[] = [];
  const lingerTicks: LingerTickEvent[] = [];
  const satelliteHits: SatelliteHitEvent[] = [];
  const interceptedSet = new Set<string>();
  const aliveEnemyIds = new Set(targets.map((t) => t.id));
  const enemyPositions = targets.map((t) => t.position);

  for (const proj of activePool) {
    const elapsed = proj.elapsedSeconds + dt;
    if (elapsed >= proj.maxLifetimeSeconds) {
      if (
        proj.billiardLaunchSpeed !== undefined ||
        proj.visualSlot === "evo-crag-boulder"
      ) {
        boulderCrumbles.push({
          position: { ...proj.position },
          radius: proj.radius,
        });
      }
      firePayloadHook(proj.extendedState, "on-expire", proj.position);
      continue;
    }

    // Tick down billiard-pair cooldowns so colliding boulders separate cleanly.
    const nextBilliardCooldowns: Record<string, number> = {};
    if (proj.billiardHitCooldowns) {
      for (const [otherId, cd] of Object.entries(proj.billiardHitCooldowns)) {
        const nextCd = cd - dt;
        if (nextCd > 0) nextBilliardCooldowns[otherId] = nextCd;
      }
    }

    // Hold position briefly while popping out of the ground before launching outward.
    if (
      proj.eruptDurationSeconds &&
      proj.eruptDurationSeconds > 0 &&
      elapsed < proj.eruptDurationSeconds
    ) {
      nextProjectiles.push({
        ...proj,
        billiardHitCooldowns: nextBilliardCooldowns,
        elapsedSeconds: elapsed,
      });
      continue;
    }

    // Parked Seed boulder waits on the ground until struck like a billiard ball.
    if (proj.isStationaryBoulder) {
      nextProjectiles.push({
        ...proj,
        billiardHitCooldowns: nextBilliardCooldowns,
        elapsedSeconds: elapsed,
      });
      continue;
    }

    const prevCenter = proj.centerPosition ?? proj.position;
    const prevPos = proj.position;
    let centerPos = { ...prevCenter };
    let lateralOffset = proj.lateralOffset
      ? { ...proj.lateralOffset }
      : { x: 0, y: 0 };
    let pos = { ...prevPos };
    let phase = proj.phase;
    let angle = proj.angle;
    let speed = proj.speed;
    let radius = proj.radius;
    let damage = proj.damage;
    let maxRange = proj.maxRange;
    let orbitAngle = proj.orbitAngle;
    let isOrbitWaiting = Boolean(proj.isOrbitWaiting);
    let distanceTraveled = proj.distanceTraveled;
    let hitEnemyIds = proj.hitEnemyIds;
    let boulderCastId = proj.boulderCastId;
    let pierceRemaining = proj.pierceRemaining;
    let chainRemaining = proj.chainRemaining;
    let velocity = proj.velocity;
    let extState = proj.extendedState;

    // Decrement per-enemy hit cooldowns (used primarily by orbiting projectiles)
    const hitCooldowns: Record<string, number> = {};
    for (const [enemyId, cd] of Object.entries(proj.hitCooldowns)) {
      const nextCd = cd - dt;
      if (nextCd > 0) hitCooldowns[enemyId] = nextCd;
    }

    // Handle stationary/attached/lingering extended phases before normal flight
    if (
      extState &&
      (extState.phase === "mine-waiting" ||
        extState.phase === "attached" ||
        extState.phase === "lingering")
    ) {
      const attachedTarget = extState.attachedEnemyId
        ? targets.find((t) => t.id === extState?.attachedEnemyId)
        : undefined;
      const extStep = stepExtendedProjectileState(
        extState,
        centerPos,
        { x: Math.cos(angle), y: Math.sin(angle) },
        dt,
        {
          aliveEnemyIds,
          attachedTargetDead:
            extState.attachedEnemyId !== null && !attachedTarget,
          attachedTargetPosition: attachedTarget?.position,
          enemyPositions,
          targets,
        },
      );
      extState = extStep.state;
      if (extStep.attachedPosition) {
        centerPos = { ...extStep.attachedPosition };
        pos = { ...extStep.attachedPosition };
      }
      if (extStep.explosions.length > 0) {
        explosions.push(
          ...extStep.explosions.map((exp) => ({
            ...exp,
            affinity: exp.affinity ?? proj.affinity,
            color: exp.color ?? proj.color,
            statusEffects: exp.statusEffects ?? proj.statusEffects,
            visualSlot: exp.visualSlot ?? proj.explosionVisualSlot,
          })),
        );
      }
      if (extStep.lingerTick) {
        lingerTicks.push({
          castId: proj.castId,
          damage: Math.max(1, Math.round(extStep.damage * 0.5)),
          originEntityKind: proj.originEntityKind,
          ownerActorId: proj.ownerActorId,
          position: { ...centerPos },
          projectileId: proj.id,
          radius: Math.max(0.6, extStep.radius * 1.4),
        });
      }
      if (extState.phase === "expired") {
        firePayloadHook(extState, "on-expire", pos);
        continue;
      }
      nextProjectiles.push({
        ...proj,
        centerPosition: centerPos,
        elapsedSeconds: elapsed,
        extendedState: extState,
        hitCooldowns,
        lateralOffset: { x: 0, y: 0 },
        position: pos,
        speed: 0,
        trail: appendTrail(proj.trail, pos),
        velocity: { x: 0, y: 0 },
      });
      continue;
    }

    let skipCollisionThisTick = false;
    let enteredNonFlyingExtPhase = false;
    let bounceOccurred = false;

    if (phase === "orbit" && proj.orbit) {
      orbitAngle += proj.orbit.angularSpeedRadPerSec * dt;
      centerPos = {
        x: playerPos.x + Math.cos(orbitAngle) * proj.orbit.radius,
        y: playerPos.y + Math.sin(orbitAngle) * proj.orbit.radius,
      };
      pos = { ...centerPos };
      speed = proj.orbit.radius * proj.orbit.angularSpeedRadPerSec;
      angle = orbitAngle + Math.PI / 2;
      velocity = {
        x: -Math.sin(orbitAngle) * speed,
        y: Math.cos(orbitAngle) * speed,
      };
      if (extState) {
        const remainingEnemyProj = options?.enemyProjectiles?.filter(
          (ep) => !interceptedSet.has(ep.id),
        );
        const extStep = stepExtendedProjectileState(
          extState,
          centerPos,
          { x: Math.cos(angle), y: Math.sin(angle) },
          dt,
          {
            enemyProjectiles: remainingEnemyProj,
            prevPosition: prevPos,
            satelliteHitCooldownSeconds: options?.satelliteHitCooldownSeconds,
            targets,
          },
        );
        extState = extStep.state;
        if (extStep.trails.length > 0) trails.push(...extStep.trails);
        for (const id of extStep.interceptedIds) interceptedSet.add(id);
        if (extStep.satelliteHits && extStep.satelliteHits.length > 0) {
          satelliteHits.push(...extStep.satelliteHits);
          for (const sh of extStep.satelliteHits) {
            hits.push({
              affinity: proj.affinity,
              castId: proj.castId,
              damage: sh.damage,
              enemyId: sh.enemyId,
              hitPoint: { ...sh.orbPosition },
              knockbackDir: normalizeDir({
                x: sh.orbPosition.x - centerPos.x,
                y: sh.orbPosition.y - centerPos.y,
              }),
              knockbackDist: 0.25,
              originEntityKind: proj.originEntityKind,
              ownerActorId: proj.ownerActorId,
              projectileId: `${proj.id}:sat-${sh.orbIndex}`,
              sourceKind: "satellite",
              ...(proj.bluefireCurse
                ? { bluefireCurse: proj.bluefireCurse }
                : {}),
              statusEffects: proj.statusEffects,
            });
          }
        }
      }
    } else if (phase === "returning" && (proj.boomerang || proj.recall)) {
      const catchRadius =
        proj.boomerang?.returnCatchRadius ??
        proj.recall?.returnCatchRadius ??
        0.75;
      const returnMult =
        proj.boomerang?.returnSpeedMultiplier ??
        proj.recall?.returnSpeedMultiplier ??
        1.25;
      const toPlayerX = playerPos.x - centerPos.x;
      const toPlayerY = playerPos.y - centerPos.y;
      const distToPlayer = Math.hypot(toPlayerX, toPlayerY);
      if (distToPlayer <= catchRadius) {
        firePayloadHook(extState, "on-expire", centerPos);
        continue;
      }

      const returnDir = normalizeDir({ x: toPlayerX, y: toPlayerY });
      speed = proj.baseSpeed * returnMult;
      angle = Math.atan2(returnDir.y, returnDir.x);
      velocity = { x: returnDir.x * speed, y: returnDir.y * speed };
      const stepDist = speed * dt;
      if (stepDist >= distToPlayer) {
        firePayloadHook(extState, "on-expire", playerPos);
        continue;
      }
      centerPos = {
        x: centerPos.x + velocity.x * dt,
        y: centerPos.y + velocity.y * dt,
      };
      distanceTraveled += stepDist;
      lateralOffset = { x: 0, y: 0 };
      pos = { ...centerPos };
    } else {
      // Outbound flight — `orbit-seeker` projectiles circle the player until an enemy enters homing range
      const orbitSeeker = proj.extendedBehaviors?.find(
        (b) => b.kind === "orbit-seeker",
      );
      let waitingInOrbitThisTick = false;
      if (orbitSeeker && proj.homing) {
        const excludedIds = orbitSeeker.returnToOrbitAfterHit
          ? Object.keys(hitCooldowns)
          : hitEnemyIds;
        const target =
          findNearestTarget(
            centerPos,
            targets,
            proj.homing.acquireRadius,
            excludedIds,
          ) ??
          findNearestTarget(
            playerPos,
            targets,
            proj.homing.acquireRadius,
            excludedIds,
          );
        if (target) {
          isOrbitWaiting = false;
          speed = Math.max(speed, proj.baseSpeed);
          const desiredAngle = Math.atan2(
            target.position.y - centerPos.y,
            target.position.x - centerPos.x,
          );
          const maxTurn = proj.homing.turnRateRadPerSec * dt;
          const delta = wrapAngleDelta(desiredAngle - angle);
          angle += Math.max(-maxTurn, Math.min(maxTurn, delta));
          velocity = { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed };
        } else {
          if (!isOrbitWaiting) {
            // Spread multiple orbit-waiting seekers cleanly around the player using golden-angle phase offset
            const idNum = Number.parseInt(proj.id.replace(/\D/g, ""), 10) || 0;
            orbitAngle =
              Math.atan2(centerPos.y - playerPos.y, centerPos.x - playerPos.x) +
              (idNum % 7) * 0.9;
            isOrbitWaiting = true;
          }
          orbitAngle += orbitSeeker.angularSpeedRadPerSec * dt;
          const desiredPos = {
            x: playerPos.x + Math.cos(orbitAngle) * orbitSeeker.orbitRadius,
            y: playerPos.y + Math.sin(orbitAngle) * orbitSeeker.orbitRadius,
          };
          const blend = Math.min(
            1,
            dt * (orbitSeeker.returnToOrbitAfterHit ? 6.8 : 8.5),
          );
          const nextX = centerPos.x + (desiredPos.x - centerPos.x) * blend;
          const nextY = centerPos.y + (desiredPos.y - centerPos.y) * blend;
          velocity =
            dt > 0
              ? { x: (nextX - centerPos.x) / dt, y: (nextY - centerPos.y) / dt }
              : { x: 0, y: 0 };
          if (Math.hypot(velocity.x, velocity.y) > 0.01) {
            angle = Math.atan2(velocity.y, velocity.x);
          }
          centerPos = { x: nextX, y: nextY };
          pos = { ...centerPos };
          lateralOffset = { x: 0, y: 0 };
          waitingInOrbitThisTick = true;
        }
      } else if (proj.homing) {
        const target = findNearestTarget(
          centerPos,
          targets,
          proj.homing.acquireRadius,
          hitEnemyIds,
        );
        if (target) {
          const desiredAngle = Math.atan2(
            target.position.y - centerPos.y,
            target.position.x - centerPos.x,
          );
          const maxTurn = proj.homing.turnRateRadPerSec * dt;
          const delta = wrapAngleDelta(desiredAngle - angle);
          angle += Math.max(-maxTurn, Math.min(maxTurn, delta));
          velocity = { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed };
        }
      }

      if (waitingInOrbitThisTick) {
        enteredNonFlyingExtPhase = true;
      }

      const dirVec = { x: Math.cos(angle), y: Math.sin(angle) };
      const prevDistanceTraveled = distanceTraveled;
      let reachedMaxRange = !orbitSeeker && distanceTraveled >= maxRange;

      if (extState) {
        const extSpeedCfg = extState.behaviors.find(
          (b) => b.kind === "accelerating",
        );
        if (extSpeedCfg) {
          const mult = Math.min(
            extSpeedCfg.maxSpeedMultiplier,
            extSpeedCfg.startSpeedMultiplier +
              extSpeedCfg.accelerationPerSecond *
                (extState.elapsedSeconds + dt),
          );
          speed = proj.baseSpeed * mult;
          velocity = { x: dirVec.x * speed, y: dirVec.y * speed };
        }
      }

      if (
        distanceTraveled < maxRange ||
        (proj.boulderFriction ?? 0) > 0 ||
        (Boolean(orbitSeeker) && !waitingInOrbitThisTick)
      ) {
        const friction = proj.boulderFriction ?? 0;
        if (friction > 0) {
          speed *= Math.exp(-friction * dt);
          velocity = { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed };
        }
        const stepDist = speed * dt;
        centerPos = {
          x: centerPos.x + velocity.x * dt,
          y: centerPos.y + velocity.y * dt,
        };
        distanceTraveled += stepDist;
        reachedMaxRange = orbitSeeker
          ? false
          : friction > 0
            ? speed <= 0.65
            : distanceTraveled >= maxRange;

        // Bounce momentum boulders smoothly off real interior walls, pillars, gates, and world bounds
        if (friction > 0 && options?.resolveWallCollision) {
          const resolveWall = options.resolveWallCollision;
          const prevC = prevCenter;
          const subSteps = stepDist > 0.3 ? Math.ceil(stepDist / 0.3) : 1;
          let cur = prevC;
          const sx = (centerPos.x - prevC.x) / subSteps;
          const sy = (centerPos.y - prevC.y) / subSteps;
          for (let s = 0; s < subSteps; s += 1) {
            const candidate = { x: cur.x + sx, y: cur.y + sy };
            const resolved = resolveWall(candidate);
            const px = resolved.x - candidate.x;
            const py = resolved.y - candidate.y;
            const pLen = Math.hypot(px, py);
            if (pLen > 0.015) {
              const nx = px / pLen;
              const ny = py / pLen;
              const vn = velocity.x * nx + velocity.y * ny;
              cur = resolved;
              if (vn < 0) {
                velocity = {
                  x: (velocity.x - 2 * vn * nx) * 0.78,
                  y: (velocity.y - 2 * vn * ny) * 0.78,
                };
                speed = Math.hypot(velocity.x, velocity.y);
                angle = Math.atan2(velocity.y, velocity.x);
                boulderCastId = undefined;
                if (Math.abs(vn) > 1.8) {
                  wallClacks.push({ x: cur.x, y: cur.y });
                }
              }
              break;
            }
            cur = candidate;
          }
          centerPos = cur;
        } else if (friction > 0 && options?.bounds) {
          const b = options.bounds;
          const pad = radius * 0.5;
          let bounced = false;
          if (centerPos.x < b.minX + pad) {
            centerPos.x = b.minX + pad;
            velocity.x = Math.abs(velocity.x) * 0.78;
            bounced = true;
          } else if (centerPos.x > b.maxX - pad) {
            centerPos.x = b.maxX - pad;
            velocity.x = -Math.abs(velocity.x) * 0.78;
            bounced = true;
          }
          if (centerPos.y < b.minY + pad) {
            centerPos.y = b.minY + pad;
            velocity.y = Math.abs(velocity.y) * 0.78;
            bounced = true;
          } else if (centerPos.y > b.maxY - pad) {
            centerPos.y = b.maxY - pad;
            velocity.y = -Math.abs(velocity.y) * 0.78;
            bounced = true;
          }
          if (bounced) {
            speed = Math.hypot(velocity.x, velocity.y);
            angle = Math.atan2(velocity.y, velocity.x);
            hitEnemyIds = [];
          }
        }
      }

      if (extState) {
        const wallBounceCfg = extState.behaviors.find(
          (b) => b.kind === "wall-bounce",
        );
        const friction = proj.boulderFriction ?? 0;
        let bouncedViaResolver = false;
        if (
          wallBounceCfg &&
          extState.bouncesUsed < wallBounceCfg.maxBounces &&
          options?.resolveWallCollision &&
          friction <= 0
        ) {
          const resolveWall = options.resolveWallCollision;
          const prevC = prevCenter;
          const moveStepDist = Math.hypot(
            centerPos.x - prevC.x,
            centerPos.y - prevC.y,
          );
          const subSteps =
            moveStepDist > 0.3 ? Math.ceil(moveStepDist / 0.3) : 1;
          let cur = prevC;
          const sx = (centerPos.x - prevC.x) / subSteps;
          const sy = (centerPos.y - prevC.y) / subSteps;
          for (let s = 0; s < subSteps; s += 1) {
            const candidate = { x: cur.x + sx, y: cur.y + sy };
            const resolved = resolveWall(candidate);
            const px = resolved.x - candidate.x;
            const py = resolved.y - candidate.y;
            const pLen = Math.hypot(px, py);
            if (pLen > 0.015) {
              const nx = px / pLen;
              const ny = py / pLen;
              const vn = velocity.x * nx + velocity.y * ny;
              if (vn < 0) {
                bouncedViaResolver = true;
                bounceOccurred = true;
                velocity = {
                  x: velocity.x - 2 * vn * nx,
                  y: velocity.y - 2 * vn * ny,
                };
                speed = Math.hypot(velocity.x, velocity.y);
                angle = Math.atan2(velocity.y, velocity.x);
                centerPos = {
                  x: resolved.x + nx * 0.05,
                  y: resolved.y + ny * 0.05,
                };
                extState = {
                  ...extState,
                  bouncesUsed: extState.bouncesUsed + 1,
                };
                hitEnemyIds = [];
                firePayloadHook(extState, "on-bounce", centerPos);
                break;
              }
            }
            cur = candidate;
          }
        }
        const extDirVec = bouncedViaResolver ? normalizeDir(velocity) : dirVec;
        const remainingEnemyProj = options?.enemyProjectiles?.filter(
          (ep) => !interceptedSet.has(ep.id),
        );
        const extStep = stepExtendedProjectileState(
          {
            ...extState,
            distanceTraveled: prevDistanceTraveled,
          },
          centerPos,
          extDirVec,
          dt,
          {
            bounds: bouncedViaResolver ? undefined : options?.bounds,
            enemyPositions,
            enemyProjectiles: remainingEnemyProj,
            prevPosition: prevCenter,
            reachedMaxRange: reachedMaxRange && !proj.boomerang && !proj.recall,
            satelliteHitCooldownSeconds: options?.satelliteHitCooldownSeconds,
            targets,
            walls: bouncedViaResolver ? undefined : options?.walls,
          },
        );
        extState = extStep.state;
        radius = extStep.radius;
        damage = extStep.damage;
        speed = extStep.speed;
        lateralOffset = extStep.lateralOffset;

        if (extStep.trails.length > 0) trails.push(...extStep.trails);
        for (const id of extStep.interceptedIds) interceptedSet.add(id);

        if (extStep.triggeredBounce && extStep.velocityOverride) {
          bounceOccurred = true;
          velocity = extStep.velocityOverride;
          angle = Math.atan2(velocity.y, velocity.x);
          speed = Math.hypot(velocity.x, velocity.y);
          if (extStep.bouncePoint) {
            centerPos = { ...extStep.bouncePoint };
          }
          hitEnemyIds = [];
          firePayloadHook(extState, "on-bounce", centerPos);
        }

        if (extStep.satelliteHits && extStep.satelliteHits.length > 0) {
          satelliteHits.push(...extStep.satelliteHits);
          for (const sh of extStep.satelliteHits) {
            hits.push({
              affinity: proj.affinity,
              castId: proj.castId,
              damage: sh.damage,
              enemyId: sh.enemyId,
              hitPoint: { ...sh.orbPosition },
              knockbackDir: normalizeDir({
                x: sh.orbPosition.x - centerPos.x,
                y: sh.orbPosition.y - centerPos.y,
              }),
              knockbackDist: 0.25,
              originEntityKind: proj.originEntityKind,
              ownerActorId: proj.ownerActorId,
              projectileId: `${proj.id}:sat-${sh.orbIndex}`,
              sourceKind: "satellite",
              ...(proj.bluefireCurse
                ? { bluefireCurse: proj.bluefireCurse }
                : {}),
              statusEffects: proj.statusEffects,
            });
          }
        }

        if (extState.phase === "lingering") {
          enteredNonFlyingExtPhase = true;
          skipCollisionThisTick = true;
          pos = { ...centerPos };
          if (extStep.lingerTick) {
            lingerTicks.push({
              castId: proj.castId,
              damage: Math.max(1, Math.round(extStep.damage * 0.5)),
              originEntityKind: proj.originEntityKind,
              ownerActorId: proj.ownerActorId,
              position: { ...centerPos },
              projectileId: proj.id,
              radius: Math.max(0.6, extStep.radius * 1.4),
            });
          }
        } else if (extState.phase === "attached") {
          enteredNonFlyingExtPhase = true;
          skipCollisionThisTick = true;
          pos = { ...centerPos };
        }
      }

      if (!enteredNonFlyingExtPhase) {
        pos = {
          x: centerPos.x + lateralOffset.x,
          y: centerPos.y + lateralOffset.y,
        };
      }

      if (!enteredNonFlyingExtPhase && reachedMaxRange) {
        if (proj.boomerang) {
          phase = "returning";
          if (proj.boomerang.resetHitsOnReturn) {
            hitEnemyIds = [];
          }
          firePayloadHook(extState, "on-return", centerPos);
        } else if (proj.recall && elapsed <= proj.recall.recallWindowSeconds) {
          // Hover briefly at maxRange awaiting player recast to yank back
          velocity = { x: 0, y: 0 };
        } else if (proj.restAsBarrierSeconds && proj.restAsBarrierSeconds > 0) {
          // Smoothly come to rest as a solid boulder barrier (still billiard-launchable!).
          nextProjectiles.push({
            ...proj,
            billiardHitCooldowns: nextBilliardCooldowns,
            boulderCastId: undefined,
            boulderSpinAngle:
              (proj.boulderSpinAngle ?? proj.angle) +
              speed * dt * (velocity.x >= 0 ? 1 : -1) * 0.9,
            centerPosition: { ...centerPos },
            distanceTraveled,
            elapsedSeconds: elapsed,
            hitCooldowns,
            hitEnemyIds: [],
            isStationaryBoulder: true,
            maxLifetimeSeconds: elapsed + proj.restAsBarrierSeconds,
            position: { ...pos },
            speed: 0,
            velocity: { x: 0, y: 0 },
          });
          continue;
        } else if (!bounceOccurred) {
          firePayloadHook(extState, "on-expire", pos);
          continue;
        }
      }
    }

    // Block flying projectiles against solid stone walls & closed room doors
    // unless `wall-bounce` already reflected them off the wall this tick.
    const solidWallHit =
      !bounceOccurred &&
      !enteredNonFlyingExtPhase &&
      !proj.isStationaryBoulder &&
      phase !== "orbit" &&
      phase !== "returning" &&
      options?.walls &&
      options.walls.length > 0
        ? findFirstWallHit(prevPos, pos, undefined, options.walls)
        : null;
    const collisionEndPos = solidWallHit ? solidWallHit.hitPoint : pos;

    // Swept segment enemy collision ordered strictly by distance along segment
    let consumed = false;
    if (!skipCollisionThisTick) {
      const sweptHits = findSweptHitsOrdered(
        prevPos,
        collisionEndPos,
        radius,
        targets,
      );

      for (const swept of sweptHits) {
        const target = targets.find((t) => t.id === swept.enemyId);
        if (!target) continue;

        if (phase === "orbit" && proj.orbit) {
          if (hitCooldowns[target.id]) continue;
          hitCooldowns[target.id] = proj.orbit.hitCooldownSeconds;
          hits.push({
            affinity: proj.affinity,
            castId: proj.castId,
            damage,
            enemyId: target.id,
            hitPoint: { ...swept.hitPoint },
            knockbackDir: normalizeDir({
              x: target.position.x - playerPos.x,
              y: target.position.y - playerPos.y,
            }),
            knockbackDist: 0.45,
            originEntityKind: proj.originEntityKind,
            ownerActorId: proj.ownerActorId,
            projectileId: proj.id,
            sourceKind: "projectile",
            ...(proj.bluefireCurse
              ? { bluefireCurse: proj.bluefireCurse }
              : {}),
            statusEffects: proj.statusEffects,
          });
          firePayloadHook(extState, "on-impact", swept.hitPoint);
          continue;
        }

        const orbitReturnCfg = proj.extendedBehaviors?.find(
          (b) => b.kind === "orbit-seeker" && b.returnToOrbitAfterHit,
        );
        if (orbitReturnCfg && orbitReturnCfg.kind === "orbit-seeker") {
          if (hitCooldowns[target.id]) continue;
          hitCooldowns[target.id] = orbitReturnCfg.rehitCooldownSeconds ?? 0.85;
          hits.push({
            affinity: proj.affinity,
            castId: proj.castId,
            damage,
            enemyId: target.id,
            hitPoint: { ...swept.hitPoint },
            knockbackDir: normalizeDir(velocity),
            knockbackDist:
              (0.35 + proj.chargeRatio * 0.25) *
              (proj.knockbackMultiplier ?? 1),
            originEntityKind: proj.originEntityKind,
            ownerActorId: proj.ownerActorId,
            projectileId: proj.id,
            sourceKind: "projectile",
            ...(proj.bluefireCurse
              ? { bluefireCurse: proj.bluefireCurse }
              : {}),
            statusEffects: proj.statusEffects,
          });
          firePayloadHook(extState, "on-impact", swept.hitPoint);
          continue;
        }

        if (hitEnemyIds.includes(target.id)) continue;
        hitEnemyIds = [...hitEnemyIds, target.id];
        hits.push({
          affinity: proj.affinity,
          castId: proj.castId,
          damage,
          enemyId: target.id,
          hitPoint: { ...swept.hitPoint },
          knockbackDir: normalizeDir(velocity),
          knockbackDist:
            (0.45 + proj.chargeRatio * 0.4) * (proj.knockbackMultiplier ?? 1),
          originEntityKind: proj.originEntityKind,
          ownerActorId: proj.ownerActorId,
          projectileId: proj.id,
          sourceKind: "projectile",
          ...(proj.bluefireCurse ? { bluefireCurse: proj.bluefireCurse } : {}),
          statusEffects: proj.statusEffects,
        });

        firePayloadHook(extState, "on-impact", swept.hitPoint);

        // Split-on-hit: fan out smaller non-recursive child shards from impact point
        if (!proj.isSplitChild && proj.split) {
          const splitCfg = proj.split;
          const childDmg = Math.max(
            1,
            Math.round(damage * splitCfg.damageMultiplier),
          );
          const childRange = Math.max(
            1.2,
            proj.maxRange * splitCfg.splitRangeMultiplier,
          );
          const childSpeed = Math.max(4, proj.baseSpeed * 1.05);
          for (let i = 0; i < splitCfg.splitCount; i += 1) {
            const t =
              splitCfg.splitCount === 1
                ? 0
                : i / (splitCfg.splitCount - 1) - 0.5;
            const childAngle = angle + t * splitCfg.splitSpreadRad;
            const childId = `split-${nextIdRef.value}`;
            nextIdRef.value += 1;
            splitChildren.push({
              affinity: proj.affinity,
              angle: childAngle,
              baseSpeed: childSpeed,
              boomerang: null,
              castId: proj.castId,
              centerPosition: { ...swept.hitPoint },
              chain: null,
              chainRemaining: 0,
              chargeRatio: 0,
              color: proj.color,
              damage: childDmg,
              depth: (proj.depth ?? 0) + 1,
              distanceTraveled: 0,
              elapsedSeconds: 0,
              extendedBehaviors: undefined,
              extendedState: undefined,
              hitCooldowns: {},
              hitEnemyIds: [target.id],
              homing: null,
              id: childId,
              isSplitChild: true,
              knockbackMultiplier: proj.knockbackMultiplier ?? 1,
              lateralOffset: { x: 0, y: 0 },
              maxLifetimeSeconds: childRange / childSpeed + 0.2,
              maxRange: childRange,
              orbit: null,
              orbitAngle: 0,
              originEntityKind: proj.originEntityKind,
              ownerActorId: proj.ownerActorId,
              phase: "outbound",
              pierceRemaining: 0,
              position: { ...swept.hitPoint },
              radius: Math.max(0.16, radius * 0.72),
              recall: null,
              speed: childSpeed,
              split: null,
              ...(proj.bluefireCurse
                ? { bluefireCurse: proj.bluefireCurse }
                : {}),
              statusEffects: proj.statusEffects,
              trail: [{ ...swept.hitPoint }],
              velocity: {
                x: Math.cos(childAngle) * childSpeed,
                y: Math.sin(childAngle) * childSpeed,
              },
              weaponKind: proj.weaponKind,
            });
          }
        }

        // Sticky or standalone delayed-explosion attaches on impact (stops flying)
        if (
          extState &&
          extState.phase === "flying" &&
          (extState.behaviors.some((b) => b.kind === "sticky") ||
            extState.behaviors.some((b) => b.kind === "delayed-explosion"))
        ) {
          const isSticky = extState.behaviors.some((b) => b.kind === "sticky");
          let attachOffset = { x: 0, y: 0 };
          if (isSticky) {
            const rawOff = {
              x: swept.hitPoint.x - target.position.x,
              y: swept.hitPoint.y - target.position.y,
            };
            const maxOff = Math.max(0.25, target.radius * 0.72);
            const offDist = Math.hypot(rawOff.x, rawOff.y);
            attachOffset =
              offDist > maxOff
                ? {
                    x: (rawOff.x / offDist) * maxOff,
                    y: (rawOff.y / offDist) * maxOff,
                  }
                : rawOff;
          }
          const attachStep = stepExtendedProjectileState(
            extState,
            swept.hitPoint,
            { x: Math.cos(angle), y: Math.sin(angle) },
            0,
            {
              attachedOffset: attachOffset,
              hitEnemyId: isSticky ? target.id : null,
              impactPoint: swept.hitPoint,
            },
          );
          extState = attachStep.state;
          isOrbitWaiting = false;
          centerPos = {
            x: target.position.x + attachOffset.x,
            y: target.position.y + attachOffset.y,
          };
          pos = { ...centerPos };
          lateralOffset = { x: 0, y: 0 };
          velocity = { x: 0, y: 0 };
          speed = 0;
          break;
        }

        // Chain/ricochet: bounce toward the nearest unhit enemy within bounceRadius
        if (chainRemaining > 0 && proj.chain) {
          const nextTarget = findNearestTarget(
            swept.hitPoint,
            targets,
            proj.chain.bounceRadius,
            hitEnemyIds,
          );
          if (nextTarget) {
            chainRemaining -= 1;
            damage = Math.max(1, Math.round(damage * proj.chain.damageFalloff));
            centerPos = { ...swept.hitPoint };
            pos = { ...swept.hitPoint };
            lateralOffset = { x: 0, y: 0 };
            angle = Math.atan2(
              nextTarget.position.y - swept.hitPoint.y,
              nextTarget.position.x - swept.hitPoint.x,
            );
            velocity = {
              x: Math.cos(angle) * speed,
              y: Math.sin(angle) * speed,
            };
            maxRange = Math.max(
              maxRange,
              distanceTraveled + proj.chain.bounceRadius + 1,
            );
            break;
          }
        }

        if (pierceRemaining > 0) {
          pierceRemaining -= 1;
          continue;
        }
        if (phase === "outbound" && proj.boomerang) {
          phase = "returning";
          centerPos = { ...swept.hitPoint };
          pos = { ...swept.hitPoint };
          if (proj.boomerang.resetHitsOnReturn) {
            hitEnemyIds = [target.id];
          }
          firePayloadHook(extState, "on-return", centerPos);
          continue;
        }
        firePayloadHook(extState, "on-expire", swept.hitPoint);
        consumed = true;
        break;
      }
    }

    if (consumed) continue;
    if (solidWallHit) {
      firePayloadHook(extState, "on-impact", solidWallHit.hitPoint);
      continue;
    }

    const dirSign = velocity.x >= 0 ? 1 : -1;
    const nextSpin =
      (proj.boulderFriction ?? 0) > 0
        ? (proj.boulderSpinAngle ?? angle) + speed * dt * dirSign * 0.9
        : proj.boulderSpinAngle;

    nextProjectiles.push({
      ...proj,
      angle,
      billiardHitCooldowns: nextBilliardCooldowns,
      boulderCastId,
      boulderSpinAngle: nextSpin,
      centerPosition: centerPos,
      chainRemaining,
      damage,
      distanceTraveled,
      elapsedSeconds: elapsed,
      extendedState: extState,
      hitCooldowns,
      hitEnemyIds,
      isOrbitWaiting,
      lateralOffset,
      maxLifetimeSeconds:
        extState?.phase === "attached"
          ? Math.max(
              proj.maxLifetimeSeconds,
              elapsed + (extState.explosionTimerSeconds ?? 1) + 0.5,
            )
          : proj.maxLifetimeSeconds,
      maxRange,
      orbitAngle,
      phase,
      pierceRemaining,
      position: pos,
      radius,
      speed,
      trail: extState?.phase === "attached" ? [] : appendTrail(proj.trail, pos),
      velocity,
    });
  }

  const allNextProjectiles = [...nextProjectiles, ...splitChildren];
  const billiardClacks = [
    ...wallClacks,
    ...resolveBoulderBilliardCollisions(allNextProjectiles),
  ];

  return {
    billiardClacks: billiardClacks.length > 0 ? billiardClacks : undefined,
    boulderCrumbles: boulderCrumbles.length > 0 ? boulderCrumbles : undefined,
    explosions: explosions.length > 0 ? explosions : undefined,
    hits,
    interceptedEnemyProjectileIds:
      interceptedSet.size > 0 ? [...interceptedSet] : undefined,
    lingerTicks: lingerTicks.length > 0 ? lingerTicks : undefined,
    nextPending,
    nextProjectiles: allNextProjectiles,
    payloadActivations:
      payloadActivations.length > 0 ? payloadActivations : undefined,
    payloadBudgetExhaustedCount:
      payloadBudgetExhaustedCount > 0 ? payloadBudgetExhaustedCount : undefined,
    satelliteHits: satelliteHits.length > 0 ? satelliteHits : undefined,
    trails: trails.length > 0 ? trails : undefined,
  };
}

/**
 * Resolves real equal-mass elastic billiard-ball collisions between magma boulders.
 * Momentum transfers naturally along the line of centers so stationary boulders
 * roll away smoothly, moving boulders carom off each other, and chains cascade
 * across the arena with organic rolling friction.
 * @param projectiles - Mutable list of active projectiles for the current tick
 * @returns World coordinates where high-energy boulder clacks occurred
 */
function resolveBoulderBilliardCollisions(
  projectiles: PlayerProjectile[],
): GridPoint[] {
  const clacks: GridPoint[] = [];
  const cooldownSeconds = 0.14;
  const restitution = 0.92;
  const wakeSpeedThreshold = 0.72;

  for (let i = 0; i < projectiles.length; i += 1) {
    const a = projectiles[i];
    if (!a || a.billiardLaunchSpeed === undefined) continue;
    const aEmerging =
      (a.eruptDurationSeconds ?? 0) > 0 &&
      a.elapsedSeconds < (a.eruptDurationSeconds ?? 0);
    if (aEmerging) continue;

    for (let j = i + 1; j < projectiles.length; j += 1) {
      const b = projectiles[j];
      if (!b || b.billiardLaunchSpeed === undefined) continue;
      const bEmerging =
        (b.eruptDurationSeconds ?? 0) > 0 &&
        b.elapsedSeconds < (b.eruptDurationSeconds ?? 0);
      if (bEmerging) continue;
      if (a.isStationaryBoulder && b.isStationaryBoulder) continue;
      // Sibling boulders erupting from the same radial burst pass cleanly outward
      // without colliding into each other on launch until rested or wall-bounced.
      if (
        a.boulderCastId &&
        a.boulderCastId === b.boulderCastId &&
        !a.isStationaryBoulder &&
        !b.isStationaryBoulder
      ) {
        continue;
      }
      if (
        (a.billiardHitCooldowns?.[b.id] ?? 0) > 0 ||
        (b.billiardHitCooldowns?.[a.id] ?? 0) > 0
      ) {
        continue;
      }

      const dx = b.position.x - a.position.x;
      const dy = b.position.y - a.position.y;
      const dist = Math.hypot(dx, dy);
      const touchDist = (a.radius + b.radius) * 0.82;
      if (dist > touchDist) continue;

      const nx = dist > 0.001 ? dx / dist : 1;
      const ny = dist > 0.001 ? dy / dist : 0;

      // Relative velocity along line of centers (only resolve when closing)
      const avx = a.isStationaryBoulder ? 0 : a.velocity.x;
      const avy = a.isStationaryBoulder ? 0 : a.velocity.y;
      const bvx = b.isStationaryBoulder ? 0 : b.velocity.x;
      const bvy = b.isStationaryBoulder ? 0 : b.velocity.y;
      const relVn = (avx - bvx) * nx + (avy - bvy) * ny;
      if (relVn <= 0.05) continue;

      // Push apart symmetrically so they never stick or re-overlap
      const overlap = Math.max(0.04, touchDist - dist) * 0.54;
      const impulse = (1 + restitution) * relVn * 0.5;
      let nextAvx = avx - impulse * nx;
      let nextAvy = avy - impulse * ny;
      let nextBvx = bvx + impulse * nx;
      let nextBvy = bvy + impulse * ny;

      // Give freshly struck stationary boulders a punchy minimum roll boost
      if (b.isStationaryBoulder) {
        const minBoost = Math.max(
          Math.hypot(nextBvx, nextBvy),
          (b.billiardLaunchSpeed ?? 13) * 0.82,
        );
        const curB = Math.hypot(nextBvx, nextBvy) || 1;
        nextBvx = (nextBvx / curB) * minBoost;
        nextBvy = (nextBvy / curB) * minBoost;
      } else if (a.isStationaryBoulder) {
        const minBoost = Math.max(
          Math.hypot(nextAvx, nextAvy),
          (a.billiardLaunchSpeed ?? 13) * 0.82,
        );
        const curA = Math.hypot(nextAvx, nextAvy) || 1;
        nextAvx = (nextAvx / curA) * minBoost;
        nextAvy = (nextAvy / curA) * minBoost;
      }

      if (relVn > 1.2) {
        clacks.push({
          x: (a.position.x + b.position.x) * 0.5,
          y: (a.position.y + b.position.y) * 0.5,
        });
      }

      const applyImpulse = (
        ball: PlayerProjectile,
        otherId: string,
        vx: number,
        vy: number,
        pushX: number,
        pushY: number,
      ): PlayerProjectile => {
        const newSpeed = Math.hypot(vx, vy);
        const awake = newSpeed >= wakeSpeedThreshold;
        const restSecs = ball.restAsBarrierSeconds ?? 10;
        const nextPos = {
          x: ball.position.x + pushX,
          y: ball.position.y + pushY,
        };
        return {
          ...ball,
          angle: awake ? Math.atan2(vy, vx) : ball.angle,
          billiardHitCooldowns: {
            ...(ball.billiardHitCooldowns ?? {}),
            [otherId]: cooldownSeconds,
          },
          centerPosition: nextPos,
          distanceTraveled: awake ? 0 : ball.distanceTraveled,
          hitEnemyIds:
            awake && ball.isStationaryBoulder ? [] : ball.hitEnemyIds,
          isStationaryBoulder: !awake,
          maxLifetimeSeconds: Math.max(
            ball.maxLifetimeSeconds,
            ball.elapsedSeconds + restSecs,
          ),
          pierceRemaining: awake
            ? Math.max(ball.pierceRemaining, 6)
            : ball.pierceRemaining,
          position: nextPos,
          speed: awake ? newSpeed : 0,
          velocity: awake ? { x: vx, y: vy } : { x: 0, y: 0 },
        };
      };

      projectiles[i] = applyImpulse(
        a,
        b.id,
        nextAvx,
        nextAvy,
        -nx * overlap,
        -ny * overlap,
      );
      projectiles[j] = applyImpulse(
        b,
        a.id,
        nextBvx,
        nextBvy,
        nx * overlap,
        ny * overlap,
      );
    }
  }

  return clacks;
}

/**
 * Pushes or blasts magma boulders touched by a rolling or exploding Crag Roll
 * so Geo Behemoth can ram its own boulders around like bowling balls.
 * @param projectiles - Active player projectiles
 * @param origin - Center of the rolling ball or explosion
 * @param radius - Effective contact/blast radius in world units
 * @param launchSpeed - Outward launch speed imparted to struck boulders
 * @param rollDir - Optional roll heading to bias forward shoves during plowing
 * @returns Updated projectiles and world coordinates of boulder clacks
 */
export function pushBouldersWithCragRoll(
  projectiles: readonly PlayerProjectile[],
  origin: GridPoint,
  radius: number,
  launchSpeed: number,
  rollDir?: GridPoint,
): { clacks: GridPoint[]; projectiles: PlayerProjectile[] } {
  const clacks: GridPoint[] = [];
  let changed = false;

  const next = projectiles.map((proj) => {
    if (proj.billiardLaunchSpeed === undefined) return proj;
    const emerging =
      (proj.eruptDurationSeconds ?? 0) > 0 &&
      proj.elapsedSeconds < (proj.eruptDurationSeconds ?? 0);
    if (emerging) return proj;

    const dx = proj.position.x - origin.x;
    const dy = proj.position.y - origin.y;
    const dist = Math.hypot(dx, dy);
    const contactDist = radius + proj.radius * 0.78;
    if (dist > contactDist) return proj;

    const nx = dist > 0.001 ? dx / dist : (rollDir?.x ?? 1);
    const ny = dist > 0.001 ? dy / dist : (rollDir?.y ?? 0);
    const bx = rollDir ? nx * 0.55 + rollDir.x * 0.45 : nx;
    const by = rollDir ? ny * 0.55 + rollDir.y * 0.45 : ny;
    const bLen = Math.hypot(bx, by) || 1;
    const dirX = bx / bLen;
    const dirY = by / bLen;
    const pushDist = Math.max(0.08, contactDist - dist) * 0.55;
    const nextPos = {
      x: proj.position.x + dirX * pushDist,
      y: proj.position.y + dirY * pushDist,
    };
    const restSecs = proj.restAsBarrierSeconds ?? 10;

    changed = true;
    clacks.push({
      x: (origin.x + proj.position.x) * 0.5,
      y: (origin.y + proj.position.y) * 0.5,
    });
    return {
      ...proj,
      angle: Math.atan2(dirY, dirX),
      baseSpeed: Math.max(proj.baseSpeed, launchSpeed),
      centerPosition: nextPos,
      distanceTraveled: 0,
      hitEnemyIds: [],
      isStationaryBoulder: false,
      maxLifetimeSeconds: Math.max(
        proj.maxLifetimeSeconds,
        proj.elapsedSeconds + restSecs,
      ),
      pierceRemaining: Math.max(proj.pierceRemaining, 6),
      position: nextPos,
      speed: launchSpeed,
      velocity: { x: dirX * launchSpeed, y: dirY * launchSpeed },
    };
  });

  return { clacks, projectiles: changed ? next : [...projectiles] };
}

/**
 * Pushes an actor outside any parked boulder barrier (`isStationaryBoulder`) so
 * players and enemies cannot walk through resting boulder walls.
 * @param point - Candidate world position
 * @param actorRadius - Actor collision radius in world units
 * @param projectiles - Active player projectiles containing parked boulder barriers
 * @returns Position clamped outside overlapping boulder barriers
 */
export function resolveBoulderBarrierCollision(
  point: GridPoint,
  actorRadius: number,
  projectiles: readonly PlayerProjectile[] | undefined,
): GridPoint {
  if (!projectiles || projectiles.length === 0) return point;
  let x = point.x;
  let y = point.y;
  let changed = false;

  for (const proj of projectiles) {
    if (!proj.isStationaryBoulder) continue;
    const dx = x - proj.position.x;
    const dy = y - proj.position.y;
    const minDist = proj.radius * 0.78 + actorRadius;
    const distSq = dx * dx + dy * dy;
    if (distSq >= minDist * minDist) continue;

    changed = true;
    if (distSq < 0.00001) {
      x = proj.position.x + minDist;
      continue;
    }
    const dist = Math.sqrt(distSq);
    x = proj.position.x + (dx / dist) * minDist;
    y = proj.position.y + (dy / dist) * minDist;
  }

  return changed ? { x, y } : point;
}

/**
 * Recalls all active outbound projectiles with a `recall` modifier back toward
 * `playerPos` like a manual boomerang (recast-to-recall mechanic).
 * @param projectiles - Active live player projectiles
 * @param playerPos - Current player coordinate
 * @param payloadBudget - Optional shared payload budget for `on-return` hooks
 * @returns Updated projectiles, count recalled, and any approved return payloads
 */
export function recallPlayerProjectiles(
  projectiles: readonly PlayerProjectile[],
  playerPos: GridPoint,
  payloadBudget?: PayloadBudget,
): {
  payloadActivations?: PayloadActivation[];
  projectiles: PlayerProjectile[];
  recalledCount: number;
} {
  let recalledCount = 0;
  const payloadActivations: PayloadActivation[] = [];
  const next = projectiles.map((proj) => {
    if (
      proj.phase !== "outbound" ||
      !proj.recall ||
      proj.elapsedSeconds > proj.recall.recallWindowSeconds
    ) {
      return proj;
    }
    recalledCount += 1;
    const originPos = proj.centerPosition ?? proj.position;
    const dir = normalizeDir({
      x: playerPos.x - originPos.x,
      y: playerPos.y - originPos.y,
    });
    const returnSpeed = proj.baseSpeed * proj.recall.returnSpeedMultiplier;
    if (proj.extendedState && payloadBudget) {
      const res = resolveProjectilePayloadsWithDiagnostics(
        proj.extendedState,
        "on-return",
        originPos,
        payloadBudget,
      );
      payloadActivations.push(...res.activations);
    }
    return {
      ...proj,
      angle: Math.atan2(dir.y, dir.x),
      centerPosition: { ...originPos },
      damage: Math.max(
        1,
        Math.round(proj.damage * proj.recall.returnDamageMultiplier),
      ),
      hitEnemyIds: proj.recall.resetHitsOnRecall ? [] : proj.hitEnemyIds,
      lateralOffset: { x: 0, y: 0 },
      maxLifetimeSeconds: proj.elapsedSeconds + 3.0,
      phase: "returning" as const,
      speed: returnSpeed,
      velocity: { x: dir.x * returnSpeed, y: dir.y * returnSpeed },
    };
  });
  return payloadActivations.length > 0
    ? { payloadActivations, projectiles: next, recalledCount }
    : { projectiles: next, recalledCount };
}
