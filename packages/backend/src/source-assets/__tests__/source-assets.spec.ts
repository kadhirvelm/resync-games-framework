import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from "@nestjs/common";
import sharp from "sharp";
import type { PrismaService } from "src/database/prisma.service";
import {
  getPrivateAssetsRootPath,
  resolveSafeStoragePath,
} from "src/library/privateAssetsRoot";
import {
  MAX_SOURCE_IMAGE_BYTES,
  validateAndInspectImage,
} from "../imageProcessing";
import { SourceAssetsService } from "../sourceAssets.service";

const OWNER_A = "11111111-1111-4111-8111-111111111111";
const OWNER_B = "22222222-2222-4222-8222-222222222222";

interface StoredAsset {
  accessScope: string;
  byteSize: number;
  contentHash: string;
  createdAt: Date;
  hasAlpha: boolean;
  height: number;
  id: string;
  idempotencyKey: string | null;
  metadata: unknown;
  mimeType: string;
  notes: string | null;
  origin: string;
  originalFilename: string;
  originalStorageKey: string;
  ownerId: string;
  revision: number;
  tags: string[];
  title: string;
  updatedAt: Date;
  width: number;
}

interface StoredRendition {
  attribution: string | null;
  byteSize: number;
  createdAt: Date;
  height: number;
  id: string;
  idempotencyKey: string | null;
  mimeType: string;
  outputHash: string;
  provenance: unknown;
  publicUrl: string;
  purpose: string;
  revision: number;
  sourceAssetId: string;
  sourceRevision: number;
  storageKey: string;
  transformSettings: unknown;
  updatedAt: Date;
  width: number;
}

function createFakePrisma() {
  const assets = new Map<string, StoredAsset>();
  const renditions = new Map<string, StoredRendition>();
  const definitions: Array<{
    id: string;
    renditionIds: string[];
    sourceAssetIds: string[];
  }> = [];
  const releases: Array<{
    id: string;
    renditionIds: string[];
    sourceAssetIds: string[];
  }> = [];
  let seq = 0;

  const client: Record<string, unknown> = {
    $transaction: async <T>(fn: (tx: typeof client) => Promise<T>) =>
      fn(client),
    assetRendition: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const id = (data.id as string) ?? `rnd-${++seq}`;
        const row: StoredRendition = {
          attribution: (data.attribution as string | null) ?? null,
          byteSize: data.byteSize as number,
          createdAt: new Date(),
          height: data.height as number,
          id,
          idempotencyKey: (data.idempotencyKey as string | null) ?? null,
          mimeType: data.mimeType as string,
          outputHash: data.outputHash as string,
          provenance: data.provenance ?? null,
          publicUrl: data.publicUrl as string,
          purpose: data.purpose as string,
          revision: (data.revision as number) ?? 1,
          sourceAssetId: data.sourceAssetId as string,
          sourceRevision: (data.sourceRevision as number) ?? 1,
          storageKey: data.storageKey as string,
          transformSettings: data.transformSettings ?? {},
          updatedAt: new Date(),
          width: data.width as number,
        };
        renditions.set(id, row);
        return row;
      },
      findUnique: async ({
        where,
      }: {
        where: {
          sourceAssetId_idempotencyKey?: {
            idempotencyKey: string;
            sourceAssetId: string;
          };
        };
      }) => {
        const key = where.sourceAssetId_idempotencyKey;
        if (!key) return null;
        return (
          [...renditions.values()].find(
            (r) =>
              r.sourceAssetId === key.sourceAssetId &&
              r.idempotencyKey === key.idempotencyKey,
          ) ?? null
        );
      },
    },
    sourceAsset: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const id = data.id as string;
        const row: StoredAsset = {
          accessScope: data.accessScope as string,
          byteSize: data.byteSize as number,
          contentHash: data.contentHash as string,
          createdAt: new Date(),
          hasAlpha: Boolean(data.hasAlpha),
          height: data.height as number,
          id,
          idempotencyKey: (data.idempotencyKey as string | null) ?? null,
          metadata: data.metadata ?? null,
          mimeType: data.mimeType as string,
          notes: null,
          origin: data.origin as string,
          originalFilename: data.originalFilename as string,
          originalStorageKey: data.originalStorageKey as string,
          ownerId: data.ownerId as string,
          revision: (data.revision as number) ?? 1,
          tags: (data.tags as string[]) ?? [],
          title: data.title as string,
          updatedAt: new Date(),
          width: data.width as number,
        };
        assets.set(id, row);
        return row;
      },
      delete: async ({ where }: { where: { id: string } }) => {
        const removed = assets.get(where.id);
        assets.delete(where.id);
        for (const [rid, r] of renditions) {
          if (r.sourceAssetId === where.id) {
            renditions.delete(rid);
          }
        }
        return removed;
      },
      findMany: async ({
        where,
      }: {
        where?: {
          OR?: Array<{ accessScope?: string; ownerId?: string }>;
          accessScope?: string;
          ownerId?: string;
        };
      }) => {
        const rows = [...assets.values()].filter((asset) => {
          if (where?.ownerId && asset.ownerId !== where.ownerId) {
            return false;
          }
          if (where?.accessScope && asset.accessScope !== where.accessScope) {
            return false;
          }
          if (where?.OR) {
            return where.OR.some(
              (clause) =>
                (clause.ownerId && asset.ownerId === clause.ownerId) ||
                (clause.accessScope &&
                  asset.accessScope === clause.accessScope),
            );
          }
          return true;
        });
        return rows.map((asset) => ({
          ...asset,
          renditions: [...renditions.values()].filter(
            (r) => r.sourceAssetId === asset.id,
          ),
        }));
      },
      findUnique: async ({
        include,
        where,
      }: {
        include?: { renditions?: boolean | object };
        where: {
          id?: string;
          ownerId_contentHash?: { contentHash: string; ownerId: string };
          ownerId_idempotencyKey?: { idempotencyKey: string; ownerId: string };
        };
      }) => {
        let found: StoredAsset | undefined;
        if (where.id) {
          found = assets.get(where.id);
        } else if (where.ownerId_contentHash) {
          const { contentHash, ownerId } = where.ownerId_contentHash;
          found = [...assets.values()].find(
            (a) => a.ownerId === ownerId && a.contentHash === contentHash,
          );
        } else if (where.ownerId_idempotencyKey) {
          const { idempotencyKey, ownerId } = where.ownerId_idempotencyKey;
          found = [...assets.values()].find(
            (a) => a.ownerId === ownerId && a.idempotencyKey === idempotencyKey,
          );
        }
        if (!found) return null;
        if (include?.renditions) {
          return {
            ...found,
            renditions: [...renditions.values()].filter(
              (r) => r.sourceAssetId === found.id,
            ),
          };
        }
        return found;
      },
    },
    wanderersContentDefinition: {
      findFirst: async ({
        where,
      }: {
        where: {
          OR?: Array<{
            renditionIds?: { hasSome: string[] };
            sourceAssetIds?: { has: string };
          }>;
        };
      }) => {
        return (
          definitions.find((def) =>
            (where.OR ?? []).some(
              (clause) =>
                (clause.sourceAssetIds &&
                  def.sourceAssetIds.includes(clause.sourceAssetIds.has)) ||
                clause.renditionIds?.hasSome.some((rid) =>
                  def.renditionIds.includes(rid),
                ),
            ),
          ) ?? null
        );
      },
    },
    wanderersContentRelease: {
      findFirst: async ({
        where,
      }: {
        where: {
          OR?: Array<{
            renditionIds?: { hasSome: string[] };
            sourceAssetIds?: { has: string };
          }>;
        };
      }) => {
        return (
          releases.find((rel) =>
            (where.OR ?? []).some(
              (clause) =>
                (clause.sourceAssetIds &&
                  rel.sourceAssetIds.includes(clause.sourceAssetIds.has)) ||
                clause.renditionIds?.hasSome.some((rid) =>
                  rel.renditionIds.includes(rid),
                ),
            ),
          ) ?? null
        );
      },
    },
  };

  return {
    assets,
    definitions,
    prisma: { client } as unknown as PrismaService,
    releases,
    renditions,
  };
}

/** Creates a 64×64 white-paper PNG with a dark teal square drawn in the center. */
async function createPaperDrawingPng(color = { b: 90, g: 130, r: 40 }) {
  const width = 64;
  const height = 64;
  const raw = Buffer.alloc(width * height * 4, 255);
  for (let y = 16; y < 48; y += 1) {
    for (let x = 16; x < 48; x += 1) {
      const idx = (y * width + x) * 4;
      raw[idx] = color.r;
      raw[idx + 1] = color.g;
      raw[idx + 2] = color.b;
      raw[idx + 3] = 255;
    }
  }
  return sharp(raw, { raw: { channels: 4, height, width } })
    .png()
    .toBuffer();
}

async function exists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

describe("SourceAssetsService", () => {
  let tempRoot: string;
  let privateRoot: string;
  let publicRoot: string;
  let prevPrivateEnv: string | undefined;
  let prevPublicEnv: string | undefined;

  beforeEach(async () => {
    tempRoot = await mkdtemp(join(tmpdir(), "resync-source-assets-"));
    privateRoot = join(tempRoot, "private");
    publicRoot = join(tempRoot, "public");
    prevPrivateEnv = process.env.PRIVATE_ASSETS_ROOT;
    prevPublicEnv = process.env.PUBLIC_ASSETS_ROOT;
    process.env.PRIVATE_ASSETS_ROOT = privateRoot;
    process.env.PUBLIC_ASSETS_ROOT = publicRoot;
  });

  afterEach(async () => {
    if (prevPrivateEnv === undefined) {
      delete process.env.PRIVATE_ASSETS_ROOT;
    } else {
      process.env.PRIVATE_ASSETS_ROOT = prevPrivateEnv;
    }
    if (prevPublicEnv === undefined) {
      delete process.env.PUBLIC_ASSETS_ROOT;
    } else {
      process.env.PUBLIC_ASSETS_ROOT = prevPublicEnv;
    }
    await rm(tempRoot, { force: true, recursive: true });
  });

  test("ingests real PNG privately and publishes initial original-normalized rendition", async () => {
    const { prisma } = createFakePrisma();
    const service = new SourceAssetsService(prisma);
    const png = await createPaperDrawingPng();

    const asset = await service.ingest(OWNER_A, {
      accessScope: "private",
      contentBase64: png.toString("base64"),
      origin: "drawing",
      originalFilename: "../sketch?.png",
      tags: ["thistle", "thistle", "sketch"],
    });

    expect(asset.mimeType).toBe("image/png");
    expect(asset.width).toBe(64);
    expect(asset.height).toBe(64);
    expect(asset.byteSize).toBe(png.length);
    expect(asset.tags).toEqual(["thistle", "sketch"]);
    expect(asset.originalFilename).toBe("sketch_.png");

    // Original must exist ONLY in PRIVATE_ASSETS_ROOT, never in PUBLIC_ASSETS_ROOT.
    const privatePath = join(privateRoot, asset.storageKey);
    expect(await exists(privatePath)).toBe(true);
    expect(await exists(join(publicRoot, asset.storageKey))).toBe(false);

    const fetched = await service.get(OWNER_A, { id: asset.id });
    expect(fetched.renditions).toHaveLength(1);
    const initial = fetched.renditions[0];
    if (!initial) {
      throw new Error("Expected initial rendition to exist.");
    }
    expect(initial.purpose).toBe("original-normalized");
    expect(initial.publicUrl).toBe(`/static/${initial.storageKey}`);
    expect(await exists(join(publicRoot, initial.storageKey))).toBe(true);
  });

  test("deduplicates identical bytes per owner and rejects conflicting idempotencyKey", async () => {
    const { prisma } = createFakePrisma();
    const service = new SourceAssetsService(prisma);
    const pngA = await createPaperDrawingPng({ b: 90, g: 130, r: 40 });
    const pngB = await createPaperDrawingPng({ b: 10, g: 20, r: 200 });

    const first = await service.ingest(OWNER_A, {
      accessScope: "private",
      contentBase64: pngA.toString("base64"),
      idempotencyKey: "key-1",
      origin: "drawing",
      originalFilename: "a.png",
    });
    const dupByHash = await service.ingest(OWNER_A, {
      accessScope: "private",
      contentBase64: pngA.toString("base64"),
      origin: "drawing",
      originalFilename: "a-copy.png",
    });
    expect(dupByHash.id).toBe(first.id);

    // Same idempotency key with different bytes -> 409 Conflict
    await expect(
      service.ingest(OWNER_A, {
        accessScope: "private",
        contentBase64: pngB.toString("base64"),
        idempotencyKey: "key-1",
        origin: "drawing",
        originalFilename: "b.png",
      }),
    ).rejects.toThrow(ConflictException);
  });

  test("rejects SVG, HTML, GIF, malformed bytes, data URLs, and oversized images", async () => {
    const { prisma } = createFakePrisma();
    const service = new SourceAssetsService(prisma);

    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>',
    );
    const html = Buffer.from("<!doctype html><html><body>hi</body></html>");
    const gif = Buffer.from(
      "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
      "base64",
    );
    const garbage = Buffer.from("not an image at all");

    for (const bad of [svg, html, gif, garbage]) {
      await expect(
        service.ingest(OWNER_A, {
          accessScope: "private",
          contentBase64: bad.toString("base64"),
          origin: "upload",
          originalFilename: "bad.png",
        }),
      ).rejects.toThrow(BadRequestException);
    }

    const validPng = await createPaperDrawingPng();
    await expect(
      service.ingest(OWNER_A, {
        accessScope: "private",
        contentBase64: `data:image/png;base64,${validPng.toString("base64")}`,
        origin: "upload",
        originalFilename: "dataurl.png",
      }),
    ).rejects.toThrow(BadRequestException);

    // Over 15 MiB rejected cleanly
    const tooLarge = Buffer.alloc(MAX_SOURCE_IMAGE_BYTES + 1, 0);
    await expect(validateAndInspectImage(tooLarge)).rejects.toThrow(
      BadRequestException,
    );
  });

  test("creates non-destructive crop + paper-background-removed rendition while keeping original intact", async () => {
    const { prisma } = createFakePrisma();
    const service = new SourceAssetsService(prisma);
    const png = await createPaperDrawingPng();

    const asset = await service.ingest(OWNER_A, {
      accessScope: "shared",
      contentBase64: png.toString("base64"),
      origin: "drawing",
      originalFilename: "thistle.png",
    });

    const rendition = await service.createRendition(OWNER_A, {
      idempotencyKey: "cutout-1",
      purpose: "cutout",
      sourceAssetId: asset.id,
      transforms: {
        crop: { height: 48, width: 48, x: 8, y: 8 },
        flipX: true,
        maxDimension: 32,
        padding: { bottom: 4, left: 4, right: 4, top: 4 },
        removePaperBg: { enabled: true, feather: 4, threshold: 235 },
      },
    });

    expect(rendition.mimeType).toBe("image/png");
    expect(rendition.width).toBe(32);
    expect(rendition.height).toBe(32);
    expect(rendition.publicUrl).toBe(
      `/static/source-renditions/${asset.id}/${rendition.sha256}.png`,
    );

    const renderedBytes = await readFile(
      join(publicRoot, rendition.storageKey),
    );
    const { data, info } = await sharp(renderedBytes)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    // Top-left corner (padding/paper area) must be fully transparent.
    expect(data[3]).toBe(0);
    // Center pixel (dark teal drawing ink) must remain opaque.
    const centerIdx =
      (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) *
      info.channels;
    expect(data[centerIdx + 3]).toBe(255);

    // Private original remains byte-for-byte unchanged.
    const original = await service.getOriginal(OWNER_A, asset.id);
    expect(original.buffer.equals(png)).toBe(true);

    // Idempotent retry returns the same rendition.
    const retry = await service.createRendition(OWNER_A, {
      idempotencyKey: "cutout-1",
      purpose: "cutout",
      sourceAssetId: asset.id,
      transforms: {
        crop: { height: 48, width: 48, x: 8, y: 8 },
        flipX: true,
        maxDimension: 32,
        padding: { bottom: 4, left: 4, right: 4, top: 4 },
        removePaperBg: { enabled: true, feather: 4, threshold: 235 },
      },
    });
    expect(retry.id).toBe(rendition.id);

    // Conflicting idempotency key fails with 409.
    await expect(
      service.createRendition(OWNER_A, {
        idempotencyKey: "cutout-1",
        purpose: "icon",
        sourceAssetId: asset.id,
        transforms: { maxDimension: 16 },
      }),
    ).rejects.toThrow(ConflictException);
  });

  test("enforces owner isolation across private reads, originals, renditions, and deletes", async () => {
    const { prisma } = createFakePrisma();
    const service = new SourceAssetsService(prisma);
    const png = await createPaperDrawingPng();

    const asset = await service.ingest(OWNER_A, {
      accessScope: "private",
      contentBase64: png.toString("base64"),
      origin: "drawing",
      originalFilename: "secret.png",
    });

    const otherList = await service.list(OWNER_B, {});
    expect(otherList.assets).toHaveLength(0);

    await expect(service.get(OWNER_B, { id: asset.id })).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.getOriginal(OWNER_B, asset.id)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      service.createRendition(OWNER_B, {
        purpose: "icon",
        sourceAssetId: asset.id,
        transforms: {},
      }),
    ).rejects.toThrow(ForbiddenException);
    await expect(service.delete(OWNER_B, { id: asset.id })).rejects.toThrow(
      ForbiddenException,
    );
  });

  test("blocks delete when referenced by a content definition or release, then deletes cleanly when unreferenced", async () => {
    const { definitions, prisma, releases } = createFakePrisma();
    const service = new SourceAssetsService(prisma);
    const png = await createPaperDrawingPng();

    const asset = await service.ingest(OWNER_A, {
      accessScope: "private",
      contentBase64: png.toString("base64"),
      origin: "drawing",
      originalFilename: "linked.png",
    });
    const fetched = await service.get(OWNER_A, { id: asset.id });
    const initialRendition = fetched.renditions[0];
    if (!initialRendition) {
      throw new Error("Expected initial rendition to exist.");
    }
    const renditionId = initialRendition.id;

    // Referenced by a content definition -> 409 ASSET_REFERENCED
    definitions.push({
      id: "cnt-1",
      renditionIds: [renditionId],
      sourceAssetIds: [],
    });
    await expect(service.delete(OWNER_A, { id: asset.id })).rejects.toThrow(
      ConflictException,
    );

    // Referenced by a release -> 409 ASSET_REFERENCED
    definitions.length = 0;
    releases.push({
      id: "rel-1",
      renditionIds: [],
      sourceAssetIds: [asset.id],
    });
    await expect(service.delete(OWNER_A, { id: asset.id })).rejects.toThrow(
      ConflictException,
    );

    // Unreferenced -> deletes DB rows and cleans up disk files
    releases.length = 0;
    const deleted = await service.delete(OWNER_A, { id: asset.id });
    expect(deleted).toEqual({ deleted: true, id: asset.id });
    expect(await exists(join(privateRoot, asset.storageKey))).toBe(false);
    expect(await exists(join(publicRoot, initialRendition.storageKey))).toBe(
      false,
    );
  });

  test("rejects overlapping private/public roots and path traversal storage keys", () => {
    process.env.PRIVATE_ASSETS_ROOT = join(publicRoot, "nested");
    expect(() => getPrivateAssetsRootPath()).toThrow();

    process.env.PRIVATE_ASSETS_ROOT = privateRoot;
    expect(() =>
      resolveSafeStoragePath(privateRoot, "../escape.png"),
    ).toThrow();
    expect(() => resolveSafeStoragePath(privateRoot, "/etc/passwd")).toThrow();
  });
});
