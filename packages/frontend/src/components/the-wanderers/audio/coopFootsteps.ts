/**
 * @file Distance-attenuated, surface-aware footstep tracking for co-op teammates
 * in both Haven Town and the Wilds.
 */

import type { CoopPartyMember } from "../logic/coopMultiplayer";
import type { GridPoint } from "../logic/wandererSimulation";
import type { GroundSurface } from "../logic/worldMap";
import { computePartySoundVolume } from "./combatSounds";
import type { FootstepContext } from "./useTheWanderersAudio";

/** World-unit stride distance between consecutive teammate footfalls. */
const TEAMMATE_STRIDE_WORLD_UNITS = 1.35;

/** Displacement above this in a single frame is treated as a teleport/snap, not walking. */
const TELEPORT_SNAP_DISTANCE = 3.5;

/** Audible range (world units) for remote teammate footsteps. */
const TEAMMATE_FOOTSTEP_RANGE = 13;

/** Peak volume scale for remote walking footsteps at zero distance. */
const TEAMMATE_WALK_MAX_VOLUME = 0.42;

/** Peak volume scale for remote dodge-landing footsteps at zero distance. */
const TEAMMATE_LAND_MAX_VOLUME = 0.48;

interface TeammateStepTrack {
  activity: CoopPartyMember["activity"];
  footParity: 0 | 1;
  lastPosition: GridPoint;
  strideAccumulator: number;
}

/** Mutable per-teammate locomotion tracker used by the canvas loop. */
export type CoopFootstepTracker = Map<string, TeammateStepTrack>;

/**
 * Creates an empty per-teammate footstep tracker.
 * @returns Fresh `CoopFootstepTracker` map
 */
export function createCoopFootstepTracker(): CoopFootstepTracker {
  return new Map();
}

/**
 * Advances remote teammate locomotion tracking for one rendered frame and plays
 * distance-attenuated, surface-aware footsteps for nearby walking or landing allies.
 * @param tracker - Mutable per-teammate stride tracker
 * @param teammates - Current interpolated co-op teammates
 * @param listenerPosition - Local player's world position
 * @param dtSeconds - Elapsed frame seconds
 * @param getSurface - Resolves the ground surface beneath a world point
 * @param playFootstep - Audio footstep callback
 */
export function stepTeammateFootsteps(
  tracker: CoopFootstepTracker,
  teammates: readonly CoopPartyMember[],
  listenerPosition: GridPoint,
  dtSeconds: number,
  getSurface: (point: GridPoint) => GroundSurface,
  playFootstep: ((context: FootstepContext) => void) | undefined,
): void {
  const activeIds = new Set<string>();
  for (const ally of teammates) {
    activeIds.add(ally.id);
    const prev = tracker.get(ally.id);
    if (!prev) {
      tracker.set(ally.id, {
        activity: ally.activity,
        footParity: 0,
        lastPosition: { ...ally.position },
        strideAccumulator: 0,
      });
      continue;
    }

    const dx = ally.position.x - prev.lastPosition.x;
    const dy = ally.position.y - prev.lastPosition.y;
    const moved = Math.hypot(dx, dy);

    if (ally.status !== "alive" || moved > TELEPORT_SNAP_DISTANCE) {
      prev.activity = ally.activity;
      prev.lastPosition = { ...ally.position };
      prev.strideAccumulator = 0;
      continue;
    }

    const landedFromDodge =
      prev.activity === "dodging" && ally.activity !== "dodging";
    if (landedFromDodge) {
      const volumeScale = computePartySoundVolume(
        ally.position,
        listenerPosition,
        TEAMMATE_LAND_MAX_VOLUME,
        TEAMMATE_FOOTSTEP_RANGE,
      );
      if (volumeScale !== null && playFootstep) {
        prev.footParity = prev.footParity === 0 ? 1 : 0;
        playFootstep({
          foot: prev.footParity === 0 ? "left" : "right",
          remote: true,
          speedRatio: 1,
          surface: getSurface(ally.position),
          volumeScale,
        });
      }
      prev.activity = ally.activity;
      prev.lastPosition = { ...ally.position };
      prev.strideAccumulator = 0;
      continue;
    }

    const isWalking = ally.activity === "walking" || moved > 0.015;
    if (isWalking && ally.activity !== "dodging") {
      const startedWalking =
        prev.activity !== "walking" &&
        ally.activity === "walking" &&
        moved > 0.01;
      prev.strideAccumulator += moved;
      if (
        startedWalking ||
        prev.strideAccumulator >= TEAMMATE_STRIDE_WORLD_UNITS
      ) {
        prev.strideAccumulator %= TEAMMATE_STRIDE_WORLD_UNITS;
        const volumeScale = computePartySoundVolume(
          ally.position,
          listenerPosition,
          TEAMMATE_WALK_MAX_VOLUME,
          TEAMMATE_FOOTSTEP_RANGE,
        );
        if (volumeScale !== null && playFootstep) {
          prev.footParity = prev.footParity === 0 ? 1 : 0;
          const speed = dtSeconds > 0 ? moved / dtSeconds : 5.2;
          const speedRatio = Math.max(0.45, Math.min(1.05, speed / 5.4));
          playFootstep({
            foot: prev.footParity === 0 ? "left" : "right",
            remote: true,
            speedRatio,
            surface: getSurface(ally.position),
            volumeScale,
          });
        }
      }
    } else if (ally.activity === "idle") {
      prev.strideAccumulator = 0;
    }

    prev.activity = ally.activity;
    prev.lastPosition = { ...ally.position };
  }

  for (const id of tracker.keys()) {
    if (!activeIds.has(id)) {
      tracker.delete(id);
    }
  }
}
