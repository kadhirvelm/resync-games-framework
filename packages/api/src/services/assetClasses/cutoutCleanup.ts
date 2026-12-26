import type { ServiceDefinition } from "../../genericTypes/service";
import {
  ASSET_CLASS_ENDPOINTS,
  type AssetClassServiceApi,
} from "./assetClassService";

/** Preset tuning modes for enclosed white-pocket cutout cleanup. */
export const CUTOUT_CLEANUP_PRESETS = [
  "white-body-character",
  "single-body-character",
  "prop-or-halo",
] as const;

/** Preset mode selecting how aggressively enclosed white regions are protected. */
export type CutoutCleanupPreset = (typeof CUTOUT_CLEANUP_PRESETS)[number];

/** Summary metrics returned after cleaning one image or sprite strip. */
export interface CutoutCleanupStats {
  /** Number of pixels un-matted/feathered along transparent and cutout edges. */
  fringedPixels: number;
  /** Number of sprite frames processed independently (`1` for single images). */
  frameCount: number;
  /** Number of enclosed near-white pockets removed. */
  removedComponents: number;
  /** Total pixels cleared inside removed pockets and attached light shadows. */
  removedPixels: number;
}

/** Tuning parameters persisted alongside each cleaned cutout asset. */
export interface CutoutCleanupOptions {
  /** Number of white-unmixing edge defringe passes (0–3). */
  defringePasses: number;
  /** Optional cell width when cleaning a horizontal sprite strip frame-by-frame. */
  frameWidth?: number;
  /** Preset governing protected foreground white bodies and interior regions. */
  preset: CutoutCleanupPreset;
  /** Keep small floating glowing sparkles surrounded by open transparency. */
  preserveSparkles: boolean;
  /** Remove an opaque white exterior background via edge flood-fill first. */
  stripExteriorWhite: boolean;
}

/** Request payload for cleaning trapped white pockets and halos on an image or strip. */
export interface CutoutCleanupGeneratePayload {
  /** Number of white-unmixing edge defringe passes (0–3, default 2). */
  defringePasses?: number;
  /** Optional cell width for cleaning a horizontal sprite strip independently per frame. */
  frameWidth?: number;
  /** Client-supplied UUID v4 used for idempotency and cancellation. */
  generationId: string;
  /** Preset governing protected foreground white regions (default `white-body-character`). */
  preset?: CutoutCleanupPreset;
  /** Keep small floating sparkles/motes in open air (default true). */
  preserveSparkles?: boolean;
  /** Optional notes describing what was cleaned. */
  prompt?: string;
  /** Base64 data URL (`data:image/...;base64,...`) of the source PNG, JPEG, or WebP. */
  sourceImageDataUrl: string;
  /** Flood-fill remove an opaque exterior white background first (default false). */
  stripExteriorWhite?: boolean;
  /** Optional display name for this cleaned cutout asset. */
  title?: string;
}

/** Stored cutout cleanup result with before/after URLs and pixel metrics. */
export interface CutoutCleanupAsset {
  afterUrl: string;
  beforeUrl: string;
  createdAt: string;
  frameHeight: number;
  frameWidth: number;
  id: string;
  options: CutoutCleanupOptions;
  prompt: string;
  stats: CutoutCleanupStats;
  title: string;
}

/** Stored cutout cleanup results, newest first. */
export interface ListCutoutCleanupsResponse {
  cutoutCleanups: CutoutCleanupAsset[];
}

/**
 * Cutout cleanup: deterministically punches out enclosed white background pockets
 * (branches, halos, antlers, rings, vines, roots) and un-mattes white halos on
 * single images or horizontal sprite strips without altering white character bodies.
 */
export type CutoutCleanupServiceApi = AssetClassServiceApi<
  CutoutCleanupAsset,
  ListCutoutCleanupsResponse,
  CutoutCleanupGeneratePayload
>;

export const CutoutCleanupServiceDefinition: ServiceDefinition<CutoutCleanupServiceApi> =
  {
    controller: "cutout-cleanups",
    endpoints: ASSET_CLASS_ENDPOINTS,
  };
