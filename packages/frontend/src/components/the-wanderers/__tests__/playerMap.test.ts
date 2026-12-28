import { describe, expect, test } from "bun:test";
import {
  getWanderersCoopSpawn,
  type WanderersActiveRunSnapshot,
  type WanderersCompactSnapshot,
  type WanderersServerRoomState,
} from "@resync-game-framework/api";
import {
  describeCoopRun,
  isSameCoopRun,
  resolveCoopRecoveryPosition,
} from "../logic/coop/run";
import { createFogOfWar } from "../logic/fogOfWar";
import {
  createWildsGameplayState,
  generateHomeTownWorld,
  HOME_TOWN_SPAWN,
  hydrateActiveRunSnapshot,
  serializeActiveRunSnapshot,
  WILDS_ORIGIN_SPAWN,
} from "../logic/homeTown";
import {
  BRAMBLEWICK_SPAWN,
  WILDS_FROM_BRAMBLEWICK_SPAWN,
  WILDS_FROM_HAVEN_SPAWN,
} from "../logic/overworld";
import {
  getPlayerMapFlags,
  getSavableLocation,
  isTowerPositionReached,
  type PlayerMapId,
  resolvePlayerMapId,
} from "../logic/playerMap";
import {
  findFirstWallHit,
  hasLineOfSight,
} from "../logic/powerLab/projectiles/sweptCollision";
import { TUTORIAL_SPAWN } from "../logic/tutorial";
import {
  createInitialWandererState,
  type GridPoint,
} from "../logic/wandererSimulation";
import {
  generateSketchWorld,
  getRegionName,
  getWorldWallSegments,
  resolveWorldPosition,
} from "../logic/worldMap";

const tower = generateSketchWorld();
const MAP_IDS: PlayerMapId[] = [
  "awakening-cave",
  "bramblewick",
  "haven",
  "tower",
  "wild-road",
];

/** Saves and restores a fresh Tower run standing at `position`. */
function restoreRun(
  position: GridPoint,
  patch: Partial<WanderersActiveRunSnapshot> = {},
): GridPoint {
  const base = createWildsGameplayState();
  const actor = { ...createInitialWandererState(tower.bounds), position };
  const saved = serializeActiveRunSnapshot(
    base,
    actor,
    createFogOfWar(tower.bounds, position),
  );
  return hydrateActiveRunSnapshot(
    { ...saved, ...patch },
    base,
    actor,
    tower.bounds,
  ).wanderer.position;
}

/** Builds a minimal co-op snapshot. */
function snapshot(
  room: Partial<WanderersServerRoomState>,
  coopPlayers: Record<string, { position: GridPoint }> = {},
): WanderersCompactSnapshot {
  return {
    coopPlayers,
    roomState: {
      members: { a: {}, b: {} },
      mode: "coop-wilds",
      runId: "run-1",
      seed: 5,
      zone: "wilds",
      ...room,
    },
    seq: 1,
  } as unknown as WanderersCompactSnapshot;
}

describe("player maps", () => {
  test("every map round-trips through the experience flags", () => {
    for (const mapId of MAP_IDS) {
      expect(resolvePlayerMapId(getPlayerMapFlags(mapId))).toBe(mapId);
    }
  });

  test("other maps' coordinates are inside Frostspire, so they are never saved as Tower ones", () => {
    const strays: Array<[PlayerMapId, GridPoint]> = [
      ["awakening-cave", TUTORIAL_SPAWN],
      ["bramblewick", BRAMBLEWICK_SPAWN],
      ["wild-road", WILDS_FROM_HAVEN_SPAWN],
      ["wild-road", WILDS_FROM_BRAMBLEWICK_SPAWN],
    ];
    for (const [mapId, position] of strays) {
      expect(getRegionName(position, tower)).toBe("Frostspire Reach");
      expect(getSavableLocation(mapId, position)).toEqual({
        position: HOME_TOWN_SPAWN,
        zone: "home",
      });
    }
    expect(getSavableLocation("tower", { x: -200.123, y: 4 })).toEqual({
      position: { x: -200.12, y: 4 },
      zone: "wilds",
    });
  });

  test("all four seats start on open ground in both zones", () => {
    const worlds = { home: generateHomeTownWorld(), wilds: tower };
    for (const zone of ["home", "wilds"] as const) {
      const spawns = [0, 1, 2, 3].map((seat) =>
        getWanderersCoopSpawn(zone, seat),
      );
      for (const spawn of spawns) {
        expect(resolveWorldPosition(spawn, worlds[zone])).toEqual(spawn);
      }
      expect(new Set(spawns.map((s) => `${s.x},${s.y}`)).size).toBe(4);
    }
    expect(getRegionName(getWanderersCoopSpawn("wilds", 3), tower)).toBe(
      "Origin Clearing",
    );
  });
});

describe("saved Tower runs", () => {
  test("repairs older saves stranded on a floor the run never unlocked", () => {
    expect(restoreRun(TUTORIAL_SPAWN, { mapId: undefined })).toEqual(
      WILDS_ORIGIN_SPAWN,
    );
  });

  test("keeps positions that are reachable or were saved with their map", () => {
    expect(restoreRun({ x: -190, y: 2 }, { mapId: undefined })).toEqual({
      x: -190,
      y: 2,
    });
    expect(restoreRun({ x: -33, y: 0 })).toEqual({ x: -33, y: 0 });
  });

  test("a floor counts as reached once its boss gate is open", () => {
    const frost = { x: 0, y: 0 };
    expect(isTowerPositionReached(frost, [])).toBe(false);
    expect(isTowerPositionReached(frost, ["boss-meadow-golem"])).toBe(true);
    expect(isTowerPositionReached({ x: 300, y: 0 }, [])).toBe(false);
    expect(isTowerPositionReached({ x: -233, y: 0 }, [])).toBe(true);
  });
});

describe("co-op run", () => {
  test("entering the Tower is a new run even though the run ID is unchanged", () => {
    const town = describeCoopRun(snapshot({ zone: "home" }).roomState, "b");
    const climb = describeCoopRun(snapshot({}).roomState, "b");
    expect(town.seatIndex).toBe(1);
    expect(isSameCoopRun(null, town)).toBe(false);
    expect(isSameCoopRun(town, { ...town })).toBe(true);
    expect(isSameCoopRun(town, climb)).toBe(false);
  });

  test("recovery only uses positions from the snapshot's own map", () => {
    const cached = { x: -150, y: 3 };
    const live = { a: { position: { x: -100, y: 1 } } };
    expect(
      resolveCoopRecoveryPosition(snapshot({}, live), "a", cached),
    ).toEqual({ x: -100, y: 1 });
    expect(resolveCoopRecoveryPosition(snapshot({}), "a", cached)).toEqual(
      cached,
    );
    expect(
      resolveCoopRecoveryPosition(snapshot({ zone: "home" }), "a", cached),
    ).toBeNull();
  });
});

test("line of sight agrees with the full wall sweep it replaced", () => {
  const walls = getWorldWallSegments(tower);
  let seed = 1;
  const random = () => {
    seed = (seed * 16_807) % 2_147_483_647;
    return seed / 2_147_483_647;
  };
  let blocked = 0;
  for (let i = 0; i < 4_000; i += 1) {
    const from = { x: random() * 600 - 240, y: random() * 80 - 40 };
    const to = {
      x: from.x + random() * 60 - 30,
      y: from.y + random() * 60 - 30,
    };
    const expected = findFirstWallHit(from, to, undefined, walls) === null;
    if (!expected) blocked += 1;
    expect(hasLineOfSight(from, to, walls)).toBe(expected);
  }
  expect(blocked).toBeGreaterThan(100);
});
