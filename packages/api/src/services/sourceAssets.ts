import type { Service, ServiceDefinition } from "../genericTypes/service";

/** Allowed MIME types for ingested source image assets. */
export const SOURCE_ASSET_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;

/** Supported MIME type for a source image asset. */
export type SourceAssetMimeType = (typeof SOURCE_ASSET_MIME_TYPES)[number];

/** Access visibility scope for a stored source asset. */
export const SOURCE_ASSET_ACCESS_SCOPES = [
  "private",
  "shared",
  "public-release",
] as const;

/** Access scope controlling who may read or bundle a source asset. */
export type SourceAssetAccessScope =
  (typeof SOURCE_ASSET_ACCESS_SCOPES)[number];

/** Provenance origin describing how a source asset entered the pipeline. */
export const SOURCE_ASSET_ORIGINS = [
  "upload",
  "scan",
  "drawing",
  "generated",
  "imported",
] as const;

/** Origin category for a source asset. */
export type SourceAssetOrigin = (typeof SOURCE_ASSET_ORIGINS)[number];

/** Intended downstream usage for a derived asset rendition. */
export const ASSET_RENDITION_PURPOSES = [
  "original-normalized",
  "cutout",
  "sheet",
  "icon",
  "thumbnail",
  "preview",
] as const;

/** Purpose tag for an `AssetRenditionRecord`. */
export type AssetRenditionPurpose = (typeof ASSET_RENDITION_PURPOSES)[number];

/** Pixel crop rectangle applied to a source asset during rendition generation. */
export interface RenditionCropRect {
  height: number;
  width: number;
  x: number;
  y: number;
}

/** Pixel padding added around a cropped or processed rendition. */
export interface RenditionPadding {
  bottom: number;
  left: number;
  right: number;
  top: number;
}

/** Paper-background removal parameters for scanned or hand-drawn art. */
export interface RenditionRemovePaperBgSettings {
  enabled: boolean;
  /** Soft edge feathering radius in pixels (`>= 0`). */
  feather: number;
  /** Luminance/similarity cutoff threshold (`0..255` or normalized `0..1`). */
  threshold: number;
}

/** Regular grid slicing specification for sprite sheets or frame strips. */
export interface RenditionSliceGrid {
  cols: number;
  rows: number;
}

/** Deterministic image transform settings used to produce a rendition. */
export interface RenditionTransformSettings {
  crop?: RenditionCropRect;
  flipX?: boolean;
  maxDimension?: number;
  padding?: RenditionPadding;
  removePaperBg?: RenditionRemovePaperBgSettings;
  sliceGrid?: RenditionSliceGrid;
}

/** Provenance metadata recording how a rendition was derived. */
export interface RenditionProvenance {
  createdAt: string;
  createdBy?: string;
  pipelineVersion: string;
  sourceAssetId: string;
  sourceSha256: string;
  toolName?: string;
}

/** Persisted metadata record for an immutable generic source image asset. */
export interface SourceAssetRecord {
  accessScope: SourceAssetAccessScope;
  byteSize: number;
  createdAt: string;
  createdBy?: string;
  height: number;
  id: string;
  metadata?: Record<string, boolean | number | string>;
  mimeType: SourceAssetMimeType;
  origin: SourceAssetOrigin;
  originalFilename: string;
  revision: number;
  sha256: string;
  /** Relative safe storage key (never a `data:` URL or traversal path). */
  storageKey: string;
  tags: string[];
  updatedAt: string;
  width: number;
}

/** Persisted metadata record for a derived rendition of a source asset. */
export interface AssetRenditionRecord {
  byteSize: number;
  createdAt: string;
  height: number;
  id: string;
  mimeType: SourceAssetMimeType;
  provenance: RenditionProvenance;
  purpose: AssetRenditionPurpose;
  /** Optional resolved public URL served under `/static/...` (never a `data:` URL). */
  publicUrl?: string;
  revision: number;
  sha256: string;
  sourceAssetId: string;
  /** Relative safe storage key (never a `data:` URL or traversal path). */
  storageKey: string;
  transforms: RenditionTransformSettings;
  width: number;
}

/** Payload for `POST /source-assets/ingest`. */
export interface IngestSourceAssetPayload {
  accessScope: SourceAssetAccessScope;
  /** Base64-encoded raw image bytes (decoded and validated on ingest; never persisted as base64). */
  contentBase64: string;
  /** Optional client-generated key for idempotent retries. */
  idempotencyKey?: string;
  metadata?: Record<string, boolean | number | string>;
  origin: SourceAssetOrigin;
  originalFilename: string;
  tags?: string[];
  /** Optional client-supplied hints; server always computes authoritative values from decoded bytes. */
  byteSize?: number;
  height?: number;
  mimeType?: SourceAssetMimeType;
  sha256?: string;
  storageKey?: string;
  width?: number;
}

/** Payload for `POST /source-assets/list`. */
export interface ListSourceAssetsPayload {
  accessScope?: SourceAssetAccessScope;
  limit?: number;
  origin?: SourceAssetOrigin;
  query?: string;
  tags?: string[];
}

/** Response for `POST /source-assets/list`. */
export interface ListSourceAssetsResponse {
  assets: SourceAssetRecord[];
  renditions: AssetRenditionRecord[];
}

/** Payload for `POST /source-assets/get`. */
export interface GetSourceAssetPayload {
  id: string;
}

/** Response for `POST /source-assets/get`. */
export interface GetSourceAssetResponse {
  asset: SourceAssetRecord;
  renditions: AssetRenditionRecord[];
}

/** Payload for `POST /source-assets/renditions/create`. */
export interface CreateAssetRenditionPayload {
  /** Optional optimistic concurrency guard matching the source asset revision. */
  expectedRevision?: number;
  /** Optional client-generated key for idempotent retries. */
  idempotencyKey?: string;
  mimeType?: SourceAssetMimeType;
  purpose: AssetRenditionPurpose;
  sourceAssetId: string;
  transforms: RenditionTransformSettings;
}

/** Payload for `POST /source-assets/delete`. */
export interface DeleteSourceAssetPayload {
  /** Optional optimistic concurrency guard matching the source asset revision. */
  expectedRevision?: number;
  id: string;
  /** Optional client-generated key for idempotent retries. */
  idempotencyKey?: string;
}

/** Response for `POST /source-assets/delete`. */
export interface DeleteSourceAssetResponse {
  deleted: boolean;
  id: string;
}

/** Generic backend HTTP service contract for ingesting source media and derived renditions. */
export interface SourceAssetServiceApi extends Service {
  /** Creates a deterministic derived rendition from an existing source asset. */
  createRendition: {
    payload: CreateAssetRenditionPayload;
    response: AssetRenditionRecord;
  };
  /** Deletes a source asset when permitted and revision matches. */
  delete: {
    payload: DeleteSourceAssetPayload;
    response: DeleteSourceAssetResponse;
  };
  /** Retrieves a single source asset and its derived renditions. */
  get: {
    payload: GetSourceAssetPayload;
    response: GetSourceAssetResponse;
  };
  /** Registers an ingested source image asset record. */
  ingest: {
    payload: IngestSourceAssetPayload;
    response: SourceAssetRecord;
  };
  /** Lists source assets and associated renditions matching optional filters. */
  list: {
    payload: ListSourceAssetsPayload;
    response: ListSourceAssetsResponse;
  };
}

/** Route definition for `SourceAssetServiceApi`. */
export const SourceAssetServiceDefinition: ServiceDefinition<SourceAssetServiceApi> =
  {
    controller: "source-assets",
    endpoints: {
      createRendition: { method: "POST", path: "renditions/create" },
      delete: { method: "POST", path: "delete" },
      get: { method: "POST", path: "get" },
      ingest: { method: "POST", path: "ingest" },
      list: { method: "POST", path: "list" },
    },
  };
