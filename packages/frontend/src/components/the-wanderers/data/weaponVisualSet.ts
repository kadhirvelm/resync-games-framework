import type { ActiveAbilityDefinition } from "../logic/abilities";
import type { WeaponBaseKey } from "../logic/weaponGems";
import {
  type VisualMediaImageLike,
  type VisualSetMediaCache,
  wanderersMediaCache,
} from "../views/canvas/visualSetResolver";

/** Hand-drawn weapon art paths built via the Blueprint Workshop `weapon-attack` agent. */
export interface WeaponVisualPaths {
  attack: string;
  effect: string;
  held: string;
  icon: string;
}

/**
 * Hand-drawn weapon assets currently available under
 * `packages/frontend/public/the-wanderers/weapons/<weaponKey>/`.
 */
export const THE_WANDERERS_WEAPON_VISUALS: Partial<
  Record<WeaponBaseKey, WeaponVisualPaths>
> = {
  "prism-staff": {
    attack: "/the-wanderers/weapons/prism-staff/attack.png",
    effect: "/the-wanderers/weapons/prism-staff/effect.png",
    held: "/the-wanderers/weapons/prism-staff/held.png",
    icon: "/the-wanderers/weapons/prism-staff/icon.png",
  },
  punch: {
    attack: "/the-wanderers/weapons/punch/attack.png",
    effect: "/the-wanderers/weapons/punch/effect.png",
    held: "/the-wanderers/weapons/punch/held.png",
    icon: "/the-wanderers/weapons/punch/icon.png",
  },
  spear: {
    attack: "/the-wanderers/weapons/spear/attack.png",
    effect: "/the-wanderers/weapons/spear/effect.png",
    held: "/the-wanderers/weapons/spear/held.png",
    icon: "/the-wanderers/weapons/spear/icon.png",
  },
};

/**
 * Returns the static icon URL for a weapon key when hand-drawn art exists.
 * @param weaponKey - Canonical weapon base key (e.g. `"punch"`, `"spear"`)
 * @returns Root-relative PNG path or `undefined` when falling back to SVG
 */
export function getWeaponIconSrc(
  weaponKey: WeaponBaseKey | undefined,
): string | undefined {
  if (!weaponKey) return undefined;
  return THE_WANDERERS_WEAPON_VISUALS[weaponKey]?.icon;
}

/**
 * Resolves the hand-drawn icon URL for an equipped hotbar ability by checking,
 * in order: explicit `ability.iconUrl`, the matching `weaponArsenal` weapon key,
 * `powerRecipe` weapon nodes (`melee-weapon:*` / `ranged-weapon:*` / `beam-weapon:*`),
 * `melee-cast` modifier weapon kind, and the default `Punch` ability.
 * @param ability - Equipped ability definition in the slot
 * @param weaponKey - Optional weapon key from `weaponArsenal` for that slot
 * @returns Non-empty icon URL when found, or `undefined` to fall back to short text code
 */
export function resolveAbilityWeaponIconUrl(
  ability:
    | Pick<ActiveAbilityDefinition, "effect" | "iconUrl" | "id" | "powerRecipe">
    | undefined,
  weaponKey?: WeaponBaseKey,
): string | undefined {
  if (!ability) return getWeaponIconSrc(weaponKey);
  if (typeof ability.iconUrl === "string" && ability.iconUrl.trim() !== "") {
    return ability.iconUrl;
  }
  const fromArsenal = getWeaponIconSrc(weaponKey);
  if (fromArsenal) return fromArsenal;

  const nodes = ability.powerRecipe?.nodes ?? [];
  for (const node of nodes) {
    for (const prefix of [
      "melee-weapon:",
      "ranged-weapon:",
      "beam-weapon:",
    ] as const) {
      if (node.featureId.startsWith(prefix)) {
        const key = node.featureId.slice(prefix.length) as WeaponBaseKey;
        const fromNode = getWeaponIconSrc(key);
        if (fromNode) return fromNode;
      }
    }
  }

  if (ability.effect?.kind === "melee-cast") {
    for (const mod of ability.effect.modifiers) {
      if (mod.kind === "weapon") {
        const fromMod = getWeaponIconSrc(mod.weaponKind);
        if (fromMod) return fromMod;
      }
    }
  }

  if (ability.powerRecipe?.delivery === "beam") {
    return getWeaponIconSrc("prism-staff");
  }

  if (ability.id === "default-punch") {
    return getWeaponIconSrc("punch");
  }
  return undefined;
}

/**
 * Resolves a frontend-public asset path against the active browser origin when available
 * so `VisualSetMediaCache` fetches from Next.js `public/` instead of the API server origin.
 * @param assetPath - Root-relative path under `packages/frontend/public`
 * @returns Absolute URL in the browser, or root-relative path during SSR/tests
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
 * Fetches a decoded hand-drawn weapon image (`icon`, `held`, `attack`, or `effect`)
 * from the shared Wanderers media cache without blocking draw calls.
 * @param weaponKey - Canonical weapon base key (e.g. `"punch"`, `"spear"`)
 * @param part - Asset part to retrieve
 * @param cache - Target media cache (defaults to `wanderersMediaCache`)
 * @returns Decoded image element when ready, or `null` while loading / missing
 */
export function getWeaponVisualImage(
  weaponKey: WeaponBaseKey | undefined,
  part: keyof WeaponVisualPaths,
  cache: VisualSetMediaCache = wanderersMediaCache,
): VisualMediaImageLike | null {
  if (!weaponKey) return null;
  const assetPath = THE_WANDERERS_WEAPON_VISUALS[weaponKey]?.[part];
  if (!assetPath) return null;
  return cache.getImage(resolveFrontendAssetUrl(assetPath));
}

/**
 * Preloads every registered hand-drawn weapon sprite (`icon`, `held`, `attack`,
 * `effect`) into the shared Wanderers media cache so the very first swing uses
 * custom art without flickering.
 * @param cache - Target media cache (defaults to `wanderersMediaCache`)
 * @returns Number of weapon sprite URLs queued/checked
 */
export function ensureWeaponVisualSetsRegistered(
  cache: VisualSetMediaCache = wanderersMediaCache,
): number {
  let count = 0;
  for (const paths of Object.values(THE_WANDERERS_WEAPON_VISUALS)) {
    if (!paths) continue;
    for (const part of ["icon", "held", "attack", "effect"] as const) {
      cache.getImage(resolveFrontendAssetUrl(paths[part]));
      count += 1;
    }
  }
  return count;
}
