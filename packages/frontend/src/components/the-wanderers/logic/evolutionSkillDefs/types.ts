import type { AffinityPath } from "../../data/regionContent";
import type { MeleeStatusEffectId } from "../meleeSkills";
import type { MovementMechanicKind } from "../movementMechanics";
import type { ExtendedProjectileBehavior } from "../projectileBehaviors";
import type { ProjectileModifier } from "../rangedProjectiles";

/**
 * Evolution skill book.
 *
 * Every element shares one lasting object, its Echo: Ember ignites orbiting
 * Wisps, Frost leaves Crystals and Earth plants Seeds. Movement skills create
 * Echoes and class abilities trigger them, so any movement of an element works
 * with any class ability of that element, whichever tier each one came from.
 *
 * All damage is a ratio of current Attack. Never author flat damage here, or the
 * skill stops keeping up as soon as the player gains levels.
 */

/** Hand-drawn VFX slots stored under `public/the-wanderers/vfx/evolution-skills/`. */
export const EVOLUTION_VFX_SLOTS = [
  "evo-aegis",
  "evo-aurora",
  "evo-basalt",
  "evo-beast-form",
  "evo-beast-shift",
  "evo-blizzard",
  "evo-bluefire",
  "evo-briar-snare",
  "evo-cinder",
  "evo-crag-boulder",
  "evo-crag-burst",
  "evo-crag-roll-shell",
  "evo-crystal",
  "evo-fissure",
  "evo-frost-star",
  "evo-guillotine-blade",
  "evo-ice-spires",
  "evo-lava-pool",
  "evo-meteor",
  "evo-mirror",
  "evo-mushrooms",
  "evo-mycelium-bloom",
  "evo-mycelium-court",
  "evo-mycelium-wave",
  "evo-obelisk",
  "evo-obelisk-shatter",
  "evo-obelisk-shell",
  "evo-petals",
  "evo-phoenix",
  "evo-quake-crater",
  "evo-quake-wave",
  "evo-reap",
  "evo-roots",
  "evo-seed",
  "evo-snare",
  "evo-solstice-burst",
  "evo-solstice-day-petal",
  "evo-solstice-night-petal",
  "evo-spores",
  "evo-stone",
  "evo-sun",
  "evo-tectonic-burst",
  "evo-tectonic-line",
  "evo-worldtree",
  "evo-worldtree-canopy",
] as const;

/** One hand-drawn evolution VFX slot. */
export type EvolutionVfxSlot = (typeof EVOLUTION_VFX_SLOTS)[number];

/** Generated sound cues. Each doubles as its Workshop audio clip ID. */
export const EVOLUTION_CUES = [
  "evo-aurora",
  "evo-blizzard",
  "evo-boulder-clack",
  "evo-boulder-crumble",
  "evo-bramble",
  "evo-briar-ambush",
  "evo-cinder-plant",
  "evo-cinder-pop",
  "evo-citadel-ward",
  "evo-crag-charge",
  "evo-crag-detonate",
  "evo-crag-stomp",
  "evo-crystal-plant",
  "evo-crystal-pop",
  "evo-curse",
  "evo-erupt",
  "evo-freeze",
  "evo-glacier",
  "evo-guillotine",
  "evo-ironwood-crown",
  "evo-magma",
  "evo-meteor",
  "evo-monolith-charge",
  "evo-monolith-crash",
  "evo-monolith-launch",
  "evo-move-ember",
  "evo-move-frost",
  "evo-move-verdant",
  "evo-obelisk",
  "evo-obelisk-shatter",
  "evo-petals",
  "evo-phoenix",
  "evo-quake",
  "evo-reap",
  "evo-seed-bloom",
  "evo-seed-plant",
  "evo-shards",
  "evo-spores",
  "evo-stag-charge",
  "evo-sun",
  "evo-tectonic-burst",
  "evo-tectonic-tear",
  "evo-worldtree",
] as const;

/** One evolution sound cue. */
export type EvolutionCue = (typeof EVOLUTION_CUES)[number];

/** Status rider. `power` is damage per second as a ratio of Attack, or the slow ratio for chill. */
export interface EvolutionStatus {
  kind: MeleeStatusEffectId;
  power: number;
  seconds: number;
}

/** Bonus damage against enemies already in a given state. */
export interface EvolutionVersus {
  /** Removes the status after the hit, so the payoff has to be set up again. */
  consume?: boolean;
  multiplier: number;
  state: "burn" | "chill" | "poison" | "wounded";
}

/** Contagious mycelium infection rider scaled from Attack that spreads across nearby enemies. */
export interface EvolutionInfect {
  /** Power multiplier carried into the next corpse-explosion cascade (`1` → `0.5` → `0.25`...). */
  cascadePower?: number;
  /** Damage per second as a ratio of Attack. */
  damagePerSecondRatio: number;
  /** Maximum hop count to neighboring enemies. */
  generations: number;
  /** Duration on each infected host in seconds. */
  seconds: number;
  /** World-unit reach for infecting nearby neighbors. */
  spreadRadius: number;
}

/** Optional signature payoff triggered when the player dashes into a Frost Crystal Pylon. */
export type FrostPylonShatterExtra =
  | {
      kind: "burst";
      push?: number;
      radius: number;
      scale: number;
      status?: EvolutionStatus;
      versus?: EvolutionVersus;
      vfx?: EvolutionVfxSlot;
    }
  | {
      kind: "ward";
      healthRatio: number;
      seconds: number;
      vfx?: EvolutionVfxSlot;
    }
  | {
      every: number;
      kind: "zone";
      pull?: number;
      radius: number;
      seconds: number;
      status?: EvolutionStatus;
      tick: number;
      vfx?: EvolutionVfxSlot;
    }
  | {
      clearPush: number;
      clearRadius: number;
      healRatio: number;
      kind: "aegis";
      vfx?: EvolutionVfxSlot;
      wardRatio: number;
      wardSeconds: number;
    }
  | {
      hasteRatio: number;
      hasteSeconds: number;
      kind: "haste-wave";
      push?: number;
      radius: number;
      scale: number;
      status?: EvolutionStatus;
      vfx?: EvolutionVfxSlot;
    }
  | {
      kind: "zap";
      radius: number;
      scale: number;
      status?: EvolutionStatus;
      targets: number;
      vfx?: EvolutionVfxSlot;
    }
  | {
      delaySeconds: number;
      homing?: boolean;
      kind: "echo-volley";
      shardCount: number;
      shardScale: number;
      vfx?: EvolutionVfxSlot;
    };

/** Configuration for a floating Frost Crystal Pylon planted by a Frost ability. */
export interface FrostPylonSpec {
  /** Chill duration in seconds applied by auto-fired crystal bolts (default `2.5`). */
  boltChillSeconds?: number;
  /** Chill slow ratio applied by auto-fired crystal bolts (default `0.35`). */
  boltChillSlow?: number;
  /** Whether auto-fired crystal bolts home onto enemies. */
  boltHoming?: boolean;
  /** Damage ratio of Attack per auto-fired crystal bolt (default `0.22`). */
  boltScale?: number;
  /** Optional extra effect triggered when the player dashes into this pylon. */
  extraShatter?: FrostPylonShatterExtra;
  /** Health lost by this Frost Crystal Pylon each time it auto-fires a bolt (default `20`). */
  fireHealthCost?: number;
  /** Seconds between automatic crystal bolts (default `1.05`). */
  fireIntervalSeconds?: number;
  /** Target acquisition range for auto-fired crystal bolts (default `7.5`). */
  fireRange?: number;
  /** Maximum duration in seconds before this pylon expires (capped at `30`s). */
  lifetimeSeconds?: number;
  /** Maximum Health of this Frost Crystal Pylon (default `100`). */
  maxHealth?: number;
  /** Whether dash-shatter shards home onto nearby enemies. */
  shatterHoming?: boolean;
  /** Knockback multiplier on dash-shatter shards. */
  shatterKnockback?: number;
  /** Extra pierce count on dash-shatter shards. */
  shatterPierce?: number;
  /** Number of ice shards fired in 360° when dashed into (default `8`). */
  shatterShardCount?: number;
  /** Damage ratio of Attack per dash-shatter shard (default `0.45`). */
  shatterShardScale?: number;
  /** Optional VFX override on dash-shatter (default `"evo-frost-star"`). */
  shatterVfx?: EvolutionVfxSlot;
}

/** Default turret & dash-shatter tuning for a Frost Crystal Pylon. */
export const DEFAULT_FROST_PYLON_SPEC = {
  boltChillSeconds: 2.5,
  boltChillSlow: 0.35,
  boltScale: 0.22,
  fireHealthCost: 20,
  fireIntervalSeconds: 1.05,
  fireRange: 7.5,
  maxHealth: 100,
  shatterShardCount: 8,
  shatterShardScale: 0.45,
} as const;

/** One thing a skill can do at a point. */
export type EvolutionStrike =
  | {
      /** Optional contagious mycelium infection rider applied on hit. */
      infect?: EvolutionInfect;
      kind: "burst";
      /** Positive pushes away from the point, negative pulls toward it. */
      /** Ensures hit enemies are pushed out to at least this distance from `pushFromCenter` origin. */
      minOuterPushRadius?: number;
      push?: number;
      /** Pushes hit enemies radially away from the cast center instead of each ring spike. */
      pushFromCenter?: boolean;
      radius: number;
      /** Hit damage as a ratio of Attack. */
      scale: number;
      /** Optional fixed width scale (world units) drawing one rising spire instead of splitting large radii into a cluster. */
      singleSpriteScale?: number;
      status?: EvolutionStatus;
      versus?: EvolutionVersus;
    }
  | {
      /** Duration of the barrier granted/refreshed when crossing the citadel wall. */
      barrierSeconds: number;
      /** Player barrier ratio of maxHealth granted on cast and on crossing the wall. */
      healthRatio: number;
      kind: "citadel";
      /** Number of obelisks arranged around the fortress perimeter. */
      pillarCount: number;
      /** Knockback impulse pushing enemies outside the fortress on impact. */
      push?: number;
      /** Citadel perimeter radius in world units. */
      radius: number;
      /** Impact slam damage as a ratio of Attack. */
      scale: number;
      /** Seconds the connected obelisk fortress remains active. */
      seconds: number;
    }
  | { kind: "clear-shots"; push: number; radius: number }
  | { kind: "haste"; ratio: number; seconds: number }
  | { kind: "mend"; healthRatio: number }
  | {
      /** Heavy barrier ratio of maxHealth granted when the obelisk shell shatters. */
      healthRatio: number;
      kind: "obelisk-form";
      /** Duration in seconds the player remains encased as an invulnerable obelisk. */
      seconds: number;
      /** Duration in seconds of the heavy shield granted after shattering. */
      shieldSeconds: number;
    }
  | {
      /** Total length of the painted fault line in world units. */
      length: number;
      kind: "paint-line";
      /** Lifetime of the painted line in seconds. */
      seconds: number;
      /** Visual width of the painted fault line in world units. */
      width: number;
    }
  | { kind: "plant"; pylon?: FrostPylonSpec }
  | {
      /** Companion archetype ID to summon (e.g. `"grove-leshy"`). */
      archetypeId: "grove-leshy";
      /** Number of companions spawned at this beat's point. */
      count: number;
      /** Duration in seconds before each temporary companion expires. */
      lifetimeSeconds: number;
      /** Hard cap on concurrent summoned companions of this archetype (oldest retired first). */
      maxActive: number;
      /** Attack damage per companion strike as a ratio of player Attack. */
      scale: number;
      /** Optional status effect applied by each companion strike. */
      status?: EvolutionStatus;
      kind: "summon";
    }
  | { kind: "ward"; healthRatio: number; seconds: number }
  | {
      /** Smooth rolling ground friction per second (boulders decelerate naturally instead of snapping to zero). */
      boulderFriction?: number;
      /** Marks boulders as billiard-capable and sets launch speed when struck by another boulder. */
      billiardLaunchSpeed?: number;
      /** Brief ground pop-up emergence hold before each projectile launches outward. */
      eruptDurationSeconds?: number;
      kind: "volley";
      /** Knockback multiplier applied per projectile hit (defaults to `1`). */
      knockbackMultiplier?: number;
      modifiers: readonly ProjectileModifier[];
      /** Override projectile collision/render radius in world units. */
      projectileRadius?: number;
      /** Damage per projectile as a ratio of Attack. */
      scale: number;
      /** Ring offset around the cast center where projectiles erupt from the ground. */
      spawnRingRadius?: number;
      /** When set, plants flying boulders as solid barriers for this many seconds after reaching max range. */
      restAsBarrierSeconds?: number;
      /** When set, spawns the projectile parked on the ground for this many seconds until struck. */
      stationarySeconds?: number;
      /** Reusable Power Lab extended projectile behaviors (`orbit-seeker`, `sticky`, `delayed-explosion`, etc.). */
      extendedBehaviors?: readonly ExtendedProjectileBehavior[];
      /** Optional hand-drawn evolution VFX sprite rendered on delayed/sticky detonation. */
      explosionVfx?: EvolutionVfxSlot;
      /** Hand-drawn evolution VFX sprite drawn on each projectile. */
      visualSlot?: EvolutionVfxSlot;
    }
  | {
      kind: "zap";
      radius: number;
      scale: number;
      status?: EvolutionStatus;
      targets: number;
    }
  | {
      /** World units per second along the aim. */
      drift?: number;
      /** When true, `drift` starts at full speed and eases down toward zero over `seconds`. */
      driftDecelerates?: boolean;
      /** Multiplier applied to the starting radius at the end of `seconds`. */
      endRadiusRatio?: number;
      every: number;
      follow?: boolean;
      /** Optional contagious mycelium infection rider applied to enemies in the zone. */
      infect?: EvolutionInfect;
      kind: "zone";
      pull?: number;
      radius: number;
      seconds: number;
      status?: EvolutionStatus;
      /** Damage per tick as a ratio of Attack. */
      tick: number;
      zone: "flame" | "poison" | "web";
    };

/** One timed step of a skill. */
export interface EvolutionStep {
  /**
   * - `cast`: where the skill was cast.
   * - `self`: wherever the player is when the step fires.
   * - `aim`: `distance` units along the aim.
   * - `target`: the enemy nearest the aim when the step fires.
   * - `echoes`: every live Echo, consuming it.
   */
  at: "aim" | "cast" | "echoes" | "self" | "target";
  cue?: EvolutionCue;
  delay?: number;
  distance?: number;
  /** Reward when this step kills. */
  onKill?: "plant" | "reset-movement";
  pattern?: {
    /** Number of diverging line lanes for `line-fan` (default `3`). */
    branches?: number;
    count: number;
    kind: "fan" | "line" | "line-fan" | "ring";
    radius: number;
    spreadRad?: number;
    stagger?: number;
    /** Starting distance along each branch direction for `line-fan` (world units). */
    startDistance?: number;
  };
  repeat?: { count: number; every: number };
  /** Optional camera shake triggered when this beat fires. */
  shake?: { intensity: number; seconds: number };
  strike: EvolutionStrike;
  vfx?: EvolutionVfxSlot;
}

/** Declarative Seed-sprout empowerment triggered when an ability casts near a live Seed. */
export interface EvolutionSproutEmpower {
  /** Anchor point checked against live Seeds (`"cast"`, `"aim"`, or `"target"`). */
  anchor: "aim" | "cast" | "target";
  /** Sound cue emitted at the sprouted Seed. */
  cue: EvolutionCue;
  /** Multiplier applied to main-step strike damage and DoT status power. */
  damageMultiplier: number;
  /** Extra seconds added to main-step zone and barrier durations. */
  durationBonusSeconds?: number;
  /** Short player-facing summary of the sprout payoff. */
  note: string;
  /** Maximum distance in world units from the anchor to sprout a live Seed. */
  radius: number;
  /** Extra world units added to main-step burst and zone radii. */
  radiusBonus?: number;
  /**
   * When `true`, the Seed that triggers main-cast empowerment ALSO runs the
   * ability's `at: "echoes"` steps (used when every Seed spawns a discrete world
   * entity such as a mini-citadel, boulder, spore cloud, or Grove Leshy).
   * When `false`/omitted, the trigger Seed is consumed into the main cast's
   * empowerment while all other live Seeds chain-sprout via `at: "echoes"`.
   */
  sproutAllSeeds?: boolean;
  /** Multiplier applied to main-step heal (`mend`) and barrier (`ward`) ratios. */
  supportMultiplier?: number;
  /** Hand-drawn VFX burst emitted at the sprouted Seed. */
  vfx: EvolutionVfxSlot;
}

/** Class ability behavior for one evolution. */
export interface EvolutionAbilitySkill {
  /** What this ability does with Echoes, shown beside the description. */
  combo: string;
  cooldownSeconds: number;
  /** Cooldown seconds returned per Echo consumed. */
  cooldownPerEcho?: number;
  description: string;
  manaCost: number;
  name: string;
  /** Optional Seed-sprout empowerment when cast near a live Seed (at most once per cast). */
  sprout?: EvolutionSproutEmpower;
  steps: readonly EvolutionStep[];
}

/** Movement behavior for one evolution. */
export interface EvolutionMovementSkill {
  charges?: number;
  combo: string;
  cooldownSeconds: number;
  description: string;
  mechanic: MovementMechanicKind;
  name: string;
  params: Record<string, number | string>;
  range: number;
  steps: readonly EvolutionStep[];
  /** Trail damage per tick as a ratio of Attack. */
  trail?: number;
}

/** Both offers made by one evolution. */
export interface EvolutionSkillPair {
  ability: EvolutionAbilitySkill;
  movement: EvolutionMovementSkill;
}

/** Seconds an Echo waits before it bursts on its own. */
export const ECHO_LIFETIME_SECONDS = 9;
/** Hard maximum lifetime in seconds for a floating Frost Crystal Pylon. */
export const FROST_PYLON_MAX_LIFETIME_SECONDS = 30;
/** Damage ratio of an Echo that expires unused, so movement pays off alone. */
export const ECHO_EXPIRY_SCALE = 0.35;
/** Blast radius of an Echo that expires unused. */
export const ECHO_EXPIRY_RADIUS = 1.6;

/** Player-facing name of each element's Echo. */
export const ECHO_NAMES: Record<
  AffinityPath,
  { plural: string; singular: string }
> = {
  ember: { plural: "Wisps", singular: "Wisp" },
  frost: { plural: "Pylons", singular: "Pylon" },
  verdant: { plural: "Seeds", singular: "Seed" },
};

/**
 * Scales damage-over-time status power when a Seed sprouts a cast.
 * Non-DoT statuses (`chill`, `stun`) pass through unchanged.
 * @param status - Authored status rider, if any
 * @param multiplier - Damage multiplier from the sprout config
 * @returns Scaled status rider or `undefined`
 */
function scaleSproutDotStatus(
  status: EvolutionStatus | undefined,
  multiplier: number,
): EvolutionStatus | undefined {
  if (!status) return undefined;
  const isDot =
    status.kind === "burn" ||
    status.kind === "poison" ||
    status.kind === "bleed";
  if (!isDot) return status;
  return { ...status, power: status.power * multiplier };
}

/**
 * Applies a Seed-sprout empowerment to a main-cast `EvolutionStrike`.
 * Remote `at: "echoes"` steps are not passed through this helper.
 * @param strike - Authored strike from a non-echo step
 * @param sprout - Triggered Seed-sprout empowerment config
 * @returns New strike with damage, DoT, radius, duration, and support riders applied
 */
export function applySproutEmpowerToStrike(
  strike: EvolutionStrike,
  sprout: EvolutionSproutEmpower,
): EvolutionStrike {
  const radiusBonus = sprout.radiusBonus ?? 0;
  const durationBonus = sprout.durationBonusSeconds ?? 0;
  const supportMultiplier = sprout.supportMultiplier ?? 1;

  switch (strike.kind) {
    case "burst":
      return {
        ...strike,
        ...(strike.infect
          ? {
              infect: {
                ...strike.infect,
                damagePerSecondRatio:
                  strike.infect.damagePerSecondRatio * sprout.damageMultiplier,
              },
            }
          : {}),
        radius: strike.radius + radiusBonus,
        scale: strike.scale * sprout.damageMultiplier,
        status: scaleSproutDotStatus(strike.status, sprout.damageMultiplier),
      };
    case "zone":
      return {
        ...strike,
        ...(strike.infect
          ? {
              infect: {
                ...strike.infect,
                damagePerSecondRatio:
                  strike.infect.damagePerSecondRatio * sprout.damageMultiplier,
              },
            }
          : {}),
        radius: strike.radius + radiusBonus,
        seconds: strike.seconds + durationBonus,
        status: scaleSproutDotStatus(strike.status, sprout.damageMultiplier),
        tick: strike.tick * sprout.damageMultiplier,
      };
    case "volley":
      return {
        ...strike,
        ...(strike.extendedBehaviors && radiusBonus !== 0
          ? {
              extendedBehaviors: strike.extendedBehaviors.map((beh) =>
                beh.kind === "delayed-explosion"
                  ? { ...beh, radius: beh.radius + radiusBonus }
                  : beh,
              ),
            }
          : {}),
        scale: strike.scale * sprout.damageMultiplier,
      };
    case "summon":
      return {
        ...strike,
        lifetimeSeconds: strike.lifetimeSeconds + durationBonus,
        scale: strike.scale * sprout.damageMultiplier,
        status: scaleSproutDotStatus(strike.status, sprout.damageMultiplier),
      };
    case "zap":
      return {
        ...strike,
        scale: strike.scale * sprout.damageMultiplier,
        status: scaleSproutDotStatus(strike.status, sprout.damageMultiplier),
      };
    case "mend":
      return {
        ...strike,
        healthRatio: strike.healthRatio * supportMultiplier,
      };
    case "citadel":
      return {
        ...strike,
        healthRatio: strike.healthRatio * supportMultiplier,
        radius: strike.radius + radiusBonus,
        scale: strike.scale * sprout.damageMultiplier,
        seconds: strike.seconds + durationBonus,
      };
    case "ward":
      return {
        ...strike,
        healthRatio: strike.healthRatio * supportMultiplier,
        seconds: strike.seconds + durationBonus,
      };
    default:
      return strike;
  }
}
