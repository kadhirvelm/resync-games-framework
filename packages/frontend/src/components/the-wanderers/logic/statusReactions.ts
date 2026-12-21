import { CONFUSION_BUILDUP_THRESHOLD, MAX_POISON_STACKS } from "./meleeSkills";
import type { GridPoint } from "./wandererSimulation";

/** Maximum world distance in units that Conduct lightning arcs to wet peers. */
export const CONDUCT_JUMP_RADIUS = 3.8;

/** Secondary damage ratio dealt to wet peers struck by Conduct chain lightning. */
export const CONDUCT_SECONDARY_DAMAGE_RATIO = 0.75;

/** Functional category for status effects. */
export type ExtendedStatusCategory = "control" | "damage" | "vulnerability";

/** How re-applying an existing status updates stacks, magnitude, and timer. */
export type StatusStackPolicy =
  "refresh-duration" | "refresh-stronger" | "stack-and-refresh";

/** Existing legacy `EnemyInstance` status identifiers reconciled with `STATUS_CATALOG`. */
export type LegacyEnemyStatusId =
  "bleed" | "burn" | "chill" | "confusion" | "poison" | "stun";

/** Full catalog of 28 expanded status effect identifiers. */
export type ExtendedStatusId =
  | "bleed"
  | "blind"
  | "brittle"
  | "burn"
  | "charm"
  | "chill"
  | "confusion"
  | "corrosion"
  | "cursed"
  | "doom"
  | "exposed"
  | "fear"
  | "freeze"
  | "gravity"
  | "infection"
  | "linked"
  | "magnetized"
  | "oiled"
  | "petrified"
  | "poison"
  | "root"
  | "shock"
  | "shrunken"
  | "silence"
  | "stun"
  | "suspension"
  | "taunt"
  | "wet";

/** Metadata definition for one status effect. */
export interface ExtendedStatusDefinition {
  bgColor: string;
  category: ExtendedStatusCategory;
  color: string;
  defaultDurationSeconds: number;
  defaultMagnitude: number;
  hint: string;
  isControl: boolean;
  label: string;
  legacyStatusId?: LegacyEnemyStatusId;
  maxStacks: number;
  stackPolicy: StatusStackPolicy;
  tickIntervalSeconds: number;
}

/** Default periodic tick interval in seconds for DoT statuses. */
export const STATUS_DOT_TICK_INTERVAL_SECONDS = 0.5;

/** Complete 28-status catalog reconciled with legacy combat statuses. */
export const STATUS_CATALOG = {
  bleed: {
    bgColor: "#fef2f2",
    category: "damage",
    color: "#b91c1c",
    defaultDurationSeconds: 3.0,
    defaultMagnitude: 6,
    hint: "Damage over time; worse when moving",
    isControl: false,
    label: "Bleed",
    legacyStatusId: "bleed",
    maxStacks: 5,
    stackPolicy: "stack-and-refresh",
    tickIntervalSeconds: STATUS_DOT_TICK_INTERVAL_SECONDS,
  },
  blind: {
    bgColor: "#f1f5f9",
    category: "control",
    color: "#334155",
    defaultDurationSeconds: 2.5,
    defaultMagnitude: 0.55,
    hint: "Reduces attack accuracy",
    isControl: true,
    label: "Blind",
    maxStacks: 1,
    stackPolicy: "refresh-stronger",
    tickIntervalSeconds: 0,
  },
  brittle: {
    bgColor: "#f8fafc",
    category: "vulnerability",
    color: "#e2e8f0",
    defaultDurationSeconds: 3.0,
    defaultMagnitude: 0.35,
    hint: "Amplifies next physical hit",
    isControl: false,
    label: "Brittle",
    maxStacks: 3,
    stackPolicy: "stack-and-refresh",
    tickIntervalSeconds: 0,
  },
  burn: {
    bgColor: "#fff7ed",
    category: "damage",
    color: "#f97316",
    defaultDurationSeconds: 2.8,
    defaultMagnitude: 6,
    hint: "Fiery damage over time",
    isControl: false,
    label: "Burn",
    legacyStatusId: "burn",
    maxStacks: 3,
    stackPolicy: "stack-and-refresh",
    tickIntervalSeconds: STATUS_DOT_TICK_INTERVAL_SECONDS,
  },
  charm: {
    bgColor: "#fdf2f8",
    category: "control",
    color: "#ec4899",
    defaultDurationSeconds: 4.0,
    defaultMagnitude: 1,
    hint: "Temporarily fights for you",
    isControl: true,
    label: "Charm",
    maxStacks: 1,
    stackPolicy: "refresh-duration",
    tickIntervalSeconds: 0,
  },
  chill: {
    bgColor: "#f0f9ff",
    category: "damage",
    color: "#38bdf8",
    defaultDurationSeconds: 2.5,
    defaultMagnitude: 0.4,
    hint: "Slows movement & freezes when wet",
    isControl: false,
    label: "Chill",
    legacyStatusId: "chill",
    maxStacks: 2,
    stackPolicy: "stack-and-refresh",
    tickIntervalSeconds: 0,
  },
  confusion: {
    bgColor: "#faf5ff",
    category: "control",
    color: "#a855f7",
    defaultDurationSeconds: 2.8,
    defaultMagnitude: 1,
    hint: "Attacks wrong targets",
    isControl: true,
    label: "Confusion",
    legacyStatusId: "confusion",
    maxStacks: 1,
    stackPolicy: "refresh-duration",
    tickIntervalSeconds: 0,
  },
  corrosion: {
    bgColor: "#f7fee7",
    category: "damage",
    color: "#84cc16",
    defaultDurationSeconds: 4.0,
    defaultMagnitude: 2,
    hint: "Reduces defense per stack",
    isControl: false,
    label: "Corrosion",
    maxStacks: 5,
    stackPolicy: "stack-and-refresh",
    tickIntervalSeconds: 0,
  },
  cursed: {
    bgColor: "#f3e8ff",
    category: "vulnerability",
    color: "#581c87",
    defaultDurationSeconds: 4.5,
    defaultMagnitude: 0.25,
    hint: "Punishes attacks & death",
    isControl: false,
    label: "Cursed",
    maxStacks: 1,
    stackPolicy: "refresh-stronger",
    tickIntervalSeconds: 0,
  },
  doom: {
    bgColor: "#ede9fe",
    category: "damage",
    color: "#4c1d95",
    defaultDurationSeconds: 3.0,
    defaultMagnitude: 25,
    hint: "Detonates stored damage at expiry",
    isControl: false,
    label: "Doom",
    maxStacks: 3,
    stackPolicy: "stack-and-refresh",
    tickIntervalSeconds: 0,
  },
  exposed: {
    bgColor: "#fffbeb",
    category: "vulnerability",
    color: "#fbbf24",
    defaultDurationSeconds: 3.0,
    defaultMagnitude: 0.3,
    hint: "Next hit deals bonus damage",
    isControl: false,
    label: "Exposed",
    maxStacks: 1,
    stackPolicy: "refresh-stronger",
    tickIntervalSeconds: 0,
  },
  fear: {
    bgColor: "#eef2ff",
    category: "control",
    color: "#6366f1",
    defaultDurationSeconds: 2.2,
    defaultMagnitude: 1,
    hint: "Flees away from attacker",
    isControl: true,
    label: "Fear",
    maxStacks: 1,
    stackPolicy: "refresh-duration",
    tickIntervalSeconds: 0,
  },
  freeze: {
    bgColor: "#e0f2fe",
    category: "control",
    color: "#7dd3fc",
    defaultDurationSeconds: 2.0,
    defaultMagnitude: 1,
    hint: "Immobilized; shatters on heavy hit",
    isControl: true,
    label: "Freeze",
    maxStacks: 1,
    stackPolicy: "refresh-duration",
    tickIntervalSeconds: 0,
  },
  gravity: {
    bgColor: "#e0e7ff",
    category: "control",
    color: "#4f46e5",
    defaultDurationSeconds: 2.5,
    defaultMagnitude: 1.8,
    hint: "Pulls enemies toward a point",
    isControl: true,
    label: "Gravity",
    maxStacks: 1,
    stackPolicy: "refresh-stronger",
    tickIntervalSeconds: 0,
  },
  infection: {
    bgColor: "#f7fee7",
    category: "damage",
    color: "#65a30d",
    defaultDurationSeconds: 5.0,
    defaultMagnitude: 4,
    hint: "Spreads to nearby foes on death",
    isControl: false,
    label: "Infection",
    maxStacks: 3,
    stackPolicy: "stack-and-refresh",
    tickIntervalSeconds: STATUS_DOT_TICK_INTERVAL_SECONDS,
  },
  linked: {
    bgColor: "#f0fdfa",
    category: "vulnerability",
    color: "#14b8a6",
    defaultDurationSeconds: 4.5,
    defaultMagnitude: 0.45,
    hint: "Shares incoming damage with peers",
    isControl: false,
    label: "Linked",
    maxStacks: 1,
    stackPolicy: "refresh-stronger",
    tickIntervalSeconds: 0,
  },
  magnetized: {
    bgColor: "#eff6ff",
    category: "vulnerability",
    color: "#60a5fa",
    defaultDurationSeconds: 3.5,
    defaultMagnitude: 1,
    hint: "Pulls nearby projectiles inward",
    isControl: false,
    label: "Magnetized",
    maxStacks: 1,
    stackPolicy: "refresh-stronger",
    tickIntervalSeconds: 0,
  },
  oiled: {
    bgColor: "#fef3c7",
    category: "vulnerability",
    color: "#78350f",
    defaultDurationSeconds: 4.5,
    defaultMagnitude: 0.5,
    hint: "Amplifies fire & triggers Ignite",
    isControl: false,
    label: "Oiled",
    maxStacks: 1,
    stackPolicy: "refresh-stronger",
    tickIntervalSeconds: 0,
  },
  petrified: {
    bgColor: "#f1f5f9",
    category: "vulnerability",
    color: "#94a3b8",
    defaultDurationSeconds: 2.5,
    defaultMagnitude: 1,
    hint: "Turned to stone obstacle",
    isControl: true,
    label: "Petrified",
    maxStacks: 1,
    stackPolicy: "refresh-duration",
    tickIntervalSeconds: 0,
  },
  poison: {
    bgColor: "#f0fdf4",
    category: "damage",
    color: "#22c55e",
    defaultDurationSeconds: 3.5,
    defaultMagnitude: 5,
    hint: "Stacking toxic damage over time",
    isControl: false,
    label: "Poison",
    legacyStatusId: "poison",
    maxStacks: MAX_POISON_STACKS,
    stackPolicy: "stack-and-refresh",
    tickIntervalSeconds: STATUS_DOT_TICK_INTERVAL_SECONDS,
  },
  root: {
    bgColor: "#f0fdf4",
    category: "control",
    color: "#15803d",
    defaultDurationSeconds: 2.4,
    defaultMagnitude: 1,
    hint: "Cannot move, can still attack",
    isControl: true,
    label: "Root",
    maxStacks: 1,
    stackPolicy: "refresh-duration",
    tickIntervalSeconds: 0,
  },
  shock: {
    bgColor: "#fefce8",
    category: "damage",
    color: "#facc15",
    defaultDurationSeconds: 3.0,
    defaultMagnitude: 10,
    hint: "Conducts lightning across targets",
    isControl: false,
    label: "Shock",
    maxStacks: 3,
    stackPolicy: "stack-and-refresh",
    tickIntervalSeconds: 0,
  },
  shrunken: {
    bgColor: "#fdf2f8",
    category: "vulnerability",
    color: "#f472b6",
    defaultDurationSeconds: 4.0,
    defaultMagnitude: 0.65,
    hint: "Smaller size, power & resistance",
    isControl: false,
    label: "Shrunken",
    maxStacks: 1,
    stackPolicy: "refresh-duration",
    tickIntervalSeconds: 0,
  },
  silence: {
    bgColor: "#f1f5f9",
    category: "control",
    color: "#64748b",
    defaultDurationSeconds: 2.8,
    defaultMagnitude: 1,
    hint: "Blocks special attacks",
    isControl: true,
    label: "Silence",
    maxStacks: 1,
    stackPolicy: "refresh-duration",
    tickIntervalSeconds: 0,
  },
  stun: {
    bgColor: "#fefce8",
    category: "damage",
    color: "#f59e0b",
    defaultDurationSeconds: 1.0,
    defaultMagnitude: 1,
    hint: "Interrupts & freezes actions",
    isControl: true,
    label: "Stun",
    legacyStatusId: "stun",
    maxStacks: 1,
    stackPolicy: "refresh-duration",
    tickIntervalSeconds: 0,
  },
  suspension: {
    bgColor: "#eef2ff",
    category: "control",
    color: "#a5b4fc",
    defaultDurationSeconds: 1.8,
    defaultMagnitude: 1,
    hint: "Held suspended above ground",
    isControl: true,
    label: "Suspension",
    maxStacks: 1,
    stackPolicy: "refresh-duration",
    tickIntervalSeconds: 0,
  },
  taunt: {
    bgColor: "#fef2f2",
    category: "control",
    color: "#ef4444",
    defaultDurationSeconds: 3.0,
    defaultMagnitude: 1,
    hint: "Forces targeting of taunter",
    isControl: true,
    label: "Taunt",
    maxStacks: 1,
    stackPolicy: "refresh-duration",
    tickIntervalSeconds: 0,
  },
  wet: {
    bgColor: "#f0f9ff",
    category: "vulnerability",
    color: "#0284c7",
    defaultDurationSeconds: 4.0,
    defaultMagnitude: 1,
    hint: "Primes Conduct & Freeze",
    isControl: false,
    label: "Wet",
    maxStacks: 1,
    stackPolicy: "refresh-duration",
    tickIntervalSeconds: 0,
  },
} satisfies Record<ExtendedStatusId, ExtendedStatusDefinition>;

/** Live status instance attached to an entity. */
export interface ActiveExtendedStatus {
  /** Optional buildup gauge (e.g. legacy confusion 0..100 buildup). */
  buildup?: number;
  id: ExtendedStatusId;
  /** Optional group ID shared by `linked` peers. */
  linkedGroupId?: string;
  magnitude: number;
  remainingSeconds: number;
  /** Optional entity ID that applied this status (e.g. taunter, fear attacker). */
  sourceActorId?: string;
  /** Optional world origin (e.g. gravity center or fear source position). */
  sourcePosition?: GridPoint;
  stacks: number;
  /** Optional accumulated damage stored by `doom` prior to expiration. */
  storedDamage?: number;
  tickAccumulator: number;
}

/** Identifiers for all 12 elemental & status reactions. */
export type ElementalReactionId =
  | "combust"
  | "conduct"
  | "demolition"
  | "freeze"
  | "ignite"
  | "overload"
  | "panic"
  | "rupture"
  | "shatter"
  | "singularity"
  | "steam"
  | "wildfire";

/** External combat event capable of triggering a reaction. */
export type ReactionTriggerEvent =
  "crit" | "heavy-melee" | "knockback" | "projectile";

/** Reaction rule descriptor. */
export interface ElementalReactionDefinition {
  consumePrimary: boolean;
  consumeSecondary: boolean;
  effectSummary: string;
  id: ElementalReactionId;
  label: string;
  primary: ExtendedStatusId | "mark";
  /** Higher priority resolves first when multiple reactions match simultaneously. */
  priority: number;
  requiresEvent?: ReactionTriggerEvent;
  secondary: ExtendedStatusId | ReactionTriggerEvent;
  /** True when applying A onto B or B onto A triggers the same reaction. */
  symmetric: boolean;
}

/** Complete catalog of all 12 reactions with deterministic priority & symmetry rules. */
export const ELEMENTAL_REACTIONS: readonly ElementalReactionDefinition[] = [
  {
    consumePrimary: false,
    consumeSecondary: true,
    effectSummary: "Chain lightning jumps between wet targets",
    id: "conduct",
    label: "Conduct",
    primary: "wet",
    priority: 105,
    secondary: "shock",
    symmetric: true,
  },
  {
    consumePrimary: true,
    consumeSecondary: true,
    effectSummary: "Encases target in solid Freeze",
    id: "freeze",
    label: "Freeze",
    primary: "wet",
    priority: 110,
    secondary: "chill",
    symmetric: true,
  },
  {
    consumePrimary: true,
    consumeSecondary: false,
    effectSummary: "Explodes frozen foe into ice shards",
    id: "shatter",
    label: "Shatter",
    primary: "freeze",
    priority: 120,
    requiresEvent: "heavy-melee",
    secondary: "heavy-melee",
    symmetric: false,
  },
  {
    consumePrimary: true,
    consumeSecondary: false,
    effectSummary: "Large spreading fire burst",
    id: "ignite",
    label: "Ignite",
    primary: "oiled",
    priority: 95,
    secondary: "burn",
    symmetric: true,
  },
  {
    consumePrimary: true,
    consumeSecondary: false,
    effectSummary: "Consumes poison stacks in an explosion",
    id: "combust",
    label: "Combust",
    primary: "poison",
    priority: 90,
    secondary: "burn",
    symmetric: true,
  },
  {
    consumePrimary: true,
    consumeSecondary: true,
    effectSummary: "Steam cloud blinds nearby enemies",
    id: "steam",
    label: "Steam",
    primary: "burn",
    priority: 85,
    secondary: "chill",
    symmetric: true,
  },
  {
    consumePrimary: false,
    consumeSecondary: false,
    effectSummary: "Fleeing movement accelerates bleed",
    id: "panic",
    label: "Panic",
    primary: "bleed",
    priority: 70,
    secondary: "fear",
    symmetric: true,
  },
  {
    consumePrimary: false,
    consumeSecondary: false,
    effectSummary: "Burn spreads across rooted enemies",
    id: "wildfire",
    label: "Wildfire",
    primary: "root",
    priority: 75,
    secondary: "burn",
    symmetric: true,
  },
  {
    consumePrimary: true,
    consumeSecondary: false,
    effectSummary: "Electrical shockwave burst",
    id: "overload",
    label: "Overload",
    primary: "shock",
    priority: 100,
    secondary: "stun",
    symmetric: true,
  },
  {
    consumePrimary: true,
    consumeSecondary: false,
    effectSummary: "Consumes marks for burst damage",
    id: "rupture",
    label: "Rupture",
    primary: "mark",
    priority: 80,
    requiresEvent: "crit",
    secondary: "crit",
    symmetric: false,
  },
  {
    consumePrimary: false,
    consumeSecondary: false,
    effectSummary: "Traps and releases nearby projectiles",
    id: "singularity",
    label: "Singularity",
    primary: "gravity",
    priority: 65,
    requiresEvent: "projectile",
    secondary: "projectile",
    symmetric: false,
  },
  {
    consumePrimary: true,
    consumeSecondary: false,
    effectSummary: "Launches petrified foe as a projectile",
    id: "demolition",
    label: "Demolition",
    primary: "petrified",
    priority: 115,
    requiresEvent: "knockback",
    secondary: "knockback",
    symmetric: false,
  },
];

/** Derived behavioral & stat modifiers computed from active statuses. */
export interface ComputedStatusModifiers {
  accuracyMultiplier: number;
  attackDamageMultiplier: number;
  canAttack: boolean;
  canCastSpecial: boolean;
  canMove: boolean;
  curseBacklashRatio: number;
  defenseReduction: number;
  fireIncomingDamageMultiplier: number;
  incomingDamageMultiplier: number;
  isCharmed: boolean;
  isConfused: boolean;
  isControlled: boolean;
  isFeared: boolean;
  isFrozen: boolean;
  isGravityPulled: boolean;
  isLinked: boolean;
  isMagnetized: boolean;
  isPetrified: boolean;
  isSuspended: boolean;
  isTaunted: boolean;
  resistanceMultiplier: number;
  sizeMultiplier: number;
  speedMultiplier: number;
}

/** Result emitted when a reaction fires. */
export interface ReactionOutcome {
  consumedIds: ExtendedStatusId[];
  grantStatus?: ExtendedStatusId;
  reaction: ElementalReactionDefinition;
}

/** Options when applying or refreshing an extended status. */
export interface ApplyExtendedStatusOptions {
  /** Optional buildup increment for confusion gauge reconciliation. */
  buildupDelta?: number;
  durationSeconds?: number;
  linkedGroupId?: string;
  magnitude?: number;
  sourceActorId?: string;
  sourcePosition?: GridPoint;
  stacks?: number;
  storedDamage?: number;
}

/**
 * Applies or refreshes an extended status on a status list following each
 * status's canonical `stackPolicy`, `maxStacks`, and optional buildup/source metadata.
 * @param statuses - Existing status array
 * @param id - Status identifier
 * @param options - Optional duration, magnitude, stack count, source, and stored damage
 * @returns Updated immutable status array
 */
export function applyExtendedStatus(
  statuses: readonly ActiveExtendedStatus[],
  id: ExtendedStatusId,
  options?: ApplyExtendedStatusOptions,
): ActiveExtendedStatus[] {
  const def = STATUS_CATALOG[id];
  const duration = Math.max(
    0.05,
    options?.durationSeconds ?? def.defaultDurationSeconds,
  );
  const magnitude = options?.magnitude ?? def.defaultMagnitude;
  const addStacks = Math.max(1, Math.floor(options?.stacks ?? 1));
  const existing = statuses.find((s) => s.id === id);

  // Reconcile confusion buildup gauge when callers supply buildupDelta explicitly
  if (id === "confusion" && options?.buildupDelta !== undefined) {
    if (existing && existing.remainingSeconds > 0) {
      return statuses.map((s) =>
        s.id === id
          ? {
              ...s,
              buildup: 0,
              remainingSeconds: Math.max(s.remainingSeconds, duration),
            }
          : s,
      );
    }
    const prevBuildup = existing?.buildup ?? 0;
    const nextBuildup = Math.min(
      CONFUSION_BUILDUP_THRESHOLD,
      prevBuildup + Math.max(0, options.buildupDelta),
    );
    if (nextBuildup >= CONFUSION_BUILDUP_THRESHOLD) {
      const triggered: ActiveExtendedStatus = {
        buildup: 0,
        id,
        magnitude: Math.max(existing?.magnitude ?? 0, magnitude),
        remainingSeconds: duration,
        sourceActorId: options.sourceActorId ?? existing?.sourceActorId,
        sourcePosition: options.sourcePosition
          ? { ...options.sourcePosition }
          : existing?.sourcePosition,
        stacks: 1,
        tickAccumulator: 0,
      };
      return existing
        ? statuses.map((s) => (s.id === id ? triggered : s))
        : [...statuses, triggered];
    }
    const building: ActiveExtendedStatus = {
      buildup: nextBuildup,
      id,
      magnitude,
      remainingSeconds: 0,
      stacks: 0,
      tickAccumulator: 0,
    };
    return existing
      ? statuses.map((s) => (s.id === id ? building : s))
      : [...statuses, building];
  }

  if (!existing) {
    return [
      ...statuses,
      {
        id,
        linkedGroupId: options?.linkedGroupId,
        magnitude,
        remainingSeconds: duration,
        sourceActorId: options?.sourceActorId,
        sourcePosition: options?.sourcePosition
          ? { ...options.sourcePosition }
          : undefined,
        stacks: Math.min(def.maxStacks, addStacks),
        storedDamage: options?.storedDamage,
        tickAccumulator: 0,
      },
    ];
  }

  return statuses.map((s) => {
    if (s.id !== id) return s;
    const nextStacks =
      def.stackPolicy === "stack-and-refresh"
        ? Math.min(def.maxStacks, s.stacks + addStacks)
        : Math.max(1, Math.min(def.maxStacks, s.stacks));
    const nextMagnitude =
      def.stackPolicy === "refresh-duration"
        ? s.magnitude
        : Math.max(s.magnitude, magnitude);
    const nextStoredDamage =
      options?.storedDamage !== undefined
        ? (s.storedDamage ?? 0) + options.storedDamage
        : s.storedDamage;

    return {
      ...s,
      linkedGroupId: options?.linkedGroupId ?? s.linkedGroupId,
      magnitude: nextMagnitude,
      remainingSeconds: Math.max(s.remainingSeconds, duration),
      sourceActorId: options?.sourceActorId ?? s.sourceActorId,
      sourcePosition: options?.sourcePosition
        ? { ...options.sourcePosition }
        : s.sourcePosition,
      stacks: nextStacks,
      storedDamage: nextStoredDamage,
    };
  });
}

/**
 * Adds damage into an active `doom` status's stored detonation pool.
 * @param statuses - Active statuses on the target
 * @param amount - Damage to bank into doom
 * @returns Updated status array
 */
export function accumulateDoomDamage(
  statuses: readonly ActiveExtendedStatus[],
  amount: number,
): ActiveExtendedStatus[] {
  const bank = Math.max(0, amount);
  if (bank === 0 || !statuses.some((s) => s.id === "doom")) {
    return statuses as ActiveExtendedStatus[];
  }
  return statuses.map((s) =>
    s.id === "doom" ? { ...s, storedDamage: (s.storedDamage ?? 0) + bank } : s,
  );
}

/**
 * Computes total detonation damage emitted when a `doom` status expires.
 * @param status - Doom status instance
 * @returns Rounded detonation damage
 */
export function resolveDoomDetonation(status: ActiveExtendedStatus): number {
  if (status.id !== "doom") return 0;
  return Math.max(
    0,
    Math.round((status.storedDamage ?? 0) + status.magnitude * status.stacks),
  );
}

/** Detailed step result emitted by `stepExtendedStatusesDetailed`. */
export interface StepExtendedStatusesResult {
  damageDealt: number;
  doomDamage: number;
  expiredIds: ExtendedStatusId[];
  partialTickDamage: number;
  spreadInfection: boolean;
  statuses: ActiveExtendedStatus[];
  tickCount: number;
}

/**
 * Advances all active statuses by `dtSeconds`, processing all full periodic ticks,
 * exact final partial ticks at expiration, Doom expiry detonation, and Infection
 * spread signal if the target dies.
 * @param statuses - Current status list
 * @param dtSeconds - Elapsed time step
 * @param isMoving - Accelerates bleed when `panic` (bleed + fear) is active
 * @param isDead - Emits infection spread descriptor when true
 * @returns Detailed step result
 */
export function stepExtendedStatusesDetailed(
  statuses: readonly ActiveExtendedStatus[],
  dtSeconds: number,
  isMoving = false,
  isDead = false,
): StepExtendedStatusesResult {
  const dt = Math.max(0, dtSeconds);
  const next: ActiveExtendedStatus[] = [];
  const expiredIds: ExtendedStatusId[] = [];
  let damageDealt = 0;
  let doomDamage = 0;
  let partialTickDamage = 0;
  let tickCount = 0;

  const hasPanic =
    isMoving &&
    statuses.some((s) => s.id === "bleed" && s.remainingSeconds > 0) &&
    statuses.some((s) => s.id === "fear" && s.remainingSeconds > 0);
  const spreadInfection =
    isDead &&
    statuses.some((s) => s.id === "infection" && s.remainingSeconds > 0);
  // Poisoned targets take +20% DoT damage (matching legacy gameplayLoop behavior)
  const poisonDotAmp = statuses.some(
    (s) => s.id === "poison" && s.stacks > 0 && s.remainingSeconds > 0,
  )
    ? 1.2
    : 1;

  for (const s of statuses) {
    // Confusion buildup-only record decays while inactive
    if (s.id === "confusion" && s.remainingSeconds <= 0 && s.stacks === 0) {
      const nextBuildup = Math.max(0, (s.buildup ?? 0) - 12 * dt);
      if (nextBuildup > 0) {
        next.push({ ...s, buildup: nextBuildup });
      }
      continue;
    }

    const def = STATUS_CATALOG[s.id];
    const effectiveDt = Math.min(dt, Math.max(0, s.remainingSeconds));
    const remaining = s.remainingSeconds - dt;
    let acc = s.tickAccumulator + effectiveDt;
    const interval = def.tickIntervalSeconds;

    if (interval > 0 && s.stacks > 0) {
      const panicMult = s.id === "bleed" && hasPanic ? 2.0 : 1.0;
      const dotMult = s.id === "poison" ? 1 : poisonDotAmp;
      const damagePerInterval =
        s.magnitude * s.stacks * interval * panicMult * dotMult;

      while (acc >= interval - 1e-9) {
        acc = Math.max(0, acc - interval);
        damageDealt += Math.round(damagePerInterval);
        tickCount += 1;
      }

      // Final partial tick handling when expiring mid-interval
      if (remaining <= 0 && acc > 1e-6) {
        const fraction = Math.min(1, acc / interval);
        const partial = Math.round(damagePerInterval * fraction);
        damageDealt += partial;
        partialTickDamage += partial;
        tickCount += 1;
        acc = 0;
      }
    }

    if (remaining <= 0) {
      expiredIds.push(s.id);
      if (s.id === "doom") {
        const boom = resolveDoomDetonation(s);
        doomDamage += boom;
        damageDealt += boom;
      }
      continue;
    }

    next.push({ ...s, remainingSeconds: remaining, tickAccumulator: acc });
  }

  return {
    damageDealt,
    doomDamage,
    expiredIds,
    partialTickDamage,
    spreadInfection,
    statuses: next,
    tickCount,
  };
}

/**
 * Advances all active statuses by `dtSeconds`, emitting periodic DoT damage
 * (including final partial ticks), Doom expiry detonation, and Infection spread flag.
 * @param statuses - Current status list
 * @param dtSeconds - Elapsed time step
 * @param isMoving - Accelerates bleed when `panic` (bleed + fear) is active
 * @param isDead - Emits infection spread descriptor when true
 * @returns Next statuses, damage dealt this step, and infection spread flag
 */
export function stepExtendedStatuses(
  statuses: readonly ActiveExtendedStatus[],
  dtSeconds: number,
  isMoving = false,
  isDead = false,
): {
  damageDealt: number;
  spreadInfection: boolean;
  statuses: ActiveExtendedStatus[];
} {
  const result = stepExtendedStatusesDetailed(
    statuses,
    dtSeconds,
    isMoving,
    isDead,
  );
  return {
    damageDealt: result.damageDealt,
    spreadInfection: result.spreadInfection,
    statuses: result.statuses,
  };
}

function buildConsumedList(
  reaction: ElementalReactionDefinition,
): ExtendedStatusId[] {
  const consumedIds: ExtendedStatusId[] = [];
  if (reaction.consumePrimary && reaction.primary !== "mark") {
    consumedIds.push(reaction.primary);
  }
  if (reaction.consumeSecondary && reaction.secondary in STATUS_CATALOG) {
    consumedIds.push(reaction.secondary as ExtendedStatusId);
  }
  return consumedIds;
}

/**
 * Evaluates whether current statuses plus an incoming status or combat event
 * trigger any elemental reaction, returning matches ordered by descending priority.
 * Symmetric status+status pairs fire regardless of application order.
 * @param statuses - Current statuses on the target
 * @param incoming - Incoming status id, `"mark"`, or combat event
 * @param hasMarks - Whether the target currently carries marks
 * @returns Priority-sorted list of triggered reaction outcomes
 */
export function evaluateReaction(
  statuses: readonly ActiveExtendedStatus[],
  incoming: ExtendedStatusId | ReactionTriggerEvent | "mark",
  hasMarks = false,
): ReactionOutcome[] {
  const activeIds = new Set(
    statuses
      .filter((s) => s.remainingSeconds > 0 && s.stacks > 0)
      .map((s) => s.id),
  );
  const outcomes: ReactionOutcome[] = [];

  for (const reaction of ELEMENTAL_REACTIONS) {
    const hasPrimary =
      reaction.primary === "mark" ? hasMarks : activeIds.has(reaction.primary);
    const matchesSecond = reaction.secondary === incoming;
    const matchesFirstAsIncoming =
      reaction.symmetric &&
      reaction.primary !== "mark" &&
      reaction.primary === incoming &&
      activeIds.has(reaction.secondary as ExtendedStatusId);

    if ((hasPrimary && matchesSecond) || matchesFirstAsIncoming) {
      outcomes.push({
        consumedIds: buildConsumedList(reaction),
        grantStatus: reaction.id === "freeze" ? "freeze" : undefined,
        reaction,
      });
    }
  }

  outcomes.sort((a, b) => b.reaction.priority - a.reaction.priority);
  return outcomes;
}

/** Hit damage classification used for vulnerability consumption rules. */
export type VulnerabilityHitKind =
  "dot" | "elemental" | "heavy-melee" | "melee" | "physical" | "projectile";

/** Result of consuming one-shot / stack-based vulnerability statuses (`exposed`, `brittle`). */
export interface VulnerabilityConsumptionResult {
  bonusMultiplier: number;
  consumedIds: ExtendedStatusId[];
  nextStatuses: ActiveExtendedStatus[];
  totalDamageMultiplier: number;
}

/**
 * Resolves and consumes vulnerability statuses on hit:
 * - `exposed`: one-shot bonus damage on any non-DoT hit, fully consumed.
 * - `brittle`: bonus physical/melee/heavy-melee damage, consumes 1 stack per hit.
 * @param statuses - Active status list on the target
 * @param hitKind - Incoming hit type
 * @returns Total multiplier, consumed status IDs, and updated status list
 */
export function resolveVulnerabilityConsumption(
  statuses: readonly ActiveExtendedStatus[],
  hitKind: VulnerabilityHitKind = "physical",
): VulnerabilityConsumptionResult {
  let bonusMultiplier = 0;
  const consumedIds: ExtendedStatusId[] = [];
  const nextStatuses: ActiveExtendedStatus[] = [];
  const isPhysical =
    hitKind === "physical" ||
    hitKind === "melee" ||
    hitKind === "heavy-melee" ||
    hitKind === "projectile";

  for (const s of statuses) {
    if (s.id === "exposed" && s.remainingSeconds > 0 && hitKind !== "dot") {
      bonusMultiplier += s.magnitude * s.stacks;
      consumedIds.push("exposed");
      continue;
    }
    if (s.id === "brittle" && s.remainingSeconds > 0 && isPhysical) {
      bonusMultiplier += s.magnitude * s.stacks;
      consumedIds.push("brittle");
      if (s.stacks > 1) {
        nextStatuses.push({ ...s, stacks: s.stacks - 1 });
      }
      continue;
    }
    nextStatuses.push(s);
  }

  return {
    bonusMultiplier,
    consumedIds,
    nextStatuses,
    totalDamageMultiplier: 1 + bonusMultiplier,
  };
}

/** Outcome emitted when a `cursed` unit attacks or dies. */
export interface CursePunishmentOutcome {
  attackDamageMultiplier: number;
  backlashDamage: number;
  deathBurstDamage: number;
  deathBurstRadius: number;
  triggered: boolean;
}

/**
 * Resolves `cursed` punishment on attack (self-backlash + weakened damage) or
 * on death (AoE curse burst centered on the dying target).
 * @param statuses - Active statuses on the cursed unit
 * @param eventKind - Whether the unit is attacking or dying
 * @param baseAmount - Attack damage or max-HP / burst reference value
 * @returns Concrete punishment values
 */
export function resolveCursePunishment(
  statuses: readonly ActiveExtendedStatus[],
  eventKind: "attack" | "death",
  baseAmount: number,
): CursePunishmentOutcome {
  const curse = statuses.find(
    (s) => s.id === "cursed" && s.remainingSeconds > 0,
  );
  if (!curse) {
    return {
      attackDamageMultiplier: 1,
      backlashDamage: 0,
      deathBurstDamage: 0,
      deathBurstRadius: 0,
      triggered: false,
    };
  }
  const ratio = Math.max(0.05, curse.magnitude);
  if (eventKind === "attack") {
    return {
      attackDamageMultiplier: Math.max(0.5, 1 - ratio * 0.6),
      backlashDamage: Math.max(1, Math.round(baseAmount * ratio)),
      deathBurstDamage: 0,
      deathBurstRadius: 0,
      triggered: true,
    };
  }
  return {
    attackDamageMultiplier: 1,
    backlashDamage: 0,
    deathBurstDamage: Math.max(1, Math.round(baseAmount * (1 + ratio))),
    deathBurstRadius: 2.6,
    triggered: true,
  };
}

/** Infection spread assignment emitted when an infected enemy dies. */
export interface InfectionSpreadTarget {
  durationSeconds: number;
  enemyId: string;
  magnitude: number;
  stacks: number;
}

/**
 * Computes which nearby alive peers inherit `infection` when an infected enemy dies.
 * @param source - Dying infected entity metadata
 * @param peers - Candidate nearby entities
 * @param radius - Spread radius in world units (default `3.2`)
 * @returns List of peer infection applications
 */
export function resolveInfectionSpread(
  source: {
    id: string;
    position: GridPoint;
    statuses: readonly ActiveExtendedStatus[];
  },
  peers: readonly { health: number; id: string; position: GridPoint }[],
  radius = 3.2,
): InfectionSpreadTarget[] {
  const inf = source.statuses.find(
    (s) => s.id === "infection" && s.remainingSeconds > 0 && s.stacks > 0,
  );
  if (!inf) return [];
  const results: InfectionSpreadTarget[] = [];
  for (const peer of peers) {
    if (peer.id === source.id || peer.health <= 0) continue;
    const dist = Math.hypot(
      peer.position.x - source.position.x,
      peer.position.y - source.position.y,
    );
    if (dist <= radius) {
      results.push({
        durationSeconds: STATUS_CATALOG.infection.defaultDurationSeconds,
        enemyId: peer.id,
        magnitude: inf.magnitude,
        stacks: Math.max(1, inf.stacks),
      });
    }
  }
  return results;
}

/** Result of steering a projectile toward a nearby `magnetized` target. */
export interface MagnetizedPullResult {
  pulled: boolean;
  targetEnemyId: string | null;
  velocity: GridPoint;
}

/**
 * Curves a projectile's velocity inward toward the nearest `magnetized` target
 * within `pullRadius`, preserving projectile speed magnitude.
 * @param projectilePos - Current projectile position
 * @param projectileVel - Current projectile velocity
 * @param candidates - Candidate targets carrying statuses
 * @param pullRadius - Attraction radius in world units (default `3.6`)
 * @param pullStrength - Turn blend factor per second (default `5.5`)
 * @param dtSeconds - Elapsed step duration (default `1 / 30`)
 * @returns Steered velocity and matched target ID
 */
export function computeMagnetizedProjectilePull(
  projectilePos: GridPoint,
  projectileVel: GridPoint,
  candidates: readonly {
    id: string;
    position: GridPoint;
    statuses: readonly ActiveExtendedStatus[];
  }[],
  pullRadius = 3.6,
  pullStrength = 5.5,
  dtSeconds = 1 / 30,
): MagnetizedPullResult {
  const speed = Math.hypot(projectileVel.x, projectileVel.y);
  if (speed < 1e-4 || dtSeconds <= 0) {
    return {
      pulled: false,
      targetEnemyId: null,
      velocity: { ...projectileVel },
    };
  }

  let best: { dist: number; id: string; position: GridPoint } | null = null;
  for (const c of candidates) {
    const isMag = c.statuses.some(
      (s) => s.id === "magnetized" && s.remainingSeconds > 0,
    );
    if (!isMag) continue;
    const dist = Math.hypot(
      c.position.x - projectilePos.x,
      c.position.y - projectilePos.y,
    );
    if (dist < 0.05 || dist > pullRadius) continue;
    if (!best || dist < best.dist) {
      best = { dist, id: c.id, position: c.position };
    }
  }

  if (!best) {
    return {
      pulled: false,
      targetEnemyId: null,
      velocity: { ...projectileVel },
    };
  }

  const desiredX = (best.position.x - projectilePos.x) / best.dist;
  const desiredY = (best.position.y - projectilePos.y) / best.dist;
  const curX = projectileVel.x / speed;
  const curY = projectileVel.y / speed;
  const blend = Math.min(1, pullStrength * dtSeconds);
  const blendedX = curX + (desiredX - curX) * blend;
  const blendedY = curY + (desiredY - curY) * blend;
  const norm = Math.hypot(blendedX, blendedY) || 1;

  return {
    pulled: true,
    targetEnemyId: best.id,
    velocity: {
      x: (blendedX / norm) * speed,
      y: (blendedY / norm) * speed,
    },
  };
}

/**
 * Computes shared damage distributed to other `linked` enemies when one takes a hit,
 * with explicit visited-set and deduplication guards preventing feedback loops.
 * @param hitEnemyId - Enemy originally struck
 * @param rawDamage - Original damage dealt
 * @param linkedPeers - Nearby linked enemy IDs and share ratios
 * @param visitedIds - Optional already-visited enemy IDs in the current share chain
 * @returns Per-peer shared damage descriptors
 */
export function resolveLinkedDamageShares(
  hitEnemyId: string,
  rawDamage: number,
  linkedPeers: readonly { id: string; shareRatio: number }[],
  visitedIds?: ReadonlySet<string>,
): Array<{ damage: number; enemyId: string }> {
  const shares: Array<{ damage: number; enemyId: string }> = [];
  const seen = new Set<string>(visitedIds);
  seen.add(hitEnemyId);

  for (const peer of linkedPeers) {
    if (seen.has(peer.id) || peer.shareRatio <= 0 || rawDamage <= 0) continue;
    seen.add(peer.id);
    const dmg = Math.max(1, Math.round(rawDamage * peer.shareRatio));
    shares.push({ damage: dmg, enemyId: peer.id });
  }
  return shares;
}

/** Graph node describing one `linked` unit and its connected peers. */
export interface LinkedDamageNode {
  id: string;
  peers: readonly { id: string; shareRatio: number }[];
}

/**
 * Propagates linked damage across an arbitrary (possibly cyclic) graph of linked
 * peers without ever bouncing damage back into an already-visited peer.
 * @param rootEnemyId - Enemy originally hit
 * @param rawDamage - Damage inflicted on the root enemy
 * @param nodes - All linked entities and their peer edges
 * @param maxDepth - Maximum hop count (default `4`)
 * @returns Deterministic ordered list of shared damage events
 */
export function resolveLinkedDamageChain(
  rootEnemyId: string,
  rawDamage: number,
  nodes: readonly LinkedDamageNode[],
  maxDepth = 4,
): Array<{ damage: number; depth: number; enemyId: string; fromId: string }> {
  if (rawDamage <= 0 || maxDepth <= 0) return [];
  const byId = new Map<string, LinkedDamageNode>();
  for (const n of nodes) byId.set(n.id, n);

  const visited = new Set<string>([rootEnemyId]);
  const results: Array<{
    damage: number;
    depth: number;
    enemyId: string;
    fromId: string;
  }> = [];
  const queue: Array<{ damage: number; depth: number; id: string }> = [
    { damage: rawDamage, depth: 0, id: rootEnemyId },
  ];

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current || current.depth >= maxDepth) continue;
    const node = byId.get(current.id);
    if (!node) continue;

    const shares = resolveLinkedDamageShares(
      current.id,
      current.damage,
      node.peers,
      visited,
    );
    for (const share of shares) {
      visited.add(share.enemyId);
      results.push({
        damage: share.damage,
        depth: current.depth + 1,
        enemyId: share.enemyId,
        fromId: current.id,
      });
      queue.push({
        damage: share.damage,
        depth: current.depth + 1,
        id: share.enemyId,
      });
    }
  }

  return results;
}

/**
 * Computes combined movement, defense, accuracy, size, vulnerability, curse,
 * and AI control flags from all active statuses.
 * @param statuses - Active status list on an entity
 * @returns Aggregated status modifiers
 */
export function computeStatusModifiers(
  statuses: readonly ActiveExtendedStatus[],
): ComputedStatusModifiers {
  let speedMultiplier = 1;
  let defenseReduction = 0;
  let accuracyMultiplier = 1;
  let incomingDamageMultiplier = 1;
  let fireIncomingDamageMultiplier = 1;
  let attackDamageMultiplier = 1;
  let resistanceMultiplier = 1;
  let sizeMultiplier = 1;
  let curseBacklashRatio = 0;
  let canMove = true;
  let canAttack = true;
  let canCastSpecial = true;
  let isControlled = false;
  let isCharmed = false;
  let isConfused = false;
  let isFeared = false;
  let isFrozen = false;
  let isGravityPulled = false;
  let isLinked = false;
  let isMagnetized = false;
  let isPetrified = false;
  let isSuspended = false;
  let isTaunted = false;

  for (const s of statuses) {
    if (s.remainingSeconds <= 0 || s.stacks <= 0) continue;
    if (STATUS_CATALOG[s.id].isControl) isControlled = true;

    if (s.id === "chill") {
      speedMultiplier *= Math.max(0.25, 1 - s.magnitude);
    } else if (s.id === "corrosion") {
      defenseReduction += s.magnitude * s.stacks;
    } else if (s.id === "blind") {
      accuracyMultiplier *= Math.max(0.2, 1 - s.magnitude);
    } else if (s.id === "brittle" || s.id === "exposed") {
      incomingDamageMultiplier += s.magnitude * s.stacks;
    } else if (s.id === "oiled") {
      fireIncomingDamageMultiplier += s.magnitude;
    } else if (s.id === "cursed") {
      curseBacklashRatio = Math.max(curseBacklashRatio, s.magnitude);
      attackDamageMultiplier *= Math.max(0.5, 1 - s.magnitude * 0.6);
    } else if (s.id === "shrunken") {
      sizeMultiplier *= s.magnitude;
      attackDamageMultiplier *= s.magnitude;
      resistanceMultiplier *= s.magnitude;
    } else if (s.id === "root") {
      canMove = false;
    } else if (s.id === "stun") {
      canMove = false;
      canAttack = false;
      canCastSpecial = false;
    } else if (s.id === "freeze") {
      isFrozen = true;
      canMove = false;
      canAttack = false;
      canCastSpecial = false;
    } else if (s.id === "petrified") {
      isPetrified = true;
      canMove = false;
      canAttack = false;
      canCastSpecial = false;
    } else if (s.id === "suspension") {
      isSuspended = true;
      canMove = false;
      canAttack = false;
      canCastSpecial = false;
    } else if (s.id === "silence") {
      canCastSpecial = false;
    } else if (s.id === "charm") {
      isCharmed = true;
    } else if (s.id === "confusion") {
      isConfused = true;
    } else if (s.id === "fear") {
      isFeared = true;
    } else if (s.id === "taunt") {
      isTaunted = true;
    } else if (s.id === "gravity") {
      isGravityPulled = true;
    } else if (s.id === "linked") {
      isLinked = true;
    } else if (s.id === "magnetized") {
      isMagnetized = true;
    }
  }

  return {
    accuracyMultiplier,
    attackDamageMultiplier,
    canAttack,
    canCastSpecial,
    canMove,
    curseBacklashRatio,
    defenseReduction,
    fireIncomingDamageMultiplier,
    incomingDamageMultiplier,
    isCharmed,
    isConfused,
    isControlled,
    isFeared,
    isFrozen,
    isGravityPulled,
    isLinked,
    isMagnetized,
    isPetrified,
    isSuspended,
    isTaunted,
    resistanceMultiplier,
    sizeMultiplier,
    speedMultiplier,
  };
}

/**
 * Checks whether a status target has an active gravity pull toward a center point.
 * @param targetPos - Target world position
 * @param centerPos - Gravity origin
 * @param strength - Pull distance
 * @returns Displacement vector toward center
 */
export function computeGravityStatusPull(
  targetPos: GridPoint,
  centerPos: GridPoint,
  strength: number,
): GridPoint {
  const dx = centerPos.x - targetPos.x;
  const dy = centerPos.y - targetPos.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.05) return { x: 0, y: 0 };
  const step = Math.min(dist, strength);
  return { x: (dx / dist) * step, y: (dy / dist) * step };
}
