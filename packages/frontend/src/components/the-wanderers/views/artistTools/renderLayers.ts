import { ENEMY_ARCHETYPES } from "../../data/regionContent";
import type { GameplayState } from "../../logic/gameplayLoop";
import type { ArenaDisplayFlags } from "../../logic/powerLab/arena/types";
import type { PowerVisualCue } from "../../logic/powerLab/types";
import { ORIGIN, STUDY_FPS } from "../../logic/powerStudy";
import {
  type WorldCamera,
  worldToScreen,
} from "../../logic/wandererSimulation";
import * as canvasRenderer from "../gameplayCanvasRenderer";
import {
  drawActiveAuras,
  drawAttackEffects,
  drawCharacterEvolutionFlair,
  drawCompanion,
  drawDyingEnemy,
  drawEnemyProjectiles,
  drawGroundHazards,
  drawItemPickup,
  drawPlayerProjectiles,
} from "../gameplayCanvasRenderer";

import {
  type ArtistAnchorPoint,
  type ArtistGuidesConfig,
  type ArtistLayerVisibility,
  type ArtistViewportState,
  DEFAULT_ARTIST_LAYER_VISIBILITY,
  DEFAULT_ARTIST_VIEWPORT,
  MAX_ARTIST_ZOOM,
  MIN_ARTIST_ZOOM,
  type OnionSkinConfig,
  STUDY_CANVAS_HEIGHT,
  STUDY_CANVAS_WIDTH,
} from "./types";

/** Minimal study scene data required by the shared artist layer renderer. */
export interface ArtistStudySceneData {
  actor: boolean;
  center: number;
  contact: number;
  frames: readonly GameplayState[];
  scale: number;
}

/** Options controlling a single `paintStudyFrame` call. */
export interface PaintStudyFrameOptions {
  displayFlags?: Partial<ArenaDisplayFlags>;
  exportMode?: boolean;
  guides?: ArtistGuidesConfig;
  height?: number;
  image?: HTMLImageElement | null;
  layers?: ArtistLayerVisibility;
  onionSkin?: OnionSkinConfig;
  pixelRatio?: number;
  solo?: boolean;
  viewport?: ArtistViewportState;
  width?: number;
}

/** Descriptor of one contact or pivot marker computed in world & screen coordinates. */
export interface ContactMarkerDescriptor {
  kind: "actor-pivot" | "contact" | "origin" | "target-pivot";
  label: string;
  screenX: number;
  screenY: number;
  worldX: number;
  worldY: number;
}

/**
 * Clamps a zoom factor strictly within `[MIN_ARTIST_ZOOM, MAX_ARTIST_ZOOM]` (`0.5`–`3`).
 *
 * @param zoom - Candidate zoom multiplier
 * @returns Clamped finite zoom value
 */
export function clampArtistZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.max(MIN_ARTIST_ZOOM, Math.min(MAX_ARTIST_ZOOM, zoom));
}

/**
 * Applies a CSS-pixel drag delta to the viewport pan state in world units.
 *
 * @param viewport - Current viewport zoom and pan
 * @param deltaPxX - Horizontal pointer delta in CSS pixels
 * @param deltaPxY - Vertical pointer delta in CSS pixels
 * @param pixelsPerUnit - Study base pixels per world unit
 * @returns Updated viewport with pan shifted opposite the drag direction
 */
export function panViewportByScreenDelta(
  viewport: ArtistViewportState,
  deltaPxX: number,
  deltaPxY: number,
  pixelsPerUnit: number,
): ArtistViewportState {
  const effectivePpu = Math.max(
    1,
    pixelsPerUnit * clampArtistZoom(viewport.zoom),
  );
  return {
    panX: viewport.panX - deltaPxX / effectivePpu,
    panY: viewport.panY + deltaPxY / effectivePpu,
    zoom: clampArtistZoom(viewport.zoom),
  };
}

/**
 * Builds the `WorldCamera` used by both live artist preview and transparent exports.
 *
 * @param scene - Active study scene bounds/scale
 * @param viewport - Zoom and pan settings (defaults to unzoomed center)
 * @returns Configured `WorldCamera`
 */
export function buildStudyCamera(
  scene: Pick<ArtistStudySceneData, "actor" | "center" | "scale">,
  viewport: ArtistViewportState = DEFAULT_ARTIST_VIEWPORT,
): WorldCamera {
  return {
    deadzoneHeight: 0,
    deadzoneWidth: 0,
    lerpX: 1,
    lerpY: 1,
    pixelsPerUnit: scene.scale,
    roundPixels: false,
    x: scene.center + viewport.panX,
    y: (scene.actor ? 0.25 : 0.6) + viewport.panY,
    zoom: clampArtistZoom(viewport.zoom),
  };
}

/**
 * Resolves effective layer visibility with `solo` actor hiding and `exportMode`
 * guarantees (`debug` is NEVER baked into transparent exports).
 *
 * @param layers - Requested layer toggle state
 * @param solo - Whether actor isolation ("Hide actors") is active
 * @param exportMode - True when rendering a transparent PNG or sprite sheet
 * @returns Effective layer visibility map
 */
export function resolveEffectiveLayerVisibility(
  layers: ArtistLayerVisibility = DEFAULT_ARTIST_LAYER_VISIBILITY,
  solo = false,
  exportMode = false,
): ArtistLayerVisibility {
  return {
    ...layers,
    actors: solo ? false : layers.actors,
    debug: exportMode ? false : layers.debug,
  };
}

/**
 * Filters `PowerVisualCue` items by the active artist render layer map.
 *
 * @param cues - All visual cues from `gameplay.powerLab`
 * @param layers - Effective layer visibility
 * @returns Only cues belonging to visible layers
 */
export function filterVisualCuesForLayers(
  cues: readonly PowerVisualCue[],
  layers: ArtistLayerVisibility,
): PowerVisualCue[] {
  return cues.filter((cue) => Boolean(layers[cue.layer]));
}

/**
 * Computes normalized onion-skin ghost frame indices around `currentFrame`.
 *
 * @param currentFrame - Active frame index
 * @param totalFrames - Total frame count in the study
 * @param config - Onion skin configuration
 * @returns Ordered ghost descriptors with distance and alpha
 */
export function getOnionSkinFrameOffsets(
  currentFrame: number,
  totalFrames: number,
  config: OnionSkinConfig,
): Array<{ alpha: number; direction: "next" | "prev"; frameIndex: number }> {
  if (!config.enabled || totalFrames <= 1) return [];
  const baseOpacity = Math.max(0.05, Math.min(0.85, config.opacity));
  const out: Array<{
    alpha: number;
    direction: "next" | "prev";
    frameIndex: number;
  }> = [];

  const prevCount = Math.max(0, Math.min(4, Math.floor(config.prevFrames)));
  for (let d = prevCount; d >= 1; d -= 1) {
    const idx = currentFrame - d;
    if (idx < 0) continue;
    out.push({
      alpha: Number((baseOpacity / d).toFixed(3)),
      direction: "prev",
      frameIndex: idx,
    });
  }

  const nextCount = Math.max(0, Math.min(4, Math.floor(config.nextFrames)));
  for (let d = 1; d <= nextCount; d += 1) {
    const idx = currentFrame + d;
    if (idx >= totalFrames) continue;
    out.push({
      alpha: Number((baseOpacity / d).toFixed(3)),
      direction: "next",
      frameIndex: idx,
    });
  }

  return out;
}

/**
 * Computes world- and screen-space contact and pivot markers for the active frame.
 * Used exclusively by the non-exported guide overlay and unit tests.
 *
 * @param scene - Study scene metadata
 * @param frame - Active gameplay state frame
 * @param camera - Active study camera
 * @param width - Logical viewport width in CSS pixels
 * @param height - Logical viewport height in CSS pixels
 * @param pivot - Optional normalized frame pivot
 * @returns Contact & pivot marker descriptors
 */
export function collectContactMarkers(
  scene: ArtistStudySceneData,
  frame: GameplayState,
  camera: WorldCamera,
  width: number,
  height: number,
  pivot?: ArtistAnchorPoint,
): ContactMarkerDescriptor[] {
  const markers: ContactMarkerDescriptor[] = [];
  const originSp = worldToScreen(ORIGIN, camera, width, height);
  markers.push({
    kind: "origin",
    label: pivot
      ? `Pivot (${pivot.x.toFixed(2)}, ${pivot.y.toFixed(2)})`
      : "Origin (0, 0)",
    screenX: originSp.x,
    screenY: originSp.y,
    worldX: 0,
    worldY: 0,
  });

  if (scene.actor) {
    const actor = frame.studyPosition ?? ORIGIN;
    const projected = worldToScreen(actor, camera, width, height);
    markers.push({
      kind: "actor-pivot",
      label: "Actor",
      screenX: projected.x,
      screenY: projected.y,
      worldX: actor.x,
      worldY: actor.y,
    });
  }

  for (const enemy of frame.enemies) {
    const sp = worldToScreen(enemy.position, camera, width, height);
    markers.push({
      kind: enemy.hitFlashSeconds > 0 ? "contact" : "target-pivot",
      label:
        enemy.hitFlashSeconds > 0
          ? `Contact (${enemy.position.x.toFixed(1)}, ${enemy.position.y.toFixed(1)})`
          : `Target (${enemy.position.x.toFixed(1)}, ${enemy.position.y.toFixed(1)})`,
      screenX: sp.x,
      screenY: sp.y,
      worldX: enemy.position.x,
      worldY: enemy.position.y,
    });
  }

  return markers;
}

/**
 * Draws the filtered transparent art layers for a single frame onto `ctx`.
 * Never paints backdrop fills, grids, rulers, HUD text, or debug markers when
 * `exportMode` is true.
 */
function paintArtLayersForGameplay(
  ctx: CanvasRenderingContext2D,
  scene: ArtistStudySceneData,
  g: GameplayState,
  frameIndex: number,
  camera: WorldCamera,
  width: number,
  height: number,
  image: HTMLImageElement | null,
  effectiveLayers: ArtistLayerVisibility,
  solo: boolean,
  hideHud: boolean,
): void {
  const t = frameIndex / STUDY_FPS;
  const view = [camera, width, height] as const;

  if (effectiveLayers.status) {
    drawGroundHazards(ctx, g.groundHazards, ...view, t);
    drawActiveAuras(ctx, g.activeAuras, g.studyPosition ?? ORIGIN, ...view, t);
  }

  if (effectiveLayers.actors) {
    for (const item of g.itemPickups) {
      drawItemPickup(ctx, item, { x: 20, y: 20 }, ...view, t);
    }
    if (!solo || !scene.actor) {
      for (const enemy of g.enemies) {
        canvasRenderer.drawEnemy(ctx, enemy, ...view, t, hideHud);
      }
    }
    for (const companion of g.companions) {
      drawCompanion(ctx, companion, ...view, t, g.studyPosition ?? ORIGIN);
    }
    if (scene.actor) {
      drawCharacterEvolutionFlair(
        ctx,
        g,
        g.studyPosition ?? ORIGIN,
        ...view,
        t,
      );
      const p = worldToScreen(g.studyPosition ?? ORIGIN, ...view);
      const size = scene.scale * camera.zoom * 1.44;
      const leapHeight = g.powerLab?.activeLeap?.active
        ? g.powerLab.activeLeap.height
        : 0;
      const liftPx = leapHeight * scene.scale * camera.zoom * 0.65;
      const isPhasing =
        (g.powerLab?.movementForm.phaseRemainingSeconds ?? 0) > 0;
      const isBurrowed = Boolean(
        g.powerLab?.activeBurrow?.active &&
          g.powerLab.activeBurrow.visualTheme !== "quake" &&
          g.powerLab.activeBurrow.visualTheme !== "obelisk",
      );
      if (liftPx > 1) {
        ctx.save();
        ctx.fillStyle = "rgba(38, 51, 73, 0.25)";
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + 4, size * 0.34, size * 0.14, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      if (!isBurrowed && image && image.naturalWidth > 0) {
        ctx.save();
        if (isPhasing) ctx.globalAlpha = 0.55;
        ctx.drawImage(
          image,
          p.x - size / 2,
          p.y - size * 0.9 - liftPx,
          size,
          size,
        );
        ctx.restore();
      }
    }
  } else if (!solo && !scene.actor) {
    for (const enemy of g.enemies) {
      canvasRenderer.drawEnemy(ctx, enemy, ...view, t, hideHud);
    }
  }

  if (effectiveLayers.dissipation && !solo) {
    for (const dying of g.dyingEnemies) {
      drawDyingEnemy(ctx, dying, ...view, t);
    }
  }

  if (
    effectiveLayers.cast ||
    effectiveLayers.hit ||
    effectiveLayers.charge ||
    effectiveLayers.dissipation
  ) {
    const filteredEffects = g.activeEffects.filter((eff) => {
      if (eff.kind === "slash" || eff.kind === "nova") {
        return effectiveLayers.cast;
      }
      if (eff.kind === "levelup") {
        return effectiveLayers.charge || effectiveLayers.hit;
      }
      if (eff.kind === "death") {
        return effectiveLayers.dissipation;
      }
      return effectiveLayers.hit;
    });
    drawAttackEffects(ctx, filteredEffects, ...view);
  }

  if (g.powerLab) {
    const filteredCues = filterVisualCuesForLayers(
      g.powerLab.visualCues,
      effectiveLayers,
    );
    const shouldDrawAirborneOrStatus =
      effectiveLayers.status || effectiveLayers.hit || effectiveLayers.debug;
    const maskedGameplay: GameplayState = {
      ...g,
      enemies: shouldDrawAirborneOrStatus ? g.enemies : [],
      powerLab: {
        ...g.powerLab,
        enemyRuntime: effectiveLayers.status
          ? g.powerLab.enemyRuntime
          : Object.fromEntries(
              Object.entries(g.powerLab.enemyRuntime).map(([id, rt]) => [
                id,
                {
                  ...rt,
                  airborne: effectiveLayers.hit ? rt.airborne : null,
                  extendedStatuses: [],
                },
              ]),
            ),
        visualCues: filteredCues,
      },
    };
    canvasRenderer.drawPowerLabVisualCues(
      ctx,
      maskedGameplay,
      ...view,
      hideHud,
    );
  }

  if (effectiveLayers.travel || effectiveLayers.trail) {
    const projectiles = effectiveLayers.travel
      ? g.playerProjectiles
      : g.playerProjectiles.map((proj) => ({ ...proj, radius: 0.01 }));
    if (effectiveLayers.travel) {
      drawPlayerProjectiles(ctx, projectiles, ...view, t);
      drawEnemyProjectiles(ctx, g.projectiles, ...view);
    } else if (effectiveLayers.trail) {
      for (const proj of g.playerProjectiles) {
        const sp = worldToScreen(proj.position, ...view);
        const speed = Math.hypot(proj.velocity.x, proj.velocity.y) || 1;
        const dirX = proj.velocity.x / speed;
        const dirY = -proj.velocity.y / speed;
        ctx.save();
        ctx.strokeStyle = proj.color;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y);
        ctx.lineTo(sp.x - dirX * 26, sp.y - dirY * 26);
        ctx.stroke();
        ctx.restore();
      }
    }
  }
}

/**
 * Draws non-exported guide overlays (world-unit scale ruler and contact/pivot markers).
 * Only called during interactive preview — NEVER during transparent PNG/sheet export.
 */
function paintGuideOverlays(
  ctx: CanvasRenderingContext2D,
  scene: ArtistStudySceneData,
  frame: GameplayState,
  camera: WorldCamera,
  width: number,
  height: number,
  guides: ArtistGuidesConfig | undefined,
  showDebugBounds: boolean,
  displayFlags?: Partial<ArenaDisplayFlags>,
): void {
  const ppu = camera.pixelsPerUnit * camera.zoom;

  if (displayFlags?.showHitboxes) {
    ctx.save();
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = "rgba(220, 38, 38, 0.85)";
    for (const enemy of frame.enemies) {
      const sp = worldToScreen(enemy.position, camera, width, height);
      const arch = ENEMY_ARCHETYPES[enemy.kind];
      const r = arch.radius * ppu * (enemy.isAlpha ? 1.28 : 1);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, Math.max(4, r), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(2, 132, 199, 0.85)";
    for (const proj of frame.playerProjectiles) {
      const sp = worldToScreen(proj.position, camera, width, height);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, Math.max(3, proj.radius * ppu), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  if (displayFlags?.showPaths) {
    ctx.save();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = "rgba(217, 119, 6, 0.9)";
    for (const enemy of frame.enemies) {
      const vx = enemy.velocity.x;
      const vy = enemy.velocity.y;
      if (Math.hypot(vx, vy) < 0.01) continue;
      const start = worldToScreen(enemy.position, camera, width, height);
      const end = worldToScreen(
        { x: enemy.position.x + vx * 0.6, y: enemy.position.y + vy * 0.6 },
        camera,
        width,
        height,
      );
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(14, 165, 233, 0.9)";
    for (const proj of frame.playerProjectiles) {
      const vx = proj.velocity.x;
      const vy = proj.velocity.y;
      if (Math.hypot(vx, vy) < 0.01) continue;
      const start = worldToScreen(proj.position, camera, width, height);
      const end = worldToScreen(
        { x: proj.position.x + vx * 0.25, y: proj.position.y + vy * 0.25 },
        camera,
        width,
        height,
      );
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (guides?.showContactMarkers || showDebugBounds) {
    const markers = collectContactMarkers(scene, frame, camera, width, height);
    ctx.save();
    for (const marker of markers) {
      const color =
        marker.kind === "contact"
          ? "#ef4444"
          : marker.kind === "origin" || marker.kind === "actor-pivot"
            ? "#2563eb"
            : "#d97706";
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(marker.screenX - 7, marker.screenY);
      ctx.lineTo(marker.screenX + 7, marker.screenY);
      ctx.moveTo(marker.screenX, marker.screenY - 7);
      ctx.lineTo(marker.screenX, marker.screenY + 7);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(marker.screenX, marker.screenY, 2.2, 0, Math.PI * 2);
      ctx.fill();
      if (marker.kind === "origin" || marker.kind === "contact") {
        ctx.font = "600 9px system-ui, sans-serif";
        ctx.fillText(marker.label, marker.screenX + 9, marker.screenY - 6);
      }
    }
    ctx.restore();
  }

  if (guides?.showScaleRuler) {
    const oneUnitPx = ppu;
    const barY = height - 18;
    const startX = 16;
    const endX = Math.min(width - 16, startX + oneUnitPx);
    ctx.save();
    ctx.strokeStyle = "rgba(38, 51, 73, 0.85)";
    ctx.fillStyle = "rgba(255, 253, 248, 0.85)";
    ctx.lineWidth = 2;
    ctx.fillRect(startX - 4, barY - 14, Math.max(66, endX - startX + 12), 20);
    ctx.beginPath();
    ctx.moveTo(startX, barY);
    ctx.lineTo(endX, barY);
    ctx.moveTo(startX, barY - 4);
    ctx.lineTo(startX, barY + 3);
    ctx.moveTo(endX, barY - 4);
    ctx.lineTo(endX, barY + 3);
    ctx.stroke();
    ctx.fillStyle = "#263349";
    ctx.font = "700 9px system-ui, sans-serif";
    ctx.fillText(
      `1.0u (${Math.round(oneUnitPx)}px @ ${camera.zoom.toFixed(1)}x)`,
      startX,
      barY - 6,
    );
    ctx.restore();
  }
}

/**
 * Paints one frame of a study scene onto a 2D canvas context.
 * Guarantees strict separation between transparent exported art layers and
 * non-exported UI guides (grid, backdrop, ruler, contact markers, onion skin).
 *
 * @param canvas - Target canvas element
 * @param scene - Study scene containing frames and camera bounds
 * @param frameIndex - Frame index to paint
 * @param options - Layer visibility, zoom/pan, onion skin, guides, and `exportMode`
 */
export function paintStudyFrame(
  canvas: HTMLCanvasElement,
  scene: ArtistStudySceneData,
  frameIndex: number,
  options: PaintStudyFrameOptions = {},
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const width = options.width ?? STUDY_CANVAS_WIDTH;
  const height = options.height ?? STUDY_CANVAS_HEIGHT;
  const pixelRatio = options.pixelRatio ?? 2;

  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const frame = scene.frames[frameIndex];
  if (!frame) return;

  const exportMode = options.exportMode ?? false;
  const solo = options.solo ?? false;
  const hideHud = exportMode || solo;
  const camera = buildStudyCamera(scene, options.viewport);
  const effectiveLayers = resolveEffectiveLayerVisibility(
    options.layers,
    solo,
    exportMode,
  );

  // Onion-skin ghost frames are preview-only and never baked into transparent exports.
  if (!exportMode && options.onionSkin?.enabled) {
    const ghosts = getOnionSkinFrameOffsets(
      frameIndex,
      scene.frames.length,
      options.onionSkin,
    );
    for (const ghost of ghosts) {
      const ghostFrame = scene.frames[ghost.frameIndex];
      if (!ghostFrame) continue;
      ctx.save();
      ctx.globalAlpha = ghost.alpha;
      paintArtLayersForGameplay(
        ctx,
        scene,
        ghostFrame,
        ghost.frameIndex,
        camera,
        width,
        height,
        options.image ?? null,
        effectiveLayers,
        solo,
        hideHud,
      );
      ctx.restore();
    }
  }

  // Primary art layer pass (transparent background, no HUD/grid/ruler).
  paintArtLayersForGameplay(
    ctx,
    scene,
    frame,
    frameIndex,
    camera,
    width,
    height,
    options.image ?? null,
    effectiveLayers,
    solo,
    hideHud,
  );

  // Guide and Arena diagnostic overlays are strictly omitted when exporting transparent PNGs or sprite sheets.
  if (
    !exportMode &&
    (options.guides ||
      options.displayFlags?.showHitboxes ||
      options.displayFlags?.showPaths)
  ) {
    paintGuideOverlays(
      ctx,
      scene,
      frame,
      camera,
      width,
      height,
      options.guides,
      effectiveLayers.debug,
      options.displayFlags,
    );
  }
}
