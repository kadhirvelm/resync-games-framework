import {
  getMossrootTerrainVersion,
  getSanctumTerrainImages,
  type SanctumTerrainImages,
} from "../../data/terrainVisualSet";
import {
  type GridPoint,
  type WorldCamera,
  worldToScreen,
} from "../../logic/wandererSimulation";
import type { WorldMapData } from "../../logic/worldMap";

/** World-unit span of one square terrain chunk (`16 × 16` tiles). */
export const TERRAIN_CHUNK_WORLD_UNITS = 16;

/** Maximum pixel dimension per cached chunk canvas to keep memory & bake time tiny. */
const MAX_CHUNK_CANVAS_PX = 640;

/** Maximum number of baked terrain chunks retained in the LRU cache. */
const MAX_CACHED_CHUNKS = 18;

/** Deterministic `[0, 1)` pseudo-random helper matching `GridPlaneCanvas`. */
function seededUnit(seed: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

interface BakedTerrainChunk {
  canvas: HTMLCanvasElement;
  chunkX: number;
  chunkY: number;
  key: string;
  maxX: number;
  maxY: number;
  minX: number;
  minY: number;
  ppu: number;
}

/**
 * Renders a world's pond (using hand-drawn Sanctum pond art when available,
 * otherwise a shoreline + water ellipse) and its wooden footbridge.
 * Reused by both `TerrainChunkCache` and `GridPlaneCanvas` static caches so
 * open town / overworld maps and Tower maps stay visually identical.
 * @param ctx - Target 2D canvas context
 * @param world - Map descriptor providing `pond` and `bridge` geometry
 * @param toPx - World-to-canvas pixel projection
 * @param ppu - Pixels per world unit on `ctx`
 * @param sanctumArt - Loaded Sanctum terrain images
 */
export function drawWorldPondAndBridge(
  ctx: CanvasRenderingContext2D,
  world: WorldMapData,
  toPx: (pt: GridPoint) => GridPoint,
  ppu: number,
  sanctumArt: SanctumTerrainImages,
): void {
  const isFrostLake = Boolean(world.corridorBounds);

  if (world.pond.radiusX > 0 && world.pond.radiusY > 0) {
    const pondPx = toPx(world.pond.center);
    if (!isFrostLake && sanctumArt.pond) {
      const pw = (world.pond.radiusX + 1.05) * 2 * ppu;
      const ph = (world.pond.radiusY + 0.95) * 2 * ppu;
      ctx.drawImage(
        sanctumArt.pond,
        pondPx.x - pw / 2,
        pondPx.y - ph / 2,
        pw,
        ph,
      );
    } else {
      ctx.save();
      ctx.fillStyle = isFrostLake ? "#eef7fc" : "#c9d4be";
      ctx.beginPath();
      ctx.ellipse(
        pondPx.x,
        pondPx.y,
        (world.pond.radiusX + 0.42) * ppu,
        (world.pond.radiusY + 0.42) * ppu,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();

      ctx.fillStyle = isFrostLake ? "#86c8e8" : "#8bc4df";
      ctx.strokeStyle = isFrostLake ? "#2c79a6" : "#5a8fae";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(
        pondPx.x,
        pondPx.y,
        world.pond.radiusX * ppu,
        world.pond.radiusY * ppu,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isFrostLake ? "#67b2d9" : "#70b0d1";
      ctx.beginPath();
      ctx.ellipse(
        pondPx.x + 0.35 * ppu,
        pondPx.y + 0.18 * ppu,
        world.pond.radiusX * 0.7 * ppu,
        world.pond.radiusY * 0.66 * ppu,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.restore();
    }
  }

  if (world.bridge.width > 0 && world.bridge.height > 0) {
    const bridgeCenter = toPx(world.bridge);
    const bw = world.bridge.width * ppu;
    const bh = world.bridge.height * ppu;
    ctx.save();
    ctx.fillStyle = "rgba(31, 41, 55, 0.16)";
    ctx.fillRect(bridgeCenter.x - bw / 2, bridgeCenter.y - bh / 2 + 6, bw, bh);
    ctx.fillStyle = "#c0996c";
    ctx.strokeStyle = "#6c5234";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(bridgeCenter.x - bw / 2, bridgeCenter.y - bh / 2, bw, bh, 5);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "rgba(108, 82, 52, 0.45)";
    ctx.lineWidth = 1.2;
    const planks = 14;
    for (let i = 1; i < planks; i += 1) {
      const px = bridgeCenter.x - bw / 2 + (bw / planks) * i;
      ctx.beginPath();
      ctx.moveTo(px, bridgeCenter.y - bh / 2 + 2);
      ctx.lineTo(px, bridgeCenter.y + bh / 2 - 2);
      ctx.stroke();
    }
    ctx.restore();
  }
}

/**
 * Checks whether a world-space pond or bridge footprint overlaps a chunk box.
 */
function chunkOverlapsWaterOrBridge(
  world: WorldMapData,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
): boolean {
  const pondHalfW = world.pond.radiusX + 1.2;
  const pondHalfH = world.pond.radiusY + 1.1;
  const pondOverlaps =
    world.pond.radiusX > 0 &&
    world.pond.radiusY > 0 &&
    world.pond.center.x + pondHalfW >= minX &&
    world.pond.center.x - pondHalfW <= maxX &&
    world.pond.center.y + pondHalfH >= minY &&
    world.pond.center.y - pondHalfH <= maxY;
  const bridgeHalfW = world.bridge.width * 0.5 + 0.5;
  const bridgeHalfH = world.bridge.height * 0.5 + 0.5;
  const bridgeOverlaps =
    world.bridge.width > 0 &&
    world.bridge.height > 0 &&
    world.bridge.x + bridgeHalfW >= minX &&
    world.bridge.x - bridgeHalfW <= maxX &&
    world.bridge.y + bridgeHalfH >= minY &&
    world.bridge.y - bridgeHalfH <= maxY;
  return pondOverlaps || bridgeOverlaps;
}

/**
 * Discrete, lazily-baked chunked terrain cache for open town and overworld road
 * maps (Haven Town, Whispering Meadow, Bramblewick).
 *
 * Instead of rebuilding a single monolithic `2560px` canvas with expensive blur
 * filters every few steps, each `16×16` world-unit chunk bakes independently
 * into a small `<= 640px` offscreen canvas with bounded LRU eviction and
 * incremental 1-chunk-per-frame streaming while walking.
 */
export class TerrainChunkCache {
  private readonly chunks = new Map<string, BakedTerrainChunk>();
  private artVersion = -1;
  private chunkPpu = 0;
  private worldRef: WorldMapData | null = null;

  /** Drops all cached chunks (e.g. on world swap or teardown). */
  public clear(): void {
    this.chunks.clear();
  }

  /** Returns the current number of cached chunks (useful for diagnostics/tests). */
  public get size(): number {
    return this.chunks.size;
  }

  /**
   * Computes which integer `(chunkX, chunkY)` grid coordinates overlap the
   * current camera viewport (plus a 1-tile safety pad).
   */
  public getVisibleChunkCoords(
    world: WorldMapData,
    camera: WorldCamera,
    width: number,
    height: number,
  ): Array<{ chunkX: number; chunkY: number }> {
    const ppu = Math.max(1, camera.pixelsPerUnit * camera.zoom);
    const halfW = width / (2 * ppu) + 1.5;
    const halfH = height / (2 * ppu) + 1.5;
    const visMinX = Math.max(world.bounds.minX - 2, camera.x - halfW);
    const visMaxX = Math.min(world.bounds.maxX + 2, camera.x + halfW);
    const visMinY = Math.max(world.bounds.minY - 2, camera.y - halfH);
    const visMaxY = Math.min(world.bounds.maxY + 2, camera.y + halfH);

    const minCx = Math.floor(visMinX / TERRAIN_CHUNK_WORLD_UNITS);
    const maxCx = Math.floor(visMaxX / TERRAIN_CHUNK_WORLD_UNITS);
    const minCy = Math.floor(visMinY / TERRAIN_CHUNK_WORLD_UNITS);
    const maxCy = Math.floor(visMaxY / TERRAIN_CHUNK_WORLD_UNITS);

    const coords: Array<{ chunkX: number; chunkY: number }> = [];
    for (let cy = minCy; cy <= maxCy; cy += 1) {
      for (let cx = minCx; cx <= maxCx; cx += 1) {
        coords.push({ chunkX: cx, chunkY: cy });
      }
    }
    return coords;
  }

  /**
   * Draws all visible terrain chunks onto `ctx`, lazily baking at most
   * `maxNewChunksPerFrame` missing chunks so camera panning never stalls.
   * @param ctx - Destination viewport canvas context
   * @param world - Active `WorldMapData`
   * @param camera - Current follow camera
   * @param width - Viewport CSS width
   * @param height - Viewport CSS height
   * @param dprCap - Current adaptive DPR cap
   * @param maxNewChunksPerFrame - Cap on new chunk bakes this frame (`Infinity` to prime behind a loading screen)
   * @returns Number of chunks freshly baked during this call
   */
  public drawVisibleChunks(
    ctx: CanvasRenderingContext2D,
    world: WorldMapData,
    camera: WorldCamera,
    width: number,
    height: number,
    dprCap: number,
    maxNewChunksPerFrame = 1,
  ): number {
    if (typeof document === "undefined") return 0;

    const screenPpu = Math.max(1, camera.pixelsPerUnit * camera.zoom);
    const dprBoost = Math.min(window.devicePixelRatio || 1, dprCap, 1.5);
    const desiredChunkPpu = Math.min(
      screenPpu * dprBoost,
      MAX_CHUNK_CANVAS_PX / TERRAIN_CHUNK_WORLD_UNITS,
    );
    const currentArtVersion = getMossrootTerrainVersion();

    if (
      this.worldRef !== world ||
      this.artVersion !== currentArtVersion ||
      Math.abs(this.chunkPpu - desiredChunkPpu) > 2.5
    ) {
      this.chunks.clear();
      this.worldRef = world;
      this.artVersion = currentArtVersion;
      this.chunkPpu = desiredChunkPpu;
    }

    // Paint warm parchment base so any chunk queued for next frame never flashes black.
    ctx.fillStyle = "#e6e9cf";
    ctx.fillRect(0, 0, width, height);

    const coords = this.getVisibleChunkCoords(world, camera, width, height);
    // Prioritize chunks closest to camera center first.
    const camCx = camera.x / TERRAIN_CHUNK_WORLD_UNITS;
    const camCy = camera.y / TERRAIN_CHUNK_WORLD_UNITS;
    coords.sort((a, b) => {
      const da = Math.hypot(a.chunkX + 0.5 - camCx, a.chunkY + 0.5 - camCy);
      const db = Math.hypot(b.chunkX + 0.5 - camCx, b.chunkY + 0.5 - camCy);
      return da - db;
    });

    let bakedCount = 0;
    for (const { chunkX, chunkY } of coords) {
      const key = `${chunkX},${chunkY}`;
      let chunk: BakedTerrainChunk | null | undefined = this.chunks.get(key);
      if (chunk) {
        // Touch LRU entry
        this.chunks.delete(key);
        this.chunks.set(key, chunk);
      } else if (bakedCount < maxNewChunksPerFrame) {
        chunk = this.bakeChunk(world, chunkX, chunkY, this.chunkPpu);
        if (chunk) {
          this.chunks.set(key, chunk);
          bakedCount += 1;
          while (this.chunks.size > MAX_CACHED_CHUNKS) {
            const oldestKey = this.chunks.keys().next().value;
            if (!oldestKey) break;
            this.chunks.delete(oldestKey);
          }
        }
      }

      if (!chunk) continue;

      const topLeft = worldToScreen(
        { x: chunk.minX, y: chunk.maxY },
        camera,
        width,
        height,
      );
      const drawW = Math.ceil(TERRAIN_CHUNK_WORLD_UNITS * screenPpu) + 1;
      const drawH = Math.ceil(TERRAIN_CHUNK_WORLD_UNITS * screenPpu) + 1;
      ctx.drawImage(
        chunk.canvas,
        Math.floor(topLeft.x),
        Math.floor(topLeft.y),
        drawW,
        drawH,
      );
    }

    return bakedCount;
  }

  private bakeChunk(
    world: WorldMapData,
    chunkX: number,
    chunkY: number,
    chunkPpu: number,
  ): BakedTerrainChunk | null {
    const minX = chunkX * TERRAIN_CHUNK_WORLD_UNITS;
    const maxX = minX + TERRAIN_CHUNK_WORLD_UNITS;
    const minY = chunkY * TERRAIN_CHUNK_WORLD_UNITS;
    const maxY = minY + TERRAIN_CHUNK_WORLD_UNITS;

    const canvasW = Math.max(
      1,
      Math.ceil(TERRAIN_CHUNK_WORLD_UNITS * chunkPpu),
    );
    const canvasH = canvasW;
    const canvas = document.createElement("canvas");
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return null;

    const toPx = (pt: GridPoint): GridPoint => ({
      x: (pt.x - minX) * chunkPpu,
      y: (maxY - pt.y) * chunkPpu,
    });

    const sanctumArt = getSanctumTerrainImages();
    const buildWorldLockedPattern = (
      img: HTMLImageElement,
      tileWorldUnits: number,
    ): CanvasPattern | null => {
      const pattern = ctx.createPattern(img, "repeat");
      if (!pattern) return null;
      const scale = (tileWorldUnits * chunkPpu) / Math.max(1, img.width);
      const originX = -minX * chunkPpu;
      const originY = maxY * chunkPpu;
      pattern.setTransform(
        new DOMMatrix().translate(originX, originY).scale(scale, scale),
      );
      return pattern;
    };

    const groundPattern = sanctumArt.groundTile
      ? buildWorldLockedPattern(sanctumArt.groundTile, 5.2)
      : null;
    const pathPattern = sanctumArt.pathTile
      ? buildWorldLockedPattern(sanctumArt.pathTile, 3.6)
      : null;

    // 1. Base meadow fill
    ctx.fillStyle = groundPattern ?? "#e6e9cf";
    ctx.fillRect(0, 0, canvasW, canvasH);

    // 2. Soft meadow color patches intersecting this chunk
    for (const patch of world.meadowPatches) {
      const maxR = Math.max(patch.radiusX, patch.radiusY) + 1;
      if (
        patch.x + maxR < minX ||
        patch.x - maxR > maxX ||
        patch.y + maxR < minY ||
        patch.y - maxR > maxY
      ) {
        continue;
      }
      const p = toPx(patch);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(-patch.rotation);
      ctx.globalAlpha = groundPattern ? 0.24 : 0.78;
      ctx.fillStyle = patch.color;
      ctx.beginPath();
      ctx.ellipse(
        0,
        0,
        patch.radiusX * chunkPpu,
        patch.radiusY * chunkPpu,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.restore();
    }

    // 3. Deterministic hand-drawn scatter decals inside this chunk
    const readyDecals = sanctumArt.scatterDecals.filter(
      (img): img is HTMLImageElement => img !== null,
    );
    if (groundPattern && readyDecals.length > 0) {
      const step = 3.2;
      const xStart = Math.floor(minX / step);
      const xEnd = Math.ceil(maxX / step);
      const yStart = Math.floor(minY / step);
      const yEnd = Math.ceil(maxY / step);
      for (let gx = xStart; gx <= xEnd; gx += 1) {
        for (let gy = yStart; gy <= yEnd; gy += 1) {
          const h1 = seededUnit(gx * 73856093 + gy * 19349663);
          if (h1 > 0.32) continue;
          const jx = (seededUnit(gx * 131 + gy * 977) - 0.5) * step * 0.72;
          const jy = (seededUnit(gx * 313 + gy * 457) - 0.5) * step * 0.72;
          const wx = gx * step + jx;
          const wy = gy * step + jy;
          if (
            wx < minX - 1 ||
            wx > maxX + 1 ||
            wy < minY - 1 ||
            wy > maxY + 1
          ) {
            continue;
          }
          if (Math.hypot(wx, wy) < 3.4) continue;
          if (
            Math.hypot(wx - world.pond.center.x, wy - world.pond.center.y) <
            world.pond.radiusX + 1.0
          ) {
            continue;
          }
          const decal =
            readyDecals[
              Math.floor(seededUnit(gx * 19 + gy * 83) * readyDecals.length) %
                readyDecals.length
            ];
          if (!decal) continue;
          const sizePx =
            (0.62 + seededUnit(gx * 211 + gy * 389) * 0.38) * chunkPpu;
          const aspect = decal.naturalHeight / Math.max(1, decal.naturalWidth);
          const p = toPx({ x: wx, y: wy });
          ctx.drawImage(
            decal,
            p.x - sizePx * 0.5,
            p.y - sizePx * aspect * 0.5,
            sizePx,
            sizePx * aspect,
          );
        }
      }
    }

    // 4. Fast multi-pass feathered paths (zero expensive ctx.filter blur!)
    if (world.paths.length > 0) {
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const fadePasses = [
        { alpha: 0.24, widthMult: 1.38 },
        { alpha: 0.52, widthMult: 1.16 },
        { alpha: pathPattern ? 0.88 : 0.92, widthMult: 0.95 },
      ];
      for (const pathItem of world.paths) {
        if (pathItem.points.length < 2) continue;
        // Quick AABB cull against this chunk
        let pMinX = Infinity;
        let pMaxX = -Infinity;
        let pMinY = Infinity;
        let pMaxY = -Infinity;
        for (const pt of pathItem.points) {
          if (pt.x < pMinX) pMinX = pt.x;
          if (pt.x > pMaxX) pMaxX = pt.x;
          if (pt.y < pMinY) pMinY = pt.y;
          if (pt.y > pMaxY) pMaxY = pt.y;
        }
        const pad = pathItem.width * 1.5;
        if (
          pMaxX + pad < minX ||
          pMinX - pad > maxX ||
          pMaxY + pad < minY ||
          pMinY - pad > maxY
        ) {
          continue;
        }

        const firstPoint = pathItem.points[0];
        if (!firstPoint) continue;
        ctx.beginPath();
        const first = toPx(firstPoint);
        ctx.moveTo(first.x, first.y);
        for (let i = 1; i < pathItem.points.length; i += 1) {
          const rawPt = pathItem.points[i];
          if (!rawPt) continue;
          const pt = toPx(rawPt);
          ctx.lineTo(pt.x, pt.y);
        }
        ctx.strokeStyle = pathPattern ?? "#e6d8ba";
        for (const pass of fadePasses) {
          ctx.globalAlpha = pass.alpha;
          ctx.lineWidth = pathItem.width * chunkPpu * pass.widthMult;
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // 5. Haven Town central stone plaza medallion (only for chunks overlapping (0, 0) inside Haven Town)
    const hasHavenPlaza = world.landmarks.some((l) => l.id === "haven-square");
    if (
      hasHavenPlaza &&
      minX <= 3.5 &&
      maxX >= -3.5 &&
      minY <= 3.0 &&
      maxY >= -3.0 &&
      sanctumArt.plazaMedallion
    ) {
      const origin = toPx({ x: 0, y: 0 });
      const plazaW = 6.2 * chunkPpu;
      const plazaH = 5.4 * chunkPpu;
      ctx.drawImage(
        sanctumArt.plazaMedallion,
        origin.x - plazaW / 2,
        origin.y - plazaH / 2,
        plazaW,
        plazaH,
      );
    }

    // 5b. Pond & wooden footbridge (drawn over paths so shoreline stones & planks meet roads cleanly)
    if (chunkOverlapsWaterOrBridge(world, minX, maxX, minY, maxY)) {
      drawWorldPondAndBridge(ctx, world, toPx, chunkPpu, sanctumArt);
    }

    // 6. Grass tufts inside this chunk
    ctx.save();
    ctx.strokeStyle = "rgba(54, 105, 49, 0.56)";
    ctx.lineWidth = Math.max(1.4, chunkPpu * 0.032);
    ctx.lineCap = "round";
    for (const tuft of world.tufts) {
      if (
        tuft.x < minX - 1 ||
        tuft.x > maxX + 1 ||
        tuft.y < minY - 1 ||
        tuft.y > maxY + 1
      ) {
        continue;
      }
      const sp = toPx(tuft);
      const sz = Math.max(3, 4.5 * tuft.scale * (chunkPpu / 52));
      const h = Math.max(5, 6.5 * tuft.scale * (chunkPpu / 52));
      ctx.beginPath();
      ctx.moveTo(sp.x - sz * 0.7, sp.y);
      ctx.lineTo(sp.x - sz * 1.25, sp.y - h);
      ctx.moveTo(sp.x, sp.y);
      ctx.lineTo(sp.x, sp.y - h * 1.18);
      ctx.moveTo(sp.x + sz * 0.7, sp.y);
      ctx.lineTo(sp.x + sz * 1.25, sp.y - h * 0.92);
      ctx.stroke();
    }
    ctx.restore();

    return {
      canvas,
      chunkX,
      chunkY,
      key: `${chunkX},${chunkY}`,
      maxX,
      maxY,
      minX,
      minY,
      ppu: chunkPpu,
    };
  }
}
