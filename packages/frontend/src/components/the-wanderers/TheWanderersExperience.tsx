"use client";

import {
  type ContentReleaseManifest,
  isServiceError,
  normalizeGameRoomId,
  type WanderersCompactSnapshot,
  type WanderersMetaFlags,
  type WanderersProgressionRecord,
  type WanderersZone,
} from "@resync-game-framework/api";
import {
  Backpack,
  Crown,
  Droplet,
  Heart,
  Home,
  Lock,
  Menu,
  RotateCcw,
  Skull,
  Sparkle,
  Sparkles,
  Wind,
} from "lucide-react";
import Image from "next/image";
import type { CSSProperties } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GameExperienceEntryProps } from "@/components/game-experiences/gameExperienceTypes";
import { useClientServiceCallers } from "@/services/clientServiceCallers";
import { useWanderersRoom } from "@/services/multiplayer/useWanderersRoom";
import {
  collectRelayablePartyCues,
  computePartySoundVolume,
  playCombatEventSounds,
  playEnemyAction,
  playLivePowerCastSounds,
  playMovementCastSound,
  playPartySound,
  playTeammateHitSound,
} from "./audio/combatSounds";
import { useTheWanderersAudio } from "./audio/useTheWanderersAudio";
import {
  ensureAbilityVisualSetsRegistered,
  getAbilityIconSrc,
} from "./data/abilityVisualSet";
import { THE_WANDERERS_AUDIO_IDS } from "./data/audio";
import { ensureBarrierShieldVfxLoaded } from "./data/barrierVisualSet";
import { ensureChargeVfxLoaded } from "./data/chargeVisualSet";
import { ensureEnemyVisualSetsRegistered } from "./data/enemyVisualSet";
import { preloadEvolutionSkillArt } from "./data/evolutionSkillArt";
import { preloadEvolutionVfxImages } from "./data/evolutionVfxSet";
import {
  ensureBranchHeroVisualSetRegistered,
  ensureHeroVisualSetRegistered,
  getHeroPortraitForEvolution,
  getHeroVisualSetForEvolution,
} from "./data/heroVisualSet";
import { ensureMaterialAndTownVisualSetsRegistered } from "./data/materialVisualSet";
import {
  ensureMovementVisualSetsRegistered,
  getMovementIconSrc,
  resolveMovementAbilityIconUrl,
  THE_WANDERERS_MOVEMENT_ICONS,
} from "./data/movementVisualSet";
import { ensureNpcVisualSetsRegistered } from "./data/npcVisualSet";
import { ensurePickupVisualSetsRegistered } from "./data/pickupVisualSet";
import type { AffinityPath } from "./data/regionContent";
import { ensureSwiftWindVfxLoaded } from "./data/swiftVisualSet";
import {
  getFrostTerrainImages,
  getMossrootTerrainImages,
  getSanctumTerrainImages,
  getTowerTerrainImages,
} from "./data/terrainVisualSet";
import {
  ensureWeaponVisualSetsRegistered,
  resolveAbilityWeaponIconUrl,
} from "./data/weaponVisualSet";
import {
  ACTION_BUTTON_INDICES,
  type ActionBindingsConfig,
  type ActionButtonIndex,
  type ActionInputBinding,
  DEFAULT_ACTION_BINDINGS,
  DEFAULT_ACTION_KEYBINDS,
  loadActionBindings,
  rebindActionButton,
  resetActionSlotOrder,
  saveActionBindings,
  swapActionButtonSlots,
} from "./logic/actionBindings";
import { buildAdminRoomTeleportState } from "./logic/adminFloorMap";
import { findActiveBossIntro } from "./logic/bossIntroCutscene";
import { buildWanderersReleaseOverlay } from "./logic/contentStudio";
import type { CoopPartyMember } from "./logic/coopMultiplayer";
import {
  applyCoopRecoverySnapshot,
  applyIncomingCoopFrame,
  type CoopWildsSession,
  createCoopWildsSession,
  extractLocalPlayerRecoveryState,
  getCoopHomeSpawnPoint,
  getCoopOriginSpawnPoint,
  isPerPlayerBossDrop,
  notifyCoopAdminLevelChange,
  projectCoopPartyHud,
  queuePartySound,
  queueTowerVoteEvent,
} from "./logic/coopWildsRuntime";
import {
  type EvolutionBranchFormId,
  getEvolutionTierSpec,
} from "./logic/evolutions";
import {
  createFogOfWar,
  DEFAULT_FOG_REVEAL_RADIUS,
  getExploredPercent,
  revealFogAt,
} from "./logic/fogOfWar";
import type {
  EvolutionLoadoutChoice,
  GameplayState,
} from "./logic/gameplayLoop";
import {
  type ActiveEvolutionTier,
  type AllocatedStats,
  advanceToNextEvolutionMilestone,
  allocateStatPoints,
  castEquippedAbility,
  computeDerivedStats,
  DEFAULT_PUNCH_ABILITY,
  dropCollectedRelic,
  dropStandalonePassive,
  EMPTY_ALLOCATED_STATS,
  ensureEvolutionGemOrbsSpawned,
  getEquippedAbilityInSlot,
  getEquippedMovementAbility,
  getHotbarSlotUnlockLevel,
  getXpForNextLevel,
  HOTBAR_SLOT_INDICES,
  type HotbarSlotIndex,
  INK_NOVA_COOLDOWN_SECONDS,
  INK_NOVA_MANA_COST,
  isHotbarSlotUnlocked,
  requestInkNova,
  resetComboOnDodge,
  revertToPreviousEvolutionMilestone,
  sanitizeWildsSpawnPositions,
  selectEvolutionChoice,
} from "./logic/gameplayLoop";
import type { ToastTarget } from "./logic/gameplayTypes";
import {
  ACTION_ASCEND_TOWER_FLOOR,
  ACTION_ENTER_WILDS,
  ACTION_OPEN_BLACKSMITH,
  ACTION_OPEN_GEMOLOGIST,
  ACTION_OPEN_MERCHANT,
  ACTION_OPEN_ROOM_DOOR,
  ACTION_OPEN_SANCTUM_LOADOUT,
  ACTION_OPEN_STASH,
  ACTION_REPLAY_SUMMIT_LOOKOUT,
  ACTION_RETURN_HOME,
  ascendTowerStaircasePortal,
  createHomeTownGameplayState,
  createWildsGameplayState,
  generateHomeTownWorld,
  getWorldWithClosedRoomDoors,
  HOME_TOWN_CAVE_EXIT_SPAWN,
  HOME_TOWN_SPAWN,
  hydrateActiveRunSnapshot,
  openTowerRoomDoor,
  serializeActiveRunSnapshot,
  syncTowerRoomDoorNpcs,
  WILDS_ORIGIN_SPAWN,
} from "./logic/homeTown";
import {
  type BackpackState,
  consumeBackpackSlot,
  dropBackpackSlot,
  getBackpackState,
  sortBackpack,
} from "./logic/inventory";
import {
  castEquippedMovementAbility,
  castLivePower,
  getEffectiveDodgeConfig,
} from "./logic/livePower";
import {
  addStartingGemInFlags,
  applySanctumMetaLoadout,
  buyFromMerchant,
  craftMetaRecipe,
  removeStartingGemInFlags,
  sellAllTreasuresToMerchant,
  sellContainerSlotToMerchant,
  setStartingRelicInFlags,
  setStartingWeaponInFlags,
  unlockRelicsInFlags,
} from "./logic/metaProgression";
import {
  appendNotification,
  buildToastSignature,
  LIVE_TOAST_DURATION_MS,
  type NotificationRecord,
  pushActiveNotification,
  resolveNotificationBellToggle,
} from "./logic/notifications";
import {
  closeNpcInteraction,
  executeNpcService,
  interactWithNearestNpc,
  openNpcInteraction,
  purchaseNpcShopOffer,
  selectNpcDialogueChoice,
  sellBackpackItemToNpc,
  sellItemToNpc,
  setWorldFlag,
} from "./logic/npc";
import {
  applyOnlineDomainEvents,
  ONLINE_HOTBAR_SLOTS,
} from "./logic/onlineProjection";
import {
  ACTION_ENTER_BRAMBLEWICK,
  ACTION_ENTER_HAVEN_TOWN,
  ACTION_ENTER_OVERWORLD_WILDS,
  attachHavenEastExitNpcs,
  BRAMBLEWICK_SPAWN,
  createBramblewickGameplayState,
  createOverworldWildsGameplayState,
  findTriggeredRoadExit,
  generateBramblewickWorld,
  generateOverworldWildsWorld,
  HAVEN_FROM_WILDS_SPAWN,
  isOverworldUnlocked,
  OVERWORLD_FLAG_LAST_TOWN,
  OVERWORLD_FLAG_SEEN_TOWERS_VISTA,
  OVERWORLD_FLAG_UNLOCKED,
  type OverworldScreen,
  type RoadExitDestination,
  resolveOverworldDeathPenalty,
  WILDS_FROM_BRAMBLEWICK_SPAWN,
  WILDS_FROM_HAVEN_SPAWN,
} from "./logic/overworld";
import {
  advanceStartupPhase,
  confirmStartupDestination,
  createInitialStartupLoadState,
  isStartupBlockingInput,
  resolveStartupDestination,
  STARTUP_LOADING_MIN_MS,
  STARTUP_LOCATE_TIMEOUT_MS,
  STARTUP_REVEAL_DURATION_MS,
  type StartupDestination,
  type StartupLoadPhase,
  type StartupLoadState,
} from "./logic/refreshLoader";
import type { RelicRevealPayload } from "./logic/relicReveal";
import {
  createFreshSaveSlot,
  deleteSaveSlot,
  hasLegacyWanderersProgress,
  hasSaveSlotsStore,
  listSaveSlotSummaries,
  loadSaveSlot,
  readActiveSaveSlotId,
  saveSaveSlot,
  type WanderersSaveSlot,
  type WanderersSaveSlotId,
  writeActiveSaveSlotId,
} from "./logic/saveSlots";
import {
  grantSummitLookoutRewards,
  shouldTriggerSummitLookout,
} from "./logic/summitLookout";
import {
  ACTION_REPLAY_TUTORIAL,
  ACTION_TUTORIAL_EXIT,
  createInitialTutorialState,
  createTutorialGameplayState,
  createTutorialWorld,
  META_FLAG_TUTORIAL_COMPLETED,
  TUTORIAL_SPAWN,
  type TutorialState,
  takeCaveFind,
} from "./logic/tutorial";
import {
  createInitialWandererState,
  DEFAULT_WANDERER_CONFIG,
  DUMMY_CHARACTER_SRC,
  type GridPoint,
  requestDodge,
  setWandererTarget,
  type WandererState,
  type WorldCamera,
} from "./logic/wandererSimulation";
import {
  dropGemFromWeapon,
  dropWeaponFromLoadout,
  moveGemBetweenWeapons,
  moveOrSwapWeaponHotbarSlot,
  type WeaponGemSocketIndex,
} from "./logic/weaponGems";
import {
  canPackStoreGem,
  extractAndInstallGemFromWeaponDrop,
  findNearestWorldPrompt,
  GEAR_INTERACT_RADIUS,
  gearPlacements,
  gearPlacementsForDropGem,
  getGemIdFromBackpackStack,
  type LootAction,
  nearbyGear,
  PACK_DROP_PLACEMENT_ID,
  suggestedTarget,
  takeGear,
  takeGemFromPackToGround,
} from "./logic/weaponGems/loot";
import {
  autoStackToStash,
  collectNearestWorldLoot,
  depositAllToStash,
  HOME_STASH_CAPACITY,
  HOME_STASH_STORAGE_KEY,
  loadContainerFromStorage,
  loadWeaponArsenalFromStorage,
  PACK_STORAGE_KEY,
  saveContainerToStorage,
  saveWeaponArsenalToStorage,
  transferSlotBetweenContainers,
  withdrawAllFromStash,
} from "./logic/wildsLoot";
import {
  generateSketchWorld,
  getRegionName,
  getTowerFloorForX,
  resolveWorldPosition,
} from "./logic/worldMap";
import styles from "./TheWanderersExperience.module.scss";
import { AdminDebugDrawer } from "./views/AdminDebugDrawer";
import { BackpackModal } from "./views/BackpackModal";
import { BoostsPanel } from "./views/BoostsPanel";
import { BossIntroCutsceneOverlay } from "./views/BossIntroCutsceneOverlay";
import { BossLabModal } from "./views/bossLab";
import { CharacterSheetModal } from "./views/CharacterSheetModal";
import { CoopLobbyModal } from "./views/CoopLobbyModal";
import { EnterWildsModal } from "./views/EnterWildsModal";
import { EvolutionChoiceModal } from "./views/EvolutionChoiceModal";
import {
  type ActiveEvolutionCutscene,
  EvolutionCutsceneOverlay,
} from "./views/EvolutionCutsceneOverlay";
import { EnemyLabModal } from "./views/enemyLab";
import {
  GridPlaneCanvas,
  type WandererHudSnapshot,
} from "./views/GridPlaneCanvas";
import { HomeChestModal } from "./views/HomeChestModal";
import {
  CompareFind,
  type FindTarget,
  Journal,
  type PackDropTarget,
  type Page,
} from "./views/Journal";
import { MapTransitionOverlay } from "./views/MapTransitionOverlay";
import { MerchantMarketModal } from "./views/MerchantMarketModal";
import { MetaWorkshopModal } from "./views/MetaWorkshopModal";
import { MiniMap } from "./views/MiniMap";
import { NotificationCenter } from "./views/NotificationCenter";
import { NpcInteractionModal } from "./views/NpcInteractionModal";
import { PauseMenuModal } from "./views/PauseMenuModal";
import { RelicRevealModal } from "./views/RelicRevealModal";
import { ReturnHomeModal } from "./views/ReturnHomeModal";
import {
  SanctumLoadoutModal,
  type SanctumLoadoutTab,
} from "./views/SanctumLoadoutModal";
import { StatusBadgeTray } from "./views/StatusBadgeTray";
import { SummitLookoutCutscene } from "./views/SummitLookoutCutscene";
import { TitleScreen, type TitleScreenSlotEntry } from "./views/TitleScreen";

import { TutorialIntroOverlay } from "./views/TutorialIntroOverlay";
import { TutorialOutroOverlay } from "./views/TutorialOutroOverlay";
import { computeShieldBarSegments } from "./views/vitalBarSegments";
import { WanderersLoadingScreen } from "./views/WanderersLoadingScreen";
import { WeaponForgeModal } from "./views/WeaponForgeModal";

/**
 * Base pixels/unit paired with integer `zoom: 2` (`76px/unit`) following
 * Phaser's `roundPixels` + integer zoom recommendation to keep strokes crisp
 * and frame the character closely inside the sketchbook world.
 */
const BASE_PIXELS_PER_UNIT = 38;
const CAMERA_ZOOM = 2;

const PLAYER_ID_STORAGE_KEY = "the-wanderers:coop-player-id";
const PLAYER_NAME_STORAGE_KEY = "the-wanderers:coop-player-name";
const COOP_ROOM_STORAGE_KEY = "the-wanderers:coop-room-id";
const COOP_LAST_POS_STORAGE_KEY = "the-wanderers:coop-last-pos";

/**
 * Reads a persisted or URL-supplied co-op room code (`?room=...` takes precedence).
 * @returns Normalized room code or `null` if none is present
 */
function readInitialCoopRoomCode(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = normalizeGameRoomId(params.get("room"));
    if (fromUrl) return fromUrl;
    const fromStorage = normalizeGameRoomId(
      window.sessionStorage.getItem(COOP_ROOM_STORAGE_KEY),
    );
    return fromStorage;
  } catch {
    return null;
  }
}

/**
 * Synchronizes the active co-op room code into both `?room=...` and `sessionStorage`.
 * @param roomId - Active room code, or `null` to clear
 */
function syncCoopRoomCodeToUrlAndStorage(roomId: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (roomId) {
      window.sessionStorage.setItem(COOP_ROOM_STORAGE_KEY, roomId);
    } else {
      window.sessionStorage.removeItem(COOP_ROOM_STORAGE_KEY);
      window.sessionStorage.removeItem(COOP_LAST_POS_STORAGE_KEY);
    }
    const url = new URL(window.location.href);
    const current = url.searchParams.get("room");
    if (roomId && current !== roomId) {
      url.searchParams.set("room", roomId);
      window.history.replaceState(window.history.state, "", url.toString());
    } else if (!roomId && current !== null) {
      url.searchParams.delete("room");
      window.history.replaceState(window.history.state, "", url.toString());
    }
  } catch {
    // Ignore restricted history/storage environments.
  }
}

/**
 * Reads a locally cached co-op Tower position for the matching room/run.
 * Haven Town positions are ignored: a run keeps its ID when it enters the
 * Tower, where town coordinates land inside Frostspire Reach.
 * @param roomId - Co-op room code
 * @param runId - Active run identifier
 * @returns Cached position or `null`
 */
function readSavedCoopPosition(
  roomId: string,
  runId: string | null,
): GridPoint | null {
  if (typeof window === "undefined" || !runId) return null;
  try {
    const raw = window.sessionStorage.getItem(COOP_LAST_POS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      roomId?: string;
      runId?: string;
      x?: number;
      y?: number;
      zone?: string;
    };
    if (
      parsed.zone === "wilds" &&
      parsed.roomId === roomId &&
      parsed.runId === runId &&
      typeof parsed.x === "number" &&
      typeof parsed.y === "number" &&
      Number.isFinite(parsed.x) &&
      Number.isFinite(parsed.y)
    ) {
      return { x: parsed.x, y: parsed.y };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Returns a stable browser-persisted player identity for `useMultiplayerRoom`.
 */
function getStablePlayerIdentity(): { id: string; name: string } {
  if (typeof window === "undefined") {
    return { id: "wanderer-ssr", name: "Wanderer" };
  }
  let stored = window.sessionStorage.getItem(PLAYER_ID_STORAGE_KEY);
  if (!stored) {
    stored = `w-${Math.random().toString(36).slice(2, 8)}`;
    window.sessionStorage.setItem(PLAYER_ID_STORAGE_KEY, stored);
  }
  let savedName: string | null = null;
  try {
    savedName = window.localStorage.getItem(PLAYER_NAME_STORAGE_KEY);
  } catch {
    savedName = null;
  }
  const trimmedName = savedName?.trim().slice(0, 40);
  return {
    id: stored,
    name:
      trimmedName && trimmedName.length > 0
        ? trimmedName
        : `Wanderer ${stored.slice(-3).toUpperCase()}`,
  };
}

type CooldownSlotStyle = CSSProperties & {
  "--cooldown-angle": string;
};

/**
 * Builds the default Phaser-style follow camera centered at `center`.
 * @param center - Initial camera world focus
 * @returns Initialized camera configuration
 */
function createInitialCamera(center: GridPoint = { x: 0, y: 0 }): WorldCamera {
  return {
    deadzoneHeight: 38,
    deadzoneWidth: 52,
    lerpX: 0.14,
    lerpY: 0.14,
    pixelsPerUnit: BASE_PIXELS_PER_UNIT,
    roundPixels: true,
    x: center.x,
    y: center.y,
    zoom: CAMERA_ZOOM,
  };
}

/**
 * Creates a fresh manual-control wanderer state at `spawn`.
 * @param bounds - Walkable world bounds
 * @param spawn - Starting world coordinate
 * @returns Starting simulation state with auto-wandering disabled
 */
function createManualStartState(
  bounds: {
    maxX: number;
    maxY: number;
    minX: number;
    minY: number;
  },
  spawn: GridPoint = { x: 0, y: 0 },
): WandererState {
  const base = createInitialWandererState(bounds, DEFAULT_WANDERER_CONFIG);
  return {
    ...base,
    mode: "paused",
    position: { ...spawn },
    target: { ...spawn },
  };
}

/**
 * Converts a current/max pair into a safe percentage in `[0, 100]`.
 * @param value - Current resource value
 * @param max - Resource capacity
 * @returns Clamped percentage
 */
function toPercent(value: number, max: number): number {
  if (max <= 0) return 0;
  return Math.min(100, Math.max(0, (value / max) * 100));
}

/**
 * Builds the default initial HUD snapshot matching a fresh simulation state.
 * @param exploredPercent - Starting explored percentage around spawn
 * @param regionName - Initial region banner label
 * @param position - Initial world position
 * @returns Starting HUD snapshot
 */
function createInitialHud(
  exploredPercent = 8,
  regionName = "Haven Town Square",
  position: GridPoint = HOME_TOWN_SPAWN,
): WandererHudSnapshot {
  const initialGameplay = createHomeTownGameplayState();
  return {
    activity: "idle",
    affinityPath: null,
    allocatedStats: { ...EMPTY_ALLOCATED_STATS },
    attackDamage: initialGameplay.stats.attackDamage,
    boss: null,
    bossIntro: null,
    burnDamagePerSecond: initialGameplay.stats.burnDamagePerSecond,
    canDodge: true,
    characterScale: initialGameplay.stats.characterScale,
    collectedItems: [],
    defense: initialGameplay.stats.defense,
    discoveredLoreIds: [],
    dodgeBuffered: false,
    dodgeCooldownRemaining: 0,
    dodgeReadyFlash: false,
    equippedAbilitySlots: [],
    evolutionTier: 0,
    exploredPercent,
    facing: 1,
    frostBonusDamage: initialGameplay.stats.frostBonusDamage,
    health: DEFAULT_WANDERER_CONFIG.maxHealth,
    inkNovaDamage: initialGameplay.stats.inkNovaDamage,
    leechHealPerHit: initialGameplay.stats.leechHealPerHit,
    level: 1,
    levelUpCelebration: false,
    mana: DEFAULT_WANDERER_CONFIG.maxMana,
    manaRegenPerSecond: initialGameplay.stats.manaRegenPerSecond,
    maxHealth: DEFAULT_WANDERER_CONFIG.maxHealth,
    maxMana: DEFAULT_WANDERER_CONFIG.maxMana,
    moveSpeed: initialGameplay.stats.moveSpeed,
    novaCooldownRemaining: 0,
    pendingEvolutionChoice: false,
    playerHurtFlash: false,
    playerStatuses: [],
    position: { ...position },
    regionName,
    runStats: initialGameplay.runStats,
    runStatus: "playing",
    target: { ...position },
    toast: initialGameplay.toast,
    unlockedAbilities: [],
    unspentStatPoints: 0,
    visualStage: 1,
    xp: 0,
    xpToNextLevel: getXpForNextLevel(1),
  };
}

/**
 * Resolves the visual state token for the Dodge ability slot.
 * @param isOnCooldown - Whether cooldown time remains
 * @param isLowMana - Whether current mana is below dodge cost
 * @param readyFlash - Whether the cooldown just completed
 * @returns Slot `data-state` value
 */
function resolveDodgeSlotState(
  isOnCooldown: boolean,
  isLowMana: boolean,
  readyFlash: boolean,
): "cooldown" | "flash" | "ready" | "unaffordable" {
  if (isOnCooldown) return "cooldown";
  if (isLowMana) return "unaffordable";
  if (readyFlash) return "flash";
  return "ready";
}

/**
 * Formats the accessible label for the Dodge ability button.
 * @param isOnCooldown - Whether cooldown time remains
 * @param cooldownRemaining - Seconds left on cooldown
 * @param isLowMana - Whether current mana is below dodge cost
 * @param manaCost - Dodge mana cost
 * @returns Screen-reader label
 */
function formatDodgeAriaLabel(
  isOnCooldown: boolean,
  cooldownRemaining: number,
  isLowMana: boolean,
  manaCost: number,
  label = "Dodge",
): string {
  if (isOnCooldown) {
    return `${label} recharging, ${cooldownRemaining.toFixed(1)} seconds left`;
  }
  if (isLowMana) {
    return `${label} needs ${manaCost} mana`;
  }
  return `${label}, costs ${manaCost} mana`;
}

/**
 * Extracts a compact 3-letter badge code for a custom movement ability name.
 * @param name - Display name such as `"Move (Blink)"`
 * @returns Uppercase 3-letter code such as `"BLI"`
 */
function formatMovementShortCode(name: string): string {
  const match = /\(([^)]+)\)/.exec(name);
  const label = (match?.[1] ?? name).trim();
  return label.slice(0, 3).toUpperCase();
}

/**
 * Renders the hand-drawn default Dodge icon inside the circular movement button,
 * falling back to a clean Lucide `Wind` glyph if the PNG fails to load.
 */
function DashIcon({ className }: { className?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return <Wind aria-hidden="true" className={className} size={26} />;
  }
  return (
    // biome-ignore lint/performance/noImgElement: crisp local movement HUD icon
    <img
      alt=""
      aria-hidden="true"
      className={className}
      height={36}
      onError={() => setFailed(true)}
      src={getMovementIconSrc("dodge")}
      style={{ objectFit: "contain" }}
      width={36}
    />
  );
}

/** Renders a labeled resource with a trailing spend highlight and optional cost ticks. */
function VitalMeter({
  label,
  value,
  max,
  cost,
  shield = 0,
  shieldRemainingSeconds = 0,
}: {
  label: "Health" | "Mana";
  value: number;
  max: number;
  cost?: number;
  shield?: number;
  shieldRemainingSeconds?: number;
}) {
  const Icon = label === "Health" ? Heart : Droplet;
  const fill = { width: `${toPercent(value, max)}%` };
  const ticks = cost && cost > 0 ? Math.max(0, Math.ceil(max / cost) - 1) : 0;
  const shieldSeg =
    label === "Health"
      ? computeShieldBarSegments(value, max, shield, shieldRemainingSeconds)
      : null;
  const hasShield = shieldSeg !== null && shieldSeg.shieldValue > 0;
  const displayValue =
    hasShield && shieldSeg
      ? Math.floor(value) + shieldSeg.shieldValue
      : Math.floor(value);
  const prevShieldRef = useRef(0);
  const [shieldHit, setShieldHit] = useState(false);

  useEffect(() => {
    if (label !== "Health") return;
    const prev = prevShieldRef.current;
    prevShieldRef.current = shield;
    if (prev > 0 && shield < prev - 0.5) {
      setShieldHit(true);
      const timer = window.setTimeout(() => setShieldHit(false), 220);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [label, shield]);

  return (
    <div
      className={styles.meterRow}
      data-full={value >= max}
      data-resource={label}
      data-shield-hit={shieldHit}
      data-shielded={hasShield}
    >
      <Icon
        aria-hidden="true"
        className={styles.meterIcon}
        fill="currentColor"
        size={21}
      />
      <meter
        aria-label={label}
        className={styles.semanticMeter}
        max={max}
        min={0}
        value={Math.floor(value)}
      />
      <div
        aria-hidden="true"
        className={styles.meterTrack}
        data-shielded={hasShield}
      >
        <div className={styles.spendTrail} style={fill} />
        <div className={styles.meterFill} style={fill} />
        {hasShield && shieldSeg ? (
          <>
            <div
              className={styles.shieldOverlay}
              data-expiring={shieldSeg.expiring}
              data-hit={shieldHit}
              data-overflow={shieldSeg.overflow}
              style={{
                left: `${shieldSeg.shieldLeftPercent}%`,
                width: `${shieldSeg.shieldWidthPercent}%`,
              }}
            />
            <span
              className={styles.shieldSeam}
              data-overflow={shieldSeg.overflow}
              style={{
                left: `${shieldSeg.shieldLeftPercent}%`,
              }}
            />
          </>
        ) : null}
        {Array.from(
          { length: ticks },
          (_, index) => (index + 1) * (cost ?? 0),
        ).map((threshold) => (
          <span
            className={styles.tick}
            key={threshold}
            style={{ left: `${toPercent(threshold, max)}%` }}
          />
        ))}
      </div>
      <span
        aria-hidden="true"
        className={styles.meterValue}
        data-shielded={hasShield}
      >
        {displayValue}
        <small>/{max}</small>
      </span>
    </div>
  );
}

/**
 * Renders a custom HUD icon URL inside an ability slot with clean fallback
 * to the ability's short text code if the URL fails to load.
 */
function AbilitySlotIcon({
  color,
  iconUrl,
  shortCode,
  size = 34,
}: {
  color: string;
  iconUrl?: string;
  shortCode: string;
  size?: number;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (!iconUrl || failedUrl === iconUrl) {
    return (
      <span className={styles.slotShortCode} style={{ color }}>
        {shortCode}
      </span>
    );
  }
  return (
    // biome-ignore lint/performance/noImgElement: dynamic runtime rendition URL from content release
    <img
      alt=""
      aria-hidden="true"
      className={styles.slotGlyph}
      height={size}
      onError={() => setFailedUrl(iconUrl)}
      src={iconUrl}
      style={{ borderRadius: 4, objectFit: "contain" }}
      width={size}
    />
  );
}

/**
 * Entry shell for The Wanderers: an open sketchbook world focused on fluid
 * character feel with a keyboard-triggered Escape menu, clean bottom-left
 * vitals frame, slim bottom-center ability bar, and bottom-right fog-of-war
 * minimap.
 * @param props - Library exit callback triggered from the Escape menu
 * @returns The interactive sketchbook playground
 */
export function TheWanderersExperience({ onExit }: GameExperienceEntryProps) {
  const { clientServiceCallers } = useClientServiceCallers();
  const homeWorld = useMemo(() => generateHomeTownWorld(), []);
  const overworldWildsWorld = useMemo(() => generateOverworldWildsWorld(), []);
  const bramblewickWorld = useMemo(() => generateBramblewickWorld(), []);
  const [overworldUnlocked, setOverworldUnlocked] = useState(false);
  const [overworldScreen, setOverworldScreen] =
    useState<OverworldScreen>("none");
  const overworldScreenRef = useRef<OverworldScreen>("none");
  overworldScreenRef.current = overworldScreen;
  const tutorialWorld = useMemo(() => createTutorialWorld(), []);
  const wildsWorld = useMemo(() => generateSketchWorld(), []);
  const [zone, setZone] = useState<WanderersZone>("home");
  const zoneRef = useRef<WanderersZone>("home");
  zoneRef.current = zone;
  // `useRef(create())` would rebuild the whole game state on every render.
  const [initialTown] = useState(() => ({
    actor: createManualStartState(homeWorld.bounds, HOME_TOWN_SPAWN),
    camera: createInitialCamera(HOME_TOWN_SPAWN),
    fog: createFogOfWar(
      homeWorld.bounds,
      HOME_TOWN_SPAWN,
      DEFAULT_FOG_REVEAL_RADIUS,
    ),
    game: createHomeTownGameplayState(),
  }));
  const stateRef = useRef(initialTown.actor);
  const hudMovementAimRef = useRef<(() => GridPoint) | null>(null);
  const gameplayRef = useRef<GameplayState>(initialTown.game);
  const cameraRef = useRef<WorldCamera>(initialTown.camera);
  const fogRef = useRef(initialTown.fog);
  const progressionRef = useRef<WanderersProgressionRecord | null>(null);
  const progressionHydratedRef = useRef(false);
  const lastSavedSigRef = useRef("");
  const viewportSizeRef = useRef({ height: 720, width: 1280 });
  const [characterSrc] = useState(DUMMY_CHARACTER_SRC);
  const [menuOpen, setMenuOpen] = useState(false);
  const [page, setPage] = useState<Page | null>(null);
  const [journalFocus, setJournalFocus] = useState<ToastTarget | null>(null);
  const [notificationHistory, setNotificationHistory] = useState<
    NotificationRecord[]
  >([]);
  const [activeToasts, setActiveToasts] = useState<NotificationRecord[]>([]);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const notificationSeqRef = useRef(1);
  const lastToastSigRef = useRef<string | null>(null);
  const toastTimersRef = useRef<Map<string, number>>(new Map());
  const activeToastsRef = useRef<NotificationRecord[]>([]);
  const notificationsOpenRef = useRef(false);
  const [findId, setFindId] = useState<string | null>(null);
  const [hasSelectedTarget, setHasSelectedTarget] = useState(false);
  const [dragTarget, setDragTarget] = useState<string | null>(null);
  const [draggingDropGemIndex, setDraggingDropGemIndex] =
    useState<WeaponGemSocketIndex | null>(null);
  const [placed, setPlaced] = useState<{ id?: string; message: string } | null>(
    null,
  );
  const [findTarget, setFindTarget] = useState<FindTarget>({
    slot: 0,
    socket: 0,
    weaponId: "",
  });
  /** Close the journal without accepting any pending find. */
  const closeJournal = useCallback(() => {
    setPage(null);
    setJournalFocus(null);
    setFindId(null);
    setHasSelectedTarget(false);
    setDragTarget(null);
    setDraggingDropGemIndex(null);
    setPlaced(null);
    setBackpackStatusMessage(null);
  }, []);

  const clearActiveToasts = useCallback(() => {
    for (const timer of toastTimersRef.current.values()) {
      window.clearTimeout(timer);
    }
    toastTimersRef.current.clear();
    activeToastsRef.current = [];
    setActiveToasts([]);
  }, []);

  const handleToggleNotifications = useCallback(() => {
    const next = resolveNotificationBellToggle(
      notificationsOpenRef.current,
      activeToastsRef.current.length,
    );
    if (next.clearActiveToasts) {
      clearActiveToasts();
    }
    notificationsOpenRef.current = next.isOpen;
    setNotificationsOpen(next.isOpen);
  }, [clearActiveToasts]);

  const handleCloseNotifications = useCallback(() => {
    clearActiveToasts();
    notificationsOpenRef.current = false;
    setNotificationsOpen(false);
  }, [clearActiveToasts]);

  const handleClearNotifications = useCallback(() => {
    clearActiveToasts();
    setNotificationHistory([]);
    notificationsOpenRef.current = false;
    setNotificationsOpen(false);
  }, [clearActiveToasts]);

  const handleSelectNotification = useCallback(
    (target: ToastTarget) => {
      handleCloseNotifications();
      setFindId(null);
      setHasSelectedTarget(false);
      setDragTarget(null);
      setPlaced(null);
      setJournalFocus({ ...target });
      setPage(target.page);
    },
    [handleCloseNotifications],
  );

  useEffect(() => {
    return () => {
      for (const timer of toastTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      toastTimersRef.current.clear();
    };
  }, []);
  const [evolutionOpen, setEvolutionOpen] = useState(false);
  const [evolutionCutscene, setEvolutionCutscene] =
    useState<ActiveEvolutionCutscene | null>(null);
  const [relicRevealQueue, setRelicRevealQueue] = useState<
    RelicRevealPayload[]
  >([]);
  const activeRelicReveal = relicRevealQueue[0] ?? null;
  const [inspectedEvolutionGemId, setInspectedEvolutionGemId] = useState<
    string | null
  >(null);
  const [coopOpen, setCoopOpen] = useState(false);
  const [debugOpen, setDebugOpen] = useState(false);
  const [enemyLabOpen, setEnemyLabOpen] = useState(false);
  const [bossLabOpen, setBossLabOpen] = useState(false);

  const [backpackStatusMessage, setBackpackStatusMessage] = useState<
    string | null
  >(null);
  const [boostsStatusMessage, setBoostsStatusMessage] = useState<string | null>(
    null,
  );
  const [npcModalOpen, setNpcModalOpen] = useState(false);
  const [chestOpen, setChestOpen] = useState(false);
  const [chestStatusMessage, setChestStatusMessage] = useState<string | null>(
    null,
  );
  const [metaWorkshopMode, setMetaWorkshopMode] = useState<
    "blacksmith" | "gemologist" | null
  >(null);
  const [merchantOpen, setMerchantOpen] = useState(false);
  const [sanctumLoadoutTab, setSanctumLoadoutTab] =
    useState<SanctumLoadoutTab | null>(null);
  const [summitCutsceneState, setSummitCutsceneState] = useState<{
    isReplay: boolean;
  } | null>(null);
  const [mapTransition, setMapTransition] = useState<{
    destination: RoadExitDestination;
    stageText: string;
    visible: boolean;
  } | null>(null);
  const roadTransitionCooldownUntilRef = useRef(0);
  const roadTransitionActiveRef = useRef(false);
  const roadTransitionRunIdRef = useRef(0);
  const mapTransitionTimersRef = useRef<number[]>([]);
  const [metaStatusMessage, setMetaStatusMessage] = useState<string | null>(
    null,
  );
  const [homeStash, setHomeStash] = useState<BackpackState>(() =>
    loadContainerFromStorage(HOME_STASH_STORAGE_KEY, HOME_STASH_CAPACITY),
  );
  const homeStashRef = useRef<BackpackState>(homeStash);
  homeStashRef.current = homeStash;
  const initialActiveSlotIdRef = useRef<WanderersSaveSlotId | null>(null);
  if (
    initialActiveSlotIdRef.current === null &&
    typeof window !== "undefined"
  ) {
    initialActiveSlotIdRef.current = readActiveSaveSlotId();
  }
  const activeSlotIdRef = useRef<WanderersSaveSlotId | null>(
    initialActiveSlotIdRef.current,
  );
  const buildActiveSlotSnapshotRef = useRef<
    | ((
        slotId: WanderersSaveSlotId,
        override?: {
          activeRunSnapshot?: WanderersProgressionRecord["activeRunSnapshot"];
          backpack?: BackpackState;
          currentZone?: WanderersZone;
          homeStash?: BackpackState;
          metaFlags?: WanderersProgressionRecord["metaFlags"];
          metaWallet?: WanderersProgressionRecord["metaWallet"];
          playerX?: number;
          playerY?: number;
          regionName?: string;
          runsCompleted?: number;
          runsStarted?: number;
          weaponArsenal?: GameplayState["weaponArsenal"];
        },
      ) => WanderersSaveSlot)
    | null
  >(null);
  const [saveSlotEntries, setSaveSlotEntries] = useState<
    TitleScreenSlotEntry[]
  >(() => listSaveSlotSummaries());
  const [showTitleScreen, setShowTitleScreen] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    if (readInitialCoopRoomCode() !== null) return false;
    return readActiveSaveSlotId() === null;
  });
  const [tutorialState, setTutorialState] = useState<TutorialState | null>(
    null,
  );
  const [tutorialOutroOpen, setTutorialOutroOpen] = useState(false);
  const tutorialRef = useRef<TutorialState | null>(null);
  const beforeCave = useRef<GameplayState | null>(null);
  const startTutorialRef = useRef<(isReplay: boolean) => void>(() => {});
  const finishTutorialRef = useRef<(greetWithMayor: boolean) => void>(() => {});
  const [enterWildsConfirmOpen, setEnterWildsConfirmOpen] = useState(false);
  const [returnHomeFlow, setReturnHomeFlow] = useState<{
    completed: boolean;
    mode: "confirm" | "transition";
  } | null>(null);
  const [npcStatusMessage, setNpcStatusMessage] = useState<string | null>(null);
  const [, setNpcVersion] = useState(0);
  const [activeRelease] = useState<ContentReleaseManifest | null>(null);
  const releaseOverlay = useMemo(
    () => buildWanderersReleaseOverlay(activeRelease),
    [activeRelease],
  );
  useEffect(() => {
    ensureHeroVisualSetRegistered();
    ensureWeaponVisualSetsRegistered();
    ensureMovementVisualSetsRegistered();
    ensureAbilityVisualSetsRegistered();
    ensurePickupVisualSetsRegistered();
    ensureMaterialAndTownVisualSetsRegistered();
    preloadEvolutionVfxImages();
    ensureEnemyVisualSetsRegistered();
    ensureNpcVisualSetsRegistered();
    ensureBarrierShieldVfxLoaded();
    ensureSwiftWindVfxLoaded();
    ensureChargeVfxLoaded();
  }, []);
  const releaseOverlayRef = useRef(releaseOverlay);
  releaseOverlayRef.current = releaseOverlay;
  const audio = useTheWanderersAudio();
  const [actionBindings, setActionBindings] = useState<ActionBindingsConfig>(
    DEFAULT_ACTION_BINDINGS,
  );
  useEffect(() => {
    setActionBindings(loadActionBindings());
  }, []);
  const handleRebindActionButton = useCallback(
    (buttonIndex: ActionButtonIndex, nextBinding: ActionInputBinding) => {
      setActionBindings((current) => {
        const next: ActionBindingsConfig = {
          ...current,
          keybinds: rebindActionButton(
            current.keybinds,
            buttonIndex,
            nextBinding,
          ),
        };
        saveActionBindings(next);
        return next;
      });
    },
    [],
  );
  const handleResetActionKeybinds = useCallback(() => {
    setActionBindings((current) => {
      const next: ActionBindingsConfig = {
        ...current,
        keybinds: DEFAULT_ACTION_KEYBINDS,
      };
      saveActionBindings(next);
      return next;
    });
  }, []);
  const handleResetActionSlotOrder = useCallback(() => {
    setActionBindings((current) => {
      const next = resetActionSlotOrder(current);
      saveActionBindings(next);
      return next;
    });
  }, []);
  const handleSwapActionButtons = useCallback(
    (fromBtn: ActionButtonIndex, toBtn: ActionButtonIndex) => {
      setActionBindings((current) => {
        const next: ActionBindingsConfig = {
          ...current,
          slotOrder: swapActionButtonSlots(current.slotOrder, fromBtn, toBtn),
        };
        saveActionBindings(next);
        return next;
      });
      audio.playEffect(THE_WANDERERS_AUDIO_IDS.weaponEquip, {
        pitchJitter: 0.04,
        volumeScale: 0.85,
      });
    },
    [audio],
  );
  const [localPlayer, setLocalPlayer] = useState(() =>
    getStablePlayerIdentity(),
  );
  const initialCoopRoomCodeRef = useRef<string | null>(
    readInitialCoopRoomCode(),
  );
  const [startupState, setStartupState] = useState<StartupLoadState>(() =>
    createInitialStartupLoadState(initialCoopRoomCodeRef.current !== null),
  );
  const startupPhaseRef = useRef<StartupLoadPhase>(startupState.phase);
  startupPhaseRef.current = startupState.phase;
  const confirmStartupLocation = useCallback(
    (destination: StartupDestination) => {
      setStartupState((prev) => confirmStartupDestination(prev, destination));
    },
    [],
  );
  const coopAutoJoinPendingRef = useRef<boolean>(
    initialCoopRoomCodeRef.current !== null,
  );
  const coopAutoJoinAttemptedRef = useRef(false);
  const roomRosterRef = useRef<ReadonlyArray<{ id: string; name: string }>>([]);
  const activeRoomIdRef = useRef<string | null>(initialCoopRoomCodeRef.current);
  const localRecoveryPendingRef = useRef(false);
  const activeCoopRunIdRef = useRef<string | null>(null);
  const pendingSoloRecordRef = useRef<WanderersProgressionRecord | null>(null);
  const handlePlayerNameChange = useCallback((rawName: string) => {
    const capped = rawName.slice(0, 40);
    const trimmed = capped.trim();
    setLocalPlayer((prev) =>
      prev.name === capped ? prev : { ...prev, name: capped },
    );
    if (!trimmed) return;
    try {
      window.localStorage.setItem(PLAYER_NAME_STORAGE_KEY, trimmed);
    } catch {
      // Ignore storage errors in private browsing.
    }
    if (coopSessionRef.current) {
      coopSessionRef.current.localPlayerName = trimmed;
    }
  }, []);
  const solo = useRef<{
    actor: WandererState;
    fog: ReturnType<typeof createFogOfWar>;
    game: GameplayState;
    zone: WanderersZone;
  } | null>(null);
  const coopSessionRef = useRef<CoopWildsSession | null>(null);
  const coopTeammatesRef = useRef<CoopPartyMember[]>([]);
  const coopHasLivingRef = useRef(false);
  const coopPartySignatureRef = useRef("");
  const activeCoopSeedRef = useRef<number | undefined>(undefined);
  const coopTowerVotesSigRef = useRef("");
  const [coopTowerVotes, setCoopTowerVotes] = useState<string[]>([]);
  const [coopPartyMembers, setCoopPartyMembers] = useState<CoopPartyMember[]>(
    [],
  );
  const syncCoopTowerVotes = useCallback((votes?: readonly string[]) => {
    const next = votes ? [...votes].sort() : [];
    const sig = next.join(",");
    if (sig === coopTowerVotesSigRef.current) return;
    coopTowerVotesSigRef.current = sig;
    setCoopTowerVotes(next);
  }, []);
  const handleCastCoopTowerVote = useCallback(
    (vote: "cancel" | "enter") => {
      const session = coopSessionRef.current;
      if (!session || zoneRef.current !== "home") return;
      queueTowerVoteEvent(session, vote);
      const next = new Set(
        coopTowerVotesSigRef.current
          ? coopTowerVotesSigRef.current.split(",")
          : [],
      );
      if (vote === "enter") {
        next.add(localPlayer.id);
      } else {
        next.delete(localPlayer.id);
      }
      syncCoopTowerVotes([...next]);
    },
    [localPlayer.id, syncCoopTowerVotes],
  );
  const applyLocalRecoveryFromSnapshot = useCallback(
    (snapshot: WanderersCompactSnapshot) => {
      const targetWorld =
        snapshot.roomState.zone === "home" ? homeWorld : wildsWorld;
      const recovered = extractLocalPlayerRecoveryState(
        snapshot,
        localPlayer.id,
      );
      const hasLiveCoopRecord = Boolean(snapshot.coopPlayers?.[localPlayer.id]);
      const cachedPos =
        snapshot.roomState.zone === "home"
          ? null
          : readSavedCoopPosition(
              activeRoomIdRef.current ?? initialCoopRoomCodeRef.current ?? "",
              snapshot.roomState.runId,
            );
      // Roster positions are server spawn placeholders, not saved locations.
      const candidatePos = hasLiveCoopRecord ? recovered?.position : cachedPos;
      if (candidatePos) {
        const safePos = resolveWorldPosition(
          candidatePos,
          targetWorld,
          0.42,
          gameplayRef.current.defeatedEncounterIds,
        );
        stateRef.current = {
          ...stateRef.current,
          facing: recovered?.facing ?? stateRef.current.facing,
          health:
            recovered && recovered.health > 0
              ? recovered.health
              : stateRef.current.health,
          mana:
            recovered && recovered.mana >= 0
              ? recovered.mana
              : stateRef.current.mana,
          maxHealth:
            recovered && recovered.maxHealth > 0
              ? recovered.maxHealth
              : stateRef.current.maxHealth,
          maxMana:
            recovered && recovered.maxMana > 0
              ? recovered.maxMana
              : stateRef.current.maxMana,
          position: safePos,
          target: safePos,
        };
        fogRef.current = createFogOfWar(
          targetWorld.bounds,
          safePos,
          DEFAULT_FOG_REVEAL_RADIUS,
        );
        cameraRef.current = createInitialCamera(safePos);
      }
      if (recovered?.status === "downed") {
        gameplayRef.current = {
          ...gameplayRef.current,
          runStatus: "downed",
        };
      }
      if (
        recovered?.affinityPath &&
        recovered.evolutionTier > 0 &&
        gameplayRef.current.affinityPath === null
      ) {
        if (recovered.evolutionFormId) {
          ensureBranchHeroVisualSetRegistered(recovered.evolutionFormId);
        }
        let evoGame = selectEvolutionChoice(
          gameplayRef.current,
          recovered.affinityPath,
          stateRef.current.position,
        ).gameplay;
        if (
          recovered.evolutionTier >= 2 &&
          recovered.evolutionFormId &&
          evoGame.evolutionFormId !== recovered.evolutionFormId
        ) {
          evoGame = selectEvolutionChoice(
            evoGame,
            recovered.affinityPath,
            stateRef.current.position,
            recovered.evolutionFormId as EvolutionBranchFormId,
          ).gameplay;
        }
        gameplayRef.current = evoGame;
      }
    },
    [homeWorld, localPlayer.id, wildsWorld],
  );
  const enterOnlineHome = useCallback(
    (
      partySize: number,
      seed?: number,
      seatIndex = 0,
      runId?: string | null,
    ) => {
      solo.current ??= {
        actor: stateRef.current,
        fog: fogRef.current,
        game: gameplayRef.current,
        zone: zoneRef.current,
      };
      const metaFlags = {
        ...(progressionRef.current?.metaFlags ?? {}),
        ...(gameplayRef.current.worldFlags ?? {}),
      };
      const metaWallet = {
        ...(progressionRef.current?.metaWallet ?? {}),
        ...(gameplayRef.current.wallet ?? {}),
      };
      const townGame = createHomeTownGameplayState(
        metaFlags,
        metaWallet,
        progressionRef.current?.runsCompleted ?? 0,
        DEFAULT_WANDERER_CONFIG,
        gameplayRef.current.backpack,
      );
      const spawnPt = getCoopHomeSpawnPoint(seatIndex);
      overworldScreenRef.current = "none";
      setOverworldScreen("none");
      tutorialRef.current = null;
      setTutorialState(null);
      setTutorialOutroOpen(false);
      setEvolutionOpen(false);
      setEvolutionCutscene(null);
      setRelicRevealQueue([]);
      setReturnHomeFlow(null);
      setSummitCutsceneState(null);
      gameplayRef.current = townGame;
      stateRef.current = createManualStartState(homeWorld.bounds, spawnPt);
      coopSessionRef.current = createCoopWildsSession(
        localPlayer.id,
        localPlayer.name,
        townGame,
        Date.now(),
      );
      coopTeammatesRef.current = [];
      coopHasLivingRef.current = partySize > 1;
      coopPartySignatureRef.current = "";
      activeCoopRunIdRef.current = runId ?? null;
      activeCoopSeedRef.current = seed;
      syncCoopTowerVotes([]);
      setCoopPartyMembers([]);
      zoneRef.current = "home";
      setZone("home");
      fogRef.current = createFogOfWar(
        homeWorld.bounds,
        spawnPt,
        DEFAULT_FOG_REVEAL_RADIUS,
      );
      cameraRef.current = createInitialCamera(spawnPt);
    },
    [homeWorld.bounds, localPlayer.id, localPlayer.name, syncCoopTowerVotes],
  );
  const enterOnlineWilds = useCallback(
    (
      partySize: number,
      seed?: number,
      seatIndex = 0,
      runId?: string | null,
    ) => {
      solo.current ??= {
        actor: stateRef.current,
        fog: fogRef.current,
        game: gameplayRef.current,
        zone: zoneRef.current,
      };
      const metaFlags = {
        ...(progressionRef.current?.metaFlags ?? {}),
        ...(gameplayRef.current.worldFlags ?? {}),
      };
      const metaWallet = {
        ...(progressionRef.current?.metaWallet ?? {}),
        ...(gameplayRef.current.wallet ?? {}),
      };
      const nextGame = sanitizeWildsSpawnPositions(
        createWildsGameplayState(
          Math.max(1, partySize),
          releaseOverlayRef.current,
          metaFlags,
          metaWallet,
          DEFAULT_WANDERER_CONFIG,
          gameplayRef.current.backpack,
          seed,
        ),
        wildsWorld,
      );
      saveWeaponArsenalToStorage(undefined);
      handleResetActionSlotOrder();
      const spawnPt = getCoopOriginSpawnPoint(seatIndex);
      overworldScreenRef.current = "none";
      setOverworldScreen("none");
      tutorialRef.current = null;
      setTutorialState(null);
      setTutorialOutroOpen(false);
      setEvolutionOpen(false);
      setEvolutionCutscene(null);
      setRelicRevealQueue([]);
      setReturnHomeFlow(null);
      setSummitCutsceneState(null);
      gameplayRef.current = nextGame;
      stateRef.current = {
        ...createManualStartState(wildsWorld.bounds, spawnPt),
        health: nextGame.stats.maxHealth,
        mana: nextGame.stats.maxMana,
        maxHealth: nextGame.stats.maxHealth,
        maxMana: nextGame.stats.maxMana,
      };
      coopSessionRef.current = createCoopWildsSession(
        localPlayer.id,
        localPlayer.name,
        nextGame,
        Date.now(),
      );
      coopTeammatesRef.current = [];
      coopHasLivingRef.current = partySize > 1;
      coopPartySignatureRef.current = "";
      activeCoopRunIdRef.current = runId ?? null;
      activeCoopSeedRef.current = seed;
      syncCoopTowerVotes([]);
      setCoopPartyMembers([]);
      zoneRef.current = "wilds";
      setZone("wilds");
      fogRef.current = createFogOfWar(
        wildsWorld.bounds,
        spawnPt,
        DEFAULT_FOG_REVEAL_RADIUS,
      );
      cameraRef.current = createInitialCamera(spawnPt);
    },
    [
      handleResetActionSlotOrder,
      localPlayer.id,
      localPlayer.name,
      syncCoopTowerVotes,
      wildsWorld,
    ],
  );
  const isHostRef = useRef(false);
  const multiplayer = useWanderersRoom({
    onCoopFrame: (frame) => {
      const session = coopSessionRef.current;
      if (!session) return;
      if (frame.towerVotePlayerIds !== undefined) {
        syncCoopTowerVotes(frame.towerVotePlayerIds);
      }
      if (frame.zone === "wilds" && zoneRef.current === "home") {
        const roster = roomRosterRef.current;
        const partySize = Math.max(1, frame.partySize ?? roster.length);
        const seatIndex = Math.max(
          0,
          roster.findIndex((p) => p.id === localPlayer.id),
        );
        enterOnlineWilds(
          partySize,
          activeCoopSeedRef.current,
          seatIndex,
          activeCoopRunIdRef.current,
        );
        setEnterWildsConfirmOpen(false);
        setChestOpen(false);
        setNpcModalOpen(false);
        setNpcStatusMessage(null);
        setSanctumLoadoutTab(null);
        setMetaWorkshopMode(null);
        setMerchantOpen(false);
        setMetaStatusMessage(null);
        closeJournal();
        audio.playEffect(THE_WANDERERS_AUDIO_IDS.waypoint, {
          pitchJitter: 0.03,
          volumeScale: 0.9,
        });
        return;
      }
      const inHomeTown = zoneRef.current === "home";
      const prevGame = gameplayRef.current;
      const prevHealth = stateRef.current.health;
      const prevRunStatus = prevGame.runStatus;
      const prevLevel = prevGame.level;
      const prevItemsLen = prevGame.collectedItems.length;
      const prevBackpack = prevGame.backpack;
      const prevEffectsLen = prevGame.activeEffects.length;
      const prevPeerActivity =
        frame.player.id !== localPlayer.id
          ? session.remotePlayers[frame.player.id]?.state.activity
          : undefined;
      const freshEvents = inHomeTown
        ? []
        : frame.events.filter(
            (ev) => !session.processedEventSet.has(ev.eventId),
          );
      const alreadyCreditedKills = new Set<string>();
      for (const ev of freshEvents) {
        if (
          ev.kind === "enemy-killed" &&
          session.creditedEnemyKills.has(ev.enemyId)
        ) {
          alreadyCreditedKills.add(ev.enemyId);
        }
      }
      const applied = applyIncomingCoopFrame(
        session,
        prevGame,
        stateRef.current,
        frame,
        isHostRef.current,
        (pt) =>
          resolveWorldPosition(
            pt,
            inHomeTown
              ? homeWorld
              : getWorldWithClosedRoomDoors(wildsWorld, prevGame.worldFlags),
            0.42,
            prevGame.defeatedEncounterIds,
          ),
        performance.now(),
        inHomeTown,
      );
      gameplayRef.current = applied.gameplay;
      stateRef.current = applied.wanderer;
      if (!inHomeTown) {
        const listener = stateRef.current.position;
        let teammateRevivedVolume: number | null = null;
        for (const ev of freshEvents) {
          if (ev.kind === "enemy-action" && !isHostRef.current) {
            playEnemyAction(ev, listener, audio.playEffect);
          } else if (ev.kind === "party-sound" || ev.kind === "vfx-cast") {
            playPartySound(ev, listener, audio.playEffect);
          } else if (ev.kind === "enemy-killed") {
            if (!alreadyCreditedKills.has(ev.enemyId)) {
              playPartySound(ev, listener, audio.playEffect);
            }
          } else if (
            ev.kind === "damage-enemy" &&
            ev.attackerId !== localPlayer.id
          ) {
            const struck = prevGame.enemies.find((e) => e.id === ev.enemyId);
            if (struck) {
              playTeammateHitSound(
                struck,
                Boolean(ev.isCrit),
                listener,
                audio.playEffect,
              );
            }
          } else if (
            ev.kind === "player-revived" &&
            ev.targetPlayerId !== localPlayer.id
          ) {
            const targetPeer = session.remotePlayers[ev.targetPlayerId];
            teammateRevivedVolume = computePartySoundVolume(
              targetPeer?.state.position,
              listener,
              0.7,
              26,
            );
          }
        }
        if (applied.wanderer.health < prevHealth) {
          audio.playEffect(THE_WANDERERS_AUDIO_IDS.playerHurt, {
            pitchJitter: 0.06,
          });
        }
        if (applied.gameplay.level > prevLevel) {
          audio.playEffect(THE_WANDERERS_AUDIO_IDS.levelUp, {
            pitchJitter: 0.02,
            volumeScale: 1,
          });
        } else if (
          prevRunStatus === "downed" &&
          applied.gameplay.runStatus === "playing"
        ) {
          audio.playEffect(THE_WANDERERS_AUDIO_IDS.levelUp, {
            pitchJitter: 0.03,
          });
        } else if (teammateRevivedVolume !== null) {
          audio.playEffect(THE_WANDERERS_AUDIO_IDS.levelUp, {
            pitchJitter: 0.03,
            remote: true,
            volumeScale: teammateRevivedVolume,
          });
        }
        const sharedPickupAdded =
          applied.gameplay.collectedItems.length > prevItemsLen ||
          applied.gameplay.backpack !== prevBackpack;
        if (sharedPickupAdded) {
          audio.playEffect(THE_WANDERERS_AUDIO_IDS.itemPickup, {
            pitchJitter: 0.06,
            remote: true,
            volumeScale: 0.72,
          });
        }
        if (applied.gameplay.activeEffects.length > prevEffectsLen) {
          const evoFx = applied.gameplay.activeEffects
            .slice(prevEffectsLen)
            .find((eff) => eff.id.startsWith("coop-evo-"));
          const evoVol = evoFx
            ? computePartySoundVolume(evoFx.origin, listener, 0.75, 26)
            : null;
          if (evoVol !== null) {
            audio.playEffect(THE_WANDERERS_AUDIO_IDS.levelUp, {
              pitchJitter: 0.03,
              remote: true,
              volumeScale: evoVol,
            });
          }
        }
        if (
          frame.player.id !== localPlayer.id &&
          prevPeerActivity !== undefined &&
          prevPeerActivity !== "dodging" &&
          frame.player.activity === "dodging"
        ) {
          const dodgeVol = computePartySoundVolume(
            frame.player.position,
            listener,
          );
          if (dodgeVol !== null) {
            audio.playEffect(THE_WANDERERS_AUDIO_IDS.dodge, {
              pitchJitter: 0.06,
              remote: true,
              volumeScale: dodgeVol,
            });
          }
        }
      }
      // Peers send dozens of frames per second; only re-render the shell when
      // something the party strip shows has changed.
      const party = projectCoopPartyHud(
        session,
        coopTeammatesRef.current,
        roomRosterRef.current,
      );
      if (party.signature !== coopPartySignatureRef.current) {
        coopPartySignatureRef.current = party.signature;
        setCoopPartyMembers(party.members);
      }
    },
    onEvents: (events) => {
      if (coopSessionRef.current) return;
      const remoteEvents = events.filter((ev) => ev.actorId !== localPlayer.id);
      if (remoteEvents.length === 0) return;
      gameplayRef.current = applyOnlineDomainEvents(
        gameplayRef.current,
        remoteEvents,
        localPlayer.id,
      );
    },
    onRoomChanged: (room) => {
      roomRosterRef.current = room?.players ?? [];
      activeRoomIdRef.current = room?.id ?? null;
      if (room) {
        if (tutorialRef.current) {
          tutorialRef.current = null;
          setTutorialState(null);
          setTutorialOutroOpen(false);
        }
        syncCoopRoomCodeToUrlAndStorage(room.id);
        const activeIds = new Set(room.players.map((p) => p.id));
        setCoopPartyMembers((prev) =>
          prev.every((m) => activeIds.has(m.id))
            ? prev
            : prev.filter((m) => activeIds.has(m.id)),
        );
        return;
      }
      syncCoopRoomCodeToUrlAndStorage(null);
      const hadActiveCoopRun = Boolean(coopSessionRef.current);
      const saved = solo.current;
      solo.current = null;
      coopSessionRef.current = null;
      coopTeammatesRef.current = [];
      coopHasLivingRef.current = false;
      coopPartySignatureRef.current = "";
      activeCoopRunIdRef.current = null;
      activeCoopSeedRef.current = undefined;
      localRecoveryPendingRef.current = false;
      syncCoopTowerVotes([]);
      setCoopPartyMembers([]);

      if (hadActiveCoopRun) {
        const coopGame = gameplayRef.current;
        const wasInWilds = zoneRef.current === "wilds";
        const metaFlags = unlockRelicsInFlags(
          {
            ...(progressionRef.current?.metaFlags ?? {}),
            ...(coopGame.worldFlags ?? {}),
          },
          wasInWilds ? coopGame.collectedItems.map((i) => i.id) : [],
        );
        const metaWallet = {
          ...(progressionRef.current?.metaWallet ?? {}),
          ...(coopGame.wallet ?? {}),
        };
        const completed = coopGame.runStatus === "victory";
        const nextRunsCompleted =
          (progressionRef.current?.runsCompleted ?? 0) + (completed ? 1 : 0);
        const townGameplay = createHomeTownGameplayState(
          metaFlags,
          metaWallet,
          nextRunsCompleted,
          DEFAULT_WANDERER_CONFIG,
          coopGame.backpack,
        );
        if (townGameplay.backpack) {
          saveContainerToStorage(PACK_STORAGE_KEY, townGameplay.backpack);
        }
        saveWeaponArsenalToStorage(undefined);
        handleResetActionSlotOrder();
        gameplayRef.current = townGameplay;
        stateRef.current = createManualStartState(
          homeWorld.bounds,
          HOME_TOWN_SPAWN,
        );
        fogRef.current = createFogOfWar(
          homeWorld.bounds,
          HOME_TOWN_SPAWN,
          DEFAULT_FOG_REVEAL_RADIUS,
        );
        zoneRef.current = "home";
        setZone("home");
        cameraRef.current = createInitialCamera(HOME_TOWN_SPAWN);
        if (activeSlotIdRef.current && buildActiveSlotSnapshotRef.current) {
          const slotSnapshot = buildActiveSlotSnapshotRef.current(
            activeSlotIdRef.current,
            {
              activeRunSnapshot: null,
              backpack: townGameplay.backpack,
              currentZone: "home",
              metaFlags,
              metaWallet,
              playerX: HOME_TOWN_SPAWN.x,
              playerY: HOME_TOWN_SPAWN.y,
              regionName: "Haven Town Square",
              runsCompleted: nextRunsCompleted,
              weaponArsenal: undefined,
            },
          );
          saveSaveSlot(slotSnapshot);
          progressionRef.current = slotSnapshot.progression;
        }
        void clientServiceCallers.wanderersProgression
          .returnHome({
            bossesDefeated: coopGame.runStats.bossDefeated ? 1 : 0,
            completed,
            enemiesDefeated: coopGame.runStats.enemiesDefeated,
            homeSpawnX: HOME_TOWN_SPAWN.x,
            homeSpawnY: HOME_TOWN_SPAWN.y,
            levelReached: coopGame.level,
            metaFlags,
            metaWallet,
          })
          .then((res) => {
            if (!isServiceError(res) && !activeSlotIdRef.current) {
              progressionRef.current = res;
            }
          });
        return;
      }

      if (!saved) return;
      gameplayRef.current = saved.game;
      stateRef.current = saved.actor;
      fogRef.current = saved.fog;
      zoneRef.current = saved.zone;
      setZone(saved.zone);
      cameraRef.current = createInitialCamera(saved.actor.position);
    },
    onRunStarted: (snapshot) => {
      const nextRunId = snapshot?.roomState.runId ?? null;
      const targetZone: WanderersZone = snapshot?.roomState.zone ?? "wilds";
      syncCoopTowerVotes(snapshot?.roomState.towerVotePlayerIds ?? []);
      const alreadyInitialized =
        coopSessionRef.current !== null &&
        nextRunId !== null &&
        activeCoopRunIdRef.current === nextRunId &&
        zoneRef.current === targetZone;
      if (!alreadyInitialized) {
        const memberIds = Object.keys(snapshot?.roomState.members ?? {});
        const partySize = Math.max(
          1,
          snapshot?.roomState.partySize ?? memberIds.length,
        );
        const seatIndex = Math.max(0, memberIds.indexOf(localPlayer.id));
        localRecoveryPendingRef.current = false;
        if (targetZone === "home") {
          enterOnlineHome(
            partySize,
            snapshot?.roomState.seed,
            seatIndex,
            nextRunId,
          );
          if (snapshot?.coopPlayers?.[localPlayer.id]) {
            applyLocalRecoveryFromSnapshot(snapshot);
          }
        } else {
          enterOnlineWilds(
            partySize,
            snapshot?.roomState.seed,
            seatIndex,
            nextRunId,
          );
          if (snapshot && coopSessionRef.current) {
            gameplayRef.current = applyCoopRecoverySnapshot(
              coopSessionRef.current,
              gameplayRef.current,
              snapshot,
              isHostRef.current,
            );
            if (snapshot.coopPlayers?.[localPlayer.id]) {
              applyLocalRecoveryFromSnapshot(snapshot);
            }
          }
        }
      }
      setEnterWildsConfirmOpen(false);
      setCoopOpen(false);
      setMenuOpen(false);
      setDebugOpen(false);
      closeJournal();
      setBackpackStatusMessage(null);
      setNpcModalOpen(false);
      setNpcStatusMessage(null);
    },
    onSnapshot: (snapshot) => {
      if (snapshot.roomState.mode !== "coop-wilds") return;
      const nextRunId = snapshot.roomState.runId ?? null;
      const targetZone: WanderersZone = snapshot.roomState.zone ?? "wilds";
      syncCoopTowerVotes(snapshot.roomState.towerVotePlayerIds ?? []);
      const zoneChanged = zoneRef.current !== targetZone;
      const shouldRecoverLocal =
        !coopSessionRef.current ||
        localRecoveryPendingRef.current ||
        zoneChanged ||
        (nextRunId !== null && activeCoopRunIdRef.current !== nextRunId);
      if (
        !coopSessionRef.current ||
        zoneChanged ||
        (nextRunId !== null && activeCoopRunIdRef.current !== nextRunId)
      ) {
        const memberIds = Object.keys(snapshot.roomState.members);
        const seatIndex = Math.max(0, memberIds.indexOf(localPlayer.id));
        if (targetZone === "home") {
          enterOnlineHome(
            Math.max(1, snapshot.roomState.partySize ?? memberIds.length),
            snapshot.roomState.seed,
            seatIndex,
            nextRunId,
          );
        } else {
          enterOnlineWilds(
            Math.max(1, snapshot.roomState.partySize ?? memberIds.length),
            snapshot.roomState.seed,
            seatIndex,
            nextRunId,
          );
          setEnterWildsConfirmOpen(false);
          setChestOpen(false);
          setNpcModalOpen(false);
          setNpcStatusMessage(null);
          setSanctumLoadoutTab(null);
          setMetaWorkshopMode(null);
          setMerchantOpen(false);
          setMetaStatusMessage(null);
          closeJournal();
        }
      }
      if (coopSessionRef.current) {
        if (targetZone === "wilds") {
          gameplayRef.current = applyCoopRecoverySnapshot(
            coopSessionRef.current,
            gameplayRef.current,
            snapshot,
            isHostRef.current,
          );
        }
        if (shouldRecoverLocal) {
          localRecoveryPendingRef.current = false;
          if (
            snapshot.coopPlayers?.[localPlayer.id] ||
            targetZone === "wilds"
          ) {
            applyLocalRecoveryFromSnapshot(snapshot);
          }
        }
        const regionName =
          targetZone === "home"
            ? "Haven Town Square"
            : getRegionName(stateRef.current.position, wildsWorld);
        confirmStartupLocation(
          resolveStartupDestination({
            isCoop: true,
            position: stateRef.current.position,
            regionName,
            zone: targetZone,
          }),
        );
      }
    },
    onStateReconciled: (net) => {
      const room = net.roomState;
      if (!room?.runId) return;
      const targetZone: WanderersZone = room.zone ?? "wilds";
      syncCoopTowerVotes(room.towerVotePlayerIds ?? []);
      if (
        !coopSessionRef.current ||
        zoneRef.current !== targetZone ||
        activeCoopRunIdRef.current !== room.runId
      ) {
        // `onStateReconciled` often arrives before `onSnapshot` after refresh;
        // mark local recovery pending so the incoming snapshot restores saved position.
        localRecoveryPendingRef.current = true;
        const memberIds = Object.keys(room.members);
        const seatIndex = Math.max(0, memberIds.indexOf(localPlayer.id));
        if (targetZone === "home") {
          enterOnlineHome(
            Math.max(1, room.partySize ?? memberIds.length),
            room.seed,
            seatIndex,
            room.runId,
          );
        } else {
          enterOnlineWilds(
            Math.max(1, room.partySize ?? memberIds.length),
            room.seed,
            seatIndex,
            room.runId,
          );
        }
      }
      if (room.phase === "wiped" && gameplayRef.current.runStatus !== "dead") {
        gameplayRef.current = { ...gameplayRef.current, runStatus: "dead" };
      }
    },
    player: localPlayer,
  });
  isHostRef.current = multiplayer.isHost;

  const buildCheckpointSignature = useCallback((): string => {
    const g = gameplayRef.current;
    const s = stateRef.current;
    const weaponSig = (g.weaponArsenal?.weapons ?? [])
      .map(
        (w) =>
          `${w.instanceId}:${w.baseId}@${w.equippedSlot ?? "-"}[${w.sockets.map((sk) => sk?.gemId ?? "").join(",")}]`,
      )
      .join(";");
    const dropsSig = [
      (g.weaponPickups ?? [])
        .map((w) => `${w.id}[${(w.preInstalledGemIds ?? []).join(",")}]`)
        .join(","),
      (g.gemPickups ?? []).map((gem) => gem.id).join(","),
      (g.lootPickups ?? []).map((l) => `${l.id}:${l.quantity}`).join(","),
    ].join(";");
    return [
      zoneRef.current,
      Math.round(s.position.x * 2),
      Math.round(s.position.y * 2),
      Math.round(s.health),
      Math.round(s.mana),
      g.level,
      g.xp,
      g.unspentStatPoints,
      `${g.allocatedStats.health},${g.allocatedStats.mana},${g.allocatedStats.defense},${g.allocatedStats.attack},${g.allocatedStats.speed}`,
      g.enemies.length,
      g.collectedItems.length,
      g.discoveredLoreIds.length,
      g.affinityPath ?? "",
      g.evolutionTier ?? 0,
      weaponSig,
      dropsSig,
      g.runStatus,
      JSON.stringify(g.worldFlags ?? {}),
    ].join("|");
  }, []);

  const applySoloProgressionRecord = useCallback(
    (
      record: WanderersProgressionRecord,
      overrides?: {
        backpack?: BackpackState;
        weaponArsenal?: GameplayState["weaponArsenal"];
      },
    ) => {
      const savedPack =
        overrides?.backpack ?? loadContainerFromStorage(PACK_STORAGE_KEY, 12);
      const savedArsenal =
        overrides && "weaponArsenal" in overrides
          ? overrides.weaponArsenal
          : loadWeaponArsenalFromStorage();
      const preservedPack = overrides?.backpack
        ? overrides.backpack
        : savedPack.slots.some((s) => s !== null)
          ? savedPack
          : gameplayRef.current.backpack;
      const preservedArsenal =
        overrides && "weaponArsenal" in overrides
          ? overrides.weaponArsenal
          : (savedArsenal ?? gameplayRef.current.weaponArsenal);

      if (record.currentZone === "wilds") {
        const baseWilds = sanitizeWildsSpawnPositions(
          createWildsGameplayState(
            1,
            releaseOverlayRef.current,
            record.metaFlags,
            record.metaWallet,
            DEFAULT_WANDERER_CONFIG,
            preservedPack,
            record.activeRunSnapshot?.wildsSeed,
            preservedArsenal,
          ),
          wildsWorld,
        );
        const baseWanderer = createManualStartState(
          wildsWorld.bounds,
          WILDS_ORIGIN_SPAWN,
        );
        if (record.activeRunSnapshot) {
          const restored = hydrateActiveRunSnapshot(
            record.activeRunSnapshot,
            baseWilds,
            baseWanderer,
            wildsWorld.bounds,
          );
          gameplayRef.current = restored.gameplay;
          stateRef.current = restored.wanderer;
          fogRef.current = restored.fog;
          cameraRef.current = createInitialCamera(restored.wanderer.position);
        } else {
          const safePos = resolveWorldPosition(
            { x: record.playerX, y: record.playerY },
            wildsWorld,
          );
          gameplayRef.current = baseWilds;
          stateRef.current = createManualStartState(wildsWorld.bounds, safePos);
          fogRef.current = createFogOfWar(
            wildsWorld.bounds,
            safePos,
            DEFAULT_FOG_REVEAL_RADIUS,
          );
          cameraRef.current = createInitialCamera(safePos);
        }
        if (gameplayRef.current.evolutionFormId) {
          ensureBranchHeroVisualSetRegistered(
            gameplayRef.current.evolutionFormId,
          );
        }
        gameplayRef.current = syncTowerRoomDoorNpcs(gameplayRef.current);
        const restoredRegionName = getRegionName(
          stateRef.current.position,
          wildsWorld,
        );
        zoneRef.current = "wilds";
        setZone("wilds");
        setHud(
          createInitialHud(
            getExploredPercent(fogRef.current),
            restoredRegionName,
            stateRef.current.position,
          ),
        );
        confirmStartupLocation(
          resolveStartupDestination({
            isCoop: false,
            position: stateRef.current.position,
            regionName: restoredRegionName,
            zone: "wilds",
          }),
        );
      } else {
        const unlocked = isOverworldUnlocked(
          record.metaFlags,
          record.runsCompleted,
        );
        setOverworldUnlocked(unlocked);
        overworldScreenRef.current = "none";
        setOverworldScreen("none");
        const safeHomePos = resolveWorldPosition(
          { x: record.playerX, y: record.playerY },
          homeWorld,
        );
        const baseHomeGameplay = createHomeTownGameplayState(
          record.metaFlags,
          record.metaWallet,
          record.runsCompleted,
          DEFAULT_WANDERER_CONFIG,
          preservedPack,
        );
        gameplayRef.current = unlocked
          ? attachHavenEastExitNpcs(baseHomeGameplay)
          : baseHomeGameplay;
        saveWeaponArsenalToStorage(undefined);
        handleResetActionSlotOrder();
        stateRef.current = createManualStartState(
          homeWorld.bounds,
          safeHomePos,
        );
        fogRef.current = createFogOfWar(
          homeWorld.bounds,
          safeHomePos,
          DEFAULT_FOG_REVEAL_RADIUS,
        );
        cameraRef.current = createInitialCamera(safeHomePos);
        zoneRef.current = "home";
        setZone("home");
        setHud(
          createInitialHud(
            getExploredPercent(fogRef.current),
            "Haven Town Square",
            safeHomePos,
          ),
        );
        confirmStartupLocation(
          resolveStartupDestination({
            isCoop: false,
            position: safeHomePos,
            regionName: "Haven Town Square",
            zone: "home",
          }),
        );
      }

      progressionHydratedRef.current = true;
      lastSavedSigRef.current = buildCheckpointSignature();
    },
    [
      buildCheckpointSignature,
      confirmStartupLocation,
      handleResetActionSlotOrder,
      homeWorld,
      wildsWorld,
    ],
  );

  // Automatically rejoin a co-op room from `?room=...` or sessionStorage after refresh
  useEffect(() => {
    const code = initialCoopRoomCodeRef.current;
    if (!code || coopAutoJoinAttemptedRef.current) return;

    const releaseToSolo = () => {
      if (!coopAutoJoinPendingRef.current) return;
      coopAutoJoinPendingRef.current = false;
      const deferred = pendingSoloRecordRef.current;
      pendingSoloRecordRef.current = null;
      if (!coopSessionRef.current && deferred) {
        applySoloProgressionRecord(deferred);
      } else if (progressionHydratedRef.current) {
        confirmStartupLocation(
          resolveStartupDestination({
            isCoop: false,
            position: stateRef.current.position,
            regionName: "Haven Town Square",
            zone: "home",
          }),
        );
      } else {
        progressionHydratedRef.current = true;
      }
    };

    if (multiplayer.status !== "connected") {
      // Avoid stalling solo hydration indefinitely when the socket is unreachable.
      const timeout = window.setTimeout(() => {
        if (!coopAutoJoinAttemptedRef.current) {
          releaseToSolo();
        }
      }, 4000);
      return () => window.clearTimeout(timeout);
    }

    coopAutoJoinAttemptedRef.current = true;
    void multiplayer.joinRoom(code).then((result) => {
      if (!result.ok) {
        syncCoopRoomCodeToUrlAndStorage(null);
        releaseToSolo();
        return;
      }
      coopAutoJoinPendingRef.current = false;
      pendingSoloRecordRef.current = null;
      // If the joined room is in the Haven Town lobby (no active Wilds run),
      // confirm Haven Town after a brief beat for any in-flight run snapshot.
      window.setTimeout(() => {
        if (startupPhaseRef.current === "locating" && !coopSessionRef.current) {
          confirmStartupLocation(
            resolveStartupDestination({
              isCoop: true,
              position: stateRef.current.position,
              regionName: "Haven Town Square",
              zone: "home",
            }),
          );
        }
      }, 220);
    });
  }, [
    applySoloProgressionRecord,
    confirmStartupLocation,
    multiplayer.joinRoom,
    multiplayer.status,
  ]);

  // Persist last local co-op position on refresh/unload as a fast local recovery fallback
  useEffect(() => {
    const savePos = () => {
      const roomId = multiplayer.room?.id;
      const runId = multiplayer.serverState?.runId;
      if (!roomId || !runId || !coopSessionRef.current) return;
      try {
        window.sessionStorage.setItem(
          COOP_LAST_POS_STORAGE_KEY,
          JSON.stringify({
            roomId,
            runId,
            x: stateRef.current.position.x,
            y: stateRef.current.position.y,
            zone: zoneRef.current,
          }),
        );
      } catch {
        // Ignore storage errors.
      }
    };
    const timer = window.setInterval(savePos, 1500);
    window.addEventListener("beforeunload", savePos);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("beforeunload", savePos);
    };
  }, [multiplayer.room?.id, multiplayer.serverState?.runId]);
  const activeTeammatesRef = coopSessionRef.current
    ? coopTeammatesRef
    : multiplayer.teammatesRef;
  const activeHasLivingRef = coopSessionRef.current
    ? coopHasLivingRef
    : multiplayer.hasLivingTeammatesRef;
  const online =
    multiplayer.isOnlineRoom && multiplayer.serverState?.runId
      ? multiplayer
      : undefined;
  const world = tutorialState
    ? tutorialWorld
    : overworldScreen === "wilds"
      ? overworldWildsWorld
      : overworldScreen === "bramblewick"
        ? bramblewickWorld
        : zone === "wilds"
          ? wildsWorld
          : homeWorld;
  const [hud, setHud] = useState<WandererHudSnapshot>(() =>
    createInitialHud(
      getExploredPercent(fogRef.current),
      "Haven Town Square",
      HOME_TOWN_SPAWN,
    ),
  );
  useEffect(() => {
    if (startupState.phase === "locating") return;
    audio.setMusicRegion(hud.regionName);
  }, [audio.setMusicRegion, hud.regionName, startupState.phase]);

  // Startup / refresh loading curtain lifecycle:
  // 1) Guard against stalled network while locating
  // 2) Warm destination terrain/sprites & let canvas + HUD paint 2 settled frames
  // 3) Crossfade out smoothly and unmount
  useEffect(() => {
    if (startupState.phase === "locating") {
      const timeout = window.setTimeout(() => {
        const currentZone = zoneRef.current;
        const currentWorld = currentZone === "wilds" ? wildsWorld : homeWorld;
        const currentRegion =
          currentZone === "wilds"
            ? getRegionName(stateRef.current.position, currentWorld)
            : "Haven Town Square";
        confirmStartupLocation(
          resolveStartupDestination({
            isCoop: Boolean(coopSessionRef.current),
            position: stateRef.current.position,
            regionName: currentRegion,
            zone: currentZone,
          }),
        );
      }, STARTUP_LOCATE_TIMEOUT_MS);
      return () => window.clearTimeout(timeout);
    }

    if (startupState.phase === "loading") {
      if (startupState.destination?.zone === "wilds") {
        getTowerTerrainImages();
        getSanctumTerrainImages();
        getMossrootTerrainImages();
        getFrostTerrainImages();
      }
      if (gameplayRef.current.evolutionFormId) {
        ensureBranchHeroVisualSetRegistered(
          gameplayRef.current.evolutionFormId,
        );
      }

      let cancelled = false;
      let framesPainted = false;
      let minElapsed = false;
      let frameA = 0;
      let frameB = 0;

      const tryReveal = () => {
        if (cancelled || !framesPainted || !minElapsed) return;
        setStartupState((prev) => advanceStartupPhase(prev, "revealing"));
      };

      frameA = window.requestAnimationFrame(() => {
        frameB = window.requestAnimationFrame(() => {
          framesPainted = true;
          tryReveal();
        });
      });

      const settleTimer = window.setTimeout(() => {
        minElapsed = true;
        tryReveal();
      }, STARTUP_LOADING_MIN_MS);

      return () => {
        cancelled = true;
        window.cancelAnimationFrame(frameA);
        window.cancelAnimationFrame(frameB);
        window.clearTimeout(settleTimer);
      };
    }

    if (startupState.phase === "revealing") {
      const doneTimer = window.setTimeout(() => {
        setStartupState((prev) => advanceStartupPhase(prev, "ready"));
      }, STARTUP_REVEAL_DURATION_MS);
      return () => window.clearTimeout(doneTimer);
    }
  }, [
    confirmStartupLocation,
    homeWorld,
    startupState.destination?.zone,
    startupState.phase,
    wildsWorld,
  ]);
  useEffect(() => {
    if (hud.evolutionFormId) {
      ensureBranchHeroVisualSetRegistered(hud.evolutionFormId);
    }
  }, [hud.evolutionFormId]);

  const equippedSkillIds = [
    ...hud.equippedAbilitySlots.map((slot) => slot?.id),
    hud.equippedMovementSlot?.id,
  ].join(",");
  useEffect(() => {
    preloadEvolutionSkillArt(equippedSkillIds.split(","));
  }, [equippedSkillIds]);

  useEffect(() => {
    if (tutorialRef.current) return;
    const toast = hud.toast;
    if (!toast) {
      lastToastSigRef.current = null;
      return;
    }
    const sig = buildToastSignature(toast);
    if (sig === lastToastSigRef.current) return;
    lastToastSigRef.current = sig;
    const uid = `notif-${notificationSeqRef.current}`;
    notificationSeqRef.current += 1;
    const now = Date.now();
    let created: NotificationRecord | null = null;
    setNotificationHistory((prev) => {
      const result = appendNotification(prev, toast, now, uid);
      created = result.record;
      return result.history;
    });
    const record: NotificationRecord = created ?? {
      accentColor: toast.accentColor,
      body: toast.body,
      createdAt: now,
      id: uid,
      signature: sig,
      target: toast.target,
      title: toast.title,
    };
    if (notificationsOpenRef.current) {
      return;
    }
    const nextActive = pushActiveNotification(activeToastsRef.current, record);
    activeToastsRef.current = nextActive;
    setActiveToasts(nextActive);
    const timer = window.setTimeout(() => {
      toastTimersRef.current.delete(record.id);
      const remaining = activeToastsRef.current.filter(
        (entry) => entry.id !== record.id,
      );
      activeToastsRef.current = remaining;
      setActiveToasts(remaining);
    }, LIVE_TOAST_DURATION_MS);
    toastTimersRef.current.set(record.id, timer);
  }, [hud.toast]);

  const buildActiveSlotSnapshot = useCallback(
    (
      slotId: WanderersSaveSlotId,
      override?: {
        activeRunSnapshot?: WanderersProgressionRecord["activeRunSnapshot"];
        backpack?: BackpackState;
        currentZone?: WanderersZone;
        homeStash?: BackpackState;
        metaFlags?: WanderersProgressionRecord["metaFlags"];
        metaWallet?: WanderersProgressionRecord["metaWallet"];
        playerX?: number;
        playerY?: number;
        regionName?: string;
        runsCompleted?: number;
        runsStarted?: number;
        weaponArsenal?: GameplayState["weaponArsenal"];
      },
    ): WanderersSaveSlot => {
      const nowIso = new Date().toISOString();
      const existing = loadSaveSlot(slotId);
      const currentZone = override?.currentZone ?? zoneRef.current;
      const g = gameplayRef.current;
      const s = stateRef.current;
      const activeRunSnapshot =
        override && "activeRunSnapshot" in override
          ? (override.activeRunSnapshot ?? null)
          : currentZone === "wilds" && g.runStatus !== "dead"
            ? serializeActiveRunSnapshot(g, s, fogRef.current)
            : null;
      const prevProg = existing?.progression ?? progressionRef.current;
      const progression: WanderersProgressionRecord = {
        activeRunSnapshot,
        currentZone,
        highestLevelReached: Math.max(
          prevProg?.highestLevelReached ?? 1,
          g.level,
        ),
        metaFlags: override?.metaFlags ?? g.worldFlags ?? {},
        metaWallet: override?.metaWallet ?? g.wallet ?? {},
        playerId: prevProg?.playerId ?? localPlayer.id,
        playerX: override?.playerX ?? Math.round(s.position.x * 100) / 100,
        playerY: override?.playerY ?? Math.round(s.position.y * 100) / 100,
        runsCompleted: override?.runsCompleted ?? prevProg?.runsCompleted ?? 0,
        runsStarted: override?.runsStarted ?? prevProg?.runsStarted ?? 0,
        schemaVersion: prevProg?.schemaVersion ?? 1,
        totalBossesDefeated: prevProg?.totalBossesDefeated ?? 0,
        totalEnemiesDefeated: prevProg?.totalEnemiesDefeated ?? 0,
        updatedAt: nowIso,
      };
      const backpack = override?.backpack ?? getBackpackState(g);
      const stash = override?.homeStash ?? homeStashRef.current;
      const weaponArsenal =
        override && "weaponArsenal" in override
          ? (override.weaponArsenal ?? null)
          : (g.weaponArsenal ?? null);
      const regionName =
        override?.regionName ??
        (currentZone === "home"
          ? "Haven Town Square"
          : getRegionName(s.position, wildsWorld));
      return {
        backpack,
        createdAt: existing?.createdAt ?? nowIso,
        homeStash: stash,
        progression,
        regionName,
        slotId,
        updatedAt: nowIso,
        weaponArsenal,
      };
    },
    [localPlayer.id, wildsWorld],
  );
  buildActiveSlotSnapshotRef.current = buildActiveSlotSnapshot;

  const persistTownMetaProgress = useCallback(
    (override: {
      backpack?: BackpackState;
      homeStash?: BackpackState;
      metaFlags?: WanderersProgressionRecord["metaFlags"];
      metaWallet?: WanderersProgressionRecord["metaWallet"];
    }) => {
      if (progressionRef.current) {
        progressionRef.current = {
          ...progressionRef.current,
          ...(override.metaFlags ? { metaFlags: override.metaFlags } : {}),
          ...(override.metaWallet ? { metaWallet: override.metaWallet } : {}),
        };
      }
      if (
        (!online || zoneRef.current === "home") &&
        activeSlotIdRef.current &&
        progressionHydratedRef.current
      ) {
        const slotSnap = buildActiveSlotSnapshot(
          activeSlotIdRef.current,
          override,
        );
        saveSaveSlot(slotSnap);
        progressionRef.current = slotSnap.progression;
      }
    },
    [buildActiveSlotSnapshot, online],
  );

  const persistCheckpoint = useCallback(
    async (force = false) => {
      if (
        online ||
        !progressionHydratedRef.current ||
        showTitleScreen ||
        tutorialRef.current
      )
        return;
      const sig = buildCheckpointSignature();
      if (!force && sig === lastSavedSigRef.current) return;
      lastSavedSigRef.current = sig;

      const currentZone = zoneRef.current;
      const g = gameplayRef.current;
      const s = stateRef.current;
      const activeRunSnapshot =
        currentZone === "wilds" && g.runStatus !== "dead"
          ? serializeActiveRunSnapshot(g, s, fogRef.current)
          : null;

      if (activeSlotIdRef.current) {
        const slotSnapshot = buildActiveSlotSnapshot(activeSlotIdRef.current, {
          activeRunSnapshot,
          currentZone,
          metaFlags: g.worldFlags ?? {},
          metaWallet: g.wallet ?? {},
          playerX: Math.round(s.position.x * 100) / 100,
          playerY: Math.round(s.position.y * 100) / 100,
        });
        saveSaveSlot(slotSnapshot);
        progressionRef.current = slotSnapshot.progression;
        return;
      }

      const result = await clientServiceCallers.wanderersProgression.save({
        activeRunSnapshot,
        currentZone,
        metaFlags: g.worldFlags ?? {},
        metaWallet: g.wallet ?? {},
        playerX: Math.round(s.position.x * 100) / 100,
        playerY: Math.round(s.position.y * 100) / 100,
      });
      if (!isServiceError(result)) {
        progressionRef.current = result;
      }
    },
    [
      buildActiveSlotSnapshot,
      buildCheckpointSignature,
      clientServiceCallers,
      online,
      showTitleScreen,
    ],
  );

  const handleEnterWilds = useCallback(() => {
    if (online) return;
    const partySize = multiplayer.room ? multiplayer.room.players.length : 1;
    const metaFlags = {
      ...(progressionRef.current?.metaFlags ?? {}),
      ...(gameplayRef.current.worldFlags ?? {}),
    };
    const metaWallet = {
      ...(progressionRef.current?.metaWallet ?? {}),
      ...(gameplayRef.current.wallet ?? {}),
    };
    const nextGameplay = sanitizeWildsSpawnPositions(
      createWildsGameplayState(
        partySize,
        releaseOverlayRef.current,
        metaFlags,
        metaWallet,
        DEFAULT_WANDERER_CONFIG,
        gameplayRef.current.backpack,
      ),
      wildsWorld,
    );
    saveWeaponArsenalToStorage(undefined);
    handleResetActionSlotOrder();
    const nextWanderer: WandererState = {
      ...createManualStartState(wildsWorld.bounds, WILDS_ORIGIN_SPAWN),
      health: nextGameplay.stats.maxHealth,
      mana: nextGameplay.stats.maxMana,
      maxHealth: nextGameplay.stats.maxHealth,
      maxMana: nextGameplay.stats.maxMana,
    };
    const nextFog = createFogOfWar(
      wildsWorld.bounds,
      WILDS_ORIGIN_SPAWN,
      DEFAULT_FOG_REVEAL_RADIUS,
    );
    gameplayRef.current = nextGameplay;
    stateRef.current = nextWanderer;
    cameraRef.current = createInitialCamera(WILDS_ORIGIN_SPAWN);
    fogRef.current = nextFog;
    zoneRef.current = "wilds";
    setZone("wilds");

    setEvolutionOpen(false);
    setRelicRevealQueue([]);
    closeJournal();
    setBackpackStatusMessage(null);
    setNpcModalOpen(false);
    setNpcStatusMessage(null);
    setMenuOpen(false);
    setHud(
      createInitialHud(
        getExploredPercent(nextFog),
        "Origin Clearing",
        WILDS_ORIGIN_SPAWN,
      ),
    );
    audio.playEffect(THE_WANDERERS_AUDIO_IDS.dodgeReady, {
      pitchJitter: 0.05,
      volumeScale: 0.9,
    });

    const initialSnapshot = serializeActiveRunSnapshot(
      nextGameplay,
      nextWanderer,
      nextFog,
    );
    lastSavedSigRef.current = "";
    if (activeSlotIdRef.current) {
      const slotSnapshot = buildActiveSlotSnapshot(activeSlotIdRef.current, {
        activeRunSnapshot: initialSnapshot,
        backpack: nextGameplay.backpack,
        currentZone: "wilds",
        metaFlags,
        metaWallet,
        playerX: WILDS_ORIGIN_SPAWN.x,
        playerY: WILDS_ORIGIN_SPAWN.y,
        regionName: "Origin Clearing",
        runsStarted: (progressionRef.current?.runsStarted ?? 0) + 1,
        weaponArsenal: undefined,
      });
      saveSaveSlot(slotSnapshot);
      progressionRef.current = slotSnapshot.progression;
    }
    void clientServiceCallers.wanderersProgression
      .enterWilds({
        activeRunSnapshot: initialSnapshot,
        metaFlags,
        spawnX: WILDS_ORIGIN_SPAWN.x,
        spawnY: WILDS_ORIGIN_SPAWN.y,
      })
      .then((res) => {
        if (!isServiceError(res) && !activeSlotIdRef.current) {
          progressionRef.current = res;
        }
      });
  }, [
    audio,
    buildActiveSlotSnapshot,
    clientServiceCallers,
    closeJournal,
    handleResetActionSlotOrder,
    multiplayer.room,
    online,
    wildsWorld,
  ]);

  /**
   * Teleports the player directly into a discrete Tower floor room selected on
   * the Admin floor map while keeping their character exactly as-is.
   * @param roomId - Discrete room ID from `RADIAL_FLOOR_PLANS`
   */
  const handleTeleportToRoom = useCallback(
    (roomId: string) => {
      const wasInWilds = zoneRef.current === "wilds";
      if (online && !wasInWilds) {
        gameplayRef.current = {
          ...gameplayRef.current,
          toast: {
            accentColor: "#f59e0b",
            body: "Enter the Tower with your party first to teleport between Tower floors.",
            id: `coop-tp-enter-tower:${Date.now()}`,
            remainingSeconds: 4,
            title: "Enter Tower First",
          },
        };
        setMenuOpen(false);
        return;
      }
      const doorAwareWorld = getWorldWithClosedRoomDoors(
        wildsWorld,
        gameplayRef.current.worldFlags,
      );
      const result = buildAdminRoomTeleportState(
        roomId,
        doorAwareWorld,
        gameplayRef.current,
        { preserveCurrentRun: wasInWilds || Boolean(online) },
      );
      if (!result) return;
      const { gameplay: nextGameplay, room, spawnPoint } = result;
      if (nextGameplay.evolutionFormId) {
        ensureBranchHeroVisualSetRegistered(nextGameplay.evolutionFormId);
      }
      const prevWanderer = stateRef.current;
      const maxHealth = nextGameplay.stats.maxHealth;
      const maxMana = nextGameplay.stats.maxMana;
      const nextWanderer: WandererState = wasInWilds
        ? {
            ...prevWanderer,
            activity: "idle",
            dodgeBufferRemainingSeconds: 0,
            dodgeRemainingSeconds: 0,
            health: Math.min(maxHealth, prevWanderer.health),
            lungeRemainingSeconds: 0,
            mana: Math.min(maxMana, prevWanderer.mana),
            maxHealth,
            maxMana,
            mode: "paused",
            position: spawnPoint,
            target: spawnPoint,
            trail: [spawnPoint],
            velocity: { x: 0, y: 0 },
          }
        : {
            ...createManualStartState(wildsWorld.bounds, spawnPoint),
            facing: prevWanderer.facing,
            health: Math.min(maxHealth, Math.max(1, prevWanderer.health)),
            mana: Math.min(maxMana, Math.max(0, prevWanderer.mana)),
            maxHealth,
            maxMana,
          };
      const nextFog = wasInWilds
        ? fogRef.current
        : createFogOfWar(
            wildsWorld.bounds,
            spawnPoint,
            DEFAULT_FOG_REVEAL_RADIUS,
          );
      revealFogAt(nextFog, spawnPoint, DEFAULT_FOG_REVEAL_RADIUS);
      revealFogAt(nextFog, room.center, 16);
      gameplayRef.current = nextGameplay;
      if (coopSessionRef.current) {
        coopSessionRef.current.lastObservedGameplay = nextGameplay;
      }
      stateRef.current = nextWanderer;
      cameraRef.current = createInitialCamera(spawnPoint);
      fogRef.current = nextFog;
      zoneRef.current = "wilds";
      setZone("wilds");
      setEvolutionOpen(false);
      closeJournal();
      setNpcModalOpen(false);
      setDebugOpen(false);
      setEnemyLabOpen(false);
      setBossLabOpen(false);
      setMenuOpen(false);
      audio.playEffect(THE_WANDERERS_AUDIO_IDS.dodgeReady, {
        pitchJitter: 0.04,
        volumeScale: 0.9,
      });
    },
    [audio, closeJournal, online, wildsWorld],
  );

  const handleReturnHome = useCallback(
    (options?: { completed?: boolean }) => {
      const prevGameplay = gameplayRef.current;
      const wasOnline = multiplayer.isOnlineRoom;
      const wasInWilds = wasOnline || zoneRef.current === "wilds";
      const completed = Boolean(
        options?.completed ?? prevGameplay.runStatus === "victory",
      );
      const enemiesDefeated = wasInWilds
        ? prevGameplay.runStats.enemiesDefeated
        : 0;
      const bossesDefeated =
        wasInWilds && prevGameplay.runStats.bossDefeated ? 1 : 0;
      const levelReached = wasInWilds ? prevGameplay.level : 1;
      const metaFlags = unlockRelicsInFlags(
        {
          ...(progressionRef.current?.metaFlags ?? {}),
          ...(prevGameplay.worldFlags ?? {}),
        },
        wasInWilds ? prevGameplay.collectedItems.map((i) => i.id) : [],
      );
      const metaWallet = {
        ...(progressionRef.current?.metaWallet ?? {}),
        ...(prevGameplay.wallet ?? {}),
      };
      const nextRunsCompleted =
        (progressionRef.current?.runsCompleted ?? 0) + (completed ? 1 : 0);

      // Clear co-op refs before leaving so onRoomChanged(null) won't overwrite Haven Town state
      solo.current = null;
      coopSessionRef.current = null;
      coopTeammatesRef.current = [];
      coopHasLivingRef.current = false;
      coopPartySignatureRef.current = "";
      activeCoopRunIdRef.current = null;
      localRecoveryPendingRef.current = false;
      setCoopPartyMembers([]);
      if (wasOnline) {
        void multiplayer.leaveRoom();
      }

      // Returning home keeps only your Pack & Coins; Weapons, Gems, Level, Evolution & Relics reset
      const nextFlags: WanderersMetaFlags = {
        ...metaFlags,
        [OVERWORLD_FLAG_LAST_TOWN]: "haven",
        ...(completed
          ? {
              [OVERWORLD_FLAG_SEEN_TOWERS_VISTA]: true,
              [OVERWORLD_FLAG_UNLOCKED]: true,
            }
          : {}),
      };
      const nextUnlocked = isOverworldUnlocked(nextFlags, nextRunsCompleted);
      setOverworldUnlocked(nextUnlocked);
      overworldScreenRef.current = "none";
      setOverworldScreen("none");
      const rawTownGameplay = createHomeTownGameplayState(
        nextFlags,
        metaWallet,
        nextRunsCompleted,
        DEFAULT_WANDERER_CONFIG,
        prevGameplay.backpack,
      );
      const populatedTown = nextUnlocked
        ? attachHavenEastExitNpcs(rawTownGameplay)
        : rawTownGameplay;
      const townGameplay: GameplayState = completed
        ? {
            ...populatedTown,
            toast: {
              accentColor: "#38bdf8",
              body: "Beyond the Summit, other towers pierce the mist! Haven Town's East Gate is now open — exit east to explore the Whispering Meadow.",
              id: `distant-towers-vista:${nextRunsCompleted}`,
              remainingSeconds: 8.5,
              title: "Other Towers on the Horizon",
            },
          }
        : populatedTown;
      const townWanderer = createManualStartState(
        homeWorld.bounds,
        HOME_TOWN_SPAWN,
      );
      const townFog = createFogOfWar(
        homeWorld.bounds,
        HOME_TOWN_SPAWN,
        DEFAULT_FOG_REVEAL_RADIUS,
      );

      gameplayRef.current = townGameplay;
      stateRef.current = townWanderer;
      cameraRef.current = createInitialCamera(HOME_TOWN_SPAWN);
      fogRef.current = townFog;
      zoneRef.current = "home";
      setZone("home");

      setEvolutionOpen(false);
      setRelicRevealQueue([]);
      closeJournal();
      setBackpackStatusMessage(null);
      setChestOpen(false);
      setChestStatusMessage(null);
      setNpcModalOpen(false);
      setNpcStatusMessage(null);
      setMenuOpen(false);
      if (townGameplay.backpack) {
        saveContainerToStorage(PACK_STORAGE_KEY, townGameplay.backpack);
      }
      saveWeaponArsenalToStorage(undefined);
      handleResetActionSlotOrder();
      setHud(
        createInitialHud(
          getExploredPercent(townFog),
          "Haven Town Square",
          HOME_TOWN_SPAWN,
        ),
      );
      audio.playEffect(THE_WANDERERS_AUDIO_IDS.waypoint, {
        pitchJitter: 0.04,
        volumeScale: 0.9,
      });

      lastSavedSigRef.current = "";
      if (activeSlotIdRef.current) {
        const slotSnapshot = buildActiveSlotSnapshot(activeSlotIdRef.current, {
          activeRunSnapshot: null,
          backpack: townGameplay.backpack,
          currentZone: "home",
          metaFlags: nextFlags,
          metaWallet,
          playerX: HOME_TOWN_SPAWN.x,
          playerY: HOME_TOWN_SPAWN.y,
          regionName: "Haven Town Square",
          runsCompleted: nextRunsCompleted,
          weaponArsenal: undefined,
        });
        saveSaveSlot(slotSnapshot);
        progressionRef.current = slotSnapshot.progression;
      }
      void clientServiceCallers.wanderersProgression
        .returnHome({
          bossesDefeated,
          completed,
          enemiesDefeated,
          homeSpawnX: HOME_TOWN_SPAWN.x,
          homeSpawnY: HOME_TOWN_SPAWN.y,
          levelReached,
          metaFlags: nextFlags,
          metaWallet,
        })
        .then((res) => {
          if (!isServiceError(res) && !activeSlotIdRef.current) {
            progressionRef.current = res;
          }
        });
    },
    [
      audio,
      buildActiveSlotSnapshot,
      clientServiceCallers,
      closeJournal,
      handleResetActionSlotOrder,
      homeWorld.bounds,
      multiplayer,
    ],
  );

  /** Enters the standalone Whispering Meadow wild road screen (full combat enabled!). */
  const handleEnterOverworldWilds = useCallback(
    (fromTown: "haven" | "bramblewick" = "haven") => {
      const flags: WanderersMetaFlags = {
        ...(progressionRef.current?.metaFlags ?? {}),
        ...(gameplayRef.current.worldFlags ?? {}),
        [OVERWORLD_FLAG_LAST_TOWN]: fromTown,
      };
      const spawn =
        fromTown === "bramblewick"
          ? WILDS_FROM_BRAMBLEWICK_SPAWN
          : WILDS_FROM_HAVEN_SPAWN;
      const wildsGame = createOverworldWildsGameplayState(
        flags,
        progressionRef.current?.metaWallet ?? gameplayRef.current.wallet ?? {},
        gameplayRef.current.backpack,
        DEFAULT_WANDERER_CONFIG,
      );
      const wildsActor = createManualStartState(
        overworldWildsWorld.bounds,
        spawn,
      );
      const wildsFog = createFogOfWar(
        overworldWildsWorld.bounds,
        spawn,
        DEFAULT_FOG_REVEAL_RADIUS,
      );
      gameplayRef.current = wildsGame;
      stateRef.current = wildsActor;
      cameraRef.current = createInitialCamera(spawn);
      fogRef.current = wildsFog;
      overworldScreenRef.current = "wilds";
      setOverworldScreen("wilds");
      zoneRef.current = "wilds";
      setZone("wilds");
      setMenuOpen(false);
      setNpcModalOpen(false);
      setHud(
        createInitialHud(
          getExploredPercent(wildsFog),
          "Whispering Meadow",
          spawn,
        ),
      );
      audio.playEffect(THE_WANDERERS_AUDIO_IDS.waypoint, {
        pitchJitter: 0.05,
        volumeScale: 0.9,
      });
    },
    [audio, overworldWildsWorld.bounds],
  );

  /** Enters standalone Haven Town from the west exit of the Whispering Meadow road. */
  const handleEnterHavenFromOverworld = useCallback(() => {
    const flags: WanderersMetaFlags = {
      ...(progressionRef.current?.metaFlags ?? {}),
      ...(gameplayRef.current.worldFlags ?? {}),
      [OVERWORLD_FLAG_LAST_TOWN]: "haven",
      [OVERWORLD_FLAG_UNLOCKED]: true,
    };
    const townGameplay = attachHavenEastExitNpcs(
      createHomeTownGameplayState(
        flags,
        progressionRef.current?.metaWallet ?? gameplayRef.current.wallet ?? {},
        progressionRef.current?.runsCompleted ?? 0,
        DEFAULT_WANDERER_CONFIG,
        gameplayRef.current.backpack,
      ),
    );
    const townActor = createManualStartState(
      homeWorld.bounds,
      HAVEN_FROM_WILDS_SPAWN,
    );
    const townFog = createFogOfWar(
      homeWorld.bounds,
      HAVEN_FROM_WILDS_SPAWN,
      DEFAULT_FOG_REVEAL_RADIUS,
    );
    gameplayRef.current = townGameplay;
    stateRef.current = townActor;
    cameraRef.current = createInitialCamera(HAVEN_FROM_WILDS_SPAWN);
    fogRef.current = townFog;
    overworldScreenRef.current = "none";
    setOverworldScreen("none");
    zoneRef.current = "home";
    setZone("home");
    setMenuOpen(false);
    setNpcModalOpen(false);
    setHud(
      createInitialHud(
        getExploredPercent(townFog),
        "Haven Town Square",
        HAVEN_FROM_WILDS_SPAWN,
      ),
    );
    if (progressionRef.current) {
      progressionRef.current = { ...progressionRef.current, metaFlags: flags };
    }
    audio.playEffect(THE_WANDERERS_AUDIO_IDS.waypoint, {
      pitchJitter: 0.04,
      volumeScale: 0.9,
    });
  }, [audio, homeWorld.bounds]);

  /** Enters standalone Bramblewick safe town from the east exit of the Wild Road. */
  const handleEnterBramblewick = useCallback(
    (overridePack?: BackpackState, overrideToast?: GameplayState["toast"]) => {
      const flags: WanderersMetaFlags = {
        ...(progressionRef.current?.metaFlags ?? {}),
        ...(gameplayRef.current.worldFlags ?? {}),
      };
      const result = createBramblewickGameplayState(
        flags,
        progressionRef.current?.metaWallet ?? gameplayRef.current.wallet ?? {},
        overridePack ?? gameplayRef.current.backpack,
        DEFAULT_WANDERER_CONFIG,
      );
      gameplayRef.current = overrideToast
        ? { ...result.gameplay, toast: overrideToast }
        : result.gameplay;
      stateRef.current = createManualStartState(
        bramblewickWorld.bounds,
        BRAMBLEWICK_SPAWN,
      );
      cameraRef.current = createInitialCamera(BRAMBLEWICK_SPAWN);
      fogRef.current = createFogOfWar(
        bramblewickWorld.bounds,
        BRAMBLEWICK_SPAWN,
        DEFAULT_FOG_REVEAL_RADIUS,
      );
      overworldScreenRef.current = "bramblewick";
      setOverworldScreen("bramblewick");
      zoneRef.current = "home";
      setZone("home");
      setMenuOpen(false);
      setNpcModalOpen(false);
      setHud(
        createInitialHud(
          getExploredPercent(fogRef.current),
          "Bramblewick Square",
          BRAMBLEWICK_SPAWN,
        ),
      );
      if (progressionRef.current) {
        progressionRef.current = {
          ...progressionRef.current,
          metaFlags: result.metaFlags,
        };
      }
      if (activeSlotIdRef.current) {
        saveSaveSlot(
          buildActiveSlotSnapshot(activeSlotIdRef.current, {
            activeRunSnapshot: null,
            backpack: overridePack ?? gameplayRef.current.backpack,
            currentZone: "home",
            metaFlags: result.metaFlags,
            playerX: HOME_TOWN_SPAWN.x,
            playerY: HOME_TOWN_SPAWN.y,
            regionName: "Bramblewick Square",
          }),
        );
      }
      audio.playEffect(THE_WANDERERS_AUDIO_IDS.waypoint, {
        pitchJitter: 0.06,
        volumeScale: 0.95,
      });
    },
    [audio, bramblewickWorld.bounds, buildActiveSlotSnapshot],
  );

  /** Handles dying on the Whispering Meadow wild road: loses Pack & wakes in previous town. */
  const handleOverworldDeath = useCallback(() => {
    const flags: WanderersMetaFlags = {
      ...(progressionRef.current?.metaFlags ?? {}),
      ...(gameplayRef.current.worldFlags ?? {}),
    };
    const penalty = resolveOverworldDeathPenalty(
      gameplayRef.current.backpack,
      flags,
    );
    saveContainerToStorage(PACK_STORAGE_KEY, penalty.emptyBackpack);
    const deathToast = {
      accentColor: "#ef4444",
      body: penalty.toastBody,
      id: `overworld-death:${Date.now()}`,
      remainingSeconds: 6.5,
      title: penalty.toastTitle,
    };
    if (penalty.report.respawnTownId === "bramblewick") {
      handleEnterBramblewick(penalty.emptyBackpack, deathToast);
      return;
    }
    const townGameplay = attachHavenEastExitNpcs(
      createHomeTownGameplayState(
        flags,
        progressionRef.current?.metaWallet ?? gameplayRef.current.wallet ?? {},
        progressionRef.current?.runsCompleted ?? 0,
        DEFAULT_WANDERER_CONFIG,
        penalty.emptyBackpack,
      ),
    );
    gameplayRef.current = { ...townGameplay, toast: deathToast };
    stateRef.current = createManualStartState(
      homeWorld.bounds,
      HOME_TOWN_SPAWN,
    );
    cameraRef.current = createInitialCamera(HOME_TOWN_SPAWN);
    fogRef.current = createFogOfWar(
      homeWorld.bounds,
      HOME_TOWN_SPAWN,
      DEFAULT_FOG_REVEAL_RADIUS,
    );
    overworldScreenRef.current = "none";
    setOverworldScreen("none");
    zoneRef.current = "home";
    setZone("home");
    setHud(
      createInitialHud(
        getExploredPercent(fogRef.current),
        "Haven Town Square",
        HOME_TOWN_SPAWN,
      ),
    );
    if (activeSlotIdRef.current) {
      saveSaveSlot(
        buildActiveSlotSnapshot(activeSlotIdRef.current, {
          activeRunSnapshot: null,
          backpack: penalty.emptyBackpack,
          currentZone: "home",
          metaFlags: flags,
          playerX: HOME_TOWN_SPAWN.x,
          playerY: HOME_TOWN_SPAWN.y,
          regionName: "Haven Town Square",
        }),
      );
    }
    audio.playEffect(THE_WANDERERS_AUDIO_IDS.waypoint, {
      pitchJitter: 0.05,
      volumeScale: 0.9,
    });
  }, [
    audio,
    buildActiveSlotSnapshot,
    handleEnterBramblewick,
    homeWorld.bounds,
  ]);

  /** Admin helper to immediately open or close Haven Town's East Gate exit. */
  const handleToggleOverworld = useCallback(() => {
    const nextUnlocked = !overworldUnlocked;
    const prevFlags: WanderersMetaFlags = {
      ...(progressionRef.current?.metaFlags ?? {}),
      ...(gameplayRef.current.worldFlags ?? {}),
    };
    const nextFlags: WanderersMetaFlags = {
      ...prevFlags,
      [OVERWORLD_FLAG_LAST_TOWN]: "haven",
      [OVERWORLD_FLAG_UNLOCKED]: nextUnlocked,
    };
    setOverworldUnlocked(nextUnlocked);
    overworldScreenRef.current = "none";
    setOverworldScreen("none");
    const safePos = resolveWorldPosition(stateRef.current.position, homeWorld);
    const baseTown = createHomeTownGameplayState(
      nextFlags,
      progressionRef.current?.metaWallet ?? gameplayRef.current.wallet ?? {},
      progressionRef.current?.runsCompleted ?? 0,
      DEFAULT_WANDERER_CONFIG,
      gameplayRef.current.backpack,
    );
    gameplayRef.current = nextUnlocked
      ? {
          ...attachHavenEastExitNpcs(baseTown),
          toast: {
            accentColor: "#38bdf8",
            body: "Exit through the East Road archway to enter the Whispering Meadow wilds and discover Bramblewick.",
            id: `overworld-admin-open:${Date.now()}`,
            remainingSeconds: 6,
            title: "East Gate Opened!",
          },
        }
      : baseTown;
    stateRef.current = createManualStartState(homeWorld.bounds, safePos);
    fogRef.current = createFogOfWar(
      homeWorld.bounds,
      safePos,
      DEFAULT_FOG_REVEAL_RADIUS,
    );
    cameraRef.current = createInitialCamera(safePos);
    zoneRef.current = "home";
    setZone("home");
    setMenuOpen(false);
    setHud(
      createInitialHud(
        getExploredPercent(fogRef.current),
        "Haven Town Square",
        safePos,
      ),
    );
    if (activeSlotIdRef.current) {
      const slotSnapshot = buildActiveSlotSnapshot(activeSlotIdRef.current, {
        activeRunSnapshot: null,
        currentZone: "home",
        metaFlags: nextFlags,
        playerX: safePos.x,
        playerY: safePos.y,
        regionName: "Haven Town Square",
      });
      saveSaveSlot(slotSnapshot);
      progressionRef.current = slotSnapshot.progression;
    }
  }, [buildActiveSlotSnapshot, homeWorld, overworldUnlocked]);

  /** Opens the Moonlighter-style Return Home confirmation dialog (or jumps straight into the portal transition). */
  const requestReturnHome = useCallback(
    (options?: { completed?: boolean; skipConfirm?: boolean }) => {
      if (!online && zoneRef.current === "home") return;
      const completed = Boolean(
        options?.completed ?? gameplayRef.current.runStatus === "victory",
      );
      setMenuOpen(false);
      setChestOpen(false);
      setChestStatusMessage(null);
      setNpcModalOpen(false);
      setNpcStatusMessage(null);
      closeJournal();
      setReturnHomeFlow({
        completed,
        mode: options?.skipConfirm ? "transition" : "confirm",
      });
    },
    [closeJournal, online],
  );

  const commitReturnHomeSwap = useCallback(() => {
    handleReturnHome({ completed: returnHomeFlow?.completed ?? false });
  }, [handleReturnHome, returnHomeFlow?.completed]);

  const finishReturnHomeTransition = useCallback(() => {
    setReturnHomeFlow(null);
  }, []);

  /**
   * Pauses simulation, fades in the animated loading curtain, preloads
   * destination terrain & creature sprites, swaps the map, waits for initial
   * terrain chunks to settle across animation frames, and smoothly reveals it.
   */
  const triggerRoadTransition = useCallback(
    (destination: RoadExitDestination) => {
      if (roadTransitionActiveRef.current) return;
      roadTransitionActiveRef.current = true;
      const runId = roadTransitionRunIdRef.current + 1;
      roadTransitionRunIdRef.current = runId;
      roadTransitionCooldownUntilRef.current = Date.now() + 2400;
      for (const timer of mapTransitionTimersRef.current) {
        window.clearTimeout(timer);
      }
      mapTransitionTimersRef.current = [];

      const waitFrame = () =>
        new Promise<void>((resolve) => {
          window.requestAnimationFrame(() => resolve());
        });
      const waitMs = (ms: number) =>
        new Promise<void>((resolve) => {
          const id = window.setTimeout(resolve, ms);
          mapTransitionTimersRef.current.push(id);
        });
      const preloadImages = (urls: string[], maxWaitMs: number) =>
        Promise.race([
          Promise.all(
            urls.map(
              (src) =>
                new Promise<void>((resolve) => {
                  const img = new window.Image();
                  img.onload = () => resolve();
                  img.onerror = () => resolve();
                  img.src = src;
                  if (img.complete) resolve();
                }),
            ),
          ),
          waitMs(maxWaitMs),
        ]);

      setMapTransition({
        destination,
        stageText: destination.subtitle,
        visible: true,
      });

      void (async () => {
        // 1. Let the loading overlay paint & fade in smoothly while simulation is paused
        await waitFrame();
        await waitMs(260);
        if (roadTransitionRunIdRef.current !== runId) return;

        // 2. Preload destination terrain & sprite assets off the critical walk loop
        setMapTransition((curr) =>
          curr
            ? {
                ...curr,
                stageText:
                  destination.kind === "wilds"
                    ? "Loading meadow terrain & creatures…"
                    : "Loading town grounds…",
              }
            : null,
        );
        const assetUrls: string[] = [
          "/the-wanderers/terrain/sanctum/ground-tile.webp",
          "/the-wanderers/terrain/sanctum/path-tile.webp",
        ];
        if (destination.kind === "wilds") {
          assetUrls.push(
            "/the-wanderers/enemies/moss-slime/idle-strip.png",
            "/the-wanderers/enemies/alpha-bramble-sprite/idle-strip.png",
            "/the-wanderers/pickups/healing-fountain.png",
          );
        } else if (destination.kind === "haven") {
          assetUrls.push(
            "/the-wanderers/town/blacksmith-tent.png?v=3",
            "/the-wanderers/town/gemologist-tent.png?v=3",
            "/the-wanderers/town/merchant-tent.png?v=3",
          );
        }
        await preloadImages(assetUrls, 700);
        if (roadTransitionRunIdRef.current !== runId) return;

        // 3. Swap world & gameplay state while paused behind the curtain
        setMapTransition((curr) =>
          curr ? { ...curr, stageText: "Preparing terrain chunks…" } : null,
        );
        if (destination.kind === "wilds") {
          handleEnterOverworldWilds(destination.fromTown);
        } else if (destination.kind === "haven") {
          handleEnterHavenFromOverworld();
        } else {
          handleEnterBramblewick();
        }
        roadTransitionCooldownUntilRef.current = Date.now() + 1400;

        // 4. Wait 3 animation frames so GridPlaneCanvas primes visible chunks cleanly
        await waitFrame();
        await waitFrame();
        await waitFrame();
        if (roadTransitionRunIdRef.current !== runId) return;

        // 5. Fade out smoothly and resume gameplay
        setMapTransition((curr) => (curr ? { ...curr, visible: false } : null));
        await waitMs(280);
        if (roadTransitionRunIdRef.current !== runId) return;
        setMapTransition(null);
        roadTransitionActiveRef.current = false;
      })();
    },
    [
      handleEnterBramblewick,
      handleEnterHavenFromOverworld,
      handleEnterOverworldWilds,
    ],
  );

  useEffect(() => {
    return () => {
      roadTransitionRunIdRef.current += 1;
      for (const timer of mapTransitionTimersRef.current) {
        window.clearTimeout(timer);
      }
      mapTransitionTimersRef.current = [];
    };
  }, []);

  /**
   * Routes newly opened NPC interactions directly into dedicated portal/chest
   * flows (Wilds Gate, Haven Town Portal, Haven Storage Chest) without a
   * redundant intermediate modal, falling back to `NpcInteractionModal` for
   * dialogue, shops, and services.
   */
  const handleOpenedNpcInteraction = useCallback(() => {
    const active = gameplayRef.current.activeNpcInteraction;
    if (
      active &&
      active.kind === "dialogue" &&
      active.npcId.startsWith("sign-")
    ) {
      const loreId = active.npcId.slice("sign-".length);
      if (
        loreId.startsWith("lore-") &&
        !gameplayRef.current.discoveredLoreIds.includes(loreId)
      ) {
        gameplayRef.current = {
          ...gameplayRef.current,
          discoveredLoreIds: [...gameplayRef.current.discoveredLoreIds, loreId],
          runStats: {
            ...gameplayRef.current.runStats,
            loreFound: gameplayRef.current.runStats.loreFound + 1,
          },
        };
      }
    }
    if (active && active.kind === "custom") {
      const npc = gameplayRef.current.npcs?.find((n) => n.id === active.npcId);
      const interaction = npc?.definition.interactions.find(
        (item) => item.id === active.interactionId,
      );
      if (interaction?.kind === "custom") {
        if (interaction.actionTag === ACTION_ENTER_WILDS) {
          gameplayRef.current = closeNpcInteraction(gameplayRef.current);
          setEnterWildsConfirmOpen(true);
          return;
        }
        if (interaction.actionTag === ACTION_ENTER_OVERWORLD_WILDS) {
          const fromTown =
            interaction.data?.fromTown === "bramblewick"
              ? "bramblewick"
              : "haven";
          gameplayRef.current = closeNpcInteraction(gameplayRef.current);
          triggerRoadTransition({
            destinationLabel: "Whispering Meadow",
            eyebrow:
              fromTown === "bramblewick"
                ? "Leaving Bramblewick"
                : "Leaving Haven Town",
            fromTown,
            kind: "wilds",
            subtitle: "Walking the open road between safe towns…",
          });
          return;
        }
        if (interaction.actionTag === ACTION_ENTER_HAVEN_TOWN) {
          gameplayRef.current = closeNpcInteraction(gameplayRef.current);
          triggerRoadTransition({
            destinationLabel: "Haven Town",
            eyebrow: "Entering Safe Town",
            kind: "haven",
            subtitle: "Returning west along the meadow road…",
          });
          return;
        }
        if (interaction.actionTag === ACTION_ENTER_BRAMBLEWICK) {
          gameplayRef.current = closeNpcInteraction(gameplayRef.current);
          triggerRoadTransition({
            destinationLabel: "Bramblewick",
            eyebrow: "Entering Safe Town",
            kind: "bramblewick",
            subtitle: "Arriving at the frontier village…",
          });
          return;
        }
        if (interaction.actionTag === ACTION_RETURN_HOME) {
          gameplayRef.current = closeNpcInteraction(gameplayRef.current);
          requestReturnHome();
          return;
        }
        if (interaction.actionTag === ACTION_OPEN_STASH) {
          gameplayRef.current = closeNpcInteraction(gameplayRef.current);
          setChestStatusMessage(null);
          setChestOpen(true);
          return;
        }
        if (interaction.actionTag === ACTION_REPLAY_TUTORIAL) {
          gameplayRef.current = closeNpcInteraction(gameplayRef.current);
          if (online) {
            gameplayRef.current = {
              ...gameplayRef.current,
              toast: {
                accentColor: "#f59e0b",
                body: "Leave the co-op room to replay the solo Awakening Cave tutorial.",
                id: `coop-no-tutorial:${Date.now()}`,
                remainingSeconds: 4,
                title: "Solo Tutorial Only",
              },
            };
            return;
          }
          startTutorialRef.current(true);
          return;
        }
        if (interaction.actionTag === ACTION_TUTORIAL_EXIT) {
          gameplayRef.current = closeNpcInteraction(gameplayRef.current);
          setTutorialOutroOpen(true);
          return;
        }
        if (interaction.actionTag === ACTION_OPEN_BLACKSMITH) {
          gameplayRef.current = closeNpcInteraction(gameplayRef.current);
          setMetaStatusMessage(null);
          setMetaWorkshopMode("blacksmith");
          return;
        }
        if (interaction.actionTag === ACTION_OPEN_GEMOLOGIST) {
          gameplayRef.current = closeNpcInteraction(gameplayRef.current);
          setMetaStatusMessage(null);
          setMetaWorkshopMode("gemologist");
          return;
        }
        if (interaction.actionTag === ACTION_OPEN_MERCHANT) {
          gameplayRef.current = closeNpcInteraction(gameplayRef.current);
          setMetaStatusMessage(null);
          setMerchantOpen(true);
          return;
        }
        if (interaction.actionTag === ACTION_OPEN_SANCTUM_LOADOUT) {
          const requestedTab =
            interaction.data?.tab === "relic" || interaction.data?.tab === "gem"
              ? interaction.data.tab
              : "weapon";
          gameplayRef.current = closeNpcInteraction(gameplayRef.current);
          setMetaStatusMessage(null);
          setSanctumLoadoutTab(requestedTab);
          return;
        }
        if (interaction.actionTag === ACTION_REPLAY_SUMMIT_LOOKOUT) {
          gameplayRef.current = closeNpcInteraction(gameplayRef.current);
          setSummitCutsceneState({ isReplay: true });
          return;
        }
        if (interaction.actionTag === ACTION_OPEN_ROOM_DOOR) {
          const doorId =
            typeof interaction.data?.doorId === "string"
              ? interaction.data.doorId
              : active.npcId.replace(/^npc-door-/, "");
          const res = openTowerRoomDoor(
            closeNpcInteraction(gameplayRef.current),
            doorId,
          );
          gameplayRef.current = res.gameplay;
          if (res.opened) {
            audio.playEffect(THE_WANDERERS_AUDIO_IDS.waypoint, {
              pitchJitter: 0.08,
              volumeScale: 0.9,
            });
            void persistCheckpoint(true);
          }
          setNpcVersion((v) => v + 1);
          return;
        }
        if (interaction.actionTag === ACTION_ASCEND_TOWER_FLOOR) {
          const portalId =
            typeof interaction.data?.portalId === "string"
              ? interaction.data.portalId
              : active.npcId;
          const ascended = ascendTowerStaircasePortal(
            closeNpcInteraction(gameplayRef.current),
            stateRef.current,
            portalId,
          );
          gameplayRef.current = ascended.gameplay;
          stateRef.current = ascended.wanderer;
          if (ascended.ok && ascended.portal) {
            cameraRef.current = {
              ...cameraRef.current,
              x: ascended.portal.destinationPoint.x,
              y: ascended.portal.destinationPoint.y,
            };
            revealFogAt(
              fogRef.current,
              ascended.portal.destinationPoint,
              DEFAULT_FOG_REVEAL_RADIUS,
            );
            audio.playEffect(THE_WANDERERS_AUDIO_IDS.dodgeReady, {
              pitchJitter: 0.12,
              volumeScale: 0.95,
            });
            if (
              shouldTriggerSummitLookout(
                ascended.portal,
                gameplayRef.current.worldFlags,
              )
            ) {
              const rewarded = grantSummitLookoutRewards(
                gameplayRef.current.worldFlags,
              );
              gameplayRef.current = {
                ...gameplayRef.current,
                worldFlags: rewarded.flags,
              };
              if (progressionRef.current) {
                progressionRef.current = {
                  ...progressionRef.current,
                  metaFlags: {
                    ...progressionRef.current.metaFlags,
                    ...rewarded.flags,
                  },
                };
              }
              if (
                !online &&
                activeSlotIdRef.current &&
                progressionHydratedRef.current
              ) {
                const slotSnap = buildActiveSlotSnapshot(
                  activeSlotIdRef.current,
                  { metaFlags: rewarded.flags },
                );
                saveSaveSlot(slotSnap);
                progressionRef.current = slotSnap.progression;
              }
              void clientServiceCallers.wanderersProgression.save({
                metaFlags: rewarded.flags,
              });
              setSummitCutsceneState({ isReplay: false });
              audio.playEffect(THE_WANDERERS_AUDIO_IDS.waypoint, {
                pitchJitter: 0.04,
                volumeScale: 1,
              });
            }
          }
          return;
        }
      }
    }
    setNpcStatusMessage(null);
    setNpcModalOpen(true);
    setNpcVersion((v) => v + 1);
  }, [
    audio,
    buildActiveSlotSnapshot,
    clientServiceCallers,
    online,
    persistCheckpoint,
    requestReturnHome,
    triggerRoadTransition,
  ]);

  // Persist Pack (both solo & co-op!) only when its haul signature actually changes
  const packHaulSig = `${hud.backpackHaulStacks ?? 0}:${hud.backpackHaulCount ?? 0}:${hud.backpackHaulValue ?? 0}`;
  const lastSavedPackSigRef = useRef("");
  useEffect(() => {
    if (tutorialRef.current || !packHaulSig || (showTitleScreen && !online))
      return;
    if (!activeSlotIdRef.current && !online) return;
    if (packHaulSig === lastSavedPackSigRef.current) return;
    lastSavedPackSigRef.current = packHaulSig;
    const bag = gameplayRef.current.backpack;
    if (bag) {
      saveContainerToStorage(PACK_STORAGE_KEY, bag);
      if (
        !online &&
        activeSlotIdRef.current &&
        progressionHydratedRef.current
      ) {
        const slotSnapshot = buildActiveSlotSnapshot(activeSlotIdRef.current, {
          backpack: bag,
        });
        saveSaveSlot(slotSnapshot);
      }
    }
  }, [buildActiveSlotSnapshot, online, packHaulSig, showTitleScreen]);

  // Hydrate saved Pack from localStorage on first mount only when resuming an active slot or co-op
  useEffect(() => {
    if (showTitleScreen || tutorialRef.current) return;
    const activeSlot = activeSlotIdRef.current
      ? loadSaveSlot(activeSlotIdRef.current)
      : null;
    if (activeSlot) {
      gameplayRef.current = {
        ...gameplayRef.current,
        backpack: activeSlot.backpack,
      };
      setHomeStash(activeSlot.homeStash);
      return;
    }
    const savedPack = loadContainerFromStorage(PACK_STORAGE_KEY, 12);
    const hasSavedItems = savedPack.slots.some((slot) => slot !== null);
    if (hasSavedItems) {
      gameplayRef.current = {
        ...gameplayRef.current,
        backpack: savedPack,
      };
    }
  }, [showTitleScreen]);

  const startTutorial = useCallback(
    (isReplay: boolean) => {
      if (tutorialRef.current || coopSessionRef.current) return;
      beforeCave.current = gameplayRef.current;
      const nextTutorial = createInitialTutorialState(isReplay);
      const nextGameplay = createTutorialGameplayState();
      const nextWanderer = createManualStartState(
        tutorialWorld.bounds,
        TUTORIAL_SPAWN,
      );
      const nextFog = createFogOfWar(
        tutorialWorld.bounds,
        TUTORIAL_SPAWN,
        DEFAULT_FOG_REVEAL_RADIUS,
      );
      tutorialRef.current = nextTutorial;
      setTutorialState(nextTutorial);
      gameplayRef.current = nextGameplay;
      stateRef.current = nextWanderer;
      cameraRef.current = createInitialCamera(TUTORIAL_SPAWN);
      fogRef.current = nextFog;
      zoneRef.current = "wilds";
      setZone("wilds");
      setMenuOpen(false);
      closeJournal();
      setEvolutionOpen(false);
      setChestOpen(false);
      setNpcModalOpen(false);
      setHud(
        createInitialHud(
          getExploredPercent(nextFog),
          "Awakening Cave",
          TUTORIAL_SPAWN,
        ),
      );
      progressionHydratedRef.current = true;
      confirmStartupLocation(
        resolveStartupDestination({
          isCoop: false,
          position: TUTORIAL_SPAWN,
          regionName: "Awakening Cave",
          zone: "wilds",
        }),
      );
    },
    [closeJournal, confirmStartupLocation, tutorialWorld.bounds],
  );

  const finishTutorial = useCallback(
    (greetWithMayor: boolean) => {
      if (!tutorialRef.current || !beforeCave.current) return;
      const wasReplay = tutorialRef.current.isReplay;
      const original = beforeCave.current;
      beforeCave.current = null;
      const metaFlags = {
        ...original.worldFlags,
        [META_FLAG_TUTORIAL_COMPLETED]: true,
      };
      const metaWallet = original.wallet ?? {};
      const runsCompleted = progressionRef.current?.runsCompleted ?? 0;
      const preservedPack = getBackpackState(original);
      tutorialRef.current = null;
      setTutorialState(null);
      setTutorialOutroOpen(false);
      setEvolutionCutscene(null);

      const townGameplay = createHomeTownGameplayState(
        metaFlags,
        metaWallet,
        runsCompleted,
        DEFAULT_WANDERER_CONFIG,
        preservedPack,
      );
      const exitSpawn = HOME_TOWN_CAVE_EXIT_SPAWN;
      const townWanderer = {
        ...createManualStartState(homeWorld.bounds, exitSpawn),
        facing: 1 as const,
      };
      const townFog = createFogOfWar(
        homeWorld.bounds,
        exitSpawn,
        DEFAULT_FOG_REVEAL_RADIUS,
      );
      saveWeaponArsenalToStorage(undefined);
      handleResetActionSlotOrder();
      gameplayRef.current = townGameplay;
      stateRef.current = townWanderer;
      cameraRef.current = createInitialCamera(exitSpawn);
      fogRef.current = townFog;
      zoneRef.current = "home";
      setZone("home");
      setMenuOpen(false);
      closeJournal();
      setEvolutionOpen(false);
      setNpcModalOpen(false);
      setNpcStatusMessage(null);
      setHud(
        createInitialHud(
          getExploredPercent(townFog),
          "Haven Town Square",
          exitSpawn,
        ),
      );
      if (activeSlotIdRef.current) {
        const snapshot = buildActiveSlotSnapshot(activeSlotIdRef.current, {
          activeRunSnapshot: null,
          backpack: townGameplay.backpack,
          currentZone: "home",
          metaFlags,
          metaWallet,
          playerX: exitSpawn.x,
          playerY: exitSpawn.y,
          regionName: "Haven Town Square",
          weaponArsenal: undefined,
        });
        saveSaveSlot(snapshot);
        progressionRef.current = snapshot.progression;
      }
      lastSavedSigRef.current = "";

      if (greetWithMayor && !wasReplay) {
        const opened = openNpcInteraction(
          gameplayRef.current,
          "npc-mayor-rowan",
        );
        if (opened.opened) {
          gameplayRef.current = opened.gameplay;
          setNpcModalOpen(true);
          setNpcVersion((v) => v + 1);
        }
      }
      audio.playEffect(THE_WANDERERS_AUDIO_IDS.waypoint, {
        pitchJitter: 0.04,
        volumeScale: 0.9,
      });
    },
    [
      audio,
      buildActiveSlotSnapshot,
      closeJournal,
      handleResetActionSlotOrder,
      homeWorld.bounds,
    ],
  );

  startTutorialRef.current = startTutorial;
  finishTutorialRef.current = finishTutorial;

  const handleTutorialUpdate = useCallback(
    (
      nextTutorial: TutorialState,
      completedNow: boolean,
      stageChanged: boolean,
    ) => {
      setTutorialState(nextTutorial);
      if (completedNow) {
        setTutorialOutroOpen(true);
        return;
      }
      if (stageChanged) {
        audio.playEffect(THE_WANDERERS_AUDIO_IDS.dodgeReady, {
          pitchJitter: 0.05,
          volumeScale: 0.85,
        });
      }
    },
    [audio],
  );

  const handleSelectSaveSlot = useCallback(
    (slotId: WanderersSaveSlotId) => {
      const existing = loadSaveSlot(slotId);
      const slot = existing ?? createFreshSaveSlot(slotId, localPlayer.id);
      if (!existing) {
        slot.progression.metaFlags[META_FLAG_TUTORIAL_COMPLETED] = false;
        saveSaveSlot(slot);
      }
      writeActiveSaveSlotId(slotId);
      activeSlotIdRef.current = slotId;
      saveContainerToStorage(PACK_STORAGE_KEY, slot.backpack);
      saveContainerToStorage(HOME_STASH_STORAGE_KEY, slot.homeStash);
      saveWeaponArsenalToStorage(slot.weaponArsenal ?? undefined);
      setHomeStash(slot.homeStash);
      homeStashRef.current = slot.homeStash;
      progressionRef.current = slot.progression;
      setSaveSlotEntries(listSaveSlotSummaries());
      setShowTitleScreen(false);
      setMenuOpen(false);
      setStartupState(createInitialStartupLoadState(false));
      const shouldRunTutorial =
        !existing ||
        slot.progression.metaFlags?.[META_FLAG_TUTORIAL_COMPLETED] === false;
      if (shouldRunTutorial) {
        gameplayRef.current = createHomeTownGameplayState(
          slot.progression.metaFlags,
          slot.progression.metaWallet,
          slot.progression.runsCompleted,
          DEFAULT_WANDERER_CONFIG,
          slot.backpack,
        );
        startTutorial(false);
        return;
      }
      applySoloProgressionRecord(slot.progression, {
        backpack: slot.backpack,
        weaponArsenal: slot.weaponArsenal ?? undefined,
      });
    },
    [applySoloProgressionRecord, localPlayer.id, startTutorial],
  );

  const handleDeleteSaveSlot = useCallback((slotId: WanderersSaveSlotId) => {
    deleteSaveSlot(slotId);
    if (activeSlotIdRef.current === slotId) {
      activeSlotIdRef.current = null;
    }
    setSaveSlotEntries(listSaveSlotSummaries());
  }, []);

  const handleReturnToMainMenu = useCallback(() => {
    if (
      !online &&
      activeSlotIdRef.current &&
      progressionHydratedRef.current &&
      !tutorialRef.current
    ) {
      const slotSnapshot = buildActiveSlotSnapshot(activeSlotIdRef.current);
      saveSaveSlot(slotSnapshot);
      progressionRef.current = slotSnapshot.progression;
    }
    tutorialRef.current = null;
    beforeCave.current = null;
    setTutorialState(null);
    setTutorialOutroOpen(false);
    writeActiveSaveSlotId(null);
    activeSlotIdRef.current = null;
    progressionHydratedRef.current = false;
    lastSavedSigRef.current = "";
    setMenuOpen(false);
    closeJournal();
    setEvolutionOpen(false);
    setChestOpen(false);
    setChestStatusMessage(null);
    setNpcModalOpen(false);
    setNpcStatusMessage(null);
    setDebugOpen(false);
    setEnemyLabOpen(false);
    setBossLabOpen(false);
    setEnterWildsConfirmOpen(false);
    setReturnHomeFlow(null);
    setSaveSlotEntries(listSaveSlotSummaries());
    setShowTitleScreen(true);
  }, [buildActiveSlotSnapshot, closeJournal, online]);

  // Hydrate active save slot on refresh, or migrate legacy progress into Slot 1 on the title screen
  useEffect(() => {
    let cancelled = false;
    const activeSlotId = activeSlotIdRef.current;
    if (tutorialRef.current) return;

    if (activeSlotId && !coopSessionRef.current) {
      const slot = loadSaveSlot(activeSlotId);
      if (slot) {
        saveContainerToStorage(PACK_STORAGE_KEY, slot.backpack);
        saveContainerToStorage(HOME_STASH_STORAGE_KEY, slot.homeStash);
        saveWeaponArsenalToStorage(slot.weaponArsenal ?? undefined);
        setHomeStash(slot.homeStash);
        homeStashRef.current = slot.homeStash;
        progressionRef.current = slot.progression;
        if (coopAutoJoinPendingRef.current) {
          gameplayRef.current = {
            ...gameplayRef.current,
            backpack: slot.backpack,
            wallet: { ...slot.progression.metaWallet },
            worldFlags: { ...slot.progression.metaFlags },
          };
          pendingSoloRecordRef.current = slot.progression;
          progressionHydratedRef.current = true;
          return () => {
            cancelled = true;
          };
        }
        if (
          slot.progression.metaFlags?.[META_FLAG_TUTORIAL_COMPLETED] === false
        ) {
          gameplayRef.current = createHomeTownGameplayState(
            slot.progression.metaFlags,
            slot.progression.metaWallet,
            slot.progression.runsCompleted,
            DEFAULT_WANDERER_CONFIG,
            slot.backpack,
          );
          startTutorial(false);
          return;
        }
        applySoloProgressionRecord(slot.progression, {
          backpack: slot.backpack,
          weaponArsenal: slot.weaponArsenal ?? undefined,
        });
        return () => {
          cancelled = true;
        };
      }
      if (!coopAutoJoinPendingRef.current) {
        writeActiveSaveSlotId(null);
        activeSlotIdRef.current = null;
        setSaveSlotEntries(listSaveSlotSummaries());
        setShowTitleScreen(true);
        return () => {
          cancelled = true;
        };
      }
    }

    if (showTitleScreen) {
      if (hasSaveSlotsStore()) {
        setSaveSlotEntries(listSaveSlotSummaries());
        return () => {
          cancelled = true;
        };
      }
      const legacyPack = loadContainerFromStorage(PACK_STORAGE_KEY, 12);
      const legacyStash = loadContainerFromStorage(
        HOME_STASH_STORAGE_KEY,
        HOME_STASH_CAPACITY,
      );
      const legacyArsenal = loadWeaponArsenalFromStorage() ?? null;
      void clientServiceCallers.wanderersProgression
        .get()
        .then((record) => {
          if (cancelled) return;
          const validRecord = isServiceError(record) ? null : record;
          if (
            hasLegacyWanderersProgress({
              backpack: legacyPack,
              homeStash: legacyStash,
              progression: validRecord,
              weaponArsenal: legacyArsenal,
            })
          ) {
            const migrated = createFreshSaveSlot(
              "slot-1",
              validRecord?.playerId ?? localPlayer.id,
            );
            migrated.backpack = legacyPack;
            migrated.homeStash = legacyStash;
            migrated.weaponArsenal = legacyArsenal;
            if (validRecord) {
              migrated.progression = {
                ...validRecord,
                metaFlags: {
                  ...(validRecord.metaFlags ?? {}),
                  [META_FLAG_TUTORIAL_COMPLETED]: true,
                },
              };
              migrated.regionName =
                validRecord.currentZone === "wilds"
                  ? "Tower Ascension"
                  : "Haven Town Square";
              migrated.updatedAt = validRecord.updatedAt || migrated.updatedAt;
            } else {
              migrated.progression.metaFlags = {
                [META_FLAG_TUTORIAL_COMPLETED]: true,
              };
            }
            saveSaveSlot(migrated);
            setSaveSlotEntries(listSaveSlotSummaries());
          }
        })
        .catch(() => {
          if (cancelled) return;
          if (
            hasLegacyWanderersProgress({
              backpack: legacyPack,
              homeStash: legacyStash,
              progression: null,
              weaponArsenal: legacyArsenal,
            })
          ) {
            const migrated = createFreshSaveSlot("slot-1", localPlayer.id);
            migrated.backpack = legacyPack;
            migrated.homeStash = legacyStash;
            migrated.weaponArsenal = legacyArsenal;
            saveSaveSlot(migrated);
            setSaveSlotEntries(listSaveSlotSummaries());
          }
        });
      return () => {
        cancelled = true;
      };
    }

    void clientServiceCallers.wanderersProgression
      .get()
      .then((record) => {
        if (cancelled) return;
        if (isServiceError(record)) {
          progressionHydratedRef.current = true;
          if (!coopAutoJoinPendingRef.current && !coopSessionRef.current) {
            confirmStartupLocation(
              resolveStartupDestination({
                isCoop: false,
                position: stateRef.current.position,
                regionName: "Haven Town Square",
                zone: "home",
              }),
            );
          }
          return;
        }
        progressionRef.current = record;
        // Defer solo hydration while a co-op room rejoin is in progress
        if (coopSessionRef.current) {
          progressionHydratedRef.current = true;
          return;
        }
        if (coopAutoJoinPendingRef.current) {
          pendingSoloRecordRef.current = record;
          return;
        }
        applySoloProgressionRecord(record);
      })
      .catch(() => {
        if (!cancelled) {
          progressionHydratedRef.current = true;
          if (!coopAutoJoinPendingRef.current && !coopSessionRef.current) {
            confirmStartupLocation(
              resolveStartupDestination({
                isCoop: false,
                position: stateRef.current.position,
                regionName: "Haven Town Square",
                zone: "home",
              }),
            );
          }
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    applySoloProgressionRecord,
    clientServiceCallers,
    confirmStartupLocation,
    localPlayer.id,
    showTitleScreen,
    startTutorial,
  ]);

  // Periodic & page-hide autosave so refreshing the browser restores exact position & state
  useEffect(() => {
    const interval = window.setInterval(() => {
      void persistCheckpoint(false);
    }, 2500);
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        void persistCheckpoint(true);
      }
    };
    const handlePageHide = () => {
      void persistCheckpoint(true);
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [persistCheckpoint]);

  const handleReset = useCallback(() => {
    if (online) {
      setMenuOpen(false);
      if (multiplayer.isHost) {
        void multiplayer.startRun({
          initialZone: zoneRef.current === "wilds" ? "wilds" : "home",
          mode: "coop-wilds",
        });
      } else {
        setCoopOpen(true);
      }
      return;
    }
    if (zoneRef.current === "home") {
      handleReturnHome({ completed: false });
      return;
    }
    handleEnterWilds();
  }, [handleEnterWilds, handleReturnHome, multiplayer, online]);

  const handleStartCoopRun = useCallback(async () => {
    if (multiplayer.serverState?.phase !== "playing")
      await multiplayer.startRun({ mode: "coop-wilds" });
  }, [multiplayer]);

  const handleConfirmStats = useCallback(
    (allocation: AllocatedStats) => {
      const result = allocateStatPoints(gameplayRef.current, allocation);
      if (result.gameplay === gameplayRef.current) return;
      gameplayRef.current = result.gameplay;
      const nextStats = result.gameplay.stats;
      stateRef.current = {
        ...stateRef.current,
        health: Math.min(
          nextStats.maxHealth,
          stateRef.current.health + result.healAmount,
        ),
        mana: Math.min(
          nextStats.maxMana,
          stateRef.current.mana + result.manaAmount,
        ),
        maxHealth: nextStats.maxHealth,
        maxMana: nextStats.maxMana,
      };
      setHud((current) => ({
        ...current,
        allocatedStats: result.gameplay.allocatedStats,
        attackDamage: nextStats.attackDamage,
        burnDamagePerSecond: nextStats.burnDamagePerSecond,
        characterScale: nextStats.characterScale,
        defense: nextStats.defense,
        frostBonusDamage: nextStats.frostBonusDamage,
        health: stateRef.current.health,
        inkNovaDamage: nextStats.inkNovaDamage,
        mana: stateRef.current.mana,
        manaRegenPerSecond: nextStats.manaRegenPerSecond,
        maxHealth: nextStats.maxHealth,
        maxMana: nextStats.maxMana,
        moveSpeed: nextStats.moveSpeed,
        unspentStatPoints: result.gameplay.unspentStatPoints,
      }));
      audio.playEffect(THE_WANDERERS_AUDIO_IDS.statAllocate, {
        pitchJitter: 0.05,
        volumeScale: 0.9,
      });
      void persistCheckpoint(true);
    },
    [audio, persistCheckpoint],
  );

  const handleLevelToNextEvolution = useCallback(() => {
    const activeWorld =
      zoneRef.current === "home"
        ? homeWorld
        : getWorldWithClosedRoomDoors(
            wildsWorld,
            gameplayRef.current.worldFlags,
          );
    const advanced = advanceToNextEvolutionMilestone(
      gameplayRef.current,
      stateRef.current.position,
      (pt) =>
        resolveWorldPosition(
          pt,
          activeWorld,
          0.42,
          gameplayRef.current.defeatedEncounterIds,
        ),
    );
    gameplayRef.current = advanced.gameplay;
    if (coopSessionRef.current) {
      notifyCoopAdminLevelChange(coopSessionRef.current, advanced.gameplay);
    }
    const nextStats = advanced.gameplay.stats;
    stateRef.current = {
      ...stateRef.current,
      health: Math.min(
        nextStats.maxHealth,
        stateRef.current.health + advanced.healAmount,
      ),
      maxHealth: nextStats.maxHealth,
      maxMana: nextStats.maxMana,
    };
    setHud((cur) => ({
      ...cur,
      attackDamage: nextStats.attackDamage,
      level: advanced.gameplay.level,
      maxHealth: nextStats.maxHealth,
      maxMana: nextStats.maxMana,
      moveSpeed: nextStats.moveSpeed,
      pendingEvolutionChoice: advanced.gameplay.pendingEvolutionChoice,
      toast: advanced.gameplay.toast,
      unspentStatPoints: advanced.gameplay.unspentStatPoints,
      xp: advanced.gameplay.xp,
      xpToNextLevel: advanced.gameplay.xpToNextLevel,
    }));
    setDebugOpen(false);
    setMenuOpen(false);
    audio.playEffect(THE_WANDERERS_AUDIO_IDS.levelUp, {
      pitchJitter: 0.03,
      volumeScale: 1,
    });
  }, [audio, homeWorld, wildsWorld]);

  const handleLevelDownToPreviousEvolution = useCallback(() => {
    const reverted = revertToPreviousEvolutionMilestone(gameplayRef.current);
    const nextGameplay = reverted.gameplay;
    if (nextGameplay.evolutionFormId) {
      ensureBranchHeroVisualSetRegistered(nextGameplay.evolutionFormId);
    }
    gameplayRef.current = nextGameplay;
    if (coopSessionRef.current) {
      notifyCoopAdminLevelChange(coopSessionRef.current, nextGameplay);
    }
    const nextStats = nextGameplay.stats;
    stateRef.current = {
      ...stateRef.current,
      health: Math.min(nextStats.maxHealth, stateRef.current.health),
      mana: Math.min(nextStats.maxMana, stateRef.current.mana),
      maxHealth: nextStats.maxHealth,
      maxMana: nextStats.maxMana,
    };
    setHud((cur) => ({
      ...cur,
      affinityPath: nextGameplay.affinityPath,
      attackDamage: nextStats.attackDamage,
      burnDamagePerSecond: nextStats.burnDamagePerSecond,
      characterScale: nextStats.characterScale,
      evolutionFormId: nextGameplay.evolutionFormId ?? null,
      evolutionTier: nextGameplay.evolutionTier,
      evolutionTier2FormId: nextGameplay.evolutionTier2FormId ?? null,
      evolutionTier3FormId: nextGameplay.evolutionTier3FormId ?? null,
      frostBonusDamage: nextStats.frostBonusDamage,
      health: stateRef.current.health,
      inkNovaDamage: nextStats.inkNovaDamage,
      leechHealPerHit: nextStats.leechHealPerHit,
      level: nextGameplay.level,
      maxHealth: nextStats.maxHealth,
      maxMana: nextStats.maxMana,
      moveSpeed: nextStats.moveSpeed,
      pendingEvolutionChoice: nextGameplay.pendingEvolutionChoice,
      toast: nextGameplay.toast,
      unspentStatPoints: nextGameplay.unspentStatPoints,
      xp: nextGameplay.xp,
      xpToNextLevel: nextGameplay.xpToNextLevel,
    }));
    setEvolutionOpen(false);
    setInspectedEvolutionGemId(null);
    audio.playEffect(THE_WANDERERS_AUDIO_IDS.statAllocate, {
      pitchJitter: 0.04,
      volumeScale: 0.8,
    });
  }, [audio]);

  const handleSelectEvolution = useCallback(
    (
      choice: AffinityPath,
      formId?: EvolutionBranchFormId,
      loadoutChoice?: EvolutionLoadoutChoice,
    ) => {
      if (formId) {
        ensureBranchHeroVisualSetRegistered(formId);
      }
      const beforeTier = gameplayRef.current.evolutionTier ?? 0;
      const beforeAffinity = gameplayRef.current.affinityPath;
      const beforeFormId = gameplayRef.current.evolutionFormId ?? null;
      const result = selectEvolutionChoice(
        gameplayRef.current,
        choice,
        stateRef.current.position,
        formId,
        loadoutChoice,
      );
      gameplayRef.current = result.gameplay;
      const nextStats = result.gameplay.stats;
      stateRef.current = {
        ...stateRef.current,
        health: Math.min(
          nextStats.maxHealth,
          stateRef.current.health + result.healAmount,
        ),
        maxHealth: nextStats.maxHealth,
        maxMana: nextStats.maxMana,
      };
      setHud((current) => ({
        ...current,
        affinityPath: result.gameplay.affinityPath,
        attackDamage: nextStats.attackDamage,
        burnDamagePerSecond: nextStats.burnDamagePerSecond,
        characterScale: nextStats.characterScale,
        evolutionFormId: result.gameplay.evolutionFormId ?? null,
        evolutionTier: result.gameplay.evolutionTier,
        evolutionTier2FormId: result.gameplay.evolutionTier2FormId ?? null,
        evolutionTier3FormId: result.gameplay.evolutionTier3FormId ?? null,
        frostBonusDamage: nextStats.frostBonusDamage,
        health: stateRef.current.health,
        inkNovaDamage: nextStats.inkNovaDamage,
        leechHealPerHit: nextStats.leechHealPerHit,
        maxHealth: nextStats.maxHealth,
        maxMana: nextStats.maxMana,
        moveSpeed: nextStats.moveSpeed,
        pendingEvolutionChoice: result.gameplay.pendingEvolutionChoice,
        toast: result.gameplay.toast,
      }));
      setEvolutionOpen(false);
      setInspectedEvolutionGemId(null);

      if (result.gameplay.evolutionTier === beforeTier) {
        return;
      }

      // Launch the full-screen hand-drawn ceremonial Evolution transformation!
      const resolvedAffinity = result.gameplay.affinityPath ?? choice;
      const resolvedTier = Math.max(
        1,
        Math.min(3, result.gameplay.evolutionTier || 1),
      ) as ActiveEvolutionTier;
      const spec = getEvolutionTierSpec(
        resolvedAffinity,
        resolvedTier,
        result.gameplay.evolutionFormId,
        result.gameplay.evolutionTier2FormId,
        result.gameplay.evolutionTier3FormId,
      );
      const chips: string[] = [];
      const atkPct = Math.round((spec.baseAttackMult - 1) * 100);
      if (atkPct !== 0) chips.push(`${atkPct > 0 ? "+" : ""}${atkPct}% Attack`);
      if (spec.maxHealthBonus > 0) chips.push(`+${spec.maxHealthBonus} Max HP`);
      if (spec.defenseBonus > 0) chips.push(`+${spec.defenseBonus} Defense`);
      if (spec.moveSpeedBonus !== 0) {
        const pct = Math.round(spec.moveSpeedBonus * 100);
        chips.push(`${pct > 0 ? "+" : ""}${pct}% Move Speed`);
      }
      if (spec.burnRatio > 0) {
        chips.push(`Burn ${Math.round(spec.burnRatio * 100)}%`);
      }
      if (spec.frostRatio > 0) {
        chips.push(`Frost Slow ${Math.round(spec.frostRatio * 100)}%`);
      }
      if (spec.leechRatio > 0) {
        chips.push(`Lifesteal ${Math.round(spec.leechRatio * 100)}%`);
      }
      setEvolutionCutscene({
        afterAffinity: resolvedAffinity,
        afterFormId: result.gameplay.evolutionFormId ?? null,
        afterName: spec.name,
        afterTagline: spec.tagline,
        beforeAffinity,
        beforeFormId,
        color: spec.color,
        id: `evo-cutscene-${Date.now()}`,
        parentTier2FormId: result.gameplay.evolutionTier2FormId ?? null,
        statChips: chips,
        tier: resolvedTier,
      });
    },
    [],
  );

  useEffect(() => {
    const handleKeys = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (
        !activeRoomIdRef.current &&
        tutorialRef.current &&
        event.code !== "Escape" &&
        (tutorialRef.current.introOpen ||
          ["F2", "F3", "F4", "Backquote"].includes(event.code))
      )
        return;
      if (isStartupBlockingInput(startupPhaseRef.current)) return;
      const target = event.target as HTMLElement | null;
      const isTextField =
        target !== null &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (isTextField && event.code !== "Escape") return;
      if (
        (debugOpen ||
          enemyLabOpen ||
          bossLabOpen ||
          npcModalOpen ||
          chestOpen ||
          metaWorkshopMode !== null ||
          merchantOpen ||
          sanctumLoadoutTab !== null ||
          summitCutsceneState !== null ||
          enterWildsConfirmOpen ||
          returnHomeFlow !== null) &&
        !["Escape", "Backquote", "F2", "F3", "F4"].includes(event.code)
      )
        return;
      if (event.code === "Escape") {
        if (menuOpen) return; // Native dialog handles cancel, including reset confirmation.
        event.preventDefault();
        if (enterWildsConfirmOpen) {
          setEnterWildsConfirmOpen(false);
          return;
        }
        if (returnHomeFlow) {
          if (returnHomeFlow.mode === "confirm") {
            setReturnHomeFlow(null);
          }
          return;
        }
        if (chestOpen) {
          setChestOpen(false);
          setChestStatusMessage(null);
          return;
        }
        if (metaWorkshopMode !== null) {
          setMetaWorkshopMode(null);
          setMetaStatusMessage(null);
          return;
        }
        if (merchantOpen) {
          setMerchantOpen(false);
          setMetaStatusMessage(null);
          return;
        }
        if (sanctumLoadoutTab !== null) {
          setSanctumLoadoutTab(null);
          setMetaStatusMessage(null);
          return;
        }
        if (summitCutsceneState !== null) {
          setSummitCutsceneState(null);
          return;
        }
        if (npcModalOpen) {
          gameplayRef.current = closeNpcInteraction(gameplayRef.current);
          setNpcModalOpen(false);
          setNpcStatusMessage(null);
          return;
        }
        if (page) {
          closeJournal();
          return;
        }
        if (bossLabOpen) {
          setBossLabOpen(false);
          return;
        }
        if (enemyLabOpen) {
          setEnemyLabOpen(false);
          return;
        }
        if (debugOpen) {
          setDebugOpen(false);
          return;
        }
        if (coopOpen) {
          setCoopOpen(false);
          return;
        }
        if (evolutionOpen) {
          setEvolutionOpen(false);
          setInspectedEvolutionGemId(null);
          return;
        }
        setMenuOpen((open) => !open);
        return;
      }
      if (event.code === "KeyG" && page && findId) {
        event.preventDefault();
        setPage("Weapons");
        return;
      }
      const requested = (
        {
          KeyB: "Pack",
          KeyC: "Character",
          KeyI: "Pack",
          KeyU: "Boosts",
          KeyV: "Weapons",
        } as Record<string, Page>
      )[event.code];
      if (
        requested &&
        !menuOpen &&
        !evolutionOpen &&
        !activeRelicReveal &&
        !coopOpen &&
        gameplayRef.current.runStatus !== "dead"
      ) {
        event.preventDefault();
        if (page === requested) closeJournal();
        else setPage(requested);
        return;
      }
      if (
        page ||
        coopOpen ||
        chestOpen ||
        metaWorkshopMode !== null ||
        merchantOpen ||
        sanctumLoadoutTab !== null ||
        summitCutsceneState !== null ||
        enterWildsConfirmOpen ||
        returnHomeFlow ||
        evolutionOpen ||
        activeRelicReveal ||
        npcModalOpen
      )
        return;
      if (event.code === "Backquote" || event.code === "F2") {
        event.preventDefault();
        setMenuOpen(false);
        setEnemyLabOpen(false);
        setBossLabOpen(false);
        setDebugOpen((open) => !open);
        return;
      }
      if (event.code === "F3") {
        event.preventDefault();
        setMenuOpen(false);
        setDebugOpen(false);
        setBossLabOpen(false);
        setEnemyLabOpen((open) => !open);
        return;
      }
      if (event.code === "F4") {
        event.preventDefault();
        setMenuOpen(false);
        setDebugOpen(false);
        setEnemyLabOpen(false);
        setBossLabOpen((open) => !open);
        return;
      }
      if (event.code === "KeyR" && gameplayRef.current.runStatus === "dead") {
        event.preventDefault();
        handleReset();
      }
    };
    window.addEventListener("keydown", handleKeys);
    return () => {
      window.removeEventListener("keydown", handleKeys);
    };
  }, [
    bossLabOpen,
    chestOpen,
    closeJournal,
    coopOpen,
    debugOpen,
    enemyLabOpen,
    evolutionOpen,
    activeRelicReveal,
    findId,
    handleReset,
    menuOpen,
    merchantOpen,
    metaWorkshopMode,
    npcModalOpen,
    page,
    sanctumLoadoutTab,
    summitCutsceneState,
    enterWildsConfirmOpen,
    returnHomeFlow,
  ]);

  const handleNavigate = useCallback(
    (point: GridPoint) => {
      if (
        menuOpen ||
        gameplayRef.current.runStatus === "dead" ||
        gameplayRef.current.runStatus === "downed"
      )
        return;
      const safe = resolveWorldPosition(
        point,
        world,
        0.42,
        gameplayRef.current.defeatedEncounterIds,
      );
      stateRef.current = setWandererTarget(
        { ...stateRef.current, mode: "auto" },
        safe,
        world.bounds,
      );
      audio.playEffect(THE_WANDERERS_AUDIO_IDS.waypoint, {
        pitchJitter: 0.08,
      });
    },
    [audio, menuOpen, world],
  );

  const isStartupLoading =
    !showTitleScreen && isStartupBlockingInput(startupState.phase);
  const caveReveal = Boolean(tutorialState && evolutionCutscene);
  // Let the cave reveal breathe, then hand control back without another click.
  useEffect(() => {
    if (!caveReveal) return;
    const timer = window.setTimeout(() => setEvolutionCutscene(null), 4400);
    return () => window.clearTimeout(timer);
  }, [caveReveal]);
  const anyModalOpen =
    caveReveal ||
    showTitleScreen ||
    Boolean(tutorialState?.introOpen) ||
    tutorialOutroOpen ||
    isStartupLoading ||
    menuOpen ||
    page !== null ||
    evolutionOpen ||
    Boolean(activeRelicReveal) ||
    coopOpen ||
    debugOpen ||
    enemyLabOpen ||
    bossLabOpen ||
    npcModalOpen ||
    chestOpen ||
    metaWorkshopMode !== null ||
    merchantOpen ||
    sanctumLoadoutTab !== null ||
    summitCutsceneState !== null ||
    mapTransition !== null ||
    enterWildsConfirmOpen ||
    Boolean(returnHomeFlow);

  // Automatically transition when walking straight through an open town/road exit threshold.
  useEffect(() => {
    if (online || showTitleScreen || anyModalOpen) return;
    const intervalId = window.setInterval(() => {
      if (roadTransitionActiveRef.current) return;
      if (Date.now() < roadTransitionCooldownUntilRef.current) return;
      const dest = findTriggeredRoadExit(
        gameplayRef.current.npcs,
        stateRef.current.position,
      );
      if (dest) {
        triggerRoadTransition(dest);
      }
    }, 70);
    return () => window.clearInterval(intervalId);
  }, [anyModalOpen, online, showTitleScreen, triggerRoadTransition]);

  const handleTriggerDodge = () => {
    if (
      anyModalOpen ||
      gameplayRef.current.runStatus === "dead" ||
      gameplayRef.current.runStatus === "downed" ||
      findActiveBossIntro(gameplayRef.current, stateRef.current.position) !==
        null
    )
      return;
    const movementAim = hudMovementAimRef.current?.() ?? {
      x: stateRef.current.facing,
      y: 0,
    };
    if (online && !coopSessionRef.current) {
      void online.submitDodge(movementAim);
    }
    gameplayRef.current = resetComboOnDodge(gameplayRef.current);
    if (getEquippedMovementAbility(gameplayRef.current)) {
      const castRes = castEquippedMovementAbility(
        gameplayRef.current,
        stateRef.current,
        movementAim,
        world,
      );
      if (castRes.castSucceeded) {
        gameplayRef.current = castRes.gameplay;
        stateRef.current = castRes.wanderer;
        playMovementCastSound(
          getEquippedMovementAbility(gameplayRef.current)?.id,
          audio.playEffect,
        );
      }
      return;
    }
    stateRef.current = requestDodge(
      stateRef.current,
      movementAim,
      getEffectiveDodgeConfig(
        gameplayRef.current,
        world,
        stateRef.current.position,
        DEFAULT_WANDERER_CONFIG,
      ),
    );
  };

  const handleTriggerAbilitySlot = (slotIndex: HotbarSlotIndex) => {
    if (
      anyModalOpen ||
      !isHotbarSlotUnlocked(gameplayRef.current, slotIndex) ||
      gameplayRef.current.runStatus === "dead" ||
      gameplayRef.current.runStatus === "downed" ||
      findActiveBossIntro(gameplayRef.current, stateRef.current.position) !==
        null
    )
      return;
    if (online && !coopSessionRef.current) {
      const slotSpec = ONLINE_HOTBAR_SLOTS[slotIndex];
      void online.submitCastSlot(slotSpec.serverSlot, {
        x: stateRef.current.facing,
        y: 0,
      });
    }
    const slotAb = getEquippedAbilityInSlot(gameplayRef.current, slotIndex);
    if (slotAb?.id === DEFAULT_PUNCH_ABILITY.id) {
      const punch = castEquippedAbility(
        gameplayRef.current,
        slotIndex,
        stateRef.current.position,
        { x: stateRef.current.facing, y: 0 },
        stateRef.current.mana,
        (point) =>
          resolveWorldPosition(
            point,
            world,
            0.42,
            gameplayRef.current.defeatedEncounterIds,
          ),
      );
      gameplayRef.current = punch.gameplay;
      playCombatEventSounds(punch.events, audio.playEffect);
      return;
    }
    if (slotAb?.powerRecipe) {
      const cast = castLivePower(
        gameplayRef.current,
        stateRef.current,
        slotIndex,
        { x: stateRef.current.facing, y: 0 },
        world,
      );
      playLivePowerCastSounds(
        slotAb,
        gameplayRef.current,
        cast,
        audio.playEffect,
      );
      gameplayRef.current = cast.gameplay;
      stateRef.current = cast.wanderer;
      return;
    }
    if (slotAb) {
      const castRes = castEquippedAbility(
        gameplayRef.current,
        slotIndex,
        stateRef.current.position,
        { x: stateRef.current.facing, y: 0 },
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
        playCombatEventSounds(castRes.events, audio.playEffect);
        if (coopSessionRef.current && zoneRef.current !== "home") {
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
    if (slotIndex === 2) {
      handleTriggerInkNova();
    }
  };

  const handleTriggerInkNova = () => {
    if (
      anyModalOpen ||
      gameplayRef.current.runStatus === "dead" ||
      gameplayRef.current.runStatus === "downed" ||
      findActiveBossIntro(gameplayRef.current, stateRef.current.position) !==
        null
    )
      return;
    if (online && !coopSessionRef.current) {
      void online.submitCastSlot("ink-nova", {
        x: stateRef.current.facing,
        y: 0,
      });
    }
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
      playCombatEventSounds(result.events, audio.playEffect);
      if (coopSessionRef.current && zoneRef.current !== "home") {
        for (const cue of collectRelayablePartyCues(result.events)) {
          queuePartySound(
            coopSessionRef.current,
            cue,
            stateRef.current.position,
          );
        }
      }
    }
  };

  const customMovement = hud.equippedMovementSlot ?? null;
  const movementLabel = customMovement ? customMovement.name : "Dodge";
  const movementManaCost = customMovement
    ? customMovement.manaCost
    : DEFAULT_WANDERER_CONFIG.dodgeManaCost;
  const movementCooldownRemaining = customMovement
    ? customMovement.cooldownRemaining
    : hud.dodgeCooldownRemaining;
  const movementCooldownTotal = customMovement
    ? customMovement.cooldownTotal
    : DEFAULT_WANDERER_CONFIG.dodgeCooldownSeconds;
  const cooldownRatio =
    movementCooldownTotal > 0
      ? Math.min(
          1,
          Math.max(0, movementCooldownRemaining / movementCooldownTotal),
        )
      : 0;
  const cooldownAngle = `${Math.round(cooldownRatio * 360)}deg`;
  const isOnCooldown = movementCooldownRemaining > 0.01;
  const isLowMana = hud.mana < movementManaCost;
  const dodgeState = resolveDodgeSlotState(
    isOnCooldown,
    isLowMana,
    customMovement ? false : hud.dodgeReadyFlash,
  );
  const dodgeAriaLabel = formatDodgeAriaLabel(
    isOnCooldown,
    movementCooldownRemaining,
    isLowMana,
    movementManaCost,
    movementLabel,
  );
  const slotStyle: CooldownSlotStyle = customMovement
    ? { "--cooldown-angle": cooldownAngle, borderColor: customMovement.color }
    : { "--cooldown-angle": cooldownAngle };
  const movementButtonIdx =
    ACTION_BUTTON_INDICES.find(
      (i) => actionBindings.slotOrder[i] === "movement",
    ) ?? 4;
  const movementKeyLabel = actionBindings.keybinds[movementButtonIdx].label;
  const movementTitle = customMovement
    ? `${customMovement.name} (${movementKeyLabel}) · ${movementManaCost} MP — ${customMovement.description}`
    : `Dodge (${movementKeyLabel}) · ${movementManaCost} MP`;
  const actionSlotSummaries = ACTION_BUTTON_INDICES.map((btnIdx) => {
    const content = actionBindings.slotOrder[btnIdx];
    if (content === "movement") return movementLabel;
    const equipped = hud.equippedAbilitySlots[content];
    return equipped ? equipped.name : "Empty slot";
  });
  let dodgeButtonContent = <DashIcon className={styles.slotGlyph} />;
  if (isOnCooldown) {
    dodgeButtonContent = (
      <span className={styles.slotTimer}>
        {Math.max(0.1, movementCooldownRemaining).toFixed(1)}
      </span>
    );
  } else if (customMovement) {
    dodgeButtonContent = (
      <AbilitySlotIcon
        color={customMovement.color}
        iconUrl={
          customMovement.iconUrl ??
          resolveMovementAbilityIconUrl(
            getEquippedMovementAbility(gameplayRef.current),
          )
        }
        shortCode={formatMovementShortCode(customMovement.name)}
        size={36}
      />
    );
  }

  const hasInkNova = hud.unlockedAbilities.includes("ink-nova");
  const novaRatio =
    INK_NOVA_COOLDOWN_SECONDS > 0
      ? Math.min(
          1,
          Math.max(0, hud.novaCooldownRemaining / INK_NOVA_COOLDOWN_SECONDS),
        )
      : 0;
  const novaSlotStyle: CooldownSlotStyle = {
    "--cooldown-angle": `${Math.round(novaRatio * 360)}deg`,
  };
  const isNovaOnCooldown = hud.novaCooldownRemaining > 0.01;
  const isNovaLowMana = hud.mana < INK_NOVA_MANA_COST;
  const novaState = resolveDodgeSlotState(
    isNovaOnCooldown,
    isNovaLowMana,
    false,
  );
  const xpPercent = toPercent(hud.xp, hud.xpToNextLevel);

  const inventoryGame = gameplayRef.current;
  const inventoryPosition = stateRef.current.position;
  const pickupCacheRef = useRef<{
    boostPickups: GameplayState["boostPickups"];
    dyingCount: number;
    enemyCount: number;
    evolutionGemPickups: GameplayState["evolutionGemPickups"];
    finds: ReturnType<typeof nearbyGear>;
    foragePickups: GameplayState["foragePickups"];
    gemPickups: GameplayState["gemPickups"];
    itemPickups: GameplayState["itemPickups"];
    lootPickups: GameplayState["lootPickups"];
    nearestEvolutionGem:
      | NonNullable<GameplayState["evolutionGemPickups"]>[number]
      | null;
    posGridX: number;
    posGridY: number;
    runStatus: GameplayState["runStatus"];
    weaponPickups: GameplayState["weaponPickups"];
    worldPrompt: ReturnType<typeof findNearestWorldPrompt>;
  } | null>(null);
  const posGridX = Math.round(inventoryPosition.x * 8);
  const posGridY = Math.round(inventoryPosition.y * 8);
  if (
    !pickupCacheRef.current ||
    pickupCacheRef.current.posGridX !== posGridX ||
    pickupCacheRef.current.posGridY !== posGridY ||
    pickupCacheRef.current.evolutionGemPickups !==
      inventoryGame.evolutionGemPickups ||
    pickupCacheRef.current.gemPickups !== inventoryGame.gemPickups ||
    pickupCacheRef.current.weaponPickups !== inventoryGame.weaponPickups ||
    pickupCacheRef.current.itemPickups !== inventoryGame.itemPickups ||
    pickupCacheRef.current.lootPickups !== inventoryGame.lootPickups ||
    pickupCacheRef.current.boostPickups !== inventoryGame.boostPickups ||
    pickupCacheRef.current.foragePickups !== inventoryGame.foragePickups ||
    pickupCacheRef.current.runStatus !== inventoryGame.runStatus ||
    pickupCacheRef.current.enemyCount !== inventoryGame.enemies.length ||
    pickupCacheRef.current.dyingCount !== inventoryGame.dyingEnemies.length
  ) {
    let nearestEvoGem:
      | NonNullable<GameplayState["evolutionGemPickups"]>[number]
      | null = null;
    let nearestEvoDist = Number.POSITIVE_INFINITY;
    for (const orb of inventoryGame.evolutionGemPickups ?? []) {
      const d = Math.hypot(
        orb.point.x - inventoryPosition.x,
        orb.point.y - inventoryPosition.y,
      );
      if (d <= GEAR_INTERACT_RADIUS && d < nearestEvoDist) {
        nearestEvoDist = d;
        nearestEvoGem = orb;
      }
    }
    const nextFinds = nearbyGear(inventoryGame, inventoryPosition);
    const nextNearest = nextFinds[0];
    pickupCacheRef.current = {
      boostPickups: inventoryGame.boostPickups,
      dyingCount: inventoryGame.dyingEnemies.length,
      enemyCount: inventoryGame.enemies.length,
      evolutionGemPickups: inventoryGame.evolutionGemPickups,
      finds: nextFinds,
      foragePickups: inventoryGame.foragePickups,
      gemPickups: inventoryGame.gemPickups,
      itemPickups: inventoryGame.itemPickups,
      lootPickups: inventoryGame.lootPickups,
      nearestEvolutionGem: nearestEvoGem,
      posGridX,
      posGridY,
      runStatus: inventoryGame.runStatus,
      weaponPickups: inventoryGame.weaponPickups,
      worldPrompt:
        nearestEvoGem || nextNearest
          ? null
          : findNearestWorldPrompt(inventoryGame, inventoryPosition),
    };
  }
  const { finds, nearestEvolutionGem, worldPrompt } = pickupCacheRef.current;
  const nearest = finds[0];
  const pending = finds.find((f) => f.id === findId);
  /** Collect the nearest (or clicked) treasure, supply, or consumable within `[G]` reach into the Pack. */
  const collectWorldLoot = useCallback(
    (preferredLootId?: string): boolean => {
      const result = collectNearestWorldLoot(
        gameplayRef.current,
        stateRef.current.position,
        undefined,
        preferredLootId,
      );
      if (!result.lootId) return false;
      gameplayRef.current = result.gameplay;
      if (result.collected) {
        if (result.gameplay.backpack) {
          saveContainerToStorage(PACK_STORAGE_KEY, result.gameplay.backpack);
        }
        audio.playEffect(THE_WANDERERS_AUDIO_IDS.itemPickup, {
          pitchJitter: 0.06,
          volumeScale: 0.72,
        });
      }
      return true;
    },
    [audio],
  );

  /** Pin a reachable find side-by-side with the Weapons tab without changing inventory. */
  const inspectFind = (id: string) => {
    const match = nearbyGear(
      gameplayRef.current,
      stateRef.current.position,
    ).find((f) => f.id === id);
    if (!match) return;
    if (tutorialRef.current && match.kind === "weapon") {
      const res = takeCaveFind(
        gameplayRef.current,
        stateRef.current.position,
        id,
      );
      if (res?.ok) {
        gameplayRef.current = { ...res.gameplay, toast: null };
        audio.playEffect(THE_WANDERERS_AUDIO_IDS.weaponEquip);
        setNpcVersion((v) => v + 1);
      }
      return;
    }
    setFindId(id);
    setDraggingDropGemIndex(null);
    setHasSelectedTarget(false);
    setFindTarget(suggestedTarget(gameplayRef.current, match));
    setPage("Weapons");
    audio.playEffect(THE_WANDERERS_AUDIO_IDS.itemPickup, {
      pitchJitter: 0.04,
      volumeScale: 0.65,
    });
  };
  /** Drag-extract a pre-installed gem from the inspected ground weapon directly into a socket. */
  const installDropGemFromPendingFind = (
    gemIndex: WeaponGemSocketIndex,
    targetWeaponId: string,
    targetSocket: WeaponGemSocketIndex,
  ) => {
    if (!pending || pending.kind !== "weapon") return;
    const result = extractAndInstallGemFromWeaponDrop(
      gameplayRef.current,
      stateRef.current.position,
      pending.id,
      gemIndex,
      targetWeaponId,
      targetSocket,
    );
    if (!result.ok) return;
    gameplayRef.current = result.gameplay;
    saveWeaponArsenalToStorage(result.gameplay.weaponArsenal);
    audio.playEffect(THE_WANDERERS_AUDIO_IDS.gemSocket, {
      pitchJitter: 0.04,
      volumeScale: 0.95,
    });
    void persistCheckpoint(true);
    setDragTarget(null);
    setDraggingDropGemIndex(null);
    setNpcVersion((v) => v + 1);
  };
  /** Commit a staged ground find (via click or drag-drop onto a pulsing target or Pack). */
  const acceptPendingFind = (action: LootAction) => {
    if (!pending) return;
    const result = takeGear(
      gameplayRef.current,
      stateRef.current.position,
      pending.id,
      action,
      actionBindings,
    );
    if (!result.ok) {
      if (action.kind === "keep") {
        setBackpackStatusMessage(result.message);
      }
      return;
    }
    gameplayRef.current = result.gameplay;
    if (action.kind === "keep") {
      if (result.gameplay.backpack) {
        saveContainerToStorage(PACK_STORAGE_KEY, result.gameplay.backpack);
      }
      setPlaced(null);
      setBackpackStatusMessage(`Stored ${pending.def.name} in your Pack.`);
      setJournalFocus({ itemId: pending.def.id, page: "Pack" });
      setPage("Pack");
      audio.playEffect(THE_WANDERERS_AUDIO_IDS.itemPickup, {
        pitchJitter: 0.05,
        volumeScale: 0.85,
      });
      void persistCheckpoint(true);
      setNpcVersion((v) => v + 1);
      setDragTarget(null);
      setDraggingDropGemIndex(null);
      setHasSelectedTarget(false);
      setFindId(null);
      return;
    }
    setPlaced({
      id: result.weapon?.instanceId,
      message:
        action.kind === "install"
          ? `${result.message} · Socket ${action.socket + 1}`
          : `${pending.def.name} · ${result.message}`,
    });
    setPage("Weapons");
    if (!tutorialRef.current) {
      saveWeaponArsenalToStorage(result.gameplay.weaponArsenal);
    }
    let soundId: (typeof THE_WANDERERS_AUDIO_IDS)[keyof typeof THE_WANDERERS_AUDIO_IDS] =
      THE_WANDERERS_AUDIO_IDS.itemPickup;
    if (action.kind === "install") {
      soundId = THE_WANDERERS_AUDIO_IDS.gemSocket;
    } else if (action.kind === "equip") {
      soundId = THE_WANDERERS_AUDIO_IDS.weaponEquip;
    } else if (pending.kind === "weapon") {
      soundId = THE_WANDERERS_AUDIO_IDS.weaponPickup;
    }
    audio.playEffect(soundId, {
      pitchJitter: 0.04,
      volumeScale: 0.95,
    });
    void persistCheckpoint(true);
    setNpcVersion((v) => v + 1);
    setDragTarget(null);
    setDraggingDropGemIndex(null);
    setHasSelectedTarget(false);
    setFindId(null);
  };
  const placements = useMemo(
    () =>
      pending
        ? gearPlacements(
            inventoryGame,
            inventoryPosition,
            pending,
            actionBindings,
          )
        : [],
    [actionBindings, inventoryGame, inventoryPosition, pending],
  );
  const packDrop = useMemo<PackDropTarget | undefined>(() => {
    if (!pending || pending.kind !== "gem") return undefined;
    const check = canPackStoreGem(inventoryGame, pending.def);
    const allBlocked = placements.every((placement) =>
      Boolean(placement.blocked),
    );
    return {
      action: { kind: "keep" },
      blocked: check.allowed ? undefined : check.reason,
      highlight: allBlocked && check.allowed,
      id: PACK_DROP_PLACEMENT_ID,
      isHovered: dragTarget === PACK_DROP_PLACEMENT_ID,
      label: "Store in Pack",
    };
  }, [dragTarget, inventoryGame, pending, placements]);
  const dropGemPlacements = useMemo(
    () =>
      pending && pending.kind === "weapon" && draggingDropGemIndex !== null
        ? gearPlacementsForDropGem(
            inventoryGame,
            inventoryPosition,
            pending.id,
            draggingDropGemIndex,
            actionBindings,
          )
        : [],
    [
      actionBindings,
      draggingDropGemIndex,
      inventoryGame,
      inventoryPosition,
      pending,
    ],
  );
  /** Show the destination under the pointer without transferring the item. */
  const previewPlacement = (id: string, explicit = false) => {
    const item = placements.find((t) => t.id === id);
    if (!item) return;
    if (explicit) {
      setHasSelectedTarget(true);
    }
    const { action } = item;
    if (action.kind === "install")
      setFindTarget((cur) => ({
        ...cur,
        socket: action.socket,
        weaponId: action.weaponId,
      }));
    else
      setFindTarget((cur) => ({
        ...cur,
        slot: action.slot,
        weaponId: item.weapon?.instanceId ?? cur.weaponId,
      }));
  };

  const handleRelicCollected = useCallback(
    (reveals: RelicRevealPayload[]) => {
      if (reveals.length === 0) return;
      setRelicRevealQueue((current) => [...current, ...reveals]);
      audio.playEffect(THE_WANDERERS_AUDIO_IDS.levelUp, {
        pitchJitter: 0.04,
        volumeScale: 0.72,
      });
    },
    [audio],
  );

  const handleDismissRelicReveal = useCallback(() => {
    setRelicRevealQueue((current) => current.slice(1));
  }, []);

  const handleInspectEvolutionGem = useCallback((gemId: string) => {
    setInspectedEvolutionGemId(gemId);
    setEvolutionOpen(true);
  }, []);

  const handleViewRelicInBoosts = useCallback((relicId: string) => {
    setRelicRevealQueue([]);
    setJournalFocus({ page: "Boosts", relicId });
    setPage("Boosts");
  }, []);

  return (
    <main
      className={styles.screen}
      onContextMenu={(event) => {
        if (!anyModalOpen) {
          event.preventDefault();
        }
      }}
    >
      <GridPlaneCanvas
        actionKeybinds={actionBindings.keybinds}
        actionSlotOrder={actionBindings.slotOrder}
        cameraRef={cameraRef}
        characterImageSrc={characterSrc}
        config={DEFAULT_WANDERER_CONFIG}
        coopSessionRef={coopSessionRef}
        customProps={releaseOverlay?.customProps}
        customTerrainLayers={releaseOverlay?.customTerrainLayers}
        fogRef={fogRef}
        gameplayRef={gameplayRef}
        hasLivingTeammatesRef={activeHasLivingRef}
        hudMovementAimRef={hudMovementAimRef}
        liveZoneRef={zoneRef}
        menuOpen={anyModalOpen}
        onCollectLoot={collectWorldLoot}
        onHudUpdate={setHud}
        onInspectEvolutionGem={handleInspectEvolutionGem}
        onInspectFind={inspectFind}
        online={online}
        onNpcInteract={handleOpenedNpcInteraction}
        onOverworldDeath={handleOverworldDeath}
        onPlayFootstep={audio.playFootstep}
        onPlaySound={audio.playEffect}
        onRelicCollected={handleRelicCollected}
        onTutorialUpdate={handleTutorialUpdate}
        overworldEastGateOpen={overworldUnlocked}
        overworldScreen={overworldScreen}
        playerVisualSet={
          releaseOverlay?.playerVisualSet ??
          getHeroVisualSetForEvolution(hud.affinityPath, hud.evolutionFormId)
        }
        showCoordinates={false}
        stateRef={stateRef}
        teammatesRef={activeTeammatesRef}
        tutorialRef={tutorialRef}
        viewportSizeRef={viewportSizeRef}
        world={world}
        zone={zone}
      />

      {/* Top-left hamburger menu trigger */}
      <button
        aria-label="Open menu (Escape)"
        className={styles.menuTriggerButton}
        onClick={() => setMenuOpen(true)}
        title="Menu (Esc)"
        type="button"
      >
        <Menu aria-hidden="true" size={18} strokeWidth={2.6} />
      </button>

      {/* Top-right notification center & live co-op party strip */}
      <div className={styles.topRightCluster}>
        <div className={styles.topRightBar}>
          {multiplayer.room && multiplayer.room.players.length > 1 ? (
            <section aria-label="Party members" className={styles.partyStrip}>
              {multiplayer.room.players
                .filter((p) => p.id !== localPlayer.id)
                .map((player) => {
                  const livePeer = coopPartyMembers.find(
                    (m) => m.id === player.id,
                  );
                  const member =
                    livePeer ?? multiplayer.room?.gameState.members[player.id];
                  const hpPct = member
                    ? toPercent(member.health, member.maxHealth)
                    : 100;
                  const downed = member?.status === "downed";
                  return (
                    <div
                      className={styles.partyCard}
                      data-downed={downed}
                      key={player.id}
                    >
                      <span
                        className={styles.coopSeatDot}
                        style={{ background: member?.color ?? "#2563eb" }}
                      />
                      <div className={styles.partyCardBody}>
                        <span className={styles.partyCardName}>
                          {player.name}
                          {member?.level ? ` · Lv.${member.level}` : ""}
                          {zone === "wilds" && member
                            ? ` · ${getTowerFloorForX(member.position.x).shortLabel}`
                            : ""}
                          {downed ? " · DOWNED" : ""}
                        </span>
                        <div className={styles.partyHpTrack}>
                          <div
                            className={styles.partyHpFill}
                            style={{ width: `${downed ? 0 : hpPct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
            </section>
          ) : null}
          {!tutorialState && (
            <NotificationCenter
              activeToasts={activeToasts}
              history={notificationHistory}
              isOpen={notificationsOpen}
              onClearHistory={handleClearNotifications}
              onClose={handleCloseNotifications}
              onDismissToasts={clearActiveToasts}
              onSelectNotification={handleSelectNotification}
              onToggleOpen={handleToggleNotifications}
            />
          )}
        </div>
      </div>

      {hud.bossIntro ? (
        <BossIntroCutsceneOverlay cutscene={hud.bossIntro} />
      ) : null}

      {evolutionCutscene ? (
        <EvolutionCutsceneOverlay
          cutscene={evolutionCutscene}
          muted={audio.muted}
          onComplete={() => setEvolutionCutscene(null)}
          onRevealBeat={() => {
            audio.playEffect(THE_WANDERERS_AUDIO_IDS.levelUp, {
              pitchJitter: 0.02,
              volumeScale: 1,
            });
          }}
        />
      ) : null}

      {activeRelicReveal && hud.runStatus !== "dead" ? (
        <RelicRevealModal
          key={activeRelicReveal.id}
          onContinue={handleDismissRelicReveal}
          onViewInBoosts={handleViewRelicInBoosts}
          queuedCount={Math.max(0, relicRevealQueue.length - 1)}
          reveal={activeRelicReveal}
        />
      ) : null}

      {/* Top-center Boss HP bar, Downed notice, Level-Up & Evolution banners */}
      <div className={styles.topStack}>
        {hud.runStatus === "downed" ? (
          <aside aria-live="assertive" className={styles.downedBanner}>
            <strong>YOU ARE DOWNED!</strong> A living teammate can stand in your
            revive circle to resurrect you.
          </aside>
        ) : null}
        {hud.boss && !hud.bossIntro ? (
          <section aria-label="Boss health" className={styles.bossBanner}>
            <div className={styles.bossHeader}>
              <Crown aria-hidden="true" size={16} />
              <span>{hud.boss.name || "Boss"}</span>
              <span className={styles.bossHpText}>
                {Math.ceil(hud.boss.health)}/{hud.boss.maxHealth}
              </span>
            </div>
            <div className={styles.bossTrack}>
              <div
                className={styles.bossFill}
                style={{
                  width: `${toPercent(hud.boss.health, hud.boss.maxHealth)}%`,
                }}
              />
            </div>
            <StatusBadgeTray
              ariaLabel="Boss status effects"
              badges={hud.boss.statuses}
              compact={true}
            />
          </section>
        ) : null}

        {hud.levelUpCelebration && !tutorialState && !page ? (
          <button
            className={styles.levelUpCelebrationBanner}
            onClick={() => setPage("Character")}
            type="button"
          >
            <Sparkles aria-hidden="true" size={16} />
            <span>
              <strong>LEVEL {hud.level}!</strong>
              {hud.unspentStatPoints > 0
                ? ` +${hud.unspentStatPoints} Stat Pts · Press [C] to allocate`
                : " Power surges through you"}
            </span>
          </button>
        ) : null}
      </div>

      {/* Bottom-left vitals frame + Pack quick shortcut + right-justified status tray */}
      <div className={styles.bottomLeftStack}>
        <div className={styles.bottomLeftTopRow}>
          {!tutorialState && (
            <div className={styles.bottomLeftQuickTags}>
              <button
                aria-label="Open Pack (B)"
                className={styles.packQuickShortcut}
                data-has-haul={(hud.backpackHaulCount ?? 0) > 0}
                onClick={() => setPage("Pack")}
                title={
                  zone === "wilds"
                    ? "Items in your Pack come home with you [B]"
                    : "Open your Pack [B]"
                }
                type="button"
              >
                <span className={styles.packShortcutIcon}>
                  <Backpack aria-hidden="true" size={14} strokeWidth={2.5} />
                </span>
                <span className={styles.packShortcutLabel}>
                  Pack{" "}
                  <strong>
                    {hud.backpackHaulStacks ?? 0}/{hud.backpackCapacity ?? 12}
                  </strong>
                </span>
                {(hud.backpackHaulValue ?? 0) > 0 ? (
                  <span className={styles.packShortcutValue}>
                    ~{hud.backpackHaulValue}g
                  </span>
                ) : null}
                <kbd className={styles.packShortcutKey}>B</kbd>
              </button>
            </div>
          )}
          <StatusBadgeTray
            ariaLabel="Active player status effects"
            badges={hud.playerStatuses}
          />
        </div>
        <section
          aria-label="Character vitals"
          className={styles.vitalsFrame}
          data-hurt={hud.playerHurtFlash}
        >
          <button
            aria-label="Inspect character sheet (C)"
            className={styles.portraitFrame}
            data-dashing={hud.activity === "dodging"}
            data-has-points={hud.unspentStatPoints > 0}
            onClick={() => setPage("Character")}
            title="Inspect Character [C]"
            type="button"
          >
            <Image
              alt=""
              height={60}
              src={
                releaseOverlay?.playerVisualSet
                  ? characterSrc
                  : getHeroPortraitForEvolution(
                      hud.affinityPath,
                      hud.evolutionFormId,
                    )
              }
              unoptimized={true}
              width={60}
            />
            <span
              className={styles.levelBadge}
              data-level-up={hud.levelUpCelebration}
            >
              Lv.{hud.level}
            </span>
            {hud.unspentStatPoints > 0 ? (
              <span className={styles.pointsBadge}>
                +{hud.unspentStatPoints}
              </span>
            ) : (
              <Sparkle
                aria-hidden="true"
                className={styles.sparkle}
                fill="#ffcf44"
                size={19}
              />
            )}
          </button>
          <div className={styles.metersStack}>
            <VitalMeter
              label="Health"
              max={hud.maxHealth}
              shield={hud.barrierAmount ?? 0}
              shieldRemainingSeconds={hud.barrierRemainingSeconds ?? 0}
              value={hud.health}
            />
            <VitalMeter
              cost={DEFAULT_WANDERER_CONFIG.dodgeManaCost}
              label="Mana"
              max={hud.maxMana}
              value={hud.mana}
            />
            <div className={styles.xpRow}>
              <div aria-hidden="true" className={styles.xpTrack}>
                <div
                  className={styles.xpFill}
                  data-level-up={hud.levelUpCelebration}
                  style={{ width: `${xpPercent}%` }}
                />
              </div>
              <span className={styles.xpLabel}>
                XP {hud.xp}/{hud.xpToNextLevel}
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Bottom-center nearby Pickup / NPC / Portal interact prompt */}
      {nearestEvolutionGem && !anyModalOpen ? (
        <button
          className={styles.npcInteractPrompt}
          onClick={() => {
            setInspectedEvolutionGemId(nearestEvolutionGem.id);
            setEvolutionOpen(true);
          }}
          type="button"
        >
          <kbd>G</kbd>
          <Sparkles color={nearestEvolutionGem.color} size={16} />
          <span>{nearestEvolutionGem.label}</span>
          {coopSessionRef.current !== null ? (
            <span
              aria-label="Private to you"
              className={styles.privateDropIcon}
              role="img"
              title="Private — only you can see or take this gem"
            >
              <Lock aria-hidden="true" size={12} strokeWidth={2.6} />
            </span>
          ) : null}
        </button>
      ) : null}
      {!nearestEvolutionGem && nearest && !anyModalOpen ? (
        <button
          className={styles.npcInteractPrompt}
          onClick={() => inspectFind(nearest.id)}
          type="button"
        >
          <kbd>G</kbd>
          {nearest.kind === "ability" && nearest.def.id === "ink-nova" ? (
            // biome-ignore lint/performance/noImgElement: static hand-drawn Ink Nova icon under public/the-wanderers/abilities/
            <img
              alt=""
              aria-hidden="true"
              draggable={false}
              height={18}
              src={getAbilityIconSrc("ink-nova")}
              style={{ objectFit: "contain" }}
              width={18}
            />
          ) : (
            <Sparkles color={nearest.def.color} size={16} />
          )}
          <span>
            {nearest.def.name}
            {finds.length > 1 ? ` (+${finds.length - 1})` : ""}
          </span>
          {coopSessionRef.current !== null &&
          isPerPlayerBossDrop(nearest.id) ? (
            <span
              aria-label="Private to you"
              className={styles.privateDropIcon}
              role="img"
              title="Private — only you can take this boss drop"
            >
              <Lock aria-hidden="true" size={12} strokeWidth={2.6} />
            </span>
          ) : null}
        </button>
      ) : null}
      {!nearestEvolutionGem &&
      !nearest &&
      worldPrompt?.kind === "loot" &&
      !anyModalOpen ? (
        <button
          className={styles.npcInteractPrompt}
          onClick={() => collectWorldLoot(worldPrompt.id)}
          type="button"
        >
          <kbd>G</kbd>
          <Sparkles color={worldPrompt.accentColor} size={16} />
          {worldPrompt.label}
        </button>
      ) : null}
      {!nearestEvolutionGem &&
      !nearest &&
      worldPrompt &&
      worldPrompt.kind !== "loot" &&
      !anyModalOpen ? (
        <div className={styles.npcInteractPrompt}>
          <kbd>G</kbd>
          <Sparkles color={worldPrompt.accentColor} size={16} />
          {worldPrompt.label}
        </div>
      ) : null}
      {!nearestEvolutionGem &&
      !nearest &&
      !worldPrompt &&
      hud.nearbyNpc &&
      !anyModalOpen ? (
        <button
          className={styles.npcInteractPrompt}
          onClick={() => {
            const interacted = interactWithNearestNpc(
              gameplayRef.current,
              stateRef.current.position,
            );
            if (interacted.opened) {
              gameplayRef.current = interacted.gameplay;
              handleOpenedNpcInteraction();
            }
          }}
          type="button"
        >
          <kbd>G</kbd>
          <span>{hud.nearbyNpc.promptLabel}</span>
        </button>
      ) : null}

      {/* Bottom-center action dock: button 4 (circular, default Space) left of buttons 0..3 */}
      <div className={styles.actionDock}>
        {(() => {
          const leftContent = actionBindings.slotOrder[4];
          const leftKeyLabel = actionBindings.keybinds[4].label;
          if (leftContent === "movement") {
            return (
              <div className={styles.dodgeWrap}>
                <button
                  aria-label={dodgeAriaLabel}
                  className={styles.dodgeControl}
                  data-buffered={customMovement ? false : hud.dodgeBuffered}
                  data-state={dodgeState}
                  onClick={handleTriggerDodge}
                  style={slotStyle}
                  title={movementTitle}
                  type="button"
                >
                  {isOnCooldown ? (
                    <span
                      aria-hidden="true"
                      className={styles.dodgeCooldownRadial}
                    />
                  ) : null}
                  {dodgeButtonContent}
                </button>
                <span aria-hidden="true" className={styles.dodgeKey}>
                  {leftKeyLabel}
                </span>
              </div>
            );
          }
          const leftEquipped = hud.equippedAbilitySlots[leftContent];
          if (leftEquipped) {
            const cdRatio =
              leftEquipped.cooldownTotal > 0
                ? Math.min(
                    1,
                    Math.max(
                      0,
                      leftEquipped.cooldownRemaining /
                        leftEquipped.cooldownTotal,
                    ),
                  )
                : 0;
            const isLeftCd = leftEquipped.cooldownRemaining > 0.01;
            const leftVisualState = resolveDodgeSlotState(
              isLeftCd,
              hud.mana < leftEquipped.manaCost,
              false,
            );
            const leftStyle: CooldownSlotStyle = {
              "--cooldown-angle": `${Math.round(cdRatio * 360)}deg`,
              borderColor: leftEquipped.color,
            };
            return (
              <div className={styles.dodgeWrap}>
                <button
                  aria-label={`${leftEquipped.name} (${leftKeyLabel}), costs ${leftEquipped.manaCost} mana`}
                  className={styles.dodgeControl}
                  data-state={leftVisualState}
                  onClick={() => handleTriggerAbilitySlot(leftContent)}
                  style={leftStyle}
                  title={`${leftEquipped.name} (${leftKeyLabel}) · ${leftEquipped.manaCost} MP — ${leftEquipped.description}`}
                  type="button"
                >
                  {isLeftCd ? (
                    <span
                      aria-hidden="true"
                      className={styles.dodgeCooldownRadial}
                    />
                  ) : null}
                  {isLeftCd ? (
                    <span className={styles.slotTimer}>
                      {Math.max(0.1, leftEquipped.cooldownRemaining).toFixed(1)}
                    </span>
                  ) : (
                    <AbilitySlotIcon
                      color={leftEquipped.color}
                      iconUrl={
                        leftEquipped.iconUrl ??
                        resolveAbilityWeaponIconUrl(
                          getEquippedAbilityInSlot(
                            gameplayRef.current,
                            leftContent,
                          ),
                          gameplayRef.current.weaponArsenal?.weapons.find(
                            (w) => w.equippedSlot === leftContent,
                          )?.weaponKey,
                        )
                      }
                      key={leftEquipped.iconUrl ?? leftEquipped.id}
                      shortCode={leftEquipped.name.slice(0, 3).toUpperCase()}
                    />
                  )}
                </button>
                <span aria-hidden="true" className={styles.dodgeKey}>
                  {leftKeyLabel}
                </span>
              </div>
            );
          }
          return (
            <div className={styles.dodgeWrap}>
              <div
                aria-hidden="true"
                className={styles.dodgeControl}
                data-state="ready"
                style={{ opacity: 0.55 }}
              />
              <span aria-hidden="true" className={styles.dodgeKey}>
                {leftKeyLabel}
              </span>
            </div>
          );
        })()}

        {zone === "home" ? (
          <div className={styles.townSafePill}>
            <Home aria-hidden="true" size={14} />
            {overworldScreen === "bramblewick"
              ? "Bramblewick · Safe Zone"
              : "Haven Town · Safe Zone"}
          </div>
        ) : (
          <section
            aria-label="Character abilities"
            className={styles.abilityBar}
          >
            {HOTBAR_SLOT_INDICES.map((btnIdx) => {
              const keyLabel = actionBindings.keybinds[btnIdx].label;
              const content = actionBindings.slotOrder[btnIdx];
              if (content === "movement") {
                return (
                  <div className={styles.slotWrap} key={`btn-${btnIdx}`}>
                    <button
                      aria-label={dodgeAriaLabel}
                      className={styles.abilitySlot}
                      data-state={dodgeState}
                      onClick={handleTriggerDodge}
                      style={slotStyle}
                      title={movementTitle}
                      type="button"
                    >
                      {isOnCooldown ? (
                        <span
                          aria-hidden="true"
                          className={styles.cooldownRadial}
                        />
                      ) : null}
                      {dodgeButtonContent}
                    </button>
                    <span aria-hidden="true" className={styles.slotKey}>
                      {keyLabel}
                    </span>
                  </div>
                );
              }
              const slotIdx = content;
              const isSlotUnlocked = isHotbarSlotUnlocked(
                hud.evolutionTier ?? 0,
                slotIdx,
              );
              if (!isSlotUnlocked) {
                const unlockLevel = getHotbarSlotUnlockLevel(slotIdx);
                return (
                  <div className={styles.slotWrap} key={keyLabel}>
                    <div
                      aria-label={`${keyLabel} locked until Lv. ${unlockLevel} evolution`}
                      className={styles.lockedSlot}
                      role="img"
                      title={`${keyLabel} · Unlocks at Lv. ${unlockLevel} evolution`}
                    >
                      <Lock aria-hidden="true" size={13} strokeWidth={2.2} />
                      <span className={styles.lockedSlotLevel}>
                        Lv.{unlockLevel}
                      </span>
                    </div>
                    <span aria-hidden="true" className={styles.slotKeyMuted}>
                      {keyLabel}
                    </span>
                  </div>
                );
              }
              const equipped = hud.equippedAbilitySlots[slotIdx];
              if (equipped) {
                const cdRatio =
                  equipped.cooldownTotal > 0
                    ? Math.min(
                        1,
                        Math.max(
                          0,
                          equipped.cooldownRemaining / equipped.cooldownTotal,
                        ),
                      )
                    : 0;
                const isSlotCd = equipped.cooldownRemaining > 0.01;
                const isSlotLowMp = hud.mana < equipped.manaCost;
                const slotVisualState = resolveDodgeSlotState(
                  isSlotCd,
                  isSlotLowMp,
                  false,
                );
                const abSlotStyle: CooldownSlotStyle = {
                  "--cooldown-angle": `${Math.round(cdRatio * 360)}deg`,
                  borderColor: equipped.color,
                };
                return (
                  <div className={styles.slotWrap} key={keyLabel}>
                    <button
                      aria-label={`${equipped.name} (${keyLabel}), costs ${equipped.manaCost} mana`}
                      className={styles.abilitySlot}
                      data-state={slotVisualState}
                      onClick={() => handleTriggerAbilitySlot(slotIdx)}
                      style={abSlotStyle}
                      title={`${equipped.name} (${keyLabel}) · ${equipped.manaCost} MP — ${equipped.description}`}
                      type="button"
                    >
                      {isSlotCd ? (
                        <span
                          aria-hidden="true"
                          className={styles.cooldownRadial}
                        />
                      ) : null}
                      {isSlotCd ? (
                        <span className={styles.slotTimer}>
                          {Math.max(0.1, equipped.cooldownRemaining).toFixed(1)}
                        </span>
                      ) : (
                        <AbilitySlotIcon
                          color={equipped.color}
                          iconUrl={
                            equipped.iconUrl ??
                            resolveAbilityWeaponIconUrl(
                              getEquippedAbilityInSlot(
                                gameplayRef.current,
                                slotIdx,
                              ),
                              gameplayRef.current.weaponArsenal?.weapons.find(
                                (w) => w.equippedSlot === slotIdx,
                              )?.weaponKey,
                            )
                          }
                          key={equipped.iconUrl ?? equipped.id}
                          shortCode={equipped.name.slice(0, 3).toUpperCase()}
                        />
                      )}
                    </button>
                    {equipped.maxCharges && equipped.maxCharges > 1 ? (
                      <span className={styles.slotChargeBadge}>
                        {equipped.charges ?? 0}
                      </span>
                    ) : null}
                    <span aria-hidden="true" className={styles.slotKey}>
                      {keyLabel}
                    </span>
                  </div>
                );
              }
              if (slotIdx === 2 && hasInkNova) {
                return (
                  <div className={styles.slotWrap} key={keyLabel}>
                    <button
                      aria-label={`Ink Nova, costs ${INK_NOVA_MANA_COST} mana`}
                      className={styles.abilitySlot}
                      data-state={novaState}
                      onClick={handleTriggerInkNova}
                      style={novaSlotStyle}
                      title={`Ink Nova (Q) · ${INK_NOVA_MANA_COST} MP`}
                      type="button"
                    >
                      {isNovaOnCooldown ? (
                        <span
                          aria-hidden="true"
                          className={styles.cooldownRadial}
                        />
                      ) : null}
                      {isNovaOnCooldown ? (
                        <span className={styles.slotTimer}>
                          {hud.novaCooldownRemaining.toFixed(1)}
                        </span>
                      ) : (
                        // biome-ignore lint/performance/noImgElement: static hand-drawn Ink Nova icon under public/the-wanderers/abilities/
                        <img
                          alt=""
                          aria-hidden="true"
                          className={styles.slotWeaponIcon}
                          draggable={false}
                          src={getAbilityIconSrc("ink-nova")}
                        />
                      )}
                    </button>
                    <span aria-hidden="true" className={styles.slotKey}>
                      {keyLabel}
                    </span>
                  </div>
                );
              }
              return (
                <div
                  aria-hidden="true"
                  className={`${styles.slotWrap} ${styles.slotWrapEmpty}`}
                  key={keyLabel}
                >
                  <div className={styles.emptySlot} />
                  <span className={styles.slotKeyMuted}>{keyLabel}</span>
                </div>
              );
            })}
          </section>
        )}
      </div>

      {/* Bottom-right fog-of-war minimap */}
      {!tutorialState && (
        <MiniMap
          cameraRef={cameraRef}
          exploredPercent={hud.exploredPercent}
          fogRef={fogRef}
          gameplayRef={gameplayRef}
          onNavigate={handleNavigate}
          regionName={hud.regionName}
          stateRef={stateRef}
          teammatesRef={activeTeammatesRef}
          viewportSizeRef={viewportSizeRef}
          world={world}
        />
      )}

      {/* Escape menu modal */}
      {menuOpen ? (
        <PauseMenuModal
          actionKeybinds={actionBindings.keybinds}
          actionSlotSummaries={actionSlotSummaries}
          evolutionTier={hud.evolutionTier}
          inTutorial={Boolean(tutorialState) && !multiplayer.isOnlineRoom}
          level={hud.level}
          musicVolume={audio.musicVolume}
          muted={audio.muted}
          onLevelDownToPreviousEvolution={handleLevelDownToPreviousEvolution}
          onLevelToNextEvolution={handleLevelToNextEvolution}
          online={Boolean(online)}
          onOpenBossLab={() => {
            setMenuOpen(false);
            setDebugOpen(false);
            setEnemyLabOpen(false);
            setBossLabOpen(true);
          }}
          onOpenCoop={() => {
            setMenuOpen(false);
            setCoopOpen(true);
          }}
          onOpenEnemyLab={() => {
            setMenuOpen(false);
            setDebugOpen(false);
            setBossLabOpen(false);
            setEnemyLabOpen(true);
          }}
          onOpenPowerLab={() => {
            setMenuOpen(false);
            setEnemyLabOpen(false);
            setBossLabOpen(false);
            setDebugOpen(true);
          }}
          onRebindActionButton={handleRebindActionButton}
          onResetActionKeybinds={handleResetActionKeybinds}
          onResume={() => setMenuOpen(false)}
          onReturnToMainMenu={online ? undefined : handleReturnToMainMenu}
          onSetMusicVolume={audio.setMusicVolume}
          onSetSfxVolume={audio.setSfxVolume}
          onSkipTutorial={
            tutorialState ? () => finishTutorial(true) : undefined
          }
          onTeleportToRoom={handleTeleportToRoom}
          onToggleOverworld={handleToggleOverworld}
          onToggleZone={() => {
            if (zone === "home") {
              if (online) {
                setMenuOpen(false);
                setEnterWildsConfirmOpen(true);
              } else {
                handleEnterWilds();
              }
            } else {
              requestReturnHome();
            }
          }}
          overworldUnlocked={overworldUnlocked}
          partyLabel={
            multiplayer.room
              ? `Party ${multiplayer.room.players.length}/${multiplayer.room.maxPlayers}`
              : null
          }
          regionName={hud.regionName}
          sfxVolume={audio.sfxVolume}
          zone={zone}
        />
      ) : null}
      {/* Simple 1–4 player Co-op Lobby modal */}
      {coopOpen ? (
        <CoopLobbyModal
          error={multiplayer.error}
          isHost={multiplayer.isHost}
          localPlayerId={localPlayer.id}
          onClose={() => setCoopOpen(false)}
          onCreateRoom={async () => {
            await multiplayer.createRoom();
          }}
          onJoinRoom={async (code) => {
            await multiplayer.joinRoom(code);
          }}
          onLeaveRoom={async () => {
            await multiplayer.leaveRoom();
          }}
          onPlayerNameChange={handlePlayerNameChange}
          onStartRun={handleStartCoopRun}
          playerName={localPlayer.name}
          room={multiplayer.room}
          status={multiplayer.status}
        />
      ) : null}

      {/* Wild Evolution Choice modal (opened by pressing [G] on an Evolution Orb or [T]) */}
      {evolutionOpen && hud.pendingEvolutionChoice && hud.runStatus !== "dead"
        ? (() => {
            const inspectedOrb = inspectedEvolutionGemId
              ? (gameplayRef.current.evolutionGemPickups?.find(
                  (gem) => gem.id === inspectedEvolutionGemId,
                ) ?? null)
              : null;
            const currentHotbarSlots = HOTBAR_SLOT_INDICES.map((slot) => {
              const ability = getEquippedAbilityInSlot(
                gameplayRef.current,
                slot,
              );
              if (!ability) return null;
              const weaponKey = gameplayRef.current.weaponArsenal?.weapons.find(
                (w) => w.equippedSlot === slot,
              )?.weaponKey;
              return {
                color: ability.color,
                iconUrl:
                  ability.iconUrl ??
                  resolveAbilityWeaponIconUrl(ability, weaponKey),
                name: ability.name,
                slot,
              };
            });
            const equippedMove = getEquippedMovementAbility(
              gameplayRef.current,
            );
            const currentMovement = equippedMove
              ? {
                  color: equippedMove.color,
                  iconUrl:
                    equippedMove.iconUrl ??
                    resolveMovementAbilityIconUrl(equippedMove) ??
                    THE_WANDERERS_MOVEMENT_ICONS.dodge,
                  name: equippedMove.name,
                }
              : {
                  color: "#64748b",
                  iconUrl: THE_WANDERERS_MOVEMENT_ICONS.dodge,
                  name: "Dodge Roll",
                };
            return (
              <EvolutionChoiceModal
                characterSrc={characterSrc}
                currentAffinity={hud.affinityPath}
                currentFormId={hud.evolutionFormId}
                currentHotbarSlots={currentHotbarSlots}
                currentMovement={currentMovement}
                currentTier2FormId={hud.evolutionTier2FormId}
                focusedAffinity={inspectedOrb?.affinity ?? null}
                focusedFormId={
                  (inspectedOrb?.formId as EvolutionBranchFormId | undefined) ??
                  null
                }
                level={hud.level}
                nextTier={
                  Math.min(
                    3,
                    (hud.evolutionTier ?? 0) + 1,
                  ) as ActiveEvolutionTier
                }
                onClose={() => {
                  setEvolutionOpen(false);
                  setInspectedEvolutionGemId(null);
                }}
                onSelect={handleSelectEvolution}
              />
            );
          })()
        : null}

      {/* Death overlay — full restart at Origin Clearing with zero carry-over */}
      {hud.runStatus === "dead" && overworldScreen !== "wilds" ? (
        <div className={styles.menuBackdrop}>
          <div
            aria-labelledby="wanderers-death-title"
            aria-modal="true"
            className={styles.menuCard}
            role="dialog"
          >
            <div className={styles.overlayBadge} data-tone="death">
              <Skull aria-hidden="true" size={24} />
            </div>
            <h2 className={styles.menuTitle} id="wanderers-death-title">
              You Fell in the Wilds
            </h2>
            <p className={styles.menuSubtitle}>
              Every run restarts at Origin Clearing at Level 1 with nothing
              carried over.
            </p>
            <div className={styles.runSummaryGrid}>
              <div>
                <span>Level</span>
                <strong>{hud.level}</strong>
              </div>
              <div>
                <span>Defeated</span>
                <strong>{hud.runStats.enemiesDefeated}</strong>
              </div>
              <div>
                <span>Items</span>
                <strong>{hud.runStats.itemsFound}</strong>
              </div>
              <div>
                <span>Explored</span>
                <strong>{hud.exploredPercent}%</strong>
              </div>
            </div>
            <div className={styles.menuActions}>
              <button
                className={styles.menuPrimary}
                onClick={() =>
                  requestReturnHome({ completed: false, skipConfirm: true })
                }
                type="button"
              >
                <Home aria-hidden="true" size={15} />
                Return to Haven Town
              </button>
              <button
                className={styles.menuItem}
                onClick={handleReset}
                type="button"
              >
                <RotateCcw aria-hidden="true" size={15} />
                Jump Back into Wilds (R)
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Character Power Lab (` or F2) */}
      {debugOpen ? (
        <AdminDebugDrawer
          gameplayRef={gameplayRef}
          onClose={() => setDebugOpen(false)}
          onLevelToNextEvolution={handleLevelToNextEvolution}
          onOpenEvolution={() => {
            const cur = gameplayRef.current;
            const prepared =
              (cur.evolutionTier ?? 0) === 0
                ? ensureEvolutionGemOrbsSpawned(
                    { ...cur, pendingEvolutionChoice: true },
                    stateRef.current.position,
                  )
                : advanceToNextEvolutionMilestone(
                    cur,
                    stateRef.current.position,
                  ).gameplay;
            gameplayRef.current = prepared;
            if (coopSessionRef.current) {
              notifyCoopAdminLevelChange(coopSessionRef.current, prepared);
            }
            setHud((h) => ({
              ...h,
              level: prepared.level,
              pendingEvolutionChoice: prepared.pendingEvolutionChoice,
            }));
            setDebugOpen(false);
            setInspectedEvolutionGemId(null);
            if (prepared.pendingEvolutionChoice) {
              setEvolutionOpen(true);
            }
          }}
          onOpenPack={() => setPage("Pack")}
          onOpenWeaponForge={() => setPage("Weapons")}
          onSyncNow={() => {
            const g = gameplayRef.current;
            setHud((cur) => ({
              ...cur,
              unspentStatPoints: g.unspentStatPoints,
            }));
            setNpcVersion((v) => v + 1);
            void persistCheckpoint(true);
          }}
          previewOnly={false}
          stateRef={stateRef}
          world={world}
          zone={zone}
        />
      ) : null}
      {/* Enemy Lab (F3) */}
      {enemyLabOpen ? (
        <EnemyLabModal
          gameplayRef={gameplayRef}
          onClose={() => setEnemyLabOpen(false)}
          onSyncNow={() => {
            const g = gameplayRef.current;
            setHud((cur) => ({
              ...cur,
              unspentStatPoints: g.unspentStatPoints,
            }));
          }}
          previewOnly={Boolean(multiplayer.room)}
          stateRef={stateRef}
          world={world}
        />
      ) : null}
      {/* Boss Lab (F4) */}
      {bossLabOpen ? (
        <BossLabModal
          gameplayRef={gameplayRef}
          onClose={() => setBossLabOpen(false)}
          onSyncNow={() => {
            const g = gameplayRef.current;
            setHud((cur) => ({
              ...cur,
              unspentStatPoints: g.unspentStatPoints,
            }));
          }}
          previewOnly={Boolean(multiplayer.room)}
          stateRef={stateRef}
          world={world}
        />
      ) : null}
      {page && hud.runStatus !== "dead" ? (
        <Journal
          change={(nextPage) => {
            setJournalFocus(null);
            setPage(nextPage);
          }}
          close={closeJournal}
          packDrop={packDrop}
          page={page}
          sidePanel={
            pending ? (
              <CompareFind
                accept={acceptPendingFind}
                actionKeybinds={actionBindings.keybinds}
                actionSlotOrder={actionBindings.slotOrder}
                dropGemPlacements={dropGemPlacements}
                find={pending}
                game={gameplayRef.current}
                hasSelectedTarget={hasSelectedTarget}
                key={pending.id}
                onDragTarget={setDragTarget}
                onDropGemDragEnd={() => setDraggingDropGemIndex(null)}
                onDropGemDragStart={setDraggingDropGemIndex}
                onInstallDropGem={installDropGemFromPendingFind}
                onPreview={(id) => previewPlacement(id, false)}
                others={finds}
                packDrop={packDrop}
                packOpen={page === "Pack"}
                placements={placements}
                position={stateRef.current.position}
                select={inspectFind}
                showWeapons={() => setPage("Weapons")}
                target={findTarget}
                weaponsOpen={page === "Weapons"}
              />
            ) : undefined
          }
        >
          {page === "Character" && (
            <CharacterSheetModal
              characterSrc={
                releaseOverlay?.playerVisualSet
                  ? characterSrc
                  : getHeroPortraitForEvolution(
                      hud.affinityPath,
                      hud.evolutionFormId,
                    )
              }
              hud={hud}
              onClose={closeJournal}
              onConfirmStats={handleConfirmStats}
            />
          )}
          {page === "Weapons" && (
            <WeaponForgeModal
              actionKeybinds={actionBindings.keybinds}
              actionSlotOrder={actionBindings.slotOrder}
              activeSocket={
                pending && pending.kind === "gem"
                  ? findTarget.socket
                  : undefined
              }
              activeWeaponId={pending ? findTarget.weaponId : undefined}
              focusedTarget={
                journalFocus?.page === "Weapons" ? journalFocus : null
              }
              gameplay={gameplayRef.current}
              initialWeaponId={placed?.id}
              key={placed?.id ?? "weapons"}
              onClose={closeJournal}
              onDropWeapon={(weaponInstanceId) => {
                const pos = stateRef.current.position;
                const dropPoint = resolveWorldPosition(
                  { x: pos.x + stateRef.current.facing * 1.4, y: pos.y },
                  world,
                );
                const res = dropWeaponFromLoadout(
                  gameplayRef.current,
                  weaponInstanceId,
                  dropPoint,
                );
                gameplayRef.current = res.gameplay;
                if (res.ok) {
                  saveWeaponArsenalToStorage(res.gameplay.weaponArsenal);
                  audio.playEffect(THE_WANDERERS_AUDIO_IDS.weaponUnequip, {
                    pitchJitter: 0.04,
                    volumeScale: 0.85,
                  });
                  void persistCheckpoint(true);
                }
                setNpcVersion((v) => v + 1);
                return { message: res.message, ok: res.ok };
              }}
              onMoveGem={(fromWeaponId, fromSocket, toWeaponId, toSocket) => {
                const res = moveGemBetweenWeapons(
                  gameplayRef.current,
                  fromWeaponId,
                  fromSocket,
                  toWeaponId,
                  toSocket,
                );
                gameplayRef.current = res.gameplay;
                if (res.ok) {
                  saveWeaponArsenalToStorage(res.gameplay.weaponArsenal);
                  audio.playEffect(THE_WANDERERS_AUDIO_IDS.gemSocket, {
                    pitchJitter: 0.04,
                    volumeScale: 0.9,
                  });
                  void persistCheckpoint(true);
                }
                setNpcVersion((v) => v + 1);
                return { message: res.message, ok: res.ok };
              }}
              onSwapActionButtons={handleSwapActionButtons}
              onSwapHotbarSlots={(fromSlot, toSlot) => {
                gameplayRef.current = moveOrSwapWeaponHotbarSlot(
                  gameplayRef.current,
                  fromSlot,
                  toSlot,
                );
                saveWeaponArsenalToStorage(gameplayRef.current.weaponArsenal);
                audio.playEffect(THE_WANDERERS_AUDIO_IDS.weaponEquip, {
                  pitchJitter: 0.04,
                  volumeScale: 0.85,
                });
                void persistCheckpoint(true);
                setNpcVersion((v) => v + 1);
              }}
              onUninstallGem={(weaponInstanceId, socketIndex) => {
                const pos = stateRef.current.position;
                const dropPoint = resolveWorldPosition(
                  {
                    x: pos.x + stateRef.current.facing * 1.1,
                    y: pos.y - 0.5,
                  },
                  world,
                );
                const res = dropGemFromWeapon(
                  gameplayRef.current,
                  weaponInstanceId,
                  socketIndex,
                  dropPoint,
                );
                gameplayRef.current = res.gameplay;
                if (res.ok) {
                  saveWeaponArsenalToStorage(res.gameplay.weaponArsenal);
                  audio.playEffect(THE_WANDERERS_AUDIO_IDS.gemUnsocket, {
                    pitchJitter: 0.04,
                    volumeScale: 0.85,
                  });
                  void persistCheckpoint(true);
                }
                setNpcVersion((v) => v + 1);
                return { message: res.message, ok: res.ok };
              }}
              pendingFind={
                pending
                  ? {
                      accept: acceptPendingFind,
                      draggingDropGem:
                        draggingDropGemIndex !== null
                          ? {
                              gemIndex: draggingDropGemIndex,
                              placements: dropGemPlacements,
                            }
                          : null,
                      dragTarget,
                      find: pending,
                      hasSelectedTarget,
                      placements,
                      preview: previewPlacement,
                      targetSlot: findTarget.slot,
                    }
                  : undefined
              }
              receipt={placed?.message}
            />
          )}
          {page === "Boosts" && (
            <BoostsPanel
              allies={coopTeammatesRef.current}
              focusedTarget={
                journalFocus?.page === "Boosts" ? journalFocus : null
              }
              gameplay={gameplayRef.current}
              onClose={closeJournal}
              onDropPassive={(passiveId, ally) => {
                const origin = ally ? ally.position : stateRef.current.position;
                const dropPoint = resolveWorldPosition(
                  ally
                    ? { x: origin.x + 1.25, y: origin.y }
                    : {
                        x: origin.x + stateRef.current.facing * 1.45,
                        y: origin.y,
                      },
                  world,
                );
                const res = dropStandalonePassive(
                  gameplayRef.current,
                  passiveId,
                  dropPoint,
                  ally?.name,
                );
                gameplayRef.current = res.gameplay;
                setBoostsStatusMessage(res.message);
                setNpcVersion((v) => v + 1);
                if (res.ok) void persistCheckpoint(true);
              }}
              onDropRelic={(itemIndex, ally) => {
                const origin = ally ? ally.position : stateRef.current.position;
                const dropPoint = resolveWorldPosition(
                  ally
                    ? { x: origin.x + 1.25, y: origin.y }
                    : {
                        x: origin.x + stateRef.current.facing * 1.45,
                        y: origin.y,
                      },
                  world,
                );
                const res = dropCollectedRelic(
                  gameplayRef.current,
                  itemIndex,
                  dropPoint,
                  ally?.name,
                );
                gameplayRef.current = res.gameplay;
                if (res.ok) {
                  const nextStats = res.gameplay.stats;
                  stateRef.current = {
                    ...stateRef.current,
                    health: Math.min(
                      nextStats.maxHealth,
                      stateRef.current.health,
                    ),
                    maxHealth: nextStats.maxHealth,
                    maxMana: nextStats.maxMana,
                  };
                  void persistCheckpoint(true);
                }
                setBoostsStatusMessage(res.message);
                setNpcVersion((v) => v + 1);
              }}
              statusMessage={boostsStatusMessage}
            />
          )}
          {page === "Pack" && (
            <BackpackModal
              focusedItemId={
                journalFocus?.page === "Pack"
                  ? (journalFocus.itemId ?? null)
                  : null
              }
              gameplay={gameplayRef.current}
              onClose={closeJournal}
              onDropSlot={(slotIndex, quantity) => {
                const bag = getBackpackState(gameplayRef.current);
                const slot = bag.slots[slotIndex];
                if (slot && getGemIdFromBackpackStack(slot)) {
                  const pos = stateRef.current.position;
                  const dropPoint = resolveWorldPosition(
                    { x: pos.x + stateRef.current.facing * 1.1, y: pos.y },
                    world,
                  );
                  const res = takeGemFromPackToGround(
                    gameplayRef.current,
                    slotIndex,
                    dropPoint,
                    (p) => resolveWorldPosition(p, world),
                  );
                  gameplayRef.current = res.gameplay;
                  if (res.ok && res.gameplay.backpack) {
                    saveContainerToStorage(
                      PACK_STORAGE_KEY,
                      res.gameplay.backpack,
                    );
                    void persistCheckpoint(true);
                  }
                  setBackpackStatusMessage(
                    res.ok
                      ? `Dropped ${res.gemDef.name} on the ground.`
                      : res.message,
                  );
                  setNpcVersion((v) => v + 1);
                  return;
                }
                const res = dropBackpackSlot(
                  gameplayRef.current,
                  slotIndex,
                  quantity,
                );
                gameplayRef.current = res.gameplay;
                if (res.ok && res.gameplay.backpack) {
                  saveContainerToStorage(
                    PACK_STORAGE_KEY,
                    res.gameplay.backpack,
                  );
                }
                setBackpackStatusMessage(
                  res.ok
                    ? `Dropped ${res.removedItem?.name ?? "item"}.`
                    : "This item cannot be dropped.",
                );
                setNpcVersion((v) => v + 1);
              }}
              onEquipGem={(slotIndex) => {
                const pos = stateRef.current.position;
                const res = takeGemFromPackToGround(
                  gameplayRef.current,
                  slotIndex,
                  pos,
                  (p) => resolveWorldPosition(p, world),
                );
                if (!res.ok) {
                  setBackpackStatusMessage(res.message);
                  return;
                }
                gameplayRef.current = res.gameplay;
                if (res.gameplay.backpack) {
                  saveContainerToStorage(
                    PACK_STORAGE_KEY,
                    res.gameplay.backpack,
                  );
                }
                audio.playEffect(THE_WANDERERS_AUDIO_IDS.itemPickup, {
                  pitchJitter: 0.04,
                  volumeScale: 0.72,
                });
                const gemFind = nearbyGear(res.gameplay, pos).find(
                  (f) => f.id === res.gemPickupId,
                );
                if (gemFind) {
                  setFindId(gemFind.id);
                  setHasSelectedTarget(false);
                  setFindTarget(suggestedTarget(res.gameplay, gemFind));
                  setJournalFocus(null);
                  setPage("Weapons");
                }
                void persistCheckpoint(true);
                setNpcVersion((v) => v + 1);
              }}
              onSort={() => {
                const bag = getBackpackState(gameplayRef.current);
                gameplayRef.current = {
                  ...gameplayRef.current,
                  backpack: sortBackpack(bag),
                };
                setBackpackStatusMessage("Backpack sorted.");
                setNpcVersion((v) => v + 1);
              }}
              onUseSlot={(slotIndex) => {
                const res = consumeBackpackSlot(gameplayRef.current, slotIndex);
                gameplayRef.current = res.gameplay;
                if (res.ok) {
                  const nextStats = res.gameplay.stats;
                  const nextHealth = res.fullHeal
                    ? nextStats.maxHealth
                    : stateRef.current.health + res.healAmount;
                  const nextMana = res.fullHeal
                    ? nextStats.maxMana
                    : stateRef.current.mana + res.manaAmount;
                  stateRef.current = {
                    ...stateRef.current,
                    health: Math.min(
                      nextStats.maxHealth,
                      Math.max(1, nextHealth),
                    ),
                    mana: Math.min(nextStats.maxMana, Math.max(0, nextMana)),
                    maxHealth: nextStats.maxHealth,
                    maxMana: nextStats.maxMana,
                  };
                  setBackpackStatusMessage(
                    `Used ${res.usedItem?.name ?? "item"}.`,
                  );
                } else {
                  setBackpackStatusMessage(res.reason ?? "Cannot use item.");
                }
                setNpcVersion((v) => v + 1);
              }}
              packDrop={packDrop}
              statusMessage={backpackStatusMessage}
            />
          )}
        </Journal>
      ) : null}
      {/* NPC Interaction Modal (Shop / Dialogue / Service / Custom) */}
      {npcModalOpen && gameplayRef.current.activeNpcInteraction ? (
        <NpcInteractionModal
          gameplay={gameplayRef.current}
          onBuyOffer={(npcId, offerId, interactionId) => {
            const res = purchaseNpcShopOffer(
              gameplayRef.current,
              npcId,
              offerId,
              {
                health: stateRef.current.health,
                mana: stateRef.current.mana,
                maxHealth: stateRef.current.maxHealth,
                maxMana: stateRef.current.maxMana,
                recomputeStats: (g) => {
                  const chosenEvo = g.chosenCustomEvolutionId
                    ? (g.customEvolutions?.find(
                        (e) => e.branchId === g.chosenCustomEvolutionId,
                      ) ?? null)
                    : null;
                  return computeDerivedStats(
                    g.level,
                    g.collectedItems,
                    g.affinityPath,
                    DEFAULT_WANDERER_CONFIG,
                    g.allocatedStats,
                    g.activeCustomPassives ?? [],
                    chosenEvo,
                  );
                },
              },
              interactionId,
            );
            gameplayRef.current = res.gameplay;
            if (res.ok) {
              const nextStats = res.gameplay.stats;
              const nextHealth = Math.min(
                nextStats.maxHealth,
                Math.max(
                  1,
                  stateRef.current.health - res.spentHealth + res.healAmount,
                ),
              );
              const nextMana = Math.min(
                nextStats.maxMana,
                Math.max(
                  0,
                  stateRef.current.mana - res.spentMana + res.manaAmount,
                ),
              );
              stateRef.current = {
                ...stateRef.current,
                health: nextHealth,
                mana: nextMana,
                maxHealth: nextStats.maxHealth,
                maxMana: nextStats.maxMana,
              };
              setNpcStatusMessage("Purchase complete.");
            } else {
              setNpcStatusMessage(res.reason ?? "Cannot purchase offer.");
            }
            setNpcVersion((v) => v + 1);
          }}
          onClose={() => {
            gameplayRef.current = closeNpcInteraction(gameplayRef.current);
            setNpcModalOpen(false);
            setNpcStatusMessage(null);
          }}
          onCustomAction={(actionTag, data) => {
            gameplayRef.current = closeNpcInteraction(gameplayRef.current);
            setNpcModalOpen(false);
            setNpcStatusMessage(null);
            if (actionTag === ACTION_ENTER_WILDS) {
              setEnterWildsConfirmOpen(true);
              return;
            }
            if (actionTag === ACTION_RETURN_HOME) {
              requestReturnHome();
              return;
            }
            if (actionTag === ACTION_OPEN_STASH) {
              setChestStatusMessage(null);
              setChestOpen(true);
              return;
            }
            if (actionTag === ACTION_REPLAY_TUTORIAL) {
              startTutorial(true);
              return;
            }
            if (actionTag === ACTION_TUTORIAL_EXIT) {
              setTutorialOutroOpen(true);
              return;
            }
            if (actionTag === ACTION_OPEN_BLACKSMITH) {
              setMetaStatusMessage(null);
              setMetaWorkshopMode("blacksmith");
              return;
            }
            if (actionTag === ACTION_OPEN_GEMOLOGIST) {
              setMetaStatusMessage(null);
              setMetaWorkshopMode("gemologist");
              return;
            }
            if (actionTag === ACTION_OPEN_MERCHANT) {
              setMetaStatusMessage(null);
              setMerchantOpen(true);
              return;
            }
            if (actionTag === ACTION_OPEN_SANCTUM_LOADOUT) {
              const requestedMode =
                data?.tab === "relic" || data?.tab === "gem"
                  ? data.tab
                  : "weapon";
              setMetaStatusMessage(null);
              setSanctumLoadoutTab(requestedMode);
              return;
            }
            if (actionTag === ACTION_REPLAY_SUMMIT_LOOKOUT) {
              setSummitCutsceneState({ isReplay: true });
            }
          }}
          onExecuteService={(npcId, serviceId, interactionId) => {
            const res = executeNpcService(
              gameplayRef.current,
              npcId,
              serviceId,
              {
                health: stateRef.current.health,
                mana: stateRef.current.mana,
                maxHealth: stateRef.current.maxHealth,
                maxMana: stateRef.current.maxMana,
              },
              interactionId,
            );
            gameplayRef.current = res.gameplay;
            if (res.ok) {
              const nextStats = res.gameplay.stats;
              const healedHealth = res.fullHeal
                ? nextStats.maxHealth
                : stateRef.current.health - res.spentHealth + res.healAmount;
              const nextMana = res.fullHeal
                ? nextStats.maxMana
                : stateRef.current.mana - res.spentMana + res.manaAmount;
              stateRef.current = {
                ...stateRef.current,
                health: Math.min(
                  nextStats.maxHealth,
                  Math.max(1, healedHealth),
                ),
                mana: Math.min(nextStats.maxMana, Math.max(0, nextMana)),
                maxHealth: nextStats.maxHealth,
                maxMana: nextStats.maxMana,
              };
              setNpcStatusMessage(
                res.action ? `${res.action.label} applied.` : "Done.",
              );
            } else {
              setNpcStatusMessage(res.reason ?? "Cannot use service.");
            }
            setNpcVersion((v) => v + 1);
          }}
          onSelectDialogueChoice={(choiceId) => {
            const res = selectNpcDialogueChoice(gameplayRef.current, choiceId);
            gameplayRef.current = res.gameplay;
            void persistCheckpoint(true);
            if (res.closed) {
              setNpcModalOpen(false);
              setNpcStatusMessage(null);
              return;
            }
            setNpcStatusMessage(null);
            setNpcVersion((v) => v + 1);
          }}
          onSellBackpackItem={(npcId, slotIndex, quantity, interactionId) => {
            const res = sellBackpackItemToNpc(
              gameplayRef.current,
              npcId,
              slotIndex,
              quantity,
              interactionId,
            );
            gameplayRef.current = res.gameplay;
            if (res.ok) {
              setNpcStatusMessage(
                `Sold ${res.soldItem?.name ?? "item"} ×${res.quantitySold} for ${res.earned} ${res.currencyId ?? "coins"}.`,
              );
            } else {
              setNpcStatusMessage(res.reason ?? "Cannot sell item.");
            }
            setNpcVersion((v) => v + 1);
          }}
          onSellItem={(npcId, itemIndex, interactionId) => {
            const res = sellItemToNpc(
              gameplayRef.current,
              npcId,
              itemIndex,
              {
                recomputeStats: (g) => {
                  const chosenEvo = g.chosenCustomEvolutionId
                    ? (g.customEvolutions?.find(
                        (e) => e.branchId === g.chosenCustomEvolutionId,
                      ) ?? null)
                    : null;
                  return computeDerivedStats(
                    g.level,
                    g.collectedItems,
                    g.affinityPath,
                    DEFAULT_WANDERER_CONFIG,
                    g.allocatedStats,
                    g.activeCustomPassives ?? [],
                    chosenEvo,
                  );
                },
              },
              interactionId,
            );
            gameplayRef.current = res.gameplay;
            if (res.ok) {
              const nextStats = res.gameplay.stats;
              stateRef.current = {
                ...stateRef.current,
                health: Math.min(stateRef.current.health, nextStats.maxHealth),
                mana: Math.min(stateRef.current.mana, nextStats.maxMana),
                maxHealth: nextStats.maxHealth,
                maxMana: nextStats.maxMana,
              };
              setNpcStatusMessage(
                `Sold ${res.soldItem?.name ?? "item"} for ${res.earned} ${res.currencyId ?? "coins"}.`,
              );
            } else {
              setNpcStatusMessage(res.reason ?? "Cannot sell item.");
            }
            setNpcVersion((v) => v + 1);
          }}
          playerContext={{
            health: stateRef.current.health,
            mana: stateRef.current.mana,
            maxHealth: stateRef.current.maxHealth,
            maxMana: stateRef.current.maxMana,
          }}
          statusMessage={npcStatusMessage}
        />
      ) : null}
      {/* Haven Town Storage Chest */}
      {(() => {
        if (!chestOpen) return null;
        const persistChestAndPack = (
          nextStash: BackpackState,
          nextBackpack?: BackpackState,
        ) => {
          homeStashRef.current = nextStash;
          setHomeStash(nextStash);
          saveContainerToStorage(HOME_STASH_STORAGE_KEY, nextStash);
          if (nextBackpack) {
            gameplayRef.current = {
              ...gameplayRef.current,
              backpack: nextBackpack,
            };
            saveContainerToStorage(PACK_STORAGE_KEY, nextBackpack);
          }
          persistTownMetaProgress({
            backpack: nextBackpack ?? getBackpackState(gameplayRef.current),
            homeStash: nextStash,
          });
        };

        return (
          <HomeChestModal
            backpack={getBackpackState(gameplayRef.current)}
            onAutoStack={() => {
              const res = autoStackToStash(
                getBackpackState(gameplayRef.current),
                homeStash,
              );
              persistChestAndPack(res.stash, res.backpack);
              setChestStatusMessage(
                res.depositedItems > 0
                  ? `Auto-stacked ${res.depositedItems} matching ${res.depositedItems === 1 ? "item" : "items"} into Town Vault.`
                  : "No matching items in your Pack to stack.",
              );
              setNpcVersion((v) => v + 1);
            }}
            onClose={() => {
              setChestOpen(false);
              setChestStatusMessage(null);
            }}
            onDepositAll={() => {
              const res = depositAllToStash(
                getBackpackState(gameplayRef.current),
                homeStash,
              );
              persistChestAndPack(res.stash, res.backpack);
              setChestStatusMessage(
                res.depositedItems > 0
                  ? `Stored ${res.depositedItems} ${res.depositedItems === 1 ? "item" : "items"} in your Town Vault.`
                  : "Vault is full or Pack is empty.",
              );
              setNpcVersion((v) => v + 1);
            }}
            onSortPack={() => {
              const sorted = sortBackpack(
                getBackpackState(gameplayRef.current),
              );
              persistChestAndPack(homeStash, sorted);
              setChestStatusMessage("Sorted your Pack.");
              setNpcVersion((v) => v + 1);
            }}
            onSortStash={() => {
              const sorted = sortBackpack(homeStash);
              persistChestAndPack(sorted);
              setChestStatusMessage("Sorted your Town Vault.");
            }}
            onStoreFromPack={(slotIndex) => {
              const res = transferSlotBetweenContainers(
                getBackpackState(gameplayRef.current),
                homeStash,
                slotIndex,
              );
              if (!res.ok) {
                setChestStatusMessage(res.reason ?? "Could not store item.");
                return;
              }
              persistChestAndPack(res.target, res.source);
              setChestStatusMessage(null);
              setNpcVersion((v) => v + 1);
            }}
            onTakeAll={() => {
              const res = withdrawAllFromStash(
                getBackpackState(gameplayRef.current),
                homeStash,
              );
              persistChestAndPack(res.stash, res.backpack);
              setChestStatusMessage(
                res.depositedItems > 0
                  ? `Moved ${res.depositedItems} ${res.depositedItems === 1 ? "item" : "items"} to your Pack.`
                  : "Your Pack is full or Town Vault is empty.",
              );
              setNpcVersion((v) => v + 1);
            }}
            onTakeFromStash={(slotIndex) => {
              const res = transferSlotBetweenContainers(
                homeStash,
                getBackpackState(gameplayRef.current),
                slotIndex,
              );
              if (!res.ok) {
                setChestStatusMessage(res.reason ?? "Your Pack is full.");
                return;
              }
              persistChestAndPack(res.source, res.target);
              setChestStatusMessage(null);
              setNpcVersion((v) => v + 1);
            }}
            stash={homeStash}
            statusMessage={chestStatusMessage}
          />
        );
      })()}
      {/* Return Home Confirmation & Waystone Portal Transition */}
      {returnHomeFlow ? (
        <ReturnHomeModal
          characterSrc={characterSrc}
          completed={returnHomeFlow.completed}
          gameplay={gameplayRef.current}
          mode={returnHomeFlow.mode}
          onCancel={() => setReturnHomeFlow(null)}
          onCommitSwap={commitReturnHomeSwap}
          onConfirm={() => {
            audio.playEffect(THE_WANDERERS_AUDIO_IDS.waypoint, {
              pitchJitter: 0.03,
              volumeScale: 0.9,
            });
            setReturnHomeFlow((cur) =>
              cur ? { ...cur, mode: "transition" } : null,
            );
          }}
          onOpenPack={() => {
            setReturnHomeFlow(null);
            setPage("Pack");
          }}
          onTransitionComplete={finishReturnHomeTransition}
        />
      ) : null}
      {/* Bram (Blacksmith) & Lyra (Gemologist) Crafting Tent Modal */}
      {metaWorkshopMode ? (
        <MetaWorkshopModal
          backpack={getBackpackState(gameplayRef.current)}
          gameplay={gameplayRef.current}
          mode={metaWorkshopMode}
          onClose={() => {
            setMetaWorkshopMode(null);
            setMetaStatusMessage(null);
          }}
          onCraft={(recipe) => {
            const res = craftMetaRecipe(
              gameplayRef.current,
              getBackpackState(gameplayRef.current),
              homeStashRef.current,
              recipe,
            );
            if (!res.ok) {
              setMetaStatusMessage(res.reason ?? "Cannot craft right now.");
              return;
            }
            gameplayRef.current = res.gameplay;
            homeStashRef.current = res.stash;
            setHomeStash(res.stash);
            saveContainerToStorage(PACK_STORAGE_KEY, res.backpack);
            saveContainerToStorage(HOME_STASH_STORAGE_KEY, res.stash);
            persistTownMetaProgress({
              backpack: res.backpack,
              homeStash: res.stash,
              metaFlags: res.gameplay.worldFlags,
              metaWallet: res.gameplay.wallet,
            });
            setMetaStatusMessage(
              recipe.kind === "weapon"
                ? "Forged! Now available at the Sanctum Armory Rack."
                : "Crafted! Now available to socket in the Tower Sanctum.",
            );
            setNpcVersion((v) => v + 1);
          }}
          onMarkMet={(flagKey) => {
            gameplayRef.current = setWorldFlag(
              gameplayRef.current,
              flagKey,
              true,
            );
            void persistCheckpoint(true);
            setNpcVersion((v) => v + 1);
          }}
          stash={homeStash}
          statusMessage={metaStatusMessage}
        />
      ) : null}
      {/* Milo (Merchant) Trade Tent Modal */}
      {merchantOpen ? (
        <MerchantMarketModal
          backpack={getBackpackState(gameplayRef.current)}
          gameplay={gameplayRef.current}
          onBuyOffer={(offer, quantity) => {
            const res = buyFromMerchant(
              gameplayRef.current,
              getBackpackState(gameplayRef.current),
              homeStashRef.current,
              offer,
              quantity,
            );
            if (!res.ok) {
              setMetaStatusMessage(res.reason ?? "Cannot buy right now.");
              return;
            }
            gameplayRef.current = res.gameplay;
            homeStashRef.current = res.stash;
            setHomeStash(res.stash);
            saveContainerToStorage(PACK_STORAGE_KEY, res.backpack);
            saveContainerToStorage(HOME_STASH_STORAGE_KEY, res.stash);
            persistTownMetaProgress({
              backpack: res.backpack,
              homeStash: res.stash,
              metaFlags: res.gameplay.worldFlags,
              metaWallet: res.gameplay.wallet,
            });
            const whereNote =
              res.storedInVault > 0
                ? ` (${res.storedInVault} overflow stored in Town Vault)`
                : "";
            setMetaStatusMessage(
              `Bought ${res.boughtQuantity}× ${offer.definition.name} for ${res.spentCoins}g${whereNote}.`,
            );
            setNpcVersion((v) => v + 1);
          }}
          onClose={() => {
            setMerchantOpen(false);
            setMetaStatusMessage(null);
          }}
          onMarkMet={(flagKey) => {
            gameplayRef.current = setWorldFlag(
              gameplayRef.current,
              flagKey,
              true,
            );
            void persistCheckpoint(true);
            setNpcVersion((v) => v + 1);
          }}
          onSellAllTreasures={() => {
            const res = sellAllTreasuresToMerchant(
              gameplayRef.current,
              getBackpackState(gameplayRef.current),
              homeStashRef.current,
              true,
            );
            if (!res.ok) {
              setMetaStatusMessage(res.reason ?? "Nothing to sell.");
              return;
            }
            gameplayRef.current = res.gameplay;
            homeStashRef.current = res.stash;
            setHomeStash(res.stash);
            saveContainerToStorage(PACK_STORAGE_KEY, res.backpack);
            saveContainerToStorage(HOME_STASH_STORAGE_KEY, res.stash);
            persistTownMetaProgress({
              backpack: res.backpack,
              homeStash: res.stash,
              metaFlags: res.gameplay.worldFlags,
              metaWallet: res.gameplay.wallet,
            });
            setMetaStatusMessage(
              `Sold ${res.soldQuantity} ${res.soldQuantity === 1 ? "treasure" : "treasures"} for +${res.earnedCoins}g!`,
            );
            setNpcVersion((v) => v + 1);
          }}
          onSellSlot={(source, slotIndex, quantity) => {
            const res = sellContainerSlotToMerchant(
              gameplayRef.current,
              getBackpackState(gameplayRef.current),
              homeStashRef.current,
              source,
              slotIndex,
              quantity,
            );
            if (!res.ok) {
              setMetaStatusMessage(res.reason ?? "Could not sell item.");
              return;
            }
            gameplayRef.current = res.gameplay;
            homeStashRef.current = res.stash;
            setHomeStash(res.stash);
            saveContainerToStorage(PACK_STORAGE_KEY, res.backpack);
            saveContainerToStorage(HOME_STASH_STORAGE_KEY, res.stash);
            persistTownMetaProgress({
              backpack: res.backpack,
              homeStash: res.stash,
              metaFlags: res.gameplay.worldFlags,
              metaWallet: res.gameplay.wallet,
            });
            setMetaStatusMessage(
              `Sold ${res.soldQuantity} for +${res.earnedCoins}g.`,
            );
            setNpcVersion((v) => v + 1);
          }}
          stash={homeStash}
          statusMessage={metaStatusMessage}
        />
      ) : null}
      {/* Smooth storybook map loading overlay when walking out a town/road exit */}
      {mapTransition ? (
        <MapTransitionOverlay
          destinationLabel={mapTransition.destination.destinationLabel}
          eyebrow={mapTransition.destination.eyebrow}
          stageText={mapTransition.stageText}
          subtitle={mapTransition.destination.subtitle}
          visible={mapTransition.visible}
        />
      ) : null}
      {/* First-Time Summit Lookout & Tower Spirit Cutscene (also replayable at Summit Lookout) */}
      {summitCutsceneState ? (
        <SummitLookoutCutscene
          isReplay={summitCutsceneState.isReplay}
          onClose={() => {
            const wasFirstClear = !summitCutsceneState.isReplay;
            setSummitCutsceneState(null);
            if (wasFirstClear) {
              gameplayRef.current = {
                ...gameplayRef.current,
                toast: {
                  accentColor: "#fbbf24",
                  body: "Earth, Fire, and Frost crests now await at the Relic Pedestal in your Level 0 Sanctum.",
                  id: `summit-crests:${Date.now()}`,
                  remainingSeconds: 5.2,
                  title: "✦ Threefold Blessing Unlocked",
                },
              };
            }
          }}
        />
      ) : null}
      {/* Pre-Run Loadout Station Modal (discrete Weapon Rack / Gem Altar / Relic Pedestal) */}
      {sanctumLoadoutTab ? (
        <SanctumLoadoutModal
          gameplay={gameplayRef.current}
          mode={sanctumLoadoutTab}
          onAddGem={(gemId) => {
            const res = addStartingGemInFlags(
              gameplayRef.current.worldFlags,
              gemId,
            );
            if (!res.ok) {
              setMetaStatusMessage(res.reason ?? "Cannot socket gem.");
              return;
            }
            const next = applySanctumMetaLoadout(
              { ...gameplayRef.current, worldFlags: res.flags },
              (g) =>
                computeDerivedStats(
                  g.level,
                  g.collectedItems,
                  g.affinityPath,
                  DEFAULT_WANDERER_CONFIG,
                  g.allocatedStats,
                  g.activeCustomPassives ?? [],
                  null,
                  g.evolutionTier,
                  g.evolutionFormId,
                  g.evolutionTier2FormId,
                  g.evolutionTier3FormId,
                ),
            );
            gameplayRef.current = next;
            persistTownMetaProgress({ metaFlags: next.worldFlags });
            setMetaStatusMessage("Gem socketed into your starting weapon.");
            setNpcVersion((v) => v + 1);
          }}
          onClose={() => {
            setSanctumLoadoutTab(null);
            setMetaStatusMessage(null);
          }}
          onRemoveGem={(socketIndex) => {
            const nextFlags = removeStartingGemInFlags(
              gameplayRef.current.worldFlags,
              socketIndex,
            );
            const next = applySanctumMetaLoadout(
              { ...gameplayRef.current, worldFlags: nextFlags },
              (g) =>
                computeDerivedStats(
                  g.level,
                  g.collectedItems,
                  g.affinityPath,
                  DEFAULT_WANDERER_CONFIG,
                  g.allocatedStats,
                  g.activeCustomPassives ?? [],
                  null,
                  g.evolutionTier,
                  g.evolutionFormId,
                  g.evolutionTier2FormId,
                  g.evolutionTier3FormId,
                ),
            );
            gameplayRef.current = next;
            persistTownMetaProgress({ metaFlags: next.worldFlags });
            setMetaStatusMessage("Removed gem from starting weapon.");
            setNpcVersion((v) => v + 1);
          }}
          onSelectRelic={(relicId) => {
            const res = setStartingRelicInFlags(
              gameplayRef.current.worldFlags,
              relicId,
            );
            if (!res.ok) {
              setMetaStatusMessage(res.reason ?? "Relic is locked.");
              return;
            }
            const next = applySanctumMetaLoadout(
              { ...gameplayRef.current, worldFlags: res.flags },
              (g) =>
                computeDerivedStats(
                  g.level,
                  g.collectedItems,
                  g.affinityPath,
                  DEFAULT_WANDERER_CONFIG,
                  g.allocatedStats,
                  g.activeCustomPassives ?? [],
                  null,
                  g.evolutionTier,
                  g.evolutionFormId,
                  g.evolutionTier2FormId,
                  g.evolutionTier3FormId,
                ),
            );
            gameplayRef.current = next;
            stateRef.current = {
              ...stateRef.current,
              health: Math.min(stateRef.current.health, next.stats.maxHealth),
              mana: Math.min(stateRef.current.mana, next.stats.maxMana),
              maxHealth: next.stats.maxHealth,
              maxMana: next.stats.maxMana,
            };
            persistTownMetaProgress({ metaFlags: next.worldFlags });
            setMetaStatusMessage(
              relicId ? "Starting relic equipped!" : "Starting relic cleared.",
            );
            setNpcVersion((v) => v + 1);
          }}
          onSelectWeapon={(weaponBaseId) => {
            const res = setStartingWeaponInFlags(
              gameplayRef.current.worldFlags,
              weaponBaseId,
            );
            if (!res.ok) {
              setMetaStatusMessage(res.reason ?? "Weapon is locked.");
              return;
            }
            const next = applySanctumMetaLoadout(
              { ...gameplayRef.current, worldFlags: res.flags },
              (g) =>
                computeDerivedStats(
                  g.level,
                  g.collectedItems,
                  g.affinityPath,
                  DEFAULT_WANDERER_CONFIG,
                  g.allocatedStats,
                  g.activeCustomPassives ?? [],
                  null,
                  g.evolutionTier,
                  g.evolutionFormId,
                  g.evolutionTier2FormId,
                  g.evolutionTier3FormId,
                ),
            );
            gameplayRef.current = next;
            persistTownMetaProgress({ metaFlags: next.worldFlags });
            setMetaStatusMessage("Starting weapon updated!");
            setNpcVersion((v) => v + 1);
          }}
          statusMessage={metaStatusMessage}
        />
      ) : null}
      {/* Co-op Haven Town Tower Gate Vote Banner */}
      {online && zone === "home" && coopTowerVotes.length > 0
        ? (() => {
            const roster =
              multiplayer.serverRoom?.players ?? roomRosterRef.current;
            const totalCount = Math.max(1, roster.length);
            const hasLocalVoted = coopTowerVotes.includes(localPlayer.id);
            const voterNames = coopTowerVotes.map(
              (id) =>
                roster.find((p) => p.id === id)?.name ??
                (id === localPlayer.id ? localPlayer.name : "Ally"),
            );
            return (
              <div
                role="status"
                style={{
                  alignItems: "center",
                  background: "#fffaf0",
                  border: "2.5px solid #263349",
                  borderRadius: 16,
                  boxShadow:
                    "0 4px #263349, 0 12px 28px rgba(24, 33, 50, 0.25)",
                  color: "#263349",
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 12,
                  justifyContent: "center",
                  left: "50%",
                  padding: "10px 16px",
                  position: "fixed",
                  top: 18,
                  transform: "translateX(-50%)",
                  zIndex: 45,
                }}
              >
                <div style={{ fontSize: "0.9rem", fontWeight: 700 }}>
                  Tower Gate Vote · {coopTowerVotes.length}/{totalCount} Ready
                  <span
                    style={{
                      color: "#475569",
                      fontSize: "0.8rem",
                      fontWeight: 500,
                      marginLeft: 8,
                    }}
                  >
                    ({voterNames.join(", ")})
                  </span>
                </div>
                {hasLocalVoted ? (
                  <button
                    onClick={() => handleCastCoopTowerVote("cancel")}
                    style={{
                      background: "#fffaf0",
                      border: "2px solid #263349",
                      borderRadius: 999,
                      boxShadow: "0 2px #263349",
                      color: "#263349",
                      cursor: "pointer",
                      fontSize: "0.82rem",
                      fontWeight: 700,
                      padding: "6px 14px",
                    }}
                    type="button"
                  >
                    Cancel Vote
                  </button>
                ) : (
                  <button
                    onClick={() => handleCastCoopTowerVote("enter")}
                    style={{
                      background: "#ffdb57",
                      border: "2px solid #263349",
                      borderRadius: 999,
                      boxShadow: "0 2px #263349",
                      color: "#263349",
                      cursor: "pointer",
                      fontSize: "0.82rem",
                      fontWeight: 800,
                      padding: "6px 14px",
                    }}
                    type="button"
                  >
                    Agree &amp; Enter Tower
                  </button>
                )}
              </div>
            );
          })()
        : null}
      {/* Enter the Wilds Confirmation */}
      {enterWildsConfirmOpen
        ? (() => {
            const roster =
              multiplayer.serverRoom?.players ?? roomRosterRef.current;
            const coopVote = online
              ? {
                  hasLocalVoted: coopTowerVotes.includes(localPlayer.id),
                  readyCount: coopTowerVotes.length,
                  totalCount: Math.max(1, roster.length),
                  voterNames: coopTowerVotes.map(
                    (id) =>
                      roster.find((p) => p.id === id)?.name ??
                      (id === localPlayer.id ? localPlayer.name : "Ally"),
                  ),
                }
              : undefined;
            return (
              <EnterWildsModal
                coopVote={coopVote}
                gameplay={gameplayRef.current}
                onCancel={() => setEnterWildsConfirmOpen(false)}
                onCancelVote={
                  online ? () => handleCastCoopTowerVote("cancel") : undefined
                }
                onConfirm={() => {
                  if (online) {
                    handleCastCoopTowerVote("enter");
                    setEnterWildsConfirmOpen(false);
                    return;
                  }
                  setEnterWildsConfirmOpen(false);
                  handleEnterWilds();
                }}
              />
            );
          })()
        : null}
      {/* Initial Mount / Refresh Loading Curtain */}
      {showTitleScreen ? null : (
        <WanderersLoadingScreen
          heroPortraitSrc={getHeroPortraitForEvolution(
            hud.affinityPath,
            hud.evolutionFormId,
          )}
          state={startupState}
        />
      )}
      {tutorialState?.introOpen && !showTitleScreen ? (
        <TutorialIntroOverlay
          onComplete={() => {
            const next = { ...tutorialState, introOpen: false };
            tutorialRef.current = next;
            setTutorialState(next);
          }}
        />
      ) : null}
      {tutorialOutroOpen && !showTitleScreen ? (
        <TutorialOutroOverlay onContinue={() => finishTutorial(true)} />
      ) : null}
      {showTitleScreen ? (
        <TitleScreen
          onDeleteSlot={handleDeleteSaveSlot}
          onSelectSlot={handleSelectSaveSlot}
          slots={saveSlotEntries}
        />
      ) : null}
    </main>
  );
}
