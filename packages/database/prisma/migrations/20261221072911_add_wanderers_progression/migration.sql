-- CreateTable
CREATE TABLE "WanderersProgression" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "playerId" TEXT NOT NULL,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "currentZone" TEXT NOT NULL DEFAULT 'home',
    "playerX" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "playerY" DOUBLE PRECISION NOT NULL DEFAULT -2,
    "runsStarted" INTEGER NOT NULL DEFAULT 0,
    "runsCompleted" INTEGER NOT NULL DEFAULT 0,
    "totalEnemiesDefeated" INTEGER NOT NULL DEFAULT 0,
    "totalBossesDefeated" INTEGER NOT NULL DEFAULT 0,
    "highestLevelReached" INTEGER NOT NULL DEFAULT 1,
    "metaFlags" JSONB NOT NULL DEFAULT '{}',
    "metaWallet" JSONB NOT NULL DEFAULT '{}',
    "activeRunSnapshot" JSONB,

    CONSTRAINT "WanderersProgression_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WanderersProgression_playerId_key" ON "WanderersProgression"("playerId");

-- CreateIndex
CREATE INDEX "WanderersProgression_updatedAt_idx" ON "WanderersProgression"("updatedAt");

-- AddForeignKey
ALTER TABLE "WanderersProgression" ADD CONSTRAINT "WanderersProgression_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;
