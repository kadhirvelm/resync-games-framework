import {
  WANDERERS_ZONE_SPAWNS,
  type WanderersCoopZone,
} from "@resync-game-framework/api";
import type { OverworldScreen } from "./overworld";
import type { GridPoint } from "./wandererSimulation";
import {
  getTowerFloorForX,
  isTowerStaircaseUnlocked,
  TOWER_STAIRCASE_PORTALS,
} from "./worldMap";

/**
 * Every map a player can stand on. Their coordinates overlap, so a position
 * means nothing without its map: the same numbers that are a town square on one
 * map are Frostspire Reach on the Tower map.
 */
export type PlayerMapId =
  "awakening-cave" | "bramblewick" | "haven" | "tower" | "wild-road";

/** Flags the experience derives its current map from. */
export interface PlayerMapFlags {
  inTutorial: boolean;
  overworldScreen: OverworldScreen;
  zone: WanderersCoopZone;
}

const MAP_FLAGS: Readonly<Record<PlayerMapId, PlayerMapFlags>> = {
  "awakening-cave": {
    inTutorial: true,
    overworldScreen: "none",
    zone: "wilds",
  },
  bramblewick: {
    inTutorial: false,
    overworldScreen: "bramblewick",
    zone: "home",
  },
  haven: { inTutorial: false, overworldScreen: "none", zone: "home" },
  tower: { inTutorial: false, overworldScreen: "none", zone: "wilds" },
  "wild-road": { inTutorial: false, overworldScreen: "wilds", zone: "wilds" },
};

/**
 * Identifies the map described by the experience's flags.
 * @param flags - Current zone, overworld screen and tutorial state
 * @returns Map the player's position belongs to
 */
export function resolvePlayerMapId(flags: PlayerMapFlags): PlayerMapId {
  if (flags.inTutorial) return "awakening-cave";
  if (flags.overworldScreen === "wilds") return "wild-road";
  if (flags.overworldScreen === "bramblewick") return "bramblewick";
  return flags.zone === "wilds" ? "tower" : "haven";
}

/**
 * Returns the flags that put the player on a map.
 * @param mapId - Destination map
 * @returns Zone, overworld screen and tutorial flags
 */
export function getPlayerMapFlags(mapId: PlayerMapId): PlayerMapFlags {
  return MAP_FLAGS[mapId];
}

/**
 * Returns where to resume a saved game. Saves only describe Haven Town and the
 * Tower, so progress made on any other map resumes from the town square.
 * @param mapId - Map the player is on
 * @param position - Player's position on that map
 * @returns Zone and position that are safe to store together
 */
export function getSavableLocation(
  mapId: PlayerMapId,
  position: GridPoint,
): { position: GridPoint; zone: WanderersCoopZone } {
  if (mapId !== "haven" && mapId !== "tower") {
    return { position: { ...WANDERERS_ZONE_SPAWNS.home }, zone: "home" };
  }
  return {
    position: {
      x: Math.round(position.x * 100) / 100,
      y: Math.round(position.y * 100) / 100,
    },
    zone: MAP_FLAGS[mapId].zone,
  };
}

/**
 * Checks whether a run has unlocked the Tower floor containing a position.
 * @param position - Position on the Tower map
 * @param defeatedEncounterIds - Bosses defeated in this run
 * @returns Whether the player could have climbed there
 */
export function isTowerPositionReached(
  position: GridPoint,
  defeatedEncounterIds: readonly string[],
): boolean {
  const floor = getTowerFloorForX(position.x);
  if (floor.floorNumber === 0) return true;
  return TOWER_STAIRCASE_PORTALS.some(
    (portal) =>
      getTowerFloorForX(portal.destinationPoint.x).shortLabel ===
        floor.shortLabel &&
      isTowerStaircaseUnlocked(portal, defeatedEncounterIds),
  );
}

/**
 * Picks the position for a restored Tower run. Older saves could store cave or
 * road coordinates as Tower ones, which left players in Frostspire Reach; those
 * restart at the Tower base with their progress intact.
 * @param snapshot - Saved position and, in newer saves, the map it belongs to
 * @param defeatedEncounterIds - Bosses defeated in the saved run
 * @returns Position on the Tower map
 */
export function resolveSavedTowerPosition(
  snapshot: { mapId?: string; position: GridPoint },
  defeatedEncounterIds: readonly string[],
): GridPoint {
  const isTrusted =
    snapshot.mapId === "tower" ||
    isTowerPositionReached(snapshot.position, defeatedEncounterIds);
  return isTrusted
    ? { ...snapshot.position }
    : { ...WANDERERS_ZONE_SPAWNS.wilds };
}

/**
 * Returns the display name of a map that is one place. The Tower has a region
 * per floor, so its name depends on the position instead.
 * @param mapId - Map to name
 * @returns Region name, or `null` for the Tower
 */
export function getSingleRegionName(mapId: PlayerMapId): string | null {
  switch (mapId) {
    case "awakening-cave":
      return "Awakening Cave";
    case "bramblewick":
      return "Bramblewick Square";
    case "haven":
      return "Haven Town Square";
    case "wild-road":
      return "Whispering Meadow";
    case "tower":
      return null;
  }
}
