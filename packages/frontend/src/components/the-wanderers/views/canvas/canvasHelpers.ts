const MAX_LABEL_CACHE_ENTRIES = 96;
const labelWidthCache = new Map<string, number>();

interface CachedLabelBitmap {
  canvas: HTMLCanvasElement;
  cssHeight: number;
  cssWidth: number;
}

const labelBitmapCache = new Map<string, CachedLabelBitmap>();

function paintLabelPlaque(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  w: number,
  h: number,
  text: string,
  bgColor: string,
  accentColor: string,
): void {
  ctx.font = "800 11.5px var(--font-inter), system-ui, sans-serif";
  ctx.fillStyle = bgColor;
  ctx.strokeStyle = "#263349";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(centerX - w / 2, centerY - h / 2, w, h, 9);
  ctx.fill();
  ctx.stroke();

  // Accent dot on the left of the plaque
  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.arc(centerX - w / 2 + 6, centerY, 2.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#263349";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, centerX + 2, centerY + 0.5);
}

/**
 * Helper to draw a crisp sketchbook pill label above world pickups, shrines,
 * and co-op teammates. Pre-renders repeated labels into a bounded LRU cache of
 * snug DPR-matched offscreen canvases so steady-state frames blit via a single
 * `drawImage` without per-frame font shaping or glyph rasterization.
 */
export function drawWorldLabel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  bgColor: string,
  accentColor = "#263349",
): void {
  const padX = 10;
  const h = 23;

  if (typeof document !== "undefined") {
    const rawScale =
      typeof ctx.getTransform === "function" ? ctx.getTransform().a : 1;
    const dpr = Math.max(1, Math.min(2, Math.round(rawScale * 2) / 2));
    const cacheKey = `${dpr}|${text}|${bgColor}|${accentColor}`;
    let cached = labelBitmapCache.get(cacheKey);
    if (cached) {
      // Refresh LRU order.
      labelBitmapCache.delete(cacheKey);
      labelBitmapCache.set(cacheKey, cached);
      ctx.drawImage(
        cached.canvas,
        x - cached.cssWidth * 0.5,
        y - cached.cssHeight * 0.5,
        cached.cssWidth,
        cached.cssHeight,
      );
      return;
    }

    let measuredW = labelWidthCache.get(text);
    if (measuredW === undefined) {
      ctx.save();
      ctx.font = "800 11.5px var(--font-inter), system-ui, sans-serif";
      measuredW = ctx.measureText(text).width;
      ctx.restore();
      if (labelWidthCache.size >= 128) labelWidthCache.clear();
      labelWidthCache.set(text, measuredW);
    }

    const w = Math.ceil(measuredW + padX * 2);
    const cssWidth = w + 4;
    const cssHeight = h + 4;
    const offscreen = document.createElement("canvas");
    offscreen.width = Math.ceil(cssWidth * dpr);
    offscreen.height = Math.ceil(cssHeight * dpr);
    const offCtx = offscreen.getContext("2d");
    if (offCtx) {
      offCtx.scale(dpr, dpr);
      paintLabelPlaque(
        offCtx,
        cssWidth * 0.5,
        cssHeight * 0.5,
        w,
        h,
        text,
        bgColor,
        accentColor,
      );
      cached = { canvas: offscreen, cssHeight, cssWidth };
      if (labelBitmapCache.size >= MAX_LABEL_CACHE_ENTRIES) {
        const oldestKey = labelBitmapCache.keys().next().value;
        if (oldestKey !== undefined) labelBitmapCache.delete(oldestKey);
      }
      labelBitmapCache.set(cacheKey, cached);
      ctx.drawImage(
        offscreen,
        x - cssWidth * 0.5,
        y - cssHeight * 0.5,
        cssWidth,
        cssHeight,
      );
      return;
    }
  }

  ctx.save();
  ctx.font = "800 11.5px var(--font-inter), system-ui, sans-serif";
  let measuredW = labelWidthCache.get(text);
  if (measuredW === undefined) {
    measuredW = ctx.measureText(text).width;
    if (labelWidthCache.size >= 128) labelWidthCache.clear();
    labelWidthCache.set(text, measuredW);
  }
  const w = measuredW + padX * 2;
  paintLabelPlaque(ctx, x, y, w, h, text, bgColor, accentColor);
  ctx.restore();
}
