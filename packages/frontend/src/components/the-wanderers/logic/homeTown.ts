import type {
  WanderersActiveRunSnapshot,
  WanderersMetaFlags,
  WanderersMetaWallet,
  WanderersZone,
} from "@resync-game-framework/api";
import { WANDERERS_PROGRESSION_SCHEMA_VERSION } from "@resync-game-framework/api";
import { THE_WANDERERS_TOWN_STRUCTURE_VISUALS } from "../data/materialVisualSet";
import {
  THE_WANDERERS_BLACKSMITH_PORTRAIT_SRC,
  THE_WANDERERS_GEMOLOGIST_PORTRAIT_SRC,
  THE_WANDERERS_MAYOR_PORTRAIT_IDLE_DURATIONS_MS,
  THE_WANDERERS_MAYOR_PORTRAIT_IDLE_STRIP_SRC,
  THE_WANDERERS_MAYOR_PORTRAIT_SRC,
  THE_WANDERERS_MAYOR_PORTRAIT_TALK_DURATIONS_MS,
  THE_WANDERERS_MAYOR_PORTRAIT_TALK_STRIP_SRC,
  THE_WANDERERS_MAYOR_VISUAL_SET,
  THE_WANDERERS_MERCHANT_PORTRAIT_SRC,
} from "../data/npcVisualSet";
import {
  type AffinityPath,
  type BoostAbilityId,
  REGION_BOOST_SPAWNS,
  REGION_CONSTRUCT_BOSS_SPAWNS,
  REGION_CONSTRUCT_ENEMY_SPAWNS,
  REGION_ENEMY_SPAWNS,
  REGION_ITEM_SPAWNS,
  REGION_ITEMS,
  REGION_LORE_SPOTS,
} from "../data/regionContent";
import type { buildWanderersReleaseOverlay } from "./contentStudio";
import {
  createFogOfWar,
  DEFAULT_FOG_REVEAL_RADIUS,
  type FogOfWarState,
  revealFogAt,
} from "./fogOfWar";
import {
  applyItemPickupEffects,
  buildClassAbilityForEvolution,
  buildClassMovementAbilityForEvolution,
  buildEvolutionAbilityById,
  buildEvolutionMovementAbilityById,
  computeDerivedStats,
  createEmptyGameplayState,
  createInitialGameplayState,
  EMPTY_ALLOCATED_STATS,
  type EvolutionTier,
  type GameplayState,
  getHotbarSlotForEvolutionTier,
  getUnlockedEvolutionTierForLevel,
  getUnlockedHotbarSlots,
  getXpForNextLevel,
  isHotbarSlotUnlocked,
  setEquippedAbilityAtSlot,
  setEquippedMovementAbility,
  withDefaultLoadout,
} from "./gameplayLoop";
import { type BackpackState, createEmptyBackpack } from "./inventory";
import {
  applySanctumMetaLoadout,
  unlockRelicsInFlags,
} from "./metaProgression";
import { createNpcInstance, type NpcDefinition, type NpcInstance } from "./npc";
import {
  getAllRadialFloorDoorways,
  type RoomDoorwaySegment,
} from "./towerRoomLayouts";
import { createTutorialShrineNpcDefinition } from "./tutorial";
import {
  DEFAULT_WANDERER_CONFIG,
  type GridBounds,
  type GridPoint,
  type WandererConfig,
  type WandererState,
} from "./wandererSimulation";
import {
  createInitialWeaponArsenal,
  getWeaponArsenal,
  getWeaponBaseById,
  getWeaponGemById,
  type WeaponArsenalState,
  type WorldGemPickup,
  type WorldWeaponPickup,
  weaponToHotbarAbility,
} from "./weaponGems";
import { summarizeBackpackHaul, WILDS_LOOT_BY_ID } from "./wildsLoot";
import {
  isTowerStaircaseUnlocked,
  TOWER_STAIRCASE_PORTALS,
  type TowerStaircasePortal,
  type WorldMapData,
  type WorldWallSegment,
} from "./worldMap";

/** Default spawn point for the wanderer inside Haven Town. */
export const HOME_TOWN_SPAWN: GridPoint = { x: 0, y: -2 };

/** Spawn point right in front of the Awakening Cave mouth on the west side of Haven Town. */
export const HOME_TOWN_CAVE_EXIT_SPAWN: GridPoint = { x: -7.2, y: -0.2 };

/** Default spawn point for the wanderer when entering the far-left Sanctum of the Wilds. */
export const WILDS_ORIGIN_SPAWN: GridPoint = { x: -233, y: 0 };

/** World coordinate for the far-right Victory Return Home Portal behind the Astral Threshold Final Boss. */
export const WILDS_EXIT_PORTAL_POS: GridPoint = { x: 277.5, y: 0 };

/** Action tag emitted by the Wilds Gate portal in Haven Town. */
export const ACTION_ENTER_WILDS = "enter-wilds";

/** Action tag emitted by the Home Waystone in the Wilds. */
export const ACTION_RETURN_HOME = "return-home";

/** Action tag emitted by the Haven Town Storage Chest. */
export const ACTION_OPEN_STASH = "open-stash";

/** Action tag emitted by Bram the Blacksmith's forge tent in Haven Town. */
export const ACTION_OPEN_BLACKSMITH = "open-blacksmith";

/** Action tag emitted by Lyra the Gemologist's lapidary tent in Haven Town. */
export const ACTION_OPEN_GEMOLOGIST = "open-gemologist";

/** Action tag emitted by Milo the Merchant's trade tent in Haven Town. */
export const ACTION_OPEN_MERCHANT = "open-merchant";

/** Action tag emitted by the Armory Rack or Relic Pedestal in Level 0 Sanctum. */
export const ACTION_OPEN_SANCTUM_LOADOUT = "open-sanctum-loadout";

/** Action tag emitted by the Summit Sanctuary Lookout Vista to replay the ending cutscene. */
export const ACTION_REPLAY_SUMMIT_LOOKOUT = "replay-summit-lookout";

/** Action tag emitted when ascending a Tower Staircase Portal up to the next floor. */
export const ACTION_ASCEND_TOWER_FLOOR = "ascend-tower-floor";

/** Action tag emitted when opening a closed Tower room door (`[G]`). */
export const ACTION_OPEN_ROOM_DOOR = "open-room-door";

/** World-flag prefix recording which Tower room doors have been opened. */
export const ROOM_DOOR_FLAG_PREFIX = "door_open:";

/**
 * Returns the persistent run world-flag key for one Tower room doorway.
 * @param doorId - Canonical `RoomDoorwaySegment.id`
 * @returns World-flag key string
 */
export function getRoomDoorFlagKey(doorId: string): string {
  return `${ROOM_DOOR_FLAG_PREFIX}${doorId}`;
}

/**
 * Returns whether the given Tower room doorway has been opened.
 * @param worldFlags - Current `gameplay.worldFlags`
 * @param doorId - Canonical `RoomDoorwaySegment.id`
 * @returns `true` when opened
 */
export function isRoomDoorOpen(
  worldFlags: Record<string, boolean | number | string> | undefined,
  doorId: string,
): boolean {
  return Boolean(worldFlags?.[getRoomDoorFlagKey(doorId)]);
}

/**
 * Returns every currently opened Tower room doorway ID (`RoomDoorwaySegment.id`)
 * recorded in `worldFlags` so co-op checkpoints can keep doors in parity.
 * @param worldFlags - Current `gameplay.worldFlags`
 * @returns Opened doorway IDs
 */
export function getOpenedRoomDoorIds(
  worldFlags: Record<string, boolean | number | string> | undefined,
): string[] {
  if (!worldFlags) return [];
  const opened: string[] = [];
  for (const door of getAllRadialFloorDoorways()) {
    if (isRoomDoorOpen(worldFlags, door.id)) {
      opened.push(door.id);
    }
  }
  return opened;
}

/**
 * Returns solid wall segments blocking every currently closed Tower room door.
 * @param worldFlags - Current `gameplay.worldFlags`
 * @returns Closed doorway segments formatted as `WorldWallSegment[]`
 */
export function getClosedRoomDoorSegments(
  worldFlags: Record<string, boolean | number | string> | undefined,
): WorldWallSegment[] {
  const closed: WorldWallSegment[] = [];
  for (const door of getAllRadialFloorDoorways()) {
    if (isRoomDoorOpen(worldFlags, door.id)) continue;
    closed.push({
      biome: door.biome,
      from: door.from,
      id: `closed-door-${door.id}`,
      to: door.to,
    });
  }
  return closed;
}

const closedDoorWorldCache = new WeakMap<
  WorldMapData,
  { key: string; world: WorldMapData }
>();

/**
 * Returns `world` augmented with solid collision segments for every currently
 * closed Tower room door, cached per `world` & open-door state so normal frames
 * allocate zero objects.
 * @param world - Base generated world map
 * @param worldFlags - Current `gameplay.worldFlags`
 * @returns World map with closed room doors included in `interiorWalls`
 */
export function getWorldWithClosedRoomDoors(
  world: WorldMapData,
  worldFlags: Record<string, boolean | number | string> | undefined,
): WorldMapData {
  if (!world.hasLinearWalls) return world;
  const closedDoors = getClosedRoomDoorSegments(worldFlags);
  if (closedDoors.length === 0) return world;
  const key = closedDoors.map((d) => d.id).join(",");
  const cached = closedDoorWorldCache.get(world);
  if (cached && cached.key === key) return cached.world;
  const nextWorld: WorldMapData = {
    ...world,
    interiorWalls: [...(world.interiorWalls ?? []), ...closedDoors],
  };
  closedDoorWorldCache.set(world, { key, world: nextWorld });
  return nextWorld;
}

/**
 * Builds interactive gateway instances for every normal-sized room doorway
 * across Floors 1–3. Gateways start closed (`slotName: "closed"`) to keep
 * enemies sealed in their rooms, and automatically part when the player
 * approaches (no `[G]` prompt).
 * @returns Live room gateway NPC instances
 */
export function createTowerRoomDoorNpcs(): NpcInstance[] {
  return getAllRadialFloorDoorways().map((door: RoomDoorwaySegment) => {
    const center: GridPoint = {
      x: (door.from.x + door.to.x) * 0.5,
      y: (door.from.y + door.to.y) * 0.5,
    };
    const def: NpcDefinition = {
      category: "custom",
      collisionRadius: 0.4,
      facing: 1,
      hasCollision: false,
      id: `npc-door-${door.id}`,
      interactionRadius: 0,
      interactions: [],
      name: "Room Gateway",
      promptLabel: "",
      title: "",
      visual: {
        accentColor: door.accentColor ?? "#d97706",
        bobbing: false,
        labelColor: "#263349",
        scale: 1,
        shape: "tower-room-door",
        slotName: "closed",
      },
    };
    return createNpcInstance(def, center);
  });
}

/**
 * Automatically opens any closed Tower room gateway when the local player or
 * any living party member walks within `triggerRadius` of it so passage and
 * co-op enemy pathing stay seamless across all peers.
 * @param gameplay - Current gameplay state
 * @param playerPos - Current local player world position
 * @param triggerRadius - Distance in world units at which a gateway parts
 * @param extraPositions - Optional living teammate positions
 * @returns Updated gameplay state and list of newly opened doorway IDs
 */
export function autoOpenNearbyTowerRoomDoors(
  gameplay: GameplayState,
  playerPos: GridPoint,
  triggerRadius = 2.8,
  extraPositions?: readonly GridPoint[],
): { gameplay: GameplayState; openedDoorIds: string[] } {
  const npcs = gameplay.npcs;
  if (!npcs || npcs.length === 0) {
    return { gameplay, openedDoorIds: [] };
  }
  let nextGameplay = gameplay;
  const openedDoorIds: string[] = [];
  for (const npc of npcs) {
    if (
      !npc.id.startsWith("npc-door-") ||
      npc.definition.visual?.slotName !== "closed"
    ) {
      continue;
    }
    let withinRange =
      Math.hypot(npc.position.x - playerPos.x, npc.position.y - playerPos.y) <=
      triggerRadius;
    if (!withinRange && extraPositions) {
      for (const allyPos of extraPositions) {
        if (
          Math.hypot(npc.position.x - allyPos.x, npc.position.y - allyPos.y) <=
          triggerRadius
        ) {
          withinRange = true;
          break;
        }
      }
    }
    if (!withinRange) continue;
    const doorId = npc.id.slice("npc-door-".length);
    const res = openTowerRoomDoor(nextGameplay, doorId);
    nextGameplay = res.gameplay;
    if (res.opened) {
      openedDoorIds.push(doorId);
    }
  }
  return { gameplay: nextGameplay, openedDoorIds };
}

/**
 * Opens a Tower room door, clearing its blocking segment and interaction prompt
 * while switching its rendered sprite to the open archway.
 * @param gameplay - Current gameplay state
 * @param doorId - Target `RoomDoorwaySegment.id`
 * @returns Updated gameplay state and whether the door newly opened
 */
export function openTowerRoomDoor(
  gameplay: GameplayState,
  doorId: string,
): { gameplay: GameplayState; opened: boolean } {
  const flagKey = getRoomDoorFlagKey(doorId);
  const alreadyOpen = Boolean(gameplay.worldFlags?.[flagKey]);
  const npcId = `npc-door-${doorId}`;
  const nextNpcs = (gameplay.npcs ?? []).map((npc) => {
    if (npc.id !== npcId) return npc;
    return {
      ...npc,
      definition: {
        ...npc.definition,
        interactions: [],
        promptLabel: "",
        visual: {
          ...npc.definition.visual,
          shape: "tower-room-door" as const,
          slotName: "open",
        },
      },
    };
  });
  return {
    gameplay: {
      ...gameplay,
      activeNpcInteraction: null,
      npcs: nextNpcs,
      worldFlags: {
        ...(gameplay.worldFlags ?? {}),
        [flagKey]: true,
      },
    },
    opened: !alreadyOpen,
  };
}

/**
 * Applies saved `door_open:*` flags onto all room-door NPCs (used after
 * hydrating a run snapshot from storage or syncing co-op state).
 * @param gameplay - Gameplay state whose door NPCs should match `worldFlags`
 * @returns Updated gameplay state
 */
export function syncTowerRoomDoorNpcs(gameplay: GameplayState): GameplayState {
  const flags = gameplay.worldFlags;
  const npcs = gameplay.npcs;
  if (!npcs || npcs.length === 0) return gameplay;
  let changed = false;
  const nextNpcs = npcs.map((npc) => {
    if (!npc.id.startsWith("npc-door-")) return npc;
    const doorId = npc.id.slice("npc-door-".length);
    const shouldBeOpen = isRoomDoorOpen(flags, doorId);
    const isCurrentlyOpen = npc.definition.visual?.slotName === "open";
    if (shouldBeOpen === isCurrentlyOpen) return npc;
    changed = true;
    return {
      ...npc,
      definition: {
        ...npc.definition,
        interactions: [],
        promptLabel: "",
        visual: {
          ...npc.definition.visual,
          shape: "tower-room-door" as const,
          slotName: shouldBeOpen ? "open" : "closed",
        },
      },
    };
  });
  return changed ? { ...gameplay, npcs: nextNpcs } : gameplay;
}

/** Persistent meta flag recorded once the player greets Mayor Rowan. */
export const META_FLAG_MET_MAYOR = "met_mayor";

/** Cozy `24 × 18` bounds for Haven Town (`"home"`). */
const HOME_TOWN_BOUNDS: GridBounds = {
  maxX: 12,
  maxY: 9,
  minX: -12,
  minY: -9,
};

/**
 * Generates the deterministic Haven Town (`"home"`) map — a safe, cozy village
 * square with Mayor Rowan, a southern garden, a quiet eastern pond, and the
 * Wilds Gate to the north.
 * @returns Immutable Haven Town world layout
 */
export function generateHomeTownWorld(): WorldMapData {
  return {
    bounds: HOME_TOWN_BOUNDS,
    bridge: {
      height: 1.8,
      width: 6.4,
      x: 7.8,
      y: -3.6,
    },
    landmarks: [
      {
        color: "#e89c3d",
        id: "haven-square",
        name: "Haven Town Square",
        point: { x: 0, y: 0 },
        radius: 5.5,
      },
      {
        color: "#7c3aed",
        id: "wilds-gate",
        name: "Tower Gate",
        point: { x: 0, y: 5.4 },
        radius: 3.2,
      },
      {
        color: "#4d8b55",
        id: "mayors-garden",
        name: "Mayor's Garden",
        point: { x: -6.5, y: -2 },
        radius: 4,
      },
      {
        color: "#f59e0b",
        id: "market-row",
        name: "Market Row",
        point: { x: 6.8, y: 2.0 },
        radius: 4.2,
      },
      {
        color: "#3b92c4",
        id: "stillwater-pond",
        name: "Stillwater Pond",
        point: { x: 7.8, y: -3.6 },
        radius: 3.5,
      },
    ],
    meadowPatches: [
      { color: "#f3ebd4", radiusX: 5.2, radiusY: 4.2, rotation: 0, x: 0, y: 0 },
      {
        color: "#f3ebd4",
        radiusX: 4.5,
        radiusY: 2.1,
        rotation: 0,
        x: 6.8,
        y: 1.8,
      },
      {
        color: "#e6eed2",
        radiusX: 5.5,
        radiusY: 4.5,
        rotation: -0.15,
        x: -6.5,
        y: -2,
      },
      {
        color: "#ebe5f5",
        radiusX: 4.2,
        radiusY: 2.8,
        rotation: 0,
        x: 0,
        y: 5.6,
      },
      {
        color: "#dfeef2",
        radiusX: 4.6,
        radiusY: 3.4,
        rotation: 0.1,
        x: 7.8,
        y: -3.6,
      },
    ],
    paths: [
      // Main avenue from southern spawn through Town Square north to the Wilds Gate
      {
        points: [
          { x: 0, y: -6.5 },
          { x: 0, y: -2 },
          { x: 0, y: 0 },
          { x: 0, y: 5.2 },
        ],
        width: 2.3,
      },
      // Cross lane connecting Mayor's Garden, Town Square, and Stillwater Pond bridge
      {
        points: [
          { x: -8.5, y: 0 },
          { x: -3.2, y: 0 },
          { x: 0, y: 0 },
          { x: 2.8, y: -1.6 },
          { x: 3.6, y: -3.6 },
          { x: 4.9, y: -3.6 },
        ],
        width: 1.7,
      },
      // Natural east road leading seamlessly out of Haven Town toward Whispering Meadow
      {
        points: [
          { x: 0, y: 0 },
          { x: 5.5, y: 0 },
          { x: 13.2, y: 0 },
        ],
        width: 2.1,
      },
    ],
    pond: {
      center: { x: 7.8, y: -3.6 },
      radiusX: 2.6,
      radiusY: 1.9,
    },
    props: [
      // Garden flowers & bushes
      {
        collisionRadius: 0,
        kind: "flower",
        scale: 1,
        tint: "#f59e0b",
        x: -5.4,
        y: -1.6,
      },
      {
        collisionRadius: 0,
        kind: "flower",
        scale: 1,
        tint: "#ec4899",
        x: -6.8,
        y: -2.8,
      },
      {
        collisionRadius: 0,
        kind: "flower",
        scale: 1,
        tint: "#3b82f6",
        x: -3.8,
        y: -2.8,
      },
      {
        collisionRadius: 0.35,
        kind: "bush",
        scale: 0.95,
        tint: "#5f985b",
        x: -4.4,
        y: 4.2,
      },
      {
        collisionRadius: 0.35,
        kind: "bush",
        scale: 0.95,
        tint: "#5f985b",
        x: 3.2,
        y: 4.5,
      },
      {
        collisionRadius: 0.45,
        kind: "rock",
        scale: 0.9,
        tint: "#9e988c",
        x: 11.1,
        y: -1.4,
      },
    ],
    tufts: [
      { scale: 1, x: -3.2, y: -3.6 },
      { scale: 0.9, x: 3.6, y: -2.4 },
      { scale: 1.1, x: -7.5, y: 2.8 },
      { scale: 0.95, x: 6.2, y: 2.2 },
      { scale: 0.9, x: -2.6, y: 3.8 },
      { scale: 1, x: 2.8, y: -5.2 },
    ],
  };
}

/**
 * Builds the NPC definition for Mayor Rowan in Haven Town.
 * @param runsCompleted - Lifetime completed runs for dynamic greeting copy
 * @returns Reusable Mayor NPC definition
 */
export function createMayorNpcDefinition(runsCompleted = 0): NpcDefinition {
  const greetingText =
    runsCompleted > 0
      ? `Hello again! (${runsCompleted} ${runsCompleted === 1 ? "climb" : "climbs"} done.) The Tower's open.`
      : "Hello! Welcome to Haven Town. The Tower is just north.";

  return {
    category: "character",
    collisionRadius: 0.55,
    facing: 1,
    hasCollision: true,
    id: "npc-mayor-rowan",
    interactionRadius: 2.8,
    interactions: [
      {
        id: "mayor-greeting",
        kind: "dialogue",
        nodes: [
          {
            choices: [
              {
                id: "say-hello",
                label: "Hello!",
                nextNodeId: "friendly-reply",
                setsFlag: { key: META_FLAG_MET_MAYOR, value: true },
              },
              {
                id: "ask-loop",
                label: "How does the Tower work?",
                nextNodeId: "loop-tip",
              },
              {
                id: "ask-wanderers",
                label: "What are the Wanderers?",
                nextNodeId: "about-wanderers",
              },
              {
                close: true,
                id: "farewell",
                label: "See you.",
              },
            ],
            id: "greeting",
            speaker: "Mayor Savi",
            text: greetingText,
          },
          {
            choices: [
              {
                close: true,
                id: "close-friendly",
                label: "Thanks!",
              },
            ],
            id: "friendly-reply",
            speaker: "Mayor Savi",
            text: "Good to see you. Head north whenever you're ready.",
          },
          {
            choices: [
              {
                close: true,
                id: "close-tip",
                label: "Got it.",
              },
            ],
            id: "loop-tip",
            speaker: "Mayor Savi",
            text: "Press [G] at the Tower Gate. Beat each boss to climb higher. Going home keeps your Pack.",
          },
          {
            choices: [
              {
                id: "back-from-wanderers",
                label: "Back",
                nextNodeId: "greeting",
              },
              {
                close: true,
                id: "close-wanderers",
                label: "Good to know.",
              },
            ],
            id: "about-wanderers",
            speaker: "Mayor Savi",
            text: "The Towers hum too loud for ordinary folk — yet whenever one stirs, someone like you wakes in that cave. Nobody remembers who started sending you.",
          },
        ],
        startNodeId: "greeting",
        title: "Mayor Savi",
      },
    ],
    name: "Mayor Savi",
    promptLabel: "Talk to Mayor Savi",
    title: "Mayor",
    visual: {
      accentColor: "#16a34a",
      bobbing: false,
      iconUrl: THE_WANDERERS_MAYOR_PORTRAIT_SRC,
      labelColor: "#263349",
      portraitIdleDurationsMs: THE_WANDERERS_MAYOR_PORTRAIT_IDLE_DURATIONS_MS,
      portraitIdleFrameCount: 4,
      portraitIdleStripUrl: THE_WANDERERS_MAYOR_PORTRAIT_IDLE_STRIP_SRC,
      portraitTalkDurationsMs: THE_WANDERERS_MAYOR_PORTRAIT_TALK_DURATIONS_MS,
      portraitTalkFrameCount: 4,
      portraitTalkStripUrl: THE_WANDERERS_MAYOR_PORTRAIT_TALK_STRIP_SRC,
      scale: 2.3,
      shape: "figure",
      slotName: "idle",
      visualSet: THE_WANDERERS_MAYOR_VISUAL_SET,
    },
  };
}

/**
 * Builds the grand Wilds Gate archway portal at the north end of Haven Town.
 * @returns Reusable portal NPC definition
 */
export function createWildsGateNpcDefinition(): NpcDefinition {
  return {
    category: "shrine",
    collisionBox: {
      halfWidth: 2.6,
      maxYOffset: 4.5,
      minYOffset: -0.25,
    },
    collisionRadius: 0.7,
    facing: 1,
    hasCollision: true,
    id: "npc-wilds-gate",
    interactionRadius: 3.4,
    interactions: [
      {
        actionTag: ACTION_ENTER_WILDS,
        description:
          "Step through the Tower Gate to ascend floor by floor, defeat each guardian to unlock the stairs higher, and bring your haul back home.",
        id: "enter-wilds-portal",
        kind: "custom",
        label: "Ascend the Tower",
        title: "Tower Gate",
      },
    ],
    name: "Tower Gate",
    promptLabel: "Enter the Tower",
    title: "Entrance to the Spire",
    visual: {
      accentColor: "#7c3aed",
      bobbing: false,
      labelColor: "#4c1d95",
      scale: 1.65,
      shape: "portal-arch",
    },
  };
}

/**
 * Builds the grand Haven Town Portal archway placed near Origin Clearing in the Wilds.
 * @returns Reusable return-home portal definition
 */
export function createHomeWaystoneNpcDefinition(): NpcDefinition {
  return {
    category: "shrine",
    collisionRadius: 0.7,
    facing: 1,
    hasCollision: true,
    id: "npc-home-waystone",
    interactionRadius: 3.3,
    interactions: [
      {
        actionTag: ACTION_RETURN_HOME,
        description:
          "Step back through the Haven archway with everything in your Pack. Combat levels, weapons, and run buffs reset on return.",
        id: "return-home-portal",
        kind: "custom",
        label: "Return to Haven Town",
        title: "Haven Town Portal",
      },
    ],
    name: "Haven Town Portal",
    promptLabel: "Return to Haven Town",
    title: "Archway Back to Haven Town",
    visual: {
      accentColor: "#10b981",
      bobbing: false,
      labelColor: "#065f46",
      scale: 1.55,
      shape: "portal-arch",
    },
  };
}

/**
 * Builds the Haven Storage Chest interactable in Haven Town Square where
 * players store treasures and supplies brought back from the Wilds.
 * @returns Reusable storage chest NPC definition
 */
export function createHomeChestNpcDefinition(): NpcDefinition {
  return {
    category: "container",
    collisionRadius: 0.55,
    facing: 1,
    hasCollision: true,
    id: "npc-home-chest",
    interactionRadius: 2.7,
    interactions: [
      {
        actionTag: ACTION_OPEN_STASH,
        description:
          "Store treasures and supplies brought back from the Wilds, or pack consumables for your next expedition.",
        id: "open-home-stash",
        kind: "custom",
        label: "Open Storage",
        title: "Haven Storage Chest",
      },
    ],
    name: "Storage Chest",
    promptLabel: "Open Storage",
    title: "Town Vault & Supplies",
    visual: {
      accentColor: "#f59e0b",
      bobbing: false,
      labelColor: "#92400e",
      scale: 1.15,
      shape: "chest",
    },
  };
}

/**
 * Builds the Haven Town Square signpost interactable (`[G]` opens the
 * storybook modal with town & Tower directions).
 * @returns Reusable signpost NPC definition
 */
export function createHomeSignpostNpcDefinition(): NpcDefinition {
  return {
    category: "signpost",
    collisionRadius: 0.32,
    facing: 1,
    hasCollision: true,
    id: "npc-haven-signpost",
    interactionRadius: 2.5,
    interactions: [
      {
        id: "read-haven-signpost",
        kind: "dialogue",
        nodes: [
          {
            choices: [
              {
                close: true,
                id: "close-haven-signpost",
                label: "Got it",
              },
            ],
            id: "notice",
            speaker: "Haven Town Square",
            text: "↑ Tower Gate · ← Garden & Cave · → Market Row & Pond",
          },
        ],
        startNodeId: "notice",
        title: "Village Signpost",
      },
    ],
    name: "Village Signpost",
    promptLabel: "Read Sign",
    title: "Directions & Notices",
    visual: {
      accentColor: "#9f7a4d",
      bobbing: false,
      iconUrl: "/the-wanderers/terrain/sanctum/prop-signpost.webp",
      labelColor: "#263349",
      scale: 1.05,
      shape: "sign",
    },
  };
}

/**
 * Instantiates all Tower lore signs (`REGION_LORE_SPOTS`) as interactable
 * signposts with proximity highlight and `[G]` storybook modal reading.
 * @returns Live signpost NPC instances
 */
export function createTowerLoreSignNpcs(): NpcInstance[] {
  return REGION_LORE_SPOTS.map((spot) => {
    const def: NpcDefinition = {
      category: "signpost",
      collisionRadius: 0.32,
      facing: 1,
      hasCollision: true,
      id: `sign-${spot.id}`,
      interactionRadius: 2.6,
      interactions: [
        {
          id: `read-${spot.id}`,
          kind: "dialogue",
          nodes: [
            {
              choices: [
                {
                  close: true,
                  id: `close-${spot.id}`,
                  label: "Close",
                },
              ],
              id: "inscription",
              speaker: spot.title,
              text: spot.text,
            },
          ],
          startNodeId: "inscription",
          title: spot.title,
        },
      ],
      name: spot.title,
      promptLabel: "Read Sign",
      title: "Weathered Sign",
      visual: {
        accentColor: "#9f7a4d",
        bobbing: false,
        iconUrl: "/the-wanderers/terrain/sanctum/prop-signpost.webp",
        labelColor: "#263349",
        scale: 1.05,
        shape: "sign",
      },
    };
    return createNpcInstance(def, { ...spot.point });
  });
}

/**
 * Builds Bram the Blacksmith's forge tent NPC in Haven Town where players
 * spend tower materials and coins to unlock weapons for the Level 0 Sanctum.
 * @returns Reusable Blacksmith NPC definition
 */
export function createBlacksmithNpcDefinition(): NpcDefinition {
  return {
    category: "station",
    collisionRadius: 0.95,
    facing: 1,
    hasCollision: true,
    id: "npc-blacksmith",
    interactionRadius: 3.1,
    interactions: [
      {
        actionTag: ACTION_OPEN_BLACKSMITH,
        description:
          "Bring tower materials to forge new weapons. Every weapon you unlock awaits you at the Armory Rack in the Tower Sanctum.",
        id: "open-blacksmith-forge",
        kind: "custom",
        label: "Open Forge",
        title: "Bram's Forge Tent",
      },
    ],
    name: "Bram · Blacksmith",
    promptLabel: "Forge Weapons",
    title: "Master Weaponsmith",
    visual: {
      accentColor: "#f97316",
      bobbing: false,
      iconUrl: THE_WANDERERS_BLACKSMITH_PORTRAIT_SRC,
      labelColor: "#7c2d12",
      scale: 1.7,
      shape: "forge-tent",
    },
  };
}

/**
 * Builds Lyra the Gemologist's lapidary tent NPC in Haven Town where players
 * craft socketable gems from tower materials for their Sanctum weapon.
 * @returns Reusable Gemologist NPC definition
 */
export function createGemologistNpcDefinition(): NpcDefinition {
  return {
    category: "station",
    collisionRadius: 0.95,
    facing: 1,
    hasCollision: true,
    id: "npc-gemologist",
    interactionRadius: 3.1,
    interactions: [
      {
        actionTag: ACTION_OPEN_GEMOLOGIST,
        description:
          "Bring tower crystals and spores to cut socketable weapon gems. Crafted gems unlock permanently in the Tower Sanctum.",
        id: "open-gemologist-bench",
        kind: "custom",
        label: "Craft Gems",
        title: "Lyra's Gem Tent",
      },
    ],
    name: "Lyra · Gemologist",
    promptLabel: "Craft Gems",
    title: "Lapidary & Gemcutter",
    visual: {
      accentColor: "#8b5cf6",
      bobbing: false,
      iconUrl: THE_WANDERERS_GEMOLOGIST_PORTRAIT_SRC,
      labelColor: "#4c1d95",
      scale: 1.7,
      shape: "gem-tent",
    },
  };
}

/**
 * Builds Milo the Merchant's trade tent NPC in Haven Town where players sell
 * tower treasures for coins and purchase crafting materials & supplies.
 * @returns Reusable Merchant NPC definition
 */
export function createMerchantNpcDefinition(): NpcDefinition {
  return {
    category: "station",
    collisionRadius: 0.95,
    facing: 1,
    hasCollision: true,
    id: "npc-merchant",
    interactionRadius: 3.1,
    interactions: [
      {
        actionTag: ACTION_OPEN_MERCHANT,
        description:
          "Sell treasures hauled back from the Tower for gold coins, and buy crafting materials or trail supplies for your next climb.",
        id: "open-merchant-stall",
        kind: "custom",
        label: "Trade Market",
        title: "Milo's Trade Tent",
      },
    ],
    name: "Milo · Merchant",
    promptLabel: "Trade & Sell Treasures",
    title: "Town Curio Merchant",
    visual: {
      accentColor: "#eab308",
      bobbing: false,
      iconUrl: THE_WANDERERS_MERCHANT_PORTRAIT_SRC,
      labelColor: "#713f12",
      scale: 1.65,
      shape: "merchant-tent",
    },
  };
}

/**
 * Builds the Weapon Rack placed beside the Tower Gate in Haven Town where
 * players swap their starting weapon before ascending Floor 1.
 * @returns Weapon Rack NPC definition
 */
export function createSanctumArmoryNpcDefinition(): NpcDefinition {
  return {
    category: "station",
    collisionRadius: 0.65,
    facing: 1,
    hasCollision: true,
    id: "npc-sanctum-armory",
    interactionRadius: 2.8,
    interactions: [
      {
        actionTag: ACTION_OPEN_SANCTUM_LOADOUT,
        data: { tab: "weapon" },
        description:
          "Choose your starting weapon from those forged by Bram before climbing Floor 1.",
        id: "open-sanctum-armory",
        kind: "custom",
        label: "Choose Weapon",
        title: "Weapon Rack",
      },
    ],
    name: "Weapon Rack",
    promptLabel: "Starting Weapon",
    title: "Starting Weapon Rack",
    visual: {
      accentColor: "#f97316",
      bobbing: false,
      iconUrl: THE_WANDERERS_TOWN_STRUCTURE_VISUALS.sanctumArmory,
      labelColor: "#7c2d12",
      scale: 1.35,
      shape: "armory-rack",
    },
  };
}

/**
 * Builds the Gem Altar placed beside the Tower Gate in Haven Town where
 * players socket crafted gems into their starting weapon before climbing Floor 1.
 * @returns Gem Altar NPC definition
 */
export function createSanctumGemPedestalNpcDefinition(): NpcDefinition {
  return {
    category: "shrine",
    collisionRadius: 0.58,
    facing: 1,
    hasCollision: true,
    id: "npc-sanctum-gems",
    interactionRadius: 2.8,
    interactions: [
      {
        actionTag: ACTION_OPEN_SANCTUM_LOADOUT,
        data: { tab: "gem" },
        description:
          "Socket up to 3 gems cut by Lyra into your starting weapon before climbing Floor 1.",
        id: "open-sanctum-gems",
        kind: "custom",
        label: "Socket Gems",
        title: "Gem Altar",
      },
    ],
    name: "Gem Altar",
    promptLabel: "Starting Gems",
    title: "Starting Gem Pedestal",
    visual: {
      accentColor: "#a855f7",
      bobbing: false,
      iconUrl: THE_WANDERERS_TOWN_STRUCTURE_VISUALS.gemPedestal,
      labelColor: "#581c87",
      scale: 1.3,
      shape: "gem-pedestal",
    },
  };
}

/**
 * Builds the Relic Pedestal placed in Level 0 Sanctum where players equip one
 * unlocked relic before starting their Tower ascent.
 * @returns Sanctum Relic Pedestal NPC definition
 */
export function createSanctumRelicPedestalNpcDefinition(): NpcDefinition {
  return {
    category: "shrine",
    collisionRadius: 0.58,
    facing: 1,
    hasCollision: true,
    id: "npc-sanctum-relics",
    interactionRadius: 2.8,
    interactions: [
      {
        actionTag: ACTION_OPEN_SANCTUM_LOADOUT,
        data: { tab: "relic" },
        description:
          "Equip one discovered relic to carry with you as your Tower climb begins.",
        id: "open-sanctum-relics",
        kind: "custom",
        label: "Equip Starting Relic",
        title: "Sanctum Relic Pedestal",
      },
    ],
    name: "Relic Pedestal",
    promptLabel: "Equip Relic",
    title: "Starting Relic Altar",
    visual: {
      accentColor: "#0ea5e9",
      bobbing: false,
      iconUrl: THE_WANDERERS_TOWN_STRUCTURE_VISUALS.relicPedestal,
      labelColor: "#0c4a6e",
      scale: 1.3,
      shape: "relic-pedestal",
    },
  };
}

/**
 * Instantiates Haven Town's default NPCs: Mayor Rowan and Signpost in Town
 * Square; the Storage Chest lined up just to the left of Milo, Bram, and Lyra
 * along Market Row on the north edge of the East Road; the Relic, Armory, and
 * Gem loadout stations lined up directly above the merchants on the right side
 * of the Tower Gate; plus Tower Gate and Awakening Cave.
 * @param runsCompleted - Lifetime completed runs for Mayor dialogue
 * @returns Live town NPC instances
 */
export function createHomeTownNpcs(runsCompleted = 0): NpcInstance[] {
  return [
    createNpcInstance(createMayorNpcDefinition(runsCompleted), {
      x: 0,
      y: 0,
    }),
    createNpcInstance(createHomeChestNpcDefinition(), {
      x: 1.8,
      y: 2.0,
    }),
    createNpcInstance(createHomeSignpostNpcDefinition(), {
      x: -2.4,
      y: 1.8,
    }),
    createNpcInstance(createMerchantNpcDefinition(), {
      x: 4.2,
      y: 2.0,
    }),
    createNpcInstance(createBlacksmithNpcDefinition(), {
      x: 6.8,
      y: 2.0,
    }),
    createNpcInstance(createGemologistNpcDefinition(), {
      x: 9.4,
      y: 2.0,
    }),
    createNpcInstance(createWildsGateNpcDefinition(), {
      x: 0,
      y: 5.4,
    }),
    createNpcInstance(createSanctumRelicPedestalNpcDefinition(), {
      x: 4.2,
      y: 5.4,
    }),
    createNpcInstance(createSanctumArmoryNpcDefinition(), {
      x: 6.8,
      y: 5.4,
    }),
    createNpcInstance(createSanctumGemPedestalNpcDefinition(), {
      x: 9.4,
      y: 5.4,
    }),
    createNpcInstance(createTutorialShrineNpcDefinition(), {
      x: -9.4,
      y: 0.35,
    }),
  ];
}

/**
 * Builds the 5 Ascending Staircase Portal NPCs connecting the Tower Base
 * through Floors 1–4 and the Summit Sanctuary.
 * @returns Live staircase portal NPC instances
 */
export function createTowerStaircaseNpcs(): NpcInstance[] {
  return TOWER_STAIRCASE_PORTALS.map((portal) => {
    const def: NpcDefinition = {
      availability: portal.requiredEncounterId
        ? { requiresDefeatedEncounters: [portal.requiredEncounterId] }
        : undefined,
      category: "shrine",
      collisionRadius: 0.7,
      facing: 1,
      hasCollision: false,
      id: portal.id,
      interactionRadius: 3.6,
      interactions: [
        {
          actionTag: ACTION_ASCEND_TOWER_FLOOR,
          data: { portalId: portal.id },
          description: `Climb the ascending staircase to rise one level higher to ${portal.destinationFloorLabel}.`,
          id: "ascend-tower-stairs",
          kind: "custom",
          label: portal.promptLabel,
          title: portal.title,
        },
      ],
      name: portal.title,
      promptLabel: portal.promptLabel,
      title: portal.destinationFloorLabel,
      visual: {
        accentColor: portal.accentColor,
        bobbing: false,
        labelColor: "#263349",
        scale: 1.55,
        shape: "tower-stairs-portal",
      },
    };
    return createNpcInstance(def, { ...portal.position });
  });
}

/**
 * Ascends one Tower Floor via an unsealed `TowerStaircasePortal`, relocating
 * the player and companions to the next floor's arrival landing and emitting
 * a floor-ascent banner toast.
 * @param gameplay - Current gameplay state
 * @param wanderer - Current wanderer state
 * @param portalId - Target staircase portal ID
 * @returns Updated states and matched portal descriptor (`ok: false` when locked/missing)
 */
export function ascendTowerStaircasePortal(
  gameplay: GameplayState,
  wanderer: WandererState,
  portalId: string,
): {
  gameplay: GameplayState;
  ok: boolean;
  portal: TowerStaircasePortal | null;
  wanderer: WandererState;
} {
  const portal =
    TOWER_STAIRCASE_PORTALS.find((entry) => entry.id === portalId) ?? null;
  if (
    !portal ||
    !isTowerStaircaseUnlocked(portal, gameplay.defeatedEncounterIds)
  ) {
    return { gameplay, ok: false, portal, wanderer };
  }
  const dest = { ...portal.destinationPoint };
  const nextWanderer: WandererState = {
    ...wanderer,
    activity: "idle",
    dodgeBufferRemainingSeconds: 0,
    dodgeRemainingSeconds: 0,
    facing: 1,
    lungeRemainingSeconds: 0,
    mode: "paused",
    position: dest,
    target: dest,
    trail: [dest],
    velocity: { x: 0, y: 0 },
  };
  const nextCompanions = gameplay.companions.map((comp, idx) => {
    const angle = (idx / Math.max(1, gameplay.companions.length)) * Math.PI * 2;
    return {
      ...comp,
      position: {
        x: dest.x + Math.cos(angle) * 1.4,
        y: dest.y + Math.sin(angle) * 1.4,
      },
    };
  });
  const relocatedPlayerProjectiles = gameplay.playerProjectiles
    .filter((proj) => proj.phase === "orbit" || Boolean(proj.isOrbitWaiting))
    .map((proj) => {
      const dx = proj.position.x - wanderer.position.x;
      const dy = proj.position.y - wanderer.position.y;
      const relocatedPos = { x: dest.x + dx, y: dest.y + dy };
      return {
        ...proj,
        centerPosition: relocatedPos,
        position: relocatedPos,
        trail: [relocatedPos],
      };
    });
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
  const nextGameplay: GameplayState = {
    ...gameplay,
    activeNpcInteraction: null,
    companions: nextCompanions,
    evolutionRuntime: nextEvolutionRuntime,
    playerProjectiles: relocatedPlayerProjectiles,
    powerLab: nextPowerLab,
    projectiles: [],
    toast: {
      accentColor: portal.accentColor,
      body: portal.isRestDestination
        ? "Take a breath by the healing fountain, adjust your gear, and climb when ready."
        : portal.destinationFloorNumber >= 5
          ? "You have reached the Summit Sanctuary of the Tower."
          : `Ascended one level higher into ${portal.destinationFloorLabel}.`,
      id: `tower-ascend:${portal.id}:${Date.now()}`,
      remainingSeconds: 4.5,
      title: portal.isRestDestination
        ? `◈ ${portal.destinationFloorLabel}`
        : `▲ ${portal.destinationFloorLabel}`,
    },
  };
  return {
    gameplay: nextGameplay,
    ok: true,
    portal,
    wanderer: nextWanderer,
  };
}

/**
 * Builds the Summit Vista Lookout altar inside the Tower Summit Sanctuary so
 * players can gaze out at the distant towers and replay the spirit cutscene.
 * @returns Summit Lookout NPC definition
 */
export function createSummitLookoutNpcDefinition(): NpcDefinition {
  return {
    category: "shrine",
    collisionRadius: 0.56,
    facing: 1,
    hasCollision: true,
    id: "npc-summit-lookout",
    interactionRadius: 2.9,
    interactions: [
      {
        actionTag: ACTION_REPLAY_SUMMIT_LOOKOUT,
        description:
          "Look out above the clouds toward the distant towers and recall the Spirit of the Spire's threefold blessing.",
        id: "replay-summit-lookout",
        kind: "custom",
        label: "View Summit Vista",
        title: "Summit Lookout",
      },
    ],
    name: "Summit Lookout",
    promptLabel: "Look Out Over the World",
    title: "Overlook of Distant Towers",
    visual: {
      accentColor: "#fbbf24",
      bobbing: false,
      labelColor: "#78350f",
      scale: 1.32,
      shape: "relic-pedestal",
    },
  };
}

/**
 * Instantiates the Sanctum entrance portal (`x = -238`), Sanctum loadout
 * stations, Ascending Staircase Portals, lore signs, Summit Lookout, and
 * Summit victory exit portal.
 * @returns Live portal NPC instance list
 */
export function createWildsReturnNpcs(): NpcInstance[] {
  const exitDef: NpcDefinition = {
    ...createHomeWaystoneNpcDefinition(),
    id: "npc-exit-waystone",
    name: "Haven Victory Gate",
    promptLabel: "Return to Haven Town",
    title: "Tower Summit Return Portal",
  };
  return [
    createNpcInstance(createHomeWaystoneNpcDefinition(), {
      x: -238,
      y: 0,
    }),
    ...createTowerStaircaseNpcs(),
    ...createTowerRoomDoorNpcs(),
    ...createTowerLoreSignNpcs(),
    createNpcInstance(createSummitLookoutNpcDefinition(), {
      x: 277.5,
      y: -3.6,
    }),
    createNpcInstance(exitDef, { ...WILDS_EXIT_PORTAL_POS }),
  ];
}

/**
 * Synchronizes all equipped weapons inside `arsenal` onto their saved unlocked
 * hotbar slots (`LMB`, `RMB`, `Q`, `E`).
 */
function syncPreservedArsenalOntoHotbar(
  gameplay: GameplayState,
  arsenal: WeaponArsenalState,
): GameplayState {
  let next: GameplayState = {
    ...gameplay,
    weaponArsenal: arsenal,
  };
  for (const weapon of arsenal.weapons) {
    if (weapon.equippedSlot === null) continue;
    if (!isHotbarSlotUnlocked(next, weapon.equippedSlot)) continue;
    next = setEquippedAbilityAtSlot(
      next,
      weapon.equippedSlot,
      weaponToHotbarAbility(weapon),
    );
  }
  return next;
}

/**
 * Creates a clean `GameplayState` for Haven Town (`"home"`).
 * Returning home resets run levels, evolutions, temporary relics, passives,
 * stat allocations, and all run weapons & socketed gems — preserving only the
 * Pack and persistent meta flags/wallet.
 * @param metaFlags - Persistent town/story flags
 * @param metaWallet - Persistent meta wallet
 * @param runsCompleted - Lifetime completed runs
 * @param baseConfig - Base wanderer config
 * @param preservedBackpack - Optional Pack brought home from the Wilds
 * @returns Safe Haven Town gameplay state
 */
export function createHomeTownGameplayState(
  metaFlags: WanderersMetaFlags = {},
  metaWallet: WanderersMetaWallet = {},
  runsCompleted = 0,
  baseConfig: WandererConfig = DEFAULT_WANDERER_CONFIG,
  preservedBackpack?: BackpackState,
): GameplayState {
  const base = createEmptyGameplayState(baseConfig);
  const backpack = preservedBackpack ?? createEmptyBackpack();
  const haul = summarizeBackpackHaul(backpack);
  const arrivalBody =
    haul.itemCount > 0
      ? `Brought home ${haul.itemCount} ${haul.itemCount === 1 ? "item" : "items"} (~${haul.totalValue}g). Open the Storage Chest [G] to stash your haul!`
      : "Talk to Mayor Savi [G], check your Storage Chest [G], or walk north through the Tower Gate.";
  const townState: GameplayState = {
    ...base,
    activeAuras: [],
    activeCustomPassives: [],
    activeNpcInteraction: null,
    affinityPath: null,
    allocatedStats: { ...EMPTY_ALLOCATED_STATS },
    backpack,
    boostPickups: [],
    collectedItems: [],
    companions: [],
    discoveredLoreIds: [],
    dyingEnemies: [],
    enemies: [],
    equippedAbilities: [],
    equippedAbilitySlotMap: undefined,
    equippedMovementAbility: undefined,
    evolutionGemPickups: [],
    evolutionTier: 0,
    floatingTexts: [],
    foragePickups: [],
    gemPickups: [],
    groundHazards: [],
    itemPickups: [],
    level: 1,
    lootPickups: [],
    npcs: createHomeTownNpcs(runsCompleted),
    passives: [],
    pendingEvolutionChoice: false,
    playerProjectiles: [],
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
      accentColor: haul.itemCount > 0 ? "#10b981" : "#e89c3d",
      body: arrivalBody,
      id: `home-arrival:${haul.itemCount}`,
      remainingSeconds: 5.5,
      target: haul.itemCount > 0 ? { page: "Pack" } : undefined,
      title: haul.itemCount > 0 ? "Haul Safely Home" : "Haven Town",
    },
    unlockedAbilities: [],
    unspentStatPoints: 0,
    wallet: { ...metaWallet },
    weaponArsenal: createInitialWeaponArsenal(),
    weaponPickups: [],
    wildsSeed: undefined,
    worldFlags: { ...metaFlags },
    xp: 0,
  };
  return townState;
}

/**
 * Creates a fresh Wilds (`"wilds"`) run state with the Home Waystone placed
 * near Origin Clearing, carrying in any preserved Pack and Weapon Arsenal.
 * @param partySize - Active party size
 * @param releaseOverlay - Optional published content release overlay
 * @param metaFlags - Persistent meta flags
 * @param metaWallet - Persistent meta wallet
 * @param baseConfig - Base wanderer config
 * @param preservedBackpack - Optional Pack carried into the Wilds
 * @param seed - Optional deterministic world/loot seed
 * @param preservedWeaponArsenal - Optional Weapons & Gems carried into the Wilds
 * @returns Initialized Level 1 Wilds gameplay state
 */
export function createWildsGameplayState(
  partySize = 1,
  releaseOverlay?: ReturnType<typeof buildWanderersReleaseOverlay> | null,
  metaFlags: WanderersMetaFlags = {},
  metaWallet: WanderersMetaWallet = {},
  baseConfig: WandererConfig = DEFAULT_WANDERER_CONFIG,
  preservedBackpack?: BackpackState,
  seed?: number,
  preservedWeaponArsenal?: WeaponArsenalState,
): GameplayState {
  const fresh = withDefaultLoadout(
    createInitialGameplayState(baseConfig, partySize, releaseOverlay, seed),
  );
  const existingNpcs = fresh.npcs ?? [];
  const hasWaystone = existingNpcs.some(
    (npc) => npc.id === "npc-home-waystone",
  );
  const wildsState: GameplayState = {
    ...fresh,
    backpack: preservedBackpack ?? fresh.backpack,
    npcs: hasWaystone
      ? existingNpcs
      : [...existingNpcs, ...createWildsReturnNpcs()],
    wallet: { ...metaWallet, ...(fresh.wallet ?? {}) },
    worldFlags: unlockRelicsInFlags(
      { ...metaFlags, ...(fresh.worldFlags ?? {}) },
      [],
    ),
  };
  if (preservedWeaponArsenal) {
    return syncPreservedArsenalOntoHotbar(
      { ...wildsState, equippedAbilities: [] },
      preservedWeaponArsenal,
    );
  }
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
 * Packs a `Uint8Array` of 0/1 fog-of-war cells into a compact hex string.
 * @param cells - Fog cell array
 * @returns Hex-encoded bitmask
 */
export function encodeFogMaskHex(cells: Uint8Array): string {
  const byteCount = Math.ceil(cells.length / 8);
  const hexParts: string[] = [];
  for (let byteIdx = 0; byteIdx < byteCount; byteIdx += 1) {
    let byte = 0;
    for (let bit = 0; bit < 8; bit += 1) {
      const idx = byteIdx * 8 + bit;
      if (idx < cells.length && cells[idx] === 1) {
        byte |= 1 << bit;
      }
    }
    hexParts.push(byte.toString(16).padStart(2, "0"));
  }
  return hexParts.join("");
}

/**
 * Restores explored fog-of-war cells from a hex-encoded bitmask.
 * @param hex - Hex-encoded bitmask produced by `encodeFogMaskHex`
 * @param bounds - World bounds for the fog grid
 * @param fallbackPoint - Point to reveal if the mask is empty/invalid
 * @returns Hydrated fog-of-war state
 */
export function decodeFogMaskHex(
  hex: string | undefined,
  bounds: GridBounds,
  fallbackPoint: GridPoint,
): FogOfWarState {
  const fog = createFogOfWar(bounds);
  if (!hex || hex.length < 2) {
    revealFogAt(fog, fallbackPoint, DEFAULT_FOG_REVEAL_RADIUS);
    return fog;
  }
  const byteCount = Math.min(
    Math.floor(hex.length / 2),
    Math.ceil(fog.cells.length / 8),
  );
  let exploredCount = 0;
  for (let byteIdx = 0; byteIdx < byteCount; byteIdx += 1) {
    const parsed = Number.parseInt(hex.slice(byteIdx * 2, byteIdx * 2 + 2), 16);
    if (Number.isNaN(parsed)) continue;
    for (let bit = 0; bit < 8; bit += 1) {
      const idx = byteIdx * 8 + bit;
      if (idx < fog.cells.length && (parsed & (1 << bit)) !== 0) {
        fog.cells[idx] = 1;
        exploredCount += 1;
      }
    }
  }
  fog.exploredCount = exploredCount;
  revealFogAt(fog, fallbackPoint, DEFAULT_FOG_REVEAL_RADIUS);
  return fog;
}

/**
 * Serializes an active `"wilds"` run into a compact JSON-safe snapshot for
 * backend persistence so page refreshes restore the player's exact state.
 * @param gameplay - Active Wilds gameplay state
 * @param wanderer - Active wanderer simulation state
 * @param fog - Active fog-of-war mask
 * @returns Serializable run snapshot
 */
export function serializeActiveRunSnapshot(
  gameplay: GameplayState,
  wanderer: WandererState,
  fog: FogOfWarState,
): WanderersActiveRunSnapshot {
  const remainingEnemyIds = new Set(gameplay.enemies.map((e) => e.id));
  const allStaticEnemyIds = [
    ...REGION_ENEMY_SPAWNS.map((s) => s.id),
    ...REGION_CONSTRUCT_ENEMY_SPAWNS.map((s) => s.id),
    ...REGION_CONSTRUCT_BOSS_SPAWNS.map((s) => s.id),
  ];
  const defeatedEnemyIds = allStaticEnemyIds.filter(
    (id) => !remainingEnemyIds.has(id),
  );
  const remainingItemSpawnIds = new Set(gameplay.itemPickups.map((i) => i.id));
  const pickedUpItemSpawnIds = REGION_ITEM_SPAWNS.map((s) => s.id).filter(
    (id) => !remainingItemSpawnIds.has(id),
  );
  const remainingBoostSpawnIds = new Set(
    gameplay.boostPickups.map((b) => b.id),
  );
  const pickedUpBoostSpawnIds = REGION_BOOST_SPAWNS.map((s) => s.id).filter(
    (id) => !remainingBoostSpawnIds.has(id),
  );

  const arsenal = getWeaponArsenal(gameplay);
  const serializedArsenal: WeaponArsenalState = {
    gemPouch: arsenal.gemPouch.map((g) => ({ ...g })),
    nextInstanceId: arsenal.nextInstanceId,
    weapons: arsenal.weapons.map((w) => ({
      ...w,
      sockets: [
        w.sockets[0] ? { ...w.sockets[0] } : null,
        w.sockets[1] ? { ...w.sockets[1] } : null,
        w.sockets[2] ? { ...w.sockets[2] } : null,
      ],
    })),
  };

  const equippedEvolutionAbilityIds: Record<string, string> = {};
  for (const [slotKey, ability] of Object.entries(
    gameplay.equippedAbilitySlotMap ?? {},
  )) {
    if (ability?.id.startsWith("evo-class-")) {
      equippedEvolutionAbilityIds[slotKey] = ability.id;
    }
  }
  const equippedMovementAbilityId =
    gameplay.equippedMovementAbility?.id.startsWith("evo-move-")
      ? gameplay.equippedMovementAbility.id
      : null;

  return {
    affinityPath: gameplay.affinityPath,
    allocatedStats: { ...gameplay.allocatedStats },
    collectedItemIds: gameplay.collectedItems.map((item) => item.id),
    defeatedEnemyIds,
    discoveredLoreIds: [...gameplay.discoveredLoreIds],
    equippedEvolutionAbilityIds,
    equippedMovementAbilityId,
    evolutionFormId: gameplay.evolutionFormId ?? null,
    evolutionTier: gameplay.evolutionTier ?? (gameplay.affinityPath ? 1 : 0),
    evolutionTier2FormId: gameplay.evolutionTier2FormId ?? null,
    evolutionTier3FormId: gameplay.evolutionTier3FormId ?? null,
    exploredMaskHex: encodeFogMaskHex(fog.cells),
    gemPickups: (gameplay.gemPickups ?? []).map((p) => ({
      gemId: p.gemId,
      id: p.id,
      point: {
        x: Math.round(p.point.x * 100) / 100,
        y: Math.round(p.point.y * 100) / 100,
      },
    })),
    health: Math.max(1, Math.round(wanderer.health)),
    level: gameplay.level,
    lootPickups: (gameplay.lootPickups ?? []).map((p) => ({
      definitionId: p.definition.id,
      id: p.id,
      ...(p.instanceData
        ? { instanceData: { ...p.instanceData } as Record<string, unknown> }
        : {}),
      point: {
        x: Math.round(p.point.x * 100) / 100,
        y: Math.round(p.point.y * 100) / 100,
      },
      quantity: Math.max(1, Math.round(p.quantity || 1)),
    })),
    mana: Math.max(0, Math.round(wanderer.mana)),
    pendingEvolutionChoice: gameplay.pendingEvolutionChoice,
    pickedUpBoostSpawnIds,
    pickedUpItemSpawnIds,
    position: {
      x: Math.round(wanderer.position.x * 100) / 100,
      y: Math.round(wanderer.position.y * 100) / 100,
    },
    remainingWildsPickupIds: [
      ...(gameplay.weaponPickups ?? []),
      ...(gameplay.gemPickups ?? []),
      ...(gameplay.lootPickups ?? []),
      ...gameplay.foragePickups,
    ].map((p) => p.id),
    runStats: {
      bossesDefeated: gameplay.runStats.bossDefeated ? 1 : 0,
      enemiesDefeated: gameplay.runStats.enemiesDefeated,
      itemsFound: gameplay.runStats.itemsFound,
      loreFound: gameplay.runStats.loreFound,
    },
    runStatus: gameplay.runStatus === "victory" ? "victory" : "playing",
    schemaVersion: WANDERERS_PROGRESSION_SCHEMA_VERSION,
    unlockedAbilities: [...gameplay.unlockedAbilities],
    unspentStatPoints: gameplay.unspentStatPoints,
    weaponArsenal: serializedArsenal,
    weaponPickups: (gameplay.weaponPickups ?? []).map((p) => ({
      baseId: p.baseId,
      id: p.id,
      point: {
        x: Math.round(p.point.x * 100) / 100,
        y: Math.round(p.point.y * 100) / 100,
      },
      ...(p.preInstalledGemIds && p.preInstalledGemIds.length > 0
        ? { preInstalledGemIds: [...p.preInstalledGemIds] }
        : {}),
    })),
    wildsSeed: gameplay.wildsSeed,
    xp: gameplay.xp,
  };
}

/**
 * Hydrates a saved `"wilds"` run snapshot back onto fresh Wilds gameplay,
 * wanderer, and fog-of-war states.
 * @param snapshot - Saved run snapshot from the backend
 * @param baseGameplay - Fresh Wilds gameplay state
 * @param baseWanderer - Fresh wanderer state
 * @param bounds - Wilds world bounds
 * @param baseConfig - Base wanderer config
 * @returns Restored gameplay, wanderer, and fog states
 */
export function hydrateActiveRunSnapshot(
  snapshot: WanderersActiveRunSnapshot,
  baseGameplay: GameplayState,
  baseWanderer: WandererState,
  bounds: GridBounds,
  baseConfig: WandererConfig = DEFAULT_WANDERER_CONFIG,
): {
  fog: FogOfWarState;
  gameplay: GameplayState;
  wanderer: WandererState;
} {
  const defeatedSet = new Set(snapshot.defeatedEnemyIds);
  const pickedItemsSet = new Set(snapshot.pickedUpItemSpawnIds);
  const pickedBoostsSet = new Set(snapshot.pickedUpBoostSpawnIds);
  const collectedItems = snapshot.collectedItemIds
    .map(
      (id) =>
        baseGameplay.itemPickups.find((p) => p.item.id === id)?.item ??
        REGION_ITEMS[id],
    )
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
  const affinityPath: AffinityPath | null = snapshot.affinityPath ?? null;
  const allocatedStats = {
    attack: snapshot.allocatedStats?.attack ?? 0,
    defense: snapshot.allocatedStats?.defense ?? 0,
    health: snapshot.allocatedStats?.health ?? 0,
    mana: snapshot.allocatedStats?.mana ?? 0,
    speed: snapshot.allocatedStats?.speed ?? 0,
  };
  const level = Math.max(1, snapshot.level || 1);
  const rawTier = snapshot.evolutionTier;
  let evolutionTier: EvolutionTier = affinityPath ? 1 : 0;
  if (rawTier === 1 || rawTier === 2 || rawTier === 3) {
    evolutionTier = rawTier;
  } else if (rawTier === 0) {
    evolutionTier = 0;
  }
  const evolutionFormId = snapshot.evolutionFormId ?? null;
  const evolutionTier2FormId = snapshot.evolutionTier2FormId ?? null;
  const evolutionTier3FormId = snapshot.evolutionTier3FormId ?? null;
  const stats = computeDerivedStats(
    level,
    collectedItems,
    affinityPath,
    baseConfig,
    allocatedStats,
    baseGameplay.activeCustomPassives ?? [],
    null,
    evolutionTier,
    evolutionFormId,
    evolutionTier2FormId,
    evolutionTier3FormId,
  );
  const unlockedAbilities = snapshot.unlockedAbilities.filter(
    (id): id is BoostAbilityId => id === "ink-nova",
  );

  const clampedPos: GridPoint = {
    x: Math.max(
      bounds.minX + 0.5,
      Math.min(bounds.maxX - 0.5, snapshot.position.x),
    ),
    y: Math.max(
      bounds.minY + 0.5,
      Math.min(bounds.maxY - 0.5, snapshot.position.y),
    ),
  };

  const rawArsenal = snapshot.weaponArsenal;
  const restoredArsenal: WeaponArsenalState | undefined =
    rawArsenal &&
    typeof rawArsenal === "object" &&
    Array.isArray((rawArsenal as WeaponArsenalState).weapons)
      ? (rawArsenal as WeaponArsenalState)
      : undefined;

  const defeatedEncounterIds = baseGameplay.enemies
    .filter((e) => defeatedSet.has(e.id) && typeof e.encounterId === "string")
    .map((e) => e.encounterId as string);

  const remaining = snapshot.remainingWildsPickupIds
    ? new Set(snapshot.remainingWildsPickupIds)
    : undefined;
  /** Keep previously unclaimed drops, including all drops in legacy saves. */
  const available = (p: { id: string }) => !remaining || remaining.has(p.id);
  const clampPickupPoint = (point: { x: number; y: number }): GridPoint => ({
    x: Math.max(bounds.minX + 0.5, Math.min(bounds.maxX - 0.5, point.x)),
    y: Math.max(bounds.minY + 0.5, Math.min(bounds.maxY - 0.5, point.y)),
  });
  const isValidPoint = (point: unknown): point is { x: number; y: number } =>
    Boolean(
      point &&
        typeof point === "object" &&
        Number.isFinite((point as { x: unknown }).x) &&
        Number.isFinite((point as { y: unknown }).y),
    );
  const restoredWeaponPickups: WorldWeaponPickup[] | undefined = Array.isArray(
    snapshot.weaponPickups,
  )
    ? snapshot.weaponPickups.flatMap((entry): WorldWeaponPickup[] => {
        if (
          !entry ||
          typeof entry.id !== "string" ||
          typeof entry.baseId !== "string" ||
          !getWeaponBaseById(entry.baseId) ||
          !isValidPoint(entry.point)
        ) {
          return [];
        }
        const preInstalledGemIds = Array.isArray(entry.preInstalledGemIds)
          ? entry.preInstalledGemIds.filter(
              (gemId): gemId is string =>
                typeof gemId === "string" && Boolean(getWeaponGemById(gemId)),
            )
          : [];
        return [
          {
            baseId: entry.baseId,
            id: entry.id,
            point: clampPickupPoint(entry.point),
            ...(preInstalledGemIds.length > 0 ? { preInstalledGemIds } : {}),
          },
        ];
      })
    : baseGameplay.weaponPickups?.filter(available);
  const restoredGemPickups: WorldGemPickup[] | undefined = Array.isArray(
    snapshot.gemPickups,
  )
    ? snapshot.gemPickups.flatMap((entry): WorldGemPickup[] => {
        if (
          !entry ||
          typeof entry.id !== "string" ||
          typeof entry.gemId !== "string" ||
          !getWeaponGemById(entry.gemId) ||
          !isValidPoint(entry.point)
        ) {
          return [];
        }
        return [
          {
            gemId: entry.gemId,
            id: entry.id,
            point: clampPickupPoint(entry.point),
          },
        ];
      })
    : baseGameplay.gemPickups?.filter(available);
  const restoredLootPickups: GameplayState["lootPickups"] = Array.isArray(
    snapshot.lootPickups,
  )
    ? snapshot.lootPickups.flatMap((entry) => {
        if (
          !entry ||
          typeof entry.id !== "string" ||
          typeof entry.definitionId !== "string" ||
          !isValidPoint(entry.point)
        ) {
          return [];
        }
        const definition = WILDS_LOOT_BY_ID[entry.definitionId];
        if (!definition) return [];
        return [
          {
            definition,
            id: entry.id,
            ...(entry.instanceData && typeof entry.instanceData === "object"
              ? { instanceData: { ...entry.instanceData } }
              : {}),
            point: clampPickupPoint(entry.point),
            quantity: Math.max(1, Math.round(entry.quantity || 1)),
          },
        ];
      })
    : baseGameplay.lootPickups?.filter(available);
  // Ensure nextEffectId stays strictly ahead of restored pickup IDs to avoid collisions.
  let nextEffectId = baseGameplay.nextEffectId;
  for (const id of [
    ...(restoredWeaponPickups ?? []).map((p) => p.id),
    ...(restoredGemPickups ?? []).map((p) => p.id),
    ...(restoredLootPickups ?? []).map((p) => p.id),
  ]) {
    const match = /-(\d+)$/.exec(id);
    if (!match) continue;
    const num = Number(match[1]);
    if (Number.isFinite(num) && num >= nextEffectId) {
      nextEffectId = num + 1;
    }
  }
  let gameplay: GameplayState = {
    ...baseGameplay,
    affinityPath,
    allocatedStats,
    boostPickups: baseGameplay.boostPickups.filter(
      (b) => !pickedBoostsSet.has(b.id),
    ),
    collectedItems,
    defeatedEncounterIds,
    discoveredLoreIds: [...snapshot.discoveredLoreIds],
    enemies: baseGameplay.enemies.filter((e) => !defeatedSet.has(e.id)),
    evolutionFormId,
    evolutionTier,
    evolutionTier2FormId,
    evolutionTier3FormId,
    foragePickups: baseGameplay.foragePickups.filter(available),
    gemPickups: restoredGemPickups,
    itemPickups: baseGameplay.itemPickups.filter(
      (i) => !pickedItemsSet.has(i.id),
    ),
    level,
    lootPickups: restoredLootPickups,
    nextEffectId,
    pendingEvolutionChoice:
      evolutionTier < 3 &&
      (Boolean(snapshot.pendingEvolutionChoice) ||
        getUnlockedEvolutionTierForLevel(level) > evolutionTier),
    runStats: {
      bossDefeated: (snapshot.runStats?.bossesDefeated ?? 0) > 0,
      enemiesDefeated: snapshot.runStats?.enemiesDefeated ?? 0,
      itemsFound: snapshot.runStats?.itemsFound ?? collectedItems.length,
      loreFound:
        snapshot.runStats?.loreFound ?? snapshot.discoveredLoreIds.length,
    },
    runStatus: snapshot.runStatus === "victory" ? "victory" : "playing",
    stats,
    toast: {
      accentColor: "#3b92c4",
      body: `Resumed Level ${level} expedition in the Wilds.`,
      remainingSeconds: 4,
      title: "Run Restored",
    },
    unlockedAbilities,
    unspentStatPoints: Math.max(0, snapshot.unspentStatPoints ?? 0),
    weaponArsenal: restoredArsenal ?? baseGameplay.weaponArsenal,
    weaponPickups: restoredWeaponPickups,
    xp: Math.max(0, snapshot.xp ?? 0),
    xpToNextLevel: getXpForNextLevel(level),
  };

  for (const itemId of snapshot.collectedItemIds) {
    const matchedPickup = baseGameplay.itemPickups.find(
      (p) => p.item.id === itemId,
    );
    if (matchedPickup?.onPickup) {
      gameplay = applyItemPickupEffects(gameplay, matchedPickup.onPickup);
    }
  }

  const claimedWeaponSlots = new Set<number>();
  if (restoredArsenal) {
    for (const weapon of restoredArsenal.weapons) {
      if (weapon.equippedSlot === null) continue;
      if (!isHotbarSlotUnlocked(gameplay, weapon.equippedSlot)) continue;
      claimedWeaponSlots.add(weapon.equippedSlot);
      gameplay = setEquippedAbilityAtSlot(
        gameplay,
        weapon.equippedSlot,
        weaponToHotbarAbility(weapon),
      );
    }
  }
  const hasSavedEvolutionSlots =
    Object.keys(snapshot.equippedEvolutionAbilityIds ?? {}).length > 0;
  if (hasSavedEvolutionSlots) {
    for (const [slotKey, abilityId] of Object.entries(
      snapshot.equippedEvolutionAbilityIds ?? {},
    )) {
      const slotIdx = Number(slotKey);
      if (slotIdx !== 0 && slotIdx !== 1 && slotIdx !== 2 && slotIdx !== 3) {
        continue;
      }
      if (!isHotbarSlotUnlocked(gameplay, slotIdx)) continue;
      if (claimedWeaponSlots.has(slotIdx)) continue;
      const rebuilt = buildEvolutionAbilityById(abilityId);
      if (rebuilt) {
        gameplay = setEquippedAbilityAtSlot(gameplay, slotIdx, rebuilt);
      }
    }
    if (snapshot.equippedMovementAbilityId) {
      const rebuiltMove = buildEvolutionMovementAbilityById(
        snapshot.equippedMovementAbilityId,
      );
      if (rebuiltMove) {
        gameplay = setEquippedMovementAbility(gameplay, rebuiltMove);
      }
    }
  } else if (
    affinityPath &&
    (evolutionTier === 1 || evolutionTier === 2 || evolutionTier === 3)
  ) {
    const unlockedSlots = getUnlockedHotbarSlots(evolutionTier);
    const defaultEvoSlot = getHotbarSlotForEvolutionTier(evolutionTier);
    const classSlot = claimedWeaponSlots.has(defaultEvoSlot)
      ? (unlockedSlots.find((slot) => !claimedWeaponSlots.has(slot)) ?? null)
      : defaultEvoSlot;
    if (classSlot !== null) {
      gameplay = setEquippedAbilityAtSlot(
        gameplay,
        classSlot,
        buildClassAbilityForEvolution(
          affinityPath,
          evolutionTier,
          evolutionFormId,
        ),
      );
    }
    const movementAbility = buildClassMovementAbilityForEvolution(
      affinityPath,
      evolutionTier,
      evolutionFormId,
    );
    if (movementAbility) {
      gameplay = setEquippedMovementAbility(gameplay, movementAbility);
    }
  }

  const wanderer: WandererState = {
    ...baseWanderer,
    health: Math.max(1, Math.min(stats.maxHealth, snapshot.health)),
    mana: Math.max(0, Math.min(stats.maxMana, snapshot.mana)),
    maxHealth: stats.maxHealth,
    maxMana: stats.maxMana,
    mode: "paused",
    position: clampedPos,
    target: { ...clampedPos },
  };

  const fog = decodeFogMaskHex(snapshot.exploredMaskHex, bounds, clampedPos);
  return { fog, gameplay, wanderer };
}

/**
 * Returns the default spawn coordinate for a given zone.
 * @param zone - Target zone (`"home"` or `"wilds"`)
 * @returns Starting world point
 */
export function getDefaultSpawnForZone(zone: WanderersZone): GridPoint {
  return zone === "home" ? { ...HOME_TOWN_SPAWN } : { ...WILDS_ORIGIN_SPAWN };
}
