import {
  DEFAULT_NPC_INTERACT_KEY_LABEL,
  getNpcPromptLabel,
  type NpcFallbackShape,
  type NpcInstance,
} from "../../logic/npc";
import {
  type WorldCamera,
  worldToScreen,
} from "../../logic/wandererSimulation";
import { drawWorldLabel } from "./canvasHelpers";
import { drawVisualSetSlot } from "./visualSetResolver";

/**
 * Resolves the fallback geometric silhouette for an NPC or interactable object.
 */
function resolveNpcFallbackShape(npc: NpcInstance): NpcFallbackShape {
  if (npc.definition.visual?.shape) return npc.definition.visual.shape;
  switch (npc.definition.category) {
    case "station":
      return "stall";
    case "shrine":
      return "shrine";
    case "container":
      return "chest";
    case "signpost":
      return "sign";
    default:
      return "figure";
  }
}

/**
 * Draws a simple sketchbook silhouette when an NPC has no custom `visualSet`.
 */
function drawNpcFallbackShape(
  ctx: CanvasRenderingContext2D,
  shape: NpcFallbackShape,
  x: number,
  y: number,
  ppu: number,
  scale: number,
  accentColor: string,
  facing: -1 | 1,
  bobOffset: number,
): void {
  const s = ppu * scale;
  ctx.save();
  ctx.translate(x, y);

  // Soft ground shadow
  ctx.fillStyle = "rgba(38, 51, 73, 0.2)";
  ctx.beginPath();
  ctx.ellipse(0, 3, s * 0.42, s * 0.17, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#263349";
  ctx.lineWidth = 2.1;

  if (shape === "stall") {
    // Timber merchant counter + striped awning
    ctx.fillStyle = "#b08968";
    ctx.beginPath();
    ctx.roundRect(-s * 0.56, -s * 0.46, s * 1.12, s * 0.48, 5);
    ctx.fill();
    ctx.stroke();

    // Canopy posts
    ctx.fillStyle = "#7f5539";
    ctx.fillRect(-s * 0.5, -s * 0.96, s * 0.08, s * 0.52);
    ctx.strokeRect(-s * 0.5, -s * 0.96, s * 0.08, s * 0.52);
    ctx.fillRect(s * 0.42, -s * 0.96, s * 0.08, s * 0.52);
    ctx.strokeRect(s * 0.42, -s * 0.96, s * 0.08, s * 0.52);

    // Awning roof
    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.moveTo(-s * 0.64, -s * 0.9);
    ctx.lineTo(s * 0.64, -s * 0.9);
    ctx.lineTo(s * 0.54, -s * 1.16);
    ctx.lineTo(-s * 0.54, -s * 1.16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
    return;
  }

  if (shape === "chest") {
    ctx.fillStyle = "#9c6644";
    ctx.beginPath();
    ctx.roundRect(
      -s * 0.38,
      -s * 0.42 + bobOffset * 0.3,
      s * 0.76,
      s * 0.42,
      6,
    );
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.roundRect(-s * 0.1, -s * 0.28 + bobOffset * 0.3, s * 0.2, s * 0.16, 3);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (shape === "shrine") {
    ctx.fillStyle = "#d8d0be";
    ctx.beginPath();
    ctx.roundRect(-s * 0.34, -s * 0.2, s * 0.68, s * 0.22, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#e8e0cf";
    ctx.beginPath();
    ctx.roundRect(-s * 0.2, -s * 0.86, s * 0.4, s * 0.68, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.arc(0, -s * 0.56 + bobOffset, s * 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (shape === "sign") {
    ctx.fillStyle = "#8d6e63";
    ctx.fillRect(-s * 0.06, -s * 0.68, s * 0.12, s * 0.7);
    ctx.strokeRect(-s * 0.06, -s * 0.68, s * 0.12, s * 0.7);

    ctx.fillStyle = "#efe5d1";
    ctx.beginPath();
    ctx.roundRect(-s * 0.38, -s * 0.86, s * 0.76, s * 0.34, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = accentColor;
    ctx.fillRect(-s * 0.26, -s * 0.73, s * 0.52, s * 0.06);
    ctx.restore();
    return;
  }

  // Default character / custom figure
  ctx.scale(facing, 1);
  ctx.translate(0, bobOffset);

  // Cloak / torso
  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.roundRect(-s * 0.24, -s * 0.66, s * 0.48, s * 0.62, [10, 10, 6, 6]);
  ctx.fill();
  ctx.stroke();

  // Head
  ctx.fillStyle = "#fffaf0";
  ctx.beginPath();
  ctx.arc(0, -s * 0.84, s * 0.21, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Simple expressive eye facing forward
  ctx.fillStyle = "#263349";
  ctx.beginPath();
  ctx.arc(s * 0.08, -s * 0.86, Math.max(1.8, s * 0.036), 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Renders an NPC or non-player interactable object with optional custom visual set,
 * highlight ring when in range, and `[G]` interaction prompt label.
 *
 * @param ctx - Canvas 2D context
 * @param npc - Live NPC instance to render
 * @param camera - Active world camera
 * @param width - Canvas CSS width
 * @param height - Canvas CSS height
 * @param timeSeconds - Elapsed animation time in seconds
 * @param isHighlighted - True when the player is within interaction radius and this is the active target
 * @param interactKeyLabel - Keycap label shown in the interaction prompt pill
 */
export function drawNpc(
  ctx: CanvasRenderingContext2D,
  npc: NpcInstance,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
  isHighlighted: boolean,
  interactKeyLabel: string = DEFAULT_NPC_INTERACT_KEY_LABEL,
): void {
  if (npc.disabled) return;

  const ppu = camera.pixelsPerUnit * camera.zoom;
  const sp = worldToScreen(npc.position, camera, width, height);
  const scale = npc.definition.visual?.scale ?? 1;
  const accentColor = npc.definition.visual?.accentColor ?? "#d97706";
  const shouldBob =
    npc.definition.visual?.bobbing ?? npc.definition.category === "character";
  const bobOffset = shouldBob
    ? Math.sin(timeSeconds * 2.6 + npc.position.x * 1.3) * 2.4
    : 0;

  if (isHighlighted) {
    const pulse = 1 + Math.sin(timeSeconds * 5) * 0.06;
    ctx.save();
    ctx.fillStyle = `${accentColor}26`;
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(
      sp.x,
      sp.y + 3,
      ppu * 0.62 * scale * pulse,
      ppu * 0.28 * scale * pulse,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  const drewCustom = drawVisualSetSlot(
    ctx,
    npc.definition.visual?.visualSet,
    npc.definition.visual?.slotName ?? "idle",
    {
      defaultSlot: "idle",
      elapsedMs: timeSeconds * 1000,
      facingDirX: npc.facing,
      motionState: "idle",
      ppu,
      scaleWorldUnits: scale,
      screenX: sp.x,
      screenY: sp.y,
      timeSeconds,
    },
  );

  if (!drewCustom) {
    drawNpcFallbackShape(
      ctx,
      resolveNpcFallbackShape(npc),
      sp.x,
      sp.y,
      ppu,
      scale,
      accentColor,
      npc.facing,
      bobOffset,
    );
  }

  const shape = resolveNpcFallbackShape(npc);
  const labelOffset =
    shape === "stall" ? ppu * scale * 1.48 : ppu * scale * 1.32;
  const labelY = sp.y - labelOffset + bobOffset * 0.5;

  if (isHighlighted) {
    drawWorldLabel(
      ctx,
      sp.x,
      labelY,
      `[${interactKeyLabel}] ${getNpcPromptLabel(npc)}`,
      "#fffaf0",
      npc.definition.visual?.labelColor ?? accentColor,
    );
  } else if (npc.definition.name) {
    drawWorldLabel(
      ctx,
      sp.x,
      labelY,
      npc.definition.name,
      "rgba(255, 250, 240, 0.88)",
      npc.definition.visual?.labelColor ?? accentColor,
    );
  }
}
