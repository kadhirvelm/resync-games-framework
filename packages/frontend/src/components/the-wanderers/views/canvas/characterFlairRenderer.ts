import { getCharacterVisualStage } from "../../data/regionContent";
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
      sp.y + 4,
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
      sp.y + 4,
      ppu * 0.42 * pulse,
      ppu * 0.19 * pulse,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  // Distinct visual silhouette per chosen evolution
  if (gameplay.affinityPath === "ember") {
    // Blazing flame horns + rising ember sparks
    const flicker = Math.sin(timeSeconds * 11) * 3;
    ctx.fillStyle = "#f97316";
    ctx.strokeStyle = "#263349";
    ctx.lineWidth = 2;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sp.x + side * 12, headY + 8);
      ctx.quadraticCurveTo(
        sp.x + side * 26,
        headY - 4,
        sp.x + side * 18,
        headY - 18 - flicker,
      );
      ctx.quadraticCurveTo(
        sp.x + side * 14,
        headY - 2,
        sp.x + side * 5,
        headY + 4,
      );
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    // Center flame plume
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.moveTo(sp.x - 6, headY + 2);
    ctx.quadraticCurveTo(sp.x, headY - 16 - flicker, sp.x + 6, headY + 2);
    ctx.closePath();
    ctx.fill();
  } else if (gameplay.affinityPath === "frost") {
    // Three orbiting crystal ice shards around the character
    for (let i = 0; i < 3; i += 1) {
      const angle = timeSeconds * 2.6 + (i * Math.PI * 2) / 3;
      const sx = sp.x + Math.cos(angle) * ppu * 0.56 * scale;
      const sy =
        sp.y - ppu * 0.52 * scale + Math.sin(angle) * ppu * 0.22 * scale;
      ctx.fillStyle = "#bae6fd";
      ctx.strokeStyle = "#0369a1";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(sx, sy - 7);
      ctx.lineTo(sx + 5, sy);
      ctx.lineTo(sx, sy + 7);
      ctx.lineTo(sx - 5, sy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else if (gameplay.affinityPath === "verdant") {
    // Sprouting emerald antlers / leaf crown
    ctx.strokeStyle = "#15803d";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sp.x + side * 8, headY + 6);
      ctx.lineTo(sp.x + side * 18, headY - 10);
      ctx.lineTo(sp.x + side * 24, headY - 16);
      ctx.moveTo(sp.x + side * 15, headY - 5);
      ctx.lineTo(sp.x + side * 11, headY - 15);
      ctx.stroke();

      // Little emerald leaf bud
      ctx.fillStyle = "#4ade80";
      ctx.strokeStyle = "#263349";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(
        sp.x + side * 24,
        headY - 16,
        6,
        3.5,
        side * 0.5,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.stroke();
    }
  }

  // Stage II–IV golden crest pips above the character
  if (stage.crestCount > 0) {
    const topY = headY - (gameplay.affinityPath ? 24 : 4);
    const spacing = 11;
    const startX = sp.x - ((stage.crestCount - 1) * spacing) / 2;
    ctx.fillStyle = gameplay.affinityPath
      ? gameplay.stats.attackColor
      : "#facc15";
    ctx.strokeStyle = "#263349";
    ctx.lineWidth = 1.5;
    for (let i = 0; i < stage.crestCount; i += 1) {
      ctx.beginPath();
      ctx.arc(startX + i * spacing, topY, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // Translucent barrier shield bubble when Turtle Barrier / Spiny Shell is active
  if (gameplay.playerBarrier.amount > 0) {
    const bubbleCenterY = sp.y - ppu * 0.42 * scale;
    const bubbleR = ppu * 0.68 * scale * pulse;
    ctx.save();
    ctx.fillStyle = "rgba(34, 197, 94, 0.16)";
    ctx.strokeStyle = "#16a34a";
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(sp.x, bubbleCenterY, bubbleR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([8, 6]);
    ctx.lineDashOffset = -timeSeconds * 24;
    ctx.strokeStyle = "#86efac";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(sp.x, bubbleCenterY, bubbleR - 3, 0, Math.PI * 2);
    ctx.stroke();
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
    ctx.save();
    ctx.strokeStyle = "#0ea5e9";
    ctx.lineWidth = 2.4;
    ctx.globalAlpha = 0.72;
    for (let i = 0; i < 3; i += 1) {
      const wy = sp.y - 6 - i * 11;
      const wobble = Math.sin(timeSeconds * 8 + i) * 4;
      ctx.beginPath();
      ctx.moveTo(sp.x - ppu * 0.72 * scale + wobble, wy);
      ctx.lineTo(sp.x - ppu * 0.34 * scale + wobble, wy);
      ctx.stroke();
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

  // Animated golden ping above the character when an Evolution choice or Stat Points are waiting
  const needsEvolution =
    gameplay.pendingEvolutionChoice && !gameplay.affinityPath;
  const needsStats = gameplay.unspentStatPoints > 0;
  const pingPhase = (timeSeconds * 1.35) % 1;
  const bob = Math.sin(timeSeconds * 5.2) * 4;
  let indicatorOffset = 26;

  if (needsEvolution) {
    const pingY = headY - indicatorOffset + bob;
    ctx.save();
    ctx.globalAlpha = Math.max(0, (1 - pingPhase) * 0.85);
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 3 * (1 - pingPhase * 0.5);
    ctx.beginPath();
    ctx.arc(sp.x, pingY, 10 + pingPhase * 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    drawWorldLabel(ctx, sp.x, pingY, "✦ EVOLVE [E]", "#fef08a", "#d97706");
    indicatorOffset += 28;
  }

  if (needsStats) {
    const statY = headY - indicatorOffset + bob;
    if (!needsEvolution) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, (1 - pingPhase) * 0.8);
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 2.6 * (1 - pingPhase * 0.5);
      ctx.beginPath();
      ctx.arc(sp.x, statY, 8 + pingPhase * 20, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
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
