import { describe, expect, test } from "bun:test";
import { AVAILABLE_SERVICES } from "../../availableServices";
import {
  type ContentDefinitionRecord,
  type ContentErrorCode,
  WANDERERS_CONTENT_COMPATIBILITY_VERSION,
  WANDERERS_CONTENT_SCHEMA_VERSION,
} from "../content";
import {
  INVALID_CONTENT_FIXTURES,
  THISTLE_BELL_CONTENT_DEFINITION,
  THISTLE_BELL_PLACEMENT,
  THISTLE_BELL_RELEASE_MANIFEST,
  THISTLE_BELL_RENDITION,
  THISTLE_BELL_SOURCE_ASSET,
  THISTLE_BELL_VISUAL_SET,
} from "../contentFixtures";
import {
  assertNoForbiddenPayload,
  validateContentDefinition,
  validateContentPlacement,
  validateReleaseManifest,
  validateVisualSet,
} from "../contentValidation";

function expectIssueCode(
  issues: Array<{ code: ContentErrorCode }>,
  code: ContentErrorCode,
): void {
  expect(issues.some((issue) => issue.code === code)).toBe(true);
}

describe("Thistle Bell valid fixtures", () => {
  test("validates visual set standalone and against known rendition IDs", () => {
    const standalone = validateVisualSet(THISTLE_BELL_VISUAL_SET);
    expect(standalone.valid).toBe(true);
    expect(standalone.issues).toEqual([]);

    const withRefs = validateVisualSet(
      THISTLE_BELL_VISUAL_SET,
      new Set([THISTLE_BELL_RENDITION.id]),
    );
    expect(withRefs.valid).toBe(true);
    expect(withRefs.issues).toEqual([]);
  });

  test("validates content definition", () => {
    const result = validateContentDefinition(
      THISTLE_BELL_CONTENT_DEFINITION,
      new Set([THISTLE_BELL_RENDITION.id]),
    );
    expect(result.valid).toBe(true);
    expect(result.issues).toEqual([]);
  });

  test("validates placement record", () => {
    const result = validateContentPlacement(THISTLE_BELL_PLACEMENT);
    expect(result.valid).toBe(true);
    expect(result.issues).toEqual([]);
  });

  test("validates complete release manifest", () => {
    const result = validateReleaseManifest(THISTLE_BELL_RELEASE_MANIFEST);
    expect(result.valid).toBe(true);
    expect(result.issues).toEqual([]);
  });

  test("allows shared non-cyclic object references without false-positive cycle errors", () => {
    const sharedPoint = { x: 0.5, y: 0.5 };
    const result = assertNoForbiddenPayload({
      first: sharedPoint,
      second: sharedPoint,
    });
    expect(result.valid).toBe(true);
    expect(result.issues).toEqual([]);
  });
});

describe("INVALID_CONTENT_FIXTURES", () => {
  test("rejects unsupported schemaVersion", () => {
    const result = validateContentDefinition(
      INVALID_CONTENT_FIXTURES.unsupportedSchemaVersion,
    );
    expect(result.valid).toBe(false);
    expectIssueCode(result.issues, "UNSUPPORTED_SCHEMA_VERSION");
  });

  test("rejects unsupported compatibilityVersion", () => {
    const result = validateContentDefinition(
      INVALID_CONTENT_FIXTURES.unsupportedCompatibilityVersion,
    );
    expect(result.valid).toBe(false);
    expectIssueCode(result.issues, "UNSUPPORTED_COMPATIBILITY_VERSION");
  });

  test("rejects dangling placement reference in release manifest", () => {
    const result = validateReleaseManifest(
      INVALID_CONTENT_FIXTURES.danglingPlacementReference,
    );
    expect(result.valid).toBe(false);
    expectIssueCode(result.issues, "DANGLING_REFERENCE");
  });

  test("rejects dangling rendition reference in release manifest", () => {
    const result = validateReleaseManifest(
      INVALID_CONTENT_FIXTURES.danglingRenditionReference,
    );
    expect(result.valid).toBe(false);
    expectIssueCode(result.issues, "DANGLING_REFERENCE");
  });

  test("rejects inline base64 data URLs inside persisted visual sets", () => {
    const result = validateVisualSet(INVALID_CONTENT_FIXTURES.base64InSave);
    expect(result.valid).toBe(false);
    expectIssueCode(result.issues, "BASE64_DATA_URL_FORBIDDEN");
  });

  test("rejects path traversal storageKey in release manifest", () => {
    const result = validateReleaseManifest(
      INVALID_CONTENT_FIXTURES.pathTraversalStorageKey,
    );
    expect(result.valid).toBe(false);
    expectIssueCode(result.issues, "PATH_TRAVERSAL");
  });

  test("rejects prototype pollution payloads", () => {
    const result = assertNoForbiddenPayload(
      INVALID_CONTENT_FIXTURES.prototypePollutionPayload,
    );
    expect(result.valid).toBe(false);
    expectIssueCode(result.issues, "FORBIDDEN_PAYLOAD");
  });

  test("rejects script payloads", () => {
    const result = validateContentDefinition(
      INVALID_CONTENT_FIXTURES.scriptPayload,
    );
    expect(result.valid).toBe(false);
    expectIssueCode(result.issues, "FORBIDDEN_PAYLOAD");
  });

  test("rejects excessive nesting deeper than 16", () => {
    const result = assertNoForbiddenPayload(
      INVALID_CONTENT_FIXTURES.excessiveNesting,
    );
    expect(result.valid).toBe(false);
    expectIssueCode(result.issues, "EXCESSIVE_NESTING");
  });

  test("rejects circular references", () => {
    const result = validateContentDefinition(
      INVALID_CONTENT_FIXTURES.circularReference,
    );
    expect(result.valid).toBe(false);
    expectIssueCode(result.issues, "CIRCULAR_REFERENCE");
  });
});

describe("Detailed safety and schema rules", () => {
  test("rejects constructor and prototype keys and javascript: URIs", () => {
    const constructorResult = assertNoForbiddenPayload({ constructor: {} });
    expect(constructorResult.valid).toBe(false);
    expectIssueCode(constructorResult.issues, "FORBIDDEN_PAYLOAD");

    const prototypeResult = assertNoForbiddenPayload({ prototype: {} });
    expect(prototypeResult.valid).toBe(false);
    expectIssueCode(prototypeResult.issues, "FORBIDDEN_PAYLOAD");

    const jsUriResult = assertNoForbiddenPayload({
      note: "javascript:void(0)",
    });
    expect(jsUriResult.valid).toBe(false);
    expectIssueCode(jsUriResult.issues, "FORBIDDEN_PAYLOAD");
  });

  test("rejects non-finite numbers", () => {
    for (const badValue of [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ]) {
      const result = validateContentPlacement({
        ...THISTLE_BELL_PLACEMENT,
        position: { x: badValue, y: 8 },
      });
      expect(result.valid).toBe(false);
      expectIssueCode(result.issues, "NON_FINITE_NUMBER");
    }
  });

  test("rejects invalid MIME types in release manifest", () => {
    const result = validateReleaseManifest({
      ...THISTLE_BELL_RELEASE_MANIFEST,
      sourceAssets: [
        {
          ...THISTLE_BELL_SOURCE_ASSET,
          mimeType: "image/svg+xml",
        },
      ],
    });
    expect(result.valid).toBe(false);
    expectIssueCode(result.issues, "INVALID_MIME_TYPE");
  });

  test("rejects leading slash and backslash storage keys", () => {
    for (const badKey of ["/etc/passwd", "wanderers\\bad\\file.png"]) {
      const result = validateReleaseManifest({
        ...THISTLE_BELL_RELEASE_MANIFEST,
        sourceAssets: [
          {
            ...THISTLE_BELL_SOURCE_ASSET,
            storageKey: badKey,
          },
        ],
      });
      expect(result.valid).toBe(false);
      expectIssueCode(result.issues, "PATH_TRAVERSAL");
    }
  });

  test("rejects missing sourceAssetId referenced by rendition or definition", () => {
    const badRenditionManifest = {
      ...THISTLE_BELL_RELEASE_MANIFEST,
      renditions: [
        {
          ...THISTLE_BELL_RENDITION,
          sourceAssetId: "src-missing",
        },
      ],
    };
    const r1 = validateReleaseManifest(badRenditionManifest);
    expect(r1.valid).toBe(false);
    expectIssueCode(r1.issues, "DANGLING_REFERENCE");

    const badDefManifest = {
      ...THISTLE_BELL_RELEASE_MANIFEST,
      definitions: [
        {
          ...THISTLE_BELL_CONTENT_DEFINITION,
          sourceAssetIds: ["src-missing"],
        },
      ],
    };
    const r2 = validateReleaseManifest(badDefManifest);
    expect(r2.valid).toBe(false);
    expectIssueCode(r2.issues, "DANGLING_REFERENCE");
  });

  test("rejects frame duration below 16ms, invalid pivot, and unknown socket", () => {
    const result = validateVisualSet({
      ...THISTLE_BELL_VISUAL_SET,
      slots: [
        {
          ...THISTLE_BELL_VISUAL_SET.slots[0],
          eventCues: [
            {
              frameIndex: 5,
              id: "cue-oob",
              kind: "sfx",
            },
          ],
          frames: [{ durationMs: 8, height: 64, width: 64, x: 0, y: 0 }],
          pivot: { x: 1.5, y: -0.2 },
          sockets: {
            center: { x: 0.5, y: 0.5 },
            invalidSocket: { x: 0.2, y: 0.2 },
          },
        },
      ],
    });
    expect(result.valid).toBe(false);
    expectIssueCode(result.issues, "INVALID_FRAME_DURATION");
    expectIssueCode(result.issues, "INVALID_PIVOT");
    expectIssueCode(result.issues, "INVALID_SOCKET");
    expectIssueCode(result.issues, "OUT_OF_RANGE");
  });

  test("validates role-specific mechanics invariants", () => {
    const reskinWithoutTarget = validateContentDefinition({
      ...THISTLE_BELL_CONTENT_DEFINITION,
      mechanics: {
        ...THISTLE_BELL_CONTENT_DEFINITION.mechanics,
        mode: "reskin",
        targetId: undefined,
      },
    });
    expect(reskinWithoutTarget.valid).toBe(false);
    expectIssueCode(reskinWithoutTarget.issues, "INVALID_ROLE_PAYLOAD");

    const badSkin: ContentDefinitionRecord = {
      ...THISTLE_BELL_CONTENT_DEFINITION,
      mechanics: {
        displayTags: ["skin"],
        role: "player-skin",
        skinOnly: false as unknown as true,
      },
      role: "player-skin",
    };
    const skinResult = validateContentDefinition(badSkin);
    expect(skinResult.valid).toBe(false);
    expectIssueCode(skinResult.issues, "INVALID_ROLE_PAYLOAD");

    const validBoss: ContentDefinitionRecord = {
      ...THISTLE_BELL_CONTENT_DEFINITION,
      compatibilityVersion: WANDERERS_CONTENT_COMPATIBILITY_VERSION,
      id: "cnt-custom-boss-001",
      mechanics: {
        arenaCenter: { x: 30, y: 20 },
        arenaRadius: 12,
        displayTags: ["boss"],
        encounterId: "enc-reed-warden",
        maxHealth: 1200,
        moveSpeedTilesPerSec: 3.2,
        phases: [
          {
            abilityIds: ["ability-sweep"],
            hpThresholdRatio: 1,
            name: "Phase 1",
            phaseIndex: 0,
          },
        ],
        role: "boss",
        triggerRadius: 10,
        victoryPolicy: "encounter-reward",
      },
      role: "boss",
      schemaVersion: WANDERERS_CONTENT_SCHEMA_VERSION,
    };
    expect(validateContentDefinition(validBoss).valid).toBe(true);

    const validTerrain: ContentDefinitionRecord = {
      ...THISTLE_BELL_CONTENT_DEFINITION,
      id: "cnt-pond-overlay-001",
      mechanics: {
        hasCollision: false,
        layer: "terrain-bg",
        role: "terrain-layer",
        tileHeight: 4,
        tileWidth: 4,
      },
      role: "terrain-layer",
    };
    expect(validateContentDefinition(validTerrain).valid).toBe(true);
  });

  test("registers sourceAsset and wanderersContent in AVAILABLE_SERVICES", () => {
    expect(AVAILABLE_SERVICES.sourceAsset.controller).toBe("source-assets");
    expect(AVAILABLE_SERVICES.sourceAsset.endpoints).toEqual({
      createRendition: { method: "POST", path: "renditions/create" },
      delete: { method: "POST", path: "delete" },
      get: { method: "POST", path: "get" },
      ingest: { method: "POST", path: "ingest" },
      list: { method: "POST", path: "list" },
    });

    expect(AVAILABLE_SERVICES.wanderersContent.controller).toBe(
      "wanderers-content",
    );
    expect(AVAILABLE_SERVICES.wanderersContent.endpoints).toEqual({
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
    });
  });
});
