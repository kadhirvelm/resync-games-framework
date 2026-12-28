import type { GameplayState } from "../../logic/gameplayLoop";
import {
  caveFocus,
  caveHalfWidth,
  isTutorialGateOpen,
  TUTORIAL_DODGE_WAVE_X,
  TUTORIAL_EVOLVE_SHRINE_X,
  TUTORIAL_GATES,
  TUTORIAL_MOVE_RUNES,
  TUTORIAL_RANGED_STREAM_X,
  type TutorialState,
} from "../../logic/tutorial";
import type { GridPoint } from "../../logic/wandererSimulation";

type Project = (p: GridPoint) => GridPoint;
const plates = new Map<string, HTMLImageElement>();
/** Request each painting once, letting the original stone stand in while it loads. */
function cavePlate(name: string) {
  let image = plates.get(name);
  if (!image) {
    image = new Image();
    image.src = `/the-wanderers/terrain/sanctum/awakening-${name}.webp`;
    plates.set(name, image);
  }
  return image;
}
const edges = [-38, ...TUTORIAL_GATES.map((g) => g.x), 38];
const washes = [
  "#15133055",
  "#57329133",
  "#b8642222",
  "#006fa833",
  "#92264533",
  "#ffce7b33",
];

/** Soften a point light into the surrounding stone. */
function light(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
) {
  const glow = c.createRadialGradient(x, y, 0, x, y, r);
  glow.addColorStop(0, color);
  glow.addColorStop(1, "transparent");
  c.fillStyle = glow;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}

/** Paint contiguous cave plates, shadowed archways and the hazards under the actors. */
export function drawTutorialWorldEffects(
  c: CanvasRenderingContext2D,
  project: Project,
  u: number,
  t: TutorialState,
  time: number,
  width: number,
  height: number,
  player: GridPoint,
) {
  const stone = cavePlate("room"),
    river = cavePlate("river"),
    shrine = cavePlate("shrine"),
    bridge = cavePlate("bridge");
  const rooms = [stone, stone, shrine, river, stone, shrine];
  c.save();
  c.fillStyle = "#090f1a";
  c.fillRect(-16, -16, width + 32, height + 32);
  const mid = project({ x: 0, y: 0 }).y;
  const h = u * 10.6;
  for (const [i, left] of edges.entries()) {
    const right = edges[i + 1];
    if (right === undefined) break;
    const x = project({ x: left, y: 0 }).x;
    const w = project({ x: right, y: 0 }).x - x;
    if (x > width + 12 || x + w < -12) continue;
    c.save();
    c.translate(x, mid);
    if (i === 1 || i === 4) c.scale(1, -1);
    const plate = rooms[i]?.naturalWidth ? rooms[i] : stone;
    if (plate?.naturalWidth) c.drawImage(plate, 0, -h / 2, w + 1, h);
    else {
      c.fillStyle = "#344054";
      c.fillRect(0, -h / 2, w, h);
    }
    c.fillStyle = washes[i] ?? "transparent";
    c.fillRect(0, -h / 2, w, h);
    const shade = c.createLinearGradient(0, -h / 2, 0, h / 2);
    for (const stop of [0, 0.14, 0.86, 1])
      shade.addColorStop(
        stop,
        stop === 0 || stop === 1 ? "#090f1a" : "transparent",
      );
    c.fillStyle = shade;
    c.fillRect(0, -h / 2, w, h);
    const darkness = Math.max(
      0,
      Math.min(
        0.92,
        (Math.max(left - player.x, player.x - right) - 0.2) * 0.45,
      ),
    );
    c.fillStyle = `rgba(5,10,21,${darkness})`;
    c.fillRect(0, -h / 2, w, h);
    c.restore();
  }
  // Compass runes teach all 4 directions (W/A/S/D), then light the eastern trail once done.
  const allDirsMoved =
    t.movedDirs.w && t.movedDirs.a && t.movedDirs.s && t.movedDirs.d;
  for (const rune of TUTORIAL_MOVE_RUNES) {
    const p = project(rune.point);
    if (p.x < -u || p.x > width + u) continue;
    const lit = t.stage !== "move" || t.movedDirs[rune.dir];
    if (lit) light(c, p.x, p.y, u * 0.85, "#ffb43c66");
    c.save();
    c.translate(p.x, p.y);
    c.rotate(Math.PI / 4);
    c.lineWidth = 2;
    c.strokeStyle = lit ? "#ffdb82" : "#9b9fa5";
    c.fillStyle = lit ? "#fff1b9" : "#1b2533";
    c.strokeRect(-10, -10, 20, 20);
    c.fillRect(-6, -6, 12, 12);
    c.restore();
  }
  for (const wx of [-28.1, -25.2]) {
    const { x } = project({ x: wx, y: 0 });
    if (x < -u || x > width + u) continue;
    const lit = t.stage !== "move" || (allDirsMoved && player.x >= wx);
    if (lit) light(c, x, mid, u * 0.93, "#ffb43c66");
    c.save();
    c.translate(x, mid);
    c.rotate(Math.PI / 4);
    c.lineWidth = 2;
    c.strokeStyle = lit ? "#ffdb82" : allDirsMoved ? "#e2c07a" : "#64748b";
    c.fillStyle = lit ? "#fff1b9" : "#1b2533";
    c.strokeRect(-10, -10, 20, 20);
    c.fillRect(-6, -6, 12, 12);
    c.restore();
  }
  for (const gate of TUTORIAL_GATES) {
    const { x } = project({ x: gate.x, y: 0 });
    if (x < -u || x > width + u) continue;
    const open = isTutorialGateOpen(gate, t);
    const shadow = c.createLinearGradient(x - u, 0, x + u, 0);
    shadow.addColorStop(0, "transparent");
    shadow.addColorStop(0.5, "#050b17");
    shadow.addColorStop(1, "transparent");
    c.fillStyle = shadow;
    c.fillRect(x - u, mid - h / 2, 2 * u, h);
    if (open) {
      light(c, x, mid, u * 1.4, "#ffcc7277");
      continue;
    }
    c.save();
    c.translate(x, mid);
    c.scale(u, u);
    c.lineWidth = 0.035;
    c.strokeStyle = "#13182a";
    for (let j = -2; j <= 2; j++) {
      c.fillStyle = j % 2 ? "#394456" : "#50576a";
      c.beginPath();
      c.moveTo(-0.23, j * 0.41 - 0.17);
      c.lineTo(0.09, j * 0.41 - 0.25);
      c.lineTo(0.28, j * 0.41 + 0.08);
      c.lineTo(-0.05, j * 0.41 + 0.25);
      c.lineTo(-0.29, j * 0.41 + 0.1);
      c.closePath();
      c.fill();
      c.stroke();
    }
    c.strokeStyle = "#edc37d";
    c.beginPath();
    c.moveTo(0, -0.21);
    c.lineTo(0.13, 0);
    c.lineTo(0, 0.21);
    c.lineTo(-0.13, 0);
    c.closePath();
    c.stroke();
    c.restore();
  }
  const pulse = Math.sin(time * 3);
  for (const [wx, ink] of [
    [TUTORIAL_DODGE_WAVE_X, "#c699ff"],
    [TUTORIAL_RANGED_STREAM_X, "#63dfec"],
  ] as const) {
    const fissure = wx === TUTORIAL_DODGE_WAVE_X;
    if (fissure && t.stage !== "dodge") continue;
    const x = project({ x: wx, y: 0 }).x;
    if (x < -u || x > width + u) continue;
    c.save();
    c.translate(x, mid);
    c.scale(u, u);
    c.lineWidth = 0.035;
    c.strokeStyle = ink;
    c.shadowBlur = 13;
    c.shadowColor = ink;
    if (fissure || !river.naturalWidth) {
      c.fillStyle = "#101831";
      c.beginPath();
      for (const side of [-1, 1])
        for (let j = -40; j <= 40; j++) {
          const y = j * 0.1 * side;
          c.lineTo(
            side * (0.36 + 0.08 * Math.sin(y * 9) + 0.06 * Math.cos(j * 17)),
            y,
          );
        }
      c.closePath();
      c.fill();
      c.stroke();
    }
    c.fillStyle = ink;
    for (let j = 0; j < 32; j++) {
      c.globalAlpha = 0.55 + 0.42 * Math.sin(time * 4 + j);
      c.fillRect(
        Math.sin(j * 9) * 0.22,
        ((j * 0.91 + time * 0.6) % 7.8) - 3.9,
        0.035,
        0.11,
      );
    }
    if (
      !fissure &&
      TUTORIAL_GATES.some(
        (gate) => gate.requiredPast === "ranged" && isTutorialGateOpen(gate, t),
      )
    ) {
      c.shadowBlur = 0;
      c.globalAlpha = 1;
      if (bridge.naturalWidth > 0) {
        const bw = 2.55;
        const bh = bw * (bridge.naturalHeight / bridge.naturalWidth);
        // Subtle soft shadow under the bridge spanning the turquoise stream
        c.fillStyle = "rgba(8, 16, 28, 0.36)";
        c.beginPath();
        c.ellipse(0, 0.14, bw * 0.44, bh * 0.34, 0, 0, Math.PI * 2);
        c.fill();
        c.drawImage(bridge, -bw / 2, -bh / 2, bw, bh);
      } else {
        c.strokeStyle = "#2b1c22";
        c.fillStyle = "#c29767";
        for (let j = -3; j <= 3; j++) {
          c.fillRect(j * 0.21 - 0.1, -0.77, 0.21, 1.54);
          c.strokeRect(j * 0.21 - 0.1, -0.77, 0.21, 1.54);
        }
      }
    }
    c.restore();
  }
  if (t.stage === "evolve") {
    const altar = project({ x: TUTORIAL_EVOLVE_SHRINE_X, y: 0 });
    light(c, altar.x, mid, 2.5 * u, "#ffdb9277");
    c.strokeStyle = "#ffe3a6";
    c.lineWidth = 2;
    for (const radius of [1.42, 1.54]) {
      c.beginPath();
      c.arc(altar.x, mid, u * radius, 0, 2 * Math.PI);
      c.stroke();
    }
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5;
      c.fillStyle = "#ffe4a9";
      c.beginPath();
      c.arc(
        altar.x + Math.cos(a) * 1.48 * u,
        mid + Math.sin(a) * 1.48 * u,
        4,
        0,
        Math.PI * 2,
      );
      c.fill();
    }
  }
  const hero = project(player);
  light(c, hero.x, hero.y, u * (2.4 + pulse * 0.08), "#ffd98944");
  c.restore();
}

/** Lead with a nearby firefly. Place control hints beside their targets only within reach. */
export function drawCaveGuide(
  c: CanvasRenderingContext2D,
  project: Project,
  u: number,
  t: TutorialState,
  time: number,
  width: number,
  height: number,
  player: GridPoint,
  g: GameplayState,
  attack: string | undefined,
  dodge: string | undefined,
) {
  const { cue, point, delay } = caveFocus(t, g, player);
  const dx = point.x - player.x,
    dy = point.y - player.y;
  const dist = Math.hypot(dx, dy);
  const reach = Math.min(dist, 2.1, width / (3 * u));
  const ratio = reach / Math.max(0.01, dist);
  const x = player.x + dx * ratio;
  const lim = caveHalfWidth(x);
  const wisp = project({
    x,
    y: Math.max(-lim, Math.min(lim, player.y + dy * ratio)),
  });
  c.save();
  // Demonstrate the dash before giving away the binding. Leave a readable arc at rest.
  if (t.stage === "dodge" && Math.abs(dx) < 2.8) {
    const beat = time === 0 ? 1 : Math.min(1, (time % 2.3) * 2.6);
    const start = project(player);
    for (let i = 0; i < 10; i++) {
      const progress = Math.max(0, beat - i * 0.055);
      const px = start.x + progress * 3 * u,
        py = start.y - 12 - Math.sin(Math.PI * progress) * u * 0.46;
      if (!i) light(c, px, py, 34, "#ffca5488");
      c.globalAlpha = 1 - i / 11;
      c.fillStyle = "#ffe8ab";
      c.beginPath();
      c.arc(px, py, i === 0 ? 5 : 2, 0, 2 * Math.PI);
      c.fill();
    }
  } else if (dist > 2.5 || t.stage === "move") {
    const y = wisp.y - 12 + 5 * Math.sin(time * 3);
    light(c, wisp.x, y, 38, "#ffc03bba");
    c.fillStyle = "#fff9c9";
    c.shadowColor = "#ffbd30";
    c.shadowBlur = 9;
    for (let i = 0; i < 6; i++) {
      c.globalAlpha = 1 - i * 0.15;
      c.beginPath();
      c.arc(
        wisp.x - ((i * dx) / Math.max(0.01, dist)) * 7,
        y + ((i * dy) / Math.max(0.01, dist)) * 7 + Math.sin(time * 5 + i) * 2,
        5 - i * 0.78,
        0,
        Math.PI * 2,
      );
      c.fill();
    }
  }
  c.restore();
  // Compact engraved keycap glyphs replace white text plaques.
  if (t.stage === "exit") {
    const portal = project(point);
    c.save();
    for (let i = 0; i < 7; i++) {
      const phase = (time * 0.8 + i / 7) % 1;
      const px = portal.x - phase * u * 1.1;
      const py = portal.y - Math.sin(phase * Math.PI) * 18 + ((i % 3) - 1) * 14;
      c.globalAlpha = Math.sin(phase * Math.PI) * 0.8;
      c.fillStyle = "#99f6e4";
      c.beginPath();
      c.arc(px, py, 3.2 - phase * 1.4, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
    return;
  }

  if (cue === "none" || t.stageElapsedSeconds < delay) return;

  const hero = project(player),
    focus = project(point);
  const floatBob = Math.sin(time * 3.1) * 3;
  const glowPulse = 0.5 + 0.5 * Math.sin(time * 3.8);

  if (cue === "wasd") {
    const allMoved =
      t.movedDirs.w && t.movedDirs.a && t.movedDirs.s && t.movedDirs.d;
    if (allMoved) return;
    const cx = Math.max(80, Math.min(width - 80, hero.x));
    const cy =
      Math.max(72, Math.min(height - 120, hero.y - 1.55 * u)) + floatBob;
    const s = 20;
    const gap = 3;
    drawEngravedKeycap(c, cx, cy - s - gap, s, s, "W", t.movedDirs.w);
    drawEngravedKeycap(c, cx - s - gap, cy, s, s, "A", t.movedDirs.a);
    drawEngravedKeycap(c, cx, cy, s, s, "S", t.movedDirs.s);
    drawEngravedKeycap(c, cx + s + gap, cy, s, s, "D", t.movedDirs.d);
    return;
  }

  if (cue === "dodge") {
    if (Math.abs(dx) > 2.7) return;
    const cx = Math.max(90, Math.min(width - 90, hero.x));
    const cy =
      Math.max(64, Math.min(height - 118, hero.y - 1.55 * u)) + floatBob;
    const label = dodge ?? "SPACE";
    drawEngravedKeycap(
      c,
      cx,
      cy,
      Math.max(58, label.length * 10 + 18),
      22,
      label.toUpperCase(),
      glowPulse > 0.55,
    );
    return;
  }

  if (cue === "attack") {
    const near =
      dist < 3.8 ||
      (t.pickedRangedWeapon && t.stage === "ranged" && player.x > 5);
    if (!near && t.stageElapsedSeconds < 6) return;
    const anchor = near ? focus : hero;
    const cx = Math.max(70, Math.min(width - 70, anchor.x));
    const cy =
      Math.max(64, Math.min(height - 118, anchor.y - 1.5 * u)) + floatBob;
    if (attack && attack !== "LMB") {
      drawEngravedKeycap(
        c,
        cx,
        cy,
        Math.max(26, attack.length * 9 + 14),
        22,
        attack.toUpperCase(),
        glowPulse > 0.5,
      );
    } else {
      drawMouseLeftClickGlyph(c, cx, cy, glowPulse);
    }
    return;
  }

  if (cue === "level") {
    const cx = Math.max(80, Math.min(width - 80, hero.x));
    const cy =
      Math.max(64, Math.min(height - 118, hero.y - 1.55 * u)) + floatBob;
    drawEngravedKeycap(c, cx - 10, cy, 24, 24, "C", glowPulse > 0.4);
    // Tiny upward gold stat-boost arrow right beside the engraved C keycap
    c.save();
    c.fillStyle = `rgba(255, 224, 146, ${0.72 + glowPulse * 0.28})`;
    c.beginPath();
    c.moveTo(cx + 12, cy - 8);
    c.lineTo(cx + 20, cy + 2);
    c.lineTo(cx + 15, cy + 2);
    c.lineTo(cx + 15, cy + 8);
    c.lineTo(cx + 9, cy + 8);
    c.lineTo(cx + 9, cy + 2);
    c.lineTo(cx + 4, cy + 2);
    c.closePath();
    c.fill();
    c.restore();
    return;
  }

  if (cue === "interact") {
    if (dist > 1.75) return;
    if (t.stage === "gem" && !t.socketedGem && t.pickedRangedWeapon) {
      c.save();
      c.strokeStyle = `rgba(255, 224, 146, ${0.3 + glowPulse * 0.35})`;
      c.lineWidth = 2;
      c.setLineDash([6, 6]);
      c.lineDashOffset = -time * 28;
      c.beginPath();
      c.moveTo(focus.x, focus.y - 18);
      c.quadraticCurveTo(
        (focus.x + hero.x) / 2,
        Math.min(focus.y, hero.y) - 44,
        hero.x,
        hero.y - 22,
      );
      c.stroke();
      c.restore();
    }
    const cx = Math.max(60, Math.min(width - 60, focus.x));
    const cy =
      Math.max(64, Math.min(height - 118, focus.y - 1.38 * u)) + floatBob;
    drawEngravedKeycap(c, cx, cy, 24, 24, "G", glowPulse > 0.45);
  }
}

/** Draws a subtle dark-slate engraved keycap badge that blends into the cave. */
function drawEngravedKeycap(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  lit = false,
): void {
  c.save();
  c.fillStyle = lit ? "rgba(255, 224, 146, 0.24)" : "rgba(15, 22, 36, 0.72)";
  c.strokeStyle = lit
    ? "rgba(255, 228, 152, 0.95)"
    : "rgba(255, 224, 146, 0.56)";
  c.lineWidth = 1.6;
  c.beginPath();
  c.roundRect(x - w / 2, y - h / 2, w, h, 5);
  c.fill();
  c.stroke();
  c.fillStyle = lit ? "#fff8de" : "rgba(255, 245, 214, 0.9)";
  c.font = `700 ${Math.round(h * 0.54)}px var(--font-inter), Inter, system-ui, sans-serif`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText(label, x, y + 0.5);
  c.restore();
}

/** Draws a minimalist mouse outline with the left button softly glowing amber. */
function drawMouseLeftClickGlyph(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  pulse: number,
): void {
  c.save();
  const w = 18;
  const h = 26;
  c.fillStyle = "rgba(15, 22, 36, 0.74)";
  c.strokeStyle = "rgba(255, 224, 146, 0.78)";
  c.lineWidth = 1.6;
  c.beginPath();
  c.roundRect(x - w / 2, y - h / 2, w, h, 9);
  c.fill();
  c.stroke();
  c.beginPath();
  c.roundRect(
    x - w / 2 + 1.5,
    y - h / 2 + 1.5,
    w / 2 - 2,
    h * 0.44,
    [7, 0, 0, 0],
  );
  c.fillStyle = `rgba(255, 216, 112, ${0.58 + pulse * 0.36})`;
  c.fill();
  c.strokeStyle = "rgba(255, 224, 146, 0.52)";
  c.lineWidth = 1.2;
  c.beginPath();
  c.moveTo(x, y - h / 2 + 1.5);
  c.lineTo(x, y - h / 2 + h * 0.46);
  c.moveTo(x - w / 2 + 1.5, y - h / 2 + h * 0.46);
  c.lineTo(x + w / 2 - 1.5, y - h / 2 + h * 0.46);
  c.stroke();
  c.restore();
}

/** Starts all cave paintings, including those beyond the first gate. */
export function cavePaintings(): HTMLImageElement[] {
  return ["room", "river", "shrine", "bridge"].map(cavePlate);
}
