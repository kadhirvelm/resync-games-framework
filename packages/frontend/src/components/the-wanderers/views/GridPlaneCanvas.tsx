"use client";

import type { MutableRefObject } from "react";
import { useEffect, useRef } from "react";
import type { FootstepContext } from "../audio/useTheWanderersAudio";
import {
  THE_WANDERERS_AUDIO_IDS,
  type TheWanderersAudioId,
} from "../data/audio";
import {
  DEFAULT_FOG_REVEAL_RADIUS,
  type FogOfWarState,
  getExploredPercent,
  revealFogAt,
} from "../logic/fogOfWar";
import {
  canTriggerDodge,
  type GridPoint,
  requestDodge,
  screenToWorld,
  stepCamera,
  stepWanderer,
  type WandererActivity,
  type WandererConfig,
  type WandererState,
  type WorldCamera,
  worldToScreen,
} from "../logic/wandererSimulation";
import {
  getRegionName,
  getSurfaceAt,
  resolveWorldPosition,
  type WorldMapData,
  type WorldProp,
} from "../logic/worldMap";
import styles from "../TheWanderersExperience.module.scss";

/** Snapshot pushed from the canvas animation loop into the HUD. */
export interface WandererHudSnapshot {
  activity: WandererActivity;
  canDodge: boolean;
  dodgeBuffered: boolean;
  dodgeCooldownRemaining: number;
  dodgeReadyFlash: boolean;
  exploredPercent: number;
  facing: -1 | 1;
  health: number;
  mana: number;
  maxHealth: number;
  maxMana: number;
  position: GridPoint;
  regionName: string;
  target: GridPoint;
}

interface DustPuff {
  alpha: number;
  color: string;
  radius: number;
  vx: number;
  vy: number;
  x: number;
  y: number;
}

interface GridPlaneCanvasProps {
  cameraRef: MutableRefObject<WorldCamera>;
  characterImageSrc: string;
  config: WandererConfig;
  fogRef: MutableRefObject<FogOfWarState>;
  menuOpen: boolean;
  onHudUpdate: (snapshot: WandererHudSnapshot) => void;
  onMapClick: (point: GridPoint) => void;
  onPlayFootstep?: (context: FootstepContext) => void;
  onPlaySound?: (
    id: TheWanderersAudioId,
    options?: { pitchJitter?: number; volumeScale?: number },
  ) => void;
  showCoordinates: boolean;
  stateRef: MutableRefObject<WandererState>;
  viewportSizeRef: MutableRefObject<{ height: number; width: number }>;
  world: WorldMapData;
}

const MOVEMENT_KEYS = new Set([
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "KeyA",
  "KeyD",
  "KeyS",
  "KeyW",
]);

/**
 * Computes the combined WASD/Arrow direction vector.
 * @param pressedKeys - Set of currently held `KeyboardEvent.code` values
 * @returns Raw world direction vector (`+X` right, `+Y` up)
 */
function readMoveInput(pressedKeys: ReadonlySet<string>): GridPoint {
  let x = 0;
  let y = 0;
  if (pressedKeys.has("KeyA") || pressedKeys.has("ArrowLeft")) x -= 1;
  if (pressedKeys.has("KeyD") || pressedKeys.has("ArrowRight")) x += 1;
  if (pressedKeys.has("KeyS") || pressedKeys.has("ArrowDown")) y -= 1;
  if (pressedKeys.has("KeyW") || pressedKeys.has("ArrowUp")) y += 1;
  return { x, y };
}

/**
 * Paints the illustrated sketchbook ground, biome washes, paths, origin plaza,
 * Ripple Pond with animated ripples, wooden footbridge, and optional guide dots.
 */
function drawTerrain(
  ctx: CanvasRenderingContext2D,
  world: WorldMapData,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
  showCoordinates: boolean,
  hoverPoint: GridPoint | null,
): void {
  const ppu = camera.pixelsPerUnit * camera.zoom;

  // Warm parchment meadow base
  ctx.fillStyle = "#efe9d6";
  ctx.fillRect(0, 0, width, height);

  // Soft watercolor biome patches
  for (const patch of world.meadowPatches) {
    const p = worldToScreen(patch, camera, width, height);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(-patch.rotation);
    ctx.fillStyle = patch.color;
    ctx.beginPath();
    ctx.ellipse(
      0,
      0,
      patch.radiusX * ppu,
      patch.radiusY * ppu,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.restore();
  }

  // Subtle dashed border indicating the outer sketchbook edge
  const topLeft = worldToScreen(
    { x: world.bounds.minX + 0.6, y: world.bounds.maxY - 0.6 },
    camera,
    width,
    height,
  );
  const bottomRight = worldToScreen(
    { x: world.bounds.maxX - 0.6, y: world.bounds.minY + 0.6 },
    camera,
    width,
    height,
  );
  ctx.save();
  ctx.strokeStyle = "rgba(120, 102, 74, 0.28)";
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.roundRect(
    topLeft.x,
    topLeft.y,
    bottomRight.x - topLeft.x,
    bottomRight.y - topLeft.y,
    28,
  );
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Hand-drawn dirt trails connecting landmarks
  for (const path of world.paths) {
    if (path.points.length < 2) continue;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Soft outer ink edge
    ctx.strokeStyle = "rgba(150, 126, 92, 0.22)";
    ctx.lineWidth = path.width * ppu * 1.16;
    ctx.beginPath();
    path.points.forEach((pt, idx) => {
      const sp = worldToScreen(pt, camera, width, height);
      if (idx === 0) ctx.moveTo(sp.x, sp.y);
      else ctx.lineTo(sp.x, sp.y);
    });
    ctx.stroke();

    // Warm sandy trail interior
    ctx.strokeStyle = "#e3d6b8";
    ctx.lineWidth = path.width * ppu;
    ctx.stroke();
    ctx.restore();
  }

  // Origin Clearing stone compass plaza
  const origin = worldToScreen({ x: 0, y: 0 }, camera, width, height);
  ctx.save();
  ctx.fillStyle = "#e5dfd0";
  ctx.strokeStyle = "rgba(104, 96, 82, 0.34)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(origin.x, origin.y, 2.8 * ppu, 2.2 * ppu, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = "rgba(104, 96, 82, 0.26)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(origin.x, origin.y, 1.9 * ppu, 1.5 * ppu, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "rgba(104, 96, 82, 0.5)";
  ctx.font = `700 ${Math.max(10, Math.round(ppu * 0.24))}px var(--font-inter), system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("N", origin.x, origin.y - 1.85 * ppu);
  ctx.fillText("S", origin.x, origin.y + 1.85 * ppu);
  ctx.fillText("E", origin.x + 2.35 * ppu, origin.y);
  ctx.fillText("W", origin.x - 2.35 * ppu, origin.y);
  ctx.restore();

  // Ripple Pond with layered watercolor shoreline & gentle animated ripples
  const pondPx = worldToScreen(world.pond.center, camera, width, height);
  ctx.save();
  ctx.fillStyle = "#c9d4be";
  ctx.beginPath();
  ctx.ellipse(
    pondPx.x,
    pondPx.y,
    (world.pond.radiusX + 0.35) * ppu,
    (world.pond.radiusY + 0.35) * ppu,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  ctx.fillStyle = "#8bc4df";
  ctx.strokeStyle = "#5a8fae";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(
    pondPx.x,
    pondPx.y,
    world.pond.radiusX * ppu,
    world.pond.radiusY * ppu,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#70b0d1";
  ctx.beginPath();
  ctx.ellipse(
    pondPx.x + 0.4 * ppu,
    pondPx.y + 0.2 * ppu,
    world.pond.radiusX * 0.72 * ppu,
    world.pond.radiusY * 0.68 * ppu,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  // Animated water ripple rings
  const rippleA = (timeSeconds * 0.35) % 1;
  const rippleB = (timeSeconds * 0.35 + 0.5) % 1;
  for (const [phase, ox, oy] of [
    [rippleA, -1.6, 0.9],
    [rippleB, 1.8, -0.7],
  ] as const) {
    ctx.strokeStyle = `rgba(255, 255, 255, ${((1 - phase) * 0.5).toFixed(3)})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(
      pondPx.x + ox * ppu,
      pondPx.y + oy * ppu,
      (0.3 + phase * 1.1) * ppu,
      (0.2 + phase * 0.72) * ppu,
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
  }
  ctx.restore();

  // Wooden footbridge crossing Ripple Pond
  const bridgeCenter = worldToScreen(world.bridge, camera, width, height);
  const bw = world.bridge.width * ppu;
  const bh = world.bridge.height * ppu;
  ctx.save();
  ctx.fillStyle = "rgba(31, 41, 55, 0.16)";
  ctx.fillRect(bridgeCenter.x - bw / 2, bridgeCenter.y - bh / 2 + 6, bw, bh);

  ctx.fillStyle = "#c0996c";
  ctx.strokeStyle = "#6c5234";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(bridgeCenter.x - bw / 2, bridgeCenter.y - bh / 2, bw, bh, 5);
  ctx.fill();
  ctx.stroke();

  // Plank seams
  ctx.strokeStyle = "rgba(108, 82, 52, 0.45)";
  ctx.lineWidth = 1.2;
  const planks = 14;
  for (let i = 1; i < planks; i += 1) {
    const px = bridgeCenter.x - bw / 2 + (bw / planks) * i;
    ctx.beginPath();
    ctx.moveTo(px, bridgeCenter.y - bh / 2 + 2);
    ctx.lineTo(px, bridgeCenter.y + bh / 2 - 2);
    ctx.stroke();
  }
  ctx.restore();

  // Tiny hand-inked grass tufts scattered on the meadow
  ctx.save();
  ctx.strokeStyle = "rgba(88, 122, 74, 0.42)";
  ctx.lineWidth = 1.6;
  ctx.lineCap = "round";
  for (const tuft of world.tufts) {
    const sp = worldToScreen(tuft, camera, width, height);
    if (sp.x < -20 || sp.x > width + 20 || sp.y < -20 || sp.y > height + 20) {
      continue;
    }
    const h = 6 * tuft.scale;
    ctx.beginPath();
    ctx.moveTo(sp.x - 4, sp.y);
    ctx.lineTo(sp.x - 7, sp.y - h);
    ctx.moveTo(sp.x, sp.y);
    ctx.lineTo(sp.x, sp.y - h * 1.15);
    ctx.moveTo(sp.x + 4, sp.y);
    ctx.lineTo(sp.x + 7, sp.y - h * 0.9);
    ctx.stroke();
  }
  ctx.restore();

  // Optional faint drafting dots & coordinate ticks (off by default)
  if (showCoordinates) {
    const startX = Math.max(
      world.bounds.minX,
      Math.floor(camera.x - width / (2 * ppu)) - 1,
    );
    const endX = Math.min(
      world.bounds.maxX,
      Math.ceil(camera.x + width / (2 * ppu)) + 1,
    );
    const startY = Math.max(
      world.bounds.minY,
      Math.floor(camera.y - height / (2 * ppu)) - 1,
    );
    const endY = Math.min(
      world.bounds.maxY,
      Math.ceil(camera.y + height / (2 * ppu)) + 1,
    );
    ctx.save();
    ctx.fillStyle = "rgba(74, 120, 194, 0.25)";
    for (let x = startX; x <= endX; x += 2) {
      for (let y = startY; y <= endY; y += 2) {
        const sp = worldToScreen({ x, y }, camera, width, height);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // Subtle hover ground ripple under mouse pointer
  if (hoverPoint) {
    const hp = worldToScreen(hoverPoint, camera, width, height);
    ctx.save();
    ctx.strokeStyle = "rgba(74, 120, 194, 0.45)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(hp.x, hp.y, 14, 9, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Draws a single hand-sketched world prop anchored at its base coordinate.
 */
function drawProp(
  ctx: CanvasRenderingContext2D,
  prop: WorldProp,
  camera: WorldCamera,
  width: number,
  height: number,
): void {
  const sp = worldToScreen(prop, camera, width, height);
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const s = prop.scale * (ppu / 48);

  if (sp.x < -120 || sp.x > width + 120 || sp.y < -120 || sp.y > height + 140) {
    return;
  }

  ctx.save();
  ctx.translate(sp.x, sp.y);
  ctx.strokeStyle = "#2d3748";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (prop.kind === "flower") {
    ctx.fillStyle = prop.tint;
    ctx.beginPath();
    ctx.arc(0, -3 * s, 3.8 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff8dc";
    ctx.beginPath();
    ctx.arc(0, -3 * s, 1.6 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (prop.kind === "rock") {
    ctx.fillStyle = "rgba(31, 41, 55, 0.14)";
    ctx.beginPath();
    ctx.ellipse(0, 3 * s, 20 * s, 7 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = prop.tint;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, -6 * s, 17 * s, 11 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (prop.kind === "bush") {
    ctx.fillStyle = "rgba(31, 41, 55, 0.12)";
    ctx.beginPath();
    ctx.ellipse(0, 3 * s, 18 * s, 6 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = prop.tint;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(-8 * s, -8 * s, 10 * s, 0, Math.PI * 2);
    ctx.arc(8 * s, -7 * s, 9 * s, 0, Math.PI * 2);
    ctx.arc(0, -14 * s, 11 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (prop.kind === "pillar") {
    ctx.fillStyle = "rgba(31, 41, 55, 0.16)";
    ctx.beginPath();
    ctx.ellipse(2 * s, 4 * s, 20 * s, 7 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = prop.tint;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-13 * s, -54 * s, 26 * s, 56 * s, 4 * s);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#cdc5b8";
    ctx.beginPath();
    ctx.roundRect(-17 * s, -60 * s, 34 * s, 10 * s, 3 * s);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (prop.kind === "signpost") {
    ctx.fillStyle = "rgba(31, 41, 55, 0.14)";
    ctx.beginPath();
    ctx.ellipse(0, 2 * s, 12 * s, 4 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#7c5c3b";
    ctx.lineWidth = 2;
    ctx.fillRect(-3.5 * s, -42 * s, 7 * s, 42 * s);
    ctx.strokeRect(-3.5 * s, -42 * s, 7 * s, 42 * s);

    ctx.fillStyle = "#c8a374";
    ctx.beginPath();
    ctx.roundRect(-22 * s, -36 * s, 44 * s, 15 * s, 4 * s);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (prop.kind === "pine") {
    ctx.fillStyle = "rgba(31, 41, 55, 0.15)";
    ctx.beginPath();
    ctx.ellipse(0, 4 * s, 24 * s, 8 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#7a5b3e";
    ctx.lineWidth = 2;
    ctx.fillRect(-5 * s, -18 * s, 10 * s, 20 * s);
    ctx.strokeRect(-5 * s, -18 * s, 10 * s, 20 * s);

    ctx.fillStyle = prop.tint;
    ctx.beginPath();
    ctx.moveTo(0, -82 * s);
    ctx.lineTo(-26 * s, -38 * s);
    ctx.lineTo(26 * s, -38 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, -64 * s);
    ctx.lineTo(-30 * s, -16 * s);
    ctx.lineTo(30 * s, -16 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Round storybook tree
  ctx.fillStyle = "rgba(31, 41, 55, 0.15)";
  ctx.beginPath();
  ctx.ellipse(0, 4 * s, 26 * s, 9 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#8a6848";
  ctx.lineWidth = 2;
  ctx.fillRect(-6 * s, -28 * s, 12 * s, 30 * s);
  ctx.strokeRect(-6 * s, -28 * s, 12 * s, 30 * s);

  ctx.fillStyle = prop.tint;
  ctx.beginPath();
  ctx.arc(0, -48 * s, 26 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#82b476";
  ctx.beginPath();
  ctx.arc(-8 * s, -56 * s, 12 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draws the character's recent breadcrumb path and active target waypoint.
 */
function drawTrailAndTarget(
  ctx: CanvasRenderingContext2D,
  camera: WorldCamera,
  width: number,
  height: number,
  state: WandererState,
): void {
  ctx.save();

  if (state.trail.length > 1) {
    for (let i = 1; i < state.trail.length; i += 1) {
      const prevPoint = state.trail[i - 1];
      const currPoint = state.trail[i];
      if (!prevPoint || !currPoint) continue;
      const prev = worldToScreen(prevPoint, camera, width, height);
      const curr = worldToScreen(currPoint, camera, width, height);
      const alpha = (i / state.trail.length) * 0.34;
      ctx.strokeStyle =
        state.activity === "dodging"
          ? `rgba(14, 165, 233, ${(alpha * 1.6).toFixed(3)})`
          : `rgba(74, 120, 194, ${alpha.toFixed(3)})`;
      ctx.lineWidth = state.activity === "dodging" ? 3.5 : 2.2;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(curr.x, curr.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  const dx = state.target.x - state.position.x;
  const dy = state.target.y - state.position.y;
  if (Math.hypot(dx, dy) > 0.16 && state.activity !== "dodging") {
    const tp = worldToScreen(state.target, camera, width, height);
    ctx.strokeStyle = "rgba(232, 106, 66, 0.78)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(tp.x, tp.y, 12, 7.5, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "rgba(232, 106, 66, 0.9)";
    ctx.beginPath();
    ctx.arc(tp.x, tp.y, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Draws fading afterimage silhouettes emitted during a dodge dash.
 */
function drawAfterimages(
  ctx: CanvasRenderingContext2D,
  camera: WorldCamera,
  width: number,
  height: number,
  state: WandererState,
  image: HTMLImageElement | null,
): void {
  if (state.afterimages.length === 0) return;
  const scale = camera.pixelsPerUnit * camera.zoom;
  const spriteSize = Math.max(66, Math.min(118, scale * 1.44));

  for (const ghost of state.afterimages) {
    const pos = worldToScreen(ghost.point, camera, width, height);
    ctx.save();
    ctx.globalAlpha = Math.max(0, ghost.alpha * 0.52);
    ctx.translate(pos.x, pos.y);
    ctx.scale(ghost.facing * 1.08, 0.92);
    if (image?.complete && image.naturalWidth > 0) {
      ctx.drawImage(
        image,
        -spriteSize / 2,
        -spriteSize * 0.9,
        spriteSize,
        spriteSize,
      );
    } else {
      ctx.fillStyle = "#38bdf8";
      ctx.beginPath();
      ctx.arc(0, -spriteSize * 0.35, spriteSize * 0.25, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/**
 * Computes the character's subtle sprite lean angle in radians.
 * @param state - Current simulation snapshot
 * @param isWalking - Whether the character is actively stepping
 * @param isDodging - Whether the character is mid-dodge
 * @param reducedMotion - Whether motion animations are disabled
 * @returns Rotation angle in radians
 */
function computeCharacterTilt(
  state: WandererState,
  isWalking: boolean,
  isDodging: boolean,
  reducedMotion: boolean,
): number {
  if (reducedMotion) return 0;
  if (isDodging) return state.facing * 0.28;
  if (isWalking) return Math.sin(state.walkPhase) * 0.075;
  return 0;
}

/**
 * Draws the character sprite with idle breathing, walk stride, dodge stretch,
 * shadow, and subtle diegetic cooldown ring.
 */
function drawCharacter(
  ctx: CanvasRenderingContext2D,
  camera: WorldCamera,
  width: number,
  height: number,
  state: WandererState,
  image: HTMLImageElement | null,
  reducedMotion: boolean,
  dodgeCooldownTotal: number,
): void {
  const pos = worldToScreen(state.position, camera, width, height);
  const scale = camera.pixelsPerUnit * camera.zoom;
  const spriteSize = Math.max(66, Math.min(118, scale * 1.44));
  const isWalking =
    state.activity === "walking" || state.activity === "wandering";
  const isDodging = state.activity === "dodging";

  const bobY =
    !reducedMotion && isWalking ? Math.abs(Math.sin(state.walkPhase)) * 8 : 0;
  const dodgeLift = !reducedMotion && isDodging ? 10 : 0;
  const breath =
    !reducedMotion && state.activity === "idle"
      ? Math.sin(state.idlePhase) * 0.035
      : 0;
  const tilt = computeCharacterTilt(state, isWalking, isDodging, reducedMotion);
  const scaleX = isDodging ? 1.18 : 1 - breath * 0.6;
  const scaleY = isDodging ? 0.84 : 1 + breath;
  const shadowScale = 1 - Math.min(0.28, (bobY + dodgeLift) * 0.025);

  ctx.save();

  // Diegetic ground ring showing dodge recharge directly beneath feet
  if (state.dodgeCooldownRemainingSeconds > 0 && dodgeCooldownTotal > 0) {
    const progress =
      1 - state.dodgeCooldownRemainingSeconds / dodgeCooldownTotal;
    ctx.strokeStyle = "rgba(14, 165, 233, 0.78)";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(
      pos.x,
      pos.y + 4,
      spriteSize * 0.34,
      -Math.PI / 2,
      -Math.PI / 2 + progress * Math.PI * 2,
    );
    ctx.stroke();
  }

  // Soft contact shadow
  ctx.fillStyle = isDodging
    ? "rgba(14, 165, 233, 0.25)"
    : "rgba(31, 41, 55, 0.2)";
  ctx.beginPath();
  ctx.ellipse(
    pos.x,
    pos.y + 4,
    spriteSize * 0.28 * shadowScale,
    spriteSize * 0.095 * shadowScale,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  ctx.translate(pos.x, pos.y - bobY - dodgeLift);
  ctx.rotate(tilt);
  ctx.scale(state.facing * scaleX, scaleY);

  if (image?.complete && image.naturalWidth > 0) {
    ctx.drawImage(
      image,
      -spriteSize / 2,
      -spriteSize * 0.9,
      spriteSize,
      spriteSize,
    );
  } else {
    ctx.fillStyle = "#4a78c2";
    ctx.beginPath();
    ctx.arc(0, -spriteSize * 0.35, spriteSize * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Full-bleed HTML5 canvas rendering the open sketchbook world with a smooth
 * follow camera, depth-sorted props, walking, wandering, and Spacebar dodge.
 * @param props - World map, camera ref, sprite URL, simulation ref, and callbacks
 * @returns Interactive world canvas element
 */
export function GridPlaneCanvas({
  cameraRef,
  characterImageSrc,
  config,
  fogRef,
  menuOpen,
  onHudUpdate,
  onMapClick,
  onPlayFootstep,
  onPlaySound,
  showCoordinates,
  stateRef,
  viewportSizeRef,
  world,
}: GridPlaneCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const pressedKeysRef = useRef<Set<string>>(new Set());
  const hoverPointRef = useRef<GridPoint | null>(null);
  const showCoordsRef = useRef(showCoordinates);
  const menuOpenRef = useRef(menuOpen);
  const onHudUpdateRef = useRef(onHudUpdate);
  const onPlayFootstepRef = useRef(onPlayFootstep);
  const onPlaySoundRef = useRef(onPlaySound);

  useEffect(() => {
    showCoordsRef.current = showCoordinates;
  }, [showCoordinates]);

  useEffect(() => {
    onPlayFootstepRef.current = onPlayFootstep;
  }, [onPlayFootstep]);

  useEffect(() => {
    onPlaySoundRef.current = onPlaySound;
  }, [onPlaySound]);

  useEffect(() => {
    menuOpenRef.current = menuOpen;
    if (menuOpen) {
      pressedKeysRef.current.clear();
    }
  }, [menuOpen]);

  useEffect(() => {
    onHudUpdateRef.current = onHudUpdate;
  }, [onHudUpdate]);

  useEffect(() => {
    const img = new Image();
    img.src = characterImageSrc;
    imageRef.current = img;
    return () => {
      if (imageRef.current === img) {
        imageRef.current = null;
      }
    };
  }, [characterImageSrc]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (menuOpenRef.current) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA")
      ) {
        return;
      }
      if (MOVEMENT_KEYS.has(event.code)) {
        event.preventDefault();
        pressedKeysRef.current.add(event.code);
        return;
      }
      if (event.code === "Space" && !event.repeat) {
        event.preventDefault();
        stateRef.current = requestDodge(
          stateRef.current,
          readMoveInput(pressedKeysRef.current),
          config,
        );
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      pressedKeysRef.current.delete(event.code);
    };

    const clearKeys = () => {
      pressedKeysRef.current.clear();
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", clearKeys);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", clearKeys);
    };
  }, [config, stateRef]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      viewportSizeRef.current = { height, width };
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const resolveCollision = (point: GridPoint) =>
      resolveWorldPosition(point, world);

    // Pre-sort props once; only the player slot shifts relative to them.
    const sortedProps = [...world.props].sort((a, b) => b.y - a.y);
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const dustPuffs: DustPuff[] = [];
    let prevActivity: WandererActivity = stateRef.current.activity;
    let prevReadyFlash = false;
    let prevStepIndex = Math.floor(stateRef.current.walkPhase / Math.PI);
    let footParity = 0;
    let dustTimer = 0;
    let lastTime = performance.now();
    let lastHudKey = "";
    let frameId = 0;

    const spawnPuff = (
      point: GridPoint,
      color: string,
      radius: number,
      spread: number,
    ) => {
      dustPuffs.push({
        alpha: 0.62,
        color,
        radius,
        vx: (Math.random() - 0.5) * spread,
        vy: 0.15 + Math.random() * 0.45,
        x: point.x + (Math.random() - 0.5) * 0.25,
        y: point.y - 0.05,
      });
      if (dustPuffs.length > 36) dustPuffs.shift();
    };

    const renderFrame = (now: number) => {
      const dtSeconds = (now - lastTime) / 1000;
      const clampedDt = Math.min(0.1, Math.max(0, dtSeconds));
      lastTime = now;
      const timeSeconds = now / 1000;
      const { height, width } = viewportSizeRef.current;

      const moveInput = menuOpenRef.current
        ? { x: 0, y: 0 }
        : readMoveInput(pressedKeysRef.current);
      const rawNextState = stepWanderer(
        stateRef.current,
        dtSeconds,
        config,
        Math.random,
        moveInput,
        resolveCollision,
      );
      // Stop cleanly after arriving at a clicked destination instead of auto-wandering.
      const nextState =
        rawNextState.mode === "auto" && !rawNextState.isMoving
          ? { ...rawNextState, mode: "paused" as const }
          : rawNextState;
      stateRef.current = nextState;

      // Trigger movement & ability sound effects synchronously with animation contacts
      const enteredDodge =
        nextState.activity === "dodging" && prevActivity !== "dodging";
      const landedFromDodge =
        prevActivity === "dodging" && nextState.activity !== "dodging";
      if (enteredDodge) {
        onPlaySoundRef.current?.(THE_WANDERERS_AUDIO_IDS.dodge, {
          pitchJitter: 0.06,
        });
      } else if (landedFromDodge) {
        footParity = 1 - footParity;
        onPlayFootstepRef.current?.({
          foot: footParity === 0 ? "left" : "right",
          speedRatio: 1.05,
          surface: getSurfaceAt(nextState.position, world),
        });
      }

      const isWalkingOrWandering =
        nextState.activity === "walking" || nextState.activity === "wandering";
      const stepIndex = Math.floor(nextState.walkPhase / Math.PI);
      if (isWalkingOrWandering) {
        const startedMoving =
          prevActivity !== "walking" && prevActivity !== "wandering";
        if (stepIndex > prevStepIndex || startedMoving) {
          footParity = 1 - footParity;
          const currentSpeed = Math.hypot(
            nextState.velocity.x,
            nextState.velocity.y,
          );
          const speedRatio =
            currentSpeed / Math.max(0.1, config.walkSpeedCellsPerSecond);
          onPlayFootstepRef.current?.({
            foot: footParity === 0 ? "left" : "right",
            speedRatio: Math.max(0.45, Math.min(1.05, speedRatio)),
            surface: getSurfaceAt(nextState.position, world),
          });
        }
      }
      prevStepIndex = stepIndex;

      const isReadyFlash = nextState.dodgeReadyFlashSeconds > 0;
      if (isReadyFlash && !prevReadyFlash) {
        onPlaySoundRef.current?.(THE_WANDERERS_AUDIO_IDS.dodgeReady, {
          pitchJitter: 0.04,
        });
      }
      prevReadyFlash = isReadyFlash;

      // Spawn light footstep puffs and crisp dodge launch bursts for fluid feel
      if (!motionQuery.matches) {
        if (enteredDodge) {
          for (let i = 0; i < 6; i += 1) {
            spawnPuff(
              nextState.position,
              "#bae6fd",
              9 + Math.random() * 5,
              2.2,
            );
          }
        } else if (isWalkingOrWandering) {
          dustTimer -= clampedDt;
          if (dustTimer <= 0) {
            dustTimer = nextState.activity === "walking" ? 0.14 : 0.28;
            spawnPuff(
              nextState.position,
              "rgba(182, 168, 138, 0.85)",
              5 + Math.random() * 3,
              0.7,
            );
          }
        }

        for (let i = dustPuffs.length - 1; i >= 0; i -= 1) {
          const puff = dustPuffs[i];
          if (!puff) continue;
          puff.x += puff.vx * clampedDt;
          puff.y += puff.vy * clampedDt;
          puff.radius += clampedDt * 12;
          puff.alpha -= clampedDt * 1.9;
          if (puff.alpha <= 0.02) dustPuffs.splice(i, 1);
        }
      }
      prevActivity = nextState.activity;

      revealFogAt(
        fogRef.current,
        nextState.position,
        DEFAULT_FOG_REVEAL_RADIUS,
      );

      const nextCamera = stepCamera(
        cameraRef.current,
        nextState.position,
        width,
        height,
        world.bounds,
        dtSeconds,
      );
      cameraRef.current = nextCamera;

      drawTerrain(
        ctx,
        world,
        nextCamera,
        width,
        height,
        timeSeconds,
        showCoordsRef.current,
        hoverPointRef.current,
      );
      drawTrailAndTarget(ctx, nextCamera, width, height, nextState);

      // Soft footstep & dodge dust puffs
      for (const puff of dustPuffs) {
        const sp = worldToScreen(puff, nextCamera, width, height);
        ctx.save();
        ctx.globalAlpha = Math.max(0, puff.alpha);
        ctx.fillStyle = puff.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, puff.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      drawAfterimages(
        ctx,
        nextCamera,
        width,
        height,
        nextState,
        imageRef.current,
      );

      // Depth-sort character among trees, pillars, rocks, and flowers
      let playerDrawn = false;
      for (const prop of sortedProps) {
        if (!playerDrawn && nextState.position.y > prop.y) {
          drawCharacter(
            ctx,
            nextCamera,
            width,
            height,
            nextState,
            imageRef.current,
            motionQuery.matches,
            config.dodgeCooldownSeconds,
          );
          playerDrawn = true;
        }
        drawProp(ctx, prop, nextCamera, width, height);
      }
      if (!playerDrawn) {
        drawCharacter(
          ctx,
          nextCamera,
          width,
          height,
          nextState,
          imageRef.current,
          motionQuery.matches,
          config.dodgeCooldownSeconds,
        );
      }

      const regionName = getRegionName(nextState.position, world);
      const exploredPercent = getExploredPercent(fogRef.current);
      const cooldownDisplay =
        nextState.dodgeCooldownRemainingSeconds.toFixed(1);
      const manaDisplay = Math.floor(nextState.mana);
      const healthDisplay = Math.floor(nextState.health);
      const ready = canTriggerDodge(nextState, config);
      const dodgeBuffered = nextState.dodgeBufferRemainingSeconds > 0;
      const dodgeReadyFlash = nextState.dodgeReadyFlashSeconds > 0;
      const hudKey = `${nextState.position.x.toFixed(1)},${nextState.position.y.toFixed(1)}|${nextState.activity}|${cooldownDisplay}|${manaDisplay}|${healthDisplay}|${ready}|${dodgeBuffered}|${dodgeReadyFlash}|${regionName}|${exploredPercent}`;
      if (hudKey !== lastHudKey) {
        lastHudKey = hudKey;
        onHudUpdateRef.current({
          activity: nextState.activity,
          canDodge: ready,
          dodgeBuffered,
          dodgeCooldownRemaining: nextState.dodgeCooldownRemainingSeconds,
          dodgeReadyFlash,
          exploredPercent,
          facing: nextState.facing,
          health: nextState.health,
          mana: nextState.mana,
          maxHealth: nextState.maxHealth,
          maxMana: nextState.maxMana,
          position: nextState.position,
          regionName,
          target: nextState.target,
        });
      }

      frameId = window.requestAnimationFrame(renderFrame);
    };

    frameId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(frameId);
      observer.disconnect();
    };
  }, [cameraRef, config, fogRef, stateRef, viewportSizeRef, world]);

  /**
   * Unprojects a canvas click into world space so the character walks there.
   * @param event - Mouse click on the world canvas
   */
  const handleCanvasClick = (
    event: React.MouseEvent<HTMLCanvasElement>,
  ): void => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    const point = screenToWorld(
      px,
      py,
      cameraRef.current,
      rect.width,
      rect.height,
      world.bounds,
    );
    onMapClick(resolveWorldPosition(point, world));
  };

  /**
   * Tracks the hovered ground coordinate for a subtle targeting ripple.
   * @param event - Mouse movement over the canvas
   */
  const handlePointerMove = (
    event: React.MouseEvent<HTMLCanvasElement>,
  ): void => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    hoverPointRef.current = screenToWorld(
      event.clientX - rect.left,
      event.clientY - rect.top,
      cameraRef.current,
      rect.width,
      rect.height,
      world.bounds,
    );
  };

  return (
    <canvas
      aria-label="Open sketchbook world. Use WASD or Arrow keys to walk, Space to dodge, or click anywhere to move."
      className={styles.canvas}
      onClick={handleCanvasClick}
      onMouseLeave={() => {
        hoverPointRef.current = null;
      }}
      onMouseMove={handlePointerMove}
      ref={canvasRef}
    />
  );
}
