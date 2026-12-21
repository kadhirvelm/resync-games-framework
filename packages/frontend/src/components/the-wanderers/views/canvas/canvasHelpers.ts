const labelWidthCache = new Map<string, number>();

/**
 * Helper to draw a crisp sketchbook pill label above world pickups/shrines.
 * Caches text widths to avoid per-frame font-shaping queries.
 */
export function drawWorldLabel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  bgColor: string,
  accentColor = "#263349",
): void {
  ctx.save();
  ctx.font = "800 11.5px var(--font-inter), system-ui, sans-serif";
  let measuredW = labelWidthCache.get(text);
  if (measuredW === undefined) {
    measuredW = ctx.measureText(text).width;
    if (labelWidthCache.size >= 128) labelWidthCache.clear();
    labelWidthCache.set(text, measuredW);
  }
  const padX = 10;
  const w = measuredW + padX * 2;
  const h = 23;

  ctx.fillStyle = bgColor;
  ctx.strokeStyle = "#263349";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - h / 2, w, h, 9);
  ctx.fill();
  ctx.stroke();

  // Accent dot on the left of the plaque
  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.arc(x - w / 2 + 6, y, 2.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#263349";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + 2, y + 0.5);
  ctx.restore();
}
