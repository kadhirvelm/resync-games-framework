-- CreateTable
CREATE TABLE "SourceAsset" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "ownerId" TEXT NOT NULL,
    "accessScope" TEXT NOT NULL DEFAULT 'private',
    "origin" TEXT NOT NULL,
    "originalFilename" TEXT NOT NULL,
    "originalStorageKey" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "hasAlpha" BOOLEAN NOT NULL DEFAULT false,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "title" TEXT NOT NULL,
    "notes" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "metadata" JSONB,
    "idempotencyKey" TEXT,

    CONSTRAINT "SourceAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssetRendition" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "sourceAssetId" TEXT NOT NULL,
    "sourceRevision" INTEGER NOT NULL DEFAULT 1,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "purpose" TEXT NOT NULL,
    "transformSettings" JSONB NOT NULL,
    "outputHash" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "publicUrl" TEXT NOT NULL,
    "attribution" TEXT,
    "provenance" JSONB,
    "idempotencyKey" TEXT,

    CONSTRAINT "AssetRendition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WanderersContentDefinition" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "ownerId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "compatibilityVersion" INTEGER NOT NULL DEFAULT 1,
    "sourceAssetIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "renditionIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "visualSet" JSONB NOT NULL,
    "mechanics" JSONB NOT NULL,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdBy" TEXT,
    "approvedBy" TEXT,
    "notes" TEXT,
    "idempotencyKey" TEXT,

    CONSTRAINT "WanderersContentDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WanderersContentRevision" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "contentId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "compatibilityVersion" INTEGER NOT NULL DEFAULT 1,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "sourceAssetIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "renditionIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "visualSet" JSONB NOT NULL,
    "mechanics" JSONB NOT NULL,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdBy" TEXT,
    "approvedBy" TEXT,
    "notes" TEXT,
    "snapshot" JSONB NOT NULL,
    "idempotencyKey" TEXT,

    CONSTRAINT "WanderersContentRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WanderersContentPlacement" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "ownerId" TEXT NOT NULL,
    "contentId" TEXT NOT NULL,
    "contentRevision" INTEGER NOT NULL,
    "regionId" TEXT NOT NULL,
    "positionX" DOUBLE PRECISION NOT NULL,
    "positionY" DOUBLE PRECISION NOT NULL,
    "rotationDeg" DOUBLE PRECISION,
    "scale" DOUBLE PRECISION,
    "layerOverride" TEXT,
    "spawnWeight" DOUBLE PRECISION,
    "maxCount" INTEGER,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "compatibilityVersion" INTEGER NOT NULL DEFAULT 1,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "idempotencyKey" TEXT,

    CONSTRAINT "WanderersContentPlacement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WanderersContentRelease" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "ownerId" TEXT NOT NULL,
    "scope" TEXT NOT NULL DEFAULT 'player',
    "releaseVersion" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "compatibilityVersion" INTEGER NOT NULL DEFAULT 1,
    "manifestHash" TEXT NOT NULL,
    "previousReleaseId" TEXT,
    "publishedBy" TEXT,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rolledBackAt" TIMESTAMP(3),
    "sourceAssetIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "renditionIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "resolvedContents" JSONB NOT NULL,
    "idempotencyKey" TEXT,

    CONSTRAINT "WanderersContentRelease_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SourceAsset_ownerId_createdAt_idx" ON "SourceAsset"("ownerId", "createdAt");

-- CreateIndex
CREATE INDEX "SourceAsset_accessScope_origin_idx" ON "SourceAsset"("accessScope", "origin");

-- CreateIndex
CREATE UNIQUE INDEX "SourceAsset_ownerId_contentHash_key" ON "SourceAsset"("ownerId", "contentHash");

-- CreateIndex
CREATE UNIQUE INDEX "SourceAsset_ownerId_idempotencyKey_key" ON "SourceAsset"("ownerId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "AssetRendition_sourceAssetId_createdAt_idx" ON "AssetRendition"("sourceAssetId", "createdAt");

-- CreateIndex
CREATE INDEX "AssetRendition_sourceAssetId_outputHash_idx" ON "AssetRendition"("sourceAssetId", "outputHash");

-- CreateIndex
CREATE UNIQUE INDEX "AssetRendition_sourceAssetId_idempotencyKey_key" ON "AssetRendition"("sourceAssetId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "WanderersContentDefinition_ownerId_status_updatedAt_idx" ON "WanderersContentDefinition"("ownerId", "status", "updatedAt");

-- CreateIndex
CREATE INDEX "WanderersContentDefinition_ownerId_role_idx" ON "WanderersContentDefinition"("ownerId", "role");

-- CreateIndex
CREATE UNIQUE INDEX "WanderersContentDefinition_ownerId_idempotencyKey_key" ON "WanderersContentDefinition"("ownerId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "WanderersContentRevision_ownerId_contentId_revision_idx" ON "WanderersContentRevision"("ownerId", "contentId", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "WanderersContentRevision_contentId_revision_key" ON "WanderersContentRevision"("contentId", "revision");

-- CreateIndex
CREATE INDEX "WanderersContentPlacement_ownerId_regionId_idx" ON "WanderersContentPlacement"("ownerId", "regionId");

-- CreateIndex
CREATE INDEX "WanderersContentPlacement_ownerId_contentId_contentRevision_idx" ON "WanderersContentPlacement"("ownerId", "contentId", "contentRevision");

-- CreateIndex
CREATE UNIQUE INDEX "WanderersContentPlacement_ownerId_idempotencyKey_key" ON "WanderersContentPlacement"("ownerId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "WanderersContentRelease_ownerId_scope_status_publishedAt_idx" ON "WanderersContentRelease"("ownerId", "scope", "status", "publishedAt");

-- CreateIndex
CREATE UNIQUE INDEX "WanderersContentRelease_ownerId_scope_releaseVersion_key" ON "WanderersContentRelease"("ownerId", "scope", "releaseVersion");

-- CreateIndex
CREATE UNIQUE INDEX "WanderersContentRelease_ownerId_idempotencyKey_key" ON "WanderersContentRelease"("ownerId", "idempotencyKey");

-- AddForeignKey
ALTER TABLE "AssetRendition" ADD CONSTRAINT "AssetRendition_sourceAssetId_fkey" FOREIGN KEY ("sourceAssetId") REFERENCES "SourceAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WanderersContentRevision" ADD CONSTRAINT "WanderersContentRevision_contentId_fkey" FOREIGN KEY ("contentId") REFERENCES "WanderersContentDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE;
