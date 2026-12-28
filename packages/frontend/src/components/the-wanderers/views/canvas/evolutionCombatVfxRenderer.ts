/**
 * @file Evolution-form ground, burst, leap, citadel, and obelisk canvas VFX
 * renderers extracted from `combatVfxRenderer.ts`.
 */

import { getAbilityVfxImage } from "../../data/abilityVisualSet";
import { drawGroundGlow } from "../../data/bossParticleSet";
import { getEvolutionVfxImage } from "../../data/evolutionSkillArt";
import {
  computeLeapHorizontalProgress,
  type LeapState,
  PHOENIX_TOUCHDOWN_PROGRESS,
} from "../../logic/movementMechanics";
import {
  type ActiveObeliskForm,
  type ActiveRuneCitadel,
  CITADEL_LINK_COMPLETE_SECONDS,
  CITADEL_SLAM_DURATION_SECONDS,
} from "../../logic/runeCitadel";
import {
  type GridPoint,
  type WorldCamera,
  worldToScreen,
} from "../../logic/wandererSimulation";

/**
 * Draws the Briar Executioner crimson-thorned snare ring (`evo-briar-snare`),
 * pairing the golden-veined vine ring sprite with an executioner's crimson
 * ground lock-on ring on contracting pulls or golden root sparks on ambush bursts.
 * @param ctx - Canvas 2D rendering context
 * @param sprite - Decoded `evo-briar-snare` sprite
 * @param sp - Center point in screen coordinates
 * @param radius - Burst radius in world units
 * @param ppu - Pixels per world unit
 * @param progress - Normalized effect progress (`0..1`)
 * @param contracts - Whether the snare snaps inward (`true` on Guillotine pull)
 */
export function drawBriarSnareBurst(
  ctx: CanvasRenderingContext2D,
  sprite: CanvasImageSource,
  sp: GridPoint,
  radius: number,
  ppu: number,
  progress: number,
  contracts: boolean,
): void {
  const easeOut = 1 - (1 - progress) ** 3;
  const radiusPx = Math.max(22, radius * ppu);
  const fade = progress > 0.72 ? Math.max(0, 1 - (progress - 0.72) / 0.28) : 1;

  ctx.save();
  if (contracts) {
    // Crimson executioner lock-on ring warning of the impending guillotine drop
    const lockRx = radiusPx * (0.98 - easeOut * 0.42);
    const lockRy = lockRx * 0.68;
    ctx.globalAlpha = fade * 0.62;
    ctx.strokeStyle = "#dc2626";
    ctx.lineWidth = 3.2;
    ctx.setLineDash([10, 7]);
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, lockRx, lockRy, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Golden root crosshair pips at cardinal points
    ctx.fillStyle = "#facc15";
    for (let i = 0; i < 4; i += 1) {
      const a = (i * Math.PI) / 2 + easeOut * 0.45;
      ctx.beginPath();
      ctx.arc(
        sp.x + Math.cos(a) * lockRx,
        sp.y + Math.sin(a) * lockRy,
        3.5,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  }

  const spread = contracts ? 1.24 - easeOut * 0.68 : 0.36 + easeOut * 0.82;
  const drawR = radiusPx * spread;
  const w = drawR * 2;
  const h = w * 0.82;
  ctx.globalAlpha = fade * 0.96;
  ctx.translate(sp.x, sp.y);
  ctx.rotate(contracts ? -easeOut * 0.42 : easeOut * 0.36);
  ctx.drawImage(sprite, -w / 2, -h / 2, w, h);
  ctx.restore();
}

/**
 * Draws the Stone Colossus Bedrock Quake slam sequence on the ground plane:
 * the bedrock shatters directly beneath the character in an amber-rune crater,
 * debris arcs outward, and a hollow seismic earthquake wave ripples outward
 * across the full impact zone before the crater cools and fades.
 * @param ctx - Canvas 2D rendering context
 * @param craterSprite - Decoded `evo-quake-crater` sprite
 * @param waveSprite - Decoded `evo-quake-wave` sprite (optional while decoding)
 * @param sp - Slam center in screen coordinates
 * @param radius - Inner slam radius in world units
 * @param ppu - Pixels per world unit
 * @param progress - Normalized effect progress (`0..1`)
 * @param seed - Deterministic offset for rubble chip trajectories
 */
export function drawBedrockQuakeSlam(
  ctx: CanvasRenderingContext2D,
  craterSprite: CanvasImageSource,
  waveSprite: CanvasImageSource | null,
  sp: GridPoint,
  radius: number,
  ppu: number,
  progress: number,
  seed: number,
): void {
  const radiusPx = Math.max(28, radius * ppu);
  const fadeStart = 0.7;
  const craterFade =
    progress > fadeStart
      ? Math.max(0, 1 - (progress - fadeStart) / (1 - fadeStart))
      : 1;

  // 1. Expanding shattered bedrock crater anchored beneath the character
  const shatterT = Math.min(1, progress / 0.14);
  const shatterEase = 1 - (1 - shatterT) ** 3;
  const impactScale = 0.34 + shatterEase * 0.72;
  const craterW = radiusPx * 2.02 * impactScale;
  const craterH = craterW * 0.78;
  const shakeDecay = progress < 0.24 ? 1 - progress / 0.24 : 0;
  const tremorX = Math.sin(progress * 145) * 3.4 * shakeDecay;
  const tremorY = Math.cos(progress * 120) * 1.8 * shakeDecay;

  ctx.save();
  ctx.globalAlpha = craterFade * Math.min(1, 0.52 + shatterT * 0.65);
  ctx.drawImage(
    craterSprite,
    sp.x + tremorX - craterW * 0.5,
    sp.y + tremorY - craterH * 0.52,
    craterW,
    craterH,
  );
  ctx.restore();

  // 2. Brief warm amber-gold slam flash directly in the fractured pit
  if (progress < 0.22) {
    const flashT = progress / 0.22;
    const flashAlpha = (1 - flashT) * 0.62;
    const flashRx = radiusPx * (0.42 + flashT * 0.52);
    const flashRy = flashRx * 0.68;
    const grad = ctx.createRadialGradient(
      sp.x,
      sp.y,
      flashRx * 0.08,
      sp.x,
      sp.y,
      flashRx,
    );
    grad.addColorStop(0, `rgba(254, 240, 138, ${flashAlpha})`);
    grad.addColorStop(0.55, `rgba(245, 158, 11, ${flashAlpha * 0.68})`);
    grad.addColorStop(1, "rgba(180, 83, 9, 0)");
    ctx.save();
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, flashRx, flashRy, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 3. One single massive expanding earthquake shockwave ring from the center outward
  const waveStart = 0.08;
  const waveEnd = 0.78;
  if (progress >= waveStart && progress <= waveEnd) {
    const waveT = (progress - waveStart) / (waveEnd - waveStart);
    const waveEase = 1 - (1 - waveT) ** 2.3;
    const waveFadeIn = Math.min(1, waveT / 0.12);
    const waveFadeOut =
      waveT > 0.62 ? Math.max(0, 1 - (waveT - 0.62) / 0.38) : 1;
    const waveAlpha = waveFadeIn * waveFadeOut * 0.98;
    const waveRadius = radiusPx * (0.38 + waveEase * 1.72);
    const waveW = waveRadius * 2.24;

    ctx.save();
    if (waveSprite) {
      ctx.globalAlpha = waveAlpha;
      ctx.translate(sp.x, sp.y);
      ctx.scale(1, 0.72);
      ctx.rotate(seed * 0.25 + waveEase * 0.26);
      ctx.drawImage(waveSprite, -waveW * 0.5, -waveW * 0.5, waveW, waveW);
    } else {
      ctx.globalAlpha = waveAlpha * 0.85;
      ctx.strokeStyle = "#d6c4a0";
      ctx.lineWidth = Math.max(6, 16 * (1 - waveT * 0.55));
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y, waveRadius, waveRadius * 0.72, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 4. Flying weathered stone chips, moss flecks, and glowing amber rune sparks
  const debrisEnd = 0.74;
  if (progress > 0.03 && progress < debrisEnd) {
    const dt = (progress - 0.03) / (debrisEnd - 0.03);
    const chipAlpha = (1 - dt) * 0.94;
    const chipCount = 10;
    for (let i = 0; i < chipCount; i += 1) {
      const angle = (i / chipCount) * Math.PI * 2 + seed * 0.41;
      const travel = radiusPx * (0.32 + dt * (0.92 + (i % 3) * 0.16));
      const arcLift =
        Math.sin(dt * Math.PI) * radiusPx * (0.28 + (i % 2) * 0.14);
      const cx = sp.x + Math.cos(angle) * travel;
      const cy = sp.y + Math.sin(angle) * travel * 0.62 - arcLift;

      ctx.save();
      ctx.globalAlpha = chipAlpha;
      ctx.translate(cx, cy);
      ctx.rotate(angle + dt * (i % 2 === 0 ? 4.2 : -4.2));
      if (i % 3 === 0) {
        // Warm amber rune spark matching Stone Colossus's belt
        ctx.fillStyle = "#fbbf24";
        ctx.beginPath();
        ctx.arc(0, 0, 3.6 * (1 - dt * 0.35), 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Angular mossy stone chunk
        const size = (6.5 + (i % 3) * 2.4) * (1 - dt * 0.28);
        ctx.fillStyle = i % 4 === 1 ? "#849b5f" : "#8c7d68";
        ctx.strokeStyle = "#2b2520";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(size, -size * 0.25);
        ctx.lineTo(size * 0.3, size * 0.72);
        ctx.lineTo(-size * 0.78, size * 0.42);
        ctx.lineTo(-size * 0.62, -size * 0.62);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}

/**
 * Draws a branching golden-violet fungal offshoot tendril shooting sideways out
 * of Fungal Passage to plant a Seed using the hand-painted `mycelium-offshoot-branch`
 * sprite revealed progressively from root anchor to glowing tip.
 * @param ctx - Canvas 2D rendering context
 * @param sp - Root anchor along the burrow tunnel in screen coordinates
 * @param worldAngleRad - Direction toward the dropped Seed
 * @param lengthUnits - Branch length in world units
 * @param ppu - Pixels per world unit
 * @param progress - Normalized effect progress (`0..1`)
 */
export function drawMyceliumOffshootBranch(
  ctx: CanvasRenderingContext2D,
  sp: GridPoint,
  worldAngleRad: number,
  lengthUnits: number,
  ppu: number,
  progress: number,
): void {
  const branchSprite = getAbilityVfxImage("mycelium-offshoot-branch");
  const lenPx = Math.max(36, lengthUnits * ppu * 1.15);
  const thickPx = Math.max(40, ppu * 1.25);
  const growT = Math.min(1, progress / 0.22);
  const growEase = 1 - (1 - growT) ** 3;
  const fade = progress > 0.52 ? Math.max(0, 1 - (progress - 0.52) / 0.48) : 1;
  const screenAngle = -worldAngleRad;

  ctx.save();
  ctx.translate(sp.x, sp.y);
  ctx.rotate(screenAngle);

  // Soft bioluminescent bed glowing under the extending painted root tendril
  const glowGrad = ctx.createLinearGradient(0, 0, lenPx * growEase, 0);
  glowGrad.addColorStop(0, `rgba(168, 85, 247, ${fade * 0.22})`);
  glowGrad.addColorStop(0.7, `rgba(251, 191, 36, ${fade * 0.2})`);
  glowGrad.addColorStop(1, "rgba(251, 191, 36, 0)");
  ctx.fillStyle = glowGrad;
  ctx.fillRect(0, -thickPx * 0.34, lenPx * growEase, thickPx * 0.68);

  if (branchSprite) {
    // Progressive clip reveal left→right so the root genuinely grows outward without squashing
    ctx.beginPath();
    ctx.rect(-6, -thickPx * 0.6, lenPx * growEase + 14, thickPx * 1.2);
    ctx.clip();
    ctx.globalAlpha = fade * 0.98;
    ctx.drawImage(branchSprite, -4, -thickPx * 0.5, lenPx + 10, thickPx);
  }
  ctx.restore();
}

/**
 * Draws a fading royal mycelium fairy-ring decal on the ground (e.g. Fungal Passage emergence).
 * @param ctx - Canvas 2D rendering context
 * @param courtSprite - Decoded `evo-mycelium-court` sprite (optional while decoding)
 * @param sp - Screen-space center
 * @param radiusUnits - Radius in world units
 * @param ppu - Pixels per world unit
 * @param progress - Normalized effect progress (`0..1`)
 */
export function drawMyceliumCourtBurst(
  ctx: CanvasRenderingContext2D,
  courtSprite: CanvasImageSource | null,
  sp: GridPoint,
  radiusUnits: number,
  ppu: number,
  progress: number,
): void {
  const rx = Math.max(42, radiusUnits * ppu);
  const ry = rx * 0.72;
  const openT = Math.min(1, progress / 0.24);
  const openEase = 1 - (1 - openT) ** 3;
  const fade = progress > 0.55 ? Math.max(0, 1 - (progress - 0.55) / 0.45) : 1;
  const waveImg = getEvolutionVfxImage("evo-mycelium-wave");

  ctx.save();
  drawGroundGlow(
    ctx,
    sp.x,
    sp.y,
    rx * (0.5 + openEase * 0.65),
    ry * (0.5 + openEase * 0.65),
    "251, 191, 36",
    fade * 0.28,
  );
  if (courtSprite) {
    ctx.globalAlpha = fade * 0.94;
    ctx.drawImage(
      courtSprite,
      sp.x - rx * (0.35 + openEase * 0.65),
      sp.y - ry * (0.35 + openEase * 0.65),
      rx * 2 * (0.35 + openEase * 0.65),
      ry * 2 * (0.35 + openEase * 0.65),
    );
  }
  if (waveImg && progress < 0.75) {
    const waveT = progress / 0.75;
    const wrx = rx * (0.48 + waveT * 0.85);
    const wry = ry * (0.48 + waveT * 0.85);
    ctx.globalAlpha = (1 - waveT) * 0.88;
    ctx.drawImage(waveImg, sp.x - wrx, sp.y - wry, wrx * 2, wry * 2);
  }
  ctx.restore();
}

/**
 * Draws one royal chestnut mushroom eruption (`evo-mycelium-bloom`) with squash-and-stretch
 * pop-up, golden-violet ground flash, hand-painted shockwave ring, and soft glowing spore motes.
 * @param ctx - Canvas 2D rendering context
 * @param bloomSprite - Decoded `evo-mycelium-bloom` sprite (optional while decoding)
 * @param sp - Screen-space anchor
 * @param radiusUnits - Burst radius in world units
 * @param ppu - Pixels per world unit
 * @param progress - Normalized effect progress (`0..1`)
 * @param seed - Deterministic visual seed
 */
export function drawMyceliumBloomBurst(
  ctx: CanvasRenderingContext2D,
  bloomSprite: CanvasImageSource | null,
  sp: GridPoint,
  radiusUnits: number,
  ppu: number,
  progress: number,
  seed: number,
): void {
  const baseSize = Math.max(76, radiusUnits * ppu * 1.48);
  const popT = Math.min(1, progress / 0.16);
  const overshoot = 1 + Math.sin(popT * Math.PI) * 0.18;
  const scaleY = (0.28 + popT * 0.72) * overshoot;
  const scaleX = 0.78 + popT * 0.22;
  const fade = progress > 0.56 ? Math.max(0, 1 - (progress - 0.56) / 0.44) : 1;
  const waveImg = getEvolutionVfxImage("evo-mycelium-wave");

  ctx.save();
  // Warm golden-purple burst bed underneath the erupting mushroom cluster
  const flashRx = Math.max(36, radiusUnits * ppu * (0.72 + progress * 0.45));
  drawGroundGlow(
    ctx,
    sp.x,
    sp.y + 4,
    flashRx,
    flashRx * 0.58,
    "251, 191, 36",
    fade * Math.max(0.16, 0.48 * (1 - progress * 0.7)),
  );

  // Hand-painted expanding golden mycelium wave ring on eruption
  if (waveImg && progress < 0.68) {
    const waveT = progress / 0.68;
    const wrx = flashRx * (0.45 + waveT * 0.85);
    const wry = wrx * 0.58;
    ctx.save();
    ctx.globalAlpha = (1 - waveT) * 0.82;
    ctx.drawImage(waveImg, sp.x - wrx, sp.y + 4 - wry, wrx * 2, wry * 2);
    ctx.restore();
  }

  if (bloomSprite) {
    ctx.save();
    ctx.translate(sp.x, sp.y + baseSize * 0.12);
    if (Math.sin(seed * 3.7) < 0) ctx.scale(-1, 1);
    ctx.scale(scaleX, scaleY);
    ctx.globalAlpha = fade;
    ctx.drawImage(
      bloomSprite,
      -baseSize * 0.5,
      -baseSize * 0.9,
      baseSize,
      baseSize,
    );
    ctx.restore();
  }

  // Soft glowing golden spore motes rising upward off the caps
  for (let i = 0; i < 5; i += 1) {
    const ang = seed + (i / 5) * Math.PI * 2;
    const spread = baseSize * (0.14 + progress * 0.42) * (0.7 + (i % 2) * 0.35);
    const wx = sp.x + Math.cos(ang) * spread;
    const wy = sp.y - baseSize * (0.18 + progress * 0.62) - (i % 3) * 9;
    const wR = Math.max(4, (1 - progress * 0.45) * 9.5);
    const grad = ctx.createRadialGradient(wx, wy, 0, wx, wy, wR);
    grad.addColorStop(0, `rgba(254, 249, 195, ${fade * 0.8})`);
    grad.addColorStop(0.45, `rgba(251, 191, 36, ${fade * 0.36})`);
    grad.addColorStop(1, "rgba(168, 85, 247, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(wx, wy, wR, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draws one of Tectonic Rupture's painted golden fault lines (`evo-tectonic-line`):
 * rapidly snaps outward from the caster to full length over the first ~0.16s,
 * pulses bright golden-amber with tension glow while primed, and then cools and
 * fades cleanly beneath the erupting crystal blasts.
 * @param ctx - Canvas 2D rendering context
 * @param lineSprite - Decoded `evo-tectonic-line` sprite (optional while decoding)
 * @param sp - Line start anchor in screen coordinates
 * @param worldAngleRad - World-space direction angle in radians
 * @param lengthUnits - Line length in world units
 * @param widthUnits - Visual line thickness in world units
 * @param ppu - Pixels per world unit
 * @param progress - Normalized effect progress (`0..1`)
 * @param durationSeconds - Total effect duration in seconds
 */
export function drawTectonicFaultLine(
  ctx: CanvasRenderingContext2D,
  lineSprite: CanvasImageSource | null,
  sp: GridPoint,
  worldAngleRad: number,
  lengthUnits: number,
  widthUnits: number,
  ppu: number,
  progress: number,
  durationSeconds: number,
): void {
  const lengthPx = Math.max(80, lengthUnits * ppu);
  const thicknessPx = Math.max(46, widthUnits * ppu);
  const ageSeconds = progress * durationSeconds;
  // Snap smoothly outward along the lane immediately on press
  const revealT = Math.min(1, ageSeconds / 0.16);
  const revealEase = 1 - (1 - revealT) ** 3;
  // Fade gracefully after the explosions finish ripping down the line
  const fade = progress > 0.72 ? Math.max(0, 1 - (progress - 0.72) / 0.28) : 1;
  // Intense amber pulse right before detonation (~0.45s..0.7s)
  const primeWindow =
    ageSeconds >= 0.16 && ageSeconds <= 0.75
      ? 0.55 + Math.sin(ageSeconds * 34) * 0.45
      : 0.25;
  const shakeDecay = ageSeconds > 0.3 && ageSeconds < 0.7 ? 1 : 0;
  const tremorY = Math.sin(ageSeconds * 110) * 1.9 * shakeDecay;

  ctx.save();
  ctx.translate(sp.x, sp.y);
  ctx.rotate(-worldAngleRad);
  // Clip to the painted length so the fault line genuinely streaks out along the ground
  ctx.beginPath();
  ctx.rect(
    -12,
    -thicknessPx * 0.9,
    lengthPx * revealEase + 24,
    thicknessPx * 1.8,
  );
  ctx.clip();

  // Warm glowing golden telegraph bed directly underneath the cracked slabs
  const glowAlpha = fade * (0.28 + primeWindow * 0.36);
  const glowGrad = ctx.createLinearGradient(
    0,
    -thicknessPx * 0.45,
    0,
    thicknessPx * 0.45,
  );
  glowGrad.addColorStop(0, "rgba(245, 158, 11, 0)");
  glowGrad.addColorStop(0.5, `rgba(253, 224, 71, ${glowAlpha})`);
  glowGrad.addColorStop(1, "rgba(245, 158, 11, 0)");
  ctx.fillStyle = glowGrad;
  ctx.fillRect(0, -thicknessPx * 0.45, lengthPx, thicknessPx * 0.9);

  if (lineSprite) {
    ctx.globalAlpha = fade * Math.min(1, 0.72 + revealT * 0.35);
    ctx.drawImage(
      lineSprite,
      0,
      tremorY - thicknessPx * 0.5,
      lengthPx,
      thicknessPx,
    );
  } else {
    // Crisp procedural fallback before texture decodes
    ctx.globalAlpha = fade * 0.9;
    ctx.strokeStyle = "#2b2520";
    ctx.lineWidth = Math.max(10, thicknessPx * 0.24);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, tremorY);
    ctx.lineTo(lengthPx, tremorY);
    ctx.stroke();

    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = Math.max(4, thicknessPx * 0.1);
    ctx.beginPath();
    ctx.moveTo(0, tremorY);
    ctx.lineTo(lengthPx, tremorY);
    ctx.stroke();
  }

  // Bright traveling spark front racing down the line as it paints
  if (revealT < 1) {
    const tipX = lengthPx * revealEase;
    ctx.globalAlpha = (1 - revealT * 0.4) * 0.95;
    ctx.fillStyle = "#fffbeb";
    ctx.beginPath();
    ctx.arc(tipX, 0, Math.max(10, thicknessPx * 0.22), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draws one golden-amber crystal tectonic explosion (`evo-tectonic-burst`)
 * blasting straight up out of a painted fault line with a brief ground shock
 * ring, base flash, and flying crystal/stone debris.
 * @param ctx - Canvas 2D rendering context
 * @param burstSprite - Decoded `evo-tectonic-burst` sprite (optional while decoding)
 * @param sp - Explosion center in screen coordinates
 * @param radius - Blast radius in world units
 * @param ppu - Pixels per world unit
 * @param progress - Normalized effect progress (`0..1`)
 * @param seed - Deterministic offset for rubble/spark trajectories
 */
export function drawTectonicExplosionBurst(
  ctx: CanvasRenderingContext2D,
  burstSprite: CanvasImageSource | null,
  sp: GridPoint,
  radius: number,
  ppu: number,
  progress: number,
  seed: number,
): void {
  const radiusPx = Math.max(36, radius * ppu);
  const riseT = Math.min(1, progress / 0.18);
  const riseEase = 1 - (1 - riseT) ** 3.2;
  const fadeStart = 0.56;
  const fade =
    progress > fadeStart
      ? Math.max(0, 1 - (progress - fadeStart) / (1 - fadeStart))
      : 1;

  // 1. Expanding golden dust-shock ground ring at the eruption base
  if (progress < 0.65) {
    const ringT = progress / 0.65;
    const ringEase = 1 - (1 - ringT) ** 2.4;
    const rx = radiusPx * (0.4 + ringEase * 1.15);
    const ry = rx * 0.58;
    ctx.save();
    ctx.globalAlpha = (1 - ringT) * 0.85;
    ctx.strokeStyle = "#fde047";
    ctx.lineWidth = Math.max(2, 6 * (1 - ringT * 0.65));
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y + 4, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 2. Brief blazing golden flash directly inside the eruption vent
  if (progress < 0.25) {
    const flashT = progress / 0.25;
    const flashR = radiusPx * (0.55 + flashT * 0.5);
    const grad = ctx.createRadialGradient(
      sp.x,
      sp.y - flashR * 0.18,
      flashR * 0.08,
      sp.x,
      sp.y,
      flashR,
    );
    grad.addColorStop(0, `rgba(255, 251, 235, ${(1 - flashT) * 0.92})`);
    grad.addColorStop(0.5, `rgba(251, 191, 36, ${(1 - flashT) * 0.62})`);
    grad.addColorStop(1, "rgba(180, 83, 9, 0)");
    ctx.save();
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, flashR, flashR * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 3. Upward-blasting golden crystal eruption sprite
  const spriteW = radiusPx * 2.28 * (0.72 + riseEase * 0.36);
  const spriteH = spriteW * (0.48 + riseEase * 0.64);
  const jitterX =
    progress < 0.22
      ? Math.sin(progress * 150 + seed) * 3.5 * (1 - progress / 0.22)
      : 0;
  ctx.save();
  ctx.globalAlpha = fade;
  if (burstSprite) {
    ctx.drawImage(
      burstSprite,
      sp.x + jitterX - spriteW * 0.5,
      sp.y - spriteH * 0.76,
      spriteW,
      spriteH,
    );
  } else {
    ctx.fillStyle = "#f59e0b";
    ctx.beginPath();
    ctx.moveTo(sp.x - radiusPx * 0.55, sp.y);
    ctx.lineTo(sp.x, sp.y - radiusPx * 1.45 * riseEase);
    ctx.lineTo(sp.x + radiusPx * 0.55, sp.y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // 4. Extra flying crystal glints & mossy rubble chunks for juicy punch
  if (progress > 0.04 && progress < 0.76) {
    const dt = (progress - 0.04) / 0.72;
    const count = 8;
    for (let i = 0; i < count; i += 1) {
      const ang = (i / count) * Math.PI * 2 + seed * 0.51;
      const dist = radiusPx * (0.28 + dt * 0.96);
      const lift = Math.sin(dt * Math.PI) * radiusPx * (0.58 + (i % 2) * 0.28);
      const px = sp.x + Math.cos(ang) * dist;
      const py = sp.y + Math.sin(ang) * dist * 0.42 - lift;
      ctx.save();
      ctx.globalAlpha = (1 - dt) * 0.92;
      ctx.translate(px, py);
      ctx.rotate(ang + dt * 4);
      if (i % 2 === 0) {
        ctx.fillStyle = "#fde047";
        ctx.beginPath();
        ctx.moveTo(0, -6);
        ctx.lineTo(4, 0);
        ctx.lineTo(0, 6);
        ctx.lineTo(-4, 0);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = "#7c6e5b";
        ctx.strokeStyle = "#2b2520";
        ctx.lineWidth = 1.4;
        ctx.fillRect(-4, -4, 8, 8);
        ctx.strokeRect(-4, -4, 8, 8);
      }
      ctx.restore();
    }
  }
}

/**
 * Draws the colossal Tectonic Monarch landing impact sequence (`monolith-crash-*`):
 * a brief sky-drop shock column, shattering amber-rune bedrock crater, racing radial
 * fissures, 4 staggered ground-heave rippling earthquake waves (plus hopping soil
 * pebbles as each ripple crosses them), billowing dust puffs, and flying mossy boulders.
 * @param ctx - Canvas 2D rendering context
 * @param craterSprite - Decoded `evo-quake-crater` sprite (optional while decoding)
 * @param waveSprite - Decoded `evo-quake-wave` sprite (optional while decoding)
 * @param sp - Slam center in screen coordinates
 * @param radius - Inner slam radius in world units
 * @param ppu - Pixels per world unit
 * @param progress - Normalized effect progress (`0..1`)
 * @param seed - Deterministic offset for fissures, ripples, and boulders
 */
export function drawMonolithCrashVfx(
  ctx: CanvasRenderingContext2D,
  craterSprite: CanvasImageSource | null,
  waveSprite: CanvasImageSource | null,
  sp: GridPoint,
  radius: number,
  ppu: number,
  progress: number,
  seed: number,
): void {
  const radiusPx = Math.max(42, radius * ppu);
  const fadeStart = 0.72;
  const craterFade =
    progress > fadeStart
      ? Math.max(0, 1 - (progress - fadeStart) / (1 - fadeStart))
      : 1;
  const shakeDecay = progress < 0.28 ? 1 - progress / 0.28 : 0;
  const tremorX = Math.sin(progress * 175) * 5.2 * shakeDecay;
  const tremorY = Math.cos(progress * 140) * 2.8 * shakeDecay;

  // 1. Sky-drop meteor impact column slamming down from the top of the screen
  if (progress < 0.18) {
    const colT = progress / 0.18;
    const colAlpha = (1 - colT) ** 1.4 * 0.78;
    const colW = radiusPx * (0.68 + colT * 0.42);
    const colGrad = ctx.createLinearGradient(
      sp.x,
      sp.y - Math.max(420, radiusPx * 3.8),
      sp.x,
      sp.y,
    );
    colGrad.addColorStop(0, "rgba(254, 240, 138, 0)");
    colGrad.addColorStop(0.5, `rgba(251, 191, 36, ${colAlpha * 0.45})`);
    colGrad.addColorStop(1, `rgba(255, 251, 235, ${colAlpha})`);
    ctx.save();
    ctx.fillStyle = colGrad;
    ctx.fillRect(
      sp.x - colW * 0.5,
      sp.y - Math.max(420, radiusPx * 3.8),
      colW,
      Math.max(420, radiusPx * 3.8),
    );
    ctx.restore();
  }

  // 2. Racing radial tectonic fissure cracks tearing outward from the crater
  const fissureEnd = 0.9;
  if (progress < fissureEnd) {
    const crackGrow = Math.min(1, progress / 0.2);
    const crackEase = 1 - (1 - crackGrow) ** 3;
    const crackFade =
      progress > 0.6
        ? Math.max(0, 1 - (progress - 0.6) / (fissureEnd - 0.6))
        : 1;
    const fissureCount = 7;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (let i = 0; i < fissureCount; i += 1) {
      const baseAngle = (i / fissureCount) * Math.PI * 2 + seed * 0.37;
      const reach =
        radiusPx * (1.15 + ((i * 19) % 7) * 0.08) * (0.28 + crackEase * 0.9);
      const pts: GridPoint[] = [];
      const segs = 4;
      for (let s = 0; s <= segs; s += 1) {
        const frac = s / segs;
        const jitter =
          s === 0 ? 0 : Math.sin(seed * 3.1 + i * 5.7 + s * 4.3) * 0.22;
        const ang = baseAngle + jitter * (0.4 + frac * 0.5);
        pts.push({
          x: sp.x + tremorX + Math.cos(ang) * reach * frac,
          y: sp.y + tremorY + Math.sin(ang) * reach * frac * 0.66,
        });
      }
      ctx.globalAlpha = crackFade * 0.88;
      ctx.strokeStyle = "#2b2520";
      ctx.lineWidth = Math.max(3, 6.2 - progress * 2.2);
      ctx.beginPath();
      for (let idx = 0; idx < pts.length; idx += 1) {
        const pt = pts[idx];
        if (!pt) continue;
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.stroke();

      // Glowing amber core seam pulsing inside each crack
      ctx.globalAlpha = crackFade * (progress < 0.35 ? 0.9 : 0.45);
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = Math.max(1.2, 2.4 * (1 - progress * 0.65));
      ctx.beginPath();
      for (let idx = 0; idx < pts.length; idx += 1) {
        const pt = pts[idx];
        if (!pt) continue;
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3. Colossal shattered bedrock crater beneath the Monarch
  const shatterT = Math.min(1, progress / 0.12);
  const shatterEase = 1 - (1 - shatterT) ** 3;
  const craterScale = 0.4 + shatterEase * 0.72;
  const craterW = radiusPx * 2.28 * craterScale;
  const craterH = craterW * 0.74;
  ctx.save();
  ctx.globalAlpha = craterFade * Math.min(1, 0.6 + shatterT * 0.55);
  if (craterSprite) {
    ctx.drawImage(
      craterSprite,
      sp.x + tremorX - craterW * 0.5,
      sp.y + tremorY - craterH * 0.52,
      craterW,
      craterH,
    );
  } else {
    ctx.fillStyle = "rgba(68, 56, 44, 0.72)";
    ctx.strokeStyle = "#2b2520";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(
      sp.x + tremorX,
      sp.y + tremorY,
      craterW * 0.45,
      craterH * 0.44,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // 4. Blinding golden-amber slam flash in the pit
  if (progress < 0.24) {
    const flashT = progress / 0.24;
    const flashAlpha = (1 - flashT) ** 1.2 * 0.85;
    const flashRx = radiusPx * (0.48 + flashT * 0.72);
    const flashRy = flashRx * 0.66;
    const grad = ctx.createRadialGradient(
      sp.x,
      sp.y,
      flashRx * 0.06,
      sp.x,
      sp.y,
      flashRx,
    );
    grad.addColorStop(0, `rgba(255, 251, 235, ${flashAlpha})`);
    grad.addColorStop(0.42, `rgba(251, 191, 36, ${flashAlpha * 0.78})`);
    grad.addColorStop(1, "rgba(180, 83, 9, 0)");
    ctx.save();
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, flashRx, flashRy, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 5. Four staggered tectonic ground-heave ripple waves rolling far outward
  const rippleConfigs = [
    { end: 0.56, maxMult: 1.55, start: 0.02, strength: 1.0 },
    { end: 0.72, maxMult: 1.92, start: 0.11, strength: 0.85 },
    { end: 0.86, maxMult: 2.24, start: 0.22, strength: 0.68 },
    { end: 0.98, maxMult: 2.48, start: 0.34, strength: 0.5 },
  ];
  for (let wIdx = 0; wIdx < rippleConfigs.length; wIdx += 1) {
    const cfg = rippleConfigs[wIdx];
    if (!cfg || progress < cfg.start || progress > cfg.end) continue;
    const waveT = (progress - cfg.start) / (cfg.end - cfg.start);
    const waveEase = 1 - (1 - waveT) ** 2.25;
    const fadeIn = Math.min(1, waveT / 0.1);
    const fadeOut = waveT > 0.52 ? Math.max(0, 1 - (waveT - 0.52) / 0.48) : 1;
    const waveAlpha = fadeIn * fadeOut * cfg.strength;
    const waveRadius = radiusPx * (0.34 + waveEase * cfg.maxMult);
    const waveAspect = 0.66;
    const ry = waveRadius * waveAspect;

    // Dark soil trough shadow just behind the heaving ridge for real 3D ground-ripple depth
    ctx.save();
    ctx.globalAlpha = waveAlpha * 0.42;
    ctx.strokeStyle = "#3f3224";
    ctx.lineWidth = Math.max(4, (14 - wIdx * 2) * (1 - waveT * 0.5));
    ctx.beginPath();
    ctx.ellipse(
      sp.x + tremorX * 0.35,
      sp.y + tremorY * 0.35 + 3,
      waveRadius * 0.96,
      ry * 0.96,
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();

    // Raised dusty earth crest ring
    ctx.globalAlpha = waveAlpha * 0.7;
    ctx.strokeStyle = "#dfd2b5";
    ctx.lineWidth = Math.max(3, (10 - wIdx * 1.5) * (1 - waveT * 0.45));
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, waveRadius, ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Leading amber seismic energy pulse riding the crest
    ctx.globalAlpha = waveAlpha * 0.9;
    ctx.strokeStyle = wIdx === 0 ? "#fde047" : "#f59e0b";
    ctx.lineWidth = Math.max(1.8, (5.5 - wIdx * 0.8) * (1 - waveT * 0.62));
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, waveRadius * 1.03, ry * 1.03, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Hand-drawn `evo-quake-wave` sprite rippling smoothly on the first two waves
    if (waveSprite && wIdx < 2) {
      const spriteW = waveRadius * 2.16;
      ctx.globalAlpha = waveAlpha * (wIdx === 0 ? 0.92 : 0.62);
      ctx.translate(sp.x, sp.y);
      ctx.scale(1, waveAspect + 0.04);
      ctx.rotate(seed * 0.3 + wIdx * 1.2 + waveEase * 0.28);
      ctx.drawImage(
        waveSprite,
        -spriteW * 0.5,
        -spriteW * 0.5,
        spriteW,
        spriteW,
      );
    }
    ctx.restore();

    // Hopping soil pebbles kicked straight up right along the rolling ripple crest
    if (wIdx < 3) {
      const pebbleCount = 8;
      const hopLift = Math.sin(waveT * Math.PI) * (18 - wIdx * 4);
      ctx.save();
      ctx.globalAlpha = waveAlpha * 0.88;
      for (let p = 0; p < pebbleCount; p += 1) {
        const pAngle =
          (p / pebbleCount) * Math.PI * 2 + wIdx * 0.42 + seed * 0.29;
        const px = sp.x + Math.cos(pAngle) * waveRadius;
        const py =
          sp.y + Math.sin(pAngle) * ry - hopLift * (0.65 + (p % 2) * 0.55);
        const sz = (3.4 + (p % 3) * 1.2) * (1 - waveT * 0.35);
        ctx.fillStyle = p % 3 === 0 ? "#849b5f" : "#6b5d4d";
        ctx.beginPath();
        ctx.arc(px, py, sz, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // 6. Heavy billowing dust puffs + flying mossy boulders + amber rune sparks
  const debrisEnd = 0.82;
  if (progress > 0.02 && progress < debrisEnd) {
    const dt = (progress - 0.02) / (debrisEnd - 0.02);
    const chipAlpha = (1 - dt) * 0.96;

    // Billowing earthen dust cloud ring around crater rim
    const puffCount = 10;
    for (let i = 0; i < puffCount; i += 1) {
      const ang = (i / puffCount) * Math.PI * 2 + seed * 0.19;
      const dist = radiusPx * (0.48 + dt * 0.82);
      const puffR = radiusPx * (0.14 + (1 - dt) * 0.11);
      ctx.save();
      ctx.globalAlpha = (1 - dt) * 0.38;
      ctx.fillStyle = i % 2 === 0 ? "#e7dfd1" : "#cfc2aa";
      ctx.beginPath();
      ctx.arc(
        sp.x + Math.cos(ang) * dist,
        sp.y + Math.sin(ang) * dist * 0.62 - dt * 22,
        puffR,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.restore();
    }

    // Arcing mossy boulders and bright rune sparks
    const chunkCount = 14;
    for (let i = 0; i < chunkCount; i += 1) {
      const angle = (i / chunkCount) * Math.PI * 2 + seed * 0.43;
      const travel = radiusPx * (0.34 + dt * (1.08 + (i % 3) * 0.2));
      const arcLift =
        Math.sin(dt * Math.PI) * radiusPx * (0.48 + (i % 3) * 0.16);
      const cx = sp.x + Math.cos(angle) * travel;
      const cy = sp.y + Math.sin(angle) * travel * 0.62 - arcLift;

      ctx.save();
      ctx.globalAlpha = chipAlpha;
      ctx.translate(cx, cy);
      ctx.rotate(angle + dt * (i % 2 === 0 ? 5.2 : -4.8));
      if (i % 3 === 0) {
        ctx.fillStyle = "#fde047";
        ctx.beginPath();
        ctx.arc(0, 0, 4.4 * (1 - dt * 0.35), 0, Math.PI * 2);
        ctx.fill();
      } else {
        const size = (8 + (i % 3) * 3.1) * (1 - dt * 0.24);
        ctx.fillStyle = i % 4 === 1 ? "#6f8e48" : "#7c6e5b";
        ctx.strokeStyle = "#2b2520";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(size, -size * 0.28);
        ctx.lineTo(size * 0.35, size * 0.78);
        ctx.lineTo(-size * 0.82, size * 0.46);
        ctx.lineTo(-size * 0.66, -size * 0.68);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}

/**
 * Draws the live ground-plane targeting arc, sliding crater preview ring (while
 * holding Space to extend distance), and looming landing shadow (while airborne)
 * for Tectonic Monarch's Monolith Crash leap.
 * @param ctx - Canvas 2D rendering context
 * @param leap - Active `LeapState`
 * @param camera - Active follow camera
 * @param width - Viewport width in CSS pixels
 * @param height - Viewport height in CSS pixels
 * @param timeSeconds - Monotonic animation clock in seconds
 */
export function drawMonolithLeapGroundOverlay(
  ctx: CanvasRenderingContext2D,
  leap: LeapState | null | undefined,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  if (
    !leap?.active ||
    (leap.visualTheme !== "monolith" && leap.visualTheme !== "phoenix")
  ) {
    return;
  }
  const isPhoenix = leap.visualTheme === "phoenix";
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const fromSp = worldToScreen(leap.from, camera, width, height);
  const impactWorld = isPhoenix ? (leap.impactPoint ?? leap.to) : leap.to;
  const toSp = worldToScreen(impactWorld, camera, width, height);
  const slideEndSp = worldToScreen(leap.to, camera, width, height);
  const chargeRatio = Math.min(1, Math.max(0, leap.chargeRatio ?? 0));
  const rx = Math.max(24, leap.slamRadius * ppu);
  const ry = rx * 0.66;

  // Color warms smoothly from verdant green -> amber -> blazing tectonic gold (or fiery phoenix palette)
  let accent = isPhoenix ? "#f97316" : "#22c55e";
  if (chargeRatio >= 0.85) accent = isPhoenix ? "#bae6fd" : "#fde047";
  else if (chargeRatio >= 0.35) accent = isPhoenix ? "#fde047" : "#f59e0b";

  if (leap.charging) {
    // 1. Ground tension ripple beneath the crouching caster
    const pulse = (timeSeconds * (2.4 + chargeRatio * 2.2)) % 1;
    ctx.save();
    ctx.globalAlpha = (1 - pulse) * (0.45 + chargeRatio * 0.35);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.6 + chargeRatio * 2;
    ctx.beginPath();
    ctx.ellipse(
      fromSp.x,
      fromSp.y + 4,
      ppu * (0.7 + pulse * (0.8 + chargeRatio * 0.7)),
      ppu * (0.44 + pulse * (0.5 + chargeRatio * 0.4)),
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();

    // 2. High parabolic dotted trajectory stretching upward from player -> impact circle
    const arcLiftPx = (140 + chargeRatio * 260) * camera.zoom;
    const midX = isPhoenix
      ? fromSp.x + (toSp.x - fromSp.x) * 0.28
      : (fromSp.x + toSp.x) * 0.5;
    const midY = Math.min(fromSp.y, toSp.y) - arcLiftPx;
    ctx.globalAlpha = 0.72 + chargeRatio * 0.24;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3 + chargeRatio * 1.4;
    ctx.setLineDash([10, 8]);
    ctx.lineDashOffset = -timeSeconds * 80;
    ctx.beginPath();
    ctx.moveTo(fromSp.x, fromSp.y);
    ctx.quadraticCurveTo(midX, midY, toSp.x, toSp.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // 3. Expanding target impact circle preview ring
    let previewFill = "rgba(34, 197, 94, 0.12)";
    if (isPhoenix) {
      previewFill =
        chargeRatio >= 0.85
          ? "rgba(254, 240, 138, 0.2)"
          : "rgba(249, 115, 22, 0.16)";
    } else if (chargeRatio >= 0.85) {
      previewFill = "rgba(253, 224, 71, 0.16)";
    } else if (chargeRatio >= 0.35) {
      previewFill = "rgba(245, 158, 11, 0.14)";
    }
    ctx.fillStyle = previewFill;
    ctx.beginPath();
    ctx.ellipse(toSp.x, toSp.y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // For Phoenix Flight, draw the forward burning slide lane strictly FROM THE CENTER of the circle forward!
    if (isPhoenix) {
      const sdx = slideEndSp.x - toSp.x;
      const sdy = slideEndSp.y - toSp.y;
      const sLen = Math.hypot(sdx, sdy) || 1;
      const ux = sdx / sLen;
      const uy = sdy / sLen;
      const px = -uy;
      const py = ux;
      const laneHalfW = Math.max(24, ppu * (0.95 + chargeRatio * 0.25));
      const laneGrad = ctx.createLinearGradient(
        toSp.x,
        toSp.y,
        slideEndSp.x,
        slideEndSp.y,
      );
      laneGrad.addColorStop(0, "rgba(254, 240, 138, 0.42)");
      laneGrad.addColorStop(0.5, "rgba(249, 115, 22, 0.34)");
      laneGrad.addColorStop(1, "rgba(234, 88, 12, 0.08)");
      ctx.globalAlpha = 0.84;
      ctx.fillStyle = laneGrad;
      ctx.strokeStyle = "#fde047";
      ctx.lineWidth = 2.6;
      ctx.setLineDash([10, 6]);
      ctx.lineDashOffset = -timeSeconds * 95;
      ctx.beginPath();
      ctx.moveTo(toSp.x + px * laneHalfW, toSp.y + py * laneHalfW);
      ctx.lineTo(
        slideEndSp.x + px * laneHalfW * 0.72,
        slideEndSp.y + py * laneHalfW * 0.72,
      );
      ctx.lineTo(slideEndSp.x + ux * 28, slideEndSp.y + uy * 28);
      ctx.lineTo(
        slideEndSp.x - px * laneHalfW * 0.72,
        slideEndSp.y - py * laneHalfW * 0.72,
      );
      ctx.lineTo(toSp.x - px * laneHalfW, toSp.y - py * laneHalfW);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.globalAlpha = 0.88;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3.2;
    ctx.setLineDash([12, 7]);
    ctx.beginPath();
    ctx.ellipse(toSp.x, toSp.y, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Inner charge fill ring closing smoothly as power builds
    ctx.globalAlpha = 0.72;
    ctx.strokeStyle = "#fffbeb";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(
      toSp.x,
      toSp.y,
      rx * (0.28 + chargeRatio * 0.72),
      ry * (0.28 + chargeRatio * 0.72),
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Airborne phase: looming shadow + tightening impact ring at target circle (+ live fire wake STRICTLY from center forward for Phoenix!)
  const progress = Math.min(
    1,
    leap.elapsedSeconds / Math.max(0.05, leap.durationSeconds),
  );
  const descendStart = isPhoenix ? 0.36 : 0.54;
  const descendEnd = isPhoenix ? PHOENIX_TOUCHDOWN_PROGRESS : 1;
  let danger = 0;
  if (progress > descendEnd) {
    danger = 1;
  } else if (progress > descendStart) {
    danger =
      (progress - descendStart) / Math.max(0.01, descendEnd - descendStart);
  }
  ctx.save();
  if (isPhoenix && progress < PHOENIX_TOUCHDOWN_PROGRESS) {
    // Keep the forward slide burn lane softly visible while the Phoenix descends toward the circle
    const sdx = slideEndSp.x - toSp.x;
    const sdy = slideEndSp.y - toSp.y;
    const sLen = Math.hypot(sdx, sdy) || 1;
    const ux = sdx / sLen;
    const uy = sdy / sLen;
    const px = -uy;
    const py = ux;
    const laneHalfW = Math.max(22, ppu * (0.9 + chargeRatio * 0.25));
    ctx.globalAlpha = 0.34 + danger * 0.26;
    ctx.fillStyle = "rgba(249, 115, 22, 0.22)";
    ctx.beginPath();
    ctx.moveTo(toSp.x + px * laneHalfW, toSp.y + py * laneHalfW);
    ctx.lineTo(
      slideEndSp.x + px * laneHalfW * 0.7,
      slideEndSp.y + py * laneHalfW * 0.7,
    );
    ctx.lineTo(slideEndSp.x + ux * 24, slideEndSp.y + uy * 24);
    ctx.lineTo(
      slideEndSp.x - px * laneHalfW * 0.7,
      slideEndSp.y - py * laneHalfW * 0.7,
    );
    ctx.lineTo(toSp.x - px * laneHalfW, toSp.y - py * laneHalfW);
    ctx.closePath();
    ctx.fill();
  }
  if (isPhoenix && progress >= PHOENIX_TOUCHDOWN_PROGRESS) {
    // Hand-drawn rushing flame jet stretching strictly from the center of the impact circle forward
    const slideU = Math.min(
      1,
      (progress - PHOENIX_TOUCHDOWN_PROGRESS) /
        (1 - PHOENIX_TOUCHDOWN_PROGRESS),
    );
    const slideEase = 1 - (1 - slideU) ** 1.45;
    const wakeX = toSp.x + (slideEndSp.x - toSp.x) * slideEase;
    const wakeY = toSp.y + (slideEndSp.y - toSp.y) * slideEase;
    const segDx = wakeX - toSp.x;
    const segDy = wakeY - toSp.y;
    const segLen = Math.hypot(segDx, segDy);
    const segAngle = Math.atan2(segDy, segDx);
    const slideFlameSprite = getEvolutionVfxImage("evo-phoenix-slide-flame");
    drawGroundGlow(
      ctx,
      (toSp.x + wakeX) * 0.5,
      (toSp.y + wakeY) * 0.5,
      Math.max(48, segLen * 0.72),
      Math.max(36, ppu * 1.05),
      "249, 115, 22",
      0.38,
    );
    if (slideFlameSprite && segLen > 8) {
      const jetW = Math.max(ppu * 2.2, segLen * 1.25);
      const jetH = Math.max(ppu * 1.65, ppu * 2.1);
      ctx.save();
      ctx.globalAlpha = 0.94;
      ctx.translate(wakeX, wakeY);
      ctx.rotate(segAngle);
      ctx.drawImage(slideFlameSprite, -jetW * 0.88, -jetH * 0.5, jetW, jetH);
      ctx.restore();
    }
  }
  if (!isPhoenix || progress < PHOENIX_TOUCHDOWN_PROGRESS) {
    ctx.globalAlpha = 0.32 + danger * 0.52;
    ctx.fillStyle = "rgba(31, 41, 55, 0.38)";
    ctx.beginPath();
    ctx.ellipse(
      toSp.x,
      toSp.y,
      rx * (0.25 + danger * 0.55),
      ry * (0.25 + danger * 0.55),
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    let airStroke = danger > 0.45 ? "#f59e0b" : "#22c55e";
    if (isPhoenix) {
      airStroke = danger > 0.35 ? "#fde047" : "#f97316";
    }
    ctx.globalAlpha = 0.55 + danger * 0.42;
    ctx.strokeStyle = airStroke;
    ctx.lineWidth = 2.8 + danger * 1.8;
    ctx.beginPath();
    ctx.ellipse(toSp.x, toSp.y, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Tightening crash bullseye ring snapping inward right as the Phoenix descends onto impactPoint
    if (danger > 0) {
      const innerScale = Math.max(0.12, 1 - danger);
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = isPhoenix ? "#f97316" : "#fde047";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(
        toSp.x,
        toSp.y,
        rx * innerScale,
        ry * innerScale,
        0,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Draws the transformed Phoenix swoop bird sprite while Phoenix Flight is airborne,
 * angled steeply up on takeoff, plunging sharply onto `impactPoint`, and skimming
 * low horizontally forward as it leaves its burning trail.
 * @param ctx - Canvas 2D rendering context
 * @param leap - Active `LeapState` for Phoenix Flight
 * @param playerPos - Live interpolated ground position
 * @param camera - Active world camera
 * @param width - Viewport width in CSS pixels
 * @param height - Viewport height in CSS pixels
 * @param timeSeconds - Monotonic animation clock in seconds
 */
export function drawPhoenixSwoopForm(
  ctx: CanvasRenderingContext2D,
  leap: LeapState,
  playerPos: GridPoint,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const sp = worldToScreen(playerPos, camera, width, height);
  const progress = Math.min(
    1,
    leap.elapsedSeconds / Math.max(0.05, leap.durationSeconds),
  );
  const impactWorld = leap.impactPoint ?? leap.to;
  const slideDx = leap.to.x - impactWorld.x;
  const slideDy = leap.to.y - impactWorld.y;
  const aimDir =
    Math.hypot(slideDx, slideDy) > 0.05
      ? { x: slideDx, y: slideDy }
      : (leap.aimDir ?? { x: 1, y: 0 });
  const facingLeft = aimDir.x < -0.05;
  const liftPx = leap.height * ppu * 0.92;
  const drawX = sp.x;
  const drawY = sp.y - liftPx - ppu * 0.35;

  // Pitch cleanly along the climb, steep downward dive, or low horizontal forward slide
  let pitchRad = 0;
  if (progress < 0.26) {
    pitchRad = -0.68;
  } else if (progress < 0.38) {
    pitchRad = -0.15;
  } else if (progress < PHOENIX_TOUCHDOWN_PROGRESS) {
    pitchRad = 0.72;
  } else {
    pitchRad = 0.08 + Math.sin(timeSeconds * 26) * 0.04;
  }

  const sprite = getEvolutionVfxImage("evo-phoenix-swoop-form");
  const slideFlameSprite = getEvolutionVfxImage("evo-phoenix-slide-flame");
  const isSliding = progress >= PHOENIX_TOUCHDOWN_PROGRESS;
  const flap = 1 + Math.sin(timeSeconds * (isSliding ? 18 : 24)) * 0.06;
  const drawW = Math.max(96, ppu * (isSliding ? 2.85 : 2.55)) * flap;
  const drawH = drawW * (360 / 640);

  // Subtle grounded shadow directly beneath the flying bird
  ctx.save();
  const shadowScale = Math.max(0.32, 1 - leap.height / 14);
  ctx.fillStyle = "rgba(31, 41, 55, 0.28)";
  ctx.beginPath();
  ctx.ellipse(
    sp.x,
    sp.y + ppu * 0.08,
    ppu * 0.72 * shadowScale,
    ppu * 0.34 * shadowScale,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.restore();

  // Blazing golden-orange fiery aura hugging the transformed Phoenix
  ctx.save();
  const auraR = drawW * 0.58;
  const grad = ctx.createRadialGradient(drawX, drawY, 0, drawX, drawY, auraR);
  grad.addColorStop(0, "rgba(254, 240, 138, 0.55)");
  grad.addColorStop(0.55, "rgba(249, 115, 22, 0.28)");
  grad.addColorStop(1, "rgba(186, 230, 253, 0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(drawX, drawY, auraR, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(drawX, drawY);
  if (facingLeft) ctx.scale(-1, 1);
  ctx.rotate(pitchRad);

  // Hand-drawn rushing flame jet wrapping directly behind the diving/sliding Phoenix
  if (slideFlameSprite && progress >= 0.36) {
    const flameW = drawW * (isSliding ? 1.55 : 1.18);
    const flameH = flameW * (320 / 768);
    ctx.save();
    ctx.globalAlpha = isSliding ? 0.94 : 0.72;
    ctx.drawImage(
      slideFlameSprite,
      -flameW * 0.78,
      -flameH * 0.5,
      flameW,
      flameH,
    );
    ctx.restore();
  }

  if (sprite) {
    ctx.drawImage(sprite, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
  } else {
    ctx.fillStyle = "#f97316";
    ctx.strokeStyle = "#263349";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, drawW * 0.42, drawH * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws a pulsing golden skyward indicator at the top edge of the screen whenever
 * Tectonic Monarch launches above the viewport during Monolith Crash.
 * @param ctx - Canvas 2D rendering context
 * @param leap - Active `LeapState`
 * @param camera - Active follow camera
 * @param width - Viewport width in CSS pixels
 * @param height - Viewport height in CSS pixels
 * @param timeSeconds - Monotonic animation clock in seconds
 */
export function drawMonolithLeapSkyIndicator(
  ctx: CanvasRenderingContext2D,
  leap: LeapState | null | undefined,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  if (
    !leap?.active ||
    leap.charging ||
    (leap.visualTheme !== "monolith" && leap.visualTheme !== "phoenix")
  ) {
    return;
  }
  const isPhoenix = leap.visualTheme === "phoenix";
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const progress = leap.elapsedSeconds / Math.max(0.05, leap.durationSeconds);
  const toSp = worldToScreen(leap.to, camera, width, height);
  const horiz = computeLeapHorizontalProgress(
    progress,
    isPhoenix ? "phoenix-swoop" : "sky-crash",
  );
  const fromSp = worldToScreen(leap.from, camera, width, height);
  const airX = Math.max(
    40,
    Math.min(width - 40, fromSp.x + (toSp.x - fromSp.x) * horiz),
  );
  const airY =
    fromSp.y + (toSp.y - fromSp.y) * horiz - leap.height * ppu * 0.92;
  if (airY > -12) return;

  const descending = isPhoenix ? progress > 0.48 : progress > 0.54;
  const pulse = 0.72 + Math.sin(timeSeconds * 18) * 0.28;
  let chevronFill = descending ? "#f59e0b" : "#fde047";
  if (isPhoenix) {
    chevronFill = descending ? "#f97316" : "#fde047";
  }
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.fillStyle = chevronFill;
  ctx.strokeStyle = "#263349";
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  if (descending) {
    // Downward slam chevron as the Monarch begins plunging back onto the screen
    ctx.moveTo(airX, 34);
    ctx.lineTo(airX - 15, 14);
    ctx.lineTo(airX + 15, 14);
  } else {
    // Upward rocket chevron while soaring sky-high
    ctx.moveTo(airX, 12);
    ctx.lineTo(airX - 14, 30);
    ctx.lineTo(airX + 14, 30);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws a pulsing gold/cyan Fated Strike ring beneath the player while
 * Perfect Dodge empower is active.
 * @param ctx - Canvas 2D rendering context
 * @param playerPos - Current player world position
 * @param empowerRemainingSeconds - Remaining Perfect Dodge empower window
 * @param camera - Active follow camera
 * @param width - Viewport width in CSS pixels
 * @param height - Viewport height in CSS pixels
 * @param timeSeconds - Monotonic animation clock in seconds
 */
export function drawPerfectDodgeEmpowerRing(
  ctx: CanvasRenderingContext2D,
  playerPos: GridPoint,
  empowerRemainingSeconds: number,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  if (empowerRemainingSeconds <= 0) return;
  const sp = worldToScreen(playerPos, camera, width, height);
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const fade = Math.min(1, empowerRemainingSeconds / 0.45);
  const pulse = 1 + Math.sin(timeSeconds * 12) * 0.08;
  const rx = ppu * 0.56 * pulse;
  const ry = rx * 0.65;

  ctx.save();
  ctx.globalAlpha = fade * 0.85;
  ctx.strokeStyle = "#facc15";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(sp.x, sp.y + 4, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = "rgba(56, 189, 248, 0.7)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(sp.x, sp.y + 4, rx * 1.18, ry * 1.18, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/**
 * Computes the overall fade multiplier (`0..1`) for an active Rune Citadel's
 * final sink/dissolve window.
 * @param citadel - Active fortress instance
 * @returns Opacity factor in `[0, 1]`
 */
function getCitadelFade(citadel: ActiveRuneCitadel): number {
  const fadeWindow = 0.7;
  if (citadel.remainingSeconds >= fadeWindow) return 1;
  return Math.max(0, citadel.remainingSeconds / fadeWindow);
}

/**
 * Draws the ground footprint, tectonic slam craters, outward shockwave ripple,
 * and connected hexagonal rune barrier walls for all active Rune Citadels.
 * @param ctx - Canvas 2D context
 * @param citadels - Active Rune Citadel fortresses
 * @param camera - Active follow camera
 * @param width - Viewport CSS width
 * @param height - Viewport CSS height
 * @param timeSeconds - Animation clock
 */
export function drawRuneCitadelsGround(
  ctx: CanvasRenderingContext2D,
  citadels: readonly ActiveRuneCitadel[],
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const craterSprite = getEvolutionVfxImage("evo-quake-crater");
  const waveSprite = getEvolutionVfxImage("evo-quake-wave");

  for (const citadel of citadels) {
    const centerScreen = worldToScreen(citadel.center, camera, width, height);
    const radiusPx = citadel.radius * ppu;
    if (
      centerScreen.x < -radiusPx - 120 ||
      centerScreen.x > width + radiusPx + 120 ||
      centerScreen.y < -radiusPx - 120 ||
      centerScreen.y > height + radiusPx + 120
    ) {
      continue;
    }

    const fade = getCitadelFade(citadel);
    const elapsed = citadel.elapsedSeconds;
    const slamDone = elapsed >= CITADEL_SLAM_DURATION_SECONDS;
    const linkSpan = Math.max(
      0.01,
      CITADEL_LINK_COMPLETE_SECONDS - CITADEL_SLAM_DURATION_SECONDS,
    );
    const linkProgress = slamDone
      ? Math.min(1, (elapsed - CITADEL_SLAM_DURATION_SECONDS) / linkSpan)
      : 0;
    const pulse = 0.5 + Math.sin(timeSeconds * 3.4 + citadel.seed) * 0.5;
    const flash = citadel.wallFlash;
    const pillarScreens = citadel.pillars.map((pillar) =>
      worldToScreen(pillar, camera, width, height),
    );

    // 1. Subtle etched sanctuary floor hexagon (shows exact safe perimeter)
    if (slamDone && pillarScreens.length >= 3) {
      ctx.save();
      ctx.globalAlpha =
        fade * linkProgress * (0.14 + pulse * 0.04 + flash * 0.1);
      ctx.fillStyle = "#f59e0b";
      ctx.beginPath();
      pillarScreens.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.closePath();
      ctx.fill();

      // Rotating inner rune ring
      ctx.globalAlpha = fade * linkProgress * (0.34 + flash * 0.25);
      ctx.strokeStyle = "#fde68a";
      ctx.lineWidth = Math.max(1.4, ppu * 0.032);
      ctx.setLineDash([Math.max(8, ppu * 0.24), Math.max(6, ppu * 0.18)]);
      ctx.lineDashOffset = -timeSeconds * 22;
      ctx.beginPath();
      ctx.ellipse(
        centerScreen.x,
        centerScreen.y,
        radiusPx * 0.72,
        radiusPx * 0.72,
        0,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 2. Central tectonic shockwave ripple on obelisk touchdown
    if (slamDone && elapsed < CITADEL_SLAM_DURATION_SECONDS + 0.65) {
      const waveT = (elapsed - CITADEL_SLAM_DURATION_SECONDS) / 0.65;
      const waveEase = 1 - (1 - waveT) ** 2.4;
      const waveR = radiusPx * (0.45 + waveEase * 0.92);
      ctx.save();
      ctx.globalAlpha = (1 - waveT) * 0.78 * fade;
      if (waveSprite) {
        ctx.drawImage(
          waveSprite,
          centerScreen.x - waveR,
          centerScreen.y - waveR,
          waveR * 2,
          waveR * 2,
        );
      } else {
        ctx.strokeStyle = "#fcd34d";
        ctx.lineWidth = Math.max(3, (1 - waveT) * 10);
        ctx.beginPath();
        ctx.arc(centerScreen.x, centerScreen.y, waveR, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Per-pillar landing shadows & tectonic craters
    const radiusScale = Math.min(1, citadel.radius / 3.2);
    for (const pt of pillarScreens) {
      if (!slamDone) {
        const dropT = elapsed / CITADEL_SLAM_DURATION_SECONDS;
        const shadowScale = (0.25 + dropT * 0.85) * radiusScale;
        ctx.save();
        ctx.globalAlpha = 0.28 + dropT * 0.3;
        ctx.fillStyle = "#1c1917";
        ctx.beginPath();
        ctx.ellipse(
          pt.x,
          pt.y,
          ppu * 1.45 * shadowScale,
          ppu * 0.72 * shadowScale,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        ctx.restore();
        continue;
      }
      const craterW = ppu * 3.6 * radiusScale;
      const craterH = craterW * 0.72;
      if (craterSprite) {
        const impactAge = elapsed - CITADEL_SLAM_DURATION_SECONDS;
        const settle = Math.max(0.55, 1 - Math.min(1, impactAge / 0.8) * 0.45);
        ctx.save();
        ctx.globalAlpha = fade * settle;
        ctx.drawImage(
          craterSprite,
          pt.x - craterW / 2,
          pt.y - craterH * 0.52,
          craterW,
          craterH,
        );
        ctx.restore();
      }
    }
  }
}

/**
 * Draws one connected energy barrier wall edge of a Rune Citadel fortress so
 * it can be Y-sorted directly inside the world's 2.5D `dynamicDrawables` pass.
 * @param ctx - Canvas 2D context
 * @param citadel - Active Rune Citadel fortress
 * @param edgeIndex - Index of the starting pillar (`0..pillarCount - 1`)
 * @param camera - Active follow camera
 * @param width - Viewport CSS width
 * @param height - Viewport CSS height
 * @param timeSeconds - Animation clock
 */
export function drawRuneCitadelWallEdge(
  ctx: CanvasRenderingContext2D,
  citadel: ActiveRuneCitadel,
  edgeIndex: number,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const elapsed = citadel.elapsedSeconds;
  if (elapsed < CITADEL_SLAM_DURATION_SECONDS) return;
  const linkSpan = Math.max(
    0.01,
    CITADEL_LINK_COMPLETE_SECONDS - CITADEL_SLAM_DURATION_SECONDS,
  );
  const linkProgress = Math.min(
    1,
    (elapsed - CITADEL_SLAM_DURATION_SECONDS) / linkSpan,
  );
  if (linkProgress <= 0 || citadel.pillars.length < 3) return;

  const pA = citadel.pillars[edgeIndex];
  const pB = citadel.pillars[(edgeIndex + 1) % citadel.pillars.length];
  if (!pA || !pB) return;

  const ppu = camera.pixelsPerUnit * camera.zoom;
  const a = worldToScreen(pA, camera, width, height);
  const b = worldToScreen(pB, camera, width, height);
  const ex = a.x + (b.x - a.x) * linkProgress;
  const ey = a.y + (b.y - a.y) * linkProgress;
  const radiusScale = Math.min(1, citadel.radius / 3.2);
  const fade = getCitadelFade(citadel);
  const sinkT =
    citadel.remainingSeconds < 0.72
      ? Math.min(1, 1 - citadel.remainingSeconds / 0.72)
      : 0;
  const sinkEase = sinkT * sinkT;
  const wallHeight = ppu * 2.25 * radiusScale * Math.max(0, 1 - sinkEase);
  const pulse = 0.5 + Math.sin(timeSeconds * 3.4 + citadel.seed) * 0.5;
  const flash = citadel.wallFlash;

  // Shimmering translucent energy curtain
  ctx.save();
  const wallGrad = ctx.createLinearGradient(
    (a.x + ex) * 0.5,
    (a.y + ey) * 0.5,
    (a.x + ex) * 0.5,
    (a.y + ey) * 0.5 - wallHeight,
  );
  wallGrad.addColorStop(
    0,
    `rgba(245, 158, 11, ${(0.28 + flash * 0.32 + pulse * 0.06) * fade})`,
  );
  wallGrad.addColorStop(
    0.6,
    `rgba(253, 224, 71, ${(0.14 + flash * 0.24) * fade})`,
  );
  wallGrad.addColorStop(1, "rgba(254, 249, 195, 0)");
  ctx.fillStyle = wallGrad;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(ex, ey);
  ctx.lineTo(ex, ey - wallHeight);
  ctx.lineTo(a.x, a.y - wallHeight);
  ctx.closePath();
  ctx.fill();

  // Crisp ground anchor line + upper ward tether beam
  ctx.lineCap = "round";
  ctx.strokeStyle = `rgba(217, 119, 6, ${(0.62 + flash * 0.3) * fade})`;
  ctx.lineWidth = Math.max(5, ppu * 0.14);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  ctx.strokeStyle = `rgba(254, 240, 138, ${(0.8 + flash * 0.2) * fade})`;
  ctx.lineWidth = Math.max(2.8, ppu * 0.072 + flash * 3.5);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y - wallHeight * 0.48);
  ctx.lineTo(ex, ey - wallHeight * 0.48);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  // Glowing diamond ward rune centered on each sealed edge
  if (linkProgress >= 0.98) {
    const mx = (a.x + b.x) * 0.5;
    const my = (a.y + b.y) * 0.5 - wallHeight * 0.48;
    const dSize = Math.max(10, ppu * 0.24) * (1 + flash * 0.35 + pulse * 0.1);
    ctx.fillStyle = `rgba(254, 249, 195, ${(0.75 + flash * 0.25) * fade})`;
    ctx.strokeStyle = `rgba(180, 83, 9, ${0.85 * fade})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(mx, my - dSize);
    ctx.lineTo(mx + dSize * 0.72, my);
    ctx.lineTo(mx, my + dSize);
    ctx.lineTo(mx - dSize * 0.72, my);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws one monumental `evo-obelisk` pillar of a Rune Citadel fortress so it
 * can be Y-sorted directly inside the world's 2.5D `dynamicDrawables` pass.
 * @param ctx - Canvas 2D context
 * @param citadel - Owning Rune Citadel fortress
 * @param pillar - World position of this obelisk's base
 * @param camera - Active follow camera
 * @param width - Viewport CSS width
 * @param height - Viewport CSS height
 * @param timeSeconds - Animation clock
 */
export function drawRuneCitadelPillar(
  ctx: CanvasRenderingContext2D,
  citadel: ActiveRuneCitadel,
  pillar: GridPoint,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const obeliskSprite = getEvolutionVfxImage("evo-obelisk");
  if (!obeliskSprite) return;
  const pt = worldToScreen(pillar, camera, width, height);
  if (pt.x < -280 || pt.x > width + 280 || pt.y < -380 || pt.y > height + 240) {
    return;
  }
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const fade = getCitadelFade(citadel);
  const elapsed = citadel.elapsedSeconds;
  let dropOffsetY = 0;
  let squashX = 1;
  let squashY = 1;
  if (elapsed < CITADEL_SLAM_DURATION_SECONDS) {
    const dropT = elapsed / CITADEL_SLAM_DURATION_SECONDS;
    const easeIn = dropT * dropT * dropT;
    dropOffsetY = (1 - easeIn) * ppu * 5.2;
  } else if (elapsed < CITADEL_SLAM_DURATION_SECONDS + 0.16) {
    const bounceT = (elapsed - CITADEL_SLAM_DURATION_SECONDS) / 0.16;
    const squash = Math.sin(bounceT * Math.PI) * 0.16;
    squashX = 1 + squash;
    squashY = 1 - squash;
  }
  const radiusScale = Math.min(1, citadel.radius / 3.2);
  const sinkT =
    citadel.remainingSeconds < 0.72
      ? Math.min(1, 1 - citadel.remainingSeconds / 0.72)
      : 0;
  const sinkEase = sinkT * sinkT;
  const pulse = 0.5 + Math.sin(timeSeconds * 3.4 + citadel.seed) * 0.5;
  const pillarW = ppu * 3.54 * radiusScale * squashX;
  const pillarH = ppu * 4.44 * radiusScale * squashY;
  const sinkOffsetY = sinkEase * pillarH * 0.98;
  const sinkRumbleX =
    sinkT > 0
      ? Math.sin(timeSeconds * 60 + citadel.seed) * 2.4 * (1 - sinkT)
      : 0;

  ctx.save();
  // Clip at the crater ground seam so the obelisk sinks cleanly into the earth
  // instead of floating below its stone base as it exits.
  if (sinkT > 0) {
    ctx.beginPath();
    ctx.rect(
      pt.x - pillarW,
      pt.y - pillarH * 1.4,
      pillarW * 2,
      pillarH * 1.4 + pillarH * 0.08,
    );
    ctx.clip();
  }
  ctx.globalAlpha = sinkT > 0 ? Math.max(0.25, 1 - sinkEase * 0.6) : fade;
  if (elapsed >= CITADEL_SLAM_DURATION_SECONDS) {
    const glowAlpha =
      (0.14 + pulse * 0.08 + citadel.wallFlash * 0.25) * fade * (1 - sinkEase);
    const glow = ctx.createRadialGradient(
      pt.x,
      pt.y - pillarH * 0.42 + sinkOffsetY * 0.5,
      pillarW * 0.1,
      pt.x,
      pt.y - pillarH * 0.42 + sinkOffsetY * 0.5,
      pillarW * 0.78,
    );
    glow.addColorStop(0, `rgba(254, 240, 138, ${glowAlpha})`);
    glow.addColorStop(1, "rgba(245, 158, 11, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(
      pt.x,
      pt.y - pillarH * 0.42 + sinkOffsetY * 0.5,
      pillarW * 0.78,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.drawImage(
    obeliskSprite,
    pt.x + sinkRumbleX - pillarW * 0.5,
    pt.y - pillarH * 0.88 - dropOffsetY + sinkOffsetY,
    pillarW,
    pillarH,
  );
  ctx.restore();

  // Rising dust specks at the crater seam as the obelisk sinks back underground
  if (sinkT > 0 && sinkT < 0.96) {
    ctx.save();
    ctx.globalAlpha = Math.sin(sinkT * Math.PI) * 0.72;
    ctx.fillStyle = "#d6c5a3";
    for (let i = 0; i < 4; i += 1) {
      const phase = (sinkT * 1.4 + i * 0.27) % 1;
      const sx =
        pt.x + Math.sin(citadel.seed + i * 2.1 + sinkT * 4) * pillarW * 0.34;
      const sy = pt.y + pillarH * 0.04 - phase * ppu * 0.95 * radiusScale;
      ctx.beginPath();
      ctx.arc(
        sx,
        sy,
        Math.max(2.5, ppu * 0.09) * (1 - phase * 0.45),
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    ctx.restore();
  }
}

/**
 * Draws the 6 monumental `evo-obelisk` pillars for active Rune Citadels, split
 * around `splitWorldY` in world space (`+y` is further back / higher on screen).
 * @param ctx - Canvas 2D context
 * @param citadels - Active Rune Citadel fortresses
 * @param camera - Active follow camera
 * @param width - Viewport CSS width
 * @param height - Viewport CSS height
 * @param timeSeconds - Animation clock
 * @param splitWorldY - Player Y coordinate dividing back and front passes
 * @param pass - Whether to render pillars behind (`"back"`) or in front of (`"front"`) the player
 */
export function drawRuneCitadelsPillars(
  ctx: CanvasRenderingContext2D,
  citadels: readonly ActiveRuneCitadel[],
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
  splitWorldY: number,
  pass: "back" | "front",
): void {
  const drawablePillars: Array<{
    citadel: ActiveRuneCitadel;
    pillar: GridPoint;
  }> = [];
  for (const citadel of citadels) {
    for (const pillar of citadel.pillars) {
      // In world space `+y` points north (up on screen / further back).
      const isBack = pillar.y >= splitWorldY;
      if ((pass === "back" && !isBack) || (pass === "front" && isBack)) {
        continue;
      }
      drawablePillars.push({ citadel, pillar });
    }
  }
  drawablePillars.sort((a, b) => b.pillar.y - a.pillar.y);

  for (const { citadel, pillar } of drawablePillars) {
    drawRuneCitadelPillar(
      ctx,
      citadel,
      pillar,
      camera,
      width,
      height,
      timeSeconds,
    );
  }
}

/**
 * Draws the player's temporary invulnerable obelisk shell (`evo-obelisk-shell`)
 * after Obelisk Drop surfaces, with a pulsing amber ward ring and a subtle
 * fracture tremor right before shattering into a heavy shield.
 * @param ctx - Canvas 2D context
 * @param obeliskForm - Active obelisk cocoon state
 * @param camera - Active follow camera
 * @param width - Viewport CSS width
 * @param height - Viewport CSS height
 * @param timeSeconds - Animation clock
 */
export function drawObeliskForm(
  ctx: CanvasRenderingContext2D,
  obeliskForm: ActiveObeliskForm,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const sp = worldToScreen(obeliskForm.position, camera, width, height);
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const elapsed = obeliskForm.elapsedSeconds;
  const popT = Math.min(1, elapsed / 0.12);
  const popEase = 1 - (1 - popT) ** 3;
  const overshoot = 1 + Math.sin(popT * Math.PI) * 0.14;
  const wobbleActive = obeliskForm.remainingSeconds < 0.18;
  const wobbleX = wobbleActive ? Math.sin(timeSeconds * 85) * 5.2 : 0;
  const pulse = 0.5 + Math.sin(timeSeconds * 10) * 0.5;

  // Ground contact shadow + pulsing golden invulnerability ward ring
  ctx.save();
  ctx.fillStyle = "rgba(28, 25, 23, 0.38)";
  ctx.beginPath();
  ctx.ellipse(
    sp.x,
    sp.y + ppu * 0.16,
    ppu * 1.64,
    ppu * 0.8,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  ctx.strokeStyle = `rgba(253, 224, 71, ${0.55 + pulse * 0.35})`;
  ctx.lineWidth = Math.max(4, ppu * 0.1);
  ctx.beginPath();
  ctx.ellipse(
    sp.x,
    sp.y + ppu * 0.08,
    ppu * (1.88 + pulse * 0.2),
    ppu * (1.0 + pulse * 0.1),
    0,
    0,
    Math.PI * 2,
  );
  ctx.stroke();

  const shellSprite = getEvolutionVfxImage("evo-obelisk-shell");
  if (shellSprite) {
    const shellW = ppu * 3.24 * overshoot;
    const shellH = ppu * 4.32 * popEase * overshoot;
    const glow = ctx.createRadialGradient(
      sp.x,
      sp.y - shellH * 0.46,
      shellW * 0.1,
      sp.x,
      sp.y - shellH * 0.46,
      shellW * 0.92,
    );
    glow.addColorStop(0, `rgba(254, 240, 138, ${0.28 + pulse * 0.16})`);
    glow.addColorStop(1, "rgba(245, 158, 11, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y - shellH * 0.46, shellW * 0.92, 0, Math.PI * 2);
    ctx.fill();

    ctx.drawImage(
      shellSprite,
      sp.x + wobbleX - shellW * 0.5,
      sp.y - shellH * 0.86,
      shellW,
      shellH,
    );
  }
  ctx.restore();
}
