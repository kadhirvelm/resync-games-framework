import {
  type AbilityVfxSlot,
  getAbilityVfxImage,
} from "../../data/abilityVisualSet";
import {
  drawPaintedRingDecal,
  getSharedEnemyVfxImage,
} from "../../data/bossParticleSet";
import { getWeaponVisualImage } from "../../data/weaponVisualSet";
import type { GameplayState } from "../../logic/gameplayLoop";
import {
  SPATIAL_ENTITY_CATALOG,
  type SpatialEntity,
} from "../../logic/spatialFields";
import {
  type GridPoint,
  type WorldCamera,
  worldToScreen,
} from "../../logic/wandererSimulation";
import { drawWorldLabel } from "./canvasHelpers";
import {
  drawGroundTrailRibbon,
  type GroundTrailStyle,
} from "./groundTrailRenderer";

const TRAIL_CROP_RECTS: Readonly<
  Partial<Record<AbilityVfxSlot, readonly [number, number, number, number]>>
> = {
  "burrow-trail": [0, 193, 512, 126],
  "fire-trail": [0, 201, 512, 109],
  "frost-blink-trail": [0, 201, 512, 109],
};

/**
 * Draws a hand-painted horizontal trail sprite rotated and stretched smoothly
 * between two screen-space points, returning `false` if the asset is not decoded yet.
 */
function drawPaintedTrailStrip(
  ctx: CanvasRenderingContext2D,
  slot: AbilityVfxSlot,
  fromSp: GridPoint,
  toSp: GridPoint,
  thicknessPx: number,
  alpha: number,
): boolean {
  const img = getAbilityVfxImage(slot);
  if (!img) return false;
  const dx = toSp.x - fromSp.x;
  const dy = toSp.y - fromSp.y;
  const len = Math.hypot(dx, dy);
  if (len < 4) return false;
  const crop = TRAIL_CROP_RECTS[slot];
  const angle = Math.atan2(dy, dx);
  ctx.save();
  ctx.translate(fromSp.x, fromSp.y);
  ctx.rotate(angle);
  ctx.globalAlpha = alpha;
  if (crop) {
    ctx.drawImage(
      img,
      crop[0],
      crop[1],
      crop[2],
      crop[3],
      -thicknessPx * 0.25,
      -thicknessPx * 0.52,
      len + thicknessPx * 0.5,
      thicknessPx,
    );
  } else {
    ctx.drawImage(
      img,
      -thicknessPx * 0.25,
      -thicknessPx * 0.52,
      len + thicknessPx * 0.5,
      thicknessPx,
    );
  }
  ctx.restore();
  return true;
}

/** Resolves the best painted trail sprite slot for a trail cue color or element. */
function resolvePaintedTrailSlot(
  styleOrColor: string | undefined,
): AbilityVfxSlot | null {
  const key = (styleOrColor ?? "").toLowerCase();
  if (
    key === "fire" ||
    key === "dash trail" ||
    key === "#f97316" ||
    key === "#ea580c" ||
    key === "#ef4444" ||
    key === "#f59e0b"
  ) {
    return "fire-trail";
  }
  if (
    key === "frost" ||
    key === "blink" ||
    key === "#38bdf8" ||
    key === "#0284c7" ||
    key === "#06b6d4" ||
    key === "#7dd3fc"
  ) {
    return "frost-blink-trail";
  }
  if (key === "earth-roots" || key === "burrow" || key === "#a16207") {
    return "burrow-trail";
  }
  return null;
}

const BEAM_WEAPON_KEYS = [
  "arc-conduit",
  "frost-ray",
  "prism-staff",
  "solar-lance",
  "void-siphon",
] as const;

type BeamWeaponAssetKey = (typeof BEAM_WEAPON_KEYS)[number];

/** Resolves the specific beam weapon art key from a beam cue's name or color. */
function resolveBeamWeaponKey(
  label: string | undefined,
  color: string | undefined,
): BeamWeaponAssetKey {
  const lower = (label ?? "").toLowerCase();
  if (lower.includes("solar")) return "solar-lance";
  if (lower.includes("glacier") || lower.includes("frost")) return "frost-ray";
  if (lower.includes("arc") || lower.includes("conduit")) return "arc-conduit";
  if (lower.includes("void") || lower.includes("siphon")) return "void-siphon";
  if (lower.includes("prism")) return "prism-staff";

  const hex = (color ?? "").toLowerCase();
  if (hex === "#f59e0b" || hex === "#facc15" || hex === "#f97316") {
    return "solar-lance";
  }
  if (hex === "#38bdf8" || hex === "#0284c7") return "frost-ray";
  if (hex === "#06b6d4") return "arc-conduit";
  if (hex === "#7c3aed" || hex === "#9333ea") return "void-siphon";
  return "prism-staff";
}

/** Returns core + spark hex accents tailored to each of the 5 beam weapons. */
function getBeamPalette(
  key: BeamWeaponAssetKey,
  fallbackColor: string,
): {
  core: string;
  glow: string;
  spark: string;
} {
  switch (key) {
    case "solar-lance":
      return { core: "#fffbeb", glow: "#f59e0b", spark: "#fef08a" };
    case "frost-ray":
      return { core: "#f0f9ff", glow: "#38bdf8", spark: "#bae6fd" };
    case "arc-conduit":
      return { core: "#ecfeff", glow: "#06b6d4", spark: "#fef08a" };
    case "void-siphon":
      return { core: "#faf5ff", glow: "#7c3aed", spark: "#e879f9" };
    default:
      return { core: "#f0fdfa", glow: fallbackColor, spark: "#a5f3fc" };
  }
}

/** Draws a rotating spiky star flare used at beam muzzle & impact tips. */
function drawStarFlare(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  rotation: number,
  color: string,
  coreColor: string,
  spikes = 6,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i += 1) {
    const r = i % 2 === 0 ? radius : radius * 0.28;
    const a = (i * Math.PI) / spikes;
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = coreColor;
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(2, radius * 0.34), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draws a multi-layered animated beam attack with per-weapon hand-drawn art,
 * 3-beat punch/hold/taper timing, scrolling energy bands, weapon recoil,
 * muzzle source flare, spiky impact burst, and radiating energy sparks.
 */
function drawAnimatedBeamEffect(
  ctx: CanvasRenderingContext2D,
  originSp: GridPoint,
  endSp: GridPoint,
  beamPx: number,
  alpha: number,
  progressLife: number,
  boost: number,
  timeSeconds: number,
  label: string | undefined,
  color: string,
  ppu: number,
): void {
  const beamDx = endSp.x - originSp.x;
  const beamDy = endSp.y - originSp.y;
  const beamLen = Math.hypot(beamDx, beamDy);
  if (beamLen < 6) return;
  const beamAngle = Math.atan2(beamDy, beamDx);
  const weaponKey = resolveBeamWeaponKey(label, color);
  const palette = getBeamPalette(weaponKey, color);
  const customBeamRay =
    getWeaponVisualImage(weaponKey, "effect") ??
    getWeaponVisualImage("prism-staff", "effect");
  const customStaff =
    getWeaponVisualImage(weaponKey, "attack") ??
    getWeaponVisualImage(weaponKey, "held") ??
    getWeaponVisualImage("prism-staff", "attack") ??
    getWeaponVisualImage("prism-staff", "held");

  // 3-beat thickness envelope: snappy overshoot -> fluttering hold -> thin taper
  let widthEnvelope = 1;
  if (progressLife < 0.18) {
    const p = progressLife / 0.18;
    widthEnvelope = 0.55 + Math.sin(p * Math.PI * 0.5) * 0.72;
  } else if (progressLife > 0.62) {
    const p = (progressLife - 0.62) / 0.38;
    widthEnvelope = Math.max(0.18, 1 - p * 0.82);
  }
  const flicker =
    0.92 +
    Math.sin(timeSeconds * 48 + beamLen * 0.05) * 0.08 +
    Math.cos(timeSeconds * 72) * 0.04;
  const dynamicW = beamPx * widthEnvelope * flicker * (1 + boost * 0.25);

  const staffW = Math.max(76, ppu * 1.45);
  const staffH = staffW * 0.5;
  const recoilPx =
    progressLife < 0.35 ? Math.sin((progressLife / 0.35) * Math.PI) * 9 : 0;
  const muzzleOffset = Math.min(staffW * 0.36, beamLen * 0.24);
  const rayLen = Math.max(12, beamLen - muzzleOffset);

  ctx.save();
  ctx.translate(originSp.x, originSp.y);
  ctx.rotate(beamAngle);

  // Layer 1: Outer elemental hit-corridor glow
  ctx.lineCap = "round";
  ctx.globalAlpha = alpha * (0.28 + boost * 0.18);
  ctx.strokeStyle = palette.glow;
  ctx.lineWidth = Math.max(beamPx * 1.1, dynamicW * 1.45);
  ctx.beginPath();
  ctx.moveTo(muzzleOffset, 0);
  ctx.lineTo(beamLen, 0);
  ctx.stroke();

  // Layer 2: Per-weapon hand-drawn beam art with organic shimmer
  if (customBeamRay) {
    const rayH = Math.max(dynamicW * 2.25, 46 * widthEnvelope);
    const waveY = Math.sin(timeSeconds * 54) * 1.8 * widthEnvelope;
    ctx.globalAlpha = Math.min(1, alpha * 1.12);
    ctx.drawImage(
      customBeamRay as CanvasImageSource,
      muzzleOffset - rayLen * 0.06,
      -rayH * 0.5 + waveY,
      rayLen * 1.1,
      rayH,
    );
  }

  // Layer 3: Additive hot core + fast scrolling energy pulses (muzzle -> tip)
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = alpha * (0.72 + boost * 0.2);
  ctx.strokeStyle = palette.core;
  ctx.lineWidth = Math.max(2.5, dynamicW * 0.34);
  ctx.beginPath();
  ctx.moveTo(muzzleOffset, 0);
  ctx.lineTo(beamLen, 0);
  ctx.stroke();

  // Racing energy chevrons/streaks flowing down the beam
  const pulseCount = Math.max(3, Math.min(9, Math.floor(rayLen / 54)));
  for (let i = 0; i < pulseCount; i += 1) {
    const rawT = (i / pulseCount + timeSeconds * 3.4) % 1;
    const px = muzzleOffset + rawT * rayLen;
    const segLen = Math.min(34, rayLen * 0.22) * (0.7 + rawT * 0.5);
    const bandFade = Math.sin(rawT * Math.PI);
    ctx.globalAlpha = alpha * bandFade * (0.65 + boost * 0.25);
    ctx.strokeStyle = i % 2 === 0 ? palette.core : palette.spark;
    ctx.lineWidth = Math.max(2, dynamicW * 0.28 * bandFade);
    ctx.beginPath();
    ctx.moveTo(Math.max(muzzleOffset, px - segLen), 0);
    ctx.lineTo(Math.min(beamLen, px + segLen * 0.35), 0);
    ctx.stroke();
  }

  // Ambient energy motes drifting along/off the beam
  const moteCount = Math.max(4, Math.min(10, Math.floor(rayLen / 46)));
  for (let i = 0; i < moteCount; i += 1) {
    const t = (i / moteCount + timeSeconds * 1.9 + (i % 3) * 0.13) % 1;
    const mx = muzzleOffset + t * rayLen;
    const side = i % 2 === 0 ? 1 : -1;
    const my =
      side *
      Math.sin(t * Math.PI * 2 + timeSeconds * 12 + i) *
      (dynamicW * 0.85 + 8);
    const r = (2.2 + (i % 3) * 1.1) * widthEnvelope;
    ctx.globalAlpha = alpha * Math.sin(t * Math.PI) * 0.9;
    ctx.fillStyle = i % 2 === 0 ? palette.spark : palette.core;
    ctx.beginPath();
    ctx.ellipse(mx, my, r * 2.1, r * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Layer 4: Muzzle recoil ring + star flare (~0.65x impact size)
  const muzzleR = Math.max(12, Math.max(dynamicW * 0.75, 22));
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = alpha * 0.85;
  drawStarFlare(
    ctx,
    muzzleOffset,
    0,
    muzzleR,
    timeSeconds * 8,
    palette.glow,
    palette.core,
    6,
  );
  // Expanding recoil shockwave ring pushed off muzzle
  const ringX = muzzleOffset + progressLife * 26;
  const ringH = muzzleR * (0.75 + progressLife * 1.15);
  ctx.globalAlpha = alpha * Math.max(0, 1 - progressLife * 1.15);
  ctx.strokeStyle = palette.spark;
  ctx.lineWidth = Math.max(1.8, 3.8 * (1 - progressLife * 0.6));
  ctx.beginPath();
  ctx.ellipse(ringX, 0, ringH * 0.24, ringH, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Layer 5: Spiky impact flare, shockwave ring & directional sparks at endpoint
  const impactR = Math.max(18, muzzleR * 1.5);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = Math.min(1, alpha * 1.05);
  drawStarFlare(
    ctx,
    beamLen,
    0,
    impactR * (0.9 + Math.sin(timeSeconds * 38) * 0.14),
    -timeSeconds * 11,
    palette.glow,
    palette.core,
    8,
  );
  // Expanding tip shockwave
  const tipRingR = impactR * (0.55 + progressLife * 1.25);
  ctx.globalAlpha = alpha * Math.max(0, 1 - progressLife * 0.95);
  ctx.strokeStyle = palette.spark;
  ctx.lineWidth = Math.max(2, 4.2 * (1 - progressLife * 0.5));
  ctx.beginPath();
  ctx.arc(beamLen, 0, tipRingR, 0, Math.PI * 2);
  ctx.stroke();

  // 7 fast radiating spark streaks exploding out from the impact
  for (let i = 0; i < 7; i += 1) {
    const spread =
      ((i - 3) / 3) * 1.25 + Math.sin(i * 4.3 + timeSeconds * 8) * 0.18;
    const dist =
      impactR * (0.45 + ((progressLife * 1.5 + i * 0.19) % 1) * 1.35);
    const sx = beamLen + Math.cos(spread) * dist;
    const sy = Math.sin(spread) * dist;
    ctx.globalAlpha = alpha * (0.55 + (i % 2) * 0.35);
    ctx.strokeStyle = i % 2 === 0 ? palette.core : palette.spark;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + Math.cos(spread) * 12, sy + Math.sin(spread) * 12);
    ctx.stroke();
  }
  ctx.restore();

  // Layer 6: Specific beam weapon sprite held at origin with snappy recoil kick
  if (customStaff) {
    ctx.globalAlpha = Math.min(1, alpha * 1.15);
    ctx.drawImage(
      customStaff as CanvasImageSource,
      -staffW * 0.26 - recoilPx,
      -staffH * 0.5,
      staffW,
      staffH,
    );
  }
  ctx.restore();
}

/**
 * Draws a diegetic hold-to-charge telegraph for beam skills: a converging outer
 * energy ring, filling progress arc, growing muzzle orb, and widening/lengthening
 * aim corridor previewing the exact beam footprint before unleash.
 * @param ctx - Canvas 2D rendering context
 * @param origin - Caster world position
 * @param target - Projected beam tip world position at current charge
 * @param halfWidthUnits - Current beam half-width in world units
 * @param chargeRatio - Normalized charge progress in `[0, 1]`
 * @param color - Base accent color
 * @param camera - Active world camera
 * @param width - Viewport width in CSS pixels
 * @param height - Viewport height in CSS pixels
 * @param hideHud - Suppresses text label when exporting clean sprites
 * @param label - Optional override status label
 */
export function drawBeamChargeTelegraph(
  ctx: CanvasRenderingContext2D,
  origin: GridPoint,
  target: GridPoint,
  halfWidthUnits: number,
  chargeRatio: number,
  color: string,
  camera: WorldCamera,
  width: number,
  height: number,
  hideHud = false,
  label?: string,
): void {
  const ratio = Math.max(0, Math.min(1, chargeRatio));
  const isFull = ratio >= 0.99;
  const accent = isFull ? "#facc15" : color;
  const originSp = worldToScreen(origin, camera, width, height);
  const targetSp = worldToScreen(target, camera, width, height);
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const corridorPx = Math.max(4, halfWidthUnits * 2 * ppu);

  ctx.save();

  // Translucent aim corridor matching exact release footprint
  ctx.lineCap = "round";
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.14 + ratio * 0.24;
  ctx.lineWidth = corridorPx;
  ctx.beginPath();
  ctx.moveTo(originSp.x, originSp.y);
  ctx.lineTo(targetSp.x, targetSp.y);
  ctx.stroke();

  // Dashed outer guide rails tightening as charge climbs
  ctx.globalAlpha = 0.45 + ratio * 0.45;
  ctx.lineWidth = Math.max(1.5, isFull ? 2.5 : 1.75);
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(originSp.x, originSp.y);
  ctx.lineTo(targetSp.x, targetSp.y);
  ctx.stroke();
  ctx.setLineDash([]);

  // Converging energy ring pulling inward onto the caster
  const outerR = ppu * (1.55 - ratio * 0.95);
  ctx.globalAlpha = 0.28 + ratio * 0.55;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.5 + ratio * 1.5;
  ctx.beginPath();
  ctx.arc(originSp.x, originSp.y, outerR, 0, Math.PI * 2);
  ctx.stroke();

  // Radial progress gauge hugging the caster
  const gaugeR = ppu * 0.62;
  ctx.globalAlpha = 0.35;
  ctx.strokeStyle = "#263349";
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(originSp.x, originSp.y, gaugeR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.globalAlpha = 0.95;
  ctx.strokeStyle = accent;
  ctx.lineWidth = isFull ? 5.2 : 4;
  ctx.beginPath();
  ctx.arc(
    originSp.x,
    originSp.y,
    gaugeR,
    -Math.PI / 2,
    -Math.PI / 2 + Math.PI * 2 * ratio,
  );
  ctx.stroke();

  // Swelling glowing muzzle core orb
  const orbR = Math.max(4, ppu * (0.14 + ratio * 0.28));
  ctx.globalAlpha = 0.45 + ratio * 0.4;
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(originSp.x, originSp.y, orbR * 1.45, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = 0.95;
  ctx.fillStyle = "#f8fafc";
  ctx.beginPath();
  ctx.arc(originSp.x, originSp.y, orbR * 0.72, 0, Math.PI * 2);
  ctx.fill();

  if (!hideHud && label) {
    drawWorldLabel(
      ctx,
      originSp.x,
      originSp.y - gaugeR - 14,
      label,
      isFull ? "#263349" : "#fffaf0",
      isFull ? "#facc15" : "#0284c7",
    );
  }

  ctx.restore();
}

/**
 * Renders one spatial construct entity (`turret`, `totem`, `sanctuary`, `decoy`,
 * `black-hole`, `gravity-well`, `time-bubble`, `amplification-field`,
 * `elemental-field`, `moving-zone`, `resizing-zone`, `temporary-wall`,
 * `reflective-wall`, `tether`, `tripwire`, `portal-pair`) with unmistakable
 * sketchbook silhouettes, live timers, and element/state cues.
 */
function drawSpatialConstruct(
  ctx: CanvasRenderingContext2D,
  field: SpatialEntity,
  camera: WorldCamera,
  width: number,
  height: number,
  hideHud: boolean,
  timeSeconds: number,
): void {
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const a = worldToScreen(field.position, camera, width, height);
  const fade = Math.min(1, Math.max(0.25, field.remainingSeconds / 0.45));
  const pulse = 0.5 + 0.5 * Math.sin(timeSeconds * 5);
  const chargeRatio = Math.max(
    0,
    Math.min(
      1,
      field.tickAccumulator / Math.max(0.1, field.tickIntervalSeconds),
    ),
  );
  const rPx = Math.max(6, field.radius * ppu);

  ctx.save();
  ctx.globalAlpha = fade;

  if (field.kind === "temporary-wall") {
    const b = field.anchorB
      ? worldToScreen(field.anchorB, camera, width, height)
      : { x: a.x + rPx, y: a.y };
    const thickPx = Math.max(10, (field.wallHalfThickness ?? 0.25) * 2 * ppu);
    ctx.lineCap = "round";
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = thickPx + 4;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    ctx.strokeStyle = field.color;
    ctx.lineWidth = thickPx;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = Math.max(2, thickPx * 0.24);
    ctx.setLineDash([8, 10]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (field.kind === "reflective-wall") {
    const b = field.anchorB
      ? worldToScreen(field.anchorB, camera, width, height)
      : { x: a.x + rPx, y: a.y };
    const thickPx = Math.max(8, (field.wallHalfThickness ?? 0.22) * 2 * ppu);
    ctx.lineCap = "round";
    ctx.strokeStyle = field.color;
    ctx.globalAlpha = fade * 0.38;
    ctx.lineWidth = thickPx + 10;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    ctx.globalAlpha = fade * 0.95;
    ctx.strokeStyle = "#0284c7";
    ctx.lineWidth = thickPx + 2;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    ctx.strokeStyle = "#e0f2fe";
    ctx.lineWidth = Math.max(3, thickPx * 0.45);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  } else if (field.kind === "tether") {
    const b = field.anchorB
      ? worldToScreen(field.anchorB, camera, width, height)
      : { x: a.x + rPx, y: a.y };
    const midX = (a.x + b.x) * 0.5;
    const midY = (a.y + b.y) * 0.5;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const jitter = Math.sin(timeSeconds * 18) * 6;
    const nx = (-dy / Math.max(1, Math.hypot(dx, dy))) * jitter;
    const ny = (dx / Math.max(1, Math.hypot(dx, dy))) * jitter;

    ctx.strokeStyle = field.color;
    ctx.globalAlpha = fade * 0.45;
    ctx.lineWidth = 10 + pulse * 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(midX + nx, midY + ny, b.x, b.y);
    ctx.stroke();

    ctx.globalAlpha = fade;
    ctx.strokeStyle = "#fdf2f8";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(midX + nx, midY + ny, b.x, b.y);
    ctx.stroke();

    for (const pt of [a, b]) {
      ctx.fillStyle = "#263349";
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = field.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (field.kind === "tripwire") {
    const b = field.anchorB
      ? worldToScreen(field.anchorB, camera, width, height)
      : { x: a.x + rPx, y: a.y };
    ctx.strokeStyle = field.color;
    ctx.lineWidth = 2.6;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.setLineDash([]);

    const midX = (a.x + b.x) * 0.5;
    const midY = (a.y + b.y) * 0.5;
    ctx.fillStyle = "#fef2f2";
    ctx.strokeStyle = field.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(midX, midY, 4 + pulse * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    for (const pt of [a, b]) {
      ctx.fillStyle = "#263349";
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = field.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (field.kind === "portal-pair") {
    const b = field.anchorB
      ? worldToScreen(field.anchorB, camera, width, height)
      : { x: a.x + ppu * 3.2, y: a.y };
    ctx.strokeStyle = field.color;
    ctx.globalAlpha = fade * 0.45;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.setLineDash([]);

    const portals: Array<{ label: string; pt: GridPoint }> = [
      { label: "A", pt: a },
      { label: "B", pt: b },
    ];
    for (const portal of portals) {
      ctx.globalAlpha = fade * 0.35;
      ctx.fillStyle = field.color;
      ctx.beginPath();
      ctx.arc(portal.pt.x, portal.pt.y, rPx, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = fade * 0.95;
      ctx.strokeStyle = "#f3e8ff";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(portal.pt.x, portal.pt.y, rPx * 0.85, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = field.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(
        portal.pt.x,
        portal.pt.y,
        rPx * 0.56,
        timeSeconds * 4,
        timeSeconds * 4 + Math.PI * 1.35,
      );
      ctx.stroke();

      if (!hideHud) {
        drawWorldLabel(
          ctx,
          portal.pt.x,
          portal.pt.y - rPx - 8,
          portal.label,
          "#fffaf0",
          field.color,
        );
      }
    }
  } else if (field.kind === "turret") {
    ctx.strokeStyle = field.color;
    ctx.globalAlpha = fade * 0.32;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([6, 7]);
    ctx.beginPath();
    ctx.arc(a.x, a.y, rPx, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.globalAlpha = fade;
    const baseR = Math.max(11, ppu * 0.42);
    // Reload arc
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(
      a.x,
      a.y,
      baseR + 5,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * chargeRatio,
    );
    ctx.stroke();

    // Grounded chassis & barrel
    ctx.fillStyle = "#e0f2fe";
    ctx.strokeStyle = "#263349";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(a.x, a.y, baseR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = field.color;
    ctx.fillRect(a.x, a.y - 4.5, baseR + 9, 9);
    ctx.strokeRect(a.x, a.y - 4.5, baseR + 9, 9);

    ctx.fillStyle = "#f8fafc";
    ctx.beginPath();
    ctx.arc(a.x, a.y, baseR * 0.42, 0, Math.PI * 2);
    ctx.fill();
  } else if (field.kind === "totem") {
    ctx.strokeStyle = field.color;
    ctx.globalAlpha = fade * 0.32;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.arc(a.x, a.y, rPx, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Growing pulse indicator
    ctx.globalAlpha = fade * 0.35;
    ctx.strokeStyle = field.color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(a.x, a.y, rPx * Math.max(0.12, chargeRatio), 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalAlpha = fade;
    ctx.fillStyle = "#78350f";
    ctx.strokeStyle = "#263349";
    ctx.lineWidth = 2.2;
    ctx.fillRect(a.x - 8, a.y - 24, 16, 30);
    ctx.strokeRect(a.x - 8, a.y - 24, 16, 30);

    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.arc(a.x, a.y - 24, 7 + pulse * 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (field.kind === "decoy") {
    const tauntR = (field.tauntRadius ?? 5.5) * ppu;
    ctx.strokeStyle = field.color;
    ctx.globalAlpha = fade * 0.28;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 7]);
    ctx.beginPath();
    ctx.arc(a.x, a.y, tauntR * (0.35 + pulse * 0.22), 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.globalAlpha = fade;
    const bodyR = Math.max(10, ppu * 0.36);
    ctx.fillStyle = "#fef08a";
    ctx.strokeStyle = "#263349";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(a.x, a.y, bodyR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Target bullseye crosshair
    ctx.strokeStyle = "#ca8a04";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(a.x, a.y, bodyR * 0.55, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(a.x - bodyR * 0.35, a.y);
    ctx.lineTo(a.x + bodyR * 0.35, a.y);
    ctx.moveTo(a.x, a.y - bodyR * 0.35);
    ctx.lineTo(a.x, a.y + bodyR * 0.35);
    ctx.stroke();
  } else if (field.kind === "black-hole") {
    ctx.fillStyle = field.color;
    ctx.globalAlpha = fade * 0.24;
    ctx.beginPath();
    ctx.arc(a.x, a.y, rPx, 0, Math.PI * 2);
    ctx.fill();

    // Swirling accretion rings
    ctx.strokeStyle = "#818cf8";
    ctx.globalAlpha = fade * 0.72;
    ctx.lineWidth = 2.6;
    for (let ring = 0; ring < 2; ring += 1) {
      const start = timeSeconds * (3.2 + ring) + ring * Math.PI;
      ctx.beginPath();
      ctx.arc(
        a.x,
        a.y,
        rPx * (0.48 + ring * 0.28),
        start,
        start + Math.PI * 1.15,
      );
      ctx.stroke();
    }

    // Void core
    ctx.globalAlpha = fade;
    ctx.fillStyle = "#0f172a";
    ctx.strokeStyle = "#a5b4fc";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(a.x, a.y, Math.max(10, rPx * 0.24), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (field.kind === "gravity-well") {
    ctx.fillStyle = field.color;
    ctx.globalAlpha = fade * 0.16;
    ctx.beginPath();
    ctx.arc(a.x, a.y, rPx, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = field.color;
    ctx.globalAlpha = fade * 0.85;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(a.x, a.y, rPx, 0, Math.PI * 2);
    ctx.stroke();

    // Contracting pull rings
    for (let k = 0; k < 2; k += 1) {
      const p = (timeSeconds * 1.1 + k * 0.5) % 1;
      const pullR = rPx * (1 - p * 0.78);
      ctx.globalAlpha = fade * (0.55 * (1 - Math.abs(p - 0.5)));
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(a.x, a.y, pullR, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.globalAlpha = fade;
    ctx.fillStyle = "#312e81";
    ctx.beginPath();
    ctx.arc(a.x, a.y, Math.max(5, rPx * 0.1), 0, Math.PI * 2);
    ctx.fill();
  } else if (field.kind === "time-bubble") {
    ctx.fillStyle = field.color;
    ctx.globalAlpha = fade * 0.15;
    ctx.beginPath();
    ctx.arc(a.x, a.y, rPx, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = field.color;
    ctx.globalAlpha = fade * 0.88;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(a.x, a.y, rPx, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle clock ticks and hands
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 12; i += 1) {
      const ang = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(
        a.x + Math.cos(ang) * rPx * 0.86,
        a.y + Math.sin(ang) * rPx * 0.86,
      );
      ctx.lineTo(
        a.x + Math.cos(ang) * rPx * 0.96,
        a.y + Math.sin(ang) * rPx * 0.96,
      );
      ctx.stroke();
    }
    ctx.lineWidth = 2.4;
    const minAng = timeSeconds * 0.8 - Math.PI / 2;
    const hrAng = timeSeconds * 0.15 - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(
      a.x + Math.cos(minAng) * rPx * 0.56,
      a.y + Math.sin(minAng) * rPx * 0.56,
    );
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(
      a.x + Math.cos(hrAng) * rPx * 0.34,
      a.y + Math.sin(hrAng) * rPx * 0.34,
    );
    ctx.stroke();
  } else if (field.kind === "sanctuary") {
    ctx.fillStyle = field.color;
    ctx.globalAlpha = fade * 0.16;
    ctx.beginPath();
    ctx.arc(a.x, a.y, rPx, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = field.color;
    ctx.globalAlpha = fade * 0.9;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(a.x, a.y, rPx, 0, Math.PI * 2);
    ctx.stroke();

    // Inner sacred cross emblem
    ctx.globalAlpha = fade * 0.92;
    ctx.fillStyle = "#dcfce7";
    ctx.strokeStyle = "#15803d";
    ctx.lineWidth = 2;
    const s = Math.max(8, Math.min(18, rPx * 0.18));
    ctx.fillRect(a.x - s * 0.35, a.y - s, s * 0.7, s * 2);
    ctx.fillRect(a.x - s, a.y - s * 0.35, s * 2, s * 0.7);
    ctx.strokeRect(a.x - s * 0.35, a.y - s, s * 0.7, s * 2);
    ctx.strokeRect(a.x - s, a.y - s * 0.35, s * 2, s * 0.7);
  } else if (field.kind === "amplification-field") {
    ctx.fillStyle = field.color;
    ctx.globalAlpha = fade * 0.18;
    ctx.beginPath();
    ctx.arc(a.x, a.y, rPx, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = field.color;
    ctx.globalAlpha = fade * 0.9;
    ctx.lineWidth = 2.6;
    ctx.setLineDash([8, 5]);
    ctx.beginPath();
    ctx.arc(a.x, a.y, rPx, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Forward amplification chevrons
    ctx.lineWidth = 3;
    for (const off of [-8, 4]) {
      ctx.beginPath();
      ctx.moveTo(a.x + off - 7, a.y - 10);
      ctx.lineTo(a.x + off + 5, a.y);
      ctx.lineTo(a.x + off - 7, a.y + 10);
      ctx.stroke();
    }
  } else if (field.kind === "resizing-zone") {
    ctx.strokeStyle = field.color;
    ctx.globalAlpha = fade * 0.3;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.arc(a.x, a.y, field.minRadius * ppu, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(a.x, a.y, field.maxRadius * ppu, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = field.color;
    ctx.globalAlpha = fade * 0.22;
    ctx.beginPath();
    ctx.arc(a.x, a.y, rPx, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = fade * 0.92;
    ctx.lineWidth = 3;
    ctx.stroke();
  } else if (field.kind === "moving-zone") {
    ctx.fillStyle = field.color;
    ctx.globalAlpha = fade * 0.22;
    ctx.beginPath();
    ctx.arc(a.x, a.y, rPx, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = fade * 0.92;
    ctx.strokeStyle = field.color;
    ctx.lineWidth = 2.8;
    ctx.stroke();

    const vx = field.velocity.x;
    const vy = field.velocity.y;
    const vLen = Math.hypot(vx, vy);
    if (vLen > 0.05) {
      const ang = -Math.atan2(vy, vx);
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(ang);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-10, -8);
      ctx.lineTo(4, 0);
      ctx.lineTo(-10, 8);
      ctx.moveTo(-2, -8);
      ctx.lineTo(12, 0);
      ctx.lineTo(-2, 8);
      ctx.stroke();
      ctx.restore();
    }
  } else {
    // elemental-field
    ctx.fillStyle = field.color;
    ctx.globalAlpha = fade * 0.2;
    ctx.beginPath();
    ctx.arc(a.x, a.y, rPx, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = field.color;
    ctx.globalAlpha = fade * (0.78 + pulse * 0.18);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(a.x, a.y, rPx, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalAlpha = fade * 0.55;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.arc(
      a.x,
      a.y,
      rPx * 0.72,
      timeSeconds * 0.8,
      timeSeconds * 0.8 + Math.PI * 2,
    );
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (!hideHud && field.kind !== "portal-pair") {
    let label = SPATIAL_ENTITY_CATALOG[field.kind].label;
    if (field.kind === "elemental-field" && field.fieldElement) {
      label = `${field.fieldElement.toUpperCase()} FIELD`;
    } else if (field.kind === "black-hole" && field.absorbedProjectiles > 0) {
      label = `Black Hole (${field.absorbedProjectiles})`;
    } else if (field.kind === "amplification-field") {
      label = `×${(field.amplificationMultiplier ?? 1.35).toFixed(2)}`;
    }
    const isSegment =
      field.kind === "temporary-wall" ||
      field.kind === "reflective-wall" ||
      field.kind === "tether" ||
      field.kind === "tripwire";
    const isPylon =
      field.kind === "turret" ||
      field.kind === "totem" ||
      field.kind === "decoy";
    const endSp = field.anchorB
      ? worldToScreen(field.anchorB, camera, width, height)
      : a;
    let labelX = a.x;
    let labelY = a.y - rPx - 8;
    if (isPylon) {
      labelY = a.y - 34;
    } else if (isSegment) {
      labelX = (a.x + endSp.x) * 0.5;
      labelY = (a.y + endSp.y) * 0.5 - 16;
    }
    drawWorldLabel(ctx, labelX, labelY, label, "#fffaf0", field.color);
  }

  ctx.restore();
}

/**
 * Draws Power Lab visual cues (`conduct-arc` lightning chains, airborne lift
 * arcs & shadows, `ground-bounce-ring`, `aftershock-ring`, and extended status
 * pills) identically across live play (`GridPlaneCanvas`) and `PowerStudy`.
 *
 * @param ctx - Canvas 2D rendering context
 * @param gameplay - Current gameplay state
 * @param camera - Active world camera
 * @param width - Viewport width in CSS pixels
 * @param height - Viewport height in CSS pixels
 */
export function drawPowerLabVisualCues(
  ctx: CanvasRenderingContext2D,
  gameplay: GameplayState,
  camera: WorldCamera,
  width: number,
  height: number,
  hideHud = false,
): void {
  const lab = gameplay.powerLab;
  if (!lab) return;
  const ppu = camera.pixelsPerUnit * camera.zoom;

  ctx.save();

  const timeSeconds = lab.elapsedSeconds;

  for (const field of lab.spatialEntities) {
    drawSpatialConstruct(
      ctx,
      field,
      camera,
      width,
      height,
      hideHud,
      timeSeconds,
    );
  }
  // 1. Airborne shadows, height lift rings, and active extended status pills on enemies
  for (const enemy of gameplay.enemies) {
    const rt = lab.enemyRuntime[enemy.id];
    if (!rt) continue;
    const sp = worldToScreen(enemy.position, camera, width, height);

    if (rt.airborne && rt.airborne.height > 0.01) {
      const liftPx = rt.airborne.height * ppu * 0.85;
      ctx.fillStyle = "rgba(38, 51, 73, 0.25)";
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y + 4, ppu * 0.42, ppu * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "#f97316";
      ctx.lineWidth = 2.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y);
      ctx.lineTo(sp.x, sp.y - liftPx);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = "rgba(249, 115, 22, 0.28)";
      ctx.strokeStyle = "#f97316";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y - liftPx, ppu * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    if (!hideHud && rt.extendedStatuses.length > 0) {
      const tagText = rt.extendedStatuses
        .slice(0, 3)
        .map((s) => s.id.toUpperCase())
        .join(" · ");
      drawWorldLabel(
        ctx,
        sp.x,
        sp.y - ppu * 0.95,
        tagText,
        "#fffaf0",
        "#0284c7",
      );
    }
  }

  // 1b. Persistent movement runtime entities: Underground Burrow mound, Dash Trail corridors & Dash Clones
  if (lab.activeBurrow?.active) {
    const burrow = lab.activeBurrow;
    const fromSp = worldToScreen(burrow.from, camera, width, height);
    const curSp = worldToScreen(burrow.position, camera, width, height);
    const toSp = worldToScreen(burrow.to, camera, width, height);
    const tunnelDx = curSp.x - fromSp.x;
    const tunnelDy = curSp.y - fromSp.y;
    const tunnelLen = Math.hypot(tunnelDx, tunnelDy);

    const craterImg = getSharedEnemyVfxImage("burrow-mound");
    const ridgeImg = getAbilityVfxImage("burrow-ridge") ?? craterImg;

    // Hand-painted dug-earth furrow trail from dive point to moving crest
    const trailH = Math.max(24, burrow.passRadius * 1.45 * ppu);
    if (
      !drawPaintedTrailStrip(
        ctx,
        "burrow-trail",
        fromSp,
        curSp,
        trailH,
        0.92,
      ) &&
      tunnelLen > 2
    ) {
      ctx.lineCap = "round";
      ctx.globalAlpha = 0.42;
      ctx.strokeStyle = "#854d0e";
      ctx.lineWidth = Math.max(10, burrow.passRadius * 1.15 * ppu);
      ctx.beginPath();
      ctx.moveTo(fromSp.x, fromSp.y);
      ctx.lineTo(curSp.x, curSp.y);
      ctx.stroke();

      ctx.globalAlpha = 0.82;
      ctx.strokeStyle = "#ca8a04";
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(fromSp.x, fromSp.y);
      ctx.lineTo(curSp.x, curSp.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Entry crater mound where the hero dove underground
    if (craterImg) {
      const entryW = ppu * 1.35;
      const entryH = entryW * 0.64;
      ctx.save();
      ctx.globalAlpha = 0.72;
      ctx.drawImage(
        craterImg,
        fromSp.x - entryW * 0.5,
        fromSp.y - entryH * 0.62,
        entryW,
        entryH,
      );
      ctx.restore();
    }

    // Hand-painted mossy target eruption preview ring
    const eruptR = burrow.eruptRadius * ppu;
    if (
      !drawPaintedRingDecal(
        ctx,
        toSp.x,
        toSp.y,
        eruptR,
        "safe-ring",
        0.58,
        burrow.elapsedSeconds * 0.65,
        0.86,
      )
    ) {
      ctx.globalAlpha = 0.32;
      ctx.strokeStyle = "#a16207";
      ctx.lineWidth = 1.8;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(toSp.x, toSp.y, eruptR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Hand-painted bulging moving earth ridge at current underground position
    const tremorX = Math.sin(burrow.elapsedSeconds * 44) * 2.4;
    const heave = 1 + Math.sin(burrow.elapsedSeconds * 26) * 0.06;
    if (ridgeImg) {
      const ridgeW = ppu * 1.72 * heave;
      const isClosedRidge = ridgeImg === getAbilityVfxImage("burrow-ridge");
      const ridgeH = isClosedRidge ? ridgeW * (325 / 512) : ridgeW * 0.76;
      ctx.save();
      ctx.globalAlpha = 0.98;
      if (isClosedRidge) {
        ctx.drawImage(
          ridgeImg,
          0,
          94,
          512,
          325,
          curSp.x + tremorX - ridgeW * 0.5,
          curSp.y - ridgeH * 0.68,
          ridgeW,
          ridgeH,
        );
      } else {
        ctx.drawImage(
          ridgeImg,
          curSp.x + tremorX - ridgeW * 0.5,
          curSp.y - ridgeH * 0.68,
          ridgeW,
          ridgeH,
        );
      }
      ctx.restore();
    } else {
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = "#78350f";
      ctx.strokeStyle = "#263349";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(
        curSp.x + tremorX,
        curSp.y + 2,
        ppu * 0.56,
        ppu * 0.28,
        0,
        Math.PI,
        Math.PI * 2,
      );
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const phase = burrow.elapsedSeconds * 16;
      ctx.fillStyle = "#b45309";
      for (let i = 0; i < 4; i += 1) {
        const angle = phase + (i * Math.PI) / 2;
        const px = curSp.x + Math.cos(angle) * ppu * 0.42;
        const py = curSp.y - 4 - Math.abs(Math.sin(angle * 1.3)) * ppu * 0.32;
        ctx.beginPath();
        ctx.arc(px, py, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (!hideHud) {
      drawWorldLabel(
        ctx,
        curSp.x,
        curSp.y - ppu * 0.95,
        "BURROW",
        "#fffaf0",
        "#78350f",
      );
    }
  }

  // 1b2. Active multi-tick movement effects (backstep-bombs, bull-rush, flicker-strike, cyclone, ramming-roll, delayed-warp)
  for (const fx of lab.activeMovementEffects ?? []) {
    if (fx.kind === "backstep-bombs") {
      const pulse = 0.5 + 0.5 * Math.sin(fx.remainingSeconds * 22);
      for (const bomb of fx.bombs) {
        const sp = worldToScreen(bomb, camera, width, height);
        ctx.globalAlpha = 0.35 + pulse * 0.25;
        ctx.strokeStyle = "#6366f1";
        ctx.lineWidth = 1.8;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, fx.radius * ppu, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = pulse > 0.5 ? "#818cf8" : "#4f46e5";
        ctx.strokeStyle = "#1e1b4b";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, ppu * 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else if (fx.kind === "bull-rush") {
      const sp = worldToScreen(fx.position, camera, width, height);
      const fromSp = worldToScreen(fx.from, camera, width, height);
      ctx.globalAlpha = 0.45;
      ctx.strokeStyle = "#b45309";
      ctx.lineWidth = ppu * 0.95;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(fromSp.x, fromSp.y);
      ctx.lineTo(sp.x, sp.y);
      ctx.stroke();
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, fx.radius * ppu, 0, Math.PI * 2);
      ctx.stroke();
    } else if (fx.kind === "flicker-strike") {
      if (fx.pathPoints.length > 1) {
        ctx.globalAlpha = 0.85;
        ctx.strokeStyle = "#d946ef";
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let i = 0; i < fx.pathPoints.length; i += 1) {
          const pt = fx.pathPoints[i];
          if (!pt) continue;
          const sp = worldToScreen(pt, camera, width, height);
          if (i === 0) ctx.moveTo(sp.x, sp.y);
          else ctx.lineTo(sp.x, sp.y);
        }
        ctx.stroke();
      }
    } else if (fx.kind === "cyclone") {
      const sp = worldToScreen(fx.position, camera, width, height);
      const rPx = fx.radius * ppu;
      ctx.globalAlpha = 0.24;
      ctx.fillStyle = "#06b6d4";
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, rPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.92;
      ctx.strokeStyle = "#0891b2";
      ctx.lineWidth = 4;
      for (let i = 0; i < 3; i += 1) {
        const a0 = fx.angle + (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, rPx * 0.92, a0, a0 + Math.PI * 0.42);
        ctx.stroke();
      }
    } else if (fx.kind === "ramming-roll") {
      const progress = Math.min(1, fx.elapsedSeconds / fx.durationSeconds);
      const rPx =
        (fx.baseRadius + (fx.maxRadius - fx.baseRadius) * progress) * ppu;
      const sp = worldToScreen(fx.position, camera, width, height);
      ctx.globalAlpha = 0.32;
      ctx.fillStyle = "#f59e0b";
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, rPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = "#b45309";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, rPx, 0, Math.PI * 2);
      ctx.stroke();
    } else if (fx.kind === "delayed-warp") {
      const ratio = Math.min(1, fx.elapsedSeconds / fx.durationSeconds);
      const oSp = worldToScreen(fx.originPos, camera, width, height);
      const aSp = worldToScreen(fx.arrivalPos, camera, width, height);
      ctx.globalAlpha = 0.65;
      ctx.strokeStyle = "#8b5cf6";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(oSp.x, oSp.y);
      ctx.lineTo(aSp.x, aSp.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.25 + ratio * 0.35;
      ctx.fillStyle = "#8b5cf6";
      ctx.beginPath();
      ctx.arc(aSp.x, aSp.y, fx.radius * ppu * ratio, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = "#7c3aed";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(
        aSp.x,
        aSp.y,
        fx.radius * ppu * 0.45,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * ratio,
      );
      ctx.stroke();
    }
  }

  if (lab.movementTrailSegments && lab.movementTrailSegments.length > 0) {
    const validStyles = new Set<GroundTrailStyle>([
      "earth-roots",
      "fire",
      "frost",
      "lightning",
      "poison",
      "shadow",
    ]);
    for (const seg of lab.movementTrailSegments) {
      const candidate = seg.element as GroundTrailStyle | undefined;
      const style: GroundTrailStyle =
        candidate && validStyles.has(candidate) ? candidate : "fire";
      const fromSp = worldToScreen(seg.from, camera, width, height);
      const toSp = worldToScreen(seg.to, camera, width, height);
      const fade = Math.max(
        0,
        Math.min(1, seg.remainingSeconds / Math.max(0.05, seg.durationSeconds)),
      );
      const pulse = 0.86 + Math.sin(timeSeconds * 10 + seg.from.x * 1.7) * 0.14;
      const paintedSlot = resolvePaintedTrailSlot(style);
      const trailThickness = Math.max(30, seg.radius * 2.25 * ppu);
      if (
        paintedSlot &&
        drawPaintedTrailStrip(
          ctx,
          paintedSlot,
          fromSp,
          toSp,
          trailThickness,
          Math.min(1, fade * 0.95 * pulse),
        )
      ) {
        continue;
      }
      drawGroundTrailRibbon(
        ctx,
        [
          {
            durationSeconds: seg.durationSeconds,
            position: seg.from,
            radius: seg.radius,
            remainingSeconds: seg.remainingSeconds,
          },
          {
            durationSeconds: seg.durationSeconds,
            position: seg.to,
            radius: seg.radius,
            remainingSeconds: seg.remainingSeconds,
          },
        ],
        camera,
        width,
        height,
        { style, timeSeconds },
      );
    }
  }

  if (lab.dashClones && lab.dashClones.length > 0) {
    for (const clone of lab.dashClones) {
      const sp = worldToScreen(clone.position, camera, width, height);
      const ratio = Math.max(
        0,
        Math.min(
          1,
          clone.remainingSeconds / Math.max(0.1, clone.durationSeconds),
        ),
      );
      // Explosion radius telegraph
      ctx.globalAlpha = 0.26 + (1 - ratio) * 0.35;
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, clone.explodeRadius * ppu, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Translucent decoy silhouette
      ctx.globalAlpha = 0.72;
      ctx.fillStyle = "#bae6fd";
      ctx.strokeStyle = "#0284c7";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y - ppu * 0.32, ppu * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Countdown ring
      ctx.strokeStyle = "#0369a1";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(
        sp.x,
        sp.y - ppu * 0.32,
        ppu * 0.44,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * ratio,
      );
      ctx.stroke();
      if (!hideHud) {
        drawWorldLabel(
          ctx,
          sp.x,
          sp.y - ppu * 0.92,
          "CLONE",
          "#0c4a6e",
          "#bae6fd",
        );
      }
    }
  }

  // 1c. Active Phase / Transformation aura around player in study/live view
  const playerAnchor = gameplay.studyPosition ?? lab.previousPosition;
  if (
    playerAnchor &&
    (lab.movementForm.phaseRemainingSeconds > 0 ||
      (lab.movementForm.transformKind &&
        lab.movementForm.transformRemainingSeconds > 0))
  ) {
    const pSp = worldToScreen(playerAnchor, camera, width, height);
    const isPhase = lab.movementForm.phaseRemainingSeconds > 0;
    const formColor = isPhase
      ? "#818cf8"
      : lab.movementForm.transformKind === "burrow"
        ? "#a16207"
        : lab.movementForm.transformKind === "spirit"
          ? "#818cf8"
          : "#4338ca";
    const isBurrowForm =
      !isPhase && lab.movementForm.transformKind === "burrow";
    const drewBurrowForm =
      isBurrowForm &&
      drawPaintedRingDecal(
        ctx,
        pSp.x,
        pSp.y,
        ppu * 0.82,
        "safe-ring",
        0.72,
        0,
        0.86,
      );
    if (!drewBurrowForm) {
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = formColor;
      ctx.beginPath();
      ctx.arc(pSp.x, pSp.y - ppu * 0.25, ppu * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = formColor;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(pSp.x, pSp.y - ppu * 0.25, ppu * 0.78, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (!hideHud) {
      const formLabel = isPhase
        ? "PHASE"
        : (lab.movementForm.transformKind ?? "FORM").toUpperCase();
      drawWorldLabel(
        ctx,
        pSp.x,
        pSp.y - ppu * 1.15,
        formLabel,
        "#fffaf0",
        formColor,
      );
    }
  }

  // 2. Transient cues: Conduct lightning arcs, Ground Bounce, Aftershock, Reaction pops
  for (const cue of lab.visualCues) {
    const alpha = Math.max(
      0.12,
      Math.min(1, cue.remainingSeconds / Math.max(0.05, cue.durationSeconds)),
    );
    const originSp = worldToScreen(cue.origin, camera, width, height);

    if (cue.kind === "beam-charge" && cue.target) {
      drawBeamChargeTelegraph(
        ctx,
        cue.origin,
        cue.target,
        cue.radius ?? 0.35,
        cue.progress ?? 0.5,
        cue.color,
        camera,
        width,
        height,
        hideHud,
        cue.label,
      );
    } else if (cue.kind === "beam" && cue.target) {
      const end = worldToScreen(cue.target, camera, width, height);
      const beamPx = Math.max(4, (cue.radius ?? 0.14) * 2 * ppu);
      const boost = Math.max(0, Math.min(1, cue.progress ?? 0));
      const progressLife = Math.max(
        0,
        Math.min(
          1,
          1 - cue.remainingSeconds / Math.max(0.05, cue.durationSeconds),
        ),
      );
      drawAnimatedBeamEffect(
        ctx,
        originSp,
        end,
        beamPx,
        alpha,
        progressLife,
        boost,
        timeSeconds,
        cue.label,
        cue.color,
        ppu,
      );
    } else if (cue.kind === "conduct-arc" && cue.target) {
      const targetSp = worldToScreen(cue.target, camera, width, height);
      const midX = (originSp.x + targetSp.x) * 0.5;
      const midY = (originSp.y + targetSp.y) * 0.5;
      const dx = targetSp.x - originSp.x;
      const dy = targetSp.y - originSp.y;
      const perpX = -dy * 0.16;
      const perpY = dx * 0.16;

      ctx.globalAlpha = alpha;
      ctx.strokeStyle = "#263349";
      ctx.lineWidth = 5;
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(originSp.x, originSp.y - 8);
      ctx.lineTo(midX + perpX, midY + perpY - 8);
      ctx.lineTo(midX - perpX * 0.6, midY - perpY * 0.6 - 8);
      ctx.lineTo(targetSp.x, targetSp.y - 8);
      ctx.stroke();

      ctx.strokeStyle = cue.color;
      ctx.lineWidth = 2.8;
      ctx.stroke();
    } else if (cue.kind === "trail-segment" && cue.target) {
      const end = worldToScreen(cue.target, camera, width, height);
      const paintedSlot =
        resolvePaintedTrailSlot(cue.label) ??
        resolvePaintedTrailSlot(cue.color);
      const segPx = Math.max(4, (cue.radius ?? 0.22) * 2 * ppu);
      if (paintedSlot) {
        const paintedH = Math.max(30, Math.max(segPx * 1.5, ppu * 0.72));
        const drewTrail = drawPaintedTrailStrip(
          ctx,
          paintedSlot,
          originSp,
          end,
          paintedH,
          alpha * 0.95,
        );
        if (drewTrail) {
          let ringSlot: AbilityVfxSlot | null = null;
          if (paintedSlot === "frost-blink-trail") {
            ringSlot = "frost-nova-ring";
          } else if (paintedSlot === "fire-trail") {
            ringSlot = "ember-nova-ring";
          }
          const ringImg = ringSlot ? getAbilityVfxImage(ringSlot) : null;
          if (ringImg) {
            const departSize = ppu * (0.9 + (1 - alpha) * 0.45);
            ctx.save();
            ctx.globalAlpha = alpha * 0.78;
            ctx.drawImage(
              ringImg,
              originSp.x - departSize * 0.5,
              originSp.y - departSize * 0.42,
              departSize,
              departSize * 0.84,
            );
            const arriveSize = ppu * (0.75 + (1 - alpha) * 0.55);
            ctx.globalAlpha = alpha * 0.88;
            ctx.drawImage(
              ringImg,
              end.x - arriveSize * 0.5,
              end.y - arriveSize * 0.42,
              arriveSize,
              arriveSize * 0.84,
            );
            ctx.restore();
          }
          continue;
        }
      }
      ctx.lineCap = "round";
      ctx.globalAlpha = alpha * 0.35;
      ctx.strokeStyle = cue.color;
      ctx.lineWidth = segPx + 4;
      ctx.beginPath();
      ctx.moveTo(originSp.x, originSp.y);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();

      ctx.globalAlpha = alpha * 0.92;
      ctx.strokeStyle = cue.color;
      ctx.lineWidth = Math.max(2.5, segPx * 0.45);
      ctx.setLineDash([8, 5]);
      ctx.beginPath();
      ctx.moveTo(originSp.x, originSp.y);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Departure ghost ring & arrival flash dot
      ctx.globalAlpha = alpha * 0.65;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(originSp.x, originSp.y, ppu * 0.36, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = cue.color;
      ctx.globalAlpha = alpha * 0.9;
      ctx.beginPath();
      ctx.arc(end.x, end.y, ppu * 0.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (cue.kind === "airborne-shadow" && cue.target) {
      const end = worldToScreen(cue.target, camera, width, height);
      const midX = (originSp.x + end.x) * 0.5;
      const midY = (originSp.y + end.y) * 0.5 - ppu * 1.4;
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = cue.color;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(originSp.x, originSp.y);
      ctx.quadraticCurveTo(midX, midY, end.x, end.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Landing ring preview
      ctx.globalAlpha = alpha * 0.55;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(end.x, end.y, (cue.radius ?? 0.65) * ppu, 0, Math.PI * 2);
      ctx.stroke();
    } else if (
      cue.kind === "field-ring" ||
      cue.kind === "trail-segment" ||
      cue.kind === "ground-bounce-ring" ||
      cue.kind === "aftershock-ring" ||
      cue.kind === "reaction-pop"
    ) {
      const progress =
        1 - cue.remainingSeconds / Math.max(0.05, cue.durationSeconds);
      const rPx = (cue.radius ?? 1.5) * ppu * (0.45 + progress * 0.55);

      if (cue.kind === "aftershock-ring" || cue.kind === "ground-bounce-ring") {
        const lowerLabel = (cue.label ?? "").toLowerCase();
        const lowerColor = cue.color.toLowerCase();
        const isExplosion =
          lowerLabel.includes("explosion") ||
          lowerLabel.includes("boom") ||
          lowerLabel.includes("rebirth") ||
          lowerLabel.includes("sacrifice") ||
          lowerColor === "#f97316" ||
          lowerColor === "#ea580c" ||
          lowerColor === "#ef4444" ||
          lowerColor === "#dc2626";
        const isEarthOrBounce =
          cue.kind === "ground-bounce-ring" ||
          lowerLabel.includes("burrow") ||
          lowerColor === "#a16207";
        let burstImg: CanvasImageSource | null =
          getAbilityVfxImage("ink-nova-ring");
        if (isExplosion) {
          burstImg = getSharedEnemyVfxImage("explosion-burst");
        } else if (isEarthOrBounce) {
          burstImg = getSharedEnemyVfxImage("burrow-erupt-burst");
        }
        if (burstImg) {
          const easeOut = 1 - (1 - progress) ** 3;
          const burstSize = (cue.radius ?? 1.5) * ppu * (0.72 + easeOut * 1.48);
          ctx.save();
          ctx.translate(originSp.x, originSp.y);
          ctx.rotate(progress * 0.35);
          ctx.globalAlpha = Math.min(1, alpha * 1.05);
          ctx.drawImage(
            burstImg,
            -burstSize / 2,
            -burstSize * 0.44,
            burstSize,
            burstSize * 0.88,
          );
          ctx.restore();
          continue;
        }
      }

      if (cue.kind === "field-ring") {
        const isWarm =
          cue.color.toLowerCase() === "#f97316" ||
          cue.color.toLowerCase() === "#ef4444" ||
          cue.color.toLowerCase() === "#dc2626";
        if (
          drawPaintedRingDecal(
            ctx,
            originSp.x,
            originSp.y,
            rPx,
            isWarm ? "telegraph-ring" : "safe-ring",
            alpha * 0.72,
            progress * 0.45,
            0.84,
          )
        ) {
          continue;
        }
      }

      if (cue.kind === "aftershock-ring") {
        ctx.fillStyle = cue.color;
        ctx.globalAlpha = alpha * (0.28 * (1 - progress * 0.65));
        ctx.beginPath();
        ctx.arc(originSp.x, originSp.y, rPx, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = cue.color;
      if (cue.kind === "ground-bounce-ring") {
        ctx.lineWidth = 4;
      } else if (cue.kind === "aftershock-ring") {
        ctx.lineWidth = 5;
      } else {
        ctx.lineWidth = 3;
      }
      ctx.beginPath();
      ctx.arc(originSp.x, originSp.y, rPx, 0, Math.PI * 2);
      ctx.stroke();
      if (cue.kind === "aftershock-ring") {
        ctx.globalAlpha = alpha * 0.85;
        ctx.strokeStyle = "#f8fafc";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(originSp.x, originSp.y, rPx * 0.92, 0, Math.PI * 2);
        ctx.stroke();
        if (!hideHud && cue.label) {
          drawWorldLabel(
            ctx,
            originSp.x,
            originSp.y - rPx * 0.55,
            cue.label,
            "#263349",
            "#facc15",
          );
        }
      }
    }
  }

  ctx.restore();
}
