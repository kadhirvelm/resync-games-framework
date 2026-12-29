import type {
  WanderersActorSummary,
  WanderersCombatCommand,
  WanderersCompactSnapshot,
  WanderersDeltaFrame,
  WanderersDomainEvent,
  WanderersEnemySummary,
  WanderersPoint,
  WanderersServerRoomState,
} from "@resync-game-framework/api";
import type { AffinityPath } from "../data/regionContent";
import type { GridPoint } from "./wandererSimulation";

/** Maximum simultaneous players supported in a co-op party (Sephiria / Shape of Dreams). */
export const MAX_COOP_PLAYERS = 4;

/** Distance in world units a living teammate must stand within to channel a revive. */
export const REVIVE_RADIUS = 1.9;

/** Seconds required for a single living teammate to resurrect a downed ally. */
export const REVIVE_DURATION_SECONDS = 2.6;

/** Fraction of max HP restored when a downed teammate is resurrected. */
export const REVIVE_RESTORE_HP_RATIO = 0.6;

/** Distinct sketchbook palette assigned to player seats 1–4. */
export const COOP_PLAYER_COLORS = [
  "#2563eb",
  "#16a34a",
  "#d97706",
  "#9333ea",
] as const;

/** High-level lifecycle of a co-op room. */
export type CoopRoomPhase = "lobby" | "playing" | "victory" | "wiped";

/** Life status of an individual party member. */
export type CoopMemberLifeStatus = "alive" | "downed";

/** JSON-safe synchronized snapshot for one party member (< 250 bytes). */
export interface CoopPartyMember {
  /** Base sprite multiplier before temporary movement effects. */
  characterScale?: number;
  activity?: "dodging" | "idle" | "walking";
  affinityPath: AffinityPath | null;
  /** True briefly after a remote cast arrives so the teammate plays a lunge pose. */
  attacking?: boolean;
  color: string;
  evolutionFormId?: string | null;
  evolutionTier?: 0 | 1 | 2 | 3;
  facing: -1 | 1;
  health: number;
  /** True briefly after a remote HP drop so the teammate flashes red locally. */
  hurtFlash?: boolean;
  id: string;
  level: number;
  maxHealth: number;
  name: string;
  position: GridPoint;
  ready: boolean;
  reviveProgress: number;
  status: CoopMemberLifeStatus;
}

/** Compact JSON-safe room state stored in `useMultiplayerRoom` (< 4 KiB). */
export interface WanderersCoopState {
  defeatedEnemyIds: string[];
  members: Record<string, CoopPartyMember>;
  phase: CoopRoomPhase;
  runNonce: number;
}

/**
 * Returns a deterministic player accent color for a seat index (`0..3`).
 * @param seatIndex - Zero-based player index
 * @returns Hex color string
 */
export function getCoopPlayerColor(seatIndex: number): string {
  return (
    COOP_PLAYER_COLORS[Math.abs(seatIndex) % COOP_PLAYER_COLORS.length] ??
    COOP_PLAYER_COLORS[0]
  );
}

/** Complete co-op difficulty scaling profile for a 1–4 player party. */
export interface CoopScalingProfile {
  bossDamageMultiplier: number;
  bossHealthMultiplier: number;
  /** Fraction of additional normal (non-Alpha, non-boss) mobs to spawn (`0..1`). */
  extraNormalMobRatio: number;
  mobDamageMultiplier: number;
  mobHealthMultiplier: number;
  /** XP multiplier on normal mobs so extra co-op packs keep the Lv. 10/20/30 curve on pace. */
  normalMobXpMultiplier: number;
  partySize: number;
}

/**
 * Returns the full co-op scaling profile for 1–4 player parties:
 * - Bosses scale strongly in HP (`1× / 1.75× / 2.45× / 3.15×`) and modestly in damage.
 * - Normal mobs gain extra pack members (`+35% / +65% / +100%`) plus slightly higher HP & damage,
 *   with XP per normal mob normalized so parties still hit Lv. 10 / 20 / 30 on schedule.
 * @param partySize - Number of active players (`1..4`)
 * @returns Full co-op scaling profile
 */
export function getCoopScalingProfile(partySize: number): CoopScalingProfile {
  const clamped = Math.min(
    MAX_COOP_PLAYERS,
    Math.max(1, Math.floor(partySize)),
  );
  if (clamped === 1) {
    return {
      bossDamageMultiplier: 1,
      bossHealthMultiplier: 1,
      extraNormalMobRatio: 0,
      mobDamageMultiplier: 1,
      mobHealthMultiplier: 1,
      normalMobXpMultiplier: 1,
      partySize: 1,
    };
  }
  if (clamped === 2) {
    return {
      bossDamageMultiplier: 1.08,
      bossHealthMultiplier: 1.75,
      extraNormalMobRatio: 0.35,
      mobDamageMultiplier: 1.1,
      mobHealthMultiplier: 1.3,
      normalMobXpMultiplier: 1 / 1.35,
      partySize: 2,
    };
  }
  if (clamped === 3) {
    return {
      bossDamageMultiplier: 1.15,
      bossHealthMultiplier: 2.45,
      extraNormalMobRatio: 0.65,
      mobDamageMultiplier: 1.18,
      mobHealthMultiplier: 1.55,
      normalMobXpMultiplier: 1 / 1.65,
      partySize: 3,
    };
  }
  return {
    bossDamageMultiplier: 1.22,
    bossHealthMultiplier: 3.15,
    extraNormalMobRatio: 1,
    mobDamageMultiplier: 1.25,
    mobHealthMultiplier: 1.8,
    normalMobXpMultiplier: 0.5,
    partySize: 4,
  };
}

/**
 * Scales boss health smoothly for 1–4 player parties.
 * @param partySize - Number of active players (`1..4`)
 * @returns Boss max HP multiplier
 */
export function getCoopEnemyHealthMultiplier(partySize: number): number {
  return getCoopScalingProfile(partySize).bossHealthMultiplier;
}

/**
 * Creates a fresh `WanderersCoopState` seeded with the host player in the lobby.
 * @param hostId - Stable player identifier for the host
 * @param hostName - Display name for the host
 * @returns Initialized JSON-safe co-op room state
 */
export function createInitialCoopState(
  hostId: string,
  hostName: string,
): WanderersCoopState {
  return {
    defeatedEnemyIds: [],
    members: {
      [hostId]: {
        affinityPath: null,
        color: getCoopPlayerColor(0),
        facing: 1,
        health: 100,
        id: hostId,
        level: 1,
        maxHealth: 100,
        name: hostName,
        position: { x: 0, y: 0 },
        ready: true,
        reviveProgress: 0,
        status: "alive",
      },
    },
    phase: "lobby",
    runNonce: 1,
  };
}

/**
 * Inserts or updates a member snapshot inside `WanderersCoopState`.
 * @param state - Current co-op room state
 * @param member - Member snapshot to upsert
 * @returns Next co-op state
 */
export function upsertCoopMember(
  state: WanderersCoopState,
  member: CoopPartyMember,
): WanderersCoopState {
  return {
    ...state,
    members: {
      ...state.members,
      [member.id]: member,
    },
  };
}

/**
 * Returns `true` only when every active party member is downed (party wipe).
 * @param members - Collection of party members
 * @returns Whether the entire squad has fallen
 */
export function isPartyWiped(members: readonly CoopPartyMember[]): boolean {
  if (members.length === 0) return false;
  return members.every((member) => member.status === "downed");
}

/**
 * Advances resurrection channeling for all downed party members:
 * - Living teammates standing within `REVIVE_RADIUS` fill `reviveProgress`
 *   (additional helpers add +50% speed each).
 * - Reaching `reviveProgress >= 1` resurrects the member with `REVIVE_RESTORE_HP_RATIO` HP.
 * - If no living teammate is nearby, progress decays gently so interrupted revives aren't free.
 * @param members - Current party member map
 * @param dtSeconds - Elapsed time step in seconds
 * @returns Updated member map and IDs of any teammates resurrected on this tick
 */
export function stepPartyRevives(
  members: Record<string, CoopPartyMember>,
  dtSeconds: number,
): {
  members: Record<string, CoopPartyMember>;
  revivedIds: string[];
} {
  const dt = Math.max(0, dtSeconds);
  const all = Object.values(members);
  const living = all.filter((m) => m.status === "alive");
  const nextMembers: Record<string, CoopPartyMember> = { ...members };
  const revivedIds: string[] = [];

  for (const member of all) {
    if (member.status !== "downed") continue;

    let helpers = 0;
    for (const ally of living) {
      if (ally.id === member.id) continue;
      const dist = Math.hypot(
        ally.position.x - member.position.x,
        ally.position.y - member.position.y,
      );
      if (dist <= REVIVE_RADIUS) {
        helpers += 1;
      }
    }

    if (helpers > 0) {
      const speedMult = 1 + (helpers - 1) * 0.5;
      const nextProgress = Math.min(
        1,
        member.reviveProgress + (dt * speedMult) / REVIVE_DURATION_SECONDS,
      );
      if (nextProgress >= 1) {
        const restoredHp = Math.max(
          1,
          Math.round(member.maxHealth * REVIVE_RESTORE_HP_RATIO),
        );
        nextMembers[member.id] = {
          ...member,
          health: restoredHp,
          reviveProgress: 0,
          status: "alive",
        };
        revivedIds.push(member.id);
      } else {
        nextMembers[member.id] = {
          ...member,
          reviveProgress: Number(nextProgress.toFixed(3)),
        };
      }
    } else if (member.reviveProgress > 0) {
      nextMembers[member.id] = {
        ...member,
        reviveProgress: Math.max(
          0,
          Number((member.reviveProgress - dt * 0.25).toFixed(3)),
        ),
      };
    }
  }

  return { members: nextMembers, revivedIds };
}

/**
 * Computes how much revive progress the local player contributes toward a
 * specific downed teammate on this frame.
 * @param localPos - Local living player position
 * @param downedMember - Downed teammate snapshot
 * @returns True if local player is inside the revive circle
 */
export function isWithinReviveCircle(
  localPos: GridPoint,
  downedMember: CoopPartyMember,
): boolean {
  if (downedMember.status !== "downed") return false;
  return (
    Math.hypot(
      localPos.x - downedMember.position.x,
      localPos.y - downedMember.position.y,
    ) <= REVIVE_RADIUS
  );
}

// ============================================================================
// Authoritative Multiplayer Reconciliation, Prediction & Isolation (D5)
// ============================================================================

/** World-space bounds matching the backend authoritative arena (+X right, +Y up). */
export const WANDERERS_NET_ARENA_BOUNDS = {
  maxX: 24,
  maxY: 18,
  minX: -24,
  minY: -18,
} as const;

/** Movement speed used by backend `handleMoveCommand` (world units/sec). */
export const WANDERERS_NET_PLAYER_MOVE_SPEED = 7.5;

/** Slow-walk multiplier used by backend `handleMoveCommand`. */
export const WANDERERS_NET_WALK_SLOW_FACTOR = 0.45;

/** Fixed tick duration used by backend `wanderers-combat.engine.ts` (20 Hz). */
export const WANDERERS_NET_FIXED_TICK_SECONDS = 0.05;

/** Maximum buffered unacknowledged local movement inputs before oldest drop. */
export const WANDERERS_NET_MAX_PENDING_INPUTS = 120;

/** Maximum retained domain events in the client event ring buffer. */
export const WANDERERS_NET_MAX_RETAINED_EVENTS = 256;

/** Distance threshold above which remote actors snap instead of interpolating. */
export const WANDERERS_NET_SNAP_DISTANCE_THRESHOLD = 4.0;

/** Maximum JSON snapshot byte budget enforced by the shared room framework. */
export const WANDERERS_NET_MAX_SNAPSHOT_BYTES = 64 * 1024;

/** Maximum retained defeated enemy IDs matching backend snapshot compaction. */
export const WANDERERS_NET_MAX_DEFEATED_ENEMY_IDS = 512;

/** Default remote actor interpolation window in seconds (~2 server ticks). */
const DEFAULT_INTERPOLATION_DURATION_SECONDS =
  WANDERERS_NET_FIXED_TICK_SECONDS * 2;

const MOVE_INPUT_EPSILON = 0.0001;

/** Power Lab isolation policy evaluated for solo vs. online rooms. */
export interface OnlineLabPolicyState {
  /** Whether arbitrary lab/admin mutations are allowed in the current context. */
  allowAdminMutations: boolean;
  /** Whether opening Power Lab may grant local invulnerability (solo only). */
  grantsInvulnerability: boolean;
  /** True when the player is connected to an online multiplayer room. */
  isOnlineRoom: boolean;
  /** Whether opening Power Lab may pause simulation (solo only). */
  pausesParty: boolean;
  /** Preview study results are never published to an online room. */
  publishesPreviewResults: false;
}

/** One unacknowledged local movement intent held for server reconciliation. */
export interface PendingMovementInput {
  clientTick: number;
  moveInput: WanderersPoint;
  seq: number;
  walkSlow: boolean;
}

/** Interpolated visual/network state for a remote party member. */
export interface RemoteActorInterpolatedState {
  actorId: string;
  downedReviveProgress: number;
  durationSeconds: number;
  elapsedSeconds: number;
  facing: -1 | 1;
  health: number;
  maxHealth: number;
  previousPosition: WanderersPoint;
  renderPosition: WanderersPoint;
  status: "alive" | "downed";
  targetPosition: WanderersPoint;
}

/** Outcome classification for incoming authoritative snapshots and deltas. */
export type ReconciliationApplyStatus =
  | "applied"
  | "rejected-duplicate"
  | "rejected-invalid"
  | "rejected-out-of-order"
  | "rejected-stale-run"
  | "rejected-stale-tick"
  | "rejected-superseded";

/** Result returned when reconciling a `WanderersCompactSnapshot` or `WanderersDeltaFrame`. */
export interface ReconciliationApplyResult {
  accepted: boolean;
  acknowledgedSeq: number;
  events: WanderersDomainEvent[];
  needsSync: boolean;
  predictionErrorDistance: number;
  reason?: string;
  replayedCount: number;
  status: ReconciliationApplyStatus;
}

/** Pure client-side authoritative networking state for one Wanderers player. */
export interface WanderersClientWorldState {
  lastAcceptedRunId: string | null;
  lastDeltaSeq: number;
  lastSnapshotSeq: number;
  localPlayerId: string;
  needsSync: boolean;
  pendingInputs: PendingMovementInput[];
  predictedLocalFacing: -1 | 1;
  predictedLocalPosition: WanderersPoint;
  recentEvents: WanderersDomainEvent[];
  remoteActors: Record<string, RemoteActorInterpolatedState>;
  roomState: WanderersServerRoomState | null;
}

/** Optional controls for `reconcileSnapshot`. */
export interface ReconcileSnapshotOptions {
  /** Allow applying a same-seq/same-tick snapshot returned by explicit `requestSync`. */
  forceRecovery?: boolean;
}

/**
 * Returns whether arbitrary Power Lab/admin mutations may be applied.
 * Solo play (`isOnlineRoom === false`) always allows mutations.
 * Online rooms block arbitrary admin mutations unless `roomState?.allowLabMutations === true`.
 * @param roomState - Current authoritative room state, if any
 * @param isOnlineRoom - Whether the player is inside an online multiplayer room
 * @returns `true` if mutations are permitted
 */
export function canApplyOnlineLabMutation(
  roomState:
    | Pick<WanderersServerRoomState, "allowLabMutations">
    | null
    | undefined,
  isOnlineRoom: boolean,
): boolean {
  if (!isOnlineRoom) return true;
  return roomState?.allowLabMutations === true;
}

/**
 * Computes the complete Power Lab isolation policy for solo vs. online rooms.
 * Opening Power Lab in an online room never pauses the party, never grants
 * invulnerability, and never publishes preview results.
 * @param roomState - Current authoritative room state, if any
 * @param isOnlineRoom - Whether the player is inside an online multiplayer room
 * @returns Frozen isolation policy flags
 */
export function getOnlineLabIsolationPolicy(
  roomState:
    | Pick<WanderersServerRoomState, "allowLabMutations">
    | null
    | undefined,
  isOnlineRoom: boolean,
): OnlineLabPolicyState {
  return {
    allowAdminMutations: canApplyOnlineLabMutation(roomState, isOnlineRoom),
    grantsInvulnerability: !isOnlineRoom,
    isOnlineRoom,
    pausesParty: !isOnlineRoom,
    publishesPreviewResults: false,
  };
}

/**
 * Checks whether the local player is allowed to issue or predict gameplay inputs.
 * Prevents downed players and inactive phases from acting or self-reviving locally.
 * @param actor - Authoritative summary for the local player
 * @param phase - Current authoritative room phase
 * @returns `true` only when the room is playing and the player is alive with HP > 0
 */
export function canLocalActorAct(
  actor: Pick<WanderersActorSummary, "health" | "status"> | null | undefined,
  phase: WanderersServerRoomState["phase"] | null | undefined,
): boolean {
  if (!actor || phase !== "playing") return false;
  return actor.status === "alive" && actor.health > 0;
}

/**
 * Detects a stale snapshot or delta attempting to resurrect a downed local actor.
 * @param currentActor - Current client-held summary for the local actor
 * @param incomingActor - Incoming summary from the network
 * @param currentTick - Last applied authoritative tick
 * @param incomingTick - Incoming frame tick
 * @returns `true` when the transition would represent a stale self-revive
 */
export function isStaleSelfReviveAttempt(
  currentActor:
    | Pick<WanderersActorSummary, "lastProcessedSeq" | "status">
    | null
    | undefined,
  incomingActor: Pick<WanderersActorSummary, "lastProcessedSeq" | "status">,
  currentTick: number,
  incomingTick: number,
): boolean {
  if (currentActor?.status !== "downed") return false;
  if (incomingActor.status !== "alive") return false;
  if (incomingTick < currentTick) return true;
  return incomingActor.lastProcessedSeq < currentActor.lastProcessedSeq;
}

/**
 * Creates a fresh client networking state, optionally seeded with an initial snapshot.
 * @param localPlayerId - Stable player identifier for the local client
 * @param initialSnapshot - Optional initial authoritative recovery snapshot
 * @returns Initialized client world state
 */
export function createWanderersClientWorldState(
  localPlayerId: string,
  initialSnapshot?: WanderersCompactSnapshot | null,
): WanderersClientWorldState {
  const base: WanderersClientWorldState = {
    lastAcceptedRunId: null,
    lastDeltaSeq: 0,
    lastSnapshotSeq: 0,
    localPlayerId,
    needsSync: false,
    pendingInputs: [],
    predictedLocalFacing: 1,
    predictedLocalPosition: { x: 0, y: 0 },
    recentEvents: [],
    remoteActors: {},
    roomState: null,
  };
  if (initialSnapshot) {
    return reconcileSnapshot(base, initialSnapshot).state;
  }
  return base;
}

/**
 * Advances one predicted movement step using the exact same clamping and math
 * as backend `handleMoveCommand` in `wanderers-combat.engine.ts`.
 * @param position - Starting world-space position
 * @param moveInput - Directional input vector
 * @param walkSlow - Whether slow-walk modifier is held
 * @param dtSeconds - Step duration (defaults to fixed 20 Hz server tick)
 * @returns Next clamped position and optional updated facing direction
 */
export function stepPredictedMovePosition(
  position: WanderersPoint,
  moveInput: WanderersPoint,
  walkSlow: boolean,
  dtSeconds = WANDERERS_NET_FIXED_TICK_SECONDS,
): { facing: -1 | 1 | null; position: WanderersPoint } {
  if (!isFiniteNetPoint(moveInput) || !isFiniteNetPoint(position)) {
    return { facing: null, position: clampNetPoint(position) };
  }
  const len = Math.hypot(moveInput.x, moveInput.y);
  if (len <= MOVE_INPUT_EPSILON) {
    return { facing: null, position: clampNetPoint(position) };
  }
  const scale = Math.min(1, len);
  const nx = moveInput.x / len;
  const ny = moveInput.y / len;
  const speed =
    WANDERERS_NET_PLAYER_MOVE_SPEED *
    (walkSlow ? WANDERERS_NET_WALK_SLOW_FACTOR : 1);
  const dt = Number.isFinite(dtSeconds) && dtSeconds > 0 ? dtSeconds : 0;
  return {
    facing: nx < 0 ? -1 : 1,
    position: clampNetPoint({
      x: position.x + nx * scale * speed * dt,
      y: position.y + ny * scale * speed * dt,
    }),
  };
}

/**
 * Predicts a local movement command immediately and queues it for server
 * reconciliation. Refuses to queue or predict when the local player is downed,
 * the room is not in `playing` phase, or `seq` is invalid/non-monotonic.
 * @param state - Current client networking state
 * @param command - Sequenced movement command (`moveInput` variant)
 * @returns Updated client state and whether prediction was accepted
 */
export function predictLocalMovement(
  state: WanderersClientWorldState,
  command: Extract<WanderersCombatCommand, { moveInput: WanderersPoint }>,
): { accepted: boolean; reason?: string; state: WanderersClientWorldState } {
  if (
    !Number.isInteger(command.seq) ||
    command.seq < 1 ||
    !isFiniteNetPoint(command.moveInput)
  ) {
    return {
      accepted: false,
      reason: "invalid-movement-command",
      state,
    };
  }
  const localActor = state.roomState?.members[state.localPlayerId];
  if (state.roomState && !canLocalActorAct(localActor, state.roomState.phase)) {
    return {
      accepted: false,
      reason:
        localActor?.status === "downed" ? "actor-downed" : "run-not-playing",
      state,
    };
  }
  const lastPendingSeq =
    state.pendingInputs[state.pendingInputs.length - 1]?.seq ?? 0;
  const lastAckedSeq = localActor?.lastProcessedSeq ?? 0;
  if (command.seq <= lastPendingSeq || command.seq <= lastAckedSeq) {
    return {
      accepted: false,
      reason: "non-monotonic-seq",
      state,
    };
  }

  const stepped = stepPredictedMovePosition(
    state.predictedLocalPosition,
    command.moveInput,
    command.walkSlow === true,
  );
  const nextPending: PendingMovementInput[] = [
    ...state.pendingInputs,
    {
      clientTick: command.clientTick,
      moveInput: { x: command.moveInput.x, y: command.moveInput.y },
      seq: command.seq,
      walkSlow: command.walkSlow === true,
    },
  ];
  const boundedPending =
    nextPending.length > WANDERERS_NET_MAX_PENDING_INPUTS
      ? nextPending.slice(-WANDERERS_NET_MAX_PENDING_INPUTS)
      : nextPending;

  return {
    accepted: true,
    state: {
      ...state,
      pendingInputs: boundedPending,
      predictedLocalFacing: stepped.facing ?? state.predictedLocalFacing,
      predictedLocalPosition: stepped.position,
    },
  };
}

/**
 * Strictly validates and reconciles a full `WanderersCompactSnapshot`.
 * Rejects stale `runId`/`runNonce`, out-of-order `seq`, and duplicate frames.
 * Drops acknowledged local inputs, replays remaining unacknowledged inputs,
 * updates remote actor interpolation targets, and evicts departed actors.
 * @param state - Current client networking state
 * @param snapshot - Incoming compact snapshot from server
 * @param options - Optional recovery controls
 * @returns Updated client state and reconciliation metadata
 */
export function reconcileSnapshot(
  state: WanderersClientWorldState,
  snapshot: WanderersCompactSnapshot,
  options?: ReconcileSnapshotOptions,
): { result: ReconciliationApplyResult; state: WanderersClientWorldState } {
  if (!isValidSnapshot(snapshot)) {
    return {
      result: rejectedResult("rejected-invalid", "Malformed snapshot payload."),
      state,
    };
  }

  const incoming = snapshot.roomState;
  const current = state.roomState;
  const isNewRun =
    current !== null &&
    incoming.runId !== current.runId &&
    incoming.runNonce > current.runNonce;
  // Entering the Tower advances neither `seq` nor `tick`, so without this the
  // transition snapshot would be discarded as a duplicate.
  const entersTower = current?.zone === "home" && incoming.zone === "wilds";

  if (current !== null && !isNewRun) {
    if (incoming.runNonce < current.runNonce) {
      return {
        result: rejectedResult(
          "rejected-stale-run",
          "Snapshot belongs to an older runNonce.",
        ),
        state,
      };
    }
    if (incoming.runId !== current.runId) {
      return {
        result: rejectedResult(
          "rejected-stale-run",
          "Snapshot runId does not match the active run.",
        ),
        state,
      };
    }
    if (current.zone === "wilds" && incoming.zone === "home") {
      return {
        result: rejectedResult(
          "rejected-out-of-order",
          "Snapshot predates the party entering the Tower.",
        ),
        state,
      };
    }
    if (snapshot.seq < state.lastSnapshotSeq) {
      return {
        result: rejectedResult(
          "rejected-out-of-order",
          "Snapshot seq is older than the last applied snapshot.",
        ),
        state,
      };
    }
    if (incoming.tick < current.tick) {
      return {
        result: rejectedResult(
          "rejected-stale-tick",
          "Snapshot tick is older than the current room tick.",
        ),
        state,
      };
    }
    if (
      snapshot.seq < state.lastDeltaSeq &&
      incoming.tick <= current.tick &&
      !options?.forceRecovery
    ) {
      return {
        result: rejectedResult(
          "rejected-out-of-order",
          "Snapshot was superseded by a newer applied delta.",
        ),
        state,
      };
    }
    if (
      snapshot.seq === state.lastSnapshotSeq &&
      incoming.tick === current.tick &&
      !entersTower &&
      !options?.forceRecovery
    ) {
      return {
        result: rejectedResult(
          "rejected-duplicate",
          "Duplicate snapshot ignored.",
        ),
        state,
      };
    }
  }

  const clonedRoom = cloneRoomState(incoming);
  const currentLocal = current?.members[state.localPlayerId];
  const incomingLocal = clonedRoom.members[state.localPlayerId];

  // Guard against stale snapshot attempting to self-revive a downed local player.
  if (
    !isNewRun &&
    current &&
    incomingLocal &&
    isStaleSelfReviveAttempt(
      currentLocal,
      incomingLocal,
      current.tick,
      clonedRoom.tick,
    )
  ) {
    clonedRoom.members[state.localPlayerId] = {
      ...incomingLocal,
      health: 0,
      status: "downed",
    };
  }

  const priorPending = isNewRun ? [] : state.pendingInputs;
  const reconciledLocal = reconcileLocalPrediction(
    state.predictedLocalPosition,
    state.predictedLocalFacing,
    clonedRoom.members[state.localPlayerId],
    clonedRoom.phase,
    priorPending,
  );

  const remoteActors = syncRemoteActorsFromMembers(
    isNewRun ? {} : state.remoteActors,
    clonedRoom.members,
    state.localPlayerId,
    true,
  );

  const nextState: WanderersClientWorldState = {
    lastAcceptedRunId: clonedRoom.runId,
    lastDeltaSeq: isNewRun
      ? 0
      : Math.max(state.lastDeltaSeq, Math.max(0, snapshot.seq - 1)),
    lastSnapshotSeq: snapshot.seq,
    localPlayerId: state.localPlayerId,
    needsSync: false,
    pendingInputs: reconciledLocal.pendingInputs,
    predictedLocalFacing: reconciledLocal.facing,
    predictedLocalPosition: reconciledLocal.position,
    recentEvents: isNewRun ? [] : state.recentEvents,
    remoteActors,
    roomState: clonedRoom,
  };

  return {
    result: {
      accepted: true,
      acknowledgedSeq: reconciledLocal.acknowledgedSeq,
      events: [],
      needsSync: false,
      predictionErrorDistance: reconciledLocal.predictionErrorDistance,
      replayedCount: reconciledLocal.replayedCount,
      status: "applied",
    },
    state: nextState,
  };
}

/**
 * Strictly validates and reconciles an incremental `WanderersDeltaFrame`.
 * Rejects stale `runId`, duplicate/out-of-order `seq`, superseded deltas, and
 * stale ticks. Guards downed local actors against stale self-revive deltas,
 * reconciles local prediction, and updates remote actor interpolation targets.
 * @param state - Current client networking state
 * @param delta - Incoming delta frame from server
 * @returns Updated client state and reconciliation metadata
 */
export function reconcileDelta(
  state: WanderersClientWorldState,
  delta: WanderersDeltaFrame,
): { result: ReconciliationApplyResult; state: WanderersClientWorldState } {
  if (!isValidDelta(delta)) {
    return {
      result: rejectedResult("rejected-invalid", "Malformed delta payload."),
      state,
    };
  }
  const current = state.roomState;
  if (!current?.runId) {
    return {
      result: rejectedResult(
        "rejected-stale-run",
        "No active run snapshot loaded yet; request sync first.",
      ),
      state: { ...state, needsSync: true },
    };
  }
  if (delta.runId !== current.runId) {
    return {
      result: rejectedResult(
        "rejected-stale-run",
        "Delta runId does not match the active run.",
      ),
      state,
    };
  }
  if (state.lastSnapshotSeq > 0 && delta.seq < state.lastSnapshotSeq) {
    return {
      result: rejectedResult(
        "rejected-superseded",
        "Delta seq precedes the last applied recovery snapshot.",
      ),
      state,
    };
  }
  if (delta.seq <= state.lastDeltaSeq) {
    return {
      result: rejectedResult(
        "rejected-duplicate",
        "Delta seq is duplicate or out of order.",
      ),
      state,
    };
  }
  if (delta.tick < current.tick) {
    return {
      result: rejectedResult(
        "rejected-stale-tick",
        "Delta tick is older than the current room tick.",
      ),
      state,
    };
  }

  const hasSeqGap =
    state.lastDeltaSeq > 0 && delta.seq > state.lastDeltaSeq + 1;
  const nextMembers: Record<string, WanderersActorSummary> = {
    ...current.members,
  };

  for (const incomingActor of delta.changedActors) {
    const existing = nextMembers[incomingActor.id];
    const hasAuthoritativeReviveEvent = delta.events.some(
      (event) =>
        event.kind === "actor-revived" && event.targetId === incomingActor.id,
    );
    const blockedDownedRevive =
      existing?.status === "downed" &&
      incomingActor.status === "alive" &&
      !hasAuthoritativeReviveEvent &&
      (isStaleSelfReviveAttempt(
        existing,
        incomingActor,
        current.tick,
        delta.tick,
      ) ||
        delta.tick === current.tick);

    if (blockedDownedRevive && existing) {
      nextMembers[incomingActor.id] = {
        ...existing,
        lastProcessedSeq: Math.max(
          existing.lastProcessedSeq,
          incomingActor.lastProcessedSeq,
        ),
      };
      continue;
    }

    nextMembers[incomingActor.id] = {
      ...incomingActor,
      position: { x: incomingActor.position.x, y: incomingActor.position.y },
    };
  }

  const removedSet = new Set(delta.removedEnemyIds);
  const enemyMap = new Map<string, WanderersEnemySummary>();
  for (const enemy of current.enemies) {
    if (!removedSet.has(enemy.id)) {
      enemyMap.set(enemy.id, enemy);
    }
  }
  for (const enemy of delta.changedEnemies) {
    if (!removedSet.has(enemy.id)) {
      enemyMap.set(enemy.id, {
        ...enemy,
        position: { x: enemy.position.x, y: enemy.position.y },
        statuses: enemy.statuses.map((s) => ({ ...s })),
      });
    }
  }

  const defeatedSet = new Set(current.defeatedEnemyIds);
  const nextDefeated = [...current.defeatedEnemyIds];
  for (const enemyId of delta.removedEnemyIds) {
    if (!defeatedSet.has(enemyId)) {
      defeatedSet.add(enemyId);
      nextDefeated.push(enemyId);
    }
  }

  const boundedDefeated =
    nextDefeated.length > WANDERERS_NET_MAX_DEFEATED_ENEMY_IDS
      ? nextDefeated.slice(-WANDERERS_NET_MAX_DEFEATED_ENEMY_IDS)
      : nextDefeated;

  const nextRoomState: WanderersServerRoomState = {
    ...current,
    defeatedEnemyIds: boundedDefeated,
    enemies: [...enemyMap.values()],
    members: nextMembers,
    tick: Math.max(current.tick, delta.tick),
  };

  const reconciledLocal = reconcileLocalPrediction(
    state.predictedLocalPosition,
    state.predictedLocalFacing,
    nextRoomState.members[state.localPlayerId],
    nextRoomState.phase,
    state.pendingInputs,
  );

  const remoteActors = syncRemoteActorsFromMembers(
    state.remoteActors,
    nextRoomState.members,
    state.localPlayerId,
    false,
  );

  const mergedEvents = [...state.recentEvents, ...delta.events];
  const boundedEvents =
    mergedEvents.length > WANDERERS_NET_MAX_RETAINED_EVENTS
      ? mergedEvents.slice(-WANDERERS_NET_MAX_RETAINED_EVENTS)
      : mergedEvents;

  const needsSync = state.needsSync || hasSeqGap;

  return {
    result: {
      accepted: true,
      acknowledgedSeq: reconciledLocal.acknowledgedSeq,
      events: delta.events,
      needsSync,
      predictionErrorDistance: reconciledLocal.predictionErrorDistance,
      replayedCount: reconciledLocal.replayedCount,
      status: "applied",
    },
    state: {
      ...state,
      lastDeltaSeq: delta.seq,
      needsSync,
      pendingInputs: reconciledLocal.pendingInputs,
      predictedLocalFacing: reconciledLocal.facing,
      predictedLocalPosition: reconciledLocal.position,
      recentEvents: boundedEvents,
      remoteActors,
      roomState: nextRoomState,
    },
  };
}

/**
 * Advances smooth linear interpolation for all remote actors and removes any
 * actors no longer present in `roomState.members`.
 * @param state - Current client networking state
 * @param dtSeconds - Elapsed render frame time in seconds
 * @returns Updated client state with smoothly advanced remote positions
 */
export function stepRemoteActorInterpolation(
  state: WanderersClientWorldState,
  dtSeconds: number,
): WanderersClientWorldState {
  const dt = Number.isFinite(dtSeconds) && dtSeconds > 0 ? dtSeconds : 0;
  const members = state.roomState?.members ?? {};
  const nextRemote: Record<string, RemoteActorInterpolatedState> = {};

  for (const [actorId, actor] of Object.entries(state.remoteActors)) {
    if (!(actorId in members) || actorId === state.localPlayerId) {
      continue;
    }
    const elapsed = Math.min(actor.durationSeconds, actor.elapsedSeconds + dt);
    const t = actor.durationSeconds > 0 ? elapsed / actor.durationSeconds : 1;
    nextRemote[actorId] = {
      ...actor,
      elapsedSeconds: elapsed,
      renderPosition: {
        x:
          actor.previousPosition.x +
          (actor.targetPosition.x - actor.previousPosition.x) * t,
        y:
          actor.previousPosition.y +
          (actor.targetPosition.y - actor.previousPosition.y) * t,
      },
    };
  }

  return {
    ...state,
    remoteActors: nextRemote,
  };
}

/**
 * Evicts remote actors that are no longer in the authoritative room roster
 * (for example after a `roomStateChanged` leave event).
 * @param state - Current client networking state
 * @param activePlayerIds - Current connected player IDs in the room
 * @returns Updated client state without departed remote actors
 */
export function evictDepartedRemoteActors(
  state: WanderersClientWorldState,
  activePlayerIds: readonly string[],
): WanderersClientWorldState {
  const activeSet = new Set(activePlayerIds);
  const nextRemote: Record<string, RemoteActorInterpolatedState> = {};
  for (const [actorId, entry] of Object.entries(state.remoteActors)) {
    if (activeSet.has(actorId) && actorId !== state.localPlayerId) {
      nextRemote[actorId] = entry;
    }
  }
  if (!state.roomState) {
    return { ...state, remoteActors: nextRemote };
  }
  const nextMembers: Record<string, WanderersActorSummary> = {};
  for (const [memberId, member] of Object.entries(state.roomState.members)) {
    if (activeSet.has(memberId) || memberId === state.localPlayerId) {
      nextMembers[memberId] = member;
    }
  }
  return {
    ...state,
    remoteActors: nextRemote,
    roomState: {
      ...state.roomState,
      members: nextMembers,
    },
  };
}

/**
 * Returns the current display position for an actor: predicted position for
 * the local player, or interpolated position for a remote player.
 * @param state - Current client networking state
 * @param actorId - Player ID to query
 * @returns World-space position, or `null` if unknown
 */
export function getInterpolatedActorPosition(
  state: WanderersClientWorldState,
  actorId: string,
): WanderersPoint | null {
  if (actorId === state.localPlayerId) {
    return {
      x: state.predictedLocalPosition.x,
      y: state.predictedLocalPosition.y,
    };
  }
  const remote = state.remoteActors[actorId];
  if (remote) {
    return {
      x: remote.renderPosition.x,
      y: remote.renderPosition.y,
    };
  }
  const member = state.roomState?.members[actorId];
  if (member) {
    return { x: member.position.x, y: member.position.y };
  }
  return null;
}

/** Minimal roster player shape used to project server state into lobby/canvas types. */
export interface CoopRosterPlayer {
  id: string;
  name: string;
}

/**
 * Projects authoritative server room state and interpolated/predicted client
 * positions into `CoopPartyMember[]` for `GridPlaneCanvas` and the party HUD.
 * @param players - Ordered room roster players (determines seat colors)
 * @param clientState - Current predicted/reconciled/interpolated client state
 * @param excludePlayerId - Optional player ID to omit (pass local player ID for teammates)
 * @returns Ordered array of `CoopPartyMember` view models
 */
export function toCoopPartyMembersFromServer(
  players: readonly CoopRosterPlayer[],
  clientState: WanderersClientWorldState,
  excludePlayerId?: string,
): CoopPartyMember[] {
  const members = clientState.roomState?.members ?? {};
  const result: CoopPartyMember[] = [];
  for (let index = 0; index < players.length; index += 1) {
    const player = players[index];
    if (!player || (excludePlayerId && player.id === excludePlayerId)) {
      continue;
    }
    const summary = members[player.id];
    const remote = clientState.remoteActors[player.id];
    const pos = getInterpolatedActorPosition(clientState, player.id) ?? {
      x: 0,
      y: 0,
    };
    const isLocal = player.id === clientState.localPlayerId;
    result.push({
      affinityPath: null,
      color: getCoopPlayerColor(index),
      facing: isLocal
        ? clientState.predictedLocalFacing
        : (remote?.facing ?? summary?.facing ?? 1),
      health: Math.ceil(remote?.health ?? summary?.health ?? 100),
      id: player.id,
      level: summary?.level ?? 1,
      maxHealth: Math.ceil(remote?.maxHealth ?? summary?.maxHealth ?? 100),
      name: player.name || summary?.name || `Wanderer ${index + 1}`,
      position: { x: pos.x, y: pos.y },
      ready: true,
      reviveProgress:
        remote?.downedReviveProgress ?? summary?.downedReviveProgress ?? 0,
      status: remote?.status ?? summary?.status ?? "alive",
    });
  }
  return result;
}

/**
 * Projects authoritative server room state into a read-only `WanderersCoopState`
 * so `CoopLobbyModal` keeps its exact prop shape with zero generic snapshot writes.
 * @param players - Ordered room roster players
 * @param serverState - Authoritative room state from the shared room snapshot
 * @param clientState - Current predicted/reconciled/interpolated client state
 * @returns Read-only lobby-compatible `WanderersCoopState`
 */
export function toCoopStateFromServer(
  players: readonly CoopRosterPlayer[],
  serverState: WanderersServerRoomState | null | undefined,
  clientState: WanderersClientWorldState,
): WanderersCoopState {
  const effectiveRoomState = clientState.roomState ?? serverState ?? null;
  const membersList = toCoopPartyMembersFromServer(players, clientState);
  const members: Record<string, CoopPartyMember> = {};
  for (const member of membersList) {
    members[member.id] = member;
  }
  return {
    defeatedEnemyIds: effectiveRoomState?.defeatedEnemyIds ?? [],
    members,
    phase: effectiveRoomState?.phase ?? "lobby",
    runNonce: effectiveRoomState?.runNonce ?? 0,
  };
}

function reconcileLocalPrediction(
  previousPredicted: WanderersPoint,
  previousFacing: -1 | 1,
  serverLocal: WanderersActorSummary | undefined,
  phase: WanderersServerRoomState["phase"],
  pendingInputs: readonly PendingMovementInput[],
): {
  acknowledgedSeq: number;
  facing: -1 | 1;
  pendingInputs: PendingMovementInput[];
  position: WanderersPoint;
  predictionErrorDistance: number;
  replayedCount: number;
} {
  if (!serverLocal) {
    return {
      acknowledgedSeq: 0,
      facing: previousFacing,
      pendingInputs: [...pendingInputs],
      position: previousPredicted,
      predictionErrorDistance: 0,
      replayedCount: 0,
    };
  }

  const acknowledgedSeq = serverLocal.lastProcessedSeq;
  if (!canLocalActorAct(serverLocal, phase)) {
    const snapped = clampNetPoint(serverLocal.position);
    return {
      acknowledgedSeq,
      facing: serverLocal.facing,
      pendingInputs: [],
      position: snapped,
      predictionErrorDistance: Math.hypot(
        snapped.x - previousPredicted.x,
        snapped.y - previousPredicted.y,
      ),
      replayedCount: 0,
    };
  }

  const remaining = pendingInputs.filter(
    (input) => input.seq > acknowledgedSeq,
  );
  let position = clampNetPoint(serverLocal.position);
  let facing: -1 | 1 = serverLocal.facing;

  for (const input of remaining) {
    const stepped = stepPredictedMovePosition(
      position,
      input.moveInput,
      input.walkSlow,
    );
    position = stepped.position;
    if (stepped.facing !== null) {
      facing = stepped.facing;
    }
  }

  const predictionErrorDistance = Math.hypot(
    position.x - previousPredicted.x,
    position.y - previousPredicted.y,
  );

  return {
    acknowledgedSeq,
    facing,
    pendingInputs: remaining,
    position,
    predictionErrorDistance,
    replayedCount: remaining.length,
  };
}

function syncRemoteActorsFromMembers(
  existingRemote: Record<string, RemoteActorInterpolatedState>,
  members: Record<string, WanderersActorSummary>,
  localPlayerId: string,
  snapNewOnly: boolean,
): Record<string, RemoteActorInterpolatedState> {
  const nextRemote: Record<string, RemoteActorInterpolatedState> = {};

  for (const [actorId, summary] of Object.entries(members)) {
    if (actorId === localPlayerId) continue;
    const prev = existingRemote[actorId];
    const target = {
      x: Math.max(-80, Math.min(80, summary.position.x)),
      y: Math.max(-72, Math.min(72, summary.position.y)),
    };

    if (!prev) {
      nextRemote[actorId] = {
        actorId,
        downedReviveProgress: summary.downedReviveProgress,
        durationSeconds: DEFAULT_INTERPOLATION_DURATION_SECONDS,
        elapsedSeconds: DEFAULT_INTERPOLATION_DURATION_SECONDS,
        facing: summary.facing,
        health: summary.health,
        maxHealth: summary.maxHealth,
        previousPosition: { ...target },
        renderPosition: { ...target },
        status: summary.status,
        targetPosition: { ...target },
      };
      continue;
    }

    const dist = Math.hypot(
      target.x - prev.renderPosition.x,
      target.y - prev.renderPosition.y,
    );
    const shouldSnap =
      dist > WANDERERS_NET_SNAP_DISTANCE_THRESHOLD ||
      (snapNewOnly && dist === 0);

    if (shouldSnap) {
      nextRemote[actorId] = {
        actorId,
        downedReviveProgress: summary.downedReviveProgress,
        durationSeconds: DEFAULT_INTERPOLATION_DURATION_SECONDS,
        elapsedSeconds: DEFAULT_INTERPOLATION_DURATION_SECONDS,
        facing: summary.facing,
        health: summary.health,
        maxHealth: summary.maxHealth,
        previousPosition: { ...target },
        renderPosition: { ...target },
        status: summary.status,
        targetPosition: { ...target },
      };
      continue;
    }

    const targetMoved =
      Math.hypot(
        target.x - prev.targetPosition.x,
        target.y - prev.targetPosition.y,
      ) > MOVE_INPUT_EPSILON;

    nextRemote[actorId] = targetMoved
      ? {
          actorId,
          downedReviveProgress: summary.downedReviveProgress,
          durationSeconds: DEFAULT_INTERPOLATION_DURATION_SECONDS,
          elapsedSeconds: 0,
          facing: summary.facing,
          health: summary.health,
          maxHealth: summary.maxHealth,
          previousPosition: { ...prev.renderPosition },
          renderPosition: { ...prev.renderPosition },
          status: summary.status,
          targetPosition: { ...target },
        }
      : {
          ...prev,
          downedReviveProgress: summary.downedReviveProgress,
          facing: summary.facing,
          health: summary.health,
          maxHealth: summary.maxHealth,
          status: summary.status,
        };
  }

  return nextRemote;
}

function rejectedResult(
  status: Exclude<ReconciliationApplyStatus, "applied">,
  reason: string,
): ReconciliationApplyResult {
  return {
    accepted: false,
    acknowledgedSeq: 0,
    events: [],
    needsSync: false,
    predictionErrorDistance: 0,
    reason,
    replayedCount: 0,
    status,
  };
}

function isFiniteNetPoint(point: unknown): point is WanderersPoint {
  if (!point || typeof point !== "object") return false;
  const candidate = point as Partial<WanderersPoint>;
  return (
    typeof candidate.x === "number" &&
    Number.isFinite(candidate.x) &&
    typeof candidate.y === "number" &&
    Number.isFinite(candidate.y)
  );
}

function clampNetPoint(point: WanderersPoint): WanderersPoint {
  return {
    x: Math.min(
      WANDERERS_NET_ARENA_BOUNDS.maxX,
      Math.max(WANDERERS_NET_ARENA_BOUNDS.minX, point.x),
    ),
    y: Math.min(
      WANDERERS_NET_ARENA_BOUNDS.maxY,
      Math.max(WANDERERS_NET_ARENA_BOUNDS.minY, point.y),
    ),
  };
}

function isValidSnapshot(
  snapshot: unknown,
): snapshot is WanderersCompactSnapshot {
  if (!snapshot || typeof snapshot !== "object") return false;
  const candidate = snapshot as Partial<WanderersCompactSnapshot>;
  if (
    typeof candidate.seq !== "number" ||
    !Number.isInteger(candidate.seq) ||
    candidate.seq < 0 ||
    !candidate.roomState ||
    typeof candidate.roomState !== "object"
  ) {
    return false;
  }
  const rs = candidate.roomState;
  return (
    typeof rs.phase === "string" &&
    typeof rs.tick === "number" &&
    Number.isFinite(rs.tick) &&
    typeof rs.runNonce === "number" &&
    Number.isFinite(rs.runNonce) &&
    Array.isArray(rs.enemies) &&
    Boolean(rs.members) &&
    typeof rs.members === "object"
  );
}

function isValidDelta(delta: unknown): delta is WanderersDeltaFrame {
  if (!delta || typeof delta !== "object") return false;
  const candidate = delta as Partial<WanderersDeltaFrame>;
  return (
    typeof candidate.runId === "string" &&
    candidate.runId.length > 0 &&
    typeof candidate.seq === "number" &&
    Number.isInteger(candidate.seq) &&
    candidate.seq >= 1 &&
    typeof candidate.tick === "number" &&
    Number.isFinite(candidate.tick) &&
    Array.isArray(candidate.changedActors) &&
    Array.isArray(candidate.changedEnemies) &&
    Array.isArray(candidate.removedEnemyIds) &&
    Array.isArray(candidate.events)
  );
}

function cloneRoomState(
  roomState: WanderersServerRoomState,
): WanderersServerRoomState {
  return JSON.parse(JSON.stringify(roomState)) as WanderersServerRoomState;
}
