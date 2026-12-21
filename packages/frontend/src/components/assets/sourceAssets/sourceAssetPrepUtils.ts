import type {
  AssetRenditionPurpose,
  AssetRenditionRecord,
  RenditionCropRect,
  RenditionPadding,
  RenditionRemovePaperBgSettings,
  RenditionSliceGrid,
  RenditionTransformSettings,
  ServiceError,
  SourceAssetMimeType,
  SourceAssetRecord,
} from "@resync-game-framework/api";
import { SOURCE_ASSET_MIME_TYPES } from "@resync-game-framework/api";

/** Maximum accepted file size for source image uploads (15 MiB, matching backend). */
export const MAX_SOURCE_IMAGE_BYTES = 15 * 1024 * 1024;

/** Maximum accepted image dimension in pixels (matching backend). */
export const MAX_SOURCE_IMAGE_DIMENSION = 4096;

/** Minimum output dimension below which icons become hard to read. */
export const MIN_ICON_READABILITY_DIMENSION = 32;

/** Minimum cell dimension below which sprite-sheet frames lose legibility. */
export const MIN_SLICE_CELL_DIMENSION = 16;

/** Aspect ratio threshold above which art triggers an extreme-ratio warning. */
export const EXTREME_ASPECT_RATIO_THRESHOLD = 4;

/** Maximum number of undo snapshots retained for the non-destructive prep editor. */
export const MAX_PREP_HISTORY_DEPTH = 30;

/** Generic artist role tags assignable during batch upload. */
export const SOURCE_ASSET_ROLES = [
  "icon",
  "body",
  "pose",
  "sheet",
  "effect",
  "environment",
] as const;

/** Role tag attached to an uploaded drawing or scan. */
export type SourceAssetRole = (typeof SOURCE_ASSET_ROLES)[number];

/** Preset identifiers for one-click non-destructive art prep configurations. */
export const SOURCE_ASSET_PREP_PRESETS = [
  "exact",
  "icon-square",
  "paper-cutout",
  "sheet-4x1",
  "sheet-2x2",
] as const;

/** Identifier for a non-destructive art prep preset. */
export type SourceAssetPrepPreset = (typeof SOURCE_ASSET_PREP_PRESETS)[number];

/** Pixel width/height pair. */
export interface ImageDimensions {
  height: number;
  width: number;
}

/** Complete editable state for the non-destructive source asset prep editor. */
export interface SourceAssetPrepState {
  crop: RenditionCropRect;
  flipX: boolean;
  padding: RenditionPadding;
  purpose: AssetRenditionPurpose;
  removePaperBg: RenditionRemovePaperBgSettings;
  sliceGrid: RenditionSliceGrid;
}

/** Normalized cell rectangle produced by dividing an output frame by a slice grid. */
export interface SliceCellRect {
  col: number;
  height: number;
  index: number;
  row: number;
  width: number;
  x: number;
  y: number;
}

/** Severity level for non-blocking art quality hints. */
export type SourceAssetWarningSeverity = "info" | "warning";

/** Non-blocking quality hint shown while preparing a drawing or scan. */
export interface SourceAssetWarning {
  code:
    | "clipping-risk"
    | "extreme-aspect-ratio"
    | "flat-scan-background"
    | "tiny-icon"
    | "tiny-slice-cell";
  message: string;
  severity: SourceAssetWarningSeverity;
}

/** Lifecycle status for one queued batch upload item. */
export type BatchQueueItemStatus =
  "pending" | "uploading" | "succeeded" | "failed";

/** Transient client-side upload queue entry (never holds base64 strings). */
export interface BatchQueueItem {
  errorMessage: string | null;
  file: File;
  id: string;
  role: SourceAssetRole;
  status: BatchQueueItemStatus;
  uploadedAssetId: string | null;
}

/** Default transparent padding applied to a rendition. */
export const DEFAULT_PADDING: RenditionPadding = {
  bottom: 0,
  left: 0,
  right: 0,
  top: 0,
};

/** Default paper-background removal configuration (disabled to keep exact art). */
export const DEFAULT_PAPER_BG_SETTINGS: RenditionRemovePaperBgSettings = {
  enabled: false,
  feather: 18,
  threshold: 235,
};

/** Default single-cell slice grid (no slicing). */
export const DEFAULT_SLICE_GRID: RenditionSliceGrid = {
  cols: 1,
  rows: 1,
};

const DATA_URL_PREFIX_PATTERN = /^data:[^;,]+(?:;[^;,]+)*;base64,/i;
const ROLE_TAG_PREFIX = "role:";
const BASE64_CHUNK_SIZE = 0x8000;

/**
 * Strips any `data:...;base64,` URI prefix and removes surrounding/internal whitespace.
 * @param input - Raw base64 string or data URL string
 * @returns Raw base64 payload without a data URL prefix
 */
export function stripDataUrlPrefix(input: string): string {
  const withoutPrefix = input.replace(DATA_URL_PREFIX_PATTERN, "");
  return withoutPrefix.replace(/\s+/g, "");
}

/**
 * Encodes raw bytes to a standard base64 string without a `data:` URI prefix.
 * @param bytes - Binary image bytes to encode
 * @returns Raw base64 string
 */
export function bytesToBase64(bytes: Uint8Array): string {
  if (bytes.length === 0) {
    return "";
  }
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += BASE64_CHUNK_SIZE) {
    const chunk = bytes.subarray(offset, offset + BASE64_CHUNK_SIZE);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

/**
 * Converts a picked/dropped/pasted `File` or `Blob` into raw base64 bytes for a
 * transient `ingest` request payload. Callers must never persist the returned string.
 * @param file - Image file or blob to encode transiently
 * @returns Raw base64 payload string without a `data:` URI prefix
 */
export async function fileToRawBase64(file: Blob): Promise<string> {
  const buffer = await file.arrayBuffer();
  return bytesToBase64(new Uint8Array(buffer));
}

/**
 * Checks whether a MIME type is accepted by the source asset ingest endpoint.
 * @param mimeType - Candidate MIME type string
 * @returns True when the MIME type is PNG, JPEG, or WebP
 */
export function isSupportedSourceMimeType(
  mimeType: string,
): mimeType is SourceAssetMimeType {
  return (SOURCE_ASSET_MIME_TYPES as readonly string[]).includes(mimeType);
}

/**
 * Validates basic file metadata (type and byte size) before transient upload encoding.
 * @param file - Minimal file descriptor to validate
 * @returns Human-readable validation error message, or null when valid
 */
export function validateSourceFileBasics(file: {
  name: string;
  size: number;
  type: string;
}): string | null {
  if (!isSupportedSourceMimeType(file.type)) {
    return `"${file.name}" must be a PNG, JPEG, or WebP image.`;
  }
  if (file.size <= 0) {
    return `"${file.name}" is empty.`;
  }
  if (file.size > MAX_SOURCE_IMAGE_BYTES) {
    return `"${file.name}" exceeds the ${formatByteSize(MAX_SOURCE_IMAGE_BYTES)} limit.`;
  }
  return null;
}

/**
 * Validates raster image dimensions against backend limits (`1..4096` pixels per axis).
 * @param width - Image width in pixels
 * @param height - Image height in pixels
 * @returns Human-readable validation error message, or null when valid
 */
export function validateImageDimensions(
  width: number,
  height: number,
): string | null {
  if (!Number.isFinite(width) || !Number.isFinite(height)) {
    return "Image dimensions must be finite numbers.";
  }
  if (width < 1 || height < 1) {
    return "Image width and height must each be at least 1 pixel.";
  }
  if (
    width > MAX_SOURCE_IMAGE_DIMENSION ||
    height > MAX_SOURCE_IMAGE_DIMENSION
  ) {
    return `Image dimensions must not exceed ${MAX_SOURCE_IMAGE_DIMENSION}×${MAX_SOURCE_IMAGE_DIMENSION}px.`;
  }
  return null;
}

/**
 * Clamps a numeric value to an integer inside `[min, max]`.
 * @param value - Candidate number
 * @param min - Inclusive lower bound
 * @param max - Inclusive upper bound
 * @returns Safe integer inside `[min, max]`
 */
function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  const rounded = Math.round(value);
  if (rounded < min) {
    return min;
  }
  if (rounded > max) {
    return max;
  }
  return rounded;
}

/**
 * Clamps a crop rectangle so it stays strictly inside the source image bounds
 * and always keeps a positive integer width and height.
 * @param crop - Candidate crop rectangle
 * @param imageWidth - Source image width in pixels
 * @param imageHeight - Source image height in pixels
 * @returns Clamped integer crop rectangle
 */
export function clampCropRect(
  crop: RenditionCropRect,
  imageWidth: number,
  imageHeight: number,
): RenditionCropRect {
  const safeW = Math.max(1, Math.round(imageWidth));
  const safeH = Math.max(1, Math.round(imageHeight));
  const x = clampInt(crop.x, 0, safeW - 1);
  const y = clampInt(crop.y, 0, safeH - 1);
  const width = clampInt(crop.width, 1, safeW - x);
  const height = clampInt(crop.height, 1, safeH - y);
  return { height, width, x, y };
}

/**
 * Normalizes padding values to non-negative integers capped at the backend limit.
 * @param padding - Candidate padding object
 * @returns Clamped integer padding
 */
export function normalizePadding(padding: RenditionPadding): RenditionPadding {
  return {
    bottom: clampInt(padding.bottom, 0, MAX_SOURCE_IMAGE_DIMENSION),
    left: clampInt(padding.left, 0, MAX_SOURCE_IMAGE_DIMENSION),
    right: clampInt(padding.right, 0, MAX_SOURCE_IMAGE_DIMENSION),
    top: clampInt(padding.top, 0, MAX_SOURCE_IMAGE_DIMENSION),
  };
}

/**
 * Normalizes paper-background removal parameters to backend-accepted ranges (`0..255`).
 * @param settings - Candidate paper-background removal settings
 * @returns Safe settings object
 */
export function normalizeRemovePaperBg(
  settings: RenditionRemovePaperBgSettings,
): RenditionRemovePaperBgSettings {
  return {
    enabled: Boolean(settings.enabled),
    feather: clampInt(settings.feather, 0, 255),
    threshold: clampInt(settings.threshold, 0, 255),
  };
}

/**
 * Normalizes a slice grid specification to positive integer rows and columns.
 * @param grid - Candidate slice grid
 * @returns Safe grid with `cols >= 1` and `rows >= 1`
 */
export function normalizeSliceGrid(
  grid: RenditionSliceGrid,
): RenditionSliceGrid {
  return {
    cols: clampInt(grid.cols, 1, 64),
    rows: clampInt(grid.rows, 1, 64),
  };
}

/**
 * Builds the default prep state that preserves the artist's exact drawing untouched.
 * @param width - Source image width in pixels
 * @param height - Source image height in pixels
 * @returns Neutral non-destructive prep state
 */
export function createDefaultPrepState(
  width: number,
  height: number,
): SourceAssetPrepState {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  return {
    crop: { height: safeH, width: safeW, x: 0, y: 0 },
    flipX: false,
    padding: { ...DEFAULT_PADDING },
    purpose: "cutout",
    removePaperBg: { ...DEFAULT_PAPER_BG_SETTINGS },
    sliceGrid: { ...DEFAULT_SLICE_GRID },
  };
}

/**
 * Produces a deterministic prep state for one of the built-in quick presets.
 * @param preset - Preset identifier
 * @param width - Source image width in pixels
 * @param height - Source image height in pixels
 * @returns Updated prep state for the selected preset
 */
export function applyPrepPreset(
  preset: SourceAssetPrepPreset,
  width: number,
  height: number,
): SourceAssetPrepState {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  const base = createDefaultPrepState(safeW, safeH);

  switch (preset) {
    case "exact":
      return {
        ...base,
        purpose: "original-normalized",
      };
    case "icon-square": {
      const marginX = Math.floor(Math.max(0, safeH - safeW) / 2);
      const marginY = Math.floor(Math.max(0, safeW - safeH) / 2);
      const pad = Math.max(4, Math.round(Math.max(safeW, safeH) * 0.06));
      return {
        ...base,
        padding: {
          bottom: marginY + pad,
          left: marginX + pad,
          right: marginX + pad,
          top: marginY + pad,
        },
        purpose: "icon",
      };
    }
    case "paper-cutout":
      return {
        ...base,
        padding: { bottom: 8, left: 8, right: 8, top: 8 },
        purpose: "cutout",
        removePaperBg: {
          enabled: true,
          feather: 20,
          threshold: 232,
        },
      };
    case "sheet-4x1":
      return {
        ...base,
        purpose: "sheet",
        sliceGrid: { cols: 4, rows: 1 },
      };
    case "sheet-2x2":
      return {
        ...base,
        purpose: "sheet",
        sliceGrid: { cols: 2, rows: 2 },
      };
  }
}

/**
 * Checks whether a crop rectangle covers the entire source image unchanged.
 * @param crop - Crop rectangle to test
 * @param imageWidth - Source image width
 * @param imageHeight - Source image height
 * @returns True when the crop matches the full image bounds
 */
function isFullImageCrop(
  crop: RenditionCropRect,
  imageWidth: number,
  imageHeight: number,
): boolean {
  return (
    crop.x === 0 &&
    crop.y === 0 &&
    crop.width === Math.max(1, Math.round(imageWidth)) &&
    crop.height === Math.max(1, Math.round(imageHeight))
  );
}

/**
 * Converts editable UI prep state into minimal backend-valid `RenditionTransformSettings`.
 * @param state - Current editor prep state
 * @param imageWidth - Source image width in pixels
 * @param imageHeight - Source image height in pixels
 * @returns Deterministic transform payload for `sourceAsset.createRendition`
 */
export function toRenditionTransforms(
  state: SourceAssetPrepState,
  imageWidth: number,
  imageHeight: number,
): RenditionTransformSettings {
  const transforms: RenditionTransformSettings = {};
  const crop = clampCropRect(state.crop, imageWidth, imageHeight);
  if (!isFullImageCrop(crop, imageWidth, imageHeight)) {
    transforms.crop = crop;
  }

  const padding = normalizePadding(state.padding);
  if (
    padding.top > 0 ||
    padding.right > 0 ||
    padding.bottom > 0 ||
    padding.left > 0
  ) {
    transforms.padding = padding;
  }

  if (state.flipX) {
    transforms.flipX = true;
  }

  const bg = normalizeRemovePaperBg(state.removePaperBg);
  if (bg.enabled) {
    transforms.removePaperBg = bg;
  }

  const grid = normalizeSliceGrid(state.sliceGrid);
  if (grid.cols > 1 || grid.rows > 1) {
    transforms.sliceGrid = grid;
  }

  return transforms;
}

/**
 * Computes final pixel dimensions after applying crop and transparent padding.
 * @param state - Current prep state
 * @param imageWidth - Source image width in pixels
 * @param imageHeight - Source image height in pixels
 * @returns Output dimensions in pixels
 */
export function computeOutputDimensions(
  state: SourceAssetPrepState,
  imageWidth: number,
  imageHeight: number,
): ImageDimensions {
  const crop = clampCropRect(state.crop, imageWidth, imageHeight);
  const padding = normalizePadding(state.padding);
  return {
    height: crop.height + padding.top + padding.bottom,
    width: crop.width + padding.left + padding.right,
  };
}

/**
 * Divides an output rectangle evenly into `cols × rows` frame-slice cells.
 * @param width - Output width in pixels
 * @param height - Output height in pixels
 * @param grid - Slice grid column/row counts
 * @returns Ordered list of frame cell rectangles (row-major)
 */
export function computeSliceGridCells(
  width: number,
  height: number,
  grid: RenditionSliceGrid,
): SliceCellRect[] {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  const safeGrid = normalizeSliceGrid(grid);
  const cellWidth = safeW / safeGrid.cols;
  const cellHeight = safeH / safeGrid.rows;
  const cells: SliceCellRect[] = [];

  for (let row = 0; row < safeGrid.rows; row += 1) {
    for (let col = 0; col < safeGrid.cols; col += 1) {
      cells.push({
        col,
        height:
          Math.round(cellHeight * (row + 1)) - Math.round(cellHeight * row),
        index: row * safeGrid.cols + col,
        row,
        width: Math.round(cellWidth * (col + 1)) - Math.round(cellWidth * col),
        x: Math.round(cellWidth * col),
        y: Math.round(cellHeight * row),
      });
    }
  }
  return cells;
}

/**
 * Produces non-blocking art quality hints for tiny icons, flat scans, extreme
 * aspect ratios, tight clipping crops, and very small slice cells.
 * @param input - Source image metadata and current prep state
 * @returns List of actionable warnings/hints
 */
export function buildArtQualityWarnings(input: {
  height: number;
  mimeType: SourceAssetMimeType;
  prep: SourceAssetPrepState;
  width: number;
}): SourceAssetWarning[] {
  const warnings: SourceAssetWarning[] = [];
  const { height, mimeType, prep, width } = input;
  const crop = clampCropRect(prep.crop, width, height);
  const padding = normalizePadding(prep.padding);
  const output = computeOutputDimensions(prep, width, height);
  const grid = normalizeSliceGrid(prep.sliceGrid);

  if (
    output.width < MIN_ICON_READABILITY_DIMENSION ||
    output.height < MIN_ICON_READABILITY_DIMENSION
  ) {
    warnings.push({
      code: "tiny-icon",
      message: `Output is ${output.width}×${output.height}px. Below ${MIN_ICON_READABILITY_DIMENSION}px, icons and small sprites lose readability.`,
      severity: "warning",
    });
  }

  const longer = Math.max(output.width, output.height);
  const shorter = Math.max(1, Math.min(output.width, output.height));
  if (longer / shorter >= EXTREME_ASPECT_RATIO_THRESHOLD) {
    warnings.push({
      code: "extreme-aspect-ratio",
      message: `Aspect ratio is ${(longer / shorter).toFixed(1)}:1. Consider adding transparent padding or switching to a sprite sheet.`,
      severity: "warning",
    });
  }

  if (mimeType === "image/jpeg" && !prep.removePaperBg.enabled) {
    warnings.push({
      code: "flat-scan-background",
      message:
        "JPEG scans have no alpha channel. Enable Remove paper background if this should sit cleanly on game surfaces.",
      severity: "info",
    });
  }

  const isTightCrop =
    !isFullImageCrop(crop, width, height) &&
    padding.top === 0 &&
    padding.right === 0 &&
    padding.bottom === 0 &&
    padding.left === 0;
  const croppedAreaRatio =
    (crop.width * crop.height) / Math.max(1, width * height);
  if (isTightCrop && croppedAreaRatio < 0.5) {
    warnings.push({
      code: "clipping-risk",
      message:
        "Crop removes more than half the canvas with zero padding. Double-check outlines so strokes are not clipped.",
      severity: "warning",
    });
  }

  if (grid.cols > 1 || grid.rows > 1) {
    const cellW = Math.floor(output.width / grid.cols);
    const cellH = Math.floor(output.height / grid.rows);
    if (cellW < MIN_SLICE_CELL_DIMENSION || cellH < MIN_SLICE_CELL_DIMENSION) {
      warnings.push({
        code: "tiny-slice-cell",
        message: `Each ${grid.cols}×${grid.rows} slice cell is only ${cellW}×${cellH}px (under ${MIN_SLICE_CELL_DIMENSION}px).`,
        severity: "warning",
      });
    }
  }

  return warnings;
}

/**
 * Checks whether two prep states hold identical non-destructive settings.
 * @param a - First prep state
 * @param b - Second prep state
 * @returns True when every transform field and purpose matches
 */
export function arePrepStatesEqual(
  a: SourceAssetPrepState,
  b: SourceAssetPrepState,
): boolean {
  return (
    a.purpose === b.purpose &&
    a.flipX === b.flipX &&
    a.crop.x === b.crop.x &&
    a.crop.y === b.crop.y &&
    a.crop.width === b.crop.width &&
    a.crop.height === b.crop.height &&
    a.padding.top === b.padding.top &&
    a.padding.right === b.padding.right &&
    a.padding.bottom === b.padding.bottom &&
    a.padding.left === b.padding.left &&
    a.removePaperBg.enabled === b.removePaperBg.enabled &&
    a.removePaperBg.threshold === b.removePaperBg.threshold &&
    a.removePaperBg.feather === b.removePaperBg.feather &&
    a.sliceGrid.cols === b.sliceGrid.cols &&
    a.sliceGrid.rows === b.sliceGrid.rows
  );
}

/**
 * Clones a prep state snapshot so undo stack entries cannot mutate in place.
 * @param state - Prep state to clone
 * @returns Deep copy of the prep state
 */
function clonePrepState(state: SourceAssetPrepState): SourceAssetPrepState {
  return {
    crop: { ...state.crop },
    flipX: state.flipX,
    padding: { ...state.padding },
    purpose: state.purpose,
    removePaperBg: { ...state.removePaperBg },
    sliceGrid: { ...state.sliceGrid },
  };
}

/**
 * Pushes a previous prep snapshot onto the undo stack, capped at `maxDepth`.
 * @param stack - Current undo stack (oldest first)
 * @param snapshot - Snapshot to record before applying an edit
 * @param maxDepth - Maximum history depth
 * @returns New immutable undo stack
 */
export function pushPrepHistory(
  stack: readonly SourceAssetPrepState[],
  snapshot: SourceAssetPrepState,
  maxDepth = MAX_PREP_HISTORY_DEPTH,
): SourceAssetPrepState[] {
  const safeMax = Math.max(1, Math.round(maxDepth));
  const next = [...stack, clonePrepState(snapshot)];
  if (next.length > safeMax) {
    return next.slice(next.length - safeMax);
  }
  return next;
}

/**
 * Pops the most recent snapshot from the undo stack.
 * @param stack - Current undo stack
 * @returns Restored snapshot (or null if empty) and remaining stack
 */
export function popPrepHistory(stack: readonly SourceAssetPrepState[]): {
  current: SourceAssetPrepState | null;
  stack: SourceAssetPrepState[];
} {
  if (stack.length === 0) {
    return { current: null, stack: [] };
  }
  const previous = stack[stack.length - 1] ?? null;
  return {
    current: previous ? clonePrepState(previous) : null,
    stack: stack.slice(0, stack.length - 1),
  };
}

/**
 * Creates a pending batch queue item for a dropped, pasted, or picked file.
 * @param file - Source file object (never converted to base64 in queue state)
 * @param role - Initial artist role tag
 * @param id - Optional caller-supplied id for deterministic testing
 * @returns Pending batch queue item
 */
export function createBatchQueueItem(
  file: File,
  role: SourceAssetRole = "icon",
  id = crypto.randomUUID(),
): BatchQueueItem {
  return {
    errorMessage: null,
    file,
    id,
    role,
    status: "pending",
    uploadedAssetId: null,
  };
}

/**
 * Updates the assigned role tag for a single batch queue entry.
 * @param items - Current queue items
 * @param id - Target item id
 * @param role - New role tag
 * @returns Updated queue array
 */
export function updateBatchItemRole(
  items: readonly BatchQueueItem[],
  id: string,
  role: SourceAssetRole,
): BatchQueueItem[] {
  return items.map((item) => (item.id === id ? { ...item, role } : item));
}

/**
 * Marks a single batch queue entry as actively uploading.
 * @param items - Current queue items
 * @param id - Target item id
 * @returns Updated queue array
 */
export function markBatchItemUploading(
  items: readonly BatchQueueItem[],
  id: string,
): BatchQueueItem[] {
  return items.map((item) =>
    item.id === id
      ? { ...item, errorMessage: null, status: "uploading" }
      : item,
  );
}

/**
 * Marks a single batch queue entry as uploaded with the persisted asset id.
 * @param items - Current queue items
 * @param id - Target item id
 * @param asset - Saved source asset record returned by `ingest`
 * @returns Updated queue array
 */
export function markBatchItemSucceeded(
  items: readonly BatchQueueItem[],
  id: string,
  asset: SourceAssetRecord,
): BatchQueueItem[] {
  return items.map((item) =>
    item.id === id
      ? {
          ...item,
          errorMessage: null,
          status: "succeeded",
          uploadedAssetId: asset.id,
        }
      : item,
  );
}

/**
 * Marks a single batch queue entry as failed so it can be retried individually.
 * @param items - Current queue items
 * @param id - Target item id
 * @param errorMessage - Human-readable failure reason
 * @returns Updated queue array
 */
export function markBatchItemFailed(
  items: readonly BatchQueueItem[],
  id: string,
  errorMessage: string,
): BatchQueueItem[] {
  return items.map((item) =>
    item.id === id ? { ...item, errorMessage, status: "failed" } : item,
  );
}

/**
 * Removes an entry from the batch queue by id.
 * @param items - Current queue items
 * @param id - Target item id
 * @returns Filtered queue array
 */
export function removeBatchQueueItem(
  items: readonly BatchQueueItem[],
  id: string,
): BatchQueueItem[] {
  return items.filter((item) => item.id !== id);
}

/**
 * Returns queued items that are waiting to upload or failed and eligible for retry.
 * @param items - Current queue items
 * @returns Pending or failed items in queue order
 */
export function getRetryableBatchItems(
  items: readonly BatchQueueItem[],
): BatchQueueItem[] {
  return items.filter(
    (item) => item.status === "pending" || item.status === "failed",
  );
}

/**
 * Resolves a backend rendition URL (`/static/...`) against the API origin.
 * Never returns `data:` URLs.
 * @param publicUrl - Rendition public URL returned by the backend
 * @param backendOrigin - API base origin (defaults to `NEXT_PUBLIC_API_CLIENT_URL`)
 * @returns Resolved URL string, or null when missing or unsafe
 */
export function resolveSourceRenditionUrl(
  publicUrl: string | undefined,
  backendOrigin = process.env.NEXT_PUBLIC_API_CLIENT_URL ?? "",
): string | null {
  if (!publicUrl) {
    return null;
  }
  const trimmed = publicUrl.trim();
  if (trimmed.length === 0 || /^data:/i.test(trimmed)) {
    return null;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  const origin = backendOrigin.trim().replace(/\/+$/, "");
  if (origin.length === 0) {
    return trimmed;
  }
  const path = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return `${origin}${path}`;
}

/**
 * Builds the generic deep link to open a saved source asset inside The Wanderers.
 * @param assetId - Persisted source asset id
 * @param renditionId - Optional selected rendition id
 * @returns Relative App Router href
 */
export function buildWanderersImportHref(
  assetId: string,
  renditionId?: string,
): string {
  const params = new URLSearchParams();
  params.set("importAssetId", assetId);
  if (renditionId && renditionId.trim().length > 0) {
    params.set("renditionId", renditionId.trim());
  }
  return `/the-wanderers?${params.toString()}`;
}

/**
 * Extracts a known artist role tag from a source asset's persisted tags.
 * @param tags - Asset tag strings
 * @returns Matching role tag or null when absent
 */
export function extractRoleFromTags(
  tags: readonly string[],
): SourceAssetRole | null {
  for (const raw of tags) {
    const lower = raw.trim().toLowerCase();
    const candidate = lower.startsWith(ROLE_TAG_PREFIX)
      ? lower.slice(ROLE_TAG_PREFIX.length)
      : lower;
    if ((SOURCE_ASSET_ROLES as readonly string[]).includes(candidate)) {
      return candidate as SourceAssetRole;
    }
  }
  return null;
}

/**
 * Builds a deduplicated tag list including the chosen `role:<name>` tag.
 * @param role - Assigned role tag
 * @param extraTagsRaw - Comma-separated freeform tags
 * @returns Normalized unique tags array
 */
export function buildTagsWithRole(
  role: SourceAssetRole,
  extraTagsRaw: string,
): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  const roleTag = `${ROLE_TAG_PREFIX}${role}`;
  seen.add(roleTag);
  tags.push(roleTag);

  for (const part of extraTagsRaw.split(",")) {
    const cleaned = part.trim().toLowerCase();
    if (cleaned.length === 0 || seen.has(cleaned)) {
      continue;
    }
    seen.add(cleaned);
    tags.push(cleaned);
  }
  return tags;
}

/**
 * Returns all renditions belonging to a given source asset, newest first.
 * @param renditions - All loaded rendition records
 * @param assetId - Target source asset id
 * @returns Filtered renditions sorted newest first
 */
export function getRenditionsForAsset(
  renditions: readonly AssetRenditionRecord[],
  assetId: string,
): AssetRenditionRecord[] {
  return renditions
    .filter((rendition) => rendition.sourceAssetId === assetId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Picks the best preview rendition for an asset, preferring a requested purpose
 * and falling back to `"original-normalized"` or the newest available rendition.
 * @param renditions - Renditions for one source asset
 * @param preferredPurpose - Optional preferred rendition purpose
 * @returns Chosen rendition record or null when none exist
 */
export function pickPrimaryRendition(
  renditions: readonly AssetRenditionRecord[],
  preferredPurpose?: AssetRenditionPurpose,
): AssetRenditionRecord | null {
  if (renditions.length === 0) {
    return null;
  }
  if (preferredPurpose) {
    const exact = renditions.find((item) => item.purpose === preferredPurpose);
    if (exact) {
      return exact;
    }
  }
  const normalized = renditions.find(
    (item) => item.purpose === "original-normalized",
  );
  if (normalized) {
    return normalized;
  }
  return renditions[0] ?? null;
}

/**
 * Formats a byte size into a compact human-readable label.
 * @param bytes - Non-negative byte count
 * @returns Formatted size string such as `"128 KB"` or `"2.4 MB"`
 */
export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 B";
  }
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Extracts a concise message from a backend `ServiceError` value.
 * @param error - Service error object
 * @returns Displayable error message
 */
export function formatSourceServiceError(error: ServiceError): string {
  if (typeof error.message === "string" && error.message.trim().length > 0) {
    return error.message.trim();
  }
  return "Request failed. Please try again.";
}
