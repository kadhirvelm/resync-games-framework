import type { EnemyArchetype } from "../../data/regionContent";
import type { PowerRecipe } from "../powerLab/types";
import type { SandboxDraft } from "../sandboxBuilder";
import type { GridPoint } from "../wandererSimulation";

/** Combat archetype role communicating what tactical question an enemy asks the player. */
export type EnemyRole =
  | "ambusher"
  | "artillery"
  | "bruiser"
  | "controller"
  | "skirmisher"
  | "swarmer"
  | "vanguard";

/** Distinct movement & engagement patterns inspired by Sephiria, Hades, Dungreed, Enter the Gungeon, Binding of Isaac, Nuclear Throne, and Wizard of Legend. */
export type EnemyMovementBehaviorId =
  | "ambush-mimic"
  | "burrow"
  | "chase"
  | "coward-support"
  | "flank"
  | "kamikaze"
  | "kite"
  | "leap-slam"
  | "lunge-dash"
  | "teleport-ambush"
  | "turret";

/** Composable interaction traits that alter counterplay, defense, ally support, or death behavior. */
export type EnemyInteractionTraitId =
  | "ally-healer"
  | "ally-shield-pulse"
  | "armor-plates"
  | "avenger-enrage"
  | "death-burst"
  | "directional-shield"
  | "enrage-low-hp"
  | "hazard-trail"
  | "projectile-reflect"
  | "regenerator"
  | "splitter"
  | "sticky-webber"
  | "stone-shell-cycle"
  | "target-dummy"
  | "tether-aura"
  | "thorns-shell";

/** Enemy-only attack patterns that players normally do not have (bullet-hell patterns, mortars, summons, sticky webs). */
export type EnemySignatureAttackId =
  "cross-volley" | "mortar-lob" | "spiral-barrage" | "summon-adds" | "web-shot";

/** Core numeric tuning for a basic enemy construct. */
export interface EnemyConstructStats {
  aggroRadius: number;
  attackCooldownSeconds: number;
  attackDamage: number;
  attackRange: number;
  leashRadius: number;
  maxHealth: number;
  moveSpeed: number;
  telegraphSeconds: number;
  xpReward: number;
}

/** A Power Lab power (or enemy-only signature attack) equipped onto an enemy construct. */
export interface EnemyPowerSlot {
  /** Editable Power Lab draft driving ranged, melee, beam, zone, defense, or aura execution. */
  draft: SandboxDraft;
  /** Optional display label override (defaults to compiled ability name). */
  label: string;
  /** When set, fires an enemy-only signature attack instead of the Power Lab draft. */
  signatureAttack?: EnemySignatureAttackId;
  /** Optional compiled PowerRecipe snapshot if imported from the Character Power Lab library. */
  sourceRecipe?: PowerRecipe;
  /** Optional imported Power Lab recipe reference (kept in sync with draft when imported). */
  sourceRecipeId?: string;
}

/** Visual monster silhouette drawn on the 2D sketchbook canvas (24 families). */
export type EnemyBodyShape =
  | "automaton"
  | "bat"
  | "beetle"
  | "burrower-worm"
  | "crab"
  | "crystal"
  | "cultist"
  | "elemental"
  | "floating-eye"
  | "goblin"
  | "golem"
  | "imp"
  | "knight"
  | "mimic-chest"
  | "mushroom"
  | "plant-beast"
  | "serpent"
  | "skeleton"
  | "slime"
  | "spider"
  | "sprite"
  | "tentacle"
  | "toad"
  | "wraith";

/** One-click stat weight-class profiles for rapid enemy tuning. */
export type EnemyStatProfileId =
  | "artillery"
  | "assassin"
  | "bruiser"
  | "glass-cannon"
  | "juggernaut"
  | "miniboss"
  | "skirmisher"
  | "sniper"
  | "support"
  | "swarmer";

/** Metadata & stat bundle for one quick stat profile in the Enemy Lab. */
export interface EnemyStatProfileMeta {
  hint: string;
  id: EnemyStatProfileId;
  label: string;
  scale: number;
  stats: EnemyConstructStats;
}

/** Metadata describing one monster silhouette in the Enemy Lab catalog. */
export interface EnemyBodyShapeMeta {
  defaultBaseKind: EnemyArchetype["kind"];
  hint: string;
  id: EnemyBodyShape;
  label: string;
}

/** Fine-grained behavioral dials controlling aggression, pacing, spacing, and special moves. */
export interface EnemyMovementTuning {
  /** Overrides cooldown (s) between special moves (dash, burrow, leap, blink). */
  abilityCooldownSeconds?: number;
  /** Multiplier applied to chase/pursuit movement speed (`0.5`..`1.8`). */
  chaseSpeedMult?: number;
  /** Distance (world units) for `lunge-dash` surges (`2.0`..`7.5`). */
  dashDistance?: number;
  /** Optional hysteresis distance (units) where an already-aggroed enemy lets go (`undefined` = `aggroRadius * 1.35`). */
  disengageRadius?: number;
  /** When true, keeps stepping toward/orbiting the player during attack wind-up. */
  moveWhileTelegraphing?: boolean;
  /** Multiplier applied to idle home-territory patrol speed (`0` = stands guard). */
  patrolSpeedMult?: number;
  /** Preferred combat distance override in world units (`undefined` = auto from attack range). */
  preferredRange?: number;
  /** Seconds to keep chasing after the player leaves `aggroRadius` before dropping aggro (`0`..`15`). */
  pursuitMemorySeconds?: number;
  /** Punish/recovery pause (s) after dashes, burrows, and leaps (`0.15`..`1.5`). */
  recoverySeconds?: number;
  /** When true (default), walks back to spawn point after giving up pursuit. */
  returnHomeOnDisengage?: boolean;
}

/** One-click temperament preset tuning enemy aggression and pacing. */
export type EnemyTemperamentId =
  "aggressive" | "cautious" | "relentless" | "steady";

/** Authored composable enemy construct blueprint created in the Enemy Lab. */
export interface EnemyConstructBlueprint {
  accentColor: string;
  baseKind: EnemyArchetype["kind"];
  /** Visual monster silhouette (falls back to `baseKind` if omitted in older saved data). */
  bodyShape?: EnemyBodyShape;
  id: string;
  interactionTraits: EnemyInteractionTraitId[];
  movementBehavior: EnemyMovementBehaviorId;
  /** Fine-grained behavioral dials controlling aggression, pacing, spacing, and special moves. */
  movementTuning?: EnemyMovementTuning;
  name: string;
  /** Primary attack power (and optional secondary special power) from the Power Lab. */
  powerSlots: EnemyPowerSlot[];
  role: EnemyRole;
  scale: number;
  stats: EnemyConstructStats;
  tagline: string;
}

/** Active locomotion/behavior phase for an enemy instance with a construct blueprint. */
export type EnemyBehaviorPhase =
  | "active"
  | "arming-detonate"
  | "burrowing"
  | "dashing"
  | "disguised"
  | "emerging"
  | "leaping"
  | "recovering"
  | "teleporting";

/** Per-instance runtime state driving unique enemy behaviors and interaction traits. */
export interface EnemyBehaviorRuntime {
  /** Cooldown before next special movement maneuver (burrow, dash, leap, teleport). */
  abilityCooldownSeconds: number;
  /** Number of allies whose death has escalated this enemy via `avenger-enrage`. */
  avengerStacks: number;
  /** Remaining hit-absorbing plates for `armor-plates`. */
  armorPlatesRemaining: number;
  /** Remaining temporary barrier HP from a `defense` power slot or Voidstone shield pulse. */
  barrierAmount: number;
  /** Cumulative damage taken by a `target-dummy` since its last idle reset. */
  dummyTotalDamage?: number;
  /** Elapsed combat seconds since the first hit of the current `target-dummy` combo. */
  dummyCombatSeconds?: number;
  /** One-shot cumulative damage summary emitted when a `target-dummy` resets after 3s idle. */
  dummyPendingReport?: { dps: number; totalDamage: number } | null;
  /** Whether an enemy with `enrage-low-hp` or `avenger-enrage` is currently frenzied. */
  enraged: boolean;
  /** Timer until next `hazard-trail` puddle drop while moving. */
  hazardTrailCooldownSeconds: number;
  /** True when the enemy currently has active aggro on the player. */
  isAggroed?: boolean;
  /** True while `stone-shell-cycle` is in its invulnerable shell phase. */
  isInvulnerableShell: boolean;
  /** Whether the enemy is currently untargetable (underground, airborne, or mid-blink). */
  isUntargetable: boolean;
  /** Index of the next power slot to fire (alternates when 2 powers are equipped). */
  nextPowerSlotIndex: number;
  /** Current movement/telegraph phase. */
  phase: EnemyBehaviorPhase;
  /** Total duration of the current phase (for smooth 0..1 progress interpolation). */
  phaseDurationSeconds: number;
  /** Remaining seconds in the current phase. */
  phaseRemainingSeconds: number;
  /** Starting position of a dash, burrow, leap, or blink. */
  phaseStartPos: GridPoint | null;
  /** Locked target destination of a dash, burrow, leap, or blink. */
  phaseTargetPos: GridPoint | null;
  /** Running angle/step counter for rotating bullet-hell spirals and alternating cross volleys. */
  patternStep: number;
  /** True while walking back to `homePoint` after losing aggro. */
  returningHome?: boolean;
  /** True when a `kamikaze` enemy just detonated and should be removed from play. */
  selfDestructed: boolean;
  /** Current shield facing angle in radians (used by `directional-shield`). */
  shieldAngleRad: number;
  /** Split generation (`0` = original, `1` = spawned child that will not split again). */
  splitGeneration: number;
  /** Elapsed cycle timer for `stone-shell-cycle` (3.4s open, 1.6s invulnerable). */
  stoneShellCycleSeconds: number;
  /** Preferred orbit direction (`-1` or `1`) for `flank`. */
  strafeDirection: -1 | 1;
  /** Cooldown before next `ally-shield-pulse` or `ally-healer` support pulse. */
  supportPulseCooldownSeconds: number;
  /** Remaining time on a temporary tether/warding aura pulse. */
  tetherPulseCooldownSeconds: number;
  /** Seconds elapsed since this enemy last took damage (for `regenerator`). */
  timeSinceDamagedSeconds: number;
  /** Seconds elapsed since the player was last inside `aggroRadius`. */
  timeSinceSawPlayerSeconds?: number;
}

/** Metadata describing one movement behavior in the Enemy Lab catalog. */
export interface EnemyMovementBehaviorMeta {
  cooldownSeconds: number;
  counterplay: string;
  /** One-line card hint. */
  hint: string;
  id: EnemyMovementBehaviorId;
  label: string;
  summary: string;
  telegraphCue: string;
}

/** Metadata describing one interaction trait in the Enemy Lab catalog. */
export interface EnemyInteractionTraitMeta {
  counterplay: string;
  /** One-line card hint. */
  hint: string;
  id: EnemyInteractionTraitId;
  label: string;
  summary: string;
}

/** Metadata describing one enemy-only signature attack in the Enemy Lab catalog. */
export interface EnemySignatureAttackMeta {
  counterplay: string;
  hint: string;
  id: EnemySignatureAttackId;
  label: string;
  summary: string;
}

/** Saved enemy construct entry stored in localStorage. */
export interface SavedEnemyConstruct {
  blueprint: EnemyConstructBlueprint;
  savedAtIso: string;
}
