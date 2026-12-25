import type { GridPoint } from "../logic/wandererSimulation";
import type { WorldMapData } from "../logic/worldMap";

/** Default diameter (CSS px) of the compact circular corner radar. */
export const RADAR_DIAMETER_PX = 116;

/** Pixel dimensions for the enlarged full-map click-to-travel modal base layout. */
export const FULL_MAP_DEFAULT_WIDTH = 176;
export const FULL_MAP_DEFAULT_HEIGHT = 132;
export const FULL_MAP_LINEAR_WIDTH = 264;
export const FULL_MAP_LINEAR_HEIGHT = 64;

/** Result of projecting a world coordinate onto the circular corner radar. */
export interface RadarProjection {
  /** Angle in canvas radians from the radar center toward the point. */
  angle: number;
  /** True when the point lay outside the radar radius and was pinned to the rim. */
  clamped: boolean;
  /** Canvas X coordinate in CSS pixels within the radar circle. */
  x: number;
  /** Canvas Y coordinate in CSS pixels within the radar circle. */
  y: number;
}

/**
 * Computes the logical base width and height for the enlarged full-map modal
 * matched to the active world shape.
 * @param world - Active world or floor-scoped world data
 * @returns Base logical canvas dimensions before modal scaling
 */
export function getFullMapBaseSize(world: WorldMapData): {
  height: number;
  width: number;
} {
  if (world.corridorBounds) {
    return { height: FULL_MAP_LINEAR_HEIGHT, width: FULL_MAP_LINEAR_WIDTH };
  }
  return { height: FULL_MAP_DEFAULT_HEIGHT, width: FULL_MAP_DEFAULT_WIDTH };
}

/**
 * Returns the world-unit view radius shown inside the circular radar so both
 * cozy Haven Town and tall Tower corridors frame comfortably at a glance.
 * @param world - Active world or floor-scoped world data
 * @returns Half-span in world units from center to radar rim
 */
export function getRadarRadiusUnits(world: WorldMapData): number {
  if (world.corridorBounds) {
    return 24;
  }
  const spanX = world.bounds.maxX - world.bounds.minX;
  const spanY = world.bounds.maxY - world.bounds.minY;
  return Math.max(8, Math.max(spanX, spanY) * 0.46);
}

/**
 * Projects a world coordinate onto a rectangular full-map canvas in CSS pixels.
 * @param point - World coordinate
 * @param world - World bounds used for mapping
 * @param width - Canvas width in CSS pixels
 * @param height - Canvas height in CSS pixels
 * @returns Canvas pixel coordinate
 */
export function worldToMapPx(
  point: GridPoint,
  world: WorldMapData,
  width: number,
  height: number,
): GridPoint {
  const spanX = Math.max(0.0001, world.bounds.maxX - world.bounds.minX);
  const spanY = Math.max(0.0001, world.bounds.maxY - world.bounds.minY);
  return {
    x: ((point.x - world.bounds.minX) / spanX) * width,
    y: ((world.bounds.maxY - point.y) / spanY) * height,
  };
}

/**
 * Projects a world coordinate onto the player-centered circular radar, pinning
 * distant targets onto the inner rim when they fall outside `radiusUnits`.
 * @param point - World coordinate to project
 * @param center - Player world position at the center of the radar
 * @param radiusUnits - World-unit radius visible inside the circle
 * @param radarRadiusPx - Visual radius of the circular canvas in CSS pixels
 * @param rimInsetPx - Padding inside the outer rim for clamped directional pins
 * @returns Canvas pixel coordinate, clamp flag, and canvas-space angle
 */
export function projectToRadar(
  point: GridPoint,
  center: GridPoint,
  radiusUnits: number,
  radarRadiusPx: number,
  rimInsetPx = 6,
): RadarProjection {
  const safeUnits = Math.max(0.0001, radiusUnits);
  const dx = point.x - center.x;
  const dy = -(point.y - center.y);
  const pxPerUnit = radarRadiusPx / safeUnits;
  const rawX = dx * pxPerUnit;
  const rawY = dy * pxPerUnit;
  const distPx = Math.hypot(rawX, rawY);
  const maxPx = Math.max(0, radarRadiusPx - rimInsetPx);
  const angle = Math.atan2(rawY, rawX);

  if (distPx <= maxPx || distPx < 0.0001) {
    return {
      angle,
      clamped: false,
      x: radarRadiusPx + rawX,
      y: radarRadiusPx + rawY,
    };
  }

  return {
    angle,
    clamped: true,
    x: radarRadiusPx + Math.cos(angle) * maxPx,
    y: radarRadiusPx + Math.sin(angle) * maxPx,
  };
}

/**
 * Computes the canvas-space facing angle (radians) for the center player arrow
 * using movement velocity when moving, falling back to left/right facing.
 * @param velocity - Current player world velocity
 * @param facing - Current horizontal facing (`-1` left, `1` right)
 * @returns Arrow heading angle in canvas radians (`0` right, `PI/2` down)
 */
export function resolvePlayerRadarAngle(
  velocity: GridPoint,
  facing: -1 | 1,
): number {
  const speed = Math.hypot(velocity.x, velocity.y);
  if (speed > 0.25) {
    return Math.atan2(-velocity.y, velocity.x);
  }
  return facing < 0 ? Math.PI : 0;
}

/** Minimal keyboard event shape checked by the `M` map toggle guard. */
export interface MapHotkeyEventLike {
  altKey: boolean;
  code: string;
  ctrlKey: boolean;
  defaultPrevented: boolean;
  metaKey: boolean;
  repeat: boolean;
  target: EventTarget | null;
}

/**
 * Returns whether pressing `M` should toggle the full-map modal.
 * Ignores modified keys, key repeats, editable form targets, and other open
 * dialogs when the map modal itself is not currently open.
 * @param event - Keydown event details
 * @param mapOpen - Whether the full-map modal is currently open
 * @param hasOtherOpenDialog - Whether another dialog/modal is currently open
 * @returns True when the event should toggle the map modal
 */
export function shouldToggleMapHotkey(
  event: MapHotkeyEventLike,
  mapOpen: boolean,
  hasOtherOpenDialog: boolean,
): boolean {
  if (
    event.defaultPrevented ||
    event.repeat ||
    event.metaKey ||
    event.ctrlKey ||
    event.altKey
  ) {
    return false;
  }
  if (event.code !== "KeyM") return false;
  if (!mapOpen && hasOtherOpenDialog) return false;

  const target = event.target as HTMLElement | null;
  if (target && typeof target.tagName === "string") {
    const tag = target.tagName.toUpperCase();
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
      return false;
    }
    if (target.isContentEditable) return false;
  }
  return true;
}
