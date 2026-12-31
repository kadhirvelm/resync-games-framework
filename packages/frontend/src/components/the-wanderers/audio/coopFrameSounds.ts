import type {
  WanderersCoopEvent,
  WanderersCoopFrameBroadcast,
} from "@resync-game-framework/api";
import { THE_WANDERERS_AUDIO_IDS as ids } from "../data/audio";
import type { CoopWildsSession } from "../logic/coopWildsRuntime";
import type { GameplayState } from "../logic/gameplayLoop";
import type { WandererState } from "../logic/wandererSimulation";
import {
  computePartySoundVolume,
  playEnemyAction,
  playPartySound,
  playTeammateHitSound,
} from "./combatSounds";
import type { TheWanderersAudioHandle } from "./useTheWanderersAudio";

type Play = TheWanderersAudioHandle["playEffect"];

/** How far away a teammate's revival or evolution can be heard. */
const MILESTONE_RANGE = 26;

/** State a frame is about to change, needed to tell what it changed. */
export interface CoopSoundBaseline {
  /** Kills this client already heard when it landed the final hit itself. */
  creditedKills: ReadonlySet<string>;
  freshEvents: readonly WanderersCoopEvent[];
  game: GameplayState;
  health: number;
  peerActivity: string | undefined;
}

/**
 * Records what must be compared once a co-op frame has been applied.
 * @param session - Active co-op session, before the frame is applied
 * @param game - Local gameplay before the frame
 * @param wanderer - Local actor before the frame
 * @param frame - Incoming peer frame
 * @returns Baseline for `playCoopFrameSounds`
 */
export function captureCoopSoundBaseline(
  session: CoopWildsSession,
  game: GameplayState,
  wanderer: WandererState,
  frame: WanderersCoopFrameBroadcast,
): CoopSoundBaseline {
  const freshEvents = frame.events.filter(
    (event) => !session.processedEventSet.has(event.eventId),
  );
  const creditedKills = new Set<string>();
  for (const event of freshEvents) {
    if (
      event.kind === "enemy-killed" &&
      session.creditedEnemyKills.has(event.enemyId)
    ) {
      creditedKills.add(event.enemyId);
    }
  }
  return {
    creditedKills,
    freshEvents,
    game,
    health: wanderer.health,
    peerActivity: session.remotePlayers[frame.player.id]?.state.activity,
  };
}

/**
 * Plays everything the local player should hear from an applied co-op frame.
 * @param before - Baseline captured before applying the frame
 * @param after - Local state after applying the frame
 * @param context - Session, frame, role and audio player
 */
export function playCoopFrameSounds(
  before: CoopSoundBaseline,
  after: { gameplay: GameplayState; wanderer: WandererState },
  context: {
    frame: WanderersCoopFrameBroadcast;
    isHost: boolean;
    play: Play;
    session: CoopWildsSession;
  },
): void {
  const { frame, play, session } = context;
  const listener = after.wanderer.position;
  for (const event of before.freshEvents) {
    playEventSound(event, before, context, listener);
  }
  if (after.wanderer.health < before.health) {
    play(ids.playerHurt, { pitchJitter: 0.06 });
  }
  playProgressSound(before, after, context);

  if (
    after.gameplay.collectedItems.length > before.game.collectedItems.length ||
    after.gameplay.backpack !== before.game.backpack
  ) {
    play(ids.itemPickup, {
      pitchJitter: 0.06,
      remote: true,
      volumeScale: 0.72,
    });
  }

  const evolution = after.gameplay.activeEffects
    .slice(before.game.activeEffects.length)
    .find((effect) => effect.id.startsWith("coop-evo-"));
  const evolutionVolume = computePartySoundVolume(
    evolution?.origin,
    listener,
    0.75,
    MILESTONE_RANGE,
  );
  if (evolutionVolume !== null) {
    play(ids.levelUp, {
      pitchJitter: 0.03,
      remote: true,
      volumeScale: evolutionVolume,
    });
  }

  const hasPeerMovementSound = before.freshEvents.some(
    (event) =>
      event.kind === "party-sound" && event.actorId === frame.player.id,
  );
  const startedDodging =
    !hasPeerMovementSound &&
    frame.player.id !== session.localPlayerId &&
    before.peerActivity !== "dodging" &&
    frame.player.activity === "dodging";
  const dodgeVolume = startedDodging
    ? computePartySoundVolume(frame.player.position, listener)
    : null;
  if (dodgeVolume !== null) {
    play(ids.dodge, {
      pitchJitter: 0.06,
      remote: true,
      volumeScale: dodgeVolume,
    });
  }

  // Host attacks don't emit `damage-enemy`; guests infer host impacts from world HP drops.
  if (!context.isHost && frame.world && frame.world.enemies.length > 0) {
    const coveredEnemyIds = new Set(
      before.freshEvents
        .filter((event) => event.kind === "damage-enemy")
        .map((event) => event.enemyId),
    );
    const beforeHpById = new Map(
      before.game.enemies.map((enemy) => [enemy.id, enemy.health]),
    );
    let playedHostHits = 0;
    for (const enemy of after.gameplay.enemies) {
      if (playedHostHits >= 2) break;
      if (coveredEnemyIds.has(enemy.id)) continue;
      const prevHp = beforeHpById.get(enemy.id);
      if (prevHp !== undefined && enemy.health < prevHp) {
        playTeammateHitSound(enemy, false, listener, play);
        playedHostHits += 1;
      }
    }
  }
}

/** Plays one peer event, skipping what the local simulation already played. */
function playEventSound(
  event: WanderersCoopEvent,
  before: CoopSoundBaseline,
  context: { isHost: boolean; play: Play; session: CoopWildsSession },
  listener: WandererState["position"],
): void {
  const { isHost, play, session } = context;
  switch (event.kind) {
    case "enemy-action":
      if (!isHost) playEnemyAction(event, listener, play);
      return;
    case "party-sound":
    case "vfx-cast":
      playPartySound(event, listener, play);
      return;
    case "enemy-killed":
      if (!before.creditedKills.has(event.enemyId)) {
        playPartySound(event, listener, play);
      }
      return;
    case "damage-enemy": {
      if (event.attackerId === session.localPlayerId) return;
      const struck = before.game.enemies.find(
        (enemy) => enemy.id === event.enemyId,
      );
      if (struck) {
        playTeammateHitSound(struck, Boolean(event.isCrit), listener, play);
      }
      return;
    }
    default:
      return;
  }
}

/** Plays one chime for a level-up, own revival or teammate revival. */
function playProgressSound(
  before: CoopSoundBaseline,
  after: { gameplay: GameplayState; wanderer: WandererState },
  context: { play: Play; session: CoopWildsSession },
): void {
  const { play, session } = context;
  if (after.gameplay.level > before.game.level) {
    play(ids.levelUp, { pitchJitter: 0.02, volumeScale: 1 });
    return;
  }
  if (
    before.game.runStatus === "downed" &&
    after.gameplay.runStatus === "playing"
  ) {
    play(ids.levelUp, { pitchJitter: 0.03 });
    return;
  }
  const revived = before.freshEvents.findLast(
    (event) =>
      event.kind === "player-revived" &&
      event.targetPlayerId !== session.localPlayerId,
  );
  if (revived?.kind !== "player-revived") return;
  const volumeScale = computePartySoundVolume(
    session.remotePlayers[revived.targetPlayerId]?.state.position,
    after.wanderer.position,
    0.7,
    MILESTONE_RANGE,
  );
  if (volumeScale === null) return;
  play(ids.levelUp, { pitchJitter: 0.03, remote: true, volumeScale });
}
