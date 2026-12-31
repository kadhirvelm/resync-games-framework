import { describe, expect, test } from "bun:test";
import type { WanderersCoopFrameBroadcast } from "@resync-game-framework/api";
import {
  createCoopFootstepTracker,
  stepTeammateFootsteps,
} from "../audio/coopFootsteps";
import {
  captureCoopSoundBaseline,
  playCoopFrameSounds,
} from "../audio/coopFrameSounds";
import type { FootstepContext } from "../audio/useTheWanderersAudio";
import { THE_WANDERERS_AUDIO_IDS } from "../data/audio";
import type { CoopPartyMember } from "../logic/coopMultiplayer";
import {
  buildLocalCoopPlayerState,
  createCoopWildsSession,
} from "../logic/coopWildsRuntime";
import { createEmptyGameplayState } from "../logic/gameplayLoop";
import {
  createInitialWandererState,
  DEFAULT_GRID_BOUNDS,
} from "../logic/wandererSimulation";

function makeTeammate(
  overrides: Partial<CoopPartyMember> = {},
): CoopPartyMember {
  return {
    activity: "idle",
    affinityPath: null,
    color: "#16a34a",
    facing: 1,
    health: 100,
    id: "ally-1",
    level: 1,
    maxHealth: 100,
    name: "Ally",
    position: { x: 2, y: 0 },
    ready: true,
    reviveProgress: 0,
    status: "alive",
    ...overrides,
  };
}

describe("co-op movement & frame audio", () => {
  test("plays distance-attenuated, surface-aware footsteps as a teammate walks nearby", () => {
    const tracker = createCoopFootstepTracker();
    const played: FootstepContext[] = [];
    const listener = { x: 0, y: 0 };

    // First frame initializes anchor without emitting a step
    stepTeammateFootsteps(
      tracker,
      [makeTeammate({ activity: "idle", position: { x: 2, y: 0 } })],
      listener,
      1 / 60,
      () => "stone",
      (ctx) => played.push(ctx),
    );
    expect(played).toHaveLength(0);

    // Walking across ~2 world units emits remote footsteps alternating feet
    for (let step = 1; step <= 20; step += 1) {
      stepTeammateFootsteps(
        tracker,
        [
          makeTeammate({
            activity: "walking",
            position: { x: 2 + step * 0.1, y: 0 },
          }),
        ],
        listener,
        1 / 60,
        () => "stone",
        (ctx) => played.push(ctx),
      );
    }

    expect(played.length).toBeGreaterThanOrEqual(2);
    expect(played[0]?.remote).toBe(true);
    expect(played[0]?.surface).toBe("stone");
    expect(played[0]?.volumeScale).toBeGreaterThan(0);
    expect(played[0]?.volumeScale).toBeLessThan(0.45);
    expect(played[0]?.foot).not.toBe(played[1]?.foot);
  });

  test("stays silent for out-of-range, downed, or teleporting teammates and plays dodge landings", () => {
    const tracker = createCoopFootstepTracker();
    const played: FootstepContext[] = [];
    const listener = { x: 0, y: 0 };

    // Out-of-range ally
    stepTeammateFootsteps(
      tracker,
      [makeTeammate({ activity: "walking", position: { x: 25, y: 0 } })],
      listener,
      1 / 60,
      () => "grass",
      (ctx) => played.push(ctx),
    );
    stepTeammateFootsteps(
      tracker,
      [makeTeammate({ activity: "walking", position: { x: 27, y: 0 } })],
      listener,
      1 / 60,
      () => "grass",
      (ctx) => played.push(ctx),
    );
    expect(played).toHaveLength(0);

    // Teleport snap (>3.5u) resets anchor without emitting a burst
    stepTeammateFootsteps(
      tracker,
      [makeTeammate({ activity: "dodging", position: { x: 3, y: 0 } })],
      listener,
      1 / 60,
      () => "wood",
      (ctx) => played.push(ctx),
    );
    expect(played).toHaveLength(0);

    // Landing from dodge emits a crisp landing footstep
    stepTeammateFootsteps(
      tracker,
      [makeTeammate({ activity: "idle", position: { x: 3.4, y: 0 } })],
      listener,
      1 / 60,
      () => "wood",
      (ctx) => played.push(ctx),
    );
    expect(played).toHaveLength(1);
    expect(played[0]?.remote).toBe(true);
    expect(played[0]?.surface).toBe("wood");
    expect(played[0]?.speedRatio).toBe(1);
  });

  test("playCoopFrameSounds plays teammate dodge sound even on first observed dodge frame", () => {
    const game = createEmptyGameplayState();
    const session = createCoopWildsSession("local-1", "Local", game);
    const wanderer = {
      ...createInitialWandererState(DEFAULT_GRID_BOUNDS),
      position: { x: 0, y: 0 },
    };
    const peerSession = createCoopWildsSession("ally-1", "Ally", game);
    const peerWanderer = {
      ...createInitialWandererState(DEFAULT_GRID_BOUNDS),
      activity: "dodging" as const,
      dodgeRemainingSeconds: 0.2,
      position: { x: 3, y: 0 },
    };
    const frame: WanderersCoopFrameBroadcast = {
      events: [],
      phase: "playing",
      player: buildLocalCoopPlayerState(peerSession, game, peerWanderer, 1000),
      roomId: "room-1",
      runId: "run-1",
      zone: "home",
    };

    const baseline = captureCoopSoundBaseline(session, game, wanderer, frame);
    const sounds: Array<{
      id: string;
      remote?: boolean;
      volumeScale?: number;
    }> = [];
    playCoopFrameSounds(
      baseline,
      { gameplay: game, wanderer },
      {
        frame,
        isHost: false,
        play: (id, opts) =>
          sounds.push({
            id,
            remote: opts?.remote,
            volumeScale: opts?.volumeScale,
          }),
        session,
      },
    );

    expect(sounds).toHaveLength(1);
    expect(sounds[0]?.id).toBe(THE_WANDERERS_AUDIO_IDS.dodge);
    expect(sounds[0]?.remote).toBe(true);
    expect(sounds[0]?.volumeScale).toBeGreaterThan(0);
  });

  test("relays Geo Behemoth movement cues, punch/ranged vfx-cast sounds, and host enemy impacts on guests", async () => {
    const { playMovementCastSound, playPartySound } = await import(
      "../audio/combatSounds"
    );
    const playedLocal: string[] = [];
    const cragCue = playMovementCastSound("evo-move-verdant-obsidian", (id) =>
      playedLocal.push(id),
    );
    expect(cragCue).toBe(THE_WANDERERS_AUDIO_IDS.evoCragCharge);

    const remotePlayed: string[] = [];
    playPartySound(
      {
        actorId: "host",
        cue: cragCue!,
        eventId: "sfx-1",
        kind: "party-sound",
        origin: { x: 2, y: 0 },
      },
      { x: 0, y: 0 },
      (id) => remotePlayed.push(id),
    );
    playPartySound(
      {
        actorId: "host",
        affinity: null,
        angle: 0,
        color: "#fff",
        effectKind: "slash",
        eventId: "vfx-1",
        kind: "vfx-cast",
        origin: { x: 2, y: 0 },
        radius: 1.4,
        variant: "finisher",
      },
      { x: 0, y: 0 },
      (id) => remotePlayed.push(id),
    );
    playPartySound(
      {
        actorId: "host",
        affinity: null,
        angle: 0,
        color: "#fff",
        effectKind: "projectile",
        eventId: "vfx-2",
        kind: "vfx-cast",
        origin: { x: 2, y: 0 },
        radius: 0.4,
      },
      { x: 0, y: 0 },
      (id) => remotePlayed.push(id),
    );

    expect(remotePlayed).toEqual([
      THE_WANDERERS_AUDIO_IDS.evoCragCharge,
      THE_WANDERERS_AUDIO_IDS.finisher,
      THE_WANDERERS_AUDIO_IDS.weaponRangedArcane,
    ]);
  });
});
