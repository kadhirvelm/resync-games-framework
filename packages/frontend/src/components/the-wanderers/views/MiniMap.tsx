"use client";

import type { MutableRefObject } from "react";
import { useEffect, useRef } from "react";
import {
  DEFAULT_FOG_REVEAL_RADIUS,
  type FogOfWarState,
  isPointExplored,
} from "../logic/fogOfWar";
import type { WandererState, WorldCamera } from "../logic/wandererSimulation";
import type { WorldMapData } from "../logic/worldMap";
import styles from "../TheWanderersExperience.module.scss";

interface MiniMapProps {
  cameraRef: MutableRefObject<WorldCamera>;
  exploredPercent: number;
  fogRef: MutableRefObject<FogOfWarState>;
  onNavigate: (worldPoint: { x: number; y: number }) => void;
  regionName: string;
  stateRef: MutableRefObject<WandererState>;
  viewportSizeRef: MutableRefObject<{ height: number; width: number }>;
  world: WorldMapData;
}

const MINIMAP_WIDTH = 176;
const MINIMAP_HEIGHT = 132;

/**
 * Projects a world coordinate into minimap canvas CSS pixels.
 * @param point - World coordinate
 * @param world - Full world bounds
 * @returns Pixel coordinate on the minimap
 */
function toMapPx(
  point: { x: number; y: number },
  world: WorldMapData,
): { x: number; y: number } {
  const { bounds } = world;
  const xRatio = (point.x - bounds.minX) / (bounds.maxX - bounds.minX);
  const yRatio = (bounds.maxY - point.y) / (bounds.maxY - bounds.minY);
  return {
    x: xRatio * MINIMAP_WIDTH,
    y: yRatio * MINIMAP_HEIGHT,
  };
}

/**
 * Pre-renders the static sketchbook terrain into an offscreen canvas so the
 * per-frame minimap loop only composites fog, markers, and the camera box.
 */
function renderStaticWorldLayer(world: WorldMapData): HTMLCanvasElement {
  const offscreen = document.createElement("canvas");
  offscreen.width = MINIMAP_WIDTH;
  offscreen.height = MINIMAP_HEIGHT;
  const ctx = offscreen.getContext("2d");
  if (!ctx) return offscreen;

  const scaleX = MINIMAP_WIDTH / (world.bounds.maxX - world.bounds.minX);
  const scaleY = MINIMAP_HEIGHT / (world.bounds.maxY - world.bounds.minY);

  // Parchment base
  ctx.fillStyle = "#efe8d4";
  ctx.fillRect(0, 0, MINIMAP_WIDTH, MINIMAP_HEIGHT);

  // Biome washes
  for (const patch of world.meadowPatches) {
    const p = toMapPx(patch, world);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(-patch.rotation);
    ctx.fillStyle = patch.color;
    ctx.beginPath();
    ctx.ellipse(
      0,
      0,
      patch.radiusX * scaleX,
      patch.radiusY * scaleY,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.restore();
  }

  // Trails
  ctx.strokeStyle = "rgba(148, 118, 78, 0.55)";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const path of world.paths) {
    if (path.points.length < 2) continue;
    ctx.lineWidth = Math.max(2, path.width * scaleX * 1.15);
    ctx.beginPath();
    path.points.forEach((pt, idx) => {
      const mp = toMapPx(pt, world);
      if (idx === 0) ctx.moveTo(mp.x, mp.y);
      else ctx.lineTo(mp.x, mp.y);
    });
    ctx.stroke();
  }

  // Pond & wooden bridge
  const pondPx = toMapPx(world.pond.center, world);
  ctx.fillStyle = "#76b7d6";
  ctx.beginPath();
  ctx.ellipse(
    pondPx.x,
    pondPx.y,
    world.pond.radiusX * scaleX,
    world.pond.radiusY * scaleY,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  const bridgeCenter = toMapPx(world.bridge, world);
  ctx.fillStyle = "#b0895c";
  ctx.fillRect(
    bridgeCenter.x - (world.bridge.width * scaleX) / 2,
    bridgeCenter.y - (world.bridge.height * scaleY) / 2,
    world.bridge.width * scaleX,
    world.bridge.height * scaleY,
  );

  // Trees as soft canopy dots
  ctx.fillStyle = "rgba(63, 112, 74, 0.58)";
  for (const prop of world.props) {
    if (prop.kind !== "tree" && prop.kind !== "pine") continue;
    const pp = toMapPx(prop, world);
    ctx.beginPath();
    ctx.arc(pp.x, pp.y, 1.9, 0, Math.PI * 2);
    ctx.fill();
  }

  return offscreen;
}

/**
 * Stamps soft feathered cutouts into the offscreen parchment fog layer so
 * only previously explored terrain is visible on the minimap.
 */
function paintFogMask(
  fogCtx: CanvasRenderingContext2D,
  fog: FogOfWarState,
  world: WorldMapData,
): void {
  const scaleX = MINIMAP_WIDTH / (world.bounds.maxX - world.bounds.minX);
  const scaleY = MINIMAP_HEIGHT / (world.bounds.maxY - world.bounds.minY);
  const cellW = MINIMAP_WIDTH / fog.cols;
  const cellH = MINIMAP_HEIGHT / fog.rows;

  fogCtx.globalCompositeOperation = "source-over";
  fogCtx.clearRect(0, 0, MINIMAP_WIDTH, MINIMAP_HEIGHT);

  // Light parchment fog shroud across unexplored regions
  fogCtx.fillStyle = "rgba(230, 222, 202, 0.92)";
  fogCtx.fillRect(0, 0, MINIMAP_WIDTH, MINIMAP_HEIGHT);

  // Softly punch out every explored cell
  fogCtx.globalCompositeOperation = "destination-out";
  const brushR = Math.max(cellW, cellH) * 1.45;

  for (let row = 0; row < fog.rows; row += 1) {
    for (let col = 0; col < fog.cols; col += 1) {
      if (fog.cells[row * fog.cols + col] !== 1) continue;
      const cx = (col + 0.5) * cellW;
      const cy = (row + 0.5) * cellH;
      const gradient = fogCtx.createRadialGradient(
        cx,
        cy,
        brushR * 0.35,
        cx,
        cy,
        brushR,
      );
      gradient.addColorStop(0, "rgba(0, 0, 0, 1)");
      gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
      fogCtx.fillStyle = gradient;
      fogCtx.beginPath();
      fogCtx.arc(cx, cy, brushR, 0, Math.PI * 2);
      fogCtx.fill();
    }
  }

  fogCtx.globalCompositeOperation = "source-over";
  // Keep subtle paper grain dots on unexplored regions for sketchbook charm
  fogCtx.fillStyle = "rgba(120, 108, 86, 0.08)";
  for (let x = 2; x < world.bounds.maxX - world.bounds.minX; x += 6) {
    for (let y = 2; y < world.bounds.maxY - world.bounds.minY; y += 6) {
      const worldPt = {
        x: world.bounds.minX + x,
        y: world.bounds.minY + y,
      };
      if (isPointExplored(fog, worldPt)) continue;
      fogCtx.beginPath();
      fogCtx.arc(x * scaleX, MINIMAP_HEIGHT - y * scaleY, 0.9, 0, Math.PI * 2);
      fogCtx.fill();
    }
  }
}

/**
 * Compact bottom-right minimap with light parchment fog of war so only
 * previously explored parts of the sketchbook world are revealed.
 * @param props - World layout, fog mask ref, camera ref, region name, and click handler
 * @returns Framed interactive minimap widget
 */
export function MiniMap({
  cameraRef,
  exploredPercent,
  fogRef,
  onNavigate,
  regionName,
  stateRef,
  viewportSizeRef,
  world,
}: MiniMapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = MINIMAP_WIDTH * dpr;
    canvas.height = MINIMAP_HEIGHT * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const worldLayer = renderStaticWorldLayer(world);
    const fogLayer = document.createElement("canvas");
    fogLayer.width = MINIMAP_WIDTH;
    fogLayer.height = MINIMAP_HEIGHT;
    const fogCtx = fogLayer.getContext("2d");
    let lastExploredCount = -1;
    let lastDrawTime = 0;
    let lastMiniSig = "";
    let frameId = 0;

    const scaleX = MINIMAP_WIDTH / (world.bounds.maxX - world.bounds.minX);

    const draw = (now: number) => {
      if (document.hidden || now - lastDrawTime < 66) {
        frameId = window.requestAnimationFrame(draw);
        return;
      }
      const state = stateRef.current;
      const camera = cameraRef.current;
      const view = viewportSizeRef.current;
      const fog = fogRef.current;

      const sig = `${state.position.x.toFixed(1)}|${state.position.y.toFixed(1)}|${camera.x.toFixed(1)}|${camera.y.toFixed(1)}|${fog.exploredCount}|${view.width}|${view.height}`;
      if (sig === lastMiniSig) {
        frameId = window.requestAnimationFrame(draw);
        return;
      }
      lastDrawTime = now;
      lastMiniSig = sig;

      // Re-paint the offscreen fog mask only when new terrain is revealed
      if (fogCtx && fog.exploredCount !== lastExploredCount) {
        lastExploredCount = fog.exploredCount;
        paintFogMask(fogCtx, fog, world);
      }

      // Draw full static map, then soft fog over unexplored regions
      ctx.drawImage(worldLayer, 0, 0);
      ctx.drawImage(fogLayer, 0, 0);

      // Show landmark pins only after discovering them
      for (const landmark of world.landmarks) {
        if (!isPointExplored(fog, landmark.point)) continue;
        const lp = toMapPx(landmark.point, world);
        ctx.fillStyle = landmark.color;
        ctx.strokeStyle = "#fffdf8";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(lp.x, lp.y, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Recent walked breadcrumb trail
      if (state.trail.length > 1) {
        ctx.strokeStyle = "rgba(74, 120, 194, 0.5)";
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        state.trail.forEach((pt, idx) => {
          const mp = toMapPx(pt, world);
          if (idx === 0) ctx.moveTo(mp.x, mp.y);
          else ctx.lineTo(mp.x, mp.y);
        });
        ctx.stroke();
      }

      // Active target marker
      const distToTarget = Math.hypot(
        state.target.x - state.position.x,
        state.target.y - state.position.y,
      );
      if (distToTarget > 0.35 && state.activity !== "dodging") {
        const tp = toMapPx(state.target, world);
        ctx.strokeStyle = "rgba(232, 106, 66, 0.9)";
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(tp.x, tp.y, 3.4, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Subtle sight radius ring around the player
      const playerPx = toMapPx(state.position, world);
      ctx.strokeStyle = "rgba(37, 99, 235, 0.18)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(
        playerPx.x,
        playerPx.y,
        DEFAULT_FOG_REVEAL_RADIUS * scaleX,
        0,
        Math.PI * 2,
      );
      ctx.stroke();

      // Zoomed camera viewport box
      const effectiveScale = Math.max(1, camera.pixelsPerUnit * camera.zoom);
      const halfViewW = view.width / (2 * effectiveScale);
      const halfViewH = view.height / (2 * effectiveScale);
      const topLeft = toMapPx(
        { x: camera.x - halfViewW, y: camera.y + halfViewH },
        world,
      );
      const bottomRight = toMapPx(
        { x: camera.x + halfViewW, y: camera.y - halfViewH },
        world,
      );
      ctx.strokeStyle = "rgba(31, 41, 55, 0.48)";
      ctx.lineWidth = 1;
      ctx.strokeRect(
        topLeft.x,
        topLeft.y,
        bottomRight.x - topLeft.x,
        bottomRight.y - topLeft.y,
      );

      // Player marker
      ctx.fillStyle = "#2563eb";
      ctx.strokeStyle = "#fffdf8";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(playerPx.x, playerPx.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      frameId = window.requestAnimationFrame(draw);
    };

    frameId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [cameraRef, fogRef, stateRef, viewportSizeRef, world]);

  /**
   * Clicking anywhere on the minimap sends the character to that world point.
   * @param event - Mouse click on the minimap canvas
   */
  const handleClick = (event: React.MouseEvent<HTMLCanvasElement>): void => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const xRatio = (event.clientX - rect.left) / rect.width;
    const yRatio = (event.clientY - rect.top) / rect.height;
    const worldX =
      world.bounds.minX + xRatio * (world.bounds.maxX - world.bounds.minX);
    const worldY =
      world.bounds.maxY - yRatio * (world.bounds.maxY - world.bounds.minY);
    onNavigate({ x: worldX, y: worldY });
  };

  return (
    <aside aria-label="World minimap" className={styles.minimapCard}>
      <div className={styles.minimapHeader}>
        <span className={styles.minimapRegion}>{regionName}</span>
        <span className={styles.minimapMeta}>
          <span className={styles.minimapExplored}>{exploredPercent}%</span>
          <span aria-hidden="true" className={styles.minimapCompass}>
            N
          </span>
        </span>
      </div>
      <canvas
        aria-label="Fog-of-war minimap of the sketchbook world. Click to travel."
        className={styles.minimapCanvas}
        height={MINIMAP_HEIGHT}
        onClick={handleClick}
        ref={canvasRef}
        width={MINIMAP_WIDTH}
      />
    </aside>
  );
}
