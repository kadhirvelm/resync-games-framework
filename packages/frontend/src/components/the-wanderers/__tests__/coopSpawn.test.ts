import { afterAll, afterEach, describe, expect, mock, test } from "bun:test";
import {
  WANDERERS_GAME_ID,
  WanderersCombatEventsDefinition,
  type WanderersCommandAck,
  type WanderersCompactSnapshot,
  type WanderersCoopPlayerState,
  type WanderersCoopSyncPayload,
  type WanderersServerRoomState,
} from "@resync-game-framework/api";
import * as React from "react";
import { act, createElement } from "react";
import type { MultiplayerRoomState } from "../../../services/multiplayer/multiplayerRoomClient";
import * as roomHook from "../../../services/multiplayer/useWanderersRoom";
import type { WanderersRoomTransport } from "../../../services/multiplayer/wanderersRoomClient";

const EVENTS = WanderersCombatEventsDefinition;
const realUseWanderersRoom = roomHook.useWanderersRoom;
let activeTransport: WanderersRoomTransport | undefined;

// Pass-through unless this file has installed a transport.
mock.module("@/services/multiplayer/useWanderersRoom", () => ({
  ...roomHook,
  useWanderersRoom: (options: roomHook.UseWanderersRoomOptions) =>
    realUseWanderersRoom(
      activeTransport ? { ...options, transport: activeTransport } : options,
    ),
}));

/** Builds the room state the server sends for a freshly started co-op run. */
function startedRoomState(
  playerId: string,
  name: string,
  zone: "home" | "wilds" = "wilds",
): WanderersServerRoomState {
  return {
    allowLabMutations: false,
    defeatedEnemyIds: [],
    enemies: [],
    members: {
      [playerId]: {
        downedReviveProgress: 0,
        facing: 1,
        health: 100,
        id: playerId,
        lastProcessedSeq: 0,
        level: 1,
        mana: 100,
        maxHealth: 100,
        maxMana: 100,
        name,
        // Regression: a roster position in the ice zone must never move the player.
        position: { x: -24, y: 0 },
        status: "alive",
      },
    },
    mode: "coop-wilds",
    phase: "playing",
    runId: "run-1",
    runNonce: 1,
    seed: 42,
    tick: 0,
    towerVotePlayerIds: [],
    zone,
  };
}

/** Canvas 2D stub: every method is a no-op, gradients and metrics are inert. */
function createContextStub(): unknown {
  const store: Record<string | symbol, unknown> = {};
  return new Proxy(store, {
    get: (target, key) => {
      if (key in target) return target[key];
      return () => ({
        addColorStop: () => undefined,
        data: new Uint8ClampedArray(4),
        setTransform: () => undefined,
        width: 10,
      });
    },
    set: (target, key, value) => {
      target[key] = value;
      return true;
    },
  });
}

/** Scripted server that records every co-op frame the client sends. */
class FakeServer implements WanderersRoomTransport {
  public frames: WanderersCoopSyncPayload[] = [];
  public initialZone: "home" | "wilds" = "wilds";
  /** Live record for the local player, as sent to someone reconnecting. */
  public livePosition: { x: number; y: number } | null = null;
  public onStarted: () => void = () => undefined;
  public emitCoopFrame(frame: unknown): void {
    for (const listener of this.gameListeners.get(
      EVENTS.serverToClient.wanderersCoopFrame,
    ) ?? []) {
      listener(frame);
    }
  }
  private room: MultiplayerRoomState<WanderersServerRoomState> | null = null;
  private readonly gameListeners = new Map<
    string,
    Set<(payload: unknown) => void>
  >();
  private readonly connection = new Set<(connected: boolean) => void>();
  private readonly roomListeners = new Set<
    (room: MultiplayerRoomState<WanderersServerRoomState>) => void
  >();

  connect() {
    for (const listener of this.connection) listener(true);
  }
  disconnect() {}
  async createRoom(
    payload: Parameters<WanderersRoomTransport["createRoom"]>[0],
  ) {
    this.room = {
      createdAt: "2026-01-01T00:00:00.000Z",
      gameId: WANDERERS_GAME_ID,
      gameState: payload.initialState,
      hostPlayerId: payload.player.id,
      id: "ABC234",
      maxPlayers: 4,
      players: [{ ...payload.player, joinedAt: "2026-01-01T00:00:00.000Z" }],
      revision: 1,
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    return { ok: true as const, room: this.room };
  }
  async joinRoom() {
    return { ok: true as const, room: this.room };
  }
  async leaveRoom() {
    return { ok: true as const, room: null };
  }
  onConnectionChange(listener: (connected: boolean) => void) {
    this.connection.add(listener);
    return () => void this.connection.delete(listener);
  }
  onError() {
    return () => undefined;
  }
  onGameEvent<Payload>(event: string, listener: (payload: Payload) => void) {
    const listeners = this.gameListeners.get(event) ?? new Set();
    this.gameListeners.set(event, listeners);
    listeners.add(listener as (payload: unknown) => void);
    return () => void listeners.delete(listener as (payload: unknown) => void);
  }
  onRoomState(
    listener: (room: MultiplayerRoomState<WanderersServerRoomState>) => void,
  ) {
    this.roomListeners.add(listener);
    return () => void this.roomListeners.delete(listener);
  }
  async sendGameCommand<Result>(
    event: string,
    payload: unknown,
  ): Promise<Result> {
    let ack: WanderersCommandAck = { ok: true };
    if (event === EVENTS.clientToServer.wanderersSyncCoopFrame) {
      this.frames.push(structuredClone(payload) as WanderersCoopSyncPayload);
    }
    if (event === EVENTS.clientToServer.wanderersStartRun && this.room) {
      const player = this.room.players[0];
      if (!player) throw new Error("The host must be in the room.");
      const roomState = startedRoomState(
        player.id,
        player.name,
        this.initialZone,
      );
      this.room = { ...this.room, gameState: roomState, revision: 2 };
      const snapshot: WanderersCompactSnapshot = { roomState, seq: 1 };
      if (this.livePosition) {
        snapshot.coopPlayers = {
          [player.id]: {
            ...roomState.members[player.id],
            position: this.livePosition,
          } as unknown as WanderersCoopPlayerState,
        };
      }
      // Same order as the backend: room state, snapshot broadcast, then ack.
      for (const listener of this.roomListeners) listener(this.room);
      for (const listener of this.gameListeners.get(
        EVENTS.serverToClient.wanderersCombatSnapshot,
      ) ?? [])
        listener(snapshot);
      this.onStarted();
      ack = { ok: true, room: this.room, snapshot };
    }
    return ack as Result;
  }
}

const saved = {
  caf: globalThis.cancelAnimationFrame,
  fetch: globalThis.fetch,
  getContext: HTMLCanvasElement.prototype.getContext,
  raf: globalThis.requestAnimationFrame,
};
let unmount: (() => Promise<void>) | null = null;

afterEach(async () => {
  await unmount?.();
  unmount = null;
  activeTransport = undefined;
  globalThis.requestAnimationFrame = saved.raf;
  globalThis.cancelAnimationFrame = saved.caf;
  globalThis.fetch = saved.fetch;
  HTMLCanvasElement.prototype.getContext = saved.getContext;
  sessionStorage.clear();
  localStorage.clear();
  setPageUrl("about:blank");
});
afterAll(() => {
  mock.module("@/services/multiplayer/useWanderersRoom", () => ({
    ...roomHook,
    useWanderersRoom: realUseWanderersRoom,
  }));
});

/** Points happy-dom at a page URL; `next/image` cannot parse `about:blank`. */
function setPageUrl(url: string): void {
  (
    window as unknown as { happyDOM: { setURL: (url: string) => void } }
  ).happyDOM.setURL(url);
}

/** Mounts the real game screen with a manual animation clock. */
async function mountGame(server: FakeServer) {
  activeTransport = server;
  const pending = new Map<number, FrameRequestCallback>();
  let nextId = 1;
  let now = performance.now();
  const raf = (callback: FrameRequestCallback) => {
    pending.set(nextId, callback);
    return nextId++;
  };
  const caf = (id: number) => void pending.delete(id);
  globalThis.requestAnimationFrame = raf;
  globalThis.cancelAnimationFrame = caf;
  window.requestAnimationFrame = raf;
  window.cancelAnimationFrame = caf;
  globalThis.fetch = (() =>
    Promise.reject(new Error("offline"))) as unknown as typeof fetch;
  HTMLCanvasElement.prototype.getContext =
    createContextStub as unknown as typeof saved.getContext;
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, React });

  const pump = (count: number) => {
    for (let i = 0; i < count; i += 1) {
      now += 16.7;
      const batch = [...pending.values()];
      pending.clear();
      for (const callback of batch) callback(now);
    }
  };
  setPageUrl("http://localhost:3000/");
  const { createRoot } = await import("react-dom/client");
  const { TheWanderersExperience } = await import("../TheWanderersExperience");
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      createElement(TheWanderersExperience, {
        onExit: () => undefined,
      } as never),
    );
  });
  unmount = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  const click = async (label: RegExp) => {
    const button = [...document.querySelectorAll("button")].find((el) =>
      label.test(`${el.textContent} ${el.getAttribute("aria-label")}`),
    );
    if (!button) {
      const labels = [...document.querySelectorAll("button")].map(
        (el) => el.textContent || el.getAttribute("aria-label"),
      );
      throw new Error(`No button ${label}; found: ${labels.join(" | ")}`);
    }
    await act(async () => button.click());
  };
  return { click, pump };
}

describe("co-op spawn", () => {
  test("starting a run and jumping straight in spawns in the Sanctum", async () => {
    const server = new FakeServer();
    const game = await mountGame(server);
    await act(async () => game.pump(5));
    await game.click(/open menu/i);
    await game.click(/co-?op/i);
    await game.click(/create co-op room/i);
    // Frames that run before React swaps Haven Town for the Wilds.
    server.onStarted = () => game.pump(3);
    await game.click(/start|begin|embark/i);
    await act(async () => game.pump(60));

    expect(server.frames.length).toBeGreaterThan(0);
    const positions = server.frames.map((frame) => frame.player.position);
    for (const position of positions) expect(position.x).toBeLessThan(-224);
  });

  test("a live co-op record still restores the player where they were", async () => {
    const server = new FakeServer();
    server.livePosition = { x: -170, y: -6 };
    const game = await mountGame(server);
    await game.click(/open menu/i);
    await game.click(/co-?op/i);
    await game.click(/create co-op room/i);
    await game.click(/start|begin|embark/i);
    await act(async () => game.pump(60));

    const last = server.frames.at(-1)?.player.position;
    expect(last?.x).toBeGreaterThan(-180);
    expect(last?.x).toBeLessThan(-160);
  });

  test("starts in Haven Town when zone is home and enters the Tower once the room agrees", async () => {
    const server = new FakeServer();
    server.initialZone = "home";
    const game = await mountGame(server);
    await game.click(/open menu/i);
    await game.click(/co-?op/i);
    await game.click(/create co-op room/i);
    await game.click(/start|begin|embark/i);
    await act(async () => game.pump(40));

    expect(server.frames.length).toBeGreaterThan(0);
    const homePos = server.frames.at(-1)?.player.position;
    expect(Math.abs(homePos?.x ?? 999)).toBeLessThanOrEqual(12);
    expect(Math.abs(homePos?.y ?? 999)).toBeLessThanOrEqual(9);
    expect(server.frames.every((f) => f.world === undefined)).toBe(true);

    // Server broadcasts zone transition to "wilds" after unanimous Tower vote.
    const samplePlayer = server.frames.at(-1)?.player;
    await act(async () => {
      server.emitCoopFrame({
        events: [],
        phase: "playing",
        player: { ...samplePlayer, id: "ally-2", name: "Ally", seq: 1 },
        roomId: "ABC234",
        runId: "run-1",
        towerVotePlayerIds: [],
        zone: "wilds",
      });
      game.pump(40);
    });

    const wildsPos = server.frames.at(-1)?.player.position;
    expect(wildsPos?.x).toBeLessThan(-224);
  });
});
