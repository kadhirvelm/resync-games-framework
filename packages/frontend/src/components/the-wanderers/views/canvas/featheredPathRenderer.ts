import type { GridPoint } from "../../logic/wandererSimulation";

/** Minimal polyline description matching `world.paths` entries. */
export interface FeatheredPathInput {
  points: readonly GridPoint[];
  width: number;
}

/** Single concentric stroke layer in a cubic-smoothstep feathered path fallback. */
export interface FeatheredPathFadeLayer {
  /** Per-pass `source-over` alpha producing the target cumulative smoothstep opacity. */
  alpha: number;
  /** Stroke width multiplier relative to `path.width`. */
  widthFactor: number;
}

/** Visual style applied when compositing a feathered path alpha mask. */
export interface FeatheredPathCompositeStyle {
  /** World-locked `CanvasPattern` or solid CSS color for the path surface. */
  fillStyle: string | CanvasPattern;
  /** Peak opacity at the center of the path (`0`..`1`). */
  opacity: number;
}

/** Reusable offscreen alpha mask shared across one or more biome composites. */
export interface FeatheredPathMask {
  canvas: HTMLCanvasElement;
  height: number;
  width: number;
}

/** Inner width fraction staying at full opacity in the concentric fallback ramp. */
export const FEATHERED_PATH_INNER_FACTOR = 0.56;
/** Outer width fraction where the path fades completely into the ground texture. */
export const FEATHERED_PATH_OUTER_FACTOR = 1.48;
/** Gaussian blur sigma relative to `path.width` when `ctx.filter` is supported. */
export const FEATHERED_PATH_BLUR_RATIO = 0.135;

const DEFAULT_FALLBACK_STEPS = 24;
const MASK_DOWNSCALE = 0.5;

interface ScratchBuffers {
  layerCanvas: HTMLCanvasElement;
  maskCanvas: HTMLCanvasElement;
}

let cachedScratch: ScratchBuffers | null = null;

function getScratchBuffers(): ScratchBuffers | null {
  if (typeof document === "undefined") return null;
  if (!cachedScratch) {
    cachedScratch = {
      layerCanvas: document.createElement("canvas"),
      maskCanvas: document.createElement("canvas"),
    };
  }
  return cachedScratch;
}

/**
 * Computes concentric stroke passes (ordered widest-to-narrowest) whose
 * cumulative `source-over` alpha matches a cubic smoothstep curve from `0` at
 * `outerFactor` to `1` at `innerFactor`. Used whenever `ctx.filter` blur is
 * unavailable.
 * @param steps - Number of concentric fade rings (clamped to >= 2)
 * @param innerFactor - Relative width of the fully opaque core
 * @param outerFactor - Relative width where opacity reaches zero
 * @returns Ordered stroke layers from outer edge inward
 */
export function computeFeatheredPathFadeLayers(
  steps = DEFAULT_FALLBACK_STEPS,
  innerFactor = FEATHERED_PATH_INNER_FACTOR,
  outerFactor = FEATHERED_PATH_OUTER_FACTOR,
): FeatheredPathFadeLayer[] {
  const safeSteps = Math.max(2, Math.round(steps));
  const safeInner = Math.max(0.1, Math.min(innerFactor, outerFactor - 0.05));
  const safeOuter = Math.max(safeInner + 0.05, outerFactor);
  const layers: FeatheredPathFadeLayer[] = [];
  let prevCumulative = 0;

  for (let i = 1; i <= safeSteps; i += 1) {
    const u = i / safeSteps;
    const targetCumulative = u * u * (3 - 2 * u);
    const remaining = Math.max(1e-6, 1 - prevCumulative);
    const alpha = Math.max(
      0,
      Math.min(1, (targetCumulative - prevCumulative) / remaining),
    );
    const widthFactor = safeOuter + (safeInner - safeOuter) * u;
    layers.push({ alpha, widthFactor });
    prevCumulative = targetCumulative;
  }

  return layers;
}

/**
 * Groups valid paths (`points.length >= 2`) by rounded width so each road
 * width gets a proportionally feathered edge.
 * @param paths - World paths to render
 * @returns Buckets keyed by normalized width
 */
export function groupPathsByWidth(
  paths: readonly FeatheredPathInput[],
): Array<{ paths: FeatheredPathInput[]; width: number }> {
  const buckets = new Map<number, FeatheredPathInput[]>();
  for (const path of paths) {
    if (path.points.length < 2 || path.width <= 0) continue;
    const key = Math.round(path.width * 100) / 100;
    const existing = buckets.get(key);
    if (existing) {
      existing.push(path);
    } else {
      buckets.set(key, [path]);
    }
  }
  return Array.from(buckets.entries()).map(([width, grouped]) => ({
    paths: grouped,
    width,
  }));
}

function tracePolylineBatch(
  ctx: CanvasRenderingContext2D,
  paths: readonly FeatheredPathInput[],
  toMaskPx: (pt: GridPoint) => GridPoint,
): void {
  ctx.beginPath();
  for (const path of paths) {
    path.points.forEach((pt, idx) => {
      const sp = toMaskPx(pt);
      if (idx === 0) ctx.moveTo(sp.x, sp.y);
      else ctx.lineTo(sp.x, sp.y);
    });
  }
}

function supportsCanvasBlurFilter(ctx: CanvasRenderingContext2D): boolean {
  if (typeof ctx.filter !== "string") return false;
  const previous = ctx.filter;
  ctx.filter = "blur(1px)";
  const supported = ctx.filter.includes("blur(");
  ctx.filter = previous;
  return supported;
}

/**
 * Builds a soft white alpha mask for `paths` so the path texture/color itself
 * smoothly fades out into the surrounding ground with no dark border bands or
 * overlapping-stroke seams.
 * @param paths - World path polylines to mask
 * @param canvasW - Destination terrain cache width in pixels
 * @param canvasH - Destination terrain cache height in pixels
 * @param cachePpu - Pixels per world unit in the destination terrain cache
 * @param toPx - World-to-cache-pixel coordinate mapper
 * @returns Reusable alpha mask canvas, or `null` when nothing needs drawing
 */
export function buildFeatheredPathMask(
  paths: readonly FeatheredPathInput[],
  canvasW: number,
  canvasH: number,
  cachePpu: number,
  toPx: (pt: GridPoint) => GridPoint,
): FeatheredPathMask | null {
  const buckets = groupPathsByWidth(paths);
  if (buckets.length === 0 || canvasW <= 0 || canvasH <= 0) return null;

  const buffers = getScratchBuffers();
  if (!buffers) return null;

  const maskW = Math.max(1, Math.ceil(canvasW * MASK_DOWNSCALE));
  const maskH = Math.max(1, Math.ceil(canvasH * MASK_DOWNSCALE));
  const scaleX = maskW / canvasW;
  const scaleY = maskH / canvasH;
  const avgScale = (scaleX + scaleY) * 0.5;
  const toMaskPx = (pt: GridPoint): GridPoint => {
    const p = toPx(pt);
    return { x: p.x * scaleX, y: p.y * scaleY };
  };

  const { maskCanvas } = buffers;
  if (maskCanvas.width !== maskW) maskCanvas.width = maskW;
  if (maskCanvas.height !== maskH) maskCanvas.height = maskH;
  const maskCtx = maskCanvas.getContext("2d");
  if (!maskCtx) return null;

  maskCtx.save();
  maskCtx.globalCompositeOperation = "source-over";
  maskCtx.globalAlpha = 1;
  maskCtx.filter = "none";
  maskCtx.clearRect(0, 0, maskW, maskH);
  maskCtx.lineCap = "round";
  maskCtx.lineJoin = "round";
  maskCtx.strokeStyle = "#ffffff";

  const useBlur = supportsCanvasBlurFilter(maskCtx);
  const fallbackLayers = useBlur ? [] : computeFeatheredPathFadeLayers();

  for (const bucket of buckets) {
    const widthMaskPx = bucket.width * cachePpu * avgScale;
    tracePolylineBatch(maskCtx, bucket.paths, toMaskPx);

    if (useBlur) {
      const blurPx = Math.max(1, widthMaskPx * FEATHERED_PATH_BLUR_RATIO);
      maskCtx.filter = `blur(${blurPx.toFixed(2)}px)`;
      maskCtx.globalAlpha = 1;
      maskCtx.lineWidth = widthMaskPx;
      maskCtx.stroke();
      continue;
    }

    maskCtx.filter = "none";
    for (const layer of fallbackLayers) {
      maskCtx.globalAlpha = layer.alpha;
      maskCtx.lineWidth = widthMaskPx * layer.widthFactor;
      maskCtx.stroke();
    }
  }

  maskCtx.restore();
  return { canvas: maskCanvas, height: canvasH, width: canvasW };
}

/**
 * Composites a precomputed `FeatheredPathMask` filled with `style.fillStyle`
 * onto `targetCtx`, honoring any active clip region (e.g. a biome polygon).
 * @param targetCtx - Terrain cache 2D rendering context
 * @param mask - Precomputed alpha mask from `buildFeatheredPathMask`
 * @param style - Pattern or color fill and peak center opacity
 */
export function drawFeatheredPathMask(
  targetCtx: CanvasRenderingContext2D,
  mask: FeatheredPathMask,
  style: FeatheredPathCompositeStyle,
): void {
  const buffers = getScratchBuffers();
  if (!buffers) return;

  const { layerCanvas } = buffers;
  if (layerCanvas.width !== mask.width) layerCanvas.width = mask.width;
  if (layerCanvas.height !== mask.height) layerCanvas.height = mask.height;
  const layerCtx = layerCanvas.getContext("2d");
  if (!layerCtx) return;

  layerCtx.save();
  layerCtx.globalCompositeOperation = "source-over";
  layerCtx.globalAlpha = 1;
  layerCtx.filter = "none";
  layerCtx.clearRect(0, 0, mask.width, mask.height);
  layerCtx.imageSmoothingEnabled = true;
  layerCtx.drawImage(mask.canvas, 0, 0, mask.width, mask.height);

  layerCtx.globalCompositeOperation = "source-in";
  layerCtx.fillStyle = style.fillStyle;
  layerCtx.fillRect(0, 0, mask.width, mask.height);
  layerCtx.restore();

  targetCtx.save();
  targetCtx.globalAlpha = style.opacity;
  targetCtx.drawImage(layerCanvas, 0, 0, mask.width, mask.height);
  targetCtx.restore();
}
