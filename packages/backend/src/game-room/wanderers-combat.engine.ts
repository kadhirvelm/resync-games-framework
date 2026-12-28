import {
  type ContentRoleKind,
  createSeededRng,
  getWanderersCoopSpawn,
  isFinitePoint,
  isRoleCoopSupported,
  normalizePoint,
  type PowerEffectNode,
  type PowerRecipe,
  type SeededRng,
  validatePowerRecipeEnvelope,
  WANDERERS_CONTENT_COMPATIBILITY_VERSION,
  WANDERERS_MAX_PLAYERS,
  type WanderersActorSummary,
  type WanderersCombatCommand,
  type WanderersCompactSnapshot,
  type WanderersContentReleasePin,
  type WanderersCoopZone,
  type WanderersDeltaFrame,
  type WanderersDomainEvent,
  type WanderersEnemySummary,
  type WanderersPoint,
  type WanderersRunMode,
  type WanderersServerRoomState,
} from "@resync-game-framework/api";

/** World-space bounds matching the shared Wanderers arena (+X right, +Y up). */
export const WANDERERS_ARENA_BOUNDS = {
  maxX: 24,
  maxY: 18,
  minX: -24,
  minY: -18,
} as const;

/** Maximum serialized byte size for authoritative room snapshots and state. */
export const WANDERERS_MAX_SNAPSHOT_BYTES = 64 * 1024;

/** Number of server ticks between periodic full recovery snapshots. */
export const WANDERERS_PERIODIC_SNAPSHOT_TICKS = 30;

/** Default fixed server simulation tick interval in seconds (20 Hz). */
export const WANDERERS_FIXED_TICK_SECONDS = 0.05;

/** Maximum clamped delta step in seconds. */
export const WANDERERS_MAX_DT_SECONDS = 0.1;

/** Radius within which a living ally can revive a downed ally. */
export const WANDERERS_REVIVE_RADIUS = 2.6;

/** Total channeling seconds required to revive a downed ally. */
export const WANDERERS_REVIVE_SECONDS = 2.0;

/** Jump radius for Wet + Shock -> Conduct secondary lightning arcs. */
export const WANDERERS_CONDUCT_JUMP_RADIUS = 3.8;

/** Damage ratio applied to secondary Conduct jump targets. */
export const WANDERERS_CONDUCT_SECONDARY_DAMAGE_RATIO = 0.75;

/** Bonus primary damage dealt when Conduct triggers on a primed target. */
export const WANDERERS_CONDUCT_BONUS_DAMAGE = 14;

/** Bonus primary damage dealt when Freeze triggers on a Wet+Chill target. */
export const WANDERERS_FREEZE_BONUS_DAMAGE = 8;

/** Bonus primary damage dealt when Vaporize triggers on a Burn+Wet target. */
export const WANDERERS_VAPORIZE_BONUS_DAMAGE = 12;

/** Bonus primary damage dealt when Overload triggers on a Burn+Shock target. */
export const WANDERERS_OVERLOAD_BONUS_DAMAGE = 16;

/** Maximum concurrent projectiles allowed per authoritative room. */
export const WANDERERS_MAX_PROJECTILES = 96;

/** Maximum concurrent enemies allowed per authoritative room. */
export const WANDERERS_MAX_ENEMIES = 32;

/** Maximum events emitted inside a single delta frame. */
export const WANDERERS_MAX_DELTA_EVENTS = 64;

/** Maximum recursion depth for chained reactions and payloads. */
export const WANDERERS_MAX_EFFECT_DEPTH = 3;

/** Maximum conditional activations allowed in a single tick. */
export const WANDERERS_MAX_CONDITIONAL_BUDGET = 12;

/** Maximum secondary payload/jump activations allowed in a single tick. */
export const WANDERERS_MAX_PAYLOAD_BUDGET = 16;

/** Maximum retained defeated enemy IDs in compact room snapshots. */
export const WANDERERS_MAX_DEFEATED_IDS = 512;

/** Maximum impact statuses extracted from a single recipe. */
export const WANDERERS_MAX_IMPACT_STATUSES_PER_RECIPE = 8;

/** Maximum concurrent status entries tracked on a single enemy. */
export const WANDERERS_MAX_STATUSES_PER_ENEMY = 16;

/** Maximum character length permitted for a status identifier. */
export const WANDERERS_MAX_STATUS_ID_LENGTH = 32;

/** Maximum character length permitted for `releaseId` and `manifestHash` in a room pin. */
export const WANDERERS_MAX_RELEASE_PIN_FIELD_LENGTH = 128;

/** Result returned by `sanitizeContentReleasePin`. */
export type ContentReleasePinParseResult =
  | { ok: true; pin: WanderersContentReleasePin | undefined }
  | {
      code: "INVALID_REQUEST" | "REVISION_CONFLICT";
      ok: false;
      reason: string;
    };

/** Result returned by `validateContentReleaseCompatibility`. */
export interface ContentReleaseCompatibilityResult {
  code?: "INVALID_REQUEST" | "REVISION_CONFLICT";
  compatible: boolean;
  reason?: string;
}

/** Result returned by `validateReleaseRolesForCoop`. */
export interface ReleaseRoleValidationResult {
  allowed: boolean;
  reason?: string;
  rejectedRoles: ContentRoleKind[];
}

const PLAYER_BASE_HEALTH = 100;
const PLAYER_BASE_MANA = 100;
const PLAYER_MOVE_SPEED = 7.5;
const WALK_SLOW_FACTOR = 0.45;
const MANA_REGEN_PER_SECOND = 10;
const DODGE_DISTANCE = 4.2;
const DODGE_COOLDOWN_SECONDS = 1.6;
const DODGE_MANA_COST = 10;
const DODGE_INVULN_SECONDS = 0.35;

const BASIC_MELEE_DAMAGE = 14;
const BASIC_MELEE_RANGE = 2.8;
const BASIC_MELEE_COOLDOWN = 0.45;
const BASIC_RANGED_DAMAGE = 10;
const BASIC_RANGED_RANGE = 9.0;
const BASIC_RANGED_COOLDOWN = 0.35;
const BASIC_RANGED_MANA_COST = 6;
const INK_NOVA_DAMAGE = 16;
const INK_NOVA_RADIUS = 3.8;
const INK_NOVA_COOLDOWN = 3.0;
const INK_NOVA_MANA_COST = 20;

const ENEMY_AGGRO_RANGE = 18.0;
const ENEMY_ATTACK_RANGE = 1.6;
const ENEMY_ATTACK_COOLDOWN_SECONDS = 1.1;

const MAX_RECIPE_DAMAGE = 35;
const MAX_RECIPE_STATUS_DURATION_SECONDS = 12;
const MAX_RECIPE_STATUS_MAGNITUDE = 30;
const MAX_RECIPE_PROJECTILE_COUNT = 5;
const MAX_RECIPE_RANGE = 12;
const MAX_RECIPE_RADIUS = 4.5;
const MAX_RECIPE_SPREAD_RAD = Math.PI;
const DEFAULT_PROJECTILE_RADIUS = 0.45;
const DEFAULT_PROJECTILE_SPEED = 14.0;
const DEFAULT_STATUS_DURATION_SECONDS = 4.0;

const ENEMY_BASE_STATS: Record<
  WanderersEnemySummary["kind"],
  { damage: number; health: number; speed: number }
> = {
  "meadow-boss": { damage: 18, health: 220, speed: 2.1 },
  slime: { damage: 10, health: 48, speed: 2.3 },
  sprite: { damage: 8, health: 34, speed: 3.1 },
};

/** Start positions inside the compact `arena` map, which is centered on `(0, 0)`. */
const ARENA_SPAWNS: readonly WanderersPoint[] = [
  { x: -2, y: 0 },
  { x: 2, y: 0 },
  { x: -2, y: -2 },
  { x: 2, y: -2 },
];

/**
 * Picks a new actor's start position on the map the room is playing.
 * @param roomState - Room mode and zone
 * @param seatIndex - Zero-based position in the roster
 * @returns Spawn point on that map
 */
function getInitialActorSpawn(
  roomState: Pick<WanderersServerRoomState, "mode" | "zone">,
  seatIndex: number,
): WanderersPoint {
  if (roomState.mode === "coop-wilds") {
    return getWanderersCoopSpawn(roomState.zone ?? "home", seatIndex);
  }
  return { ...(ARENA_SPAWNS[seatIndex] ?? { x: seatIndex * 2, y: 0 }) };
}

const STATUS_FEATURE_PREFIX = "status:";
const STATUS_ID_PATTERN = /^[a-z0-9-]{1,32}$/;

/** Canonical server allowlist mirroring the Wanderers status catalog plus runtime aliases. */
const ALLOWED_STATUS_IDS = new Set<string>([
  "bleed",
  "blind",
  "brittle",
  "burn",
  "charm",
  "chill",
  "confusion",
  "corrosion",
  "cursed",
  "doom",
  "exposed",
  "fear",
  "freeze",
  "frozen",
  "gravity",
  "infection",
  "linked",
  "magnetized",
  "oiled",
  "petrified",
  "poison",
  "root",
  "shock",
  "shrunken",
  "silence",
  "stun",
  "suspension",
  "taunt",
  "vulnerable",
  "wet",
]);

/** Backend-extended persisted room state preserving failover sequence counters. */
export interface PersistedWanderersServerRoomState
  extends WanderersServerRoomState {
  bossDefeated?: boolean;
  nextDeltaSeq?: number;
  nextEntitySeq?: number;
}

/** Active status effect tracked server-side on an enemy with attribution. */
export interface WanderersEnemyStatusRuntime {
  appliedBy: string;
  id: string;
  magnitude: number;
  remainingSeconds: number;
  stacks: number;
}

/** Server-side runtime record for an enemy entity. */
export interface WanderersEnemyRuntime {
  airborneHeight: number;
  airborneVelocity: number;
  attackCooldownSeconds: number;
  damagedByActorIds: string[];
  health: number;
  id: string;
  isAlpha: boolean;
  isBoss: boolean;
  kind: WanderersEnemySummary["kind"];
  maxHealth: number;
  position: WanderersPoint;
  statuses: WanderersEnemyStatusRuntime[];
}

/** Server-side runtime record for an authoritative player actor. */
export interface WanderersActorRuntime {
  connected: boolean;
  consumedMoveSecondsInTick: number;
  consumedReviveSecondsInTick: number;
  cooldowns: Record<string, number>;
  dodgeInvulnSeconds: number;
  downedReviveProgress: number;
  equippedSlots: Partial<Record<0 | 1 | 2, PowerRecipe>>;
  facing: -1 | 1;
  health: number;
  id: string;
  lastBudgetTick: number;
  lastProcessedSeq: number;
  level: number;
  mana: number;
  maxHealth: number;
  maxMana: number;
  name: string;
  position: WanderersPoint;
  status: "alive" | "downed";
}

/** Server-side runtime record for an active projectile. */
export interface WanderersProjectileRuntime {
  castId: string;
  damage: number;
  hitEnemyIds: string[];
  homing: boolean;
  id: string;
  impactStatuses: CompiledImpactStatus[];
  ownerId: string;
  pierceRemaining: number;
  position: WanderersPoint;
  radius: number;
  remainingDistance: number;
  velocity: WanderersPoint;
}

/** Per-actor accumulated combat credit tracked by the server. */
export interface WanderersActorCredit {
  assists: number;
  damageDealt: number;
  kills: number;
  reactionsTriggered: number;
}

/** Shared kill attribution record for one defeated enemy ID. */
export interface WanderersEnemyKillCredit {
  assistActorIds: string[];
  isBoss: boolean;
  killerActorId: string;
  tick: number;
}

/** Room-wide credit ledger ensuring single-kill and shared assist consistency. */
export interface WanderersCreditLedger {
  actorStats: Record<string, WanderersActorCredit>;
  enemyKillRecord: Record<string, WanderersEnemyKillCredit>;
}

/** Authoritative in-memory combat state for one active Wanderers room. */
export interface WanderersCombatState {
  actors: Record<string, WanderersActorRuntime>;
  bossDefeated: boolean;
  credits: WanderersCreditLedger;
  defeatedEnemyIdSet: Set<string>;
  enemies: WanderersEnemyRuntime[];
  nextDeltaSeq: number;
  nextEntitySeq: number;
  nextEventSeq: number;
  projectiles: WanderersProjectileRuntime[];
  rng: SeededRng;
  roomState: PersistedWanderersServerRoomState;
}

/** Compiled, server-clamped impact status entry extracted from a recipe. */
interface CompiledImpactStatus {
  durationSeconds: number;
  id: string;
  magnitude: number;
  nodeId: string;
}

/** Compiled, server-clamped ability parameters derived from a `PowerRecipe`. */
interface CompiledRecipeSpec {
  cooldownSeconds: number;
  count: number;
  damage: number;
  delivery: "area" | "melee" | "projectile";
  homing: boolean;
  impactStatuses: CompiledImpactStatus[];
  manaCost: number;
  pierce: number;
  radius: number;
  range: number;
  spreadRad: number;
}

/** Per-tick shared activation budgets preventing unbounded trigger chains. */
interface TickBudgets {
  conditionalRemaining: number;
  payloadRemaining: number;
}

/** Result returned from executing one sequenced combat command. */
export interface WanderersCommandExecutionResult {
  accepted: boolean;
  deduplicated: boolean;
  delta?: WanderersDeltaFrame;
  persistCheckpoint: boolean;
  rejectedCode?: "INVALID_REQUEST" | "REVISION_CONFLICT";
  rejectedReason?: string;
}

/** Result returned from advancing one fixed simulation tick. */
export interface WanderersTickResult {
  delta: WanderersDeltaFrame | null;
  emitSnapshot: boolean;
  persistCheckpoint: boolean;
  snapshot: WanderersCompactSnapshot | null;
}

/** Safe built-in slot recipe applying Wet (slot 0) or Shock (slot 1). */
export const DEFAULT_SLOT_RECIPES: Record<0 | 1 | 2, PowerRecipe> = {
  0: {
    activation: { mode: "active-press", slotHint: 0 },
    costs: { cooldownSeconds: 0.6, manaCost: 8, maxCharges: 1 },
    delivery: "projectile",
    description: "Fires a soaking water bolt that applies Wet.",
    geometry: { count: 1, pattern: "single", radius: 0.45, range: 9 },
    id: "server-preset-tide-bolt",
    name: "Tide Bolt (Wet)",
    nodes: [
      {
        category: "status",
        duration: { kind: "seconds", seconds: 5 },
        featureId: "status:wet",
        nodeId: "preset-wet",
        params: { durationSeconds: 5, magnitude: 1 },
        timing: "on-impact",
      },
    ],
    presentation: { accentColor: "#38bdf8", stageCues: ["cast", "hit"] },
    schemaVersion: 1,
    source: "ability",
    tags: ["server-preset", "wet"],
    targeting: { maxRange: 9, mode: "aim-direction" },
  },
  1: {
    activation: { mode: "active-press", slotHint: 1 },
    costs: { cooldownSeconds: 0.6, manaCost: 8, maxCharges: 1 },
    delivery: "projectile",
    description: "Fires a lightning bolt that applies Shock.",
    geometry: { count: 1, pattern: "single", radius: 0.45, range: 9 },
    id: "server-preset-storm-bolt",
    name: "Storm Bolt (Shock)",
    nodes: [
      {
        category: "status",
        duration: { kind: "seconds", seconds: 4 },
        featureId: "status:shock",
        nodeId: "preset-shock",
        params: { durationSeconds: 4, magnitude: 10 },
        timing: "on-impact",
      },
    ],
    presentation: { accentColor: "#facc15", stageCues: ["cast", "hit"] },
    schemaVersion: 1,
    source: "ability",
    tags: ["server-preset", "shock"],
    targeting: { maxRange: 9, mode: "aim-direction" },
  },
  2: {
    activation: { mode: "active-press", slotHint: 2 },
    costs: { cooldownSeconds: 2.0, manaCost: 15, maxCharges: 1 },
    delivery: "projectile",
    description:
      "Fires 3 homing bolts that apply Wet then Shock, triggering Conduct.",
    geometry: {
      count: 3,
      pattern: "cone",
      radius: 0.42,
      range: 8.5,
      spreadRad: 0.42,
    },
    id: "server-preset-stormwake-triad",
    name: "Stormwake Triad",
    nodes: [
      {
        category: "preset",
        featureId: "ranged-preset:coneTriple",
        nodeId: "preset-cone",
        params: {},
        timing: "on-cast",
      },
      {
        category: "preset",
        featureId: "ranged-preset:homing",
        nodeId: "preset-homing",
        params: {},
        timing: "on-cast",
      },
      {
        category: "status",
        duration: { kind: "seconds", seconds: 4 },
        featureId: "status:wet",
        nodeId: "preset-triad-wet",
        params: { durationSeconds: 4, magnitude: 1 },
        timing: "on-impact",
      },
      {
        category: "status",
        duration: { kind: "seconds", seconds: 3 },
        featureId: "status:shock",
        nodeId: "preset-triad-shock",
        params: { durationSeconds: 3, magnitude: 10 },
        timing: "on-impact",
      },
    ],
    presentation: {
      accentColor: "#38bdf8",
      stageCues: ["cast", "travel", "hit", "conduct-arc"],
    },
    schemaVersion: 1,
    source: "ability",
    tags: ["server-preset", "conduct"],
    targeting: { maxRange: 8.5, mode: "aim-direction" },
  },
};

const SERVER_PRESET_RECIPES_BY_ID = new Map<string, PowerRecipe>(
  Object.values(DEFAULT_SLOT_RECIPES).map((recipe) => [recipe.id, recipe]),
);

/**
 * Validates and normalizes an optional `WanderersContentReleasePin` into strictly
 * compact primitive fields, rejecting unsupported `compatibilityVersion` values
 * and preventing textures, base64 URLs, or executable payloads from entering state.
 * @param rawPin - Untrusted optional release pin payload
 * @returns Compact sanitized pin or structured rejection reason
 */
export function sanitizeContentReleasePin(
  rawPin: unknown,
): ContentReleasePinParseResult {
  const extracted = extractCompactContentReleasePin(rawPin);
  if (!extracted.ok || !extracted.pin) {
    return extracted;
  }
  if (
    extracted.pin.compatibilityVersion !==
    WANDERERS_CONTENT_COMPATIBILITY_VERSION
  ) {
    return {
      code: "REVISION_CONFLICT",
      ok: false,
      reason: `Unsupported content compatibilityVersion ${extracted.pin.compatibilityVersion}; server supports version ${WANDERERS_CONTENT_COMPATIBILITY_VERSION}.`,
    };
  }
  return extracted;
}

/**
 * Validates whether a client's optional content release pin is compatible with
 * the room's pinned release. Never silently accepts mismatched IDs, hashes,
 * versions, or unsupported compatibility versions.
 * @param roomPin - Authoritative pin stored in `WanderersServerRoomState`
 * @param clientPin - Optional pin presented by a syncing/reconnecting client
 * @returns Compatibility verdict with structured error details on mismatch
 */
export function validateContentReleaseCompatibility(
  roomPin: WanderersContentReleasePin | undefined,
  clientPin: WanderersContentReleasePin | undefined,
): ContentReleaseCompatibilityResult {
  if (!roomPin && !clientPin) {
    return { compatible: true };
  }
  if (roomPin && !clientPin) {
    return { compatible: true };
  }
  const parsedClient = extractCompactContentReleasePin(clientPin);
  if (!parsedClient.ok || !parsedClient.pin) {
    return {
      code: "INVALID_REQUEST",
      compatible: false,
      reason: parsedClient.ok
        ? "Invalid contentReleasePin."
        : parsedClient.reason,
    };
  }
  const normalizedClient = parsedClient.pin;
  if (!roomPin) {
    return {
      code: "REVISION_CONFLICT",
      compatible: false,
      reason: `Room is not pinned to a content release, but client requested release "${normalizedClient.releaseId}".`,
    };
  }
  if (normalizedClient.compatibilityVersion !== roomPin.compatibilityVersion) {
    return {
      code: "REVISION_CONFLICT",
      compatible: false,
      reason: `Content compatibilityVersion mismatch (room: ${roomPin.compatibilityVersion}, client: ${normalizedClient.compatibilityVersion}).`,
    };
  }
  if (
    normalizedClient.compatibilityVersion !==
    WANDERERS_CONTENT_COMPATIBILITY_VERSION
  ) {
    return {
      code: "REVISION_CONFLICT",
      compatible: false,
      reason: `Unsupported content compatibilityVersion ${normalizedClient.compatibilityVersion}; server supports version ${WANDERERS_CONTENT_COMPATIBILITY_VERSION}.`,
    };
  }
  if (normalizedClient.releaseId !== roomPin.releaseId) {
    return {
      code: "REVISION_CONFLICT",
      compatible: false,
      reason: `Content releaseId mismatch (room: "${roomPin.releaseId}", client: "${normalizedClient.releaseId}").`,
    };
  }
  if (normalizedClient.manifestHash !== roomPin.manifestHash) {
    return {
      code: "REVISION_CONFLICT",
      compatible: false,
      reason: `Content manifestHash mismatch for release "${roomPin.releaseId}" (room: "${roomPin.manifestHash}", client: "${normalizedClient.manifestHash}").`,
    };
  }
  if (normalizedClient.version !== roomPin.version) {
    return {
      code: "REVISION_CONFLICT",
      compatible: false,
      reason: `Content release version mismatch for release "${roomPin.releaseId}" (room: ${roomPin.version}, client: ${normalizedClient.version}).`,
    };
  }
  return { compatible: true };
}

/**
 * Gates `"solo-only"` content roles out of online co-op multiplayer rooms.
 * @param roles - Content roles included in a release or definition batch
 * @param allowSoloOnly - Set `true` only for solo/local sessions
 * @returns Validation result listing any rejected `"solo-only"` roles
 */
export function validateReleaseRolesForCoop(
  roles: readonly ContentRoleKind[],
  allowSoloOnly = false,
): ReleaseRoleValidationResult {
  if (allowSoloOnly === true) {
    return { allowed: true, rejectedRoles: [] };
  }
  const seen = new Set<ContentRoleKind>();
  const rejectedRoles: ContentRoleKind[] = [];
  for (const role of roles) {
    if (seen.has(role)) {
      continue;
    }
    seen.add(role);
    if (!isRoleCoopSupported(role)) {
      rejectedRoles.push(role);
    }
  }
  if (rejectedRoles.length > 0) {
    return {
      allowed: false,
      reason: `Solo-only content roles are not permitted in online co-op rooms: ${rejectedRoles.join(", ")}.`,
      rejectedRoles,
    };
  }
  return { allowed: true, rejectedRoles: [] };
}

/**
 * Creates the initial lobby room state stored inside `GameRoomState.gameState`.
 * @param seed - Deterministic room seed
 * @param allowLabMutations - Whether explicit lab/admin mutations are enabled
 * @param contentReleasePin - Optional compact content release pin for the room
 * @returns Compact JSON-safe lobby room state
 */
export function createInitialWanderersRoomState(
  seed = 1,
  allowLabMutations = false,
  contentReleasePin?: WanderersContentReleasePin,
): WanderersServerRoomState {
  const extractedPin = extractCompactContentReleasePin(contentReleasePin);
  const state: WanderersServerRoomState = {
    allowLabMutations: allowLabMutations === true,
    defeatedEnemyIds: [],
    enemies: [],
    members: {},
    phase: "lobby",
    runId: null,
    runNonce: 0,
    seed: normalizeSeed(seed),
    tick: 0,
  };
  if (extractedPin.ok && extractedPin.pin) {
    state.contentReleasePin = extractedPin.pin;
  }
  return state;
}

/**
 * Creates a fresh authoritative combat state for a newly started run.
 * @param options - Roster, seed, run identity, lab policy, and optional release pin
 * @returns Ready-to-simulate authoritative room state
 */
export function createWanderersRunState(options: {
  allowLabMutations: boolean;
  contentReleasePin?: WanderersContentReleasePin;
  initialZone?: WanderersCoopZone;
  mode?: WanderersRunMode;
  players: ReadonlyArray<{ id: string; name: string }>;
  runId: string;
  runNonce: number;
  seed: number;
}): WanderersCombatState {
  const normalizedSeed = normalizeSeed(options.seed);
  const mode: WanderersRunMode =
    options.mode === "coop-wilds" ? "coop-wilds" : "arena";
  const rng = createSeededRng(normalizedSeed);
  const actors: Record<string, WanderersActorRuntime> = {};
  const members: Record<string, WanderersActorSummary> = {};
  const actorStats: Record<string, WanderersActorCredit> = {};
  const extractedPin = extractCompactContentReleasePin(
    options.contentReleasePin,
  );

  options.players.slice(0, WANDERERS_MAX_PLAYERS).forEach((player, index) => {
    const actor = createActorRuntime(
      player.id,
      player.name,
      getInitialActorSpawn({ mode, zone: options.initialZone }, index),
    );
    actors[player.id] = actor;
    members[player.id] = toActorSummary(actor);
    actorStats[player.id] = createEmptyCredit();
  });

  const roomState: PersistedWanderersServerRoomState = {
    allowLabMutations: options.allowLabMutations === true,
    bossDefeated: false,
    defeatedEnemyIds: [],
    enemies: [],
    members,
    mode,
    nextDeltaSeq: 1,
    nextEntitySeq: 1,
    phase: "playing",
    runId: options.runId,
    runNonce: options.runNonce,
    seed: normalizedSeed,
    tick: 0,
    ...(mode === "coop-wilds"
      ? {
          partySize: Object.keys(members).length,
          towerVotePlayerIds: [],
          zone: options.initialZone ?? "home",
        }
      : {}),
  };
  if (extractedPin.ok && extractedPin.pin) {
    roomState.contentReleasePin = extractedPin.pin;
  }

  const state: WanderersCombatState = {
    actors,
    bossDefeated: false,
    credits: {
      actorStats,
      enemyKillRecord: {},
    },
    defeatedEnemyIdSet: new Set<string>(),
    enemies: [],
    nextDeltaSeq: 1,
    nextEntitySeq: 1,
    nextEventSeq: 1,
    projectiles: [],
    rng,
    roomState,
  };

  if (mode !== "coop-wilds") {
    spawnSeededEncounter(state);
  }
  syncCompactRoomState(state);
  return state;
}

/**
 * Rehydrates an in-memory combat state from a compact persisted Redis snapshot.
 * Used when a backend instance takes over an existing room.
 * @param roomState - Persisted authoritative room state
 * @returns Reconstructed combat runtime state
 */
export function hydrateWanderersCombatState(
  roomState: WanderersServerRoomState,
): WanderersCombatState {
  const persisted = roomState as PersistedWanderersServerRoomState;
  const normalizedSeed = normalizeSeed(roomState.seed);
  const actors: Record<string, WanderersActorRuntime> = {};
  const actorStats: Record<string, WanderersActorCredit> = {};

  for (const summary of Object.values(roomState.members)) {
    actors[summary.id] = {
      connected: true,
      consumedMoveSecondsInTick: 0,
      consumedReviveSecondsInTick: 0,
      cooldowns: {},
      dodgeInvulnSeconds: 0,
      downedReviveProgress: clamp(summary.downedReviveProgress, 0, 1),
      equippedSlots: { ...DEFAULT_SLOT_RECIPES },
      facing: summary.facing,
      health: summary.health,
      id: summary.id,
      lastBudgetTick: -1,
      lastProcessedSeq: summary.lastProcessedSeq,
      level: summary.level,
      mana: summary.mana,
      maxHealth: summary.maxHealth,
      maxMana: summary.maxMana,
      name: summary.name,
      position: clampPointToRunBounds(summary.position, roomState.mode),
      status: summary.status,
    };
    actorStats[summary.id] = createEmptyCredit();
  }

  const boundedEnemies = roomState.enemies.slice(0, WANDERERS_MAX_ENEMIES);
  const enemies: WanderersEnemyRuntime[] = boundedEnemies.map((enemy) => {
    const seenStatusIds = new Set<string>();
    const statuses: WanderersEnemyStatusRuntime[] = [];
    for (const status of enemy.statuses) {
      if (statuses.length >= WANDERERS_MAX_STATUSES_PER_ENEMY) {
        break;
      }
      if (!isAllowedStatusId(status.id) || seenStatusIds.has(status.id)) {
        continue;
      }
      seenStatusIds.add(status.id);
      statuses.push({
        appliedBy: "unknown",
        id: status.id,
        magnitude: status.id === "shock" ? 10 : 1,
        remainingSeconds: clamp(
          status.remainingSeconds,
          0,
          MAX_RECIPE_STATUS_DURATION_SECONDS,
        ),
        stacks: clamp(Math.round(status.stacks), 1, 5),
      });
    }
    return {
      airborneHeight: enemy.airborneHeight,
      airborneVelocity: 0,
      attackCooldownSeconds: 0,
      damagedByActorIds: [],
      health: enemy.health,
      id: enemy.id,
      isAlpha: enemy.isAlpha,
      isBoss: enemy.isBoss,
      kind: enemy.kind,
      maxHealth: enemy.maxHealth,
      position: clampPointToArena(enemy.position),
      statuses,
    };
  });

  const boundedDefeatedIds = roomState.defeatedEnemyIds.slice(
    -WANDERERS_MAX_DEFEATED_IDS,
  );
  let maxEntitySeq = enemies.length;
  for (const enemy of roomState.enemies) {
    maxEntitySeq = Math.max(maxEntitySeq, extractEntitySeq(enemy.id));
  }
  for (const defeatedId of roomState.defeatedEnemyIds) {
    maxEntitySeq = Math.max(maxEntitySeq, extractEntitySeq(defeatedId));
  }
  const persistedEntitySeq =
    typeof persisted.nextEntitySeq === "number" &&
    Number.isInteger(persisted.nextEntitySeq) &&
    persisted.nextEntitySeq >= 1
      ? persisted.nextEntitySeq
      : 1;
  const nextEntitySeq = Math.max(persistedEntitySeq, maxEntitySeq + 1);

  const nextDeltaSeq =
    typeof persisted.nextDeltaSeq === "number" &&
    Number.isInteger(persisted.nextDeltaSeq) &&
    persisted.nextDeltaSeq >= 1
      ? persisted.nextDeltaSeq
      : 1;

  const bossDefeated =
    persisted.bossDefeated === true || roomState.phase === "victory";

  const clonedRoomState = cloneRoomState(roomState);
  clonedRoomState.defeatedEnemyIds = boundedDefeatedIds;

  const state: WanderersCombatState = {
    actors,
    bossDefeated,
    credits: {
      actorStats,
      enemyKillRecord: {},
    },
    defeatedEnemyIdSet: new Set(boundedDefeatedIds),
    enemies,
    nextDeltaSeq,
    nextEntitySeq,
    nextEventSeq: 1,
    projectiles: [],
    rng: createSeededRng(normalizedSeed + roomState.tick),
    roomState: clonedRoomState,
  };
  syncCompactRoomState(state);
  return state;
}

/**
 * Adds a late-joining player or marks a reconnecting player as connected
 * without clearing downed status, HP, cooldowns, or sequence history.
 * @param state - Authoritative room state
 * @param player - Joining or reconnecting player identity
 * @returns `true` if a new actor was inserted or reconnected, `false` if full
 */
export function ensureActorInRun(
  state: WanderersCombatState,
  player: { id: string; name: string },
): boolean {
  const existing = state.actors[player.id];
  if (existing) {
    existing.connected = true;
    existing.name = player.name;
    syncCompactRoomState(state);
    return true;
  }
  if (Object.keys(state.actors).length >= WANDERERS_MAX_PLAYERS) {
    return false;
  }
  const index = Object.keys(state.actors).length;
  const actor = createActorRuntime(
    player.id,
    player.name,
    getInitialActorSpawn(state.roomState, index),
  );
  state.actors[player.id] = actor;
  if (!state.credits.actorStats[player.id]) {
    state.credits.actorStats[player.id] = createEmptyCredit();
  }
  syncCompactRoomState(state);
  return true;
}

/**
 * Marks an actor disconnected while preserving their live/downed state and
 * sequence history for reconnect recovery.
 * @param state - Authoritative room state
 * @param playerId - Disconnected player ID
 */
export function markActorDisconnected(
  state: WanderersCombatState,
  playerId: string,
): void {
  const actor = state.actors[playerId];
  if (!actor) return;
  actor.connected = false;
}

/**
 * Returns `true` if the room allows lab/admin mutations (solo or explicitly enabled).
 * @param state - Authoritative room state
 * @param connectedMemberCount - Connected player count from `GameRoomStore`
 * @returns Whether lab/admin mutations are authorized
 */
export function isLabMutationAllowed(
  state: WanderersCombatState,
  connectedMemberCount: number,
): boolean {
  if (state.roomState.allowLabMutations === true) {
    return true;
  }
  const rosterCount = Object.keys(state.actors).length;
  return connectedMemberCount <= 1 && rosterCount <= 1;
}

/**
 * Spawns an enemy deterministically at a bounded arena location.
 * @param state - Authoritative room state
 * @param kind - Enemy archetype kind
 * @param position - Requested world-space spawn coordinates
 * @param isAlpha - Whether to promote the enemy to an alpha variant
 * @returns The created enemy runtime, or `null` if capped or invalid
 */
export function spawnEnemy(
  state: WanderersCombatState,
  kind: WanderersEnemySummary["kind"],
  position: WanderersPoint,
  isAlpha = false,
): WanderersEnemyRuntime | null {
  if (state.enemies.length >= WANDERERS_MAX_ENEMIES) {
    return null;
  }
  const base = ENEMY_BASE_STATS[kind];
  if (!base || !isFinitePoint(position)) {
    return null;
  }
  const isBoss = kind === "meadow-boss";
  const multiplier = isAlpha && !isBoss ? 1.5 : 1;
  const maxHealth = Math.round(base.health * multiplier);
  const id = `enemy-${state.roomState.runNonce}-${state.nextEntitySeq}`;
  state.nextEntitySeq += 1;

  const enemy: WanderersEnemyRuntime = {
    airborneHeight: 0,
    airborneVelocity: 0,
    attackCooldownSeconds: 0.4,
    damagedByActorIds: [],
    health: maxHealth,
    id,
    isAlpha: isAlpha === true,
    isBoss,
    kind,
    maxHealth,
    position: clampPointToArena(position),
    statuses: [],
  };
  state.enemies.push(enemy);
  syncCompactRoomState(state);
  return enemy;
}

/**
 * Executes one authenticated, sequenced player command against authoritative state.
 * @param state - Authoritative room state
 * @param authenticatedActorId - Server-verified caller player ID
 * @param command - Untrusted wire command payload
 * @param connectedMemberCount - Connected player count for lab permission checks
 * @returns Execution outcome with optional delta frame
 */
export function executeWanderersCommand(
  state: WanderersCombatState,
  authenticatedActorId: string,
  command: WanderersCombatCommand,
  connectedMemberCount: number,
): WanderersCommandExecutionResult {
  if (!command || typeof command !== "object") {
    return rejectCommand("INVALID_REQUEST", "A combat command is required.");
  }
  if (
    typeof command.actorId === "string" &&
    command.actorId.length > 0 &&
    command.actorId !== authenticatedActorId
  ) {
    return rejectCommand(
      "INVALID_REQUEST",
      "Command actorId does not match authenticated player.",
    );
  }
  if (
    typeof command.seq !== "number" ||
    !Number.isInteger(command.seq) ||
    command.seq < 1
  ) {
    return rejectCommand(
      "INVALID_REQUEST",
      "Command seq must be a positive integer.",
    );
  }

  const actor = state.actors[authenticatedActorId];
  if (!actor) {
    return rejectCommand("INVALID_REQUEST", "Player is not in the run roster.");
  }

  if (command.seq <= actor.lastProcessedSeq) {
    return {
      accepted: true,
      deduplicated: true,
      delta: createEmptyDelta(state),
      persistCheckpoint: false,
    };
  }

  if (state.roomState.phase !== "playing") {
    return rejectCommand(
      "INVALID_REQUEST",
      `Run is not active (phase: ${state.roomState.phase}).`,
    );
  }

  const events: WanderersDomainEvent[] = [];
  const changedActorIds = new Set<string>();
  const changedEnemyIds = new Set<string>();
  const removedEnemyIds = new Set<string>();
  const budgets = createTickBudgets();

  if (actor.status === "downed") {
    actor.lastProcessedSeq = command.seq;
    changedActorIds.add(actor.id);
    pushEvent(state, events, {
      actorId: actor.id,
      castId: `rejected-${actor.id}-${command.seq}`,
      depth: 0,
      kind: "ability-rejected",
      origin: actor.position,
      originEntityKind: "player",
      rejectedReason: "actor-downed",
      tags: ["rejected", "downed"],
      team: "player",
    });
    syncCompactRoomState(state);
    return {
      accepted: false,
      deduplicated: false,
      delta: buildDeltaFrame(
        state,
        changedActorIds,
        changedEnemyIds,
        removedEnemyIds,
        events,
      ),
      persistCheckpoint: false,
      rejectedCode: "INVALID_REQUEST",
      rejectedReason: "Downed players cannot act or self-revive.",
    };
  }

  const allowLab = isLabMutationAllowed(state, connectedMemberCount);
  let persistCheckpoint = false;

  if (!("kind" in command)) {
    const handled = handleMoveCommand(state, actor, command, changedActorIds);
    if (!handled) {
      return rejectCommand("INVALID_REQUEST", "Invalid movement command.");
    }
  } else if (command.kind === "aim") {
    if (!isFinitePoint(command.aim)) {
      return rejectCommand("INVALID_REQUEST", "Invalid aim vector.");
    }
    if (Math.abs(command.aim.x) > 0.01) {
      actor.facing = command.aim.x < 0 ? -1 : 1;
    }
    changedActorIds.add(actor.id);
  } else if (command.kind === "dodge") {
    handleDodgeCommand(
      state,
      actor,
      command.aim,
      command.seq,
      events,
      changedActorIds,
    );
  } else if (command.kind === "equip-recipe") {
    const equipError = handleEquipRecipe(
      actor,
      command.slotIndex,
      command.recipe,
      allowLab,
    );
    if (equipError) {
      return rejectCommand("INVALID_REQUEST", equipError);
    }
    changedActorIds.add(actor.id);
    persistCheckpoint = true;
  } else if (command.kind === "cast-slot") {
    const castResult = handleCastSlotCommand(
      state,
      actor,
      command.slot,
      command.aim,
      command.seq,
      budgets,
      events,
      changedActorIds,
      changedEnemyIds,
      removedEnemyIds,
    );
    if (castResult.error) {
      return rejectCommand("INVALID_REQUEST", castResult.error);
    }
    persistCheckpoint = castResult.important;
  } else if (command.kind === "test-cast") {
    if (!allowLab) {
      return rejectCommand(
        "INVALID_REQUEST",
        "Custom test-cast recipes require solo mode or allowLabMutations === true.",
      );
    }
    const validation = validatePowerRecipeEnvelope(command.recipe);
    if (!validation.ok) {
      return rejectCommand(
        "INVALID_REQUEST",
        `Invalid recipe: ${validation.errors.join("; ")}`,
      );
    }
    const statusError = validateRecipeStatuses(validation.recipe.nodes);
    if (statusError) {
      return rejectCommand("INVALID_REQUEST", statusError);
    }
    const spec = compileClampedRecipe(validation.recipe);
    const castResult = executeCompiledAbility(
      state,
      actor,
      spec,
      "test-cast",
      command.aim,
      command.seq,
      budgets,
      events,
      changedActorIds,
      changedEnemyIds,
      removedEnemyIds,
    );
    persistCheckpoint = castResult.important;
  } else if (command.kind === "revive-step") {
    const reviveResult = handleReviveStep(
      state,
      actor,
      command.dtSeconds,
      events,
      changedActorIds,
    );
    persistCheckpoint = reviveResult.revived;
  } else {
    return rejectCommand("INVALID_REQUEST", "Unknown command kind.");
  }

  actor.lastProcessedSeq = command.seq;
  changedActorIds.add(actor.id);
  const nextPhase = evaluateRunEndState(state);
  syncCompactRoomState(state);

  if (nextPhase === "victory" || nextPhase === "wiped") {
    persistCheckpoint = true;
  }

  return {
    accepted: true,
    deduplicated: false,
    delta: buildDeltaFrame(
      state,
      changedActorIds,
      changedEnemyIds,
      removedEnemyIds,
      events,
    ),
    persistCheckpoint,
  };
}

/**
 * Advances authoritative room simulation by one clamped tick:
 * cooldowns, mana regen, projectile motion/impacts, status ticks, enemy AI,
 * airborne gravity, wipe/victory checks, and periodic recovery snapshots.
 * @param state - Authoritative room state
 * @param rawDtSeconds - Elapsed step duration in seconds
 * @returns Tick delta and optional recovery snapshot metadata
 */
export function stepWanderersTick(
  state: WanderersCombatState,
  rawDtSeconds: number,
): WanderersTickResult {
  if (state.roomState.phase !== "playing") {
    return {
      delta: null,
      emitSnapshot: false,
      persistCheckpoint: false,
      snapshot: null,
    };
  }

  const dt = clamp(
    Number.isFinite(rawDtSeconds) ? rawDtSeconds : WANDERERS_FIXED_TICK_SECONDS,
    0,
    WANDERERS_MAX_DT_SECONDS,
  );
  if (dt <= 0) {
    return {
      delta: null,
      emitSnapshot: false,
      persistCheckpoint: false,
      snapshot: null,
    };
  }

  state.roomState.tick += 1;
  const events: WanderersDomainEvent[] = [];
  const changedActorIds = new Set<string>();
  const changedEnemyIds = new Set<string>();
  const removedEnemyIds = new Set<string>();
  const budgets = createTickBudgets();
  let importantChange = false;

  for (const actor of Object.values(state.actors)) {
    tickActor(actor, dt);
  }

  const projResult = stepProjectiles(
    state,
    dt,
    budgets,
    events,
    changedActorIds,
    changedEnemyIds,
    removedEnemyIds,
  );
  if (projResult.important) {
    importantChange = true;
  }

  const statusResult = stepEnemyStatusesAndGravity(
    state,
    dt,
    events,
    changedEnemyIds,
    removedEnemyIds,
  );
  if (statusResult.important) {
    importantChange = true;
  }

  const aiResult = stepEnemyAi(
    state,
    dt,
    events,
    changedActorIds,
    changedEnemyIds,
  );
  if (aiResult.important) {
    importantChange = true;
  }

  const previousPhase = state.roomState.phase;
  const nextPhase = evaluateRunEndState(state);
  if (nextPhase !== previousPhase) {
    importantChange = true;
  }

  syncCompactRoomState(state);

  const shouldEmitDelta =
    events.length > 0 ||
    changedActorIds.size > 0 ||
    changedEnemyIds.size > 0 ||
    removedEnemyIds.size > 0;

  const isPeriodicSnapshot =
    state.roomState.tick % WANDERERS_PERIODIC_SNAPSHOT_TICKS === 0;
  const emitSnapshot =
    isPeriodicSnapshot || nextPhase === "victory" || nextPhase === "wiped";

  return {
    delta: shouldEmitDelta
      ? buildDeltaFrame(
          state,
          changedActorIds,
          changedEnemyIds,
          removedEnemyIds,
          events,
        )
      : null,
    emitSnapshot,
    persistCheckpoint: importantChange || emitSnapshot,
    snapshot: emitSnapshot ? createCompactSnapshot(state) : null,
  };
}

/**
 * Creates a bounded full recovery snapshot safe to transmit over Socket.IO.
 * @param state - Authoritative room state
 * @returns Compact recovery snapshot with current delta sequence number
 */
export function createCompactSnapshot(
  state: WanderersCombatState,
): WanderersCompactSnapshot {
  syncCompactRoomState(state);
  const roomState = cloneRoomState(state.roomState);
  let snapshot: WanderersCompactSnapshot = {
    roomState,
    seq: state.nextDeltaSeq,
  };
  while (
    measureSerializedBytes(snapshot) >= WANDERERS_MAX_SNAPSHOT_BYTES &&
    roomState.defeatedEnemyIds.length > 0
  ) {
    const dropCount = Math.max(
      1,
      Math.floor(roomState.defeatedEnemyIds.length * 0.25),
    );
    roomState.defeatedEnemyIds.splice(0, dropCount);
    snapshot = {
      roomState,
      seq: state.nextDeltaSeq,
    };
  }
  return snapshot;
}

/**
 * Measures the serialized UTF-8 byte length of a room snapshot or delta frame.
 * @param payload - JSON-safe object to measure
 * @returns Serialized byte size
 */
export function measureSerializedBytes(payload: unknown): number {
  return Buffer.byteLength(JSON.stringify(payload), "utf8");
}

/**
 * Restores all actors to full HP/mana and clears cooldowns (for authorized lab rooms).
 * @param state - Authoritative room state
 */
export function fullRestoreParty(state: WanderersCombatState): void {
  for (const actor of Object.values(state.actors)) {
    actor.health = actor.maxHealth;
    actor.mana = actor.maxMana;
    actor.status = "alive";
    actor.downedReviveProgress = 0;
    actor.cooldowns = {};
  }
  if (state.roomState.phase === "wiped") {
    state.roomState.phase = "playing";
  }
  syncCompactRoomState(state);
}

/**
 * Equips a validated, clamped recipe into a player's ability slot.
 * @param actor - Target actor runtime
 * @param slotIndex - Slot index (0, 1, or 2)
 * @param recipe - Untrusted recipe payload
 * @param allowLab - Whether arbitrary non-preset recipes are allowed
 * @returns Error message when rejected, or `null` on success
 */
export function handleEquipRecipe(
  actor: WanderersActorRuntime,
  slotIndex: 0 | 1 | 2,
  recipe: PowerRecipe,
  allowLab: boolean,
): string | null {
  if (slotIndex !== 0 && slotIndex !== 1 && slotIndex !== 2) {
    return "Invalid ability slot index.";
  }
  const validation = validatePowerRecipeEnvelope(recipe);
  if (!validation.ok) {
    return `Invalid recipe: ${validation.errors.join("; ")}`;
  }
  const statusError = validateRecipeStatuses(validation.recipe.nodes);
  if (statusError) {
    return statusError;
  }
  const preset = SERVER_PRESET_RECIPES_BY_ID.get(validation.recipe.id);
  if (!allowLab && !preset) {
    return "Custom recipes require solo mode or allowLabMutations === true.";
  }
  actor.equippedSlots[slotIndex] = preset ?? validation.recipe;
  return null;
}

/**
 * Synchronizes compact summary mirrors inside `state.roomState`.
 * @param state - Authoritative room state
 */
export function syncCompactRoomState(state: WanderersCombatState): void {
  const members: Record<string, WanderersActorSummary> = {};
  for (const actor of Object.values(state.actors)) {
    members[actor.id] = toActorSummary(actor);
  }
  state.roomState.members = members;
  state.roomState.enemies = state.enemies.map(toEnemySummary);
  state.roomState.bossDefeated = state.bossDefeated;
  state.roomState.nextDeltaSeq = state.nextDeltaSeq;
  state.roomState.nextEntitySeq = state.nextEntitySeq;
  pruneDefeatedEnemyRecords(state);
}

/**
 * Applies a single damage hit and ordered statuses to an enemy, evaluating
 * elemental reactions (including Wet + Shock -> Conduct across independent players)
 * and recording single-kill/assist attribution.
 */
function applyEnemyHitAndStatuses(
  state: WanderersCombatState,
  enemy: WanderersEnemyRuntime,
  attackerId: string,
  baseDamage: number,
  impactStatuses: readonly CompiledImpactStatus[],
  castId: string,
  depth: number,
  budgets: TickBudgets,
  events: WanderersDomainEvent[],
  changedEnemyIds: Set<string>,
  removedEnemyIds: Set<string>,
  parentEventId?: string,
): boolean {
  if (state.defeatedEnemyIdSet.has(enemy.id) || enemy.health <= 0) {
    return false;
  }

  let died = false;
  const critRoll = state.rng();
  const isCrit = depth === 0 && critRoll < 0.1;
  const preHitHp = enemy.health;
  const damage = Math.max(
    1,
    Math.round(
      baseDamage * (isCrit ? 1.5 : 1) * getVulnerableMultiplier(enemy),
    ),
  );

  recordActorDamagedEnemy(state, enemy, attackerId, damage);
  enemy.health = Math.max(0, enemy.health - damage);
  changedEnemyIds.add(enemy.id);

  const damageEvent = pushEvent(state, events, {
    actorId: attackerId,
    castId,
    damage,
    depth,
    isCrit,
    kind: "damage-dealt",
    origin: enemy.position,
    originEntityKind: depth === 0 ? "projectile" : "world",
    parentEventId,
    postHitHp: enemy.health,
    preHitHp,
    tags: isCrit ? ["damage", "crit"] : ["damage"],
    targetId: enemy.id,
    team: "player",
  });

  if (enemy.health <= 0) {
    died = recordEnemyKill(
      state,
      enemy,
      attackerId,
      castId,
      depth,
      events,
      removedEnemyIds,
      damageEvent?.eventId,
    );
    return died;
  }

  for (const statusEntry of impactStatuses) {
    if (enemy.health <= 0 || state.defeatedEnemyIdSet.has(enemy.id)) {
      break;
    }
    const reactionKilled = applyStatusAndEvaluateReaction(
      state,
      enemy,
      attackerId,
      statusEntry,
      castId,
      depth,
      budgets,
      events,
      changedEnemyIds,
      removedEnemyIds,
      damageEvent?.eventId,
    );
    if (reactionKilled) {
      died = true;
      break;
    }
  }

  return died;
}

function applyStatusAndEvaluateReaction(
  state: WanderersCombatState,
  enemy: WanderersEnemyRuntime,
  actorId: string,
  statusEntry: CompiledImpactStatus,
  castId: string,
  depth: number,
  budgets: TickBudgets,
  events: WanderersDomainEvent[],
  changedEnemyIds: Set<string>,
  removedEnemyIds: Set<string>,
  parentEventId?: string,
): boolean {
  if (!isAllowedStatusId(statusEntry.id)) {
    return false;
  }
  const existingStatus = enemy.statuses.find((s) => s.id === statusEntry.id);
  if (
    !existingStatus &&
    enemy.statuses.length >= WANDERERS_MAX_STATUSES_PER_ENEMY
  ) {
    return false;
  }
  const existingWet = enemy.statuses.find((s) => s.id === "wet");
  const existingShock = enemy.statuses.find((s) => s.id === "shock");
  const existingChill = enemy.statuses.find((s) => s.id === "chill");
  const existingBurn = enemy.statuses.find((s) => s.id === "burn");

  recordActorTouchedEnemy(enemy, actorId);
  const appliedEvent = pushEvent(state, events, {
    actorId,
    castId,
    depth,
    kind: "status-applied",
    nodeId: statusEntry.nodeId,
    origin: enemy.position,
    originEntityKind: "player",
    parentEventId,
    statusId: statusEntry.id,
    tags: ["status", statusEntry.id],
    targetId: enemy.id,
    team: "player",
  });

  if (existingStatus) {
    existingStatus.remainingSeconds = Math.max(
      existingStatus.remainingSeconds,
      statusEntry.durationSeconds,
    );
    existingStatus.stacks = Math.min(5, existingStatus.stacks + 1);
    existingStatus.magnitude = Math.max(
      existingStatus.magnitude,
      statusEntry.magnitude,
    );
    existingStatus.appliedBy = actorId;
  } else {
    enemy.statuses.push({
      appliedBy: actorId,
      id: statusEntry.id,
      magnitude: statusEntry.magnitude,
      remainingSeconds: statusEntry.durationSeconds,
      stacks: 1,
    });
  }
  changedEnemyIds.add(enemy.id);

  if (
    (statusEntry.id === "shock" && existingWet) ||
    (statusEntry.id === "wet" && existingShock)
  ) {
    const primerActorId =
      statusEntry.id === "shock"
        ? (existingWet?.appliedBy ?? actorId)
        : (existingShock?.appliedBy ?? actorId);
    removeStatuses(enemy, ["wet", "shock"]);
    return triggerConductReaction(
      state,
      enemy,
      actorId,
      primerActorId,
      castId,
      depth,
      budgets,
      events,
      changedEnemyIds,
      removedEnemyIds,
      appliedEvent?.eventId,
    );
  }

  if (
    (statusEntry.id === "chill" && existingWet) ||
    (statusEntry.id === "wet" && existingChill)
  ) {
    removeStatuses(enemy, ["wet", "chill"]);
    enemy.statuses.push({
      appliedBy: actorId,
      id: "frozen",
      magnitude: 1,
      remainingSeconds: 2.0,
      stacks: 1,
    });
    return triggerBonusReaction(
      state,
      enemy,
      actorId,
      "freeze",
      WANDERERS_FREEZE_BONUS_DAMAGE,
      castId,
      depth,
      events,
      changedEnemyIds,
      removedEnemyIds,
      appliedEvent?.eventId,
    );
  }

  if (
    (statusEntry.id === "burn" && existingWet) ||
    (statusEntry.id === "wet" && existingBurn)
  ) {
    removeStatuses(enemy, ["wet", "burn"]);
    return triggerBonusReaction(
      state,
      enemy,
      actorId,
      "vaporize",
      WANDERERS_VAPORIZE_BONUS_DAMAGE,
      castId,
      depth,
      events,
      changedEnemyIds,
      removedEnemyIds,
      appliedEvent?.eventId,
    );
  }

  if (
    (statusEntry.id === "burn" && existingShock) ||
    (statusEntry.id === "shock" && existingBurn)
  ) {
    removeStatuses(enemy, ["burn", "shock"]);
    return triggerBonusReaction(
      state,
      enemy,
      actorId,
      "overload",
      WANDERERS_OVERLOAD_BONUS_DAMAGE,
      castId,
      depth,
      events,
      changedEnemyIds,
      removedEnemyIds,
      appliedEvent?.eventId,
    );
  }

  return false;
}

function triggerConductReaction(
  state: WanderersCombatState,
  primaryTarget: WanderersEnemyRuntime,
  triggerActorId: string,
  primerActorId: string,
  castId: string,
  depth: number,
  budgets: TickBudgets,
  events: WanderersDomainEvent[],
  changedEnemyIds: Set<string>,
  removedEnemyIds: Set<string>,
  parentEventId?: string,
): boolean {
  if (depth >= WANDERERS_MAX_EFFECT_DEPTH || budgets.conditionalRemaining < 1) {
    pushEvent(state, events, {
      actorId: triggerActorId,
      castId,
      depth,
      kind: "budget-exhausted",
      origin: primaryTarget.position,
      originEntityKind: "world",
      parentEventId,
      reactionId: "conduct",
      tags: ["budget-exhausted", "conduct"],
      targetId: primaryTarget.id,
      team: "player",
    });
    return false;
  }

  budgets.conditionalRemaining -= 1;
  recordActorTouchedEnemy(primaryTarget, primerActorId);
  const triggerCredit = getOrCreateCredit(state, triggerActorId);
  triggerCredit.reactionsTriggered += 1;

  const reactionEvent = pushEvent(state, events, {
    actorId: triggerActorId,
    castId,
    damage: WANDERERS_CONDUCT_BONUS_DAMAGE,
    depth,
    kind: "reaction-triggered",
    origin: primaryTarget.position,
    originEntityKind: "world",
    parentEventId,
    reactionId: "conduct",
    tags: ["reaction", "conduct", `primer:${primerActorId}`],
    targetId: primaryTarget.id,
    team: "player",
  });

  const preHitHp = primaryTarget.health;
  recordActorDamagedEnemy(
    state,
    primaryTarget,
    triggerActorId,
    WANDERERS_CONDUCT_BONUS_DAMAGE,
  );
  primaryTarget.health = Math.max(
    0,
    primaryTarget.health - WANDERERS_CONDUCT_BONUS_DAMAGE,
  );
  changedEnemyIds.add(primaryTarget.id);

  let anyKilled = false;
  if (primaryTarget.health <= 0) {
    anyKilled =
      recordEnemyKill(
        state,
        primaryTarget,
        triggerActorId,
        castId,
        depth,
        events,
        removedEnemyIds,
        reactionEvent?.eventId,
      ) || anyKilled;
  } else {
    pushEvent(state, events, {
      actorId: triggerActorId,
      castId,
      damage: WANDERERS_CONDUCT_BONUS_DAMAGE,
      depth: depth + 1,
      kind: "damage-dealt",
      origin: primaryTarget.position,
      originEntityKind: "world",
      parentEventId: reactionEvent?.eventId,
      postHitHp: primaryTarget.health,
      preHitHp,
      reactionId: "conduct",
      tags: ["damage", "conduct"],
      targetId: primaryTarget.id,
      team: "player",
    });
  }

  const secondaryDamage = Math.max(
    1,
    Math.round(
      WANDERERS_CONDUCT_BONUS_DAMAGE * WANDERERS_CONDUCT_SECONDARY_DAMAGE_RATIO,
    ),
  );
  const candidates = [...state.enemies].filter(
    (other) =>
      other.id !== primaryTarget.id &&
      other.health > 0 &&
      !state.defeatedEnemyIdSet.has(other.id) &&
      other.statuses.some((s) => s.id === "wet") &&
      distance(other.position, primaryTarget.position) <=
        WANDERERS_CONDUCT_JUMP_RADIUS,
  );

  for (const secondary of candidates) {
    if (budgets.payloadRemaining < 1) {
      pushEvent(state, events, {
        actorId: triggerActorId,
        castId,
        depth: depth + 1,
        kind: "budget-exhausted",
        origin: secondary.position,
        originEntityKind: "world",
        parentEventId: reactionEvent?.eventId,
        reactionId: "conduct",
        tags: ["budget-exhausted", "conduct-jump"],
        targetId: secondary.id,
        team: "player",
      });
      break;
    }
    budgets.payloadRemaining -= 1;
    const wetPrimer =
      secondary.statuses.find((s) => s.id === "wet")?.appliedBy ??
      primerActorId;
    recordActorTouchedEnemy(secondary, wetPrimer);
    removeStatuses(secondary, ["wet"]);
    const secPreHp = secondary.health;
    recordActorDamagedEnemy(state, secondary, triggerActorId, secondaryDamage);
    secondary.health = Math.max(0, secondary.health - secondaryDamage);
    changedEnemyIds.add(secondary.id);

    pushEvent(state, events, {
      actorId: triggerActorId,
      castId,
      damage: secondaryDamage,
      depth: depth + 1,
      kind: "damage-dealt",
      origin: secondary.position,
      originEntityKind: "world",
      parentEventId: reactionEvent?.eventId,
      postHitHp: secondary.health,
      preHitHp: secPreHp,
      reactionId: "conduct",
      tags: ["damage", "conduct-jump"],
      targetId: secondary.id,
      team: "player",
    });

    if (secondary.health <= 0) {
      anyKilled =
        recordEnemyKill(
          state,
          secondary,
          triggerActorId,
          castId,
          depth + 1,
          events,
          removedEnemyIds,
          reactionEvent?.eventId,
        ) || anyKilled;
    }
  }

  return anyKilled;
}

function triggerBonusReaction(
  state: WanderersCombatState,
  enemy: WanderersEnemyRuntime,
  actorId: string,
  reactionId: string,
  bonusDamage: number,
  castId: string,
  depth: number,
  events: WanderersDomainEvent[],
  changedEnemyIds: Set<string>,
  removedEnemyIds: Set<string>,
  parentEventId?: string,
): boolean {
  const credit = getOrCreateCredit(state, actorId);
  credit.reactionsTriggered += 1;

  const reactionEvent = pushEvent(state, events, {
    actorId,
    castId,
    damage: bonusDamage,
    depth,
    kind: "reaction-triggered",
    origin: enemy.position,
    originEntityKind: "world",
    parentEventId,
    reactionId,
    tags: ["reaction", reactionId],
    targetId: enemy.id,
    team: "player",
  });

  recordActorDamagedEnemy(state, enemy, actorId, bonusDamage);
  enemy.health = Math.max(0, enemy.health - bonusDamage);
  changedEnemyIds.add(enemy.id);

  if (enemy.health <= 0) {
    return recordEnemyKill(
      state,
      enemy,
      actorId,
      castId,
      depth,
      events,
      removedEnemyIds,
      reactionEvent?.eventId,
    );
  }
  return false;
}

function recordEnemyKill(
  state: WanderersCombatState,
  enemy: WanderersEnemyRuntime,
  killerActorId: string,
  castId: string,
  depth: number,
  events: WanderersDomainEvent[],
  removedEnemyIds: Set<string>,
  parentEventId?: string,
): boolean {
  if (state.defeatedEnemyIdSet.has(enemy.id)) {
    return false;
  }

  state.defeatedEnemyIdSet.add(enemy.id);
  state.roomState.defeatedEnemyIds.push(enemy.id);
  if (enemy.isBoss) {
    state.bossDefeated = true;
  }
  removedEnemyIds.add(enemy.id);
  state.enemies = state.enemies.filter(
    (candidate) => candidate.id !== enemy.id,
  );

  const assistActorIds = enemy.damagedByActorIds.filter(
    (id) => id !== killerActorId && id !== "unknown",
  );
  state.credits.enemyKillRecord[enemy.id] = {
    assistActorIds,
    isBoss: enemy.isBoss,
    killerActorId,
    tick: state.roomState.tick,
  };
  pruneDefeatedEnemyRecords(state);

  getOrCreateCredit(state, killerActorId).kills += 1;
  for (const assistId of assistActorIds) {
    getOrCreateCredit(state, assistId).assists += 1;
  }

  pushEvent(state, events, {
    actorId: killerActorId,
    castId,
    depth,
    kind: "enemy-killed",
    origin: enemy.position,
    originEntityKind: "enemy",
    parentEventId,
    tags: ["kill", ...assistActorIds.map((id) => `assist:${id}`)],
    targetId: enemy.id,
    team: "player",
  });

  return true;
}

function handleMoveCommand(
  state: WanderersCombatState,
  actor: WanderersActorRuntime,
  command: Extract<WanderersCombatCommand, { moveInput: WanderersPoint }>,
  changedActorIds: Set<string>,
): boolean {
  if (!isFinitePoint(command.moveInput)) {
    return false;
  }
  const len = Math.hypot(command.moveInput.x, command.moveInput.y);
  if (len <= 0.0001) {
    return true;
  }
  const scale = Math.min(1, len);
  const nx = command.moveInput.x / len;
  const ny = command.moveInput.y / len;
  ensureActorTickBudget(actor, state.roomState.tick);
  const remaining = Math.max(
    0,
    WANDERERS_FIXED_TICK_SECONDS - actor.consumedMoveSecondsInTick,
  );
  if (remaining <= 0) {
    return state.roomState.phase === "playing";
  }
  const dt = Math.min(WANDERERS_FIXED_TICK_SECONDS, remaining);
  actor.consumedMoveSecondsInTick += dt;
  const speed =
    PLAYER_MOVE_SPEED * (command.walkSlow === true ? WALK_SLOW_FACTOR : 1);
  actor.position = clampPointToRunBounds(
    {
      x: actor.position.x + nx * scale * speed * dt,
      y: actor.position.y + ny * scale * speed * dt,
    },
    state.roomState.mode,
  );
  if (Math.abs(nx) > 0.01) {
    actor.facing = nx < 0 ? -1 : 1;
  }
  changedActorIds.add(actor.id);
  return state.roomState.phase === "playing";
}

function handleDodgeCommand(
  state: WanderersCombatState,
  actor: WanderersActorRuntime,
  aim: WanderersPoint,
  seq: number,
  events: WanderersDomainEvent[],
  changedActorIds: Set<string>,
): void {
  const remainingCd = actor.cooldowns.dodge ?? 0;
  if (remainingCd > 0 || actor.mana < DODGE_MANA_COST) {
    pushEvent(state, events, {
      actorId: actor.id,
      castId: `dodge-${actor.id}-${seq}`,
      depth: 0,
      kind: "ability-rejected",
      origin: actor.position,
      originEntityKind: "player",
      rejectedReason: remainingCd > 0 ? "cooldown" : "insufficient-mana",
      tags: ["rejected", "dodge"],
      team: "player",
    });
    return;
  }

  const dir = isFinitePoint(aim)
    ? normalizePoint(aim)
    : { x: actor.facing, y: 0 };
  actor.mana -= DODGE_MANA_COST;
  actor.cooldowns.dodge = DODGE_COOLDOWN_SECONDS;
  actor.dodgeInvulnSeconds = DODGE_INVULN_SECONDS;
  actor.position = clampPointToRunBounds(
    {
      x: actor.position.x + dir.x * DODGE_DISTANCE,
      y: actor.position.y + dir.y * DODGE_DISTANCE,
    },
    state.roomState.mode,
  );
  if (Math.abs(dir.x) > 0.01) {
    actor.facing = dir.x < 0 ? -1 : 1;
  }
  changedActorIds.add(actor.id);

  pushEvent(state, events, {
    actorId: actor.id,
    aim: dir,
    castId: `dodge-${actor.id}-${seq}`,
    depth: 0,
    kind: "movement-executed",
    origin: actor.position,
    originEntityKind: "player",
    tags: ["dodge"],
    team: "player",
  });
}

function handleCastSlotCommand(
  state: WanderersCombatState,
  actor: WanderersActorRuntime,
  slot: 0 | 1 | 2 | "basic-melee" | "basic-ranged" | "ink-nova",
  aim: WanderersPoint,
  seq: number,
  budgets: TickBudgets,
  events: WanderersDomainEvent[],
  changedActorIds: Set<string>,
  changedEnemyIds: Set<string>,
  removedEnemyIds: Set<string>,
): { error?: string; important: boolean } {
  if (slot === "basic-melee") {
    return executeCompiledAbility(
      state,
      actor,
      {
        cooldownSeconds: BASIC_MELEE_COOLDOWN,
        count: 1,
        damage: BASIC_MELEE_DAMAGE,
        delivery: "melee",
        homing: false,
        impactStatuses: [],
        manaCost: 0,
        pierce: 0,
        radius: 1.2,
        range: BASIC_MELEE_RANGE,
        spreadRad: 0,
      },
      "basic-melee",
      aim,
      seq,
      budgets,
      events,
      changedActorIds,
      changedEnemyIds,
      removedEnemyIds,
    );
  }
  if (slot === "basic-ranged") {
    return executeCompiledAbility(
      state,
      actor,
      {
        cooldownSeconds: BASIC_RANGED_COOLDOWN,
        count: 1,
        damage: BASIC_RANGED_DAMAGE,
        delivery: "projectile",
        homing: false,
        impactStatuses: [],
        manaCost: BASIC_RANGED_MANA_COST,
        pierce: 0,
        radius: DEFAULT_PROJECTILE_RADIUS,
        range: BASIC_RANGED_RANGE,
        spreadRad: 0,
      },
      "basic-ranged",
      aim,
      seq,
      budgets,
      events,
      changedActorIds,
      changedEnemyIds,
      removedEnemyIds,
    );
  }
  if (slot === "ink-nova") {
    return executeCompiledAbility(
      state,
      actor,
      {
        cooldownSeconds: INK_NOVA_COOLDOWN,
        count: 1,
        damage: INK_NOVA_DAMAGE,
        delivery: "area",
        homing: false,
        impactStatuses: [
          {
            durationSeconds: 4,
            id: "wet",
            magnitude: 1,
            nodeId: "ink-nova-wet",
          },
        ],
        manaCost: INK_NOVA_MANA_COST,
        pierce: 0,
        radius: INK_NOVA_RADIUS,
        range: INK_NOVA_RADIUS,
        spreadRad: 0,
      },
      "ink-nova",
      aim,
      seq,
      budgets,
      events,
      changedActorIds,
      changedEnemyIds,
      removedEnemyIds,
    );
  }
  if (slot === 0 || slot === 1 || slot === 2) {
    const recipe = actor.equippedSlots[slot] ?? DEFAULT_SLOT_RECIPES[slot];
    const spec = compileClampedRecipe(recipe);
    return executeCompiledAbility(
      state,
      actor,
      spec,
      `slot-${slot}`,
      aim,
      seq,
      budgets,
      events,
      changedActorIds,
      changedEnemyIds,
      removedEnemyIds,
    );
  }
  return { error: "Invalid cast slot.", important: false };
}

function executeCompiledAbility(
  state: WanderersCombatState,
  actor: WanderersActorRuntime,
  spec: CompiledRecipeSpec,
  cooldownKey: string,
  rawAim: WanderersPoint,
  seq: number,
  budgets: TickBudgets,
  events: WanderersDomainEvent[],
  changedActorIds: Set<string>,
  changedEnemyIds: Set<string>,
  removedEnemyIds: Set<string>,
): { error?: string; important: boolean } {
  const castId = `cast-${actor.id}-${seq}`;
  const remainingCd = actor.cooldowns[cooldownKey] ?? 0;
  if (remainingCd > 0) {
    pushEvent(state, events, {
      actorId: actor.id,
      castId,
      depth: 0,
      kind: "ability-rejected",
      origin: actor.position,
      originEntityKind: "player",
      rejectedReason: "cooldown",
      tags: ["rejected", "cooldown"],
      team: "player",
    });
    return { important: false };
  }
  if (actor.mana < spec.manaCost) {
    pushEvent(state, events, {
      actorId: actor.id,
      castId,
      depth: 0,
      kind: "ability-rejected",
      origin: actor.position,
      originEntityKind: "player",
      rejectedReason: "insufficient-mana",
      tags: ["rejected", "mana"],
      team: "player",
    });
    return { important: false };
  }

  const dir = isFinitePoint(rawAim)
    ? normalizePoint(rawAim)
    : { x: actor.facing, y: 0 };
  if (Math.abs(dir.x) > 0.01) {
    actor.facing = dir.x < 0 ? -1 : 1;
  }
  actor.mana -= spec.manaCost;
  actor.cooldowns[cooldownKey] = spec.cooldownSeconds;
  changedActorIds.add(actor.id);

  const castEvent = pushEvent(state, events, {
    actorId: actor.id,
    aim: dir,
    castId,
    depth: 0,
    kind: "ability-cast",
    origin: actor.position,
    originEntityKind: "player",
    tags: ["cast", spec.delivery, cooldownKey],
    team: "player",
  });

  let important = false;
  if (spec.delivery === "melee" || spec.delivery === "area") {
    const reach = spec.delivery === "area" ? spec.radius : spec.range;
    const targets = [...state.enemies].filter(
      (enemy) =>
        enemy.health > 0 &&
        !state.defeatedEnemyIdSet.has(enemy.id) &&
        distance(enemy.position, actor.position) <= reach + spec.radius * 0.5,
    );
    for (const enemy of targets) {
      if (
        applyEnemyHitAndStatuses(
          state,
          enemy,
          actor.id,
          spec.damage,
          spec.impactStatuses,
          castId,
          0,
          budgets,
          events,
          changedEnemyIds,
          removedEnemyIds,
          castEvent?.eventId,
        )
      ) {
        important = true;
      }
    }
    return { important };
  }

  const baseAngle = Math.atan2(dir.y, dir.x);
  for (let i = 0; i < spec.count; i += 1) {
    if (state.projectiles.length >= WANDERERS_MAX_PROJECTILES) {
      pushEvent(state, events, {
        actorId: actor.id,
        castId,
        depth: 0,
        kind: "budget-exhausted",
        origin: actor.position,
        originEntityKind: "player",
        parentEventId: castEvent?.eventId,
        tags: ["budget-exhausted", "projectiles"],
        team: "player",
      });
      break;
    }
    const offsetAngle =
      spec.count <= 1
        ? 0
        : -spec.spreadRad * 0.5 + (spec.spreadRad * i) / (spec.count - 1);
    const angle = baseAngle + offsetAngle;
    const vx = Math.cos(angle) * DEFAULT_PROJECTILE_SPEED;
    const vy = Math.sin(angle) * DEFAULT_PROJECTILE_SPEED;
    const projectile: WanderersProjectileRuntime = {
      castId,
      damage: spec.damage,
      hitEnemyIds: [],
      homing: spec.homing,
      id: `proj-${state.roomState.runNonce}-${state.nextEntitySeq}`,
      impactStatuses: spec.impactStatuses,
      ownerId: actor.id,
      pierceRemaining: spec.pierce,
      position: { x: actor.position.x, y: actor.position.y },
      radius: spec.radius,
      remainingDistance: spec.range,
      velocity: { x: vx, y: vy },
    };
    state.nextEntitySeq += 1;
    state.projectiles.push(projectile);
    pushEvent(state, events, {
      actorId: actor.id,
      aim: { x: Math.cos(angle), y: Math.sin(angle) },
      castId,
      depth: 0,
      kind: "projectile-spawned",
      origin: projectile.position,
      originEntityKind: "projectile",
      parentEventId: castEvent?.eventId,
      tags: ["projectile"],
      team: "player",
    });
  }

  return { important };
}

function handleReviveStep(
  state: WanderersCombatState,
  reviver: WanderersActorRuntime,
  rawDtSeconds: number,
  events: WanderersDomainEvent[],
  changedActorIds: Set<string>,
): { revived: boolean } {
  ensureActorTickBudget(reviver, state.roomState.tick);
  const remaining = Math.max(
    0,
    WANDERERS_FIXED_TICK_SECONDS - reviver.consumedReviveSecondsInTick,
  );
  const requestedDt = clamp(
    Number.isFinite(rawDtSeconds) ? rawDtSeconds : WANDERERS_FIXED_TICK_SECONDS,
    0,
    WANDERERS_MAX_DT_SECONDS,
  );
  const dt = Math.min(requestedDt, remaining);
  const target = Object.values(state.actors).find(
    (candidate) =>
      candidate.id !== reviver.id &&
      candidate.status === "downed" &&
      distance(candidate.position, reviver.position) <= WANDERERS_REVIVE_RADIUS,
  );
  if (!target || dt <= 0) {
    return { revived: false };
  }

  reviver.consumedReviveSecondsInTick += dt;
  target.downedReviveProgress = clamp(
    target.downedReviveProgress + dt / WANDERERS_REVIVE_SECONDS,
    0,
    1,
  );
  changedActorIds.add(target.id);

  if (target.downedReviveProgress < 1) {
    return { revived: false };
  }

  target.status = "alive";
  target.health = Math.max(1, Math.round(target.maxHealth * 0.5));
  target.downedReviveProgress = 0;

  pushEvent(state, events, {
    actorId: reviver.id,
    amount: target.health,
    castId: `revive-${reviver.id}-${state.roomState.tick}`,
    depth: 0,
    kind: "actor-revived",
    origin: target.position,
    originEntityKind: "player",
    tags: ["revive"],
    targetId: target.id,
    team: "player",
  });
  return { revived: true };
}

function stepProjectiles(
  state: WanderersCombatState,
  dt: number,
  budgets: TickBudgets,
  events: WanderersDomainEvent[],
  changedActorIds: Set<string>,
  changedEnemyIds: Set<string>,
  removedEnemyIds: Set<string>,
): { important: boolean } {
  let important = false;
  const surviving: WanderersProjectileRuntime[] = [];

  for (const projectile of state.projectiles) {
    if (projectile.homing && state.enemies.length > 0) {
      const target = findNearestLivingEnemy(state, projectile.position);
      if (target) {
        const dir = normalizePoint({
          x: target.position.x - projectile.position.x,
          y: target.position.y - projectile.position.y,
        });
        const speed =
          Math.hypot(projectile.velocity.x, projectile.velocity.y) ||
          DEFAULT_PROJECTILE_SPEED;
        projectile.velocity.x = dir.x * speed;
        projectile.velocity.y = dir.y * speed;
      }
    }

    const startX = projectile.position.x;
    const startY = projectile.position.y;
    const stepX = projectile.velocity.x * dt;
    const stepY = projectile.velocity.y * dt;
    projectile.position = {
      x: startX + stepX,
      y: startY + stepY,
    };
    projectile.remainingDistance -= Math.hypot(stepX, stepY);

    let consumed = false;
    for (const enemy of [...state.enemies]) {
      if (
        enemy.health <= 0 ||
        state.defeatedEnemyIdSet.has(enemy.id) ||
        projectile.hitEnemyIds.includes(enemy.id)
      ) {
        continue;
      }
      const segDist = pointToSegmentDistance(
        enemy.position,
        { x: startX, y: startY },
        projectile.position,
      );
      if (segDist <= projectile.radius + 0.65) {
        projectile.hitEnemyIds.push(enemy.id);
        pushEvent(state, events, {
          actorId: projectile.ownerId,
          castId: projectile.castId,
          depth: 0,
          kind: "projectile-impact",
          origin: enemy.position,
          originEntityKind: "projectile",
          tags: ["impact"],
          targetId: enemy.id,
          team: "player",
        });
        const killed = applyEnemyHitAndStatuses(
          state,
          enemy,
          projectile.ownerId,
          projectile.damage,
          projectile.impactStatuses,
          projectile.castId,
          0,
          budgets,
          events,
          changedEnemyIds,
          removedEnemyIds,
        );
        if (killed) {
          important = true;
        }
        changedActorIds.add(projectile.ownerId);
        if (projectile.pierceRemaining > 0) {
          projectile.pierceRemaining -= 1;
        } else {
          consumed = true;
          break;
        }
      }
    }

    if (consumed) {
      continue;
    }

    if (
      projectile.remainingDistance <= 0 ||
      isOutOfArena(projectile.position)
    ) {
      pushEvent(state, events, {
        actorId: projectile.ownerId,
        castId: projectile.castId,
        depth: 0,
        kind: "projectile-expired",
        origin: projectile.position,
        originEntityKind: "projectile",
        tags: ["expire"],
        team: "player",
      });
      continue;
    }

    surviving.push(projectile);
  }

  state.projectiles = surviving;
  return { important };
}

function stepEnemyStatusesAndGravity(
  state: WanderersCombatState,
  dt: number,
  events: WanderersDomainEvent[],
  changedEnemyIds: Set<string>,
  removedEnemyIds: Set<string>,
): { important: boolean } {
  let important = false;
  for (const enemy of [...state.enemies]) {
    if (enemy.health <= 0 || state.defeatedEnemyIdSet.has(enemy.id)) {
      continue;
    }
    if (enemy.airborneHeight > 0 || enemy.airborneVelocity !== 0) {
      enemy.airborneVelocity -= 18 * dt;
      enemy.airborneHeight += enemy.airborneVelocity * dt;
      if (enemy.airborneHeight <= 0) {
        enemy.airborneHeight = 0;
        enemy.airborneVelocity = 0;
      }
      changedEnemyIds.add(enemy.id);
    }

    const nextStatuses: WanderersEnemyStatusRuntime[] = [];
    for (const status of enemy.statuses) {
      status.remainingSeconds -= dt;
      if (status.id === "burn" || status.id === "poison") {
        const dotDamage = Math.max(
          1,
          Math.round(status.magnitude * 0.4 * status.stacks * dt),
        );
        enemy.health = Math.max(0, enemy.health - dotDamage);
        recordActorDamagedEnemy(state, enemy, status.appliedBy, dotDamage);
        changedEnemyIds.add(enemy.id);
        if (enemy.health <= 0) {
          important =
            recordEnemyKill(
              state,
              enemy,
              status.appliedBy,
              `dot-${enemy.id}-${state.roomState.tick}`,
              0,
              events,
              removedEnemyIds,
            ) || important;
          break;
        }
      }
      if (status.remainingSeconds > 0) {
        nextStatuses.push(status);
      } else {
        pushEvent(state, events, {
          actorId: status.appliedBy,
          castId: `status-expire-${enemy.id}-${state.roomState.tick}`,
          depth: 0,
          kind: "status-expired",
          origin: enemy.position,
          originEntityKind: "enemy",
          statusId: status.id,
          tags: ["status-expired", status.id],
          targetId: enemy.id,
          team: "neutral",
        });
        changedEnemyIds.add(enemy.id);
      }
    }
    enemy.statuses = nextStatuses;
  }
  return { important };
}

function stepEnemyAi(
  state: WanderersCombatState,
  dt: number,
  events: WanderersDomainEvent[],
  changedActorIds: Set<string>,
  changedEnemyIds: Set<string>,
): { important: boolean } {
  let important = false;
  const livingActors = Object.values(state.actors).filter(
    (actor) => actor.status === "alive",
  );
  if (livingActors.length === 0) {
    return { important };
  }

  for (const enemy of state.enemies) {
    if (enemy.attackCooldownSeconds > 0) {
      enemy.attackCooldownSeconds = Math.max(
        0,
        enemy.attackCooldownSeconds - dt,
      );
    }
    if (enemy.statuses.some((s) => s.id === "frozen" || s.id === "stun")) {
      continue;
    }

    const target = findNearestLivingActor(livingActors, enemy.position);
    if (!target) {
      continue;
    }
    const dist = distance(enemy.position, target.position);
    if (dist > ENEMY_AGGRO_RANGE) {
      continue;
    }

    const base = ENEMY_BASE_STATS[enemy.kind];
    if (dist > ENEMY_ATTACK_RANGE) {
      const slowFactor = enemy.statuses.some((s) => s.id === "chill") ? 0.6 : 1;
      const dir = normalizePoint({
        x: target.position.x - enemy.position.x,
        y: target.position.y - enemy.position.y,
      });
      const nextPosition = clampPointToArena({
        x: enemy.position.x + dir.x * base.speed * slowFactor * dt,
        y: enemy.position.y + dir.y * base.speed * slowFactor * dt,
      });
      if (
        nextPosition.x !== enemy.position.x ||
        nextPosition.y !== enemy.position.y
      ) {
        enemy.position = nextPosition;
        changedEnemyIds.add(enemy.id);
      }
      continue;
    }

    if (enemy.attackCooldownSeconds > 0) {
      continue;
    }

    enemy.attackCooldownSeconds = ENEMY_ATTACK_COOLDOWN_SECONDS;
    if (target.dodgeInvulnSeconds > 0) {
      continue;
    }

    const preHitHp = target.health;
    target.health = Math.max(0, target.health - base.damage);
    changedActorIds.add(target.id);

    pushEvent(state, events, {
      actorId: enemy.id,
      castId: `enemy-atk-${enemy.id}-${state.roomState.tick}`,
      damage: base.damage,
      depth: 0,
      kind: "damage-dealt",
      origin: target.position,
      originEntityKind: "enemy",
      postHitHp: target.health,
      preHitHp,
      tags: ["enemy-attack"],
      targetId: target.id,
      team: "enemy",
    });

    if (target.health <= 0 && target.status !== "downed") {
      target.status = "downed";
      target.downedReviveProgress = 0;
      important = true;
      pushEvent(state, events, {
        actorId: enemy.id,
        castId: `downed-${target.id}-${state.roomState.tick}`,
        depth: 0,
        kind: "actor-downed",
        origin: target.position,
        originEntityKind: "enemy",
        tags: ["downed"],
        targetId: target.id,
        team: "enemy",
      });
    }
  }
  return { important };
}

function tickActor(actor: WanderersActorRuntime, dt: number): void {
  if (actor.dodgeInvulnSeconds > 0) {
    actor.dodgeInvulnSeconds = Math.max(0, actor.dodgeInvulnSeconds - dt);
  }
  for (const [key, remaining] of Object.entries(actor.cooldowns)) {
    const next = remaining - dt;
    if (next <= 0) {
      delete actor.cooldowns[key];
    } else {
      actor.cooldowns[key] = next;
    }
  }
  if (actor.status === "alive" && actor.mana < actor.maxMana) {
    actor.mana = Math.min(
      actor.maxMana,
      actor.mana + MANA_REGEN_PER_SECOND * dt,
    );
  }
}

function evaluateRunEndState(
  state: WanderersCombatState,
): WanderersServerRoomState["phase"] {
  if (state.roomState.phase !== "playing") {
    return state.roomState.phase;
  }
  const actorList = Object.values(state.actors);
  if (actorList.length > 0 && actorList.every((a) => a.status === "downed")) {
    state.roomState.phase = "wiped";
    return state.roomState.phase;
  }
  const hasLivingBoss = state.enemies.some((e) => e.isBoss && e.health > 0);
  const bossDefeated =
    state.bossDefeated ||
    Object.values(state.credits.enemyKillRecord).some(
      (record) => record.isBoss,
    );
  if (!hasLivingBoss && bossDefeated) {
    state.bossDefeated = true;
    state.roomState.phase = "victory";
  }
  return state.roomState.phase;
}

function spawnSeededEncounter(state: WanderersCombatState): void {
  const jitter = () => (state.rng() - 0.5) * 4;
  spawnEnemy(state, "slime", { x: 4 + jitter(), y: 2 + jitter() }, false);
  spawnEnemy(state, "slime", { x: 6 + jitter(), y: -2 + jitter() }, true);
  spawnEnemy(state, "sprite", { x: -4 + jitter(), y: 4 + jitter() }, false);
  spawnEnemy(state, "meadow-boss", { x: 10, y: 0 }, false);
}

function compileClampedRecipe(recipe: PowerRecipe): CompiledRecipeSpec {
  const impactStatuses: CompiledImpactStatus[] = [];
  let homing = false;
  let pierce = 0;
  let count = clamp(
    Math.round(recipe.geometry.count || 1),
    1,
    MAX_RECIPE_PROJECTILE_COUNT,
  );
  let spreadRad = clamp(
    recipe.geometry.spreadRad ?? 0.42,
    0,
    MAX_RECIPE_SPREAD_RAD,
  );

  const visitNodes = (nodes: readonly PowerEffectNode[]) => {
    for (const node of nodes) {
      if (node.featureId === "ranged-preset:coneTriple") {
        count = Math.max(count, 3);
        spreadRad = Math.max(spreadRad, 0.42);
      } else if (node.featureId === "ranged-preset:homing") {
        homing = true;
      } else if (node.featureId === "ranged-preset:pierce") {
        pierce = Math.min(2, pierce + 1);
      } else if (node.featureId.startsWith(STATUS_FEATURE_PREFIX)) {
        const statusId = node.featureId.slice(STATUS_FEATURE_PREFIX.length);
        if (
          isAllowedStatusId(statusId) &&
          impactStatuses.length < WANDERERS_MAX_IMPACT_STATUSES_PER_RECIPE
        ) {
          const durationParam =
            typeof node.params.durationSeconds === "number"
              ? node.params.durationSeconds
              : node.duration?.kind === "seconds"
                ? node.duration.seconds
                : DEFAULT_STATUS_DURATION_SECONDS;
          const magnitudeParam =
            typeof node.params.magnitude === "number"
              ? node.params.magnitude
              : 1;
          impactStatuses.push({
            durationSeconds: clamp(
              durationParam,
              0.25,
              MAX_RECIPE_STATUS_DURATION_SECONDS,
            ),
            id: statusId,
            magnitude: clamp(magnitudeParam, 0, MAX_RECIPE_STATUS_MAGNITUDE),
            nodeId: node.nodeId,
          });
        }
      }
      if (Array.isArray(node.children) && node.children.length > 0) {
        visitNodes(node.children);
      }
    }
  };
  visitNodes(recipe.nodes);

  const delivery: CompiledRecipeSpec["delivery"] =
    recipe.delivery === "melee"
      ? "melee"
      : recipe.delivery === "area" || recipe.delivery === "aura"
        ? "area"
        : "projectile";

  return {
    cooldownSeconds: clamp(recipe.costs.cooldownSeconds, 0.1, 30),
    count: Math.min(count, MAX_RECIPE_PROJECTILE_COUNT),
    damage: clamp(
      delivery === "melee" ? BASIC_MELEE_DAMAGE : BASIC_RANGED_DAMAGE,
      1,
      MAX_RECIPE_DAMAGE,
    ),
    delivery,
    homing,
    impactStatuses,
    manaCost: clamp(recipe.costs.manaCost, 0, 100),
    pierce,
    radius: clamp(
      recipe.geometry.radius || DEFAULT_PROJECTILE_RADIUS,
      0.2,
      MAX_RECIPE_RADIUS,
    ),
    range: clamp(
      recipe.geometry.range || BASIC_RANGED_RANGE,
      1,
      MAX_RECIPE_RANGE,
    ),
    spreadRad,
  };
}

function createActorRuntime(
  id: string,
  name: string,
  position: WanderersPoint,
): WanderersActorRuntime {
  return {
    connected: true,
    consumedMoveSecondsInTick: 0,
    consumedReviveSecondsInTick: 0,
    cooldowns: {},
    dodgeInvulnSeconds: 0,
    downedReviveProgress: 0,
    equippedSlots: { ...DEFAULT_SLOT_RECIPES },
    facing: 1,
    health: PLAYER_BASE_HEALTH,
    id,
    lastBudgetTick: -1,
    lastProcessedSeq: 0,
    level: 1,
    mana: PLAYER_BASE_MANA,
    maxHealth: PLAYER_BASE_HEALTH,
    maxMana: PLAYER_BASE_MANA,
    name,
    position: { ...position },
    status: "alive",
  };
}

function toActorSummary(actor: WanderersActorRuntime): WanderersActorSummary {
  return {
    downedReviveProgress: roundNumber(actor.downedReviveProgress, 3),
    facing: actor.facing,
    health: Math.round(actor.health),
    id: actor.id,
    lastProcessedSeq: actor.lastProcessedSeq,
    level: actor.level,
    mana: Math.round(actor.mana),
    maxHealth: actor.maxHealth,
    maxMana: actor.maxMana,
    name: actor.name,
    position: {
      x: roundNumber(actor.position.x, 2),
      y: roundNumber(actor.position.y, 2),
    },
    status: actor.status,
  };
}

function toEnemySummary(enemy: WanderersEnemyRuntime): WanderersEnemySummary {
  return {
    airborneHeight: roundNumber(enemy.airborneHeight, 2),
    health: Math.round(enemy.health),
    id: enemy.id,
    isAlpha: enemy.isAlpha,
    isBoss: enemy.isBoss,
    kind: enemy.kind,
    maxHealth: enemy.maxHealth,
    position: {
      x: roundNumber(enemy.position.x, 2),
      y: roundNumber(enemy.position.y, 2),
    },
    statuses: enemy.statuses.map((status) => ({
      id: status.id,
      remainingSeconds: roundNumber(status.remainingSeconds, 2),
      stacks: status.stacks,
    })),
  };
}

function createEmptyDelta(state: WanderersCombatState): WanderersDeltaFrame {
  const seq = state.nextDeltaSeq;
  state.nextDeltaSeq += 1;
  return {
    changedActors: [],
    changedEnemies: [],
    events: [],
    removedEnemyIds: [],
    runId: state.roomState.runId ?? "",
    seq,
    tick: state.roomState.tick,
  };
}

function buildDeltaFrame(
  state: WanderersCombatState,
  changedActorIds: Set<string>,
  changedEnemyIds: Set<string>,
  removedEnemyIds: Set<string>,
  events: WanderersDomainEvent[],
): WanderersDeltaFrame {
  const seq = state.nextDeltaSeq;
  state.nextDeltaSeq += 1;
  const changedActors: WanderersActorSummary[] = [];
  for (const id of changedActorIds) {
    const actor = state.actors[id];
    if (actor) {
      changedActors.push(toActorSummary(actor));
    }
  }
  const changedEnemies: WanderersEnemySummary[] = [];
  for (const id of changedEnemyIds) {
    if (removedEnemyIds.has(id)) continue;
    const enemy = state.enemies.find((candidate) => candidate.id === id);
    if (enemy) {
      changedEnemies.push(toEnemySummary(enemy));
    }
  }
  return {
    changedActors,
    changedEnemies,
    events: events.slice(0, WANDERERS_MAX_DELTA_EVENTS),
    removedEnemyIds: [...removedEnemyIds],
    runId: state.roomState.runId ?? "",
    seq,
    tick: state.roomState.tick,
  };
}

function pushEvent(
  state: WanderersCombatState,
  events: WanderersDomainEvent[],
  partial: Omit<WanderersDomainEvent, "eventId" | "seq" | "tick">,
): WanderersDomainEvent | null {
  if (events.length >= WANDERERS_MAX_DELTA_EVENTS) {
    return null;
  }
  const seq = state.nextEventSeq;
  state.nextEventSeq += 1;
  const event: WanderersDomainEvent = {
    ...partial,
    eventId: `evt-${state.roomState.runNonce}-${seq}`,
    seq,
    tick: state.roomState.tick,
  };
  events.push(event);
  return event;
}

function createTickBudgets(): TickBudgets {
  return {
    conditionalRemaining: WANDERERS_MAX_CONDITIONAL_BUDGET,
    payloadRemaining: WANDERERS_MAX_PAYLOAD_BUDGET,
  };
}

function createEmptyCredit(): WanderersActorCredit {
  return {
    assists: 0,
    damageDealt: 0,
    kills: 0,
    reactionsTriggered: 0,
  };
}

function getOrCreateCredit(
  state: WanderersCombatState,
  actorId: string,
): WanderersActorCredit {
  let credit = state.credits.actorStats[actorId];
  if (!credit) {
    credit = createEmptyCredit();
    state.credits.actorStats[actorId] = credit;
  }
  return credit;
}

function recordActorTouchedEnemy(
  enemy: WanderersEnemyRuntime,
  actorId: string,
): void {
  if (!actorId || actorId === "unknown") return;
  if (!enemy.damagedByActorIds.includes(actorId)) {
    enemy.damagedByActorIds.push(actorId);
  }
}

function recordActorDamagedEnemy(
  state: WanderersCombatState,
  enemy: WanderersEnemyRuntime,
  actorId: string,
  damage: number,
): void {
  recordActorTouchedEnemy(enemy, actorId);
  getOrCreateCredit(state, actorId).damageDealt += damage;
}

function removeStatuses(
  enemy: WanderersEnemyRuntime,
  ids: readonly string[],
): void {
  const removeSet = new Set(ids);
  enemy.statuses = enemy.statuses.filter((status) => !removeSet.has(status.id));
}

function getVulnerableMultiplier(enemy: WanderersEnemyRuntime): number {
  return enemy.statuses.some((status) => status.id === "vulnerable") ? 1.25 : 1;
}

function findNearestLivingEnemy(
  state: WanderersCombatState,
  origin: WanderersPoint,
): WanderersEnemyRuntime | null {
  let best: WanderersEnemyRuntime | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const enemy of state.enemies) {
    if (enemy.health <= 0 || state.defeatedEnemyIdSet.has(enemy.id)) {
      continue;
    }
    const d = distance(enemy.position, origin);
    if (d < bestDist) {
      bestDist = d;
      best = enemy;
    }
  }
  return best;
}

function findNearestLivingActor(
  actors: readonly WanderersActorRuntime[],
  origin: WanderersPoint,
): WanderersActorRuntime | null {
  let best: WanderersActorRuntime | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const actor of actors) {
    if (actor.status !== "alive") continue;
    const d = distance(actor.position, origin);
    if (d < bestDist) {
      bestDist = d;
      best = actor;
    }
  }
  return best;
}

function rejectCommand(
  code: "INVALID_REQUEST" | "REVISION_CONFLICT",
  reason: string,
): WanderersCommandExecutionResult {
  return {
    accepted: false,
    deduplicated: false,
    persistCheckpoint: false,
    rejectedCode: code,
    rejectedReason: reason,
  };
}

function extractCompactContentReleasePin(
  rawPin: unknown,
): ContentReleasePinParseResult {
  if (rawPin === undefined) {
    return { ok: true, pin: undefined };
  }
  if (!rawPin || typeof rawPin !== "object" || Array.isArray(rawPin)) {
    return {
      code: "INVALID_REQUEST",
      ok: false,
      reason: "contentReleasePin must be a compact plain object.",
    };
  }
  const candidate = rawPin as Partial<WanderersContentReleasePin>;
  if (
    typeof candidate.releaseId !== "string" ||
    candidate.releaseId.trim().length === 0 ||
    candidate.releaseId.length > WANDERERS_MAX_RELEASE_PIN_FIELD_LENGTH ||
    candidate.releaseId.startsWith("data:")
  ) {
    return {
      code: "INVALID_REQUEST",
      ok: false,
      reason:
        "contentReleasePin.releaseId must be a non-empty string up to 128 characters without data URLs.",
    };
  }
  if (
    typeof candidate.manifestHash !== "string" ||
    candidate.manifestHash.trim().length === 0 ||
    candidate.manifestHash.length > WANDERERS_MAX_RELEASE_PIN_FIELD_LENGTH ||
    candidate.manifestHash.startsWith("data:")
  ) {
    return {
      code: "INVALID_REQUEST",
      ok: false,
      reason:
        "contentReleasePin.manifestHash must be a non-empty string up to 128 characters without data URLs.",
    };
  }
  if (
    typeof candidate.version !== "number" ||
    !Number.isInteger(candidate.version) ||
    candidate.version < 1
  ) {
    return {
      code: "INVALID_REQUEST",
      ok: false,
      reason: "contentReleasePin.version must be a positive integer.",
    };
  }
  if (
    typeof candidate.compatibilityVersion !== "number" ||
    !Number.isInteger(candidate.compatibilityVersion) ||
    candidate.compatibilityVersion < 1
  ) {
    return {
      code: "INVALID_REQUEST",
      ok: false,
      reason:
        "contentReleasePin.compatibilityVersion must be a positive integer.",
    };
  }
  return {
    ok: true,
    pin: {
      compatibilityVersion: candidate.compatibilityVersion,
      manifestHash: candidate.manifestHash,
      releaseId: candidate.releaseId,
      version: candidate.version,
    },
  };
}

function cloneRoomState(
  roomState: PersistedWanderersServerRoomState,
): PersistedWanderersServerRoomState {
  const cloned = JSON.parse(
    JSON.stringify(roomState),
  ) as PersistedWanderersServerRoomState;
  if (cloned.contentReleasePin !== undefined) {
    const extracted = extractCompactContentReleasePin(cloned.contentReleasePin);
    if (extracted.ok && extracted.pin) {
      cloned.contentReleasePin = extracted.pin;
    } else {
      delete cloned.contentReleasePin;
    }
  }
  return cloned;
}

/**
 * Checks whether a status identifier passes length, format, and catalog allowlist checks.
 * @param statusId - Raw status identifier extracted from a recipe or snapshot
 * @returns `true` if permitted by the server
 */
function isAllowedStatusId(statusId: string): boolean {
  return (
    statusId.length <= WANDERERS_MAX_STATUS_ID_LENGTH &&
    STATUS_ID_PATTERN.test(statusId) &&
    ALLOWED_STATUS_IDS.has(statusId)
  );
}

/**
 * Rejects recipes containing oversized, malformed, or unsupported `status:*` nodes.
 * @param nodes - Recipe effect nodes to inspect recursively
 * @returns Error message on the first invalid status node, or `null` when valid
 */
function validateRecipeStatuses(
  nodes: readonly PowerEffectNode[],
): string | null {
  for (const node of nodes) {
    if (node.featureId.startsWith(STATUS_FEATURE_PREFIX)) {
      const statusId = node.featureId.slice(STATUS_FEATURE_PREFIX.length);
      if (!isAllowedStatusId(statusId)) {
        return `Unsupported or invalid status id: ${statusId.slice(0, 48)}.`;
      }
    }
    if (Array.isArray(node.children) && node.children.length > 0) {
      const childError = validateRecipeStatuses(node.children);
      if (childError) {
        return childError;
      }
    }
  }
  return null;
}

/**
 * Caps `defeatedEnemyIds`, `defeatedEnemyIdSet`, and `enemyKillRecord` together
 * so long-running rooms remain strictly bounded.
 * @param state - Authoritative room state
 */
function pruneDefeatedEnemyRecords(state: WanderersCombatState): void {
  if (state.roomState.defeatedEnemyIds.length <= WANDERERS_MAX_DEFEATED_IDS) {
    return;
  }
  const excess =
    state.roomState.defeatedEnemyIds.length - WANDERERS_MAX_DEFEATED_IDS;
  const evicted = state.roomState.defeatedEnemyIds.splice(0, excess);
  for (const id of evicted) {
    state.defeatedEnemyIdSet.delete(id);
    delete state.credits.enemyKillRecord[id];
  }
}

/**
 * Resets an actor's per-tick movement and revive time budgets whenever the server tick advances.
 * @param actor - Player runtime record
 * @param tick - Current authoritative server tick
 */
function ensureActorTickBudget(
  actor: WanderersActorRuntime,
  tick: number,
): void {
  if (actor.lastBudgetTick !== tick) {
    actor.lastBudgetTick = tick;
    actor.consumedMoveSecondsInTick = 0;
    actor.consumedReviveSecondsInTick = 0;
  }
}

/**
 * Extracts the trailing numeric entity sequence from an ID like `enemy-1-42`.
 * @param id - Entity identifier
 * @returns Parsed positive integer suffix, or `0` when absent
 */
function extractEntitySeq(id: string): number {
  const match = /-(\d+)$/.exec(id);
  if (!match) return 0;
  const parsed = Number.parseInt(match[1] ?? "0", 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 0;
}

function clampPointToArena(point: WanderersPoint): WanderersPoint {
  return {
    x: clamp(point.x, WANDERERS_ARENA_BOUNDS.minX, WANDERERS_ARENA_BOUNDS.maxX),
    y: clamp(point.y, WANDERERS_ARENA_BOUNDS.minY, WANDERERS_ARENA_BOUNDS.maxY),
  };
}

/**
 * Clamps a player to the arena, except in the full Wilds, whose world is far
 * larger than the arena and whose positions the room service already bounds.
 * @param point - Desired player position
 * @param mode - Run mode that decides which bounds apply
 * @returns Position valid for the run's world
 */
function clampPointToRunBounds(
  point: WanderersPoint,
  mode: WanderersServerRoomState["mode"],
): WanderersPoint {
  return mode === "coop-wilds" ? { ...point } : clampPointToArena(point);
}

function isOutOfArena(point: WanderersPoint): boolean {
  return (
    point.x < WANDERERS_ARENA_BOUNDS.minX - 2 ||
    point.x > WANDERERS_ARENA_BOUNDS.maxX + 2 ||
    point.y < WANDERERS_ARENA_BOUNDS.minY - 2 ||
    point.y > WANDERERS_ARENA_BOUNDS.maxY + 2
  );
}

function pointToSegmentDistance(
  point: WanderersPoint,
  a: WanderersPoint,
  b: WanderersPoint,
): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 0.000001) {
    return distance(point, a);
  }
  const t = clamp(
    ((point.x - a.x) * abx + (point.y - a.y) * aby) / lenSq,
    0,
    1,
  );
  return Math.hypot(point.x - (a.x + abx * t), point.y - (a.y + aby * t));
}

function distance(a: WanderersPoint, b: WanderersPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function roundNumber(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function normalizeSeed(seed: number): number {
  if (!Number.isFinite(seed)) return 1;
  return Math.floor(Math.abs(seed)) >>> 0 || 1;
}
