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
  "evo-archmage-burst",
  "evo-archmage-circle",
  "evo-archmage-fireball",
  "evo-archmage-pyre",
  "evo-aurora",
  "evo-basalt",
  "evo-basalt-pillar",
  "evo-beast-form",
  "evo-beast-shift",
  "evo-blizzard",
  "evo-bluefire",
  "evo-briar-snare",
  "evo-cataclysm-scorch",
  "evo-cinder",
  "evo-crag-boulder",
  "evo-crag-burst",
  "evo-crag-roll-shell",
  "evo-crystal",
  "evo-fissure",
  "evo-flame-aura",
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
  "evo-phoenix-blast-wave",
  "evo-phoenix-feather",
  "evo-phoenix-fire-trail",
  "evo-phoenix-flame-patch",
  "evo-phoenix-impact-burst",
  "evo-phoenix-slide-flame",
  "evo-phoenix-swoop-form",
  "evo-pyre-bomb",
  "evo-pyre-cannonball",
  "evo-quake-crater",
  "evo-quake-wave",
  "evo-reap",
  "evo-roots",
  "evo-seed",
  "evo-snare",
  "evo-solar-wheel-tornado",
  "evo-solstice-burst",
  "evo-solstice-day-petal",
  "evo-solstice-night-petal",
  "evo-spores",
  "evo-starfall-comet",
  "evo-starfall-crater",
  "evo-starfall-star",
  "evo-stone",
  "evo-sun",
  "evo-tectonic-burst",
  "evo-tectonic-line",
  "evo-walking-volcano",
  "evo-wildfire-phantom",
  "evo-wisp-king-form",
  "evo-worldtree",
  "evo-worldtree-canopy",
] as const;

/** One hand-drawn evolution VFX slot. */
export type EvolutionVfxSlot = (typeof EVOLUTION_VFX_SLOTS)[number];

/** Generated sound cues. Each doubles as its Workshop audio clip ID. */
export const EVOLUTION_CUES = [
  "evo-archmage-drift",
  "evo-archmage-impact",
  "evo-archmage-storm",
  "evo-aurora",
  "evo-basalt-crown-rise",
  "evo-basalt-fireball",
  "evo-blizzard",
  "evo-boulder-clack",
  "evo-boulder-crumble",
  "evo-bramble",
  "evo-briar-ambush",
  "evo-cataclysm-burst",
  "evo-cataclysm-inhale",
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
  "evo-phoenix-land",
  "evo-phoenix-launch",
  "evo-quake",
  "evo-reap",
  "evo-seed-bloom",
  "evo-seed-plant",
  "evo-shards",
  "evo-solar-sun",
  "evo-spores",
  "evo-stag-charge",
  "evo-starfall-hop",
  "evo-starfall-impact",
  "evo-sun",
  "evo-tectonic-burst",
  "evo-tectonic-tear",
  "evo-warlord-blast",
  "evo-warlord-stampede",
  "evo-wildfire-burst",
  "evo-wildfire-flash",
  "evo-wildfire-phantom-hit",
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

/**
 * Contagious death-spread curse that applies a DoT, spreads to nearby enemies on
 * death for `generations` hops, and raises a temporary companion on each kill.
 */
export interface EvolutionDeathCurse {
  /** Companion archetype raised when a cursed enemy dies. */
  archetypeId?: "bluefire-skull" | "grove-leshy";
  /** Visual accent color for spread & raise bursts. */
  color?: string;
  /** Audio cue emitted when the curse spreads or raises a companion. */
  cue?: EvolutionCue;
  /** Damage per second as a ratio of Attack. */
  damagePerSecondRatio: number;
  /** Maximum hop count to neighboring enemies when cursed foes die. */
  generations: number;
  /** Hard cap on concurrent summoned companions raised by this curse. */
  maxSkulls: number;
  /** Duration on each cursed host in seconds. */
  seconds: number;
  /** Damage ratio of Attack per attack fired by each raised companion. */
  skullBoltScale: number;
  /** Duration in seconds that each raised companion follows the caster. */
  skullLifetimeSeconds: number;
  /** World-unit reach for spreading the curse to nearby enemies on death. */
  spreadRadius: number;
  /** Optional hand-drawn VFX slot rendered on spread and companion rise. */
  vfx?: EvolutionVfxSlot;
}

/** Backwards-compatible alias for {@link EvolutionDeathCurse}. */
export type EvolutionBluefireCurse = EvolutionDeathCurse;

/** Grounded beacon anchor planted by a burst (e.g. Starfall craters, ice anchors, waystones). */
export interface EvolutionBeaconSpec {
  /** Optional hand-drawn ground crater/decal VFX slot. */
  craterVfx?: EvolutionVfxSlot;
  /** Seconds the beacon remains embedded on the ground before fading (default `10`). */
  durationSeconds?: number;
  /** Optional radial scatter distance (world units) for repeated beacons. */
  scatterRadius?: number;
  /** Optional hand-drawn upright beacon sprite VFX slot. */
  visualSlot?: EvolutionVfxSlot;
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
      /** Base number of turret pillars forming the arc before consuming Echoes. */
      basePillars: number;
      /** Extra pillars added per consumed Echo. */
      extraPillarsPerEcho: number;
      /** Seconds between each pillar's projectile shot. */
      fireIntervalSeconds: number;
      /** Target acquisition range in world units for each pillar's shots. */
      fireRange: number;
      /** Optional hand-drawn VFX slot for each rising/sinking pillar. */
      pillarVfx?: EvolutionVfxSlot;
      /** Projectile damage as a ratio of Attack. */
      projectileScale: number;
      /** Optional hand-drawn VFX slot for fired projectiles. */
      projectileVfx?: EvolutionVfxSlot;
      kind: "pillar-formation";
      /** Seconds the pillar formation remains active before sinking. */
      seconds: number;
      /** Optional audio cue emitted when a pillar fires. */
      shotCue?: EvolutionCue;
      /** Optional status rider applied by fired projectiles. */
      status?: EvolutionStatus;
    }
  | {
      /** Optional contagious death-spread + on-death summon curse. */
      deathCurse?: EvolutionDeathCurse;
      /** Optional contagious mycelium infection rider applied on hit. */
      infect?: EvolutionInfect;
      kind: "burst";
      /** Ensures hit enemies are pushed out to at least this distance from `pushFromCenter` origin. */
      minOuterPushRadius?: number;
      /** When set, embeds a grounded beacon & crater decal on impact for beacon-hop movements. */
      plantBeacon?: EvolutionBeaconSpec;
      /** Positive pushes away from the point, negative pulls toward it. */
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
  | {
      /** Consumes matching live Echoes at cast time to boost this speed buff. */
      consumeEchoes?: {
        /** Extra duration in seconds added per consumed Echo. */
        durationSecondsPerEcho: number;
        /** Extra movement speed ratio added per consumed Echo. */
        ratioPerEcho: number;
      };
      kind: "haste";
      ratio: number;
      seconds: number;
    }
  | {
      /** Arc flight duration from caster to landing spot in seconds. */
      flightSeconds: number;
      /** AoE explosion radius when the fireball lands (world units). */
      impactRadius: number;
      /** Impact damage as a ratio of Attack. */
      impactScale: number;
      /** Optional hand-drawn VFX sprite played on landing explosion. */
      impactVfx?: EvolutionVfxSlot;
      kind: "lob";
      /** Optional knockback distance on landing impact. */
      knockbackDist?: number;
      /** Optional ground zone spawned where the projectile lands. */
      landingZone?: {
        every: number;
        radius: number;
        seconds: number;
        status?: EvolutionStatus;
        tick: number;
        vfx?: EvolutionVfxSlot;
        zone: "flame" | "poison" | "web";
      };
      /** Peak visual height of the parabolic arc in world units. */
      peakHeight?: number;
      /** Optional status rider applied on landing impact. */
      status?: EvolutionStatus;
      /** Hand-drawn sprite drawn for the airborne projectile. */
      visualSlot?: EvolutionVfxSlot;
    }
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
      /** Companion archetype ID to summon (e.g. `"grove-leshy"` or `"bluefire-skull"`). */
      archetypeId: "bluefire-skull" | "grove-leshy";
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
  | {
      /** Consumes matching live Echoes at cast time to thicken or extend this barrier. */
      consumeEchoes?: {
        /** Extra duration in seconds added per consumed Echo. */
        durationSecondsPerEcho?: number;
        /** Extra barrier ratio of maxHealth added per consumed Echo. */
        healthRatioPerEcho?: number;
      };
      kind: "ward";
      healthRatio: number;
      seconds: number;
    }
  | {
      /** Smooth rolling ground friction per second (boulders decelerate naturally instead of snapping to zero). */
      boulderFriction?: number;
      /** Marks boulders as billiard-capable and sets launch speed when struck by another boulder. */
      billiardLaunchSpeed?: number;
      /** Optional contagious death-spread + on-death summon curse applied by each projectile hit. */
      deathCurse?: EvolutionDeathCurse;
      /** Consumes matching live Echoes at cast time to grow this projectile's radius and damage. */
      consumeEchoes?: {
        /** Extra projectile radius in world units added per consumed Echo. */
        radiusPerEcho: number;
        /** Extra damage ratio of Attack added per consumed Echo. */
        scalePerEcho: number;
      };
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
      /** Optional base attack speed bonus granted to the player during the barrage (ratio). */
      attackSpeedRatio?: number;
      /** Optional extra player attack speed ratio added per consumed Echo. */
      attackSpeedRatioPerEcho?: number;
      /** Optional duration in seconds of the player's attack speed boost. */
      attackSpeedSeconds?: number;
      /** Base number of sky projectiles rained before consuming Echoes. */
      baseCount: number;
      /** Base interval in seconds between falling projectiles before consuming Echoes. */
      baseIntervalSeconds: number;
      /** Base radius in world units of the barrage circle. */
      baseRadius: number;
      /** Optional hand-drawn ground circle VFX slot. */
      circleVfx?: EvolutionVfxSlot;
      /** Minimum barrage lifetime in seconds. */
      durationSeconds: number;
      /** Extra sky projectiles rained per consumed Echo. */
      extraCountPerEcho: number;
      /** Extra barrage radius in world units added per consumed Echo. */
      extraRadiusPerEcho: number;
      /** Whether the barrage circle follows the caster (default `true`). */
      followCaster?: boolean;
      /** Optional audio cue played on each projectile impact. */
      impactCue?: EvolutionCue;
      /** Explosion radius in world units for each falling projectile. */
      impactRadius: number;
      /** Optional hand-drawn impact burst VFX slot. */
      impactVfx?: EvolutionVfxSlot;
      /** Seconds shaved off the spawn interval per consumed Echo. */
      intervalReductionPerEcho: number;
      kind: "sky-barrage";
      /** Minimum allowed interval in seconds between falling projectiles. */
      minIntervalSeconds?: number;
      /** Direct impact damage ratio of Attack per sky projectile. */
      projectileScale: number;
      /** Optional hand-drawn falling projectile VFX slot. */
      projectileVfx?: EvolutionVfxSlot;
      /** Optional status rider applied on projectile impact. */
      status?: EvolutionStatus;
    }
  | {
      /** Base number of chain-hopping phantoms unleashed even with 0 Echoes. */
      baseCount: number;
      /** Extra chain-hopping phantoms unleashed per consumed Echo. */
      extraPerEcho: number;
      /** Optional audio cue played when a phantom bounces off an enemy. */
      hitCue?: EvolutionCue;
      /** Maximum enemy-to-enemy hops per phantom before vanishing. */
      hops: number;
      /** Hop flight speed in world units per second. */
      hopSpeed: number;
      kind: "chain-phantoms";
      /** Hard lifetime cap in seconds. */
      lifetimeSeconds: number;
      /** Optional hand-drawn VFX slot played when a phantom pops or fizzles out. */
      popVfx?: EvolutionVfxSlot;
      /** Hit damage per phantom bounce as a ratio of Attack. */
      scale: number;
      /** Search radius for acquiring the next target enemy. */
      searchRadius: number;
      /** Status effect stacked on each phantom bounce. */
      statusKind: MeleeStatusEffectId;
      /** Duration in seconds for each applied status stack. */
      statusSeconds: number;
      /** Status DoT/power added per stack as a ratio of Attack. */
      statusStackRatio: number;
    }
  | {
      kind: "zap";
      radius: number;
      scale: number;
      status?: EvolutionStatus;
      targets: number;
    }
  | {
      /** Consumes matching live Echoes at cast time to grow this zone's radius, duration, and damage. */
      consumeEchoes?: {
        /** Extra duration in seconds added per consumed Echo. */
        durationSecondsPerEcho: number;
        /** Extra radius in world units added per consumed Echo. */
        radiusPerEcho: number;
        /** Extra status DoT power (ratio of Attack per second) added per consumed Echo. */
        statusPowerPerEcho?: number;
        /** Extra tick damage (ratio of Attack) added per consumed Echo. */
        tickPerEcho?: number;
      };
      /** Multiplier expanding the status-burn reach beyond the core zone radius. */
      burnRadiusMultiplier?: number;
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
      /** Easing curve controlling how `radius` interpolates toward `endRadiusRatio`. */
      radiusEase?: "linear" | "rapid-grow";
      /** When true, spawns fading scorched ground decals along the zone's travel path. */
      scorchTrail?: boolean;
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
    /** Adds this many extra pattern elements for each consumed Echo. */
    extraCountPerEcho?: number;
    /** Rotates repeated pattern waves by this angle (radians) per repeat index. */
    spinRad?: number;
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

/** Hold-to-charge spec for evolution class abilities (projectile or inhale-burst). */
export interface EvolutionAbilityChargeSpec {
  /** Optional sound cue emitted when an orbiting Echo gets absorbed while charging. */
  absorbCue?: EvolutionCue;
  /** Whether holding pulls orbiting Echoes of this skill's affinity into the growing shot/blast. */
  absorbEchoes?: boolean;
  /** Damage ratio of Attack at 0s charge (before absorbed Echoes). */
  baseDamageScale: number;
  /** Burst radius in world units at 0s charge for `inhale-burst` mode. */
  baseExplosionRadius?: number;
  /** Projectile radius in world units at 0s charge (before absorbed Echoes). */
  baseRadius: number;
  /** Optional color accent for aim line and charging glow. */
  color?: string;
  /** Optional sound cue emitted when the charged projectile/blast fires. */
  cue?: EvolutionCue;
  /** Extra damage ratio of Attack added per absorbed Echo. */
  damageScalePerEcho?: number;
  /** Interval in seconds between absorbing each orbiting Echo while holding. */
  echoAbsorbIntervalSeconds?: number;
  /** Explosion radius multiplier relative to projectile radius on impact. */
  explosionRadiusMultiplier?: number;
  /** Optional hand-drawn VFX sprite played on impact/release explosion. */
  explosionVfx?: EvolutionVfxSlot;
  /** Optional sound cue emitted on each inward suction pulse in `inhale-burst` mode. */
  inhaleCue?: EvolutionCue;
  /** Interval in seconds between inward pull pulses while holding in `inhale-burst` mode. */
  inhalePullIntervalSeconds?: number;
  /** Inward push strength (negative value pulls toward player) in `inhale-burst` mode. */
  inhalePullPush?: number;
  /** Outer suction radius in world units in `inhale-burst` mode. */
  inhalePullRadius?: number;
  /** Light damage ratio per inward pull pulse in `inhale-burst` mode. */
  inhalePullScale?: number;
  /** Knockback strength at 0s charge in `inhale-burst` mode. */
  knockbackBase?: number;
  /** Knockback distance applied on explosion impact. */
  knockbackDist?: number;
  /** Knockback strength at full charge in `inhale-burst` mode. */
  knockbackMax?: number;
  /** Hold duration in seconds required to reach full charge. */
  maxChargeSeconds: number;
  /** Damage ratio of Attack at full charge (before absorbed Echoes). */
  maxDamageScale: number;
  /** Burst radius in world units at full charge for `inhale-burst` mode. */
  maxExplosionRadius?: number;
  /** Projectile radius in world units at full charge (before absorbed Echoes). */
  maxRadius: number;
  /** Travel distance in world units before the projectile expires. */
  maxRange: number;
  /** Charging behavior mode (defaults to `"projectile"` for Pyre Mortar). */
  mode?: "projectile" | "inhale-burst";
  /** Projectile speed in world units per second. */
  projectileSpeed: number;
  /** Extra radius in world units added per absorbed Echo. */
  radiusPerEcho?: number;
  /** Scorched burning ground duration in seconds at 0s charge (`inhale-burst` mode). */
  scorchSecondsBase?: number;
  /** Scorched burning ground duration in seconds at full charge (`inhale-burst` mode). */
  scorchSecondsMax?: number;
  /** Extra scorched burning ground duration in seconds per absorbed Echo. */
  scorchSecondsPerEcho?: number;
  /** Damage ratio per burn tick inside the scorched ground zone. */
  scorchTickScale?: number;
  /** Hand-drawn VFX decal rendered for the scorched burning ground zone. */
  scorchVfx?: EvolutionVfxSlot;
  /** Optional status rider applied on hit. */
  status?: EvolutionStatus;
  /** Hand-drawn VFX sprite drawn for the charging orb and fired projectile. */
  visualSlot: EvolutionVfxSlot;
}

/** Class ability behavior for one evolution. */
export interface EvolutionAbilitySkill {
  /** Optional hold-to-charge configuration (press to build, release to fire along cursor). */
  charge?: EvolutionAbilityChargeSpec;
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
