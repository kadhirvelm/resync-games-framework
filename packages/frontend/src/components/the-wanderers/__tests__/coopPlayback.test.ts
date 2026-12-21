import { describe, expect, test } from "bun:test";
import type { WanderersCoopFrameBroadcast } from "@resync-game-framework/api";
import {
  advancePlayback,
  createMotionTrack,
  createPlaybackClock,
  pushMotionSample,
  recordPacketTiming,
  stepMotionTrack,
} from "../logic/coopPlayback";
import {
  applyIncomingCoopFrame,
  buildDueHostWorldUpdate,
  buildLocalCoopPlayerState,
  createCoopWildsSession,
  observeAndStepCoopTick,
} from "../logic/coopWildsRuntime";
import { type GameplayState, stepGameplayLoop } from "../logic/gameplayLoop";
import { createWildsGameplayState } from "../logic/homeTown";
import {
  createInitialWandererState,
  DEFAULT_WANDERER_CONFIG,
} from "../logic/wandererSimulation";
import { generateSketchWorld } from "../logic/worldMap";

const FRAME_MS = 1000 / 60;
const SPEED = 3;
const ROSTER = [
  { id: "host", name: "Host" },
  { id: "ally", name: "Ally" },
];
const world = generateSketchWorld();

/** Creates a seeded two-player world. */
function createGame(): GameplayState {
  return createWildsGameplayState(
    2,
    null,
    {},
    {},
    DEFAULT_WANDERER_CONFIG,
    undefined,
    7,
  );
}

/**
 * Walks one enemy and the host at constant speed and records what the guest
 * draws every frame while frames cross a link with the given delays.
 * @param getDelayMs - One-way delay for the nth packet; delivery stays ordered
 * @returns Per-frame guest movement for the enemy and the teammate
 */
function simulateGuest(getDelayMs: (packet: number) => number): {
  enemySteps: number[];
  peerSteps: number[];
} {
  let hostGame = createGame();
  let guestGame = createGame();
  const enemyId = "slime-1";
  const host = createCoopWildsSession("host", "Host", hostGame, 1);
  const guest = createCoopWildsSession("ally", "Ally", guestGame, 1);
  const start = { x: -100, y: 0 };
  const actor = {
    ...createInitialWandererState(world.bounds, DEFAULT_WANDERER_CONFIG),
    position: { x: -100, y: 10 },
  };
  const inbox: Array<{ at: number; frame: WanderersCoopFrameBroadcast }> = [];
  const enemyXs: number[] = [];
  const peerXs: number[] = [];
  let lastSentAt = -1000;
  let lastArrival = 0;
  let packet = 0;
  // Unrelated clocks: the guest's page opened 5 s after the host's.
  const guestClockOffset = -5_000;

  for (let frame = 0; frame < 600; frame += 1) {
    const now = 10_000 + frame * FRAME_MS;
    const x = start.x + (SPEED * frame * FRAME_MS) / 1000;
    hostGame = {
      ...hostGame,
      enemies: hostGame.enemies.map((enemy) =>
        enemy.id === enemyId
          ? { ...enemy, position: { x, y: 0 }, velocity: { x: SPEED, y: 0 } }
          : enemy,
      ),
    };
    const hostActor = {
      ...actor,
      position: { x, y: 2 },
      velocity: { x: SPEED, y: 0 },
    };
    if (now - lastSentAt >= 55) {
      lastSentAt = now;
      lastArrival = Math.max(lastArrival, now + getDelayMs(packet));
      packet += 1;
      inbox.push({
        at: lastArrival,
        frame: {
          events: [],
          phase: "playing",
          player: buildLocalCoopPlayerState(host, hostGame, hostActor, now),
          roomId: "ROOM22",
          runId: "run",
          world: buildDueHostWorldUpdate(host, hostGame, hostActor, now),
        },
      });
    }
    while (inbox[0] && inbox[0].at <= now) {
      const next = inbox.shift();
      if (!next) break;
      guestGame = applyIncomingCoopFrame(
        guest,
        guestGame,
        actor,
        next.frame,
        false,
        (point) => point,
        next.at + guestClockOffset,
      ).gameplay;
    }
    guestGame = stepGameplayLoop(
      guestGame,
      actor.position,
      false,
      FRAME_MS / 1000,
      (point) => point,
      () => 0.5,
      actor,
      undefined,
      { role: "client" },
    ).gameplay;
    const step = observeAndStepCoopTick(guest, guestGame, actor, {
      dtSeconds: FRAME_MS / 1000,
      isHost: false,
      nowMs: now + guestClockOffset,
      rosterPlayers: ROSTER,
    });
    guestGame = step.gameplay;
    const enemy = guestGame.enemies.find((entry) => entry.id === enemyId);
    // Skip warm-up while the guest learns how uneven the link is.
    if (frame >= 240) {
      enemyXs.push(enemy?.position.x ?? Number.NaN);
      peerXs.push(step.teammates[0]?.position.x ?? Number.NaN);
    }
  }
  const toSteps = (xs: number[]) =>
    xs.slice(1).map((x, index) => x - (xs[index] ?? x));
  return { enemySteps: toSteps(enemyXs), peerSteps: toSteps(peerXs) };
}

/** Largest deviation from perfectly even motion, as a fraction of one step. */
function getUnevenness(steps: number[]): number {
  const ideal = (SPEED * FRAME_MS) / 1000;
  return Math.max(...steps.map((step) => Math.abs(step - ideal))) / ideal;
}

describe("co-op guest playback", () => {
  const links: Array<[string, (packet: number) => number]> = [
    ["steady link", () => 40],
    ["uneven tunnel", (packet) => 40 + ((packet * 37) % 90)],
    ["periodic stall", (packet) => (packet % 12 === 0 ? 190 : 40)],
  ];
  for (const [name, getDelayMs] of links) {
    test(`moves enemies and teammates evenly over a ${name}`, () => {
      const { enemySteps, peerSteps } = simulateGuest(getDelayMs);
      expect(getUnevenness(enemySteps)).toBeLessThan(0.25);
      expect(getUnevenness(peerSteps)).toBeLessThan(0.25);
    });
  }

  test("shows local knockback at once, then settles on the host position", () => {
    const track = createMotionTrack(4.5);
    pushMotionSample(
      track,
      { position: { x: 0, y: 0 }, sentAtMs: 0, velocity: { x: 0, y: 0 } },
      null,
    );
    let position = stepMotionTrack(track, { x: 0, y: 0 }, 0, 1 / 60);
    position = stepMotionTrack(track, { x: 1, y: 0 }, 16, 1 / 60);
    expect(position.x).toBeGreaterThan(0.8);
    for (let i = 0; i < 60; i += 1) {
      position = stepMotionTrack(track, position, 32 + i * 16, 1 / 60);
    }
    expect(position.x).toBeCloseTo(0, 2);
  });

  test("recovers when the sender reloads and its clock restarts", () => {
    const clock = createPlaybackClock(500_000, 1_000);
    advancePlayback(clock, 1_016);
    expect(recordPacketTiming(clock, 50, 1_100)).toBeNull();
    expect(advancePlayback(clock, 1_116)).toBeLessThan(100);
  });
});
