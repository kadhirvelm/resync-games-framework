import {
  type VisualSetMediaCache,
  wanderersMediaCache,
} from "../views/canvas/visualSetResolver";

/** Public path for the hand-drawn forward bulldozing wind-and-earth plow sprite. */
export const CHARGE_PLOW_VFX_SRC = "/the-wanderers/vfx/charge-plow.png?v=1";

/** Public path for the hand-drawn horizontal speed-and-dust wake sprite. */
export const CHARGE_WAKE_VFX_SRC = "/the-wanderers/vfx/charge-wake.png?v=1";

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
 * Preloads the hand-drawn bull-rush charge VFX sprites into the shared media cache.
 * @param cache - Optional media cache override
 */
export function ensureChargeVfxLoaded(
  cache: VisualSetMediaCache = wanderersMediaCache,
): void {
  cache.getImage(withOrigin(CHARGE_PLOW_VFX_SRC));
  cache.getImage(withOrigin(CHARGE_WAKE_VFX_SRC));
}

/**
 * Returns the decoded bulldozing charge plow sprite, or `null` while loading.
 * @param cache - Optional media cache override
 * @returns Drawable sprite source or `null`
 */
export function getChargePlowVfxImage(
  cache: VisualSetMediaCache = wanderersMediaCache,
): CanvasImageSource | null {
  const image = cache.getImage(withOrigin(CHARGE_PLOW_VFX_SRC));
  if (!image || image.naturalWidth <= 0) return null;
  return image as unknown as CanvasImageSource;
}

/**
 * Returns the decoded trailing charge wake sprite, or `null` while loading.
 * @param cache - Optional media cache override
 * @returns Drawable sprite source or `null`
 */
export function getChargeWakeVfxImage(
  cache: VisualSetMediaCache = wanderersMediaCache,
): CanvasImageSource | null {
  const image = cache.getImage(withOrigin(CHARGE_WAKE_VFX_SRC));
  if (!image || image.naturalWidth <= 0) return null;
  return image as unknown as CanvasImageSource;
}
