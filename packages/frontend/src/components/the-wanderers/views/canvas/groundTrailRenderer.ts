import type { GroundHazard, GroundTrailStyle } from "../../logic/abilities";
import {
  type GridPoint,
  type WorldCamera,
  worldToScreen,
} from "../../logic/wandererSimulation";

export type { GroundTrailStyle };

/** Single chronological spine sample for a continuous ground trail. */
export interface GroundTrailNode {
  /** Total lifetime of this trail node in seconds. */
  durationSeconds: number;
  /** World-space position of this node. */
  position: GridPoint;
  /** Half-width (radius) in world units. */
  radius: number;
  /** Remaining lifetime in seconds. */
  remainingSeconds: number;
}

/** Uniformly resampled screen-space point along a trail spline. */
export interface SampledRibbonPoint {
  /** Local tangent angle in screen-space radians. */
  angle: number;
  /** Normalized progress along the ribbon (`0` = oldest tail, `1` = freshest head). */
  t: number;
  /** Elapsed age in seconds since this point sprouted (`duration - remaining`). */
  ageSeconds: number;
  /** Remaining fade ratio (`0`..`1`). */
  fade: number;
  /** Local half-width in screen pixels. */
  halfWidthPx: number;
  x: number;
  y: number;
}

/** Rendering options for `drawGroundTrailRibbon`. */
export interface GroundTrailRibbonOptions {
  /** Optional custom accent override for generic styles. */
  accentColor?: string;
  /** Optional directional stamp sprite (e.g. `dash-trail-patch.png`) tiled smoothly along the tangent. */
  stampImage?: CanvasImageSource | null;
  /** Visual theme controlling furrow colors and sprouting edge props. */
  style: GroundTrailStyle;
  /** Monotonic animation clock in seconds. */
  timeSeconds: number;
}

interface TrailPalette {
  core: string;
  edgeInk: string;
  furrow: string;
  glowRgb: string;
  sproutFill: string;
  sproutSecondary: string;
}

const TRAIL_PALETTES: Record<GroundTrailStyle, TrailPalette> = {
  "earth-roots": {
    core: "#fb923c",
    edgeInk: "#2c241b",
    furrow: "#5c4a32",
    glowRgb: "234, 88, 12",
    sproutFill: "#4d6b2a",
    sproutSecondary: "#a3e635",
  },
  fire: {
    core: "#fef08a",
    edgeInk: "#431407",
    furrow: "#9a3412",
    glowRgb: "249, 115, 22",
    sproutFill: "#f97316",
    sproutSecondary: "#facc15",
  },
  frost: {
    core: "#e0f2fe",
    edgeInk: "#0c4a6e",
    furrow: "#0284c7",
    glowRgb: "56, 189, 248",
    sproutFill: "#bae6fd",
    sproutSecondary: "#ffffff",
  },
  lightning: {
    core: "#fef9c3",
    edgeInk: "#1e1b4b",
    furrow: "#4338ca",
    glowRgb: "250, 204, 21",
    sproutFill: "#facc15",
    sproutSecondary: "#fde047",
  },
  poison: {
    core: "#bef264",
    edgeInk: "#14532d",
    furrow: "#3f6212",
    glowRgb: "132, 204, 22",
    sproutFill: "#84cc16",
    sproutSecondary: "#d9f99d",
  },
  shadow: {
    core: "#c4b5fd",
    edgeInk: "#1e1b4b",
    furrow: "#312e81",
    glowRgb: "129, 140, 248",
    sproutFill: "#6366f1",
    sproutSecondary: "#a5b4fc",
  },
};

/**
 * Splits active ground hazards into standalone decals and chronologically ordered
 * ribbon groups keyed by `trailGroupId`.
 * @param hazards - Active ground hazards
 * @returns Standalone hazards and grouped continuous trail chains
 */
export function groupGroundHazardsForRender(hazards: readonly GroundHazard[]): {
  standalone: GroundHazard[];
  trails: GroundHazard[][];
} {
  const standalone: GroundHazard[] = [];
  const byGroup = new Map<string, GroundHazard[]>();

  for (const hazard of hazards) {
    if (!hazard.trailGroupId) {
      standalone.push(hazard);
      continue;
    }
    const existing = byGroup.get(hazard.trailGroupId);
    if (existing) {
      existing.push(hazard);
    } else {
      byGroup.set(hazard.trailGroupId, [hazard]);
    }
  }

  return {
    standalone,
    trails: Array.from(byGroup.values()),
  };
}

/**
 * Resamples a screen-space polyline into evenly spaced points along its arc length
 * so continuous ribbons, texture stamps, and sprouting edge props never bunch up.
 * @param screenNodes - Ordered screen-space nodes
 * @param stepPx - Desired arc-length spacing in pixels
 * @returns Uniformly sampled ribbon points
 */
export function sampleRibbonSpine(
  screenNodes: readonly {
    ageSeconds: number;
    fade: number;
    halfWidthPx: number;
    x: number;
    y: number;
  }[],
  stepPx: number,
): SampledRibbonPoint[] {
  if (screenNodes.length === 0) return [];
  if (screenNodes.length === 1) {
    const only = screenNodes[0];
    if (!only) return [];
    return [{ ...only, angle: 0, t: 1 }];
  }

  const segLengths: number[] = [];
  let totalLen = 0;
  for (let i = 1; i < screenNodes.length; i += 1) {
    const a = screenNodes[i - 1];
    const b = screenNodes[i];
    if (!a || !b) continue;
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    segLengths.push(d);
    totalLen += d;
  }

  if (totalLen < 2) {
    const last = screenNodes[screenNodes.length - 1];
    if (!last) return [];
    return [{ ...last, angle: 0, t: 1 }];
  }

  const safeStep = Math.max(8, stepPx);
  const sampleCount = Math.max(2, Math.min(40, Math.ceil(totalLen / safeStep)));
  const result: SampledRibbonPoint[] = [];

  for (let s = 0; s <= sampleCount; s += 1) {
    const t = s / sampleCount;
    const targetDist = t * totalLen;
    let accum = 0;
    let segIdx = 0;
    while (
      segIdx < segLengths.length - 1 &&
      accum + (segLengths[segIdx] ?? 0) < targetDist
    ) {
      accum += segLengths[segIdx] ?? 0;
      segIdx += 1;
    }
    const a = screenNodes[segIdx];
    const b = screenNodes[segIdx + 1] ?? a;
    if (!a || !b) continue;
    const segLen = Math.max(0.001, segLengths[segIdx] ?? 0.001);
    const localT = Math.max(0, Math.min(1, (targetDist - accum) / segLen));
    result.push({
      ageSeconds: a.ageSeconds + (b.ageSeconds - a.ageSeconds) * localT,
      angle: Math.atan2(b.y - a.y, b.x - a.x),
      fade: a.fade + (b.fade - a.fade) * localT,
      halfWidthPx: a.halfWidthPx + (b.halfWidthPx - a.halfWidthPx) * localT,
      t,
      x: a.x + (b.x - a.x) * localT,
      y: a.y + (b.y - a.y) * localT,
    });
  }

  return result;
}

/**
 * Traces a smooth quadratic-bezier curve through an ordered sequence of screen points.
 */
function traceSmoothSpine(
  ctx: CanvasRenderingContext2D,
  pts: readonly { x: number; y: number }[],
): void {
  const first = pts[0];
  if (!first) return;
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  if (pts.length === 2) {
    const second = pts[1];
    if (second) ctx.lineTo(second.x, second.y);
    return;
  }
  for (let i = 1; i < pts.length - 1; i += 1) {
    const curr = pts[i];
    const next = pts[i + 1];
    if (!curr || !next) continue;
    ctx.quadraticCurveTo(
      curr.x,
      curr.y,
      (curr.x + next.x) * 0.5,
      (curr.y + next.y) * 0.5,
    );
  }
  const last = pts[pts.length - 1];
  if (last) ctx.lineTo(last.x, last.y);
}

/**
 * Draws one sprouting organic edge detail (curling root/leaf, flame lick, frost shard,
 * lightning spark, spore bubble, or shadow wisp) popping outward from a ribbon edge.
 */
function drawSproutingEdgeProp(
  ctx: CanvasRenderingContext2D,
  pt: SampledRibbonPoint,
  index: number,
  style: GroundTrailStyle,
  palette: TrailPalette,
  timeSeconds: number,
): void {
  // Snappy 0.22s pop-in growth as the sliding actor leaves this point behind
  const grow = Math.min(1, pt.ageSeconds / 0.22);
  const ease = 1 - (1 - grow) * (1 - grow);
  if (ease <= 0.05) return;

  const side = index % 2 === 0 ? 1 : -1;
  const perpAngle = pt.angle + side * (Math.PI * 0.5);
  const edgeOffset = pt.halfWidthPx * (0.62 + (index % 3) * 0.14);
  const bx = pt.x + Math.cos(perpAngle) * edgeOffset;
  const by = pt.y + Math.sin(perpAngle) * edgeOffset;
  const scale = Math.max(4, pt.halfWidthPx * 0.36) * ease;

  ctx.save();
  ctx.translate(bx, by);
  ctx.rotate(perpAngle + Math.sin(index * 1.9 + timeSeconds * 2.4) * 0.18);
  ctx.globalAlpha = pt.fade * 0.92;

  if (style === "earth-roots") {
    // Curling mossy briar root + tiny lime sprout leaf
    ctx.strokeStyle = palette.edgeInk;
    ctx.lineWidth = Math.max(2, scale * 0.36);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(scale * 0.7, side * scale * 0.45, scale * 1.25, 0);
    ctx.stroke();

    ctx.strokeStyle = palette.sproutFill;
    ctx.lineWidth = Math.max(1.2, scale * 0.2);
    ctx.stroke();

    if (index % 3 === 0) {
      ctx.fillStyle = palette.sproutSecondary;
      ctx.strokeStyle = palette.edgeInk;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(
        scale * 1.05,
        side * scale * 0.18,
        scale * 0.36,
        scale * 0.2,
        side * 0.4,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.stroke();
    }
  } else if (style === "frost") {
    // Sharp crystalline ice spike
    ctx.fillStyle = palette.sproutFill;
    ctx.strokeStyle = palette.edgeInk;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(0, -scale * 0.35);
    ctx.lineTo(scale * 1.2, 0);
    ctx.lineTo(0, scale * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (style === "fire") {
    // Flickering ember flame tongue
    const flicker = 0.82 + Math.sin(timeSeconds * 12 + index * 2.1) * 0.22;
    ctx.fillStyle =
      index % 2 === 0 ? palette.sproutFill : palette.sproutSecondary;
    ctx.beginPath();
    ctx.moveTo(0, -scale * 0.36);
    ctx.quadraticCurveTo(scale * 0.75 * flicker, 0, scale * 1.15 * flicker, 0);
    ctx.quadraticCurveTo(scale * 0.65 * flicker, scale * 0.38, 0, scale * 0.36);
    ctx.closePath();
    ctx.fill();
  } else if (style === "lightning") {
    // Jagged electric spark fork
    ctx.strokeStyle = palette.sproutFill;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(scale * 0.5, side * scale * 0.35);
    ctx.lineTo(scale * 1.1, -side * scale * 0.15);
    ctx.stroke();
  } else {
    // Toxic spore bubble or shadow wisp
    ctx.fillStyle = palette.sproutFill;
    ctx.strokeStyle = palette.edgeInk;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(scale * 0.6, 0, scale * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Renders a smooth, continuous sprouting ground trail ribbon behind a sliding
 * boss or dashing character power — replacing stacked concentric circles with
 * one cohesive furrow, optional tangent-aligned texture stamps, sprouting edge
 * details, and a glowing inner energy vein.
 * @param ctx - Canvas 2D rendering context
 * @param nodes - Chronologically ordered world-space trail nodes
 * @param camera - Active follow camera
 * @param width - Viewport width in CSS pixels
 * @param height - Viewport height in CSS pixels
 * @param options - Visual style, optional directional stamp sprite, and clock
 */
export function drawGroundTrailRibbon(
  ctx: CanvasRenderingContext2D,
  nodes: readonly GroundTrailNode[],
  camera: WorldCamera,
  width: number,
  height: number,
  options: GroundTrailRibbonOptions,
): void {
  if (nodes.length === 0) return;
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const palette = TRAIL_PALETTES[options.style];

  const screenNodes = nodes.map((node) => {
    const sp = worldToScreen(node.position, camera, width, height);
    const fade = Math.max(0, Math.min(1, node.remainingSeconds / 0.55));
    return {
      ageSeconds: Math.max(0, node.durationSeconds - node.remainingSeconds),
      fade,
      halfWidthPx: Math.max(10, node.radius * ppu * 0.84),
      x: sp.x,
      y: sp.y,
    };
  });

  // Quick viewport cull using ribbon bounding box
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxHalfW = 16;
  let avgFade = 0;
  for (const sn of screenNodes) {
    if (sn.x < minX) minX = sn.x;
    if (sn.x > maxX) maxX = sn.x;
    if (sn.y < minY) minY = sn.y;
    if (sn.y > maxY) maxY = sn.y;
    if (sn.halfWidthPx > maxHalfW) maxHalfW = sn.halfWidthPx;
    avgFade += sn.fade;
  }
  avgFade /= screenNodes.length;
  const margin = maxHalfW * 2 + 40;
  if (
    maxX + margin < 0 ||
    minX - margin > width ||
    maxY + margin < 0 ||
    minY - margin > height
  ) {
    return;
  }

  const samples = sampleRibbonSpine(screenNodes, Math.max(14, maxHalfW * 0.65));
  if (samples.length === 0) return;

  const breathe = 0.82 + Math.sin(options.timeSeconds * 6.5) * 0.18;

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // 1. Single continuous soft outer glow/shadow wash (no overlapping circle seams!)
  if (samples.length >= 2) {
    traceSmoothSpine(ctx, samples);
    ctx.globalAlpha = avgFade * 0.24 * breathe;
    ctx.strokeStyle = `rgb(${palette.glowRgb})`;
    ctx.lineWidth = maxHalfW * 2.15;
    ctx.stroke();

    // 2. Continuous gouged earth / elemental furrow body
    ctx.globalAlpha = avgFade * 0.72;
    ctx.strokeStyle = palette.edgeInk;
    ctx.lineWidth = maxHalfW * 1.48;
    ctx.stroke();

    ctx.globalAlpha = avgFade * 0.82;
    ctx.strokeStyle = palette.furrow;
    ctx.lineWidth = maxHalfW * 1.24;
    ctx.stroke();
  }

  // 3. Optional directional texture stamps tiled cleanly along the spline tangent
  if (options.stampImage) {
    const stampStride = samples.length > 6 ? 2 : 1;
    for (let i = 0; i < samples.length; i += stampStride) {
      const pt = samples[i];
      if (!pt) continue;
      const taper =
        0.55 + Math.sin(Math.min(1, pt.t * 1.15) * Math.PI * 0.5) * 0.45;
      const stampW = pt.halfWidthPx * 2.1 * taper;
      const stampH = pt.halfWidthPx * 1.38 * taper;
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pt.angle);
      ctx.globalAlpha = pt.fade * 0.68;
      ctx.drawImage(
        options.stampImage,
        -stampW / 2,
        -stampH / 2,
        stampW,
        stampH,
      );
      ctx.restore();
    }
  }

  // 4. Animated sprouting edge details popping outward behind the sliding actor
  for (let i = 0; i < samples.length; i += 1) {
    const pt = samples[i];
    if (!pt) continue;
    drawSproutingEdgeProp(
      ctx,
      pt,
      i,
      options.style,
      palette,
      options.timeSeconds,
    );
  }

  // 5. Crisp continuous glowing inner core vein so the danger track reads at a glance
  if (samples.length >= 2) {
    traceSmoothSpine(ctx, samples);
    ctx.globalAlpha = avgFade * 0.68 * breathe;
    ctx.strokeStyle = options.accentColor ?? palette.core;
    ctx.lineWidth = Math.max(3, maxHalfW * 0.26);
    ctx.stroke();
  }

  ctx.restore();
}
