import type { Service, ServiceDefinition } from "../genericTypes/service";
import type {
  AssetRenditionRecord,
  ContentDefinitionRecord,
  ContentLifecycleStatus,
  ContentPlacementRecord,
  ContentReleaseManifest,
  ContentRoleKind,
  ContentValidationResult,
  SourceAssetRecord,
} from "../wanderers/content";

/** Payload for `POST /wanderers-content/drafts/save`. */
export interface SaveContentDraftPayload {
  /** Content definition payload to create or update as a draft revision. */
  definition: Omit<
    ContentDefinitionRecord,
    "createdAt" | "revision" | "status" | "updatedAt"
  > & {
    status?: ContentLifecycleStatus;
  };
  /** Optional optimistic concurrency guard matching the current stored revision. */
  expectedRevision?: number;
  /** Optional client-generated key for idempotent retries. */
  idempotencyKey?: string;
}

/** Payload for `POST /wanderers-content/list`. */
export interface ListWanderersContentPayload {
  limit?: number;
  query?: string;
  regionId?: string;
  role?: ContentRoleKind;
  status?: ContentLifecycleStatus;
  tags?: string[];
}

/** Response for `POST /wanderers-content/list`. */
export interface ListWanderersContentResponse {
  definitions: ContentDefinitionRecord[];
  placements: ContentPlacementRecord[];
}

/** Payload for `POST /wanderers-content/get`. */
export interface GetWanderersContentPayload {
  id: string;
  revision?: number;
}

/** Response for `POST /wanderers-content/get`. */
export interface GetWanderersContentResponse {
  definition: ContentDefinitionRecord;
  placements: ContentPlacementRecord[];
  renditions: AssetRenditionRecord[];
  sourceAssets: SourceAssetRecord[];
}

/** Payload for `POST /wanderers-content/validate`. */
export interface ValidateWanderersContentPayload {
  definition?: ContentDefinitionRecord;
  id?: string;
  placement?: ContentPlacementRecord;
  revision?: number;
}

/** Payload for `POST /wanderers-content/approve`. */
export interface ApproveWanderersContentPayload {
  /** Optional optimistic concurrency guard matching the current stored revision. */
  expectedRevision?: number;
  id: string;
  /** Optional client-generated key for idempotent retries. */
  idempotencyKey?: string;
  notes?: string;
  revision: number;
}

/** Payload for `POST /wanderers-content/archive`. */
export interface ArchiveWanderersContentPayload {
  /** Optional optimistic concurrency guard matching the current stored revision. */
  expectedRevision?: number;
  id: string;
  /** Optional client-generated key for idempotent retries. */
  idempotencyKey?: string;
  reason?: string;
}

/** Payload for `POST /wanderers-content/placements/save`. */
export interface SaveContentPlacementPayload {
  /** Optional optimistic concurrency guard matching the current placement revision. */
  expectedRevision?: number;
  /** Optional client-generated key for idempotent retries. */
  idempotencyKey?: string;
  placement: Omit<
    ContentPlacementRecord,
    "createdAt" | "revision" | "updatedAt"
  >;
}

/** Payload for `POST /wanderers-content/placements/delete`. */
export interface DeleteContentPlacementPayload {
  /** Optional optimistic concurrency guard matching the current placement revision. */
  expectedRevision?: number;
  id: string;
  /** Optional client-generated key for idempotent retries. */
  idempotencyKey?: string;
}

/** Response for `POST /wanderers-content/placements/delete`. */
export interface DeleteContentPlacementResponse {
  deleted: boolean;
  id: string;
}

/** Payload for `POST /wanderers-content/releases/publish`. */
export interface PublishContentReleasePayload {
  /** Explicit definition revisions to include; defaults to all approved definitions if omitted. */
  definitionRefs?: Array<{ id: string; revision: number }>;
  /** Optional client-generated key for idempotent retries. */
  idempotencyKey?: string;
  label: string;
  notes?: string;
  /** Explicit placement IDs to include; defaults to enabled placements referencing included definitions. */
  placementIds?: string[];
}

/** Summary entry returned by `POST /wanderers-content/releases/list`. */
export interface ContentReleaseSummary {
  checksum?: string;
  compatibilityVersion: number;
  definitionCount: number;
  label: string;
  placementCount: number;
  previousReleaseId?: string | null;
  publishedAt: string;
  publishedBy?: string;
  releaseId: string;
  releaseVersion: number;
  renditionCount: number;
  schemaVersion: number;
  sourceAssetCount: number;
}

/** Payload for `POST /wanderers-content/releases/list`. */
export interface ListContentReleasesPayload {
  limit?: number;
}

/** Response for `POST /wanderers-content/releases/list`. */
export interface ListContentReleasesResponse {
  activeReleaseId: string | null;
  releases: ContentReleaseSummary[];
}

/** Payload for `POST /wanderers-content/releases/get`. */
export interface GetContentReleasePayload {
  releaseId: string;
}

/** Payload for `POST /wanderers-content/releases/rollback`. */
export interface RollbackContentReleasePayload {
  /** Optional client-generated key for idempotent retries. */
  idempotencyKey?: string;
  reason?: string;
  targetReleaseId: string;
}

/** Response for `POST /wanderers-content/releases/rollback`. */
export interface RollbackContentReleaseResponse {
  activeReleaseId: string;
  previousReleaseId: string | null;
  rolledBackAt: string;
}

/** Payload for `POST /wanderers-content/preview-resolve`. */
export interface PreviewResolveContentPayload {
  includeDrafts?: boolean;
  regionId?: string;
  releaseId?: string;
}

/** Response containing a resolved manifest bundle suitable for preview or live runtime loading. */
export interface PreviewResolveContentResponse {
  manifest: ContentReleaseManifest;
  resolvedAt: string;
  source: "draft-preview" | "published-release";
  validation: ContentValidationResult;
}

/** Backend HTTP service contract for The Wanderers drawing-to-playable content lifecycle. */
export interface WanderersContentServiceApi extends Service {
  /** Marks a validated content revision as approved for release bundling. */
  approve: {
    payload: ApproveWanderersContentPayload;
    response: ContentDefinitionRecord;
  };
  /** Archives a content definition so it is excluded from future releases. */
  archive: {
    payload: ArchiveWanderersContentPayload;
    response: ContentDefinitionRecord;
  };
  /** Deletes a world placement record. */
  deletePlacement: {
    payload: DeleteContentPlacementPayload;
    response: DeleteContentPlacementResponse;
  };
  /** Retrieves a single content definition with related placements and media records. */
  get: {
    payload: GetWanderersContentPayload;
    response: GetWanderersContentResponse;
  };
  /** Retrieves a published immutable release manifest by ID. */
  getRelease: {
    payload: GetContentReleasePayload;
    response: ContentReleaseManifest;
  };
  /** Lists content definitions and placements matching optional filters. */
  list: {
    payload: ListWanderersContentPayload;
    response: ListWanderersContentResponse;
  };
  /** Lists published content release summaries and the active release pointer. */
  listReleases: {
    payload: ListContentReleasesPayload;
    response: ListContentReleasesResponse;
  };
  /** Resolves a validated release manifest or draft overlay for previewing in-game. */
  previewResolve: {
    payload: PreviewResolveContentPayload;
    response: PreviewResolveContentResponse;
  };
  /** Bundles approved definitions, placements, and media into a new immutable release manifest. */
  publishRelease: {
    payload: PublishContentReleasePayload;
    response: ContentReleaseManifest;
  };
  /** Switches the active release pointer back to a prior published manifest. */
  rollbackRelease: {
    payload: RollbackContentReleasePayload;
    response: RollbackContentReleaseResponse;
  };
  /** Creates or updates a draft content definition revision. */
  saveDraft: {
    payload: SaveContentDraftPayload;
    response: ContentDefinitionRecord;
  };
  /** Creates or updates a world placement record for a content definition revision. */
  savePlacement: {
    payload: SaveContentPlacementPayload;
    response: ContentPlacementRecord;
  };
  /** Runs full schema, safety, and reference validation against a draft or inline payload. */
  validate: {
    payload: ValidateWanderersContentPayload;
    response: ContentValidationResult;
  };
}

/** Route definition for `WanderersContentServiceApi`. */
export const WanderersContentServiceDefinition: ServiceDefinition<WanderersContentServiceApi> =
  {
    controller: "wanderers-content",
    endpoints: {
      approve: { method: "POST", path: "approve" },
      archive: { method: "POST", path: "archive" },
      deletePlacement: { method: "POST", path: "placements/delete" },
      get: { method: "POST", path: "get" },
      getRelease: { method: "POST", path: "releases/get" },
      list: { method: "POST", path: "list" },
      listReleases: { method: "POST", path: "releases/list" },
      previewResolve: { method: "POST", path: "preview-resolve" },
      publishRelease: { method: "POST", path: "releases/publish" },
      rollbackRelease: { method: "POST", path: "releases/rollback" },
      saveDraft: { method: "POST", path: "drafts/save" },
      savePlacement: { method: "POST", path: "placements/save" },
      validate: { method: "POST", path: "validate" },
    },
  };
