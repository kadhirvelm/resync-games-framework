import { getAbilityVfxImage } from "../../data/abilityVisualSet";
import {
  drawGroundGlow,
  getBossParticleImage,
  getSharedEnemyVfxImage,
} from "../../data/bossParticleSet";
import {
  getEvolutionBurstKey,
  getLoadedEvolutionVfxImage,
} from "../../data/evolutionVfxSet";
import { getWeaponVisualImage } from "../../data/weaponVisualSet";
import type { GroundHazard } from "../../logic/abilities";
import type { AuraInstance } from "../../logic/auras";
import {
  type ActiveAttackEffect,
  type CombatShard,
  type EnemyProjectile,
  type FloatingText,
  PLAYER_HURT_FLASH_SECONDS,
} from "../../logic/gameplayLoop";
import type { PlayerProjectile } from "../../logic/rangedProjectiles";
import {
  type GridPoint,
  type WorldCamera,
  worldToScreen,
} from "../../logic/wandererSimulation";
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
    const pulse = 1 + Math.sin(timeSeconds * 4.5 + hazard.position.x) * 0.04;
    const rx = hazard.radius * ppu * pulse;
    if (
      sp.x + rx < -40 ||
      sp.x - rx > width + 40 ||
      sp.y + rx < -40 ||
      sp.y - rx > height + 40
    ) {
      continue;
    }
    const ry = rx * 0.68;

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

  // Hand-drawn custom melee animation for all other registered weapons
  // (`anchor`, `claws`, `greatsword`, `katana`, `nunchucks`, `polearm`,
  // `scythe`, `shield`, `twin-daggers`, `warhammer`, `whip`).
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

  if (weapon === "whip") {
    const snap = Math.min(1, progress / 0.36);
    const len = reachPx * (0.3 + snap * 0.7);
    const amp = 16 * dir * (1 - progress * 0.7);
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 6.5 * (1 - progress * 0.35);
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.bezierCurveTo(len * 0.32, -amp, len * 0.68, amp, len, 0);
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3.4 * (1 - progress * 0.35);
    ctx.stroke();
    if (progress > 0.12) {
      const sparkR = 13 * (1 - progress * 0.5);
      ctx.strokeStyle = "#fef08a";
      ctx.lineWidth = 2.6;
      for (let i = 0; i < 6; i += 1) {
        const a = (i * Math.PI) / 3 + progress * 2;
        ctx.beginPath();
        ctx.moveTo(len, 0);
        ctx.lineTo(len + Math.cos(a) * sparkR, Math.sin(a) * sparkR);
        ctx.stroke();
      }
    }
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
 * Draws active melee slashes and radial Ink Nova / boss slam rings.
 */
export function drawAttackEffects(
  ctx: CanvasRenderingContext2D,
  effects: readonly ActiveAttackEffect[],
  camera: WorldCamera,
  width: number,
  height: number,
): void {
  const ppu = camera.pixelsPerUnit * camera.zoom;

  for (const effect of effects) {
    const sp = worldToScreen(effect.origin, camera, width, height);
    const boundPx = Math.max(120, effect.radius * ppu * 1.45);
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
      if (abilitySprite) {
        const easeOut = 1 - (1 - progress) ** 3;
        const drawR = effect.radius * ppu * (0.28 + easeOut * 0.88);
        const w = drawR * 2;
        const h = w * 0.82;
        ctx.save();
        ctx.translate(sp.x, sp.y);
        ctx.rotate(progress * 0.32);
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
      const currentR = effect.radius * ppu * (0.25 + progress * 0.8);
      ctx.fillStyle = `${effect.color}28`;
      ctx.strokeStyle = effect.color;
      ctx.lineWidth = 6 * (1 - progress * 0.5);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, currentR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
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
