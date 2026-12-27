import {
  type VisualSetMediaCache,
  wanderersMediaCache,
} from "../views/canvas/visualSetResolver";

/** Public path for the hand-drawn protective barrier shield bubble sprite. */
export const BARRIER_SHIELD_VFX_SRC =
  "/the-wanderers/vfx/barrier-shield.png?v=1";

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
 * Preloads the hand-drawn barrier shield sprite into the shared media cache.
 * @param cache - Optional media cache override
 */
export function ensureBarrierShieldVfxLoaded(
  cache: VisualSetMediaCache = wanderersMediaCache,
): void {
  cache.getImage(withOrigin(BARRIER_SHIELD_VFX_SRC));
}

/**
 * Returns the decoded barrier shield sprite, or `null` while still loading.
 * @param cache - Optional media cache override
 * @returns Drawable sprite source or `null`
 */
export function getBarrierShieldVfxImage(
  cache: VisualSetMediaCache = wanderersMediaCache,
): CanvasImageSource | null {
  const image = cache.getImage(withOrigin(BARRIER_SHIELD_VFX_SRC));
  if (!image || image.naturalWidth <= 0) return null;
  return image as unknown as CanvasImageSource;
}
