import type { ServiceDefinition } from "../../genericTypes/service";
import {
  ASSET_CLASS_ENDPOINTS,
  type AssetClassServiceApi,
} from "./assetClassService";

/** Image providers supported for generating animated character pose sets. */
export const CHARACTER_ANIMATION_PROVIDERS = ["gemini", "open-ai"] as const;

/** Image provider chosen for character animation generation. */
export type CharacterAnimationProvider =
  (typeof CHARACTER_ANIMATION_PROVIDERS)[number];

/** Canonical pose keys generated from a single character drawing. */
export const CHARACTER_ANIMATION_POSE_KEYS = [
  "halfBlink",
  "blink",
  "walkA",
  "walkB",
  "walkHop",
  "dodge",
  "hit",
] as const;

/** One generated pose key. */
export type CharacterAnimationPoseKey =
  (typeof CHARACTER_ANIMATION_POSE_KEYS)[number];

/** Canonical animation clips assembled from the source drawing and generated poses. */
export const CHARACTER_ANIMATION_CLIP_KEYS = [
  "idle",
  "walk",
  "dodge",
  "hit",
] as const;

/** One animation clip key. */
export type CharacterAnimationClipKey =
  (typeof CHARACTER_ANIMATION_CLIP_KEYS)[number];

/** One normalized animation strip inside a character animation package. */
export interface CharacterAnimationClip {
  clipKey: CharacterAnimationClipKey;
  durationsMs: number[];
  frameCount: number;
  frameHeight: number;
  frameWidth: number;
  loop: boolean;
  stripUrl: string;
}

/** One individual key pose generated from the source drawing. */
export interface CharacterAnimationPose {
  key: CharacterAnimationPoseKey;
  label: string;
  url: string;
}

/** Request payload for turning one character drawing into a full animated sprite set. */
export interface CharacterAnimationGeneratePayload {
  /** Client-supplied UUID v4 used for idempotency and distributed cancellation. */
  generationId: string;
  /** Optional style or motion guidance appended to every pose prompt. */
  prompt?: string;
  /** Image model provider (`gemini` uses Nano Banana; `open-ai` uses GPT-Image). */
  provider?: CharacterAnimationProvider;
  /** Base64 data URL (`data:image/png;base64,...`) of the user's character drawing. */
  sourceImageDataUrl: string;
  /** Optional display name for the character animation set. */
  title?: string;
}

/** Stored character animation set containing portrait, clips, and individual poses. */
export interface CharacterAnimationAsset {
  clips: CharacterAnimationClip[];
  createdAt: string;
  frameHeight: number;
  frameWidth: number;
  id: string;
  pivot: { x: number; y: number };
  portraitUrl: string;
  poses: CharacterAnimationPose[];
  prompt: string;
  provider: CharacterAnimationProvider;
  sourceUrl: string;
  title: string;
}

/** Stored character animation sets, newest first. */
export interface ListCharacterAnimationsResponse {
  characterAnimations: CharacterAnimationAsset[];
}

/**
 * Character animations: takes one character drawing, generates style-matched
 * expression and movement poses, and assembles portrait plus idle/walk/dodge/hit
 * transparent sprite strips ready for The Wanderers.
 */
export type CharacterAnimationServiceApi = AssetClassServiceApi<
  CharacterAnimationAsset,
  ListCharacterAnimationsResponse,
  CharacterAnimationGeneratePayload
>;

export const CharacterAnimationServiceDefinition: ServiceDefinition<CharacterAnimationServiceApi> =
  {
    controller: "character-animations",
    endpoints: ASSET_CLASS_ENDPOINTS,
  };
