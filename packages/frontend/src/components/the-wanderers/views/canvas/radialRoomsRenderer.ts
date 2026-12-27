import {
  getRadialFloorPlanForX,
  type RadialFloorPlan,
  type TowerRoomRole,
} from "../../logic/towerRoomLayouts";
import {
  type WorldCamera,
  worldToScreen,
} from "../../logic/wandererSimulation";

/** Subtle translucent sketchbook tinting identifying each discrete room's role. */
const ROLE_FLOOR_TINTS: Readonly<
  Record<TowerRoomRole, { border: string; fill: string }>
> = {
  boss: {
    border: "rgba(220, 38, 38, 0.34)",
    fill: "rgba(220, 38, 38, 0.08)",
  },
  combat: {
    border: "rgba(38, 51, 73, 0.14)",
    fill: "rgba(38, 51, 73, 0.025)",
  },
  elite: {
    border: "rgba(180, 83, 9, 0.28)",
    fill: "rgba(245, 158, 11, 0.075)",
  },
  entry: {
    border: "rgba(22, 163, 74, 0.24)",
    fill: "rgba(34, 197, 94, 0.055)",
  },
  fountain: {
    border: "rgba(14, 165, 233, 0.34)",
    fill: "rgba(56, 189, 248, 0.095)",
  },
  relic: {
    border: "rgba(124, 58, 237, 0.3)",
    fill: "rgba(167, 139, 250, 0.085)",
  },
  treasure: {
    border: "rgba(202, 138, 4, 0.32)",
    fill: "rgba(250, 204, 21, 0.085)",
  },
};

/**
 * Renders the *Lost in Random*-style fluid room tinting and central circular
 * Boss Room medallion on Floors 1–3.
 * Doorway threshold dashes remain on the minimap only.
 * @param ctx - Canvas 2D context
 * @param camera - World camera projection
 * @param width - Viewport CSS width
 * @param height - Viewport CSS height
 * @param activeFloorMinX - Active floor min X
 * @param activeFloorMaxX - Active floor max X
 * @param timeSeconds - Elapsed animation time in seconds
 */
export function drawRadialFloorOverlay(
  ctx: CanvasRenderingContext2D,
  camera: WorldCamera,
  width: number,
  height: number,
  activeFloorMinX: number,
  activeFloorMaxX: number,
  timeSeconds: number,
): void {
  const midX = (activeFloorMinX + activeFloorMaxX) * 0.5;
  const plan: RadialFloorPlan | null = getRadialFloorPlanForX(midX);
  if (!plan) return;
  const ppu = camera.pixelsPerUnit * camera.zoom;

  ctx.save();
  // 1. Subtle floor polygon wash distinguishing room roles cleanly (viewport-culled)
  const minWorldX = camera.x - width / (2 * ppu) - 2;
  const maxWorldX = camera.x + width / (2 * ppu) + 2;
  const minWorldY = camera.y - height / (2 * ppu) - 2;
  const maxWorldY = camera.y + height / (2 * ppu) + 2;
  for (const room of plan.rooms) {
    if (room.polygon.length < 3) continue;
    let vis = false;
    for (const pt of room.polygon) {
      if (
        pt.x >= minWorldX &&
        pt.x <= maxWorldX &&
        pt.y >= minWorldY &&
        pt.y <= maxWorldY
      ) {
        vis = true;
        break;
      }
    }
    if (
      !vis &&
      (room.center.x < minWorldX - 18 ||
        room.center.x > maxWorldX + 18 ||
        room.center.y < minWorldY - 18 ||
        room.center.y > maxWorldY + 18)
    ) {
      continue;
    }
    const style = ROLE_FLOOR_TINTS[room.role];
    ctx.beginPath();
    room.polygon.forEach((pt, idx) => {
      const sp = worldToScreen(pt, camera, width, height);
      if (idx === 0) ctx.moveTo(sp.x, sp.y);
      else ctx.lineTo(sp.x, sp.y);
    });
    ctx.closePath();
    ctx.fillStyle = style.fill;
    ctx.fill();
  }

  // 2. Central circular Boss Room medallion ring
  const bc = worldToScreen(plan.bossCenter, camera, width, height);
  const brPx = plan.bossRadius * ppu;
  if (
    bc.x + brPx >= -80 &&
    bc.x - brPx <= width + 80 &&
    bc.y + brPx >= -80 &&
    bc.y - brPx <= height + 80
  ) {
    const pulse = 0.85 + Math.sin(timeSeconds * 1.9) * 0.15;
    ctx.strokeStyle =
      plan.biome === "frost"
        ? `rgba(56, 189, 248, ${0.26 * pulse})`
        : plan.biome === "fire"
          ? `rgba(234, 88, 12, ${0.28 * pulse})`
          : `rgba(34, 197, 94, ${0.26 * pulse})`;
    ctx.lineWidth = Math.max(3, 0.22 * ppu);
    ctx.beginPath();
    ctx.arc(bc.x, bc.y, brPx * 0.86, 0, Math.PI * 2);
    ctx.stroke();

    ctx.setLineDash([12, 10]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(bc.x, bc.y, brPx * 0.56, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}
