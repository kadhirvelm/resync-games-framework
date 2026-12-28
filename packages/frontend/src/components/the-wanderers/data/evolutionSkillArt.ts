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
    "evo-basalt-pillar",
    "evo-crystal",
    "evo-ice-spires",
    "evo-obelisk",
    "evo-roots",
    "evo-starfall-star",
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
      if (step.strike.kind === "lob") {
        if (step.strike.visualSlot) slots.add(step.strike.visualSlot);
        if (step.strike.impactVfx) slots.add(step.strike.impactVfx);
        if (step.strike.landingZone?.vfx) {
          slots.add(step.strike.landingZone.vfx);
        }
      }
      if (step.strike.kind === "summon") {
        companionArchetypes.add(step.strike.archetypeId);
      }
      if (step.strike.kind === "pillar-formation") {
        if (step.strike.pillarVfx) slots.add(step.strike.pillarVfx);
        if (step.strike.projectileVfx) slots.add(step.strike.projectileVfx);
      }
      if (step.strike.kind === "chain-phantoms") {
        if (step.strike.popVfx) slots.add(step.strike.popVfx);
      }
      if (step.strike.kind === "sky-barrage") {
        if (step.strike.circleVfx) slots.add(step.strike.circleVfx);
        if (step.strike.projectileVfx) slots.add(step.strike.projectileVfx);
        if (step.strike.impactVfx) slots.add(step.strike.impactVfx);
      }
      if (step.strike.kind === "burst" && step.strike.plantBeacon) {
        if (step.strike.plantBeacon.craterVfx) {
          slots.add(step.strike.plantBeacon.craterVfx);
        }
        if (step.strike.plantBeacon.visualSlot) {
          slots.add(step.strike.plantBeacon.visualSlot);
        }
      }
    }
    if (ability.sprout?.vfx) {
      slots.add(ability.sprout.vfx);
    }
    if (ability.charge) {
      slots.add(ability.charge.visualSlot);
      if (ability.charge.explosionVfx) {
        slots.add(ability.charge.explosionVfx);
      }
      if (ability.charge.scorchVfx) {
        slots.add(ability.charge.scorchVfx);
      }
    }
    if (
      typeof movement.params?.visualSlot === "string" &&
      isEvolutionVfxSlot(movement.params.visualSlot)
    ) {
      slots.add(movement.params.visualSlot);
    }
    if (
      typeof movement.params?.explosionVfx === "string" &&
      isEvolutionVfxSlot(movement.params.explosionVfx)
    ) {
      slots.add(movement.params.explosionVfx);
    }
    if (
      slots.has("evo-archmage-burst") ||
      slots.has("evo-archmage-circle") ||
      slots.has("evo-archmage-fireball") ||
      slots.has("evo-archmage-pyre")
    ) {
      slots.add("evo-archmage-burst");
      slots.add("evo-archmage-circle");
      slots.add("evo-archmage-fireball");
      slots.add("evo-archmage-pyre");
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
    if (movement.params?.visualTheme === "comet-dash") {
      slots.add("evo-cinder");
    }
    if (movement.params?.visualTheme === "solar-wheel") {
      slots.add("evo-solar-wheel-tornado");
      slots.add("evo-cataclysm-scorch");
    }
    if (slots.has("evo-sun")) {
      slots.add("evo-cataclysm-scorch");
      slots.add("evo-cinder");
    }
    if (
      slots.has("evo-starfall-comet") ||
      slots.has("evo-starfall-crater") ||
      slots.has("evo-starfall-star") ||
      movement.params?.visualTheme === "starfall-hop"
    ) {
      slots.add("evo-starfall-comet");
      slots.add("evo-starfall-crater");
      slots.add("evo-starfall-star");
    }
    if (slots.has("evo-tectonic-line") || slots.has("evo-tectonic-burst")) {
      slots.add("evo-tectonic-line");
      slots.add("evo-tectonic-burst");
    }
    if (
      slots.has("evo-phoenix") ||
      slots.has("evo-phoenix-feather") ||
      slots.has("evo-phoenix-fire-trail") ||
      slots.has("evo-phoenix-flame-patch") ||
      slots.has("evo-phoenix-blast-wave") ||
      slots.has("evo-phoenix-slide-flame") ||
      slots.has("evo-phoenix-impact-burst") ||
      slots.has("evo-phoenix-swoop-form") ||
      movement.params?.visualTheme === "phoenix"
    ) {
      slots.add("evo-phoenix");
      slots.add("evo-phoenix-blast-wave");
      slots.add("evo-phoenix-feather");
      slots.add("evo-phoenix-fire-trail");
      slots.add("evo-phoenix-flame-patch");
      slots.add("evo-phoenix-impact-burst");
      slots.add("evo-phoenix-slide-flame");
      slots.add("evo-phoenix-swoop-form");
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
    if (movement.params?.visualTheme === "wisp-walk") {
      slots.add("evo-wisp-king-form");
      slots.add("evo-bluefire");
    }
    if (slots.has("evo-bluefire")) {
      companionArchetypes.add("bluefire-skull");
    }
    if (movement.params?.visualTheme === "flame") {
      slots.add("evo-flame-aura");
      slots.add("evo-cinder");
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
