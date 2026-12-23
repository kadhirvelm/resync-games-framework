import {
  ENEMY_ARCHETYPES,
  type ForageSpot,
  REGION_LORE_SPOTS,
} from "../../data/regionContent";
import { getWeaponVisualImage } from "../../data/weaponVisualSet";
import {
  BOSS_REVEAL_DURATION_SECONDS,
  type GameplayState,
  isBossDormant,
  type WorldBoostPickup,
  type WorldItemPickup,
} from "../../logic/gameplayLoop";
import type { WorldLootPickup } from "../../logic/gameplayTypes";
import { ITEM_RARITY_COLORS } from "../../logic/inventory";
import {
  type GridPoint,
  type WorldCamera,
  worldToScreen,
} from "../../logic/wandererSimulation";
import {
  getWeaponBaseById,
  getWeaponGemById,
  type WorldGemPickup,
  type WorldWeaponPickup,
} from "../../logic/weaponGems";
import { WILDS_SANCTUM_MAX_X } from "../../logic/worldMap";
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
 * Legacy helper kept for barrel compatibility; the linear West → East gauntlet
 * uses stone stage dividers and boss-sealed gates instead of concentric rings.
 */
export function drawDifficultyRings(
  _ctx: CanvasRenderingContext2D,
  _camera: WorldCamera,
  _width: number,
  _height: number,
): void {
  void WILDS_SANCTUM_MAX_X;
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
    if (sp.x < -80 || sp.x > width + 80 || sp.y < -80 || sp.y > height + 80) {
      continue;
    }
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

type PickupRingStyle =
  "treasure" | "supply" | "consumable" | "gem" | "weapon" | "relic" | "boost";

/**
 * Draws a crisp dark-outlined elliptical ground ring beneath a world pickup so
 * its loot category is immediately recognizable on any biome floor.
 * @param ctx - Active 2D canvas context
 * @param x - Ring center X coordinate in CSS pixels
 * @param y - Ring center Y coordinate in CSS pixels
 * @param rx - Horizontal radius in CSS pixels
 * @param ry - Vertical radius in CSS pixels
 * @param style - Loot category controlling ring color and dash pattern
 */
function drawCategoryGroundRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  style: PickupRingStyle,
): void {
  ctx.save();
  ctx.setLineDash([]);

  if (style === "treasure") {
    ctx.fillStyle = "rgba(251, 191, 36, 0.22)";
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 5.6;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(x, y, rx * 0.85, ry * 0.85, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (style === "supply") {
    ctx.fillStyle = "rgba(217, 119, 6, 0.16)";
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.setLineDash([7, 5]);
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 5.2;
    ctx.stroke();

    ctx.strokeStyle = "#d97706";
    ctx.lineWidth = 2.8;
    ctx.stroke();
  } else if (style === "consumable") {
    ctx.fillStyle = "rgba(16, 185, 129, 0.2)";
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 5.6;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "#10b981";
    ctx.lineWidth = 3;
    ctx.stroke();
  } else if (style === "gem") {
    ctx.fillStyle = "rgba(56, 189, 248, 0.18)";
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 5.6;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 2.8;
    ctx.stroke();

    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.ellipse(x, y, rx * 0.8, ry * 0.8, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "#a855f7";
    ctx.lineWidth = 2.2;
    ctx.stroke();
  } else if (style === "weapon") {
    ctx.fillStyle = "rgba(239, 68, 68, 0.18)";
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 5.8;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "#ef4444";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 3.8;
    ctx.beginPath();
    ctx.ellipse(x, y, rx * 0.78, ry * 0.78, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "#f97316";
    ctx.lineWidth = 2.2;
    ctx.stroke();
  } else if (style === "relic") {
    ctx.fillStyle = "rgba(139, 92, 246, 0.22)";
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 5.8;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "#8b5cf6";
    ctx.lineWidth = 3.2;
    ctx.stroke();
  } else {
    // Segmented sky-gold aura ring for boosts
    ctx.fillStyle = "rgba(56, 189, 248, 0.16)";
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 5.8;
    ctx.setLineDash([10, 6]);
    ctx.stroke();

    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 22]);
    ctx.lineDashOffset = 0;
    ctx.stroke();

    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 22]);
    ctx.lineDashOffset = 16;
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Shared textbook readability plinth drawn underneath items, boosts, weapons,
 * and gems: dark under-outline shadow, high-contrast ground halo, vertical
 * rarity light beam, and stepped stone pedestal with a crisp `#1e293b` ink rim.
 */
function drawSteppedPedestal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  ppu: number,
  accentColor: string,
  options: {
    beamHeightUnits: number;
    beamWidthUnits: number;
    bodyColor?: string;
    capColor?: string;
    haloScale?: number;
    plinthScale?: number;
    pulse: number;
    ringStyle?: PickupRingStyle;
    topHeightUnits?: number;
  },
): void {
  const haloScale = options.haloScale ?? 0.68;
  const plinthScale = options.plinthScale ?? 1;
  const topHeight = ppu * (options.topHeightUnits ?? 0.56);

  // Vertical beacon light beam rising behind the pedestal (reads across screen)
  const beamHeight = ppu * options.beamHeightUnits;
  const beamWidth = ppu * options.beamWidthUnits;
  const beamGrad = ctx.createLinearGradient(x, y, x, y - beamHeight);
  beamGrad.addColorStop(0, `${accentColor}66`);
  beamGrad.addColorStop(0.5, `${accentColor}26`);
  beamGrad.addColorStop(1, `${accentColor}00`);
  ctx.fillStyle = beamGrad;
  ctx.fillRect(x - beamWidth / 2, y - beamHeight, beamWidth, beamHeight);

  if (options.ringStyle) {
    drawCategoryGroundRing(
      ctx,
      x,
      y + 5,
      ppu * (haloScale + 0.1) * options.pulse,
      ppu * (haloScale + 0.1) * 0.46 * options.pulse,
      options.ringStyle,
    );
  } else {
    // High-contrast dark under-outline ring so pedestals pop on pale snow & bright ground
    ctx.fillStyle = "rgba(15, 23, 42, 0.28)";
    ctx.strokeStyle = "rgba(15, 23, 42, 0.55)";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(
      x,
      y + 6,
      ppu * haloScale * 0.96 * options.pulse,
      ppu * haloScale * 0.45 * options.pulse,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.stroke();

    // Pulsing tier-colored halo ring inside the dark rim
    ctx.fillStyle = `${accentColor}38`;
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(
      x,
      y + 5,
      ppu * haloScale * 0.88 * options.pulse,
      ppu * haloScale * 0.4 * options.pulse,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.stroke();
  }

  // Crisp dark drop shadow under base slab
  ctx.fillStyle = "rgba(15, 23, 42, 0.36)";
  ctx.beginPath();
  ctx.ellipse(
    x,
    y + 7,
    ppu * 0.5 * plinthScale,
    ppu * 0.21 * plinthScale,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  // Stepped carved stone base slab
  const baseW = ppu * 0.88 * plinthScale;
  const baseH = ppu * 0.24 * plinthScale;
  ctx.fillStyle = options.bodyColor ?? "#c7bda8";
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.roundRect(x - baseW / 2, y - baseH * 0.55, baseW, baseH, 6);
  ctx.fill();
  ctx.stroke();

  // Pedestal column
  const colW = ppu * 0.56 * plinthScale;
  const colH = topHeight * 0.72;
  ctx.fillStyle = "#ddd4c2";
  ctx.beginPath();
  ctx.roundRect(x - colW / 2, y - topHeight * 0.86, colW, colH, 4);
  ctx.fill();
  ctx.stroke();

  // Pedestal top cap with pale bevel highlight
  const capW = ppu * 0.76 * plinthScale;
  const capH = ppu * 0.16 * plinthScale;
  ctx.fillStyle = options.capColor ?? "#f4efe2";
  ctx.beginPath();
  ctx.roundRect(x - capW / 2, y - topHeight, capW, capH, 5);
  ctx.fill();
  ctx.stroke();

  // Subtle colored rune band inset across the column front
  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.arc(x, y - topHeight * 0.5, Math.max(3, 4 * plinthScale), 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Draws a forageable wild cluster with dark under-outline shadow, pulsing rim,
 * and glossy highlight dots so healing pickups never blend into biome grass.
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
  const pulse = 1 + Math.sin(timeSeconds * 3.4 + spot.point.y) * 0.08;
  const dist = Math.hypot(
    spot.point.x - playerPos.x,
    spot.point.y - playerPos.y,
  );

  ctx.save();
  if (spot.kind === "fountain") {
    // Stone Healing Fountain with shimmering turquoise basin, animated water jet & sparkles
    const rx = ppu * 0.95;
    const ry = ppu * 0.56;
    ctx.fillStyle = "rgba(15, 23, 42, 0.28)";
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y + 8, rx * 1.12, ry * 1.08, 0, 0, Math.PI * 2);
    ctx.fill();

    // Carved outer stone rim
    ctx.fillStyle = "#d6cfc2";
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y + 2, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Shimmering turquoise healing water pool
    ctx.fillStyle = "#38bdf8";
    ctx.strokeStyle = "#0369a1";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, rx * 0.78, ry * 0.74, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Animated concentric ripple inside the basin
    const ripple = (timeSeconds * 0.9) % 1;
    ctx.strokeStyle = `rgba(224, 242, 254, ${(1 - ripple) * 0.85})`;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(
      sp.x,
      sp.y,
      rx * 0.72 * ripple,
      ry * 0.68 * ripple,
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();

    // Central stone spout + rising water plume
    ctx.fillStyle = "#efe9d8";
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(sp.x - 6, sp.y - 20, 12, 20, 5);
    ctx.fill();
    ctx.stroke();

    const jetH = 12 + Math.sin(timeSeconds * 7) * 3.5;
    ctx.strokeStyle = "#e0f2fe";
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(sp.x, sp.y - 18);
    ctx.quadraticCurveTo(sp.x - 10, sp.y - 18 - jetH, sp.x - 14, sp.y - 4);
    ctx.moveTo(sp.x, sp.y - 18);
    ctx.quadraticCurveTo(sp.x + 10, sp.y - 18 - jetH, sp.x + 14, sp.y - 4);
    ctx.stroke();

    if (dist < 6.5) {
      drawWorldLabel(
        ctx,
        sp.x,
        sp.y - 42,
        "Healing Fountain · Full HP & MP",
        "#e0f2fe",
        "#0369a1",
      );
    }
    ctx.restore();
    return;
  }

  // Dark under-outline shadow + glowing emerald gather ring
  ctx.fillStyle = "rgba(15, 23, 42, 0.28)";
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(
    sp.x,
    sp.y + 4,
    ppu * 0.42 * pulse,
    ppu * 0.21 * pulse,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "rgba(74, 222, 128, 0.28)";
  ctx.strokeStyle = "rgba(34, 197, 94, 0.85)";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.ellipse(
    sp.x,
    sp.y + 3,
    ppu * 0.36 * pulse,
    ppu * 0.17 * pulse,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.stroke();

  // Sketchbook leafy cushion with bold dark outline
  ctx.fillStyle = "#488f57";
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(sp.x, sp.y - 4, 16, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Three high-contrast golden-amber sunberries with crisp shine specks
  const berryOffsets = [
    { x: -6.5, y: -9 },
    { x: 6.5, y: -8 },
    { x: 0, y: -15 },
  ];
  for (const offset of berryOffsets) {
    const bx = sp.x + offset.x + sway * 0.5;
    const by = sp.y + offset.y;
    ctx.fillStyle = "#fbbf24";
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(bx, by, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#fffdf3";
    ctx.beginPath();
    ctx.arc(bx - 1.6, by - 1.6, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  if (dist < 4.5) {
    drawWorldLabel(
      ctx,
      sp.x,
      sp.y - 34,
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
  guardianName?: string,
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
  drawSteppedPedestal(ctx, sp.x, sp.y, ppu, pickup.item.color, {
    beamHeightUnits: isRelic ? 2.7 : 2.1,
    beamWidthUnits: isRelic ? 0.68 : 0.52,
    haloScale: isRelic ? 0.78 : 0.68,
    plinthScale: isRelic ? 1.06 : 0.96,
    pulse,
    ringStyle: "relic",
  });

  // Orbiting golden motes
  for (let i = 0; i < 3; i += 1) {
    const angle = timeSeconds * 2.1 + (i * Math.PI * 2) / 3;
    const mx = sp.x + Math.cos(angle) * ppu * 0.44;
    const my = sp.y - ppu * 0.94 + Math.sin(angle) * ppu * 0.14 + bob * 0.5;
    ctx.fillStyle = "#fffaf0";
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(mx, my, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Prominent floating relic emblem with dark outline + pale rim highlight
  const emblemX = sp.x;
  const emblemY = sp.y - ppu * 0.96 + bob;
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
    // Outer dark ink silhouette border (reads against snow, ash, and grass)
    ctx.fillStyle = "#fffdf3";
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -19.5);
    ctx.lineTo(17.5, 0);
    ctx.lineTo(0, 19.5);
    ctx.lineTo(-17.5, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = pickup.item.color;
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -14.5);
    ctx.lineTo(12.5, 0);
    ctx.lineTo(0, 14.5);
    ctx.lineTo(-12.5, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#fffaf0";
    ctx.beginPath();
    ctx.arc(-3, -4, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  if (dist < 8.8) {
    const prefix = isRelic ? "RELIC" : "RARE";
    drawWorldLabel(
      ctx,
      sp.x,
      sp.y - ppu * 1.54 + bob,
      guardianName
        ? `Defeat ${guardianName} · ${pickup.item.shortTag}`
        : `${prefix} · ${pickup.item.name} (${pickup.item.shortTag})`,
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

  drawSteppedPedestal(ctx, sp.x, sp.y, ppu, pickup.boost.color, {
    beamHeightUnits: 3.1,
    beamWidthUnits: 0.78,
    bodyColor: "#bdb29a",
    capColor: "#f3ecda",
    haloScale: 0.92,
    plinthScale: 1.22,
    pulse,
    ringStyle: "boost",
    topHeightUnits: 0.62,
  });

  // Floating radiant bloom / crystal prism (or authored visual set) above altar
  const boostEmblemX = sp.x;
  const boostEmblemY = sp.y - ppu * 1.06 + bob;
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
    if (pickup.boost.kind === "evolution" && pickup.boost.affinity) {
      // Faceted gleaming evolution gem for direct-transform evolution pickups
      ctx.fillStyle = "#fffdf3";
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 3.2;
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(0, -24);
      ctx.lineTo(18, -5);
      ctx.lineTo(12, 20);
      ctx.lineTo(-12, 20);
      ctx.lineTo(-18, -5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = pickup.boost.color;
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, -18.5);
      ctx.lineTo(13.5, -4);
      ctx.lineTo(8.5, 15);
      ctx.lineTo(-8.5, 15);
      ctx.lineTo(-13.5, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#fde68a";
      ctx.beginPath();
      ctx.moveTo(0, -15);
      ctx.lineTo(7, -3.5);
      ctx.lineTo(0, 3);
      ctx.lineTo(-7, -3.5);
      ctx.closePath();
      ctx.fill();

      const glint = 0.75 + 0.3 * Math.sin(timeSeconds * 6.2);
      ctx.save();
      ctx.translate(10, -14);
      ctx.scale(glint, glint);
      ctx.fillStyle = "#fef9c3";
      ctx.strokeStyle = "#78350f";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(1.8, -1.8);
      ctx.lineTo(6, 0);
      ctx.lineTo(1.8, 1.8);
      ctx.lineTo(0, 6);
      ctx.lineTo(-1.8, 1.8);
      ctx.lineTo(-6, 0);
      ctx.lineTo(-1.8, -1.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.rotate(timeSeconds * 0.45);
      // Double-rim starburst silhouette
      ctx.fillStyle = "#fffdf3";
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let i = 0; i < 8; i += 1) {
        const angle = (i * Math.PI) / 4;
        const r = i % 2 === 0 ? 22 : 11;
        const px = Math.cos(angle) * r;
        const py = Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = pickup.boost.color;
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 8; i += 1) {
        const angle = (i * Math.PI) / 4;
        const r = i % 2 === 0 ? 17 : 8;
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
  }
  ctx.restore();

  if (dist < 11.5) {
    let label = `BOOST · ${pickup.boost.name} (${pickup.boost.shortTag})`;
    if (isLocked) {
      label = `${pickup.boost.name} (Path Locked)`;
    } else if (pickup.boost.kind === "evolution" && pickup.boost.affinity) {
      label = `EVOLUTION GEM · ${pickup.boost.name}`;
    }
    drawWorldLabel(
      ctx,
      sp.x,
      sp.y - ppu * 1.66 + bob,
      label,
      "#fffaf0",
      pickup.boost.color,
    );
  }
}

/**
 * Draws a bobbing sketchbook base-weapon pedestal pickup (Melee, Ranged, or Beam)
 * with a stepped pedestal, rarity light beam, dark under-outline, and double-rim
 * medallion so weapons never blend into the biome floor.
 * @param ctx - Active 2D canvas context
 * @param pickup - World weapon pickup descriptor
 * @param playerPos - Current player world coordinate (for proximity label)
 * @param camera - World follow camera
 * @param width - Viewport width in CSS pixels
 * @param height - Viewport height in CSS pixels
 * @param timeSeconds - Elapsed animation time in seconds
 */
export function drawWeaponPickup(
  ctx: CanvasRenderingContext2D,
  pickup: WorldWeaponPickup,
  playerPos: GridPoint,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const baseDef = getWeaponBaseById(pickup.baseId);
  if (!baseDef) return;
  const sp = worldToScreen(pickup.point, camera, width, height);
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const bob = Math.sin(timeSeconds * 3.1 + pickup.point.x * 1.3) * 4.5;
  const pulse = 1 + Math.sin(timeSeconds * 3.4 + pickup.point.y) * 0.09;
  const dist = Math.hypot(
    pickup.point.x - playerPos.x,
    pickup.point.y - playerPos.y,
  );
  const emblemY = sp.y - ppu * 0.92 + bob;

  ctx.save();
  drawSteppedPedestal(ctx, sp.x, sp.y, ppu, baseDef.color, {
    beamHeightUnits: 2.0,
    beamWidthUnits: 0.46,
    bodyColor: "#cfc6b4",
    capColor: "#faf4e6",
    haloScale: 0.64,
    plinthScale: 0.88,
    pulse,
    ringStyle: "weapon",
    topHeightUnits: 0.5,
  });

  // High-contrast double-rim medallion backing (dark outer stroke + pale face)
  ctx.fillStyle = "#fffdf3";
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(sp.x, emblemY, 19, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = baseDef.color;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(sp.x, emblemY, 14.5, 0, Math.PI * 2);
  ctx.stroke();

  // Family glyph inside medallion (prefer hand-drawn weapon icon when ready)
  ctx.translate(sp.x, emblemY);
  const customIcon = getWeaponVisualImage(baseDef.weaponKey, "icon");
  if (customIcon) {
    ctx.drawImage(customIcon as CanvasImageSource, -13.5, -13.5, 27, 27);
  } else {
    ctx.strokeStyle = "#1e293b";
    ctx.fillStyle = baseDef.color;
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (baseDef.family === "melee") {
      // Diagonal sketchbook blade
      ctx.beginPath();
      ctx.moveTo(-7, 7);
      ctx.lineTo(7, -7);
      ctx.moveTo(-5, 1);
      ctx.lineTo(1, 7);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(2, -7);
      ctx.lineTo(8, -8);
      ctx.lineTo(7, -2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (baseDef.family === "ranged") {
      // Drawn bow + arrow
      ctx.beginPath();
      ctx.arc(-2, 0, 8, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-7, 0);
      ctx.lineTo(8, 0);
      ctx.moveTo(4, -3.5);
      ctx.lineTo(8, 0);
      ctx.lineTo(4, 3.5);
      ctx.stroke();
    } else {
      // Prism beam star
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(6.5, 0);
      ctx.lineTo(0, 8);
      ctx.lineTo(-6.5, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  // 3 tiny empty socket pips beneath the medallion
  const preGems = (pickup.preInstalledGemIds ?? [])
    .map((gemId) => getWeaponGemById(gemId))
    .filter((gem): gem is NonNullable<typeof gem> => Boolean(gem));
  for (let i = -1; i <= 1; i += 1) {
    const preGem = preGems[i + 1];
    ctx.fillStyle = preGem ? preGem.color : "#fffaf0";
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(i * 6.5, 22, preGem ? 3.2 : 2.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  if (dist < 8.5) {
    const socketTag =
      preGems.length > 0
        ? `[${preGems.map((g) => g.name.replace(/ Gem$/, "")).join(" + ")}]`
        : "(3 Sockets)";
    drawWorldLabel(
      ctx,
      sp.x,
      sp.y - ppu * 1.48 + bob,
      `WEAPON · ${baseDef.name} ${socketTag}`,
      "#fffaf0",
      baseDef.color,
    );
  }
}

/**
 * Draws a sparkling faceted crystal gem pickup perched atop a compact plinth
 * with a vertical rarity shimmer beam, dark under-outline, and pale inner rim.
 * @param ctx - Active 2D canvas context
 * @param pickup - World gem pickup descriptor
 * @param playerPos - Current player world coordinate (for proximity label)
 * @param camera - World follow camera
 * @param width - Viewport width in CSS pixels
 * @param height - Viewport height in CSS pixels
 * @param timeSeconds - Elapsed animation time in seconds
 */
export function drawGemPickup(
  ctx: CanvasRenderingContext2D,
  pickup: WorldGemPickup,
  playerPos: GridPoint,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const gemDef = getWeaponGemById(pickup.gemId);
  if (!gemDef) return;
  const sp = worldToScreen(pickup.point, camera, width, height);
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const bob = Math.sin(timeSeconds * 3.8 + pickup.point.y * 1.7) * 4;
  const pulse = 1 + Math.sin(timeSeconds * 3.9 + pickup.point.x) * 0.1;
  const dist = Math.hypot(
    pickup.point.x - playerPos.x,
    pickup.point.y - playerPos.y,
  );
  const cy = sp.y - ppu * 0.8 + bob;

  ctx.save();
  drawSteppedPedestal(ctx, sp.x, sp.y, ppu, gemDef.color, {
    beamHeightUnits: 1.75,
    beamWidthUnits: 0.34,
    bodyColor: "#d1c9ba",
    capColor: "#faf6ec",
    haloScale: 0.54,
    plinthScale: 0.72,
    pulse,
    ringStyle: "gem",
    topHeightUnits: 0.44,
  });

  // High-contrast double-rim crystal backing
  ctx.translate(sp.x, cy);
  ctx.fillStyle = "#fffdf3";
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(0, -17);
  ctx.lineTo(13.5, -4);
  ctx.lineTo(9, 14.5);
  ctx.lineTo(-9, 14.5);
  ctx.lineTo(-13.5, -4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Faceted crystal silhouette
  ctx.fillStyle = gemDef.color;
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -13);
  ctx.lineTo(10, -3);
  ctx.lineTo(6.5, 11);
  ctx.lineTo(-6.5, 11);
  ctx.lineTo(-10, -3);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Specular inner facet
  ctx.fillStyle = "rgba(255, 250, 240, 0.72)";
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(5, -2.5);
  ctx.lineTo(0, 1);
  ctx.lineTo(-5, -2.5);
  ctx.closePath();
  ctx.fill();

  // Twinkling sparkle glint
  const glintScale = 0.7 + 0.35 * Math.sin(timeSeconds * 6 + pickup.point.x);
  ctx.fillStyle = "#fffdf3";
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(-9, -10, 2.8 * glintScale, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  if (dist < 8.0) {
    drawWorldLabel(
      ctx,
      sp.x,
      sp.y - ppu * 1.32 + bob,
      `GEM · ${gemDef.name}`,
      "#fffaf0",
      gemDef.color,
    );
  }
}

/**
 * Draws a hex color with custom alpha as `rgba(r, g, b, a)`.
 */
function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return `rgba(185, 68, 52, ${alpha})`;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return `rgba(185, 68, 52, ${alpha})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Draws sacred boss arena circles for zone-sealed bosses. Dormant arenas show
 * a rotating rune circle and central sanctum sigil so bosses never appear
 * randomly; active arenas retain a clean perimeter ring during the fight.
 * @param ctx - Active 2D canvas context
 * @param gameplay - Current gameplay state containing living bosses
 * @param playerPos - Current wanderer world coordinate
 * @param camera - Active world camera
 * @param width - Viewport width in CSS pixels
 * @param height - Viewport height in CSS pixels
 * @param timeSeconds - Elapsed animation time in seconds
 */
export function drawBossArenaZones(
  ctx: CanvasRenderingContext2D,
  gameplay: GameplayState,
  playerPos: GridPoint,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const ppu = camera.pixelsPerUnit * camera.zoom;

  for (const enemy of gameplay.enemies) {
    if (!enemy.isBoss || !enemy.bossZoneRadius || enemy.bossZoneRadius <= 0) {
      continue;
    }

    const radius = enemy.bossZoneRadius;
    const radiusPx = radius * ppu;
    const center = worldToScreen(enemy.homePoint, camera, width, height);

    // Cull off-screen arena rings cheaply
    if (
      center.x + radiusPx < -120 ||
      center.x - radiusPx > width + 120 ||
      center.y + radiusPx < -120 ||
      center.y - radiusPx > height + 120
    ) {
      continue;
    }

    const accent =
      enemy.bossConstruct?.accentColor ??
      ENEMY_ARCHETYPES[enemy.kind].bodyColor;
    const dormant = isBossDormant(enemy);
    const dist = Math.hypot(
      playerPos.x - enemy.homePoint.x,
      playerPos.y - enemy.homePoint.y,
    );
    const pulse = 0.5 + 0.5 * Math.sin(timeSeconds * 2.6 + enemy.homePoint.x);

    ctx.save();
    ctx.translate(center.x, center.y);

    if (dormant) {
      // Soft tinted sanctum floor inside the trigger zone
      ctx.fillStyle = hexToRgba(accent, 0.08 + pulse * 0.04);
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx, 0, Math.PI * 2);
      ctx.fill();

      // Solid inner ink border + rotating outer dashed rune circle
      ctx.strokeStyle = hexToRgba(accent, 0.55);
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx * 0.96, 0, Math.PI * 2);
      ctx.stroke();

      ctx.save();
      ctx.rotate(timeSeconds * 0.14);
      ctx.strokeStyle = "#263349";
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = 2;
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Cardinal diamond runes anchoring the arena edge
      for (let i = 0; i < 4; i += 1) {
        const angle = (i * Math.PI) / 2;
        const rx = Math.cos(angle) * radiusPx;
        const ry = Math.sin(angle) * radiusPx;
        ctx.save();
        ctx.translate(rx, ry);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = accent;
        ctx.strokeStyle = "#263349";
        ctx.lineWidth = 1.6;
        ctx.fillRect(-5.5, -5.5, 11, 11);
        ctx.strokeRect(-5.5, -5.5, 11, 11);
        ctx.restore();
      }

      // Central boss summoning altar pedestal beneath the visible dormant boss
      ctx.fillStyle = "#e8e0cc";
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(0, 6, ppu * 1.15, ppu * 0.56, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = hexToRgba(accent, 0.7 + pulse * 0.25);
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(0, 6, ppu * 0.8, ppu * 0.39, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Signpost label when approaching the arena (raised clear of boss silhouette)
      if (dist <= radius + 11.5) {
        drawWorldLabel(
          ctx,
          0,
          -ppu * 2.25,
          `BOSS · ${enemy.name.toUpperCase()}`,
          "#fffaf0",
          "#1e293b",
        );
        drawWorldLabel(
          ctx,
          0,
          ppu * 0.98,
          "Enter circle to awaken",
          "#fffaf0",
          accent,
        );
      }
    } else {
      // Awakened fight arena boundary ring
      const revealLeft = enemy.bossRevealSeconds ?? 0;
      const revealRatio =
        revealLeft > 0
          ? 1 - Math.min(1, revealLeft / BOSS_REVEAL_DURATION_SECONDS)
          : 1;

      ctx.fillStyle = hexToRgba(accent, 0.045);
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = hexToRgba(accent, 0.42);
      ctx.lineWidth = 2.6;
      ctx.setLineDash([14, 9]);
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      if (revealLeft > 0) {
        ctx.strokeStyle = hexToRgba(accent, 0.85 * (1 - revealRatio * 0.6));
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, radiusPx * Math.max(0.15, revealRatio), 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.restore();
  }
}

/**
 * Draws a world-dropped Wilds treasure, supply, or consumable pickup with a
 * glowing rarity halo, category-specific silhouette (gem, crate, flask, pouch),
 * gentle bobbing sparkle, and a proximity name label.
 * @param ctx - Canvas 2D context
 * @param pickup - World loot pickup to render
 * @param camera - Active world camera
 * @param width - Canvas CSS width
 * @param height - Canvas CSS height
 * @param timeSeconds - Elapsed animation time in seconds
 * @param playerPos - Current player world position for proximity label reveal
 */
export function drawLootPickup(
  ctx: CanvasRenderingContext2D,
  pickup: WorldLootPickup,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
  playerPos: GridPoint,
): void {
  const sp = worldToScreen(pickup.point, camera, width, height);
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const bob =
    Math.sin(timeSeconds * 3.8 + pickup.point.x * 1.7 + pickup.point.y) * 3.5;
  const accent =
    pickup.definition.color ??
    ITEM_RARITY_COLORS[pickup.definition.rarity ?? "common"];
  const dist = Math.hypot(
    pickup.point.x - playerPos.x,
    pickup.point.y - playerPos.y,
  );
  const s = Math.max(14, ppu * 0.44);

  const category = pickup.definition.category;
  let ringStyle: PickupRingStyle = "supply";
  let labelPrefix = "SUPPLY";
  if (category === "valuable") {
    ringStyle = "treasure";
    labelPrefix = "TREASURE";
  } else if (category === "consumable") {
    ringStyle = "consumable";
    labelPrefix = "POTION";
  }

  ctx.save();
  ctx.translate(sp.x, sp.y);

  // Crisp dark-outlined category ground ring
  drawCategoryGroundRing(ctx, 0, 3, s * 0.96, s * 0.44, ringStyle);

  // Contact shadow
  ctx.fillStyle = "rgba(38, 51, 73, 0.22)";
  ctx.beginPath();
  ctx.ellipse(0, 3, s * 0.52, s * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(0, -s * 0.48 + bob);
  ctx.strokeStyle = "#263349";
  ctx.lineWidth = 2;

  if (category === "valuable") {
    // Mini treasure chest & coin stack emblem (distinct from pentagon weapon gems)
    ctx.fillStyle = "#92400e";
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-s * 0.48, -s * 0.16, s * 0.96, s * 0.56, 4);
    ctx.fill();
    ctx.stroke();

    // Arched chest lid
    ctx.fillStyle = "#b45309";
    ctx.beginPath();
    ctx.roundRect(-s * 0.5, -s * 0.44, s * 1.0, s * 0.34, [8, 8, 2, 2]);
    ctx.fill();
    ctx.stroke();

    // Gold trim straps & center clasp
    ctx.fillStyle = "#fbbf24";
    ctx.fillRect(-s * 0.34, -s * 0.44, s * 0.12, s * 0.84);
    ctx.fillRect(s * 0.22, -s * 0.44, s * 0.12, s * 0.84);
    ctx.fillStyle = "#f59e0b";
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-s * 0.12, -s * 0.24, s * 0.24, s * 0.24, 2);
    ctx.fill();
    ctx.stroke();

    // Gleaming coin peeking beside the chest
    ctx.fillStyle = "#fde047";
    ctx.beginPath();
    ctx.ellipse(s * 0.42, s * 0.32, s * 0.17, s * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(s * 0.42, s * 0.23, s * 0.17, s * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (category === "consumable") {
    // Round potion flask / ration bottle
    ctx.fillStyle = "#fffaf0";
    ctx.beginPath();
    ctx.roundRect(-s * 0.16, -s * 0.56, s * 0.32, s * 0.24, 3);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(0, s * 0.05, s * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
    ctx.beginPath();
    ctx.arc(-s * 0.14, -s * 0.08, s * 0.11, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Bundled supply pouch / crafting crate
    ctx.fillStyle = "#c89f7c";
    ctx.beginPath();
    ctx.roundRect(-s * 0.44, -s * 0.36, s * 0.88, s * 0.72, 6);
    ctx.fill();
    ctx.stroke();

    // Colored supply band
    ctx.fillStyle = accent;
    ctx.fillRect(-s * 0.42, -s * 0.1, s * 0.84, s * 0.2);
    ctx.strokeRect(-s * 0.42, -s * 0.1, s * 0.84, s * 0.2);
  }

  // Orbiting glint sparkle
  const glintAngle = timeSeconds * 2.8 + pickup.point.x;
  const gx = Math.cos(glintAngle) * s * 0.56;
  const gy = Math.sin(glintAngle) * s * 0.34 - s * 0.22;
  ctx.fillStyle = "#fffaf0";
  ctx.beginPath();
  ctx.arc(gx, gy, 2.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  if (dist <= 6.2) {
    const qtyText = pickup.quantity > 1 ? ` ×${pickup.quantity}` : "";
    drawWorldLabel(
      ctx,
      sp.x,
      sp.y - s * 1.35 + bob * 0.5,
      `${labelPrefix} · ${pickup.definition.name}${qtyText}`,
      "#fffaf0",
      accent,
    );
  }
}
