import { describe, expect, test } from "bun:test";
import type {
  AssetRenditionRecord,
  SourceAssetRecord,
} from "@resync-game-framework/api";
import {
  applyPrepPreset,
  arePrepStatesEqual,
  buildArtQualityWarnings,
  buildTagsWithRole,
  buildWanderersImportHref,
  bytesToBase64,
  clampCropRect,
  computeOutputDimensions,
  computeSliceGridCells,
  createBatchQueueItem,
  createDefaultPrepState,
  extractRoleFromTags,
  fileToRawBase64,
  formatByteSize,
  formatSourceServiceError,
  getRenditionsForAsset,
  getRetryableBatchItems,
  isSupportedSourceMimeType,
  MAX_SOURCE_IMAGE_BYTES,
  markBatchItemFailed,
  markBatchItemSucceeded,
  markBatchItemUploading,
  normalizePadding,
  normalizeRemovePaperBg,
  normalizeSliceGrid,
  pickPrimaryRendition,
  popPrepHistory,
  pushPrepHistory,
  removeBatchQueueItem,
  resolveSourceRenditionUrl,
  stripDataUrlPrefix,
  toRenditionTransforms,
  updateBatchItemRole,
  validateImageDimensions,
  validateSourceFileBasics,
} from "../sourceAssetPrepUtils";

const SAMPLE_ASSET: SourceAssetRecord = {
  accessScope: "private",
  byteSize: 4096,
  createdAt: "2026-04-01T10:00:00.000Z",
  height: 128,
  id: "src-1",
  mimeType: "image/png",
  origin: "drawing",
  originalFilename: "thistle-bell.png",
  revision: 1,
  sha256: "abc123",
  storageKey: "source-originals/src-1.png",
  tags: ["role:icon", "herb"],
  updatedAt: "2026-04-01T10:00:00.000Z",
  width: 128,
};

const SAMPLE_RENDITIONS: AssetRenditionRecord[] = [
  {
    byteSize: 2048,
    createdAt: "2026-04-01T10:01:00.000Z",
    height: 128,
    id: "rnd-norm",
    mimeType: "image/png",
    provenance: {
      createdAt: "2026-04-01T10:01:00.000Z",
      pipelineVersion: "1",
      sourceAssetId: "src-1",
      sourceSha256: "abc123",
    },
    publicUrl: "/static/source-renditions/src-1/norm.png",
    purpose: "original-normalized",
    revision: 1,
    sha256: "def456",
    sourceAssetId: "src-1",
    storageKey: "source-renditions/src-1/norm.png",
    transforms: {},
    width: 128,
  },
  {
    byteSize: 1800,
    createdAt: "2026-04-01T10:05:00.000Z",
    height: 144,
    id: "rnd-cutout",
    mimeType: "image/png",
    provenance: {
      createdAt: "2026-04-01T10:05:00.000Z",
      pipelineVersion: "1",
      sourceAssetId: "src-1",
      sourceSha256: "abc123",
    },
    publicUrl: "/static/source-renditions/src-1/cutout.png",
    purpose: "cutout",
    revision: 1,
    sha256: "ghi789",
    sourceAssetId: "src-1",
    storageKey: "source-renditions/src-1/cutout.png",
    transforms: { flipX: true },
    width: 144,
  },
  {
    byteSize: 1200,
    createdAt: "2026-04-01T10:06:00.000Z",
    height: 64,
    id: "rnd-other",
    mimeType: "image/png",
    provenance: {
      createdAt: "2026-04-01T10:06:00.000Z",
      pipelineVersion: "1",
      sourceAssetId: "src-other",
      sourceSha256: "zzz",
    },
    publicUrl: "/static/source-renditions/src-other/icon.png",
    purpose: "icon",
    revision: 1,
    sha256: "jjj",
    sourceAssetId: "src-other",
    storageKey: "source-renditions/src-other/icon.png",
    transforms: {},
    width: 64,
  },
];

describe("base64 and file validation helpers", () => {
  test("stripDataUrlPrefix removes data URI header and whitespace", () => {
    expect(stripDataUrlPrefix("data:image/png;base64, AA BB \n CC==")).toBe(
      "AABBCC==",
    );
    expect(stripDataUrlPrefix("iVBORw0KGgo=")).toBe("iVBORw0KGgo=");
  });

  test("bytesToBase64 and fileToRawBase64 emit raw base64 without data prefix", async () => {
    expect(bytesToBase64(new Uint8Array([]))).toBe("");
    const encoded = bytesToBase64(new TextEncoder().encode("hello art"));
    expect(encoded).toBe("aGVsbG8gYXJ0");

    const file = new File(["png-bytes"], "sketch.png", { type: "image/png" });
    const rawBase64 = await fileToRawBase64(file);
    expect(rawBase64).toBe(btoa("png-bytes"));
    expect(rawBase64.startsWith("data:")).toBe(false);
  });

  test("isSupportedSourceMimeType allows png, jpeg, and webp only", () => {
    expect(isSupportedSourceMimeType("image/png")).toBe(true);
    expect(isSupportedSourceMimeType("image/jpeg")).toBe(true);
    expect(isSupportedSourceMimeType("image/webp")).toBe(true);
    expect(isSupportedSourceMimeType("image/svg+xml")).toBe(false);
    expect(isSupportedSourceMimeType("text/plain")).toBe(false);
  });

  test("validateSourceFileBasics rejects invalid mime, empty, and oversized files", () => {
    expect(
      validateSourceFileBasics({
        name: "ok.png",
        size: 120,
        type: "image/png",
      }),
    ).toBeNull();
    expect(
      validateSourceFileBasics({
        name: "vec.svg",
        size: 120,
        type: "image/svg+xml",
      }),
    ).toContain("PNG, JPEG, or WebP");
    expect(
      validateSourceFileBasics({
        name: "empty.png",
        size: 0,
        type: "image/png",
      }),
    ).toContain("empty");
    expect(
      validateSourceFileBasics({
        name: "huge.webp",
        size: MAX_SOURCE_IMAGE_BYTES + 1,
        type: "image/webp",
      }),
    ).toContain("exceeds");
  });

  test("validateImageDimensions enforces finite bounds 1..4096", () => {
    expect(validateImageDimensions(256, 256)).toBeNull();
    expect(validateImageDimensions(0, 100)).not.toBeNull();
    expect(validateImageDimensions(5000, 100)).not.toBeNull();
    expect(validateImageDimensions(Number.NaN, 100)).not.toBeNull();
  });
});

describe("crop, padding, background removal, presets, and slice math", () => {
  test("clampCropRect keeps crop inside source bounds with positive dimensions", () => {
    expect(
      clampCropRect({ height: 500, width: 500, x: 100, y: 120 }, 200, 180),
    ).toEqual({ height: 60, width: 100, x: 100, y: 120 });
    expect(
      clampCropRect({ height: 0, width: -5, x: -10, y: 999 }, 100, 100),
    ).toEqual({ height: 1, width: 1, x: 0, y: 99 });
  });

  test("normalizePadding, normalizeRemovePaperBg, and normalizeSliceGrid clamp values", () => {
    expect(
      normalizePadding({ bottom: 9999, left: -2, right: 4.6, top: Number.NaN }),
    ).toEqual({ bottom: 4096, left: 0, right: 5, top: 0 });
    expect(
      normalizeRemovePaperBg({ enabled: true, feather: 400, threshold: -5 }),
    ).toEqual({ enabled: true, feather: 255, threshold: 0 });
    expect(normalizeSliceGrid({ cols: 0, rows: 99 })).toEqual({
      cols: 1,
      rows: 64,
    });
  });

  test("default prep state emits empty transform payload to preserve exact drawing", () => {
    const state = createDefaultPrepState(128, 96);
    expect(state.removePaperBg.enabled).toBe(false);
    expect(state.flipX).toBe(false);
    expect(toRenditionTransforms(state, 128, 96)).toEqual({});
    expect(computeOutputDimensions(state, 128, 96)).toEqual({
      height: 96,
      width: 128,
    });
  });

  test("applyPrepPreset configures square icons, paper cutout, and sprite sheets", () => {
    const exact = applyPrepPreset("exact", 100, 60);
    expect(exact.purpose).toBe("original-normalized");
    expect(exact.removePaperBg.enabled).toBe(false);

    const icon = applyPrepPreset("icon-square", 100, 60);
    expect(icon.purpose).toBe("icon");
    const iconOut = computeOutputDimensions(icon, 100, 60);
    expect(iconOut.width).toBe(iconOut.height);

    const cutout = applyPrepPreset("paper-cutout", 100, 100);
    expect(cutout.removePaperBg.enabled).toBe(true);
    expect(toRenditionTransforms(cutout, 100, 100).removePaperBg?.enabled).toBe(
      true,
    );

    const sheet4 = applyPrepPreset("sheet-4x1", 256, 64);
    expect(sheet4.sliceGrid).toEqual({ cols: 4, rows: 1 });
    expect(toRenditionTransforms(sheet4, 256, 64).sliceGrid).toEqual({
      cols: 4,
      rows: 1,
    });

    const sheet2x2 = applyPrepPreset("sheet-2x2", 128, 128);
    expect(sheet2x2.sliceGrid).toEqual({ cols: 2, rows: 2 });
  });

  test("computeSliceGridCells partitions dimensions without rounding gaps", () => {
    const cells = computeSliceGridCells(101, 50, { cols: 4, rows: 2 });
    expect(cells).toHaveLength(8);
    const firstRowWidth = cells
      .filter((cell) => cell.row === 0)
      .reduce((sum, cell) => sum + cell.width, 0);
    const firstColHeight = cells
      .filter((cell) => cell.col === 0)
      .reduce((sum, cell) => sum + cell.height, 0);
    expect(firstRowWidth).toBe(101);
    expect(firstColHeight).toBe(50);
    expect(cells[7]?.index).toBe(7);
  });

  test("arePrepStatesEqual compares every non-destructive field", () => {
    const a = createDefaultPrepState(64, 64);
    const b = createDefaultPrepState(64, 64);
    expect(arePrepStatesEqual(a, b)).toBe(true);
    b.flipX = true;
    expect(arePrepStatesEqual(a, b)).toBe(false);
  });
});

describe("art quality warnings and undo history", () => {
  test("buildArtQualityWarnings flags tiny icons, flat scans, aspect ratios, clipping, and small slice cells", () => {
    const tinyState = createDefaultPrepState(24, 24);
    const tinyWarnings = buildArtQualityWarnings({
      height: 24,
      mimeType: "image/jpeg",
      prep: tinyState,
      width: 24,
    });
    expect(tinyWarnings.map((w) => w.code)).toContain("tiny-icon");
    expect(tinyWarnings.map((w) => w.code)).toContain("flat-scan-background");

    const wideState = {
      ...createDefaultPrepState(400, 40),
      crop: { height: 20, width: 100, x: 10, y: 5 },
      sliceGrid: { cols: 8, rows: 2 },
    };
    const wideWarnings = buildArtQualityWarnings({
      height: 40,
      mimeType: "image/png",
      prep: wideState,
      width: 400,
    });
    expect(wideWarnings.map((w) => w.code)).toContain("extreme-aspect-ratio");
    expect(wideWarnings.map((w) => w.code)).toContain("clipping-risk");
    expect(wideWarnings.map((w) => w.code)).toContain("tiny-slice-cell");
  });

  test("pushPrepHistory and popPrepHistory maintain a bounded immutable stack", () => {
    const s1 = createDefaultPrepState(64, 64);
    const s2 = { ...s1, flipX: true };
    const s3 = { ...s2, purpose: "icon" as const };
    let stack = pushPrepHistory([], s1, 2);
    stack = pushPrepHistory(stack, s2, 2);
    stack = pushPrepHistory(stack, s3, 2);
    expect(stack).toHaveLength(2);

    const popped = popPrepHistory(stack);
    expect(popped.current?.purpose).toBe("icon");
    expect(popped.stack).toHaveLength(1);

    const popped2 = popPrepHistory(popped.stack);
    expect(popped2.current?.flipX).toBe(true);
    expect(popPrepHistory([]).current).toBeNull();
  });
});

describe("batch queue helpers", () => {
  test("supports role updates, failure tracking, retry selection, success, and removal", () => {
    const fileA = new File(["a"], "a.png", { type: "image/png" });
    const fileB = new File(["b"], "b.png", { type: "image/png" });
    let items = [
      createBatchQueueItem(fileA, "icon", "item-a"),
      createBatchQueueItem(fileB, "sheet", "item-b"),
    ];
    items = updateBatchItemRole(items, "item-a", "pose");
    expect(items[0]?.role).toBe("pose");

    items = markBatchItemUploading(items, "item-a");
    expect(items[0]?.status).toBe("uploading");

    items = markBatchItemFailed(items, "item-a", "network down");
    expect(items[0]?.status).toBe("failed");
    expect(items[0]?.errorMessage).toBe("network down");

    items = markBatchItemSucceeded(items, "item-b", SAMPLE_ASSET);
    expect(items[1]?.status).toBe("succeeded");
    expect(items[1]?.uploadedAssetId).toBe(SAMPLE_ASSET.id);

    expect(getRetryableBatchItems(items).map((item) => item.id)).toEqual([
      "item-a",
    ]);

    items = removeBatchQueueItem(items, "item-b");
    expect(items).toHaveLength(1);
  });
});

describe("URL, tag, rendition, and formatting helpers", () => {
  test("resolveSourceRenditionUrl resolves static paths and blocks data URLs", () => {
    expect(
      resolveSourceRenditionUrl(
        "/static/source-renditions/src-1/a.png",
        "https://localhost:8080/",
      ),
    ).toBe("https://localhost:8080/static/source-renditions/src-1/a.png");
    expect(
      resolveSourceRenditionUrl("https://cdn.example/a.png", "https://api"),
    ).toBe("https://cdn.example/a.png");
    expect(resolveSourceRenditionUrl("data:image/png;base64,AAAA")).toBeNull();
    expect(resolveSourceRenditionUrl(undefined)).toBeNull();
  });

  test("buildWanderersImportHref produces encoded deep link", () => {
    expect(buildWanderersImportHref("src 1", "rnd/2")).toBe(
      "/the-wanderers?importAssetId=src+1&renditionId=rnd%2F2",
    );
    expect(buildWanderersImportHref("src-1")).toBe(
      "/the-wanderers?importAssetId=src-1",
    );
  });

  test("extractRoleFromTags and buildTagsWithRole round-trip normalized tags", () => {
    const tags = buildTagsWithRole(
      "environment",
      "  Forest, Role:environment, moss ",
    );
    expect(tags).toEqual(["role:environment", "forest", "moss"]);
    expect(extractRoleFromTags(tags)).toBe("environment");
    expect(extractRoleFromTags(["misc"])).toBeNull();
  });

  test("getRenditionsForAsset and pickPrimaryRendition filter and prioritize accurately", () => {
    const filtered = getRenditionsForAsset(SAMPLE_RENDITIONS, "src-1");
    expect(filtered.map((item) => item.id)).toEqual(["rnd-cutout", "rnd-norm"]);
    expect(pickPrimaryRendition(filtered)?.id).toBe("rnd-norm");
    expect(pickPrimaryRendition(filtered, "cutout")?.id).toBe("rnd-cutout");
    expect(pickPrimaryRendition([])).toBeNull();
  });

  test("formatByteSize and formatSourceServiceError format human-readable strings", () => {
    expect(formatByteSize(0)).toBe("0 B");
    expect(formatByteSize(512)).toBe("512 B");
    expect(formatByteSize(2048)).toBe("2.0 KB");
    expect(formatByteSize(2 * 1024 * 1024)).toBe("2.0 MB");
    expect(
      formatSourceServiceError({
        code: 400,
        message: " Invalid crop ",
        path: "/source-assets/renditions/create",
        type: "error",
      }),
    ).toBe("Invalid crop");
    expect(
      formatSourceServiceError({
        code: 500,
        message: "",
        path: "/source-assets/list",
        type: "error",
      }),
    ).toBe("Request failed. Please try again.");
  });
});
