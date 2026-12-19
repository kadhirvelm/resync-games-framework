import type { GameRoomValue } from "../websockets/game";
import type { ContentRoleKind } from "./content";

/** Stable multiplayer game identifier for The Wanderers. */
export const WANDERERS_GAME_ID = "the-wanderers";

/** Maximum simultaneous players in a Wanderers co-op room. */
export const WANDERERS_MAX_PLAYERS = 4;

/** Current JSON-safe schema version for `PowerRecipe` and saved subtrees. */
export const POWER_RECIPE_SCHEMA_VERSION = 1 as const;

/** Maximum nesting depth for child effect nodes and triggered payloads. */
export const POWER_MAX_NODE_DEPTH = 3 as const;

/** Maximum serialized JSON byte size accepted for an imported recipe or bundle. */
export const POWER_MAX_IMPORT_BYTES = 64 * 1024;

/** 2D world-space coordinate (+X right, +Y up, world units). */
export interface WanderersPoint {
  x: number;
  y: number;
}

/**
 * Explicit JSON-safe duration specification.
 * Persistent durations use `{ kind: "persistent" }` instead of `Infinity`.
 */
export type DurationSpec =
  | { kind: "instant" }
  | { kind: "persistent" }
  | { kind: "seconds"; seconds: number };

/** Origin surface where a power recipe can be authored or equipped. */
export type PowerSourceKind =
  "ability" | "aura" | "character-passive" | "companion" | "item" | "movement";

/** Input / lifecycle activation mode for a recipe. */
export interface PowerActivationSpec {
  chargeMaxSeconds?: number;
  channelTickSeconds?: number;
  mode:
    | "active-press"
    | "charge-release"
    | "channel"
    | "passive"
    | "periodic"
    | "recast"
    | "triggered";
  slotHint?: 0 | 1 | 2 | "basic-melee" | "basic-ranged" | "dodge";
}

/** Targeting mode and maximum range for a recipe. */
export interface PowerTargetingSpec {
  maxRange: number;
  mode:
    | "aim-direction"
    | "ally-lowest-hp"
    | "cursor-point"
    | "nearest-enemy"
    | "self";
}

/** Primary delivery mechanism for a recipe. */
export type PowerDeliveryKind =
  | "area"
  | "aura"
  | "beam"
  | "companion"
  | "construct"
  | "defense"
  | "melee"
  | "movement"
  | "projectile";

/** Spatial delivery geometry parameters. */
export interface PowerGeometrySpec {
  count: number;
  pattern:
    | "arc"
    | "beam"
    | "burst"
    | "cone"
    | "cross"
    | "flurry"
    | "line"
    | "orbit"
    | "parallel"
    | "point"
    | "ring"
    | "single";
  radius: number;
  range: number;
  spreadRad?: number;
  width?: number;
}

/** Resource costs, cooldown, and charge capacity for a recipe. */
export interface PowerCostSpec {
  bloodMagicHpRatio?: number;
  consumeShieldRatio?: number;
  cooldownSeconds: number;
  heatCost?: number;
  manaCost: number;
  maxCharges: number;
}

/** JSON-safe composable boolean condition tree for conditional effects. */
export type PowerTriggerPredicateNode =
  | { kind: "always" }
  | { kind: "target-has-status"; status: string }
  | { kind: "target-hp-below"; ratio: number }
  | { kind: "player-hp-below"; ratio: number }
  | { kind: "player-hp-above"; ratio: number }
  | { kind: "mana-below"; ratio: number }
  | { kind: "combo-step-equals"; step: number }
  | { kind: "distance-below"; distance: number }
  | { kind: "nth-count"; n: number }
  | { kind: "and"; predicates: PowerTriggerPredicateNode[] }
  | { kind: "or"; predicates: PowerTriggerPredicateNode[] }
  | { kind: "not"; predicate: PowerTriggerPredicateNode };

/** Category discriminant for an `EffectNode`. */
export type PowerEffectNodeCategory =
  | "aura"
  | "behavior"
  | "companion"
  | "construct"
  | "cooldown-loop"
  | "damage"
  | "defense"
  | "mark"
  | "movement"
  | "passive"
  | "payload"
  | "preset"
  | "resource"
  | "spatial"
  | "status"
  | "trigger"
  | "weapon";

/** Lifecycle timing hook when an `EffectNode` executes. */
export type PowerEffectTiming =
  | "on-bounce"
  | "on-cast"
  | "on-channel-tick"
  | "on-dash-end"
  | "on-dash-start"
  | "on-detonate"
  | "on-expire"
  | "on-field-cross"
  | "on-hit"
  | "on-hurt"
  | "on-impact"
  | "on-kill"
  | "on-land"
  | "on-perfect-dodge"
  | "on-periodic"
  | "on-return"
  | "on-spawn"
  | "passive";

/** Primitive JSON-safe parameter value on an `EffectNode`. */
export type PowerParamScalar = boolean | number | string;

/**
 * Reusable, JSON-safe typed effect node inside a `PowerRecipe` or saved subtree.
 * Ordered array position defines deterministic execution order (e.g. apply Wet, then Shock).
 */
export interface PowerEffectNode {
  canChain?: boolean;
  category: PowerEffectNodeCategory;
  chance?: number;
  children?: PowerEffectNode[];
  duration?: DurationSpec;
  /** Canonical feature ID registered in `PowerNodeRegistry` (e.g. `"status:wet"`). */
  featureId: string;
  internalCooldownSeconds?: number;
  /** Unique stable ID within the recipe for UI editing, trace attribution, and diffs. */
  nodeId: string;
  originMode?: "caster" | "companion" | "impact-point" | "victim";
  params: Record<string, PowerParamScalar>;
  predicate?: PowerTriggerPredicateNode;
  stackingMode?:
    | "add-stacks"
    | "independent"
    | "max-magnitude"
    | "refresh-duration"
    | "replace";
  targetMode?:
    | "allies-in-radius"
    | "enemies-in-radius"
    | "hit-target"
    | "nearest-enemy"
    | "self";
  timing: PowerEffectTiming;
}

/** Presentation and artist-preview metadata attached to a recipe. */
export interface PowerPresentationSpec {
  accentColor: string;
  iconKey?: string;
  stageCues?: string[];
}

/**
 * Versioned, JSON-safe authored representation of a composable power, relic,
 * aura, companion skill, or movement action.
 */
export interface PowerRecipe {
  activation: PowerActivationSpec;
  conditions?: PowerTriggerPredicateNode;
  costs: PowerCostSpec;
  delivery: PowerDeliveryKind;
  description: string;
  geometry: PowerGeometrySpec;
  id: string;
  name: string;
  nodes: PowerEffectNode[];
  presentation: PowerPresentationSpec;
  schemaVersion: typeof POWER_RECIPE_SCHEMA_VERSION;
  source: PowerSourceKind;
  tags: string[];
  targeting: PowerTargetingSpec;
}

/** Team ownership tag attached to actors, projectiles, zones, and events. */
export type CombatTeam = "enemy" | "neutral" | "player";

/** Unified input and admin command boundary shared by live, preview, and server combat. */
export type WanderersCombatCommand =
  | {
      actorId: string;
      aim: WanderersPoint;
      clientTick: number;
      kind: "aim";
      seq: number;
    }
  | {
      actorId: string;
      clientTick: number;
      moveInput: WanderersPoint;
      seq: number;
      walkSlow: boolean;
    }
  | {
      actorId: string;
      aim: WanderersPoint;
      clientTick: number;
      kind: "dodge";
      seq: number;
    }
  | {
      actorId: string;
      aim: WanderersPoint;
      chargeRatio?: number;
      clientTick: number;
      inputPhase: "hold" | "press" | "recast" | "release";
      kind: "cast-slot";
      seq: number;
      slot: 0 | 1 | 2 | "basic-melee" | "basic-ranged" | "ink-nova";
    }
  | {
      actorId: string;
      clientTick: number;
      kind: "equip-recipe";
      recipe: PowerRecipe;
      seq: number;
      slotIndex: 0 | 1 | 2;
    }
  | {
      actorId: string;
      aim: WanderersPoint;
      chargeRatio?: number;
      clientTick: number;
      kind: "test-cast";
      recipe: PowerRecipe;
      seq: number;
    }
  | {
      actorId: string;
      clientTick: number;
      dtSeconds: number;
      kind: "revive-step";
      seq: number;
    };

/** Discriminated domain event kind emitted in deterministic simulation order. */
export type WanderersDomainEventKind =
  | "ability-cast"
  | "ability-rejected"
  | "actor-downed"
  | "actor-healed"
  | "actor-revived"
  | "airborne-landed"
  | "airborne-launched"
  | "budget-exhausted"
  | "channel-stopped"
  | "companion-action"
  | "damage-dealt"
  | "enemy-killed"
  | "field-combo"
  | "movement-executed"
  | "payload-fired"
  | "projectile-bounced"
  | "projectile-expired"
  | "projectile-impact"
  | "projectile-spawned"
  | "reaction-triggered"
  | "resource-changed"
  | "scheduled-strike-fired"
  | "status-applied"
  | "status-expired"
  | "trigger-fired";

/**
 * Ordered, JSON-safe domain event emitted by the deterministic combat loop.
 * Used identically for event dispatch, combat trace inspection, parity tests, and server deltas.
 */
export interface WanderersDomainEvent {
  actorId: string;
  aim?: WanderersPoint;
  amount?: number;
  castId: string;
  damage?: number;
  depth: number;
  eventId: string;
  isCrit?: boolean;
  kind: WanderersDomainEventKind;
  nodeId?: string;
  origin: WanderersPoint;
  originEntityKind:
    | "companion"
    | "construct"
    | "enemy"
    | "field"
    | "player"
    | "projectile"
    | "world";
  parentEventId?: string;
  postHitHp?: number;
  preHitHp?: number;
  reactionId?: string;
  rejectedReason?: string;
  seq: number;
  statusId?: string;
  tags: string[];
  targetId?: string;
  team: CombatTeam;
  tick: number;
}

/** Compact actor state synchronized in authoritative multiplayer rooms. */
export interface WanderersActorSummary {
  downedReviveProgress: number;
  facing: -1 | 1;
  health: number;
  id: string;
  lastProcessedSeq: number;
  level: number;
  mana: number;
  maxHealth: number;
  maxMana: number;
  name: string;
  position: WanderersPoint;
  status: "alive" | "downed";
}

/** Compact enemy state synchronized in authoritative multiplayer rooms. */
export interface WanderersEnemySummary {
  airborneHeight: number;
  health: number;
  id: string;
  isAlpha: boolean;
  isBoss: boolean;
  kind: "meadow-boss" | "slime" | "sprite";
  maxHealth: number;
  position: WanderersPoint;
  statuses: Array<{ id: string; remainingSeconds: number; stacks: number }>;
}

/** Compact content-release pin stored in room state and exchanged on start/sync. */
export interface WanderersContentReleasePin {
  /** Runtime compatibility version required by clients joining the room. */
  compatibilityVersion: number;
  /** Hash identifying the exact published manifest payload. */
  manifestHash: string;
  /** Stable published release identifier. */
  releaseId: string;
  /** Monotonic published release version number. */
  version: number;
}

/**
 * Explicit co-op multiplayer support matrix for every Wanderers content role.
 * Roles marked `"solo-only"` are strictly gated out of online multiplayer rooms
 * until server-side simulation parity is implemented.
 */
export const WANDERERS_COOP_ROLE_SUPPORT: Record<
  ContentRoleKind,
  "supported" | "solo-only"
> = {
  ability: "supported",
  boss: "solo-only",
  companion: "solo-only",
  enemy: "solo-only",
  evolution: "solo-only",
  item: "supported",
  passive: "solo-only",
  "player-skin": "supported",
  prop: "solo-only",
  "standalone-media": "supported",
  "terrain-layer": "solo-only",
};

/**
 * Returns whether the given content role is supported in online co-op rooms.
 * @param role - Content role discriminator to check
 * @returns `true` when the role is marked `"supported"` in `WANDERERS_COOP_ROLE_SUPPORT`
 */
export function isRoleCoopSupported(role: ContentRoleKind): boolean {
  return WANDERERS_COOP_ROLE_SUPPORT[role] === "supported";
}

/** Compact authoritative room state stored inside `GameRoomState.gameState`. */
export interface WanderersServerRoomState {
  allowLabMutations: boolean;
  /** Optional pinned published content release for this room. */
  contentReleasePin?: WanderersContentReleasePin;
  defeatedEnemyIds: string[];
  enemies: WanderersEnemySummary[];
  members: Record<string, WanderersActorSummary>;
  phase: "lobby" | "playing" | "victory" | "wiped";
  runId: string | null;
  runNonce: number;
  seed: number;
  tick: number;
}

/** Incremental delta broadcast between periodic recovery snapshots. */
export interface WanderersDeltaFrame {
  changedActors: WanderersActorSummary[];
  changedEnemies: WanderersEnemySummary[];
  events: WanderersDomainEvent[];
  removedEnemyIds: string[];
  runId: string;
  seq: number;
  tick: number;
}

/** Full periodic recovery snapshot for newly reconnected or desynced clients. */
export interface WanderersCompactSnapshot {
  roomState: WanderersServerRoomState;
  seq: number;
}

/** Type helper asserting `WanderersServerRoomState` stays compatible with `GameRoomValue`. */
export type WanderersRoomGameValue = GameRoomValue & Record<string, unknown>;
