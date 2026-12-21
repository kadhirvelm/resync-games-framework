import { Injectable } from "@nestjs/common";
import {
  type EnterWildsPayload,
  type ReturnHomePayload,
  type SaveWanderersProgressionPayload,
  WANDERERS_PROGRESSION_SCHEMA_VERSION,
  WANDERERS_ZONES,
  type WanderersActiveRunSnapshot,
  type WanderersMetaFlags,
  type WanderersMetaWallet,
  type WanderersProgressionRecord,
  type WanderersZone,
} from "@resync-game-framework/api";
import {
  Prisma,
  type WanderersProgression,
} from "@resync-game-framework/database";
import { PrismaService } from "src/database/prisma.service";

const DEFAULT_HOME_X = 0;
const DEFAULT_HOME_Y = -2;
const DEFAULT_WILDS_X = 0;
const DEFAULT_WILDS_Y = 0;

/**
 * Coerces an untrusted zone string to a valid `WanderersZone`.
 * @param value - Raw zone value
 * @returns Validated zone (`"home"` fallback)
 */
function normalizeZone(value: unknown): WanderersZone {
  if (
    typeof value === "string" &&
    (WANDERERS_ZONES as readonly string[]).includes(value)
  ) {
    return value as WanderersZone;
  }
  return "home";
}

/**
 * Clamps a finite coordinate or returns a fallback when non-finite.
 * @param value - Candidate coordinate
 * @param fallback - Fallback when undefined or non-finite
 * @returns Safe finite number bounded to `[-100, 100]`
 */
function clampCoord(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(-100, Math.min(100, value));
}

/**
 * Clamps a non-negative integer counter.
 * @param value - Candidate counter delta
 * @returns Non-negative integer bounded to `1_000_000`
 */
function clampCount(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return Math.min(1_000_000, Math.floor(value));
}

/**
 * Extracts a safe `WanderersMetaFlags` map from a JSON column or payload.
 * @param raw - Unknown JSON value
 * @returns Clean primitive flag map
 */
function readMetaFlags(raw: unknown): WanderersMetaFlags {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const out: WanderersMetaFlags = {};
  for (const [key, value] of Object.entries(raw)) {
    if (
      typeof value === "boolean" ||
      typeof value === "number" ||
      typeof value === "string"
    ) {
      out[key] = value;
    }
  }
  return out;
}

/**
 * Extracts a safe `WanderersMetaWallet` map from a JSON column or payload.
 * @param raw - Unknown JSON value
 * @returns Clean numeric wallet map
 */
function readMetaWallet(raw: unknown): WanderersMetaWallet {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const out: WanderersMetaWallet = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
      out[key] = Math.floor(value);
    }
  }
  return out;
}

/**
 * Reads an optional active run snapshot from JSON storage.
 * @param raw - Raw JSON value
 * @returns Snapshot object or `null`
 */
function readRunSnapshot(raw: unknown): WanderersActiveRunSnapshot | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  return raw as WanderersActiveRunSnapshot;
}

/**
 * Maps a Prisma `WanderersProgression` row into the shared API record.
 * @param row - Database row
 * @returns Serialized progression record
 */
function toProgressionRecord(
  row: WanderersProgression,
): WanderersProgressionRecord {
  const currentZone = normalizeZone(row.currentZone);
  return {
    activeRunSnapshot:
      currentZone === "wilds" ? readRunSnapshot(row.activeRunSnapshot) : null,
    currentZone,
    highestLevelReached: row.highestLevelReached,
    metaFlags: readMetaFlags(row.metaFlags),
    metaWallet: readMetaWallet(row.metaWallet),
    playerId: row.playerId,
    playerX: row.playerX,
    playerY: row.playerY,
    runsCompleted: row.runsCompleted,
    runsStarted: row.runsStarted,
    schemaVersion: row.schemaVersion,
    totalBossesDefeated: row.totalBossesDefeated,
    totalEnemiesDefeated: row.totalEnemiesDefeated,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Manages persistent player progression for The Wanderers: home town vs. wilds
 * zone tracking, meta flags/counters, and active run bookmarking across reloads.
 */
@Injectable()
export class WanderersProgressionService {
  public constructor(private readonly prisma: PrismaService) {}

  /**
   * Loads (or creates) the progression record for one browser player.
   * @param playerId - Anonymous player UUID from the `resync_player` cookie
   * @returns Current progression record (new players start in `"home"`)
   */
  public async get(playerId: string): Promise<WanderersProgressionRecord> {
    const row = await this.ensureRow(playerId);
    return toProgressionRecord(row);
  }

  /**
   * Checkpoints the player's zone, position, meta flags/wallet, or active run.
   * @param playerId - Browser player id
   * @param payload - Partial progression fields to persist
   * @returns Updated progression record
   */
  public async save(
    playerId: string,
    payload: SaveWanderersProgressionPayload,
  ): Promise<WanderersProgressionRecord> {
    const existing = await this.ensureRow(playerId);
    const nextZone =
      payload.currentZone !== undefined
        ? normalizeZone(payload.currentZone)
        : normalizeZone(existing.currentZone);
    const nextX = clampCoord(payload.playerX, existing.playerX);
    const nextY = clampCoord(payload.playerY, existing.playerY);
    const mergedFlags = {
      ...readMetaFlags(existing.metaFlags),
      ...(payload.metaFlags ? readMetaFlags(payload.metaFlags) : {}),
    };
    const mergedWallet = {
      ...readMetaWallet(existing.metaWallet),
      ...(payload.metaWallet ? readMetaWallet(payload.metaWallet) : {}),
    };

    let nextSnapshot: Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput;
    if (nextZone === "home") {
      nextSnapshot = Prisma.DbNull;
    } else if (payload.activeRunSnapshot !== undefined) {
      nextSnapshot =
        payload.activeRunSnapshot === null
          ? Prisma.DbNull
          : (payload.activeRunSnapshot as unknown as Prisma.InputJsonValue);
    } else if (existing.activeRunSnapshot !== null) {
      nextSnapshot =
        existing.activeRunSnapshot as unknown as Prisma.InputJsonValue;
    } else {
      nextSnapshot = Prisma.DbNull;
    }

    const updated = await this.prisma.client.wanderersProgression.update({
      data: {
        activeRunSnapshot: nextSnapshot,
        currentZone: nextZone,
        metaFlags: mergedFlags as Prisma.InputJsonValue,
        metaWallet: mergedWallet as Prisma.InputJsonValue,
        playerX: nextX,
        playerY: nextY,
        schemaVersion: WANDERERS_PROGRESSION_SCHEMA_VERSION,
      },
      where: { playerId },
    });
    return toProgressionRecord(updated);
  }

  /**
   * Transitions the player from Haven Town into the Wilds action zone and
   * increments their lifetime `runsStarted` counter.
   * @param playerId - Browser player id
   * @param payload - Optional spawn point, meta flags, and initial run snapshot
   * @returns Updated progression record positioned in `"wilds"`
   */
  public async enterWilds(
    playerId: string,
    payload: EnterWildsPayload = {},
  ): Promise<WanderersProgressionRecord> {
    const existing = await this.ensureRow(playerId);
    const mergedFlags = {
      ...readMetaFlags(existing.metaFlags),
      ...(payload.metaFlags ? readMetaFlags(payload.metaFlags) : {}),
    };
    const spawnX = clampCoord(payload.spawnX, DEFAULT_WILDS_X);
    const spawnY = clampCoord(payload.spawnY, DEFAULT_WILDS_Y);
    const nextSnapshot =
      payload.activeRunSnapshot != null
        ? (payload.activeRunSnapshot as unknown as Prisma.InputJsonValue)
        : Prisma.DbNull;

    const updated = await this.prisma.client.wanderersProgression.update({
      data: {
        activeRunSnapshot: nextSnapshot,
        currentZone: "wilds",
        metaFlags: mergedFlags as Prisma.InputJsonValue,
        playerX: spawnX,
        playerY: spawnY,
        runsStarted: existing.runsStarted + 1,
        schemaVersion: WANDERERS_PROGRESSION_SCHEMA_VERSION,
      },
      where: { playerId },
    });
    return toProgressionRecord(updated);
  }

  /**
   * Returns the player to Haven Town (`"home"`), clearing any active run
   * snapshot (resetting run abilities/items to zero) while recording lifetime
   * meta stats and preserving meta flags/wallet.
   * @param playerId - Browser player id
   * @param payload - Optional run summary stats and meta updates
   * @returns Updated progression record positioned in `"home"`
   */
  public async returnHome(
    playerId: string,
    payload: ReturnHomePayload = {},
  ): Promise<WanderersProgressionRecord> {
    const existing = await this.ensureRow(playerId);
    const mergedFlags = {
      ...readMetaFlags(existing.metaFlags),
      ...(payload.metaFlags ? readMetaFlags(payload.metaFlags) : {}),
    };
    const mergedWallet = {
      ...readMetaWallet(existing.metaWallet),
      ...(payload.metaWallet ? readMetaWallet(payload.metaWallet) : {}),
    };
    const enemiesDelta = clampCount(payload.enemiesDefeated);
    const bossesDelta = clampCount(payload.bossesDefeated);
    const levelReached = Math.max(
      1,
      clampCount(payload.levelReached) || existing.highestLevelReached,
    );

    const updated = await this.prisma.client.wanderersProgression.update({
      data: {
        activeRunSnapshot: Prisma.DbNull,
        currentZone: "home",
        highestLevelReached: Math.max(
          existing.highestLevelReached,
          levelReached,
        ),
        metaFlags: mergedFlags as Prisma.InputJsonValue,
        metaWallet: mergedWallet as Prisma.InputJsonValue,
        playerX: clampCoord(payload.homeSpawnX, DEFAULT_HOME_X),
        playerY: clampCoord(payload.homeSpawnY, DEFAULT_HOME_Y),
        runsCompleted: existing.runsCompleted + (payload.completed ? 1 : 0),
        schemaVersion: WANDERERS_PROGRESSION_SCHEMA_VERSION,
        totalBossesDefeated: existing.totalBossesDefeated + bossesDelta,
        totalEnemiesDefeated: existing.totalEnemiesDefeated + enemiesDelta,
      },
      where: { playerId },
    });
    return toProgressionRecord(updated);
  }

  /**
   * Resets all Wanderers progression for this player back to a brand-new start
   * in Haven Town.
   * @param playerId - Browser player id
   * @returns Freshly reset progression record
   */
  public async reset(playerId: string): Promise<WanderersProgressionRecord> {
    await this.ensureRow(playerId);
    const updated = await this.prisma.client.wanderersProgression.update({
      data: {
        activeRunSnapshot: Prisma.DbNull,
        currentZone: "home",
        highestLevelReached: 1,
        metaFlags: {} as Prisma.InputJsonValue,
        metaWallet: {} as Prisma.InputJsonValue,
        playerX: DEFAULT_HOME_X,
        playerY: DEFAULT_HOME_Y,
        runsCompleted: 0,
        runsStarted: 0,
        schemaVersion: WANDERERS_PROGRESSION_SCHEMA_VERSION,
        totalBossesDefeated: 0,
        totalEnemiesDefeated: 0,
      },
      where: { playerId },
    });
    return toProgressionRecord(updated);
  }

  /**
   * Guarantees both the `Player` row and its `WanderersProgression` row exist.
   * @param playerId - Browser player id
   * @returns Existing or newly created `WanderersProgression` row
   */
  private async ensureRow(playerId: string): Promise<WanderersProgression> {
    const existing = await this.prisma.client.wanderersProgression.findUnique({
      where: { playerId },
    });
    if (existing) {
      return existing;
    }

    return this.prisma.client.$transaction(async (tx) => {
      await tx.player.upsert({
        create: { id: playerId },
        update: {},
        where: { id: playerId },
      });
      return tx.wanderersProgression.upsert({
        create: {
          currentZone: "home",
          highestLevelReached: 1,
          metaFlags: {} as Prisma.InputJsonValue,
          metaWallet: {} as Prisma.InputJsonValue,
          playerId,
          playerX: DEFAULT_HOME_X,
          playerY: DEFAULT_HOME_Y,
          schemaVersion: WANDERERS_PROGRESSION_SCHEMA_VERSION,
        },
        update: {},
        where: { playerId },
      });
    });
  }
}
