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

/**
 * Serializable bookmark of an in-progress `"wilds"` run so refreshing the page
 * returns the player to their exact place and progression. Cleared whenever
 * the player returns `"home"`.
 */
export interface WanderersActiveRunSnapshot {
  affinityPath: "ember" | "frost" | "verdant" | null;
  allocatedStats: WanderersAllocatedStatsSnapshot;
  collectedItemIds: string[];
  defeatedEnemyIds: string[];
  discoveredLoreIds: string[];
  /** Compact run-length or hex-encoded fog-of-war explored mask. */
  exploredMaskHex?: string;
  health: number;
  level: number;
  mana: number;
  pendingEvolutionChoice: boolean;
  pickedUpBoostSpawnIds: string[];
  pickedUpItemSpawnIds: string[];
  position: { x: number; y: number };
  runStats: WanderersRunStatsSnapshot;
  runStatus: "playing" | "victory";
  schemaVersion: number;
  unlockedAbilities: string[];
  unspentStatPoints: number;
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
