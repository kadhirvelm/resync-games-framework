import type { Service, ServiceDefinition } from "../genericTypes/service";

/** Valid top-level zones in The Wanderers core loop. */
export const WANDERERS_ZONES = ["home", "wilds"] as const;

/** Active zone: safe home town (`"home"`) or action world (`"wilds"`). */
export type WanderersZone = (typeof WANDERERS_ZONES)[number];

/** Current schema version for `WanderersProgressionRecord`. */
export const WANDERERS_PROGRESSION_SCHEMA_VERSION = 1;

/** Persistent town, NPC, and meta-progression flags keyed by string id. */
export type WanderersMetaFlags = Record<string, boolean | number | string>;

/** Persistent meta-progression currency wallet keyed by currency id. */
export type WanderersMetaWallet = Record<string, number>;

/** Serializable stat allocation map stored in an active run snapshot. */
export interface WanderersAllocatedStatsSnapshot {
  attack: number;
  defense: number;
  health: number;
  mana: number;
  speed: number;
}

/** Serializable run summary counters stored in an active run snapshot. */
export interface WanderersRunStatsSnapshot {
  bossesDefeated: number;
  enemiesDefeated: number;
  itemsFound: number;
  loreFound: number;
}

/** Serializable ground weapon pickup stored in an active run snapshot. */
export interface WanderersWeaponPickupSnapshot {
  baseId: string;
  id: string;
  point: { x: number; y: number };
  preInstalledGemIds?: string[];
}

/** Serializable ground gem pickup stored in an active run snapshot. */
export interface WanderersGemPickupSnapshot {
  gemId: string;
  id: string;
  point: { x: number; y: number };
}

/** Serializable ground loot (treasure/supply/consumable) pickup stored in an active run snapshot. */
export interface WanderersLootPickupSnapshot {
  definitionId: string;
  id: string;
  instanceData?: Record<string, unknown>;
  point: { x: number; y: number };
  quantity: number;
}

/**
 * Serializable bookmark of an in-progress `"wilds"` run so refreshing the page
 * returns the player to their exact place and progression. Cleared whenever
 * the player returns `"home"`.
 */
export interface WanderersActiveRunSnapshot {
  /** Reproduce the seeded Wilds deal and keep claimed pickups off the ground. */
  wildsSeed?: number;
  remainingWildsPickupIds?: string[];
  /** Full ground weapon pickups (map, boss, enemy, and player-dropped) with current gems. */
  weaponPickups?: WanderersWeaponPickupSnapshot[];
  /** Full ground gem pickups (map, boss, enemy, extracted, and player-dropped). */
  gemPickups?: WanderersGemPickupSnapshot[];
  /** Full ground treasure/supply/consumable pickups (map, boss, and enemy-dropped). */
  lootPickups?: WanderersLootPickupSnapshot[];
  affinityPath: "ember" | "frost" | "verdant" | null;
  allocatedStats: WanderersAllocatedStatsSnapshot;
  collectedItemIds: string[];
  defeatedEnemyIds: string[];
  discoveredLoreIds: string[];
  /** Optional saved active evolution form ID (e.g. `ember-titan`, `frost-monarch`). */
  evolutionFormId?: string | null;
  /** Optional saved evolution tier (`0–3`). */
  evolutionTier?: number;
  /** Optional saved Tier-2 (Lv. 10) specialization form ID for compounding stats. */
  evolutionTier2FormId?: string | null;
  /** Optional saved Tier-3 (Lv. 15) apex form ID for compounding stats. */
  evolutionTier3FormId?: string | null;
  /** Optional saved evolution class ability IDs keyed by hotbar slot index string (`"0"`..`"3"`). */
  equippedEvolutionAbilityIds?: Record<string, string>;
  /** Optional saved evolution movement ability ID (`null` when keeping default Dodge Dash). */
  equippedMovementAbilityId?: string | null;
  /** Optional saved non-weapon Power Lab recipes keyed by hotbar slot index string. */
  equippedRecipes?: Record<string, unknown>;
  /** Compact run-length or hex-encoded fog-of-war explored mask. */
  exploredMaskHex?: string;
  health: number;
  level: number;
  mana: number;
  pendingEvolutionChoice: boolean;
  pickedUpBoostSpawnIds: string[];
  pickedUpItemSpawnIds: string[];
  /** Map that `position` belongs to; missing in older saves. */
  mapId?: "tower";
  position: { x: number; y: number };
  runStats: WanderersRunStatsSnapshot;
  runStatus: "playing" | "victory";
  schemaVersion: number;
  unlockedAbilities: string[];
  unspentStatPoints: number;
  /** Optional saved weapon arsenal (owned weapons, equipped slots, installed gems). */
  weaponArsenal?: unknown;
  xp: number;
}

/** Full persistent progression record for one browser player. */
export interface WanderersProgressionRecord {
  activeRunSnapshot: WanderersActiveRunSnapshot | null;
  currentZone: WanderersZone;
  highestLevelReached: number;
  metaFlags: WanderersMetaFlags;
  metaWallet: WanderersMetaWallet;
  playerId: string;
  playerX: number;
  playerY: number;
  runsCompleted: number;
  runsStarted: number;
  schemaVersion: number;
  totalBossesDefeated: number;
  totalEnemiesDefeated: number;
  updatedAt: string;
}

/** Partial save payload for checkpointing zone, position, flags, or active run. */
export interface SaveWanderersProgressionPayload {
  activeRunSnapshot?: WanderersActiveRunSnapshot | null;
  currentZone?: WanderersZone;
  metaFlags?: WanderersMetaFlags;
  metaWallet?: WanderersMetaWallet;
  playerX?: number;
  playerY?: number;
}

/** Payload sent when stepping out of Haven Town into the Wilds. */
export interface EnterWildsPayload {
  activeRunSnapshot?: WanderersActiveRunSnapshot | null;
  metaFlags?: WanderersMetaFlags;
  spawnX?: number;
  spawnY?: number;
}

/**
 * Payload sent when returning to Haven Town from the Wilds. Returning home
 * always clears `activeRunSnapshot` on the server and resets run abilities.
 */
export interface ReturnHomePayload {
  bossesDefeated?: number;
  completed?: boolean;
  enemiesDefeated?: number;
  homeSpawnX?: number;
  homeSpawnY?: number;
  levelReached?: number;
  metaFlags?: WanderersMetaFlags;
  metaWallet?: WanderersMetaWallet;
}

/**
 * Persistent game progression service for The Wanderers. Identifies the
 * browser via the anonymous `resync_player` cookie.
 */
export interface WanderersProgressionServiceApi extends Service {
  /** Transitions the player into the `"wilds"` action zone and starts a run. */
  enterWilds: {
    payload: EnterWildsPayload;
    response: WanderersProgressionRecord;
  };
  /** Loads (or creates) the player's persistent progression record. */
  get: {
    payload: null;
    response: WanderersProgressionRecord;
  };
  /** Resets all meta and run progression back to a brand-new town start. */
  reset: {
    payload: null;
    response: WanderersProgressionRecord;
  };
  /**
   * Returns the player to `"home"` (Haven Town), clearing any active run
   * snapshot and recording lifetime run stats.
   */
  returnHome: {
    payload: ReturnHomePayload;
    response: WanderersProgressionRecord;
  };
  /** Checkpoints current position, flags, wallet, or active run snapshot. */
  save: {
    payload: SaveWanderersProgressionPayload;
    response: WanderersProgressionRecord;
  };
}

export const WanderersProgressionServiceDefinition: ServiceDefinition<WanderersProgressionServiceApi> =
  {
    controller: "wanderers-progression",
    endpoints: {
      enterWilds: "enterWilds",
      get: "get",
      reset: "reset",
      returnHome: "returnHome",
      save: "save",
    },
  };
