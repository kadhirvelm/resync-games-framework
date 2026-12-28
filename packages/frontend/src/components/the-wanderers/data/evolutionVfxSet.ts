import type { AffinityPath } from "./regionContent";

/** Asset keys for the hand-drawn Evolution transformation VFX PNGs. */
export type EvolutionVfxKey =
  "burstEmber" | "burstFrost" | "burstVerdant" | "runeCircle";

/** Public paths to the hand-drawn transparent Evolution VFX sprites. */
export const THE_WANDERERS_EVOLUTION_VFX: Record<EvolutionVfxKey, string> = {
  burstEmber: "/the-wanderers/vfx/evolution/burst-ember.png?v=2",
  burstFrost: "/the-wanderers/vfx/evolution/burst-frost.png?v=2",
  burstVerdant: "/the-wanderers/vfx/evolution/burst-verdant.png?v=2",
  runeCircle: "/the-wanderers/vfx/evolution/rune-circle.png?v=2",
};

/**
 * Returns the hand-drawn elemental burst VFX path matching `affinity`.
 * @param affinity - Chosen evolution affinity (`ember`, `frost`, or `verdant`)
 * @returns Public URL for the matching hand-drawn burst PNG
 */
export function getEvolutionBurstPath(affinity: AffinityPath): string {
  if (affinity === "ember") return THE_WANDERERS_EVOLUTION_VFX.burstEmber;
  if (affinity === "frost") return THE_WANDERERS_EVOLUTION_VFX.burstFrost;
  return THE_WANDERERS_EVOLUTION_VFX.burstVerdant;
}

/**
 * Returns the `EvolutionVfxKey` for the elemental burst matching `affinity`.
 * @param affinity - Evolution affinity path (defaults to verdant when null)
 * @returns Matching burst VFX key
 */
export function getEvolutionBurstKey(
  affinity: AffinityPath | null,
): EvolutionVfxKey {
  if (affinity === "ember") return "burstEmber";
  if (affinity === "frost") return "burstFrost";
  return "burstVerdant";
}

const imageCache: Partial<Record<EvolutionVfxKey, HTMLImageElement>> = {};
let preloaded = false;

/**
 * Preloads the 4 hand-drawn Evolution VFX PNGs so both the transformation
 * ceremony overlay and the in-world canvas aftermath render without delay.
 */
export function preloadEvolutionVfxImages(): void {
  if (preloaded || typeof Image === "undefined") return;
  preloaded = true;
  for (const [key, src] of Object.entries(THE_WANDERERS_EVOLUTION_VFX) as Array<
    [EvolutionVfxKey, string]
  >) {
    const img = new Image();
    img.decoding = "async";
    img.src = src;
    imageCache[key] = img;
  }
}

/**
 * Returns a decoded `HTMLImageElement` for an Evolution VFX sprite if ready,
 * triggering lazy preload on first call.
 * @param key - Evolution VFX asset key
 * @returns Decoded image element or `null` while loading
 */
export function getLoadedEvolutionVfxImage(
  key: EvolutionVfxKey,
): HTMLImageElement | null {
  if (!preloaded) {
    preloadEvolutionVfxImages();
  }
  const img = imageCache[key];
  if (!img?.complete || img.naturalWidth === 0) return null;
  return img;
}

/** Returns the shared transformation art for the area loading barrier. */
export function evolutionImages(): HTMLImageElement[] {
  preloadEvolutionVfxImages();
  return Object.values(imageCache);
}
