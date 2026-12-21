import { randomBytes } from "node:crypto";
import { Injectable, Logger, type OnModuleDestroy } from "@nestjs/common";
import {
  type GameRoomState,
  type GameRoomValue,
  WANDERERS_GAME_ID,
  WANDERERS_MAX_PLAYERS,
  type WanderersAdminActionPayload,
  type WanderersCommandAck,
  type WanderersCompactSnapshot,
  type WanderersDeltaFrame,
  type WanderersRequestSyncPayload,
  type WanderersServerRoomState,
  type WanderersStartRunPayload,
  type WanderersSubmitCommandPayload,
} from "@resync-game-framework/api";
import { GameRoomStore } from "./game-room.store";
import {
  createCompactSnapshot,
  createInitialWanderersRoomState,
  createWanderersRunState,
  ensureActorInRun,
  executeWanderersCommand,
  fullRestoreParty,
  handleEquipRecipe,
  hydrateWanderersCombatState,
  isLabMutationAllowed,
  markActorDisconnected,
  measureSerializedBytes,
  sanitizeContentReleasePin,
  spawnEnemy,
  stepWanderersTick,
  syncCompactRoomState,
  validateContentReleaseCompatibility,
  WANDERERS_FIXED_TICK_SECONDS,
  WANDERERS_MAX_SNAPSHOT_BYTES,
  type WanderersCombatState,
  type WanderersCreditLedger,
} from "./wanderers-combat.engine";

const TICK_INTERVAL_MS = Math.round(WANDERERS_FIXED_TICK_SECONDS * 1_000);
const MEMBERSHIP_CHECK_MS = 5_000;
const EMPTY_ROOM_CLEANUP_MS = 60_000;

/** Broadcast callbacks registered by `WanderersRoomGateway`. */
export interface WanderersRoomBroadcaster {
  emitDelta: (roomId: string, delta: WanderersDeltaFrame) => void;
  emitSnapshot: (roomId: string, snapshot: WanderersCompactSnapshot) => void;
}

interface ActiveWanderersRoom {
  checkingMembership: boolean;
  cleanupTimer: ReturnType<typeof setTimeout> | null;
  emptySince: number | null;
  nextMembershipCheckAt: number;
  roomId: string;
  socketToPlayerId: Map<string, string>;
  state: WanderersCombatState;
  timer: ReturnType<typeof setInterval> | null;
}

/**
 * Authoritative multiplayer combat and room state coordinator for The Wanderers.
 * Delegates room membership, codes, capacity, host transfer, and Redis locks to
 * `GameRoomStore` while owning run generation, command deduplication, combat
 * ticks, elemental reactions, downed/revive guards, wipe, and victory.
 */
@Injectable()
export class WanderersRoomService implements OnModuleDestroy {
  private readonly logger = new Logger(WanderersRoomService.name);
  private readonly rooms = new Map<string, ActiveWanderersRoom>();
  private autoTickEnabled = true;
  private broadcaster: WanderersRoomBroadcaster | null = null;
  private emptyRoomCleanupMs = EMPTY_ROOM_CLEANUP_MS;

  /**
   * Creates the authoritative Wanderers room service.
   * @param gameRoomStore - Shared Redis-backed room membership and lock store
   */
  public constructor(private readonly gameRoomStore: GameRoomStore) {}

  /**
   * Registers the Socket.IO broadcaster owned by `WanderersRoomGateway`.
   * @param broadcaster - Callbacks publishing compact deltas and recovery snapshots
   */
  public setBroadcaster(broadcaster: WanderersRoomBroadcaster): void {
    this.broadcaster = broadcaster;
  }

  /**
   * Enables or disables automatic wall-clock room tick timers.
   * Useful for deterministic headless tests that call `stepRoomTick` directly.
   * @param enabled - Whether newly started rooms schedule `setInterval` ticks
   */
  public setAutoTickEnabled(enabled: boolean): void {
    this.autoTickEnabled = enabled;
    if (!enabled) {
      for (const entry of this.rooms.values()) {
        this.stopRoomTimer(entry);
      }
    }
  }

  /**
   * Configures the idle/empty room eviction delay used for cleanup timers.
   * Primarily used by deterministic unit tests to avoid waiting 60s.
   * @param ms - Cleanup delay in milliseconds (clamped to `>= 1`)
   */
  public setEmptyRoomCleanupMs(ms: number): void {
    this.emptyRoomCleanupMs = Math.max(1, Math.floor(ms));
  }

  /** Stops all active room timers on NestJS shutdown. */
  public onModuleDestroy(): void {
    for (const entry of this.rooms.values()) {
      this.stopRoomTimer(entry);
      this.clearCleanupTimer(entry);
    }
    this.rooms.clear();
  }

  /**
   * Starts or restarts a seeded authoritative Wanderers co-op run (host only).
   * @param payload - Room code, optional seed, and explicit lab mutation flag
   * @param socketId - Calling host socket ID
   * @returns Acknowledgement containing updated room and initial recovery snapshot
   */
  public async startRun(
    payload: WanderersStartRunPayload,
    socketId: string,
  ): Promise<WanderersCommandAck> {
    if (!payload || typeof payload !== "object") {
      return failAck("INVALID_REQUEST", "A start-run payload is required.");
    }
    const parsedPin = sanitizeContentReleasePin(payload.contentReleasePin);
    if (!parsedPin.ok) {
      return failAck(parsedPin.code, parsedPin.reason);
    }
    const seed =
      typeof payload.seed === "number" && Number.isFinite(payload.seed)
        ? Math.floor(Math.abs(payload.seed)) >>> 0 || 1
        : randomBytes(4).readUInt32BE(0) || 1;
    const allowLabMutations = payload.allowLabMutations === true;

    const mutation = await this.gameRoomStore.mutateServerRoom<{
      snapshot: WanderersCompactSnapshot;
      state: WanderersCombatState;
    }>(
      payload.roomId,
      WANDERERS_GAME_ID,
      socketId,
      async (room, playerId, members) => {
        if (room.hostPlayerId !== playerId) {
          return {
            code: "INVALID_REQUEST",
            message: "Only the room host can start or restart a run.",
            ok: false,
          };
        }
        if (members.length > WANDERERS_MAX_PLAYERS) {
          return {
            code: "ROOM_FULL",
            message: `Wanderers rooms support at most ${WANDERERS_MAX_PLAYERS} players.`,
            ok: false,
          };
        }

        const existingEntry = this.rooms.get(room.id);
        const previousRoomState =
          existingEntry?.state.roomState ?? readRoomState(room.gameState);
        const runNonce = (previousRoomState?.runNonce ?? 0) + 1;
        const runId = `run-${room.id}-${runNonce}-${randomBytes(4).toString("hex")}`;

        const nextState = createWanderersRunState({
          allowLabMutations,
          contentReleasePin: parsedPin.pin,
          players: members.map((member) => ({
            id: member.id,
            name: member.name,
          })),
          runId,
          runNonce,
          seed,
        });
        const snapshot = createCompactSnapshot(nextState);
        if (measureSerializedBytes(snapshot) >= WANDERERS_MAX_SNAPSHOT_BYTES) {
          return {
            code: "INVALID_REQUEST",
            message: "Initial run snapshot exceeded the 64 KiB budget.",
            ok: false,
          };
        }

        return {
          gameState: nextState.roomState as unknown as GameRoomValue,
          ok: true,
          value: { snapshot, state: nextState },
        };
      },
    );

    if (!mutation.result.ok || !mutation.result.room || !mutation.value) {
      return {
        error: mutation.result.ok
          ? { code: "INVALID_REQUEST", message: "Could not start run." }
          : mutation.result.error,
        ok: false,
        room: mutation.result.room as
          | GameRoomState<WanderersServerRoomState>
          | undefined,
      };
    }

    const room = mutation.result
      .room as unknown as GameRoomState<WanderersServerRoomState>;
    const entry = this.registerActiveRoom(
      room.id,
      mutation.value.state,
      mutation.members ?? [],
    );
    this.startRoomTimerIfEnabled(entry);
    this.broadcaster?.emitSnapshot(room.id, mutation.value.snapshot);

    return {
      ok: true,
      room,
      snapshot: mutation.value.snapshot,
    };
  }

  /**
   * Validates, deduplicates, and executes one sequenced player combat intent.
   * Rejects non-members, stale `runId` commands, spoofed `actorId` values,
   * downed player actions, and unauthorized lab recipes.
   * @param payload - Room code, expected `runId`, and sequenced combat command
   * @param socketId - Calling member's socket ID
   * @returns Command ack with delta frame or deduplication flag
   */
  public async submitCommand(
    payload: WanderersSubmitCommandPayload,
    socketId: string,
  ): Promise<WanderersCommandAck> {
    if (!payload || typeof payload !== "object") {
      return failAck(
        "INVALID_REQUEST",
        "A combat command payload is required.",
      );
    }
    const auth = await this.gameRoomStore.findMember(
      payload.roomId,
      WANDERERS_GAME_ID,
      socketId,
    );
    if (!auth) {
      return failAck(
        "NOT_A_MEMBER",
        "Join the room before sending combat commands.",
      );
    }

    const entry = await this.ensureRoomEntry(auth.roomId, socketId);
    if (!entry) {
      return failAck(
        "INVALID_REQUEST",
        "No active Wanderers run exists for this room.",
      );
    }

    entry.emptySince = null;
    this.clearCleanupTimer(entry);
    entry.socketToPlayerId.set(socketId, auth.member.id);

    const activeRunId = entry.state.roomState.runId;
    if (!activeRunId || payload.runId !== activeRunId) {
      return {
        error: {
          code: "REVISION_CONFLICT",
          message: "Stale runId rejected. Request a sync snapshot to recover.",
        },
        ok: false,
      };
    }

    const admitted = ensureActorInRun(entry.state, {
      id: auth.member.id,
      name: auth.member.name,
    });
    if (!admitted) {
      return failAck("ROOM_FULL", "The active Wanderers run roster is full.");
    }

    const connectedMemberCount = this.getConnectedActorCount(entry);
    const execution = executeWanderersCommand(
      entry.state,
      auth.member.id,
      payload.command,
      connectedMemberCount,
    );

    if (execution.deduplicated) {
      return {
        deduplicated: true,
        delta: execution.delta,
        ok: true,
      };
    }

    if (!execution.accepted) {
      if (execution.delta && execution.delta.events.length > 0) {
        this.broadcaster?.emitDelta(entry.roomId, execution.delta);
      }
      return failAck(
        execution.rejectedCode ?? "INVALID_REQUEST",
        execution.rejectedReason ?? "Command rejected.",
      );
    }

    let persistedRoom: GameRoomState<WanderersServerRoomState> | undefined;
    let recoverySnapshot: WanderersCompactSnapshot | undefined;
    if (execution.persistCheckpoint) {
      const persisted = await this.persistCheckpoint(entry, socketId);
      if (persisted) {
        persistedRoom = persisted;
      }
      recoverySnapshot = createCompactSnapshot(entry.state);
    }

    if (execution.delta) {
      this.broadcaster?.emitDelta(entry.roomId, execution.delta);
    }
    if (recoverySnapshot) {
      this.broadcaster?.emitSnapshot(entry.roomId, recoverySnapshot);
    }
    if (entry.state.roomState.phase !== "playing") {
      this.stopRoomTimer(entry);
      this.scheduleCleanupTimer(entry);
    }

    return {
      deduplicated: false,
      delta: execution.delta,
      ok: true,
      room: persistedRoom,
      snapshot: recoverySnapshot,
    };
  }

  /**
   * Executes an explicit lab/admin action.
   * Restricted strictly to solo rooms or rooms where `allowLabMutations === true`.
   * @param payload - Room code, active `runId`, and requested admin action
   * @param socketId - Calling member's socket ID
   * @returns Command ack with updated snapshot, or authorization error
   */
  public async adminAction(
    payload: WanderersAdminActionPayload,
    socketId: string,
  ): Promise<WanderersCommandAck> {
    if (!payload || typeof payload !== "object" || !payload.action) {
      return failAck("INVALID_REQUEST", "An admin action payload is required.");
    }
    const auth = await this.gameRoomStore.findMember(
      payload.roomId,
      WANDERERS_GAME_ID,
      socketId,
    );
    if (!auth) {
      return failAck(
        "NOT_A_MEMBER",
        "Join the room before sending admin actions.",
      );
    }

    const entry = await this.ensureRoomEntry(auth.roomId, socketId);
    if (!entry) {
      return failAck(
        "INVALID_REQUEST",
        "No active Wanderers run exists for this room.",
      );
    }

    if (
      !entry.state.roomState.runId ||
      payload.runId !== entry.state.roomState.runId
    ) {
      return failAck(
        "REVISION_CONFLICT",
        "Stale runId rejected for admin action.",
      );
    }

    const connectedCount = this.getConnectedActorCount(entry);
    if (!isLabMutationAllowed(entry.state, connectedCount)) {
      return failAck(
        "INVALID_REQUEST",
        "Admin/lab mutations are restricted to solo rooms or rooms with allowLabMutations enabled.",
      );
    }

    const action = payload.action;
    if (action.kind === "full-restore") {
      fullRestoreParty(entry.state);
      if (entry.state.roomState.phase === "playing") {
        this.clearCleanupTimer(entry);
        this.startRoomTimerIfEnabled(entry);
      }
    } else if (action.kind === "spawn-enemy") {
      const spawned = spawnEnemy(
        entry.state,
        action.enemyKind,
        action.position,
        action.isAlpha === true,
      );
      if (!spawned) {
        return failAck(
          "INVALID_REQUEST",
          "Could not spawn enemy (invalid kind/position or enemy cap reached).",
        );
      }
    } else if (action.kind === "equip-slot") {
      const actor = entry.state.actors[auth.member.id];
      if (!actor) {
        return failAck("INVALID_REQUEST", "Player is not in the run roster.");
      }
      const equipError = handleEquipRecipe(
        actor,
        action.slotIndex,
        action.recipe,
        true,
      );
      if (equipError) {
        return failAck("INVALID_REQUEST", equipError);
      }
      syncCompactRoomState(entry.state);
    } else {
      return failAck("INVALID_REQUEST", "Unknown admin action.");
    }

    const snapshot = createCompactSnapshot(entry.state);
    if (measureSerializedBytes(snapshot) >= WANDERERS_MAX_SNAPSHOT_BYTES) {
      return failAck(
        "INVALID_REQUEST",
        "Updated snapshot exceeded the 64 KiB budget.",
      );
    }

    const persistedRoom = await this.persistCheckpoint(entry, socketId);
    this.broadcaster?.emitSnapshot(entry.roomId, snapshot);
    return {
      ok: true,
      room: persistedRoom,
      snapshot,
    };
  }

  /**
   * Returns an immediate compact recovery snapshot for a joining, late-joining,
   * or reconnecting room member. Reconnecting players keep their prior HP,
   * downed status, cooldowns, and `lastProcessedSeq`.
   * @param payload - Room code and optional last seen tick
   * @param socketId - Requesting member's socket ID
   * @returns Recovery snapshot ack
   */
  public async requestSync(
    payload: WanderersRequestSyncPayload,
    socketId: string,
  ): Promise<WanderersCommandAck> {
    if (!payload || typeof payload !== "object") {
      return failAck("INVALID_REQUEST", "A sync payload is required.");
    }
    const auth = await this.gameRoomStore.findMember(
      payload.roomId,
      WANDERERS_GAME_ID,
      socketId,
    );
    if (!auth) {
      return failAck(
        "NOT_A_MEMBER",
        "Join the room before requesting a sync snapshot.",
      );
    }

    const entry = await this.ensureRoomEntry(auth.roomId, socketId);
    if (!entry) {
      return failAck(
        "INVALID_REQUEST",
        "No active Wanderers run exists for this room.",
      );
    }

    const compatibility = validateContentReleaseCompatibility(
      entry.state.roomState.contentReleasePin,
      payload.contentReleasePin,
    );
    if (!compatibility.compatible) {
      return failAck(
        compatibility.code ?? "REVISION_CONFLICT",
        compatibility.reason ??
          "Client content release pin is incompatible with this room.",
      );
    }

    entry.emptySince = null;
    this.clearCleanupTimer(entry);
    entry.socketToPlayerId.set(socketId, auth.member.id);

    const admitted = ensureActorInRun(entry.state, {
      id: auth.member.id,
      name: auth.member.name,
    });
    if (!admitted) {
      return failAck("ROOM_FULL", "The active Wanderers run roster is full.");
    }

    if (entry.state.roomState.phase === "playing") {
      this.startRoomTimerIfEnabled(entry);
    } else {
      this.stopRoomTimer(entry);
      this.scheduleCleanupTimer(entry);
    }
    const snapshot = createCompactSnapshot(entry.state);
    this.broadcaster?.emitSnapshot(entry.roomId, snapshot);
    return {
      ok: true,
      snapshot,
    };
  }

  /**
   * Advances one active room by a single clamped simulation tick and broadcasts
   * any resulting delta or periodic recovery snapshot.
   * @param roomId - Room code to step
   * @param dtSeconds - Elapsed simulation step in seconds
   * @returns Produced delta/snapshot or `null` when room is missing/inactive
   */
  public async stepRoomTick(
    roomId: string,
    dtSeconds = WANDERERS_FIXED_TICK_SECONDS,
  ): Promise<{
    delta: WanderersDeltaFrame | null;
    snapshot: WanderersCompactSnapshot | null;
  } | null> {
    const normalizedRoomId = normalizeRoomId(roomId);
    if (!normalizedRoomId) {
      return null;
    }
    const entry = this.rooms.get(normalizedRoomId);
    if (!entry) {
      return null;
    }

    const result = stepWanderersTick(entry.state, dtSeconds);
    if (result.delta) {
      this.broadcaster?.emitDelta(entry.roomId, result.delta);
    }
    if (result.emitSnapshot && result.snapshot) {
      this.broadcaster?.emitSnapshot(entry.roomId, result.snapshot);
    }
    if (result.persistCheckpoint) {
      const anySocketId = entry.socketToPlayerId.keys().next().value;
      if (typeof anySocketId === "string") {
        await this.persistCheckpoint(entry, anySocketId);
      }
    }
    if (entry.state.roomState.phase !== "playing") {
      this.stopRoomTimer(entry);
      this.scheduleCleanupTimer(entry);
    }
    return { delta: result.delta, snapshot: result.snapshot };
  }

  /**
   * Marks a disconnected socket's actor offline while preserving downed state,
   * HP, and sequence history for reconnect recovery. Stops ticking empty rooms.
   * @param socketId - Disconnected Socket.IO connection ID
   */
  public async handleDisconnect(socketId: string): Promise<void> {
    for (const [roomId, entry] of this.rooms.entries()) {
      const playerId = entry.socketToPlayerId.get(socketId);
      if (!playerId) {
        continue;
      }
      entry.socketToPlayerId.delete(socketId);
      const stillConnectedElsewhere = [
        ...entry.socketToPlayerId.values(),
      ].includes(playerId);
      if (!stillConnectedElsewhere) {
        markActorDisconnected(entry.state, playerId);
      }
      if (entry.socketToPlayerId.size === 0) {
        entry.emptySince = Date.now();
        this.stopRoomTimer(entry);
        const exists = await this.gameRoomStore.roomExists(
          roomId,
          WANDERERS_GAME_ID,
        );
        if (!exists) {
          this.clearCleanupTimer(entry);
          this.rooms.delete(roomId);
        } else {
          this.scheduleCleanupTimer(entry);
        }
      }
    }
  }

  /**
   * Cleans up in-memory state immediately when the final member explicitly leaves
   * a room (or removes the socket mapping while keeping active allies playing).
   * @param roomId - Room code being left
   * @param socketId - Leaving member's socket ID
   */
  public async handleExplicitLeave(
    roomId: string,
    socketId: string,
  ): Promise<void> {
    const normalizedRoomId = normalizeRoomId(roomId);
    if (!normalizedRoomId) {
      return;
    }
    const entry = this.rooms.get(normalizedRoomId);
    if (!entry) {
      return;
    }
    const playerId = entry.socketToPlayerId.get(socketId);
    entry.socketToPlayerId.delete(socketId);
    if (playerId) {
      markActorDisconnected(entry.state, playerId);
    }

    const hasMembers = await this.gameRoomStore.hasConnectedMembers(
      normalizedRoomId,
      WANDERERS_GAME_ID,
    );
    if (!hasMembers) {
      this.stopRoomTimer(entry);
      this.clearCleanupTimer(entry);
      this.rooms.delete(normalizedRoomId);
    }
  }

  /**
   * Returns whether an in-memory authoritative combat entry is currently held
   * for the specified room code.
   * @param roomId - Room code to inspect
   * @returns `true` if active in memory
   */
  public hasActiveRoom(roomId: string): boolean {
    const normalized = normalizeRoomId(roomId);
    return normalized ? this.rooms.has(normalized) : false;
  }

  /**
   * Returns the current authoritative credit ledger for a room (read-only snapshot).
   * @param roomId - Room code to inspect
   * @returns Deep-copied credit ledger, or `null` if room is absent
   */
  public getCreditLedger(roomId: string): WanderersCreditLedger | null {
    const normalized = normalizeRoomId(roomId);
    if (!normalized) return null;
    const entry = this.rooms.get(normalized);
    if (!entry) return null;
    return JSON.parse(
      JSON.stringify(entry.state.credits),
    ) as WanderersCreditLedger;
  }

  /**
   * Returns the authoritative compact snapshot for a room if loaded.
   * @param roomId - Room code to inspect
   * @returns Recovery snapshot or `null` when absent
   */
  public getCompactSnapshot(roomId: string): WanderersCompactSnapshot | null {
    const normalized = normalizeRoomId(roomId);
    if (!normalized) return null;
    const entry = this.rooms.get(normalized);
    if (!entry) return null;
    return createCompactSnapshot(entry.state);
  }

  private registerActiveRoom(
    roomId: string,
    state: WanderersCombatState,
    members: ReadonlyArray<{ id: string; socketId: string }>,
  ): ActiveWanderersRoom {
    const previous = this.rooms.get(roomId);
    if (previous) {
      this.stopRoomTimer(previous);
      this.clearCleanupTimer(previous);
    }
    const socketToPlayerId = new Map<string, string>();
    for (const member of members) {
      socketToPlayerId.set(member.socketId, member.id);
    }
    const entry: ActiveWanderersRoom = {
      checkingMembership: false,
      cleanupTimer: null,
      emptySince: null,
      nextMembershipCheckAt: Date.now() + MEMBERSHIP_CHECK_MS,
      roomId,
      socketToPlayerId,
      state,
      timer: null,
    };
    this.rooms.set(roomId, entry);
    return entry;
  }

  private async ensureRoomEntry(
    roomId: string,
    socketId: string,
  ): Promise<ActiveWanderersRoom | null> {
    const existing = this.rooms.get(roomId);
    if (existing) {
      return existing;
    }

    const loaded =
      await this.gameRoomStore.mutateServerRoom<WanderersCombatState>(
        roomId,
        WANDERERS_GAME_ID,
        socketId,
        async (room) => {
          const stored = readRoomState(room.gameState);
          if (!stored?.runId) {
            return {
              code: "INVALID_REQUEST",
              message: "No active Wanderers run has been started in this room.",
              ok: false,
            };
          }
          return {
            gameState: stored as unknown as GameRoomValue,
            ok: true,
            value: hydrateWanderersCombatState(stored),
          };
        },
      );

    if (!loaded.result.ok || !loaded.value) {
      return null;
    }
    const connectedIds = new Set(
      (loaded.members ?? []).map((member) => member.id),
    );
    for (const actor of Object.values(loaded.value.actors)) {
      actor.connected = connectedIds.has(actor.id);
    }
    return this.registerActiveRoom(roomId, loaded.value, loaded.members ?? []);
  }

  private async persistCheckpoint(
    entry: ActiveWanderersRoom,
    socketId: string,
  ): Promise<GameRoomState<WanderersServerRoomState> | undefined> {
    syncCompactRoomState(entry.state);
    const bytes = measureSerializedBytes(entry.state.roomState);
    if (bytes >= WANDERERS_MAX_SNAPSHOT_BYTES) {
      this.logger.warn(
        `Skipping Wanderers checkpoint for room ${entry.roomId}: state size ${bytes} exceeds ${WANDERERS_MAX_SNAPSHOT_BYTES} bytes.`,
      );
      return undefined;
    }
    const saved = await this.gameRoomStore.mutateServerRoom(
      entry.roomId,
      WANDERERS_GAME_ID,
      socketId,
      async () => ({
        gameState: entry.state.roomState as unknown as GameRoomValue,
        ok: true,
        value: true,
      }),
    );
    if (!saved.result.ok || !saved.result.room) {
      return undefined;
    }
    return saved.result
      .room as unknown as GameRoomState<WanderersServerRoomState>;
  }

  private getConnectedActorCount(entry: ActiveWanderersRoom): number {
    return Object.values(entry.state.actors).filter((actor) => actor.connected)
      .length;
  }

  private startRoomTimerIfEnabled(entry: ActiveWanderersRoom): void {
    if (!this.autoTickEnabled || entry.timer !== null) {
      return;
    }
    if (entry.state.roomState.phase !== "playing") {
      return;
    }
    entry.timer = setInterval(() => {
      void this.onIntervalTick(entry);
    }, TICK_INTERVAL_MS);
  }

  private stopRoomTimer(entry: ActiveWanderersRoom): void {
    if (entry.timer !== null) {
      clearInterval(entry.timer);
      entry.timer = null;
    }
  }

  private scheduleCleanupTimer(entry: ActiveWanderersRoom): void {
    this.clearCleanupTimer(entry);
    const timer = setTimeout(() => {
      void this.cleanupExpiredRoom(entry);
    }, this.emptyRoomCleanupMs);
    timer.unref?.();
    entry.cleanupTimer = timer;
  }

  private clearCleanupTimer(entry: ActiveWanderersRoom): void {
    if (entry.cleanupTimer !== null) {
      clearTimeout(entry.cleanupTimer);
      entry.cleanupTimer = null;
    }
  }

  private async cleanupExpiredRoom(entry: ActiveWanderersRoom): Promise<void> {
    entry.cleanupTimer = null;
    if (this.rooms.get(entry.roomId) !== entry) {
      return;
    }
    const hasMembers = await this.gameRoomStore.hasConnectedMembers(
      entry.roomId,
      WANDERERS_GAME_ID,
    );
    if (!hasMembers) {
      this.stopRoomTimer(entry);
      this.rooms.delete(entry.roomId);
      return;
    }
    if (entry.state.roomState.phase !== "playing") {
      this.scheduleCleanupTimer(entry);
    }
  }

  private async onIntervalTick(entry: ActiveWanderersRoom): Promise<void> {
    const now = Date.now();
    if (
      entry.emptySince !== null &&
      now - entry.emptySince >= this.emptyRoomCleanupMs
    ) {
      this.stopRoomTimer(entry);
      this.clearCleanupTimer(entry);
      this.rooms.delete(entry.roomId);
      return;
    }

    if (!entry.checkingMembership && now >= entry.nextMembershipCheckAt) {
      entry.checkingMembership = true;
      entry.nextMembershipCheckAt = now + MEMBERSHIP_CHECK_MS;
      try {
        const hasMembers = await this.gameRoomStore.hasConnectedMembers(
          entry.roomId,
          WANDERERS_GAME_ID,
        );
        if (!hasMembers) {
          entry.emptySince = entry.emptySince ?? now;
          this.stopRoomTimer(entry);
          const exists = await this.gameRoomStore.roomExists(
            entry.roomId,
            WANDERERS_GAME_ID,
          );
          if (!exists) {
            this.clearCleanupTimer(entry);
            this.rooms.delete(entry.roomId);
          } else {
            this.scheduleCleanupTimer(entry);
          }
          return;
        }
        entry.emptySince = null;
        this.clearCleanupTimer(entry);
      } finally {
        entry.checkingMembership = false;
      }
    }

    if (entry.state.roomState.phase !== "playing") {
      this.stopRoomTimer(entry);
      this.scheduleCleanupTimer(entry);
      return;
    }

    await this.stepRoomTick(entry.roomId, WANDERERS_FIXED_TICK_SECONDS);
  }
}

function readRoomState(value: unknown): WanderersServerRoomState | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const candidate = value as Partial<WanderersServerRoomState>;
  if (
    typeof candidate.phase !== "string" ||
    typeof candidate.seed !== "number" ||
    typeof candidate.tick !== "number" ||
    !Array.isArray(candidate.enemies) ||
    !candidate.members ||
    typeof candidate.members !== "object"
  ) {
    return null;
  }
  const base = createInitialWanderersRoomState(
    candidate.seed,
    candidate.allowLabMutations === true,
    candidate.contentReleasePin,
  );
  const merged: WanderersServerRoomState = {
    ...base,
    ...candidate,
  };
  if (base.contentReleasePin) {
    merged.contentReleasePin = base.contentReleasePin;
  } else {
    delete merged.contentReleasePin;
  }
  return merged;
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

function normalizeRoomId(roomId: unknown): string | null {
  if (typeof roomId !== "string") {
    return null;
  }
  const normalized = roomId.trim().toUpperCase();
  return /^[A-Z2-9]{6}$/.test(normalized) ? normalized : null;
}
