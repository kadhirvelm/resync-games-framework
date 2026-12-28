import {
  buildRadialFloorPlan,
  circlePoint,
  lerpPoint,
} from "./towerFloorBuilder";
import type { GridBounds, GridPoint } from "./wandererSimulation";

/** Role classification for each discrete room inside a fluid radial Tower floor. */
export type TowerRoomRole =
  "entry" | "combat" | "relic" | "treasure" | "fountain" | "elite" | "boss";

/** Solid interior wall segment matching the solid lines in the Earth floor sketch. */
export interface RadialWallSegment {
  biome: "earth" | "frost" | "fire";
  from: GridPoint;
  id: string;
  to: GridPoint;
}

/** Wide walkable dashed doorway matching the dashed lines in the Earth floor sketch. */
export interface RoomDoorwaySegment {
  accentColor?: string;
  biome: "earth" | "frost" | "fire";
  from: GridPoint;
  id: string;
  to: GridPoint;
}

/** Discrete nonlinear room orbiting a Tower floor's central circular Boss Room. */
export interface DiscreteRoomDef {
  biome: "earth" | "frost" | "fire";
  center: GridPoint;
  description: string;
  id: string;
  name: string;
  polygon: readonly GridPoint[];
  role: TowerRoomRole;
  spawnPlan: {
    enemies?: string;
    feature?: string;
    reward?: string;
  };
}

/** Full radial/hub floor layout for one Tower floor (Earth, Frost, or Fire). */
export interface RadialFloorPlan {
  biome: "earth" | "frost" | "fire";
  bossCenter: GridPoint;
  bossRadius: number;
  bossStairsPos: GridPoint;
  bounds: GridBounds;
  doorways: readonly RoomDoorwaySegment[];
  entrySpawn: GridPoint;
  floorNumber: 1 | 2 | 3;
  fountainPos: GridPoint;
  name: string;
  relicPositions: readonly GridPoint[];
  rooms: readonly DiscreteRoomDef[];
  treasurePos: GridPoint;
  walls: readonly RadialWallSegment[];
}

/** Half-height of the square-ish radial Tower floors (`y ∈ [-48, 48]`). */
export const RADIAL_FLOOR_HALF_HEIGHT = 48;

const circlePt = circlePoint;

/**
 * Ray-casting point-in-polygon check for assigning spawns, HUD labels, and
 * minimap highlights to the exact discrete radial room.
 */
export function pointInPolygon(
  point: GridPoint,
  polygon: readonly GridPoint[],
): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const pi = polygon[i];
    const pj = polygon[j];
    if (!pi || !pj) continue;
    const intersects =
      pi.y > point.y !== pj.y > point.y &&
      point.x < ((pj.x - pi.x) * (point.y - pi.y)) / (pj.y - pi.y) + pi.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

// ============================================================================
// FLOOR 1 · MOSSROOT HOLLOW (EARTH, Lv. 1–10)
// Direct adaptation of the user's radial wheel sketch (`Untitled_Artwork 4.png`):
// West Entry corridor blocked on North (solid wall) & East (solid Boss Ring),
// forcing a full counter-clockwise circuit through every outer room before the
// single NW archway into the central circular Boss Room.
// ============================================================================
const EARTH_CX = -150;
const EARTH_CY = 0;
const EARTH_BOSS_R = 17;

const earthBossPt = (deg: number): GridPoint =>
  circlePoint(EARTH_CX, EARTH_CY, EARTH_BOSS_R, deg);

const EARTH_V_ENTRY_N_BOSS = earthBossPt(153.82); // (-165.26, 7.5)
const EARTH_V_ENTRY_S_BOSS = earthBossPt(206.18); // (-165.26, -7.5)
const EARTH_V_SW_BOSS = earthBossPt(220);
const EARTH_V_SW: GridPoint = { x: -190, y: -26 };
const EARTH_V_S_BOSS = earthBossPt(268);
const EARTH_V_SE_DIAG_BOSS = earthBossPt(276);
const EARTH_V_SE_BOSS = earthBossPt(318);
const EARTH_V_ESE_BOSS = earthBossPt(352);
const EARTH_V_E_BOSS = earthBossPt(22);
const EARTH_V_NE_BOSS = earthBossPt(48);
const EARTH_V_N_BOSS = earthBossPt(88);
const EARTH_V_NNW_BOSS = earthBossPt(116);
const EARTH_V_NNW_OUTER: GridPoint = { x: -198, y: 48 };
const EARTH_V_NW_DIAG = lerpPoint(EARTH_V_NNW_BOSS, EARTH_V_NNW_OUTER, 0.66);
const EARTH_V_NW: GridPoint = { x: -188, y: 20 };

export const EARTH_FLOOR_PLAN: RadialFloorPlan = buildRadialFloorPlan({
  biome: "earth",
  bossAccentColor: "#22c55e",
  bossCenter: { x: EARTH_CX, y: EARTH_CY },
  bossDoorAnglesDeg: [135],
  bossDoorHalfSpanDeg: 12,
  bossRadius: EARTH_BOSS_R,
  bossStairsPos: { x: EARTH_CX + 8.5, y: 0 },
  bounds: {
    maxX: -76,
    maxY: RADIAL_FLOOR_HALF_HEIGHT,
    minX: -224,
    minY: -RADIAL_FLOOR_HALF_HEIGHT,
  },
  dividedWalls: [
    {
      accentColor: "#22c55e",
      doorEndT: 0.48,
      doorStartT: 0.22,
      from: { x: -224, y: -7.5 },
      id: "earth-div-entry-sw",
      to: EARTH_V_ENTRY_S_BOSS,
    },
    {
      doorEndT: 0.72,
      doorStartT: 0.28,
      from: { x: -224, y: -27 },
      id: "earth-div-sw-ssw",
      to: EARTH_V_SW,
    },
    {
      doorEndT: 0.78,
      doorStartT: 0.22,
      from: EARTH_V_SW,
      id: "earth-div-ssw-s",
      to: { x: -190, y: -48 },
    },
    {
      doorEndT: 0.75,
      doorStartT: 0.25,
      from: EARTH_V_S_BOSS,
      id: "earth-div-s-se-south",
      to: { x: -151, y: -48 },
    },
    {
      doorEndT: 0.72,
      doorStartT: 0.3,
      from: EARTH_V_SE_DIAG_BOSS,
      id: "earth-div-se-south-se",
      to: { x: -118, y: -48 },
    },
    {
      doorEndT: 0.68,
      doorStartT: 0.35,
      from: EARTH_V_SE_BOSS,
      id: "earth-div-se-ese",
      to: { x: -76, y: -18 },
    },
    {
      accentColor: "#38bdf8",
      doorEndT: 0.68,
      doorStartT: 0.35,
      from: EARTH_V_ESE_BOSS,
      id: "earth-div-ese-e",
      to: { x: -76, y: -2 },
    },
    {
      accentColor: "#38bdf8",
      doorEndT: 0.68,
      doorStartT: 0.35,
      from: EARTH_V_E_BOSS,
      id: "earth-div-e-ne",
      to: { x: -76, y: 14 },
    },
    {
      doorEndT: 0.68,
      doorStartT: 0.32,
      from: EARTH_V_NE_BOSS,
      id: "earth-div-ne-n",
      to: { x: -90, y: 48 },
    },
    {
      doorEndT: 0.75,
      doorStartT: 0.25,
      from: EARTH_V_N_BOSS,
      id: "earth-div-n-nnw",
      to: { x: -150, y: 48 },
    },
    {
      doorEndT: 0.94,
      doorStartT: 0.66,
      from: EARTH_V_NNW_BOSS,
      id: "earth-div-nnw-nw",
      to: EARTH_V_NNW_OUTER,
    },
    {
      accentColor: "#22c55e",
      doorEndT: 0.75,
      doorStartT: 0.25,
      from: { x: -224, y: 22 },
      id: "earth-div-nw-wnw",
      to: EARTH_V_NW,
    },
  ],
  entrySpawn: { x: -214, y: 0 },
  floorNumber: 1,
  fountainPos: { x: -104, y: 4 },
  name: "Floor 1 · Mossroot Hollow",
  relicPositions: [
    { x: -100, y: -33 }, // SE Relic Vault (guarded by Alpha)
    { x: -206, y: 34 }, // NW Reliquary (loop reward!)
  ],
  rooms: [
    {
      biome: "earth",
      center: { x: -195, y: 0 },
      description: "West entry corridor pointing toward the central Boss Room.",
      id: "earth-entry",
      name: "Mossy Threshold",
      polygon: [
        { x: -224, y: -7.5 },
        EARTH_V_ENTRY_S_BOSS,
        earthBossPt(180),
        EARTH_V_ENTRY_N_BOSS,
        { x: -224, y: 7.5 },
      ],
      role: "entry",
      spawnPlan: {
        feature: "Safe Entry Sanctum · Healing Fountain + Lore Stone",
        reward: "Starter Weapon choice",
      },
    },
    {
      biome: "earth",
      center: { x: -204, y: -17 },
      description: "First skirmish wing just south of the Entry corridor.",
      id: "earth-sw",
      name: "Rootbound Approach",
      polygon: [
        { x: -224, y: -27 },
        EARTH_V_SW,
        EARTH_V_SW_BOSS,
        EARTH_V_ENTRY_S_BOSS,
        { x: -224, y: -7.5 },
      ],
      role: "combat",
      spawnPlan: {
        enemies: "2× Moss Slime + 1× Acorn Sproutling",
      },
    },
    {
      biome: "earth",
      center: { x: -207, y: -37 },
      description: "Corner alcove tucked behind the south-west ridge.",
      id: "earth-ssw",
      name: "Briarside Pocket",
      polygon: [
        { x: -224, y: -48 },
        { x: -190, y: -48 },
        EARTH_V_SW,
        { x: -224, y: -27 },
      ],
      role: "treasure",
      spawnPlan: {
        enemies: "2× Acorn Sproutling",
        reward: "Weapon + Gem Drop",
      },
    },
    {
      biome: "earth",
      center: { x: -168, y: -33 },
      description:
        "Lower radial hall along the south-west wall of the Boss Ring.",
      id: "earth-s",
      name: "Loam Burrows",
      polygon: [
        { x: -190, y: -48 },
        { x: -151, y: -48 },
        EARTH_V_S_BOSS,
        earthBossPt(244),
        EARTH_V_SW_BOSS,
        EARTH_V_SW,
      ],
      role: "combat",
      spawnPlan: {
        enemies: "2× Loam Burrower + 1× Mushroom Archer",
      },
    },
    {
      biome: "earth",
      center: { x: -138, y: -36 },
      description: "Narrow southern wedge leading into the Bramble Vault.",
      id: "earth-se-south",
      name: "Root Cleft",
      polygon: [
        { x: -151, y: -48 },
        { x: -118, y: -48 },
        EARTH_V_SE_DIAG_BOSS,
        EARTH_V_S_BOSS,
      ],
      role: "combat",
      spawnPlan: {
        enemies: "2× Thorn Skirmisher + 1× Moss Slime",
      },
    },
    {
      biome: "earth",
      center: { x: -100, y: -33 },
      description: "South-east vault guarded by the Earth Alpha Guardian.",
      id: "earth-se",
      name: "Bramble Vault",
      polygon: [
        { x: -118, y: -48 },
        { x: -76, y: -48 },
        { x: -76, y: -18 },
        EARTH_V_SE_BOSS,
        earthBossPt(297),
        EARTH_V_SE_DIAG_BOSS,
      ],
      role: "relic",
      spawnPlan: {
        enemies: "Alpha Bramble Sprite",
        reward: "Earth Relic #1",
      },
    },
    {
      biome: "earth",
      center: { x: -104, y: -10 },
      description: "Eastern bend leading up to the Healing Fountain sanctuary.",
      id: "earth-ese",
      name: "Spore Gallery",
      polygon: [
        EARTH_V_SE_BOSS,
        { x: -76, y: -18 },
        { x: -76, y: -2 },
        EARTH_V_ESE_BOSS,
        earthBossPt(335),
      ],
      role: "combat",
      spawnPlan: {
        enemies: "2× Rootcaller + 1× Moss Slime",
      },
    },
    {
      biome: "earth",
      center: { x: -104, y: 4 },
      description:
        "Calm sanctuary directly east of the Boss Room with the floor Healing Fountain.",
      id: "earth-e",
      name: "Spring of Roots",
      polygon: [
        EARTH_V_ESE_BOSS,
        { x: -76, y: -2 },
        { x: -76, y: 14 },
        EARTH_V_E_BOSS,
        earthBossPt(7),
      ],
      role: "fountain",
      spawnPlan: {
        feature: "Mossroot Healing Fountain + Forage Spot",
      },
    },
    {
      biome: "earth",
      center: { x: -100, y: 26 },
      description:
        "High-intensity north-east bastion protecting a bonus gem & treasure cache.",
      id: "earth-ne",
      name: "Canopy Bastion",
      polygon: [
        EARTH_V_E_BOSS,
        { x: -76, y: 14 },
        { x: -76, y: 48 },
        { x: -90, y: 48 },
        EARTH_V_NE_BOSS,
        earthBossPt(35),
      ],
      role: "elite",
      spawnPlan: {
        enemies: "Stoneback Mimic + Mushroom Archer + 2× Sproutling",
        reward: "Treasure Cache + Gem",
      },
    },
    {
      biome: "earth",
      center: { x: -126, y: 34 },
      description: "Upper-right radial chamber north-east of the Boss Room.",
      id: "earth-n",
      name: "Sunlit Hollow",
      polygon: [
        EARTH_V_NE_BOSS,
        { x: -90, y: 48 },
        { x: -150, y: 48 },
        EARTH_V_N_BOSS,
        earthBossPt(68),
      ],
      role: "combat",
      spawnPlan: {
        enemies: "2× Thorn Skirmisher + 1× Loam Burrower",
      },
    },
    {
      biome: "earth",
      center: { x: -168, y: 34 },
      description:
        "Upper-left radial hall curving toward the Mossroot Reliquary.",
      id: "earth-nnw",
      name: "Thorn Gallery",
      polygon: [
        EARTH_V_N_BOSS,
        { x: -150, y: 48 },
        EARTH_V_NNW_OUTER,
        EARTH_V_NNW_BOSS,
        earthBossPt(102),
      ],
      role: "combat",
      spawnPlan: {
        enemies: "2× Rootcaller + 1× Stoneback Mimic",
      },
    },
    {
      biome: "earth",
      center: { x: -206, y: 34 },
      description:
        "Quiet north-west reliquary tucked in the far corner of the floor.",
      id: "earth-nw",
      name: "Mossroot Reliquary",
      polygon: [
        { x: -224, y: 22 },
        EARTH_V_NW,
        EARTH_V_NW_DIAG,
        EARTH_V_NNW_OUTER,
        { x: -224, y: 48 },
      ],
      role: "relic",
      spawnPlan: {
        enemies: "1× Moss Slime + 1× Rootcaller",
        reward: "Earth Relic #2 + Loot",
      },
    },
    {
      biome: "earth",
      center: { x: -194, y: 14 },
      description:
        "Final antechamber directly north of the solid Entry wall, opening into the Boss Room.",
      id: "earth-wnw",
      name: "Sanctum Threshold",
      polygon: [
        { x: -224, y: 7.5 },
        EARTH_V_ENTRY_N_BOSS,
        earthBossPt(135),
        EARTH_V_NNW_BOSS,
        EARTH_V_NW_DIAG,
        EARTH_V_NW,
        { x: -224, y: 22 },
      ],
      role: "combat",
      spawnPlan: {
        enemies: "Final Guardian Pair before Boss Arch",
      },
    },
    {
      biome: "earth",
      center: { x: EARTH_CX, y: EARTH_CY },
      description:
        "Central circular Boss Arena housing Mossroot Golem and Floor 2 Stairs.",
      id: "earth-boss",
      name: "Mossroot Sanctum",
      polygon: Array.from({ length: 16 }, (_, i) =>
        circlePt(EARTH_CX, EARTH_CY, EARTH_BOSS_R, (i * 360) / 16),
      ),
      role: "boss",
      spawnPlan: {
        enemies: "Mossroot Golem (Lv. 10)",
        feature: "Floor 2 Ascending Staircase Portal",
      },
    },
  ],
  solidWalls: [
    // Solid north Entry corridor wall (blocks shortcutting straight to the final room!)
    {
      from: { x: -224, y: 7.5 },
      id: "earth-wall-entry-n",
      to: EARTH_V_ENTRY_N_BOSS,
    },
    // Solid diagonal spoke separating SW from S (forces detour through SSW corner)
    {
      from: EARTH_V_SW_BOSS,
      id: "earth-wall-sw-s",
      to: EARTH_V_SW,
    },
    // Solid NW inner vertical partition (forces detour through NW Reliquary before WNW)
    {
      from: EARTH_V_NW_DIAG,
      id: "earth-wall-nw-inner",
      to: EARTH_V_NW,
    },
  ],
  treasurePos: { x: -207, y: -37 },
});

// ============================================================================
// FLOOR 2 · FROSTSPIRE REACH (FROST, Lv. 10–20)
// Sealed radial prism circuit built from shared vertices: Rime Entryway is a
// calm Entry Sanctum sealed on the North & East so each outer room has strictly
// one entrance and one exit counter-clockwise around the Frostbound Monolith.
// ============================================================================
const FROST_CX = -2;
const FROST_CY = 0;
const FROST_BOSS_R = 17;

const frostBossPt = (deg: number): GridPoint =>
  circlePoint(FROST_CX, FROST_CY, FROST_BOSS_R, deg);

const FROST_V_ENTRY_N_BOSS = frostBossPt(150);
const FROST_V_ENTRY_S_BOSS = frostBossPt(210);
const FROST_V_SW_S_BOSS = frostBossPt(242);
const FROST_V_S_SE_BOSS = frostBossPt(298);
const FROST_V_SE_E_BOSS = frostBossPt(330);
const FROST_V_E_NE_BOSS = frostBossPt(30);
const FROST_V_NE_N_BOSS = frostBossPt(62);
const FROST_V_N_NW_BOSS = frostBossPt(118);

export const FROST_FLOOR_PLAN: RadialFloorPlan = buildRadialFloorPlan({
  biome: "frost",
  bossAccentColor: "#38bdf8",
  bossCenter: { x: FROST_CX, y: FROST_CY },
  bossDoorAnglesDeg: [134],
  bossDoorHalfSpanDeg: 12,
  bossRadius: FROST_BOSS_R,
  bossStairsPos: { x: FROST_CX + 8.5, y: 0 },
  bounds: {
    maxX: 72,
    maxY: RADIAL_FLOOR_HALF_HEIGHT,
    minX: -76,
    minY: -RADIAL_FLOOR_HALF_HEIGHT,
  },
  dividedWalls: [
    {
      accentColor: "#38bdf8",
      doorEndT: 0.45,
      doorStartT: 0.25,
      from: { x: -76, y: -10 },
      id: "frost-div-entry-sw",
      to: FROST_V_ENTRY_S_BOSS,
    },
    {
      doorEndT: 0.65,
      doorStartT: 0.35,
      from: FROST_V_SW_S_BOSS,
      id: "frost-div-sw-s",
      to: { x: -24, y: -48 },
    },
    {
      doorEndT: 0.65,
      doorStartT: 0.35,
      from: FROST_V_S_SE_BOSS,
      id: "frost-div-s-se",
      to: { x: 20, y: -48 },
    },
    {
      accentColor: "#38bdf8",
      doorEndT: 0.6,
      doorStartT: 0.4,
      from: FROST_V_SE_E_BOSS,
      id: "frost-div-se-e",
      to: { x: 72, y: -12 },
    },
    {
      accentColor: "#38bdf8",
      doorEndT: 0.6,
      doorStartT: 0.4,
      from: FROST_V_E_NE_BOSS,
      id: "frost-div-e-ne",
      to: { x: 72, y: 12 },
    },
    {
      doorEndT: 0.65,
      doorStartT: 0.35,
      from: FROST_V_NE_N_BOSS,
      id: "frost-div-ne-n",
      to: { x: 20, y: 48 },
    },
    {
      doorEndT: 0.65,
      doorStartT: 0.35,
      from: FROST_V_N_NW_BOSS,
      id: "frost-div-n-nw",
      to: { x: -24, y: 48 },
    },
  ],
  entrySpawn: { x: -68, y: 0 },
  floorNumber: 2,
  fountainPos: { x: 46, y: 0 },
  name: "Floor 2 · Frostspire Reach",
  relicPositions: [
    { x: -2, y: 34 }, // North Glacial Reliquary
    { x: -42, y: -33 }, // South-West Crystal Vault
  ],
  rooms: [
    {
      biome: "frost",
      center: { x: -50, y: 0 },
      description:
        "Calm ice Entry Sanctum sealed from the outer circuit until you step south.",
      id: "frost-entry",
      name: "Rime Entryway",
      polygon: [
        { x: -76, y: -10 },
        FROST_V_ENTRY_S_BOSS,
        frostBossPt(180),
        FROST_V_ENTRY_N_BOSS,
        { x: -76, y: 10 },
      ],
      role: "entry",
      spawnPlan: {
        feature: "Safe Entry Sanctum · Healing Fountain + Lore Stone",
      },
    },
    {
      biome: "frost",
      center: { x: -48, y: -31 },
      description: "South-west vault holding the floor's first Frost Relic.",
      id: "frost-sw",
      name: "Crystal Vault",
      polygon: [
        { x: -76, y: -48 },
        { x: -24, y: -48 },
        FROST_V_SW_S_BOSS,
        FROST_V_ENTRY_S_BOSS,
        { x: -76, y: -10 },
      ],
      role: "relic",
      spawnPlan: {
        enemies: "7× Frost Vanguard",
        reward: "Frost Relic #1",
      },
    },
    {
      biome: "frost",
      center: { x: -2, y: -34 },
      description: "Lower crystal rift along the southern boss wall.",
      id: "frost-s",
      name: "Frozen Rift",
      polygon: [
        { x: -24, y: -48 },
        { x: 20, y: -48 },
        FROST_V_S_SE_BOSS,
        frostBossPt(270),
        FROST_V_SW_S_BOSS,
      ],
      role: "combat",
      spawnPlan: {
        enemies: "6× Frost Rift Pack",
      },
    },
    {
      biome: "frost",
      center: { x: 46, y: -31 },
      description: "Heavy south-east bastion defending high-tier frost loot.",
      id: "frost-se",
      name: "Permafrost Bastion",
      polygon: [
        { x: 20, y: -48 },
        { x: 72, y: -48 },
        { x: 72, y: -12 },
        FROST_V_SE_E_BOSS,
        FROST_V_S_SE_BOSS,
      ],
      role: "elite",
      spawnPlan: {
        enemies: "6× Permafrost Elite Pack",
        reward: "Rare Gem + Treasure",
      },
    },
    {
      biome: "frost",
      center: { x: 46, y: 0 },
      description:
        "Serene sanctuary directly opposite entry housing the Frostwell Fountain.",
      id: "frost-e",
      name: "Frostwell Sanctuary",
      polygon: [
        FROST_V_SE_E_BOSS,
        { x: 72, y: -12 },
        { x: 72, y: 12 },
        FROST_V_E_NE_BOSS,
        frostBossPt(0),
      ],
      role: "fountain",
      spawnPlan: {
        feature: "Frostwell Healing Fountain",
      },
    },
    {
      biome: "frost",
      center: { x: 46, y: 31 },
      description: "North-east ice armory guarded by the Hoarfrost Warden.",
      id: "frost-ne",
      name: "Icicle Armory",
      polygon: [
        FROST_V_E_NE_BOSS,
        { x: 72, y: 12 },
        { x: 72, y: 48 },
        { x: 20, y: 48 },
        FROST_V_NE_N_BOSS,
      ],
      role: "treasure",
      spawnPlan: {
        enemies: "Alpha Hoarfrost Warden + 6× Frost Guard",
        reward: "Bonus Weapon + Gem + Rimeglass Lens",
      },
    },
    {
      biome: "frost",
      center: { x: -2, y: 34 },
      description:
        "Upper prism chamber guarding the floor's second Frost Relic.",
      id: "frost-n",
      name: "Glacial Reliquary",
      polygon: [
        FROST_V_N_NW_BOSS,
        frostBossPt(90),
        FROST_V_NE_N_BOSS,
        { x: 20, y: 48 },
        { x: -24, y: 48 },
      ],
      role: "relic",
      spawnPlan: {
        enemies: "6× Crystal Arch Pack",
        reward: "Frost Relic #2",
      },
    },
    {
      biome: "frost",
      center: { x: -48, y: 31 },
      description:
        "Final north-west crystal gallery opening directly into the Frostbound Monolith arena.",
      id: "frost-nw",
      name: "Shattered Gallery",
      polygon: [
        { x: -76, y: 10 },
        FROST_V_ENTRY_N_BOSS,
        frostBossPt(134),
        FROST_V_N_NW_BOSS,
        { x: -24, y: 48 },
        { x: -76, y: 48 },
      ],
      role: "combat",
      spawnPlan: {
        enemies: "7× Shattered Gallery Vanguard before Boss Arch",
      },
    },
    {
      biome: "frost",
      center: { x: FROST_CX, y: FROST_CY },
      description:
        "Central circular Frost Boss Arena housing Frostbound Monolith.",
      id: "frost-boss",
      name: "Frostspire Sanctum",
      polygon: Array.from({ length: 16 }, (_, i) =>
        circlePt(FROST_CX, FROST_CY, FROST_BOSS_R, (i * 360) / 16),
      ),
      role: "boss",
      spawnPlan: {
        enemies: "Frostbound Monolith (Lv. 20)",
        feature: "Floor 3 Ascending Staircase Portal",
      },
    },
  ],
  solidWalls: [
    // Unbroken north wall sealing Rime Entryway from Shattered Gallery
    {
      from: { x: -76, y: 10 },
      id: "frost-wall-entry-north",
      to: FROST_V_ENTRY_N_BOSS,
    },
  ],
  treasurePos: { x: 46, y: 31 },
});

// ============================================================================
// FLOOR 3 · EMBER CALDERA (FIRE, Lv. 20–30)
// Sealed volcanic crucible circuit built from shared vertices: Ash Gatehouse is
// a calm Entry Sanctum sealed on the North & East so each outer room has strictly
// one entrance and one exit counter-clockwise before the single Boss Pit arch.
// ============================================================================
const FIRE_CX = 150;
const FIRE_CY = 0;
const FIRE_BOSS_R = 18;

const fireBossPt = (deg: number): GridPoint =>
  circlePoint(FIRE_CX, FIRE_CY, FIRE_BOSS_R, deg);

const FIRE_V_ENTRY_N_BOSS = fireBossPt(150);
const FIRE_V_ENTRY_S_BOSS = fireBossPt(210);
const FIRE_V_SW_S_BOSS = fireBossPt(242);
const FIRE_V_S_SE_BOSS = fireBossPt(298);
const FIRE_V_SE_E_BOSS = fireBossPt(330);
const FIRE_V_E_NE_BOSS = fireBossPt(30);
const FIRE_V_NE_N_BOSS = fireBossPt(62);
const FIRE_V_N_NW_BOSS = fireBossPt(118);

export const FIRE_FLOOR_PLAN: RadialFloorPlan = buildRadialFloorPlan({
  biome: "fire",
  bossAccentColor: "#ea580c",
  bossCenter: { x: FIRE_CX, y: FIRE_CY },
  bossDoorAnglesDeg: [134],
  bossDoorHalfSpanDeg: 12,
  bossRadius: FIRE_BOSS_R,
  bossStairsPos: { x: FIRE_CX + 9.0, y: 0 },
  bounds: {
    maxX: 228,
    maxY: RADIAL_FLOOR_HALF_HEIGHT,
    minX: 72,
    minY: -RADIAL_FLOOR_HALF_HEIGHT,
  },
  dividedWalls: [
    {
      accentColor: "#ea580c",
      doorEndT: 0.45,
      doorStartT: 0.25,
      from: { x: 72, y: -10 },
      id: "fire-div-entry-sw",
      to: FIRE_V_ENTRY_S_BOSS,
    },
    {
      doorEndT: 0.65,
      doorStartT: 0.35,
      from: FIRE_V_SW_S_BOSS,
      id: "fire-div-sw-s",
      to: { x: 124, y: -48 },
    },
    {
      doorEndT: 0.65,
      doorStartT: 0.35,
      from: FIRE_V_S_SE_BOSS,
      id: "fire-div-s-se",
      to: { x: 176, y: -48 },
    },
    {
      doorEndT: 0.6,
      doorStartT: 0.4,
      from: FIRE_V_SE_E_BOSS,
      id: "fire-div-se-e",
      to: { x: 228, y: -12 },
    },
    {
      accentColor: "#f59e0b",
      doorEndT: 0.6,
      doorStartT: 0.4,
      from: FIRE_V_E_NE_BOSS,
      id: "fire-div-e-ne",
      to: { x: 228, y: 12 },
    },
    {
      doorEndT: 0.65,
      doorStartT: 0.35,
      from: FIRE_V_NE_N_BOSS,
      id: "fire-div-ne-n",
      to: { x: 176, y: 48 },
    },
    {
      doorEndT: 0.65,
      doorStartT: 0.35,
      from: FIRE_V_N_NW_BOSS,
      id: "fire-div-n-nw",
      to: { x: 124, y: 48 },
    },
  ],
  entrySpawn: { x: 80, y: 0 },
  floorNumber: 3,
  fountainPos: { x: 202, y: 31 },
  name: "Floor 3 · Ember Caldera",
  relicPositions: [
    { x: 202, y: -31 }, // South-East Obsidian Vault
    { x: 98, y: 31 }, // North-West Ash Reliquary
  ],
  rooms: [
    {
      biome: "fire",
      center: { x: 98, y: 0 },
      description:
        "Calm volcanic Entry Sanctum sealed from the crucible until you step south.",
      id: "fire-entry",
      name: "Ash Gatehouse",
      polygon: [
        { x: 72, y: -10 },
        FIRE_V_ENTRY_S_BOSS,
        fireBossPt(180),
        FIRE_V_ENTRY_N_BOSS,
        { x: 72, y: 10 },
      ],
      role: "entry",
      spawnPlan: {
        feature:
          "Safe Entry Sanctum · Healing Fountain + Crucible warning plaque",
      },
    },
    {
      biome: "fire",
      center: { x: 98, y: -30 },
      description: "First forge chamber south-west of the boss pit.",
      id: "fire-sw",
      name: "Cinder Foundry",
      polygon: [
        { x: 72, y: -48 },
        { x: 124, y: -48 },
        FIRE_V_SW_S_BOSS,
        FIRE_V_ENTRY_S_BOSS,
        { x: 72, y: -10 },
      ],
      role: "combat",
      spawnPlan: {
        enemies: "7× Cinder Foundry Vanguard",
      },
    },
    {
      biome: "fire",
      center: { x: 150, y: -33 },
      description: "Scorched lower trench along the southern boss wall.",
      id: "fire-s",
      name: "Slag Pit",
      polygon: [
        { x: 124, y: -48 },
        { x: 176, y: -48 },
        FIRE_V_S_SE_BOSS,
        fireBossPt(270),
        FIRE_V_SW_S_BOSS,
      ],
      role: "combat",
      spawnPlan: {
        enemies: "6× Slag Pit Pack",
      },
    },
    {
      biome: "fire",
      center: { x: 202, y: -31 },
      description: "Obsidian side vault guarded by the Alpha Fire Elemental.",
      id: "fire-se",
      name: "Obsidian Vault",
      polygon: [
        { x: 176, y: -48 },
        { x: 228, y: -48 },
        { x: 228, y: -12 },
        FIRE_V_SE_E_BOSS,
        FIRE_V_S_SE_BOSS,
      ],
      role: "relic",
      spawnPlan: {
        enemies: "Alpha Fire Elemental + 6× Obsidian Guard",
        reward: "Fire Relic #1",
      },
    },
    {
      biome: "fire",
      center: { x: 202, y: 0 },
      description: "Forgemaster's anvil chamber holding high-tier gear.",
      id: "fire-e",
      name: "Brimstone Anvil",
      polygon: [
        FIRE_V_SE_E_BOSS,
        { x: 228, y: -12 },
        { x: 228, y: 12 },
        FIRE_V_E_NE_BOSS,
        fireBossPt(0),
      ],
      role: "treasure",
      spawnPlan: {
        enemies: "6× Brimstone Anvil Guard",
        reward: "Weapon + Gem + Supply Cache",
      },
    },
    {
      biome: "fire",
      center: { x: 202, y: 31 },
      description:
        "Warm healing oasis restoring the wanderer before the northern elite gauntlet.",
      id: "fire-ne",
      name: "Ember Spring",
      polygon: [
        FIRE_V_E_NE_BOSS,
        { x: 228, y: 12 },
        { x: 228, y: 48 },
        { x: 176, y: 48 },
        FIRE_V_NE_N_BOSS,
      ],
      role: "fountain",
      spawnPlan: {
        feature: "Ember Healing Fountain",
      },
    },
    {
      biome: "fire",
      center: { x: 150, y: 33 },
      description:
        "Pre-boss elite roost guarded by the Alpha Phoenix and its retinue.",
      id: "fire-n",
      name: "Crucible Gauntlet",
      polygon: [
        FIRE_V_N_NW_BOSS,
        fireBossPt(90),
        FIRE_V_NE_N_BOSS,
        { x: 176, y: 48 },
        { x: 124, y: 48 },
      ],
      role: "elite",
      spawnPlan: {
        enemies: "Alpha Phoenix + 6× Crucible Guard",
        reward: "Rare Gem + XP Surge",
      },
    },
    {
      biome: "fire",
      center: { x: 98, y: 31 },
      description:
        "Final volcanic reliquary opening directly into the Caldera Throne.",
      id: "fire-nw",
      name: "Ash Reliquary",
      polygon: [
        { x: 72, y: 10 },
        FIRE_V_ENTRY_N_BOSS,
        fireBossPt(134),
        FIRE_V_N_NW_BOSS,
        { x: 124, y: 48 },
        { x: 72, y: 48 },
      ],
      role: "relic",
      spawnPlan: {
        enemies: "6× Ash Reliquary Vanguard before Boss Arch",
        reward: "Fire Relic #2",
      },
    },
    {
      biome: "fire",
      center: { x: FIRE_CX, y: FIRE_CY },
      description:
        "Central circular Boss Pit housing Cinder Wyrm and the Summit threshold stairs.",
      id: "fire-boss",
      name: "Caldera Throne",
      polygon: Array.from({ length: 16 }, (_, i) =>
        circlePt(FIRE_CX, FIRE_CY, FIRE_BOSS_R, (i * 360) / 16),
      ),
      role: "boss",
      spawnPlan: {
        enemies: "Cinder Wyrm (Lv. 30)",
        feature: "Floor 4 Ascending Staircase Portal",
      },
    },
  ],
  solidWalls: [
    // Unbroken north wall sealing Ash Gatehouse from Ash Reliquary
    {
      from: { x: 72, y: 10 },
      id: "fire-wall-entry-north",
      to: FIRE_V_ENTRY_N_BOSS,
    },
  ],
  treasurePos: { x: 202, y: 0 },
});

/** All 3 fluid nonlinear radial Tower floor blueprints (Earth, Frost, Fire). */
export const RADIAL_FLOOR_PLANS: readonly RadialFloorPlan[] = [
  EARTH_FLOOR_PLAN,
  FROST_FLOOR_PLAN,
  FIRE_FLOOR_PLAN,
];

/**
 * Returns the fluid radial floor plan enclosing `x`, or `null` for Sanctum,
 * Rest Landings, Floor 4, or the Summit.
 * @param x - World X coordinate
 * @returns Matching radial floor plan or `null`
 */
export function getRadialFloorPlanForX(x: number): RadialFloorPlan | null {
  for (const plan of RADIAL_FLOOR_PLANS) {
    if (x > plan.bounds.minX && x <= plan.bounds.maxX) {
      return plan;
    }
  }
  return null;
}

/**
 * Finds the exact discrete radial room enclosing a world point via polygon hit-test.
 * @param point - World coordinate
 * @returns Matching `DiscreteRoomDef` or `null`
 */
export function getDiscreteRoomAtPoint(
  point: GridPoint,
): DiscreteRoomDef | null {
  const plan = getRadialFloorPlanForX(point.x);
  if (!plan) return null;
  // Prioritize central Boss Room circle when inside it
  const bossDist = Math.hypot(
    point.x - plan.bossCenter.x,
    point.y - plan.bossCenter.y,
  );
  if (bossDist <= plan.bossRadius) {
    return plan.rooms.find((r) => r.role === "boss") ?? null;
  }
  for (const room of plan.rooms) {
    if (room.role === "boss") continue;
    if (pointInPolygon(point, room.polygon)) {
      return room;
    }
  }
  return null;
}

/** Returns every solid spoke & circular Boss Room wall across Floors 1–3. */
export function getAllRadialFloorWalls(): RadialWallSegment[] {
  return RADIAL_FLOOR_PLANS.flatMap((plan) => plan.walls);
}

/** Returns every walkable dashed doorway threshold across Floors 1–3. */
export function getAllRadialFloorDoorways(): RoomDoorwaySegment[] {
  return RADIAL_FLOOR_PLANS.flatMap((plan) => plan.doorways);
}

/** Returns all discrete rooms matching a given role inside one floor plan. */
export function getRoomsByRole(
  plan: RadialFloorPlan,
  role: TowerRoomRole,
): DiscreteRoomDef[] {
  return plan.rooms.filter((room) => room.role === role);
}
