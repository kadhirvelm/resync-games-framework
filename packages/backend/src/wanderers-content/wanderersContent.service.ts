import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  type ApproveWanderersContentPayload,
  type ArchiveWanderersContentPayload,
  type AssetRenditionRecord,
  assertNoForbiddenPayload,
  type ContentDefinitionRecord,
  type ContentLifecycleStatus,
  type ContentMechanicsPayload,
  type ContentPlacementRecord,
  type ContentReleaseManifest,
  type ContentReleaseSummary,
  type ContentRoleKind,
  type ContentValidationIssue,
  type ContentValidationResult,
  type DeleteContentPlacementPayload,
  type DeleteContentPlacementResponse,
  type GetContentReleasePayload,
  type GetWanderersContentPayload,
  type GetWanderersContentResponse,
  type ListContentReleasesPayload,
  type ListContentReleasesResponse,
  type ListWanderersContentPayload,
  type ListWanderersContentResponse,
  type PreviewResolveContentPayload,
  type PreviewResolveContentResponse,
  type PublishContentReleasePayload,
  type RollbackContentReleasePayload,
  type RollbackContentReleaseResponse,
  type SaveContentDraftPayload,
  type SaveContentPlacementPayload,
  type SourceAssetRecord,
  type ValidateWanderersContentPayload,
  type VisualSetDefinition,
  validateContentDefinition,
  validateContentPlacement,
  validateReleaseManifest,
  WANDERERS_CONTENT_COMPATIBILITY_VERSION,
  WANDERERS_CONTENT_SCHEMA_VERSION,
} from "@resync-game-framework/api";
import type {
  Prisma,
  WanderersContentDefinition,
  WanderersContentPlacement,
  WanderersContentRelease,
  WanderersContentRevision,
} from "@resync-game-framework/database";
import { PrismaService } from "src/database/prisma.service";
import { sha256Hex } from "src/source-assets/imageProcessing";
import {
  stableJsonStringify,
  toAssetRenditionRecord,
  toSourceAssetRecord,
} from "src/source-assets/sourceAssets.service";

const DEFAULT_SCOPE = "player";
const DEFAULT_LIST_LIMIT = 100;
const MAX_LIST_LIMIT = 250;

/**
 * Extracts all unique rendition IDs referenced inside a `VisualSetDefinition`.
 * @param visualSet - Visual set to inspect
 * @returns Deduplicated rendition IDs
 */
export function extractRenditionIds(visualSet: unknown): string[] {
  if (!visualSet || typeof visualSet !== "object") {
    return [];
  }
  const ids = new Set<string>();
  const record = visualSet as {
    fallbackIconRenditionId?: unknown;
    slots?: unknown;
  };
  if (
    typeof record.fallbackIconRenditionId === "string" &&
    record.fallbackIconRenditionId.trim().length > 0
  ) {
    ids.add(record.fallbackIconRenditionId.trim());
  }
  if (Array.isArray(record.slots)) {
    for (const slot of record.slots) {
      if (
        slot &&
        typeof slot === "object" &&
        typeof (slot as { renditionId?: unknown }).renditionId === "string"
      ) {
        const renditionId = (
          slot as { renditionId: string }
        ).renditionId.trim();
        if (renditionId.length > 0) {
          ids.add(renditionId);
        }
      }
    }
  }
  return [...ids].sort();
}

function toDefinitionRecord(
  row: WanderersContentDefinition | WanderersContentRevision,
): ContentDefinitionRecord {
  const id = "contentId" in row ? row.contentId : row.id;
  const updatedAt = "updatedAt" in row ? row.updatedAt : row.createdAt;
  return {
    approvedBy: row.approvedBy ?? undefined,
    compatibilityVersion: row.compatibilityVersion,
    createdAt: row.createdAt.toISOString(),
    createdBy: row.createdBy ?? undefined,
    description: row.description,
    id,
    mechanics: row.mechanics as unknown as ContentMechanicsPayload,
    name: row.name,
    revision: row.revision,
    role: row.role as ContentRoleKind,
    schemaVersion: row.schemaVersion,
    slug: row.slug,
    sourceAssetIds: row.sourceAssetIds,
    status: row.status as ContentLifecycleStatus,
    tags: row.tags,
    updatedAt: updatedAt.toISOString(),
    visualSet: row.visualSet as unknown as VisualSetDefinition,
  };
}

function toPlacementRecord(
  row: WanderersContentPlacement,
): ContentPlacementRecord {
  return {
    compatibilityVersion: row.compatibilityVersion,
    contentId: row.contentId,
    contentRevision: row.contentRevision,
    createdAt: row.createdAt.toISOString(),
    enabled: row.enabled,
    id: row.id,
    layerOverride:
      (row.layerOverride as ContentPlacementRecord["layerOverride"]) ??
      undefined,
    maxCount: row.maxCount ?? undefined,
    position: { x: row.positionX, y: row.positionY },
    regionId: row.regionId,
    revision: row.revision,
    rotationDeg: row.rotationDeg ?? undefined,
    scale: row.scale ?? undefined,
    schemaVersion: row.schemaVersion,
    spawnWeight: row.spawnWeight ?? undefined,
    tags: row.tags,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toReleaseSummary(row: WanderersContentRelease): ContentReleaseSummary {
  const manifest = row.resolvedContents as unknown as ContentReleaseManifest;
  return {
    checksum: row.manifestHash,
    compatibilityVersion: row.compatibilityVersion,
    definitionCount: Array.isArray(manifest?.definitions)
      ? manifest.definitions.length
      : 0,
    label: row.label,
    placementCount: Array.isArray(manifest?.placements)
      ? manifest.placements.length
      : 0,
    previousReleaseId: row.previousReleaseId,
    publishedAt: row.publishedAt.toISOString(),
    publishedBy: row.publishedBy ?? undefined,
    releaseId: row.id,
    releaseVersion: row.releaseVersion,
    renditionCount: Array.isArray(manifest?.renditions)
      ? manifest.renditions.length
      : 0,
    schemaVersion: row.schemaVersion,
    sourceAssetCount: Array.isArray(manifest?.sourceAssets)
      ? manifest.sourceAssets.length
      : 0,
  };
}

function computeManifestHash(
  manifestWithoutHash: Omit<ContentReleaseManifest, "checksum">,
): string {
  const canonicalPayload = {
    compatibilityVersion: manifestWithoutHash.compatibilityVersion,
    definitions: [...manifestWithoutHash.definitions].sort((a, b) =>
      `${a.id}@${a.revision}`.localeCompare(`${b.id}@${b.revision}`),
    ),
    label: manifestWithoutHash.label,
    notes: manifestWithoutHash.notes ?? null,
    placements: [...manifestWithoutHash.placements].sort((a, b) =>
      a.id.localeCompare(b.id),
    ),
    previousReleaseId: manifestWithoutHash.previousReleaseId ?? null,
    releaseVersion: manifestWithoutHash.releaseVersion,
    renditions: [...manifestWithoutHash.renditions].sort((a, b) =>
      a.id.localeCompare(b.id),
    ),
    schemaVersion: manifestWithoutHash.schemaVersion,
    sourceAssets: [...manifestWithoutHash.sourceAssets].sort((a, b) =>
      a.id.localeCompare(b.id),
    ),
  };
  return sha256Hex(Buffer.from(stableJsonStringify(canonicalPayload), "utf8"));
}

/**
 * Manages The Wanderers drawing-to-playable content lifecycle:
 * immutable draft revisions, validation, approval, world placements,
 * atomic release publishing, rollback, and non-mutating preview resolution.
 */
@Injectable()
export class WanderersContentService {
  public constructor(private readonly prisma: PrismaService) {}

  /**
   * Creates or updates a content definition as a new immutable revision in
   * both `WanderersContentDefinition` and `WanderersContentRevision`.
   * @param ownerId - Requesting browser player id
   * @param payload - Draft definition, optional expectedRevision, and idempotencyKey
   * @returns Persisted `ContentDefinitionRecord`
   */
  public async saveDraft(
    ownerId: string,
    payload: SaveContentDraftPayload,
  ): Promise<ContentDefinitionRecord> {
    if (!payload?.definition || typeof payload.definition !== "object") {
      throw new BadRequestException("definition must be an object.");
    }
    const idempotencyKey = normalizeOptionalString(payload.idempotencyKey);
    const requestedStatus = payload.definition.status ?? "draft";
    if (requestedStatus !== "draft") {
      throw new BadRequestException({
        code: "INVALID_STATUS_TRANSITION",
        message: `INVALID_STATUS_TRANSITION: saveDraft only accepts status "draft", received "${requestedStatus}".`,
      });
    }

    const nowIso = new Date().toISOString();
    const contentId = requireNonEmptyString(
      payload.definition.id,
      "definition.id",
    );

    const existing =
      await this.prisma.client.wanderersContentDefinition.findUnique({
        where: { id: contentId },
      });
    if (existing && existing.ownerId !== ownerId) {
      throw new ForbiddenException(
        "You do not have permission to modify this content definition.",
      );
    }

    if (idempotencyKey) {
      const byKey =
        await this.prisma.client.wanderersContentDefinition.findUnique({
          where: { ownerId_idempotencyKey: { idempotencyKey, ownerId } },
        });
      if (byKey) {
        const currentSignature = stableJsonStringify({
          description: byKey.description,
          id: byKey.id,
          mechanics: byKey.mechanics,
          name: byKey.name,
          role: byKey.role,
          slug: byKey.slug,
          sourceAssetIds: byKey.sourceAssetIds,
          tags: byKey.tags,
          visualSet: byKey.visualSet,
        });
        const incomingSignature = stableJsonStringify({
          description: payload.definition.description,
          id: contentId,
          mechanics: payload.definition.mechanics,
          name: payload.definition.name,
          role: payload.definition.role,
          slug: payload.definition.slug,
          sourceAssetIds: payload.definition.sourceAssetIds,
          tags: payload.definition.tags,
          visualSet: payload.definition.visualSet,
        });
        if (currentSignature !== incomingSignature) {
          throw new ConflictException({
            code: "IDEMPOTENCY_CONFLICT",
            message:
              "Idempotency key was already used with a different draft payload.",
          });
        }
        return toDefinitionRecord(byKey);
      }
    }

    if (
      payload.expectedRevision !== undefined &&
      existing &&
      existing.revision !== payload.expectedRevision
    ) {
      throw new ConflictException({
        code: "REVISION_CONFLICT",
        message: `REVISION_CONFLICT: Expected revision ${payload.expectedRevision}, found ${existing.revision}.`,
      });
    }
    if (
      payload.expectedRevision !== undefined &&
      !existing &&
      payload.expectedRevision !== 0
    ) {
      throw new ConflictException({
        code: "REVISION_CONFLICT",
        message: `REVISION_CONFLICT: Expected revision ${payload.expectedRevision}, but "${contentId}" does not exist.`,
      });
    }

    const nextRevision = existing ? existing.revision + 1 : 1;
    const candidate: ContentDefinitionRecord = {
      ...payload.definition,
      createdAt: existing ? existing.createdAt.toISOString() : nowIso,
      createdBy: payload.definition.createdBy ?? ownerId,
      id: contentId,
      revision: nextRevision,
      status: "draft",
      updatedAt: nowIso,
    };

    const safety = assertNoForbiddenPayload(candidate);
    if (!safety.valid) {
      throw new BadRequestException({
        issues: safety.issues,
        message: "Content definition contains forbidden payload data.",
      });
    }

    const validation = validateContentDefinition(candidate);
    if (!validation.valid) {
      throw new BadRequestException({
        issues: validation.issues,
        message: "Content definition failed validation.",
      });
    }

    const renditionIds = extractRenditionIds(candidate.visualSet);
    const sourceAssetIds = [...new Set(candidate.sourceAssetIds)].sort();

    const saved = await this.prisma.client.$transaction(async (tx) => {
      const head = await tx.wanderersContentDefinition.upsert({
        create: {
          approvedBy: null,
          compatibilityVersion: candidate.compatibilityVersion,
          createdBy: ownerId,
          description: candidate.description,
          id: contentId,
          idempotencyKey,
          mechanics: candidate.mechanics as unknown as Prisma.InputJsonValue,
          name: candidate.name,
          ownerId,
          renditionIds,
          revision: nextRevision,
          role: candidate.role,
          schemaVersion: candidate.schemaVersion,
          slug: candidate.slug,
          sourceAssetIds,
          status: "draft",
          tags: candidate.tags,
          visualSet: candidate.visualSet as unknown as Prisma.InputJsonValue,
        },
        update: {
          approvedBy: null,
          compatibilityVersion: candidate.compatibilityVersion,
          description: candidate.description,
          idempotencyKey,
          mechanics: candidate.mechanics as unknown as Prisma.InputJsonValue,
          name: candidate.name,
          renditionIds,
          revision: nextRevision,
          role: candidate.role,
          schemaVersion: candidate.schemaVersion,
          slug: candidate.slug,
          sourceAssetIds,
          status: "draft",
          tags: candidate.tags,
          visualSet: candidate.visualSet as unknown as Prisma.InputJsonValue,
        },
        where: { id: contentId },
      });

      const snapshot: ContentDefinitionRecord = toDefinitionRecord(head);
      await tx.wanderersContentRevision.create({
        data: {
          approvedBy: null,
          compatibilityVersion: candidate.compatibilityVersion,
          contentId,
          createdBy: ownerId,
          description: candidate.description,
          idempotencyKey,
          mechanics: candidate.mechanics as unknown as Prisma.InputJsonValue,
          name: candidate.name,
          ownerId,
          renditionIds,
          revision: nextRevision,
          role: candidate.role,
          schemaVersion: candidate.schemaVersion,
          slug: candidate.slug,
          snapshot: snapshot as unknown as Prisma.InputJsonValue,
          sourceAssetIds,
          status: "draft",
          tags: candidate.tags,
          visualSet: candidate.visualSet as unknown as Prisma.InputJsonValue,
        },
      });
      return snapshot;
    });

    return saved;
  }

  /**
   * Lists owner-scoped content definitions and placements matching optional filters.
   * @param ownerId - Requesting browser player id
   * @param payload - Filter criteria
   * @returns Matching definitions and placements
   */
  public async list(
    ownerId: string,
    payload: ListWanderersContentPayload = {},
  ): Promise<ListWanderersContentResponse> {
    const limit = clampLimit(payload.limit);
    const definitionWhere: Prisma.WanderersContentDefinitionWhereInput = {
      ownerId,
    };
    if (payload.role !== undefined) {
      definitionWhere.role = payload.role;
    }
    if (payload.status !== undefined) {
      definitionWhere.status = payload.status;
    }
    if (payload.tags && payload.tags.length > 0) {
      definitionWhere.tags = { hasEvery: payload.tags };
    }
    const query = payload.query?.trim();
    if (query) {
      definitionWhere.OR = [
        { name: { contains: query, mode: "insensitive" } },
        { slug: { contains: query, mode: "insensitive" } },
        { description: { contains: query, mode: "insensitive" } },
      ];
    }

    const placementWhere: Prisma.WanderersContentPlacementWhereInput = {
      ownerId,
    };
    if (payload.regionId !== undefined) {
      placementWhere.regionId = payload.regionId;
    }

    const [definitions, placements] = await Promise.all([
      this.prisma.client.wanderersContentDefinition.findMany({
        orderBy: { updatedAt: "desc" },
        take: limit,
        where: definitionWhere,
      }),
      this.prisma.client.wanderersContentPlacement.findMany({
        orderBy: { updatedAt: "desc" },
        take: limit,
        where: placementWhere,
      }),
    ]);

    return {
      definitions: definitions.map(toDefinitionRecord),
      placements: placements.map(toPlacementRecord),
    };
  }

  /**
   * Retrieves one content definition (optionally at a pinned revision) along
   * with related placements, source assets, and renditions.
   * @param ownerId - Requesting browser player id
   * @param payload - Definition id and optional revision
   * @returns Hydrated definition bundle
   */
  public async get(
    ownerId: string,
    payload: GetWanderersContentPayload,
  ): Promise<GetWanderersContentResponse> {
    const id = requireNonEmptyString(payload?.id, "id");
    const head = await this.prisma.client.wanderersContentDefinition.findUnique(
      { where: { id } },
    );
    if (!head) {
      throw new NotFoundException(`Content definition "${id}" was not found.`);
    }
    if (head.ownerId !== ownerId) {
      throw new ForbiddenException(
        "You do not have permission to access this content definition.",
      );
    }

    let definitionRecord: ContentDefinitionRecord;
    let sourceAssetIds: string[];
    let renditionIds: string[];

    if (payload.revision !== undefined) {
      const revisionRow =
        await this.prisma.client.wanderersContentRevision.findUnique({
          where: {
            contentId_revision: { contentId: id, revision: payload.revision },
          },
        });
      if (!revisionRow) {
        throw new NotFoundException(
          `Content definition "${id}@${payload.revision}" was not found.`,
        );
      }
      definitionRecord = toDefinitionRecord(revisionRow);
      sourceAssetIds = revisionRow.sourceAssetIds;
      renditionIds = revisionRow.renditionIds;
    } else {
      definitionRecord = toDefinitionRecord(head);
      sourceAssetIds = head.sourceAssetIds;
      renditionIds = head.renditionIds;
    }

    const [placements, renditions, sourceAssets] = await Promise.all([
      this.prisma.client.wanderersContentPlacement.findMany({
        orderBy: { updatedAt: "desc" },
        where: { contentId: id, ownerId },
      }),
      renditionIds.length > 0
        ? this.prisma.client.assetRendition.findMany({
            where: { id: { in: renditionIds } },
          })
        : Promise.resolve([]),
      sourceAssetIds.length > 0
        ? this.prisma.client.sourceAsset.findMany({
            where: { id: { in: sourceAssetIds } },
          })
        : Promise.resolve([]),
    ]);

    return {
      definition: definitionRecord,
      placements: placements.map(toPlacementRecord),
      renditions: renditions.map(toAssetRenditionRecord),
      sourceAssets: sourceAssets.map(toSourceAssetRecord),
    };
  }

  /**
   * Validates an inline definition/placement or a stored revision against
   * schema rules and referenced media. When validating a stored `draft` by id
   * and all checks pass, promotes its status from `draft` to `validated`.
   * @param ownerId - Requesting browser player id
   * @param payload - Stored id/revision or inline definition/placement
   * @returns Structured validation result
   */
  public async validate(
    ownerId: string,
    payload: ValidateWanderersContentPayload,
  ): Promise<ContentValidationResult> {
    if (!payload || typeof payload !== "object") {
      throw new BadRequestException("Validate payload must be an object.");
    }

    const issues: ContentValidationIssue[] = [];
    if (payload.placement !== undefined) {
      const placementResult = validateContentPlacement(payload.placement);
      issues.push(...placementResult.issues);
      if (!payload.definition && !payload.id) {
        return {
          issues,
          valid: !issues.some((issue) => issue.severity === "error"),
        };
      }
    }

    let definitionToValidate: unknown = payload.definition;
    let storedHead: WanderersContentDefinition | null = null;
    let storedRevision: WanderersContentRevision | null = null;

    if (payload.id) {
      storedHead =
        await this.prisma.client.wanderersContentDefinition.findUnique({
          where: { id: payload.id },
        });
      if (!storedHead) {
        throw new NotFoundException(
          `Content definition "${payload.id}" was not found.`,
        );
      }
      if (storedHead.ownerId !== ownerId) {
        throw new ForbiddenException(
          "You do not have permission to validate this content definition.",
        );
      }
      const targetRevision = payload.revision ?? storedHead.revision;
      storedRevision =
        await this.prisma.client.wanderersContentRevision.findUnique({
          where: {
            contentId_revision: {
              contentId: storedHead.id,
              revision: targetRevision,
            },
          },
        });
      if (!storedRevision) {
        throw new NotFoundException(
          `Content definition "${payload.id}@${targetRevision}" was not found.`,
        );
      }
      definitionToValidate = toDefinitionRecord(storedRevision);
    }

    if (definitionToValidate === undefined) {
      throw new BadRequestException(
        "Provide id, definition, or placement to validate.",
      );
    }

    const referencedRenditionIds = extractRenditionIds(
      (definitionToValidate as { visualSet?: unknown })?.visualSet,
    );
    const knownRenditions =
      referencedRenditionIds.length > 0
        ? await this.prisma.client.assetRendition.findMany({
            include: { sourceAsset: true },
            where: { id: { in: referencedRenditionIds } },
          })
        : [];
    const accessibleRenditionIds = new Set(
      knownRenditions
        .filter(
          (row) =>
            row.sourceAsset.ownerId === ownerId ||
            row.sourceAsset.accessScope !== "private",
        )
        .map((row) => row.id),
    );

    const defResult = validateContentDefinition(
      definitionToValidate,
      referencedRenditionIds.length > 0 ? accessibleRenditionIds : undefined,
    );
    issues.push(...defResult.issues);

    const sourceAssetIds = Array.isArray(
      (definitionToValidate as { sourceAssetIds?: unknown })?.sourceAssetIds,
    )
      ? (
          definitionToValidate as { sourceAssetIds: unknown[] }
        ).sourceAssetIds.filter((v): v is string => typeof v === "string")
      : [];
    if (sourceAssetIds.length > 0) {
      const assets = await this.prisma.client.sourceAsset.findMany({
        select: { accessScope: true, id: true, ownerId: true },
        where: { id: { in: sourceAssetIds } },
      });
      const accessibleAssets = new Set(
        assets
          .filter(
            (asset) =>
              asset.ownerId === ownerId || asset.accessScope !== "private",
          )
          .map((asset) => asset.id),
      );
      for (let index = 0; index < sourceAssetIds.length; index += 1) {
        const assetId = sourceAssetIds[index];
        if (assetId && !accessibleAssets.has(assetId)) {
          issues.push({
            code: "DANGLING_REFERENCE",
            message: `Referenced source asset "${assetId}" does not exist or is not accessible.`,
            path: `$.sourceAssetIds[${index}]`,
            severity: "error",
          });
        }
      }
    }

    const valid = !issues.some((issue) => issue.severity === "error");

    if (
      valid &&
      storedHead &&
      storedRevision &&
      storedRevision.status === "draft"
    ) {
      await this.prisma.client.$transaction(async (tx) => {
        const updatedSnapshot: ContentDefinitionRecord = {
          ...toDefinitionRecord(storedRevision),
          status: "validated",
        };
        await tx.wanderersContentRevision.update({
          data: {
            snapshot: updatedSnapshot as unknown as Prisma.InputJsonValue,
            status: "validated",
          },
          where: { id: storedRevision.id },
        });
        if (storedHead.revision === storedRevision.revision) {
          await tx.wanderersContentDefinition.update({
            data: { status: "validated" },
            where: { id: storedHead.id },
          });
        }
      });
    }

    return { issues, valid };
  }

  /**
   * Transitions a `validated` content revision to `approved` so it can be
   * bundled into an immutable release manifest.
   * @param ownerId - Requesting browser player id
   * @param payload - Definition id, revision, optional expectedRevision, and notes
   * @returns Approved `ContentDefinitionRecord`
   */
  public async approve(
    ownerId: string,
    payload: ApproveWanderersContentPayload,
  ): Promise<ContentDefinitionRecord> {
    const id = requireNonEmptyString(payload?.id, "id");
    if (!Number.isInteger(payload.revision) || payload.revision < 1) {
      throw new BadRequestException("revision must be a positive integer.");
    }
    const idempotencyKey = normalizeOptionalString(payload.idempotencyKey);

    const head = await this.prisma.client.wanderersContentDefinition.findUnique(
      { where: { id } },
    );
    if (!head) {
      throw new NotFoundException(`Content definition "${id}" was not found.`);
    }
    if (head.ownerId !== ownerId) {
      throw new ForbiddenException(
        "You do not have permission to approve this content definition.",
      );
    }

    const revisionRow =
      await this.prisma.client.wanderersContentRevision.findUnique({
        where: {
          contentId_revision: { contentId: id, revision: payload.revision },
        },
      });
    if (!revisionRow) {
      throw new NotFoundException(
        `Content definition "${id}@${payload.revision}" was not found.`,
      );
    }

    if (
      idempotencyKey &&
      revisionRow.idempotencyKey === idempotencyKey &&
      revisionRow.status === "approved"
    ) {
      return toDefinitionRecord(revisionRow);
    }

    if (
      payload.expectedRevision !== undefined &&
      head.revision !== payload.expectedRevision
    ) {
      throw new ConflictException({
        code: "REVISION_CONFLICT",
        message: `REVISION_CONFLICT: Expected revision ${payload.expectedRevision}, found ${head.revision}.`,
      });
    }

    if (revisionRow.status !== "validated") {
      throw new ConflictException({
        code: "INVALID_STATUS_TRANSITION",
        message: `INVALID_STATUS_TRANSITION: Only "validated" revisions can be approved (current status: "${revisionRow.status}").`,
      });
    }

    const updated = await this.prisma.client.$transaction(async (tx) => {
      const approvedSnapshot: ContentDefinitionRecord = {
        ...toDefinitionRecord(revisionRow),
        approvedBy: ownerId,
        status: "approved",
        updatedAt: new Date().toISOString(),
      };
      const updatedRev = await tx.wanderersContentRevision.update({
        data: {
          approvedBy: ownerId,
          idempotencyKey: idempotencyKey ?? revisionRow.idempotencyKey,
          notes: payload.notes ?? revisionRow.notes,
          snapshot: approvedSnapshot as unknown as Prisma.InputJsonValue,
          status: "approved",
        },
        where: { id: revisionRow.id },
      });
      if (head.revision === revisionRow.revision) {
        await tx.wanderersContentDefinition.update({
          data: {
            approvedBy: ownerId,
            notes: payload.notes ?? head.notes,
            status: "approved",
          },
          where: { id: head.id },
        });
      }
      return toDefinitionRecord(updatedRev);
    });

    return updated;
  }

  /**
   * Archives a content definition so it is excluded from future releases.
   * @param ownerId - Requesting browser player id
   * @param payload - Definition id and optional expectedRevision
   * @returns Archived `ContentDefinitionRecord`
   */
  public async archive(
    ownerId: string,
    payload: ArchiveWanderersContentPayload,
  ): Promise<ContentDefinitionRecord> {
    const id = requireNonEmptyString(payload?.id, "id");
    const head = await this.prisma.client.wanderersContentDefinition.findUnique(
      { where: { id } },
    );
    if (!head) {
      throw new NotFoundException(`Content definition "${id}" was not found.`);
    }
    if (head.ownerId !== ownerId) {
      throw new ForbiddenException(
        "You do not have permission to archive this content definition.",
      );
    }
    if (
      payload.expectedRevision !== undefined &&
      head.revision !== payload.expectedRevision
    ) {
      throw new ConflictException({
        code: "REVISION_CONFLICT",
        message: `REVISION_CONFLICT: Expected revision ${payload.expectedRevision}, found ${head.revision}.`,
      });
    }
    if (head.status === "archived") {
      return toDefinitionRecord(head);
    }

    const updated = await this.prisma.client.$transaction(async (tx) => {
      const updatedHead = await tx.wanderersContentDefinition.update({
        data: {
          notes: payload.reason ?? head.notes,
          status: "archived",
        },
        where: { id: head.id },
      });
      const latestRev = await tx.wanderersContentRevision.findUnique({
        where: {
          contentId_revision: { contentId: head.id, revision: head.revision },
        },
      });
      if (latestRev) {
        const archivedSnapshot: ContentDefinitionRecord = {
          ...toDefinitionRecord(latestRev),
          status: "archived",
          updatedAt: updatedHead.updatedAt.toISOString(),
        };
        await tx.wanderersContentRevision.update({
          data: {
            notes: payload.reason ?? latestRev.notes,
            snapshot: archivedSnapshot as unknown as Prisma.InputJsonValue,
            status: "archived",
          },
          where: { id: latestRev.id },
        });
      }
      return toDefinitionRecord(updatedHead);
    });

    return updated;
  }

  /**
   * Creates or updates a world placement anchoring a specific content revision.
   * @param ownerId - Requesting browser player id
   * @param payload - Placement data, optional expectedRevision, and idempotencyKey
   * @returns Persisted `ContentPlacementRecord`
   */
  public async savePlacement(
    ownerId: string,
    payload: SaveContentPlacementPayload,
  ): Promise<ContentPlacementRecord> {
    if (!payload?.placement || typeof payload.placement !== "object") {
      throw new BadRequestException("placement must be an object.");
    }
    const idempotencyKey = normalizeOptionalString(payload.idempotencyKey);
    const placementId = requireNonEmptyString(
      payload.placement.id,
      "placement.id",
    );

    const existing =
      await this.prisma.client.wanderersContentPlacement.findUnique({
        where: { id: placementId },
      });
    if (existing && existing.ownerId !== ownerId) {
      throw new ForbiddenException(
        "You do not have permission to modify this placement.",
      );
    }

    if (idempotencyKey) {
      const byKey =
        await this.prisma.client.wanderersContentPlacement.findUnique({
          where: { ownerId_idempotencyKey: { idempotencyKey, ownerId } },
        });
      if (byKey) {
        return toPlacementRecord(byKey);
      }
    }

    if (
      payload.expectedRevision !== undefined &&
      existing &&
      existing.revision !== payload.expectedRevision
    ) {
      throw new ConflictException({
        code: "REVISION_CONFLICT",
        message: `REVISION_CONFLICT: Expected placement revision ${payload.expectedRevision}, found ${existing.revision}.`,
      });
    }

    const referencedRev =
      await this.prisma.client.wanderersContentRevision.findUnique({
        where: {
          contentId_revision: {
            contentId: payload.placement.contentId,
            revision: payload.placement.contentRevision,
          },
        },
      });
    if (!referencedRev || referencedRev.ownerId !== ownerId) {
      throw new BadRequestException({
        issues: [
          {
            code: "DANGLING_REFERENCE",
            message: `Referenced content revision "${payload.placement.contentId}@${payload.placement.contentRevision}" does not exist.`,
            path: "$.contentId",
            severity: "error",
          },
        ],
        message: "Placement references a missing content revision.",
      });
    }

    const nowIso = new Date().toISOString();
    const nextRevision = existing ? existing.revision + 1 : 1;
    const candidate: ContentPlacementRecord = {
      ...payload.placement,
      createdAt: existing ? existing.createdAt.toISOString() : nowIso,
      id: placementId,
      revision: nextRevision,
      updatedAt: nowIso,
    };

    const validation = validateContentPlacement(candidate);
    if (!validation.valid) {
      throw new BadRequestException({
        issues: validation.issues,
        message: "Content placement failed validation.",
      });
    }

    const saved = await this.prisma.client.wanderersContentPlacement.upsert({
      create: {
        compatibilityVersion: candidate.compatibilityVersion,
        contentId: candidate.contentId,
        contentRevision: candidate.contentRevision,
        enabled: candidate.enabled,
        id: placementId,
        idempotencyKey,
        layerOverride: candidate.layerOverride ?? null,
        maxCount: candidate.maxCount ?? null,
        ownerId,
        positionX: candidate.position.x,
        positionY: candidate.position.y,
        regionId: candidate.regionId,
        revision: nextRevision,
        rotationDeg: candidate.rotationDeg ?? null,
        scale: candidate.scale ?? null,
        schemaVersion: candidate.schemaVersion,
        spawnWeight: candidate.spawnWeight ?? null,
        tags: candidate.tags ?? [],
      },
      update: {
        compatibilityVersion: candidate.compatibilityVersion,
        contentId: candidate.contentId,
        contentRevision: candidate.contentRevision,
        enabled: candidate.enabled,
        idempotencyKey,
        layerOverride: candidate.layerOverride ?? null,
        maxCount: candidate.maxCount ?? null,
        positionX: candidate.position.x,
        positionY: candidate.position.y,
        regionId: candidate.regionId,
        revision: nextRevision,
        rotationDeg: candidate.rotationDeg ?? null,
        scale: candidate.scale ?? null,
        schemaVersion: candidate.schemaVersion,
        spawnWeight: candidate.spawnWeight ?? null,
        tags: candidate.tags ?? [],
      },
      where: { id: placementId },
    });

    return toPlacementRecord(saved);
  }

  /**
   * Deletes an owner-scoped placement record after checking `expectedRevision`.
   * @param ownerId - Requesting browser player id
   * @param payload - Placement id and optional expectedRevision
   * @returns Deletion confirmation
   */
  public async deletePlacement(
    ownerId: string,
    payload: DeleteContentPlacementPayload,
  ): Promise<DeleteContentPlacementResponse> {
    const id = requireNonEmptyString(payload?.id, "id");
    const existing =
      await this.prisma.client.wanderersContentPlacement.findUnique({
        where: { id },
      });
    if (!existing) {
      throw new NotFoundException(`Placement "${id}" was not found.`);
    }
    if (existing.ownerId !== ownerId) {
      throw new ForbiddenException(
        "You do not have permission to delete this placement.",
      );
    }
    if (
      payload.expectedRevision !== undefined &&
      existing.revision !== payload.expectedRevision
    ) {
      throw new ConflictException({
        code: "REVISION_CONFLICT",
        message: `REVISION_CONFLICT: Expected placement revision ${payload.expectedRevision}, found ${existing.revision}.`,
      });
    }
    await this.prisma.client.wanderersContentPlacement.delete({
      where: { id },
    });
    return { deleted: true, id };
  }

  /**
   * Atomically bundles approved (or already-published) content revisions,
   * placements, renditions, and source assets into an immutable release
   * manifest with a deterministic SHA-256 checksum and rollback linkage.
   * @param ownerId - Requesting browser player id
   * @param payload - Release label, optional explicit definition/placement lists, and idempotencyKey
   * @returns Published immutable `ContentReleaseManifest`
   */
  public async publishRelease(
    ownerId: string,
    payload: PublishContentReleasePayload,
  ): Promise<ContentReleaseManifest> {
    const label = requireNonEmptyString(payload?.label, "label");
    const idempotencyKey = normalizeOptionalString(payload.idempotencyKey);

    return this.prisma.client.$transaction(async (tx) => {
      if (idempotencyKey) {
        const existingByKey = await tx.wanderersContentRelease.findUnique({
          where: { ownerId_idempotencyKey: { idempotencyKey, ownerId } },
        });
        if (existingByKey) {
          return existingByKey.resolvedContents as unknown as ContentReleaseManifest;
        }
      }

      let revisionRows: WanderersContentRevision[];
      if (payload.definitionRefs && payload.definitionRefs.length > 0) {
        revisionRows = [];
        for (const ref of payload.definitionRefs) {
          const rev = await tx.wanderersContentRevision.findUnique({
            where: {
              contentId_revision: {
                contentId: ref.id,
                revision: ref.revision,
              },
            },
          });
          if (!rev || rev.ownerId !== ownerId) {
            throw new BadRequestException({
              code: "DANGLING_REFERENCE",
              message: `Content revision "${ref.id}@${ref.revision}" was not found.`,
            });
          }
          if (rev.status !== "approved" && rev.status !== "published") {
            throw new ConflictException({
              code: "INVALID_STATUS_TRANSITION",
              message: `INVALID_STATUS_TRANSITION: Revision "${ref.id}@${ref.revision}" must be "approved" or "published" (current status: "${rev.status}").`,
            });
          }
          revisionRows.push(rev);
        }
      } else {
        const approvedHeads = await tx.wanderersContentDefinition.findMany({
          where: { ownerId, status: "approved" },
        });
        revisionRows = [];
        for (const head of approvedHeads) {
          const rev = await tx.wanderersContentRevision.findUnique({
            where: {
              contentId_revision: {
                contentId: head.id,
                revision: head.revision,
              },
            },
          });
          if (rev) {
            revisionRows.push(rev);
          }
        }
      }

      if (revisionRows.length === 0) {
        throw new BadRequestException(
          "No approved content revisions are available to publish.",
        );
      }

      const includedKeys = new Set(
        revisionRows.map((row) => `${row.contentId}@${row.revision}`),
      );

      let placementRows: WanderersContentPlacement[];
      if (payload.placementIds !== undefined) {
        placementRows =
          payload.placementIds.length > 0
            ? await tx.wanderersContentPlacement.findMany({
                where: { id: { in: payload.placementIds } },
              })
            : [];
        if (placementRows.length !== payload.placementIds.length) {
          throw new BadRequestException(
            "One or more placementIds could not be found.",
          );
        }
        for (const placement of placementRows) {
          if (placement.ownerId !== ownerId) {
            throw new ForbiddenException(
              `Placement "${placement.id}" belongs to another owner.`,
            );
          }
          if (
            !includedKeys.has(
              `${placement.contentId}@${placement.contentRevision}`,
            )
          ) {
            throw new BadRequestException({
              code: "DANGLING_REFERENCE",
              message: `Placement "${placement.id}" references "${placement.contentId}@${placement.contentRevision}" which is not included in this release.`,
            });
          }
        }
      } else {
        const candidatePlacements = await tx.wanderersContentPlacement.findMany(
          {
            where: { enabled: true, ownerId },
          },
        );
        placementRows = candidatePlacements.filter((placement) =>
          includedKeys.has(
            `${placement.contentId}@${placement.contentRevision}`,
          ),
        );
      }

      const renditionIdSet = new Set<string>();
      const sourceAssetIdSet = new Set<string>();
      for (const rev of revisionRows) {
        for (const rid of rev.renditionIds) {
          renditionIdSet.add(rid);
        }
        for (const sid of rev.sourceAssetIds) {
          sourceAssetIdSet.add(sid);
        }
      }

      const renditionIds = [...renditionIdSet].sort();
      const renditionRows =
        renditionIds.length > 0
          ? await tx.assetRendition.findMany({
              where: { id: { in: renditionIds } },
            })
          : [];
      if (renditionRows.length !== renditionIds.length) {
        throw new BadRequestException({
          code: "DANGLING_REFERENCE",
          message: "One or more referenced renditions do not exist.",
        });
      }
      for (const rendition of renditionRows) {
        sourceAssetIdSet.add(rendition.sourceAssetId);
      }

      const sourceAssetIds = [...sourceAssetIdSet].sort();
      const sourceAssetRows =
        sourceAssetIds.length > 0
          ? await tx.sourceAsset.findMany({
              where: { id: { in: sourceAssetIds } },
            })
          : [];
      if (sourceAssetRows.length !== sourceAssetIds.length) {
        throw new BadRequestException({
          code: "DANGLING_REFERENCE",
          message: "One or more referenced source assets do not exist.",
        });
      }
      for (const asset of sourceAssetRows) {
        if (asset.ownerId !== ownerId && asset.accessScope === "private") {
          throw new ForbiddenException(
            `Source asset "${asset.id}" is private and belongs to another owner.`,
          );
        }
      }

      const [latestRelease, currentActive] = await Promise.all([
        tx.wanderersContentRelease.findFirst({
          orderBy: { releaseVersion: "desc" },
          where: { ownerId, scope: DEFAULT_SCOPE },
        }),
        tx.wanderersContentRelease.findFirst({
          orderBy: { publishedAt: "desc" },
          where: { ownerId, scope: DEFAULT_SCOPE, status: "active" },
        }),
      ]);

      const releaseVersion = (latestRelease?.releaseVersion ?? 0) + 1;
      const releaseId = randomUUID();
      const publishedAt = new Date();
      const definitions = revisionRows.map(toDefinitionRecord);
      const placements = placementRows.map(toPlacementRecord);
      const renditions = renditionRows.map(toAssetRenditionRecord);
      const sourceAssets = sourceAssetRows.map(toSourceAssetRecord);

      const manifestBase: Omit<ContentReleaseManifest, "checksum"> = {
        compatibilityVersion: WANDERERS_CONTENT_COMPATIBILITY_VERSION,
        definitions,
        label,
        notes: payload.notes,
        placements,
        previousReleaseId: currentActive?.id ?? null,
        publishedAt: publishedAt.toISOString(),
        publishedBy: ownerId,
        releaseId,
        releaseVersion,
        renditions,
        schemaVersion: WANDERERS_CONTENT_SCHEMA_VERSION,
        sourceAssets,
      };
      const manifestHash = computeManifestHash(manifestBase);
      const manifest: ContentReleaseManifest = {
        ...manifestBase,
        checksum: manifestHash,
      };

      const validation = validateReleaseManifest(manifest);
      if (!validation.valid) {
        throw new BadRequestException({
          issues: validation.issues,
          message: "Generated release manifest failed validation.",
        });
      }

      if (currentActive) {
        await tx.wanderersContentRelease.update({
          data: { status: "superseded" },
          where: { id: currentActive.id },
        });
      }

      await tx.wanderersContentRelease.create({
        data: {
          compatibilityVersion: WANDERERS_CONTENT_COMPATIBILITY_VERSION,
          id: releaseId,
          idempotencyKey,
          label,
          manifestHash,
          notes: payload.notes ?? null,
          ownerId,
          previousReleaseId: currentActive?.id ?? null,
          publishedAt,
          publishedBy: ownerId,
          releaseVersion,
          renditionIds,
          resolvedContents: manifest as unknown as Prisma.InputJsonValue,
          schemaVersion: WANDERERS_CONTENT_SCHEMA_VERSION,
          scope: DEFAULT_SCOPE,
          sourceAssetIds,
          status: "active",
        },
      });

      for (const rev of revisionRows) {
        if (rev.status !== "published") {
          const publishedSnapshot: ContentDefinitionRecord = {
            ...toDefinitionRecord(rev),
            status: "published",
          };
          await tx.wanderersContentRevision.update({
            data: {
              snapshot: publishedSnapshot as unknown as Prisma.InputJsonValue,
              status: "published",
            },
            where: { id: rev.id },
          });
          await tx.wanderersContentDefinition.updateMany({
            data: { status: "published" },
            where: {
              id: rev.contentId,
              revision: rev.revision,
            },
          });
        }
      }

      return manifest;
    });
  }

  /**
   * Lists published release summaries and identifies the active release.
   * @param ownerId - Requesting browser player id
   * @param payload - Optional limit
   * @returns Active release id and summary entries
   */
  public async listReleases(
    ownerId: string,
    payload: ListContentReleasesPayload = {},
  ): Promise<ListContentReleasesResponse> {
    const limit = clampLimit(payload.limit);
    const [active, releases] = await Promise.all([
      this.prisma.client.wanderersContentRelease.findFirst({
        orderBy: { publishedAt: "desc" },
        where: { ownerId, scope: DEFAULT_SCOPE, status: "active" },
      }),
      this.prisma.client.wanderersContentRelease.findMany({
        orderBy: { releaseVersion: "desc" },
        take: limit,
        where: { ownerId, scope: DEFAULT_SCOPE },
      }),
    ]);

    return {
      activeReleaseId: active?.id ?? null,
      releases: releases.map(toReleaseSummary),
    };
  }

  /**
   * Retrieves a single immutable published release manifest by id.
   * @param ownerId - Requesting browser player id
   * @param payload - Release lookup payload
   * @returns Full `ContentReleaseManifest`
   */
  public async getRelease(
    ownerId: string,
    payload: GetContentReleasePayload,
  ): Promise<ContentReleaseManifest> {
    const releaseId = requireNonEmptyString(payload?.releaseId, "releaseId");
    const release = await this.prisma.client.wanderersContentRelease.findUnique(
      {
        where: { id: releaseId },
      },
    );
    if (!release) {
      throw new NotFoundException(`Release "${releaseId}" was not found.`);
    }
    if (release.ownerId !== ownerId) {
      throw new ForbiddenException(
        "You do not have permission to access this release.",
      );
    }
    return release.resolvedContents as unknown as ContentReleaseManifest;
  }

  /**
   * Atomically rolls the active release pointer back to a prior release
   * while marking the previously active release as `rolled-back`. No art is
   * re-uploaded because all prior manifests retain immutable rendition references.
   * @param ownerId - Requesting browser player id
   * @param payload - Target release id and optional reason
   * @returns Rollback confirmation with active and previous release ids
   */
  public async rollbackRelease(
    ownerId: string,
    payload: RollbackContentReleasePayload,
  ): Promise<RollbackContentReleaseResponse> {
    const targetReleaseId = requireNonEmptyString(
      payload?.targetReleaseId,
      "targetReleaseId",
    );

    return this.prisma.client.$transaction(async (tx) => {
      const target = await tx.wanderersContentRelease.findUnique({
        where: { id: targetReleaseId },
      });
      if (!target) {
        throw new NotFoundException(
          `Target release "${targetReleaseId}" was not found.`,
        );
      }
      if (target.ownerId !== ownerId) {
        throw new ForbiddenException(
          "You do not have permission to roll back to this release.",
        );
      }

      const currentActive = await tx.wanderersContentRelease.findFirst({
        orderBy: { publishedAt: "desc" },
        where: { ownerId, scope: DEFAULT_SCOPE, status: "active" },
      });
      const now = new Date();

      if (currentActive && currentActive.id !== target.id) {
        await tx.wanderersContentRelease.update({
          data: {
            notes: payload.reason ?? currentActive.notes,
            rolledBackAt: now,
            status: "rolled-back",
          },
          where: { id: currentActive.id },
        });
      }

      await tx.wanderersContentRelease.update({
        data: {
          rolledBackAt: null,
          status: "active",
        },
        where: { id: target.id },
      });

      return {
        activeReleaseId: target.id,
        previousReleaseId:
          currentActive && currentActive.id !== target.id
            ? currentActive.id
            : null,
        rolledBackAt: now.toISOString(),
      };
    });
  }

  /**
   * Resolves a validated release manifest (or an ephemeral draft overlay when
   * `includeDrafts` is true) without mutating any published release.
   * @param ownerId - Requesting browser player id
   * @param payload - Preview options (`releaseId`, `includeDrafts`, `regionId`)
   * @returns Hydrated manifest and validation result
   */
  public async previewResolve(
    ownerId: string,
    payload: PreviewResolveContentPayload = {},
  ): Promise<PreviewResolveContentResponse> {
    const resolvedAt = new Date().toISOString();

    if (payload.releaseId) {
      const baseManifest = await this.getRelease(ownerId, {
        releaseId: payload.releaseId,
      });
      const manifest = filterManifestByRegion(baseManifest, payload.regionId);
      return {
        manifest,
        resolvedAt,
        source: "published-release",
        validation: validateReleaseManifest(manifest),
      };
    }

    const activeRelease =
      await this.prisma.client.wanderersContentRelease.findFirst({
        orderBy: { publishedAt: "desc" },
        where: { ownerId, scope: DEFAULT_SCOPE, status: "active" },
      });

    if (!payload.includeDrafts) {
      if (!activeRelease) {
        throw new NotFoundException(
          "No active published release exists yet for this owner.",
        );
      }
      const manifest = filterManifestByRegion(
        activeRelease.resolvedContents as unknown as ContentReleaseManifest,
        payload.regionId,
      );
      return {
        manifest,
        resolvedAt,
        source: "published-release",
        validation: validateReleaseManifest(manifest),
      };
    }

    const baseManifest = activeRelease
      ? (activeRelease.resolvedContents as unknown as ContentReleaseManifest)
      : null;

    const draftHeads =
      await this.prisma.client.wanderersContentDefinition.findMany({
        orderBy: { updatedAt: "desc" },
        where: { ownerId, status: { not: "archived" } },
      });

    const defById = new Map<string, ContentDefinitionRecord>();
    for (const def of baseManifest?.definitions ?? []) {
      defById.set(def.id, def);
    }
    for (const head of draftHeads) {
      defById.set(head.id, toDefinitionRecord(head));
    }

    const allPlacements =
      await this.prisma.client.wanderersContentPlacement.findMany({
        where: {
          enabled: true,
          ownerId,
          ...(payload.regionId ? { regionId: payload.regionId } : {}),
        },
      });

    const mergedDefs = [...defById.values()];
    const includedDefKeys = new Set(
      mergedDefs.map((def) => `${def.id}@${def.revision}`),
    );
    const placements = allPlacements
      .filter((placement) =>
        includedDefKeys.has(
          `${placement.contentId}@${placement.contentRevision}`,
        ),
      )
      .map(toPlacementRecord);

    const renditionIdSet = new Set<string>();
    const sourceAssetIdSet = new Set<string>();
    for (const def of mergedDefs) {
      for (const rid of extractRenditionIds(def.visualSet)) {
        renditionIdSet.add(rid);
      }
      for (const sid of def.sourceAssetIds) {
        sourceAssetIdSet.add(sid);
      }
    }

    const renditionRows =
      renditionIdSet.size > 0
        ? await this.prisma.client.assetRendition.findMany({
            where: { id: { in: [...renditionIdSet] } },
          })
        : [];
    for (const r of renditionRows) {
      sourceAssetIdSet.add(r.sourceAssetId);
    }
    const sourceAssetRows =
      sourceAssetIdSet.size > 0
        ? await this.prisma.client.sourceAsset.findMany({
            where: { id: { in: [...sourceAssetIdSet] } },
          })
        : [];

    const renditions: AssetRenditionRecord[] = renditionRows.map(
      toAssetRenditionRecord,
    );
    const sourceAssets: SourceAssetRecord[] = sourceAssetRows
      .filter(
        (asset) => asset.ownerId === ownerId || asset.accessScope !== "private",
      )
      .map(toSourceAssetRecord);

    const previewManifest: ContentReleaseManifest = {
      compatibilityVersion: WANDERERS_CONTENT_COMPATIBILITY_VERSION,
      definitions: mergedDefs,
      label: baseManifest
        ? `${baseManifest.label} (Draft Preview)`
        : "Draft Preview",
      placements,
      previousReleaseId: baseManifest?.releaseId ?? null,
      publishedAt: resolvedAt,
      publishedBy: ownerId,
      releaseId: baseManifest ? `preview:${baseManifest.releaseId}` : "preview",
      releaseVersion: baseManifest ? baseManifest.releaseVersion : 1,
      renditions,
      schemaVersion: WANDERERS_CONTENT_SCHEMA_VERSION,
      sourceAssets,
    };

    return {
      manifest: previewManifest,
      resolvedAt,
      source: "draft-preview",
      validation: validateReleaseManifest(previewManifest),
    };
  }
}

function filterManifestByRegion(
  manifest: ContentReleaseManifest,
  regionId: string | undefined,
): ContentReleaseManifest {
  if (!regionId) {
    return manifest;
  }
  const placements = manifest.placements.filter(
    (placement) => placement.regionId === regionId,
  );
  return {
    ...manifest,
    placements,
  };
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

function clampLimit(limit: unknown): number {
  if (limit === undefined) {
    return DEFAULT_LIST_LIMIT;
  }
  if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1) {
    throw new BadRequestException("limit must be a positive integer.");
  }
  return Math.min(limit, MAX_LIST_LIMIT);
}
