/** @jsxRuntime automatic */
/** @jsxImportSource react */
"use client";

import {
  Crosshair,
  Download,
  Eye,
  Grid2x2,
  Layers,
  Move,
  RotateCcw,
  Ruler,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useMemo, useState } from "react";
import styles from "./ArtistToolsPanel.module.scss";
import { buildArtistAssetChecklist } from "./checklist";
import { clampArtistZoom } from "./renderLayers";
import {
  buildSpriteSheetLayout,
  selectEvenlySpacedFrames,
} from "./spriteSheet";
import {
  ARTIST_RENDER_LAYERS,
  type ArtistGuidesConfig,
  type ArtistLayerVisibility,
  type ArtistRenderLayerKey,
  type ArtistToolsPanelExtendedProps,
  type ArtistViewportState,
  DEFAULT_ARTIST_GUIDES,
  DEFAULT_ARTIST_LAYER_VISIBILITY,
  DEFAULT_ARTIST_VIEWPORT,
  DEFAULT_ONION_SKIN_CONFIG,
  MAX_ARTIST_ZOOM,
  MAX_SPRITE_SHEET_DIMENSION,
  MIN_ARTIST_ZOOM,
  type OnionSkinConfig,
  STUDY_CANVAS_HEIGHT,
  STUDY_CANVAS_WIDTH,
} from "./types";

/**
 * ArtistToolsPanel renders stage isolation, viewport zoom/pan, onion skinning,
 * world-unit ruler & contact markers, automated recipe asset checklists, and
 * bounded transparent sprite sheet export controls.
 *
 * Satisfies the frozen `ArtistToolsPanelProps` contract directly and supports
 * optional controlled props when embedded inside `PowerStudy`.
 *
 * @param props - `ArtistToolsPanelExtendedProps`
 * @returns Artist tools workbench section
 */
export function ArtistToolsPanel({
  currentFrame,
  dark,
  guides: controlledGuides,
  layers: controlledLayers,
  onDarkChange,
  onExportFrame,
  onExportSpriteSheet,
  onGuidesChange,
  onLayersChange,
  onOnionSkinChange,
  onResetViewport,
  onSeekFrame,
  onSelectedFramesChange,
  onSoloChange,
  onViewportChange,
  onionSkin: controlledOnionSkin,
  recipe,
  selectedFrames: controlledSelectedFrames,
  solo,
  spriteSheetExportError,
  spriteSheetExportNotice,
  totalFrames,
  viewport: controlledViewport,
}: ArtistToolsPanelExtendedProps) {
  const [localLayers, setLocalLayers] = useState<ArtistLayerVisibility>(
    DEFAULT_ARTIST_LAYER_VISIBILITY,
  );
  const [localViewport, setLocalViewport] = useState<ArtistViewportState>(
    DEFAULT_ARTIST_VIEWPORT,
  );
  const [localOnionSkin, setLocalOnionSkin] = useState<OnionSkinConfig>(
    DEFAULT_ONION_SKIN_CONFIG,
  );
  const [localGuides, setLocalGuides] = useState<ArtistGuidesConfig>(
    DEFAULT_ARTIST_GUIDES,
  );
  const [localSelectedFrames, setLocalSelectedFrames] = useState<number[]>(() =>
    selectEvenlySpacedFrames(Math.max(1, totalFrames), 8),
  );

  const layers = controlledLayers ?? localLayers;
  const viewport = controlledViewport ?? localViewport;
  const onionSkin = controlledOnionSkin ?? localOnionSkin;
  const guides = controlledGuides ?? localGuides;
  const selectedFrames = controlledSelectedFrames ?? localSelectedFrames;

  const updateLayers = (next: ArtistLayerVisibility) => {
    if (onLayersChange) {
      onLayersChange(next);
    } else {
      setLocalLayers(next);
    }
  };

  const updateViewport = (next: ArtistViewportState) => {
    const clamped: ArtistViewportState = {
      ...next,
      zoom: clampArtistZoom(next.zoom),
    };
    if (onViewportChange) {
      onViewportChange(clamped);
    } else {
      setLocalViewport(clamped);
    }
  };

  const updateOnionSkin = (next: OnionSkinConfig) => {
    if (onOnionSkinChange) {
      onOnionSkinChange(next);
    } else {
      setLocalOnionSkin(next);
    }
  };

  const updateGuides = (next: ArtistGuidesConfig) => {
    if (onGuidesChange) {
      onGuidesChange(next);
    } else {
      setLocalGuides(next);
    }
  };

  const updateSelectedFrames = (next: number[]) => {
    const uniqueSorted = Array.from(
      new Set(
        next
          .map((idx) =>
            Math.max(0, Math.min(Math.max(0, totalFrames - 1), idx)),
          )
          .filter((idx) => Number.isFinite(idx)),
      ),
    ).sort((a, b) => a - b);
    if (onSelectedFramesChange) {
      onSelectedFramesChange(uniqueSorted);
    } else {
      setLocalSelectedFrames(uniqueSorted);
    }
  };

  const checklist = useMemo(() => buildArtistAssetChecklist(recipe), [recipe]);

  const sheetPreviewLayout = useMemo(
    () =>
      buildSpriteSheetLayout({
        clampToFit: false,
        frameCount: selectedFrames.length,
        frameHeight: STUDY_CANVAS_HEIGHT,
        frameWidth: STUDY_CANVAS_WIDTH,
        maxDimension: MAX_SPRITE_SHEET_DIMENSION,
      }),
    [selectedFrames.length],
  );

  const toggleLayer = (key: ArtistRenderLayerKey) => {
    updateLayers({ ...layers, [key]: !layers[key] });
  };

  const handleToggleFrame = (frameIndex: number) => {
    if (selectedFrames.includes(frameIndex)) {
      updateSelectedFrames(selectedFrames.filter((idx) => idx !== frameIndex));
    } else {
      updateSelectedFrames([...selectedFrames, frameIndex]);
    }
  };

  const resetView = () => {
    if (onResetViewport) {
      onResetViewport();
    } else {
      updateViewport(DEFAULT_ARTIST_VIEWPORT);
    }
  };

  return (
    <section aria-label="Artist tools" className={styles.panel}>
      {/* Viewport Zoom / Pan & Backdrop Controls */}
      <section className={styles.group}>
        <div className={styles.groupHeader}>
          <strong>Viewport &amp; Guides</strong>
          <span>
            {viewport.zoom.toFixed(1)}× · pan ({viewport.panX.toFixed(1)},{" "}
            {viewport.panY.toFixed(1)})
          </span>
        </div>
        <div className={styles.row}>
          <button
            aria-label="Zoom out"
            className={styles.btn}
            disabled={viewport.zoom <= MIN_ARTIST_ZOOM}
            onClick={() =>
              updateViewport({
                ...viewport,
                zoom: Math.round((viewport.zoom - 0.25) * 100) / 100,
              })
            }
            type="button"
          >
            <ZoomOut size={13} />
          </button>
          <label className={styles.sliderLabel}>
            Zoom
            <input
              aria-label="Preview zoom"
              max={MAX_ARTIST_ZOOM}
              min={MIN_ARTIST_ZOOM}
              onChange={(e) =>
                updateViewport({ ...viewport, zoom: Number(e.target.value) })
              }
              step={0.1}
              type="range"
              value={viewport.zoom}
            />
          </label>
          <button
            aria-label="Zoom in"
            className={styles.btn}
            disabled={viewport.zoom >= MAX_ARTIST_ZOOM}
            onClick={() =>
              updateViewport({
                ...viewport,
                zoom: Math.round((viewport.zoom + 0.25) * 100) / 100,
              })
            }
            type="button"
          >
            <ZoomIn size={13} />
          </button>
          <button
            aria-label="Reset zoom and pan"
            className={styles.btn}
            onClick={resetView}
            type="button"
          >
            <RotateCcw size={12} /> Reset
          </button>
        </div>
        <div className={styles.row}>
          <div className={styles.panPad}>
            <Move size={12} />
            <button
              aria-label="Pan left"
              className={styles.btn}
              onClick={() =>
                updateViewport({ ...viewport, panX: viewport.panX - 0.5 })
              }
              type="button"
            >
              ←
            </button>
            <button
              aria-label="Pan up"
              className={styles.btn}
              onClick={() =>
                updateViewport({ ...viewport, panY: viewport.panY + 0.5 })
              }
              type="button"
            >
              ↑
            </button>
            <button
              aria-label="Pan down"
              className={styles.btn}
              onClick={() =>
                updateViewport({ ...viewport, panY: viewport.panY - 0.5 })
              }
              type="button"
            >
              ↓
            </button>
            <button
              aria-label="Pan right"
              className={styles.btn}
              onClick={() =>
                updateViewport({ ...viewport, panX: viewport.panX + 0.5 })
              }
              type="button"
            >
              →
            </button>
          </div>
          {onDarkChange !== undefined && (
            <button
              aria-pressed={Boolean(dark)}
              className={styles.btn}
              onClick={() => onDarkChange(!dark)}
              type="button"
            >
              Dark backdrop
            </button>
          )}
          {onSoloChange !== undefined && (
            <button
              aria-pressed={Boolean(solo)}
              className={styles.btn}
              onClick={() => onSoloChange(!solo)}
              type="button"
            >
              <Eye size={12} /> Hide actors
            </button>
          )}
        </div>
        <div className={styles.row}>
          <button
            aria-pressed={onionSkin.enabled}
            className={styles.btn}
            onClick={() =>
              updateOnionSkin({ ...onionSkin, enabled: !onionSkin.enabled })
            }
            type="button"
          >
            Onion skin
          </button>
          <button
            aria-pressed={guides.showScaleRuler}
            className={styles.btn}
            onClick={() =>
              updateGuides({
                ...guides,
                showScaleRuler: !guides.showScaleRuler,
              })
            }
            type="button"
          >
            <Ruler size={12} /> Scale ruler
          </button>
          <button
            aria-pressed={guides.showContactMarkers}
            className={styles.btn}
            onClick={() =>
              updateGuides({
                ...guides,
                showContactMarkers: !guides.showContactMarkers,
              })
            }
            type="button"
          >
            <Crosshair size={12} /> Pivot / contact
          </button>
        </div>
        {onionSkin.enabled && (
          <div className={styles.row}>
            <label className={styles.sliderLabel}>
              Prev ({onionSkin.prevFrames})
              <input
                aria-label="Onion skin previous frames"
                max={3}
                min={0}
                onChange={(e) =>
                  updateOnionSkin({
                    ...onionSkin,
                    prevFrames: Number(e.target.value),
                  })
                }
                step={1}
                type="range"
                value={onionSkin.prevFrames}
              />
            </label>
            <label className={styles.sliderLabel}>
              Next ({onionSkin.nextFrames})
              <input
                aria-label="Onion skin next frames"
                max={3}
                min={0}
                onChange={(e) =>
                  updateOnionSkin({
                    ...onionSkin,
                    nextFrames: Number(e.target.value),
                  })
                }
                step={1}
                type="range"
                value={onionSkin.nextFrames}
              />
            </label>
          </div>
        )}
      </section>

      {/* Granular Layer Toggles */}
      <section className={styles.group}>
        <div className={styles.groupHeader}>
          <strong>
            <Layers size={12} /> Render Layers
          </strong>
          <span>Export strips debug/guides</span>
        </div>
        <div className={styles.chipGrid}>
          {ARTIST_RENDER_LAYERS.map((layer) => (
            <button
              aria-pressed={layers[layer.key]}
              className={styles.btn}
              key={layer.key}
              onClick={() => toggleLayer(layer.key)}
              title={layer.description}
              type="button"
            >
              {layer.label}
            </button>
          ))}
        </div>
      </section>

      {/* Automated Asset Checklist */}
      <section className={styles.group}>
        <div className={styles.groupHeader}>
          <strong>Asset Checklist</strong>
          <span>
            {checklist.suggestedFrameBounds.width}×
            {checklist.suggestedFrameBounds.height}px ·{" "}
            {checklist.primaryPlaybackMode}
          </span>
        </div>
        <p className={styles.meta}>
          Pivot: <strong>{checklist.anchor.label}</strong> (
          {checklist.anchor.x.toFixed(2)}, {checklist.anchor.y.toFixed(2)}) ·
          Stages: {checklist.requiredStages.join(", ")}
        </p>
        <ul className={styles.checklist}>
          {checklist.items.map((item) => (
            <li className={styles.checklistItem} key={item.id}>
              <div className={styles.checklistTop}>
                <strong>{item.label}</strong>
                <span
                  className={`${styles.badge} ${item.playbackMode === "loop" ? styles.badgeLoop : ""}`}
                >
                  {item.playbackMode}
                </span>
              </div>
              <span className={styles.meta}>
                {item.suggestedBounds.width}×{item.suggestedBounds.height}px ·
                anchor ({item.anchor.x.toFixed(2)}, {item.anchor.y.toFixed(2)})
                · {item.notes}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/* Bounded Transparent Sprite Sheet Export */}
      <section className={styles.group}>
        <div className={styles.groupHeader}>
          <strong>
            <Grid2x2 size={12} /> Transparent Exports
          </strong>
          <span>Cap ≤ {MAX_SPRITE_SHEET_DIMENSION}px</span>
        </div>
        <div className={styles.row}>
          <button
            className={styles.btn}
            onClick={() =>
              updateSelectedFrames(selectEvenlySpacedFrames(totalFrames, 4))
            }
            type="button"
          >
            Pick 4
          </button>
          <button
            className={styles.btn}
            onClick={() =>
              updateSelectedFrames(selectEvenlySpacedFrames(totalFrames, 8))
            }
            type="button"
          >
            Pick 8
          </button>
          <button
            className={styles.btn}
            onClick={() =>
              updateSelectedFrames(selectEvenlySpacedFrames(totalFrames, 16))
            }
            type="button"
          >
            Pick 16
          </button>
          <button
            className={styles.btn}
            onClick={() => handleToggleFrame(currentFrame)}
            type="button"
          >
            {selectedFrames.includes(currentFrame)
              ? `Remove #${currentFrame}`
              : `Add #${currentFrame}`}
          </button>
        </div>
        <div className={styles.framePicker}>
          {selectedFrames.map((idx) => (
            <button
              aria-pressed={idx === currentFrame}
              className={styles.btn}
              key={idx}
              onClick={() => onSeekFrame(idx)}
              type="button"
            >
              f{idx}
            </button>
          ))}
        </div>
        <span className={styles.meta}>
          {sheetPreviewLayout.ok
            ? `${sheetPreviewLayout.placements.length} frames · ${sheetPreviewLayout.sheetWidth}×${sheetPreviewLayout.sheetHeight}px (${sheetPreviewLayout.columns}×${sheetPreviewLayout.rows})${sheetPreviewLayout.clamped ? " · clamped" : ""}`
            : (sheetPreviewLayout.reason ?? "No frames selected.")}
        </span>
        <div className={styles.row}>
          {onExportFrame && (
            <button
              className={styles.btn}
              onClick={onExportFrame}
              title="Save active frame as transparent PNG (no HUD, grid, or backdrop)"
              type="button"
            >
              <Download size={12} /> Frame PNG
            </button>
          )}
          {onExportSpriteSheet && (
            <button
              className={`${styles.btn} ${styles.primaryBtn}`}
              disabled={!sheetPreviewLayout.ok}
              onClick={() => onExportSpriteSheet(selectedFrames)}
              title="Export transparent sprite sheet PNG + JSON metadata"
              type="button"
            >
              <Download size={12} /> Sprite Sheet + JSON
            </button>
          )}
        </div>
        {spriteSheetExportNotice && (
          <div className={styles.notice}>{spriteSheetExportNotice}</div>
        )}
        {spriteSheetExportError && (
          <div className={styles.error}>{spriteSheetExportError}</div>
        )}
      </section>
    </section>
  );
}
