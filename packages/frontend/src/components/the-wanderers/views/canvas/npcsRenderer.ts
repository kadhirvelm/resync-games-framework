import {
  drawGroundGlow,
  drawSoftContactShadow,
} from "../../data/bossParticleSet";
import {
  getSanctumTerrainImages,
  getTowerTerrainImages,
} from "../../data/terrainVisualSet";
import {
  DEFAULT_NPC_INTERACT_KEY_LABEL,
  getNpcPromptLabel,
  type NpcFallbackShape,
  type NpcInstance,
} from "../../logic/npc";
import {
  type WorldCamera,
  worldToScreen,
} from "../../logic/wandererSimulation";
import { drawWorldLabel } from "./canvasHelpers";
import { drawVisualSetSlot, wanderersMediaCache } from "./visualSetResolver";

const PORTAL_ARCH_FRAME_PATH = "/the-wanderers/ui/portal-arch-frame.png";

/**
 * Draws a transparent sprite with a crisp golden silhouette rim-glow when the
 * player is within interaction range so interactables pop unmistakably even on
 * bright sunlit grass (without any flat geometric ground oval).
 */
function drawInteractableSprite(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  isHighlighted: boolean,
  timeSeconds: number,
): void {
  if (!isHighlighted) {
    ctx.drawImage(img, dx, dy, dw, dh);
    return;
  }
  const pulse = 0.88 + Math.sin(timeSeconds * 5.2) * 0.12;
  ctx.save();
  ctx.shadowColor = "#d97706";
  ctx.shadowBlur = 18 * pulse;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  ctx.drawImage(img, dx, dy, dw, dh);

  ctx.shadowColor = "#fde047";
  ctx.shadowBlur = 6 * pulse;
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();

  ctx.drawImage(img, dx, dy, dw, dh);
}

/**
 * Resolves the hand-drawn stone block archway frame sprite from the shared LRU
 * cache, returning `null` until decoded so procedural fallback stays seamless.
 */
function getPortalArchFrameImage(): CanvasImageSource | null {
  const origin =
    typeof window !== "undefined" &&
    window.location?.origin &&
    window.location.origin !== "null"
      ? window.location.origin
      : "";
  const img = wanderersMediaCache.getImage(
    `${origin}${PORTAL_ARCH_FRAME_PATH}`,
  );
  if (!img || img.naturalWidth <= 0 || img.naturalHeight <= 0) return null;
  return img as unknown as CanvasImageSource;
}

/**
 * Resolves the fallback geometric silhouette for an NPC or interactable object.
 */
function resolveNpcFallbackShape(npc: NpcInstance): NpcFallbackShape {
  if (npc.definition.visual?.shape) return npc.definition.visual.shape;
  switch (npc.definition.category) {
    case "station":
      return "stall";
    case "shrine":
      return "shrine";
    case "container":
      return "chest";
    case "signpost":
      return "sign";
    default:
      return "figure";
  }
}

/**
 * Draws a grand, unmistakable Moonlighter-style carved stone portal archway
 * with a swirling luminous curtain, glowing runes, and floating motes.
 */
function drawPortalArchway(
  ctx: CanvasRenderingContext2D,
  s: number,
  accentColor: string,
  timeSeconds: number,
  isHighlighted = false,
): void {
  const pulse = 0.85 + Math.sin(timeSeconds * 3.1) * 0.15;
  const halfW = s * 0.72;
  const innerW = s * 0.48;
  const archH = s * 1.38;
  const pillarW = s * 0.24;

  // 1. Wide luminous threshold pad on the ground leading into the archway
  const groundGrad = ctx.createRadialGradient(
    0,
    s * 0.08,
    s * 0.08,
    0,
    s * 0.08,
    s * 0.92,
  );
  groundGrad.addColorStop(0, `${accentColor}55`);
  groundGrad.addColorStop(0.55, `${accentColor}22`);
  groundGrad.addColorStop(1, `${accentColor}00`);
  ctx.fillStyle = groundGrad;
  ctx.beginPath();
  ctx.ellipse(0, s * 0.08, s * 0.92, s * 0.36, 0, 0, Math.PI * 2);
  ctx.fill();

  const portalArchFrame = getPortalArchFrameImage();

  // Stone threshold step (only needed for the procedural vector fallback)
  if (!portalArchFrame) {
    ctx.fillStyle = "#c8c0b4";
    ctx.strokeStyle = "#263349";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(
      -halfW - s * 0.06,
      -s * 0.08,
      (halfW + s * 0.06) * 2,
      s * 0.2,
      6,
    );
    ctx.fill();
    ctx.stroke();
  }

  // 2. Swirling luminous portal curtain inside the archway
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-innerW, 0);
  ctx.lineTo(-innerW, -archH * 0.56);
  ctx.arc(0, -archH * 0.56, innerW, Math.PI, 0, false);
  ctx.lineTo(innerW, 0);
  ctx.closePath();
  ctx.clip();

  const portalGrad = ctx.createRadialGradient(
    0,
    -archH * 0.52,
    s * 0.05,
    0,
    -archH * 0.52,
    archH * 0.72,
  );
  portalGrad.addColorStop(0, "#fffaf0");
  portalGrad.addColorStop(0.32, `${accentColor}dd`);
  portalGrad.addColorStop(0.75, "#1e1b4b");
  portalGrad.addColorStop(1, "#0f172a");
  ctx.fillStyle = portalGrad;
  ctx.fillRect(-innerW, -archH, innerW * 2, archH);

  // Animated concentric vortex rings
  for (let i = 0; i < 3; i += 1) {
    const phase = (timeSeconds * 0.55 + i / 3) % 1;
    const ringR = innerW * (0.25 + phase * 0.85);
    ctx.strokeStyle = `rgba(255, 250, 240, ${(1 - phase) * 0.65})`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(
      0,
      -archH * 0.52,
      ringR,
      ringR * 1.12,
      timeSeconds * (i % 2 === 0 ? 0.6 : -0.6),
      0,
      Math.PI * 2,
    );
    ctx.stroke();
  }

  // Rising luminous motes
  for (let m = 0; m < 6; m += 1) {
    const progress = (timeSeconds * 0.45 + m * 0.17) % 1;
    const mx = Math.sin(timeSeconds * 1.9 + m * 2.1) * innerW * 0.62;
    const my = -progress * archH * 0.92;
    ctx.fillStyle = `rgba(255, 250, 240, ${(1 - progress) * 0.85})`;
    ctx.beginPath();
    ctx.arc(mx, my, Math.max(1.8, s * 0.032), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 3. Hand-drawn stacked stone block archway frame layered over the live animated vortex
  if (portalArchFrame) {
    const frameSize = s * 1.72;
    drawInteractableSprite(
      ctx,
      portalArchFrame,
      -frameSize / 2,
      -frameSize + s * 0.08,
      frameSize,
      frameSize,
      isHighlighted,
      timeSeconds,
    );
    return;
  }

  // Procedural fallback stone archway frame while the PNG decodes
  ctx.strokeStyle = "#263349";
  ctx.lineWidth = 2.5;
  ctx.fillStyle = "#dfd7c7";
  ctx.beginPath();
  // Outer arch path
  ctx.moveTo(-halfW, 0);
  ctx.lineTo(-halfW, -archH * 0.56);
  ctx.arc(0, -archH * 0.56, halfW, Math.PI, 0, false);
  ctx.lineTo(halfW, 0);
  // Inner arch cutout (reverse winding)
  ctx.lineTo(innerW, 0);
  ctx.lineTo(innerW, -archH * 0.56);
  ctx.arc(0, -archH * 0.56, innerW, 0, Math.PI, true);
  ctx.lineTo(-innerW, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Column plinth bases
  ctx.fillStyle = "#c4baa6";
  ctx.beginPath();
  ctx.roundRect(-halfW - s * 0.05, -s * 0.16, pillarW + s * 0.1, s * 0.2, 4);
  ctx.roundRect(innerW - s * 0.05, -s * 0.16, pillarW + s * 0.1, s * 0.2, 4);
  ctx.fill();
  ctx.stroke();

  // 4. Glowing keystone gem at the crown of the arch
  const crownY = -archH * 0.56 - (halfW + innerW) * 0.5;
  ctx.fillStyle = "#efe7d6";
  ctx.beginPath();
  ctx.moveTo(-s * 0.14, crownY - s * 0.14);
  ctx.lineTo(s * 0.14, crownY - s * 0.14);
  ctx.lineTo(s * 0.1, crownY + s * 0.14);
  ctx.lineTo(-s * 0.1, crownY + s * 0.14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.arc(0, crownY, s * 0.085, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#fffaf0";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Glowing side runes on each pillar
  const runeYPositions = [-archH * 0.22, -archH * 0.42];
  for (const ry of runeYPositions) {
    for (const side of [-1, 1]) {
      const rx = side * (innerW + pillarW * 0.5);
      ctx.fillStyle = accentColor;
      ctx.beginPath();
      ctx.arc(rx, ry, s * 0.04, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * Draws a simple sketchbook silhouette when an NPC has no custom `visualSet`.
 */
function drawNpcFallbackShape(
  ctx: CanvasRenderingContext2D,
  shape: NpcFallbackShape,
  x: number,
  y: number,
  ppu: number,
  scale: number,
  accentColor: string,
  facing: -1 | 1,
  bobOffset: number,
  timeSeconds: number,
  npcId?: string,
  isHighlighted = false,
  isSealed = false,
): void {
  const s = ppu * scale;
  ctx.save();
  ctx.translate(x, y);

  if (shape === "tower-stairs-portal") {
    const stairsImg = getTowerTerrainImages().ascendingStairs;
    const drawH = s * 2.55;
    const aspect = stairsImg
      ? stairsImg.naturalWidth / Math.max(1, stairsImg.naturalHeight)
      : 1.25;
    const drawW = drawH * aspect;

    // 1. Unlocked state: clean step-in ripple ring, rising spark motes,
    // and a bobbing ▲ chevron above the upper landing (no tinted light wash).
    if (!isSealed) {
      const entryX = -drawW * 0.12;
      const entryY = drawH * 0.04;

      ctx.save();
      // Animated expanding "step here" ring ripple at the entrance
      const ripplePhase = (timeSeconds * 0.65) % 1;
      const rippleAlpha = (1 - ripplePhase) * (isHighlighted ? 0.88 : 0.62);
      ctx.strokeStyle = "#ffe494";
      ctx.lineWidth = isHighlighted ? 2.6 : 1.9;
      ctx.globalAlpha = rippleAlpha;
      ctx.beginPath();
      ctx.ellipse(
        entryX,
        entryY,
        drawW * (0.18 + ripplePhase * 0.28),
        drawH * (0.075 + ripplePhase * 0.115),
        0,
        0,
        Math.PI * 2,
      );
      ctx.stroke();

      // Crisp inner anchor ring so the entry target reads clearly even mid-ripple
      ctx.globalAlpha = isHighlighted ? 0.92 : 0.65;
      ctx.strokeStyle = "#fffaf0";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(
        entryX,
        entryY,
        drawW * 0.2,
        drawH * 0.082,
        0,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
      ctx.restore();
    }

    drawSoftContactShadow(
      ctx,
      0,
      8,
      drawW * 0.46,
      drawH * 0.22,
      isSealed ? 0.36 : 0.28,
    );

    if (stairsImg) {
      ctx.save();
      if (isSealed) {
        ctx.globalAlpha = 0.56;
      }
      drawInteractableSprite(
        ctx,
        stairsImg,
        -drawW * 0.5,
        -drawH * 0.78,
        drawW,
        drawH,
        !isSealed && isHighlighted,
        timeSeconds,
      );
      ctx.restore();
    }

    if (isSealed) {
      // Locked state: crossed dark-ink/accent barrier bands + central padlock icon
      const pulse = 0.78 + 0.22 * Math.sin(timeSeconds * 3.1);
      const centerY = -drawH * 0.36;
      ctx.save();
      ctx.globalAlpha = 0.9 * pulse;
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-drawW * 0.25, centerY - drawH * 0.12);
      ctx.lineTo(drawW * 0.25, centerY + drawH * 0.12);
      ctx.moveTo(drawW * 0.25, centerY - drawH * 0.12);
      ctx.lineTo(-drawW * 0.25, centerY + drawH * 0.12);
      ctx.stroke();
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 2.4;
      ctx.stroke();

      // Padlock badge so "locked" reads immediately without reading text
      ctx.fillStyle = "#263349";
      ctx.strokeStyle = "#fffaf0";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-8, centerY - 2, 16, 13, 3);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = "#ffe494";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, centerY - 2, 5, Math.PI, 0, false);
      ctx.stroke();

      ctx.fillStyle = "#ffe494";
      ctx.beginPath();
      ctx.arc(0, centerY + 3.5, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      // Rising spark motes drifting up the flight of stairs toward the light beam
      ctx.save();
      for (let i = 0; i < 8; i += 1) {
        const t = (timeSeconds * 0.38 + i / 8) % 1;
        const driftX = Math.sin(timeSeconds * 2.2 + i * 1.9) * (drawW * 0.06);
        const mx = -drawW * 0.18 + t * (drawW * 0.36) + driftX;
        const my = drawH * 0.02 - t * (drawH * 0.92);
        const alpha = Math.sin(t * Math.PI) * (isHighlighted ? 0.95 : 0.78);
        const r = i % 3 === 0 ? 3.2 : 2.1;
        ctx.fillStyle =
          i % 2 === 0
            ? `rgba(255, 228, 148, ${alpha})`
            : `rgba(255, 253, 248, ${alpha})`;
        ctx.beginPath();
        ctx.arc(mx, my, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Bobbing golden ▲ chevron above the top landing signaling "ascend up!"
      const chevronX = drawW * 0.14;
      const chevronY =
        -drawH * 0.88 + Math.sin(timeSeconds * 3.8) * (isHighlighted ? 5.5 : 4);
      const chevronScale = isHighlighted ? 1.18 : 1;
      ctx.save();
      ctx.translate(chevronX, chevronY);
      ctx.scale(chevronScale, chevronScale);
      ctx.fillStyle = "#ffe494";
      ctx.strokeStyle = "#263349";
      ctx.lineWidth = 2.4;
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(10, 4);
      ctx.lineTo(4.2, 4);
      ctx.lineTo(4.2, 10);
      ctx.lineTo(-4.2, 10);
      ctx.lineTo(-4.2, 4);
      ctx.lineTo(-10, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
    return;
  }

  if (shape === "portal-arch") {
    const towerSpire =
      npcId === "npc-wilds-gate" ? getTowerTerrainImages().towerPortal : null;
    if (towerSpire) {
      // Luminous cosmic threshold pad under the colossal Tower Spire entrance
      const groundGrad = ctx.createRadialGradient(
        0,
        s * 0.1,
        s * 0.1,
        0,
        s * 0.1,
        s * 1.55,
      );
      groundGrad.addColorStop(0, `${accentColor}60`);
      groundGrad.addColorStop(0.55, `${accentColor}24`);
      groundGrad.addColorStop(1, `${accentColor}00`);
      ctx.fillStyle = groundGrad;
      ctx.beginPath();
      ctx.ellipse(0, s * 0.1, s * 1.55, s * 0.46, 0, 0, Math.PI * 2);
      ctx.fill();

      // Scale so the colossal stone Tower shaft ALWAYS rises well past the top of the viewport (screenY < -80)
      const minSpireH = Math.max(s * 8.6, y + 120);
      const drawH = minSpireH;
      const drawW =
        drawH *
        (towerSpire.naturalWidth / Math.max(1, towerSpire.naturalHeight));
      drawSoftContactShadow(ctx, 0, 10, drawW * 0.46, drawW * 0.14, 0.38);
      drawInteractableSprite(
        ctx,
        towerSpire,
        -drawW * 0.5,
        -drawH + s * 0.24,
        drawW,
        drawH,
        isHighlighted,
        timeSeconds,
      );

      // Gentle rising cosmic motes drifting into the Tower Gate archway
      for (let m = 0; m < 8; m += 1) {
        const progress = (timeSeconds * 0.38 + m * 0.125) % 1;
        const mx = Math.sin(timeSeconds * 1.6 + m * 2.1) * drawW * 0.14;
        const my = -progress * s * 2.8 + s * 0.05;
        ctx.fillStyle = `rgba(255, 250, 240, ${(1 - progress) * 0.85})`;
        ctx.beginPath();
        ctx.arc(mx, my, Math.max(2, s * 0.032), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }
    drawPortalArchway(ctx, s, accentColor, timeSeconds, isHighlighted);
    ctx.restore();
    return;
  }

  // Hand-drawn fuzzy-charcoal sprites for Haven Town's Storage Chest & Mayor Rowan
  const sanctumArt = getSanctumTerrainImages();
  if (shape === "chest" && sanctumArt.propChest) {
    const img = sanctumArt.propChest;
    const drawH = s * 0.92;
    const drawW = drawH * (img.naturalWidth / Math.max(1, img.naturalHeight));
    drawSoftContactShadow(ctx, 0, 4, drawW * 0.44, drawW * 0.18, 0.34);
    drawInteractableSprite(
      ctx,
      img,
      -drawW / 2,
      -drawH + s * 0.1 + bobOffset * 0.15,
      drawW,
      drawH,
      isHighlighted,
      timeSeconds,
    );
    ctx.restore();
    return;
  }
  if (npcId === "npc-mayor-rowan" && sanctumArt.npcMayorRowan) {
    const img = sanctumArt.npcMayorRowan;
    const drawH = s * 1.18;
    const drawW = drawH * (img.naturalWidth / Math.max(1, img.naturalHeight));
    drawSoftContactShadow(ctx, 0, 4, drawW * 0.42, drawW * 0.18, 0.34);
    ctx.scale(facing, 1);
    drawInteractableSprite(
      ctx,
      img,
      -drawW / 2,
      -drawH + s * 0.08 + bobOffset,
      drawW,
      drawH,
      isHighlighted,
      timeSeconds,
    );
    ctx.restore();
    return;
  }
  if (shape === "sign" && sanctumArt.propSignpost) {
    const img = sanctumArt.propSignpost;
    const drawH = s * 1.18;
    const drawW = drawH * (img.naturalWidth / Math.max(1, img.naturalHeight));
    drawSoftContactShadow(ctx, 0, 4, drawW * 0.36, drawW * 0.14, 0.3);
    drawInteractableSprite(
      ctx,
      img,
      -drawW / 2,
      -drawH + s * 0.08,
      drawW,
      drawH,
      isHighlighted,
      timeSeconds,
    );
    ctx.restore();
    return;
  }

  // Soft ground shadow
  ctx.fillStyle = "rgba(38, 51, 73, 0.2)";
  ctx.beginPath();
  ctx.ellipse(0, 3, s * 0.42, s * 0.17, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#263349";
  ctx.lineWidth = 2.1;

  if (shape === "stall") {
    // Timber merchant counter + striped awning
    ctx.fillStyle = "#b08968";
    ctx.beginPath();
    ctx.roundRect(-s * 0.56, -s * 0.46, s * 1.12, s * 0.48, 5);
    ctx.fill();
    ctx.stroke();

    // Canopy posts
    ctx.fillStyle = "#7f5539";
    ctx.fillRect(-s * 0.5, -s * 0.96, s * 0.08, s * 0.52);
    ctx.strokeRect(-s * 0.5, -s * 0.96, s * 0.08, s * 0.52);
    ctx.fillRect(s * 0.42, -s * 0.96, s * 0.08, s * 0.52);
    ctx.strokeRect(s * 0.42, -s * 0.96, s * 0.08, s * 0.52);

    // Awning roof
    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.moveTo(-s * 0.64, -s * 0.9);
    ctx.lineTo(s * 0.64, -s * 0.9);
    ctx.lineTo(s * 0.54, -s * 1.16);
    ctx.lineTo(-s * 0.54, -s * 1.16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
    return;
  }

  if (shape === "chest") {
    const chestY = bobOffset * 0.2;
    // Lower wooden chest body
    ctx.fillStyle = "#8d5b3a";
    ctx.beginPath();
    ctx.roundRect(
      -s * 0.46,
      -s * 0.36 + chestY,
      s * 0.92,
      s * 0.38,
      [3, 3, 7, 7],
    );
    ctx.fill();
    ctx.stroke();

    // Domed chest lid
    ctx.fillStyle = "#b0764c";
    ctx.beginPath();
    ctx.roundRect(
      -s * 0.48,
      -s * 0.56 + chestY,
      s * 0.96,
      s * 0.24,
      [10, 10, 2, 2],
    );
    ctx.fill();
    ctx.stroke();

    // Iron side straps
    ctx.fillStyle = "#475569";
    ctx.fillRect(-s * 0.34, -s * 0.56 + chestY, s * 0.08, s * 0.56);
    ctx.fillRect(s * 0.26, -s * 0.56 + chestY, s * 0.08, s * 0.56);

    // Golden clasp / lockplate
    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.roundRect(-s * 0.11, -s * 0.38 + chestY, s * 0.22, s * 0.2, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#263349";
    ctx.beginPath();
    ctx.arc(0, -s * 0.28 + chestY, s * 0.032, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (shape === "shrine") {
    ctx.fillStyle = "#d8d0be";
    ctx.beginPath();
    ctx.roundRect(-s * 0.34, -s * 0.2, s * 0.68, s * 0.22, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#e8e0cf";
    ctx.beginPath();
    ctx.roundRect(-s * 0.2, -s * 0.86, s * 0.4, s * 0.68, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.arc(0, -s * 0.56 + bobOffset, s * 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (shape === "sign") {
    ctx.fillStyle = "#8d6e63";
    ctx.fillRect(-s * 0.06, -s * 0.68, s * 0.12, s * 0.7);
    ctx.strokeRect(-s * 0.06, -s * 0.68, s * 0.12, s * 0.7);

    ctx.fillStyle = "#efe5d1";
    ctx.beginPath();
    ctx.roundRect(-s * 0.38, -s * 0.86, s * 0.76, s * 0.34, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = accentColor;
    ctx.fillRect(-s * 0.26, -s * 0.73, s * 0.52, s * 0.06);
    ctx.restore();
    return;
  }

  // Default character / custom figure
  ctx.scale(facing, 1);
  ctx.translate(0, bobOffset);

  // Cloak / torso
  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.roundRect(-s * 0.24, -s * 0.66, s * 0.48, s * 0.62, [10, 10, 6, 6]);
  ctx.fill();
  ctx.stroke();

  // Head
  ctx.fillStyle = "#fffaf0";
  ctx.beginPath();
  ctx.arc(0, -s * 0.84, s * 0.21, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Simple expressive eye facing forward
  ctx.fillStyle = "#263349";
  ctx.beginPath();
  ctx.arc(s * 0.08, -s * 0.86, Math.max(1.8, s * 0.036), 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Renders an NPC or non-player interactable object with optional custom visual set,
 * highlight ring when in range, and `[G]` interaction prompt label.
 *
 * @param ctx - Canvas 2D context
 * @param npc - Live NPC instance to render
 * @param camera - Active world camera
 * @param width - Canvas CSS width
 * @param height - Canvas CSS height
 * @param timeSeconds - Elapsed animation time in seconds
 * @param isHighlighted - True when the player is within interaction radius and this is the active target
 * @param interactKeyLabel - Keycap label shown in the interaction prompt pill
 */
export function drawNpc(
  ctx: CanvasRenderingContext2D,
  npc: NpcInstance,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
  isHighlighted: boolean,
  interactKeyLabel: string = DEFAULT_NPC_INTERACT_KEY_LABEL,
  isSealed = false,
  sealedLabel?: string,
): void {
  if (npc.disabled) return;

  const ppu = camera.pixelsPerUnit * camera.zoom;
  const sp = worldToScreen(npc.position, camera, width, height);
  const scale = npc.definition.visual?.scale ?? 1;
  const accentColor = npc.definition.visual?.accentColor ?? "#d97706";
  const shouldBob =
    npc.definition.visual?.bobbing ?? npc.definition.category === "character";
  const bobOffset = shouldBob
    ? Math.sin(timeSeconds * 2.6 + npc.position.x * 1.3) * 2.4
    : 0;

  const npcShape = resolveNpcFallbackShape(npc);
  const usesHudPromptOnly =
    npcShape === "portal-arch" ||
    npcShape === "chest" ||
    npcShape === "sign" ||
    npcShape === "tower-stairs-portal" ||
    npc.id === "npc-mayor-rowan";
  if (isHighlighted && usesHudPromptOnly) {
    // Soft warm golden highlight glow behind interactable Storage Chest, Mayor, and Portals
    const glowPulse = 0.86 + Math.sin(timeSeconds * 4.5) * 0.14;
    const isPortal = npcShape === "portal-arch";
    const glowRadiusX = ppu * (isPortal ? 1.18 : 0.78) * scale * glowPulse;
    const glowRadiusY = ppu * (isPortal ? 0.62 : 0.42) * scale * glowPulse;
    drawGroundGlow(
      ctx,
      sp.x,
      sp.y - ppu * (isPortal ? 0.42 : 0.25) * scale,
      glowRadiusX,
      glowRadiusY * 1.65,
      "255, 219, 87",
      0.44 * glowPulse,
    );
    drawGroundGlow(
      ctx,
      sp.x,
      sp.y + 4,
      glowRadiusX * 0.92,
      glowRadiusY * 0.72,
      "250, 204, 21",
      0.32 * glowPulse,
    );
  } else if (isHighlighted && !usesHudPromptOnly) {
    const pulse = 1 + Math.sin(timeSeconds * 5) * 0.06;
    const ringRadiusX = ppu * 0.62 * scale;
    const ringRadiusY = ppu * 0.28 * scale;
    ctx.save();
    ctx.fillStyle = `${accentColor}26`;
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(
      sp.x,
      sp.y + 3,
      ringRadiusX * pulse,
      ringRadiusY * pulse,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  const drewCustom = drawVisualSetSlot(
    ctx,
    npc.definition.visual?.visualSet,
    npc.definition.visual?.slotName ?? "idle",
    {
      defaultSlot: "idle",
      elapsedMs: timeSeconds * 1000,
      facingDirX: npc.facing,
      motionState: "idle",
      ppu,
      scaleWorldUnits: scale,
      screenX: sp.x,
      screenY: sp.y,
      timeSeconds,
    },
  );

  if (!drewCustom) {
    drawNpcFallbackShape(
      ctx,
      resolveNpcFallbackShape(npc),
      sp.x,
      sp.y,
      ppu,
      scale,
      accentColor,
      npc.facing,
      bobOffset,
      timeSeconds,
      npc.id,
      isHighlighted,
      isSealed,
    );
  }

  const shape = resolveNpcFallbackShape(npc);
  if (shape === "tower-stairs-portal") {
    // When unlocked, rely strictly on the bottom HUD `[G]` pill above the hotbar.
    if (isSealed) {
      drawWorldLabel(
        ctx,
        sp.x,
        sp.y + ppu * 0.62,
        `SEALED · ${sealedLabel ?? "Defeat Floor Guardian"}`,
        "#cbd5e1",
        "#1e293b",
      );
    }
    return;
  }
  let labelOffset = ppu * scale * 1.32;
  if (shape === "stall") {
    labelOffset = ppu * scale * 1.48;
  } else if (shape === "portal-arch") {
    labelOffset = ppu * scale * 1.72;
  } else if (shape === "chest") {
    labelOffset = ppu * scale * 0.92;
  }
  const labelY = sp.y - labelOffset + bobOffset * 0.5;

  // Hand-drawn portals, Storage Chest, and Mayor Rowan use the bottom HUD `[G]` pill cleanly.
  if (usesHudPromptOnly) return;

  if (isHighlighted) {
    drawWorldLabel(
      ctx,
      sp.x,
      labelY,
      `[${interactKeyLabel}] ${getNpcPromptLabel(npc)}`,
      "#fffaf0",
      npc.definition.visual?.labelColor ?? accentColor,
    );
  } else if (npc.definition.name) {
    drawWorldLabel(
      ctx,
      sp.x,
      labelY,
      npc.definition.name,
      "rgba(255, 250, 240, 0.88)",
      npc.definition.visual?.labelColor ?? accentColor,
    );
  }
}
