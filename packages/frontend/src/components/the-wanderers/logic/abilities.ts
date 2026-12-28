import type {
  PowerRecipe,
  VisualSetDefinition,
} from "@resync-game-framework/api";
import type { AuraCatalogId } from "./auras";
import type { CompanionRelationKind } from "./companionRelations";
import type {
  CompanionArchetypeId,
  CompanionBuff,
  CompanionModifier,
  PackFormation,
} from "./companions";
import type { EvolutionVersus } from "./evolutionSkills";
import type { EnemyMarkKind, MarkApplication } from "./marks";
import type { MeleeModifier, MeleeStatusApplication } from "./meleeSkills";
import type {
  BluefireCurseConfig,
  ProjectileModifier,
} from "./rangedProjectiles";

export type { BluefireCurseConfig } from "./rangedProjectiles";

import type { GridPoint } from "./wandererSimulation";

/** Ground hazard archetype controlling visual style & flavor. */
export type GroundHazardKind = "flame" | "poison" | "web";

/** Visual theme for continuous sprouting ground trail ribbons (bosses & character powers). */
export type GroundTrailStyle =
  "earth-roots" | "fire" | "frost" | "lightning" | "poison" | "shadow";

/** Contagious mycelium infection payload attached to bursts and ground hazards. */
export interface MyceliumInfectConfig {
  /** Power multiplier carried into the next corpse-explosion cascade (`1` → `0.5` → `0.25`...). */
  cascadePower?: number;
  damagePerSecond: number;
  generations: number;
  seconds: number;
  spreadRadius: number;
}

/** Live persistent ground zone dropped by abilities or dodge triggers. */
export interface GroundHazard {
  /** Optional world-space orientation angle in radians for directional trail decals. */
  angle?: number;
  /** Optional multiplier expanding the status-burn reach beyond the core zone radius. */
  burnRadiusMultiplier?: number;
  color: string;
  damagePerTick: number;
  /** When true, `velocity` eases down toward zero over the zone's lifetime. */
  driftDecelerates?: boolean;
  durationSeconds: number;
  /** Multiplier applied to `startRadius` at the end of the zone's lifetime. */
  endRadiusRatio?: number;
  /** Keeps the zone centered on the player. */
  followPlayer?: boolean;
  id: string;
  kind: GroundHazardKind;
  /** Optional contagious mycelium infection applied to enemies standing inside this zone. */
  myceliumInfect?: MyceliumInfectConfig;
  /** Starting world position recorded when the zone spawns (used for scorch trails). */
  originPosition?: GridPoint;
  /** World units enemies are pulled toward the center each tick. */
  pullPerTick?: number;
  ownerTeam?: "enemy" | "player";
  position: GridPoint;
  radius: number;
  /** Easing curve controlling how `radius` interpolates toward `endRadiusRatio`. */
  radiusEase?: "linear" | "rapid-grow";
  remainingSeconds: number;
  /** Number of consumed Echoes orbiting inside this zone as a burning ring. */
  ringEchoCount?: number;
  /** When true, spawns fading scorched path decals behind the traveling zone. */
  scorchTrail?: boolean;
  /** Optional movement slow (`0`..`0.75`) applied to units stepping inside this hazard (defaults to `0.5` for `web`). */
  slowRatio?: number;
  /** Initial radius recorded when `endRadiusRatio` animates zone size over time. */
  startRadius?: number;
  statusEffect?: MeleeStatusApplication;
  tickAccumulator: number;
  tickIntervalSeconds: number;
  /** Optional group ID linking ordered nodes into one continuous sprouting trail ribbon. */
  trailGroupId?: string;
  /** Optional ribbon visual theme when rendered as a continuous sprouting trail. */
  trailStyle?: GroundTrailStyle;
  /** World units per second the zone travels. */
  velocity?: GridPoint;
  /** Optional boss particle slot override (e.g. `"bramble-web-zone"`). */
  visualParticleSlot?: string;
  /** Optional boss visual key owning custom particle art (e.g. `"mossroot-golem"`). */
  visualSourceKey?: string;
}

/** Temporary damage-absorbing shield active on the player (Sephiria Barrier / Crab Turtle Down). */
export interface PlayerBarrierState {
  amount: number;
  remainingSeconds: number;
  thornsDamage: number;
}

/** Empty inactive barrier state. */
export const EMPTY_BARRIER_STATE: PlayerBarrierState = {
  amount: 0,
  remainingSeconds: 0,
  thornsDamage: 0,
};

/** Active timed defensive states (reflect, damage reduction, parry counter, regen HoT, ARPG wards, and temporary stat buffs). */
export interface PlayerDefensiveState {
  ailmentImmuneRemainingSeconds?: number;
  deathWardRemainingSeconds?: number;
  directionalShieldAngleRad?: number;
  directionalShieldArcRad?: number;
  directionalShieldHp?: number;
  directionalShieldMaxHp?: number;
  directionalShieldRemainingSeconds?: number;
  evasionBonusRatio?: number;
  evasionRemainingSeconds?: number;
  fortifyDamageReduction: number;
  fortifyRemainingSeconds: number;
  frostArmorRemainingSeconds?: number;
  invulnRemainingSeconds?: number;
  manaShieldRatio?: number;
  manaShieldRemainingSeconds?: number;
  orbitShieldAngleRad?: number;
  orbitShieldCount?: number;
  orbitShieldRadius?: number;
  orbitShieldRemainingSeconds?: number;
  parryCounterDamageScale: number;
  parryManaRefund: number;
  parryRemainingSeconds: number;
  reflectDamageMultiplier: number;
  reflectRemainingSeconds: number;
  regenPerSecond: number;
  regenRemainingSeconds: number;
  /** Remaining duration of a sticky/web movement slow applied to the player. */
  slowRemainingSeconds?: number;
  /** Strength of the active sticky/web movement slow (`0`..`0.75`, e.g. `0.5` = 50% slower). */
  slowRatio?: number;
  tempAttackBonusRatio?: number;
  tempAttackRemainingSeconds?: number;
  tempAttackSpeedRatio?: number;
  tempAttackSpeedRemainingSeconds?: number;
  tempCritBonus?: number;
  tempDefenseBonus?: number;
  tempDefenseRemainingSeconds?: number;
  tempMaxHealthBonus?: number;
  tempMaxHealthRemainingSeconds?: number;
  tempMoveSpeedMaxSeconds?: number;
  tempMoveSpeedRatio?: number;
  tempMoveSpeedRemainingSeconds?: number;
}

/** Empty inactive defensive state. */
export const EMPTY_DEFENSIVE_STATE: PlayerDefensiveState = {
  ailmentImmuneRemainingSeconds: 0,
  deathWardRemainingSeconds: 0,
  directionalShieldAngleRad: 0,
  directionalShieldArcRad: 0,
  directionalShieldHp: 0,
  directionalShieldMaxHp: 0,
  directionalShieldRemainingSeconds: 0,
  evasionBonusRatio: 0,
  evasionRemainingSeconds: 0,
  fortifyDamageReduction: 0,
  fortifyRemainingSeconds: 0,
  frostArmorRemainingSeconds: 0,
  invulnRemainingSeconds: 0,
  manaShieldRatio: 0,
  manaShieldRemainingSeconds: 0,
  orbitShieldAngleRad: 0,
  orbitShieldCount: 0,
  orbitShieldRadius: 1.25,
  orbitShieldRemainingSeconds: 0,
  parryCounterDamageScale: 0,
  parryManaRefund: 0,
  parryRemainingSeconds: 0,
  reflectDamageMultiplier: 0,
  reflectRemainingSeconds: 0,
  regenPerSecond: 0,
  regenRemainingSeconds: 0,
  tempAttackBonusRatio: 0,
  tempAttackRemainingSeconds: 0,
  tempAttackSpeedRatio: 0,
  tempAttackSpeedRemainingSeconds: 0,
  tempCritBonus: 0,
  tempDefenseBonus: 0,
  tempDefenseRemainingSeconds: 0,
  tempMaxHealthBonus: 0,
  tempMaxHealthRemainingSeconds: 0,
  tempMoveSpeedMaxSeconds: 0,
  tempMoveSpeedRatio: 0,
  tempMoveSpeedRemainingSeconds: 0,
};

/** Effective temporary stat multipliers/bonuses derived from `PlayerDefensiveState`. */
export interface TempBuffBonuses {
  attackMultiplier: number;
  attackSpeedMultiplier: number;
  critChanceBonus: number;
  defenseBonus: number;
  maxHealthBonus: number;
  moveSpeedMultiplier: number;
}

/**
 * Computes active temporary stat bonuses from `PlayerDefensiveState`.
 * @param state - Active defensive/buff state
 * @returns Effective stat multipliers and flat bonuses
 */
export function getTempBuffBonuses(
  state: PlayerDefensiveState,
): TempBuffBonuses {
  const atkActive = (state.tempAttackRemainingSeconds ?? 0) > 0;
  const aspdActive = (state.tempAttackSpeedRemainingSeconds ?? 0) > 0;
  const defActive = (state.tempDefenseRemainingSeconds ?? 0) > 0;
  const hpActive = (state.tempMaxHealthRemainingSeconds ?? 0) > 0;
  const spdActive = (state.tempMoveSpeedRemainingSeconds ?? 0) > 0;
  const slowActive = (state.slowRemainingSeconds ?? 0) > 0;
  const slowFactor = slowActive
    ? Math.max(0.25, 1 - Math.min(0.75, state.slowRatio ?? 0.45))
    : 1;
  return {
    attackMultiplier: atkActive ? 1 + (state.tempAttackBonusRatio ?? 0) : 1,
    attackSpeedMultiplier: aspdActive
      ? 1 + (state.tempAttackSpeedRatio ?? 0)
      : 1,
    critChanceBonus: atkActive ? (state.tempCritBonus ?? 0) : 0,
    defenseBonus: defActive ? (state.tempDefenseBonus ?? 0) : 0,
    maxHealthBonus: hpActive ? (state.tempMaxHealthBonus ?? 0) : 0,
    moveSpeedMultiplier: Math.max(
      0.25,
      (spdActive ? 1 + (state.tempMoveSpeedRatio ?? 0) : 1) * slowFactor,
    ),
  };
}

/**
 * Applies a sticky/web movement slow to the player's defensive state (respecting
 * ailment immunity and keeping the strongest active slow & longest duration).
 * @param state - Current player defensive state
 * @param ratio - Slow fraction (`0`..`0.75`, e.g. `0.5` = 50% slower)
 * @param durationSeconds - Duration in seconds
 * @returns Updated `PlayerDefensiveState`
 */
export function applyPlayerSlow(
  state: PlayerDefensiveState,
  ratio: number,
  durationSeconds: number,
): PlayerDefensiveState {
  if ((state.ailmentImmuneRemainingSeconds ?? 0) > 0) {
    return state;
  }
  const clampedRatio = Math.max(0.1, Math.min(0.75, ratio));
  const curActive = (state.slowRemainingSeconds ?? 0) > 0;
  return {
    ...state,
    slowRatio: curActive
      ? Math.max(state.slowRatio ?? 0, clampedRatio)
      : clampedRatio,
    slowRemainingSeconds: Math.max(
      state.slowRemainingSeconds ?? 0,
      durationSeconds,
    ),
  };
}

/**
 * Checks whether a threat at `targetPos` approaches from inside a directional
 * shield arc centered on `shieldAngleRad`.
 * @param origin - Player world position
 * @param shieldAngleRad - Facing angle of the shield center
 * @param arcRad - Full angular width of the shield arc in radians
 * @param targetPos - Threat or projectile position
 * @returns True when the threat falls inside the shield arc
 */
export function isPointInsideShieldArc(
  origin: GridPoint,
  shieldAngleRad: number,
  arcRad: number,
  targetPos: GridPoint,
): boolean {
  const dx = targetPos.x - origin.x;
  const dy = targetPos.y - origin.y;
  if (Math.hypot(dx, dy) < 1e-4) return false;
  const targetAngle = Math.atan2(dy, dx);
  let diff = targetAngle - shieldAngleRad;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff) <= arcRad * 0.5;
}

/**
 * Computes world positions of all active revolving orbiting shield plates.
 * @param origin - Player world position
 * @param state - Active defensive state
 * @returns Array of orbiting shield plate positions
 */
export function getOrbitShieldPositions(
  origin: GridPoint,
  state: PlayerDefensiveState,
): GridPoint[] {
  const count = Math.max(0, Math.floor(state.orbitShieldCount ?? 0));
  if (count <= 0 || (state.orbitShieldRemainingSeconds ?? 0) <= 0) return [];
  const radius = Math.max(0.7, state.orbitShieldRadius ?? 1.25);
  const baseAngle = state.orbitShieldAngleRad ?? 0;
  const positions: GridPoint[] = [];
  for (let i = 0; i < count; i += 1) {
    const angle = baseAngle + (i * Math.PI * 2) / count;
    positions.push({
      x: origin.x + Math.cos(angle) * radius,
      y: origin.y + Math.sin(angle) * radius,
    });
  }
  return positions;
}

/** Discriminated effect payload executed by either an active ability slot or a passive trigger. */
export type AbilityEffect =
  | {
      /** Timed steps looked up in `evolutionSkills.ts` by ability ID. */
      kind: "evolution-skill";
    }
  | {
      /** Radial AoE burst scaling with Base ATK and/or Max HP (Crab Body Slam / Sephiria Cleave). */
      bluefireCurse?: BluefireCurseConfig;
      color: string;
      damageScale: number;
      hpScale?: number;
      /** Fallback push unit vector when an enemy sits directly on `pushFromOrigin`. */
      fallbackPushDir?: GridPoint;
      kind: "aoe-burst";
      /** Positive pushes away from the origin, negative pulls toward it. */
      knockbackDist?: number;
      /** When set with a positive knockback, guarantees enemies end up at least this far from the push origin. */
      minOuterPushRadius?: number;
      /** Optional contagious mycelium infection applied on burst impact. */
      myceliumInfect?: MyceliumInfectConfig;
      /** Optional fixed center point used for outward radial knockback instead of each burst spike position. */
      pushFromOrigin?: GridPoint;
      radius: number;
      /** Optional fixed width scale (world units) drawing one rising spire instead of splitting large radii into a cluster. */
      singleSpriteScale?: number;
      statusEffect?: MeleeStatusApplication;
      /** Optional single enemy target ID so targeted strikes/phantoms hit only their locked prey. */
      targetEnemyId?: string;
      /** Bonus damage against enemies already in a given state. */
      versus?: EvolutionVersus;
      /** Hand-drawn burst art that overrides the color-based default. */
      visualSlot?: string;
    }
  | {
      /** Grants temporary damage absorption + optional contact thorns (Sephiria Barrier / Crab Turtle Down). */
      amount: number;
      durationSeconds: number;
      kind: "barrier";
      thornsDamage?: number;
    }
  | {
      /** Drops a persistent ground hazard (Crab Spinnerets / Pedal Glands / Sephiria Flame Ground). */
      burnRadiusMultiplier?: number;
      color: string;
      damagePerTick: number;
      /** When true, `velocity` eases down toward zero over the zone's lifetime. */
      driftDecelerates?: boolean;
      durationSeconds: number;
      /** Multiplier applied to initial `radius` at the end of the zone's lifetime. */
      endRadiusRatio?: number;
      /** Keeps the zone centered on the player. */
      followPlayer?: boolean;
      kind: "ground-zone";
      /** Optional contagious mycelium infection applied to enemies in the zone. */
      myceliumInfect?: MyceliumInfectConfig;
      /** World units enemies are pulled toward the center each tick. */
      pullPerTick?: number;
      radius: number;
      /** Easing curve controlling how `radius` interpolates toward `endRadiusRatio`. */
      radiusEase?: "linear" | "rapid-grow";
      /** Number of consumed Echoes orbiting inside this zone as a burning ring. */
      ringEchoCount?: number;
      /** When true, spawns fading scorched path decals behind the traveling zone. */
      scorchTrail?: boolean;
      statusEffect?: MeleeStatusApplication;
      tickIntervalSeconds: number;
      /** World units per second the zone travels. */
      velocity?: GridPoint;
      visualSlot?: string;
      zoneKind: GroundHazardKind;
    }
  | {
      /** Auto-targets up to `maxTargets` enemies in range with instant lightning bolts (Sephiria Storm Cloud). */
      color: string;
      damageScale: number;
      kind: "lightning-zap";
      maxTargets: number;
      radius: number;
      statusEffect?: MeleeStatusApplication;
    }
  | {
      /** Fires a custom ranged projectile cast using `rangedProjectiles.ts`. */
      kind: "ranged-cast";
      modifiers: readonly ProjectileModifier[];
      /** Optional custom sprite visual set attached to every projectile spawned by this cast. */
      projectileVisualSet?: VisualSetDefinition;
    }
  | {
      /** Fires a custom close-up strike using `meleeSkills.ts`. */
      kind: "melee-cast";
      modifiers: readonly MeleeModifier[];
    }
  | {
      /** Summons a companion into the world with optional pack upgrades, statuses, and relation bonds. */
      archetypeId: CompanionArchetypeId;
      formation?: PackFormation;
      kind: "summon-companion";
      modifiers?: readonly CompanionModifier[];
      relations?: readonly CompanionRelationKind[];
      statuses?: readonly MeleeStatusApplication[];
    }
  | {
      /** Buffs all active companions with haste, frenzy, or shield, plus optional elemental status infusion. */
      buff: Omit<CompanionBuff, "remainingSeconds">;
      infuseStatuses?: readonly MeleeStatusApplication[];
      kind: "buff-companions";
    }
  | {
      /** Issues a Pack Command focus-target (or move-to) order, marking the target and hastening companions. */
      color: string;
      focusRadius: number;
      hasteSeconds?: number;
      kind: "command-companions";
      markKind?: EnemyMarkKind;
    }
  | {
      /** Recalls all living companions to formation, healing, cleansing stun, shielding, and pulsing a rally shockwave. */
      color: string;
      formation?: PackFormation;
      healRatio: number;
      kind: "rally-companions";
      shieldAmount: number;
      shockwaveRadius?: number;
    }
  | {
      /** Sacrifices the lowest-HP (or temporary) companion for an AoE burst and player recovery. */
      blastRadius: number;
      color: string;
      damageMultiplier: number;
      healRatio: number;
      kind: "sacrifice-companion";
      manaRestore?: number;
    }
  | {
      /** Merges 2+ living companions into an Alpha Fused Giant with combined stats and relations. */
      color: string;
      kind: "fuse-companions";
      synergyBonus: number;
    }
  | {
      /** Temporarily charms/possesses a nearby enemy to fight alongside your pack. */
      color: string;
      durationSeconds: number;
      kind: "possess-enemy";
      range: number;
    }
  | {
      /** Marks all enemies within `radius` (optional minor damage). */
      color: string;
      damageScale?: number;
      kind: "apply-mark";
      mark: MarkApplication;
      radius: number;
    }
  | {
      /** Detonates marks on enemies within `radius` for scaling burst + optional heal. */
      bonusDamageScale?: number;
      color: string;
      filterKind?: EnemyMarkKind;
      healPerConsumedStack?: number;
      kind: "detonate-marks";
      radius: number;
    }
  | {
      /** Activates a player-centered aura from `AURA_CATALOG`. */
      auraId: AuraCatalogId;
      kind: "activate-aura";
    }
  | {
      /** Instant flat + % Max HP heal with optional regeneration over time. */
      flatAmount: number;
      kind: "heal";
      percentMaxHp?: number;
      regenDurationSeconds?: number;
      regenPerSecond?: number;
    }
  | {
      /** Reflects enemy projectiles back as player projectiles and reflects melee hits. */
      damageMultiplier: number;
      durationSeconds: number;
      kind: "reflect-ward";
    }
  | {
      /** Reduces incoming damage by `damageReductionRatio` (`0..0.75`) + optional barrier. */
      barrierAmount?: number;
      damageReductionRatio: number;
      durationSeconds: number;
      kind: "fortify";
    }
  | {
      /** Brief parry window that negates the next hit, counters with a stun burst, and refunds mana. */
      counterDamageScale: number;
      durationSeconds: number;
      kind: "parry-stance";
      manaRefund: number;
    }
  | {
      /** Purifies ailments, grants brief ailment immunity, and restores a burst of HP. */
      ailmentImmuneDurationSeconds: number;
      healAmount: number;
      kind: "cleanse";
    }
  | {
      /** Brief total damage immunity (stasis / crystal aegis). */
      durationSeconds: number;
      kind: "invulnerability";
    }
  | {
      /** Damage reduction + barrier + radial chill burst that chills attackers on hit. */
      barrierAmount: number;
      chillDurationSeconds: number;
      damageReductionRatio: number;
      durationSeconds: number;
      kind: "frost-armor";
      pulseRadius: number;
    }
  | {
      /** Radial knockback wave pushing enemies back, vaporizing enemy shots, and granting a brief barrier. */
      barrierAmount: number;
      kind: "denial-wave";
      knockbackDist: number;
      radius: number;
    }
  | {
      /** Last-stand ward preventing the next lethal hit, restoring HP, and granting brief immunity. */
      durationSeconds: number;
      healRatio: number;
      kind: "death-ward";
    }
  | {
      /** Heightened dodge chance that refunds mana on each evaded hit. */
      durationSeconds: number;
      evasionBonusRatio: number;
      kind: "evasion-veil";
      manaRefundOnEvade: number;
    }
  | {
      /** Redirects a fraction of post-mitigation incoming damage to MP instead of HP. */
      durationSeconds: number;
      kind: "mana-shield";
      redirectRatio: number;
    }
  | {
      /** Temporarily boosts one or more player stats (Max HP, Move Speed, Attack Speed, ATK, Crit, DEF). */
      attackBonusRatio?: number;
      attackSpeedRatio?: number;
      critBonus?: number;
      defenseBonus?: number;
      durationSeconds: number;
      kind: "stat-buff";
      label: string;
      maxHealthFlat?: number;
      maxHealthRatio?: number;
      moveSpeedRatio?: number;
    }
  | {
      /** Curved moving shield barrier that follows your aim, blocks frontal projectiles, and mitigates frontal melee hits. */
      arcRad: number;
      durationSeconds: number;
      kind: "directional-shield";
      shieldHp: number;
    }
  | {
      /** Revolving physical shield plates orbiting around you that intercept and shatter incoming enemy projectiles. */
      count: number;
      durationSeconds: number;
      kind: "orbiting-shields";
      radius: number;
    };

/** Slotted active ability definition (mapped to ability bar slots 1–3). */
export interface ActiveAbilityDefinition {
  /** Original weapon identity, including beams without weapon nodes. */
  weaponKey?: import("./weaponGems/types").WeaponBaseKey;
  color: string;
  /** Optional authored content definition identifier bound to this ability. */
  contentDefId?: string;
  cooldownSeconds: number;
  description: string;
  effect: AbilityEffect;
  /** Optional safe HUD icon URL (never a `data:` URL). */
  iconUrl?: string;
  id: string;
  manaCost: number;
  /** Optional multi-charge capacity (`> 1` enables charge-refund loops). */
  maxCharges?: number;
  name: string;
  /** Optional JSON-safe `PowerRecipe` executed by the unified Power Lab spine. */
  powerRecipe?: PowerRecipe;
  /** Optional renderer-neutral visual set attached to spawned projectiles/VFX. */
  visualSet?: VisualSetDefinition;
}

/** Combat event that fires a passive trigger / artifact proc. */
export type TriggerCondition =
  | "on-crit"
  | "on-detonate"
  | "on-dodge"
  | "on-hit"
  | "on-hurt"
  | "on-kill"
  | "on-perfect-dodge"
  | "periodic";

/** Passive trigger / artifact proc (Sephiria Storm Cloud, Crab Jet / Revenge, Dungreed procs). */
export interface PassiveTriggerDefinition {
  /** Probability `[0..1]` when condition fires (defaults to `1`). */
  chance?: number;
  cooldownSeconds: number;
  description: string;
  effect: AbilityEffect;
  id: string;
  /** Required only when `trigger === "periodic"`. */
  intervalSeconds?: number;
  name: string;
  trigger: TriggerCondition;
}

/** Ready-to-use active ability catalog inspired by Sephiria, Dungreed, and Everything is Crab. */
export const ABILITY_CATALOG = {
  "arcane-cloak": {
    color: "#3b82f6",
    cooldownSeconds: 7.5,
    description:
      "Redirect 50% of incoming damage to Mana instead of Health for 5s.",
    effect: {
      durationSeconds: 5.0,
      kind: "mana-shield",
      redirectRatio: 0.5,
    },
    id: "arcane-cloak",
    manaCost: 16,
    name: "Mana Shield",
  },
  "battle-frenzy": {
    color: "#f59e0b",
    cooldownSeconds: 8.0,
    description: "Increase attack speed by +50% for 6s.",
    effect: {
      attackSpeedRatio: 0.5,
      durationSeconds: 6.0,
      kind: "stat-buff",
      label: "Attack Speed Up",
    },
    id: "battle-frenzy",
    manaCost: 18,
    name: "Attack Speed Up",
  },
  "body-slam": {
    color: "#f97316",
    cooldownSeconds: 4.0,
    description:
      "Slam the ground for heavy radial damage scaling with ATK and Max HP, stunning nearby foes.",
    effect: {
      color: "#f97316",
      damageScale: 1.4,
      hpScale: 0.15,
      kind: "aoe-burst",
      knockbackDist: 1.6,
      radius: 3.1,
      statusEffect: { durationSeconds: 0.9, kind: "stun", magnitude: 1 },
    },
    id: "body-slam",
    manaCost: 24,
    name: "Body Slam",
  },
  "chain-bolt": {
    color: "#38bdf8",
    cooldownSeconds: 3.0,
    description:
      "Hurl a crackling bolt that chains to up to 3 nearby enemies on impact.",
    effect: {
      kind: "ranged-cast",
      modifiers: [
        {
          bounceRadius: 5.5,
          damageFalloff: 0.85,
          kind: "chain",
          maxBounces: 3,
        },
        { kind: "speed", multiplier: 1.25 },
      ],
    },
    id: "chain-bolt",
    manaCost: 18,
    maxCharges: 2,
    name: "Chain Bolt",
  },
  "crimson-detonate": {
    color: "#e11d48",
    cooldownSeconds: 4.2,
    description:
      "Detonate all marks on nearby enemies for heavy scaling burst damage, healing +4 HP per stack popped.",
    effect: {
      bonusDamageScale: 1.25,
      color: "#e11d48",
      healPerConsumedStack: 4,
      kind: "detonate-marks",
      radius: 5.2,
    },
    id: "crimson-detonate",
    manaCost: 22,
    name: "Crimson Detonate",
  },
  "crystal-aegis": {
    color: "#facc15",
    cooldownSeconds: 10.0,
    description: "Block all incoming damage for 1.8s.",
    effect: {
      durationSeconds: 1.8,
      kind: "invulnerability",
    },
    id: "crystal-aegis",
    manaCost: 26,
    name: "Invulnerable",
  },
  "denial-wave": {
    color: "#06b6d4",
    cooldownSeconds: 5.5,
    description:
      "Push enemies back in a 4.0m ring, clear enemy shots, and gain a 15-HP shield.",
    effect: {
      barrierAmount: 15,
      kind: "denial-wave",
      knockbackDist: 2.6,
      radius: 4.0,
    },
    id: "denial-wave",
    manaCost: 18,
    name: "Pushback Wave",
  },
  "ember-halo": {
    color: "#f97316",
    cooldownSeconds: 7.5,
    description:
      "Ignite a 7s Ember Halo aura that scorches and burns nearby enemies.",
    effect: { auraId: "ember-halo-aura", kind: "activate-aura" },
    id: "ember-halo",
    manaCost: 22,
    name: "Ember Halo",
  },
  "flame-ground": {
    color: "#ef4444",
    cooldownSeconds: 5.5,
    description:
      "Scorch the ground beneath you for 4s, burning every enemy that crosses the embers.",
    effect: {
      color: "#f97316",
      damagePerTick: 8,
      durationSeconds: 4.0,
      kind: "ground-zone",
      radius: 2.6,
      statusEffect: { durationSeconds: 2.5, kind: "burn", magnitude: 6 },
      tickIntervalSeconds: 0.5,
      zoneKind: "flame",
    },
    id: "flame-ground",
    manaCost: 22,
    name: "Flame Ground",
  },
  "frost-armor": {
    color: "#7dd3fc",
    cooldownSeconds: 7.0,
    description:
      "35% less damage + 25 shield for 5s; chills nearby foes and any attacker who hits you.",
    effect: {
      barrierAmount: 25,
      chillDurationSeconds: 3.0,
      damageReductionRatio: 0.35,
      durationSeconds: 5.0,
      kind: "frost-armor",
      pulseRadius: 2.8,
    },
    id: "frost-armor",
    manaCost: 22,
    name: "Ice Shield",
  },
  "frost-veil": {
    color: "#38bdf8",
    cooldownSeconds: 6.0,
    description:
      "Awaken a persistent Frost Veil aura that damages, slows, and chills enemies around you.",
    effect: { auraId: "frost-veil-aura", kind: "activate-aura" },
    id: "frost-veil",
    manaCost: 20,
    name: "Frost Veil",
  },
  "heroic-tonic": {
    color: "#10b981",
    cooldownSeconds: 12.0,
    description:
      "5s boost: +25 Max HP (+heal), +25% move speed, +25% attack speed, +20% ATK, +6 DEF.",
    effect: {
      attackBonusRatio: 0.2,
      attackSpeedRatio: 0.25,
      defenseBonus: 6,
      durationSeconds: 5.0,
      kind: "stat-buff",
      label: "All-Stats Brew",
      maxHealthFlat: 25,
      moveSpeedRatio: 0.25,
    },
    id: "heroic-tonic",
    manaCost: 30,
    name: "All-Stats Brew",
  },
  "ink-brand": {
    color: "#6366f1",
    cooldownSeconds: 2.2,
    description:
      "Brand nearby enemies with 2 stacks of Ink Mark (6s), priming them for detonation.",
    effect: {
      color: "#6366f1",
      damageScale: 0.45,
      kind: "apply-mark",
      mark: {
        damageScalePerStack: 0.75,
        durationSeconds: 6.0,
        kind: "ink-mark",
        maxStacks: 5,
        stacks: 2,
      },
      radius: 4.4,
    },
    id: "ink-brand",
    manaCost: 14,
    maxCharges: 2,
    name: "Ink Brand",
  },
  "iron-bastion": {
    color: "#94a3b8",
    cooldownSeconds: 6.5,
    description:
      "Fortify for 4.5s, reducing incoming damage by 45% and gaining a 20-HP barrier.",
    effect: {
      barrierAmount: 20,
      damageReductionRatio: 0.45,
      durationSeconds: 4.5,
      kind: "fortify",
    },
    id: "iron-bastion",
    manaCost: 18,
    name: "Iron Bastion",
  },
  "mending-bloom": {
    color: "#4ade80",
    cooldownSeconds: 7.0,
    description:
      "Restore 18 HP + 12% Max HP immediately, plus 5 HP/s regeneration for 4s.",
    effect: {
      flatAmount: 18,
      kind: "heal",
      percentMaxHp: 0.12,
      regenDurationSeconds: 4.0,
      regenPerSecond: 5,
    },
    id: "mending-bloom",
    manaCost: 24,
    name: "Mending Bloom",
  },
  "mirror-ward": {
    color: "#38bdf8",
    cooldownSeconds: 5.5,
    description:
      "Surround yourself in a reflective ward for 2.5s, bouncing projectiles & melee strikes back at 150% damage.",
    effect: {
      damageMultiplier: 1.5,
      durationSeconds: 2.5,
      kind: "reflect-ward",
    },
    id: "mirror-ward",
    manaCost: 20,
    name: "Mirror Ward",
  },
  "mist-veil": {
    color: "#14b8a6",
    cooldownSeconds: 7.0,
    description:
      "+50% dodge chance for 4s; refunds +8 MP each time you dodge a hit.",
    effect: {
      durationSeconds: 4.0,
      evasionBonusRatio: 0.5,
      kind: "evasion-veil",
      manaRefundOnEvade: 8,
    },
    id: "mist-veil",
    manaCost: 16,
    name: "Dodge Veil",
  },
  "orbiting-shields": {
    color: "#f59e0b",
    cooldownSeconds: 8.0,
    description:
      "Summon 3 spinning shield plates around you for 7s; each blocks one incoming shot.",
    effect: {
      count: 3,
      durationSeconds: 7.0,
      kind: "orbiting-shields",
      radius: 1.25,
    },
    id: "orbiting-shields",
    manaCost: 22,
    name: "Spinning Shields",
  },
  "pack-command": {
    color: "#f59e0b",
    cooldownSeconds: 3.5,
    description:
      "Mark a target in your aim direction, commanding all companions to focus-fire with Pack Tactics haste.",
    effect: {
      color: "#f59e0b",
      focusRadius: 10.5,
      hasteSeconds: 3.0,
      kind: "command-companions",
      markKind: "ink-mark",
    },
    id: "pack-command",
    manaCost: 12,
    name: "Pack Mark",
  },
  "pack-frenzy": {
    color: "#eab308",
    cooldownSeconds: 7.0,
    description:
      "Surge all active companions with +45% damage and bonus crit chance for 4s.",
    effect: {
      buff: { durationSeconds: 4.0, kind: "frenzy", magnitude: 0.45 },
      kind: "buff-companions",
    },
    id: "pack-frenzy",
    manaCost: 20,
    name: "Pack Frenzy",
  },
  "pack-fuse": {
    color: "#a855f7",
    cooldownSeconds: 10.0,
    description:
      "Merge 2 or more active companions into an Alpha Fused Giant with combined stats, statuses, and bonds.",
    effect: {
      color: "#a855f7",
      kind: "fuse-companions",
      synergyBonus: 1.3,
    },
    id: "pack-fuse",
    manaCost: 30,
    name: "Alpha Fusion",
  },
  "pack-possess": {
    color: "#ec4899",
    cooldownSeconds: 8.5,
    description:
      "Charm a nearby foe in your aim direction, turning it into a temporary pack ally for 5s.",
    effect: {
      color: "#ec4899",
      durationSeconds: 5.0,
      kind: "possess-enemy",
      range: 8.5,
    },
    id: "pack-possess",
    manaCost: 26,
    name: "Charm Foe",
  },
  "pack-rally": {
    color: "#10b981",
    cooldownSeconds: 5.5,
    description:
      "Recall all companions to tight formation, healing 35% HP, cleansing stun, granting shields, and pulsing a knockback wave.",
    effect: {
      color: "#10b981",
      healRatio: 0.35,
      kind: "rally-companions",
      shieldAmount: 24,
      shockwaveRadius: 2.8,
    },
    id: "pack-rally",
    manaCost: 16,
    name: "Pack Rally",
  },
  "pack-sacrifice": {
    color: "#ef4444",
    cooldownSeconds: 6.5,
    description:
      "Detonate your weakest (or temporary) companion in a massive blast, restoring health and mana.",
    effect: {
      blastRadius: 3.8,
      color: "#ef4444",
      damageMultiplier: 3.2,
      healRatio: 0.35,
      kind: "sacrifice-companion",
      manaRestore: 20,
    },
    id: "pack-sacrifice",
    manaCost: 10,
    name: "Soul Sacrifice",
  },
  "purify-pulse": {
    color: "#6ee7b7",
    cooldownSeconds: 6.5,
    description:
      "Cleanse debuffs, gain 3s immunity, and restore a quick burst of HP.",
    effect: {
      ailmentImmuneDurationSeconds: 3.0,
      healAmount: 16,
      kind: "cleanse",
    },
    id: "purify-pulse",
    manaCost: 18,
    name: "Cleanse",
  },
  "recall-blade": {
    color: "#a855f7",
    cooldownSeconds: 2.8,
    description:
      "Hurl a tethered blade; recast within 1.6s to yank it back through enemies for 125% damage.",
    effect: {
      kind: "ranged-cast",
      modifiers: [
        {
          kind: "recall",
          recallWindowSeconds: 1.6,
          resetHitsOnRecall: true,
          returnCatchRadius: 0.8,
          returnDamageMultiplier: 1.25,
          returnSpeedMultiplier: 1.35,
        },
        { bonusTargets: 2, kind: "pierce" },
      ],
    },
    id: "recall-blade",
    manaCost: 16,
    name: "Recall Blade",
  },
  "riposte-guard": {
    color: "#facc15",
    cooldownSeconds: 4.0,
    description:
      "Enter a 0.9s parry stance: negates the next hit, counters with a stunning shockwave, and refunds 20 MP.",
    effect: {
      counterDamageScale: 1.8,
      durationSeconds: 0.9,
      kind: "parry-stance",
      manaRefund: 20,
    },
    id: "riposte-guard",
    manaCost: 12,
    name: "Riposte Guard",
  },
  "sanctuary-ring": {
    color: "#22c55e",
    cooldownSeconds: 8.0,
    description:
      "Project a 6s Sanctuary aura granting +3 Defense and healing you & companions.",
    effect: { auraId: "sanctuary-aura", kind: "activate-aura" },
    id: "sanctuary-ring",
    manaCost: 24,
    name: "Healing Ring",
  },
  "shatter-throw": {
    color: "#f59e0b",
    cooldownSeconds: 3.4,
    description: "Throw a volatile shard that splits into 3 splinters on hit.",
    effect: {
      kind: "ranged-cast",
      modifiers: [
        {
          damageMultiplier: 0.55,
          kind: "split",
          splitCount: 3,
          splitRangeMultiplier: 0.55,
          splitSpreadRad: 1.15,
        },
      ],
    },
    id: "shatter-throw",
    manaCost: 18,
    name: "Shatter Throw",
  },
  "spider-web": {
    color: "#94a3b8",
    cooldownSeconds: 5.0,
    description:
      "Deploy a sticky cobweb zone that heavily slows and traps enemies inside.",
    effect: {
      color: "#cbd5e1",
      damagePerTick: 3,
      durationSeconds: 5.0,
      kind: "ground-zone",
      radius: 2.8,
      statusEffect: { durationSeconds: 2.2, kind: "chill", magnitude: 0.55 },
      tickIntervalSeconds: 0.75,
      zoneKind: "web",
    },
    id: "spider-web",
    manaCost: 18,
    name: "Spinneret Web",
  },
  "stone-skin": {
    color: "#78716c",
    cooldownSeconds: 7.5,
    description: "Increase flat Defense by +12 for 6s to shrug off hits.",
    effect: {
      defenseBonus: 12,
      durationSeconds: 6.0,
      kind: "stat-buff",
      label: "Defense Up",
    },
    id: "stone-skin",
    manaCost: 16,
    name: "Defense Up",
  },
  "storm-zap": {
    color: "#38bdf8",
    cooldownSeconds: 3.2,
    description:
      "Call down chain lightning striking up to 3 nearby enemies and briefly stunning them.",
    effect: {
      color: "#38bdf8",
      damageScale: 1.5,
      kind: "lightning-zap",
      maxTargets: 3,
      radius: 5.5,
      statusEffect: { durationSeconds: 0.6, kind: "stun", magnitude: 1 },
    },
    id: "storm-zap",
    manaCost: 25,
    name: "Storm Bolt",
  },
  "summon-wisp": {
    color: "#fb923c",
    cooldownSeconds: 6.0,
    description: "Summon an Ember Wisp companion that hurls burning bolts.",
    effect: {
      archetypeId: "ember-wisp",
      kind: "summon-companion",
    },
    id: "summon-wisp",
    manaCost: 28,
    name: "Call Ember Wisp",
  },
  "turtle-barrier": {
    color: "#22c55e",
    cooldownSeconds: 6.0,
    description:
      "Raise a thorny carapace barrier absorbing 35 damage for 5s and reflecting 10 damage to attackers.",
    effect: {
      amount: 35,
      durationSeconds: 5.0,
      kind: "barrier",
      thornsDamage: 10,
    },
    id: "turtle-barrier",
    manaCost: 20,
    name: "Turtle Barrier",
  },
  "undying-ward": {
    color: "#c084fc",
    cooldownSeconds: 12.0,
    description:
      "For 8s, the next lethal hit leaves you standing with 30% Max HP and brief immunity.",
    effect: {
      durationSeconds: 8.0,
      healRatio: 0.3,
      kind: "death-ward",
    },
    id: "undying-ward",
    manaCost: 28,
    name: "Last Stand",
  },
  "vanguard-shield": {
    color: "#38bdf8",
    cooldownSeconds: 6.5,
    description:
      "Raise a curved 120° moving shield following your aim for 5s, blocking shots and absorbing 60 frontal damage.",
    effect: {
      arcRad: 2.1,
      durationSeconds: 5.0,
      kind: "directional-shield",
      shieldHp: 60,
    },
    id: "vanguard-shield",
    manaCost: 20,
    name: "Front Shield",
  },
  "vitality-surge": {
    color: "#ef4444",
    cooldownSeconds: 9.0,
    description:
      "Temporarily raise Max HP by +40 (or +35%) for 8s and heal by the bonus.",
    effect: {
      durationSeconds: 8.0,
      kind: "stat-buff",
      label: "Max Health Up",
      maxHealthFlat: 40,
      maxHealthRatio: 0.35,
    },
    id: "vitality-surge",
    manaCost: 20,
    name: "Max Health Up",
  },
  "war-cry": {
    color: "#dc2626",
    cooldownSeconds: 8.5,
    description: "Increase ATK by +40% and Crit Chance by +20% for 6s.",
    effect: {
      attackBonusRatio: 0.4,
      critBonus: 0.2,
      durationSeconds: 6.0,
      kind: "stat-buff",
      label: "Attack Up",
    },
    id: "war-cry",
    manaCost: 20,
    name: "Attack Up",
  },
  "windrush-haste": {
    color: "#0ea5e9",
    cooldownSeconds: 7.0,
    description: "Increase max movement speed by +50% for 6s.",
    effect: {
      durationSeconds: 6.0,
      kind: "stat-buff",
      label: "Move Speed Up",
      moveSpeedRatio: 0.5,
    },
    id: "windrush-haste",
    manaCost: 16,
    name: "Move Speed Up",
  },
} satisfies Record<string, ActiveAbilityDefinition>;

/** Canonical active ability keys. */
export type ActiveAbilityId = keyof typeof ABILITY_CATALOG;

/** Ready-to-use passive trigger / artifact proc catalog. */
export const PASSIVE_TRIGGER_CATALOG = {
  "jet-slime-dodge": {
    cooldownSeconds: 1.2,
    description:
      "Dodging leaves behind a toxic slime puddle that slows and damages pursuers.",
    effect: {
      color: "#84cc16",
      damagePerTick: 6,
      durationSeconds: 3.2,
      kind: "ground-zone",
      radius: 1.9,
      statusEffect: { durationSeconds: 2.0, kind: "chill", magnitude: 0.45 },
      tickIntervalSeconds: 0.5,
      zoneKind: "poison",
    },
    id: "jet-slime-dodge",
    name: "Jet Secretion",
    trigger: "on-dodge",
  },
  "on-kill-nova": {
    cooldownSeconds: 0.8,
    description: "Defeating an enemy triggers a fiery shockwave around you.",
    effect: {
      color: "#f97316",
      damageScale: 0.9,
      kind: "aoe-burst",
      knockbackDist: 0.9,
      radius: 2.8,
      statusEffect: { durationSeconds: 2.0, kind: "burn", magnitude: 4 },
    },
    id: "on-kill-nova",
    name: "Volatile Kill",
    trigger: "on-kill",
  },
  "storm-cloud-trigger": {
    cooldownSeconds: 2.0,
    description:
      "A floating storm cloud periodically strikes the nearest enemy with lightning every 2s.",
    effect: {
      color: "#38bdf8",
      damageScale: 1.1,
      kind: "lightning-zap",
      maxTargets: 1,
      radius: 5.5,
    },
    id: "storm-cloud-trigger",
    intervalSeconds: 2.0,
    name: "Storm Cloud",
    trigger: "periodic",
  },
  "thorns-revenge": {
    cooldownSeconds: 3.0,
    description:
      "Taking damage automatically raises a brief 20-HP thorny barrier.",
    effect: {
      amount: 20,
      durationSeconds: 3.0,
      kind: "barrier",
      thornsDamage: 8,
    },
    id: "thorns-revenge",
    name: "Spiny Shell",
    trigger: "on-hurt",
  },
} satisfies Record<string, PassiveTriggerDefinition>;

/** Canonical passive trigger keys. */
export type PassiveTriggerId = keyof typeof PASSIVE_TRIGGER_CATALOG;

/**
 * Absorbs incoming damage against an active `PlayerBarrierState`, returning
 * the remaining HP damage, updated barrier, and any thorns damage to reflect.
 * @param barrier - Current player barrier state
 * @param incomingDamage - Raw incoming enemy damage
 * @returns Unabsorbed damage, updated barrier, and reflected thorns damage
 */
export function absorbDamageWithBarrier(
  barrier: PlayerBarrierState,
  incomingDamage: number,
): {
  nextBarrier: PlayerBarrierState;
  remainingDamage: number;
  thornsReflected: number;
} {
  if (
    barrier.amount <= 0 ||
    barrier.remainingSeconds <= 0 ||
    incomingDamage <= 0
  ) {
    return {
      nextBarrier: barrier,
      remainingDamage: incomingDamage,
      thornsReflected: 0,
    };
  }
  const absorbed = Math.min(barrier.amount, incomingDamage);
  const nextAmount = barrier.amount - absorbed;
  return {
    nextBarrier:
      nextAmount > 0
        ? { ...barrier, amount: nextAmount }
        : { ...EMPTY_BARRIER_STATE },
    remainingDamage: incomingDamage - absorbed,
    thornsReflected: barrier.thornsDamage,
  };
}
