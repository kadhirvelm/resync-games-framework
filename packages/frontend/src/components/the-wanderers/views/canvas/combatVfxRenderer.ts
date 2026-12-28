import { getAbilityVfxImage, hexToRgbUnit } from "../../data/abilityVisualSet";
import {
  drawGroundGlow,
  getBossParticleImage,
  getSharedEnemyVfxImage,
} from "../../data/bossParticleSet";
import {
  ECHO_SPRITE_SLOT,
  getEvolutionVfxImage,
  isEvolutionVfxSlot,
  UPRIGHT_VFX_SLOTS,
} from "../../data/evolutionSkillArt";
import {
  getEvolutionBurstKey,
  getLoadedEvolutionVfxImage,
} from "../../data/evolutionVfxSet";
import { getWeaponVisualImage } from "../../data/weaponVisualSet";
import type { GroundHazard } from "../../logic/abilities";
import type { AuraInstance } from "../../logic/auras";
import {
  ECHO_LIFETIME_SECONDS,
  type EvolutionEcho,
  FROST_PYLON_MAX_LIFETIME_SECONDS,
} from "../../logic/evolutionRuntime";
import {
  type ActiveAttackEffect,
  type CombatShard,
  type EnemyProjectile,
  type FloatingText,
  PLAYER_HURT_FLASH_SECONDS,
} from "../../logic/gameplayLoop";
import {
  computeLeapHorizontalProgress,
  type LeapState,
  PHOENIX_TOUCHDOWN_PROGRESS,
} from "../../logic/movementMechanics";
import { computeSatellitePositions } from "../../logic/projectileBehaviors";
import {
  type PlayerProjectile,
  RANGED_WEAPON_CATALOG,
} from "../../logic/rangedProjectiles";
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
import {
  drawStarfallImpactComet,
  drawStarfallImpactCrater,
} from "./evolutionVfxRenderer";
import {
  drawGroundTrailRibbon,
  type GroundTrailStyle,
  groupGroundHazardsForRender,
} from "./groundTrailRenderer";
import { drawVisualSetSlot } from "./visualSetResolver";

/** Returns the elemental color palette used by the Evolution transformation VFX. */
function getEvolutionVfxPalette(affinity: ActiveAttackEffect["affinity"]): {
  core: string;
  mid: string;
  primary: string;
  rgb: string;
  spark: string;
} {
  if (affinity === "ember") {
    return {
      core: "#fffbeb",
      mid: "#fb923c",
      primary: "#f97316",
      rgb: "249, 115, 22",
      spark: "#fef08a",
    };
  }
  if (affinity === "frost") {
    return {
      core: "#f0f9ff",
      mid: "#7dd3fc",
      primary: "#38bdf8",
      rgb: "56, 189, 248",
      spark: "#e0f2fe",
    };
  }
  return {
    core: "#f0fdf4",
    mid: "#4ade80",
    primary: "#22c55e",
    rgb: "34, 197, 94",
    spark: "#fef08a",
  };
}

/**
 * Draws persistent ground hazards (flame pools, toxic slime puddles, cobwebs)
 * beneath enemies and the player.
 * @param ctx - Canvas 2D rendering context
 * @param hazards - Active ground hazard zones
 * @param camera - Active follow camera
 * @param width - Viewport width in CSS pixels
 * @param height - Viewport height in CSS pixels
 * @param timeSeconds - Monotonic animation clock in seconds
 */
export function drawGroundHazards(
  ctx: CanvasRenderingContext2D,
  hazards: readonly GroundHazard[],
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const { standalone, trails } = groupGroundHazardsForRender(hazards);

  // Render continuous sprouting ribbons for grouped slide/dash trails first
  for (const chain of trails) {
    const first = chain[0];
    if (!first) continue;
    const style: GroundTrailStyle =
      first.trailStyle ?? (first.kind === "poison" ? "poison" : "fire");
    const stampImage =
      getBossParticleImage(first.visualSourceKey, first.visualParticleSlot) ??
      (style === "poison"
        ? getAbilityVfxImage("verdant-zone")
        : getSharedEnemyVfxImage("mortar-hazard"));
    drawGroundTrailRibbon(ctx, chain, camera, width, height, {
      stampImage,
      style,
      timeSeconds,
    });
  }

  for (const hazard of standalone) {
    const sp = worldToScreen(hazard.position, camera, width, height);
    const fade = Math.min(1, hazard.remainingSeconds / 0.6);
    const isSporeCloud = hazard.visualParticleSlot === "evo-spores";
    let scale = 1 + Math.sin(timeSeconds * 4.5 + hazard.position.x) * 0.04;
    if (isSporeCloud) {
      const age = Math.max(0, hazard.durationSeconds - hazard.remainingSeconds);
      const isTraveling = Boolean(hazard.velocity);
      const puffSeconds = isTraveling ? 0.1 : 0.2;
      const startScale = isTraveling ? 0.65 : 0.3;
      const puffT = Math.min(1, age / puffSeconds);
      const easeOut = 1 - (1 - puffT) ** 3;
      scale = startScale + (1 - startScale) * easeOut;
    }
    const rx = hazard.radius * ppu * scale;
    if (
      sp.x + rx < -40 ||
      sp.x - rx > width + 40 ||
      sp.y + rx < -40 ||
      sp.y - rx > height + 40
    ) {
      continue;
    }
    const ry = rx * 0.68;
    const hitRx = hazard.radius * ppu;
    const hitRy = hitRx * 0.68;

    ctx.save();
    ctx.globalAlpha = fade * 0.85;
    let hazardSprite: CanvasImageSource | null = null;
    let isPaintedMortarHazard = false;
    if (hazard.visualSourceKey === "player-ability") {
      hazardSprite = getAbilityVfxImage(hazard.visualParticleSlot);
    } else {
      const bossOrCustom = getBossParticleImage(
        hazard.visualSourceKey,
        hazard.visualParticleSlot ??
          (hazard.kind === "web" ? "bramble-web-zone" : undefined),
      );
      if (bossOrCustom) {
        hazardSprite = bossOrCustom;
      } else if (hazard.kind === "poison" || hazard.kind === "web") {
        hazardSprite = getAbilityVfxImage("verdant-zone");
      } else {
        hazardSprite = getSharedEnemyVfxImage("mortar-hazard");
        isPaintedMortarHazard = Boolean(hazardSprite);
      }
    }
    if (hazardSprite) {
      const slot = hazard.visualParticleSlot;
      if (slot !== "evo-mycelium-court" && slot !== "evo-phoenix-fire-trail") {
        drawHazardHitboxOverlay(
          ctx,
          sp,
          hitRx,
          hitRy,
          hazard.color,
          hazard.kind,
          hazard.statusEffect?.kind,
          fade,
        );
      }
      if (
        slot === "perimeter-hazard" ||
        slot === "dash-trail-patch" ||
        isPaintedMortarHazard
      ) {
        // Gentle breathing ember glow underneath so active damaging earth reads immediately off the meadow
        const pulse =
          0.72 + Math.sin(timeSeconds * 6 + hazard.position.x) * 0.28;
        drawGroundGlow(
          ctx,
          sp.x,
          sp.y,
          rx * 1.18,
          ry * 1.18,
          "249, 115, 22",
          (slot === "perimeter-hazard" || isPaintedMortarHazard ? 0.3 : 0.24) *
            pulse,
        );
      }
      if (slot === "evo-archmage-pyre") {
        // Pulsating arcane rune fire patch left behind by Arcane Drift at both cast and arrival.
        const ageSeconds = Math.max(
          0,
          hazard.durationSeconds - hazard.remainingSeconds,
        );
        const igniteT = Math.min(1, ageSeconds / 0.16);
        const igniteEase = 1 - (1 - igniteT) ** 3;
        const pulseWave = Math.sin(
          timeSeconds * 8.5 + hazard.position.x * 1.7 + hazard.position.y * 1.3,
        );
        const pulse = 0.8 + pulseWave * 0.2;
        // Expanding concentric rune-pulse ring timed to feel like living heartbeat flames.
        const beatPhase =
          (ageSeconds * 2.2 + Math.abs(hazard.position.x) * 0.15) % 1;
        drawGroundGlow(
          ctx,
          sp.x,
          sp.y,
          rx * (1.28 + pulseWave * 0.12) * (0.65 + igniteEase * 0.35),
          ry * (1.18 + pulseWave * 0.12) * (0.65 + igniteEase * 0.35),
          "249, 115, 22",
          0.34 * fade * pulse,
        );
        drawGroundGlow(
          ctx,
          sp.x,
          sp.y,
          rx * 0.86 * (0.65 + igniteEase * 0.35),
          ry * 0.78 * (0.65 + igniteEase * 0.35),
          "253, 224, 71",
          0.26 * fade * pulse,
        );
        ctx.save();
        ctx.globalAlpha = fade * (1 - beatPhase) * 0.7;
        ctx.strokeStyle = "#fde047";
        ctx.lineWidth = Math.max(1.5, 2.5 * (1 - beatPhase));
        ctx.beginPath();
        ctx.ellipse(
          sp.x,
          sp.y,
          rx * (0.52 + beatPhase * 0.62),
          ry * (0.48 + beatPhase * 0.56),
          0,
          0,
          Math.PI * 2,
        );
        ctx.stroke();
        ctx.globalAlpha = fade * 0.62 * pulse;
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(
          sp.x,
          sp.y,
          rx * (0.94 + pulseWave * 0.05),
          ry * (0.86 + pulseWave * 0.05),
          0,
          0,
          Math.PI * 2,
        );
        ctx.stroke();
        ctx.restore();

        const pyreSprite = getEvolutionVfxImage("evo-archmage-pyre");
        if (pyreSprite) {
          const breathe = 0.94 + pulseWave * 0.09;
          const drawW = rx * 2.4 * (0.62 + igniteEase * 0.38) * breathe;
          const drawH = drawW * (1.02 + pulseWave * 0.07);
          const sway =
            Math.sin(timeSeconds * 6.5 + hazard.position.x * 1.4) * 0.04;
          ctx.save();
          ctx.globalAlpha = fade * (0.9 + pulse * 0.1);
          ctx.translate(sp.x, sp.y - Math.max(0, pulseWave) * 3.5);
          ctx.rotate(sway);
          ctx.drawImage(pyreSprite, -drawW * 0.5, -drawH * 0.56, drawW, drawH);
          ctx.restore();
        } else {
          // Procedural pulsating flame fallback while sprite loads.
          ctx.save();
          ctx.globalAlpha = fade * 0.92;
          ctx.fillStyle = "#f97316";
          ctx.strokeStyle = "#263349";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(
            sp.x,
            sp.y,
            rx * 0.85 * (0.92 + pulseWave * 0.08),
            ry * 0.72 * (0.92 + pulseWave * 0.08),
            0,
            0,
            Math.PI * 2,
          );
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#fde047";
          ctx.beginPath();
          ctx.ellipse(
            sp.x,
            sp.y - 3,
            rx * 0.45 * (0.9 + pulseWave * 0.1),
            ry * 0.36 * (0.9 + pulseWave * 0.1),
            0,
            0,
            Math.PI * 2,
          );
          ctx.fill();
          ctx.restore();
        }

        // Draw embers in the hazard's saved state; restore it before the next patch.
        for (let i = 0; i < 6; i += 1) {
          const ep =
            (timeSeconds * 1.9 + i * 0.27 + hazard.position.x * 0.13) % 1;
          const ex = sp.x + Math.sin(i * 2.4 + timeSeconds * 2.2) * rx * 0.62;
          const ey = sp.y + Math.cos(i * 1.9) * ry * 0.35 - ep * 34;
          ctx.globalAlpha = fade * (1 - ep) * 0.9;
          ctx.fillStyle = i % 3 === 0 ? "#60a5fa" : "#fde047";
          ctx.beginPath();
          ctx.arc(ex, ey, Math.max(1.5, 3.6 * (1 - ep * 0.5)), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        continue;
      }
      if (slot === "evo-phoenix-fire-trail") {
        const ageSeconds = Math.max(
          0,
          hazard.durationSeconds - hazard.remainingSeconds,
        );
        const igniteT = Math.min(1, ageSeconds / 0.18);
        const igniteEase = 1 - (1 - igniteT) ** 3;
        const pulse =
          0.78 + Math.sin(timeSeconds * 8.2 + hazard.position.x * 1.4) * 0.22;
        const trailSprite = getEvolutionVfxImage("evo-phoenix-fire-trail");
        const flamePatchSprite = getEvolutionVfxImage(
          "evo-phoenix-flame-patch",
        );
        const dirAngle = hazard.angle ?? 0;
        const flipSign =
          Math.round(hazard.position.x + hazard.position.y) % 2 === 0 ? 1 : -1;
        const sway =
          Math.sin(timeSeconds * 7.2 + hazard.position.x * 1.1) * 0.045;
        drawGroundGlow(
          ctx,
          sp.x,
          sp.y,
          rx * 1.32 * (0.65 + igniteEase * 0.35),
          ry * 1.2 * (0.65 + igniteEase * 0.35),
          "249, 115, 22",
          0.32 * fade * pulse,
        );
        drawGroundGlow(
          ctx,
          sp.x,
          sp.y,
          rx * 0.88 * (0.6 + igniteEase * 0.4),
          ry * 0.78 * (0.6 + igniteEase * 0.4),
          "253, 224, 71",
          0.24 * fade * pulse,
        );
        if (trailSprite) {
          const drawW = rx * 2.55 * (0.72 + igniteEase * 0.28);
          const drawH = drawW * (288 / 768);
          ctx.save();
          ctx.globalAlpha = fade * (0.78 + pulse * 0.14);
          ctx.translate(sp.x, sp.y);
          ctx.rotate(-dirAngle + sway * 0.35);
          ctx.drawImage(trailSprite, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
          ctx.restore();
        }
        if (flamePatchSprite) {
          const patchPulse =
            0.94 + Math.sin(timeSeconds * 11 + hazard.position.x * 1.9) * 0.08;
          const pW = rx * 2.65 * (0.68 + igniteEase * 0.32) * patchPulse;
          const pH = pW * (288 / 768) * (1.08 + pulse * 0.14);
          ctx.save();
          ctx.globalAlpha = fade * (0.9 + pulse * 0.1);
          ctx.translate(
            sp.x,
            sp.y - Math.sin(timeSeconds * 9 + hazard.position.x) * 3,
          );
          ctx.rotate(-dirAngle + sway);
          ctx.scale(flipSign, 1);
          ctx.drawImage(flamePatchSprite, -pW * 0.5, -pH * 0.5, pW, pH);
          ctx.restore();
        }
        // Drifting golden & sky-blue ember motes lifting gently off the flames
        ctx.save();
        const sparkCount = Math.min(
          8,
          Math.max(4, Math.round(hazard.radius * 2.6)),
        );
        for (let i = 0; i < sparkCount; i += 1) {
          const phase =
            (timeSeconds * 1.65 + i * 0.31 + hazard.position.x * 0.17) % 1;
          const offX = Math.sin(i * 2.3 + hazard.position.x) * 0.65 * rx;
          const offY =
            Math.cos(i * 1.7 + hazard.position.y) * 0.45 * ry - phase * 38;
          const sAlpha = Math.sin(phase * Math.PI) * fade * 0.9;
          const sR = 3.2 + (i % 3) * 1.6;
          ctx.fillStyle =
            i % 4 === 0
              ? `rgba(186, 230, 253, ${sAlpha})`
              : i % 2 === 0
                ? `rgba(254, 240, 138, ${sAlpha})`
                : `rgba(249, 115, 22, ${sAlpha})`;
          ctx.beginPath();
          ctx.arc(sp.x + offX, sp.y + offY, sR, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        ctx.restore();
        continue;
      }
      if (slot === "evo-cataclysm-scorch") {
        const ageSeconds = Math.max(
          0,
          hazard.durationSeconds - hazard.remainingSeconds,
        );
        const blastT = Math.min(1, ageSeconds / 0.16);
        const blastEase = 1 - (1 - blastT) ** 3;
        const pulse =
          0.82 + Math.sin(timeSeconds * 8.5 + hazard.position.x * 0.9) * 0.18;
        drawGroundGlow(
          ctx,
          sp.x,
          sp.y,
          rx * 1.12 * (0.72 + blastEase * 0.28),
          ry * 1.12 * (0.72 + blastEase * 0.28),
          "234, 88, 12",
          0.34 * fade * pulse,
        );
        const drawW = rx * 2.18 * (0.78 + blastEase * 0.22);
        const drawH = ry * 2.18 * (0.78 + blastEase * 0.22);
        ctx.save();
        ctx.globalAlpha = fade * 0.94;
        ctx.translate(sp.x, sp.y);
        ctx.drawImage(hazardSprite, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
        ctx.restore();
        // Smoldering ember sparks rising off the charred blast crater
        const sparkCount = Math.min(
          14,
          Math.max(5, Math.round(hazard.radius * 2)),
        );
        for (let i = 0; i < sparkCount; i += 1) {
          const phase =
            (timeSeconds * 1.35 + i * 0.27 + hazard.position.x * 0.11) % 1;
          const angle = i * 2.39996 + hazard.position.x;
          const rad = (0.18 + ((i * 0.37) % 0.72)) * rx;
          const sx = sp.x + Math.cos(angle) * rad;
          const sy = sp.y + Math.sin(angle) * rad * 0.68 - phase * 28;
          const sAlpha = Math.sin(phase * Math.PI) * fade * 0.85;
          ctx.fillStyle =
            i % 3 === 0
              ? `rgba(254, 240, 138, ${sAlpha.toFixed(3)})`
              : `rgba(249, 115, 22, ${sAlpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(sx, sy, 2.2 + (i % 3) * 1.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        continue;
      }
      if (slot === "evo-walking-volcano") {
        const ageSeconds = Math.max(
          0,
          hazard.durationSeconds - hazard.remainingSeconds,
        );
        const eruptT = Math.min(1, ageSeconds / 0.25);
        const eruptEase = 1 - (1 - eruptT) ** 3;
        const pulse =
          0.84 + Math.sin(timeSeconds * 7.5 + hazard.position.x) * 0.16;
        drawGroundGlow(
          ctx,
          sp.x,
          sp.y,
          rx * 1.15 * (0.55 + eruptEase * 0.45),
          ry * 1.15 * (0.55 + eruptEase * 0.45),
          "234, 88, 12",
          0.32 * fade * pulse,
        );
        drawGroundGlow(
          ctx,
          sp.x,
          sp.y,
          rx * 0.7 * (0.55 + eruptEase * 0.45),
          ry * 0.7 * (0.55 + eruptEase * 0.45),
          "251, 146, 60",
          0.22 * fade * pulse,
        );
        const drawW = rx * 2.15 * (0.48 + eruptEase * 0.56);
        ctx.save();
        ctx.globalAlpha = fade * (0.9 + eruptEase * 0.1);
        ctx.translate(sp.x, sp.y + 4);
        ctx.rotate(Math.sin(timeSeconds * 4.2) * 0.035);
        ctx.scale(
          1 + Math.cos(timeSeconds * 6.8) * 0.028,
          0.94 + Math.sin(timeSeconds * 5.9) * 0.04,
        );
        ctx.drawImage(hazardSprite, -drawW * 0.5, -drawW * 0.5, drawW, drawW);
        ctx.restore();
        // Rising embers erupting around the caldera rim
        ctx.save();
        const sparkCount = Math.min(
          12,
          Math.max(6, Math.round(hazard.radius * 2.8)),
        );
        for (let i = 0; i < sparkCount; i += 1) {
          const phase = (timeSeconds * 1.55 + i * 0.23) % 1;
          const ang =
            (i / sparkCount) * Math.PI * 2 +
            timeSeconds * 0.9 +
            hazard.position.y * 0.35;
          const dist = 0.62 + ((i * 0.19) % 0.38);
          const wx = sp.x + Math.cos(ang) * rx * dist;
          const wy = sp.y + Math.sin(ang) * ry * dist - phase * 48;
          const wAlpha = Math.sin(phase * Math.PI) * fade * 0.9;
          const wR = 4.5 + (i % 3) * 2.0;
          const grad = ctx.createRadialGradient(wx, wy, 0, wx, wy, wR);
          grad.addColorStop(
            0,
            i % 2 === 0
              ? `rgba(254, 249, 195, ${wAlpha})`
              : `rgba(251, 146, 60, ${wAlpha})`,
          );
          grad.addColorStop(0.55, `rgba(234, 88, 12, ${wAlpha * 0.5})`);
          grad.addColorStop(1, "rgba(234, 88, 12, 0)");
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(wx, wy, wR, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        ctx.restore();
        continue;
      }
      if (slot === "evo-flame-aura") {
        const ageSeconds = Math.max(
          0,
          hazard.durationSeconds - hazard.remainingSeconds,
        );
        const igniteT = Math.min(1, ageSeconds / 0.22);
        const igniteEase = 1 - (1 - igniteT) ** 3;
        const pulse =
          0.82 + Math.sin(timeSeconds * 8.5 + hazard.position.x) * 0.18;
        drawGroundGlow(
          ctx,
          sp.x,
          sp.y,
          rx * 1.18 * (0.55 + igniteEase * 0.45),
          ry * 1.18 * (0.55 + igniteEase * 0.45),
          "249, 115, 22",
          0.34 * fade * pulse,
        );
        drawGroundGlow(
          ctx,
          sp.x,
          sp.y,
          rx * 0.72 * (0.55 + igniteEase * 0.45),
          ry * 0.72 * (0.55 + igniteEase * 0.45),
          "251, 191, 36",
          0.26 * fade * pulse,
        );
        // Blazing flame-ribbon aura ring wrapping around the burning hero
        const drawW = rx * 2 * (0.48 + igniteEase * 0.6);
        const drawH = drawW;
        ctx.save();
        ctx.globalAlpha = fade * (0.9 + igniteEase * 0.1);
        ctx.translate(sp.x, sp.y);
        ctx.rotate(Math.sin(timeSeconds * 6.4) * 0.06);
        ctx.scale(
          1 + Math.cos(timeSeconds * 8.2) * 0.035,
          0.95 + Math.sin(timeSeconds * 7.1) * 0.05,
        );
        ctx.drawImage(hazardSprite, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
        ctx.restore();
        // Secondary mirrored inner flame ring rising softly around the torso
        const upperCycle = (timeSeconds * 1.9) % 1;
        const innerW = drawW * (0.68 + upperCycle * 0.16);
        const innerY = sp.y - ppu * (0.14 + upperCycle * 0.24);
        const innerAlpha = Math.sin(upperCycle * Math.PI) * 0.62 * fade;
        if (innerAlpha > 0.03) {
          ctx.save();
          ctx.globalAlpha = innerAlpha;
          ctx.translate(sp.x, innerY);
          ctx.scale(-1, 1);
          ctx.rotate(Math.sin(timeSeconds * 7.5 + 1.4) * 0.07);
          ctx.drawImage(
            hazardSprite,
            -innerW * 0.5,
            -innerW * 0.5,
            innerW,
            innerW,
          );
          ctx.restore();
        }
        // Rising ember sparks licking upward around the hero
        ctx.save();
        const sparkCount = Math.min(
          10,
          Math.max(5, Math.round(hazard.radius * 2.2)),
        );
        for (let i = 0; i < sparkCount; i += 1) {
          const phase = (timeSeconds * 1.35 + i * 0.29) % 1;
          const ang =
            (i / sparkCount) * Math.PI * 2 +
            timeSeconds * 1.2 +
            hazard.position.y * 0.4;
          const dist = 0.24 + ((i * 0.37) % 0.62);
          const wx = sp.x + Math.cos(ang) * rx * dist;
          const wy = sp.y + Math.sin(ang) * ry * dist - phase * 40;
          const wAlpha = Math.sin(phase * Math.PI) * fade * 0.85;
          const wR = 5.5 + (i % 3) * 1.8;
          const grad = ctx.createRadialGradient(wx, wy, 0, wx, wy, wR);
          grad.addColorStop(
            0,
            i % 2 === 0
              ? `rgba(254, 249, 195, ${wAlpha})`
              : `rgba(251, 146, 60, ${wAlpha})`,
          );
          grad.addColorStop(0.5, `rgba(234, 88, 12, ${wAlpha * 0.45})`);
          grad.addColorStop(1, "rgba(234, 88, 12, 0)");
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(wx, wy, wR, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        ctx.restore();
        continue;
      }
      if (slot === "evo-sun") {
        const ageSeconds = Math.max(
          0,
          hazard.durationSeconds - hazard.remainingSeconds,
        );
        const pulse =
          0.86 + Math.sin(timeSeconds * 9.5 + hazard.position.x) * 0.14;
        const ringCount = Math.max(0, Math.min(12, hazard.ringEchoCount ?? 0));
        const hasRing = ringCount > 0;

        // 1. Blazing scorched ground path trailing behind the traveling sun
        if (hazard.scorchTrail && hazard.originPosition) {
          const originSp = worldToScreen(
            hazard.originPosition,
            camera,
            width,
            height,
          );
          const dx = sp.x - originSp.x;
          const dy = sp.y - originSp.y;
          const pathLen = Math.hypot(dx, dy);
          if (pathLen > 10) {
            const scorchSprite = getEvolutionVfxImage("evo-cataclysm-scorch");
            ctx.save();
            const pathGrad = ctx.createLinearGradient(
              originSp.x,
              originSp.y,
              sp.x,
              sp.y,
            );
            pathGrad.addColorStop(0, "rgba(124, 45, 18, 0)");
            pathGrad.addColorStop(0.28, `rgba(154, 52, 18, ${0.42 * fade})`);
            pathGrad.addColorStop(0.72, `rgba(234, 88, 12, ${0.58 * fade})`);
            pathGrad.addColorStop(1, `rgba(251, 191, 36, ${0.72 * fade})`);
            ctx.strokeStyle = pathGrad;
            ctx.lineCap = "round";
            ctx.lineWidth = Math.max(18, rx * 0.92);
            ctx.beginPath();
            ctx.moveTo(originSp.x, originSp.y);
            ctx.lineTo(sp.x, sp.y);
            ctx.stroke();

            // Glowing molten seam running down the center of the scorched wake
            const coreGrad = ctx.createLinearGradient(
              originSp.x,
              originSp.y,
              sp.x,
              sp.y,
            );
            coreGrad.addColorStop(0, "rgba(251, 146, 60, 0)");
            coreGrad.addColorStop(0.55, `rgba(251, 191, 36, ${0.42 * fade})`);
            coreGrad.addColorStop(1, `rgba(254, 249, 195, ${0.68 * fade})`);
            ctx.strokeStyle = coreGrad;
            ctx.lineWidth = Math.max(6, rx * 0.34);
            ctx.beginPath();
            ctx.moveTo(originSp.x, originSp.y);
            ctx.lineTo(sp.x, sp.y);
            ctx.stroke();

            if (scorchSprite) {
              const stampCount = Math.min(
                8,
                Math.max(2, Math.floor(pathLen / 46)),
              );
              for (let i = 1; i <= stampCount; i += 1) {
                const st = i / (stampCount + 0.4);
                const sx = originSp.x + dx * st;
                const sy = originSp.y + dy * st;
                const sw = rx * (0.65 + st * 0.45);
                const sh = sw * 0.58;
                ctx.globalAlpha = fade * st * 0.52;
                ctx.drawImage(
                  scorchSprite,
                  sx - sw * 0.5,
                  sy - sh * 0.5,
                  sw,
                  sh,
                );
              }
            }
            ctx.restore();
          }
        }

        // 2. Intense radiant solar heat bed beneath the growing star (expands wide past the hitbox)
        drawGroundGlow(
          ctx,
          sp.x,
          sp.y,
          rx * (hasRing ? 2.15 : 1.9),
          ry * (hasRing ? 2.15 : 1.9),
          "234, 88, 12",
          0.42 * fade * pulse,
        );
        drawGroundGlow(
          ctx,
          sp.x,
          sp.y,
          rx * 1.28,
          ry * 1.28,
          "253, 224, 71",
          0.44 * fade * pulse,
        );

        // 3. Rotating hand-drawn giant sun core scaling smoothly from tiny orb to colossal star
        const drawSize = rx * 2.18;
        ctx.save();
        ctx.globalAlpha = Math.min(1, fade * 1.1);
        ctx.translate(sp.x, sp.y);
        ctx.rotate(timeSeconds * 1.65 + ageSeconds * 0.6);
        ctx.drawImage(
          hazardSprite,
          -drawSize * 0.5,
          -drawSize * 0.5,
          drawSize,
          drawSize,
        );
        ctx.restore();

        // White-hot incandescent heart inside the growing sun
        ctx.save();
        const coreR = rx * (0.38 + Math.sin(timeSeconds * 12) * 0.04);
        const sunCoreGrad = ctx.createRadialGradient(
          sp.x,
          sp.y,
          0,
          sp.x,
          sp.y,
          coreR * 1.65,
        );
        sunCoreGrad.addColorStop(0, `rgba(255, 255, 245, ${0.88 * fade})`);
        sunCoreGrad.addColorStop(0.42, `rgba(254, 240, 138, ${0.56 * fade})`);
        sunCoreGrad.addColorStop(1, "rgba(251, 146, 60, 0)");
        ctx.fillStyle = sunCoreGrad;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, coreR * 1.65, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 4. Burning Ring forged from consumed orbiting Wisps
        if (hasRing) {
          const ringR = rx * 1.12;
          const ringThickness = Math.max(
            5,
            Math.min(18, 5.5 + ringCount * 1.7),
          );
          ctx.save();
          // Outer crimson-orange flame band
          ctx.globalAlpha = 0.85 * fade * pulse;
          ctx.strokeStyle = "#ea580c";
          ctx.lineWidth = ringThickness * 1.35;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, ringR, 0, Math.PI * 2);
          ctx.stroke();

          // Blazing gold-white inner plasma ring
          ctx.globalAlpha = 0.94 * fade;
          ctx.strokeStyle = "#fef08a";
          ctx.lineWidth = ringThickness * 0.48;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, ringR, 0, Math.PI * 2);
          ctx.stroke();

          // Swirling flame-arc tongues licking around the burning ring
          ctx.lineCap = "round";
          for (let i = 0; i < Math.min(8, ringCount + 2); i += 1) {
            const a0 =
              timeSeconds * (3.2 + ringCount * 0.2) +
              (i * Math.PI * 2) / Math.min(8, ringCount + 2);
            ctx.strokeStyle = i % 2 === 0 ? "#fef9c3" : "#fb923c";
            ctx.lineWidth = ringThickness * 0.62;
            ctx.beginPath();
            ctx.arc(sp.x, sp.y, ringR * 1.03, a0, a0 + 0.58);
            ctx.stroke();
          }

          // Orbiting consumed Wisp fireballs racing along the burning ring
          const wispSprite = getEvolutionVfxImage("evo-cinder");
          for (let i = 0; i < ringCount; i += 1) {
            const ang =
              timeSeconds * 4.4 + (i * Math.PI * 2) / Math.max(1, ringCount);
            const wx = sp.x + Math.cos(ang) * ringR;
            const wy = sp.y + Math.sin(ang) * ringR;
            const trailAng = ang - 0.34;
            const tx = sp.x + Math.cos(trailAng) * ringR;
            const ty = sp.y + Math.sin(trailAng) * ringR;
            ctx.globalAlpha = 0.68 * fade;
            ctx.strokeStyle = "#fde047";
            ctx.lineWidth = Math.max(3, ringThickness * 0.55);
            ctx.beginPath();
            ctx.moveTo(tx, ty);
            ctx.lineTo(wx, wy);
            ctx.stroke();

            ctx.globalAlpha = 0.96 * fade;
            const wSize = Math.max(18, Math.min(34, 16 + ppu * 0.36));
            if (wispSprite) {
              ctx.drawImage(
                wispSprite,
                wx - wSize * 0.5,
                wy - wSize * 0.5,
                wSize,
                wSize,
              );
            } else {
              ctx.fillStyle = "#fef9c3";
              ctx.beginPath();
              ctx.arc(wx, wy, wSize * 0.28, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          ctx.restore();
        }
        ctx.restore();
        continue;
      }
      if (slot === "evo-mycelium-court") {
        const ageSeconds = Math.max(
          0,
          hazard.durationSeconds - hazard.remainingSeconds,
        );
        const unfurlT = Math.min(1, ageSeconds / 0.36);
        const unfurlEase = 1 - (1 - unfurlT) ** 3;
        const pulse =
          0.78 + Math.sin(timeSeconds * 4.2 + hazard.position.x) * 0.22;
        // Soft royal violet & golden bioluminescent aura underneath the painted fairy ring
        drawGroundGlow(
          ctx,
          sp.x,
          sp.y,
          rx * 1.24 * (0.45 + unfurlEase * 0.55),
          ry * 1.24 * (0.45 + unfurlEase * 0.55),
          "168, 85, 247",
          0.22 * fade * pulse,
        );
        drawGroundGlow(
          ctx,
          sp.x,
          sp.y,
          rx * 0.88 * (0.35 + unfurlEase * 0.65),
          ry * 0.88 * (0.35 + unfurlEase * 0.65),
          "251, 191, 36",
          0.2 * fade * pulse,
        );
        // Snappy expanding court mandala unfurl
        const drawRx = rx * (0.28 + unfurlEase * 0.72);
        const drawRy = ry * (0.28 + unfurlEase * 0.72);
        ctx.save();
        ctx.globalAlpha = fade * (0.88 + unfurlEase * 0.12);
        ctx.translate(sp.x, sp.y);
        ctx.rotate(ageSeconds * 0.05);
        ctx.drawImage(hazardSprite, -drawRx, -drawRy, drawRx * 2, drawRy * 2);
        ctx.restore();
        // Hand-painted expanding golden mycelium wave ring during the first 0.58s
        if (ageSeconds < 0.58) {
          const waveImg = getEvolutionVfxImage("evo-mycelium-wave");
          if (waveImg) {
            const waveT = ageSeconds / 0.58;
            const waveEase = 1 - (1 - waveT) ** 2;
            const wrx = rx * (0.4 + waveEase * 0.85);
            const wry = ry * (0.4 + waveEase * 0.85);
            ctx.save();
            ctx.globalAlpha = (1 - waveT) * 0.88;
            ctx.translate(sp.x, sp.y);
            ctx.rotate(waveT * 0.35);
            ctx.drawImage(waveImg, -wrx, -wry, wrx * 2, wry * 2);
            ctx.restore();
          }
        }
        // Soft glowing spore motes drifting across the royal court
        ctx.save();
        const wispCount = Math.min(
          8,
          Math.max(4, Math.round(hazard.radius * 2)),
        );
        for (let i = 0; i < wispCount; i += 1) {
          const phase = (timeSeconds * 0.68 + i * 0.37) % 1;
          const ang =
            (i / wispCount) * Math.PI * 2 +
            hazard.position.x * 0.9 +
            timeSeconds * 0.22;
          const dist = 0.26 + ((i * 0.31) % 0.64);
          const wx = sp.x + Math.cos(ang) * rx * dist;
          const wy = sp.y + Math.sin(ang) * ry * dist - phase * 32;
          const wAlpha = Math.sin(phase * Math.PI) * fade * 0.68;
          const wR = 6.5 + (i % 2) * 2.5;
          const grad = ctx.createRadialGradient(wx, wy, 0, wx, wy, wR);
          grad.addColorStop(
            0,
            i % 3 === 0
              ? `rgba(233, 213, 255, ${wAlpha})`
              : `rgba(254, 249, 195, ${wAlpha})`,
          );
          grad.addColorStop(0.45, `rgba(251, 191, 36, ${wAlpha * 0.38})`);
          grad.addColorStop(1, "rgba(168, 85, 247, 0)");
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(wx, wy, wR, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        ctx.restore();
        continue;
      }
      if (slot === "evo-worldtree") {
        // Draw only the faded root mandala on the ground layer; the upright
        // canopy is Y-sorted with actors via `drawWorldtreeCanopy`.
        ctx.save();
        ctx.globalAlpha = fade * 0.45;
        ctx.drawImage(hazardSprite, sp.x - rx, sp.y - ry, rx * 2, ry * 2);
        ctx.restore();
        ctx.restore();
        continue;
      }
      if (UPRIGHT_VFX_SLOTS.has(slot ?? "") && hazardSprite) {
        const ageSeconds = Math.max(
          0,
          hazard.durationSeconds - hazard.remainingSeconds,
        );
        drawSproutGroundPatch(ctx, sp, rx, ry, fade * 0.85);
        ctx.globalAlpha = 1;
        drawGrowingSproutTree(
          ctx,
          hazardSprite,
          sp,
          hazard.radius,
          ppu,
          ageSeconds,
          hazard.durationSeconds,
          timeSeconds,
          hazard.position.x * 1.7 + hazard.position.y * 0.9,
        );
        ctx.restore();
        continue;
      }
      ctx.drawImage(hazardSprite, sp.x - rx, sp.y - ry, rx * 2, ry * 2);
      ctx.restore();
      continue;
    }
    if (hazard.kind === "web") {
      ctx.fillStyle = "rgba(226, 232, 240, 0.32)";
      ctx.strokeStyle = "rgba(100, 116, 139, 0.68)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      for (let i = 0; i < 8; i += 1) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y);
        ctx.lineTo(sp.x + Math.cos(a) * rx, sp.y + Math.sin(a) * ry);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y, rx * 0.52, ry * 0.52, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (hazard.kind === "poison") {
      ctx.fillStyle = "rgba(132, 204, 22, 0.28)";
      ctx.strokeStyle = "#65a30d";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = "rgba(249, 115, 22, 0.26)";
      ctx.strokeStyle = "#ea580c";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
}

const HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/**
 * Resolves the RGB triplet string for a hazard's hitbox indicator, preferring
 * the hazard's own `color` and falling back to semantic `kind`/`statusKind`.
 * @param color - Authored hazard color string (e.g. `"#22c55e"`)
 * @param kind - Ground hazard kind (`"poison"`, `"web"`, `"fire"`, etc.)
 * @param statusKind - Optional status kind applied by the hazard
 * @returns CSS RGB triplet (e.g. `"22, 163, 74"`)
 */
function resolveHazardOverlayRgb(
  color: string | undefined,
  kind: string,
  statusKind: string | undefined,
): string {
  if (color && HEX_COLOR_RE.test(color.trim())) {
    const [r, g, b] = hexToRgbUnit(color);
    return `${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}`;
  }
  if (kind === "poison") return "22, 163, 74";
  if (kind === "web") return "100, 116, 139";
  if (statusKind === "chill") return "2, 132, 199";
  return "234, 88, 12";
}

/**
 * Draws a subtle full-circle hitbox indicator (faint tinted fill + dotted outer
 * ring) under ground-hazard sprites so hollow rings like Bramble Heart still
 * clearly read as active damage areas across the entire radius.
 * @param ctx - Canvas 2D context
 * @param center - Screen-space center of the hazard
 * @param rx - Exact horizontal radius in screen pixels
 * @param ry - Exact vertical radius in screen pixels
 * @param color - Authored hazard color used directly when valid hex
 * @param kind - Ground hazard kind fallback (`"poison"`, `"web"`, `"fire"`, etc.)
 * @param statusKind - Optional status kind fallback applied by the hazard
 * @param fade - Fade multiplier (`0..1`) matching hazard expiry
 */
function drawHazardHitboxOverlay(
  ctx: CanvasRenderingContext2D,
  center: GridPoint,
  rx: number,
  ry: number,
  color: string | undefined,
  kind: string,
  statusKind: string | undefined,
  fade: number,
): void {
  const rgb = resolveHazardOverlayRgb(color, kind, statusKind);

  ctx.save();
  ctx.beginPath();
  ctx.ellipse(center.x, center.y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(${rgb}, ${(0.08 * fade).toFixed(3)})`;
  ctx.fill();
  ctx.strokeStyle = `rgba(${rgb}, ${(0.42 * fade).toFixed(3)})`;
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.setLineDash([2, 6]);
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws one upright World Tree (or smaller Seed sapling) canopy anchored at
 * its trunk base so callers can Y-sort it alongside the player, enemies, and
 * props (standard 2.5D depth sorting). Applies a subtle translucency fade when
 * the player walks directly behind the giant main tree's canopy.
 * @param ctx - Canvas 2D context
 * @param hazard - Active `evo-worldtree` ground hazard
 * @param camera - Current world camera
 * @param width - Viewport width in CSS pixels
 * @param height - Viewport height in CSS pixels
 * @param timeSeconds - Elapsed animation time in seconds
 * @param playerPosition - Optional player position for behind-canopy occlusion fade
 */
export function drawWorldtreeCanopy(
  ctx: CanvasRenderingContext2D,
  hazard: GroundHazard,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
  playerPosition?: GridPoint,
): void {
  const treeSprite = getEvolutionVfxImage("evo-worldtree-canopy");
  if (!treeSprite) return;
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const isMainTree = hazard.radius >= 3;
  const worldtreeWidth = isMainTree ? 9.8 : 4.2;
  const margin = worldtreeWidth * ppu;
  const sp = worldToScreen(hazard.position, camera, width, height);
  if (
    sp.x + margin < -40 ||
    sp.x - margin > width + 40 ||
    sp.y + margin < -40 ||
    sp.y - margin > height + 40
  ) {
    return;
  }
  let alpha = 1;
  if (isMainTree && playerPosition) {
    const dx = Math.abs(playerPosition.x - hazard.position.x);
    const dy = playerPosition.y - hazard.position.y;
    // Fade slightly when the player stands behind the trunk inside the canopy footprint
    if (dy > 0.15 && dy < 7.2 && dx < 3.6) {
      alpha = 0.68;
    }
  }
  const ageSeconds = Math.max(
    0,
    hazard.durationSeconds - hazard.remainingSeconds,
  );
  ctx.save();
  ctx.globalAlpha = alpha;
  drawGrowingSproutTree(
    ctx,
    treeSprite,
    sp,
    hazard.radius,
    ppu,
    ageSeconds,
    hazard.durationSeconds,
    timeSeconds,
    hazard.position.x * 1.7 + hazard.position.y * 0.9,
    worldtreeWidth,
  );
  ctx.restore();
}

/**
 * Draws active player-centered auras as soft pulsing watercolor rings on the ground.
 * @param ctx - Canvas 2D context
 * @param auras - Active player auras
 * @param playerPos - Current player world position
 * @param camera - Active follow camera
 * @param width - Viewport CSS width
 * @param height - Viewport CSS height
 * @param timeSeconds - Elapsed animation time
 */
export function drawActiveAuras(
  ctx: CanvasRenderingContext2D,
  auras: readonly AuraInstance[],
  playerPos: GridPoint,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  if (auras.length === 0) return;
  const sp = worldToScreen(playerPos, camera, width, height);
  const ppu = camera.pixelsPerUnit * camera.zoom;

  for (const aura of auras) {
    const pulse = 1 + Math.sin(timeSeconds * 3.4) * 0.025;
    const radiusPx = aura.radius * ppu * pulse;
    const tickRatio = Math.max(
      0,
      Math.min(
        1,
        aura.tickAccumulator / Math.max(0.1, aura.tickIntervalSeconds),
      ),
    );
    const flash = Math.max(0, Math.min(1, aura.pulseFlashSeconds / 0.3));

    ctx.save();

    // Base low-contrast field + crisp boundary ring (readable even in grayscale)
    ctx.fillStyle = `${aura.color}14`;
    ctx.strokeStyle = `${aura.color}aa`;
    ctx.lineWidth = aura.kind === "shield" ? 3.2 : 2.2;
    if (aura.kind !== "shield" && aura.kind !== "pulse") {
      ctx.setLineDash([8, 7]);
      ctx.lineDashOffset = -timeSeconds * 12;
    }
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, radiusPx, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);

    // Quiet charge sweep ring filling up toward next pulse
    ctx.globalAlpha = 0.28;
    ctx.strokeStyle = aura.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(
      sp.x,
      sp.y,
      radiusPx *
        (aura.kind === "gravity"
          ? 1 - tickRatio * 0.65
          : 0.2 + tickRatio * 0.8),
      0,
      Math.PI * 2,
    );
    ctx.stroke();

    // Expanding/contracting high-contrast ring on tick pulse
    if (flash > 0.02) {
      const expand = 1 - flash;
      ctx.globalAlpha = flash * 0.82;
      ctx.strokeStyle = aura.color;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(
        sp.x,
        sp.y,
        aura.kind === "gravity"
          ? radiusPx * (1.02 - expand * 0.72)
          : radiusPx * (0.45 + expand * 0.58),
        0,
        Math.PI * 2,
      );
      ctx.stroke();
    }

    // Kind-specific visual accents so every aura reads distinctly at a glance
    ctx.globalAlpha = 0.88;
    ctx.fillStyle = aura.color;
    ctx.strokeStyle = aura.color;

    if (aura.kind === "ember") {
      for (let i = 0; i < 6; i += 1) {
        const a = timeSeconds * 1.9 + (i * Math.PI * 2) / 6;
        const ex = sp.x + Math.cos(a) * radiusPx * 0.88;
        const ey = sp.y + Math.sin(a) * radiusPx * 0.88;
        ctx.beginPath();
        ctx.arc(ex, ey, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (aura.kind === "frost") {
      for (let i = 0; i < 6; i += 1) {
        const a = -timeSeconds * 1.3 + (i * Math.PI * 2) / 6;
        const fx = sp.x + Math.cos(a) * radiusPx * 0.84;
        const fy = sp.y + Math.sin(a) * radiusPx * 0.84;
        ctx.beginPath();
        ctx.moveTo(fx, fy - 6);
        ctx.lineTo(fx + 4.5, fy);
        ctx.lineTo(fx, fy + 6);
        ctx.lineTo(fx - 4.5, fy);
        ctx.closePath();
        ctx.fill();
      }
    } else if (aura.kind === "gravity") {
      // Inward spiral pull arcs
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 4; i += 1) {
        const a0 = -timeSeconds * 3.0 + (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, radiusPx * 0.68, a0, a0 + 0.85);
        ctx.stroke();
      }
    } else if (aura.kind === "repulsion") {
      // Outward chevron ticks
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 8; i += 1) {
        const a = (i * Math.PI * 2) / 8;
        const rIn = radiusPx * 0.72;
        const rOut = radiusPx * 0.9;
        ctx.beginPath();
        ctx.moveTo(sp.x + Math.cos(a) * rIn, sp.y + Math.sin(a) * rIn);
        ctx.lineTo(sp.x + Math.cos(a) * rOut, sp.y + Math.sin(a) * rOut);
        ctx.stroke();
      }
    } else if (aura.kind === "shield") {
      // Subtle translucent dome ring
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, radiusPx * 0.92, 0, Math.PI * 2);
      ctx.stroke();
    } else if (aura.kind === "venom") {
      for (let i = 0; i < 6; i += 1) {
        const a = timeSeconds * 1.1 + i * 1.05;
        const dist = radiusPx * (0.35 + ((i * 37) % 50) / 100);
        const bx = sp.x + Math.cos(a) * dist;
        const by =
          sp.y + Math.sin(a) * dist - ((timeSeconds * 14 + i * 9) % 10);
        ctx.globalAlpha = 0.55;
        ctx.beginPath();
        ctx.arc(bx, by, 4 + (i % 3) * 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (aura.kind === "tempo") {
      // Counter-rotating speed arc segments
      ctx.lineWidth = 3;
      for (let i = 0; i < 3; i += 1) {
        const a0 = timeSeconds * 4.2 + (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, radiusPx * 0.85, a0, a0 + 0.65);
        ctx.stroke();
      }
    } else if (aura.kind === "pulse") {
      // Concentric rings representing ramping intensity
      const stacks = Math.min(5, aura.pulseCount);
      ctx.lineWidth = 2.2;
      for (let i = 1; i <= stacks; i += 1) {
        ctx.globalAlpha = 0.25 + i * 0.12;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, radiusPx * (0.28 + i * 0.14), 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (aura.kind === "sanctuary") {
      // Gentle emerald plus-glints
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 4; i += 1) {
        const a = timeSeconds * 0.8 + (i * Math.PI) / 2;
        const cx = sp.x + Math.cos(a) * radiusPx * 0.72;
        const cy = sp.y + Math.sin(a) * radiusPx * 0.72;
        ctx.beginPath();
        ctx.moveTo(cx - 5, cy);
        ctx.lineTo(cx + 5, cy);
        ctx.moveTo(cx, cy - 5);
        ctx.lineTo(cx, cy + 5);
        ctx.stroke();
      }
    } else if (aura.kind === "pack") {
      // Rising golden rally motes
      for (let i = 0; i < 5; i += 1) {
        const a = timeSeconds * 1.4 + (i * Math.PI * 2) / 5;
        const mx = sp.x + Math.cos(a) * radiusPx * 0.78;
        const my = sp.y + Math.sin(a) * radiusPx * 0.78;
        ctx.beginPath();
        ctx.arc(mx, my, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Active lightning arcs (`storm`) & crimson siphon threads (`drain`) on pulse
    if (flash > 0.02 && aura.recentTargets.length > 0) {
      if (aura.kind === "storm") {
        ctx.globalAlpha = flash;
        ctx.strokeStyle = "#facc15";
        ctx.lineWidth = 3;
        for (const tgt of aura.recentTargets) {
          const tsp = worldToScreen(tgt, camera, width, height);
          const midX = (sp.x + tsp.x) * 0.5 + Math.sin(timeSeconds * 40) * 8;
          const midY = (sp.y + tsp.y) * 0.5 - 10;
          ctx.beginPath();
          ctx.moveTo(sp.x, sp.y - 12);
          ctx.lineTo(midX, midY);
          ctx.lineTo(tsp.x, tsp.y - 8);
          ctx.stroke();
        }
      } else if (aura.kind === "drain") {
        ctx.globalAlpha = flash * 0.9;
        ctx.strokeStyle = "#be123c";
        ctx.lineWidth = 3;
        for (const tgt of aura.recentTargets) {
          const tsp = worldToScreen(tgt, camera, width, height);
          ctx.beginPath();
          ctx.moveTo(tsp.x, tsp.y - 8);
          ctx.quadraticCurveTo(
            (sp.x + tsp.x) * 0.5,
            (sp.y + tsp.y) * 0.5 - 18,
            sp.x,
            sp.y - 10,
          );
          ctx.stroke();
        }
      }
    }

    ctx.restore();
  }
}

/**
 * Draws weapon-specific sketchbook melee FX (Spear thrust, Polearm halberd sweep,
 * Nunchucks chain-baton spin, Greatsword broad crescent, Twin Daggers cross-glint,
 * Warhammer ground slam, Scythe hooked reap, Whip curved lash).
 */
function drawNonPunchWeaponSlash(
  ctx: CanvasRenderingContext2D,
  effect: ActiveAttackEffect,
  sp: GridPoint,
  ppu: number,
  progress: number,
): void {
  const screenAngle = -effect.angle;
  const reachPx = effect.radius * ppu;
  const centerY = sp.y - ppu * 0.32;
  const dir = effect.sweepDirection ?? 1;
  const weapon = effect.weaponKind ?? "punch";
  const color = effect.color;

  ctx.save();
  ctx.translate(sp.x, centerY);
  ctx.rotate(screenAngle);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (weapon === "spear") {
    const customSpear =
      getWeaponVisualImage("spear", "attack") ??
      getWeaponVisualImage("spear", "held");
    const customWake = getWeaponVisualImage("spear", "effect");
    if (customSpear) {
      const isChargedSpear = effect.variant === "finisher";
      const snap = Math.min(1, progress / 0.28);
      const recoil = progress > 0.34 ? (progress - 0.34) * 0.12 : 0;
      const thrustShift = reachPx * (0.28 + snap * 0.56 - recoil);
      const drawW = Math.max(
        isChargedSpear ? 132 : 88,
        reachPx * (isChargedSpear ? 1.42 : 1.15),
      );
      const drawH = drawW * 0.5;
      if (isChargedSpear) {
        ctx.save();
        const aura = ctx.createRadialGradient(
          thrustShift + drawW * 0.15,
          0,
          drawH * 0.08,
          thrustShift + drawW * 0.15,
          0,
          drawW * 0.56,
        );
        aura.addColorStop(0, "rgba(250, 204, 21, 0.58)");
        aura.addColorStop(0.55, "rgba(251, 146, 60, 0.24)");
        aura.addColorStop(1, "rgba(250, 204, 21, 0)");
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.ellipse(
          thrustShift + drawW * 0.1,
          0,
          drawW * 0.58,
          drawH * 0.52,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        ctx.restore();
      }
      if (customWake && progress > 0.12) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - progress) * 0.8;
        ctx.drawImage(
          customWake as CanvasImageSource,
          thrustShift - drawW * 0.22,
          -drawH * 0.52,
          drawW * 0.9,
          drawH * 1.04,
        );
        ctx.restore();
      }
      ctx.drawImage(
        customSpear as CanvasImageSource,
        thrustShift - drawW * 0.5,
        -drawH * 0.5,
        drawW,
        drawH,
      );
      ctx.restore();
      return;
    }
    const snap = Math.min(1, progress / 0.3);
    const tipX = reachPx * (0.35 + snap * 0.65);
    const shaftStart = reachPx * 0.08;
    ctx.strokeStyle = "#263349";
    ctx.lineWidth = 8.5 * (1 - progress * 0.25);
    ctx.beginPath();
    ctx.moveTo(shaftStart, 0);
    ctx.lineTo(tipX - 18, 0);
    ctx.stroke();
    ctx.strokeStyle = "#a16207";
    ctx.lineWidth = 4.5 * (1 - progress * 0.25);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(tipX + 10, 0);
    ctx.lineTo(tipX - 14, -9);
    ctx.lineTo(tipX - 8, 0);
    ctx.lineTo(tipX - 14, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "#fffaf0";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(tipX + 8, 0);
    ctx.lineTo(tipX - 32, -14);
    ctx.moveTo(tipX + 8, 0);
    ctx.lineTo(tipX - 32, 14);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Whip uses its hand-drawn `whip/attack.png` + `whip/effect.png` sprites
  // snapping straight out from the player's hand along the `lash-line` aim vector
  // (falling back to procedural bezier lash only while the PNGs are still decoding).
  if (weapon === "whip") {
    const customWhip =
      getWeaponVisualImage("whip", "attack") ??
      getWeaponVisualImage("whip", "held");
    const customWhipFx = getWeaponVisualImage("whip", "effect");
    const isCharged = effect.variant === "finisher";
    const extend = Math.min(1, progress / 0.28);
    const recoil = progress > 0.42 ? ((progress - 0.42) / 0.58) * 0.22 : 0;

    if (customWhip) {
      const lashScaleX = 0.32 + extend * 0.72 - recoil;
      const drawW = Math.max(
        isCharged ? 156 : 118,
        reachPx * (isCharged ? 1.28 : 1.08),
      );
      const drawH = drawW * 0.5;
      const flickAngle = dir * (-0.16 * (1 - extend) + 0.08 * progress);

      ctx.save();
      ctx.rotate(flickAngle);
      if (dir < 0) {
        ctx.scale(1, -1);
      }

      // Snap the braided leather whip straight forward from the handle at x = 0
      ctx.save();
      ctx.scale(lashScaleX, 1 - progress * 0.12);
      ctx.drawImage(
        customWhip as CanvasImageSource,
        -drawW * 0.08,
        -drawH * 0.5,
        drawW,
        drawH,
      );
      ctx.restore();

      // Hand-drawn whip-crack swoosh at the outer tip once the lash snaps taut
      if (customWhipFx && progress > 0.14) {
        const fxAlpha = Math.max(0, 1 - (progress - 0.14) / 0.86) * 0.92;
        const tipX = drawW * lashScaleX * 0.78;
        const fxW = drawW * 0.62;
        const fxH = drawH * 0.92;
        ctx.save();
        ctx.globalAlpha *= fxAlpha;
        ctx.drawImage(
          customWhipFx as CanvasImageSource,
          tipX - fxW * 0.55,
          -fxH * 0.5,
          fxW,
          fxH,
        );
        ctx.restore();
      }

      ctx.restore();
      ctx.restore();
      return;
    }

    const len = Math.max(22, reachPx * (0.28 + extend * 0.72 - recoil));
    const waveFade = Math.max(0, 1 - Math.max(0, (progress - 0.2) / 0.5));
    const amp = (isCharged ? 22 : 16) * dir * (0.35 + 0.65 * waveFade);
    const thickness = (isCharged ? 9.5 : 7.5) * (1 - progress * 0.25);

    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    const c1x = len * 0.3;
    const c1y = -amp * Math.cos(progress * Math.PI * 1.4);
    const c2x = len * 0.68;
    const c2y = amp * Math.cos(progress * Math.PI * 1.2);
    const tipY = Math.sin(progress * Math.PI * 2.2) * (1 - extend) * 8 * dir;

    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = thickness + 3.2;
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.bezierCurveTo(c1x, c1y, c2x, c2y, len, tipY);
    ctx.stroke();

    ctx.strokeStyle = effect.affinity ? color : "#b07144";
    ctx.lineWidth = thickness;
    ctx.stroke();

    ctx.restore();
    return;
  }

  // Hand-drawn custom melee animation for all other registered weapons
  // (`anchor`, `claws`, `greatsword`, `katana`, `nunchucks`, `polearm`,
  // `scythe`, `shield`, `twin-daggers`, `warhammer`).
  const customWeapon =
    getWeaponVisualImage(weapon, "attack") ??
    getWeaponVisualImage(weapon, "held");
  const customWeaponFx = getWeaponVisualImage(weapon, "effect");
  if (customWeapon) {
    const isCharged = effect.variant === "finisher";
    const isThrust = weapon === "polearm";
    const isSlam =
      weapon === "warhammer" ||
      weapon === "anchor" ||
      weapon === "shield" ||
      weapon === "nunchucks";
    const drawW = Math.max(
      isCharged ? 128 : 88,
      reachPx * (isCharged ? 1.38 : 1.12),
    );
    const drawH = drawW * 0.5;
    if (isThrust) {
      const snap = Math.min(1, progress / 0.28);
      const recoil = progress > 0.34 ? (progress - 0.34) * 0.12 : 0;
      const thrustShift = reachPx * (0.28 + snap * 0.56 - recoil);
      if (customWeaponFx && progress > 0.1) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - progress) * 0.85;
        ctx.drawImage(
          customWeaponFx as CanvasImageSource,
          thrustShift - drawW * 0.14,
          -drawH * 0.52,
          drawW * 0.92,
          drawH * 1.04,
        );
        ctx.restore();
      }
      ctx.drawImage(
        customWeapon as CanvasImageSource,
        thrustShift - drawW * 0.5,
        -drawH * 0.5,
        drawW,
        drawH,
      );
      ctx.restore();
      return;
    }

    const sweepAngle = isSlam
      ? dir * (-0.55 + Math.min(1, progress / 0.35) * 0.72)
      : dir * (-0.95 + Math.min(1, progress / 0.55) * 1.9);
    ctx.rotate(sweepAngle);
    const shiftX = reachPx * (isSlam ? 0.42 : 0.36);
    if (customWeaponFx && progress > 0.08) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - progress) * 0.88;
      ctx.drawImage(
        customWeaponFx as CanvasImageSource,
        shiftX - drawW * 0.12,
        -drawH * 0.62,
        drawW * 0.98,
        drawH * 1.24,
      );
      ctx.restore();
    }
    ctx.drawImage(
      customWeapon as CanvasImageSource,
      shiftX - drawW * 0.35,
      -drawH * 0.5,
      drawW,
      drawH,
    );
    ctx.restore();
    return;
  }

  if (weapon === "warhammer") {
    const smashX = reachPx * 0.78;
    const impactR = reachPx * 0.38 * (0.55 + progress * 0.65);
    ctx.fillStyle = "rgba(234, 179, 8, 0.22)";
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(smashX, 0, impactR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(smashX, 0, impactR * 0.72, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 6; i += 1) {
      const a = (i * Math.PI) / 3 + 0.2;
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(
        smashX + Math.cos(a) * impactR * 0.35,
        Math.sin(a) * impactR * 0.35,
      );
      ctx.lineTo(
        smashX + Math.cos(a) * impactR * 1.15,
        Math.sin(a) * impactR * 1.15,
      );
      ctx.stroke();
    }
    ctx.fillStyle = "#64748b";
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(smashX - 10, -16, 20, 32, 4);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (weapon === "nunchucks") {
    const sweep = dir * (-1.15 + progress * 2.3);
    const orbitR = reachPx * 0.72;
    const batonX = Math.cos(sweep) * orbitR;
    const batonY = Math.sin(sweep) * orbitR;
    ctx.strokeStyle = color;
    ctx.lineWidth = 7 * (1 - progress * 0.3);
    ctx.beginPath();
    ctx.arc(0, 0, orbitR, sweep - dir * 1.35, sweep, dir < 0);
    ctx.stroke();
    ctx.strokeStyle = "#fffaf0";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, orbitR, sweep - dir * 0.9, sweep, dir < 0);
    ctx.stroke();
    ctx.strokeStyle = "#1e293b";
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(batonX, batonY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#b45309";
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(batonX, batonY, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (weapon === "katana") {
    const snap = Math.min(1, progress / 0.25);
    const bladeLen = reachPx * (0.4 + snap * 0.65);
    // Razor iaido draw-cut beam with twin wind streaks
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 9 * (1 - progress * 0.45);
    ctx.beginPath();
    ctx.moveTo(-reachPx * 0.12, 0);
    ctx.lineTo(bladeLen, 0);
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = 5 * (1 - progress * 0.4);
    ctx.stroke();
    ctx.strokeStyle = "#fffaf0";
    ctx.lineWidth = 2.4 * (1 - progress * 0.35);
    ctx.beginPath();
    ctx.moveTo(reachPx * 0.04, 0);
    ctx.lineTo(bladeLen + 8, 0);
    ctx.stroke();
    // Curved iaido glint arc at the strike apex
    const glintR = reachPx * 0.56;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3.2 * (1 - progress * 0.5);
    ctx.beginPath();
    ctx.arc(reachPx * 0.38, 0, glintR * 0.42, -0.75 * dir, 0.75 * dir, dir < 0);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (weapon === "claws") {
    const halfArc = 0.88;
    const sweepProgress = Math.min(1, progress / 0.4);
    const startA = -halfArc * dir;
    const endA = (-halfArc + halfArc * 2 * sweepProgress) * dir;
    for (const rScale of [0.72, 0.86, 1.0]) {
      const r = reachPx * rScale;
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 6.5 * (1 - progress * 0.35);
      ctx.beginPath();
      ctx.arc(0, 0, r, startA, endA, dir < 0);
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3.6 * (1 - progress * 0.35);
      ctx.stroke();
      ctx.strokeStyle = "#fffaf0";
      ctx.lineWidth = 1.6 * (1 - progress * 0.4);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (weapon === "shield") {
    const thrust = reachPx * (0.35 + Math.min(1, progress / 0.32) * 0.52);
    const shieldHalfH = Math.max(18, reachPx * 0.36);
    // Kinetic bash chevron ahead of the shield face
    ctx.strokeStyle = "#fffaf0";
    ctx.lineWidth = 4 * (1 - progress * 0.4);
    ctx.beginPath();
    ctx.moveTo(thrust + 6, -shieldHalfH * 0.85);
    ctx.lineTo(thrust + 20, 0);
    ctx.lineTo(thrust + 6, shieldHalfH * 0.85);
    ctx.stroke();
    // Rounded shield rim
    ctx.fillStyle = color;
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(thrust - 12, 0, shieldHalfH, -Math.PI * 0.42, Math.PI * 0.42);
    ctx.lineTo(thrust - 12, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(
      thrust - 12,
      0,
      shieldHalfH * 0.72,
      -Math.PI * 0.34,
      Math.PI * 0.34,
    );
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (weapon === "twin-daggers") {
    const halfArc = 0.78;
    const r = reachPx * 0.88;
    for (const offset of [-0.14, 0.14]) {
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 7 * (1 - progress * 0.3);
      ctx.beginPath();
      ctx.arc(
        0,
        0,
        r * (1 + offset * 0.5),
        -halfArc + offset,
        halfArc + offset,
      );
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = 4 * (1 - progress * 0.3);
      ctx.stroke();
      ctx.strokeStyle = "#fffaf0";
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Wide sweeping crescent family: Greatsword, Polearm, Scythe, and Dreadnought Anchor
  let halfArc = 1.12;
  let bandWidth = 14;
  if (weapon === "greatsword") {
    halfArc = 1.38;
    bandWidth = 22;
  } else if (weapon === "scythe") {
    halfArc = 1.28;
    bandWidth = 16;
  } else if (weapon === "anchor") {
    halfArc = 1.32;
    bandWidth = 20;
  }
  const outerR = reachPx * (0.76 + Math.min(1, progress / 0.32) * 0.24);
  const sweepProg = Math.min(1, 0.25 + (progress / 0.42) * 0.75);
  const arcStart = -halfArc * dir;
  const arcEnd = (-halfArc + halfArc * 2 * sweepProg) * dir;
  const ccw = dir < 0;

  if (weapon === "polearm") {
    const haftAngle = arcEnd;
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(
      Math.cos(haftAngle) * outerR * 0.82,
      Math.sin(haftAngle) * outerR * 0.82,
    );
    ctx.stroke();
    ctx.strokeStyle = "#a16207";
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  if (weapon === "anchor") {
    const chainAngle = arcEnd;
    const ax = Math.cos(chainAngle) * outerR * 0.86;
    const ay = Math.sin(chainAngle) * outerR * 0.86;
    ctx.strokeStyle = "#1e293b";
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(ax, ay);
    ctx.stroke();
    ctx.setLineDash([]);
    // Heavy iron anchor flukes at the sweeping tip
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(chainAngle + (dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5));
    ctx.fillStyle = "#475569";
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, 12, -Math.PI * 0.75, Math.PI * 0.75);
    ctx.lineTo(0, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = (bandWidth + 6) * (1 - progress * 0.35);
  ctx.beginPath();
  ctx.arc(0, 0, outerR * 0.86, arcStart, arcEnd, ccw);
  ctx.stroke();

  ctx.strokeStyle = color;
  ctx.lineWidth = bandWidth * (1 - progress * 0.35);
  ctx.beginPath();
  ctx.arc(0, 0, outerR * 0.86, arcStart, arcEnd, ccw);
  ctx.stroke();

  ctx.strokeStyle = "#fffaf0";
  ctx.lineWidth = Math.max(2.5, bandWidth * 0.32 * (1 - progress * 0.35));
  ctx.beginPath();
  ctx.arc(0, 0, outerR * 0.94, arcStart * 0.9, arcEnd * 0.95, ccw);
  ctx.stroke();

  if (weapon === "scythe") {
    const hookAngle = arcEnd;
    const hx = Math.cos(hookAngle) * outerR * 0.9;
    const hy = Math.sin(hookAngle) * outerR * 0.9;
    ctx.fillStyle = "#faf5ff";
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(hx - Math.cos(hookAngle) * 18, hy - Math.sin(hookAngle) * 18);
    ctx.lineTo(
      hx - Math.cos(hookAngle - dir * 0.6) * 14,
      hy - Math.sin(hookAngle - dir * 0.6) * 14,
    );
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Draws active melee slashes, held ranged-weapon recoil sprites, and radial Ink Nova / boss slam rings.
 * @param ctx - Canvas 2D rendering context
 * @param effects - Active attack effects from gameplay state
 * @param camera - Active follow camera
 * @param width - Viewport width in CSS pixels
/** Evolution VFX slots that render underneath characters and enemies on the ground plane. */
const GROUND_ATTACK_VFX_SLOTS = new Set<string>([
  "evo-archmage-circle",
  "evo-archmage-pyre",
  "evo-flame-aura",
  "evo-phoenix-fire-trail",
  "evo-phoenix-impact-burst",
  "evo-walking-volcano",
  "evo-mycelium-court",
  "evo-mycelium-wave",
  "evo-quake-crater",
  "evo-quake-wave",
  "evo-starfall-crater",
  "evo-tectonic-line",
]);

/**
 * Draws active attack visual effects (slashes, shockwaves, nova rings, beams, and weapon impacts).
 * @param ctx - Canvas 2D rendering context
 * @param effects - Active attack effects to render
 * @param camera - Active world camera
 * @param width - Viewport width in CSS pixels
 * @param height - Viewport height in CSS pixels
 * @param playerPos - Optional live player world position so held ranged weapons track smoothly while kiting
 * @param layer - Optional draw layer filter (`"ground"` for beneath actors, `"overhead"` for above actors, `"all"` default)
 */
export function drawAttackEffects(
  ctx: CanvasRenderingContext2D,
  effects: readonly ActiveAttackEffect[],
  camera: WorldCamera,
  width: number,
  height: number,
  playerPos?: GridPoint,
  layer: "all" | "ground" | "overhead" = "all",
): void {
  const ppu = camera.pixelsPerUnit * camera.zoom;

  for (const effect of effects) {
    const isGroundEffect =
      effect.kind === "nova" &&
      (GROUND_ATTACK_VFX_SLOTS.has(effect.visualParticleSlot ?? "") ||
        effect.id.startsWith("mycelium-offshoot-") ||
        effect.id.startsWith("mycelium-spread-"));
    if (layer === "ground" && !isGroundEffect) continue;
    if (layer === "overhead" && isGroundEffect) continue;

    const anchorPos =
      effect.kind === "ranged-cast" && playerPos ? playerPos : effect.origin;
    const sp = worldToScreen(anchorPos, camera, width, height);
    const boundMult = effect.id.startsWith("monolith-crash-")
      ? 2.8
      : effect.id.startsWith("phoenix-crash-")
        ? 2.65
        : effect.visualParticleSlot === "evo-quake-crater"
          ? 2.45
          : effect.visualParticleSlot === "evo-starfall-crater"
            ? 2.2
            : effect.visualParticleSlot === "evo-starfall-comet"
              ? 2.0
              : effect.visualParticleSlot === "evo-tectonic-line" ||
                  effect.visualParticleSlot === "evo-mycelium-court"
                ? 2.2
                : effect.visualParticleSlot === "evo-tectonic-burst" ||
                    effect.visualParticleSlot === "evo-mycelium-bloom"
                  ? 1.9
                  : 1.45;
    const boundPx = Math.max(120, effect.radius * ppu * boundMult);
    if (
      sp.x + boundPx < 0 ||
      sp.x - boundPx > width ||
      sp.y + boundPx * 2 < 0 ||
      sp.y - boundPx > height
    ) {
      continue;
    }
    const progress =
      1 - effect.remainingSeconds / Math.max(0.01, effect.durationSeconds);
    const alpha = Math.max(0, 1 - progress);

    ctx.save();
    ctx.globalAlpha = alpha;
    if (effect.arc) {
      const t = Math.max(0, Math.min(1, progress));
      const { from, peakHeight, to } = effect.arc;
      const groundPos = {
        x: from.x + (to.x - from.x) * t,
        y: from.y + (to.y - from.y) * t,
      };
      const heightUnits = Math.sin(t * Math.PI) * peakHeight;
      const groundSp = worldToScreen(groundPos, camera, width, height);
      const targetSp = worldToScreen(to, camera, width, height);
      const ballSp = { x: groundSp.x, y: groundSp.y - heightUnits * ppu };
      const ringRx = Math.max(18, effect.radius * ppu * (0.45 + 0.55 * t));
      const ringRy = ringRx * 0.65;

      // Landing warning ring
      ctx.globalAlpha = 0.25 + t * 0.45;
      ctx.fillStyle = "rgba(234, 88, 12, 0.28)";
      ctx.strokeStyle = t > 0.72 ? "#fef08a" : effect.color;
      ctx.lineWidth = 2 + t * 1.8;
      ctx.beginPath();
      ctx.ellipse(targetSp.x, targetSp.y, ringRx, ringRy, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Shadow tracking underneath airborne fireball
      const shadowScale = 0.65 + (1 - Math.sin(t * Math.PI)) * 0.45;
      ctx.globalAlpha = 0.34;
      ctx.fillStyle = "#1c1917";
      ctx.beginPath();
      ctx.ellipse(
        groundSp.x,
        groundSp.y,
        15 * shadowScale,
        8 * shadowScale,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();

      // Airborne fireball sprite
      const ballSize = Math.max(
        28,
        ppu * 1.05 * (0.85 + 0.25 * Math.sin(t * Math.PI)),
      );
      const sprite =
        effect.visualParticleSlot &&
        isEvolutionVfxSlot(effect.visualParticleSlot)
          ? getEvolutionVfxImage(effect.visualParticleSlot)
          : null;
      ctx.globalAlpha = 0.98;
      ctx.translate(ballSp.x, ballSp.y);
      ctx.rotate(t * Math.PI * 4.5 + effect.angle);
      if (sprite) {
        ctx.drawImage(
          sprite,
          -ballSize * 0.5,
          -ballSize * 0.5,
          ballSize,
          ballSize,
        );
      } else {
        const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, ballSize * 0.45);
        grad.addColorStop(0, "#fef9c3");
        grad.addColorStop(0.5, "#f97316");
        grad.addColorStop(1, "rgba(234, 88, 12, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, ballSize * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      continue;
    }
    if (effect.kind === "ranged-cast" && effect.rangedWeaponKind) {
      // Display the player's hand-drawn ranged weapon in-hand with crisp fire recoil
      const weapon = effect.rangedWeaponKind;
      const showAttackPose = progress < 0.48;
      const sprite = showAttackPose
        ? (getWeaponVisualImage(weapon, "attack") ??
          getWeaponVisualImage(weapon, "held"))
        : (getWeaponVisualImage(weapon, "held") ??
          getWeaponVisualImage(weapon, "attack"));
      if (sprite) {
        const screenAngle = -effect.angle;
        const aimingLeft = Math.cos(screenAngle) < 0;
        const recoilStrength = Math.max(
          0.6,
          Math.min(
            2.2,
            (RANGED_WEAPON_CATALOG[weapon]?.recoilDistance ?? 0.2) * 3.8,
          ),
        );
        const kick = Math.sin(Math.min(1, progress / 0.45) * Math.PI);
        const fadeAlpha =
          progress < 0.72 ? 1 : Math.max(0, 1 - (progress - 0.72) / 0.28);
        const drawW = Math.max(66, ppu * 1.48);
        const drawH = drawW * 0.5;
        const handOffsetX = ppu * 0.46 - kick * ppu * 0.16 * recoilStrength;
        const centerY = sp.y - ppu * 0.36;

        ctx.globalAlpha = fadeAlpha;
        ctx.translate(sp.x, centerY);
        ctx.rotate(screenAngle);
        if (aimingLeft) {
          ctx.scale(1, -1);
        }
        // Upward muzzle recoil tilt scaled to the weapon's recoil weight
        ctx.rotate(-kick * 0.15 * recoilStrength);
        ctx.drawImage(
          sprite as CanvasImageSource,
          handOffsetX - drawW * 0.32,
          -drawH * 0.5,
          drawW,
          drawH,
        );
      }
      ctx.restore();
      continue;
    }
    if (effect.kind === "slash") {
      if (effect.weaponKind && effect.weaponKind !== "punch") {
        drawNonPunchWeaponSlash(ctx, effect, sp, ppu, progress);
        ctx.restore();
        continue;
      }
      // Concentrated brawler punch aimed straight along the mouse vector
      const screenAngle = -effect.angle;
      const dx = Math.cos(screenAngle);
      const dy = Math.sin(screenAngle);
      const perpX = -dy;
      const perpY = dx;
      const isFinisher = effect.variant === "finisher";
      const isDashStrike = effect.variant === "dash-strike";
      const isHeavy = isFinisher || isDashStrike;
      const handSide = effect.sweepDirection ?? 1;

      const reachPx = effect.radius * ppu;
      // Fast 2-frame snap out to impact point, then slight recoil
      const snapOut = Math.min(1, progress / 0.34);
      const recoil = progress > 0.34 ? (progress - 0.34) * 0.16 : 0;
      const extendRatio = 0.32 + snapOut * 0.68 - recoil;

      const centerY = sp.y - ppu * 0.32;
      const shoulderShift = isHeavy ? 0 : handSide * 8.5;

      const customFist =
        getWeaponVisualImage("punch", "attack") ??
        getWeaponVisualImage("punch", "held");
      const customImpact = getWeaponVisualImage("punch", "effect");
      if (customFist) {
        const fistCenterX =
          sp.x +
          perpX * shoulderShift * 0.6 +
          dx * reachPx * (extendRatio * 0.72);
        const fistCenterY =
          centerY +
          perpY * shoulderShift * 0.6 +
          dy * reachPx * (extendRatio * 0.72);
        const drawW = Math.max(
          isHeavy ? 124 : 70,
          reachPx * (isHeavy ? 1.52 : 0.88),
        );
        const drawH = drawW * 0.5;
        ctx.save();
        ctx.translate(fistCenterX, fistCenterY);
        ctx.rotate(screenAngle);
        if (isHeavy) {
          // Subtle golden power-up aura behind the oversized charged fist
          const aura = ctx.createRadialGradient(
            drawW * 0.08,
            0,
            drawH * 0.1,
            drawW * 0.08,
            0,
            drawW * 0.58,
          );
          aura.addColorStop(0, "rgba(253, 224, 71, 0.55)");
          aura.addColorStop(0.55, "rgba(245, 158, 11, 0.22)");
          aura.addColorStop(1, "rgba(245, 158, 11, 0)");
          ctx.fillStyle = aura;
          ctx.beginPath();
          ctx.ellipse(
            drawW * 0.08,
            0,
            drawW * 0.58,
            drawH * 0.92,
            0,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
        ctx.drawImage(
          customFist as CanvasImageSource,
          -drawW * 0.45,
          -drawH * 0.5,
          drawW,
          drawH,
        );
        if (customImpact && progress > 0.12) {
          ctx.globalAlpha = Math.max(0, 1 - progress) * (isHeavy ? 1 : 0.9);
          ctx.drawImage(
            customImpact as CanvasImageSource,
            drawW * 0.24,
            -drawH * (isHeavy ? 0.7 : 0.58),
            drawW * (isHeavy ? 0.88 : 0.72),
            drawH * (isHeavy ? 1.4 : 1.16),
          );
        }
        ctx.restore();
        ctx.restore();
        continue;
      }

      const startX = sp.x + perpX * shoulderShift + dx * ppu * 0.18;
      const startY = centerY + perpY * shoulderShift + dy * ppu * 0.18;
      const fistX = sp.x + dx * reachPx * extendRatio;
      const fistY = centerY + dy * reachPx * extendRatio;
      const punchColor =
        isFinisher && !effect.affinity ? "#f59e0b" : effect.color;

      // Dash-Punch flanking speed streaks
      if (isDashStrike) {
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = Math.max(1.8, 4 * (1 - progress));
        ctx.lineCap = "round";
        for (const offset of [-11, 11]) {
          ctx.beginPath();
          ctx.moveTo(sp.x + perpX * offset, centerY + perpY * offset);
          ctx.lineTo(
            fistX + perpX * offset * 0.5 - dx * 10,
            fistY + perpY * offset * 0.5 - dy * 10,
          );
          ctx.stroke();
        }
      }

      // Tapered ink-rimmed punch thrust streak from shoulder to fist
      ctx.lineCap = "round";
      ctx.strokeStyle = "#263349";
      ctx.lineWidth = (isHeavy ? 18 : 13) * (1 - progress * 0.35);
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(fistX, fistY);
      ctx.stroke();

      ctx.strokeStyle = punchColor;
      ctx.lineWidth = (isHeavy ? 12 : 8.5) * (1 - progress * 0.35);
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(fistX, fistY);
      ctx.stroke();

      ctx.strokeStyle = "#fffaf0";
      ctx.lineWidth = isHeavy ? 4.2 : 2.8;
      ctx.beginPath();
      ctx.moveTo(
        startX + (fistX - startX) * 0.3,
        startY + (fistY - startY) * 0.3,
      );
      ctx.lineTo(fistX, fistY);
      ctx.stroke();

      // Perpendicular compressed-air shockwave ring right around the punch axis
      const ringCenter = 0.72;
      const ringX = startX + (fistX - startX) * ringCenter;
      const ringY = startY + (fistY - startY) * ringCenter;
      const ringRadius = (isHeavy ? 20 : 13) * (0.7 + progress * 0.55);
      ctx.save();
      ctx.translate(ringX, ringY);
      ctx.rotate(screenAngle);
      ctx.strokeStyle = "#fffaf0";
      ctx.lineWidth = isHeavy ? 3.2 : 2.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, ringRadius * 0.36, ringRadius, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Chunky sketchbook impact fist / knuckle pop at the focal endpoint
      const fistR = (isHeavy ? 14.5 : 10.5) * (1 - progress * 0.22);
      ctx.save();
      ctx.translate(fistX, fistY);
      ctx.rotate(screenAngle);
      ctx.fillStyle = punchColor;
      ctx.strokeStyle = "#263349";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.roundRect(-fistR * 0.85, -fistR * 0.78, fistR * 1.7, fistR * 1.56, 6);
      ctx.fill();
      ctx.stroke();

      // Bright knuckle highlight glint on the leading edge of the fist
      ctx.fillStyle = "#fffaf0";
      ctx.beginPath();
      ctx.roundRect(0, -fistR * 0.52, fistR * 0.55, fistR * 1.04, 3);
      ctx.fill();
      ctx.restore();
    } else if (effect.kind === "hit-spark") {
      // Bright impact core flash + directional spark rays oriented along the strike vector
      const screenAngle = -effect.angle;
      const centerY = sp.y - ppu * 0.34;
      const reach = effect.radius * ppu * (0.5 + progress * 0.85);

      if (progress < 0.45) {
        const coreR = reach * 0.34 * (1 - progress * 1.4);
        ctx.fillStyle = "#fffaf0";
        ctx.strokeStyle = "#ef4444";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(sp.x, centerY, Math.max(3, coreR), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      ctx.lineCap = "round";
      for (const spread of [-0.52, -0.22, 0, 0.22, 0.52]) {
        const rayAngle = screenAngle + spread;
        const inner = reach * 0.2 * (1 + progress);
        const outer = reach * (Math.abs(spread) < 0.25 ? 1.24 : 0.88);
        ctx.strokeStyle = "#263349";
        ctx.lineWidth = 5 * (1 - progress * 0.45);
        ctx.beginPath();
        ctx.moveTo(
          sp.x + Math.cos(rayAngle) * inner,
          centerY + Math.sin(rayAngle) * inner,
        );
        ctx.lineTo(
          sp.x + Math.cos(rayAngle) * outer,
          centerY + Math.sin(rayAngle) * outer,
        );
        ctx.stroke();

        ctx.strokeStyle = Math.abs(spread) < 0.25 ? "#fffaf0" : "#ef4444";
        ctx.lineWidth = 2.8 * (1 - progress * 0.45);
        ctx.stroke();
      }
    } else if (effect.kind === "player-hit") {
      // Unmistakable crimson shock ring + radial danger spikes when an enemy hits the player
      const centerY = sp.y - ppu * 0.4;
      const outerR = effect.radius * ppu * (0.35 + progress * 0.85);
      ctx.fillStyle = `rgba(239, 68, 68, ${(0.28 * (1 - progress)).toFixed(3)})`;
      ctx.strokeStyle = "#dc2626";
      ctx.lineWidth = Math.max(2, 6.5 * (1 - progress));
      ctx.beginPath();
      ctx.arc(sp.x, centerY, outerR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.lineCap = "round";
      for (let i = 0; i < 8; i += 1) {
        const a = effect.angle + (i * Math.PI) / 4;
        const inner = outerR * 0.52;
        const outer = outerR * (1.18 + (i % 2 === 0 ? 0.2 : 0));
        ctx.strokeStyle = "#263349";
        ctx.lineWidth = Math.max(1.5, 4.5 * (1 - progress));
        ctx.beginPath();
        ctx.moveTo(sp.x + Math.cos(a) * inner, centerY + Math.sin(a) * inner);
        ctx.lineTo(sp.x + Math.cos(a) * outer, centerY + Math.sin(a) * outer);
        ctx.stroke();

        ctx.strokeStyle = i % 2 === 0 ? "#ef4444" : "#fffaf0";
        ctx.lineWidth = Math.max(1, 2.4 * (1 - progress));
        ctx.stroke();
      }
    } else if (effect.kind === "death") {
      // Crisp high-contrast death shockwave + radial comic starburst spikes
      const centerY = sp.y - ppu * 0.25;
      const outerR = effect.radius * ppu * (0.28 + progress * 0.92);
      ctx.strokeStyle = "#dc2626";
      ctx.lineWidth = Math.max(1.5, 6 * (1 - progress));
      ctx.beginPath();
      ctx.arc(sp.x, centerY, outerR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "#fffaf0";
      ctx.lineWidth = Math.max(1, 3.5 * (1 - progress));
      ctx.beginPath();
      ctx.arc(sp.x, centerY, outerR * 0.72, 0, Math.PI * 2);
      ctx.stroke();

      const spikeCount = 8;
      ctx.strokeStyle = "#263349";
      ctx.lineWidth = Math.max(1, 3 * (1 - progress));
      ctx.lineCap = "round";
      for (let i = 0; i < spikeCount; i += 1) {
        const a = effect.angle + (i * Math.PI * 2) / spikeCount;
        const inner = outerR * (0.45 + progress * 0.35);
        const outer = outerR * (1.02 + (i % 2 === 0 ? 0.24 : 0.08));
        ctx.beginPath();
        ctx.moveTo(sp.x + Math.cos(a) * inner, centerY + Math.sin(a) * inner);
        ctx.lineTo(sp.x + Math.cos(a) * outer, centerY + Math.sin(a) * outer);
        ctx.stroke();
      }
    } else if (effect.kind === "levelup") {
      // Hand-painted golden storybook level-up celebration:
      // expanding starburst ground ring + rising halo ring + sunlit ribbon pillar
      const burstIn = Math.min(1, progress / 0.14);
      const settleFade =
        progress < 0.65 ? 1 : Math.max(0, 1 - (progress - 0.65) / 0.35);
      const easeOut = 1 - (1 - progress) ** 3;
      const levelupRingImg = getAbilityVfxImage("levelup-ring");
      const levelupPillarImg = getAbilityVfxImage("levelup-pillar");

      // Soft sunlit ground wash anchoring the painted burst
      const glowR = effect.radius * ppu * (0.28 + easeOut * 0.58);
      const groundGrad = ctx.createRadialGradient(
        sp.x,
        sp.y,
        0,
        sp.x,
        sp.y,
        glowR,
      );
      groundGrad.addColorStop(
        0,
        `rgba(254, 240, 138, ${(0.38 * burstIn * settleFade).toFixed(3)})`,
      );
      groundGrad.addColorStop(
        0.55,
        `rgba(250, 204, 21, ${(0.18 * burstIn * settleFade).toFixed(3)})`,
      );
      groundGrad.addColorStop(1, "rgba(250, 204, 21, 0)");
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.scale(1, 0.44);
      ctx.fillStyle = groundGrad;
      ctx.beginPath();
      ctx.arc(0, 0, glowR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (levelupRingImg || levelupPillarImg) {
        if (levelupRingImg) {
          // Primary expanding starburst ground ring
          const rEase = 1 - (1 - progress) ** 2.4;
          const ringDiameter = effect.radius * ppu * (0.55 + rEase * 1.45);
          ctx.save();
          ctx.translate(sp.x, sp.y);
          ctx.scale(1, 0.48);
          ctx.rotate(progress * 0.65);
          ctx.globalAlpha *= Math.max(0, 1 - progress * 0.85) * burstIn;
          ctx.drawImage(
            levelupRingImg,
            -ringDiameter / 2,
            -ringDiameter / 2,
            ringDiameter,
            ringDiameter,
          );
          ctx.restore();

          // Rising golden starburst halo sweeping upward around the hero
          if (progress < 0.78) {
            const liftP = progress / 0.78;
            const liftEase = 1 - (1 - liftP) ** 2;
            const haloY = sp.y - liftEase * ppu * 1.85;
            const haloD = ppu * (1.28 - liftEase * 0.28);
            ctx.save();
            ctx.translate(sp.x, haloY);
            ctx.scale(1, 0.36);
            ctx.rotate(-liftP * 0.9);
            ctx.globalAlpha *= Math.sin(liftP * Math.PI) * 0.92;
            ctx.drawImage(levelupRingImg, -haloD / 2, -haloD / 2, haloD, haloD);
            ctx.restore();
          }
        }

        if (levelupPillarImg) {
          // Tall sunlit ribbon & sparkle beacon shooting straight up
          const pillarFade =
            progress < 0.12
              ? progress / 0.12
              : Math.max(0, 1 - (progress - 0.12) / 0.86);
          if (pillarFade > 0.01) {
            const stretchY =
              progress < 0.18
                ? 0.45 + (progress / 0.18) * 0.65
                : 1.1 + (progress - 0.18) * 0.22;
            const pillarH = ppu * 3.85 * stretchY;
            const pillarW = pillarH * (205 / 512) * 1.18;
            const swayX = Math.sin(progress * Math.PI * 3) * 2.5;
            ctx.save();
            ctx.globalAlpha *= pillarFade;
            ctx.drawImage(
              levelupPillarImg,
              153,
              0,
              205,
              512,
              sp.x + swayX - pillarW / 2,
              sp.y + ppu * 0.18 - pillarH,
              pillarW,
              pillarH,
            );
            ctx.restore();
          }
        }
      } else {
        // Pre-decode procedural fallback
        const rings = [
          {
            color: "#facc15",
            delay: 0,
            maxR: effect.radius * ppu * 0.95,
            w: 5.5,
          },
          {
            color: "#fffaf0",
            delay: 0.11,
            maxR: effect.radius * ppu * 0.72,
            w: 3.2,
          },
        ];
        for (const ring of rings) {
          const localP = Math.max(
            0,
            Math.min(1, (progress - ring.delay) / (1 - ring.delay)),
          );
          if (localP <= 0) continue;
          const rEase = 1 - (1 - localP) ** 2.4;
          const rx = ring.maxR * (0.15 + rEase * 0.85);
          const ry = rx * 0.44;
          ctx.save();
          ctx.globalAlpha *= Math.max(0, 1 - localP * 0.95);
          ctx.strokeStyle = ring.color;
          ctx.lineWidth = ring.w * (1 - localP * 0.55);
          ctx.beginPath();
          ctx.ellipse(sp.x, sp.y, rx, ry, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        const pillarFade =
          progress < 0.12
            ? progress / 0.12
            : Math.max(0, 1 - (progress - 0.12) / 0.78);
        if (pillarFade > 0.01) {
          const pillarW = ppu * (0.86 + Math.sin(progress * Math.PI) * 0.24);
          const pillarH = ppu * (2.6 + easeOut * 1.35);
          const pillarGrad = ctx.createLinearGradient(
            sp.x,
            sp.y,
            sp.x,
            sp.y - pillarH,
          );
          pillarGrad.addColorStop(
            0,
            `rgba(250, 204, 21, ${(0.48 * pillarFade).toFixed(3)})`,
          );
          pillarGrad.addColorStop(
            0.5,
            `rgba(254, 240, 138, ${(0.28 * pillarFade).toFixed(3)})`,
          );
          pillarGrad.addColorStop(1, "rgba(254, 240, 138, 0)");
          ctx.fillStyle = pillarGrad;
          ctx.beginPath();
          ctx.moveTo(sp.x - pillarW * 0.5, sp.y);
          ctx.lineTo(sp.x - pillarW * 0.3, sp.y - pillarH);
          ctx.lineTo(sp.x + pillarW * 0.3, sp.y - pillarH);
          ctx.lineTo(sp.x + pillarW * 0.5, sp.y);
          ctx.closePath();
          ctx.fill();
        }
      }
    } else if (effect.kind === "evolution") {
      // High-impact 3-beat Evolution transformation:
      // 1) Elemental screen flash + white-hot core ignition
      // 2) Towering elemental pillar + 12 rotating starburst rays + 3 staggered shockwaves
      // 3) 2 rising halo rings + 22 spiraling elemental & gold motes
      const palette = getEvolutionVfxPalette(effect.affinity);

      const burstIn = Math.min(1, progress / 0.1);
      const settleFade =
        progress < 0.62 ? 1 : Math.max(0, 1 - (progress - 0.62) / 0.38);
      const easeOut = 1 - (1 - progress) ** 3;

      // 1. Brief dramatic screen-wide radial energy flash on transformation ignition
      if (progress < 0.28) {
        const flashAlpha = (1 - progress / 0.28) ** 1.6 * 0.44;
        const flashGrad = ctx.createRadialGradient(
          sp.x,
          sp.y - ppu * 0.45,
          ppu * 0.25,
          sp.x,
          sp.y - ppu * 0.45,
          Math.max(width, height) * 0.72,
        );
        flashGrad.addColorStop(
          0,
          `rgba(255, 255, 255, ${(flashAlpha * 1.15).toFixed(3)})`,
        );
        flashGrad.addColorStop(
          0.35,
          `rgba(${palette.rgb}, ${(flashAlpha * 0.8).toFixed(3)})`,
        );
        flashGrad.addColorStop(1, `rgba(${palette.rgb}, 0)`);
        ctx.save();
        ctx.fillStyle = flashGrad;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }

      // Ground-plane wide elemental radiant wash
      const glowR = effect.radius * ppu * (0.34 + easeOut * 0.72);
      const groundGrad = ctx.createRadialGradient(
        sp.x,
        sp.y,
        0,
        sp.x,
        sp.y,
        glowR,
      );
      groundGrad.addColorStop(
        0,
        `rgba(255, 255, 255, ${(0.55 * burstIn * settleFade).toFixed(3)})`,
      );
      groundGrad.addColorStop(
        0.38,
        `rgba(${palette.rgb}, ${(0.42 * burstIn * settleFade).toFixed(3)})`,
      );
      groundGrad.addColorStop(1, `rgba(${palette.rgb}, 0)`);
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.scale(1, 0.44);
      ctx.fillStyle = groundGrad;
      ctx.beginPath();
      ctx.arc(0, 0, glowR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Hand-drawn spinning golden alchemy rune circle on the ground plane
      const runeImg = getLoadedEvolutionVfxImage("runeCircle");
      if (runeImg) {
        const runeSize = effect.radius * ppu * (0.72 + easeOut * 0.42);
        ctx.save();
        ctx.translate(sp.x, sp.y);
        ctx.scale(1, 0.46);
        ctx.rotate(progress * 2.1);
        ctx.globalAlpha *= burstIn * settleFade * 0.92;
        ctx.drawImage(
          runeImg,
          -runeSize * 0.5,
          -runeSize * 0.5,
          runeSize,
          runeSize,
        );
        ctx.restore();
      }

      // Hand-drawn elemental burst wreath expanding behind the hero
      const burstImg = getLoadedEvolutionVfxImage(
        getEvolutionBurstKey(effect.affinity),
      );
      if (burstImg) {
        const burstSize = effect.radius * ppu * (0.45 + easeOut * 1.05);
        const burstAlpha =
          progress < 0.12
            ? progress / 0.12
            : Math.max(0, 1 - (progress - 0.12) / 0.88);
        ctx.save();
        ctx.translate(sp.x, sp.y - ppu * 0.55);
        ctx.rotate(-0.22 + progress * 0.45);
        ctx.globalAlpha *= burstAlpha * 0.95;
        ctx.drawImage(
          burstImg,
          -burstSize * 0.5,
          -burstSize * 0.5,
          burstSize,
          burstSize,
        );
        ctx.restore();
      }

      // 2. 12 rotating starburst light rays flaring behind the newly evolved hero
      const rayFade =
        progress < 0.14
          ? progress / 0.14
          : Math.max(0, 1 - (progress - 0.14) / 0.62);
      if (rayFade > 0.01) {
        const rayOriginY = sp.y - ppu * 0.55;
        const rayCount = 12;
        ctx.save();
        ctx.translate(sp.x, rayOriginY);
        ctx.rotate(progress * 0.75);
        for (let i = 0; i < rayCount; i += 1) {
          const a = (i / rayCount) * Math.PI * 2;
          const len =
            ppu * (i % 2 === 0 ? 2.85 : 2.05) * (0.45 + easeOut * 0.65);
          const halfSpread = i % 2 === 0 ? 0.11 : 0.07;
          ctx.fillStyle =
            i % 2 === 0
              ? `rgba(${palette.rgb}, ${(0.34 * rayFade).toFixed(3)})`
              : `rgba(254, 240, 138, ${(0.42 * rayFade).toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(
            Math.cos(a - halfSpread) * len,
            Math.sin(a - halfSpread) * len,
          );
          ctx.lineTo(
            Math.cos(a + halfSpread) * len,
            Math.sin(a + halfSpread) * len,
          );
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      // 3 staggered 3/4-perspective elemental shockwave rings
      const evoRings = [
        {
          color: palette.primary,
          delay: 0,
          maxR: effect.radius * ppu * 1.15,
          w: 7.5,
        },
        {
          color: palette.core,
          delay: 0.08,
          maxR: effect.radius * ppu * 0.92,
          w: 4.8,
        },
        {
          color: "#facc15",
          delay: 0.18,
          maxR: effect.radius * ppu * 0.72,
          w: 3.6,
        },
      ];
      for (const ring of evoRings) {
        const localP = Math.max(
          0,
          Math.min(1, (progress - ring.delay) / (1 - ring.delay)),
        );
        if (localP <= 0) continue;
        const rEase = 1 - (1 - localP) ** 2.6;
        const rx = ring.maxR * (0.12 + rEase * 0.88);
        const ry = rx * 0.44;
        ctx.save();
        ctx.globalAlpha *= Math.max(0, 1 - localP * 0.95);
        ctx.strokeStyle = "#263349";
        ctx.lineWidth = ring.w * (1 - localP * 0.5) + 2.2;
        ctx.beginPath();
        ctx.ellipse(sp.x, sp.y, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = ring.color;
        ctx.lineWidth = ring.w * (1 - localP * 0.5);
        ctx.beginPath();
        ctx.ellipse(sp.x, sp.y, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Towering elemental pillar with blazing cream-white core
      const pillarFade =
        progress < 0.1
          ? progress / 0.1
          : Math.max(0, 1 - (progress - 0.1) / 0.76);
      if (pillarFade > 0.01) {
        const pillarW = ppu * (1.35 + Math.sin(progress * Math.PI) * 0.42);
        const pillarH = ppu * (4.2 + easeOut * 2.2);
        const pillarGrad = ctx.createLinearGradient(
          sp.x,
          sp.y,
          sp.x,
          sp.y - pillarH,
        );
        pillarGrad.addColorStop(
          0,
          `rgba(${palette.rgb}, ${(0.62 * pillarFade).toFixed(3)})`,
        );
        pillarGrad.addColorStop(
          0.45,
          `rgba(${palette.rgb}, ${(0.34 * pillarFade).toFixed(3)})`,
        );
        pillarGrad.addColorStop(1, `rgba(${palette.rgb}, 0)`);
        ctx.save();
        ctx.fillStyle = pillarGrad;
        ctx.beginPath();
        ctx.moveTo(sp.x - pillarW * 0.55, sp.y);
        ctx.lineTo(sp.x - pillarW * 0.2, sp.y - pillarH);
        ctx.lineTo(sp.x + pillarW * 0.2, sp.y - pillarH);
        ctx.lineTo(sp.x + pillarW * 0.55, sp.y);
        ctx.closePath();
        ctx.fill();

        const coreW = pillarW * 0.36;
        const coreGrad = ctx.createLinearGradient(
          sp.x,
          sp.y,
          sp.x,
          sp.y - pillarH * 0.9,
        );
        coreGrad.addColorStop(
          0,
          `rgba(255, 255, 255, ${(0.82 * pillarFade).toFixed(3)})`,
        );
        coreGrad.addColorStop(
          0.55,
          `rgba(254, 240, 138, ${(0.38 * pillarFade).toFixed(3)})`,
        );
        coreGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
        ctx.fillStyle = coreGrad;
        ctx.beginPath();
        ctx.moveTo(sp.x - coreW * 0.5, sp.y);
        ctx.lineTo(sp.x - coreW * 0.14, sp.y - pillarH * 0.9);
        ctx.lineTo(sp.x + coreW * 0.14, sp.y - pillarH * 0.9);
        ctx.lineTo(sp.x + coreW * 0.5, sp.y);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // White-hot core pop over the character during the first beat
      if (progress < 0.32) {
        const popP = progress / 0.32;
        const popR = ppu * (0.45 + popP * 1.1);
        const popAlpha = (1 - popP) ** 1.5;
        const popGrad = ctx.createRadialGradient(
          sp.x,
          sp.y - ppu * 0.48,
          0,
          sp.x,
          sp.y - ppu * 0.48,
          popR,
        );
        popGrad.addColorStop(
          0,
          `rgba(255, 255, 255, ${(0.95 * popAlpha).toFixed(3)})`,
        );
        popGrad.addColorStop(
          0.5,
          `rgba(${palette.rgb}, ${(0.55 * popAlpha).toFixed(3)})`,
        );
        popGrad.addColorStop(1, `rgba(${palette.rgb}, 0)`);
        ctx.save();
        ctx.fillStyle = popGrad;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y - ppu * 0.48, popR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 2 rising orbital energy rings sweeping up the hero
      for (const ringDelay of [0, 0.14]) {
        const liftP = Math.max(0, Math.min(1, (progress - ringDelay) / 0.68));
        if (liftP <= 0 || liftP >= 1) continue;
        const liftEase = 1 - (1 - liftP) ** 2;
        const ringY = sp.y - liftEase * ppu * 2.4;
        const ringRx = ppu * (0.95 - liftEase * 0.24);
        ctx.save();
        ctx.globalAlpha *= (1 - liftP) * 0.95;
        ctx.strokeStyle = ringDelay === 0 ? palette.spark : palette.mid;
        ctx.lineWidth = 4.2 * (1 - liftP * 0.45);
        ctx.beginPath();
        ctx.ellipse(sp.x, ringY, ringRx, ringRx * 0.34, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 22 spiraling elemental & gold diamond motes soaring upward
      const moteCount = 22;
      for (let i = 0; i < moteCount; i += 1) {
        const delay = (i % 6) * 0.045;
        const mP = Math.max(0, Math.min(1, (progress - delay) / (1 - delay)));
        if (mP <= 0) continue;
        const angle = (i / moteCount) * Math.PI * 2 + mP * 2.1;
        const orbitR = ppu * (0.35 + (i % 5) * 0.28) * (0.55 + mP * 0.75);
        const mx = sp.x + Math.cos(angle) * orbitR;
        const my =
          sp.y - mP * ppu * (2.3 + (i % 4) * 0.65) + Math.sin(angle) * 8;
        const twinkle =
          Math.sin(mP * Math.PI) * (0.78 + 0.22 * Math.sin(mP * 20 + i));
        const size = (5.2 + (i % 3) * 2.2) * Math.max(0.2, twinkle);
        ctx.save();
        ctx.globalAlpha *= Math.max(0, twinkle);
        let fill = palette.primary;
        if (i % 3 === 0) fill = palette.spark;
        else if (i % 3 === 1) fill = palette.mid;
        ctx.fillStyle = fill;
        ctx.strokeStyle = "#263349";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(mx, my - size);
        ctx.lineTo(mx + size * 0.58, my);
        ctx.lineTo(mx, my + size);
        ctx.lineTo(mx - size * 0.58, my);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    } else {
      if (effect.weaponKind) {
        // 360° melee whirlwind (e.g. Whirlwind gem on Whip or any melee weapon):
        // orbit the weapon's hand-drawn `attack.png` + `effect.png` sprites around
        // the player instead of drawing a flat geometric circle.
        const weapon = effect.weaponKind;
        const reachPx = Math.max(24, effect.radius * ppu);
        const centerY = sp.y - ppu * 0.32;
        const spinAngle = -effect.angle + progress * Math.PI * 2.15;
        const customSpinWeapon =
          getWeaponVisualImage(weapon, "attack") ??
          getWeaponVisualImage(weapon, "held");
        const customSpinFx = getWeaponVisualImage(weapon, "effect");
        if (customSpinWeapon) {
          const drawW = Math.max(88, reachPx * 1.12);
          const drawH = drawW * 0.5;
          ctx.save();
          ctx.translate(sp.x, centerY);
          ctx.rotate(spinAngle);
          if (customSpinFx) {
            ctx.save();
            ctx.globalAlpha *= Math.max(0, 1 - progress * 0.75) * 0.88;
            ctx.drawImage(
              customSpinFx as CanvasImageSource,
              reachPx * 0.14,
              -drawH * 0.62,
              drawW * 0.96,
              drawH * 1.24,
            );
            ctx.restore();
          }
          ctx.drawImage(
            customSpinWeapon as CanvasImageSource,
            reachPx * 0.04,
            -drawH * 0.5,
            drawW,
            drawH,
          );
          ctx.restore();
          ctx.restore();
          continue;
        }
      }
      let abilitySprite: CanvasImageSource | null = null;
      if (effect.visualSourceKey === "player-ability") {
        abilitySprite = getAbilityVfxImage(effect.visualParticleSlot);
      } else if (effect.id.startsWith("nova-")) {
        abilitySprite = getAbilityVfxImage("ink-nova-ring");
      } else if (effect.id.startsWith("esummon-")) {
        abilitySprite = getAbilityVfxImage("verdant-zone");
      } else if (
        effect.id.startsWith("eburst-") ||
        effect.id.startsWith("edburst-") ||
        effect.id.includes("explode") ||
        effect.id.includes("detonate") ||
        effect.id.includes("boom") ||
        effect.id.includes("erupt") ||
        effect.id.includes("mortar")
      ) {
        const lowerColor = effect.color.toLowerCase();
        const isEarthBurst =
          effect.id.includes("erupt") ||
          lowerColor === "#785a2e" ||
          lowerColor === "#a16207" ||
          lowerColor === "#3f6212";
        abilitySprite = getSharedEnemyVfxImage(
          isEarthBurst ? "burrow-erupt-burst" : "explosion-burst",
        );
      }
      if (
        effect.id.startsWith("zone-open-") &&
        (effect.visualParticleSlot === "evo-worldtree" ||
          effect.visualParticleSlot === "evo-spores")
      ) {
        ctx.restore();
        continue;
      }
      if (
        effect.id.startsWith("mycelium-offshoot-") ||
        effect.id.startsWith("mycelium-spread-")
      ) {
        drawMyceliumOffshootBranch(
          ctx,
          sp,
          effect.angle,
          effect.radius,
          ppu,
          progress,
        );
        ctx.restore();
        continue;
      }
      if (effect.visualParticleSlot === "evo-mycelium-court") {
        drawMyceliumCourtBurst(
          ctx,
          abilitySprite,
          sp,
          effect.radius,
          ppu,
          progress,
        );
        ctx.restore();
        continue;
      }
      if (effect.visualParticleSlot === "evo-mycelium-bloom") {
        drawMyceliumBloomBurst(
          ctx,
          abilitySprite,
          sp,
          effect.radius,
          ppu,
          progress,
          effect.origin.x * 1.9 + effect.origin.y * 1.1,
        );
        ctx.restore();
        continue;
      }
      if (effect.visualParticleSlot === "evo-tectonic-line") {
        drawTectonicFaultLine(
          ctx,
          abilitySprite,
          sp,
          effect.angle,
          effect.radius,
          effect.singleSpriteScale ?? 2.35,
          ppu,
          progress,
          effect.durationSeconds,
        );
        ctx.restore();
        continue;
      }
      if (effect.visualParticleSlot === "evo-tectonic-burst") {
        drawTectonicExplosionBurst(
          ctx,
          abilitySprite,
          sp,
          effect.radius,
          ppu,
          progress,
          effect.origin.x * 2.1 + effect.origin.y * 1.3,
        );
        ctx.restore();
        continue;
      }
      if (effect.id.startsWith("boulder-crumble-")) {
        const radiusPx = Math.max(26, effect.radius * ppu);
        const crumbleEase = 1 - (1 - progress) ** 3;
        const fade = Math.max(0, 1 - progress ** 1.3);
        ctx.save();
        // Expanding soft dust puffs drifting outward and upward as the boulder dissolves
        for (let i = 0; i < 8; i += 1) {
          const ang = (i / 8) * Math.PI * 2 + effect.origin.x * 1.3;
          const dist = radiusPx * (0.2 + crumbleEase * 0.72);
          const puffR =
            radiusPx * (0.24 + progress * 0.22) * (0.85 + (i % 3) * 0.12);
          ctx.globalAlpha = fade * 0.56;
          ctx.fillStyle = i % 2 === 0 ? "#d6c5a3" : "#a8987e";
          ctx.beginPath();
          ctx.arc(
            sp.x + Math.cos(ang) * dist,
            sp.y + Math.sin(ang) * dist * 0.58 - progress * radiusPx * 0.34,
            puffR,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
        // Tumbling dark obsidian rubble chips dropping down to ground
        for (let i = 0; i < 9; i += 1) {
          const ang = (i / 9) * Math.PI * 2 + effect.origin.y * 2.1;
          const spread =
            radiusPx * (0.15 + crumbleEase * (0.55 + (i % 3) * 0.16));
          const cx = sp.x + Math.cos(ang) * spread;
          const dropY =
            Math.sin(progress * Math.PI) * radiusPx * (0.28 + (i % 2) * 0.16);
          const cy =
            sp.y + Math.sin(ang) * spread * 0.52 - dropY + progress * 10;
          const chipS = Math.max(
            3.5,
            radiusPx * (0.1 + (i % 3) * 0.03) * (1 - progress * 0.4),
          );
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(ang + progress * (i % 2 === 0 ? 5.2 : -4.8));
          ctx.globalAlpha = fade * 0.92;
          ctx.fillStyle =
            i % 3 === 0 ? "#f59e0b" : i % 2 === 0 ? "#44403c" : "#292524";
          ctx.strokeStyle = "#1c1917";
          ctx.lineWidth = 1.4;
          ctx.fillRect(-chipS * 0.5, -chipS * 0.4, chipS, chipS * 0.8);
          ctx.strokeRect(-chipS * 0.5, -chipS * 0.4, chipS, chipS * 0.8);
          ctx.restore();
        }
        ctx.restore();
        ctx.restore();
        continue;
      }
      if (effect.id.startsWith("phoenix-impact-")) {
        const easeOut = 1 - (1 - progress) ** 3;
        const fade = Math.max(0, 1 - progress);
        const rx = effect.radius * ppu * (0.68 + easeOut * 0.78);
        const ry = rx * 0.74;
        const impactSprite =
          abilitySprite ?? getEvolutionVfxImage("evo-phoenix-impact-burst");
        drawGroundGlow(
          ctx,
          sp.x,
          sp.y,
          rx * 1.32,
          ry * 1.32,
          "249, 115, 22",
          fade * 0.56,
        );
        drawGroundGlow(
          ctx,
          sp.x,
          sp.y,
          rx * 0.9,
          ry * 0.9,
          "254, 240, 138",
          fade * 0.44,
        );
        if (impactSprite) {
          ctx.save();
          ctx.globalAlpha = Math.min(1, fade * 1.45);
          ctx.translate(sp.x, sp.y);
          ctx.rotate(progress * 0.35);
          ctx.drawImage(impactSprite, -rx, -ry, rx * 2, ry * 2);
          ctx.restore();
        }
        ctx.restore();
        continue;
      }
      if (effect.id.startsWith("phoenix-crash-")) {
        const easeOut = 1 - (1 - progress) ** 3;
        const fwdX = Math.cos(effect.angle);
        const fwdY = -Math.sin(effect.angle);
        const blastLen = effect.radius * ppu * (1.1 + easeOut * 0.85);
        const cx = sp.x + fwdX * blastLen * 0.36;
        const cy = sp.y + fwdY * blastLen * 0.36;
        const fade = Math.max(0, 1 - progress);

        drawGroundGlow(
          ctx,
          cx,
          cy,
          effect.radius * ppu * (1.1 + easeOut * 0.65),
          effect.radius * ppu * (0.76 + easeOut * 0.44),
          "249, 115, 22",
          fade * 0.48,
        );

        // Hand-drawn sweeping forward fire-blast wave (replaces geometric gradient cone)
        const waveSprite = getEvolutionVfxImage("evo-phoenix-blast-wave");
        if (waveSprite) {
          const waveW = effect.radius * ppu * (1.95 + easeOut * 1.15);
          const waveH = waveW * (512 / 768);
          ctx.save();
          ctx.globalAlpha = Math.min(1, fade * 1.4);
          ctx.translate(sp.x, sp.y);
          ctx.rotate(-effect.angle);
          ctx.drawImage(waveSprite, -waveW * 0.14, -waveH * 0.5, waveW, waveH);
          ctx.restore();
        }

        // Hand-drawn radial Phoenix feather burst exploding softly at the wave crest
        const burstSprite =
          abilitySprite ?? getEvolutionVfxImage("evo-phoenix");
        if (burstSprite) {
          const burstSize = effect.radius * ppu * (1.15 + easeOut * 0.95);
          ctx.save();
          ctx.globalAlpha = Math.max(0, fade * 1.05);
          ctx.translate(cx, cy);
          ctx.rotate(-effect.angle + progress * 1.1);
          ctx.drawImage(
            burstSprite,
            -burstSize * 0.5,
            -burstSize * 0.5,
            burstSize,
            burstSize,
          );
          ctx.restore();
        }

        ctx.restore();
        continue;
      }
      if (effect.id.startsWith("monolith-crash-")) {
        drawMonolithCrashVfx(
          ctx,
          abilitySprite,
          getEvolutionVfxImage("evo-quake-wave"),
          sp,
          effect.radius,
          ppu,
          progress,
          effect.origin.x * 2.9 + effect.origin.y * 1.3,
        );
        ctx.restore();
        continue;
      }
      if (abilitySprite) {
        const easeOut = 1 - (1 - progress) ** 3;
        if (effect.id.startsWith("sprout-tree-")) {
          const ageSeconds = Math.max(
            0,
            effect.durationSeconds - effect.remainingSeconds,
          );
          const fade = Math.min(1, effect.remainingSeconds / 0.6);
          const patchPulse =
            1 + Math.sin(ageSeconds * 4.5 + effect.origin.x) * 0.04;
          const rx = effect.radius * ppu * patchPulse;
          const ry = rx * 0.68;
          const isWorldtree = effect.visualParticleSlot === "evo-worldtree";
          const worldtreeCanopy = isWorldtree
            ? getEvolutionVfxImage("evo-worldtree-canopy")
            : null;
          if (isWorldtree) {
            ctx.save();
            ctx.globalAlpha = fade * 0.45;
            ctx.drawImage(abilitySprite, sp.x - rx, sp.y - ry, rx * 2, ry * 2);
            ctx.restore();
          } else if (effect.visualParticleSlot === "evo-roots") {
            drawSproutGroundPatch(ctx, sp, rx, ry, fade * 0.85);
          }
          drawGrowingSproutTree(
            ctx,
            worldtreeCanopy ?? abilitySprite,
            sp,
            effect.radius,
            ppu,
            ageSeconds,
            effect.durationSeconds,
            ageSeconds,
            effect.origin.x * 1.7 + effect.origin.y * 0.9,
            isWorldtree ? 4.2 : undefined,
          );
          ctx.restore();
          continue;
        }
        if (effect.visualParticleSlot === "evo-guillotine-blade") {
          drawBriarGuillotineDrop(
            ctx,
            abilitySprite,
            sp,
            effect.radius,
            ppu,
            progress,
            effect.origin.x * 1.9 + effect.origin.y * 1.1,
          );
          ctx.restore();
          continue;
        }
        if (effect.visualParticleSlot === "evo-briar-snare") {
          drawBriarSnareBurst(
            ctx,
            abilitySprite,
            sp,
            effect.radius,
            ppu,
            progress,
            Boolean(effect.contracts),
          );
          ctx.restore();
          continue;
        }
        if (effect.visualParticleSlot === "evo-quake-crater") {
          drawBedrockQuakeSlam(
            ctx,
            abilitySprite,
            getEvolutionVfxImage("evo-quake-wave"),
            sp,
            effect.radius,
            ppu,
            progress,
            effect.origin.x * 2.3 + effect.origin.y * 1.7,
          );
          ctx.restore();
          continue;
        }
        if (effect.visualParticleSlot === "evo-starfall-crater") {
          drawStarfallImpactCrater(
            ctx,
            abilitySprite,
            sp,
            effect.radius,
            ppu,
            progress,
          );
          ctx.restore();
          continue;
        }
        if (effect.visualParticleSlot === "evo-starfall-comet") {
          drawStarfallImpactComet(
            ctx,
            abilitySprite,
            sp,
            effect.radius,
            ppu,
            progress,
          );
          ctx.restore();
          continue;
        }
        if (effect.visualParticleSlot === "evo-crag-burst") {
          const burstPop =
            progress < 0.16
              ? 0.35 + (progress / 0.16) * 0.88
              : 1.23 + (progress - 0.16) * 0.25;
          const drawR = Math.max(48, effect.radius * ppu * burstPop);
          const fade =
            progress < 0.55 ? 1 : Math.max(0, 1 - (progress - 0.55) / 0.45);
          ctx.save();
          if (progress < 0.22) {
            const flashT = progress / 0.22;
            ctx.globalAlpha = (1 - flashT) * 0.72;
            ctx.fillStyle = "#fef3c7";
            ctx.beginPath();
            ctx.arc(sp.x, sp.y, drawR * (0.65 + flashT * 0.45), 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = fade;
          ctx.translate(sp.x, sp.y - drawR * 0.08);
          ctx.rotate(progress * 0.18);
          ctx.drawImage(abilitySprite, -drawR, -drawR, drawR * 2, drawR * 2);
          ctx.restore();
          ctx.restore();
          continue;
        }
        if (effect.visualParticleSlot === "evo-quake-wave") {
          // Visualized by the single massive expanding wave inside `drawBedrockQuakeSlam`
          // so the outer ring reads as one rolling shockwave instead of 8 smaller rings.
          ctx.restore();
          continue;
        }
        if (effect.visualParticleSlot === "evo-obelisk-shatter") {
          const expand = 0.42 + easeOut * 0.72;
          const size = effect.radius * ppu * 1.95 * expand;
          ctx.save();
          ctx.globalAlpha = Math.max(0, 1 - progress * progress);
          ctx.drawImage(
            abilitySprite,
            sp.x - size * 0.5,
            sp.y - size * 0.55,
            size,
            size,
          );
          ctx.restore();
          ctx.restore();
          continue;
        }
        if (UPRIGHT_VFX_SLOTS.has(effect.visualParticleSlot ?? "")) {
          drawRisingAbilitySprite(
            ctx,
            abilitySprite,
            sp,
            effect.radius,
            ppu,
            progress,
            effect.singleSpriteScale,
          );
          ctx.restore();
          continue;
        }
        const spread = effect.contracts
          ? 1.2 - easeOut * 0.9
          : 0.28 + easeOut * 0.88;
        const drawR = effect.radius * ppu * spread;
        const w = drawR * 2;
        const h = w * 0.82;
        ctx.save();
        ctx.translate(sp.x, sp.y);
        ctx.rotate(
          effect.visualParticleSlot === "evo-reap"
            ? easeOut * Math.PI * 1.6
            : progress * 0.32,
        );
        ctx.drawImage(abilitySprite, -w / 2, -h / 2, w, h);
        ctx.restore();
        ctx.restore();
        continue;
      }
      const effectSprite = getBossParticleImage(
        effect.visualSourceKey,
        effect.visualParticleSlot,
      );
      if (effectSprite) {
        const isStaticDecal =
          effect.visualParticleSlot === "slam-impact-crater";
        const drawR =
          effect.radius * ppu * (isStaticDecal ? 1.15 : 0.45 + progress * 0.8);
        const w = drawR * 2;
        const h = w * 0.78;
        ctx.drawImage(effectSprite, sp.x - w / 2, sp.y - h / 2, w, h);
        // Radial dust/leaf shockwave burst on boss leap-slam touchdown
        if (effect.id.startsWith("bleap-")) {
          const puffImg = getBossParticleImage(
            effect.visualSourceKey,
            "moss-leaf-puff",
          );
          if (puffImg) {
            const puffCount = 5;
            const burstR = drawR * (0.35 + progress * 0.78);
            const puffSize = Math.max(24, drawR * (0.48 - progress * 0.16));
            for (let i = 0; i < puffCount; i += 1) {
              const a = (i / puffCount) * Math.PI * 2 + 0.35;
              const px = sp.x + Math.cos(a) * burstR;
              const py = sp.y + Math.sin(a) * burstR * 0.72 - progress * 14;
              ctx.drawImage(
                puffImg,
                px - puffSize / 2,
                py - puffSize / 2,
                puffSize,
                puffSize,
              );
            }
          }
        }
        // Plunge the mossy boulder sprite into the crater during the opening meteor frame
        if (effect.id.startsWith("bmeteor-") && progress < 0.42) {
          const boulderImg = getBossParticleImage(
            effect.visualSourceKey,
            "falling-boulder",
          );
          if (boulderImg) {
            const dropT = progress / 0.42;
            const boulderSize = Math.max(54, effect.radius * ppu * 1.45);
            const offsetX = -(1 - dropT) * boulderSize * 0.75;
            const offsetY = -(1 - dropT) * boulderSize * 1.65;
            ctx.drawImage(
              boulderImg,
              sp.x + offsetX - boulderSize / 2,
              sp.y + offsetY - boulderSize / 2,
              boulderSize,
              boulderSize,
            );
          }
        }
        ctx.restore();
        continue;
      }
      if (effect.contracts) {
        const pullR = effect.radius * ppu * (1 - progress * 0.72);
        ctx.strokeStyle = effect.color;
        ctx.globalAlpha *= 0.45 * (1 - progress * 0.6);
        ctx.lineWidth = 3 * (1 - progress * 0.4);
        ctx.beginPath();
        ctx.ellipse(sp.x, sp.y, pullR, pullR * 0.68, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const currentR = effect.radius * ppu * (0.25 + progress * 0.8);
        ctx.fillStyle = `${effect.color}28`;
        ctx.strokeStyle = effect.color;
        ctx.lineWidth = 6 * (1 - progress * 0.5);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, currentR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

/**
 * Draws active enemy projectiles (thorn darts).
 */
export function drawEnemyProjectiles(
  ctx: CanvasRenderingContext2D,
  projectiles: readonly EnemyProjectile[],
  camera: WorldCamera,
  width: number,
  height: number,
): void {
  const ppu = camera.pixelsPerUnit * camera.zoom;

  for (const proj of projectiles) {
    const sp = worldToScreen(proj.position, camera, width, height);
    if (sp.x < -48 || sp.x > width + 48 || sp.y < -48 || sp.y > height + 48) {
      continue;
    }
    ctx.save();
    const projSprite =
      getBossParticleImage(
        proj.visualSourceKey,
        proj.visualParticleSlot ??
          (proj.spawnWebOnHit ? "bramble-web-projectile" : undefined),
      ) ?? getSharedEnemyVfxImage("thorn-dart-projectile");
    if (projSprite) {
      const size = Math.max(26, proj.radius * ppu * 2.9);
      const screenAngle = Math.atan2(-proj.velocity.y, proj.velocity.x);
      ctx.translate(sp.x, sp.y - 6);
      ctx.rotate(screenAngle);
      ctx.drawImage(projSprite, -size / 2, -size / 2, size, size);
      ctx.restore();
      continue;
    }
    ctx.fillStyle = proj.color;
    ctx.strokeStyle = "#263349";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(
      sp.x,
      sp.y - 6,
      Math.max(5, proj.radius * ppu * 0.7),
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Draws diegetic visual overlays for extended projectile behaviors
 * (`satellite` orbiting mini-orbs, armed `mine` trigger ring, `lingering` DoT
 * zone, `sticky`/`delayed-explosion` fuse ring, and `intercepting` guard arc).
 */
function drawProjectileExtendedOverlays(
  ctx: CanvasRenderingContext2D,
  proj: PlayerProjectile,
  sp: { x: number; y: number },
  centerY: number,
  radiusPx: number,
  ppu: number,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const ext = proj.extendedState;
  if (!ext || ext.behaviors.length === 0) return;

  // 1. Satellite orbiting mini-orbs + subtle orbit track
  const satCfg = ext.behaviors.find((b) => b.kind === "satellite");
  if (satCfg && ext.phase !== "expired") {
    const orbitPx = satCfg.orbitRadius * ppu;
    ctx.save();
    ctx.strokeStyle = "rgba(139, 92, 246, 0.36)";
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(sp.x, centerY, orbitPx, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    const orbPositions = computeSatellitePositions(
      proj.position,
      ext.elapsedSeconds,
      satCfg,
    );
    const orbR = Math.max(
      4.5,
      Math.max(0.22, ext.baseRadius * 0.65) * ppu * 0.72,
    );
    for (const orbPos of orbPositions) {
      const osp = worldToScreen(orbPos, camera, width, height);
      const oy = osp.y - ppu * 0.25;
      ctx.fillStyle = "rgba(167, 139, 250, 0.34)";
      ctx.beginPath();
      ctx.arc(osp.x, oy, orbR * 1.55, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#c4b5fd";
      ctx.strokeStyle = "#263349";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(osp.x, oy, orbR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(
        osp.x - orbR * 0.28,
        oy - orbR * 0.28,
        orbR * 0.34,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    ctx.restore();
  }

  // 2. Armed proximity mine trigger radius
  if (ext.phase === "mine-waiting") {
    const mineCfg = ext.behaviors.find((b) => b.kind === "mine");
    if (mineCfg) {
      const pulse =
        0.55 + 0.45 * Math.sin(timeSeconds * (ext.mineArmed ? 11 : 4));
      const trigPx = mineCfg.triggerRadius * ppu;
      ctx.save();
      ctx.strokeStyle = ext.mineArmed
        ? `rgba(239, 68, 68, ${(0.35 + pulse * 0.45).toFixed(2)})`
        : "rgba(245, 158, 11, 0.45)";
      ctx.lineWidth = ext.mineArmed ? 2 : 1.5;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(sp.x, centerY, trigPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  // 3. Lingering hazard aura at max range
  if (ext.phase === "lingering") {
    const lingerPx = Math.max(0.6, proj.radius * 1.4) * ppu;
    const pulse = 0.9 + 0.1 * Math.sin(timeSeconds * 8);
    ctx.save();
    ctx.fillStyle = "rgba(56, 189, 248, 0.18)";
    ctx.strokeStyle = "rgba(56, 189, 248, 0.7)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sp.x, centerY, lingerPx * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 4. Sticky / delayed-explosion fuse countdown ring
  if (ext.phase === "attached" || ext.explosionTimerSeconds !== null) {
    const expCfg = ext.behaviors.find((b) => b.kind === "delayed-explosion");
    const total = expCfg?.delaySeconds ?? 1.0;
    const rem = ext.explosionTimerSeconds ?? total;
    const frac = Math.max(0.15, Math.min(1, rem / Math.max(0.1, total)));
    ctx.save();
    ctx.strokeStyle = frac < 0.35 ? "#ef4444" : "#facc15";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(sp.x, centerY, radiusPx * (1.2 + frac * 1.1), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 5. Intercepting guard arc
  if (
    ext.phase === "flying" &&
    ext.behaviors.some((b) => b.kind === "intercepting")
  ) {
    ctx.save();
    ctx.strokeStyle = "rgba(56, 189, 248, 0.75)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(
      sp.x,
      centerY,
      radiusPx * 1.45,
      -proj.angle - 0.9,
      -proj.angle + 0.9,
    );
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Draws player-thrown ranged projectiles with motion trails and distinct
 * silhouettes for boomerang, homing, piercing, orbiting, and charged shots.
 * @param ctx - Canvas 2D rendering context
 * @param projectiles - Active live player projectiles
 * @param camera - Active follow camera
 * @param width - Viewport width in CSS pixels
 * @param height - Viewport height in CSS pixels
 * @param timeSeconds - Monotonic animation clock in seconds
 */
export function drawPlayerProjectiles(
  ctx: CanvasRenderingContext2D,
  projectiles: readonly PlayerProjectile[],
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const ppu = camera.pixelsPerUnit * camera.zoom;

  for (const proj of projectiles) {
    const sp = worldToScreen(proj.position, camera, width, height);
    if (
      sp.x < -160 ||
      sp.x > width + 160 ||
      sp.y < -160 ||
      sp.y > height + 160
    ) {
      continue;
    }
    const radiusPx = Math.max(6, proj.radius * ppu * 0.78);
    const centerY = sp.y - ppu * 0.25;

    ctx.save();
    // Tapered motion trail
    if (proj.trail.length > 1) {
      for (let i = 1; i < proj.trail.length; i += 1) {
        const prev = proj.trail[i - 1];
        const curr = proj.trail[i];
        if (!prev || !curr) continue;
        const p1 = worldToScreen(prev, camera, width, height);
        const p2 = worldToScreen(curr, camera, width, height);
        const frac = i / proj.trail.length;
        ctx.strokeStyle = proj.color;
        ctx.globalAlpha = frac * 0.45;
        ctx.lineWidth = Math.max(2, radiusPx * 1.1 * frac);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y - ppu * 0.25);
        ctx.lineTo(p2.x, p2.y - ppu * 0.25);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // Golden charge aura for powered-up throws
    if (proj.chargeRatio > 0.2) {
      ctx.fillStyle = `rgba(250, 204, 21, ${(0.22 + proj.chargeRatio * 0.24).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sp.x, centerY, radiusPx * 1.55, 0, Math.PI * 2);
      ctx.fill();
    }

    drawProjectileExtendedOverlays(
      ctx,
      proj,
      sp,
      centerY,
      radiusPx,
      ppu,
      camera,
      width,
      height,
      timeSeconds,
    );

    if (proj.visualSlot === "evo-phoenix-feather") {
      const featherSprite = getEvolutionVfxImage("evo-phoenix-feather");
      const fadeIn = Math.min(1, proj.elapsedSeconds / 0.14);
      const lifeRemaining = Math.max(
        0,
        proj.maxLifetimeSeconds - proj.elapsedSeconds,
      );
      const fadeOut = lifeRemaining < 0.8 ? lifeRemaining / 0.8 : 1;
      const alpha = fadeIn * fadeOut;
      const pulse = 1 + Math.sin(timeSeconds * 11 + proj.angle * 1.7) * 0.06;
      const isWispBorn = proj.radius >= 0.73;
      const drawW = Math.max(60, proj.radius * ppu * 2.55) * pulse;
      const drawH = drawW * 0.56;

      ctx.save();
      ctx.globalAlpha = alpha;

      // Fiery ribbon wake trailing behind soaring/orbiting feathers
      if (proj.trail.length > 1) {
        for (let i = 1; i < proj.trail.length; i += 1) {
          const prev = proj.trail[i - 1];
          const curr = proj.trail[i];
          if (!prev || !curr) continue;
          const p1 = worldToScreen(prev, camera, width, height);
          const p2 = worldToScreen(curr, camera, width, height);
          const frac = i / proj.trail.length;
          let trailColor = frac > 0.6 ? "#fde047" : "#f97316";
          if (isWispBorn && i % 2 === 0) trailColor = "#bae6fd";
          ctx.strokeStyle = trailColor;
          ctx.globalAlpha = fadeIn * fadeOut * frac * 0.56;
          ctx.lineWidth = Math.max(3, drawH * 0.34 * frac);
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y - ppu * 0.34);
          ctx.lineTo(p2.x, p2.y - ppu * 0.34);
          ctx.stroke();
        }
      }

      // Warm golden-orange halo (with bright luminous rim for Wisp-born healing feathers)
      const haloR = drawW * 0.52;
      const haloGrad = ctx.createRadialGradient(
        sp.x,
        centerY,
        0,
        sp.x,
        centerY,
        haloR,
      );
      haloGrad.addColorStop(
        0,
        isWispBorn ? "rgba(254, 249, 195, 0.52)" : "rgba(251, 146, 60, 0.4)",
      );
      haloGrad.addColorStop(
        0.55,
        isWispBorn ? "rgba(186, 230, 253, 0.24)" : "rgba(234, 88, 12, 0.18)",
      );
      haloGrad.addColorStop(1, "rgba(234, 88, 12, 0)");
      ctx.globalAlpha = alpha;
      ctx.fillStyle = haloGrad;
      ctx.beginPath();
      ctx.arc(sp.x, centerY, haloR, 0, Math.PI * 2);
      ctx.fill();

      const travelAngle =
        Math.hypot(proj.velocity.x, proj.velocity.y) > 0.05
          ? Math.atan2(-proj.velocity.y, proj.velocity.x)
          : -proj.angle;
      ctx.translate(sp.x, centerY);
      ctx.rotate(travelAngle);
      if (featherSprite) {
        ctx.drawImage(featherSprite, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
      } else {
        ctx.fillStyle = "#ea580c";
        ctx.strokeStyle = "#263349";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.ellipse(0, 0, drawW * 0.46, drawH * 0.34, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#fde047";
        ctx.beginPath();
        ctx.ellipse(
          drawW * 0.06,
          0,
          drawW * 0.28,
          drawH * 0.16,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      ctx.restore();
      continue;
    }
    if (
      proj.visualSlot === "evo-solstice-day-petal" ||
      proj.visualSlot === "evo-solstice-night-petal"
    ) {
      const isDay = proj.visualSlot === "evo-solstice-day-petal";
      const isAttached = proj.extendedState?.phase === "attached";
      const delayCfg = proj.extendedBehaviors?.find(
        (b) => b.kind === "delayed-explosion",
      );
      const stickyCfg = proj.extendedBehaviors?.find(
        (b) => b.kind === "sticky",
      );
      const fuseTotal = Math.max(
        0.01,
        delayCfg?.delaySeconds ?? stickyCfg?.attachDurationSeconds ?? 0.55,
      );
      const fuseFrac = isAttached
        ? Math.max(
            0,
            Math.min(
              1,
              (proj.extendedState?.explosionTimerSeconds ?? 0) / fuseTotal,
            ),
          )
        : 1;
      const blastRadius = delayCfg?.radius ?? 2.4;
      const glowColor = isDay
        ? isAttached
          ? "rgba(251, 191, 36, 0.62)"
          : "rgba(251, 191, 36, 0.38)"
        : isAttached
          ? "rgba(45, 212, 191, 0.58)"
          : "rgba(45, 212, 191, 0.34)";
      const coreColor = isDay ? "#fef08a" : "#99f6e4";
      const rimColor = isDay ? "#d97706" : "#0f766e";
      const fadeIn = Math.min(1, proj.elapsedSeconds / 0.12);
      const lifeRemaining = Math.max(
        0,
        proj.maxLifetimeSeconds - proj.elapsedSeconds,
      );
      const fadeOut =
        !isAttached && lifeRemaining < 0.8 ? lifeRemaining / 0.8 : 1;
      const alpha = fadeIn * fadeOut;
      const pulse = isAttached
        ? 1.05 + Math.sin(timeSeconds * 34) * 0.2 + (1 - fuseFrac) * 0.32
        : 1 + Math.sin(timeSeconds * 11 + proj.angle * 2) * 0.08;
      const size = Math.max(28, proj.radius * ppu * 2.05) * pulse;
      const evoSprite = getEvolutionVfxImage(proj.visualSlot);

      ctx.save();
      ctx.globalAlpha = alpha;

      // Sticky fuse warning ring tightening on the latched enemy before booming
      if (isAttached) {
        const blastRx = blastRadius * ppu * (0.35 + (1 - fuseFrac) * 0.28);
        const blastRy = blastRx * 0.52;
        ctx.save();
        ctx.strokeStyle = isDay ? "#f59e0b" : "#14b8a6";
        ctx.lineWidth = 2.6;
        ctx.globalAlpha = alpha * (0.45 + (1 - fuseFrac) * 0.5);
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.ellipse(
          sp.x,
          sp.y + ppu * 0.04,
          blastRx,
          blastRy,
          0,
          0,
          Math.PI * 2,
        );
        ctx.stroke();
        ctx.restore();
      }

      // Soft glowing aura halo beneath each spinning/stuck petal
      ctx.fillStyle = glowColor;
      ctx.beginPath();
      ctx.arc(sp.x, centerY, size * 0.58, 0, Math.PI * 2);
      ctx.fill();

      // Streak trail when flying toward targets
      if (!isAttached && proj.trail.length > 1) {
        for (let i = 1; i < proj.trail.length; i += 1) {
          const prev = proj.trail[i - 1];
          const curr = proj.trail[i];
          if (!prev || !curr) continue;
          const p1 = worldToScreen(prev, camera, width, height);
          const p2 = worldToScreen(curr, camera, width, height);
          const frac = i / proj.trail.length;
          ctx.strokeStyle = isDay ? "#fbbf24" : "#2dd4bf";
          ctx.globalAlpha = fadeIn * frac * 0.52;
          ctx.lineWidth = Math.max(2.5, size * 0.26 * frac);
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y - ppu * 0.34);
          ctx.lineTo(p2.x, p2.y - ppu * 0.34);
          ctx.stroke();
        }
      }

      const travelAngle = isAttached
        ? timeSeconds * 14
        : Math.atan2(-proj.velocity.y, proj.velocity.x);
      ctx.globalAlpha = alpha;
      ctx.translate(sp.x, centerY);
      ctx.rotate(travelAngle);
      if (evoSprite) {
        ctx.drawImage(evoSprite, -size / 2, -size / 2, size, size);
      } else {
        ctx.fillStyle = rimColor;
        ctx.strokeStyle = "#263349";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 0, size * 0.46, size * 0.24, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = coreColor;
        ctx.beginPath();
        ctx.ellipse(
          size * 0.06,
          0,
          size * 0.26,
          size * 0.11,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      ctx.restore();
      continue;
    }

    if (proj.visualSlot === "evo-pyre-cannonball") {
      const evoSprite = getEvolutionVfxImage("evo-pyre-cannonball");
      const size = Math.max(38, proj.radius * ppu * 2.45);
      const speedLen = Math.hypot(proj.velocity.x, proj.velocity.y) || 1;
      const tailX = (-proj.velocity.x / speedLen) * 1;
      const tailY = (proj.velocity.y / speedLen) * 1;

      // Blazing comet trail behind the cannonball
      for (let i = 4; i >= 1; i -= 1) {
        const dist = size * (0.28 + i * 0.24);
        const r = Math.max(4, size * (0.42 - i * 0.065));
        ctx.save();
        ctx.globalAlpha = 0.56 - i * 0.1;
        ctx.fillStyle =
          i === 1
            ? "#fef08a"
            : i === 2
              ? "#fb923c"
              : i === 3
                ? "#f97316"
                : "#dc2626";
        ctx.beginPath();
        ctx.arc(sp.x + tailX * dist, sp.y + tailY * dist, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Hot radial glow aura
      const auraGrad = ctx.createRadialGradient(
        sp.x,
        sp.y,
        size * 0.14,
        sp.x,
        sp.y,
        size * 0.72,
      );
      auraGrad.addColorStop(0, "rgba(254, 240, 138, 0.55)");
      auraGrad.addColorStop(0.55, "rgba(249, 115, 22, 0.3)");
      auraGrad.addColorStop(1, "rgba(220, 38, 38, 0)");
      ctx.save();
      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, size * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Rotating swirling fire cannonball sprite
      const dirSign = proj.velocity.x >= 0 ? 1 : -1;
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(proj.elapsedSeconds * 7.5 * dirSign + proj.angle);
      if (evoSprite) {
        ctx.drawImage(evoSprite, -size / 2, -size / 2, size, size);
      } else {
        ctx.fillStyle = "#f97316";
        ctx.strokeStyle = "#451a03";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, size * 0.42, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
      ctx.restore();
      continue;
    }

    if (proj.visualSlot && isEvolutionVfxSlot(proj.visualSlot)) {
      const evoSprite = getEvolutionVfxImage(proj.visualSlot);
      if (evoSprite) {
        const size = Math.max(36, proj.radius * ppu * 2.35);
        const eruptDur = proj.eruptDurationSeconds ?? 0;
        if (eruptDur > 0 && proj.elapsedSeconds < eruptDur) {
          // Ground pop-out emergence: cracked molten ring + clipped rising boulder overshoot!
          const t = Math.min(1, proj.elapsedSeconds / eruptDur);
          const easeOut = 1 - (1 - t) ** 3;
          const popScale =
            t < 0.72
              ? 0.35 + (t / 0.72) * 0.85
              : 1.2 - ((t - 0.72) / 0.28) * 0.2;
          const ringRx = size * (0.42 + easeOut * 0.26);
          const ringRy = ringRx * 0.56;
          ctx.save();
          // Ground fissure glow ring
          ctx.globalAlpha = 0.85;
          ctx.fillStyle = "rgba(41, 37, 36, 0.72)";
          ctx.beginPath();
          ctx.ellipse(sp.x, sp.y, ringRx, ringRy, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "#f59e0b";
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.ellipse(
            sp.x,
            sp.y,
            ringRx * 0.88,
            ringRy * 0.88,
            0,
            0,
            Math.PI * 2,
          );
          ctx.stroke();

          // Clip above ground lip so the huge boulder visibly bursts UP out of the earth
          ctx.beginPath();
          ctx.rect(sp.x - size, sp.y - size * 1.45, size * 2, size * 1.48);
          ctx.clip();
          const drawSize = size * popScale;
          const riseY =
            sp.y + (1 - easeOut) * drawSize * 0.72 - drawSize * 0.34;
          ctx.drawImage(
            evoSprite,
            sp.x - drawSize / 2,
            riseY - drawSize / 2,
            drawSize,
            drawSize,
          );
          ctx.restore();

          // Flying dirt & ember chips popping around the crack rim
          ctx.save();
          for (let i = 0; i < 6; i += 1) {
            const ang = (i / 6) * Math.PI * 2 + proj.angle * 0.7;
            const spread = ringRx * (0.65 + easeOut * 0.55);
            const chipY = sp.y - Math.sin(t * Math.PI) * size * 0.48;
            ctx.fillStyle = i % 2 === 0 ? "#44403c" : "#fbbf24";
            ctx.globalAlpha = 1 - t * 0.55;
            ctx.beginPath();
            ctx.arc(
              sp.x + Math.cos(ang) * spread,
              chipY + Math.sin(ang) * ringRy * 0.5,
              Math.max(2.5, size * 0.055 * (1 - t * 0.3)),
              0,
              Math.PI * 2,
            );
            ctx.fill();
          }
          ctx.restore();
          ctx.restore();
          continue;
        }

        // Parked Seed/barrier boulder: rests solidly on a glowing amber crack ring,
        // then trembles, cracks, sheds rubble, sinks, and fades out over its final 0.85s!
        if (proj.isStationaryBoulder) {
          const remaining = Math.max(
            0,
            proj.maxLifetimeSeconds - proj.elapsedSeconds,
          );
          const crumbleWindow = 0.85;
          const crumbleT =
            remaining < crumbleWindow ? 1 - remaining / crumbleWindow : 0;
          const fadeAlpha = 1 - crumbleT ** 1.6;
          const shakeX =
            crumbleT > 0
              ? Math.sin(crumbleT * 78 + proj.angle) * (2 + crumbleT * 3.8)
              : 0;
          const scaleX = 1 + crumbleT * 0.14;
          const scaleY = 1 - crumbleT * 0.44;

          ctx.save();
          ctx.globalAlpha = 0.65 * fadeAlpha;
          ctx.fillStyle = "rgba(41, 37, 36, 0.62)";
          ctx.beginPath();
          ctx.ellipse(
            sp.x,
            sp.y + ppu * 0.08,
            size * 0.46 * scaleX,
            size * 0.24,
            0,
            0,
            Math.PI * 2,
          );
          ctx.fill();
          const totalDuration = Math.max(0.01, proj.restAsBarrierSeconds ?? 10);
          const countdownFrac = Math.min(
            1,
            Math.max(0, remaining / totalDuration),
          );
          const ringCenterY = sp.y + ppu * 0.08;
          const ringRx = size * 0.56 * scaleX;
          const ringRy = size * 0.3;
          // Bold dark-backed dotted track so the ring pops clearly over grass and stone
          ctx.setLineDash([7, 8]);
          ctx.lineCap = "round";
          ctx.strokeStyle = "rgba(28, 25, 23, 0.72)";
          ctx.lineWidth = 6.2;
          ctx.globalAlpha = 0.72 * fadeAlpha;
          ctx.beginPath();
          ctx.ellipse(sp.x, ringCenterY, ringRx, ringRy, 0, 0, Math.PI * 2);
          ctx.stroke();

          // Bright thick dotted countdown arc sweeping clockwise (amber -> orange-red when nearly gone)
          if (countdownFrac > 0.01) {
            const startAngle = -Math.PI / 2;
            const endAngle = startAngle + Math.PI * 2 * countdownFrac;
            const arcColor =
              countdownFrac < 0.2
                ? "#ef4444"
                : countdownFrac < 0.35
                  ? "#fb923c"
                  : "#fbbf24";
            // Dark halo beneath active dashes for high contrast
            ctx.strokeStyle = "rgba(28, 25, 23, 0.85)";
            ctx.lineWidth = 8.4;
            ctx.globalAlpha = 0.85 * fadeAlpha;
            ctx.beginPath();
            ctx.ellipse(
              sp.x,
              ringCenterY,
              ringRx,
              ringRy,
              0,
              startAngle,
              endAngle,
            );
            ctx.stroke();

            ctx.strokeStyle = arcColor;
            ctx.lineWidth = 5.4;
            ctx.globalAlpha = 0.96 * fadeAlpha;
            ctx.beginPath();
            ctx.ellipse(
              sp.x,
              ringCenterY,
              ringRx,
              ringRy,
              0,
              startAngle,
              endAngle,
            );
            ctx.stroke();

            // Glowing pip at the leading edge of the countdown sweep
            ctx.setLineDash([]);
            ctx.fillStyle = "#fef9c3";
            ctx.strokeStyle = "#1c1917";
            ctx.lineWidth = 1.8;
            ctx.globalAlpha = fadeAlpha;
            ctx.beginPath();
            ctx.arc(
              sp.x + Math.cos(endAngle) * ringRx,
              ringCenterY + Math.sin(endAngle) * ringRy,
              5.2,
              0,
              Math.PI * 2,
            );
            ctx.fill();
            ctx.stroke();
          }
          ctx.setLineDash([]);
          ctx.restore();

          // Crumbling boulder body (shakes, squashes downward, and fades away)
          ctx.save();
          ctx.globalAlpha = fadeAlpha;
          ctx.translate(sp.x + shakeX, sp.y + ppu * 0.08);
          ctx.scale(scaleX, scaleY);
          ctx.drawImage(evoSprite, -size / 2, -size * 0.8, size, size);
          ctx.restore();

          // Shedding rock chips and dust puffs during the crumble telegraph
          if (crumbleT > 0) {
            ctx.save();
            for (let i = 0; i < 6; i += 1) {
              const ang = (i / 6) * Math.PI * 2 + proj.angle * 0.9;
              const spread = size * (0.28 + crumbleT * 0.34);
              const chipX = sp.x + Math.cos(ang) * spread;
              const chipY =
                sp.y -
                size * (0.48 - (i % 3) * 0.14) +
                crumbleT * crumbleT * size * 0.56;
              ctx.globalAlpha = fadeAlpha * 0.88;
              ctx.fillStyle = i % 2 === 0 ? "#44403c" : "#d6c5a3";
              ctx.beginPath();
              ctx.arc(
                chipX,
                chipY,
                Math.max(2.5, size * 0.055 * (1 - crumbleT * 0.35)),
                0,
                Math.PI * 2,
              );
              ctx.fill();
            }
            ctx.restore();
          }
          ctx.restore();
          continue;
        }

        // Tumbling flight phase: huge boulder rolling smoothly with speed-matched spin!
        const flightTime = Math.max(0, proj.elapsedSeconds - eruptDur);
        const dirSign = proj.velocity.x >= 0 ? 1 : -1;
        const spinAngle =
          proj.boulderSpinAngle ?? flightTime * 8.5 * dirSign + proj.angle;
        ctx.save();
        ctx.globalAlpha = 0.34;
        ctx.fillStyle = "#1c1917";
        ctx.beginPath();
        ctx.ellipse(
          sp.x,
          sp.y + ppu * 0.08,
          size * 0.44,
          size * 0.22,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        ctx.restore();

        // Dust / amber sparks trailing the rolling boulder
        ctx.save();
        ctx.globalAlpha = 0.52;
        ctx.fillStyle = "#d6c5a3";
        for (let i = 1; i <= 3; i += 1) {
          const lag = i * 0.04;
          const dx = -proj.velocity.x * lag * ppu * 0.55;
          const dy = proj.velocity.y * lag * ppu * 0.55;
          ctx.beginPath();
          ctx.arc(
            sp.x + dx,
            centerY + dy + size * 0.14,
            Math.max(3, size * (0.2 - i * 0.045)),
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
        ctx.restore();

        ctx.translate(sp.x, centerY - size * 0.1);
        ctx.rotate(spinAngle);
        ctx.drawImage(evoSprite, -size / 2, -size / 2, size, size);
        ctx.restore();
        continue;
      }
    }

    if (
      drawVisualSetSlot(ctx, proj.visualSet, "flight", {
        defaultSlot: "idle",
        elapsedMs: proj.elapsedSeconds * 1000,
        facingDirX: 1,
        ppu,
        rotationRad: -proj.angle,
        scaleWorldUnits: Math.max(0.4, proj.radius * 1.9),
        screenX: sp.x,
        screenY: centerY,
        timeSeconds,
      })
    ) {
      ctx.restore();
      continue;
    }

    ctx.translate(sp.x, centerY);
    const rangedWeapon = proj.weaponKind ?? "arcane-bolt";
    const isFrostShard =
      rangedWeapon === "arcane-bolt" &&
      ((proj.statusEffects?.some((st) => st.kind === "chill") ?? false) ||
        proj.color.toLowerCase() === "#38bdf8" ||
        proj.color.toLowerCase() === "#0284c7");
    const frostShardImg = isFrostShard
      ? getAbilityVfxImage("frost-shard")
      : null;
    if (frostShardImg) {
      ctx.rotate(-proj.angle);
      const w = Math.max(44, radiusPx * 4.2);
      const h = w * (174 / 512);
      ctx.drawImage(frostShardImg, 0, 169, 512, 174, -w * 0.56, -h * 0.5, w, h);
      ctx.restore();
      continue;
    }
    const isSpinningProj =
      rangedWeapon === "chakram" ||
      rangedWeapon === "throwing-cards" ||
      rangedWeapon === "torches";
    const customProj = isSpinningProj
      ? (getWeaponVisualImage(rangedWeapon, "icon") ??
        getWeaponVisualImage(rangedWeapon, "effect"))
      : getWeaponVisualImage(rangedWeapon, "effect");
    if (customProj) {
      if (isSpinningProj) {
        ctx.rotate(timeSeconds * 16);
        const size = Math.max(26, radiusPx * 2.8);
        ctx.drawImage(
          customProj as CanvasImageSource,
          -size / 2,
          -size / 2,
          size,
          size,
        );
      } else {
        ctx.rotate(-proj.angle);
        const w = Math.max(38, radiusPx * 3.8);
        const h = w * 0.5;
        ctx.drawImage(
          customProj as CanvasImageSource,
          -w * 0.52,
          -h * 0.5,
          w,
          h,
        );
      }
      ctx.restore();
      continue;
    }

    if (rangedWeapon === "chakram") {
      ctx.rotate(timeSeconds * 18);
      ctx.fillStyle = proj.color;
      ctx.strokeStyle = "#263349";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx * 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fffaf0";
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx * 0.48, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i += 1) {
        const a = (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(
          Math.cos(a) * radiusPx * 0.85,
          Math.sin(a) * radiusPx * 0.85,
        );
        ctx.lineTo(
          Math.cos(a + 0.3) * radiusPx * 1.45,
          Math.sin(a + 0.3) * radiusPx * 1.45,
        );
        ctx.stroke();
      }
    } else if (rangedWeapon === "bow") {
      const screenAngle = -proj.angle;
      ctx.rotate(screenAngle);
      // Wooden arrow shaft
      ctx.strokeStyle = "#78350f";
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-radiusPx * 1.5, 0);
      ctx.lineTo(radiusPx * 1.2, 0);
      ctx.stroke();
      // Broadhead tip
      ctx.fillStyle = proj.color;
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(radiusPx * 1.9, 0);
      ctx.lineTo(radiusPx * 0.65, -radiusPx * 0.62);
      ctx.lineTo(radiusPx * 0.9, 0);
      ctx.lineTo(radiusPx * 0.65, radiusPx * 0.62);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Feathered fletching
      ctx.strokeStyle = "#fffaf0";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-radiusPx * 1.15, 0);
      ctx.lineTo(-radiusPx * 1.65, -radiusPx * 0.55);
      ctx.moveTo(-radiusPx * 1.15, 0);
      ctx.lineTo(-radiusPx * 1.65, radiusPx * 0.55);
      ctx.stroke();
    } else if (
      rangedWeapon === "crossbow" ||
      rangedWeapon === "repeater-crossbow"
    ) {
      const screenAngle = -proj.angle;
      ctx.rotate(screenAngle);
      const isHeavy = rangedWeapon === "crossbow";
      // Thick steel quarrel shaft
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = isHeavy ? 5.2 : 3.8;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-radiusPx * 1.25, 0);
      ctx.lineTo(radiusPx * 1.1, 0);
      ctx.stroke();
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = isHeavy ? 2.4 : 1.8;
      ctx.stroke();
      // Heavy iron quarrel head
      ctx.fillStyle = proj.color;
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(radiusPx * 1.75, 0);
      ctx.lineTo(radiusPx * 0.5, -radiusPx * 0.72);
      ctx.lineTo(radiusPx * 0.5, radiusPx * 0.72);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (rangedWeapon === "throwing-cards") {
      ctx.rotate(timeSeconds * 15);
      const w = radiusPx * 1.55;
      const h = radiusPx * 1.1;
      ctx.fillStyle = "#fffaf0";
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = proj.color;
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.3);
      ctx.lineTo(w * 0.22, 0);
      ctx.lineTo(0, h * 0.3);
      ctx.lineTo(-w * 0.22, 0);
      ctx.closePath();
      ctx.fill();
    } else if (rangedWeapon === "skull-cannon") {
      const screenAngle = -proj.angle;
      ctx.rotate(screenAngle);
      ctx.fillStyle = "#fffaf0";
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx * 1.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Glowing ember eye sockets
      ctx.fillStyle = proj.color;
      ctx.beginPath();
      ctx.arc(
        radiusPx * 0.3,
        -radiusPx * 0.28,
        radiusPx * 0.24,
        0,
        Math.PI * 2,
      );
      ctx.arc(radiusPx * 0.3, radiusPx * 0.28, radiusPx * 0.24, 0, Math.PI * 2);
      ctx.fill();
    } else if (rangedWeapon === "torches") {
      const screenAngle = -proj.angle;
      ctx.rotate(screenAngle);
      ctx.fillStyle = proj.color;
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(radiusPx * 1.35, 0);
      ctx.quadraticCurveTo(0, -radiusPx * 1.05, -radiusPx * 1.15, 0);
      ctx.quadraticCurveTo(0, radiusPx * 1.05, radiusPx * 1.35, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fef08a";
      ctx.beginPath();
      ctx.arc(radiusPx * 0.15, 0, radiusPx * 0.42, 0, Math.PI * 2);
      ctx.fill();
    } else if (rangedWeapon === "pistol" || rangedWeapon === "machine-gun") {
      const screenAngle = -proj.angle;
      ctx.rotate(screenAngle);
      const isAuto = rangedWeapon === "machine-gun";
      // Bright tracer streak behind the bullet
      ctx.strokeStyle = isAuto
        ? "rgba(251, 191, 36, 0.75)"
        : "rgba(254, 240, 138, 0.72)";
      ctx.lineWidth = isAuto ? 2.4 : 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-radiusPx * (isAuto ? 2.3 : 1.9), 0);
      ctx.lineTo(-radiusPx * 0.4, 0);
      ctx.stroke();
      // Sleek brass bullet casing + pointed nose
      ctx.fillStyle = proj.color;
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(radiusPx * 1.45, 0);
      ctx.quadraticCurveTo(
        radiusPx * 0.6,
        -radiusPx * 0.65,
        -radiusPx * 0.8,
        -radiusPx * 0.52,
      );
      ctx.lineTo(-radiusPx * 0.8, radiusPx * 0.52);
      ctx.quadraticCurveTo(radiusPx * 0.6, radiusPx * 0.65, radiusPx * 1.45, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fef9c3";
      ctx.beginPath();
      ctx.arc(radiusPx * 0.35, 0, radiusPx * 0.25, 0, Math.PI * 2);
      ctx.fill();
    } else if (rangedWeapon === "sniper-rifle") {
      const screenAngle = -proj.angle;
      ctx.rotate(screenAngle);
      // Long high-velocity vapor trail
      ctx.strokeStyle = "rgba(186, 230, 253, 0.85)";
      ctx.lineWidth = 2.6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-radiusPx * 3.4, 0);
      ctx.lineTo(radiusPx * 0.4, 0);
      ctx.stroke();
      // Needle-sharp armor-piercing round
      ctx.fillStyle = proj.color;
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(radiusPx * 2.25, 0);
      ctx.lineTo(radiusPx * 0.35, -radiusPx * 0.48);
      ctx.lineTo(-radiusPx * 1.25, -radiusPx * 0.32);
      ctx.lineTo(-radiusPx * 1.25, radiusPx * 0.32);
      ctx.lineTo(radiusPx * 0.35, radiusPx * 0.48);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#f0f9ff";
      ctx.beginPath();
      ctx.moveTo(radiusPx * 1.5, 0);
      ctx.lineTo(radiusPx * 0.2, -radiusPx * 0.2);
      ctx.lineTo(-radiusPx * 0.6, 0);
      ctx.lineTo(radiusPx * 0.2, radiusPx * 0.2);
      ctx.closePath();
      ctx.fill();
    } else if (rangedWeapon === "shotgun") {
      const screenAngle = -proj.angle;
      ctx.rotate(screenAngle);
      // Short smoky-orange buckshot flare
      ctx.strokeStyle = "rgba(251, 146, 60, 0.72)";
      ctx.lineWidth = 2.4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-radiusPx * 1.5, 0);
      ctx.lineTo(0, 0);
      ctx.stroke();
      // Heavy iron-and-ember pellet
      ctx.fillStyle = "#334155";
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx * 0.92, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = proj.color;
      ctx.beginPath();
      ctx.arc(radiusPx * 0.22, 0, radiusPx * 0.45, 0, Math.PI * 2);
      ctx.fill();
    } else if (rangedWeapon === "hand-cannon") {
      const screenAngle = -proj.angle;
      ctx.rotate(screenAngle);
      // Blazing ember wake
      ctx.strokeStyle = "rgba(249, 115, 22, 0.8)";
      ctx.lineWidth = 4.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-radiusPx * 2.1, 0);
      ctx.lineTo(-radiusPx * 0.3, 0);
      ctx.stroke();
      // Heavy-caliber incandescent slug
      ctx.fillStyle = proj.color;
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 2.3;
      ctx.beginPath();
      ctx.moveTo(radiusPx * 1.6, 0);
      ctx.quadraticCurveTo(
        radiusPx * 0.7,
        -radiusPx * 0.85,
        -radiusPx * 0.95,
        -radiusPx * 0.72,
      );
      ctx.lineTo(-radiusPx * 0.95, radiusPx * 0.72);
      ctx.quadraticCurveTo(radiusPx * 0.7, radiusPx * 0.85, radiusPx * 1.6, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fef08a";
      ctx.beginPath();
      ctx.arc(radiusPx * 0.3, 0, radiusPx * 0.38, 0, Math.PI * 2);
      ctx.fill();
    } else if (rangedWeapon === "grenade-launcher") {
      ctx.rotate(timeSeconds * 10);
      const w = radiusPx * 1.7;
      const h = radiusPx * 1.25;
      // Ribbed dark-iron explosive canister
      ctx.fillStyle = "#334155";
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 4);
      ctx.fill();
      ctx.stroke();
      // Glowing fuse band
      ctx.fillStyle = proj.color;
      ctx.fillRect(-w * 0.14, -h * 0.44, w * 0.28, h * 0.88);
      ctx.fillStyle = "#fef08a";
      ctx.beginPath();
      ctx.arc(w * 0.32, 0, radiusPx * 0.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (proj.boomerang) {
      ctx.rotate(timeSeconds * 16);
      ctx.fillStyle = proj.color;
      ctx.strokeStyle = "#263349";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx * 1.1, -Math.PI * 0.72, Math.PI * 0.72);
      ctx.quadraticCurveTo(
        0,
        0,
        Math.cos(-Math.PI * 0.72) * radiusPx * 1.1,
        Math.sin(-Math.PI * 0.72) * radiusPx * 1.1,
      );
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (proj.phase === "orbit") {
      ctx.rotate(timeSeconds * 4.5);
      ctx.fillStyle = proj.color;
      ctx.strokeStyle = "#263349";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -radiusPx * 1.25);
      ctx.lineTo(radiusPx * 0.9, 0);
      ctx.lineTo(0, radiusPx * 1.25);
      ctx.lineTo(-radiusPx * 0.9, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      const screenAngle = -proj.angle;
      ctx.rotate(screenAngle);
      ctx.fillStyle = proj.color;
      ctx.strokeStyle = "#263349";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      if (proj.pierceRemaining > 0 || proj.homing) {
        // Pointed bolt / dart silhouette for piercing & homing shots
        ctx.moveTo(radiusPx * 1.4, 0);
        ctx.lineTo(-radiusPx * 0.8, -radiusPx * 0.8);
        ctx.lineTo(-radiusPx * 0.35, 0);
        ctx.lineTo(-radiusPx * 0.8, radiusPx * 0.8);
        ctx.closePath();
      } else {
        ctx.arc(0, 0, radiusPx, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#fffaf0";
      ctx.beginPath();
      ctx.arc(
        radiusPx * 0.25,
        -radiusPx * 0.15,
        Math.max(2, radiusPx * 0.32),
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    ctx.restore();
  }
}

/**
 * Draws a diegetic hold-to-charge ring around the character and directional
 * aim chevron for both close-up melee and ranged charge-ups.
 * @param ctx - Canvas 2D rendering context
 * @param playerPos - Current player world position
 * @param chargeRatio - Normalized charge progress in `[0, 1]`
 * @param mode - `"melee"` (amber/gold) or `"ranged"` (blue/gold)
 * @param aimDir - Current aim vector
 * @param camera - Active follow camera
 * @param width - Viewport width in CSS pixels
 * @param height - Viewport height in CSS pixels
 */
export function drawChargeIndicator(
  ctx: CanvasRenderingContext2D,
  playerPos: GridPoint,
  chargeRatio: number,
  mode: "melee" | "ranged",
  aimDir: GridPoint,
  camera: WorldCamera,
  width: number,
  height: number,
): void {
  if (chargeRatio <= 0.02) return;
  const sp = worldToScreen(playerPos, camera, width, height);
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const isFull = chargeRatio >= 0.99;
  const accent = isFull ? "#facc15" : mode === "melee" ? "#f97316" : "#38bdf8";
  const ringR = ppu * (0.58 + chargeRatio * 0.14);

  ctx.save();
  ctx.strokeStyle = "rgba(38, 51, 73, 0.32)";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(sp.x, sp.y + 4, ringR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = accent;
  ctx.lineWidth = isFull ? 5.5 : 4.2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(
    sp.x,
    sp.y + 4,
    ringR,
    -Math.PI / 2,
    -Math.PI / 2 + Math.PI * 2 * Math.min(1, chargeRatio),
  );
  ctx.stroke();

  // Directional aim chevron showing release vector
  const screenAngle = -Math.atan2(aimDir.y, aimDir.x);
  const tipDist = ringR + 12 + chargeRatio * 8;
  ctx.translate(sp.x, sp.y + 4);
  ctx.rotate(screenAngle);
  ctx.fillStyle = accent;
  ctx.strokeStyle = "#263349";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(tipDist + 8, 0);
  ctx.lineTo(tipDist - 4, -6);
  ctx.lineTo(tipDist - 1, 0);
  ctx.lineTo(tipDist - 4, 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws floating damage, XP, and pickup numbers in world space with a crisp
 * pop-in bounce so outgoing and incoming damage read immediately.
 * Starts small, pops larger, and fades out quickly for crisp readability.
 */
export function drawFloatingTexts(
  ctx: CanvasRenderingContext2D,
  texts: readonly FloatingText[],
  camera: WorldCamera,
  width: number,
  height: number,
): void {
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (const entry of texts) {
    const sp = worldToScreen(entry.point, camera, width, height);
    if (sp.x < -140 || sp.x > width + 140 || sp.y < -80 || sp.y > height + 80) {
      continue;
    }
    const duration = Math.max(0.01, entry.durationSeconds);
    const elapsed = Math.max(0, duration - entry.remainingSeconds);
    const progress = Math.min(1, elapsed / duration);
    const isNumber = /^[+-]?\d/.test(entry.text.trim());

    let baseFontPx = isNumber ? 34 : 24;
    if (entry.emphasis === "heavy") baseFontPx = isNumber ? 42 : 30;
    if (entry.emphasis === "player-hurt") baseFontPx = isNumber ? 44 : 32;

    let peakScale = 1.28;
    if (entry.emphasis === "heavy") peakScale = 1.42;
    if (entry.emphasis === "player-hurt") peakScale = 1.45;

    // Ease quickly from small (0.45) to large (peakScale), then drift slightly bigger as it fades.
    const growPhase = Math.min(1, progress / 0.28);
    const easedGrow = 1 - (1 - growPhase) ** 3;
    const scale =
      progress <= 0.28
        ? 0.45 + (peakScale - 0.45) * easedGrow
        : peakScale + ((progress - 0.28) / 0.72) * 0.14;

    // Hold crisp while popping in, then fade away quickly over the final 45%.
    const fadeProgress =
      progress <= 0.55 ? 0 : Math.min(1, (progress - 0.55) / 0.45);
    const alpha = (1 - fadeProgress) ** 1.5;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(sp.x, sp.y - progress * 14);
    ctx.scale(scale, scale);
    ctx.font = `900 ${baseFontPx}px var(--font-inter), system-ui, sans-serif`;
    ctx.lineWidth = entry.emphasis === "normal" ? 6.5 : 8;
    ctx.lineJoin = "round";
    ctx.strokeStyle = entry.emphasis === "player-hurt" ? "#450a0a" : "#1e293b";
    ctx.strokeText(entry.text, 0, 0);
    ctx.fillStyle = entry.color;
    ctx.fillText(entry.text, 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

let cachedVignetteW = 0;
let cachedVignetteH = 0;
/**
 * Shifts the hue of the battlefield surrounding any active `evo-sun` (Newborn Sun)
 * into overwhelming golden-amber sunlight so the star dominates the scene.
 * @param ctx - Target 2D canvas context
 * @param hazards - Active ground hazards
 * @param camera - Current world camera
 * @param width - Viewport width in CSS pixels
 * @param height - Viewport height in CSS pixels
 * @param timeSeconds - Elapsed animation time in seconds
 */
export function drawSolarOverwhelmAura(
  ctx: CanvasRenderingContext2D,
  hazards: readonly GroundHazard[],
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const ppu = camera.pixelsPerUnit * camera.zoom;
  let peakIntensity = 0;

  for (const hazard of hazards) {
    if (hazard.visualParticleSlot !== "evo-sun") continue;
    const sp = worldToScreen(hazard.position, camera, width, height);
    const fade = Math.min(1, hazard.remainingSeconds / 0.7);
    const age = Math.max(0, hazard.durationSeconds - hazard.remainingSeconds);
    const rampIn = Math.min(1, age / 0.35);
    const growth = Math.min(1, Math.max(0.22, hazard.radius / 3.4));
    const intensity = fade * rampIn * growth;
    if (intensity <= 0.01) continue;

    const ringBonus = Math.min(0.25, (hazard.ringEchoCount ?? 0) * 0.06);
    const burnMult = Math.max(1.5, hazard.burnRadiusMultiplier ?? 1.9);
    const burnAuraR = hazard.radius * ppu * burnMult;
    const washR = hazard.radius * ppu * (3.6 + ringBonus * 2.2);
    if (
      sp.x + washR < -80 ||
      sp.x - washR > width + 80 ||
      sp.y + washR < -80 ||
      sp.y - washR > height + 80
    ) {
      continue;
    }
    peakIntensity = Math.max(peakIntensity, intensity);
    const pulse = 0.9 + Math.sin(timeSeconds * 7.5 + hazard.position.x) * 0.1;

    // 1. Wide hue-shifting amber wash over ground, props, and actors around the sun
    ctx.save();
    ctx.globalCompositeOperation = "color";
    const hueGrad = ctx.createRadialGradient(
      sp.x,
      sp.y,
      washR * 0.06,
      sp.x,
      sp.y,
      washR,
    );
    hueGrad.addColorStop(0, `rgba(255, 224, 102, ${0.72 * intensity})`);
    hueGrad.addColorStop(0.38, `rgba(249, 115, 22, ${0.56 * intensity})`);
    hueGrad.addColorStop(0.72, `rgba(234, 88, 12, ${0.26 * intensity})`);
    hueGrad.addColorStop(1, "rgba(234, 88, 12, 0)");
    ctx.fillStyle = hueGrad;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, washR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 2. Luminous golden glare bloom washing across the surrounding radius
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    const glareGrad = ctx.createRadialGradient(
      sp.x,
      sp.y,
      washR * 0.04,
      sp.x,
      sp.y,
      washR * 0.88,
    );
    glareGrad.addColorStop(
      0,
      `rgba(254, 249, 195, ${(0.34 + ringBonus * 0.5) * intensity * pulse})`,
    );
    glareGrad.addColorStop(
      0.34,
      `rgba(251, 191, 36, ${(0.24 + ringBonus * 0.35) * intensity * pulse})`,
    );
    glareGrad.addColorStop(
      0.7,
      `rgba(234, 88, 12, ${0.1 * intensity * pulse})`,
    );
    glareGrad.addColorStop(1, "rgba(234, 88, 12, 0)");
    ctx.fillStyle = glareGrad;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, washR * 0.88, 0, Math.PI * 2);
    ctx.fill();

    // 3. Soft rotating solar flare rays fanning outward into the tinted halo
    const rayCount = 8;
    const baseRot = timeSeconds * 0.42;
    for (let i = 0; i < rayCount; i += 1) {
      const ang = baseRot + (i * Math.PI * 2) / rayCount;
      const spread = 0.095 + (i % 2) * 0.035;
      const rayLen = washR * (0.62 + (i % 2) * 0.16);
      const rayGrad = ctx.createRadialGradient(
        sp.x,
        sp.y,
        washR * 0.08,
        sp.x,
        sp.y,
        rayLen,
      );
      rayGrad.addColorStop(
        0,
        `rgba(254, 240, 138, ${0.22 * intensity * pulse})`,
      );
      rayGrad.addColorStop(1, "rgba(251, 146, 60, 0)");
      ctx.fillStyle = rayGrad;
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y);
      ctx.arc(sp.x, sp.y, rayLen, ang - spread, ang + spread);
      ctx.closePath();
      ctx.fill();
    }

    // 4. Shimmering outer burn-radius rim showing exactly where enemies catch fire
    ctx.globalAlpha = 0.42 * intensity * pulse;
    ctx.strokeStyle = "#fdba74";
    ctx.lineWidth = Math.max(1.6, Math.min(3.5, ppu * 0.08));
    ctx.setLineDash([12, 10]);
    ctx.lineDashOffset = -timeSeconds * 42;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, burnAuraR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 4. Subtle ambient golden-crimson heat rim around viewport edges while the giant sun dominates
  if (peakIntensity > 0.2) {
    ctx.save();
    const edgeGrad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.28,
      width * 0.5,
      height * 0.5,
      Math.hypot(width, height) * 0.55,
    );
    edgeGrad.addColorStop(0, "rgba(251, 146, 60, 0)");
    edgeGrad.addColorStop(1, `rgba(194, 65, 12, ${0.18 * peakIntensity})`);
    ctx.fillStyle = edgeGrad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}

let cachedVignetteGrad: CanvasGradient | null = null;

/**
 * Draws a fast-in, smooth-out crimson screen-edge damage vignette whenever
 * an enemy hits the player so incoming damage is impossible to miss.
 * Caches the radial gradient per viewport size to avoid per-frame allocations.
 * @param ctx - Canvas 2D rendering context
 * @param hurtFlashSeconds - Remaining player hurt flash time in seconds
 * @param width - Viewport width in CSS pixels
 * @param height - Viewport height in CSS pixels
 */
export function drawPlayerHurtVignette(
  ctx: CanvasRenderingContext2D,
  hurtFlashSeconds: number,
  width: number,
  height: number,
): void {
  if (hurtFlashSeconds <= 0) return;
  const ratio = Math.min(
    1,
    hurtFlashSeconds / Math.max(0.01, PLAYER_HURT_FLASH_SECONDS),
  );

  if (
    !cachedVignetteGrad ||
    cachedVignetteW !== width ||
    cachedVignetteH !== height
  ) {
    const outerR = Math.hypot(width, height) * 0.56;
    const innerR = Math.min(width, height) * 0.24;
    const grad = ctx.createRadialGradient(
      width / 2,
      height / 2,
      innerR,
      width / 2,
      height / 2,
      outerR,
    );
    grad.addColorStop(0, "rgba(220, 38, 38, 0)");
    grad.addColorStop(0.55, "rgba(220, 38, 38, 0.13)");
    grad.addColorStop(1, "rgba(185, 28, 28, 0.46)");
    cachedVignetteGrad = grad;
    cachedVignetteW = width;
    cachedVignetteH = height;
  }

  ctx.save();
  ctx.globalAlpha = ratio;
  ctx.fillStyle = cachedVignetteGrad;
  ctx.fillRect(0, 0, width, height);

  // Thin crisp red border flash around viewport edge on initial impact
  if (ratio > 0.45) {
    ctx.globalAlpha = Math.min(1, (ratio - 0.45) * 1.3);
    ctx.strokeStyle = "#ef4444";
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, width - 8, height - 8);
  }
  ctx.restore();
}

/** Widest eruption, in world units, drawn as one sprite. */
const SINGLE_ERUPTION_RADIUS = 1.7;
const ERUPTION_RING_COUNT = 7;

/**
 * Draws spikes, roots or stone bursting out of the ground: a fast rise with a
 * slight overshoot, a hold, then a sink back down. Wide eruptions become a ring
 * of smaller ones so they never hide the fight in the middle.
 * @param ctx - Canvas 2D context, already carrying the effect's fade
 * @param sprite - Upright art with its base at the bottom
 * @param ground - Screen point of the impact
 * @param radius - Effect radius in world units
 * @param pixelsPerUnit - Current world scale
 * @param progress - Effect progress from 0 to 1
 */
/**
 * Draws the mossy bramble ground patch underneath a sprouting upright tree/root
 * so the trigger Seed and chain-sprouted remote Seeds match visually.
 */
function drawSproutGroundPatch(
  ctx: CanvasRenderingContext2D,
  center: GridPoint,
  rx: number,
  ry: number,
  alpha: number,
): void {
  const groundDecal = getAbilityVfxImage("verdant-zone");
  ctx.save();
  ctx.globalAlpha = alpha;
  if (groundDecal) {
    ctx.drawImage(groundDecal, center.x - rx, center.y - ry, rx * 2, ry * 2);
  } else {
    ctx.fillStyle = "rgba(132, 204, 22, 0.24)";
    ctx.strokeStyle = "#65a30d";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(center.x, center.y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws an upright sprouting tree/root sprite with a multi-stage growing animation:
 * soil-burst emergence with squash-and-stretch overshoot (`0 → 0.72s`), gentle
 * wind-sway + rising pollen motes while active, and a soft shrink settle before expiry.
 */
function drawGrowingSproutTree(
  ctx: CanvasRenderingContext2D,
  sprite: CanvasImageSource,
  ground: GridPoint,
  radius: number,
  pixelsPerUnit: number,
  ageSeconds: number,
  durationSeconds: number,
  timeSeconds: number,
  seed: number,
  widthUnitsOverride?: number,
): void {
  const GROW_SECONDS = 0.72;
  const WITHER_SECONDS = 0.55;
  const growRaw = Math.max(0, Math.min(1, ageSeconds / GROW_SECONDS));
  const growEase = 1 - (1 - growRaw) ** 3;
  // Juicy organic overshoot as branches push skyward from the soil
  const overshoot = Math.sin(growRaw * Math.PI) * 0.14;
  const remaining = Math.max(0, durationSeconds - ageSeconds);
  const wither = Math.min(1, remaining / WITHER_SECONDS);
  const scaleY = Math.max(0.06, (0.08 + growEase * 0.92 + overshoot) * wither);
  const scaleX = Math.max(
    0.18,
    (0.42 + growEase * 0.58 - overshoot * 0.45) * (0.65 + 0.35 * wither),
  );
  // Subtle living canopy sway anchored firmly at the roots
  const sway =
    growRaw >= 0.45
      ? Math.sin(timeSeconds * 2.1 + seed) * 0.045 * Math.min(1, growRaw)
      : 0;

  // Expanding soil crack / emerald moss pulse during initial sprout
  if (growRaw < 1) {
    const ringAlpha = (1 - growRaw) * 0.55;
    const ringR = radius * pixelsPerUnit * (0.28 + growEase * 0.62);
    ctx.save();
    ctx.globalAlpha = ringAlpha;
    ctx.strokeStyle = "#84cc16";
    ctx.lineWidth = 3 * (1 - growRaw * 0.6);
    ctx.beginPath();
    ctx.ellipse(ground.x, ground.y, ringR, ringR * 0.52, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Rising dirt & emerald leaf specks bursting out as the tree pushes upward
  if (ageSeconds < 0.62) {
    const speckT = ageSeconds / 0.62;
    const baseR = Math.max(18, radius * pixelsPerUnit * 0.42);
    ctx.save();
    ctx.globalAlpha = (1 - speckT) * 0.9;
    for (let i = 0; i < 6; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const spread = 0.35 + (i % 3) * 0.3;
      const px = ground.x + side * baseR * spread * (0.4 + speckT * 1.15);
      const lift = Math.sin(speckT * Math.PI) * baseR * (0.55 + (i % 3) * 0.28);
      const py = ground.y - lift;
      ctx.fillStyle = i % 2 === 0 ? "#854d0e" : "#65a30d";
      ctx.beginPath();
      ctx.ellipse(
        px,
        py,
        4.2 - speckT * 1.6,
        2.8 - speckT,
        side * speckT,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    ctx.restore();
  }

  // Anchor tree strictly at ground base, clip slightly below the soil so roots emerge cleanly
  const fullWidth =
    (widthUnitsOverride ?? Math.max(1.5, Math.min(2.6, radius * 1.15))) *
    pixelsPerUnit;
  const drawW = fullWidth * scaleX;
  const drawH = fullWidth * scaleY;
  ctx.save();
  ctx.globalAlpha = Math.min(1, wither * 1.15);
  ctx.translate(ground.x, ground.y + 4);
  ctx.transform(1, 0, sway, 1, 0, 0);
  ctx.drawImage(sprite, -drawW / 2, -drawH * 0.88, drawW, drawH);
  ctx.restore();

  // Gentle floating spore/pollen motes drifting up around the grown canopy
  if (growRaw > 0.45 && wither > 0.2) {
    ctx.save();
    const moteAlpha = Math.min(1, (growRaw - 0.45) / 0.55) * wither * 0.72;
    ctx.globalAlpha = moteAlpha;
    for (let i = 0; i < 3; i += 1) {
      const phase = (timeSeconds * 0.55 + seed + i * 0.37) % 1;
      const mx =
        ground.x +
        Math.sin(timeSeconds * 1.8 + seed + i * 2.1) * fullWidth * 0.26;
      const my = ground.y - fullWidth * (0.28 + phase * 0.62);
      ctx.fillStyle = i === 1 ? "#fef08a" : "#bef264";
      ctx.beginPath();
      ctx.arc(mx, my, 2.4 * (1 - phase * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawRisingAbilitySprite(
  ctx: CanvasRenderingContext2D,
  sprite: CanvasImageSource,
  ground: GridPoint,
  radius: number,
  pixelsPerUnit: number,
  progress: number,
  singleSpriteScale?: number,
): void {
  const rise = Math.min(1, progress / 0.34);
  const riseEase = 1 - (1 - rise) ** 3;
  const overshoot = 1 + Math.sin(rise * Math.PI) * 0.16;
  const sink = progress > 0.72 ? 1 - (progress - 0.72) / 0.28 : 1;
  const stretch = Math.max(0.05, riseEase * overshoot * sink);
  const drawAt = (x: number, y: number, width: number) => {
    const height = width * stretch;
    ctx.drawImage(sprite, x - width / 2, y - height * 0.82, width, height);
  };
  if (singleSpriteScale !== undefined) {
    drawAt(ground.x, ground.y, singleSpriteScale * pixelsPerUnit * 1.5);
    return;
  }
  if (radius <= SINGLE_ERUPTION_RADIUS) {
    drawAt(ground.x, ground.y, radius * pixelsPerUnit * 1.5);
    return;
  }
  const ring = radius * pixelsPerUnit * 0.74;
  const width = Math.min(1.5, radius * 0.5) * pixelsPerUnit;
  const points = Array.from({ length: ERUPTION_RING_COUNT }, (_, index) => {
    const angle = (index / ERUPTION_RING_COUNT) * Math.PI * 2 - Math.PI / 2;
    return {
      x: ground.x + Math.cos(angle) * ring,
      y: ground.y + Math.sin(angle) * ring * 0.72,
    };
  }).sort((a, b) => a.y - b.y);
  for (const point of points) drawAt(point.x, point.y, width);
}

const ECHO_GLOW: Record<EvolutionEcho["affinity"], string> = {
  ember: "249, 115, 22",
  frost: "56, 189, 248",
  verdant: "34, 197, 94",
};

/**
 * Draws a single floating Ember Fire Wisp with an airborne glow and trailing
 * spark tail curving behind its circular orbit.
 * @param ctx - Canvas 2D context
 * @param sp - Screen position of the wisp
 * @param echo - Live Ember Echo
 * @param size - Sprite size in CSS pixels
 * @param blink - Expiry blink alpha multiplier
 * @param timeSeconds - Animation clock
 */
function drawOrbitingEmberWisp(
  ctx: CanvasRenderingContext2D,
  sp: GridPoint,
  echo: EvolutionEcho,
  size: number,
  blink: number,
  timeSeconds: number,
): void {
  const angle = echo.orbitAngle ?? 0;
  const hoverY =
    sp.y - size * 0.55 + Math.sin(timeSeconds * 5.2 + angle * 2) * 3.5;
  // Tangent direction behind the counter-clockwise orbit
  const trailDirX = Math.sin(angle);
  const trailDirY = -Math.cos(angle);

  ctx.save();
  ctx.globalAlpha = blink;

  // Soft floating ember halo
  const halo = ctx.createRadialGradient(
    sp.x,
    hoverY,
    size * 0.08,
    sp.x,
    hoverY,
    size * 0.72,
  );
  halo.addColorStop(0, "rgba(255, 237, 213, 0.78)");
  halo.addColorStop(0.45, "rgba(249, 115, 22, 0.42)");
  halo.addColorStop(1, "rgba(249, 115, 22, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(sp.x, hoverY, size * 0.72, 0, Math.PI * 2);
  ctx.fill();

  // Tapering flame trail streaming behind the wisp's orbit
  for (let i = 1; i <= 3; i += 1) {
    const step = i * size * 0.22;
    const tx = sp.x + trailDirX * step;
    const ty = hoverY + trailDirY * step + i * 1.1;
    const r = Math.max(2, size * (0.2 - i * 0.045));
    ctx.fillStyle =
      i === 1
        ? "rgba(253, 186, 116, 0.75)"
        : i === 2
          ? "rgba(249, 115, 22, 0.52)"
          : "rgba(234, 88, 12, 0.28)";
    ctx.beginPath();
    ctx.arc(tx, ty, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const sprite = getEvolutionVfxImage(ECHO_SPRITE_SLOT.ember);
  if (sprite) {
    ctx.drawImage(sprite, sp.x - size / 2, hoverY - size / 2, size, size);
  } else {
    ctx.fillStyle = "#f97316";
    ctx.strokeStyle = "#263349";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sp.x, hoverY, size * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#ffedd5";
    ctx.beginPath();
    ctx.arc(sp.x, hoverY, size * 0.11, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draws orbiting Ember Wisps and resting Frost Crystals and Earth Seeds.
 * They bob over a soft glow and blink shortly before they burst on their own.
 * @param ctx - Canvas 2D context
 * @param echoes - Live Echoes
 * @param camera - Active follow camera
 * @param width - Viewport CSS width
 * @param height - Viewport CSS height
 * @param timeSeconds - Animation clock
 */
export function drawEvolutionEchoes(
  ctx: CanvasRenderingContext2D,
  echoes: readonly EvolutionEcho[],
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const ppu = camera.pixelsPerUnit * camera.zoom;
  for (const echo of echoes) {
    const sp = worldToScreen(echo.position, camera, width, height);
    if (sp.x < -60 || sp.x > width + 60 || sp.y < -60 || sp.y > height + 60) {
      continue;
    }
    const isFrostPylon = echo.affinity === "frost";
    const totalLifetime =
      echo.maxLifetimeSeconds ??
      (isFrostPylon ? FROST_PYLON_MAX_LIFETIME_SECONDS : ECHO_LIFETIME_SECONDS);
    const age = totalLifetime - echo.remainingSeconds;
    const pop = Math.min(1, Math.max(0, age / 0.18));
    const expiring = echo.remainingSeconds < 1.6;
    const blink = expiring ? 0.62 + Math.sin(timeSeconds * 18) * 0.38 : 1;
    const size = Math.max(26, ppu * 0.72) * pop;
    if (echo.affinity === "ember") {
      drawOrbitingEmberWisp(ctx, sp, echo, size, blink, timeSeconds);
      continue;
    }
    const pylonHpRatio =
      isFrostPylon && echo.maxHealth && echo.maxHealth > 0
        ? Math.max(
            0,
            Math.min(1, (echo.health ?? echo.maxHealth) / echo.maxHealth),
          )
        : 1;
    const lowPylonHp = isFrostPylon && pylonHpRatio <= 0.25;
    const drawBlink =
      expiring || lowPylonHp ? 0.62 + Math.sin(timeSeconds * 18) * 0.38 : 1;
    const drawSize = isFrostPylon ? size * 1.18 : size;
    const bob =
      Math.sin(
        timeSeconds * (isFrostPylon ? 4.2 : 3.2) + echo.position.x * 1.7,
      ) *
        (isFrostPylon ? 4.5 : 3) -
      (isFrostPylon ? 7 : 0);
    drawGroundGlow(
      ctx,
      sp.x,
      sp.y,
      drawSize * 0.85,
      drawSize * 0.5,
      ECHO_GLOW[echo.affinity],
      0.42 * drawBlink,
    );
    if (isFrostPylon) {
      // Geo Behemoth-style dotted countdown ring sweeping clockwise as the 30s timer drains
      const countdownFrac = Math.min(
        1,
        Math.max(0, echo.remainingSeconds / Math.max(0.01, totalLifetime)),
      );
      const ringCenterY = sp.y + ppu * 0.04;
      const ringRx = ppu * 0.92 * pop;
      const ringRy = ppu * 0.52 * pop;
      let arcColor = "#38bdf8";
      if (countdownFrac < 0.2) arcColor = "#ef4444";
      else if (countdownFrac < 0.35) arcColor = "#fbbf24";

      ctx.save();
      ctx.setLineDash([6, 7]);
      ctx.lineCap = "round";
      ctx.strokeStyle = "rgba(28, 25, 23, 0.65)";
      ctx.lineWidth = 4.6;
      ctx.globalAlpha = 0.65 * drawBlink * pop;
      ctx.beginPath();
      ctx.ellipse(sp.x, ringCenterY, ringRx, ringRy, 0, 0, Math.PI * 2);
      ctx.stroke();

      if (countdownFrac > 0.01) {
        const startAngle = -Math.PI / 2;
        const endAngle = startAngle + Math.PI * 2 * countdownFrac;
        ctx.strokeStyle = "rgba(28, 25, 23, 0.8)";
        ctx.lineWidth = 6.2;
        ctx.globalAlpha = 0.8 * drawBlink * pop;
        ctx.beginPath();
        ctx.ellipse(sp.x, ringCenterY, ringRx, ringRy, 0, startAngle, endAngle);
        ctx.stroke();

        ctx.strokeStyle = arcColor;
        ctx.lineWidth = 3.8;
        ctx.globalAlpha = 0.95 * drawBlink * pop;
        ctx.beginPath();
        ctx.ellipse(sp.x, ringCenterY, ringRx, ringRy, 0, startAngle, endAngle);
        ctx.stroke();

        // Glowing pip at the leading edge of the countdown sweep
        ctx.setLineDash([]);
        ctx.fillStyle = "#e0f2fe";
        ctx.strokeStyle = "#1c1917";
        ctx.lineWidth = 1.6;
        ctx.globalAlpha = drawBlink * pop;
        ctx.beginPath();
        ctx.arc(
          sp.x + Math.cos(endAngle) * ringRx,
          ringCenterY + Math.sin(endAngle) * ringRy,
          4.2,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }
    ctx.save();
    ctx.globalAlpha = drawBlink;
    const sprite = getEvolutionVfxImage(ECHO_SPRITE_SLOT[echo.affinity]);
    if (sprite) {
      ctx.drawImage(
        sprite,
        sp.x - drawSize / 2,
        sp.y - drawSize * 0.85 + bob,
        drawSize,
        drawSize,
      );
    } else {
      ctx.fillStyle = `rgb(${ECHO_GLOW[echo.affinity]})`;
      ctx.strokeStyle = "#263349";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(
        sp.x,
        sp.y - drawSize * 0.35 + bob,
        drawSize * 0.24,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
    if (isFrostPylon && echo.maxHealth && echo.maxHealth > 0 && pop > 0.4) {
      const barW = Math.max(28, drawSize * 0.78);
      const barH = 5.5;
      const barX = sp.x - barW / 2;
      const barY = sp.y - drawSize * 0.92 + bob - 8;
      let fillColor = "#38bdf8";
      if (pylonHpRatio <= 0.25) fillColor = "#f87171";
      else if (pylonHpRatio <= 0.5) fillColor = "#fbbf24";
      ctx.save();
      ctx.fillStyle = "rgba(30, 41, 59, 0.85)";
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW, barH, 3);
      ctx.fill();
      if (pylonHpRatio > 0) {
        ctx.fillStyle = fillColor;
        ctx.beginPath();
        ctx.roundRect(
          barX + 1,
          barY + 1,
          Math.max(2, (barW - 2) * pylonHpRatio),
          barH - 2,
          2,
        );
        ctx.fill();
      }
      ctx.strokeStyle = "#263349";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW, barH, 3);
      ctx.stroke();
      ctx.restore();
    }
  }
}

/**
 * Draws glowing combat-dropped Ink Shards bobbing on the sketchbook plane
 * before they magnetically snap into the player to refill mana.
 * @param ctx - Canvas 2D rendering context
 * @param shards - Active combat shards
 * @param camera - Active follow camera
 * @param width - Viewport width in CSS pixels
 * @param height - Viewport height in CSS pixels
 * @param timeSeconds - Monotonic animation clock in seconds
 */
export function drawCombatShards(
  ctx: CanvasRenderingContext2D,
  shards: readonly CombatShard[],
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  if (shards.length === 0) return;
  const ppu = camera.pixelsPerUnit * camera.zoom;

  for (const shard of shards) {
    const sp = worldToScreen(shard.position, camera, width, height);
    if (sp.x < -40 || sp.x > width + 40 || sp.y < -40 || sp.y > height + 40) {
      continue;
    }
    const fade = Math.min(1, shard.remainingSeconds / 1.4);
    const bob = Math.sin(timeSeconds * 6.5 + shard.position.x * 2.1) * 3.2;
    const size = Math.max(4.5, ppu * 0.11);

    ctx.save();
    ctx.globalAlpha = fade * 0.92;
    // Soft cyan halo
    ctx.fillStyle = "rgba(56, 189, 248, 0.28)";
    ctx.beginPath();
    ctx.arc(sp.x, sp.y - 4 + bob, size * 1.65, 0, Math.PI * 2);
    ctx.fill();

    // Crisp faceted diamond crystal
    ctx.translate(sp.x, sp.y - 4 + bob);
    ctx.fillStyle = shard.color;
    ctx.strokeStyle = "#e0f2fe";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -size * 1.25);
    ctx.lineTo(size * 0.82, 0);
    ctx.lineTo(0, size * 1.15);
    ctx.lineTo(-size * 0.82, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Draws the bespoke Briar Guillotine sky-slam drop: an accelerating vertical
 * plunge with speed streaks, a heavy earth-cleaving venom & crimson impact
 * burst with radiating thorn shards, an impaled hold, and a crisp dissolve.
 * @param ctx - Canvas 2D rendering context
 * @param sprite - Decoded `evo-guillotine-blade` sprite
 * @param sp - Impact point in screen coordinates
 * @param radius - Strike radius in world units
 * @param ppu - Pixels per world unit
 * @param progress - Normalized effect progress (`0..1`)
 * @param seed - Deterministic angle offset for shard particles
 */
function drawBriarGuillotineDrop(
  ctx: CanvasRenderingContext2D,
  sprite: CanvasImageSource,
  sp: GridPoint,
  radius: number,
  ppu: number,
  progress: number,
  seed: number,
): void {
  const radiusPx = Math.max(26, radius * ppu);
  const bladeSize = Math.max(88, radiusPx * 2.15);
  const impactPoint = 0.22;
  const fadeStart = 0.66;
  const fade =
    progress > fadeStart
      ? Math.max(0, 1 - (progress - fadeStart) / (1 - fadeStart))
      : 1;

  if (progress < impactPoint) {
    const dropT = progress / impactPoint;
    const easedDrop = dropT * dropT * dropT;

    // Expanding ground impact shadow as the blade plummets
    ctx.save();
    ctx.globalAlpha = 0.16 + easedDrop * 0.44;
    ctx.fillStyle = "#182132";
    ctx.beginPath();
    ctx.ellipse(
      sp.x,
      sp.y + radiusPx * 0.08,
      radiusPx * (0.28 + easedDrop * 0.64),
      radiusPx * (0.14 + easedDrop * 0.3),
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    // Crimson & toxic-emerald vertical speed streaks trailing above the blade
    const bladeBottomY =
      sp.y + radiusPx * 0.16 - (1 - easedDrop) * radiusPx * 3.1;
    const streakTopY = bladeBottomY - bladeSize * 1.15;
    for (let i = -2; i <= 2; i += 1) {
      const sx = sp.x + i * (bladeSize * 0.14);
      const streakGrad = ctx.createLinearGradient(
        sx,
        streakTopY,
        sx,
        bladeBottomY,
      );
      streakGrad.addColorStop(0, "rgba(220, 38, 38, 0)");
      streakGrad.addColorStop(
        0.55,
        i % 2 === 0 ? "rgba(132, 204, 22, 0.55)" : "rgba(220, 38, 38, 0.58)",
      );
      streakGrad.addColorStop(1, "rgba(250, 204, 21, 0.72)");
      ctx.strokeStyle = streakGrad;
      ctx.lineWidth = i === 0 ? 4.5 : 2.6;
      ctx.beginPath();
      ctx.moveTo(sx, streakTopY + Math.abs(i) * 14);
      ctx.lineTo(sx, bladeBottomY);
      ctx.stroke();
    }

    // Falling Briar Guillotine blade
    ctx.globalAlpha = Math.min(1, 0.45 + dropT * 0.75);
    ctx.translate(sp.x, bladeBottomY);
    ctx.scale(0.92 + easedDrop * 0.1, 1.14 - easedDrop * 0.14);
    ctx.drawImage(
      sprite,
      -bladeSize * 0.5,
      -bladeSize * 0.94,
      bladeSize,
      bladeSize,
    );
    ctx.restore();
    return;
  }

  const impactT = (progress - impactPoint) / (1 - impactPoint);

  // Dark earth-cleft slash scar + glowing toxic-lime & golden root cracks
  ctx.save();
  ctx.globalAlpha = fade * 0.92;
  ctx.fillStyle = "rgba(20, 32, 22, 0.56)";
  ctx.beginPath();
  ctx.ellipse(
    sp.x,
    sp.y + radiusPx * 0.06,
    radiusPx * 0.92,
    radiusPx * 0.34,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  // Horizontal venomous earth cleft directly beneath the blade edge
  const cleftHalfW = radiusPx * (0.68 + Math.min(1, impactT * 3) * 0.24);
  ctx.strokeStyle = "#14532d";
  ctx.lineWidth = 8.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(sp.x - cleftHalfW, sp.y + radiusPx * 0.08);
  ctx.lineTo(sp.x + cleftHalfW, sp.y + radiusPx * 0.04);
  ctx.stroke();

  ctx.strokeStyle = "#84cc16";
  ctx.lineWidth = 3.8;
  ctx.beginPath();
  ctx.moveTo(sp.x - cleftHalfW * 0.9, sp.y + radiusPx * 0.08);
  ctx.lineTo(sp.x + cleftHalfW * 0.9, sp.y + radiusPx * 0.04);
  ctx.stroke();

  // Expanding crimson + emerald impact shockwave ring
  if (impactT < 0.45) {
    const waveT = impactT / 0.45;
    const waveAlpha = (1 - waveT) * 0.88;
    const waveRx = radiusPx * (0.42 + waveT * 0.85);
    const waveRy = waveRx * 0.54;
    ctx.globalAlpha = waveAlpha;
    ctx.strokeStyle = "#dc2626";
    ctx.lineWidth = Math.max(2, 5.5 * (1 - waveT));
    ctx.beginPath();
    ctx.ellipse(
      sp.x,
      sp.y + radiusPx * 0.05,
      waveRx,
      waveRy,
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();

    ctx.strokeStyle = "#84cc16";
    ctx.lineWidth = Math.max(1.5, 3.2 * (1 - waveT));
    ctx.beginPath();
    ctx.ellipse(
      sp.x,
      sp.y + radiusPx * 0.05,
      waveRx * 0.78,
      waveRy * 0.78,
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
  }

  // Radiating crimson thorn shards & golden root sparks on impact
  if (impactT < 0.65) {
    const burstT = impactT / 0.65;
    const shardAlpha = (1 - burstT) * 0.95;
    const shardCount = 10;
    for (let i = 0; i < shardCount; i += 1) {
      const angle = (i / shardCount) * Math.PI * 2 + seed * 0.37;
      const dist = radiusPx * (0.25 + burstT * (0.85 + (i % 3) * 0.14));
      const arcLift =
        Math.sin(burstT * Math.PI) * radiusPx * (0.32 + (i % 2) * 0.16);
      const sx = sp.x + Math.cos(angle) * dist;
      const sy = sp.y + Math.sin(angle) * dist * 0.56 - arcLift;
      ctx.save();
      ctx.globalAlpha = shardAlpha;
      ctx.translate(sx, sy);
      ctx.rotate(angle);
      if (i % 3 === 0) {
        // Golden root spark matching Briar Executioner's glowing veins
        ctx.fillStyle = "#facc15";
        ctx.beginPath();
        ctx.arc(0, 0, 3.4 * (1 - burstT * 0.4), 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Crimson venom-tipped thorn shard
        const shardLen = (9 + (i % 3) * 3) * (1 - burstT * 0.3);
        ctx.fillStyle = i % 2 === 0 ? "#dc2626" : "#84cc16";
        ctx.strokeStyle = "#263349";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(shardLen, 0);
        ctx.lineTo(-shardLen * 0.5, -3.6);
        ctx.lineTo(-shardLen * 0.5, 3.6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // Impaled Briar Guillotine blade with heavy squash recoil & shudder
  const recoilT = Math.min(1, impactT / 0.18);
  const recoilDecay = 1 - recoilT;
  const scaleX = 1 + 0.14 * recoilDecay;
  const scaleY = 1 - 0.11 * recoilDecay;
  const shakeX = Math.sin(impactT * 95) * 4.2 * recoilDecay;
  const sinkY = progress > fadeStart ? (1 - fade) * radiusPx * 0.28 : 0;

  ctx.globalAlpha = fade;
  ctx.translate(sp.x + shakeX, sp.y + radiusPx * 0.16 + sinkY);
  ctx.scale(scaleX, scaleY);
  ctx.drawImage(
    sprite,
    -bladeSize * 0.5,
    -bladeSize * 0.94,
    bladeSize,
    bladeSize,
  );

  // Brief toxic-emerald slash gleam right after impact
  if (impactT < 0.26) {
    const flashAlpha = (1 - impactT / 0.26) * 0.55;
    ctx.globalAlpha = flashAlpha;
    ctx.fillStyle = "#bef264";
    ctx.beginPath();
    ctx.ellipse(
      0,
      -bladeSize * 0.12,
      bladeSize * 0.34,
      bladeSize * 0.08,
      -0.35,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.restore();
}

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
function drawBriarSnareBurst(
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
function drawBedrockQuakeSlam(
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
function drawMyceliumOffshootBranch(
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
function drawMyceliumCourtBurst(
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
function drawMyceliumBloomBurst(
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
function drawTectonicFaultLine(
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
function drawTectonicExplosionBurst(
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
function drawMonolithCrashVfx(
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

export {
  drawArchmageFirestormsGround,
  drawArchmageFirestormsOverhead,
  drawBasaltCrownPillar,
  drawBasaltCrownsGround,
  drawEvolutionAbilityCharge,
  drawEvolutionFirePhantoms,
  drawFallenStar,
  drawFallenStarsGround,
  drawFlickerBurstIndicator,
  drawStarfallHopOverlay,
} from "./evolutionVfxRenderer";
