import type { ServiceDefinition } from "../../genericTypes/service";
import {
  ASSET_CLASS_ENDPOINTS,
  type AssetClassServiceApi,
} from "./assetClassService";

/** Image providers supported for keyframe in-betweening. */
export const FRAME_INBETWEEN_PROVIDERS = ["gemini", "open-ai"] as const;

/** Image provider chosen for keyframe in-betweening. */
export type FrameInbetweenProvider = (typeof FRAME_INBETWEEN_PROVIDERS)[number];

/** Minimum and maximum intermediate frames generated between two keyframes. */
export const FRAME_INBETWEEN_COUNT_BOUNDS = {
  default: 3,
  max: 6,
  min: 1,
} as const;

/** Request payload for generating intermediate frames between two keyframes. */
export interface FrameInbetweenGeneratePayload {
  /** Base64 data URL (`data:image/png;base64,...`) of the ending keyframe. */
  endFrameDataUrl: string;
  /** Playback rate for the preview strip (default 8). */
  fps?: number;
  /** Client-supplied UUID v4 used for idempotency and distributed cancellation. */
  generationId: string;
  /** Number of intermediate frames to generate between start and end (1–6, default 3). */
  inbetweenCount?: number;
  /** Whether the animation loops back to the start frame (default false). */
  loop?: boolean;
  /** Motion and action notes describing how the subject moves from start to end. */
  prompt: string;
  /** Image model provider (`gemini` uses Nano Banana 3; `open-ai` uses GPT-Image-2.6). */
  provider?: FrameInbetweenProvider;
  /** Base64 data URL (`data:image/png;base64,...`) of the starting keyframe. */
  startFrameDataUrl: string;
}

/** Stored keyframe-interpolated animation strip and normalized frames. */
export interface FrameInbetweenAsset {
  createdAt: string;
  /** Absolute URL of the normalized ending keyframe PNG. */
  endFrameUrl: string;
  /** Playback rate for the strip. */
  fps: number;
  /** Total frames in the strip (`inbetweenCount + 2`). */
  frameCount: number;
  /** Height of every normalized frame, in pixels. */
  frameHeight: number;
  /** Absolute URLs of each normalized frame PNG, in playback order. */
  frameUrls: string[];
  /** Width of every normalized frame, in pixels. */
  frameWidth: number;
  /** Stable folder id under `/static/frame-inbetweens`. */
  id: string;
  /** Number of AI-generated intermediate frames. */
  inbetweenCount: number;
  /** Whether the strip loops. */
  loop: boolean;
  /** Motion prompt from the user. */
  prompt: string;
  /** Absolute URL of the normalized starting keyframe PNG. */
  startFrameUrl: string;
  /** Absolute URL of the normalized horizontal transparent PNG strip. */
  stripUrl: string;
  /** Short display title for the motion. */
  title: string;
}

export interface ListFrameInbetweensResponse {
  /** Newest first. */
  frameInbetweens: FrameInbetweenAsset[];
}

/**
 * Frame in-betweening: takes a start keyframe, an end keyframe, and a motion
 * prompt, generates matching intermediate frames, and normalizes all frames
 * onto one transparent horizontal PNG strip.
 */
export type FrameInbetweenServiceApi = AssetClassServiceApi<
  FrameInbetweenAsset,
  ListFrameInbetweensResponse,
  FrameInbetweenGeneratePayload
>;

export const FrameInbetweenServiceDefinition: ServiceDefinition<FrameInbetweenServiceApi> =
  {
    controller: "frame-inbetweens",
    endpoints: ASSET_CLASS_ENDPOINTS,
  };
