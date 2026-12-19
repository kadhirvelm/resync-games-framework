import type { AssetGenerationPayload } from "./assetClassService";
import type { AudioGenerationPayload } from "./audio";
import type { FrameInbetweenGeneratePayload } from "./frameInbetween";
import type { ThreeDGenerationPayload } from "./threeD";

/** Asset classes that coding agents can submit to the durable queue. */
export const AGENT_ASSET_CLASSES = [
  "audio",
  "battle-background",
  "card-character",
  "enemy",
  "frame-inbetween",
  "playable-card",
  "sprite-sheet",
  "static-image",
  "three-d-character",
  "three-d-environment",
  "three-d-prop",
] as const;

/** One asset class accepted by the agent-facing generation API. */
export type AgentAssetClass = (typeof AGENT_ASSET_CLASSES)[number];

/** Classes whose generation input is just an id and natural-language prompt. */
export type PromptAgentAssetClass = Exclude<
  AgentAssetClass,
  "audio" | "frame-inbetween" | `three-d-${string}`
>;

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

/** A keyframe in-between generation interpolating between two PNG data URLs. */
export interface FrameInbetweenAgentAssetGenerationRequest
  extends Partial<Pick<FrameInbetweenGeneratePayload, "generationId">>,
    Omit<FrameInbetweenGeneratePayload, "generationId"> {
  assetClass: "frame-inbetween";
}

/** A 3D generation with its storage category encoded in the asset class. */
export interface ThreeDAgentAssetGenerationRequest
  extends Partial<Pick<ThreeDGenerationPayload, "generationId">>,
    Omit<ThreeDGenerationPayload, "generationId"> {
  assetClass: `three-d-${"character" | "environment" | "prop"}`;
}

/** Body accepted by `POST /agent/assets/generations`. */
export type AgentAssetGenerationRequest =
  | AudioAgentAssetGenerationRequest
  | FrameInbetweenAgentAssetGenerationRequest
  | PromptAgentAssetGenerationRequest
  | ThreeDAgentAssetGenerationRequest;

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
    optionalFields: ["generationId"],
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
