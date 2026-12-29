/** @file Entry points that run co-op each frame and on each network message. */

import {
  type WanderersCompactSnapshot,
  type WanderersCoopFrameBroadcast,
} from "@resync-game-framework/api";
import { type CoopPartyMember, REVIVE_RADIUS } from "../coopMultiplayer";
import { createMotionTrack, pushMotionSample } from "../coopPlayback";
import { type ActiveEvolutionTier, getEvolutionTierSpec } from "../evolutions";
import { type GameplayState } from "../gameplayLoop";
import { WILDS_ORIGIN_SPAWN } from "../homeTown";
import { type GridPoint, type WandererState } from "../wandererSimulation";
import {
  type CapturedEnemyAoe,
  captureCoopGameplayDiff,
  captureCoopVisualDiff,
  flushLocalGameplayDiff,
} from "./gameplayDiff";
import { applyHostWorldCheckpoint, isStaleWorld } from "./guestWorld";
import {
  recordFrameTiming,
  stepCoopPeersAndRevives,
  stepEnemyPlayback,
} from "./peers";
import { applySingleCoopEvent } from "./remoteEvents";
import {
  type CoopWildsSession,
  markEventProcessed,
  trimQueuedEvents,
} from "./session";

const REMOTE_SNAP_DISTANCE = 6.0;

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
    capturedEnemyAoes?: readonly CapturedEnemyAoe[];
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
  if (session.lastObservedGameplay) {
    if (options.inHomeTown) {
      captureCoopVisualDiff(
        session,
        session.lastObservedGameplay,
        currentGame,
        options.nowMs,
      );
    } else {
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
  } else if (session.lastObservedGameplay) {
    // Casts made since the last tick would otherwise vanish into the new baseline.
    captureCoopVisualDiff(
      session,
      session.lastObservedGameplay,
      game,
      session.lastObservedAtMs,
    );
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
      const preservedVisuals =
        frame.player.visualsKeep && !frame.player.visuals
          ? existing?.state.visuals
          : frame.player.visuals;
      const visualsReceivedAtMs =
        frame.player.visualsKeep && !frame.player.visuals
          ? (existing?.visualsReceivedAtMs ?? existing?.receivedAtMs)
          : frame.player.visuals
            ? arrivedAtMs
            : undefined;
      const lostHealth =
        existing !== undefined &&
        frame.player.status === "alive" &&
        frame.player.health < existing.state.health;
      const hurtFlashUntilMs = lostHealth
        ? arrivedAtMs + 220
        : existing?.hurtFlashUntilMs;
      const hasIncomingCast = frame.events.some(
        (ev) => ev.kind === "vfx-cast" && ev.actorId === frame.player.id,
      );
      const attackUntilMs = hasIncomingCast
        ? arrivedAtMs + 180
        : existing?.attackUntilMs;
      session.remotePlayers[frame.player.id] = {
        attackUntilMs,
        hurtFlashUntilMs,
        receivedAtMs: arrivedAtMs,
        renderPosition: nextRenderPos,
        state: ignoreStaleDowned
          ? {
              ...frame.player,
              health: existing.state.health,
              reviveProgress: 0,
              status: "alive",
              visuals: preservedVisuals,
              visualsKeep: undefined,
            }
          : {
              ...frame.player,
              reviveProgress: nextReviveProgress,
              visuals: preservedVisuals,
              visualsKeep: undefined,
            },
        visualsReceivedAtMs,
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
      } else if (
        existing !== undefined &&
        frame.player.level > existing.state.level
      ) {
        const fxId = workingGame.nextEffectId;
        workingGame = {
          ...workingGame,
          activeEffects: [
            ...workingGame.activeEffects,
            {
              affinity: frame.player.affinityPath,
              angle: 0,
              color: "#facc15",
              durationSeconds: 0.55,
              id: `coop-lvl-${frame.player.id}-${fxId}`,
              kind: "levelup",
              origin: { ...nextRenderPos },
              radius: 2.2,
              remainingSeconds: 0.55,
            },
          ],
          floatingTexts: [
            ...workingGame.floatingTexts,
            {
              color: "#facc15",
              durationSeconds: 1.15,
              emphasis: "heavy",
              id: `coop-lvl-txt-${frame.player.id}-${fxId + 1}`,
              point: { x: nextRenderPos.x, y: nextRenderPos.y + 0.6 },
              remainingSeconds: 1.15,
              text: `${frame.player.name} LV.${frame.player.level}!`,
            },
          ],
          nextEffectId: fxId + 2,
        };
      }
    }
  }

  if (inHomeTown) {
    for (const ev of frame.events) {
      if (ev.kind !== "vfx-cast" && ev.kind !== "party-sound") continue;
      if (!markEventProcessed(session, ev.eventId)) continue;
      const applied = applySingleCoopEvent(
        {
          actor: workingActor,
          game: workingGame,
          isHost,
          resolveCollision,
          session,
        },
        ev,
      );
      workingGame = applied.gameplay;
      workingActor = applied.wanderer;
    }
    session.lastObservedGameplay = workingGame;
    return { gameplay: workingGame, wanderer: workingActor };
  }

  // 2. Apply discrete co-op events idempotently
  for (const ev of frame.events) {
    if (!markEventProcessed(session, ev.eventId)) {
      continue;
    }
    const applied = applySingleCoopEvent(
      {
        actor: workingActor,
        game: workingGame,
        isHost,
        resolveCollision,
        session,
      },
      ev,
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
