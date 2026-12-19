import {
  MAX_SPRITE_SHEET_DIMENSION,
  type SpriteSheetFrameMetadata,
  type SpriteSheetFramePlacement,
  type SpriteSheetLayoutInput,
  type SpriteSheetLayoutResult,
  type SpriteSheetMetadata,
  type SpriteSheetMetadataExportInput,
  type SpriteSheetMetadataExportResult,
} from "./types";

function makeErrorLayout(
  input: SpriteSheetLayoutInput,
  maxDimension: number,
  frameWidth: number,
  frameHeight: number,
  padding: number,
  reason: string,
): SpriteSheetLayoutResult {
  return {
    clamped: false,
    columns: 0,
    frameHeight,
    frameWidth,
    maxDimension,
    ok: false,
    omittedFrameCount: Math.max(0, Math.floor(input.frameCount)),
    padding,
    placements: [],
    reason,
    rows: 0,
    sheetHeight: 0,
    sheetWidth: 0,
  };
}

/**
 * Computes a deterministic, bounded grid layout for packing transparent frames
 * into a single sprite sheet texture. Enforces a hard width/height ceiling
 * (`MAX_SPRITE_SHEET_DIMENSION = 4096` by default) so huge exports either fail
 * gracefully (`clampToFit: false`) or clamp cleanly (`clampToFit: true`).
 *
 * @param input - Frame count, frame pixel size, optional column count, padding, and cap
 * @returns Bounded layout result with per-frame coordinates and overflow diagnostics
 */
export function buildSpriteSheetLayout(
  input: SpriteSheetLayoutInput,
): SpriteSheetLayoutResult {
  const maxDimension = Math.max(
    1,
    Math.min(
      MAX_SPRITE_SHEET_DIMENSION,
      Math.floor(input.maxDimension ?? MAX_SPRITE_SHEET_DIMENSION),
    ),
  );
  const frameCount = Math.floor(input.frameCount);
  const frameWidth = Math.floor(input.frameWidth);
  const frameHeight = Math.floor(input.frameHeight);
  const padding = Math.max(0, Math.floor(input.padding ?? 0));

  if (!Number.isFinite(frameCount) || frameCount <= 0) {
    return makeErrorLayout(
      input,
      maxDimension,
      frameWidth,
      frameHeight,
      padding,
      "Select at least one frame to export.",
    );
  }
  if (
    !Number.isFinite(frameWidth) ||
    !Number.isFinite(frameHeight) ||
    frameWidth <= 0 ||
    frameHeight <= 0
  ) {
    return makeErrorLayout(
      input,
      maxDimension,
      frameWidth,
      frameHeight,
      padding,
      "Frame dimensions must be positive integers.",
    );
  }
  if (frameWidth > maxDimension || frameHeight > maxDimension) {
    return makeErrorLayout(
      input,
      maxDimension,
      frameWidth,
      frameHeight,
      padding,
      `Frame size ${frameWidth}x${frameHeight} exceeds max sheet dimension ${maxDimension}px.`,
    );
  }

  const maxColumnsFit = Math.max(
    1,
    Math.floor((maxDimension + padding) / (frameWidth + padding)),
  );
  const maxRowsFit = Math.max(
    1,
    Math.floor((maxDimension + padding) / (frameHeight + padding)),
  );

  const requestedColumns =
    input.columns && input.columns > 0
      ? Math.floor(input.columns)
      : Math.ceil(Math.sqrt(frameCount));
  const columns = Math.max(1, Math.min(requestedColumns, frameCount));
  const requiredRows = Math.ceil(frameCount / columns);
  const rawWidth = columns * frameWidth + Math.max(0, columns - 1) * padding;
  const rawHeight =
    requiredRows * frameHeight + Math.max(0, requiredRows - 1) * padding;

  const fitsDirectly = rawWidth <= maxDimension && rawHeight <= maxDimension;
  let effectiveColumns = columns;
  let effectiveRows = requiredRows;
  let clamped = false;

  if (!fitsDirectly) {
    // First try re-wrapping columns inside the max dimension before rejecting or truncating.
    const rewrapColumns = Math.min(maxColumnsFit, frameCount);
    const rewrapRows = Math.ceil(frameCount / rewrapColumns);
    const canRewrapFit = rewrapRows <= maxRowsFit;

    if (canRewrapFit) {
      effectiveColumns = rewrapColumns;
      effectiveRows = rewrapRows;
      clamped = input.columns !== undefined && rewrapColumns !== columns;
    } else if (!input.clampToFit) {
      return makeErrorLayout(
        input,
        maxDimension,
        frameWidth,
        frameHeight,
        padding,
        `Export size ${rawWidth}x${rawHeight}px exceeds ${maxDimension}px cap (max ${maxColumnsFit * maxRowsFit} frames at ${frameWidth}x${frameHeight}px).`,
      );
    } else {
      effectiveColumns = Math.min(maxColumnsFit, frameCount);
      effectiveRows = maxRowsFit;
      clamped = true;
    }
  }

  const capacity = effectiveColumns * effectiveRows;
  const placedCount = Math.min(frameCount, capacity);
  const omittedFrameCount = frameCount - placedCount;

  const placements: SpriteSheetFramePlacement[] = [];
  for (let i = 0; i < placedCount; i += 1) {
    const column = i % effectiveColumns;
    const row = Math.floor(i / effectiveColumns);
    placements.push({
      column,
      frameIndex: i,
      height: frameHeight,
      row,
      width: frameWidth,
      x: column * (frameWidth + padding),
      y: row * (frameHeight + padding),
    });
  }

  const actualRows = Math.ceil(placedCount / effectiveColumns);
  const sheetWidth =
    effectiveColumns * frameWidth + Math.max(0, effectiveColumns - 1) * padding;
  const sheetHeight =
    actualRows * frameHeight + Math.max(0, actualRows - 1) * padding;

  return {
    clamped,
    columns: effectiveColumns,
    frameHeight,
    frameWidth,
    maxDimension,
    ok: true,
    omittedFrameCount,
    padding,
    placements,
    reason:
      omittedFrameCount > 0
        ? `Clamped to ${placedCount}/${frameCount} frames to stay within ${maxDimension}px.`
        : undefined,
    rows: actualRows,
    sheetHeight,
    sheetWidth,
  };
}

/**
 * Generates bounded JSON metadata for a transparent sprite sheet export,
 * recording exact frame bounds, normalized & pixel pivot coordinates, timing,
 * and explicit transparency flags (no HUD, grid, or backdrop baked in).
 *
 * @param input - Export parameters including selected frame indices, size, fps, and pivot
 * @returns Metadata object, serialized JSON string, and layout result
 */
export function exportTransparentSpriteSheetMetadata(
  input: SpriteSheetMetadataExportInput,
): SpriteSheetMetadataExportResult {
  const safeIndices = input.frameIndices
    .map((idx) => Math.floor(idx))
    .filter((idx) => Number.isFinite(idx) && idx >= 0);

  const layout = buildSpriteSheetLayout({
    clampToFit: input.clampToFit,
    columns: input.columns,
    frameCount: safeIndices.length,
    frameHeight: input.frameHeight,
    frameWidth: input.frameWidth,
    maxDimension: input.maxDimension,
    padding: input.padding,
  });

  if (!layout.ok) {
    return {
      json: null,
      layout,
      metadata: null,
      ok: false,
      reason: layout.reason,
    };
  }

  const fps = Math.max(1, Number.isFinite(input.fps) ? input.fps : 30);
  const frameDurationMs = Number((1000 / fps).toFixed(3));
  const pivot = input.pivot ?? {
    label: "center (origin)",
    x: 0.5,
    y: 0.5,
  };

  const frames: SpriteSheetFrameMetadata[] = layout.placements.map((slot) => {
    const sourceFrameIndex = safeIndices[slot.frameIndex] ?? slot.frameIndex;
    return {
      durationMs: frameDurationMs,
      frameIndex: slot.frameIndex,
      h: slot.height,
      pivot: { x: pivot.x, y: pivot.y },
      sourceFrameIndex,
      tSeconds: Number((sourceFrameIndex / fps).toFixed(4)),
      w: slot.width,
      x: slot.x,
      y: slot.y,
    };
  });

  const metadata: SpriteSheetMetadata = {
    clamped: layout.clamped,
    columns: layout.columns,
    excludesBackdrop: true,
    excludesHudAndGrid: true,
    fps,
    frameDurationMs,
    frameSize: { height: layout.frameHeight, width: layout.frameWidth },
    frames,
    omittedFrameCount: layout.omittedFrameCount,
    padding: layout.padding,
    pivot,
    recipeId: input.recipeId,
    recipeName: input.recipeName,
    rows: layout.rows,
    schemaVersion: 1,
    sheetSize: { height: layout.sheetHeight, width: layout.sheetWidth },
    transparent: true,
  };

  return {
    json: JSON.stringify(metadata, null, 2),
    layout,
    metadata,
    ok: true,
    reason: layout.reason,
  };
}

/**
 * Generates an evenly spaced list of frame indices inside `[0, totalFrames - 1]`.
 * Useful for quick sprite sheet presets (e.g. 4, 8, or 16 key frames).
 *
 * @param totalFrames - Total number of available frames
 * @param count - Desired number of frames to pick
 * @returns Sorted unique frame indices
 */
export function selectEvenlySpacedFrames(
  totalFrames: number,
  count: number,
): number[] {
  const safeTotal = Math.max(0, Math.floor(totalFrames));
  const safeCount = Math.max(0, Math.floor(count));
  if (safeTotal === 0 || safeCount === 0) return [];
  if (safeCount >= safeTotal) {
    return Array.from({ length: safeTotal }, (_, i) => i);
  }
  if (safeCount === 1) return [0];

  const picked = new Set<number>();
  for (let i = 0; i < safeCount; i += 1) {
    const idx = Math.round((i * (safeTotal - 1)) / (safeCount - 1));
    picked.add(idx);
  }
  return Array.from(picked).sort((a, b) => a - b);
}

/**
 * Releases backing memory of a temporary offscreen canvas cleanly.
 *
 * @param canvas - Offscreen canvas element to dispose
 */
export function releaseOffscreenCanvas(
  canvas: Pick<HTMLCanvasElement, "height" | "width"> | null | undefined,
): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}
