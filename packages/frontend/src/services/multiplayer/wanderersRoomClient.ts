import {
  normalizeGameRoomId,
  type PowerRecipe,
  WANDERERS_GAME_ID,
  WANDERERS_MAX_PLAYERS,
  type WanderersAdminActionPayload,
  type WanderersCombatCommand,
  WanderersCombatEventsDefinition,
  type WanderersCommandAck,
  type WanderersCompactSnapshot,
  type WanderersCoopFrameBroadcast,
  type WanderersCoopSyncPayload,
  type WanderersDeltaFrame,
  type WanderersDomainEvent,
  type WanderersPoint,
  type WanderersRequestSyncPayload,
  type WanderersRunMode,
  type WanderersServerRoomState,
  type WanderersStartRunPayload,
  type WanderersSubmitCommandPayload,
} from "@resync-game-framework/api";
import {
  canApplyOnlineLabMutation,
  canLocalActorAct,
  createWanderersClientWorldState,
  evictDepartedRemoteActors,
  getOnlineLabIsolationPolicy,
  type OnlineLabPolicyState,
  predictLocalMovement,
  type ReconciliationApplyResult,
  reconcileDelta,
  reconcileSnapshot,
  stepRemoteActorInterpolation,
  type WanderersClientWorldState,
} from "../../components/the-wanderers/logic/coopMultiplayer";
import {
  type MultiplayerCommandResult,
  MultiplayerRoomClient,
  type MultiplayerRoomState,
} from "./multiplayerRoomClient";
import { shouldApplyGameRoomSnapshot } from "./roomRevision";

/** Frames awaiting acknowledgement before new ones are held back and coalesced. */
const MAX_COOP_FRAMES_IN_FLIGHT = 16;
/** Minimum spacing between automatic recoveries triggered by rejected frames. */
const COOP_RECOVERY_COOLDOWN_MS = 1_000;
const REJOIN_RETRY_DELAYS_MS = [
  500, 1_000, 2_000, 4_000, 8_000, 15_000,
] as const;

/** Minimal transport contract implemented by `MultiplayerRoomClient<WanderersServerRoomState>`. */
export interface WanderersRoomTransport {
  connect(): void;
  createRoom(payload: {
    gameId: string;
    initialState: WanderersServerRoomState;
    maxPlayers?: number;
    player: { id: string; name: string };
  }): Promise<MultiplayerCommandResult<WanderersServerRoomState>>;
  disconnect(): void;
  joinRoom(payload: {
    gameId: string;
    player: { id: string; name: string };
    roomId: string;
  }): Promise<MultiplayerCommandResult<WanderersServerRoomState>>;
  leaveRoom(payload: {
    roomId: string;
  }): Promise<MultiplayerCommandResult<WanderersServerRoomState>>;
  onConnectionChange(listener: (connected: boolean) => void): () => void;
  onError(listener: (message: string) => void): () => void;
  onGameEvent<Payload>(
    event: string,
    listener: (payload: Payload) => void,
  ): () => void;
  onRoomState(
    listener: (room: MultiplayerRoomState<WanderersServerRoomState>) => void,
  ): () => void;
  sendGameCommand<Result>(event: string, payload: unknown): Promise<Result>;
}

/** Configuration options for `WanderersRoomClient`. */
export interface WanderersRoomClientOptions {
  /** Backend origin URL used when creating the default Socket.IO transport. */
  apiUrl?: string;
  /** Automatically send `wanderersRequestSync` when reconnecting inside a room. */
  autoSyncOnReconnect?: boolean;
  /** Stable player ID matching the room membership roster. */
  playerId: string;
  /** Display name sent when creating or joining a room. */
  playerName: string;
  /** Optional injectable transport for headless integration tests. */
  transport?: WanderersRoomTransport;
}

/**
 * Authoritative multiplayer client adapter for The Wanderers.
 * Composes the shared `MultiplayerRoomClient` for room lifecycle while owning
 * sequenced local command submission, movement prediction, delta/snapshot
 * reconciliation, remote interpolation, reconnect recovery, and online Power Lab
 * isolation guards.
 */
export class WanderersRoomClient {
  private readonly autoSyncOnReconnect: boolean;
  private readonly connectionListeners = new Set<
    (connected: boolean) => void
  >();
  private readonly coopFrameListeners = new Set<
    (frame: WanderersCoopFrameBroadcast) => void
  >();
  private readonly errorListeners = new Set<(message: string) => void>();
  private readonly eventListeners = new Set<
    (events: WanderersDomainEvent[]) => void
  >();
  private readonly playerId: string;
  private playerName: string;
  private readonly roomListeners = new Set<
    (room: MultiplayerRoomState<WanderersServerRoomState> | null) => void
  >();
  private readonly snapshotListeners = new Set<
    (snapshot: WanderersCompactSnapshot) => void
  >();
  private readonly stateListeners = new Set<
    (
      state: WanderersClientWorldState,
      lastResult?: ReconciliationApplyResult,
    ) => void
  >();
  private readonly transport: WanderersRoomTransport;
  private readonly unsubscribers: Array<() => void> = [];

  private clientTick = 0;
  private coopFramesInFlight = 0;
  private disposed = false;
  private hasConnectedOnce = false;
  private isConnected = false;
  private lastCoopRecoveryAt = Number.NEGATIVE_INFINITY;
  private nextSeq = 1;
  private reconnectInFlight = false;
  private room: MultiplayerRoomState<WanderersServerRoomState> | null = null;
  private state: WanderersClientWorldState;
  private syncInFlight = false;

  /**
   * Creates a new Wanderers authoritative room client adapter.
   * @param options - Player identity, optional backend URL, and optional transport override
   */
  public constructor(options: WanderersRoomClientOptions) {
    this.playerId = options.playerId;
    this.playerName = options.playerName;
    this.autoSyncOnReconnect = options.autoSyncOnReconnect ?? true;
    this.transport =
      options.transport ??
      new MultiplayerRoomClient<WanderersServerRoomState>(options.apiUrl);
    this.state = createWanderersClientWorldState(this.playerId);

    this.unsubscribers.push(
      this.transport.onConnectionChange(this.handleConnectionChange),
      this.transport.onError(this.handleError),
      this.transport.onRoomState(this.handleRoomState),
      this.transport.onGameEvent<WanderersDeltaFrame>(
        WanderersCombatEventsDefinition.serverToClient.wanderersCombatDelta,
        this.handleCombatDelta,
      ),
      this.transport.onGameEvent<WanderersCompactSnapshot>(
        WanderersCombatEventsDefinition.serverToClient.wanderersCombatSnapshot,
        this.handleCombatSnapshot,
      ),
      this.transport.onGameEvent<WanderersCoopFrameBroadcast>(
        WanderersCombatEventsDefinition.serverToClient.wanderersCoopFrame,
        this.handleCoopFrame,
      ),
    );
  }

  /**
   * Opens the underlying Socket.IO transport connection.
   * @returns Nothing; connection changes arrive through `onConnectionChange`
   */
  public connect(): void {
    this.disposed = false;
    this.transport.connect();
  }

  /**
   * Disconnects the transport and clears all local subscribers and subscriptions.
   * @returns Nothing after cleanup completes
   */
  public disconnect(): void {
    this.disposed = true;
    this.isConnected = false;
    for (const unsubscribe of this.unsubscribers) {
      unsubscribe();
    }
    this.unsubscribers.length = 0;
    this.transport.disconnect();
    this.connectionListeners.clear();
    this.coopFrameListeners.clear();
    this.errorListeners.clear();
    this.eventListeners.clear();
    this.roomListeners.clear();
    this.snapshotListeners.clear();
    this.stateListeners.clear();
  }

  /**
   * Returns the latest pure client networking state snapshot.
   * @returns Current predicted/reconciled/interpolated state
   */
  public getState(): WanderersClientWorldState {
    return this.state;
  }

  /**
   * Returns the active room membership snapshot, or `null` when solo.
   * @returns Shared room state or `null`
   */
  public getRoom(): MultiplayerRoomState<WanderersServerRoomState> | null {
    return this.room;
  }

  /**
   * Updates the display name sent on subsequent room create/join commands.
   * @param name - New player display name
   */
  public setPlayerName(name: string): void {
    const trimmed = name.trim();
    if (trimmed.length > 0) {
      this.playerName = trimmed;
    }
  }

  /**
   * Returns whether this client is currently attached to an online room.
   * @returns `true` if inside a room with server state
   */
  public getIsOnlineRoom(): boolean {
    return this.room !== null;
  }

  /**
   * Returns the active Power Lab isolation policy for the current room context.
   * @returns Policy flags preventing online pause, invulnerability, and preview leaks
   */
  public getLabIsolationPolicy(): OnlineLabPolicyState {
    return getOnlineLabIsolationPolicy(
      this.state.roomState ?? this.room?.gameState ?? null,
      this.getIsOnlineRoom(),
    );
  }

  /**
   * Checks whether arbitrary lab/admin mutations are allowed right now.
   * @returns `true` in solo mode or when `roomState.allowLabMutations === true`
   */
  public canApplyLabMutation(): boolean {
    return canApplyOnlineLabMutation(
      this.state.roomState ?? this.room?.gameState ?? null,
      this.getIsOnlineRoom(),
    );
  }

  /**
   * Subscribes to reconciled/predicted client world state updates.
   * @param listener - Called after snapshot/delta reconciliation, prediction, or interpolation
   * @returns Unsubscribe callback
   */
  public onStateChange(
    listener: (
      state: WanderersClientWorldState,
      lastResult?: ReconciliationApplyResult,
    ) => void,
  ): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  /**
   * Subscribes to room membership updates.
   * @param listener - Called with updated room snapshot or `null` on leave
   * @returns Unsubscribe callback
   */
  public onRoomChange(
    listener: (
      room: MultiplayerRoomState<WanderersServerRoomState> | null,
    ) => void,
  ): () => void {
    this.roomListeners.add(listener);
    return () => this.roomListeners.delete(listener);
  }

  /**
   * Subscribes to newly accepted authoritative domain events.
   * @param listener - Called with the ordered events from each accepted delta
   * @returns Unsubscribe callback
   */
  public onEvents(
    listener: (events: WanderersDomainEvent[]) => void,
  ): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  /**
   * Subscribes to full-Wilds co-op synchronization frames broadcast by peers.
   * @param listener - Called with each validated peer frame
   * @returns Unsubscribe callback
   */
  public onCoopFrame(
    listener: (frame: WanderersCoopFrameBroadcast) => void,
  ): () => void {
    this.coopFrameListeners.add(listener);
    return () => this.coopFrameListeners.delete(listener);
  }

  /**
   * Subscribes to authoritative recovery snapshots (including `coopWorld` / `coopPlayers`).
   * @param listener - Called whenever a snapshot is accepted
   * @returns Unsubscribe callback
   */
  public onSnapshot(
    listener: (snapshot: WanderersCompactSnapshot) => void,
  ): () => void {
    this.snapshotListeners.add(listener);
    return () => this.snapshotListeners.delete(listener);
  }

  /**
   * Subscribes to transport connection transitions.
   * @param listener - Called with `true` while connected
   * @returns Unsubscribe callback
   */
  public onConnectionChange(
    listener: (connected: boolean) => void,
  ): () => void {
    this.connectionListeners.add(listener);
    return () => this.connectionListeners.delete(listener);
  }

  /**
   * Subscribes to transport and protocol error messages.
   * @param listener - Called with a readable error string
   * @returns Unsubscribe callback
   */
  public onError(listener: (message: string) => void): () => void {
    this.errorListeners.add(listener);
    return () => this.errorListeners.delete(listener);
  }

  /**
   * Allocates the next monotonic sequence number for outbound player commands.
   * @returns Positive integer sequence ID
   */
  public allocateNextSeq(): number {
    const seq = this.nextSeq;
    this.nextSeq += 1;
    return seq;
  }

  /**
   * Creates a new Wanderers co-op room as host.
   * @param initialState - Optional lobby initial room state
   * @returns Room command acknowledgement
   */
  public async createRoom(
    initialState?: WanderersServerRoomState,
  ): Promise<MultiplayerCommandResult<WanderersServerRoomState>> {
    if (this.room) {
      const leaveResult = await this.leaveRoom();
      if (!leaveResult.ok) {
        return leaveResult;
      }
    }
    const lobbyState: WanderersServerRoomState = initialState ?? {
      allowLabMutations: false,
      defeatedEnemyIds: [],
      enemies: [],
      members: {},
      phase: "lobby",
      runId: null,
      runNonce: 0,
      seed: 1,
      tick: 0,
    };
    const result = await this.transport.createRoom({
      gameId: WANDERERS_GAME_ID,
      initialState: lobbyState,
      maxPlayers: WANDERERS_MAX_PLAYERS,
      player: { id: this.playerId, name: this.playerName },
    });
    if (result.ok && result.room) {
      this.handleRoomState(result.room);
    }
    return result;
  }

  /**
   * Joins an existing Wanderers co-op room by code.
   * @param roomId - Memorable or legacy 6-character room code
   * @returns Room command acknowledgement
   */
  public async joinRoom(
    roomId: string,
  ): Promise<MultiplayerCommandResult<WanderersServerRoomState>> {
    const normalizedTarget = normalizeGameRoomId(roomId);
    if (this.room && normalizedTarget && this.room.id !== normalizedTarget) {
      const leaveResult = await this.leaveRoom();
      if (!leaveResult.ok) {
        return leaveResult;
      }
    }
    return this.performJoinRoom(normalizedTarget ?? roomId);
  }

  /**
   * Leaves the active room and resets client networking state back to solo.
   * @returns Room command acknowledgement
   */
  public async leaveRoom(): Promise<
    MultiplayerCommandResult<WanderersServerRoomState>
  > {
    if (!this.room) {
      return { ok: true, room: null };
    }
    const roomId = this.room.id;
    const result = await this.transport.leaveRoom({ roomId });
    this.resetToSolo();
    return result;
  }

  /**
   * Starts or restarts a seeded authoritative run (host only).
   * @param options - Optional seed and explicit `allowLabMutations` flag
   * @returns Authoritative command ack
   */
  public async startRun(options?: {
    allowLabMutations?: boolean;
    initialZone?: WanderersStartRunPayload["initialZone"];
    mode?: WanderersRunMode;
    seed?: number;
  }): Promise<WanderersCommandAck> {
    if (!this.room) {
      return failAck("NOT_A_MEMBER", "Create or join a room before starting.");
    }
    const payload: WanderersStartRunPayload = {
      allowLabMutations: options?.allowLabMutations,
      initialZone: options?.initialZone,
      mode: options?.mode,
      roomId: this.room.id,
      seed: options?.seed,
    };
    const ack = await this.transport.sendGameCommand<WanderersCommandAck>(
      WanderersCombatEventsDefinition.clientToServer.wanderersStartRun,
      payload,
    );
    this.applyAck(ack, false);
    return ack;
  }

  /**
   * Requests an immediate recovery snapshot after join, reconnect, or desync.
   * Resets `nextSeq` forward if the server already recorded a higher
   * `lastProcessedSeq` for this player (preserving reconnect monotonicity).
   * @returns Authoritative sync acknowledgement
   */
  public async requestSync(): Promise<WanderersCommandAck> {
    if (!this.room) {
      return failAck("NOT_A_MEMBER", "Join a room before requesting sync.");
    }
    const payload: WanderersRequestSyncPayload = {
      lastSeenTick: this.state.roomState?.tick,
      roomId: this.room.id,
    };
    this.syncInFlight = true;
    try {
      const ack = await this.transport.sendGameCommand<WanderersCommandAck>(
        WanderersCombatEventsDefinition.clientToServer.wanderersRequestSync,
        payload,
      );
      this.applyAck(ack, true);
      return ack;
    } finally {
      this.syncInFlight = false;
    }
  }

  /**
   * Whether a co-op frame can be sent now. While `false`, callers should keep
   * their events queued: sending offline would only build a stale backlog.
   * @returns `false` when offline, rejoining, or too many frames are unanswered
   */
  public canSendCoopFrame(): boolean {
    return (
      this.isConnected &&
      !this.reconnectInFlight &&
      this.room !== null &&
      this.coopFramesInFlight < MAX_COOP_FRAMES_IN_FLIGHT
    );
  }

  /**
   * Sends a full-Wilds co-op synchronization frame (`coop-wilds` mode).
   * @param input - Local player state, optional events, and optional host world checkpoint
   * @returns Authoritative command ack
   */
  public async syncCoopFrame(input: {
    events?: WanderersCoopSyncPayload["events"];
    player: WanderersCoopSyncPayload["player"];
    world?: WanderersCoopSyncPayload["world"];
    zone?: WanderersCoopSyncPayload["zone"];
  }): Promise<WanderersCommandAck> {
    const roomId = this.room?.id;
    const runId = this.state.roomState?.runId ?? this.room?.gameState?.runId;
    if (!roomId || !runId) {
      return failAck("INVALID_REQUEST", "No active co-op run to synchronize.");
    }
    const payload: WanderersCoopSyncPayload = {
      events: input.events,
      player: input.player,
      roomId,
      runId,
      world: input.world,
      zone: input.zone,
    };
    this.coopFramesInFlight += 1;
    let ack: WanderersCommandAck;
    try {
      ack = await this.transport.sendGameCommand<WanderersCommandAck>(
        WanderersCombatEventsDefinition.clientToServer.wanderersSyncCoopFrame,
        payload,
      );
    } finally {
      this.coopFramesInFlight -= 1;
    }
    if (!ack.ok) {
      this.recoverFromRejectedCoopFrame(ack.error.code);
    } else {
      if (ack.room) {
        this.handleRoomState(ack.room);
      }
      if (ack.snapshot) {
        this.applyIncomingSnapshot(ack.snapshot, false);
      }
    }
    return ack;
  }

  /**
   * Resynchronizes after the server rejects a co-op frame, rate-limited because
   * several frames are normally in flight when a rejection arrives.
   * @param code - Rejection code from the acknowledgement
   */
  private recoverFromRejectedCoopFrame(code: string): void {
    if (code !== "REVISION_CONFLICT" && code !== "NOT_A_MEMBER") return;
    if (!this.room || !this.isConnected) return;
    const now = Date.now();
    if (now - this.lastCoopRecoveryAt < COOP_RECOVERY_COOLDOWN_MS) return;
    this.lastCoopRecoveryAt = now;
    if (code === "NOT_A_MEMBER") {
      void this.rejoinAndSync(this.room.id);
      return;
    }
    this.scheduleAutoSync();
  }

  /**
   * Predicts a local movement step immediately and submits the sequenced intent.
   * Refuses locally if the actor is downed or the room is not playing.
   * @param moveInput - Desired world-space direction vector
   * @param walkSlow - Whether slow-walk modifier is active
   * @returns Authoritative command ack
   */
  public async submitMove(
    moveInput: WanderersPoint,
    walkSlow = false,
  ): Promise<WanderersCommandAck> {
    const context = this.requirePlayableContext();
    if (!context.ok) {
      return context.ack;
    }
    this.clientTick += 1;
    const command: Extract<
      WanderersCombatCommand,
      { moveInput: WanderersPoint }
    > = {
      actorId: this.playerId,
      clientTick: this.clientTick,
      moveInput: { x: moveInput.x, y: moveInput.y },
      seq: this.allocateNextSeq(),
      walkSlow,
    };
    const predicted = predictLocalMovement(this.state, command);
    if (!predicted.accepted) {
      return failAck(
        "INVALID_REQUEST",
        predicted.reason ?? "Movement rejected locally.",
      );
    }
    this.state = predicted.state;
    this.notifyState();
    return this.sendCombatCommand(context.roomId, context.runId, command);
  }

  /**
   * Submits a sequenced aim update for the local player.
   * @param aim - World-space aim vector
   * @returns Authoritative command ack
   */
  public async submitAim(aim: WanderersPoint): Promise<WanderersCommandAck> {
    const context = this.requirePlayableContext();
    if (!context.ok) {
      return context.ack;
    }
    this.clientTick += 1;
    const command: WanderersCombatCommand = {
      actorId: this.playerId,
      aim: { x: aim.x, y: aim.y },
      clientTick: this.clientTick,
      kind: "aim",
      seq: this.allocateNextSeq(),
    };
    return this.sendCombatCommand(context.roomId, context.runId, command);
  }

  /**
   * Submits a sequenced dodge command for the local player.
   * @param aim - Desired dodge direction vector
   * @returns Authoritative command ack
   */
  public async submitDodge(aim: WanderersPoint): Promise<WanderersCommandAck> {
    const context = this.requirePlayableContext();
    if (!context.ok) {
      return context.ack;
    }
    this.clientTick += 1;
    const command: WanderersCombatCommand = {
      actorId: this.playerId,
      aim: { x: aim.x, y: aim.y },
      clientTick: this.clientTick,
      kind: "dodge",
      seq: this.allocateNextSeq(),
    };
    return this.sendCombatCommand(context.roomId, context.runId, command);
  }

  /**
   * Submits a sequenced ability or weapon cast command for the local player.
   * @param slot - Ability slot index or basic attack identifier
   * @param aim - World-space aim direction
   * @param inputPhase - Input lifecycle phase (defaults to `"press"`)
   * @param chargeRatio - Optional charge ratio (`0..1`)
   * @returns Authoritative command ack
   */
  public async submitCastSlot(
    slot: 0 | 1 | 2 | "basic-melee" | "basic-ranged" | "ink-nova",
    aim: WanderersPoint,
    inputPhase: "hold" | "press" | "recast" | "release" = "press",
    chargeRatio?: number,
  ): Promise<WanderersCommandAck> {
    const context = this.requirePlayableContext();
    if (!context.ok) {
      return context.ack;
    }
    this.clientTick += 1;
    const command: WanderersCombatCommand = {
      actorId: this.playerId,
      aim: { x: aim.x, y: aim.y },
      chargeRatio,
      clientTick: this.clientTick,
      inputPhase,
      kind: "cast-slot",
      seq: this.allocateNextSeq(),
      slot,
    };
    return this.sendCombatCommand(context.roomId, context.runId, command);
  }

  /**
   * Submits a revive-channel step for a nearby downed teammate.
   * Strictly blocked locally when the caller is downed (no self-revive).
   * @param dtSeconds - Elapsed revive channeling time in seconds
   * @returns Authoritative command ack
   */
  public async submitReviveStep(
    dtSeconds: number,
  ): Promise<WanderersCommandAck> {
    const context = this.requirePlayableContext();
    if (!context.ok) {
      return context.ack;
    }
    this.clientTick += 1;
    const command: WanderersCombatCommand = {
      actorId: this.playerId,
      clientTick: this.clientTick,
      dtSeconds,
      kind: "revive-step",
      seq: this.allocateNextSeq(),
    };
    return this.sendCombatCommand(context.roomId, context.runId, command);
  }

  /**
   * Submits an explicit lab/admin action if allowed by the room's isolation policy.
   * Blocked immediately in online rooms unless `allowLabMutations === true`.
   * @param action - Admin action payload
   * @returns Authoritative command ack or local policy rejection
   */
  public async submitAdminAction(
    action: WanderersAdminActionPayload["action"],
  ): Promise<WanderersCommandAck> {
    if (!this.room || !this.state.roomState?.runId) {
      return failAck("NOT_A_MEMBER", "No active online run is attached.");
    }
    if (!this.canApplyLabMutation()) {
      return failAck(
        "INVALID_REQUEST",
        "Online Power Lab mutations are disabled unless allowLabMutations is true.",
      );
    }
    const payload: WanderersAdminActionPayload = {
      action,
      roomId: this.room.id,
      runId: this.state.roomState.runId,
    };
    const ack = await this.transport.sendGameCommand<WanderersCommandAck>(
      WanderersCombatEventsDefinition.clientToServer.wanderersAdminAction,
      payload,
    );
    this.applyAck(ack, true);
    return ack;
  }

  /**
   * Submits a custom Power Lab `test-cast` recipe if allowed by the room's isolation policy.
   * @param recipe - Authored `PowerRecipe` to test
   * @param aim - World-space aim vector
   * @param chargeRatio - Optional charge ratio (`0..1`)
   * @returns Authoritative command ack or local policy rejection
   */
  public async submitTestCast(
    recipe: PowerRecipe,
    aim: WanderersPoint,
    chargeRatio?: number,
  ): Promise<WanderersCommandAck> {
    if (!this.canApplyLabMutation()) {
      return failAck(
        "INVALID_REQUEST",
        "Custom test-cast recipes are blocked unless solo or allowLabMutations is true.",
      );
    }
    const context = this.requirePlayableContext();
    if (!context.ok) {
      return context.ack;
    }
    this.clientTick += 1;
    const command: WanderersCombatCommand = {
      actorId: this.playerId,
      aim: { x: aim.x, y: aim.y },
      chargeRatio,
      clientTick: this.clientTick,
      kind: "test-cast",
      recipe,
      seq: this.allocateNextSeq(),
    };
    return this.sendCombatCommand(context.roomId, context.runId, command);
  }

  /**
   * Advances smooth interpolation for all remote party members.
   * @param dtSeconds - Elapsed render frame time in seconds
   * @returns Updated client world state
   */
  public stepInterpolation(dtSeconds: number): WanderersClientWorldState {
    this.state = stepRemoteActorInterpolation(this.state, dtSeconds);
    return this.state;
  }

  private requirePlayableContext():
    | { ok: true; roomId: string; runId: string }
    | { ack: WanderersCommandAck; ok: false } {
    if (!this.room || !this.state.roomState?.runId) {
      return {
        ack: failAck("NOT_A_MEMBER", "Join an active run before acting."),
        ok: false,
      };
    }
    const localActor = this.state.roomState.members[this.playerId];
    if (!canLocalActorAct(localActor, this.state.roomState.phase)) {
      return {
        ack: failAck(
          "INVALID_REQUEST",
          localActor?.status === "downed"
            ? "Downed players cannot act or self-revive."
            : "Run is not currently playing.",
        ),
        ok: false,
      };
    }
    return {
      ok: true,
      roomId: this.room.id,
      runId: this.state.roomState.runId,
    };
  }

  private async sendCombatCommand(
    roomId: string,
    runId: string,
    command: WanderersCombatCommand,
  ): Promise<WanderersCommandAck> {
    const payload: WanderersSubmitCommandPayload = {
      command,
      roomId,
      runId,
    };
    const ack = await this.transport.sendGameCommand<WanderersCommandAck>(
      WanderersCombatEventsDefinition.clientToServer.wanderersSubmitCommand,
      payload,
    );
    this.applyAck(ack, false);
    return ack;
  }

  private applyAck(
    ack: WanderersCommandAck,
    forceSnapshotRecovery: boolean,
  ): void {
    if (!ack.ok) {
      if (ack.error.code === "REVISION_CONFLICT") {
        this.state = { ...this.state, needsSync: true };
        this.notifyState();
        this.scheduleAutoSync();
      }
      return;
    }
    if (ack.room) {
      this.handleRoomState(ack.room);
    }
    if (ack.delta) {
      this.applyIncomingDelta(ack.delta);
    }
    if (ack.snapshot) {
      this.applyIncomingSnapshot(ack.snapshot, forceSnapshotRecovery);
    }
  }

  private applyIncomingSnapshot(
    snapshot: WanderersCompactSnapshot,
    forceRecovery: boolean,
  ): void {
    const isNewRun =
      this.state.roomState !== null &&
      snapshot.roomState.runId !== this.state.roomState.runId &&
      snapshot.roomState.runNonce > this.state.roomState.runNonce;
    const { result, state } = reconcileSnapshot(this.state, snapshot, {
      forceRecovery,
    });
    if (!result.accepted) {
      return;
    }
    this.state = state;
    if (isNewRun) {
      this.nextSeq = 1;
      this.clientTick = 0;
    }
    const localAcked =
      state.roomState?.members[this.playerId]?.lastProcessedSeq ?? 0;
    if (localAcked >= this.nextSeq) {
      this.nextSeq = localAcked + 1;
    }
    // Notify snapshot subscribers before state subscribers so `onRunStarted`
    // sees the full recovery snapshot (`coopPlayers` / `coopWorld`).
    for (const listener of this.snapshotListeners) {
      listener(snapshot);
    }
    this.notifyState(result);
  }

  private applyIncomingDelta(delta: WanderersDeltaFrame): void {
    const { result, state } = reconcileDelta(this.state, delta);
    if (!result.accepted) {
      return;
    }
    this.state = state;
    this.notifyState(result);
    if (result.events.length > 0) {
      for (const listener of this.eventListeners) {
        listener(result.events);
      }
    }
    if (result.needsSync) {
      this.scheduleAutoSync();
    }
  }

  private async performJoinRoom(
    roomId: string,
  ): Promise<MultiplayerCommandResult<WanderersServerRoomState>> {
    const result = await this.transport.joinRoom({
      gameId: WANDERERS_GAME_ID,
      player: { id: this.playerId, name: this.playerName },
      roomId,
    });
    if (result.ok && result.room) {
      this.handleRoomState(result.room);
    }
    return result;
  }

  private async rejoinAndSync(roomId: string): Promise<void> {
    if (this.reconnectInFlight || this.disposed) {
      return;
    }
    this.reconnectInFlight = true;
    try {
      const joinResult = await this.rejoinWithRetry(roomId);
      if (!joinResult || this.disposed || this.room?.id !== roomId) {
        return;
      }
      if (!joinResult.ok) {
        this.handleError(joinResult.error.message);
        if (joinResult.error.code === "ROOM_NOT_FOUND") {
          this.resetToSolo();
        }
        return;
      }
      if (!this.isConnected) {
        return;
      }
      const activePhase =
        joinResult.room?.gameState?.phase ?? this.room.gameState.phase;
      const hasRunId = Boolean(
        joinResult.room?.gameState?.runId ?? this.state.roomState?.runId,
      );
      if (activePhase === "lobby" && !hasRunId) {
        return;
      }
      const syncAck = await this.requestSync();
      if (!syncAck.ok && !this.disposed) {
        this.handleError(syncAck.error.message);
      }
    } finally {
      this.reconnectInFlight = false;
    }
  }

  /**
   * Rejoins a room, retrying transient failures so a short outage never strands
   * the player in a room that no longer accepts their frames.
   * @param roomId - Room to rejoin
   * @returns Final join result, or `null` when the attempt became irrelevant
   */
  private async rejoinWithRetry(
    roomId: string,
  ): Promise<MultiplayerCommandResult<WanderersServerRoomState> | null> {
    for (let attempt = 0; ; attempt += 1) {
      const result = await this.performJoinRoom(roomId);
      const delayMs = REJOIN_RETRY_DELAYS_MS[attempt];
      if (
        result.ok ||
        result.error.code === "ROOM_NOT_FOUND" ||
        delayMs === undefined
      ) {
        return result;
      }
      if (attempt === 0) this.handleError(result.error.message);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      if (this.disposed || !this.isConnected || this.room?.id !== roomId) {
        return null;
      }
    }
  }

  /** Clears room and run state after leaving or losing the room. */
  private resetToSolo(): void {
    this.room = null;
    this.nextSeq = 1;
    this.clientTick = 0;
    this.state = createWanderersClientWorldState(this.playerId);
    this.notifyRoom();
    this.notifyState();
  }

  private scheduleAutoSync(): void {
    if (
      !this.autoSyncOnReconnect ||
      this.disposed ||
      !this.room ||
      !this.isConnected ||
      this.syncInFlight ||
      this.reconnectInFlight
    ) {
      return;
    }
    void this.requestSync();
  }

  private readonly handleConnectionChange = (connected: boolean): void => {
    const reconnected =
      connected &&
      this.hasConnectedOnce &&
      !this.isConnected &&
      this.room !== null;
    this.isConnected = connected;
    if (connected) {
      this.hasConnectedOnce = true;
    }
    for (const listener of this.connectionListeners) {
      listener(connected);
    }
    if (reconnected && this.autoSyncOnReconnect && this.room) {
      void this.rejoinAndSync(this.room.id);
    }
  };

  private readonly handleError = (message: string): void => {
    for (const listener of this.errorListeners) {
      listener(message);
    }
  };

  private readonly handleRoomState = (
    room: MultiplayerRoomState<WanderersServerRoomState>,
  ): void => {
    if (room.gameId !== WANDERERS_GAME_ID) {
      return;
    }
    if (this.room && this.room.id !== room.id) {
      return;
    }
    if (this.room && !shouldApplyGameRoomSnapshot(this.room, room)) {
      return;
    }
    this.room = room;
    const activeIds = room.players.map((player) => player.id);
    if (this.state.roomState) {
      this.state = evictDepartedRemoteActors(this.state, activeIds);
    }
    this.notifyRoom();
    this.notifyState();
  };

  private readonly handleCombatDelta = (delta: WanderersDeltaFrame): void => {
    this.applyIncomingDelta(delta);
  };

  private readonly handleCombatSnapshot = (
    snapshot: WanderersCompactSnapshot,
  ): void => {
    this.applyIncomingSnapshot(snapshot, false);
  };

  private readonly handleCoopFrame = (
    frame: WanderersCoopFrameBroadcast,
  ): void => {
    const activeRunId =
      this.state.roomState?.runId ?? this.room?.gameState?.runId ?? null;
    if (!activeRunId || frame.runId !== activeRunId) {
      return;
    }
    const current = this.state.roomState;
    // A run only moves from Haven Town into the Tower, never back.
    if (current?.zone === "wilds" && frame.zone === "home") {
      return;
    }
    if (current) {
      // Keep the stored zone current, or the next room update would send the
      // player back to the zone the party already left.
      this.state = {
        ...this.state,
        roomState: {
          ...current,
          partySize: frame.partySize ?? current.partySize,
          phase: frame.phase,
          towerVotePlayerIds:
            frame.towerVotePlayerIds ?? current.towerVotePlayerIds,
          zone: frame.zone ?? current.zone,
        },
      };
      if (current.phase !== frame.phase) {
        this.notifyState();
      }
    }
    for (const listener of this.coopFrameListeners) {
      listener(frame);
    }
  };

  private notifyRoom(): void {
    for (const listener of this.roomListeners) {
      listener(this.room);
    }
  }

  private notifyState(lastResult?: ReconciliationApplyResult): void {
    for (const listener of this.stateListeners) {
      listener(this.state, lastResult);
    }
  }
}

function failAck(
  code:
    | "GAME_MISMATCH"
    | "INVALID_REQUEST"
    | "NOT_A_MEMBER"
    | "REVISION_CONFLICT"
    | "ROOM_FULL"
    | "ROOM_NOT_FOUND",
  message: string,
): WanderersCommandAck {
  return {
    error: { code, message },
    ok: false,
  };
}
