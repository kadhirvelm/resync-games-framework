import { randomUUID } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import { dirname } from "node:path";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  ASSET_RENDITION_PURPOSES,
  type AssetRenditionPurpose,
  type AssetRenditionRecord,
  assertNoForbiddenPayload,
  type CreateAssetRenditionPayload,
  type DeleteSourceAssetPayload,
  type DeleteSourceAssetResponse,
  type GetSourceAssetPayload,
  type GetSourceAssetResponse,
  type IngestSourceAssetPayload,
  type ListSourceAssetsPayload,
  type ListSourceAssetsResponse,
  type RenditionProvenance,
  type RenditionTransformSettings,
  SOURCE_ASSET_ACCESS_SCOPES,
  SOURCE_ASSET_ORIGINS,
  type SourceAssetAccessScope,
  type SourceAssetMimeType,
  type SourceAssetOrigin,
  type SourceAssetRecord,
} from "@resync-game-framework/api";
import type {
  AssetRendition,
  Prisma,
  SourceAsset,
} from "@resync-game-framework/database";
import { PrismaService } from "src/database/prisma.service";
import {
  getPrivateAssetsRootPath,
  resolveSafeStoragePath,
} from "src/library/privateAssetsRoot";
import {
  buildPublicAssetUrlPath,
  getPublicAssetsRootPath,
} from "src/library/publicAssetsRoot";
import {
  decodeBase64Image,
  renderDerivedRendition,
  sanitizeFilename,
  sha256Hex,
  validateAndInspectImage,
  writeFileAtomically,
} from "./imageProcessing";

const PIPELINE_VERSION = "1.0.0";
const DEFAULT_LIST_LIMIT = 100;
const MAX_LIST_LIMIT = 250;

/**
 * Canonical JSON serialization with sorted object keys so idempotency and
 * transform comparisons are deterministic regardless of property order.
 * @param value - JSON-compatible value
 * @returns Deterministic JSON string
 */
export function stableJsonStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableJsonStringify(item)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, entryValue]) => entryValue !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries
    .map(
      ([key, entryValue]) =>
        `${JSON.stringify(key)}:${stableJsonStringify(entryValue)}`,
    )
    .join(",")}}`;
}

/**
 * Maps a persisted `SourceAsset` database row into the public API record.
 * Never exposes `originalStorageKey` outside the backend; `storageKey` is
 * the relative safe asset identifier path.
 * @param row - Database row
 * @returns API `SourceAssetRecord`
 */
export function toSourceAssetRecord(row: SourceAsset): SourceAssetRecord {
  const metadata =
    row.metadata &&
    typeof row.metadata === "object" &&
    !Array.isArray(row.metadata)
      ? (row.metadata as Record<string, boolean | number | string>)
      : undefined;

  return {
    accessScope: row.accessScope as SourceAssetAccessScope,
    byteSize: row.byteSize,
    createdAt: row.createdAt.toISOString(),
    createdBy: row.ownerId,
    height: row.height,
    id: row.id,
    metadata,
    mimeType: row.mimeType as SourceAssetMimeType,
    origin: row.origin as SourceAssetOrigin,
    originalFilename: row.originalFilename,
    revision: row.revision,
    sha256: row.contentHash,
    storageKey: row.originalStorageKey,
    tags: row.tags,
    updatedAt: row.updatedAt.toISOString(),
    width: row.width,
  };
}

/**
 * Maps a persisted `AssetRendition` database row into the public API record.
 * @param row - Database row
 * @returns API `AssetRenditionRecord`
 */
export function toAssetRenditionRecord(
  row: AssetRendition,
): AssetRenditionRecord {
  const provenance = (row.provenance ?? {
    createdAt: row.createdAt.toISOString(),
    pipelineVersion: PIPELINE_VERSION,
    sourceAssetId: row.sourceAssetId,
    sourceSha256: "",
  }) as unknown as RenditionProvenance;

  const transforms = (row.transformSettings ??
    {}) as unknown as RenditionTransformSettings;

  return {
    byteSize: row.byteSize,
    createdAt: row.createdAt.toISOString(),
    height: row.height,
    id: row.id,
    mimeType: row.mimeType as SourceAssetMimeType,
    provenance,
    publicUrl: row.publicUrl,
    purpose: row.purpose as AssetRenditionPurpose,
    revision: row.revision,
    sha256: row.outputHash,
    sourceAssetId: row.sourceAssetId,
    storageKey: row.storageKey,
    transforms,
    width: row.width,
  };
}

/**
 * Manages immutable private original source images and their public
 * content-addressed PNG renditions. Every operation enforces owner scoping
 * and blocks deletion when an asset or rendition is still referenced.
 */
@Injectable()
export class SourceAssetsService {
  public constructor(private readonly prisma: PrismaService) {}

  /**
   * Decodes, validates, deduplicates, and stores a source image in the private
   * assets root, then immediately publishes a metadata-stripped
   * `"original-normalized"` PNG rendition under `/static/source-renditions/...`.
   * @param ownerId - Requesting browser player id
   * @param payload - Ingest payload containing raw base64 image bytes and metadata
   * @returns Persisted `SourceAssetRecord`
   */
  public async ingest(
    ownerId: string,
    payload: IngestSourceAssetPayload,
  ): Promise<SourceAssetRecord> {
    if (!payload || typeof payload !== "object") {
      throw new BadRequestException("Ingest payload must be an object.");
    }
    const safety = assertNoForbiddenPayload({
      metadata: payload.metadata,
      originalFilename: payload.originalFilename,
      tags: payload.tags,
    });
    if (!safety.valid) {
      throw new BadRequestException({
        issues: safety.issues,
        message: "Ingest payload contains forbidden content.",
      });
    }

    const accessScope = requireEnumValue(
      payload.accessScope,
      SOURCE_ASSET_ACCESS_SCOPES,
      "accessScope",
    );
    const origin = requireEnumValue(
      payload.origin,
      SOURCE_ASSET_ORIGINS,
      "origin",
    );
    if (
      typeof payload.originalFilename !== "string" ||
      payload.originalFilename.trim().length === 0
    ) {
      throw new BadRequestException(
        "originalFilename must be a non-empty string.",
      );
    }
    const originalFilename = sanitizeFilename(payload.originalFilename);
    const tags = normalizeTags(payload.tags);
    const idempotencyKey = normalizeOptionalString(payload.idempotencyKey);
    const metadata = normalizeMetadata(payload.metadata);

    const rawBytes = decodeBase64Image(payload.contentBase64);
    const contentHash = sha256Hex(rawBytes);

    if (idempotencyKey) {
      const existingByKey = await this.prisma.client.sourceAsset.findUnique({
        where: { ownerId_idempotencyKey: { idempotencyKey, ownerId } },
      });
      if (existingByKey) {
        if (existingByKey.contentHash !== contentHash) {
          throw new ConflictException({
            code: "IDEMPOTENCY_CONFLICT",
            message:
              "Idempotency key was already used with a different image payload.",
          });
        }
        return toSourceAssetRecord(existingByKey);
      }
    }

    const existingByHash = await this.prisma.client.sourceAsset.findUnique({
      where: { ownerId_contentHash: { contentHash, ownerId } },
    });
    if (existingByHash) {
      return toSourceAssetRecord(existingByHash);
    }

    const inspected = await validateAndInspectImage(rawBytes);
    const assetId = randomUUID();
    const originalStorageKey = `source-originals/${assetId}/${inspected.contentHash}.${inspected.extension}`;
    const renditionStorageKey = `source-renditions/${assetId}/${inspected.normalizedPngHash}.png`;
    const publicUrl = buildPublicAssetUrlPath(renditionStorageKey);

    const privatePath = resolveSafeStoragePath(
      getPrivateAssetsRootPath(),
      originalStorageKey,
    );
    const publicPath = resolveSafeStoragePath(
      getPublicAssetsRootPath(),
      renditionStorageKey,
    );

    await writeFileAtomically(privatePath, rawBytes);
    try {
      await writeFileAtomically(publicPath, inspected.normalizedPngBuffer);
    } catch (error) {
      await rm(dirname(privatePath), { force: true, recursive: true });
      throw error;
    }

    const createdAtIso = new Date().toISOString();
    const provenance: RenditionProvenance = {
      createdAt: createdAtIso,
      createdBy: ownerId,
      pipelineVersion: PIPELINE_VERSION,
      sourceAssetId: assetId,
      sourceSha256: inspected.contentHash,
      toolName: "sharp-ingest-normalizer",
    };

    try {
      const created = await this.prisma.client.$transaction(async (tx) => {
        const asset = await tx.sourceAsset.create({
          data: {
            accessScope,
            byteSize: inspected.byteSize,
            contentHash: inspected.contentHash,
            hasAlpha: inspected.hasAlpha,
            height: inspected.height,
            id: assetId,
            idempotencyKey,
            metadata: metadata as Prisma.InputJsonValue | undefined,
            mimeType: inspected.mimeType,
            origin,
            originalFilename,
            originalStorageKey,
            ownerId,
            revision: 1,
            tags,
            title: originalFilename,
            width: inspected.width,
          },
        });
        await tx.assetRendition.create({
          data: {
            byteSize: inspected.normalizedPngBuffer.length,
            height: inspected.normalizedHeight,
            mimeType: "image/png",
            outputHash: inspected.normalizedPngHash,
            provenance: provenance as unknown as Prisma.InputJsonValue,
            publicUrl,
            purpose: "original-normalized",
            revision: 1,
            sourceAssetId: asset.id,
            sourceRevision: asset.revision,
            storageKey: renditionStorageKey,
            transformSettings: {} as Prisma.InputJsonValue,
            width: inspected.normalizedWidth,
          },
        });
        return asset;
      });
      return toSourceAssetRecord(created);
    } catch (error) {
      await rm(dirname(privatePath), { force: true, recursive: true });
      await rm(dirname(publicPath), { force: true, recursive: true });

      if (isUniqueViolation(error)) {
        if (idempotencyKey) {
          const retryByKey = await this.prisma.client.sourceAsset.findUnique({
            where: { ownerId_idempotencyKey: { idempotencyKey, ownerId } },
          });
          if (retryByKey) {
            if (retryByKey.contentHash !== contentHash) {
              throw new ConflictException({
                code: "IDEMPOTENCY_CONFLICT",
                message:
                  "Idempotency key was already used with a different image payload.",
              });
            }
            return toSourceAssetRecord(retryByKey);
          }
        }
        const retryByHash = await this.prisma.client.sourceAsset.findUnique({
          where: { ownerId_contentHash: { contentHash, ownerId } },
        });
        if (retryByHash) {
          return toSourceAssetRecord(retryByHash);
        }
      }
      throw error;
    }
  }

  /**
   * Lists source assets visible to the requesting owner together with their renditions.
   * Private assets belonging to other owners are never returned.
   * @param ownerId - Requesting browser player id
   * @param payload - Optional filter criteria
   * @returns Matching assets and associated renditions
   */
  public async list(
    ownerId: string,
    payload: ListSourceAssetsPayload = {},
  ): Promise<ListSourceAssetsResponse> {
    const limit = clampLimit(payload.limit);
    const where: Prisma.SourceAssetWhereInput = {};

    if (payload.accessScope !== undefined) {
      const scope = requireEnumValue(
        payload.accessScope,
        SOURCE_ASSET_ACCESS_SCOPES,
        "accessScope",
      );
      where.accessScope = scope;
      if (scope === "private") {
        where.ownerId = ownerId;
      } else {
        where.OR = [{ ownerId }, { accessScope: "public-release" }];
      }
    } else {
      where.OR = [{ ownerId }, { accessScope: "public-release" }];
    }

    if (payload.origin !== undefined) {
      where.origin = requireEnumValue(
        payload.origin,
        SOURCE_ASSET_ORIGINS,
        "origin",
      );
    }

    if (payload.tags && payload.tags.length > 0) {
      where.tags = { hasEvery: normalizeTags(payload.tags) };
    }

    const query = payload.query?.trim();
    if (query) {
      where.AND = [
        {
          OR: [
            { title: { contains: query, mode: "insensitive" } },
            { originalFilename: { contains: query, mode: "insensitive" } },
            { tags: { has: query } },
          ],
        },
      ];
    }

    const assets = await this.prisma.client.sourceAsset.findMany({
      include: { renditions: { orderBy: { createdAt: "asc" } } },
      orderBy: { createdAt: "desc" },
      take: limit,
      where,
    });

    return {
      assets: assets.map(toSourceAssetRecord),
      renditions: assets.flatMap((asset) =>
        asset.renditions.map(toAssetRenditionRecord),
      ),
    };
  }

  /**
   * Fetches one source asset and its renditions. Cross-owner access to private
   * assets is rejected with `403 Forbidden`.
   * @param ownerId - Requesting browser player id
   * @param payload - Asset lookup payload
   * @returns Asset metadata and all derived renditions
   */
  public async get(
    ownerId: string,
    payload: GetSourceAssetPayload,
  ): Promise<GetSourceAssetResponse> {
    const id = requireNonEmptyString(payload?.id, "id");
    const asset = await this.prisma.client.sourceAsset.findUnique({
      include: { renditions: { orderBy: { createdAt: "asc" } } },
      where: { id },
    });
    if (!asset) {
      throw new NotFoundException(`Source asset "${id}" was not found.`);
    }
    if (asset.ownerId !== ownerId && asset.accessScope === "private") {
      throw new ForbiddenException(
        "You do not have permission to access this private source asset.",
      );
    }
    return {
      asset: toSourceAssetRecord(asset),
      renditions: asset.renditions.map(toAssetRenditionRecord),
    };
  }

  /**
   * Reads the private original bytes for an owner-scoped download endpoint.
   * Cross-owner reads are always denied regardless of `accessScope`.
   * @param ownerId - Requesting browser player id
   * @param assetId - Source asset id
   * @returns Original image buffer, MIME type, and sanitized filename
   */
  public async getOriginal(
    ownerId: string,
    assetId: string,
  ): Promise<{
    buffer: Buffer;
    mimeType: SourceAssetMimeType;
    originalFilename: string;
  }> {
    const id = requireNonEmptyString(assetId, "id");
    const asset = await this.prisma.client.sourceAsset.findUnique({
      where: { id },
    });
    if (!asset) {
      throw new NotFoundException(`Source asset "${id}" was not found.`);
    }
    if (asset.ownerId !== ownerId) {
      throw new ForbiddenException(
        "You do not have permission to read the original file for this source asset.",
      );
    }
    const privatePath = resolveSafeStoragePath(
      getPrivateAssetsRootPath(),
      asset.originalStorageKey,
    );
    const buffer = await readFile(privatePath);
    return {
      buffer,
      mimeType: asset.mimeType as SourceAssetMimeType,
      originalFilename: sanitizeFilename(asset.originalFilename),
    };
  }

  /**
   * Derives a non-destructive, content-addressed PNG rendition from the private
   * original image and publishes it under `/static/source-renditions/<assetId>/<outputHash>.png`.
   * @param ownerId - Requesting browser player id
   * @param payload - Source asset reference, purpose, and transform settings
   * @returns Persisted `AssetRenditionRecord`
   */
  public async createRendition(
    ownerId: string,
    payload: CreateAssetRenditionPayload,
  ): Promise<AssetRenditionRecord> {
    if (!payload || typeof payload !== "object") {
      throw new BadRequestException("Rendition payload must be an object.");
    }
    const sourceAssetId = requireNonEmptyString(
      payload.sourceAssetId,
      "sourceAssetId",
    );
    const purpose = requireEnumValue(
      payload.purpose,
      ASSET_RENDITION_PURPOSES,
      "purpose",
    );
    const safety = assertNoForbiddenPayload(payload.transforms);
    if (!safety.valid) {
      throw new BadRequestException({
        issues: safety.issues,
        message: "Transform settings contain forbidden payload content.",
      });
    }
    const idempotencyKey = normalizeOptionalString(payload.idempotencyKey);

    const sourceAsset = await this.prisma.client.sourceAsset.findUnique({
      where: { id: sourceAssetId },
    });
    if (!sourceAsset) {
      throw new NotFoundException(
        `Source asset "${sourceAssetId}" was not found.`,
      );
    }
    if (sourceAsset.ownerId !== ownerId) {
      throw new ForbiddenException(
        "You do not have permission to create renditions for this source asset.",
      );
    }
    if (
      payload.expectedRevision !== undefined &&
      payload.expectedRevision !== sourceAsset.revision
    ) {
      throw new ConflictException({
        code: "REVISION_CONFLICT",
        message: `REVISION_CONFLICT: Expected revision ${payload.expectedRevision}, found ${sourceAsset.revision}.`,
      });
    }

    const requestSignature = stableJsonStringify({
      purpose,
      transforms: payload.transforms,
    });

    if (idempotencyKey) {
      const existingByKey = await this.prisma.client.assetRendition.findUnique({
        where: {
          sourceAssetId_idempotencyKey: { idempotencyKey, sourceAssetId },
        },
      });
      if (existingByKey) {
        const existingSignature = stableJsonStringify({
          purpose: existingByKey.purpose,
          transforms: existingByKey.transformSettings,
        });
        if (existingSignature !== requestSignature) {
          throw new ConflictException({
            code: "IDEMPOTENCY_CONFLICT",
            message:
              "Idempotency key was already used with different rendition parameters.",
          });
        }
        return toAssetRenditionRecord(existingByKey);
      }
    }

    const privatePath = resolveSafeStoragePath(
      getPrivateAssetsRootPath(),
      sourceAsset.originalStorageKey,
    );
    const originalBuffer = await readFile(privatePath);
    const rendered = await renderDerivedRendition(
      originalBuffer,
      payload.transforms,
    );

    const storageKey = `source-renditions/${sourceAssetId}/${rendered.outputHash}.png`;
    const publicUrl = buildPublicAssetUrlPath(storageKey);
    const publicPath = resolveSafeStoragePath(
      getPublicAssetsRootPath(),
      storageKey,
    );
    await writeFileAtomically(publicPath, rendered.buffer);

    const createdAtIso = new Date().toISOString();
    const provenance: RenditionProvenance = {
      createdAt: createdAtIso,
      createdBy: ownerId,
      pipelineVersion: PIPELINE_VERSION,
      sourceAssetId,
      sourceSha256: sourceAsset.contentHash,
      toolName: "sharp-rendition-pipeline",
    };

    try {
      const created = await this.prisma.client.assetRendition.create({
        data: {
          byteSize: rendered.byteSize,
          height: rendered.height,
          idempotencyKey,
          mimeType: rendered.mimeType,
          outputHash: rendered.outputHash,
          provenance: provenance as unknown as Prisma.InputJsonValue,
          publicUrl,
          purpose,
          revision: 1,
          sourceAssetId,
          sourceRevision: sourceAsset.revision,
          storageKey,
          transformSettings:
            payload.transforms as unknown as Prisma.InputJsonValue,
          width: rendered.width,
        },
      });
      return toAssetRenditionRecord(created);
    } catch (error) {
      if (isUniqueViolation(error) && idempotencyKey) {
        const retryByKey = await this.prisma.client.assetRendition.findUnique({
          where: {
            sourceAssetId_idempotencyKey: { idempotencyKey, sourceAssetId },
          },
        });
        if (retryByKey) {
          return toAssetRenditionRecord(retryByKey);
        }
      }
      throw error;
    }
  }

  /**
   * Deletes an owner's source asset and cleans up its private original and
   * public rendition files, refusing deletion with `409 ASSET_REFERENCED`
   * when any content definition or release still references it.
   * @param ownerId - Requesting browser player id
   * @param payload - Delete request payload
   * @returns Deletion confirmation
   */
  public async delete(
    ownerId: string,
    payload: DeleteSourceAssetPayload,
  ): Promise<DeleteSourceAssetResponse> {
    const id = requireNonEmptyString(payload?.id, "id");
    const asset = await this.prisma.client.sourceAsset.findUnique({
      include: { renditions: true },
      where: { id },
    });
    if (!asset) {
      throw new NotFoundException(`Source asset "${id}" was not found.`);
    }
    if (asset.ownerId !== ownerId) {
      throw new ForbiddenException(
        "You do not have permission to delete this source asset.",
      );
    }
    if (
      payload.expectedRevision !== undefined &&
      payload.expectedRevision !== asset.revision
    ) {
      throw new ConflictException({
        code: "REVISION_CONFLICT",
        message: `REVISION_CONFLICT: Expected revision ${payload.expectedRevision}, found ${asset.revision}.`,
      });
    }

    const renditionIds = asset.renditions.map((rendition) => rendition.id);
    const definitionRef =
      await this.prisma.client.wanderersContentDefinition.findFirst({
        select: { id: true },
        where: {
          OR: [
            { sourceAssetIds: { has: asset.id } },
            ...(renditionIds.length > 0
              ? [{ renditionIds: { hasSome: renditionIds } }]
              : []),
          ],
        },
      });
    if (definitionRef) {
      throw new ConflictException({
        code: "ASSET_REFERENCED",
        message: `ASSET_REFERENCED: Source asset "${asset.id}" is referenced by content definition "${definitionRef.id}".`,
      });
    }

    const releaseRef =
      await this.prisma.client.wanderersContentRelease.findFirst({
        select: { id: true },
        where: {
          OR: [
            { sourceAssetIds: { has: asset.id } },
            ...(renditionIds.length > 0
              ? [{ renditionIds: { hasSome: renditionIds } }]
              : []),
          ],
        },
      });
    if (releaseRef) {
      throw new ConflictException({
        code: "ASSET_REFERENCED",
        message: `ASSET_REFERENCED: Source asset "${asset.id}" is referenced by release "${releaseRef.id}".`,
      });
    }

    await this.prisma.client.sourceAsset.delete({ where: { id: asset.id } });

    const privatePath = resolveSafeStoragePath(
      getPrivateAssetsRootPath(),
      asset.originalStorageKey,
    );
    await rm(dirname(privatePath), { force: true, recursive: true });
    await rm(
      resolveSafeStoragePath(
        getPublicAssetsRootPath(),
        `source-renditions/${asset.id}`,
      ),
      { force: true, recursive: true },
    );

    return { deleted: true, id: asset.id };
  }
}

function requireNonEmptyString(value: unknown, fieldName: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new BadRequestException(`${fieldName} must be a non-empty string.`);
  }
  return value.trim();
}

function normalizeOptionalString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function requireEnumValue<T extends readonly string[]>(
  value: unknown,
  allowed: T,
  fieldName: string,
): T[number] {
  if (typeof value !== "string" || !allowed.includes(value)) {
    throw new BadRequestException(
      `${fieldName} must be one of: ${allowed.join(", ")}.`,
    );
  }
  return value;
}

function normalizeTags(tags: unknown): string[] {
  if (tags === undefined) {
    return [];
  }
  if (!Array.isArray(tags)) {
    throw new BadRequestException("tags must be an array of strings.");
  }
  const unique = new Set<string>();
  for (const tag of tags) {
    if (typeof tag !== "string") {
      throw new BadRequestException("All tags must be strings.");
    }
    const trimmed = tag.trim();
    if (trimmed.length > 0) {
      unique.add(trimmed.slice(0, 64));
    }
  }
  return [...unique];
}

function normalizeMetadata(
  metadata: unknown,
): Record<string, boolean | number | string> | undefined {
  if (metadata === undefined) {
    return undefined;
  }
  if (
    typeof metadata !== "object" ||
    metadata === null ||
    Array.isArray(metadata)
  ) {
    throw new BadRequestException("metadata must be a plain object.");
  }
  const normalized: Record<string, boolean | number | string> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    ) {
      if (typeof value === "number" && !Number.isFinite(value)) {
        throw new BadRequestException(`metadata.${key} must be finite.`);
      }
      normalized[key] = value;
      continue;
    }
    throw new BadRequestException(
      `metadata.${key} must be a string, number, or boolean.`,
    );
  }
  return normalized;
}

function clampLimit(limit: unknown): number {
  if (limit === undefined) {
    return DEFAULT_LIST_LIMIT;
  }
  if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1) {
    throw new BadRequestException("limit must be a positive integer.");
  }
  return Math.min(limit, MAX_LIST_LIMIT);
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}
