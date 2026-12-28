import type {
  VisualFrameRect,
  VisualSetDefinition,
} from "@resync-game-framework/api";
import type { AffinityPath } from "../data/regionContent";
import type { EvolutionBranchFormId } from "../logic/evolutions";
import {
  type VisualSetMediaCache,
  wanderersMediaCache,
} from "../views/canvas/visualSetResolver";

/** Frame cell width in pixels across all default hero animation strips. */
const HERO_FRAME_WIDTH = 240;

/** Frame cell height in pixels across all default hero animation strips. */
const HERO_FRAME_HEIGHT = 272;

/**
 * Normalized foot-baseline pivot keeping both stubby feet seated inside the ground shadow
 * (`x: 120/240` centers the drawing horizontally; `y: 245/272` seats the soles across the
 * contact shadow line in 3/4 perspective).
 */
const HERO_PIVOT = {
  x: 120 / HERO_FRAME_WIDTH,
  y: 245 / HERO_FRAME_HEIGHT,
} as const;

/** Default static portrait path for HUD stickers, modals, and lab previews. */
export const THE_WANDERERS_HERO_PORTRAIT_SRC =
  "/the-wanderers/hero/portrait.png";

/** Static portrait path for the Level 5 Ember (fire) evolution drawn in Procreate. */
export const THE_WANDERERS_EMBER_HERO_PORTRAIT_SRC =
  "/the-wanderers/hero-ember/portrait.png?v=3";

/** Static portrait path for the Level 5 Frost (ice) evolution drawn in Procreate. */
export const THE_WANDERERS_FROST_HERO_PORTRAIT_SRC =
  "/the-wanderers/hero-frost/portrait.png";

/** Static portrait path for the Level 5 Earth (`verdant`) evolution drawn in Procreate. */
export const THE_WANDERERS_EARTH_HERO_PORTRAIT_SRC =
  "/the-wanderers/hero-earth/portrait.png";

/** Public static paths for the default animated Egg Hero strips generated via Blueprint Workshop. */
const HERO_RENDITION_PATHS = {
  dodge: "/the-wanderers/hero/dodge-strip.png",
  hit: "/the-wanderers/hero/hit-strip.png",
  idle: "/the-wanderers/hero/idle-strip.png?v=2",
  portrait: THE_WANDERERS_HERO_PORTRAIT_SRC,
  walk: "/the-wanderers/hero/walk-strip.png",
} as const;

/** Stable rendition identifiers referenced by {@link THE_WANDERERS_HERO_VISUAL_SET}. */
const HERO_RENDITION_IDS = {
  dodge: "the-wanderers-hero-dodge",
  hit: "the-wanderers-hero-hit",
  idle: "the-wanderers-hero-idle",
  portrait: "the-wanderers-hero-portrait",
  walk: "the-wanderers-hero-walk",
} as const;

/** Public static paths for the Level 5 Ember Hero strips generated via the Character Animation agent. */
const EMBER_HERO_RENDITION_PATHS = {
  dodge: "/the-wanderers/hero-ember/dodge-strip.png?v=3",
  hit: "/the-wanderers/hero-ember/hit-strip.png?v=3",
  idle: "/the-wanderers/hero-ember/idle-strip.png?v=4",
  portrait: THE_WANDERERS_EMBER_HERO_PORTRAIT_SRC,
  walk: "/the-wanderers/hero-ember/walk-strip.png?v=3",
} as const;

/** Stable rendition identifiers referenced by {@link THE_WANDERERS_EMBER_HERO_VISUAL_SET}. */
const EMBER_HERO_RENDITION_IDS = {
  dodge: "the-wanderers-ember-hero-dodge",
  hit: "the-wanderers-ember-hero-hit",
  idle: "the-wanderers-ember-hero-idle",
  portrait: "the-wanderers-ember-hero-portrait",
  walk: "the-wanderers-ember-hero-walk",
} as const;

/** Public static paths for the Level 5 Frost Hero strips generated via the Character Animation agent. */
const FROST_HERO_RENDITION_PATHS = {
  dodge: "/the-wanderers/hero-frost/dodge-strip.png",
  hit: "/the-wanderers/hero-frost/hit-strip.png",
  idle: "/the-wanderers/hero-frost/idle-strip.png?v=2",
  portrait: THE_WANDERERS_FROST_HERO_PORTRAIT_SRC,
  walk: "/the-wanderers/hero-frost/walk-strip.png",
} as const;

/** Stable rendition identifiers referenced by {@link THE_WANDERERS_FROST_HERO_VISUAL_SET}. */
const FROST_HERO_RENDITION_IDS = {
  dodge: "the-wanderers-frost-hero-dodge",
  hit: "the-wanderers-frost-hero-hit",
  idle: "the-wanderers-frost-hero-idle",
  portrait: "the-wanderers-frost-hero-portrait",
  walk: "the-wanderers-frost-hero-walk",
} as const;

/** Public static paths for the Level 5 Earth Hero strips generated via the Character Animation agent. */
const EARTH_HERO_RENDITION_PATHS = {
  dodge: "/the-wanderers/hero-earth/dodge-strip.png",
  hit: "/the-wanderers/hero-earth/hit-strip.png",
  idle: "/the-wanderers/hero-earth/idle-strip.png?v=3",
  portrait: THE_WANDERERS_EARTH_HERO_PORTRAIT_SRC,
  walk: "/the-wanderers/hero-earth/walk-strip.png",
} as const;

/** Stable rendition identifiers referenced by {@link THE_WANDERERS_EARTH_HERO_VISUAL_SET}. */
const EARTH_HERO_RENDITION_IDS = {
  dodge: "the-wanderers-earth-hero-dodge",
  hit: "the-wanderers-earth-hero-hit",
  idle: "the-wanderers-earth-hero-idle",
  portrait: "the-wanderers-earth-hero-portrait",
  walk: "the-wanderers-earth-hero-walk",
} as const;

/**
 * Builds a horizontal sequence of equal-sized frame rects for a sprite strip.
 * @param durationsMs - Ordered playback duration in milliseconds for each frame
 * @returns Frame rect list covering `0..durationsMs.length - 1`
 */
function buildHorizontalFrames(
  durationsMs: readonly number[],
): VisualFrameRect[] {
  return durationsMs.map((durationMs, index) => ({
    durationMs,
    height: HERO_FRAME_HEIGHT,
    width: HERO_FRAME_WIDTH,
    x: index * HERO_FRAME_WIDTH,
    y: 0,
  }));
}

/**
 * Default animated visual set for The Wanderers main hero, built from the user's
 * egg sketch via the Blueprint Workshop `static-image` and `frame-inbetween` agents.
 */
export const THE_WANDERERS_HERO_VISUAL_SET: VisualSetDefinition = {
  allowMirrorX: true,
  compatibilityVersion: 1,
  defaultFacing: "right",
  fallbackIconRenditionId: HERO_RENDITION_IDS.portrait,
  id: "the-wanderers-default-egg-hero",
  name: "Wanderers Egg Hero",
  notes:
    "Animated charcoal-sketch egg hero from Procreate with idle blink, 6-frame waddle walk loop, 3-frame dodge leap, and 3-frame hit recoil.",
  schemaVersion: 1,
  slots: [
    {
      allowMirrorX: true,
      clipName: "idle",
      facing: "right",
      frames: buildHorizontalFrames([520, 360, 420, 420, 360, 85, 130, 85]),
      layer: "actor",
      loop: true,
      pivot: HERO_PIVOT,
      renditionId: HERO_RENDITION_IDS.idle,
      slotId: "idle",
    },
    {
      allowMirrorX: true,
      clipName: "walk",
      facing: "right",
      frames: buildHorizontalFrames([95, 95, 95, 95, 95, 95]),
      layer: "actor",
      loop: true,
      pivot: HERO_PIVOT,
      renditionId: HERO_RENDITION_IDS.walk,
      slotId: "walk",
    },
    {
      allowMirrorX: true,
      clipName: "dodge",
      facing: "right",
      frames: buildHorizontalFrames([70, 75, 75]),
      layer: "actor",
      loop: false,
      pivot: HERO_PIVOT,
      renditionId: HERO_RENDITION_IDS.dodge,
      slotId: "dodge",
    },
    {
      allowMirrorX: true,
      clipName: "hit",
      facing: "right",
      frames: buildHorizontalFrames([60, 90, 270]),
      layer: "actor",
      loop: false,
      pivot: HERO_PIVOT,
      renditionId: HERO_RENDITION_IDS.hit,
      slotId: "hit",
    },
  ],
  tags: ["hero", "player", "sketchbook"],
};

/**
 * Animated Level 5 Fire (`ember`) evolution visual set built from the user's
 * Procreate blue-base flame-crown drawing via the Blueprint Workshop `character-animation` agent.
 */
export const THE_WANDERERS_EMBER_HERO_VISUAL_SET: VisualSetDefinition = {
  allowMirrorX: true,
  compatibilityVersion: 1,
  defaultFacing: "right",
  fallbackIconRenditionId: EMBER_HERO_RENDITION_IDS.portrait,
  id: "the-wanderers-ember-egg-hero",
  name: "Wanderers Ember Hero (Lv. 5)",
  notes:
    "Animated Level 5 Fire evolution with rosy cheeks, warm peach shading, and blue-base golden flame crown, 8-frame flickering crown & spark idle blink, 6-frame waddle walk loop, 3-frame dodge leap, and 3-frame hit recoil.",
  schemaVersion: 1,
  slots: [
    {
      allowMirrorX: true,
      clipName: "idle",
      facing: "right",
      frames: buildHorizontalFrames([320, 240, 260, 240, 320, 90, 140, 90]),
      layer: "actor",
      loop: true,
      pivot: HERO_PIVOT,
      renditionId: EMBER_HERO_RENDITION_IDS.idle,
      slotId: "idle",
    },
    {
      allowMirrorX: true,
      clipName: "walk",
      facing: "right",
      frames: buildHorizontalFrames([95, 95, 95, 95, 95, 95]),
      layer: "actor",
      loop: true,
      pivot: HERO_PIVOT,
      renditionId: EMBER_HERO_RENDITION_IDS.walk,
      slotId: "walk",
    },
    {
      allowMirrorX: true,
      clipName: "dodge",
      facing: "right",
      frames: buildHorizontalFrames([70, 75, 75]),
      layer: "actor",
      loop: false,
      pivot: HERO_PIVOT,
      renditionId: EMBER_HERO_RENDITION_IDS.dodge,
      slotId: "dodge",
    },
    {
      allowMirrorX: true,
      clipName: "hit",
      facing: "right",
      frames: buildHorizontalFrames([60, 90, 270]),
      layer: "actor",
      loop: false,
      pivot: HERO_PIVOT,
      renditionId: EMBER_HERO_RENDITION_IDS.hit,
      slotId: "hit",
    },
  ],
  tags: ["hero", "player", "sketchbook", "ember", "evolution"],
};

/**
 * Animated Level 5 Frost (`frost`) evolution visual set built from the user's
 * Procreate scarf-and-icicles drawing via the Blueprint Workshop `character-animation` agent.
 */
export const THE_WANDERERS_FROST_HERO_VISUAL_SET: VisualSetDefinition = {
  allowMirrorX: true,
  compatibilityVersion: 1,
  defaultFacing: "right",
  fallbackIconRenditionId: FROST_HERO_RENDITION_IDS.portrait,
  id: "the-wanderers-frost-egg-hero",
  name: "Wanderers Frost Hero (Lv. 5)",
  notes:
    "Animated Level 5 Frost evolution with sky-blue wind-blowing scarf, hanging icicles, idle blink, 6-frame waddle walk loop, 3-frame dodge leap, and 3-frame hit recoil.",
  schemaVersion: 1,
  slots: [
    {
      allowMirrorX: true,
      clipName: "idle",
      facing: "right",
      frames: buildHorizontalFrames([360, 280, 320, 280, 360, 90, 140, 90]),
      layer: "actor",
      loop: true,
      pivot: HERO_PIVOT,
      renditionId: FROST_HERO_RENDITION_IDS.idle,
      slotId: "idle",
    },
    {
      allowMirrorX: true,
      clipName: "walk",
      facing: "right",
      frames: buildHorizontalFrames([95, 95, 95, 95, 95, 95]),
      layer: "actor",
      loop: true,
      pivot: HERO_PIVOT,
      renditionId: FROST_HERO_RENDITION_IDS.walk,
      slotId: "walk",
    },
    {
      allowMirrorX: true,
      clipName: "dodge",
      facing: "right",
      frames: buildHorizontalFrames([70, 75, 75]),
      layer: "actor",
      loop: false,
      pivot: HERO_PIVOT,
      renditionId: FROST_HERO_RENDITION_IDS.dodge,
      slotId: "dodge",
    },
    {
      allowMirrorX: true,
      clipName: "hit",
      facing: "right",
      frames: buildHorizontalFrames([60, 90, 270]),
      layer: "actor",
      loop: false,
      pivot: HERO_PIVOT,
      renditionId: FROST_HERO_RENDITION_IDS.hit,
      slotId: "hit",
    },
  ],
  tags: ["hero", "player", "sketchbook", "frost", "evolution"],
};

/**
 * Animated Level 5 Earth (`verdant`) evolution visual set built from the user's
 * Procreate cobblestone-boots & root-tendrils drawing via the Blueprint Workshop `character-animation` agent.
 */
export const THE_WANDERERS_EARTH_HERO_VISUAL_SET: VisualSetDefinition = {
  allowMirrorX: true,
  compatibilityVersion: 1,
  defaultFacing: "right",
  fallbackIconRenditionId: EARTH_HERO_RENDITION_IDS.portrait,
  id: "the-wanderers-earth-egg-hero",
  name: "Wanderers Earth Hero (Lv. 5)",
  notes:
    "Animated Level 5 Earth evolution with amber cobblestone rock boots and delicate branching root tendrils, 8-frame gentle breathing and subtle warm hairline-vein idle blink, 6-frame waddle walk loop, 3-frame dodge hop, and 3-frame hit recoil.",
  schemaVersion: 1,
  slots: [
    {
      allowMirrorX: true,
      clipName: "idle",
      facing: "right",
      frames: buildHorizontalFrames([460, 320, 380, 320, 420, 90, 140, 90]),
      layer: "actor",
      loop: true,
      pivot: HERO_PIVOT,
      renditionId: EARTH_HERO_RENDITION_IDS.idle,
      slotId: "idle",
    },
    {
      allowMirrorX: true,
      clipName: "walk",
      facing: "right",
      frames: buildHorizontalFrames([95, 95, 95, 95, 95, 95]),
      layer: "actor",
      loop: true,
      pivot: HERO_PIVOT,
      renditionId: EARTH_HERO_RENDITION_IDS.walk,
      slotId: "walk",
    },
    {
      allowMirrorX: true,
      clipName: "dodge",
      facing: "right",
      frames: buildHorizontalFrames([70, 75, 75]),
      layer: "actor",
      loop: false,
      pivot: HERO_PIVOT,
      renditionId: EARTH_HERO_RENDITION_IDS.dodge,
      slotId: "dodge",
    },
    {
      allowMirrorX: true,
      clipName: "hit",
      facing: "right",
      frames: buildHorizontalFrames([60, 90, 270]),
      layer: "actor",
      loop: false,
      pivot: HERO_PIVOT,
      renditionId: EARTH_HERO_RENDITION_IDS.hit,
      slotId: "hit",
    },
  ],
  tags: ["hero", "player", "sketchbook", "earth", "verdant", "evolution"],
};

/**
 * Selects the animated hero visual set for the player's current evolution path.
 * @param affinityPath - Chosen evolution affinity (`ember`, `frost`, `verdant`, or `null`)
 * @returns Matching visual set definition
 */
export function getHeroVisualSetForAffinity(
  affinityPath: AffinityPath | null,
): VisualSetDefinition {
  if (affinityPath === "ember") {
    return THE_WANDERERS_EMBER_HERO_VISUAL_SET;
  }
  if (affinityPath === "frost") {
    return THE_WANDERERS_FROST_HERO_VISUAL_SET;
  }
  if (affinityPath === "verdant") {
    return THE_WANDERERS_EARTH_HERO_VISUAL_SET;
  }
  return THE_WANDERERS_HERO_VISUAL_SET;
}

/** Frame-strip metadata for playing a hero's idle loop directly inside React UI previews. */
export interface HeroIdlePreviewSpec {
  durationsMs: readonly number[];
  frameCount: number;
  frameHeight: number;
  frameWidth: number;
  stripUrl: string;
}

/** Stable idle frame timings matching the baked 8-frame strips (5 motion + 3 blink). */
const BASE_IDLE_DURATIONS_MS = [520, 360, 420, 420, 360, 85, 130, 85] as const;
const EMBER_IDLE_DURATIONS_MS = [320, 240, 260, 240, 320, 90, 140, 90] as const;
const FROST_IDLE_DURATIONS_MS = [360, 280, 320, 280, 360, 90, 140, 90] as const;
const EARTH_IDLE_DURATIONS_MS = [320, 240, 260, 240, 320, 90, 140, 90] as const;

/**
 * Selects the idle sprite strip and frame timings for the given evolution path.
 * @param affinityPath - Chosen or previewed evolution affinity (`ember`, `frost`, `verdant`, or `null`)
 * @returns Idle animation strip URL and frame timing spec
 */
export function getHeroIdlePreviewForAffinity(
  affinityPath: AffinityPath | null,
): HeroIdlePreviewSpec {
  if (affinityPath === "ember") {
    return {
      durationsMs: EMBER_IDLE_DURATIONS_MS,
      frameCount: 8,
      frameHeight: HERO_FRAME_HEIGHT,
      frameWidth: HERO_FRAME_WIDTH,
      stripUrl: EMBER_HERO_RENDITION_PATHS.idle,
    };
  }
  if (affinityPath === "frost") {
    return {
      durationsMs: FROST_IDLE_DURATIONS_MS,
      frameCount: 8,
      frameHeight: HERO_FRAME_HEIGHT,
      frameWidth: HERO_FRAME_WIDTH,
      stripUrl: FROST_HERO_RENDITION_PATHS.idle,
    };
  }
  if (affinityPath === "verdant") {
    return {
      durationsMs: EARTH_IDLE_DURATIONS_MS,
      frameCount: 8,
      frameHeight: HERO_FRAME_HEIGHT,
      frameWidth: HERO_FRAME_WIDTH,
      stripUrl: EARTH_HERO_RENDITION_PATHS.idle,
    };
  }
  return {
    durationsMs: BASE_IDLE_DURATIONS_MS,
    frameCount: 8,
    frameHeight: HERO_FRAME_HEIGHT,
    frameWidth: HERO_FRAME_WIDTH,
    stripUrl: HERO_RENDITION_PATHS.idle,
  };
}

/**
 * Selects the HUD/modal portrait URL for the player's current evolution path.
 * @param affinityPath - Chosen evolution affinity (`ember`, `frost`, `verdant`, or `null`)
 * @returns Root-relative portrait path under `packages/frontend/public`
 */
export function getHeroPortraitForAffinity(
  affinityPath: AffinityPath | null,
): string {
  if (affinityPath === "ember") {
    return THE_WANDERERS_EMBER_HERO_PORTRAIT_SRC;
  }
  if (affinityPath === "frost") {
    return THE_WANDERERS_FROST_HERO_PORTRAIT_SRC;
  }
  if (affinityPath === "verdant") {
    return THE_WANDERERS_EARTH_HERO_PORTRAIT_SRC;
  }
  return THE_WANDERERS_HERO_PORTRAIT_SRC;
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
 * Registers the default hero and evolution visual sets with the Wanderers media cache
 * and begins background decoding so animations appear immediately without blocking draw calls.
 * @param cache - Target media cache (defaults to `wanderersMediaCache`)
 * @returns Number of unique sprite URLs queued for preload
 */
export function ensureHeroVisualSetRegistered(
  cache: VisualSetMediaCache = wanderersMediaCache,
): number {
  const keys = Object.keys(
    HERO_RENDITION_IDS,
  ) as (keyof typeof HERO_RENDITION_IDS)[];
  for (const key of keys) {
    cache.registerRendition(HERO_RENDITION_IDS[key], {
      publicUrl: resolveFrontendAssetUrl(HERO_RENDITION_PATHS[key]),
    });
    cache.registerRendition(EMBER_HERO_RENDITION_IDS[key], {
      publicUrl: resolveFrontendAssetUrl(EMBER_HERO_RENDITION_PATHS[key]),
    });
    cache.registerRendition(FROST_HERO_RENDITION_IDS[key], {
      publicUrl: resolveFrontendAssetUrl(FROST_HERO_RENDITION_PATHS[key]),
    });
    cache.registerRendition(EARTH_HERO_RENDITION_IDS[key], {
      publicUrl: resolveFrontendAssetUrl(EARTH_HERO_RENDITION_PATHS[key]),
    });
  }
  return (
    cache.preloadVisualSet(THE_WANDERERS_HERO_VISUAL_SET) +
    cache.preloadVisualSet(THE_WANDERERS_EMBER_HERO_VISUAL_SET) +
    cache.preloadVisualSet(THE_WANDERERS_FROST_HERO_VISUAL_SET) +
    cache.preloadVisualSet(THE_WANDERERS_EARTH_HERO_VISUAL_SET)
  );
}

/** Ordered list of all 36 Tier-2 (Lv. 10) and Tier-3 (Lv. 15) branching evolution forms. */
const BRANCH_FORM_IDS: readonly EvolutionBranchFormId[] = [
  "ember-titan",
  "ember-pyro",
  "ember-comet",
  "frost-shade",
  "frost-bastion",
  "frost-oracle",
  "verdant-elder",
  "verdant-cairn",
  "verdant-bloom",
  "ember-sovereign",
  "ember-inferno",
  "ember-phoenix",
  "ember-obsidian",
  "ember-caldera",
  "ember-archmage",
  "ember-hellfire",
  "ember-meteor",
  "ember-blitz",
  "frost-monarch",
  "frost-wraith",
  "frost-valkyrie",
  "frost-reaper",
  "frost-mirage",
  "frost-juggernaut",
  "frost-paladin",
  "frost-tempest",
  "frost-astral",
  "verdant-worldtree",
  "verdant-titan",
  "verdant-myth",
  "verdant-stag",
  "verdant-briar",
  "verdant-bastion",
  "verdant-obsidian",
  "verdant-mycelium",
  "verdant-blossom",
];

const BRANCH_IDLE_DURATIONS_MS = [
  320, 240, 260, 240, 320, 90, 140, 90,
] as const;

/** Branching forms that ship a dedicated lowered-head `charge-strip.png` clip. */
const BRANCH_FORMS_WITH_CHARGE_CLIP = new Set<string>(["verdant-stag"]);

/** Playback cadence for the 4-frame bull-rush charge loop (ms per frame). */
const BRANCH_CHARGE_DURATIONS_MS = [85, 80, 80, 85] as const;

/** Branching forms that ship a dedicated open-mouth `inhale-strip.png` clip. */
const BRANCH_FORMS_WITH_INHALE_CLIP = new Set<string>(["ember-inferno"]);

/** Playback cadence for the 4-frame Cataclysm inhale loop (ms per frame). */
const BRANCH_INHALE_DURATIONS_MS = [110, 100, 100, 110] as const;

const branchVisualSetCache = new Map<string, VisualSetDefinition>();

/**
 * Returns the static portrait URL for a branching Lv. 10 / Lv. 15 hero form.
 * @param formId - Branching evolution form ID (e.g. `ember-titan`, `frost-monarch`)
 * @returns Root-relative portrait path under `packages/frontend/public`
 */
export function getBranchHeroPortraitSrc(formId: string): string {
  return `/the-wanderers/hero-${formId}/portrait.png`;
}

/**
 * Builds or retrieves the animated `VisualSetDefinition` for a branching Lv. 10 / Lv. 15 form.
 * @param formId - Branching evolution form ID
 * @returns Cached visual set definition matching the 240×272 hero strip convention
 */
export function getBranchHeroVisualSet(formId: string): VisualSetDefinition {
  const cached = branchVisualSetCache.get(formId);
  if (cached) return cached;

  const prefix = `the-wanderers-branch-${formId}`;
  const hasChargeClip = BRANCH_FORMS_WITH_CHARGE_CLIP.has(formId);
  const hasInhaleClip = BRANCH_FORMS_WITH_INHALE_CLIP.has(formId);
  const visualSet: VisualSetDefinition = {
    allowMirrorX: true,
    compatibilityVersion: 1,
    defaultFacing: "right",
    fallbackIconRenditionId: `${prefix}-portrait`,
    id: prefix,
    name: `Wanderers Hero (${formId})`,
    notes: `Animated branching evolution hero form (${formId}) with 8-frame living idle loop, 6-frame walk loop, 3-frame dodge leap, and 3-frame hit recoil${hasChargeClip ? ", plus a 4-frame lowered-head charge loop" : ""}${hasInhaleClip ? ", plus a 4-frame open-mouth inhale loop" : ""}.`,
    schemaVersion: 1,
    slots: [
      {
        allowMirrorX: true,
        clipName: "idle",
        facing: "right",
        frames: buildHorizontalFrames(BRANCH_IDLE_DURATIONS_MS),
        layer: "actor",
        loop: true,
        pivot: HERO_PIVOT,
        renditionId: `${prefix}-idle`,
        slotId: "idle",
      },
      {
        allowMirrorX: true,
        clipName: "walk",
        facing: "right",
        frames: buildHorizontalFrames([95, 95, 95, 95, 95, 95]),
        layer: "actor",
        loop: true,
        pivot: HERO_PIVOT,
        renditionId: `${prefix}-walk`,
        slotId: "walk",
      },
      {
        allowMirrorX: true,
        clipName: "dodge",
        facing: "right",
        frames: buildHorizontalFrames([70, 75, 75]),
        layer: "actor",
        loop: false,
        pivot: HERO_PIVOT,
        renditionId: `${prefix}-dodge`,
        slotId: "dodge",
      },
      {
        allowMirrorX: true,
        clipName: "hit",
        facing: "right",
        frames: buildHorizontalFrames([60, 90, 270]),
        layer: "actor",
        loop: false,
        pivot: HERO_PIVOT,
        renditionId: `${prefix}-hit`,
        slotId: "hit",
      },
      ...(hasChargeClip
        ? [
            {
              allowMirrorX: true,
              clipName: "charge",
              facing: "right" as const,
              frames: buildHorizontalFrames(BRANCH_CHARGE_DURATIONS_MS),
              layer: "actor" as const,
              loop: true,
              pivot: HERO_PIVOT,
              renditionId: `${prefix}-charge`,
              slotId: "charge",
            },
          ]
        : []),
      ...(hasInhaleClip
        ? [
            {
              allowMirrorX: true,
              clipName: "inhale",
              facing: "right" as const,
              frames: buildHorizontalFrames(BRANCH_INHALE_DURATIONS_MS),
              layer: "actor" as const,
              loop: true,
              pivot: HERO_PIVOT,
              renditionId: `${prefix}-inhale`,
              slotId: "inhale",
            },
          ]
        : []),
    ],
    tags: ["hero", "player", "sketchbook", "evolution", formId],
  };
  branchVisualSetCache.set(formId, visualSet);
  return visualSet;
}

/**
 * Returns the asset cache-buster query string for branching hero forms whose
 * sprite sheets were updated after initial publication.
 * @param formId - Branching evolution form ID
 * @returns Query suffix (`"?v=..."` or `""`)
 */
function getBranchHeroAssetVersionSuffix(formId: string): string {
  if (formId === "ember-archmage") {
    return "?v=3";
  }
  if (formId === "ember-blitz") {
    return "?v=3";
  }
  if (formId === "ember-inferno") {
    return "?v=3";
  }
  if (formId === "ember-meteor") {
    return "?v=2";
  }
  if (formId === "verdant-briar") {
    return "?v=4";
  }
  if (formId === "verdant-worldtree") {
    return "?v=3";
  }
  if (formId === "verdant-obsidian") {
    return "?v=4";
  }
  if (formId === "verdant-blossom") {
    return "?v=4";
  }
  return "";
}

/**
 * Registers and begins background decoding for a single branching hero form on demand
 * so lower-end laptops don't eagerly decode all 18 evolved sprite sets at initial mount.
 * @param formId - Branching evolution form ID
 * @param cache - Target media cache (defaults to `wanderersMediaCache`)
 * @returns Number of sprite URLs queued for preload
 */
export function ensureBranchHeroVisualSetRegistered(
  formId: string,
  cache: VisualSetMediaCache = wanderersMediaCache,
): number {
  const prefix = `the-wanderers-branch-${formId}`;
  const base = `/the-wanderers/hero-${formId}`;
  const versionSuffix = getBranchHeroAssetVersionSuffix(formId);
  const actionClipSuffix = versionSuffix || "?v=2";
  cache.registerRendition(`${prefix}-portrait`, {
    publicUrl: resolveFrontendAssetUrl(`${base}/portrait.png${versionSuffix}`),
  });
  cache.registerRendition(`${prefix}-idle`, {
    publicUrl: resolveFrontendAssetUrl(
      `${base}/idle-strip.png${versionSuffix}`,
    ),
  });
  cache.registerRendition(`${prefix}-walk`, {
    publicUrl: resolveFrontendAssetUrl(
      `${base}/walk-strip.png${versionSuffix}`,
    ),
  });
  cache.registerRendition(`${prefix}-dodge`, {
    publicUrl: resolveFrontendAssetUrl(
      `${base}/dodge-strip.png${actionClipSuffix}`,
    ),
  });
  cache.registerRendition(`${prefix}-hit`, {
    publicUrl: resolveFrontendAssetUrl(
      `${base}/hit-strip.png${actionClipSuffix}`,
    ),
  });
  if (BRANCH_FORMS_WITH_CHARGE_CLIP.has(formId)) {
    cache.registerRendition(`${prefix}-charge`, {
      publicUrl: resolveFrontendAssetUrl(`${base}/charge-strip.png?v=1`),
    });
  }
  if (BRANCH_FORMS_WITH_INHALE_CLIP.has(formId)) {
    cache.registerRendition(`${prefix}-inhale`, {
      publicUrl: resolveFrontendAssetUrl(
        `${base}/inhale-strip.png${versionSuffix || "?v=1"}`,
      ),
    });
  }
  return cache.preloadVisualSet(getBranchHeroVisualSet(formId));
}

/** Checks whether `formId` is one of the 18 bundled branching evolution forms. */
export function isBundledBranchFormId(
  formId: string | null | undefined,
): formId is EvolutionBranchFormId {
  if (!formId) return false;
  return (BRANCH_FORM_IDS as readonly string[]).includes(formId);
}

/**
 * Selects the active animated hero visual set for `(affinityPath, formId)`.
 * Falls back gracefully to the Lv. 5 affinity visual set when `formId` is absent.
 */
export function getHeroVisualSetForEvolution(
  affinityPath: AffinityPath | null,
  formId?: string | null,
): VisualSetDefinition {
  if (isBundledBranchFormId(formId)) {
    return getBranchHeroVisualSet(formId);
  }
  return getHeroVisualSetForAffinity(affinityPath);
}

/**
 * Selects the idle preview strip spec for `(affinityPath, formId)`.
 */
export function getHeroIdlePreviewForEvolution(
  affinityPath: AffinityPath | null,
  formId?: string | null,
): HeroIdlePreviewSpec {
  if (isBundledBranchFormId(formId)) {
    const versionSuffix = getBranchHeroAssetVersionSuffix(formId);
    return {
      durationsMs: BRANCH_IDLE_DURATIONS_MS,
      frameCount: 8,
      frameHeight: HERO_FRAME_HEIGHT,
      frameWidth: HERO_FRAME_WIDTH,
      stripUrl: `/the-wanderers/hero-${formId}/idle-strip.png${versionSuffix}`,
    };
  }
  return getHeroIdlePreviewForAffinity(affinityPath);
}

/**
 * Selects the HUD/modal portrait URL for `(affinityPath, formId)`.
 */
export function getHeroPortraitForEvolution(
  affinityPath: AffinityPath | null,
  formId?: string | null,
): string {
  if (isBundledBranchFormId(formId)) {
    return `${getBranchHeroPortraitSrc(formId)}${getBranchHeroAssetVersionSuffix(formId)}`;
  }
  return getHeroPortraitForAffinity(affinityPath);
}
