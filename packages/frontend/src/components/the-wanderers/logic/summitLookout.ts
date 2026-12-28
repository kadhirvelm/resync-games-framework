import { type ItemDefinition, REGION_ITEMS } from "../data/regionContent";
import { unlockRelicsInFlags } from "./metaProgression";
import type { NpcWorldFlags } from "./npc";
import type { TowerStaircasePortal } from "./worldMap";

/** Persistent `worldFlags` / `metaFlags` key recording that the player viewed the first-time Summit Lookout cutscene. */
export const META_FLAG_SUMMIT_LOOKOUT_SEEN = "meta_summit_lookout_seen";

/** Canonical IDs of the 3 elemental relics gifted by the Tower Spirit upon first Summit ascent. */
export const SUMMIT_TRI_RELIC_IDS = [
  "spire-crest-earth",
  "spire-crest-fire",
  "spire-crest-frost",
] as const;

/** One illustrated beat inside the Summit Lookout & Tower Spirit cutscene. */
export interface SummitCutsceneSlide {
  alt: string;
  body: string;
  elementBadges?: boolean;
  eyebrow: string;
  id: string;
  imageSrc: string;
  showRewards?: boolean;
  title: string;
}

/** 4-beat storybook cutscene played the very first time the player ascends to the top of the Tower. */
export const SUMMIT_LOOKOUT_SLIDES: readonly SummitCutsceneSlide[] = [
  {
    alt: "The wanderer standing on a sunlit stone balcony above a sea of golden dusk clouds",
    body: "The final doorway gives way to open sky. Warm dusk winds sweep across the ancient stone parapet, carrying drifting lanterns above a quiet ocean of clouds.",
    eyebrow: "First Ascent · Tower Summit",
    id: "step-out",
    imageSrc: "/the-wanderers/cutscenes/summit-step-out.webp",
    title: "Above the Clouds",
  },
  {
    alt: "Panoramic horizon revealing five distant elemental towers rising across a vast storybook world",
    body: "As the clouds part, you catch your breath. Far across green valleys, frozen ridges, and shimmering seas, other colossal towers pierce the horizon — overgrown, crystalline, volcanic, sunlit, and starlit. This spire was only the first.",
    eyebrow: "The Lookout",
    id: "distant-towers",
    imageSrc: "/the-wanderers/cutscenes/summit-distant-towers.webp",
    title: "A Whole World Waiting",
  },
  {
    alt: "A gentle luminous Tower Spirit woven of leaves, golden embers, and blue frost crystals greets the wanderer",
    body: "Light gathers in the summit altar. A serene spirit — woven from the roots, flames, and frost of every floor you climbed — rises to greet you, placing a warm star into your hands.",
    eyebrow: "Awakened Guardian",
    id: "spirit-emerge",
    imageSrc: "/the-wanderers/cutscenes/summit-spirit-emerge.webp",
    title: "The Spirit of the Spire",
  },
  {
    alt: "Three glowing elemental crest relics floating over a carved stone summit altar: Earth leaf, Fire sun-heart, and Ice snowflake",
    body: "The spirit infuses your memory with three lasting blessings: one of Earth, one of Fire, and one of Frost. Whenever you return to the Sanctum before climbing this tower — or any tower beyond — you may equip one to carry with you.",
    eyebrow: "Sanctum Reward Unlocked",
    id: "tri-relics",
    imageSrc: "/the-wanderers/cutscenes/summit-tri-relics.webp",
    showRewards: true,
    title: "The Threefold Blessing",
  },
];

function requireSummitRelicItem(id: string): ItemDefinition {
  const item = REGION_ITEMS[id];
  if (!item) {
    throw new Error(`Missing summit crest relic definition: ${id}`);
  }
  return item;
}

/** Ordered `ItemDefinition` metadata for the 3 Tower Spirit completion relics. */
export const SUMMIT_TRI_RELIC_ITEMS: readonly (ItemDefinition & {
  elementLabel: string;
})[] = [
  {
    ...requireSummitRelicItem("spire-crest-earth"),
    elementLabel: "Earth",
  },
  {
    ...requireSummitRelicItem("spire-crest-fire"),
    elementLabel: "Fire",
  },
  {
    ...requireSummitRelicItem("spire-crest-frost"),
    elementLabel: "Frost",
  },
];

/**
 * Checks whether the player has already experienced the first-time Summit
 * Lookout cutscene in this save slot.
 * @param flags - `gameplay.worldFlags` or `progression.metaFlags`
 * @returns `true` if previously seen
 */
export function hasSeenSummitLookout(
  flags: NpcWorldFlags | undefined,
): boolean {
  return flags?.[META_FLAG_SUMMIT_LOOKOUT_SEEN] === true;
}

/**
 * Determines whether ascending `portal` should automatically play the
 * first-time Summit Lookout cutscene and grant the 3 elemental Sanctum relics.
 * @param portal - Portal just ascended by the player
 * @param flags - Current `worldFlags` / `metaFlags`
 * @returns `true` only on the first ascent to the Tower Summit (floor 5+)
 */
export function shouldTriggerSummitLookout(
  portal: Pick<TowerStaircasePortal, "destinationFloorNumber" | "id">,
  flags: NpcWorldFlags | undefined,
): boolean {
  if (portal.destinationFloorNumber < 5 && portal.id !== "npc-stairs-summit") {
    return false;
  }
  return !hasSeenSummitLookout(flags);
}

/**
 * Idempotently marks the Summit Lookout cutscene as seen and permanently
 * unlocks the 3 Tower Spirit elemental relics (Earth, Fire, Frost) inside
 * `metaFlags` so they appear at the Level 0 Sanctum Relic Pedestal.
 * @param flags - Existing `worldFlags` / `metaFlags`
 * @returns Updated flags and whether this call newly unlocked the sequence
 */
export function grantSummitLookoutRewards(flags: NpcWorldFlags | undefined): {
  alreadyClaimed: boolean;
  flags: NpcWorldFlags;
  newlyUnlockedRelicIds: string[];
} {
  const alreadyClaimed = hasSeenSummitLookout(flags);
  const withRelics = unlockRelicsInFlags(flags, SUMMIT_TRI_RELIC_IDS);
  const nextFlags: NpcWorldFlags = {
    ...withRelics,
    [META_FLAG_SUMMIT_LOOKOUT_SEEN]: true,
  };
  return {
    alreadyClaimed,
    flags: nextFlags,
    newlyUnlockedRelicIds: alreadyClaimed ? [] : [...SUMMIT_TRI_RELIC_IDS],
  };
}
