import { createInitialGameplayState, type GameplayState } from "./gameplayLoop";
import { createWildsGameplayState } from "./homeTown";
import {
  type DiscreteRoomDef,
  getDiscreteRoomAtPoint,
  RADIAL_FLOOR_PLANS,
  type RadialFloorPlan,
  type RadialWallSegment,
  type RoomDoorwaySegment,
  type TowerRoomRole,
} from "./towerRoomLayouts";
import type { GridBounds, GridPoint } from "./wandererSimulation";
import { resolveWorldPosition, type WorldMapData } from "./worldMap";

/** One enemy spawn pin displayed on the interactive Admin floor map. */
export interface AdminFloorEnemyPin {
  id: string;
  isAlpha: boolean;
  isBoss: boolean;
  name: string;
  point: GridPoint;
  portrait?: string;
}

/** Grouped enemy type count shown when hovering a room on the Admin floor map. */
export interface AdminFloorRoomEnemyGroup {
  count: number;
  isAlpha: boolean;
  isBoss: boolean;
  name: string;
  portrait?: string;
}

/** One clickable room polygon and its enemy roster on the Admin floor map. */
export interface AdminFloorRoomSnapshot {
  biome: "earth" | "frost" | "fire";
  center: GridPoint;
  description: string;
  enemies: readonly AdminFloorRoomEnemyGroup[];
  feature?: string;
  floorNumber: 1 | 2 | 3;
  hasAlpha: boolean;
  hasBoss: boolean;
  id: string;
  name: string;
  pins: readonly AdminFloorEnemyPin[];
  polygon: readonly GridPoint[];
  reward?: string;
  role: TowerRoomRole;
  teleportPoint: GridPoint;
  totalEnemyCount: number;
}

/** Interactive floor layout snapshot rendered in the Pause → Admin tab. */
export interface AdminFloorMapSnapshot {
  accentColor: string;
  biome: "earth" | "frost" | "fire";
  bounds: GridBounds;
  doorways: readonly RoomDoorwaySegment[];
  floorNumber: 1 | 2 | 3;
  fountainPos: GridPoint;
  label: string;
  name: string;
  regionName: string;
  relicPositions: readonly GridPoint[];
  rooms: readonly AdminFloorRoomSnapshot[];
  treasurePos: GridPoint;
  walls: readonly RadialWallSegment[];
}

/** Options controlling how an Admin room teleport handles the active run. */
export interface AdminRoomTeleportOptions {
  /** When `true`, keeps the player's current Wilds run (enemies, fog, encounters) intact. */
  preserveCurrentRun?: boolean;
}

const FLOOR_ACCENT_BY_BIOME: Record<"earth" | "frost" | "fire", string> = {
  earth: "#366931",
  fire: "#ea580c",
  frost: "#0284c7",
};

const FLOOR_REGION_NAME_BY_BIOME: Record<"earth" | "frost" | "fire", string> = {
  earth: "Mossroot Hollow",
  fire: "Ember Caldera",
  frost: "Frostspire Reach",
};

const FLOOR_LABEL_BY_NUMBER: Record<1 | 2 | 3, string> = {
  1: "Floor 1 · Earth",
  2: "Floor 2 · Frost",
  3: "Floor 3 · Fire",
};

// Use the same deal for inspection and entering Wilds from Haven Town, including seeded role swaps.
const PREVIEW_SEED = 42;

/** Returns the real solo preview roster, with portrait URLs for illustrated enemies. */
function collectAllWorldEnemyPins(): AdminFloorEnemyPin[] {
  return createInitialGameplayState(
    undefined,
    1,
    undefined,
    PREVIEW_SEED,
  ).enemies.map((enemy) => {
    const key = enemy.visualSet?.id.replace("the-wanderers-enemy-", "");
    return {
      id: enemy.id,
      isAlpha: enemy.isAlpha,
      isBoss: enemy.isBoss,
      name: enemy.name,
      point: enemy.position,
      portrait: key ? `/the-wanderers/enemies/${key}/portrait.png` : undefined,
    };
  });
}

/**
 * Groups enemy pins inside one room by type, ordering Bosses first, then Alphas,
 * then regular creatures alphabetically.
 * @param pins - Enemy pins located inside a single discrete room
 * @returns Sorted summary groups for the room inspector
 */
function summarizeRoomEnemies(
  pins: readonly AdminFloorEnemyPin[],
): AdminFloorRoomEnemyGroup[] {
  const map = new Map<string, AdminFloorRoomEnemyGroup>();
  for (const pin of pins) {
    const key = `${pin.isBoss ? "B" : "N"}:${pin.isAlpha ? "A" : "N"}:${pin.name}`;
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(key, {
        count: 1,
        isAlpha: pin.isAlpha,
        isBoss: pin.isBoss,
        name: pin.name,
        portrait: pin.portrait,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => {
    if (a.isBoss !== b.isBoss) return a.isBoss ? -1 : 1;
    if (a.isAlpha !== b.isAlpha) return a.isAlpha ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

/**
 * Computes a safe landing coordinate anchor inside a discrete floor room.
 * @param floor - Parent radial floor plan
 * @param room - Target discrete room
 * @returns Desired world point before wall-collision clamping
 */
function computeRoomTeleportPoint(
  floor: RadialFloorPlan,
  room: DiscreteRoomDef,
): GridPoint {
  if (room.role === "entry") {
    return { ...floor.entrySpawn };
  }
  if (room.role === "boss") {
    return {
      x: floor.bossCenter.x - Math.min(10.5, floor.bossRadius * 0.58),
      y: floor.bossCenter.y,
    };
  }
  return { ...room.center };
}

/**
 * Builds interactive floor map snapshots for Floors 1–3 (`Earth`, `Frost`, `Fire`),
 * mapping every enemy spawn onto its exact discrete room polygon.
 * @returns Ordered array of 3 floor map snapshots
 */
export function buildAdminFloorMaps(): readonly AdminFloorMapSnapshot[] {
  const allPins = collectAllWorldEnemyPins();
  const pinsByRoomId = new Map<string, AdminFloorEnemyPin[]>();

  for (const pin of allPins) {
    const room = getDiscreteRoomAtPoint(pin.point);
    if (!room) continue;
    const list = pinsByRoomId.get(room.id);
    if (list) {
      list.push(pin);
    } else {
      pinsByRoomId.set(room.id, [pin]);
    }
  }

  return RADIAL_FLOOR_PLANS.map((floor) => {
    const rooms: AdminFloorRoomSnapshot[] = floor.rooms.map((room) => {
      const pins = pinsByRoomId.get(room.id) ?? [];
      const enemies = summarizeRoomEnemies(pins);
      return {
        biome: room.biome,
        center: room.center,
        description: room.description,
        enemies,
        feature: room.spawnPlan.feature,
        floorNumber: floor.floorNumber,
        hasAlpha: pins.some((p) => p.isAlpha),
        hasBoss: pins.some((p) => p.isBoss),
        id: room.id,
        name: room.name,
        pins,
        polygon: room.polygon,
        reward: room.spawnPlan.reward,
        role: room.role,
        teleportPoint: computeRoomTeleportPoint(floor, room),
        totalEnemyCount: pins.length,
      };
    });

    return {
      accentColor: FLOOR_ACCENT_BY_BIOME[floor.biome],
      biome: floor.biome,
      bounds: floor.bounds,
      doorways: floor.doorways,
      floorNumber: floor.floorNumber,
      fountainPos: floor.fountainPos,
      label: FLOOR_LABEL_BY_NUMBER[floor.floorNumber],
      name: floor.name,
      regionName: FLOOR_REGION_NAME_BY_BIOME[floor.biome],
      relicPositions: floor.relicPositions,
      rooms,
      treasurePos: floor.treasurePos,
      walls: floor.walls,
    };
  });
}

/**
 * Looks up a single room snapshot and its parent floor map by room ID.
 * @param roomId - Discrete room ID (e.g. `"fire-n"`, `"fire-se"`, `"earth-boss"`)
 * @returns Matching floor and room snapshots, or `undefined` if not found
 */
export function findAdminFloorRoom(
  roomId: string,
): { floor: AdminFloorMapSnapshot; room: AdminFloorRoomSnapshot } | undefined {
  for (const floor of buildAdminFloorMaps()) {
    const room = floor.rooms.find((r) => r.id === roomId);
    if (room) return { floor, room };
  }
  return undefined;
}

/**
 * Copies the player's current character build, progression, gear, and inventory
 * onto a newly initialized Wilds world so teleporting from Haven Town never
 * alters who the player is.
 * @param wildsBase - Newly generated Wilds world state (enemies, loot, NPCs)
 * @param source - Player's current gameplay state
 * @returns Wilds world state preserving the player's exact character
 */
function applyCharacterSnapshot(
  wildsBase: GameplayState,
  source: GameplayState,
): GameplayState {
  return {
    ...wildsBase,
    activeCustomPassives: source.activeCustomPassives,
    affinityPath: source.affinityPath,
    allocatedStats: source.allocatedStats,
    backpack: source.backpack,
    collectedItems: source.collectedItems,
    equippedAbilities: source.equippedAbilities,
    evolutionFormId: source.evolutionFormId,
    evolutionTier: source.evolutionTier,
    evolutionTier2FormId: source.evolutionTier2FormId,
    evolutionTier3FormId: source.evolutionTier3FormId,
    level: source.level,
    pendingEvolutionChoice: source.pendingEvolutionChoice,
    stats: source.stats,
    unspentStatPoints: source.unspentStatPoints,
    wallet: source.wallet,
    weaponArsenal: source.weaponArsenal,
    worldFlags: source.worldFlags,
    xp: source.xp,
    xpToNextLevel: source.xpToNextLevel,
  };
}

/**
 * Clears transient cross-floor projectiles, dashes, and active echoes while
 * relocating any living companions near the teleport landing point.
 * @param gameplay - Current gameplay state to relocate
 * @param spawnPoint - Resolved landing coordinate in the destination room
 * @returns Relocated gameplay state preserving the player's character and run progress
 */
function relocateTransientState(
  gameplay: GameplayState,
  spawnPoint: GridPoint,
): GameplayState {
  const nextCompanions = gameplay.companions.map((companion, idx) => ({
    ...companion,
    position: {
      x: spawnPoint.x + (idx % 2 === 0 ? -1.4 : 1.4),
      y: spawnPoint.y - 0.8 - Math.floor(idx / 2) * 0.9,
    },
  }));
  const nextEvolutionRuntime = gameplay.evolutionRuntime
    ? {
        ...gameplay.evolutionRuntime,
        basaltCrowns: [],
        beats: [],
        citadels: [],
        echoes: [],
        obeliskForm: undefined,
        pendingMovementArrival: undefined,
      }
    : undefined;
  const nextPowerLab = gameplay.powerLab
    ? {
        ...gameplay.powerLab,
        activeBurrow: null,
        activeLeap: null,
        activeMovementEffects: [],
        dashClones: [],
        movementTrailSegments: [],
        rewindBuffer: { ...gameplay.powerLab.rewindBuffer, samples: [] },
      }
    : undefined;

  return {
    ...gameplay,
    activeNpcInteraction: null,
    companions: nextCompanions,
    evolutionRuntime: nextEvolutionRuntime,
    playerProjectiles: [],
    powerLab: nextPowerLab,
    projectiles: [],
  };
}

/**
 * Teleports the player's current character directly into a chosen floor room
 * without changing their level, stats, evolution, items, or weapons.
 * When `options.preserveCurrentRun` is true, the active Wilds run (enemies,
 * defeated encounters, and loot) is kept intact as well.
 * @param roomId - Discrete room ID from `RADIAL_FLOOR_PLANS`
 * @param wildsWorld - Wilds world map data for safe spawn clamping
 * @param existingGameplay - Player's current gameplay state to preserve as-is
 * @param options - Optional run preservation flags
 * @returns Updated gameplay state, safe spawn point, and room metadata (or `null` if unknown)
 */
export function buildAdminRoomTeleportState(
  roomId: string,
  wildsWorld: WorldMapData,
  existingGameplay?: GameplayState,
  options?: AdminRoomTeleportOptions,
): {
  floor: AdminFloorMapSnapshot;
  gameplay: GameplayState;
  room: AdminFloorRoomSnapshot;
  spawnPoint: GridPoint;
} | null {
  const found = findAdminFloorRoom(roomId);
  if (!found) return null;

  const { floor, room } = found;
  const keepCurrentRun = Boolean(
    options?.preserveCurrentRun && existingGameplay,
  );

  let gameplay: GameplayState;
  if (keepCurrentRun && existingGameplay) {
    gameplay = existingGameplay;
  } else {
    const wildsBase = createWildsGameplayState(
      1,
      undefined,
      existingGameplay?.worldFlags ?? {},
      existingGameplay?.wallet ?? {},
      undefined,
      existingGameplay?.backpack,
      PREVIEW_SEED,
      existingGameplay?.weaponArsenal,
    );
    gameplay = existingGameplay
      ? applyCharacterSnapshot(wildsBase, existingGameplay)
      : wildsBase;
  }

  // Keep the landing inside this room, away from living enemies when possible.
  const landings = [0, -6, 6, -3, 3].map((dx) =>
    resolveWorldPosition(
      { x: room.teleportPoint.x + dx, y: room.teleportPoint.y },
      wildsWorld,
      0.42,
      gameplay.defeatedEncounterIds,
    ),
  );
  const spawnPoint =
    landings.find(
      (point) =>
        getDiscreteRoomAtPoint(point)?.id === room.id &&
        gameplay.enemies.every(
          (enemy) =>
            enemy.health <= 0 ||
            Math.hypot(
              enemy.position.x - point.x,
              enemy.position.y - point.y,
            ) >= 3,
        ),
    ) ??
    landings.find((point) => getDiscreteRoomAtPoint(point)?.id === room.id);
  if (!spawnPoint) return null;

  const relocated = relocateTransientState(gameplay, spawnPoint);
  const liveEnemyCount = relocated.enemies.filter(
    (enemy) =>
      enemy.health > 0 &&
      getDiscreteRoomAtPoint(enemy.position)?.id === room.id,
  ).length;

  return {
    floor,
    gameplay: {
      ...relocated,
      runStatus: "playing",
      toast: {
        accentColor: floor.accentColor,
        body: `${floor.label} · ${room.name} (${liveEnemyCount} ${liveEnemyCount === 1 ? "enemy" : "enemies"})`,
        remainingSeconds: 3.5,
        title: `Teleported · ${room.name}`,
      },
    },
    room,
    spawnPoint,
  };
}
