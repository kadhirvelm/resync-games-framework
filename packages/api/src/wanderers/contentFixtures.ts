import {
  type AssetRenditionRecord,
  type ContentDefinitionRecord,
  type ContentPlacementRecord,
  type ContentReleaseManifest,
  type SourceAssetRecord,
  type VisualSetDefinition,
  WANDERERS_CONTENT_COMPATIBILITY_VERSION,
  WANDERERS_CONTENT_SCHEMA_VERSION,
} from "./content";
import { POWER_RECIPE_SCHEMA_VERSION } from "./types";

const FIXTURE_TIMESTAMP = "2026-01-15T12:00:00.000Z";

/** Valid source image record for the Thistle Bell hand-drawn projectile ability. */
export const THISTLE_BELL_SOURCE_ASSET: SourceAssetRecord = {
  accessScope: "shared",
  byteSize: 48_210,
  createdAt: FIXTURE_TIMESTAMP,
  createdBy: "artist-fixture",
  height: 512,
  id: "src-thistle-bell-001",
  metadata: {
    paperScan: true,
    region: "ripple-pond",
  },
  mimeType: "image/png",
  origin: "drawing",
  originalFilename: "thistle-bell-sketch.png",
  revision: 1,
  sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  storageKey: "wanderers/source-assets/thistle-bell/source-v1.png",
  tags: ["thistle-bell", "nature", "ripple-pond"],
  updatedAt: FIXTURE_TIMESTAMP,
  width: 512,
};

/** Valid cutout rendition derived from `THISTLE_BELL_SOURCE_ASSET`. */
export const THISTLE_BELL_RENDITION: AssetRenditionRecord = {
  byteSize: 19_480,
  createdAt: FIXTURE_TIMESTAMP,
  height: 256,
  id: "rnd-thistle-bell-cutout-001",
  mimeType: "image/png",
  provenance: {
    createdAt: FIXTURE_TIMESTAMP,
    createdBy: "pipeline-fixture",
    pipelineVersion: "1.0.0",
    sourceAssetId: THISTLE_BELL_SOURCE_ASSET.id,
    sourceSha256: THISTLE_BELL_SOURCE_ASSET.sha256,
    toolName: "paper-cutout-normalizer",
  },
  purpose: "cutout",
  revision: 1,
  sha256: "2c26b46b68ffc68ff99b453c1d30413413422d706483bfa0f98a5e886266e7ae",
  sourceAssetId: THISTLE_BELL_SOURCE_ASSET.id,
  storageKey: "wanderers/renditions/thistle-bell/cutout-v1.png",
  transforms: {
    crop: { height: 420, width: 420, x: 46, y: 46 },
    maxDimension: 256,
    padding: { bottom: 8, left: 8, right: 8, top: 8 },
    removePaperBg: { enabled: true, feather: 2, threshold: 235 },
    sliceGrid: { cols: 2, rows: 1 },
  },
  width: 256,
};

/** Valid visual set binding projectile flight and slowing-vine burst frames. */
export const THISTLE_BELL_VISUAL_SET: VisualSetDefinition = {
  allowMirrorX: true,
  compatibilityVersion: WANDERERS_CONTENT_COMPATIBILITY_VERSION,
  defaultFacing: "right",
  fallbackIconRenditionId: THISTLE_BELL_RENDITION.id,
  id: "vis-thistle-bell-001",
  name: "Thistle Bell Visuals",
  notes: "Lobbed seed silhouette with two-frame vine burst impact.",
  schemaVersion: WANDERERS_CONTENT_SCHEMA_VERSION,
  slots: [
    {
      allowMirrorX: true,
      clipName: "projectile-flight",
      eventCues: [
        {
          frameIndex: 0,
          id: "cue-thistle-cast-sfx",
          kind: "sfx",
          socket: "center",
          tag: "thistle-bell-cast",
        },
      ],
      facing: "right",
      frames: [
        { durationMs: 120, height: 128, width: 128, x: 0, y: 0 },
        { durationMs: 120, height: 128, width: 128, x: 128, y: 0 },
      ],
      layer: "projectile",
      loop: true,
      opacity: 1,
      pivot: { x: 0.5, y: 0.5 },
      renditionId: THISTLE_BELL_RENDITION.id,
      scale: 0.9,
      slotId: "seed-projectile",
      sockets: {
        center: { x: 0.5, y: 0.5 },
        impact: { x: 0.5, y: 0.5 },
      },
    },
    {
      allowMirrorX: false,
      clipName: "vine-burst",
      eventCues: [
        {
          frameIndex: 0,
          id: "cue-thistle-burst-vfx",
          kind: "vfx",
          socket: "impact",
          tag: "slow-vines",
        },
      ],
      facing: "omni",
      frames: [{ durationMs: 180, height: 128, width: 128, x: 0, y: 128 }],
      layer: "ground-vfx",
      loop: false,
      pivot: { x: 0.5, y: 1.0 },
      renditionId: THISTLE_BELL_RENDITION.id,
      scale: 1.6,
      slotId: "vine-burst",
      sockets: {
        feet: { x: 0.5, y: 1.0 },
        impact: { x: 0.5, y: 0.5 },
      },
    },
  ],
  tags: ["projectile", "vines", "slow"],
};

/** Valid playable ability definition: lobbed seed that bursts into slowing vines. */
export const THISTLE_BELL_CONTENT_DEFINITION: ContentDefinitionRecord = {
  approvedBy: "reviewer-fixture",
  compatibilityVersion: WANDERERS_CONTENT_COMPATIBILITY_VERSION,
  createdAt: FIXTURE_TIMESTAMP,
  createdBy: "artist-fixture",
  description:
    "Lobs a thorny thistle seed toward the target point that bursts into slowing vines on impact.",
  id: "cnt-thistle-bell-001",
  mechanics: {
    cooldownSeconds: 5,
    displayTags: ["nature", "projectile", "slow", "ripple-pond"],
    manaCost: 18,
    mode: "new",
    recipe: {
      activation: { mode: "active-press", slotHint: 0 },
      costs: { cooldownSeconds: 5, manaCost: 18, maxCharges: 1 },
      delivery: "projectile",
      description:
        "Lob a seed that bursts on impact, dealing light damage and slowing enemies inside a vine patch.",
      geometry: {
        count: 1,
        pattern: "point",
        radius: 2.2,
        range: 9,
      },
      id: "recipe-thistle-bell",
      name: "Thistle Bell",
      nodes: [
        {
          category: "damage",
          featureId: "damage:flat",
          nodeId: "node-impact-damage",
          originMode: "impact-point",
          params: { amount: 22, element: "nature" },
          targetMode: "enemies-in-radius",
          timing: "on-impact",
        },
        {
          category: "status",
          duration: { kind: "seconds", seconds: 3.5 },
          featureId: "status:slow",
          nodeId: "node-vine-slow",
          originMode: "impact-point",
          params: { ratio: 0.45 },
          stackingMode: "refresh-duration",
          targetMode: "enemies-in-radius",
          timing: "on-impact",
        },
      ],
      presentation: {
        accentColor: "#6e9f5e",
        iconKey: "rnd-thistle-bell-cutout-001",
        stageCues: ["seed-lob", "vine-burst"],
      },
      schemaVersion: POWER_RECIPE_SCHEMA_VERSION,
      source: "ability",
      tags: ["nature", "slow", "projectile"],
      targeting: { maxRange: 9, mode: "cursor-point" },
    },
    role: "ability",
  },
  name: "Thistle Bell",
  revision: 1,
  role: "ability",
  schemaVersion: WANDERERS_CONTENT_SCHEMA_VERSION,
  slug: "thistle-bell",
  sourceAssetIds: [THISTLE_BELL_SOURCE_ASSET.id],
  status: "approved",
  tags: ["ripple-pond", "ability", "nature"],
  updatedAt: FIXTURE_TIMESTAMP,
  visualSet: THISTLE_BELL_VISUAL_SET,
};

/** Valid world placement anchoring Thistle Bell inside Ripple Pond. */
export const THISTLE_BELL_PLACEMENT: ContentPlacementRecord = {
  compatibilityVersion: WANDERERS_CONTENT_COMPATIBILITY_VERSION,
  contentId: THISTLE_BELL_CONTENT_DEFINITION.id,
  contentRevision: THISTLE_BELL_CONTENT_DEFINITION.revision,
  createdAt: FIXTURE_TIMESTAMP,
  enabled: true,
  id: "plc-thistle-bell-ripple-pond-001",
  layerOverride: "projectile",
  maxCount: 1,
  position: { x: 14, y: 8 },
  regionId: "ripple-pond",
  revision: 1,
  rotationDeg: 0,
  scale: 1,
  schemaVersion: WANDERERS_CONTENT_SCHEMA_VERSION,
  spawnWeight: 1,
  tags: ["ripple-pond", "ability-pickup"],
  updatedAt: FIXTURE_TIMESTAMP,
};

/** Valid complete release manifest containing the Thistle Bell bundle. */
export const THISTLE_BELL_RELEASE_MANIFEST: ContentReleaseManifest = {
  compatibilityVersion: WANDERERS_CONTENT_COMPATIBILITY_VERSION,
  definitions: [THISTLE_BELL_CONTENT_DEFINITION],
  label: "Thistle Bell Fixture Release",
  notes: "Golden fixture release for contract and validator verification.",
  placements: [THISTLE_BELL_PLACEMENT],
  previousReleaseId: null,
  publishedAt: FIXTURE_TIMESTAMP,
  publishedBy: "reviewer-fixture",
  releaseId: "rel-thistle-bell-001",
  releaseVersion: 1,
  renditions: [THISTLE_BELL_RENDITION],
  schemaVersion: WANDERERS_CONTENT_SCHEMA_VERSION,
  sourceAssets: [THISTLE_BELL_SOURCE_ASSET],
};

function createDeeplyNestedObject(depth: number): Record<string, unknown> {
  let current: Record<string, unknown> = { leaf: true };
  for (let i = 0; i < depth; i += 1) {
    current = { nested: current };
  }
  return current;
}

function createCircularDefinition(): Record<string, unknown> {
  const circular: Record<string, unknown> = {
    ...THISTLE_BELL_CONTENT_DEFINITION,
  };
  circular.self = circular;
  return circular;
}

function createPrototypePollutionObject(): Record<string, unknown> {
  return JSON.parse('{"name":"evil","__proto__":{"polluted":true}}') as Record<
    string,
    unknown
  >;
}

/** Collection of intentionally invalid fixtures used to verify validator rejection paths. */
export const INVALID_CONTENT_FIXTURES = {
  base64InSave: {
    ...THISTLE_BELL_VISUAL_SET,
    notes:
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  } as unknown,
  circularReference: createCircularDefinition() as unknown,
  danglingPlacementReference: {
    ...THISTLE_BELL_RELEASE_MANIFEST,
    placements: [
      {
        ...THISTLE_BELL_PLACEMENT,
        contentId: "cnt-does-not-exist",
        contentRevision: 99,
      },
    ],
  } as unknown,
  danglingRenditionReference: {
    ...THISTLE_BELL_RELEASE_MANIFEST,
    definitions: [
      {
        ...THISTLE_BELL_CONTENT_DEFINITION,
        visualSet: {
          ...THISTLE_BELL_VISUAL_SET,
          slots: [
            {
              ...THISTLE_BELL_VISUAL_SET.slots[0],
              renditionId: "rnd-missing-999",
            },
          ],
        },
      },
    ],
  } as unknown,
  excessiveNesting: createDeeplyNestedObject(20) as unknown,
  pathTraversalStorageKey: {
    ...THISTLE_BELL_RELEASE_MANIFEST,
    sourceAssets: [
      {
        ...THISTLE_BELL_SOURCE_ASSET,
        storageKey: "../../etc/passwd",
      },
    ],
  } as unknown,
  prototypePollutionPayload: createPrototypePollutionObject() as unknown,
  scriptPayload: {
    ...THISTLE_BELL_CONTENT_DEFINITION,
    description: "<script>alert('xss')</script>",
  } as unknown,
  unsupportedCompatibilityVersion: {
    ...THISTLE_BELL_CONTENT_DEFINITION,
    compatibilityVersion: 999,
  } as unknown,
  unsupportedSchemaVersion: {
    ...THISTLE_BELL_CONTENT_DEFINITION,
    schemaVersion: 999,
  } as unknown,
};
