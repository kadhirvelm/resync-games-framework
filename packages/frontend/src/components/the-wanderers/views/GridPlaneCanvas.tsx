"use client";

import type { VisualSetDefinition } from "@resync-game-framework/api";
import type { MutableRefObject } from "react";
import { useEffect, useRef } from "react";
import type { FootstepContext } from "../audio/useTheWanderersAudio";
import {
  THE_WANDERERS_AUDIO_IDS,
  type TheWanderersAudioId,
} from "../data/audio";
import type {
  AffinityPath,
  BoostAbilityId,
  ItemDefinition,
} from "../data/regionContent";
import { getTempBuffBonuses } from "../logic/abilities";
import { computeAuraPlayerBonuses } from "../logic/auras";
import {
  applyChargeToBeamSpec,
  type BeamSkillSpec,
  getBeamSpecFromRecipe,
} from "../logic/beamSkills";
import type { CompanionInstance } from "../logic/companions";
import type { CoopPartyMember } from "../logic/coopMultiplayer";
import {
  DEFAULT_FOG_REVEAL_RADIUS,
  type FogOfWarState,
  getExploredPercent,
  revealFogAt,
} from "../logic/fogOfWar";
import {
  type AllocatedStats,
  castEquippedAbility,
  DEFAULT_PUNCH_ABILITY,
  type DiscoveryToast,
  type DyingEnemy,
  type EnemyInstance,
  firePassiveTriggers,
  type GameplayEvent,
  type GameplayState,
  getEffectiveMeleeSpec,
  getEffectiveRangedSpec,
  getEquippedAbilityInSlot,
  getEquippedMovementAbility,
  getVisibleBoss,
  HOTBAR_SLOT_INDICES,
  type HotbarSlotIndex,
  INK_NOVA_MANA_COST,
  isRunControllable,
  PLAYER_HURT_FLASH_SECONDS,
  type RunStats,
  type RunStatus,
  requestBasicAttack,
  requestInkNova,
  resetComboOnDodge,
  stepGameplayLoop,
  triggerInkNova,
  triggerRangedAttack,
} from "../logic/gameplayLoop";
import {
  castEquippedMovementAbility,
  castLivePower,
  liveCollision,
} from "../logic/livePower";
import {
  advanceMeleeCharge,
  beginMeleeCharge,
  getMeleeChargeRatio,
  type MeleeChargeState,
} from "../logic/meleeSkills";
import { canPhaseThroughObstacles } from "../logic/movementMechanics";
import {
  DEFAULT_NPC_INTERACT_KEY_CODE,
  DEFAULT_NPC_INTERACT_KEY_LABEL,
  findNearestInteractableNpc,
  getNpcPromptLabel,
  interactWithNearestNpc,
  isNpcAvailable,
  type NearbyNpcHudSnapshot,
  type NpcInstance,
  resolveNpcCollision,
} from "../logic/npc";
import {
  advanceRangedCharge,
  beginRangedCharge,
  getChargeRatio,
  type RangedChargeState,
} from "../logic/rangedProjectiles";
import {
  collectEnemyStatusBadges,
  collectPlayerStatusBadges,
  formatStatusSignature,
  type StatusBadge,
} from "../logic/statusIndicators";
import {
  applyAttackLunge,
  cancelDodgeIntoStrike,
  canTriggerDodge,
  type GridPoint,
  requestDodge,
  screenToWorld,
  stepCamera,
  stepWanderer,
  type WandererActivity,
  type WandererConfig,
  type WandererState,
  type WorldCamera,
  worldToScreen,
} from "../logic/wandererSimulation";
import {
  getRegionName,
  getSurfaceAt,
  resolveWorldPosition,
  resolveWorldStep,
  type WorldMapData,
  type WorldProp,
} from "../logic/worldMap";
import styles from "../TheWanderersExperience.module.scss";
import {
  drawActiveAuras,
  drawAttackEffects,
  drawBeamChargeTelegraph,
  drawBoostPickup,
  drawCharacterEvolutionFlair,
  drawChargeIndicator,
  drawCombatShards,
  drawCompanion,
  drawDifficultyRings,
  drawDyingEnemy,
  drawEnemy,
  drawEnemyProjectiles,
  drawEngravedOriginControls,
  drawFloatingTexts,
  drawForageSpot,
  drawGroundHazards,
  drawItemPickup,
  drawLoreSpots,
  drawNpc,
  drawPerfectDodgeEmpowerRing,
  drawPlayerHurtVignette,
  drawPlayerProjectiles,
  drawPowerLabVisualCues,
  drawTeammate,
  drawVisualSetSlot,
} from "./gameplayCanvasRenderer";

/** Optional custom drawn terrain layer rendered over the sketchbook ground. */
export interface CustomTerrainLayer {
  id: string;
  layer: "terrain-bg" | "terrain-fg";
  position: GridPoint;
  scaleWorldUnits?: number;
  slotName?: string;
  visualSet: VisualSetDefinition;
}

/** Optional custom drawn world prop depth-sorted alongside props and actors. */
export interface CustomWorldProp {
  id: string;
  position: GridPoint;
  scaleWorldUnits?: number;
  slotName?: string;
  visualSet?: VisualSetDefinition;
}

/** Boss vitals snapshot shown in the top-center HUD when engaged. */
export interface BossHudSnapshot {
  health: number;
  maxHealth: number;
  name: string;
  statuses: StatusBadge[];
}

/** Live HUD snapshot for one equipped ability slot (`1`–`3`). */
export interface AbilitySlotHudSnapshot {
  charges?: number;
  color: string;
  cooldownRemaining: number;
  cooldownTotal: number;
  description: string;
  id: string;
  manaCost: number;
  maxCharges?: number;
  name: string;
}

/** Snapshot pushed from the canvas animation loop into the HUD. */
export interface WandererHudSnapshot {
  activity: WandererActivity;
  affinityPath: AffinityPath | null;
  allocatedStats: AllocatedStats;
  attackDamage: number;
  boss: BossHudSnapshot | null;
  burnDamagePerSecond: number;
  canDodge: boolean;
  characterScale: number;
  collectedItems: ItemDefinition[];
  defense: number;
  discoveredLoreIds: string[];
  dodgeBuffered: boolean;
  dodgeCooldownRemaining: number;
  dodgeReadyFlash: boolean;
  equippedAbilitySlots: Array<AbilitySlotHudSnapshot | null>;
  equippedMovementSlot?: AbilitySlotHudSnapshot | null;
  exploredPercent: number;
  facing: -1 | 1;
  frostBonusDamage: number;
  health: number;
  inkNovaDamage: number;
  leechHealPerHit: number;
  level: number;
  levelUpCelebration: boolean;
  mana: number;
  manaRegenPerSecond: number;
  maxHealth: number;
  maxMana: number;
  moveSpeed: number;
  nearbyNpc?: NearbyNpcHudSnapshot | null;
  novaCooldownRemaining: number;
  pendingEvolutionChoice: boolean;
  playerHurtFlash: boolean;
  playerStatuses: StatusBadge[];
  position: GridPoint;
  regionName: string;
  runStats: RunStats;
  runStatus: RunStatus;
  target: GridPoint;
  toast: DiscoveryToast | null;
  unlockedAbilities: BoostAbilityId[];
  unspentStatPoints: number;
  visualStage: 1 | 2 | 3 | 4;
  xp: number;
  xpToNextLevel: number;
}

interface DustPuff {
  alpha: number;
  color: string;
  radius: number;
  vx: number;
  vy: number;
  x: number;
  y: number;
}

interface GridPlaneCanvasProps {
  online?: import("@/services/multiplayer/useWanderersRoom").UseWanderersRoomResult;
  cameraRef: MutableRefObject<WorldCamera>;
  characterImageSrc: string;
  config: WandererConfig;
  /** Optional custom world props depth-sorted with static props and actors. */
  customProps?: readonly CustomWorldProp[];
  /** Optional custom background/foreground terrain layers drawn over the base map. */
  customTerrainLayers?: readonly CustomTerrainLayer[];
  fogRef: MutableRefObject<FogOfWarState>;
  gameplayRef: MutableRefObject<GameplayState>;
  hasLivingTeammatesRef?: MutableRefObject<boolean>;
  menuOpen: boolean;
  onHudUpdate: (snapshot: WandererHudSnapshot) => void;
  /** Invoked when the player triggers an NPC interaction from the world canvas. */
  onNpcInteract?: () => void;
  onPlayFootstep?: (context: FootstepContext) => void;
  onPlaySound?: (
    id: TheWanderersAudioId,
    options?: { pitchJitter?: number; volumeScale?: number },
  ) => void;
  /** Optional authored visual set overriding the default player character sprite. */
  playerVisualSet?: VisualSetDefinition;
  showCoordinates: boolean;
  stateRef: MutableRefObject<WandererState>;
  teammatesRef?: MutableRefObject<CoopPartyMember[]>;
  viewportSizeRef: MutableRefObject<{ height: number; width: number }>;
  world: WorldMapData;
  /** Active zone (`"home"` disables combat/difficulty rings; `"wilds"` is the action world). */
  zone?: "home" | "wilds";
}

const MOVEMENT_KEYS = new Set([
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "KeyA",
  "KeyD",
  "KeyS",
  "KeyW",
]);

const WALK_MODIFIER_KEYS = new Set(["ShiftLeft", "ShiftRight"]);
const SHIFT_WALK_SPEED_MULTIPLIER = 0.45;

/**
 * Returns true when either Shift key is held to slow movement into a walk.
 * @param pressedKeys - Set of currently held `KeyboardEvent.code` values
 * @returns Whether walk speed should be applied
 */
function isWalkModifierHeld(pressedKeys: ReadonlySet<string>): boolean {
  return pressedKeys.has("ShiftLeft") || pressedKeys.has("ShiftRight");
}

/**
 * Computes the combined WASD/Arrow direction vector.
 * @param pressedKeys - Set of currently held `KeyboardEvent.code` values
 * @returns Raw world direction vector (`+X` right, `+Y` up)
 */
function readMoveInput(pressedKeys: ReadonlySet<string>): GridPoint {
  let x = 0;
  let y = 0;
  if (pressedKeys.has("KeyA") || pressedKeys.has("ArrowLeft")) x -= 1;
  if (pressedKeys.has("KeyD") || pressedKeys.has("ArrowRight")) x += 1;
  if (pressedKeys.has("KeyS") || pressedKeys.has("ArrowDown")) y -= 1;
  if (pressedKeys.has("KeyW") || pressedKeys.has("ArrowUp")) y += 1;
  return { x, y };
}

/**
 * Resolves the aim vector for a keyboard punch (`J` / `F`), preferring the
 * hovered mouse cursor so punches concentrate where the mouse points, then
 * falling back to held WASD input or character facing.
 */
function resolveKeyboardAimDirection(
  moveVec: GridPoint,
  hover: GridPoint | null,
  playerPos: GridPoint,
  facing: -1 | 1,
): GridPoint {
  if (hover) {
    const dx = hover.x - playerPos.x;
    const dy = hover.y - playerPos.y;
    if (Math.hypot(dx, dy) > 0.1) {
      return { x: dx, y: dy };
    }
  }
  if (moveVec.x !== 0 || moveVec.y !== 0) {
    return moveVec;
  }
  return { x: facing, y: 0 };
}

/**
 * Computes the desired subtle camera lookahead offset blending movement
 * velocity and pointer aim, clamped so the player stays comfortably framed.
 */
function computeDesiredLookahead(
  velocity: GridPoint,
  hover: GridPoint | null,
  playerPos: GridPoint,
): GridPoint {
  let lx = velocity.x * 0.13;
  let ly = velocity.y * 0.13;
  if (hover) {
    const dx = hover.x - playerPos.x;
    const dy = hover.y - playerPos.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.25) {
      const weight = Math.min(0.45, dist * 0.06);
      lx += (dx / dist) * weight;
      ly += (dy / dist) * weight;
    }
  }
  const mag = Math.hypot(lx, ly);
  const maxOffset = 1.1;
  if (mag > maxOffset) {
    return { x: (lx / mag) * maxOffset, y: (ly / mag) * maxOffset };
  }
  return { x: lx, y: ly };
}

interface StaticTerrainCache {
  canvas: HTMLCanvasElement;
  minX: number;
  maxY: number;
  ppu: number;
}

type DynamicDrawable =
  | { entity: CompanionInstance; kind: "companion"; y: number }
  | { entity: CustomWorldProp; kind: "custom-prop"; y: number }
  | { entity: DyingEnemy; kind: "dying"; y: number }
  | { entity: EnemyInstance; kind: "enemy"; y: number }
  | { entity: NpcInstance; kind: "npc"; y: number }
  | { kind: "player"; y: number }
  | { entity: CoopPartyMember; kind: "teammate"; y: number };

/**
 * Pre-renders the entire static sketchbook terrain (biome washes, trails,
 * Origin Clearing plaza, pond base, 14-plank bridge, and grass tufts) once into
 * an offscreen canvas so each frame only blits the visible camera slice.
 */
function buildStaticTerrainCache(
  world: WorldMapData,
  ppu: number,
): StaticTerrainCache | null {
  if (typeof document === "undefined") return null;
  const padUnits = 2;
  const minX = world.bounds.minX - padUnits;
  const maxX = world.bounds.maxX + padUnits;
  const minY = world.bounds.minY - padUnits;
  const maxY = world.bounds.maxY + padUnits;
  const canvasW = Math.ceil((maxX - minX) * ppu);
  const canvasH = Math.ceil((maxY - minY) * ppu);
  if (canvasW > 4096 || canvasH > 4096) return null;

  const offscreen = document.createElement("canvas");
  offscreen.width = canvasW;
  offscreen.height = canvasH;
  const ctx = offscreen.getContext("2d", { alpha: false });
  if (!ctx) return null;

  const toPx = (pt: GridPoint): GridPoint => ({
    x: (pt.x - minX) * ppu,
    y: (maxY - pt.y) * ppu,
  });

  // Warm parchment meadow base
  ctx.fillStyle = "#efe9d6";
  ctx.fillRect(0, 0, canvasW, canvasH);

  // Soft watercolor biome patches
  for (const patch of world.meadowPatches) {
    const p = toPx(patch);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(-patch.rotation);
    ctx.fillStyle = patch.color;
    ctx.beginPath();
    ctx.ellipse(
      0,
      0,
      patch.radiusX * ppu,
      patch.radiusY * ppu,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.restore();
  }

  // Outer sketchbook dashed border
  const topLeft = toPx({
    x: world.bounds.minX + 0.6,
    y: world.bounds.maxY - 0.6,
  });
  const bottomRight = toPx({
    x: world.bounds.maxX - 0.6,
    y: world.bounds.minY + 0.6,
  });
  ctx.save();
  ctx.strokeStyle = "rgba(120, 102, 74, 0.28)";
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.roundRect(
    topLeft.x,
    topLeft.y,
    bottomRight.x - topLeft.x,
    bottomRight.y - topLeft.y,
    28,
  );
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Hand-drawn dirt trails
  for (const path of world.paths) {
    if (path.points.length < 2) continue;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(150, 126, 92, 0.22)";
    ctx.lineWidth = path.width * ppu * 1.16;
    ctx.beginPath();
    path.points.forEach((pt, idx) => {
      const sp = toPx(pt);
      if (idx === 0) ctx.moveTo(sp.x, sp.y);
      else ctx.lineTo(sp.x, sp.y);
    });
    ctx.stroke();
    ctx.strokeStyle = "#e3d6b8";
    ctx.lineWidth = path.width * ppu;
    ctx.stroke();
    ctx.restore();
  }

  // Origin Clearing stone compass plaza
  const origin = toPx({ x: 0, y: 0 });
  ctx.save();
  ctx.fillStyle = "#e5dfd0";
  ctx.strokeStyle = "rgba(104, 96, 82, 0.34)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(origin.x, origin.y, 2.8 * ppu, 2.2 * ppu, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = "rgba(104, 96, 82, 0.26)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(origin.x, origin.y, 1.9 * ppu, 1.5 * ppu, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "rgba(104, 96, 82, 0.5)";
  ctx.font = `700 ${Math.max(10, Math.round(ppu * 0.24))}px var(--font-inter), system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("N", origin.x, origin.y - 1.85 * ppu);
  ctx.fillText("S", origin.x, origin.y + 1.85 * ppu);
  ctx.fillText("E", origin.x + 2.35 * ppu, origin.y);
  ctx.fillText("W", origin.x - 2.35 * ppu, origin.y);
  ctx.restore();

  // Ripple Pond static shoreline & water layers
  const pondPx = toPx(world.pond.center);
  ctx.save();
  ctx.fillStyle = "#c9d4be";
  ctx.beginPath();
  ctx.ellipse(
    pondPx.x,
    pondPx.y,
    (world.pond.radiusX + 0.35) * ppu,
    (world.pond.radiusY + 0.35) * ppu,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  ctx.fillStyle = "#8bc4df";
  ctx.strokeStyle = "#5a8fae";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(
    pondPx.x,
    pondPx.y,
    world.pond.radiusX * ppu,
    world.pond.radiusY * ppu,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#70b0d1";
  ctx.beginPath();
  ctx.ellipse(
    pondPx.x + 0.4 * ppu,
    pondPx.y + 0.2 * ppu,
    world.pond.radiusX * 0.72 * ppu,
    world.pond.radiusY * 0.68 * ppu,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.restore();

  // Wooden footbridge crossing Ripple Pond
  const bridgeCenter = toPx(world.bridge);
  const bw = world.bridge.width * ppu;
  const bh = world.bridge.height * ppu;
  ctx.save();
  ctx.fillStyle = "rgba(31, 41, 55, 0.16)";
  ctx.fillRect(bridgeCenter.x - bw / 2, bridgeCenter.y - bh / 2 + 6, bw, bh);
  ctx.fillStyle = "#c0996c";
  ctx.strokeStyle = "#6c5234";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(bridgeCenter.x - bw / 2, bridgeCenter.y - bh / 2, bw, bh, 5);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = "rgba(108, 82, 52, 0.45)";
  ctx.lineWidth = 1.2;
  const planks = 14;
  for (let i = 1; i < planks; i += 1) {
    const px = bridgeCenter.x - bw / 2 + (bw / planks) * i;
    ctx.beginPath();
    ctx.moveTo(px, bridgeCenter.y - bh / 2 + 2);
    ctx.lineTo(px, bridgeCenter.y + bh / 2 - 2);
    ctx.stroke();
  }
  ctx.restore();

  // Hand-inked grass tufts baked once
  ctx.save();
  ctx.strokeStyle = "rgba(88, 122, 74, 0.42)";
  ctx.lineWidth = 1.6;
  ctx.lineCap = "round";
  for (const tuft of world.tufts) {
    const sp = toPx(tuft);
    const h = 6 * tuft.scale;
    ctx.beginPath();
    ctx.moveTo(sp.x - 4, sp.y);
    ctx.lineTo(sp.x - 7, sp.y - h);
    ctx.moveTo(sp.x, sp.y);
    ctx.lineTo(sp.x, sp.y - h * 1.15);
    ctx.moveTo(sp.x + 4, sp.y);
    ctx.lineTo(sp.x + 7, sp.y - h * 0.9);
    ctx.stroke();
  }
  ctx.restore();

  return { canvas: offscreen, maxY, minX, ppu };
}

/**
 * Blits the pre-rendered static terrain cache in a single `drawImage` call and
 * paints only the dynamic terrain overlays (animated pond ripples, optional
 * guide dots, and hover ring).
 */
function drawTerrain(
  ctx: CanvasRenderingContext2D,
  world: WorldMapData,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
  showCoordinates: boolean,
  hoverPoint: GridPoint | null,
  terrainCache: StaticTerrainCache | null,
  customTerrainLayers?: readonly CustomTerrainLayer[],
): void {
  const ppu = camera.pixelsPerUnit * camera.zoom;

  if (terrainCache && terrainCache.ppu === ppu) {
    ctx.fillStyle = "#efe9d6";
    ctx.fillRect(0, 0, width, height);
    const camPxX = (camera.x - terrainCache.minX) * ppu;
    const camPxY = (terrainCache.maxY - camera.y) * ppu;
    const dstX = Math.round(width / 2 - camPxX);
    const dstY = Math.round(height / 2 - camPxY);
    ctx.drawImage(terrainCache.canvas, dstX, dstY);
  } else {
    ctx.fillStyle = "#efe9d6";
    ctx.fillRect(0, 0, width, height);
  }

  // Optional custom authored background terrain layers
  if (customTerrainLayers && customTerrainLayers.length > 0) {
    for (const layer of customTerrainLayers) {
      if (layer.layer !== "terrain-bg") continue;
      const lp = worldToScreen(layer.position, camera, width, height);
      drawVisualSetSlot(ctx, layer.visualSet, layer.slotName ?? "idle", {
        defaultSlot: "idle",
        elapsedMs: timeSeconds * 1000,
        facingDirX: 1,
        ppu,
        scaleWorldUnits: layer.scaleWorldUnits,
        screenX: lp.x,
        screenY: lp.y,
        timeSeconds,
      });
    }
  }

  // Animated water ripple rings on Ripple Pond
  const pondPx = worldToScreen(world.pond.center, camera, width, height);
  if (
    pondPx.x > -world.pond.radiusX * ppu - 40 &&
    pondPx.x < width + world.pond.radiusX * ppu + 40 &&
    pondPx.y > -world.pond.radiusY * ppu - 40 &&
    pondPx.y < height + world.pond.radiusY * ppu + 40
  ) {
    ctx.save();
    const rippleA = (timeSeconds * 0.35) % 1;
    const rippleB = (timeSeconds * 0.35 + 0.5) % 1;
    for (const [phase, ox, oy] of [
      [rippleA, -1.6, 0.9],
      [rippleB, 1.8, -0.7],
    ] as const) {
      ctx.strokeStyle = `rgba(255, 255, 255, ${((1 - phase) * 0.5).toFixed(3)})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(
        pondPx.x + ox * ppu,
        pondPx.y + oy * ppu,
        (0.3 + phase * 1.1) * ppu,
        (0.2 + phase * 0.72) * ppu,
        0,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  // Optional faint drafting dots & coordinate ticks (off by default)
  if (showCoordinates) {
    const startX = Math.max(
      world.bounds.minX,
      Math.floor(camera.x - width / (2 * ppu)) - 1,
    );
    const endX = Math.min(
      world.bounds.maxX,
      Math.ceil(camera.x + width / (2 * ppu)) + 1,
    );
    const startY = Math.max(
      world.bounds.minY,
      Math.floor(camera.y - height / (2 * ppu)) - 1,
    );
    const endY = Math.min(
      world.bounds.maxY,
      Math.ceil(camera.y + height / (2 * ppu)) + 1,
    );
    ctx.save();
    ctx.fillStyle = "rgba(74, 120, 194, 0.25)";
    for (let x = startX; x <= endX; x += 2) {
      for (let y = startY; y <= endY; y += 2) {
        const sp = worldToScreen({ x, y }, camera, width, height);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // Subtle hover ground ripple under mouse pointer
  if (hoverPoint) {
    const hp = worldToScreen(hoverPoint, camera, width, height);
    ctx.save();
    ctx.strokeStyle = "rgba(74, 120, 194, 0.45)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(hp.x, hp.y, 14, 9, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Draws a single hand-sketched world prop anchored at its base coordinate.
 */
function drawProp(
  ctx: CanvasRenderingContext2D,
  prop: WorldProp,
  camera: WorldCamera,
  width: number,
  height: number,
): void {
  const sp = worldToScreen(prop, camera, width, height);
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const s = prop.scale * (ppu / 48);

  if (sp.x < -120 || sp.x > width + 120 || sp.y < -120 || sp.y > height + 140) {
    return;
  }

  ctx.save();
  ctx.translate(sp.x, sp.y);
  ctx.strokeStyle = "#2d3748";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (prop.kind === "flower") {
    ctx.fillStyle = prop.tint;
    ctx.beginPath();
    ctx.arc(0, -3 * s, 3.8 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff8dc";
    ctx.beginPath();
    ctx.arc(0, -3 * s, 1.6 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (prop.kind === "rock") {
    ctx.fillStyle = "rgba(31, 41, 55, 0.14)";
    ctx.beginPath();
    ctx.ellipse(0, 3 * s, 20 * s, 7 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = prop.tint;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, -6 * s, 17 * s, 11 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (prop.kind === "bush") {
    ctx.fillStyle = "rgba(31, 41, 55, 0.12)";
    ctx.beginPath();
    ctx.ellipse(0, 3 * s, 18 * s, 6 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = prop.tint;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(-8 * s, -8 * s, 10 * s, 0, Math.PI * 2);
    ctx.arc(8 * s, -7 * s, 9 * s, 0, Math.PI * 2);
    ctx.arc(0, -14 * s, 11 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (prop.kind === "pillar") {
    ctx.fillStyle = "rgba(31, 41, 55, 0.16)";
    ctx.beginPath();
    ctx.ellipse(2 * s, 4 * s, 20 * s, 7 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = prop.tint;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-13 * s, -54 * s, 26 * s, 56 * s, 4 * s);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#cdc5b8";
    ctx.beginPath();
    ctx.roundRect(-17 * s, -60 * s, 34 * s, 10 * s, 3 * s);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (prop.kind === "signpost") {
    ctx.fillStyle = "rgba(31, 41, 55, 0.14)";
    ctx.beginPath();
    ctx.ellipse(0, 2 * s, 12 * s, 4 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#7c5c3b";
    ctx.lineWidth = 2;
    ctx.fillRect(-3.5 * s, -42 * s, 7 * s, 42 * s);
    ctx.strokeRect(-3.5 * s, -42 * s, 7 * s, 42 * s);

    ctx.fillStyle = "#c8a374";
    ctx.beginPath();
    ctx.roundRect(-22 * s, -36 * s, 44 * s, 15 * s, 4 * s);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (prop.kind === "pine") {
    ctx.fillStyle = "rgba(31, 41, 55, 0.15)";
    ctx.beginPath();
    ctx.ellipse(0, 4 * s, 24 * s, 8 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#7a5b3e";
    ctx.lineWidth = 2;
    ctx.fillRect(-5 * s, -18 * s, 10 * s, 20 * s);
    ctx.strokeRect(-5 * s, -18 * s, 10 * s, 20 * s);

    ctx.fillStyle = prop.tint;
    ctx.beginPath();
    ctx.moveTo(0, -82 * s);
    ctx.lineTo(-26 * s, -38 * s);
    ctx.lineTo(26 * s, -38 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, -64 * s);
    ctx.lineTo(-30 * s, -16 * s);
    ctx.lineTo(30 * s, -16 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Round storybook tree
  ctx.fillStyle = "rgba(31, 41, 55, 0.15)";
  ctx.beginPath();
  ctx.ellipse(0, 4 * s, 26 * s, 9 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#8a6848";
  ctx.lineWidth = 2;
  ctx.fillRect(-6 * s, -28 * s, 12 * s, 30 * s);
  ctx.strokeRect(-6 * s, -28 * s, 12 * s, 30 * s);

  ctx.fillStyle = prop.tint;
  ctx.beginPath();
  ctx.arc(0, -48 * s, 26 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#82b476";
  ctx.beginPath();
  ctx.arc(-8 * s, -56 * s, 12 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draws the character's recent breadcrumb path and active target waypoint.
 */
function drawTrailAndTarget(
  ctx: CanvasRenderingContext2D,
  camera: WorldCamera,
  width: number,
  height: number,
  state: WandererState,
): void {
  ctx.save();

  if (state.trail.length > 1) {
    for (let i = 1; i < state.trail.length; i += 1) {
      const prevPoint = state.trail[i - 1];
      const currPoint = state.trail[i];
      if (!prevPoint || !currPoint) continue;
      const prev = worldToScreen(prevPoint, camera, width, height);
      const curr = worldToScreen(currPoint, camera, width, height);
      const alpha = (i / state.trail.length) * 0.34;
      ctx.strokeStyle =
        state.activity === "dodging"
          ? `rgba(14, 165, 233, ${(alpha * 1.6).toFixed(3)})`
          : `rgba(74, 120, 194, ${alpha.toFixed(3)})`;
      ctx.lineWidth = state.activity === "dodging" ? 3.5 : 2.2;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(curr.x, curr.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  const dx = state.target.x - state.position.x;
  const dy = state.target.y - state.position.y;
  if (Math.hypot(dx, dy) > 0.16 && state.activity !== "dodging") {
    const tp = worldToScreen(state.target, camera, width, height);
    ctx.strokeStyle = "rgba(232, 106, 66, 0.78)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(tp.x, tp.y, 12, 7.5, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "rgba(232, 106, 66, 0.9)";
    ctx.beginPath();
    ctx.arc(tp.x, tp.y, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Draws fading afterimage silhouettes emitted during a dodge dash.
 */
function drawAfterimages(
  ctx: CanvasRenderingContext2D,
  camera: WorldCamera,
  width: number,
  height: number,
  state: WandererState,
  image: HTMLImageElement | null,
): void {
  if (state.afterimages.length === 0) return;
  const scale = camera.pixelsPerUnit * camera.zoom;
  const spriteSize = Math.max(66, Math.min(118, scale * 1.44));

  for (const ghost of state.afterimages) {
    const pos = worldToScreen(ghost.point, camera, width, height);
    ctx.save();
    ctx.globalAlpha = Math.max(0, ghost.alpha * 0.52);
    ctx.translate(pos.x, pos.y);
    ctx.scale(ghost.facing * 1.08, 0.92);
    if (image?.complete && image.naturalWidth > 0) {
      ctx.drawImage(
        image,
        -spriteSize / 2,
        -spriteSize * 0.9,
        spriteSize,
        spriteSize,
      );
    } else {
      ctx.fillStyle = "#38bdf8";
      ctx.beginPath();
      ctx.arc(0, -spriteSize * 0.35, spriteSize * 0.25, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/**
 * Computes the character's subtle sprite lean angle in radians.
 * @param state - Current simulation snapshot
 * @param isWalking - Whether the character is actively stepping
 * @param isDodging - Whether the character is mid-dodge
 * @param reducedMotion - Whether motion animations are disabled
 * @returns Rotation angle in radians
 */
function computeCharacterTilt(
  state: WandererState,
  isWalking: boolean,
  isDodging: boolean,
  reducedMotion: boolean,
): number {
  if (reducedMotion) return 0;
  if (isDodging) return state.facing * 0.28;
  if (isWalking) return Math.sin(state.walkPhase) * 0.075;
  return 0;
}

/**
 * Plays distinct impact, kill, and player-hurt audio cues for emitted combat events.
 */
function playCombatEventSounds(
  events: readonly GameplayEvent[],
  playSound?: (
    id: TheWanderersAudioId,
    options?: { pitchJitter?: number; volumeScale?: number },
  ) => void,
): void {
  if (!playSound || events.length === 0) return;
  if (events.includes("enemy-killed")) {
    playSound(THE_WANDERERS_AUDIO_IDS.enemyKilled, {
      pitchJitter: 0.08,
      volumeScale: 1,
    });
  } else if (events.includes("enemy-hit")) {
    playSound(THE_WANDERERS_AUDIO_IDS.enemyHit, {
      pitchJitter: 0.1,
      volumeScale: 0.95,
    });
  }
  if (events.includes("player-hurt")) {
    playSound(THE_WANDERERS_AUDIO_IDS.playerHurt, {
      pitchJitter: 0.06,
      volumeScale: 1,
    });
  }
}

let hurtTintCanvas: HTMLCanvasElement | null = null;

/**
 * Draws the character sprite tinted red on an offscreen scratch canvas so
 * damage flashes preserve the exact character silhouette cleanly across browsers.
 */
function drawHurtTintedSprite(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  spriteSize: number,
  tintAlpha: number,
): void {
  if (typeof document === "undefined") return;
  const px = Math.max(1, Math.ceil(spriteSize));
  if (!hurtTintCanvas) {
    hurtTintCanvas = document.createElement("canvas");
  }
  if (hurtTintCanvas.width !== px || hurtTintCanvas.height !== px) {
    hurtTintCanvas.width = px;
    hurtTintCanvas.height = px;
  }
  const scratch = hurtTintCanvas.getContext("2d");
  if (!scratch) return;
  scratch.clearRect(0, 0, px, px);
  scratch.globalCompositeOperation = "source-over";
  scratch.drawImage(image, 0, 0, px, px);
  scratch.globalCompositeOperation = "source-atop";
  scratch.fillStyle = `rgba(239, 68, 68, ${tintAlpha.toFixed(3)})`;
  scratch.fillRect(0, 0, px, px);
  scratch.globalCompositeOperation = "source-over";
  ctx.drawImage(
    hurtTintCanvas,
    -spriteSize / 2,
    -spriteSize * 0.9,
    spriteSize,
    spriteSize,
  );
}

/**
 * Draws the character sprite with idle breathing, walk stride, dodge stretch,
 * shadow, red hurt flash/recoil, and subtle diegetic cooldown ring.
 */
function drawCharacter(
  ctx: CanvasRenderingContext2D,
  camera: WorldCamera,
  width: number,
  height: number,
  state: WandererState,
  image: HTMLImageElement | null,
  reducedMotion: boolean,
  dodgeCooldownTotal: number,
  characterScale = 1,
  invulnSeconds = 0,
  hurtFlashSeconds = 0,
  hurtDir: GridPoint = { x: 0, y: 0 },
  playerVisualSet?: VisualSetDefinition,
  timeSeconds = 0,
): void {
  const pos = worldToScreen(state.position, camera, width, height);
  const scale = camera.pixelsPerUnit * camera.zoom;
  const spriteSize = Math.max(66, Math.min(118, scale * 1.44)) * characterScale;
  const isWalking =
    state.activity === "walking" || state.activity === "wandering";
  const isDodging = state.activity === "dodging";
  const hurtRatio =
    hurtFlashSeconds > 0
      ? Math.min(
          1,
          hurtFlashSeconds / Math.max(0.01, PLAYER_HURT_FLASH_SECONDS),
        )
      : 0;

  const bobY =
    !reducedMotion && isWalking ? Math.abs(Math.sin(state.walkPhase)) * 8 : 0;
  const dodgeLift = !reducedMotion && isDodging ? 10 : 0;
  const breath =
    !reducedMotion && state.activity === "idle"
      ? Math.sin(state.idlePhase) * 0.035
      : 0;
  const tilt =
    computeCharacterTilt(state, isWalking, isDodging, reducedMotion) +
    (!reducedMotion && hurtRatio > 0 ? hurtDir.x * 0.28 * hurtRatio : 0);
  const hurtSquashX =
    !reducedMotion && hurtRatio > 0 ? 1 + 0.24 * hurtRatio : 1;
  const hurtSquashY =
    !reducedMotion && hurtRatio > 0 ? Math.max(0.76, 1 - 0.22 * hurtRatio) : 1;
  const scaleX = (isDodging ? 1.18 : 1 - breath * 0.6) * hurtSquashX;
  const scaleY = (isDodging ? 0.84 : 1 + breath) * hurtSquashY;
  const shadowScale = 1 - Math.min(0.28, (bobY + dodgeLift) * 0.025);
  const hurtJoltX =
    !reducedMotion && hurtRatio > 0
      ? hurtDir.x * 7 * hurtRatio +
        Math.sin(hurtFlashSeconds * 95) * 4 * hurtRatio
      : 0;
  const hurtJoltY =
    !reducedMotion && hurtRatio > 0 ? -hurtDir.y * 5 * hurtRatio : 0;

  ctx.save();
  if (
    hurtRatio <= 0 &&
    invulnSeconds > 0 &&
    Math.floor(invulnSeconds * 18) % 2 === 0
  ) {
    ctx.globalAlpha = 0.55;
  }

  // Vivid flashing red ring beneath the character while hurt
  if (hurtRatio > 0) {
    ctx.save();
    ctx.fillStyle = `rgba(239, 68, 68, ${(0.34 * hurtRatio).toFixed(3)})`;
    ctx.strokeStyle = `rgba(220, 38, 38, ${(0.95 * hurtRatio).toFixed(3)})`;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.ellipse(
      pos.x,
      pos.y + 4,
      spriteSize * (0.42 + (1 - hurtRatio) * 0.22),
      spriteSize * (0.18 + (1 - hurtRatio) * 0.09),
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Diegetic ground ring showing dodge recharge directly beneath feet
  if (state.dodgeCooldownRemainingSeconds > 0 && dodgeCooldownTotal > 0) {
    const progress =
      1 - state.dodgeCooldownRemainingSeconds / dodgeCooldownTotal;
    ctx.strokeStyle = "rgba(14, 165, 233, 0.78)";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(
      pos.x,
      pos.y + 4,
      spriteSize * 0.34,
      -Math.PI / 2,
      -Math.PI / 2 + progress * Math.PI * 2,
    );
    ctx.stroke();
  }

  // Soft contact shadow
  ctx.fillStyle = isDodging
    ? "rgba(14, 165, 233, 0.25)"
    : "rgba(31, 41, 55, 0.2)";
  ctx.beginPath();
  ctx.ellipse(
    pos.x,
    pos.y + 4,
    spriteSize * 0.28 * shadowScale,
    spriteSize * 0.095 * shadowScale,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  if (playerVisualSet) {
    let playerSlotName = "idle";
    let playerMotionState: "attack" | "hit" | "idle" | "walk" = "idle";
    if (hurtRatio > 0) {
      playerSlotName = "hit";
      playerMotionState = "hit";
    } else if (isDodging) {
      playerSlotName = "dodge";
      playerMotionState = "walk";
    } else if (isWalking) {
      playerSlotName = "walk";
      playerMotionState = "walk";
    }
    const drewCustomPlayer = drawVisualSetSlot(
      ctx,
      playerVisualSet,
      playerSlotName,
      {
        defaultSlot: "idle",
        elapsedMs: timeSeconds * 1000,
        facingDirX: state.facing,
        motionState: playerMotionState,
        ppu: scale,
        reducedMotion,
        rotationRad: tilt,
        scaleWorldUnits: spriteSize / Math.max(1, scale),
        screenX: pos.x + hurtJoltX,
        screenY: pos.y - dodgeLift + hurtJoltY,
        timeSeconds,
      },
    );
    if (drewCustomPlayer) {
      ctx.restore();
      return;
    }
  }

  ctx.translate(pos.x + hurtJoltX, pos.y - bobY - dodgeLift + hurtJoltY);
  ctx.rotate(tilt);
  ctx.scale(state.facing * scaleX, scaleY);

  if (image?.complete && image.naturalWidth > 0) {
    if (hurtRatio > 0) {
      drawHurtTintedSprite(
        ctx,
        image,
        spriteSize,
        Math.min(0.82, 0.35 + hurtRatio * 0.55),
      );
    } else {
      ctx.drawImage(
        image,
        -spriteSize / 2,
        -spriteSize * 0.9,
        spriteSize,
        spriteSize,
      );
    }
  } else {
    ctx.fillStyle = hurtRatio > 0 ? "#ef4444" : "#4a78c2";
    ctx.beginPath();
    ctx.arc(0, -spriteSize * 0.35, spriteSize * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Full-bleed HTML5 canvas rendering the open sketchbook world with a smooth
 * follow camera, depth-sorted props, walking, wandering, and Spacebar dodge.
 * @param props - World map, camera ref, sprite URL, simulation ref, and callbacks
 * @returns Interactive world canvas element
 */
export function GridPlaneCanvas({
  online,
  cameraRef,
  characterImageSrc,
  config,
  customProps,
  customTerrainLayers,
  fogRef,
  gameplayRef,
  hasLivingTeammatesRef,
  menuOpen,
  onHudUpdate,
  onNpcInteract,
  onPlayFootstep,
  onPlaySound,
  playerVisualSet,
  showCoordinates,
  stateRef,
  teammatesRef,
  viewportSizeRef,
  world,
  zone = "wilds",
}: GridPlaneCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const pressedKeysRef = useRef<Set<string>>(new Set());
  const hoverPointRef = useRef<GridPoint | null>(null);
  const meleeChargeRef = useRef<MeleeChargeState | null>(null);
  const rangedChargeRef = useRef<RangedChargeState | null>(null);
  const beamChargeRef = useRef<{
    aimDir: GridPoint;
    color: string;
    elapsedSeconds: number;
    maxChargeSeconds: number;
    slotIndex: HotbarSlotIndex;
    spec: BeamSkillSpec;
  } | null>(null);
  const lookaheadRef = useRef<GridPoint>({ x: 0, y: 0 });
  const showCoordsRef = useRef(showCoordinates);
  const menuOpenRef = useRef(menuOpen);
  const network = useRef(online);
  useEffect(() => {
    network.current = online;
  }, [online]);
  const intentTime = useRef(0);
  const onHudUpdateRef = useRef(onHudUpdate);
  const onNpcInteractRef = useRef(onNpcInteract);
  const onPlayFootstepRef = useRef(onPlayFootstep);
  const onPlaySoundRef = useRef(onPlaySound);
  const playerVisualSetRef = useRef(playerVisualSet);
  const customPropsRef = useRef(customProps);
  const customTerrainLayersRef = useRef(customTerrainLayers);
  const zoneRef = useRef(zone);

  useEffect(() => {
    zoneRef.current = zone;
  }, [zone]);

  useEffect(() => {
    playerVisualSetRef.current = playerVisualSet;
  }, [playerVisualSet]);

  useEffect(() => {
    onNpcInteractRef.current = onNpcInteract;
  }, [onNpcInteract]);

  useEffect(() => {
    customPropsRef.current = customProps;
  }, [customProps]);

  useEffect(() => {
    customTerrainLayersRef.current = customTerrainLayers;
  }, [customTerrainLayers]);

  useEffect(() => {
    showCoordsRef.current = showCoordinates;
  }, [showCoordinates]);

  useEffect(() => {
    onPlayFootstepRef.current = onPlayFootstep;
  }, [onPlayFootstep]);

  useEffect(() => {
    onPlaySoundRef.current = onPlaySound;
  }, [onPlaySound]);

  useEffect(() => {
    menuOpenRef.current = menuOpen;
    if (menuOpen) {
      pressedKeysRef.current.clear();
      meleeChargeRef.current = null;
      rangedChargeRef.current = null;
      beamChargeRef.current = null;
    }
  }, [menuOpen]);

  useEffect(() => {
    onHudUpdateRef.current = onHudUpdate;
  }, [onHudUpdate]);

  useEffect(() => {
    const img = new Image();
    img.src = characterImageSrc;
    imageRef.current = img;
    return () => {
      if (imageRef.current === img) {
        imageRef.current = null;
      }
    };
  }, [characterImageSrc]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        menuOpenRef.current ||
        !isRunControllable(
          gameplayRef.current.runStatus,
          Boolean(network.current),
        )
      )
        return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA")
      ) {
        return;
      }
      if (WALK_MODIFIER_KEYS.has(event.code)) {
        pressedKeysRef.current.add(event.code);
        return;
      }
      if (MOVEMENT_KEYS.has(event.code)) {
        event.preventDefault();
        pressedKeysRef.current.add(event.code);
        return;
      }
      if (network.current) {
        if (event.repeat) return;
        const aim = resolveKeyboardAimDirection(
          readMoveInput(pressedKeysRef.current),
          hoverPointRef.current,
          stateRef.current.position,
          stateRef.current.facing,
        );
        const slots = {
          KeyE: 2,
          KeyF: "basic-melee",
          KeyJ: "basic-melee",
          KeyK: "basic-ranged",
          KeyQ: "ink-nova",
        } as const;
        const slot = slots[event.code as keyof typeof slots];
        if (event.code === "Space") {
          event.preventDefault();
          void network.current.submitDodge(aim);
        } else if (slot !== undefined) {
          event.preventDefault();
          void network.current.submitCastSlot(slot, aim);
        }
        return;
      }
      if (event.code === "Space" && !event.repeat) {
        event.preventDefault();
        const moveInput = readMoveInput(pressedKeysRef.current);
        gameplayRef.current = resetComboOnDodge(gameplayRef.current);
        if (getEquippedMovementAbility(gameplayRef.current)) {
          const castRes = castEquippedMovementAbility(
            gameplayRef.current,
            stateRef.current,
            moveInput,
            world,
          );
          if (castRes.castSucceeded) {
            gameplayRef.current = castRes.gameplay;
            stateRef.current = castRes.wanderer;
            onPlaySoundRef.current?.(THE_WANDERERS_AUDIO_IDS.dodge, {
              pitchJitter: 0.06,
            });
            if (gameplayRef.current.passiveTriggers.length > 0) {
              const aimDir =
                Math.hypot(moveInput.x, moveInput.y) > 0.01
                  ? moveInput
                  : { x: stateRef.current.facing, y: 0 };
              const dodgeProc = firePassiveTriggers(
                gameplayRef.current,
                "on-dodge",
                stateRef.current.position,
                aimDir,
                (point) => resolveWorldPosition(point, world),
              );
              gameplayRef.current = dodgeProc.gameplay;
            }
          }
          return;
        }
        stateRef.current = requestDodge(stateRef.current, moveInput, config);
        return;
      }
      if ((event.code === "KeyJ" || event.code === "KeyF") && !event.repeat) {
        event.preventDefault();
        const moveVec = readMoveInput(pressedKeysRef.current);
        const aimDir = resolveKeyboardAimDirection(
          moveVec,
          hoverPointRef.current,
          stateRef.current.position,
          stateRef.current.facing,
        );
        const result = requestBasicAttack(
          gameplayRef.current,
          stateRef.current.position,
          aimDir,
          (point) => resolveWorldPosition(point, world),
          {
            dodgeRemainingSeconds: stateRef.current.dodgeRemainingSeconds,
            isDodging: stateRef.current.dodgeRemainingSeconds > 0,
          },
        );
        gameplayRef.current = result.gameplay;
        let nextPlayer = stateRef.current;
        if (result.cancelledDodge) {
          nextPlayer = cancelDodgeIntoStrike(
            nextPlayer,
            result.lungeDirection,
            result.lungeDistance,
          );
        } else if (result.lungeDistance > 0) {
          nextPlayer = applyAttackLunge(
            nextPlayer,
            result.lungeDirection,
            result.lungeDistance,
          );
        }
        if (result.playerHealAmount > 0) {
          nextPlayer = {
            ...nextPlayer,
            health: Math.min(
              result.gameplay.stats.maxHealth,
              nextPlayer.health + result.playerHealAmount,
            ),
            maxHealth: result.gameplay.stats.maxHealth,
          };
        }
        stateRef.current = nextPlayer;
        if (result.events.includes("attack")) {
          const isHeavy =
            result.events.includes("dash-strike") ||
            result.events.includes("combo-finisher");
          onPlaySoundRef.current?.(THE_WANDERERS_AUDIO_IDS.dodge, {
            pitchJitter: isHeavy ? 0.06 : 0.14,
            volumeScale: isHeavy ? 0.72 : 0.5,
          });
        }
        playCombatEventSounds(result.events, onPlaySoundRef.current);
        return;
      }
      if (event.code === DEFAULT_NPC_INTERACT_KEY_CODE && !event.repeat) {
        if (
          !gameplayRef.current.npcs ||
          gameplayRef.current.npcs.length === 0
        ) {
          return;
        }
        const interacted = interactWithNearestNpc(
          gameplayRef.current,
          stateRef.current.position,
        );
        if (interacted.opened) {
          event.preventDefault();
          gameplayRef.current = interacted.gameplay;
          onNpcInteractRef.current?.();
        }
        return;
      }
      if (event.code === "KeyK" && !event.repeat) {
        event.preventDefault();
        const moveVec = readMoveInput(pressedKeysRef.current);
        const aimDir = resolveKeyboardAimDirection(
          moveVec,
          hoverPointRef.current,
          stateRef.current.position,
          stateRef.current.facing,
        );
        rangedChargeRef.current = beginRangedCharge(
          getEffectiveRangedSpec(gameplayRef.current),
          aimDir,
        );
        return;
      }
      const slotKeyMap: Record<string, HotbarSlotIndex> = {
        KeyE: 3,
        KeyQ: 2,
      };
      const slotIndex = slotKeyMap[event.code];
      if (slotIndex !== undefined && !event.repeat) {
        const equippedInSlot = getEquippedAbilityInSlot(
          gameplayRef.current,
          slotIndex,
        );
        if (equippedInSlot) {
          event.preventDefault();
          const moveVec = readMoveInput(pressedKeysRef.current);
          const aimDir = resolveKeyboardAimDirection(
            moveVec,
            hoverPointRef.current,
            stateRef.current.position,
            stateRef.current.facing,
          );
          if (equippedInSlot.id === DEFAULT_PUNCH_ABILITY.id) {
            const punchRes = requestBasicAttack(
              gameplayRef.current,
              stateRef.current.position,
              aimDir,
              (pos) => resolveWorldPosition(pos, world),
              {
                dodgeRemainingSeconds: stateRef.current.dodgeRemainingSeconds,
                isDodging: stateRef.current.dodgeRemainingSeconds > 0,
              },
              0,
            );
            gameplayRef.current = punchRes.gameplay;
            if (punchRes.lungeDistance > 0) {
              stateRef.current = applyAttackLunge(
                stateRef.current,
                punchRes.lungeDirection,
                punchRes.lungeDistance,
              );
            }
            playCombatEventSounds(punchRes.events, onPlaySoundRef.current);
            return;
          }
          if (equippedInSlot.powerRecipe) {
            if (equippedInSlot.powerRecipe.delivery === "beam") {
              const beamSpec = getBeamSpecFromRecipe(
                equippedInSlot.powerRecipe,
              );
              if (beamSpec.charge) {
                beamChargeRef.current = {
                  aimDir,
                  color: equippedInSlot.powerRecipe.presentation.accentColor,
                  elapsedSeconds: 0,
                  maxChargeSeconds: beamSpec.charge.maxChargeSeconds,
                  slotIndex,
                  spec: beamSpec,
                };
                return;
              }
            }
            const cast = castLivePower(
              gameplayRef.current,
              stateRef.current,
              slotIndex,
              aimDir,
              world,
            );
            gameplayRef.current = cast.gameplay;
            stateRef.current = cast.wanderer;
            return;
          }
          const castRes = castEquippedAbility(
            gameplayRef.current,
            slotIndex,
            stateRef.current.position,
            aimDir,
            stateRef.current.mana,
            (point) => resolveWorldPosition(point, world),
          );
          gameplayRef.current = castRes.gameplay;
          if (castRes.manaSpent > 0 || castRes.events.length > 0) {
            stateRef.current = {
              ...stateRef.current,
              health: Math.min(
                castRes.gameplay.stats.maxHealth,
                stateRef.current.health + castRes.playerHealAmount,
              ),
              mana: Math.max(0, stateRef.current.mana - castRes.manaSpent),
              maxHealth: castRes.gameplay.stats.maxHealth,
            };
            onPlaySoundRef.current?.(THE_WANDERERS_AUDIO_IDS.dodgeReady, {
              pitchJitter: 0.08,
              volumeScale: 0.85,
            });
            playCombatEventSounds(castRes.events, onPlaySoundRef.current);
          }
          return;
        }
      }
      if (event.code === "KeyQ" && !event.repeat) {
        event.preventDefault();
        const result = requestInkNova(
          gameplayRef.current,
          stateRef.current.position,
          stateRef.current.mana,
          (point) => resolveWorldPosition(point, world),
        );
        gameplayRef.current = result.gameplay;
        if (result.manaSpent > 0) {
          stateRef.current = {
            ...stateRef.current,
            health: Math.min(
              result.gameplay.stats.maxHealth,
              stateRef.current.health + result.playerHealAmount,
            ),
            mana: Math.max(0, stateRef.current.mana - result.manaSpent),
            maxHealth: result.gameplay.stats.maxHealth,
          };
          onPlaySoundRef.current?.(THE_WANDERERS_AUDIO_IDS.dodgeReady, {
            pitchJitter: 0.08,
            volumeScale: 0.9,
          });
          playCombatEventSounds(result.events, onPlaySoundRef.current);
        }
      }
    };

    /** End held skill ticks on release or loss of focus. */
    const stopChannel = () => {
      const lab = gameplayRef.current.powerLab;
      if (lab?.channelingMelee.active)
        gameplayRef.current = {
          ...gameplayRef.current,
          powerLab: {
            ...lab,
            channelingMelee: { ...lab.channelingMelee, active: false },
          },
        };
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code === "KeyQ" || event.code === "KeyE") {
        stopChannel();
        const releasedSlot: HotbarSlotIndex = event.code === "KeyQ" ? 2 : 3;
        if (
          beamChargeRef.current &&
          beamChargeRef.current.slotIndex === releasedSlot
        ) {
          const charge = beamChargeRef.current;
          beamChargeRef.current = null;
          if (
            !menuOpenRef.current &&
            isRunControllable(
              gameplayRef.current.runStatus,
              Boolean(network.current),
            )
          ) {
            const ratio = Math.min(
              1,
              charge.elapsedSeconds / Math.max(0.2, charge.maxChargeSeconds),
            );
            const cast = castLivePower(
              gameplayRef.current,
              stateRef.current,
              charge.slotIndex,
              charge.aimDir,
              world,
              { chargeRatio: ratio },
            );
            gameplayRef.current = cast.gameplay;
            stateRef.current = cast.wanderer;
          }
        }
      }
      pressedKeysRef.current.delete(event.code);
      if (event.code === "KeyK" && rangedChargeRef.current) {
        const charge = rangedChargeRef.current;
        rangedChargeRef.current = null;
        if (
          menuOpenRef.current ||
          !isRunControllable(
            gameplayRef.current.runStatus,
            Boolean(network.current),
          )
        ) {
          return;
        }
        const ratio = getChargeRatio(charge);
        const rangedRes = triggerRangedAttack(
          gameplayRef.current,
          stateRef.current.position,
          charge.aimDir,
          { chargeRatio: ratio },
        );
        gameplayRef.current = rangedRes.gameplay;
        if (rangedRes.events.includes("ranged-attack")) {
          onPlaySoundRef.current?.(THE_WANDERERS_AUDIO_IDS.dodge, {
            pitchJitter: 0.1,
            volumeScale: 0.55 + ratio * 0.3,
          });
        }
      }
    };

    const clearKeys = () => {
      stopChannel();
      pressedKeysRef.current.clear();
      meleeChargeRef.current = null;
      rangedChargeRef.current = null;
      beamChargeRef.current = null;
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", clearKeys);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", clearKeys);
    };
  }, [config, gameplayRef, stateRef, world]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // Opaque canvas skips full-screen alpha compositing against the page backdrop
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    let dprCap = 2;
    let sampledFrames = 0;
    let slowFrameScore = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      // Cap DPR at 2x (or 1x if adaptive quality watchdog steps down on slower GPUs)
      const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      viewportSizeRef.current = { height, width };
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const resolveCollision = (point: GridPoint) =>
      resolveNpcCollision(
        resolveWorldPosition(point, world),
        gameplayRef.current.npcs,
      );
    const resolveStepCollision = (point: GridPoint, from: GridPoint) =>
      resolveNpcCollision(
        resolveWorldStep(from, point, world),
        gameplayRef.current.npcs,
      );

    // Pre-render static world terrain once & pre-sort props once (zero per-frame closures)
    const initialPpu = cameraRef.current.pixelsPerUnit * cameraRef.current.zoom;
    const terrainCache = buildStaticTerrainCache(world, initialPpu);
    const sortedProps = [...world.props].sort((a, b) => b.y - a.y);
    const dynamicDrawables: DynamicDrawable[] = [];
    const interpolatedTeammates = new Map<string, GridPoint>();
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const dustPuffs: DustPuff[] = [];
    let prevActivity: WandererActivity = stateRef.current.activity;
    let prevStepIndex = Math.floor(stateRef.current.walkPhase / Math.PI);
    let footParity = 0;
    let dustTimer = 0;
    let lastTime = performance.now();
    let lastHudKey = "";
    let frameId = 0;

    const spawnPuff = (
      point: GridPoint,
      color: string,
      radius: number,
      spread: number,
    ) => {
      dustPuffs.push({
        alpha: 0.62,
        color,
        radius,
        vx: (Math.random() - 0.5) * spread,
        vy: 0.15 + Math.random() * 0.45,
        x: point.x + (Math.random() - 0.5) * 0.25,
        y: point.y - 0.05,
      });
      if (dustPuffs.length > 36) dustPuffs.shift();
    };

    const renderFrame = (now: number) => {
      if (document.hidden) {
        lastTime = now;
        frameId = window.requestAnimationFrame(renderFrame);
        return;
      }
      const dtMs = now - lastTime;
      const dtSeconds = dtMs / 1000;
      const clampedDt = Math.min(0.1, Math.max(0, dtSeconds));
      lastTime = now;

      // Adaptive quality watchdog: step DPR 2x -> 1x on sustained >22ms frames after warmup
      if (dprCap > 1 && dtMs < 250) {
        sampledFrames += 1;
        if (sampledFrames > 60) {
          slowFrameScore =
            dtMs > 22 ? slowFrameScore + 1 : Math.max(0, slowFrameScore - 2);
          if (slowFrameScore >= 45) {
            dprCap = 1;
            resize();
          }
        }
      }
      const timeSeconds = now / 1000;
      const { height, width } = viewportSizeRef.current;

      const isFrozen =
        menuOpenRef.current || gameplayRef.current.runStatus === "dead";
      const currentStats = gameplayRef.current.stats;
      const auraSpeedBonus = computeAuraPlayerBonuses(
        gameplayRef.current.activeAuras,
      ).speedBonus;
      const moveForm = gameplayRef.current.powerLab?.movementForm;
      const formSpeedMult = moveForm?.transformSpeedMultiplier || 1;
      const isPhasing = moveForm ? canPhaseThroughObstacles(moveForm) : false;
      const activeLeap = gameplayRef.current.powerLab?.activeLeap;
      const activeBurrow = gameplayRef.current.powerLab?.activeBurrow;
      const hasLockingMoveEffect = Boolean(
        gameplayRef.current.powerLab?.activeMovementEffects?.some(
          (fx) => fx.kind !== "backstep-bombs" && fx.kind !== "delayed-warp",
        ),
      );
      const tempBuffs = getTempBuffBonuses(
        gameplayRef.current.playerDefenseState,
      );
      const effectiveMaxHealth =
        currentStats.maxHealth + tempBuffs.maxHealthBonus;
      const totalMoveSpeed =
        (currentStats.moveSpeed + auraSpeedBonus) *
        formSpeedMult *
        tempBuffs.moveSpeedMultiplier;
      const isSlowWalking = isWalkModifierHeld(pressedKeysRef.current);
      const effectiveConfig: WandererConfig = {
        ...config,
        manaRegenPerSecond: currentStats.manaRegenPerSecond,
        maxHealth: effectiveMaxHealth,
        maxMana: currentStats.maxMana,
        walkSpeedCellsPerSecond: isSlowWalking
          ? totalMoveSpeed * SHIFT_WALK_SPEED_MULTIPLIER
          : totalMoveSpeed,
      };
      const syncedState: WandererState =
        stateRef.current.maxHealth !== effectiveMaxHealth ||
        stateRef.current.maxMana !== currentStats.maxMana
          ? {
              ...stateRef.current,
              health: Math.min(effectiveMaxHealth, stateRef.current.health),
              mana: Math.min(currentStats.maxMana, stateRef.current.mana),
              maxHealth: effectiveMaxHealth,
              maxMana: currentStats.maxMana,
            }
          : stateRef.current;

      const isDowned = gameplayRef.current.runStatus === "downed";
      const moveInput =
        isFrozen || isDowned
          ? { x: 0, y: 0 }
          : readMoveInput(pressedKeysRef.current);
      const inHitStop = !isFrozen && gameplayRef.current.hitStopSeconds > 0;
      const rawNextState =
        network.current ||
        isFrozen ||
        isDowned ||
        inHitStop ||
        activeLeap?.active ||
        activeBurrow?.active ||
        hasLockingMoveEffect
          ? syncedState
          : stepWanderer(
              syncedState,
              dtSeconds,
              effectiveConfig,
              Math.random,
              moveInput,
              isPhasing
                ? (point) => ({
                    x: Math.min(
                      world.bounds.maxX - 1.2,
                      Math.max(world.bounds.minX + 1.2, point.x),
                    ),
                    y: Math.min(
                      world.bounds.maxY - 1.2,
                      Math.max(world.bounds.minY + 1.2, point.y),
                    ),
                  })
                : resolveStepCollision,
            );
      // Stop cleanly after arriving at a clicked destination instead of auto-wandering.
      let nextState =
        rawNextState.mode === "auto" && !rawNextState.isMoving
          ? { ...rawNextState, mode: "paused" as const }
          : rawNextState;

      // Menus stop local intent, never server time. No second client-side combat simulation.
      const room = network.current;
      if (room) {
        room.stepInterpolation(clampedDt);
        if (!isFrozen && !isDowned && now - intentTime.current >= 50) {
          intentTime.current = now;
          if (moveInput.x || moveInput.y)
            void room.submitMove(moveInput, isSlowWalking);
          if (
            room.teammatesRef.current.some(
              (member) => member.status === "downed",
            )
          )
            void room.submitReviveStep(0.05);
        }
        nextState = stateRef.current;
      } else if (!isFrozen) {
        const stepResult = stepGameplayLoop(
          gameplayRef.current,
          nextState.position,
          nextState.activity === "dodging",
          clampedDt,
          resolveCollision,
          Math.random,
          nextState,
          gameplayRef.current.powerLab ? liveCollision(world) : undefined,
        );
        gameplayRef.current = stepResult.gameplay;
        if (stepResult.playerPositionOverride) {
          nextState = {
            ...nextState,
            position: { ...stepResult.playerPositionOverride },
          };
        }
        if (stepResult.lungeDistance && stepResult.lungeDirection) {
          nextState = applyAttackLunge(
            nextState,
            stepResult.lungeDirection,
            stepResult.lungeDistance,
          );
        }
        // Consume buffered Ink Nova on the exact first frame cooldown clears
        if (
          isRunControllable(gameplayRef.current.runStatus) &&
          gameplayRef.current.hitStopSeconds <= 0 &&
          gameplayRef.current.novaBufferSeconds > 0 &&
          gameplayRef.current.novaCooldownSeconds <= 0 &&
          nextState.mana >= INK_NOVA_MANA_COST
        ) {
          const novaRes = triggerInkNova(
            gameplayRef.current,
            nextState.position,
            nextState.mana,
            resolveCollision,
          );
          gameplayRef.current = novaRes.gameplay;
          if (novaRes.manaSpent > 0) {
            nextState = {
              ...nextState,
              mana: Math.max(0, nextState.mana - novaRes.manaSpent),
            };
            stepResult.playerHealAmount += novaRes.playerHealAmount;
            stepResult.events.push(...novaRes.events);
            onPlaySoundRef.current?.(THE_WANDERERS_AUDIO_IDS.dodgeReady, {
              pitchJitter: 0.08,
              volumeScale: 0.9,
            });
          }
        }
        const updatedMaxHp = gameplayRef.current.stats.maxHealth;
        const updatedMaxMp = gameplayRef.current.stats.maxMana;
        const nextHealth = Math.min(
          updatedMaxHp,
          Math.max(
            0,
            nextState.health -
              stepResult.playerDamageTaken +
              stepResult.playerHealAmount,
          ),
        );
        const nextMana = Math.min(
          updatedMaxMp,
          Math.max(0, nextState.mana + (stepResult.playerManaRefund ?? 0)),
        );
        nextState = {
          ...nextState,
          health: nextHealth,
          mana: nextMana,
          maxHealth: updatedMaxHp,
          maxMana: updatedMaxMp,
        };
        if (nextHealth <= 0 && gameplayRef.current.runStatus !== "dead") {
          const nextStatus = hasLivingTeammatesRef?.current ? "downed" : "dead";
          gameplayRef.current = {
            ...gameplayRef.current,
            runStatus: nextStatus,
          };
        }
        if (stepResult.events.includes("attack")) {
          const isHeavy =
            stepResult.events.includes("dash-strike") ||
            stepResult.events.includes("combo-finisher");
          onPlaySoundRef.current?.(THE_WANDERERS_AUDIO_IDS.dodge, {
            pitchJitter: isHeavy ? 0.06 : 0.14,
            volumeScale: isHeavy ? 0.72 : 0.5,
          });
        }
        if (stepResult.events.includes("pickup")) {
          onPlaySoundRef.current?.(THE_WANDERERS_AUDIO_IDS.waypoint, {
            pitchJitter: 0.06,
            volumeScale: 0.85,
          });
        }
        if (stepResult.events.includes("level-up")) {
          onPlaySoundRef.current?.(THE_WANDERERS_AUDIO_IDS.dodgeReady, {
            pitchJitter: 0.03,
            volumeScale: 1,
          });
        }
        playCombatEventSounds(stepResult.events, onPlaySoundRef.current);
      }
      stateRef.current = nextState;

      // Trigger movement & ability sound effects synchronously with animation contacts
      const enteredDodge =
        nextState.activity === "dodging" && prevActivity !== "dodging";
      const landedFromDodge =
        prevActivity === "dodging" && nextState.activity !== "dodging";
      if (enteredDodge) {
        onPlaySoundRef.current?.(THE_WANDERERS_AUDIO_IDS.dodge, {
          pitchJitter: 0.06,
        });
        if (gameplayRef.current.passiveTriggers.length > 0) {
          const dodgeProc = firePassiveTriggers(
            gameplayRef.current,
            "on-dodge",
            nextState.position,
            nextState.dodgeDirection,
            resolveCollision,
          );
          gameplayRef.current = dodgeProc.gameplay;
        }
      } else if (landedFromDodge) {
        footParity = 1 - footParity;
        onPlayFootstepRef.current?.({
          foot: footParity === 0 ? "left" : "right",
          speedRatio: 1.05,
          surface: getSurfaceAt(nextState.position, world),
        });
      }

      const isWalkingOrWandering =
        nextState.activity === "walking" || nextState.activity === "wandering";
      const stepIndex = Math.floor(nextState.walkPhase / Math.PI);
      if (isWalkingOrWandering) {
        const startedMoving =
          prevActivity !== "walking" && prevActivity !== "wandering";
        if (stepIndex > prevStepIndex || startedMoving) {
          footParity = 1 - footParity;
          const currentSpeed = Math.hypot(
            nextState.velocity.x,
            nextState.velocity.y,
          );
          const speedRatio =
            currentSpeed / Math.max(0.1, config.walkSpeedCellsPerSecond);
          onPlayFootstepRef.current?.({
            foot: footParity === 0 ? "left" : "right",
            speedRatio: Math.max(0.45, Math.min(1.05, speedRatio)),
            surface: getSurfaceAt(nextState.position, world),
          });
        }
      }
      prevStepIndex = stepIndex;

      // Spawn light footstep puffs and crisp dodge launch bursts for fluid feel
      if (!motionQuery.matches) {
        if (enteredDodge) {
          for (let i = 0; i < 6; i += 1) {
            spawnPuff(
              nextState.position,
              "#bae6fd",
              9 + Math.random() * 5,
              2.2,
            );
          }
        } else if (isWalkingOrWandering) {
          dustTimer -= clampedDt;
          if (dustTimer <= 0) {
            dustTimer = nextState.activity === "walking" ? 0.14 : 0.28;
            spawnPuff(
              nextState.position,
              "rgba(182, 168, 138, 0.85)",
              5 + Math.random() * 3,
              0.7,
            );
          }
        }

        for (let i = dustPuffs.length - 1; i >= 0; i -= 1) {
          const puff = dustPuffs[i];
          if (!puff) continue;
          puff.x += puff.vx * clampedDt;
          puff.y += puff.vy * clampedDt;
          puff.radius += clampedDt * 12;
          puff.alpha -= clampedDt * 1.9;
          if (puff.alpha <= 0.02) {
            const last = dustPuffs[dustPuffs.length - 1];
            if (last && i !== dustPuffs.length - 1) dustPuffs[i] = last;
            dustPuffs.pop();
          }
        }
      }
      prevActivity = nextState.activity;

      revealFogAt(
        fogRef.current,
        nextState.position,
        DEFAULT_FOG_REVEAL_RADIUS,
      );

      // Smooth velocity + aim lookahead (disabled under reduced motion)
      const desiredLookahead = motionQuery.matches
        ? { x: 0, y: 0 }
        : computeDesiredLookahead(
            nextState.velocity,
            hoverPointRef.current,
            nextState.position,
          );
      const lookLerp = 1 - 0.86 ** (clampedDt * 60);
      lookaheadRef.current = {
        x:
          lookaheadRef.current.x +
          (desiredLookahead.x - lookaheadRef.current.x) * lookLerp,
        y:
          lookaheadRef.current.y +
          (desiredLookahead.y - lookaheadRef.current.y) * lookLerp,
      };

      const nextCamera = stepCamera(
        cameraRef.current,
        nextState.position,
        width,
        height,
        world.bounds,
        dtSeconds,
        lookaheadRef.current,
      );
      cameraRef.current = nextCamera;

      // Subtle decaying screen shake on enemy/boss kills (skipped under reduced motion)
      const shakeSeconds = gameplayRef.current.screenShakeSeconds;
      const shakeAmp =
        !motionQuery.matches && shakeSeconds > 0
          ? gameplayRef.current.screenShakeIntensity *
            Math.min(1, shakeSeconds / 0.25)
          : 0;
      const shakeX = shakeAmp > 0 ? Math.sin(now * 0.085) * shakeAmp : 0;
      const shakeY = shakeAmp > 0 ? Math.cos(now * 0.115) * shakeAmp * 0.72 : 0;

      ctx.save();
      if (shakeAmp > 0) {
        ctx.translate(shakeX, shakeY);
      }

      // Compute visible world camera bounds once per frame for fast off-screen culling
      const ppu = nextCamera.pixelsPerUnit * nextCamera.zoom;
      const halfVisX = width / (2 * ppu) + 3.2;
      const halfVisY = height / (2 * ppu) + 3.2;
      const minVisX = nextCamera.x - halfVisX;
      const maxVisX = nextCamera.x + halfVisX;
      const minVisY = nextCamera.y - halfVisY;
      const maxVisY = nextCamera.y + halfVisY;
      const inView = (x: number, y: number): boolean =>
        x >= minVisX && x <= maxVisX && y >= minVisY && y <= maxVisY;

      drawTerrain(
        ctx,
        world,
        nextCamera,
        width,
        height,
        timeSeconds,
        showCoordsRef.current,
        hoverPointRef.current,
        terrainCache,
        customTerrainLayersRef.current,
      );
      if (zoneRef.current !== "home") {
        if (inView(0, 0)) {
          drawEngravedOriginControls(ctx, nextCamera, width, height);
        }
        drawDifficultyRings(ctx, nextCamera, width, height);
      }
      drawActiveAuras(
        ctx,
        gameplayRef.current.activeAuras,
        nextState.position,
        nextCamera,
        width,
        height,
        timeSeconds,
      );
      if (gameplayRef.current.groundHazards.length > 0) {
        drawGroundHazards(
          ctx,
          gameplayRef.current.groundHazards,
          nextCamera,
          width,
          height,
          timeSeconds,
        );
      }
      if ((gameplayRef.current.combatShards?.length ?? 0) > 0) {
        drawCombatShards(
          ctx,
          gameplayRef.current.combatShards ?? [],
          nextCamera,
          width,
          height,
          timeSeconds,
        );
      }
      if ((gameplayRef.current.perfectDodgeEmpowerSeconds ?? 0) > 0) {
        drawPerfectDodgeEmpowerRing(
          ctx,
          nextState.position,
          gameplayRef.current.perfectDodgeEmpowerSeconds ?? 0,
          nextCamera,
          width,
          height,
          timeSeconds,
        );
      }
      drawLoreSpots(
        ctx,
        gameplayRef.current,
        nextCamera,
        width,
        height,
        timeSeconds,
      );
      for (const forage of gameplayRef.current.foragePickups) {
        if (!inView(forage.point.x, forage.point.y)) continue;
        drawForageSpot(
          ctx,
          forage,
          nextState.position,
          nextCamera,
          width,
          height,
          timeSeconds,
        );
      }
      for (const itemPickup of gameplayRef.current.itemPickups) {
        if (!inView(itemPickup.point.x, itemPickup.point.y)) continue;
        drawItemPickup(
          ctx,
          itemPickup,
          nextState.position,
          nextCamera,
          width,
          height,
          timeSeconds,
        );
      }
      for (const boostPickup of gameplayRef.current.boostPickups) {
        if (!inView(boostPickup.point.x, boostPickup.point.y)) continue;
        drawBoostPickup(
          ctx,
          boostPickup,
          gameplayRef.current,
          nextState.position,
          nextCamera,
          width,
          height,
          timeSeconds,
        );
      }
      drawTrailAndTarget(ctx, nextCamera, width, height, nextState);

      // Soft footstep & dodge dust puffs
      for (const puff of dustPuffs) {
        if (!inView(puff.x, puff.y)) continue;
        const sp = worldToScreen(puff, nextCamera, width, height);
        ctx.save();
        ctx.globalAlpha = Math.max(0, puff.alpha);
        ctx.fillStyle = puff.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, puff.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      drawAfterimages(
        ctx,
        nextCamera,
        width,
        height,
        nextState,
        imageRef.current,
      );

      // Collect ONLY visible dynamic actors (zero closures) and O(n)-merge with pre-sorted props
      dynamicDrawables.length = 0;
      for (const dying of gameplayRef.current.dyingEnemies) {
        if (!inView(dying.position.x, dying.position.y)) continue;
        dynamicDrawables.push({
          entity: dying,
          kind: "dying",
          y: dying.position.y,
        });
      }
      for (const enemy of gameplayRef.current.enemies) {
        if (!inView(enemy.position.x, enemy.position.y)) continue;
        dynamicDrawables.push({
          entity: enemy,
          kind: "enemy",
          y: enemy.position.y,
        });
      }
      for (const companion of gameplayRef.current.companions) {
        if (!inView(companion.position.x, companion.position.y)) continue;
        dynamicDrawables.push({
          entity: companion,
          kind: "companion",
          y: companion.position.y,
        });
      }
      const interpAlpha = 1 - 0.82 ** (clampedDt * 60);
      for (const teammate of teammatesRef?.current ?? []) {
        let smooth = interpolatedTeammates.get(teammate.id);
        if (!smooth) {
          smooth = { ...teammate.position };
          interpolatedTeammates.set(teammate.id, smooth);
        } else {
          smooth.x += (teammate.position.x - smooth.x) * interpAlpha;
          smooth.y += (teammate.position.y - smooth.y) * interpAlpha;
        }
        if (!inView(smooth.x, smooth.y)) continue;
        dynamicDrawables.push({
          entity: { ...teammate, position: smooth },
          kind: "teammate",
          y: smooth.y,
        });
      }
      for (const customProp of customPropsRef.current ?? []) {
        if (!inView(customProp.position.x, customProp.position.y)) continue;
        dynamicDrawables.push({
          entity: customProp,
          kind: "custom-prop",
          y: customProp.position.y,
        });
      }
      const nearestNpcMatch = findNearestInteractableNpc(
        gameplayRef.current,
        nextState.position,
      );
      for (const npc of gameplayRef.current.npcs ?? []) {
        if (!isNpcAvailable(npc, gameplayRef.current)) continue;
        if (!inView(npc.position.x, npc.position.y)) continue;
        dynamicDrawables.push({
          entity: npc,
          kind: "npc",
          y: npc.position.y,
        });
      }
      dynamicDrawables.push({ kind: "player", y: nextState.position.y });
      dynamicDrawables.sort((a, b) => b.y - a.y);

      const renderDynamic = (item: DynamicDrawable): void => {
        if (item.kind === "custom-prop") {
          const propScreen = worldToScreen(
            item.entity.position,
            nextCamera,
            width,
            height,
          );
          const drewCustomProp = drawVisualSetSlot(
            ctx,
            item.entity.visualSet,
            item.entity.slotName ?? "idle",
            {
              defaultSlot: "idle",
              elapsedMs: timeSeconds * 1000,
              facingDirX: 1,
              ppu,
              reducedMotion: motionQuery.matches,
              scaleWorldUnits: item.entity.scaleWorldUnits,
              screenX: propScreen.x,
              screenY: propScreen.y,
              timeSeconds,
            },
          );
          if (!drewCustomProp) {
            drawProp(
              ctx,
              {
                collisionRadius: 0.4,
                kind: "rock",
                scale: item.entity.scaleWorldUnits ?? 1,
                tint: "#b8b2a6",
                x: item.entity.position.x,
                y: item.entity.position.y,
              },
              nextCamera,
              width,
              height,
            );
          }
        } else if (item.kind === "dying") {
          drawDyingEnemy(
            ctx,
            item.entity,
            nextCamera,
            width,
            height,
            timeSeconds,
          );
        } else if (item.kind === "enemy") {
          drawEnemy(
            ctx,
            item.entity,
            nextCamera,
            width,
            height,
            timeSeconds,
            false,
            gameplayRef.current.enemies,
          );
        } else if (item.kind === "companion") {
          drawCompanion(
            ctx,
            item.entity,
            nextCamera,
            width,
            height,
            timeSeconds,
            nextState.position,
          );
        } else if (item.kind === "npc") {
          drawNpc(
            ctx,
            item.entity,
            nextCamera,
            width,
            height,
            timeSeconds,
            nearestNpcMatch?.npc.id === item.entity.id,
            DEFAULT_NPC_INTERACT_KEY_LABEL,
          );
        } else if (item.kind === "teammate") {
          drawTeammate(
            ctx,
            item.entity,
            nextCamera,
            width,
            height,
            timeSeconds,
          );
        } else if (!gameplayRef.current.powerLab?.activeBurrow?.active) {
          drawCharacterEvolutionFlair(
            ctx,
            gameplayRef.current,
            nextState.position,
            nextCamera,
            width,
            height,
            timeSeconds,
          );
          drawCharacter(
            ctx,
            nextCamera,
            width,
            height,
            nextState,
            imageRef.current,
            motionQuery.matches,
            config.dodgeCooldownSeconds,
            gameplayRef.current.stats.characterScale,
            gameplayRef.current.playerInvulnSeconds,
            gameplayRef.current.playerHurtFlashSeconds,
            gameplayRef.current.playerHurtDir,
            playerVisualSetRef.current,
            timeSeconds,
          );
        }
      };

      let dynIdx = 0;
      for (let propIdx = 0; propIdx < sortedProps.length; propIdx += 1) {
        const prop = sortedProps[propIdx];
        if (!prop) continue;
        if (prop.y > maxVisY || prop.y < minVisY) continue;
        if (prop.x < minVisX || prop.x > maxVisX) continue;
        while (dynIdx < dynamicDrawables.length) {
          const dyn = dynamicDrawables[dynIdx];
          if (!dyn || dyn.y < prop.y) break;
          renderDynamic(dyn);
          dynIdx += 1;
        }
        drawProp(ctx, prop, nextCamera, width, height);
      }
      while (dynIdx < dynamicDrawables.length) {
        const dyn = dynamicDrawables[dynIdx];
        if (dyn) renderDynamic(dyn);
        dynIdx += 1;
      }

      // Optional custom authored foreground terrain layers
      const fgLayers = customTerrainLayersRef.current;
      if (fgLayers && fgLayers.length > 0) {
        for (const layer of fgLayers) {
          if (layer.layer !== "terrain-fg") continue;
          const lp = worldToScreen(layer.position, nextCamera, width, height);
          drawVisualSetSlot(ctx, layer.visualSet, layer.slotName ?? "idle", {
            defaultSlot: "idle",
            elapsedMs: timeSeconds * 1000,
            facingDirX: 1,
            ppu,
            reducedMotion: motionQuery.matches,
            scaleWorldUnits: layer.scaleWorldUnits,
            screenX: lp.x,
            screenY: lp.y,
            timeSeconds,
          });
        }
      }

      if (!isFrozen) {
        const latestAim = hoverPointRef.current
          ? {
              x: hoverPointRef.current.x - nextState.position.x,
              y: hoverPointRef.current.y - nextState.position.y,
            }
          : { x: nextState.facing, y: 0 };
        if (meleeChargeRef.current?.active) {
          meleeChargeRef.current = advanceMeleeCharge(
            meleeChargeRef.current,
            clampedDt,
            latestAim,
          );
        }
        if (rangedChargeRef.current?.active) {
          rangedChargeRef.current = advanceRangedCharge(
            rangedChargeRef.current,
            clampedDt,
            latestAim,
          );
        }
        if (beamChargeRef.current) {
          beamChargeRef.current = {
            ...beamChargeRef.current,
            aimDir: latestAim,
            elapsedSeconds: Math.min(
              beamChargeRef.current.maxChargeSeconds,
              beamChargeRef.current.elapsedSeconds + clampedDt,
            ),
          };
        }
        // Keep active Vanguard Shield curved barrier rotated toward the player's latest aim
        const curDef = gameplayRef.current.playerDefenseState;
        if ((curDef.directionalShieldRemainingSeconds ?? 0) > 0) {
          const targetAngle = Math.atan2(latestAim.y, latestAim.x);
          gameplayRef.current = {
            ...gameplayRef.current,
            playerDefenseState: {
              ...curDef,
              directionalShieldAngleRad: targetAngle,
            },
          };
        }
      }

      drawAttackEffects(
        ctx,
        gameplayRef.current.activeEffects,
        nextCamera,
        width,
        height,
      );
      drawPowerLabVisualCues(
        ctx,
        gameplayRef.current,
        nextCamera,
        width,
        height,
      );
      drawPlayerProjectiles(
        ctx,
        gameplayRef.current.playerProjectiles,
        nextCamera,
        width,
        height,
        timeSeconds,
      );
      if (meleeChargeRef.current?.active) {
        drawChargeIndicator(
          ctx,
          nextState.position,
          getMeleeChargeRatio(meleeChargeRef.current),
          "melee",
          meleeChargeRef.current.aimDir,
          nextCamera,
          width,
          height,
        );
      } else if (rangedChargeRef.current?.active) {
        drawChargeIndicator(
          ctx,
          nextState.position,
          getChargeRatio(rangedChargeRef.current),
          "ranged",
          rangedChargeRef.current.aimDir,
          nextCamera,
          width,
          height,
        );
      } else if (beamChargeRef.current) {
        const bCharge = beamChargeRef.current;
        const ratio = Math.min(
          1,
          bCharge.elapsedSeconds / Math.max(0.2, bCharge.maxChargeSeconds),
        );
        const scaled = applyChargeToBeamSpec(bCharge.spec, 1, ratio).spec;
        const len = Math.hypot(bCharge.aimDir.x, bCharge.aimDir.y) || 1;
        const dir = {
          x: bCharge.aimDir.x / len,
          y: bCharge.aimDir.y / len,
        };
        const pct = Math.round(ratio * 100);
        drawBeamChargeTelegraph(
          ctx,
          nextState.position,
          {
            x: nextState.position.x + dir.x * scaled.baseLength,
            y: nextState.position.y + dir.y * scaled.baseLength,
          },
          scaled.baseWidth / 2,
          ratio,
          bCharge.color,
          nextCamera,
          width,
          height,
          false,
          ratio >= 0.99 ? "MAX CHARGE!" : `Charging ${pct}%`,
        );
      }
      drawEnemyProjectiles(
        ctx,
        gameplayRef.current.projectiles,
        nextCamera,
        width,
        height,
      );
      drawFloatingTexts(
        ctx,
        gameplayRef.current.floatingTexts,
        nextCamera,
        width,
        height,
      );
      ctx.restore();

      // Screen-edge crimson damage flash outside the camera shake transform
      drawPlayerHurtVignette(
        ctx,
        gameplayRef.current.playerHurtFlashSeconds,
        width,
        height,
      );

      const gameplay = gameplayRef.current;
      const visibleBoss = getVisibleBoss(gameplay, nextState.position);
      const bossStatuses = visibleBoss
        ? collectEnemyStatusBadges(visibleBoss)
        : [];
      const bossSnapshot = visibleBoss
        ? {
            health: visibleBoss.health,
            maxHealth: visibleBoss.maxHealth,
            name: visibleBoss.name,
            statuses: bossStatuses,
          }
        : null;
      const playerStatuses = collectPlayerStatusBadges(gameplay);

      const regionName = getRegionName(nextState.position, world);
      const exploredPercent = getExploredPercent(fogRef.current);
      const cooldownDisplay =
        nextState.dodgeCooldownRemainingSeconds.toFixed(1);
      const novaDisplay = gameplay.novaCooldownSeconds.toFixed(1);
      const manaDisplay = Math.floor(nextState.mana);
      const healthDisplay = Math.floor(nextState.health);
      const ready = canTriggerDodge(nextState, config);
      const dodgeBuffered = nextState.dodgeBufferRemainingSeconds > 0;
      const dodgeReadyFlash = nextState.dodgeReadyFlashSeconds > 0;
      const levelUpCelebration = gameplay.levelUpCelebrationSeconds > 0;
      const playerHurtFlash = gameplay.playerHurtFlashSeconds > 0;
      const equippedAbilitySlots: Array<AbilitySlotHudSnapshot | null> =
        HOTBAR_SLOT_INDICES.map((slotIdx) => {
          const ab = getEquippedAbilityInSlot(gameplay, slotIdx);
          if (!ab) return null;
          const ch = gameplay.abilityCharges[ab.id];
          let cooldownRemaining = gameplay.abilityCooldowns[ab.id] ?? 0;
          if (ch) {
            cooldownRemaining =
              ch.charges > 0 ? 0 : ch.rechargeRemainingSeconds;
          }
          return {
            charges: ch?.charges,
            color: ab.color,
            cooldownRemaining,
            cooldownTotal: ab.cooldownSeconds,
            description: ab.description,
            id: ab.id,
            manaCost: ab.manaCost,
            maxCharges: ch?.maxCharges,
            name: ab.name,
          };
        });
      const moveAb = getEquippedMovementAbility(gameplay);
      let equippedMovementSlot: AbilitySlotHudSnapshot | null = null;
      if (moveAb) {
        const moveCh = gameplay.abilityCharges[moveAb.id];
        let moveCdRemaining = gameplay.abilityCooldowns[moveAb.id] ?? 0;
        if (moveCh) {
          moveCdRemaining =
            moveCh.charges > 0 ? 0 : moveCh.rechargeRemainingSeconds;
        }
        equippedMovementSlot = {
          charges: moveCh?.charges,
          color: moveAb.color,
          cooldownRemaining: moveCdRemaining,
          cooldownTotal: moveAb.cooldownSeconds,
          description: moveAb.description,
          id: moveAb.id,
          manaCost: moveAb.manaCost,
          maxCharges: moveCh?.maxCharges,
          name: moveAb.name,
        };
      }
      const movementKey = equippedMovementSlot
        ? `${equippedMovementSlot.id}:${equippedMovementSlot.cooldownRemaining.toFixed(1)}:${equippedMovementSlot.charges ?? ""}`
        : "_";
      const slotsKey = equippedAbilitySlots
        .map((s) =>
          s
            ? `${s.id}:${s.cooldownRemaining.toFixed(1)}:${s.charges ?? ""}`
            : "_",
        )
        .join(",");
      const hudKey = [
        nextState.position.x.toFixed(1),
        nextState.position.y.toFixed(1),
        nextState.activity,
        cooldownDisplay,
        novaDisplay,
        movementKey,
        slotsKey,
        manaDisplay,
        healthDisplay,
        nextState.maxHealth,
        ready,
        dodgeBuffered,
        dodgeReadyFlash,
        playerHurtFlash,
        regionName,
        exploredPercent,
        gameplay.level,
        gameplay.xp,
        gameplay.unspentStatPoints,
        gameplay.allocatedStats.health,
        gameplay.allocatedStats.mana,
        gameplay.allocatedStats.defense,
        gameplay.allocatedStats.attack,
        gameplay.allocatedStats.speed,
        levelUpCelebration,
        gameplay.affinityPath ?? "",
        gameplay.pendingEvolutionChoice,
        gameplay.collectedItems.length,
        gameplay.discoveredLoreIds.length,
        gameplay.unlockedAbilities.length,
        gameplay.runStatus,
        gameplay.toast?.title ?? "",
        formatStatusSignature(playerStatuses),
        bossSnapshot
          ? `${bossSnapshot.health}/${bossSnapshot.maxHealth}:${formatStatusSignature(bossStatuses)}`
          : "",
        nearestNpcMatch
          ? `${nearestNpcMatch.npc.id}:${nearestNpcMatch.distance.toFixed(1)}`
          : "",
      ].join("|");
      if (hudKey !== lastHudKey) {
        lastHudKey = hudKey;
        onHudUpdateRef.current({
          activity: nextState.activity,
          affinityPath: gameplay.affinityPath,
          allocatedStats: gameplay.allocatedStats,
          attackDamage: gameplay.stats.attackDamage,
          boss: bossSnapshot,
          burnDamagePerSecond: gameplay.stats.burnDamagePerSecond,
          canDodge: ready,
          characterScale: gameplay.stats.characterScale,
          collectedItems: gameplay.collectedItems,
          defense: gameplay.stats.defense,
          discoveredLoreIds: gameplay.discoveredLoreIds,
          dodgeBuffered,
          dodgeCooldownRemaining: nextState.dodgeCooldownRemainingSeconds,
          dodgeReadyFlash,
          equippedAbilitySlots,
          equippedMovementSlot,
          exploredPercent,
          facing: nextState.facing,
          frostBonusDamage: gameplay.stats.frostBonusDamage,
          health: nextState.health,
          inkNovaDamage: gameplay.stats.inkNovaDamage,
          leechHealPerHit: gameplay.stats.leechHealPerHit,
          level: gameplay.level,
          levelUpCelebration,
          mana: nextState.mana,
          manaRegenPerSecond: gameplay.stats.manaRegenPerSecond,
          maxHealth: nextState.maxHealth,
          maxMana: nextState.maxMana,
          moveSpeed: gameplay.stats.moveSpeed,
          nearbyNpc: nearestNpcMatch
            ? {
                category: nearestNpcMatch.npc.definition.category,
                distance: nearestNpcMatch.distance,
                id: nearestNpcMatch.npc.id,
                name: nearestNpcMatch.npc.definition.name,
                promptLabel: getNpcPromptLabel(nearestNpcMatch.npc),
              }
            : null,
          novaCooldownRemaining: gameplay.novaCooldownSeconds,
          pendingEvolutionChoice: gameplay.pendingEvolutionChoice,
          playerHurtFlash,
          playerStatuses,
          position: nextState.position,
          regionName,
          runStats: gameplay.runStats,
          runStatus: gameplay.runStatus,
          target: nextState.target,
          toast: gameplay.toast,
          unlockedAbilities: gameplay.unlockedAbilities,
          unspentStatPoints: gameplay.unspentStatPoints,
          visualStage: gameplay.stats.visualStage,
          xp: gameplay.xp,
          xpToNextLevel: gameplay.xpToNextLevel,
        });
      }

      frameId = window.requestAnimationFrame(renderFrame);
    };

    frameId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(frameId);
      observer.disconnect();
    };
  }, [
    cameraRef,
    config,
    fogRef,
    gameplayRef,
    hasLivingTeammatesRef,
    stateRef,
    teammatesRef,
    viewportSizeRef,
    world,
  ]);

  /**
   * Computes aim vector from the player toward a mouse event's world coordinate.
   */
  const getMouseAimDir = (
    event: React.MouseEvent<HTMLCanvasElement>,
  ): GridPoint | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const point = screenToWorld(
      event.clientX - rect.left,
      event.clientY - rect.top,
      cameraRef.current,
      rect.width,
      rect.height,
      world.bounds,
    );
    return {
      x: point.x - stateRef.current.position.x,
      y: point.y - stateRef.current.position.y,
    };
  };

  /**
   * Mouse down triggers equipped slot `0` (`LMB`, default Punch) or slot `1`
   * (`RMB`), supporting hold-to-charge for Punch/melee and charging beams.
   * @param event - Mouse press on the world canvas
   */
  const handleMouseDown = (
    event: React.MouseEvent<HTMLCanvasElement>,
  ): void => {
    if (
      menuOpenRef.current ||
      !isRunControllable(
        gameplayRef.current.runStatus,
        Boolean(network.current),
      )
    )
      return;
    if (event.button !== 0 && event.button !== 2) return;
    if (event.button === 2) {
      event.preventDefault();
    }
    if (zoneRef.current === "home") {
      if (event.button === 0) {
        const interacted = interactWithNearestNpc(
          gameplayRef.current,
          stateRef.current.position,
        );
        if (interacted.opened) {
          gameplayRef.current = interacted.gameplay;
          onNpcInteractRef.current?.();
        }
      }
      return;
    }
    const aimDir = getMouseAimDir(event);
    if (!aimDir) return;
    const slotIndex: HotbarSlotIndex = event.button === 0 ? 0 : 1;
    if (network.current) {
      void network.current.submitCastSlot(
        event.button === 0 ? "basic-melee" : "basic-ranged",
        aimDir,
      );
      return;
    }
    if (Math.abs(aimDir.x) > 0.05) {
      stateRef.current = {
        ...stateRef.current,
        facing: aimDir.x > 0 ? 1 : -1,
      };
    }

    const equipped = getEquippedAbilityInSlot(gameplayRef.current, slotIndex);
    if (!equipped) return;

    if (equipped.id === DEFAULT_PUNCH_ABILITY.id) {
      meleeChargeRef.current = beginMeleeCharge(
        getEffectiveMeleeSpec(gameplayRef.current),
        aimDir,
      );
      return;
    }

    if (equipped.powerRecipe) {
      if (equipped.powerRecipe.delivery === "beam") {
        const beamSpec = getBeamSpecFromRecipe(equipped.powerRecipe);
        if (beamSpec.charge) {
          beamChargeRef.current = {
            aimDir,
            color: equipped.powerRecipe.presentation.accentColor,
            elapsedSeconds: 0,
            maxChargeSeconds: beamSpec.charge.maxChargeSeconds,
            slotIndex,
            spec: beamSpec,
          };
          return;
        }
      }
      const cast = castLivePower(
        gameplayRef.current,
        stateRef.current,
        slotIndex,
        aimDir,
        world,
      );
      gameplayRef.current = cast.gameplay;
      stateRef.current = cast.wanderer;
      return;
    }

    const castRes = castEquippedAbility(
      gameplayRef.current,
      slotIndex,
      stateRef.current.position,
      aimDir,
      stateRef.current.mana,
      (point) => resolveWorldPosition(point, world),
    );
    gameplayRef.current = castRes.gameplay;
    if (castRes.manaSpent > 0 || castRes.events.length > 0) {
      stateRef.current = {
        ...stateRef.current,
        health: Math.min(
          castRes.gameplay.stats.maxHealth,
          stateRef.current.health + castRes.playerHealAmount,
        ),
        mana: Math.max(0, stateRef.current.mana - castRes.manaSpent),
        maxHealth: castRes.gameplay.stats.maxHealth,
      };
      onPlaySoundRef.current?.(THE_WANDERERS_AUDIO_IDS.dodgeReady, {
        pitchJitter: 0.08,
        volumeScale: 0.85,
      });
      playCombatEventSounds(castRes.events, onPlaySoundRef.current);
    }
  };

  /**
   * Mouse up releases held Punch charge or charged Beam for `LMB` (`0`) / `RMB` (`1`).
   * @param event - Mouse release on the world canvas
   */
  const handleMouseUp = (event: React.MouseEvent<HTMLCanvasElement>): void => {
    if (network.current) return;
    if (
      menuOpenRef.current ||
      !isRunControllable(gameplayRef.current.runStatus)
    ) {
      meleeChargeRef.current = null;
      rangedChargeRef.current = null;
      return;
    }
    const aimDir = getMouseAimDir(event);
    if (!aimDir) return;
    if (Math.abs(aimDir.x) > 0.05) {
      stateRef.current = {
        ...stateRef.current,
        facing: aimDir.x > 0 ? 1 : -1,
      };
    }

    const releasedSlot: HotbarSlotIndex | null =
      event.button === 0 ? 0 : event.button === 2 ? 1 : null;
    if (
      releasedSlot !== null &&
      beamChargeRef.current &&
      beamChargeRef.current.slotIndex === releasedSlot
    ) {
      const charge = beamChargeRef.current;
      beamChargeRef.current = null;
      const ratio = Math.min(
        1,
        charge.elapsedSeconds / Math.max(0.2, charge.maxChargeSeconds),
      );
      const cast = castLivePower(
        gameplayRef.current,
        stateRef.current,
        charge.slotIndex,
        aimDir,
        world,
        { chargeRatio: ratio },
      );
      gameplayRef.current = cast.gameplay;
      stateRef.current = cast.wanderer;
      return;
    }

    if (event.button === 0 && meleeChargeRef.current) {
      const ratio = getMeleeChargeRatio(meleeChargeRef.current);
      meleeChargeRef.current = null;
      const result = requestBasicAttack(
        gameplayRef.current,
        stateRef.current.position,
        aimDir,
        (pos) => resolveWorldPosition(pos, world),
        {
          dodgeRemainingSeconds: stateRef.current.dodgeRemainingSeconds,
          isDodging: stateRef.current.dodgeRemainingSeconds > 0,
        },
        ratio,
      );
      gameplayRef.current = result.gameplay;
      let nextPlayer = stateRef.current;
      if (result.cancelledDodge) {
        nextPlayer = cancelDodgeIntoStrike(
          nextPlayer,
          result.lungeDirection,
          result.lungeDistance,
        );
      } else if (result.lungeDistance > 0) {
        nextPlayer = applyAttackLunge(
          nextPlayer,
          result.lungeDirection,
          result.lungeDistance,
        );
      }
      if (result.playerHealAmount > 0) {
        nextPlayer = {
          ...nextPlayer,
          health: Math.min(
            result.gameplay.stats.maxHealth,
            nextPlayer.health + result.playerHealAmount,
          ),
          maxHealth: result.gameplay.stats.maxHealth,
        };
      }
      stateRef.current = nextPlayer;
      if (result.events.includes("attack")) {
        const isHeavy =
          ratio >= 0.45 ||
          result.events.includes("dash-strike") ||
          result.events.includes("combo-finisher");
        onPlaySoundRef.current?.(THE_WANDERERS_AUDIO_IDS.dodge, {
          pitchJitter: isHeavy ? 0.06 : 0.14,
          volumeScale: isHeavy ? 0.72 : 0.5,
        });
      }
      playCombatEventSounds(result.events, onPlaySoundRef.current);
      return;
    }

    if (event.button === 2 && rangedChargeRef.current) {
      const ratio = getChargeRatio(rangedChargeRef.current);
      rangedChargeRef.current = null;
      const rangedRes = triggerRangedAttack(
        gameplayRef.current,
        stateRef.current.position,
        aimDir,
        { chargeRatio: ratio },
      );
      gameplayRef.current = rangedRes.gameplay;
      if (rangedRes.events.includes("ranged-attack")) {
        onPlaySoundRef.current?.(THE_WANDERERS_AUDIO_IDS.dodge, {
          pitchJitter: 0.1,
          volumeScale: 0.55 + ratio * 0.3,
        });
      }
    }
  };

  /**
   * Suppresses the browser context menu on the game canvas.
   * @param event - Context menu click on the world canvas
   */
  const handleContextMenu = (
    event: React.MouseEvent<HTMLCanvasElement>,
  ): void => {
    event.preventDefault();
  };

  /**
   * Tracks the hovered ground coordinate for a subtle targeting ripple.
   * @param event - Mouse movement over the canvas
   */
  const handlePointerMove = (
    event: React.MouseEvent<HTMLCanvasElement>,
  ): void => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    hoverPointRef.current = screenToWorld(
      event.clientX - rect.left,
      event.clientY - rect.top,
      cameraRef.current,
      rect.width,
      rect.height,
      world.bounds,
    );
  };

  return (
    <canvas
      aria-label="Open sketchbook world. Use WASD or Arrow keys to move, hold Shift to walk, Left-click, Right-click, Q, or E to use equipped abilities (Left-click defaults to Punch), and Space to dodge."
      className={styles.canvas}
      onContextMenu={handleContextMenu}
      onMouseDown={handleMouseDown}
      onMouseLeave={() => {
        hoverPointRef.current = null;
        meleeChargeRef.current = null;
        rangedChargeRef.current = null;
      }}
      onMouseMove={handlePointerMove}
      onMouseUp={handleMouseUp}
      ref={canvasRef}
    />
  );
}
