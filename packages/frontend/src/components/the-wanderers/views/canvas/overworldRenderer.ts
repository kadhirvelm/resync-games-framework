import {
  BRAMBLEWICK_TOWER_POS,
  OVERWORLD_CAMPFIRE_POS,
  OVERWORLD_ROAD_LANTERNS,
  OVERWORLD_WATCH_CAIRN_POS,
} from "../../logic/overworld";
import {
  type GridPoint,
  type WorldCamera,
  worldToScreen,
} from "../../logic/wandererSimulation";
import type { WorldMapData } from "../../logic/worldMap";

/**
 * Draws a single hand-inked timber fence rail between two world coordinates.
 */
function drawFenceRail(
  ctx: CanvasRenderingContext2D,
  camera: WorldCamera,
  width: number,
  height: number,
  a: GridPoint,
  b: GridPoint,
  railHeightUnits: number,
  thicknessUnits: number,
): void {
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const p1 = worldToScreen(a, camera, width, height);
  const p2 = worldToScreen(b, camera, width, height);
  const offY = -railHeightUnits * ppu;
  const thick = Math.max(4, thicknessUnits * ppu);

  ctx.save();
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(44, 38, 28, 0.14)";
  ctx.lineWidth = thick * 1.1;
  ctx.beginPath();
  ctx.moveTo(p1.x + 2, p1.y + 3);
  ctx.lineTo(p2.x + 2, p2.y + 3);
  ctx.stroke();

  ctx.strokeStyle = "#3f3124";
  ctx.lineWidth = thick + 3.2;
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y + offY);
  ctx.lineTo(p2.x, p2.y + offY);
  ctx.stroke();

  ctx.strokeStyle = "#b58c64";
  ctx.lineWidth = thick;
  ctx.stroke();

  ctx.strokeStyle = "#d4b08c";
  ctx.lineWidth = Math.max(1.4, thick * 0.28);
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y + offY - thick * 0.24);
  ctx.lineTo(p2.x, p2.y + offY - thick * 0.24);
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws a single vertical fence post matching Haven Town's warm timber style.
 */
function drawFencePost(
  ctx: CanvasRenderingContext2D,
  camera: WorldCamera,
  width: number,
  height: number,
  wx: number,
  wy: number,
): void {
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const sp = worldToScreen({ x: wx, y: wy }, camera, width, height);
  if (sp.x < -60 || sp.x > width + 60 || sp.y < -80 || sp.y > height + 60) {
    return;
  }
  const postW = Math.max(8, 0.24 * ppu);
  const postH = Math.max(22, 0.72 * ppu);

  ctx.save();
  ctx.fillStyle = "rgba(44, 38, 28, 0.2)";
  ctx.beginPath();
  ctx.ellipse(
    sp.x + 2,
    sp.y + 2,
    postW * 0.85,
    postW * 0.42,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  ctx.fillStyle = "#a37b56";
  ctx.strokeStyle = "#3f3124";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(sp.x - postW * 0.5, sp.y - postH, postW, postH, [4, 4, 2, 2]);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#d4b08c";
  ctx.beginPath();
  ctx.roundRect(
    sp.x - postW * 0.44,
    sp.y - postH + 1.5,
    postW * 0.88,
    Math.max(4, postW * 0.42),
    2,
  );
  ctx.fill();
  ctx.restore();
}

/**
 * Draws a fence segment with posts spaced evenly along it.
 */
function drawFenceSpan(
  ctx: CanvasRenderingContext2D,
  camera: WorldCamera,
  width: number,
  height: number,
  a: GridPoint,
  b: GridPoint,
  postGap = 1.8,
): void {
  drawFenceRail(ctx, camera, width, height, a, b, 0.24, 0.13);
  drawFenceRail(ctx, camera, width, height, a, b, 0.5, 0.14);
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  const steps = Math.max(1, Math.round(dist / postGap));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    drawFencePost(
      ctx,
      camera,
      width,
      height,
      a.x + (b.x - a.x) * t,
      a.y + (b.y - a.y) * t,
    );
  }
}

/**
 * Draws warm wooden lantern posts lining the cobbled road so sightlines pull
 * the player naturally toward Bramblewick without quest arrows.
 */
function drawRoadLantern(
  ctx: CanvasRenderingContext2D,
  camera: WorldCamera,
  width: number,
  height: number,
  point: GridPoint,
  timeSeconds: number,
  seedIdx: number,
): void {
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const sp = worldToScreen(point, camera, width, height);
  if (sp.x < -120 || sp.x > width + 120 || sp.y < -160 || sp.y > height + 120) {
    return;
  }
  const h = Math.max(42, 1.55 * ppu);
  const w = Math.max(6, 0.16 * ppu);
  const flicker = 0.88 + Math.sin(timeSeconds * 3.1 + seedIdx * 2.3) * 0.12;
  const glowR = Math.max(42, 1.85 * ppu * flicker);

  ctx.save();
  const grad = ctx.createRadialGradient(
    sp.x + w * 1.8,
    sp.y - h * 0.82,
    4,
    sp.x + w * 1.8,
    sp.y - h * 0.82,
    glowR,
  );
  grad.addColorStop(0, "rgba(255, 224, 130, 0.34)");
  grad.addColorStop(0.45, "rgba(251, 191, 36, 0.12)");
  grad.addColorStop(1, "rgba(251, 191, 36, 0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(sp.x + w * 1.8, sp.y - h * 0.82, glowR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(44, 38, 28, 0.2)";
  ctx.beginPath();
  ctx.ellipse(sp.x + 2, sp.y + 2, w * 1.8, w * 0.7, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#8a684a";
  ctx.strokeStyle = "#3f3124";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(sp.x - w * 0.5, sp.y - h, w, h, 3);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(sp.x, sp.y - h * 0.92);
  ctx.lineTo(sp.x + w * 2.2, sp.y - h * 0.92);
  ctx.strokeStyle = "#3f3124";
  ctx.lineWidth = 4;
  ctx.stroke();

  const lx = sp.x + w * 1.9;
  const ly = sp.y - h * 0.77;
  ctx.fillStyle = "#ffdb57";
  ctx.strokeStyle = "#263349";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(lx - w * 0.72, ly - w * 0.9, w * 1.44, w * 1.75, 4);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws the Old Watch Cairn standing stones on the northern ridge detour.
 */
function drawWatchCairn(
  ctx: CanvasRenderingContext2D,
  camera: WorldCamera,
  width: number,
  height: number,
): void {
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const c = worldToScreen(OVERWORLD_WATCH_CAIRN_POS, camera, width, height);
  if (c.x < -220 || c.x > width + 220 || c.y < -220 || c.y > height + 220) {
    return;
  }

  ctx.save();
  ctx.strokeStyle = "rgba(71, 85, 105, 0.35)";
  ctx.fillStyle = "rgba(226, 232, 240, 0.35)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, 2.8 * ppu, 1.8 * ppu, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const stones: Array<{ dx: number; dy: number; h: number; w: number }> = [
    { dx: -2.2, dy: -0.4, h: 1.55, w: 0.65 },
    { dx: -0.9, dy: -1.4, h: 2.05, w: 0.72 },
    { dx: 1.0, dy: -1.3, h: 1.8, w: 0.68 },
    { dx: 2.2, dy: -0.2, h: 1.4, w: 0.6 },
  ];
  for (const st of stones) {
    const sx = c.x + st.dx * ppu;
    const sy = c.y + st.dy * ppu;
    const sw = st.w * ppu;
    const sh = st.h * ppu;
    ctx.fillStyle = "rgba(44, 38, 28, 0.16)";
    ctx.beginPath();
    ctx.ellipse(sx + 3, sy + 2, sw * 0.65, sw * 0.25, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#94a3b8";
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(sx - sw * 0.5, sy);
    ctx.lineTo(sx - sw * 0.36, sy - sh * 0.85);
    ctx.lineTo(sx, sy - sh);
    ctx.lineTo(sx + sw * 0.38, sy - sh * 0.78);
    ctx.lineTo(sx + sw * 0.5, sy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws the halfway Wayfarer's Rest campfire glow & log benches.
 */
function drawCampfireRestDecoration(
  ctx: CanvasRenderingContext2D,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const sp = worldToScreen(OVERWORLD_CAMPFIRE_POS, camera, width, height);
  if (sp.x < -200 || sp.x > width + 200 || sp.y < -200 || sp.y > height + 200) {
    return;
  }
  const pulse = 0.92 + Math.sin(timeSeconds * 4.2) * 0.08;
  const glowR = 3.2 * ppu * pulse;

  ctx.save();
  const grad = ctx.createRadialGradient(sp.x, sp.y, 8, sp.x, sp.y, glowR);
  grad.addColorStop(0, "rgba(251, 146, 60, 0.32)");
  grad.addColorStop(0.55, "rgba(253, 186, 116, 0.14)");
  grad.addColorStop(1, "rgba(253, 186, 116, 0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(sp.x, sp.y, glowR, glowR * 0.72, 0, 0, Math.PI * 2);
  ctx.fill();

  for (const dir of [-1, 1]) {
    const bx = sp.x + dir * 2.1 * ppu;
    const by = sp.y + 0.35 * ppu;
    ctx.fillStyle = "#8f623d";
    ctx.strokeStyle = "#3f3124";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(bx - 0.65 * ppu, by - 0.18 * ppu, 1.3 * ppu, 0.36 * ppu, 8);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws Haven Town's perimeter fence with the East Gate opened (`y ∈ [-2.4, 2.4]`)
 * leading out to the standalone Whispering Meadow wild road screen.
 */
export function drawHavenEastGateFence(
  ctx: CanvasRenderingContext2D,
  world: WorldMapData,
  camera: WorldCamera,
  width: number,
  height: number,
): void {
  const fMinX = world.bounds.minX + 0.65;
  const fMaxX = world.bounds.maxX - 0.65;
  const fMinY = world.bounds.minY + 0.65;
  const fMaxY = world.bounds.maxY - 0.65;
  drawFenceSpan(
    ctx,
    camera,
    width,
    height,
    { x: fMinX, y: fMaxY },
    { x: -3.1, y: fMaxY },
  );
  drawFenceSpan(
    ctx,
    camera,
    width,
    height,
    { x: 3.1, y: fMaxY },
    { x: fMaxX, y: fMaxY },
  );
  drawFenceSpan(
    ctx,
    camera,
    width,
    height,
    { x: fMinX, y: fMinY },
    { x: fMinX, y: fMaxY },
  );
  drawFenceSpan(
    ctx,
    camera,
    width,
    height,
    { x: fMinX, y: fMinY },
    { x: fMaxX, y: fMinY },
  );
  drawFenceSpan(
    ctx,
    camera,
    width,
    height,
    { x: fMaxX, y: 2.4 },
    { x: fMaxX, y: fMaxY },
  );
  drawFenceSpan(
    ctx,
    camera,
    width,
    height,
    { x: fMaxX, y: fMinY },
    { x: fMaxX, y: -2.4 },
  );
}

/**
 * Draws the standalone **Bramblewick** safe town timber fence with its open
 * West Gate (`y ∈ [-2.6, 2.6]`) and northern clearing for sealed Tower II.
 */
export function drawBramblewickFence(
  ctx: CanvasRenderingContext2D,
  world: WorldMapData,
  camera: WorldCamera,
  width: number,
  height: number,
): void {
  const fMinX = world.bounds.minX + 0.65;
  const fMaxX = world.bounds.maxX - 0.65;
  const fMinY = world.bounds.minY + 0.65;
  const fMaxY = world.bounds.maxY - 0.65;
  drawFenceSpan(
    ctx,
    camera,
    width,
    height,
    { x: fMinX, y: fMaxY },
    { x: BRAMBLEWICK_TOWER_POS.x - 3.2, y: fMaxY },
  );
  drawFenceSpan(
    ctx,
    camera,
    width,
    height,
    { x: BRAMBLEWICK_TOWER_POS.x + 3.2, y: fMaxY },
    { x: fMaxX, y: fMaxY },
  );
  drawFenceSpan(
    ctx,
    camera,
    width,
    height,
    { x: fMaxX, y: fMinY },
    { x: fMaxX, y: fMaxY },
  );
  drawFenceSpan(
    ctx,
    camera,
    width,
    height,
    { x: fMinX, y: fMinY },
    { x: fMaxX, y: fMinY },
  );
  drawFenceSpan(
    ctx,
    camera,
    width,
    height,
    { x: fMinX, y: 2.6 },
    { x: fMinX, y: fMaxY },
  );
  drawFenceSpan(
    ctx,
    camera,
    width,
    height,
    { x: fMinX, y: fMinY },
    { x: fMinX, y: -2.6 },
  );
}

/**
 * Draws the standalone **Whispering Meadow Wild Road** landmarks (Watch Cairn
 * standing stones, halfway campfire glow & benches, and leading-line road lanterns).
 */
export function drawOverworldWildsScenery(
  ctx: CanvasRenderingContext2D,
  _world: WorldMapData,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  drawWatchCairn(ctx, camera, width, height);
  drawCampfireRestDecoration(ctx, camera, width, height, timeSeconds);
  for (let i = 0; i < OVERWORLD_ROAD_LANTERNS.length; i += 1) {
    const lantern = OVERWORLD_ROAD_LANTERNS[i];
    if (lantern) {
      drawRoadLantern(ctx, camera, width, height, lantern, timeSeconds, i);
    }
  }
}
