import type {
  ArtistToolsPanelProps,
  PowerDeliveryKind,
  PowerSourceKind,
} from "../../logic/powerLab/types";

/** Hard maximum pixel width or height allowed for sprite sheet exports. */
export const MAX_SPRITE_SHEET_DIMENSION = 4096;

/** Minimum allowed preview zoom factor. */
export const MIN_ARTIST_ZOOM = 0.5;

/** Maximum allowed preview zoom factor. */
export const MAX_ARTIST_ZOOM = 3;

/** Default logical preview canvas dimensions in CSS pixels. */
export const STUDY_CANVAS_WIDTH = 480;
export const STUDY_CANVAS_HEIGHT = 300;
export const STUDY_PIXEL_RATIO = 2;

/** Granular render layers available for artist inspection and stage isolation. */
export type ArtistRenderLayerKey =
  | "actors"
  | "cast"
  | "charge"
  | "debug"
  | "dissipation"
  | "hit"
  | "status"
  | "trail"
  | "travel";

/** Display descriptor for one artist render layer toggle. */
export interface ArtistRenderLayerDescriptor {
  description: string;
  key: ArtistRenderLayerKey;
  label: string;
}

/** Ordered catalog of all granular render layers exposed by Artist Tools. */
export const ARTIST_RENDER_LAYERS: readonly ArtistRenderLayerDescriptor[] = [
  {
    description: "Player, enemies, companions, pedestals, and death bursts.",
    key: "actors",
    label: "Actors",
  },
  {
    description: "Hold-to-charge rings and pre-release buildup cues.",
    key: "charge",
    label: "Charge",
  },
  {
    description: "Muzzle flashes, slash origins, aura cast rings, and beams.",
    key: "cast",
    label: "Cast",
  },
  {
    description: "In-flight projectiles, orbiting guards, and enemy darts.",
    key: "travel",
    label: "Travel",
  },
  {
    description: "Motion trails, afterimages, and trail segments.",
    key: "trail",
    label: "Trail",
  },
  {
    description: "Impact flashes, conduct arcs, reaction pops, and bounces.",
    key: "hit",
    label: "Hit",
  },
  {
    description: "Persistent auras, ground hazards, and status badges.",
    key: "status",
    label: "Status",
  },
  {
    description: "Fade-out rings, aftershocks, and dying enemy poofs.",
    key: "dissipation",
    label: "Dissipation",
  },
  {
    description: "Debug overlay cues (never baked into transparent exports).",
    key: "debug",
    label: "Debug",
  },
];

/** Visibility map controlling each individual artist render layer. */
export type ArtistLayerVisibility = Record<ArtistRenderLayerKey, boolean>;

/** Default layer visibility: all art stages on, debug overlay off. */
export const DEFAULT_ARTIST_LAYER_VISIBILITY: ArtistLayerVisibility = {
  actors: true,
  cast: true,
  charge: true,
  debug: false,
  dissipation: true,
  hit: true,
  status: true,
  trail: true,
  travel: true,
};

/** Camera zoom and world-space pan state for the artist preview viewport. */
export interface ArtistViewportState {
  panX: number;
  panY: number;
  zoom: number;
}

/** Default unzoomed, centered artist viewport. */
export const DEFAULT_ARTIST_VIEWPORT: ArtistViewportState = {
  panX: 0,
  panY: 0,
  zoom: 1,
};

/** Onion-skinning ghost frame configuration. */
export interface OnionSkinConfig {
  enabled: boolean;
  nextFrames: number;
  opacity: number;
  prevFrames: number;
}

/** Default disabled onion skin configuration. */
export const DEFAULT_ONION_SKIN_CONFIG: OnionSkinConfig = {
  enabled: false,
  nextFrames: 1,
  opacity: 0.28,
  prevFrames: 1,
};

/** Non-exported viewport guide overlays (ruler & contact/pivot markers). */
export interface ArtistGuidesConfig {
  showContactMarkers: boolean;
  showScaleRuler: boolean;
}

/** Default guide overlay state. */
export const DEFAULT_ARTIST_GUIDES: ArtistGuidesConfig = {
  showContactMarkers: false,
  showScaleRuler: false,
};

/** Animation playback classification for generated asset checklists. */
export type ArtistChecklistPlaybackMode = "loop" | "one-shot";

/** Normalized anchor/pivot coordinates in `[0, 1]` relative to frame bounds. */
export interface ArtistAnchorPoint {
  label: string;
  x: number;
  y: number;
}

/** Pixel width/height pair used in checklists and sprite sheet metadata. */
export interface PixelBounds {
  height: number;
  width: number;
}

/** One deliverable item listed in the automated asset checklist. */
export interface ArtistAssetChecklistItem {
  anchor: ArtistAnchorPoint;
  id: string;
  kind: "icon" | "stage";
  label: string;
  notes: string;
  playbackMode: ArtistChecklistPlaybackMode;
  stage: ArtistRenderLayerKey | "icon" | "idle";
  suggestedBounds: PixelBounds;
}

/** Full recipe-derived asset checklist for hand-drawn art production. */
export interface ArtistAssetChecklist {
  anchor: ArtistAnchorPoint;
  delivery: PowerDeliveryKind;
  iconBounds: PixelBounds;
  items: ArtistAssetChecklistItem[];
  primaryPlaybackMode: ArtistChecklistPlaybackMode;
  recipeId: string;
  recipeName: string;
  requiredStages: string[];
  source: PowerSourceKind;
  suggestedFrameBounds: PixelBounds;
}

/** Input configuration for `buildSpriteSheetLayout`. */
export interface SpriteSheetLayoutInput {
  clampToFit?: boolean;
  columns?: number;
  frameCount: number;
  frameHeight: number;
  frameWidth: number;
  maxDimension?: number;
  padding?: number;
}

/** Placement rectangle for a single frame inside a packed sprite sheet. */
export interface SpriteSheetFramePlacement {
  column: number;
  frameIndex: number;
  height: number;
  row: number;
  width: number;
  x: number;
  y: number;
}

/** Result returned by `buildSpriteSheetLayout`. */
export interface SpriteSheetLayoutResult {
  clamped: boolean;
  columns: number;
  frameHeight: number;
  frameWidth: number;
  maxDimension: number;
  ok: boolean;
  omittedFrameCount: number;
  padding: number;
  placements: SpriteSheetFramePlacement[];
  reason?: string;
  rows: number;
  sheetHeight: number;
  sheetWidth: number;
}

/** Per-frame entry emitted in exported transparent sprite sheet JSON metadata. */
export interface SpriteSheetFrameMetadata {
  durationMs: number;
  frameIndex: number;
  h: number;
  pivot: { x: number; y: number };
  sourceFrameIndex: number;
  tSeconds: number;
  w: number;
  x: number;
  y: number;
}

/** Full JSON-safe metadata exported alongside a transparent sprite sheet PNG. */
export interface SpriteSheetMetadata {
  clamped: boolean;
  columns: number;
  excludesBackdrop: true;
  excludesHudAndGrid: true;
  fps: number;
  frameDurationMs: number;
  frameSize: PixelBounds;
  frames: SpriteSheetFrameMetadata[];
  omittedFrameCount: number;
  padding: number;
  pivot: ArtistAnchorPoint;
  recipeId: string;
  recipeName: string;
  rows: number;
  schemaVersion: 1;
  sheetSize: PixelBounds;
  transparent: true;
}

/** Request options for `exportTransparentSpriteSheetMetadata`. */
export interface SpriteSheetMetadataExportInput {
  clampToFit?: boolean;
  columns?: number;
  fps: number;
  frameHeight: number;
  frameIndices: readonly number[];
  frameWidth: number;
  maxDimension?: number;
  padding?: number;
  pivot?: ArtistAnchorPoint;
  recipeId: string;
  recipeName: string;
}

/** Result returned by `exportTransparentSpriteSheetMetadata`. */
export interface SpriteSheetMetadataExportResult {
  json: string | null;
  layout: SpriteSheetLayoutResult;
  metadata: SpriteSheetMetadata | null;
  ok: boolean;
  reason?: string;
}

/**
 * Props accepted by `ArtistToolsPanel`.
 * Strictly satisfies the frozen coordinator contract (`ArtistToolsPanelProps`)
 * while allowing optional controlled hooks when hosted inside `PowerStudy`.
 */
export interface ArtistToolsPanelExtendedProps extends ArtistToolsPanelProps {
  dark?: boolean;
  guides?: ArtistGuidesConfig;
  layers?: ArtistLayerVisibility;
  onDarkChange?: (dark: boolean) => void;
  onExportFrame?: () => void;
  onExportSpriteSheet?: (selectedFrameIndices: readonly number[]) => void;
  onGuidesChange?: (next: ArtistGuidesConfig) => void;
  onLayersChange?: (next: ArtistLayerVisibility) => void;
  onOnionSkinChange?: (next: OnionSkinConfig) => void;
  onResetViewport?: () => void;
  onSelectedFramesChange?: (indices: number[]) => void;
  onSoloChange?: (solo: boolean) => void;
  onViewportChange?: (next: ArtistViewportState) => void;
  onionSkin?: OnionSkinConfig;
  selectedFrames?: readonly number[];
  solo?: boolean;
  spriteSheetExportError?: string | null;
  spriteSheetExportNotice?: string | null;
  viewport?: ArtistViewportState;
}
