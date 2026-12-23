/** Loaded runtime terrain artwork for Mossroot Hollow (Act 1 Earth). */
export interface MossrootTerrainImages {
  bossArenaFloor: HTMLImageElement | null;
  dirtPathTile: HTMLImageElement | null;
  gatePillar: HTMLImageElement | null;
  groundTile: HTMLImageElement | null;
  scatterDecals: readonly (HTMLImageElement | null)[];
  wallTileHorizontal: HTMLImageElement | null;
  wallTileVertical: HTMLImageElement | null;
}

const MOSSROOT_TERRAIN_ROOT = "/the-wanderers/terrain/mossroot";

/** Public WebP asset URLs for Mossroot Hollow terrain layers, walls, and floor decals. */
export const MOSSROOT_TERRAIN_PATHS = {
  bossArenaFloor: `${MOSSROOT_TERRAIN_ROOT}/boss-arena-floor.webp`,
  dirtPathTile: `${MOSSROOT_TERRAIN_ROOT}/dirt-path-tile.webp`,
  gatePillar: `${MOSSROOT_TERRAIN_ROOT}/gate-pillar.webp`,
  groundTile: `${MOSSROOT_TERRAIN_ROOT}/ground-tile.webp`,
  scatterDecals: [
    `${MOSSROOT_TERRAIN_ROOT}/scatter-1-grass.webp`,
    `${MOSSROOT_TERRAIN_ROOT}/scatter-2-pebbles.webp`,
    `${MOSSROOT_TERRAIN_ROOT}/scatter-3-mushrooms.webp`,
    `${MOSSROOT_TERRAIN_ROOT}/scatter-4-flowers.webp`,
    `${MOSSROOT_TERRAIN_ROOT}/scatter-5-fern.webp`,
  ],
  wallTileHorizontal: `${MOSSROOT_TERRAIN_ROOT}/wall-tile-horizontal.webp`,
  wallTileVertical: `${MOSSROOT_TERRAIN_ROOT}/wall-tile-vertical.webp`,
} as const;

let cachedImages: MossrootTerrainImages | null = null;
let cachedSnapshot: MossrootTerrainImages | null = null;
let cachedSnapshotVersion = -1;
let loadedVersion = 0;
const loadListeners = new Set<() => void>();
const wallPatternCache = new WeakMap<
  CanvasRenderingContext2D,
  { horizontal?: CanvasPattern | null; vertical?: CanvasPattern | null }
>();
let cachedArenaCanvas: {
  canvas: HTMLCanvasElement;
  pixelSize: number;
  source: HTMLImageElement;
} | null = null;

const EMPTY_TERRAIN_IMAGES: MossrootTerrainImages = {
  bossArenaFloor: null,
  dirtPathTile: null,
  gatePillar: null,
  groundTile: null,
  scatterDecals: [],
  wallTileHorizontal: null,
  wallTileVertical: null,
};

function isReady(img: HTMLImageElement | null): img is HTMLImageElement {
  return Boolean(img?.complete && img.naturalWidth > 0);
}

function loadImage(src: string): HTMLImageElement {
  const img = new Image();
  img.decoding = "async";
  img.onload = () => {
    loadedVersion += 1;
    for (const listener of loadListeners) {
      listener();
    }
  };
  img.src = src;
  return img;
}

/**
 * Starts loading the hand-drawn Mossroot Hollow terrain artwork once in the
 * browser and returns the current ready images (`null` while still decoding so
 * procedural rendering stays active as a seamless fallback).
 * @returns Loaded Mossroot terrain image slots
 */
export function getMossrootTerrainImages(): MossrootTerrainImages {
  if (typeof Image === "undefined") {
    return EMPTY_TERRAIN_IMAGES;
  }
  if (!cachedImages) {
    cachedImages = {
      bossArenaFloor: loadImage(MOSSROOT_TERRAIN_PATHS.bossArenaFloor),
      dirtPathTile: loadImage(MOSSROOT_TERRAIN_PATHS.dirtPathTile),
      gatePillar: loadImage(MOSSROOT_TERRAIN_PATHS.gatePillar),
      groundTile: loadImage(MOSSROOT_TERRAIN_PATHS.groundTile),
      scatterDecals: MOSSROOT_TERRAIN_PATHS.scatterDecals.map(loadImage),
      wallTileHorizontal: loadImage(MOSSROOT_TERRAIN_PATHS.wallTileHorizontal),
      wallTileVertical: loadImage(MOSSROOT_TERRAIN_PATHS.wallTileVertical),
    };
  }
  if (cachedSnapshot && cachedSnapshotVersion === loadedVersion) {
    return cachedSnapshot;
  }
  cachedSnapshotVersion = loadedVersion;
  cachedSnapshot = {
    bossArenaFloor: isReady(cachedImages.bossArenaFloor)
      ? cachedImages.bossArenaFloor
      : null,
    dirtPathTile: isReady(cachedImages.dirtPathTile)
      ? cachedImages.dirtPathTile
      : null,
    gatePillar: isReady(cachedImages.gatePillar)
      ? cachedImages.gatePillar
      : null,
    groundTile: isReady(cachedImages.groundTile)
      ? cachedImages.groundTile
      : null,
    scatterDecals: cachedImages.scatterDecals.filter(isReady),
    wallTileHorizontal: isReady(cachedImages.wallTileHorizontal)
      ? cachedImages.wallTileHorizontal
      : null,
    wallTileVertical: isReady(cachedImages.wallTileVertical)
      ? cachedImages.wallTileVertical
      : null,
  };
  return cachedSnapshot;
}

/**
 * Returns a cached `CanvasPattern` for Mossroot walls so the 60fps loop never
 * calls `ctx.createPattern` repeatedly per wall segment.
 * @param ctx - Active 2D rendering context
 * @param isHorizontal - Whether the wall runs primarily along X
 * @returns Cached repeating pattern, or `null` while still loading
 */
export function getMossrootWallPattern(
  ctx: CanvasRenderingContext2D,
  isHorizontal: boolean,
): { image: HTMLImageElement; pattern: CanvasPattern } | null {
  const art = getMossrootTerrainImages();
  const img = isHorizontal ? art.wallTileHorizontal : art.wallTileVertical;
  if (!img) return null;
  let entry = wallPatternCache.get(ctx);
  if (!entry) {
    entry = {};
    wallPatternCache.set(ctx, entry);
  }
  const key = isHorizontal ? "horizontal" : "vertical";
  if (entry[key] === undefined) {
    entry[key] = ctx.createPattern(img, "repeat");
  }
  const pattern = entry[key];
  return pattern ? { image: img, pattern } : null;
}

/**
 * Pre-scales the `2048×2048` Mossroot boss arena floor once at exact device
 * pixel size (`imageSmoothingQuality = "high"` paid only once on zoom/resize)
 * so every 60fps frame blits a `1:1` GPU bitmap with zero bicubic cost.
 * @param targetDevicePx - Desired square pixel width/height on screen
 * @returns Pre-scaled canvas, or `null` while the image is still loading
 */
export function getPrescaledMossrootArenaCanvas(
  targetDevicePx: number,
): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const source = getMossrootTerrainImages().bossArenaFloor;
  if (!source) return null;
  const clampedPx = Math.max(64, Math.min(2048, Math.round(targetDevicePx)));
  if (
    cachedArenaCanvas &&
    cachedArenaCanvas.source === source &&
    Math.abs(cachedArenaCanvas.pixelSize - clampedPx) <= 2
  ) {
    return cachedArenaCanvas.canvas;
  }
  const canvas = cachedArenaCanvas?.canvas ?? document.createElement("canvas");
  canvas.width = clampedPx;
  canvas.height = clampedPx;
  const cctx = canvas.getContext("2d");
  if (!cctx) return null;
  cctx.clearRect(0, 0, clampedPx, clampedPx);
  cctx.imageSmoothingEnabled = true;
  cctx.imageSmoothingQuality = "high";
  cctx.drawImage(source, 0, 0, clampedPx, clampedPx);
  cachedArenaCanvas = { canvas, pixelSize: clampedPx, source };
  return canvas;
}

/**
 * Monotonic counter bumped whenever any Mossroot terrain image finishes loading
 * so the canvas renderer knows when to invalidate its static terrain cache.
 * @returns Current loaded-image version number
 */
export function getMossrootTerrainVersion(): number {
  return loadedVersion;
}

/**
 * Subscribes to Mossroot terrain image load completions.
 * @param listener - Callback invoked when a terrain image finishes decoding
 * @returns Unsubscribe function
 */
export function subscribeMossrootTerrainLoad(listener: () => void): () => void {
  loadListeners.add(listener);
  return () => {
    loadListeners.delete(listener);
  };
}
