import type { VisualSetDefinition } from "@resync-game-framework/api";
import {
  type VisualSetMediaCache,
  wanderersMediaCache,
} from "../views/canvas/visualSetResolver";

/** Root-relative asset paths for the Grove Leshy summon companion. */
export const GROVE_LESHY_IMAGE_PATHS = {
  attack: "/the-wanderers/companions/grove-leshy/attack.png?v=1",
  idle: "/the-wanderers/companions/grove-leshy/idle.png?v=1",
} as const;

/** Root-relative asset paths for the Cinder Witchking's raised Burning Skull companion. */
export const BLUEFIRE_SKULL_IMAGE_PATHS = {
  attack: "/the-wanderers/companions/bluefire-skull/attack.png?v=1",
  idle: "/the-wanderers/companions/bluefire-skull/idle.png?v=1",
} as const;

const GROVE_LESHY_PIVOT = { x: 0.5, y: 0.92 } as const;
const GROVE_LESHY_IDLE_RENDITION_ID = "the-wanderers-grove-leshy-idle";
const GROVE_LESHY_ATTACK_RENDITION_ID = "the-wanderers-grove-leshy-attack";

const BLUEFIRE_SKULL_PIVOT = { x: 0.5, y: 0.68 } as const;
const BLUEFIRE_SKULL_IDLE_RENDITION_ID = "the-wanderers-bluefire-skull-idle";
const BLUEFIRE_SKULL_ATTACK_RENDITION_ID =
  "the-wanderers-bluefire-skull-attack";

/**
 * Adds the browser origin so `VisualSetMediaCache` resolves Next.js `public/`
 * assets cleanly in the browser while staying relative in Node/Bun tests.
 */
function withOrigin(path: string): string {
  if (typeof window === "undefined") return path;
  const origin = window.location?.origin;
  return origin && origin !== "null" ? `${origin}${path}` : path;
}

/** Renderer-neutral visual set for the Grove Archdruid's summoned Grove Leshy. */
export const GROVE_LESHY_VISUAL_SET: VisualSetDefinition = {
  allowMirrorX: true,
  compatibilityVersion: 1,
  defaultFacing: "right",
  fallbackIconRenditionId: GROVE_LESHY_IDLE_RENDITION_ID,
  id: "the-wanderers-companion-grove-leshy",
  name: "Grove Leshy",
  notes:
    "Summoned woodland fungus leshy companion for Grove Archdruid (Wild Swarm).",
  schemaVersion: 1,
  slots: [
    {
      allowMirrorX: true,
      clipName: "idle",
      facing: "right",
      frames: [{ durationMs: 120, height: 256, width: 256, x: 0, y: 0 }],
      layer: "actor",
      loop: true,
      pivot: GROVE_LESHY_PIVOT,
      renditionId: GROVE_LESHY_IDLE_RENDITION_ID,
      slotId: "idle",
    },
    {
      allowMirrorX: true,
      clipName: "attack",
      facing: "right",
      frames: [{ durationMs: 180, height: 256, width: 256, x: 0, y: 0 }],
      layer: "actor",
      loop: false,
      pivot: GROVE_LESHY_PIVOT,
      renditionId: GROVE_LESHY_ATTACK_RENDITION_ID,
      slotId: "attack",
    },
  ],
};

/** Renderer-neutral visual set for the Cinder Witchking's raised Burning Skull. */
export const BLUEFIRE_SKULL_VISUAL_SET: VisualSetDefinition = {
  allowMirrorX: true,
  compatibilityVersion: 1,
  defaultFacing: "right",
  fallbackIconRenditionId: BLUEFIRE_SKULL_IDLE_RENDITION_ID,
  id: "the-wanderers-companion-bluefire-skull",
  name: "Bluefire Skull",
  notes:
    "Raised burning bluefire skull companion for Cinder Witchking (Bluefire Curse).",
  schemaVersion: 1,
  slots: [
    {
      allowMirrorX: true,
      clipName: "idle",
      facing: "right",
      frames: [{ durationMs: 120, height: 256, width: 256, x: 0, y: 0 }],
      layer: "actor",
      loop: true,
      pivot: BLUEFIRE_SKULL_PIVOT,
      renditionId: BLUEFIRE_SKULL_IDLE_RENDITION_ID,
      slotId: "idle",
    },
    {
      allowMirrorX: true,
      clipName: "attack",
      facing: "right",
      frames: [{ durationMs: 180, height: 256, width: 256, x: 0, y: 0 }],
      layer: "actor",
      loop: false,
      pivot: BLUEFIRE_SKULL_PIVOT,
      renditionId: BLUEFIRE_SKULL_ATTACK_RENDITION_ID,
      slotId: "attack",
    },
  ],
};

/**
 * Resolves the renderer-neutral visual set for a summoned evolution companion archetype.
 * @param archetypeId - Companion archetype identifier
 * @returns Visual set definition when a bespoke companion sprite set exists
 */
export function getEvolutionCompanionVisualSet(
  archetypeId: string,
): VisualSetDefinition | undefined {
  if (archetypeId === "grove-leshy") {
    return GROVE_LESHY_VISUAL_SET;
  }
  if (archetypeId === "bluefire-skull") {
    return BLUEFIRE_SKULL_VISUAL_SET;
  }
  return undefined;
}

/**
 * Registers and begins background decoding of the bespoke idle/attack sprites
 * for a summoned evolution companion archetype.
 * @param archetypeId - Companion archetype identifier
 * @param cache - Target media cache (defaults to `wanderersMediaCache`)
 */
export function preloadEvolutionCompanionArt(
  archetypeId: string,
  cache: VisualSetMediaCache = wanderersMediaCache,
): void {
  if (archetypeId === "grove-leshy") {
    const idleUrl = withOrigin(GROVE_LESHY_IMAGE_PATHS.idle);
    const attackUrl = withOrigin(GROVE_LESHY_IMAGE_PATHS.attack);
    cache.registerRendition(GROVE_LESHY_IDLE_RENDITION_ID, {
      publicUrl: idleUrl,
    });
    cache.registerRendition(GROVE_LESHY_ATTACK_RENDITION_ID, {
      publicUrl: attackUrl,
    });
    cache.getImage(idleUrl);
    cache.getImage(attackUrl);
    return;
  }
  if (archetypeId === "bluefire-skull") {
    const idleUrl = withOrigin(BLUEFIRE_SKULL_IMAGE_PATHS.idle);
    const attackUrl = withOrigin(BLUEFIRE_SKULL_IMAGE_PATHS.attack);
    cache.registerRendition(BLUEFIRE_SKULL_IDLE_RENDITION_ID, {
      publicUrl: idleUrl,
    });
    cache.registerRendition(BLUEFIRE_SKULL_ATTACK_RENDITION_ID, {
      publicUrl: attackUrl,
    });
    cache.getImage(idleUrl);
    cache.getImage(attackUrl);
  }
}
