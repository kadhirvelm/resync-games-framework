import type { ActiveAbilityDefinition } from "../logic/abilities";
import type { MovementMechanicKind } from "../logic/movementMechanics";
import type { WeaponBaseKey } from "../logic/weaponGems";
import {
  type VisualMediaImageLike,
  type VisualSetMediaCache,
  wanderersMediaCache,
} from "../views/canvas/visualSetResolver";
import { resolveAbilityIconUrl } from "./abilityVisualSet";
import {
  EVOLUTION_MOVEMENT_ICON_OVERRIDES,
  getMovementIconSrc,
  THE_WANDERERS_MOVEMENT_ICONS,
} from "./movementVisualSet";

/** Hand-drawn weapon art paths built via the Blueprint Workshop `weapon-attack` agent. */
export interface WeaponVisualPaths {
  attack: string;
  effect: string;
  held: string;
  icon: string;
}

/**
 * Builds canonical root-relative asset paths for a hand-drawn weapon under
 * `packages/frontend/public/the-wanderers/weapons/<weaponKey>/`.
 * @param weaponKey - Canonical weapon base key
 * @param version - Optional cache-busting revision appended after regenerating art
 * @returns Path map for icon, held, attack, and effect PNGs
 */
function createWeaponVisualPaths(
  weaponKey: WeaponBaseKey,
  version?: number,
): WeaponVisualPaths {
  const base = `/the-wanderers/weapons/${weaponKey}`;
  const query = version ? `?v=${version}` : "";
  return {
    attack: `${base}/attack.png${query}`,
    effect: `${base}/effect.png${query}`,
    held: `${base}/held.png${query}`,
    icon: `${base}/icon.png${query}`,
  };
}

/**
 * Hand-drawn weapon assets available under
 * `packages/frontend/public/the-wanderers/weapons/<weaponKey>/` (all 32 base
 * weapons across Melee, Ranged, and Beam).
 */
export const THE_WANDERERS_WEAPON_VISUALS: Partial<
  Record<WeaponBaseKey, WeaponVisualPaths>
> = {
  // Melee (13)
  anchor: createWeaponVisualPaths("anchor"),
  // Beam (5)
  "arc-conduit": createWeaponVisualPaths("arc-conduit"),
  // Ranged (14)
  "arcane-bolt": createWeaponVisualPaths("arcane-bolt"),
  bow: createWeaponVisualPaths("bow", 2),
  chakram: createWeaponVisualPaths("chakram"),
  claws: createWeaponVisualPaths("claws"),
  crossbow: createWeaponVisualPaths("crossbow"),
  "frost-ray": createWeaponVisualPaths("frost-ray"),
  greatsword: createWeaponVisualPaths("greatsword"),
  "grenade-launcher": createWeaponVisualPaths("grenade-launcher"),
  "hand-cannon": createWeaponVisualPaths("hand-cannon"),
  katana: createWeaponVisualPaths("katana"),
  "machine-gun": createWeaponVisualPaths("machine-gun"),
  nunchucks: createWeaponVisualPaths("nunchucks"),
  pistol: createWeaponVisualPaths("pistol"),
  polearm: createWeaponVisualPaths("polearm"),
  "prism-staff": createWeaponVisualPaths("prism-staff"),
  punch: createWeaponVisualPaths("punch", 3),
  "repeater-crossbow": createWeaponVisualPaths("repeater-crossbow"),
  scythe: createWeaponVisualPaths("scythe"),
  shield: createWeaponVisualPaths("shield"),
  shotgun: createWeaponVisualPaths("shotgun"),
  "skull-cannon": createWeaponVisualPaths("skull-cannon"),
  "sniper-rifle": createWeaponVisualPaths("sniper-rifle"),
  "solar-lance": createWeaponVisualPaths("solar-lance"),
  spear: createWeaponVisualPaths("spear"),
  "throwing-cards": createWeaponVisualPaths("throwing-cards"),
  torches: createWeaponVisualPaths("torches"),
  "twin-daggers": createWeaponVisualPaths("twin-daggers"),
  "void-siphon": createWeaponVisualPaths("void-siphon"),
  warhammer: createWeaponVisualPaths("warhammer"),
  whip: createWeaponVisualPaths("whip", 2),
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
    if (node.featureId.startsWith("movement:")) {
      const mKey = node.featureId.slice(
        "movement:".length,
      ) as MovementMechanicKind;
      if (mKey in THE_WANDERERS_MOVEMENT_ICONS) {
        return (
          (ability.id && EVOLUTION_MOVEMENT_ICON_OVERRIDES[ability.id]) ||
          getMovementIconSrc(mKey)
        );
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
  return resolveAbilityIconUrl(ability);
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
