import type { VisualSetDefinition } from "@resync-game-framework/api";
import type { AffinityPath } from "../data/regionContent";
import {
  findNearestEntity,
  mergeStatusInto as mergeStatus,
  normalizeDir,
} from "./combatUtils";
import {
  type CompanionCarriedAura,
  type CompanionCommandOrder,
  type CompanionEchoAction,
  type CompanionMimicAction,
  type CompanionRelationKind,
  evaluateCompanionEvolution,
  evaluatePackTacticsMultiplier,
} from "./companionRelations";
import { type MeleeStatusApplication, rollCriticalHit } from "./meleeSkills";
import {
  BASE_RANGED_ATTACK_SPEC,
  composeRangedSpec,
  type PendingProjectileSpawn,
  type PlayerProjectile,
  type ProjectileModifier,
  spawnRangedProjectiles,
} from "./rangedProjectiles";
import type { GridPoint } from "./wandererSimulation";

/** Whether a companion fights up close or launches projectiles from afar. */
export type CompanionCombatRole = "melee" | "ranged";

/** Attack behavior profile controlling how a companion delivers damage. */
export type CompanionAttackStyle =
  | "melee-bite"
  | "melee-cleave"
  | "melee-whirlwind"
  | "ranged-bolt"
  | "ranged-boomerang"
  | "ranged-cone"
  | "ranged-homing";

/** Active buff/status types that can be applied directly onto a companion. */
export type CompanionBuffKind = "frenzy" | "haste" | "shield" | "stun";

/** Timed buff or debuff active on a companion instance. */
export interface CompanionBuff {
  durationSeconds: number;
  kind: CompanionBuffKind;
  /** Multiplier or flat bonus depending on kind (`0.4` = +40% speed/damage). */
  magnitude: number;
  remainingSeconds: number;
}

/** Combat & movement stats for a companion. */
export interface CompanionStats {
  aggroRadius: number;
  attackCooldownSeconds: number;
  attackDamage: number;
  attackRange: number;
  critChance: number;
  critMultiplier: number;
  knockbackDistance: number;
  maxHealth: number;
  moveSpeed: number;
  reviveSeconds: number;
}

/** Tactical formation pattern governing where companions anchor around the player. */
export type PackFormation = "flank" | "orbit" | "ring" | "vanguard";

/** Metadata catalog for pack formations inspired by Wildfrost & Binding of Isaac. */
export const PACK_FORMATION_CATALOG: Record<
  PackFormation,
  { hint: string; label: string }
> = {
  flank: { hint: "Balanced arc beside and behind you", label: "Flank" },
  orbit: {
    hint: "Sweeps continuously around you (great for Link & Carrier)",
    label: "Orbit",
  },
  ring: { hint: "Wide 360° perimeter for area control", label: "Wide Ring" },
  vanguard: { hint: "Tight wedge ahead to body-block foes", label: "Vanguard" },
};

/** Static blueprint defining a summonable companion archetype. */
export interface CompanionArchetype {
  accentColor: string;
  affinity: AffinityPath | null;
  attackStyle: CompanionAttackStyle;
  bodyColor: string;
  combatRole: CompanionCombatRole;
  /** Optional innate relationship bonds granted when this archetype is summoned. */
  defaultRelations?: readonly CompanionRelationKind[];
  /** When true (default), hitting 0 HP dismisses the companion instead of reviving unless bonded with `rebirth`. */
  dismissOnDeath?: boolean;
  id: string;
  /** Optional finite duration in seconds. Undefined means the companion lasts until killed. */
  lifetimeSeconds?: number;
  name: string;
  radius: number;
  rangedModifiers: readonly ProjectileModifier[];
  /** Concise tactical job summary shown in Power Lab pickers. */
  roleSummary?: string;
  stats: CompanionStats;
  statusEffects: readonly MeleeStatusApplication[];
}

/** Scope distinguishing pack-wide upgrades from single-companion personal upgrades. */
export type CompanionUpgradeScope = "pack" | "personal";

/** Targeting metadata optionally attached to non-capacity `CompanionModifier` entries. */
interface CompanionModifierScopeMeta {
  /** `"pack"` (default) applies to all companions; `"personal"` applies only to the targeted companion. */
  scope?: CompanionUpgradeScope;
  /** Restricts application to companions of this archetype when provided. */
  targetArchetypeId?: string;
  /** Restricts application to one specific companion ID when `scope === "personal"`. */
  targetCompanionId?: string;
}

/** Composable modifiers that upgrade companion count, stats, statuses, or attack behavior. */
export type CompanionModifier =
  | {
      /** Increases maximum simultaneous companions allowed (always pack-wide). */
      bonusSlots: number;
      kind: "capacity";
      scope?: "pack";
    }
  | (CompanionModifierScopeMeta & {
      /** Multiplies and/or adds flat attack damage. */
      flatBonus?: number;
      kind: "damage";
      multiplier?: number;
    })
  | (CompanionModifierScopeMeta & {
      /** Increases companion attack speed (`1.3` = 30% faster attacks). */
      kind: "attack-speed";
      multiplier: number;
    })
  | (CompanionModifierScopeMeta & {
      /** Increases companion movement speed. */
      kind: "move-speed";
      multiplier: number;
    })
  | (CompanionModifierScopeMeta & {
      /** Scales companion attack range and aggro reach. */
      kind: "range";
      multiplier: number;
    })
  | (CompanionModifierScopeMeta & {
      /** Adds companion critical strike chance and/or crit multiplier. */
      bonusChance: number;
      bonusMultiplier?: number;
      kind: "crit";
    })
  | (CompanionModifierScopeMeta & {
      /** Attaches an on-hit status effect (`burn`, `chill`, `bleed`, `stun`) to companion attacks. */
      effect: MeleeStatusApplication;
      kind: "status";
    })
  | (CompanionModifierScopeMeta & {
      /** Attaches a projectile modifier (pierce, homing, multi-shot, boomerang, etc.) to ranged companions. */
      kind: "ranged-modifier";
      modifier: ProjectileModifier;
    })
  | (CompanionModifierScopeMeta & {
      /** Reduces companion revive cooldown if knocked out (`0.7` = 30% faster revive). */
      kind: "revive-speed";
      multiplier: number;
    });

/** Options scoping `composeCompanionConfig` to a specific companion instance. */
export interface ComposeCompanionOptions {
  /** Companion instance ID used to match `scope: "personal"` modifiers. */
  companionId?: string;
  /** Additional personal modifiers attached directly to the companion instance. */
  personalModifiers?: readonly CompanionModifier[];
}

/** Live companion entity active in the world alongside the player. */
export interface CompanionInstance {
  accentColor: string;
  affinity: AffinityPath | null;
  archetypeId: string;
  attackCooldownRemaining: number;
  /** Duration of the current attack animation window in seconds. */
  attackDurationSeconds?: number;
  attackFlashSeconds: number;
  attackStyle: CompanionAttackStyle;
  bodyColor: string;
  buffs: CompanionBuff[];
  /** Optional aura ring pulsed by a `carrier` companion. */
  carriedAura?: CompanionCarriedAura;
  combatRole: CompanionCombatRole;
  /** Optional authored content definition identifier bound to this companion. */
  contentDefId?: string;
  /** When true, hitting 0 HP removes the companion permanently instead of reviving unless bonded with `rebirth`. */
  dismissOnDeath?: boolean;
  /** Accumulated kills/XP progress toward companion `evolution`. */
  evolutionProgress?: number;
  /** Current evolution stage (`1`, `2`, or `3`). */
  evolutionStage?: 1 | 2 | 3;
  facing: -1 | 1;
  /** IDs of member companions merged to create this fused companion. */
  fusedMemberIds?: string[];
  health: number;
  /** Optional safe icon URL for HUD portraits. */
  iconUrl?: string;
  id: string;
  /** True when created via `fusion`. */
  isFused?: boolean;
  /** True for temporary mini-allies spawned by `breeder` (expire instead of reviving). */
  isTemporary?: boolean;
  /** World-space aim angle (radians) of the companion's most recent attack. */
  lastAttackAngle?: number;
  /** Total initial duration in seconds for duration-based companions (`undefined` = lasts until killed). */
  maxLifetimeSeconds?: number;
  name: string;
  /** Owning player ID preserved across attacks and relations. */
  ownerPlayerId?: string;
  /** Parent companion ID for `breeder` offspring lineage tracking. */
  parentCompanionId?: string;
  /** Upgrades scoped strictly to this individual companion (never shared with pack). */
  personalModifiers?: CompanionModifier[];
  position: GridPoint;
  radius: number;
  rangedModifiers: ProjectileModifier[];
  /** Active companion relationship mechanics bound to this companion. */
  relations?: CompanionRelationKind[];
  /** Remaining lifetime in seconds for temporary mini-allies (`undefined` = persistent). */
  remainingLifetimeSeconds?: number;
  reviveRemainingSeconds: number;
  slotIndex: number;
  stats: CompanionStats;
  statusEffects: MeleeStatusApplication[];
  /** Optional renderer-neutral visual set overriding procedural companion art. */
  visualSet?: VisualSetDefinition;
}

/** Lightweight enemy target shape for companion AI targeting. */
export interface CompanionEnemyTarget {
  id: string;
  position: GridPoint;
  radius: number;
}

/** Melee hit emitted by a close-up companion for `gameplayLoop` to resolve. */
export interface CompanionMeleeHit {
  affinity: AffinityPath | null;
  companionId: string;
  damage: number;
  enemyId: string;
  isCopiedAction?: boolean;
  isCrit: boolean;
  knockbackDir: GridPoint;
  knockbackDist: number;
  origin: GridPoint;
  /** Preserved owning companion ID. */
  ownerId?: string;
  /** Preserved owning player ID. */
  ownerPlayerId?: string;
  /** Snapshot attack damage at swing time before crit roll. */
  snapshotAttackDamage?: number;
  /** Snapshot crit chance at swing time. */
  snapshotCritChance?: number;
  /** Snapshot crit multiplier at swing time. */
  snapshotCritMultiplier?: number;
  /** Source action ID for copied (`mimic`/`echo`) lineage tracking. */
  sourceActionId?: string;
  statuses: readonly MeleeStatusApplication[];
}

/** Snapshot metadata preserving owner, outgoing statuses, and stats for ranged companion attacks. */
export interface CompanionRangedSnapshot {
  affinity: AffinityPath | null;
  attackDamage: number;
  companionId: string;
  critChance: number;
  critMultiplier: number;
  isCopiedAction: boolean;
  maxRange: number;
  ownerId: string;
  ownerPlayerId: string;
  pendingProjectileIds: string[];
  projectileIds: string[];
  radius: number;
  sourceActionId?: string;
  speed: number;
  statuses: MeleeStatusApplication[];
}

/** Event emitted whenever a non-copied companion executes an attack. */
export interface CompanionAttackRecord {
  aimDir: GridPoint;
  companionId: string;
  damage: number;
  isCopiedAction: false;
  kind: "melee" | "ranged";
  origin: GridPoint;
  ownerPlayerId: string;
  sourceActionId: string;
  statuses: MeleeStatusApplication[];
}

/** Result of applying damage to a companion (handling shields, downing, and temporary expiry). */
export interface CompanionDamageResult {
  companion: CompanionInstance;
  damageApplied: number;
  downed: boolean;
  expired: boolean;
  shieldAbsorbed: number;
}

/** Optional controls passed into `stepCompanions` for command, pack-tactics, formation, and ownership tracking. */
export interface StepCompanionsOptions {
  /** Player aim direction used by directional formations like `vanguard`. */
  aimDir?: GridPoint;
  /** Active `command` orders overriding target selection or movement destination. */
  commandOrders?: readonly CompanionCommandOrder[];
  /** Active pack formation controlling anchor positions around the player. */
  formation?: PackFormation;
  /** Optional callback fired only for original (non-copied) companion attacks. */
  onCompanionAttack?: (record: CompanionAttackRecord) => void;
  /** Fallback owner player ID when a companion omits `ownerPlayerId`. */
  ownerPlayerId?: string;
  /** Optional `enemyId -> ally count` map for `pack-tactics` focus-fire scaling. */
  packTacticsTargets?: Readonly<Record<string, number>>;
  /** Monotonic elapsed seconds for rotating formations like `orbit`. */
  timeSeconds?: number;
}

/** Default starting companion slot cap before capacity upgrades. */
export const BASE_MAX_COMPANIONS = 1;
const HARD_MAX_COMPANIONS = 6;

/** Starter and specialist catalog of close-up, ranged, support, tank, and spawner companion archetypes. */
export const COMPANION_ARCHETYPES = {
  "bramble-beetle": {
    accentColor: "#facc15",
    affinity: "verdant",
    attackStyle: "melee-cleave",
    bodyColor: "#4d7c0f",
    combatRole: "melee",
    dismissOnDeath: true,
    id: "bramble-beetle",
    name: "Bramble Beetle",
    radius: 0.42,
    rangedModifiers: [],
    roleSummary: "120 HP · Frontline stun bruiser until felled",
    stats: {
      aggroRadius: 6.2,
      attackCooldownSeconds: 1.15,
      attackDamage: 14,
      attackRange: 1.65,
      critChance: 0.1,
      critMultiplier: 1.75,
      knockbackDistance: 1.1,
      maxHealth: 120,
      moveSpeed: 4.1,
      reviveSeconds: 6,
    },
    statusEffects: [{ durationSeconds: 0.8, kind: "stun", magnitude: 1 }],
  },
  "cinder-brood": {
    accentColor: "#fde047",
    affinity: "ember",
    attackStyle: "melee-cleave",
    bodyColor: "#dc2626",
    combatRole: "melee",
    defaultRelations: ["breeder", "pack-tactics"],
    dismissOnDeath: true,
    id: "cinder-brood",
    name: "Cinder Brood",
    radius: 0.44,
    rangedModifiers: [],
    roleSummary: "95 HP · Matriarch that hatches short-lived burning sparks",
    stats: {
      aggroRadius: 6.8,
      attackCooldownSeconds: 1.05,
      attackDamage: 11,
      attackRange: 1.55,
      critChance: 0.12,
      critMultiplier: 1.65,
      knockbackDistance: 0.55,
      maxHealth: 95,
      moveSpeed: 4.3,
      reviveSeconds: 6,
    },
    statusEffects: [{ durationSeconds: 2.5, kind: "burn", magnitude: 4 }],
  },
  "ember-phoenix": {
    accentColor: "#fef08a",
    affinity: "ember",
    attackStyle: "ranged-homing",
    bodyColor: "#ea580c",
    combatRole: "ranged",
    defaultRelations: ["rebirth"],
    dismissOnDeath: true,
    id: "ember-phoenix",
    lifetimeSeconds: 14,
    name: "Ember Phoenix",
    radius: 0.37,
    rangedModifiers: [
      { acquireRadius: 8.5, kind: "homing", turnRateRadPerSec: 4.8 },
    ],
    roleSummary: "14s / 45 HP · Homing firebird with rebirth burst if felled",
    stats: {
      aggroRadius: 9.0,
      attackCooldownSeconds: 1.15,
      attackDamage: 12,
      attackRange: 7.6,
      critChance: 0.15,
      critMultiplier: 1.75,
      knockbackDistance: 0.45,
      maxHealth: 45,
      moveSpeed: 5.5,
      reviveSeconds: 2.5,
    },
    statusEffects: [{ durationSeconds: 2.5, kind: "burn", magnitude: 5 }],
  },
  "ember-wisp": {
    accentColor: "#fef08a",
    affinity: "ember",
    attackStyle: "ranged-bolt",
    bodyColor: "#f97316",
    combatRole: "ranged",
    dismissOnDeath: true,
    id: "ember-wisp",
    lifetimeSeconds: 14,
    name: "Ember Wisp",
    radius: 0.32,
    rangedModifiers: [
      { kind: "speed", multiplier: 1.15 },
      { kind: "range", multiplier: 1.1 },
    ],
    roleSummary: "14s / 40 HP · Fast fire bolts that prime Burn reactions",
    stats: {
      aggroRadius: 8.5,
      attackCooldownSeconds: 0.95,
      attackDamage: 10,
      attackRange: 7.2,
      critChance: 0.12,
      critMultiplier: 1.65,
      knockbackDistance: 0.4,
      maxHealth: 40,
      moveSpeed: 5.2,
      reviveSeconds: 5,
    },
    statusEffects: [{ durationSeconds: 2.5, kind: "burn", magnitude: 5 }],
  },
  "frost-owl": {
    accentColor: "#e0f2fe",
    affinity: "frost",
    attackStyle: "ranged-homing",
    bodyColor: "#38bdf8",
    combatRole: "ranged",
    dismissOnDeath: true,
    id: "frost-owl",
    lifetimeSeconds: 18,
    name: "Frost Owl",
    radius: 0.36,
    rangedModifiers: [
      { acquireRadius: 8.5, kind: "homing", turnRateRadPerSec: 5.2 },
    ],
    roleSummary: "18s / 48 HP · Homing cryo feathers that prime Shatter",
    stats: {
      aggroRadius: 9.0,
      attackCooldownSeconds: 1.2,
      attackDamage: 11,
      attackRange: 7.8,
      critChance: 0.15,
      critMultiplier: 1.75,
      knockbackDistance: 0.35,
      maxHealth: 48,
      moveSpeed: 5.4,
      reviveSeconds: 5.5,
    },
    statusEffects: [{ durationSeconds: 2.5, kind: "chill", magnitude: 0.45 }],
  },
  "gale-falcon": {
    accentColor: "#f1f5f9",
    affinity: null,
    attackStyle: "ranged-boomerang",
    bodyColor: "#0ea5e9",
    combatRole: "ranged",
    dismissOnDeath: true,
    id: "gale-falcon",
    lifetimeSeconds: 15,
    name: "Gale Falcon",
    radius: 0.34,
    rangedModifiers: [{ kind: "speed", multiplier: 1.15 }],
    roleSummary: "15s / 44 HP · Swift boomerangs that slice twice",
    stats: {
      aggroRadius: 8.6,
      attackCooldownSeconds: 1.05,
      attackDamage: 11,
      attackRange: 7.4,
      critChance: 0.18,
      critMultiplier: 1.8,
      knockbackDistance: 0.35,
      maxHealth: 44,
      moveSpeed: 5.9,
      reviveSeconds: 5,
    },
    statusEffects: [{ durationSeconds: 2.5, kind: "bleed", magnitude: 4 }],
  },
  "iron-bulwark": {
    accentColor: "#93c5fd",
    affinity: null,
    attackStyle: "melee-whirlwind",
    bodyColor: "#475569",
    combatRole: "melee",
    defaultRelations: ["bodyguard", "link"],
    dismissOnDeath: true,
    id: "iron-bulwark",
    name: "Iron Bulwark",
    radius: 0.45,
    rangedModifiers: [],
    roleSummary: "165 HP · Bodyguard tank with a damaging Link Beam tether",
    stats: {
      aggroRadius: 5.5,
      attackCooldownSeconds: 1.25,
      attackDamage: 12,
      attackRange: 1.75,
      critChance: 0.08,
      critMultiplier: 1.6,
      knockbackDistance: 1.2,
      maxHealth: 165,
      moveSpeed: 4.5,
      reviveSeconds: 6.5,
    },
    statusEffects: [{ durationSeconds: 0.9, kind: "stun", magnitude: 1 }],
  },
  "meadow-pup": {
    accentColor: "#fde68a",
    affinity: null,
    attackStyle: "melee-bite",
    bodyColor: "#d97706",
    combatRole: "melee",
    dismissOnDeath: true,
    id: "meadow-pup",
    name: "Meadow Pup",
    radius: 0.36,
    rangedModifiers: [],
    roleSummary: "70 HP · Agile pack hunter with rapid bleed bites",
    stats: {
      aggroRadius: 7.0,
      attackCooldownSeconds: 0.72,
      attackDamage: 9,
      attackRange: 1.3,
      critChance: 0.18,
      critMultiplier: 1.8,
      knockbackDistance: 0.65,
      maxHealth: 70,
      moveSpeed: 5.5,
      reviveSeconds: 5,
    },
    statusEffects: [{ durationSeconds: 2.5, kind: "bleed", magnitude: 4 }],
  },
  "moss-mender": {
    accentColor: "#bbf7d0",
    affinity: "verdant",
    attackStyle: "ranged-bolt",
    bodyColor: "#16a34a",
    combatRole: "ranged",
    defaultRelations: ["medic", "carrier"],
    dismissOnDeath: true,
    id: "moss-mender",
    name: "Moss Mender",
    radius: 0.35,
    rangedModifiers: [{ kind: "range", multiplier: 1.05 }],
    roleSummary: "80 HP · Medic spirit carrying a soothing heal aura",
    stats: {
      aggroRadius: 7.5,
      attackCooldownSeconds: 1.35,
      attackDamage: 6,
      attackRange: 6.6,
      critChance: 0.08,
      critMultiplier: 1.5,
      knockbackDistance: 0.25,
      maxHealth: 80,
      moveSpeed: 5.1,
      reviveSeconds: 5,
    },
    statusEffects: [{ durationSeconds: 2.0, kind: "chill", magnitude: 0.25 }],
  },
  "shadow-lynx": {
    accentColor: "#c084fc",
    affinity: null,
    attackStyle: "melee-bite",
    bodyColor: "#312e81",
    combatRole: "melee",
    defaultRelations: ["pack-tactics"],
    dismissOnDeath: true,
    id: "shadow-lynx",
    lifetimeSeconds: 11,
    name: "Shadow Lynx",
    radius: 0.34,
    rangedModifiers: [],
    roleSummary: "11s / 38 HP · High-crit assassin phantom for burst damage",
    stats: {
      aggroRadius: 8.2,
      attackCooldownSeconds: 0.56,
      attackDamage: 14,
      attackRange: 1.35,
      critChance: 0.3,
      critMultiplier: 2.0,
      knockbackDistance: 0.4,
      maxHealth: 38,
      moveSpeed: 6.4,
      reviveSeconds: 5,
    },
    statusEffects: [{ durationSeconds: 3.0, kind: "bleed", magnitude: 5 }],
  },
  "shard-drake": {
    accentColor: "#bae6fd",
    affinity: "frost",
    attackStyle: "ranged-cone",
    bodyColor: "#0284c7",
    combatRole: "ranged",
    dismissOnDeath: true,
    id: "shard-drake",
    lifetimeSeconds: 16,
    name: "Shard Drake",
    radius: 0.39,
    rangedModifiers: [{ kind: "range", multiplier: 0.95 }],
    roleSummary: "16s / 55 HP · Mini-drake firing 3-shard frost cones",
    stats: {
      aggroRadius: 8.0,
      attackCooldownSeconds: 1.25,
      attackDamage: 8,
      attackRange: 6.8,
      critChance: 0.14,
      critMultiplier: 1.65,
      knockbackDistance: 0.4,
      maxHealth: 55,
      moveSpeed: 4.8,
      reviveSeconds: 5.5,
    },
    statusEffects: [{ durationSeconds: 2.2, kind: "chill", magnitude: 0.4 }],
  },
  "spore-toad": {
    accentColor: "#bef264",
    affinity: "verdant",
    attackStyle: "ranged-cone",
    bodyColor: "#3f6212",
    combatRole: "ranged",
    defaultRelations: ["carrier"],
    dismissOnDeath: true,
    id: "spore-toad",
    name: "Spore Toad",
    radius: 0.41,
    rangedModifiers: [{ kind: "speed", multiplier: 0.9 }],
    roleSummary: "105 HP · Sturdy toad spraying poison spore cones",
    stats: {
      aggroRadius: 7.4,
      attackCooldownSeconds: 1.4,
      attackDamage: 7,
      attackRange: 6.2,
      critChance: 0.1,
      critMultiplier: 1.55,
      knockbackDistance: 0.3,
      maxHealth: 105,
      moveSpeed: 3.9,
      reviveSeconds: 6,
    },
    statusEffects: [{ durationSeconds: 3.5, kind: "poison", magnitude: 4 }],
  },
  "stone-golem": {
    accentColor: "#e2e8f0",
    affinity: null,
    attackStyle: "melee-cleave",
    bodyColor: "#57534e",
    combatRole: "melee",
    defaultRelations: ["bodyguard"],
    dismissOnDeath: true,
    id: "stone-golem",
    name: "Stone Golem",
    radius: 0.5,
    rangedModifiers: [],
    roleSummary: "210 HP · Towering sentinel built to absorb heavy hits",
    stats: {
      aggroRadius: 5.8,
      attackCooldownSeconds: 1.55,
      attackDamage: 16,
      attackRange: 1.9,
      critChance: 0.06,
      critMultiplier: 1.6,
      knockbackDistance: 1.5,
      maxHealth: 210,
      moveSpeed: 3.4,
      reviveSeconds: 7,
    },
    statusEffects: [{ durationSeconds: 1.0, kind: "stun", magnitude: 1 }],
  },
  "storm-moth": {
    accentColor: "#fef08a",
    affinity: "frost",
    attackStyle: "ranged-bolt",
    bodyColor: "#8b5cf6",
    combatRole: "ranged",
    defaultRelations: ["pack-tactics"],
    dismissOnDeath: true,
    id: "storm-moth",
    lifetimeSeconds: 12,
    name: "Storm Moth",
    radius: 0.33,
    rangedModifiers: [
      { kind: "speed", multiplier: 1.25 },
      {
        bounceRadius: 4.5,
        damageFalloff: 0.85,
        kind: "chain",
        maxBounces: 2,
      },
    ],
    roleSummary: "12s / 36 HP · Arcing chain bolts across enemy packs",
    stats: {
      aggroRadius: 8.8,
      attackCooldownSeconds: 0.9,
      attackDamage: 9,
      attackRange: 7.5,
      critChance: 0.16,
      critMultiplier: 1.75,
      knockbackDistance: 0.3,
      maxHealth: 36,
      moveSpeed: 5.6,
      reviveSeconds: 5,
    },
    statusEffects: [{ durationSeconds: 1.0, kind: "stun", magnitude: 1 }],
  },
} satisfies Record<string, CompanionArchetype>;

/** Canonical archetype identifier keys. */
export type CompanionArchetypeId = keyof typeof COMPANION_ARCHETYPES;

/** Reusable companion upgrade presets. */
export const COMPANION_MODIFIER_PRESETS = {
  extraCompanionSlot: {
    bonusSlots: 1,
    kind: "capacity",
  },
  packFury: {
    kind: "attack-speed",
    multiplier: 1.35,
  },
  packPower: {
    flatBonus: 4,
    kind: "damage",
    multiplier: 1.3,
  },
  rangedMultiShot: {
    kind: "ranged-modifier",
    modifier: {
      count: 3,
      kind: "multi-shot",
      pattern: "cone",
      spreadRad: 0.48,
    },
  },
  venomFangs: {
    effect: { durationSeconds: 3, kind: "bleed", magnitude: 6 },
    kind: "status",
  },
} satisfies Record<string, CompanionModifier>;

/**
 * Computes the maximum number of simultaneous companions allowed given active modifiers.
 * @param modifiers - Persistent companion modifiers
 * @returns Clamped max companion count
 */
export function computeMaxCompanions(
  modifiers: readonly CompanionModifier[],
): number {
  let slots = BASE_MAX_COMPANIONS;
  for (const mod of modifiers) {
    if (mod.kind === "capacity") {
      slots += Math.max(0, Math.floor(mod.bonusSlots));
    }
  }
  return Math.min(HARD_MAX_COMPANIONS, Math.max(1, slots));
}

/**
 * Computes a clean orbital formation anchor around `playerPos` so multiple
 * companions spread evenly without overlapping each other.
 * @param playerPos - Current player world coordinate
 * @param slotIndex - Companion's formation slot index
 * @param totalCompanions - Number of active companions
 * @param combatRole - Ranged companions hold a slightly wider ring than melee companions
 * @param formation - Active tactical formation (`flank`, `vanguard`, `orbit`, `ring`)
 * @param timeSeconds - Monotonic elapsed seconds used by `orbit` rotation
 * @param aimDir - Optional player facing/aim direction used by `vanguard`
 * @returns Target formation anchor in world units
 */
export function getCompanionFormationAnchor(
  playerPos: GridPoint,
  slotIndex: number,
  totalCompanions: number,
  combatRole: CompanionCombatRole,
  formation: PackFormation = "flank",
  timeSeconds = 0,
  aimDir?: GridPoint,
): GridPoint {
  const count = Math.max(1, totalCompanions);
  const baseRadius = combatRole === "ranged" ? 1.85 : 1.35;

  if (formation === "orbit") {
    const orbitRadius = combatRole === "ranged" ? 2.15 : 1.65;
    const angle = timeSeconds * 1.85 + (slotIndex * Math.PI * 2) / count;
    return {
      x: playerPos.x + Math.cos(angle) * orbitRadius,
      y: playerPos.y + Math.sin(angle) * orbitRadius,
    };
  }

  if (formation === "ring") {
    const ringRadius = combatRole === "ranged" ? 2.7 : 2.15;
    const angle = (slotIndex * Math.PI * 2) / count;
    return {
      x: playerPos.x + Math.cos(angle) * ringRadius,
      y: playerPos.y + Math.sin(angle) * ringRadius,
    };
  }

  if (formation === "vanguard") {
    const aimAngle =
      aimDir && Math.hypot(aimDir.x, aimDir.y) > 0.001
        ? Math.atan2(aimDir.y, aimDir.x)
        : 0;
    const spread = count === 1 ? 0 : (slotIndex / (count - 1) - 0.5) * 1.15;
    const forwardRadius = combatRole === "ranged" ? 1.55 : 2.0;
    const angle = aimAngle + spread;
    return {
      x: playerPos.x + Math.cos(angle) * forwardRadius,
      y: playerPos.y + Math.sin(angle) * forwardRadius,
    };
  }

  const angle = Math.PI * 0.75 + (slotIndex * Math.PI * 2) / count;
  return {
    x: playerPos.x + Math.cos(angle) * baseRadius,
    y: playerPos.y + Math.sin(angle) * baseRadius,
  };
}

/**
 * Returns whether `mod` applies to the specified companion under pack vs. personal scope rules.
 * - `capacity` modifiers are always pack-wide (and never affect individual combat stats).
 * - `scope: "personal"` modifiers apply ONLY when `targetCompanionId` matches `companionId`.
 * - `targetArchetypeId`, when present, restricts application to matching archetypes.
 * @param mod - Candidate companion modifier
 * @param archetypeId - Archetype ID being composed
 * @param companionId - Optional specific companion instance ID
 * @returns True if the modifier should fold into this companion's stats
 */
export function modifierAppliesToCompanion(
  mod: CompanionModifier,
  archetypeId: string,
  companionId?: string,
): boolean {
  if (mod.kind === "capacity") return false;
  if (mod.targetArchetypeId && mod.targetArchetypeId !== archetypeId) {
    return false;
  }
  if (mod.scope === "personal") {
    return Boolean(
      companionId &&
        mod.targetCompanionId &&
        mod.targetCompanionId === companionId,
    );
  }
  if (mod.targetCompanionId && mod.targetCompanionId !== companionId) {
    return false;
  }
  return true;
}

/**
 * Resolves a companion archetype's effective stats, status effects, and ranged
 * modifiers after folding in matching pack-wide and personal `CompanionModifier` upgrades.
 * @param archetype - Base companion archetype
 * @param modifiers - Persistent pack (and optionally targeted) companion modifiers
 * @param options - Optional companion ID and personal modifier list for personal-vs-pack scoping
 * @returns Composed stats, statuses, and ranged projectile modifiers
 */
export function composeCompanionConfig(
  archetype: CompanionArchetype,
  modifiers: readonly CompanionModifier[],
  options?: ComposeCompanionOptions,
): {
  rangedModifiers: ProjectileModifier[];
  stats: CompanionStats;
  statusEffects: MeleeStatusApplication[];
} {
  let damageMult = 1;
  let flatDamage = 0;
  let attackSpeedMult = 1;
  let moveSpeedMult = 1;
  let rangeMult = 1;
  let critChance = archetype.stats.critChance;
  let critMultiplier = archetype.stats.critMultiplier;
  let reviveMult = 1;
  const statusEffects = archetype.statusEffects.map((s) => ({ ...s }));
  const rangedModifiers: ProjectileModifier[] = archetype.rangedModifiers.map(
    (m) => (m.kind === "status" ? { ...m, effect: { ...m.effect } } : { ...m }),
  );

  const combined: CompanionModifier[] = [
    ...modifiers.filter((mod) =>
      modifierAppliesToCompanion(mod, archetype.id, options?.companionId),
    ),
    ...(options?.personalModifiers ?? []).filter(
      (mod) => mod.kind !== "capacity",
    ),
  ];

  for (const mod of combined) {
    switch (mod.kind) {
      case "damage":
        damageMult *= Math.max(0.25, mod.multiplier ?? 1);
        flatDamage += mod.flatBonus ?? 0;
        break;
      case "attack-speed":
        attackSpeedMult *= Math.max(0.4, mod.multiplier);
        break;
      case "move-speed":
        moveSpeedMult *= Math.max(0.4, mod.multiplier);
        break;
      case "range":
        rangeMult *= Math.max(0.5, mod.multiplier);
        break;
      case "crit":
        critChance = Math.min(1, Math.max(0, critChance + mod.bonusChance));
        critMultiplier = Math.max(
          1.1,
          critMultiplier + (mod.bonusMultiplier ?? 0),
        );
        break;
      case "status":
        mergeStatus(statusEffects, mod.effect);
        break;
      case "ranged-modifier":
        if (archetype.combatRole === "ranged") {
          rangedModifiers.push(mod.modifier);
        }
        break;
      case "revive-speed":
        reviveMult *= Math.max(0.25, mod.multiplier);
        break;
      case "capacity":
        break;
    }
  }

  return {
    rangedModifiers,
    stats: {
      ...archetype.stats,
      aggroRadius: archetype.stats.aggroRadius * rangeMult,
      attackCooldownSeconds:
        archetype.stats.attackCooldownSeconds / Math.max(0.25, attackSpeedMult),
      attackDamage: Math.max(
        1,
        Math.round(archetype.stats.attackDamage * damageMult + flatDamage),
      ),
      attackRange: archetype.stats.attackRange * rangeMult,
      critChance,
      critMultiplier,
      moveSpeed: archetype.stats.moveSpeed * moveSpeedMult,
      reviveSeconds: Math.max(1, archetype.stats.reviveSeconds * reviveMult),
    },
    statusEffects,
  };
}

/**
 * Applies a personal upgrade strictly to one companion instance without altering
 * pack modifiers or sibling companions.
 * @param companion - Target companion instance
 * @param archetype - Base archetype for deterministic recomputation
 * @param packModifiers - Current pack-wide modifiers
 * @param modifier - Personal modifier to attach (capacity modifiers are rejected)
 * @returns Updated companion instance with recomputed effective stats
 */
export function applyPersonalCompanionModifier(
  companion: CompanionInstance,
  archetype: CompanionArchetype,
  packModifiers: readonly CompanionModifier[],
  modifier: CompanionModifier,
): CompanionInstance {
  if (modifier.kind === "capacity") return companion;
  const personalMod: CompanionModifier = {
    ...modifier,
    scope: "personal",
    targetCompanionId: companion.id,
  };
  const nextPersonal = [...(companion.personalModifiers ?? []), personalMod];
  const composed = composeCompanionConfig(archetype, packModifiers, {
    companionId: companion.id,
    personalModifiers: nextPersonal,
  });
  const stage = companion.evolutionStage ?? 1;
  const stageScale = stage === 3 ? 1.45 : stage === 2 ? 1.2 : 1;
  const scaledStats: CompanionStats = {
    ...composed.stats,
    attackDamage: Math.max(
      1,
      Math.round(composed.stats.attackDamage * stageScale),
    ),
    maxHealth: Math.max(1, Math.round(composed.stats.maxHealth * stageScale)),
  };
  return {
    ...companion,
    health: Math.min(scaledStats.maxHealth, companion.health),
    personalModifiers: nextPersonal,
    rangedModifiers: composed.rangedModifiers,
    stats: scaledStats,
    statusEffects: composed.statusEffects,
  };
}

/**
 * Builds a default carried aura tuned to a companion's affinity and role when
 * the `carrier` relation is active.
 * @param archetype - Companion archetype blueprint
 * @returns Configured `CompanionCarriedAura` ready to tick in combat
 */
export function buildDefaultCarriedAura(
  archetype: CompanionArchetype,
): CompanionCarriedAura {
  if (archetype.id === "moss-mender" || archetype.affinity === "verdant") {
    return {
      allyBuff: { durationSeconds: 2.5, kind: "shield", magnitude: 10 },
      allyHealPerTick: 4,
      damagePerTick: 3,
      enemyStatuses: archetype.statusEffects.map((s) => ({ ...s })),
      id: `carried-aura-${archetype.id}`,
      radius: 2.9,
      tickIntervalSeconds: 0.75,
      tickRemainingSeconds: 0.2,
    };
  }
  return {
    allyBuff: { durationSeconds: 2.5, kind: "haste", magnitude: 0.2 },
    damagePerTick: Math.max(4, Math.round(archetype.stats.attackDamage * 0.45)),
    enemyStatuses: archetype.statusEffects.map((s) => ({ ...s })),
    id: `carried-aura-${archetype.id}`,
    radius: 2.6,
    tickIntervalSeconds: 0.65,
    tickRemainingSeconds: 0.2,
  };
}

/**
 * Attaches merged relation bonds and hydrates relation-specific companion data
 * (such as `carriedAura` for `carrier` companions).
 * @param companion - Companion instance to hydrate
 * @param extraRelations - Additional relation bonds to merge
 * @returns Updated companion instance with deduplicated relations and hydrated payloads
 */
export function hydrateCompanionRelations(
  companion: CompanionInstance,
  extraRelations?: readonly CompanionRelationKind[],
): CompanionInstance {
  const merged = Array.from(
    new Set([...(companion.relations ?? []), ...(extraRelations ?? [])]),
  );
  if (merged.length === 0) return companion;
  const archetype =
    COMPANION_ARCHETYPES[companion.archetypeId as CompanionArchetypeId];
  const carriedAura =
    merged.includes("carrier") && !companion.carriedAura && archetype
      ? buildDefaultCarriedAura(archetype)
      : companion.carriedAura;
  return {
    ...companion,
    carriedAura,
    relations: merged,
  };
}

/**
 * Instantiates a live companion from an archetype and active global modifiers.
 * @param archetype - Companion archetype blueprint
 * @param modifiers - Active global companion modifiers
 * @param playerPos - Current player world position
 * @param slotIndex - Assigned formation slot index
 * @param totalCompanions - Total companions after adding this one
 * @param nextIdRef - Mutable id counter
 * @param resolvePoint - Optional collision resolver snapping the spawn out of walls
 * @returns Initialized live companion instance
 */
export function createCompanionInstance(
  archetype: CompanionArchetype,
  modifiers: readonly CompanionModifier[],
  playerPos: GridPoint,
  slotIndex: number,
  totalCompanions: number,
  nextIdRef: { value: number },
  resolvePoint?: (point: GridPoint) => GridPoint,
): CompanionInstance {
  const composed = composeCompanionConfig(archetype, modifiers);
  const rawAnchor = getCompanionFormationAnchor(
    playerPos,
    slotIndex,
    totalCompanions,
    archetype.combatRole,
  );
  const anchor = resolvePoint ? resolvePoint(rawAnchor) : rawAnchor;
  const id = `comp-${archetype.id}-${nextIdRef.value}`;
  nextIdRef.value += 1;

  const base: CompanionInstance = {
    accentColor: archetype.accentColor,
    affinity: archetype.affinity,
    archetypeId: archetype.id,
    attackCooldownRemaining: 0.25,
    attackFlashSeconds: 0,
    attackStyle: archetype.attackStyle,
    bodyColor: archetype.bodyColor,
    buffs: [],
    combatRole: archetype.combatRole,
    dismissOnDeath: archetype.dismissOnDeath ?? true,
    facing: 1,
    health: composed.stats.maxHealth,
    id,
    maxLifetimeSeconds: archetype.lifetimeSeconds,
    name: archetype.name,
    position: anchor,
    radius: archetype.radius,
    rangedModifiers: composed.rangedModifiers,
    remainingLifetimeSeconds: archetype.lifetimeSeconds,
    reviveRemainingSeconds: 0,
    slotIndex,
    stats: composed.stats,
    statusEffects: composed.statusEffects,
  };
  return archetype.defaultRelations?.length
    ? hydrateCompanionRelations(base, archetype.defaultRelations)
    : base;
}

/**
 * Applies or refreshes a timed buff/status directly on a companion instance.
 * @param companion - Target companion instance
 * @param buff - Buff to apply (refreshes duration if same kind already active)
 * @returns Updated companion instance
 */
export function applyBuffToCompanion(
  companion: CompanionInstance,
  buff: Omit<CompanionBuff, "remainingSeconds">,
): CompanionInstance {
  const existing = companion.buffs.find((b) => b.kind === buff.kind);
  if (existing) {
    return {
      ...companion,
      buffs: companion.buffs.map((b) =>
        b.kind === buff.kind
          ? {
              ...b,
              durationSeconds: Math.max(
                b.durationSeconds,
                buff.durationSeconds,
              ),
              magnitude: Math.max(b.magnitude, buff.magnitude),
              remainingSeconds: Math.max(
                b.remainingSeconds,
                buff.durationSeconds,
              ),
            }
          : b,
      ),
    };
  }
  return {
    ...companion,
    buffs: [
      ...companion.buffs,
      { ...buff, remainingSeconds: buff.durationSeconds },
    ],
  };
}

/**
 * Returns whether a companion vanishes permanently when its HP reaches 0
 * instead of entering a revive countdown.
 * @param companion - Companion instance to evaluate
 * @returns True if lethal damage removes the companion permanently
 */
export function isCompanionDismissedOnDeath(
  companion: CompanionInstance,
): boolean {
  if (companion.isTemporary) return true;
  if (companion.relations?.includes("rebirth")) return false;
  return Boolean(companion.dismissOnDeath);
}

/**
 * Applies damage to a companion, consuming active `shield` buffs first, then HP.
 * Temporary allies and health-based companions without `rebirth` expire permanently
 * at 0 HP; companions with `rebirth` enter revive (`reviveRemainingSeconds > 0`).
 * @param companion - Target companion instance
 * @param rawDamage - Incoming damage amount
 * @returns Updated companion plus applied damage, shield absorbed, and transition flags
 */
export function applyDamageToCompanion(
  companion: CompanionInstance,
  rawDamage: number,
): CompanionDamageResult {
  if (
    rawDamage <= 0 ||
    companion.health <= 0 ||
    companion.reviveRemainingSeconds > 0
  ) {
    return {
      companion,
      damageApplied: 0,
      downed: false,
      expired: false,
      shieldAbsorbed: 0,
    };
  }

  let remaining = Math.round(rawDamage);
  let shieldAbsorbed = 0;
  const nextBuffs: CompanionBuff[] = [];

  for (const buff of companion.buffs) {
    if (buff.kind === "shield" && buff.magnitude > 0 && remaining > 0) {
      const absorbed = Math.min(remaining, Math.round(buff.magnitude));
      shieldAbsorbed += absorbed;
      remaining -= absorbed;
      const leftover = buff.magnitude - absorbed;
      if (leftover > 0) {
        nextBuffs.push({ ...buff, magnitude: leftover });
      }
      continue;
    }
    nextBuffs.push(buff);
  }

  const nextHealth = Math.max(0, companion.health - remaining);
  const damageApplied = companion.health - nextHealth;

  if (nextHealth === 0) {
    if (isCompanionDismissedOnDeath(companion)) {
      return {
        companion: {
          ...companion,
          buffs: nextBuffs,
          health: 0,
          remainingLifetimeSeconds:
            companion.remainingLifetimeSeconds !== undefined ? 0 : undefined,
          reviveRemainingSeconds: 0,
        },
        damageApplied,
        downed: true,
        expired: true,
        shieldAbsorbed,
      };
    }
    return {
      companion: {
        ...companion,
        buffs: nextBuffs,
        health: 0,
        reviveRemainingSeconds: companion.stats.reviveSeconds,
      },
      damageApplied,
      downed: true,
      expired: false,
      shieldAbsorbed,
    };
  }

  return {
    companion: {
      ...companion,
      buffs: nextBuffs,
      health: nextHealth,
    },
    damageApplied,
    downed: false,
    expired: false,
    shieldAbsorbed,
  };
}

/**
 * Revives a downed companion immediately, restoring HP and snapping back to formation.
 * Flags `rebirthTriggered` when the companion holds the `rebirth` relation.
 * @param companion - Downed companion instance
 * @param playerPos - Current player position for formation anchor
 * @param totalCompanions - Total pack count for anchor spacing
 * @param healthRatio - Fraction of `maxHealth` restored on revive (`1` default)
 * @returns Updated companion plus `revived` and `rebirthTriggered` flags
 */
export function reviveCompanion(
  companion: CompanionInstance,
  playerPos: GridPoint,
  totalCompanions: number,
  healthRatio = 1,
): {
  companion: CompanionInstance;
  rebirthTriggered: boolean;
  revived: boolean;
} {
  if (companion.reviveRemainingSeconds <= 0 && companion.health > 0) {
    return { companion, rebirthTriggered: false, revived: false };
  }
  const ratio = Math.min(1, Math.max(0.1, healthRatio));
  return {
    companion: {
      ...companion,
      health: Math.max(1, Math.round(companion.stats.maxHealth * ratio)),
      position: getCompanionFormationAnchor(
        playerPos,
        companion.slotIndex,
        totalCompanions,
        companion.combatRole,
      ),
      reviveRemainingSeconds: 0,
    },
    rebirthTriggered: companion.relations?.includes("rebirth") ?? false,
    revived: true,
  };
}

/**
 * Advances `evolution` progress on a companion and applies stage scaling once
 * when crossing Stage 2 or Stage 3 thresholds.
 * @param companion - Target companion instance
 * @param progressDelta - Kills or XP added
 * @param stage2Threshold - Progress needed for Stage 2 (`5` default)
 * @param stage3Threshold - Progress needed for Stage 3 (`15` default)
 * @returns Updated companion and whether it evolved on this call
 */
export function applyCompanionEvolution(
  companion: CompanionInstance,
  progressDelta: number,
  stage2Threshold = 5,
  stage3Threshold = 15,
): {
  companion: CompanionInstance;
  evolved: boolean;
  stage: 1 | 2 | 3;
} {
  const currentStage = companion.evolutionStage ?? 1;
  const nextProgress =
    (companion.evolutionProgress ?? 0) + Math.max(0, progressDelta);
  const res = evaluateCompanionEvolution(
    currentStage,
    nextProgress,
    stage2Threshold,
    stage3Threshold,
  );
  if (!res.evolved) {
    return {
      companion: { ...companion, evolutionProgress: nextProgress },
      evolved: false,
      stage: currentStage,
    };
  }
  const prevScale = currentStage === 3 ? 1.45 : currentStage === 2 ? 1.2 : 1;
  const nextScale = res.nextStage === 3 ? 1.45 : res.nextStage === 2 ? 1.2 : 1;
  const ratio = nextScale / prevScale;
  const nextMaxHp = Math.max(1, Math.round(companion.stats.maxHealth * ratio));
  return {
    companion: {
      ...companion,
      evolutionProgress: nextProgress,
      evolutionStage: res.nextStage,
      health: Math.min(nextMaxHp, Math.round(companion.health * ratio)),
      radius: Number(
        (companion.radius * (res.nextStage === 3 ? 1.15 : 1.08)).toFixed(3),
      ),
      stats: {
        ...companion.stats,
        attackDamage: Math.max(
          1,
          Math.round(companion.stats.attackDamage * ratio),
        ),
        attackRange: Number(
          (
            companion.stats.attackRange *
            (1 + 0.08 * (res.nextStage - currentStage))
          ).toFixed(3),
        ),
        maxHealth: nextMaxHp,
      },
    },
    evolved: true,
    stage: res.nextStage,
  };
}

/**
 * Instantiates a temporary mini-ally spawned by a `breeder` companion.
 * @param parent - Breeder parent companion
 * @param params - Spawn parameters validated by `evaluateBreederSpawn`
 * @param slotIndex - Assigned formation slot
 * @param nextIdRef - Mutable ID counter
 * @returns Temporary companion instance linked to `parent.id`
 */
export function createTemporaryOffspring(
  parent: CompanionInstance,
  params: {
    attackDamage: number;
    lifetimeSeconds: number;
    maxHealth: number;
    parentCompanionId: string;
  },
  slotIndex: number,
  nextIdRef: { value: number },
): CompanionInstance {
  const id = `comp-mini-${parent.archetypeId}-${nextIdRef.value}`;
  nextIdRef.value += 1;
  return {
    accentColor: parent.accentColor,
    affinity: parent.affinity,
    archetypeId: parent.archetypeId,
    attackCooldownRemaining: 0.25,
    attackFlashSeconds: 0,
    attackStyle: parent.attackStyle,
    bodyColor: parent.bodyColor,
    buffs: [],
    combatRole: parent.combatRole,
    facing: parent.facing,
    health: params.maxHealth,
    id,
    isTemporary: true,
    maxLifetimeSeconds: params.lifetimeSeconds,
    name: `${parent.name} Mini`,
    ownerPlayerId: parent.ownerPlayerId ?? "player-1",
    parentCompanionId: params.parentCompanionId,
    position: {
      x: parent.position.x + 0.5,
      y: parent.position.y + 0.3,
    },
    radius: Math.max(0.24, Number((parent.radius * 0.72).toFixed(3))),
    rangedModifiers: parent.rangedModifiers.map((m) =>
      m.kind === "status" ? { ...m, effect: { ...m.effect } } : { ...m },
    ),
    relations: [],
    remainingLifetimeSeconds: params.lifetimeSeconds,
    reviveRemainingSeconds: 0,
    slotIndex,
    stats: {
      ...parent.stats,
      attackDamage: params.attackDamage,
      maxHealth: params.maxHealth,
      reviveSeconds: 0,
    },
    statusEffects: parent.statusEffects.map((s) => ({ ...s })),
  };
}

/**
 * Creates a fused mega-companion from a validated fusion plan.
 * @param members - Living member companions being merged
 * @param plan - Result of `evaluateFusionPlan`
 * @param slotIndex - Formation slot for the fused companion
 * @param nextIdRef - Mutable ID counter
 * @returns Newly created fused companion instance
 */
export function createFusedCompanion(
  members: readonly CompanionInstance[],
  plan: {
    attackDamage: number;
    combinedRelations: CompanionRelationKind[];
    maxHealth: number;
    memberIds: string[];
    statuses: MeleeStatusApplication[];
  },
  slotIndex: number,
  nextIdRef: { value: number },
): CompanionInstance {
  const lead = members[0];
  if (!lead) {
    throw new Error("createFusedCompanion requires at least one member");
  }
  const id = `comp-fused-${nextIdRef.value}`;
  nextIdRef.value += 1;
  const avgX =
    members.reduce((sum, m) => sum + m.position.x, 0) / members.length;
  const avgY =
    members.reduce((sum, m) => sum + m.position.y, 0) / members.length;
  return {
    accentColor: lead.accentColor,
    affinity: lead.affinity,
    archetypeId: lead.archetypeId,
    attackCooldownRemaining: 0.15,
    attackFlashSeconds: 0.25,
    attackStyle: lead.attackStyle,
    bodyColor: lead.bodyColor,
    buffs: [],
    combatRole: lead.combatRole,
    evolutionStage: Math.max(...members.map((m) => m.evolutionStage ?? 1)) as
      | 1
      | 2
      | 3,
    facing: lead.facing,
    fusedMemberIds: [...plan.memberIds],
    health: plan.maxHealth,
    id,
    isFused: true,
    name: `Fused ${lead.name}`,
    ownerPlayerId: lead.ownerPlayerId ?? "player-1",
    position: { x: avgX, y: avgY },
    radius: Number(
      (Math.max(...members.map((m) => m.radius)) * 1.25).toFixed(3),
    ),
    rangedModifiers: lead.rangedModifiers.map((m) =>
      m.kind === "status" ? { ...m, effect: { ...m.effect } } : { ...m },
    ),
    relations: [...plan.combinedRelations],
    reviveRemainingSeconds: 0,
    slotIndex,
    stats: {
      ...lead.stats,
      attackDamage: plan.attackDamage,
      maxHealth: plan.maxHealth,
    },
    statusEffects: plan.statuses.map((s) => ({ ...s })),
  };
}

/**
 * Executes a non-recursive copied action (`mimic` or ready `echo`), preserving
 * owner IDs, outgoing statuses, and snapshot stats captured at copy time.
 * Always stamps `isCopiedAction: true` so downstream handlers never re-copy it.
 * @param action - Immediate mimic or ready delayed echo action
 * @param targets - Living enemy targets (used for melee hits)
 * @param nextIdRef - Mutable ID counter
 * @param rng - Deterministic RNG for crit rolls
 * @returns Emitted melee hits or ranged projectiles plus ownership snapshot
 */
export function executeCompanionCopiedAction(
  action: CompanionMimicAction | CompanionEchoAction,
  targets: readonly CompanionEnemyTarget[],
  nextIdRef: { value: number },
  rng: () => number,
): {
  meleeHits: CompanionMeleeHit[];
  rangedSnapshots: CompanionRangedSnapshot[];
  spawnedPending: PendingProjectileSpawn[];
  spawnedProjectiles: PlayerProjectile[];
} {
  const isMimic = "ownerCompanionId" in action && "statuses" in action;
  const ownerCompanionId = action.ownerCompanionId ?? "comp-unknown";
  const ownerPlayerId = action.ownerPlayerId ?? "player-1";
  const origin = action.origin ? { ...action.origin } : { x: 0, y: 0 };
  const aimDir = normalizeDir(action.aimDir);
  const statuses = isMimic
    ? action.statuses.map((s) => ({ ...s }))
    : (action.snapshotStatuses ?? []).map((s) => ({ ...s }));
  const rangedModifiers = isMimic
    ? action.rangedModifiers
    : (action.snapshotRangedModifiers ?? []);
  const affinity = isMimic
    ? action.affinity
    : (action.snapshotAffinity ?? null);
  const damage = isMimic
    ? action.damage
    : Math.max(
        1,
        Math.round((action.snapshotDamage ?? 10) * action.damageRatio),
      );
  const critChance = isMimic
    ? action.critChance
    : (action.snapshotCritChance ?? 0.1);
  const critMultiplier = isMimic
    ? action.critMultiplier
    : (action.snapshotCritMultiplier ?? 1.5);
  const sourceActionId = action.sourceActionId ?? "copied-action";

  if (action.kind === "melee") {
    const meleeHits: CompanionMeleeHit[] = [];
    const hitRange = 2.1;
    for (const target of targets) {
      const dist = Math.hypot(
        target.position.x - origin.x,
        target.position.y - origin.y,
      );
      if (dist <= hitRange + target.radius) {
        const roll = rollCriticalHit(damage, critChance, critMultiplier, rng);
        meleeHits.push({
          affinity,
          companionId: ownerCompanionId,
          damage: roll.damage,
          enemyId: target.id,
          isCopiedAction: true,
          isCrit: roll.isCrit,
          knockbackDir: normalizeDir({
            x: target.position.x - origin.x,
            y: target.position.y - origin.y,
          }),
          knockbackDist: 0.6,
          origin: { ...origin },
          ownerId: ownerCompanionId,
          ownerPlayerId,
          snapshotAttackDamage: damage,
          snapshotCritChance: critChance,
          snapshotCritMultiplier: critMultiplier,
          sourceActionId,
          statuses,
        });
      }
    }
    return {
      meleeHits,
      rangedSnapshots: [],
      spawnedPending: [],
      spawnedProjectiles: [],
    };
  }

  const baseSpec = {
    ...BASE_RANGED_ATTACK_SPEC,
    affinity,
    color: "#c084fc",
    damage,
    maxRange: 8.2,
    radius: 0.22,
    speed: 9.2,
    statusEffects: statuses,
  };
  const composed = composeRangedSpec(baseSpec, rangedModifiers);
  const launched = spawnRangedProjectiles(
    composed,
    { x: origin.x, y: origin.y + 0.1 },
    aimDir,
    0,
    nextIdRef,
  );
  return {
    meleeHits: [],
    rangedSnapshots: [
      {
        affinity,
        attackDamage: damage,
        companionId: ownerCompanionId,
        critChance,
        critMultiplier,
        isCopiedAction: true,
        maxRange: composed.maxRange,
        ownerId: ownerCompanionId,
        ownerPlayerId,
        pendingProjectileIds: launched.pending.map((p) => p.id),
        projectileIds: launched.projectiles.map((p) => p.id),
        radius: composed.radius,
        sourceActionId,
        speed: composed.speed,
        statuses,
      },
    ],
    spawnedPending: launched.pending,
    spawnedProjectiles: launched.projectiles,
  };
}

/**
 * Finds the nearest enemy within `maxRadius` of `origin`.
 */
function findNearestEnemy(
  origin: GridPoint,
  targets: readonly CompanionEnemyTarget[],
  maxRadius: number,
): { dist: number; target: CompanionEnemyTarget } | null {
  const found = findNearestEntity(origin, targets, { maxRadius });
  return found ? { dist: found.dist, target: found.entity } : null;
}

/**
 * Builds the default projectile modifiers implied by a ranged companion's `attackStyle`.
 */
function getAttackStyleRangedModifiers(
  style: CompanionAttackStyle,
): ProjectileModifier[] {
  if (style === "ranged-cone") {
    return [{ count: 3, kind: "multi-shot", pattern: "cone", spreadRad: 0.45 }];
  }
  if (style === "ranged-boomerang") {
    return [{ kind: "boomerang", resetHitsOnReturn: true }];
  }
  if (style === "ranged-homing") {
    return [{ acquireRadius: 8.5, kind: "homing", turnRateRadPerSec: 5.2 }];
  }
  return [];
}

/**
 * Steps all live companions by `dtSeconds`: updates buffs, revive timers,
 * melee pursuit vs. ranged formation positioning, melee strikes, and ranged
 * projectile launches.
 * @param companions - Active companions
 * @param targets - Living enemy targets
 * @param playerPos - Current player world position
 * @param dtSeconds - Elapsed time step in seconds
 * @param resolveCollision - World collision resolver
 * @param nextIdRef - Mutable id counter
 * @param rng - Optional deterministic RNG for crit rolls
 * @returns Updated companions, melee hits to resolve, and newly launched projectiles
 */
export function stepCompanions(
  companions: readonly CompanionInstance[],
  targets: readonly CompanionEnemyTarget[],
  playerPos: GridPoint,
  dtSeconds: number,
  resolveCollision: (point: GridPoint) => GridPoint = (p) => p,
  nextIdRef: { value: number } = { value: 1 },
  rng: () => number = Math.random,
  options?: StepCompanionsOptions,
): {
  expiredCompanionIds: string[];
  meleeHits: CompanionMeleeHit[];
  nextCompanions: CompanionInstance[];
  revivedCompanionIds: string[];
  spawnedPending: PendingProjectileSpawn[];
  spawnedProjectiles: PlayerProjectile[];
  spawnedRangedSnapshots: CompanionRangedSnapshot[];
} {
  const dt = Math.max(0, dtSeconds);
  const nextCompanions: CompanionInstance[] = [];
  const meleeHits: CompanionMeleeHit[] = [];
  const spawnedProjectiles: PlayerProjectile[] = [];
  const spawnedPending: PendingProjectileSpawn[] = [];
  const spawnedRangedSnapshots: CompanionRangedSnapshot[] = [];
  const revivedCompanionIds: string[] = [];
  const expiredCompanionIds: string[] = [];
  const total = Math.max(1, companions.length);
  const commandByCompId = new Map<string, CompanionCommandOrder>();
  for (const cmd of options?.commandOrders ?? []) {
    commandByCompId.set(cmd.companionId, cmd);
  }
  const targetById = new Map(targets.map((t) => [t.id, t]));

  for (const comp of companions) {
    const buffs = comp.buffs
      .map((b) => ({ ...b, remainingSeconds: b.remainingSeconds - dt }))
      .filter((b) => b.remainingSeconds > 0);

    // Expire duration-based companions and dead non-reviving companions
    let remainingLifetimeSeconds = comp.remainingLifetimeSeconds;
    if (remainingLifetimeSeconds !== undefined) {
      const nextLife = remainingLifetimeSeconds - dt;
      if (nextLife <= 0) {
        expiredCompanionIds.push(comp.id);
        continue;
      }
      remainingLifetimeSeconds = nextLife;
    }
    if (comp.health <= 0 && comp.reviveRemainingSeconds <= 0) {
      expiredCompanionIds.push(comp.id);
      continue;
    }

    // Revive downed companions automatically once their timer finishes
    if (comp.reviveRemainingSeconds > 0) {
      const nextRevive = Math.max(0, comp.reviveRemainingSeconds - dt);
      const revived = nextRevive === 0;
      if (revived) {
        revivedCompanionIds.push(comp.id);
      }
      nextCompanions.push({
        ...comp,
        buffs,
        health: revived ? comp.stats.maxHealth : 0,
        position: revived
          ? getCompanionFormationAnchor(
              playerPos,
              comp.slotIndex,
              total,
              comp.combatRole,
            )
          : comp.position,
        remainingLifetimeSeconds,
        reviveRemainingSeconds: nextRevive,
      });
      continue;
    }

    const isStunned = buffs.some((b) => b.kind === "stun");
    const hasteBonus = buffs
      .filter((b) => b.kind === "haste")
      .reduce((acc, b) => acc + b.magnitude, 0);
    const frenzyBonus = buffs
      .filter((b) => b.kind === "frenzy")
      .reduce((acc, b) => acc + b.magnitude, 0);

    const effectiveMoveSpeed = comp.stats.moveSpeed * (1 + hasteBonus);
    const effectiveCooldown =
      comp.stats.attackCooldownSeconds / (1 + hasteBonus);
    const baseEffectiveDamage = Math.max(
      1,
      Math.round(comp.stats.attackDamage * (1 + frenzyBonus)),
    );
    const effectiveCritChance = Math.min(
      1,
      comp.stats.critChance + (frenzyBonus > 0 ? 0.15 : 0),
    );
    const ownerPlayerId =
      comp.ownerPlayerId ?? options?.ownerPlayerId ?? "player-1";
    const clonedStatuses = comp.statusEffects.map((s) => ({ ...s }));

    let cooldown = Math.max(0, comp.attackCooldownRemaining - dt);
    let flashSeconds = Math.max(0, comp.attackFlashSeconds - dt);
    let attackDurationSeconds = comp.attackDurationSeconds;
    let lastAttackAngle = comp.lastAttackAngle;
    let pos = comp.position;
    let facing = comp.facing;

    const anchor = getCompanionFormationAnchor(
      playerPos,
      comp.slotIndex,
      total,
      comp.combatRole,
      options?.formation,
      options?.timeSeconds,
      options?.aimDir,
    );

    if (isStunned) {
      nextCompanions.push({
        ...comp,
        attackCooldownRemaining: cooldown,
        attackFlashSeconds: flashSeconds,
        buffs,
        remainingLifetimeSeconds,
      });
      continue;
    }

    const activeCommand = commandByCompId.get(comp.id);
    if (activeCommand?.kind === "move-to") {
      const dx = activeCommand.point.x - pos.x;
      const dy = activeCommand.point.y - pos.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.15) {
        const dir = normalizeDir({ x: dx, y: dy });
        if (Math.abs(dir.x) > 0.05) facing = dir.x > 0 ? 1 : -1;
        const step = Math.min(dist, effectiveMoveSpeed * dt);
        pos = resolveCollision({
          x: pos.x + dir.x * step,
          y: pos.y + dir.y * step,
        });
      }
      nextCompanions.push({
        ...comp,
        attackCooldownRemaining: cooldown,
        attackFlashSeconds: flashSeconds,
        buffs,
        facing,
        position: pos,
        remainingLifetimeSeconds,
      });
      continue;
    }

    let chosenTarget: { dist: number; target: CompanionEnemyTarget } | null =
      null;
    if (activeCommand?.kind === "focus-target") {
      const commandedEnemy = targetById.get(activeCommand.enemyId);
      if (commandedEnemy) {
        chosenTarget = {
          dist: Math.hypot(
            commandedEnemy.position.x - pos.x,
            commandedEnemy.position.y - pos.y,
          ),
          target: commandedEnemy,
        };
      }
    }
    const nearest =
      chosenTarget ?? findNearestEnemy(pos, targets, comp.stats.aggroRadius);
    const distToPlayer = Math.hypot(pos.x - playerPos.x, pos.y - playerPos.y);

    // Leash back if too far from the player (unless holding an active focus command)
    const shouldReturnHome =
      !nearest || (!chosenTarget && distToPlayer > comp.stats.aggroRadius + 4);

    if (shouldReturnHome) {
      const toAnchorX = anchor.x - pos.x;
      const toAnchorY = anchor.y - pos.y;
      const distAnchor = Math.hypot(toAnchorX, toAnchorY);
      if (distAnchor > 0.15) {
        const dir = normalizeDir({ x: toAnchorX, y: toAnchorY });
        if (Math.abs(dir.x) > 0.05) facing = dir.x > 0 ? 1 : -1;
        const step = Math.min(distAnchor, effectiveMoveSpeed * dt);
        pos = resolveCollision({
          x: pos.x + dir.x * step,
          y: pos.y + dir.y * step,
        });
      }
    } else if (comp.combatRole === "melee") {
      // Close-up companion rushes into melee range and strikes
      const dx = nearest.target.position.x - pos.x;
      const dy = nearest.target.position.y - pos.y;
      if (Math.abs(dx) > 0.05) facing = dx > 0 ? 1 : -1;
      const reach = comp.stats.attackRange + nearest.target.radius;

      if (nearest.dist <= reach) {
        if (cooldown <= 0) {
          cooldown = effectiveCooldown;
          flashSeconds = 0.28;
          attackDurationSeconds = 0.28;
          lastAttackAngle = Math.atan2(dy, dx);
          const sourceActionId = `comp-atk-${comp.id}-${nextIdRef.value}`;
          nextIdRef.value += 1;
          const strikeTargets =
            comp.attackStyle === "melee-whirlwind" ||
            comp.attackStyle === "melee-cleave"
              ? targets.filter(
                  (t) =>
                    Math.hypot(t.position.x - pos.x, t.position.y - pos.y) <=
                    comp.stats.attackRange + t.radius,
                )
              : [nearest.target];

          for (const struck of strikeTargets) {
            const allyCount = options?.packTacticsTargets?.[struck.id] ?? 1;
            const packMult = comp.relations?.includes("pack-tactics")
              ? evaluatePackTacticsMultiplier(allyCount)
              : 1;
            const snapshotDamage = Math.max(
              1,
              Math.round(baseEffectiveDamage * packMult),
            );
            const roll = rollCriticalHit(
              snapshotDamage,
              effectiveCritChance,
              comp.stats.critMultiplier,
              rng,
            );
            meleeHits.push({
              affinity: comp.affinity,
              companionId: comp.id,
              damage: roll.damage,
              enemyId: struck.id,
              isCopiedAction: false,
              isCrit: roll.isCrit,
              knockbackDir: normalizeDir({
                x: struck.position.x - pos.x,
                y: struck.position.y - pos.y,
              }),
              knockbackDist: comp.stats.knockbackDistance,
              origin: { ...pos },
              ownerId: comp.id,
              ownerPlayerId,
              snapshotAttackDamage: snapshotDamage,
              snapshotCritChance: effectiveCritChance,
              snapshotCritMultiplier: comp.stats.critMultiplier,
              sourceActionId,
              statuses: clonedStatuses,
            });
          }

          options?.onCompanionAttack?.({
            aimDir: normalizeDir({ x: dx, y: dy }),
            companionId: comp.id,
            damage: baseEffectiveDamage,
            isCopiedAction: false,
            kind: "melee",
            origin: { ...pos },
            ownerPlayerId,
            sourceActionId,
            statuses: clonedStatuses,
          });
        }
      } else {
        const dir = normalizeDir({ x: dx, y: dy });
        const step = Math.min(
          nearest.dist - reach * 0.7,
          effectiveMoveSpeed * dt,
        );
        pos = resolveCollision({
          x: pos.x + dir.x * Math.max(0, step),
          y: pos.y + dir.y * Math.max(0, step),
        });
      }
    } else {
      // Ranged companion stays near formation while firing projectiles at targets in range
      const toAnchorX = anchor.x - pos.x;
      const toAnchorY = anchor.y - pos.y;
      const distAnchor = Math.hypot(toAnchorX, toAnchorY);
      if (distAnchor > 0.2) {
        const dir = normalizeDir({ x: toAnchorX, y: toAnchorY });
        const step = Math.min(distAnchor, effectiveMoveSpeed * dt);
        pos = resolveCollision({
          x: pos.x + dir.x * step,
          y: pos.y + dir.y * step,
        });
      }

      const aimX = nearest.target.position.x - pos.x;
      const aimY = nearest.target.position.y - pos.y;
      if (Math.abs(aimX) > 0.05) facing = aimX > 0 ? 1 : -1;

      if (
        nearest.dist <= comp.stats.attackRange + nearest.target.radius &&
        cooldown <= 0
      ) {
        cooldown = effectiveCooldown;
        flashSeconds = 0.24;
        attackDurationSeconds = 0.24;
        lastAttackAngle = Math.atan2(aimY, aimX);
        const sourceActionId = `comp-atk-${comp.id}-${nextIdRef.value}`;
        nextIdRef.value += 1;
        const allyCount = options?.packTacticsTargets?.[nearest.target.id] ?? 1;
        const packMult = comp.relations?.includes("pack-tactics")
          ? evaluatePackTacticsMultiplier(allyCount)
          : 1;
        const snapshotDamage = Math.max(
          1,
          Math.round(baseEffectiveDamage * packMult),
        );
        const baseSpec = {
          ...BASE_RANGED_ATTACK_SPEC,
          affinity: comp.affinity,
          color: comp.bodyColor,
          damage: snapshotDamage,
          maxRange: comp.stats.attackRange + 1.5,
          radius: 0.22,
          speed: 9.2,
          statusEffects: clonedStatuses,
        };
        const composed = composeRangedSpec(baseSpec, [
          ...getAttackStyleRangedModifiers(comp.attackStyle),
          ...comp.rangedModifiers,
        ]);
        const launched = spawnRangedProjectiles(
          composed,
          { x: pos.x, y: pos.y + 0.1 },
          { x: aimX, y: aimY },
          0,
          nextIdRef,
        );
        spawnedProjectiles.push(...launched.projectiles);
        spawnedPending.push(...launched.pending);
        spawnedRangedSnapshots.push({
          affinity: comp.affinity,
          attackDamage: snapshotDamage,
          companionId: comp.id,
          critChance: effectiveCritChance,
          critMultiplier: comp.stats.critMultiplier,
          isCopiedAction: false,
          maxRange: composed.maxRange,
          ownerId: comp.id,
          ownerPlayerId,
          pendingProjectileIds: launched.pending.map((p) => p.id),
          projectileIds: launched.projectiles.map((p) => p.id),
          radius: composed.radius,
          sourceActionId,
          speed: composed.speed,
          statuses: clonedStatuses,
        });

        options?.onCompanionAttack?.({
          aimDir: normalizeDir({ x: aimX, y: aimY }),
          companionId: comp.id,
          damage: snapshotDamage,
          isCopiedAction: false,
          kind: "ranged",
          origin: { ...pos },
          ownerPlayerId,
          sourceActionId,
          statuses: clonedStatuses,
        });
      }
    }

    nextCompanions.push({
      ...comp,
      attackCooldownRemaining: cooldown,
      attackDurationSeconds,
      attackFlashSeconds: flashSeconds,
      buffs,
      facing,
      lastAttackAngle,
      position: pos,
      remainingLifetimeSeconds,
    });
  }

  return {
    expiredCompanionIds,
    meleeHits,
    nextCompanions,
    revivedCompanionIds,
    spawnedPending,
    spawnedProjectiles,
    spawnedRangedSnapshots,
  };
}
