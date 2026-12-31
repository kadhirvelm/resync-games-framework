/** @file Remote players: motion playback, revives and the party HUD. */

import {
  getWanderersCoopSpawn,
  type WanderersCompactSnapshot,
  type WanderersCoopEvent,
  type WanderersCoopPlayerState,
} from "@resync-game-framework/api";
import {
  type CoopPartyMember,
  REVIVE_DURATION_SECONDS,
  REVIVE_RADIUS,
  REVIVE_RESTORE_HP_RATIO,
} from "../coopMultiplayer";
import {
  advancePlayback,
  createPlaybackClock,
  recordPacketTiming,
  stepMotionTrack,
} from "../coopPlayback";
import { type EnemyInstance, type GameplayState } from "../gameplayLoop";
import { type GridPoint, type WandererState } from "../wandererSimulation";
import { getTowerFloorForX } from "../worldMap";
import {
  COOP_SEAT_COLORS,
  type CoopWildsSession,
  type FrameTiming,
  nextCoopEventId,
  queueLocalEvent,
} from "./session";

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
  queueLocalEvent(session, event);
}

/**
 * Moves client enemies along the host's buffered motion. This is the only thing
 * that moves them, apart from brief local knockback.
 * @param session - Active non-host co-op session
 * @param game - Current local gameplay state
 * @param dtSeconds - Frame delta in seconds
 * @returns Gameplay with updated enemy positions
 */
export function stepEnemyPlayback(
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
export function recordFrameTiming(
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
        position: getWanderersCoopSpawn(
          inHomeTown ? "home" : "wilds",
          seatIndex,
        ),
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
          queueLocalEvent(session, revEv);
        }
      } else if (peer.state.reviveProgress > 0) {
        const otherHelperNear = rosterPlayers.some((other) => {
          if (other.id === session.localPlayerId || other.id === peer.state.id)
            return false;
          const allyPeer = session.remotePlayers[other.id];
          if (allyPeer?.state.status !== "alive") return false;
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
      attacking:
        peer.attackUntilMs !== undefined && nowMs < peer.attackUntilMs
          ? true
          : undefined,
      characterScale: peer.state.characterScale,
      color,
      evolutionFormId: peer.state.evolutionFormId ?? null,
      evolutionTier: peer.state.evolutionTier,
      facing: peer.state.facing,
      health: peer.state.health,
      hurtFlash:
        peer.hurtFlashUntilMs !== undefined && nowMs < peer.hurtFlashUntilMs
          ? true
          : undefined,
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
      characterScale: peer.state.characterScale,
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
        `${member.id}:${member.name}:${member.health}/${member.maxHealth}:${member.level}:${member.status}:${member.color}:${getTowerFloorForX(member.position.x).shortLabel}`,
    )
    .join("|");
  return { members, signature };
}
