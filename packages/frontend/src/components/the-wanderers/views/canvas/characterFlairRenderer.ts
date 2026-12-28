import { getBarrierShieldVfxImage } from "../../data/barrierVisualSet";
import { getCharacterVisualStage } from "../../data/regionContent";
import { getSwiftWindVfxImage } from "../../data/swiftVisualSet";
import { getOrbitShieldPositions } from "../../logic/abilities";
import type { GameplayState } from "../../logic/gameplayLoop";
import {
  type GridPoint,
  type WorldCamera,
  worldToScreen,
} from "../../logic/wandererSimulation";
import { drawWorldLabel } from "./canvasHelpers";

/**
 * Draws the character's level-stage (1–4) & chosen evolution visual
 * transformation (Ember flame horns, Frost orbiting shards, Verdant antlers)
 * around the placeholder sprite until hand-drawn stage art is plugged in.
 */
export function drawCharacterEvolutionFlair(
  ctx: CanvasRenderingContext2D,
  gameplay: GameplayState,
  playerPos: GridPoint,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
  suppressStatPointBadge = false,
): void {
  const sp = worldToScreen(playerPos, camera, width, height);
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const stage = getCharacterVisualStage(gameplay.level);
  const scale = gameplay.stats.characterScale;
  const pulse = 1 + Math.sin(timeSeconds * 3.5) * 0.06;
  const headY = sp.y - ppu * 1.15 * scale;

  ctx.save();
  // Ground aura ring
  if (gameplay.affinityPath) {
    ctx.fillStyle = `${gameplay.stats.attackColor}24`;
    ctx.strokeStyle = gameplay.stats.attackColor;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(
      sp.x,
      sp.y,
      ppu * 0.48 * scale * pulse,
      ppu * 0.22 * scale * pulse,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.stroke();
  } else if (stage.crestCount > 0) {
    ctx.fillStyle = stage.auraColor;
    ctx.beginPath();
    ctx.ellipse(
      sp.x,
      sp.y,
      ppu * 0.42 * pulse,
      ppu * 0.19 * pulse,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  // Ember, Frost, and Earth (verdant) all use hand-drawn Procreate sprites
  // (`hero-ember/`, `hero-frost/`, `hero-earth/`), so keep only the ground
  // aura ring here to avoid covering the drawn art.
  void headY;

  // Hand-drawn translucent hexagonal rune barrier bubble when any barrier shield is active
  if (gameplay.playerBarrier.amount > 0) {
    const bubbleCenterY = sp.y - ppu * 0.42 * scale;
    const isExpiring = gameplay.playerBarrier.remainingSeconds <= 1.5;
    const expiryPulse = isExpiring
      ? 0.55 + Math.sin(timeSeconds * 16) * 0.25
      : 1;
    const breathe = 1 + Math.sin(timeSeconds * 3.4) * 0.025;
    const bubbleR = ppu * 0.78 * scale * breathe;
    const hasThorns = gameplay.playerBarrier.thornsDamage > 0;
    const shieldImg = getBarrierShieldVfxImage();
    ctx.save();
    ctx.globalAlpha = 0.88 * expiryPulse;
    // Soft under-glow tint (emerald-gold for thorny carapace, luminous cyan for ward barriers)
    const glow = ctx.createRadialGradient(
      sp.x,
      bubbleCenterY,
      bubbleR * 0.45,
      sp.x,
      bubbleCenterY,
      bubbleR * 1.08,
    );
    glow.addColorStop(0, "rgba(255, 255, 255, 0)");
    glow.addColorStop(
      0.78,
      hasThorns ? "rgba(74, 222, 128, 0.22)" : "rgba(56, 189, 248, 0.24)",
    );
    glow.addColorStop(
      1,
      hasThorns ? "rgba(22, 163, 74, 0)" : "rgba(14, 165, 233, 0)",
    );
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sp.x, bubbleCenterY, bubbleR * 1.08, 0, Math.PI * 2);
    ctx.fill();

    if (shieldImg) {
      ctx.translate(sp.x, bubbleCenterY);
      ctx.rotate(Math.sin(timeSeconds * 0.45) * 0.06);
      const size = bubbleR * 2;
      ctx.drawImage(shieldImg, -size * 0.5, -size * 0.5, size, size);
      if (hasThorns) {
        ctx.strokeStyle = "rgba(74, 222, 128, 0.65)";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, bubbleR * 0.96, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else {
      // Crystalline fallback while the PNG is loading
      ctx.fillStyle = hasThorns
        ? "rgba(74, 222, 128, 0.14)"
        : "rgba(56, 189, 248, 0.14)";
      ctx.strokeStyle = hasThorns ? "#22c55e" : "#38bdf8";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let i = 0; i < 6; i += 1) {
        const angle = (i * Math.PI) / 3 + timeSeconds * 0.35;
        const px = sp.x + Math.cos(angle) * bubbleR;
        const py = bubbleCenterY + Math.sin(angle) * bubbleR;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // Diegetic player defensive states: Fortify, Reflect Ward, Parry, Regen HoT
  const { playerDefenseState } = gameplay;
  const centerY = sp.y - ppu * 0.42 * scale;

  if (playerDefenseState.fortifyRemainingSeconds > 0) {
    ctx.save();
    ctx.strokeStyle = "#b45309";
    ctx.fillStyle = "rgba(245, 158, 11, 0.12)";
    ctx.lineWidth = 3;
    const rx = ppu * 0.54 * scale;
    const ry = ppu * 0.24 * scale;
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4 + timeSeconds * 0.5;
      const px = sp.x + Math.cos(a) * rx;
      const py = sp.y + 2 + Math.sin(a) * ry;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  if (playerDefenseState.reflectRemainingSeconds > 0) {
    ctx.save();
    const reflectR = ppu * 0.74 * scale;
    ctx.strokeStyle = "#7c3aed";
    ctx.lineWidth = 3.2;
    ctx.lineCap = "round";
    for (let i = 0; i < 3; i += 1) {
      const start = timeSeconds * 3.2 + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(sp.x, centerY, reflectR, start, start + 0.85);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (playerDefenseState.parryRemainingSeconds > 0) {
    ctx.save();
    const parryR = ppu * 0.62 * scale;
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(sp.x, centerY, parryR, -Math.PI * 0.82, -Math.PI * 0.18);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(sp.x, centerY, parryR, Math.PI * 0.18, Math.PI * 0.82);
    ctx.stroke();
    ctx.restore();
  }

  if (playerDefenseState.regenRemainingSeconds > 0) {
    ctx.save();
    ctx.strokeStyle = "#059669";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    for (let i = 0; i < 3; i += 1) {
      const phase = (timeSeconds * 1.4 + i * 0.33) % 1;
      const mx = sp.x + (i - 1) * 16;
      const my = sp.y - phase * ppu * 0.9 * scale;
      ctx.globalAlpha = (1 - phase) * 0.9;
      ctx.beginPath();
      ctx.moveTo(mx - 3.5, my);
      ctx.lineTo(mx + 3.5, my);
      ctx.moveTo(mx, my - 3.5);
      ctx.lineTo(mx, my + 3.5);
      ctx.stroke();
    }
    ctx.restore();
  }

  if ((playerDefenseState.invulnRemainingSeconds ?? 0) > 0) {
    ctx.save();
    const domeR = ppu * 0.82 * scale;
    ctx.fillStyle = "rgba(250, 204, 21, 0.22)";
    ctx.strokeStyle = "#eab308";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(sp.x, centerY, domeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "#fef9c3";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sp.x, centerY, domeR * 0.88, -Math.PI * 0.75, -Math.PI * 0.15);
    ctx.stroke();
    ctx.restore();
  }

  if ((playerDefenseState.frostArmorRemainingSeconds ?? 0) > 0) {
    ctx.save();
    const frostR = ppu * 0.7 * scale;
    ctx.fillStyle = "rgba(125, 211, 252, 0.2)";
    ctx.strokeStyle = "#0284c7";
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    for (let i = 0; i < 6; i += 1) {
      const a = (i * Math.PI) / 3 + timeSeconds * 0.6;
      const px = sp.x + Math.cos(a) * frostR;
      const py = centerY + Math.sin(a) * frostR;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  if ((playerDefenseState.deathWardRemainingSeconds ?? 0) > 0) {
    ctx.save();
    const haloR = ppu * 0.56 * scale;
    ctx.strokeStyle = "#c084fc";
    ctx.lineWidth = 2.4;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(
      sp.x,
      centerY,
      haloR,
      timeSeconds * 1.1,
      timeSeconds * 1.1 + Math.PI * 2,
    );
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#e9d5ff";
    ctx.beginPath();
    ctx.moveTo(sp.x, centerY - haloR - 9);
    ctx.lineTo(sp.x + 5, centerY - haloR - 2);
    ctx.lineTo(sp.x, centerY - haloR + 5);
    ctx.lineTo(sp.x - 5, centerY - haloR - 2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  if ((playerDefenseState.evasionRemainingSeconds ?? 0) > 0) {
    ctx.save();
    const veilR = ppu * 0.72 * scale;
    ctx.strokeStyle = "#14b8a6";
    ctx.lineWidth = 2.2;
    ctx.globalAlpha = 0.55;
    for (let i = 0; i < 2; i += 1) {
      const start = timeSeconds * 2.4 + i * Math.PI;
      ctx.beginPath();
      ctx.arc(sp.x, centerY, veilR + i * 5, start, start + Math.PI * 0.9);
      ctx.stroke();
    }
    ctx.restore();
  }

  if ((playerDefenseState.manaShieldRemainingSeconds ?? 0) > 0) {
    ctx.save();
    const msR = ppu * 0.78 * scale;
    ctx.fillStyle = "rgba(59, 130, 246, 0.14)";
    ctx.strokeStyle = "#3b82f6";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(sp.x, centerY, msR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  if ((playerDefenseState.ailmentImmuneRemainingSeconds ?? 0) > 0) {
    ctx.save();
    ctx.strokeStyle = "#6ee7b7";
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 4; i += 1) {
      const ang = timeSeconds * 2 + (i * Math.PI) / 2;
      const sx = sp.x + Math.cos(ang) * ppu * 0.68 * scale;
      const sy = centerY + Math.sin(ang) * ppu * 0.5 * scale;
      ctx.beginPath();
      ctx.moveTo(sx - 4, sy);
      ctx.lineTo(sx + 4, sy);
      ctx.moveTo(sx, sy - 4);
      ctx.lineTo(sx, sy + 4);
      ctx.stroke();
    }
    ctx.restore();
  }

  if ((playerDefenseState.tempMoveSpeedRemainingSeconds ?? 0) > 0) {
    const remaining = playerDefenseState.tempMoveSpeedRemainingSeconds ?? 0;
    const isExpiring = remaining <= 0.45;
    const expiryAlpha = isExpiring
      ? 0.45 + Math.sin(timeSeconds * 18) * 0.25
      : 1;
    const swiftImg = getSwiftWindVfxImage();
    ctx.save();
    if (swiftImg) {
      // Lower primary swirling wind ring around the character's feet
      const baseSize =
        ppu * 1.88 * scale * (1 + Math.sin(timeSeconds * 6.2) * 0.045);
      const baseY = sp.y - ppu * 0.05 * scale;
      ctx.save();
      ctx.translate(sp.x, baseY);
      ctx.rotate(Math.sin(timeSeconds * 5.2) * 0.06);
      ctx.scale(
        1 + Math.cos(timeSeconds * 7.5) * 0.04,
        0.92 + Math.sin(timeSeconds * 6.4) * 0.05,
      );
      ctx.globalAlpha = 0.92 * expiryAlpha;
      ctx.drawImage(
        swiftImg,
        -baseSize * 0.5,
        -baseSize * 0.5,
        baseSize,
        baseSize,
      );
      ctx.restore();

      // Secondary mirrored upper gust ribbon drifting softly up around the waist
      const upperCycle = (timeSeconds * 1.6) % 1;
      const upperSize = ppu * (1.32 + upperCycle * 0.28) * scale;
      const upperY = sp.y - ppu * (0.24 + upperCycle * 0.24) * scale;
      const upperAlpha = Math.sin(upperCycle * Math.PI) * 0.62 * expiryAlpha;
      if (upperAlpha > 0.03) {
        ctx.save();
        ctx.translate(sp.x, upperY);
        ctx.scale(-1, 0.82);
        ctx.rotate(Math.sin(timeSeconds * 6.8 + 1.4) * 0.08);
        ctx.globalAlpha = upperAlpha;
        ctx.drawImage(
          swiftImg,
          -upperSize * 0.5,
          -upperSize * 0.5,
          upperSize,
          upperSize,
        );
        ctx.restore();
      }
    } else {
      // Curved wind-arc fallback while the sprite finishes loading
      const fallbackR = ppu * 0.62 * scale;
      ctx.strokeStyle = "#38bdf8";
      ctx.lineCap = "round";
      ctx.lineWidth = 2.6;
      ctx.globalAlpha = 0.7 * expiryAlpha;
      for (let i = 0; i < 2; i += 1) {
        const start = timeSeconds * 4.5 + i * Math.PI;
        ctx.beginPath();
        ctx.ellipse(
          sp.x,
          sp.y - ppu * 0.06 * scale,
          fallbackR,
          fallbackR * 0.45,
          0,
          start,
          start + Math.PI * 0.72,
        );
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  if (
    (playerDefenseState.tempAttackRemainingSeconds ?? 0) > 0 ||
    (playerDefenseState.tempAttackSpeedRemainingSeconds ?? 0) > 0
  ) {
    ctx.save();
    const atkR = ppu * 0.66 * scale;
    ctx.strokeStyle =
      (playerDefenseState.tempAttackRemainingSeconds ?? 0) > 0
        ? "#ef4444"
        : "#f59e0b";
    ctx.lineWidth = 2.6;
    ctx.globalAlpha = 0.78;
    ctx.beginPath();
    ctx.arc(
      sp.x,
      centerY,
      atkR,
      timeSeconds * 5,
      timeSeconds * 5 + Math.PI * 1.15,
    );
    ctx.stroke();
    ctx.restore();
  }

  if ((playerDefenseState.tempMaxHealthRemainingSeconds ?? 0) > 0) {
    ctx.save();
    ctx.strokeStyle = "#ef4444";
    ctx.lineWidth = 2.4;
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    ctx.ellipse(
      sp.x,
      sp.y + 4,
      ppu * 0.6 * scale,
      ppu * 0.25 * scale,
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
    ctx.restore();
  }

  if ((playerDefenseState.tempDefenseRemainingSeconds ?? 0) > 0) {
    ctx.save();
    ctx.strokeStyle = "#78716c";
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.72;
    const dr = ppu * 0.56 * scale;
    ctx.beginPath();
    ctx.arc(sp.x, centerY, dr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (
    (playerDefenseState.directionalShieldRemainingSeconds ?? 0) > 0 &&
    (playerDefenseState.directionalShieldHp ?? 0) > 0
  ) {
    ctx.save();
    const shieldR = ppu * 0.96 * scale;
    const screenAngle = -(playerDefenseState.directionalShieldAngleRad ?? 0);
    const halfArc = (playerDefenseState.directionalShieldArcRad ?? 2.1) * 0.5;
    const hpRatio = Math.max(
      0.25,
      (playerDefenseState.directionalShieldHp ?? 0) /
        Math.max(1, playerDefenseState.directionalShieldMaxHp ?? 60),
    );
    ctx.lineCap = "round";
    ctx.strokeStyle = "#0284c7";
    ctx.globalAlpha = 0.35 + hpRatio * 0.45;
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(
      sp.x,
      centerY,
      shieldR,
      screenAngle - halfArc,
      screenAngle + halfArc,
    );
    ctx.stroke();

    ctx.strokeStyle = "#38bdf8";
    ctx.globalAlpha = 0.95;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(
      sp.x,
      centerY,
      shieldR,
      screenAngle - halfArc,
      screenAngle + halfArc,
    );
    ctx.stroke();

    ctx.strokeStyle = "#f0f9ff";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(
      sp.x,
      centerY,
      shieldR + 2,
      screenAngle - halfArc * 0.85,
      screenAngle + halfArc * 0.85,
    );
    ctx.stroke();
    ctx.restore();
  }

  if (
    (playerDefenseState.orbitShieldRemainingSeconds ?? 0) > 0 &&
    (playerDefenseState.orbitShieldCount ?? 0) > 0
  ) {
    const plates = getOrbitShieldPositions(playerPos, playerDefenseState);
    ctx.save();
    ctx.strokeStyle = "rgba(245, 158, 11, 0.25)";
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.arc(
      sp.x,
      centerY,
      (playerDefenseState.orbitShieldRadius ?? 1.25) * ppu,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
    ctx.setLineDash([]);

    for (const plate of plates) {
      const pp = worldToScreen(plate, camera, width, height);
      const plateY = pp.y - ppu * 0.42 * scale;
      ctx.fillStyle = "#fef3c7";
      ctx.strokeStyle = "#b45309";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(pp.x, plateY - 12);
      ctx.lineTo(pp.x + 10, plateY - 6);
      ctx.lineTo(pp.x + 8, plateY + 6);
      ctx.lineTo(pp.x, plateY + 13);
      ctx.lineTo(pp.x - 8, plateY + 6);
      ctx.lineTo(pp.x - 10, plateY - 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // Animated golden ping above the character when Stat Points are waiting
  const needsStats = gameplay.unspentStatPoints > 0;
  const pingPhase = (timeSeconds * 1.35) % 1;
  const bob = Math.sin(timeSeconds * 5.2) * 4;
  const indicatorOffset = 26;

  if (needsStats && !suppressStatPointBadge) {
    const statY = headY - indicatorOffset + bob;
    ctx.save();
    ctx.globalAlpha = Math.max(0, (1 - pingPhase) * 0.8);
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 2.6 * (1 - pingPhase * 0.5);
    ctx.beginPath();
    ctx.arc(sp.x, statY, 8 + pingPhase * 20, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    const unit = gameplay.unspentStatPoints === 1 ? "PT" : "PTS";
    drawWorldLabel(
      ctx,
      sp.x,
      statY,
      `▲ +${gameplay.unspentStatPoints} ${unit} [C]`,
      "#fef08a",
      "#d97706",
    );
  }
  ctx.restore();
}

/**
 * Draws the front half of the Swift/Haste wind-ribbon aura in front of the
 * hero sprite so the swirling gusts wrap unmistakably around the character.
 * @param ctx - Canvas 2D rendering context
 * @param gameplay - Active gameplay state
 * @param playerPos - Current player world position
 * @param camera - Active world camera
 * @param width - Viewport width in CSS pixels
 * @param height - Viewport height in CSS pixels
 * @param timeSeconds - Elapsed animation time in seconds
 */
export function drawSwiftWindForeground(
  ctx: CanvasRenderingContext2D,
  gameplay: GameplayState,
  playerPos: GridPoint,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const remaining =
    gameplay.playerDefenseState.tempMoveSpeedRemainingSeconds ?? 0;
  if (remaining <= 0) return;

  const sp = worldToScreen(playerPos, camera, width, height);
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const scale = gameplay.stats.characterScale;
  const isExpiring = remaining <= 0.45;
  const expiryAlpha = isExpiring ? 0.45 + Math.sin(timeSeconds * 18) * 0.25 : 1;
  const swiftImg = getSwiftWindVfxImage();

  ctx.save();
  if (swiftImg) {
    // Front lower arc of the swirling wind ring around the hero's feet
    const baseSize =
      ppu * 1.88 * scale * (1 + Math.sin(timeSeconds * 6.2) * 0.045);
    const baseY = sp.y - ppu * 0.05 * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(sp.x - baseSize * 0.65, baseY, baseSize * 1.3, baseSize * 0.65);
    ctx.clip();
    ctx.translate(sp.x, baseY);
    ctx.rotate(Math.sin(timeSeconds * 5.2) * 0.06);
    ctx.scale(
      1 + Math.cos(timeSeconds * 7.5) * 0.04,
      0.92 + Math.sin(timeSeconds * 6.4) * 0.05,
    );
    ctx.globalAlpha = 0.86 * expiryAlpha;
    ctx.drawImage(
      swiftImg,
      -baseSize * 0.5,
      -baseSize * 0.5,
      baseSize,
      baseSize,
    );
    ctx.restore();

    // Front half of the rising waist-level wind ribbon
    const upperCycle = (timeSeconds * 1.6) % 1;
    const upperSize = ppu * (1.32 + upperCycle * 0.28) * scale;
    const upperY = sp.y - ppu * (0.24 + upperCycle * 0.24) * scale;
    const upperAlpha = Math.sin(upperCycle * Math.PI) * 0.56 * expiryAlpha;
    if (upperAlpha > 0.03) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(
        sp.x - upperSize * 0.65,
        upperY,
        upperSize * 1.3,
        upperSize * 0.65,
      );
      ctx.clip();
      ctx.translate(sp.x, upperY);
      ctx.scale(-1, 0.82);
      ctx.rotate(Math.sin(timeSeconds * 6.8 + 1.4) * 0.08);
      ctx.globalAlpha = upperAlpha;
      ctx.drawImage(
        swiftImg,
        -upperSize * 0.5,
        -upperSize * 0.5,
        upperSize,
        upperSize,
      );
      ctx.restore();
    }
  } else {
    const fallbackR = ppu * 0.68 * scale;
    ctx.strokeStyle = "#38bdf8";
    ctx.lineCap = "round";
    ctx.lineWidth = 2.8;
    ctx.globalAlpha = 0.78 * expiryAlpha;
    ctx.beginPath();
    ctx.ellipse(
      sp.x,
      sp.y - ppu * 0.06 * scale,
      fallbackR,
      fallbackR * 0.45,
      0,
      0.12,
      Math.PI - 0.12,
    );
    ctx.stroke();
  }
  ctx.restore();
}
