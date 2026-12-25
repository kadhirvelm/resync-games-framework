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

/** Loaded runtime terrain artwork for Origin Clearing, Exit Sanctuary, and Haven Town. */
export interface SanctumTerrainImages {
  gatePillar: HTMLImageElement | null;
  groundTile: HTMLImageElement | null;
  npcMayorRowan: HTMLImageElement | null;
  pathTile: HTMLImageElement | null;
  plazaMedallion: HTMLImageElement | null;
  pond: HTMLImageElement | null;
  propBush: HTMLImageElement | null;
  propChest: HTMLImageElement | null;
  propRock: HTMLImageElement | null;
  propSignpost: HTMLImageElement | null;
  propTree: HTMLImageElement | null;
  scatterDecals: readonly (HTMLImageElement | null)[];
  wallTileHorizontal: HTMLImageElement | null;
  wallTileVertical: HTMLImageElement | null;
}

const MOSSROOT_TERRAIN_ROOT = "/the-wanderers/terrain/mossroot";
const SANCTUM_TERRAIN_ROOT = "/the-wanderers/terrain/sanctum";
const TOWER_TERRAIN_ROOT = "/the-wanderers/terrain/tower";

/** Loaded runtime terrain artwork for Tower Ascension staircases, floor pillars, and spire gate. */
export interface TowerTerrainImages {
  ascendingStairs: HTMLImageElement | null;
  astralGatePillar: HTMLImageElement | null;
  fireGatePillar: HTMLImageElement | null;
  frostGatePillar: HTMLImageElement | null;
  towerPortal: HTMLImageElement | null;
  wallStoneTile: HTMLImageElement | null;
}

/** Public asset URLs for Tower Ascension architecture and floor transition stairs. */
export const TOWER_TERRAIN_PATHS = {
  ascendingStairs: `${TOWER_TERRAIN_ROOT}/ascending-stairs.webp`,
  astralGatePillar: `${TOWER_TERRAIN_ROOT}/astral-gate-pillar.webp`,
  fireGatePillar: `${TOWER_TERRAIN_ROOT}/fire-gate-pillar.webp`,
  frostGatePillar: `${TOWER_TERRAIN_ROOT}/frost-gate-pillar.webp`,
  towerPortal: "/the-wanderers/ui/tower-portal.png",
  wallStoneTile: `${TOWER_TERRAIN_ROOT}/wall-stone-tile.webp`,
} as const;

/** Public WebP asset URLs for Sanctum terrain layers, walls, props, NPCs, and floor decals. */
export const SANCTUM_TERRAIN_PATHS = {
  gatePillar: `${SANCTUM_TERRAIN_ROOT}/gate-pillar.webp`,
  groundTile: `${SANCTUM_TERRAIN_ROOT}/ground-tile.webp?v=2`,
  npcMayorRowan: `${SANCTUM_TERRAIN_ROOT}/npc-mayor-rowan.webp`,
  pathTile: `${SANCTUM_TERRAIN_ROOT}/path-tile.webp?v=2`,
  plazaMedallion: `${SANCTUM_TERRAIN_ROOT}/plaza-medallion.webp`,
  pond: `${SANCTUM_TERRAIN_ROOT}/stillwater-pond.webp`,
  propBush: `${SANCTUM_TERRAIN_ROOT}/prop-bush.webp`,
  propChest: `${SANCTUM_TERRAIN_ROOT}/prop-chest.webp`,
  propRock: `${SANCTUM_TERRAIN_ROOT}/prop-rock.webp`,
  propSignpost: `${SANCTUM_TERRAIN_ROOT}/prop-signpost.webp`,
  propTree: `${SANCTUM_TERRAIN_ROOT}/prop-tree.webp`,
  scatterDecals: [
    `${SANCTUM_TERRAIN_ROOT}/scatter-1-daisies.webp`,
    `${SANCTUM_TERRAIN_ROOT}/scatter-2-pebbles.webp`,
    `${SANCTUM_TERRAIN_ROOT}/scatter-3-clover.webp`,
    `${SANCTUM_TERRAIN_ROOT}/scatter-4-wildflowers.webp`,
  ],
  wallTileHorizontal: `${SANCTUM_TERRAIN_ROOT}/wall-tile-horizontal.webp?v=2`,
  wallTileVertical: `${SANCTUM_TERRAIN_ROOT}/wall-tile-vertical.webp?v=2`,
} as const;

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

let cachedSanctumImages: SanctumTerrainImages | null = null;
let cachedSanctumSnapshot: SanctumTerrainImages | null = null;
let cachedSanctumSnapshotVersion = -1;
const sanctumWallPatternCache = new WeakMap<
  CanvasRenderingContext2D,
  { horizontal?: CanvasPattern | null; vertical?: CanvasPattern | null }
>();

const EMPTY_SANCTUM_TERRAIN_IMAGES: SanctumTerrainImages = {
  gatePillar: null,
  groundTile: null,
  npcMayorRowan: null,
  pathTile: null,
  plazaMedallion: null,
  pond: null,
  propBush: null,
  propChest: null,
  propRock: null,
  propSignpost: null,
  propTree: null,
  scatterDecals: [],
  wallTileHorizontal: null,
  wallTileVertical: null,
};

/**
 * Starts loading the hand-drawn Sanctum terrain artwork once in the browser
 * and returns the current ready images (`null` while still decoding so
 * procedural rendering stays active as a seamless fallback).
 * @returns Loaded Sanctum terrain image slots
 */
export function getSanctumTerrainImages(): SanctumTerrainImages {
  if (typeof Image === "undefined") {
    return EMPTY_SANCTUM_TERRAIN_IMAGES;
  }
  if (!cachedSanctumImages) {
    cachedSanctumImages = {
      gatePillar: loadImage(SANCTUM_TERRAIN_PATHS.gatePillar),
      groundTile: loadImage(SANCTUM_TERRAIN_PATHS.groundTile),
      npcMayorRowan: loadImage(SANCTUM_TERRAIN_PATHS.npcMayorRowan),
      pathTile: loadImage(SANCTUM_TERRAIN_PATHS.pathTile),
      plazaMedallion: loadImage(SANCTUM_TERRAIN_PATHS.plazaMedallion),
      pond: loadImage(SANCTUM_TERRAIN_PATHS.pond),
      propBush: loadImage(SANCTUM_TERRAIN_PATHS.propBush),
      propChest: loadImage(SANCTUM_TERRAIN_PATHS.propChest),
      propRock: loadImage(SANCTUM_TERRAIN_PATHS.propRock),
      propSignpost: loadImage(SANCTUM_TERRAIN_PATHS.propSignpost),
      propTree: loadImage(SANCTUM_TERRAIN_PATHS.propTree),
      scatterDecals: SANCTUM_TERRAIN_PATHS.scatterDecals.map(loadImage),
      wallTileHorizontal: loadImage(SANCTUM_TERRAIN_PATHS.wallTileHorizontal),
      wallTileVertical: loadImage(SANCTUM_TERRAIN_PATHS.wallTileVertical),
    };
  }
  if (cachedSanctumSnapshot && cachedSanctumSnapshotVersion === loadedVersion) {
    return cachedSanctumSnapshot;
  }
  cachedSanctumSnapshotVersion = loadedVersion;
  cachedSanctumSnapshot = {
    gatePillar: isReady(cachedSanctumImages.gatePillar)
      ? cachedSanctumImages.gatePillar
      : null,
    groundTile: isReady(cachedSanctumImages.groundTile)
      ? cachedSanctumImages.groundTile
      : null,
    npcMayorRowan: isReady(cachedSanctumImages.npcMayorRowan)
      ? cachedSanctumImages.npcMayorRowan
      : null,
    pathTile: isReady(cachedSanctumImages.pathTile)
      ? cachedSanctumImages.pathTile
      : null,
    plazaMedallion: isReady(cachedSanctumImages.plazaMedallion)
      ? cachedSanctumImages.plazaMedallion
      : null,
    pond: isReady(cachedSanctumImages.pond) ? cachedSanctumImages.pond : null,
    propBush: isReady(cachedSanctumImages.propBush)
      ? cachedSanctumImages.propBush
      : null,
    propChest: isReady(cachedSanctumImages.propChest)
      ? cachedSanctumImages.propChest
      : null,
    propRock: isReady(cachedSanctumImages.propRock)
      ? cachedSanctumImages.propRock
      : null,
    propSignpost: isReady(cachedSanctumImages.propSignpost)
      ? cachedSanctumImages.propSignpost
      : null,
    propTree: isReady(cachedSanctumImages.propTree)
      ? cachedSanctumImages.propTree
      : null,
    scatterDecals: cachedSanctumImages.scatterDecals.filter(isReady),
    wallTileHorizontal: isReady(cachedSanctumImages.wallTileHorizontal)
      ? cachedSanctumImages.wallTileHorizontal
      : null,
    wallTileVertical: isReady(cachedSanctumImages.wallTileVertical)
      ? cachedSanctumImages.wallTileVertical
      : null,
  };
  return cachedSanctumSnapshot;
}

/**
 * Returns a cached `CanvasPattern` for Sanctum limestone walls so the 60fps
 * loop never calls `ctx.createPattern` repeatedly per wall segment.
 * @param ctx - Active 2D rendering context
 * @param isHorizontal - Whether the wall runs primarily along X
 * @returns Cached repeating pattern, or `null` while still loading
 */
export function getSanctumWallPattern(
  ctx: CanvasRenderingContext2D,
  isHorizontal: boolean,
): { image: HTMLImageElement; pattern: CanvasPattern } | null {
  const art = getSanctumTerrainImages();
  const img = isHorizontal ? art.wallTileHorizontal : art.wallTileVertical;
  if (!img) return null;
  let entry = sanctumWallPatternCache.get(ctx);
  if (!entry) {
    entry = {};
    sanctumWallPatternCache.set(ctx, entry);
  }
  const key = isHorizontal ? "horizontal" : "vertical";
  if (entry[key] === undefined) {
    entry[key] = ctx.createPattern(img, "repeat");
  }
  const pattern = entry[key];
  return pattern ? { image: img, pattern } : null;
}

let cachedTowerImages: TowerTerrainImages | null = null;
let cachedTowerSnapshot: TowerTerrainImages | null = null;
let cachedTowerSnapshotVersion = -1;
const towerWallPatternCache = new WeakMap<
  CanvasRenderingContext2D,
  CanvasPattern | null
>();

const EMPTY_TOWER_IMAGES: TowerTerrainImages = {
  ascendingStairs: null,
  astralGatePillar: null,
  fireGatePillar: null,
  frostGatePillar: null,
  towerPortal: null,
  wallStoneTile: null,
};

/**
 * Starts loading the hand-drawn Tower Ascension artwork (ascending stairs,
 * elemental floor pillars, moss-free stone wall tile, and Haven Town Tower Gate spire)
 * once in the browser and returns the currently decoded images (`null` while loading).
 * @returns Loaded Tower terrain image slots
 */
export function getTowerTerrainImages(): TowerTerrainImages {
  if (typeof Image === "undefined") {
    return EMPTY_TOWER_IMAGES;
  }
  if (!cachedTowerImages) {
    cachedTowerImages = {
      ascendingStairs: loadImage(TOWER_TERRAIN_PATHS.ascendingStairs),
      astralGatePillar: loadImage(TOWER_TERRAIN_PATHS.astralGatePillar),
      fireGatePillar: loadImage(TOWER_TERRAIN_PATHS.fireGatePillar),
      frostGatePillar: loadImage(TOWER_TERRAIN_PATHS.frostGatePillar),
      towerPortal: loadImage(TOWER_TERRAIN_PATHS.towerPortal),
      wallStoneTile: loadImage(TOWER_TERRAIN_PATHS.wallStoneTile),
    };
  }
  if (cachedTowerSnapshot && cachedTowerSnapshotVersion === loadedVersion) {
    return cachedTowerSnapshot;
  }
  cachedTowerSnapshotVersion = loadedVersion;
  cachedTowerSnapshot = {
    ascendingStairs: isReady(cachedTowerImages.ascendingStairs)
      ? cachedTowerImages.ascendingStairs
      : null,
    astralGatePillar: isReady(cachedTowerImages.astralGatePillar)
      ? cachedTowerImages.astralGatePillar
      : null,
    fireGatePillar: isReady(cachedTowerImages.fireGatePillar)
      ? cachedTowerImages.fireGatePillar
      : null,
    frostGatePillar: isReady(cachedTowerImages.frostGatePillar)
      ? cachedTowerImages.frostGatePillar
      : null,
    towerPortal: isReady(cachedTowerImages.towerPortal)
      ? cachedTowerImages.towerPortal
      : null,
    wallStoneTile: isReady(cachedTowerImages.wallStoneTile)
      ? cachedTowerImages.wallStoneTile
      : null,
  };
  return cachedTowerSnapshot;
}

/**
 * Returns a cached seamless, moss-free limestone `CanvasPattern` for Tower walls
 * so horizontal segments, vertical segments, and 90° corners flow together continuously
 * in world space without any seam or interior moss.
 * @param ctx - Active 2D rendering context
 * @returns Cached repeating pattern and source image, or `null` while loading
 */
export function getTowerWallPattern(
  ctx: CanvasRenderingContext2D,
): { image: HTMLImageElement; pattern: CanvasPattern } | null {
  const img = getTowerTerrainImages().wallStoneTile;
  if (!img) return null;
  let pattern = towerWallPatternCache.get(ctx);
  if (pattern === undefined) {
    pattern = ctx.createPattern(img, "repeat");
    towerWallPatternCache.set(ctx, pattern);
  }
  return pattern ? { image: img, pattern } : null;
}

/**
 * Monotonic counter bumped whenever any Mossroot, Sanctum, or Tower terrain image finishes loading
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
