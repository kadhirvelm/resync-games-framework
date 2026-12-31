/** @file Co-op session state and its outgoing event queue. */

import {
  type WanderersCoopDroppedPickup,
  type WanderersCoopEvent,
  type WanderersCoopPlayerState,
  type WanderersEnemyAction,
} from "@resync-game-framework/api";
import { type MotionTrack, type PlaybackClock } from "../coopPlayback";
import {
  type EnemyInstance,
  type GameplayState,
  getXpForNextLevel,
  MAX_CHARACTER_LEVEL,
} from "../gameplayLoop";
import { type GridPoint } from "../wandererSimulation";

export const COOP_SEAT_COLORS = [
  "#2563eb",
  "#16a34a",
  "#f59e0b",
  "#db2777",
] as const;

const MAX_PROCESSED_EVENT_IDS = 512;

const MAX_QUEUED_EVENTS = 256;

/** Smoothly interpolated remote party member tracked at 60fps. */
export interface InterpolatedCoopPeer {
  /** Local timestamp until which the teammate shows a brief attack lunge pose. */
  attackUntilMs?: number;
  /** Local timestamp until which the teammate flashes red after losing HP. */
  hurtFlashUntilMs?: number;
  /** Local arrival time of `state`; checks liveness and ages echoes. */
  receivedAtMs?: number;
  renderPosition: GridPoint;
  state: WanderersCoopPlayerState;
  /** Local arrival time of the last non-kept `state.visuals` snapshot. */
  visualsReceivedAtMs?: number;
}

/** Timing of one received frame on its sender's clock. */
export interface FrameTiming {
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
  /** Timestamp when the last full `player.visuals` snapshot was transmitted. */
  lastVisualsSentAtMs: number;
  /** Signature of the last transmitted `player.visuals`, enabling `visualsKeep: true`. */
  lastVisualsSignature: string | null;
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
  sentOpenedDoorIds: Set<string>;
  sentSpawnIds: Set<string>;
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
    lastVisualsSentAtMs: Number.NEGATIVE_INFINITY,
    lastVisualsSignature: null,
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
    sentOpenedDoorIds: new Set(),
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

export function nextCoopEventId(
  session: CoopWildsSession,
  prefix: string,
): string {
  const id = `${prefix}-${session.localPlayerId}-${session.eventEpoch}-${session.nextEventNum}`;
  session.nextEventNum += 1;
  return id;
}

export function markEventProcessed(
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
 * Queues an event this client caused, marked as processed so a relayed copy is
 * not applied to its own state again.
 * @param session - Active co-op session
 * @param event - Event to send to the party
 */
export function queueLocalEvent(
  session: CoopWildsSession,
  event: WanderersCoopEvent,
): void {
  markEventProcessed(session, event.eventId);
  session.queuedEvents.push(event);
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
export function trimQueuedEvents(session: CoopWildsSession): void {
  if (session.queuedEvents.length <= MAX_QUEUED_EVENTS) return;
  session.queuedEvents = session.queuedEvents
    .filter((event) => !isTransientCoopEvent(event))
    .slice(-MAX_QUEUED_EVENTS);
}

export function computeCumulativePartyXp(level: number, xp: number): number {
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
