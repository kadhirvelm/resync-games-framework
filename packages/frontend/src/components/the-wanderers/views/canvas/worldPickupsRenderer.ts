import { getAbilityVisualImage } from "../../data/abilityVisualSet";
import {
  getPickupVisualImage,
  type PickupVisualKey,
} from "../../data/pickupVisualSet";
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
import type {
  WorldEvolutionGemPickup,
  WorldLootPickup,
} from "../../logic/gameplayTypes";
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
import {
  GEAR_INTERACT_RADIUS,
  WORLD_PICKUP_PREVIEW_RADIUS,
} from "../../logic/weaponGems/loot";
import { WILDS_SANCTUM_MAX_X } from "../../logic/worldMap";
import { drawVisualSetSlot } from "./visualSetResolver";

/**
 * Draws the shared pulsing golden spotlight ring used on every selectable world
 * pickup (matching the gem `[G]` selection treatment).
 */
function drawPickupSelectionRing(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  baseRx: number,
  baseRy: number,
  timeSeconds: number,
): void {
  const activePulse = 1 + Math.sin(timeSeconds * 6.5) * 0.045;
  const rx = baseRx * activePulse;
  const ry = baseRy * activePulse;
  ctx.save();
  ctx.fillStyle = "rgba(255, 228, 148, 0.34)";
  ctx.beginPath();
  ctx.ellipse(centerX, centerY, rx * 1.12, ry * 1.12, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#263349";
  ctx.lineWidth = 5.5;
  ctx.beginPath();
  ctx.ellipse(centerX, centerY, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = "#ffe494";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(centerX, centerY, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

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
      const loreImg = getLoadedPickupImage("loreStone");
      if (loreImg) {
        ctx.fillStyle = "rgba(30, 36, 48, 0.22)";
        ctx.beginPath();
        ctx.ellipse(sp.x, sp.y + 4, ppu * 0.4, ppu * 0.18, 0, 0, Math.PI * 2);
        ctx.fill();

        const stoneW = ppu * 0.78;
        const stoneH = stoneW * (loreImg.naturalHeight / loreImg.naturalWidth);
        ctx.globalAlpha = discovered ? 0.8 : 1;
        ctx.drawImage(
          loreImg,
          sp.x - stoneW / 2,
          sp.y - stoneH * 0.88,
          stoneW,
          stoneH,
        );
        ctx.globalAlpha = 1;
      } else {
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
    }

    if (!discovered) {
      ctx.fillStyle = "#f59e0b";
      ctx.strokeStyle = "#263349";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y - ppu * 0.92 + bob, 5, 0, Math.PI * 2);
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
    const fountainImg = getLoadedPickupImage("healingFountain");
    const rx = ppu * 0.95;
    const ry = ppu * 0.56;
    if (dist <= WORLD_PICKUP_PREVIEW_RADIUS) {
      drawPickupSelectionRing(
        ctx,
        sp.x,
        sp.y + ppu * 0.08,
        rx * 1.18,
        ry * 1.18,
        timeSeconds,
      );
    }
    if (fountainImg) {
      ctx.fillStyle = "rgba(15, 23, 42, 0.26)";
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y + 8, rx * 0.98, ry * 0.9, 0, 0, Math.PI * 2);
      ctx.fill();

      const fw = ppu * 1.65;
      const fh = fw * (fountainImg.naturalHeight / fountainImg.naturalWidth);
      const drawTop = sp.y - fh * 0.78;
      ctx.drawImage(fountainImg, sp.x - fw / 2, drawTop, fw, fh);

      // Basin water surface center (matches the calm hand-drawn turquoise pool)
      const poolCenterX = sp.x;
      const poolCenterY = drawTop + fh * 0.36;

      // Two staggered aqua ripple rings pulsing out across the basin
      for (const rippleOffset of [0, 0.5]) {
        const shimmer = (timeSeconds * 0.68 + rippleOffset) % 1;
        ctx.strokeStyle = `rgba(224, 242, 254, ${((1 - shimmer) * 0.62).toFixed(3)})`;
        ctx.lineWidth = 2 * (1 - shimmer * 0.45);
        ctx.beginPath();
        ctx.ellipse(
          poolCenterX,
          poolCenterY,
          fw * (0.08 + 0.25 * shimmer),
          fh * (0.03 + 0.1 * shimmer),
          0,
          0,
          Math.PI * 2,
        );
        ctx.stroke();
      }

      // 5 looping hand-drawn aqua bubbles rising from the basin and popping cleanly
      const bubbleImg = getLoadedPickupImage("fountainBubble");
      const popImg = getLoadedPickupImage("fountainBubblePop");
      const bubbleSpecs = [
        {
          duration: 1.9,
          offsetX: -0.15,
          offsetY: 0.02,
          phase: 0.0,
          rise: 0.44,
          scale: 0.15,
        },
        {
          duration: 2.3,
          offsetX: 0.12,
          offsetY: -0.02,
          phase: 0.36,
          rise: 0.52,
          scale: 0.19,
        },
        {
          duration: 1.7,
          offsetX: -0.02,
          offsetY: 0.04,
          phase: 0.68,
          rise: 0.4,
          scale: 0.13,
        },
        {
          duration: 2.15,
          offsetX: 0.2,
          offsetY: 0.03,
          phase: 0.18,
          rise: 0.46,
          scale: 0.12,
        },
        {
          duration: 2.4,
          offsetX: -0.22,
          offsetY: -0.03,
          phase: 0.52,
          rise: 0.38,
          scale: 0.11,
        },
      ] as const;

      for (let i = 0; i < bubbleSpecs.length; i += 1) {
        const b = bubbleSpecs[i];
        if (!b) continue;
        const t =
          (timeSeconds / b.duration + b.phase + spot.point.x * 0.07) % 1;
        const baseX = poolCenterX + fw * b.offsetX;
        const baseY = poolCenterY + fh * b.offsetY;

        if (t < 0.78) {
          // Swell out of the water, wobble gently upward, and stretch slightly
          const riseP = t / 0.78;
          const swell = riseP < 0.18 ? riseP / 0.18 : 1;
          const size =
            fw * b.scale * (0.35 + swell * 0.65) * (0.9 + riseP * 0.24);
          const wobbleX = Math.sin(riseP * Math.PI * 3 + i * 1.9) * fw * 0.032;
          const bx = baseX + wobbleX;
          const by = baseY - fh * b.rise * riseP ** 0.85;
          const squash = 1 + Math.sin(riseP * Math.PI * 5 + i) * 0.07;
          ctx.save();
          ctx.globalAlpha = riseP < 0.1 ? riseP / 0.1 : 0.96;
          ctx.translate(bx, by);
          ctx.scale(1 / squash, squash);
          if (bubbleImg) {
            ctx.drawImage(bubbleImg, -size / 2, -size / 2, size, size);
          } else {
            ctx.fillStyle = "rgba(103, 232, 249, 0.88)";
            ctx.strokeStyle = "#1e293b";
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(0, 0, size * 0.44, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
          ctx.restore();
        } else {
          // Pop into the hand-drawn droplet burst ring!
          const popP = (t - 0.78) / 0.22;
          const wobbleX = Math.sin(Math.PI * 3 + i * 1.9) * fw * 0.032;
          const px = baseX + wobbleX;
          const py = baseY - fh * b.rise;
          const popSize = fw * b.scale * (1.25 + popP * 1.15);
          ctx.save();
          ctx.globalAlpha = Math.max(0, 1 - popP);
          if (popImg) {
            ctx.drawImage(
              popImg,
              px - popSize / 2,
              py - popSize / 2,
              popSize,
              popSize,
            );
          } else {
            ctx.strokeStyle = "#67e8f9";
            ctx.lineWidth = 1.8 * (1 - popP);
            ctx.beginPath();
            ctx.arc(px, py, popSize * 0.42, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.restore();
        }
      }
      ctx.restore();
      return;
    }

    // Stone Healing Fountain with shimmering turquoise basin, animated water jet & sparkles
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

    if (dist <= WORLD_PICKUP_PREVIEW_RADIUS) {
      drawPickupSelectionRing(
        ctx,
        sp.x,
        sp.y + ppu * 0.08,
        rx * 1.18,
        ry * 1.18,
        timeSeconds,
      );
    }
    ctx.restore();
    return;
  }

  if (dist <= WORLD_PICKUP_PREVIEW_RADIUS) {
    drawPickupSelectionRing(
      ctx,
      sp.x,
      sp.y + 4,
      ppu * 0.62,
      ppu * 0.31,
      timeSeconds,
    );
  }
  const forageImg = getLoadedPickupImage("forageCluster");
  if (forageImg) {
    ctx.fillStyle = "rgba(15, 23, 42, 0.24)";
    ctx.beginPath();
    ctx.ellipse(
      sp.x,
      sp.y + 4,
      ppu * 0.48 * pulse,
      ppu * 0.22 * pulse,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    const fw = ppu * 1.02;
    const fh = fw * (forageImg.naturalHeight / forageImg.naturalWidth);
    const scaleY = 1 + Math.sin(timeSeconds * 2.6 + spot.point.x) * 0.03;
    ctx.translate(sp.x, sp.y + 2);
    ctx.scale(1, scaleY);
    ctx.drawImage(forageImg, -fw / 2, -fh * 0.88, fw, fh);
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
  const isGuarded = Boolean(guardianName);
  const isReachable = !isGuarded && dist <= WORLD_PICKUP_PREVIEW_RADIUS;

  ctx.save();
  if (isGuarded) ctx.globalAlpha = 0.58;
  if (isReachable) {
    drawPickupSelectionRing(
      ctx,
      sp.x,
      sp.y + ppu * 0.06,
      ppu * (isRelic ? 0.92 : 0.84),
      ppu * (isRelic ? 0.45 : 0.41),
      timeSeconds,
    );
  }
  const relicPlinth = getLoadedPickupImage("weaponGemPlinth");
  const relicEmblem = getLoadedPickupImage("relicEmblem");
  if (relicPlinth && relicEmblem && !pickup.visualSet) {
    drawHandDrawnPlinthWithFloater(ctx, {
      bob,
      centerX: sp.x,
      centerY: sp.y,
      floaterImg: relicEmblem,
      floaterScale: isRelic ? 0.78 : 0.68,
      glowColor: pickup.item.color,
      isReachable,
      plinthImg: relicPlinth,
      plinthScale: isRelic ? 1.06 : 0.94,
      ppu,
      pulse,
      timeSeconds,
      tintFloater: false,
    });
    ctx.restore();
    return;
  }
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
  const isReachable =
    !isLocked &&
    dist <=
      (pickup.boost.kind === "ability"
        ? GEAR_INTERACT_RADIUS
        : WORLD_PICKUP_PREVIEW_RADIUS);

  ctx.save();
  if (isLocked) ctx.globalAlpha = 0.38;
  if (isReachable) {
    drawPickupSelectionRing(
      ctx,
      sp.x,
      sp.y + ppu * 0.08,
      ppu * 1.05,
      ppu * 0.52,
      timeSeconds,
    );
  }
  const boostPlinth = getLoadedPickupImage("weaponGemPlinth");
  const isInkNova = pickup.boost.abilityId === "ink-nova";
  const rawInkNova = isInkNova
    ? (getAbilityVisualImage("ink-nova") as HTMLImageElement | null)
    : null;
  const inkNovaImg =
    rawInkNova?.naturalWidth && rawInkNova.naturalHeight ? rawInkNova : null;
  const boostEmblem = inkNovaImg ?? getLoadedPickupImage("relicEmblem");
  if (boostPlinth && boostEmblem && !pickup.visualSet) {
    drawHandDrawnPlinthWithFloater(ctx, {
      bob,
      centerX: sp.x,
      centerY: sp.y,
      floaterImg: boostEmblem,
      floaterScale: inkNovaImg ? 1.0 : 0.86,
      glowColor: pickup.boost.color,
      isReachable,
      plinthImg: boostPlinth,
      plinthScale: 1.15,
      ppu,
      pulse,
      timeSeconds,
      tintFloater: !inkNovaImg,
    });
    ctx.restore();
    return;
  }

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
const outlinedWeaponCache = new Map<string, HTMLCanvasElement>();

/**
 * Returns a cached offscreen canvas containing a weapon icon with a crisp
 * 8-direction sticker outline so bare floating weapons pop clearly off any
 * biome floor without needing a circular medallion backing.
 * @param source - Decoded weapon `icon.png` image element
 * @param cacheKey - Weapon key identifying the source sprite
 * @param outlineColor - Stroke color around the silhouette
 * @returns Cached outlined canvas, or `null` outside browser DOM environments
 */
function getOutlinedWeaponCanvas(
  source: HTMLImageElement,
  cacheKey: string,
  outlineColor: string,
): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const key = `${cacheKey}:${outlineColor.toLowerCase()}`;
  const cached = outlinedWeaponCache.get(key);
  if (cached) return cached;

  const width = source.naturalWidth || source.width;
  const height = source.naturalHeight || source.height;
  if (!width || !height) return null;

  const pad = 10;
  const outW = width + pad * 2;
  const outH = height + pad * 2;

  // Solid color silhouette mask
  const maskCanvas = document.createElement("canvas");
  maskCanvas.width = width;
  maskCanvas.height = height;
  const maskCtx = maskCanvas.getContext("2d");
  if (!maskCtx) return null;
  maskCtx.drawImage(source, 0, 0, width, height);
  maskCtx.globalCompositeOperation = "source-in";
  maskCtx.fillStyle = outlineColor;
  maskCtx.fillRect(0, 0, width, height);

  const outCanvas = document.createElement("canvas");
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext("2d");
  if (!outCtx) return null;

  const radius = 5;
  for (let i = 0; i < 8; i += 1) {
    const a = (i * Math.PI) / 4;
    outCtx.drawImage(
      maskCanvas,
      pad + Math.cos(a) * radius,
      pad + Math.sin(a) * radius,
    );
  }
  outCtx.drawImage(source, pad, pad, width, height);

  outlinedWeaponCache.set(key, outCanvas);
  return outCanvas;
}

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
  const isReachable = dist <= GEAR_INTERACT_RADIUS;
  const pedestalImg = getLoadedPickupImage("weaponPedestal");
  const customIcon = getWeaponVisualImage(
    baseDef.weaponKey,
    "icon",
  ) as HTMLImageElement | null;

  ctx.save();
  if (isReachable) {
    drawPickupSelectionRing(
      ctx,
      sp.x,
      sp.y + ppu * 0.08,
      ppu * 0.9,
      ppu * 0.44,
      timeSeconds,
    );
  }

  let weaponCenterY = sp.y - ppu * (isReachable ? 0.98 : 0.92) + bob;
  if (pedestalImg) {
    // Ground contact shadow + soft glow underneath the hand-drawn stone pedestal
    ctx.fillStyle = "rgba(30, 36, 48, 0.25)";
    ctx.beginPath();
    ctx.ellipse(
      sp.x,
      sp.y + ppu * 0.08,
      ppu * 0.68,
      ppu * 0.3,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    const pedW = ppu * 1.32;
    const pedH = pedW * (pedestalImg.naturalHeight / pedestalImg.naturalWidth);
    ctx.drawImage(pedestalImg, sp.x - pedW / 2, sp.y - pedH * 0.72, pedW, pedH);

    // Subtle colored aura pulsing gently above the warm-gold pedestal top pad
    const glowR = ppu * (isReachable ? 0.78 : 0.58) * pulse;
    const glowGrad = ctx.createRadialGradient(
      sp.x,
      sp.y - pedH * 0.48,
      ppu * 0.06,
      sp.x,
      sp.y - pedH * 0.48,
      glowR,
    );
    glowGrad.addColorStop(
      0,
      hexToRgba(baseDef.color, isReachable ? 0.32 : 0.16),
    );
    glowGrad.addColorStop(1, hexToRgba(baseDef.color, 0));
    ctx.fillStyle = glowGrad;
    ctx.beginPath();
    ctx.ellipse(
      sp.x,
      sp.y - pedH * 0.48,
      glowR,
      glowR * 0.68,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    weaponCenterY = sp.y - pedH * 0.72 - ppu * 0.18 + bob;
  } else {
    drawSteppedPedestal(ctx, sp.x, sp.y, ppu, baseDef.color, {
      beamHeightUnits: isReachable ? 2.25 : 2.0,
      beamWidthUnits: isReachable ? 0.54 : 0.46,
      bodyColor: "#cfc6b4",
      capColor: isReachable ? "#fff8d6" : "#faf4e6",
      haloScale: isReachable ? 0.72 : 0.64,
      plinthScale: 0.88,
      pulse,
      ringStyle: "weapon",
      topHeightUnits: 0.5,
    });
  }

  // Draw the bare, larger floating weapon with a crisp sticker outline (no medallion circle)
  ctx.translate(sp.x, weaponCenterY);
  const hoverScale = isReachable
    ? 1.12 + Math.sin(timeSeconds * 6.5) * 0.03
    : 1;
  if (customIcon && customIcon.naturalWidth > 0) {
    const iconSize = Math.max(46, ppu * 0.94) * hoverScale;
    const outlineColor = isReachable ? "#ffe494" : "#fffdf3";
    const outlined = getOutlinedWeaponCanvas(
      customIcon,
      baseDef.weaponKey,
      outlineColor,
    );
    if (outlined) {
      const ratio = outlined.width / customIcon.naturalWidth;
      const drawSize = iconSize * ratio;
      ctx.drawImage(outlined, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
    } else {
      ctx.drawImage(
        customIcon as CanvasImageSource,
        -iconSize / 2,
        -iconSize / 2,
        iconSize,
        iconSize,
      );
    }
  } else {
    ctx.scale(hoverScale * 1.45, hoverScale * 1.45);
    ctx.strokeStyle = "#1e293b";
    ctx.fillStyle = baseDef.color;
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (baseDef.family === "melee") {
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
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(6.5, 0);
      ctx.lineTo(0, 8);
      ctx.lineTo(-6.5, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.scale(1 / (hoverScale * 1.45), 1 / (hoverScale * 1.45));
  }

  // 3 compact socket pips resting cleanly beneath the floating weapon
  const preGems = (pickup.preInstalledGemIds ?? [])
    .map((gemId) => getWeaponGemById(gemId))
    .filter((gem): gem is NonNullable<typeof gem> => Boolean(gem));
  const pipY = Math.max(24, ppu * 0.48) * hoverScale;
  for (let i = -1; i <= 1; i += 1) {
    const preGem = preGems[i + 1];
    ctx.fillStyle = preGem ? preGem.color : "#fffaf0";
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(i * 8, pipY, preGem ? 3.6 : 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

const tintedPickupCache = new Map<string, HTMLCanvasElement>();

/**
 * Returns a decoded hand-drawn pickup image when ready, or `null` while
 * loading or unavailable.
 * @param key - Canonical pickup visual key
 * @returns Loaded `HTMLImageElement` or `null`
 */
function getLoadedPickupImage(key: PickupVisualKey): HTMLImageElement | null {
  const img = getPickupVisualImage(key) as HTMLImageElement | null;
  if (!img?.naturalWidth || !img.naturalHeight) return null;
  return img;
}

/**
 * Returns a cached offscreen canvas of a hand-drawn pickup sprite hue-shifted
 * to `tintColor` while preserving crisp black ink outlines and specular
 * highlights.
 * @param source - Decoded source sprite image
 * @param cacheKey - Unique prefix identifying the source sprite
 * @param tintColor - Target hex accent color
 * @returns Cached tinted canvas, or `null` outside browser DOM environments
 */
function getTintedPickupCanvas(
  source: HTMLImageElement,
  cacheKey: string,
  tintColor: string,
): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const key = `${cacheKey}:${tintColor.toLowerCase()}`;
  const cached = tintedPickupCache.get(key);
  if (cached) return cached;

  const width = source.naturalWidth || source.width;
  const height = source.naturalHeight || source.height;
  if (!width || !height) return null;

  const offscreen = document.createElement("canvas");
  offscreen.width = width;
  offscreen.height = height;
  const offCtx = offscreen.getContext("2d");
  if (!offCtx) return null;

  offCtx.drawImage(source, 0, 0, width, height);
  offCtx.globalCompositeOperation = "color";
  offCtx.fillStyle = tintColor;
  offCtx.fillRect(0, 0, width, height);
  offCtx.globalCompositeOperation = "destination-in";
  offCtx.drawImage(source, 0, 0, width, height);

  tintedPickupCache.set(key, offscreen);
  return offscreen;
}

interface PlinthFloaterOptions {
  bob: number;
  centerX: number;
  centerY: number;
  floaterImg: HTMLImageElement;
  floaterScale: number;
  glowColor: string;
  isReachable: boolean;
  plinthImg: HTMLImageElement;
  plinthScale: number;
  ppu: number;
  pulse: number;
  timeSeconds: number;
  tintFloater: boolean;
}

/**
 * Shared renderer pairing the hand-drawn mossy stone cube plinth with a
 * softly bobbing floating emblem (weapon gem crystal or relic sun star) and a
 * matching pulsing glow pool on the plinth top.
 * @param ctx - Active 2D canvas context
 * @param opts - Placement, scale, color, and animation parameters
 */
function drawHandDrawnPlinthWithFloater(
  ctx: CanvasRenderingContext2D,
  opts: PlinthFloaterOptions,
): void {
  const {
    bob,
    centerX,
    centerY,
    floaterImg,
    floaterScale,
    glowColor,
    isReachable,
    plinthImg,
    plinthScale,
    ppu,
    pulse,
    timeSeconds,
    tintFloater,
  } = opts;

  ctx.fillStyle = "rgba(30, 36, 48, 0.24)";
  ctx.beginPath();
  ctx.ellipse(
    centerX,
    centerY + ppu * 0.08,
    ppu * 0.48 * plinthScale,
    ppu * 0.22 * plinthScale,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  const glowRadius = ppu * (isReachable ? 0.96 : 0.72) * plinthScale * pulse;
  const glowGrad = ctx.createRadialGradient(
    centerX,
    centerY - ppu * 0.35 * plinthScale,
    ppu * 0.08,
    centerX,
    centerY - ppu * 0.35 * plinthScale,
    glowRadius,
  );
  glowGrad.addColorStop(0, hexToRgba(glowColor, isReachable ? 0.38 : 0.22));
  glowGrad.addColorStop(1, hexToRgba(glowColor, 0));
  ctx.fillStyle = glowGrad;
  ctx.beginPath();
  ctx.ellipse(
    centerX,
    centerY - ppu * 0.35 * plinthScale,
    glowRadius,
    glowRadius * 0.84,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  const plinthW = ppu * 0.88 * plinthScale;
  const plinthH = plinthW * (plinthImg.naturalHeight / plinthImg.naturalWidth);
  ctx.drawImage(
    plinthImg,
    centerX - plinthW / 2,
    centerY - plinthH * 0.76,
    plinthW,
    plinthH,
  );

  ctx.fillStyle = hexToRgba(glowColor, 0.28 + 0.08 * pulse);
  ctx.beginPath();
  ctx.ellipse(
    centerX,
    centerY - plinthH * 0.51,
    plinthW * 0.25,
    plinthH * 0.12,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  const hoverScale = isReachable
    ? 1.12 + Math.sin(timeSeconds * 6.5) * 0.03
    : 1;
  const floaterW = ppu * floaterScale * hoverScale;
  const floaterH =
    floaterW * (floaterImg.naturalHeight / floaterImg.naturalWidth);
  const floaterCenterY = centerY - plinthH * 0.76 - floaterH * 0.44 + bob;
  if (isReachable) {
    ctx.fillStyle = "rgba(255, 228, 148, 0.36)";
    ctx.beginPath();
    ctx.ellipse(
      centerX,
      floaterCenterY,
      floaterW * 0.66,
      floaterH * 0.58,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  const sprite = tintFloater
    ? getTintedPickupCanvas(floaterImg, floaterImg.src || "floater", glowColor)
    : null;
  ctx.drawImage(
    sprite ?? floaterImg,
    centerX - floaterW / 2,
    floaterCenterY - floaterH / 2,
    floaterW,
    floaterH,
  );
}

/**
 * Draws one physical Evolution Gem circular orb dropped near the player at
 * Lv. 10, 20, or 30, with a pulsing radiant aura, gentle bob, golden selection
 * ring when reachable, and crisp path label pill underneath.
 * @param ctx - Active 2D canvas context
 * @param pickup - World evolution gem descriptor
 * @param playerPos - Current player world coordinate
 * @param camera - World follow camera
 * @param width - Viewport width in CSS pixels
 * @param height - Viewport height in CSS pixels
 * @param timeSeconds - Elapsed animation time in seconds
 */
export function drawEvolutionGemPickup(
  ctx: CanvasRenderingContext2D,
  pickup: WorldEvolutionGemPickup,
  playerPos: GridPoint,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const sp = worldToScreen(pickup.point, camera, width, height);
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const dist = Math.hypot(
    pickup.point.x - playerPos.x,
    pickup.point.y - playerPos.y,
  );
  const isReachable = dist <= GEAR_INTERACT_RADIUS;
  const bob = Math.sin(timeSeconds * 3.6 + pickup.point.x * 1.4) * 5;
  const pulse = 1 + Math.sin(timeSeconds * 4.2 + pickup.point.y) * 0.08;

  let orbKey: PickupVisualKey = "evolutionOrbVerdant";
  if (pickup.orbVariant === "ember") {
    orbKey = "evolutionOrbEmber";
  } else if (pickup.orbVariant === "frost") {
    orbKey = "evolutionOrbFrost";
  }
  const orbImg = getLoadedPickupImage(orbKey);

  ctx.save();
  if (isReachable) {
    drawPickupSelectionRing(
      ctx,
      sp.x,
      sp.y + ppu * 0.08,
      ppu * 0.84,
      ppu * 0.4,
      timeSeconds,
    );
  }

  // Soft ground contact shadow
  ctx.fillStyle = "rgba(24, 33, 50, 0.24)";
  ctx.beginPath();
  ctx.ellipse(
    sp.x,
    sp.y + ppu * 0.08,
    ppu * 0.44,
    ppu * 0.2,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  // Pulsing radiant power aura around the floating orb
  const orbY = sp.y - ppu * (isReachable ? 0.68 : 0.6) + bob;
  const auraRadius = ppu * (isReachable ? 0.92 : 0.72) * pulse;
  const aura = ctx.createRadialGradient(
    sp.x,
    orbY,
    ppu * 0.08,
    sp.x,
    orbY,
    auraRadius,
  );
  aura.addColorStop(0, hexToRgba(pickup.color, isReachable ? 0.56 : 0.38));
  aura.addColorStop(0.55, hexToRgba(pickup.color, isReachable ? 0.22 : 0.14));
  aura.addColorStop(1, hexToRgba(pickup.color, 0));
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(sp.x, orbY, auraRadius, 0, Math.PI * 2);
  ctx.fill();

  const hoverScale = isReachable
    ? 1.14 + Math.sin(timeSeconds * 6.5) * 0.03
    : 1;
  if (orbImg) {
    const size = Math.max(40, ppu * 0.92) * hoverScale;
    const drawH = size * (orbImg.naturalHeight / orbImg.naturalWidth);
    const sprite =
      pickup.tier >= 2
        ? getTintedPickupCanvas(
            orbImg,
            `${orbKey}-t${pickup.tier}`,
            pickup.color,
          )
        : null;
    ctx.drawImage(
      sprite ?? orbImg,
      sp.x - size / 2,
      orbY - drawH / 2,
      size,
      drawH,
    );
  } else {
    const r = Math.max(16, ppu * 0.36) * hoverScale;
    ctx.fillStyle = pickup.color;
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(sp.x, orbY, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "rgba(255, 255, 255, 0.75)";
    ctx.beginPath();
    ctx.arc(sp.x - r * 0.3, orbY - r * 0.3, r * 0.26, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp path name pill right under the orb so all 3 choices read at a glance
  ctx.font = `700 ${Math.max(10, Math.round(ppu * 0.18))}px var(--font-inter), system-ui, sans-serif`;
  const text = isReachable ? `[G] ${pickup.label}` : pickup.label;
  const textWidth = ctx.measureText(text).width;
  const pillW = textWidth + 14;
  const pillH = 20;
  const pillY = sp.y + ppu * 0.22;
  ctx.fillStyle = isReachable ? "#263349" : "rgba(38, 51, 73, 0.86)";
  ctx.strokeStyle = isReachable ? "#ffe494" : pickup.color;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(sp.x - pillW / 2, pillY, pillW, pillH, 999);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = isReachable ? "#ffe494" : "#fffaf0";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, sp.x, pillY + pillH / 2 + 0.5);
  ctx.restore();
}

/**
 * Draws a sparkling faceted crystal gem pickup perched atop a compact plinth
 * with a vertical rarity shimmer beam, dark under-outline, and pale inner rim.
 * Prefers the hand-drawn mossy plinth + bobbing crystal sprites from
 * `public/the-wanderers/pickups/` and falls back to procedural geometry until
 * decoded.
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
  const dist = Math.hypot(
    pickup.point.x - playerPos.x,
    pickup.point.y - playerPos.y,
  );
  const isReachable = dist <= GEAR_INTERACT_RADIUS;
  const bob = Math.sin(timeSeconds * 3.8 + pickup.point.y * 1.7) * 4;
  const pulse = 1 + Math.sin(timeSeconds * 3.9 + pickup.point.x) * 0.1;

  const plinthImg = getLoadedPickupImage("weaponGemPlinth");
  const crystalImg = getLoadedPickupImage("weaponGemCrystal");
  if (plinthImg && crystalImg) {
    ctx.save();
    if (isReachable) {
      drawPickupSelectionRing(
        ctx,
        sp.x,
        sp.y + ppu * 0.08,
        ppu * 0.72,
        ppu * 0.36,
        timeSeconds,
      );
    }
    drawHandDrawnPlinthWithFloater(ctx, {
      bob,
      centerX: sp.x,
      centerY: sp.y,
      floaterImg: crystalImg,
      floaterScale: 0.68,
      glowColor: gemDef.color,
      isReachable,
      plinthImg,
      plinthScale: 1,
      ppu,
      pulse,
      timeSeconds,
      tintFloater: true,
    });
    ctx.restore();
    return;
  }

  const cy = sp.y - ppu * (isReachable ? 0.86 : 0.8) + bob;

  ctx.save();
  if (isReachable) {
    drawPickupSelectionRing(
      ctx,
      sp.x,
      sp.y + ppu * 0.06,
      ppu * 0.72,
      ppu * 0.36,
      timeSeconds,
    );
  }

  drawSteppedPedestal(ctx, sp.x, sp.y, ppu, gemDef.color, {
    beamHeightUnits: isReachable ? 2.05 : 1.75,
    beamWidthUnits: isReachable ? 0.42 : 0.34,
    bodyColor: "#d1c9ba",
    capColor: isReachable ? "#fff8d6" : "#faf6ec",
    haloScale: isReachable ? 0.62 : 0.54,
    plinthScale: 0.72,
    pulse,
    ringStyle: "gem",
    topHeightUnits: 0.44,
  });

  // High-contrast double-rim crystal backing (pops & glows gold when selectable)
  ctx.translate(sp.x, cy);
  if (isReachable) {
    const hoverScale = 1.13 + Math.sin(timeSeconds * 6.5) * 0.03;
    ctx.scale(hoverScale, hoverScale);
    ctx.fillStyle = "rgba(255, 228, 148, 0.45)";
    ctx.beginPath();
    ctx.arc(0, 0, 23, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = isReachable ? "#ffe494" : "#fffdf3";
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = isReachable ? 3.5 : 3;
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
 * Boss arena activation zones are intentionally invisible so bosses awaken
 * seamlessly when players enter range. Kept as a no-op for barrel compatibility.
 */
export function drawBossArenaZones(
  _ctx: CanvasRenderingContext2D,
  _gameplay: GameplayState,
  _playerPos: GridPoint,
  _camera: WorldCamera,
  _width: number,
  _height: number,
  _timeSeconds: number,
): void {
  // Activation trigger radius stays active in `stepGameplayLoop` without visual rings or labels.
  void ENEMY_ARCHETYPES;
  void isBossDormant;
  void BOSS_REVEAL_DURATION_SECONDS;
  void hexToRgba;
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
  const isReachable = dist <= WORLD_PICKUP_PREVIEW_RADIUS;
  const s = Math.max(14, ppu * 0.44);

  const category = pickup.definition.category;
  let ringStyle: PickupRingStyle = "supply";
  if (category === "valuable") {
    ringStyle = "treasure";
  } else if (category === "consumable") {
    ringStyle = "consumable";
  }

  ctx.save();
  ctx.translate(sp.x, sp.y);

  // Selection spotlight ring when approaching treasure, supply, or consumable
  if (isReachable) {
    drawPickupSelectionRing(ctx, 0, 3, s * 1.24, s * 0.58, timeSeconds);
  }
  // Crisp dark-outlined category ground ring
  drawCategoryGroundRing(ctx, 0, 3, s * 0.96, s * 0.44, ringStyle);

  // Contact shadow
  ctx.fillStyle = "rgba(38, 51, 73, 0.22)";
  ctx.beginPath();
  ctx.ellipse(0, 3, s * 0.52, s * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(0, -s * (isReachable ? 0.54 : 0.48) + bob);
  if (isReachable) {
    const hoverScale = 1.12 + Math.sin(timeSeconds * 6.5) * 0.03;
    ctx.scale(hoverScale, hoverScale);
    ctx.fillStyle = "rgba(255, 228, 148, 0.42)";
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.72, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "#263349";
  ctx.lineWidth = isReachable ? 2.4 : 2;

  let lootVisualKey: PickupVisualKey = "supplyPouch";
  if (category === "valuable") {
    lootVisualKey = "treasureChest";
  } else if (category === "consumable") {
    lootVisualKey = "consumablePotion";
  }
  const lootImg = getLoadedPickupImage(lootVisualKey);
  if (lootImg) {
    const drawW = s * 1.48;
    const drawH = drawW * (lootImg.naturalHeight / lootImg.naturalWidth);
    const sprite =
      category === "consumable"
        ? getTintedPickupCanvas(lootImg, lootVisualKey, accent)
        : null;
    ctx.drawImage(sprite ?? lootImg, -drawW / 2, -drawH / 2, drawW, drawH);
  } else if (category === "valuable") {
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
}
