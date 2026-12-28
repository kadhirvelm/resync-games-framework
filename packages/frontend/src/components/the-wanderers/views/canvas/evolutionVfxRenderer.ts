import { drawGroundGlow } from "../../data/bossParticleSet";
import { getEvolutionVfxImage } from "../../data/evolutionSkillArt";
import {
  type ActiveFirestorm,
  evaluateFirestormMeteorPose,
} from "../../logic/archmageFirestorm";
import {
  type ActiveBasaltCrown,
  BASALT_CROWN_RISE_DURATION_SECONDS,
  BASALT_CROWN_SINK_DURATION_SECONDS,
  type BasaltCrownPillar,
} from "../../logic/basaltCrown";
import {
  type ActiveEvolutionAbilityCharge,
  type ActiveFirePhantom,
  type ActiveFlickerBurst,
  computeEvolutionChargedShotStats,
  type EvolutionEcho,
} from "../../logic/evolutionRuntime";
import {
  type ActiveFallenStar,
  type ActiveStarfallHop,
  FALLEN_STAR_FADE_SECONDS,
  FALLEN_STAR_RISE_SECONDS,
} from "../../logic/starfallStars";
import {
  type GridPoint,
  type WorldCamera,
  worldToScreen,
} from "../../logic/wandererSimulation";

/**
 * Draws the expanding Cataclysm inhale telegraph around the player:
 * - growing blast-radius ring shifting from fiery orange to molten white-gold at full charge
 * - outer dashed suction boundary with inward wind/ember streaks pulling straight into the Behemoth's mouth
 * - curved flame-ribbon suction trails from live orbiting Ember Wisps straight into the open mouth
 * - intensifying furnace glow flare right at the mouth
 * @param ctx - Canvas 2D context
 * @param charge - Active inhale-burst charge state
 * @param playerPos - Live player world position
 * @param camera - Active follow camera
 * @param width - Viewport CSS width
 * @param height - Viewport CSS height
 * @param timeSeconds - Animation clock
 * @param echoes - Live Echoes so orbiting wisps visibly stream into the mouth
 */
function drawCataclysmInhaleCharge(
  ctx: CanvasRenderingContext2D,
  charge: ActiveEvolutionAbilityCharge,
  playerPos: GridPoint,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
  echoes: readonly EvolutionEcho[] = [],
): void {
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const stats = computeEvolutionChargedShotStats(
    charge.spec,
    charge.elapsedSeconds,
    charge.absorbedEchoCount,
  );
  const sp = worldToScreen(playerPos, camera, width, height);
  const blastR = Math.max(24, stats.explosionRadius * ppu);
  const pullR = Math.max(
    blastR + 14,
    (charge.spec.inhalePullRadius ?? 7.4) * ppu,
  );
  const pulse =
    0.5 + 0.5 * Math.sin(timeSeconds * (7 + stats.chargeRatio * 14));
  const fullCharge = stats.chargeRatio >= 0.96;

  // Approximate the Behemoth's open inhaling mouth in screen space
  const facing: -1 | 1 = charge.aimDir.x < -0.05 ? -1 : 1;
  const spriteApprox = Math.max(66, Math.min(118, ppu * 1.44)) * 1.32;
  const mouthX = sp.x + facing * spriteApprox * 0.08;
  const mouthY = sp.y - spriteApprox * 0.44;

  ctx.save();

  // Outer dashed suction field showing enemy pull radius
  ctx.strokeStyle = fullCharge
    ? "rgba(254, 240, 138, 0.5)"
    : "rgba(251, 146, 60, 0.36)";
  ctx.lineWidth = 2;
  ctx.setLineDash([12, 12]);
  ctx.lineDashOffset = timeSeconds * 42;
  ctx.beginPath();
  ctx.arc(sp.x, sp.y, pullR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Growing inner blast zone fill (intensifies with hold time and absorbed wisps)
  const fillGrad = ctx.createRadialGradient(
    sp.x,
    sp.y,
    blastR * 0.06,
    sp.x,
    sp.y,
    blastR,
  );
  fillGrad.addColorStop(
    0,
    fullCharge
      ? `rgba(254, 249, 195, ${(0.28 + pulse * 0.1).toFixed(3)})`
      : `rgba(254, 215, 170, ${(0.14 + stats.chargeRatio * 0.12).toFixed(3)})`,
  );
  fillGrad.addColorStop(
    0.58,
    `rgba(249, 115, 22, ${(0.14 + stats.chargeRatio * 0.18 + pulse * 0.04).toFixed(3)})`,
  );
  fillGrad.addColorStop(
    0.92,
    `rgba(220, 38, 38, ${(0.26 + stats.chargeRatio * 0.22).toFixed(3)})`,
  );
  fillGrad.addColorStop(1, "rgba(185, 28, 28, 0)");
  ctx.fillStyle = fillGrad;
  ctx.beginPath();
  ctx.arc(sp.x, sp.y, blastR, 0, Math.PI * 2);
  ctx.fill();

  // Crisp expanding blast rim
  ctx.strokeStyle = fullCharge ? "#fef08a" : "#fb923c";
  ctx.lineWidth = fullCharge ? 4.2 : 3.2;
  ctx.globalAlpha = 0.85 + pulse * 0.15;
  ctx.beginPath();
  ctx.arc(sp.x, sp.y, blastR, 0, Math.PI * 2);
  ctx.stroke();

  // Charge progress arc hugging the growing blast rim
  ctx.globalAlpha = 1;
  ctx.strokeStyle = "rgba(28, 25, 23, 0.45)";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(sp.x, sp.y, blastR + 5, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = fullCharge ? "#fef9c3" : "#fde047";
  ctx.lineWidth = 3.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(
    sp.x,
    sp.y,
    blastR + 5,
    -Math.PI / 2,
    -Math.PI / 2 + Math.PI * 2 * stats.chargeRatio,
  );
  ctx.stroke();

  // Inward-rushing suction wind/ember streaks curving straight into the Behemoth's mouth
  const streakCount = 8 + charge.absorbedEchoCount * 2;
  for (let i = 0; i < streakCount; i += 1) {
    const phase =
      (timeSeconds * (2.1 + stats.chargeRatio * 1.4) + i / streakCount) % 1;
    const baseAngle =
      (i * Math.PI * 2) / streakCount + Math.sin(timeSeconds * 1.8 + i) * 0.18;
    const dist = (1 - phase) * (pullR * 0.88) + 10;
    const sx = mouthX + Math.cos(baseAngle) * dist;
    const sy = mouthY + Math.sin(baseAngle) * dist * 0.72;
    const tailDist = dist + 28 + stats.chargeRatio * 22;
    const tx = mouthX + Math.cos(baseAngle + 0.14) * tailDist;
    const ty = mouthY + Math.sin(baseAngle + 0.14) * tailDist * 0.72;
    const cpx = (sx + tx) * 0.5 + (mouthY - sy) * 0.12;
    const cpy = (sy + ty) * 0.5 - (mouthX - sx) * 0.12;

    const alpha = Math.sin(phase * Math.PI) * (0.48 + stats.chargeRatio * 0.42);
    ctx.strokeStyle =
      i % 2 === 0
        ? `rgba(254, 240, 138, ${alpha.toFixed(3)})`
        : `rgba(249, 115, 22, ${alpha.toFixed(3)})`;
    ctx.lineWidth = Math.max(2, (1 - phase) * (3.2 + stats.chargeRatio * 1.8));
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(cpx, cpy, sx, sy);
    ctx.stroke();

    // Hot ember speck riding the front of each suction streak
    ctx.fillStyle = `rgba(255, 248, 214, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(
      sx,
      sy,
      Math.max(2, 3.2 * (0.5 + (1 - phase) * 0.5)),
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  // Live curved flame-ribbon suction streams from every orbiting Ember Wisp directly into the mouth
  for (const echo of echoes) {
    if (echo.affinity !== charge.affinity) continue;
    const esp = worldToScreen(echo.position, camera, width, height);
    const ctrlX = (esp.x + mouthX) * 0.5 + (mouthY - esp.y) * 0.25;
    const ctrlY = (esp.y + mouthY) * 0.5 - Math.abs(esp.x - mouthX) * 0.18;
    ctx.strokeStyle = "rgba(254, 215, 102, 0.72)";
    ctx.lineWidth = 4.2 + pulse * 1.6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(esp.x, esp.y - 10);
    ctx.quadraticCurveTo(ctrlX, ctrlY, mouthX, mouthY);
    ctx.stroke();

    ctx.strokeStyle = "rgba(255, 251, 235, 0.85)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(esp.x, esp.y - 10);
    ctx.quadraticCurveTo(ctrlX, ctrlY, mouthX, mouthY);
    ctx.stroke();
  }

  // Bright furnace glow flaring right inside the open inhaling mouth
  const mouthFlareR =
    14 + stats.chargeRatio * 18 + charge.absorbedEchoCount * 4 + pulse * 5;
  const mouthGrad = ctx.createRadialGradient(
    mouthX,
    mouthY,
    2,
    mouthX,
    mouthY,
    mouthFlareR,
  );
  mouthGrad.addColorStop(0, "rgba(255, 251, 235, 0.92)");
  mouthGrad.addColorStop(0.42, "rgba(251, 191, 36, 0.62)");
  mouthGrad.addColorStop(0.75, "rgba(249, 115, 22, 0.24)");
  mouthGrad.addColorStop(1, "rgba(249, 115, 22, 0)");
  ctx.fillStyle = mouthGrad;
  ctx.beginPath();
  ctx.arc(mouthX, mouthY, mouthFlareR, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Draws the growing hold-to-charge evolution visual (either Pyre Mortar's
 * fire cannonball hovering along the cursor line, or Inferno Maw's
 * expanding Cataclysm inhale field pulling wisps into its mouth).
 * @param ctx - Canvas 2D context
 * @param charge - Active hold-to-charge evolution ability state
 * @param playerPos - Live player world position
 * @param camera - Active follow camera
 * @param width - Viewport CSS width
 * @param height - Viewport CSS height
 * @param timeSeconds - Animation clock
 * @param echoes - Optional live Echoes for inhale suction ribbons
 */
export function drawEvolutionAbilityCharge(
  ctx: CanvasRenderingContext2D,
  charge: ActiveEvolutionAbilityCharge,
  playerPos: GridPoint,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
  echoes: readonly EvolutionEcho[] = [],
): void {
  if (charge.spec.mode === "inhale-burst") {
    drawCataclysmInhaleCharge(
      ctx,
      charge,
      playerPos,
      camera,
      width,
      height,
      timeSeconds,
      echoes,
    );
    return;
  }
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const stats = computeEvolutionChargedShotStats(
    charge.spec,
    charge.elapsedSeconds,
    charge.absorbedEchoCount,
  );
  const orbWorldOffset = 0.65 + stats.radius * 0.55;
  const orbWorld: GridPoint = {
    x: playerPos.x + charge.aimDir.x * orbWorldOffset,
    y: playerPos.y + charge.aimDir.y * orbWorldOffset,
  };
  const sp = worldToScreen(orbWorld, camera, width, height);
  const endWorld: GridPoint = {
    x: playerPos.x + charge.aimDir.x * Math.min(charge.spec.maxRange, 9.5),
    y: playerPos.y + charge.aimDir.y * Math.min(charge.spec.maxRange, 9.5),
  };
  const endSp = worldToScreen(endWorld, camera, width, height);
  const size = Math.max(30, stats.radius * ppu * 2.45);
  const pulse =
    0.5 + 0.5 * Math.sin(timeSeconds * (8 + stats.chargeRatio * 12));

  ctx.save();
  // Crisp dashed cursor-direction cannonball lane
  ctx.strokeStyle =
    stats.chargeRatio >= 0.98
      ? "rgba(254, 240, 138, 0.85)"
      : "rgba(249, 115, 22, 0.62)";
  ctx.lineWidth = Math.max(2, stats.radius * ppu * 0.24);
  ctx.setLineDash([10, 8]);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(sp.x, sp.y);
  ctx.lineTo(endSp.x, endSp.y);
  ctx.stroke();
  ctx.setLineDash([]);

  // Outer molten halo that flares larger with charge and absorbed wisps
  const haloR = size * (0.68 + pulse * 0.08 + charge.absorbedEchoCount * 0.04);
  const aura = ctx.createRadialGradient(
    sp.x,
    sp.y,
    size * 0.12,
    sp.x,
    sp.y,
    haloR,
  );
  aura.addColorStop(0, "rgba(254, 249, 195, 0.68)");
  aura.addColorStop(0.45, "rgba(251, 146, 60, 0.42)");
  aura.addColorStop(0.8, "rgba(220, 38, 38, 0.18)");
  aura.addColorStop(1, "rgba(220, 38, 38, 0)");
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(sp.x, sp.y, haloR, 0, Math.PI * 2);
  ctx.fill();

  // Charge progress arc hugging the growing sphere
  const arcR = size * 0.56;
  ctx.strokeStyle = "rgba(28, 25, 23, 0.55)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(sp.x, sp.y, arcR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = stats.chargeRatio >= 0.98 ? "#fef08a" : "#fb923c";
  ctx.lineWidth = 2.8;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(
    sp.x,
    sp.y,
    arcR,
    -Math.PI / 2,
    -Math.PI / 2 + Math.PI * 2 * stats.chargeRatio,
  );
  ctx.stroke();

  // Inward-spiraling sparks showing fire (and absorbed wisps) pouring in
  const sparkCount = 4 + charge.absorbedEchoCount * 2;
  for (let i = 0; i < sparkCount; i += 1) {
    const phase =
      (timeSeconds * (2.6 + charge.absorbedEchoCount * 0.3) + i / sparkCount) %
      1;
    const angle = timeSeconds * 3.2 + (i * Math.PI * 2) / sparkCount;
    const dist = size * (0.48 + (1 - phase) * 0.52);
    const sx = sp.x + Math.cos(angle) * dist;
    const sy = sp.y + Math.sin(angle) * dist;
    ctx.globalAlpha = Math.sin(phase * Math.PI) * 0.9;
    ctx.fillStyle = i % 2 === 0 ? "#fef08a" : "#f97316";
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(2.5, size * 0.055), 0, Math.PI * 2);
    ctx.fill();
  }

  // Hand-drawn rotating fire cannonball sprite
  ctx.globalAlpha = 1;
  const sprite = getEvolutionVfxImage(charge.spec.visualSlot);
  const drawSize = size * (0.96 + pulse * 0.06);
  ctx.translate(sp.x, sp.y);
  ctx.rotate(
    timeSeconds *
      (3.2 + stats.chargeRatio * 5.2 + charge.absorbedEchoCount * 0.6),
  );
  if (sprite) {
    ctx.drawImage(sprite, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
  } else {
    ctx.fillStyle = "#f97316";
    ctx.strokeStyle = "#451a03";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, drawSize * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Renders living Wildfire Phantoms hopping between enemies with electric
 * sky-blue / amber trails, ground shadows, parabolic lift, and the bespoke
 * `evo-wildfire-phantom` sprite.
 * @param ctx - Canvas 2D context
 * @param phantoms - Active hopping fire phantoms
 * @param camera - World camera projection
 * @param width - Viewport CSS width
 * @param height - Viewport CSS height
 * @param timeSeconds - Animation clock
 */
export function drawEvolutionFirePhantoms(
  ctx: CanvasRenderingContext2D,
  phantoms: readonly ActiveFirePhantom[],
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const ppu = camera.pixelsPerUnit * camera.zoom;
  for (const phantom of phantoms) {
    const sprite = getEvolutionVfxImage(phantom.vfx);
    const sp = worldToScreen(phantom.position, camera, width, height);
    if (sp.x < -90 || sp.x > width + 90 || sp.y < -90 || sp.y > height + 90) {
      continue;
    }
    const liftPx = phantom.visualHeight * ppu * 0.78;
    const size = Math.max(46, ppu * 1.35);
    const fade = Math.min(1, Math.max(0.3, phantom.remainingSeconds / 0.45));

    // Smooth parabolic comet ribbon tracing each trail sample's true arc height
    if (phantom.trail.length > 1) {
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (let i = 1; i < phantom.trail.length; i += 1) {
        const ptA = phantom.trail[i - 1];
        const ptB = phantom.trail[i];
        if (!ptA || !ptB) continue;
        const a = worldToScreen(ptA, camera, width, height);
        const b = worldToScreen(ptB, camera, width, height);
        const aY = a.y - ptA.h * ppu * 0.78 - size * 0.24;
        const bY = b.y - ptB.h * ppu * 0.78 - size * 0.24;
        const frac = i / phantom.trail.length;
        // Outer warm wildfire flame glow
        ctx.strokeStyle = "#f97316";
        ctx.globalAlpha = frac * 0.48 * fade;
        ctx.lineWidth = Math.max(4, frac * size * 0.34);
        ctx.beginPath();
        ctx.moveTo(a.x, aY);
        ctx.lineTo(b.x, bY);
        ctx.stroke();
        // Bright electric sky-blue inner streak
        ctx.strokeStyle = "#38bdf8";
        ctx.globalAlpha = frac * 0.8 * fade;
        ctx.lineWidth = Math.max(2, frac * size * 0.14);
        ctx.beginPath();
        ctx.moveTo(a.x, aY);
        ctx.lineTo(b.x, bY);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Grounded contact glow shrinking gently at hop apex
    const shadowScale = Math.max(0.45, 1 - phantom.visualHeight * 0.22);
    drawGroundGlow(
      ctx,
      sp.x,
      sp.y + 2,
      size * 0.56 * shadowScale,
      size * 0.28 * shadowScale,
      "249, 115, 22",
      0.44 * fade,
    );

    const drawY = sp.y - liftPx - size * 0.28;
    // Soft luminous halo behind the spirit so it reads clearly on every floor
    drawGroundGlow(
      ctx,
      sp.x,
      drawY,
      size * 0.62,
      size * 0.62,
      "56, 189, 248",
      (0.32 + Math.sin(timeSeconds * 10) * 0.06) * fade,
    );

    const hopProgress =
      phantom.hopDuration > 0.01
        ? Math.min(1, phantom.hopElapsed / phantom.hopDuration)
        : 0.5;
    // Gentle forward dive tilt that arcs up on launch and down toward the target
    const pitch = (hopProgress - 0.45) * 0.34 * phantom.facing;
    const stretch = 1 + Math.sin(hopProgress * Math.PI) * 0.08;
    ctx.save();
    ctx.translate(sp.x, drawY);
    ctx.rotate(pitch);
    ctx.scale(phantom.facing * stretch, 1 / stretch);
    ctx.globalAlpha = fade;
    if (sprite) {
      ctx.drawImage(sprite, -size * 0.5, -size * 0.5, size, size);
    } else {
      // Procedural blue-gold wildfire spirit fallback while loading
      ctx.fillStyle = "#38bdf8";
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fb923c";
      ctx.beginPath();
      ctx.arc(0, size * 0.04, size * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fef08a";
      ctx.beginPath();
      ctx.arc(size * 0.08, -size * 0.03, size * 0.07, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/**
 * Draws a crisp ground countdown ring and remaining hop pips around the
 * Wanderer while the manual Wildfire Flash (`flicker-strike`) recast window is
 * open so players know exactly how long they have before cooldown starts.
 * @param ctx - Canvas 2D context
 * @param burst - Active manual flicker-strike burst state
 * @param playerPos - Current player world position
 * @param camera - World camera transform
 * @param width - Viewport CSS width
 * @param height - Viewport CSS height
 * @param timeSeconds - Animation clock
 */
export function drawFlickerBurstIndicator(
  ctx: CanvasRenderingContext2D,
  burst: ActiveFlickerBurst,
  playerPos: GridPoint,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const sp = worldToScreen(playerPos, camera, width, height);
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const frac = Math.max(
    0,
    Math.min(1, burst.remainingSeconds / Math.max(0.05, burst.windowSeconds)),
  );
  const rx = Math.max(26, ppu * 0.78);
  const ry = rx * 0.56;
  const centerY = sp.y + 4;
  let arcColor = "#38bdf8";
  if (frac < 0.3) arcColor = "#ef4444";
  else if (frac < 0.55) arcColor = "#fbbf24";

  ctx.save();
  // Dark ink base track
  ctx.strokeStyle = "rgba(28, 25, 23, 0.72)";
  ctx.lineWidth = 5.4;
  ctx.beginPath();
  ctx.ellipse(sp.x, centerY, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Draining clockwise timer arc
  if (frac > 0.01) {
    const startAngle = -Math.PI / 2;
    const endAngle = startAngle + Math.PI * 2 * frac;
    ctx.lineCap = "round";
    ctx.strokeStyle = arcColor;
    ctx.lineWidth = 3.2;
    ctx.globalAlpha =
      frac < 0.3 ? 0.72 + Math.sin(timeSeconds * 24) * 0.25 : 0.96;
    ctx.beginPath();
    ctx.ellipse(sp.x, centerY, rx, ry, 0, startAngle, endAngle);
    ctx.stroke();
  }

  // Remaining hop pips arranged neatly along the lower rim
  const totalPips = Math.max(1, burst.maxHops);
  const pipRadius = Math.max(3.6, ppu * 0.09);
  const spacing = pipRadius * 2.75;
  const startX = sp.x - ((totalPips - 1) * spacing) / 2;
  const pipY = centerY + ry + pipRadius * 2.1;
  ctx.globalAlpha = 1;
  for (let i = 0; i < totalPips; i += 1) {
    const lit = i < burst.hopsRemaining;
    const px = startX + i * spacing;
    ctx.fillStyle = lit ? arcColor : "rgba(28, 25, 23, 0.55)";
    ctx.strokeStyle = "#1c1917";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(px, pipY, lit ? pipRadius : pipRadius * 0.75, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws the glowing volcanic ground seams beneath active Basalt Crown pillars.
 * @param ctx - Canvas 2D context
 * @param crowns - Active Basalt Crowns
 * @param camera - World camera transform
 * @param width - Viewport CSS width
 * @param height - Viewport CSS height
 * @param timeSeconds - Animation clock
 */
export function drawBasaltCrownsGround(
  ctx: CanvasRenderingContext2D,
  crowns: readonly ActiveBasaltCrown[],
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const ppu = camera.pixelsPerUnit * camera.zoom;
  for (const crown of crowns) {
    const fade =
      crown.remainingSeconds < BASALT_CROWN_SINK_DURATION_SECONDS
        ? Math.max(
            0,
            crown.remainingSeconds / BASALT_CROWN_SINK_DURATION_SECONDS,
          )
        : 1;
    const pulse = 0.5 + Math.sin(timeSeconds * 4.5 + crown.seed) * 0.5;
    for (const pillar of crown.pillars) {
      if (crown.elapsedSeconds < pillar.riseDelaySeconds) continue;
      const sp = worldToScreen(pillar.position, camera, width, height);
      if (
        sp.x < -200 ||
        sp.x > width + 200 ||
        sp.y < -200 ||
        sp.y > height + 200
      ) {
        continue;
      }
      const rx = ppu * (0.48 + pillar.heightScale * 0.24);
      const ry = rx * 0.42;
      ctx.save();
      ctx.globalAlpha = fade * (0.55 + pulse * 0.22 + pillar.fireFlash * 0.25);
      const glow = ctx.createRadialGradient(
        sp.x,
        sp.y,
        rx * 0.08,
        sp.x,
        sp.y,
        rx * 1.15,
      );
      glow.addColorStop(0, "rgba(251, 146, 60, 0.85)");
      glow.addColorStop(0.55, "rgba(234, 88, 12, 0.42)");
      glow.addColorStop(1, "rgba(124, 45, 18, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y, rx * 1.15, ry * 1.25, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#292524";
      ctx.strokeStyle = "#f97316";
      ctx.lineWidth = Math.max(1.5, ppu * 0.04);
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y, rx * 0.82, ry * 0.68, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}

/**
 * Draws one volcanic basalt spire of a Basalt Crown rising from the ground seam,
 * flaring its diamond ember core when firing, and sinking back into the earth.
 * @param ctx - Canvas 2D context
 * @param crown - Parent active Basalt Crown
 * @param pillar - Pillar descriptor (height scale, tilt, stagger, fire flash)
 * @param camera - World camera transform
 * @param width - Viewport CSS width
 * @param height - Viewport CSS height
 * @param timeSeconds - Animation clock
 */
export function drawBasaltCrownPillar(
  ctx: CanvasRenderingContext2D,
  crown: ActiveBasaltCrown,
  pillar: BasaltCrownPillar,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const sprite = getEvolutionVfxImage(crown.pillarVfx ?? "evo-basalt-pillar");
  if (!sprite) return;
  const elapsedAfterDelay = crown.elapsedSeconds - pillar.riseDelaySeconds;
  if (elapsedAfterDelay <= 0) return;

  const pt = worldToScreen(pillar.position, camera, width, height);
  if (pt.x < -280 || pt.x > width + 280 || pt.y < -420 || pt.y > height + 240) {
    return;
  }

  const ppu = camera.pixelsPerUnit * camera.zoom;
  const riseT = Math.min(
    1,
    elapsedAfterDelay / BASALT_CROWN_RISE_DURATION_SECONDS,
  );
  const riseEase = 1 - (1 - riseT) ** 3;
  const sinkT =
    crown.remainingSeconds < BASALT_CROWN_SINK_DURATION_SECONDS
      ? Math.min(
          1,
          1 - crown.remainingSeconds / BASALT_CROWN_SINK_DURATION_SECONDS,
        )
      : 0;
  const sinkEase = sinkT * sinkT;

  // Center pillar towers dramatically overhead; flanks step down cleanly like a crown.
  const baseW = ppu * 1.65 * (0.72 + pillar.heightScale * 0.28);
  const baseH = ppu * 2.35 * pillar.heightScale;
  const emergeOffsetY = (1 - riseEase) * baseH * 0.96;
  const sinkOffsetY = sinkEase * baseH * 0.98;
  const rumbleX =
    riseT < 1 || sinkT > 0
      ? Math.sin(timeSeconds * 58 + crown.seed + pillar.slotIndex * 2.3) *
        2.2 *
        (sinkT > 0 ? 1 - sinkT : 1 - riseT)
      : 0;
  const pulse =
    0.5 + Math.sin(timeSeconds * 4.2 + crown.seed + pillar.slotIndex) * 0.5;

  ctx.save();
  // Clip cleanly at the volcanic ground seam so the spire emerges from and sinks into the earth.
  ctx.beginPath();
  ctx.rect(
    pt.x - baseW * 1.5,
    pt.y - baseH * 1.55,
    baseW * 3,
    baseH * 1.55 + ppu * 0.14,
  );
  ctx.clip();

  ctx.globalAlpha = sinkT > 0 ? Math.max(0.28, 1 - sinkEase * 0.65) : 1;
  ctx.translate(pt.x + rumbleX, pt.y + emergeOffsetY + sinkOffsetY);
  ctx.rotate(pillar.tiltRad);

  // Pulsing ember glow at the upper diamond core (brightens sharply when firing a fireball).
  const coreY = -baseH * 0.68;
  const glowAlpha =
    (0.18 + pulse * 0.12 + pillar.fireFlash * 0.52) * (1 - sinkEase);
  const glowR = baseW * (0.58 + pillar.fireFlash * 0.36);
  const glow = ctx.createRadialGradient(0, coreY, glowR * 0.1, 0, coreY, glowR);
  glow.addColorStop(0, `rgba(254, 240, 138, ${glowAlpha})`);
  glow.addColorStop(0.5, `rgba(249, 115, 22, ${glowAlpha * 0.6})`);
  glow.addColorStop(1, "rgba(234, 88, 12, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, coreY, glowR, 0, Math.PI * 2);
  ctx.fill();

  // Draw the square 512x512 sprite stretched along the pillar's crown aspect so bottom sits on ground.
  const drawW = baseW * 1.68;
  const drawH = baseH * 1.04;
  ctx.drawImage(sprite, -drawW * 0.5, -drawH, drawW, drawH);

  ctx.restore();
}

/**
 * Draws a crisp golden-molten star impact crack decal expanding on touchdown.
 * Uses the hand-drawn `evo-starfall-crater` sprite when decoded with a clean
 * procedural star-crack fallback otherwise.
 */
export function drawStarfallImpactCrater(
  ctx: CanvasRenderingContext2D,
  sprite: CanvasImageSource | null,
  sp: GridPoint,
  radius: number,
  ppu: number,
  progress: number,
): void {
  const pop =
    progress < 0.14 ? 0.55 + (progress / 0.14) * 0.5 : 1.05 + progress * 0.12;
  const fade = progress < 0.55 ? 1 : Math.max(0, 1 - (progress - 0.55) / 0.45);
  const rx = Math.max(36, radius * ppu * 0.92 * pop);
  const ry = rx * 0.62;

  ctx.save();
  // Brief golden flash ring on impact
  if (progress < 0.25) {
    const flashT = progress / 0.25;
    ctx.globalAlpha = (1 - flashT) * 0.72;
    ctx.strokeStyle = "#fef08a";
    ctx.lineWidth = Math.max(2, (1 - flashT) * ppu * 0.16);
    ctx.beginPath();
    ctx.ellipse(
      sp.x,
      sp.y,
      rx * (0.45 + flashT * 0.75),
      ry * (0.45 + flashT * 0.75),
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
  }

  ctx.globalAlpha = fade * 0.92;
  if (sprite) {
    ctx.drawImage(sprite, sp.x - rx, sp.y - ry, rx * 2, ry * 2);
  } else {
    drawProceduralStarCrack(ctx, sp.x, sp.y, rx * 0.85, ry * 0.85, 0);
  }
  ctx.restore();
}

/** Draws a procedural star-shaped cracked crater fallback while the PNG decodes. */
function drawProceduralStarCrack(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  seed: number,
): void {
  ctx.save();
  ctx.fillStyle = "rgba(28, 25, 23, 0.78)";
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx * 0.78, ry * 0.72, 0, 0, Math.PI * 2);
  ctx.fill();

  const spokes = 5;
  ctx.lineCap = "round";
  for (let i = 0; i < spokes; i += 1) {
    const ang = (i / spokes) * Math.PI * 2 + seed * 0.6;
    const midR = 0.52;
    const tipX = cx + Math.cos(ang) * rx;
    const tipY = cy + Math.sin(ang) * ry;
    const midX = cx + Math.cos(ang + 0.16) * rx * midR;
    const midY = cy + Math.sin(ang + 0.16) * ry * midR;
    ctx.strokeStyle = "#1c1917";
    ctx.lineWidth = Math.max(3, rx * 0.08);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(midX, midY);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = Math.max(1.4, rx * 0.036);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(midX, midY);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws the streaking falling-star impact burst (`evo-starfall-comet`) slamming
 * down into the ground point and flaring out into golden-blue sparks.
 */
export function drawStarfallImpactComet(
  ctx: CanvasRenderingContext2D,
  sprite: CanvasImageSource | null,
  sp: GridPoint,
  radius: number,
  ppu: number,
  progress: number,
): void {
  const dropT = Math.min(1, progress / 0.34);
  const fade = progress < 0.45 ? 1 : Math.max(0, 1 - (progress - 0.45) / 0.55);
  const size = Math.max(44, radius * ppu * 1.15);

  ctx.save();
  // Diagonal falling comet tail sweeping into ground during early frames
  if (progress < 0.42) {
    const startX = sp.x - ppu * 2.2 * (1 - dropT);
    const startY = sp.y - ppu * 3.6 * (1 - dropT);
    ctx.globalAlpha = fade * (1 - progress * 1.2);
    if (sprite) {
      ctx.drawImage(
        sprite,
        startX - size * 0.55,
        startY - size * 0.65,
        size * 1.1,
        size * 1.1,
      );
    } else {
      ctx.fillStyle = "#fbbf24";
      ctx.beginPath();
      ctx.arc(startX, startY, size * 0.24, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Impact shock ring & radiant amber-blue burst
  const ringT = Math.min(1, progress / 0.72);
  ctx.globalAlpha = (1 - ringT) * 0.85;
  ctx.strokeStyle = "#fde047";
  ctx.lineWidth = Math.max(2, (1 - ringT) * ppu * 0.14);
  ctx.beginPath();
  ctx.ellipse(
    sp.x,
    sp.y,
    radius * ppu * (0.28 + ringT * 0.88),
    radius * ppu * (0.18 + ringT * 0.54),
    0,
    0,
    Math.PI * 2,
  );
  ctx.stroke();

  if (ringT < 0.75) {
    ctx.globalAlpha = (1 - ringT / 0.75) * 0.65;
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = Math.max(1.5, (1 - ringT) * ppu * 0.08);
    ctx.beginPath();
    ctx.ellipse(
      sp.x,
      sp.y,
      radius * ppu * (0.18 + ringT * 0.65),
      radius * ppu * (0.12 + ringT * 0.4),
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws the cracked stone ground decals and Geo Behemoth-style dotted clockwise
 * countdown rings beneath all active grounded Starfall stars.
 * @param ctx - Canvas 2D context
 * @param stars - Active fallen stars
 * @param camera - World camera transform
 * @param width - Viewport CSS width
 * @param height - Viewport CSS height
 * @param timeSeconds - Animation clock
 * @param highlightStarId - Optional ID of the nearest star `Space` will snap to
 */
export function drawFallenStarsGround(
  ctx: CanvasRenderingContext2D,
  stars: readonly ActiveFallenStar[],
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
  highlightStarId?: string,
): void {
  const ppu = camera.pixelsPerUnit * camera.zoom;
  for (const star of stars) {
    const craterSprite = getEvolutionVfxImage(
      star.craterVfx ?? "evo-starfall-crater",
    );
    const sp = worldToScreen(star.position, camera, width, height);
    if (
      sp.x < -200 ||
      sp.x > width + 200 ||
      sp.y < -200 ||
      sp.y > height + 200
    ) {
      continue;
    }
    const fadeAlpha =
      star.remainingSeconds < FALLEN_STAR_FADE_SECONDS
        ? Math.max(0, star.remainingSeconds / FALLEN_STAR_FADE_SECONDS)
        : 1;
    const isHighlighted = star.id === highlightStarId;
    const size = Math.max(42, star.radius * star.scale * ppu * 2.05);
    const craterRx = size * 0.66;
    const craterRy = size * 0.41;
    const ringCenterY = sp.y + ppu * 0.06;

    ctx.save();
    // Persistent star-shaped crack decal anchored under the fallen star
    ctx.globalAlpha = 0.88 * fadeAlpha;
    if (craterSprite) {
      ctx.drawImage(
        craterSprite,
        sp.x - craterRx,
        ringCenterY - craterRy,
        craterRx * 2,
        craterRy * 2,
      );
    } else {
      drawProceduralStarCrack(
        ctx,
        sp.x,
        ringCenterY,
        craterRx * 0.86,
        craterRy * 0.86,
        star.craterSeed,
      );
    }

    // Subtle soft amber glow bed
    const pulse = 0.5 + Math.sin(timeSeconds * 4.5 + star.craterSeed) * 0.5;
    const glow = ctx.createRadialGradient(
      sp.x,
      ringCenterY,
      craterRx * 0.08,
      sp.x,
      ringCenterY,
      craterRx * 0.92,
    );
    glow.addColorStop(
      0,
      `rgba(253, 224, 71, ${(0.32 + pulse * 0.16 + star.pulseTimer * 0.35) * fadeAlpha})`,
    );
    glow.addColorStop(
      0.55,
      `rgba(249, 115, 22, ${(0.18 + pulse * 0.08) * fadeAlpha})`,
    );
    glow.addColorStop(1, "rgba(249, 115, 22, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.ellipse(
      sp.x,
      ringCenterY,
      craterRx * 0.92,
      craterRy * 0.95,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    // Geo Behemoth-style dotted clockwise countdown ring sweeping amber -> orange -> red
    const totalDuration = Math.max(0.01, star.durationSeconds);
    const countdownFrac = Math.min(
      1,
      Math.max(0, star.remainingSeconds / totalDuration),
    );
    const ringRx = size * 0.52;
    const ringRy = size * 0.31;
    ctx.setLineDash([6, 7]);
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(28, 25, 23, 0.72)";
    ctx.lineWidth = 5.4;
    ctx.globalAlpha = 0.72 * fadeAlpha;
    ctx.beginPath();
    ctx.ellipse(sp.x, ringCenterY, ringRx, ringRy, 0, 0, Math.PI * 2);
    ctx.stroke();

    if (countdownFrac > 0.01) {
      const startAngle = -Math.PI / 2;
      const endAngle = startAngle + Math.PI * 2 * countdownFrac;
      const arcColor =
        countdownFrac < 0.2
          ? "#ef4444"
          : countdownFrac < 0.35
            ? "#fb923c"
            : "#fbbf24";
      ctx.strokeStyle = "rgba(28, 25, 23, 0.84)";
      ctx.lineWidth = 7.4;
      ctx.globalAlpha = 0.85 * fadeAlpha;
      ctx.beginPath();
      ctx.ellipse(sp.x, ringCenterY, ringRx, ringRy, 0, startAngle, endAngle);
      ctx.stroke();

      ctx.strokeStyle = arcColor;
      ctx.lineWidth = 4.6;
      ctx.globalAlpha = 0.96 * fadeAlpha;
      ctx.beginPath();
      ctx.ellipse(sp.x, ringCenterY, ringRx, ringRy, 0, startAngle, endAngle);
      ctx.stroke();

      // Glowing leading-edge pip matching Geo Behemoth's boulder ring
      ctx.setLineDash([]);
      ctx.fillStyle = "#fef9c3";
      ctx.strokeStyle = "#1c1917";
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = fadeAlpha;
      ctx.beginPath();
      ctx.arc(
        sp.x + Math.cos(endAngle) * ringRx,
        ringCenterY + Math.sin(endAngle) * ringRy,
        4.6,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Crisp sky-blue/gold target beacon on the nearest star Space will hop to!
    if (isHighlighted) {
      const beaconPulse = 0.5 + Math.sin(timeSeconds * 8) * 0.5;
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2.6;
      ctx.globalAlpha = (0.55 + beaconPulse * 0.38) * fadeAlpha;
      ctx.beginPath();
      ctx.ellipse(
        sp.x,
        ringCenterY,
        ringRx * (1.18 + beaconPulse * 0.08),
        ringRy * (1.18 + beaconPulse * 0.08),
        0,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
    }

    // Expanding golden ring when hero lands on this star
    if (star.pulseTimer > 0) {
      const pt = 1 - Math.min(1, star.pulseTimer / 0.6);
      ctx.strokeStyle = "#fef08a";
      ctx.lineWidth = Math.max(2, (1 - pt) * 6);
      ctx.globalAlpha = (1 - pt) * 0.9;
      ctx.beginPath();
      ctx.ellipse(
        sp.x,
        ringCenterY,
        ringRx * (0.65 + pt * 0.95),
        ringRy * (0.65 + pt * 0.95),
        0,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
    }
    ctx.restore();
  }
}

/**
 * Draws one embedded upright fallen Starfall star monument on the depth-sorted actor plane.
 * @param ctx - Canvas 2D context
 * @param star - Active fallen star descriptor
 * @param camera - World camera transform
 * @param width - Viewport CSS width
 * @param height - Viewport CSS height
 * @param timeSeconds - Animation clock
 */
export function drawFallenStar(
  ctx: CanvasRenderingContext2D,
  star: ActiveFallenStar,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const sp = worldToScreen(star.position, camera, width, height);
  if (sp.x < -160 || sp.x > width + 160 || sp.y < -160 || sp.y > height + 160) {
    return;
  }
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const sprite = getEvolutionVfxImage(star.visualSlot ?? "evo-starfall-star");
  const riseT = Math.min(1, star.elapsedSeconds / FALLEN_STAR_RISE_SECONDS);
  const riseEase = 1 - (1 - riseT) ** 3;
  const sinkT =
    star.remainingSeconds < FALLEN_STAR_FADE_SECONDS
      ? 1 - Math.max(0, star.remainingSeconds / FALLEN_STAR_FADE_SECONDS)
      : 0;
  const size = Math.max(40, star.radius * star.scale * ppu * 1.58);
  const pulseBob = Math.sin(timeSeconds * 3.6 + star.craterSeed) * ppu * 0.03;
  const hopBump =
    star.pulseTimer > 0 ? Math.sin(star.pulseTimer * 18) * 0.08 : 0;
  const scalePop = (0.78 + riseEase * 0.22 + hopBump) * (1 - sinkT * 0.28);
  const sinkOffsetY = sinkT * size * 0.35;

  ctx.save();
  ctx.globalAlpha = 1 - sinkT * 0.85;
  ctx.translate(sp.x, sp.y + ppu * 0.08 + pulseBob + sinkOffsetY);
  ctx.rotate(star.rotationRad);
  ctx.scale(scalePop, scalePop);

  // Subtle glowing aura right behind the star's core
  const glowR = size * (0.48 + star.pulseTimer * 0.22);
  const glow = ctx.createRadialGradient(
    0,
    -size * 0.48,
    glowR * 0.08,
    0,
    -size * 0.48,
    glowR,
  );
  glow.addColorStop(0, `rgba(254, 249, 195, ${0.42 + star.pulseTimer * 0.35})`);
  glow.addColorStop(0.55, "rgba(251, 146, 60, 0.18)");
  glow.addColorStop(1, "rgba(56, 189, 248, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, -size * 0.48, glowR, 0, Math.PI * 2);
  ctx.fill();

  if (sprite) {
    ctx.drawImage(sprite, -size * 0.5, -size * 0.79, size, size);
  } else {
    // Crisp golden 4-point star fallback while PNG decodes
    const cy = -size * 0.48;
    const outer = size * 0.42;
    const inner = size * 0.16;
    ctx.fillStyle = "#facc15";
    ctx.strokeStyle = "#1c1917";
    ctx.lineWidth = Math.max(2, ppu * 0.05);
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const r = i % 2 === 0 ? outer : inner;
      const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws the blazing telegraph drop comet (while calling a fresh star down) and
 * the golden-blue comet trail arc (while Starfall Striker hops onto a star).
 * @param ctx - Canvas 2D context
 * @param hop - Active Starfall hop state
 * @param camera - World camera transform
 * @param width - Viewport CSS width
 * @param height - Viewport CSS height
 * @param timeSeconds - Animation clock
 */
export function drawStarfallHopOverlay(
  ctx: CanvasRenderingContext2D,
  hop: ActiveStarfallHop | undefined,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  if (!hop) return;
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const targetSp = worldToScreen(hop.target, camera, width, height);
  const duration = Math.max(0.05, hop.phaseDurationSeconds);
  const progress = Math.max(0, Math.min(1, 1 - hop.timerSeconds / duration));

  ctx.save();
  if (hop.phase === "calling-star") {
    const rx = Math.max(30, hop.landingRadius * ppu * 0.85);
    const ry = rx * 0.56;
    // Tightening golden bullseye ring on the target crash site
    ctx.strokeStyle = "rgba(28, 25, 23, 0.72)";
    ctx.lineWidth = 5;
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.ellipse(targetSp.x, targetSp.y, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = progress > 0.72 ? "#fef08a" : "#f97316";
    ctx.lineWidth = 2.8;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    ctx.ellipse(targetSp.x, targetSp.y, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    const shrink = 1 - progress * 0.72;
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 2.2;
    ctx.globalAlpha = 0.5 + Math.sin(timeSeconds * 16) * 0.25;
    ctx.beginPath();
    ctx.ellipse(
      targetSp.x,
      targetSp.y,
      rx * shrink,
      ry * shrink,
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();

    // Falling blazing comet hurtling straight down from the sky!
    const fallEase = progress * progress;
    const cometX = targetSp.x - ppu * 2.1 * (1 - fallEase);
    const cometY = targetSp.y - ppu * 6.8 * (1 - fallEase);
    const cometSize = Math.max(58, ppu * 2.05);
    const cometSprite = getEvolutionVfxImage("evo-starfall-comet");
    ctx.globalAlpha = 1;
    if (cometSprite) {
      ctx.drawImage(
        cometSprite,
        cometX - cometSize * 0.62,
        cometY - cometSize * 0.62,
        cometSize,
        cometSize,
      );
    } else {
      ctx.fillStyle = "#fde047";
      ctx.strokeStyle = "#ea580c";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cometX, cometY, cometSize * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else {
    // Blazing comet arc trailing behind the hero during `"hopping"`!
    const fromSp = worldToScreen(hop.from, camera, width, height);
    const midX = (fromSp.x + targetSp.x) * 0.5;
    const midY = (fromSp.y + targetSp.y) * 0.5 - hop.peakHeight * ppu * 1.15;
    ctx.lineCap = "round";
    ctx.globalAlpha = 0.72 * (1 - progress * 0.35);
    ctx.strokeStyle = "#f97316";
    ctx.lineWidth = Math.max(4, ppu * 0.22);
    ctx.beginPath();
    ctx.moveTo(fromSp.x, fromSp.y);
    ctx.quadraticCurveTo(midX, midY, targetSp.x, targetSp.y);
    ctx.stroke();

    ctx.globalAlpha = 0.9 * (1 - progress * 0.35);
    ctx.strokeStyle = "#fef08a";
    ctx.lineWidth = Math.max(2, ppu * 0.09);
    ctx.beginPath();
    ctx.moveTo(fromSp.x, fromSp.y);
    ctx.quadraticCurveTo(midX, midY, targetSp.x, targetSp.y);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws the ground layer for all active Ember Archmage firestorms:
 * the massive rotating arcane rune sigil circle following the caster, subtle ember heat glow,
 * and tightening target rings / shadows under every spinning fireball plummeting from above.
 * @param ctx - Canvas 2D rendering context
 * @param firestorms - Active firestorm states
 * @param camera - Active follow camera
 * @param width - Viewport width in CSS pixels
 * @param height - Viewport height in CSS pixels
 * @param timeSeconds - Elapsed animation time in seconds
 */
export function drawArchmageFirestormsGround(
  ctx: CanvasRenderingContext2D,
  firestorms: readonly ActiveFirestorm[],
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  if (firestorms.length === 0) return;
  const ppu = camera.pixelsPerUnit * camera.zoom;

  for (const storm of firestorms) {
    const circleSprite = getEvolutionVfxImage(
      storm.circleVfx ?? "evo-archmage-circle",
    );
    const sp = worldToScreen(storm.center, camera, width, height);
    const rx = storm.radius * ppu;
    const ry = rx * 0.72;
    const openT = Math.min(1, storm.elapsedSeconds / 0.28);
    const openEase = 1 - (1 - openT) ** 3;
    const fadeOut = Math.min(1, storm.remainingSeconds / 0.45);
    const alpha = openEase * fadeOut;
    if (alpha <= 0.01) continue;

    // Spin speed escalates visibly with consumed Ember Wisps!
    const spinSpeed = 0.42 + storm.consumedEchoCount * 0.14;
    const rot = timeSeconds * spinSpeed;
    const pulse = 0.88 + Math.sin(timeSeconds * 6.5) * 0.12;

    // Warm crimson-amber ground glow bed across the wide storm footprint.
    drawGroundGlow(
      ctx,
      sp.x,
      sp.y,
      rx * 1.06 * openEase,
      ry * 1.06 * openEase,
      "234, 88, 12",
      0.24 * alpha * pulse,
    );
    drawGroundGlow(
      ctx,
      sp.x,
      sp.y,
      rx * 0.65 * openEase,
      ry * 0.65 * openEase,
      "253, 224, 71",
      0.16 * alpha * pulse,
    );

    ctx.save();
    ctx.translate(sp.x, sp.y);
    ctx.scale(1, 0.72);
    ctx.globalAlpha = 0.82 * alpha * pulse;
    if (circleSprite) {
      const size = rx * 2.15 * openEase;
      ctx.save();
      ctx.rotate(rot);
      ctx.drawImage(circleSprite, -size * 0.5, -size * 0.5, size, size);
      ctx.restore();
    } else {
      // Crisp procedural arcane mandala fallback while sprite decodes.
      ctx.save();
      ctx.rotate(rot);
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = Math.max(3, ppu * 0.09);
      ctx.beginPath();
      ctx.arc(0, 0, rx * openEase, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "#dc2626";
      ctx.lineWidth = Math.max(2, ppu * 0.05);
      ctx.setLineDash([16, 12]);
      ctx.beginPath();
      ctx.arc(0, 0, rx * 0.88 * openEase, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
    // Secondary crisp sapphire-blue outer arcane shimmer ring when Wisps empower the storm.
    if (storm.consumedEchoCount > 0) {
      ctx.save();
      ctx.rotate(-rot * 1.35);
      ctx.globalAlpha =
        Math.min(0.65, 0.25 + storm.consumedEchoCount * 0.08) * alpha;
      ctx.strokeStyle = "#60a5fa";
      ctx.lineWidth = Math.max(2, ppu * 0.05);
      ctx.setLineDash([20, 18]);
      ctx.beginPath();
      ctx.arc(0, 0, rx * 1.03 * openEase, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
    ctx.restore();

    // Draw tightening impact preview rings & growing shadows for every falling fireball.
    for (const meteor of storm.meteors) {
      const pose = evaluateFirestormMeteorPose(meteor);
      const mp = worldToScreen(meteor.targetPos, camera, width, height);
      const mr = meteor.impactRadius * ppu;
      const mry = mr * 0.72;
      const tighten = 1.45 - pose.t * 0.45;
      ctx.save();
      // Growing dark scorching shadow directly underneath the incoming fireball.
      ctx.globalAlpha = (0.14 + pose.t * 0.34) * fadeOut;
      ctx.fillStyle = "#1c1917";
      ctx.beginPath();
      ctx.ellipse(
        mp.x,
        mp.y,
        mr * (0.28 + pose.t * 0.56),
        mry * (0.28 + pose.t * 0.56),
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      // Glowing outer bullseye ring contracting toward touchdown.
      ctx.globalAlpha = (0.35 + pose.t * 0.55) * fadeOut;
      ctx.strokeStyle = pose.t > 0.72 ? "#fef08a" : "#f97316";
      ctx.lineWidth = Math.max(1.8, 2.2 + pose.t * 2.2);
      ctx.beginPath();
      ctx.ellipse(mp.x, mp.y, mr * tighten, mry * tighten, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }
}

/**
 * Draws the overhead layer for all active Ember Archmage firestorms:
 * blazing curved meteor tails and vigorously spinning hand-drawn fireballs plummeting down
 * over characters and enemies.
 * @param ctx - Canvas 2D rendering context
 * @param firestorms - Active firestorm states
 * @param camera - Active follow camera
 * @param width - Viewport width in CSS pixels
 * @param height - Viewport height in CSS pixels
 * @param timeSeconds - Elapsed animation time in seconds
 */
export function drawArchmageFirestormsOverhead(
  ctx: CanvasRenderingContext2D,
  firestorms: readonly ActiveFirestorm[],
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  if (firestorms.length === 0) return;
  const ppu = camera.pixelsPerUnit * camera.zoom;

  for (const storm of firestorms) {
    const fireballSprite = getEvolutionVfxImage(
      storm.projectileVfx ?? "evo-archmage-fireball",
    );
    for (const meteor of storm.meteors) {
      const pose = evaluateFirestormMeteorPose(meteor);
      const sx = worldToScreen({ x: pose.x, y: pose.y }, camera, width, height);
      const py = sx.y - pose.h * ppu * 1.1;

      // Blazing multi-band flame ribbon tail tracing recent sky positions.
      if (meteor.trail.length >= 2) {
        ctx.save();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        for (let i = 1; i < meteor.trail.length; i += 1) {
          const prev = meteor.trail[i - 1];
          const curr = meteor.trail[i];
          if (!prev || !curr) continue;
          const p0 = worldToScreen(
            { x: prev.x, y: prev.y },
            camera,
            width,
            height,
          );
          const p1 = worldToScreen(
            { x: curr.x, y: curr.y },
            camera,
            width,
            height,
          );
          const f = i / meteor.trail.length;
          ctx.globalAlpha = f * 0.55;
          ctx.strokeStyle = i % 2 === 0 ? "#ea580c" : "#38bdf8";
          ctx.lineWidth = Math.max(2, ppu * 0.34 * f * meteor.visualScale);
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y - prev.h * ppu * 1.1);
          ctx.lineTo(p1.x, p1.y - curr.h * ppu * 1.1);
          ctx.stroke();

          ctx.globalAlpha = f * 0.78;
          ctx.strokeStyle = "#fde047";
          ctx.lineWidth = Math.max(1.2, ppu * 0.14 * f * meteor.visualScale);
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y - prev.h * ppu * 1.1);
          ctx.lineTo(p1.x, p1.y - curr.h * ppu * 1.1);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Soft bright heat halo surrounding the spinning fireball.
      const size = Math.max(
        34,
        ppu * 1.48 * meteor.visualScale * (0.9 + pose.t * 0.25),
      );
      ctx.save();
      ctx.translate(sx.x, py);
      const glow = ctx.createRadialGradient(
        0,
        0,
        size * 0.08,
        0,
        0,
        size * 0.62,
      );
      glow.addColorStop(0, "rgba(255, 251, 200, 0.85)");
      glow.addColorStop(0.45, "rgba(249, 115, 22, 0.45)");
      glow.addColorStop(1, "rgba(234, 88, 12, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.62, 0, Math.PI * 2);
      ctx.fill();

      // Rotate vigorously so the fireball visibly spins down from the sky!
      ctx.rotate(meteor.spinRad + Math.sin(timeSeconds * 8) * 0.05);
      if (fireballSprite) {
        ctx.drawImage(fireballSprite, -size * 0.5, -size * 0.5, size, size);
      } else {
        // Clean procedural spinning pinwheel fireball fallback.
        const coreR = size * 0.26;
        ctx.fillStyle = "#ea580c";
        ctx.strokeStyle = "#263349";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, coreR * 1.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        for (let arm = 0; arm < 3; arm += 1) {
          const a = (arm * Math.PI * 2) / 3;
          ctx.fillStyle = arm === 0 ? "#60a5fa" : "#fde047";
          ctx.beginPath();
          ctx.ellipse(
            Math.cos(a) * coreR * 0.9,
            Math.sin(a) * coreR * 0.9,
            coreR * 0.55,
            coreR * 0.26,
            a + 0.55,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
        ctx.fillStyle = "#fef9c3";
        ctx.beginPath();
        ctx.arc(0, 0, coreR * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
}
