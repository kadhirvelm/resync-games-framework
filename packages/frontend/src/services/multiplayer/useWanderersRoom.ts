"use client";

import type {
  GameRoomPlayerInput,
  PowerRecipe,
  WanderersActorSummary,
  WanderersAdminActionPayload,
  WanderersCommandAck,
  WanderersCompactSnapshot,
  WanderersCoopFrameBroadcast,
  WanderersCoopSyncPayload,
  WanderersCoopZone,
  WanderersDomainEvent,
  WanderersPoint,
  WanderersRunMode,
  WanderersServerRoomState,
} from "@resync-game-framework/api";
import {
  type MutableRefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type CoopPartyMember,
  createWanderersClientWorldState,
  getOnlineLabIsolationPolicy,
  type OnlineLabPolicyState,
  type ReconciliationApplyResult,
  type RemoteActorInterpolatedState,
  toCoopPartyMembersFromServer,
  toCoopStateFromServer,
  type WanderersClientWorldState,
  type WanderersCoopState,
} from "../../components/the-wanderers/logic/coopMultiplayer";
import type {
  MultiplayerCommandResult,
  MultiplayerRoomState,
} from "./multiplayerRoomClient";
import type { MultiplayerRoomStatus } from "./useMultiplayerRoom";
import {
  WanderersRoomClient,
  type WanderersRoomTransport,
} from "./wanderersRoomClient";

/** Optional caller-owned mutable refs populated immediately on reconcile/interpolation. */
export interface WanderersRoomSyncTargets {
  /** Latest predicted/reconciled/interpolated client networking world state. */
  clientWorldRef?: MutableRefObject<WanderersClientWorldState>;
  /** Whether at least one living remote teammate can revive the local player. */
  hasLivingTeammatesRef?: MutableRefObject<boolean>;
  /** Latest interpolated remote actor map keyed by player ID. */
  remoteActorsRef?: MutableRefObject<
    Record<string, RemoteActorInterpolatedState>
  >;
  /** Latest authoritative server room state (`null` when solo or before start). */
  serverStateRef?: MutableRefObject<WanderersServerRoomState | null>;
  /** Remote party members projected into `CoopPartyMember[]` for canvas/HUD rendering. */
  teammatesRef?: MutableRefObject<CoopPartyMember[]>;
}

/** Configuration options for `useWanderersRoom`. */
export interface UseWanderersRoomOptions {
  /** Backend origin URL; defaults to the frontend's standard API URL. */
  apiUrl?: string;
  /** Automatically rejoin, sync, and recover on reconnect or sequence gaps. */
  autoSyncOnReconnect?: boolean;
  /** Optional listener invoked when a peer broadcasts a `coop-wilds` sync frame. */
  onCoopFrame?: (frame: WanderersCoopFrameBroadcast) => void;
  /** Optional listener invoked when a transport or protocol error occurs. */
  onError?: (message: string) => void;
  /** Optional listener invoked with ordered authoritative domain events. */
  onEvents?: (events: WanderersDomainEvent[]) => void;
  /** Optional listener invoked when the shared room membership snapshot changes. */
  onRoomChanged?: (
    room: MultiplayerRoomState<WanderersServerRoomState> | null,
  ) => void;
  /** Optional listener invoked once when a new authoritative `runId` starts. */
  onRunStarted?: (snapshot: WanderersCompactSnapshot | null) => void;
  /** Optional listener invoked whenever a full recovery snapshot is accepted. */
  onSnapshot?: (snapshot: WanderersCompactSnapshot) => void;
  /** Optional listener invoked after each accepted prediction/delta/snapshot update. */
  onStateReconciled?: (
    state: WanderersClientWorldState,
    result?: ReconciliationApplyResult,
  ) => void;
  /** Stable player ID and display name for room membership. */
  player: GameRoomPlayerInput;
  /** Optional caller-owned refs updated synchronously without React re-renders. */
  targets?: WanderersRoomSyncTargets;
  /** Optional injectable transport override for headless tests. */
  transport?: WanderersRoomTransport;
}

/** Authoritative Wanderers multiplayer state, refs, and commands returned to the shell. */
export interface UseWanderersRoomResult {
  /** Whether arbitrary Power Lab/admin mutations are currently permitted. */
  canApplyLabMutation: boolean;
  /** Whether a co-op frame can be sent now; keep events queued while `false`. */
  canSendCoopFrame: () => boolean;
  /** Underlying authoritative client instance while mounted (`null` before mount). */
  client: WanderersRoomClient | null;
  /** Predicted/reconciled/interpolated client world state ref for the game loop. */
  clientWorldRef: MutableRefObject<WanderersClientWorldState>;
  /** Creates and joins a new Wanderers co-op room as host. */
  createRoom: () => Promise<MultiplayerCommandResult<WanderersServerRoomState>>;
  /** Latest connection, lobby, or sync error message. */
  error: string | null;
  /** Ref tracking whether any remote teammate is currently alive. */
  hasLivingTeammatesRef: MutableRefObject<boolean>;
  /** Whether the local player currently owns host responsibilities. */
  isHost: boolean;
  /** Whether the local player is attached to an online room. */
  isOnlineRoom: boolean;
  /** Joins an existing Wanderers co-op room by code. */
  joinRoom: (
    roomId: string,
  ) => Promise<MultiplayerCommandResult<WanderersServerRoomState>>;
  /** Active Power Lab isolation policy for solo vs. online rooms. */
  labPolicy: OnlineLabPolicyState;
  /** Leaves the current room and resets networking state back to solo. */
  leaveRoom: () => Promise<MultiplayerCommandResult<WanderersServerRoomState>>;
  /** Latest authoritative summary for the local player (`null` in solo/lobby). */
  localActor: WanderersActorSummary | null;
  /** True when client detected a gap or conflict awaiting recovery sync. */
  needsSync: boolean;
  /** Latest interpolated remote actor map ref for canvas rendering. */
  remoteActorsRef: MutableRefObject<
    Record<string, RemoteActorInterpolatedState>
  >;
  /** Requests an immediate authoritative recovery snapshot. */
  requestSync: () => Promise<WanderersCommandAck>;
  /** Read-only room snapshot projected to `CoopLobbyModal`-compatible props. */
  room: MultiplayerRoomState<WanderersCoopState> | null;
  /** Raw authoritative room snapshot backed by `WanderersServerRoomState`. */
  serverRoom: MultiplayerRoomState<WanderersServerRoomState> | null;
  /** Latest reconciled `WanderersServerRoomState` snapshot. */
  serverState: WanderersServerRoomState | null;
  /** Ref holding the latest reconciled `WanderersServerRoomState`. */
  serverStateRef: MutableRefObject<WanderersServerRoomState | null>;
  /** Starts or restarts a seeded authoritative run (host only). */
  startRun: (options?: {
    allowLabMutations?: boolean;
    initialZone?: WanderersCoopZone;
    mode?: WanderersRunMode;
    seed?: number;
  }) => Promise<WanderersCommandAck>;
  /** Current socket and room lifecycle status. */
  status: MultiplayerRoomStatus;
  /** Advances remote actor interpolation in-place and updates refs without re-rendering. */
  stepInterpolation: (dtSeconds: number) => WanderersClientWorldState;
  /** Submits an explicit admin/lab action when permitted by room policy. */
  submitAdminAction: (
    action: WanderersAdminActionPayload["action"],
  ) => Promise<WanderersCommandAck>;
  /** Submits a sequenced aim direction update. */
  submitAim: (aim: WanderersPoint) => Promise<WanderersCommandAck>;
  /** Submits a sequenced ability or weapon cast command. */
  submitCastSlot: (
    slot: 0 | 1 | 2 | "basic-melee" | "basic-ranged" | "ink-nova",
    aim: WanderersPoint,
    inputPhase?: "hold" | "press" | "recast" | "release",
    chargeRatio?: number,
  ) => Promise<WanderersCommandAck>;
  /** Submits a sequenced dodge dash command. */
  submitDodge: (aim: WanderersPoint) => Promise<WanderersCommandAck>;
  /** Predicts and submits a sequenced movement intent. */
  submitMove: (
    moveInput: WanderersPoint,
    walkSlow?: boolean,
  ) => Promise<WanderersCommandAck>;
  /** Submits a revive-channeling step for a nearby downed teammate. */
  submitReviveStep: (dtSeconds: number) => Promise<WanderersCommandAck>;
  /** Submits a custom Power Lab `test-cast` recipe when permitted by policy. */
  submitTestCast: (
    recipe: PowerRecipe,
    aim: WanderersPoint,
    chargeRatio?: number,
  ) => Promise<WanderersCommandAck>;
  /** Sends a full-Wilds co-op synchronization frame (`coop-wilds` mode). */
  syncCoopFrame: (input: {
    events?: WanderersCoopSyncPayload["events"];
    player: WanderersCoopSyncPayload["player"];
    world?: WanderersCoopSyncPayload["world"];
    zone?: WanderersCoopSyncPayload["zone"];
  }) => Promise<WanderersCommandAck>;
  /** React snapshot of remote party members for HUD strips. */
  teammates: CoopPartyMember[];
  /** Ref holding remote `CoopPartyMember[]` for `GridPlaneCanvas`. */
  teammatesRef: MutableRefObject<CoopPartyMember[]>;
}

interface UiSnapshot {
  localActor: WanderersActorSummary | null;
  needsSync: boolean;
  room: MultiplayerRoomState<WanderersCoopState> | null;
  serverRoom: MultiplayerRoomState<WanderersServerRoomState> | null;
  serverState: WanderersServerRoomState | null;
  teammates: CoopPartyMember[];
}

function createEmptyUiSnapshot(): UiSnapshot {
  return {
    localActor: null,
    needsSync: false,
    room: null,
    serverRoom: null,
    serverState: null,
    teammates: [],
  };
}

function createUnavailableAck(
  code: "INVALID_REQUEST" | "NOT_A_MEMBER",
  message: string,
): WanderersCommandAck {
  return {
    error: { code, message },
    ok: false,
  };
}

function projectLobbyRoom(
  serverRoom: MultiplayerRoomState<WanderersServerRoomState> | null,
  clientState: WanderersClientWorldState,
): MultiplayerRoomState<WanderersCoopState> | null {
  if (!serverRoom) return null;
  return {
    ...serverRoom,
    gameState: toCoopStateFromServer(
      serverRoom.players,
      serverRoom.gameState,
      clientState,
    ),
  };
}

function buildUiSignature(
  serverRoom: MultiplayerRoomState<WanderersServerRoomState> | null,
  clientState: WanderersClientWorldState,
): string {
  const roomPart = serverRoom
    ? `${serverRoom.id}|${serverRoom.hostPlayerId}|${serverRoom.maxPlayers}|${serverRoom.players.map((p) => `${p.id}:${p.name}`).join(",")}`
    : "solo";
  const rs = clientState.roomState ?? serverRoom?.gameState ?? null;
  if (!rs) {
    return `${roomPart}|none|${clientState.needsSync ? 1 : 0}`;
  }
  const boss = rs.enemies.find((enemy) => enemy.isBoss);
  const bossSig = boss ? `${boss.id}:${boss.health}/${boss.maxHealth}` : "";
  const memberSig = Object.values(rs.members)
    .sort((a, b) => a.id.localeCompare(b.id))
    .map(
      (member) =>
        `${member.id}:${member.health}/${member.maxHealth}:${member.mana}/${member.maxMana}:${member.level}:${member.status}:${Math.round(member.downedReviveProgress * 20)}`,
    )
    .join(";");
  return `${roomPart}|${rs.phase}|${rs.runId ?? ""}|${rs.runNonce}|${rs.allowLabMutations ? 1 : 0}|${clientState.needsSync ? 1 : 0}|${rs.enemies.length}|${rs.defeatedEnemyIds.length}|${bossSig}|${memberSig}`;
}

/**
 * Authoritative React hook for The Wanderers replacing `useMultiplayerRoom`.
 * Owns `WanderersRoomClient` lifecycle, server-driven run start, sequenced
 * input dispatch, reconnect/rejoin recovery, and synchronous ref updates for
 * canvas/HUD/teammate rendering with zero generic snapshot writes.
 * @param options - Player identity, callbacks, optional target refs, and transport override
 * @returns Lobby-compatible room state, live refs, isolation policy, and authoritative commands
 */
export function useWanderersRoom(
  options: UseWanderersRoomOptions,
): UseWanderersRoomResult {
  const { apiUrl, autoSyncOnReconnect = true, player, transport } = options;
  const [client, setClient] = useState<WanderersRoomClient | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<MultiplayerRoomStatus>("connecting");
  const [ui, setUi] = useState<UiSnapshot>(createEmptyUiSnapshot);

  const clientRef = useRef<WanderersRoomClient | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const clientWorldRef = useRef<WanderersClientWorldState>(
    createWanderersClientWorldState(player.id),
  );
  const serverStateRef = useRef<WanderersServerRoomState | null>(null);
  const remoteActorsRef = useRef<Record<string, RemoteActorInterpolatedState>>(
    {},
  );
  const teammatesRef = useRef<CoopPartyMember[]>([]);
  const hasLivingTeammatesRef = useRef(false);

  const isConnectedRef = useRef(false);
  const lastRunIdRef = useRef<string | null>(null);
  const lastSnapshotRef = useRef<WanderersCompactSnapshot | null>(null);
  const lastUiSigRef = useRef("");

  const syncRefsAndMaybeUi = useCallback(
    (
      nextClientState: WanderersClientWorldState,
      nextServerRoom: MultiplayerRoomState<WanderersServerRoomState> | null,
      forceUiUpdate = false,
    ): void => {
      const nextServerState =
        nextClientState.roomState ?? nextServerRoom?.gameState ?? null;
      const nextTeammates = nextServerRoom
        ? toCoopPartyMembersFromServer(
            nextServerRoom.players,
            nextClientState,
            optionsRef.current.player.id,
          )
        : [];
      const hasLiving = nextTeammates.some(
        (member) => member.status === "alive",
      );

      clientWorldRef.current = nextClientState;
      serverStateRef.current = nextServerState;
      remoteActorsRef.current = nextClientState.remoteActors;
      teammatesRef.current = nextTeammates;
      hasLivingTeammatesRef.current = hasLiving;

      const targets = optionsRef.current.targets;
      if (
        targets?.clientWorldRef &&
        targets.clientWorldRef !== clientWorldRef
      ) {
        targets.clientWorldRef.current = nextClientState;
      }
      if (
        targets?.serverStateRef &&
        targets.serverStateRef !== serverStateRef
      ) {
        targets.serverStateRef.current = nextServerState;
      }
      if (
        targets?.remoteActorsRef &&
        targets.remoteActorsRef !== remoteActorsRef
      ) {
        targets.remoteActorsRef.current = nextClientState.remoteActors;
      }
      if (targets?.teammatesRef && targets.teammatesRef !== teammatesRef) {
        targets.teammatesRef.current = nextTeammates;
      }
      if (
        targets?.hasLivingTeammatesRef &&
        targets.hasLivingTeammatesRef !== hasLivingTeammatesRef
      ) {
        targets.hasLivingTeammatesRef.current = hasLiving;
      }

      const nextSig = buildUiSignature(nextServerRoom, nextClientState);
      if (!forceUiUpdate && nextSig === lastUiSigRef.current) {
        return;
      }
      lastUiSigRef.current = nextSig;

      const localActor =
        nextServerState?.members[optionsRef.current.player.id] ?? null;
      setUi({
        localActor,
        needsSync: nextClientState.needsSync,
        room: projectLobbyRoom(nextServerRoom, nextClientState),
        serverRoom: nextServerRoom,
        serverState: nextServerState,
        teammates: nextTeammates,
      });
    },
    [],
  );

  useEffect(() => {
    const roomClient = new WanderersRoomClient({
      apiUrl,
      autoSyncOnReconnect,
      playerId: player.id,
      playerName: optionsRef.current.player.name,
      transport,
    });
    clientRef.current = roomClient;
    setClient(roomClient);
    lastRunIdRef.current = null;
    lastUiSigRef.current = "";
    syncRefsAndMaybeUi(roomClient.getState(), roomClient.getRoom(), true);

    const removeConnectionListener = roomClient.onConnectionChange(
      (connected) => {
        isConnectedRef.current = connected;
        const hasRoom = roomClient.getRoom() !== null;
        if (!connected) {
          setStatus(hasRoom ? "reconnecting" : "connecting");
          return;
        }
        setStatus(hasRoom ? "joined" : "connected");
        if (!hasRoom) {
          setError(null);
        }
      },
    );

    const removeErrorListener = roomClient.onError((message) => {
      setError(message);
      const hasRoom = roomClient.getRoom() !== null;
      if (hasRoom) {
        setStatus(isConnectedRef.current ? "joined" : "reconnecting");
      } else {
        setStatus("error");
      }
      optionsRef.current.onError?.(message);
    });

    const removeRoomListener = roomClient.onRoomChange((nextRoom) => {
      syncRefsAndMaybeUi(roomClient.getState(), nextRoom);
      if (nextRoom) {
        setStatus("joined");
      } else {
        lastRunIdRef.current = null;
        lastSnapshotRef.current = null;
        setStatus(isConnectedRef.current ? "connected" : "connecting");
      }
      optionsRef.current.onRoomChanged?.(nextRoom);
    });

    const removeStateListener = roomClient.onStateChange(
      (nextState, lastResult) => {
        syncRefsAndMaybeUi(nextState, roomClient.getRoom());
        const nextRunId = nextState.roomState?.runId ?? null;
        if (
          lastResult?.accepted &&
          nextRunId !== null &&
          nextRunId !== lastRunIdRef.current
        ) {
          lastRunIdRef.current = nextRunId;
          const matchingSnapshot =
            lastSnapshotRef.current?.roomState.runId === nextRunId
              ? lastSnapshotRef.current
              : null;
          optionsRef.current.onRunStarted?.(
            matchingSnapshot ??
              (nextState.roomState
                ? {
                    roomState: nextState.roomState,
                    seq: nextState.lastSnapshotSeq,
                  }
                : null),
          );
        }
        optionsRef.current.onStateReconciled?.(nextState, lastResult);
      },
    );

    const removeEventsListener = roomClient.onEvents((events) => {
      optionsRef.current.onEvents?.(events);
    });
    const removeCoopFrameListener = roomClient.onCoopFrame((frame) => {
      optionsRef.current.onCoopFrame?.(frame);
    });
    const removeSnapshotListener = roomClient.onSnapshot((snapshot) => {
      // A recovery snapshot proves the room is healthy again.
      lastSnapshotRef.current = snapshot;
      setError(null);
      optionsRef.current.onSnapshot?.(snapshot);
    });

    roomClient.connect();

    return () => {
      removeConnectionListener();
      removeErrorListener();
      removeRoomListener();
      removeStateListener();
      removeEventsListener();
      removeCoopFrameListener();
      removeSnapshotListener();
      roomClient.disconnect();
      if (clientRef.current === roomClient) {
        clientRef.current = null;
      }
      isConnectedRef.current = false;
    };
  }, [apiUrl, autoSyncOnReconnect, player.id, syncRefsAndMaybeUi, transport]);

  useEffect(() => {
    const activeClient = clientRef.current;
    if (!activeClient) {
      return;
    }
    const nextName = player.name.trim();
    if (!nextName) {
      return;
    }
    activeClient.setPlayerName(nextName);
    const activeRoom = activeClient.getRoom();
    if (!activeRoom || !isConnectedRef.current) {
      return;
    }
    const currentMember = activeRoom.players.find(
      (member) => member.id === player.id,
    );
    if (currentMember && currentMember.name === nextName) {
      return;
    }
    // Debounce live re-join so typing a new name in the lobby doesn't spam RPCs.
    const timer = window.setTimeout(() => {
      const latestRoom = activeClient.getRoom();
      if (!latestRoom || !isConnectedRef.current) {
        return;
      }
      const latestMember = latestRoom.players.find(
        (member) => member.id === player.id,
      );
      if (latestMember && latestMember.name === nextName) {
        return;
      }
      void activeClient.joinRoom(latestRoom.id);
    }, 450);
    return () => {
      window.clearTimeout(timer);
    };
  }, [player.id, player.name]);

  const createRoom = useCallback(async () => {
    const activeClient = clientRef.current;
    if (!activeClient) {
      return {
        error: {
          code: "INVALID_REQUEST" as const,
          message: "Multiplayer client is not ready.",
        },
        ok: false as const,
      };
    }
    setError(null);
    const result = await activeClient.createRoom();
    if (!result.ok) {
      setError(result.error.message);
    } else {
      setStatus(result.room ? "joined" : "connected");
    }
    return result;
  }, []);

  const joinRoom = useCallback(async (roomId: string) => {
    const activeClient = clientRef.current;
    if (!activeClient) {
      return {
        error: {
          code: "INVALID_REQUEST" as const,
          message: "Multiplayer client is not ready.",
        },
        ok: false as const,
      };
    }
    setError(null);
    const result = await activeClient.joinRoom(roomId);
    if (!result.ok) {
      setError(result.error.message);
    } else {
      setStatus(result.room ? "joined" : "connected");
      const activeRunId = result.room?.gameState?.runId ?? null;
      if (
        result.room?.gameState?.phase === "playing" &&
        activeRunId !== null &&
        activeClient.getState().roomState?.runId !== activeRunId
      ) {
        const syncAck = await activeClient.requestSync();
        if (!syncAck.ok) {
          setError(syncAck.error.message);
        }
      }
    }
    return result;
  }, []);

  const leaveRoom = useCallback(async () => {
    const activeClient = clientRef.current;
    if (!activeClient) {
      return {
        error: {
          code: "INVALID_REQUEST" as const,
          message: "Multiplayer client is not ready.",
        },
        ok: false as const,
      };
    }
    setError(null);
    const result = await activeClient.leaveRoom();
    if (!result.ok) {
      setError(result.error.message);
    }
    lastRunIdRef.current = null;
    lastSnapshotRef.current = null;
    syncRefsAndMaybeUi(activeClient.getState(), null, true);
    setStatus(isConnectedRef.current ? "connected" : "connecting");
    return result;
  }, [syncRefsAndMaybeUi]);

  const startRun = useCallback(
    async (runOptions?: {
      allowLabMutations?: boolean;
      initialZone?: WanderersCoopZone;
      mode?: WanderersRunMode;
      seed?: number;
    }) => {
      const activeClient = clientRef.current;
      if (!activeClient) {
        return createUnavailableAck(
          "NOT_A_MEMBER",
          "Multiplayer client is not ready.",
        );
      }
      setError(null);
      const ack = await activeClient.startRun(runOptions);
      if (!ack.ok) {
        setError(ack.error.message);
      }
      return ack;
    },
    [],
  );

  const requestSync = useCallback(async () => {
    const activeClient = clientRef.current;
    if (!activeClient) {
      return createUnavailableAck(
        "NOT_A_MEMBER",
        "Multiplayer client is not ready.",
      );
    }
    setError(null);
    const ack = await activeClient.requestSync();
    if (!ack.ok) {
      setError(ack.error.message);
    }
    return ack;
  }, []);

  const submitMove = useCallback(
    async (moveInput: WanderersPoint, walkSlow = false) => {
      const activeClient = clientRef.current;
      if (!activeClient) {
        return createUnavailableAck(
          "NOT_A_MEMBER",
          "Multiplayer client is not ready.",
        );
      }
      return activeClient.submitMove(moveInput, walkSlow);
    },
    [],
  );

  const submitAim = useCallback(async (aim: WanderersPoint) => {
    const activeClient = clientRef.current;
    if (!activeClient) {
      return createUnavailableAck(
        "NOT_A_MEMBER",
        "Multiplayer client is not ready.",
      );
    }
    return activeClient.submitAim(aim);
  }, []);

  const submitDodge = useCallback(async (aim: WanderersPoint) => {
    const activeClient = clientRef.current;
    if (!activeClient) {
      return createUnavailableAck(
        "NOT_A_MEMBER",
        "Multiplayer client is not ready.",
      );
    }
    return activeClient.submitDodge(aim);
  }, []);

  const submitCastSlot = useCallback(
    async (
      slot: 0 | 1 | 2 | "basic-melee" | "basic-ranged" | "ink-nova",
      aim: WanderersPoint,
      inputPhase: "hold" | "press" | "recast" | "release" = "press",
      chargeRatio?: number,
    ) => {
      const activeClient = clientRef.current;
      if (!activeClient) {
        return createUnavailableAck(
          "NOT_A_MEMBER",
          "Multiplayer client is not ready.",
        );
      }
      return activeClient.submitCastSlot(slot, aim, inputPhase, chargeRatio);
    },
    [],
  );

  const submitReviveStep = useCallback(async (dtSeconds: number) => {
    const activeClient = clientRef.current;
    if (!activeClient) {
      return createUnavailableAck(
        "NOT_A_MEMBER",
        "Multiplayer client is not ready.",
      );
    }
    return activeClient.submitReviveStep(dtSeconds);
  }, []);

  const submitAdminAction = useCallback(
    async (action: WanderersAdminActionPayload["action"]) => {
      const activeClient = clientRef.current;
      if (!activeClient) {
        return createUnavailableAck(
          "NOT_A_MEMBER",
          "Multiplayer client is not ready.",
        );
      }
      const ack = await activeClient.submitAdminAction(action);
      if (!ack.ok) {
        setError(ack.error.message);
      }
      return ack;
    },
    [],
  );

  const submitTestCast = useCallback(
    async (recipe: PowerRecipe, aim: WanderersPoint, chargeRatio?: number) => {
      const activeClient = clientRef.current;
      if (!activeClient) {
        return createUnavailableAck(
          "NOT_A_MEMBER",
          "Multiplayer client is not ready.",
        );
      }
      return activeClient.submitTestCast(recipe, aim, chargeRatio);
    },
    [],
  );

  const canSendCoopFrame = useCallback(
    () => clientRef.current?.canSendCoopFrame() ?? false,
    [],
  );

  const syncCoopFrame = useCallback(
    async (input: {
      events?: WanderersCoopSyncPayload["events"];
      player: WanderersCoopSyncPayload["player"];
      world?: WanderersCoopSyncPayload["world"];
      zone?: WanderersCoopSyncPayload["zone"];
    }) => {
      const activeClient = clientRef.current;
      if (!activeClient) {
        return createUnavailableAck(
          "NOT_A_MEMBER",
          "Multiplayer client is not ready.",
        );
      }
      return activeClient.syncCoopFrame(input);
    },
    [],
  );

  const stepInterpolation = useCallback((dtSeconds: number) => {
    const activeClient = clientRef.current;
    if (!activeClient) {
      return clientWorldRef.current;
    }
    const nextState = activeClient.stepInterpolation(dtSeconds);
    const activeRoom = activeClient.getRoom();
    const nextTeammates = activeRoom
      ? toCoopPartyMembersFromServer(
          activeRoom.players,
          nextState,
          optionsRef.current.player.id,
        )
      : [];
    const hasLiving = nextTeammates.some((member) => member.status === "alive");

    clientWorldRef.current = nextState;
    remoteActorsRef.current = nextState.remoteActors;
    teammatesRef.current = nextTeammates;
    hasLivingTeammatesRef.current = hasLiving;

    const targets = optionsRef.current.targets;
    if (targets?.clientWorldRef && targets.clientWorldRef !== clientWorldRef) {
      targets.clientWorldRef.current = nextState;
    }
    if (
      targets?.remoteActorsRef &&
      targets.remoteActorsRef !== remoteActorsRef
    ) {
      targets.remoteActorsRef.current = nextState.remoteActors;
    }
    if (targets?.teammatesRef && targets.teammatesRef !== teammatesRef) {
      targets.teammatesRef.current = nextTeammates;
    }
    if (
      targets?.hasLivingTeammatesRef &&
      targets.hasLivingTeammatesRef !== hasLivingTeammatesRef
    ) {
      targets.hasLivingTeammatesRef.current = hasLiving;
    }
    return nextState;
  }, []);

  const isOnlineRoom = ui.serverRoom !== null;
  const isHost = ui.serverRoom?.hostPlayerId === player.id;
  const allowLabMutationsFlag = ui.serverState?.allowLabMutations;
  const labPolicy = useMemo(
    () =>
      getOnlineLabIsolationPolicy(
        allowLabMutationsFlag === undefined
          ? null
          : { allowLabMutations: allowLabMutationsFlag },
        isOnlineRoom,
      ),
    [allowLabMutationsFlag, isOnlineRoom],
  );

  return useMemo(
    () => ({
      canApplyLabMutation: labPolicy.allowAdminMutations,
      canSendCoopFrame,
      client,
      clientWorldRef,
      createRoom,
      error,
      hasLivingTeammatesRef,
      isHost,
      isOnlineRoom,
      joinRoom,
      labPolicy,
      leaveRoom,
      localActor: ui.localActor,
      needsSync: ui.needsSync,
      remoteActorsRef,
      requestSync,
      room: ui.room,
      serverRoom: ui.serverRoom,
      serverState: ui.serverState,
      serverStateRef,
      startRun,
      status,
      stepInterpolation,
      submitAdminAction,
      submitAim,
      submitCastSlot,
      submitDodge,
      submitMove,
      submitReviveStep,
      submitTestCast,
      syncCoopFrame,
      teammates: ui.teammates,
      teammatesRef,
    }),
    [
      canSendCoopFrame,
      client,
      createRoom,
      error,
      isHost,
      isOnlineRoom,
      joinRoom,
      labPolicy,
      leaveRoom,
      requestSync,
      startRun,
      status,
      stepInterpolation,
      submitAdminAction,
      submitAim,
      submitCastSlot,
      submitDodge,
      submitMove,
      submitReviveStep,
      submitTestCast,
      syncCoopFrame,
      ui.localActor,
      ui.needsSync,
      ui.room,
      ui.serverRoom,
      ui.serverState,
      ui.teammates,
    ],
  );
}
