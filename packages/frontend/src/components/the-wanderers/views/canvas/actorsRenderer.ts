import { getAbilityVfxImage } from "../../data/abilityVisualSet";
import {
  drawGroundGlow,
  drawPaintedLaneDecal,
  drawPaintedRingDecal,
  drawSoftContactShadow,
  drawTimingSweepRing,
  extractBossVisualKey,
  getBossParticleImage,
  getSharedEnemyVfxImage,
} from "../../data/bossParticleSet";
import { preloadEvolutionCompanionArt } from "../../data/companionVisualSet";
import {
  type AlphaVisualKey,
  type BossVisualKey,
  ensureBossVisualSetRegistered,
  LAZY_ENEMY_VISUAL_KEYS,
} from "../../data/enemyVisualSet";
import {
  ensureBranchHeroVisualSetRegistered,
  getHeroVisualSetForEvolution,
} from "../../data/heroVisualSet";
import { ENEMY_ARCHETYPES } from "../../data/regionContent";
import { computeBossIntroCutsceneState } from "../../logic/bossIntroCutscene";
import {
  type BossColossalShape,
  buildBossTelegraphShape,
  getActiveBossAttackSlot,
  isBossColossalShape,
} from "../../logic/bossLab";
import type { CompanionInstance } from "../../logic/companions";
import {
  type CoopPartyMember,
  REVIVE_RADIUS,
} from "../../logic/coopMultiplayer";
import {
  buildEnemyTelegraphShape,
  type EnemyBodyShape,
  resolveEnemyBodyShape,
} from "../../logic/enemyLab";
import {
  BOSS_REVEAL_DURATION_SECONDS,
  type DyingEnemy,
  ENEMY_HIT_FLASH_SECONDS,
  type EnemyInstance,
  isBossDormant,
} from "../../logic/gameplayLoop";
import {
  collectEnemyStatusBadges,
  type StatusBadge,
  type StatusGlyphKind,
  statusDurationRatio,
} from "../../logic/statusIndicators";
import {
  type GridPoint,
  type WorldCamera,
  worldToScreen,
} from "../../logic/wandererSimulation";
import {
  drawBossColossalShape,
  drawBossEncounterOverlays,
} from "../bossBodyShapes";
import { drawExtendedEnemyShape } from "../enemyBodyShapes";
import { drawWorldLabel } from "./canvasHelpers";
import { heroSpriteSize } from "./heroSize";
import { drawVisualSetSlot, type VisualMotionState } from "./visualSetResolver";

/**
 * Visual-only scale multipliers applied to hand-drawn enemy sprites so every
 * silhouette reads proportionally against the Egg Hero (`~1.44` world units)
 * without altering combat hitboxes or collision radii.
 */
function getEnemyVisualScaleMultiplier(
  visualSetId: string | undefined,
  isAlpha: boolean,
): number {
  switch (visualSetId) {
    case "the-wanderers-enemy-alpha-bramble-sprite":
      return isAlpha ? 2.05 : 1.35;
    case "the-wanderers-enemy-fire-elemental":
      return isAlpha ? 2.28 : 1.5;
    case "the-wanderers-enemy-hoarfrost-warden":
      return isAlpha ? 2.15 : 1.45;
    case "the-wanderers-enemy-phoenix":
      return isAlpha ? 2.38 : 1.58;
    case "the-wanderers-enemy-mushroom-archer":
      return 1.52;
    case "the-wanderers-enemy-rootcaller":
      return 1.68;
    case "the-wanderers-enemy-stoneback-mimic":
      return 1.24;
    case "the-wanderers-enemy-loam-burrower":
      return 1.2;
    case "the-wanderers-enemy-acorn-sproutling":
      return 1.15;
    case "the-wanderers-enemy-rime-wing":
      return 1.58;
    case "the-wanderers-enemy-glacier-shell":
      return 1.48;
    case "the-wanderers-enemy-frost-prism":
      return 1.46;
    case "the-wanderers-enemy-permafrost-spire":
      return 1.72;
    default:
      return 1;
  }
}

/**
 * Draws the sketchbook silhouette for an enemy archetype centered around `sp`.
 * Shared between living enemies and their death animation frames.
 */
function drawEnemyBody(
  ctx: CanvasRenderingContext2D,
  kind: EnemyInstance["kind"],
  facing: -1 | 1,
  sp: GridPoint,
  r: number,
  bounce: number,
  timeSeconds: number,
  fill: string,
  isBoss: boolean,
  isFlashing: boolean,
  bodyShape?: EnemyBodyShape,
  isDisguised = false,
  colossalShape?: BossColossalShape,
): void {
  if (
    colossalShape &&
    drawBossColossalShape(
      ctx,
      colossalShape,
      facing,
      sp,
      r,
      bounce,
      timeSeconds,
      fill,
      isFlashing,
    )
  ) {
    return;
  }
  if (
    bodyShape &&
    drawExtendedEnemyShape(
      ctx,
      bodyShape,
      facing,
      sp,
      r,
      bounce,
      timeSeconds,
      fill,
      isFlashing,
      isDisguised,
    )
  ) {
    return;
  }
  ctx.fillStyle = fill;
  ctx.strokeStyle = "#263349";
  ctx.lineWidth = isBoss ? 3 : 2.2;

  if (kind === "slime") {
    ctx.beginPath();
    ctx.ellipse(
      sp.x,
      sp.y - r * 0.45 - bounce * 0.5,
      r * 0.92,
      r * 0.72,
      0,
      Math.PI,
      0,
    );
    ctx.quadraticCurveTo(sp.x + r * 0.95, sp.y, sp.x, sp.y + 2);
    ctx.quadraticCurveTo(
      sp.x - r * 0.95,
      sp.y,
      sp.x - r * 0.92,
      sp.y - r * 0.45 - bounce * 0.5,
    );
    ctx.fill();
    ctx.stroke();

    if (isFlashing) return;
    ctx.fillStyle = "#263349";
    const eyeOffset = facing * 4;
    ctx.beginPath();
    ctx.arc(
      sp.x - 6 + eyeOffset,
      sp.y - r * 0.48 - bounce * 0.5,
      2.8,
      0,
      Math.PI * 2,
    );
    ctx.arc(
      sp.x + 6 + eyeOffset,
      sp.y - r * 0.48 - bounce * 0.5,
      2.8,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    return;
  }

  if (kind === "sprite") {
    const cy = sp.y - r * 0.95 - bounce;
    ctx.beginPath();
    for (let i = 0; i < 10; i += 1) {
      const angle = (i * Math.PI) / 5 + timeSeconds * 0.8;
      const rad = i % 2 === 0 ? r * 0.95 : r * 0.56;
      const px = sp.x + Math.cos(angle) * rad;
      const py = cy + Math.sin(angle) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (isFlashing) return;
    ctx.fillStyle = "#fffaf0";
    ctx.beginPath();
    ctx.arc(sp.x - 5 + facing * 3, cy - 1, 3, 0, Math.PI * 2);
    ctx.arc(sp.x + 5 + facing * 3, cy - 1, 3, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  // Meadow Golem Boss — chunky stone body with golden crown
  const cy = sp.y - r * 0.82 - bounce * 0.35;
  ctx.beginPath();
  ctx.roundRect(sp.x - r * 0.85, cy - r * 0.72, r * 1.7, r * 1.48, 22);
  ctx.fill();
  ctx.stroke();

  if (isFlashing) return;
  ctx.fillStyle = "#84cc16";
  ctx.beginPath();
  ctx.ellipse(sp.x, cy - r * 0.58, r * 0.78, r * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#fef08a";
  ctx.beginPath();
  ctx.arc(sp.x - r * 0.26 + facing * 5, cy - r * 0.08, 6, 0, Math.PI * 2);
  ctx.arc(sp.x + r * 0.26 + facing * 5, cy - r * 0.08, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#facc15";
  ctx.beginPath();
  ctx.moveTo(sp.x - 16, cy - r * 0.8);
  ctx.lineTo(sp.x - 12, cy - r * 1.05);
  ctx.lineTo(sp.x - 4, cy - r * 0.88);
  ctx.lineTo(sp.x, cy - r * 1.12);
  ctx.lineTo(sp.x + 4, cy - r * 0.88);
  ctx.lineTo(sp.x + 12, cy - r * 1.05);
  ctx.lineTo(sp.x + 16, cy - r * 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

/**
 * Resolves the enemy fill color based on two-stage hit flash (bright white
 * impact peak -> vivid flashing red damage tint) and active status tints.
 */
function resolveEnemyFill(enemy: EnemyInstance, bodyColor: string): string {
  if (enemy.hitFlashSeconds > ENEMY_HIT_FLASH_SECONDS * 0.68) return "#ffffff";
  if (enemy.hitFlashSeconds > 0) return "#ef4444";
  if (enemy.chillRemainingSeconds > 0) return "#7dd3fc";
  if (enemy.poisonRemainingSeconds > 0 && enemy.poisonStacks > 0)
    return "#86efac";
  if (enemy.bluefireCurse && enemy.bluefireCurse.remainingSeconds > 0)
    return "#7dd3fc";
  if (enemy.myceliumInfection && enemy.myceliumInfection.remainingSeconds > 0)
    return "#d8b4fe";
  if (enemy.confusionRemainingSeconds > 0) return "#d8b4fe";
  if (enemy.burnRemainingSeconds > 0) return "#fdba74";
  return bodyColor;
}

/**
 * Draws a distinct vector silhouette for a status effect centered at `(0, 0)`
 * so status types remain readable without relying on color alone.
 */
function drawStatusGlyph(
  ctx: CanvasRenderingContext2D,
  glyph: StatusGlyphKind,
  color: string,
  size: number,
): void {
  const s = size;
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 1.2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (glyph === "burn") {
    // Flame tongue silhouette
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.bezierCurveTo(s * 0.72, -s * 0.35, s * 0.75, s * 0.55, 0, s * 0.85);
    ctx.bezierCurveTo(-s * 0.75, s * 0.55, -s * 0.72, -s * 0.35, 0, -s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (glyph === "chill") {
    // Six-point snowflake crystal
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 3; i += 1) {
      const a = (i * Math.PI) / 3;
      const dx = Math.cos(a) * s * 0.85;
      const dy = Math.sin(a) * s * 0.85;
      ctx.beginPath();
      ctx.moveTo(-dx, -dy);
      ctx.lineTo(dx, dy);
      ctx.stroke();
    }
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (glyph === "bleed") {
    // Sharp crimson teardrop
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.92);
    ctx.bezierCurveTo(s * 0.72, s * 0.05, s * 0.65, s * 0.88, 0, s * 0.88);
    ctx.bezierCurveTo(-s * 0.65, s * 0.88, -s * 0.72, s * 0.05, 0, -s * 0.92);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (glyph === "poison") {
    // Cluster of 3 toxic bubbles
    ctx.beginPath();
    ctx.arc(-s * 0.22, s * 0.28, s * 0.44, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(s * 0.34, -s * 0.05, s * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-s * 0.08, -s * 0.52, s * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (glyph === "confusion") {
    // Crisp question-mark silhouette
    ctx.fillStyle = color;
    ctx.font = `900 ${Math.round(s * 2.1)}px var(--font-inter), system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("?", 0, s * 0.08);
    ctx.restore();
    return;
  }

  if (glyph === "stun") {
    // Four-point dizzy star
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4 - Math.PI / 2;
      const rad = i % 2 === 0 ? s * 0.95 : s * 0.36;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Mark / default diamond rune
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.9);
  ctx.lineTo(s * 0.72, 0);
  ctx.lineTo(0, s * 0.9);
  ctx.lineTo(-s * 0.72, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws Hades-style overhead circular status badges with radial duration sweeps
 * and stack count pips above an enemy's HP bar.
 */
function drawOverheadStatusRow(
  ctx: CanvasRenderingContext2D,
  badges: readonly StatusBadge[],
  centerX: number,
  rowY: number,
  timeSeconds: number,
  radius = 9.5,
): void {
  if (badges.length === 0) return;
  const visible = badges.slice(0, 5);
  const spacing = radius * 2 + 5;
  const startX = centerX - ((visible.length - 1) * spacing) / 2;

  for (let i = 0; i < visible.length; i += 1) {
    const badge = visible[i];
    if (!badge) continue;
    const cx = startX + i * spacing;
    const ratio = statusDurationRatio(badge);
    const expiring = badge.remainingSeconds < 0.6;
    const blinkAlpha = expiring
      ? 0.55 + Math.abs(Math.sin(timeSeconds * 16)) * 0.45
      : 1;
    const atMaxStacks =
      badge.stacks !== undefined &&
      badge.maxStacks !== undefined &&
      badge.stacks >= badge.maxStacks;

    ctx.save();
    ctx.globalAlpha = blinkAlpha;

    // Backing disc with dark sketchbook outline
    ctx.fillStyle = badge.bgColor;
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, rowY, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Radial duration sweep arc (clockwise from 12 o'clock)
    if (ratio > 0) {
      ctx.strokeStyle = atMaxStacks ? "#facc15" : badge.accentColor;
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

    // Center vector glyph
    ctx.translate(cx, rowY);
    drawStatusGlyph(ctx, badge.glyph, badge.accentColor, radius * 0.54);
    ctx.restore();

    // Stack count pill tucked at bottom-right when stacked
    if (badge.stacks !== undefined && badge.stacks > 0) {
      const px = cx + radius * 0.72;
      const py = rowY + radius * 0.68;
      ctx.save();
      ctx.fillStyle = atMaxStacks ? "#facc15" : "#1e293b";
      ctx.strokeStyle = "#fffaf0";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(px, py, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = atMaxStacks ? "#1e293b" : "#ffffff";
      ctx.font = "900 9px var(--font-inter), system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(badge.stacks), px, py + 0.5);
      ctx.restore();
    }
  }
}

/**
 * Draws layered diegetic status particles (flames, frost shards, crimson drops,
 * and mark runes) directly around an afflicted enemy so multiple simultaneous
 * statuses never hide one another.
 */
function drawEnemyStatusVfx(
  ctx: CanvasRenderingContext2D,
  enemy: EnemyInstance,
  sp: GridPoint,
  r: number,
  timeSeconds: number,
): void {
  const cy = sp.y - r * 0.55;

  // Burn: flickering flame licks rising around the silhouette (scaled by burnStacks)
  if (enemy.burnRemainingSeconds > 0) {
    const burnStacks = Math.max(1, enemy.burnStacks ?? 1);
    const lickCount = Math.min(6, 2 + Math.ceil(burnStacks * 0.6));
    ctx.save();
    for (let i = 0; i < lickCount; i += 1) {
      const phase = (timeSeconds * 3.4 + i * 0.31) % 1;
      const fx = sp.x + Math.sin(timeSeconds * 6 + i * 2.1) * r * 0.68;
      const fy = sp.y - r * 0.15 - phase * r * 1.15;
      const flameH = (1 - phase * 0.55) * (9 + Math.min(4, burnStacks * 0.4));
      ctx.globalAlpha = (1 - phase) * 0.9;
      ctx.fillStyle = i % 2 === 0 ? "#f97316" : "#facc15";
      ctx.strokeStyle = "#7c2d12";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(fx, fy - flameH);
      ctx.quadraticCurveTo(fx + 4.5, fy, fx, fy + 3);
      ctx.quadraticCurveTo(fx - 4.5, fy, fx, fy - flameH);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    if (burnStacks > 1) {
      const badgeX = sp.x + r * 0.72;
      const badgeY = sp.y - r * 1.05;
      ctx.globalAlpha = 0.95;
      ctx.font = "900 10px var(--font-inter), system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const label = `×${burnStacks}`;
      ctx.strokeStyle = "#431407";
      ctx.lineWidth = 3;
      ctx.strokeText(label, badgeX, badgeY);
      ctx.fillStyle = "#fde047";
      ctx.fillText(label, badgeX, badgeY);
    }
    ctx.restore();
  }

  // Chill: frosty cyan orbiting ice diamonds
  if (enemy.chillRemainingSeconds > 0) {
    ctx.save();
    for (let i = 0; i < 3; i += 1) {
      const a = timeSeconds * 2.4 + (i * Math.PI * 2) / 3;
      const cx = sp.x + Math.cos(a) * (r * 0.98);
      const icy = cy + Math.sin(a) * (r * 0.34);
      ctx.fillStyle = "#bae6fd";
      ctx.strokeStyle = "#0369a1";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(cx, icy - 5.5);
      ctx.lineTo(cx + 3.6, icy);
      ctx.lineTo(cx, icy + 5.5);
      ctx.lineTo(cx - 3.6, icy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // Bleed: falling crimson droplets along the enemy's flanks
  if (enemy.bleedRemainingSeconds > 0) {
    ctx.save();
    for (let i = 0; i < 2; i += 1) {
      const phase = (timeSeconds * 2.6 + i * 0.5) % 1;
      const side = i === 0 ? -1 : 1;
      const bx = sp.x + side * r * 0.58;
      const by = cy + phase * r * 0.72;
      ctx.globalAlpha = (1 - phase * 0.75) * 0.92;
      ctx.fillStyle = "#dc2626";
      ctx.strokeStyle = "#450a0a";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(bx, by - 5);
      ctx.bezierCurveTo(bx + 3.5, by, bx + 3, by + 4.5, bx, by + 4.5);
      ctx.bezierCurveTo(bx - 3, by + 4.5, bx - 3.5, by, bx, by - 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // Bluefire Curse: eerie cyan-and-obsidian flame halo & rising cursed blue embers
  if (enemy.bluefireCurse && enemy.bluefireCurse.remainingSeconds > 0) {
    const pulse = 0.8 + Math.sin(timeSeconds * 6.5 + sp.x * 0.08) * 0.2;
    const auraRx = r * 1.15 * pulse;
    const auraRy = r * 0.58 * pulse;
    ctx.save();
    const aura = ctx.createRadialGradient(
      sp.x,
      sp.y + r * 0.16,
      r * 0.1,
      sp.x,
      sp.y + r * 0.16,
      auraRx,
    );
    aura.addColorStop(0, "rgba(224, 242, 254, 0.36)");
    aura.addColorStop(0.5, "rgba(56, 189, 248, 0.32)");
    aura.addColorStop(1, "rgba(15, 23, 42, 0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y + r * 0.16, auraRx, auraRy, 0, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < 4; i += 1) {
      const phase = (timeSeconds * 1.85 + i * 0.25) % 1;
      const mx = sp.x + Math.sin(timeSeconds * 4.2 + i * 1.9) * r * 0.65;
      const my = sp.y - phase * r * 1.4;
      const mAlpha = Math.sin(phase * Math.PI) * 0.88;
      ctx.globalAlpha = mAlpha;
      ctx.fillStyle =
        i % 3 === 0 ? "#0f172a" : i % 3 === 1 ? "#38bdf8" : "#e0f2fe";
      ctx.beginPath();
      ctx.arc(mx, my, 3.8 + (i % 2) * 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Mycelium Infection: soft bioluminescent violet-gold fungal halo & drifting spore motes
  if (enemy.myceliumInfection && enemy.myceliumInfection.remainingSeconds > 0) {
    const pulse = 0.78 + Math.sin(timeSeconds * 5.2 + sp.x * 0.05) * 0.22;
    const auraRx = r * 1.18 * pulse;
    const auraRy = r * 0.62 * pulse;
    ctx.save();
    const aura = ctx.createRadialGradient(
      sp.x,
      sp.y + r * 0.2,
      r * 0.12,
      sp.x,
      sp.y + r * 0.2,
      auraRx,
    );
    aura.addColorStop(0, "rgba(254, 240, 138, 0.34)");
    aura.addColorStop(0.5, "rgba(168, 85, 247, 0.28)");
    aura.addColorStop(1, "rgba(88, 28, 135, 0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y + r * 0.2, auraRx, auraRy, 0, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < 4; i += 1) {
      const phase = (timeSeconds * 1.25 + i * 0.25) % 1;
      const mx = sp.x + Math.sin(timeSeconds * 3.1 + i * 1.7) * r * 0.72;
      const my = sp.y - phase * r * 1.3;
      const mAlpha = Math.sin(phase * Math.PI) * 0.78;
      const mR = 5.5 + (i % 2) * 2;
      const mote = ctx.createRadialGradient(mx, my, 0, mx, my, mR);
      mote.addColorStop(
        0,
        i % 2 === 0
          ? `rgba(254, 249, 195, ${mAlpha})`
          : `rgba(233, 213, 255, ${mAlpha})`,
      );
      mote.addColorStop(0.45, `rgba(192, 132, 252, ${mAlpha * 0.4})`);
      mote.addColorStop(1, "rgba(88, 28, 135, 0)");
      ctx.fillStyle = mote;
      ctx.beginPath();
      ctx.arc(mx, my, mR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Poison: rising translucent emerald-green toxic bubbles
  if (enemy.poisonRemainingSeconds > 0 && enemy.poisonStacks > 0) {
    const bubbleCount = Math.min(4, 1 + enemy.poisonStacks);
    ctx.save();
    for (let i = 0; i < bubbleCount; i += 1) {
      const phase = (timeSeconds * 1.9 + i * 0.27) % 1;
      const bx = sp.x + Math.sin(timeSeconds * 4 + i * 1.9) * r * 0.65;
      const by = sp.y - r * 0.1 - phase * r * 1.25;
      const br = (3 + (i % 2) * 1.8) * (0.7 + phase * 0.4);
      ctx.globalAlpha = (1 - phase) * 0.9;
      ctx.fillStyle = "#4ade80";
      ctx.strokeStyle = "#14532d";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // Confusion: orbiting purple "?" motes above the enemy when confused
  if (enemy.confusionRemainingSeconds > 0) {
    const crownY = sp.y - r * 1.35;
    ctx.save();
    ctx.font = "900 13px var(--font-inter), system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = 0; i < 2; i += 1) {
      const a = timeSeconds * 3.8 + i * Math.PI;
      const qx = sp.x + Math.cos(a) * Math.max(12, r * 0.68);
      const qy = crownY + Math.sin(a) * 5;
      ctx.strokeStyle = "#3b0764";
      ctx.lineWidth = 3;
      ctx.strokeText("?", qx, qy);
      ctx.fillStyle = "#d8b4fe";
      ctx.fillText("?", qx, qy);
    }
    ctx.restore();
  }

  // Marks: pulsing diamond target sigil on the enemy body
  if (enemy.marks.length > 0) {
    const pulse = 1 + Math.sin(timeSeconds * 7.5) * 0.12;
    const size = Math.max(8, r * 0.36) * pulse;
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(sp.x, cy - size);
    ctx.lineTo(sp.x + size, cy);
    ctx.lineTo(sp.x, cy + size);
    ctx.lineTo(sp.x - size, cy);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Draws a crisp ground indicator ring beneath a living enemy so threats
 * read immediately against the sunlit sketchbook terrain.
 * Alphas get an ornate rotating double golden-amber crown ring so they
 * read unmistakably as elite Relic Guardians.
 */
function drawEnemyRedCircle(
  ctx: CanvasRenderingContext2D,
  sp: GridPoint,
  r: number,
  isBoss: boolean,
  timeSeconds: number,
  phaseOffset: number,
  isAlpha = false,
  isThreatActive = false,
): void {
  const pulse =
    1 +
    Math.sin(timeSeconds * (isThreatActive ? 4.8 : 2.6) + phaseOffset) *
      (isThreatActive ? 0.045 : 0.02);
  let rxScale = 1.08;
  let ryScale = 0.48;
  if (isBoss) {
    rxScale = 1.18;
    ryScale = 0.56;
  } else if (isAlpha) {
    rxScale = 1.24;
    ryScale = 0.58;
  }
  const rx = r * rxScale * pulse;
  const ry = r * ryScale * pulse;

  if (isAlpha && !isBoss) {
    // Soft amber ground aura + subtle rotating gold elite crest
    drawGroundGlow(
      ctx,
      sp.x,
      sp.y + 3,
      rx * 1.18,
      ry * 1.18,
      "245, 158, 11",
      0.24,
    );
    ctx.save();
    ctx.strokeStyle = "rgba(250, 204, 21, 0.72)";
    ctx.lineWidth = 2.0;
    ctx.setLineDash([10, 7]);
    ctx.lineDashOffset = -timeSeconds * 24;
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y + 3, rx * 1.14, ry * 1.14, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = "rgba(180, 83, 9, 0.75)";
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y + 3, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y + 3, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    // 4 cardinal diamond ticks anchoring the elite ring
    for (let i = 0; i < 4; i += 1) {
      const a = (i * Math.PI) / 2 + timeSeconds * 0.45;
      const tx = sp.x + Math.cos(a) * rx * 1.08;
      const ty = sp.y + 3 + Math.sin(a) * ry * 1.08;
      ctx.fillStyle = "#fde047";
      ctx.strokeStyle = "#263349";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(tx, ty - 4);
      ctx.lineTo(tx + 4, ty);
      ctx.lineTo(tx, ty + 4);
      ctx.lineTo(tx - 4, ty);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Subtle modern RPG hostile indicator (inspired by Hades / Death's Door):
  // feathered warm-crimson radial wash beneath feet + delicate hairline rim
  // that only sharpens when aggroed, attacking, or on bosses — keeping true
  // bright-red danger reserved for actual attack telegraphs.
  const glowAlpha = isBoss ? 0.22 : isThreatActive ? 0.2 : 0.12;
  drawGroundGlow(
    ctx,
    sp.x,
    sp.y + 3,
    rx * 1.12,
    ry * 1.12,
    "185, 28, 28",
    glowAlpha,
  );

  ctx.save();
  if (isBoss) {
    ctx.strokeStyle = "rgba(185, 28, 28, 0.56)";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y + 3, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "rgba(220, 38, 38, 0.28)";
    ctx.lineWidth = 1.4;
    ctx.setLineDash([8, 6]);
    ctx.lineDashOffset = -timeSeconds * 16;
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y + 3, rx * 1.13, ry * 1.13, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    ctx.strokeStyle = isThreatActive
      ? "rgba(220, 38, 38, 0.62)"
      : "rgba(153, 27, 27, 0.34)";
    ctx.lineWidth = isThreatActive ? 1.9 : 1.4;
    if (!isThreatActive) {
      ctx.setLineDash([5, 4]);
    }
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y + 3, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

/**
 * Draws a single enemy with sketchbook styling, red ground indicator circle,
 * status rings, telegraph zone, and a compact HP bar when damaged.
 */
export function drawEnemy(
  ctx: CanvasRenderingContext2D,
  enemy: EnemyInstance,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
  hideHud = false,
  allEnemies?: readonly EnemyInstance[],
): void {
  const sp = worldToScreen(enemy.position, camera, width, height);
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const arch = ENEMY_ARCHETYPES[enemy.kind];
  const construct = enemy.construct;
  const bState = enemy.behaviorState;
  const bossColossal =
    enemy.bossConstruct && isBossColossalShape(enemy.bossConstruct.bodyShape)
      ? enemy.bossConstruct.bodyShape
      : undefined;

  // Dormant bosses stay visibly looming inside their sanctum circle, calmly breathing
  // with NO red aggro ring, NO attack telegraphs, and NO HP bar until entered.
  if (isBossDormant(enemy)) {
    const dormantR =
      arch.radius * ppu * (construct ? construct.scale : 1) * 0.96;
    const slumberBreath =
      Math.sin(timeSeconds * 1.45 + enemy.homePoint.x) * 2.5;
    const dormantFill = construct ? construct.accentColor : arch.bodyColor;
    const dormantShape = construct
      ? resolveEnemyBodyShape(construct)
      : undefined;
    ctx.save();
    // Soft feathered contact shadow seating the boss naturally onto the sanctum floor
    drawSoftContactShadow(
      ctx,
      sp.x,
      sp.y + 6,
      dormantR * 1.04,
      dormantR * 0.42,
      0.42,
    );

    ctx.globalAlpha = 0.92;
    const bossKeyFromSet = extractBossVisualKey(enemy.visualSet) ?? "";
    if (
      LAZY_ENEMY_VISUAL_KEYS.has(
        bossKeyFromSet as BossVisualKey | AlphaVisualKey,
      )
    ) {
      ensureBossVisualSetRegistered(
        bossKeyFromSet as BossVisualKey | AlphaVisualKey,
      );
    }
    const drewDormantCustom = drawVisualSetSlot(ctx, enemy.visualSet, "idle", {
      defaultSlot: "idle",
      elapsedMs: timeSeconds * 1000,
      facingDirX: enemy.facing,
      motionState: "idle",
      ppu,
      scaleWorldUnits: (dormantR / Math.max(1, ppu)) * 2.1,
      screenX: sp.x,
      screenY: sp.y,
      timeSeconds,
    });
    if (!drewDormantCustom) {
      drawEnemyBody(
        ctx,
        enemy.kind,
        enemy.facing,
        sp,
        dormantR,
        slumberBreath,
        timeSeconds,
        dormantFill,
        true,
        false,
        dormantShape,
        false,
        bossColossal,
      );
    }
    ctx.restore();
    return;
  }
  const revealLeft = enemy.bossRevealSeconds ?? 0;
  const revealProgress =
    revealLeft > 0
      ? Math.max(
          0.15,
          1 - Math.min(1, revealLeft / BOSS_REVEAL_DURATION_SECONDS),
        )
      : 1;
  const visualScaleMultiplier = getEnemyVisualScaleMultiplier(
    enemy.visualSet?.id,
    enemy.isAlpha,
  );
  const r =
    arch.radius *
    ppu *
    (enemy.isAlpha ? 1.38 : 1) *
    visualScaleMultiplier *
    (construct ? construct.scale : 1) *
    (0.55 + 0.45 * revealProgress);
  const bounce = Math.abs(Math.sin(timeSeconds * 5 + enemy.position.x)) * 4;
  const baseBodyColor = construct ? construct.accentColor : arch.bodyColor;

  // Burrowing underground visual: hand-painted rumbling mound + painted telegraph & erupt ring
  if (bState && (bState.phase === "burrowing" || bState.phase === "emerging")) {
    ctx.save();
    const isEmerging = bState.phase === "emerging";
    const progress = isEmerging
      ? 1 -
        Math.max(0, bState.phaseRemainingSeconds) /
          Math.max(0.05, bState.phaseDurationSeconds)
      : 0.45;
    const moundR = r * (isEmerging ? 1.38 + progress * 0.42 : 1.18);
    const tremorX = Math.sin(timeSeconds * 48) * (isEmerging ? 3.5 : 1.8);

    if (isEmerging) {
      const eruptR = 2.35 * ppu;
      if (
        !drawPaintedRingDecal(
          ctx,
          sp.x,
          sp.y,
          eruptR,
          "telegraph-ring",
          0.42 + progress * 0.34,
        )
      ) {
        ctx.fillStyle = `rgba(220, 38, 38, ${0.12 + progress * 0.22})`;
        ctx.strokeStyle = "rgba(239, 68, 68, 0.85)";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, eruptR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      drawTimingSweepRing(ctx, sp.x, sp.y, eruptR, progress, "#fef08a");

      const eruptImg = getSharedEnemyVfxImage("burrow-erupt-burst");
      if (eruptImg && progress > 0.35) {
        const burstP = (progress - 0.35) / 0.65;
        const burstSize = eruptR * (1.2 + burstP * 1.15);
        ctx.save();
        ctx.globalAlpha = Math.max(0.15, burstP * 0.92);
        ctx.drawImage(
          eruptImg,
          sp.x - burstSize / 2,
          sp.y - burstSize * 0.42,
          burstSize,
          burstSize * 0.84,
        );
        ctx.restore();
      }
    }

    const moundImg = getSharedEnemyVfxImage("burrow-mound");
    if (moundImg) {
      const mw = moundR * 2.3;
      const mh = mw * 0.78;
      drawSoftContactShadow(ctx, sp.x, sp.y + 4, mw * 0.42, mh * 0.24, 0.28);
      ctx.drawImage(
        moundImg,
        sp.x + tremorX - mw / 2,
        sp.y - mh * 0.68,
        mw,
        mh,
      );
    } else {
      ctx.fillStyle = "rgba(120, 72, 34, 0.55)";
      ctx.strokeStyle = isEmerging
        ? "rgba(220, 38, 38, 0.85)"
        : "rgba(92, 56, 28, 0.8)";
      ctx.lineWidth = isEmerging ? 2.6 : 2;
      ctx.beginPath();
      ctx.ellipse(
        sp.x + tremorX,
        sp.y + 2,
        moundR,
        moundR * 0.48,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Teleporting visual: shimmering arrival sigil at blink destination
  if (bState && bState.phase === "teleporting" && bState.phaseTargetPos) {
    const destPx = worldToScreen(bState.phaseTargetPos, camera, width, height);
    const progress =
      1 -
      Math.max(0, bState.phaseRemainingSeconds) /
        Math.max(0.05, bState.phaseDurationSeconds);
    ctx.save();
    ctx.strokeStyle = construct?.accentColor ?? "#7e22ce";
    ctx.lineWidth = 2.5;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(destPx.x, destPx.y, r * (1.35 - progress * 0.35), 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = `rgba(126, 34, 206, ${0.16 + progress * 0.24})`;
    ctx.beginPath();
    ctx.arc(destPx.x, destPx.y, r * 0.95, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Stationary Turret stone anchor pedestal underneath
  if (construct?.movementBehavior === "turret") {
    ctx.save();
    ctx.fillStyle = "#64748b";
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y + 4, r * 1.15, r * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Disguised Mimic: hand-drawn sprite crouching still (or camouflaged fallback when unauthored)
  const bodyShape = construct ? resolveEnemyBodyShape(construct) : undefined;
  if (bState?.phase === "disguised") {
    ctx.save();
    drawSoftContactShadow(ctx, sp.x, sp.y + 4, r * 0.92, r * 0.38, 0.3);
    const drewSprite = drawVisualSetSlot(ctx, enemy.visualSet, "disguised", {
      defaultSlot: "idle",
      elapsedMs: 0,
      facingDirX: enemy.facing,
      ppu,
      scaleWorldUnits: (r * 2.15) / Math.max(1, ppu),
      screenX: sp.x,
      screenY: sp.y,
      timeSeconds: 0,
    });
    if (!drewSprite) {
      ctx.globalAlpha =
        bodyShape === "mimic-chest"
          ? 0.94
          : 0.42 + Math.sin(timeSeconds * 3.5) * 0.08;
      drawEnemyBody(
        ctx,
        enemy.kind,
        enemy.facing,
        sp,
        r * 0.94,
        0,
        timeSeconds,
        bodyShape === "mimic-chest" ? baseBodyColor : "#78716c",
        enemy.isBoss,
        false,
        bodyShape,
        true,
      );
    }
    ctx.restore();
    return;
  }

  // Kamikaze self-destruct painted warning ring + fiery explosion core preview
  if (bState?.phase === "arming-detonate") {
    const prog =
      1 -
      Math.max(0, bState.phaseRemainingSeconds) /
        Math.max(0.05, bState.phaseDurationSeconds);
    const blastR = 2.65 * ppu;
    ctx.save();
    if (
      !drawPaintedRingDecal(
        ctx,
        sp.x,
        sp.y,
        blastR,
        "telegraph-ring",
        0.46 + prog * 0.38,
      )
    ) {
      ctx.fillStyle = `rgba(239, 68, 68, ${0.18 + prog * 0.32})`;
      ctx.strokeStyle = "rgba(220, 38, 38, 0.95)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, blastR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    drawTimingSweepRing(ctx, sp.x, sp.y, blastR, prog, "#fef08a");
    const blastImg = getSharedEnemyVfxImage("explosion-burst");
    if (blastImg && prog > 0.5) {
      const bp = (prog - 0.5) / 0.5;
      const bSize = blastR * (0.45 + bp * 1.1);
      ctx.globalAlpha = 0.25 + bp * 0.55;
      ctx.drawImage(blastImg, sp.x - bSize / 2, sp.y - bSize / 2, bSize, bSize);
    }
    ctx.restore();
  }

  // Draw attack telegraph zone first so it sits under the enemy
  if (enemy.telegraphRemainingSeconds > 0 && enemy.telegraphTarget) {
    const totalTelegraph =
      enemy.telegraphDurationSeconds ??
      (bState?.phase === "leaping"
        ? bState.phaseDurationSeconds
        : construct
          ? construct.stats.telegraphSeconds
          : arch.telegraphSeconds);
    const progress = Math.max(
      0,
      Math.min(
        1,
        1 - enemy.telegraphRemainingSeconds / Math.max(0.05, totalTelegraph),
      ),
    );
    ctx.save();
    if (construct) {
      const shape =
        enemy.bossConstruct && enemy.bossRuntime
          ? buildBossTelegraphShape(
              enemy.bossConstruct,
              enemy.bossRuntime,
              construct,
              bState,
              enemy.position,
              enemy.telegraphTarget,
            )
          : buildEnemyTelegraphShape(
              construct,
              bState,
              enemy.position,
              enemy.telegraphTarget,
            );
      if (shape.kind === "rays") {
        for (const line of shape.lines) {
          const fromPx = worldToScreen(line.from, camera, width, height);
          const toPx = worldToScreen(line.to, camera, width, height);
          if (shape.style === "beam" || shape.style === "dash") {
            const widthPx = Math.max(16, line.width * ppu);
            if (
              !drawPaintedLaneDecal(
                ctx,
                fromPx.x,
                fromPx.y,
                toPx.x,
                toPx.y,
                widthPx,
                0.42 + progress * 0.5,
              )
            ) {
              ctx.strokeStyle = `rgba(185, 28, 28, ${0.16 + progress * 0.24})`;
              ctx.lineWidth = widthPx;
              ctx.lineCap = "round";
              ctx.beginPath();
              ctx.moveTo(fromPx.x, fromPx.y);
              ctx.lineTo(toPx.x, toPx.y);
              ctx.stroke();
            }
          } else {
            ctx.strokeStyle = `rgba(220, 38, 38, ${0.42 + progress * 0.48})`;
            ctx.lineWidth = 2.5;
            ctx.setLineDash([6, 6]);
            ctx.beginPath();
            ctx.moveTo(fromPx.x, fromPx.y);
            ctx.lineTo(toPx.x, toPx.y);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }
      } else if (shape.kind === "multi-circle") {
        for (const circle of shape.circles) {
          const cPx = worldToScreen(circle.center, camera, width, height);
          const cR = circle.radius * ppu;
          const drewOuter = drawPaintedRingDecal(
            ctx,
            cPx.x,
            cPx.y,
            cR,
            "telegraph-ring",
            0.38 + progress * 0.48,
            progress * 0.4,
          );
          if (!drewOuter) {
            ctx.fillStyle = `rgba(185, 28, 28, ${0.12 + progress * 0.2})`;
            ctx.beginPath();
            ctx.arc(cPx.x, cPx.y, cR, 0, Math.PI * 2);
            ctx.fill();
          }
          drawTimingSweepRing(ctx, cPx.x, cPx.y, cR, progress, "#fef08a");
        }
      } else {
        const centerPx = worldToScreen(shape.center, camera, width, height);
        const zoneR = shape.radius * ppu;
        const decalSlot =
          shape.style === "shield"
            ? "safe-ring"
            : shape.style === "summon"
              ? "vulnerable-ring"
              : "telegraph-ring";
        const drewZone = drawPaintedRingDecal(
          ctx,
          centerPx.x,
          centerPx.y,
          zoneR,
          decalSlot,
          0.46 + progress * 0.44,
          progress * 0.28,
        );
        if (drewZone) {
          drawTimingSweepRing(
            ctx,
            centerPx.x,
            centerPx.y,
            zoneR,
            progress,
            shape.style === "shield" ? "#d1fae5" : "#fef08a",
          );
        } else {
          const rgb =
            shape.style === "shield"
              ? "14, 165, 233"
              : shape.style === "summon"
                ? "126, 34, 206"
                : "185, 28, 28";
          ctx.fillStyle = `rgba(${rgb}, ${0.12 + progress * 0.2})`;
          ctx.strokeStyle = `rgba(${rgb}, 0.72)`;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(centerPx.x, centerPx.y, zoneR, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
    } else if (enemy.telegraphKind === "ember-volley") {
      const dx = enemy.telegraphTarget.x - enemy.position.x;
      const dy = enemy.telegraphTarget.y - enemy.position.y;
      const baseAngle = Math.atan2(dy, dx);
      const fanLength = 5.6;
      for (const offset of [-0.26, 0, 0.26]) {
        const endWorld = {
          x: enemy.position.x + Math.cos(baseAngle + offset) * fanLength,
          y: enemy.position.y + Math.sin(baseAngle + offset) * fanLength,
        };
        const endPx = worldToScreen(endWorld, camera, width, height);
        ctx.save();
        ctx.strokeStyle = `rgba(234, 88, 12, ${0.42 + progress * 0.48})`;
        ctx.lineWidth = offset === 0 ? 4.5 : 3;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y - r * 0.45);
        ctx.lineTo(endPx.x, endPx.y);
        ctx.stroke();
        ctx.restore();
      }
    } else if (enemy.telegraphKind === "bramble-snare") {
      const centerPx = worldToScreen(
        enemy.telegraphTarget,
        camera,
        width,
        height,
      );
      const snareR = (enemy.telegraphRadius ?? 2.2) * ppu;
      ctx.save();
      const zoneImg = getAbilityVfxImage("verdant-zone");
      if (zoneImg) {
        ctx.globalAlpha = 0.28 + progress * 0.36;
        ctx.drawImage(
          zoneImg,
          centerPx.x - snareR,
          centerPx.y - snareR * 0.72,
          snareR * 2,
          snareR * 1.44,
        );
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = `rgba(101, 163, 13, ${0.14 + progress * 0.22})`;
        ctx.strokeStyle = `rgba(77, 124, 15, ${0.65 + progress * 0.3})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(centerPx.x, centerPx.y, snareR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      drawTimingSweepRing(
        ctx,
        centerPx.x,
        centerPx.y,
        snareR,
        progress,
        "#fef08a",
      );
      ctx.restore();
    } else if (enemy.telegraphKind === "magma-slam") {
      const slamR = (enemy.telegraphRadius ?? 3.2) * ppu;
      ctx.save();
      ctx.fillStyle = `rgba(234, 88, 12, ${0.16 + progress * 0.28})`;
      ctx.strokeStyle = `rgba(194, 65, 12, ${0.72 + progress * 0.26})`;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, slamR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      drawTimingSweepRing(ctx, sp.x, sp.y, slamR, progress, "#fef08a");
      ctx.restore();
    } else if (enemy.telegraphKind === "cinder-fissure") {
      const dx = enemy.telegraphTarget.x - enemy.position.x;
      const dy = enemy.telegraphTarget.y - enemy.position.y;
      const baseAngle = Math.atan2(dy, dx);
      const fanLength = enemy.telegraphRadius ?? 6.4;
      const enraged = enemy.health <= enemy.maxHealth * 0.5;
      const offsets = enraged
        ? [-0.34, -0.17, 0, 0.17, 0.34]
        : [-0.22, 0, 0.22];
      for (const offset of offsets) {
        const endWorld = {
          x: enemy.position.x + Math.cos(baseAngle + offset) * fanLength,
          y: enemy.position.y + Math.sin(baseAngle + offset) * fanLength,
        };
        const endPx = worldToScreen(endWorld, camera, width, height);
        ctx.save();
        ctx.strokeStyle = `rgba(251, 146, 60, ${0.46 + progress * 0.48})`;
        ctx.lineWidth = offset === 0 ? 5.5 : 3.5;
        ctx.setLineDash([8, 5]);
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y - r * 0.35);
        ctx.lineTo(endPx.x, endPx.y);
        ctx.stroke();
        ctx.restore();
      }
    } else if (enemy.telegraphKind === "ember-charge") {
      const dx = enemy.telegraphTarget.x - enemy.position.x;
      const dy = enemy.telegraphTarget.y - enemy.position.y;
      const dist = Math.max(0.01, Math.hypot(dx, dy));
      const enraged = enemy.health <= enemy.maxHealth * 0.5;
      const dashDist = Math.min(
        enraged ? 6.2 : 5.4,
        Math.max(2.8, dist * 0.96),
      );
      const endWorld = {
        x: enemy.position.x + (dx / dist) * dashDist,
        y: enemy.position.y + (dy / dist) * dashDist,
      };
      const endPx = worldToScreen(endWorld, camera, width, height);
      ctx.save();
      ctx.strokeStyle = `rgba(249, 115, 22, ${0.34 + progress * 0.46})`;
      ctx.lineWidth = Math.max(28, r * 1.5);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y - r * 0.2);
      ctx.lineTo(endPx.x, endPx.y);
      ctx.stroke();
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.28 + progress * 0.4})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y - r * 0.2);
      ctx.lineTo(endPx.x, endPx.y);
      ctx.stroke();
      ctx.restore();
    } else if (enemy.telegraphKind === "solar-feather-fan") {
      const dx = enemy.telegraphTarget.x - enemy.position.x;
      const dy = enemy.telegraphTarget.y - enemy.position.y;
      const baseAngle = Math.atan2(dy, dx);
      const fanLength = enemy.telegraphRadius ?? 6.6;
      const enraged = enemy.health <= enemy.maxHealth * 0.5;
      const offsets = enraged
        ? [-0.54, -0.36, -0.18, 0, 0.18, 0.36, 0.54]
        : [-0.42, -0.21, 0, 0.21, 0.42];
      for (const offset of offsets) {
        const endWorld = {
          x: enemy.position.x + Math.cos(baseAngle + offset) * fanLength,
          y: enemy.position.y + Math.sin(baseAngle + offset) * fanLength,
        };
        const endPx = worldToScreen(endWorld, camera, width, height);
        ctx.save();
        ctx.strokeStyle = `rgba(251, 191, 36, ${0.42 + progress * 0.48})`;
        ctx.lineWidth = offset === 0 ? 4.5 : 2.8;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y - r * 0.4);
        ctx.lineTo(endPx.x, endPx.y);
        ctx.stroke();
        ctx.restore();
      }
    } else if (enemy.telegraphKind === "phoenix-dive") {
      const dx = enemy.telegraphTarget.x - enemy.position.x;
      const dy = enemy.telegraphTarget.y - enemy.position.y;
      const dist = Math.max(0.01, Math.hypot(dx, dy));
      const enraged = enemy.health <= enemy.maxHealth * 0.5;
      const dashDist = Math.min(
        enraged ? 6.8 : 6.0,
        Math.max(3.0, dist * 0.98),
      );
      const endWorld = {
        x: enemy.position.x + (dx / dist) * dashDist,
        y: enemy.position.y + (dy / dist) * dashDist,
      };
      const endPx = worldToScreen(endWorld, camera, width, height);
      ctx.save();
      ctx.strokeStyle = `rgba(251, 191, 36, ${0.36 + progress * 0.46})`;
      ctx.lineWidth = Math.max(26, r * 1.45);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y - r * 0.25);
      ctx.lineTo(endPx.x, endPx.y);
      ctx.stroke();
      ctx.strokeStyle = `rgba(220, 38, 38, ${0.55 + progress * 0.35})`;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(
        endPx.x,
        endPx.y,
        (enemy.telegraphRadius ?? 2.25) * ppu * 0.55,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
      ctx.restore();
    } else if (enemy.telegraphKind === "supernova-ring") {
      const novaR = (enemy.telegraphRadius ?? 3.6) * ppu;
      ctx.save();
      ctx.fillStyle = `rgba(251, 191, 36, ${0.14 + progress * 0.28})`;
      ctx.strokeStyle = `rgba(234, 88, 12, ${0.74 + progress * 0.24})`;
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, novaR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      drawTimingSweepRing(ctx, sp.x, sp.y, novaR, progress, "#fef3c7");
      ctx.restore();
    } else if (enemy.telegraphKind === "glacier-cleave") {
      const dx = enemy.telegraphTarget.x - enemy.position.x;
      const dy = enemy.telegraphTarget.y - enemy.position.y;
      const baseAngle = Math.atan2(dy, dx);
      const reachPx = (enemy.telegraphRadius ?? 3.1) * ppu;
      ctx.save();
      ctx.fillStyle = `rgba(56, 189, 248, ${0.18 + progress * 0.28})`;
      ctx.strokeStyle = `rgba(14, 165, 233, ${0.68 + progress * 0.3})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y - r * 0.25);
      ctx.arc(
        sp.x,
        sp.y - r * 0.25,
        reachPx,
        -(baseAngle + 0.85),
        -(baseAngle - 0.85),
        false,
      );
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (enemy.telegraphKind === "frost-nova") {
      const novaR = (enemy.telegraphRadius ?? 3.2) * ppu;
      ctx.save();
      ctx.fillStyle = `rgba(56, 189, 248, ${0.14 + progress * 0.26})`;
      ctx.strokeStyle = `rgba(2, 132, 199, ${0.7 + progress * 0.28})`;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, novaR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      drawTimingSweepRing(ctx, sp.x, sp.y, novaR, progress, "#e0f2fe");
      ctx.restore();
    } else if (enemy.telegraphKind === "ice-charge") {
      const dx = enemy.telegraphTarget.x - enemy.position.x;
      const dy = enemy.telegraphTarget.y - enemy.position.y;
      const dist = Math.max(0.01, Math.hypot(dx, dy));
      const dashDist = Math.min(5.2, Math.max(2.6, dist * 0.96));
      const endWorld = {
        x: enemy.position.x + (dx / dist) * dashDist,
        y: enemy.position.y + (dy / dist) * dashDist,
      };
      const endPx = worldToScreen(endWorld, camera, width, height);
      ctx.save();
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.34 + progress * 0.44})`;
      ctx.lineWidth = Math.max(26, r * 1.45);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y - r * 0.2);
      ctx.lineTo(endPx.x, endPx.y);
      ctx.stroke();
      ctx.restore();
    } else if (enemy.telegraphKind === "thorn-lunge") {
      const dx = enemy.telegraphTarget.x - enemy.position.x;
      const dy = enemy.telegraphTarget.y - enemy.position.y;
      const dist = Math.max(0.01, Math.hypot(dx, dy));
      const dashDist = Math.min(3.6, Math.max(1.8, dist * 0.92));
      const endWorld = {
        x: enemy.position.x + (dx / dist) * dashDist,
        y: enemy.position.y + (dy / dist) * dashDist,
      };
      const endPx = worldToScreen(endWorld, camera, width, height);
      ctx.save();
      if (
        !drawPaintedLaneDecal(
          ctx,
          sp.x,
          sp.y - r * 0.2,
          endPx.x,
          endPx.y,
          Math.max(26, r * 1.35),
          0.42 + progress * 0.44,
        )
      ) {
        ctx.strokeStyle = `rgba(220, 38, 38, ${0.32 + progress * 0.36})`;
        ctx.lineWidth = Math.max(22, r * 1.35);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y - r * 0.2);
        ctx.lineTo(endPx.x, endPx.y);
        ctx.stroke();
      }
      ctx.restore();
    } else if (arch.projectileSpeed > 0) {
      const targetPx = worldToScreen(
        enemy.telegraphTarget,
        camera,
        width,
        height,
      );
      if (
        !drawPaintedLaneDecal(
          ctx,
          sp.x,
          sp.y - r * 0.4,
          targetPx.x,
          targetPx.y,
          22,
          0.36 + progress * 0.44,
        )
      ) {
        ctx.strokeStyle = "rgba(185, 28, 28, 0.5)";
        ctx.lineWidth = 2.5;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y - r * 0.4);
        ctx.lineTo(targetPx.x, targetPx.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    } else {
      const centerPx = enemy.isBoss
        ? sp
        : worldToScreen(enemy.telegraphTarget, camera, width, height);
      const slamR = arch.slamRadius * ppu;
      const drewSlam = drawPaintedRingDecal(
        ctx,
        centerPx.x,
        centerPx.y,
        slamR,
        "telegraph-ring",
        0.38 + progress * 0.5,
        progress * 0.4,
      );
      if (drewSlam) {
        drawTimingSweepRing(ctx, centerPx.x, centerPx.y, slamR, progress);
      } else {
        ctx.fillStyle = `rgba(185, 28, 28, ${0.12 + progress * 0.2})`;
        ctx.beginPath();
        ctx.arc(centerPx.x, centerPx.y, slamR, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // Compute airborne elevation when leaping (Enemy Lab leap or Boss Lab leap-slam)
  let leapOffsetY = 0;
  let bossLeapMech: Extract<
    NonNullable<NonNullable<EnemyInstance["bossRuntime"]>["activeMechanic"]>,
    { kind: "leap-slam" }
  > | null = null;
  let bossLeapProgress = 0;
  if (bState && bState.phase === "leaping") {
    const t =
      1 -
      Math.max(0, bState.phaseRemainingSeconds) /
        Math.max(0.05, bState.phaseDurationSeconds);
    leapOffsetY = Math.sin(t * Math.PI) * r * 2.4;
  } else if (enemy.bossRuntime?.activeMechanic?.kind === "leap-slam") {
    bossLeapMech = enemy.bossRuntime.activeMechanic;
    bossLeapProgress = Math.max(
      0,
      Math.min(
        1,
        1 -
          Math.max(0, bossLeapMech.remainingSeconds) /
            Math.max(0.05, bossLeapMech.durationSeconds),
      ),
    );
    leapOffsetY = Math.sin(bossLeapProgress * Math.PI) * r * 3.15;
  }

  ctx.save();
  // Grounded looming landing shadow for boss leap-slam (drawn UNDER the boss so he lands onto it)
  if (bossLeapMech) {
    const targetPx = worldToScreen(
      bossLeapMech.targetPos,
      camera,
      width,
      height,
    );
    const landR = bossLeapMech.landingRadius * ppu;
    const easeIn = bossLeapProgress * bossLeapProgress;
    // Looming dark drop shadow that swells and darkens as the boss plummets toward impact
    const shadowScale = 0.36 + easeIn * 0.64;
    drawSoftContactShadow(
      ctx,
      targetPx.x,
      targetPx.y + 4,
      landR * 0.92 * shadowScale,
      landR * 0.52 * shadowScale,
      0.24 + easeIn * 0.5,
    );
    // Faint outer painted rim framing the exact circular blast radius + crisp touchdown sweep
    drawPaintedRingDecal(
      ctx,
      targetPx.x,
      targetPx.y,
      landR,
      "telegraph-ring",
      0.24 + bossLeapProgress * 0.44,
      bossLeapProgress * 0.25,
    );
    drawTimingSweepRing(
      ctx,
      targetPx.x,
      targetPx.y,
      landR,
      bossLeapProgress,
      "#fef08a",
    );
  }

  // Soft feathered ground contact shadow beneath the actor
  const shadowScale =
    leapOffsetY > 0 ? Math.max(0.28, 1 - leapOffsetY / (r * 3.6)) : 1;
  drawSoftContactShadow(
    ctx,
    sp.x,
    sp.y + 4,
    r * 0.96 * shadowScale,
    r * 0.4 * shadowScale,
    (enemy.isBoss ? 0.4 : 0.3) * (bossLeapMech ? 0.45 : 1),
  );

  // Warding Tether aura ring
  if (construct?.interactionTraits.includes("tether-aura")) {
    const pulse = 0.88 + Math.sin(timeSeconds * 4.5) * 0.08;
    ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, 2.8 * ppu * pulse, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Bloodied Frenzy crimson pulse
  if (bState?.enraged) {
    ctx.strokeStyle = "rgba(239, 68, 68, 0.72)";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(
      sp.x,
      sp.y - leapOffsetY,
      r * (1.22 + Math.sin(timeSeconds * 10) * 0.08),
      0,
      Math.PI * 2,
    );
    ctx.stroke();
  }

  // Subtle hostile ground indicator underneath grounded enemies (hidden while airborne in a leap)
  if (leapOffsetY <= 1) {
    const isThreatActive =
      enemy.telegraphRemainingSeconds > 0 ||
      enemy.hitFlashSeconds > 0 ||
      Boolean(bState?.enraged) ||
      Math.hypot(enemy.velocity.x, enemy.velocity.y) > 0.8;
    drawEnemyRedCircle(
      ctx,
      sp,
      r,
      enemy.isBoss,
      timeSeconds,
      enemy.homePoint.x + enemy.homePoint.y,
      enemy.isAlpha,
      isThreatActive,
    );
  }

  // Orbiting dizzy golden stars above stunned enemies
  if (enemy.stunRemainingSeconds > 0) {
    const crownY = sp.y - r * 1.55;
    for (let i = 0; i < 3; i += 1) {
      const a = timeSeconds * 5.2 + (i * Math.PI * 2) / 3;
      const sx = sp.x + Math.cos(a) * Math.max(12, r * 0.62);
      const sy = crownY + Math.sin(a) * 5;
      ctx.fillStyle = "#facc15";
      ctx.strokeStyle = "#263349";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(sx, sy, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  const bossKeyActive = extractBossVisualKey(enemy.visualSet) ?? "";
  if (
    LAZY_ENEMY_VISUAL_KEYS.has(bossKeyActive as BossVisualKey | AlphaVisualKey)
  ) {
    ensureBossVisualSetRegistered(
      bossKeyActive as BossVisualKey | AlphaVisualKey,
    );
  }

  const isFlashing = enemy.hitFlashSeconds > 0;
  const isMoving = Math.hypot(enemy.velocity.x, enemy.velocity.y) > 0.12;
  let enemySlotName = "idle";
  let enemyMotionState: VisualMotionState = "idle";
  let enemyElapsedMs = timeSeconds * 1000;
  let enemyLoopMode: "loop" | "once" = "loop";

  if (enemy.isBoss && revealLeft > 0) {
    enemySlotName = "intro";
    enemyMotionState = "attack";
    enemyLoopMode = "once";
    enemyElapsedMs = computeBossIntroCutsceneState(
      enemy,
      BOSS_REVEAL_DURATION_SECONDS,
    ).roarElapsedMs;
  } else if (
    enemy.bossRuntime?.chargingRoar ||
    (enemy.bossRuntime?.invulnerableTransitionSeconds ?? 0) > 0
  ) {
    enemySlotName = "roar";
    enemyMotionState = "attack";
    enemyLoopMode = "once";
  } else if (enemy.bossConstruct && enemy.bossRuntime) {
    const activeMechKind = enemy.bossRuntime.activeMechanic?.kind;
    const activeSlot = getActiveBossAttackSlot(
      enemy.bossConstruct,
      enemy.bossRuntime,
    );
    let moveSlug: string | null = null;
    if (activeMechKind) {
      moveSlug = `attack-${activeMechKind}`;
    } else if (enemy.telegraphRemainingSeconds > 0 && activeSlot) {
      const raw =
        activeSlot.bossSignature ??
        (activeSlot.label.toLowerCase().includes("root slam")
          ? "root-slam"
          : activeSlot.label
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, "-")
              .replace(/^-|-$/g, ""));
      moveSlug = `attack-${raw}`;
    }
    const hasMoveClip =
      moveSlug !== null &&
      Boolean(enemy.visualSet?.slots.some((slot) => slot.slotId === moveSlug));
    if (hasMoveClip && moveSlug) {
      enemySlotName = moveSlug;
      enemyMotionState = "attack";
      enemyLoopMode = "once";
    } else if (isFlashing) {
      enemySlotName = "hit";
      enemyMotionState = "hit";
      enemyLoopMode = "once";
      const hitFlashRatio = Math.min(
        1,
        enemy.hitFlashSeconds / Math.max(0.01, ENEMY_HIT_FLASH_SECONDS),
      );
      enemyElapsedMs = (1 - hitFlashRatio) * ENEMY_HIT_FLASH_SECONDS * 1000;
    } else if (enemy.telegraphRemainingSeconds > 0) {
      enemySlotName = "attack";
      enemyMotionState = "attack";
      enemyLoopMode = "once";
    } else if (isMoving) {
      enemySlotName = "walk";
      enemyMotionState = "walk";
    }
  } else if (
    isFlashing &&
    enemy.visualSet?.slots.some((slot) => slot.slotId === "hit")
  ) {
    // Always start the hand-drawn hit recoil strip cleanly at frame 0 and play 0 -> 1 -> 2
    enemySlotName = "hit";
    enemyMotionState = "hit";
    enemyLoopMode = "once";
    const hitFlashRatio = Math.min(
      1,
      enemy.hitFlashSeconds / Math.max(0.01, ENEMY_HIT_FLASH_SECONDS),
    );
    enemyElapsedMs = (1 - hitFlashRatio) * ENEMY_HIT_FLASH_SECONDS * 1000;
  } else if (
    enemy.attackAnimSlot &&
    (enemy.telegraphRemainingSeconds > 0 ||
      (enemy.attackAnimRemainingSeconds ?? 0) > 0) &&
    enemy.visualSet?.slots.some((slot) => slot.slotId === enemy.attackAnimSlot)
  ) {
    enemySlotName = enemy.attackAnimSlot;
    enemyMotionState = "attack";
    enemyLoopMode = "once";
    const totalAnim = (enemy.telegraphDurationSeconds ?? 0.56) + 0.28;
    const remAnim = Math.max(
      0,
      enemy.attackAnimRemainingSeconds ?? enemy.telegraphRemainingSeconds,
    );
    enemyElapsedMs = Math.max(0, totalAnim - remAnim) * 1000;
  } else if (isFlashing) {
    enemySlotName = "hit";
    enemyMotionState = "hit";
    enemyLoopMode = "once";
    const hitFlashRatio = Math.min(
      1,
      enemy.hitFlashSeconds / Math.max(0.01, ENEMY_HIT_FLASH_SECONDS),
    );
    enemyElapsedMs = (1 - hitFlashRatio) * ENEMY_HIT_FLASH_SECONDS * 1000;
  } else if (enemy.telegraphRemainingSeconds > 0) {
    enemySlotName = "attack";
    enemyMotionState = "attack";
  } else if (isMoving) {
    enemySlotName = "walk";
    enemyMotionState = "walk";
  }
  const isTrainingDummySprite =
    enemy.visualSet?.id === "the-wanderers-enemy-training-dummy";
  const enemyWorldScale =
    (r / Math.max(1, ppu)) * (isTrainingDummySprite ? 4.2 : 2.1);

  // Expanding roar shockwave synced to the boss intro cutscene's roar beat.
  // The bold title card is rendered as a full-screen HUD overlay instead of a tiny world tag.
  if (enemy.isBoss && revealLeft > 0) {
    const cutscene = computeBossIntroCutsceneState(
      enemy,
      BOSS_REVEAL_DURATION_SECONDS,
    );
    if (cutscene.isRoaring) {
      const progress = cutscene.roarShockwaveProgress;
      const waveR = r * (0.95 + progress * 2.65);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - progress * 0.82) * 0.88;
      const introRingImg = getBossParticleImage(
        bossKeyActive,
        "shockwave-ring",
      );
      if (introRingImg) {
        const ringW = waveR * 2.2;
        const ringH = ringW * 0.56;
        ctx.drawImage(
          introRingImg,
          sp.x - ringW / 2,
          sp.y + 4 - ringH / 2,
          ringW,
          ringH,
        );
      }
      ctx.strokeStyle = cutscene.accentColor;
      ctx.lineWidth = Math.max(2.5, 7.5 * (1 - progress));
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y + 4, waveR, waveR * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  if (isFlashing) {
    const flashRatio = Math.min(
      1,
      enemy.hitFlashSeconds / Math.max(0.01, ENEMY_HIT_FLASH_SECONDS),
    );
    const hasHitClip =
      enemySlotName === "hit" &&
      Boolean(enemy.visualSet?.slots.some((slot) => slot.slotId === "hit"));
    const jitter = Math.sin(enemy.hitFlashSeconds * 110) * 4 * flashRatio;
    const joltX =
      enemy.hitRecoilDir.x * (hasHitClip ? 9 : 7) * flashRatio + jitter;
    const joltY = -enemy.hitRecoilDir.y * 5 * flashRatio;
    // Keep hand-drawn hit recoil poses crisp instead of heavily squashing them flat
    const squashX = 1 + (hasHitClip ? 0.1 : 0.28) * flashRatio;
    const squashY = hasHitClip
      ? 1 - 0.08 * flashRatio
      : Math.max(0.68, 1 - 0.26 * flashRatio);

    // Bright red impact halo around the struck enemy
    ctx.save();
    ctx.globalAlpha = flashRatio * 0.72;
    ctx.strokeStyle = "#ef4444";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse(
      sp.x,
      sp.y + 3,
      r * (1.28 + (1 - flashRatio) * 0.35),
      r * (0.62 + (1 - flashRatio) * 0.16),
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(sp.x + joltX, sp.y - leapOffsetY + joltY);
    ctx.scale(squashX, squashY);
    const drewCustomFlash = drawVisualSetSlot(
      ctx,
      enemy.visualSet,
      enemySlotName,
      {
        defaultSlot: "idle",
        elapsedMs: enemyElapsedMs,
        facingDirX: enemy.facing,
        loopMode: enemyLoopMode,
        motionState: enemyMotionState,
        ppu,
        scaleWorldUnits: enemyWorldScale,
        screenX: 0,
        screenY: 0,
        timeSeconds,
      },
    );
    if (!drewCustomFlash) {
      drawEnemyBody(
        ctx,
        enemy.kind,
        enemy.facing,
        { x: 0, y: 0 },
        r,
        0,
        timeSeconds,
        resolveEnemyFill(enemy, baseBodyColor),
        enemy.isBoss,
        enemy.hitFlashSeconds > ENEMY_HIT_FLASH_SECONDS * 0.68,
        bodyShape,
        false,
        bossColossal,
      );
    }
    ctx.restore();
  } else {
    const drewCustom = drawVisualSetSlot(ctx, enemy.visualSet, enemySlotName, {
      defaultSlot: "idle",
      elapsedMs: enemyElapsedMs,
      facingDirX: enemy.facing,
      loopMode: enemyLoopMode,
      motionState: enemyMotionState,
      ppu,
      scaleWorldUnits: enemyWorldScale,
      screenX: sp.x,
      screenY: sp.y - leapOffsetY,
      timeSeconds,
    });
    if (!drewCustom) {
      drawEnemyBody(
        ctx,
        enemy.kind,
        enemy.facing,
        { x: sp.x, y: sp.y - leapOffsetY },
        r,
        bounce,
        timeSeconds,
        resolveEnemyFill(enemy, baseBodyColor),
        enemy.isBoss,
        false,
        bodyShape,
        false,
        bossColossal,
      );
    }
  }

  // Boss Lab encounter overlays (tethered ward pylons, vulnerable punish window, sweeping lasers, shockwave rings, safe-spot cataclysm)
  if (enemy.bossConstruct && enemy.bossRuntime) {
    const pylonPts =
      enemy.bossRuntime.pylonEnemyIds.length > 0 && allEnemies
        ? allEnemies
            .filter((e) => enemy.bossRuntime?.pylonEnemyIds.includes(e.id))
            .map((e) => e.position)
        : [];
    drawBossEncounterOverlays(
      ctx,
      enemy.position,
      { x: sp.x, y: sp.y - leapOffsetY },
      r,
      enemy.bossConstruct.accentColor,
      enemy.bossRuntime,
      pylonPts,
      camera,
      width,
      height,
      timeSeconds,
      enemy.bossConstruct.bossTraits,
      bossKeyActive || undefined,
    );
  }

  // Directional frontal shield arc
  if (
    construct?.interactionTraits.includes("directional-shield") &&
    bState &&
    enemy.stunRemainingSeconds <= 0
  ) {
    ctx.save();
    ctx.strokeStyle = "#3b82f6";
    ctx.lineWidth = 4.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(
      sp.x,
      sp.y - leapOffsetY - r * 0.25,
      r * 1.18,
      bState.shieldAngleRad - 0.95,
      bState.shieldAngleRad + 0.95,
    );
    ctx.stroke();
    ctx.restore();
  }

  // Stone Shell invulnerability dome (`stone-shell-cycle`)
  if (bState?.isInvulnerableShell) {
    ctx.save();
    ctx.fillStyle = "rgba(234, 179, 8, 0.28)";
    ctx.strokeStyle = "#ca8a04";
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y - leapOffsetY - r * 0.2, r * 1.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Mirror Carapace shimmer ring (`projectile-reflect`)
  if (
    construct?.interactionTraits.includes("projectile-reflect") &&
    bState &&
    bState.phase !== "recovering" &&
    enemy.stunRemainingSeconds <= 0
  ) {
    ctx.save();
    ctx.strokeStyle = "rgba(236, 72, 153, 0.72)";
    ctx.lineWidth = 2.2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(sp.x, sp.y - leapOffsetY - r * 0.2, r * 1.15, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Active temporary barrier halo (from Ward power or Voidstone Shielder pulse)
  if (bState && bState.barrierAmount > 0) {
    ctx.save();
    ctx.strokeStyle = "rgba(250, 204, 21, 0.85)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y - leapOffsetY - r * 0.2, r * 1.32, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Armor plates pips above the enemy
  if (bState && bState.armorPlatesRemaining > 0) {
    const pipW = 7;
    const gap = 3;
    const totalW =
      bState.armorPlatesRemaining * pipW +
      (bState.armorPlatesRemaining - 1) * gap;
    const startX = sp.x - totalW / 2;
    const pipY = sp.y - leapOffsetY - r * 1.62;
    for (let i = 0; i < bState.armorPlatesRemaining; i += 1) {
      ctx.fillStyle = "#60a5fa";
      ctx.strokeStyle = "#1e3a8a";
      ctx.lineWidth = 1.2;
      ctx.fillRect(startX + i * (pipW + gap), pipY, pipW, 4);
      ctx.strokeRect(startX + i * (pipW + gap), pipY, pipW, 4);
    }
  }

  // Layered diegetic status VFX (flames, frost shards, bleed droplets, mark rune)
  drawEnemyStatusVfx(ctx, enemy, sp, r, timeSeconds);

  if (hideHud) {
    ctx.restore();
    return;
  }
  // Overhead HP bar for damaged non-boss enemies (plus bold mini-boss banner for Alphas)
  const statusBadges = collectEnemyStatusBadges(enemy);
  const showHpBar =
    !enemy.isBoss &&
    (enemy.health < enemy.maxHealth ||
      enemy.isAlpha ||
      statusBadges.length > 0);
  const hpBarY = enemy.isAlpha ? sp.y - r * 1.88 - 18 : sp.y - r * 1.75 - 12;

  // Golden Alpha 3-point predator crown crest + dark-ink ★ ALPHA badge
  if (enemy.isAlpha && !enemy.isBoss) {
    const pillW = 62;
    const pillH = 16;
    const pillX = sp.x - pillW / 2;
    const pillY = hpBarY - pillH - 4;
    const crownBaseY = pillY - 2;

    ctx.save();
    // Crown crest above the badge
    ctx.fillStyle = "#facc15";
    ctx.strokeStyle = "#263349";
    ctx.lineWidth = 1.9;
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(sp.x - 12, crownBaseY);
    ctx.lineTo(sp.x - 14, crownBaseY - 10);
    ctx.lineTo(sp.x - 5, crownBaseY - 5);
    ctx.lineTo(sp.x, crownBaseY - 14);
    ctx.lineTo(sp.x + 5, crownBaseY - 5);
    ctx.lineTo(sp.x + 14, crownBaseY - 10);
    ctx.lineTo(sp.x + 12, crownBaseY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing jewel pip in the center crown peak
    ctx.fillStyle = "#ea580c";
    ctx.beginPath();
    ctx.arc(sp.x, crownBaseY - 4.5, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Dark-ink ★ ALPHA nameplate pill matching Storybook HUD tokens
    ctx.fillStyle = "#263349";
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#ffe494";
    ctx.font = "900 9.5px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("★ ALPHA", sp.x, pillY + pillH / 2 + 0.5);
    ctx.restore();
  }

  if (showHpBar) {
    const barW = enemy.isAlpha ? 82 : 42;
    const barH = enemy.isAlpha ? 10 : 6;
    const bx = sp.x - barW / 2;
    ctx.fillStyle = "#fffaf0";
    ctx.strokeStyle = "#263349";
    ctx.lineWidth = enemy.isAlpha ? 2.1 : 1.5;
    ctx.beginPath();
    ctx.roundRect(bx, hpBarY, barW, barH, enemy.isAlpha ? 5 : 3);
    ctx.fill();
    ctx.stroke();

    const fillRatio = Math.max(0, Math.min(1, enemy.health / enemy.maxHealth));
    const fillW = Math.max(0, (barW - (enemy.isAlpha ? 3 : 2)) * fillRatio);
    if (enemy.isAlpha) {
      const grad = ctx.createLinearGradient(bx, hpBarY, bx + barW, hpBarY);
      grad.addColorStop(0, "#fbbf24");
      grad.addColorStop(1, "#ea580c");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(bx + 1.5, hpBarY + 1.5, fillW, barH - 3, 3.5);
      ctx.fill();
      if (fillW > 8) {
        ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
        ctx.fillRect(bx + 3, hpBarY + 2.5, fillW - 3, 2);
      }
    } else {
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.roundRect(bx + 1, hpBarY + 1, fillW, barH - 2, 2);
      ctx.fill();
    }
  }

  // Live cumulative damage pill while practicing on an immortal Training Dummy
  const dummyTotal = Math.round(enemy.behaviorState?.dummyTotalDamage ?? 0);
  if (
    dummyTotal > 0 &&
    enemy.construct?.interactionTraits.includes("target-dummy")
  ) {
    drawWorldLabel(
      ctx,
      sp.x,
      sp.y + 18,
      `Total: ${dummyTotal.toLocaleString()}`,
      "#ffe494",
      "#263349",
    );
  }

  if (statusBadges.length > 0) {
    const badgeRowY = enemy.isAlpha
      ? hpBarY - 46
      : showHpBar
        ? hpBarY - 14
        : sp.y - r * 1.85 - 12;
    drawOverheadStatusRow(
      ctx,
      statusBadges,
      sp.x,
      badgeRowY,
      timeSeconds,
      enemy.isBoss || enemy.isAlpha ? 10.5 : 9,
    );
  }
  ctx.restore();
}

/**
 * Draws an unmistakable multi-phase enemy death animation combining best-practice
 * game-feel layers: brief white flash & squash/pop, expanding red indicator ripple,
 * ink-outlined burst particles with gravity, and billowing poof clouds that clear briskly.
 * @param ctx - Canvas 2D rendering context
 * @param dying - Defeated enemy visual state from the simulation
 * @param camera - Active follow camera
 * @param width - Viewport width in CSS pixels
 * @param height - Viewport height in CSS pixels
 * @param timeSeconds - Monotonic elapsed animation clock in seconds
 */
export function drawDyingEnemy(
  ctx: CanvasRenderingContext2D,
  dying: DyingEnemy,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const sp = worldToScreen(dying.position, camera, width, height);
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const arch = ENEMY_ARCHETYPES[dying.kind];
  const isAlphaGuardian = Boolean(dying.isAlpha && !dying.isBoss);
  const visualScaleMultiplier = getEnemyVisualScaleMultiplier(
    dying.visualSet?.id,
    isAlphaGuardian,
  );
  const r =
    arch.radius * ppu * (isAlphaGuardian ? 1.38 : 1) * visualScaleMultiplier;
  const progress = Math.min(
    1,
    Math.max(
      0,
      1 - dying.remainingSeconds / Math.max(0.01, dying.durationSeconds),
    ),
  );
  const isBoss = dying.isBoss;
  const hasCustomDeathStrip = Boolean(
    dying.visualSet?.slots.some((slot) => slot.slotId === "death"),
  );

  ctx.save();

  // Collapsing/expanding circle ripple shows immediately that the enemy is cleared
  const ringExpand = 1 + progress * (isBoss || isAlphaGuardian ? 1.15 : 0.9);
  const ringAlpha = Math.max(0, (1 - progress * 1.25) * 0.72);
  if (ringAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = ringAlpha;
    ctx.strokeStyle = isAlphaGuardian ? "#f59e0b" : "#dc2626";
    ctx.lineWidth = Math.max(
      1.5,
      (isBoss || isAlphaGuardian ? 4.2 : 3.2) * (1 - progress),
    );
    ctx.beginPath();
    ctx.ellipse(
      sp.x,
      sp.y + 3,
      r * 1.18 * ringExpand,
      r * 0.54 * ringExpand,
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
    ctx.restore();
  }

  // Hand-drawn death strip path: full upright scale -> collapse frames -> lingering hold -> smooth fade
  if (hasCustomDeathStrip) {
    const fadeStart = 0.74;
    const bodyAlpha =
      progress < fadeStart
        ? 1
        : Math.max(0, 1 - (progress - fadeStart) / (1 - fadeStart));
    drawSoftContactShadow(
      ctx,
      sp.x,
      sp.y + 4,
      r * 0.98,
      r * 0.4,
      0.34 * bodyAlpha,
    );
    if (bodyAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = bodyAlpha;
      drawVisualSetSlot(ctx, dying.visualSet, "death", {
        defaultSlot: "idle",
        elapsedMs: progress * dying.durationSeconds * 1000,
        facingDirX: dying.facing,
        loopMode: "once",
        motionState: "death",
        ppu,
        scaleWorldUnits: (r / Math.max(1, ppu)) * 2.1,
        screenX: sp.x,
        screenY: sp.y,
        timeSeconds,
      });
      ctx.restore();
    }
  } else if (progress < 0.72) {
    // Procedural/sprite body phase (0%–72%): recoil pop -> knockback tilt -> fade out
    const bodyT = progress / 0.72;
    const isWhiteFlash = progress < 0.22;
    const popScale =
      progress < 0.14 ? 1 + progress * 1.65 : 1.23 * (1 - bodyT * 0.65);
    const squashX = progress < 0.2 ? 1.24 : 1 + bodyT * 0.36;
    const squashY = progress < 0.2 ? 0.76 : Math.max(0.26, 1 - bodyT * 0.74);
    const hopOffset = Math.sin(bodyT * Math.PI) * (isBoss ? 18 : 22);
    const tilt = dying.knockbackDir.x * bodyT * 0.85;
    const bodyAlpha =
      progress < 0.28 ? 1 : Math.max(0, 1 - (bodyT - 0.28) / 0.72);
    const fallbackSlot = dying.visualSet?.slots.some(
      (slot) => slot.slotId === "hit",
    )
      ? "hit"
      : "idle";

    ctx.save();
    ctx.globalAlpha = bodyAlpha;
    ctx.translate(sp.x, sp.y - hopOffset);
    ctx.rotate(tilt);
    ctx.scale(popScale * squashX, popScale * squashY);
    const drewCustomFallback = drawVisualSetSlot(
      ctx,
      dying.visualSet,
      fallbackSlot,
      {
        defaultSlot: "idle",
        elapsedMs: progress * dying.durationSeconds * 1000,
        facingDirX: dying.facing,
        loopMode: "once",
        motionState: "death",
        ppu,
        scaleWorldUnits: (r / Math.max(1, ppu)) * 2.1,
        screenX: 0,
        screenY: 0,
        timeSeconds,
      },
    );
    if (!drewCustomFallback) {
      const dyingColor = isWhiteFlash
        ? "#ffffff"
        : (dying.accentColor ?? arch.bodyColor);
      drawEnemyBody(
        ctx,
        dying.kind,
        dying.facing,
        { x: 0, y: 0 },
        r,
        0,
        timeSeconds,
        dyingColor,
        isBoss,
        isWhiteFlash,
        dying.bodyShape,
      );
    }
    ctx.restore();
  }

  // Outward ink-outlined splatter & spark burst with gravity (starts at impact frame)
  const dyingBossKey = extractBossVisualKey(dying.visualSet);
  const debrisSprite = isBoss
    ? getBossParticleImage(dyingBossKey, "rock-debris")
    : null;
  const puffSprite = isBoss
    ? getBossParticleImage(dyingBossKey, "moss-leaf-puff")
    : null;
  const particleCount = isBoss ? 18 : 11;
  const burstProgress = Math.min(1, progress / 0.88);
  const burstAlpha = Math.max(0, 1 - burstProgress * burstProgress);
  if (burstAlpha > 0.02) {
    const maxSpread = r * (isBoss ? 3.2 : 2.9);
    const centerY = sp.y - r * 0.55;
    for (let i = 0; i < particleCount; i += 1) {
      const ratio = i / particleCount;
      const angle =
        dying.seed +
        ratio * Math.PI * 2 +
        Math.sin(dying.seed + i * 2.1) * 0.22;
      const speedScale = 0.62 + ((i * 7 + 3) % 5) * 0.14;
      const dist = maxSpread * speedScale * burstProgress ** 0.72;
      const px = sp.x + Math.cos(angle) * dist;
      const gravityDrop =
        burstProgress * burstProgress * r * (isBoss ? 1.35 : 1.15);
      const lift = Math.sin(burstProgress * Math.PI) * r * 0.45;
      const py = centerY + Math.sin(angle) * dist * 0.62 - lift + gravityDrop;
      const size = Math.max(
        2.5,
        (isBoss ? 9.5 : 6.8) *
          (1 - burstProgress * 0.62) *
          (0.75 + (i % 3) * 0.22),
      );

      ctx.save();
      ctx.globalAlpha = burstAlpha;
      if (debrisSprite && i % 2 === 0) {
        const spriteSize = size * 3.4;
        ctx.translate(px, py);
        ctx.rotate(angle + burstProgress * 3.2);
        ctx.drawImage(
          debrisSprite,
          -spriteSize / 2,
          -spriteSize / 2,
          spriteSize,
          spriteSize,
        );
        ctx.restore();
        continue;
      }
      const isSpark = i % 3 === 0;
      ctx.fillStyle = isSpark ? "#fffaf0" : arch.bodyColor;
      if (isBoss && i % 4 === 1) {
        ctx.fillStyle = "#facc15";
      }
      ctx.strokeStyle = "#263349";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      if (isSpark) {
        ctx.moveTo(px, py - size * 1.15);
        ctx.lineTo(px + size * 0.8, py);
        ctx.lineTo(px, py + size * 1.15);
        ctx.lineTo(px - size * 0.8, py);
        ctx.closePath();
      } else {
        ctx.arc(px, py, size, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  // Rising poof clouds (classic flash-and-poof readability against pale ground)
  if (progress > 0.14) {
    const poofT = (progress - 0.14) / 0.86;
    const poofAlpha = Math.max(0, (1 - poofT) * 0.78);
    const puffCount = isBoss ? 8 : 5;
    for (let i = 0; i < puffCount; i += 1) {
      const angle = dying.seed * 0.5 + (i / puffCount) * Math.PI * 2;
      const radial = r * (0.3 + poofT * (isBoss ? 1.45 : 1.15));
      const px = sp.x + Math.cos(angle) * radial;
      const py =
        sp.y - r * (0.4 + poofT * 1.25) + Math.sin(angle) * radial * 0.35;
      const puffR = r * (0.28 + Math.sin(poofT * Math.PI) * 0.32);

      ctx.save();
      ctx.globalAlpha = poofAlpha;
      if (puffSprite) {
        const puffSize = Math.max(12, puffR * 3.1);
        ctx.drawImage(
          puffSprite,
          px - puffSize / 2,
          py - puffSize / 2,
          puffSize,
          puffSize,
        );
        ctx.restore();
        continue;
      }
      ctx.fillStyle = i % 2 === 0 ? "#fffaf0" : "#e5dfd0";
      ctx.strokeStyle = "rgba(38, 51, 73, 0.55)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(2, puffR), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.restore();
}

const teammateMotionCache = new Map<
  string,
  { movingUntil: number; x: number; y: number }
>();

/**
 * Draws a remote co-op teammate in the sketchbook world using their hand-drawn
 * animated Egg Hero visual set (with automatic walk/idle/downed pose switching
 * and procedural fallback), seat-color ground ring, name plaque, compact HP bar,
 * and — when downed — a pulsing golden resurrection circle with radial progress.
 * @param ctx - Canvas 2D rendering context
 * @param teammate - Remote party member snapshot
 * @param camera - Active follow camera
 * @param width - Viewport width in CSS pixels
 * @param height - Viewport height in CSS pixels
 * @param timeSeconds - Monotonic animation clock in seconds
 */
export function drawTeammate(
  ctx: CanvasRenderingContext2D,
  teammate: CoopPartyMember,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
  bodyScale = teammate.characterScale ?? 1,
): void {
  const sp = worldToScreen(teammate.position, camera, width, height);
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const isDowned = teammate.status === "downed";

  const prevMotion = teammateMotionCache.get(teammate.id);
  let movingUntil = prevMotion?.movingUntil ?? 0;
  if (
    prevMotion &&
    Math.hypot(
      teammate.position.x - prevMotion.x,
      teammate.position.y - prevMotion.y,
    ) > 0.008
  ) {
    movingUntil = timeSeconds + 0.14;
  }
  teammateMotionCache.set(teammate.id, {
    movingUntil,
    x: teammate.position.x,
    y: teammate.position.y,
  });
  if (teammateMotionCache.size > 16) {
    const oldestKey = teammateMotionCache.keys().next().value;
    if (oldestKey) teammateMotionCache.delete(oldestKey);
  }
  const isWalking = !isDowned && timeSeconds < movingUntil;

  ctx.save();
  // Resurrection circle when downed
  if (isDowned) {
    const reviveR = REVIVE_RADIUS * ppu;
    const pulse = 1 + Math.sin(timeSeconds * 5) * 0.04;
    ctx.fillStyle = "rgba(250, 204, 21, 0.14)";
    ctx.strokeStyle = "rgba(234, 179, 8, 0.85)";
    ctx.lineWidth = 2.6;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(sp.x, sp.y + 4, reviveR * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);

    if (teammate.reviveProgress > 0) {
      ctx.strokeStyle = "#22c55e";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(
        sp.x,
        sp.y + 4,
        reviveR,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * Math.min(1, teammate.reviveProgress),
      );
      ctx.stroke();
    }
  }

  const bodyPpu = ppu * bodyScale;
  // Contact shadow & seat color ring
  ctx.fillStyle = "rgba(38, 51, 73, 0.2)";
  ctx.beginPath();
  ctx.ellipse(
    sp.x,
    sp.y + 2,
    bodyPpu * 0.38,
    bodyPpu * 0.16,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  ctx.strokeStyle = isDowned ? "#dc2626" : teammate.color;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.ellipse(sp.x, sp.y + 2, bodyPpu * 0.44, bodyPpu * 0.2, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Hand-drawn animated hero visual set (including Lv. 20 / Lv. 30 branch forms)
  if (teammate.evolutionFormId) {
    ensureBranchHeroVisualSetRegistered(teammate.evolutionFormId);
  }
  const heroSet = getHeroVisualSetForEvolution(
    teammate.affinityPath,
    teammate.evolutionFormId,
  );
  const spriteSize = heroSpriteSize(ppu, bodyScale);
  let slotName = "idle";
  if (isDowned || teammate.hurtFlash) {
    slotName = "hit";
  } else if (teammate.activity === "dodging") {
    slotName = "dodge";
  } else if (teammate.attacking) {
    slotName = "attack";
  } else if (isWalking || teammate.activity === "walking") {
    slotName = "walk";
  }
  ctx.save();
  if (isDowned) ctx.globalAlpha = 0.62;
  const drewHero = drawVisualSetSlot(ctx, heroSet, slotName, {
    defaultSlot: "idle",
    elapsedMs: timeSeconds * 1000,
    facingDirX: teammate.facing,
    ppu,
    rotationRad: isDowned
      ? Math.PI * 0.32
      : teammate.attacking
        ? teammate.facing * 0.08
        : 0,
    scaleWorldUnits: spriteSize / Math.max(1, ppu),
    screenX: sp.x,
    screenY: sp.y,
    timeSeconds,
  });
  if (drewHero && teammate.hurtFlash && !isDowned) {
    ctx.globalAlpha = 0.36;
    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.ellipse(
      sp.x,
      sp.y - spriteSize * 0.42,
      spriteSize * 0.32,
      spriteSize * 0.38,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.restore();

  if (!drewHero) {
    ctx.save();
    if (isDowned) ctx.globalAlpha = 0.6;
    ctx.translate(sp.x, sp.y - (isDowned ? 4 : 18) * bodyScale);
    if (isDowned) ctx.rotate(Math.PI * 0.35);
    ctx.fillStyle = teammate.color;
    ctx.strokeStyle = "#263349";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, bodyPpu * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#fffaf0";
    ctx.beginPath();
    ctx.arc(teammate.facing * 5 - 3, -3, 3, 0, Math.PI * 2);
    ctx.arc(teammate.facing * 5 + 5, -3, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Nameplate + HP bar or REVIVE prompt
  const spriteTopY = sp.y - spriteSize * (245 / 272);
  if (isDowned) {
    const pct = Math.round(teammate.reviveProgress * 100);
    const label = pct > 0 ? `REVIVING ${pct}%` : `DOWNED · STAND TO REVIVE`;
    drawWorldLabel(ctx, sp.x, spriteTopY - 14, label, "#fef08a", "#dc2626");
  } else {
    const barW = 44;
    const barH = 5;
    const bx = sp.x - barW / 2;
    const by = spriteTopY - 10;
    drawWorldLabel(
      ctx,
      sp.x,
      by - 16,
      `${teammate.name} · Lv.${teammate.level}`,
      "#fffaf0",
      teammate.color,
    );
    ctx.fillStyle = "#fffaf0";
    ctx.strokeStyle = "#263349";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(bx, by, barW, barH, 3);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#22c55e";
    ctx.beginPath();
    ctx.roundRect(
      bx + 1,
      by + 1,
      Math.max(
        0,
        (barW - 2) * (teammate.health / Math.max(1, teammate.maxHealth)),
      ),
      barH - 2,
      2,
    );
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Draws a live companion with distinct sketchbook silhouettes for close-up
 * melee critters vs. floating ranged spirits, plus active buff rings, carried
 * aura rings, Link Beam tethers, fused halos, and evolution stage pips.
 * @param ctx - Canvas 2D rendering context
 * @param companion - Live companion instance
 * @param camera - Active follow camera
 * @param width - Viewport width in CSS pixels
 * @param height - Viewport height in CSS pixels
 * @param timeSeconds - Monotonic animation clock in seconds
 * @param playerPos - Optional owning player position for rendering Link Beams
 */
export function drawCompanion(
  ctx: CanvasRenderingContext2D,
  companion: CompanionInstance,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
  playerPos?: GridPoint,
): void {
  if (companion.reviveRemainingSeconds > 0) return;
  const sp = worldToScreen(companion.position, camera, width, height);
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const fusedScale = companion.isFused ? 1.28 : 1;
  const isGroveLeshy = companion.archetypeId === "grove-leshy";
  const isBluefireSkull = companion.archetypeId === "bluefire-skull";
  const tempScale = isBluefireSkull ? 0.92 : companion.isTemporary ? 0.72 : 1;
  const lifeFadeWindow = isGroveLeshy || isBluefireSkull ? 0.65 : 0;
  let lifeFade = 1;
  if (
    lifeFadeWindow > 0 &&
    companion.remainingLifetimeSeconds !== undefined &&
    companion.remainingLifetimeSeconds < lifeFadeWindow
  ) {
    lifeFade = Math.max(0, companion.remainingLifetimeSeconds / lifeFadeWindow);
  }
  const lifeFadeScale =
    isGroveLeshy || isBluefireSkull ? 1 - (1 - lifeFade) * 0.2 : 1;
  const r = companion.radius * ppu * fusedScale * tempScale * lifeFadeScale;
  const isRanged = companion.combatRole === "ranged";
  const bob = isRanged
    ? Math.sin(timeSeconds * 4.6 + companion.slotIndex * 1.9) * 5 + 8
    : Math.abs(Math.sin(timeSeconds * 6.5 + companion.slotIndex)) * 4;
  const isAttacking = companion.attackFlashSeconds > 0;
  const atkDur = companion.attackDurationSeconds ?? (isRanged ? 0.24 : 0.28);
  const atkProgress = isAttacking
    ? Math.min(1, Math.max(0, 1 - companion.attackFlashSeconds / atkDur))
    : 0;
  // Fast snap-out, smooth settle-back curve for attack lunge / recoil
  const atkPulse = isAttacking ? Math.sin(atkProgress * Math.PI) : 0;
  const atkAngle =
    companion.lastAttackAngle ?? (companion.facing < 0 ? Math.PI : 0);
  const lungeOffset = isAttacking
    ? isRanged
      ? -atkPulse * r * 0.42
      : atkPulse * r * 0.78
    : 0;
  const lungeX = Math.cos(atkAngle) * lungeOffset;
  const lungeY = Math.sin(atkAngle) * lungeOffset;
  const scaleX = isAttacking ? 1 + atkPulse * (isRanged ? 0.18 : 0.3) : 1;
  const scaleY = isAttacking ? 1 - atkPulse * (isRanged ? 0.08 : 0.16) : 1;

  ctx.save();
  if (companion.isTemporary) {
    ctx.globalAlpha = 0.82;
  }
  if (lifeFade < 1) {
    ctx.globalAlpha *= lifeFade;
  }

  // Carried Aura ring (`carrier` relation)
  if (companion.carriedAura) {
    const auraR = companion.carriedAura.radius * ppu;
    const pulse = 0.94 + Math.sin(timeSeconds * 4.5) * 0.06;
    ctx.save();
    ctx.strokeStyle =
      companion.affinity === "verdant"
        ? "rgba(34, 197, 94, 0.55)"
        : "rgba(192, 132, 252, 0.55)";
    ctx.fillStyle =
      companion.affinity === "verdant"
        ? "rgba(34, 197, 94, 0.08)"
        : "rgba(192, 132, 252, 0.08)";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.ellipse(
      sp.x,
      sp.y + 3,
      auraR * pulse,
      auraR * 0.62 * pulse,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Link Beam tether to owning player (`link` relation)
  if (playerPos && companion.relations?.includes("link")) {
    const pp = worldToScreen(playerPos, camera, width, height);
    ctx.save();
    ctx.strokeStyle = "rgba(56, 189, 248, 0.42)";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(pp.x, pp.y - 12);
    ctx.lineTo(sp.x, sp.y - r * 0.55 - bob);
    ctx.stroke();

    ctx.strokeStyle = "#e0f2fe";
    ctx.lineWidth = 2.2;
    ctx.setLineDash([8, 4]);
    ctx.lineDashOffset = -timeSeconds * 42;
    ctx.beginPath();
    ctx.moveTo(pp.x, pp.y - 12);
    ctx.lineTo(sp.x, sp.y - r * 0.55 - bob);
    ctx.stroke();
    ctx.restore();
  }

  // Ground shadow
  ctx.fillStyle = "rgba(38, 51, 73, 0.18)";
  ctx.beginPath();
  ctx.ellipse(sp.x, sp.y + 3, r * 0.8, r * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();

  // Friendly cyan/emerald indicator ring (golden double ring for fused giant, poison lime for Grove Leshy)
  if (isGroveLeshy) {
    preloadEvolutionCompanionArt("grove-leshy");
  }
  if (isBluefireSkull) {
    preloadEvolutionCompanionArt("bluefire-skull");
  }
  let ringColor = "rgba(34, 197, 94, 0.72)";
  if (companion.isFused) {
    ringColor = "rgba(250, 204, 21, 0.9)";
  } else if (isBluefireSkull) {
    ringColor = "rgba(56, 189, 248, 0.9)";
  } else if (isGroveLeshy) {
    ringColor = "rgba(132, 204, 22, 0.85)";
  } else if (isRanged) {
    ringColor = "rgba(56, 189, 248, 0.72)";
  }
  ctx.strokeStyle = ringColor;
  ctx.lineWidth = companion.isFused ? 2.8 : 2;
  ctx.beginPath();
  ctx.ellipse(sp.x, sp.y + 3, r * 1.05, r * 0.45, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Active buff ring (frenzy / haste / shield)
  const hasFrenzy = companion.buffs.some((b) => b.kind === "frenzy");
  const hasHaste = companion.buffs.some((b) => b.kind === "haste");
  const hasShield = companion.buffs.some((b) => b.kind === "shield");
  if (hasFrenzy || hasHaste || hasShield) {
    ctx.strokeStyle = hasFrenzy ? "#f97316" : hasHaste ? "#38bdf8" : "#22c55e";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y + 3, r * 1.32, r * 0.58, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.translate(sp.x + lungeX, sp.y - r * 0.55 - bob + lungeY);
  const drewCustomCompanion = drawVisualSetSlot(
    ctx,
    companion.visualSet,
    isAttacking ? "attack" : "idle",
    {
      defaultSlot: "idle",
      elapsedMs: timeSeconds * 1000,
      facingDirX: companion.facing,
      motionState: isAttacking ? "attack" : "idle",
      ppu,
      scaleWorldUnits: (r / Math.max(1, ppu)) * 2.1,
      screenX: 0,
      screenY: r * 0.55,
      timeSeconds,
    },
  );
  ctx.save();
  ctx.scale(companion.facing * scaleX, scaleY);

  if (!drewCustomCompanion) {
    ctx.fillStyle = companion.bodyColor;
    ctx.strokeStyle = isAttacking
      ? "#fffaf0"
      : companion.isFused
        ? "#facc15"
        : "#263349";
    ctx.lineWidth = isAttacking ? 2.8 : companion.isFused ? 2.6 : 2;

    if (isRanged) {
      // Floating spirit / owl wisp with wing crests
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = companion.accentColor;
      ctx.beginPath();
      ctx.moveTo(-r * 0.9, -r * 0.15);
      ctx.lineTo(-r * 0.55, -r * 0.75);
      ctx.lineTo(-r * 0.2, -r * 0.25);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Bright eyes
      ctx.fillStyle = "#fffaf0";
      ctx.beginPath();
      ctx.arc(r * 0.18, -r * 0.1, 2.8, 0, Math.PI * 2);
      ctx.arc(r * 0.44, -r * 0.1, 2.8, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Stocky close-up critter body with ears/crest
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.92, r * 0.68, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = companion.accentColor;
      ctx.beginPath();
      ctx.moveTo(-r * 0.35, -r * 0.5);
      ctx.lineTo(-r * 0.55, -r * 1.05);
      ctx.lineTo(-r * 0.05, -r * 0.62);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#263349";
      ctx.beginPath();
      ctx.arc(r * 0.32, -r * 0.12, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Bodyguard shield crest or Evolution stage pips above head
  const stage = companion.evolutionStage ?? 1;
  if (stage > 1) {
    ctx.fillStyle = "#facc15";
    ctx.strokeStyle = "#263349";
    ctx.lineWidth = 1;
    for (let i = 0; i < stage; i += 1) {
      const ox = (i - (stage - 1) / 2) * 7;
      ctx.beginPath();
      ctx.arc(ox, -r * 1.08, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (companion.relations?.includes("bodyguard")) {
    ctx.fillStyle = "#93c5fd";
    ctx.strokeStyle = "#1e3a8a";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.22);
    ctx.lineTo(4.5, -r * 1.04);
    ctx.lineTo(0, -r * 0.82);
    ctx.lineTo(-4.5, -r * 1.04);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // Sketchbook attack animation overlay (bite jaws, cleave crescent, whirlwind ring, or ranged cast burst)
  if (isAttacking) {
    const fade = Math.max(0, 1 - atkProgress * 0.92);
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.rotate(atkAngle);

    if (companion.attackStyle === "melee-whirlwind") {
      const spinStart = atkProgress * Math.PI * 1.6;
      const ringR = r * (1.55 + atkPulse * 0.45);
      ctx.strokeStyle = companion.accentColor;
      ctx.lineWidth = 5 * fade + 1.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(0, 0, ringR, spinStart, spinStart + Math.PI * 1.55);
      ctx.stroke();
      ctx.strokeStyle = "#fffaf0";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, ringR * 0.88, spinStart + 0.3, spinStart + Math.PI * 1.35);
      ctx.stroke();
    } else if (companion.attackStyle === "melee-cleave") {
      const slashR = r * (1.6 + atkPulse * 0.45);
      const sweep = -0.95 + atkProgress * 1.9;
      ctx.strokeStyle = companion.accentColor;
      ctx.lineWidth = 6 * fade + 2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(
        r * 0.2,
        0,
        slashR,
        Math.max(-1.05, sweep - 1.1),
        Math.min(1.05, sweep + 0.35),
      );
      ctx.stroke();
      ctx.strokeStyle = "#fffaf0";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(
        r * 0.2,
        0,
        slashR * 0.92,
        Math.max(-0.95, sweep - 0.85),
        Math.min(0.95, sweep + 0.25),
      );
      ctx.stroke();
    } else if (!isRanged) {
      // melee-bite: snapping twin fang arcs closing in front of the companion
      const jawGap = (1 - atkPulse) * r * 0.55 + r * 0.12;
      const biteX = r * (1.25 + atkPulse * 0.35);
      ctx.strokeStyle = "#fffaf0";
      ctx.fillStyle = companion.accentColor;
      ctx.lineWidth = 2.2;
      for (const dir of [-1, 1] as const) {
        ctx.beginPath();
        ctx.moveTo(biteX - r * 0.45, dir * (jawGap + r * 0.35));
        ctx.quadraticCurveTo(
          biteX + r * 0.2,
          dir * (jawGap + r * 0.15),
          biteX + r * 0.35,
          dir * jawGap,
        );
        ctx.lineTo(biteX - r * 0.1, dir * (jawGap + r * 0.05));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else {
      // Ranged cast muzzle ring + directional launch rays
      const muzzleX = r * 1.05;
      const ringR = r * (0.35 + atkProgress * 0.65);
      ctx.strokeStyle = companion.accentColor;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(muzzleX, 0, ringR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "#fffaf0";
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      for (const rayAngle of [-0.36, 0, 0.36]) {
        const len = r * (0.55 + atkPulse * 0.55);
        ctx.beginPath();
        ctx.moveTo(muzzleX, 0);
        ctx.lineTo(
          muzzleX + Math.cos(rayAngle) * len,
          Math.sin(rayAngle) * len,
        );
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  ctx.restore();

  // Compact health & duration bars so players can read companion durability and remaining time
  const barW = Math.max(24, r * 1.65);
  const barX = sp.x - barW * 0.5;
  const barBaseY = sp.y - r * 1.35 - bob;
  const hpRatio = Math.max(
    0,
    Math.min(1, companion.health / Math.max(1, companion.stats.maxHealth)),
  );
  const hasDuration =
    companion.remainingLifetimeSeconds !== undefined &&
    companion.maxLifetimeSeconds !== undefined &&
    companion.maxLifetimeSeconds > 0;
  const showHpBar = hpRatio < 1 || !hasDuration;

  if (showHpBar) {
    const hpY = hasDuration ? barBaseY - 5 : barBaseY;
    ctx.save();
    ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
    ctx.fillRect(barX, hpY, barW, 4);
    ctx.fillStyle =
      hpRatio > 0.5 ? "#22c55e" : hpRatio > 0.25 ? "#f59e0b" : "#ef4444";
    ctx.fillRect(barX + 0.5, hpY + 0.5, (barW - 1) * hpRatio, 3);
    ctx.restore();
  }

  if (hasDuration && companion.maxLifetimeSeconds) {
    const lifeRatio = Math.max(
      0,
      Math.min(
        1,
        (companion.remainingLifetimeSeconds ?? 0) /
          companion.maxLifetimeSeconds,
      ),
    );
    ctx.save();
    ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
    ctx.fillRect(barX, barBaseY, barW, 3);
    ctx.fillStyle = lifeRatio > 0.3 ? "#38bdf8" : "#f97316";
    ctx.fillRect(barX + 0.5, barBaseY + 0.5, (barW - 1) * lifeRatio, 2);
    ctx.restore();
  }
}
