import {
  type VisualSetMediaCache,
  wanderersMediaCache,
} from "../views/canvas/visualSetResolver";

/** Public path for the hand-drawn Swift/Haste wind-ribbon aura sprite. */
export const SWIFT_WIND_VFX_SRC = "/the-wanderers/vfx/swift-wind.png?v=1";

/**
 * Adds the browser origin so the shared media cache loads from Next.js `public/`.
 * @param path - Root-relative asset path
 * @returns Absolute URL in the browser, unchanged elsewhere
 */
function withOrigin(path: string): string {
  if (typeof window === "undefined") return path;
  const origin = window.location?.origin;
  return origin && origin !== "null" ? `${origin}${path}` : path;
}

/**
 * Preloads the hand-drawn Swift wind-ribbon sprite into the shared media cache.
 * @param cache - Optional media cache override
 */
export function ensureSwiftWindVfxLoaded(
  cache: VisualSetMediaCache = wanderersMediaCache,
): void {
  cache.getImage(withOrigin(SWIFT_WIND_VFX_SRC));
}

/**
 * Returns the decoded Swift wind-ribbon sprite, or `null` while still loading.
 * @param cache - Optional media cache override
 * @returns Drawable sprite source or `null`
 */
export function getSwiftWindVfxImage(
  cache: VisualSetMediaCache = wanderersMediaCache,
): CanvasImageSource | null {
  const image = cache.getImage(withOrigin(SWIFT_WIND_VFX_SRC));
  if (!image || image.naturalWidth <= 0) return null;
  return image as unknown as CanvasImageSource;
}
