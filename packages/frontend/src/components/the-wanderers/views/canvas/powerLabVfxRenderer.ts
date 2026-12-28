import {
  type AbilityVfxSlot,
  getAbilityVfxImage,
} from "../../data/abilityVisualSet";
import {
  drawPaintedRingDecal,
  getSharedEnemyVfxImage,
} from "../../data/bossParticleSet";
import {
  getChargePlowVfxImage,
  getChargeWakeVfxImage,
} from "../../data/chargeVisualSet";
import {
  getEvolutionVfxImage,
  isEvolutionVfxSlot,
} from "../../data/evolutionSkillArt";
import { getSwiftWindVfxImage } from "../../data/swiftVisualSet";
import { getWeaponVisualImage } from "../../data/weaponVisualSet";
import type { GameplayState } from "../../logic/gameplayLoop";
import type { SpatialEntity } from "../../logic/spatialFields";
import {
  type GridPoint,
  type WorldCamera,
  worldToScreen,
} from "../../logic/wandererSimulation";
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
  "mycelium-burrow-trail": [0, 195, 512, 123],
  "quake-burrow-trail": [0, 174, 512, 167],
  "rootway-trail": [0, 180, 512, 153],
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

/**
 * Reveals a horizontal trail strip at its natural aspect ratio (repeating if
 * longer than one tile) clipped strictly between `fromSp` and `toSp` so the
 * stones never squash/stretch and both ends tuck cleanly under the crater and
 * Wanderer.
 * @param ctx - Canvas 2D rendering context
 * @param slot - Ability VFX trail slot
 * @param fromSp - Entry point in screen coordinates
 * @param toSp - Current Wanderer foot point in screen coordinates
 * @param thicknessPx - Drawn strip thickness in screen pixels
 * @param alpha - Draw opacity (`0..1`)
 * @returns `true` if the sprite was loaded and drawn
 */
function drawRevealedTrailStrip(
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
  const srcX = crop ? crop[0] : 0;
  const srcY = crop ? crop[1] : 0;
  const srcW = crop ? crop[2] : 512;
  const srcH = crop ? crop[3] : 512;
  const tileW = Math.max(8, thicknessPx * (srcW / srcH));
  const angle = Math.atan2(dy, dx);

  ctx.save();
  ctx.translate(fromSp.x, fromSp.y);
  ctx.rotate(angle);
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.rect(0, -thicknessPx * 0.5, len, thicknessPx);
  ctx.clip();
  for (let x = 0; x < len; x += tileW) {
    ctx.drawImage(
      img,
      srcX,
      srcY,
      srcW,
      srcH,
      x,
      -thicknessPx * 0.5,
      tileW,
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
    key === "comet dash" ||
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
  _label?: string,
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

  void hideHud;
  void _label;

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

  void hideHud;

  ctx.restore();
}

type PlayerStateBadgeGlyph =
  | "bat"
  | "burrow"
  | "death-ward"
  | "evasion"
  | "fortify"
  | "invuln"
  | "phase"
  | "reflect"
  | "spirit";

interface PlayerStateBadge {
  accentColor: string;
  bgColor: string;
  glyph: PlayerStateBadgeGlyph;
  maxDurationSeconds: number;
  remainingSeconds: number;
}

/**
 * Draws the bespoke Grove Archdruid Beast Shift aura wreath beneath the player,
 * combining the hand-drawn `evo-beast-shift` ring with gentle rotation, a soft
 * emerald-gold ground glow, and orbiting spore motes. Falls back cleanly to a
 * painted vine-and-spore wreath before the PNG finishes decoding.
 */
function drawBeastShiftAura(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  ppu: number,
  remainingSeconds: number,
  timeSeconds: number,
): void {
  const fade = Math.min(1, remainingSeconds / 0.25);
  const pulse = 1 + Math.sin(timeSeconds * 8.5) * 0.06;
  const radius = ppu * 1.48 * pulse;
  const img = getEvolutionVfxImage("evo-beast-shift");

  ctx.save();
  ctx.translate(centerX, centerY);

  // Soft emerald ground glow bed so the antlers and spores pop on any biome
  const glow = ctx.createRadialGradient(
    0,
    0,
    radius * 0.22,
    0,
    0,
    radius * 1.15,
  );
  glow.addColorStop(0, `rgba(190, 242, 100, ${0.18 * fade})`);
  glow.addColorStop(0.55, `rgba(132, 204, 22, ${0.34 * fade})`);
  glow.addColorStop(1, "rgba(77, 124, 15, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.ellipse(0, 0, radius * 1.15, radius * 0.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Hand-drawn circular wreath squashed into ground perspective
  ctx.save();
  ctx.scale(1, 0.72);
  ctx.rotate(timeSeconds * 1.15);
  if (img) {
    ctx.globalAlpha = 0.96 * fade;
    ctx.drawImage(img, -radius, -radius, radius * 2, radius * 2);
  } else {
    ctx.globalAlpha = 0.9 * fade;
    ctx.strokeStyle = "#4d7c0f";
    ctx.lineWidth = Math.max(4, ppu * 0.14);
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.78, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "#bef264";
    ctx.lineWidth = Math.max(2, ppu * 0.06);
    ctx.setLineDash([10, 7]);
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.72, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();

  // Orbiting emerald-lime and warm gold lantern spore motes
  for (let i = 0; i < 6; i++) {
    const angle = timeSeconds * 3.1 + (i * Math.PI * 2) / 6;
    const ox = Math.cos(angle) * radius * 0.86;
    const oy =
      Math.sin(angle) * radius * 0.56 -
      Math.abs(Math.sin(angle * 2)) * ppu * 0.1;
    ctx.globalAlpha = (0.7 + 0.3 * Math.sin(timeSeconds * 10 + i)) * fade;
    ctx.fillStyle = i % 2 === 0 ? "#bef264" : "#fef08a";
    ctx.beginPath();
    ctx.arc(
      ox,
      oy,
      Math.max(2.2, ppu * (i % 2 === 0 ? 0.075 : 0.055)),
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Draws the Grove Archdruid's transformed **Beast Shift** wolf-stag sprite in
 * place of the standing hero, complete with snappy morph-in overshoot, gliding
 * sprint tilt + spore streaks, and a snappy morph-out burst back into the hero.
 * Falls back cleanly to a painted silhouette until `evo-beast-form.png` loads.
 * @param ctx - Canvas 2D context
 * @param position - Live player world position
 * @param facing - Horizontal facing sign (`-1` left, `1` right)
 * @param velocity - Current player movement velocity for lean & trail direction
 * @param form - Active `MovementFormState` carrying remaining/total duration
 * @param camera - Active world camera
 * @param width - Canvas CSS width
 * @param height - Canvas CSS height
 * @param timeSeconds - Animation clock in seconds
 */
export function drawBeastShiftForm(
  ctx: CanvasRenderingContext2D,
  position: GridPoint,
  facing: -1 | 1,
  velocity: GridPoint,
  form: {
    transformDurationSeconds?: number;
    transformRemainingSeconds: number;
  },
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const sp = worldToScreen(position, camera, width, height);
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const total = Math.max(0.4, form.transformDurationSeconds ?? 1.5);
  const remaining = Math.max(0, form.transformRemainingSeconds);
  const elapsed = Math.max(0, total - remaining);
  const morphInDur = 0.16;
  const morphOutDur = 0.18;

  // Snappy spring-in / squash-out scale curves
  let scaleX = 1;
  let scaleY = 1;
  let flashAlpha = 0;
  let flashProgress = 0;
  if (elapsed < morphInDur) {
    const t = Math.min(1, elapsed / morphInDur);
    // Overshoot pop from narrow/tall -> wide leaping beast
    const ease = 1 - (1 - t) ** 3;
    const pop = Math.sin(t * Math.PI) * 0.28;
    scaleX = 0.55 + ease * 0.45 + pop;
    scaleY = 1.28 - ease * 0.28 - pop * 0.35;
    flashAlpha = (1 - t) * 0.92;
    flashProgress = t;
  } else if (remaining < morphOutDur) {
    const t = Math.min(1, 1 - remaining / morphOutDur);
    // Snappy squash-back pop into Archdruid
    const pop = Math.sin(t * Math.PI) * 0.24;
    scaleX = 1 - t * 0.42 + pop * 0.3;
    scaleY = 1 + t * 0.28 - pop * 0.25;
    flashAlpha = t * 0.95;
    flashProgress = t;
  }

  const speed = Math.hypot(velocity.x, velocity.y);
  const moveTilt = Math.max(
    -0.14,
    Math.min(0.14, (velocity.y / Math.max(1, speed || 1)) * 0.12),
  );
  const slideBob = Math.sin(timeSeconds * 16) * (speed > 0.3 ? 3.5 : 1.5);
  const beastHeight = Math.max(66, Math.min(132, ppu * 1.65));
  const img = getEvolutionVfxImage("evo-beast-form");
  const imgW =
    img && "naturalWidth" in img && (img as HTMLImageElement).naturalWidth > 0
      ? (img as HTMLImageElement).naturalWidth
      : 512;
  const imgH =
    img && "naturalHeight" in img && (img as HTMLImageElement).naturalHeight > 0
      ? (img as HTMLImageElement).naturalHeight
      : 288;
  const beastWidth = beastHeight * (imgW / imgH);

  // Ground contact shadow
  ctx.save();
  ctx.fillStyle = "rgba(26, 46, 5, 0.28)";
  ctx.beginPath();
  ctx.ellipse(
    sp.x,
    sp.y + 4,
    beastWidth * 0.36 * scaleX,
    beastHeight * 0.14,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.restore();

  // Streaming emerald-gold spore wisps behind the sliding beast
  const trailDirX = speed > 0.25 ? -velocity.x / speed : -facing;
  const trailDirY = speed > 0.25 ? -velocity.y / speed : 0;
  ctx.save();
  for (let i = 0; i < 6; i++) {
    const phase = (timeSeconds * 4.2 + i / 6) % 1;
    const dist = phase * beastWidth * 0.65;
    const spreadY = Math.sin(i * 2.4 + timeSeconds * 8) * ppu * 0.28;
    const wx = sp.x + trailDirX * dist;
    const wy = sp.y - beastHeight * 0.38 + trailDirY * dist + spreadY;
    ctx.globalAlpha = (1 - phase) * 0.85;
    ctx.fillStyle = i % 2 === 0 ? "#bef264" : "#fef08a";
    ctx.beginPath();
    ctx.arc(wx, wy, Math.max(2, ppu * (1 - phase) * 0.13), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Transformed Beast sprite (or procedural silhouette fallback)
  ctx.save();
  ctx.translate(sp.x, sp.y - 4 + slideBob);
  ctx.rotate(moveTilt * facing);
  ctx.scale(facing * scaleX, scaleY);
  if (img) {
    ctx.drawImage(
      img,
      -beastWidth * 0.5,
      -beastHeight * 0.88,
      beastWidth,
      beastHeight,
    );
  } else {
    ctx.fillStyle = "#ecfccb";
    ctx.strokeStyle = "#365314";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(
      0,
      -beastHeight * 0.36,
      beastWidth * 0.28,
      beastHeight * 0.22,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#4d7c0f";
    ctx.beginPath();
    ctx.arc(
      beastWidth * 0.18,
      -beastHeight * 0.48,
      beastHeight * 0.18,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // Snappy emerald-gold morph flash ring & burst on entry / exit
  if (flashAlpha > 0.02) {
    const burstR = ppu * (0.65 + flashProgress * 1.15);
    ctx.save();
    ctx.translate(sp.x, sp.y - ppu * 0.42);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, burstR);
    glow.addColorStop(0, `rgba(254, 249, 195, ${flashAlpha * 0.85})`);
    glow.addColorStop(0.5, `rgba(163, 230, 53, ${flashAlpha * 0.55})`);
    glow.addColorStop(1, "rgba(77, 124, 15, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, burstR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(217, 249, 157, ${flashAlpha})`;
    ctx.lineWidth = Math.max(2, ppu * 0.09 * (1 - flashProgress * 0.5));
    ctx.beginPath();
    ctx.arc(0, 0, burstR * 0.82, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Draws the Cinder Witchking's transformed **Wisp Walk** spectral bluefire-and-soot
 * wisp form in place of the standing hero, featuring:
 * - snappy morph-in flash ring before surging forward
 * - stretched comet silhouette with black smoke + cyan-blue fire streaks during the dash
 * - lingering hovering wisp with soft cyan aura while phasing through enemies
 * - snappy morph-out flash back into the Cinder Witchking
 * Falls back cleanly to a painted silhouette until `evo-wisp-king-form.png` loads.
 * @param ctx - Canvas 2D context
 * @param position - Live player world position
 * @param facing - Horizontal facing sign (`-1` left, `1` right)
 * @param velocity - Current player movement velocity for lean & trail direction
 * @param form - Active `MovementFormState` carrying duration and optional dash surge state
 * @param camera - Active world camera
 * @param width - Canvas CSS width
 * @param height - Canvas CSS height
 * @param timeSeconds - Animation clock in seconds
 */
export function drawWispWalkForm(
  ctx: CanvasRenderingContext2D,
  position: GridPoint,
  facing: -1 | 1,
  velocity: GridPoint,
  form: {
    transformDash?: {
      delayRemainingSeconds: number;
      durationSeconds: number;
      elapsedSeconds: number;
      from: GridPoint;
      to: GridPoint;
    };
    transformDurationSeconds?: number;
    transformRemainingSeconds: number;
  },
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const sp = worldToScreen(position, camera, width, height);
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const total = Math.max(0.4, form.transformDurationSeconds ?? 2.2);
  const remaining = Math.max(0, form.transformRemainingSeconds);
  const elapsed = Math.max(0, total - remaining);
  const morphInDur = 0.14;
  const morphOutDur = 0.2;
  const isSurging = Boolean(
    form.transformDash &&
      form.transformDash.delayRemainingSeconds <= 0 &&
      form.transformDash.elapsedSeconds < form.transformDash.durationSeconds,
  );
  const dashDirX = form.transformDash
    ? form.transformDash.to.x - form.transformDash.from.x
    : 0;
  const dashDirY = form.transformDash
    ? form.transformDash.to.y - form.transformDash.from.y
    : 0;
  const effectiveFacing: -1 | 1 =
    isSurging && Math.abs(dashDirX) > 0.05 ? (dashDirX >= 0 ? 1 : -1) : facing;

  // Snappy morph-in / surge stretch / morph-out curves
  let scaleX = isSurging ? 1.18 : 1;
  let scaleY = isSurging ? 0.92 : 1;
  let flashAlpha = 0;
  let flashProgress = 0;
  if (elapsed < morphInDur) {
    const t = Math.min(1, elapsed / morphInDur);
    const ease = 1 - (1 - t) ** 3;
    const pop = Math.sin(t * Math.PI) * 0.28;
    scaleX = 0.45 + ease * 0.55 + pop;
    scaleY = 1.32 - ease * 0.32 - pop * 0.28;
    flashAlpha = (1 - t) * 0.95;
    flashProgress = t;
  } else if (remaining < morphOutDur) {
    const t = Math.min(1, 1 - remaining / morphOutDur);
    const pop = Math.sin(t * Math.PI) * 0.24;
    scaleX = 1 - t * 0.45 + pop * 0.3;
    scaleY = 1 + t * 0.26 - pop * 0.22;
    flashAlpha = t * 0.95;
    flashProgress = t;
  }

  const speed = Math.hypot(velocity.x, velocity.y);
  const tiltY = isSurging ? dashDirY : velocity.y;
  const tiltDenom = isSurging
    ? Math.max(0.01, Math.hypot(dashDirX, dashDirY))
    : Math.max(1, speed || 1);
  const moveTilt = Math.max(-0.22, Math.min(0.22, (tiltY / tiltDenom) * 0.18));
  const hoverBob = Math.sin(timeSeconds * (isSurging ? 18 : 7.5)) * 4.5 - 10;

  // Generous imposing size for the Cinder Witchking Wisp
  const wispHeight = Math.max(84, Math.min(168, ppu * 2.1));
  const img = getEvolutionVfxImage("evo-wisp-king-form");
  const imgW =
    img && "naturalWidth" in img && (img as HTMLImageElement).naturalWidth > 0
      ? (img as HTMLImageElement).naturalWidth
      : 512;
  const imgH =
    img && "naturalHeight" in img && (img as HTMLImageElement).naturalHeight > 0
      ? (img as HTMLImageElement).naturalHeight
      : 288;
  const wispWidth = wispHeight * (imgW / imgH);

  // Ethereal cyan-charcoal ground aura beneath the hovering wisp
  ctx.save();
  const auraRx = wispWidth * 0.4 * (0.94 + Math.sin(timeSeconds * 8) * 0.06);
  const auraRy = wispHeight * 0.18;
  const groundAura = ctx.createRadialGradient(
    sp.x,
    sp.y + 4,
    auraRx * 0.1,
    sp.x,
    sp.y + 4,
    auraRx,
  );
  groundAura.addColorStop(0, "rgba(125, 211, 252, 0.45)");
  groundAura.addColorStop(0.5, "rgba(14, 165, 233, 0.25)");
  groundAura.addColorStop(1, "rgba(15, 23, 42, 0)");
  ctx.fillStyle = groundAura;
  ctx.beginPath();
  ctx.ellipse(sp.x, sp.y + 4, auraRx, auraRy, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Streaming black soot & electric bluefire motes behind the wisp
  const rawTrailX = isSurging
    ? -dashDirX
    : speed > 0.25
      ? -velocity.x
      : -effectiveFacing;
  const rawTrailY = isSurging ? -dashDirY : speed > 0.25 ? -velocity.y : 0;
  const trailLen = Math.hypot(rawTrailX, rawTrailY) || 1;
  const trailDirX = rawTrailX / trailLen;
  const trailDirY = rawTrailY / trailLen;
  const moteCount = isSurging ? 12 : 7;
  ctx.save();
  for (let i = 0; i < moteCount; i += 1) {
    const phase = (timeSeconds * (isSurging ? 6.5 : 3.8) + i / moteCount) % 1;
    const dist = phase * wispWidth * (isSurging ? 0.85 : 0.55);
    const spreadY = Math.sin(i * 2.1 + timeSeconds * 9) * ppu * 0.34;
    const mx = sp.x + trailDirX * dist;
    const my =
      sp.y - wispHeight * 0.36 + trailDirY * dist + spreadY + hoverBob * 0.4;
    ctx.globalAlpha = (1 - phase) * (isSurging ? 0.9 : 0.72);
    ctx.fillStyle =
      i % 3 === 0 ? "#0f172a" : i % 3 === 1 ? "#38bdf8" : "#e0f2fe";
    ctx.beginPath();
    ctx.arc(mx, my, Math.max(2.5, ppu * (1 - phase) * 0.16), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Wisp King sprite (or procedural black-and-bluefire fallback while loading)
  ctx.save();
  ctx.translate(sp.x, sp.y - 4 + hoverBob);
  ctx.rotate(moveTilt * effectiveFacing);
  ctx.scale(effectiveFacing * scaleX, scaleY);
  if (img) {
    ctx.drawImage(
      img,
      -wispWidth * 0.46,
      -wispHeight * 0.78,
      wispWidth,
      wispHeight,
    );
  } else {
    ctx.fillStyle = "#0f172a";
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse(
      0,
      -wispHeight * 0.3,
      wispWidth * 0.32,
      wispHeight * 0.28,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#bae6fd";
    ctx.beginPath();
    ctx.arc(
      wispWidth * 0.12,
      -wispHeight * 0.34,
      wispHeight * 0.06,
      0,
      Math.PI * 2,
    );
    ctx.arc(
      wispWidth * 0.22,
      -wispHeight * 0.34,
      wispHeight * 0.055,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.restore();

  // Snappy obsidian-and-cyan morph flash ring on entry / exit
  if (flashAlpha > 0.02) {
    const burstR = ppu * (0.78 + flashProgress * 1.45);
    ctx.save();
    ctx.translate(sp.x, sp.y - ppu * 0.45);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, burstR);
    glow.addColorStop(0, `rgba(224, 242, 254, ${flashAlpha * 0.85})`);
    glow.addColorStop(0.45, `rgba(56, 189, 248, ${flashAlpha * 0.65})`);
    glow.addColorStop(0.8, `rgba(15, 23, 42, ${flashAlpha * 0.35})`);
    glow.addColorStop(1, "rgba(15, 23, 42, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, burstR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(125, 211, 252, ${flashAlpha})`;
    ctx.lineWidth = Math.max(2.5, ppu * 0.11 * (1 - flashProgress * 0.5));
    ctx.beginPath();
    ctx.arc(0, 0, burstR * 0.84, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Draws a centered vector glyph inside an overhead player state icon badge.
 */
function drawPlayerStateGlyph(
  ctx: CanvasRenderingContext2D,
  glyph: PlayerStateBadgeGlyph,
  color: string,
  size: number,
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(1.5, size * 0.28);

  if (glyph === "phase") {
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.95);
    ctx.lineTo(size * 0.85, 0);
    ctx.lineTo(0, size * 0.95);
    ctx.lineTo(-size * 0.85, 0);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.26, 0, Math.PI * 2);
    ctx.fill();
  } else if (glyph === "bat") {
    ctx.beginPath();
    ctx.moveTo(0, size * 0.25);
    ctx.quadraticCurveTo(-size * 0.5, -size * 0.75, -size * 1.05, -size * 0.15);
    ctx.quadraticCurveTo(-size * 0.55, size * 0.15, -size * 0.25, size * 0.45);
    ctx.lineTo(0, size * 0.2);
    ctx.lineTo(size * 0.25, size * 0.45);
    ctx.quadraticCurveTo(size * 0.55, size * 0.15, size * 1.05, -size * 0.15);
    ctx.quadraticCurveTo(size * 0.5, -size * 0.75, 0, size * 0.25);
    ctx.closePath();
    ctx.fill();
  } else if (glyph === "spirit") {
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.95);
    ctx.quadraticCurveTo(size * 0.8, -size * 0.25, size * 0.55, size * 0.65);
    ctx.quadraticCurveTo(size * 0.2, size * 0.35, 0, size * 0.8);
    ctx.quadraticCurveTo(-size * 0.2, size * 0.35, -size * 0.55, size * 0.65);
    ctx.quadraticCurveTo(-size * 0.8, -size * 0.25, 0, -size * 0.95);
    ctx.closePath();
    ctx.fill();
  } else if (glyph === "burrow") {
    ctx.beginPath();
    ctx.arc(0, size * 0.45, size * 0.82, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-size * 0.45, -size * 0.55);
    ctx.lineTo(0, -size * 0.15);
    ctx.lineTo(size * 0.45, -size * 0.55);
    ctx.stroke();
  } else if (glyph === "fortify" || glyph === "reflect") {
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.9);
    ctx.lineTo(size * 0.78, -size * 0.5);
    ctx.lineTo(size * 0.6, size * 0.35);
    ctx.lineTo(0, size * 0.9);
    ctx.lineTo(-size * 0.6, size * 0.35);
    ctx.lineTo(-size * 0.78, -size * 0.5);
    ctx.closePath();
    if (glyph === "fortify") ctx.fill();
    else ctx.stroke();
  } else if (glyph === "invuln" || glyph === "death-ward") {
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4 - Math.PI / 2;
      const r = i % 2 === 0 ? size * 0.95 : size * 0.38;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(-size * 0.85, size * 0.15);
    ctx.quadraticCurveTo(0, -size * 0.65, size * 0.85, -size * 0.15);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-size * 0.65, size * 0.55);
    ctx.quadraticCurveTo(size * 0.05, size * 0.05, size * 0.65, size * 0.35);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Draws compact Hades-style circular status icon badges with radial duration
 * sweeps above the player for non-obvious active forms and buffs.
 */
function drawOverheadPlayerStateBadges(
  ctx: CanvasRenderingContext2D,
  badges: readonly PlayerStateBadge[],
  centerX: number,
  rowY: number,
  radius = 10.5,
): void {
  if (badges.length === 0) return;
  const visible = badges.slice(0, 5);
  const spacing = radius * 2 + 6;
  const startX = centerX - ((visible.length - 1) * spacing) / 2;

  for (let i = 0; i < visible.length; i += 1) {
    const badge = visible[i];
    if (!badge) continue;
    const cx = startX + i * spacing;
    const ratio = Math.max(
      0,
      Math.min(
        1,
        badge.remainingSeconds / Math.max(0.1, badge.maxDurationSeconds),
      ),
    );
    ctx.save();
    ctx.fillStyle = badge.bgColor;
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, rowY, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (ratio > 0) {
      ctx.strokeStyle = badge.accentColor;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(
        cx,
        rowY,
        radius - 1.5,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * ratio,
      );
      ctx.stroke();
    }

    ctx.translate(cx, rowY);
    drawPlayerStateGlyph(ctx, badge.glyph, badge.accentColor, radius * 0.56);
    ctx.restore();
  }
}

/**
 * Draws the flaming charge VFX for fire-themed `bull-rush` effects (e.g. Warlord Stampede):
 * blazing path wake ribbon, swirling flame aura ring, fireball plow nose, and ember streaks.
 * @param ctx - Canvas 2D context
 * @param fx - Active `bull-rush` effect metadata
 * @param sp - Screen position of the charging hero
 * @param angle - Current heading angle in screen radians
 * @param ppu - Pixels per world unit (zoomed)
 * @param camera - World camera transform
 * @param width - Canvas CSS width
 * @param height - Canvas CSS height
 */
function drawFlameBullRushVfx(
  ctx: CanvasRenderingContext2D,
  fx: {
    elapsedSeconds: number;
    from: GridPoint;
    pathPoints?: GridPoint[];
    position: GridPoint;
    radius: number;
    speedRatio?: number;
  },
  sp: GridPoint,
  angle: number,
  ppu: number,
  camera: WorldCamera,
  width: number,
  height: number,
): void {
  const speedRatio = Math.max(0, Math.min(1, fx.speedRatio ?? 0.35));
  const wakePts =
    fx.pathPoints && fx.pathPoints.length >= 2
      ? fx.pathPoints
      : [fx.from, fx.position];

  // 1. Continuous blazing fire trail along the curved charge wake
  const trailWidthPx = ppu * (0.95 + speedRatio * 0.45);
  for (let i = 1; i < wakePts.length; i += 1) {
    const prev = wakePts[i - 1];
    const curr = wakePts[i];
    if (!prev || !curr) continue;
    const fromSeg = worldToScreen(prev, camera, width, height);
    const toSeg = worldToScreen(curr, camera, width, height);
    const fade = 0.25 + (i / wakePts.length) * 0.72;
    const drewTrail = drawPaintedTrailStrip(
      ctx,
      "fire-trail",
      fromSeg,
      toSeg,
      trailWidthPx * (0.7 + (i / wakePts.length) * 0.35),
      fade,
    );
    if (!drewTrail) {
      ctx.save();
      ctx.globalAlpha = fade * 0.65;
      ctx.strokeStyle = i % 2 === 0 ? "#f97316" : "#fbbf24";
      ctx.lineWidth = trailWidthPx * 0.42;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(fromSeg.x, fromSeg.y);
      ctx.lineTo(toSeg.x, toSeg.y);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 2. Pulsing fiery aura ring swirling around the hero
  const auraImg = getEvolutionVfxImage("evo-flame-aura");
  if (auraImg) {
    const pulse = 1 + Math.sin(fx.elapsedSeconds * 26) * 0.07;
    const auraW = ppu * (1.9 + speedRatio * 0.7) * pulse;
    const auraH = auraW * 0.64;
    ctx.save();
    ctx.translate(sp.x, sp.y - ppu * 0.14);
    ctx.globalAlpha = 0.78 + speedRatio * 0.22;
    ctx.drawImage(auraImg, -auraW * 0.5, -auraH * 0.5, auraW, auraH);
    ctx.restore();
  }

  // 3. Roaring fireball bow wave ahead of the charging hero
  const cinderImg = getEvolutionVfxImage("evo-cinder");
  const forwardOffsetPx = ppu * (0.34 + speedRatio * 0.2);
  const noseX = sp.x + Math.cos(angle) * forwardOffsetPx;
  const noseY = sp.y - ppu * 0.26 + Math.sin(angle) * forwardOffsetPx;
  if (cinderImg) {
    const flicker = 1 + Math.sin(fx.elapsedSeconds * 34) * 0.08;
    const size = fx.radius * ppu * (1.55 + speedRatio * 0.45) * flicker;
    ctx.save();
    ctx.translate(noseX, noseY);
    // `evo-cinder` flames rise upward; rotate so the fiery tail trails behind `angle`
    ctx.rotate(angle - Math.PI * 0.5);
    ctx.globalAlpha = 0.92;
    ctx.drawImage(cinderImg, -size * 0.5, -size * 0.56, size, size);
    ctx.restore();
  } else {
    ctx.save();
    ctx.translate(noseX, noseY);
    ctx.rotate(angle);
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = "#f97316";
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, 0, fx.radius * ppu * 0.8, -Math.PI * 0.46, Math.PI * 0.46);
    ctx.stroke();
    ctx.restore();
  }

  // 4. Fiery ember streaks peeling off behind
  const streakCount = speedRatio > 0.65 ? 7 : 5;
  ctx.save();
  ctx.translate(sp.x, sp.y - ppu * 0.28);
  ctx.rotate(angle);
  ctx.lineCap = "round";
  for (let i = 0; i < streakCount; i += 1) {
    const phase = (fx.elapsedSeconds * 16 + i * 0.29) % 1;
    const lateral = (i % 2 === 0 ? 1 : -1) * (0.2 + i * 0.1) * ppu;
    const headX = -phase * ppu * (0.85 + speedRatio * 0.95);
    const len = ppu * (0.42 + speedRatio * 0.55);
    ctx.globalAlpha = (1 - phase) * (0.58 + speedRatio * 0.36);
    let streakColor = "#dc2626";
    if (i % 3 === 0) streakColor = "#fef08a";
    else if (i % 3 === 1) streakColor = "#fb923c";
    ctx.strokeStyle = streakColor;
    ctx.lineWidth = i % 3 === 0 ? 2.4 : 3.4;
    ctx.beginPath();
    ctx.moveTo(headX, lateral);
    ctx.lineTo(headX - len, lateral);
    ctx.stroke();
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
 * @param hideHud - Whether HUD overlays should be hidden
 * @param layer - Optional draw layer filter (`"ground"` renders quake burrow & Beast Shift aura beneath actors, `"overhead"` renders everything else, `"all"` default)
 * @param playerPosition - Optional live player world position so ground auras track frame-0 with zero lag
 */
export function drawPowerLabVisualCues(
  ctx: CanvasRenderingContext2D,
  gameplay: GameplayState,
  camera: WorldCamera,
  width: number,
  height: number,
  hideHud = false,
  layer: "all" | "ground" | "overhead" = "all",
  playerPosition?: GridPoint,
): void {
  const lab = gameplay.powerLab;
  if (!lab) return;
  const ppu = camera.pixelsPerUnit * camera.zoom;

  ctx.save();

  const timeSeconds = lab.elapsedSeconds;

  // Grove Archdruid Beast Shift aura renders on the ground plane beneath actors
  const beastShiftAnchor =
    gameplay.studyPosition ?? playerPosition ?? lab.previousPosition;
  const isBeastShiftActive = Boolean(
    beastShiftAnchor &&
      lab.movementForm.transformKind &&
      lab.movementForm.transformRemainingSeconds > 0 &&
      lab.movementForm.transformVisualTheme === "beast-shift",
  );
  if (
    isBeastShiftActive &&
    beastShiftAnchor &&
    (layer === "ground" || layer === "all")
  ) {
    const bSp = worldToScreen(beastShiftAnchor, camera, width, height);
    drawBeastShiftAura(
      ctx,
      bSp.x,
      bSp.y,
      ppu,
      lab.movementForm.transformRemainingSeconds,
      timeSeconds,
    );
  }

  if (layer !== "ground") {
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
        const visible = rt.extendedStatuses.slice(0, 4);
        const pipR = 4.5;
        const gap = 12;
        const startX = sp.x - ((visible.length - 1) * gap) / 2;
        const pipY = sp.y - ppu * 0.92;
        for (let i = 0; i < visible.length; i += 1) {
          ctx.save();
          ctx.fillStyle = "#38bdf8";
          ctx.strokeStyle = "#1e293b";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(startX + i * gap, pipY, pipR, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }
    }
  }

  // 1b. Persistent movement runtime entities: Underground Burrow mound, Dash Trail corridors & Dash Clones
  if (lab.activeBurrow?.active) {
    const burrow = lab.activeBurrow;
    const isWorldtreeBurrow = burrow.visualTheme === "worldtree";
    const isMyceliumBurrow = burrow.visualTheme === "mycelium";
    const isQuakeBurrow =
      burrow.visualTheme === "quake" || burrow.visualTheme === "obelisk";
    const drawThisBurrow =
      (layer === "ground" && isQuakeBurrow) ||
      (layer === "overhead" && !isQuakeBurrow) ||
      layer === "all";
    if (!drawThisBurrow) {
      if (layer === "ground") {
        ctx.restore();
        return;
      }
    } else {
      const fromSp = worldToScreen(burrow.from, camera, width, height);
      const curSp = worldToScreen(burrow.position, camera, width, height);
      const toSp = worldToScreen(burrow.to, camera, width, height);
      const tunnelDx = curSp.x - fromSp.x;
      const tunnelDy = curSp.y - fromSp.y;
      const tunnelLen = Math.hypot(tunnelDx, tunnelDy);

      const quakeCraterImg = isQuakeBurrow
        ? getEvolutionVfxImage("evo-quake-crater")
        : null;
      const quakeWaveImg = isQuakeBurrow
        ? getEvolutionVfxImage("evo-quake-wave")
        : null;
      const myceliumCourtImg = isMyceliumBurrow
        ? getEvolutionVfxImage("evo-mycelium-court")
        : null;
      let craterImg = getSharedEnemyVfxImage("burrow-mound");
      if (isWorldtreeBurrow) {
        craterImg =
          getAbilityVfxImage("rootway-bloom") ??
          getSharedEnemyVfxImage("burrow-mound");
      } else if (isMyceliumBurrow && myceliumCourtImg) {
        craterImg = myceliumCourtImg;
      } else if (quakeCraterImg) {
        craterImg = quakeCraterImg;
      }
      const rootwayRidgeImg = isWorldtreeBurrow
        ? getAbilityVfxImage("rootway-ridge")
        : null;
      const myceliumRidgeImg = isMyceliumBurrow
        ? getAbilityVfxImage("mycelium-burrow-ridge")
        : null;
      const baseBurrowRidgeImg = getAbilityVfxImage("burrow-ridge");
      const ridgeImg =
        myceliumRidgeImg ?? rootwayRidgeImg ?? baseBurrowRidgeImg ?? craterImg;
      let trailSlot: AbilityVfxSlot = "burrow-trail";
      if (isWorldtreeBurrow) trailSlot = "rootway-trail";
      else if (isMyceliumBurrow) trailSlot = "mycelium-burrow-trail";
      else if (isQuakeBurrow) trailSlot = "quake-burrow-trail";

      // Hand-painted furrow / rootway / mycelium highway / quake fault trail from dive point to moving crest
      let trailH = Math.max(
        isWorldtreeBurrow ? 32 : 24,
        burrow.passRadius * (isWorldtreeBurrow ? 1.85 : 1.45) * ppu,
      );
      if (isQuakeBurrow) {
        trailH = Math.max(22, burrow.passRadius * 0.9 * ppu);
      } else if (isMyceliumBurrow) {
        trailH = Math.max(30, burrow.passRadius * 1.15 * ppu);
      }
      const drewTrail =
        isQuakeBurrow || isMyceliumBurrow
          ? drawRevealedTrailStrip(ctx, trailSlot, fromSp, curSp, trailH, 0.96)
          : drawPaintedTrailStrip(ctx, trailSlot, fromSp, curSp, trailH, 0.96);
      if (!drewTrail && tunnelLen > 2) {
        ctx.lineCap = "round";
        ctx.globalAlpha = 0.48;
        if (isMyceliumBurrow) ctx.strokeStyle = "#581c87";
        else ctx.strokeStyle = isWorldtreeBurrow ? "#15803d" : "#854d0e";
        ctx.lineWidth = Math.max(10, burrow.passRadius * 1.15 * ppu);
        ctx.beginPath();
        ctx.moveTo(fromSp.x, fromSp.y);
        ctx.lineTo(curSp.x, curSp.y);
        ctx.stroke();

        ctx.globalAlpha = 0.88;
        if (isMyceliumBurrow) ctx.strokeStyle = "#fde047";
        else ctx.strokeStyle = isWorldtreeBurrow ? "#4ade80" : "#ca8a04";
        ctx.lineWidth = isMyceliumBurrow ? 4 : 3;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.moveTo(fromSp.x, fromSp.y);
        ctx.lineTo(curSp.x, curSp.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Branching mycelium offshoots render once via `mycelium-offshoot-*` on the
      // ground layer using the hand-painted `mycelium-offshoot-branch` sprite (no double-draw).

      // Entry crater mound (or blooming vine wreath / royal mycelium court / shattered amber bedrock crater)
      if (craterImg) {
        let entryScale = 1.35;
        let entryAspect = 0.64;
        let entryAlpha = 0.72;
        let entryAnchorY = 0.62;
        if (isWorldtreeBurrow) {
          entryScale = 1.65;
          entryAspect = 0.82;
          entryAlpha = 0.84;
          entryAnchorY = 0.5;
        } else if (isMyceliumBurrow && myceliumCourtImg) {
          entryScale = 1.9;
          entryAspect = 0.82;
          entryAlpha = 0.88;
          entryAnchorY = 0.5;
        } else if (isQuakeBurrow && quakeCraterImg) {
          entryScale = 1.95;
          entryAspect = 0.78;
          entryAlpha = 0.9;
          entryAnchorY = 0.52;
        }
        const entryW = ppu * entryScale;
        const entryH = entryW * entryAspect;
        ctx.save();
        ctx.globalAlpha = entryAlpha;
        ctx.drawImage(
          craterImg,
          fromSp.x - entryW * 0.5,
          fromSp.y - entryH * entryAnchorY,
          entryW,
          entryH,
        );
        ctx.restore();
      }

      // Hand-painted target eruption preview ring
      const eruptR = burrow.eruptRadius * ppu;
      if (isMyceliumBurrow && myceliumCourtImg) {
        const myceliumWaveImg = getEvolutionVfxImage("evo-mycelium-wave");
        const pulse = 0.94 + Math.sin(burrow.elapsedSeconds * 11) * 0.06;
        const courtW = eruptR * 2.05 * pulse;
        const courtH = courtW * 0.78;
        ctx.save();
        ctx.globalAlpha = 0.48;
        ctx.translate(toSp.x, toSp.y);
        ctx.rotate(burrow.elapsedSeconds * 0.35);
        ctx.drawImage(
          myceliumCourtImg,
          -courtW * 0.5,
          -courtH * 0.5,
          courtW,
          courtH,
        );
        ctx.restore();
        if (myceliumWaveImg) {
          const waveSize = eruptR * 2.25 * pulse;
          ctx.save();
          ctx.globalAlpha = 0.72;
          ctx.translate(toSp.x, toSp.y);
          ctx.scale(1, 0.78);
          ctx.rotate(-burrow.elapsedSeconds * 0.65);
          ctx.drawImage(
            myceliumWaveImg,
            -waveSize * 0.5,
            -waveSize * 0.5,
            waveSize,
            waveSize,
          );
          ctx.restore();
        }
      } else if (isQuakeBurrow && quakeWaveImg) {
        const pulse = 0.92 + Math.sin(burrow.elapsedSeconds * 10) * 0.06;
        const ringSize = eruptR * 2.15 * pulse;
        ctx.save();
        ctx.globalAlpha = 0.56;
        ctx.translate(toSp.x, toSp.y);
        ctx.scale(1, 0.72);
        ctx.rotate(burrow.elapsedSeconds * 0.55);
        ctx.drawImage(
          quakeWaveImg,
          -ringSize * 0.5,
          -ringSize * 0.5,
          ringSize,
          ringSize,
        );
        ctx.restore();
      } else if (
        !drawPaintedRingDecal(
          ctx,
          toSp.x,
          toSp.y,
          eruptR,
          isQuakeBurrow ? "telegraph-ring" : "safe-ring",
          0.58,
          burrow.elapsedSeconds * 0.65,
          0.86,
        )
      ) {
        ctx.globalAlpha = 0.32;
        let fallbackColor = "#a16207";
        if (isWorldtreeBurrow) fallbackColor = "#22c55e";
        else if (isMyceliumBurrow) fallbackColor = "#c084fc";
        else if (isQuakeBurrow) fallbackColor = "#f59e0b";
        ctx.strokeStyle = fallbackColor;
        ctx.lineWidth = 1.8;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(toSp.x, toSp.y, eruptR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Hand-painted bulging moving earth ridge or surging Worldtree / Mycelium / Quake wave crest
      const tremorX =
        Math.sin(burrow.elapsedSeconds * 44) * (isQuakeBurrow ? 4.2 : 2.4);
      const heave = 1 + Math.sin(burrow.elapsedSeconds * 26) * 0.06;
      if (isQuakeBurrow && quakeWaveImg) {
        // Hand-painted expanding seismic shockwave ring rippling around Stone Colossus
        const ringT = (burrow.elapsedSeconds * 2.8) % 1;
        const haloSize = ppu * (1.2 + ringT * 1.9);
        ctx.save();
        ctx.globalAlpha = (1 - ringT) * 0.74;
        ctx.translate(curSp.x, curSp.y);
        ctx.scale(1, 0.7);
        ctx.rotate(ringT * 0.35);
        ctx.drawImage(
          quakeWaveImg,
          -haloSize * 0.5,
          -haloSize * 0.5,
          haloSize,
          haloSize,
        );
        ctx.restore();
      }
      if (isQuakeBurrow) {
        // Stone Colossus stays visible during Quake Burrow instead of morphing into a rock wave.
      } else if (myceliumRidgeImg) {
        const waveSize = ppu * 2.35 * heave;
        const facingLeft = burrow.to.x < burrow.from.x;
        ctx.save();
        ctx.translate(curSp.x + tremorX * 0.55, curSp.y);
        if (facingLeft) {
          ctx.scale(-1, 1);
        }
        ctx.globalAlpha = 0.98;
        ctx.drawImage(
          myceliumRidgeImg,
          -waveSize * 0.5,
          -waveSize * 0.8,
          waveSize,
          waveSize,
        );
        ctx.restore();

        // Soft glowing spore motes trailing the surging fungal crest
        ctx.save();
        for (let i = 0; i < 5; i += 1) {
          const ang = burrow.elapsedSeconds * 5.8 + (i / 5) * Math.PI * 2;
          const dist = ppu * (0.44 + (i % 3) * 0.22);
          const wx = curSp.x + Math.cos(ang) * dist;
          const wy =
            curSp.y -
            ppu * 0.45 +
            Math.sin(ang * 1.4) * ppu * 0.28 -
            (i % 2) * 8;
          const wR = 7.5 + (i % 2) * 2.5;
          const wAlpha = 0.62 + Math.sin(ang * 2) * 0.22;
          const grad = ctx.createRadialGradient(wx, wy, 0, wx, wy, wR);
          grad.addColorStop(0, `rgba(254, 249, 195, ${wAlpha})`);
          grad.addColorStop(0.45, `rgba(251, 191, 36, ${wAlpha * 0.45})`);
          grad.addColorStop(1, "rgba(168, 85, 247, 0)");
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(wx, wy, wR, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (rootwayRidgeImg) {
        const waveSize = ppu * 2.15 * heave;
        const facingLeft = burrow.to.x < burrow.from.x;
        ctx.save();
        ctx.translate(curSp.x + tremorX * 0.6, curSp.y);
        if (facingLeft) {
          ctx.scale(-1, 1);
        }
        ctx.globalAlpha = 0.98;
        ctx.drawImage(
          rootwayRidgeImg,
          -waveSize * 0.5,
          -waveSize * 0.82,
          waveSize,
          waveSize,
        );
        ctx.restore();
      } else if (ridgeImg) {
        const ridgeW = ppu * 1.72 * heave;
        const isClosedRidge =
          ridgeImg === baseBurrowRidgeImg && baseBurrowRidgeImg !== null;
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
    }
    if (layer === "ground") {
      ctx.restore();
      return;
    }
  } else if (layer === "ground") {
    ctx.restore();
    return;
  }

  // 1b2. Active multi-tick movement effects (backstep-bombs, bull-rush, flicker-strike, cyclone, ramming-roll, delayed-warp)
  for (const fx of lab.activeMovementEffects ?? []) {
    if (fx.kind === "backstep-bombs") {
      const maxFuse = Math.max(0.2, fx.maxFuseSeconds ?? 1.5);
      const fracRemaining = Math.max(
        0,
        Math.min(1, fx.remainingSeconds / maxFuse),
      );
      const urgency = 1 - fracRemaining;
      const pulseFreq = 10 + urgency * 26;
      const pulse = 0.5 + 0.5 * Math.sin(fx.remainingSeconds * pulseFreq);
      const accent = fx.color ?? "#f97316";
      const isUrgent = fx.remainingSeconds < 0.45;
      const bombSlot =
        fx.visualSlot && isEvolutionVfxSlot(fx.visualSlot)
          ? fx.visualSlot
          : "evo-pyre-bomb";
      const bombImg = getEvolutionVfxImage(bombSlot);
      for (const [idx, bomb] of fx.bombs.entries()) {
        const sp = worldToScreen(bomb, camera, width, height);
        const blastR = fx.radius * ppu;
        ctx.save();
        // Subtle danger zone fill that warms as detonation approaches
        ctx.globalAlpha = 0.08 + urgency * 0.14 + pulse * 0.06;
        ctx.fillStyle = isUrgent ? "#ef4444" : accent;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, blastR, 0, Math.PI * 2);
        ctx.fill();

        // Dashed outer blast-radius preview
        ctx.globalAlpha = 0.35 + pulse * 0.28;
        ctx.strokeStyle = isUrgent ? "#dc2626" : accent;
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, blastR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Ground shadow under bomb
        const bombSize = Math.max(28, ppu * 0.78);
        const dropAge = maxFuse - fx.remainingSeconds;
        const bounceOffset =
          dropAge < 0.22
            ? Math.abs(Math.sin((dropAge / 0.22) * Math.PI * 2)) *
              (1 - dropAge / 0.22) *
              ppu *
              0.38
            : 0;
        const swell =
          1 + urgency * 0.18 + (isUrgent ? pulse * 0.12 : pulse * 0.04);
        const wobbleX = isUrgent
          ? Math.sin(fx.remainingSeconds * 55 + idx * 2.1) * 2.2
          : 0;

        ctx.globalAlpha = 0.4;
        ctx.fillStyle = "#1c1917";
        ctx.beginPath();
        ctx.ellipse(
          sp.x,
          sp.y + bombSize * 0.14,
          bombSize * 0.34,
          bombSize * 0.14,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();

        // Crisp fuse countdown ring around the bomb body
        const ringR = bombSize * 0.56;
        ctx.globalAlpha = 0.45;
        ctx.strokeStyle = "#1c1917";
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, ringR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.globalAlpha = 0.95;
        ctx.strokeStyle = isUrgent ? "#ef4444" : "#fbbf24";
        ctx.lineWidth = 2.6;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(
          sp.x,
          sp.y,
          ringR,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * fracRemaining,
        );
        ctx.stroke();

        // Hand-drawn bomb sprite (falls back to painted orb until decoded)
        const drawX = sp.x + wobbleX;
        const drawY = sp.y - bombSize * 0.18 - bounceOffset;
        if (bombImg) {
          ctx.globalAlpha = 1;
          const drawSize = bombSize * swell;
          ctx.drawImage(
            bombImg,
            drawX - drawSize / 2,
            drawY - drawSize / 2,
            drawSize,
            drawSize,
          );
          if (isUrgent && pulse > 0.55) {
            ctx.globalAlpha = 0.32;
            ctx.fillStyle = "#fef08a";
            ctx.beginPath();
            ctx.arc(
              drawX,
              drawY + drawSize * 0.08,
              drawSize * 0.32,
              0,
              Math.PI * 2,
            );
            ctx.fill();
          }
        } else {
          ctx.globalAlpha = 0.95;
          ctx.fillStyle = pulse > 0.5 ? accent : "#3f3f46";
          ctx.strokeStyle = "#1c1917";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(drawX, drawY, ppu * 0.22 * swell, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }
    } else if (fx.kind === "bull-rush") {
      const sp = worldToScreen(fx.position, camera, width, height);
      const fromSp = worldToScreen(fx.from, camera, width, height);
      const speedRatio = Math.max(0, Math.min(1, fx.speedRatio ?? 0.35));
      const wakePts =
        fx.pathPoints && fx.pathPoints.length >= 2
          ? fx.pathPoints
          : [fx.from, fx.position];
      const tailPt = wakePts[0] ?? fx.from;
      const tailSp = worldToScreen(tailPt, camera, width, height);
      const fallbackDx = sp.x - fromSp.x;
      const fallbackDy = sp.y - fromSp.y;
      const aimX = fx.aimDir ? fx.aimDir.x : fallbackDx;
      const aimY = fx.aimDir ? -fx.aimDir.y : fallbackDy;
      const angle =
        Math.hypot(aimX, aimY) > 0.001
          ? Math.atan2(aimY, aimX)
          : Math.atan2(fallbackDy, fallbackDx);

      if (fx.visualTheme === "flame") {
        drawFlameBullRushVfx(ctx, fx, sp, angle, ppu, camera, width, height);
      } else {
        // 1. Hand-drawn trailing speed & bulldozed dust wake ribbon
        const wakeImg = getChargeWakeVfxImage();
        const wakeLenPx = Math.hypot(sp.x - tailSp.x, sp.y - tailSp.y);
        if (wakeImg && wakeLenPx > 8) {
          const wakeAngle = Math.atan2(sp.y - tailSp.y, sp.x - tailSp.x);
          const drawLen = Math.min(
            wakeLenPx * 1.15,
            ppu * (4.6 + speedRatio * 2.2),
          );
          const drawH = ppu * (1.28 + speedRatio * 0.42);
          ctx.save();
          ctx.translate(sp.x, sp.y - ppu * 0.14);
          ctx.rotate(wakeAngle);
          ctx.globalAlpha = 0.68 + speedRatio * 0.28;
          ctx.drawImage(wakeImg, -drawLen, -drawH * 0.66, drawLen, drawH);
          ctx.restore();
        } else if (wakeLenPx > 4) {
          // Subtle fallback while hand-drawn wake sprite loads
          ctx.save();
          ctx.globalAlpha = 0.28;
          ctx.strokeStyle = "#a8a29e";
          ctx.lineWidth = ppu * 0.42;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(tailSp.x, tailSp.y);
          ctx.lineTo(sp.x, sp.y);
          ctx.stroke();
          ctx.restore();
        }

        // 2. Swirling wind halo around the charging hero as speed ramps up
        const windImg = getSwiftWindVfxImage();
        if (windImg && speedRatio > 0.2) {
          const windPulse = 1 + Math.sin(fx.elapsedSeconds * 24) * 0.05;
          const w = ppu * (1.75 + speedRatio * 0.65) * windPulse;
          const h = ppu * (0.95 + speedRatio * 0.22) * windPulse;
          ctx.save();
          ctx.translate(sp.x, sp.y - ppu * 0.18);
          ctx.rotate(angle * 0.15);
          ctx.globalAlpha = 0.34 + speedRatio * 0.34;
          ctx.drawImage(windImg, -w * 0.5, -h * 0.5, w, h);
          ctx.restore();
        }

        // 3. Hand-drawn forward bulldozing wind-and-earth plow bow wave
        const plowImg = getChargePlowVfxImage();
        const plowPulse = 1 + Math.sin(fx.elapsedSeconds * 28) * 0.045;
        const forwardOffsetPx = ppu * (0.42 + speedRatio * 0.18);
        if (plowImg) {
          const plowH = fx.radius * ppu * (2.05 + speedRatio * 0.6) * plowPulse;
          const plowW = plowH * 0.9;
          ctx.save();
          ctx.translate(
            sp.x + Math.cos(angle) * forwardOffsetPx,
            sp.y - ppu * 0.34 + Math.sin(angle) * forwardOffsetPx,
          );
          ctx.rotate(angle);
          ctx.globalAlpha = 0.86 + speedRatio * 0.14;
          ctx.drawImage(plowImg, -plowW * 0.62, -plowH * 0.5, plowW, plowH);
          ctx.restore();
        } else {
          // Subtle wind-arc fallback while the plow sprite decodes
          ctx.save();
          ctx.translate(
            sp.x + Math.cos(angle) * forwardOffsetPx,
            sp.y - ppu * 0.2 + Math.sin(angle) * forwardOffsetPx,
          );
          ctx.rotate(angle);
          ctx.globalAlpha = 0.65;
          ctx.strokeStyle = "#f8fafc";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(
            0,
            0,
            fx.radius * ppu * 0.85,
            -Math.PI * 0.42,
            Math.PI * 0.42,
          );
          ctx.stroke();
          ctx.restore();
        }

        // 4. Crisp high-speed motion streaks peeling off at top charge speed
        if (speedRatio > 0.32) {
          const streakCount = speedRatio > 0.72 ? 5 : 3;
          ctx.save();
          ctx.translate(sp.x, sp.y - ppu * 0.32);
          ctx.rotate(angle);
          ctx.lineCap = "round";
          for (let i = 0; i < streakCount; i += 1) {
            const phase = (fx.elapsedSeconds * 14 + i * 0.37) % 1;
            const lateral = (i % 2 === 0 ? 1 : -1) * (0.28 + i * 0.14) * ppu;
            const headX = -phase * ppu * (0.9 + speedRatio * 0.8);
            const len = ppu * (0.55 + speedRatio * 0.65);
            ctx.globalAlpha = (1 - phase) * (0.35 + speedRatio * 0.4);
            ctx.strokeStyle = i % 2 === 0 ? "#f8fafc" : "#d6b98c";
            ctx.lineWidth = i % 2 === 0 ? 2.4 : 3.2;
            ctx.beginPath();
            ctx.moveTo(headX, lateral);
            ctx.lineTo(headX - len, lateral);
            ctx.stroke();
          }
          ctx.restore();
        }
      }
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
      if (fx.visualTheme === "solar-wheel") {
        const pullRx = (fx.pullRadius ?? fx.radius * 1.45) * ppu;
        const pullRy = pullRx * 0.6;
        const progress = Math.min(1, fx.elapsedSeconds / fx.durationSeconds);
        const fadeOut = progress > 0.9 ? Math.max(0, (1 - progress) / 0.1) : 1;
        const dxTravel = fx.dir ? fx.dir.x : fx.to.x - fx.from.x;
        const travelLean =
          Math.abs(dxTravel) > 0.12 ? Math.sign(dxTravel) * 0.14 : 0.08;

        // 1. Blazing scorched wake trail curving behind the steerable fire tornado
        const trail =
          fx.trailPoints && fx.trailPoints.length > 0
            ? [...fx.trailPoints, fx.position]
            : [fx.from, fx.position];
        if (trail.length >= 2) {
          const firstSp = worldToScreen(
            trail[0] ?? fx.from,
            camera,
            width,
            height,
          );
          const wakeLen = Math.hypot(sp.x - firstSp.x, sp.y - firstSp.y);
          if (wakeLen > 8 || trail.length > 2) {
            ctx.save();
            const wakeGrad = ctx.createLinearGradient(
              firstSp.x,
              firstSp.y,
              sp.x,
              sp.y,
            );
            wakeGrad.addColorStop(0, "rgba(234, 88, 12, 0)");
            wakeGrad.addColorStop(
              0.55,
              `rgba(249, 115, 22, ${0.32 * fadeOut})`,
            );
            wakeGrad.addColorStop(1, `rgba(253, 224, 71, ${0.58 * fadeOut})`);
            ctx.strokeStyle = wakeGrad;
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            ctx.lineWidth = rPx * 1.15;
            ctx.beginPath();
            trail.forEach((pt, idx) => {
              const tp = worldToScreen(pt, camera, width, height);
              if (idx === 0) ctx.moveTo(tp.x, tp.y);
              else ctx.lineTo(tp.x, tp.y);
            });
            ctx.stroke();

            ctx.strokeStyle = `rgba(254, 249, 195, ${0.42 * fadeOut})`;
            ctx.lineWidth = rPx * 0.34;
            ctx.stroke();
            ctx.restore();
          }
        }

        // 2. Grounded swirling suction vortex bed telegraphing enemy pull-in radius
        ctx.save();
        const groundGrad = ctx.createRadialGradient(
          sp.x,
          sp.y,
          rPx * 0.12,
          sp.x,
          sp.y,
          pullRx,
        );
        groundGrad.addColorStop(0, `rgba(254, 240, 138, ${0.58 * fadeOut})`);
        groundGrad.addColorStop(0.45, `rgba(249, 115, 22, ${0.34 * fadeOut})`);
        groundGrad.addColorStop(1, "rgba(185, 28, 28, 0)");
        ctx.fillStyle = groundGrad;
        ctx.beginPath();
        ctx.ellipse(sp.x, sp.y, pullRx, pullRy, 0, 0, Math.PI * 2);
        ctx.fill();

        // Swirling wind-suction ribbons spiraling inward toward the funnel base
        ctx.lineCap = "round";
        for (let i = 0; i < 4; i += 1) {
          const spiralPhase = (timeSeconds * 3.8 + i * 0.25) % 1;
          const a0 = fx.angle * 0.8 + (i * Math.PI) / 2;
          const curRx = pullRx * (1.0 - spiralPhase * 0.62);
          const curRy = curRx * 0.58;
          ctx.globalAlpha = Math.sin(spiralPhase * Math.PI) * 0.8 * fadeOut;
          ctx.strokeStyle = i % 2 === 0 ? "#fef08a" : "#fb923c";
          ctx.lineWidth = 2.6 + (1 - spiralPhase) * 2.2;
          ctx.beginPath();
          ctx.ellipse(sp.x, sp.y, curRx, curRy, 0, a0, a0 + Math.PI * 0.65);
          ctx.stroke();
        }
        ctx.restore();

        // 3. Epic spinning hand-drawn Solar Fire Tornado replacing the hero sprite
        const tornadoSprite = getEvolutionVfxImage("evo-solar-wheel-tornado");
        const pulse = 1 + Math.sin(timeSeconds * 28) * 0.06;
        const funnelH = rPx * 2.55 * pulse;
        const funnelW = funnelH * 0.94;
        const flipScale = Math.cos(fx.angle * 0.65) >= 0 ? 1 : -1;
        const squashX = 0.88 + Math.abs(Math.sin(fx.angle * 0.9)) * 0.16;

        ctx.save();
        ctx.globalAlpha = 0.96 * fadeOut;
        ctx.translate(sp.x, sp.y + rPx * 0.22);
        ctx.rotate(travelLean + Math.sin(timeSeconds * 24) * 0.04);
        ctx.scale(flipScale * squashX, 1);
        if (tornadoSprite) {
          ctx.drawImage(
            tornadoSprite,
            -funnelW * 0.5,
            -funnelH * 0.88,
            funnelW,
            funnelH,
          );
        } else {
          // Crisp procedural fire tornado fallback before PNG finishes decoding
          const coneGrad = ctx.createLinearGradient(0, 0, 0, -funnelH * 0.85);
          coneGrad.addColorStop(0, "#ea580c");
          coneGrad.addColorStop(0.55, "#f59e0b");
          coneGrad.addColorStop(1, "#fef08a");
          ctx.fillStyle = coneGrad;
          ctx.beginPath();
          ctx.moveTo(-funnelW * 0.12, 0);
          ctx.quadraticCurveTo(
            -funnelW * 0.28,
            -funnelH * 0.45,
            -funnelW * 0.48,
            -funnelH * 0.8,
          );
          ctx.lineTo(funnelW * 0.48, -funnelH * 0.8);
          ctx.quadraticCurveTo(
            funnelW * 0.28,
            -funnelH * 0.45,
            funnelW * 0.12,
            0,
          );
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();

        // 4. Orbiting incandescent embers whipping upward around the tornado crown
        ctx.save();
        for (let i = 0; i < 10; i += 1) {
          const p = (timeSeconds * 2.8 + i * 0.17) % 1;
          const ang = fx.angle * 0.95 + i * 1.15;
          const orbitR = rPx * (0.28 + p * 0.95);
          const ex = sp.x + Math.cos(ang) * orbitR;
          const ey = sp.y - p * funnelH * 0.86 + Math.sin(ang) * orbitR * 0.28;
          ctx.globalAlpha = Math.sin(p * Math.PI) * 0.92 * fadeOut;
          ctx.fillStyle = i % 3 === 0 ? "#fef9c3" : "#fb923c";
          ctx.beginPath();
          ctx.arc(ex, ey, Math.max(2, 3.2 + (1 - p) * 2.6), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else {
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
      }
    } else if (fx.kind === "ramming-roll") {
      const sp = worldToScreen(fx.position, camera, width, height);
      const isCrag = fx.visualTheme === "crag";
      if (fx.heldMode && fx.phase === "charging") {
        const chargeRatio = Math.min(1, Math.max(0, fx.chargeRatio ?? 0));
        const aimDir = fx.aimDir ?? fx.dir;
        const ringRx =
          (fx.baseRadius + (fx.maxRadius - fx.baseRadius) * chargeRatio) *
          ppu *
          1.15;
        const ringRy = ringRx * 0.62;
        // Grounded molten charging ring growing beneath Geo Behemoth as it swells
        ctx.save();
        ctx.globalAlpha = 0.22 + chargeRatio * 0.24;
        ctx.fillStyle = "#f59e0b";
        ctx.beginPath();
        ctx.ellipse(sp.x, sp.y, ringRx, ringRy, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.85;
        ctx.strokeStyle = chargeRatio > 0.7 ? "#fef08a" : "#d97706";
        ctx.lineWidth = 3 + chargeRatio * 3.5;
        ctx.beginPath();
        ctx.ellipse(sp.x, sp.y, ringRx, ringRy, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Bold aiming chevron pointing in the direction the roll will launch
        const arrowAngle = Math.atan2(-aimDir.y, aimDir.x);
        const arrowDist = ringRx + 16 + chargeRatio * 18;
        ctx.translate(sp.x, sp.y);
        ctx.rotate(arrowAngle);
        ctx.fillStyle = "#fef3c7";
        ctx.strokeStyle = "#78350f";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(arrowDist + 22, 0);
        ctx.lineTo(arrowDist, -14);
        ctx.lineTo(arrowDist + 6, 0);
        ctx.lineTo(arrowDist, 14);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // Radiating ground dust puffs & amber pebbles drawn inward
        ctx.save();
        for (let i = 0; i < 8; i += 1) {
          const ang =
            (i / 8) * Math.PI * 2 + timeSeconds * (1.8 + chargeRatio * 2.2);
          const dist = ringRx * (0.75 + 0.35 * (i % 2 === 0 ? 1 : 0.6));
          ctx.fillStyle = i % 2 === 0 ? "#fbbf24" : "#57534e";
          ctx.globalAlpha = 0.45 + chargeRatio * 0.4;
          ctx.beginPath();
          ctx.arc(
            sp.x + Math.cos(ang) * dist,
            sp.y + Math.sin(ang) * dist * 0.62,
            Math.max(2.5, 4 + chargeRatio * 4),
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
        ctx.restore();
      } else {
        const rollElapsed = fx.heldMode
          ? (fx.rollElapsedSeconds ?? 0)
          : fx.elapsedSeconds;
        const progress = Math.min(1, rollElapsed / fx.durationSeconds);
        const radiusWorld = fx.heldMode
          ? fx.maxRadius
          : fx.baseRadius + (fx.maxRadius - fx.baseRadius) * progress;
        const rPx = Math.max(28, radiusWorld * ppu);
        const rollShell = isCrag
          ? getEvolutionVfxImage("evo-crag-roll-shell")
          : null;
        if (rollShell) {
          // Ground shadow beneath the giant spinning boulder
          ctx.save();
          ctx.globalAlpha = 0.38;
          ctx.fillStyle = "#1c1917";
          ctx.beginPath();
          ctx.ellipse(sp.x, sp.y + 4, rPx * 0.9, rPx * 0.42, 0, 0, Math.PI * 2);
          ctx.fill();

          // Billowing dust & amber sparks kicked up behind the rolling boulder
          const backX = -fx.dir.x;
          const backY = fx.dir.y;
          for (let i = 1; i <= 5; i += 1) {
            const dist = rPx * (0.3 + i * 0.36);
            const jitter = Math.sin(timeSeconds * 18 + i * 2.7) * rPx * 0.14;
            ctx.fillStyle = i % 2 === 0 ? "#fbbf24" : "#d6c5a3";
            ctx.globalAlpha = Math.max(0.15, 0.72 - i * 0.12);
            ctx.beginPath();
            ctx.arc(
              sp.x + backX * dist + backY * jitter,
              sp.y + backY * dist * 0.7 - backX * jitter,
              Math.max(4, rPx * (0.32 - i * 0.045)),
              0,
              Math.PI * 2,
            );
            ctx.fill();
          }

          // Spinning boulder shell centered cleanly over the player
          const dirSign = fx.dir.x >= 0 ? 1 : -1;
          const spinAngle = rollElapsed * 12.5 * dirSign;
          const drawSize = rPx * 2.15;
          ctx.globalAlpha = 1;
          ctx.translate(sp.x, sp.y - rPx * 0.38);
          ctx.rotate(spinAngle);
          ctx.drawImage(
            rollShell,
            -drawSize / 2,
            -drawSize / 2,
            drawSize,
            drawSize,
          );
          ctx.restore();
        } else {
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
        }
      }
    } else if (fx.kind === "delayed-warp") {
      if (fx.visualTheme === "magma-pull") {
        const spitDuration = Math.max(0.08, fx.spitDurationSeconds ?? 0.32);
        const isPulling = fx.elapsedSeconds >= spitDuration;
        const tetherStart = fx.pullStartPos ?? fx.originPos;
        const ballPos = fx.ballPosition ?? fx.arrivalPos;
        const startSp = worldToScreen(
          isPulling ? tetherStart : fx.originPos,
          camera,
          width,
          height,
        );
        const ballSp = worldToScreen(ballPos, camera, width, height);
        const arrivalSp = worldToScreen(fx.arrivalPos, camera, width, height);
        const accent = fx.color ?? "#ea580c";

        // Molten tether line from origin/player to the spat magma ball
        ctx.save();
        ctx.globalAlpha = isPulling ? 0.92 : 0.65;
        ctx.strokeStyle = isPulling ? "#fef08a" : accent;
        ctx.lineWidth = isPulling ? 7 : 4;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(startSp.x, startSp.y);
        ctx.lineTo(ballSp.x, ballSp.y);
        ctx.stroke();
        ctx.strokeStyle = "#f97316";
        ctx.lineWidth = isPulling ? 12 : 7;
        ctx.globalAlpha = 0.28;
        ctx.stroke();
        ctx.restore();

        // Pulsing landing ring at ball destination
        const ringR = fx.radius * ppu * (isPulling ? 0.92 : 0.72);
        ctx.save();
        ctx.globalAlpha = isPulling ? 0.42 : 0.24;
        ctx.fillStyle = "#f97316";
        ctx.beginPath();
        ctx.ellipse(
          arrivalSp.x,
          arrivalSp.y,
          ringR,
          ringR * 0.65,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        ctx.globalAlpha = 0.85;
        ctx.strokeStyle = "#fed7aa";
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.restore();

        // Traveling blazing magma ball sprite
        const ballSize = Math.max(40, fx.radius * ppu * 1.15);
        const ballSprite =
          fx.visualSlot && isEvolutionVfxSlot(fx.visualSlot)
            ? getEvolutionVfxImage(fx.visualSlot)
            : null;
        ctx.save();
        ctx.translate(ballSp.x, ballSp.y);
        ctx.rotate(timeSeconds * 10);
        if (ballSprite) {
          ctx.globalAlpha = 0.98;
          ctx.drawImage(
            ballSprite,
            -ballSize * 0.5,
            -ballSize * 0.5,
            ballSize,
            ballSize,
          );
        } else {
          const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, ballSize * 0.5);
          grad.addColorStop(0, "#fef9c3");
          grad.addColorStop(0.55, "#f97316");
          grad.addColorStop(1, "rgba(234, 88, 12, 0)");
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(0, 0, ballSize * 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        continue;
      }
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
    }
  }

  // 1c. Active Phase / Transformation aura & overhead status icons above player
  const playerAnchor =
    gameplay.studyPosition ?? playerPosition ?? lab.previousPosition;
  if (playerAnchor) {
    const pSp = worldToScreen(playerAnchor, camera, width, height);
    const isPhase = lab.movementForm.phaseRemainingSeconds > 0;
    const hasTransform = Boolean(
      lab.movementForm.transformKind &&
        lab.movementForm.transformRemainingSeconds > 0,
    );
    if (isPhase || hasTransform) {
      const isBeastShiftForm =
        !isPhase && lab.movementForm.transformVisualTheme === "beast-shift";
      const isWispWalkForm =
        !isPhase && lab.movementForm.transformVisualTheme === "wisp-walk";
      if (!isBeastShiftForm && !isWispWalkForm) {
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
      }
    }

    if (!hideHud) {
      const stateBadges: PlayerStateBadge[] = [];
      if (isPhase) {
        stateBadges.push({
          accentColor: "#a5b4fc",
          bgColor: "#1e1b4b",
          glyph: "phase",
          maxDurationSeconds: 1.0,
          remainingSeconds: lab.movementForm.phaseRemainingSeconds,
        });
      }
      if (hasTransform && lab.movementForm.transformKind) {
        const kind = lab.movementForm.transformKind;
        const isBeastShiftBadge =
          lab.movementForm.transformVisualTheme === "beast-shift";
        const isWispWalkBadge =
          lab.movementForm.transformVisualTheme === "wisp-walk";
        let badgeAccent = "#93c5fd";
        let badgeBg = "#1e3a8a";
        let badgeMax = 2.0;
        if (isBeastShiftBadge) {
          badgeAccent = "#bef264";
          badgeBg = "#1a2e05";
          badgeMax = 1.5;
        } else if (isWispWalkBadge) {
          badgeAccent = "#7dd3fc";
          badgeBg = "#0c4a6e";
          badgeMax = lab.movementForm.transformDurationSeconds ?? 2.2;
        } else if (kind === "burrow") {
          badgeAccent = "#fbbf24";
          badgeBg = "#451a03";
        } else if (kind === "spirit") {
          badgeAccent = "#c4b5fd";
          badgeBg = "#2e1065";
        }
        stateBadges.push({
          accentColor: badgeAccent,
          bgColor: badgeBg,
          glyph: kind,
          maxDurationSeconds: badgeMax,
          remainingSeconds: lab.movementForm.transformRemainingSeconds,
        });
      }
      const def = gameplay.playerDefenseState;
      if (def.fortifyRemainingSeconds > 0) {
        stateBadges.push({
          accentColor: "#fbbf24",
          bgColor: "#451a03",
          glyph: "fortify",
          maxDurationSeconds: 5.0,
          remainingSeconds: def.fortifyRemainingSeconds,
        });
      }
      if (def.reflectRemainingSeconds > 0) {
        stateBadges.push({
          accentColor: "#67e8f9",
          bgColor: "#164e63",
          glyph: "reflect",
          maxDurationSeconds: 4.0,
          remainingSeconds: def.reflectRemainingSeconds,
        });
      }
      if ((def.evasionRemainingSeconds ?? 0) > 0) {
        stateBadges.push({
          accentColor: "#a7f3d0",
          bgColor: "#064e3b",
          glyph: "evasion",
          maxDurationSeconds: 4.0,
          remainingSeconds: def.evasionRemainingSeconds ?? 0,
        });
      }
      if ((def.invulnRemainingSeconds ?? 0) > 0) {
        stateBadges.push({
          accentColor: "#fde047",
          bgColor: "#422006",
          glyph: "invuln",
          maxDurationSeconds: 2.5,
          remainingSeconds: def.invulnRemainingSeconds ?? 0,
        });
      }
      if ((def.deathWardRemainingSeconds ?? 0) > 0) {
        stateBadges.push({
          accentColor: "#f0abfc",
          bgColor: "#4a044e",
          glyph: "death-ward",
          maxDurationSeconds: 6.0,
          remainingSeconds: def.deathWardRemainingSeconds ?? 0,
        });
      }
      if (
        stateBadges.length > 0 &&
        (!lab.activeBurrow?.active ||
          lab.activeBurrow.visualTheme === "quake" ||
          lab.activeBurrow.visualTheme === "obelisk")
      ) {
        drawOverheadPlayerStateBadges(
          ctx,
          stateBadges,
          pSp.x,
          pSp.y - ppu * 1.25,
        );
      }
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
      if (cue.label === "Briar Ambush") {
        drawBriarAmbushTrail(ctx, originSp, end, ppu, alpha);
        continue;
      }
      const isCometDash = cue.label === "Comet Dash";
      const paintedSlot =
        resolvePaintedTrailSlot(cue.label) ??
        resolvePaintedTrailSlot(cue.color);
      const segPx = Math.max(4, (cue.radius ?? 0.22) * 2 * ppu);
      if (paintedSlot) {
        const paintedH = isCometDash
          ? Math.max(42, Math.max(segPx * 1.9, ppu * 0.96))
          : Math.max(30, Math.max(segPx * 1.5, ppu * 0.72));
        const drewTrail = drawPaintedTrailStrip(
          ctx,
          paintedSlot,
          originSp,
          end,
          paintedH,
          alpha * (isCometDash ? 1 : 0.95),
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
            const departSize =
              ppu * ((isCometDash ? 1.1 : 0.9) + (1 - alpha) * 0.45);
            ctx.save();
            ctx.globalAlpha = alpha * (isCometDash ? 0.9 : 0.78);
            ctx.drawImage(
              ringImg,
              originSp.x - departSize * 0.5,
              originSp.y - departSize * 0.42,
              departSize,
              departSize * 0.84,
            );
            const arriveSize =
              ppu * ((isCometDash ? 1.05 : 0.75) + (1 - alpha) * 0.65);
            ctx.globalAlpha = alpha * (isCometDash ? 0.96 : 0.88);
            ctx.drawImage(
              ringImg,
              end.x - arriveSize * 0.5,
              end.y - arriveSize * 0.42,
              arriveSize,
              arriveSize * 0.84,
            );
            ctx.restore();
          }
          if (isCometDash) {
            const cinderImg = getEvolutionVfxImage("evo-cinder");
            if (cinderImg) {
              const cometProgress = Math.min(1, (1 - alpha) * 1.9);
              const cx = originSp.x + (end.x - originSp.x) * cometProgress;
              const cy =
                originSp.y + (end.y - originSp.y) * cometProgress - ppu * 0.24;
              const cSize = ppu * (0.95 + alpha * 0.35);
              ctx.save();
              ctx.globalAlpha = Math.min(1, alpha * 1.2);
              ctx.translate(cx, cy);
              ctx.rotate(
                Math.atan2(end.y - originSp.y, end.x - originSp.x) +
                  Math.PI * 0.5,
              );
              ctx.drawImage(
                cinderImg,
                -cSize * 0.5,
                -cSize * 0.5,
                cSize,
                cSize,
              );
              ctx.restore();
            }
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
        if (
          lowerLabel.includes("quake erupt") ||
          lowerLabel.includes("royal bloom")
        ) {
          // Dedicated hand-painted court/bloom effects already render these eruptions.
          continue;
        }
        if (lowerLabel.includes("rootbloom")) {
          burstImg =
            getAbilityVfxImage("rootway-bloom") ??
            getSharedEnemyVfxImage("burrow-erupt-burst");
        } else if (isExplosion) {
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
        const lowerLabel = (cue.label ?? "").toLowerCase();
        if (
          lowerLabel === "spore offshoot" ||
          lowerLabel === "spore surge" ||
          (lowerLabel === "burrow dive" &&
            lab.activeBurrow?.visualTheme === "mycelium")
        ) {
          // Dedicated hand-painted mycelium branch/court art replaces generic ring cues.
          continue;
        }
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
      }
    }
  }

  ctx.restore();
}

/**
 * Draws the Briar Executioner's `Briar Ambush` shadow-step trail: interwoven
 * gnarled dark-bark and emerald briar vines threaded with glowing golden root
 * veins, crimson thorns, and a departing `evo-briar-snare` root ring.
 * @param ctx - Canvas 2D rendering context
 * @param originSp - Departure point in screen coordinates
 * @param endSp - Ambush landing point in screen coordinates
 * @param ppu - Pixels per world unit
 * @param alpha - Remaining lifetime opacity (`0..1`)
 */
function drawBriarAmbushTrail(
  ctx: CanvasRenderingContext2D,
  originSp: { x: number; y: number },
  endSp: { x: number; y: number },
  ppu: number,
  alpha: number,
): void {
  if (
    !Number.isFinite(originSp.x) ||
    !Number.isFinite(originSp.y) ||
    !Number.isFinite(endSp.x) ||
    !Number.isFinite(endSp.y) ||
    !Number.isFinite(ppu) ||
    ppu <= 0
  ) {
    return;
  }
  const safeAlpha = Math.max(0, Math.min(1, alpha));
  const dx = endSp.x - originSp.x;
  const dy = endSp.y - originSp.y;
  const len = Math.hypot(dx, dy);
  if (!Number.isFinite(len) || len < 2 || len > 3200) return;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const samples = Math.max(8, Math.min(22, Math.round(len / 14)));
  const amp = Math.min(11, Math.max(4, ppu * 0.14));

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Departing briar snare ring where the Executioner slipped into the roots
  const snareSprite = getEvolutionVfxImage("evo-briar-snare");
  if (snareSprite) {
    const departSize = Math.min(240, ppu * (1.25 + (1 - safeAlpha) * 0.45));
    ctx.save();
    ctx.globalAlpha = safeAlpha * 0.85;
    ctx.drawImage(
      snareSprite,
      originSp.x - departSize * 0.5,
      originSp.y - departSize * 0.41,
      departSize,
      departSize * 0.82,
    );
    ctx.restore();
  }

  // Twin weaving gnarled bark & emerald briar vines
  for (const strand of [
    { color: "#452718", phase: 0, width: 6.5 },
    { color: "#15803d", phase: Math.PI, width: 4.5 },
  ]) {
    ctx.globalAlpha = safeAlpha * 0.92;
    ctx.strokeStyle = strand.color;
    ctx.lineWidth = strand.width;
    ctx.beginPath();
    for (let i = 0; i <= samples; i += 1) {
      const t = i / samples;
      const taper = Math.sin(t * Math.PI);
      const wave = Math.sin(t * Math.PI * 3.5 + strand.phase) * amp * taper;
      const px = originSp.x + dx * t + nx * wave;
      const py = originSp.y + dy * t + ny * wave;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // Glowing crimson & ember-rose filament matching the Briar Executioner
  ctx.globalAlpha = safeAlpha * 0.92;
  ctx.strokeStyle = "#ef4444";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let i = 0; i <= samples; i += 1) {
    const t = i / samples;
    const taper = Math.sin(t * Math.PI);
    const wave = Math.sin(t * Math.PI * 4.5 + 0.8) * (amp * 0.55) * taper;
    const px = originSp.x + dx * t + nx * wave;
    const py = originSp.y + dy * t + ny * wave;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  // Crimson rose thorns jutting along the briar ambush path
  const thornCount = Math.max(4, Math.min(10, Math.floor(len / 28)));
  for (let i = 1; i < thornCount; i += 1) {
    const t = i / thornCount;
    const side = i % 2 === 0 ? 1 : -1;
    const bx = originSp.x + dx * t;
    const by = originSp.y + dy * t;
    const tipX = bx + (nx * side * 0.85 + ux * 0.5) * 9;
    const tipY = by + (ny * side * 0.85 + uy * 0.5) * 9;
    ctx.globalAlpha = safeAlpha * 0.95;
    ctx.fillStyle = "#dc2626";
    ctx.strokeStyle = "#263349";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(bx - ux * 3, by - uy * 3);
    ctx.lineTo(bx + ux * 3, by + uy * 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}
