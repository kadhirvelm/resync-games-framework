import type { ServiceDefinition } from "../../genericTypes/service";
import {
  ASSET_CLASS_ENDPOINTS,
  type AssetClassServiceApi,
} from "./assetClassService";

/** Image providers supported for generating NPC portrait + world sprite kits. */
export const NPC_CHARACTER_PROVIDERS = ["gemini", "open-ai"] as const;

/** Image provider chosen for NPC character generation. */
export type NpcCharacterProvider = (typeof NPC_CHARACTER_PROVIDERS)[number];

/** Canonical pose keys generated from one shoulders-up NPC drawing. */
export const NPC_CHARACTER_POSE_KEYS = [
  "portraitBlink",
  "portraitTalk",
  "worldIdle",
  "worldBlink",
  "worldWave",
] as const;

/** One generated NPC pose key. */
export type NpcCharacterPoseKey = (typeof NPC_CHARACTER_POSE_KEYS)[number];

/** Canonical animated clip keys assembled in an NPC character kit. */
export const NPC_CHARACTER_CLIP_KEYS = [
  "portraitIdle",
  "portraitTalk",
  "worldIdle",
] as const;

/** One NPC animation clip key. */
export type NpcCharacterClipKey = (typeof NPC_CHARACTER_CLIP_KEYS)[number];

/** One normalized animation strip inside an NPC character package. */
export interface NpcCharacterClip {
  clipKey: NpcCharacterClipKey;
  durationsMs: number[];
  frameCount: number;
  frameHeight: number;
  frameWidth: number;
  loop: boolean;
  stripUrl: string;
}

/** One individual pose image generated from the shoulders-up NPC drawing. */
export interface NpcCharacterPose {
  key: NpcCharacterPoseKey;
  label: string;
  url: string;
}

/** Request payload for converting a shoulders-up NPC drawing into a dialog + world kit. */
export interface NpcCharacterGeneratePayload {
  /** Client-supplied UUID v4 used for idempotency and distributed cancellation. */
  generationId: string;
  /** Optional outfit, role, personality, or full-body guidance appended to prompts. */
  prompt?: string;
  /** Image model provider (`gemini` uses Nano Banana; `open-ai` uses GPT-Image). */
  provider?: NpcCharacterProvider;
  /** Base64 data URL (`data:image/png;base64,...`) of the user's shoulders-up drawing. */
  sourceImageDataUrl: string;
  /** Optional display name for the NPC character kit. */
  title?: string;
}

/** Stored NPC character package containing animated dialog portraits and world sprite strips. */
export interface NpcCharacterAsset {
  clips: NpcCharacterClip[];
  createdAt: string;
  id: string;
  portraitFrameHeight: number;
  portraitFrameWidth: number;
  portraitIdleStripUrl: string;
  portraitTalkStripUrl: string;
  portraitUrl: string;
  poses: NpcCharacterPose[];
  prompt: string;
  provider: NpcCharacterProvider;
  sourceUrl: string;
  title: string;
  worldFrameHeight: number;
  worldFrameWidth: number;
  worldIdleStripUrl: string;
  worldPivot: { x: number; y: number };
  worldSpriteUrl: string;
}

/** Stored NPC character packages, newest first. */
export interface ListNpcCharactersResponse {
  npcCharacters: NpcCharacterAsset[];
}

/**
 * NPC characters: takes one shoulders-up NPC drawing, preserves it untouched
 * as the dialog portrait (plus subtle blink/talk animation strips), and generates
 * a matching full-body animated in-world NPC character ready for The Wanderers.
 */
export type NpcCharacterServiceApi = AssetClassServiceApi<
  NpcCharacterAsset,
  ListNpcCharactersResponse,
  NpcCharacterGeneratePayload
>;

export const NpcCharacterServiceDefinition: ServiceDefinition<NpcCharacterServiceApi> =
  {
    controller: "npc-characters",
    endpoints: ASSET_CLASS_ENDPOINTS,
  };
