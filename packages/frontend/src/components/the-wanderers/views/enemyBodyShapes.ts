import type { EnemyBodyShape } from "../logic/enemyLab";
import type { GridPoint } from "../logic/wandererSimulation";

/**
 * Draws hand-illustrated sketchbook silhouettes for the 11 extended Enemy Lab
 * monster families (`beetle`, `spider`, `mushroom`, `skeleton`, `floating-eye`,
 * `crystal`, `bat`, `cultist`, `mimic-chest`, `burrower-worm`, `crab`).
 * Returns `false` for the 3 core region shapes (`slime`, `sprite`, `golem`) so
 * `gameplayCanvasRenderer` draws them with its original body routine.
 * @param ctx - 2D canvas context
 * @param shape - Selected monster body shape
 * @param facing - Horizontal facing (`-1` left, `1` right)
 * @param sp - Screen-space anchor point (feet/base)
 * @param r - Scaled body radius in pixels
 * @param bounce - Idle bounce offset in pixels
 * @param timeSeconds - Elapsed animation time in seconds
 * @param fill - Primary fill color (already flash/status-tinted)
 * @param isFlashing - True during peak white hit-flash frame
 * @param isDisguised - True when an `ambush-mimic` is dormant/closed
 * @returns `true` if this helper drew the shape, `false` to fall back
 */
export function drawExtendedEnemyShape(
  ctx: CanvasRenderingContext2D,
  shape: EnemyBodyShape,
  facing: -1 | 1,
  sp: GridPoint,
  r: number,
  bounce: number,
  timeSeconds: number,
  fill: string,
  isFlashing: boolean,
  isDisguised = false,
): boolean {
  if (shape === "slime" || shape === "sprite" || shape === "golem") {
    return false;
  }

  ctx.strokeStyle = "#263349";
  ctx.lineWidth = 2.2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (shape === "beetle") {
    const cy = sp.y - r * 0.56 - bounce * 0.35;
    const skitter = Math.sin(timeSeconds * 14) * 3.5;
    // 6 skittering insect legs
    for (const side of [-1, 1] as const) {
      for (let i = -1; i <= 1; i += 1) {
        const legSwing = (i % 2 === 0 ? 1 : -1) * skitter * side;
        ctx.beginPath();
        ctx.moveTo(sp.x + side * r * 0.65, cy + i * r * 0.25);
        ctx.lineTo(sp.x + side * r * 1.18, cy + i * r * 0.35 + legSwing);
        ctx.lineTo(sp.x + side * r * 1.28, sp.y + 1 + legSwing * 0.5);
        ctx.stroke();
      }
    }
    // Mandibles
    ctx.fillStyle = "#fef3c7";
    const mx = sp.x + facing * r * 0.85;
    ctx.beginPath();
    ctx.moveTo(mx, cy - 3);
    ctx.lineTo(mx + facing * r * 0.42, cy - r * 0.22);
    ctx.lineTo(mx + facing * r * 0.22, cy + 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Domed carapace shell with wing seam
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(sp.x, cy, r * 0.98, r * 0.68, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (!isFlashing) {
      ctx.beginPath();
      ctx.moveTo(sp.x - facing * r * 0.85, cy);
      ctx.lineTo(sp.x + facing * r * 0.35, cy);
      ctx.stroke();
      // Antennae + eyes
      ctx.beginPath();
      ctx.moveTo(sp.x + facing * r * 0.65, cy - r * 0.38);
      ctx.quadraticCurveTo(
        sp.x + facing * r * 1.1,
        cy - r * 0.95,
        sp.x + facing * r * 1.2,
        cy - r * 0.72,
      );
      ctx.stroke();
      ctx.fillStyle = "#fef08a";
      ctx.beginPath();
      ctx.arc(sp.x + facing * r * 0.55, cy - r * 0.2, 3.2, 0, Math.PI * 2);
      ctx.arc(sp.x + facing * r * 0.55, cy + r * 0.16, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    return true;
  }

  if (shape === "spider") {
    const cy = sp.y - r * 0.62 - bounce * 0.4;
    const skitter = Math.sin(timeSeconds * 16) * 4;
    // 8 bent arachnid legs
    for (const side of [-1, 1] as const) {
      for (let i = 0; i < 4; i += 1) {
        const spread = (i - 1.5) * 0.36;
        const wiggle = (i % 2 === 0 ? 1 : -1) * skitter;
        ctx.beginPath();
        ctx.moveTo(sp.x + side * r * 0.45, cy + spread * r * 0.5);
        ctx.lineTo(
          sp.x + side * r * 1.1,
          cy - r * 0.45 + spread * r * 0.6 + wiggle,
        );
        ctx.lineTo(sp.x + side * r * 1.38, sp.y + 2 + spread * r * 0.4);
        ctx.stroke();
      }
    }
    // Bulbous abdomen + compact head
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(sp.x - facing * r * 0.38, cy - r * 0.12, r * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(sp.x + facing * r * 0.36, cy + r * 0.08, r * 0.44, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (!isFlashing) {
      // Cluster of 4 glowing eyes
      ctx.fillStyle = "#fef08a";
      for (const [ox, oy, rad] of [
        [0.52, -0.05, 2.8],
        [0.52, 0.18, 2.8],
        [0.36, -0.14, 2.0],
        [0.36, 0.26, 2.0],
      ] as const) {
        ctx.beginPath();
        ctx.arc(sp.x + facing * r * ox, cy + r * oy, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return true;
  }

  if (shape === "mushroom") {
    const stemTop = sp.y - r * 0.72 - bounce * 0.45;
    // Stubby cream stem
    ctx.fillStyle = isFlashing ? "#ffffff" : "#fef3c7";
    ctx.beginPath();
    ctx.roundRect(sp.x - r * 0.42, stemTop, r * 0.84, r * 0.76, 8);
    ctx.fill();
    ctx.stroke();
    // Broad dome mushroom cap
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(sp.x, stemTop + 2, r * 1.05, r * 0.68, 0, Math.PI, 0);
    ctx.quadraticCurveTo(
      sp.x,
      stemTop + r * 0.22,
      sp.x - r * 1.05,
      stemTop + 2,
    );
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (!isFlashing) {
      // Cap spots
      ctx.fillStyle = "#fffaf0";
      ctx.beginPath();
      ctx.arc(sp.x - r * 0.48, stemTop - r * 0.26, r * 0.18, 0, Math.PI * 2);
      ctx.arc(sp.x + r * 0.36, stemTop - r * 0.34, r * 0.15, 0, Math.PI * 2);
      ctx.arc(sp.x + r * 0.02, stemTop - r * 0.46, r * 0.12, 0, Math.PI * 2);
      ctx.fill();
      // Grumpy eyes on stem
      ctx.fillStyle = "#263349";
      const ex = sp.x + facing * 3;
      ctx.beginPath();
      ctx.arc(ex - 5, stemTop + r * 0.38, 2.5, 0, Math.PI * 2);
      ctx.arc(ex + 5, stemTop + r * 0.38, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    return true;
  }

  if (shape === "skeleton") {
    const cy = sp.y - r * 0.92 - bounce * 0.4;
    // Ribcage torso
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(sp.x - r * 0.42, cy + r * 0.15, r * 0.84, r * 0.72, 6);
    ctx.fill();
    ctx.stroke();
    // Skull cranium
    ctx.fillStyle = isFlashing ? "#ffffff" : "#f8fafc";
    ctx.beginPath();
    ctx.arc(sp.x, cy - r * 0.18, r * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Jaw
    ctx.beginPath();
    ctx.roundRect(sp.x - r * 0.34, cy + r * 0.18, r * 0.68, r * 0.3, 4);
    ctx.fill();
    ctx.stroke();
    if (!isFlashing) {
      // Hollow dark eye sockets + glowing pupils
      ctx.fillStyle = "#1e293b";
      const ex = sp.x + facing * 3.5;
      ctx.beginPath();
      ctx.arc(ex - 6, cy - r * 0.2, 4.4, 0, Math.PI * 2);
      ctx.arc(ex + 6, cy - r * 0.2, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(ex - 6, cy - r * 0.2, 1.8, 0, Math.PI * 2);
      ctx.arc(ex + 6, cy - r * 0.2, 1.8, 0, Math.PI * 2);
      ctx.fill();
      // Rib bars
      ctx.strokeStyle = "#f8fafc";
      ctx.lineWidth = 2;
      for (const ry of [0.58, 0.74]) {
        ctx.beginPath();
        ctx.moveTo(sp.x - r * 0.28, cy + r * ry);
        ctx.lineTo(sp.x + r * 0.28, cy + r * ry);
        ctx.stroke();
      }
    }
    return true;
  }

  if (shape === "floating-eye") {
    const hover = Math.sin(timeSeconds * 4.5) * 4;
    const cy = sp.y - r * 1.05 + hover;
    // Little trailing tentacles underneath
    ctx.strokeStyle = fill;
    ctx.lineWidth = 3;
    for (let i = -1; i <= 1; i += 1) {
      const sway = Math.sin(timeSeconds * 6 + i * 1.4) * 4;
      ctx.beginPath();
      ctx.moveTo(sp.x + i * r * 0.35, cy + r * 0.65);
      ctx.quadraticCurveTo(
        sp.x + i * r * 0.4 + sway,
        cy + r * 1.05,
        sp.x + i * r * 0.25 - sway,
        cy + r * 1.28,
      );
      ctx.stroke();
    }
    // Outer sclera orb
    ctx.strokeStyle = "#263349";
    ctx.lineWidth = 2.4;
    ctx.fillStyle = isFlashing ? "#ffffff" : "#fffdf8";
    ctx.beginPath();
    ctx.arc(sp.x, cy, r * 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (!isFlashing) {
      // Colored iris + dark pupil tracking facing direction
      const ix = sp.x + facing * r * 0.26;
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(ix, cy, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.arc(ix + facing * 2, cy, r * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ix - 3, cy - 3, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    return true;
  }

  if (shape === "crystal") {
    const hover = Math.sin(timeSeconds * 3.8) * 4;
    const cy = sp.y - r * 1.05 + hover;
    // Orbiting mini crystal shards
    if (!isFlashing) {
      ctx.fillStyle = "#e0f2fe";
      for (let i = 0; i < 3; i += 1) {
        const a = timeSeconds * 2.4 + (i * Math.PI * 2) / 3;
        const ox = sp.x + Math.cos(a) * r * 1.12;
        const oy = cy + Math.sin(a) * r * 0.42;
        ctx.beginPath();
        ctx.moveTo(ox, oy - 5);
        ctx.lineTo(ox + 4, oy);
        ctx.lineTo(ox, oy + 5);
        ctx.lineTo(ox - 4, oy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
    // Tall faceted hexagonal diamond prism
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(sp.x, cy - r * 1.08);
    ctx.lineTo(sp.x + r * 0.72, cy - r * 0.25);
    ctx.lineTo(sp.x + r * 0.56, cy + r * 0.62);
    ctx.lineTo(sp.x, cy + r * 1.02);
    ctx.lineTo(sp.x - r * 0.56, cy + r * 0.62);
    ctx.lineTo(sp.x - r * 0.72, cy - r * 0.25);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (!isFlashing) {
      // Inner facet highlight + glowing core rune
      ctx.strokeStyle = "rgba(255,255,255,0.65)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(sp.x, cy - r * 1.02);
      ctx.lineTo(sp.x, cy + r * 0.96);
      ctx.moveTo(sp.x - r * 0.66, cy - r * 0.22);
      ctx.lineTo(sp.x + r * 0.66, cy - r * 0.22);
      ctx.stroke();
      ctx.fillStyle = "#fef08a";
      ctx.beginPath();
      ctx.arc(sp.x + facing * 3, cy - r * 0.1, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
    return true;
  }

  if (shape === "bat") {
    const flap = Math.sin(timeSeconds * 16) * r * 0.42;
    const cy = sp.y - r * 1.08 + Math.cos(timeSeconds * 16) * 3;
    // Scalloped flapping wings
    ctx.fillStyle = fill;
    for (const side of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(sp.x + side * r * 0.3, cy);
      ctx.quadraticCurveTo(
        sp.x + side * r * 0.95,
        cy - r * 0.75 + flap,
        sp.x + side * r * 1.48,
        cy - r * 0.15 + flap,
      );
      ctx.quadraticCurveTo(
        sp.x + side * r * 1.05,
        cy + r * 0.25 + flap * 0.5,
        sp.x + side * r * 0.75,
        cy + r * 0.38,
      );
      ctx.quadraticCurveTo(
        sp.x + side * r * 0.5,
        cy + r * 0.15,
        sp.x + side * r * 0.3,
        cy + r * 0.28,
      );
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    // Round fuzzy body + pointed ears
    ctx.beginPath();
    ctx.arc(sp.x, cy, r * 0.56, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    for (const side of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(sp.x + side * r * 0.18, cy - r * 0.46);
      ctx.lineTo(sp.x + side * r * 0.45, cy - r * 0.92);
      ctx.lineTo(sp.x + side * r * 0.48, cy - r * 0.34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    if (!isFlashing) {
      ctx.fillStyle = "#fef08a";
      ctx.beginPath();
      ctx.arc(sp.x - 4 + facing * 2, cy - 2, 2.6, 0, Math.PI * 2);
      ctx.arc(sp.x + 4 + facing * 2, cy - 2, 2.6, 0, Math.PI * 2);
      ctx.fill();
      // Tiny white fangs
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.moveTo(sp.x - 4, cy + 5);
      ctx.lineTo(sp.x - 2, cy + 10);
      ctx.lineTo(sp.x, cy + 5);
      ctx.moveTo(sp.x, cy + 5);
      ctx.lineTo(sp.x + 2, cy + 10);
      ctx.lineTo(sp.x + 4, cy + 5);
      ctx.fill();
    }
    return true;
  }

  if (shape === "cultist") {
    const cy = sp.y - r * 0.78 - bounce * 0.35;
    // Flowing pointed cloak
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(sp.x, cy - r * 0.92);
    ctx.quadraticCurveTo(
      sp.x + r * 0.75,
      cy - r * 0.1,
      sp.x + r * 0.85,
      sp.y + 2,
    );
    ctx.lineTo(sp.x - r * 0.85, sp.y + 2);
    ctx.quadraticCurveTo(sp.x - r * 0.75, cy - r * 0.1, sp.x, cy - r * 0.92);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (!isFlashing) {
      // Dark shadowed cowl face + glowing eyes
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.ellipse(
        sp.x + facing * r * 0.14,
        cy - r * 0.28,
        r * 0.36,
        r * 0.3,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.fillStyle = "#fef08a";
      ctx.beginPath();
      ctx.arc(sp.x + facing * r * 0.14 - 4, cy - r * 0.28, 2.5, 0, Math.PI * 2);
      ctx.arc(sp.x + facing * r * 0.14 + 4, cy - r * 0.28, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    return true;
  }

  if (shape === "mimic-chest") {
    const cy = sp.y - r * 0.62 - bounce * 0.35;
    const w = r * 1.65;
    const h = r * 1.15;
    // Wooden chest base
    ctx.fillStyle = isFlashing ? "#ffffff" : "#92400e";
    ctx.beginPath();
    ctx.roundRect(sp.x - w / 2, cy - h * 0.2, w, h * 0.72, 6);
    ctx.fill();
    ctx.stroke();
    // Lid (closed if disguised, hinged open showing jagged teeth & tongue if awake!)
    const lidLift = isDisguised ? 0 : r * 0.34;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(
      sp.x - w / 2 - 1,
      cy - h * 0.68 - lidLift,
      w + 2,
      h * 0.52,
      8,
    );
    ctx.fill();
    ctx.stroke();
    if (!isFlashing) {
      // Golden clasp
      ctx.fillStyle = "#facc15";
      ctx.fillRect(sp.x - 4, cy - h * 0.24 - lidLift * 0.4, 8, 9);
      ctx.strokeRect(sp.x - 4, cy - h * 0.24 - lidLift * 0.4, 8, 9);
      if (!isDisguised) {
        // Dark mouth maw + jagged white teeth + pink tongue
        ctx.fillStyle = "#1e1b4b";
        ctx.fillRect(sp.x - w * 0.42, cy - h * 0.28, w * 0.84, h * 0.28);
        ctx.fillStyle = "#ffffff";
        for (let i = -2; i <= 2; i += 1) {
          const tx = sp.x + i * (w * 0.16);
          ctx.beginPath();
          ctx.moveTo(tx - 3, cy - h * 0.28);
          ctx.lineTo(tx, cy - h * 0.12);
          ctx.lineTo(tx + 3, cy - h * 0.28);
          ctx.fill();
        }
        ctx.fillStyle = "#f43f5e";
        ctx.beginPath();
        ctx.ellipse(
          sp.x + facing * 4,
          cy - h * 0.04,
          r * 0.28,
          r * 0.14,
          facing * 0.25,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }
    return true;
  }

  if (shape === "burrower-worm") {
    const cy = sp.y - r * 0.45;
    // 4 undulating armored body segments
    ctx.fillStyle = fill;
    for (let i = 3; i >= 0; i -= 1) {
      const segX = sp.x - facing * i * r * 0.44;
      const segY =
        cy -
        Math.sin(timeSeconds * 8 - i * 0.9) * 4 -
        (i === 0 ? bounce * 0.3 : 0);
      const segR = r * (0.68 - i * 0.09);
      ctx.beginPath();
      ctx.arc(segX, segY, segR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    if (!isFlashing) {
      // Ringed jaw & tiny eyes on front segment
      const hx = sp.x + facing * r * 0.35;
      ctx.fillStyle = "#fef3c7";
      ctx.beginPath();
      ctx.arc(hx, cy - r * 0.1, r * 0.26, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#263349";
      ctx.beginPath();
      ctx.arc(sp.x + facing * r * 0.22, cy - r * 0.32, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    return true;
  }

  if (shape === "imp") {
    const cy = sp.y - r * 0.85 - bounce * 0.55;
    // Barbed devil tail
    ctx.strokeStyle = "#263349";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(sp.x - facing * r * 0.45, cy + r * 0.35);
    ctx.quadraticCurveTo(
      sp.x - facing * r * 1.15,
      cy + r * 0.5,
      sp.x - facing * r * 1.05,
      cy - r * 0.15,
    );
    ctx.stroke();
    // Little bat-like wings
    ctx.fillStyle = fill;
    for (const side of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(sp.x + side * r * 0.35, cy - r * 0.05);
      ctx.lineTo(sp.x + side * r * 1.12, cy - r * 0.48);
      ctx.lineTo(sp.x + side * r * 0.92, cy + r * 0.18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    // Head + body
    ctx.beginPath();
    ctx.arc(sp.x, cy, r * 0.66, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Curved devil horns
    ctx.fillStyle = isFlashing ? "#ffffff" : "#fef3c7";
    for (const side of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(sp.x + side * r * 0.22, cy - r * 0.55);
      ctx.quadraticCurveTo(
        sp.x + side * r * 0.68,
        cy - r * 1.12,
        sp.x + side * r * 0.82,
        cy - r * 0.72,
      );
      ctx.lineTo(sp.x + side * r * 0.48, cy - r * 0.42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    if (!isFlashing) {
      ctx.fillStyle = "#fef08a";
      ctx.beginPath();
      ctx.arc(sp.x - 5 + facing * 3, cy - 2, 3, 0, Math.PI * 2);
      ctx.arc(sp.x + 5 + facing * 3, cy - 2, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    return true;
  }

  if (shape === "wraith") {
    const hover = Math.sin(timeSeconds * 4.2) * 5;
    const cy = sp.y - r * 0.95 + hover;
    const sway = Math.sin(timeSeconds * 6) * 4;
    ctx.save();
    ctx.globalAlpha = isFlashing ? 1 : 0.86;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(sp.x, cy - r * 0.25, r * 0.65, Math.PI, 0);
    ctx.quadraticCurveTo(
      sp.x + r * 0.82,
      cy + r * 0.45,
      sp.x + r * 0.55 + sway,
      sp.y + 2,
    );
    ctx.lineTo(sp.x + r * 0.15 + sway * 0.5, cy + r * 0.62);
    ctx.lineTo(sp.x - r * 0.15 - sway * 0.5, sp.y + 4);
    ctx.lineTo(sp.x - r * 0.55 + sway, cy + r * 0.68);
    ctx.quadraticCurveTo(
      sp.x - r * 0.82,
      cy + r * 0.45,
      sp.x - r * 0.65,
      cy - r * 0.25,
    );
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (!isFlashing) {
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(
        sp.x - 5 + facing * 3,
        cy - r * 0.25,
        3,
        4.5,
        0,
        0,
        Math.PI * 2,
      );
      ctx.ellipse(
        sp.x + 5 + facing * 3,
        cy - r * 0.25,
        3,
        4.5,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    ctx.restore();
    return true;
  }

  if (shape === "plant-beast") {
    const cy = sp.y - r * 0.82 - bounce * 0.35;
    // Leafy base collar
    ctx.fillStyle = isFlashing ? "#ffffff" : "#16a34a";
    for (const side of [-1, 1] as const) {
      ctx.beginPath();
      ctx.ellipse(
        sp.x + side * r * 0.65,
        sp.y - 3,
        r * 0.58,
        r * 0.26,
        side * -0.25,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.stroke();
    }
    // Vine stalk
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(sp.x, sp.y - 2);
    ctx.quadraticCurveTo(sp.x - facing * r * 0.28, cy + r * 0.35, sp.x, cy);
    ctx.stroke();
    ctx.lineWidth = 2.2;
    // Snapping chomper bulb head
    const chomp = Math.abs(Math.sin(timeSeconds * 6)) * 0.28;
    const jawAngle = facing === 1 ? 0 : Math.PI;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(
      sp.x,
      cy,
      r * 0.72,
      jawAngle + 0.35 + chomp,
      jawAngle + Math.PI * 2 - 0.35 - chomp,
    );
    ctx.lineTo(sp.x, cy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (!isFlashing) {
      ctx.fillStyle = "#fffaf0";
      ctx.beginPath();
      ctx.arc(sp.x - facing * r * 0.18, cy - r * 0.25, 3, 0, Math.PI * 2);
      ctx.arc(sp.x - facing * r * 0.35, cy + r * 0.15, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    return true;
  }

  if (shape === "knight") {
    const cy = sp.y - r * 0.76 - bounce * 0.3;
    // Upright lance / spear held at side
    const lanceX = sp.x + facing * r * 0.78;
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(lanceX, sp.y + 1);
    ctx.lineTo(lanceX, cy - r * 1.15);
    ctx.stroke();
    ctx.fillStyle = "#e2e8f0";
    ctx.strokeStyle = "#263349";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(lanceX, cy - r * 1.38);
    ctx.lineTo(lanceX + 5, cy - r * 1.02);
    ctx.lineTo(lanceX - 5, cy - r * 1.02);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Armored torso & shoulder pauldrons
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(sp.x - r * 0.62, cy - r * 0.12, r * 1.24, r * 0.9, 8);
    ctx.fill();
    ctx.stroke();
    // Greathelm head
    ctx.fillStyle = isFlashing ? "#ffffff" : "#cbd5e1";
    ctx.beginPath();
    ctx.roundRect(sp.x - r * 0.5, cy - r * 0.85, r * 1.0, r * 0.82, 10);
    ctx.fill();
    ctx.stroke();
    if (!isFlashing) {
      // Helmet crest plume + T-visor slit
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.ellipse(sp.x, cy - r * 0.92, r * 0.24, r * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(sp.x - r * 0.34 + facing * 3, cy - r * 0.52, r * 0.68, 4.5);
    }
    return true;
  }

  if (shape === "serpent") {
    const cy = sp.y - r * 0.52;
    const sway = Math.sin(timeSeconds * 7) * 4;
    // Coiled base ring
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y - r * 0.22, r * 0.95, r * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Rising cobra neck & flared hood
    ctx.beginPath();
    ctx.moveTo(sp.x - r * 0.35, sp.y - r * 0.25);
    ctx.quadraticCurveTo(
      sp.x - facing * r * 0.45 + sway,
      cy - r * 0.45,
      sp.x + facing * r * 0.2 + sway,
      cy - r * 0.95,
    );
    ctx.quadraticCurveTo(
      sp.x + facing * r * 0.72 + sway,
      cy - r * 0.55,
      sp.x + r * 0.38,
      sp.y - r * 0.25,
    );
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Cobra head
    const hx = sp.x + facing * r * 0.24 + sway;
    const hy = cy - r * 0.85;
    ctx.beginPath();
    ctx.ellipse(hx, hy, r * 0.44, r * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (!isFlashing) {
      // Forked red tongue
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(hx + facing * r * 0.42, hy + 2);
      ctx.lineTo(hx + facing * r * 0.76, hy + 3);
      ctx.lineTo(hx + facing * r * 0.9, hy - 1);
      ctx.moveTo(hx + facing * r * 0.76, hy + 3);
      ctx.lineTo(hx + facing * r * 0.9, hy + 7);
      ctx.stroke();
      ctx.fillStyle = "#fef08a";
      ctx.beginPath();
      ctx.arc(hx + facing * 4, hy - 2, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
    return true;
  }

  if (shape === "elemental") {
    const hover = Math.sin(timeSeconds * 6) * 4;
    const cy = sp.y - r * 0.92 + hover;
    const flicker = Math.sin(timeSeconds * 14) * 3;
    // Jagged flame / ice crown silhouette
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(sp.x, cy - r * 1.15 - flicker);
    ctx.lineTo(sp.x + r * 0.38, cy - r * 0.55);
    ctx.lineTo(sp.x + r * 0.78, cy - r * 0.72 + flicker * 0.5);
    ctx.lineTo(sp.x + r * 0.72, cy + r * 0.25);
    ctx.quadraticCurveTo(sp.x, cy + r * 0.95, sp.x - r * 0.72, cy + r * 0.25);
    ctx.lineTo(sp.x - r * 0.78, cy - r * 0.72 - flicker * 0.5);
    ctx.lineTo(sp.x - r * 0.38, cy - r * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (!isFlashing) {
      // Bright inner elemental core + fierce eyes
      ctx.fillStyle = "#fef9c3";
      ctx.beginPath();
      ctx.arc(sp.x, cy + r * 0.05, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#263349";
      ctx.beginPath();
      ctx.arc(sp.x - 5 + facing * 3, cy, 2.8, 0, Math.PI * 2);
      ctx.arc(sp.x + 5 + facing * 3, cy, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
    return true;
  }

  if (shape === "automaton") {
    const hover = Math.sin(timeSeconds * 5) * 3;
    const cy = sp.y - r * 0.88 + hover;
    // Spinning top clockwork gear
    ctx.save();
    ctx.translate(sp.x, cy - r * 0.76);
    ctx.rotate(timeSeconds * 3.5);
    ctx.fillStyle = "#f59e0b";
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4;
      const rad = i % 2 === 0 ? r * 0.36 : r * 0.22;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    // Angular armored drone chassis
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(sp.x - r * 0.76, cy - r * 0.48);
    ctx.lineTo(sp.x + r * 0.76, cy - r * 0.48);
    ctx.lineTo(sp.x + r * 0.92, cy + r * 0.15);
    ctx.lineTo(sp.x + r * 0.52, cy + r * 0.62);
    ctx.lineTo(sp.x - r * 0.52, cy + r * 0.62);
    ctx.lineTo(sp.x - r * 0.92, cy + r * 0.15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (!isFlashing) {
      // Glowing cyclops scanner lens
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(sp.x - r * 0.5, cy - r * 0.22, r * 1.0, r * 0.38);
      ctx.fillStyle = "#38bdf8";
      ctx.beginPath();
      ctx.arc(sp.x + facing * r * 0.22, cy - r * 0.03, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    return true;
  }

  if (shape === "toad") {
    const cy = sp.y - r * 0.52 - bounce * 0.65;
    // Oversized folded spring hind legs
    ctx.fillStyle = fill;
    for (const side of [-1, 1] as const) {
      ctx.beginPath();
      ctx.ellipse(
        sp.x + side * r * 0.85,
        sp.y - r * 0.28,
        r * 0.42,
        r * 0.3,
        side * -0.45,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.stroke();
    }
    // Wide squat toad body
    ctx.beginPath();
    ctx.ellipse(sp.x, cy, r * 0.96, r * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (!isFlashing) {
      // Puffing vocal sac
      const puff = 1 + Math.sin(timeSeconds * 6) * 0.12;
      ctx.fillStyle = "#fef3c7";
      ctx.beginPath();
      ctx.ellipse(
        sp.x + facing * r * 0.35,
        cy + r * 0.24,
        r * 0.38 * puff,
        r * 0.24 * puff,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.stroke();
      // Bulging top eyes
      for (const ox of [-r * 0.38, r * 0.38]) {
        ctx.fillStyle = "#fef08a";
        ctx.beginPath();
        ctx.arc(sp.x + ox, cy - r * 0.52, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#0f172a";
        ctx.beginPath();
        ctx.arc(sp.x + ox + facing * 1.5, cy - r * 0.52, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return true;
  }

  if (shape === "tentacle") {
    // Dark ground rift base
    ctx.fillStyle = "#1e1b4b";
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y + 1, r * 0.95, r * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Main writhing lasher stalk + 2 side tendrils
    const whip = Math.sin(timeSeconds * 7) * r * 0.45;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(sp.x - r * 0.38, sp.y);
    ctx.quadraticCurveTo(
      sp.x - r * 0.55 + whip * 0.5,
      sp.y - r * 1.05,
      sp.x + whip,
      sp.y - r * 1.85,
    );
    ctx.quadraticCurveTo(
      sp.x + r * 0.55 + whip * 0.5,
      sp.y - r * 0.95,
      sp.x + r * 0.38,
      sp.y,
    );
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (!isFlashing) {
      // Suction cups along the stalk
      ctx.fillStyle = "#fbcfe8";
      for (let i = 1; i <= 3; i += 1) {
        const t = i / 4;
        ctx.beginPath();
        ctx.arc(
          sp.x + whip * t + facing * 3,
          sp.y - r * 1.65 * t,
          3.2 - i * 0.4,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        ctx.stroke();
      }
    }
    return true;
  }

  if (shape === "goblin") {
    const cy = sp.y - r * 0.72 - bounce * 0.45;
    // Crude spiked wooden club held forward
    const clubX = sp.x + facing * r * 0.85;
    ctx.fillStyle = isFlashing ? "#ffffff" : "#92400e";
    ctx.beginPath();
    ctx.ellipse(
      clubX,
      cy - r * 0.15,
      r * 0.24,
      r * 0.56,
      facing * 0.35,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.stroke();
    // Pointed oversized goblin ears
    ctx.fillStyle = fill;
    for (const side of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(sp.x + side * r * 0.45, cy - r * 0.25);
      ctx.lineTo(sp.x + side * r * 1.25, cy - r * 0.52);
      ctx.lineTo(sp.x + side * r * 0.58, cy + r * 0.05);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    // Scrappy body & big head
    ctx.beginPath();
    ctx.arc(sp.x, cy - r * 0.12, r * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (!isFlashing) {
      // Mischievous yellow eyes & toothy grin
      ctx.fillStyle = "#fef08a";
      ctx.beginPath();
      ctx.arc(sp.x - 5 + facing * 3, cy - r * 0.2, 3, 0, Math.PI * 2);
      ctx.arc(sp.x + 5 + facing * 3, cy - r * 0.2, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(sp.x - 5 + facing * 3, cy + r * 0.06, 10, 4);
      ctx.strokeRect(sp.x - 5 + facing * 3, cy + r * 0.06, 10, 4);
    }
    return true;
  }

  // shape === "crab": Broad domed shell, snapping pincer claws, stalk eyes
  const cy = sp.y - r * 0.56 - bounce * 0.3;
  const snap = Math.sin(timeSeconds * 9) * 3;
  // Snapping pincers on left & right
  ctx.fillStyle = fill;
  for (const side of [-1, 1] as const) {
    const cx = sp.x + side * r * 1.15;
    const py = cy - r * 0.18 + snap * side;
    ctx.beginPath();
    ctx.moveTo(sp.x + side * r * 0.72, cy + r * 0.1);
    ctx.lineTo(cx, py);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, py - 2, r * 0.34, 0.3, Math.PI * 1.85);
    ctx.lineTo(cx, py - 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  // Broad carapace dome
  ctx.beginPath();
  ctx.ellipse(sp.x, cy, r * 1.08, r * 0.68, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  if (!isFlashing) {
    // Eye stalks
    for (const ox of [-r * 0.32, r * 0.32]) {
      ctx.beginPath();
      ctx.moveTo(sp.x + ox, cy - r * 0.55);
      ctx.lineTo(sp.x + ox + facing * 3, cy - r * 0.92);
      ctx.stroke();
      ctx.fillStyle = "#fffdf8";
      ctx.beginPath();
      ctx.arc(sp.x + ox + facing * 3, cy - r * 0.95, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#263349";
      ctx.beginPath();
      ctx.arc(sp.x + ox + facing * 4.5, cy - r * 0.95, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return true;
}
