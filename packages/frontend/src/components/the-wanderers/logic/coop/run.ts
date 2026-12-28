import type {
  WanderersCompactSnapshot,
  WanderersCoopZone,
  WanderersServerRoomState,
} from "@resync-game-framework/api";
import type { GridPoint } from "../wandererSimulation";

/** What a client needs to build the same co-op run as its peers. */
export interface CoopRunInfo {
  /** Party size that seeds the Tower; a local roster count can differ. */
  partySize: number;
  runId: string | null;
  seatIndex: number;
  seed: number;
  zone: WanderersCoopZone;
}

/**
 * Reads the active co-op run from authoritative room state.
 * @param roomState - Latest server room state
 * @param localPlayerId - Local player's actor ID
 * @returns Run details used to enter Haven Town or the Tower
 */
export function describeCoopRun(
  roomState: WanderersServerRoomState,
  localPlayerId: string,
): CoopRunInfo {
  const memberIds = Object.keys(roomState.members);
  return {
    partySize: Math.max(1, roomState.partySize ?? memberIds.length),
    runId: roomState.runId ?? null,
    seatIndex: Math.max(0, memberIds.indexOf(localPlayerId)),
    seed: roomState.seed,
    zone: roomState.zone ?? "wilds",
  };
}

/**
 * Checks whether the player is already in a run. A party keeps its run ID when
 * it leaves Haven Town for the Tower, so the zone must match as well.
 * @param current - Run the client is playing, if any
 * @param next - Run described by the server
 * @returns Whether nothing has to be rebuilt
 */
export function isSameCoopRun(
  current: CoopRunInfo | null,
  next: CoopRunInfo,
): boolean {
  return (
    current !== null &&
    current.zone === next.zone &&
    (next.runId === null || current.runId === next.runId)
  );
}

/**
 * Finds where a reconnecting player should continue.
 * @param snapshot - Recovery snapshot from the server
 * @param localPlayerId - Local player's actor ID
 * @param cachedTowerPosition - Position this browser saved for the same Tower run
 * @returns Position in the snapshot's zone, or `null` to stay at the spawn
 */
export function resolveCoopRecoveryPosition(
  snapshot: WanderersCompactSnapshot,
  localPlayerId: string,
  cachedTowerPosition: GridPoint | null,
): GridPoint | null {
  const live = snapshot.coopPlayers?.[localPlayerId];
  if (live) return { ...live.position };
  // Roster positions are spawn placeholders, not places the player has been.
  return snapshot.roomState.zone === "home" ? null : cachedTowerPosition;
}
