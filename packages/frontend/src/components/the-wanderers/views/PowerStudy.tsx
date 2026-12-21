/** @jsxRuntime automatic */
/** @jsxImportSource react */
"use client";

import { Pause, Play, RotateCcw } from "lucide-react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { GameplayState } from "../logic/gameplayLoop";
import {
  type ArenaScenarioConfig,
  draftToPowerRecipe,
  type PowerRecipe,
} from "../logic/powerLab";
import {
  type ArenaDisplayFlags,
  type ArenaPlaybackSpeed,
  ArenaScenarioDriver,
  buildPowerStudy,
  createDefaultArenaOptions,
  STUDY_FPS,
} from "../logic/powerStudy";
import type { SandboxDraft } from "../logic/sandboxBuilder";
import { DUMMY_CHARACTER_SRC } from "../logic/wandererSimulation";
import styles from "../TheWanderersExperience.module.scss";
import type { LabManualAction } from "./arenaInspector/useLabPlayback";
import {
  type ArtistGuidesConfig,
  type ArtistLayerVisibility,
  type ArtistStudySceneData,
  ArtistToolsPanel,
  type ArtistViewportState,
  buildArtistAssetChecklist,
  clampArtistZoom,
  DEFAULT_ARTIST_GUIDES,
  DEFAULT_ARTIST_LAYER_VISIBILITY,
  DEFAULT_ARTIST_VIEWPORT,
  DEFAULT_ONION_SKIN_CONFIG,
  exportTransparentSpriteSheetMetadata,
  MAX_SPRITE_SHEET_DIMENSION,
  type OnionSkinConfig,
  paintStudyFrame,
  panViewportByScreenDelta,
  releaseOffscreenCanvas,
  STUDY_CANVAS_HEIGHT,
  STUDY_CANVAS_WIDTH,
  STUDY_PIXEL_RATIO,
  selectEvenlySpacedFrames,
} from "./artistTools";

/** Props accepted by `PowerStudy` (backward-compatible with `{ draft }`). */
export interface PowerStudyProps {
  /** Optional scene controls rendered directly below the playback bar (above artist tools). */
  children?: ReactNode;
  controlledFrame?: number;
  displayFlags?: ArenaDisplayFlags;
  draft: SandboxDraft;
  isPaused?: boolean;
  onAdvanceFrame?: () => void;
  onManualAction?: (action: LabManualAction) => void;
  onPauseToggle?: (paused: boolean) => void;
  onSeekFrame?: (frameIndex: number) => void;
  playbackSpeed?: ArenaPlaybackSpeed;
  recipe?: PowerRecipe;
  scenario?: ArenaScenarioConfig;
  scenarioContact?: number;
  scenarioDetail?: string;
  scenarioDriver?: ArenaScenarioDriver;
  scenarioFrames?: readonly GameplayState[];
}

interface BuiltStudyModel extends ArtistStudySceneData {
  accent: string;
  cue: string;
  description: string;
  detail: string;
}

function triggerDownload(href: string, filename: string): void {
  const link = document.createElement("a");
  link.download = filename;
  link.href = href;
  link.click();
}

function buildStudyFromScenario(
  baseStudy: BuiltStudyModel,
  scenario: ArenaScenarioConfig,
  recipe: PowerRecipe,
): { driver: ArenaScenarioDriver; model: BuiltStudyModel } {
  const driver = new ArenaScenarioDriver(
    createDefaultArenaOptions(scenario.presetId, {
      ...scenario,
      repeatCastRecipe: recipe,
    }),
  );
  const totalTicks = STUDY_FPS * 2;
  const frames = [driver.getFrameView().gameplay];
  // Cast at tick 0 via repeatCast so C2 seek & replay match the authored recipe.
  driver.repeatCast(recipe);
  frames.push(driver.getFrameView().gameplay);
  for (let tick = 2; tick <= totalTicks; tick += 1) {
    driver.step();
    frames.push(driver.getFrameView().gameplay);
  }
  const contact = frames.findIndex(
    (f) =>
      f.enemies.some((e) => e.hitFlashSeconds > 0) || f.dyingEnemies.length > 0,
  );
  return {
    driver,
    model: {
      ...baseStudy,
      contact,
      detail: `${baseStudy.detail} · Arena: ${scenario.presetId} (seed ${scenario.seed})`,
      frames,
    },
  };
}

function clampFrameIndices(
  indices: readonly number[],
  maxFrameIndex: number,
): number[] {
  return Array.from(
    new Set(
      indices
        .map((idx) => Math.floor(idx))
        .filter((idx) => Number.isFinite(idx) && idx >= 0)
        .map((idx) => Math.min(maxFrameIndex, idx)),
    ),
  ).sort((a, b) => a - b);
}

/**
 * Show the selected draft or Power Lab recipe as a scrubbable artist study with
 * zoom/pan, onion skin, granular layer isolation, asset checklist, transparent
 * PNG frame export, and bounded transparent sprite sheet + JSON export.
 *
 * When `useLabPlayback` props (`scenarioFrames`, `scenarioDriver`, `isPaused`,
 * `onPauseToggle`) are spread alongside an active `scenario`, consumes the single
 * shared driver and playback clock without creating duplicate state or timers.
 *
 * @param props - `PowerStudyProps` (backward-compatible with `{ draft }`)
 * @returns Artist drawing reference section
 */
export function PowerStudy({
  children,
  controlledFrame,
  displayFlags,
  draft,
  isPaused,
  onAdvanceFrame,
  onManualAction,
  onPauseToggle,
  onSeekFrame,
  playbackSpeed = 1,
  recipe: providedRecipe,
  scenario,
  scenarioContact,
  scenarioDetail,
  scenarioDriver,
  scenarioFrames,
}: PowerStudyProps) {
  const effectiveRecipe = useMemo(
    () => providedRecipe ?? draftToPowerRecipe(draft),
    [draft, providedRecipe],
  );
  const baseStudy = useMemo<BuiltStudyModel>(
    () =>
      buildPowerStudy(draft, scenario ? { seed: scenario.seed } : undefined),
    [draft, scenario],
  );

  // Only build an internal fallback driver when `scenario` is set without shared `scenarioFrames`.
  const scenarioBundle = useMemo(() => {
    if (!scenario || scenarioFrames) return null;
    return buildStudyFromScenario(baseStudy, scenario, effectiveRecipe);
  }, [baseStudy, effectiveRecipe, scenario, scenarioFrames]);

  const sharedScenarioStudy = useMemo<BuiltStudyModel | null>(() => {
    if (!scenario || !scenarioFrames) return null;
    const contact =
      scenarioContact !== undefined
        ? scenarioContact
        : scenarioFrames.findIndex(
            (f) =>
              f.enemies.some((e) => e.hitFlashSeconds > 0) ||
              f.dyingEnemies.length > 0,
          );
    return {
      ...baseStudy,
      accent: effectiveRecipe.presentation.accentColor,
      actor: true,
      contact,
      description: effectiveRecipe.description,
      detail:
        scenarioDetail ??
        `${baseStudy.detail} · Arena: ${scenario.presetId} (seed ${scenario.seed})`,
      frames: scenarioFrames,
    };
  }, [
    baseStudy,
    effectiveRecipe,
    scenario,
    scenarioContact,
    scenarioDetail,
    scenarioFrames,
  ]);

  const study = sharedScenarioStudy ?? scenarioBundle?.model ?? baseStudy;
  const totalFrames = study.frames.length;
  const activeDriver = scenario
    ? (scenarioDriver ?? scenarioBundle?.driver)
    : null;

  // Only stop a driver that PowerStudy itself created; caller-owned scenarioDriver is managed by useLabPlayback.
  useEffect(() => {
    if (!scenarioBundle) return;
    return () => {
      scenarioBundle.driver.stop();
    };
  }, [scenarioBundle]);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const exportCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragOriginRef = useRef<{ x: number; y: number } | null>(null);

  const [internalFrame, setInternalFrame] = useState(
    draft.abilityFamily === "ranged" && draft.root === "ability" ? 6 : 2,
  );
  const [internalPlaying, setInternalPlaying] = useState(false);
  const [solo, setSolo] = useState(false);
  const [dark, setDark] = useState(false);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [layers, setLayers] = useState<ArtistLayerVisibility>(
    DEFAULT_ARTIST_LAYER_VISIBILITY,
  );
  const [viewport, setViewport] = useState<ArtistViewportState>(
    DEFAULT_ARTIST_VIEWPORT,
  );
  const [onionSkin, setOnionSkin] = useState<OnionSkinConfig>(
    DEFAULT_ONION_SKIN_CONFIG,
  );
  const [guides, setGuides] = useState<ArtistGuidesConfig>(
    DEFAULT_ARTIST_GUIDES,
  );
  const [selectedFrames, setSelectedFrames] = useState<number[]>(() =>
    selectEvenlySpacedFrames(Math.max(1, totalFrames), 8),
  );
  const [spriteSheetExportNotice, setSpriteSheetExportNotice] = useState<
    string | null
  >(null);
  const [spriteSheetExportError, setSpriteSheetExportError] = useState<
    string | null
  >(null);

  const maxFrameIndex = Math.max(0, totalFrames - 1);
  const clampedSelectedFrames = useMemo(
    () => clampFrameIndices(selectedFrames, maxFrameIndex),
    [maxFrameIndex, selectedFrames],
  );

  const usesExternalPlayback = Boolean(
    scenario && isPaused !== undefined && onPauseToggle,
  );
  const playing = usesExternalPlayback ? !isPaused : internalPlaying;

  const setPlaying = useCallback(
    (nextPlaying: boolean) => {
      if (usesExternalPlayback && onPauseToggle) {
        onPauseToggle(!nextPlaying);
      } else {
        setInternalPlaying(nextPlaying);
      }
    },
    [onPauseToggle, usesExternalPlayback],
  );

  const rawFrame =
    scenario && controlledFrame !== undefined
      ? controlledFrame
      : controlledFrame !== undefined && !scenarioFrames
        ? controlledFrame
        : internalFrame;
  const frame = Math.max(0, Math.min(maxFrameIndex, Math.floor(rawFrame)));

  const seekToFrame = useCallback(
    (nextIndex: number) => {
      const clamped = Math.max(
        0,
        Math.min(maxFrameIndex, Math.floor(nextIndex)),
      );
      if (activeDriver && !usesExternalPlayback) {
        activeDriver.seek(clamped);
      }
      if (onSeekFrame && (scenario || !scenarioFrames)) {
        onSeekFrame(clamped);
      }
      if (!scenario || controlledFrame === undefined) {
        setInternalFrame(clamped);
      }
    },
    [
      activeDriver,
      controlledFrame,
      maxFrameIndex,
      onSeekFrame,
      scenario,
      scenarioFrames,
      usesExternalPlayback,
    ],
  );

  const frameRef = useRef(frame);
  const seekToFrameRef = useRef(seekToFrame);
  const onAdvanceFrameRef = useRef(onAdvanceFrame);
  frameRef.current = frame;
  seekToFrameRef.current = seekToFrame;
  onAdvanceFrameRef.current = onAdvanceFrame;

  // Load default placeholder actor sprite and clean up listener on unmount.
  useEffect(() => {
    const sprite = new Image();
    let cancelled = false;
    const handleLoad = () => {
      if (!cancelled) setImage(sprite);
    };
    sprite.addEventListener("load", handleLoad);
    sprite.src = DUMMY_CHARACTER_SRC;
    setImage(sprite);
    return () => {
      cancelled = true;
      sprite.removeEventListener("load", handleLoad);
    };
  }, []);

  // Release any temporary offscreen export canvases on unmount.
  useEffect(() => {
    return () => {
      releaseOffscreenCanvas(exportCanvasRef.current);
      exportCanvasRef.current = null;
    };
  }, []);

  // Paint the interactive preview canvas (includes optional guides, hitboxes/paths, & onion skin).
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image) return;
    const draw = () =>
      paintStudyFrame(canvas, study, frame, {
        displayFlags: scenario ? displayFlags : undefined,
        exportMode: false,
        guides,
        height: STUDY_CANVAS_HEIGHT,
        image,
        layers,
        onionSkin,
        pixelRatio: STUDY_PIXEL_RATIO,
        solo,
        viewport,
        width: STUDY_CANVAS_WIDTH,
      });
    draw();
    image.addEventListener("load", draw);
    return () => image.removeEventListener("load", draw);
  }, [
    displayFlags,
    frame,
    guides,
    image,
    layers,
    onionSkin,
    scenario,
    solo,
    study,
    viewport,
  ]);

  // Single visibility-aware playback clock owned by PowerStudy.
  // Drives either shared `useLabPlayback` via `onAdvanceFrame()` or local `seekToFrame()`.
  // Uses refs so `setInterval` is not recreated every frame.
  useEffect(() => {
    if (!playing || totalFrames <= 1) return;

    const handleVisibility = () => {
      if (typeof document !== "undefined" && document.hidden) {
        setPlaying(false);
      }
    };

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibility);
    }

    const intervalMs = Math.max(
      16,
      Math.round(1000 / (STUDY_FPS * playbackSpeed)),
    );
    const timer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      if (usesExternalPlayback && onAdvanceFrameRef.current) {
        onAdvanceFrameRef.current();
        return;
      }
      const next = (frameRef.current + 1) % totalFrames;
      seekToFrameRef.current(next);
    }, intervalMs);

    return () => {
      window.clearInterval(timer);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibility);
      }
    };
  }, [playbackSpeed, playing, setPlaying, totalFrames, usesExternalPlayback]);

  /** Export the active frame onto a clean transparent canvas (no HUD, grid, ruler, onion skin, or backdrop). */
  const handleExportFrame = useCallback(() => {
    const offscreen =
      exportCanvasRef.current ?? document.createElement("canvas");
    exportCanvasRef.current = offscreen;
    offscreen.width = STUDY_CANVAS_WIDTH * STUDY_PIXEL_RATIO;
    offscreen.height = STUDY_CANVAS_HEIGHT * STUDY_PIXEL_RATIO;
    try {
      paintStudyFrame(offscreen, study, frame, {
        exportMode: true,
        height: STUDY_CANVAS_HEIGHT,
        image,
        layers,
        pixelRatio: STUDY_PIXEL_RATIO,
        solo,
        viewport,
        width: STUDY_CANVAS_WIDTH,
      });
      triggerDownload(
        offscreen.toDataURL("image/png"),
        `${effectiveRecipe.id}-${frame}.png`,
      );
      setSpriteSheetExportError(null);
      setSpriteSheetExportNotice(
        `Saved transparent frame #${frame} (no HUD, grid, or backdrop).`,
      );
    } finally {
      releaseOffscreenCanvas(offscreen);
    }
  }, [effectiveRecipe.id, frame, image, layers, solo, study, viewport]);

  /** Export selected frames as a bounded transparent sprite sheet PNG + JSON metadata. */
  const handleExportSpriteSheet = useCallback(
    (frameIndices: readonly number[]) => {
      const safeIndices = clampFrameIndices(frameIndices, maxFrameIndex);
      const checklist = buildArtistAssetChecklist(effectiveRecipe);
      const exportResult = exportTransparentSpriteSheetMetadata({
        clampToFit: false,
        fps: STUDY_FPS,
        frameHeight: STUDY_CANVAS_HEIGHT,
        frameIndices: safeIndices,
        frameWidth: STUDY_CANVAS_WIDTH,
        maxDimension: MAX_SPRITE_SHEET_DIMENSION,
        pivot: checklist.anchor,
        recipeId: effectiveRecipe.id,
        recipeName: effectiveRecipe.name,
      });

      if (!exportResult.ok || !exportResult.metadata || !exportResult.json) {
        setSpriteSheetExportNotice(null);
        setSpriteSheetExportError(
          exportResult.reason ?? "Sprite sheet export exceeds dimension limit.",
        );
        return;
      }

      const sheetCanvas = document.createElement("canvas");
      const frameCanvas = document.createElement("canvas");
      sheetCanvas.width = exportResult.layout.sheetWidth;
      sheetCanvas.height = exportResult.layout.sheetHeight;
      frameCanvas.width = STUDY_CANVAS_WIDTH;
      frameCanvas.height = STUDY_CANVAS_HEIGHT;

      try {
        const sheetCtx = sheetCanvas.getContext("2d");
        const frameCtx = frameCanvas.getContext("2d");
        if (!sheetCtx || !frameCtx) {
          setSpriteSheetExportNotice(null);
          setSpriteSheetExportError(
            "Unable to initialize offscreen sprite sheet canvas.",
          );
          return;
        }
        sheetCtx.clearRect(0, 0, sheetCanvas.width, sheetCanvas.height);

        for (const frameMeta of exportResult.metadata.frames) {
          frameCtx.setTransform(1, 0, 0, 1, 0, 0);
          frameCtx.clearRect(0, 0, frameCanvas.width, frameCanvas.height);
          if (
            frameMeta.sourceFrameIndex < 0 ||
            frameMeta.sourceFrameIndex >= study.frames.length
          ) {
            continue;
          }
          paintStudyFrame(frameCanvas, study, frameMeta.sourceFrameIndex, {
            exportMode: true,
            height: STUDY_CANVAS_HEIGHT,
            image,
            layers,
            pixelRatio: 1,
            solo,
            viewport,
            width: STUDY_CANVAS_WIDTH,
          });
          sheetCtx.drawImage(
            frameCanvas,
            frameMeta.x,
            frameMeta.y,
            frameMeta.w,
            frameMeta.h,
          );
        }

        triggerDownload(
          sheetCanvas.toDataURL("image/png"),
          `${effectiveRecipe.id}-sheet.png`,
        );

        const metadataBlob = new Blob([exportResult.json], {
          type: "application/json",
        });
        const metadataUrl = URL.createObjectURL(metadataBlob);
        try {
          triggerDownload(metadataUrl, `${effectiveRecipe.id}-sheet.json`);
        } finally {
          window.setTimeout(() => URL.revokeObjectURL(metadataUrl), 1000);
        }

        setSpriteSheetExportError(null);
        setSpriteSheetExportNotice(
          `Exported ${exportResult.metadata.frames.length} transparent frames (${exportResult.layout.sheetWidth}×${exportResult.layout.sheetHeight}px) + JSON metadata.`,
        );
      } finally {
        releaseOffscreenCanvas(frameCanvas);
        releaseOffscreenCanvas(sheetCanvas);
      }
    },
    [effectiveRecipe, image, layers, maxFrameIndex, solo, study, viewport],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragOriginRef.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const prev = dragOriginRef.current;
    if (!prev) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    dragOriginRef.current = { x: e.clientX, y: e.clientY };
    setViewport((current) =>
      panViewportByScreenDelta(current, dx, dy, study.scale),
    );
  };

  const handlePointerUp = () => {
    dragOriginRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.15 : -0.15;
    setViewport((current) => ({
      ...current,
      zoom: clampArtistZoom(Math.round((current.zoom + delta) * 100) / 100),
    }));
  };

  return (
    <section aria-label="Live preview" className={styles.study}>
      <div className={styles.studyTools}>
        <strong>Live preview</strong>
        <button
          aria-pressed={dark}
          onClick={() => setDark(!dark)}
          type="button"
        >
          Dark
        </button>
        {study.actor && (
          <button
            aria-pressed={solo}
            onClick={() => setSolo(!solo)}
            type="button"
          >
            Hide actors
          </button>
        )}
      </div>
      <canvas
        aria-label={study.description}
        data-dark={dark}
        height={STUDY_CANVAS_HEIGHT * STUDY_PIXEL_RATIO}
        onPointerCancel={handlePointerUp}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onWheel={handleWheel}
        ref={canvasRef}
        style={{ cursor: "grab", touchAction: "none" }}
        width={STUDY_CANVAS_WIDTH * STUDY_PIXEL_RATIO}
      />
      <div className={styles.studyTools}>
        <button
          aria-label={playing ? "Pause preview" : "Play preview"}
          onClick={() => setPlaying(!playing)}
          type="button"
        >
          {playing ? <Pause size={16} /> : <Play size={16} />}
        </button>
        <button
          aria-label="First frame"
          onClick={() => {
            setPlaying(false);
            seekToFrame(0);
          }}
          type="button"
        >
          <RotateCcw size={15} />
        </button>
        <input
          aria-label="Preview frame"
          max={maxFrameIndex}
          min={0}
          onChange={(e) => {
            setPlaying(false);
            seekToFrame(Number(e.target.value));
          }}
          type="range"
          value={frame}
        />
        <output>{(frame / STUDY_FPS).toFixed(2)}s</output>
      </div>
      {scenario && displayFlags?.manualControl && onManualAction ? (
        <fieldset
          aria-label="Arena manual controls"
          className={styles.studyTools}
          data-testid="arena-manual-controls"
          style={{ border: 0, margin: 0, padding: 0 }}
        >
          <strong>Manual</strong>
          <button onClick={() => onManualAction("move-left")} type="button">
            ← Move
          </button>
          <button onClick={() => onManualAction("move-right")} type="button">
            Move →
          </button>
          <button onClick={() => onManualAction("cast")} type="button">
            Cast
          </button>
          <button onClick={() => onManualAction("step")} type="button">
            Step
          </button>
        </fieldset>
      ) : null}
      {study.contact >= 0 && (
        <div className={styles.studyTools}>
          {[
            ["Cast", 0],
            ["Contact", study.contact],
            ["After", Math.min(maxFrameIndex, study.contact + 5)],
          ].map(([label, n]) => (
            <button
              aria-pressed={frame === n}
              key={label}
              onClick={() => {
                setPlaying(false);
                seekToFrame(Number(n));
              }}
              type="button"
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <p>{study.description}</p>
      <small>{study.detail}</small>
      {children}
      <details className={styles.studyMore}>
        <summary>Artist tools & export</summary>
        <div className={styles.studyNote}>
          <strong>Sketch cue</strong>
          <p>{study.cue}</p>
        </div>
        <div className={styles.swatches}>
          {[study.accent, "#263349", "#fffaf0"].map((color) => (
            <span key={color}>
              <i style={{ background: color }} />
              {color}
            </span>
          ))}
        </div>
        <small>
          Sample scene · base stats, no gear. Drag to pan, scroll to zoom. PNG
          &amp; sprite sheet exports exclude HUD, grid, ruler, onion skin, and
          backdrop.
        </small>
        <ArtistToolsPanel
          currentFrame={frame}
          dark={dark}
          guides={guides}
          layers={layers}
          onDarkChange={setDark}
          onExportFrame={handleExportFrame}
          onExportSpriteSheet={handleExportSpriteSheet}
          onGuidesChange={setGuides}
          onionSkin={onionSkin}
          onLayersChange={setLayers}
          onOnionSkinChange={setOnionSkin}
          onResetViewport={() => setViewport(DEFAULT_ARTIST_VIEWPORT)}
          onSeekFrame={(idx) => {
            setPlaying(false);
            seekToFrame(idx);
          }}
          onSelectedFramesChange={setSelectedFrames}
          onSoloChange={setSolo}
          onViewportChange={setViewport}
          recipe={effectiveRecipe}
          selectedFrames={clampedSelectedFrames}
          solo={solo}
          spriteSheetExportError={spriteSheetExportError}
          spriteSheetExportNotice={spriteSheetExportNotice}
          totalFrames={totalFrames}
          viewport={viewport}
        />
      </details>
    </section>
  );
}
