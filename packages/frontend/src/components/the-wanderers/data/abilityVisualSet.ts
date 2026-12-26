import type { ActiveAbilityDefinition } from "../logic/abilities";
import type { WeaponGemCut } from "../logic/weaponGems";
import {
  type VisualMediaImageLike,
  type VisualSetMediaCache,
  wanderersMediaCache,
} from "../views/canvas/visualSetResolver";
import { getEvolutionVfxImage, isEvolutionVfxSlot } from "./evolutionSkillArt";
import type { AffinityPath } from "./regionContent";

/** Keys for hand-drawn ability icons stored under `public/the-wanderers/abilities/`. */
export type AbilityIconKey =
  "evo-ember" | "evo-frost" | "evo-verdant" | "ink-nova";

/** Public asset paths for hand-drawn ability burst icons. */
export const THE_WANDERERS_ABILITY_ICONS: Readonly<
  Record<AbilityIconKey, string>
> = {
  "evo-ember": "/the-wanderers/abilities/evo-ember.png",
  "evo-frost": "/the-wanderers/abilities/evo-frost.png",
  "evo-verdant": "/the-wanderers/abilities/evo-verdant.png",
  "ink-nova": "/the-wanderers/abilities/ink-nova.png",
};

/** Canonical keys for hand-drawn ability burst & ground-zone VFX decals. */
export type AbilityVfxSlot =
  | "burrow-ridge"
  | "burrow-trail"
  | "ember-nova-ring"
  | "fire-trail"
  | "frost-blink-trail"
  | "frost-nova-ring"
  | "frost-shard"
  | "frost-zone"
  | "ink-nova-ring"
  | "levelup-pillar"
  | "levelup-ring"
  | "mycelium-burrow-ridge"
  | "mycelium-burrow-trail"
  | "mycelium-offshoot-branch"
  | "quake-burrow-trail"
  | "rootway-bloom"
  | "rootway-ridge"
  | "rootway-trail"
  | "verdant-zone";

/** Public asset paths for hand-painted top-down ability VFX decals (`512×512` RGBA). */
export const THE_WANDERERS_ABILITY_VFX: Readonly<
  Record<AbilityVfxSlot, string>
> = {
  "burrow-ridge": "/the-wanderers/vfx/abilities/burrow-ridge.png",
  "burrow-trail": "/the-wanderers/vfx/abilities/burrow-trail.png",
  "ember-nova-ring": "/the-wanderers/vfx/abilities/ember-nova-ring.png",
  "fire-trail": "/the-wanderers/vfx/abilities/fire-trail.png",
  "frost-blink-trail": "/the-wanderers/vfx/abilities/frost-blink-trail.png",
  "frost-nova-ring": "/the-wanderers/vfx/abilities/frost-nova-ring.png",
  "frost-shard": "/the-wanderers/vfx/abilities/frost-shard.png",
  "frost-zone": "/the-wanderers/vfx/abilities/frost-zone.png",
  "ink-nova-ring": "/the-wanderers/vfx/abilities/ink-nova-ring.png",
  "levelup-pillar": "/the-wanderers/vfx/abilities/levelup-pillar.png",
  "levelup-ring": "/the-wanderers/vfx/abilities/levelup-ring.png",
  "mycelium-burrow-ridge":
    "/the-wanderers/vfx/abilities/mycelium-burrow-ridge.png",
  "mycelium-burrow-trail":
    "/the-wanderers/vfx/abilities/mycelium-burrow-trail.png",
  "mycelium-offshoot-branch":
    "/the-wanderers/vfx/abilities/mycelium-offshoot-branch.png",
  "quake-burrow-trail": "/the-wanderers/vfx/abilities/quake-burrow-trail.png",
  "rootway-bloom": "/the-wanderers/vfx/abilities/rootway-bloom.png?v=2",
  "rootway-ridge": "/the-wanderers/vfx/abilities/rootway-ridge.png?v=2",
  "rootway-trail": "/the-wanderers/vfx/abilities/rootway-trail.png?v=2",
  "verdant-zone": "/the-wanderers/vfx/abilities/verdant-zone.png",
};

/** Public asset paths for neutral pearl-silver hand-drawn weapon gem cut icons. */
export const THE_WANDERERS_GEM_CUT_ICONS: Readonly<
  Record<WeaponGemCut, string>
> = {
  diamond: "/the-wanderers/gems/diamond.png",
  hex: "/the-wanderers/gems/hex.png",
  marquise: "/the-wanderers/gems/marquise.png",
  octagon: "/the-wanderers/gems/octagon.png",
  prism: "/the-wanderers/gems/prism.png",
  teardrop: "/the-wanderers/gems/teardrop.png",
};

/**
 * Returns the static icon URL for a canonical ability icon key.
 * @param key - Canonical ability icon key
 * @returns Root-relative PNG path under `/the-wanderers/abilities/`
 */
export function getAbilityIconSrc(key: AbilityIconKey): string {
  return THE_WANDERERS_ABILITY_ICONS[key];
}

/**
 * Returns the static neutral crystal icon URL for a weapon gem cut.
 * @param cut - Faceted weapon gem cut shape
 * @returns Root-relative PNG path under `/the-wanderers/gems/`
 */
export function getGemCutIconSrc(cut: WeaponGemCut): string {
  return THE_WANDERERS_GEM_CUT_ICONS[cut];
}

/**
 * Resolves the hand-drawn icon URL for Ink Nova or an evolution class ability:
 * 1. Explicit `ability.iconUrl` when provided.
 * 2. `"ink-nova"` → `ink-nova.png`.
 * 3. Evolution class ability IDs (`ember` / `frost` / `verdant`) or `affinityPath`.
 * @param ability - Ability definition (or minimal `{ id, iconUrl }` slice)
 * @param affinityPath - Optional active evolution affinity fallback
 * @returns Root-relative PNG path or `undefined` when no custom icon matches
 */
export function resolveAbilityIconUrl(
  ability: Pick<ActiveAbilityDefinition, "iconUrl" | "id"> | undefined | null,
  affinityPath?: AffinityPath | null,
): string | undefined {
  if (!ability) return undefined;
  if (typeof ability.iconUrl === "string" && ability.iconUrl.trim() !== "") {
    return ability.iconUrl;
  }
  const id = ability.id.toLowerCase();
  if (id === "ink-nova") {
    return THE_WANDERERS_ABILITY_ICONS["ink-nova"];
  }
  if (id.includes("ember") || affinityPath === "ember") {
    return THE_WANDERERS_ABILITY_ICONS["evo-ember"];
  }
  if (id.includes("frost") || affinityPath === "frost") {
    return THE_WANDERERS_ABILITY_ICONS["evo-frost"];
  }
  if (id.includes("verdant") || affinityPath === "verdant") {
    return THE_WANDERERS_ABILITY_ICONS["evo-verdant"];
  }
  return undefined;
}

/**
 * Parses a `#rgb` or `#rrggbb` hex color into normalized `[r, g, b]` channels (`0..1`)
 * for SVG `feColorMatrix` jewel tinting. Falls back to neutral white on invalid input.
 * @param hex - CSS hex color string
 * @returns Normalized RGB channel tuple
 */
export function hexToRgbUnit(hex: string): readonly [number, number, number] {
  const cleaned = hex.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(cleaned)) {
    const r = Number.parseInt(`${cleaned[0]}${cleaned[0]}`, 16) / 255;
    const g = Number.parseInt(`${cleaned[1]}${cleaned[1]}`, 16) / 255;
    const b = Number.parseInt(`${cleaned[2]}${cleaned[2]}`, 16) / 255;
    return [r, g, b];
  }
  if (/^[0-9a-f]{6}$/i.test(cleaned)) {
    const r = Number.parseInt(cleaned.slice(0, 2), 16) / 255;
    const g = Number.parseInt(cleaned.slice(2, 4), 16) / 255;
    const b = Number.parseInt(cleaned.slice(4, 6), 16) / 255;
    return [r, g, b];
  }
  return [1, 1, 1];
}

/**
 * Resolves a frontend-public asset path against the active browser origin when
 * available so `VisualSetMediaCache` loads from Next.js `public/`.
 */
function resolveFrontendAssetUrl(assetPath: string): string {
  if (
    typeof window === "undefined" ||
    !window.location?.origin ||
    window.location.origin === "null"
  ) {
    return assetPath;
  }
  return `${window.location.origin}${assetPath}`;
}

/**
 * Fetches a decoded ability icon from the shared Wanderers media cache.
 * @param key - Canonical ability icon key
 * @param cache - Target media cache (defaults to `wanderersMediaCache`)
 * @returns Decoded image element when ready, or `null` while loading
 */
export function getAbilityVisualImage(
  key: AbilityIconKey,
  cache: VisualSetMediaCache = wanderersMediaCache,
): VisualMediaImageLike | null {
  return cache.getImage(
    resolveFrontendAssetUrl(THE_WANDERERS_ABILITY_ICONS[key]),
  );
}

/**
 * Retrieves a decoded hand-painted ability VFX decal image if ready, or `null`
 * while loading so renderers fall back gracefully.
 * @param slot - Canonical ability VFX slot key
 * @param cache - Target media cache (defaults to `wanderersMediaCache`)
 * @returns Decoded canvas image source or `null`
 */
export function getAbilityVfxImage(
  slot: AbilityVfxSlot | string | undefined,
  cache: VisualSetMediaCache = wanderersMediaCache,
): CanvasImageSource | null {
  if (isEvolutionVfxSlot(slot)) return getEvolutionVfxImage(slot, cache);
  if (!slot || !(slot in THE_WANDERERS_ABILITY_VFX)) return null;
  const path = THE_WANDERERS_ABILITY_VFX[slot as AbilityVfxSlot];
  const img = cache.getImage(resolveFrontendAssetUrl(path));
  if (!img || img.naturalWidth <= 0 || img.naturalHeight <= 0) return null;
  return img as unknown as CanvasImageSource;
}

/**
 * Preloads all hand-drawn ability burst icons, neutral gem cut sprites, and
 * top-down ability VFX decals into the shared Wanderers media cache on mount.
 * @param cache - Target media cache (defaults to `wanderersMediaCache`)
 * @returns Number of icon/VFX URLs queued/checked
 */
export function ensureAbilityVisualSetsRegistered(
  cache: VisualSetMediaCache = wanderersMediaCache,
): number {
  let count = 0;
  for (const path of Object.values(THE_WANDERERS_ABILITY_ICONS)) {
    cache.getImage(resolveFrontendAssetUrl(path));
    count += 1;
  }
  for (const path of Object.values(THE_WANDERERS_GEM_CUT_ICONS)) {
    cache.getImage(resolveFrontendAssetUrl(path));
    count += 1;
  }
  for (const path of Object.values(THE_WANDERERS_ABILITY_VFX)) {
    cache.getImage(resolveFrontendAssetUrl(path));
    count += 1;
  }
  return count;
}
