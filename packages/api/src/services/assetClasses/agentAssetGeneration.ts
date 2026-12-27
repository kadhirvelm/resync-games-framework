import type { AssetGenerationPayload } from "./assetClassService";
import type { AudioGenerationPayload } from "./audio";
import type { CharacterAnimationGeneratePayload } from "./characterAnimation";
import type { CutoutCleanupGeneratePayload } from "./cutoutCleanup";
import type { FrameInbetweenGeneratePayload } from "./frameInbetween";
import type { ImageVariationGeneratePayload } from "./imageVariation";
import type { NpcCharacterGeneratePayload } from "./npcCharacter";
import type { StaticImageGeneratePayload } from "./staticImage";
import type { ThreeDGenerationPayload } from "./threeD";
import type { WeaponAttackGeneratePayload } from "./weaponAttack";

/** Asset classes that coding agents can submit to the durable queue. */
export const AGENT_ASSET_CLASSES = [
  "audio",
  "battle-background",
  "card-character",
  "character-animation",
  "cutout-cleanup",
  "enemy",
  "frame-inbetween",
  "image-variation",
  "npc-character",
  "playable-card",
  "sprite-sheet",
  "static-image",
  "three-d-character",
  "three-d-environment",
  "three-d-prop",
  "weapon-attack",
] as const;

/** One asset class accepted by the agent-facing generation API. */
export type AgentAssetClass = (typeof AGENT_ASSET_CLASSES)[number];

/** Classes whose generation input is just an id and natural-language prompt. */
export type PromptAgentAssetClass = Exclude<
  AgentAssetClass,
  | "audio"
  | "character-animation"
  | "cutout-cleanup"
  | "frame-inbetween"
  | "image-variation"
  | "npc-character"
  | "static-image"
  | "weapon-attack"
  | `three-d-${string}`
>;

/** A standalone image generation with optional reference drawings to flesh out. */
export interface StaticImageAgentAssetGenerationRequest
  extends Partial<Pick<StaticImageGeneratePayload, "generationId">>,
    Omit<StaticImageGeneratePayload, "generationId"> {
  assetClass: "static-image";
}

/** A prompt-only generation submitted by a coding agent. */
export interface PromptAgentAssetGenerationRequest
  extends Partial<Pick<AssetGenerationPayload, "generationId">>,
    Pick<AssetGenerationPayload, "prompt"> {
  assetClass: PromptAgentAssetClass;
}

/** An audio generation with optional runtime cue constraints. */
export interface AudioAgentAssetGenerationRequest
  extends Partial<Pick<AudioGenerationPayload, "generationId">>,
    Omit<AudioGenerationPayload, "generationId"> {
  assetClass: "audio";
}

/** A full animated character set built from one character drawing data URL. */
export interface CharacterAnimationAgentAssetGenerationRequest
  extends Partial<Pick<CharacterAnimationGeneratePayload, "generationId">>,
    Omit<CharacterAnimationGeneratePayload, "generationId"> {
  assetClass: "character-animation";
}

/** A keyframe in-between generation interpolating between two PNG data URLs. */
export interface FrameInbetweenAgentAssetGenerationRequest
  extends Partial<Pick<FrameInbetweenGeneratePayload, "generationId">>,
    Omit<FrameInbetweenGeneratePayload, "generationId"> {
  assetClass: "frame-inbetween";
}

/** An image variation batch generated from 1–6 example image data URLs. */
export interface ImageVariationAgentAssetGenerationRequest
  extends Partial<Pick<ImageVariationGeneratePayload, "generationId">>,
    Omit<ImageVariationGeneratePayload, "generationId"> {
  assetClass: "image-variation";
}

/** An NPC dialog portrait + full-body world character kit built from one shoulders-up drawing. */
export interface NpcCharacterAgentAssetGenerationRequest
  extends Partial<Pick<NpcCharacterGeneratePayload, "generationId">>,
    Omit<NpcCharacterGeneratePayload, "generationId"> {
  assetClass: "npc-character";
}

/** A 3D generation with its storage category encoded in the asset class. */
export interface ThreeDAgentAssetGenerationRequest
  extends Partial<Pick<ThreeDGenerationPayload, "generationId">>,
    Omit<ThreeDGenerationPayload, "generationId"> {
  assetClass: `three-d-${"character" | "environment" | "prop"}`;
}

/** An active weapon attack art kit built from one static weapon icon drawing. */
export interface WeaponAttackAgentAssetGenerationRequest
  extends Partial<Pick<WeaponAttackGeneratePayload, "generationId">>,
    Omit<WeaponAttackGeneratePayload, "generationId"> {
  assetClass: "weapon-attack";
}

/** A deterministic cutout cleanup removing enclosed white pockets and halos. */
export interface CutoutCleanupAgentAssetGenerationRequest
  extends Partial<Pick<CutoutCleanupGeneratePayload, "generationId">>,
    Omit<CutoutCleanupGeneratePayload, "generationId"> {
  assetClass: "cutout-cleanup";
}

/** Body accepted by `POST /agent/assets/generations`. */
export type AgentAssetGenerationRequest =
  | AudioAgentAssetGenerationRequest
  | CharacterAnimationAgentAssetGenerationRequest
  | CutoutCleanupAgentAssetGenerationRequest
  | FrameInbetweenAgentAssetGenerationRequest
  | ImageVariationAgentAssetGenerationRequest
  | NpcCharacterAgentAssetGenerationRequest
  | PromptAgentAssetGenerationRequest
  | StaticImageAgentAssetGenerationRequest
  | ThreeDAgentAssetGenerationRequest
  | WeaponAttackAgentAssetGenerationRequest;

/** Queue lifecycle states exposed without leaking BullMQ terminology. */
export type AgentAssetGenerationState =
  "queued" | "running" | "completed" | "failed" | "unknown";

/** Immediate acknowledgement returned after a job is durably queued. */
export interface AgentAssetGenerationAccepted {
  assetClass: AgentAssetClass;
  jobId: string;
  status: AgentAssetGenerationState;
  /** Relative URL that can be polled on the same backend origin. */
  statusUrl: string;
}

/** Metadata describing one asset class accepted by the agent generation API. */
export interface AgentAssetClassDescriptor {
  assetClass: AgentAssetClass;
  medium: "2d" | "3d" | "audio";
  notes?: string;
  optionalFields: readonly string[];
  requiredFields: readonly string[];
  requiresProductNow: boolean;
  summary: string;
}

/** Discovery response returned by `GET /agent/assets/generations`. */
export interface AgentAssetCatalogResponse {
  assetClasses: readonly AgentAssetClassDescriptor[];
  enqueueEndpoint: string;
  statusEndpointTemplate: string;
}

/** Self-describing catalog of asset classes available to coding agents. */
export const AGENT_ASSET_CLASS_CATALOG: readonly AgentAssetClassDescriptor[] = [
  {
    assetClass: "audio",
    medium: "audio",
    notes: "Uses ElevenLabs; keep provider concurrency bounded.",
    optionalFields: ["generationId", "cue", "loop", "role", "useLore"],
    requiredFields: ["prompt"],
    requiresProductNow: false,
    summary: "One sound effect, ambience loop, or instrumental music bed.",
  },
  {
    assetClass: "battle-background",
    medium: "2d",
    optionalFields: ["generationId"],
    requiredFields: ["prompt"],
    requiresProductNow: false,
    summary: "One painted battle room backdrop.",
  },
  {
    assetClass: "card-character",
    medium: "2d",
    optionalFields: ["generationId"],
    requiredFields: ["prompt"],
    requiresProductNow: false,
    summary: "Four-level character portrait set.",
  },
  {
    assetClass: "character-animation",
    medium: "2d",
    notes:
      "sourceImageDataUrl must be a base64 data:image/... URL of a character drawing. provider: gemini | open-ai (default gemini). Keeps the exact drawing as frame 0 and outputs portrait plus idle, walk, dodge, and hit transparent PNG strips.",
    optionalFields: ["generationId", "title", "prompt", "provider"],
    requiredFields: ["sourceImageDataUrl"],
    requiresProductNow: false,
    summary:
      "Generates 7 style-matched poses from one drawing and assembles normalized portrait + idle/walk/dodge/hit animation strips.",
  },
  {
    assetClass: "cutout-cleanup",
    medium: "2d",
    notes:
      "sourceImageDataUrl must be a base64 data:image/... URL of a PNG, JPEG, or WebP image or horizontal sprite strip. preset: white-body-character | single-body-character | prop-or-halo (default white-body-character). Pass frameWidth to clean each strip frame independently. Deterministic sharp post-processing with zero AI calls.",
    optionalFields: [
      "generationId",
      "title",
      "prompt",
      "preset",
      "frameWidth",
      "defringePasses",
      "preserveSparkles",
      "stripExteriorWhite",
    ],
    requiredFields: ["sourceImageDataUrl"],
    requiresProductNow: false,
    summary:
      "Removes enclosed trapped white background pockets and white edge halos from character sprites, props, halos, or sprite strips.",
  },
  {
    assetClass: "enemy",
    medium: "2d",
    optionalFields: ["generationId"],
    requiredFields: ["prompt"],
    requiresProductNow: false,
    summary: "One enemy portrait facing the player plus attack/defend cycle.",
  },
  {
    assetClass: "frame-inbetween",
    medium: "2d",
    notes:
      "startFrameDataUrl and endFrameDataUrl must be base64 data:image/... URLs. inbetweenCount: 1–6 (default 3). fps: 1–30 (default 8). provider: gemini | open-ai (default gemini).",
    optionalFields: [
      "generationId",
      "inbetweenCount",
      "fps",
      "loop",
      "provider",
    ],
    requiredFields: ["startFrameDataUrl", "endFrameDataUrl", "prompt"],
    requiresProductNow: false,
    summary:
      "Generates intermediate frames between two keyframes and normalizes all frames onto one transparent horizontal PNG strip.",
  },
  {
    assetClass: "image-variation",
    medium: "2d",
    notes:
      "exampleImageDataUrls accepts 1–6 base64 data:image/... URLs. variationCount: 1–12 (default 4). aspectRatio: 1:1 | 3:4 | 4:3 | 9:16 | 16:9 (default 1:1). backgroundMode: transparent | opaque (default transparent). provider: gemini | open-ai (default gemini).",
    optionalFields: [
      "generationId",
      "prompt",
      "variationCount",
      "aspectRatio",
      "backgroundMode",
      "provider",
    ],
    requiredFields: ["exampleImageDataUrls"],
    requiresProductNow: false,
    summary:
      "Analyzes 1–6 example images and generates a batch of distinct, style-matched variations of the same subject.",
  },
  {
    assetClass: "npc-character",
    medium: "2d",
    notes:
      "sourceImageDataUrl must be a base64 data:image/... URL of a shoulders-up NPC drawing (recommended 1024x1024 on flat white or transparent background). provider: gemini | open-ai (default gemini). Keeps the exact drawing as Frame 0 of the dialog portrait, animates blink/talk portrait strips, and generates a matching full-body animated in-world NPC sprite strip.",
    optionalFields: ["generationId", "title", "prompt", "provider"],
    requiredFields: ["sourceImageDataUrl"],
    requiresProductNow: false,
    summary:
      "Converts one shoulders-up NPC drawing into animated dialog portrait strips (idle + speaking) plus a matching full-body animated in-world NPC sprite.",
  },
  {
    assetClass: "playable-card",
    medium: "2d",
    notes: "Requires a connected ProductNow OAuth session for canon lore.",
    optionalFields: ["generationId"],
    requiredFields: ["prompt"],
    requiresProductNow: true,
    summary: "One lore-backed playable card.",
  },
  {
    assetClass: "sprite-sheet",
    medium: "2d",
    optionalFields: ["generationId"],
    requiredFields: ["prompt"],
    requiresProductNow: false,
    summary: "Pixel-art anchor plus normalized idle/attack/defend/hurt strips.",
  },
  {
    assetClass: "static-image",
    medium: "2d",
    notes:
      "referenceImageDataUrls accepts 1-6 optional base64 data:image/... drawings/sketches to flesh out into a production game asset.",
    optionalFields: ["generationId", "referenceImageDataUrls"],
    requiredFields: ["prompt"],
    requiresProductNow: false,
    summary: "One reusable icon, cutout, texture, illustration, or backdrop.",
  },
  {
    assetClass: "three-d-character",
    medium: "3d",
    notes:
      "provider: demo | design | meshy. meshy spends credits and requires explicit choice.",
    optionalFields: ["generationId", "provider", "useLore", "design"],
    requiredFields: ["prompt"],
    requiresProductNow: false,
    summary:
      "Rigged 3D character GLB with idle, walk, attack, hit, and death clips.",
  },
  {
    assetClass: "three-d-environment",
    medium: "3d",
    notes:
      "provider: demo | design | meshy. meshy spends credits and requires explicit choice.",
    optionalFields: ["generationId", "provider", "useLore", "design"],
    requiredFields: ["prompt"],
    requiresProductNow: false,
    summary: "3D arena or environment GLB.",
  },
  {
    assetClass: "three-d-prop",
    medium: "3d",
    notes:
      "provider: demo | design | meshy. meshy spends credits and requires explicit choice.",
    optionalFields: ["generationId", "provider", "useLore", "design"],
    requiredFields: ["prompt"],
    requiresProductNow: false,
    summary: "3D prop or structure GLB.",
  },
  {
    assetClass: "weapon-attack",
    medium: "2d",
    notes:
      "sourceImageDataUrl must be a base64 data:image/... URL of a weapon icon drawing. weaponStyle: thrust | slash | strike | ranged | beam (default thrust). provider: gemini | open-ai (default gemini). Keeps the exact drawing untouched as icon and outputs horizontal held, active attack, isolated VFX/projectile, and 3-frame attack strip.",
    optionalFields: [
      "generationId",
      "title",
      "prompt",
      "weaponStyle",
      "provider",
    ],
    requiredFields: ["sourceImageDataUrl"],
    requiresProductNow: false,
    summary:
      "Converts one static weapon drawing into active in-game attack art (icon, held sprite, attack pose, isolated VFX, and 3-frame attack strip).",
  },
] as const;

/** Poll response for one retained generation job. */
export interface AgentAssetGenerationStatus {
  assetClass: string;
  attemptsMade: number;
  createdAt: string;
  error?: string;
  finishedAt?: string;
  jobId: string;
  result?: unknown;
  startedAt?: string;
  status: AgentAssetGenerationState;
}
