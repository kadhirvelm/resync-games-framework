import { describe, expect, test } from "bun:test";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from "@nestjs/common";
import {
  THISTLE_BELL_CONTENT_DEFINITION,
  THISTLE_BELL_PLACEMENT,
  THISTLE_BELL_RENDITION,
  THISTLE_BELL_SOURCE_ASSET,
  validateReleaseManifest,
} from "@resync-game-framework/api";
import type { PrismaService } from "src/database/prisma.service";
import { WanderersContentService } from "../wanderersContent.service";

const OWNER_A = "11111111-1111-4111-8111-111111111111";
const OWNER_B = "22222222-2222-4222-8222-222222222222";

function createFakePrisma() {
  const sourceAssets = new Map<string, Record<string, unknown>>();
  const renditions = new Map<string, Record<string, unknown>>();
  const definitions = new Map<string, Record<string, unknown>>();
  const revisions = new Map<string, Record<string, unknown>>();
  const placements = new Map<string, Record<string, unknown>>();
  const releases = new Map<string, Record<string, unknown>>();
  let seq = 0;

  const seedAsset = (
    ownerId: string,
    assetId: string,
    renditionId: string,
    outputHash = "a".repeat(64),
  ) => {
    const now = new Date("2026-01-15T12:00:00.000Z");
    sourceAssets.set(assetId, {
      accessScope: "shared",
      byteSize: THISTLE_BELL_SOURCE_ASSET.byteSize,
      contentHash: THISTLE_BELL_SOURCE_ASSET.sha256,
      createdAt: now,
      hasAlpha: true,
      height: 512,
      id: assetId,
      idempotencyKey: null,
      metadata: null,
      mimeType: "image/png",
      notes: null,
      origin: "drawing",
      originalFilename: "thistle-bell.png",
      originalStorageKey: `source-originals/${assetId}/orig.png`,
      ownerId,
      revision: 1,
      tags: ["thistle-bell"],
      title: "Thistle Bell",
      updatedAt: now,
      width: 512,
    });
    renditions.set(renditionId, {
      attribution: null,
      byteSize: THISTLE_BELL_RENDITION.byteSize,
      createdAt: now,
      height: 256,
      id: renditionId,
      idempotencyKey: null,
      mimeType: "image/png",
      outputHash,
      provenance: THISTLE_BELL_RENDITION.provenance,
      publicUrl: `/static/source-renditions/${assetId}/${outputHash}.png`,
      purpose: "cutout",
      revision: 1,
      sourceAssetId: assetId,
      sourceRevision: 1,
      storageKey: `source-renditions/${assetId}/${outputHash}.png`,
      transformSettings: THISTLE_BELL_RENDITION.transforms,
      updatedAt: now,
      width: 256,
    });
  };

  const client: Record<string, unknown> = {
    $transaction: async <T>(fn: (tx: typeof client) => Promise<T>) =>
      fn(client),
    assetRendition: {
      findMany: async ({
        include,
        where,
      }: {
        include?: { sourceAsset?: boolean };
        where: { id?: { in: string[] } };
      }) => {
        const ids = new Set(where.id?.in ?? []);
        return [...renditions.values()]
          .filter((r) => ids.has(r.id as string))
          .map((r) =>
            include?.sourceAsset
              ? {
                  ...r,
                  sourceAsset: sourceAssets.get(r.sourceAssetId as string),
                }
              : r,
          );
      },
    },
    sourceAsset: {
      findMany: async ({ where }: { where: { id?: { in: string[] } } }) => {
        const ids = new Set(where.id?.in ?? []);
        return [...sourceAssets.values()].filter((a) =>
          ids.has(a.id as string),
        );
      },
    },
    wanderersContentDefinition: {
      findMany: async ({
        where,
      }: {
        where?: {
          ownerId?: string;
          role?: string;
          status?: string | { not: string };
        };
      }) => {
        return [...definitions.values()].filter((d) => {
          if (where?.ownerId && d.ownerId !== where.ownerId) return false;
          if (where?.role && d.role !== where.role) return false;
          if (typeof where?.status === "string" && d.status !== where.status) {
            return false;
          }
          if (
            typeof where?.status === "object" &&
            d.status === where.status.not
          ) {
            return false;
          }
          return true;
        });
      },
      findUnique: async ({
        where,
      }: {
        where: {
          id?: string;
          ownerId_idempotencyKey?: { idempotencyKey: string; ownerId: string };
        };
      }) => {
        if (where.id) return definitions.get(where.id) ?? null;
        if (where.ownerId_idempotencyKey) {
          const { idempotencyKey, ownerId } = where.ownerId_idempotencyKey;
          return (
            [...definitions.values()].find(
              (d) =>
                d.ownerId === ownerId && d.idempotencyKey === idempotencyKey,
            ) ?? null
          );
        }
        return null;
      },
      update: async ({
        data,
        where,
      }: {
        data: Record<string, unknown>;
        where: { id: string };
      }) => {
        const existing = definitions.get(where.id);
        if (!existing) {
          throw new Error(`Definition ${where.id} not found`);
        }
        const updated = { ...existing, ...data, updatedAt: new Date() };
        definitions.set(where.id, updated);
        return updated;
      },
      updateMany: async ({
        data,
        where,
      }: {
        data: Record<string, unknown>;
        where: { id: string; revision: number };
      }) => {
        const existing = definitions.get(where.id);
        if (existing && existing.revision === where.revision) {
          definitions.set(where.id, {
            ...existing,
            ...data,
            updatedAt: new Date(),
          });
          return { count: 1 };
        }
        return { count: 0 };
      },
      upsert: async ({
        create,
        update,
        where,
      }: {
        create: Record<string, unknown>;
        update: Record<string, unknown>;
        where: { id: string };
      }) => {
        const existing = definitions.get(where.id);
        const now = new Date();
        const row = existing
          ? { ...existing, ...update, updatedAt: now }
          : { ...create, createdAt: now, updatedAt: now };
        definitions.set(where.id, row);
        return row;
      },
    },
    wanderersContentPlacement: {
      delete: async ({ where }: { where: { id: string } }) => {
        placements.delete(where.id);
      },
      findMany: async ({
        where,
      }: {
        where?: {
          contentId?: string;
          enabled?: boolean;
          id?: { in: string[] };
          ownerId?: string;
          regionId?: string;
        };
      }) => {
        return [...placements.values()].filter((p) => {
          if (where?.ownerId && p.ownerId !== where.ownerId) return false;
          if (where?.contentId && p.contentId !== where.contentId) return false;
          if (where?.regionId && p.regionId !== where.regionId) return false;
          if (where?.enabled !== undefined && p.enabled !== where.enabled) {
            return false;
          }
          if (where?.id?.in && !where.id.in.includes(p.id as string)) {
            return false;
          }
          return true;
        });
      },
      findUnique: async ({
        where,
      }: {
        where: {
          id?: string;
          ownerId_idempotencyKey?: { idempotencyKey: string; ownerId: string };
        };
      }) => {
        if (where.id) return placements.get(where.id) ?? null;
        if (where.ownerId_idempotencyKey) {
          const { idempotencyKey, ownerId } = where.ownerId_idempotencyKey;
          return (
            [...placements.values()].find(
              (p) =>
                p.ownerId === ownerId && p.idempotencyKey === idempotencyKey,
            ) ?? null
          );
        }
        return null;
      },
      upsert: async ({
        create,
        update,
        where,
      }: {
        create: Record<string, unknown>;
        update: Record<string, unknown>;
        where: { id: string };
      }) => {
        const existing = placements.get(where.id);
        const now = new Date();
        const row = existing
          ? { ...existing, ...update, updatedAt: now }
          : { ...create, createdAt: now, updatedAt: now };
        placements.set(where.id, row);
        return row;
      },
    },
    wanderersContentRelease: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const id = data.id as string;
        const row = {
          ...data,
          createdAt: new Date(),
          id,
          updatedAt: new Date(),
        };
        releases.set(id, row);
        return row;
      },
      findFirst: async ({
        orderBy,
        where,
      }: {
        orderBy?: { publishedAt?: string; releaseVersion?: string };
        where: { ownerId?: string; scope?: string; status?: string };
      }) => {
        const filtered = [...releases.values()].filter((r) => {
          if (where.ownerId && r.ownerId !== where.ownerId) return false;
          if (where.scope && r.scope !== where.scope) return false;
          if (where.status && r.status !== where.status) return false;
          return true;
        });
        if (orderBy?.releaseVersion === "desc") {
          filtered.sort(
            (a, b) =>
              (b.releaseVersion as number) - (a.releaseVersion as number),
          );
        } else if (orderBy?.publishedAt === "desc") {
          filtered.sort(
            (a, b) =>
              (b.publishedAt as Date).getTime() -
              (a.publishedAt as Date).getTime(),
          );
        }
        return filtered[0] ?? null;
      },
      findMany: async ({
        where,
      }: {
        where: { ownerId?: string; scope?: string };
      }) => {
        return [...releases.values()]
          .filter(
            (r) =>
              (!where.ownerId || r.ownerId === where.ownerId) &&
              (!where.scope || r.scope === where.scope),
          )
          .sort(
            (a, b) =>
              (b.releaseVersion as number) - (a.releaseVersion as number),
          );
      },
      findUnique: async ({
        where,
      }: {
        where: {
          id?: string;
          ownerId_idempotencyKey?: { idempotencyKey: string; ownerId: string };
        };
      }) => {
        if (where.id) return releases.get(where.id) ?? null;
        if (where.ownerId_idempotencyKey) {
          const { idempotencyKey, ownerId } = where.ownerId_idempotencyKey;
          return (
            [...releases.values()].find(
              (r) =>
                r.ownerId === ownerId && r.idempotencyKey === idempotencyKey,
            ) ?? null
          );
        }
        return null;
      },
      update: async ({
        data,
        where,
      }: {
        data: Record<string, unknown>;
        where: { id: string };
      }) => {
        const existing = releases.get(where.id);
        if (!existing) {
          throw new Error(`Release ${where.id} not found`);
        }
        const updated = { ...existing, ...data, updatedAt: new Date() };
        releases.set(where.id, updated);
        return updated;
      },
    },
    wanderersContentRevision: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const id = `rev-${++seq}`;
        const row = { ...data, createdAt: new Date(), id };
        revisions.set(`${data.contentId}@${data.revision}`, row);
        return row;
      },
      findUnique: async ({
        where,
      }: {
        where: {
          contentId_revision: { contentId: string; revision: number };
        };
      }) => {
        const key = `${where.contentId_revision.contentId}@${where.contentId_revision.revision}`;
        return revisions.get(key) ?? null;
      },
      update: async ({
        data,
        where,
      }: {
        data: Record<string, unknown>;
        where: { id: string };
      }) => {
        for (const [key, row] of revisions) {
          if (row.id === where.id) {
            const updated = { ...row, ...data };
            revisions.set(key, updated);
            return updated;
          }
        }
        throw new Error("revision not found");
      },
    },
  };

  return {
    definitions,
    prisma: { client } as unknown as PrismaService,
    releases,
    revisions,
    seedAsset,
  };
}

function draftInput(override: Record<string, unknown> = {}) {
  const {
    createdAt: _c,
    revision: _r,
    status: _s,
    updatedAt: _u,
    ...rest
  } = THISTLE_BELL_CONTENT_DEFINITION;
  return {
    ...rest,
    ...override,
  };
}

function placementInput(override: Record<string, unknown> = {}) {
  const {
    createdAt: _c,
    revision: _r,
    updatedAt: _u,
    ...rest
  } = THISTLE_BELL_PLACEMENT;
  return {
    ...rest,
    ...override,
  };
}

describe("WanderersContentService", () => {
  test("executes full lifecycle draft -> validated -> approved -> published with valid manifest and checksum", async () => {
    const { prisma, seedAsset } = createFakePrisma();
    seedAsset(OWNER_A, THISTLE_BELL_SOURCE_ASSET.id, THISTLE_BELL_RENDITION.id);
    const service = new WanderersContentService(prisma);

    const draft = await service.saveDraft(OWNER_A, {
      definition: draftInput(),
    });
    expect(draft.revision).toBe(1);
    expect(draft.status).toBe("draft");

    // Cannot approve before validating
    await expect(
      service.approve(OWNER_A, { id: draft.id, revision: 1 }),
    ).rejects.toThrow(ConflictException);

    // Validating promotes draft -> validated
    const validation = await service.validate(OWNER_A, { id: draft.id });
    expect(validation.valid).toBe(true);

    const approved = await service.approve(OWNER_A, {
      expectedRevision: 1,
      id: draft.id,
      revision: 1,
    });
    expect(approved.status).toBe("approved");

    const placement = await service.savePlacement(OWNER_A, {
      placement: placementInput({ contentRevision: 1 }),
    });
    expect(placement.revision).toBe(1);

    const manifest = await service.publishRelease(OWNER_A, {
      idempotencyKey: "pub-1",
      label: "Release 1",
    });
    expect(manifest.releaseVersion).toBe(1);
    expect(manifest.previousReleaseId).toBeNull();
    expect(/^[0-9a-f]{64}$/.test(manifest.checksum ?? "")).toBe(true);
    expect(validateReleaseManifest(manifest).valid).toBe(true);

    // Idempotent publish returns exact same release without bumping version
    const retry = await service.publishRelease(OWNER_A, {
      idempotencyKey: "pub-1",
      label: "Release 1",
    });
    expect(retry.releaseId).toBe(manifest.releaseId);

    const after = await service.get(OWNER_A, { id: draft.id });
    expect(after.definition.status).toBe("published");
  });

  test("rejects forbidden payloads and enforces optimistic revision conflicts", async () => {
    const { prisma, seedAsset } = createFakePrisma();
    seedAsset(OWNER_A, THISTLE_BELL_SOURCE_ASSET.id, THISTLE_BELL_RENDITION.id);
    const service = new WanderersContentService(prisma);

    await expect(
      service.saveDraft(OWNER_A, {
        definition: draftInput({
          description: "<script>alert(1)</script>",
        }),
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.saveDraft(OWNER_A, {
        definition: draftInput({ status: "approved" }),
      }),
    ).rejects.toThrow(BadRequestException);

    const rev1 = await service.saveDraft(OWNER_A, {
      definition: draftInput(),
    });
    const rev2 = await service.saveDraft(OWNER_A, {
      definition: draftInput({ name: "Thistle Bell v2" }),
      expectedRevision: rev1.revision,
    });
    expect(rev2.revision).toBe(2);

    await expect(
      service.saveDraft(OWNER_A, {
        definition: draftInput({ name: "Stale write" }),
        expectedRevision: 1,
      }),
    ).rejects.toThrow(ConflictException);
  });

  test("supports art replacement in v2 and atomic rollback back to v1 without re-uploading art", async () => {
    const { prisma, seedAsset } = createFakePrisma();
    seedAsset(OWNER_A, THISTLE_BELL_SOURCE_ASSET.id, THISTLE_BELL_RENDITION.id);
    seedAsset(OWNER_A, "src-thistle-v2", "rnd-thistle-v2", "b".repeat(64));
    const service = new WanderersContentService(prisma);

    // Publish v1 with original art
    await service.saveDraft(OWNER_A, { definition: draftInput() });
    await service.validate(OWNER_A, { id: THISTLE_BELL_CONTENT_DEFINITION.id });
    await service.approve(OWNER_A, {
      id: THISTLE_BELL_CONTENT_DEFINITION.id,
      revision: 1,
    });
    await service.savePlacement(OWNER_A, {
      placement: placementInput({ contentRevision: 1 }),
    });
    const rel1 = await service.publishRelease(OWNER_A, { label: "v1" });

    // Save rev 2 with replacement art
    await service.saveDraft(OWNER_A, {
      definition: draftInput({
        sourceAssetIds: ["src-thistle-v2"],
        visualSet: {
          ...THISTLE_BELL_CONTENT_DEFINITION.visualSet,
          fallbackIconRenditionId: "rnd-thistle-v2",
          slots: THISTLE_BELL_CONTENT_DEFINITION.visualSet.slots.map((s) => ({
            ...s,
            renditionId: "rnd-thistle-v2",
          })),
        },
      }),
      expectedRevision: 1,
    });

    // Draft preview shows rev 2 without mutating rel1
    const preview = await service.previewResolve(OWNER_A, {
      includeDrafts: true,
    });
    expect(preview.source).toBe("draft-preview");
    expect(preview.manifest.definitions[0]?.revision).toBe(2);

    const rel1StillIntact = await service.getRelease(OWNER_A, {
      releaseId: rel1.releaseId,
    });
    expect(rel1StillIntact.definitions[0]?.revision).toBe(1);

    // Validate, approve, and publish v2
    await service.validate(OWNER_A, {
      id: THISTLE_BELL_CONTENT_DEFINITION.id,
      revision: 2,
    });
    await service.approve(OWNER_A, {
      id: THISTLE_BELL_CONTENT_DEFINITION.id,
      revision: 2,
    });
    await service.savePlacement(OWNER_A, {
      expectedRevision: 1,
      placement: placementInput({ contentRevision: 2 }),
    });
    const rel2 = await service.publishRelease(OWNER_A, {
      definitionRefs: [{ id: THISTLE_BELL_CONTENT_DEFINITION.id, revision: 2 }],
      label: "v2",
    });
    expect(rel2.previousReleaseId).toBe(rel1.releaseId);
    expect(rel2.renditions[0]?.id).toBe("rnd-thistle-v2");

    // Roll back to v1
    const rollback = await service.rollbackRelease(OWNER_A, {
      reason: "Revert art swap",
      targetReleaseId: rel1.releaseId,
    });
    expect(rollback.activeReleaseId).toBe(rel1.releaseId);
    expect(rollback.previousReleaseId).toBe(rel2.releaseId);

    const resolved = await service.previewResolve(OWNER_A, {});
    expect(resolved.manifest.releaseId).toBe(rel1.releaseId);
    expect(resolved.manifest.renditions[0]?.id).toBe(THISTLE_BELL_RENDITION.id);
  });

  test("enforces owner isolation across definitions and releases", async () => {
    const { prisma, seedAsset } = createFakePrisma();
    seedAsset(OWNER_A, THISTLE_BELL_SOURCE_ASSET.id, THISTLE_BELL_RENDITION.id);
    const service = new WanderersContentService(prisma);

    const draft = await service.saveDraft(OWNER_A, {
      definition: draftInput(),
    });
    await expect(service.get(OWNER_B, { id: draft.id })).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.validate(OWNER_B, { id: draft.id })).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      service.approve(OWNER_B, { id: draft.id, revision: 1 }),
    ).rejects.toThrow(ForbiddenException);
    await expect(service.archive(OWNER_B, { id: draft.id })).rejects.toThrow(
      ForbiddenException,
    );
  });
});
