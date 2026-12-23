import {
  drawGroundGlow,
  drawPaintedLaneDecal,
  drawPaintedRingDecal,
  drawTimingSweepRing,
  getBossParticleImage,
} from "../data/bossParticleSet";
import {
  BOSS_ATTACK_GEOMETRY,
  type BossActiveMechanic,
  type BossColossalShape,
  type BossEncounterRuntime,
} from "../logic/bossLab";
import {
  type GridPoint,
  type WorldCamera,
  worldToScreen,
} from "../logic/wandererSimulation";

/**
 * Draws hand-illustrated sketchbook silhouettes for the 6 Boss-Exclusive Colossal Forms:
 * - `leviathan-crab` (Apex Krabken: crowned carapace dome + twin siege pincers)
 * - `titan-erma` (Twin-Hand Colossus: runed monolith head + 2 hovering gauntlet hands)
 * - `hydra-colossus` (Three-Headed Hydra: armored coil + 3 snapping serpent necks)
 * - `seraph-eye` (Astral Qliphoth: 4 seraphic wings + orbiting halo ring + giant iris)
 * - `throne-lich` (Ashen Sovereign: horned crown, royal mantle & tall scepter)
 * - `clockwork-colossus` (Grand Automaton: fortress hull + twin spinning brass turbines)
 * @returns `true` after drawing the colossal silhouette
 */
export function drawBossColossalShape(
  ctx: CanvasRenderingContext2D,
  shape: BossColossalShape,
  facing: -1 | 1,
  sp: GridPoint,
  r: number,
  bounce: number,
  timeSeconds: number,
  fill: string,
  isFlashing: boolean,
): boolean {
  ctx.strokeStyle = "#263349";
  ctx.lineWidth = 2.8;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (shape === "leviathan-crab") {
    const cy = sp.y - r * 0.68 - bounce * 0.3;
    const snap = Math.sin(timeSeconds * 6) * 4;
    // 6 heavy armored crab legs
    for (const side of [-1, 1] as const) {
      for (let i = 0; i < 3; i += 1) {
        const oy = (i - 1) * r * 0.22;
        ctx.beginPath();
        ctx.moveTo(sp.x + side * r * 0.78, cy + oy);
        ctx.lineTo(sp.x + side * r * 1.25, cy + oy - 4);
        ctx.lineTo(sp.x + side * r * 1.38, sp.y + 2 + i * 3);
        ctx.stroke();
      }
    }
    // Twin colossal siege claws in front
    ctx.fillStyle = fill;
    for (const side of [-1, 1] as const) {
      const cx = sp.x + side * r * 1.22;
      const cyClaw = cy - r * 0.25 + snap * side;
      ctx.beginPath();
      ctx.arc(cx, cyClaw, r * 0.44, 0.25, Math.PI * 1.85);
      ctx.lineTo(cx, cyClaw);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    // Massive spiked carapace shell
    ctx.beginPath();
    ctx.ellipse(sp.x, cy, r * 1.12, r * 0.76, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (!isFlashing) {
      // Golden sovereign crown spikes
      ctx.fillStyle = "#facc15";
      ctx.beginPath();
      ctx.moveTo(sp.x - r * 0.55, cy - r * 0.62);
      ctx.lineTo(sp.x - r * 0.35, cy - r * 1.05);
      ctx.lineTo(sp.x, cy - r * 0.72);
      ctx.lineTo(sp.x + r * 0.35, cy - r * 1.1);
      ctx.lineTo(sp.x + r * 0.55, cy - r * 0.62);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Fierce glowing eyes
      ctx.fillStyle = "#fef08a";
      ctx.beginPath();
      ctx.arc(sp.x - 9 + facing * 4, cy - r * 0.12, 4.5, 0, Math.PI * 2);
      ctx.arc(sp.x + 9 + facing * 4, cy - r * 0.12, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    return true;
  }

  if (shape === "titan-erma") {
    const hover = Math.sin(timeSeconds * 3.4) * 4;
    const cy = sp.y - r * 0.92 + hover;
    // Twin independently bobbing stone gauntlet hands (Sephiria Erma style)
    ctx.fillStyle = isFlashing ? "#ffffff" : "#cbd5e1";
    for (const side of [-1, 1] as const) {
      const hx = sp.x + side * r * 1.28;
      const hy = cy + r * 0.12 + Math.sin(timeSeconds * 5 + side * 1.5) * 6;
      ctx.beginPath();
      ctx.roundRect(hx - r * 0.32, hy - r * 0.36, r * 0.64, r * 0.72, 8);
      ctx.fill();
      ctx.stroke();
      if (!isFlashing) {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(hx, hy, r * 0.16, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#cbd5e1";
      }
    }
    // Central monolith head
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(sp.x - r * 0.78, cy - r * 0.85, r * 1.56, r * 1.65, 16);
    ctx.fill();
    ctx.stroke();
    if (!isFlashing) {
      // Glowing runic visor + forehead sigil
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(sp.x - r * 0.54, cy - r * 0.18, r * 1.08, r * 0.32);
      ctx.fillStyle = "#38bdf8";
      ctx.beginPath();
      ctx.arc(sp.x - 8 + facing * 4, cy - r * 0.02, 4.2, 0, Math.PI * 2);
      ctx.arc(sp.x + 8 + facing * 4, cy - r * 0.02, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(sp.x, cy - r * 0.68);
      ctx.lineTo(sp.x + 8, cy - r * 0.45);
      ctx.lineTo(sp.x, cy - r * 0.28);
      ctx.lineTo(sp.x - 8, cy - r * 0.45);
      ctx.closePath();
      ctx.stroke();
    }
    return true;
  }

  if (shape === "hydra-colossus") {
    const cy = sp.y - r * 0.52;
    // Heavy coiled serpent base
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y - r * 0.22, r * 1.05, r * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // 3 swaying serpent necks & heads (Bone Hydra / Lernie style)
    const heads = [
      { ox: -0.78, oy: -0.72, phase: 0 },
      { ox: 0, oy: -1.08, phase: 1.4 },
      { ox: 0.78, oy: -0.72, phase: 2.8 },
    ];
    for (const h of heads) {
      const sway = Math.sin(timeSeconds * 5.2 + h.phase) * 4.5;
      const hx = sp.x + h.ox * r + sway;
      const hy = cy + h.oy * r;
      ctx.strokeStyle = "#263349";
      ctx.lineWidth = r * 0.28;
      ctx.beginPath();
      ctx.moveTo(sp.x + h.ox * r * 0.35, sp.y - r * 0.25);
      ctx.quadraticCurveTo(sp.x + h.ox * r * 0.9, cy - r * 0.25, hx, hy);
      ctx.stroke();
      ctx.strokeStyle = fill;
      ctx.lineWidth = r * 0.2;
      ctx.stroke();

      ctx.strokeStyle = "#263349";
      ctx.lineWidth = 2.4;
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.ellipse(hx, hy, r * 0.36, r * 0.26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (!isFlashing) {
        ctx.fillStyle = "#fef08a";
        ctx.beginPath();
        ctx.arc(hx + facing * 4, hy - 2, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return true;
  }

  if (shape === "seraph-eye") {
    const hover = Math.sin(timeSeconds * 3.8) * 5;
    const cy = sp.y - r * 1.05 + hover;
    const flap = Math.sin(timeSeconds * 7) * 5;
    // 4 astral seraphic wings
    ctx.fillStyle = fill;
    for (const side of [-1, 1] as const) {
      for (const tier of [-1, 1] as const) {
        ctx.beginPath();
        ctx.moveTo(sp.x + side * r * 0.45, cy + tier * r * 0.15);
        ctx.quadraticCurveTo(
          sp.x + side * r * 1.25,
          cy + tier * r * 0.65 + flap * tier,
          sp.x + side * r * 1.48,
          cy + tier * r * 0.2 + flap * tier,
        );
        ctx.quadraticCurveTo(
          sp.x + side * r * 0.95,
          cy + tier * r * 0.05,
          sp.x + side * r * 0.45,
          cy + tier * r * 0.28,
        );
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
    // Golden astral halo ring
    if (!isFlashing) {
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(
        sp.x,
        cy,
        r * 1.08,
        r * 0.38,
        Math.sin(timeSeconds * 1.8) * 0.35,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
      ctx.strokeStyle = "#263349";
      ctx.lineWidth = 2.6;
    }
    // Giant central eye
    ctx.fillStyle = isFlashing ? "#ffffff" : "#fffdf8";
    ctx.beginPath();
    ctx.arc(sp.x, cy, r * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (!isFlashing) {
      const ix = sp.x + facing * r * 0.18;
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(ix, cy, r * 0.38, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.ellipse(ix, cy, r * 0.12, r * 0.26, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    return true;
  }

  if (shape === "throne-lich") {
    const cy = sp.y - r * 0.9 - bounce * 0.3;
    // Tall sovereign staff
    const sx = sp.x + facing * r * 0.92;
    ctx.strokeStyle = "#263349";
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(sx, sp.y + 2);
    ctx.lineTo(sx, cy - r * 1.05);
    ctx.stroke();
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.arc(sx, cy - r * 1.12, r * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Sweeping royal mantle
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(sp.x - r * 0.55, cy - r * 0.45);
    ctx.lineTo(sp.x + r * 0.55, cy - r * 0.45);
    ctx.lineTo(sp.x + r * 0.92, sp.y + 3);
    ctx.lineTo(sp.x - r * 0.92, sp.y + 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Skull / Masked Sovereign head + tall horned crown
    ctx.fillStyle = isFlashing ? "#ffffff" : "#f8fafc";
    ctx.beginPath();
    ctx.arc(sp.x, cy - r * 0.55, r * 0.46, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (!isFlashing) {
      ctx.fillStyle = "#facc15";
      ctx.beginPath();
      ctx.moveTo(sp.x - r * 0.42, cy - r * 0.85);
      ctx.lineTo(sp.x - r * 0.52, cy - r * 1.32);
      ctx.lineTo(sp.x - r * 0.16, cy - r * 0.98);
      ctx.lineTo(sp.x, cy - r * 1.38);
      ctx.lineTo(sp.x + r * 0.16, cy - r * 0.98);
      ctx.lineTo(sp.x + r * 0.52, cy - r * 1.32);
      ctx.lineTo(sp.x + r * 0.42, cy - r * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(sp.x - 6 + facing * 3, cy - r * 0.55, 3.2, 0, Math.PI * 2);
      ctx.arc(sp.x + 6 + facing * 3, cy - r * 0.55, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    return true;
  }

  if (shape === "dread-dragon") {
    const hover = Math.sin(timeSeconds * 4.2) * 4;
    const cy = sp.y - r * 0.92 + hover;
    const flap = Math.sin(timeSeconds * 6.5) * r * 0.35;
    // Sweeping draconic wings
    ctx.fillStyle = fill;
    for (const side of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(sp.x + side * r * 0.35, cy);
      ctx.lineTo(sp.x + side * r * 1.48, cy - r * 0.65 + flap);
      ctx.lineTo(sp.x + side * r * 1.25, cy + r * 0.35 + flap * 0.5);
      ctx.lineTo(sp.x + side * r * 0.8, cy + r * 0.15);
      ctx.lineTo(sp.x + side * r * 0.4, cy + r * 0.35);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    // Armored dragon torso & snout
    ctx.beginPath();
    ctx.ellipse(sp.x, cy + r * 0.12, r * 0.72, r * 0.82, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Swept horns
    ctx.fillStyle = isFlashing ? "#ffffff" : "#fef3c7";
    for (const side of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(sp.x + side * r * 0.25, cy - r * 0.58);
      ctx.lineTo(sp.x + side * r * 0.78, cy - r * 1.18);
      ctx.lineTo(sp.x + side * r * 0.52, cy - r * 0.42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    if (!isFlashing) {
      ctx.fillStyle = "#fef08a";
      ctx.beginPath();
      ctx.arc(sp.x - 8 + facing * 4, cy - r * 0.18, 4.2, 0, Math.PI * 2);
      ctx.arc(sp.x + 8 + facing * 4, cy - r * 0.18, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    return true;
  }

  if (shape === "spider-matriarch") {
    const cy = sp.y - r * 0.68 - bounce * 0.3;
    const skitter = Math.sin(timeSeconds * 10) * 4;
    for (const side of [-1, 1] as const) {
      for (let i = 0; i < 4; i += 1) {
        const spread = (i - 1.5) * 0.36;
        const wiggle = (i % 2 === 0 ? 1 : -1) * skitter;
        ctx.beginPath();
        ctx.moveTo(sp.x + side * r * 0.55, cy + spread * r * 0.45);
        ctx.lineTo(
          sp.x + side * r * 1.25,
          cy - r * 0.55 + spread * r * 0.6 + wiggle,
        );
        ctx.lineTo(sp.x + side * r * 1.52, sp.y + 3 + spread * r * 0.35);
        ctx.stroke();
      }
    }
    // Glowing egg-sac abdomen
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(sp.x, cy - r * 0.25, r * 0.88, r * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Armored head + golden tiara
    ctx.beginPath();
    ctx.arc(sp.x + facing * r * 0.15, cy + r * 0.22, r * 0.52, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (!isFlashing) {
      ctx.fillStyle = "#facc15";
      for (const [ox, oy] of [
        [-0.22, 0.15],
        [-0.08, 0.28],
        [0.08, 0.28],
        [0.22, 0.15],
      ] as const) {
        ctx.beginPath();
        ctx.arc(
          sp.x + facing * r * 0.15 + ox * r,
          cy + oy * r,
          3.2,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }
    return true;
  }

  if (shape === "phantom-train") {
    const cy = sp.y - r * 0.72 - bounce * 0.25;
    // Smokestack chimney
    ctx.fillStyle = isFlashing ? "#ffffff" : "#475569";
    ctx.beginPath();
    ctx.roundRect(sp.x - r * 0.24, cy - r * 1.18, r * 0.48, r * 0.5, 4);
    ctx.fill();
    ctx.stroke();
    // Armored furnace boiler hull
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(sp.x - r * 0.92, cy - r * 0.72, r * 1.84, r * 1.38, 12);
    ctx.fill();
    ctx.stroke();
    if (!isFlashing) {
      // Glowing furnace grate (Cuphead Phantom Express style!)
      ctx.fillStyle = "#1e1b4b";
      ctx.beginPath();
      ctx.arc(sp.x + facing * 4, cy + r * 0.05, r * 0.48, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#f43f5e";
      ctx.beginPath();
      ctx.arc(sp.x + facing * 4, cy + r * 0.05, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
      // Iron grate bars
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 2;
      for (const ox of [-r * 0.18, 0, r * 0.18]) {
        ctx.beginPath();
        ctx.moveTo(sp.x + facing * 4 + ox, cy - r * 0.36);
        ctx.lineTo(sp.x + facing * 4 + ox, cy + r * 0.46);
        ctx.stroke();
      }
    }
    return true;
  }

  if (shape === "eclipse-stag") {
    const hover = Math.sin(timeSeconds * 3.6) * 4;
    const cy = sp.y - r * 0.85 + hover;
    // Towering branched antlers
    ctx.strokeStyle = "#fef3c7";
    ctx.lineWidth = 4;
    for (const side of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(sp.x + side * r * 0.25, cy - r * 0.55);
      ctx.lineTo(sp.x + side * r * 0.85, cy - r * 1.25);
      ctx.moveTo(sp.x + side * r * 0.58, cy - r * 0.92);
      ctx.lineTo(sp.x + side * r * 1.05, cy - r * 0.98);
      ctx.moveTo(sp.x + side * r * 0.48, cy - r * 0.8);
      ctx.lineTo(sp.x + side * r * 0.42, cy - r * 1.32);
      ctx.stroke();
    }
    ctx.strokeStyle = "#263349";
    ctx.lineWidth = 2.6;
    // Spectral cloaked stag body
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(sp.x - r * 0.58, cy - r * 0.35);
    ctx.lineTo(sp.x + r * 0.58, cy - r * 0.35);
    ctx.lineTo(sp.x + r * 0.85, sp.y + 3);
    ctx.lineTo(sp.x - r * 0.85, sp.y + 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Stag skull mask
    ctx.fillStyle = isFlashing ? "#ffffff" : "#f8fafc";
    ctx.beginPath();
    ctx.ellipse(sp.x, cy - r * 0.35, r * 0.44, r * 0.54, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (!isFlashing) {
      ctx.fillStyle = "#38bdf8";
      ctx.beginPath();
      ctx.arc(sp.x - 6 + facing * 3, cy - r * 0.38, 3.6, 0, Math.PI * 2);
      ctx.arc(sp.x + 6 + facing * 3, cy - r * 0.38, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
    return true;
  }

  if (shape === "abyssal-kraken") {
    const cy = sp.y - r * 0.78 - bounce * 0.3;
    // 6 undulating tentacles radiating outward
    ctx.strokeStyle = "#263349";
    for (const side of [-1, 1] as const) {
      for (let i = 0; i < 3; i += 1) {
        const wave = Math.sin(timeSeconds * 6 + i * 1.1) * 6;
        ctx.lineWidth = r * 0.24;
        ctx.strokeStyle = "#263349";
        ctx.beginPath();
        ctx.moveTo(sp.x + side * r * 0.35, cy + r * 0.35);
        ctx.quadraticCurveTo(
          sp.x + side * r * (0.95 + i * 0.2),
          cy + r * 0.5 + wave,
          sp.x + side * r * (1.15 + i * 0.16),
          sp.y + 4 - i * 4,
        );
        ctx.stroke();
        ctx.lineWidth = r * 0.15;
        ctx.strokeStyle = fill;
        ctx.stroke();
      }
    }
    // Giant bulbous cephalopod dome
    ctx.strokeStyle = "#263349";
    ctx.lineWidth = 2.8;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(sp.x, cy - r * 0.12, r * 0.85, r * 0.92, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (!isFlashing) {
      ctx.fillStyle = "#fef08a";
      ctx.beginPath();
      ctx.ellipse(
        sp.x - 10 + facing * 4,
        cy + r * 0.12,
        5.5,
        3.8,
        0.2,
        0,
        Math.PI * 2,
      );
      ctx.ellipse(
        sp.x + 10 + facing * 4,
        cy + r * 0.12,
        5.5,
        3.8,
        -0.2,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.stroke();
    }
    return true;
  }

  if (shape === "sun-radiance") {
    const hover = Math.sin(timeSeconds * 3.5) * 5;
    const cy = sp.y - r * 1.05 + hover;
    // Rotating 8-point radiant sun halo blades (Hollow Knight Radiance style!)
    if (!isFlashing) {
      ctx.fillStyle = "#facc15";
      for (let i = 0; i < 8; i += 1) {
        const a = timeSeconds * 0.8 + (i * Math.PI * 2) / 8;
        const innerR = r * 0.85;
        const outerR = r * 1.48;
        ctx.beginPath();
        ctx.moveTo(
          sp.x + Math.cos(a - 0.14) * innerR,
          cy + Math.sin(a - 0.14) * innerR,
        );
        ctx.lineTo(sp.x + Math.cos(a) * outerR, cy + Math.sin(a) * outerR);
        ctx.lineTo(
          sp.x + Math.cos(a + 0.14) * innerR,
          cy + Math.sin(a + 0.14) * innerR,
        );
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
    // Floating luminous robes + serene white mask
    ctx.fillStyle = isFlashing ? "#ffffff" : "#fffbeb";
    ctx.beginPath();
    ctx.moveTo(sp.x, cy - r * 0.82);
    ctx.quadraticCurveTo(sp.x + r * 0.85, cy, sp.x + r * 0.65, sp.y + 2);
    ctx.lineTo(sp.x - r * 0.65, sp.y + 2);
    ctx.quadraticCurveTo(sp.x - r * 0.85, cy, sp.x, cy - r * 0.82);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (!isFlashing) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.ellipse(
        sp.x - 6 + facing * 3,
        cy - r * 0.18,
        3.2,
        5.2,
        0,
        0,
        Math.PI * 2,
      );
      ctx.ellipse(
        sp.x + 6 + facing * 3,
        cy - r * 0.18,
        3.2,
        5.2,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    return true;
  }

  // clockwork-colossus: Twin spinning side turbines + armored fortress hull
  const hover = Math.sin(timeSeconds * 4) * 3;
  const cy = sp.y - r * 0.88 + hover;
  for (const side of [-1, 1] as const) {
    ctx.save();
    ctx.translate(sp.x + side * r * 1.05, cy - r * 0.1);
    ctx.rotate(timeSeconds * 3.2 * side);
    ctx.fillStyle = "#f59e0b";
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4;
      const rad = i % 2 === 0 ? r * 0.42 : r * 0.26;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(sp.x - r * 0.85, cy - r * 0.78, r * 1.7, r * 1.5, 14);
  ctx.fill();
  ctx.stroke();
  if (!isFlashing) {
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(sp.x - r * 0.58, cy - r * 0.24, r * 1.16, r * 0.42);
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.arc(sp.x + facing * r * 0.22, cy - r * 0.03, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }
  return true;
}

/**
 * Draws active Boss Lab encounter overlays in world space:
 * - Golden tether beams to living Ward Pylons + Boss invulnerability shield dome
 * - Exhausted Vulnerable Punish Window (`+35% DMG!`) ring & stars
 * - Active multi-frame Boss Signature Mechanics (Sweeping Lasers, Expanding Shockwave Rings,
 *   Safe-Spot Cataclysm with green sanctuary pocket, Triple Blaze Dash lanes, Gravity Pull → Slam).
 */
export function drawBossEncounterOverlays(
  ctx: CanvasRenderingContext2D,
  bossPos: GridPoint,
  bossScreenPos: GridPoint,
  bossRadiusPx: number,
  accentColor: string,
  bossRuntime: BossEncounterRuntime,
  pylonPositions: readonly GridPoint[],
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
  bossTraits?: readonly string[],
  bossVisualKey?: string,
): void {
  const ppu = camera.pixelsPerUnit * camera.zoom;

  if (bossRuntime.chargingRoar) {
    const radius = BOSS_ATTACK_GEOMETRY.roarShockwaveRadius * ppu;
    const progress = 1 - Math.min(1, bossRuntime.invulnerableTransitionSeconds);
    ctx.save();
    drawGroundGlow(
      ctx,
      bossScreenPos.x,
      bossScreenPos.y,
      radius * 1.05,
      radius * 1.05,
      "220, 38, 38",
      0.14 + progress * 0.16,
    );
    const roarRingImg = getBossParticleImage(bossVisualKey, "shockwave-ring");
    const drewPaintedOuter = drawPaintedRingDecal(
      ctx,
      bossScreenPos.x,
      bossScreenPos.y,
      radius,
      "telegraph-ring",
      0.56 + progress * 0.34,
      timeSeconds * 0.2,
    );
    if (!drewPaintedOuter) {
      ctx.beginPath();
      ctx.arc(bossScreenPos.x, bossScreenPos.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(185, 28, 28, 0.14)";
      ctx.fill();
    }
    if (roarRingImg) {
      // Match 1:1 true circular collision math so outer/top/bottom edges never lie
      const size = radius * 2.06 * Math.max(0.24, progress);
      ctx.save();
      ctx.globalAlpha = Math.max(0.28, 0.9 - progress * 0.35);
      ctx.drawImage(
        roarRingImg,
        bossScreenPos.x - size / 2,
        bossScreenPos.y - size / 2,
        size,
        size,
      );
      ctx.restore();
    }
    drawTimingSweepRing(
      ctx,
      bossScreenPos.x,
      bossScreenPos.y,
      radius,
      progress,
      "#fef08a",
    );
    ctx.restore();
  }
  // 0. Rotating Guard Shields (`rotating-shield-orbs` — Furi style)
  if (
    bossTraits?.includes("rotating-shield-orbs") &&
    bossRuntime.vulnerableRemainingSeconds <= 0
  ) {
    ctx.save();
    const baseSpin = bossRuntime.elapsedFightSeconds * 1.45;
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    for (let i = 0; i < 3; i += 1) {
      const a = baseSpin + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(
        bossScreenPos.x,
        bossScreenPos.y - bossRadiusPx * 0.25,
        bossRadiusPx * 1.38,
        -a - 0.36,
        -a + 0.36,
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  // 1. Tethered Ward Pylon beams & Invulnerability Shield Dome
  if (pylonPositions.length > 0) {
    ctx.save();
    for (const pylonPos of pylonPositions) {
      const pPx = worldToScreen(pylonPos, camera, width, height);
      ctx.strokeStyle = "rgba(234, 179, 8, 0.88)";
      ctx.lineWidth = 3.5;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(bossScreenPos.x, bossScreenPos.y - bossRadiusPx * 0.4);
      ctx.lineTo(pPx.x, pPx.y - 12);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(250, 204, 21, 0.22)";
    ctx.strokeStyle = "#eab308";
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(
      bossScreenPos.x,
      bossScreenPos.y - bossRadiusPx * 0.3,
      bossRadiusPx * 1.32,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 2. Vulnerable Punish Window (+35% bonus damage!) — glowing golden watercolor halo
  if (bossRuntime.vulnerableRemainingSeconds > 0) {
    ctx.save();
    const pulse = 1 + Math.sin(timeSeconds * 7.5) * 0.05;
    drawGroundGlow(
      ctx,
      bossScreenPos.x,
      bossScreenPos.y,
      bossRadiusPx * 1.65 * pulse,
      bossRadiusPx * 1.3 * pulse,
      "251, 191, 36",
      0.34 + Math.sin(timeSeconds * 9) * 0.08,
    );
    const drewHalo = drawPaintedRingDecal(
      ctx,
      bossScreenPos.x,
      bossScreenPos.y - bossRadiusPx * 0.06,
      bossRadiusPx * 1.38 * pulse,
      "vulnerable-ring",
      0.96,
      timeSeconds * 0.45,
      1,
    );
    if (!drewHalo) {
      ctx.strokeStyle = "#eab308";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(
        bossScreenPos.x,
        bossScreenPos.y,
        bossRadiusPx * 1.32 * pulse,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3. Active multi-frame Boss Signature Mechanics
  const mech: BossActiveMechanic | null = bossRuntime.activeMechanic;
  if (!mech) return;

  ctx.save();
  if (mech.kind === "sweeping-lasers") {
    const progress =
      1 -
      Math.max(0, mech.remainingSeconds) / Math.max(0.05, mech.durationSeconds);
    const a1 = mech.baseAngleRad + progress * mech.sweepArcRad;
    const a2 = a1 + Math.PI * 0.65;
    for (const a of [a1, a2]) {
      const endWorld = {
        x: bossPos.x + Math.cos(a) * mech.length,
        y: bossPos.y + Math.sin(a) * mech.length,
      };
      const endPx = worldToScreen(endWorld, camera, width, height);
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = Math.max(10, BOSS_ATTACK_GEOMETRY.laserWidth * ppu);
      ctx.lineCap = "round";
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.moveTo(bossScreenPos.x, bossScreenPos.y - bossRadiusPx * 0.25);
      ctx.lineTo(endPx.x, endPx.y);
      ctx.stroke();

      ctx.strokeStyle = "#fffbeb";
      ctx.lineWidth = Math.max(4, BOSS_ATTACK_GEOMETRY.laserWidth * ppu * 0.38);
      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      ctx.moveTo(bossScreenPos.x, bossScreenPos.y - bossRadiusPx * 0.25);
      ctx.lineTo(endPx.x, endPx.y);
      ctx.stroke();
    }
  } else if (mech.kind === "shockwave-rings") {
    const cPx = worldToScreen(mech.center, camera, width, height);
    const elapsed = mech.durationSeconds - Math.max(0, mech.remainingSeconds);
    const ringSprite = getBossParticleImage(bossVisualKey, "shockwave-ring");
    for (const delay of [0, 0.36]) {
      const waveAge = elapsed - delay;
      if (waveAge <= 0) continue;
      const waveProgress = Math.min(
        1,
        waveAge / Math.max(0.05, mech.durationSeconds - 0.36),
      );
      const waveR = waveProgress * mech.maxRadius * ppu;
      if (ringSprite) {
        // True 1:1 circular size matching `Math.hypot` hit detection + crisp warm rim edge
        const size = waveR * 2.08;
        ctx.save();
        ctx.globalAlpha = Math.max(0.32, 1 - waveProgress * 0.42);
        ctx.drawImage(
          ringSprite,
          cPx.x - size / 2,
          cPx.y - size / 2,
          size,
          size,
        );
        ctx.globalAlpha = Math.max(0.35, 0.95 - waveProgress * 0.45);
        ctx.strokeStyle = "#fef3c7";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(cPx.x, cPx.y, Math.max(2, waveR), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        continue;
      }
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = Math.max(
        8,
        BOSS_ATTACK_GEOMETRY.shockwaveRingHalfThickness * ppu * 1.4,
      );
      ctx.globalAlpha = 0.68;
      ctx.beginPath();
      ctx.arc(cPx.x, cPx.y, waveR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "#fef08a";
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      ctx.arc(cPx.x, cPx.y, waveR, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (mech.kind === "safe-zone-cataclysm") {
    const cPx = worldToScreen(mech.center, camera, width, height);
    const safePx = worldToScreen(mech.safeCenter, camera, width, height);
    const arenaR = mech.arenaRadius * ppu;
    const safeR = mech.safeRadius * ppu;
    const progress =
      1 -
      Math.max(0, mech.remainingSeconds) / Math.max(0.05, mech.durationSeconds);

    // Outer painted crimson danger zone + crisp hairline sweep + bright sunlit safe sanctuary
    const drewOuter = drawPaintedRingDecal(
      ctx,
      cPx.x,
      cPx.y,
      arenaR,
      "telegraph-ring",
      0.48 + progress * 0.42,
      timeSeconds * 0.16,
    );
    if (!drewOuter) {
      ctx.fillStyle = `rgba(185, 28, 28, ${0.12 + progress * 0.2})`;
      ctx.beginPath();
      ctx.arc(cPx.x, cPx.y, arenaR, 0, Math.PI * 2);
      ctx.fill();
    }
    drawTimingSweepRing(ctx, cPx.x, cPx.y, arenaR, progress, "#fef08a");

    drawGroundGlow(
      ctx,
      safePx.x,
      safePx.y,
      safeR * 1.15,
      safeR * 1.15,
      "236, 253, 245",
      0.34 + Math.sin(timeSeconds * 8) * 0.08,
    );
    const drewSafe = drawPaintedRingDecal(
      ctx,
      safePx.x,
      safePx.y,
      safeR,
      "safe-ring",
      0.96,
      -timeSeconds * 0.22,
    );
    if (!drewSafe) {
      ctx.fillStyle = "rgba(34, 197, 94, 0.24)";
      ctx.strokeStyle = "#16a34a";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(safePx.x, safePx.y, safeR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (
    mech.kind === "triple-dash-chain" &&
    mech.passPhase === "dashing"
  ) {
    const streakImg = getBossParticleImage(bossVisualKey, "dash-dust-streak");
    if (streakImg) {
      const dashAngle = Math.atan2(-mech.dashDir.y, mech.dashDir.x);
      const streakW = Math.max(110, bossRadiusPx * 3.4);
      const streakH = streakW * 0.45;
      ctx.save();
      ctx.translate(bossScreenPos.x, bossScreenPos.y - bossRadiusPx * 0.1);
      ctx.rotate(dashAngle);
      ctx.globalAlpha = 0.85;
      ctx.drawImage(streakImg, -streakW * 0.82, -streakH / 2, streakW, streakH);
      ctx.restore();
    }
  } else if (mech.kind === "triple-dash-chain" && mech.passPhase === "windup") {
    const toPx = worldToScreen(
      {
        x: bossPos.x + mech.dashDir.x * BOSS_ATTACK_GEOMETRY.dashPassDistance,
        y: bossPos.y + mech.dashDir.y * BOSS_ATTACK_GEOMETRY.dashPassDistance,
      },
      camera,
      width,
      height,
    );
    if (
      !drawPaintedLaneDecal(
        ctx,
        bossScreenPos.x,
        bossScreenPos.y,
        toPx.x,
        toPx.y,
        BOSS_ATTACK_GEOMETRY.dashWidth * ppu,
        0.84,
      )
    ) {
      ctx.strokeStyle = "rgba(185, 28, 28, 0.4)";
      ctx.lineWidth = BOSS_ATTACK_GEOMETRY.dashWidth * ppu;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(bossScreenPos.x, bossScreenPos.y);
      ctx.lineTo(toPx.x, toPx.y);
      ctx.stroke();
    }
  } else if (mech.kind === "gravity-singularity") {
    const cPx = worldToScreen(mech.center, camera, width, height);
    if (mech.phase === "pull") {
      const pullR = mech.pullRadius * ppu;
      const inward = (timeSeconds * 2.2) % 1;
      ctx.strokeStyle = "rgba(126, 34, 206, 0.72)";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(cPx.x, cPx.y, pullR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(cPx.x, cPx.y, pullR * (1 - inward), 0, Math.PI * 2);
      ctx.stroke();
    } else {
      const slamR = mech.slamRadius * ppu;
      const prog = 1 - Math.max(0, mech.remainingSeconds) / 0.62;
      ctx.fillStyle = `rgba(220, 38, 38, ${0.18 + prog * 0.25})`;
      ctx.strokeStyle = "#dc2626";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cPx.x, cPx.y, slamR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cPx.x, cPx.y, slamR * prog, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (mech.kind === "arena-wall-sweep") {
    const progress =
      1 -
      Math.max(0, mech.remainingSeconds) / Math.max(0.05, mech.durationSeconds);
    const wallX = mech.origin.x + progress * mech.sweepDistance;
    const topPx = worldToScreen(
      { x: wallX, y: mech.origin.y - mech.spanHalfLength },
      camera,
      width,
      height,
    );
    const gapTopPx = worldToScreen(
      { x: wallX, y: mech.gapCenter - mech.gapHalfWidth },
      camera,
      width,
      height,
    );
    const gapBotPx = worldToScreen(
      { x: wallX, y: mech.gapCenter + mech.gapHalfWidth },
      camera,
      width,
      height,
    );
    const botPx = worldToScreen(
      { x: wallX, y: mech.origin.y + mech.spanHalfLength },
      camera,
      width,
      height,
    );
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = Math.max(12, 0.7 * ppu);
    ctx.lineCap = "round";
    ctx.globalAlpha = 0.78;
    // Upper light wall segment
    ctx.beginPath();
    ctx.moveTo(topPx.x, topPx.y);
    ctx.lineTo(gapTopPx.x, gapTopPx.y);
    ctx.stroke();
    // Lower light wall segment
    ctx.beginPath();
    ctx.moveTo(gapBotPx.x, gapBotPx.y);
    ctx.lineTo(botPx.x, botPx.y);
    ctx.stroke();
    // Bright white core + emerald SAFE GAP cue
    ctx.strokeStyle = "#fffbeb";
    ctx.lineWidth = 4;
    ctx.globalAlpha = 0.95;
    ctx.beginPath();
    ctx.moveTo(topPx.x, topPx.y);
    ctx.lineTo(gapTopPx.x, gapTopPx.y);
    ctx.moveTo(gapBotPx.x, gapBotPx.y);
    ctx.lineTo(botPx.x, botPx.y);
    ctx.stroke();
    ctx.strokeStyle = "#22c55e";
    ctx.lineWidth = 2.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(gapTopPx.x, gapTopPx.y + 4);
    ctx.lineTo(gapBotPx.x, gapBotPx.y - 4);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (mech.kind === "echo-afterimage") {
    const elapsed = mech.durationSeconds - Math.max(0, mech.remainingSeconds);
    mech.echoes.forEach((echo, idx) => {
      if (mech.detonatedIndices.includes(idx)) return;
      const cPx = worldToScreen(echo.center, camera, width, height);
      const rPx = mech.radius * ppu;
      const prog = Math.max(0, Math.min(1, elapsed / echo.triggerAtElapsed));
      ctx.fillStyle = `rgba(126, 34, 206, ${0.14 + prog * 0.24})`;
      ctx.strokeStyle = "#7e22ce";
      ctx.lineWidth = 2.4;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(cPx.x, cPx.y, rPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(cPx.x, cPx.y, rPx * prog, 0, Math.PI * 2);
      ctx.stroke();
    });
  } else if (mech.kind === "mirror-clones") {
    for (const clonePos of mech.clones) {
      const cPx = worldToScreen(clonePos, camera, width, height);
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = accentColor;
      ctx.strokeStyle = "#263349";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(
        cPx.x,
        cPx.y - bossRadiusPx * 0.35,
        bossRadiusPx * 0.85,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = "#475569";
      ctx.font = "800 10px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("DECOY", cPx.x, cPx.y - bossRadiusPx * 1.3);
    }
  } else if (mech.kind === "checkerboard-blast") {
    const elapsed = mech.durationSeconds - Math.max(0, mech.remainingSeconds);
    const activeRound = !mech.detonatedRounds.includes(0) ? 0 : 1;
    const parity = activeRound === 0 ? 0 : 1;
    const triggerAt = activeRound === 0 ? 0.85 : 1.65;
    const prevAt = activeRound === 0 ? 0 : 0.85;
    const prog = Math.max(
      0,
      Math.min(1, (elapsed - prevAt) / (triggerAt - prevAt)),
    );
    const halfW = (mech.cols * mech.tileSize) / 2;
    const halfH = (mech.rows * mech.tileSize) / 2;
    for (let r = 0; r < mech.rows; r += 1) {
      for (let c = 0; c < mech.cols; c += 1) {
        const tl = worldToScreen(
          {
            x: mech.center.x - halfW + c * mech.tileSize,
            y: mech.center.y - halfH + r * mech.tileSize,
          },
          camera,
          width,
          height,
        );
        const wPx = mech.tileSize * ppu;
        const hPx = mech.tileSize * ppu;
        const isDanger = (c + r) % 2 === parity;
        ctx.fillStyle = isDanger
          ? `rgba(220, 38, 38, ${0.14 + prog * 0.28})`
          : "rgba(34, 197, 94, 0.08)";
        ctx.strokeStyle = isDanger
          ? "rgba(220, 38, 38, 0.72)"
          : "rgba(22, 163, 74, 0.35)";
        ctx.lineWidth = isDanger ? 2 : 1;
        ctx.fillRect(tl.x, tl.y, wPx, hPx);
        ctx.strokeRect(tl.x, tl.y, wPx, hPx);
      }
    }
  } else if (mech.kind === "donut-ring") {
    const cPx = worldToScreen(mech.center, camera, width, height);
    const outerR = mech.outerRadius * ppu;
    const innerR = mech.innerSafeRadius * ppu;
    const prog =
      1 -
      Math.max(0, mech.remainingSeconds) / Math.max(0.05, mech.durationSeconds);
    // Donut ring — 1:1 true circular hitboxes + crisp timing sweep + glowing safe center
    const donutRingImg = getBossParticleImage(bossVisualKey, "shockwave-ring");
    const drewDonutTelegraph = drawPaintedRingDecal(
      ctx,
      cPx.x,
      cPx.y,
      outerR,
      "telegraph-ring",
      0.42 + prog * 0.42,
      timeSeconds * 0.14,
      1,
    );
    if (!drewDonutTelegraph && !donutRingImg) {
      ctx.fillStyle = `rgba(185, 28, 28, ${0.14 + prog * 0.22})`;
      ctx.beginPath();
      ctx.arc(cPx.x, cPx.y, outerR, 0, Math.PI * 2);
      ctx.arc(cPx.x, cPx.y, innerR, 0, Math.PI * 2, true);
      ctx.fill("evenodd");
    }
    if (donutRingImg) {
      ctx.save();
      ctx.globalAlpha = 0.28 + prog * 0.68;
      const dSize = outerR * 2.08;
      ctx.drawImage(
        donutRingImg,
        cPx.x - dSize / 2,
        cPx.y - dSize / 2,
        dSize,
        dSize,
      );
      ctx.restore();
    }
    drawTimingSweepRing(ctx, cPx.x, cPx.y, outerR, prog, "#fef08a", innerR);
    drawGroundGlow(
      ctx,
      cPx.x,
      cPx.y,
      innerR * 1.12,
      innerR * 1.12,
      "236, 253, 245",
      0.34 + Math.sin(timeSeconds * 8) * 0.08,
    );
    const drewSafeCenter = drawPaintedRingDecal(
      ctx,
      cPx.x,
      cPx.y,
      innerR,
      "safe-ring",
      0.95,
      -timeSeconds * 0.2,
      1,
    );
    if (!drewSafeCenter) {
      ctx.strokeStyle = "#16a34a";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cPx.x, cPx.y, innerR, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (mech.kind === "pie-sweep") {
    const elapsed = mech.durationSeconds - Math.max(0, mech.remainingSeconds);
    const stepDur = mech.durationSeconds / mech.wedgeCount;
    const activeWedge = Math.min(
      mech.wedgeCount - 1,
      Math.floor(elapsed / stepDur),
    );
    const prog = Math.max(
      0,
      Math.min(1, (elapsed - activeWedge * stepDur) / (stepDur * 0.82)),
    );
    const cPx = worldToScreen(mech.center, camera, width, height);
    const rPx = mech.radius * ppu;
    const wedgeA = mech.baseAngleRad + activeWedge * (Math.PI / 2);
    ctx.fillStyle = `rgba(220, 38, 38, ${0.16 + prog * 0.28})`;
    ctx.strokeStyle = "#dc2626";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(cPx.x, cPx.y);
    ctx.arc(
      cPx.x,
      cPx.y,
      rPx,
      wedgeA - mech.coneHalfAngleRad,
      wedgeA + mech.coneHalfAngleRad,
    );
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (mech.kind === "rotating-cross-laser") {
    const prog =
      1 -
      Math.max(0, mech.remainingSeconds) / Math.max(0.05, mech.durationSeconds);
    const rot =
      mech.baseAngleRad + prog * mech.sweepArcRad * mech.rotateDirection;
    for (let i = 0; i < 4; i += 1) {
      const a = rot + (i * Math.PI) / 2;
      const endPx = worldToScreen(
        {
          x: bossPos.x + Math.cos(a) * mech.length,
          y: bossPos.y + Math.sin(a) * mech.length,
        },
        camera,
        width,
        height,
      );
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = Math.max(10, BOSS_ATTACK_GEOMETRY.laserWidth * ppu);
      ctx.lineCap = "round";
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.moveTo(bossScreenPos.x, bossScreenPos.y - bossRadiusPx * 0.2);
      ctx.lineTo(endPx.x, endPx.y);
      ctx.stroke();
      ctx.strokeStyle = "#fffbeb";
      ctx.lineWidth = Math.max(4, BOSS_ATTACK_GEOMETRY.laserWidth * ppu * 0.36);
      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      ctx.moveTo(bossScreenPos.x, bossScreenPos.y - bossRadiusPx * 0.2);
      ctx.lineTo(endPx.x, endPx.y);
      ctx.stroke();
    }
  } else if (mech.kind === "fissure-lines") {
    const dir = { x: Math.cos(mech.angleRad), y: Math.sin(mech.angleRad) };
    const perp = { x: -dir.y, y: dir.x };
    const elapsed = mech.durationSeconds - Math.max(0, mech.remainingSeconds);
    const fissureImg = getBossParticleImage(bossVisualKey, "fissure-crack");
    for (const lane of [0, -1, 1]) {
      const isActive =
        (lane === 0 && !mech.detonatedBatches.includes(0)) ||
        (lane !== 0 && !mech.detonatedBatches.includes(1));
      if (!isActive) continue;
      // Match exact runtime detonation timing (center at 0.42s, sides at 0.82s)
      const laneProg = Math.max(
        0,
        Math.min(1, elapsed / (lane === 0 ? 0.42 : 0.82)),
      );
      const start = {
        x:
          mech.origin.x +
          perp.x * lane * BOSS_ATTACK_GEOMETRY.fissureSideOffset,
        y:
          mech.origin.y +
          perp.y * lane * BOSS_ATTACK_GEOMETRY.fissureSideOffset,
      };
      const end = {
        x: start.x + dir.x * mech.length,
        y: start.y + dir.y * mech.length,
      };
      const sPx = worldToScreen(start, camera, width, height);
      const ePx = worldToScreen(end, camera, width, height);
      if (fissureImg) {
        const dx = ePx.x - sPx.x;
        const dy = ePx.y - sPx.y;
        const lenPx = Math.hypot(dx, dy);
        const hPx = Math.max(44, mech.width * ppu * 2.1);
        const imminent = laneProg >= 0.72;
        ctx.save();
        ctx.translate((sPx.x + ePx.x) / 2, (sPx.y + ePx.y) / 2);
        ctx.rotate(Math.atan2(dy, dx));
        // Ember warning glow underneath so the lane pops loudly off the grass
        drawGroundGlow(
          ctx,
          0,
          0,
          lenPx * 0.54,
          Math.max(16, mech.width * ppu * 0.92),
          imminent ? "251, 191, 36" : "220, 38, 38",
          0.24 + laneProg * 0.32,
        );
        ctx.globalAlpha = 0.45 + laneProg * 0.55;
        ctx.drawImage(fissureImg, -lenPx / 2, -hPx / 2, lenPx, hPx);
        // Crisp charging ember core line filling left-to-right up to detonation
        ctx.strokeStyle = imminent ? "#fef9c3" : "#fb923c";
        ctx.globalAlpha = imminent ? 0.96 : 0.72;
        ctx.lineWidth = imminent ? 4 : 2.2;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-lenPx / 2, 0);
        ctx.lineTo(-lenPx / 2 + lenPx * laneProg, 0);
        ctx.stroke();
        ctx.restore();
        continue;
      }
      if (
        drawPaintedLaneDecal(
          ctx,
          sPx.x,
          sPx.y,
          ePx.x,
          ePx.y,
          mech.width * ppu,
          lane === 0 ? 0.8 : 0.56,
        )
      ) {
        continue;
      }
      ctx.strokeStyle =
        lane === 0 ? "rgba(220, 38, 38, 0.55)" : "rgba(234, 88, 12, 0.36)";
      ctx.lineWidth = Math.max(8, mech.width * ppu);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(sPx.x, sPx.y);
      ctx.lineTo(ePx.x, ePx.y);
      ctx.stroke();
    }
  } else if (mech.kind === "leap-slam") {
    // Grounded looming shadow + painted impact rim is rendered beneath the boss in actorsRenderer.ts
    // so the boss visibly drops onto its own shadow instead of under a floating red circle.
  } else if (mech.kind === "minefield-bombs") {
    const elapsed = mech.durationSeconds - Math.max(0, mech.remainingSeconds);
    mech.bombs.forEach((bomb, idx) => {
      if (mech.detonatedIndices.includes(idx)) return;
      const bPx = worldToScreen(bomb.center, camera, width, height);
      const rPx = mech.radius * ppu;
      const prog = Math.max(0, Math.min(1, elapsed / bomb.triggerAtElapsed));
      ctx.fillStyle = `rgba(249, 115, 22, ${0.14 + prog * 0.28})`;
      ctx.strokeStyle = "#ea580c";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(bPx.x, bPx.y, rPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(bPx.x, bPx.y, rPx * prog, 0, Math.PI * 2);
      ctx.stroke();
      // Dark bomb core dot
      ctx.fillStyle = "#1e293b";
      ctx.beginPath();
      ctx.arc(bPx.x, bPx.y, 6, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (mech.kind === "sniper-lockon") {
    const locked = mech.lockedAngleRad !== null;
    const angle = mech.lockedAngleRad ?? Math.atan2(0, -1);
    const endPx = worldToScreen(
      {
        x: bossPos.x + Math.cos(angle) * mech.range,
        y: bossPos.y + Math.sin(angle) * mech.range,
      },
      camera,
      width,
      height,
    );
    ctx.strokeStyle = locked ? "#fef08a" : "#ef4444";
    ctx.lineWidth = locked ? 4.5 : 2.2;
    if (!locked) ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(bossScreenPos.x, bossScreenPos.y - bossRadiusPx * 0.2);
    ctx.lineTo(endPx.x, endPx.y);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (mech.kind === "tethered-orb-web") {
    const pts = mech.orbs.map((o) => worldToScreen(o, camera, width, height));
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 5;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    pts.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.stroke();
    ctx.globalAlpha = 1;
    for (const p of pts) {
      ctx.fillStyle = "#38bdf8";
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (mech.kind === "wind-push-wave") {
    const cPx = worldToScreen(mech.center, camera, width, height);
    const rPx = mech.radius * ppu;
    const prog =
      1 -
      Math.max(0, mech.remainingSeconds) / Math.max(0.05, mech.durationSeconds);
    ctx.strokeStyle = "#0284c7";
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(cPx.x, cPx.y, rPx, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    // Expanding wind chevron ring showing push direction
    ctx.fillStyle = `rgba(56, 189, 248, ${0.12 + prog * 0.2})`;
    ctx.beginPath();
    ctx.arc(cPx.x, cPx.y, rPx * prog, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
