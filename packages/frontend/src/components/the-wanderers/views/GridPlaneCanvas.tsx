"use client";

import type { VisualSetDefinition } from "@resync-game-framework/api";
import type { MutableRefObject } from "react";
import { memo, useCallback, useEffect, useRef } from "react";
import {
  collectRelayablePartyCues,
  playCombatEventSounds,
  playEnemyAction,
  playLivePowerCastSounds,
  playMovementCastSound,
} from "../audio/combatSounds";
import {
  createCoopFootstepTracker,
  stepTeammateFootsteps,
} from "../audio/coopFootsteps";
import type { FootstepContext } from "../audio/useTheWanderersAudio";
import {
  THE_WANDERERS_AUDIO_IDS,
  type TheWanderersAudioId,
} from "../data/audio";
import { preloadEvolutionSkillArt } from "../data/evolutionSkillArt";
import { resolveMovementAbilityIconUrl } from "../data/movementVisualSet";
import type {
  AffinityPath,
  BoostAbilityId,
  ItemDefinition,
} from "../data/regionContent";
import {
  getFrostTerrainImages,
  getFrostWallPattern,
  getMossrootTerrainImages,
  getMossrootTerrainVersion,
  getPrescaledFrostArenaCanvas,
  getPrescaledMossrootArenaCanvas,
  getSanctumTerrainImages,
  getTowerTerrainImages,
  getTowerWallPattern,
} from "../data/terrainVisualSet";
import { resolveAbilityWeaponIconUrl } from "../data/weaponVisualSet";
import type { GroundHazard } from "../logic/abilities";
import { getTempBuffBonuses } from "../logic/abilities";
import {
  type ActionKeybindTuple,
  type ActionSlotOrder,
  DEFAULT_ACTION_KEYBINDS,
  DEFAULT_ACTION_SLOT_ORDER,
  findActionButtonByKeyCode,
  findActionButtonByMouseButton,
  resolveHotbarSlotByKeyCode,
  resolveHotbarSlotByMouseButton,
} from "../logic/actionBindings";
import { createAdaptiveResolution } from "../logic/adaptiveResolution";
import { computeAuraPlayerBonuses } from "../logic/auras";
import {
  type BackgroundTicker,
  startBackgroundTicker,
} from "../logic/backgroundTicker";
import type {
  ActiveBasaltCrown,
  BasaltCrownPillar,
} from "../logic/basaltCrown";
import {
  applyChargeToBeamSpec,
  type BeamSkillSpec,
  getBeamSpecFromRecipe,
} from "../logic/beamSkills";
import {
  type BossIntroCutsceneState,
  blendCutsceneCameraTarget,
  computeBossIntroCutsceneState,
  findActiveBossIntro,
} from "../logic/bossIntroCutscene";
import type { CompanionInstance } from "../logic/companions";
import { type LiveCoopVisuals, readCoopVisuals } from "../logic/coop/visuals";
import type { CoopPartyMember } from "../logic/coopMultiplayer";
import {
  buildDueHostWorldUpdate,
  buildLocalCoopPlayerState,
  type CoopWildsSession,
  drainQueuedCoopEvents,
  observeAndStepCoopTick,
  queueEnemyAction,
  queuePartySound,
  requeueCoopEvents,
} from "../logic/coopWildsRuntime";
import { usesMovementDirectionForCast } from "../logic/evolutionMovement";
import {
  aimEvolutionAbilityCharge,
  beginEvolutionAbilityCharge,
  cancelEvolutionAbilityCharge,
  getEvolutionAbilityChargeSpec,
  releaseEvolutionAbilityCharge,
} from "../logic/evolutionRuntime";
import { resolveEvolutionAbilityDescription } from "../logic/evolutionSkills";
import {
  DEFAULT_FOG_REVEAL_RADIUS,
  type FogOfWarState,
  getExploredPercent,
  revealFogAt,
} from "../logic/fogOfWar";
import {
  type AllocatedStats,
  BOSS_REVEAL_DURATION_SECONDS,
  castEquippedAbility,
  DEFAULT_PUNCH_ABILITY,
  type DiscoveryToast,
  type DyingEnemy,
  type EnemyInstance,
  type EvolutionTier,
  firePassiveTriggers,
  type GameplayState,
  getEffectiveMeleeSpec,
  getEffectiveRangedSpec,
  getEquippedAbilityInSlot,
  getEquippedMovementAbility,
  getVisibleBoss,
  HOTBAR_SLOT_INDICES,
  type HotbarSlotIndex,
  INK_NOVA_MANA_COST,
  isHotbarSlotUnlocked,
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
  ascendTowerStaircasePortal,
  autoOpenNearbyTowerRoomDoors,
  getWorldWithClosedRoomDoors,
} from "../logic/homeTown";
import {
  castEquippedMovementAbility,
  castLivePower,
  getEffectiveDodgeConfig,
  isPlayerActivelyEvading,
  liveCollision,
} from "../logic/livePower";
import {
  advanceMeleeCharge,
  beginMeleeCharge,
  getMeleeChargeRatio,
  type MeleeChargeState,
  resolveMeleeSpecFromRecipeNodes,
} from "../logic/meleeSkills";
import {
  hasReaimed,
  type MovementAimLock,
  resolveCursorMovementAim,
  resolveMovementAim,
} from "../logic/movementAim";
import {
  canPhaseThroughObstacles,
  type LeapState,
} from "../logic/movementMechanics";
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
import { ONLINE_HOTBAR_SLOTS } from "../logic/onlineProjection";
import type { OverworldScreen } from "../logic/overworld";
import type { PlayerMapId } from "../logic/playerMap";
import {
  releaseActiveBullRush,
  releaseActiveCyclone,
  releaseActiveLeap,
  releaseActiveRammingRoll,
} from "../logic/powerLab/integration/waveBRuntime";
import {
  advanceRangedCharge,
  beginRangedCharge,
  getChargeRatio,
  type RangedChargeState,
  resolveBoulderBarrierCollision,
} from "../logic/rangedProjectiles";
import {
  detectCollectedRelicReveals,
  type RelicRevealPayload,
} from "../logic/relicReveal";
import type { ActiveRuneCitadel } from "../logic/runeCitadel";
import {
  type ActiveFallenStar,
  findNearestFallenStar,
  starfallHopToLeapState,
} from "../logic/starfallStars";
import {
  collectEnemyStatusBadges,
  collectPlayerStatusBadges,
  formatStatusSignature,
  type StatusBadge,
} from "../logic/statusIndicators";
import { getRadialFloorPlanForX } from "../logic/towerRoomLayouts";
import {
  clampTutorialPosition,
  stepTutorialProgress,
  type TutorialState,
} from "../logic/tutorial";
import {
  applyAttackLunge,
  cancelDodgeIntoStrike,
  canTriggerDodge,
  DEFAULT_WANDERER_CONFIG,
  type GridBounds,
  type GridPoint,
  projectHoverPoint,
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
import { GEAR_INTERACT_RADIUS, nearbyGear } from "../logic/weaponGems/loot";
import { computeScaledCooldownSeconds } from "../logic/weaponGems/scaling";
import {
  collectNearestWorldLoot,
  summarizeBackpackHaul,
} from "../logic/wildsLoot";
import {
  BIOME_BOSS_CENTERS,
  FINALE_BOSS_CENTER,
  getRegionName,
  getSurfaceAt,
  getTowerFloorCameraBoundsForX,
  getTowerFloorCorridorBoundsForX,
  getTowerFloorForX,
  getWorldWallSegments,
  getZoneForPoint,
  getZoneTerrainTheme,
  isDividerGateUnlocked,
  isTowerStaircaseUnlocked,
  resolveWorldPosition,
  resolveWorldSegment,
  resolveWorldStep,
  TOWER_STAIRCASE_PORTALS,
  WILDS_DIVIDER_GATES,
  WILDS_WALL_THICKNESS,
  type WorldMapData,
  type WorldProp,
  type WorldZoneCell,
} from "../logic/worldMap";
import styles from "../TheWanderersExperience.module.scss";
import {
  buildFeatheredPathMask,
  drawFeatheredPathMask,
} from "./canvas/featheredPathRenderer";
import { heroBodyScale, heroSpriteSize } from "./canvas/heroSize";
import {
  drawBramblewickFence,
  drawHavenEastGateFence,
  drawOverworldWildsScenery,
} from "./canvas/overworldRenderer";
import { drawRadialFloorOverlay } from "./canvas/radialRoomsRenderer";
import {
  drawTeammateBody,
  drawTeammateGroundVisuals,
  drawTeammateOverheadVisuals,
  type TeammateDrawContext,
} from "./canvas/teammateVisualsRenderer";
import {
  drawWorldPondAndBridge,
  TerrainChunkCache,
} from "./canvas/terrainChunkCache";
import { getTowerAltitudeAtmosphere } from "./canvas/towerAtmosphere";
import {
  drawCaveGuide,
  drawTutorialWorldEffects,
} from "./canvas/tutorialRenderer";
import {
  drawActiveAuras,
  drawArchmageFirestormsGround,
  drawArchmageFirestormsOverhead,
  drawAttackEffects,
  drawBasaltCrownPillar,
  drawBasaltCrownsGround,
  drawBeamChargeTelegraph,
  drawBeastShiftForm,
  drawBoostPickup,
  drawBossArenaZones,
  drawCharacterEvolutionFlair,
  drawChargeIndicator,
  drawCombatShards,
  drawCompanion,
  drawDifficultyRings,
  drawDyingEnemy,
  drawEnemy,
  drawEnemyProjectiles,
  drawEvolutionAbilityCharge,
  drawEvolutionEchoes,
  drawEvolutionFirePhantoms,
  drawEvolutionGemPickup,
  drawFallenStar,
  drawFallenStarsGround,
  drawFlickerBurstIndicator,
  drawFloatingTexts,
  drawForageSpot,
  drawGemPickup,
  drawGroundHazards,
  drawItemPickup,
  drawLootPickup,
  drawMonolithLeapGroundOverlay,
  drawMonolithLeapSkyIndicator,
  drawNpc,
  drawObeliskForm,
  drawPerfectDodgeEmpowerRing,
  drawPhoenixSwoopForm,
  drawPlayerHurtVignette,
  drawPlayerProjectiles,
  drawPowerLabVisualCues,
  drawRuneCitadelPillar,
  drawRuneCitadelsGround,
  drawRuneCitadelWallEdge,
  drawSolarOverwhelmAura,
  drawStarfallHopOverlay,
  drawSwiftWindForeground,
  drawVisualSetSlot,
  drawWeaponPickup,
  drawWispWalkForm,
  drawWorldtreeCanopy,
  resolveVisualSlot,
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
  iconUrl?: string;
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
  backpackCapacity?: number;
  backpackHaulCount?: number;
  backpackHaulStacks?: number;
  backpackHaulValue?: number;
  barrierAmount?: number;
  barrierRemainingSeconds?: number;
  boss: BossHudSnapshot | null;
  bossIntro: BossIntroCutsceneState | null;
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
  evolutionFormId?: string | null;
  evolutionTier?: EvolutionTier;
  evolutionTier2FormId?: string | null;
  evolutionTier3FormId?: string | null;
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
  canDrawArea: (map: PlayerMapId, position: GridPoint) => boolean;
  /** Read current directional input when activating movement from the HUD. */
  hudMovementAimRef?: MutableRefObject<(() => GridPoint) | null>;
  online?: import("@/services/multiplayer/useWanderersRoom").UseWanderersRoomResult;
  cameraRef: MutableRefObject<WorldCamera>;
  characterImageSrc: string;
  config: WandererConfig;
  coopSessionRef?: MutableRefObject<CoopWildsSession | null>;
  /** Optional custom world props depth-sorted with static props and actors. */
  customProps?: readonly CustomWorldProp[];
  /** Optional custom background/foreground terrain layers drawn over the base map. */
  customTerrainLayers?: readonly CustomTerrainLayer[];
  fogRef: MutableRefObject<FogOfWarState>;
  gameplayRef: MutableRefObject<GameplayState>;
  hasLivingTeammatesRef?: MutableRefObject<boolean>;
  menuOpen: boolean;
  /** Custom 5-button keyboard/mouse bindings (default `LMB`, `RMB`, `Q`, `E`, `Space`). */
  actionKeybinds?: ActionKeybindTuple;
  /** 5-slot assignment mapping each physical button (`0..4`) to a hotbar slot (`0..3`) or `"movement"`. */
  actionSlotOrder?: ActionSlotOrder;
  onHudUpdate: (snapshot: WandererHudSnapshot) => void;
  /** Invoked when the player picks up a treasure, supply, or consumable with `[G]`. */
  onCollectLoot?: (preferredLootId?: string) => boolean;
  /** Invoked when the player triggers an NPC interaction from the world canvas. */
  onInspectEvolutionGem?: (id: string) => void;
  onInspectFind?: (id: string) => void;
  onNpcInteract?: () => void;
  /** Invoked when walking over a fresh world/guardian relic to trigger the pause & reveal modal. */
  onRelicCollected?: (reveals: RelicRevealPayload[]) => void;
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
  /** Optional live tutorial state ref for rune-gate clamping, progression, and visuals. */
  tutorialRef?: MutableRefObject<TutorialState | null>;
  /** Optional callback fired when tutorial stage/completion/prompt changes. */
  onOverworldDeath?: () => void;
  onTutorialUpdate?: (
    tutorial: TutorialState,
    completedNow: boolean,
    stageChanged: boolean,
  ) => void;
  /** When true in Haven Town, opens the east fence for the Wild Road exit portal. */
  overworldEastGateOpen?: boolean;
  /** Active standalone overworld screen (`"none"`, `"wilds"`, or `"bramblewick"`). */
  overworldScreen?: OverworldScreen;
  viewportSizeRef: MutableRefObject<{ height: number; width: number }>;
  /** Map the live refs belong to; briefly ahead of `mapId` until React re-renders. */
  getLiveMapId: () => PlayerMapId;
  /** Map that `world` describes. */
  mapId: PlayerMapId;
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
/** Hidden co-op simulation interval; two ticks span one 55 ms world update. */
const BACKGROUND_TICK_MS = 30;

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
 * Checks whether an equipped ability uses melee channeling (`melee-behavior:channeling`).
 * @param ability - Equipped hotbar ability definition
 * @returns `true` if holding the button should channel repeated melee ticks
 */
function isChannelingMeleeAbility(
  ability: ReturnType<typeof getEquippedAbilityInSlot>,
): boolean {
  return (
    ability?.powerRecipe?.delivery === "melee" &&
    ability.powerRecipe.nodes.some(
      (node) => node.featureId === "melee-behavior:channeling",
    )
  );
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
  centerX: number;
  centerY: number;
  dprCap: number;
  maxY: number;
  minX: number;
  ppu: number;
  refreshMarginX: number;
  refreshMarginY: number;
  targetPpu: number;
  terrainArtVersion: number;
}

type DynamicDrawable =
  | {
      crown: ActiveBasaltCrown;
      kind: "basalt-crown-pillar";
      pillar: BasaltCrownPillar;
      y: number;
    }
  | {
      kind: "fallen-star";
      star: ActiveFallenStar;
      y: number;
    }
  | {
      citadel: ActiveRuneCitadel;
      kind: "citadel-pillar";
      pillar: GridPoint;
      y: number;
    }
  | {
      citadel: ActiveRuneCitadel;
      edgeIndex: number;
      kind: "citadel-wall";
      y: number;
    }
  | {
      entity: CompanionInstance;
      kind: "companion";
      /** Set for a teammate's companion; defaults to the local player. */
      ownerPosition?: GridPoint;
      y: number;
    }
  | { entity: CustomWorldProp; kind: "custom-prop"; y: number }
  | { entity: DyingEnemy; kind: "dying"; y: number }
  | { entity: EnemyInstance; kind: "enemy"; y: number }
  | { entity: NpcInstance; kind: "npc"; y: number }
  | { kind: "player"; y: number }
  | { entity: CoopPartyMember; kind: "teammate"; y: number }
  | { entity: GroundHazard; kind: "worldtree"; y: number };

const MAX_TERRAIN_CACHE_PX = 2560;

/** Traces a closed polygon path onto `ctx` using `toPx`. */
function traceZonePolygon(
  ctx: CanvasRenderingContext2D,
  polygon: readonly GridPoint[],
  toPx: (pt: GridPoint) => GridPoint,
): void {
  ctx.beginPath();
  polygon.forEach((pt, idx) => {
    const sp = toPx(pt);
    if (idx === 0) ctx.moveTo(sp.x, sp.y);
    else ctx.lineTo(sp.x, sp.y);
  });
  ctx.closePath();
}

/**
 * Deterministic pseudo-random helper for baking stable per-zone terrain motifs
 * without mutating the shared map RNG.
 */
function seededUnit(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Paints a region's signature underlying ground texture (cracked magma veins,
 * faceted glacial ice, mossy root ribbons, or sunlit parchment cobbles) inside
 * its already-clipped cell polygon.
 */
function paintZoneTexture(
  ctx: CanvasRenderingContext2D,
  cell: WorldZoneCell,
  toPx: (pt: GridPoint) => GridPoint,
  ppu: number,
): void {
  const theme = getZoneTerrainTheme(cell.landmark.zoneStyle);
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const pt of cell.polygon) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }
  if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY) return;
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const padX = Math.min(2.2, spanX * 0.14);
  const padY = Math.min(2.2, spanY * 0.14);
  const samplePoint = (seedX: number, seedY: number): GridPoint => ({
    x: minX + padX + seededUnit(seedX) * Math.max(0.5, spanX - padX * 2),
    y: minY + padY + seededUnit(seedY) * Math.max(0.5, spanY - padY * 2),
  });

  if (theme.textureKind === "parchment") {
    const center = toPx(cell.landmark.point);
    const radiusUnits = Math.min(spanX, spanY) * 0.36;
    ctx.save();
    ctx.fillStyle = theme.highlightColor;
    ctx.beginPath();
    ctx.arc(center.x, center.y, radiusUnits * ppu, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = theme.detailColor;
    ctx.lineWidth = Math.max(1.5, ppu * 0.03);
    ctx.setLineDash([8, 10]);
    ctx.beginPath();
    ctx.arc(center.x, center.y, radiusUnits * 0.78 * ppu, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(176, 127, 56, 0.16)";
    for (let i = 0; i < 24; i += 1) {
      const a = seededUnit(i + 10) * Math.PI * 2;
      const pt = toPx(samplePoint(i + 50, i + 70));
      ctx.beginPath();
      ctx.ellipse(
        pt.x,
        pt.y,
        (0.18 + seededUnit(i + 90) * 0.22) * ppu,
        (0.12 + seededUnit(i + 130) * 0.14) * ppu,
        a,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (theme.textureKind === "volcanic") {
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (let i = 0; i < 20; i += 1) {
      const { x, y } = samplePoint(i + 201, i + 241);
      const len = 1.6 + seededUnit(i + 281) * 2.2;
      const dir = seededUnit(i + 321) * Math.PI * 2;
      const p0 = toPx({ x, y });
      const p1 = toPx({
        x: x + Math.cos(dir) * len * 0.52,
        y: y + Math.sin(dir) * len * 0.52,
      });
      const p2 = toPx({
        x: x + Math.cos(dir + 0.55) * len,
        y: y + Math.sin(dir + 0.55) * len,
      });

      ctx.strokeStyle = theme.detailColor;
      ctx.lineWidth = Math.max(4, ppu * 0.13);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      if (i % 2 === 0) {
        ctx.strokeStyle = theme.highlightColor;
        ctx.lineWidth = Math.max(1.8, ppu * 0.05);
        ctx.stroke();
      }
    }

    const lavaPools = [
      { rot: 0.35, rx: 2.3, ry: 1.25, x: 46, y: 11.2 },
      { rot: -0.4, rx: 1.9, ry: 1.0, x: 56, y: -11.4 },
      { rot: 0.15, rx: 2.5, ry: 1.35, x: 65, y: 11.4 },
      { rot: -0.25, rx: 1.5, ry: 0.85, x: 44, y: -11.2 },
    ];
    for (const pool of lavaPools) {
      const lp = toPx(pool);
      ctx.save();
      ctx.translate(lp.x, lp.y);
      ctx.rotate(-pool.rot);
      ctx.fillStyle = "rgba(74, 34, 24, 0.52)";
      ctx.beginPath();
      ctx.ellipse(
        0,
        0,
        (pool.rx + 0.42) * ppu,
        (pool.ry + 0.36) * ppu,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.fillStyle = "rgba(234, 88, 12, 0.72)";
      ctx.beginPath();
      ctx.ellipse(0, 0, pool.rx * ppu, pool.ry * ppu, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(253, 186, 116, 0.82)";
      ctx.beginPath();
      ctx.ellipse(
        -0.2 * ppu,
        -0.1 * ppu,
        pool.rx * 0.55 * ppu,
        pool.ry * 0.46 * ppu,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  if (theme.textureKind === "glacial") {
    ctx.save();
    for (let i = 0; i < 12; i += 1) {
      const dp = toPx(samplePoint(i + 401, i + 441));
      ctx.save();
      ctx.translate(dp.x, dp.y);
      ctx.rotate(-0.45 + seededUnit(i + 481) * 0.9);
      ctx.fillStyle = "rgba(244, 251, 255, 0.48)";
      ctx.beginPath();
      ctx.ellipse(
        0,
        0,
        (2.4 + seededUnit(i + 501) * 2.0) * ppu,
        (0.75 + seededUnit(i + 521) * 0.65) * ppu,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.restore();
    }

    ctx.strokeStyle = theme.detailColor;
    ctx.lineWidth = Math.max(1.8, ppu * 0.042);
    ctx.lineCap = "round";
    for (let i = 0; i < 16; i += 1) {
      const { x, y } = samplePoint(i + 561, i + 601);
      const len = 1.4 + seededUnit(i + 641) * 2.0;
      const dir = -0.35 + seededUnit(i + 681) * 0.7;
      const p0 = toPx({ x, y });
      const p1 = toPx({
        x: x + Math.cos(dir) * len * 0.5,
        y: y + Math.sin(dir) * len * 0.5,
      });
      const p2 = toPx({
        x: x + Math.cos(dir - 0.48) * len,
        y: y + Math.sin(dir - 0.48) * len,
      });
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }

    const snowflakes = [
      { r: 1.05, x: -7, y: 6.5 },
      { r: 0.9, x: 1, y: -11 },
      { r: 1.1, x: 12, y: -6.5 },
      { r: 0.85, x: 20, y: 10 },
      { r: 0.95, x: 24, y: -10.5 },
    ];
    ctx.strokeStyle = "rgba(29, 111, 158, 0.34)";
    ctx.lineWidth = Math.max(2, ppu * 0.048);
    for (const flake of snowflakes) {
      const fp = toPx(flake);
      const fr = flake.r * ppu;
      for (let k = 0; k < 3; k += 1) {
        const a = (k * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(fp.x - Math.cos(a) * fr, fp.y - Math.sin(a) * fr);
        ctx.lineTo(fp.x + Math.cos(a) * fr, fp.y + Math.sin(a) * fr);
        ctx.stroke();
      }
    }
    ctx.restore();
    return;
  }

  // Mossy Earth biome: ancient root ribbons & mossy flagstones
  ctx.save();
  ctx.strokeStyle = theme.detailColor;
  ctx.lineWidth = Math.max(2.6, ppu * 0.075);
  ctx.lineCap = "round";
  for (let i = 0; i < 14; i += 1) {
    const { x, y } = samplePoint(i + 721, i + 761);
    const p0 = toPx({ x: x - 1.5, y: y + 0.4 });
    const cp = toPx({
      x,
      y: y + (i % 2 === 0 ? -0.9 : 0.9),
    });
    const p1 = toPx({ x: x + 1.5, y: y - 0.3 });
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.quadraticCurveTo(cp.x, cp.y, p1.x, p1.y);
    ctx.stroke();
  }

  const earthRings = [
    { r: 1.8, x: -56, y: -10.5 },
    { r: 1.5, x: -45, y: 11.2 },
    { r: 1.65, x: -38, y: -11.4 },
    { r: 1.4, x: -29, y: 11.0 },
    { r: 1.4, x: -59, y: 10.6 },
  ];
  ctx.fillStyle = "rgba(196, 206, 174, 0.45)";
  ctx.strokeStyle = "rgba(63, 98, 42, 0.34)";
  ctx.lineWidth = Math.max(2, ppu * 0.045);
  for (const ring of earthRings) {
    const ep = toPx(ring);
    ctx.beginPath();
    ctx.ellipse(
      ep.x,
      ep.y,
      ring.r * ppu,
      ring.r * 0.72 * ppu,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Paints biome-appropriate micro-scatter (ash/ember flecks in Fire, icy crystal
 * glints in Frost, emerald grass tufts in Earth) instead of green grass everywhere.
 */
function paintBiomeScatter(
  ctx: CanvasRenderingContext2D,
  world: WorldMapData,
  toPx: (pt: GridPoint) => GridPoint,
  ppu: number,
  bounds?: { maxX: number; maxY: number; minX: number; minY: number },
): void {
  const hasZoneCells = Boolean(world.zoneCells && world.zoneCells.length > 0);
  ctx.save();
  ctx.lineCap = "round";
  for (const tuft of world.tufts) {
    if (
      bounds &&
      (tuft.x < bounds.minX ||
        tuft.x > bounds.maxX ||
        tuft.y < bounds.minY ||
        tuft.y > bounds.maxY)
    ) {
      continue;
    }
    const zone = hasZoneCells ? getZoneForPoint(tuft, world) : undefined;
    const theme = hasZoneCells
      ? getZoneTerrainTheme(zone?.zoneStyle)
      : getZoneTerrainTheme("earth");
    if (theme.scatterKind === "none") continue;
    if (
      (zone?.zoneStyle === "earth" &&
        getMossrootTerrainImages().groundTile !== null) ||
      getFrostTerrainImages().groundTile !== null ||
      (zone?.zoneStyle === "origin" &&
        getSanctumTerrainImages().groundTile !== null)
    ) {
      continue;
    }

    const sp = toPx(tuft);
    const sz = Math.max(2.2, tuft.scale * ppu * 0.085);

    if (theme.scatterKind === "ember-flecks") {
      // Charred ash pebble + occasional warm glowing ember spark
      ctx.fillStyle =
        Math.abs(Math.sin(tuft.x * 9 + tuft.y * 5)) > 0.72
          ? "rgba(249, 115, 22, 0.72)"
          : "rgba(82, 42, 32, 0.46)";
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y, sz * 1.15, sz * 0.7, tuft.x, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }

    if (theme.scatterKind === "snow-crystals") {
      // Sparkling diamond ice glint
      ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
      ctx.strokeStyle = "rgba(40, 122, 163, 0.34)";
      ctx.lineWidth = Math.max(1, ppu * 0.02);
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y - sz * 1.1);
      ctx.lineTo(sp.x + sz * 0.85, sp.y);
      ctx.lineTo(sp.x, sp.y + sz * 1.1);
      ctx.lineTo(sp.x - sz * 0.85, sp.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      continue;
    }

    // Earth biome hand-inked emerald grass tuft
    const h = Math.max(5, 6.5 * tuft.scale * (ppu / 52));
    ctx.strokeStyle = "rgba(54, 105, 49, 0.56)";
    ctx.lineWidth = Math.max(1.4, ppu * 0.032);
    ctx.beginPath();
    ctx.moveTo(sp.x - sz * 0.7, sp.y);
    ctx.lineTo(sp.x - sz * 1.25, sp.y - h);
    ctx.moveTo(sp.x, sp.y);
    ctx.lineTo(sp.x, sp.y - h * 1.18);
    ctx.moveTo(sp.x + sz * 0.7, sp.y);
    ctx.lineTo(sp.x + sz * 1.25, sp.y - h * 0.92);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Pre-renders a camera-windowed slice of the static sketchbook terrain at
 * native screen resolution (`1:1` crispness, capped to `MAX_TERRAIN_CACHE_PX`)
 * so even huge `160 × 144` worlds render razor-sharp without pixelation or
 * upscaling blur.
 */
function buildStaticTerrainCache(
  world: WorldMapData,
  ppu: number,
  centerX = 0,
  centerY = 0,
  viewWidth = 1440,
  viewHeight = 900,
  reusableCanvas?: HTMLCanvasElement,
  dprCap = 1.5,
): StaticTerrainCache | null {
  if (typeof document === "undefined") return null;
  const padUnits = 2;
  const worldMinX = world.bounds.minX - padUnits;
  const worldMaxX = world.bounds.maxX + padUnits;
  const worldMinY = world.bounds.minY - padUnits;
  const worldMaxY = world.bounds.maxY + padUnits;

  const worldSpanX = worldMaxX - worldMinX;
  const worldSpanY = worldMaxY - worldMinY;
  const marginUnits = 8;
  const desiredSpanX = Math.min(
    worldSpanX,
    viewWidth / Math.max(1, ppu) + marginUnits * 2,
  );
  const desiredSpanY = Math.min(
    worldSpanY,
    viewHeight / Math.max(1, ppu) + marginUnits * 2,
  );

  let minX = centerX - desiredSpanX * 0.5;
  let maxX = centerX + desiredSpanX * 0.5;
  let minY = centerY - desiredSpanY * 0.5;
  let maxY = centerY + desiredSpanY * 0.5;

  if (minX < worldMinX) {
    maxX = Math.min(worldMaxX, maxX + (worldMinX - minX));
    minX = worldMinX;
  }
  if (maxX > worldMaxX) {
    minX = Math.max(worldMinX, minX - (maxX - worldMaxX));
    maxX = worldMaxX;
  }
  if (minY < worldMinY) {
    maxY = Math.min(worldMaxY, maxY + (worldMinY - minY));
    minY = worldMinY;
  }
  if (maxY > worldMaxY) {
    minY = Math.max(worldMinY, minY - (maxY - worldMaxY));
    maxY = worldMaxY;
  }

  const windowSpanX = Math.max(1, maxX - minX);
  const windowSpanY = Math.max(1, maxY - minY);
  const dprBoost = Math.min(window.devicePixelRatio || 1, dprCap, 1.5);
  const maxDimUnits = Math.max(windowSpanX, windowSpanY);
  const cachePpu = Math.min(ppu * dprBoost, MAX_TERRAIN_CACHE_PX / maxDimUnits);
  const canvasW = Math.max(1, Math.ceil(windowSpanX * cachePpu));
  const canvasH = Math.max(1, Math.ceil(windowSpanY * cachePpu));

  const offscreen = reusableCanvas ?? document.createElement("canvas");
  if (offscreen.width !== canvasW) offscreen.width = canvasW;
  if (offscreen.height !== canvasH) offscreen.height = canvasH;
  const ctx = offscreen.getContext("2d", { alpha: false });
  if (!ctx) return null;

  const toPx = (pt: GridPoint): GridPoint => ({
    x: (pt.x - minX) * cachePpu,
    y: (maxY - pt.y) * cachePpu,
  });

  // Warm parchment meadow base
  ctx.fillStyle = "#efe9d6";
  ctx.fillRect(0, 0, canvasW, canvasH);

  const frostArt = getFrostTerrainImages();
  const mossrootArt = getMossrootTerrainImages();
  const sanctumArt = getSanctumTerrainImages();
  const buildWorldLockedPattern = (
    img: HTMLImageElement,
    tileWorldUnits: number,
  ): CanvasPattern | null => {
    const pattern = ctx.createPattern(img, "repeat");
    if (!pattern) return null;
    const scale = (tileWorldUnits * cachePpu) / Math.max(1, img.width);
    const originX = -minX * cachePpu;
    const originY = maxY * cachePpu;
    pattern.setTransform(
      new DOMMatrix().translate(originX, originY).scale(scale, scale),
    );
    return pattern;
  };

  const hasZoneCells = Boolean(world.zoneCells && world.zoneCells.length > 0);
  if (hasZoneCells && world.zoneCells) {
    const visibleCells = world.zoneCells.filter((cell) => {
      const cellMinX = cell.landmark.minX ?? worldMinX;
      const cellMaxX = cell.landmark.maxX ?? worldMaxX;
      return cellMaxX >= minX - 2 && cellMinX <= maxX + 2;
    });
    const earthGroundPattern = mossrootArt.groundTile
      ? buildWorldLockedPattern(mossrootArt.groundTile, 5.4)
      : null;
    const earthDirtPattern = mossrootArt.dirtPathTile
      ? buildWorldLockedPattern(mossrootArt.dirtPathTile, 4.4)
      : null;
    const frostGroundPattern = frostArt.groundTile
      ? buildWorldLockedPattern(frostArt.groundTile, 5.4)
      : null;
    const frostIcePathPattern = frostArt.icePathTile
      ? buildWorldLockedPattern(frostArt.icePathTile, 4.4)
      : null;
    const sanctumGroundPattern = sanctumArt.groundTile
      ? buildWorldLockedPattern(sanctumArt.groundTile, 5.2)
      : null;
    const sanctumPathPattern = sanctumArt.pathTile
      ? buildWorldLockedPattern(sanctumArt.pathTile, 3.6)
      : null;

    // 1. Paint exact, non-overlapping zone fills, inner edge shading, and signature textures
    for (const cell of visibleCells) {
      if (cell.polygon.length < 3) continue;
      const theme = getZoneTerrainTheme(cell.landmark.zoneStyle);
      const isEarth = cell.landmark.zoneStyle === "earth";
      const isFrost = cell.landmark.zoneStyle === "frost";
      const isSanctum = cell.landmark.zoneStyle === "origin";
      let customGroundPattern: CanvasPattern | null = null;
      if (isEarth) customGroundPattern = earthGroundPattern;
      else if (isFrost) customGroundPattern = frostGroundPattern;
      else if (isSanctum) customGroundPattern = sanctumGroundPattern;
      ctx.save();
      traceZonePolygon(ctx, cell.polygon, toPx);
      ctx.fillStyle =
        customGroundPattern ?? cell.landmark.fillColor ?? theme.baseFill;
      ctx.fill();

      // Clip all washes, patches, and ground textures strictly to this region
      ctx.clip();
      ctx.save();
      ctx.globalAlpha = customGroundPattern ? 0.16 : 0.55;
      for (const patch of world.meadowPatches) {
        const patchR = Math.max(patch.radiusX, patch.radiusY);
        if (
          patch.x + patchR < minX ||
          patch.x - patchR > maxX ||
          patch.y + patchR < minY ||
          patch.y - patchR > maxY
        ) {
          continue;
        }
        const p = toPx(patch);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(-patch.rotation);
        ctx.fillStyle = patch.color;
        ctx.beginPath();
        ctx.ellipse(
          0,
          0,
          patch.radiusX * cachePpu,
          patch.radiusY * cachePpu,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      if (
        (isEarth && earthGroundPattern) ||
        (isFrost && frostGroundPattern) ||
        (isSanctum && sanctumGroundPattern)
      ) {
        // Scatter hand-drawn floor decals deterministically across Mossroot, Frostspire & Sanctum floors
        let biomeDecals = sanctumArt.scatterDecals;
        if (isEarth) biomeDecals = mossrootArt.scatterDecals;
        else if (isFrost) biomeDecals = frostArt.scatterDecals;
        const readyDecals = biomeDecals.filter(
          (img): img is HTMLImageElement => img !== null,
        );
        if (readyDecals.length > 0) {
          const step = isSanctum ? 3.1 : 2.8;
          const xStart = Math.floor(
            Math.max(minX, cell.landmark.minX ?? minX) / step,
          );
          const xEnd = Math.ceil(
            Math.min(maxX, cell.landmark.maxX ?? maxX) / step,
          );
          const yStart = Math.floor(minY / step);
          const yEnd = Math.ceil(maxY / step);
          for (let gx = xStart; gx <= xEnd; gx += 1) {
            for (let gy = yStart; gy <= yEnd; gy += 1) {
              const h1 = seededUnit(gx * 73856093 + gy * 19349663);
              if (h1 > (isSanctum ? 0.3 : 0.34)) continue;
              const jx = (seededUnit(gx * 131 + gy * 977) - 0.5) * step * 0.72;
              const jy = (seededUnit(gx * 313 + gy * 457) - 0.5) * step * 0.72;
              const wx = gx * step + jx;
              const wy = gy * step + jy;
              // Keep the Mossroot Golem and Frostbound Monolith arena floors clear so combat telegraphs pop.
              if (
                (isEarth &&
                  Math.hypot(
                    wx - BIOME_BOSS_CENTERS.earth.x,
                    wy - BIOME_BOSS_CENTERS.earth.y,
                  ) < 9.9) ||
                (isFrost &&
                  Math.hypot(
                    wx - BIOME_BOSS_CENTERS.frost.x,
                    wy - BIOME_BOSS_CENTERS.frost.y,
                  ) < 9.9)
              ) {
                continue;
              }
              const decalIdx = Math.floor(
                seededUnit(gx * 19 + gy * 83) * readyDecals.length,
              );
              const decal = readyDecals[decalIdx % readyDecals.length];
              if (!decal) continue;
              const sizeUnits = 0.62 + seededUnit(gx * 211 + gy * 389) * 0.42;
              const aspect = decal.height / Math.max(1, decal.width);
              const drawW = sizeUnits * cachePpu;
              const drawH = drawW * aspect;
              const dp = toPx({ x: wx, y: wy });
              const flip = seededUnit(gx * 571 + gy * 29) > 0.5 ? -1 : 1;
              ctx.save();
              ctx.translate(dp.x, dp.y);
              ctx.scale(flip, 1);
              ctx.globalAlpha = 0.88;
              ctx.drawImage(decal, -drawW * 0.5, -drawH * 0.82, drawW, drawH);
              ctx.restore();
            }
          }
        }
      } else {
        paintZoneTexture(ctx, cell, toPx, cachePpu);
      }

      // Rich themed inner-edge shading framing the transition into the biome
      traceZonePolygon(ctx, cell.polygon, toPx);
      ctx.strokeStyle = theme.borderGlowColor;
      ctx.globalAlpha = 0.24;
      ctx.lineWidth = Math.max(26, cachePpu * 0.72);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Trails re-tinted inside each region so the road surface fades smoothly into the terrain
    const sharedPathMask = buildFeatheredPathMask(
      world.paths,
      canvasW,
      canvasH,
      cachePpu,
      toPx,
    );
    if (sharedPathMask) {
      for (const cell of visibleCells) {
        if (cell.polygon.length < 3) continue;
        const theme = getZoneTerrainTheme(cell.landmark.zoneStyle);
        let customPathPattern: CanvasPattern | null = null;
        if (cell.landmark.zoneStyle === "earth") {
          customPathPattern = earthDirtPattern;
        } else if (cell.landmark.zoneStyle === "frost") {
          customPathPattern = frostIcePathPattern;
        } else if (cell.landmark.zoneStyle === "origin") {
          customPathPattern = sanctumPathPattern;
        }
        ctx.save();
        traceZonePolygon(ctx, cell.polygon, toPx);
        ctx.clip();
        drawFeatheredPathMask(ctx, sharedPathMask, {
          fillStyle: customPathPattern ?? theme.trailColor,
          opacity: customPathPattern ? 0.88 : 0.92,
        });
        ctx.restore();
      }
    }

    // 3. Unmistakable cartographic borders separating every region
    for (const cell of visibleCells) {
      if (cell.polygon.length < 3) continue;
      const theme = getZoneTerrainTheme(cell.landmark.zoneStyle);
      ctx.save();
      traceZonePolygon(ctx, cell.polygon, toPx);

      // Broad biome-colored seam band
      ctx.strokeStyle = cell.landmark.borderColor ?? theme.borderColor;
      ctx.globalAlpha = 0.62;
      ctx.lineWidth = Math.max(8, cachePpu * 0.19);
      ctx.stroke();

      // Crisp cream highlight centerline for high-contrast atlas separation
      ctx.globalAlpha = 0.72;
      ctx.strokeStyle = "#fffaf0";
      ctx.lineWidth = Math.max(2.6, cachePpu * 0.065);
      ctx.setLineDash([14, 10]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Sharp dark ink line hugging the seam
      ctx.globalAlpha = 0.78;
      ctx.strokeStyle = "#263349";
      ctx.lineWidth = Math.max(2.2, cachePpu * 0.05);
      ctx.stroke();
      ctx.restore();
    }
  } else {
    // Soft watercolor biome patches (used for Haven Town)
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
        patch.radiusX * cachePpu,
        patch.radiusY * cachePpu,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.restore();
    }

    // Hand-drawn dirt trails for non-zoned maps (Haven Town)
    const fallbackPathMask = buildFeatheredPathMask(
      world.paths,
      canvasW,
      canvasH,
      cachePpu,
      toPx,
    );
    if (fallbackPathMask) {
      drawFeatheredPathMask(ctx, fallbackPathMask, {
        fillStyle: "#e3d6b8",
        opacity: 0.92,
      });
    }
  }

  // Varied room exterior shading & carved biome boss sanctums
  if (world.corridorBounds) {
    const corr = world.corridorBounds;
    ctx.save();
    ctx.fillStyle = "rgba(42, 36, 28, 0.2)";
    ctx.beginPath();
    ctx.rect(0, 0, canvasW, canvasH);
    if (world.rooms && world.rooms.length > 0) {
      const seenRadialFloors = new Set<number>();
      for (const room of world.rooms) {
        const radialPlan = getRadialFloorPlanForX(
          (room.minX + room.maxX) * 0.5,
        );
        if (radialPlan) {
          if (seenRadialFloors.has(radialPlan.floorNumber)) continue;
          seenRadialFloors.add(radialPlan.floorNumber);
          const rtl = toPx({
            x: radialPlan.bounds.minX,
            y: radialPlan.bounds.maxY,
          });
          const rbr = toPx({
            x: radialPlan.bounds.maxX,
            y: radialPlan.bounds.minY,
          });
          ctx.rect(rtl.x, rtl.y, rbr.x - rtl.x, rbr.y - rtl.y);
          continue;
        }
        const rtl = toPx({ x: room.minX, y: room.maxY });
        const rbr = toPx({ x: room.maxX, y: room.minY });
        ctx.rect(rtl.x, rtl.y, rbr.x - rtl.x, rbr.y - rtl.y);
      }
    } else {
      const tl = toPx({ x: corr.minX, y: corr.maxY });
      const br = toPx({ x: corr.maxX, y: corr.minY });
      ctx.rect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
    }
    ctx.fill("evenodd");
    ctx.restore();

    const sanctums: Array<{
      center: GridPoint;
      fill: string;
      ring: string;
    }> = [
      {
        center: BIOME_BOSS_CENTERS.earth,
        fill: "#c5cfa9",
        ring: "#366931",
      },
      {
        center: BIOME_BOSS_CENTERS.frost,
        fill: "#d9effa",
        ring: "#1d6f9e",
      },
      {
        center: BIOME_BOSS_CENTERS.fire,
        fill: "#cfa088",
        ring: "#a83618",
      },
      {
        center: FINALE_BOSS_CENTER,
        fill: "#ddd0f8",
        ring: "#7c3aed",
      },
    ];
    for (const sanctum of sanctums) {
      if (
        (sanctum.center === BIOME_BOSS_CENTERS.earth &&
          mossrootArt.bossArenaFloor) ||
        (sanctum.center === BIOME_BOSS_CENTERS.frost && frostArt.bossArenaFloor)
      ) {
        // Rendered directly at full native resolution inside `drawTerrain` so it stays razor-sharp.
        continue;
      }
      const sp = toPx(sanctum.center);
      const sr = 9.5 * cachePpu;
      ctx.save();
      ctx.fillStyle = sanctum.fill;
      ctx.strokeStyle = sanctum.ring;
      ctx.lineWidth = Math.max(3, cachePpu * 0.08);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.globalAlpha = 0.4;
      ctx.lineWidth = Math.max(1.5, cachePpu * 0.04);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sr * 0.72, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Painted stone plaza medallion for Exit, Rest Landing, and Floor Entry Sanctum rooms
    // (Treasure & Fountain rooms already render hand-drawn props directly on the terrain).
    for (const room of world.rooms ?? []) {
      if (
        (room.kind !== "exit" && room.kind !== "rest") ||
        !sanctumArt.plazaMedallion
      ) {
        continue;
      }
      const cx = (room.minX + room.maxX) * 0.5;
      const sp = toPx({ x: cx, y: 0 });
      const size = 4.8 * 2.05 * cachePpu;
      ctx.drawImage(
        sanctumArt.plazaMedallion,
        sp.x - size / 2,
        sp.y - size / 2,
        size,
        size,
      );
    }
    if (sanctumArt.plazaMedallion) {
      const entrySanctumCenters = [
        { x: -192, y: 0 },
        { x: -54, y: 0 },
        { x: 94, y: 0 },
      ];
      const entrySize = 4.2 * 2.05 * cachePpu;
      for (const center of entrySanctumCenters) {
        const sp = toPx(center);
        ctx.drawImage(
          sanctumArt.plazaMedallion,
          sp.x - entrySize / 2,
          sp.y - entrySize / 2,
          entrySize,
          entrySize,
        );
      }
    }
  } else {
    // Haven Town (home zone without zoneCells): paint full hand-drawn Sanctum meadow,
    // cobblestone avenues, scatter decals, and subtle warm perimeter border.
    const townGroundPattern = sanctumArt.groundTile
      ? buildWorldLockedPattern(sanctumArt.groundTile, 5.2)
      : null;
    const townPathPattern = sanctumArt.pathTile
      ? buildWorldLockedPattern(sanctumArt.pathTile, 3.6)
      : null;

    if (townGroundPattern) {
      ctx.save();
      ctx.fillStyle = townGroundPattern;
      ctx.fillRect(0, 0, canvasW, canvasH);
      ctx.restore();
    }

    const readyDecals = sanctumArt.scatterDecals.filter(
      (img): img is HTMLImageElement => img !== null,
    );
    if (townGroundPattern && readyDecals.length > 0) {
      const step = 3.2;
      const xStart = Math.floor(minX / step);
      const xEnd = Math.ceil(maxX / step);
      const yStart = Math.floor(minY / step);
      const yEnd = Math.ceil(maxY / step);
      for (let gx = xStart; gx <= xEnd; gx += 1) {
        for (let gy = yStart; gy <= yEnd; gy += 1) {
          const h1 = seededUnit(gx * 73856093 + gy * 19349663);
          if (h1 > 0.34) continue;
          const jx = (seededUnit(gx * 131 + gy * 977) - 0.5) * step * 0.72;
          const jy = (seededUnit(gx * 313 + gy * 457) - 0.5) * step * 0.72;
          const wx = gx * step + jx;
          const wy = gy * step + jy;
          // Keep central square plaza and Stillwater Pond clear
          if (Math.hypot(wx, wy) < 3.4) continue;
          if (
            Math.hypot(wx - world.pond.center.x, wy - world.pond.center.y) <
            world.pond.radiusX + 1.0
          ) {
            continue;
          }
          const decal =
            readyDecals[
              Math.floor(seededUnit(gx * 19 + gy * 83) * readyDecals.length) %
                readyDecals.length
            ];
          if (!decal) continue;
          const sizePx =
            (0.62 + seededUnit(gx * 211 + gy * 389) * 0.38) * cachePpu;
          const aspect = decal.naturalHeight / Math.max(1, decal.naturalWidth);
          const p = toPx({ x: wx, y: wy });
          ctx.drawImage(
            decal,
            p.x - sizePx * 0.5,
            p.y - sizePx * aspect * 0.5,
            sizePx,
            sizePx * aspect,
          );
        }
      }
    }

    // Haven Town cobblestone footpaths fading smoothly into the surrounding meadow
    const townPathMask = buildFeatheredPathMask(
      world.paths,
      canvasW,
      canvasH,
      cachePpu,
      toPx,
    );
    if (townPathMask) {
      drawFeatheredPathMask(ctx, townPathMask, {
        fillStyle: townPathPattern ?? "#e6d8ba",
        opacity: townPathPattern ? 0.88 : 0.92,
      });
    }
  }

  // Sanctum / Origin Clearing stone compass plaza
  const plazaCenter = world.corridorBounds ? { x: -170, y: 0 } : { x: 0, y: 0 };
  const origin = toPx(plazaCenter);
  if (sanctumArt.plazaMedallion) {
    const plazaW = 6.2 * cachePpu;
    const plazaH = 5.4 * cachePpu;
    ctx.drawImage(
      sanctumArt.plazaMedallion,
      origin.x - plazaW / 2,
      origin.y - plazaH / 2,
      plazaW,
      plazaH,
    );
  } else {
    ctx.save();
    ctx.fillStyle = "#e8e0cc";
    ctx.strokeStyle = "rgba(104, 86, 56, 0.42)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(
      origin.x,
      origin.y,
      2.9 * cachePpu,
      2.3 * cachePpu,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "rgba(104, 86, 56, 0.28)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(
      origin.x,
      origin.y,
      1.95 * cachePpu,
      1.55 * cachePpu,
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
    ctx.restore();
  }

  // Glacial Mirror Lake (or Haven Town Stillwater Pond) shoreline, water & wooden footbridge
  drawWorldPondAndBridge(ctx, world, toPx, cachePpu, sanctumArt);

  // Biome-matched micro-scatter (ash/ember flecks, ice diamonds, or grass tufts)
  paintBiomeScatter(ctx, world, toPx, cachePpu, {
    maxX: maxX + 1,
    maxY: maxY + 1,
    minX: minX - 1,
    minY: minY - 1,
  });

  return {
    canvas: offscreen,
    centerX: (minX + maxX) * 0.5,
    centerY: (minY + maxY) * 0.5,
    dprCap,
    maxY,
    minX,
    ppu: cachePpu,
    refreshMarginX: Math.max(6, marginUnits * 0.7),
    refreshMarginY: Math.max(6, marginUnits * 0.7),
    targetPpu: ppu,
    terrainArtVersion: getMossrootTerrainVersion(),
  };
}

/**
 * Helper to draw a straight dressed-stone wall segment between two world coordinates
 * with dark-ink border, bevelled cap highlight, and masonry joints.
 */
/**
 * Renders one pass (`"shadow"`, `"outline"`, or `"fill"`) of a wall segment so
 * `drawBiomeWallsAndArches` can merge all wall shadows and outer borders into
 * one continuous structure with zero internal seam lines across corners or T-junctions.
 */
function drawStoneWallSegmentPass(
  ctx: CanvasRenderingContext2D,
  from: GridPoint,
  to: GridPoint,
  wallThickPx: number,
  camera: WorldCamera,
  width: number,
  height: number,
  pass: "fill" | "outline" | "shadow",
): void {
  const len = Math.hypot(to.x - from.x, to.y - from.y);
  if (len < 0.1) return;
  const startPt = worldToScreen(from, camera, width, height);
  const endPt = worldToScreen(to, camera, width, height);
  const midX = (from.x + to.x) * 0.5;
  const isSanctumWall = midX <= -224 || midX >= 264;
  const isMossroot = !isSanctumWall && midX >= -226 && midX <= -74;
  const isFrostWall = !isSanctumWall && !isMossroot && midX > -74 && midX <= 74;
  const hasCustomArt = isSanctumWall || isMossroot || isFrostWall;

  // Use one unified thickness across horizontal & vertical segments so corners meet flush.
  const thickness = hasCustomArt
    ? Math.max(wallThickPx * 1.34, 52)
    : wallThickPx;
  const margin = thickness + 80;
  if (
    Math.max(startPt.x, endPt.x) < -margin ||
    Math.min(startPt.x, endPt.x) > width + margin ||
    Math.max(startPt.y, endPt.y) < -margin ||
    Math.min(startPt.y, endPt.y) > height + margin
  ) {
    return;
  }

  ctx.save();
  ctx.lineCap = "square";
  ctx.lineJoin = "miter";

  if (pass === "shadow") {
    ctx.strokeStyle = "rgba(38, 44, 34, 0.09)";
    ctx.lineWidth = thickness + 22;
    ctx.beginPath();
    ctx.moveTo(startPt.x + 4, startPt.y + 8);
    ctx.lineTo(endPt.x + 4, endPt.y + 8);
    ctx.stroke();

    ctx.strokeStyle = "rgba(38, 44, 34, 0.14)";
    ctx.lineWidth = thickness + 10;
    ctx.beginPath();
    ctx.moveTo(startPt.x + 3, startPt.y + 6);
    ctx.lineTo(endPt.x + 3, endPt.y + 6);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (pass === "outline") {
    // Soft mossy outer smudge + gentler charcoal edge so walls blend into the terrain
    ctx.strokeStyle = "rgba(74, 82, 62, 0.22)";
    ctx.lineWidth = thickness + 10;
    ctx.beginPath();
    ctx.moveTo(startPt.x, startPt.y);
    ctx.lineTo(endPt.x, endPt.y);
    ctx.stroke();

    ctx.strokeStyle = "rgba(44, 52, 46, 0.56)";
    ctx.lineWidth = thickness + 4;
    ctx.beginPath();
    ctx.moveTo(startPt.x, startPt.y);
    ctx.lineTo(endPt.x, endPt.y);
    ctx.stroke();
    ctx.restore();
    return;
  }

  let wallEntry: { image: HTMLImageElement; pattern: CanvasPattern } | null =
    null;
  if (isFrostWall) {
    const isHorizontal = Math.abs(to.x - from.x) >= Math.abs(to.y - from.y);
    wallEntry = getFrostWallPattern(ctx, isHorizontal);
  }
  if (!wallEntry && (isSanctumWall || isMossroot || isFrostWall)) {
    wallEntry = getTowerWallPattern(ctx);
  }
  if (wallEntry) {
    const { image: wallStrip, pattern } = wallEntry;
    const ppu = camera.pixelsPerUnit * camera.zoom;
    const origin = worldToScreen({ x: 0, y: 0 }, camera, width, height);
    // Single world-locked isotropic scale across ALL horizontal, vertical, and corner segments
    // so masonry stones wrap around every 90° Tower corner seamlessly with zero moss inside!
    const tileWorldUnits = 4.6;
    const isoScale = (ppu * tileWorldUnits) / Math.max(1, wallStrip.width);
    pattern.setTransform({
      a: isoScale,
      b: 0,
      c: 0,
      d: isoScale,
      e: origin.x,
      f: origin.y,
    });

    ctx.strokeStyle = pattern;
    ctx.lineWidth = thickness;
    ctx.beginPath();
    ctx.moveTo(startPt.x, startPt.y);
    ctx.lineTo(endPt.x, endPt.y);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Fallback stone wall fill (outline already painted in Pass 2)
  ctx.strokeStyle = "#aba294";
  ctx.lineWidth = thickness;
  ctx.beginPath();
  ctx.moveTo(startPt.x, startPt.y);
  ctx.lineTo(endPt.x, endPt.y);
  ctx.stroke();

  ctx.strokeStyle = "#d9d2c4";
  ctx.lineWidth = Math.max(2, thickness * 0.42);
  ctx.beginPath();
  ctx.moveTo(startPt.x, startPt.y - 2);
  ctx.lineTo(endPt.x, endPt.y - 2);
  ctx.stroke();

  ctx.strokeStyle = "rgba(30, 41, 59, 0.42)";
  ctx.lineWidth = 2;
  const nx = -(to.y - from.y) / len;
  const ny = (to.x - from.x) / len;
  const halfW = wallThickPx * 0.5;
  for (let dist = 2.4; dist < len - 1; dist += 2.8) {
    const t = dist / len;
    const joint = worldToScreen(
      { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t },
      camera,
      width,
      height,
    );
    if (
      joint.x < -80 ||
      joint.x > width + 80 ||
      joint.y < -80 ||
      joint.y > height + 80
    ) {
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(joint.x + nx * halfW, joint.y - ny * halfW);
    ctx.lineTo(joint.x - nx * halfW, joint.y + ny * halfW);
    ctx.stroke();
  }
}

/**
 * Helper to draw a rounded stone archway gate pillar with a glowing crest gem.
 */
function drawGatePillar(
  ctx: CanvasRenderingContext2D,
  screenPt: { x: number; y: number },
  pillarR: number,
  wallColor: string,
  accentColor: string,
  width: number,
  height: number,
  handDrawnSprite?: HTMLImageElement | null,
): void {
  if (
    screenPt.x < -140 ||
    screenPt.x > width + 140 ||
    screenPt.y < -180 ||
    screenPt.y > height + 140
  ) {
    return;
  }

  if (handDrawnSprite) {
    const drawW = pillarR * 3.1;
    const drawH =
      drawW * (handDrawnSprite.height / Math.max(1, handDrawnSprite.width));
    ctx.fillStyle = "rgba(15, 23, 42, 0.24)";
    ctx.beginPath();
    ctx.ellipse(
      screenPt.x,
      screenPt.y + 8,
      drawW * 0.42,
      pillarR * 0.62,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.drawImage(
      handDrawnSprite,
      screenPt.x - drawW * 0.5,
      screenPt.y - drawH * 0.78,
      drawW,
      drawH,
    );
    return;
  }

  ctx.fillStyle = "rgba(15, 23, 42, 0.3)";
  ctx.beginPath();
  ctx.ellipse(
    screenPt.x,
    screenPt.y + 6,
    pillarR * 1.05,
    pillarR * 0.72,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  ctx.fillStyle = wallColor;
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.arc(screenPt.x, screenPt.y - 4, pillarR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#efe9d8";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(screenPt.x, screenPt.y - 10, pillarR * 0.82, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = accentColor;
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(screenPt.x, screenPt.y - 10 - pillarR * 0.44);
  ctx.lineTo(screenPt.x + pillarR * 0.34, screenPt.y - 10);
  ctx.lineTo(screenPt.x, screenPt.y - 10 + pillarR * 0.44);
  ctx.lineTo(screenPt.x - pillarR * 0.34, screenPt.y - 10);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

/**
 * Draws one fluffy layered storybook cloud silhouette drifting gently in the
 * sky outside the lower Tower floors.
 */
function drawSkyCloud(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  fillColor: string,
  shadowColor: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Soft shaded underside
  ctx.fillStyle = shadowColor;
  ctx.beginPath();
  ctx.ellipse(0, 10, 56, 18, 0, 0, Math.PI * 2);
  ctx.fill();

  // Bright layered cloud puffs
  ctx.fillStyle = fillColor;
  ctx.beginPath();
  ctx.ellipse(-28, 3, 28, 17, 0, 0, Math.PI * 2);
  ctx.ellipse(2, -9, 34, 24, 0, 0, Math.PI * 2);
  ctx.ellipse(30, 4, 26, 16, 0, 0, Math.PI * 2);
  ctx.ellipse(0, 6, 48, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Masks everything outside the active Tower Floor's room footprints with an
 * altitude-graded sky-to-space backdrop so players feel how high they climb
 * from Floor 0 (bright cloudy daytime sky) up to Floor 5 (deep astral space).
 */
function drawTowerExteriorVoid(
  ctx: CanvasRenderingContext2D,
  world: WorldMapData,
  activeFloor: GridBounds,
  camera: WorldCamera,
  width: number,
  height: number,
  timeSeconds: number,
  floorNumber: number,
): void {
  const radialPlan = getRadialFloorPlanForX(
    (activeFloor.minX + activeFloor.maxX) * 0.5,
  );
  const floorRooms = radialPlan
    ? []
    : (world.rooms ?? []).filter(
        (r) =>
          r.maxX > activeFloor.minX + 0.01 && r.minX < activeFloor.maxX - 0.01,
      );
  if (floorRooms.length === 0) {
    const tl = worldToScreen(
      { x: activeFloor.minX, y: activeFloor.maxY },
      camera,
      width,
      height,
    );
    const br = worldToScreen(
      { x: activeFloor.maxX, y: activeFloor.minY },
      camera,
      width,
      height,
    );
    // Skip full-screen sky gradients, clouds, and stars when the floor covers the viewport.
    if (tl.x <= 0 && tl.y <= 0 && br.x >= width && br.y >= height) {
      return;
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(-80, -80, width + 160, height + 160);
    ctx.rect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
  } else {
    ctx.save();
    ctx.beginPath();
    ctx.rect(-80, -80, width + 160, height + 160);
    for (const room of floorRooms) {
      const tl = worldToScreen(
        { x: room.minX, y: room.maxY },
        camera,
        width,
        height,
      );
      const br = worldToScreen(
        { x: room.maxX, y: room.minY },
        camera,
        width,
        height,
      );
      ctx.rect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
    }
  }
  ctx.clip("evenodd");

  const atmosphere = getTowerAltitudeAtmosphere(floorNumber);
  const skyGrad = ctx.createLinearGradient(0, -40, 0, height + 40);
  skyGrad.addColorStop(0, atmosphere.zenithColor);
  skyGrad.addColorStop(0.55, atmosphere.midColor);
  skyGrad.addColorStop(1, atmosphere.horizonColor);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(-80, -80, width + 160, height + 160);

  // Subtle cosmic nebula washes on upper stratosphere & outer-space floors
  if (atmosphere.nebulaColor) {
    const nebulaA = ctx.createRadialGradient(
      width * 0.18,
      height * 0.25,
      10,
      width * 0.18,
      height * 0.25,
      Math.max(width, height) * 0.42,
    );
    nebulaA.addColorStop(0, atmosphere.nebulaColor);
    nebulaA.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = nebulaA;
    ctx.fillRect(-80, -80, width + 160, height + 160);

    const nebulaB = ctx.createRadialGradient(
      width * 0.86,
      height * 0.72,
      10,
      width * 0.86,
      height * 0.72,
      Math.max(width, height) * 0.36,
    );
    nebulaB.addColorStop(0, atmosphere.nebulaColor);
    nebulaB.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = nebulaB;
    ctx.fillRect(-80, -80, width + 160, height + 160);
  }

  // Thin atmospheric rim glow near the lower edge on high-altitude floors
  if (atmosphere.atmosphereBandColor) {
    const bandGrad = ctx.createLinearGradient(0, height * 0.62, 0, height + 20);
    bandGrad.addColorStop(0, "rgba(0, 0, 0, 0)");
    bandGrad.addColorStop(1, atmosphere.atmosphereBandColor);
    ctx.fillStyle = bandGrad;
    ctx.fillRect(-80, height * 0.62, width + 160, height * 0.44);
  }

  // Parallax-drifting storybook clouds on lower/mid-altitude sky floors
  if (atmosphere.cloudOpacity > 0.01) {
    const wrapW = width + 240;
    const parallaxX = camera.x * 1.4;
    ctx.save();
    ctx.globalAlpha = atmosphere.cloudOpacity;
    for (let i = 0; i < 10; i += 1) {
      const drift = timeSeconds * (5 + (i % 3) * 2.5);
      const rawX = i * 211 + 80 + drift - parallaxX;
      const cx = (((rawX % wrapW) + wrapW) % wrapW) - 120;
      const cy = (((i * 157 + 60) % Math.max(120, height)) + 20) % height;
      const cloudScale = 0.75 + (i % 4) * 0.24;
      drawSkyCloud(
        ctx,
        cx,
        cy,
        cloudScale,
        atmosphere.cloudColor,
        atmosphere.cloudShadowColor,
      );
    }
    ctx.restore();
  }

  // Twinkling stars fading in from upper atmosphere (Floor 2) to outer space (Floors 4–5)
  if (atmosphere.starCount > 0 && atmosphere.starOpacity > 0.01) {
    const parallaxX = camera.x * 0.6;
    for (let i = 0; i < atmosphere.starCount; i += 1) {
      const sx = (((i * 193 + 41 - parallaxX) % width) + width) % width;
      const sy = (((i * 137 + 29) % height) + height) % height;
      const twinkle =
        (0.32 + 0.68 * (0.5 + 0.5 * Math.sin(timeSeconds * 1.8 + i * 1.3))) *
        atmosphere.starOpacity;
      let starRgb = "255, 250, 240";
      if (i % 5 === 0) starRgb = "196, 181, 253";
      else if (i % 7 === 0) starRgb = "186, 230, 253";
      else if (i % 11 === 0) starRgb = "254, 240, 138";
      let starRadius = 1.15;
      if (i % 9 === 0) starRadius = 2.05;
      else if (i % 4 === 0) starRadius = 1.55;
      ctx.fillStyle = `rgba(${starRgb}, ${twinkle})`;
      ctx.beginPath();
      ctx.arc(sx, sy, starRadius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

/**
 * Renders the enclosed stone perimeter walls and staggered intra-floor room
 * archways for the active Tower Floor.
 */
function drawBiomeWallsAndArches(
  ctx: CanvasRenderingContext2D,
  world: WorldMapData,
  camera: WorldCamera,
  width: number,
  height: number,
  defeatedEncounterIds?: readonly string[],
  timeSeconds = 0,
  activeFloor?: GridBounds | null,
): void {
  const corr = world.corridorBounds;
  if (!world.hasLinearWalls || !corr) return;

  const ppu = camera.pixelsPerUnit * camera.zoom;
  const wallThickPx = WILDS_WALL_THICKNESS * ppu;
  const pillarR = (WILDS_WALL_THICKNESS * 0.5 + 0.35) * ppu;

  ctx.save();
  ctx.lineJoin = "miter";
  ctx.lineCap = "square";

  const wallSegments: Array<{ from: GridPoint; to: GridPoint }> = [];
  const radialPlan = activeFloor
    ? getRadialFloorPlanForX((activeFloor.minX + activeFloor.maxX) * 0.5)
    : null;
  const floorRooms = radialPlan
    ? []
    : activeFloor
      ? (world.rooms ?? []).filter(
          (r) =>
            r.maxX > activeFloor.minX + 0.01 &&
            r.minX < activeFloor.maxX - 0.01,
        )
      : (world.rooms ?? []);

  if (floorRooms.length > 0) {
    const firstRoom = floorRooms[0];
    const lastRoom = floorRooms[floorRooms.length - 1];
    for (const room of floorRooms) {
      wallSegments.push(
        {
          from: { x: room.minX, y: room.maxY },
          to: { x: room.maxX, y: room.maxY },
        },
        {
          from: { x: room.minX, y: room.minY },
          to: { x: room.maxX, y: room.minY },
        },
      );
    }
    if (firstRoom) {
      wallSegments.push({
        from: { x: firstRoom.minX, y: firstRoom.minY },
        to: { x: firstRoom.minX, y: firstRoom.maxY },
      });
    }
    if (lastRoom) {
      wallSegments.push({
        from: { x: lastRoom.maxX, y: lastRoom.minY },
        to: { x: lastRoom.maxX, y: lastRoom.maxY },
      });
    }
  } else {
    const b = activeFloor ?? corr;
    wallSegments.push(
      {
        from: { x: b.minX, y: b.maxY },
        to: { x: b.maxX, y: b.maxY },
      },
      {
        from: { x: b.minX, y: b.minY },
        to: { x: b.maxX, y: b.minY },
      },
      {
        from: { x: b.minX, y: b.minY },
        to: { x: b.minX, y: b.maxY },
      },
      {
        from: { x: b.maxX, y: b.minY },
        to: { x: b.maxX, y: b.maxY },
      },
    );
  }

  for (const wall of world.interiorWalls ?? []) {
    if (
      activeFloor &&
      (Math.min(wall.from.x, wall.to.x) < activeFloor.minX - 0.01 ||
        Math.max(wall.from.x, wall.to.x) > activeFloor.maxX + 0.01)
    ) {
      continue;
    }
    wallSegments.push({ from: wall.from, to: wall.to });
  }

  const visibleGates = WILDS_DIVIDER_GATES.filter((gate) => {
    if (gate.isFloorBoundary) return false;
    // Internal vertical slicing gates inside Floors 1–3 are replaced by fluid radial rooms.
    if (getRadialFloorPlanForX(gate.wallX) !== null) return false;
    if (
      activeFloor &&
      (gate.wallX <= activeFloor.minX + 0.01 ||
        gate.wallX >= activeFloor.maxX - 0.01)
    ) {
      return false;
    }
    const gateScreenX = (gate.wallX - camera.x) * ppu + width * 0.5;
    return gateScreenX >= -180 && gateScreenX <= width + 180;
  });
  for (const gate of visibleGates) {
    const doorSouthY = gate.centerY - gate.halfWidth;
    const doorNorthY = gate.centerY + gate.halfWidth;
    wallSegments.push(
      {
        from: { x: gate.wallX, y: gate.minY },
        to: { x: gate.wallX, y: doorSouthY },
      },
      {
        from: { x: gate.wallX, y: doorNorthY },
        to: { x: gate.wallX, y: gate.maxY },
      },
    );
  }

  // Pass 1: merged ground drop shadows
  for (const seg of wallSegments) {
    drawStoneWallSegmentPass(
      ctx,
      seg.from,
      seg.to,
      wallThickPx,
      camera,
      width,
      height,
      "shadow",
    );
  }
  // Pass 2: merged dark outer perimeter outline
  for (const seg of wallSegments) {
    drawStoneWallSegmentPass(
      ctx,
      seg.from,
      seg.to,
      wallThickPx,
      camera,
      width,
      height,
      "outline",
    );
  }
  // Pass 3: continuous world-locked limestone stone fill seamlessly unifying horizontal, vertical & corner walls
  for (const seg of wallSegments) {
    drawStoneWallSegmentPass(
      ctx,
      seg.from,
      seg.to,
      wallThickPx,
      camera,
      width,
      height,
      "fill",
    );
  }

  // Pass 3b: Exterior-only moss tufts clinging strictly to the OUTER face of Tower perimeter walls
  // (facing outward into the sky void, never inside the walkable floor!).
  const mossRects = radialPlan ? [radialPlan.bounds] : floorRooms;
  if (mossRects.length > 0 && activeFloor) {
    const outerThick = Math.max(wallThickPx * 1.34, 52);
    const halfOuter = outerThick * 0.5;
    const drawOuterMossTuft = (
      sx: number,
      sy: number,
      rx: number,
      ry: number,
      seed: number,
    ): void => {
      if (sx < -60 || sx > width + 60 || sy < -60 || sy > height + 60) return;
      const isVerticalEdge = ry > rx;
      ctx.save();
      ctx.fillStyle = seed % 2 === 0 ? "#668044" : "#779350";
      ctx.strokeStyle = "rgba(38, 48, 28, 0.55)";
      ctx.lineWidth = 1.25;
      for (let i = -1; i <= 1; i += 1) {
        const ox = isVerticalEdge ? ((seed + i) % 2) * 1.5 : i * rx * 0.58;
        const oy = isVerticalEdge ? i * ry * 0.58 : ((seed + i) % 2) * 1.5;
        const lobeScale = i === 0 ? 1 : 0.72;
        ctx.beginPath();
        ctx.ellipse(
          sx + ox,
          sy + oy,
          rx * lobeScale,
          ry * lobeScale,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      ctx.beginPath();
      ctx.ellipse(sx, sy, rx * 0.85, ry * 0.85, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#8ea863";
      ctx.fill();
      ctx.restore();
    };

    const firstRoom = mossRects[0];
    const lastRoom = mossRects[mossRects.length - 1];
    ctx.save();
    for (const room of mossRects) {
      const midRoomX = (room.minX + room.maxX) * 0.5;
      const isMossable = midRoomX <= -74 || midRoomX >= 264;
      if (!isMossable) continue;
      // North exterior edge (above the wall)
      for (let x = room.minX + 1.4; x <= room.maxX - 1.4; x += 2.6) {
        const hash = Math.abs(Math.round(x * 13 + room.maxY * 7));
        if (hash % 3 === 0) continue;
        const pt = worldToScreen({ x, y: room.maxY }, camera, width, height);
        drawOuterMossTuft(
          pt.x,
          pt.y - halfOuter - 2,
          7 + (hash % 9),
          4 + (hash % 4),
          hash,
        );
      }
      // South exterior edge (below the wall)
      for (let x = room.minX + 1.8; x <= room.maxX - 1.8; x += 2.8) {
        const hash = Math.abs(Math.round(x * 17 + room.minY * 11));
        if (hash % 3 === 0) continue;
        const pt = worldToScreen({ x, y: room.minY }, camera, width, height);
        drawOuterMossTuft(
          pt.x,
          pt.y + halfOuter + 2,
          7 + (hash % 9),
          4 + (hash % 4),
          hash,
        );
      }
    }
    if (firstRoom && firstRoom.minX <= -74) {
      for (let y = firstRoom.minY + 1.6; y <= firstRoom.maxY - 1.6; y += 2.6) {
        const hash = Math.abs(Math.round(firstRoom.minX * 7 + y * 19));
        if (hash % 3 === 0) continue;
        const pt = worldToScreen(
          { x: firstRoom.minX, y },
          camera,
          width,
          height,
        );
        drawOuterMossTuft(
          pt.x - halfOuter - 2,
          pt.y,
          4 + (hash % 4),
          7 + (hash % 8),
          hash,
        );
      }
    }
    if (lastRoom && (lastRoom.maxX <= -74 || lastRoom.maxX >= 264)) {
      for (let y = lastRoom.minY + 1.6; y <= lastRoom.maxY - 1.6; y += 2.6) {
        const hash = Math.abs(Math.round(lastRoom.maxX * 11 + y * 23));
        if (hash % 3 === 0) continue;
        const pt = worldToScreen(
          { x: lastRoom.maxX, y },
          camera,
          width,
          height,
        );
        drawOuterMossTuft(
          pt.x + halfOuter + 2,
          pt.y,
          4 + (hash % 4),
          7 + (hash % 8),
          hash,
        );
      }
    }
    ctx.restore();
  }

  for (const gate of visibleGates) {
    const doorSouthY = gate.centerY - gate.halfWidth;
    const doorNorthY = gate.centerY + gate.halfWidth;

    const pSouth = worldToScreen(
      { x: gate.wallX, y: doorSouthY },
      camera,
      width,
      height,
    );
    const pNorth = worldToScreen(
      { x: gate.wallX, y: doorNorthY },
      camera,
      width,
      height,
    );
    const unlocked = isDividerGateUnlocked(gate, defeatedEncounterIds);
    const towerArt = getTowerTerrainImages();
    let gatePillarArt: HTMLImageElement | null = null;
    if (gate.wallX <= -224) {
      gatePillarArt = getSanctumTerrainImages().gatePillar;
    } else if (gate.wallX >= -226 && gate.wallX <= -74) {
      gatePillarArt = getMossrootTerrainImages().gatePillar;
    } else if (gate.wallX > -74 && gate.wallX <= 74) {
      gatePillarArt = towerArt.frostGatePillar;
    } else if (gate.wallX > 74 && gate.wallX <= 230) {
      gatePillarArt = towerArt.fireGatePillar;
    } else {
      gatePillarArt = towerArt.astralGatePillar;
    }

    // Draw the hand-drawn ascending stone tower staircase at every floor-boss transition
    if (gate.isStaircase && towerArt.ascendingStairs) {
      const midX = (pSouth.x + pNorth.x) * 0.5;
      const midY = (pSouth.y + pNorth.y) * 0.5;
      const doorSpanPx = Math.abs(pSouth.y - pNorth.y);
      const stairH = Math.max(doorSpanPx * 0.92, ppu * 5.2);
      const stairW =
        stairH *
        (towerArt.ascendingStairs.naturalWidth /
          Math.max(1, towerArt.ascendingStairs.naturalHeight));
      ctx.save();
      ctx.globalAlpha = unlocked ? 0.98 : 0.48;
      if (unlocked) {
        const glowPulse = 0.24 + 0.14 * Math.sin(timeSeconds * 2.8);
        const aura = ctx.createRadialGradient(
          midX,
          midY,
          stairH * 0.12,
          midX,
          midY,
          stairW * 0.65,
        );
        aura.addColorStop(0, `${gate.accentColor}66`);
        aura.addColorStop(1, `${gate.accentColor}00`);
        ctx.fillStyle = aura;
        ctx.globalAlpha = glowPulse + 0.35;
        ctx.beginPath();
        ctx.ellipse(
          midX,
          midY,
          stairW * 0.65,
          stairH * 0.48,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        ctx.globalAlpha = 0.98;
      }
      ctx.drawImage(
        towerArt.ascendingStairs,
        midX - stairW * 0.5,
        midY - stairH * 0.5,
        stairW,
        stairH,
      );
      ctx.restore();
    }

    if (!unlocked) {
      const pulse = 0.78 + 0.22 * Math.sin(timeSeconds * 3.4);
      ctx.save();
      ctx.globalAlpha = 0.34 * pulse;
      ctx.strokeStyle = gate.accentColor;
      ctx.lineWidth = wallThickPx * 1.15;
      ctx.beginPath();
      ctx.moveTo(pSouth.x, pSouth.y - 6);
      ctx.lineTo(pNorth.x, pNorth.y - 6);
      ctx.stroke();

      ctx.globalAlpha = 0.92;
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = Math.max(5, wallThickPx * 0.38);
      ctx.beginPath();
      ctx.moveTo(pSouth.x, pSouth.y - 6);
      ctx.lineTo(pNorth.x, pNorth.y - 6);
      ctx.stroke();

      ctx.strokeStyle = gate.accentColor;
      ctx.lineWidth = Math.max(2.6, wallThickPx * 0.2);
      ctx.beginPath();
      ctx.moveTo(pSouth.x, pSouth.y - 6);
      ctx.lineTo(pNorth.x, pNorth.y - 6);
      ctx.stroke();
      ctx.restore();

      const midX = (pSouth.x + pNorth.x) * 0.5;
      const midY = (pSouth.y + pNorth.y) * 0.5 - 24;
      if (
        midX > -160 &&
        midX < width + 160 &&
        midY > -80 &&
        midY < height + 80
      ) {
        ctx.save();
        ctx.font = "700 11px system-ui, -apple-system, sans-serif";
        const labelText = gate.isStaircase
          ? `SEALED STAIRS · ${gate.lockLabel}`
          : `SEALED · ${gate.lockLabel}`;
        const textW = ctx.measureText(labelText).width;
        const pillW = textW + 20;
        const pillH = 22;
        ctx.fillStyle = "rgba(30, 41, 59, 0.92)";
        ctx.strokeStyle = gate.accentColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(midX - pillW * 0.5, midY - pillH * 0.5, pillW, pillH, 11);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#fffaf0";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(labelText, midX, midY + 0.5);
        ctx.restore();
      }
    } else if (gate.isStaircase && gate.destinationFloorLabel) {
      const midX = (pSouth.x + pNorth.x) * 0.5;
      const bobY = Math.sin(timeSeconds * 3.0) * 3;
      const midY = (pSouth.y + pNorth.y) * 0.5 - 32 + bobY;
      if (
        midX > -180 &&
        midX < width + 180 &&
        midY > -80 &&
        midY < height + 80
      ) {
        ctx.save();
        ctx.font = "700 11px system-ui, -apple-system, sans-serif";
        const labelText = `▲ ASCEND STAIRS · ${gate.destinationFloorLabel}`;
        const textW = ctx.measureText(labelText).width;
        const pillW = textW + 22;
        const pillH = 24;
        ctx.fillStyle = "rgba(38, 51, 73, 0.94)";
        ctx.strokeStyle = "#ffe494";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(midX - pillW * 0.5, midY - pillH * 0.5, pillW, pillH, 12);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#ffe494";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(labelText, midX, midY + 0.5);
        ctx.restore();
      }
    }

    drawGatePillar(
      ctx,
      pSouth,
      pillarR,
      gate.wallColor,
      gate.accentColor,
      width,
      height,
      gatePillarArt,
    );
    drawGatePillar(
      ctx,
      pNorth,
      pillarR,
      gate.wallColor,
      gate.accentColor,
      width,
      height,
      gatePillarArt,
    );
  }

  ctx.restore();
}

/**
 * Draws a cozy hand-inked wooden split-rail fence around Haven Town's exact
 * playable boundary (leaving an open clearing for the northern Tower Spire),
 * with seamless grass continuing underneath past every viewport edge.
 */
function drawHomeTownPerimeterScenery(
  ctx: CanvasRenderingContext2D,
  world: WorldMapData,
  camera: WorldCamera,
  width: number,
  height: number,
): void {
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const fMinX = world.bounds.minX + 0.65;
  const fMaxX = world.bounds.maxX - 0.65;
  const fMinY = world.bounds.minY + 0.65;
  const fMaxY = world.bounds.maxY - 0.65;
  const postGap = 1.65;

  const drawRail = (
    a: GridPoint,
    b: GridPoint,
    railHeightUnits: number,
    thicknessUnits: number,
  ): void => {
    const p1 = worldToScreen(a, camera, width, height);
    const p2 = worldToScreen(b, camera, width, height);
    const offY = -railHeightUnits * ppu;
    const thick = Math.max(4, thicknessUnits * ppu);

    ctx.save();
    ctx.lineCap = "round";
    // Ground shadow
    ctx.strokeStyle = "rgba(44, 38, 28, 0.14)";
    ctx.lineWidth = thick * 1.1;
    ctx.beginPath();
    ctx.moveTo(p1.x + 2, p1.y + 3);
    ctx.lineTo(p2.x + 2, p2.y + 3);
    ctx.stroke();

    // Dark ink outline
    ctx.strokeStyle = "#3f3124";
    ctx.lineWidth = thick + 3.4;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y + offY);
    ctx.lineTo(p2.x, p2.y + offY);
    ctx.stroke();

    // Main warm timber rail
    ctx.strokeStyle = "#b58c64";
    ctx.lineWidth = thick;
    ctx.stroke();

    // Soft top highlight edge
    ctx.strokeStyle = "#d4b08c";
    ctx.lineWidth = Math.max(1.5, thick * 0.28);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y + offY - thick * 0.24);
    ctx.lineTo(p2.x, p2.y + offY - thick * 0.24);
    ctx.stroke();
    ctx.restore();
  };

  const drawPost = (wx: number, wy: number): void => {
    const sp = worldToScreen({ x: wx, y: wy }, camera, width, height);
    if (sp.x < -60 || sp.x > width + 60 || sp.y < -80 || sp.y > height + 60) {
      return;
    }
    const postW = Math.max(8, 0.24 * ppu);
    const postH = Math.max(22, 0.72 * ppu);

    ctx.save();
    // Base contact shadow
    ctx.fillStyle = "rgba(44, 38, 28, 0.2)";
    ctx.beginPath();
    ctx.ellipse(
      sp.x + 2,
      sp.y + 2,
      postW * 0.85,
      postW * 0.42,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    // Timber post body
    ctx.fillStyle = "#a37b56";
    ctx.strokeStyle = "#3f3124";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(sp.x - postW * 0.5, sp.y - postH, postW, postH, [4, 4, 2, 2]);
    ctx.fill();
    ctx.stroke();

    // Sunlit bevel cap on top of post
    ctx.fillStyle = "#d4b08c";
    ctx.beginPath();
    ctx.roundRect(
      sp.x - postW * 0.44,
      sp.y - postH + 1.5,
      postW * 0.88,
      Math.max(4, postW * 0.42),
      2,
    );
    ctx.fill();

    // Tiny grass blades tucked around the post foot
    ctx.strokeStyle = "#5f7d43";
    ctx.lineWidth = 1.6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(sp.x - postW * 0.48, sp.y + 1);
    ctx.lineTo(sp.x - postW * 0.75, sp.y - postW * 0.38);
    ctx.moveTo(sp.x + postW * 0.48, sp.y + 1);
    ctx.lineTo(sp.x + postW * 0.72, sp.y - postW * 0.34);
    ctx.stroke();
    ctx.restore();
  };

  // Back/North fence flanking the Tower Spire clearing (|x| >= 3.1)
  const northSpans: Array<[number, number]> = [
    [fMinX, -3.1],
    [3.1, fMaxX],
  ];
  for (const [x0, x1] of northSpans) {
    drawRail({ x: x0, y: fMaxY }, { x: x1, y: fMaxY }, 0.24, 0.13);
    drawRail({ x: x0, y: fMaxY }, { x: x1, y: fMaxY }, 0.5, 0.14);
    for (let x = x0; x <= x1 + 0.01; x += postGap) {
      drawPost(Math.min(x1, x), fMaxY);
    }
    drawPost(x1, fMaxY);
  }

  // Left (West) and Right (East) vertical fences
  for (const fx of [fMinX, fMaxX]) {
    drawRail({ x: fx, y: fMinY }, { x: fx, y: fMaxY }, 0.24, 0.13);
    drawRail({ x: fx, y: fMinY }, { x: fx, y: fMaxY }, 0.5, 0.14);
    for (let y = fMaxY; y >= fMinY - 0.01; y -= postGap) {
      drawPost(fx, Math.max(fMinY, y));
    }
  }

  // Front (South) fence closing the village square cleanly
  drawRail({ x: fMinX, y: fMinY }, { x: fMaxX, y: fMinY }, 0.24, 0.13);
  drawRail({ x: fMinX, y: fMinY }, { x: fMaxX, y: fMinY }, 0.5, 0.14);
  for (let x = fMinX; x <= fMaxX + 0.01; x += postGap) {
    drawPost(Math.min(fMaxX, x), fMinY);
  }
  drawPost(fMaxX, fMinY);
}

const sanctumBgPatternCache = new WeakMap<
  CanvasRenderingContext2D,
  CanvasPattern | null
>();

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
  skipBackgroundFill = false,
): void {
  const ppu = camera.pixelsPerUnit * camera.zoom;

  // Fill the entire viewport background seamlessly with repeating grass in Haven Town
  // so ultrawide monitors or edge views never show a flat blank strip past map bounds.
  if (!skipBackgroundFill && !world.corridorBounds) {
    const sanctumGround = getSanctumTerrainImages().groundTile;
    let pattern: CanvasPattern | null = null;
    if (sanctumGround) {
      const cached = sanctumBgPatternCache.get(ctx);
      if (cached !== undefined) {
        pattern = cached;
      } else {
        pattern = ctx.createPattern(sanctumGround, "repeat");
        sanctumBgPatternCache.set(ctx, pattern);
      }
    }
    if (sanctumGround && pattern) {
      const origin = worldToScreen({ x: 0, y: 0 }, camera, width, height);
      const scale = (5.2 * ppu) / Math.max(1, sanctumGround.width);
      pattern.setTransform({
        a: scale,
        b: 0,
        c: 0,
        d: scale,
        e: origin.x,
        f: origin.y,
      });
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, width, height);
    } else {
      ctx.fillStyle = "#e8e0cc";
      ctx.fillRect(0, 0, width, height);
    }
  } else if (!skipBackgroundFill) {
    ctx.fillStyle = "#141926";
    ctx.fillRect(0, 0, width, height);
  }

  if (terrainCache) {
    ctx.imageSmoothingEnabled = true;
    const scale = ppu / terrainCache.ppu;
    const camPxX = (camera.x - terrainCache.minX) * terrainCache.ppu;
    const camPxY = (terrainCache.maxY - camera.y) * terrainCache.ppu;
    const dstX = Math.round(width / 2 - camPxX * scale);
    const dstY = Math.round(height / 2 - camPxY * scale);
    const dstW = Math.round(terrainCache.canvas.width * scale);
    const dstH = Math.round(terrainCache.canvas.height * scale);
    ctx.drawImage(terrainCache.canvas, dstX, dstY, dstW, dstH);
  }

  // Blit pre-scaled 1:1 device-pixel canvases for Mossroot Golem & Frostbound Monolith arena floors
  // so they stay razor-sharp without paying bicubic scaling on every 60fps frame.
  if (world.corridorBounds) {
    const dpr =
      typeof window !== "undefined"
        ? Math.min(window.devicePixelRatio || 1, 2)
        : 1;
    const arenaFloors: Array<{
      center: GridPoint;
      getCanvas: (px: number) => HTMLCanvasElement | null;
    }> = [
      {
        center: BIOME_BOSS_CENTERS.earth,
        getCanvas: getPrescaledMossrootArenaCanvas,
      },
      {
        center: BIOME_BOSS_CENTERS.frost,
        getCanvas: getPrescaledFrostArenaCanvas,
      },
    ];
    for (const arena of arenaFloors) {
      const sp = worldToScreen(arena.center, camera, width, height);
      const drawSize = 9.5 * 2.18 * ppu;
      const half = drawSize * 0.5;
      if (
        sp.x + half >= -40 &&
        sp.x - half <= width + 40 &&
        sp.y + half >= -40 &&
        sp.y - half <= height + 40
      ) {
        const arenaCanvas = arena.getCanvas(drawSize * dpr);
        if (arenaCanvas) {
          ctx.drawImage(
            arenaCanvas,
            Math.round(sp.x - half),
            Math.round(sp.y - half),
            Math.round(drawSize),
            Math.round(drawSize),
          );
        }
      }
    }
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
  useSanctumSprites = false,
): void {
  const sp = worldToScreen(prop, camera, width, height);
  const ppu = camera.pixelsPerUnit * camera.zoom;
  const s = prop.scale * (ppu / 48);

  if (sp.x < -120 || sp.x > width + 120 || sp.y < -120 || sp.y > height + 140) {
    return;
  }

  // Hand-drawn fuzzy-charcoal Sanctum & Haven Town prop sprites (zero SVG-like shapes)
  if (useSanctumSprites) {
    const sanctumArt = getSanctumTerrainImages();
    let sprite: HTMLImageElement | null = null;
    let baseHeightPx = 64 * s;
    let shadowRx = 22 * s;
    let yOffset = 6 * s;
    if (prop.kind === "tree" || prop.kind === "pine") {
      sprite = sanctumArt.propTree;
      baseHeightPx = 118 * s;
      shadowRx = 34 * s;
      yOffset = 8 * s;
    } else if (prop.kind === "bush") {
      sprite = sanctumArt.propBush;
      baseHeightPx = 56 * s;
      shadowRx = 24 * s;
      yOffset = 6 * s;
    } else if (prop.kind === "rock") {
      sprite = sanctumArt.propRock;
      baseHeightPx = 44 * s;
      shadowRx = 22 * s;
      yOffset = 6 * s;
    } else if (prop.kind === "signpost") {
      sprite = sanctumArt.propSignpost;
      baseHeightPx = 74 * s;
      shadowRx = 16 * s;
      yOffset = 4 * s;
    } else if (prop.kind === "pillar") {
      sprite = sanctumArt.gatePillar;
      baseHeightPx = 88 * s;
      shadowRx = 20 * s;
      yOffset = 6 * s;
    } else if (prop.kind === "flower") {
      const idx = Math.abs(Math.round(prop.x * 7 + prop.y * 13)) % 2;
      sprite =
        sanctumArt.scatterDecals[idx === 0 ? 0 : 3] ??
        sanctumArt.scatterDecals[0] ??
        null;
      baseHeightPx = 30 * s;
      shadowRx = 0;
      yOffset = 10 * s;
    }

    if (sprite) {
      const aspect = sprite.naturalWidth / Math.max(1, sprite.naturalHeight);
      const drawW = baseHeightPx * aspect;
      const drawH = baseHeightPx;
      ctx.save();
      if (shadowRx > 0) {
        const grad = ctx.createRadialGradient(
          sp.x,
          sp.y + 3,
          shadowRx * 0.12,
          sp.x,
          sp.y + 3,
          shadowRx,
        );
        grad.addColorStop(0, "rgba(32, 42, 26, 0.3)");
        grad.addColorStop(1, "rgba(32, 42, 26, 0)");
        ctx.save();
        ctx.translate(sp.x, sp.y + 3);
        ctx.scale(1, 0.42);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, shadowRx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.drawImage(
        sprite,
        sp.x - drawW / 2,
        sp.y - drawH + yOffset,
        drawW,
        drawH,
      );
      ctx.restore();
      return;
    }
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

  if (prop.kind === "crystal") {
    ctx.fillStyle = "rgba(14, 116, 144, 0.16)";
    ctx.beginPath();
    ctx.ellipse(0, 3 * s, 20 * s, 7 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Faceted frost crystal cluster
    ctx.lineWidth = 2;
    ctx.fillStyle = prop.tint;
    ctx.beginPath();
    ctx.moveTo(0, -56 * s);
    ctx.lineTo(-14 * s, -22 * s);
    ctx.lineTo(-9 * s, 2 * s);
    ctx.lineTo(9 * s, 2 * s);
    ctx.lineTo(14 * s, -22 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "rgba(255, 255, 255, 0.48)";
    ctx.beginPath();
    ctx.moveTo(0, -54 * s);
    ctx.lineTo(-6 * s, -20 * s);
    ctx.lineTo(0, -2 * s);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = prop.tint;
    ctx.beginPath();
    ctx.moveTo(-16 * s, -30 * s);
    ctx.lineTo(-22 * s, -12 * s);
    ctx.lineTo(-10 * s, 0);
    ctx.lineTo(-6 * s, -16 * s);
    ctx.closePath();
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

    ctx.fillStyle = prop.biome ? prop.tint : "#c8a374";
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

    if (prop.biome === "frost") {
      ctx.fillStyle = "rgba(240, 249, 255, 0.85)";
      ctx.beginPath();
      ctx.moveTo(0, -81 * s);
      ctx.lineTo(-10 * s, -64 * s);
      ctx.lineTo(10 * s, -64 * s);
      ctx.closePath();
      ctx.fill();
    }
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
  characterScale: number,
): void {
  if (state.afterimages.length === 0) return;
  const scale = camera.pixelsPerUnit * camera.zoom;
  const spriteSize = heroSpriteSize(scale, characterScale);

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
  dodgeDurationSeconds = DEFAULT_WANDERER_CONFIG.dodgeDurationSeconds,
  levelUpCelebrationSeconds = 0,
  chargeVisual?: {
    aimDir: GridPoint;
    elapsedSeconds: number;
    speedRatio: number;
  },
  quakeSlamProgress?: number,
  leapVisual?: LeapState | null,
  inhaleVisual?: {
    aimDir: GridPoint;
    chargeRatio: number;
    elapsedSeconds: number;
  } | null,
): void {
  const pos = worldToScreen(state.position, camera, width, height);
  const scale = camera.pixelsPerUnit * camera.zoom;
  const spriteSize = heroSpriteSize(scale, characterScale);
  const isCharging = Boolean(chargeVisual);
  const isInhaling = Boolean(inhaleVisual);
  const inhaleRatio = Math.min(1, Math.max(0, inhaleVisual?.chargeRatio ?? 0));
  const inhaleFacing: -1 | 1 =
    inhaleVisual && Math.abs(inhaleVisual.aimDir.x) > 0.05
      ? inhaleVisual.aimDir.x > 0
        ? 1
        : -1
      : state.facing;
  const inhaleRumbleX =
    !reducedMotion && isInhaling
      ? Math.sin(timeSeconds * (52 + inhaleRatio * 24)) *
        (0.8 + inhaleRatio * 2.4)
      : 0;
  const isWalking =
    state.activity === "walking" || state.activity === "wandering";
  const isDodging = state.activity === "dodging";
  const chargeFacing: -1 | 1 =
    chargeVisual && Math.abs(chargeVisual.aimDir.x) > 0.05
      ? chargeVisual.aimDir.x > 0
        ? 1
        : -1
      : state.facing;
  const chargeSpeedRatio = chargeVisual?.speedRatio ?? 0;
  const chargeRumbleX =
    !reducedMotion && isCharging
      ? Math.sin((chargeVisual?.elapsedSeconds ?? 0) * 58) *
        (1.2 + chargeSpeedRatio * 2.2)
      : 0;
  const isLeapCharging = Boolean(leapVisual?.active && leapVisual.charging);
  const isLeapAirborne = Boolean(leapVisual?.active && !leapVisual.charging);
  const isMonolithLeap = leapVisual?.visualTheme === "monolith";
  const isPhoenixLeap = leapVisual?.visualTheme === "phoenix";
  const isSkyLeap = isMonolithLeap || isPhoenixLeap;
  const leapChargeRatio = Math.min(
    1,
    Math.max(0, leapVisual?.chargeRatio ?? 0),
  );
  const leapProgress = isLeapAirborne
    ? Math.min(
        1,
        (leapVisual?.elapsedSeconds ?? 0) /
          Math.max(0.05, leapVisual?.durationSeconds ?? 0.5),
      )
    : 0;
  const leapLiftPx = isLeapAirborne
    ? (leapVisual?.height ?? 0) * scale * (isSkyLeap ? 0.92 : 0.68)
    : 0;
  const leapChargeSinkY = isLeapCharging ? 10 * leapChargeRatio : 0;
  const leapRumbleX =
    !reducedMotion && isLeapCharging
      ? Math.sin(timeSeconds * 65) * (1.2 + leapChargeRatio * 3.8)
      : 0;
  const hurtRatio =
    hurtFlashSeconds > 0
      ? Math.min(
          1,
          hurtFlashSeconds / Math.max(0.01, PLAYER_HURT_FLASH_SECONDS),
        )
      : 0;

  // Celebratory squash-and-stretch hop during the first 0.65s of a level-up
  const levelUpElapsed =
    levelUpCelebrationSeconds > 0
      ? Math.max(0, 4.5 - levelUpCelebrationSeconds)
      : -1;
  const inLevelUpHop =
    !reducedMotion && levelUpElapsed >= 0 && levelUpElapsed < 0.65;
  const levelUpHopRatio = inLevelUpHop ? levelUpElapsed / 0.65 : 0;
  let levelUpLift = 0;
  let levelUpScaleX = 1;
  let levelUpScaleY = 1;
  if (inLevelUpHop) {
    if (levelUpHopRatio < 0.16) {
      // Brief anticipation crouch
      const p = levelUpHopRatio / 0.16;
      levelUpScaleX = 1 + 0.12 * p;
      levelUpScaleY = 1 - 0.12 * p;
    } else {
      // Joyful airborne stretch & soft settle
      const p = (levelUpHopRatio - 0.16) / 0.84;
      const arc = Math.sin(p * Math.PI);
      levelUpLift = arc * 18;
      levelUpScaleX = 1 - arc * 0.08;
      levelUpScaleY = 1 + arc * 0.11;
    }
  }

  const bobY =
    !reducedMotion && isWalking ? Math.abs(Math.sin(state.walkPhase)) * 8 : 0;
  const dodgeLift = !reducedMotion && isDodging && !isCharging ? 10 : 0;
  const breath =
    !reducedMotion && state.activity === "idle" && !isCharging
      ? Math.sin(state.idlePhase) * 0.035
      : 0;
  const chargeLean = isCharging
    ? chargeFacing * (0.08 + chargeSpeedRatio * 0.1)
    : 0;
  const tilt =
    (isCharging
      ? chargeLean
      : computeCharacterTilt(state, isWalking, isDodging, reducedMotion)) +
    (!reducedMotion && hurtRatio > 0 ? hurtDir.x * 0.28 * hurtRatio : 0);
  const hurtSquashX =
    !reducedMotion && hurtRatio > 0 ? 1 + 0.24 * hurtRatio : 1;
  const hurtSquashY =
    !reducedMotion && hurtRatio > 0 ? Math.max(0.76, 1 - 0.22 * hurtRatio) : 1;
  // Heavy ground-slam squash & springy settle when Bedrock Quake shatters beneath the character
  let slamScaleX = 1;
  let slamScaleY = 1;
  if (!reducedMotion && quakeSlamProgress !== undefined) {
    if (quakeSlamProgress < 0.32) {
      // Snappy downward slam compression into the bedrock
      const p = quakeSlamProgress / 0.32;
      const slam = Math.sin(p * Math.PI * 0.5);
      slamScaleX = 1 + 0.24 * slam;
      slamScaleY = 1 - 0.22 * slam;
    } else {
      // Heavy rebound back to standing height
      const p = (quakeSlamProgress - 0.32) / 0.68;
      const decay = (1 - p) * (1 - p);
      slamScaleX = 1 + 0.24 * decay * Math.cos(p * Math.PI * 1.15);
      slamScaleY = 1 - 0.22 * decay * Math.cos(p * Math.PI * 1.15);
    }
  }
  let leapScaleX = 1;
  let leapScaleY = 1;
  if (!reducedMotion && isLeapCharging) {
    leapScaleX = 1 + 0.28 * leapChargeRatio;
    leapScaleY = 1 - 0.26 * leapChargeRatio;
  } else if (!reducedMotion && isLeapAirborne && isSkyLeap) {
    if (leapProgress < 0.34) {
      // Rocket stretch shooting skyward above the screen
      leapScaleX = 0.85;
      leapScaleY = 1.24;
    } else if (isPhoenixLeap && leapProgress > 0.48) {
      // Sleek forward phoenix swoop dive stretch
      leapScaleX = 1.18;
      leapScaleY = 0.86;
    } else if (leapProgress > 0.54) {
      // Heavy meteor dive stretch plunging downward
      leapScaleX = 0.82;
      leapScaleY = 1.3;
    }
  }
  const scaleX =
    (isDodging ? 1.18 : 1 - breath * 0.6) *
    hurtSquashX *
    levelUpScaleX *
    slamScaleX *
    leapScaleX;
  const scaleY =
    (isDodging ? 0.84 : 1 + breath) *
    hurtSquashY *
    levelUpScaleY *
    slamScaleY *
    leapScaleY;
  const shadowScale = isLeapAirborne
    ? Math.max(0.22, 1 - Math.min(0.78, leapLiftPx / 320))
    : 1 - Math.min(0.32, (bobY + dodgeLift + levelUpLift) * 0.022);
  const hurtJoltX =
    !reducedMotion && hurtRatio > 0
      ? hurtDir.x * 7 * hurtRatio +
        Math.sin(hurtFlashSeconds * 95) * 4 * hurtRatio
      : 0;
  const hurtJoltY =
    !reducedMotion && hurtRatio > 0 ? -hurtDir.y * 5 * hurtRatio : 0;

  ctx.save();
  if (isLeapAirborne && isMonolithLeap && leapProgress > 0.54) {
    // Blazing meteor drop streaks trailing behind the plummeting Monarch
    const diveT = (leapProgress - 0.54) / 0.46;
    const streakAlpha = 0.38 + diveT * 0.46;
    const bodyX = pos.x + hurtJoltX;
    const bodyY = pos.y - leapLiftPx;
    const streakLen = Math.min(180, 68 + diveT * 110) * camera.zoom;
    const streakGrad = ctx.createLinearGradient(
      bodyX,
      bodyY - streakLen - spriteSize * 0.35,
      bodyX,
      bodyY - spriteSize * 0.1,
    );
    streakGrad.addColorStop(0, "rgba(253, 224, 71, 0)");
    streakGrad.addColorStop(0.55, `rgba(245, 158, 11, ${streakAlpha * 0.65})`);
    streakGrad.addColorStop(1, `rgba(255, 251, 235, ${streakAlpha})`);
    ctx.save();
    ctx.fillStyle = streakGrad;
    ctx.beginPath();
    ctx.moveTo(bodyX - spriteSize * 0.36, bodyY - spriteSize * 0.18);
    ctx.lineTo(bodyX + spriteSize * 0.36, bodyY - spriteSize * 0.18);
    ctx.lineTo(bodyX, bodyY - streakLen - spriteSize * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  if (
    hurtRatio <= 0 &&
    !isLeapAirborne &&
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

  // Grounded two-layer contact shadow seated directly beneath the character's soles
  const shadowCenterX = pos.x + state.facing * 2;
  const shadowCenterY = pos.y + (playerVisualSet ? 0 : 4);
  ctx.fillStyle = isDodging
    ? "rgba(14, 165, 233, 0.22)"
    : "rgba(31, 41, 55, 0.16)";
  ctx.beginPath();
  ctx.ellipse(
    shadowCenterX,
    shadowCenterY,
    spriteSize * 0.32 * shadowScale,
    spriteSize * 0.115 * shadowScale,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.fillStyle = isDodging
    ? "rgba(14, 165, 233, 0.28)"
    : "rgba(31, 41, 55, 0.22)";
  ctx.beginPath();
  ctx.ellipse(
    shadowCenterX,
    shadowCenterY,
    spriteSize * 0.22 * shadowScale,
    spriteSize * 0.072 * shadowScale,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  // Soft golden aura halo behind the character while celebrating a level-up
  if (inLevelUpHop) {
    const haloAlpha = Math.sin(levelUpHopRatio * Math.PI) * 0.36;
    const haloGrad = ctx.createRadialGradient(
      pos.x,
      pos.y - spriteSize * 0.42 - levelUpLift,
      spriteSize * 0.08,
      pos.x,
      pos.y - spriteSize * 0.42 - levelUpLift,
      spriteSize * 0.68,
    );
    haloGrad.addColorStop(0, `rgba(254, 240, 138, ${haloAlpha.toFixed(3)})`);
    haloGrad.addColorStop(1, "rgba(250, 204, 21, 0)");
    ctx.fillStyle = haloGrad;
    ctx.beginPath();
    ctx.arc(
      pos.x,
      pos.y - spriteSize * 0.42 - levelUpLift,
      spriteSize * 0.68,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  if (playerVisualSet) {
    let playerSlotName = "idle";
    let playerMotionState: "attack" | "hit" | "idle" | "walk" = "idle";
    let playerSlotElapsedMs = timeSeconds * 1000;
    const hasDedicatedChargeSlot = Boolean(
      isCharging &&
        playerVisualSet.slots.some((slot) => slot.slotId === "charge"),
    );
    const hasDedicatedInhaleSlot = Boolean(
      isInhaling &&
        playerVisualSet.slots.some((slot) => slot.slotId === "inhale"),
    );
    if (hurtRatio > 0) {
      playerSlotName = "hit";
      playerMotionState = "hit";
      playerSlotElapsedMs =
        Math.max(0, PLAYER_HURT_FLASH_SECONDS - hurtFlashSeconds) * 1000;
    } else if (isInhaling) {
      playerSlotName = hasDedicatedInhaleSlot ? "inhale" : "idle";
      playerMotionState = "idle";
      playerSlotElapsedMs =
        (inhaleVisual?.elapsedSeconds ?? 0) * (1000 * (1 + inhaleRatio * 0.7));
    } else if (isCharging) {
      playerSlotName = hasDedicatedChargeSlot ? "charge" : "dodge";
      playerMotionState = "walk";
      playerSlotElapsedMs =
        (chargeVisual?.elapsedSeconds ?? 0) *
        (1000 * (1 + chargeSpeedRatio * 0.45));
    } else if (isDodging) {
      playerSlotName = "dodge";
      playerMotionState = "walk";
      playerSlotElapsedMs =
        Math.max(0, dodgeDurationSeconds - state.dodgeRemainingSeconds) * 1000;
    } else if (isWalking) {
      playerSlotName = "walk";
      playerMotionState = "walk";
    }
    const activeSlot = resolveVisualSlot(
      playerVisualSet,
      playerSlotName,
      "idle",
    );
    const hasMultiFrameStrip = (activeSlot?.frames.length ?? 0) > 1;
    ctx.save();
    const totalLift = dodgeLift + levelUpLift + leapLiftPx - leapChargeSinkY;
    const totalRumbleX = chargeRumbleX + leapRumbleX + inhaleRumbleX;
    if (inLevelUpHop) {
      const anchorX = pos.x + hurtJoltX;
      const anchorY = pos.y - totalLift + hurtJoltY;
      ctx.translate(anchorX, anchorY);
      ctx.scale(levelUpScaleX, levelUpScaleY);
      ctx.translate(-anchorX, -anchorY);
    } else if (isInhaling) {
      // Puff slightly wider and taller as the Behemoth draws wisps and air inward
      const anchorX = pos.x + hurtJoltX + totalRumbleX;
      const anchorY = pos.y + hurtJoltY;
      const breathe = reducedMotion ? 0 : Math.sin(timeSeconds * 16) * 0.025;
      ctx.translate(anchorX, anchorY);
      ctx.scale(
        1 + inhaleRatio * 0.09 + breathe,
        1 + inhaleRatio * 0.04 - breathe * 0.6,
      );
      ctx.translate(-anchorX, -anchorY);
    } else if (isCharging) {
      // Crouch low into the ground as speed builds during a bull-rush charge
      const anchorX = pos.x + hurtJoltX + totalRumbleX;
      const anchorY = pos.y + hurtJoltY;
      ctx.translate(anchorX, anchorY);
      ctx.scale(1.06 + chargeSpeedRatio * 0.08, 0.94 - chargeSpeedRatio * 0.06);
      ctx.translate(-anchorX, -anchorY);
    } else if (isLeapCharging || (isLeapAirborne && isMonolithLeap)) {
      const anchorX = pos.x + hurtJoltX + totalRumbleX;
      const anchorY = pos.y - totalLift + hurtJoltY;
      ctx.translate(anchorX, anchorY);
      ctx.scale(leapScaleX, leapScaleY);
      ctx.translate(-anchorX, -anchorY);
    }
    const drewCustomPlayer = drawVisualSetSlot(
      ctx,
      playerVisualSet,
      playerSlotName,
      {
        defaultSlot: "idle",
        elapsedMs: playerSlotElapsedMs,
        facingDirX: isCharging
          ? chargeFacing
          : isInhaling
            ? inhaleFacing
            : state.facing,
        motionState: hasMultiFrameStrip ? undefined : playerMotionState,
        ppu: scale,
        reducedMotion,
        rotationRad: isCharging
          ? hasDedicatedChargeSlot
            ? chargeLean * 0.5
            : chargeLean
          : hasMultiFrameStrip && !isDodging && hurtRatio <= 0
            ? 0
            : tilt,
        scaleWorldUnits: spriteSize / Math.max(1, scale),
        screenX: pos.x + hurtJoltX + totalRumbleX,
        screenY: pos.y - totalLift + hurtJoltY,
        timeSeconds,
      },
    );
    ctx.restore();
    if (drewCustomPlayer) {
      ctx.restore();
      return;
    }
  }

  ctx.translate(
    pos.x + hurtJoltX + leapRumbleX,
    pos.y -
      bobY -
      dodgeLift -
      levelUpLift -
      leapLiftPx +
      leapChargeSinkY +
      hurtJoltY,
  );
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
export const GridPlaneCanvas = memo(function GridPlaneCanvas({
  hudMovementAimRef,
  online,
  canDrawArea,
  cameraRef,
  characterImageSrc,
  config,
  coopSessionRef,
  customProps,
  customTerrainLayers,
  fogRef,
  gameplayRef,
  hasLivingTeammatesRef,
  menuOpen,
  actionKeybinds = DEFAULT_ACTION_KEYBINDS,
  actionSlotOrder = DEFAULT_ACTION_SLOT_ORDER,
  onHudUpdate,
  onCollectLoot,
  onInspectEvolutionGem,
  onInspectFind,
  onNpcInteract,
  onOverworldDeath,
  onRelicCollected,
  onTutorialUpdate,
  onPlayFootstep,
  onPlaySound,
  overworldEastGateOpen = false,
  overworldScreen = "none",
  playerVisualSet,
  showCoordinates,
  stateRef,
  teammatesRef,
  tutorialRef,
  viewportSizeRef,
  getLiveMapId,
  mapId,
  world,
  zone = "wilds",
}: GridPlaneCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const pressedKeysRef = useRef<Set<string>>(new Set());
  const hoverPointRef = useRef<GridPoint | null>(null);
  /** Cursor position in canvas CSS pixels; re-projected as the camera moves. */
  const hoverScreenRef = useRef<GridPoint | null>(null);
  /** Last cursor-aimed movement, so chained dashes keep their direction. */
  const movementAimLockRef = useRef<MovementAimLock | null>(null);
  /** Freeze the release direction until the next simulation tick consumes it. */
  const releaseAimRef = useRef<GridPoint | null>(null);
  /** Forget cursor intent when focus or the active map changes. */
  const clearCursor = useCallback(() => {
    hoverPointRef.current = null;
    hoverScreenRef.current = null;
    movementAimLockRef.current = null;
  }, []);
  /** Project against the live camera, including casts between animation frames. */
  const takeMovementAim = useCallback(
    (abilityId: string | undefined) => {
      const { width, height } = viewportSizeRef.current;
      return resolveMovementAim(
        {
          abilityId,
          facing: stateRef.current.facing,
          hoverPoint: projectHoverPoint(
            hoverScreenRef.current,
            cameraRef.current,
            width,
            height,
            world.bounds,
          ),
          hoverScreenPoint: hoverScreenRef.current,
          lock: movementAimLockRef.current,
          moveInput: readMoveInput(pressedKeysRef.current),
          playerPos: stateRef.current.position,
          velocity: stateRef.current.velocity,
        },
        !usesMovementDirectionForCast(abilityId),
      );
    },
    [cameraRef, stateRef, viewportSizeRef, world.bounds],
  );
  useEffect(() => {
    if (!hudMovementAimRef) return;
    hudMovementAimRef.current = () =>
      takeMovementAim(getEquippedMovementAbility(gameplayRef.current)?.id)
        .direction;
    return () => {
      hudMovementAimRef.current = null;
    };
  }, [gameplayRef, hudMovementAimRef, takeMovementAim]);
  const meleeChargeRef = useRef<MeleeChargeState | null>(null);
  const meleeChargeSlotRef = useRef<HotbarSlotIndex | null>(null);
  const channelingMouseButtonRef = useRef<number | null>(null);
  const channelingKeySlotRef = useRef<HotbarSlotIndex | null>(null);
  const rangedChargeRef = useRef<RangedChargeState | null>(null);
  const beamChargeRef = useRef<{
    aimDir: GridPoint;
    color: string;
    elapsedSeconds: number;
    maxChargeSeconds: number;
    slotIndex: HotbarSlotIndex;
    spec: BeamSkillSpec;
  } | null>(null);
  const releaseMouseChargeRef = useRef<
    | ((event: { button: number; clientX: number; clientY: number }) => void)
    | null
  >(null);
  const lookaheadRef = useRef<GridPoint>({ x: 0, y: 0 });
  const showCoordsRef = useRef(showCoordinates);
  const menuOpenRef = useRef(menuOpen);
  const actionKeybindsRef = useRef(actionKeybinds);
  actionKeybindsRef.current = actionKeybinds;
  const actionSlotOrderRef = useRef(actionSlotOrder);
  actionSlotOrderRef.current = actionSlotOrder;
  const network = useRef(online);
  useEffect(() => {
    network.current = online;
  }, [online]);
  const intentTime = useRef(0);
  const onHudUpdateRef = useRef(onHudUpdate);
  const inspectEvolutionGemRef = useRef(onInspectEvolutionGem);
  const inspectRef = useRef(onInspectFind);
  const onCollectLootRef = useRef(onCollectLoot);
  const onNpcInteractRef = useRef(onNpcInteract);
  const onOverworldDeathRef = useRef(onOverworldDeath);
  const overworldEastGateOpenRef = useRef(overworldEastGateOpen);
  const overworldScreenRef = useRef(overworldScreen);
  overworldEastGateOpenRef.current = overworldEastGateOpen;
  overworldScreenRef.current = overworldScreen;
  onOverworldDeathRef.current = onOverworldDeath;
  const onRelicCollectedRef = useRef(onRelicCollected);
  const onTutorialUpdateRef = useRef(onTutorialUpdate);
  const tutorialBoxRef = useRef(tutorialRef);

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
    inspectEvolutionGemRef.current = onInspectEvolutionGem;
    inspectRef.current = onInspectFind;
    onCollectLootRef.current = onCollectLoot;
    onNpcInteractRef.current = onNpcInteract;
    onRelicCollectedRef.current = onRelicCollected;
    onTutorialUpdateRef.current = onTutorialUpdate;
    tutorialBoxRef.current = tutorialRef;
  }, [
    onCollectLoot,
    onNpcInteract,
    onRelicCollected,
    onInspectEvolutionGem,
    onInspectFind,
    onTutorialUpdate,
    tutorialRef,
  ]);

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
      clearCursor();
      pressedKeysRef.current.clear();
      meleeChargeRef.current = null;
      meleeChargeSlotRef.current = null;
      rangedChargeRef.current = null;
      beamChargeRef.current = null;
      channelingMouseButtonRef.current = null;
      channelingKeySlotRef.current = null;
    }
  }, [clearCursor, menuOpen]);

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
          Boolean(network.current && !coopSessionRef?.current),
        ) ||
        findActiveBossIntro(gameplayRef.current, stateRef.current.position) !==
          null
      )
        return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      const matchedActionBtn = findActionButtonByKeyCode(
        actionKeybindsRef.current,
        event.code,
      );
      const matchedActionContent =
        matchedActionBtn !== null
          ? actionSlotOrderRef.current[matchedActionBtn]
          : null;
      const isMovementBind = matchedActionContent === "movement";
      if (matchedActionBtn === null && WALK_MODIFIER_KEYS.has(event.code)) {
        pressedKeysRef.current.add(event.code);
        return;
      }
      if (!event.shiftKey) {
        pressedKeysRef.current.delete("ShiftLeft");
        pressedKeysRef.current.delete("ShiftRight");
      }
      if (MOVEMENT_KEYS.has(event.code)) {
        event.preventDefault();
        pressedKeysRef.current.add(event.code);
        return;
      }
      const resolveMovementCastAim = () => {
        const equippedMovement = getEquippedMovementAbility(
          gameplayRef.current,
        );
        return {
          equippedMovement,
          movementAim: takeMovementAim(equippedMovement?.id),
        };
      };
      if (network.current && !coopSessionRef?.current && !event.repeat) {
        const onlineSlot =
          matchedActionContent !== null && matchedActionContent !== "movement"
            ? ONLINE_HOTBAR_SLOTS[matchedActionContent].serverSlot
            : matchedActionBtn === null &&
                (event.code === "KeyF" || event.code === "KeyJ")
              ? ONLINE_HOTBAR_SLOTS[0].serverSlot
              : matchedActionBtn === null && event.code === "KeyK"
                ? ONLINE_HOTBAR_SLOTS[1].serverSlot
                : undefined;
        if (isMovementBind) {
          void network.current.submitDodge(
            resolveMovementCastAim().movementAim.direction,
          );
        } else if (onlineSlot !== undefined) {
          const aim = resolveKeyboardAimDirection(
            readMoveInput(pressedKeysRef.current),
            hoverPointRef.current,
            stateRef.current.position,
            stateRef.current.facing,
          );
          void network.current.submitCastSlot(onlineSlot, aim);
        }
      }
      if (isMovementBind) {
        event.preventDefault();
        pressedKeysRef.current.add(event.code);
        if (event.repeat) return;
        const {
          equippedMovement,
          movementAim: { direction: movementAim, lock },
        } = resolveMovementCastAim();
        gameplayRef.current = resetComboOnDodge(gameplayRef.current);
        if (equippedMovement) {
          const castRes = castEquippedMovementAbility(
            gameplayRef.current,
            stateRef.current,
            movementAim,
            world,
            { cursorWorld: hoverPointRef.current ?? undefined },
          );
          if (castRes.castSucceeded) {
            movementAimLockRef.current = lock;
            gameplayRef.current = castRes.gameplay;
            stateRef.current = castRes.wanderer;
            const moveCue = playMovementCastSound(
              getEquippedMovementAbility(gameplayRef.current)?.id,
              onPlaySoundRef.current,
            );
            if (moveCue && network.current && coopSessionRef?.current) {
              queuePartySound(
                coopSessionRef.current,
                moveCue,
                stateRef.current.position,
              );
            }
            if (gameplayRef.current.passiveTriggers.length > 0) {
              const dodgeProc = firePassiveTriggers(
                gameplayRef.current,
                "on-dodge",
                stateRef.current.position,
                movementAim,
                (point) =>
                  resolveWorldPosition(
                    point,
                    world,
                    0.42,
                    gameplayRef.current.defeatedEncounterIds,
                  ),
              );
              gameplayRef.current = dodgeProc.gameplay;
            }
          }
          return;
        }
        if (canTriggerDodge(stateRef.current, config))
          movementAimLockRef.current = lock;
        stateRef.current = requestDodge(
          stateRef.current,
          movementAim,
          getEffectiveDodgeConfig(
            gameplayRef.current,
            world,
            stateRef.current.position,
            config,
          ),
        );
        return;
      }
      if (
        matchedActionBtn === null &&
        (event.code === "KeyJ" || event.code === "KeyF") &&
        !event.repeat
      ) {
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
          (point) =>
            resolveWorldPosition(
              point,
              getWorldWithClosedRoomDoors(
                world,
                gameplayRef.current.worldFlags,
              ),
              0.42,
              gameplayRef.current.defeatedEncounterIds,
            ),
          {
            dodgeRemainingSeconds: stateRef.current.dodgeRemainingSeconds,
            isDodging: stateRef.current.dodgeRemainingSeconds > 0,
          },
          0,
          Math.random,
          getWorldWallSegments(
            getWorldWithClosedRoomDoors(world, gameplayRef.current.worldFlags),
            gameplayRef.current.defeatedEncounterIds,
          ),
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
        playCombatEventSounds(result.events, onPlaySoundRef.current);
        return;
      }
      if (event.code === DEFAULT_NPC_INTERACT_KEY_CODE && !event.repeat) {
        const evoPickups = gameplayRef.current.evolutionGemPickups ?? [];
        if (evoPickups.length > 0 && inspectEvolutionGemRef.current) {
          let nearestOrb = evoPickups[0];
          let nearestDist = Number.POSITIVE_INFINITY;
          for (const orb of evoPickups) {
            const d = Math.hypot(
              orb.point.x - stateRef.current.position.x,
              orb.point.y - stateRef.current.position.y,
            );
            if (d < nearestDist) {
              nearestDist = d;
              nearestOrb = orb;
            }
          }
          if (nearestOrb && nearestDist <= GEAR_INTERACT_RADIUS) {
            event.preventDefault();
            inspectEvolutionGemRef.current(nearestOrb.id);
            return;
          }
        }
        const find = nearbyGear(
          gameplayRef.current,
          stateRef.current.position,
        )[0];
        if (find && inspectRef.current) {
          event.preventDefault();
          inspectRef.current(find.id);
          return;
        }
        if (onCollectLootRef.current?.()) {
          event.preventDefault();
          return;
        }
        if (!onCollectLootRef.current) {
          const lootResult = collectNearestWorldLoot(
            gameplayRef.current,
            stateRef.current.position,
          );
          if (lootResult.lootId) {
            event.preventDefault();
            gameplayRef.current = lootResult.gameplay;
            if (lootResult.collected) {
              playCombatEventSounds(lootResult.events, onPlaySoundRef.current);
            }
            return;
          }
        }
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
      if (zoneRef.current === "home") {
        return;
      }
      if (matchedActionBtn === null && event.code === "KeyK" && !event.repeat) {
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
      const slotIndex =
        matchedActionContent !== null ? matchedActionContent : undefined;
      if (
        slotIndex !== undefined &&
        !event.repeat &&
        isHotbarSlotUnlocked(gameplayRef.current, slotIndex)
      ) {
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
          if (isChannelingMeleeAbility(equippedInSlot)) {
            const prevGameplay = gameplayRef.current;
            const cast = castLivePower(
              prevGameplay,
              stateRef.current,
              slotIndex,
              aimDir,
              world,
            );
            gameplayRef.current = cast.gameplay;
            stateRef.current = cast.wanderer;
            channelingKeySlotRef.current = slotIndex;
            playLivePowerCastSounds(
              equippedInSlot,
              prevGameplay,
              cast,
              onPlaySoundRef.current,
            );
            return;
          }
          const isChargeGemEquipped =
            equippedInSlot.powerRecipe?.delivery === "melee"
              ? equippedInSlot.powerRecipe.nodes.some(
                  (n) => n.featureId === "melee-preset:chargeStrike",
                )
              : equippedInSlot.id === DEFAULT_PUNCH_ABILITY.id &&
                Boolean(getEffectiveMeleeSpec(gameplayRef.current).charge);
          if (isChargeGemEquipped) {
            const meleeSpec = resolveMeleeSpecFromRecipeNodes(
              getEffectiveMeleeSpec(gameplayRef.current),
              equippedInSlot.powerRecipe?.delivery === "melee"
                ? equippedInSlot.powerRecipe.nodes
                : undefined,
            );
            meleeChargeRef.current = beginMeleeCharge(meleeSpec, aimDir);
            meleeChargeSlotRef.current = slotIndex;
            return;
          }
          const isUnmoddedPunch =
            equippedInSlot.id === DEFAULT_PUNCH_ABILITY.id ||
            (equippedInSlot.powerRecipe?.delivery === "melee" &&
              equippedInSlot.powerRecipe.nodes.length === 1 &&
              equippedInSlot.powerRecipe.nodes[0]?.featureId ===
                "melee-weapon:punch");
          if (isUnmoddedPunch) {
            const punchRes = requestBasicAttack(
              gameplayRef.current,
              stateRef.current.position,
              aimDir,
              (pos) =>
                resolveWorldPosition(
                  pos,
                  getWorldWithClosedRoomDoors(
                    world,
                    gameplayRef.current.worldFlags,
                  ),
                  0.42,
                  gameplayRef.current.defeatedEncounterIds,
                ),
              {
                dodgeRemainingSeconds: stateRef.current.dodgeRemainingSeconds,
                isDodging: stateRef.current.dodgeRemainingSeconds > 0,
              },
              0,
              Math.random,
              getWorldWallSegments(
                getWorldWithClosedRoomDoors(
                  world,
                  gameplayRef.current.worldFlags,
                ),
                gameplayRef.current.defeatedEncounterIds,
              ),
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
            const prevGameplay = gameplayRef.current;
            const cast = castLivePower(
              prevGameplay,
              stateRef.current,
              slotIndex,
              aimDir,
              world,
            );
            gameplayRef.current = cast.gameplay;
            stateRef.current = cast.wanderer;
            playLivePowerCastSounds(
              equippedInSlot,
              prevGameplay,
              cast,
              onPlaySoundRef.current,
            );
            return;
          }
          const evolutionChargeSpec = getEvolutionAbilityChargeSpec(
            equippedInSlot.id,
          );
          if (evolutionChargeSpec) {
            const onCooldown =
              (gameplayRef.current.abilityCooldowns[equippedInSlot.id] ?? 0) >
              0;
            if (
              !onCooldown &&
              stateRef.current.mana >= equippedInSlot.manaCost
            ) {
              const cursorAim = hoverPointRef.current
                ? {
                    x: hoverPointRef.current.x - stateRef.current.position.x,
                    y: hoverPointRef.current.y - stateRef.current.position.y,
                  }
                : aimDir;
              const started = beginEvolutionAbilityCharge(
                gameplayRef.current,
                equippedInSlot.id,
                slotIndex,
                Math.hypot(cursorAim.x, cursorAim.y) > 0.05
                  ? cursorAim
                  : aimDir,
                equippedInSlot.color,
              );
              if (started) {
                gameplayRef.current = started;
                if (evolutionChargeSpec.inhaleCue) {
                  onPlaySoundRef.current?.(evolutionChargeSpec.inhaleCue, {
                    pitchJitter: 0.04,
                  });
                }
              }
            }
            return;
          }
          const castRes = castEquippedAbility(
            gameplayRef.current,
            slotIndex,
            stateRef.current.position,
            aimDir,
            stateRef.current.mana,
            (point) =>
              resolveWorldPosition(
                point,
                world,
                0.42,
                gameplayRef.current.defeatedEncounterIds,
              ),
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
            playCombatEventSounds(castRes.events, onPlaySoundRef.current);
            if (network.current && coopSessionRef?.current) {
              for (const cue of collectRelayablePartyCues(castRes.events)) {
                queuePartySound(
                  coopSessionRef.current,
                  cue,
                  stateRef.current.position,
                );
              }
            }
          }
          return;
        }
      }
      if (
        (matchedActionBtn === null || matchedActionContent === 2) &&
        event.code === "KeyQ" &&
        !event.repeat &&
        isHotbarSlotUnlocked(gameplayRef.current, 2)
      ) {
        event.preventDefault();
        const result = requestInkNova(
          gameplayRef.current,
          stateRef.current.position,
          stateRef.current.mana,
          (point) =>
            resolveWorldPosition(
              point,
              world,
              0.42,
              gameplayRef.current.defeatedEncounterIds,
            ),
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
          playCombatEventSounds(result.events, onPlaySoundRef.current);
          if (network.current && coopSessionRef?.current) {
            for (const cue of collectRelayablePartyCues(result.events)) {
              queuePartySound(
                coopSessionRef.current,
                cue,
                stateRef.current.position,
              );
            }
          }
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
    /** Capture aim on release so moving the pointer before the next frame cannot steer the launch. */
    const releaseBullRushHold = () => {
      const afterBullRush = releaseActiveBullRush(gameplayRef.current.powerLab);
      const afterLeap = releaseActiveLeap(afterBullRush);
      const afterRoll = releaseActiveRammingRoll(afterLeap);
      const nextRuntime = releaseActiveCyclone(afterRoll);
      if (nextRuntime && nextRuntime !== gameplayRef.current.powerLab) {
        const { width, height } = viewportSizeRef.current;
        releaseAimRef.current =
          resolveCursorMovementAim({
            hoverPoint: projectHoverPoint(
              hoverScreenRef.current,
              cameraRef.current,
              width,
              height,
              world.bounds,
            ),
            hoverScreenPoint: hoverScreenRef.current,
            lock: null,
            playerPos: stateRef.current.position,
          }) ?? readMoveInput(pressedKeysRef.current);
        gameplayRef.current = {
          ...gameplayRef.current,
          powerLab: nextRuntime,
        };
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      const releasedActionBtn = findActionButtonByKeyCode(
        actionKeybindsRef.current,
        event.code,
      );
      if (
        releasedActionBtn !== null &&
        actionSlotOrderRef.current[releasedActionBtn] === "movement"
      ) {
        releaseBullRushHold();
      }
      const releasedSlot = resolveHotbarSlotByKeyCode(
        actionSlotOrderRef.current,
        actionKeybindsRef.current,
        event.code,
      );
      if (releasedSlot !== null) {
        if (channelingKeySlotRef.current === releasedSlot) {
          channelingKeySlotRef.current = null;
          stopChannel();
        }
        if (
          meleeChargeRef.current &&
          meleeChargeSlotRef.current === releasedSlot
        ) {
          const ratio = getMeleeChargeRatio(meleeChargeRef.current);
          const fallbackAim = meleeChargeRef.current.aimDir;
          meleeChargeRef.current = null;
          meleeChargeSlotRef.current = null;
          if (
            !menuOpenRef.current &&
            isRunControllable(
              gameplayRef.current.runStatus,
              Boolean(network.current && !coopSessionRef?.current),
            )
          ) {
            const moveVec = readMoveInput(pressedKeysRef.current);
            const liveAim = resolveKeyboardAimDirection(
              moveVec,
              hoverPointRef.current,
              stateRef.current.position,
              stateRef.current.facing,
            );
            const releaseAim =
              Math.hypot(liveAim.x, liveAim.y) > 0.01 ? liveAim : fallbackAim;
            const equippedInSlot = getEquippedAbilityInSlot(
              gameplayRef.current,
              releasedSlot,
            );
            if (equippedInSlot?.powerRecipe?.delivery === "melee") {
              const prevGameplay = gameplayRef.current;
              const cast = castLivePower(
                prevGameplay,
                stateRef.current,
                releasedSlot,
                releaseAim,
                world,
                { chargeRatio: ratio },
              );
              gameplayRef.current = cast.gameplay;
              stateRef.current = cast.wanderer;
              playLivePowerCastSounds(
                equippedInSlot,
                prevGameplay,
                cast,
                onPlaySoundRef.current,
                ratio,
              );
            } else if (equippedInSlot?.id === DEFAULT_PUNCH_ABILITY.id) {
              const punchRes = requestBasicAttack(
                gameplayRef.current,
                stateRef.current.position,
                releaseAim,
                (pos) =>
                  resolveWorldPosition(
                    pos,
                    getWorldWithClosedRoomDoors(
                      world,
                      gameplayRef.current.worldFlags,
                    ),
                    0.42,
                    gameplayRef.current.defeatedEncounterIds,
                  ),
                {
                  dodgeRemainingSeconds: stateRef.current.dodgeRemainingSeconds,
                  isDodging: stateRef.current.dodgeRemainingSeconds > 0,
                },
                ratio,
                Math.random,
                getWorldWallSegments(
                  getWorldWithClosedRoomDoors(
                    world,
                    gameplayRef.current.worldFlags,
                  ),
                  gameplayRef.current.defeatedEncounterIds,
                ),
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
            }
          }
        }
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
              Boolean(network.current && !coopSessionRef?.current),
            )
          ) {
            const ratio = Math.min(
              1,
              charge.elapsedSeconds / Math.max(0.2, charge.maxChargeSeconds),
            );
            const moveVec = readMoveInput(pressedKeysRef.current);
            const liveAim = resolveKeyboardAimDirection(
              moveVec,
              hoverPointRef.current,
              stateRef.current.position,
              stateRef.current.facing,
            );
            const releaseAim =
              Math.hypot(liveAim.x, liveAim.y) > 0.01 ? liveAim : charge.aimDir;
            const prevGameplay = gameplayRef.current;
            const beamAbility = getEquippedAbilityInSlot(
              prevGameplay,
              charge.slotIndex,
            );
            const cast = castLivePower(
              prevGameplay,
              stateRef.current,
              charge.slotIndex,
              releaseAim,
              world,
              { chargeRatio: ratio },
            );
            gameplayRef.current = cast.gameplay;
            stateRef.current = cast.wanderer;
            if (beamAbility?.powerRecipe) {
              playLivePowerCastSounds(
                beamAbility,
                prevGameplay,
                cast,
                onPlaySoundRef.current,
                ratio,
              );
            }
          }
        }
        const activeEvoCharge =
          gameplayRef.current.evolutionRuntime?.activeCharge;
        if (activeEvoCharge && activeEvoCharge.slotIndex === releasedSlot) {
          if (
            !menuOpenRef.current &&
            isRunControllable(
              gameplayRef.current.runStatus,
              Boolean(network.current && !coopSessionRef?.current),
            )
          ) {
            const cursorAim = hoverPointRef.current
              ? {
                  x: hoverPointRef.current.x - stateRef.current.position.x,
                  y: hoverPointRef.current.y - stateRef.current.position.y,
                }
              : activeEvoCharge.aimDir;
            const releaseAim =
              Math.hypot(cursorAim.x, cursorAim.y) > 0.05
                ? cursorAim
                : activeEvoCharge.aimDir;
            const equippedEvo = getEquippedAbilityInSlot(
              gameplayRef.current,
              releasedSlot,
            );
            const released = releaseEvolutionAbilityCharge(
              gameplayRef.current,
              stateRef.current.position,
              releaseAim,
            );
            if (released && equippedEvo) {
              const cd = computeScaledCooldownSeconds(
                equippedEvo.cooldownSeconds,
                released.gameplay.stats,
              );
              gameplayRef.current = {
                ...released.gameplay,
                abilityCooldowns: {
                  ...released.gameplay.abilityCooldowns,
                  [equippedEvo.id]: cd,
                },
              };
              stateRef.current = {
                ...stateRef.current,
                facing:
                  Math.abs(releaseAim.x) > 0.05
                    ? releaseAim.x > 0
                      ? 1
                      : -1
                    : stateRef.current.facing,
                mana: Math.max(0, stateRef.current.mana - equippedEvo.manaCost),
              };
              playCombatEventSounds(released.events, onPlaySoundRef.current);
              if (network.current && coopSessionRef?.current) {
                for (const cue of collectRelayablePartyCues(released.events)) {
                  queuePartySound(
                    coopSessionRef.current,
                    cue,
                    stateRef.current.position,
                  );
                }
              }
            }
          } else {
            gameplayRef.current = cancelEvolutionAbilityCharge(
              gameplayRef.current,
            );
          }
        }
      }
      pressedKeysRef.current.delete(event.code);
      if (!event.shiftKey) {
        pressedKeysRef.current.delete("ShiftLeft");
        pressedKeysRef.current.delete("ShiftRight");
      }
      if (event.code === "KeyK" && rangedChargeRef.current) {
        const charge = rangedChargeRef.current;
        rangedChargeRef.current = null;
        if (
          menuOpenRef.current ||
          !isRunControllable(
            gameplayRef.current.runStatus,
            Boolean(network.current && !coopSessionRef?.current),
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
          onPlaySoundRef.current?.(THE_WANDERERS_AUDIO_IDS.weaponRangedArcane, {
            pitchJitter: 0.1,
            volumeScale: 0.55 + ratio * 0.3,
          });
        }
      }
    };

    const clearKeys = () => {
      clearCursor();
      pressedKeysRef.current.clear();
      stopChannel();
      releaseBullRushHold();
      channelingMouseButtonRef.current = null;
      channelingKeySlotRef.current = null;
      meleeChargeRef.current = null;
      meleeChargeSlotRef.current = null;
      rangedChargeRef.current = null;
      beamChargeRef.current = null;
      gameplayRef.current = cancelEvolutionAbilityCharge(gameplayRef.current);
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        clearKeys();
      }
    };

    const handleWindowMouseUp = (event: MouseEvent) => {
      const releasedMouseBtn = findActionButtonByMouseButton(
        actionKeybindsRef.current,
        event.button,
      );
      if (
        releasedMouseBtn !== null &&
        actionSlotOrderRef.current[releasedMouseBtn] === "movement"
      ) {
        releaseBullRushHold();
      }
      if (channelingMouseButtonRef.current === event.button) {
        channelingMouseButtonRef.current = null;
        stopChannel();
      }
      releaseMouseChargeRef.current?.(event);
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("mouseup", handleWindowMouseUp);
    window.addEventListener("blur", clearKeys);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("mouseup", handleWindowMouseUp);
      window.removeEventListener("blur", clearKeys);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [
    cameraRef,
    viewportSizeRef,
    clearCursor,
    config,
    coopSessionRef,
    gameplayRef,
    stateRef,
    takeMovementAim,
    world,
  ]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // Opaque canvas skips full-screen alpha compositing against the page backdrop
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    movementAimLockRef.current = null;
    releaseAimRef.current = null;
    const resolution = createAdaptiveResolution(window.devicePixelRatio || 1);

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      // Cap DPR at 2x, or lower once slow GPUs fall behind
      const dpr = Math.min(
        window.devicePixelRatio || 1,
        resolution.getDprCap(),
      );
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));
      if (
        width !== viewportSizeRef.current.width ||
        height !== viewportSizeRef.current.height
      )
        clearCursor();
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      viewportSizeRef.current = { height, width };
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const isRollingCrag = () =>
      Boolean(
        gameplayRef.current.powerLab?.activeMovementEffects?.some(
          (fx) =>
            fx.kind === "ramming-roll" && fx.heldMode && fx.phase === "rolling",
        ),
      );
    const resolveCollision = (point: GridPoint) => {
      const pushed = isRollingCrag()
        ? point
        : resolveBoulderBarrierCollision(
            point,
            0.42,
            gameplayRef.current.playerProjectiles,
          );
      const afterNpc = resolveNpcCollision(pushed, gameplayRef.current.npcs);
      const afterWorld = resolveWorldPosition(
        afterNpc,
        getWorldWithClosedRoomDoors(world, gameplayRef.current.worldFlags),
        0.42,
        gameplayRef.current.defeatedEncounterIds,
      );
      // This resolver also moves enemies and projectiles across the river.
      return afterWorld;
    };
    const resolveStepCollision = (point: GridPoint, from: GridPoint) => {
      const pushed = isRollingCrag()
        ? point
        : resolveBoulderBarrierCollision(
            point,
            0.42,
            gameplayRef.current.playerProjectiles,
          );
      const afterNpc = resolveNpcCollision(pushed, gameplayRef.current.npcs);
      const afterWorld = resolveWorldStep(
        from,
        afterNpc,
        getWorldWithClosedRoomDoors(world, gameplayRef.current.worldFlags),
        0.42,
        gameplayRef.current.defeatedEncounterIds,
      );
      return tutorialBoxRef.current?.current
        ? clampTutorialPosition(
            afterWorld,
            tutorialBoxRef.current.current,
            stateRef.current.dodgeRemainingSeconds > 0,
          )
        : afterWorld;
    };

    // Open town & overworld road maps use discrete 16×16 chunked terrain tiles
    // so panning never triggers a monolithic 2560px blur rebuild.
    const useChunkedTerrain = !world.zoneCells || world.zoneCells.length === 0;
    const chunkCache = useChunkedTerrain ? new TerrainChunkCache() : null;
    let isFirstChunkDraw = true;
    let skipAdaptiveSample = true;

    // Camera-windowed native-resolution terrain cache (Tower zoneCells maps only)
    const initialPpu = cameraRef.current.pixelsPerUnit * cameraRef.current.zoom;
    let terrainCache =
      tutorialBoxRef.current?.current || useChunkedTerrain
        ? null
        : buildStaticTerrainCache(
            world,
            initialPpu,
            cameraRef.current.x,
            cameraRef.current.y,
            viewportSizeRef.current.width || window.innerWidth || 1440,
            viewportSizeRef.current.height || window.innerHeight || 900,
            undefined,
            resolution.getDprCap(),
          );
    const sortedProps = [...world.props].sort((a, b) => b.y - a.y);
    const dynamicDrawables: DynamicDrawable[] = [];
    const interpolatedTeammates = new Map<string, GridPoint>();
    const allyFogPositions = new Map<string, GridPoint>();
    const allyFootsteps = createCoopFootstepTracker();
    const allyCompanionPositions = new Map<string, GridPoint>();
    const preloadedAllySkills = new Map<string, string>();
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const dustPuffs: DustPuff[] = [];
    let prevActivity: WandererActivity = stateRef.current.activity;
    let prevStepIndex = Math.floor(stateRef.current.walkPhase / Math.PI);
    let footParity = 0;
    let dustTimer = 0;
    let portalCooldownSeconds = 0;
    let towerAscendVeilSeconds = 0;
    let towerAscendAccent = "#a855f7";
    let lastTowerFloorKey = world.hasLinearWalls
      ? getTowerFloorForX(stateRef.current.position.x).shortLabel
      : "";
    let lastRoaredBossIntroId: string | null = null;
    let lastTime = performance.now();
    let lastDiscreteHudKey = "";
    let lastHudKey = "";
    let lastHudEmitAt = 0;
    let cachedGearIds = "";
    let lastGearCheckAt = 0;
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

    const isInCoopWilds = (): boolean =>
      Boolean(network.current && coopSessionRef?.current);

    /**
     * Steps the simulation and draws one frame. In the background only the
     * simulation and network sync run, so a hidden host keeps the world alive.
     */
    const renderFrame = (now: number, isBackground = false) => {
      if (document.hidden && !isBackground) {
        if (!isInCoopWilds()) lastTime = now;
        return;
      }
      // The live refs change before React swaps `world`. Simulating in that gap
      // would clamp the new position into the old map's bounds.
      if (getLiveMapId() !== mapId) {
        lastTime = now;
        return;
      }
      // Continue network and host simulation while waiting, but never paint placeholders.
      if (
        !isBackground &&
        !canDrawArea(mapId, stateRef.current.position) &&
        !isInCoopWilds()
      ) {
        lastTime = now;
        return;
      }
      const dtMs = Math.max(0, now - lastTime);
      const dtSeconds = dtMs / 1000;
      const maxStepSeconds = isBackground ? 0.1 : 0.05;
      const clampedDt = Math.min(maxStepSeconds, Math.max(0, dtSeconds));
      lastTime = now;

      const inCoopWilds = isInCoopWilds();
      const isFrozen =
        gameplayRef.current.runStatus === "dead" ||
        (!inCoopWilds && menuOpenRef.current);

      if (
        !isBackground &&
        !isFrozen &&
        !skipAdaptiveSample &&
        resolution.recordFrame(dtMs)
      ) {
        resize();
      }
      skipAdaptiveSample = isFrozen;
      const timeSeconds = now / 1000;
      const { height, width } = viewportSizeRef.current;
      const currentStats = gameplayRef.current.stats;
      const auraSpeedBonus = computeAuraPlayerBonuses(
        gameplayRef.current.activeAuras,
      ).speedBonus;
      const moveForm = gameplayRef.current.powerLab?.movementForm;
      const formSpeedMult = moveForm?.transformSpeedMultiplier || 1;
      const isPhasing = moveForm ? canPhaseThroughObstacles(moveForm) : false;
      const activeLeap = gameplayRef.current.powerLab?.activeLeap;
      const activeBurrow = gameplayRef.current.powerLab?.activeBurrow;
      const hasObeliskForm = Boolean(
        gameplayRef.current.evolutionRuntime?.obeliskForm,
      );
      const hasLockingMoveEffect =
        hasObeliskForm ||
        Boolean(
          moveForm?.transformDash && moveForm.transformRemainingSeconds > 0,
        ) ||
        Boolean(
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
      const isChannelingMelee = Boolean(
        gameplayRef.current.powerLab?.channelingMelee.active,
      );
      const effectiveDodgeConfig = getEffectiveDodgeConfig(
        gameplayRef.current,
        world,
        stateRef.current.position,
        config,
      );
      const effectiveConfig: WandererConfig = {
        ...effectiveDodgeConfig,
        // Pause passive mana regen while actively channeling so held strikes drain mana.
        manaRegenPerSecond: isChannelingMelee
          ? 0
          : currentStats.manaRegenPerSecond,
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
      const activeBossIntroEnemy =
        !isFrozen && !isDowned
          ? findActiveBossIntro(gameplayRef.current, syncedState.position)
          : null;
      const activeBossIntro = activeBossIntroEnemy
        ? computeBossIntroCutsceneState(
            activeBossIntroEnemy,
            BOSS_REVEAL_DURATION_SECONDS,
          )
        : null;
      if (activeBossIntro) {
        meleeChargeRef.current = null;
        rangedChargeRef.current = null;
        beamChargeRef.current = null;
        gameplayRef.current = cancelEvolutionAbilityCharge(gameplayRef.current);
        if (
          activeBossIntro.isRoaring &&
          lastRoaredBossIntroId !== activeBossIntro.bossId
        ) {
          lastRoaredBossIntroId = activeBossIntro.bossId;
          onPlaySoundRef.current?.(THE_WANDERERS_AUDIO_IDS.golemRoar, {
            pitchJitter: 0.03,
            volumeScale: 1.05,
          });
        }
      } else {
        lastRoaredBossIntroId = null;
      }
      if (activeBossIntro) movementAimLockRef.current = null;
      const moveInput =
        menuOpenRef.current || isFrozen || isDowned || activeBossIntro !== null
          ? { x: 0, y: 0 }
          : readMoveInput(pressedKeysRef.current);
      if (moveInput.x || moveInput.y) movementAimLockRef.current = null;
      const room = network.current;
      if (room && gameplayRef.current.hitStopSeconds > 0) {
        // Keep online co-op clocks advancing continuously on hit/hurt so
        // neither host enemies nor guest actors freeze and snap ahead.
        gameplayRef.current = {
          ...gameplayRef.current,
          hitStopSeconds: 0,
        };
      }
      if (!isFrozen && !isDowned && activeBossIntro === null) {
        const allyDoorPositions = (teammatesRef?.current ?? [])
          .filter((ally) => ally.status === "alive")
          .map((ally) => ally.position);
        const autoOpened = autoOpenNearbyTowerRoomDoors(
          gameplayRef.current,
          syncedState.position,
          3.2,
          allyDoorPositions.length > 0 ? allyDoorPositions : undefined,
        );
        if (autoOpened.openedDoorIds.length > 0) {
          gameplayRef.current = autoOpened.gameplay;
        }
      }
      const inHitStop = !isFrozen && gameplayRef.current.hitStopSeconds > 0;
      const rawNextState =
        isFrozen ||
        isDowned ||
        inHitStop ||
        activeBossIntro !== null ||
        activeLeap?.active ||
        activeBurrow?.active ||
        hasLockingMoveEffect
          ? activeBossIntro
            ? {
                ...syncedState,
                activity: "idle" as const,
                isMoving: false,
                mode: "paused" as const,
                velocity: { x: 0, y: 0 },
              }
            : syncedState
          : stepWanderer(
              syncedState,
              clampedDt,
              effectiveConfig,
              Math.random,
              moveInput,
              isPhasing
                ? (point, from) =>
                    resolveWorldSegment(
                      from ?? syncedState.position,
                      point,
                      world,
                      0.42,
                      gameplayRef.current.defeatedEncounterIds,
                      { ignoreInteriorWalls: true },
                    )
                : resolveStepCollision,
            );
      // Stop cleanly after arriving at a clicked destination instead of auto-wandering.
      let nextState =
        rawNextState.mode === "auto" && !rawNextState.isMoving
          ? { ...rawNextState, mode: "paused" as const }
          : rawNextState;

      // Smooth 60fps local simulation in both solo & co-op; synchronize co-op peers & world state cleanly.
      const coopSession = coopSessionRef?.current ?? null;
      if (room && !coopSession) {
        room.stepInterpolation(clampedDt);
        if (!isFrozen && !isDowned && now - intentTime.current >= 65) {
          intentTime.current = now;
          if (moveInput.x || moveInput.y)
            void room.submitMove(moveInput, isSlowWalking);
          if (
            room.teammatesRef.current.some(
              (member) => member.status === "downed",
            )
          )
            void room.submitReviveStep(0.065);
        }
      }
      const capturedEnemyAoes: Array<{
        beamEnd?: GridPoint;
        center: GridPoint;
        damage: number;
        radius: number;
        shape: "beam" | "circle";
      }> = [];
      if (!isFrozen) {
        // Failsafe: if a held bull-rush or leap charge is active while the movement key is no longer down, release it cleanly.
        const activeRush =
          gameplayRef.current.powerLab?.activeMovementEffects?.find(
            (fx) =>
              fx.kind === "bull-rush" && fx.heldMode && !fx.releaseRequested,
          );
        const activeChargingLeap =
          gameplayRef.current.powerLab?.activeLeap?.active &&
          gameplayRef.current.powerLab.activeLeap.charging &&
          !gameplayRef.current.powerLab.activeLeap.releaseRequested
            ? gameplayRef.current.powerLab.activeLeap
            : null;
        const activeChargingRoll =
          gameplayRef.current.powerLab?.activeMovementEffects?.find(
            (fx) =>
              fx.kind === "ramming-roll" &&
              fx.heldMode &&
              fx.phase === "charging" &&
              !fx.releaseRequested,
          );
        const activeHeldCyclone =
          gameplayRef.current.powerLab?.activeMovementEffects?.find(
            (fx) =>
              fx.kind === "cyclone" && fx.heldMode && !fx.releaseRequested,
          );
        if (
          activeRush ||
          activeChargingLeap ||
          activeChargingRoll ||
          activeHeldCyclone
        ) {
          const moveBtnIdx = actionSlotOrderRef.current.indexOf("movement");
          const moveBind =
            moveBtnIdx >= 0 ? actionKeybindsRef.current[moveBtnIdx] : null;
          const isKeyStillHeld =
            moveBind?.kind === "key"
              ? pressedKeysRef.current.has(moveBind.code)
              : true;
          if (!isKeyStillHeld) {
            const afterRush = releaseActiveBullRush(
              gameplayRef.current.powerLab,
            );
            const afterLeap = releaseActiveLeap(afterRush);
            const afterRoll = releaseActiveRammingRoll(afterLeap);
            const releasedRuntime = releaseActiveCyclone(afterRoll);
            if (releasedRuntime) {
              gameplayRef.current = {
                ...gameplayRef.current,
                powerLab: releasedRuntime,
              };
            }
          }
        }
        const isChargingLeap = Boolean(
          gameplayRef.current.powerLab?.activeLeap?.active &&
            gameplayRef.current.powerLab.activeLeap.charging,
        );
        const isChargingRoll = Boolean(
          gameplayRef.current.powerLab?.activeMovementEffects?.some(
            (fx) =>
              fx.kind === "ramming-roll" &&
              fx.heldMode &&
              fx.phase === "charging",
          ),
        );
        let stepAimOrMoveInput = moveInput;
        if (isChargingLeap || isChargingRoll) {
          stepAimOrMoveInput =
            releaseAimRef.current ??
            resolveCursorMovementAim({
              hoverPoint: projectHoverPoint(
                hoverScreenRef.current,
                cameraRef.current,
                width,
                height,
                world.bounds,
              ),
              hoverScreenPoint: hoverScreenRef.current,
              lock: null,
              playerPos: nextState.position,
            }) ??
            moveInput;
        }
        releaseAimRef.current = null;
        const prevGameplayForRelicCheck = gameplayRef.current;
        const stepResult = stepGameplayLoop(
          gameplayRef.current,
          nextState.position,
          isPlayerActivelyEvading(nextState, gameplayRef.current),
          clampedDt,
          resolveCollision,
          Math.random,
          nextState,
          liveCollision(
            getWorldWithClosedRoomDoors(world, gameplayRef.current.worldFlags),
            gameplayRef.current.defeatedEncounterIds,
          ),
          room && coopSession
            ? {
                allies: teammatesRef?.current,
                capturedEnemyAoes,
                role: room.isHost ? "host" : "client",
              }
            : undefined,
          stepAimOrMoveInput,
        );
        gameplayRef.current =
          room && stepResult.gameplay.hitStopSeconds > 0
            ? { ...stepResult.gameplay, hitStopSeconds: 0 }
            : stepResult.gameplay;
        if (
          overworldScreenRef.current === "wilds" &&
          gameplayRef.current.runStatus === "dead"
        ) {
          onOverworldDeathRef.current?.();
        }
        if (
          stepResult.gameplay.collectedItems.length >
          prevGameplayForRelicCheck.collectedItems.length
        ) {
          const collectedRelics = detectCollectedRelicReveals(
            prevGameplayForRelicCheck,
            stepResult.gameplay,
          );
          if (collectedRelics.length > 0) {
            onRelicCollectedRef.current?.(collectedRelics);
          }
        }
        const activeTutorialBox = tutorialBoxRef.current;
        if (activeTutorialBox?.current) {
          const prevTut = activeTutorialBox.current;
          const tutStep = stepTutorialProgress(
            prevTut,
            gameplayRef.current,
            nextState,
            clampedDt,
          );
          activeTutorialBox.current = tutStep.tutorial;
          gameplayRef.current = tutStep.gameplay;
          if (tutStep.wanderer.health !== nextState.health) {
            nextState = tutStep.wanderer;
          }
          if (tutStep.stageChanged || tutStep.completedNow) {
            if (tutStep.completedNow) {
              // Do not overwrite the new town state with the tail of this frame.
              queueMicrotask(() =>
                onTutorialUpdateRef.current?.(tutStep.tutorial, true, false),
              );
            } else
              onTutorialUpdateRef.current?.(
                tutStep.tutorial,
                tutStep.completedNow,
                tutStep.stageChanged,
              );
          }
        }
        if (stepResult.playerPositionOverride) {
          const safeOverride = resolveWorldSegment(
            nextState.position,
            stepResult.playerPositionOverride,
            getWorldWithClosedRoomDoors(world, gameplayRef.current.worldFlags),
            0.42,
            gameplayRef.current.defeatedEncounterIds,
            {
              ignoreInteriorWalls:
                isPhasing ||
                Boolean(stepResult.playerPositionOverrideIgnoresInterior),
            },
          );
          nextState = {
            ...nextState,
            mode: "paused",
            position: { ...safeOverride },
            target: { ...safeOverride },
            velocity: { x: 0, y: 0 },
          };
        }
        if (stepResult.resetDodgeCooldown) {
          nextState = {
            ...nextState,
            dodgeCooldownRemainingSeconds: 0,
            dodgeReadyFlashSeconds: Math.max(
              nextState.dodgeReadyFlashSeconds,
              0.25,
            ),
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
          }
        }
        const updatedMaxHp = gameplayRef.current.stats.maxHealth;
        const updatedMaxMp = gameplayRef.current.stats.maxMana;
        const nextHealth = Math.min(
          updatedMaxHp,
          Math.max(
            tutorialBoxRef.current?.current ? 1 : 0,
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
        if (stepResult.events.includes("pickup")) {
          onPlaySoundRef.current?.(THE_WANDERERS_AUDIO_IDS.itemPickup, {
            pitchJitter: 0.06,
            volumeScale: 0.9,
          });
        }
        if (stepResult.events.includes("level-up")) {
          onPlaySoundRef.current?.(THE_WANDERERS_AUDIO_IDS.levelUp, {
            pitchJitter: 0.02,
            volumeScale: 1,
          });
        }
        for (const beat of stepResult.enemyActions ?? []) {
          if (!isBackground)
            playEnemyAction(beat, nextState.position, onPlaySoundRef.current);
          if (room?.isHost && coopSession) queueEnemyAction(coopSession, beat);
        }
        playCombatEventSounds(stepResult.events, onPlaySoundRef.current);
        if (room && coopSession) {
          for (const cue of collectRelayablePartyCues(stepResult.events)) {
            queuePartySound(coopSession, cue, nextState.position);
          }
        }
      }
      const cave = tutorialBoxRef.current?.current;
      if (cave) {
        nextState = {
          ...nextState,
          position: clampTutorialPosition(
            nextState.position,
            cave,
            nextState.dodgeRemainingSeconds > 0,
          ),
        };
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

      if (room && coopSession) {
        const inHomeTown = zoneRef.current === "home";
        const rosterPlayers = room.serverRoom?.players ?? [];
        const peerStep = observeAndStepCoopTick(
          coopSession,
          gameplayRef.current,
          nextState,
          {
            capturedEnemyAoes,
            dtSeconds: clampedDt,
            inHomeTown,
            isHost: room.isHost,
            nowMs: now,
            rosterPlayers,
          },
        );
        gameplayRef.current = peerStep.gameplay;
        if (teammatesRef) {
          teammatesRef.current = peerStep.teammates;
        }
        if (hasLivingTeammatesRef) {
          hasLivingTeammatesRef.current = peerStep.hasLivingTeammates;
        }
        if (!isBackground) {
          stepTeammateFootsteps(
            allyFootsteps,
            peerStep.teammates,
            nextState.position,
            clampedDt,
            (pt) => getSurfaceAt(pt, world),
            onPlayFootstepRef.current,
          );
        }
        if (!inHomeTown) {
          for (const ally of peerStep.teammates) {
            const lastFog = allyFogPositions.get(ally.id);
            if (
              !lastFog ||
              Math.hypot(
                ally.position.x - lastFog.x,
                ally.position.y - lastFog.y,
              ) >= 0.75
            ) {
              revealFogAt(
                fogRef.current,
                ally.position,
                DEFAULT_FOG_REVEAL_RADIUS,
              );
              allyFogPositions.set(ally.id, {
                x: ally.position.x,
                y: ally.position.y,
              });
            }
          }
        }
        const hasUrgentEvents = coopSession.queuedEvents.length > 0;
        const syncIntervalMs = hasUrgentEvents ? 28 : 55;
        // While the link is down events stay queued and the newest state wins.
        if (
          now - intentTime.current >= syncIntervalMs &&
          room.canSendCoopFrame()
        ) {
          intentTime.current = now;
          const events = drainQueuedCoopEvents(coopSession);
          const worldPacket =
            room.isHost && !inHomeTown
              ? buildDueHostWorldUpdate(
                  coopSession,
                  gameplayRef.current,
                  nextState,
                  now,
                )
              : undefined;
          const playerPacket = buildLocalCoopPlayerState(
            coopSession,
            gameplayRef.current,
            nextState,
            now,
            { deferVisuals: Boolean(worldPacket && !worldPacket.partial) },
          );
          void room
            .syncCoopFrame({
              events: events.length > 0 ? events : undefined,
              player: playerPacket,
              world: worldPacket,
              zone: zoneRef.current,
            })
            .then((ack) => {
              if (ack.ok || coopSessionRef?.current !== coopSession) return;
              const errorCode: string = ack.error.code;
              if (
                errorCode === "TIMEOUT" ||
                errorCode === "NOT_A_MEMBER" ||
                errorCode === "INVALID_REQUEST"
              ) {
                requeueCoopEvents(coopSession, events);
                if (worldPacket && !worldPacket.partial) {
                  coopSession.lastFullWorldAtMs = 0;
                }
                if (playerPacket.visuals) {
                  coopSession.lastVisualsSignature = null;
                }
              }
            });
        }
      }
      if (isBackground) {
        prevActivity = nextState.activity;
        return;
      }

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

      if (portalCooldownSeconds > 0) {
        portalCooldownSeconds = Math.max(0, portalCooldownSeconds - clampedDt);
      }
      if (towerAscendVeilSeconds > 0) {
        towerAscendVeilSeconds = Math.max(
          0,
          towerAscendVeilSeconds - clampedDt,
        );
      }

      // Direct walk-into-portal-vortex ascension on unlocked Tower Staircase Portals
      if (
        world.hasLinearWalls &&
        portalCooldownSeconds <= 0 &&
        !isFrozen &&
        isRunControllable(
          gameplayRef.current.runStatus,
          Boolean(network.current && !coopSessionRef?.current),
        )
      ) {
        for (const portal of TOWER_STAIRCASE_PORTALS) {
          if (
            !isTowerStaircaseUnlocked(
              portal,
              gameplayRef.current.defeatedEncounterIds,
            )
          ) {
            continue;
          }
          const vortexX = portal.position.x + 0.1;
          const vortexY = portal.position.y - 0.15;
          if (
            Math.hypot(
              nextState.position.x - vortexX,
              nextState.position.y - vortexY,
            ) <= 1.4
          ) {
            const ascended = ascendTowerStaircasePortal(
              gameplayRef.current,
              nextState,
              portal.id,
            );
            if (ascended.ok) {
              gameplayRef.current = ascended.gameplay;
              nextState = ascended.wanderer;
              stateRef.current = nextState;
              portalCooldownSeconds = 0.85;
              cameraRef.current = {
                ...cameraRef.current,
                x: portal.destinationPoint.x,
                y: portal.destinationPoint.y,
              };
              revealFogAt(
                fogRef.current,
                portal.destinationPoint,
                DEFAULT_FOG_REVEAL_RADIUS,
              );
              onPlaySoundRef.current?.(THE_WANDERERS_AUDIO_IDS.dodgeReady, {
                pitchJitter: 0.12,
                volumeScale: 0.95,
              });
              break;
            }
          }
        }
      }

      if (!canDrawArea(mapId, nextState.position)) return;
      if (world.hasLinearWalls) {
        const floorNow = getTowerFloorForX(nextState.position.x);
        if (
          lastTowerFloorKey !== "" &&
          floorNow.shortLabel !== lastTowerFloorKey
        ) {
          movementAimLockRef.current = null;
          towerAscendVeilSeconds = motionQuery.matches ? 0 : 0.62;
          towerAscendAccent = floorNow.accentColor;
        }
        lastTowerFloorKey = floorNow.shortLabel;
      }

      revealFogAt(
        fogRef.current,
        nextState.position,
        DEFAULT_FOG_REVEAL_RADIUS,
      );

      // Smooth velocity + aim lookahead (disabled under reduced motion or boss intro cutscene)
      const desiredLookahead =
        motionQuery.matches || activeBossIntro !== null
          ? { x: 0, y: 0 }
          : computeDesiredLookahead(
              nextState.velocity,
              hoverPointRef.current,
              nextState.position,
            );
      const lookLerp = 1 - 0.86 ** (clampedDt * 60);
      lookaheadRef.current = activeBossIntro
        ? { x: 0, y: 0 }
        : {
            x:
              lookaheadRef.current.x +
              (desiredLookahead.x - lookaheadRef.current.x) * lookLerp,
            y:
              lookaheadRef.current.y +
              (desiredLookahead.y - lookaheadRef.current.y) * lookLerp,
          };

      // During a boss entrance cutscene, take over the camera and smoothly pan
      // from the player to the boss, hold through the roar, and return.
      const cameraFocus = activeBossIntro
        ? blendCutsceneCameraTarget(
            nextState.position,
            activeBossIntro.bossPosition,
            activeBossIntro.cameraBlend,
          )
        : nextState.position;
      const activeFloorCorridor = world.hasLinearWalls
        ? getTowerFloorCorridorBoundsForX(nextState.position.x)
        : null;
      const cameraBounds = world.hasLinearWalls
        ? getTowerFloorCameraBoundsForX(nextState.position.x)
        : world.bounds;
      const steppedCamera = stepCamera(
        activeBossIntro
          ? {
              ...cameraRef.current,
              deadzoneHeight: 0,
              deadzoneWidth: 0,
              lerpX: 1,
              lerpY: 1,
            }
          : cameraRef.current,
        cameraFocus,
        width,
        height,
        cameraBounds,
        clampedDt,
        lookaheadRef.current,
      );
      const nextCamera = activeBossIntro
        ? {
            ...cameraRef.current,
            x: steppedCamera.x,
            y: steppedCamera.y,
          }
        : steppedCamera;
      cameraRef.current = nextCamera;
      // A still cursor covers new ground as the camera follows the player. Without
      // this, aimed casts and dashes keep heading for the last hovered world spot.
      hoverPointRef.current = projectHoverPoint(
        hoverScreenRef.current,
        nextCamera,
        width,
        height,
        world.bounds,
      );

      // Subtle decaying screen shake on kills or boss roar (skipped under reduced motion)
      const shakeSeconds = gameplayRef.current.screenShakeSeconds;
      const baseShakeAmp =
        shakeSeconds > 0
          ? gameplayRef.current.screenShakeIntensity *
            Math.min(1, shakeSeconds / 0.25)
          : 0;
      const roarShakeAmp = activeBossIntro?.roarShakeIntensity ?? 0;
      const shakeAmp = motionQuery.matches
        ? 0
        : Math.max(baseShakeAmp, roarShakeAmp);
      const shakeX = shakeAmp > 0 ? Math.sin(now * 0.085) * shakeAmp : 0;
      const shakeY = shakeAmp > 0 ? Math.cos(now * 0.115) * shakeAmp * 0.72 : 0;
      const cutsceneZoom =
        !motionQuery.matches && activeBossIntro
          ? activeBossIntro.zoomMultiplier
          : 1;

      // Reset base transform every frame so a child renderer can never drift the viewport
      const frameDpr = width > 0 ? canvas.width / width : 1;
      ctx.setTransform(frameDpr, 0, 0, frameDpr, 0, 0);
      ctx.save();
      if (cutsceneZoom > 1.001) {
        // Apply cutscene zoom on the canvas transform so `terrainCache` never rebuilds mid-pan.
        ctx.translate(width / 2, height / 2);
        ctx.scale(cutsceneZoom, cutsceneZoom);
        ctx.translate(-width / 2, -height / 2);
      }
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
      const inView = (x: number, y: number): boolean => {
        if (
          activeFloorCorridor &&
          (x < activeFloorCorridor.minX - 0.6 ||
            x > activeFloorCorridor.maxX + 0.6)
        ) {
          return false;
        }
        return x >= minVisX && x <= maxVisX && y >= minVisY && y <= maxVisY;
      };

      const currentDprCap = resolution.getDprCap();
      const currentTerrainArtVersion = getMossrootTerrainVersion();
      if (
        !cave &&
        !useChunkedTerrain &&
        (!terrainCache ||
          terrainCache.dprCap !== currentDprCap ||
          terrainCache.terrainArtVersion !== currentTerrainArtVersion ||
          Math.abs(terrainCache.targetPpu - ppu) > 0.5 ||
          Math.abs(nextCamera.x - terrainCache.centerX) >
            terrainCache.refreshMarginX ||
          Math.abs(nextCamera.y - terrainCache.centerY) >
            terrainCache.refreshMarginY)
      ) {
        terrainCache = buildStaticTerrainCache(
          world,
          ppu,
          nextCamera.x,
          nextCamera.y,
          width,
          height,
          terrainCache?.canvas,
          currentDprCap,
        );
        skipAdaptiveSample = true;
      }

      if (cave) {
        drawTutorialWorldEffects(
          ctx,
          (pt) => worldToScreen(pt, nextCamera, width, height),
          ppu,
          cave,
          motionQuery.matches ? 0 : timeSeconds,
          width,
          height,
          nextState.position,
        );
      } else if (chunkCache) {
        const bakedChunks = chunkCache.drawVisibleChunks(
          ctx,
          world,
          nextCamera,
          width,
          height,
          currentDprCap,
          isFirstChunkDraw ? 6 : 1,
        );
        isFirstChunkDraw = false;
        if (bakedChunks > 0) skipAdaptiveSample = true;
        // Overlay animated water ripples and custom terrain layers cleanly on top of chunks
        drawTerrain(
          ctx,
          world,
          nextCamera,
          width,
          height,
          timeSeconds,
          showCoordsRef.current,
          hoverPointRef.current,
          null,
          customTerrainLayersRef.current,
          true,
        );
      } else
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
      if (
        !cave &&
        zoneRef.current !== "home" &&
        overworldScreenRef.current !== "wilds"
      ) {
        if (activeFloorCorridor) {
          const activeFloorInfo = getTowerFloorForX(
            (activeFloorCorridor.minX + activeFloorCorridor.maxX) * 0.5,
          );
          drawTowerExteriorVoid(
            ctx,
            world,
            activeFloorCorridor,
            nextCamera,
            width,
            height,
            timeSeconds,
            activeFloorInfo.floorNumber,
          );
        }
        drawBiomeWallsAndArches(
          ctx,
          world,
          nextCamera,
          width,
          height,
          gameplayRef.current.defeatedEncounterIds,
          timeSeconds,
          activeFloorCorridor,
        );
        if (activeFloorCorridor) {
          drawRadialFloorOverlay(
            ctx,
            nextCamera,
            width,
            height,
            activeFloorCorridor.minX,
            activeFloorCorridor.maxX,
            timeSeconds,
          );
        }
        drawDifficultyRings(ctx, nextCamera, width, height);
        drawBossArenaZones(
          ctx,
          gameplayRef.current,
          nextState.position,
          nextCamera,
          width,
          height,
          timeSeconds,
        );
        // Subtle ambient biome atmosphere particles (embers / snowflakes / spores)
        const currentZoneName = getRegionName(nextState.position, world);
        if (currentZoneName === "Ember Caldera") {
          ctx.save();
          for (let i = 0; i < 14; i += 1) {
            const px =
              (((i * 197 + Math.sin(timeSeconds * 1.1 + i) * 40) % width) +
                width) %
              width;
            const py =
              height -
              ((((i * 131 + timeSeconds * (38 + (i % 4) * 10)) % height) +
                height) %
                height);
            ctx.fillStyle =
              i % 2 === 0
                ? "rgba(249, 115, 22, 0.55)"
                : "rgba(251, 191, 36, 0.5)";
            ctx.beginPath();
            ctx.arc(px, py, 2 + (i % 2), 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        } else if (currentZoneName === "Frostspire Reach") {
          ctx.save();
          for (let i = 0; i < 16; i += 1) {
            const px =
              (((i * 173 +
                timeSeconds * 12 +
                Math.sin(timeSeconds * 0.9 + i) * 28) %
                width) +
                width) %
              width;
            const py =
              (((i * 119 + timeSeconds * (26 + (i % 3) * 9)) % height) +
                height) %
              height;
            ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
            ctx.beginPath();
            ctx.arc(px, py, 1.8 + (i % 3) * 0.6, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        } else if (currentZoneName === "Mossroot Hollow") {
          ctx.save();
          for (let i = 0; i < 12; i += 1) {
            const px =
              (((i * 211 + Math.sin(timeSeconds * 0.7 + i * 1.3) * 34) %
                width) +
                width) %
              width;
            const py =
              (((i * 149 + Math.cos(timeSeconds * 0.5 + i) * 24) % height) +
                height) %
              height;
            ctx.fillStyle = "rgba(132, 204, 22, 0.36)";
            ctx.beginPath();
            ctx.arc(px, py, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      }
      const allyVisuals = new Map<string, LiveCoopVisuals>();
      const allies = teammatesRef?.current ?? [];
      for (const ally of allies) {
        const peer = coopSessionRef?.current?.remotePlayers[ally.id];
        if (!peer) continue;
        const skillKey = peer.state.skillIds?.join(",") ?? "";
        if (skillKey && preloadedAllySkills.get(ally.id) !== skillKey) {
          preloadedAllySkills.set(ally.id, skillKey);
          preloadEvolutionSkillArt(peer.state.skillIds ?? []);
        }
        const visuals = readCoopVisuals(peer, performance.now());
        if (visuals) allyVisuals.set(ally.id, visuals);
      }
      const teammateDraw: TeammateDrawContext = {
        camera: nextCamera,
        ctx,
        height,
        timeSeconds,
        width,
      };
      /** Local effects followed by every teammate's. */
      const withAllies = <T,>(
        local: readonly T[] | undefined,
        pick: (visuals: LiveCoopVisuals) => readonly T[] | undefined,
      ): readonly T[] => {
        if (allyVisuals.size === 0) return local ?? [];
        return [
          ...(local ?? []),
          ...[...allyVisuals.values()].flatMap((entry) => pick(entry) ?? []),
        ];
      };
      const groundHazards = withAllies(
        gameplayRef.current.groundHazards,
        (entry) => entry.hazards,
      );
      drawActiveAuras(
        ctx,
        gameplayRef.current.activeAuras,
        nextState.position,
        nextCamera,
        width,
        height,
        timeSeconds,
      );
      if (groundHazards.length > 0) {
        drawGroundHazards(
          ctx,
          groundHazards,
          nextCamera,
          width,
          height,
          timeSeconds,
        );
      }
      const citadels = withAllies(
        gameplayRef.current.evolutionRuntime?.citadels,
        (entry) => entry.evolution?.citadels,
      );
      if (citadels && citadels.length > 0) {
        drawRuneCitadelsGround(
          ctx,
          citadels,
          nextCamera,
          width,
          height,
          timeSeconds,
        );
      }
      const firestorms = withAllies(
        gameplayRef.current.evolutionRuntime?.firestorms,
        (entry) => entry.evolution?.firestorms,
      );
      if (firestorms && firestorms.length > 0) {
        drawArchmageFirestormsGround(
          ctx,
          firestorms,
          nextCamera,
          width,
          height,
          timeSeconds,
        );
      }
      const basaltCrowns = withAllies(
        gameplayRef.current.evolutionRuntime?.basaltCrowns,
        (entry) => entry.evolution?.basaltCrowns,
      );
      if (basaltCrowns && basaltCrowns.length > 0) {
        drawBasaltCrownsGround(
          ctx,
          basaltCrowns,
          nextCamera,
          width,
          height,
          timeSeconds,
        );
      }
      const localStars = gameplayRef.current.evolutionRuntime?.fallenStars;
      const fallenStars = withAllies(
        localStars,
        (entry) => entry.evolution?.fallenStars,
      );
      if (fallenStars && fallenStars.length > 0) {
        const hasStarfallHopEquipped =
          gameplayRef.current.equippedMovementAbility?.id ===
          "evo-move-ember-meteor";
        const nearestHopStar = hasStarfallHopEquipped
          ? findNearestFallenStar(localStars ?? [], nextState.position, {
              cursor: hoverPointRef.current ?? undefined,
            })
          : undefined;
        drawFallenStarsGround(
          ctx,
          fallenStars,
          nextCamera,
          width,
          height,
          timeSeconds,
          nearestHopStar?.id,
        );
      }
      const localEchoes = gameplayRef.current.evolutionRuntime?.echoes;
      const echoes = withAllies(localEchoes, (entry) => entry.echoes);
      if (echoes.length > 0) {
        drawEvolutionEchoes(
          ctx,
          echoes,
          nextCamera,
          width,
          height,
          timeSeconds,
        );
      }
      const firePhantoms = withAllies(
        gameplayRef.current.evolutionRuntime?.firePhantoms,
        (entry) => entry.evolution?.firePhantoms,
      );
      if (firePhantoms && firePhantoms.length > 0) {
        drawEvolutionFirePhantoms(
          ctx,
          firePhantoms,
          nextCamera,
          width,
          height,
          timeSeconds,
        );
      }
      const activeFlickerBurst =
        gameplayRef.current.evolutionRuntime?.flickerBurst;
      if (activeFlickerBurst && activeFlickerBurst.remainingSeconds > 0) {
        drawFlickerBurstIndicator(
          ctx,
          activeFlickerBurst,
          nextState.position,
          nextCamera,
          width,
          height,
          timeSeconds,
        );
      }
      const activeEvoChargeDraw =
        gameplayRef.current.evolutionRuntime?.activeCharge;
      if (activeEvoChargeDraw) {
        drawEvolutionAbilityCharge(
          ctx,
          activeEvoChargeDraw,
          nextState.position,
          nextCamera,
          width,
          height,
          timeSeconds,
          localEchoes,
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
      drawAttackEffects(
        ctx,
        gameplayRef.current.activeEffects,
        nextCamera,
        width,
        height,
        nextState.position,
        "ground",
      );
      drawPowerLabVisualCues(
        ctx,
        gameplayRef.current,
        nextCamera,
        width,
        height,
        false,
        "ground",
        nextState.position,
      );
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
      drawMonolithLeapGroundOverlay(
        ctx,
        gameplayRef.current.powerLab?.activeLeap,
        nextCamera,
        width,
        height,
        timeSeconds,
      );
      drawStarfallHopOverlay(
        ctx,
        gameplayRef.current.evolutionRuntime?.starfallHop,
        nextCamera,
        width,
        height,
        timeSeconds,
      );

      for (const ally of allies) {
        const visuals = allyVisuals.get(ally.id);
        if (visuals) drawTeammateGroundVisuals(teammateDraw, ally, visuals);
      }

      // Tower lore signs render through `drawNpc` as interactive signposts with `[G]` modal reading.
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
          itemPickup.guardianId
            ? (gameplayRef.current.enemies.find(
                (e) => e.id === itemPickup.guardianId,
              )?.name ??
                (gameplayRef.current.dyingEnemies.some(
                  (d) =>
                    d.enemyId === itemPickup.guardianId &&
                    d.deferDropUntilComplete,
                )
                  ? "Guardian"
                  : undefined))
            : undefined,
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
      for (const weaponPickup of gameplayRef.current.weaponPickups ?? []) {
        if (!inView(weaponPickup.point.x, weaponPickup.point.y)) continue;
        drawWeaponPickup(
          ctx,
          weaponPickup,
          nextState.position,
          nextCamera,
          width,
          height,
          timeSeconds,
        );
      }
      for (const evoGem of gameplayRef.current.evolutionGemPickups ?? []) {
        if (!inView(evoGem.point.x, evoGem.point.y)) continue;
        drawEvolutionGemPickup(
          ctx,
          evoGem,
          nextState.position,
          nextCamera,
          width,
          height,
          timeSeconds,
        );
      }
      for (const gemPickup of gameplayRef.current.gemPickups ?? []) {
        if (!inView(gemPickup.point.x, gemPickup.point.y)) continue;
        drawGemPickup(
          ctx,
          gemPickup,
          nextState.position,
          nextCamera,
          width,
          height,
          timeSeconds,
        );
      }
      for (const lootPickup of gameplayRef.current.lootPickups ?? []) {
        if (!inView(lootPickup.point.x, lootPickup.point.y)) continue;
        drawLootPickup(
          ctx,
          lootPickup,
          nextCamera,
          width,
          height,
          timeSeconds,
          nextState.position,
        );
      }
      if (!cave) drawTrailAndTarget(ctx, nextCamera, width, height, nextState);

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

      const bodyScale = heroBodyScale(
        gameplayRef.current.stats.characterScale,
        gameplayRef.current.powerLab?.activeMovementEffects,
      );
      drawAfterimages(
        ctx,
        nextCamera,
        width,
        height,
        nextState,
        imageRef.current,
        bodyScale,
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
      const companionBlend = 1 - Math.exp(-clampedDt * 16);
      for (const ally of allies) {
        for (const companion of allyVisuals.get(ally.id)?.companions ?? []) {
          const key = `${ally.id}:${companion.id}`;
          const target = companion.position;
          const last = allyCompanionPositions.get(key);
          const isNear =
            last && Math.hypot(target.x - last.x, target.y - last.y) < 4;
          const position = isNear
            ? {
                x: last.x + (target.x - last.x) * companionBlend,
                y: last.y + (target.y - last.y) * companionBlend,
              }
            : { ...target };
          allyCompanionPositions.set(key, position);
          if (!inView(position.x, position.y)) continue;
          dynamicDrawables.push({
            entity: { ...companion, position },
            kind: "companion",
            ownerPosition: ally.position,
            y: position.y,
          });
        }
      }
      if (allyCompanionPositions.size > 128) allyCompanionPositions.clear();
      for (const teammate of teammatesRef?.current ?? []) {
        let smooth = interpolatedTeammates.get(teammate.id);
        if (!smooth || inCoopWilds) {
          // Wilds teammates are already smoothed; a second pass only adds lag.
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
        if (npc.disabled) continue;
        const isStairsPortal =
          npc.definition.visual?.shape === "tower-stairs-portal";
        const isDoor = npc.definition.visual?.shape === "tower-room-door";
        if (
          !isStairsPortal &&
          !isDoor &&
          !isNpcAvailable(npc, gameplayRef.current)
        ) {
          continue;
        }
        const isColossalSpire = npc.id === "npc-wilds-gate";
        if (!isColossalSpire && !inView(npc.position.x, npc.position.y)) {
          continue;
        }
        // Keep open doors tucked slightly beneath actors so heroes walk cleanly through them
        const isOpenDoor = isDoor && npc.definition.visual?.slotName === "open";
        dynamicDrawables.push({
          entity: npc,
          kind: "npc",
          y: isOpenDoor ? npc.position.y + 4 : npc.position.y,
        });
      }
      for (const hazard of groundHazards) {
        if (hazard.visualParticleSlot !== "evo-worldtree") continue;
        dynamicDrawables.push({
          entity: hazard,
          kind: "worldtree",
          y: hazard.position.y,
        });
      }
      if (basaltCrowns && basaltCrowns.length > 0) {
        for (const crown of basaltCrowns) {
          for (const pillar of crown.pillars) {
            dynamicDrawables.push({
              crown,
              kind: "basalt-crown-pillar",
              pillar,
              y: pillar.position.y,
            });
          }
        }
      }
      if (fallenStars && fallenStars.length > 0) {
        for (const star of fallenStars) {
          dynamicDrawables.push({
            kind: "fallen-star",
            star,
            y: star.position.y,
          });
        }
      }
      if (citadels && citadels.length > 0) {
        for (const citadel of citadels) {
          for (let i = 0; i < citadel.pillars.length; i += 1) {
            const pA = citadel.pillars[i];
            const pB = citadel.pillars[(i + 1) % citadel.pillars.length];
            if (!pA || !pB) continue;
            dynamicDrawables.push({
              citadel,
              kind: "citadel-pillar",
              pillar: pA,
              y: pA.y,
            });
            dynamicDrawables.push({
              citadel,
              edgeIndex: i,
              kind: "citadel-wall",
              y: (pA.y + pB.y) * 0.5,
            });
          }
        }
      }
      dynamicDrawables.push({ kind: "player", y: nextState.position.y });
      dynamicDrawables.sort((a, b) => {
        if (b.y !== a.y) return b.y - a.y;
        // On exact Y ties (e.g. main tree & caster origin), keep main tree
        // behind the player and above smaller saplings.
        const order = (d: DynamicDrawable): number => {
          if (d.kind === "citadel-wall") return 0;
          if (d.kind === "worldtree") return d.entity.radius >= 3 ? 1 : 0;
          if (d.kind === "player") return 2;
          return 1;
        };
        return order(a) - order(b);
      });

      const renderDynamic = (item: DynamicDrawable): void => {
        if (item.kind === "fallen-star") {
          drawFallenStar(
            ctx,
            item.star,
            nextCamera,
            width,
            height,
            timeSeconds,
          );
          return;
        }
        if (item.kind === "basalt-crown-pillar") {
          drawBasaltCrownPillar(
            ctx,
            item.crown,
            item.pillar,
            nextCamera,
            width,
            height,
            timeSeconds,
          );
        } else if (item.kind === "citadel-pillar") {
          drawRuneCitadelPillar(
            ctx,
            item.citadel,
            item.pillar,
            nextCamera,
            width,
            height,
            timeSeconds,
          );
        } else if (item.kind === "citadel-wall") {
          drawRuneCitadelWallEdge(
            ctx,
            item.citadel,
            item.edgeIndex,
            nextCamera,
            width,
            height,
            timeSeconds,
          );
        } else if (item.kind === "custom-prop") {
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
            item.ownerPosition ?? nextState.position,
          );
        } else if (item.kind === "npc") {
          const isStairsPortal =
            item.entity.definition.visual?.shape === "tower-stairs-portal";
          const isSealed =
            isStairsPortal && !isNpcAvailable(item.entity, gameplayRef.current);
          const stairsMeta = isStairsPortal
            ? TOWER_STAIRCASE_PORTALS.find((p) => p.id === item.entity.id)
            : undefined;
          drawNpc(
            ctx,
            item.entity,
            nextCamera,
            width,
            height,
            timeSeconds,
            !isSealed && nearestNpcMatch?.npc.id === item.entity.id,
            DEFAULT_NPC_INTERACT_KEY_LABEL,
            isSealed,
            stairsMeta?.lockLabel,
          );
        } else if (item.kind === "teammate") {
          drawTeammateBody(
            teammateDraw,
            item.entity,
            allyVisuals.get(item.entity.id),
          );
        } else if (item.kind === "worldtree") {
          drawWorldtreeCanopy(
            ctx,
            item.entity,
            nextCamera,
            width,
            height,
            timeSeconds,
            nextState.position,
          );
        } else if (
          gameplayRef.current.powerLab?.activeLeap?.active &&
          !gameplayRef.current.powerLab.activeLeap.charging &&
          gameplayRef.current.powerLab.activeLeap.visualTheme === "phoenix"
        ) {
          drawPhoenixSwoopForm(
            ctx,
            gameplayRef.current.powerLab.activeLeap,
            nextState.position,
            nextCamera,
            width,
            height,
            timeSeconds,
          );
        } else if (gameplayRef.current.evolutionRuntime?.obeliskForm) {
          drawObeliskForm(
            ctx,
            gameplayRef.current.evolutionRuntime.obeliskForm,
            nextCamera,
            width,
            height,
            timeSeconds,
          );
        } else if (
          gameplayRef.current.powerLab?.movementForm.transformKind ===
            "spirit" &&
          gameplayRef.current.powerLab.movementForm.transformVisualTheme ===
            "wisp-walk" &&
          gameplayRef.current.powerLab.movementForm.transformRemainingSeconds >
            0
        ) {
          drawWispWalkForm(
            ctx,
            nextState.position,
            nextState.facing,
            nextState.velocity,
            gameplayRef.current.powerLab.movementForm,
            nextCamera,
            width,
            height,
            timeSeconds,
          );
        } else if (
          gameplayRef.current.powerLab?.movementForm.transformKind ===
            "burrow" &&
          gameplayRef.current.powerLab.movementForm.transformVisualTheme ===
            "beast-shift" &&
          gameplayRef.current.powerLab.movementForm.transformRemainingSeconds >
            0
        ) {
          drawBeastShiftForm(
            ctx,
            nextState.position,
            nextState.facing,
            nextState.velocity,
            gameplayRef.current.powerLab.movementForm,
            nextCamera,
            width,
            height,
            timeSeconds,
          );
        } else if (
          !gameplayRef.current.powerLab?.activeBurrow?.active ||
          gameplayRef.current.powerLab.activeBurrow.visualTheme === "quake" ||
          gameplayRef.current.powerLab.activeBurrow.visualTheme === "obelisk"
        ) {
          const renderLeap =
            starfallHopToLeapState(
              gameplayRef.current.evolutionRuntime?.starfallHop,
            ) ?? gameplayRef.current.powerLab?.activeLeap;
          const isHighAirborne = Boolean(
            renderLeap?.active &&
              !renderLeap.charging &&
              renderLeap.height > 1.5,
          );
          if (!isHighAirborne) {
            drawCharacterEvolutionFlair(
              ctx,
              gameplayRef.current,
              nextState.position,
              nextCamera,
              width,
              height,
              timeSeconds,
              Boolean(cave),
            );
          }
          const activeBullRush =
            gameplayRef.current.powerLab?.activeMovementEffects?.find(
              (fx) => fx.kind === "bull-rush",
            );
          const chargeVisual = activeBullRush
            ? {
                aimDir: activeBullRush.aimDir ?? {
                  x: activeBullRush.to.x - activeBullRush.from.x,
                  y: activeBullRush.to.y - activeBullRush.from.y,
                },
                elapsedSeconds: activeBullRush.elapsedSeconds,
                speedRatio: activeBullRush.speedRatio ?? 0.35,
              }
            : undefined;
          const slamEffect = gameplayRef.current.activeEffects.find(
            (fx) =>
              fx.visualParticleSlot === "evo-quake-crater" &&
              fx.durationSeconds - fx.remainingSeconds < 0.34 &&
              Math.hypot(
                fx.origin.x - nextState.position.x,
                fx.origin.y - nextState.position.y,
              ) < 1.2,
          );
          const quakeSlamProgress = slamEffect
            ? Math.min(
                1,
                Math.max(
                  0,
                  (slamEffect.durationSeconds - slamEffect.remainingSeconds) /
                    0.34,
                ),
              )
            : undefined;
          const activeCragRoll =
            gameplayRef.current.powerLab?.activeMovementEffects?.find(
              (fx) =>
                fx.kind === "ramming-roll" &&
                fx.heldMode &&
                fx.visualTheme === "crag",
            );
          const isCragRollingBall =
            activeCragRoll?.kind === "ramming-roll" &&
            activeCragRoll.phase === "rolling";
          const isSolarWheelSpinning =
            gameplayRef.current.powerLab?.activeMovementEffects?.some(
              (fx) => fx.kind === "cyclone" && fx.visualTheme === "solar-wheel",
            ) ?? false;
          if (!isCragRollingBall && !isSolarWheelSpinning) {
            const activeEvoInhale =
              gameplayRef.current.evolutionRuntime?.activeCharge;
            const inhaleVisual =
              activeEvoInhale?.spec.mode === "inhale-burst"
                ? {
                    aimDir: activeEvoInhale.aimDir,
                    chargeRatio: Math.min(
                      1,
                      activeEvoInhale.elapsedSeconds /
                        Math.max(0.15, activeEvoInhale.spec.maxChargeSeconds),
                    ),
                    elapsedSeconds: activeEvoInhale.elapsedSeconds,
                  }
                : null;
            drawCharacter(
              ctx,
              nextCamera,
              width,
              height,
              nextState,
              imageRef.current,
              motionQuery.matches,
              effectiveDodgeConfig.dodgeCooldownSeconds,
              bodyScale,
              gameplayRef.current.playerInvulnSeconds,
              gameplayRef.current.playerHurtFlashSeconds,
              gameplayRef.current.playerHurtDir,
              playerVisualSetRef.current,
              timeSeconds,
              config.dodgeDurationSeconds,
              gameplayRef.current.levelUpCelebrationSeconds,
              chargeVisual,
              quakeSlamProgress,
              renderLeap,
              inhaleVisual,
            );
            if (!isHighAirborne) {
              drawSwiftWindForeground(
                ctx,
                gameplayRef.current,
                nextState.position,
                nextCamera,
                width,
                height,
                timeSeconds,
              );
            }
          }
        }
      };

      let dynIdx = 0;
      for (let propIdx = 0; propIdx < sortedProps.length; propIdx += 1) {
        const prop = sortedProps[propIdx];
        if (!prop) continue;
        if (prop.y > maxVisY || prop.y < minVisY) continue;
        if (prop.x < minVisX || prop.x > maxVisX) continue;
        if (
          activeFloorCorridor &&
          (prop.x < activeFloorCorridor.minX - 0.5 ||
            prop.x > activeFloorCorridor.maxX + 0.5)
        ) {
          continue;
        }
        while (dynIdx < dynamicDrawables.length) {
          const dyn = dynamicDrawables[dynIdx];
          if (!dyn || dyn.y < prop.y) break;
          renderDynamic(dyn);
          dynIdx += 1;
        }
        drawProp(
          ctx,
          prop,
          nextCamera,
          width,
          height,
          !world.corridorBounds || prop.x <= -224 || prop.x >= 264,
        );
      }
      while (dynIdx < dynamicDrawables.length) {
        const dyn = dynamicDrawables[dynIdx];
        if (dyn) renderDynamic(dyn);
        dynIdx += 1;
      }

      if (zoneRef.current === "home") {
        if (overworldScreenRef.current === "bramblewick") {
          drawBramblewickFence(ctx, world, nextCamera, width, height);
        } else if (overworldEastGateOpenRef.current) {
          drawHavenEastGateFence(ctx, world, nextCamera, width, height);
        } else {
          drawHomeTownPerimeterScenery(ctx, world, nextCamera, width, height);
        }
      } else if (overworldScreenRef.current === "wilds") {
        drawOverworldWildsScenery(
          ctx,
          world,
          nextCamera,
          width,
          height,
          timeSeconds,
        );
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

      if (menuOpenRef.current || activeBossIntro !== null) {
        meleeChargeRef.current = null;
        meleeChargeSlotRef.current = null;
        rangedChargeRef.current = null;
        beamChargeRef.current = null;
        gameplayRef.current = cancelEvolutionAbilityCharge(gameplayRef.current);
        channelingMouseButtonRef.current = null;
        channelingKeySlotRef.current = null;
        const pauseLab = gameplayRef.current.powerLab;
        if (pauseLab?.channelingMelee.active) {
          gameplayRef.current = {
            ...gameplayRef.current,
            powerLab: {
              ...pauseLab,
              channelingMelee: { ...pauseLab.channelingMelee, active: false },
            },
          };
        }
      }

      if (!isFrozen && activeBossIntro === null) {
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
        if (gameplayRef.current.evolutionRuntime?.activeCharge) {
          gameplayRef.current = aimEvolutionAbilityCharge(
            gameplayRef.current,
            latestAim,
          );
          if (Math.abs(latestAim.x) > 0.05) {
            nextState = {
              ...nextState,
              facing: latestAim.x > 0 ? 1 : -1,
            };
          }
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
        // Keep active channeling melee weapon aimed toward the player's latest cursor vector
        const curLab = gameplayRef.current.powerLab;
        if (curLab?.channelingMelee.active) {
          const aimLen = Math.hypot(latestAim.x, latestAim.y);
          if (aimLen > 0.01) {
            const normAim = {
              x: latestAim.x / aimLen,
              y: latestAim.y / aimLen,
            };
            gameplayRef.current = {
              ...gameplayRef.current,
              powerLab: {
                ...curLab,
                channelAimDir: normAim,
              },
            };
            if (Math.abs(normAim.x) > 0.05) {
              nextState = {
                ...nextState,
                facing: normAim.x > 0 ? 1 : -1,
              };
            }
          }
        }
      }

      drawAttackEffects(
        ctx,
        gameplayRef.current.activeEffects,
        nextCamera,
        width,
        height,
        nextState.position,
        "overhead",
      );
      if (firestorms && firestorms.length > 0) {
        drawArchmageFirestormsOverhead(
          ctx,
          firestorms,
          nextCamera,
          width,
          height,
          timeSeconds,
        );
      }
      drawMonolithLeapSkyIndicator(
        ctx,
        gameplayRef.current.powerLab?.activeLeap,
        nextCamera,
        width,
        height,
        timeSeconds,
      );
      drawPowerLabVisualCues(
        ctx,
        gameplayRef.current,
        nextCamera,
        width,
        height,
        false,
        "overhead",
        nextState.position,
      );
      for (const ally of allies) {
        const visuals = allyVisuals.get(ally.id);
        if (visuals) drawTeammateOverheadVisuals(teammateDraw, ally, visuals);
      }
      drawPlayerProjectiles(
        ctx,
        withAllies(
          gameplayRef.current.playerProjectiles,
          (entry) => entry.projectiles,
        ),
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
      drawSolarOverwhelmAura(
        ctx,
        gameplayRef.current.groundHazards,
        nextCamera,
        width,
        height,
        timeSeconds,
      );
      drawFloatingTexts(
        ctx,
        gameplayRef.current.floatingTexts,
        nextCamera,
        width,
        height,
      );
      if (cave && !menuOpenRef.current)
        drawCaveGuide(
          ctx,
          (pt) => worldToScreen(pt, nextCamera, width, height),
          ppu,
          cave,
          motionQuery.matches ? 0 : timeSeconds,
          width,
          height,
          nextState.position,
          gameplayRef.current,
          actionKeybindsRef.current[actionSlotOrderRef.current.indexOf(0)]
            ?.label,
          actionKeybindsRef.current[
            actionSlotOrderRef.current.indexOf("movement")
          ]?.label,
        );
      ctx.restore();

      // Screen-edge crimson damage flash outside the camera shake transform
      drawPlayerHurtVignette(
        ctx,
        gameplayRef.current.playerHurtFlashSeconds,
        width,
        height,
      );

      // Luminous upward portal shimmer when ascending to a new Tower Floor
      if (towerAscendVeilSeconds > 0) {
        const alpha = Math.min(1, towerAscendVeilSeconds / 0.62) * 0.52;
        const veilGrad = ctx.createLinearGradient(0, height, 0, 0);
        veilGrad.addColorStop(0, `${towerAscendAccent}00`);
        veilGrad.addColorStop(0.55, `${towerAscendAccent}55`);
        veilGrad.addColorStop(1, "#fffaf0cc");
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = veilGrad;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }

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
      const formatCooldownHudKey = (seconds: number): string =>
        seconds > 0.01 ? seconds.toFixed(1) : "ready";
      const cooldownDisplay = formatCooldownHudKey(
        nextState.dodgeCooldownRemainingSeconds,
      );
      const novaDisplay = formatCooldownHudKey(gameplay.novaCooldownSeconds);
      const dodgeOnCooldown = nextState.dodgeCooldownRemainingSeconds > 0.01;
      const novaOnCooldown = gameplay.novaCooldownSeconds > 0.01;
      const manaDisplay = Math.floor(nextState.mana);
      const healthDisplay = Math.floor(nextState.health);
      const barrierDisplay = Math.round(gameplay.playerBarrier.amount);
      const barrierExpiring =
        gameplay.playerBarrier.amount > 0 &&
        gameplay.playerBarrier.remainingSeconds <= 1.5;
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
          const slotWeaponKey = gameplay.weaponArsenal?.weapons.find(
            (w) => w.equippedSlot === slotIdx,
          )?.weaponKey;
          return {
            charges: ch?.charges,
            color: ab.color,
            cooldownRemaining,
            cooldownTotal: ab.cooldownSeconds,
            description: resolveEvolutionAbilityDescription(
              ab.id,
              ab.description,
            ),
            iconUrl: resolveAbilityWeaponIconUrl(ab, slotWeaponKey),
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
          description: resolveEvolutionAbilityDescription(
            moveAb.id,
            moveAb.description,
          ),
          iconUrl: resolveMovementAbilityIconUrl(moveAb),
          id: moveAb.id,
          manaCost: moveAb.manaCost,
          maxCharges: moveCh?.maxCharges,
          name: moveAb.name,
        };
      }
      const movementKey = equippedMovementSlot
        ? `${equippedMovementSlot.id}:${equippedMovementSlot.iconUrl ?? ""}:${formatCooldownHudKey(equippedMovementSlot.cooldownRemaining)}:${equippedMovementSlot.charges ?? ""}`
        : "_";
      const slotsKey = equippedAbilitySlots
        .map((s) =>
          s
            ? `${s.id}:${s.iconUrl ?? ""}:${formatCooldownHudKey(s.cooldownRemaining)}:${s.charges ?? ""}`
            : "_",
        )
        .join(",");
      if (now - lastGearCheckAt >= 66) {
        lastGearCheckAt = now;
        const evoPickups = gameplay.evolutionGemPickups ?? [];
        let nearestEvoId = "";
        let nearestEvoDist = Number.POSITIVE_INFINITY;
        for (const orb of evoPickups) {
          const d = Math.hypot(
            orb.point.x - nextState.position.x,
            orb.point.y - nextState.position.y,
          );
          if (d <= GEAR_INTERACT_RADIUS && d < nearestEvoDist) {
            nearestEvoDist = d;
            nearestEvoId = orb.id;
          }
        }
        const gearIds = nearbyGear(gameplay, nextState.position)
          .map((f) => f.id)
          .join(",");
        cachedGearIds = nearestEvoId
          ? `evo:${nearestEvoId}|${gearIds}`
          : gearIds;
      }
      const haulSummary = summarizeBackpackHaul(gameplay.backpack);
      const haulSig = `${haulSummary.stackCount}/${haulSummary.capacity}:${haulSummary.itemCount}:${haulSummary.totalValue}`;
      const discreteSlotsKey = equippedAbilitySlots
        .map((s) =>
          s
            ? `${s.id}:${s.iconUrl ?? ""}:${s.cooldownRemaining > 0.01 ? 1 : 0}:${s.charges ?? ""}`
            : "_",
        )
        .join(",");
      const discreteMoveKey = equippedMovementSlot
        ? `${equippedMovementSlot.id}:${equippedMovementSlot.iconUrl ?? ""}:${equippedMovementSlot.cooldownRemaining > 0.01 ? 1 : 0}:${equippedMovementSlot.charges ?? ""}`
        : "_";
      const bossIntroHud = activeBossIntro;
      const bossIntroDiscreteSig = bossIntroHud
        ? `${bossIntroHud.bossId}:${bossIntroHud.isRoaring ? 1 : 0}`
        : "";
      const bossIntroHudSig = bossIntroHud
        ? `${bossIntroHud.bossId}:${Math.round(bossIntroHud.progress * 50)}:${bossIntroHud.isRoaring ? 1 : 0}`
        : "";
      const discreteHudKey = [
        cachedGearIds,
        discreteMoveKey,
        discreteSlotsKey,
        dodgeOnCooldown ? 1 : 0,
        novaOnCooldown ? 1 : 0,
        nextState.maxHealth,
        regionName,
        gameplay.level,
        gameplay.unspentStatPoints,
        gameplay.allocatedStats.health,
        gameplay.allocatedStats.mana,
        gameplay.allocatedStats.defense,
        gameplay.allocatedStats.attack,
        gameplay.allocatedStats.speed,
        levelUpCelebration,
        gameplay.affinityPath ?? "",
        gameplay.evolutionTier ?? 0,
        gameplay.evolutionFormId ?? "",
        gameplay.pendingEvolutionChoice,
        gameplay.collectedItems.length,
        gameplay.discoveredLoreIds.length,
        gameplay.unlockedAbilities.length,
        gameplay.runStatus,
        gameplay.toast?.id ?? "",
        gameplay.toast?.title ?? "",
        gameplay.toast?.body ?? "",
        haulSig,
        bossSnapshot ? `${bossSnapshot.name}:${bossSnapshot.maxHealth}` : "",
        bossIntroDiscreteSig,
        nearestNpcMatch ? nearestNpcMatch.npc.id : "",
      ].join("|");
      const hudKey = [
        discreteHudKey,
        nextState.activity,
        ready,
        dodgeBuffered,
        dodgeReadyFlash,
        playerHurtFlash,
        cooldownDisplay,
        novaDisplay,
        movementKey,
        slotsKey,
        manaDisplay,
        healthDisplay,
        barrierDisplay,
        barrierExpiring,
        exploredPercent,
        gameplay.xp,
        formatStatusSignature(playerStatuses),
        bossSnapshot
          ? `${bossSnapshot.health}:${formatStatusSignature(bossStatuses)}`
          : "",
        bossIntroHudSig,
      ].join("|");
      const discreteChanged = discreteHudKey !== lastDiscreteHudKey;
      if (
        hudKey !== lastHudKey &&
        (discreteChanged || bossIntroHud !== null || now - lastHudEmitAt >= 80)
      ) {
        lastDiscreteHudKey = discreteHudKey;
        lastHudKey = hudKey;
        lastHudEmitAt = now;
        onHudUpdateRef.current({
          activity: nextState.activity,
          affinityPath: gameplay.affinityPath,
          allocatedStats: gameplay.allocatedStats,
          attackDamage: gameplay.stats.attackDamage,
          backpackCapacity: haulSummary.capacity,
          backpackHaulCount: haulSummary.itemCount,
          backpackHaulStacks: haulSummary.stackCount,
          backpackHaulValue: haulSummary.totalValue,
          barrierAmount: gameplay.playerBarrier.amount,
          barrierRemainingSeconds: gameplay.playerBarrier.remainingSeconds,
          boss: bossSnapshot,
          bossIntro: bossIntroHud,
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
          evolutionFormId: gameplay.evolutionFormId ?? null,
          evolutionTier: gameplay.evolutionTier ?? 0,
          evolutionTier2FormId: gameplay.evolutionTier2FormId ?? null,
          evolutionTier3FormId: gameplay.evolutionTier3FormId ?? null,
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
    };

    let reportedFrameErrors = 0;
    /** Runs one step without letting a failed frame stop the game loop. */
    const runFrameSafely = (now: number, isBackground: boolean): void => {
      try {
        renderFrame(now, isBackground);
      } catch (error) {
        // Resizing discards any canvas state left unbalanced by the failure.
        resize();
        if (reportedFrameErrors < 5) {
          reportedFrameErrors += 1;
          window.reportError(error);
        }
      }
    };
    const animate = (now: number): void => {
      frameId = window.requestAnimationFrame(animate);
      runFrameSafely(now, false);
    };
    frameId = window.requestAnimationFrame(animate);

    let backgroundTicker: BackgroundTicker | null = null;
    const syncBackgroundTicker = (): void => {
      if (!document.hidden) {
        backgroundTicker?.dispose();
        backgroundTicker = null;
        // Reset frame clock on foreground resume so the first rAF never sees a tab-switch hitch.
        lastTime = performance.now();
        return;
      }
      backgroundTicker ??= startBackgroundTicker(() => {
        if (document.hidden && isInCoopWilds()) {
          runFrameSafely(performance.now(), true);
        }
      }, BACKGROUND_TICK_MS);
    };
    syncBackgroundTicker();
    document.addEventListener("visibilitychange", syncBackgroundTicker);

    return () => {
      window.cancelAnimationFrame(frameId);
      chunkCache?.clear();
      document.removeEventListener("visibilitychange", syncBackgroundTicker);
      backgroundTicker?.dispose();
      observer.disconnect();
    };
  }, [
    cameraRef,
    canDrawArea,
    clearCursor,
    config,
    coopSessionRef,
    fogRef,
    gameplayRef,
    hasLivingTeammatesRef,
    getLiveMapId,
    mapId,
    stateRef,
    teammatesRef,
    viewportSizeRef,
    world,
  ]);

  /**
   * Computes aim vector from the player toward viewport coordinates.
   */
  const getClientAimDir = (
    clientX: number,
    clientY: number,
  ): GridPoint | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const point = screenToWorld(
      clientX - rect.left,
      clientY - rect.top,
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
   * Computes aim vector from the player toward a mouse event's world coordinate.
   */
  const getMouseAimDir = (
    event: React.MouseEvent<HTMLCanvasElement>,
  ): GridPoint | null => getClientAimDir(event.clientX, event.clientY);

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
        Boolean(network.current && !coopSessionRef?.current),
      ) ||
      findActiveBossIntro(gameplayRef.current, stateRef.current.position) !==
        null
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
    const matchedMouseBtn = findActionButtonByMouseButton(
      actionKeybindsRef.current,
      event.button,
    );
    if (matchedMouseBtn === null) return;
    const matchedMouseContent = actionSlotOrderRef.current[matchedMouseBtn];
    if (matchedMouseContent === "movement") {
      const equippedMovement = getEquippedMovementAbility(gameplayRef.current);
      handlePointerMove(event);
      const { direction: movementAim, lock } = takeMovementAim(
        equippedMovement?.id,
      );
      if (network.current && !coopSessionRef?.current) {
        void network.current.submitDodge(movementAim);
      }
      gameplayRef.current = resetComboOnDodge(gameplayRef.current);
      if (equippedMovement) {
        const castRes = castEquippedMovementAbility(
          gameplayRef.current,
          stateRef.current,
          movementAim,
          world,
          { cursorWorld: hoverPointRef.current ?? undefined },
        );
        if (castRes.castSucceeded) {
          movementAimLockRef.current = lock;
          gameplayRef.current = castRes.gameplay;
          stateRef.current = castRes.wanderer;
          const moveCue = playMovementCastSound(
            getEquippedMovementAbility(gameplayRef.current)?.id,
            onPlaySoundRef.current,
          );
          if (moveCue && network.current && coopSessionRef?.current) {
            queuePartySound(
              coopSessionRef.current,
              moveCue,
              stateRef.current.position,
            );
          }
          if (gameplayRef.current.passiveTriggers.length > 0) {
            const dodgeProc = firePassiveTriggers(
              gameplayRef.current,
              "on-dodge",
              stateRef.current.position,
              movementAim,
              (point) =>
                resolveWorldPosition(
                  point,
                  world,
                  0.42,
                  gameplayRef.current.defeatedEncounterIds,
                ),
            );
            gameplayRef.current = dodgeProc.gameplay;
          }
        }
        return;
      }
      if (canTriggerDodge(stateRef.current, config))
        movementAimLockRef.current = lock;
      stateRef.current = requestDodge(
        stateRef.current,
        movementAim,
        getEffectiveDodgeConfig(
          gameplayRef.current,
          world,
          stateRef.current.position,
          config,
        ),
      );
      return;
    }
    const slotIndex: HotbarSlotIndex = matchedMouseContent;
    if (network.current && !coopSessionRef?.current) {
      const slotSpec = ONLINE_HOTBAR_SLOTS[slotIndex];
      void network.current.submitCastSlot(slotSpec.serverSlot, aimDir);
    }
    if (Math.abs(aimDir.x) > 0.05) {
      stateRef.current = {
        ...stateRef.current,
        facing: aimDir.x > 0 ? 1 : -1,
      };
    }

    if (!isHotbarSlotUnlocked(gameplayRef.current, slotIndex)) return;
    const equipped = getEquippedAbilityInSlot(gameplayRef.current, slotIndex);
    if (!equipped) return;

    const isChannelingMelee = isChannelingMeleeAbility(equipped);
    if (isChannelingMelee) {
      const prevGameplay = gameplayRef.current;
      const cast = castLivePower(
        prevGameplay,
        stateRef.current,
        slotIndex,
        aimDir,
        world,
      );
      gameplayRef.current = cast.gameplay;
      stateRef.current = cast.wanderer;
      channelingMouseButtonRef.current = event.button;
      playLivePowerCastSounds(
        equipped,
        prevGameplay,
        cast,
        onPlaySoundRef.current,
      );
      return;
    }

    const isMeleeChargeReady =
      equipped.powerRecipe?.delivery === "melee"
        ? equipped.powerRecipe.nodes.some(
            (n) => n.featureId === "melee-preset:chargeStrike",
          )
        : equipped.id === DEFAULT_PUNCH_ABILITY.id &&
          Boolean(getEffectiveMeleeSpec(gameplayRef.current).charge);
    if (isMeleeChargeReady) {
      const meleeSpec = resolveMeleeSpecFromRecipeNodes(
        getEffectiveMeleeSpec(gameplayRef.current),
        equipped.powerRecipe?.delivery === "melee"
          ? equipped.powerRecipe.nodes
          : undefined,
      );
      meleeChargeRef.current = beginMeleeCharge(meleeSpec, aimDir);
      meleeChargeSlotRef.current = slotIndex;
      return;
    }

    const isUnmoddedPunch =
      equipped.id === DEFAULT_PUNCH_ABILITY.id ||
      (equipped.powerRecipe?.delivery === "melee" &&
        equipped.powerRecipe.nodes.length === 1 &&
        equipped.powerRecipe.nodes[0]?.featureId === "melee-weapon:punch");
    if (isUnmoddedPunch) {
      const result = requestBasicAttack(
        gameplayRef.current,
        stateRef.current.position,
        aimDir,
        (pos) =>
          resolveWorldPosition(
            pos,
            getWorldWithClosedRoomDoors(world, gameplayRef.current.worldFlags),
            0.42,
            gameplayRef.current.defeatedEncounterIds,
          ),
        {
          dodgeRemainingSeconds: stateRef.current.dodgeRemainingSeconds,
          isDodging: stateRef.current.dodgeRemainingSeconds > 0,
        },
        0,
        Math.random,
        getWorldWallSegments(
          getWorldWithClosedRoomDoors(world, gameplayRef.current.worldFlags),
          gameplayRef.current.defeatedEncounterIds,
        ),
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
      playCombatEventSounds(result.events, onPlaySoundRef.current);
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
      const prevGameplay = gameplayRef.current;
      const cast = castLivePower(
        prevGameplay,
        stateRef.current,
        slotIndex,
        aimDir,
        world,
      );
      gameplayRef.current = cast.gameplay;
      stateRef.current = cast.wanderer;
      playLivePowerCastSounds(
        equipped,
        prevGameplay,
        cast,
        onPlaySoundRef.current,
      );
      return;
    }

    const evolutionChargeSpec = getEvolutionAbilityChargeSpec(equipped.id);
    if (evolutionChargeSpec) {
      const onCooldown =
        (gameplayRef.current.abilityCooldowns[equipped.id] ?? 0) > 0;
      if (!onCooldown && stateRef.current.mana >= equipped.manaCost) {
        const started = beginEvolutionAbilityCharge(
          gameplayRef.current,
          equipped.id,
          slotIndex,
          aimDir,
          equipped.color,
        );
        if (started) {
          gameplayRef.current = started;
          if (evolutionChargeSpec.inhaleCue) {
            onPlaySoundRef.current?.(evolutionChargeSpec.inhaleCue, {
              pitchJitter: 0.04,
            });
          }
        }
      }
      return;
    }

    const castRes = castEquippedAbility(
      gameplayRef.current,
      slotIndex,
      stateRef.current.position,
      aimDir,
      stateRef.current.mana,
      (point) =>
        resolveWorldPosition(
          point,
          world,
          0.42,
          gameplayRef.current.defeatedEncounterIds,
        ),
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
      playCombatEventSounds(castRes.events, onPlaySoundRef.current);
      if (network.current && coopSessionRef?.current) {
        for (const cue of collectRelayablePartyCues(castRes.events)) {
          queuePartySound(
            coopSessionRef.current,
            cue,
            stateRef.current.position,
          );
        }
      }
    }
  };

  /**
   * Releases an active melee or beam charge (or melee channel) bound to a mouse
   * button, shared by both canvas `mouseup` and window `mouseup` so releasing
   * slightly off-canvas still fires the charged attack cleanly.
   * @param event - Mouse button release event coordinates and button index
   */
  const releaseMouseCharge = (event: {
    button: number;
    clientX: number;
    clientY: number;
  }): void => {
    if (
      menuOpenRef.current ||
      !isRunControllable(
        gameplayRef.current.runStatus,
        Boolean(network.current && !coopSessionRef?.current),
      )
    ) {
      meleeChargeRef.current = null;
      meleeChargeSlotRef.current = null;
      rangedChargeRef.current = null;
      beamChargeRef.current = null;
      return;
    }

    if (channelingMouseButtonRef.current === event.button) {
      channelingMouseButtonRef.current = null;
      const lab = gameplayRef.current.powerLab;
      if (lab?.channelingMelee.active) {
        gameplayRef.current = {
          ...gameplayRef.current,
          powerLab: {
            ...lab,
            channelingMelee: { ...lab.channelingMelee, active: false },
          },
        };
      }
      return;
    }

    const releasedSlot = resolveHotbarSlotByMouseButton(
      actionSlotOrderRef.current,
      actionKeybindsRef.current,
      event.button,
    );
    if (releasedSlot === null) return;

    const liveAim = getClientAimDir(event.clientX, event.clientY);

    const activeEvoCharge = gameplayRef.current.evolutionRuntime?.activeCharge;
    if (activeEvoCharge && activeEvoCharge.slotIndex === releasedSlot) {
      const releaseAim =
        liveAim && Math.hypot(liveAim.x, liveAim.y) > 0.05
          ? liveAim
          : activeEvoCharge.aimDir;
      const equippedEvo = getEquippedAbilityInSlot(
        gameplayRef.current,
        releasedSlot,
      );
      const released = releaseEvolutionAbilityCharge(
        gameplayRef.current,
        stateRef.current.position,
        releaseAim,
      );
      if (released && equippedEvo) {
        const cd = computeScaledCooldownSeconds(
          equippedEvo.cooldownSeconds,
          released.gameplay.stats,
        );
        gameplayRef.current = {
          ...released.gameplay,
          abilityCooldowns: {
            ...released.gameplay.abilityCooldowns,
            [equippedEvo.id]: cd,
          },
        };
        stateRef.current = {
          ...stateRef.current,
          facing:
            Math.abs(releaseAim.x) > 0.05
              ? releaseAim.x > 0
                ? 1
                : -1
              : stateRef.current.facing,
          mana: Math.max(0, stateRef.current.mana - equippedEvo.manaCost),
        };
        playCombatEventSounds(released.events, onPlaySoundRef.current);
        if (network.current && coopSessionRef?.current) {
          for (const cue of collectRelayablePartyCues(released.events)) {
            queuePartySound(
              coopSessionRef.current,
              cue,
              stateRef.current.position,
            );
          }
        }
      }
      return;
    }

    if (
      beamChargeRef.current &&
      beamChargeRef.current.slotIndex === releasedSlot
    ) {
      const charge = beamChargeRef.current;
      beamChargeRef.current = null;
      const releaseAim =
        liveAim && Math.hypot(liveAim.x, liveAim.y) > 0.01
          ? liveAim
          : charge.aimDir;
      if (Math.abs(releaseAim.x) > 0.05) {
        stateRef.current = {
          ...stateRef.current,
          facing: releaseAim.x > 0 ? 1 : -1,
        };
      }
      const ratio = Math.min(
        1,
        charge.elapsedSeconds / Math.max(0.2, charge.maxChargeSeconds),
      );
      const prevGameplay = gameplayRef.current;
      const beamAbility = getEquippedAbilityInSlot(
        prevGameplay,
        charge.slotIndex,
      );
      const cast = castLivePower(
        prevGameplay,
        stateRef.current,
        charge.slotIndex,
        releaseAim,
        world,
        { chargeRatio: ratio },
      );
      gameplayRef.current = cast.gameplay;
      stateRef.current = cast.wanderer;
      if (beamAbility?.powerRecipe) {
        playLivePowerCastSounds(
          beamAbility,
          prevGameplay,
          cast,
          onPlaySoundRef.current,
          ratio,
        );
      }
      return;
    }

    if (meleeChargeRef.current && meleeChargeSlotRef.current === releasedSlot) {
      const charge = meleeChargeRef.current;
      const ratio = getMeleeChargeRatio(charge);
      meleeChargeRef.current = null;
      meleeChargeSlotRef.current = null;
      const releaseAim =
        liveAim && Math.hypot(liveAim.x, liveAim.y) > 0.01
          ? liveAim
          : charge.aimDir;
      if (Math.abs(releaseAim.x) > 0.05) {
        stateRef.current = {
          ...stateRef.current,
          facing: releaseAim.x > 0 ? 1 : -1,
        };
      }
      const equippedInSlot = getEquippedAbilityInSlot(
        gameplayRef.current,
        releasedSlot,
      );
      if (equippedInSlot?.powerRecipe?.delivery === "melee") {
        const prevGameplay = gameplayRef.current;
        const cast = castLivePower(
          prevGameplay,
          stateRef.current,
          releasedSlot,
          releaseAim,
          world,
          { chargeRatio: ratio },
        );
        gameplayRef.current = cast.gameplay;
        stateRef.current = cast.wanderer;
        playLivePowerCastSounds(
          equippedInSlot,
          prevGameplay,
          cast,
          onPlaySoundRef.current,
          ratio,
        );
        return;
      }
      if (equippedInSlot?.id === DEFAULT_PUNCH_ABILITY.id) {
        const result = requestBasicAttack(
          gameplayRef.current,
          stateRef.current.position,
          releaseAim,
          (pos) =>
            resolveWorldPosition(
              pos,
              getWorldWithClosedRoomDoors(
                world,
                gameplayRef.current.worldFlags,
              ),
              0.42,
              gameplayRef.current.defeatedEncounterIds,
            ),
          {
            dodgeRemainingSeconds: stateRef.current.dodgeRemainingSeconds,
            isDodging: stateRef.current.dodgeRemainingSeconds > 0,
          },
          ratio,
          Math.random,
          getWorldWallSegments(
            getWorldWithClosedRoomDoors(world, gameplayRef.current.worldFlags),
            gameplayRef.current.defeatedEncounterIds,
          ),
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
        playCombatEventSounds(result.events, onPlaySoundRef.current);
      }
    }
  };
  releaseMouseChargeRef.current = releaseMouseCharge;

  /**
   * Mouse up releases held melee/beam charges or channeling bound to the released mouse button.
   * @param event - Mouse release on the world canvas
   */
  const handleMouseUp = (event: React.MouseEvent<HTMLCanvasElement>): void => {
    handlePointerMove(event);
    releaseMouseCharge(event);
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
    hoverScreenRef.current = {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
    if (
      movementAimLockRef.current &&
      hasReaimed(movementAimLockRef.current, hoverScreenRef.current)
    )
      movementAimLockRef.current = null;
    hoverPointRef.current = projectHoverPoint(
      hoverScreenRef.current,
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
      onMouseEnter={handlePointerMove}
      onMouseLeave={clearCursor}
      onMouseMove={handlePointerMove}
      onMouseUp={handleMouseUp}
      ref={canvasRef}
    />
  );
});
