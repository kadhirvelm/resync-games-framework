import type { GridPoint } from "./wandererSimulation";

/** Maximum nested trigger dispatch depth preventing runaway chains. */
export const MAX_TRIGGER_DEPTH = 3;

/** Default per-tick conditional trigger activation budget shared across the whole tick. */
export const DEFAULT_ACTIVATION_BUDGET_PER_TICK = 12;

/** Default per-tick nested payload activation budget shared across the whole tick. */
export const DEFAULT_PAYLOAD_BUDGET_PER_TICK = 16;

/** Maximum nesting depth allowed inside a predicate tree. */
export const MAX_PREDICATE_DEPTH = 8;

/** Maximum ordered sibling effects permitted on one conditional trigger rule. */
export const MAX_SIBLINGS_PER_RULE = 8;

/** Maximum pending delayed triggers held simultaneously. */
export const MAX_PENDING_DELAYED_TRIGGERS = 64;

/** Maximum trigger trace history entries retained in memory. */
export const MAX_TRIGGER_HISTORY = 256;

/** Maximum distinct counter keys tracked per counter scope (`per-cast` / `per-target`). */
export const MAX_COUNTER_KEYS = 256;

/** Generalized event identifiers across all 9 trigger families (47 total). */
export type TriggerEventKind =
  // Attack (5)
  | "on-combo-finisher"
  | "on-first-hit"
  | "on-full-charge"
  | "on-nth-hit"
  | "on-whiff"
  // Projectile (7)
  | "on-proj-bounce"
  | "on-proj-distance"
  | "on-proj-expire"
  | "on-proj-field-cross"
  | "on-proj-impact"
  | "on-proj-return"
  | "on-proj-spawn"
  // Enemy (5)
  | "on-enemy-interrupt"
  | "on-enemy-kill"
  | "on-enemy-wall-hit"
  | "on-status-applied"
  | "on-status-expired"
  // Player (7)
  | "on-full-hp"
  | "on-hurt"
  | "on-low-hp"
  | "on-mana-empty"
  | "on-mana-full"
  | "on-overheal"
  | "on-shield-broken"
  // Movement (5)
  | "on-dash-end"
  | "on-dash-start"
  | "on-direction-change"
  | "on-distance-traveled"
  | "on-stand-still"
  // Companion (5)
  | "on-companion-attack"
  | "on-companion-death"
  | "on-companion-near"
  | "on-companion-revive"
  | "on-companion-summon"
  // Team (5)
  | "on-ally-crit"
  | "on-ally-downed"
  | "on-ally-hit"
  | "on-ally-revived"
  | "on-coord-attack"
  // Environment (5)
  | "on-obstacle-break"
  | "on-trail-cross"
  | "on-water-touch"
  | "on-zone-enter"
  | "on-zone-exit"
  // Time (3)
  | "on-idle-attack"
  | "on-interval"
  | "on-no-damage-taken";

/** Canonical 9 trigger event family names. */
export type TriggerEventFamily =
  | "attack"
  | "companion"
  | "enemy"
  | "environment"
  | "movement"
  | "player"
  | "projectile"
  | "team"
  | "time";

/** All 47 `TriggerEventKind` events grouped by their 9 event families. */
export const TRIGGER_EVENT_FAMILIES: Readonly<
  Record<TriggerEventFamily, readonly TriggerEventKind[]>
> = {
  attack: [
    "on-combo-finisher",
    "on-first-hit",
    "on-full-charge",
    "on-nth-hit",
    "on-whiff",
  ],
  companion: [
    "on-companion-attack",
    "on-companion-death",
    "on-companion-near",
    "on-companion-revive",
    "on-companion-summon",
  ],
  enemy: [
    "on-enemy-interrupt",
    "on-enemy-kill",
    "on-enemy-wall-hit",
    "on-status-applied",
    "on-status-expired",
  ],
  environment: [
    "on-obstacle-break",
    "on-trail-cross",
    "on-water-touch",
    "on-zone-enter",
    "on-zone-exit",
  ],
  movement: [
    "on-dash-end",
    "on-dash-start",
    "on-direction-change",
    "on-distance-traveled",
    "on-stand-still",
  ],
  player: [
    "on-full-hp",
    "on-hurt",
    "on-low-hp",
    "on-mana-empty",
    "on-mana-full",
    "on-overheal",
    "on-shield-broken",
  ],
  projectile: [
    "on-proj-bounce",
    "on-proj-distance",
    "on-proj-expire",
    "on-proj-field-cross",
    "on-proj-impact",
    "on-proj-return",
    "on-proj-spawn",
  ],
  team: [
    "on-ally-crit",
    "on-ally-downed",
    "on-ally-hit",
    "on-ally-revived",
    "on-coord-attack",
  ],
  time: ["on-idle-attack", "on-interval", "on-no-damage-taken"],
};

/** Legacy passive/cooldown combat events preserved cleanly alongside `TriggerEventKind`. */
export type LegacyTriggerEventKind =
  | "on-crit"
  | "on-detonate"
  | "on-dodge"
  | "on-hit"
  | "on-hurt"
  | "on-kill"
  | "on-perfect-dodge"
  | "periodic";

/** Distinct projectile lifecycle hook names mapped cleanly to `TriggerEventKind`. */
export type ProjectileHookEventAlias =
  "on-bounce" | "on-expire" | "on-impact" | "on-return" | "on-spawn";

/** Any trigger event accepted by the unified dispatcher (canonical + legacy + projectile alias). */
export type UnifiedTriggerEventKind =
  LegacyTriggerEventKind | ProjectileHookEventAlias | TriggerEventKind;

/** Canonical mapping from legacy passive/cooldown hooks to unified event identifiers. */
export const LEGACY_TO_CANONICAL_EVENT: Readonly<
  Record<LegacyTriggerEventKind, UnifiedTriggerEventKind>
> = {
  "on-crit": "on-crit",
  "on-detonate": "on-detonate",
  "on-dodge": "on-dash-start",
  "on-hit": "on-hit",
  "on-hurt": "on-hurt",
  "on-kill": "on-enemy-kill",
  "on-perfect-dodge": "on-perfect-dodge",
  periodic: "on-interval",
};

/** Distinct 1:1 mapping from projectile payload hooks to projectile trigger events. */
export const PAYLOAD_HOOK_TO_TRIGGER_EVENT: Readonly<
  Record<ProjectileHookEventAlias, TriggerEventKind>
> = {
  "on-bounce": "on-proj-bounce",
  "on-expire": "on-proj-expire",
  "on-impact": "on-proj-impact",
  "on-return": "on-proj-return",
  "on-spawn": "on-proj-spawn",
};

const EVENT_TO_FAMILY_MAP: ReadonlyMap<TriggerEventKind, TriggerEventFamily> =
  (() => {
    const map = new Map<TriggerEventKind, TriggerEventFamily>();
    for (const [family, events] of Object.entries(TRIGGER_EVENT_FAMILIES) as [
      TriggerEventFamily,
      readonly TriggerEventKind[],
    ][]) {
      for (const ev of events) {
        map.set(ev, family);
      }
    }
    return map;
  })();

const LEGACY_EVENT_SET: ReadonlySet<string> = new Set<string>([
  "on-crit",
  "on-detonate",
  "on-hit",
  "on-perfect-dodge",
]);

/**
 * Returns the event family name for a canonical `TriggerEventKind`, or `null` if unknown.
 * @param event - Canonical trigger event identifier
 * @returns One of the 9 family names or `null`
 */
export function getTriggerEventFamily(
  event: TriggerEventKind,
): TriggerEventFamily | null {
  return EVENT_TO_FAMILY_MAP.get(event) ?? null;
}

/**
 * Normalizes a legacy trigger hook, cooldown refund hook, or projectile hook
 * alias to its single canonical event identifier so hooks map cleanly once.
 * @param event - Raw canonical, legacy, or projectile hook event name
 * @returns Canonicalized `UnifiedTriggerEventKind`
 */
export function normalizeTriggerEvent(
  event: UnifiedTriggerEventKind,
): UnifiedTriggerEventKind {
  if (event in PAYLOAD_HOOK_TO_TRIGGER_EVENT) {
    return PAYLOAD_HOOK_TO_TRIGGER_EVENT[event as ProjectileHookEventAlias];
  }
  if (event in LEGACY_TO_CANONICAL_EVENT) {
    return LEGACY_TO_CANONICAL_EVENT[event as LegacyTriggerEventKind];
  }
  return event;
}

/**
 * Returns true if `value` is a recognized canonical `TriggerEventKind` or
 * preserved legacy/projectile hook event name.
 * @param value - Candidate event identifier string
 * @returns True if supported by the unified trigger engine
 */
export function isValidTriggerEvent(
  value: unknown,
): value is UnifiedTriggerEventKind {
  if (typeof value !== "string") return false;
  if (EVENT_TO_FAMILY_MAP.has(value as TriggerEventKind)) return true;
  if (LEGACY_EVENT_SET.has(value)) return true;
  if (value in LEGACY_TO_CANONICAL_EVENT) return true;
  if (value in PAYLOAD_HOOK_TO_TRIGGER_EVENT) return true;
  return false;
}

/** Where a spawned child effect originates in world space. */
export type TriggerOriginMode =
  "caster" | "companion" | "impact-point" | "victim";

/** Target selection strategy evaluated when a conditional trigger fires. */
export type TriggerTargetMode =
  | "allies-in-radius"
  | "enemies-in-radius"
  | "hit-target"
  | "nearest-enemy"
  | "self";

/** Origin power surface where a trigger rule can be attached. */
export type TriggerRuleSourceKind =
  "ability" | "aura" | "character-passive" | "companion" | "item" | "movement";

/** Candidate actor/enemy target passed into deterministic target selection. */
export interface TriggerTargetCandidate {
  id: string;
  position: GridPoint;
}

/** One ordered sibling effect action executed inside a rule's `then` branch. */
export interface TriggerEffectAction {
  /** Optional damage ratio scaling relative to parent hit/cast. */
  damageRatio?: number;
  /** Optional delay in seconds before this sibling executes (carries lineage). */
  delaySeconds?: number;
  /** Effect identifier executed by the host gameplay loop. */
  effectId: string;
  /** Optional override for whether this action consumes a payload budget slot. */
  isPayload?: boolean;
  /** Optional child origin mode overriding the rule's default. */
  originMode?: TriggerOriginMode;
  /** Optional AoE/search radius in world units for target selection. */
  radius?: number;
  /** Optional target selection mode overriding the rule's default. */
  targetMode?: TriggerTargetMode;
}

/** Reusable trigger rule template that rules can reference by `templateId`. */
export interface TriggerRuleTemplate {
  /** Default `canChain` guard when expanded (`false` unless opted in). */
  canChain?: boolean;
  /** Optional default probability `[0, 1]`. */
  chance?: number;
  /** Default internal cooldown in seconds. */
  cooldownSeconds?: number;
  /** Optional ordered sibling effect actions executed by this template. */
  effects?: readonly TriggerEffectAction[];
  /** Optional child template ID for composition (checked for cycles at compile time). */
  extendsTemplateId?: string;
  /** Stable template identifier. */
  id: string;
  /** Optional default child origin mode. */
  originMode?: TriggerOriginMode;
  /** Optional default predicate (combined via `and` with rule predicate). */
  predicate?: TriggerPredicate;
  /** Optional default target selection mode. */
  targetMode?: TriggerTargetMode;
}

/** Composable boolean condition guarding a conditional trigger. */
export type TriggerPredicate =
  | { kind: "always" }
  | { kind: "target-has-status"; status: string }
  | { kind: "target-hp-below"; ratio: number }
  | { kind: "player-hp-below"; ratio: number }
  | { kind: "player-hp-above"; ratio: number }
  | { kind: "mana-below"; ratio: number }
  | { kind: "combo-step-equals"; step: number }
  | { kind: "distance-below"; distance: number }
  | { kind: "nth-count"; n: number }
  | { kind: "and"; predicates: readonly TriggerPredicate[] }
  | { kind: "or"; predicates: readonly TriggerPredicate[] }
  | { kind: "not"; predicate: TriggerPredicate };

/** Runtime context supplied when evaluating trigger predicates and child actions. */
export interface TriggerContext {
  actorId?: string;
  availableAllies?: readonly TriggerTargetCandidate[];
  availableTargets?: readonly TriggerTargetCandidate[];
  castId?: string;
  casterOrigin?: GridPoint;
  comboStep?: number;
  companionOrigin?: GridPoint;
  distanceToTarget?: number;
  hitCount?: number;
  impactPoint?: GridPoint;
  manaRatio?: number;
  origin?: GridPoint;
  playerHpRatio?: number;
  sourceKind?: TriggerRuleSourceKind;
  targetHpRatio?: number;
  targetId?: string;
  targetStatuses?: readonly string[];
  victimOrigin?: GridPoint;
}

/** One generalized conditional trigger rule (`when -> if -> then`). */
export interface ConditionalTriggerRule {
  /** If false, events fired from depth > 0 cannot activate this rule. */
  canChain: boolean;
  /** Probability `[0, 1]` when event and predicate match. */
  chance?: number;
  cooldownSeconds: number;
  /** Primary payload effect identifier executed by the host gameplay loop. */
  effectId: string;
  /** Optional ordered sibling effect actions executed in sequence. */
  effects?: readonly TriggerEffectAction[];
  /** Optional follow-up event emitted when this rule activates (checked for cycles). */
  emitsEvent?: UnifiedTriggerEventKind;
  /** Triggering event (`when`). */
  event: TriggerEventKind;
  id: string;
  /** Optional per-rule sibling fan-out cap (defaults to `MAX_SIBLINGS_PER_RULE`). */
  maxFanOut?: number;
  /** Default origin mode for spawned child effects. */
  originMode?: TriggerOriginMode;
  /** Boolean condition tree (`if`). */
  predicate: TriggerPredicate;
  /** Optional power surface this rule is attached to. */
  sourceKind?: TriggerRuleSourceKind;
  /** Default target selection mode for spawned child effects. */
  targetMode?: TriggerTargetMode;
  /** Optional reusable template ID expanded at compile/import time. */
  templateId?: string;
  /** Optional direct reference to another rule ID triggered downstream (checked for cycles). */
  triggersRuleId?: string;
}

/** Mutable step budget shared across nested dispatches inside one simulation tick. */
export interface TriggerDispatchBudget {
  remaining: number;
}

/** Three-valued evaluation result so missing context stays missing even under NOT. */
type TriValue = boolean | "missing";

/**
 * Creates a fresh per-tick trigger activation budget.
 * @param maxActivations - Maximum activations permitted this tick
 * @returns Mutable budget object
 */
export function createTriggerBudget(
  maxActivations: number = DEFAULT_ACTIVATION_BUDGET_PER_TICK,
): TriggerDispatchBudget {
  return { remaining: Math.max(0, Math.floor(maxActivations)) };
}

/**
 * Validates structural and numeric integrity of a predicate tree at compile/import time.
 * @param predicate - Candidate predicate node
 * @param depth - Current recursion depth
 * @returns Array of human-readable validation error strings (empty when valid)
 */
export function validateTriggerPredicate(
  predicate: unknown,
  depth = 0,
): string[] {
  if (depth > MAX_PREDICATE_DEPTH) {
    return [`Predicate exceeds max nesting depth of ${MAX_PREDICATE_DEPTH}.`];
  }
  if (!predicate || typeof predicate !== "object") {
    return ["Predicate must be an object."];
  }

  const p = predicate as Record<string, unknown>;
  switch (p.kind) {
    case "always":
      return [];
    case "target-has-status":
      if (typeof p.status !== "string" || p.status.trim().length === 0) {
        return ["target-has-status requires a non-empty status string."];
      }
      return [];
    case "target-hp-below":
    case "player-hp-below":
    case "player-hp-above":
    case "mana-below":
      if (
        typeof p.ratio !== "number" ||
        !Number.isFinite(p.ratio) ||
        p.ratio < 0 ||
        p.ratio > 1
      ) {
        return [`${p.kind} requires a finite ratio in [0, 1].`];
      }
      return [];
    case "combo-step-equals":
      if (
        typeof p.step !== "number" ||
        !Number.isFinite(p.step) ||
        !Number.isInteger(p.step) ||
        p.step < 0
      ) {
        return ["combo-step-equals requires a non-negative integer step."];
      }
      return [];
    case "distance-below":
      if (
        typeof p.distance !== "number" ||
        !Number.isFinite(p.distance) ||
        p.distance < 0
      ) {
        return ["distance-below requires a finite non-negative distance."];
      }
      return [];
    case "nth-count":
      if (
        typeof p.n !== "number" ||
        !Number.isFinite(p.n) ||
        !Number.isInteger(p.n) ||
        p.n <= 0
      ) {
        return ["nth-count requires a positive integer n."];
      }
      return [];
    case "and":
    case "or": {
      if (!Array.isArray(p.predicates) || p.predicates.length === 0) {
        return [`${p.kind} requires a non-empty predicates array.`];
      }
      const errors: string[] = [];
      for (const child of p.predicates) {
        errors.push(...validateTriggerPredicate(child, depth + 1));
      }
      return errors;
    }
    case "not":
      return validateTriggerPredicate(p.predicate, depth + 1);
    default:
      return [`Unknown predicate kind '${String(p.kind)}'.`];
  }
}

function evaluatePredicateTriValue(
  predicate: TriggerPredicate,
  context: TriggerContext,
  depth: number,
): TriValue {
  if (depth > MAX_PREDICATE_DEPTH) return "missing";
  switch (predicate.kind) {
    case "always":
      return true;
    case "target-has-status":
      if (context.targetStatuses === undefined) return "missing";
      return context.targetStatuses.includes(predicate.status);
    case "target-hp-below":
      if (
        context.targetHpRatio === undefined ||
        !Number.isFinite(context.targetHpRatio)
      ) {
        return "missing";
      }
      return context.targetHpRatio <= predicate.ratio;
    case "player-hp-below":
      if (
        context.playerHpRatio === undefined ||
        !Number.isFinite(context.playerHpRatio)
      ) {
        return "missing";
      }
      return context.playerHpRatio <= predicate.ratio;
    case "player-hp-above":
      if (
        context.playerHpRatio === undefined ||
        !Number.isFinite(context.playerHpRatio)
      ) {
        return "missing";
      }
      return context.playerHpRatio >= predicate.ratio;
    case "mana-below":
      if (
        context.manaRatio === undefined ||
        !Number.isFinite(context.manaRatio)
      ) {
        return "missing";
      }
      return context.manaRatio <= predicate.ratio;
    case "combo-step-equals":
      if (
        context.comboStep === undefined ||
        !Number.isFinite(context.comboStep)
      ) {
        return "missing";
      }
      return context.comboStep === predicate.step;
    case "distance-below":
      if (
        context.distanceToTarget === undefined ||
        !Number.isFinite(context.distanceToTarget)
      ) {
        return "missing";
      }
      return context.distanceToTarget <= predicate.distance;
    case "nth-count":
      if (
        !Number.isFinite(predicate.n) ||
        !Number.isInteger(predicate.n) ||
        predicate.n <= 0 ||
        context.hitCount === undefined ||
        !Number.isFinite(context.hitCount)
      ) {
        return "missing";
      }
      return context.hitCount > 0 && context.hitCount % predicate.n === 0;
    case "and": {
      if (predicate.predicates.length === 0) return false;
      let sawMissing = false;
      for (const child of predicate.predicates) {
        const res = evaluatePredicateTriValue(child, context, depth + 1);
        if (res === false) return false;
        if (res === "missing") sawMissing = true;
      }
      return sawMissing ? "missing" : true;
    }
    case "or": {
      if (predicate.predicates.length === 0) return false;
      let sawMissing = false;
      for (const child of predicate.predicates) {
        const res = evaluatePredicateTriValue(child, context, depth + 1);
        if (res === true) return true;
        if (res === "missing") sawMissing = true;
      }
      return sawMissing ? "missing" : false;
    }
    case "not": {
      const inner = evaluatePredicateTriValue(
        predicate.predicate,
        context,
        depth + 1,
      );
      if (inner === "missing") return "missing";
      return !inner;
    }
    default:
      return false;
  }
}

/**
 * Evaluates a composable predicate tree against `context`.
 * Missing or non-finite required context fields fail closed (`false`), including
 * when wrapped inside `not(...)`.
 * @param predicate - Condition tree
 * @param context - Snapshot of combat state
 * @returns True only when the predicate definitively succeeds
 */
export function evaluateTriggerPredicate(
  predicate: TriggerPredicate,
  context: TriggerContext,
): boolean {
  return evaluatePredicateTriValue(predicate, context, 0) === true;
}

/**
 * Resolves the world-space origin point for a triggered child effect based on
 * `originMode`, falling back deterministically if the preferred origin is absent.
 * @param mode - Requested origin mode (`caster`, `victim`, `impact-point`, `companion`)
 * @param origins - Candidate world points from the triggering event context
 * @returns Resolved origin point and whether a fallback occurred
 */
export function resolveTriggerChildOrigin(
  mode: TriggerOriginMode,
  origins: {
    casterOrigin?: GridPoint;
    companionOrigin?: GridPoint;
    impactPoint?: GridPoint;
    origin?: GridPoint;
    victimOrigin?: GridPoint;
  },
): {
  fallbackUsed: boolean;
  origin: GridPoint;
  resolvedFrom: TriggerOriginMode;
} {
  const caster = origins.casterOrigin ?? origins.origin ?? { x: 0, y: 0 };
  if (mode === "caster") {
    return {
      fallbackUsed: false,
      origin: { ...caster },
      resolvedFrom: "caster",
    };
  }
  if (mode === "victim") {
    if (origins.victimOrigin) {
      return {
        fallbackUsed: false,
        origin: { ...origins.victimOrigin },
        resolvedFrom: "victim",
      };
    }
    if (origins.impactPoint) {
      return {
        fallbackUsed: true,
        origin: { ...origins.impactPoint },
        resolvedFrom: "impact-point",
      };
    }
    return {
      fallbackUsed: true,
      origin: { ...caster },
      resolvedFrom: "caster",
    };
  }
  if (mode === "impact-point") {
    if (origins.impactPoint) {
      return {
        fallbackUsed: false,
        origin: { ...origins.impactPoint },
        resolvedFrom: "impact-point",
      };
    }
    if (origins.victimOrigin) {
      return {
        fallbackUsed: true,
        origin: { ...origins.victimOrigin },
        resolvedFrom: "victim",
      };
    }
    return {
      fallbackUsed: true,
      origin: { ...caster },
      resolvedFrom: "caster",
    };
  }
  if (origins.companionOrigin) {
    return {
      fallbackUsed: false,
      origin: { ...origins.companionOrigin },
      resolvedFrom: "companion",
    };
  }
  return { fallbackUsed: true, origin: { ...caster }, resolvedFrom: "caster" };
}

/**
 * Selects target IDs deterministically according to `targetMode`, sorted by
 * ascending distance from `origin` then lexicographical ID.
 * @param mode - Target selection strategy
 * @param origin - Child effect origin point
 * @param context - Trigger context containing actor, hit target, and candidate lists
 * @param radius - Optional search radius for radial modes
 * @returns Ordered array of selected target IDs
 */
export function selectTriggerTargets(
  mode: TriggerTargetMode,
  origin: GridPoint,
  context: TriggerContext,
  radius = 4,
): string[] {
  if (mode === "self") {
    return context.actorId ? [context.actorId] : [];
  }
  if (mode === "hit-target") {
    return context.targetId ? [context.targetId] : [];
  }
  const sortByDistanceThenId = (
    candidates: readonly TriggerTargetCandidate[],
  ): Array<{ dist: number; id: string }> =>
    candidates
      .map((c) => ({
        dist: Math.hypot(c.position.x - origin.x, c.position.y - origin.y),
        id: c.id,
      }))
      .sort((a, b) => a.dist - b.dist || a.id.localeCompare(b.id));

  if (mode === "nearest-enemy") {
    const sorted = sortByDistanceThenId(context.availableTargets ?? []);
    const first = sorted[0];
    if (!first) return [];
    if (Number.isFinite(radius) && radius > 0 && first.dist > radius) return [];
    return [first.id];
  }
  if (mode === "enemies-in-radius") {
    const maxDist = Number.isFinite(radius) ? Math.max(0, radius) : 0;
    return sortByDistanceThenId(context.availableTargets ?? [])
      .filter((c) => c.dist <= maxDist)
      .map((c) => c.id);
  }
  const maxDist = Number.isFinite(radius) ? Math.max(0, radius) : 0;
  return sortByDistanceThenId(context.availableAllies ?? [])
    .filter((c) => c.dist <= maxDist)
    .map((c) => c.id);
}

/**
 * Evaluates a trigger chance `[0, 1]` deterministically without consuming the
 * RNG on exact `0` or `1` boundary values.
 * @param chance - Probability in `[0, 1]`
 * @param rng - Seeded RNG function returning floats in `[0, 1)`
 * @returns True if the probability check succeeds
 */
export function rollTriggerChance(
  chance: number | undefined,
  rng: () => number,
): boolean {
  const effective = chance ?? 1;
  if (!Number.isFinite(effective) || effective <= 0) return false;
  if (effective >= 1) return true;
  return rng() < effective;
}

/**
 * Dispatches an event through all registered conditional trigger rules,
 * enforcing max depth, activation budget, cooldowns, chance, and `canChain`.
 * @param rules - Registered trigger rules
 * @param cooldowns - Current per-rule remaining cooldowns
 * @param event - Event that occurred
 * @param context - State snapshot for predicate evaluation
 * @param budget - Per-tick remaining activation budget
 * @param depth - Current nesting depth (0 for direct player/world events)
 * @param rng - Deterministic RNG function returning floats in `[0, 1)`
 * @returns Fired effect IDs, updated cooldown map, and next depth
 */
export function dispatchTriggerEvent(
  rules: readonly ConditionalTriggerRule[],
  cooldowns: Readonly<Record<string, number>>,
  event: TriggerEventKind,
  context: TriggerContext,
  budget: TriggerDispatchBudget,
  depth = 0,
  rng: () => number = Math.random,
): {
  cooldowns: Record<string, number>;
  firedEffectIds: string[];
  nextDepth: number;
} {
  if (depth >= MAX_TRIGGER_DEPTH || budget.remaining <= 0) {
    return {
      cooldowns: { ...cooldowns },
      firedEffectIds: [],
      nextDepth: depth + 1,
    };
  }

  const nextCooldowns: Record<string, number> = { ...cooldowns };
  const firedEffectIds: string[] = [];

  for (const rule of rules) {
    if (rule.event !== event) continue;
    if (budget.remaining <= 0) break;
    if (depth > 0 && !rule.canChain) continue;
    if ((nextCooldowns[rule.id] ?? 0) > 0) continue;
    if (!evaluateTriggerPredicate(rule.predicate, context)) continue;
    if (!rollTriggerChance(rule.chance, rng)) continue;

    budget.remaining -= 1;
    nextCooldowns[rule.id] = rule.cooldownSeconds;
    if (rule.effects && rule.effects.length > 0) {
      const cap = Math.min(
        MAX_SIBLINGS_PER_RULE,
        Math.max(1, rule.maxFanOut ?? MAX_SIBLINGS_PER_RULE),
      );
      for (const action of rule.effects.slice(0, cap)) {
        firedEffectIds.push(action.effectId);
      }
    } else {
      firedEffectIds.push(rule.effectId);
    }
  }

  return {
    cooldowns: nextCooldowns,
    firedEffectIds,
    nextDepth: depth + 1,
  };
}

/**
 * Advances all trigger rule cooldowns by `dtSeconds`, pruning expired keys.
 * @param cooldowns - Active cooldown map
 * @param dtSeconds - Elapsed time step
 * @returns Updated cooldown map
 */
export function stepTriggerCooldowns(
  cooldowns: Readonly<Record<string, number>>,
  dtSeconds: number,
): Record<string, number> {
  const dt = Number.isFinite(dtSeconds) ? Math.max(0, dtSeconds) : 0;
  const next: Record<string, number> = {};
  for (const [id, rem] of Object.entries(cooldowns)) {
    const val = rem - dt;
    if (val > 0) next[id] = val;
  }
  return next;
}
