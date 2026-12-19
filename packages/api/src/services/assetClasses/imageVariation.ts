import type { ServiceDefinition } from "../../genericTypes/service";
import {
  ASSET_CLASS_ENDPOINTS,
  type AssetClassServiceApi,
} from "./assetClassService";

/** Image providers supported for generating variations from drawn examples. */
export const IMAGE_VARIATION_PROVIDERS = ["gemini", "open-ai"] as const;

/** Image provider chosen for image variation generation. */
export type ImageVariationProvider = (typeof IMAGE_VARIATION_PROVIDERS)[number];

/** Aspect ratios supported for generated variation images. */
export const IMAGE_VARIATION_ASPECT_RATIOS = [
  "1:1",
  "3:4",
  "4:3",
  "9:16",
  "16:9",
] as const;

/** Aspect ratio selected for each generated variation. */
export type ImageVariationAspectRatio =
  (typeof IMAGE_VARIATION_ASPECT_RATIOS)[number];

/** Background output modes supported for generated variations. */
export const IMAGE_VARIATION_BACKGROUND_MODES = [
  "transparent",
  "opaque",
] as const;

/** Whether generated variations should be keyed onto transparency or kept opaque. */
export type ImageVariationBackgroundMode =
  (typeof IMAGE_VARIATION_BACKGROUND_MODES)[number];

/** Minimum, maximum, and default number of variations generated per run. */
export const IMAGE_VARIATION_COUNT_BOUNDS = {
  default: 4,
  max: 12,
  min: 1,
} as const;

/** Minimum and maximum example images accepted per run. */
export const IMAGE_VARIATION_EXAMPLE_BOUNDS = {
  max: 6,
  min: 1,
} as const;

/** Request payload for generating multiple image variations from example images. */
export interface ImageVariationGeneratePayload {
  /** Aspect ratio for every generated variation (default `"1:1"`). */
  aspectRatio?: ImageVariationAspectRatio;
  /** Output background mode (`"transparent"` keys out white; default `"transparent"`). */
  backgroundMode?: ImageVariationBackgroundMode;
  /** Base64 data URLs (`data:image/...;base64,...`) of 1–6 drawn or uploaded examples. */
  exampleImageDataUrls: string[];
  /** Client-supplied UUID v4 used for idempotency and distributed cancellation. */
  generationId: string;
  /** Optional guidance describing what to keep constant or vary across the set. */
  prompt?: string;
  /** Image model provider (`gemini` uses Nano Banana 3; `open-ai` uses GPT-Image-2.6). */
  provider?: ImageVariationProvider;
  /** Number of distinct variations to generate (1–12, default 4). */
  variationCount?: number;
}

/** One generated variation image inside an {@link ImageVariationAsset} set. */
export interface ImageVariationItem {
  /** Planner description explaining how this variation differs from the others. */
  description: string;
  /** Stable identifier inside the set (e.g. `variation-01`). */
  id: string;
  /** Short descriptive label for this variation. */
  name: string;
  /** Absolute URL of the generated PNG. */
  url: string;
}

/** Stored set of image variations generated from one or more example images. */
export interface ImageVariationAsset {
  /** Aspect ratio used for the generated variations. */
  aspectRatio: ImageVariationAspectRatio;
  /** Whether variation PNGs were keyed to transparent alpha or left opaque. */
  backgroundMode: ImageVariationBackgroundMode;
  /** ISO creation timestamp. */
  createdAt: string;
  /** Number of input example images saved with this set. */
  exampleCount: number;
  /** Absolute URLs of the normalized input example PNGs. */
  exampleUrls: string[];
  /** Stable folder id under `/static/image-variations`. */
  id: string;
  /** Optional guidance supplied by the user or default prompt used. */
  prompt: string;
  /** Image provider that painted the variations. */
  provider: ImageVariationProvider;
  /** Art style lock extracted from the example images. */
  styleNotes: string;
  /** Short display title for the set. */
  title: string;
  /** Number of generated variations in this set. */
  variationCount: number;
  /** Generated variation images, in planner order. */
  variations: ImageVariationItem[];
}

/** Response returned when listing stored image-variation sets. */
export interface ListImageVariationsResponse {
  /** Newest first. */
  imageVariations: ImageVariationAsset[];
}

/**
 * Image variations: accepts 1–6 drawn or uploaded example images of a subject,
 * locks their shared visual identity and style, and generates a batch of
 * distinct variations of the same thing.
 */
export type ImageVariationServiceApi = AssetClassServiceApi<
  ImageVariationAsset,
  ListImageVariationsResponse,
  ImageVariationGeneratePayload
>;

export const ImageVariationServiceDefinition: ServiceDefinition<ImageVariationServiceApi> =
  {
    controller: "image-variations",
    endpoints: ASSET_CLASS_ENDPOINTS,
  };
