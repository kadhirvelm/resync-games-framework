import type {
  AssetRenditionPurpose,
  AssetRenditionRecord,
  RenditionCropRect,
  RenditionPadding,
  RenditionProvenance,
  RenditionRemovePaperBgSettings,
  RenditionSliceGrid,
  RenditionTransformSettings,
  SourceAssetAccessScope,
  SourceAssetMimeType,
  SourceAssetOrigin,
  SourceAssetRecord,
} from "../services/sourceAssets";
import type { PowerRecipe, WanderersPoint } from "./types";

export {
  ASSET_RENDITION_PURPOSES,
  SOURCE_ASSET_ACCESS_SCOPES,
  SOURCE_ASSET_MIME_TYPES,
  SOURCE_ASSET_ORIGINS,
} from "../services/sourceAssets";

export type {
  AssetRenditionPurpose,
  AssetRenditionRecord,
  RenditionCropRect,
  RenditionPadding,
  RenditionProvenance,
  RenditionRemovePaperBgSettings,
  RenditionSliceGrid,
  RenditionTransformSettings,
  SourceAssetAccessScope,
  SourceAssetMimeType,
  SourceAssetOrigin,
  SourceAssetRecord,
};

/** Current schema version for Wanderers content definitions, visual sets, placements, and manifests. */
export const WANDERERS_CONTENT_SCHEMA_VERSION = 1 as const;

/** Current runtime compatibility version required by consumers loading Wanderers content. */
export const WANDERERS_CONTENT_COMPATIBILITY_VERSION = 1 as const;

/** Maximum object/array nesting depth accepted by content validators. */
export const WANDERERS_CONTENT_MAX_DEPTH = 16 as const;

/** Minimum allowed animation frame duration in milliseconds. */
export const WANDERERS_MIN_FRAME_DURATION_MS = 16 as const;

/**
 * Axis, unit, and timing conventions for all Wanderers drawing-to-playable content:
 * - World units equal grid tiles (`WanderersPoint` uses `+X` right, `+Y` up in world space).
 * - Normalized image pivot coordinates span `[0, 1]` on both axes, where `(0, 0)` is top-left
 *   and `(0.5, 1.0)` is bottom-center (feet).
 * - Source art facing is `"right" | "left" | "omni"`, paired with `allowMirrorX: boolean` to
 *   indicate whether horizontal flipping is permitted when rendering opposite facing.
 * - Visual animation frame durations are measured in milliseconds (`durationMs >= 16`).
 * - Gameplay durations, cooldowns, and tick intervals are measured in seconds.
 */
export const VISUAL_FACINGS = ["right", "left", "omni"] as const;

/** Intrinsic horizontal orientation of authored source artwork. */
export type VisualFacing = (typeof VISUAL_FACINGS)[number];

/** Named attachment sockets available inside a visual slot binding. */
export const VISUAL_SOCKET_NAMES = [
  "feet",
  "hand",
  "muzzle",
  "impact",
  "head",
  "center",
] as const;

/** Named attachment point on a visual frame (normalized coordinates). */
export type VisualSocketName = (typeof VISUAL_SOCKET_NAMES)[number];

/** Ordered rendering layers for Wanderers content visuals. */
export const VISUAL_DRAW_LAYERS = [
  "terrain-bg",
  "terrain-fg",
  "ground-vfx",
  "actor",
  "projectile",
  "overlay-vfx",
  "hud-icon",
] as const;

/** Draw layer identifier controlling scene z-ordering. */
export type VisualDrawLayer = (typeof VISUAL_DRAW_LAYERS)[number];

/** Normalized pivot or socket point in `[0, 1]` texture space (`(0,0)` top-left, `(0.5,1.0)` feet). */
export interface VisualNormalizedPoint {
  x: number;
  y: number;
}

/** Source pixel rectangle and playback duration for one visual animation frame. */
export interface VisualFrameRect {
  /** Frame playback duration in milliseconds (`>= 16`). */
  durationMs: number;
  height: number;
  width: number;
  x: number;
  y: number;
}

/** Supported event cue categories triggered on an animation frame. */
export const VISUAL_EVENT_CUE_KINDS = [
  "sfx",
  "vfx",
  "socket-spawn",
  "camera-shake",
  "custom",
] as const;

/** Category discriminant for a `VisualEventCue`. */
export type VisualEventCueKind = (typeof VISUAL_EVENT_CUE_KINDS)[number];

/** Frame-synchronized presentation cue attached to a visual slot binding. */
export interface VisualEventCue {
  frameIndex: number;
  id: string;
  kind: VisualEventCueKind;
  socket?: VisualSocketName;
  tag?: string;
}

/** Binding linking one logical visual slot to a rendition, framing, pivot, sockets, and cues. */
export interface VisualSlotBinding {
  allowMirrorX: boolean;
  clipName?: string;
  eventCues?: VisualEventCue[];
  facing: VisualFacing;
  frames: VisualFrameRect[];
  layer: VisualDrawLayer;
  loop: boolean;
  opacity?: number;
  pivot: VisualNormalizedPoint;
  renditionId: string;
  scale?: number;
  slotId: string;
  sockets?: Partial<Record<VisualSocketName, VisualNormalizedPoint>>;
}

/** Complete renderer-neutral visual definition referenced by a content definition. */
export interface VisualSetDefinition {
  allowMirrorX: boolean;
  compatibilityVersion: number;
  defaultFacing: VisualFacing;
  fallbackIconRenditionId?: string;
  id: string;
  name: string;
  notes?: string;
  schemaVersion: number;
  slots: VisualSlotBinding[];
  tags?: string[];
}

/** Supported playable and non-playable content roles in The Wanderers pipeline. */
export const CONTENT_ROLE_KINDS = [
  "ability",
  "passive",
  "player-skin",
  "evolution",
  "item",
  "companion",
  "enemy",
  "boss",
  "terrain-layer",
  "prop",
  "standalone-media",
] as const;

/** Role discriminant determining which mechanics payload schema applies. */
export type ContentRoleKind = (typeof CONTENT_ROLE_KINDS)[number];

/** Lifecycle states for an authored content definition revision. */
export const CONTENT_LIFECYCLE_STATUSES = [
  "draft",
  "validated",
  "approved",
  "published",
  "archived",
] as const;

/** Lifecycle status of a `ContentDefinitionRecord`. */
export type ContentLifecycleStatus =
  (typeof CONTENT_LIFECYCLE_STATUSES)[number];

/** Policy governing what happens when a boss encounter is defeated. */
export const BOSS_VICTORY_POLICIES = [
  "encounter-reward",
  "region-victory",
] as const;

/** Victory behavior after defeating a boss encounter. */
export type BossVictoryPolicy = (typeof BOSS_VICTORY_POLICIES)[number];

/** One health-gated phase configuration inside a boss encounter. */
export interface BossPhaseSpec {
  abilityIds: string[];
  hpThresholdRatio: number;
  name: string;
  phaseIndex: number;
  visualSlotOverride?: string;
}

/** Mechanics payload for an active ability (new or visual reskin of an existing ability). */
export interface AbilityMechanicsPayload {
  cooldownSeconds: number;
  displayTags: string[];
  manaCost: number;
  mode: "new" | "reskin";
  recipe: PowerRecipe;
  role: "ability";
  targetId?: string;
}

/** Mechanics payload for a passive trait or aura. */
export interface PassiveMechanicsPayload {
  displayTags: string[];
  mode: "new" | "reskin";
  recipe: PowerRecipe;
  role: "passive";
  targetId?: string;
}

/** Visual-only player character skin override. */
export interface PlayerSkinMechanicsPayload {
  accentColor?: string;
  displayTags: string[];
  role: "player-skin";
  skinOnly: true;
  targetCharacterId?: string;
}

/** Mechanics payload for an evolution upgrading a base ability or character. */
export interface EvolutionMechanicsPayload {
  displayTags: string[];
  recipe?: PowerRecipe;
  role: "evolution";
  statMultipliers?: Record<string, number>;
  targetId: string;
  tier: number;
  unlockRequirement?: string;
}

/** Mechanics payload for a collectible, relic, equipment piece, or quest item. */
export interface ItemMechanicsPayload {
  displayTags: string[];
  itemKind: "consumable" | "relic" | "equipment" | "quest";
  maxStacks: number;
  rarity: "common" | "uncommon" | "rare" | "epic" | "legendary";
  recipe?: PowerRecipe;
  role: "item";
  statBonuses?: Record<string, number>;
}

/** Mechanics payload for an allied companion entity. */
export interface CompanionMechanicsPayload {
  attackRangeTiles: number;
  displayTags: string[];
  followDistanceTiles?: number;
  maxHealth: number;
  moveSpeedTilesPerSec: number;
  recipe?: PowerRecipe;
  role: "companion";
}

/** Mechanics payload for a standard or alpha enemy archetype. */
export interface EnemyMechanicsPayload {
  abilityIds?: string[];
  aggroRadiusTiles: number;
  archetypeId: string;
  attackRangeTiles: number;
  baseDamage: number;
  displayTags: string[];
  isAlpha?: boolean;
  maxHealth: number;
  moveSpeedTilesPerSec: number;
  rewardXp?: number;
  role: "enemy";
}

/** Mechanics payload for a multi-phase boss encounter decoupled from any single boss ID. */
export interface BossMechanicsPayload {
  arenaCenter: WanderersPoint;
  arenaRadius: number;
  displayTags: string[];
  encounterId: string;
  maxHealth: number;
  moveSpeedTilesPerSec: number;
  phases: BossPhaseSpec[];
  rewardId?: string;
  role: "boss";
  triggerRadius: number;
  victoryPolicy: BossVictoryPolicy;
}

/** Mechanics payload for decorative or collidable terrain layers. */
export interface TerrainLayerMechanicsPayload {
  displayTags?: string[];
  /** Defaults to `false` when authoring purely decorative terrain. */
  hasCollision: boolean;
  layer: "terrain-bg" | "terrain-fg";
  parallaxFactor?: number;
  repeatX?: boolean;
  repeatY?: boolean;
  role: "terrain-layer";
  tileHeight: number;
  tileWidth: number;
}

/** Mechanics payload for world props with optional collision, destruction, or interaction. */
export interface PropMechanicsPayload {
  collisionRadiusTiles?: number;
  destructible?: boolean;
  displayTags?: string[];
  hasCollision: boolean;
  interactable?: boolean;
  interactionTag?: string;
  maxHealth?: number;
  role: "prop";
}

/** Mechanics payload for non-combat standalone media (cutscenes, cards, stamps, UI art). */
export interface StandaloneMediaMechanicsPayload {
  altText: string;
  caption?: string;
  displayTags?: string[];
  role: "standalone-media";
  usage:
    | "cutscene"
    | "hud"
    | "loading-screen"
    | "lore-card"
    | "stamp"
    | "other";
}

/** Discriminated union covering all supported Wanderers content mechanics payloads. */
export type ContentMechanicsPayload =
  | AbilityMechanicsPayload
  | PassiveMechanicsPayload
  | PlayerSkinMechanicsPayload
  | EvolutionMechanicsPayload
  | ItemMechanicsPayload
  | CompanionMechanicsPayload
  | EnemyMechanicsPayload
  | BossMechanicsPayload
  | TerrainLayerMechanicsPayload
  | PropMechanicsPayload
  | StandaloneMediaMechanicsPayload;

/** Versioned authored record binding metadata, visuals, and role mechanics. */
export interface ContentDefinitionRecord {
  approvedBy?: string;
  compatibilityVersion: number;
  createdAt: string;
  createdBy?: string;
  description: string;
  id: string;
  mechanics: ContentMechanicsPayload;
  name: string;
  revision: number;
  role: ContentRoleKind;
  schemaVersion: number;
  slug: string;
  sourceAssetIds: string[];
  status: ContentLifecycleStatus;
  tags: string[];
  updatedAt: string;
  visualSet: VisualSetDefinition;
}

/** World placement record anchoring a specific content definition revision in a region. */
export interface ContentPlacementRecord {
  compatibilityVersion: number;
  contentId: string;
  contentRevision: number;
  createdAt: string;
  enabled: boolean;
  id: string;
  layerOverride?: VisualDrawLayer;
  maxCount?: number;
  /** World coordinates in grid tiles. */
  position: WanderersPoint;
  regionId: string;
  revision: number;
  rotationDeg?: number;
  scale?: number;
  schemaVersion: number;
  spawnWeight?: number;
  tags?: string[];
  updatedAt: string;
}

/** Self-contained immutable snapshot published for runtime consumption and rollback. */
export interface ContentReleaseManifest {
  checksum?: string;
  compatibilityVersion: number;
  definitions: ContentDefinitionRecord[];
  label: string;
  notes?: string;
  placements: ContentPlacementRecord[];
  previousReleaseId?: string | null;
  publishedAt: string;
  publishedBy?: string;
  releaseId: string;
  releaseVersion: number;
  renditions: AssetRenditionRecord[];
  schemaVersion: number;
  sourceAssets: SourceAssetRecord[];
}

/** Canonical machine-readable error codes returned by content validators. */
export const CONTENT_ERROR_CODES = [
  "UNSUPPORTED_SCHEMA_VERSION",
  "UNSUPPORTED_COMPATIBILITY_VERSION",
  "INVALID_TYPE",
  "MISSING_REQUIRED_FIELD",
  "NON_FINITE_NUMBER",
  "OUT_OF_RANGE",
  "INVALID_MIME_TYPE",
  "PATH_TRAVERSAL",
  "BASE64_DATA_URL_FORBIDDEN",
  "FORBIDDEN_PAYLOAD",
  "EXCESSIVE_NESTING",
  "CIRCULAR_REFERENCE",
  "INVALID_ROLE_PAYLOAD",
  "DANGLING_REFERENCE",
  "DUPLICATE_ID",
  "REVISION_CONFLICT",
  "INVALID_STATUS_TRANSITION",
  "INVALID_FRAME_DURATION",
  "INVALID_PIVOT",
  "INVALID_SOCKET",
] as const;

/** Error code discriminant for a `ContentValidationIssue`. */
export type ContentErrorCode = (typeof CONTENT_ERROR_CODES)[number];

/** One structured validation issue pointing to the offending JSON path. */
export interface ContentValidationIssue {
  code: ContentErrorCode;
  message: string;
  path: string;
  severity: "error" | "warning";
}

/** Aggregated result returned by all pure content validation functions. */
export interface ContentValidationResult {
  issues: ContentValidationIssue[];
  valid: boolean;
}
