import type {
  ListAudioResponse,
  StaticImageAsset,
  ThreeDAsset,
  ThreeDPrototype,
} from "@resync-game-framework/api";
import { CROSSWORD_CRYPT_ART_TAGS } from "../crossword-crypt/data/art";
import { CROSSWORD_CRYPT_AUDIO_IDS } from "../crossword-crypt/data/audio";
import {
  ASHEN_GATE_AUDIO,
  ASHEN_GATE_AUDIO_TAG,
} from "../descent/data/layers/ashen_gate/audio";
import { ASHEN_GATE_TEXTURES } from "../descent/data/layers/ashen_gate/environmentArt";
import { ASHEN_GATE_3D_ASSETS } from "../descent/data/layers/ashen_gate/threeDAssets";
import { THE_WANDERERS_AUDIO_TAG_PREFIX } from "../the-wanderers/data/audio";

/** Identifiers for games that consume generated workshop assets. */
export type AssetGameId =
  "towers-of-coreborn" | "descent" | "crossword-crypt" | "the-wanderers";

/** Display badge describing one game an asset belongs to. */
export interface AssetGameTag {
  accent: string;
  id: AssetGameId;
  label: string;
}

export const TOWERS_OF_COREBORN_TAG: AssetGameTag = {
  accent: "#79c99e",
  id: "towers-of-coreborn",
  label: "Towers of Coreborn",
};

export const DESCENT_TAG: AssetGameTag = {
  accent: "#e0603a",
  id: "descent",
  label: "Descent",
};

export const CROSSWORD_CRYPT_TAG: AssetGameTag = {
  accent: "#d69b42",
  id: "crossword-crypt",
  label: "Crossword Crypt",
};

export const THE_WANDERERS_TAG: AssetGameTag = {
  accent: "#4a78c2",
  id: "the-wanderers",
  label: "The Wanderers",
};

/** Canonical game tag metadata indexed by {@link AssetGameId}. */
export const ASSET_GAME_TAGS_BY_ID: Record<AssetGameId, AssetGameTag> = {
  "crossword-crypt": CROSSWORD_CRYPT_TAG,
  descent: DESCENT_TAG,
  "the-wanderers": THE_WANDERERS_TAG,
  "towers-of-coreborn": TOWERS_OF_COREBORN_TAG,
};

const GAME_PROMPT_MATCHERS: Record<
  AssetGameId,
  { matchers: readonly string[]; prefix: string }
> = {
  "crossword-crypt": {
    matchers: ["crossword crypt"],
    prefix: "[Crossword Crypt]",
  },
  descent: {
    matchers: ["descent"],
    prefix: "[Descent]",
  },
  "the-wanderers": {
    matchers: ["the wanderers", "the-wanderers"],
    prefix: "[The Wanderers]",
  },
  "towers-of-coreborn": {
    matchers: ["coreborn"],
    prefix: "[Towers of Coreborn]",
  },
};

/**
 * Ensures a generation prompt created inside a game-scoped workshop tab carries
 * a tag that routes the resulting asset back into that game's library.
 * @param prompt - Raw prompt entered by the user
 * @param gameId - Target game whose tab initiated the generation
 * @returns Prompt guaranteed to match the game's tagger
 */
export function ensureGamePromptTag(
  prompt: string,
  gameId: AssetGameId,
): string {
  const trimmed = prompt.trim();
  const { matchers, prefix } = GAME_PROMPT_MATCHERS[gameId];
  const lower = trimmed.toLowerCase();
  if (matchers.some((token) => lower.includes(token))) {
    return trimmed;
  }
  return `${prefix} ${trimmed}`;
}

const DESCENT_3D_NAMES = new Set<string>(
  ASHEN_GATE_3D_ASSETS.map((entry) => entry.name),
);
const DESCENT_TEXTURE_TAGS = ASHEN_GATE_TEXTURES.map((entry) =>
  entry.tag.toLowerCase(),
);
const CROSSWORD_ART_PREFIXES = Object.values(CROSSWORD_CRYPT_ART_TAGS).map(
  (tag) => tag.toLowerCase(),
);
const CROSSWORD_AUDIO_VALUES = new Set<string>(
  Object.values(CROSSWORD_CRYPT_AUDIO_IDS),
);
const DESCENT_AUDIO_DIRECTIONS = new Set<string>(
  ASHEN_GATE_AUDIO.map((entry) => entry.direction.toLowerCase()),
);

type AudioClip = ListAudioResponse["clips"][number];

/** Folder id prefix for drawing-inspiration sketches stored alongside static images. */
export const INSPIRATION_ID_PREFIX = "inspiration-";

/** Prompt tag prefix marking a generated image as drawing inspiration. */
export const INSPIRATION_PROMPT_PREFIX = "[inspiration]";

/**
 * Checks whether a static image belongs in the Inspiration tab rather than the
 * main Static Images library.
 * @param image - Static image asset from the workshop library
 * @returns True when the asset is tagged as inspiration
 */
export function isInspirationStaticImage(image: StaticImageAsset): boolean {
  return (
    image.id.startsWith(INSPIRATION_ID_PREFIX) ||
    image.prompt.trim().toLowerCase().startsWith(INSPIRATION_PROMPT_PREFIX)
  );
}

/**
 * Resolves which games use a static image based on bundled ids and canonical
 * prompt tags.
 * @param image - Static image asset from the workshop library
 * @returns Matching game tags, deduplicated
 */
export function staticImageGameTags(image: StaticImageAsset): AssetGameTag[] {
  const tags: AssetGameTag[] = [];
  const prompt = image.prompt.toLowerCase();
  const title = image.title.toLowerCase();

  const isDescent =
    image.id.startsWith("descent-resource-") ||
    DESCENT_TEXTURE_TAGS.some((tag) => prompt.startsWith(tag)) ||
    prompt.includes("descent") ||
    title.includes("descent");
  if (isDescent) {
    tags.push(DESCENT_TAG);
  }

  const isCrossword =
    CROSSWORD_ART_PREFIXES.some((tag) => prompt.startsWith(tag)) ||
    prompt.includes("crossword crypt") ||
    title.includes("crossword crypt");
  if (isCrossword) {
    tags.push(CROSSWORD_CRYPT_TAG);
  }

  if (
    prompt.includes("coreborn") ||
    prompt.includes("towers of coreborn") ||
    title.includes("coreborn")
  ) {
    tags.push(TOWERS_OF_COREBORN_TAG);
  }

  if (
    prompt.includes("the-wanderers") ||
    prompt.includes("the wanderers") ||
    title.includes("the wanderers")
  ) {
    tags.push(THE_WANDERERS_TAG);
  }

  return tags;
}

/**
 * Resolves which games use an audio clip based on canonical tags, cues, and
 * prompt text.
 * @param clip - Stored audio clip
 * @returns Matching game tags, deduplicated
 */
export function audioGameTags(clip: AudioClip): AssetGameTag[] {
  const tags: AssetGameTag[] = [];
  const prompt = clip.prompt.toLowerCase();
  const title = clip.title.toLowerCase();
  const cue = clip.cue.toLowerCase();

  const isDescent =
    prompt.includes(ASHEN_GATE_AUDIO_TAG) ||
    prompt.includes("descent") ||
    title.includes("descent") ||
    DESCENT_AUDIO_DIRECTIONS.has(prompt);
  if (isDescent) {
    tags.push(DESCENT_TAG);
  }

  const isCrossword =
    CROSSWORD_AUDIO_VALUES.has(cue) ||
    CROSSWORD_AUDIO_VALUES.has(title) ||
    prompt.includes("crossword crypt") ||
    title.includes("crossword crypt");
  if (isCrossword) {
    tags.push(CROSSWORD_CRYPT_TAG);
  }

  if (
    prompt.includes("coreborn") ||
    prompt.includes("towers of coreborn") ||
    title.includes("coreborn")
  ) {
    tags.push(TOWERS_OF_COREBORN_TAG);
  }

  if (
    prompt.includes(THE_WANDERERS_AUDIO_TAG_PREFIX) ||
    prompt.includes("the-wanderers") ||
    prompt.includes("the wanderers") ||
    title.includes("the wanderers")
  ) {
    tags.push(THE_WANDERERS_TAG);
  }

  return tags;
}

/**
 * Resolves which games use a 3D model based on the Ashen Gate roster and prompt.
 * @param asset - 3D model asset
 * @param _prototypes - Saved 3D world prototypes (retained for API compatibility)
 * @returns Matching game tags, deduplicated
 */
export function threeDAssetGameTags(
  asset: ThreeDAsset,
  _prototypes: readonly ThreeDPrototype[] = [],
): AssetGameTag[] {
  const tags: AssetGameTag[] = [];
  if (
    DESCENT_3D_NAMES.has(asset.name) ||
    asset.name.startsWith("Descent ") ||
    asset.prompt.toLowerCase().includes("descent")
  ) {
    tags.push(DESCENT_TAG);
  }
  return tags;
}
