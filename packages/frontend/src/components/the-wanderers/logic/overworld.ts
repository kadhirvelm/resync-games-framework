import {
  WANDERERS_ZONE_SPAWNS,
  type WanderersMetaFlags,
} from "@resync-game-framework/api";
import { getEnemyVisualSet } from "../data/enemyVisualSet";
import { THE_WANDERERS_WARDEN_HOLT_PORTRAIT_SRC } from "../data/npcVisualSet";
import {
  ENEMY_ARCHETYPES,
  type ForageSpot,
  type LoreSpot,
} from "../data/regionContent";
import {
  computeDerivedStats,
  createEmptyGameplayState,
  EMPTY_ALLOCATED_STATS,
  withDefaultLoadout,
} from "./gameplayLoop";
import type {
  EnemyInstance,
  GameplayState,
  WorldLootPickup,
} from "./gameplayTypes";
import { type BackpackState, createEmptyBackpack } from "./inventory";
import { applySanctumMetaLoadout } from "./metaProgression";
import { createNpcInstance, type NpcDefinition, type NpcInstance } from "./npc";
import {
  DEFAULT_WANDERER_CONFIG,
  type GridBounds,
  type GridPoint,
  type WandererConfig,
} from "./wandererSimulation";
import { summarizeBackpackHaul, WILDS_LOOT_BY_ID } from "./wildsLoot";
import type { WorldMapData } from "./worldMap";

/** Active standalone overworld screen when browsing outside the Tower. */
export type OverworldScreen = "none" | "wilds" | "bramblewick";

/** Meta flag unlocked after defeating the first Tower (or toggled via Admin). */
export const OVERWORLD_FLAG_UNLOCKED = "overworld_unlocked";

/** Meta flag recording the last safe town visited for overworld respawn. */
export const OVERWORLD_FLAG_LAST_TOWN = "overworld_last_town";

/** Meta flag recording that the player discovered Bramblewick. */
export const OVERWORLD_FLAG_VISITED_BRAMBLEWICK =
  "overworld_visited_bramblewick";

/** Meta flag recording that the distant-towers horizon toast has been shown. */
export const OVERWORLD_FLAG_SEEN_TOWERS_VISTA = "overworld_distant_towers_seen";

/** Action tag emitted by gate portals entering the standalone Wild Road screen. */
export const ACTION_ENTER_OVERWORLD_WILDS = "enter-overworld-wilds";

/** Action tag emitted by the West exit portal returning to Haven Town. */
export const ACTION_ENTER_HAVEN_TOWN = "enter-haven-town";

/** Action tag emitted by the East exit portal entering Bramblewick. */
export const ACTION_ENTER_BRAMBLEWICK = "enter-bramblewick";

/** Action tag emitted by the shared Town Vault Chest in Bramblewick. */
const ACTION_OPEN_STASH = "open-stash";

/** Valid town identifiers in the opening overworld region. */
export type OverworldTownId = "haven" | "bramblewick";

/** Axis-aligned safe-zone rectangle defining a town interior. */
export interface OverworldTownRect {
  maxX: number;
  maxY: number;
  minX: number;
  minY: number;
}

/** Definition for a safe haven town inside the overworld flow. */
export interface OverworldTownSpec {
  accentColor: string;
  id: OverworldTownId;
  name: string;
  spawn: GridPoint;
  tagline: string;
  towerName: string;
}

/** Compact bounds for the standalone Exploration Wilds (`"wilds"`) road screen. */
export const OVERWORLD_WILDS_BOUNDS: GridBounds = {
  maxX: 76,
  maxY: 18,
  minX: 0,
  minY: -18,
};

/** Compact bounds for the standalone Bramblewick safe town screen. */
export const BRAMBLEWICK_BOUNDS: GridBounds = {
  maxX: 26,
  maxY: 10,
  minX: 0,
  minY: -10,
};

/** Haven Town spawn when coming west back from the Wild Road. */
export const HAVEN_FROM_WILDS_SPAWN: GridPoint = { x: 8.6, y: 0 };

/** Wild Road spawn when exiting east out of Haven Town. */
export const WILDS_FROM_HAVEN_SPAWN: GridPoint = { x: 5.5, y: 0 };

/** Wild Road spawn when exiting west out of Bramblewick. */
export const WILDS_FROM_BRAMBLEWICK_SPAWN: GridPoint = { x: 70.5, y: 0 };

/** Default spawn inside Bramblewick (second safe town). */
export const BRAMBLEWICK_SPAWN: GridPoint = { x: 5.5, y: 0 };

/** Position of the sealed Tower II gate inside Bramblewick's standalone map. */
export const BRAMBLEWICK_TOWER_POS: GridPoint = { x: 17.5, y: 5.4 };

/** Halfway Wayfarer's Campfire & Healing Fountain on the Wild Road. */
export const OVERWORLD_CAMPFIRE_POS: GridPoint = { x: 38, y: 2.2 };

/** Hollow Brook bridge center (southern exploration detour). */
export const OVERWORLD_BROOK_BRIDGE_POS: GridPoint = { x: 48, y: -6.8 };

/** Old Watch Cairn standing stone circle (northern ridge viewpoint). */
export const OVERWORLD_WATCH_CAIRN_POS: GridPoint = { x: 25, y: 11.4 };

/** Lantern posts along the cobbled road (leading lines without quest arrows). */
export const OVERWORLD_ROAD_LANTERNS: readonly GridPoint[] = [
  { x: 6, y: 2.1 },
  { x: 16, y: -1.9 },
  { x: 27, y: 2.4 },
  { x: 41, y: 2.9 },
  { x: 53, y: -1.4 },
  { x: 63, y: 2.1 },
  { x: 71, y: -1.9 },
];

/** The two safe haven towns connected by the Whispering Meadow wild road. */
export const OVERWORLD_TOWNS: Readonly<
  Record<OverworldTownId, OverworldTownSpec>
> = {
  bramblewick: {
    accentColor: "#38bdf8",
    id: "bramblewick",
    name: "Bramblewick",
    spawn: BRAMBLEWICK_SPAWN,
    tagline: "Frontier Watch Village",
    towerName: "Stonewatch Spire (Tower II)",
  },
  haven: {
    accentColor: "#e89c3d",
    id: "haven",
    name: "Haven Town",
    spawn: { ...WANDERERS_ZONE_SPAWNS.home },
    tagline: "First Spire Sanctuary",
    towerName: "Haven Spire (Tower I)",
  },
};

/** Optional summary returned when a player dies on the wild road and wakes in town. */
export interface OverworldDeathReport {
  lostItemCount: number;
  lostStacks: number;
  lostValue: number;
  respawnTownId: OverworldTownId;
  respawnTownName: string;
}

/** Curated hostile creature spawn along the standalone Wild Road screen. */
export interface OverworldEnemySpawn {
  aggroRadius: number;
  attackCooldownSeconds: number;
  attackDamage: number;
  attackRange: number;
  health: number;
  id: string;
  kind: "slime" | "sprite";
  leashRadius: number;
  moveSpeed: number;
  name: string;
  point: GridPoint;
  projectileSpeed: number;
  telegraphSeconds: number;
  visualKey:
    | "acorn-sproutling"
    | "loam-burrower"
    | "moss-slime"
    | "mushroom-archer";
  xpReward: number;
}

/** Curated hostile wild creatures — tuned for Punch (`LMB`) + Dodge (`Space`). */
export const OVERWORLD_ENEMY_SPAWNS: readonly OverworldEnemySpawn[] = [
  // Crossroads outskirts (first quick punch encounter right inside the Wild Road)
  {
    aggroRadius: 7.5,
    attackCooldownSeconds: 1.45,
    attackDamage: 9,
    attackRange: 1.35,
    health: 38,
    id: "ow-slime-crossroads",
    kind: "slime",
    leashRadius: 12,
    moveSpeed: 1.75,
    name: "Roadside Slime",
    point: { x: 12.5, y: 0.4 },
    projectileSpeed: 0,
    telegraphSeconds: 0.52,
    visualKey: "moss-slime",
    xpReward: 20,
  },
  // Old Watch Cairn (north ridge detour)
  {
    aggroRadius: 8.5,
    attackCooldownSeconds: 1.55,
    attackDamage: 12,
    attackRange: 1.45,
    health: 52,
    id: "ow-burrower-cairn",
    kind: "slime",
    leashRadius: 13,
    moveSpeed: 2.0,
    name: "Cairn Burrower",
    point: { x: 25, y: 9.8 },
    projectileSpeed: 0,
    telegraphSeconds: 0.5,
    visualKey: "loam-burrower",
    xpReward: 30,
  },
  {
    aggroRadius: 8.0,
    attackCooldownSeconds: 1.85,
    attackDamage: 10,
    attackRange: 4.8,
    health: 40,
    id: "ow-archer-cairn",
    kind: "sprite",
    leashRadius: 13,
    moveSpeed: 1.65,
    name: "Ridgecap Archer",
    point: { x: 29.5, y: 12.6 },
    projectileSpeed: 5.8,
    telegraphSeconds: 0.62,
    visualKey: "mushroom-archer",
    xpReward: 30,
  },
  // Whispering Meadow ambush between crossroads & campfire
  {
    aggroRadius: 7.5,
    attackCooldownSeconds: 1.4,
    attackDamage: 10,
    attackRange: 1.35,
    health: 44,
    id: "ow-slime-meadow",
    kind: "slime",
    leashRadius: 12,
    moveSpeed: 1.85,
    name: "Meadow Slime",
    point: { x: 22.5, y: -3.2 },
    projectileSpeed: 0,
    telegraphSeconds: 0.5,
    visualKey: "moss-slime",
    xpReward: 22,
  },
  // Hollow Brook south detour
  {
    aggroRadius: 8.0,
    attackCooldownSeconds: 1.5,
    attackDamage: 11,
    attackRange: 1.4,
    health: 46,
    id: "ow-sprout-brook",
    kind: "slime",
    leashRadius: 13,
    moveSpeed: 2.1,
    name: "Brook Sproutling",
    point: { x: 44.5, y: -9.4 },
    projectileSpeed: 0,
    telegraphSeconds: 0.48,
    visualKey: "acorn-sproutling",
    xpReward: 26,
  },
  {
    aggroRadius: 8.0,
    attackCooldownSeconds: 1.45,
    attackDamage: 10,
    attackRange: 1.35,
    health: 42,
    id: "ow-slime-brook",
    kind: "slime",
    leashRadius: 12,
    moveSpeed: 1.8,
    name: "Reed Slime",
    point: { x: 52.5, y: -10.8 },
    projectileSpeed: 0,
    telegraphSeconds: 0.5,
    visualKey: "moss-slime",
    xpReward: 24,
  },
  // Bramblewick Outskirts (guard pack before the East town exit)
  {
    aggroRadius: 8.5,
    attackCooldownSeconds: 1.65,
    attackDamage: 13,
    attackRange: 1.5,
    health: 56,
    id: "ow-sprout-outskirts",
    kind: "slime",
    leashRadius: 12,
    moveSpeed: 2.15,
    name: "Bramble Sproutling",
    point: { x: 59, y: 1.4 },
    projectileSpeed: 0,
    telegraphSeconds: 0.48,
    visualKey: "acorn-sproutling",
    xpReward: 32,
  },
  {
    aggroRadius: 8.5,
    attackCooldownSeconds: 1.85,
    attackDamage: 12,
    attackRange: 5.0,
    health: 46,
    id: "ow-archer-outskirts",
    kind: "sprite",
    leashRadius: 12,
    moveSpeed: 1.7,
    name: "Outskirts Archer",
    point: { x: 64.5, y: -2.2 },
    projectileSpeed: 6.0,
    telegraphSeconds: 0.6,
    visualKey: "mushroom-archer",
    xpReward: 35,
  },
];

/** Curated trail pickups tucked behind ridges & brook bends (risked in your Pack!). */
const OVERWORLD_LOOT_SPAWNS: readonly {
  definitionId: string;
  id: string;
  point: GridPoint;
  quantity: number;
}[] = [
  {
    definitionId: "ironwood-timber",
    id: "ow-loot-crossroads-timber",
    point: { x: 14.5, y: 4.8 },
    quantity: 2,
  },
  {
    definitionId: "glowcap-spore",
    id: "ow-loot-meadow-spore",
    point: { x: 24.5, y: -5.4 },
    quantity: 2,
  },
  {
    definitionId: "monster-fang",
    id: "ow-loot-cairn-fang",
    point: { x: 25.5, y: 13.4 },
    quantity: 2,
  },
  {
    definitionId: "bluebell-tonic",
    id: "ow-loot-cairn-tonic",
    point: { x: 28.2, y: 11.2 },
    quantity: 1,
  },
  {
    definitionId: "hearth-jerky",
    id: "ow-loot-brook-jerky",
    point: { x: 48.2, y: -11.8 },
    quantity: 2,
  },
  {
    definitionId: "sunberry-elixir",
    id: "ow-loot-outskirts-elixir",
    point: { x: 62.5, y: 5.8 },
    quantity: 1,
  },
];

/** Carved roadside lore stones rewarding curiosity about the wider ring of towers. */
export const OVERWORLD_LORE_SPOTS: readonly LoreSpot[] = [
  {
    id: "ow-lore-crossroads",
    point: { x: 9.2, y: -2.6 },
    radius: 2.2,
    text: "Seven spires were raised along the old horizon. Haven's was only the first to fall silent.",
    title: "Weathered Mile-Stone",
  },
  {
    id: "ow-lore-cairn",
    point: { x: 24.2, y: 12.6 },
    radius: 2.4,
    text: "From the northern ridge, faint stone silhouettes pierce the mist far beyond Bramblewick.",
    title: "Old Watch Cairn",
  },
  {
    id: "ow-lore-brook",
    point: { x: 46.4, y: -4.8 },
    radius: 2.2,
    text: "Travelers once washed their packs in Hollow Brook before braving the Bramblewick road. Those who fell woke home empty-handed.",
    title: "Brook-Side Plaque",
  },
];

/**
 * Returns true when Haven Town's East Gate is open and the player can exit into
 * the standalone Whispering Meadow wild road.
 * @param metaFlags - Persistent meta/world flags
 * @param runsCompleted - Lifetime completed tower climbs
 * @returns True if the overworld is unlocked
 */
export function isOverworldUnlocked(
  metaFlags: WanderersMetaFlags | undefined,
  runsCompleted = 0,
): boolean {
  if (metaFlags?.[OVERWORLD_FLAG_UNLOCKED] === false) return false;
  return Boolean(metaFlags?.[OVERWORLD_FLAG_UNLOCKED]) || runsCompleted > 0;
}

/**
 * Resolves the last safe town visited for overworld respawn (defaults to `"haven"`).
 * @param metaFlags - Persistent meta/world flags
 * @returns Town ID (`"haven"` or `"bramblewick"`)
 */
export function getLastSafeTownId(
  metaFlags: WanderersMetaFlags | undefined,
): OverworldTownId {
  return metaFlags?.[OVERWORLD_FLAG_LAST_TOWN] === "bramblewick"
    ? "bramblewick"
    : "haven";
}

/**
 * Returns the evocative region label for a position inside the standalone Wild Road.
 * @param point - World position on the Wild Road
 * @returns Display region name for HUD / minimap
 */
export function getOverworldWildsRegionName(point: GridPoint): string {
  if (point.y >= 7.5 && point.x >= 16 && point.x <= 38) {
    return "Old Watch Cairn";
  }
  if (point.y <= -4.2 && point.x >= 36 && point.x <= 60) {
    return "Hollow Brook";
  }
  if (point.x >= 56) {
    return "Bramblewick Outskirts";
  }
  if (point.x >= 31) {
    return "Wayfarer's Rest";
  }
  return "Whispering Meadow";
}

/**
 * Generates the compact, standalone **Whispering Meadow Wild Road** map
 * (`76×36`, loaded ONLY while exploring outside town!).
 * @returns Immutable wild road `WorldMapData`
 */
export function generateOverworldWildsWorld(): WorldMapData {
  return {
    bounds: OVERWORLD_WILDS_BOUNDS,
    bridge: {
      height: 1.9,
      width: 5.2,
      x: OVERWORLD_BROOK_BRIDGE_POS.x,
      y: OVERWORLD_BROOK_BRIDGE_POS.y,
    },
    landmarks: [
      {
        color: "#e89c3d",
        id: "wilds-west-gate",
        name: "Road to Haven Town",
        point: { x: 2.5, y: 0 },
        radius: 3.8,
      },
      {
        color: "#6b8f4e",
        id: "whispering-crossroads",
        name: "Sunlit Crossroads",
        point: { x: 12, y: 0 },
        radius: 4.5,
      },
      {
        color: "#78716c",
        id: "old-watch-cairn",
        name: "Old Watch Cairn",
        point: OVERWORLD_WATCH_CAIRN_POS,
        radius: 5.2,
      },
      {
        color: "#ea580c",
        id: "wayfarers-rest",
        name: "Wayfarer's Rest",
        point: OVERWORLD_CAMPFIRE_POS,
        radius: 5.0,
      },
      {
        color: "#3b92c4",
        id: "hollow-brook",
        name: "Hollow Brook",
        point: OVERWORLD_BROOK_BRIDGE_POS,
        radius: 5.5,
      },
      {
        color: "#0284c7",
        id: "wilds-east-gate",
        name: "Gate to Bramblewick",
        point: { x: 73.5, y: 0 },
        radius: 4.2,
      },
    ],
    meadowPatches: [
      {
        color: "#e5ebd0",
        radiusX: 9,
        radiusY: 6.5,
        rotation: 0.08,
        x: 13,
        y: 1,
      },
      {
        color: "#dde6c8",
        radiusX: 10.5,
        radiusY: 6.8,
        rotation: -0.1,
        x: 25,
        y: 11.2,
      },
      {
        color: "#f2e7d0",
        radiusX: 7.5,
        radiusY: 5.2,
        rotation: 0.05,
        x: 38,
        y: 2.2,
      },
      {
        color: "#d6eaf0",
        radiusX: 11.5,
        radiusY: 5.6,
        rotation: -0.06,
        x: 48,
        y: -8.2,
      },
      {
        color: "#e2e9d2",
        radiusX: 9.5,
        radiusY: 6.8,
        rotation: 0.04,
        x: 63,
        y: 0.8,
      },
    ],
    paths: [
      // Main cobbled lantern road west ↔ east connecting both towns
      {
        points: [
          { x: 1.5, y: 0 },
          { x: 12, y: 0 },
          { x: 22, y: -0.6 },
          { x: 31, y: 1.2 },
          { x: 38, y: 2.2 },
          { x: 48, y: 1.4 },
          { x: 58, y: 0.2 },
          { x: 68, y: 0 },
          { x: 74.5, y: 0 },
        ],
        width: 2.3,
      },
      // Northern ridge detour up to Old Watch Cairn
      {
        points: [
          { x: 12, y: 0 },
          { x: 17, y: 5.2 },
          { x: 25, y: 11.4 },
          { x: 34, y: 7.5 },
          { x: 38, y: 2.2 },
        ],
        width: 1.45,
      },
      // Southern brook detour across the wooden footbridge
      {
        points: [
          { x: 38, y: 2.2 },
          { x: 41, y: -3.0 },
          { x: 48, y: -6.8 },
          { x: 54, y: -10.5 },
          { x: 63, y: -5.8 },
          { x: 68, y: 0 },
        ],
        width: 1.4,
      },
    ],
    pond: {
      center: { x: 48, y: -6.8 },
      radiusX: 7.2,
      radiusY: 2.5,
    },
    props: [
      // Triangle-design sightline breakers
      {
        collisionRadius: 0.85,
        kind: "rock",
        scale: 1.45,
        tint: "#8e887d",
        x: 16.2,
        y: 3.1,
      },
      {
        collisionRadius: 0.72,
        kind: "bush",
        scale: 1.35,
        tint: "#4c7d48",
        x: 17.6,
        y: 4.1,
      },
      {
        collisionRadius: 0.9,
        kind: "rock",
        scale: 1.5,
        tint: "#857f74",
        x: 25.5,
        y: -3.4,
      },
      {
        collisionRadius: 0.6,
        kind: "bush",
        scale: 1.25,
        tint: "#4b7a47",
        x: 28.8,
        y: -2.2,
      },
      {
        collisionRadius: 0.9,
        kind: "rock",
        scale: 1.55,
        tint: "#7e7870",
        x: 32.8,
        y: 6.2,
      },
      {
        collisionRadius: 0.7,
        kind: "bush",
        scale: 1.3,
        tint: "#527f4d",
        x: 46.5,
        y: 6.4,
      },
      {
        collisionRadius: 0.95,
        kind: "rock",
        scale: 1.6,
        tint: "#857e75",
        x: 57.5,
        y: -4.2,
      },
      {
        collisionRadius: 0.7,
        kind: "bush",
        scale: 1.25,
        tint: "#4d7c49",
        x: 61.8,
        y: 4.6,
      },
      // Wildflower accents
      {
        collisionRadius: 0,
        kind: "flower",
        scale: 1.05,
        tint: "#f59e0b",
        x: 10.2,
        y: 3.4,
      },
      {
        collisionRadius: 0,
        kind: "flower",
        scale: 1.1,
        tint: "#38bdf8",
        x: 23.0,
        y: 10.4,
      },
      {
        collisionRadius: 0,
        kind: "flower",
        scale: 1.0,
        tint: "#ec4899",
        x: 43.5,
        y: -7.8,
      },
      {
        collisionRadius: 0,
        kind: "flower",
        scale: 1.0,
        tint: "#f59e0b",
        x: 52.4,
        y: -9.4,
      },
    ],
    tufts: [
      { scale: 1.0, x: 8.4, y: 5.2 },
      { scale: 0.9, x: 19.0, y: -6.4 },
      { scale: 1.1, x: 21.6, y: 8.2 },
      { scale: 1.05, x: 35.0, y: 10.8 },
      { scale: 0.95, x: 42.8, y: 6.0 },
      { scale: 1.0, x: 51.5, y: -3.8 },
      { scale: 1.1, x: 57.2, y: -9.2 },
      { scale: 0.9, x: 66.6, y: 6.2 },
    ],
  };
}

/**
 * Generates the compact, standalone **Bramblewick** safe town map (`26×20`).
 * @returns Immutable Bramblewick `WorldMapData`
 */
export function generateBramblewickWorld(): WorldMapData {
  return {
    bounds: BRAMBLEWICK_BOUNDS,
    bridge: {
      height: 1.6,
      width: 4.2,
      x: 21.8,
      y: -5.4,
    },
    landmarks: [
      {
        color: "#0284c7",
        id: "bramblewick-square",
        name: "Bramblewick Square",
        point: { x: 12, y: 0 },
        radius: 6.2,
      },
      {
        color: "#64748b",
        id: "tower-2-sealed",
        name: "Stonewatch Spire (Sealed)",
        point: BRAMBLEWICK_TOWER_POS,
        radius: 3.4,
      },
    ],
    meadowPatches: [
      {
        color: "#ece6d8",
        radiusX: 9.5,
        radiusY: 6.8,
        rotation: 0,
        x: 12,
        y: 0,
      },
      {
        color: "#dde7ee",
        radiusX: 5.8,
        radiusY: 4.2,
        rotation: 0,
        x: BRAMBLEWICK_TOWER_POS.x,
        y: BRAMBLEWICK_TOWER_POS.y,
      },
    ],
    paths: [
      {
        points: [
          { x: 1.2, y: 0 },
          { x: 12, y: 0 },
          { x: BRAMBLEWICK_TOWER_POS.x, y: 0 },
          { x: BRAMBLEWICK_TOWER_POS.x, y: BRAMBLEWICK_TOWER_POS.y },
        ],
        width: 2.2,
      },
      {
        points: [
          { x: 12, y: -5.5 },
          { x: 12, y: 4.5 },
        ],
        width: 1.6,
      },
    ],
    pond: {
      center: { x: 21.8, y: -5.4 },
      radiusX: 2.2,
      radiusY: 1.5,
    },
    props: [
      {
        collisionRadius: 0,
        kind: "flower",
        scale: 1.05,
        tint: "#8b5cf6",
        x: 7.4,
        y: 3.8,
      },
      {
        collisionRadius: 0,
        kind: "flower",
        scale: 1.0,
        tint: "#3b82f6",
        x: 20.5,
        y: -2.6,
      },
      {
        collisionRadius: 0.35,
        kind: "bush",
        scale: 0.95,
        tint: "#5f985b",
        x: 21.8,
        y: 4.2,
      },
    ],
    tufts: [
      { scale: 1.0, x: 6.4, y: -5.4 },
      { scale: 0.95, x: 20.4, y: 1.8 },
      { scale: 1.0, x: 10.2, y: -6.2 },
    ],
  };
}

/** Exit gate archway placed on Haven Town's east fence once unlocked. */
export function createHavenEastRoadExitNpcs(): NpcInstance[] {
  const gateDef: NpcDefinition = {
    category: "shrine",
    collisionRadius: 0.7,
    facing: 1,
    hasCollision: false,
    id: "npc-haven-east-exit",
    interactionRadius: 3.2,
    interactions: [
      {
        actionTag: ACTION_ENTER_OVERWORLD_WILDS,
        description:
          "Leave the safety of Haven Town and walk the Whispering Meadow road toward Bramblewick.",
        id: "open-haven-east-exit",
        kind: "custom",
        label: "Enter Wild Road",
        title: "East Road · Whispering Meadow",
      },
    ],
    name: "East Road",
    promptLabel: "Explore Wild Road →",
    title: "To Bramblewick",
    visual: {
      accentColor: "#e89c3d",
      bobbing: false,
      labelColor: "#263349",
      scale: 1.35,
      shape: "road-exit",
    },
  };
  const signDef: NpcDefinition = {
    category: "signpost",
    collisionRadius: 0.45,
    facing: 1,
    hasCollision: true,
    id: "npc-east-gate-sign",
    interactionRadius: 2.8,
    interactions: [
      {
        id: "east-gate-sign-dialogue",
        kind: "dialogue",
        nodes: [
          {
            choices: [{ close: true, id: "ok", label: "Onward!" }],
            id: "main",
            speaker: "East Road Signpost",
            text: "East → Whispering Meadow & Bramblewick. Out on the road you can fight with Punch [LMB] and Dodge [Space]. If you fall, you'll wake in your last town with an empty Pack!",
          },
        ],
        startNodeId: "main",
        title: "East Road Signpost",
      },
    ],
    name: "East Road Sign",
    promptLabel: "Read Sign",
    title: "To Bramblewick →",
    visual: {
      accentColor: "#e89c3d",
      bobbing: false,
      labelColor: "#263349",
      scale: 1.12,
      shape: "sign",
    },
  };
  return [
    createNpcInstance(gateDef, { x: 10.6, y: 0 }),
    createNpcInstance(signDef, { x: 9.2, y: 2.3 }),
  ];
}

/** Instantiates the west & east town exit portals inside the Wild Road screen. */
export function createOverworldWildsNpcs(): NpcInstance[] {
  const westDef: NpcDefinition = {
    category: "shrine",
    collisionRadius: 0.7,
    facing: -1,
    hasCollision: false,
    id: "npc-wilds-to-haven",
    interactionRadius: 3.3,
    interactions: [
      {
        actionTag: ACTION_ENTER_HAVEN_TOWN,
        description: "Return west to the safety of Haven Town.",
        id: "return-to-haven-from-road",
        kind: "custom",
        label: "Enter Haven Town",
        title: "Haven Town Gate",
      },
    ],
    name: "← Haven Town",
    promptLabel: "← Return to Haven Town",
    title: "Safe Town",
    visual: {
      accentColor: "#e89c3d",
      bobbing: false,
      labelColor: "#263349",
      scale: 1.4,
      shape: "road-exit",
    },
  };
  const eastDef: NpcDefinition = {
    category: "shrine",
    collisionRadius: 0.7,
    facing: 1,
    hasCollision: false,
    id: "npc-wilds-to-bramblewick",
    interactionRadius: 3.3,
    interactions: [
      {
        actionTag: ACTION_ENTER_BRAMBLEWICK,
        description: "Enter the frontier safe town of Bramblewick.",
        id: "enter-bramblewick-from-road",
        kind: "custom",
        label: "Enter Bramblewick",
        title: "Bramblewick Gate",
      },
    ],
    name: "Bramblewick →",
    promptLabel: "Enter Bramblewick →",
    title: "Safe Town",
    visual: {
      accentColor: "#38bdf8",
      bobbing: false,
      labelColor: "#0c4a6e",
      scale: 1.45,
      shape: "road-exit",
    },
  };
  return [
    createNpcInstance(westDef, { x: 2.0, y: 0 }),
    createNpcInstance(eastDef, { x: 74.0, y: 0 }),
  ];
}

/** Instantiates all NPCs and the sealed Tower II gate inside Bramblewick. */
export function createBramblewickNpcs(): NpcInstance[] {
  const westExitDef: NpcDefinition = {
    category: "shrine",
    collisionRadius: 0.7,
    facing: -1,
    hasCollision: false,
    id: "npc-bramblewick-to-wilds",
    interactionRadius: 3.2,
    interactions: [
      {
        actionTag: ACTION_ENTER_OVERWORLD_WILDS,
        data: { fromTown: "bramblewick" },
        description: "Step west back onto the Whispering Meadow wild road.",
        id: "exit-bramblewick-west",
        kind: "custom",
        label: "Exit to Wild Road",
        title: "West Road · Whispering Meadow",
      },
    ],
    name: "← Wild Road",
    promptLabel: "← Explore Wild Road",
    title: "To Haven Town",
    visual: {
      accentColor: "#38bdf8",
      bobbing: false,
      labelColor: "#0c4a6e",
      scale: 1.35,
      shape: "road-exit",
    },
  };
  const signDef: NpcDefinition = {
    category: "signpost",
    collisionRadius: 0.45,
    facing: 1,
    hasCollision: true,
    id: "npc-bramblewick-sign",
    interactionRadius: 2.8,
    interactions: [
      {
        id: "bramblewick-sign-dialogue",
        kind: "dialogue",
        nodes: [
          {
            choices: [{ close: true, id: "ok", label: "Got it!" }],
            id: "main",
            speaker: "Bramblewick Signpost",
            text: "Welcome to Bramblewick! ← West: Wild Road & Haven Town · ↑ North: Stonewatch Spire (DO NOT ENTER — sealed).",
          },
        ],
        startNodeId: "main",
        title: "Bramblewick Signpost",
      },
    ],
    name: "Town Signpost",
    promptLabel: "Read Sign",
    title: "Bramblewick Square",
    visual: {
      accentColor: "#0284c7",
      bobbing: false,
      iconUrl: "/the-wanderers/terrain/sanctum/prop-signpost.webp",
      labelColor: "#263349",
      scale: 1.12,
      shape: "sign",
    },
  };
  const wardenDef: NpcDefinition = {
    category: "character",
    collisionRadius: 0.55,
    facing: -1,
    hasCollision: true,
    id: "npc-warden-holt",
    interactionRadius: 2.9,
    interactions: [
      {
        id: "warden-holt-dialogue",
        kind: "dialogue",
        nodes: [
          {
            choices: [
              {
                id: "ask-tower",
                label: "What's inside that tower?",
                nextNodeId: "about-tower",
              },
              {
                id: "ask-holt-lore",
                label: "How long have the Towers been here?",
                nextNodeId: "holt-lore",
              },
              {
                close: true,
                id: "leave",
                label: "Rest easy, Warden.",
              },
            ],
            id: "greeting",
            speaker: "Warden Holt",
            text: "Well met, Wanderer! You're safe inside Bramblewick — if you fall out on the wild road now, you'll wake back here by the hearth.",
          },
          {
            choices: [
              {
                close: true,
                id: "got-it-tower",
                label: "I'll come back later.",
              },
            ],
            id: "about-tower",
            speaker: "Warden Holt",
            text: "That's Stonewatch Spire — sealed tight for now. We nailed up the 'DO NOT ENTER' planks until the mist clears. Even stronger towers loom farther beyond the hills.",
          },
          {
            choices: [
              {
                id: "back-from-holt-lore",
                label: "Back",
                nextNodeId: "greeting",
              },
            ],
            id: "holt-lore",
            speaker: "Warden Holt",
            text: "Longer than any map we've kept. Old stories say there was just one at first — then the ground fractured around it. Even the road bends wrong when the mist rolls in.",
          },
        ],
        startNodeId: "greeting",
        title: "Warden Holt",
      },
    ],
    name: "Warden Holt",
    promptLabel: "Talk to Warden Holt",
    title: "Keeper of Bramblewick",
    visual: {
      accentColor: "#0284c7",
      bobbing: true,
      iconUrl: THE_WANDERERS_WARDEN_HOLT_PORTRAIT_SRC,
      labelColor: "#0c4a6e",
      scale: 1.25,
      shape: "figure",
    },
  };
  const hearthDef: NpcDefinition = {
    category: "shrine",
    collisionRadius: 0.65,
    facing: 1,
    hasCollision: true,
    id: "npc-bramblewick-hearth",
    interactionRadius: 2.8,
    interactions: [
      {
        actions: [
          {
            description:
              "Restores full HP and Mana and keeps Bramblewick as your safe respawn town.",
            effect: { fullHeal: true, kind: "restore" },
            id: "bramblewick-hearth-rest",
            label: "Rest at Hearth",
          },
        ],
        description:
          "Warm your hands at the Bramblewick Hearth. Restores full HP and Mana and marks Bramblewick as your safe respawn town.",
        id: "bramblewick-hearth-heal",
        kind: "service",
        label: "Rest at Hearth",
        title: "Bramblewick Hearth",
      },
    ],
    name: "Bramblewick Hearth",
    promptLabel: "Rest & Heal",
    title: "Town Respawn Waystone",
    visual: {
      accentColor: "#f97316",
      bobbing: true,
      iconUrl: "/the-wanderers/pickups/healing-fountain.png",
      labelColor: "#9a3412",
      scale: 1.18,
      shape: "shrine",
    },
  };
  const chestDef: NpcDefinition = {
    category: "container",
    collisionRadius: 0.55,
    facing: 1,
    hasCollision: true,
    id: "npc-bramblewick-chest",
    interactionRadius: 2.8,
    interactions: [
      {
        actionTag: ACTION_OPEN_STASH,
        description:
          "Access your shared Town Vault from Bramblewick to protect road finds before heading back out.",
        id: "open-bramblewick-stash",
        kind: "custom",
        label: "Open Storage",
        title: "Bramblewick Vault Chest",
      },
    ],
    name: "Vault Chest",
    promptLabel: "Open Storage",
    title: "Linked Town Vault",
    visual: {
      accentColor: "#f59e0b",
      bobbing: false,
      labelColor: "#92400e",
      scale: 1.15,
      shape: "chest",
    },
  };
  const tower2Def: NpcDefinition = {
    category: "signpost",
    collisionBox: {
      halfWidth: 2.5,
      maxYOffset: 4.5,
      minYOffset: -0.25,
    },
    collisionRadius: 2.2,
    facing: 1,
    hasCollision: true,
    id: "npc-tower-2-gate",
    interactionRadius: 3.8,
    interactions: [
      {
        id: "tower-2-locked-dialogue",
        kind: "dialogue",
        nodes: [
          {
            choices: [{ close: true, id: "step-back", label: "Fair enough." }],
            id: "locked",
            speaker: "Barricaded Gate",
            text: "DO NOT ENTER — Stonewatch Spire is sealed for now. Heavy timber planks and ward-rope block the archway. Check back in a future expedition!",
          },
        ],
        startNodeId: "locked",
        title: "Tower II · DO NOT ENTER",
      },
    ],
    name: "Stonewatch Spire",
    promptLabel: "DO NOT ENTER",
    title: "Sealed Tower II",
    visual: {
      accentColor: "#ef4444",
      bobbing: false,
      iconUrl: "/the-wanderers/ui/tower-portal.png",
      labelColor: "#991b1b",
      scale: 1.75,
      shape: "sealed-tower-gate",
    },
  };
  return [
    createNpcInstance(westExitDef, { x: 2.0, y: 0 }),
    createNpcInstance(signDef, { x: 5.2, y: 2.2 }),
    createNpcInstance(wardenDef, { x: 11.4, y: -2.2 }),
    createNpcInstance(hearthDef, { x: 13.8, y: 2.0 }),
    createNpcInstance(chestDef, { x: 8.6, y: -3.2 }),
    createNpcInstance(tower2Def, { ...BRAMBLEWICK_TOWER_POS }),
  ];
}

/**
 * Instantiates the tuned hostile wild creatures on the standalone Wild Road screen.
 * @returns Live hostile `EnemyInstance` array
 */
export function createOverworldWildEnemies(): EnemyInstance[] {
  return OVERWORLD_ENEMY_SPAWNS.map((spawn, idx) => {
    const arch = ENEMY_ARCHETYPES[spawn.kind];
    return {
      attackCooldownSeconds: spawn.attackCooldownSeconds,
      bleedDamagePerSecond: 0,
      bleedRemainingSeconds: 0,
      bleedTickAccumulator: 0,
      burnDamagePerSecond: 0,
      burnRemainingSeconds: 0,
      burnTickAccumulator: 0,
      chillRemainingSeconds: 0,
      confusionBuildup: 0,
      confusionRemainingSeconds: 0,
      encounterRewardXp: spawn.xpReward,
      facing: idx % 2 === 0 ? -1 : 1,
      health: spawn.health,
      hitFlashSeconds: 0,
      hitRecoilDir: { x: 0, y: 0 },
      homePoint: { ...spawn.point },
      id: spawn.id,
      isAlpha: false,
      isBoss: false,
      kind: spawn.kind,
      marks: [],
      maxHealth: spawn.health,
      name: spawn.name,
      patrolPhase: idx * 1.43,
      poisonDamagePerSecond: 0,
      poisonRemainingSeconds: 0,
      poisonStacks: 0,
      poisonTickAccumulator: 0,
      position: { ...spawn.point },
      ring: arch.ring,
      stunRemainingSeconds: 0,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
      velocity: { x: 0, y: 0 },
      visualSet: getEnemyVisualSet(spawn.visualKey),
    };
  });
}

/**
 * Builds the trail loot pickups scattered behind sightline breaks and detours.
 * @returns Live ground `WorldLootPickup` entries
 */
export function createOverworldLootPickups(): WorldLootPickup[] {
  const pickups: WorldLootPickup[] = [];
  for (const entry of OVERWORLD_LOOT_SPAWNS) {
    const definition = WILDS_LOOT_BY_ID[entry.definitionId];
    if (!definition) continue;
    pickups.push({
      definition,
      id: entry.id,
      point: { ...entry.point },
      quantity: entry.quantity,
    });
  }
  return pickups;
}

/**
 * Builds the halfway Wayfarer's Rest healing fountain.
 * @returns Single `ForageSpot` acting as a camp rest fountain
 */
export function createOverworldCampFountain(): ForageSpot {
  return {
    healAmount: 999,
    id: "fountain-overworld-campfire",
    kind: "fountain",
    manaAmount: 999,
    name: "Wayfarer's Campfire",
    point: { ...OVERWORLD_CAMPFIRE_POS },
    xpAmount: 0,
  };
}

/**
 * Adds the unlocked East Road exit portal & signpost onto Haven Town's NPCs
 * without loading any wild enemies or Bramblewick entities.
 * @param gameplay - Haven Town gameplay state
 * @returns Haven Town gameplay state with the East Gate portal
 */
export function attachHavenEastExitNpcs(
  gameplay: GameplayState,
): GameplayState {
  const existing = new Set((gameplay.npcs ?? []).map((n) => n.id));
  const extras = createHavenEastRoadExitNpcs().filter(
    (n) => !existing.has(n.id),
  );
  if (extras.length === 0) return gameplay;
  return {
    ...gameplay,
    npcs: [...(gameplay.npcs ?? []), ...extras],
  };
}

/**
 * Creates a fresh, lightweight `GameplayState` strictly for the standalone
 * **Whispering Meadow Wild Road** screen (`zone = "wilds"` so Punch, Dodge,
 * hotbar, and hostile combat work 100% natively).
 * @param metaFlags - Persistent meta/world flags
 * @param metaWallet - Persistent meta wallet
 * @param backpack - Player's carried Pack
 * @param baseConfig - Base wanderer config
 * @returns Standalone Wild Road gameplay state
 */
export function createOverworldWildsGameplayState(
  metaFlags: WanderersMetaFlags = {},
  metaWallet: Record<string, number> = {},
  backpack?: BackpackState,
  baseConfig: WandererConfig = DEFAULT_WANDERER_CONFIG,
): GameplayState {
  const base = withDefaultLoadout(createEmptyGameplayState(baseConfig));
  const wildsState: GameplayState = {
    ...base,
    activeAuras: [],
    activeCustomPassives: [],
    activeNpcInteraction: null,
    affinityPath: null,
    allocatedStats: { ...EMPTY_ALLOCATED_STATS },
    backpack: backpack ?? createEmptyBackpack(),
    boostPickups: [],
    collectedItems: [],
    companions: [],
    discoveredLoreIds: [],
    dyingEnemies: [],
    enemies: createOverworldWildEnemies(),
    evolutionGemPickups: [],
    evolutionTier: 0,
    floatingTexts: [],
    foragePickups: [createOverworldCampFountain()],
    gemPickups: [],
    groundHazards: [],
    itemPickups: [],
    level: 1,
    lootPickups: createOverworldLootPickups(),
    npcs: createOverworldWildsNpcs(),
    passives: [],
    pendingEvolutionChoice: false,
    playerProjectiles: [],
    projectiles: [],
    runStats: {
      bossDefeated: false,
      enemiesDefeated: 0,
      itemsFound: 0,
      loreFound: 0,
    },
    runStatus: "playing",
    stats: computeDerivedStats(
      1,
      [],
      null,
      baseConfig,
      EMPTY_ALLOCATED_STATS,
      [],
      null,
    ),
    toast: {
      accentColor: "#6b8f4e",
      body: "Follow the lantern road east to Bramblewick. Attack with [LMB] & Dodge [Space].",
      id: `overworld-wilds-enter:${Date.now()}`,
      remainingSeconds: 5.5,
      title: "Whispering Meadow",
    },
    unspentStatPoints: 0,
    wallet: { ...metaWallet },
    worldFlags: { ...metaFlags },
  };
  return applySanctumMetaLoadout(wildsState, (next) =>
    computeDerivedStats(
      next.level,
      next.collectedItems,
      next.affinityPath,
      baseConfig,
      next.allocatedStats,
      next.activeCustomPassives ?? [],
      null,
      next.evolutionTier,
      next.evolutionFormId,
      next.evolutionTier2FormId,
      next.evolutionTier3FormId,
    ),
  );
}

/**
 * Creates a fresh, lightweight `GameplayState` strictly for the standalone
 * **Bramblewick** safe town screen (`zone = "home"` — zero wild enemies).
 * @param metaFlags - Persistent meta/world flags
 * @param metaWallet - Persistent meta wallet
 * @param backpack - Player's carried Pack
 * @param baseConfig - Base wanderer config
 * @returns Standalone Bramblewick gameplay state and updated flags
 */
export function createBramblewickGameplayState(
  metaFlags: WanderersMetaFlags = {},
  metaWallet: Record<string, number> = {},
  backpack?: BackpackState,
  baseConfig: WandererConfig = DEFAULT_WANDERER_CONFIG,
): {
  discovered: boolean;
  gameplay: GameplayState;
  metaFlags: WanderersMetaFlags;
} {
  const discovered = !metaFlags[OVERWORLD_FLAG_VISITED_BRAMBLEWICK];
  const nextFlags: WanderersMetaFlags = {
    ...metaFlags,
    [OVERWORLD_FLAG_LAST_TOWN]: "bramblewick",
    [OVERWORLD_FLAG_VISITED_BRAMBLEWICK]: true,
  };
  const base = createEmptyGameplayState(baseConfig);
  return {
    discovered,
    gameplay: {
      ...base,
      activeAuras: [],
      activeCustomPassives: [],
      activeNpcInteraction: null,
      affinityPath: null,
      allocatedStats: { ...EMPTY_ALLOCATED_STATS },
      backpack: backpack ?? createEmptyBackpack(),
      boostPickups: [],
      collectedItems: [],
      companions: [],
      discoveredLoreIds: [],
      dyingEnemies: [],
      enemies: [],
      evolutionGemPickups: [],
      evolutionTier: 0,
      floatingTexts: [],
      foragePickups: [],
      gemPickups: [],
      groundHazards: [],
      itemPickups: [],
      level: 1,
      lootPickups: [],
      npcs: createBramblewickNpcs(),
      passives: [],
      pendingEvolutionChoice: false,
      playerProjectiles: [],
      projectiles: [],
      runStats: {
        bossDefeated: false,
        enemiesDefeated: 0,
        itemsFound: 0,
        loreFound: 0,
      },
      runStatus: "playing",
      stats: computeDerivedStats(
        1,
        [],
        null,
        baseConfig,
        EMPTY_ALLOCATED_STATS,
        [],
        null,
      ),
      toast: {
        accentColor: "#38bdf8",
        body: "Respawn checkpoint updated. Stonewatch Spire stands sealed north of the square.",
        id: `bramblewick-enter:${discovered ? "first" : "visit"}`,
        remainingSeconds: discovered ? 6.5 : 4.2,
        title: discovered ? "Discovered Bramblewick!" : "Bramblewick",
      },
      unspentStatPoints: 0,
      wallet: { ...metaWallet },
      worldFlags: { ...nextFlags },
    },
    metaFlags: nextFlags,
  };
}

/**
 * Computes the overworld death recovery result:
 * - Wipes EVERYTHING in the player's Pack (`backpack`) while leaving the Town Vault safe
 * - Sends the player back to their previous safe town (`haven` or `bramblewick`)
 * @param backpack - Player's current Pack before dying
 * @param metaFlags - Persistent meta flags naming the last safe town
 * @returns Empty Pack, respawn town ID, and toast/report summary
 */
export function resolveOverworldDeathPenalty(
  backpack: BackpackState | undefined,
  metaFlags: WanderersMetaFlags | undefined,
): {
  emptyBackpack: BackpackState;
  report: OverworldDeathReport;
  toastBody: string;
  toastTitle: string;
} {
  const respawnTownId = getLastSafeTownId(metaFlags);
  const respawnTown = OVERWORLD_TOWNS[respawnTownId];
  const haul = summarizeBackpackHaul(backpack);
  const emptyBackpack = createEmptyBackpack();
  const report: OverworldDeathReport = {
    lostItemCount: haul.itemCount,
    lostStacks: haul.stackCount,
    lostValue: haul.totalValue,
    respawnTownId,
    respawnTownName: respawnTown.name,
  };
  const lostSummary =
    haul.itemCount > 0
      ? `Lost ${haul.itemCount} ${haul.itemCount === 1 ? "item" : "items"} (~${haul.totalValue}g) from your Pack.`
      : "Your Pack was empty.";
  return {
    emptyBackpack,
    report,
    toastBody: `${lostSummary} You woke safely at ${respawnTown.name}.`,
    toastTitle: `Woke in ${respawnTown.name}`,
  };
}

/** Destination descriptor emitted when the player walks through a town/road exit threshold. */
export type RoadExitDestination =
  | {
      destinationLabel: string;
      eyebrow: string;
      fromTown: "bramblewick" | "haven";
      kind: "wilds";
      subtitle: string;
    }
  | {
      destinationLabel: string;
      eyebrow: string;
      kind: "haven";
      subtitle: string;
    }
  | {
      destinationLabel: string;
      eyebrow: string;
      kind: "bramblewick";
      subtitle: string;
    };

/** Default trigger radius (world units) for walking straight through an open road exit. */
export const ROAD_EXIT_TRIGGER_RADIUS = 1.65;

/**
 * Checks whether the player has walked onto any open `"road-exit"` gate
 * (Haven East Road, Wild Road west/east exits, or Bramblewick West Road)
 * and resolves the destination transition descriptor.
 * @param npcs - Active NPC list in the current zone
 * @param position - Player's current world position
 * @returns Matching transition metadata, or `null` when not inside an exit threshold
 */
export function findTriggeredRoadExit(
  npcs: readonly NpcInstance[] | undefined,
  position: GridPoint,
): RoadExitDestination | null {
  if (!npcs || npcs.length === 0) return null;
  for (const npc of npcs) {
    if (npc.definition.visual?.shape !== "road-exit") continue;
    const dx = Math.abs(position.x - npc.position.x);
    const dy = Math.abs(position.y - npc.position.y);
    const inRadius = Math.hypot(dx, dy) <= ROAD_EXIT_TRIGGER_RADIUS;
    const walkedPastEast =
      npc.facing >= 0 && position.x >= npc.position.x && dy <= 2.35;
    const walkedPastWest =
      npc.facing < 0 && position.x <= npc.position.x && dy <= 2.35;
    if (!inRadius && !walkedPastEast && !walkedPastWest) continue;

    const action = npc.definition.interactions[0];
    if (action?.kind !== "custom") continue;

    if (action.actionTag === ACTION_ENTER_OVERWORLD_WILDS) {
      const fromTown =
        action.data?.fromTown === "bramblewick" ? "bramblewick" : "haven";
      return {
        destinationLabel: "Whispering Meadow",
        eyebrow:
          fromTown === "bramblewick"
            ? "Leaving Bramblewick"
            : "Leaving Haven Town",
        fromTown,
        kind: "wilds",
        subtitle: "Walking the open road between safe towns…",
      };
    }
    if (action.actionTag === ACTION_ENTER_HAVEN_TOWN) {
      return {
        destinationLabel: "Haven Town",
        eyebrow: "Entering Safe Town",
        kind: "haven",
        subtitle: "Returning west along the meadow road…",
      };
    }
    if (action.actionTag === ACTION_ENTER_BRAMBLEWICK) {
      return {
        destinationLabel: "Bramblewick",
        eyebrow: "Entering Safe Town",
        kind: "bramblewick",
        subtitle: "Arriving at the frontier village…",
      };
    }
  }
  return null;
}
