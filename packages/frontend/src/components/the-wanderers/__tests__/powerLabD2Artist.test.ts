import { describe, expect, test } from "bun:test";
import {
  DEMO_CONDUCT_RECIPE,
  DEMO_LAUNCH_BOUNCE_AFTERSHOCK_RECIPE,
  draftToPowerRecipe,
  type PowerRecipe,
} from "../logic/powerLab";
import {
  ArenaScenarioDriver,
  buildPowerStudy,
  createDefaultArenaOptions,
  STUDY_FPS,
} from "../logic/powerStudy";
import { createDefaultSandboxDraft } from "../logic/sandboxBuilder";
import {
  ARTIST_RENDER_LAYERS,
  buildArtistAssetChecklist,
  buildSpriteSheetLayout,
  buildStudyCamera,
  clampArtistZoom,
  collectContactMarkers,
  DEFAULT_ARTIST_GUIDES,
  DEFAULT_ARTIST_LAYER_VISIBILITY,
  DEFAULT_ARTIST_VIEWPORT,
  exportTransparentSpriteSheetMetadata,
  filterVisualCuesForLayers,
  getOnionSkinFrameOffsets,
  MAX_ARTIST_ZOOM,
  MAX_SPRITE_SHEET_DIMENSION,
  MIN_ARTIST_ZOOM,
  paintStudyFrame,
  panViewportByScreenDelta,
  releaseOffscreenCanvas,
  resolveEffectiveLayerVisibility,
  STUDY_CANVAS_HEIGHT,
  STUDY_CANVAS_WIDTH,
  selectEvenlySpacedFrames,
} from "../views/artistTools";
import type { PowerStudyProps } from "../views/PowerStudy";

interface RecordedCanvasCall {
  args: unknown[];
  method: string;
}

function createRecordingCanvas(): {
  calls: RecordedCanvasCall[];
  canvas: HTMLCanvasElement;
} {
  const calls: RecordedCanvasCall[] = [];
  const noop = () => undefined;
  const ctx = new Proxy(
    {
      canvas: null as unknown as HTMLCanvasElement,
      fillStyle: "",
      font: "",
      globalAlpha: 1,
      lineCap: "butt",
      lineJoin: "miter",
      lineWidth: 1,
      strokeStyle: "",
      textAlign: "start",
      textBaseline: "alphabetic",
    },
    {
      get(target, prop) {
        if (prop in target) {
          return Reflect.get(target, prop);
        }
        if (
          prop === "createRadialGradient" ||
          prop === "createLinearGradient"
        ) {
          return () => ({ addColorStop: noop });
        }
        if (prop === "measureText") {
          return (text: string) => ({ width: text.length * 6 });
        }
        return (...args: unknown[]) => {
          calls.push({ args, method: String(prop) });
        };
      },
      set(target, prop, value) {
        return Reflect.set(target, prop, value);
      },
    },
  );
  const canvas = {
    getContext: () => ctx,
    height: STUDY_CANVAS_HEIGHT * 2,
    width: STUDY_CANVAS_WIDTH * 2,
  } as unknown as HTMLCanvasElement;
  ctx.canvas = canvas;
  return { calls, canvas };
}

describe("Power Lab D2 · Artist tools & transparent exports", () => {
  test("exposes all 9 canonical render layers with debug off by default", () => {
    const keys = ARTIST_RENDER_LAYERS.map((layer) => layer.key);
    expect(keys).toEqual([
      "actors",
      "charge",
      "cast",
      "travel",
      "trail",
      "hit",
      "status",
      "dissipation",
      "debug",
    ]);
    expect(DEFAULT_ARTIST_LAYER_VISIBILITY.actors).toBe(true);
    expect(DEFAULT_ARTIST_LAYER_VISIBILITY.debug).toBe(false);
  });

  test("exportMode strips debug, guides, ruler, contact markers, and onion skin", () => {
    const effectiveExport = resolveEffectiveLayerVisibility(
      { ...DEFAULT_ARTIST_LAYER_VISIBILITY, debug: true },
      false,
      true,
    );
    expect(effectiveExport.debug).toBe(false);

    const draft = createDefaultSandboxDraft();
    draft.rangedKeys = ["coneTriple"];
    const study = buildPowerStudy(draft);
    const frameIndex = Math.max(0, study.contact);

    const previewRec = createRecordingCanvas();
    paintStudyFrame(previewRec.canvas, study, frameIndex, {
      exportMode: false,
      guides: { showContactMarkers: true, showScaleRuler: true },
      layers: { ...DEFAULT_ARTIST_LAYER_VISIBILITY, debug: true },
      onionSkin: { enabled: true, nextFrames: 1, opacity: 0.3, prevFrames: 1 },
      viewport: DEFAULT_ARTIST_VIEWPORT,
    });

    const exportRec = createRecordingCanvas();
    paintStudyFrame(exportRec.canvas, study, frameIndex, {
      exportMode: true,
      guides: { showContactMarkers: true, showScaleRuler: true },
      layers: { ...DEFAULT_ARTIST_LAYER_VISIBILITY, debug: true },
      onionSkin: { enabled: true, nextFrames: 1, opacity: 0.3, prevFrames: 1 },
      viewport: DEFAULT_ARTIST_VIEWPORT,
    });

    const previewHasRulerText = previewRec.calls.some(
      (c) =>
        c.method === "fillText" &&
        typeof c.args[0] === "string" &&
        c.args[0].includes("1.0u"),
    );
    const exportHasRulerText = exportRec.calls.some(
      (c) =>
        c.method === "fillText" &&
        typeof c.args[0] === "string" &&
        c.args[0].includes("1.0u"),
    );
    const exportHasOriginPivotText = exportRec.calls.some(
      (c) =>
        c.method === "fillText" &&
        typeof c.args[0] === "string" &&
        c.args[0].startsWith("Origin"),
    );
    const exportClearsTransparentCanvas = exportRec.calls.some(
      (c) =>
        c.method === "clearRect" &&
        c.args[0] === 0 &&
        c.args[1] === 0 &&
        c.args[2] === STUDY_CANVAS_WIDTH &&
        c.args[3] === STUDY_CANVAS_HEIGHT,
    );
    const exportDrawsFullFrameBackdrop = exportRec.calls.some(
      (c) =>
        c.method === "fillRect" &&
        c.args[2] === STUDY_CANVAS_WIDTH &&
        c.args[3] === STUDY_CANVAS_HEIGHT,
    );

    expect(previewHasRulerText).toBe(true);
    expect(exportHasRulerText).toBe(false);
    expect(exportHasOriginPivotText).toBe(false);
    expect(exportClearsTransparentCanvas).toBe(true);
    expect(exportDrawsFullFrameBackdrop).toBe(false);
    expect(previewRec.calls.length).toBeGreaterThan(exportRec.calls.length);
  });

  test("solo mode hides actors while keeping projectile VFX visible", () => {
    const draft = createDefaultSandboxDraft();
    draft.rangedKeys = ["coneTriple"];
    const study = buildPowerStudy(draft);
    const sprite = { naturalWidth: 64 } as HTMLImageElement;

    const withActors = createRecordingCanvas();
    paintStudyFrame(withActors.canvas, study, 0, {
      exportMode: true,
      guides: DEFAULT_ARTIST_GUIDES,
      image: sprite,
      solo: false,
    });

    const hiddenActors = createRecordingCanvas();
    paintStudyFrame(hiddenActors.canvas, study, 0, {
      exportMode: true,
      guides: DEFAULT_ARTIST_GUIDES,
      image: sprite,
      solo: true,
    });

    const withActorDrawImage = withActors.calls.filter(
      (c) => c.method === "drawImage",
    ).length;
    const hiddenActorDrawImage = hiddenActors.calls.filter(
      (c) => c.method === "drawImage",
    ).length;

    expect(withActorDrawImage).toBe(1);
    expect(hiddenActorDrawImage).toBe(0);
    expect(resolveEffectiveLayerVisibility(undefined, true, true).actors).toBe(
      false,
    );
  });

  test("filters visual cues strictly by enabled render layers", () => {
    const cues = [
      {
        color: "#38bdf8",
        durationSeconds: 0.4,
        id: "c1",
        kind: "conduct-arc" as const,
        layer: "hit" as const,
        origin: { x: 0, y: 0 },
        remainingSeconds: 0.4,
      },
      {
        color: "#f97316",
        durationSeconds: 0.4,
        id: "c2",
        kind: "aftershock-ring" as const,
        layer: "dissipation" as const,
        origin: { x: 1, y: 0 },
        remainingSeconds: 0.4,
      },
      {
        color: "#94a3b8",
        durationSeconds: 0.4,
        id: "c3",
        kind: "status-badge" as const,
        layer: "debug" as const,
        origin: { x: 2, y: 0 },
        remainingSeconds: 0.4,
      },
    ];

    const onlyHit = filterVisualCuesForLayers(cues, {
      ...DEFAULT_ARTIST_LAYER_VISIBILITY,
      dissipation: false,
      hit: true,
    });
    expect(onlyHit.map((c) => c.id)).toEqual(["c1"]);
  });

  test("clamps zoom to 0.5x–3x and pans in world units", () => {
    expect(clampArtistZoom(0.1)).toBe(MIN_ARTIST_ZOOM);
    expect(clampArtistZoom(8)).toBe(MAX_ARTIST_ZOOM);
    expect(clampArtistZoom(Number.NaN)).toBe(1);
    expect(clampArtistZoom(1.5)).toBe(1.5);

    const panned = panViewportByScreenDelta(
      { panX: 0, panY: 0, zoom: 2 },
      40,
      20,
      40,
    );
    expect(panned.panX).toBeCloseTo(-0.5, 4);
    expect(panned.panY).toBeCloseTo(0.25, 4);
    expect(panned.zoom).toBe(2);
  });

  test("computes bounded onion-skin ghost offsets with fading alpha", () => {
    expect(
      getOnionSkinFrameOffsets(5, 20, {
        enabled: false,
        nextFrames: 1,
        opacity: 0.3,
        prevFrames: 1,
      }),
    ).toEqual([]);

    const ghosts = getOnionSkinFrameOffsets(0, 10, {
      enabled: true,
      nextFrames: 2,
      opacity: 0.4,
      prevFrames: 2,
    });
    expect(ghosts.map((g) => g.frameIndex)).toEqual([1, 2]);
    expect(ghosts[0]?.alpha).toBe(0.4);
    expect(ghosts[1]?.alpha).toBe(0.2);
  });

  test("collects origin, actor pivot, and hit contact markers accurately", () => {
    const draft = createDefaultSandboxDraft();
    draft.rangedKeys = ["coneTriple"];
    const study = buildPowerStudy(draft);
    const frameIdx = Math.max(0, study.contact);
    const frame = study.frames[frameIdx];
    if (!frame) throw new Error("Expected study contact frame");
    const cam = buildStudyCamera(study, DEFAULT_ARTIST_VIEWPORT);
    const markers = collectContactMarkers(
      study,
      frame,
      cam,
      STUDY_CANVAS_WIDTH,
      STUDY_CANVAS_HEIGHT,
      { label: "center (origin)", x: 0.5, y: 0.5 },
    );

    expect(markers.some((m) => m.kind === "origin")).toBe(true);
    expect(markers.some((m) => m.kind === "actor-pivot")).toBe(true);
    expect(markers.some((m) => m.kind === "contact")).toBe(true);
  });

  test("builds automated asset checklists for projectile, melee, and looping aura recipes", () => {
    const rangedChecklist = buildArtistAssetChecklist(DEMO_CONDUCT_RECIPE);
    expect(rangedChecklist.primaryPlaybackMode).toBe("one-shot");
    expect(rangedChecklist.requiredStages).toContain("icon");
    expect(rangedChecklist.requiredStages).toContain("cast");
    expect(rangedChecklist.requiredStages).toContain("travel");
    expect(rangedChecklist.requiredStages).toContain("trail");
    expect(rangedChecklist.requiredStages).toContain("hit");
    expect(rangedChecklist.requiredStages).toContain("status");
    expect(rangedChecklist.requiredStages).toContain("dissipation");
    expect(rangedChecklist.iconBounds).toEqual({ height: 64, width: 64 });
    expect(rangedChecklist.anchor.x).toBe(0.5);
    expect(rangedChecklist.anchor.y).toBe(0.5);

    const meleeChecklist = buildArtistAssetChecklist(
      DEMO_LAUNCH_BOUNCE_AFTERSHOCK_RECIPE,
    );
    expect(meleeChecklist.anchor.label).toContain("weapon pivot");
    expect(meleeChecklist.requiredStages).toContain("cast");
    expect(meleeChecklist.requiredStages).toContain("hit");
    expect(meleeChecklist.suggestedFrameBounds.width).toBeGreaterThanOrEqual(
      128,
    );

    const auraRecipe: PowerRecipe = {
      ...draftToPowerRecipe(createDefaultSandboxDraft(), "aura-check"),
      delivery: "aura",
      geometry: { count: 1, pattern: "ring", radius: 2.5, range: 2.5 },
      source: "aura",
    };
    const auraChecklist = buildArtistAssetChecklist(auraRecipe);
    expect(auraChecklist.primaryPlaybackMode).toBe("loop");
    expect(auraChecklist.requiredStages).toContain("status");
  });

  test("enforces hard 4096px sprite sheet caps, fails gracefully, and clamps cleanly when requested", () => {
    const valid = buildSpriteSheetLayout({
      frameCount: 8,
      frameHeight: STUDY_CANVAS_HEIGHT,
      frameWidth: STUDY_CANVAS_WIDTH,
      maxDimension: MAX_SPRITE_SHEET_DIMENSION,
    });
    expect(valid.ok).toBe(true);
    expect(valid.sheetWidth).toBeLessThanOrEqual(MAX_SPRITE_SHEET_DIMENSION);
    expect(valid.sheetHeight).toBeLessThanOrEqual(MAX_SPRITE_SHEET_DIMENSION);
    expect(valid.placements).toHaveLength(8);
    expect(valid.omittedFrameCount).toBe(0);

    // 250 frames of 480x300 exceeds 4096x4096 -> must fail gracefully without clamping.
    const rejected = buildSpriteSheetLayout({
      clampToFit: false,
      frameCount: 250,
      frameHeight: STUDY_CANVAS_HEIGHT,
      frameWidth: STUDY_CANVAS_WIDTH,
      maxDimension: MAX_SPRITE_SHEET_DIMENSION,
    });
    expect(rejected.ok).toBe(false);
    expect(rejected.placements).toHaveLength(0);
    expect(rejected.reason).toContain("4096");

    // Same oversized export with clampToFit: true stays strictly within 4096px.
    const clamped = buildSpriteSheetLayout({
      clampToFit: true,
      frameCount: 250,
      frameHeight: STUDY_CANVAS_HEIGHT,
      frameWidth: STUDY_CANVAS_WIDTH,
      maxDimension: MAX_SPRITE_SHEET_DIMENSION,
    });
    expect(clamped.ok).toBe(true);
    expect(clamped.clamped).toBe(true);
    expect(clamped.sheetWidth).toBeLessThanOrEqual(MAX_SPRITE_SHEET_DIMENSION);
    expect(clamped.sheetHeight).toBeLessThanOrEqual(MAX_SPRITE_SHEET_DIMENSION);
    expect(clamped.omittedFrameCount).toBeGreaterThan(0);

    // Export metadata records pivot, frame bounds, timing, and transparency guarantees.
    const metaResult = exportTransparentSpriteSheetMetadata({
      fps: STUDY_FPS,
      frameHeight: STUDY_CANVAS_HEIGHT,
      frameIndices: [0, 3, 6, 9],
      frameWidth: STUDY_CANVAS_WIDTH,
      pivot: { label: "center", x: 0.5, y: 0.5 },
      recipeId: DEMO_CONDUCT_RECIPE.id,
      recipeName: DEMO_CONDUCT_RECIPE.name,
    });
    expect(metaResult.ok).toBe(true);
    expect(metaResult.metadata?.transparent).toBe(true);
    expect(metaResult.metadata?.excludesHudAndGrid).toBe(true);
    expect(metaResult.metadata?.excludesBackdrop).toBe(true);
    expect(metaResult.metadata?.pivot).toEqual({
      label: "center",
      x: 0.5,
      y: 0.5,
    });
    expect(metaResult.metadata?.frames[2]?.sourceFrameIndex).toBe(6);
    expect(metaResult.metadata?.frames[2]?.tSeconds).toBeCloseTo(
      6 / STUDY_FPS,
      4,
    );
    expect(metaResult.json).not.toBeNull();
    expect(() => JSON.parse(metaResult.json ?? "")).not.toThrow();

    expect(selectEvenlySpacedFrames(61, 4)).toEqual([0, 20, 40, 60]);
  });

  test("integrates deterministically with C2 ArenaScenarioDriver seek and cleans up resources", () => {
    const driver = new ArenaScenarioDriver(
      createDefaultArenaOptions("conduct-triad", {
        repeatCastRecipe: DEMO_CONDUCT_RECIPE,
        seed: 42,
      }),
    );
    driver.repeatCast(DEMO_CONDUCT_RECIPE);
    driver.stepMany(12);
    const seeked = driver.seek(4);
    const previewSeeked = driver.previewSeek(4);
    expect(seeked.currentTick).toBe(4);
    expect(seeked.gameplay.enemies.length).toBe(
      previewSeeked.gameplay.enemies.length,
    );
    expect(seeked.networkWrites).toBe(0);

    // Cleanup stops driver playback cleanly and zeroes offscreen canvas backing stores.
    driver.stop();
    expect(driver.advancePlayback(0.5).stepsExecuted).toBe(0);

    const offscreen = { height: 600, width: 960 };
    releaseOffscreenCanvas(offscreen);
    expect(offscreen.width).toBe(0);
    expect(offscreen.height).toBe(0);

    // Verify PowerStudyProps remains backward-compatible with { draft } only.
    const minimalProps: PowerStudyProps = {
      draft: createDefaultSandboxDraft(),
    };
    expect(minimalProps.draft).toBeDefined();
  });
});
