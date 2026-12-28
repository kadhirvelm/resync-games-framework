import type { ActiveAbilityDefinition } from "../logic/abilities";
import {
  MOVEMENT_MECHANIC_CATALOG,
  type MovementMechanicKind,
} from "../logic/movementMechanics";
import {
  type VisualMediaImageLike,
  type VisualSetMediaCache,
  wanderersMediaCache,
} from "../views/canvas/visualSetResolver";

/** Keys for all hand-drawn movement icons stored under `public/the-wanderers/movement/`. */
export type MovementIconKey = "dodge" | MovementMechanicKind;

/**
 * Builds the root-relative PNG path for a movement icon with optional cache-busting revision.
 * @param key - Canonical movement icon key
 * @returns Versioned URL under `/the-wanderers/movement/`
 */
function movementIconPath(key: MovementIconKey): string {
  return `/the-wanderers/movement/${key}.png?v=2`;
}

/** Per-evolution custom movement icon overrides under `public/the-wanderers/movement/evolution/`. */
export const EVOLUTION_MOVEMENT_ICON_OVERRIDES: Readonly<
  Record<string, string>
> = {
  "evo-move-ember-archmage":
    "/the-wanderers/movement/evolution/ember-archmage.png?v=1",
  "evo-move-ember-comet":
    "/the-wanderers/movement/evolution/ember-comet.png?v=1",
  "evo-move-ember-meteor":
    "/the-wanderers/movement/evolution/ember-meteor.png?v=1",
  "evo-move-ember-phoenix":
    "/the-wanderers/movement/evolution/ember-phoenix.png?v=1",
  "evo-move-ember-sovereign":
    "/the-wanderers/movement/evolution/ember-sovereign.png?v=1",
  "evo-move-verdant-1": "/the-wanderers/movement/evolution/verdant-1.png?v=1",
  "evo-move-verdant-bastion":
    "/the-wanderers/movement/evolution/verdant-bastion.png?v=1",
  "evo-move-verdant-bloom":
    "/the-wanderers/movement/evolution/verdant-bloom.png?v=1",
  "evo-move-verdant-blossom":
    "/the-wanderers/movement/evolution/verdant-blossom.png?v=1",
  "evo-move-verdant-cairn":
    "/the-wanderers/movement/evolution/verdant-cairn.png?v=1",
  "evo-move-verdant-elder":
    "/the-wanderers/movement/evolution/verdant-elder.png?v=1",
  "evo-move-verdant-mycelium":
    "/the-wanderers/movement/evolution/verdant-mycelium.png?v=2",
  "evo-move-verdant-myth":
    "/the-wanderers/movement/evolution/verdant-myth.png?v=1",
  "evo-move-verdant-titan":
    "/the-wanderers/movement/evolution/verdant-titan.png?v=1",
  "evo-move-verdant-worldtree":
    "/the-wanderers/movement/evolution/verdant-worldtree.png?v=1",
};

/** Public asset paths for the default Dodge icon and all 24 movement mechanics. */
export const THE_WANDERERS_MOVEMENT_ICONS: Readonly<
  Record<MovementIconKey, string>
> = {
  "attack-hop": movementIconPath("attack-hop"),
  backstep: movementIconPath("backstep"),
  "blast-launch": movementIconPath("blast-launch"),
  blink: movementIconPath("blink"),
  "bull-rush": movementIconPath("bull-rush"),
  burrow: movementIconPath("burrow"),
  cyclone: movementIconPath("cyclone"),
  "dash-clone": movementIconPath("dash-clone"),
  "dash-slash": movementIconPath("dash-slash"),
  "dash-trail": movementIconPath("dash-trail"),
  "delayed-warp": movementIconPath("delayed-warp"),
  dodge: movementIconPath("dodge"),
  "flicker-strike": movementIconPath("flicker-strike"),
  grapple: movementIconPath("grapple"),
  leap: movementIconPath("leap"),
  "momentum-storage": movementIconPath("momentum-storage"),
  "perfect-dodge": movementIconPath("perfect-dodge"),
  phase: movementIconPath("phase"),
  "position-swap": movementIconPath("position-swap"),
  "ramming-roll": movementIconPath("ramming-roll"),
  "reset-dash": movementIconPath("reset-dash"),
  "reverse-grapple": movementIconPath("reverse-grapple"),
  rewind: movementIconPath("rewind"),
  "shadow-step": movementIconPath("shadow-step"),
  transformation: movementIconPath("transformation"),
};

/**
 * Returns the static icon URL for a movement icon key.
 * @param key - `"dodge"` or any canonical `MovementMechanicKind`
 * @returns Root-relative PNG path under `/the-wanderers/movement/`
 */
export function getMovementIconSrc(key: MovementIconKey): string {
  return THE_WANDERERS_MOVEMENT_ICONS[key];
}

function isMovementMechanicKind(value: string): value is MovementMechanicKind {
  return value in MOVEMENT_MECHANIC_CATALOG;
}

/**
 * Extracts the canonical `MovementMechanicKind` from an equipped movement
 * ability's `powerRecipe.nodes` (`movement:<kind>`) when present.
 * @param ability - Equipped ability definition to inspect
 * @returns Matching movement mechanic key, or `undefined` if not a movement recipe
 */
export function resolveMovementMechanicFromAbility(
  ability:
    | Pick<ActiveAbilityDefinition, "id" | "powerRecipe">
    | undefined
    | null,
): MovementMechanicKind | undefined {
  const nodes = ability?.powerRecipe?.nodes ?? [];
  for (const node of nodes) {
    if (node.featureId.startsWith("movement:")) {
      const candidate = node.featureId.slice("movement:".length);
      if (isMovementMechanicKind(candidate)) {
        return candidate;
      }
    }
  }
  return undefined;
}

/**
 * Resolves the hand-drawn icon URL for a movement ability (or default Dodge):
 * 1. Explicit `ability.iconUrl` when provided.
 * 2. Matching `MovementMechanicKind` icon from `powerRecipe.nodes` (`movement:<kind>`).
 * 3. Default `dodge.png` when no specific mechanic is found.
 * @param ability - Equipped movement ability definition, or `undefined` for default Dodge
 * @returns Root-relative PNG path for the matching movement icon
 */
export function resolveMovementAbilityIconUrl(
  ability:
    | Pick<ActiveAbilityDefinition, "iconUrl" | "id" | "powerRecipe">
    | undefined
    | null,
): string {
  if (
    ability &&
    typeof ability.iconUrl === "string" &&
    ability.iconUrl.trim() !== ""
  ) {
    return ability.iconUrl;
  }
  const evoOverride = ability?.id
    ? EVOLUTION_MOVEMENT_ICON_OVERRIDES[ability.id]
    : undefined;
  if (evoOverride) {
    return evoOverride;
  }
  const mechanic = resolveMovementMechanicFromAbility(ability);
  if (mechanic) {
    return getMovementIconSrc(mechanic);
  }
  return getMovementIconSrc("dodge");
}

/**
 * Resolves a frontend-public asset path against the active browser origin when
 * available so `VisualSetMediaCache` loads from Next.js `public/` rather than
 * the API server origin.
 * @param assetPath - Root-relative path under `packages/frontend/public`
 * @returns Absolute URL in the browser, or root-relative path in SSR/tests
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
 * Fetches a decoded movement icon from the shared Wanderers media cache.
 * @param key - Canonical movement icon key
 * @param cache - Target media cache (defaults to `wanderersMediaCache`)
 * @returns Decoded image element when ready, or `null` while loading
 */
export function getMovementVisualImage(
  key: MovementIconKey,
  cache: VisualSetMediaCache = wanderersMediaCache,
): VisualMediaImageLike | null {
  return cache.getImage(
    resolveFrontendAssetUrl(THE_WANDERERS_MOVEMENT_ICONS[key]),
  );
}

/**
 * Preloads the default Dodge icon and all 24 movement mechanic icons into the
 * shared Wanderers media cache on mount so slot icons appear crisply on first paint.
 * @param cache - Target media cache (defaults to `wanderersMediaCache`)
 * @returns Number of movement icon URLs queued/checked
 */
export function ensureMovementVisualSetsRegistered(
  cache: VisualSetMediaCache = wanderersMediaCache,
): number {
  let count = 0;
  for (const assetPath of Object.values(THE_WANDERERS_MOVEMENT_ICONS)) {
    cache.getImage(resolveFrontendAssetUrl(assetPath));
    count += 1;
  }
  for (const assetPath of Object.values(EVOLUTION_MOVEMENT_ICON_OVERRIDES)) {
    cache.getImage(resolveFrontendAssetUrl(assetPath));
    count += 1;
  }
  return count;
}
