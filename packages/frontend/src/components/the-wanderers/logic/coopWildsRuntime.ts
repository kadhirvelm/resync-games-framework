import type {
  WanderersCompactSnapshot,
  WanderersCoopDroppedPickup,
  WanderersCoopEnemyHazard,
  WanderersCoopEnemyProjectile,
  WanderersCoopEnemyState,
  WanderersCoopEvent,
  WanderersCoopFrameBroadcast,
  WanderersCoopPlayerState,
  WanderersCoopSpawnedEnemy,
  WanderersCoopWorldCheckpoint,
  WanderersEnemyAction,
} from "@resync-game-framework/api";
import { ENEMY_ARCHETYPES } from "../data/regionContent";
import type { GroundHazard } from "./abilities";
import {
  type BossActiveMechanic,
  projectBossPhaseToEnemyConstruct,
} from "./bossLab";
import {
  type CoopPartyMember,
  REVIVE_DURATION_SECONDS,
  REVIVE_RADIUS,
  REVIVE_RESTORE_HP_RATIO,
} from "./coopMultiplayer";
import {
  advancePlayback,
  createMotionTrack,
  createPlaybackClock,
  holdMotion,
  type MotionTrack,
  type PlaybackClock,
  pushMotionSample,
  recordPacketTiming,
  stepMotionTrack,
} from "./coopPlayback";
import {
  createInitialBehaviorRuntime,
  type EnemyBehaviorPhase,
  type EnemyConstructBlueprint,
} from "./enemyLab";
import { type ActiveEvolutionTier, getEvolutionTierSpec } from "./evolutions";
import {
  applyItemPickupEffects,
  BOSS_REVEAL_DURATION_SECONDS,
  computeDerivedStats,
  createSplitChildren,
  type EnemyInstance,
  type EnemyProjectile,
  type GameplayState,
  getXpForNextLevel,
  grantSharedKillXp,
  isBossDormant,
  MAX_CHARACTER_LEVEL,
  recordDefeatedBossOutcome,
} from "./gameplayLoop";
import {
  getOpenedRoomDoorIds,
  HOME_TOWN_SPAWN,
  isRoomDoorOpen,
  openTowerRoomDoor,
  WILDS_ORIGIN_SPAWN,
} from "./homeTown";
import { addItemToBackpack, getBackpackState } from "./inventory";
import { PASSIVE_CATALOG } from "./passives";
import {
  DEFAULT_WANDERER_CONFIG,
  type GridPoint,
  type WandererState,
} from "./wandererSimulation";
import { rollWildsSpoils, WILDS_LOOT_CATALOG } from "./wildsLoot";
import {
  damageAfterArmor,
  enemyKillXp,
  rollWildsCombatGearDrops,
} from "./wildsRun";

const COOP_SPAWN_OFFSETS: readonly GridPoint[] = [
  { x: -1.5, y: 1.0 },
  { x: 1.5, y: 1.0 },
  { x: -1.5, y: -1.5 },
  { x: 1.5, y: -1.5 },
];

const COOP_SEAT_COLORS = ["#2563eb", "#16a34a", "#f59e0b", "#db2777"] as const;

const MAX_PROCESSED_EVENT_IDS = 512;
const REMOTE_SNAP_DISTANCE = 6.0;
const ENEMY_SNAP_DISTANCE = 4.5;
/** Minimum spacing between host world updates; urgent events may go sooner. */
const WORLD_SYNC_INTERVAL_MS = 55;
/** Interval between complete worlds, which heal anything a partial omitted. */
const FULL_WORLD_INTERVAL_MS = 1_000;
/** Enemies farther than this from every living player wait for a full world. */
const ENEMY_INTEREST_RADIUS = 28;
const MAX_SPAWNED_ENEMIES = 24;
const MAX_ENEMY_HAZARDS = 48;
const MAX_QUEUED_EVENTS = 256;
/** Older ticks inside this window are reordered packets; larger gaps are restarts. */
const STALE_TICK_WINDOW = 64;
/** Homing shots can diverge; past this distance the host's position wins. */
const PROJECTILE_SNAP_DISTANCE = 1.5;
const REMOTE_HAZARD_PREFIX = "coop-hz-";

/** Smoothly interpolated remote party member tracked at 60fps. */
export interface InterpolatedCoopPeer {
  renderPosition: GridPoint;
  state: WanderersCoopPlayerState;
}

/** Timing of one received frame on its sender's clock. */
interface FrameTiming {
  latenessMs: number;
  playbackMs: number | null;
  sentAtMs: number;
}

/** Mutable per-run co-op synchronization state owned by the active client/host. */
export interface CoopWildsSession {
  ackedDamageSeqByActor: Record<string, number>;
  /** Seeded enemies every peer already has; `null` disables spawn replication. */
  baselineEnemyIds: Set<string> | null;
  collectedPickupIds: Set<string>;
  creditedEnemyKills: Set<string>;
  defeatedEnemyIds: Set<string>;
  droppedPickups: Map<string, WanderersCoopDroppedPickup>;
  /** Buffered host motion that client enemies follow every frame. */
  enemyTracks: Map<string, MotionTrack>;
  /** Prefix unique to this session so rejoining never reuses old event IDs. */
  eventEpoch: string;
  hostTick: number;
  /** Host projectiles already handed to the local simulation. */
  knownProjectileIds: Set<string>;
  lastBeamVfxAtMs: number;
  lastFullWorldAtMs: number;
  /** Latest cumulative XP observed from the host's world checkpoint. */
  lastHostTotalXp: number | null;
  lastObservedAtMs: number;
  lastObservedGameplay: GameplayState | null;
  localPlayerId: string;
  localPlayerName: string;
  lastWorldAtMs: number;
  lastWorldHostId: string | null;
  lastWorldTick: number;
  localReviveProgress: number;
  /** Enemies this client killed first, restorable if the host disagrees. */
  locallyKilledEnemies: Map<string, EnemyInstance>;
  nextEventNum: number;
  nextSeq: number;
  /** Boss-dropped weapon/gem IDs already collected by THIS local player (instanced per player). */
  locallyCollectedBossDropIds: Set<string>;
  /** Buffered motion of each remote player. */
  peerTracks: Map<string, MotionTrack>;
  /** Local XP offset applied by admin level-up/down so host catch-up never fights manual level changes. */
  partyXpOffset: number;
  /** Playback clock of each remote sender. */
  playbackClocks: Map<string, PlaybackClock>;
  pendingClientDamage: Array<{
    damage: number;
    enemyId: string;
    seq: number;
  }>;
  processedEventIds: string[];
  processedEventSet: Set<string>;
  queuedEvents: WanderersCoopEvent[];
  /** Grace window ignoring in-flight pre-revive `"downed"` packets right after resurrection. */
  recentlyRevivedUntilMs: Map<string, number>;
  remotePlayers: Record<string, InterpolatedCoopPeer>;
  /** Last serialized state sent per enemy, used to skip unchanged ones. */
  sentEnemyStates: Map<string, string>;
  sentHazardIds: Set<string>;
  sentSpawnIds: Set<string>;
}

/**
 * Returns a deterministic Sanctum spawn point for seat `index` (`0..3`),
 * safely inside the far-left Origin Clearing (`x <= -68`).
 * @param seatIndex - Zero-based party roster index
 * @returns Safe Origin Clearing spawn coordinate
 */
export function getCoopOriginSpawnPoint(seatIndex: number): GridPoint {
  const offset = COOP_SPAWN_OFFSETS[seatIndex % COOP_SPAWN_OFFSETS.length] ?? {
    x: 0,
    y: 0,
  };
  return {
    x: WILDS_ORIGIN_SPAWN.x + offset.x,
    y: WILDS_ORIGIN_SPAWN.y + offset.y,
  };
}

/**
 * Returns a deterministic Haven Town spawn point for seat `index` (`0..3`)
 * so co-op party members spawn side-by-side in the outside world without overlapping.
 * @param seatIndex - Zero-based party roster index
 * @returns Safe Haven Town spawn coordinate
 */
export function getCoopHomeSpawnPoint(seatIndex: number): GridPoint {
  const offset = COOP_SPAWN_OFFSETS[seatIndex % COOP_SPAWN_OFFSETS.length] ?? {
    x: 0,
    y: 0,
  };
  return {
    x: HOME_TOWN_SPAWN.x + offset.x * 0.85,
    y: HOME_TOWN_SPAWN.y + offset.y * 0.85,
  };
}

/**
 * Records an explicit local admin level-up or level-down so subsequent host
 * `partyLevel`/`partyXp` checkpoints do not overwrite the player's chosen level
 * while still allowing future shared kill XP to catch up normally.
 * @param session - Active co-op session
 * @param nextGameplay - Gameplay state after the admin level adjustment
 */
export function notifyCoopAdminLevelChange(
  session: CoopWildsSession,
  nextGameplay: Pick<GameplayState, "level" | "xp">,
): void {
  const localTotal = computeCumulativePartyXp(
    nextGameplay.level,
    nextGameplay.xp,
  );
  const hostTotal = session.lastHostTotalXp ?? localTotal;
  session.partyXpOffset = localTotal - hostTotal;
}

/**
 * Queues a co-op Haven Town Tower-Gate vote (`"enter"` or `"cancel"`) for
 * immediate transmission on the next sync frame.
 * @param session - Active co-op session
 * @param vote - `"enter"` to agree to enter the Tower, `"cancel"` to withdraw
 */
export function queueTowerVoteEvent(
  session: CoopWildsSession,
  vote: "cancel" | "enter",
): void {
  session.queuedEvents.push({
    actorId: session.localPlayerId,
    eventId: nextCoopEventId(session, "vote"),
    kind: "tower-vote",
    vote,
  });
}

/**
 * Creates a clean `CoopWildsSession` for a newly started or joined run.
 * @param localPlayerId - Local player's stable actor ID
 * @param localPlayerName - Local player's display name
 * @param initialGameplay - Seeded gameplay state shared by every peer
 * @param epoch - Value that grows across sessions (epoch milliseconds in the
 * live game) so peers accept a player who rejoins with a fresh session
 * @returns Initialized session state
 */
export function createCoopWildsSession(
  localPlayerId: string,
  localPlayerName: string,
  initialGameplay: GameplayState | null = null,
  epoch = 0,
): CoopWildsSession {
  return {
    ackedDamageSeqByActor: {},
    baselineEnemyIds: initialGameplay
      ? new Set(initialGameplay.enemies.map((enemy) => enemy.id))
      : null,
    collectedPickupIds: new Set(),
    creditedEnemyKills: new Set(),
    defeatedEnemyIds: new Set(),
    droppedPickups: new Map(),
    enemyTracks: new Map(),
    eventEpoch: epoch.toString(36),
    hostTick: 0,
    knownProjectileIds: new Set(),
    lastBeamVfxAtMs: 0,
    lastFullWorldAtMs: Number.NEGATIVE_INFINITY,
    lastHostTotalXp: null,
    lastObservedAtMs: 0,
    lastObservedGameplay: initialGameplay,
    lastWorldAtMs: Number.NEGATIVE_INFINITY,
    lastWorldHostId: null,
    lastWorldTick: 0,
    locallyCollectedBossDropIds: new Set(),
    locallyKilledEnemies: new Map(),
    localPlayerId,
    localPlayerName,
    localReviveProgress: 0,
    nextEventNum: 1,
    nextSeq: epoch + 1,
    partyXpOffset: 0,
    peerTracks: new Map(),
    pendingClientDamage: [],
    playbackClocks: new Map(),
    processedEventIds: [],
    processedEventSet: new Set(),
    queuedEvents: [],
    recentlyRevivedUntilMs: new Map(),
    remotePlayers: {},
    sentEnemyStates: new Map(),
    sentHazardIds: new Set(),
    sentSpawnIds: new Set(),
  };
}

/** Queue one host attack beat for nearby guests without replaying it on retries. */
export function queueEnemyAction(
  session: CoopWildsSession,
  beat: WanderersEnemyAction,
): void {
  session.queuedEvents.push({
    ...beat,
    eventId: nextCoopEventId(session, "attack"),
    kind: "enemy-action",
  });
}

/**
 * Queue one transient player combat/evolution sound cue for nearby teammates.
 * @param session - Active co-op session
 * @param cue - Allowlisted audio/gameplay cue id
 * @param origin - World position where the sound originated
 */
export function queuePartySound(
  session: CoopWildsSession,
  cue: string,
  origin: GridPoint,
): void {
  const event: WanderersCoopEvent = {
    actorId: session.localPlayerId,
    cue,
    eventId: nextCoopEventId(session, "sfx"),
    kind: "party-sound",
    origin: { x: Number(origin.x.toFixed(2)), y: Number(origin.y.toFixed(2)) },
  };
  markEventProcessed(session, event.eventId);
  session.queuedEvents.push(event);
}

function nextCoopEventId(session: CoopWildsSession, prefix: string): string {
  const id = `${prefix}-${session.localPlayerId}-${session.eventEpoch}-${session.nextEventNum}`;
  session.nextEventNum += 1;
  return id;
}

function markEventProcessed(
  session: CoopWildsSession,
  eventId: string,
): boolean {
  if (session.processedEventSet.has(eventId)) {
    return false;
  }
  session.processedEventSet.add(eventId);
  session.processedEventIds.push(eventId);
  if (session.processedEventIds.length > MAX_PROCESSED_EVENT_IDS) {
    const evicted = session.processedEventIds.shift();
    if (evicted) session.processedEventSet.delete(evicted);
  }
  return true;
}

/**
 * Builds the local player's compact network state packet from live 60fps refs.
 * @param session - Active co-op session
 * @param game - Current local gameplay state
 * @param actor - Current local wanderer movement/vitals state
 * @param nowMs - Monotonic time of this state, which paces playback on peers
 * @returns Serializable `WanderersCoopPlayerState`
 */
export function buildLocalCoopPlayerState(
  session: CoopWildsSession,
  game: GameplayState,
  actor: WandererState,
  nowMs = performance.now(),
): WanderersCoopPlayerState {
  const isDowned =
    game.runStatus === "downed" ||
    game.runStatus === "dead" ||
    actor.health <= 0;
  let activity: WanderersCoopPlayerState["activity"] = "idle";
  if (actor.dodgeRemainingSeconds > 0) {
    activity = "dodging";
  } else if (actor.activity === "walking" || actor.isMoving) {
    activity = "walking";
  }
  const seq = session.nextSeq;
  session.nextSeq += 1;
  return {
    activity,
    affinityPath: game.affinityPath,
    dodgeRemainingSeconds: Math.max(0, actor.dodgeRemainingSeconds),
    evolutionFormId: game.evolutionFormId ?? null,
    evolutionTier: game.evolutionTier ?? 0,
    facing: actor.facing,
    health: isDowned ? 0 : Math.max(0, Math.round(actor.health)),
    id: session.localPlayerId,
    level: game.level,
    mana: Math.max(0, Math.round(actor.mana)),
    maxHealth: Math.max(1, Math.round(game.stats.maxHealth)),
    maxMana: Math.max(1, Math.round(game.stats.maxMana)),
    name: session.localPlayerName,
    position: {
      x: Number(actor.position.x.toFixed(3)),
      y: Number(actor.position.y.toFixed(3)),
    },
    reviveProgress: isDowned
      ? Number(session.localReviveProgress.toFixed(3))
      : 0,
    sentAtMs: Math.round(nowMs),
    seq,
    status: isDowned ? "downed" : "alive",
    velocity: {
      x: Number(actor.velocity.x.toFixed(2)),
      y: Number(actor.velocity.y.toFixed(2)),
    },
  };
}

/**
 * Builds the world update due at `nowMs`: a complete world once per second and
 * compact changes near the party in between. Returns nothing when an update was
 * sent moments ago, so urgent combat events do not drag the world along.
 * @param session - Active host co-op session
 * @param game - Host's authoritative gameplay state
 * @param actor - Host's movement state, used to find nearby enemies
 * @param nowMs - Current monotonic time in milliseconds
 * @returns World update, or `undefined` when none is due
 */
export function buildDueHostWorldUpdate(
  session: CoopWildsSession,
  game: GameplayState,
  actor: WandererState,
  nowMs: number,
): WanderersCoopWorldCheckpoint | undefined {
  if (nowMs - session.lastWorldAtMs < WORLD_SYNC_INTERVAL_MS) return undefined;
  session.lastWorldAtMs = nowMs;
  if (nowMs - session.lastFullWorldAtMs >= FULL_WORLD_INTERVAL_MS) {
    session.lastFullWorldAtMs = nowMs;
    return buildHostCoopWorldCheckpoint(session, game);
  }
  const partyPositions = [
    actor.position,
    ...Object.values(session.remotePlayers).map((peer) => peer.state.position),
  ];
  return buildHostCoopWorldCheckpoint(session, game, partyPositions);
}

/**
 * Lists the static identity of enemies peers cannot derive from the world seed.
 * @param session - Active host co-op session
 * @param game - Host's authoritative gameplay state
 * @param onlyNew - Whether to skip enemies already announced
 * @returns Spawn descriptors, newest last
 */
function collectSpawnedEnemies(
  session: CoopWildsSession,
  game: GameplayState,
  onlyNew: boolean,
): WanderersCoopSpawnedEnemy[] {
  const baseline = session.baselineEnemyIds;
  if (!baseline) return [];
  const spawned = game.enemies.filter(
    (enemy) =>
      !baseline.has(enemy.id) &&
      !enemy.bossConstruct &&
      !(onlyNew && session.sentSpawnIds.has(enemy.id)),
  );
  return spawned.slice(-MAX_SPAWNED_ENEMIES).map((enemy) => {
    session.sentSpawnIds.add(enemy.id);
    return {
      construct: enemy.construct as unknown as
        | Record<string, unknown>
        | undefined,
      homePoint: { ...enemy.homePoint },
      id: enemy.id,
      isAlpha: enemy.isAlpha,
      isBoss: enemy.isBoss,
      kind: enemy.kind,
      name: enemy.name,
      ring: enemy.ring,
    };
  });
}

/**
 * Lists enemy-owned ground hazards for peers, who then simulate them locally.
 * @param session - Active host co-op session
 * @param game - Host's authoritative gameplay state
 * @param onlyNew - Whether to skip hazards already announced
 * @returns Serializable hazards, newest last
 */
function collectEnemyHazards(
  session: CoopWildsSession,
  game: GameplayState,
  onlyNew: boolean,
): WanderersCoopEnemyHazard[] {
  const active = game.groundHazards.filter(
    (hazard) => hazard.ownerTeam === "enemy",
  );
  const activeIds = new Set(active.map((hazard) => hazard.id));
  for (const id of session.sentHazardIds) {
    if (!activeIds.has(id)) session.sentHazardIds.delete(id);
  }
  return active
    .filter((hazard) => !(onlyNew && session.sentHazardIds.has(hazard.id)))
    .slice(-MAX_ENEMY_HAZARDS)
    .map((hazard) => {
      session.sentHazardIds.add(hazard.id);
      return {
        color: hazard.color,
        damagePerTick: hazard.damagePerTick,
        durationSeconds: hazard.durationSeconds,
        id: hazard.id,
        kind: hazard.kind,
        position: { ...hazard.position },
        radius: hazard.radius,
        remainingSeconds: Number(hazard.remainingSeconds.toFixed(2)),
        slowRatio: hazard.slowRatio,
        tickIntervalSeconds: hazard.tickIntervalSeconds,
      };
    });
}

const ENEMY_INTEREST_RADIUS_SQ = ENEMY_INTEREST_RADIUS * ENEMY_INTEREST_RADIUS;

function isNearAnyPartyMember(
  position: GridPoint,
  partyPositions: readonly GridPoint[],
): boolean {
  for (const point of partyPositions) {
    const dx = point.x - position.x;
    if (Math.abs(dx) > ENEMY_INTEREST_RADIUS) continue;
    const dy = point.y - position.y;
    if (Math.abs(dy) > ENEMY_INTEREST_RADIUS) continue;
    if (dx * dx + dy * dy <= ENEMY_INTEREST_RADIUS_SQ) return true;
  }
  return false;
}

function serializeCoopEnemySignature(enemy: WanderersCoopEnemyState): string {
  const tt = enemy.telegraphTarget
    ? `${enemy.telegraphTarget.x},${enemy.telegraphTarget.y}`
    : "";
  const mechKind =
    enemy.bossGuard?.mechanic &&
    typeof enemy.bossGuard.mechanic.kind === "string"
      ? enemy.bossGuard.mechanic.kind
      : "";
  const bg = enemy.bossGuard
    ? `${enemy.bossGuard.chargingRoar ?? ""}:${enemy.bossGuard.elapsed}:${enemy.bossGuard.posture}:${enemy.bossGuard.slot}:${enemy.bossGuard.transition}:${enemy.bossGuard.vulnerable}:${mechKind}:${enemy.bossGuard.pylons.join(",")}`
    : "";
  const bh = enemy.behavior
    ? `${enemy.behavior.phase ?? ""}:${enemy.behavior.slot ?? 0}:${enemy.behavior.enraged ? 1 : 0}:${enemy.behavior.shell ? 1 : 0}:${enemy.behavior.untargetable ? 1 : 0}:${enemy.behavior.phaseTarget ? `${enemy.behavior.phaseTarget.x},${enemy.behavior.phaseTarget.y}` : ""}`
    : "";
  const vx = enemy.velocity?.x ?? 0;
  const vy = enemy.velocity?.y ?? 0;
  return `${enemy.position.x},${enemy.position.y}|${vx},${vy}|${enemy.health}/${enemy.maxHealth}|${enemy.facing}|${enemy.burnRemainingSeconds ?? 0}:${enemy.chillRemainingSeconds ?? 0}:${enemy.poisonStacks ?? 0}:${enemy.stunRemainingSeconds ?? 0}|${enemy.telegraphRemainingSeconds ?? 0}:${enemy.telegraphKind ?? ""}:${tt}|${enemy.bossActivated ?? ""}:${enemy.bossPhaseIndex ?? ""}:${enemy.bossRebirthTriggered ?? ""}:${enemy.bossRevealSeconds ?? ""}|${bg}|${bh}`;
}

function projectCoopEnemyState(e: EnemyInstance): WanderersCoopEnemyState {
  const bs = e.behaviorState;
  const hasNonDefaultBehavior = Boolean(
    bs &&
      (bs.phase !== "active" ||
        bs.enraged ||
        bs.isInvulnerableShell ||
        bs.isUntargetable ||
        bs.nextPowerSlotIndex > 0 ||
        Math.abs(bs.shieldAngleRad) > 0.01),
  );
  const burn = Number(e.burnRemainingSeconds.toFixed(2));
  const chill = Number(e.chillRemainingSeconds.toFixed(2));
  const stun = Number(e.stunRemainingSeconds.toFixed(2));
  const telegraph = Number(e.telegraphRemainingSeconds.toFixed(2));
  const vx = Number(e.velocity.x.toFixed(2));
  const vy = Number(e.velocity.y.toFixed(2));

  return {
    ...(hasNonDefaultBehavior && bs
      ? {
          behavior: {
            ...(bs.enraged ? { enraged: true } : {}),
            ...(bs.phase !== "active" ? { phase: bs.phase } : {}),
            ...(bs.phase !== "active" && bs.phaseDurationSeconds > 0
              ? { phaseDuration: Number(bs.phaseDurationSeconds.toFixed(2)) }
              : {}),
            ...(bs.phase !== "active" && bs.phaseRemainingSeconds > 0
              ? { phaseRemaining: Number(bs.phaseRemainingSeconds.toFixed(2)) }
              : {}),
            ...(bs.phaseTargetPos
              ? {
                  phaseTarget: {
                    x: Number(bs.phaseTargetPos.x.toFixed(2)),
                    y: Number(bs.phaseTargetPos.y.toFixed(2)),
                  },
                }
              : {}),
            ...(bs.isInvulnerableShell ? { shell: true } : {}),
            ...(Math.abs(bs.shieldAngleRad) > 0.01
              ? { shieldAngle: Number(bs.shieldAngleRad.toFixed(2)) }
              : {}),
            ...(bs.nextPowerSlotIndex > 0
              ? { slot: bs.nextPowerSlotIndex }
              : {}),
            ...(bs.isUntargetable ? { untargetable: true } : {}),
          },
        }
      : {}),
    ...(e.bossActivated ? { bossActivated: true } : {}),
    ...(e.bossRuntime && e.bossActivated
      ? {
          bossGuard: {
            ...(e.bossRuntime.chargingRoar ? { chargingRoar: true } : {}),
            elapsed: Number(e.bossRuntime.elapsedFightSeconds.toFixed(2)),
            ...(e.bossRuntime.activeMechanic
              ? {
                  mechanic: e.bossRuntime.activeMechanic as unknown as Record<
                    string,
                    unknown
                  >,
                }
              : {}),
            posture: Number(e.bossRuntime.postureMeter.toFixed(1)),
            pylons: e.bossRuntime.pylonEnemyIds,
            slot: e.bossRuntime.nextSlotIndex,
            transition: Number(
              e.bossRuntime.invulnerableTransitionSeconds.toFixed(2),
            ),
            vulnerable: Number(
              e.bossRuntime.vulnerableRemainingSeconds.toFixed(2),
            ),
          },
        }
      : {}),
    ...(e.bossRuntime !== undefined
      ? { bossPhaseIndex: e.bossRuntime.activePhaseIndex }
      : {}),
    ...(e.bossRuntime?.rebirthTriggered ? { bossRebirthTriggered: true } : {}),
    ...(e.bossRevealSeconds && e.bossRevealSeconds > 0
      ? { bossRevealSeconds: Number(e.bossRevealSeconds.toFixed(2)) }
      : {}),
    ...(burn > 0 ? { burnRemainingSeconds: burn } : {}),
    ...(chill > 0 ? { chillRemainingSeconds: chill } : {}),
    facing: e.facing,
    health: Math.max(0, Math.round(e.health)),
    id: e.id,
    maxHealth: Math.max(1, Math.round(e.maxHealth)),
    ...(e.poisonStacks > 0 ? { poisonStacks: e.poisonStacks } : {}),
    position: {
      x: Number(e.position.x.toFixed(2)),
      y: Number(e.position.y.toFixed(2)),
    },
    ...(stun > 0 ? { stunRemainingSeconds: stun } : {}),
    ...(telegraph > 0
      ? {
          ...(e.telegraphDurationSeconds
            ? {
                telegraphDuration: Number(
                  e.telegraphDurationSeconds.toFixed(2),
                ),
              }
            : {}),
          ...(e.telegraphKind ? { telegraphKind: e.telegraphKind } : {}),
          ...(e.telegraphRadius
            ? { telegraphRadius: Number(e.telegraphRadius.toFixed(2)) }
            : {}),
          telegraphRemainingSeconds: telegraph,
          telegraphTarget: e.telegraphTarget
            ? {
                x: Number(e.telegraphTarget.x.toFixed(2)),
                y: Number(e.telegraphTarget.y.toFixed(2)),
              }
            : null,
        }
      : {}),
    ...(vx !== 0 || vy !== 0 ? { velocity: { x: vx, y: vy } } : {}),
  };
}

/**
 * Keeps enemies near the party whose state changed since the last update,
 * skipping object allocation & `JSON.stringify` for far enemies on partials.
 * @param session - Active host co-op session
 * @param sourceEnemies - Live host gameplay enemies
 * @param partyPositions - Player positions, or `null` for a complete world
 * @returns Enemies to transmit
 */
function selectEnemiesToSend(
  session: CoopWildsSession,
  sourceEnemies: readonly EnemyInstance[],
  partyPositions: readonly GridPoint[] | null,
): WanderersCoopEnemyState[] {
  const selected: WanderersCoopEnemyState[] = [];
  if (partyPositions !== null) {
    // Partial update: mutate `sentEnemyStates` in place for nearby enemies only.
    for (const raw of sourceEnemies) {
      if (!isNearAnyPartyMember(raw.position, partyPositions)) continue;
      const previous = session.sentEnemyStates.get(raw.id);
      const projected = projectCoopEnemyState(raw);
      const serialized = serializeCoopEnemySignature(projected);
      session.sentEnemyStates.set(raw.id, serialized);
      if (serialized !== previous) {
        selected.push(projected);
      }
    }
    return selected;
  }
  const nextSent = new Map<string, string>();
  for (const raw of sourceEnemies) {
    const projected = projectCoopEnemyState(raw);
    const serialized = serializeCoopEnemySignature(projected);
    nextSent.set(raw.id, serialized);
    selected.push(projected);
  }
  session.sentEnemyStates = nextSent;
  return selected;
}

/**
 * Builds the host-authoritative world checkpoint containing enemy states,
 * active enemy projectiles, collected pickup IDs, and dropped gear.
 * @param session - Active host co-op session
 * @param game - Host's authoritative gameplay state
 * @param partyPositions - When given, builds a partial update limited to
 * changed enemies near these points
 * @returns Serializable `WanderersCoopWorldCheckpoint`
 */
export function buildHostCoopWorldCheckpoint(
  session: CoopWildsSession,
  game: GameplayState,
  partyPositions: readonly GridPoint[] | null = null,
): WanderersCoopWorldCheckpoint {
  const partial = partyPositions !== null;
  session.hostTick += 1;
  let phase: WanderersCoopWorldCheckpoint["phase"] = "playing";
  if (game.runStatus === "victory" || game.runStats.bossDefeated) {
    phase = "victory";
  } else if (game.runStatus === "dead") {
    phase = "wiped";
  }

  const enemyProjectiles: WanderersCoopEnemyProjectile[] = game.projectiles
    .slice(0, 64)
    .map((p) => ({
      color: p.color,
      damage: p.damage,
      id: p.id,
      position: {
        x: Number(p.position.x.toFixed(2)),
        y: Number(p.position.y.toFixed(2)),
      },
      radius: p.radius,
      remainingSeconds: Number(p.remainingSeconds.toFixed(2)),
      velocity: {
        x: Number(p.velocity.x.toFixed(2)),
        y: Number(p.velocity.y.toFixed(2)),
      },
    }));

  const spawnedEnemies = collectSpawnedEnemies(session, game, partial);
  const enemyHazards = collectEnemyHazards(session, game, partial);
  const openedDoorIds = partial
    ? []
    : getOpenedRoomDoorIds(game.worldFlags).slice(-256);
  return {
    ackedDamageSeqByActor: { ...session.ackedDamageSeqByActor },
    bossDefeated: Boolean(game.runStats.bossDefeated),
    collectedPickupIds: partial
      ? []
      : [...session.collectedPickupIds].slice(-1024),
    defeatedEncounterIds: [...(game.defeatedEncounterIds ?? [])],
    defeatedEnemyIds: partial ? [] : [...session.defeatedEnemyIds].slice(-1024),
    droppedPickups: partial
      ? []
      : [...session.droppedPickups.values()].slice(-128),
    enemies: selectEnemiesToSend(session, game.enemies, partyPositions),
    enemyHazards: enemyHazards.length > 0 ? enemyHazards : undefined,
    enemyProjectiles,
    hostId: session.localPlayerId,
    ...(openedDoorIds.length > 0 ? { openedDoorIds } : {}),
    partial: partial || undefined,
    partyLevel: game.level,
    partyXp: game.xp,
    phase,
    spawnedEnemies: spawnedEnemies.length > 0 ? spawnedEnemies : undefined,
    tick: session.hostTick,
  };
}

/**
 * Captures outbound co-op events by diffing `prevGame` -> `nextGame` around
 * any local input or frame step (damage dealt, kills, boss awakening, pickups
 * collected/dropped, and weapon/beam/projectile VFX).
 * @param session - Active co-op session (mutates `queuedEvents` & tracking sets)
 * @param prevGame - Gameplay state before the local step/action
 * @param nextGame - Gameplay state after the local step/action
 * @param options - Role (`isHost`), current timestamp, and optional captured enemy AoEs
 */
export function captureCoopGameplayDiff(
  session: CoopWildsSession,
  prevGame: GameplayState,
  nextGame: GameplayState,
  options: {
    capturedEnemyAoes?: ReadonlyArray<{
      beamEnd?: GridPoint;
      center: GridPoint;
      damage: number;
      radius: number;
      shape: "beam" | "circle";
    }>;
    isHost: boolean;
    nowMs?: number;
  },
): void {
  if (prevGame === nextGame && !options.capturedEnemyAoes?.length) {
    return;
  }

  if (prevGame.enemies !== nextGame.enemies) {
    const nextEnemyById = new Map(nextGame.enemies.map((e) => [e.id, e]));

    for (const prevEnemy of prevGame.enemies) {
      const nextEnemy = nextEnemyById.get(prevEnemy.id);
      if (!options.isHost) {
        const nextHp = nextEnemy ? nextEnemy.health : 0;
        const dmg = Math.round(prevEnemy.health - nextHp);
        if (dmg > 0) {
          const seq = session.nextSeq;
          session.nextSeq += 1;
          session.pendingClientDamage.push({
            damage: dmg,
            enemyId: prevEnemy.id,
            seq,
          });
          if (nextHp <= 0) {
            // Only the host confirms deaths; keep the enemy so it can return if
            // the host disagrees (boss rebirth, healing, or a lost hit).
            session.creditedEnemyKills.add(prevEnemy.id);
            session.locallyKilledEnemies.set(prevEnemy.id, prevEnemy);
          }
          let knockbackDir: GridPoint | undefined;
          let knockbackDist: number | undefined;
          if (nextEnemy) {
            const kdx = nextEnemy.position.x - prevEnemy.position.x;
            const kdy = nextEnemy.position.y - prevEnemy.position.y;
            const kd = Math.hypot(kdx, kdy);
            if (kd > 0.05) {
              knockbackDir = { x: kdx / kd, y: kdy / kd };
              knockbackDist = Math.min(3.5, kd);
            }
          }
          const ev: WanderersCoopEvent = {
            attackerId: session.localPlayerId,
            bleedDps:
              nextEnemy &&
              nextEnemy.bleedRemainingSeconds > prevEnemy.bleedRemainingSeconds
                ? nextEnemy.bleedDamagePerSecond
                : undefined,
            bleedSeconds:
              nextEnemy &&
              nextEnemy.bleedRemainingSeconds > prevEnemy.bleedRemainingSeconds
                ? nextEnemy.bleedRemainingSeconds
                : undefined,
            burnDps:
              nextEnemy &&
              nextEnemy.burnRemainingSeconds > prevEnemy.burnRemainingSeconds
                ? nextEnemy.burnDamagePerSecond
                : undefined,
            burnSeconds:
              nextEnemy &&
              nextEnemy.burnRemainingSeconds > prevEnemy.burnRemainingSeconds
                ? nextEnemy.burnRemainingSeconds
                : undefined,
            chillSeconds:
              nextEnemy &&
              nextEnemy.chillRemainingSeconds > prevEnemy.chillRemainingSeconds
                ? nextEnemy.chillRemainingSeconds
                : undefined,
            damage: dmg,
            enemyId: prevEnemy.id,
            eventId: nextCoopEventId(session, "dmg"),
            kind: "damage-enemy",
            knockbackDir,
            knockbackDist,
            poisonDps:
              nextEnemy &&
              nextEnemy.poisonRemainingSeconds >
                prevEnemy.poisonRemainingSeconds
                ? nextEnemy.poisonDamagePerSecond
                : undefined,
            poisonSeconds:
              nextEnemy &&
              nextEnemy.poisonRemainingSeconds >
                prevEnemy.poisonRemainingSeconds
                ? nextEnemy.poisonRemainingSeconds
                : undefined,
            poisonStacks:
              nextEnemy && nextEnemy.poisonStacks > prevEnemy.poisonStacks
                ? nextEnemy.poisonStacks
                : undefined,
            seq,
            stunSeconds:
              nextEnemy &&
              nextEnemy.stunRemainingSeconds > prevEnemy.stunRemainingSeconds
                ? nextEnemy.stunRemainingSeconds
                : undefined,
          };
          markEventProcessed(session, ev.eventId);
          session.queuedEvents.push(ev);
        }
        if (
          isBossDormant(prevEnemy) &&
          nextEnemy &&
          !isBossDormant(nextEnemy)
        ) {
          const ev: WanderersCoopEvent = {
            actorId: session.localPlayerId,
            enemyId: prevEnemy.id,
            eventId: nextCoopEventId(session, "awaken"),
            kind: "awaken-boss",
          };
          markEventProcessed(session, ev.eventId);
          session.queuedEvents.push(ev);
        }
      } else if (!nextEnemy) {
        // Host authoritative kill -> share XP and death burst with all peers!
        session.creditedEnemyKills.add(prevEnemy.id);
        session.defeatedEnemyIds.add(prevEnemy.id);
        const xpReward = enemyKillXp(prevEnemy);
        const ev: WanderersCoopEvent = {
          ...(prevEnemy.encounterId
            ? { encounterId: prevEnemy.encounterId }
            : {}),
          enemyId: prevEnemy.id,
          eventId: nextCoopEventId(session, "kill"),
          isAlpha: Boolean(prevEnemy.isAlpha),
          isBoss: Boolean(prevEnemy.isBoss),
          killerId: session.localPlayerId,
          kind: "enemy-killed",
          position: { ...prevEnemy.position },
          xpReward,
        };
        markEventProcessed(session, ev.eventId);
        session.queuedEvents.push(ev);
      }
    }
  }

  // Diff pickups collected (skip unchanged references)
  if (prevGame.itemPickups !== nextGame.itemPickups) {
    diffCollectedPickups(
      session,
      prevGame.itemPickups,
      nextGame.itemPickups,
      "item",
    );
  }
  if (prevGame.boostPickups !== nextGame.boostPickups) {
    diffCollectedPickups(
      session,
      prevGame.boostPickups,
      nextGame.boostPickups,
      "boost",
    );
  }
  if (prevGame.foragePickups !== nextGame.foragePickups) {
    diffCollectedPickups(
      session,
      prevGame.foragePickups,
      nextGame.foragePickups,
      "forage",
    );
  }
  if (prevGame.lootPickups !== nextGame.lootPickups) {
    diffCollectedPickups(
      session,
      prevGame.lootPickups ?? [],
      nextGame.lootPickups ?? [],
      "loot",
    );
  }
  if (prevGame.weaponPickups !== nextGame.weaponPickups) {
    diffCollectedPickups(
      session,
      prevGame.weaponPickups ?? [],
      nextGame.weaponPickups ?? [],
      "weapon",
    );
  }
  if (prevGame.gemPickups !== nextGame.gemPickups) {
    diffCollectedPickups(
      session,
      prevGame.gemPickups ?? [],
      nextGame.gemPickups ?? [],
      "gem",
    );
  }

  // Diff newly dropped weapons, gems, and loot
  if (
    prevGame.weaponPickups !== nextGame.weaponPickups &&
    (nextGame.weaponPickups?.length ?? 0) > 0
  ) {
    const prevWpnIds = new Set((prevGame.weaponPickups ?? []).map((p) => p.id));
    for (const wpn of nextGame.weaponPickups ?? []) {
      if (!prevWpnIds.has(wpn.id) && !session.droppedPickups.has(wpn.id)) {
        const drop: WanderersCoopDroppedPickup = {
          baseId: wpn.baseId,
          pickupId: wpn.id,
          pickupKind: "weapon",
          point: { ...wpn.point },
          preInstalledGemIds: wpn.preInstalledGemIds
            ? [...wpn.preInstalledGemIds]
            : undefined,
        };
        session.droppedPickups.set(wpn.id, drop);
        const ev: WanderersCoopEvent = {
          actorId: session.localPlayerId,
          drop,
          eventId: nextCoopEventId(session, "drop-wpn"),
          kind: "pickup-dropped",
        };
        markEventProcessed(session, ev.eventId);
        session.queuedEvents.push(ev);
      }
    }
  }

  if (
    prevGame.gemPickups !== nextGame.gemPickups &&
    (nextGame.gemPickups?.length ?? 0) > 0
  ) {
    const prevGemIds = new Set((prevGame.gemPickups ?? []).map((p) => p.id));
    for (const gem of nextGame.gemPickups ?? []) {
      if (!prevGemIds.has(gem.id) && !session.droppedPickups.has(gem.id)) {
        const drop: WanderersCoopDroppedPickup = {
          gemId: gem.gemId,
          pickupId: gem.id,
          pickupKind: "gem",
          point: { ...gem.point },
        };
        session.droppedPickups.set(gem.id, drop);
        const ev: WanderersCoopEvent = {
          actorId: session.localPlayerId,
          drop,
          eventId: nextCoopEventId(session, "drop-gem"),
          kind: "pickup-dropped",
        };
        markEventProcessed(session, ev.eventId);
        session.queuedEvents.push(ev);
      }
    }
  }

  if (
    prevGame.itemPickups !== nextGame.itemPickups &&
    nextGame.itemPickups.length > 0
  ) {
    const prevItemIds = new Set(prevGame.itemPickups.map((p) => p.id));
    for (const itemPickup of nextGame.itemPickups) {
      const isPlayerDrop =
        itemPickup.id.startsWith("dropped-item-") ||
        itemPickup.id.startsWith("dropped-passive-");
      if (
        isPlayerDrop &&
        !prevItemIds.has(itemPickup.id) &&
        !session.droppedPickups.has(itemPickup.id)
      ) {
        const passiveIds = itemPickup.onPickup?.passives?.map((p) => p.id);
        const drop: WanderersCoopDroppedPickup = {
          itemPayload: {
            attackBonus: itemPickup.item.attackBonus,
            color: itemPickup.item.color,
            description: itemPickup.item.description,
            flavor: itemPickup.item.flavor,
            id: itemPickup.item.id,
            maxHealthBonus: itemPickup.item.maxHealthBonus,
            moveSpeedBonus: itemPickup.item.moveSpeedBonus,
            name: itemPickup.item.name,
            ...(passiveIds?.length ? { passiveIds } : {}),
            rarity: itemPickup.item.rarity,
            shortTag: itemPickup.item.shortTag,
            ...(itemPickup.item.wildsTrait
              ? { wildsTrait: itemPickup.item.wildsTrait }
              : {}),
          },
          pickupId: itemPickup.id,
          pickupKind: "item",
          point: { ...itemPickup.point },
        };
        session.droppedPickups.set(itemPickup.id, drop);
        const ev: WanderersCoopEvent = {
          actorId: session.localPlayerId,
          drop,
          eventId: nextCoopEventId(session, "drop-item"),
          kind: "pickup-dropped",
        };
        markEventProcessed(session, ev.eventId);
        session.queuedEvents.push(ev);
      }
    }
  }

  if (
    prevGame.lootPickups !== nextGame.lootPickups &&
    (nextGame.lootPickups?.length ?? 0) > 0
  ) {
    const prevLootIds = new Set((prevGame.lootPickups ?? []).map((p) => p.id));
    for (const loot of nextGame.lootPickups ?? []) {
      if (!prevLootIds.has(loot.id) && !session.droppedPickups.has(loot.id)) {
        const drop: WanderersCoopDroppedPickup = {
          itemId: loot.definition.id,
          pickupId: loot.id,
          pickupKind: "loot",
          point: { ...loot.point },
          quantity: loot.quantity,
        };
        session.droppedPickups.set(loot.id, drop);
        const ev: WanderersCoopEvent = {
          actorId: session.localPlayerId,
          drop,
          eventId: nextCoopEventId(session, "drop-loot"),
          kind: "pickup-dropped",
        };
        markEventProcessed(session, ev.eventId);
        session.queuedEvents.push(ev);
      }
    }
  }

  // Diff newly spawned player attack VFX (slashes, novas, projectiles, beams)
  if (
    prevGame.activeEffects !== nextGame.activeEffects &&
    nextGame.activeEffects.length > 0
  ) {
    const prevEffectIds = new Set(prevGame.activeEffects.map((e) => e.id));
    for (const eff of nextGame.activeEffects) {
      if (prevEffectIds.has(eff.id)) continue;
      if (eff.id.startsWith("coop-")) continue;
      if (eff.kind !== "slash" && eff.kind !== "nova") continue;
      const ev: WanderersCoopEvent = {
        actorId: session.localPlayerId,
        affinity: eff.affinity,
        angle: eff.angle,
        color: eff.color,
        effectKind: eff.kind,
        eventId: nextCoopEventId(session, "vfx"),
        kind: "vfx-cast",
        origin: { ...eff.origin },
        radius: eff.radius,
        variant: eff.variant,
        ...(eff.visualSourceKey === "player-ability" && eff.visualParticleSlot
          ? { visualSlot: eff.visualParticleSlot }
          : {}),
        weaponKind: eff.weaponKind,
      };
      markEventProcessed(session, ev.eventId);
      session.queuedEvents.push(ev);
    }
  }

  if (
    prevGame.playerProjectiles !== nextGame.playerProjectiles &&
    nextGame.playerProjectiles.length > 0
  ) {
    const prevProjIds = new Set(prevGame.playerProjectiles.map((p) => p.id));
    for (const proj of nextGame.playerProjectiles) {
      if (prevProjIds.has(proj.id)) continue;
      if (proj.id.startsWith("coop-proj-")) continue;
      const ev: WanderersCoopEvent = {
        actorId: session.localPlayerId,
        affinity: proj.affinity,
        angle: proj.angle,
        color: proj.color,
        effectKind: "projectile",
        eventId: nextCoopEventId(session, "vfx-proj"),
        homing: Boolean(proj.homing),
        kind: "vfx-cast",
        origin: { ...proj.position },
        radius: proj.radius,
        range: proj.maxRange,
        weaponKind: proj.weaponKind,
      };
      markEventProcessed(session, ev.eventId);
      session.queuedEvents.push(ev);
    }
  }

  const nextVisualCues = nextGame.powerLab?.visualCues;
  if (nextVisualCues && nextVisualCues.length > 0) {
    const nowMs = options.nowMs ?? Date.now();
    const prevCueIds = new Set(
      (prevGame.powerLab?.visualCues ?? []).map((c) => c.id),
    );
    for (const cue of nextVisualCues) {
      if (cue.kind !== "beam" || !cue.target) continue;
      if (cue.id.startsWith("coop-beam-")) continue;
      if (prevCueIds.has(cue.id) && nowMs - session.lastBeamVfxAtMs < 90) {
        continue;
      }
      session.lastBeamVfxAtMs = nowMs;
      const ev: WanderersCoopEvent = {
        actorId: session.localPlayerId,
        affinity: nextGame.affinityPath,
        angle: Math.atan2(
          cue.target.y - cue.origin.y,
          cue.target.x - cue.origin.x,
        ),
        beamTarget: { ...cue.target },
        beamWidth: cue.radius ?? 0.35,
        color: cue.color,
        effectKind: "beam",
        eventId: nextCoopEventId(session, "vfx-beam"),
        kind: "vfx-cast",
        origin: { ...cue.origin },
        radius: cue.radius ?? 0.35,
      };
      markEventProcessed(session, ev.eventId);
      session.queuedEvents.push(ev);
    }
  }

  // Host instant enemy AoEs / beams forwarded to remote peers
  for (const aoe of options.capturedEnemyAoes ?? []) {
    const ev: WanderersCoopEvent = {
      beamEnd: aoe.beamEnd ? { ...aoe.beamEnd } : undefined,
      center: { ...aoe.center },
      damage: aoe.damage,
      eventId: nextCoopEventId(session, "eaoe"),
      kind: "enemy-aoe",
      radius: aoe.radius,
      shape: aoe.shape,
    };
    markEventProcessed(session, ev.eventId);
    session.queuedEvents.push(ev);
  }
}

/**
 * Returns true for boss-dropped weapons and gems (`boss-wpn-*` / `boss-gem-*`)
 * which stay instanced per player so every party member receives their own drop.
 * @param pickupId - World pickup identifier
 * @returns True when the drop is private/instanced per player
 */
export function isPerPlayerBossDrop(pickupId: string): boolean {
  return pickupId.startsWith("boss-wpn-") || pickupId.startsWith("boss-gem-");
}

function diffCollectedPickups(
  session: CoopWildsSession,
  prevList: ReadonlyArray<{
    definition?: { id: string };
    id: string;
    quantity?: number;
    unlockAbility?: unknown;
  }>,
  nextList: ReadonlyArray<{ id: string }>,
  pickupKind: "boost" | "forage" | "gem" | "item" | "loot" | "weapon",
): void {
  if (prevList.length === nextList.length) return;
  const nextIds = new Set(nextList.map((entry) => entry.id));
  for (const entry of prevList) {
    if (nextIds.has(entry.id) || session.collectedPickupIds.has(entry.id)) {
      continue;
    }
    // Boss-dropped weapons & gems stay instanced per player so every teammate
    // gets their own boss reward; normal scattered map weapons, gems, and
    // abilities are single-copy and broadcast `pickup-collected` to the party.
    if (isPerPlayerBossDrop(entry.id)) {
      session.locallyCollectedBossDropIds.add(entry.id);
      continue;
    }

    session.collectedPickupIds.add(entry.id);
    session.droppedPickups.delete(entry.id);
    const ev: WanderersCoopEvent = {
      collectorId: session.localPlayerId,
      eventId: nextCoopEventId(session, "pick"),
      itemId: entry.definition?.id,
      kind: "pickup-collected",
      pickupId: entry.id,
      pickupKind,
      quantity: entry.quantity,
    };
    markEventProcessed(session, ev.eventId);
    session.queuedEvents.push(ev);
  }
}

/**
 * Drains queued outbound co-op events (up to 48 per packet).
 * @param session - Active co-op session
 * @returns Events to transmit in `syncCoopFrame`
 */
export function drainQueuedCoopEvents(
  session: CoopWildsSession,
): WanderersCoopEvent[] {
  if (session.queuedEvents.length === 0) return [];
  return session.queuedEvents.splice(0, 48);
}

function isTransientCoopEvent(event: WanderersCoopEvent): boolean {
  return (
    event.kind === "enemy-action" ||
    event.kind === "vfx-cast" ||
    event.kind === "enemy-aoe" ||
    event.kind === "party-sound"
  );
}

/**
 * Puts events from an undelivered frame back at the front of the queue. Peers
 * ignore repeated event IDs, so resending after a lost acknowledgement is safe.
 * @param session - Active co-op session
 * @param events - Events drained for the failed frame
 */
export function requeueCoopEvents(
  session: CoopWildsSession,
  events: readonly WanderersCoopEvent[],
): void {
  if (events.length === 0) return;
  // Effects would replay long after the moment they belong to.
  const lasting = events.filter((event) => !isTransientCoopEvent(event));
  session.queuedEvents.unshift(...lasting);
  trimQueuedEvents(session);
}

/**
 * Bounds the outbound queue while offline, sacrificing cosmetic events first.
 * @param session - Active co-op session
 */
function trimQueuedEvents(session: CoopWildsSession): void {
  if (session.queuedEvents.length <= MAX_QUEUED_EVENTS) return;
  session.queuedEvents = session.queuedEvents
    .filter((event) => !isTransientCoopEvent(event))
    .slice(-MAX_QUEUED_EVENTS);
}

/**
 * Queues revive channeling, folding consecutive frames into a single event.
 * @param session - Active co-op session
 * @param targetPlayerId - Downed teammate being revived
 * @param deltaProgress - Progress channeled this frame
 */
function queueReviveProgress(
  session: CoopWildsSession,
  targetPlayerId: string,
  deltaProgress: number,
): void {
  const last = session.queuedEvents.at(-1);
  if (
    last?.kind === "revive-progress" &&
    last.targetPlayerId === targetPlayerId
  ) {
    last.deltaProgress += deltaProgress;
    return;
  }
  const event: WanderersCoopEvent = {
    deltaProgress,
    eventId: nextCoopEventId(session, "rev-step"),
    kind: "revive-progress",
    reviverId: session.localPlayerId,
    targetPlayerId,
  };
  markEventProcessed(session, event.eventId);
  session.queuedEvents.push(event);
}

/**
 * Moves client enemies along the host's buffered motion. This is the only thing
 * that moves them, apart from brief local knockback.
 * @param session - Active non-host co-op session
 * @param game - Current local gameplay state
 * @param dtSeconds - Frame delta in seconds
 * @returns Gameplay with updated enemy positions
 */
function stepEnemyPlayback(
  session: CoopWildsSession,
  game: GameplayState,
  dtSeconds: number,
): GameplayState {
  const clock = session.playbackClocks.get(session.lastWorldHostId ?? "");
  const playbackMs = clock?.playbackMs ?? null;
  if (playbackMs === null || session.enemyTracks.size === 0) return game;
  let enemies: EnemyInstance[] | null = null;
  for (let i = 0; i < game.enemies.length; i += 1) {
    const enemy = game.enemies[i];
    if (!enemy) continue;
    const track = session.enemyTracks.get(enemy.id);
    if (!track) continue;
    const position = stepMotionTrack(
      track,
      enemy.position,
      playbackMs,
      dtSeconds,
    );
    if (
      Math.abs(position.x - enemy.position.x) < 1e-4 &&
      Math.abs(position.y - enemy.position.y) < 1e-4
    ) {
      continue;
    }
    if (!enemies) {
      enemies = game.enemies.slice();
    }
    enemies[i] = { ...enemy, position: { ...position } };
  }
  return enemies ? { ...game, enemies } : game;
}

/**
 * Records when a peer's frame was sent and arrived.
 * @param session - Active co-op session
 * @param player - Player state carried by the frame
 * @param arrivedAtMs - Local arrival time
 * @returns Sender timestamp, the sender's playback position, and frame lateness
 */
function recordFrameTiming(
  session: CoopWildsSession,
  player: WanderersCoopPlayerState,
  arrivedAtMs: number,
): FrameTiming {
  const sentAtMs = player.sentAtMs ?? arrivedAtMs;
  const clock = session.playbackClocks.get(player.id);
  if (!clock) {
    session.playbackClocks.set(
      player.id,
      createPlaybackClock(sentAtMs, arrivedAtMs),
    );
    return { latenessMs: 0, playbackMs: null, sentAtMs };
  }
  const latenessMs = recordPacketTiming(clock, sentAtMs, arrivedAtMs);
  if (latenessMs === null) {
    // Old samples are on a clock that no longer exists.
    session.peerTracks.delete(player.id);
    if (session.lastWorldHostId === player.id) session.enemyTracks.clear();
  }
  return {
    latenessMs: latenessMs ?? 0,
    playbackMs: clock.playbackMs,
    sentAtMs,
  };
}

/**
 * Plays back buffered teammate motion at 60fps,
 * channels ally resurrections inside `REVIVE_RADIUS`, and projects `CoopPartyMember[]`.
 * @param session - Active co-op session
 * @param game - Current local gameplay state
 * @param actor - Current local wanderer state
 * @param rosterPlayers - Connected room players from `serverRoom.players`
 * @param dtSeconds - Frame delta in seconds
 * @param nowMs - Current monotonic time in milliseconds
 * @returns Projected `teammates`, `hasLivingTeammates`, and updated `gameplay`
 */
export function stepCoopPeersAndRevives(
  session: CoopWildsSession,
  game: GameplayState,
  actor: WandererState,
  rosterPlayers: ReadonlyArray<{ id: string; name: string }>,
  dtSeconds: number,
  nowMs = performance.now(),
  inHomeTown = false,
): {
  gameplay: GameplayState;
  hasLivingTeammates: boolean;
  teammates: CoopPartyMember[];
} {
  const dt = Math.min(0.1, Math.max(0, dtSeconds));
  const activeIds = new Set(rosterPlayers.map((p) => p.id));
  for (const peerId of Object.keys(session.remotePlayers)) {
    if (!activeIds.has(peerId)) {
      delete session.remotePlayers[peerId];
      session.peerTracks.delete(peerId);
      session.playbackClocks.delete(peerId);
    }
  }
  for (const clock of session.playbackClocks.values()) {
    advancePlayback(clock, nowMs);
  }

  const localAlive = game.runStatus === "playing" && actor.health > 0;

  const teammates: CoopPartyMember[] = [];
  let hasLivingTeammates = false;

  rosterPlayers.forEach((player, seatIndex) => {
    if (player.id === session.localPlayerId) return;
    const peer = session.remotePlayers[player.id];
    const color =
      COOP_SEAT_COLORS[seatIndex % COOP_SEAT_COLORS.length] ?? "#2563eb";
    if (!peer) {
      hasLivingTeammates = true;
      teammates.push({
        affinityPath: null,
        color,
        facing: 1,
        health: 100,
        id: player.id,
        level: 1,
        maxHealth: 100,
        name: player.name,
        position: inHomeTown
          ? getCoopHomeSpawnPoint(seatIndex)
          : getCoopOriginSpawnPoint(seatIndex),
        ready: true,
        reviveProgress: 0,
        status: "alive",
      });
      return;
    }

    const track = session.peerTracks.get(player.id);
    const playbackMs = session.playbackClocks.get(player.id)?.playbackMs;
    if (track && playbackMs != null) {
      peer.renderPosition = {
        ...stepMotionTrack(track, peer.renderPosition, playbackMs, dt),
      };
    }

    if (peer.state.status === "alive" || inHomeTown) {
      hasLivingTeammates = true;
    } else if (dt > 0) {
      const distToDowned = localAlive
        ? Math.hypot(
            actor.position.x - peer.renderPosition.x,
            actor.position.y - peer.renderPosition.y,
          )
        : Number.POSITIVE_INFINITY;
      if (distToDowned <= REVIVE_RADIUS) {
        const deltaProgress = dt / REVIVE_DURATION_SECONDS;
        const nextProg = Math.min(1, peer.state.reviveProgress + deltaProgress);
        peer.state = { ...peer.state, reviveProgress: nextProg };
        queueReviveProgress(session, peer.state.id, deltaProgress);

        if (nextProg >= 1) {
          session.recentlyRevivedUntilMs.set(peer.state.id, nowMs + 1_200);
          peer.state = {
            ...peer.state,
            health: Math.round(peer.state.maxHealth * REVIVE_RESTORE_HP_RATIO),
            reviveProgress: 0,
            status: "alive",
          };
          hasLivingTeammates = true;
          const revEv: WanderersCoopEvent = {
            eventId: nextCoopEventId(session, "rev-done"),
            kind: "player-revived",
            reviverId: session.localPlayerId,
            targetPlayerId: peer.state.id,
          };
          markEventProcessed(session, revEv.eventId);
          session.queuedEvents.push(revEv);
        }
      } else if (peer.state.reviveProgress > 0) {
        const otherHelperNear = rosterPlayers.some((other) => {
          if (other.id === session.localPlayerId || other.id === peer.state.id)
            return false;
          const allyPeer = session.remotePlayers[other.id];
          if (!allyPeer || allyPeer.state.status !== "alive") return false;
          return (
            Math.hypot(
              allyPeer.renderPosition.x - peer.renderPosition.x,
              allyPeer.renderPosition.y - peer.renderPosition.y,
            ) <=
            REVIVE_RADIUS + 0.35
          );
        });
        if (!otherHelperNear) {
          peer.state = {
            ...peer.state,
            reviveProgress: Math.max(0, peer.state.reviveProgress - dt * 0.25),
          };
        }
      }
    }

    teammates.push({
      activity: peer.state.activity,
      affinityPath: peer.state.affinityPath,
      color,
      evolutionFormId: peer.state.evolutionFormId ?? null,
      evolutionTier: peer.state.evolutionTier,
      facing: peer.state.facing,
      health: peer.state.health,
      id: peer.state.id,
      level: peer.state.level,
      maxHealth: peer.state.maxHealth,
      name: player.name,
      position: { ...peer.renderPosition },
      ready: true,
      reviveProgress: peer.state.reviveProgress,
      status: peer.state.status,
    });
  });

  // Decay local revive progress gently if no living teammate is inside our revive circle
  let nextGameplay = game;
  if (game.runStatus === "downed") {
    // Also covers every teammate leaving while we are down: nobody can revive us.
    if (!hasLivingTeammates) {
      nextGameplay = { ...game, runStatus: "dead" };
    } else {
      const anyReviverNear = teammates.some(
        (ally) =>
          ally.status === "alive" &&
          Math.hypot(
            ally.position.x - actor.position.x,
            ally.position.y - actor.position.y,
          ) <=
            REVIVE_RADIUS + 0.35,
      );
      if (!anyReviverNear && session.localReviveProgress > 0) {
        session.localReviveProgress = Math.max(
          0,
          session.localReviveProgress - dt * 0.25,
        );
      }
    }
  } else {
    session.localReviveProgress = 0;
  }

  return { gameplay: nextGameplay, hasLivingTeammates, teammates };
}

/**
 * Extracts the local player's authoritative recovery state from a compact
 * room snapshot, preferring rich `coopPlayers` state and falling back to
 * `roomState.members`.
 * @param snapshot - Recovery snapshot received on reconnect or sync
 * @param localPlayerId - Local player's room actor ID
 * @returns Normalized recovery state, or `null` if the player is absent
 */
export function extractLocalPlayerRecoveryState(
  snapshot: WanderersCompactSnapshot,
  localPlayerId: string,
): {
  affinityPath: "ember" | "frost" | "verdant" | null;
  evolutionFormId: string | null;
  evolutionTier: 0 | 1 | 2 | 3;
  facing: -1 | 1;
  health: number;
  level: number;
  mana: number;
  maxHealth: number;
  maxMana: number;
  name: string;
  position: GridPoint;
  status: "alive" | "downed";
} | null {
  const coopPlayer = snapshot.coopPlayers?.[localPlayerId];
  if (coopPlayer) {
    return {
      affinityPath: coopPlayer.affinityPath,
      evolutionFormId: coopPlayer.evolutionFormId ?? null,
      evolutionTier: coopPlayer.evolutionTier,
      facing: coopPlayer.facing,
      health: coopPlayer.health,
      level: coopPlayer.level,
      mana: coopPlayer.mana,
      maxHealth: coopPlayer.maxHealth,
      maxMana: coopPlayer.maxMana,
      name: coopPlayer.name,
      position: { ...coopPlayer.position },
      status: coopPlayer.status,
    };
  }
  const member = snapshot.roomState.members[localPlayerId];
  if (!member) return null;
  return {
    affinityPath: null,
    evolutionFormId: null,
    evolutionTier: 0,
    facing: member.facing,
    health: member.health,
    level: member.level,
    mana: member.mana,
    maxHealth: member.maxHealth,
    maxMana: member.maxMana,
    name: member.name,
    position: { ...member.position },
    status: member.status,
  };
}

/**
 * Projects remote players for the party HUD strip.
 * @param session - Active co-op session
 * @param teammates - Latest canvas teammates, the source of seat colors
 * @param rosterPlayers - Optional latest `serverRoom.players` roster for authoritative names
 * @returns HUD members plus a signature that changes only with visible values
 */
export function projectCoopPartyHud(
  session: CoopWildsSession,
  teammates: readonly CoopPartyMember[],
  rosterPlayers?: ReadonlyArray<{ id: string; name: string }>,
): { members: CoopPartyMember[]; signature: string } {
  const members = Object.values(session.remotePlayers).map((peer, index) => {
    const teammate = teammates.find((ally) => ally.id === peer.state.id);
    const rosterName = rosterPlayers?.find(
      (player) => player.id === peer.state.id,
    )?.name;
    return {
      activity: peer.state.activity,
      affinityPath: peer.state.affinityPath,
      color:
        teammate?.color ??
        COOP_SEAT_COLORS[index % COOP_SEAT_COLORS.length] ??
        "#2563eb",
      evolutionFormId: peer.state.evolutionFormId ?? null,
      evolutionTier: peer.state.evolutionTier,
      facing: peer.state.facing,
      health: peer.state.health,
      id: peer.state.id,
      level: peer.state.level,
      maxHealth: peer.state.maxHealth,
      name: rosterName || teammate?.name || peer.state.name,
      position: peer.renderPosition,
      ready: true,
      reviveProgress: peer.state.reviveProgress,
      status: peer.state.status,
    };
  });
  const signature = members
    .map(
      (member) =>
        `${member.id}:${member.name}:${member.health}/${member.maxHealth}:${member.level}:${member.status}:${member.color}`,
    )
    .join("|");
  return { members, signature };
}

/**
 * Diffs all local gameplay changes since `session.lastObservedGameplay`,
 * steps remote peer interpolation & revive channeling, and updates the
 * baseline so network changes never echo back as local events.
 * @param session - Active co-op session
 * @param currentGame - Gameplay state after local inputs & `stepGameplayLoop`
 * @param currentActor - Wanderer state after local movement & `stepGameplayLoop`
 * @param options - Host flag, roster players, frame `dtSeconds`, and captured enemy AoEs
 * @returns Updated `{ gameplay, hasLivingTeammates, teammates }`
 */
export function observeAndStepCoopTick(
  session: CoopWildsSession,
  currentGame: GameplayState,
  currentActor: WandererState,
  options: {
    capturedEnemyAoes?: ReadonlyArray<{
      beamEnd?: GridPoint;
      center: GridPoint;
      damage: number;
      radius: number;
      shape: "beam" | "circle";
    }>;
    dtSeconds: number;
    inHomeTown?: boolean;
    isHost: boolean;
    nowMs?: number;
    rosterPlayers: ReadonlyArray<{ id: string; name: string }>;
  },
): {
  gameplay: GameplayState;
  hasLivingTeammates: boolean;
  teammates: CoopPartyMember[];
} {
  if (!options.inHomeTown && session.lastObservedGameplay) {
    captureCoopGameplayDiff(
      session,
      session.lastObservedGameplay,
      currentGame,
      {
        capturedEnemyAoes: options.capturedEnemyAoes,
        isHost: options.isHost,
        nowMs: options.nowMs,
      },
    );
  }
  const nowMs = options.nowMs ?? performance.now();
  session.lastObservedAtMs = nowMs;
  trimQueuedEvents(session);
  const peerStep = stepCoopPeersAndRevives(
    session,
    currentGame,
    currentActor,
    options.rosterPlayers,
    options.dtSeconds,
    nowMs,
    Boolean(options.inHomeTown),
  );
  if (options.isHost || options.inHomeTown) {
    // Tracks from an earlier host are meaningless once we simulate enemies or chill in town.
    session.enemyTracks.clear();
  } else {
    peerStep.gameplay = stepEnemyPlayback(
      session,
      peerStep.gameplay,
      options.dtSeconds,
    );
  }
  session.lastObservedGameplay = peerStep.gameplay;
  return peerStep;
}

/**
 * Records local actions taken since the last frame before network state is
 * applied. Input handlers change gameplay between frames, so resetting the
 * baseline without this would silently drop hits, kills, and pickups.
 * @param session - Active co-op session
 * @param game - Current local gameplay state
 * @param isHost - Whether the local player is currently the room host
 */
function flushLocalGameplayDiff(
  session: CoopWildsSession,
  game: GameplayState,
  isHost: boolean,
): void {
  if (!session.lastObservedGameplay) return;
  captureCoopGameplayDiff(session, session.lastObservedGameplay, game, {
    isHost,
    nowMs: session.lastObservedAtMs,
  });
  session.lastObservedGameplay = game;
}

/**
 * Detects a world that arrived after a newer one from the same host.
 * @param session - Active co-op session
 * @param world - Incoming host world
 * @returns Whether the world should be ignored
 */
function isStaleWorld(
  session: CoopWildsSession,
  world: WanderersCoopWorldCheckpoint,
): boolean {
  if (session.lastWorldHostId !== world.hostId) return false;
  const behindBy = session.lastWorldTick - world.tick;
  return behindBy >= 0 && behindBy < STALE_TICK_WINDOW;
}

/**
 * Applies an incoming peer `WanderersCoopFrameBroadcast` onto the local session,
 * reconciling remote player state, shared gameplay events, and (for non-host
 * clients) the host's authoritative enemy/projectile/pickup checkpoint.
 * @param session - Active co-op session
 * @param game - Current local gameplay state
 * @param actor - Current local wanderer state
 * @param frame - Validated broadcast frame from a peer
 * @param isHost - Whether the local player is currently the room host
 * @param resolveCollision - World collision resolver
 * @param arrivedAtMs - Monotonic time the frame arrived
 * @returns Updated `{ gameplay, wanderer }`
 */
export function applyIncomingCoopFrame(
  session: CoopWildsSession,
  game: GameplayState,
  actor: WandererState,
  frame: WanderersCoopFrameBroadcast,
  isHost: boolean,
  resolveCollision: (point: GridPoint) => GridPoint = (p) => p,
  arrivedAtMs = performance.now(),
  inHomeTown = false,
): { gameplay: GameplayState; wanderer: WandererState } {
  if (!inHomeTown) {
    flushLocalGameplayDiff(session, game, isHost);
  }
  let workingGame = game;
  let workingActor = actor;

  // 1. Update remote player state
  const timing = recordFrameTiming(session, frame.player, arrivedAtMs);
  if (frame.player.id !== session.localPlayerId) {
    const existing = session.remotePlayers[frame.player.id];
    if (!existing || frame.player.seq >= existing.state.seq) {
      let track = session.peerTracks.get(frame.player.id);
      if (!track) {
        track = createMotionTrack(REMOTE_SNAP_DISTANCE);
        session.peerTracks.set(frame.player.id, track);
      }
      pushMotionSample(
        track,
        {
          position: { ...frame.player.position },
          sentAtMs: timing.sentAtMs,
          velocity:
            frame.player.status === "alive"
              ? { ...frame.player.velocity }
              : { x: 0, y: 0 },
        },
        timing.playbackMs,
      );
      const nextRenderPos = existing?.renderPosition ?? {
        ...frame.player.position,
      };
      const reviveGraceUntil =
        session.recentlyRevivedUntilMs.get(frame.player.id) ?? 0;
      if (frame.player.status === "alive") {
        session.recentlyRevivedUntilMs.delete(frame.player.id);
      }
      const ignoreStaleDowned =
        frame.player.status === "downed" &&
        existing?.state.status === "alive" &&
        reviveGraceUntil > arrivedAtMs;
      const localRevivingThisPeer =
        game.runStatus === "playing" &&
        actor.health > 0 &&
        Math.hypot(
          actor.position.x - nextRenderPos.x,
          actor.position.y - nextRenderPos.y,
        ) <=
          REVIVE_RADIUS + 0.35;
      const nextReviveProgress =
        existing &&
        existing.state.status === "downed" &&
        frame.player.status === "downed" &&
        localRevivingThisPeer
          ? Math.max(existing.state.reviveProgress, frame.player.reviveProgress)
          : frame.player.reviveProgress;
      session.remotePlayers[frame.player.id] = {
        renderPosition: nextRenderPos,
        state: ignoreStaleDowned
          ? {
              ...frame.player,
              health: existing.state.health,
              reviveProgress: 0,
              status: "alive",
            }
          : { ...frame.player, reviveProgress: nextReviveProgress },
      };

      // Broadcast hand-drawn in-world Evolution burst VFX when a teammate evolves!
      const evolvedTierUp =
        existing !== undefined &&
        frame.player.evolutionTier > existing.state.evolutionTier &&
        frame.player.affinityPath !== null;
      const evolvedFormChange =
        existing !== undefined &&
        frame.player.evolutionTier >= existing.state.evolutionTier &&
        Boolean(frame.player.evolutionFormId) &&
        frame.player.evolutionFormId !== existing.state.evolutionFormId &&
        frame.player.affinityPath !== null;
      if ((evolvedTierUp || evolvedFormChange) && frame.player.affinityPath) {
        const tier = Math.max(
          1,
          Math.min(3, frame.player.evolutionTier || 1),
        ) as ActiveEvolutionTier;
        const spec = getEvolutionTierSpec(
          frame.player.affinityPath,
          tier,
          frame.player.evolutionFormId,
        );
        const fxId = workingGame.nextEffectId;
        workingGame = {
          ...workingGame,
          activeEffects: [
            ...workingGame.activeEffects,
            {
              affinity: frame.player.affinityPath,
              angle: 0,
              color: spec.color,
              durationSeconds: 1.65,
              id: `coop-evo-${frame.player.id}-${fxId}`,
              kind: "evolution",
              origin: { ...nextRenderPos },
              radius: 4.8,
              remainingSeconds: 1.65,
            },
          ],
          floatingTexts: [
            ...workingGame.floatingTexts,
            {
              color: spec.color,
              durationSeconds: 1.5,
              emphasis: "heavy",
              id: `coop-evo-txt-${frame.player.id}-${fxId + 1}`,
              point: { x: nextRenderPos.x, y: nextRenderPos.y + 0.65 },
              remainingSeconds: 1.5,
              text: `${frame.player.name} EVOLVED · ${spec.name.toUpperCase()}!`,
            },
          ],
          nextEffectId: fxId + 2,
        };
      }
    }
  }

  if (inHomeTown) {
    session.lastObservedGameplay = workingGame;
    return { gameplay: workingGame, wanderer: workingActor };
  }

  // 2. Apply discrete co-op events idempotently
  for (const ev of frame.events) {
    if (!markEventProcessed(session, ev.eventId)) {
      continue;
    }
    const applied = applySingleCoopEvent(
      session,
      workingGame,
      workingActor,
      ev,
      isHost,
      resolveCollision,
    );
    workingGame = applied.gameplay;
    workingActor = applied.wanderer;
  }

  // 3. Reconcile host world checkpoint on non-host clients
  if (
    !isHost &&
    frame.world &&
    frame.world.hostId !== session.localPlayerId &&
    !isStaleWorld(session, frame.world)
  ) {
    workingGame = applyHostWorldCheckpoint(
      session,
      workingGame,
      frame.world,
      timing,
      workingActor.position,
    );
  }

  // 4. Mirror room-level wipe/victory phase
  if (frame.phase === "wiped" && workingGame.runStatus !== "dead") {
    workingGame = { ...workingGame, runStatus: "dead" };
  } else if (frame.phase === "victory" && workingGame.runStatus === "playing") {
    workingGame = {
      ...workingGame,
      runStats: { ...workingGame.runStats, bossDefeated: true },
      runStatus: "victory",
    };
  }

  session.lastObservedGameplay = workingGame;
  return { gameplay: workingGame, wanderer: workingActor };
}

/**
 * Hydrates a newly joined or reconnected client from a recovery snapshot's
 * `coopPlayers` and `coopWorld` fields.
 * @param session - Active co-op session
 * @param game - Current local gameplay state
 * @param snapshot - Recovery snapshot from `startRun` or `requestSync`
 * @param isHost - Whether the local player is currently the room host
 * @returns Reconciled gameplay state
 */
export function applyCoopRecoverySnapshot(
  session: CoopWildsSession,
  game: GameplayState,
  snapshot: WanderersCompactSnapshot,
  isHost: boolean,
): GameplayState {
  flushLocalGameplayDiff(session, game, isHost);
  if (snapshot.coopPlayers) {
    for (const [id, pState] of Object.entries(snapshot.coopPlayers)) {
      if (id === session.localPlayerId) continue;
      const existing = session.remotePlayers[id];
      if (existing && existing.state.seq >= pState.seq) continue;
      session.remotePlayers[id] = {
        renderPosition: existing?.renderPosition ?? { ...pState.position },
        state: { ...pState },
      };
    }
  }
  // A host who reloaded has a fresh seeded world and must adopt the saved one.
  const hostNeedsWorld = isHost && session.hostTick === 0;
  if (
    snapshot.coopWorld &&
    (hostNeedsWorld || !isHost) &&
    !isStaleWorld(session, snapshot.coopWorld)
  ) {
    const recoveryPos = snapshot.coopPlayers?.[session.localPlayerId]
      ?.position ?? { ...WILDS_ORIGIN_SPAWN };
    const reconciled = applyHostWorldCheckpoint(
      session,
      game,
      snapshot.coopWorld,
      null,
      recoveryPos,
    );
    session.lastObservedGameplay = reconciled;
    return reconciled;
  }
  session.lastObservedGameplay = game;
  return game;
}

/**
 * Gives the whole party a boss's outcome no matter who landed the final hit, so
 * progression gates open and victory triggers for everyone together.
 * @param game - Current local gameplay state
 * @param enemy - Enemy the party just defeated
 * @returns Gameplay with the encounter recorded, or the same reference
 */
function shareBossOutcome(
  game: GameplayState,
  enemy: EnemyInstance,
): GameplayState {
  if (!enemy.isBoss) return game;
  const defeatedEncounterIds = [...(game.defeatedEncounterIds ?? [])];
  const wasDefeated = game.runStats.bossDefeated;
  const outcome = recordDefeatedBossOutcome(
    enemy,
    defeatedEncounterIds,
    wasDefeated,
  );
  const isNewVictory = outcome.bossDefeated && !wasDefeated;
  return {
    ...game,
    defeatedEncounterIds,
    runStats: { ...game.runStats, bossDefeated: outcome.bossDefeated },
    runStatus:
      isNewVictory && game.runStatus === "playing" ? "victory" : game.runStatus,
    toast: outcome.toast ?? game.toast,
  };
}

function applySingleCoopEvent(
  session: CoopWildsSession,
  game: GameplayState,
  actor: WandererState,
  ev: WanderersCoopEvent,
  isHost: boolean,
  resolveCollision: (point: GridPoint) => GridPoint,
): { gameplay: GameplayState; wanderer: WandererState } {
  if (ev.kind === "damage-enemy") {
    const prevAck = session.ackedDamageSeqByActor[ev.attackerId] ?? 0;
    if (ev.seq > prevAck) {
      session.ackedDamageSeqByActor[ev.attackerId] = ev.seq;
    }
    if (!isHost) {
      return { gameplay: game, wanderer: actor };
    }

    const idx = game.enemies.findIndex((e) => e.id === ev.enemyId);
    if (idx === -1) {
      return { gameplay: game, wanderer: actor };
    }
    const target = game.enemies[idx];
    if (!target) {
      return { gameplay: game, wanderer: actor };
    }

    if (
      isBossDormant(target) ||
      (target.isBoss &&
        target.bossActivated &&
        (target.bossRevealSeconds ?? 0) > 0) ||
      target.bossRuntime?.pylonEnemyIds.length ||
      (target.bossRuntime?.invulnerableTransitionSeconds ?? 0) > 0
    )
      return { gameplay: game, wanderer: actor };
    const isImmortalDummy = Boolean(
      target.construct?.interactionTraits.includes("target-dummy"),
    );
    let nextHp = Math.max(
      isImmortalDummy ? 1 : 0,
      target.health - Math.max(0, ev.damage),
    );
    if (
      nextHp <= 0 &&
      target.bossConstruct?.phases
        .slice(1)
        .some((p) => p.transition === "rebirth-bar") &&
      !target.bossRuntime?.rebirthTriggered
    ) {
      nextHp = 1;
    }

    let nextPos = target.position;
    if (ev.knockbackDir && (ev.knockbackDist ?? 0) > 0 && !target.isBoss) {
      nextPos = resolveCollision({
        x: target.position.x + ev.knockbackDir.x * (ev.knockbackDist ?? 0),
        y: target.position.y + ev.knockbackDir.y * (ev.knockbackDist ?? 0),
      });
    }

    const nextId = game.nextEffectId + 1;
    const floatingTexts = [
      ...game.floatingTexts,
      {
        color: ev.isCrit ? "#facc15" : "#fffaf0",
        durationSeconds: 0.72,
        emphasis: (ev.isCrit ? "heavy" : "normal") as "heavy" | "normal",
        id: `coop-dmg-txt-${ev.eventId}`,
        point: { x: target.position.x, y: target.position.y + 0.35 },
        remainingSeconds: 0.72,
        text: ev.isCrit ? `-${ev.damage}!` : `-${ev.damage}`,
      },
    ];

    if (nextHp <= 0) {
      const nextIdRef = { value: nextId };
      const remainingEnemies = [
        ...game.enemies.filter((e) => e.id !== target.id),
        ...createSplitChildren(target, resolveCollision, nextIdRef),
      ];
      session.defeatedEnemyIds.add(target.id);
      const xpReward = enemyKillXp(target);

      const activeEffects = [
        ...game.activeEffects,
        {
          affinity: null,
          angle: 0,
          color: "#ef4444",
          durationSeconds: 0.32,
          id: `coop-death-${ev.eventId}`,
          kind: "death" as const,
          origin: { ...target.position },
          radius: 1.15,
          remainingSeconds: 0.32,
        },
      ];

      const gearDrops = rollWildsCombatGearDrops(
        game.wildsSeed ?? 1,
        target.id,
        target.position,
        target.isBoss,
        Boolean(target.isAlpha),
        resolveCollision,
      );
      let updatedGame: GameplayState = {
        ...game,
        activeEffects,
        enemies: remainingEnemies,
        floatingTexts,
        ...(gearDrops.gems.length > 0
          ? { gemPickups: [...(game.gemPickups ?? []), ...gearDrops.gems] }
          : {}),
        lootPickups: [
          ...(game.lootPickups ?? []),
          ...rollWildsSpoils(
            game.wildsSeed ?? 1,
            target.id,
            target.position,
            target.isBoss,
            Boolean(target.isAlpha),
            resolveCollision,
          ),
        ],
        nextEffectId: nextIdRef.value,
        ...(gearDrops.weapons.length > 0
          ? {
              weaponPickups: [
                ...(game.weaponPickups ?? []),
                ...gearDrops.weapons,
              ],
            }
          : {}),
      };
      updatedGame = shareBossOutcome(updatedGame, target);
      let updatedActor = actor;
      if (!session.creditedEnemyKills.has(target.id)) {
        session.creditedEnemyKills.add(target.id);
        const xpRes = grantSharedKillXp(
          updatedGame,
          actor.position,
          xpReward,
          Boolean(target.isAlpha),
        );
        updatedGame = xpRes.gameplay;
        if (xpRes.healAmount > 0 && updatedGame.runStatus === "playing") {
          updatedActor = {
            ...actor,
            health: Math.min(
              updatedGame.stats.maxHealth,
              actor.health + xpRes.healAmount,
            ),
            maxHealth: updatedGame.stats.maxHealth,
          };
        }
      }

      const killEv: WanderersCoopEvent = {
        ...(target.encounterId ? { encounterId: target.encounterId } : {}),
        enemyId: target.id,
        eventId: nextCoopEventId(session, "kill"),
        isAlpha: Boolean(target.isAlpha),
        isBoss: Boolean(target.isBoss),
        killerId: ev.attackerId,
        kind: "enemy-killed",
        position: { ...target.position },
        xpReward,
      };
      markEventProcessed(session, killEv.eventId);
      session.queuedEvents.push(killEv);

      return { gameplay: updatedGame, wanderer: updatedActor };
    }

    const updatedEnemy: EnemyInstance = {
      ...target,
      bleedDamagePerSecond: Math.max(
        target.bleedDamagePerSecond,
        ev.bleedDps ?? 0,
      ),
      bleedRemainingSeconds: Math.max(
        target.bleedRemainingSeconds,
        ev.bleedSeconds ?? 0,
      ),
      bossActivated: target.isBoss ? true : target.bossActivated,
      burnDamagePerSecond: Math.max(
        target.burnDamagePerSecond,
        ev.burnDps ?? 0,
      ),
      burnRemainingSeconds: Math.max(
        target.burnRemainingSeconds,
        ev.burnSeconds ?? 0,
      ),
      chillRemainingSeconds: Math.max(
        target.chillRemainingSeconds,
        ev.chillSeconds ?? 0,
      ),
      health: nextHp,
      hitFlashSeconds: 0.2,
      poisonDamagePerSecond: Math.max(
        target.poisonDamagePerSecond,
        ev.poisonDps ?? 0,
      ),
      poisonRemainingSeconds: Math.max(
        target.poisonRemainingSeconds,
        ev.poisonSeconds ?? 0,
      ),
      poisonStacks: Math.min(
        5,
        Math.max(target.poisonStacks, ev.poisonStacks ?? 0),
      ),
      position: nextPos,
      stunRemainingSeconds: Math.max(
        target.stunRemainingSeconds,
        ev.stunSeconds ?? 0,
      ),
    };
    const nextEnemies = [...game.enemies];
    nextEnemies[idx] = updatedEnemy;
    return {
      gameplay: {
        ...game,
        enemies: nextEnemies,
        floatingTexts,
        nextEffectId: nextId,
      },
      wanderer: actor,
    };
  }

  if (ev.kind === "awaken-boss") {
    const nextEnemies = game.enemies.map((e) =>
      e.id === ev.enemyId && isBossDormant(e)
        ? {
            ...e,
            bossActivated: true,
            bossRevealSeconds: BOSS_REVEAL_DURATION_SECONDS,
          }
        : e,
    );
    return {
      gameplay: { ...game, enemies: nextEnemies },
      wanderer: actor,
    };
  }

  if (ev.kind === "enemy-killed") {
    session.defeatedEnemyIds.add(ev.enemyId);
    const locallyKilled = session.locallyKilledEnemies.get(ev.enemyId);
    session.locallyKilledEnemies.delete(ev.enemyId);
    session.enemyTracks.delete(ev.enemyId);
    const killedEnemy =
      game.enemies.find((e) => e.id === ev.enemyId) ?? locallyKilled;
    const hadEnemy = game.enemies.some((e) => e.id === ev.enemyId);
    const remainingEnemies = hadEnemy
      ? game.enemies.filter((e) => e.id !== ev.enemyId)
      : game.enemies;
    const activeEffects = hadEnemy
      ? [
          ...game.activeEffects,
          {
            affinity: null,
            angle: 0,
            color: "#ef4444",
            durationSeconds: 0.32,
            id: `coop-death-${ev.eventId}`,
            kind: "death" as const,
            origin: { ...ev.position },
            radius: 1.15,
            remainingSeconds: 0.32,
          },
        ]
      : game.activeEffects;

    let updatedGame: GameplayState = {
      ...game,
      activeEffects,
      enemies: remainingEnemies,
    };
    if (killedEnemy) {
      updatedGame = shareBossOutcome(updatedGame, killedEnemy);
    } else if (ev.encounterId) {
      const prevEncounters = updatedGame.defeatedEncounterIds ?? [];
      if (!prevEncounters.includes(ev.encounterId)) {
        updatedGame = {
          ...updatedGame,
          defeatedEncounterIds: [...prevEncounters, ev.encounterId],
        };
      }
    }
    let updatedActor = actor;

    if (!session.creditedEnemyKills.has(ev.enemyId)) {
      session.creditedEnemyKills.add(ev.enemyId);
      const xpRes = grantSharedKillXp(
        updatedGame,
        actor.position,
        ev.xpReward,
        ev.isAlpha,
      );
      updatedGame = xpRes.gameplay;
      if (xpRes.healAmount > 0 && updatedGame.runStatus === "playing") {
        updatedActor = {
          ...actor,
          health: Math.min(
            updatedGame.stats.maxHealth,
            actor.health + xpRes.healAmount,
          ),
          maxHealth: updatedGame.stats.maxHealth,
        };
      }
    }
    return { gameplay: updatedGame, wanderer: updatedActor };
  }

  if (ev.kind === "pickup-collected") {
    const alreadyCollected = session.collectedPickupIds.has(ev.pickupId);
    session.droppedPickups.delete(ev.pickupId);
    if (!alreadyCollected && ev.collectorId !== session.localPlayerId) {
      return applySharedRemotePickup(session, game, actor, ev);
    }
    session.collectedPickupIds.add(ev.pickupId);
    return {
      gameplay: removePickupById(game, ev.pickupId),
      wanderer: actor,
    };
  }

  if (ev.kind === "pickup-dropped") {
    if (
      session.collectedPickupIds.has(ev.drop.pickupId) ||
      session.locallyCollectedBossDropIds.has(ev.drop.pickupId)
    ) {
      return { gameplay: game, wanderer: actor };
    }
    session.droppedPickups.set(ev.drop.pickupId, ev.drop);
    return {
      gameplay: insertDroppedPickup(game, ev.drop),
      wanderer: actor,
    };
  }

  if (ev.kind === "revive-progress") {
    if (
      ev.targetPlayerId === session.localPlayerId &&
      game.runStatus === "downed"
    ) {
      session.localReviveProgress = Math.min(
        1,
        session.localReviveProgress + Math.max(0, ev.deltaProgress),
      );
      if (session.localReviveProgress >= 1) {
        return reviveLocalPlayer(session, game, actor, ev.eventId);
      }
    } else {
      const peer = session.remotePlayers[ev.targetPlayerId];
      if (peer && peer.state.status === "downed") {
        peer.state = {
          ...peer.state,
          reviveProgress: Math.min(
            1,
            peer.state.reviveProgress + Math.max(0, ev.deltaProgress),
          ),
        };
      }
    }
    return { gameplay: game, wanderer: actor };
  }

  if (ev.kind === "player-revived") {
    if (ev.targetPlayerId === session.localPlayerId) {
      return reviveLocalPlayer(session, game, actor, ev.eventId);
    }
    session.recentlyRevivedUntilMs.set(
      ev.targetPlayerId,
      performance.now() + 1_200,
    );
    const peer = session.remotePlayers[ev.targetPlayerId];
    if (peer) {
      peer.state = {
        ...peer.state,
        health: Math.max(
          peer.state.health,
          Math.round(peer.state.maxHealth * REVIVE_RESTORE_HP_RATIO),
        ),
        reviveProgress: 0,
        status: "alive",
      };
    }
    return { gameplay: game, wanderer: actor };
  }

  if (ev.kind === "vfx-cast") {
    if (ev.actorId === session.localPlayerId) {
      return { gameplay: game, wanderer: actor };
    }
    if (ev.effectKind === "slash" || ev.effectKind === "nova") {
      return {
        gameplay: {
          ...game,
          activeEffects: [
            ...game.activeEffects.slice(-48),
            {
              affinity: ev.affinity,
              angle: ev.angle,
              color: ev.color,
              durationSeconds: ev.variant === "finisher" ? 0.3 : 0.24,
              id: `coop-vfx-${ev.eventId}`,
              kind: ev.effectKind,
              origin: { ...ev.origin },
              radius: ev.radius,
              remainingSeconds: ev.variant === "finisher" ? 0.3 : 0.24,
              sweepDirection: 1,
              variant: ev.variant,
              ...(ev.visualSlot
                ? {
                    visualParticleSlot: ev.visualSlot,
                    visualSourceKey: "player-ability",
                  }
                : {}),
              weaponKind: ev.weaponKind as never,
            },
          ],
        },
        wanderer: actor,
      };
    }
    if (ev.effectKind === "projectile") {
      const speed = 13.5;
      const range = ev.range ?? 9.5;
      return {
        gameplay: {
          ...game,
          playerProjectiles: [
            ...game.playerProjectiles.slice(-40),
            {
              affinity: ev.affinity,
              angle: ev.angle,
              baseSpeed: speed,
              boomerang: null,
              chain: null,
              chainRemaining: 0,
              chargeRatio: 0,
              color: ev.color,
              damage: 0,
              distanceTraveled: 0,
              elapsedSeconds: 0,
              hitCooldowns: {},
              hitEnemyIds: [],
              homing: ev.homing
                ? { acquireRadius: 9, turnRateRadPerSec: 8 }
                : null,
              id: `coop-proj-${ev.eventId}`,
              isSplitChild: false,
              maxLifetimeSeconds: 1.4,
              maxRange: range,
              orbit: null,
              orbitAngle: 0,
              ownerActorId: ev.actorId,
              phase: "outbound",
              pierceRemaining: 0,
              position: { ...ev.origin },
              radius: ev.radius,
              recall: null,
              speed,
              split: null,
              trail: [{ ...ev.origin }],
              velocity: {
                x: Math.cos(ev.angle) * speed,
                y: Math.sin(ev.angle) * speed,
              },
            },
          ],
        },
        wanderer: actor,
      };
    }
    if (ev.effectKind === "beam" && ev.beamTarget && game.powerLab) {
      const filteredCues = game.powerLab.visualCues.filter(
        (c) => c.id !== `coop-beam-${ev.actorId}`,
      );
      return {
        gameplay: {
          ...game,
          powerLab: {
            ...game.powerLab,
            visualCues: [
              ...filteredCues,
              {
                color: ev.color,
                durationSeconds: 0.16,
                id: `coop-beam-${ev.actorId}`,
                kind: "beam",
                layer: "travel",
                origin: { ...ev.origin },
                progress: 0.6,
                radius: ev.beamWidth ?? 0.35,
                remainingSeconds: 0.16,
                target: { ...ev.beamTarget },
              },
            ],
          },
        },
        wanderer: actor,
      };
    }
    return { gameplay: game, wanderer: actor };
  }

  if (ev.kind === "enemy-aoe" && !isHost) {
    let updatedGame = game;
    if (ev.shape === "circle") {
      updatedGame = {
        ...updatedGame,
        activeEffects: [
          ...updatedGame.activeEffects.slice(-48),
          {
            affinity: null,
            angle: 0,
            color: "#ef4444",
            durationSeconds: 0.34,
            id: `coop-eaoe-${ev.eventId}`,
            kind: "nova",
            origin: { ...ev.center },
            radius: ev.radius,
            remainingSeconds: 0.34,
          },
        ],
      };
    } else if (ev.beamEnd && updatedGame.powerLab) {
      updatedGame = {
        ...updatedGame,
        powerLab: {
          ...updatedGame.powerLab,
          visualCues: [
            ...updatedGame.powerLab.visualCues.slice(-24),
            {
              color: "#ef4444",
              durationSeconds: 0.22,
              id: `coop-ebeam-${ev.eventId}`,
              kind: "beam",
              layer: "travel",
              origin: { ...ev.center },
              progress: 0.85,
              radius: ev.radius,
              remainingSeconds: 0.22,
              target: { ...ev.beamEnd },
            },
          ],
        },
      };
    }
    if (
      updatedGame.runStatus !== "playing" ||
      actor.dodgeRemainingSeconds > 0 ||
      updatedGame.playerInvulnSeconds > 0
    ) {
      return { gameplay: updatedGame, wanderer: actor };
    }
    let hit = false;
    if (ev.shape === "circle") {
      const d = Math.hypot(
        actor.position.x - ev.center.x,
        actor.position.y - ev.center.y,
      );
      hit = d <= ev.radius + 0.38;
    } else if (ev.beamEnd) {
      const d = distToSegment(actor.position, ev.center, ev.beamEnd);
      hit = d <= ev.radius + 0.38;
    }
    if (!hit) {
      return { gameplay: updatedGame, wanderer: actor };
    }
    const reducedDmg = damageAfterArmor(ev.damage, updatedGame.stats.defense);
    const nextHp = Math.max(0, actor.health - reducedDmg);
    const hasLivingAlly = Object.values(session.remotePlayers).some(
      (p) => p.state.status === "alive",
    );
    let nextStatus: GameplayState["runStatus"] = updatedGame.runStatus;
    if (nextHp <= 0) {
      nextStatus = hasLivingAlly ? "downed" : "dead";
    }
    return {
      gameplay: {
        ...updatedGame,
        floatingTexts: [
          ...updatedGame.floatingTexts,
          {
            color: "#ef4444",
            durationSeconds: 0.75,
            emphasis: "player-hurt",
            id: `coop-aoe-hurt-${ev.eventId}`,
            point: { x: actor.position.x, y: actor.position.y + 0.4 },
            remainingSeconds: 0.75,
            text: `-${reducedDmg}`,
          },
        ],
        playerHurtFlashSeconds: 0.22,
        playerInvulnSeconds: 0.45,
        runStatus: nextStatus,
      },
      wanderer: {
        ...actor,
        health: nextHp,
      },
    };
  }

  return { gameplay: game, wanderer: actor };
}

function reviveLocalPlayer(
  session: CoopWildsSession,
  game: GameplayState,
  actor: WandererState,
  eventId: string,
): { gameplay: GameplayState; wanderer: WandererState } {
  session.localReviveProgress = 0;
  const restoredHp = Math.max(
    1,
    Math.round(game.stats.maxHealth * REVIVE_RESTORE_HP_RATIO),
  );
  return {
    gameplay: {
      ...game,
      activeEffects: [
        ...game.activeEffects,
        {
          affinity: null,
          angle: 0,
          color: "#22c55e",
          durationSeconds: 0.45,
          id: `coop-rev-ring-${eventId}`,
          kind: "levelup",
          origin: { ...actor.position },
          radius: 1.8,
          remainingSeconds: 0.45,
        },
      ],
      floatingTexts: [
        ...game.floatingTexts,
        {
          color: "#22c55e",
          durationSeconds: 1.1,
          emphasis: "heavy",
          id: `coop-rev-txt-${eventId}`,
          point: { x: actor.position.x, y: actor.position.y + 0.6 },
          remainingSeconds: 1.1,
          text: "REVIVED!",
        },
      ],
      playerInvulnSeconds: 1.2,
      runStatus: "playing",
    },
    wanderer: {
      ...actor,
      health: restoredHp,
      maxHealth: game.stats.maxHealth,
    },
  };
}

/**
 * Buffers host enemy motion, marking unlisted enemies as standing still.
 * @param session - Active non-host co-op session
 * @param world - Incoming host world
 * @param timing - Timing of the frame that carried the world
 */
function bufferEnemyMotion(
  session: CoopWildsSession,
  world: WanderersCoopWorldCheckpoint,
  timing: FrameTiming,
  localById: ReadonlyMap<string, EnemyInstance>,
): void {
  for (const enemy of world.enemies) {
    let track = session.enemyTracks.get(enemy.id);
    if (!track) {
      const local = localById.get(enemy.id);
      const stationary =
        !enemy.velocity &&
        local !== undefined &&
        Math.abs(local.position.x - enemy.position.x) < 1e-2 &&
        Math.abs(local.position.y - enemy.position.y) < 1e-2;
      if (stationary) continue;
      track = createMotionTrack(ENEMY_SNAP_DISTANCE);
      session.enemyTracks.set(enemy.id, track);
    }
    pushMotionSample(
      track,
      {
        position: { ...enemy.position },
        sentAtMs: timing.sentAtMs,
        velocity: enemy.velocity ? { ...enemy.velocity } : { x: 0, y: 0 },
      },
      timing.playbackMs,
    );
  }
  // Listed enemies already hold this timestamp, so only the others change.
  for (const track of session.enemyTracks.values()) {
    holdMotion(track, timing.sentAtMs, timing.playbackMs);
  }
}

/**
 * Applies the host's world to a client.
 * @param session - Active co-op session
 * @param game - Current local gameplay state
 * @param world - Host world, complete or partial
 * @param timing - Live frame timing, or `null` for a stored recovery world
 * @returns Reconciled gameplay state
 */
function applyHostWorldCheckpoint(
  session: CoopWildsSession,
  game: GameplayState,
  world: WanderersCoopWorldCheckpoint,
  timing: FrameTiming | null,
  localPlayerPos: GridPoint = { ...WILDS_ORIGIN_SPAWN },
): GameplayState {
  const localById = new Map(game.enemies.map((e) => [e.id, e]));
  if (session.lastWorldHostId !== world.hostId) session.enemyTracks.clear();
  if (timing) bufferEnemyMotion(session, world, timing, localById);
  session.lastWorldHostId = world.hostId;
  session.lastWorldTick = world.tick;
  // Continue the same tick sequence if this client is promoted to host later.
  session.hostTick = Math.max(session.hostTick, world.tick);

  // Prune acknowledged client damage entries so enemy HP never rubber-bands
  const ackedSeq = world.ackedDamageSeqByActor[session.localPlayerId] ?? 0;
  session.pendingClientDamage = session.pendingClientDamage.filter(
    (entry) => entry.seq > ackedSeq,
  );
  const unackedByEnemy = new Map<string, number>();
  for (const entry of session.pendingClientDamage) {
    unackedByEnemy.set(
      entry.enemyId,
      (unackedByEnemy.get(entry.enemyId) ?? 0) + entry.damage,
    );
  }

  for (const id of world.defeatedEnemyIds) {
    session.defeatedEnemyIds.add(id);
  }
  for (const id of world.collectedPickupIds) {
    session.collectedPickupIds.add(id);
    session.droppedPickups.delete(id);
  }

  const spawnedById = new Map(
    (world.spawnedEnemies ?? []).map((spawned) => [spawned.id, spawned]),
  );
  const reconciledEnemies: EnemyInstance[] = [];

  for (const hostEnemy of world.enemies) {
    if (session.defeatedEnemyIds.has(hostEnemy.id)) {
      continue;
    }
    const existing =
      localById.get(hostEnemy.id) ??
      session.locallyKilledEnemies.get(hostEnemy.id) ??
      createSpawnedEnemy(spawnedById.get(hostEnemy.id), hostEnemy);
    if (!existing) {
      continue;
    }
    const unackedDmg = unackedByEnemy.get(hostEnemy.id) ?? 0;
    const effectiveHp = Math.max(0, hostEnemy.health - unackedDmg);
    if (effectiveHp <= 0) {
      if (!session.locallyKilledEnemies.has(hostEnemy.id)) {
        session.locallyKilledEnemies.set(hostEnemy.id, existing);
      }
      continue;
    }
    session.locallyKilledEnemies.delete(hostEnemy.id);

    // Playback moves tracked enemies; a stored world has no motion to play.
    const nextPosition = session.enemyTracks.has(hostEnemy.id)
      ? existing.position
      : { ...hostEnemy.position };

    let nextConstruct = existing.construct;
    let nextBossRuntime = existing.bossRuntime;
    if (
      existing.bossConstruct &&
      existing.bossRuntime &&
      hostEnemy.bossPhaseIndex !== undefined &&
      hostEnemy.bossPhaseIndex !== existing.bossRuntime.activePhaseIndex
    ) {
      nextConstruct = projectBossPhaseToEnemyConstruct(
        existing.bossConstruct,
        hostEnemy.bossPhaseIndex,
      );
      nextBossRuntime = {
        ...existing.bossRuntime,
        activePhaseIndex: hostEnemy.bossPhaseIndex,
        rebirthTriggered: Boolean(hostEnemy.bossRebirthTriggered),
      };
    }

    const guard = hostEnemy.bossGuard;
    if (nextBossRuntime && guard) {
      let nextMechanic: BossActiveMechanic | null = null;
      if (guard.mechanic && typeof guard.mechanic.kind === "string") {
        const incomingMech = guard.mechanic as unknown as BossActiveMechanic;
        const prevMech = nextBossRuntime.activeMechanic;
        // Keep local 60fps countdown smooth when the same signature move is running.
        if (
          prevMech &&
          prevMech.kind === incomingMech.kind &&
          "remainingSeconds" in prevMech &&
          "remainingSeconds" in incomingMech &&
          Math.abs(prevMech.remainingSeconds - incomingMech.remainingSeconds) <
            0.22
        ) {
          nextMechanic = {
            ...incomingMech,
            remainingSeconds: Math.min(
              prevMech.remainingSeconds,
              incomingMech.remainingSeconds,
            ),
          } as BossActiveMechanic;
        } else {
          nextMechanic = incomingMech;
        }
      }
      nextBossRuntime = {
        ...nextBossRuntime,
        activeMechanic: nextMechanic,
        chargingRoar: guard.chargingRoar,
        elapsedFightSeconds: guard.elapsed,
        invulnerableTransitionSeconds: guard.transition,
        nextSlotIndex: guard.slot,
        postureMeter: guard.posture,
        pylonEnemyIds: guard.pylons,
        vulnerableRemainingSeconds: guard.vulnerable,
      };
    }

    let nextBehaviorState = existing.behaviorState;
    if (nextBehaviorState) {
      const b = hostEnemy.behavior;
      const targetPhase =
        (b?.phase as EnemyBehaviorPhase | undefined) ?? "active";
      const keepSmoothPhaseTimer =
        nextBehaviorState.phase === targetPhase &&
        targetPhase !== "active" &&
        b?.phaseRemaining !== undefined &&
        Math.abs(nextBehaviorState.phaseRemainingSeconds - b.phaseRemaining) <
          0.22;
      nextBehaviorState = {
        ...nextBehaviorState,
        enraged: Boolean(b?.enraged),
        isInvulnerableShell: Boolean(b?.shell),
        isUntargetable: Boolean(b?.untargetable),
        nextPowerSlotIndex: b?.slot ?? 0,
        phase: targetPhase,
        phaseDurationSeconds:
          b?.phaseDuration ??
          (targetPhase === "active"
            ? 0
            : nextBehaviorState.phaseDurationSeconds),
        phaseRemainingSeconds: keepSmoothPhaseTimer
          ? Math.min(
              nextBehaviorState.phaseRemainingSeconds,
              b?.phaseRemaining ?? 0,
            )
          : (b?.phaseRemaining ?? 0),
        phaseTargetPos: b?.phaseTarget ? { ...b.phaseTarget } : null,
        shieldAngleRad: b?.shieldAngle ?? nextBehaviorState.shieldAngleRad,
      };
    }

    const latenessSeconds = (timing?.latenessMs ?? 0) / 1000;
    let nextBossRevealSeconds = existing.bossRevealSeconds;
    if (hostEnemy.bossRevealSeconds !== undefined) {
      const adjusted = Math.max(
        0,
        hostEnemy.bossRevealSeconds - latenessSeconds,
      );
      nextBossRevealSeconds =
        !existing.bossActivated || existing.bossRevealSeconds === undefined
          ? adjusted
          : Math.min(existing.bossRevealSeconds, adjusted);
    } else if (
      hostEnemy.bossActivated &&
      (existing.bossRevealSeconds ?? 0) > 0
    ) {
      // Host finished the awakening cutscene; let the final beat complete without stalling.
      nextBossRevealSeconds = Math.min(existing.bossRevealSeconds ?? 0, 0.18);
    }

    const nextTelegraphRemaining = hostEnemy.telegraphRemainingSeconds ?? 0;
    reconciledEnemies.push({
      ...existing,
      behaviorState: nextBehaviorState,
      bossActivated: Boolean(hostEnemy.bossActivated ?? existing.bossActivated),
      bossRevealSeconds: nextBossRevealSeconds,
      bossRuntime: nextBossRuntime,
      burnRemainingSeconds: hostEnemy.burnRemainingSeconds ?? 0,
      chillRemainingSeconds: hostEnemy.chillRemainingSeconds ?? 0,
      construct: nextConstruct,
      facing: hostEnemy.facing,
      health: effectiveHp,
      hitFlashSeconds:
        effectiveHp < existing.health ? 0.2 : existing.hitFlashSeconds,
      maxHealth: hostEnemy.maxHealth,
      poisonStacks: hostEnemy.poisonStacks ?? 0,
      position: nextPosition,
      stunRemainingSeconds: hostEnemy.stunRemainingSeconds ?? 0,
      telegraphDurationSeconds:
        nextTelegraphRemaining > 0
          ? (hostEnemy.telegraphDuration ?? existing.telegraphDurationSeconds)
          : undefined,
      telegraphKind:
        nextTelegraphRemaining > 0
          ? ((hostEnemy.telegraphKind as EnemyInstance["telegraphKind"]) ??
            existing.telegraphKind)
          : undefined,
      telegraphRadius:
        nextTelegraphRemaining > 0
          ? (hostEnemy.telegraphRadius ?? existing.telegraphRadius)
          : undefined,
      telegraphRemainingSeconds: nextTelegraphRemaining,
      telegraphTarget:
        nextTelegraphRemaining > 0 && hostEnemy.telegraphTarget
          ? { ...hostEnemy.telegraphTarget }
          : null,
      velocity: hostEnemy.velocity ? { ...hostEnemy.velocity } : { x: 0, y: 0 },
    });
  }

  const mergedDefeatedEncounterIds =
    world.defeatedEncounterIds && world.defeatedEncounterIds.length > 0
      ? Array.from(
          new Set([
            ...(game.defeatedEncounterIds ?? []),
            ...world.defeatedEncounterIds,
          ]),
        )
      : game.defeatedEncounterIds;

  let updated: GameplayState = {
    ...game,
    defeatedEncounterIds: mergedDefeatedEncounterIds,
    enemies: world.partial
      ? mergePartialEnemies(session, game.enemies, reconciledEnemies)
      : reconciledEnemies,
    groundHazards: mergeEnemyHazards(game.groundHazards, world.enemyHazards),
    projectiles: reconcileEnemyProjectiles(
      session,
      game.projectiles,
      world.enemyProjectiles,
      (timing?.latenessMs ?? 0) / 1000,
    ),
    runStats: {
      ...game.runStats,
      bossDefeated: game.runStats.bossDefeated || world.bossDefeated,
    },
  };
  updated = syncClientToPartyXp(
    session,
    updated,
    localPlayerPos,
    world.partyLevel,
    world.partyXp,
  );
  if (world.partial) return updated;

  const liveIds = new Set(world.enemies.map((enemy) => enemy.id));
  for (const id of session.enemyTracks.keys()) {
    if (!liveIds.has(id)) session.enemyTracks.delete(id);
  }

  // Late joiners and clients whose local kill arrived first learn about
  // earlier boss kills from defeatedEnemyIds + locallyKilledEnemies before pruning.
  let withBosses = updated;
  const defeatedIdSet = new Set(world.defeatedEnemyIds);
  for (const enemy of game.enemies) {
    if (enemy.isBoss && defeatedIdSet.has(enemy.id)) {
      withBosses = shareBossOutcome(withBosses, enemy);
    }
  }
  for (const [id, enemy] of session.locallyKilledEnemies.entries()) {
    if (enemy.isBoss && defeatedIdSet.has(id)) {
      withBosses = shareBossOutcome(withBosses, enemy);
    }
  }
  for (const id of session.locallyKilledEnemies.keys()) {
    if (!liveIds.has(id)) session.locallyKilledEnemies.delete(id);
  }

  let withPickups = removePickupsByIds(withBosses, session.collectedPickupIds);
  if (world.openedDoorIds && world.openedDoorIds.length > 0) {
    for (const doorId of world.openedDoorIds) {
      if (!isRoomDoorOpen(withPickups.worldFlags, doorId)) {
        withPickups = openTowerRoomDoor(withPickups, doorId).gameplay;
      }
    }
  }
  for (const drop of world.droppedPickups) {
    if (
      !session.collectedPickupIds.has(drop.pickupId) &&
      !session.locallyCollectedBossDropIds.has(drop.pickupId)
    ) {
      session.droppedPickups.set(drop.pickupId, drop);
      withPickups = insertDroppedPickup(withPickups, drop);
    }
  }
  return withPickups;
}

function computeCumulativePartyXp(level: number, xp: number): number {
  const clampedLevel = Math.max(
    1,
    Math.min(MAX_CHARACTER_LEVEL, Math.floor(level)),
  );
  let total =
    clampedLevel >= MAX_CHARACTER_LEVEL ? 0 : Math.max(0, Math.round(xp));
  for (let lv = 1; lv < clampedLevel; lv += 1) {
    total += getXpForNextLevel(lv);
  }
  return total;
}

/**
 * Catches a client up to the host's authoritative `(partyLevel, partyXp)` if
 * behind (e.g. after packet loss or late-join), guaranteeing all co-op party
 * members reach Evolution milestones together at the same level.
 */
function syncClientToPartyXp(
  session: CoopWildsSession,
  game: GameplayState,
  playerPos: GridPoint,
  partyLevel?: number,
  partyXp?: number,
): GameplayState {
  if (partyLevel === undefined || partyXp === undefined) return game;
  const hostTotal = computeCumulativePartyXp(partyLevel, partyXp);
  session.lastHostTotalXp = hostTotal;
  if (game.level >= MAX_CHARACTER_LEVEL) return game;
  const maxTotal = computeCumulativePartyXp(MAX_CHARACTER_LEVEL, 0);
  const targetTotal = Math.min(
    maxTotal,
    Math.max(0, hostTotal + session.partyXpOffset),
  );
  const localTotal = computeCumulativePartyXp(game.level, game.xp);
  const deltaXp = targetTotal - localTotal;
  if (deltaXp <= 0) return game;
  return grantSharedKillXp(game, playerPos, deltaXp, false, {
    countKill: false,
  }).gameplay;
}

/**
 * Grants a copy of a teammate-collected treasure, relic, boost shrine, or
 * forage/fountain spot to the local player so all party members share rewards.
 */
function applySharedRemotePickup(
  session: CoopWildsSession,
  game: GameplayState,
  actor: WandererState,
  ev: Extract<WanderersCoopEvent, { kind: "pickup-collected" }>,
): { gameplay: GameplayState; wanderer: WandererState } {
  if (ev.pickupKind === "loot") {
    const existingLoot = (game.lootPickups ?? []).find(
      (p) => p.id === ev.pickupId,
    );
    const def =
      existingLoot?.definition ??
      (ev.itemId
        ? WILDS_LOOT_CATALOG.find((item) => item.id === ev.itemId)
        : undefined);
    const qty = Math.max(1, existingLoot?.quantity ?? ev.quantity ?? 1);
    if (def) {
      const added = addItemToBackpack(
        getBackpackState(game),
        def,
        qty,
        existingLoot?.instanceData,
      );
      if (added.added > 0) {
        const qtySuffix = added.added > 1 ? ` ×${added.added}` : "";
        let nextGame: GameplayState = {
          ...game,
          backpack: added.backpack,
          floatingTexts: [
            ...game.floatingTexts,
            {
              color: def.color ?? "#f59e0b",
              durationSeconds: 1.0,
              emphasis: "normal",
              id: `coop-loot-${ev.eventId}`,
              point: { x: actor.position.x, y: actor.position.y + 0.5 },
              remainingSeconds: 1.0,
              text: `+${def.name}${qtySuffix} · Shared!`,
            },
          ],
        };
        if (added.remaining > 0 && existingLoot) {
          nextGame = {
            ...nextGame,
            lootPickups: (nextGame.lootPickups ?? []).map((p) =>
              p.id === ev.pickupId ? { ...p, quantity: added.remaining } : p,
            ),
          };
          return { gameplay: nextGame, wanderer: actor };
        }
        session.collectedPickupIds.add(ev.pickupId);
        return {
          gameplay: removePickupById(nextGame, ev.pickupId),
          wanderer: actor,
        };
      }
      // Local Pack is full — leave the pickup on our ground so we can grab it after clearing space
      return { gameplay: game, wanderer: actor };
    }
  }

  if (ev.pickupKind === "item") {
    const pickup = game.itemPickups.find((p) => p.id === ev.pickupId);
    const hasUnlockAbility = Boolean(
      pickup &&
        "unlockAbility" in pickup &&
        (pickup as { unlockAbility?: unknown }).unlockAbility,
    );
    if (pickup && !hasUnlockAbility) {
      session.collectedPickupIds.add(ev.pickupId);
      // Dropped/gifted relics and passives transfer ownership cleanly instead of duplicating back to everyone
      const isPlayerTransfer =
        ev.pickupId.startsWith("dropped-item-") ||
        ev.pickupId.startsWith("dropped-passive-");
      if (isPlayerTransfer) {
        return {
          gameplay: removePickupById(game, ev.pickupId),
          wanderer: actor,
        };
      }
      const collectedItems = [...game.collectedItems, pickup.item];
      const nextStats = computeDerivedStats(
        game.level,
        collectedItems,
        game.affinityPath,
        DEFAULT_WANDERER_CONFIG,
        game.allocatedStats,
        game.activeCustomPassives ?? [],
        null,
        game.evolutionTier,
        game.evolutionFormId,
        game.evolutionTier2FormId,
        game.evolutionTier3FormId,
      );
      const healAmt = Math.max(0, pickup.item.maxHealthBonus);
      let nextGame = removePickupById(
        {
          ...game,
          collectedItems,
          floatingTexts: [
            ...game.floatingTexts,
            {
              color: pickup.item.color,
              durationSeconds: 1.1,
              emphasis: "heavy",
              id: `coop-item-${ev.eventId}`,
              point: { x: actor.position.x, y: actor.position.y + 0.55 },
              remainingSeconds: 1.1,
              text: `+${pickup.item.name} · Shared!`,
            },
          ],
          runStats: {
            ...game.runStats,
            itemsFound: game.runStats.itemsFound + 1,
          },
          stats: nextStats,
        },
        ev.pickupId,
      );
      if (pickup.onPickup) {
        nextGame = applyItemPickupEffects(nextGame, pickup.onPickup);
      }
      const nextHealth =
        game.runStatus === "playing"
          ? Math.min(nextStats.maxHealth, actor.health + healAmt)
          : actor.health;
      return {
        gameplay: nextGame,
        wanderer: {
          ...actor,
          health: nextHealth,
          maxHealth: nextStats.maxHealth,
          maxMana: nextStats.maxMana,
        },
      };
    }
  }

  if (ev.pickupKind === "boost") {
    // Ability shrines (e.g. Ink Nova) are single-copy world pickups: only the
    // player who grabs it equips it, and the shrine disappears for teammates.
    session.collectedPickupIds.add(ev.pickupId);
    return {
      gameplay: removePickupById(game, ev.pickupId),
      wanderer: actor,
    };
  }

  if (ev.pickupKind === "forage") {
    const spot = game.foragePickups.find((p) => p.id === ev.pickupId);
    session.collectedPickupIds.add(ev.pickupId);
    let nextGame = removePickupById(game, ev.pickupId);
    let nextActor = actor;
    if (spot) {
      let bonusHeal = spot.healAmount;
      if (spot.xpAmount > 0) {
        const xpRes = grantSharedKillXp(
          nextGame,
          actor.position,
          spot.xpAmount,
          false,
          { countKill: false },
        );
        nextGame = xpRes.gameplay;
        bonusHeal += xpRes.healAmount;
      }
      if (game.runStatus === "playing") {
        nextActor = {
          ...actor,
          health: Math.min(nextGame.stats.maxHealth, actor.health + bonusHeal),
          mana: Math.min(
            nextGame.stats.maxMana,
            actor.mana + (spot.manaAmount ?? 0),
          ),
          maxHealth: nextGame.stats.maxHealth,
          maxMana: nextGame.stats.maxMana,
        };
      }
    }
    return { gameplay: nextGame, wanderer: nextActor };
  }

  session.collectedPickupIds.add(ev.pickupId);
  return {
    gameplay: removePickupById(game, ev.pickupId),
    wanderer: actor,
  };
}

/**
 * Overlays a partial host update on local enemies, keeping unlisted ones.
 * @param session - Active co-op session
 * @param current - Local enemies before the update
 * @param changed - Reconciled enemies from the partial update
 * @returns Complete local enemy list
 */
function mergePartialEnemies(
  session: CoopWildsSession,
  current: readonly EnemyInstance[],
  changed: readonly EnemyInstance[],
): EnemyInstance[] {
  const changedById = new Map(changed.map((enemy) => [enemy.id, enemy]));
  const merged: EnemyInstance[] = [];
  for (const enemy of current) {
    if (session.defeatedEnemyIds.has(enemy.id)) continue;
    merged.push(changedById.get(enemy.id) ?? enemy);
    changedById.delete(enemy.id);
  }
  merged.push(...changedById.values());
  return merged;
}

/**
 * Creates an enemy the host spawned mid-run (boss adds, pylons, split children).
 * @param spawned - Static identity from the host, if included in this update
 * @param state - Live state from the host
 * @returns Local enemy instance, or `undefined` until its identity arrives
 */
function createSpawnedEnemy(
  spawned: WanderersCoopSpawnedEnemy | undefined,
  state: WanderersCoopEnemyState,
): EnemyInstance | undefined {
  if (!spawned || !(spawned.kind in ENEMY_ARCHETYPES)) return undefined;
  const construct = spawned.construct as unknown as
    | EnemyConstructBlueprint
    | undefined;
  return {
    attackCooldownSeconds: 1,
    behaviorState: construct
      ? createInitialBehaviorRuntime(construct, 1, 1)
      : undefined,
    bleedDamagePerSecond: 0,
    bleedRemainingSeconds: 0,
    bleedTickAccumulator: 0,
    burnDamagePerSecond: 0,
    burnRemainingSeconds: 0,
    burnTickAccumulator: 0,
    chillRemainingSeconds: 0,
    confusionBuildup: 0,
    confusionRemainingSeconds: 0,
    construct,
    facing: state.facing,
    health: state.health,
    hitFlashSeconds: 0,
    hitRecoilDir: { x: 0, y: 0 },
    homePoint: { ...spawned.homePoint },
    id: spawned.id,
    isAlpha: spawned.isAlpha,
    isBoss: spawned.isBoss,
    kind: spawned.kind as EnemyInstance["kind"],
    marks: [],
    maxHealth: state.maxHealth,
    name: spawned.name,
    patrolPhase: 0,
    poisonDamagePerSecond: 0,
    poisonRemainingSeconds: 0,
    poisonStacks: 0,
    poisonTickAccumulator: 0,
    position: { ...state.position },
    ring: spawned.ring,
    stunRemainingSeconds: 0,
    telegraphRemainingSeconds: 0,
    telegraphTarget: null,
    velocity: { x: 0, y: 0 },
  };
}

/**
 * Adds host hazards the local simulation does not have yet.
 * @param current - Local ground hazards
 * @param incoming - Enemy hazards announced by the host
 * @returns Combined hazards, or the original list when nothing is new
 */
function mergeEnemyHazards(
  current: GroundHazard[],
  incoming: readonly WanderersCoopEnemyHazard[] | undefined,
): GroundHazard[] {
  if (!incoming || incoming.length === 0) return current;
  const knownIds = new Set(current.map((hazard) => hazard.id));
  const added: GroundHazard[] = [];
  for (const hazard of incoming) {
    // A promoted host re-announces hazards that already carry the prefix.
    const id = hazard.id.startsWith(REMOTE_HAZARD_PREFIX)
      ? hazard.id
      : `${REMOTE_HAZARD_PREFIX}${hazard.id}`;
    if (knownIds.has(id) || hazard.remainingSeconds < 0.1) continue;
    added.push({
      ...hazard,
      id,
      kind: hazard.kind as GroundHazard["kind"],
      ownerTeam: "enemy",
      position: { ...hazard.position },
      tickAccumulator: 0,
    });
  }
  return added.length > 0 ? [...current, ...added] : current;
}

/**
 * Reconciles enemy projectiles without rewinding ones already flying locally or
 * reviving ones that already hit something on this client.
 * @param session - Active co-op session
 * @param current - Locally simulated enemy projectiles
 * @param incoming - Host's live enemy projectiles
 * @param latenessSeconds - How late the update was; projectiles kept flying
 * meanwhile, so comparing with their raw position would pull them back
 * @returns Projectiles to keep simulating
 */
function reconcileEnemyProjectiles(
  session: CoopWildsSession,
  current: readonly EnemyProjectile[],
  incoming: readonly WanderersCoopEnemyProjectile[],
  latenessSeconds: number,
): EnemyProjectile[] {
  const localById = new Map(current.map((entry) => [entry.id, entry]));
  const reconciled: EnemyProjectile[] = [];
  for (const projectile of incoming) {
    const local = localById.get(projectile.id);
    if (!local && session.knownProjectileIds.has(projectile.id)) continue;
    const expected = {
      x: projectile.position.x + projectile.velocity.x * latenessSeconds,
      y: projectile.position.y + projectile.velocity.y * latenessSeconds,
    };
    const keepsLocalPath =
      local !== undefined &&
      Math.hypot(
        local.position.x - expected.x,
        local.position.y - expected.y,
      ) <= PROJECTILE_SNAP_DISTANCE;
    reconciled.push({
      ...projectile,
      position: keepsLocalPath ? local.position : expected,
      velocity: { ...projectile.velocity },
    });
  }
  session.knownProjectileIds = new Set(incoming.map((entry) => entry.id));
  return reconciled;
}

/**
 * Removes every collected pickup in one pass over the ground lists.
 * @param game - Current gameplay state
 * @param collectedIds - Pickups already taken by any party member
 * @returns Gameplay without collected pickups, or the same reference
 */
function removePickupsByIds(
  game: GameplayState,
  collectedIds: ReadonlySet<string>,
): GameplayState {
  if (collectedIds.size === 0) return game;
  const lists = [
    game.itemPickups,
    game.boostPickups,
    game.foragePickups,
    game.lootPickups ?? [],
    game.weaponPickups ?? [],
    game.gemPickups ?? [],
  ];
  const isStale = lists.some((list) =>
    list.some((pickup) => collectedIds.has(pickup.id)),
  );
  if (!isStale) return game;
  const isAvailable = (pickup: { id: string }): boolean =>
    !collectedIds.has(pickup.id);
  return {
    ...game,
    boostPickups: game.boostPickups.filter(isAvailable),
    foragePickups: game.foragePickups.filter(isAvailable),
    gemPickups: game.gemPickups?.filter(isAvailable),
    itemPickups: game.itemPickups.filter(isAvailable),
    lootPickups: game.lootPickups?.filter(isAvailable),
    weaponPickups: game.weaponPickups?.filter(isAvailable),
  };
}

function removePickupById(
  game: GameplayState,
  pickupId: string,
): GameplayState {
  const itemPickups = game.itemPickups.some((p) => p.id === pickupId)
    ? game.itemPickups.filter((p) => p.id !== pickupId)
    : game.itemPickups;
  const boostPickups = game.boostPickups.some((p) => p.id === pickupId)
    ? game.boostPickups.filter((p) => p.id !== pickupId)
    : game.boostPickups;
  const foragePickups = game.foragePickups.some((p) => p.id === pickupId)
    ? game.foragePickups.filter((p) => p.id !== pickupId)
    : game.foragePickups;
  const lootPickups = (game.lootPickups ?? []).some((p) => p.id === pickupId)
    ? (game.lootPickups ?? []).filter((p) => p.id !== pickupId)
    : game.lootPickups;
  const weaponPickups = (game.weaponPickups ?? []).some(
    (p) => p.id === pickupId,
  )
    ? (game.weaponPickups ?? []).filter((p) => p.id !== pickupId)
    : game.weaponPickups;
  const gemPickups = (game.gemPickups ?? []).some((p) => p.id === pickupId)
    ? (game.gemPickups ?? []).filter((p) => p.id !== pickupId)
    : game.gemPickups;

  if (
    itemPickups === game.itemPickups &&
    boostPickups === game.boostPickups &&
    foragePickups === game.foragePickups &&
    lootPickups === game.lootPickups &&
    weaponPickups === game.weaponPickups &&
    gemPickups === game.gemPickups
  ) {
    return game;
  }
  return {
    ...game,
    boostPickups,
    foragePickups,
    gemPickups,
    itemPickups,
    lootPickups,
    weaponPickups,
  };
}

function insertDroppedPickup(
  game: GameplayState,
  drop: WanderersCoopDroppedPickup,
): GameplayState {
  if (drop.pickupKind === "weapon" && drop.baseId) {
    const existing = game.weaponPickups ?? [];
    if (existing.some((p) => p.id === drop.pickupId)) return game;
    return {
      ...game,
      weaponPickups: [
        ...existing,
        {
          baseId: drop.baseId,
          id: drop.pickupId,
          point: { ...drop.point },
          preInstalledGemIds: drop.preInstalledGemIds,
        },
      ],
    };
  }
  if (drop.pickupKind === "gem" && drop.gemId) {
    const existing = game.gemPickups ?? [];
    if (existing.some((p) => p.id === drop.pickupId)) return game;
    return {
      ...game,
      gemPickups: [
        ...existing,
        {
          gemId: drop.gemId,
          id: drop.pickupId,
          point: { ...drop.point },
        },
      ],
    };
  }
  if (drop.pickupKind === "loot" && drop.itemId) {
    const existing = game.lootPickups ?? [];
    if (existing.some((p) => p.id === drop.pickupId)) return game;
    const def = WILDS_LOOT_CATALOG.find((item) => item.id === drop.itemId);
    if (!def) return game;
    return {
      ...game,
      lootPickups: [
        ...existing,
        {
          definition: def,
          id: drop.pickupId,
          point: { ...drop.point },
          quantity: drop.quantity ?? 1,
        },
      ],
    };
  }
  if (drop.pickupKind === "item" && drop.itemPayload) {
    if (game.itemPickups.some((p) => p.id === drop.pickupId)) return game;
    const payload = drop.itemPayload;
    const passives = (payload.passiveIds ?? [])
      .map((pid) => PASSIVE_CATALOG[pid as keyof typeof PASSIVE_CATALOG])
      .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
    return {
      ...game,
      itemPickups: [
        ...game.itemPickups,
        {
          hidden: false,
          id: drop.pickupId,
          item: {
            attackBonus: payload.attackBonus,
            ...(payload.passiveIds?.length
              ? { attachedPassiveIds: payload.passiveIds }
              : {}),
            color: payload.color,
            description: payload.description,
            flavor: payload.flavor,
            id: payload.id,
            maxHealthBonus: payload.maxHealthBonus,
            moveSpeedBonus: payload.moveSpeedBonus,
            name: payload.name,
            rarity: payload.rarity === "relic" ? "relic" : "rare",
            shortTag: payload.shortTag,
            ...(payload.wildsTrait
              ? {
                  wildsTrait: payload.wildsTrait as
                    | "ambush"
                    | "hunt"
                    | "tempo"
                    | "breaker"
                    | "giant",
                }
              : {}),
          },
          ...(passives.length > 0 ? { onPickup: { passives } } : {}),
          point: { ...drop.point },
        },
      ],
    };
  }
  return game;
}

function distToSegment(p: GridPoint, a: GridPoint, b: GridPoint): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 0.0001) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq),
  );
  return Math.hypot(p.x - (a.x + abx * t), p.y - (a.y + aby * t));
}
