import type {
  WanderersActiveRunSnapshot,
  WanderersMetaFlags,
  WanderersMetaWallet,
  WanderersZone,
} from "@resync-game-framework/api";
import { WANDERERS_PROGRESSION_SCHEMA_VERSION } from "@resync-game-framework/api";
import {
  type AffinityPath,
  type BoostAbilityId,
  REGION_BOOST_SPAWNS,
  REGION_ENEMY_SPAWNS,
  REGION_ITEM_SPAWNS,
  REGION_ITEMS,
} from "../data/regionContent";
import type { buildWanderersReleaseOverlay } from "./contentStudio";
import {
  createFogOfWar,
  DEFAULT_FOG_REVEAL_RADIUS,
  type FogOfWarState,
  revealFogAt,
} from "./fogOfWar";
import {
  computeDerivedStats,
  createInitialGameplayState,
  EMPTY_ALLOCATED_STATS,
  type GameplayState,
  withDefaultLoadout,
} from "./gameplayLoop";
import { createEmptyBackpack } from "./inventory";
import { createNpcInstance, type NpcDefinition, type NpcInstance } from "./npc";
import {
  DEFAULT_WANDERER_CONFIG,
  type GridBounds,
  type GridPoint,
  type WandererConfig,
  type WandererState,
} from "./wandererSimulation";
import type { WorldMapData } from "./worldMap";

/** Default spawn point for the wanderer inside Haven Town. */
export const HOME_TOWN_SPAWN: GridPoint = { x: 0, y: -2 };

/** Default spawn point for the wanderer when entering the Wilds. */
export const WILDS_ORIGIN_SPAWN: GridPoint = { x: 0, y: 0 };

/** Action tag emitted by the Wilds Gate portal in Haven Town. */
export const ACTION_ENTER_WILDS = "enter-wilds";

/** Action tag emitted by the Home Waystone in the Wilds. */
export const ACTION_RETURN_HOME = "return-home";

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
      width: 4.4,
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
        name: "Wilds Gate",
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
      // Cross lane connecting Mayor's Garden, Town Square, and Stillwater Pond
      {
        points: [
          { x: -8.5, y: 0 },
          { x: -3.2, y: 0 },
          { x: 0, y: 0 },
          { x: 4.2, y: -0.4 },
          { x: 7.8, y: -3.6 },
        ],
        width: 1.7,
      },
    ],
    pond: {
      center: { x: 7.8, y: -3.6 },
      radiusX: 2.6,
      radiusY: 1.9,
    },
    props: [
      // Stone pillars flanking the Wilds Gate
      {
        collisionRadius: 0.55,
        kind: "pillar",
        scale: 1.1,
        tint: "#b8b0c8",
        x: -1.9,
        y: 5.2,
      },
      {
        collisionRadius: 0.55,
        kind: "pillar",
        scale: 1.1,
        tint: "#b8b0c8",
        x: 1.9,
        y: 5.2,
      },
      // Village signpost by the square
      {
        collisionRadius: 0.3,
        kind: "signpost",
        scale: 1,
        tint: "#c49a6c",
        x: -2.4,
        y: 1.8,
      },
      // Perimeter trees framing Haven Town
      {
        collisionRadius: 0.6,
        kind: "tree",
        scale: 1.15,
        tint: "#5a9a5e",
        x: -8.8,
        y: 5.8,
      },
      {
        collisionRadius: 0.6,
        kind: "pine",
        scale: 1.1,
        tint: "#3e7652",
        x: -6.2,
        y: 6.4,
      },
      {
        collisionRadius: 0.6,
        kind: "pine",
        scale: 1.1,
        tint: "#3e7652",
        x: 6.4,
        y: 6.2,
      },
      {
        collisionRadius: 0.6,
        kind: "tree",
        scale: 1.15,
        tint: "#5a9a5e",
        x: 9.2,
        y: 4.8,
      },
      {
        collisionRadius: 0.6,
        kind: "tree",
        scale: 1.1,
        tint: "#67a461",
        x: -9.4,
        y: -5.4,
      },
      {
        collisionRadius: 0.6,
        kind: "tree",
        scale: 1.05,
        tint: "#5a9a5e",
        x: -5.6,
        y: -6.4,
      },
      {
        collisionRadius: 0.6,
        kind: "pine",
        scale: 1.1,
        tint: "#3e7652",
        x: 4.2,
        y: -6.8,
      },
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
        x: 3.4,
        y: 2.6,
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
        x: 4.6,
        y: 4.0,
      },
      {
        collisionRadius: 0.45,
        kind: "rock",
        scale: 0.9,
        tint: "#9e988c",
        x: 9.4,
        y: -0.6,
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
      ? `Hello, Wanderer! Welcome back to Haven Town (${runsCompleted} ${runsCompleted === 1 ? "run" : "runs"} completed). The Wilds Gate to the north is always open when you're ready for another expedition.`
      : "Hello, Wanderer! Welcome to Haven Town. The Wilds Gate to the north leads out to the monster-filled wilds — whenever you return home, your run abilities reset back to zero so every expedition begins fresh.";

  return {
    category: "character",
    collisionRadius: 0.55,
    facing: -1,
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
                label: "Hello, Mayor!",
                nextNodeId: "friendly-reply",
                setsFlag: { key: META_FLAG_MET_MAYOR, value: true },
              },
              {
                id: "ask-loop",
                label: "How do the Wilds work?",
                nextNodeId: "loop-tip",
              },
              {
                close: true,
                id: "farewell",
                label: "See you soon.",
              },
            ],
            id: "greeting",
            speaker: "Mayor Rowan",
            text: greetingText,
          },
          {
            choices: [
              {
                close: true,
                id: "close-friendly",
                label: "Thanks, Mayor!",
              },
            ],
            id: "friendly-reply",
            speaker: "Mayor Rowan",
            text: "Hello again! It's good to have a brave Wanderer in town. Step through the Wilds Gate up north whenever you're ready to fight monsters and explore.",
          },
          {
            choices: [
              {
                close: true,
                id: "close-tip",
                label: "Got it, thanks!",
              },
            ],
            id: "loop-tip",
            speaker: "Mayor Rowan",
            text: "Walk north to the glowing Wilds Gate and press [G] — or click Enter Wilds at the top. Anytime you return home to Haven Town, your run abilities and gear reset back to zero while your town progress is saved.",
          },
        ],
        startNodeId: "greeting",
        title: "Mayor Rowan",
      },
    ],
    name: "Mayor Rowan",
    promptLabel: "Talk to Mayor Rowan",
    title: "Mayor of Haven Town",
    visual: {
      accentColor: "#d97706",
      bobbing: true,
      labelColor: "#263349",
      scale: 1.05,
      shape: "figure",
    },
  };
}

/**
 * Builds the Wilds Gate portal interactable at the north end of Haven Town.
 * @returns Reusable portal NPC definition
 */
export function createWildsGateNpcDefinition(): NpcDefinition {
  return {
    category: "shrine",
    collisionRadius: 0.65,
    facing: 1,
    hasCollision: true,
    id: "npc-wilds-gate",
    interactionRadius: 2.9,
    interactions: [
      {
        actionTag: ACTION_ENTER_WILDS,
        description:
          "Step through the gate into the Wilds to battle monsters, collect items, and level up. Returning home resets your run abilities back to zero.",
        id: "enter-wilds-portal",
        kind: "custom",
        label: "Jump into the Wilds",
        title: "Wilds Gate",
      },
    ],
    name: "Wilds Gate",
    promptLabel: "Enter the Wilds",
    title: "Portal to the Action World",
    visual: {
      accentColor: "#7c3aed",
      bobbing: true,
      labelColor: "#4c1d95",
      scale: 1.25,
      shape: "shrine",
    },
  };
}

/**
 * Builds the Home Waystone interactable placed near Origin Clearing in the Wilds.
 * @returns Reusable return-home shrine definition
 */
export function createHomeWaystoneNpcDefinition(): NpcDefinition {
  return {
    category: "shrine",
    collisionRadius: 0.55,
    facing: 1,
    hasCollision: true,
    id: "npc-home-waystone",
    interactionRadius: 2.7,
    interactions: [
      {
        actionTag: ACTION_RETURN_HOME,
        description:
          "Warp back to Haven Town. All run abilities, levels, items, and buffs from this expedition will reset back to zero.",
        id: "return-home-portal",
        kind: "custom",
        label: "Return Home (Reset Run)",
        title: "Home Waystone",
      },
    ],
    name: "Home Waystone",
    promptLabel: "Return Home",
    title: "Return to Haven Town",
    visual: {
      accentColor: "#f59e0b",
      bobbing: true,
      labelColor: "#92400e",
      scale: 1.15,
      shape: "shrine",
    },
  };
}

/**
 * Instantiates Haven Town's default NPCs (Mayor Rowan + Wilds Gate).
 * @param runsCompleted - Lifetime completed runs for Mayor dialogue
 * @returns Live town NPC instances
 */
export function createHomeTownNpcs(runsCompleted = 0): NpcInstance[] {
  return [
    createNpcInstance(createMayorNpcDefinition(runsCompleted), {
      x: 2.4,
      y: 0.8,
    }),
    createNpcInstance(createWildsGateNpcDefinition(), {
      x: 0,
      y: 5.2,
    }),
  ];
}

/**
 * Instantiates the Wilds return-home waystone near Origin Clearing.
 * @returns Live waystone NPC instance list
 */
export function createWildsReturnNpcs(): NpcInstance[] {
  return [
    createNpcInstance(createHomeWaystoneNpcDefinition(), {
      x: 0,
      y: 3.6,
    }),
  ];
}

/**
 * Creates a clean, zeroed-out `GameplayState` for Haven Town (`"home"`).
 * Returning home strips all run abilities, items, passives, levels, and buffs
 * back to zero while preserving persistent meta flags and meta wallet.
 * @param metaFlags - Persistent town/story flags
 * @param metaWallet - Persistent meta wallet
 * @param runsCompleted - Lifetime completed runs
 * @param baseConfig - Base wanderer config
 * @returns Safe Haven Town gameplay state with zero run abilities
 */
export function createHomeTownGameplayState(
  metaFlags: WanderersMetaFlags = {},
  metaWallet: WanderersMetaWallet = {},
  runsCompleted = 0,
  baseConfig: WandererConfig = DEFAULT_WANDERER_CONFIG,
): GameplayState {
  const base = createInitialGameplayState(baseConfig, 1);
  return {
    ...base,
    activeAuras: [],
    activeCustomPassives: [],
    activeNpcInteraction: null,
    affinityPath: null,
    allocatedStats: { ...EMPTY_ALLOCATED_STATS },
    backpack: createEmptyBackpack(),
    boostPickups: [],
    collectedItems: [],
    companions: [],
    discoveredLoreIds: [],
    dyingEnemies: [],
    enemies: [],
    equippedAbilities: [],
    equippedMovementAbility: undefined,
    floatingTexts: [],
    foragePickups: [],
    groundHazards: [],
    itemPickups: [],
    level: 1,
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
      accentColor: "#e89c3d",
      body: "Talk to Mayor Rowan [G] or walk north to the Wilds Gate to begin a run.",
      remainingSeconds: 5,
      title: "Haven Town",
    },
    unlockedAbilities: [],
    unspentStatPoints: 0,
    wallet: { ...metaWallet },
    worldFlags: { ...metaFlags },
    xp: 0,
  };
}

/**
 * Creates a fresh Wilds (`"wilds"`) run state with the default Punch loadout
 * and the Home Waystone placed near Origin Clearing.
 * @param partySize - Active party size
 * @param releaseOverlay - Optional published content release overlay
 * @param metaFlags - Persistent meta flags
 * @param metaWallet - Persistent meta wallet
 * @param baseConfig - Base wanderer config
 * @returns Initialized Level 1 Wilds gameplay state
 */
export function createWildsGameplayState(
  partySize = 1,
  releaseOverlay?: ReturnType<typeof buildWanderersReleaseOverlay> | null,
  metaFlags: WanderersMetaFlags = {},
  metaWallet: WanderersMetaWallet = {},
  baseConfig: WandererConfig = DEFAULT_WANDERER_CONFIG,
): GameplayState {
  const fresh = withDefaultLoadout(
    createInitialGameplayState(baseConfig, partySize, releaseOverlay),
  );
  const existingNpcs = fresh.npcs ?? [];
  const hasWaystone = existingNpcs.some(
    (npc) => npc.id === "npc-home-waystone",
  );
  return {
    ...fresh,
    npcs: hasWaystone
      ? existingNpcs
      : [...existingNpcs, ...createWildsReturnNpcs()],
    wallet: { ...metaWallet, ...(fresh.wallet ?? {}) },
    worldFlags: { ...metaFlags, ...(fresh.worldFlags ?? {}) },
  };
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
  const defeatedEnemyIds = REGION_ENEMY_SPAWNS.map((s) => s.id).filter(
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

  return {
    affinityPath: gameplay.affinityPath,
    allocatedStats: { ...gameplay.allocatedStats },
    collectedItemIds: gameplay.collectedItems.map((item) => item.id),
    defeatedEnemyIds,
    discoveredLoreIds: [...gameplay.discoveredLoreIds],
    exploredMaskHex: encodeFogMaskHex(fog.cells),
    health: Math.max(1, Math.round(wanderer.health)),
    level: gameplay.level,
    mana: Math.max(0, Math.round(wanderer.mana)),
    pendingEvolutionChoice: gameplay.pendingEvolutionChoice,
    pickedUpBoostSpawnIds,
    pickedUpItemSpawnIds,
    position: {
      x: Math.round(wanderer.position.x * 100) / 100,
      y: Math.round(wanderer.position.y * 100) / 100,
    },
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
    .map((id) => REGION_ITEMS[id])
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
  const stats = computeDerivedStats(
    level,
    collectedItems,
    affinityPath,
    baseConfig,
    allocatedStats,
    baseGameplay.activeCustomPassives ?? [],
    null,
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

  const gameplay: GameplayState = {
    ...baseGameplay,
    affinityPath,
    allocatedStats,
    boostPickups: baseGameplay.boostPickups.filter(
      (b) => !pickedBoostsSet.has(b.id),
    ),
    collectedItems,
    discoveredLoreIds: [...snapshot.discoveredLoreIds],
    enemies: baseGameplay.enemies.filter((e) => !defeatedSet.has(e.id)),
    itemPickups: baseGameplay.itemPickups.filter(
      (i) => !pickedItemsSet.has(i.id),
    ),
    level,
    pendingEvolutionChoice: Boolean(snapshot.pendingEvolutionChoice),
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
    xp: Math.max(0, snapshot.xp ?? 0),
  };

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
