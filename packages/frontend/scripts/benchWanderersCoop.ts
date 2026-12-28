/**
 * Measures the CPU and bandwidth cost of a 4-player Tower run.
 * Usage: `bun packages/frontend/scripts/benchWanderersCoop.ts`
 */
import type {
  WanderersCoopFrameBroadcast,
  WanderersCoopWorldCheckpoint,
} from "@resync-game-framework/api";
import {
  applyIncomingCoopFrame,
  buildHostCoopWorldCheckpoint,
  buildLocalCoopPlayerState,
  createCoopWildsSession,
  observeAndStepCoopTick,
} from "../src/components/the-wanderers/logic/coopWildsRuntime";
import {
  sanitizeWildsSpawnPositions,
  stepGameplayLoop,
} from "../src/components/the-wanderers/logic/gameplayLoop";
import {
  createWildsGameplayState,
  getWorldWithClosedRoomDoors,
} from "../src/components/the-wanderers/logic/homeTown";
import { liveCollision } from "../src/components/the-wanderers/logic/livePower";
import {
  createInitialWandererState,
  DEFAULT_WANDERER_CONFIG,
  type GridPoint,
} from "../src/components/the-wanderers/logic/wandererSimulation";
import {
  generateSketchWorld,
  resolveWorldPosition,
} from "../src/components/the-wanderers/logic/worldMap";

const FRAMES = 1_200;
const DT = 1 / 60;
const ROSTER = ["host", "p2", "p3", "p4"].map((id) => ({ id, name: id }));
const world = generateSketchWorld();
const ALLIES = [-185, -183, -181].map((x, index) => ({
  id: `ally-${index}`,
  position: { x, y: index - 1 },
  status: "alive" as const,
}));

/** Writes one report line. */
function print(line: string): void {
  process.stdout.write(`${line}\n`);
}

/** Builds a seeded peer standing in the first combat rooms. */
function createPeer(id: string, position: GridPoint) {
  const game = sanitizeWildsSpawnPositions(
    createWildsGameplayState(
      4,
      null,
      {},
      {},
      DEFAULT_WANDERER_CONFIG,
      undefined,
      7,
    ),
    world,
  );
  const actor = {
    ...createInitialWandererState(world.bounds, DEFAULT_WANDERER_CONFIG),
    health: 1e6,
    maxHealth: 1e6,
    position,
  };
  return { actor, game, session: createCoopWildsSession(id, id, game, 1) };
}

/** Summarizes frame samples as average, 95th and 99th percentile. */
function summarize(label: string, samples: number[]): void {
  const sorted = [...samples].sort((a, b) => a - b);
  const at = (q: number) =>
    (sorted[Math.floor((sorted.length - 1) * q)] ?? 0).toFixed(3);
  const mean = samples.reduce((sum, v) => sum + v, 0) / samples.length;
  print(
    `${label.padEnd(30)} avg ${mean.toFixed(3)}  p95 ${at(0.95)}  p99 ${at(0.99)}`,
  );
}

const host = createPeer("host", { x: -187, y: 0 });
const guest = createPeer("p2", { x: -185, y: 1 });
const resolve = (point: GridPoint) => resolveWorldPosition(point, world);
const times = {
  apply: [] as number[],
  build: [] as number[],
  guestStep: [] as number[],
  hostStep: [] as number[],
  observe: [] as number[],
};
const bytes = {
  full: [] as number[],
  partial: [] as number[],
  player: [] as number[],
};

/** Times one call and records it in milliseconds. */
function timed<T>(bucket: number[], run: () => T): T {
  const start = performance.now();
  const result = run();
  bucket.push(performance.now() - start);
  return result;
}

for (let frame = 0; frame < FRAMES; frame += 1) {
  const nowMs = frame * DT * 1_000;
  for (const [peer, role, bucket] of [
    [host, "host", times.hostStep],
    [guest, "client", times.guestStep],
  ] as const) {
    peer.game = timed(bucket, () =>
      stepGameplayLoop(
        { ...peer.game, runStatus: "playing" },
        peer.actor.position,
        false,
        DT,
        resolve,
        Math.random,
        peer.actor,
        liveCollision(
          getWorldWithClosedRoomDoors(world, peer.game.worldFlags),
          peer.game.defeatedEncounterIds,
        ),
        { allies: ALLIES, role },
      ),
    ).gameplay;
    peer.game = timed(times.observe, () =>
      observeAndStepCoopTick(peer.session, peer.game, peer.actor, {
        dtSeconds: DT,
        isHost: role === "host",
        nowMs,
        rosterPlayers: ROSTER,
      }),
    ).gameplay;
  }
  if (frame % 4 !== 0) continue;
  const isFull = frame % 60 === 0;
  const checkpoint: WanderersCoopWorldCheckpoint = timed(times.build, () =>
    buildHostCoopWorldCheckpoint(
      host.session,
      host.game,
      isFull ? null : [host.actor.position, guest.actor.position],
    ),
  );
  const player = buildLocalCoopPlayerState(
    host.session,
    host.game,
    host.actor,
    nowMs,
  );
  (isFull ? bytes.full : bytes.partial).push(JSON.stringify(checkpoint).length);
  bytes.player.push(JSON.stringify(player).length);
  const incoming = JSON.parse(
    JSON.stringify({
      events: [],
      phase: "playing",
      player,
      roomId: "BENCH",
      runId: "run",
      world: checkpoint,
      zone: "wilds",
    }),
  ) as WanderersCoopFrameBroadcast;
  const applied = timed(times.apply, () =>
    applyIncomingCoopFrame(
      guest.session,
      guest.game,
      guest.actor,
      incoming,
      false,
      resolve,
      nowMs + 30,
    ),
  );
  guest.game = applied.gameplay;
}

print(`${host.game.enemies.length} enemies, ${FRAMES} frames\n\nCPU (ms)`);
for (const [label, samples] of Object.entries(times)) summarize(label, samples);
print("\nPayload (bytes)");
for (const [label, samples] of Object.entries(bytes)) summarize(label, samples);
