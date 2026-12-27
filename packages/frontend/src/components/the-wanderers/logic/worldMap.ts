import {
  EARTH_FLOOR_PLAN,
  FIRE_FLOOR_PLAN,
  FROST_FLOOR_PLAN,
  getAllRadialFloorWalls,
  getRadialFloorPlanForX,
  RADIAL_FLOOR_HALF_HEIGHT,
} from "./towerRoomLayouts";
import type { GridBounds, GridPoint } from "./wandererSimulation";

/** Outer canvas bounds enclosing the multi-room winding West → East Wilds gauntlet. */
const WORLD_BOUNDS: GridBounds = {
  maxX: 368,
  maxY: RADIAL_FLOOR_HALF_HEIGHT + 6,
  minX: -250,
  minY: -(RADIAL_FLOOR_HALF_HEIGHT + 6),
};

/** Eastern wall boundary separating the Summit Sanctuary (`[266, 288]`) from the Rest Landings. */
export const WILDS_EXIT_MAX_X = 288;

/** Eastern wall boundary enclosing Landing I (between Floor 1 and Floor 2). */
export const WILDS_REST_1_2_MAX_X = 312;

/** Eastern wall boundary enclosing Landing II (between Floor 2 and Floor 3). */
export const WILDS_REST_2_3_MAX_X = 336;

/** Eastern wall boundary enclosing Landing III (between Floor 3 and Floor 4). */
export const WILDS_REST_3_4_MAX_X = 360;

/** Walkable outer envelope of the expanded West → East multi-room gauntlet plus 3 inter-floor Rest Landings. */
export const WILDS_CORRIDOR_BOUNDS: GridBounds = {
  maxX: WILDS_REST_3_4_MAX_X,
  maxY: RADIAL_FLOOR_HALF_HEIGHT,
  minX: -242,
  minY: -RADIAL_FLOOR_HALF_HEIGHT,
};

/** Eastern wall boundary separating the safe Sanctum (`x <= -224`) from Act 1. */
export const WILDS_SANCTUM_MAX_X = -224;

/** Eastern wall boundary separating Act 1 (Earth, Lv. 1–10) from Act 2 (Frost). */
export const WILDS_STAGE_1_MAX_X = -76;

/** Eastern wall boundary separating Act 2 (Frost, Lv. 10–20) from Act 3 (Fire). */
export const WILDS_STAGE_2_MAX_X = 72;

/** Eastern wall boundary separating Act 3 (Fire, Lv. 20–30) from the Astral Threshold Final Boss Chamber. */
export const WILDS_STAGE_3_MAX_X = 228;

/** Eastern wall boundary separating the Astral Threshold Final Boss Chamber from the Exit Home Alcove. */
export const WILDS_FINALE_MAX_X = 266;

/** Thickness of the outer perimeter walls and internal room divider walls (world units). */
export const WILDS_WALL_THICKNESS = 1.25;

/** Half-width (along `Y`) of each wide open archway cut through a vertical divider wall. */
export const WILDS_GATE_HALF_WIDTH = 4.2;

/** Elemental biome family for the three progressive Wilds acts. */
export type BiomeElement = "earth" | "fire" | "frost";

/** Archetype role of one distinct linear room inside the Wilds gauntlet. */
export type WorldRoomKind =
  "boss" | "combat" | "exit" | "fountain" | "rest" | "sanctum" | "treasure";

/** Descriptor for one distinct room traversed along the West → East gauntlet. */
export interface WorldRoomDescriptor {
  biome?: BiomeElement;
  id: string;
  kind: WorldRoomKind;
  maxX: number;
  maxY: number;
  minX: number;
  minY: number;
  name: string;
}

/** Solid interior partition wall creating chicanes, flanks, and line-of-sight cover inside rooms. */
export interface WorldWallSegment {
  biome?: BiomeElement;
  from: GridPoint;
  id: string;
  to: GridPoint;
}

/**
 * Twenty spacious, varied rooms from far-left Sanctum to far-right Exit Home Gate.
 * Each room has its own distinct width and North/South height (`minY..maxY`),
 * staggered doorway heights so exits never line up in a straight line, and
 * interior chicane walls inside combat rooms.
 */
export const WILDS_ROOMS: readonly WorldRoomDescriptor[] = [
  {
    id: "room-sanctum",
    kind: "sanctum",
    maxX: WILDS_SANCTUM_MAX_X,
    maxY: 6.5,
    minX: WILDS_CORRIDOR_BOUNDS.minX,
    minY: -6.5,
    name: "Origin Clearing",
  },
  // === Act 1 · Mossroot Hollow (Earth, Lv. 1–10) ===
  {
    biome: "earth",
    id: "room-earth-1",
    kind: "combat",
    maxX: -198,
    maxY: 22,
    minX: WILDS_SANCTUM_MAX_X,
    minY: -15,
    name: "Mossy Threshold",
  },
  {
    biome: "earth",
    id: "room-earth-2",
    kind: "treasure",
    maxX: -176,
    maxY: 16,
    minX: -198,
    minY: -22,
    name: "Root Armory",
  },
  {
    biome: "earth",
    id: "room-earth-3",
    kind: "combat",
    maxX: -148,
    maxY: 22,
    minX: -176,
    minY: -22,
    name: "Bramble Thicket",
  },
  {
    biome: "earth",
    id: "room-earth-4",
    kind: "fountain",
    maxX: -128,
    maxY: 22,
    minX: -148,
    minY: -12,
    name: "Spring of Roots",
  },
  {
    biome: "earth",
    id: "room-earth-5",
    kind: "combat",
    maxX: -102,
    maxY: 20,
    minX: -128,
    minY: -22,
    name: "Hollow Ambush",
  },
  {
    biome: "earth",
    id: "room-earth-boss",
    kind: "boss",
    maxX: WILDS_STAGE_1_MAX_X,
    maxY: 22,
    minX: -102,
    minY: -22,
    name: "Mossroot Sanctum",
  },
  // === Act 2 · Frostspire Reach (Frost, Lv. 10–20) ===
  {
    biome: "frost",
    id: "room-frost-1",
    kind: "combat",
    maxX: -50,
    maxY: 22,
    minX: WILDS_STAGE_1_MAX_X,
    minY: -20,
    name: "Rime Entryway",
  },
  {
    biome: "frost",
    id: "room-frost-2",
    kind: "treasure",
    maxX: -28,
    maxY: 20,
    minX: -50,
    minY: -16,
    name: "Crystal Vault",
  },
  {
    biome: "frost",
    id: "room-frost-3",
    kind: "combat",
    maxX: 2,
    maxY: 22,
    minX: -28,
    minY: -22,
    name: "Glacial Crossing",
  },
  {
    biome: "frost",
    id: "room-frost-4",
    kind: "fountain",
    maxX: 22,
    maxY: 22,
    minX: 2,
    minY: -13,
    name: "Frostwell Spring",
  },
  {
    biome: "frost",
    id: "room-frost-5",
    kind: "combat",
    maxX: 46,
    maxY: 20,
    minX: 22,
    minY: -22,
    name: "Permafrost Bastion",
  },
  {
    biome: "frost",
    id: "room-frost-boss",
    kind: "boss",
    maxX: WILDS_STAGE_2_MAX_X,
    maxY: 22,
    minX: 46,
    minY: -22,
    name: "Frostspire Throne",
  },
  // === Act 3 · Ember Caldera (Fire, Lv. 20–30) ===
  {
    biome: "fire",
    id: "room-fire-1",
    kind: "combat",
    maxX: 98,
    maxY: 18,
    minX: WILDS_STAGE_2_MAX_X,
    minY: -22,
    name: "Ash Gatehouse",
  },
  {
    biome: "fire",
    id: "room-fire-2",
    kind: "treasure",
    maxX: 120,
    maxY: 22,
    minX: 98,
    minY: -18,
    name: "Slag Treasury",
  },
  {
    biome: "fire",
    id: "room-fire-3",
    kind: "combat",
    maxX: 150,
    maxY: 22,
    minX: 120,
    minY: -22,
    name: "Magma Tunnels",
  },
  {
    biome: "fire",
    id: "room-fire-4",
    kind: "fountain",
    maxX: 172,
    maxY: 16,
    minX: 150,
    minY: -22,
    name: "Ember Bathhouse",
  },
  {
    biome: "fire",
    id: "room-fire-5",
    kind: "combat",
    maxX: 200,
    maxY: 22,
    minX: 172,
    minY: -22,
    name: "Brimstone Crucible",
  },
  {
    biome: "fire",
    id: "room-fire-boss",
    kind: "boss",
    maxX: WILDS_STAGE_3_MAX_X,
    maxY: 22,
    minX: 200,
    minY: -22,
    name: "Caldera Crown",
  },
  {
    id: "room-final-boss",
    kind: "boss",
    maxX: WILDS_FINALE_MAX_X,
    maxY: 22,
    minX: WILDS_STAGE_3_MAX_X,
    minY: -22,
    name: "Astral Threshold",
  },
  {
    id: "room-exit",
    kind: "exit",
    maxX: WILDS_EXIT_MAX_X,
    maxY: 16,
    minX: WILDS_FINALE_MAX_X,
    minY: -16,
    name: "Haven Return Gate",
  },
  // === Inter-Floor Breathing-Room Sanctuaries (between Tower Floors) ===
  {
    id: "room-rest-1-2",
    kind: "rest",
    maxX: WILDS_REST_1_2_MAX_X,
    maxY: 7.5,
    minX: WILDS_EXIT_MAX_X,
    minY: -7.5,
    name: "Moss-Frost Landing",
  },
  {
    id: "room-rest-2-3",
    kind: "rest",
    maxX: WILDS_REST_2_3_MAX_X,
    maxY: 7.5,
    minX: WILDS_REST_1_2_MAX_X,
    minY: -7.5,
    name: "Frost-Ember Landing",
  },
  {
    id: "room-rest-3-4",
    kind: "rest",
    maxX: WILDS_REST_3_4_MAX_X,
    maxY: 7.5,
    minX: WILDS_REST_2_3_MAX_X,
    minY: -7.5,
    name: "Threshold Landing",
  },
];

/** Staggered doorway `centerY` per room divider so no two consecutive exits form a straight line. */
const GATE_CENTER_Y_BY_INDEX: readonly number[] = [
  -5.5, // 0: Sanctum -> 1A (South-East)
  8.0, // 1: 1A -> 1B (North-East)
  -12.0, // 2: 1B -> 1C (Deep South)
  11.5, // 3: 1C -> 1D (High North)
  0, // 4: 1D -> 1E (Mid-South)
  -8, // 5: 1E -> 1F Boss (South)
  -8.5, // 6: Act Gate 1 -> 2A (South)
  10.0, // 7: 2A -> 2B (North)
  -7.5, // 8: 2B -> 2C (South)
  11.5, // 9: 2C -> 2D (High North)
  -5.0, // 10: 2D -> 2E (Mid-South)
  -8, // 11: 2E -> 2F Boss (Deep South)
  8.5, // 12: Act Gate 2 -> 3A (North)
  -9.5, // 13: 3A -> 3B (South)
  11.5, // 14: 3B -> 3C (High North)
  -11.0, // 15: 3C -> 3D (Deep South)
  0, // 16: 3D -> 3E (Upper Mid)
  -8, // 17: 3E -> 3F Boss (Deep South)
  6.0, // 18: Act Gate 3 -> Astral Threshold (Upper Mid)
  -6.5, // 19: Final Boss Gate -> Exit Sanctuary (Lower Mid)
  2.5, // 20: Solid wall between Summit & Landing I
  -2.5, // 21: Solid wall between Landing I & Landing II
  3.0, // 22: Solid wall between Landing II & Landing III
];

/** Interior chicane & bastion walls forcing curved traversal and tactical flanking inside combat rooms. */
export const WILDS_INTERIOR_WALLS: readonly WorldWallSegment[] = [
  // Act 1 Earth
  {
    biome: "earth",
    from: { x: -211, y: -2 },
    id: "chicane-earth-1",
    to: { x: -211, y: 6 },
  },
  {
    biome: "earth",
    from: { x: -166, y: -8 },
    id: "chicane-earth-3a",
    to: { x: -166, y: 1.5 },
  },
  {
    biome: "earth",
    from: { x: -157, y: -1.5 },
    id: "chicane-earth-3b",
    to: { x: -157, y: 9 },
  },
  {
    biome: "earth",
    from: { x: -115, y: -4 },
    id: "chicane-earth-5",
    to: { x: -115, y: 7 },
  },
  // Act 2 Frost
  {
    biome: "frost",
    from: { x: -63, y: -4.5 },
    id: "chicane-frost-1",
    to: { x: -63, y: 11 },
  },
  {
    biome: "frost",
    from: { x: -13, y: -22 },
    id: "chicane-frost-3",
    to: { x: -13, y: -1.5 },
  },
  {
    biome: "frost",
    from: { x: 34, y: -9 },
    id: "chicane-frost-5",
    to: { x: 34, y: 5 },
  },
  // Act 3 Fire
  {
    biome: "fire",
    from: { x: 85, y: -5.5 },
    id: "chicane-fire-1",
    to: { x: 85, y: 10 },
  },
  {
    biome: "fire",
    from: { x: 130, y: -1.5 },
    id: "chicane-fire-3a",
    to: { x: 130, y: 9 },
  },
  {
    biome: "fire",
    from: { x: 140, y: -9 },
    id: "chicane-fire-3b",
    to: { x: 140, y: 1.5 },
  },
  {
    biome: "fire",
    from: { x: 186, y: -6 },
    id: "chicane-fire-5",
    to: { x: 186, y: 7 },
  },
];

/** Descriptor for a doorway archway embedded in a vertical room/act divider wall. */
export interface DividerGateDescriptor {
  /** Accent color for the doorway threshold, pillars, and optional boss seal. */
  accentColor: string;
  /** Vertical world Y center of this doorway opening (staggered so exits never align in a straight line). */
  centerY: number;
  /** Display label of the next Tower floor reached by ascending these stairs. */
  destinationFloorLabel?: string;
  /** Stage biome before this gate (undefined for Sanctum entry). */
  fromBiome?: BiomeElement;
  /** Half-width (in world units along `Y`) of the doorway opening. */
  halfWidth: number;
  /** Unique gate identifier. */
  id: string;
  /** Marks a solid inter-floor Tower wall crossed strictly via a Staircase Portal. */
  isFloorBoundary?: boolean;
  /** Marks a boss-guarded ascending staircase leading higher in the Tower. */
  isStaircase?: boolean;
  /** Label shown on a sealed boss barrier explaining which boss unseals it. */
  lockLabel: string;
  /** Maximum Y extent of this vertical divider wall (spanning the taller of the two adjacent rooms). */
  maxY: number;
  /** Minimum Y extent of this vertical divider wall (spanning the deeper of the two adjacent rooms). */
  minY: number;
  /** Boss `encounterId` required to unseal this gate (`undefined` = always open room archway). */
  requiredEncounterId?: string;
  /** Stage biome beyond this gate (undefined for Exit Home alcove). */
  toBiome?: BiomeElement;
  /** Stone color for the gate's flanking pillars. */
  wallColor: string;
  /** World X coordinate of the vertical divider wall hosting this gate. */
  wallX: number;
}

/** Metadata describing which vertical Tower floor corresponds to a world X coordinate. */
export interface TowerFloorInfo {
  accentColor: string;
  floorNumber: number;
  /** True when the player is resting inside an inter-floor breathing-room landing. */
  isRestLanding?: boolean;
  levelRange: string;
  name: string;
  shortLabel: string;
  themeLabel: string;
}

/**
 * Resolves the Tower floor metadata for a given world X coordinate along the ascent.
 * @param x - World X coordinate inside the Tower
 * @returns Tower floor descriptor for HUD badges and ascent transitions
 */
export function getTowerFloorForX(x: number): TowerFloorInfo {
  if (x <= WILDS_SANCTUM_MAX_X) {
    return {
      accentColor: "#a78bfa",
      floorNumber: 0,
      levelRange: "Safe",
      name: "Tower Base",
      shortLabel: "BASE",
      themeLabel: "Entry Hall",
    };
  }
  if (x <= WILDS_STAGE_1_MAX_X) {
    return {
      accentColor: "#22c55e",
      floorNumber: 1,
      levelRange: "Lv. 1–10",
      name: "Mossroot Hollow",
      shortLabel: "FLOOR 1",
      themeLabel: "Earth",
    };
  }
  if (x <= WILDS_STAGE_2_MAX_X) {
    return {
      accentColor: "#38bdf8",
      floorNumber: 2,
      levelRange: "Lv. 10–20",
      name: "Frostspire Reach",
      shortLabel: "FLOOR 2",
      themeLabel: "Frost",
    };
  }
  if (x <= WILDS_STAGE_3_MAX_X) {
    return {
      accentColor: "#f97316",
      floorNumber: 3,
      levelRange: "Lv. 20–30",
      name: "Ember Caldera",
      shortLabel: "FLOOR 3",
      themeLabel: "Fire",
    };
  }
  if (x <= WILDS_FINALE_MAX_X) {
    return {
      accentColor: "#a855f7",
      floorNumber: 4,
      levelRange: "Lv. 30",
      name: "Astral Threshold",
      shortLabel: "FLOOR 4",
      themeLabel: "Summit",
    };
  }
  if (x <= WILDS_EXIT_MAX_X) {
    return {
      accentColor: "#10b981",
      floorNumber: 5,
      levelRange: "Cleared",
      name: "Summit Sanctuary",
      shortLabel: "SUMMIT",
      themeLabel: "Return Gate",
    };
  }
  if (x <= WILDS_REST_1_2_MAX_X) {
    return {
      accentColor: "#38bdf8",
      floorNumber: 1,
      isRestLanding: true,
      levelRange: "Safe",
      name: "Moss-Frost Landing",
      shortLabel: "LANDING 1",
      themeLabel: "Rest Sanctuary",
    };
  }
  if (x <= WILDS_REST_2_3_MAX_X) {
    return {
      accentColor: "#f97316",
      floorNumber: 2,
      isRestLanding: true,
      levelRange: "Safe",
      name: "Frost-Ember Landing",
      shortLabel: "LANDING 2",
      themeLabel: "Rest Sanctuary",
    };
  }
  return {
    accentColor: "#a855f7",
    floorNumber: 3,
    isRestLanding: true,
    levelRange: "Safe",
    name: "Threshold Landing",
    shortLabel: "LANDING 3",
    themeLabel: "Rest Sanctuary",
  };
}

/**
 * Returns the exact stone-wall X/Y corridor envelope of the active Tower Floor
 * containing `x` so adjacent floors never bleed onto screen or minimap.
 * @param x - World X coordinate inside the Tower
 * @returns Walkable corridor bounds of the active Tower Floor
 */
export function getTowerFloorCorridorBoundsForX(x: number): GridBounds {
  if (x <= WILDS_SANCTUM_MAX_X) {
    return {
      maxX: WILDS_SANCTUM_MAX_X,
      maxY: 6.5,
      minX: WILDS_CORRIDOR_BOUNDS.minX,
      minY: -6.5,
    };
  }
  if (x <= WILDS_STAGE_1_MAX_X) {
    return {
      maxX: WILDS_STAGE_1_MAX_X,
      maxY: RADIAL_FLOOR_HALF_HEIGHT,
      minX: WILDS_SANCTUM_MAX_X,
      minY: -RADIAL_FLOOR_HALF_HEIGHT,
    };
  }
  if (x <= WILDS_STAGE_2_MAX_X) {
    return {
      maxX: WILDS_STAGE_2_MAX_X,
      maxY: RADIAL_FLOOR_HALF_HEIGHT,
      minX: WILDS_STAGE_1_MAX_X,
      minY: -RADIAL_FLOOR_HALF_HEIGHT,
    };
  }
  if (x <= WILDS_STAGE_3_MAX_X) {
    return {
      maxX: WILDS_STAGE_3_MAX_X,
      maxY: RADIAL_FLOOR_HALF_HEIGHT,
      minX: WILDS_STAGE_2_MAX_X,
      minY: -RADIAL_FLOOR_HALF_HEIGHT,
    };
  }
  if (x <= WILDS_FINALE_MAX_X) {
    return {
      maxX: WILDS_FINALE_MAX_X,
      maxY: 22,
      minX: WILDS_STAGE_3_MAX_X,
      minY: -22,
    };
  }
  if (x <= WILDS_EXIT_MAX_X) {
    return {
      maxX: WILDS_EXIT_MAX_X,
      maxY: 16,
      minX: WILDS_FINALE_MAX_X,
      minY: -16,
    };
  }
  if (x <= WILDS_REST_1_2_MAX_X) {
    return {
      maxX: WILDS_REST_1_2_MAX_X,
      maxY: 7.5,
      minX: WILDS_EXIT_MAX_X,
      minY: -7.5,
    };
  }
  if (x <= WILDS_REST_2_3_MAX_X) {
    return {
      maxX: WILDS_REST_2_3_MAX_X,
      maxY: 7.5,
      minX: WILDS_REST_1_2_MAX_X,
      minY: -7.5,
    };
  }
  return {
    maxX: WILDS_REST_3_4_MAX_X,
    maxY: 7.5,
    minX: WILDS_REST_2_3_MAX_X,
    minY: -7.5,
  };
}

/**
 * Returns camera-clamp bounds for the active Tower Floor (including a modest
 * exterior stone-wall / sky-void margin) so the camera stays locked to one floor.
 * @param x - World X coordinate inside the Tower
 * @returns Camera bounds for `stepCamera`
 */
export function getTowerFloorCameraBoundsForX(x: number): GridBounds {
  const floor = getTowerFloorCorridorBoundsForX(x);
  return {
    maxX: floor.maxX + 5.5,
    maxY: floor.maxY + 5.5,
    minX: floor.minX - 5.5,
    minY: floor.minY - 5.5,
  };
}

/** Descriptor for an Ascending Staircase Portal connecting one Tower Floor to the next. */
export interface TowerStaircasePortal {
  accentColor: string;
  destinationFloorLabel: string;
  destinationFloorNumber: number;
  destinationPoint: GridPoint;
  fromFloorNumber: number;
  id: string;
  /** True when this staircase leads into an inter-floor resting sanctuary instead of direct combat. */
  isRestDestination?: boolean;
  lockLabel?: string;
  position: GridPoint;
  promptLabel: string;
  requiredEncounterId?: string;
  title: string;
}

/**
 * Ascending Staircase Portals carrying players vertically from the Tower Base
 * through Floor 1 (Earth), Rest Landing I, Floor 2 (Frost), Rest Landing II,
 * Floor 3 (Fire), Rest Landing III, Floor 4 (Astral), and the Summit.
 */
export const TOWER_STAIRCASE_PORTALS: readonly TowerStaircasePortal[] = [
  {
    accentColor: "#22c55e",
    destinationFloorLabel: "Floor 1 · Mossroot Hollow",
    destinationFloorNumber: 1,
    destinationPoint: { ...EARTH_FLOOR_PLAN.entrySpawn },
    fromFloorNumber: 0,
    id: "npc-stairs-floor-1",
    position: { x: -227.4, y: 0 },
    promptLabel: "Ascend · Floor 1 · Mossroot Hollow",
    title: "Floor 1 Staircase",
  },
  {
    accentColor: "#38bdf8",
    destinationFloorLabel: "Moss-Frost Landing · Rest",
    destinationFloorNumber: 1,
    destinationPoint: { x: 291.8, y: 0 },
    fromFloorNumber: 1,
    id: "npc-stairs-floor-2",
    isRestDestination: true,
    lockLabel: "Defeat Mossroot Golem (Lv. 10)",
    position: { ...EARTH_FLOOR_PLAN.bossStairsPos },
    promptLabel: "Ascend · Resting Landing",
    requiredEncounterId: "boss-meadow-golem",
    title: "Moss-Frost Landing Stairs",
  },
  {
    accentColor: "#38bdf8",
    destinationFloorLabel: "Floor 2 · Frostspire Reach",
    destinationFloorNumber: 2,
    destinationPoint: { ...FROST_FLOOR_PLAN.entrySpawn },
    fromFloorNumber: 1,
    id: "npc-stairs-landing-1-2",
    position: { x: 308.6, y: 0 },
    promptLabel: "Ascend · Floor 2 · Frostspire Reach",
    requiredEncounterId: "boss-meadow-golem",
    title: "Floor 2 Staircase",
  },
  {
    accentColor: "#f97316",
    destinationFloorLabel: "Frost-Ember Landing · Rest",
    destinationFloorNumber: 2,
    destinationPoint: { x: 315.8, y: 0 },
    fromFloorNumber: 2,
    id: "npc-stairs-floor-3",
    isRestDestination: true,
    lockLabel: "Defeat Frostbound Monolith (Lv. 20)",
    position: { ...FROST_FLOOR_PLAN.bossStairsPos },
    promptLabel: "Ascend · Resting Landing",
    requiredEncounterId: "boss-frost-colossus",
    title: "Frost-Ember Landing Stairs",
  },
  {
    accentColor: "#f97316",
    destinationFloorLabel: "Floor 3 · Ember Caldera",
    destinationFloorNumber: 3,
    destinationPoint: { ...FIRE_FLOOR_PLAN.entrySpawn },
    fromFloorNumber: 2,
    id: "npc-stairs-landing-2-3",
    position: { x: 332.6, y: 0 },
    promptLabel: "Ascend · Floor 3 · Ember Caldera",
    requiredEncounterId: "boss-frost-colossus",
    title: "Floor 3 Staircase",
  },
  {
    accentColor: "#a855f7",
    destinationFloorLabel: "Threshold Landing · Rest",
    destinationFloorNumber: 3,
    destinationPoint: { x: 339.8, y: 0 },
    fromFloorNumber: 3,
    id: "npc-stairs-floor-4",
    isRestDestination: true,
    lockLabel: "Defeat Cinder Wyrm (Lv. 30)",
    position: { ...FIRE_FLOOR_PLAN.bossStairsPos },
    promptLabel: "Ascend · Resting Landing",
    requiredEncounterId: "boss-ember-wyrm",
    title: "Threshold Landing Stairs",
  },
  {
    accentColor: "#a855f7",
    destinationFloorLabel: "Floor 4 · Astral Threshold",
    destinationFloorNumber: 4,
    destinationPoint: { x: 231.8, y: 0 },
    fromFloorNumber: 3,
    id: "npc-stairs-landing-3-4",
    position: { x: 356.6, y: 0 },
    promptLabel: "Ascend · Floor 4 · Astral Threshold",
    requiredEncounterId: "boss-ember-wyrm",
    title: "Summit Threshold Stairs",
  },
  {
    accentColor: "#10b981",
    destinationFloorLabel: "Tower Summit · Return Gate",
    destinationFloorNumber: 5,
    destinationPoint: { x: 270.2, y: 0 },
    fromFloorNumber: 4,
    id: "npc-stairs-summit",
    lockLabel: "Defeat Astral Archon (Lv. 30)",
    position: { x: 262.6, y: 0 },
    promptLabel: "Ascend · Tower Summit",
    requiredEncounterId: "boss-final-archon",
    title: "Summit Sanctuary Stairs",
  },
];

/**
 * Returns true when a `TowerStaircasePortal` is unsealed and ready to ascend.
 * @param portal - Staircase portal descriptor
 * @param defeatedEncounterIds - Defeated boss encounter IDs in the current run
 * @returns True if unlocked
 */
export function isTowerStaircaseUnlocked(
  portal: TowerStaircasePortal,
  defeatedEncounterIds?: readonly string[],
): boolean {
  if (!portal.requiredEncounterId) return true;
  if (!defeatedEncounterIds || defeatedEncounterIds.length === 0) return false;
  return defeatedEncounterIds.includes(portal.requiredEncounterId);
}

/**
 * Formats a biome/region name with its Tower Floor prefix for UI headers
 * without altering the canonical biome name used by audio routing.
 * @param regionName - Canonical region name from `getRegionName`
 * @returns Tower-formatted display label
 */
export function formatTowerRegionLabel(regionName: string): string {
  if (regionName === "Origin Clearing") return "Tower Base · Entry Hall";
  if (regionName === "Mossroot Hollow") return "Floor 1 · Mossroot Hollow";
  if (regionName === "Frostspire Reach") return "Floor 2 · Frostspire Reach";
  if (regionName === "Ember Caldera") return "Floor 3 · Ember Caldera";
  if (regionName === "Astral Threshold") return "Floor 4 · Astral Threshold";
  if (regionName === "Haven Return Gate") return "Tower Summit · Return Gate";
  if (regionName === "Moss-Frost Landing") {
    return "Landing I · Moss-Frost Sanctuary";
  }
  if (regionName === "Frost-Ember Landing") {
    return "Landing II · Frost-Ember Sanctuary";
  }
  if (regionName === "Threshold Landing") {
    return "Landing III · Threshold Sanctuary";
  }
  return regionName;
}

function getBiomeGateColors(biome?: BiomeElement): {
  accentColor: string;
  wallColor: string;
} {
  if (biome === "frost") {
    return { accentColor: "#38bdf8", wallColor: "#5b89a8" };
  }
  if (biome === "fire") {
    return { accentColor: "#ea580c", wallColor: "#7c4738" };
  }
  return { accentColor: "#366931", wallColor: "#6d785b" };
}

/**
 * All 19 vertical room/act divider archways along the West → East gauntlet:
 * - 16 intermediate room archways are ALWAYS OPEN at staggered `centerY` positions.
 * - 3 Act Boss exit gates (`-76`, `72`, `228`) unseal upon defeating the Lv. 10 / 20 / 30 boss.
 */
export const WILDS_DIVIDER_GATES: readonly DividerGateDescriptor[] =
  WILDS_ROOMS.slice(0, -1).map((room, idx) => {
    const nextRoom = WILDS_ROOMS[idx + 1];
    const wallX = room.maxX;
    const centerY = GATE_CENTER_Y_BY_INDEX[idx] ?? 0;
    const minY = Math.min(room.minY, nextRoom?.minY ?? room.minY);
    const maxY = Math.max(room.maxY, nextRoom?.maxY ?? room.maxY);

    if (wallX === WILDS_SANCTUM_MAX_X) {
      return {
        accentColor: "#22c55e",
        centerY,
        destinationFloorLabel: "Floor 1 · Mossroot Hollow",
        halfWidth: WILDS_GATE_HALF_WIDTH,
        id: "gate-sanctum-to-earth",
        isFloorBoundary: true,
        lockLabel: "Ascend Floor 1 Staircase Portal",
        maxY,
        minY,
        toBiome: "earth",
        wallColor: "#6d785b",
        wallX,
      };
    }
    if (wallX === WILDS_STAGE_1_MAX_X) {
      return {
        accentColor: "#38bdf8",
        centerY,
        destinationFloorLabel: "Floor 2 · Frostspire Reach",
        fromBiome: "earth",
        halfWidth: WILDS_GATE_HALF_WIDTH,
        id: "gate-earth-to-frost",
        isFloorBoundary: true,
        isStaircase: true,
        lockLabel: "Defeat Mossroot Golem (Lv. 10) to Ascend",
        maxY,
        minY,
        requiredEncounterId: "boss-meadow-golem",
        toBiome: "frost",
        wallColor: "#5b89a8",
        wallX,
      };
    }
    if (wallX === WILDS_STAGE_2_MAX_X) {
      return {
        accentColor: "#ea580c",
        centerY,
        destinationFloorLabel: "Floor 3 · Ember Caldera",
        fromBiome: "frost",
        halfWidth: WILDS_GATE_HALF_WIDTH,
        id: "gate-frost-to-fire",
        isFloorBoundary: true,
        isStaircase: true,
        lockLabel: "Defeat Frostbound Monolith (Lv. 20) to Ascend",
        maxY,
        minY,
        requiredEncounterId: "boss-frost-colossus",
        toBiome: "fire",
        wallColor: "#7c4738",
        wallX,
      };
    }
    if (wallX === WILDS_STAGE_3_MAX_X) {
      return {
        accentColor: "#7c3aed",
        centerY,
        destinationFloorLabel: "Floor 4 · Astral Threshold",
        fromBiome: "fire",
        halfWidth: WILDS_GATE_HALF_WIDTH,
        id: "gate-fire-to-finale",
        isFloorBoundary: true,
        isStaircase: true,
        lockLabel: "Defeat Cinder Wyrm (Lv. 30) to Ascend",
        maxY,
        minY,
        requiredEncounterId: "boss-ember-wyrm",
        wallColor: "#5b487a",
        wallX,
      };
    }
    if (wallX === WILDS_FINALE_MAX_X) {
      return {
        accentColor: "#10b981",
        centerY,
        destinationFloorLabel: "Tower Summit Sanctuary",
        halfWidth: WILDS_GATE_HALF_WIDTH,
        id: "gate-finale-to-exit",
        isFloorBoundary: true,
        isStaircase: true,
        lockLabel: "Defeat Astral Archon (Lv. 30) to Ascend",
        maxY,
        minY,
        requiredEncounterId: "boss-final-archon",
        wallColor: "#4b7b67",
        wallX,
      };
    }
    if (
      wallX === WILDS_EXIT_MAX_X ||
      wallX === WILDS_REST_1_2_MAX_X ||
      wallX === WILDS_REST_2_3_MAX_X
    ) {
      return {
        accentColor: "#a855f7",
        centerY,
        halfWidth: WILDS_GATE_HALF_WIDTH,
        id: `wall-rest-boundary-${wallX}`,
        isFloorBoundary: true,
        lockLabel: "Ascend Staircase Portal",
        maxY,
        minY,
        wallColor: "#6d785b",
        wallX,
      };
    }

    const palette = getBiomeGateColors(nextRoom?.biome ?? room.biome);
    return {
      accentColor: palette.accentColor,
      centerY,
      fromBiome: room.biome,
      halfWidth: WILDS_GATE_HALF_WIDTH,
      id: `arch-${room.id}-to-${nextRoom?.id ?? "next"}`,
      lockLabel: nextRoom?.name ?? "Next Room",
      maxY,
      minY,
      toBiome: nextRoom?.biome,
      wallColor: palette.wallColor,
      wallX,
    };
  });

/**
 * Returns true when `gate` is walkable (either an always-open room archway or a boss gate whose boss is defeated).
 * @param gate - Progression gate descriptor
 * @param defeatedEncounterIds - Encounter IDs defeated in the current run
 * @returns True when players can pass through the gate
 */
export function isDividerGateUnlocked(
  gate: DividerGateDescriptor,
  defeatedEncounterIds?: readonly string[],
): boolean {
  if (!gate.requiredEncounterId) return true;
  if (!defeatedEncounterIds || defeatedEncounterIds.length === 0) return false;
  return defeatedEncounterIds.includes(gate.requiredEncounterId);
}

/**
 * Returns the world center coordinate of a vertical divider gate.
 * @param gate - Progression gate descriptor
 * @returns Center doorway point `(wallX, centerY)`
 */
export function getDividerGateCenter(gate: DividerGateDescriptor): GridPoint {
  return { x: gate.wallX, y: gate.centerY };
}

/**
 * Returns the distinct `WorldRoomDescriptor` containing `point`, or `undefined` outside the corridor.
 * @param point - World coordinate
 * @returns Owning room descriptor
 */
export function getRoomAtPoint(
  point: GridPoint,
): WorldRoomDescriptor | undefined {
  let lo = 0;
  let hi = WILDS_ROOMS.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const room = WILDS_ROOMS[mid];
    if (!room) break;
    if (point.x < room.minX) {
      hi = mid - 1;
    } else if (point.x > room.maxX) {
      lo = mid + 1;
    } else {
      return room;
    }
  }
  return undefined;
}

/** Canonical center positions for each Act Boss centered inside its boss room. */
export const BIOME_BOSS_CENTERS: Record<BiomeElement, GridPoint> = {
  earth: { ...EARTH_FLOOR_PLAN.bossCenter },
  fire: { ...FIRE_FLOOR_PLAN.bossCenter },
  frost: { ...FROST_FLOOR_PLAN.bossCenter },
};

/** Canonical center position for the Pinnacle Level 30 Final Boss (Astral Archon). */
export const FINALE_BOSS_CENTER: GridPoint = { x: 247, y: 0 };

/** Procedural ground texture style painted inside each region's clipped cell. */
export type ZoneTextureKind = "glacial" | "mossy" | "parchment" | "volcanic";

/** Procedural micro-scatter style baked inside each region instead of uniform grass. */
export type ZoneScatterKind =
  "ember-flecks" | "grass-tufts" | "none" | "snow-crystals";

/** Data-driven visual theme for a single region's underlying ground look & feel. */
export interface ZoneTerrainTheme {
  baseFill: string;
  borderColor: string;
  borderGlowColor: string;
  detailColor: string;
  highlightColor: string;
  scatterKind: ZoneScatterKind;
  textureKind: ZoneTextureKind;
  trailColor: string;
  trailEdgeColor: string;
}

/** Canonical per-region terrain themes powering both the main canvas and minimap. */
export const ZONE_TERRAIN_THEMES: Record<
  "earth" | "fire" | "frost" | "origin",
  ZoneTerrainTheme
> = {
  earth: {
    baseFill: "#b8ce9b",
    borderColor: "#366931",
    borderGlowColor: "#2a5426",
    detailColor: "rgba(63, 98, 42, 0.34)",
    highlightColor: "rgba(218, 236, 179, 0.6)",
    scatterKind: "grass-tufts",
    textureKind: "mossy",
    trailColor: "#d6c096",
    trailEdgeColor: "rgba(92, 74, 46, 0.42)",
  },
  fire: {
    baseFill: "#dfa382",
    borderColor: "#a83618",
    borderGlowColor: "#7a230e",
    detailColor: "rgba(74, 34, 24, 0.4)",
    highlightColor: "rgba(251, 146, 60, 0.72)",
    scatterKind: "ember-flecks",
    textureKind: "volcanic",
    trailColor: "#8c614f",
    trailEdgeColor: "rgba(58, 30, 22, 0.55)",
  },
  frost: {
    baseFill: "#c2e1f2",
    borderColor: "#1d6f9e",
    borderGlowColor: "#16577d",
    detailColor: "rgba(40, 122, 163, 0.32)",
    highlightColor: "rgba(244, 251, 255, 0.85)",
    scatterKind: "snow-crystals",
    textureKind: "glacial",
    trailColor: "#eaf5fb",
    trailEdgeColor: "rgba(68, 132, 170, 0.45)",
  },
  origin: {
    baseFill: "#f5eedc",
    borderColor: "#b07f38",
    borderGlowColor: "#cfa35c",
    detailColor: "rgba(148, 114, 62, 0.24)",
    highlightColor: "rgba(255, 251, 238, 0.78)",
    scatterKind: "none",
    textureKind: "parchment",
    trailColor: "#e4d7b7",
    trailEdgeColor: "rgba(138, 112, 74, 0.34)",
  },
};

/**
 * Resolves the `ZoneTerrainTheme` for any landmark (falling back to `origin`).
 * @param style - Landmark `zoneStyle`
 * @returns Matching terrain theme descriptor
 */
export function getZoneTerrainTheme(
  style: WorldZoneStyle | undefined,
): ZoneTerrainTheme {
  if (style === "fire" || style === "frost" || style === "earth") {
    return ZONE_TERRAIN_THEMES[style];
  }
  return ZONE_TERRAIN_THEMES.origin;
}

/** Visual biome motif used for subtle cartographic zone styling. */
export type WorldZoneStyle =
  | "astral"
  | "cinder"
  | "clockwork"
  | "earth"
  | "fire"
  | "frost"
  | "grove"
  | "meadow"
  | "origin"
  | "pond"
  | "ruins"
  | "silk";

/** Named area shown on the minimap, zone borders, and region tag. */
export interface WorldLandmark {
  biomeElement?: BiomeElement;
  borderColor?: string;
  color: string;
  fillColor?: string;
  id: string;
  labelPoint?: GridPoint;
  maxX?: number;
  minX?: number;
  name: string;
  point: GridPoint;
  radius: number;
  zoneStyle?: WorldZoneStyle;
}

/** Exact non-overlapping convex polygon cell delineating one world zone. */
export interface WorldZoneCell {
  landmark: WorldLandmark;
  polygon: GridPoint[];
}

/** Soft organic ground patch painted underneath paths and props. */
interface MeadowPatch {
  color: string;
  radiusX: number;
  radiusY: number;
  rotation: number;
  x: number;
  y: number;
}

/** Walkable dirt/stone trail connecting landmarks across the map. */
interface WorldPath {
  points: GridPoint[];
  width: number;
}

/** Decorative and/or solid prop depth-sorted with the player character. */
export interface WorldProp {
  biome?: BiomeElement;
  collisionRadius: number;
  kind:
    | "bush"
    | "crystal"
    | "flower"
    | "pillar"
    | "pine"
    | "rock"
    | "signpost"
    | "tree";
  scale: number;
  tint: string;
  x: number;
  y: number;
}

/** Scenic water feature with an optional wooden footbridge across it. */
export interface WorldPond {
  center: GridPoint;
  radiusX: number;
  radiusY: number;
}

/** Bridge segment that lets the character walk across water. */
export interface WorldBridge {
  height: number;
  width: number;
  x: number;
  y: number;
}

/** Walkable ground material used for surface-aware footstep audio. */
export type GroundSurface = "dirt" | "grass" | "stone" | "wood";

/** Complete generated sketchbook map data shared by renderer, physics, and minimap. */
export interface WorldMapData {
  bounds: GridBounds;
  bridge: WorldBridge;
  /** Walkable interior bounds for the linear rectangular Wilds gauntlet. */
  corridorBounds?: GridBounds;
  /** When true, enforces solid rectangular perimeter + vertical room/act divider walls & gates. */
  hasLinearWalls?: boolean;
  /** Solid interior partition walls creating chicanes and cover inside rooms. */
  interiorWalls?: readonly WorldWallSegment[];
  landmarks: WorldLandmark[];
  meadowPatches: MeadowPatch[];
  paths: WorldPath[];
  pond: WorldPond;
  props: WorldProp[];
  /** Optional list of distinct linear rooms along the gauntlet. */
  rooms?: readonly WorldRoomDescriptor[];
  /** Eastern X boundary of the safe Sanctum clearing where enemies stay out. */
  safeZoneMaxX?: number;
  tufts: Array<{ scale: number; x: number; y: number }>;
  zoneCells?: WorldZoneCell[];
}

/** Simple deterministic PRNG (Mulberry32) so the map stays identical across loads. */
function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Five contiguous acts running West → East across the 500×44 winding gauntlet:
 * Sanctum -> Mossroot Hollow (Lv. 1–10) -> Frostspire Reach (Lv. 10–20) -> Ember Caldera (Lv. 20–30) -> Exit Sanctuary.
 */
const WORLD_LANDMARKS: WorldLandmark[] = [
  {
    borderColor: ZONE_TERRAIN_THEMES.origin.borderColor,
    color: "#e89c3d",
    fillColor: ZONE_TERRAIN_THEMES.origin.baseFill,
    id: "origin-clearing",
    labelPoint: { x: -233, y: 5 },
    maxX: WILDS_SANCTUM_MAX_X,
    minX: WILDS_CORRIDOR_BOUNDS.minX,
    name: "Origin Clearing",
    point: { x: -233, y: 0 },
    radius: 9,
    zoneStyle: "origin",
  },
  {
    biomeElement: "earth",
    borderColor: ZONE_TERRAIN_THEMES.earth.borderColor,
    color: "#4d8b55",
    fillColor: ZONE_TERRAIN_THEMES.earth.baseFill,
    id: "mossroot-hollow",
    labelPoint: { x: -150, y: 16 },
    maxX: WILDS_STAGE_1_MAX_X,
    minX: WILDS_SANCTUM_MAX_X,
    name: "Mossroot Hollow",
    point: { x: -150, y: 0 },
    radius: 72,
    zoneStyle: "earth",
  },
  {
    biomeElement: "frost",
    borderColor: ZONE_TERRAIN_THEMES.frost.borderColor,
    color: "#38bdf8",
    fillColor: ZONE_TERRAIN_THEMES.frost.baseFill,
    id: "frostspire-reach",
    labelPoint: { x: -2, y: 16 },
    maxX: WILDS_STAGE_2_MAX_X,
    minX: WILDS_STAGE_1_MAX_X,
    name: "Frostspire Reach",
    point: { x: -2, y: 0 },
    radius: 72,
    zoneStyle: "frost",
  },
  {
    biomeElement: "fire",
    borderColor: ZONE_TERRAIN_THEMES.fire.borderColor,
    color: "#ea580c",
    fillColor: ZONE_TERRAIN_THEMES.fire.baseFill,
    id: "ember-caldera",
    labelPoint: { x: 150, y: 16 },
    maxX: WILDS_STAGE_3_MAX_X,
    minX: WILDS_STAGE_2_MAX_X,
    name: "Ember Caldera",
    point: { x: 150, y: 0 },
    radius: 76,
    zoneStyle: "fire",
  },
  {
    borderColor: "#7c3aed",
    color: "#7c3aed",
    fillColor: "#e6dcf8",
    id: "astral-threshold",
    labelPoint: { x: 247, y: 16 },
    maxX: WILDS_FINALE_MAX_X,
    minX: WILDS_STAGE_3_MAX_X,
    name: "Astral Threshold",
    point: { x: 247, y: 0 },
    radius: 18,
    zoneStyle: "origin",
  },
  {
    borderColor: "#10b981",
    color: "#10b981",
    fillColor: "#e6f7ef",
    id: "exit-sanctuary",
    labelPoint: { x: 277, y: 12 },
    maxX: WILDS_EXIT_MAX_X,
    minX: WILDS_FINALE_MAX_X,
    name: "Haven Return Gate",
    point: { x: 277.5, y: 0 },
    radius: 10,
    zoneStyle: "origin",
  },
  {
    borderColor: "#38bdf8",
    color: "#38bdf8",
    fillColor: "#eef6fa",
    id: "rest-landing-1-2",
    labelPoint: { x: 300, y: 5.5 },
    maxX: WILDS_REST_1_2_MAX_X,
    minX: WILDS_EXIT_MAX_X,
    name: "Moss-Frost Landing",
    point: { x: 300, y: 0 },
    radius: 11,
    zoneStyle: "origin",
  },
  {
    borderColor: "#f97316",
    color: "#f97316",
    fillColor: "#f8f0e7",
    id: "rest-landing-2-3",
    labelPoint: { x: 324, y: 5.5 },
    maxX: WILDS_REST_2_3_MAX_X,
    minX: WILDS_REST_1_2_MAX_X,
    name: "Frost-Ember Landing",
    point: { x: 324, y: 0 },
    radius: 11,
    zoneStyle: "origin",
  },
  {
    borderColor: "#a855f7",
    color: "#a855f7",
    fillColor: "#f0eaf9",
    id: "rest-landing-3-4",
    labelPoint: { x: 348, y: 5.5 },
    maxX: WILDS_REST_3_4_MAX_X,
    minX: WILDS_REST_2_3_MAX_X,
    name: "Threshold Landing",
    point: { x: 348, y: 0 },
    radius: 11,
    zoneStyle: "origin",
  },
];

/** Glacial Mirror Lake nestled along the northern half of Room 2C (Glacial Crossing, [-28..2]). */
const WORLD_POND: WorldPond = {
  center: { x: -13, y: 11.5 },
  radiusX: 7.4,
  radiusY: 3.8,
};

/** Timber footbridge crossing the Glacial Mirror Lake toward Gate 9. */
const WORLD_BRIDGE: WorldBridge = {
  height: 2.6,
  width: 16.4,
  x: -13,
  y: 11.5,
};

function buildRectPolygon(
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
): GridPoint[] {
  return [
    { x: minX, y: minY },
    { x: maxX, y: minY },
    { x: maxX, y: maxY },
    { x: minX, y: maxY },
  ];
}

function clipPolygonToHalfPlane(
  polygon: GridPoint[],
  mid: GridPoint,
  normal: GridPoint,
): GridPoint[] {
  if (polygon.length === 0) return [];
  const out: GridPoint[] = [];
  const evalSide = (p: GridPoint): number =>
    (p.x - mid.x) * normal.x + (p.y - mid.y) * normal.y;

  for (let i = 0; i < polygon.length; i += 1) {
    const curr = polygon[i];
    const prev = polygon[(i + polygon.length - 1) % polygon.length];
    if (!curr || !prev) continue;
    const currVal = evalSide(curr);
    const prevVal = evalSide(prev);
    const currIn = currVal >= -1e-6;
    const prevIn = prevVal >= -1e-6;

    if (currIn !== prevIn) {
      const denom = prevVal - currVal;
      if (Math.abs(denom) > 1e-9) {
        const t = prevVal / denom;
        out.push({
          x: prev.x + (curr.x - prev.x) * t,
          y: prev.y + (curr.y - prev.y) * t,
        });
      }
    }
    if (currIn) out.push(curr);
  }
  return out;
}

/**
 * Computes exact non-overlapping Voronoi territory cells for non-linear maps (e.g. Haven Town).
 */
export function computeVoronoiZoneCells(
  landmarks: readonly WorldLandmark[],
  bounds: GridBounds,
): WorldZoneCell[] {
  const baseRect = buildRectPolygon(
    bounds.minX,
    bounds.maxX,
    bounds.minY,
    bounds.maxY,
  );
  return landmarks.map((landmark, i) => {
    let poly = baseRect;
    for (let j = 0; j < landmarks.length; j += 1) {
      if (i === j) continue;
      const other = landmarks[j];
      if (!other) continue;
      const mid: GridPoint = {
        x: (landmark.point.x + other.point.x) * 0.5,
        y: (landmark.point.y + other.point.y) * 0.5,
      };
      const normal: GridPoint = {
        x: landmark.point.x - other.point.x,
        y: landmark.point.y - other.point.y,
      };
      poly = clipPolygonToHalfPlane(poly, mid, normal);
      if (poly.length === 0) break;
    }
    return { landmark, polygon: poly };
  });
}

/**
 * Returns true when `point` falls inside the safe far-left Sanctum (`x <= -160`).
 */
export function isPointInWildsSafeZone(point: GridPoint): boolean {
  return point.x <= WILDS_SANCTUM_MAX_X;
}

/**
 * Returns the elemental biome (`earth`, `frost`, or `fire`) owning `point`,
 * or `null` when inside the Sanctum or Exit Home alcove.
 */
export function getBiomeElementAt(
  point: GridPoint,
  world: WorldMapData,
): BiomeElement | null {
  return getZoneForPoint(point, world)?.biomeElement ?? null;
}

/**
 * Checks whether a world coordinate lies inside a safe zone where wild enemies stay out.
 */
export function isPointInSafeZone(
  point: GridPoint,
  world: WorldMapData,
): boolean {
  if (world.safeZoneMaxX !== undefined && point.x <= world.safeZoneMaxX) {
    return true;
  }
  if (world.hasLinearWalls && point.x > WILDS_EXIT_MAX_X) {
    return true;
  }
  return false;
}

/**
 * Checks whether a point lies on the wooden bridge spanning the Glacial Mirror Lake.
 */
export function isPointOnBridge(
  point: GridPoint,
  bridge: WorldBridge = WORLD_BRIDGE,
): boolean {
  const halfW = bridge.width / 2;
  const halfH = bridge.height / 2;
  return (
    point.x >= bridge.x - halfW &&
    point.x <= bridge.x + halfW &&
    point.y >= bridge.y - halfH &&
    point.y <= bridge.y + halfH
  );
}

/**
 * Checks whether a point falls inside the deep pond ellipse (outside the bridge).
 */
export function isPointInPond(
  point: GridPoint,
  pond: WorldPond = WORLD_POND,
  bridge: WorldBridge = WORLD_BRIDGE,
): boolean {
  if (isPointOnBridge(point, bridge)) return false;
  const nx = (point.x - pond.center.x) / pond.radiusX;
  const ny = (point.y - pond.center.y) / pond.radiusY;
  return nx * nx + ny * ny < 1;
}

function getCorridorBiomeAtX(x: number): BiomeElement | null {
  if (x <= WILDS_SANCTUM_MAX_X || x >= WILDS_STAGE_3_MAX_X) return null;
  if (x < WILDS_STAGE_1_MAX_X) return "earth";
  if (x < WILDS_STAGE_2_MAX_X) return "frost";
  return "fire";
}

function distanceToSegment(
  point: GridPoint,
  a: GridPoint,
  b: GridPoint,
): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 0.0001) return Math.hypot(point.x - a.x, point.y - a.y);
  const t = Math.max(
    0,
    Math.min(1, ((point.x - a.x) * vx + (point.y - a.y) * vy) / lenSq),
  );
  return Math.hypot(point.x - (a.x + t * vx), point.y - (a.y + t * vy));
}

/**
 * Builds the deterministic 20-room winding West → East Wilds gauntlet:
 * Sanctum -> Act 1 Earth (Lv. 1–10) -> Act 2 Frost (Lv. 10–20) -> Act 3 Fire (Lv. 20–30) -> Exit Home Gate.
 * @returns Complete immutable world layout
 */
export function generateSketchWorld(): WorldMapData {
  const rng = createSeededRng(4207);

  const meadowPatches: MeadowPatch[] = [
    {
      color: "#fbf6e9",
      radiusX: 8.5,
      radiusY: 5.8,
      rotation: 0,
      x: -233,
      y: 0,
    },
    {
      color: "#9db97f",
      radiusX: 44,
      radiusY: 16,
      rotation: 0.04,
      x: -182,
      y: 2,
    },
    {
      color: "#8ca96e",
      radiusX: 40,
      radiusY: 15,
      rotation: -0.05,
      x: -112,
      y: -1,
    },
    {
      color: "#a8d2ea",
      radiusX: 44,
      radiusY: 16,
      rotation: -0.03,
      x: -36,
      y: 2,
    },
    {
      color: "#95c4e2",
      radiusX: 40,
      radiusY: 15,
      rotation: 0.04,
      x: 38,
      y: -2,
    },
    {
      color: "#d48561",
      radiusX: 46,
      radiusY: 16,
      rotation: 0.04,
      x: 118,
      y: 1,
    },
    {
      color: "#c46e4c",
      radiusX: 42,
      radiusY: 15,
      rotation: -0.04,
      x: 194,
      y: -1,
    },
  ];

  // Separate per-floor trails leading from each floor's arrival landing to its Staircase Portal!
  const paths: WorldPath[] = [
    {
      points: [
        { x: -238, y: 0 },
        { x: -227.4, y: 0 },
      ],
      width: 2.7,
    },
    {
      points: [
        { x: -220.2, y: 4.5 },
        { x: -211, y: 11.5 },
        { x: -198, y: 8.0 },
        { x: -187, y: -5.0 },
        { x: -176, y: -12.0 },
        { x: -166, y: 9.0 },
        { x: -157, y: -9.5 },
        { x: -148, y: 11.5 },
        { x: -138, y: 5.0 },
        { x: -128, y: 0 },
        { x: -115, y: -13.5 },
        { x: -102, y: -8 },
        { x: -89, y: 0 },
        { x: -79.4, y: 0 },
      ],
      width: 2.7,
    },
    {
      points: [
        { x: -72.2, y: 4.5 },
        { x: -63, y: -12.5 },
        { x: -50, y: 10.0 },
        { x: -39, y: 2.0 },
        { x: -28, y: -7.5 },
        { x: -22, y: 11.5 },
        { x: -4, y: 11.5 },
        { x: 2, y: 11.5 },
        { x: 12, y: 4.0 },
        { x: 22, y: -5.0 },
        { x: 34, y: -12 },
        { x: 46, y: -8 },
        { x: 59, y: 0 },
        { x: 68.6, y: 0 },
      ],
      width: 2.7,
    },
    {
      points: [
        { x: 75.8, y: -8.0 },
        { x: 85, y: -13.0 },
        { x: 98, y: -9.5 },
        { x: 109, y: 2.0 },
        { x: 120, y: 11.5 },
        { x: 130, y: -10.5 },
        { x: 140, y: 10.5 },
        { x: 150, y: -11.0 },
        { x: 161, y: -3.5 },
        { x: 172, y: 0 },
        { x: 186, y: -11 },
        { x: 200, y: -8 },
        { x: 214, y: 0 },
        { x: 224.6, y: 0 },
      ],
      width: 2.7,
    },
    {
      points: [
        { x: 231.8, y: 0 },
        { x: 247, y: 0 },
        { x: 262.6, y: 0 },
      ],
      width: 2.7,
    },
    {
      points: [
        { x: 270.2, y: 0 },
        { x: 277.5, y: 0 },
      ],
      width: 2.7,
    },
  ];

  const props: WorldProp[] = [];

  const bossClearings: GridPoint[] = [
    BIOME_BOSS_CENTERS.earth,
    BIOME_BOSS_CENTERS.frost,
    BIOME_BOSS_CENTERS.fire,
  ];

  const radialWallsForDecor = getAllRadialFloorWalls();
  const isBlockedForDecor = (x: number, y: number): boolean => {
    const radialFloor = getRadialFloorPlanForX(x);
    const room = radialFloor ? undefined : getRoomAtPoint({ x, y });
    const minY = radialFloor ? radialFloor.bounds.minY : room?.minY;
    const maxY = radialFloor ? radialFloor.bounds.maxY : room?.maxY;
    if (
      minY === undefined ||
      maxY === undefined ||
      x < WILDS_SANCTUM_MAX_X + 2.4 ||
      x > WILDS_STAGE_3_MAX_X - 2.4 ||
      y < minY + 2.0 ||
      y > maxY - 2.0
    ) {
      return true;
    }
    if (!radialFloor) {
      for (const gate of WILDS_DIVIDER_GATES) {
        if (Math.abs(x - gate.wallX) < 3.0) return true;
      }
    }
    for (const wall of radialWallsForDecor) {
      if (distanceToSegment({ x, y }, wall.from, wall.to) < 2.8) return true;
    }
    if (radialFloor) {
      for (const door of radialFloor.doorways) {
        if (distanceToSegment({ x, y }, door.from, door.to) < 3.0) return true;
      }
    }
    for (const wall of WILDS_INTERIOR_WALLS) {
      if (distanceToSegment({ x, y }, wall.from, wall.to) < 2.8) return true;
    }
    if (
      room &&
      (room.kind === "fountain" || room.kind === "treasure") &&
      Math.hypot(
        x - (room.minX + room.maxX) * 0.5,
        y - (room.minY + room.maxY) * 0.5,
      ) < 6.5
    ) {
      return true;
    }
    if (isPointInPond({ x, y }, WORLD_POND, WORLD_BRIDGE)) return true;
    if (isPointOnBridge({ x, y }, WORLD_BRIDGE)) return true;
    const pnx = (x - WORLD_POND.center.x) / (WORLD_POND.radiusX + 1.4);
    const pny = (y - WORLD_POND.center.y) / (WORLD_POND.radiusY + 1.4);
    if (pnx * pnx + pny * pny < 1) return true;

    for (const arena of bossClearings) {
      if (Math.hypot(x - arena.x, y - arena.y) < 11.5) return true;
    }
    for (const portal of TOWER_STAIRCASE_PORTALS) {
      if (Math.hypot(x - portal.position.x, y - portal.position.y) < 4.5) {
        return true;
      }
      if (
        Math.hypot(
          x - portal.destinationPoint.x,
          y - portal.destinationPoint.y,
        ) < 4.5
      ) {
        return true;
      }
    }
    for (const path of paths) {
      for (let i = 1; i < path.points.length; i += 1) {
        const a = path.points[i - 1];
        const b = path.points[i];
        if (!a || !b) continue;
        if (distanceToSegment({ x, y }, a, b) < path.width * 0.85 + 1.1) {
          return true;
        }
      }
    }
    return false;
  };

  for (let i = 0; i < 520; i += 1) {
    const x =
      WILDS_SANCTUM_MAX_X +
      2.6 +
      rng() * (WILDS_STAGE_3_MAX_X - WILDS_SANCTUM_MAX_X - 5.2);
    const room = getRoomAtPoint({ x, y: 0 });
    const rMinY = room?.minY ?? WILDS_CORRIDOR_BOUNDS.minY;
    const rMaxY = room?.maxY ?? WILDS_CORRIDOR_BOUNDS.maxY;
    const y = rMinY + 2.2 + rng() * Math.max(1, rMaxY - rMinY - 4.4);
    if (isBlockedForDecor(x, y)) continue;
    if (props.some((p) => Math.hypot(p.x - x, p.y - y) < 3.8)) continue;

    const biome = getCorridorBiomeAtX(x);
    if (!biome) continue;
    const roll = rng();

    if (biome === "fire") {
      props.push({
        biome: "fire",
        collisionRadius: roll < 0.6 ? 0.54 : 0.44,
        kind: roll < 0.6 ? "rock" : roll < 0.85 ? "pillar" : "bush",
        scale: 0.78 + rng() * 0.42,
        tint:
          roll < 0.3
            ? "#5a3c36"
            : roll < 0.6
              ? "#7c4738"
              : roll < 0.85
                ? "#6b382c"
                : "#a85636",
        x,
        y,
      });
      continue;
    }
    if (biome === "frost") {
      props.push({
        biome: "frost",
        collisionRadius: 0.48,
        kind: roll < 0.56 ? "crystal" : "rock",
        scale: 0.8 + rng() * 0.4,
        tint: roll < 0.56 ? "#7dd3fc" : "#94abc0",
        x,
        y,
      });
    }
    // Mossroot Hollow uses hand-drawn ground scatter decals instead of procedural SVG rocks/bushes.
  }

  const earthFlowerColors = ["#e9c46a", "#f4a261", "#9ec17a", "#f2cc8f"];
  const frostFlowerColors = ["#bae6fd", "#e0f2fe", "#7dd3fc"];
  const fireFlowerColors = ["#fb923c", "#f97316", "#facc15"];
  for (let i = 0; i < 340; i += 1) {
    const x =
      WILDS_SANCTUM_MAX_X +
      1.5 +
      rng() * (WILDS_STAGE_3_MAX_X - WILDS_SANCTUM_MAX_X - 3);
    const room = getRoomAtPoint({ x, y: 0 });
    const rMinY = room?.minY ?? WILDS_CORRIDOR_BOUNDS.minY;
    const rMaxY = room?.maxY ?? WILDS_CORRIDOR_BOUNDS.maxY;
    const y = rMinY + 1.6 + rng() * Math.max(1, rMaxY - rMinY - 3.2);
    if (isPointInPond({ x, y }, WORLD_POND, WORLD_BRIDGE)) continue;
    const biome = getCorridorBiomeAtX(x);
    if (!biome || biome === "earth") continue;
    let palette = earthFlowerColors;
    if (biome === "frost") palette = frostFlowerColors;
    else if (biome === "fire") palette = fireFlowerColors;
    props.push({
      biome,
      collisionRadius: 0,
      kind: "flower",
      scale: 0.72 + rng() * 0.38,
      tint: palette[Math.floor(rng() * palette.length)] ?? "#e9c46a",
      x,
      y,
    });
  }

  const tufts: Array<{ scale: number; x: number; y: number }> = [];
  for (let i = 0; i < 460; i += 1) {
    const x =
      WILDS_SANCTUM_MAX_X +
      1.5 +
      rng() * (WILDS_STAGE_3_MAX_X - WILDS_SANCTUM_MAX_X - 3);
    const room = getRoomAtPoint({ x, y: 0 });
    const rMinY = room?.minY ?? WILDS_CORRIDOR_BOUNDS.minY;
    const rMaxY = room?.maxY ?? WILDS_CORRIDOR_BOUNDS.maxY;
    const y = rMinY + 1.4 + rng() * Math.max(1, rMaxY - rMinY - 2.8);
    if (isPointInPond({ x, y }, WORLD_POND, WORLD_BRIDGE)) continue;
    tufts.push({ scale: 0.7 + rng() * 0.65, x, y });
  }

  const { minY, maxY } = WILDS_CORRIDOR_BOUNDS;
  const zoneCells: WorldZoneCell[] = WORLD_LANDMARKS.map((landmark) => ({
    landmark,
    polygon: buildRectPolygon(
      landmark.minX ?? WILDS_CORRIDOR_BOUNDS.minX,
      landmark.maxX ?? WILDS_CORRIDOR_BOUNDS.maxX,
      minY,
      maxY,
    ),
  }));

  return {
    bounds: WORLD_BOUNDS,
    bridge: WORLD_BRIDGE,
    corridorBounds: WILDS_CORRIDOR_BOUNDS,
    hasLinearWalls: true,
    interiorWalls: getAllRadialFloorWalls(),
    landmarks: WORLD_LANDMARKS,
    meadowPatches,
    paths,
    pond: WORLD_POND,
    props,
    rooms: WILDS_ROOMS,
    safeZoneMaxX: WILDS_SANCTUM_MAX_X,
    tufts,
    zoneCells,
  };
}

const DIVIDER_GATE_JAMB_PILLARS: readonly GridPoint[] =
  WILDS_DIVIDER_GATES.filter((gate) => !gate.isFloorBoundary).flatMap(
    (gate) => [
      { x: gate.wallX, y: gate.centerY - gate.halfWidth },
      { x: gate.wallX, y: gate.centerY + gate.halfWidth },
    ],
  );

const PROP_BUCKET_WIDTH = 8;
const MAX_INDEXED_ACTOR_RADIUS = 2.5;
const propSpatialIndexCache = new WeakMap<
  WorldMapData,
  Map<number, WorldProp[]>
>();

/**
 * Builds or retrieves an 8-unit X-bucket spatial index over solid props so
 * collision queries check ~4–8 nearby props instead of all ~520 world props.
 */
function getSolidPropsNearX(
  world: WorldMapData,
  x: number,
  actorRadius: number,
): readonly WorldProp[] {
  if (actorRadius > MAX_INDEXED_ACTOR_RADIUS) {
    return world.props;
  }
  let buckets = propSpatialIndexCache.get(world);
  if (!buckets) {
    buckets = new Map<number, WorldProp[]>();
    for (const prop of world.props) {
      if (prop.collisionRadius <= 0) continue;
      const reach = prop.collisionRadius + MAX_INDEXED_ACTOR_RADIUS;
      const minB = Math.floor((prop.x - reach) / PROP_BUCKET_WIDTH);
      const maxB = Math.floor((prop.x + reach) / PROP_BUCKET_WIDTH);
      for (let b = minB; b <= maxB; b += 1) {
        let list = buckets.get(b);
        if (!list) {
          list = [];
          buckets.set(b, list);
        }
        list.push(prop);
      }
    }
    propSpatialIndexCache.set(world, buckets);
  }
  return buckets.get(Math.floor(x / PROP_BUCKET_WIDTH)) ?? [];
}

function closestPointOnSegment(
  point: GridPoint,
  a: GridPoint,
  b: GridPoint,
): GridPoint {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 0.0001) return a;
  const t = Math.max(
    0,
    Math.min(1, ((point.x - a.x) * vx + (point.y - a.y) * vy) / lenSq),
  );
  return { x: a.x + t * vx, y: a.y + t * vy };
}

function resolveLinearWalls(
  xInput: number,
  yInput: number,
  world: WorldMapData,
  actorRadius: number,
  defeatedEncounterIds?: readonly string[],
): GridPoint {
  const corr = world.corridorBounds;
  if (!world.hasLinearWalls || !corr) {
    return { x: xInput, y: yInput };
  }

  const halfWall = WILDS_WALL_THICKNESS * 0.5;
  const pad = halfWall + actorRadius;
  let x = Math.min(corr.maxX - pad, Math.max(corr.minX + pad, xInput));
  let y = Math.min(corr.maxY - pad, Math.max(corr.minY + pad, yInput));

  const jambRadius = halfWall + 0.35;
  const minJambDist = jambRadius + actorRadius;
  for (const jamb of DIVIDER_GATE_JAMB_PILLARS) {
    if (getRadialFloorPlanForX(jamb.x) !== null) continue;
    const dx = x - jamb.x;
    if (Math.abs(dx) >= minJambDist) continue;
    const dy = y - jamb.y;
    if (Math.abs(dy) >= minJambDist) continue;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.0001 && dist < minJambDist) {
      const push = minJambDist / dist;
      x = jamb.x + dx * push;
      y = jamb.y + dy * push;
    }
  }

  for (const gate of WILDS_DIVIDER_GATES) {
    // Internal vertical hallway gates inside Floors 1–3 are replaced by fluid radial rooms.
    if (!gate.isFloorBoundary && getRadialFloorPlanForX(gate.wallX) !== null) {
      continue;
    }
    const unlocked =
      !gate.isFloorBoundary &&
      isDividerGateUnlocked(gate, defeatedEncounterIds);
    const inDoorway =
      unlocked &&
      Math.abs(y - gate.centerY) <= gate.halfWidth - actorRadius * 0.2;
    if (inDoorway) continue;
    const dx = x - gate.wallX;
    if (Math.abs(dx) < pad) {
      x = gate.wallX + (dx >= 0 ? pad : -pad);
    }
  }

  for (const wall of world.interiorWalls ?? []) {
    const closest = closestPointOnSegment({ x, y }, wall.from, wall.to);
    const dx = x - closest.x;
    const dy = y - closest.y;
    const dist = Math.hypot(dx, dy);
    if (dist < pad) {
      if (dist > 0.0001) {
        const push = pad / dist;
        x = closest.x + dx * push;
        y = closest.y + dy * push;
      } else {
        x = closest.x + pad;
      }
    }
  }

  const radialFloor = getRadialFloorPlanForX(x);
  const room = radialFloor ? undefined : getRoomAtPoint({ x, y });
  const rMinY = radialFloor
    ? radialFloor.bounds.minY
    : room
      ? room.minY
      : corr.minY;
  const rMaxY = radialFloor
    ? radialFloor.bounds.maxY
    : room
      ? room.maxY
      : corr.maxY;

  return {
    x: Math.min(corr.maxX - pad, Math.max(corr.minX + pad, x)),
    y: Math.min(rMaxY - pad, Math.max(rMinY + pad, y)),
  };
}

function isPointInLinearWalls(
  point: GridPoint,
  world: WorldMapData,
  actorRadius: number,
  defeatedEncounterIds?: readonly string[],
): boolean {
  const corr = world.corridorBounds;
  if (!world.hasLinearWalls || !corr) return false;

  const halfWall = WILDS_WALL_THICKNESS * 0.5;
  const pad = halfWall + actorRadius - 0.002;
  const radialFloor = getRadialFloorPlanForX(point.x);
  const room = radialFloor ? undefined : getRoomAtPoint(point);
  const rMinY = radialFloor
    ? radialFloor.bounds.minY
    : room
      ? room.minY
      : corr.minY;
  const rMaxY = radialFloor
    ? radialFloor.bounds.maxY
    : room
      ? room.maxY
      : corr.maxY;
  if (
    point.x < corr.minX + pad ||
    point.x > corr.maxX - pad ||
    point.y < rMinY + pad ||
    point.y > rMaxY - pad
  ) {
    return true;
  }

  const jambRadius = halfWall + 0.35;
  const minJambDist = jambRadius + actorRadius - 0.002;
  for (const jamb of DIVIDER_GATE_JAMB_PILLARS) {
    if (getRadialFloorPlanForX(jamb.x) !== null) continue;
    const dx = point.x - jamb.x;
    if (Math.abs(dx) >= minJambDist) continue;
    const dy = point.y - jamb.y;
    if (Math.abs(dy) >= minJambDist) continue;
    if (Math.hypot(dx, dy) < minJambDist) {
      return true;
    }
  }

  for (const gate of WILDS_DIVIDER_GATES) {
    if (!gate.isFloorBoundary && getRadialFloorPlanForX(gate.wallX) !== null) {
      continue;
    }
    const unlocked =
      !gate.isFloorBoundary &&
      isDividerGateUnlocked(gate, defeatedEncounterIds);
    const inDoorway =
      unlocked &&
      Math.abs(point.y - gate.centerY) <= gate.halfWidth - actorRadius * 0.2;
    if (inDoorway) continue;
    if (Math.abs(point.x - gate.wallX) < pad) return true;
  }

  for (const wall of world.interiorWalls ?? []) {
    if (distanceToSegment(point, wall.from, wall.to) < pad) return true;
  }

  return false;
}

/**
 * Resolves circle-vs-prop, corridor/room walls, and pond-edge collisions.
 * @param point - Candidate world coordinate
 * @param world - Active generated world map
 * @param playerRadius - Character foot collision radius
 * @param defeatedEncounterIds - Optional defeated boss encounter IDs unlocking act gates
 * @returns Valid walkable position
 */
export function resolveWorldPosition(
  point: GridPoint,
  world: WorldMapData,
  playerRadius = 0.42,
  defeatedEncounterIds?: readonly string[],
): GridPoint {
  let x = Math.min(
    world.bounds.maxX - 1.2,
    Math.max(world.bounds.minX + 1.2, point.x),
  );
  let y = Math.min(
    world.bounds.maxY - 1.2,
    Math.max(world.bounds.minY + 1.2, point.y),
  );

  const wallResolved = resolveLinearWalls(
    x,
    y,
    world,
    playerRadius,
    defeatedEncounterIds,
  );
  x = wallResolved.x;
  y = wallResolved.y;

  if (isPointInPond({ x, y }, world.pond, world.bridge)) {
    const dx = x - world.pond.center.x;
    const dy = y - world.pond.center.y;
    const nx = dx / world.pond.radiusX;
    const ny = dy / world.pond.radiusY;
    const dist = Math.hypot(nx, ny);
    if (dist > 0.0001) {
      x = world.pond.center.x + (nx / dist) * world.pond.radiusX * 1.03;
      y = world.pond.center.y + (ny / dist) * world.pond.radiusY * 1.03;
    } else {
      y = world.pond.center.y - world.pond.radiusY * 1.03;
    }
  }

  for (const prop of getSolidPropsNearX(world, x, playerRadius)) {
    const minDist = prop.collisionRadius + playerRadius;
    const dx = x - prop.x;
    if (Math.abs(dx) >= minDist) continue;
    const dy = y - prop.y;
    if (Math.abs(dy) >= minDist) continue;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.0001 && dist < minDist) {
      const push = minDist / dist;
      x = prop.x + dx * push;
      y = prop.y + dy * push;
    }
  }

  return resolveLinearWalls(
    Math.min(world.bounds.maxX - 1.2, Math.max(world.bounds.minX + 1.2, x)),
    Math.min(world.bounds.maxY - 1.2, Math.max(world.bounds.minY + 1.2, y)),
    world,
    playerRadius,
    defeatedEncounterIds,
  );
}

function isWorldPointBlocked(
  point: GridPoint,
  world: WorldMapData,
  playerRadius: number,
  defeatedEncounterIds?: readonly string[],
): boolean {
  if (
    point.x < world.bounds.minX + 1.2 ||
    point.x > world.bounds.maxX - 1.2 ||
    point.y < world.bounds.minY + 1.2 ||
    point.y > world.bounds.maxY - 1.2
  ) {
    return true;
  }
  if (isPointInLinearWalls(point, world, playerRadius, defeatedEncounterIds)) {
    return true;
  }
  if (isPointInPond(point, world.pond, world.bridge)) {
    return true;
  }
  for (const prop of getSolidPropsNearX(world, point.x, playerRadius)) {
    const minDist = prop.collisionRadius + playerRadius - 0.002;
    const dx = point.x - prop.x;
    if (Math.abs(dx) >= minDist) continue;
    const dy = point.y - prop.y;
    if (Math.abs(dy) >= minDist) continue;
    if (Math.hypot(dx, dy) < minDist) {
      return true;
    }
  }
  return false;
}

const SEGMENT_STEP_LENGTH = 0.18;

/** Options controlling which wall layers block swept world-segment traversal. */
export interface ResolveWorldSegmentOptions {
  /**
   * When true, skips interior chicane walls, open room archways, gate jambs,
   * ponds, and decorative props while STILL enforcing outer corridor/room
   * bounds and sealed boss gates (`!isDividerGateUnlocked`).
   */
  ignoreInteriorWalls?: boolean;
}

function isPointInHardWalls(
  point: GridPoint,
  world: WorldMapData,
  actorRadius: number,
  defeatedEncounterIds?: readonly string[],
): boolean {
  if (
    point.x < world.bounds.minX + 1.2 ||
    point.x > world.bounds.maxX - 1.2 ||
    point.y < world.bounds.minY + 1.2 ||
    point.y > world.bounds.maxY - 1.2
  ) {
    return true;
  }
  const corr = world.corridorBounds;
  if (!world.hasLinearWalls || !corr) return false;

  const halfWall = WILDS_WALL_THICKNESS * 0.5;
  const pad = halfWall + actorRadius - 0.002;
  const radialFloor = getRadialFloorPlanForX(point.x);
  const room = radialFloor ? undefined : getRoomAtPoint(point);
  const rMinY = radialFloor
    ? radialFloor.bounds.minY
    : room
      ? room.minY
      : corr.minY;
  const rMaxY = radialFloor
    ? radialFloor.bounds.maxY
    : room
      ? room.maxY
      : corr.maxY;
  if (
    point.x < corr.minX + pad ||
    point.x > corr.maxX - pad ||
    point.y < rMinY + pad ||
    point.y > rMaxY - pad
  ) {
    return true;
  }

  for (const gate of WILDS_DIVIDER_GATES) {
    if (!gate.isFloorBoundary && getRadialFloorPlanForX(gate.wallX) !== null) {
      continue;
    }
    if (
      !gate.isFloorBoundary &&
      isDividerGateUnlocked(gate, defeatedEncounterIds)
    ) {
      continue;
    }
    if (Math.abs(point.x - gate.wallX) < pad) return true;
  }

  return false;
}

function clampPointToHardWalls(
  point: GridPoint,
  world: WorldMapData,
  actorRadius: number,
  defeatedEncounterIds?: readonly string[],
): GridPoint {
  let x = Math.min(
    world.bounds.maxX - 1.2,
    Math.max(world.bounds.minX + 1.2, point.x),
  );
  let y = Math.min(
    world.bounds.maxY - 1.2,
    Math.max(world.bounds.minY + 1.2, point.y),
  );
  const corr = world.corridorBounds;
  if (!world.hasLinearWalls || !corr) {
    return { x, y };
  }

  const halfWall = WILDS_WALL_THICKNESS * 0.5;
  const pad = halfWall + actorRadius;
  x = Math.min(corr.maxX - pad, Math.max(corr.minX + pad, x));
  y = Math.min(corr.maxY - pad, Math.max(corr.minY + pad, y));

  for (const gate of WILDS_DIVIDER_GATES) {
    if (!gate.isFloorBoundary && getRadialFloorPlanForX(gate.wallX) !== null) {
      continue;
    }
    if (
      !gate.isFloorBoundary &&
      isDividerGateUnlocked(gate, defeatedEncounterIds)
    ) {
      continue;
    }
    const dx = x - gate.wallX;
    if (Math.abs(dx) < pad) {
      x = gate.wallX + (dx >= 0 ? pad : -pad);
    }
  }

  const radialFloor = getRadialFloorPlanForX(x);
  const room = radialFloor ? undefined : getRoomAtPoint({ x, y });
  const rMinY = radialFloor
    ? radialFloor.bounds.minY
    : room
      ? room.minY
      : corr.minY;
  const rMaxY = radialFloor
    ? radialFloor.bounds.maxY
    : room
      ? room.maxY
      : corr.maxY;
  return {
    x: Math.min(corr.maxX - pad, Math.max(corr.minX + pad, x)),
    y: Math.min(rMaxY - pad, Math.max(rMinY + pad, y)),
  };
}

/**
 * Sweeps the segment `[from, to]` in `<= 0.18u` increments so no fast step,
 * dash, blink, or phase move can tunnel through walls or sealed boss gates.
 * `corridorBounds` (including room Y limits) and sealed boss gates
 * (`!isDividerGateUnlocked`) always block even when `ignoreInteriorWalls: true`.
 *
 * @param from - Starting world coordinate
 * @param to - Desired destination world coordinate
 * @param world - Active generated world map
 * @param radius - Actor collision radius in world units
 * @param defeatedEncounterIds - Optional defeated boss encounter IDs unlocking act gates
 * @param options - Optional layer flags (e.g. `ignoreInteriorWalls` for phasing)
 * @returns Furthest unobstructed point along `[from, to]`
 */
export function resolveWorldSegment(
  from: GridPoint,
  to: GridPoint,
  world: WorldMapData,
  radius = 0.42,
  defeatedEncounterIds?: readonly string[],
  options?: ResolveWorldSegmentOptions,
): GridPoint {
  const ignoreInterior = Boolean(options?.ignoreInteriorWalls);
  const isBlocked = (point: GridPoint): boolean =>
    ignoreInterior
      ? isPointInHardWalls(point, world, radius, defeatedEncounterIds)
      : isWorldPointBlocked(point, world, radius, defeatedEncounterIds);

  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  if (dist < 0.0001) {
    if (!isBlocked(to)) return to;
    return ignoreInterior
      ? clampPointToHardWalls(to, world, radius, defeatedEncounterIds)
      : resolveWorldPosition(to, world, radius, defeatedEncounterIds);
  }

  let lastValid: GridPoint = isPointInHardWalls(
    from,
    world,
    radius,
    defeatedEncounterIds,
  )
    ? clampPointToHardWalls(from, world, radius, defeatedEncounterIds)
    : { x: from.x, y: from.y };

  const steps = Math.max(1, Math.ceil(dist / SEGMENT_STEP_LENGTH));
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const sample: GridPoint = {
      x: from.x + (to.x - from.x) * t,
      y: from.y + (to.y - from.y) * t,
    };
    if (isBlocked(sample)) {
      return lastValid;
    }
    lastValid = sample;
  }

  return lastValid;
}

/**
 * Resolves movement from `from` to `to` by sweeping `[from, to]` in `<= 0.18u`
 * increments with smooth tangent wall-sliding and corner correction.
 * @param from - Starting world coordinate
 * @param to - Desired destination world coordinate
 * @param world - Active generated world map
 * @param playerRadius - Character foot collision radius
 * @param defeatedEncounterIds - Optional defeated boss encounter IDs unlocking act gates
 * @returns Valid reachable position without tunneling across walls or sealed gates
 */
export function resolveWorldStep(
  from: GridPoint,
  to: GridPoint,
  world: WorldMapData,
  playerRadius = 0.42,
  defeatedEncounterIds?: readonly string[],
): GridPoint {
  const swept = resolveWorldSegment(
    from,
    to,
    world,
    playerRadius,
    defeatedEncounterIds,
  );
  if (Math.hypot(swept.x - to.x, swept.y - to.y) < 0.001) {
    return to;
  }

  const moveX = to.x - from.x;
  const moveY = to.y - from.y;
  const moveLen = Math.hypot(moveX, moveY);
  if (moveLen < 0.0001) {
    return swept;
  }

  // Gentle corner-correction nudges around obstacle lips when reachable without crossing walls.
  const perpX = -moveY / moveLen;
  const perpY = moveX / moveLen;
  for (const nudge of [0.09, 0.18, 0.28]) {
    for (const sign of [1, -1]) {
      const candidate: GridPoint = {
        x: to.x + perpX * nudge * sign,
        y: to.y + perpY * nudge * sign,
      };
      const candidateSwept = resolveWorldSegment(
        from,
        candidate,
        world,
        playerRadius,
        defeatedEncounterIds,
      );
      if (
        Math.hypot(
          candidateSwept.x - candidate.x,
          candidateSwept.y - candidate.y,
        ) < 0.001
      ) {
        return candidate;
      }
    }
  }

  // Smooth wall-sliding along X or Y using swept collision from the furthest valid point.
  const slideX = resolveWorldSegment(
    swept,
    { x: to.x, y: swept.y },
    world,
    playerRadius,
    defeatedEncounterIds,
  );
  const slideY = resolveWorldSegment(
    swept,
    { x: swept.x, y: to.y },
    world,
    playerRadius,
    defeatedEncounterIds,
  );
  const distX = Math.hypot(slideX.x - swept.x, slideX.y - swept.y);
  const distY = Math.hypot(slideY.x - swept.x, slideY.y - swept.y);
  if (distX > distY && distX > 0.001) return slideX;
  if (distY > 0.001) return slideY;

  return swept;
}

/**
 * Resolves the walkable ground surface underneath `point` for surface-aware footsteps.
 */
export function getSurfaceAt(
  point: GridPoint,
  world: WorldMapData,
): GroundSurface {
  if (isPointOnBridge(point, world.bridge)) return "wood";

  if (world.corridorBounds) {
    const room = getRoomAtPoint(point);
    if (
      room &&
      (room.kind === "sanctum" ||
        room.kind === "boss" ||
        room.kind === "fountain" ||
        room.kind === "rest" ||
        room.kind === "treasure" ||
        room.kind === "exit")
    ) {
      return "stone";
    }
  }

  for (const path of world.paths) {
    const halfWidth = path.width * 0.55;
    for (let i = 1; i < path.points.length; i += 1) {
      const a = path.points[i - 1];
      const b = path.points[i];
      if (!a || !b) continue;
      if (distanceToSegment(point, a, b) <= halfWidth) return "dirt";
    }
  }

  return "grass";
}

/**
 * Resolves the owning act/zone landmark for `point`.
 */
export function getZoneForPoint(
  point: GridPoint,
  world: WorldMapData,
): WorldLandmark | undefined {
  if (world.corridorBounds) {
    for (const lm of world.landmarks) {
      if (lm.minX === undefined || lm.maxX === undefined) continue;
      if (point.x >= lm.minX && point.x <= lm.maxX) return lm;
    }
    return point.x < 0
      ? world.landmarks[0]
      : world.landmarks[world.landmarks.length - 1];
  }

  let closest = world.landmarks[0];
  let bestDistSq = Number.POSITIVE_INFINITY;
  for (const landmark of world.landmarks) {
    const dx = point.x - landmark.point.x;
    const dy = point.y - landmark.point.y;
    const distSq = dx * dx + dy * dy;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      closest = landmark;
    }
  }
  return closest;
}

/**
 * Returns the named act/region for the given world position.
 */
export function getRegionName(point: GridPoint, world: WorldMapData): string {
  const closest = getZoneForPoint(point, world);
  if (!closest) return "Open Meadow";
  if (world.zoneCells && world.zoneCells.length > 0) return closest.name;
  const dist = Math.hypot(point.x - closest.point.x, point.y - closest.point.y);
  if (dist <= closest.radius + 3.5) return closest.name;
  return "Open Meadow";
}

const worldWallSegmentsCache = new WeakMap<
  WorldMapData,
  { key: string; segments: Array<{ a: GridPoint; b: GridPoint; id: string }> }
>();

/**
 * Returns solid wall segments (interior radial walls, closed room doors,
 * floor boundary dividers, and outer corridor/world bounds) for exact
 * projectile and beam wall-bounce reflection.
 * @param world - Active generated world map (optionally augmented with closed doors)
 * @param defeatedEncounterIds - Optional defeated boss encounter IDs unlocking act gates
 * @returns Cached array of `{ a, b, id }` wall segments
 */
export function getWorldWallSegments(
  world: WorldMapData,
  defeatedEncounterIds?: readonly string[],
): Array<{ a: GridPoint; b: GridPoint; id: string }> {
  const key = defeatedEncounterIds ? defeatedEncounterIds.join(",") : "";
  const cached = worldWallSegmentsCache.get(world);
  if (cached && cached.key === key) {
    return cached.segments;
  }

  const segments: Array<{ a: GridPoint; b: GridPoint; id: string }> = [];
  for (const wall of world.interiorWalls ?? []) {
    segments.push({ a: wall.from, b: wall.to, id: wall.id });
  }

  if (world.hasLinearWalls && world.corridorBounds) {
    const { maxX, maxY, minX, minY } = world.corridorBounds;
    segments.push(
      { a: { x: minX, y: maxY }, b: { x: maxX, y: maxY }, id: "bound-north" },
      { a: { x: minX, y: minY }, b: { x: maxX, y: minY }, id: "bound-south" },
      { a: { x: minX, y: minY }, b: { x: minX, y: maxY }, id: "bound-west" },
      { a: { x: maxX, y: minY }, b: { x: maxX, y: maxY }, id: "bound-east" },
    );
    for (const gate of WILDS_DIVIDER_GATES) {
      if (
        !gate.isFloorBoundary &&
        getRadialFloorPlanForX(gate.wallX) !== null
      ) {
        continue;
      }
      const unlocked =
        !gate.isFloorBoundary &&
        isDividerGateUnlocked(gate, defeatedEncounterIds);
      if (!unlocked) {
        segments.push({
          a: { x: gate.wallX, y: minY },
          b: { x: gate.wallX, y: maxY },
          id: `gate-${gate.id}`,
        });
      } else {
        segments.push(
          {
            a: { x: gate.wallX, y: minY },
            b: { x: gate.wallX, y: gate.centerY - gate.halfWidth },
            id: `gate-${gate.id}-s`,
          },
          {
            a: { x: gate.wallX, y: gate.centerY + gate.halfWidth },
            b: { x: gate.wallX, y: maxY },
            id: `gate-${gate.id}-n`,
          },
        );
      }
    }
  } else {
    const { maxX, maxY, minX, minY } = world.bounds;
    segments.push(
      { a: { x: minX, y: maxY }, b: { x: maxX, y: maxY }, id: "bound-north" },
      { a: { x: minX, y: minY }, b: { x: maxX, y: minY }, id: "bound-south" },
      { a: { x: minX, y: minY }, b: { x: minX, y: maxY }, id: "bound-west" },
      { a: { x: maxX, y: minY }, b: { x: maxX, y: maxY }, id: "bound-east" },
    );
  }

  worldWallSegmentsCache.set(world, { key, segments });
  return segments;
}
