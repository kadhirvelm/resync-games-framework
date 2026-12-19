import { describe, expect, test } from "bun:test";
import {
  POWER_RECIPE_SCHEMA_VERSION,
  type PowerRecipe,
  WANDERERS_GAME_ID,
  WanderersCombatEventsDefinition,
  type WanderersCommandAck,
  type WanderersCompactSnapshot,
  type WanderersDeltaFrame,
  type WanderersDomainEvent,
  type WanderersServerRoomState,
} from "@resync-game-framework/api";
import { Window } from "happy-dom";
import { act, createElement, useEffect } from "react";
import type {
  MultiplayerCommandResult,
  MultiplayerRoomState,
} from "../../../services/multiplayer/multiplayerRoomClient";
import {
  type UseWanderersRoomOptions,
  type UseWanderersRoomResult,
  useWanderersRoom,
} from "../../../services/multiplayer/useWanderersRoom";
import {
  WanderersRoomClient,
  type WanderersRoomTransport,
} from "../../../services/multiplayer/wanderersRoomClient";
import {
  type CoopPartyMember,
  canApplyOnlineLabMutation,
  canLocalActorAct,
  createWanderersClientWorldState,
  evictDepartedRemoteActors,
  getInterpolatedActorPosition,
  getOnlineLabIsolationPolicy,
  isStaleSelfReviveAttempt,
  predictLocalMovement,
  reconcileDelta,
  reconcileSnapshot,
  stepPredictedMovePosition,
  stepRemoteActorInterpolation,
  toCoopPartyMembersFromServer,
  toCoopStateFromServer,
  WANDERERS_NET_ARENA_BOUNDS,
  WANDERERS_NET_FIXED_TICK_SECONDS,
  WANDERERS_NET_MAX_DEFEATED_ENEMY_IDS,
  WANDERERS_NET_MAX_PENDING_INPUTS,
  WANDERERS_NET_MAX_SNAPSHOT_BYTES,
  WANDERERS_NET_PLAYER_MOVE_SPEED,
  WANDERERS_NET_SNAP_DISTANCE_THRESHOLD,
  WANDERERS_NET_WALK_SLOW_FACTOR,
} from "../logic/coopMultiplayer";

function makeRoomState(
  overrides?: Partial<WanderersServerRoomState>,
): WanderersServerRoomState {
  return {
    allowLabMutations: false,
    defeatedEnemyIds: [],
    enemies: [
      {
        airborneHeight: 0,
        health: 80,
        id: "enemy-1",
        isAlpha: false,
        isBoss: false,
        kind: "slime",
        maxHealth: 80,
        position: { x: 4, y: 0 },
        statuses: [],
      },
    ],
    members: {
      p1: {
        downedReviveProgress: 0,
        facing: 1,
        health: 100,
        id: "p1",
        lastProcessedSeq: 0,
        level: 1,
        mana: 100,
        maxHealth: 100,
        maxMana: 100,
        name: "Alice",
        position: { x: 0, y: 0 },
        status: "alive",
      },
      p2: {
        downedReviveProgress: 0,
        facing: -1,
        health: 100,
        id: "p2",
        lastProcessedSeq: 0,
        level: 1,
        mana: 100,
        maxHealth: 100,
        maxMana: 100,
        name: "Bob",
        position: { x: 2, y: 0 },
        status: "alive",
      },
    },
    phase: "playing",
    runId: "run-1",
    runNonce: 1,
    seed: 42,
    tick: 1,
    ...overrides,
  };
}

function makeSnapshot(
  seq: number,
  overrides?: Partial<WanderersServerRoomState>,
): WanderersCompactSnapshot {
  return {
    roomState: makeRoomState(overrides),
    seq,
  };
}

function makeEvent(
  overrides?: Partial<WanderersDomainEvent>,
): WanderersDomainEvent {
  return {
    actorId: "p1",
    castId: "cast-1",
    depth: 0,
    eventId: "ev-1",
    kind: "damage-dealt",
    origin: { x: 4, y: 0 },
    originEntityKind: "projectile",
    seq: 1,
    tags: ["damage"],
    team: "player",
    tick: 2,
    ...overrides,
  };
}

function makeSampleRecipe(): PowerRecipe {
  return {
    activation: { mode: "active-press", slotHint: 0 },
    costs: { cooldownSeconds: 1, manaCost: 10, maxCharges: 1 },
    delivery: "projectile",
    description: "Test lab bolt.",
    geometry: { count: 1, pattern: "single", radius: 0.4, range: 8 },
    id: "lab-test-bolt",
    name: "Lab Test Bolt",
    nodes: [],
    presentation: { accentColor: "#38bdf8" },
    schemaVersion: POWER_RECIPE_SCHEMA_VERSION,
    source: "ability",
    tags: ["lab"],
    targeting: { maxRange: 8, mode: "aim-direction" },
  };
}

class MockTransport implements WanderersRoomTransport {
  public readonly sentCommands: Array<{ event: string; payload: unknown }> = [];
  public connectionListeners = new Set<(connected: boolean) => void>();
  public errorListeners = new Set<(message: string) => void>();
  public roomListeners = new Set<
    (room: MultiplayerRoomState<WanderersServerRoomState>) => void
  >();
  public gameEventListeners = new Map<
    string,
    Set<(payload: unknown) => void>
  >();
  public commandHandler: (
    event: string,
    payload: unknown,
  ) => Promise<WanderersCommandAck> = async () => ({
    error: { code: "INVALID_REQUEST", message: "No handler configured." },
    ok: false,
  });
  public createRoomHandler: (
    payload: Parameters<WanderersRoomTransport["createRoom"]>[0],
  ) => Promise<MultiplayerCommandResult<WanderersServerRoomState>> = async (
    payload,
  ) => {
    const room: MultiplayerRoomState<WanderersServerRoomState> = {
      createdAt: "2026-01-01T00:00:00.000Z",
      gameId: payload.gameId,
      gameState: payload.initialState,
      hostPlayerId: payload.player.id,
      id: "ABC234",
      maxPlayers: payload.maxPlayers ?? 4,
      players: [
        {
          id: payload.player.id,
          joinedAt: "2026-01-01T00:00:00.000Z",
          name: payload.player.name,
        },
      ],
      revision: 1,
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    return { ok: true, room };
  };
  public joinRoomHandler: (
    payload: Parameters<WanderersRoomTransport["joinRoom"]>[0],
  ) => Promise<MultiplayerCommandResult<WanderersServerRoomState>> = async (
    payload,
  ) => {
    const room: MultiplayerRoomState<WanderersServerRoomState> = {
      createdAt: "2026-01-01T00:00:00.000Z",
      gameId: payload.gameId,
      gameState: makeRoomState(),
      hostPlayerId: "p1",
      id: payload.roomId,
      maxPlayers: 4,
      players: [
        {
          id: "p1",
          joinedAt: "2026-01-01T00:00:00.000Z",
          name: "Alice",
        },
        {
          id: payload.player.id,
          joinedAt: "2026-01-01T00:00:01.000Z",
          name: payload.player.name,
        },
      ],
      revision: 2,
      updatedAt: "2026-01-01T00:00:01.000Z",
    };
    return { ok: true, room };
  };

  public connect(): void {
    this.emitConnection(true);
  }

  public disconnect(): void {
    this.emitConnection(false);
  }

  public createRoom(
    payload: Parameters<WanderersRoomTransport["createRoom"]>[0],
  ): Promise<MultiplayerCommandResult<WanderersServerRoomState>> {
    return this.createRoomHandler(payload);
  }

  public joinRoom(
    payload: Parameters<WanderersRoomTransport["joinRoom"]>[0],
  ): Promise<MultiplayerCommandResult<WanderersServerRoomState>> {
    return this.joinRoomHandler(payload);
  }

  public async leaveRoom(): Promise<
    MultiplayerCommandResult<WanderersServerRoomState>
  > {
    return { ok: true, room: null };
  }

  public onConnectionChange(
    listener: (connected: boolean) => void,
  ): () => void {
    this.connectionListeners.add(listener);
    return () => this.connectionListeners.delete(listener);
  }

  public onError(listener: (message: string) => void): () => void {
    this.errorListeners.add(listener);
    return () => this.errorListeners.delete(listener);
  }

  public onRoomState(
    listener: (room: MultiplayerRoomState<WanderersServerRoomState>) => void,
  ): () => void {
    this.roomListeners.add(listener);
    return () => this.roomListeners.delete(listener);
  }

  public onGameEvent<Payload>(
    event: string,
    listener: (payload: Payload) => void,
  ): () => void {
    let set = this.gameEventListeners.get(event);
    if (!set) {
      set = new Set();
      this.gameEventListeners.set(event, set);
    }
    const wrapped = listener as (payload: unknown) => void;
    set.add(wrapped);
    return () => set?.delete(wrapped);
  }

  public sendGameCommand<Result>(
    event: string,
    payload: unknown,
  ): Promise<Result> {
    this.sentCommands.push({ event, payload });
    return this.commandHandler(event, payload) as Promise<Result>;
  }

  public emitConnection(connected: boolean): void {
    for (const listener of this.connectionListeners) {
      listener(connected);
    }
  }

  public emitRoom(room: MultiplayerRoomState<WanderersServerRoomState>): void {
    for (const listener of this.roomListeners) {
      listener(room);
    }
  }

  public emitGameEvent(event: string, payload: unknown): void {
    const set = this.gameEventListeners.get(event);
    if (!set) return;
    for (const listener of set) {
      listener(payload);
    }
  }
}

describe("powerLabD5Network · prediction, reconciliation & interpolation", () => {
  test("predicts local movement identically to backend math and replays unacked inputs on reconciliation", () => {
    const step =
      WANDERERS_NET_PLAYER_MOVE_SPEED * WANDERERS_NET_FIXED_TICK_SECONDS;
    const slowStep = step * WANDERERS_NET_WALK_SLOW_FACTOR;
    let state = createWanderersClientWorldState("p1", makeSnapshot(1));

    // Predict 4 right movement inputs (input 4 slow-walked).
    for (let seq = 1; seq <= 4; seq += 1) {
      const res = predictLocalMovement(state, {
        actorId: "p1",
        clientTick: seq,
        moveInput: { x: 1, y: 0 },
        seq,
        walkSlow: seq === 4,
      });
      expect(res.accepted).toBe(true);
      state = res.state;
    }

    expect(state.pendingInputs).toHaveLength(4);
    expect(state.predictedLocalPosition.x).toBeCloseTo(step * 3 + slowStep, 5);
    expect(state.predictedLocalFacing).toBe(1);

    // Server acknowledges seq 1..2 with exact position.
    const delta: WanderersDeltaFrame = {
      changedActors: [
        {
          downedReviveProgress: 0,
          facing: 1,
          health: 100,
          id: "p1",
          lastProcessedSeq: 2,
          level: 1,
          mana: 100,
          maxHealth: 100,
          maxMana: 100,
          name: "Alice",
          position: { x: Number((step * 2).toFixed(2)), y: 0 },
          status: "alive",
        },
      ],
      changedEnemies: [],
      events: [],
      removedEnemyIds: [],
      runId: "run-1",
      seq: 1,
      tick: 2,
    };

    const reconciled = reconcileDelta(state, delta);
    expect(reconciled.result.accepted).toBe(true);
    expect(reconciled.result.acknowledgedSeq).toBe(2);
    expect(reconciled.result.replayedCount).toBe(2);
    expect(reconciled.state.pendingInputs.map((i) => i.seq)).toEqual([3, 4]);
    expect(reconciled.state.predictedLocalPosition.x).toBeCloseTo(
      step * 3 + slowStep,
      2,
    );

    const firstChanged = delta.changedActors[0];
    expect(firstChanged).toBeDefined();
    if (!firstChanged) return;

    // Server correction (knockback/wall divergence) adjusts predicted position cleanly.
    const corrected = reconcileDelta(reconciled.state, {
      ...delta,
      changedActors: [
        {
          ...firstChanged,
          lastProcessedSeq: 3,
          position: { x: 0.25, y: 0.5 },
        },
      ],
      seq: 2,
      tick: 3,
    });
    expect(corrected.result.accepted).toBe(true);
    expect(corrected.result.replayedCount).toBe(1);
    expect(corrected.result.predictionErrorDistance).toBeGreaterThan(0.5);
    expect(corrected.state.predictedLocalPosition.x).toBeCloseTo(
      0.25 + slowStep,
      4,
    );
    expect(corrected.state.predictedLocalPosition.y).toBeCloseTo(0.5, 4);
  });

  test("clamps predicted movement to arena bounds and bounds pending input queue", () => {
    const edge = stepPredictedMovePosition(
      { x: WANDERERS_NET_ARENA_BOUNDS.maxX - 0.1, y: 0 },
      { x: 1, y: 0 },
      false,
    );
    expect(edge.position.x).toBe(WANDERERS_NET_ARENA_BOUNDS.maxX);

    let state = createWanderersClientWorldState("p1", makeSnapshot(1));
    for (let seq = 1; seq <= WANDERERS_NET_MAX_PENDING_INPUTS + 25; seq += 1) {
      state = predictLocalMovement(state, {
        actorId: "p1",
        clientTick: seq,
        moveInput: { x: 1, y: 0 },
        seq,
        walkSlow: false,
      }).state;
    }
    expect(state.pendingInputs).toHaveLength(WANDERERS_NET_MAX_PENDING_INPUTS);
    expect(state.pendingInputs[0]?.seq).toBe(26);

    // Rejects non-monotonic seq.
    const badSeq = predictLocalMovement(state, {
      actorId: "p1",
      clientTick: 999,
      moveInput: { x: 1, y: 0 },
      seq: 10,
      walkSlow: false,
    });
    expect(badSeq.accepted).toBe(false);
    expect(badSeq.reason).toBe("non-monotonic-seq");
  });

  test("interpolates remote actors smoothly, snaps teleports, and evicts departed players", () => {
    let state = createWanderersClientWorldState("p1", makeSnapshot(1));
    const startP2 = getInterpolatedActorPosition(state, "p2");
    expect(startP2).toEqual({ x: 2, y: 0 });

    const p2 = state.roomState?.members.p2;
    expect(p2).toBeDefined();
    if (!p2) return;

    // Server moves p2 from (2, 0) to (3, 1).
    state = reconcileDelta(state, {
      changedActors: [
        {
          ...p2,
          position: { x: 3, y: 1 },
        },
      ],
      changedEnemies: [],
      events: [],
      removedEnemyIds: [],
      runId: "run-1",
      seq: 1,
      tick: 2,
    }).state;

    // Immediately after delta, renderPosition starts smoothly at previous position.
    expect(getInterpolatedActorPosition(state, "p2")).toEqual({ x: 2, y: 0 });

    // Halfway through 0.1s interpolation window -> midpoint (2.5, 0.5).
    state = stepRemoteActorInterpolation(state, 0.05);
    const midP2 = getInterpolatedActorPosition(state, "p2");
    expect(midP2?.x).toBeCloseTo(2.5, 4);
    expect(midP2?.y).toBeCloseTo(0.5, 4);

    // Remaining half -> arrives at (3, 1).
    state = stepRemoteActorInterpolation(state, 0.05);
    expect(getInterpolatedActorPosition(state, "p2")).toEqual({ x: 3, y: 1 });

    // Large teleport (> SNAP threshold) snaps immediately.
    state = reconcileDelta(state, {
      changedActors: [
        {
          ...p2,
          position: {
            x: 3 + WANDERERS_NET_SNAP_DISTANCE_THRESHOLD + 2,
            y: 1,
          },
        },
      ],
      changedEnemies: [],
      events: [],
      removedEnemyIds: [],
      runId: "run-1",
      seq: 2,
      tick: 3,
    }).state;
    expect(getInterpolatedActorPosition(state, "p2")?.x).toBeCloseTo(
      3 + WANDERERS_NET_SNAP_DISTANCE_THRESHOLD + 2,
      4,
    );

    // Leaving room evicts p2 cleanly.
    state = evictDepartedRemoteActors(state, ["p1"]);
    expect(state.remoteActors.p2).toBeUndefined();
    expect(state.roomState?.members.p2).toBeUndefined();
    expect(getInterpolatedActorPosition(state, "p2")).toBeNull();
  });
});

describe("powerLabD5Network · ordering, stale run & recovery guards", () => {
  test("rejects duplicate, out-of-order, superseded, stale-tick, and stale-runId frames", () => {
    let state = createWanderersClientWorldState(
      "p1",
      makeSnapshot(10, { tick: 10 }),
    );

    // Duplicate snapshot rejected right after applying snapshot 10.
    const dupSnap = reconcileSnapshot(state, makeSnapshot(10, { tick: 10 }));
    expect(dupSnap.result.accepted).toBe(false);
    expect(dupSnap.result.status).toBe("rejected-duplicate");

    // Delta with seq < lastSnapshotSeq (10) is superseded.
    const superseded = reconcileDelta(state, {
      changedActors: [],
      changedEnemies: [],
      events: [],
      removedEnemyIds: [],
      runId: "run-1",
      seq: 9,
      tick: 10,
    });
    expect(superseded.result.accepted).toBe(false);
    expect(superseded.result.status).toBe("rejected-superseded");

    // Backend createCompactSnapshot stamps nextDeltaSeq, so delta.seq === lastSnapshotSeq MUST be accepted!
    const validDelta = reconcileDelta(state, {
      changedActors: [],
      changedEnemies: [],
      events: [makeEvent({ eventId: "ev-10", seq: 1 })],
      removedEnemyIds: [],
      runId: "run-1",
      seq: 10,
      tick: 11,
    });
    expect(validDelta.result.accepted).toBe(true);
    state = validDelta.state;

    // Duplicate delta rejected.
    const dupDelta = reconcileDelta(state, {
      changedActors: [],
      changedEnemies: [],
      events: [makeEvent({ eventId: "ev-10", seq: 1 })],
      removedEnemyIds: [],
      runId: "run-1",
      seq: 10,
      tick: 11,
    });
    expect(dupDelta.result.accepted).toBe(false);
    expect(dupDelta.result.status).toBe("rejected-duplicate");
    expect(state.recentEvents).toHaveLength(1);

    // Out-of-order / stale tick delta rejected.
    const staleTick = reconcileDelta(state, {
      changedActors: [],
      changedEnemies: [],
      events: [],
      removedEnemyIds: [],
      runId: "run-1",
      seq: 11,
      tick: 5,
    });
    expect(staleTick.result.accepted).toBe(false);
    expect(staleTick.result.status).toBe("rejected-stale-tick");

    // Stale runId rejected.
    const staleRun = reconcileDelta(state, {
      changedActors: [],
      changedEnemies: [],
      events: [],
      removedEnemyIds: [],
      runId: "run-old",
      seq: 99,
      tick: 99,
    });
    expect(staleRun.result.accepted).toBe(false);
    expect(staleRun.result.status).toBe("rejected-stale-run");

    // Sequence gap flags needsSync.
    const gapped = reconcileDelta(state, {
      changedActors: [],
      changedEnemies: [],
      events: [],
      removedEnemyIds: [],
      runId: "run-1",
      seq: 14,
      tick: 14,
    });
    expect(gapped.result.accepted).toBe(true);
    expect(gapped.result.needsSync).toBe(true);
    state = gapped.state;

    // Snapshot superseded by newer applied delta (seq 10 < lastDeltaSeq 14) rejected as out-of-order.
    const supersededSnap = reconcileSnapshot(
      state,
      makeSnapshot(10, { tick: 14 }),
    );
    expect(supersededSnap.result.accepted).toBe(false);
    expect(supersededSnap.result.status).toBe("rejected-out-of-order");

    // Recovery snapshot (seq 15, forceRecovery: true) clears needsSync cleanly.
    const forcedSnap = reconcileSnapshot(
      state,
      makeSnapshot(15, { tick: 14 }),
      { forceRecovery: true },
    );
    expect(forcedSnap.result.accepted).toBe(true);
    expect(forcedSnap.state.needsSync).toBe(false);
    state = forcedSnap.state;

    // Older runNonce snapshot rejected.
    const oldNonce = reconcileSnapshot(
      state,
      makeSnapshot(99, { runId: "run-0", runNonce: 0, tick: 99 }),
    );
    expect(oldNonce.result.accepted).toBe(false);
    expect(oldNonce.result.status).toBe("rejected-stale-run");

    // New run snapshot (higher runNonce) resets sequences and pending queue.
    state = predictLocalMovement(state, {
      actorId: "p1",
      clientTick: 20,
      moveInput: { x: 1, y: 0 },
      seq: 1,
      walkSlow: false,
    }).state;
    const newRun = reconcileSnapshot(
      state,
      makeSnapshot(1, { runId: "run-2", runNonce: 2, tick: 0 }),
    );
    expect(newRun.result.accepted).toBe(true);
    expect(newRun.state.lastAcceptedRunId).toBe("run-2");
    expect(newRun.state.lastDeltaSeq).toBe(0);
    expect(newRun.state.pendingInputs).toHaveLength(0);
    expect(newRun.state.recentEvents).toHaveLength(0);

    // Verify compact snapshot stays well below 64 KiB budget.
    const bytes = new TextEncoder().encode(
      JSON.stringify(makeSnapshot(1)),
    ).length;
    expect(bytes).toBeLessThan(WANDERERS_NET_MAX_SNAPSHOT_BYTES);
  });

  test("rejects malformed snapshots and deltas gracefully", () => {
    const state = createWanderersClientWorldState("p1");
    const badSnap = reconcileSnapshot(state, {
      seq: -1,
    } as unknown as WanderersCompactSnapshot);
    expect(badSnap.result.accepted).toBe(false);
    expect(badSnap.result.status).toBe("rejected-invalid");

    const badDelta = reconcileDelta(state, {
      runId: "",
    } as unknown as WanderersDeltaFrame);
    expect(badDelta.result.accepted).toBe(false);
    expect(badDelta.result.status).toBe("rejected-invalid");
  });
});

describe("powerLabD5Network · online Power Lab isolation & downed guards", () => {
  test("enforces online Power Lab isolation policy strictly", () => {
    // Solo room: lab allowed, local pause/invuln allowed, never publishes preview.
    expect(canApplyOnlineLabMutation(null, false)).toBe(true);
    expect(getOnlineLabIsolationPolicy(null, false)).toEqual({
      allowAdminMutations: true,
      grantsInvulnerability: true,
      isOnlineRoom: false,
      pausesParty: true,
      publishesPreviewResults: false,
    });

    // Online room without allowLabMutations: NEVER pauses, NEVER invulnerable, NEVER publishes, blocks admin mutations.
    const restrictedRoom = makeRoomState({ allowLabMutations: false });
    expect(canApplyOnlineLabMutation(restrictedRoom, true)).toBe(false);
    expect(getOnlineLabIsolationPolicy(restrictedRoom, true)).toEqual({
      allowAdminMutations: false,
      grantsInvulnerability: false,
      isOnlineRoom: true,
      pausesParty: false,
      publishesPreviewResults: false,
    });

    // Online room with missing roomState still fails closed.
    expect(canApplyOnlineLabMutation(null, true)).toBe(false);

    // Online test room with allowLabMutations === true allows admin mutations, still NEVER pauses/grants invuln/publishes preview.
    const labRoom = makeRoomState({ allowLabMutations: true });
    expect(canApplyOnlineLabMutation(labRoom, true)).toBe(true);
    expect(getOnlineLabIsolationPolicy(labRoom, true)).toEqual({
      allowAdminMutations: true,
      grantsInvulnerability: false,
      isOnlineRoom: true,
      pausesParty: false,
      publishesPreviewResults: false,
    });
  });

  test("blocks downed local inputs and stale self-revives while accepting authoritative revives", () => {
    const downedState = makeRoomState({
      members: {
        p1: {
          downedReviveProgress: 0.4,
          facing: 1,
          health: 0,
          id: "p1",
          lastProcessedSeq: 5,
          level: 1,
          mana: 50,
          maxHealth: 100,
          maxMana: 100,
          name: "Alice",
          position: { x: 1, y: 1 },
          status: "downed",
        },
        p2: {
          downedReviveProgress: 0,
          facing: -1,
          health: 100,
          id: "p2",
          lastProcessedSeq: 3,
          level: 1,
          mana: 100,
          maxHealth: 100,
          maxMana: 100,
          name: "Bob",
          position: { x: 2, y: 1 },
          status: "alive",
        },
      },
      tick: 20,
    });

    expect(canLocalActorAct(downedState.members.p1, "playing")).toBe(false);
    expect(canLocalActorAct(downedState.members.p2, "playing")).toBe(true);
    expect(canLocalActorAct(downedState.members.p2, "wiped")).toBe(false);

    expect(
      isStaleSelfReviveAttempt(
        downedState.members.p1,
        { lastProcessedSeq: 4, status: "alive" },
        20,
        21,
      ),
    ).toBe(true);
    expect(
      isStaleSelfReviveAttempt(
        downedState.members.p1,
        { lastProcessedSeq: 5, status: "alive" },
        20,
        19,
      ),
    ).toBe(true);

    let state = createWanderersClientWorldState("p1", {
      roomState: downedState,
      seq: 10,
    });

    // Local movement while downed is blocked.
    const blockedMove = predictLocalMovement(state, {
      actorId: "p1",
      clientTick: 21,
      moveInput: { x: 1, y: 0 },
      seq: 6,
      walkSlow: false,
    });
    expect(blockedMove.accepted).toBe(false);
    expect(blockedMove.reason).toBe("actor-downed");

    const downedP1 = downedState.members.p1;
    expect(downedP1).toBeDefined();
    if (!downedP1) return;

    // Delta trying to revive p1 at same tick WITHOUT actor-revived event is ignored.
    const fakeRevive = reconcileDelta(state, {
      changedActors: [
        {
          ...downedP1,
          health: 100,
          lastProcessedSeq: 5,
          status: "alive",
        },
      ],
      changedEnemies: [],
      events: [],
      removedEnemyIds: [],
      runId: "run-1",
      seq: 10,
      tick: 20,
    });
    expect(fakeRevive.state.roomState?.members.p1?.status).toBe("downed");
    expect(fakeRevive.state.roomState?.members.p1?.health).toBe(0);
    state = fakeRevive.state;

    // Authoritative delta WITH actor-revived event revives p1 cleanly.
    const realRevive = reconcileDelta(state, {
      changedActors: [
        {
          ...downedP1,
          downedReviveProgress: 0,
          health: 50,
          lastProcessedSeq: 5,
          status: "alive",
        },
      ],
      changedEnemies: [],
      events: [
        makeEvent({
          actorId: "p2",
          amount: 50,
          eventId: "ev-revive",
          kind: "actor-revived",
          targetId: "p1",
        }),
      ],
      removedEnemyIds: [],
      runId: "run-1",
      seq: 11,
      tick: 21,
    });
    expect(realRevive.state.roomState?.members.p1?.status).toBe("alive");
    expect(realRevive.state.roomState?.members.p1?.health).toBe(50);
    expect(
      canLocalActorAct(realRevive.state.roomState?.members.p1, "playing"),
    ).toBe(true);
  });
});

describe("powerLabD5Network · WanderersRoomClient adapter", () => {
  test("blocks unauthorized online lab mutations before wire send and auto-syncs on reconnect", async () => {
    const transport = new MockTransport();
    const client = new WanderersRoomClient({
      playerId: "p1",
      playerName: "Alice",
      transport,
    });

    const restrictedSnapshot = makeSnapshot(1, {
      allowLabMutations: false,
      members: {
        p1: {
          downedReviveProgress: 0,
          facing: 1,
          health: 100,
          id: "p1",
          lastProcessedSeq: 3,
          level: 1,
          mana: 100,
          maxHealth: 100,
          maxMana: 100,
          name: "Alice",
          position: { x: 0, y: 0 },
          status: "alive",
        },
      },
      tick: 5,
    });

    const initialP1 = restrictedSnapshot.roomState.members.p1;
    if (!initialP1) {
      throw new Error("Expected p1 in restricted snapshot.");
    }

    transport.commandHandler = async (event) => {
      if (
        event ===
        WanderersCombatEventsDefinition.clientToServer.wanderersStartRun
      ) {
        return { ok: true, snapshot: restrictedSnapshot };
      }
      if (
        event ===
        WanderersCombatEventsDefinition.clientToServer.wanderersRequestSync
      ) {
        return {
          ok: true,
          snapshot: makeSnapshot(2, {
            allowLabMutations: false,
            members: {
              p1: {
                ...initialP1,
                health: 0,
                lastProcessedSeq: 7,
                status: "downed",
              },
            },
            tick: 12,
          }),
        };
      }
      return { ok: true };
    };

    client.connect();
    await client.createRoom();
    const started = await client.startRun({ seed: 42 });
    expect(started.ok).toBe(true);
    expect(client.getIsOnlineRoom()).toBe(true);
    expect(client.canApplyLabMutation()).toBe(false);
    expect(client.getLabIsolationPolicy().pausesParty).toBe(false);
    expect(client.getLabIsolationPolicy().grantsInvulnerability).toBe(false);

    const commandsBefore = transport.sentCommands.length;
    const blockedAdmin = await client.submitAdminAction({
      kind: "full-restore",
    });
    expect(blockedAdmin.ok).toBe(false);
    const blockedTestCast = await client.submitTestCast(makeSampleRecipe(), {
      x: 1,
      y: 0,
    });
    expect(blockedTestCast.ok).toBe(false);
    expect(transport.sentCommands).toHaveLength(commandsBefore);

    // Simulate transient disconnect + reconnect -> rejoins room THEN triggers wanderersRequestSync (B4).
    const order: string[] = [];
    const origJoin = transport.joinRoomHandler;
    transport.joinRoomHandler = async (payload) => {
      order.push("joinRoom");
      return origJoin(payload);
    };
    const origCmd = transport.commandHandler;
    transport.commandHandler = async (event, payload) => {
      if (
        event ===
        WanderersCombatEventsDefinition.clientToServer.wanderersRequestSync
      ) {
        order.push("requestSync");
      }
      return origCmd(event, payload);
    };

    transport.emitConnection(false);
    transport.emitConnection(true);
    await flushMicrotasks();

    expect(order).toEqual(["joinRoom", "requestSync"]);
    const syncCalls = transport.sentCommands.filter(
      (cmd) =>
        cmd.event ===
        WanderersCombatEventsDefinition.clientToServer.wanderersRequestSync,
    );
    expect(syncCalls).toHaveLength(1);
    expect(client.getState().roomState?.tick).toBe(12);
    expect(client.getState().roomState?.members.p1?.status).toBe("downed");
    expect(client.allocateNextSeq()).toBeGreaterThanOrEqual(8);

    // Downed local client refuses move and self-revive locally.
    const moveRes = await client.submitMove({ x: 1, y: 0 });
    expect(moveRes.ok).toBe(false);
    const reviveRes = await client.submitReviveStep(0.1);
    expect(reviveRes.ok).toBe(false);

    // Leaving room returns client to isolated solo mode.
    await client.leaveRoom();
    expect(client.getIsOnlineRoom()).toBe(false);
    expect(client.canApplyLabMutation()).toBe(true);
    client.disconnect();
  });

  test("delivers events once when ack and broadcast carry the same delta, and shares Wet+Shock Conduct across 2 clients", async () => {
    const transportA = new MockTransport();
    const transportB = new MockTransport();
    const clientA = new WanderersRoomClient({
      playerId: "p1",
      playerName: "Alice",
      transport: transportA,
    });
    const clientB = new WanderersRoomClient({
      playerId: "p2",
      playerName: "Bob",
      transport: transportB,
    });

    const eventsA: WanderersDomainEvent[] = [];
    const eventsB: WanderersDomainEvent[] = [];
    clientA.onEvents((evs) => eventsA.push(...evs));
    clientB.onEvents((evs) => eventsB.push(...evs));

    const broadcastDelta = (delta: WanderersDeltaFrame): void => {
      transportA.emitGameEvent(
        WanderersCombatEventsDefinition.serverToClient.wanderersCombatDelta,
        delta,
      );
      transportB.emitGameEvent(
        WanderersCombatEventsDefinition.serverToClient.wanderersCombatDelta,
        delta,
      );
    };

    const initialSnap = makeSnapshot(1);
    transportA.commandHandler = async (event) => {
      if (
        event ===
        WanderersCombatEventsDefinition.clientToServer.wanderersStartRun
      ) {
        transportB.emitGameEvent(
          WanderersCombatEventsDefinition.serverToClient
            .wanderersCombatSnapshot,
          initialSnap,
        );
        return { ok: true, snapshot: initialSnap };
      }
      const initialEnemy = initialSnap.roomState.enemies[0];
      if (!initialEnemy) {
        throw new Error("Expected enemy-1 in initial snapshot.");
      }
      const wetDelta: WanderersDeltaFrame = {
        changedActors: [],
        changedEnemies: [
          {
            ...initialEnemy,
            statuses: [{ id: "wet", remainingSeconds: 4, stacks: 1 }],
          },
        ],
        events: [
          makeEvent({
            actorId: "p1",
            eventId: "ev-wet",
            kind: "status-applied",
            statusId: "wet",
            targetId: "enemy-1",
          }),
        ],
        removedEnemyIds: [],
        runId: "run-1",
        seq: 1,
        tick: 2,
      };
      broadcastDelta(wetDelta);
      return { delta: wetDelta, ok: true };
    };

    transportB.commandHandler = async () => {
      const conductDelta: WanderersDeltaFrame = {
        changedActors: [],
        changedEnemies: [],
        events: [
          makeEvent({
            actorId: "p2",
            eventId: "ev-conduct",
            kind: "reaction-triggered",
            reactionId: "conduct",
            tags: ["reaction", "conduct", "primer:p1"],
            targetId: "enemy-1",
          }),
          makeEvent({
            actorId: "p2",
            eventId: "ev-kill",
            kind: "enemy-killed",
            tags: ["kill", "assist:p1"],
            targetId: "enemy-1",
          }),
        ],
        removedEnemyIds: ["enemy-1"],
        runId: "run-1",
        seq: 2,
        tick: 3,
      };
      const checkpointSnap = makeSnapshot(3, {
        defeatedEnemyIds: ["enemy-1"],
        enemies: [],
        tick: 3,
      });
      broadcastDelta(conductDelta);
      return { delta: conductDelta, ok: true, snapshot: checkpointSnap };
    };

    clientA.connect();
    clientB.connect();
    await clientA.createRoom();
    await clientB.joinRoom("ABC234");
    await clientA.startRun({ seed: 42 });

    // Client A primes Wet, Client B applies Shock -> Conduct + kill.
    const castA = await clientA.submitCastSlot(0, { x: 1, y: 0 });
    expect(castA.ok).toBe(true);
    const castB = await clientB.submitCastSlot(1, { x: 1, y: 0 });
    expect(castB.ok).toBe(true);

    // Even though BOTH broadcast and ack carried each delta, every event is delivered exactly once.
    expect(eventsA.filter((e) => e.reactionId === "conduct")).toHaveLength(1);
    expect(eventsB.filter((e) => e.reactionId === "conduct")).toHaveLength(1);
    expect(eventsA.filter((e) => e.kind === "enemy-killed")).toHaveLength(1);
    expect(eventsB.filter((e) => e.kind === "enemy-killed")).toHaveLength(1);
    expect(clientA.getState().roomState?.defeatedEnemyIds).toEqual(["enemy-1"]);
    expect(clientB.getState().roomState?.defeatedEnemyIds).toEqual(["enemy-1"]);

    clientA.disconnect();
    clientB.disconnect();
  });

  test("B4: reconnect rejoins with new socketId before requestSync and receives post-reconnect deltas", async () => {
    // Store-backed transport faithfully modeling GameRoomGateway socket membership.
    let activeSocketId = "sock-1";
    const roomMembers = new Map<string, { id: string; name: string }>();
    const channelMembers = new Set<string>();
    const eventOrder: string[] = [];
    let currentRoom: MultiplayerRoomState<WanderersServerRoomState> | null =
      null;

    const transport = new MockTransport();
    transport.createRoomHandler = async (payload) => {
      eventOrder.push(`createRoom:${activeSocketId}`);
      roomMembers.set(activeSocketId, payload.player);
      channelMembers.add(activeSocketId);
      currentRoom = {
        createdAt: "2026-01-01T00:00:00.000Z",
        gameId: payload.gameId,
        gameState: payload.initialState,
        hostPlayerId: payload.player.id,
        id: "REC999",
        maxPlayers: payload.maxPlayers ?? 4,
        players: [
          {
            id: payload.player.id,
            joinedAt: "2026-01-01T00:00:00.000Z",
            name: payload.player.name,
          },
        ],
        revision: 1,
        updatedAt: "2026-01-01T00:00:00.000Z",
      };
      return { ok: true, room: currentRoom };
    };
    transport.joinRoomHandler = async (payload) => {
      eventOrder.push(`joinRoom:${activeSocketId}`);
      if (!currentRoom || payload.roomId !== currentRoom.id) {
        return {
          error: { code: "ROOM_NOT_FOUND", message: "Room missing." },
          ok: false,
        };
      }
      roomMembers.set(activeSocketId, payload.player);
      channelMembers.add(activeSocketId);
      currentRoom = {
        ...currentRoom,
        revision: currentRoom.revision + 1,
      };
      return { ok: true, room: currentRoom };
    };
    transport.commandHandler = async (event) => {
      if (
        event ===
        WanderersCombatEventsDefinition.clientToServer.wanderersStartRun
      ) {
        eventOrder.push(`startRun:${activeSocketId}`);
        if (!roomMembers.has(activeSocketId)) {
          return {
            error: { code: "NOT_A_MEMBER", message: "Not in room." },
            ok: false,
          };
        }
        const snap = makeSnapshot(1, { tick: 1 });
        currentRoom = currentRoom
          ? {
              ...currentRoom,
              gameState: snap.roomState,
              revision: currentRoom.revision + 1,
            }
          : null;
        return { ok: true, room: currentRoom ?? undefined, snapshot: snap };
      }
      if (
        event ===
        WanderersCombatEventsDefinition.clientToServer.wanderersRequestSync
      ) {
        eventOrder.push(`requestSync:${activeSocketId}`);
        if (!roomMembers.has(activeSocketId)) {
          return {
            error: { code: "NOT_A_MEMBER", message: "Not a member." },
            ok: false,
          };
        }
        return {
          ok: true,
          snapshot: makeSnapshot(10, { tick: 10 }),
        };
      }
      return { ok: true };
    };

    const broadcastDelta = (delta: WanderersDeltaFrame): void => {
      if (!channelMembers.has(activeSocketId)) return;
      transport.emitGameEvent(
        WanderersCombatEventsDefinition.serverToClient.wanderersCombatDelta,
        delta,
      );
    };

    const errors: string[] = [];
    const client = new WanderersRoomClient({
      playerId: "p1",
      playerName: "Alice",
      transport,
    });
    client.onError((message) => errors.push(message));

    client.connect();
    await client.createRoom();
    const startAck = await client.startRun({ seed: 42 });
    expect(startAck.ok).toBe(true);

    // Server disconnects sock-1 and removes it from store + broadcast channel.
    roomMembers.delete("sock-1");
    channelMembers.delete("sock-1");
    transport.emitConnection(false);

    // Reconnect assigns a brand-new socket id (sock-2).
    activeSocketId = "sock-2";
    transport.emitConnection(true);
    await flushMicrotasks();

    expect(errors).toEqual([]);
    expect(eventOrder).toEqual([
      "createRoom:sock-1",
      "startRun:sock-1",
      "joinRoom:sock-2",
      "requestSync:sock-2",
    ]);
    expect(roomMembers.has("sock-2")).toBe(true);
    expect(channelMembers.has("sock-2")).toBe(true);
    expect(client.getState().roomState?.tick).toBe(10);

    // Post-reconnect delta broadcast reaches sock-2 cleanly with needsSync === false (M7).
    broadcastDelta({
      changedActors: [],
      changedEnemies: [],
      events: [
        makeEvent({ eventId: "ev-post-reconnect", kind: "damage-dealt" }),
      ],
      removedEnemyIds: [],
      runId: "run-1",
      seq: 10,
      tick: 11,
    });
    expect(client.getState().roomState?.tick).toBe(11);
    expect(client.getState().needsSync).toBe(false);
    expect(
      client
        .getState()
        .recentEvents.some((ev) => ev.eventId === "ev-post-reconnect"),
    ).toBe(true);

    client.disconnect();
  });

  test("B4: failed reconnect joinRoom skips requestSync and surfaces error; lobby reconnect skips sync", async () => {
    const transport = new MockTransport();
    const errors: string[] = [];
    const client = new WanderersRoomClient({
      playerId: "p1",
      playerName: "Alice",
      transport,
    });
    client.onError((message) => errors.push(message));

    let joinShouldFail = false;
    transport.joinRoomHandler = async (payload) => {
      if (joinShouldFail) {
        return {
          error: { code: "ROOM_FULL", message: "Room is full." },
          ok: false,
        };
      }
      return {
        ok: true,
        room: {
          createdAt: "2026-01-01T00:00:00.000Z",
          gameId: payload.gameId,
          gameState: makeRoomState({
            phase: "lobby",
            runId: null,
            runNonce: 0,
          }),
          hostPlayerId: "p1",
          id: payload.roomId,
          maxPlayers: 4,
          players: [
            {
              id: "p1",
              joinedAt: "2026-01-01T00:00:00.000Z",
              name: "Alice",
            },
          ],
          revision: 2,
          updatedAt: "2026-01-01T00:00:01.000Z",
        },
      };
    };

    client.connect();
    await client.createRoom();

    // Lobby reconnect: rejoins without sending spurious requestSync.
    transport.emitConnection(false);
    transport.emitConnection(true);
    await flushMicrotasks();
    expect(
      transport.sentCommands.filter(
        (cmd) =>
          cmd.event ===
          WanderersCombatEventsDefinition.clientToServer.wanderersRequestSync,
      ),
    ).toHaveLength(0);
    expect(errors).toEqual([]);

    // Failed rejoin: does NOT send requestSync and surfaces join error.
    joinShouldFail = true;
    transport.emitConnection(false);
    transport.emitConnection(true);
    await flushMicrotasks();
    expect(errors).toEqual(["Room is full."]);
    expect(
      transport.sentCommands.filter(
        (cmd) =>
          cmd.event ===
          WanderersCombatEventsDefinition.clientToServer.wanderersRequestSync,
      ),
    ).toHaveLength(0);

    client.disconnect();
  });

  test("M7 & m3: reconcileSnapshot advances lastDeltaSeq, client auto-syncs on gap/conflict, defeatedEnemyIds capped at 512", async () => {
    const state = createWanderersClientWorldState("p1", makeSnapshot(1));
    const d1 = reconcileDelta(state, {
      changedActors: [],
      changedEnemies: [],
      events: [],
      removedEnemyIds: [],
      runId: "run-1",
      seq: 1,
      tick: 2,
    });
    expect(d1.result.accepted).toBe(true);
    expect(d1.state.lastDeltaSeq).toBe(1);

    const recovery = reconcileSnapshot(
      d1.state,
      makeSnapshot(10, { tick: 9 }),
      {
        forceRecovery: true,
      },
    );
    expect(recovery.result.accepted).toBe(true);
    expect(recovery.state.lastDeltaSeq).toBe(9);
    expect(recovery.state.needsSync).toBe(false);

    // Next valid delta seq 10 immediately after recovery snapshot 10 must NOT flag needsSync.
    const d10 = reconcileDelta(recovery.state, {
      changedActors: [],
      changedEnemies: [],
      events: [],
      removedEnemyIds: [],
      runId: "run-1",
      seq: 10,
      tick: 10,
    });
    expect(d10.result.accepted).toBe(true);
    expect(d10.result.needsSync).toBe(false);

    // Real gap (seq 12 after seq 10) still flags needsSync.
    const d12 = reconcileDelta(d10.state, {
      changedActors: [],
      changedEnemies: [],
      events: [],
      removedEnemyIds: [],
      runId: "run-1",
      seq: 12,
      tick: 12,
    });
    expect(d12.result.needsSync).toBe(true);

    // m3: defeatedEnemyIds capped at 512.
    const manyRemoved = Array.from(
      { length: WANDERERS_NET_MAX_DEFEATED_ENEMY_IDS + 40 },
      (_, i) => `enemy-${i}`,
    );
    const capped = reconcileDelta(d10.state, {
      changedActors: [],
      changedEnemies: [],
      events: [],
      removedEnemyIds: manyRemoved,
      runId: "run-1",
      seq: 11,
      tick: 11,
    });
    expect(capped.state.roomState?.defeatedEnemyIds).toHaveLength(
      WANDERERS_NET_MAX_DEFEATED_ENEMY_IDS,
    );
    expect(capped.state.roomState?.defeatedEnemyIds[0]).toBe("enemy-40");

    // Client auto-triggers requestSync on gap AND on REVISION_CONFLICT.
    const transport = new MockTransport();
    const client = new WanderersRoomClient({
      playerId: "p1",
      playerName: "Alice",
      transport,
    });
    let syncCount = 0;
    transport.commandHandler = async (event) => {
      if (
        event ===
        WanderersCombatEventsDefinition.clientToServer.wanderersStartRun
      ) {
        return { ok: true, snapshot: makeSnapshot(1, { tick: 1 }) };
      }
      if (
        event ===
        WanderersCombatEventsDefinition.clientToServer.wanderersSubmitCommand
      ) {
        return {
          error: { code: "REVISION_CONFLICT", message: "Stale run." },
          ok: false,
        };
      }
      if (
        event ===
        WanderersCombatEventsDefinition.clientToServer.wanderersRequestSync
      ) {
        syncCount += 1;
        return {
          ok: true,
          snapshot: makeSnapshot(syncCount === 1 ? 10 : 12, {
            tick: 10 + syncCount,
          }),
        };
      }
      return { ok: true };
    };

    client.connect();
    await client.createRoom();
    await client.startRun({ seed: 42 });

    // Trigger gap delta (seq 5 when lastDeltaSeq === 0, first set seq 1 then jump to 5).
    transport.emitGameEvent(
      WanderersCombatEventsDefinition.serverToClient.wanderersCombatDelta,
      {
        changedActors: [],
        changedEnemies: [],
        events: [],
        removedEnemyIds: [],
        runId: "run-1",
        seq: 1,
        tick: 2,
      },
    );
    transport.emitGameEvent(
      WanderersCombatEventsDefinition.serverToClient.wanderersCombatDelta,
      {
        changedActors: [],
        changedEnemies: [],
        events: [],
        removedEnemyIds: [],
        runId: "run-1",
        seq: 5,
        tick: 5,
      },
    );
    await flushMicrotasks();
    expect(syncCount).toBe(1);
    expect(client.getState().needsSync).toBe(false);

    // Next delta seq 10 does NOT re-trigger sync.
    transport.emitGameEvent(
      WanderersCombatEventsDefinition.serverToClient.wanderersCombatDelta,
      {
        changedActors: [],
        changedEnemies: [],
        events: [],
        removedEnemyIds: [],
        runId: "run-1",
        seq: 10,
        tick: 11,
      },
    );
    await flushMicrotasks();
    expect(syncCount).toBe(1);
    expect(client.getState().needsSync).toBe(false);

    // REVISION_CONFLICT also triggers auto-sync.
    await client.submitDodge({ x: 1, y: 0 });
    await flushMicrotasks();
    expect(syncCount).toBe(2);
    expect(client.getState().needsSync).toBe(false);

    // Ignores stale room revision and mismatched gameId broadcasts.
    const currentRoom = client.getRoom();
    expect(currentRoom).not.toBeNull();
    if (currentRoom) {
      transport.emitRoom({
        ...currentRoom,
        gameId: "descent",
        revision: currentRoom.revision + 5,
      });
      expect(client.getRoom()?.gameId).toBe(WANDERERS_GAME_ID);
      transport.emitRoom({
        ...currentRoom,
        revision: Math.max(0, currentRoom.revision - 1),
      });
      expect(client.getRoom()?.revision).toBe(currentRoom.revision);
    }

    client.disconnect();
  });

  test("projects server state to CoopLobbyModal and GridPlaneCanvas compatible shapes", () => {
    const state = createWanderersClientWorldState("p1", makeSnapshot(1));
    const players = [
      { id: "p1", name: "Alice" },
      { id: "p2", name: "Bob" },
    ];
    const remotes = toCoopPartyMembersFromServer(players, state, "p1");
    expect(remotes).toHaveLength(1);
    expect(remotes[0]?.id).toBe("p2");
    expect(remotes[0]?.position).toEqual({ x: 2, y: 0 });

    const coopState = toCoopStateFromServer(players, state.roomState, state);
    expect(coopState.phase).toBe("playing");
    expect(Object.keys(coopState.members)).toEqual(["p1", "p2"]);
    expect(coopState.members.p1?.color).toBeTruthy();
    expect(coopState.members.p2?.status).toBe("alive");
  });
});

describe("powerLabD5Network · useWanderersRoom hook", () => {
  test("replaces useMultiplayerRoom with server start, input dispatch, ref sync, interpolation, reconnect & leave", async () => {
    await withHappyDom(async (win, createRoot) => {
      const transport = new MockTransport();
      const eventsReceived: WanderersDomainEvent[] = [];
      let runStartedCount = 0;
      let renderCount = 0;
      let latestHook: UseWanderersRoomResult | null = null;

      const externalTeammatesRef: { current: CoopPartyMember[] } = {
        current: [],
      };
      const externalHasLivingRef: { current: boolean } = { current: false };
      const player = { id: "p1", name: "Alice" };
      const initialSnap = makeSnapshot(1, { tick: 1 });

      let joinCallCount = 0;
      const hookOrder: string[] = [];
      transport.joinRoomHandler = async (payload) => {
        joinCallCount += 1;
        hookOrder.push("joinRoom");
        return {
          ok: true,
          room: {
            createdAt: "2026-01-01T00:00:00.000Z",
            gameId: payload.gameId,
            gameState: makeRoomState({ tick: 1 }),
            hostPlayerId: "p1",
            id: payload.roomId,
            maxPlayers: 4,
            players: [
              {
                id: "p1",
                joinedAt: "2026-01-01T00:00:00.000Z",
                name: "Alice",
              },
              {
                id: "p2",
                joinedAt: "2026-01-01T00:00:01.000Z",
                name: "Bob",
              },
            ],
            revision: 2 + joinCallCount,
            updatedAt: "2026-01-01T00:00:01.000Z",
          },
        };
      };

      transport.commandHandler = async (event) => {
        if (
          event ===
          WanderersCombatEventsDefinition.clientToServer.wanderersStartRun
        ) {
          hookOrder.push("startRun");
          return { ok: true, snapshot: initialSnap };
        }
        if (
          event ===
          WanderersCombatEventsDefinition.clientToServer.wanderersRequestSync
        ) {
          hookOrder.push("requestSync");
          return { ok: true, snapshot: makeSnapshot(5, { tick: 8 }) };
        }
        if (
          event ===
          WanderersCombatEventsDefinition.clientToServer.wanderersSubmitCommand
        ) {
          return { ok: true };
        }
        return { ok: true };
      };

      const container = win.document.createElement("div");
      const root = createRoot(container as unknown as Element);

      await act(async () => {
        root.render(
          createElement(WanderersRoomHookHarness, {
            onHook: (hook) => {
              latestHook = hook;
            },
            onRender: () => {
              renderCount += 1;
            },
            options: {
              onEvents: (evs) => eventsReceived.push(...evs),
              onRunStarted: () => {
                runStartedCount += 1;
              },
              player,
              targets: {
                hasLivingTeammatesRef: externalHasLivingRef,
                teammatesRef: externalTeammatesRef,
              },
              transport,
            },
          }),
        );
      });
      expect(latestHook).not.toBeNull();
      const getHook = (): UseWanderersRoomResult => {
        if (!latestHook) {
          throw new Error("Hook did not mount.");
        }
        return latestHook;
      };

      expect(getHook().status).toBe("connected");
      expect(getHook().isOnlineRoom).toBe(false);
      expect("updateGameState" in getHook()).toBe(false);

      // Create room -> CoopLobbyModal compatible shape.
      await act(async () => {
        await getHook().createRoom();
      });
      expect(getHook().status).toBe("joined");
      expect(getHook().isHost).toBe(true);
      expect(getHook().isOnlineRoom).toBe(true);
      expect(getHook().room?.id).toBe("ABC234");
      expect(getHook().room?.gameState.phase).toBe("lobby");
      expect(getHook().canApplyLabMutation).toBe(false);
      expect(getHook().labPolicy.pausesParty).toBe(false);

      // Simulate second player joining roster, then host starts authoritative server run.
      await act(async () => {
        const room = getHook().serverRoom;
        if (!room) throw new Error("Expected serverRoom.");
        transport.emitRoom({
          ...room,
          players: [
            ...room.players,
            {
              id: "p2",
              joinedAt: "2026-01-01T00:00:01.000Z",
              name: "Bob",
            },
          ],
          revision: room.revision + 1,
        });
      });

      await act(async () => {
        const ack = await getHook().startRun({ seed: 42 });
        expect(ack.ok).toBe(true);
      });
      expect(runStartedCount).toBe(1);
      expect(getHook().room?.gameState.phase).toBe("playing");
      expect(getHook().teammatesRef.current).toHaveLength(1);
      expect(externalTeammatesRef.current).toHaveLength(1);
      expect(getHook().hasLivingTeammatesRef.current).toBe(true);
      expect(externalHasLivingRef.current).toBe(true);

      // Dispatch sequenced inputs.
      await act(async () => {
        const moveAck = await getHook().submitMove({ x: 1, y: 0 });
        const dodgeAck = await getHook().submitDodge({ x: 1, y: 0 });
        const castAck = await getHook().submitCastSlot(0, { x: 1, y: 0 });
        expect(moveAck.ok).toBe(true);
        expect(dodgeAck.ok).toBe(true);
        expect(castAck.ok).toBe(true);
      });
      expect(
        getHook().clientWorldRef.current.predictedLocalPosition.x,
      ).toBeGreaterThan(0);

      // Position-only delta updates refs immediately and does NOT force extra React renders!
      const p2 = initialSnap.roomState.members.p2;
      expect(p2).toBeDefined();
      const rendersBeforeDelta = renderCount;
      await act(async () => {
        if (!p2) return;
        transport.emitGameEvent(
          WanderersCombatEventsDefinition.serverToClient.wanderersCombatDelta,
          {
            changedActors: [{ ...p2, position: { x: 3, y: 1 } }],
            changedEnemies: [],
            events: [makeEvent({ eventId: "ev-hook-1" })],
            removedEnemyIds: [],
            runId: "run-1",
            seq: 1,
            tick: 2,
          },
        );
      });
      expect(renderCount).toBe(rendersBeforeDelta);
      expect(eventsReceived).toHaveLength(1);
      // Interpolation moves teammate ref smoothly without triggering React re-render.
      getHook().stepInterpolation(0.05);
      expect(getHook().teammatesRef.current[0]?.position.x).toBeCloseTo(2.5, 4);
      expect(externalTeammatesRef.current[0]?.position.y).toBeCloseTo(0.5, 4);
      expect(renderCount).toBe(rendersBeforeDelta);

      // Reconnect -> rejoins before requesting sync (B4) and recovers tick 8.
      await act(async () => {
        transport.emitConnection(false);
      });
      expect(getHook().status).toBe("reconnecting");
      await act(async () => {
        transport.emitConnection(true);
        await flushMicrotasks();
      });
      expect(hookOrder).toEqual(["startRun", "joinRoom", "requestSync"]);
      expect(getHook().status).toBe("joined");
      expect(getHook().serverStateRef.current?.tick).toBe(8);
      expect(getHook().needsSync).toBe(false);

      // Leave room resets back to solo cleanly.
      await act(async () => {
        await getHook().leaveRoom();
      });
      expect(getHook().isOnlineRoom).toBe(false);
      expect(getHook().room).toBeNull();
      expect(getHook().teammatesRef.current).toEqual([]);
      expect(externalTeammatesRef.current).toEqual([]);
      expect(getHook().hasLivingTeammatesRef.current).toBe(false);
      expect(getHook().canApplyLabMutation).toBe(true);

      await act(async () => {
        root.unmount();
      });
    });
  });

  test("late joiner into playing room automatically requests sync", async () => {
    await withHappyDom(async (win, createRoot) => {
      const transport = new MockTransport();
      const player = { id: "p2", name: "Bob" };
      let latestHook: UseWanderersRoomResult | null = null;

      transport.commandHandler = async (event) => {
        if (
          event ===
          WanderersCombatEventsDefinition.clientToServer.wanderersRequestSync
        ) {
          return { ok: true, snapshot: makeSnapshot(3, { tick: 7 }) };
        }
        return { ok: true };
      };

      const container = win.document.createElement("div");
      const root = createRoot(container as unknown as Element);

      await act(async () => {
        root.render(
          createElement(WanderersRoomHookHarness, {
            onHook: (hook) => {
              latestHook = hook;
            },
            options: { player, transport },
          }),
        );
      });
      const getHook = (): UseWanderersRoomResult => {
        if (!latestHook) {
          throw new Error("Hook did not mount.");
        }
        return latestHook;
      };
      await act(async () => {
        await getHook().joinRoom("ABC234");
      });

      const syncCalls = transport.sentCommands.filter(
        (cmd) =>
          cmd.event ===
          WanderersCombatEventsDefinition.clientToServer.wanderersRequestSync,
      );
      expect(syncCalls).toHaveLength(1);
      expect(getHook().serverStateRef.current?.tick).toBe(7);
      expect(getHook().isHost).toBe(false);

      await act(async () => {
        root.unmount();
      });
    });
  });
});

function WanderersRoomHookHarness(props: {
  onHook: (hook: UseWanderersRoomResult) => void;
  onRender?: () => void;
  options: UseWanderersRoomOptions;
}) {
  props.onRender?.();
  const hook = useWanderersRoom(props.options);
  useEffect(() => {
    props.onHook(hook);
  });
  return createElement("div", { "data-status": hook.status });
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await Promise.resolve();
  }
}

async function withHappyDom<T>(
  fn: (
    win: Window,
    createRoot: typeof import("react-dom/client").createRoot,
  ) => Promise<T> | T,
): Promise<T> {
  const win = new Window();
  const keys = [
    "window",
    "document",
    "navigator",
    "HTMLElement",
    "IS_REACT_ACT_ENVIRONMENT",
  ] as const;
  const saved = new Map<string, PropertyDescriptor | undefined>();
  for (const key of keys) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  }
  const define = (key: string, value: unknown) => {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      value,
      writable: true,
    });
  };
  define("window", win);
  define("document", win.document);
  define("navigator", win.navigator);
  define("HTMLElement", win.HTMLElement);
  define("IS_REACT_ACT_ENVIRONMENT", true);

  try {
    const { createRoot } = await import("react-dom/client");
    return await fn(win, createRoot);
  } finally {
    for (const key of keys) {
      const desc = saved.get(key);
      if (desc) {
        Object.defineProperty(globalThis, key, desc);
      } else {
        delete (globalThis as Record<string, unknown>)[key];
      }
    }
    win.close();
  }
}
