"use client";

import { X } from "lucide-react";
import type { MutableRefObject } from "react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { CoopPartyMember } from "../logic/coopMultiplayer";
import {
  DEFAULT_FOG_REVEAL_RADIUS,
  type FogOfWarState,
  isPointExplored,
} from "../logic/fogOfWar";
import { type GameplayState, isBossDormant } from "../logic/gameplayLoop";
import { getRadialFloorPlanForX } from "../logic/towerRoomLayouts";
import type { WandererState, WorldCamera } from "../logic/wandererSimulation";
import {
  formatTowerRegionLabel,
  getTowerFloorCorridorBoundsForX,
  getZoneForPoint,
  getZoneTerrainTheme,
  isTowerStaircaseUnlocked,
  TOWER_STAIRCASE_PORTALS,
  WILDS_DIVIDER_GATES,
  type WorldMapData,
} from "../logic/worldMap";
import styles from "../TheWanderersExperience.module.scss";
import {
  getFullMapBaseSize,
  getRadarRadiusUnits,
  projectToRadar,
  RADAR_DIAMETER_PX,
  resolvePlayerRadarAngle,
  shouldToggleMapHotkey,
  worldToMapPx,
} from "./minimapGeometry";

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

/**
 * Pre-renders the static sketchbook terrain into an offscreen canvas at the
 * requested logical dimensions and `rasterScale` (matching modal/DPR density).
 */
function renderStaticWorldLayer(
  world: WorldMapData,
  mapW: number,
  mapH: number,
  rasterScale = 1,
): HTMLCanvasElement {
  const offscreen = document.createElement("canvas");
  offscreen.width = Math.max(1, Math.round(mapW * rasterScale));
  offscreen.height = Math.max(1, Math.round(mapH * rasterScale));
  const ctx = offscreen.getContext("2d", { alpha: false });
  if (!ctx) return offscreen;
  ctx.setTransform(rasterScale, 0, 0, rasterScale, 0, 0);

  const scaleX = mapW / (world.bounds.maxX - world.bounds.minX);
  const scaleY = mapH / (world.bounds.maxY - world.bounds.minY);
  const toPx = (pt: { x: number; y: number }) =>
    worldToMapPx(pt, world, mapW, mapH);

  // Dark Tower void base for Tower floors; warm parchment base for Haven Town
  ctx.fillStyle = world.hasLinearWalls ? "#141926" : "#efe8d4";
  ctx.fillRect(0, 0, mapW, mapH);

  if (world.zoneCells && world.zoneCells.length > 0) {
    for (const cell of world.zoneCells) {
      if (cell.polygon.length < 3) continue;
      const theme = getZoneTerrainTheme(cell.landmark.zoneStyle);
      ctx.save();
      ctx.beginPath();
      cell.polygon.forEach((pt, idx) => {
        const mp = toPx(pt);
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
          const mp = toPx(pt);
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
        const mp = toPx(pt);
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
      const radialPlan = getRadialFloorPlanForX((corr.minX + corr.maxX) * 0.5);

      // Render fluid radial room role shading underneath walls & doorways on Floors 1–3
      if (radialPlan) {
        ctx.save();
        for (const room of radialPlan.rooms) {
          if (room.polygon.length < 3) continue;
          ctx.beginPath();
          room.polygon.forEach((pt, idx) => {
            const mp = toPx(pt);
            if (idx === 0) ctx.moveTo(mp.x, mp.y);
            else ctx.lineTo(mp.x, mp.y);
          });
          ctx.closePath();
          if (room.role === "boss") {
            ctx.fillStyle = "rgba(220, 38, 38, 0.16)";
          } else if (room.role === "fountain") {
            ctx.fillStyle = "rgba(56, 189, 248, 0.18)";
          } else if (room.role === "relic") {
            ctx.fillStyle = "rgba(167, 139, 250, 0.16)";
          } else if (room.role === "treasure") {
            ctx.fillStyle = "rgba(250, 204, 21, 0.16)";
          } else if (room.role === "elite") {
            ctx.fillStyle = "rgba(245, 158, 11, 0.14)";
          } else {
            ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
          }
          ctx.fill();
        }
        ctx.restore();
      }

      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 1.6;
      if (!radialPlan && world.rooms && world.rooms.length > 0) {
        const firstRoom = world.rooms[0];
        const lastRoom = world.rooms[world.rooms.length - 1];
        for (const room of world.rooms) {
          const tl = toPx({ x: room.minX, y: room.maxY });
          const tr = toPx({ x: room.maxX, y: room.maxY });
          const bl = toPx({ x: room.minX, y: room.minY });
          const br = toPx({ x: room.maxX, y: room.minY });
          ctx.beginPath();
          ctx.moveTo(tl.x, tl.y);
          ctx.lineTo(tr.x, tr.y);
          ctx.moveTo(bl.x, bl.y);
          ctx.lineTo(br.x, br.y);
          ctx.stroke();
        }
        if (firstRoom) {
          const ft = toPx({ x: firstRoom.minX, y: firstRoom.maxY });
          const fb = toPx({ x: firstRoom.minX, y: firstRoom.minY });
          ctx.beginPath();
          ctx.moveTo(ft.x, ft.y);
          ctx.lineTo(fb.x, fb.y);
          ctx.stroke();
        }
        if (lastRoom) {
          const lt = toPx({ x: lastRoom.maxX, y: lastRoom.maxY });
          const lb = toPx({ x: lastRoom.maxX, y: lastRoom.minY });
          ctx.beginPath();
          ctx.moveTo(lt.x, lt.y);
          ctx.lineTo(lb.x, lb.y);
          ctx.stroke();
        }
      } else {
        const b = radialPlan ? radialPlan.bounds : corr;
        const tl = toPx({ x: b.minX, y: b.maxY });
        const br = toPx({ x: b.maxX, y: b.minY });
        ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
      }

      if (world.hasLinearWalls) {
        for (const gate of WILDS_DIVIDER_GATES) {
          if (gate.isFloorBoundary) continue;
          if (getRadialFloorPlanForX(gate.wallX) !== null) continue;
          if (
            gate.wallX <= corr.minX + 0.01 ||
            gate.wallX >= corr.maxX - 0.01
          ) {
            continue;
          }
          const pSouth = toPx({ x: gate.wallX, y: gate.minY });
          const pDoorS = toPx({
            x: gate.wallX,
            y: gate.centerY - gate.halfWidth,
          });
          const pDoorN = toPx({
            x: gate.wallX,
            y: gate.centerY + gate.halfWidth,
          });
          const pNorth = toPx({ x: gate.wallX, y: gate.maxY });
          ctx.beginPath();
          ctx.moveTo(pSouth.x, pSouth.y);
          ctx.lineTo(pDoorS.x, pDoorS.y);
          ctx.moveTo(pDoorN.x, pDoorN.y);
          ctx.lineTo(pNorth.x, pNorth.y);
          ctx.stroke();
        }
        for (const wall of world.interiorWalls ?? []) {
          const a = toPx(wall.from);
          const b = toPx(wall.to);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
        if (radialPlan) {
          ctx.save();
          ctx.strokeStyle = "rgba(255, 250, 240, 0.72)";
          ctx.lineWidth = Math.max(1.2, 0.18 * scaleX);
          ctx.setLineDash([4, 3]);
          for (const door of radialPlan.doorways) {
            const da = toPx(door.from);
            const db = toPx(door.to);
            ctx.beginPath();
            ctx.moveTo(da.x, da.y);
            ctx.lineTo(db.x, db.y);
            ctx.stroke();
          }
          ctx.setLineDash([]);
          ctx.restore();
        }
      }
    }
  } else {
    for (const patch of world.meadowPatches) {
      const p = toPx(patch);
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

    ctx.strokeStyle = "rgba(148, 118, 78, 0.55)";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const path of world.paths) {
      if (path.points.length < 2) continue;
      ctx.lineWidth = Math.max(2, path.width * scaleX * 1.15);
      ctx.beginPath();
      path.points.forEach((pt, idx) => {
        const mp = toPx(pt);
        if (idx === 0) ctx.moveTo(mp.x, mp.y);
        else ctx.lineTo(mp.x, mp.y);
      });
      ctx.stroke();
    }
  }

  // Pond & wooden bridge
  const pondPx = toPx(world.pond.center);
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

  const bridgeCenter = toPx(world.bridge);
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
    const pp = toPx(prop);
    ctx.beginPath();
    ctx.arc(pp.x, pp.y, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  return offscreen;
}

/**
 * Pre-renders a single feathered radial cutout brush canvas for fast incremental
 * fog-of-war reveals without allocating a gradient per cell.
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
  mapW: number,
  mapH: number,
): void {
  fogCtx.globalCompositeOperation = "source-over";
  fogCtx.clearRect(0, 0, mapW, mapH);
  fogCtx.fillStyle = "#000000";
  fogCtx.fillRect(0, 0, mapW, mapH);
}

/**
 * Scopes Tower worlds to the player's currently occupied floor so maps never
 * squeeze all 5 vertical floors together into one strip.
 */
function buildScopedFloorWorld(
  world: WorldMapData,
  regionName: string,
): WorldMapData {
  if (!world.hasLinearWalls) return world;
  let sampleX = -150;
  if (regionName === "Origin Clearing") sampleX = -237;
  else if (regionName === "Mossroot Hollow") sampleX = -150;
  else if (regionName === "Frostspire Reach") sampleX = -2;
  else if (regionName === "Ember Caldera") sampleX = 150;
  else if (regionName === "Astral Threshold") sampleX = 247;
  else if (regionName === "Haven Return Gate") sampleX = 277;
  else if (regionName === "Moss-Frost Landing") sampleX = 300;
  else if (regionName === "Frost-Ember Landing") sampleX = 324;
  else if (regionName === "Threshold Landing") sampleX = 348;

  const floor = getTowerFloorCorridorBoundsForX(sampleX);
  return {
    ...world,
    bounds: {
      maxX: floor.maxX + 2.5,
      maxY: floor.maxY + 2.5,
      minX: floor.minX - 2.5,
      minY: floor.minY - 2.5,
    },
    corridorBounds: floor,
    interiorWalls: (world.interiorWalls ?? []).filter(
      (w) =>
        Math.min(w.from.x, w.to.x) >= floor.minX - 0.01 &&
        Math.max(w.from.x, w.to.x) <= floor.maxX + 0.01,
    ),
    landmarks: world.landmarks.filter(
      (l) => l.point.x >= floor.minX && l.point.x <= floor.maxX,
    ),
    rooms: (world.rooms ?? []).filter(
      (r) => r.maxX > floor.minX + 0.01 && r.minX < floor.maxX - 0.01,
    ),
    zoneCells: (world.zoneCells ?? []).filter(
      (c) =>
        (c.landmark.maxX ?? floor.maxX) > floor.minX + 0.01 &&
        (c.landmark.minX ?? floor.minX) < floor.maxX - 0.01,
    ),
  };
}

/**
 * Incrementally stamps feathered cutouts only for newly explored fog cells.
 */
function stampExploredFogCells(
  fogCtx: CanvasRenderingContext2D,
  fog: FogOfWarState,
  paintedMask: Uint8Array,
  brushCanvas: HTMLCanvasElement,
  displayWorld: WorldMapData,
  mapW: number,
  mapH: number,
): void {
  const halfBrush = brushCanvas.width * 0.5;
  const fogSpanX = fog.bounds.maxX - fog.bounds.minX;
  const fogSpanY = fog.bounds.maxY - fog.bounds.minY;

  fogCtx.globalCompositeOperation = "destination-out";
  for (let row = 0; row < fog.rows; row += 1) {
    const rowOffset = row * fog.cols;
    const wy = fog.bounds.maxY - ((row + 0.5) / fog.rows) * fogSpanY;
    if (
      wy < displayWorld.bounds.minY - 4 ||
      wy > displayWorld.bounds.maxY + 4
    ) {
      continue;
    }
    for (let col = 0; col < fog.cols; col += 1) {
      const idx = rowOffset + col;
      if (fog.cells[idx] !== 1 || paintedMask[idx] === 1) continue;
      const wx = fog.bounds.minX + ((col + 0.5) / fog.cols) * fogSpanX;
      if (
        wx < displayWorld.bounds.minX - 4 ||
        wx > displayWorld.bounds.maxX + 4
      ) {
        continue;
      }
      paintedMask[idx] = 1;
      const mp = worldToMapPx({ x: wx, y: wy }, displayWorld, mapW, mapH);
      fogCtx.drawImage(brushCanvas, mp.x - halfBrush, mp.y - halfBrush);
    }
  }
  fogCtx.globalCompositeOperation = "source-over";
}

/**
 * Draws a crisp directional player arrow centered on the circular radar or dot
 * marker on the full-map modal.
 */
function drawPlayerArrow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  scale = 1,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = "#2563eb";
  ctx.strokeStyle = "#fffdf8";
  ctx.lineWidth = 1.6;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(5.8 * scale, 0);
  ctx.lineTo(-4.2 * scale, -3.9 * scale);
  ctx.lineTo(-2.4 * scale, 0);
  ctx.lineTo(-4.2 * scale, 3.9 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws a small inward-pointing rim chevron for an out-of-range radar objective.
 */
function drawRimChevron(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  fill: string,
  stroke = "#263349",
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.1;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(4.2, 0);
  ctx.lineTo(-2.8, -3.1);
  ctx.lineTo(-1.3, 0);
  ctx.lineTo(-2.8, 3.1);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws a glowing Evolution Gem orb marker with a dark-ink outline and gold
 * halo ring so dropped Evolution Orbs stay easy to spot and return to.
 */
function drawEvolutionGemMarker(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  radius: number,
): void {
  ctx.save();
  ctx.fillStyle = "rgba(254, 240, 138, 0.36)";
  ctx.beginPath();
  ctx.arc(x, y, radius * 1.9, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = color;
  ctx.strokeStyle = "#263349";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = "#fef08a";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(x, y, radius + 1.1, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
  ctx.beginPath();
  ctx.arc(x - radius * 0.32, y - radius * 0.32, radius * 0.32, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Compact circular player-centered compass radar anchored in the bottom-right
 * corner with north-up orientation, fog of war, directional rim markers for
 * off-range objectives, and click / `M` expansion into a full click-to-travel
 * floor map modal.
 * @param props - World layout, fog mask ref, camera ref, region name, and click handler
 * @returns Compact circular radar widget and expandable full-map modal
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
  const radarCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const modalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const modalDialogRef = useRef<HTMLDialogElement | null>(null);
  const [expanded, setExpanded] = useState(false);

  const displayWorld = useMemo(
    () => buildScopedFloorWorld(world, regionName),
    [world, regionName],
  );
  const { height: fullMapH, width: fullMapW } =
    getFullMapBaseSize(displayWorld);
  const modalScale = displayWorld.corridorBounds ? 3.8 : 3.2;
  const modalW = Math.round(fullMapW * modalScale);
  const modalH = Math.round(fullMapH * modalScale);
  const radarRadiusUnits = getRadarRadiusUnits(displayWorld);
  const radarRadiusPx = RADAR_DIAMETER_PX / 2;

  useEffect(() => {
    const dialog = modalDialogRef.current;
    if (!expanded || !dialog) return;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [expanded]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const hasOtherOpenDialog = Boolean(
        !expanded && document.querySelector('dialog[open], [role="dialog"]'),
      );
      if (!shouldToggleMapHotkey(event, expanded, hasOtherOpenDialog)) return;
      event.preventDefault();
      setExpanded((current) => !current);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [expanded]);

  useEffect(() => {
    const canvas = expanded ? modalCanvasRef.current : radarCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const canvasLogicalW = expanded ? modalW : RADAR_DIAMETER_PX;
    const canvasLogicalH = expanded ? modalH : RADAR_DIAMETER_PX;
    canvas.width = Math.round(canvasLogicalW * dpr);
    canvas.height = Math.round(canvasLogicalH * dpr);

    const drawScale = expanded ? modalScale : 1;
    ctx.setTransform(dpr * drawScale, 0, 0, dpr * drawScale, 0, 0);

    const spanX = displayWorld.bounds.maxX - displayWorld.bounds.minX;
    const spanY = displayWorld.bounds.maxY - displayWorld.bounds.minY;
    const radarPxPerUnit = RADAR_DIAMETER_PX / (2 * radarRadiusUnits);

    // Full-map renders at exact modal base size; radar renders at world-unit px scale
    const layerW = expanded
      ? fullMapW
      : Math.max(1, Math.round(spanX * radarPxPerUnit));
    const layerH = expanded
      ? fullMapH
      : Math.max(1, Math.round(spanY * radarPxPerUnit));
    const rasterScale = expanded ? modalScale * dpr : dpr;

    const worldLayer = renderStaticWorldLayer(
      displayWorld,
      layerW,
      layerH,
      rasterScale,
    );
    const fogLayer = document.createElement("canvas");
    fogLayer.width = Math.max(1, Math.round(layerW * rasterScale));
    fogLayer.height = Math.max(1, Math.round(layerH * rasterScale));
    const fogCtx = fogLayer.getContext("2d");
    fogCtx?.setTransform(rasterScale, 0, 0, rasterScale, 0, 0);

    let lastExploredCount = -1;
    let lastFogCellsRef: Uint8Array | null = null;
    let paintedMask: Uint8Array | null = null;
    let fogBrush: HTMLCanvasElement | null = null;
    let lastDrawTime = 0;
    let lastSig = "";
    let frameId = 0;

    const scaleX = layerW / spanX;
    const scaleY = layerH / spanY;
    const voidFill = displayWorld.hasLinearWalls ? "#141926" : "#e6dec8";

    const syncFog = (fog: FogOfWarState) => {
      if (!fogCtx) return;
      const needsReset =
        lastFogCellsRef !== fog.cells ||
        !paintedMask ||
        paintedMask.length !== fog.cells.length ||
        fog.exploredCount < lastExploredCount;
      if (needsReset) {
        lastFogCellsRef = fog.cells;
        paintedMask = new Uint8Array(fog.cells.length);
        const fogCellWorldW =
          (fog.bounds.maxX - fog.bounds.minX) / Math.max(1, fog.cols);
        const fogCellWorldH =
          (fog.bounds.maxY - fog.bounds.minY) / Math.max(1, fog.rows);
        const brushR =
          Math.max(fogCellWorldW * scaleX, fogCellWorldH * scaleY) * 1.35;
        fogBrush = createFogCutoutBrush(brushR);
        resetFogShroud(fogCtx, layerW, layerH);
        lastExploredCount = -1;
      }
      if (fog.exploredCount !== lastExploredCount && paintedMask && fogBrush) {
        lastExploredCount = fog.exploredCount;
        stampExploredFogCells(
          fogCtx,
          fog,
          paintedMask,
          fogBrush,
          displayWorld,
          layerW,
          layerH,
        );
      }
    };

    const drawFullModal = (
      state: WandererState,
      camera: WorldCamera,
      view: { height: number; width: number },
      fog: FogOfWarState,
    ) => {
      const toPx = (pt: { x: number; y: number }) =>
        worldToMapPx(pt, displayWorld, fullMapW, fullMapH);

      ctx.drawImage(worldLayer, 0, 0, fullMapW, fullMapH);
      ctx.drawImage(fogLayer, 0, 0, fullMapW, fullMapH);

      // In Haven Town, landmarks represent real POIs; in Tower floors they are
      // full-biome region definitions whose center point has no physical marker.
      if (!displayWorld.hasLinearWalls) {
        for (const landmark of displayWorld.landmarks) {
          if (!isPointExplored(fog, landmark.point)) continue;
          const lp = toPx(landmark.point);
          ctx.fillStyle = landmark.color;
          ctx.strokeStyle = "#fffdf8";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(lp.x, lp.y, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      if (displayWorld.hasLinearWalls) {
        const defeatedIds = gameplayRef?.current.defeatedEncounterIds;
        for (const portal of TOWER_STAIRCASE_PORTALS) {
          if (
            portal.position.x < displayWorld.bounds.minX ||
            portal.position.x > displayWorld.bounds.maxX
          ) {
            continue;
          }
          if (!isPointExplored(fog, portal.position)) continue;
          const unlocked = isTowerStaircaseUnlocked(portal, defeatedIds);
          const gp = toPx(portal.position);
          ctx.save();
          ctx.fillStyle = unlocked ? "#ffe494" : portal.accentColor;
          ctx.strokeStyle = "#1e293b";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          if (unlocked) {
            ctx.moveTo(gp.x, gp.y - 4);
            ctx.lineTo(gp.x + 3.6, gp.y + 3);
            ctx.lineTo(gp.x - 3.6, gp.y + 3);
            ctx.closePath();
          } else {
            ctx.arc(gp.x, gp.y, 3.2, 0, Math.PI * 2);
          }
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      if (gameplayRef) {
        for (const enemy of gameplayRef.current.enemies) {
          if (!enemy.isBoss || !enemy.bossZoneRadius) continue;
          if (
            enemy.homePoint.x < displayWorld.bounds.minX ||
            enemy.homePoint.x > displayWorld.bounds.maxX
          ) {
            continue;
          }
          if (!isPointExplored(fog, enemy.homePoint)) continue;
          const bp = toPx(enemy.homePoint);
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

      // Evolution Gems stay visible on the full map so players can always return to them.
      const evoGems = (gameplayRef?.current.evolutionGemPickups ?? []).filter(
        (gem) =>
          gem.point.x >= displayWorld.bounds.minX &&
          gem.point.x <= displayWorld.bounds.maxX,
      );
      if (evoGems.length > 0) {
        let sumX = 0;
        let sumY = 0;
        for (const gem of evoGems) {
          const gp = toPx(gem.point);
          sumX += gp.x;
          sumY += gp.y;
          drawEvolutionGemMarker(ctx, gp.x, gp.y, gem.color, 3.3);
        }
        const cx = sumX / evoGems.length;
        const cy = sumY / evoGems.length;
        const label = "EVOLVE";
        ctx.save();
        ctx.font = "800 6.5px var(--font-inter), system-ui, sans-serif";
        const tw = ctx.measureText(label).width;
        const pw = tw + 6;
        const ph = 9;
        const py = Math.max(ph * 0.5 + 2, cy - 11);
        ctx.fillStyle = "#263349";
        ctx.strokeStyle = "#ffe494";
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.roundRect(cx - pw * 0.5, py - ph * 0.5, pw, ph, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#ffe494";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, cx, py + 0.3);
        ctx.restore();
      }

      if (state.trail.length > 1) {
        ctx.strokeStyle = "rgba(74, 120, 194, 0.5)";
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        let started = false;
        for (const pt of state.trail) {
          if (
            pt.x < displayWorld.bounds.minX ||
            pt.x > displayWorld.bounds.maxX
          ) {
            continue;
          }
          const mp = toPx(pt);
          if (!started) {
            ctx.moveTo(mp.x, mp.y);
            started = true;
          } else {
            ctx.lineTo(mp.x, mp.y);
          }
        }
        if (started) ctx.stroke();
      }

      const distToTarget = Math.hypot(
        state.target.x - state.position.x,
        state.target.y - state.position.y,
      );
      if (
        distToTarget > 0.35 &&
        state.activity !== "dodging" &&
        state.target.x >= displayWorld.bounds.minX &&
        state.target.x <= displayWorld.bounds.maxX &&
        isPointExplored(fog, state.target)
      ) {
        const tp = toPx(state.target);
        ctx.strokeStyle = "rgba(232, 106, 66, 0.9)";
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(tp.x, tp.y, 3.4, 0, Math.PI * 2);
        ctx.stroke();
      }

      const playerPx = toPx(state.position);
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

      const effectiveScale = Math.max(1, camera.pixelsPerUnit * camera.zoom);
      const halfViewW = view.width / (2 * effectiveScale);
      const halfViewH = view.height / (2 * effectiveScale);
      const topLeft = toPx({
        x: camera.x - halfViewW,
        y: camera.y + halfViewH,
      });
      const bottomRight = toPx({
        x: camera.x + halfViewW,
        y: camera.y - halfViewH,
      });
      ctx.strokeStyle = "rgba(31, 41, 55, 0.48)";
      ctx.lineWidth = 1;
      ctx.strokeRect(
        topLeft.x,
        topLeft.y,
        bottomRight.x - topLeft.x,
        bottomRight.y - topLeft.y,
      );

      for (const ally of teammatesRef?.current ?? []) {
        if (
          ally.position.x < displayWorld.bounds.minX ||
          ally.position.x > displayWorld.bounds.maxX
        ) {
          continue;
        }
        const allyPx = toPx(ally.position);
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

      const playerAngle = resolvePlayerRadarAngle(state.velocity, state.facing);
      drawPlayerArrow(ctx, playerPx.x, playerPx.y, playerAngle, 0.9);
    };

    const drawCircularRadar = (
      state: WandererState,
      camera: WorldCamera,
      view: { height: number; width: number },
      fog: FogOfWarState,
    ) => {
      ctx.fillStyle = voidFill;
      ctx.fillRect(0, 0, RADAR_DIAMETER_PX, RADAR_DIAMETER_PX);

      ctx.save();
      ctx.beginPath();
      ctx.arc(radarRadiusPx, radarRadiusPx, radarRadiusPx, 0, Math.PI * 2);
      ctx.clip();

      const offsetX =
        radarRadiusPx -
        (state.position.x - displayWorld.bounds.minX) * radarPxPerUnit;
      const offsetY =
        radarRadiusPx -
        (displayWorld.bounds.maxY - state.position.y) * radarPxPerUnit;

      ctx.drawImage(worldLayer, offsetX, offsetY, layerW, layerH);
      ctx.drawImage(fogLayer, offsetX, offsetY, layerW, layerH);

      // Walked breadcrumb trail inside radar view
      if (state.trail.length > 1) {
        ctx.strokeStyle = "rgba(74, 120, 194, 0.55)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        let started = false;
        for (const pt of state.trail) {
          if (
            pt.x < displayWorld.bounds.minX ||
            pt.x > displayWorld.bounds.maxX
          ) {
            continue;
          }
          const proj = projectToRadar(
            pt,
            state.position,
            radarRadiusUnits,
            radarRadiusPx,
            0,
          );
          if (!started) {
            ctx.moveTo(proj.x, proj.y);
            started = true;
          } else {
            ctx.lineTo(proj.x, proj.y);
          }
        }
        if (started) ctx.stroke();
      }

      // Faint camera viewport outline for zoom context
      const effectiveScale = Math.max(1, camera.pixelsPerUnit * camera.zoom);
      const halfViewW = view.width / (2 * effectiveScale);
      const halfViewH = view.height / (2 * effectiveScale);
      const tl = projectToRadar(
        { x: camera.x - halfViewW, y: camera.y + halfViewH },
        state.position,
        radarRadiusUnits,
        radarRadiusPx,
        0,
      );
      const br = projectToRadar(
        { x: camera.x + halfViewW, y: camera.y - halfViewH },
        state.position,
        radarRadiusUnits,
        radarRadiusPx,
        0,
      );
      ctx.strokeStyle = "rgba(255, 250, 240, 0.34)";
      ctx.lineWidth = 1;
      ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);

      // Discovered POIs (Haven Town only — Tower floor landmarks are full-biome
      // regions whose midpoint has no physical object in the world).
      if (!displayWorld.hasLinearWalls) {
        for (const landmark of displayWorld.landmarks) {
          if (!isPointExplored(fog, landmark.point)) continue;
          const proj = projectToRadar(
            landmark.point,
            state.position,
            radarRadiusUnits,
            radarRadiusPx,
            7,
          );
          if (proj.clamped) continue;
          ctx.fillStyle = landmark.color;
          ctx.strokeStyle = "#fffdf8";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(proj.x, proj.y, 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      // Active travel target ring (with rim chevron when off-radar)
      const distToTarget = Math.hypot(
        state.target.x - state.position.x,
        state.target.y - state.position.y,
      );
      if (
        distToTarget > 0.35 &&
        state.activity !== "dodging" &&
        state.target.x >= displayWorld.bounds.minX &&
        state.target.x <= displayWorld.bounds.maxX &&
        isPointExplored(fog, state.target)
      ) {
        const proj = projectToRadar(
          state.target,
          state.position,
          radarRadiusUnits,
          radarRadiusPx,
          8,
        );
        if (proj.clamped) {
          drawRimChevron(ctx, proj.x, proj.y, proj.angle, "#e86a42");
        } else {
          ctx.strokeStyle = "rgba(232, 106, 66, 0.92)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(proj.x, proj.y, 3.6, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Discovered Staircase Portals (pinned to rim when unlocked & distant)
      if (displayWorld.hasLinearWalls) {
        const defeatedIds = gameplayRef?.current.defeatedEncounterIds;
        for (const portal of TOWER_STAIRCASE_PORTALS) {
          if (
            portal.position.x < displayWorld.bounds.minX ||
            portal.position.x > displayWorld.bounds.maxX
          ) {
            continue;
          }
          if (!isPointExplored(fog, portal.position)) continue;
          const unlocked = isTowerStaircaseUnlocked(portal, defeatedIds);
          const proj = projectToRadar(
            portal.position,
            state.position,
            radarRadiusUnits,
            radarRadiusPx,
            8,
          );
          if (proj.clamped) {
            if (unlocked) {
              drawRimChevron(ctx, proj.x, proj.y, proj.angle, "#ffe494");
            }
            continue;
          }
          ctx.save();
          ctx.fillStyle = unlocked ? "#ffe494" : portal.accentColor;
          ctx.strokeStyle = "#1e293b";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          if (unlocked) {
            ctx.moveTo(proj.x, proj.y - 4.2);
            ctx.lineTo(proj.x + 3.8, proj.y + 3);
            ctx.lineTo(proj.x - 3.8, proj.y + 3);
            ctx.closePath();
          } else {
            ctx.arc(proj.x, proj.y, 3.2, 0, Math.PI * 2);
          }
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      // Discovered boss arenas (pinned to rim when distant)
      if (gameplayRef) {
        for (const enemy of gameplayRef.current.enemies) {
          if (!enemy.isBoss || !enemy.bossZoneRadius) continue;
          if (
            enemy.homePoint.x < displayWorld.bounds.minX ||
            enemy.homePoint.x > displayWorld.bounds.maxX
          ) {
            continue;
          }
          if (!isPointExplored(fog, enemy.homePoint)) continue;
          const dormant = isBossDormant(enemy);
          const fill = dormant ? "#f59e0b" : "#dc2626";
          const proj = projectToRadar(
            enemy.homePoint,
            state.position,
            radarRadiusUnits,
            radarRadiusPx,
            8,
          );
          if (proj.clamped) {
            drawRimChevron(ctx, proj.x, proj.y, proj.angle, fill);
            continue;
          }
          ctx.save();
          ctx.translate(proj.x, proj.y);
          ctx.rotate(Math.PI / 4);
          ctx.fillStyle = fill;
          ctx.strokeStyle = "#263349";
          ctx.lineWidth = 1.1;
          ctx.fillRect(-2.7, -2.7, 5.4, 5.4);
          ctx.strokeRect(-2.7, -2.7, 5.4, 5.4);
          ctx.restore();
        }
      }

      // Evolution Gems (pinned to radar rim with a golden chevron when off-radar).
      const radarEvoGems = (
        gameplayRef?.current.evolutionGemPickups ?? []
      ).filter(
        (gem) =>
          gem.point.x >= displayWorld.bounds.minX &&
          gem.point.x <= displayWorld.bounds.maxX,
      );
      if (radarEvoGems.length > 0) {
        let clampedShown = false;
        for (const gem of radarEvoGems) {
          const proj = projectToRadar(
            gem.point,
            state.position,
            radarRadiusUnits,
            radarRadiusPx,
            8,
          );
          if (proj.clamped) {
            if (!clampedShown) {
              drawRimChevron(
                ctx,
                proj.x,
                proj.y,
                proj.angle,
                "#facc15",
                "#263349",
              );
              clampedShown = true;
            }
            continue;
          }
          drawEvolutionGemMarker(ctx, proj.x, proj.y, gem.color, 3.8);
        }
      }

      // Co-op teammates (always pinned to rim when off-radar so party stays oriented)
      for (const ally of teammatesRef?.current ?? []) {
        if (
          ally.position.x < displayWorld.bounds.minX ||
          ally.position.x > displayWorld.bounds.maxX
        ) {
          continue;
        }
        const fill = ally.status === "downed" ? "#dc2626" : ally.color;
        const proj = projectToRadar(
          ally.position,
          state.position,
          radarRadiusUnits,
          radarRadiusPx,
          8,
        );
        if (proj.clamped) {
          drawRimChevron(
            ctx,
            proj.x,
            proj.y,
            proj.angle,
            fill,
            ally.status === "downed" ? "#fef08a" : "#fffdf8",
          );
          continue;
        }
        ctx.fillStyle = fill;
        ctx.strokeStyle = ally.status === "downed" ? "#fef08a" : "#fffdf8";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(
          proj.x,
          proj.y,
          ally.status === "downed" ? 4.4 : 3.6,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        ctx.stroke();
      }

      // Centered directional player arrow
      const playerAngle = resolvePlayerRadarAngle(state.velocity, state.facing);
      drawPlayerArrow(ctx, radarRadiusPx, radarRadiusPx, playerAngle, 1.05);

      ctx.restore();
    };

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

      const evoGemSig = (gameplayRef?.current.evolutionGemPickups ?? [])
        .map((g) => `${g.id}:${g.point.x.toFixed(1)},${g.point.y.toFixed(1)}`)
        .join(",");

      const partySig = (teammatesRef?.current ?? [])
        .map(
          (ally) =>
            `${ally.position.x.toFixed(1)},${ally.position.y.toFixed(1)},${ally.status}`,
        )
        .join(";");

      const sig = `${state.position.x.toFixed(1)}|${state.position.y.toFixed(1)}|${state.velocity.x.toFixed(1)}|${state.velocity.y.toFixed(1)}|${state.facing}|${camera.x.toFixed(1)}|${camera.y.toFixed(1)}|${fog.exploredCount}|${view.width}|${view.height}|${bossSig}|${evoGemSig}|${partySig}`;
      if (sig === lastSig) {
        frameId = window.requestAnimationFrame(draw);
        return;
      }
      lastDrawTime = now;
      lastSig = sig;

      syncFog(fog);
      if (expanded) {
        drawFullModal(state, camera, view, fog);
      } else {
        drawCircularRadar(state, camera, view, fog);
      }

      frameId = window.requestAnimationFrame(draw);
    };

    frameId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [
    cameraRef,
    displayWorld,
    expanded,
    fogRef,
    fullMapH,
    fullMapW,
    gameplayRef,
    modalH,
    modalScale,
    modalW,
    radarRadiusPx,
    radarRadiusUnits,
    stateRef,
    teammatesRef,
    viewportSizeRef,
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
      displayWorld.bounds.minX +
      xRatio * (displayWorld.bounds.maxX - displayWorld.bounds.minX);
    const worldY =
      displayWorld.bounds.maxY -
      yRatio * (displayWorld.bounds.maxY - displayWorld.bounds.minY);
    onNavigate({ x: worldX, y: worldY });
    setExpanded(false);
  };

  const displayRegionName = formatTowerRegionLabel(regionName);

  return (
    <>
      <aside aria-label="World minimap" className={styles.minimapRadarDock}>
        <button
          aria-label={`Open full ${displayRegionName} map (M)`}
          className={styles.minimapRadarButton}
          onClick={() => setExpanded(true)}
          title={`${displayRegionName} — Click or press M to expand`}
          type="button"
        >
          <span aria-hidden="true" className={styles.minimapNorthPip}>
            N
          </span>
          <canvas
            className={styles.minimapRadarCanvas}
            height={RADAR_DIAMETER_PX}
            ref={radarCanvasRef}
            width={RADAR_DIAMETER_PX}
          />
          <span aria-hidden="true" className={styles.minimapKeyBadge}>
            M
          </span>
        </button>
        <span className={styles.minimapRegionPill}>{displayRegionName}</span>
      </aside>

      {expanded ? (
        <dialog
          aria-label={`${displayRegionName} full map`}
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
              <div>
                <h2>{displayRegionName}</h2>
                <p className={styles.minimapModalHint}>
                  Click anywhere to travel · Press M or Esc to close
                </p>
              </div>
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
