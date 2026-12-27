import {
  EVOLUTION_VFX_SLOTS,
  type EvolutionVfxSlot,
  findEvolutionSkillByAbilityId,
} from "../logic/evolutionSkills";
import {
  type VisualSetMediaCache,
  wanderersMediaCache,
} from "../views/canvas/visualSetResolver";
import { preloadEvolutionCompanionArt } from "./companionVisualSet";
import type { AffinityPath } from "./regionContent";

/** Echo sprite for each element. */
export const ECHO_SPRITE_SLOT: Record<AffinityPath, EvolutionVfxSlot> = {
  ember: "evo-cinder",
  frost: "evo-crystal",
  verdant: "evo-seed",
};

/** Art that stands up from the ground, so it should rise instead of spin. */
export const UPRIGHT_VFX_SLOTS: ReadonlySet<string> = new Set<EvolutionVfxSlot>(
  [
    "evo-basalt",
    "evo-crystal",
    "evo-ice-spires",
    "evo-obelisk",
    "evo-roots",
    "evo-stone",
  ],
);

/**
 * Checks whether a VFX slot belongs to the evolution skill set.
 * @param slot - Slot name from an effect or ground zone
 * @returns `true` for evolution skill art
 */
export function isEvolutionVfxSlot(
  slot: string | undefined,
): slot is EvolutionVfxSlot {
  return (EVOLUTION_VFX_SLOTS as readonly string[]).includes(slot ?? "");
}

/**
 * Builds the public path of an evolution VFX sprite.
 * @param slot - Evolution VFX slot
 * @returns Root-relative PNG path
 */
export function getEvolutionVfxSrc(slot: EvolutionVfxSlot): string {
  return `/the-wanderers/vfx/evolution-skills/${slot}.png`;
}

/**
 * Adds the browser origin so the media cache loads from Next.js `public/`.
 * @param path - Root-relative asset path
 * @returns Absolute URL in the browser, unchanged elsewhere
 */
function withOrigin(path: string): string {
  if (typeof window === "undefined") return path;
  const origin = window.location?.origin;
  return origin && origin !== "null" ? `${origin}${path}` : path;
}

/**
 * Gets a decoded evolution VFX sprite.
 * @param slot - Evolution VFX slot
 * @param cache - Media cache
 * @returns Drawable sprite, or `null` until it has loaded
 */
export function getEvolutionVfxImage(
  slot: EvolutionVfxSlot,
  cache: VisualSetMediaCache = wanderersMediaCache,
): CanvasImageSource | null {
  const image = cache.getImage(withOrigin(getEvolutionVfxSrc(slot)));
  if (!image || image.naturalWidth <= 0) return null;
  return image as unknown as CanvasImageSource;
}

/**
 * Preloads only the art used by the equipped evolution skills, so older laptops
 * never decode all 25 sprites.
 * @param abilityIds - Equipped ability and movement IDs
 * @param cache - Media cache
 * @returns Slots requested
 */
export function preloadEvolutionSkillArt(
  abilityIds: readonly (string | undefined)[],
  cache: VisualSetMediaCache = wanderersMediaCache,
): EvolutionVfxSlot[] {
  const slots = new Set<EvolutionVfxSlot>();
  const companionArchetypes = new Set<string>();
  for (const id of abilityIds) {
    const skill = findEvolutionSkillByAbilityId(id);
    if (!skill) continue;
    const { ability, movement } = skill.pair;
    for (const step of [...ability.steps, ...movement.steps]) {
      if (step.vfx) slots.add(step.vfx);
      if (step.strike.kind === "volley" && step.strike.visualSlot) {
        slots.add(step.strike.visualSlot);
      }
      if (step.strike.kind === "summon") {
        companionArchetypes.add(step.strike.archetypeId);
      }
    }
    if (ability.sprout?.vfx) {
      slots.add(ability.sprout.vfx);
    }
    if (slots.has("evo-worldtree")) {
      slots.add("evo-worldtree-canopy");
    }
    if (slots.has("evo-obelisk")) {
      slots.add("evo-obelisk-shell");
      slots.add("evo-obelisk-shatter");
    }
    if (
      slots.has("evo-quake-crater") ||
      slots.has("evo-obelisk") ||
      movement.params?.visualTheme === "quake" ||
      movement.params?.visualTheme === "obelisk" ||
      movement.params?.visualTheme === "crag"
    ) {
      slots.add("evo-quake-crater");
      slots.add("evo-quake-wave");
    }
    if (movement.params?.visualTheme === "crag") {
      slots.add("evo-crag-burst");
      slots.add("evo-crag-roll-shell");
    }
    if (slots.has("evo-tectonic-line") || slots.has("evo-tectonic-burst")) {
      slots.add("evo-tectonic-line");
      slots.add("evo-tectonic-burst");
    }
    if (
      slots.has("evo-solstice-burst") ||
      slots.has("evo-solstice-day-petal") ||
      slots.has("evo-solstice-night-petal")
    ) {
      slots.add("evo-solstice-burst");
      slots.add("evo-solstice-day-petal");
      slots.add("evo-solstice-night-petal");
    }
    if (
      slots.has("evo-mycelium-court") ||
      slots.has("evo-mycelium-bloom") ||
      slots.has("evo-mycelium-wave") ||
      movement.params?.visualTheme === "mycelium"
    ) {
      slots.add("evo-mycelium-court");
      slots.add("evo-mycelium-bloom");
      slots.add("evo-mycelium-wave");
    }
    if (movement.params?.visualTheme === "beast-shift") {
      slots.add("evo-beast-shift");
      slots.add("evo-beast-form");
    }
    const affinity = skill.key.split("-")[0] as AffinityPath;
    slots.add(ECHO_SPRITE_SLOT[affinity]);
  }
  for (const slot of slots)
    cache.getImage(withOrigin(getEvolutionVfxSrc(slot)));
  for (const archetypeId of companionArchetypes) {
    preloadEvolutionCompanionArt(archetypeId, cache);
  }
  return [...slots];
}
