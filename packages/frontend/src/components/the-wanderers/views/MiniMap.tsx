"use client";

import { X } from "lucide-react";
import type { MutableRefObject } from "react";
import { memo, useEffect, useRef, useState } from "react";
import type { CoopPartyMember } from "../logic/coopMultiplayer";
import {
  DEFAULT_FOG_REVEAL_RADIUS,
  type FogOfWarState,
  isPointExplored,
} from "../logic/fogOfWar";
import { type GameplayState, isBossDormant } from "../logic/gameplayLoop";
import type { WandererState, WorldCamera } from "../logic/wandererSimulation";
import {
  getDividerGateCenter,
  getZoneForPoint,
  getZoneTerrainTheme,
  isDividerGateUnlocked,
  WILDS_DIVIDER_GATES,
  type WorldMapData,
} from "../logic/worldMap";
import styles from "../TheWanderersExperience.module.scss";

interface MiniMapProps {
  cameraRef: MutableRefObject<WorldCamera>;
  exploredPercent: number;
  fogRef: MutableRefObject<FogOfWarState>;
  gameplayRef?: MutableRefObject<GameplayState>;
  onNavigate: (worldPoint: { x: number; y: number }) => void;
  regionName: string;
  stateRef: MutableRefObject<WandererState>;
  teammatesRef?: MutableRefObject<CoopPartyMember[]>;
  viewportSizeRef: MutableRefObject<{ height: number; width: number }>;
  world: WorldMapData;
}

const DEFAULT_MINIMAP_WIDTH = 176;
const DEFAULT_MINIMAP_HEIGHT = 132;
const LINEAR_MINIMAP_WIDTH = 264;
const LINEAR_MINIMAP_HEIGHT = 64;

/**
 * Returns minimap pixel dimensions matched to the active world shape.
 */
function getMinimapSize(world: WorldMapData): {
  height: number;
  width: number;
} {
  if (world.corridorBounds) {
    return { height: LINEAR_MINIMAP_HEIGHT, width: LINEAR_MINIMAP_WIDTH };
  }
  return { height: DEFAULT_MINIMAP_HEIGHT, width: DEFAULT_MINIMAP_WIDTH };
}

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
  const { height, width } = getMinimapSize(world);
  const xRatio = (point.x - bounds.minX) / (bounds.maxX - bounds.minX);
  const yRatio = (bounds.maxY - point.y) / (bounds.maxY - bounds.minY);
  return {
    x: xRatio * width,
    y: yRatio * height,
  };
}

/**
 * Pre-renders the static sketchbook terrain into an offscreen canvas at
 * `rasterScale` (matching modal/DPR pixel density) so enlarged maps stay razor-sharp.
 */
function renderStaticWorldLayer(
  world: WorldMapData,
  rasterScale = 1,
): HTMLCanvasElement {
  const { height: mapH, width: mapW } = getMinimapSize(world);
  const offscreen = document.createElement("canvas");
  offscreen.width = Math.round(mapW * rasterScale);
  offscreen.height = Math.round(mapH * rasterScale);
  const ctx = offscreen.getContext("2d", { alpha: false });
  if (!ctx) return offscreen;
  ctx.setTransform(rasterScale, 0, 0, rasterScale, 0, 0);

  const scaleX = mapW / (world.bounds.maxX - world.bounds.minX);
  const scaleY = mapH / (world.bounds.maxY - world.bounds.minY);

  // Parchment base
  ctx.fillStyle = "#efe8d4";
  ctx.fillRect(0, 0, mapW, mapH);

  if (world.zoneCells && world.zoneCells.length > 0) {
    // Distinct zone fills + clipped biome-tinted trails matching the main map
    for (const cell of world.zoneCells) {
      if (cell.polygon.length < 3) continue;
      const theme = getZoneTerrainTheme(cell.landmark.zoneStyle);
      ctx.save();
      ctx.beginPath();
      cell.polygon.forEach((pt, idx) => {
        const mp = toMapPx(pt, world);
        if (idx === 0) ctx.moveTo(mp.x, mp.y);
        else ctx.lineTo(mp.x, mp.y);
      });
      ctx.closePath();
      ctx.fillStyle = cell.landmark.fillColor ?? theme.baseFill;
      ctx.fill();

      ctx.clip();
      ctx.strokeStyle = theme.trailColor;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const path of world.paths) {
        if (path.points.length < 2) continue;
        ctx.lineWidth = Math.max(1.8, path.width * scaleX * 1.15);
        ctx.beginPath();
        path.points.forEach((pt, idx) => {
          const mp = toMapPx(pt, world);
          if (idx === 0) ctx.moveTo(mp.x, mp.y);
          else ctx.lineTo(mp.x, mp.y);
        });
        ctx.stroke();
      }
      ctx.restore();
    }

    for (const cell of world.zoneCells) {
      if (cell.polygon.length < 3) continue;
      const theme = getZoneTerrainTheme(cell.landmark.zoneStyle);
      ctx.beginPath();
      cell.polygon.forEach((pt, idx) => {
        const mp = toMapPx(pt, world);
        if (idx === 0) ctx.moveTo(mp.x, mp.y);
        else ctx.lineTo(mp.x, mp.y);
      });
      ctx.closePath();
      ctx.strokeStyle = cell.landmark.borderColor ?? theme.borderColor;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    if (world.corridorBounds) {
      const corr = world.corridorBounds;
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 1.6;
      if (world.rooms && world.rooms.length > 0) {
        const firstRoom = world.rooms[0];
        const lastRoom = world.rooms[world.rooms.length - 1];
        for (const room of world.rooms) {
          const tl = toMapPx({ x: room.minX, y: room.maxY }, world);
          const tr = toMapPx({ x: room.maxX, y: room.maxY }, world);
          const bl = toMapPx({ x: room.minX, y: room.minY }, world);
          const br = toMapPx({ x: room.maxX, y: room.minY }, world);
          ctx.beginPath();
          ctx.moveTo(tl.x, tl.y);
          ctx.lineTo(tr.x, tr.y);
          ctx.moveTo(bl.x, bl.y);
          ctx.lineTo(br.x, br.y);
          ctx.stroke();
        }
        if (firstRoom) {
          const ft = toMapPx({ x: firstRoom.minX, y: firstRoom.maxY }, world);
          const fb = toMapPx({ x: firstRoom.minX, y: firstRoom.minY }, world);
          ctx.beginPath();
          ctx.moveTo(ft.x, ft.y);
          ctx.lineTo(fb.x, fb.y);
          ctx.stroke();
        }
        if (lastRoom) {
          const lt = toMapPx({ x: lastRoom.maxX, y: lastRoom.maxY }, world);
          const lb = toMapPx({ x: lastRoom.maxX, y: lastRoom.minY }, world);
          ctx.beginPath();
          ctx.moveTo(lt.x, lt.y);
          ctx.lineTo(lb.x, lb.y);
          ctx.stroke();
        }
      } else {
        const tl = toMapPx({ x: corr.minX, y: corr.maxY }, world);
        const br = toMapPx({ x: corr.maxX, y: corr.minY }, world);
        ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
      }

      if (world.hasLinearWalls) {
        for (const gate of WILDS_DIVIDER_GATES) {
          const pSouth = toMapPx({ x: gate.wallX, y: gate.minY }, world);
          const pDoorS = toMapPx(
            { x: gate.wallX, y: gate.centerY - gate.halfWidth },
            world,
          );
          const pDoorN = toMapPx(
            { x: gate.wallX, y: gate.centerY + gate.halfWidth },
            world,
          );
          const pNorth = toMapPx({ x: gate.wallX, y: gate.maxY }, world);
          ctx.beginPath();
          ctx.moveTo(pSouth.x, pSouth.y);
          ctx.lineTo(pDoorS.x, pDoorS.y);
          ctx.moveTo(pDoorN.x, pDoorN.y);
          ctx.lineTo(pNorth.x, pNorth.y);
          ctx.stroke();
        }
        for (const wall of world.interiorWalls ?? []) {
          const a = toMapPx(wall.from, world);
          const b = toMapPx(wall.to, world);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
    }
  } else {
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

  // Biome-matched prop dots (trees, basalt spires, frost crystals)
  for (const prop of world.props) {
    if (
      prop.kind !== "tree" &&
      prop.kind !== "pine" &&
      prop.kind !== "crystal" &&
      prop.kind !== "pillar"
    ) {
      continue;
    }
    const zone = world.zoneCells ? getZoneForPoint(prop, world) : undefined;
    let dotColor = "rgba(54, 105, 49, 0.62)";
    if (zone?.biomeElement === "fire") dotColor = "rgba(168, 54, 24, 0.62)";
    else if (zone?.biomeElement === "frost")
      dotColor = "rgba(29, 111, 158, 0.6)";
    ctx.fillStyle = dotColor;
    const pp = toMapPx(prop, world);
    ctx.beginPath();
    ctx.arc(pp.x, pp.y, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  return offscreen;
}

/**
 * Pre-renders a single feathered radial cutout brush canvas for fast incremental
 * fog-of-war reveals on the minimap without allocating a gradient per cell.
 */
function createFogCutoutBrush(brushR: number): HTMLCanvasElement {
  const size = Math.max(2, Math.ceil(brushR * 2));
  const brush = document.createElement("canvas");
  brush.width = size;
  brush.height = size;
  const bCtx = brush.getContext("2d");
  if (!bCtx) return brush;
  const half = size * 0.5;
  const gradient = bCtx.createRadialGradient(
    half,
    half,
    brushR * 0.35,
    half,
    half,
    brushR,
  );
  gradient.addColorStop(0, "rgba(0, 0, 0, 1)");
  gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
  bCtx.fillStyle = gradient;
  bCtx.beginPath();
  bCtx.arc(half, half, brushR, 0, Math.PI * 2);
  bCtx.fill();
  return brush;
}

/**
 * Fills the offscreen fog canvas with a 100% opaque black shroud so zero
 * unexplored map outlines, walls, or biomes bleed through before discovery.
 */
function resetFogShroud(
  fogCtx: CanvasRenderingContext2D,
  world: WorldMapData,
): void {
  const { height: mapH, width: mapW } = getMinimapSize(world);
  fogCtx.globalCompositeOperation = "source-over";
  fogCtx.clearRect(0, 0, mapW, mapH);
  fogCtx.fillStyle = "#000000";
  fogCtx.fillRect(0, 0, mapW, mapH);
}

/**
 * Incrementally stamps feathered cutouts only for newly explored cells instead
 * of repainting the entire fog mask on every step.
 */
function stampExploredFogCells(
  fogCtx: CanvasRenderingContext2D,
  fog: FogOfWarState,
  paintedMask: Uint8Array,
  brushCanvas: HTMLCanvasElement,
  mapW: number,
  mapH: number,
): void {
  const cellW = mapW / fog.cols;
  const cellH = mapH / fog.rows;
  const halfBrush = brushCanvas.width * 0.5;

  fogCtx.globalCompositeOperation = "destination-out";
  for (let row = 0; row < fog.rows; row += 1) {
    const rowOffset = row * fog.cols;
    const cy = (row + 0.5) * cellH - halfBrush;
    for (let col = 0; col < fog.cols; col += 1) {
      const idx = rowOffset + col;
      if (fog.cells[idx] !== 1 || paintedMask[idx] === 1) continue;
      paintedMask[idx] = 1;
      fogCtx.drawImage(brushCanvas, (col + 0.5) * cellW - halfBrush, cy);
    }
  }
  fogCtx.globalCompositeOperation = "source-over";
}

/**
 * Compact bottom-right minimap with light parchment fog of war so only
 * previously explored parts of the sketchbook world are revealed. Clicking
 * opens a large interactive map modal where clicking navigates and closes.
 * @param props - World layout, fog mask ref, camera ref, region name, and click handler
 * @returns Framed interactive minimap widget and expandable modal
 */
export const MiniMap = memo(function MiniMap({
  cameraRef,
  fogRef,
  gameplayRef,
  onNavigate,
  regionName,
  stateRef,
  teammatesRef,
  viewportSizeRef,
  world,
}: MiniMapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const modalDialogRef = useRef<HTMLDialogElement | null>(null);
  const [expanded, setExpanded] = useState(false);

  const { height: mapH, width: mapW } = getMinimapSize(world);
  const modalScale = world.corridorBounds ? 3.8 : 3.2;
  const modalW = Math.round(mapW * modalScale);
  const modalH = Math.round(mapH * modalScale);

  useEffect(() => {
    const dialog = modalDialogRef.current;
    if (!expanded || !dialog) return;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [expanded]);

  useEffect(() => {
    const canvas = expanded ? modalCanvasRef.current : canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    const targetW = expanded ? modalW : mapW;
    const targetH = expanded ? modalH : mapH;
    const drawScale = expanded ? modalScale : 1;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(targetW * dpr);
    canvas.height = Math.round(targetH * dpr);
    ctx.setTransform(dpr * drawScale, 0, 0, dpr * drawScale, 0, 0);

    const rasterScale = drawScale * dpr;
    const worldLayer = renderStaticWorldLayer(world, rasterScale);
    const fogLayer = document.createElement("canvas");
    fogLayer.width = Math.round(mapW * rasterScale);
    fogLayer.height = Math.round(mapH * rasterScale);
    const fogCtx = fogLayer.getContext("2d");
    fogCtx?.setTransform(rasterScale, 0, 0, rasterScale, 0, 0);
    let lastExploredCount = -1;
    let lastFogCellsRef: Uint8Array | null = null;
    let paintedMask: Uint8Array | null = null;
    let fogBrush: HTMLCanvasElement | null = null;
    let lastDrawTime = 0;
    let lastMiniSig = "";
    let frameId = 0;

    const scaleX = mapW / (world.bounds.maxX - world.bounds.minX);

    const draw = (now: number) => {
      if (document.hidden || now - lastDrawTime < 66) {
        frameId = window.requestAnimationFrame(draw);
        return;
      }
      const state = stateRef.current;
      const camera = cameraRef.current;
      const view = viewportSizeRef.current;
      const fog = fogRef.current;
      const bossSig = (gameplayRef?.current.enemies ?? [])
        .filter((e) => e.isBoss && e.bossZoneRadius)
        .map((e) => `${e.id}:${isBossDormant(e) ? "d" : "a"}`)
        .join(",");

      const partySig = (teammatesRef?.current ?? [])
        .map(
          (ally) =>
            `${ally.position.x.toFixed(1)},${ally.position.y.toFixed(1)},${ally.status}`,
        )
        .join(";");

      const sig = `${state.position.x.toFixed(1)}|${state.position.y.toFixed(1)}|${camera.x.toFixed(1)}|${camera.y.toFixed(1)}|${fog.exploredCount}|${view.width}|${view.height}|${bossSig}|${partySig}`;
      if (sig === lastMiniSig) {
        frameId = window.requestAnimationFrame(draw);
        return;
      }
      lastDrawTime = now;
      lastMiniSig = sig;

      // Incrementally stamp newly explored fog cells (resetting only on new fog mask or wipe)
      if (fogCtx) {
        const needsReset =
          lastFogCellsRef !== fog.cells ||
          !paintedMask ||
          paintedMask.length !== fog.cells.length ||
          fog.exploredCount < lastExploredCount;
        if (needsReset) {
          lastFogCellsRef = fog.cells;
          paintedMask = new Uint8Array(fog.cells.length);
          const brushR = Math.max(mapW / fog.cols, mapH / fog.rows) * 1.15;
          fogBrush = createFogCutoutBrush(brushR);
          resetFogShroud(fogCtx, world);
          lastExploredCount = -1;
        }
        if (
          fog.exploredCount !== lastExploredCount &&
          paintedMask &&
          fogBrush
        ) {
          lastExploredCount = fog.exploredCount;
          stampExploredFogCells(fogCtx, fog, paintedMask, fogBrush, mapW, mapH);
        }
      }

      // Draw full static map, then soft fog over unexplored regions at crisp logical size
      ctx.drawImage(worldLayer, 0, 0, mapW, mapH);
      ctx.drawImage(fogLayer, 0, 0, mapW, mapH);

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

      // Show discovered boss-sealed progression gates (bright seal when locked, subtle dot when open)
      if (world.hasLinearWalls) {
        const defeatedIds = gameplayRef?.current.defeatedEncounterIds;
        for (const gate of WILDS_DIVIDER_GATES) {
          if (!gate.requiredEncounterId) continue;
          const center = getDividerGateCenter(gate);
          if (!isPointExplored(fog, center)) continue;
          const unlocked = isDividerGateUnlocked(gate, defeatedIds);
          const gp = toMapPx(center, world);
          ctx.save();
          ctx.fillStyle = unlocked ? "#22c55e" : gate.accentColor;
          ctx.strokeStyle = "#1e293b";
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.arc(gp.x, gp.y, unlocked ? 2.2 : 3.0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      // Show discovered boss sanctum arena rings on the minimap
      if (gameplayRef) {
        for (const enemy of gameplayRef.current.enemies) {
          if (!enemy.isBoss || !enemy.bossZoneRadius) continue;
          if (!isPointExplored(fog, enemy.homePoint)) continue;
          const bp = toMapPx(enemy.homePoint, world);
          const dormant = isBossDormant(enemy);
          ctx.save();
          ctx.translate(bp.x, bp.y);
          ctx.rotate(Math.PI / 4);
          ctx.fillStyle = dormant ? "#f59e0b" : "#dc2626";
          ctx.strokeStyle = "#263349";
          ctx.lineWidth = 1;
          ctx.fillRect(-2.4, -2.4, 4.8, 4.8);
          ctx.strokeRect(-2.4, -2.4, 4.8, 4.8);
          ctx.restore();
        }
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
      if (
        distToTarget > 0.35 &&
        state.activity !== "dodging" &&
        isPointExplored(fog, state.target)
      ) {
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

      // Co-op teammate markers
      for (const ally of teammatesRef?.current ?? []) {
        const allyPx = toMapPx(ally.position, world);
        ctx.fillStyle = ally.status === "downed" ? "#dc2626" : ally.color;
        ctx.strokeStyle = ally.status === "downed" ? "#fef08a" : "#fffdf8";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(
          allyPx.x,
          allyPx.y,
          ally.status === "downed" ? 4.6 : 3.8,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        ctx.stroke();
      }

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
  }, [
    cameraRef,
    expanded,
    fogRef,
    gameplayRef,
    mapH,
    mapW,
    modalH,
    modalScale,
    modalW,
    stateRef,
    teammatesRef,
    viewportSizeRef,
    world,
  ]);

  /**
   * Clicking anywhere on the enlarged map modal sends the character to that
   * world point and closes the modal.
   */
  const handleModalMapClick = (
    event: React.MouseEvent<HTMLCanvasElement>,
  ): void => {
    const canvas = modalCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const xRatio = (event.clientX - rect.left) / rect.width;
    const yRatio = (event.clientY - rect.top) / rect.height;
    const worldX =
      world.bounds.minX + xRatio * (world.bounds.maxX - world.bounds.minX);
    const worldY =
      world.bounds.maxY - yRatio * (world.bounds.maxY - world.bounds.minY);
    onNavigate({ x: worldX, y: worldY });
    setExpanded(false);
  };

  return (
    <>
      <aside aria-label="World minimap" className={styles.minimapCard}>
        <button
          aria-label={`Open full ${regionName} map`}
          className={styles.minimapButton}
          onClick={() => setExpanded(true)}
          type="button"
        >
          <div className={styles.minimapHeader}>
            <span className={styles.minimapRegion}>{regionName}</span>
          </div>
          <canvas
            className={styles.minimapCanvas}
            height={mapH}
            ref={canvasRef}
            width={mapW}
          />
        </button>
      </aside>

      {expanded ? (
        <dialog
          aria-label={`${regionName} full map`}
          className={styles.minimapModal}
          onCancel={(e) => {
            e.preventDefault();
            setExpanded(false);
          }}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) setExpanded(false);
          }}
          ref={modalDialogRef}
        >
          <div className={styles.minimapModalCard}>
            <div className={styles.minimapModalHeader}>
              <h2>{regionName}</h2>
              <button
                aria-label="Close map"
                className={styles.minimapModalClose}
                onClick={() => setExpanded(false)}
                type="button"
              >
                <X aria-hidden="true" size={18} strokeWidth={2.5} />
              </button>
            </div>
            <canvas
              aria-label="Full fog-of-war map. Click anywhere to travel."
              className={styles.minimapModalCanvas}
              height={modalH}
              onClick={handleModalMapClick}
              ref={modalCanvasRef}
              width={modalW}
            />
          </div>
        </dialog>
      ) : null}
    </>
  );
});
