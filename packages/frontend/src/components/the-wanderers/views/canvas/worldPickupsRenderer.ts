import { type ForageSpot, REGION_LORE_SPOTS } from "../../data/regionContent";
import type {
  GameplayState,
  WorldBoostPickup,
  WorldItemPickup,
} from "../../logic/gameplayLoop";
import {
  type GridPoint,
  type WorldCamera,
  worldToScreen,
} from "../../logic/wandererSimulation";
import { drawWorldLabel } from "./canvasHelpers";
import { drawVisualSetSlot } from "./visualSetResolver";

/**
 * Draws a single recessed stone-engraved keycap on the Origin Clearing plaza.
 */
function drawCarvedKeycap(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
): void {
  // Subtle light lower bevel to give an etched-into-stone feel
  ctx.fillStyle = "rgba(255, 250, 240, 0.55)";
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - h / 2 + 1.5, w, h, 5);
  ctx.fill();

  ctx.fillStyle = "rgba(196, 186, 166, 0.65)";
  ctx.strokeStyle = "rgba(92, 82, 66, 0.52)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - h / 2, w, h, 5);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "rgba(74, 65, 52, 0.78)";
  ctx.font = `800 ${Math.max(9, Math.round(h * 0.5))}px var(--font-inter), system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x, y + 0.5);
}

/**
 * Engraves core movement, dodge, attack, and inspect controls directly into
 * the Origin Clearing stone plaza so players can learn by looking at spawn.
 */
export function drawEngravedOriginControls(
  ctx: CanvasRenderingContext2D,
  camera: WorldCamera,
  width: number,
  height: number,
): void {
  const origin = worldToScreen({ x: 0, y: 0 }, camera, width, height);
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const keySize = Math.max(18, Math.round(ppu * 0.34));
  const gap = Math.max(3, Math.round(keySize * 0.16));

  ctx.save();
  // Left cluster: W A S D engraved into the west side of the stone plaza
  const wasdX = origin.x - ppu * 1.15;
  const wasdY = origin.y + ppu * 0.62;
  drawCarvedKeycap(ctx, wasdX, wasdY - keySize - gap, keySize, keySize, "W");
  drawCarvedKeycap(ctx, wasdX - keySize - gap, wasdY, keySize, keySize, "A");
  drawCarvedKeycap(ctx, wasdX, wasdY, keySize, keySize, "S");
  drawCarvedKeycap(ctx, wasdX + keySize + gap, wasdY, keySize, keySize, "D");

  ctx.fillStyle = "rgba(88, 78, 62, 0.65)";
  ctx.font = `700 ${Math.max(8, Math.round(ppu * 0.14))}px var(--font-inter), system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText("MOVE", wasdX, wasdY + keySize * 0.85);

  // Right cluster: SPACE bar engraved into the east side of the stone plaza
  const spaceX = origin.x + ppu * 1.15;
  const spaceY = origin.y + ppu * 0.62;
  const spaceW = Math.round(keySize * 2.9);
  drawCarvedKeycap(ctx, spaceX, spaceY, spaceW, keySize, "SPACE");
  ctx.fillStyle = "rgba(88, 78, 62, 0.65)";
  ctx.fillText("DODGE", spaceX, spaceY + keySize * 0.85);

  // Subtle bottom etching for Attack & Character Sheet
  ctx.fillStyle = "rgba(88, 78, 62, 0.56)";
  ctx.font = `700 ${Math.max(8, Math.round(ppu * 0.135))}px var(--font-inter), system-ui, sans-serif`;
  ctx.fillText(
    "LMB · RMB · Q · E · ABILITIES     ·     C · INSPECT",
    origin.x,
    origin.y + ppu * 1.48,
  );
  ctx.restore();
}

/**
 * Draws the subtle difficulty ring hints on the ground so players can sense
 * concentric risk/reward zones radiating from Origin Clearing.
 */
export function drawDifficultyRings(
  ctx: CanvasRenderingContext2D,
  camera: WorldCamera,
  width: number,
  height: number,
): void {
  const origin = worldToScreen({ x: 0, y: 0 }, camera, width, height);
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const rings = [
    { color: "rgba(130, 114, 82, 0.14)", radius: 6.5 },
    { color: "rgba(194, 120, 48, 0.14)", radius: 13 },
    { color: "rgba(185, 68, 52, 0.13)", radius: 19.5 },
  ];

  ctx.save();
  ctx.lineWidth = 1.6;
  ctx.setLineDash([8, 10]);
  for (const ring of rings) {
    ctx.strokeStyle = ring.color;
    ctx.beginPath();
    ctx.arc(origin.x, origin.y, ring.radius * ppu, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();
}

/**
 * Draws baked-in world lore stones (with a subtle shimmer if undiscovered).
 */
export function drawLoreSpots(
  ctx: CanvasRenderingContext2D,
  gameplay: GameplayState,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const ppu = camera.pixelsPerUnit * camera.zoom;

  for (const spot of REGION_LORE_SPOTS) {
    // Origin signpost already has a physical prop; draw only a gentle shimmer there.
    const sp = worldToScreen(spot.point, camera, width, height);
    const discovered = gameplay.discoveredLoreIds.includes(spot.id);
    const bob = Math.sin(timeSeconds * 3 + spot.point.x) * 3;

    ctx.save();
    if (spot.id !== "lore-containment-post") {
      ctx.fillStyle = "rgba(44, 52, 66, 0.16)";
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y + 4, ppu * 0.34, ppu * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#c9bfa9";
      ctx.strokeStyle = "#3f3a34";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(
        sp.x - ppu * 0.22,
        sp.y - ppu * 0.52,
        ppu * 0.44,
        ppu * 0.54,
        [10, 10, 4, 4],
      );
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = discovered ? "#8b8170" : "#b45309";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(sp.x - ppu * 0.1, sp.y - ppu * 0.34);
      ctx.lineTo(sp.x + ppu * 0.1, sp.y - ppu * 0.34);
      ctx.moveTo(sp.x - ppu * 0.08, sp.y - ppu * 0.2);
      ctx.lineTo(sp.x + ppu * 0.08, sp.y - ppu * 0.2);
      ctx.stroke();
    }

    if (!discovered) {
      ctx.fillStyle = "#f59e0b";
      ctx.strokeStyle = "#263349";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y - ppu * 0.72 + bob, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
}

/**
 * Draws a forageable wild Sunberry / Dewcap cluster for safe HP + XP scavenging.
 */
export function drawForageSpot(
  ctx: CanvasRenderingContext2D,
  spot: ForageSpot,
  playerPos: GridPoint,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const sp = worldToScreen(spot.point, camera, width, height);
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const sway = Math.sin(timeSeconds * 2.6 + spot.point.x) * 2.2;
  const dist = Math.hypot(
    spot.point.x - playerPos.x,
    spot.point.y - playerPos.y,
  );

  ctx.save();
  // Soft emerald ground patch
  ctx.fillStyle = "rgba(74, 222, 128, 0.22)";
  ctx.beginPath();
  ctx.ellipse(sp.x, sp.y + 3, ppu * 0.34, ppu * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();

  // Sketchbook leafy cushion
  ctx.fillStyle = "#529460";
  ctx.strokeStyle = "#263349";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.ellipse(sp.x, sp.y - 4, 15, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Three glowing golden-amber sunberries
  const berryOffsets = [
    { x: -6, y: -9 },
    { x: 6, y: -8 },
    { x: 0, y: -14 },
  ];
  for (const offset of berryOffsets) {
    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.arc(sp.x + offset.x + sway * 0.5, sp.y + offset.y, 4.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  if (dist < 3.6) {
    drawWorldLabel(
      ctx,
      sp.x,
      sp.y - 32,
      `${spot.name} (+${spot.healAmount} HP)`,
      "#fffaf0",
      "#22c55e",
    );
  }
}

/**
 * Draws a rare world item perched prominently on a carved stone pedestal with
 * a rising light beam, orbiting motes, and a clear rarity plaque.
 */
export function drawItemPickup(
  ctx: CanvasRenderingContext2D,
  pickup: WorldItemPickup,
  playerPos: GridPoint,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const sp = worldToScreen(pickup.point, camera, width, height);
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const bob = Math.sin(timeSeconds * 3.1 + pickup.point.x) * 5;
  const pulse = 1 + Math.sin(timeSeconds * 3.6 + pickup.point.y) * 0.1;
  const dist = Math.hypot(
    pickup.point.x - playerPos.x,
    pickup.point.y - playerPos.y,
  );
  const isRelic = pickup.item.rarity === "relic";

  ctx.save();
  // Vertical beacon light beam rising behind the pedestal
  const beamHeight = ppu * (isRelic ? 2.5 : 1.9);
  const beamWidth = ppu * (isRelic ? 0.62 : 0.48);
  const beamGrad = ctx.createLinearGradient(
    sp.x,
    sp.y,
    sp.x,
    sp.y - beamHeight,
  );
  beamGrad.addColorStop(0, `${pickup.item.color}55`);
  beamGrad.addColorStop(0.55, `${pickup.item.color}22`);
  beamGrad.addColorStop(1, `${pickup.item.color}00`);
  ctx.fillStyle = beamGrad;
  ctx.fillRect(sp.x - beamWidth / 2, sp.y - beamHeight, beamWidth, beamHeight);

  // Pulsing ground halo around pedestal
  ctx.fillStyle = `${pickup.item.color}34`;
  ctx.strokeStyle = `${pickup.item.color}aa`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(
    sp.x,
    sp.y + 5,
    ppu * 0.68 * pulse,
    ppu * 0.32 * pulse,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.stroke();

  // Stepped carved stone pedestal
  ctx.fillStyle = "rgba(38, 51, 73, 0.22)";
  ctx.beginPath();
  ctx.ellipse(sp.x, sp.y + 6, ppu * 0.5, ppu * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();

  // Pedestal base slab
  ctx.fillStyle = "#cfc5b2";
  ctx.strokeStyle = "#263349";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(
    sp.x - ppu * 0.44,
    sp.y - ppu * 0.14,
    ppu * 0.88,
    ppu * 0.24,
    6,
  );
  ctx.fill();
  ctx.stroke();

  // Pedestal pillar
  ctx.fillStyle = "#ddd4c2";
  ctx.beginPath();
  ctx.roundRect(
    sp.x - ppu * 0.28,
    sp.y - ppu * 0.52,
    ppu * 0.56,
    ppu * 0.42,
    4,
  );
  ctx.fill();
  ctx.stroke();

  // Pedestal top cap
  ctx.fillStyle = "#ece4d3";
  ctx.beginPath();
  ctx.roundRect(sp.x - ppu * 0.38, sp.y - ppu * 0.6, ppu * 0.76, ppu * 0.15, 5);
  ctx.fill();
  ctx.stroke();

  // Orbiting golden motes
  for (let i = 0; i < 3; i += 1) {
    const angle = timeSeconds * 2.1 + (i * Math.PI * 2) / 3;
    const mx = sp.x + Math.cos(angle) * ppu * 0.42;
    const my = sp.y - ppu * 0.92 + Math.sin(angle) * ppu * 0.14 + bob * 0.5;
    ctx.fillStyle = "#fffaf0";
    ctx.strokeStyle = pickup.item.color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(mx, my, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Prominent floating relic emblem (or authored visual set) above the pedestal
  const emblemX = sp.x;
  const emblemY = sp.y - ppu * 0.95 + bob;
  const drewCustomItem = drawVisualSetSlot(ctx, pickup.visualSet, "idle", {
    defaultSlot: "icon",
    elapsedMs: timeSeconds * 1000,
    facingDirX: 1,
    motionState: "idle",
    ppu,
    scaleWorldUnits: 0.95,
    screenX: emblemX,
    screenY: emblemY,
    timeSeconds,
  });
  if (!drewCustomItem) {
    ctx.translate(emblemX, emblemY);
    ctx.fillStyle = pickup.item.color;
    ctx.strokeStyle = "#263349";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.lineTo(14, 0);
    ctx.lineTo(0, 16);
    ctx.lineTo(-14, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#fffaf0";
    ctx.beginPath();
    ctx.arc(-3, -4, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  if (dist < 7.8) {
    const prefix = isRelic ? "RELIC" : "RARE";
    drawWorldLabel(
      ctx,
      sp.x,
      sp.y - ppu * 1.48 + bob,
      `${prefix} · ${pickup.item.name} (${pickup.item.shortTag})`,
      "#fffaf0",
      pickup.item.color,
    );
  }
}

/**
 * Draws a wild boost shrine on a pronounced rune-carved ritual altar with a
 * tall colored beacon beam so discovering a boost feels momentous.
 */
export function drawBoostPickup(
  ctx: CanvasRenderingContext2D,
  pickup: WorldBoostPickup,
  gameplay: GameplayState,
  playerPos: GridPoint,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const sp = worldToScreen(pickup.point, camera, width, height);
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const pulse = 1 + Math.sin(timeSeconds * 4 + pickup.point.y) * 0.1;
  const bob = Math.sin(timeSeconds * 2.8 + pickup.point.x) * 5;
  const dist = Math.hypot(
    pickup.point.x - playerPos.x,
    pickup.point.y - playerPos.y,
  );
  const isLocked =
    pickup.boost.kind === "evolution" &&
    gameplay.affinityPath !== null &&
    pickup.boost.affinity !== gameplay.affinityPath;

  ctx.save();
  if (isLocked) ctx.globalAlpha = 0.38;

  // Tall ritual beacon column
  const beamHeight = ppu * 2.8;
  const beamWidth = ppu * 0.72;
  const beamGrad = ctx.createLinearGradient(
    sp.x,
    sp.y,
    sp.x,
    sp.y - beamHeight,
  );
  beamGrad.addColorStop(0, `${pickup.boost.color}60`);
  beamGrad.addColorStop(0.5, `${pickup.boost.color}24`);
  beamGrad.addColorStop(1, `${pickup.boost.color}00`);
  ctx.fillStyle = beamGrad;
  ctx.fillRect(sp.x - beamWidth / 2, sp.y - beamHeight, beamWidth, beamHeight);

  // Outer rotating rune ring on the ground
  ctx.fillStyle = `${pickup.boost.color}26`;
  ctx.strokeStyle = pickup.boost.color;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.ellipse(
    sp.x,
    sp.y + 4,
    ppu * 0.86 * pulse,
    ppu * 0.42 * pulse,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.stroke();

  // Wide carved ritual altar stone
  ctx.fillStyle = "#c7bea9";
  ctx.strokeStyle = "#263349";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(
    sp.x - ppu * 0.56,
    sp.y - ppu * 0.16,
    ppu * 1.12,
    ppu * 0.28,
    8,
  );
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#dfd7c5";
  ctx.beginPath();
  ctx.roundRect(
    sp.x - ppu * 0.36,
    sp.y - ppu * 0.56,
    ppu * 0.72,
    ppu * 0.44,
    6,
  );
  ctx.fill();
  ctx.stroke();

  // Carved glowing rune dot on the altar front
  ctx.fillStyle = pickup.boost.color;
  ctx.beginPath();
  ctx.arc(sp.x, sp.y - ppu * 0.34, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Floating radiant bloom / crystal prism (or authored visual set) above altar
  const boostEmblemX = sp.x;
  const boostEmblemY = sp.y - ppu * 1.02 + bob;
  const drewCustomBoost = drawVisualSetSlot(ctx, pickup.visualSet, "idle", {
    defaultSlot: "icon",
    elapsedMs: timeSeconds * 1000,
    facingDirX: 1,
    motionState: "idle",
    ppu,
    scaleWorldUnits: 1.05,
    screenX: boostEmblemX,
    screenY: boostEmblemY,
    timeSeconds,
  });
  if (!drewCustomBoost) {
    ctx.translate(boostEmblemX, boostEmblemY);
    ctx.rotate(timeSeconds * 0.45);
    ctx.fillStyle = pickup.boost.color;
    ctx.strokeStyle = "#263349";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const angle = (i * Math.PI) / 4;
      const r = i % 2 === 0 ? 19 : 9;
      const px = Math.cos(angle) * r;
      const py = Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#fffaf0";
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  if (dist < 8.5) {
    const label = isLocked
      ? `${pickup.boost.name} (Path Locked)`
      : `BOOST · ${pickup.boost.name} (${pickup.boost.shortTag})`;
    drawWorldLabel(
      ctx,
      sp.x,
      sp.y - ppu * 1.62 + bob,
      label,
      "#fffaf0",
      pickup.boost.color,
    );
  }
}
