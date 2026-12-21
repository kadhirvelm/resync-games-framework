import type { GridBounds, GridPoint } from "./wandererSimulation";

/** Sight radius (world units) revealed around the character on the minimap. */
export const DEFAULT_FOG_REVEAL_RADIUS = 9.5;

/** Tracks which cells of the open world the player has previously explored. */
export interface FogOfWarState {
  bounds: GridBounds;
  cells: Uint8Array;
  cols: number;
  exploredCount: number;
  rows: number;
}

/**
 * Allocates a fresh fog-of-war mask matching the world bounds at 1-unit cells.
 * @param bounds - Walkable world bounds
 * @param initialPoint - Optional starting point to reveal immediately
 * @param initialRadius - Sight radius revealed around `initialPoint`
 * @returns Initialized fog-of-war state
 */
export function createFogOfWar(
  bounds: GridBounds,
  initialPoint?: GridPoint,
  initialRadius: number = DEFAULT_FOG_REVEAL_RADIUS,
): FogOfWarState {
  const cols = Math.max(1, Math.ceil(bounds.maxX - bounds.minX));
  const rows = Math.max(1, Math.ceil(bounds.maxY - bounds.minY));
  const fog: FogOfWarState = {
    bounds,
    cells: new Uint8Array(cols * rows),
    cols,
    exploredCount: 0,
    rows,
  };
  if (initialPoint) {
    revealFogAt(fog, initialPoint, initialRadius);
  }
  return fog;
}

/**
 * Marks all fog cells within `radius` of `point` as explored.
 * Mutates the underlying `Uint8Array` in place for zero-allocation 60fps updates.
 * @param fog - Active fog-of-war mask
 * @param point - World coordinate (typically the player)
 * @param radius - Sight radius in world units
 * @returns True when at least one new cell became explored
 */
export function revealFogAt(
  fog: FogOfWarState,
  point: GridPoint,
  radius: number = DEFAULT_FOG_REVEAL_RADIUS,
): boolean {
  const { bounds, cells, cols, rows } = fog;
  const minCol = Math.max(0, Math.floor(point.x - radius - bounds.minX));
  const maxCol = Math.min(cols - 1, Math.ceil(point.x + radius - bounds.minX));
  const minRow = Math.max(0, Math.floor(bounds.maxY - (point.y + radius)));
  const maxRow = Math.min(
    rows - 1,
    Math.ceil(bounds.maxY - (point.y - radius)),
  );
  const r2 = radius * radius;
  let changed = false;

  for (let row = minRow; row <= maxRow; row += 1) {
    const cellY = bounds.maxY - (row + 0.5);
    const dy = cellY - point.y;
    for (let col = minCol; col <= maxCol; col += 1) {
      const idx = row * cols + col;
      if (cells[idx] === 1) continue;
      const cellX = bounds.minX + (col + 0.5);
      const dx = cellX - point.x;
      if (dx * dx + dy * dy <= r2) {
        cells[idx] = 1;
        fog.exploredCount += 1;
        changed = true;
      }
    }
  }

  return changed;
}

/**
 * Checks whether the given world coordinate has been discovered by the player.
 * @param fog - Active fog-of-war mask
 * @param point - World coordinate to query
 * @returns True when the cell is explored
 */
export function isPointExplored(fog: FogOfWarState, point: GridPoint): boolean {
  const col = Math.floor(point.x - fog.bounds.minX);
  const row = Math.floor(fog.bounds.maxY - point.y);
  if (col < 0 || col >= fog.cols || row < 0 || row >= fog.rows) {
    return false;
  }
  return fog.cells[row * fog.cols + col] === 1;
}

/**
 * Returns the percentage of the map explored so far as a rounded integer `0–100`.
 * @param fog - Active fog-of-war mask
 * @returns Whole-number percentage explored
 */
export function getExploredPercent(fog: FogOfWarState): number {
  const total = fog.cells.length;
  if (total === 0 || fog.exploredCount === 0) return 0;
  return Math.min(
    100,
    Math.max(1, Math.round((fog.exploredCount / total) * 100)),
  );
}
