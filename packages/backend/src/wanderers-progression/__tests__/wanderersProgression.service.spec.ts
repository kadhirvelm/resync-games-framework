import { describe, expect, test } from "bun:test";
import type { WanderersActiveRunSnapshot } from "@resync-game-framework/api";
import { Prisma } from "@resync-game-framework/database";
import type { PrismaService } from "src/database/prisma.service";
import { WanderersProgressionService } from "../wanderersProgression.service";

const PLAYER_ID = "33333333-3333-4333-8333-333333333333";

interface StoredRow {
  activeRunSnapshot: unknown;
  createdAt: Date;
  currentZone: string;
  highestLevelReached: number;
  id: string;
  metaFlags: Record<string, unknown>;
  metaWallet: Record<string, unknown>;
  playerId: string;
  playerX: number;
  playerY: number;
  runsCompleted: number;
  runsStarted: number;
  schemaVersion: number;
  totalBossesDefeated: number;
  totalEnemiesDefeated: number;
  updatedAt: Date;
}

/**
 * Builds an in-memory mock of `PrismaService` for `WanderersProgressionService`.
 */
function createMockPrisma() {
  const rows = new Map<string, StoredRow>();
  const players = new Set<string>();

  const txClient = {
    player: {
      upsert: async ({ where }: { where: { id: string } }) => {
        players.add(where.id);
        return { id: where.id };
      },
    },
    wanderersProgression: {
      findUnique: async ({ where }: { where: { playerId: string } }) => {
        return rows.get(where.playerId) ?? null;
      },
      update: async ({
        data,
        where,
      }: {
        data: Record<string, unknown>;
        where: { playerId: string };
      }) => {
        const existing = rows.get(where.playerId);
        if (!existing) throw new Error("Row not found");
        const next: StoredRow = {
          ...existing,
          ...data,
          activeRunSnapshot:
            data.activeRunSnapshot === Prisma.DbNull
              ? null
              : data.activeRunSnapshot !== undefined
                ? data.activeRunSnapshot
                : existing.activeRunSnapshot,
          updatedAt: new Date(Date.now()),
        };
        rows.set(where.playerId, next);
        return next;
      },
      upsert: async ({
        create,
        where,
      }: {
        create: Partial<StoredRow> & { playerId: string };
        where: { playerId: string };
      }) => {
        const existing = rows.get(where.playerId);
        if (existing) return existing;
        const created: StoredRow = {
          activeRunSnapshot: null,
          createdAt: new Date(0),
          currentZone: create.currentZone ?? "home",
          highestLevelReached: create.highestLevelReached ?? 1,
          id: "prog-1",
          metaFlags: (create.metaFlags as Record<string, unknown>) ?? {},
          metaWallet: (create.metaWallet as Record<string, unknown>) ?? {},
          playerId: create.playerId,
          playerX: create.playerX ?? 0,
          playerY: create.playerY ?? -2,
          runsCompleted: 0,
          runsStarted: 0,
          schemaVersion: create.schemaVersion ?? 1,
          totalBossesDefeated: 0,
          totalEnemiesDefeated: 0,
          updatedAt: new Date(0),
        };
        rows.set(where.playerId, created);
        return created;
      },
    },
  };

  const prisma = {
    client: {
      $transaction: async <T>(fn: (tx: typeof txClient) => Promise<T>) =>
        fn(txClient),
      ...txClient,
    },
  };

  return { players, prisma: prisma as unknown as PrismaService, rows };
}

function makeSampleRunSnapshot(): WanderersActiveRunSnapshot {
  return {
    affinityPath: "ember",
    allocatedStats: { attack: 2, defense: 0, health: 1, mana: 0, speed: 1 },
    collectedItemIds: ["ember-charm"],
    defeatedEnemyIds: ["e-1", "e-2"],
    discoveredLoreIds: ["lore-1"],
    health: 82,
    level: 3,
    mana: 45,
    pendingEvolutionChoice: false,
    pickedUpBoostSpawnIds: ["boost-1"],
    pickedUpItemSpawnIds: ["item-1"],
    position: { x: 6.5, y: -3.2 },
    runStats: {
      bossesDefeated: 0,
      enemiesDefeated: 2,
      itemsFound: 1,
      loreFound: 1,
    },
    runStatus: "playing",
    schemaVersion: 1,
    unlockedAbilities: ["ink-nova"],
    unspentStatPoints: 0,
    xp: 40,
  };
}

describe("WanderersProgressionService", () => {
  test("initializes new players in Haven Town (home) with zeroed counters", async () => {
    const { prisma, players } = createMockPrisma();
    const service = new WanderersProgressionService(prisma);

    const record = await service.get(PLAYER_ID);

    expect(players.has(PLAYER_ID)).toBe(true);
    expect(record.currentZone).toBe("home");
    expect(record.playerX).toBe(0);
    expect(record.playerY).toBe(-2);
    expect(record.runsStarted).toBe(0);
    expect(record.activeRunSnapshot).toBeNull();
    expect(record.metaFlags).toEqual({});
  });

  test("persists town flags, enters the wilds, checkpoints an active run, and clears run state on returnHome", async () => {
    const { prisma } = createMockPrisma();
    const service = new WanderersProgressionService(prisma);

    const afterMayor = await service.save(PLAYER_ID, {
      metaFlags: { met_mayor: true },
      playerX: 1.5,
      playerY: 0.5,
    });
    expect(afterMayor.currentZone).toBe("home");
    expect(afterMayor.metaFlags.met_mayor).toBe(true);

    const entered = await service.enterWilds(PLAYER_ID, {
      spawnX: 0,
      spawnY: 0,
    });
    expect(entered.currentZone).toBe("wilds");
    expect(entered.runsStarted).toBe(1);
    expect(entered.metaFlags.met_mayor).toBe(true);

    const snapshot = makeSampleRunSnapshot();
    const checkpointed = await service.save(PLAYER_ID, {
      activeRunSnapshot: snapshot,
      currentZone: "wilds",
      playerX: snapshot.position.x,
      playerY: snapshot.position.y,
    });
    expect(checkpointed.currentZone).toBe("wilds");
    expect(checkpointed.activeRunSnapshot?.level).toBe(3);
    expect(checkpointed.activeRunSnapshot?.unlockedAbilities).toEqual([
      "ink-nova",
    ]);

    const reloaded = await service.get(PLAYER_ID);
    expect(reloaded.currentZone).toBe("wilds");
    expect(reloaded.playerX).toBe(6.5);
    expect(reloaded.activeRunSnapshot?.defeatedEnemyIds).toEqual([
      "e-1",
      "e-2",
    ]);

    const returned = await service.returnHome(PLAYER_ID, {
      bossesDefeated: 1,
      completed: true,
      enemiesDefeated: 5,
      levelReached: 3,
    });
    expect(returned.currentZone).toBe("home");
    expect(returned.activeRunSnapshot).toBeNull();
    expect(returned.runsCompleted).toBe(1);
    expect(returned.totalEnemiesDefeated).toBe(5);
    expect(returned.totalBossesDefeated).toBe(1);
    expect(returned.highestLevelReached).toBe(3);
    expect(returned.metaFlags.met_mayor).toBe(true);
  });

  test("never leaks an activeRunSnapshot when saving in home zone", async () => {
    const { prisma } = createMockPrisma();
    const service = new WanderersProgressionService(prisma);

    const saved = await service.save(PLAYER_ID, {
      activeRunSnapshot: makeSampleRunSnapshot(),
      currentZone: "home",
    });

    expect(saved.currentZone).toBe("home");
    expect(saved.activeRunSnapshot).toBeNull();
  });

  test("reset clears all meta counters and returns player to Haven Town", async () => {
    const { prisma } = createMockPrisma();
    const service = new WanderersProgressionService(prisma);

    await service.enterWilds(PLAYER_ID, { metaFlags: { met_mayor: true } });
    await service.returnHome(PLAYER_ID, {
      completed: true,
      enemiesDefeated: 10,
      levelReached: 4,
    });

    const reset = await service.reset(PLAYER_ID);
    expect(reset.currentZone).toBe("home");
    expect(reset.runsStarted).toBe(0);
    expect(reset.runsCompleted).toBe(0);
    expect(reset.totalEnemiesDefeated).toBe(0);
    expect(reset.highestLevelReached).toBe(1);
    expect(reset.metaFlags).toEqual({});
    expect(reset.activeRunSnapshot).toBeNull();
  });
});
