import type {
  CutoutCleanupOptions,
  CutoutCleanupPreset,
  CutoutCleanupStats,
} from "@resync-game-framework/api";
import sharp from "sharp";

const CARDINAL_DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

const RING_DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;

/** Low-level options driving {@link cleanupWhiteCutoutRgba} and {@link cleanupWhiteCutoutImage}. */
export interface WhiteCutoutCleanupParams {
  /** Number of white-unmixing edge defringe passes (`0`–`3`, default `2`). */
  defringePasses?: number;
  /** Optional cell width when cleaning a horizontal sprite strip frame-by-frame. */
  frameWidth?: number;
  /** Preset governing how many main white body components stay opaque. */
  preset?: CutoutCleanupPreset;
  /** Keep small floating sparkles/motes surrounded by open transparency (default `true`). */
  preserveSparkles?: boolean;
  /** Flood-fill remove an opaque exterior white background before pocket cleanup (default `false`). */
  stripExteriorWhite?: boolean;
}

/** Raw pixel result from cleaning one image or animation strip frame. */
export interface WhiteCutoutFrameResult {
  fringedPixels: number;
  output: Uint8Array;
  removedComponents: number;
  removedPixels: number;
}

/** Encoded PNG result and stats from cleaning an image buffer or sprite strip. */
export interface WhiteCutoutImageResult {
  buffer: Buffer;
  frameHeight: number;
  frameWidth: number;
  height: number;
  stats: CutoutCleanupStats;
  width: number;
}

interface PresetConfig {
  maxBodyCount: number;
  protectInteriorBox: boolean;
  warmProtectRB: number;
}

const PURE_WHITE_MIN_CHANNEL = 246;
const PURE_WHITE_MAX_SPREAD = 8;
const PURE_WHITE_POCKET_RATIO = 0.35;

interface WhiteComponent {
  avgRB: number;
  cx: number;
  cy: number;
  haloTransparentRatio: number;
  height: number;
  maxX: number;
  maxY: number;
  minNeighborLum: number;
  minX: number;
  minY: number;
  pixels: number[];
  pureWhiteRatio: number;
  size: number;
  width: number;
}

interface ProtectedBodyBounds {
  bottomY: number;
  corePixelSet: Set<number>;
  left: number;
  midTopY: number;
  right: number;
}

const PRESET_CONFIGS: Record<CutoutCleanupPreset, PresetConfig> = {
  "prop-or-halo": {
    maxBodyCount: 0,
    protectInteriorBox: false,
    warmProtectRB: 14,
  },
  "single-body-character": {
    maxBodyCount: 1,
    protectInteriorBox: false,
    warmProtectRB: 9,
  },
  "white-body-character": {
    maxBodyCount: 2,
    protectInteriorBox: true,
    warmProtectRB: 9,
  },
};

/**
 * Resolves caller-provided cleanup options into complete normalized settings.
 * @param params - Optional partial cleanup parameters
 * @returns Normalized {@link CutoutCleanupOptions}
 */
export function resolveCutoutCleanupOptions(
  params: WhiteCutoutCleanupParams = {},
): CutoutCleanupOptions {
  const rawPasses = params.defringePasses ?? 2;
  const defringePasses = Math.max(0, Math.min(3, Math.round(rawPasses)));
  const preset = params.preset ?? "white-body-character";
  const preserveSparkles = params.preserveSparkles ?? true;
  const stripExteriorWhite = params.stripExteriorWhite ?? false;
  const resolved: CutoutCleanupOptions = {
    defringePasses,
    preserveSparkles,
    preset,
    stripExteriorWhite,
  };
  if (params.frameWidth !== undefined) {
    resolved.frameWidth = params.frameWidth;
  }
  return resolved;
}

/**
 * Removes enclosed trapped white background pockets (between branches, halos,
 * rings, hanging vines, or root gaps) and un-mattes white cutout halos on a
 * single raw RGBA frame.
 * @param src - Tightly packed 4-channel RGBA input pixels
 * @param width - Frame width in pixels
 * @param height - Frame height in pixels
 * @param params - Optional preset and edge-cleanup tuning
 * @returns Cleaned RGBA pixel buffer and per-frame pixel metrics
 */
export function cleanupWhiteCutoutRgba(
  src: Uint8Array,
  width: number,
  height: number,
  params: WhiteCutoutCleanupParams = {},
): WhiteCutoutFrameResult {
  const options = resolveCutoutCleanupOptions(params);
  const presetConfig = PRESET_CONFIGS[options.preset];
  const out = new Uint8Array(src);
  const exteriorVisited = options.stripExteriorWhite
    ? stripExteriorWhiteInPlace(out, width, height)
    : new Uint8Array(width * height);

  const isHighRes = width >= 500;
  const components = findCoreWhiteComponents(out, width, height, isHighRes);
  const bodyBounds = selectProtectedBodyBounds(components, presetConfig, width);
  const maxSparkleDim = isHighRes ? 18 : 7;

  const isSparkle = (comp: WhiteComponent): boolean =>
    options.preserveSparkles &&
    comp.width <= maxSparkleDim &&
    comp.height <= maxSparkleDim &&
    comp.haloTransparentRatio >= 0.4 &&
    comp.minNeighborLum >= 120;

  const removeMask = new Uint8Array(width * height);
  let removedComponents = 0;

  for (const comp of components) {
    if (
      isComponentProtected(
        comp,
        bodyBounds,
        presetConfig,
        width,
        isSparkle(comp),
      )
    ) {
      continue;
    }
    removedComponents++;
    for (const pixel of comp.pixels) {
      removeMask[pixel] = 1;
    }
  }

  expandIntoPocketShadows(
    out,
    removeMask,
    bodyBounds,
    presetConfig,
    width,
    height,
    isHighRes,
  );

  let removedPixels = 0;
  for (let pixel = 0; pixel < width * height; pixel++) {
    if (removeMask[pixel] !== 1) continue;
    clearPixel(out, pixel);
    removedPixels++;
  }

  const sparkleProtect = buildSparkleProtectMask(
    components,
    isSparkle,
    width,
    height,
    isHighRes,
  );
  const fringedPixels = defringeCutoutEdges(
    out,
    removeMask,
    exteriorVisited,
    bodyBounds.corePixelSet,
    sparkleProtect,
    width,
    height,
    options.defringePasses,
  );

  return {
    fringedPixels,
    output: out,
    removedComponents,
    removedPixels,
  };
}

/**
 * Cleans enclosed white background pockets and matte halos on a PNG, JPEG, or
 * WebP image buffer. When `frameWidth` is supplied, each horizontal frame cell
 * is processed independently so frame boundaries never bleed.
 * @param inputBuffer - Encoded image or horizontal sprite strip bytes
 * @param params - Optional preset and edge-cleanup tuning
 * @returns Cleaned RGBA PNG buffer, dimensions, and aggregated metrics
 */
export async function cleanupWhiteCutoutImage(
  inputBuffer: Buffer,
  params: WhiteCutoutCleanupParams = {},
): Promise<WhiteCutoutImageResult> {
  const { data, info } = await sharp(inputBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const width = info.width;
  const height = info.height;
  const fullOut = new Uint8Array(data);
  const cellWidth =
    params.frameWidth !== undefined && params.frameWidth > 0
      ? Math.min(width, Math.round(params.frameWidth))
      : width;
  const frameCount = Math.max(1, Math.floor(width / cellWidth));

  let removedComponents = 0;
  let removedPixels = 0;
  let fringedPixels = 0;

  for (let frameIndex = 0; frameIndex < frameCount; frameIndex++) {
    const startX = frameIndex * cellWidth;
    const frameSrc = extractFrameRgba(data, width, height, startX, cellWidth);
    const result = cleanupWhiteCutoutRgba(frameSrc, cellWidth, height, params);
    writeFrameRgba(fullOut, result.output, width, height, startX, cellWidth);
    removedComponents += result.removedComponents;
    removedPixels += result.removedPixels;
    fringedPixels += result.fringedPixels;
  }

  const buffer = await sharp(Buffer.from(fullOut), {
    raw: { channels: 4, height, width },
  })
    .png()
    .toBuffer();

  return {
    buffer,
    frameHeight: height,
    frameWidth: cellWidth,
    height,
    stats: {
      frameCount,
      fringedPixels,
      removedComponents,
      removedPixels,
    },
    width,
  };
}

/** Clamps a numeric value into `[min, max]`. */
function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/** Clears one RGBA pixel to fully transparent black. */
function clearPixel(buffer: Uint8Array, pixelIndex: number): void {
  const offset = pixelIndex * 4;
  buffer[offset] = 0;
  buffer[offset + 1] = 0;
  buffer[offset + 2] = 0;
  buffer[offset + 3] = 0;
}

/** Returns whether a pixel is an opaque near-white core pocket candidate. */
function isCoreWhitePixel(rgba: Uint8Array, pixelIndex: number): boolean {
  const offset = pixelIndex * 4;
  const a = rgba[offset + 3] ?? 0;
  if (a < 100) return false;
  const r = rgba[offset] ?? 0;
  const g = rgba[offset + 1] ?? 0;
  const b = rgba[offset + 2] ?? 0;
  const min = Math.min(r, g, b);
  const max = Math.max(r, g, b);
  return min >= 198 && max - min <= 34;
}

/** Flood-fills opaque near-white exterior border pixels to alpha `0` in-place. */
function stripExteriorWhiteInPlace(
  rgba: Uint8Array,
  width: number,
  height: number,
): Uint8Array {
  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;

  const tryEnqueue = (x: number, y: number): void => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const pixel = y * width + x;
    if (visited[pixel] === 1) return;
    const offset = pixel * 4;
    const r = rgba[offset] ?? 0;
    const g = rgba[offset + 1] ?? 0;
    const b = rgba[offset + 2] ?? 0;
    const a = rgba[offset + 3] ?? 0;
    if (a < 100 || r < 236 || g < 236 || b < 236) return;
    visited[pixel] = 1;
    queue[tail++] = pixel;
  };

  for (let x = 0; x < width; x++) {
    tryEnqueue(x, 0);
    tryEnqueue(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    tryEnqueue(0, y);
    tryEnqueue(width - 1, y);
  }

  while (head < tail) {
    const pixel = queue[head++];
    if (pixel === undefined) continue;
    const x = pixel % width;
    const y = (pixel - x) / width;
    clearPixel(rgba, pixel);
    tryEnqueue(x + 1, y);
    tryEnqueue(x - 1, y);
    tryEnqueue(x, y + 1);
    tryEnqueue(x, y - 1);
  }

  return visited;
}

/** Finds all 4-connected near-white regions sorted largest-first. */
function findCoreWhiteComponents(
  rgba: Uint8Array,
  width: number,
  height: number,
  isHighRes: boolean,
): WhiteComponent[] {
  const visited = new Uint8Array(width * height);
  const components: WhiteComponent[] = [];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const start = y * width + x;
      if (visited[start] === 1 || !isCoreWhitePixel(rgba, start)) continue;
      components.push(
        traceWhiteComponent(rgba, visited, start, width, height, isHighRes),
      );
    }
  }

  components.sort((left, right) => right.size - left.size);
  return components;
}

/** Traces one 4-connected near-white component and measures its ink/air halo. */
function traceWhiteComponent(
  rgba: Uint8Array,
  visited: Uint8Array,
  start: number,
  width: number,
  height: number,
  isHighRes: boolean,
): WhiteComponent {
  const queue: number[] = [start];
  visited[start] = 1;
  const pixels: number[] = [];
  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;
  let pureWhiteCount = 0;
  let sumRB = 0;
  let sumX = 0;
  let sumY = 0;

  let head = 0;
  while (head < queue.length) {
    const pixel = queue[head++];
    if (pixel === undefined) continue;
    const x = pixel % width;
    const y = (pixel - x) / width;
    const offset = pixel * 4;
    const r = rgba[offset] ?? 0;
    const g = rgba[offset + 1] ?? 0;
    const b = rgba[offset + 2] ?? 0;
    pixels.push(pixel);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    sumRB += r - b;
    const minCh = Math.min(r, g, b);
    const maxCh = Math.max(r, g, b);
    if (
      minCh >= PURE_WHITE_MIN_CHANNEL &&
      maxCh - minCh <= PURE_WHITE_MAX_SPREAD
    ) {
      pureWhiteCount++;
    }
    sumX += x;
    sumY += y;

    for (const [dx, dy] of CARDINAL_DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      const next = ny * width + nx;
      if (visited[next] === 1 || !isCoreWhitePixel(rgba, next)) continue;
      visited[next] = 1;
      queue.push(next);
    }
  }

  const { haloTransparentRatio, minNeighborLum } = measureComponentSurround(
    rgba,
    pixels,
    width,
    height,
    isHighRes,
  );
  const size = pixels.length;

  return {
    avgRB: sumRB / size,
    cx: sumX / size,
    cy: sumY / size,
    haloTransparentRatio,
    height: maxY - minY + 1,
    maxX,
    maxY,
    minNeighborLum,
    minX,
    minY,
    pixels,
    pureWhiteRatio: pureWhiteCount / size,
    size,
    width: maxX - minX + 1,
  };
}

/** Measures nearby dark ink contrast and outer-ring transparency for sparkle detection. */
function measureComponentSurround(
  rgba: Uint8Array,
  pixels: readonly number[],
  width: number,
  height: number,
  isHighRes: boolean,
): { haloTransparentRatio: number; minNeighborLum: number } {
  const haloRadius = isHighRes ? 5 : 2;
  const inkRadius = isHighRes ? 3 : 2;
  const inComp = new Set(pixels);
  const seenRing = new Set(pixels);
  let ringTotal = 0;
  let ringTransparent = 0;
  let minNeighborLum = 255;

  for (const pixel of pixels) {
    const x = pixel % width;
    const y = (pixel - x) / width;

    for (let dy = -inkRadius; dy <= inkRadius; dy++) {
      for (let dx = -inkRadius; dx <= inkRadius; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
        const neighbor = ny * width + nx;
        if (inComp.has(neighbor)) continue;
        const offset = neighbor * 4;
        if ((rgba[offset + 3] ?? 0) < 130) continue;
        const lum =
          ((rgba[offset] ?? 0) +
            (rgba[offset + 1] ?? 0) +
            (rgba[offset + 2] ?? 0)) /
          3;
        if (lum < minNeighborLum) minNeighborLum = lum;
      }
    }

    for (const [dx, dy] of RING_DIRS) {
      const nx = x + dx * haloRadius;
      const ny = y + dy * haloRadius;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) {
        ringTotal++;
        ringTransparent++;
        continue;
      }
      const neighbor = ny * width + nx;
      if (seenRing.has(neighbor)) continue;
      seenRing.add(neighbor);
      ringTotal++;
      if ((rgba[neighbor * 4 + 3] ?? 0) < 80) ringTransparent++;
    }
  }

  return {
    haloTransparentRatio: ringTotal > 0 ? ringTransparent / ringTotal : 0,
    minNeighborLum,
  };
}

/** Identifies the protected foreground white body components and central silhouette box. */
function selectProtectedBodyBounds(
  components: readonly WhiteComponent[],
  presetConfig: PresetConfig,
  width: number,
): ProtectedBodyBounds {
  const corePixelSet = new Set<number>();
  const protectedBodies = components.slice(0, presetConfig.maxBodyCount);
  const mainBody = components[0];
  if (presetConfig.maxBodyCount === 1 && mainBody) {
    protectedBodies.push(
      ...selectBeltedLowerBellyComponents(components, mainBody),
    );
  }
  for (const body of protectedBodies) {
    for (const pixel of body.pixels) {
      corePixelSet.add(pixel);
    }
  }

  if (!presetConfig.protectInteriorBox || protectedBodies.length < 2) {
    return {
      bottomY: -1,
      corePixelSet,
      left: width,
      midTopY: Number.POSITIVE_INFINITY,
      right: -1,
    };
  }

  const first = protectedBodies[0];
  const second = protectedBodies[1];
  if (!first || !second) {
    return {
      bottomY: -1,
      corePixelSet,
      left: width,
      midTopY: Number.POSITIVE_INFINITY,
      right: -1,
    };
  }

  const upper = first.cy < second.cy ? first : second;
  const lower = first.cy < second.cy ? second : first;
  const upperHeight = upper.maxY - upper.minY + 1;
  const inset = Math.round(width * 0.04);

  return {
    bottomY: lower.maxY - 2,
    corePixelSet,
    left: Math.min(upper.minX, lower.minX) + inset,
    midTopY: upper.minY + upperHeight * 0.25,
    right: Math.max(upper.maxX, lower.maxX) - inset,
  };
}

/**
 * Protects lower-belly white regions separated from the main torso by a belt
 * so `single-body-character` removes an oversized halo pocket above the head
 * without punching holes in the lower body directly underneath the belt.
 */
function selectBeltedLowerBellyComponents(
  components: readonly WhiteComponent[],
  main: WhiteComponent,
): WhiteComponent[] {
  const mainWidth = main.maxX - main.minX + 1;
  const mainHeight = main.maxY - main.minY + 1;
  const maxBeltGap = Math.round(mainHeight * 0.25);
  const tiltOverlapY = Math.round(mainHeight * 0.12);
  const tiltMarginX = Math.round(mainWidth * 0.08);
  return components.slice(1).filter((comp) => {
    const gapBelowMain = comp.minY - main.maxY;
    if (gapBelowMain < -tiltOverlapY || gapBelowMain > maxBeltGap) return false;
    if (comp.cy < main.maxY - Math.round(mainHeight * 0.08)) return false;
    if (comp.cx < main.minX - tiltMarginX) return false;
    if (comp.cx > main.maxX + tiltMarginX) return false;
    return comp.haloTransparentRatio < 0.35;
  });
}

/** Returns true when a near-white component should remain opaque. */
function isComponentProtected(
  comp: WhiteComponent,
  bodyBounds: ProtectedBodyBounds,
  presetConfig: PresetConfig,
  _width: number,
  isSparkleComp: boolean,
): boolean {
  const firstPixel = comp.pixels[0];
  if (firstPixel !== undefined && bodyBounds.corePixelSet.has(firstPixel)) {
    return true;
  }
  if (
    comp.avgRB >= presetConfig.warmProtectRB &&
    comp.pureWhiteRatio < PURE_WHITE_POCKET_RATIO
  ) {
    return true;
  }
  if (
    presetConfig.protectInteriorBox &&
    comp.cx >= bodyBounds.left &&
    comp.cx <= bodyBounds.right &&
    comp.cy >= bodyBounds.midTopY &&
    comp.cy <= bodyBounds.bottomY
  ) {
    return true;
  }
  return isSparkleComp;
}

/** Expands removed pockets into contiguous pale neutral shadow pixels. */
function expandIntoPocketShadows(
  rgba: Uint8Array,
  removeMask: Uint8Array,
  bodyBounds: ProtectedBodyBounds,
  presetConfig: PresetConfig,
  width: number,
  height: number,
  isHighRes: boolean,
): void {
  const queue: number[] = [];
  for (let pixel = 0; pixel < width * height; pixel++) {
    if (removeMask[pixel] === 1) queue.push(pixel);
  }
  const visited = new Uint8Array(removeMask);
  const distance = new Uint8Array(width * height);
  const maxDistance = isHighRes ? 18 : 7;

  let head = 0;
  while (head < queue.length) {
    const pixel = queue[head++];
    if (pixel === undefined) continue;
    const step = distance[pixel] ?? 0;
    if (step >= maxDistance) continue;
    const x = pixel % width;
    const y = (pixel - x) / width;

    for (const [dx, dy] of CARDINAL_DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      const next = ny * width + nx;
      if (visited[next] === 1 || bodyBounds.corePixelSet.has(next)) continue;
      if (
        presetConfig.protectInteriorBox &&
        nx >= bodyBounds.left &&
        nx <= bodyBounds.right &&
        ny >= bodyBounds.midTopY &&
        ny <= bodyBounds.bottomY
      ) {
        continue;
      }
      const offset = next * 4;
      const a = rgba[offset + 3] ?? 0;
      if (a < 80) continue;
      const r = rgba[offset] ?? 0;
      const g = rgba[offset + 1] ?? 0;
      const b = rgba[offset + 2] ?? 0;
      if (
        Math.min(r, g, b) < 170 ||
        Math.max(r, g, b) - Math.min(r, g, b) > 24
      ) {
        continue;
      }
      visited[next] = 1;
      removeMask[next] = 1;
      distance[next] = step + 1;
      queue.push(next);
    }
  }
}

/** Builds a padded pixel mask keeping floating sparkles intact during edge defringing. */
function buildSparkleProtectMask(
  components: readonly WhiteComponent[],
  isSparkle: (comp: WhiteComponent) => boolean,
  width: number,
  height: number,
  isHighRes: boolean,
): Uint8Array {
  const mask = new Uint8Array(width * height);
  const pad = isHighRes ? 4 : 2;
  for (const comp of components) {
    if (!isSparkle(comp)) continue;
    const yStart = Math.max(0, comp.minY - pad);
    const yEnd = Math.min(height - 1, comp.maxY + pad);
    const xStart = Math.max(0, comp.minX - pad);
    const xEnd = Math.min(width - 1, comp.maxX + pad);
    for (let y = yStart; y <= yEnd; y++) {
      for (let x = xStart; x <= xEnd; x++) {
        mask[y * width + x] = 1;
      }
    }
  }
  return mask;
}

/** Un-mattes neutral white/grey fringe pixels touching transparent regions. */
function defringeCutoutEdges(
  out: Uint8Array,
  removeMask: Uint8Array,
  exteriorVisited: Uint8Array,
  corePixelSet: Set<number>,
  sparkleProtect: Uint8Array,
  width: number,
  height: number,
  passes: number,
): number {
  let fringedPixels = 0;

  for (let pass = 0; pass < passes; pass++) {
    const snapshot = new Uint8Array(out);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const pixel = y * width + x;
        if (
          removeMask[pixel] === 1 ||
          exteriorVisited[pixel] === 1 ||
          corePixelSet.has(pixel) ||
          sparkleProtect[pixel] === 1
        ) {
          continue;
        }
        if (!shouldDefringePixel(snapshot, removeMask, x, y, width, height)) {
          continue;
        }
        unmixWhiteFringePixel(out, snapshot, pixel);
        fringedPixels++;
      }
    }
  }

  return fringedPixels;
}

/** Checks whether a boundary pixel is a neutral white matte halo eligible for unmixing. */
function shouldDefringePixel(
  snapshot: Uint8Array,
  removeMask: Uint8Array,
  x: number,
  y: number,
  width: number,
  height: number,
): boolean {
  const offset = (y * width + x) * 4;
  if ((snapshot[offset + 3] ?? 0) < 20) return false;

  let touchesTransparent = false;
  let touchesRemovedPocket = false;
  let opaqueNeighbors = 0;

  for (const [dx, dy] of CARDINAL_DIRS) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || nx >= width || ny < 0 || ny >= height) {
      touchesTransparent = true;
      continue;
    }
    const neighbor = ny * width + nx;
    if ((snapshot[neighbor * 4 + 3] ?? 0) < 45) {
      touchesTransparent = true;
    } else {
      opaqueNeighbors++;
    }
    if (removeMask[neighbor] === 1) {
      touchesRemovedPocket = true;
    }
  }

  if (!touchesTransparent) return false;
  if (opaqueNeighbors <= 1 && !touchesRemovedPocket) return false;

  const r = snapshot[offset] ?? 0;
  const g = snapshot[offset + 1] ?? 0;
  const b = snapshot[offset + 2] ?? 0;
  const lum = (r + g + b) / 3;
  const sat = Math.max(r, g, b) - Math.min(r, g, b);
  return lum >= 122 && sat <= 36;
}

/** Subtracts blended pure white from one fringe pixel and scales its alpha down. */
function unmixWhiteFringePixel(
  out: Uint8Array,
  snapshot: Uint8Array,
  pixel: number,
): void {
  const offset = pixel * 4;
  const r = snapshot[offset] ?? 0;
  const g = snapshot[offset + 1] ?? 0;
  const b = snapshot[offset + 2] ?? 0;
  const a = snapshot[offset + 3] ?? 0;
  const lum = (r + g + b) / 3;
  const whiteWeight = clamp((lum - 95) / (230 - 95), 0, 1);
  const keepAlpha = 1 - whiteWeight;

  if (keepAlpha <= 0.08) {
    clearPixel(out, pixel);
    return;
  }

  out[offset] = Math.round(clamp((r - whiteWeight * 255) / keepAlpha, 0, 255));
  out[offset + 1] = Math.round(
    clamp((g - whiteWeight * 255) / keepAlpha, 0, 255),
  );
  out[offset + 2] = Math.round(
    clamp((b - whiteWeight * 255) / keepAlpha, 0, 255),
  );
  out[offset + 3] = Math.round(clamp(a * keepAlpha, 0, 255));
}

/** Extracts one horizontal sprite-strip cell into a contiguous RGBA buffer. */
function extractFrameRgba(
  sheet: Uint8Array,
  sheetWidth: number,
  height: number,
  startX: number,
  cellWidth: number,
): Uint8Array {
  const cell = new Uint8Array(cellWidth * height * 4);
  for (let y = 0; y < height; y++) {
    const srcOffset = (y * sheetWidth + startX) * 4;
    cell.set(
      sheet.subarray(srcOffset, srcOffset + cellWidth * 4),
      y * cellWidth * 4,
    );
  }
  return cell;
}

/** Copies a processed sprite-strip cell back into the full sheet RGBA buffer. */
function writeFrameRgba(
  sheet: Uint8Array,
  cell: Uint8Array,
  sheetWidth: number,
  height: number,
  startX: number,
  cellWidth: number,
): void {
  for (let y = 0; y < height; y++) {
    const dstOffset = (y * sheetWidth + startX) * 4;
    sheet.set(
      cell.subarray(y * cellWidth * 4, (y + 1) * cellWidth * 4),
      dstOffset,
    );
  }
}
