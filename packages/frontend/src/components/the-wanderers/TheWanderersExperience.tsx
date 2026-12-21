"use client";

import {
  type ContentReleaseManifest,
  isServiceError,
  type WanderersProgressionRecord,
  type WanderersZone,
} from "@resync-game-framework/api";
import {
  Backpack,
  Crown,
  Droplet,
  Flame,
  Grid3x3,
  Heart,
  Home,
  Leaf,
  LogOut,
  Play,
  RotateCcw,
  Skull,
  Snowflake,
  Sparkle,
  Sparkles,
  Swords,
  Users,
  Volume2,
  VolumeX,
  Wrench,
  Zap,
} from "lucide-react";
import Image from "next/image";
import type { CSSProperties } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GameExperienceEntryProps } from "@/components/game-experiences/gameExperienceTypes";
import { useClientServiceCallers } from "@/services/clientServiceCallers";
import { useWanderersRoom } from "@/services/multiplayer/useWanderersRoom";
import { useTheWanderersAudio } from "./audio/useTheWanderersAudio";
import { THE_WANDERERS_AUDIO_IDS } from "./data/audio";
import type { AffinityPath } from "./data/regionContent";
import { buildWanderersReleaseOverlay } from "./logic/contentStudio";
import {
  createFogOfWar,
  DEFAULT_FOG_REVEAL_RADIUS,
  getExploredPercent,
} from "./logic/fogOfWar";
import type { GameplayState } from "./logic/gameplayLoop";
import {
  allocateStatPoint,
  castEquippedAbility,
  computeDerivedStats,
  DEFAULT_PUNCH_ABILITY,
  EMPTY_ALLOCATED_STATS,
  getEquippedAbilityInSlot,
  getEquippedMovementAbility,
  getXpForNextLevel,
  HOTBAR_SLOT_INDICES,
  HOTBAR_SLOT_LABELS,
  type HotbarSlotIndex,
  INK_NOVA_COOLDOWN_SECONDS,
  INK_NOVA_MANA_COST,
  requestInkNova,
  resetComboOnDodge,
  type StatAllocationKey,
  selectEvolutionChoice,
  triggerEnemyConstructAttack,
} from "./logic/gameplayLoop";
import {
  ACTION_ENTER_WILDS,
  ACTION_RETURN_HOME,
  createHomeTownGameplayState,
  createWildsGameplayState,
  generateHomeTownWorld,
  HOME_TOWN_SPAWN,
  hydrateActiveRunSnapshot,
  serializeActiveRunSnapshot,
  WILDS_ORIGIN_SPAWN,
} from "./logic/homeTown";
import {
  consumeBackpackSlot,
  dropBackpackSlot,
  getBackpackState,
  getBackpackUsedSlots,
  ITEM_RARITY_COLORS,
  sortBackpack,
} from "./logic/inventory";
import { castEquippedMovementAbility, castLivePower } from "./logic/livePower";
import {
  closeNpcInteraction,
  executeNpcService,
  interactWithNearestNpc,
  purchaseNpcShopOffer,
  selectNpcDialogueChoice,
  sellBackpackItemToNpc,
  sellItemToNpc,
} from "./logic/npc";
import { onlineScene, projectOnlineFrame } from "./logic/onlineProjection";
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
import { generateSketchWorld, resolveWorldPosition } from "./logic/worldMap";
import styles from "./TheWanderersExperience.module.scss";
import { AdminDebugDrawer } from "./views/AdminDebugDrawer";
import { BackpackModal } from "./views/BackpackModal";
import { BossLabModal } from "./views/bossLab";
import { CharacterSheetModal } from "./views/CharacterSheetModal";
import { CoopLobbyModal } from "./views/CoopLobbyModal";
import { EvolutionChoiceModal } from "./views/EvolutionChoiceModal";
import { EnemyLabModal } from "./views/enemyLab";
import {
  GridPlaneCanvas,
  type WandererHudSnapshot,
} from "./views/GridPlaneCanvas";
import { MiniMap } from "./views/MiniMap";
import { NpcInteractionModal } from "./views/NpcInteractionModal";
import { StatusBadgeTray } from "./views/StatusBadgeTray";

/**
 * Base pixels/unit paired with integer `zoom: 2` (`76px/unit`) following
 * Phaser's `roundPixels` + integer zoom recommendation to keep strokes crisp
 * and frame the character closely inside the sketchbook world.
 */
const BASE_PIXELS_PER_UNIT = 38;
const CAMERA_ZOOM = 2;

const PLAYER_ID_STORAGE_KEY = "the-wanderers:coop-player-id";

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
  return { id: stored, name: `Wanderer ${stored.slice(-3).toUpperCase()}` };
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
 * Standard dashing/sprinting silhouette from Game-icons.net (`lorc/sprint`)
 * licensed under CC BY 3.0 — https://game-icons.net/1x1/lorc/sprint.html
 */
function DashIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      height={24}
      viewBox="0 0 512 512"
      width={24}
    >
      <path
        d="M169.53 16.344L259.345 88L337 92.28l-1.03 18.657l-161.376-8.906l-118.78-4.905l227.28 68.03l-197.72 246.75l-14.53-17.655l-49.22 96.625l248.69-202.78l51.81 11.592l-38.78 40.594L270.5 329.5l-57.28 84.125L444.843 273.47L328 241.06l100.22-81.718c1.132.46 2.3.898 3.5 1.22c23.324 6.248 49.764-16.835 59.06-51.533c9.298-34.695-2.08-67.874-25.405-74.124s-49.765 16.802-59.063 51.5a95.4 95.4 0 0 0-2.875 16.22z"
        fill="currentColor"
      />
    </svg>
  );
}

/** Renders a labeled resource with a trailing spend highlight and optional cost ticks. */
function VitalMeter({
  label,
  value,
  max,
  cost,
}: {
  label: "Health" | "Mana";
  value: number;
  max: number;
  cost?: number;
}) {
  const Icon = label === "Health" ? Heart : Droplet;
  const fill = { width: `${toPercent(value, max)}%` };
  const ticks = cost && cost > 0 ? Math.max(0, Math.ceil(max / cost) - 1) : 0;
  return (
    <div
      className={styles.meterRow}
      data-full={value >= max}
      data-resource={label}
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
      <div aria-hidden="true" className={styles.meterTrack}>
        <div className={styles.spendTrail} style={fill} />
        <div className={styles.meterFill} style={fill} />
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
      <span aria-hidden="true" className={styles.meterValue}>
        {Math.floor(value)}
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
}: {
  color: string;
  iconUrl?: string;
  shortCode: string;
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
      height={30}
      onError={() => setFailedUrl(iconUrl)}
      src={iconUrl}
      style={{ borderRadius: 4, objectFit: "contain" }}
      width={30}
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
  const wildsWorld = useMemo(() => generateSketchWorld(), []);
  const [zone, setZone] = useState<WanderersZone>("home");
  const zoneRef = useRef<WanderersZone>("home");
  zoneRef.current = zone;
  const world = zone === "home" ? homeWorld : wildsWorld;
  const stateRef = useRef(
    createManualStartState(homeWorld.bounds, HOME_TOWN_SPAWN),
  );
  const gameplayRef = useRef<GameplayState>(createHomeTownGameplayState());
  const cameraRef = useRef<WorldCamera>(createInitialCamera(HOME_TOWN_SPAWN));
  const fogRef = useRef(
    createFogOfWar(
      homeWorld.bounds,
      HOME_TOWN_SPAWN,
      DEFAULT_FOG_REVEAL_RADIUS,
    ),
  );
  const progressionRef = useRef<WanderersProgressionRecord | null>(null);
  const progressionHydratedRef = useRef(false);
  const lastSavedSigRef = useRef("");
  const viewportSizeRef = useRef({ height: 720, width: 1280 });
  const [characterSrc] = useState(DUMMY_CHARACTER_SRC);
  const [menuOpen, setMenuOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [evolutionOpen, setEvolutionOpen] = useState(false);
  const [coopOpen, setCoopOpen] = useState(false);
  const [debugOpen, setDebugOpen] = useState(false);
  const [enemyLabOpen, setEnemyLabOpen] = useState(false);
  const [bossLabOpen, setBossLabOpen] = useState(false);
  const [backpackOpen, setBackpackOpen] = useState(false);
  const [backpackStatusMessage, setBackpackStatusMessage] = useState<
    string | null
  >(null);
  const [npcModalOpen, setNpcModalOpen] = useState(false);
  const [npcStatusMessage, setNpcStatusMessage] = useState<string | null>(null);
  const [, setNpcVersion] = useState(0);
  const [activeRelease] = useState<ContentReleaseManifest | null>(null);
  const releaseOverlay = useMemo(
    () => buildWanderersReleaseOverlay(activeRelease),
    [activeRelease],
  );
  const releaseOverlayRef = useRef(releaseOverlay);
  releaseOverlayRef.current = releaseOverlay;
  const [victoryDismissed, setVictoryDismissed] = useState(false);
  const [showGuides, setShowGuides] = useState(false);
  const audio = useTheWanderersAudio();
  const [localPlayer] = useState(() => getStablePlayerIdentity());
  const solo = useRef<{ game: GameplayState; actor: WandererState } | null>(
    null,
  );
  const multiplayer = useWanderersRoom({
    onRoomChanged: (room) => {
      if (room || !solo.current) return;
      gameplayRef.current = solo.current.game;
      stateRef.current = solo.current.actor;
      solo.current = null;
    },
    onRunStarted: () => {
      solo.current ??= { actor: stateRef.current, game: gameplayRef.current };
      gameplayRef.current = onlineScene();
      stateRef.current = createManualStartState(world.bounds);
      setCoopOpen(false);
      setMenuOpen(false);
      setDebugOpen(false);
      setBackpackOpen(false);
      setBackpackStatusMessage(null);
      setNpcModalOpen(false);
      setNpcStatusMessage(null);
      setVictoryDismissed(false);
    },
    onStateReconciled: (net) => {
      const frame = projectOnlineFrame(
        net,
        gameplayRef.current,
        stateRef.current,
      );
      if (!frame) return;
      gameplayRef.current = frame.gameplay;
      stateRef.current = frame.wanderer;
    },
    player: localPlayer,
  });
  const { teammatesRef, hasLivingTeammatesRef } = multiplayer;
  const online =
    multiplayer.isOnlineRoom && multiplayer.serverState?.runId
      ? multiplayer
      : undefined;
  const [hud, setHud] = useState<WandererHudSnapshot>(() =>
    createInitialHud(
      getExploredPercent(fogRef.current),
      "Haven Town Square",
      HOME_TOWN_SPAWN,
    ),
  );

  const buildCheckpointSignature = useCallback((): string => {
    const g = gameplayRef.current;
    const s = stateRef.current;
    return [
      zoneRef.current,
      Math.round(s.position.x * 2),
      Math.round(s.position.y * 2),
      Math.round(s.health),
      Math.round(s.mana),
      g.level,
      g.xp,
      g.unspentStatPoints,
      g.enemies.length,
      g.collectedItems.length,
      g.discoveredLoreIds.length,
      g.affinityPath ?? "",
      g.runStatus,
      JSON.stringify(g.worldFlags ?? {}),
    ].join("|");
  }, []);

  const persistCheckpoint = useCallback(
    async (force = false) => {
      if (online || !progressionHydratedRef.current) return;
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
    [buildCheckpointSignature, clientServiceCallers, online],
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
    const nextGameplay = createWildsGameplayState(
      partySize,
      releaseOverlayRef.current,
      metaFlags,
      metaWallet,
    );
    const nextWanderer = createManualStartState(
      wildsWorld.bounds,
      WILDS_ORIGIN_SPAWN,
    );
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
    setVictoryDismissed(false);
    setSheetOpen(false);
    setEvolutionOpen(false);
    setBackpackOpen(false);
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
    void clientServiceCallers.wanderersProgression
      .enterWilds({
        activeRunSnapshot: initialSnapshot,
        metaFlags,
        spawnX: WILDS_ORIGIN_SPAWN.x,
        spawnY: WILDS_ORIGIN_SPAWN.y,
      })
      .then((res) => {
        if (!isServiceError(res)) {
          progressionRef.current = res;
        }
      });
  }, [
    audio,
    clientServiceCallers,
    multiplayer.room,
    online,
    wildsWorld.bounds,
  ]);

  const handleReturnHome = useCallback(
    (options?: { completed?: boolean }) => {
      if (online) return;
      const prevGameplay = gameplayRef.current;
      const wasInWilds = zoneRef.current === "wilds";
      const completed = Boolean(
        options?.completed ?? prevGameplay.runStatus === "victory",
      );
      const enemiesDefeated = wasInWilds
        ? prevGameplay.runStats.enemiesDefeated
        : 0;
      const bossesDefeated =
        wasInWilds && prevGameplay.runStats.bossDefeated ? 1 : 0;
      const levelReached = wasInWilds ? prevGameplay.level : 1;
      const metaFlags = {
        ...(progressionRef.current?.metaFlags ?? {}),
        ...(prevGameplay.worldFlags ?? {}),
      };
      const metaWallet = {
        ...(progressionRef.current?.metaWallet ?? {}),
        ...(prevGameplay.wallet ?? {}),
      };
      const nextRunsCompleted =
        (progressionRef.current?.runsCompleted ?? 0) + (completed ? 1 : 0);

      // Returning home always resets all run abilities, items, levels, and stats back to zero
      const townGameplay = createHomeTownGameplayState(
        metaFlags,
        metaWallet,
        nextRunsCompleted,
      );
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
      setVictoryDismissed(false);
      setSheetOpen(false);
      setEvolutionOpen(false);
      setBackpackOpen(false);
      setBackpackStatusMessage(null);
      setNpcModalOpen(false);
      setNpcStatusMessage(null);
      setMenuOpen(false);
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
      void clientServiceCallers.wanderersProgression
        .returnHome({
          bossesDefeated,
          completed,
          enemiesDefeated,
          homeSpawnX: HOME_TOWN_SPAWN.x,
          homeSpawnY: HOME_TOWN_SPAWN.y,
          levelReached,
          metaFlags,
          metaWallet,
        })
        .then((res) => {
          if (!isServiceError(res)) {
            progressionRef.current = res;
          }
        });
    },
    [audio, clientServiceCallers, homeWorld.bounds, online],
  );

  // Hydrate persistent progression from backend on initial mount
  useEffect(() => {
    let cancelled = false;
    void clientServiceCallers.wanderersProgression
      .get()
      .then((record) => {
        if (cancelled) return;
        if (isServiceError(record)) {
          progressionHydratedRef.current = true;
          return;
        }
        progressionRef.current = record;

        if (record.currentZone === "wilds") {
          const baseWilds = createWildsGameplayState(
            1,
            releaseOverlayRef.current,
            record.metaFlags,
            record.metaWallet,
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
            stateRef.current = createManualStartState(
              wildsWorld.bounds,
              safePos,
            );
            fogRef.current = createFogOfWar(
              wildsWorld.bounds,
              safePos,
              DEFAULT_FOG_REVEAL_RADIUS,
            );
            cameraRef.current = createInitialCamera(safePos);
          }
          zoneRef.current = "wilds";
          setZone("wilds");
          setHud(
            createInitialHud(
              getExploredPercent(fogRef.current),
              "Origin Clearing",
              stateRef.current.position,
            ),
          );
        } else {
          const safeHomePos = resolveWorldPosition(
            { x: record.playerX, y: record.playerY },
            homeWorld,
          );
          gameplayRef.current = createHomeTownGameplayState(
            record.metaFlags,
            record.metaWallet,
            record.runsCompleted,
          );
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
        }

        progressionHydratedRef.current = true;
        lastSavedSigRef.current = buildCheckpointSignature();
      })
      .catch(() => {
        if (!cancelled) {
          progressionHydratedRef.current = true;
        }
      });

    return () => {
      cancelled = true;
    };
  }, [buildCheckpointSignature, clientServiceCallers, homeWorld, wildsWorld]);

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
      setCoopOpen(true);
      return;
    }
    if (zoneRef.current === "home") {
      handleReturnHome({ completed: false });
      return;
    }
    handleEnterWilds();
  }, [handleEnterWilds, handleReturnHome, online]);

  const handleStartCoopRun = useCallback(async () => {
    if (multiplayer.serverState?.phase !== "playing")
      await multiplayer.startRun();
  }, [multiplayer]);

  const handleAllocateStat = useCallback(
    (stat: StatAllocationKey) => {
      const result = allocateStatPoint(gameplayRef.current, stat);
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
      audio.playEffect(THE_WANDERERS_AUDIO_IDS.waypoint, {
        pitchJitter: 0.05,
        volumeScale: 0.8,
      });
    },
    [audio],
  );

  const handleSelectEvolution = useCallback(
    (choice: AffinityPath) => {
      const result = selectEvolutionChoice(
        gameplayRef.current,
        choice,
        stateRef.current.position,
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
        affinityPath: choice,
        attackDamage: nextStats.attackDamage,
        burnDamagePerSecond: nextStats.burnDamagePerSecond,
        characterScale: nextStats.characterScale,
        frostBonusDamage: nextStats.frostBonusDamage,
        health: stateRef.current.health,
        inkNovaDamage: nextStats.inkNovaDamage,
        leechHealPerHit: nextStats.leechHealPerHit,
        maxHealth: nextStats.maxHealth,
        maxMana: nextStats.maxMana,
        moveSpeed: nextStats.moveSpeed,
        pendingEvolutionChoice: false,
        toast: result.gameplay.toast,
      }));
      setEvolutionOpen(false);
      audio.playEffect(THE_WANDERERS_AUDIO_IDS.dodgeReady, {
        pitchJitter: 0.04,
        volumeScale: 1,
      });
    },
    [audio],
  );

  useEffect(() => {
    const handleKeys = (event: KeyboardEvent) => {
      if (event.repeat) return;
      const target = event.target as HTMLElement | null;
      const isTextField =
        target !== null &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (isTextField && event.code !== "Escape") return;
      if (
        (debugOpen || enemyLabOpen || bossLabOpen || npcModalOpen) &&
        !["Escape", "Backquote", "F2", "F3", "F4"].includes(event.code)
      )
        return;
      if (event.code === "Escape") {
        event.preventDefault();
        if (npcModalOpen) {
          gameplayRef.current = closeNpcInteraction(gameplayRef.current);
          setNpcModalOpen(false);
          setNpcStatusMessage(null);
          return;
        }
        if (backpackOpen) {
          setBackpackOpen(false);
          setBackpackStatusMessage(null);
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
        if (evolutionOpen) {
          setEvolutionOpen(false);
          return;
        }
        if (sheetOpen) {
          setSheetOpen(false);
          return;
        }
        setMenuOpen((open) => !open);
        return;
      }
      if (
        event.code === "KeyE" &&
        !menuOpen &&
        !sheetOpen &&
        gameplayRef.current.runStatus !== "dead" &&
        gameplayRef.current.pendingEvolutionChoice &&
        !getEquippedAbilityInSlot(gameplayRef.current, 3)
      ) {
        event.preventDefault();
        setEvolutionOpen((open) => !open);
        return;
      }
      if (
        (event.code === "KeyB" || event.code === "KeyI") &&
        !menuOpen &&
        !evolutionOpen &&
        !npcModalOpen &&
        gameplayRef.current.runStatus !== "dead"
      ) {
        event.preventDefault();
        setBackpackStatusMessage(null);
        setBackpackOpen((open) => !open);
        return;
      }
      if (
        event.code === "KeyC" &&
        !menuOpen &&
        !evolutionOpen &&
        gameplayRef.current.runStatus !== "dead"
      ) {
        event.preventDefault();
        setSheetOpen((open) => !open);
        return;
      }
      if (event.code === "Backquote" || event.code === "F2") {
        event.preventDefault();
        setEnemyLabOpen(false);
        setBossLabOpen(false);
        setDebugOpen((open) => !open);
        return;
      }
      if (event.code === "F3") {
        event.preventDefault();
        setDebugOpen(false);
        setBossLabOpen(false);
        setEnemyLabOpen((open) => !open);
        return;
      }
      if (event.code === "F4") {
        event.preventDefault();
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
    backpackOpen,
    debugOpen,
    enemyLabOpen,
    evolutionOpen,
    handleReset,
    menuOpen,
    npcModalOpen,
    sheetOpen,
  ]);

  const handleNavigate = useCallback(
    (point: GridPoint) => {
      if (
        menuOpen ||
        gameplayRef.current.runStatus === "dead" ||
        gameplayRef.current.runStatus === "downed"
      )
        return;
      if (online) return;
      const safe = resolveWorldPosition(point, world);
      stateRef.current = setWandererTarget(
        { ...stateRef.current, mode: "auto" },
        safe,
        world.bounds,
      );
      audio.playEffect(THE_WANDERERS_AUDIO_IDS.waypoint, {
        pitchJitter: 0.08,
      });
    },
    [audio, menuOpen, world, online],
  );

  const handleTriggerDodge = () => {
    if (
      menuOpen ||
      gameplayRef.current.runStatus === "dead" ||
      gameplayRef.current.runStatus === "downed"
    )
      return;
    if (online) {
      void online.submitDodge({ x: stateRef.current.facing, y: 0 });
      return;
    }
    gameplayRef.current = resetComboOnDodge(gameplayRef.current);
    if (getEquippedMovementAbility(gameplayRef.current)) {
      const castRes = castEquippedMovementAbility(
        gameplayRef.current,
        stateRef.current,
        { x: stateRef.current.facing, y: 0 },
        world,
      );
      if (castRes.castSucceeded) {
        gameplayRef.current = castRes.gameplay;
        stateRef.current = castRes.wanderer;
        audio.playEffect(THE_WANDERERS_AUDIO_IDS.dodge, {
          pitchJitter: 0.06,
        });
      }
      return;
    }
    stateRef.current = requestDodge(
      stateRef.current,
      { x: 0, y: 0 },
      DEFAULT_WANDERER_CONFIG,
    );
  };

  const handleTriggerAbilitySlot = (slotIndex: HotbarSlotIndex) => {
    if (
      menuOpen ||
      gameplayRef.current.runStatus === "dead" ||
      gameplayRef.current.runStatus === "downed"
    )
      return;
    if (online) {
      if (slotIndex <= 2) {
        void online.submitCastSlot(slotIndex as 0 | 1 | 2, {
          x: stateRef.current.facing,
          y: 0,
        });
      }
      return;
    }
    const slotAb = getEquippedAbilityInSlot(gameplayRef.current, slotIndex);
    if (slotAb?.id === DEFAULT_PUNCH_ABILITY.id) {
      const punch = castEquippedAbility(
        gameplayRef.current,
        slotIndex,
        stateRef.current.position,
        { x: stateRef.current.facing, y: 0 },
        stateRef.current.mana,
        (point) => resolveWorldPosition(point, world),
      );
      gameplayRef.current = punch.gameplay;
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
        audio.playEffect(THE_WANDERERS_AUDIO_IDS.dodgeReady, {
          pitchJitter: 0.08,
        });
      }
      return;
    }
    if (slotIndex === 2) {
      handleTriggerInkNova();
    }
  };

  const handleTriggerInkNova = () => {
    if (
      menuOpen ||
      gameplayRef.current.runStatus === "dead" ||
      gameplayRef.current.runStatus === "downed"
    )
      return;
    if (online) {
      void online.submitCastSlot("ink-nova", {
        x: stateRef.current.facing,
        y: 0,
      });
      return;
    }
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
      audio.playEffect(THE_WANDERERS_AUDIO_IDS.dodgeReady, {
        pitchJitter: 0.08,
      });
    }
  };

  const customMovement = online ? null : (hud.equippedMovementSlot ?? null);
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
  const movementTitle = customMovement
    ? `${customMovement.name} (Space) · ${movementManaCost} MP — ${customMovement.description}`
    : `Dodge (Space) · ${movementManaCost} MP`;
  let dodgeButtonContent = <DashIcon className={styles.slotGlyph} />;
  if (isOnCooldown) {
    dodgeButtonContent = (
      <span className={styles.slotTimer}>
        {movementCooldownRemaining.toFixed(1)}
      </span>
    );
  } else if (customMovement) {
    dodgeButtonContent = (
      <AbilitySlotIcon
        color={customMovement.color}
        iconUrl={getEquippedMovementAbility(gameplayRef.current)?.iconUrl}
        shortCode={formatMovementShortCode(customMovement.name)}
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

  const victoryModalOpen = hud.runStatus === "victory" && !victoryDismissed;
  const anyModalOpen =
    menuOpen ||
    sheetOpen ||
    evolutionOpen ||
    coopOpen ||
    debugOpen ||
    enemyLabOpen ||
    bossLabOpen ||
    backpackOpen ||
    npcModalOpen ||
    victoryModalOpen;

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
        cameraRef={cameraRef}
        characterImageSrc={characterSrc}
        config={DEFAULT_WANDERER_CONFIG}
        customProps={releaseOverlay?.customProps}
        customTerrainLayers={releaseOverlay?.customTerrainLayers}
        fogRef={fogRef}
        gameplayRef={gameplayRef}
        hasLivingTeammatesRef={hasLivingTeammatesRef}
        menuOpen={anyModalOpen}
        onHudUpdate={setHud}
        online={online}
        onNpcInteract={() => {
          setNpcStatusMessage(null);
          setNpcModalOpen(true);
          setNpcVersion((v) => v + 1);
        }}
        onPlayFootstep={audio.playFootstep}
        onPlaySound={audio.playEffect}
        playerVisualSet={releaseOverlay?.playerVisualSet}
        showCoordinates={showGuides}
        stateRef={stateRef}
        teammatesRef={teammatesRef}
        viewportSizeRef={viewportSizeRef}
        world={world}
        zone={zone}
      />

      {/* Top-right Zone Travel, Co-op Lobby & Character/Enemy Lab buttons */}
      <div className={styles.coopHudCluster}>
        <div className={styles.topRightBtnRow}>
          {!online ? (
            <button
              className={styles.zoneTravelButton}
              data-zone={zone}
              onClick={() => {
                if (zone === "home") {
                  handleEnterWilds();
                } else {
                  handleReturnHome();
                }
              }}
              title={
                zone === "home"
                  ? "Jump into the Wilds to fight monsters and start a run"
                  : "Return to Haven Town (resets all run abilities and items back to zero)"
              }
              type="button"
            >
              {zone === "home" ? (
                <>
                  <Swords aria-hidden="true" size={14} />
                  Enter Wilds
                </>
              ) : (
                <>
                  <Home aria-hidden="true" size={14} />
                  Return Home
                </>
              )}
            </button>
          ) : null}
          <button
            className={styles.coopPillButton}
            onClick={() => {
              setEnemyLabOpen(false);
              setBossLabOpen(false);
              setDebugOpen((open) => !open);
            }}
            title="Toggle Character Power Lab (` or F2)"
            type="button"
          >
            <Wrench aria-hidden="true" size={14} />
            Character Powers
          </button>
          <button
            className={styles.coopPillButton}
            onClick={() => {
              setDebugOpen(false);
              setBossLabOpen(false);
              setEnemyLabOpen((open) => !open);
            }}
            title="Toggle Enemy Lab (F3)"
            type="button"
          >
            <Skull aria-hidden="true" size={14} />
            Enemy Lab
          </button>
          <button
            className={styles.coopPillButton}
            onClick={() => {
              setDebugOpen(false);
              setEnemyLabOpen(false);
              setBossLabOpen((open) => !open);
            }}
            title="Toggle Boss Lab (F4)"
            type="button"
          >
            <Crown aria-hidden="true" size={14} />
            Boss Lab
          </button>
          {!online &&
          gameplayRef.current.enemies.some((e) => Boolean(e.construct)) ? (
            <button
              className={styles.coopPillButton}
              onClick={() => {
                const res = triggerEnemyConstructAttack(
                  gameplayRef.current,
                  stateRef.current.position,
                  (pt) => resolveWorldPosition(pt, world),
                );
                if (res.triggeredCount > 0) {
                  gameplayRef.current = res.gameplay;
                }
              }}
              title="Trigger every spawned enemy to attack using its pattern"
              type="button"
            >
              <Zap aria-hidden="true" size={14} />
              Enemy Attack
            </button>
          ) : null}
          <button
            className={styles.coopPillButton}
            onClick={() => setCoopOpen(true)}
            type="button"
          >
            <Users aria-hidden="true" size={14} />
            {multiplayer.room
              ? `Party ${multiplayer.room.players.length}/${multiplayer.room.maxPlayers}`
              : "Co-op (1–4)"}
          </button>
        </div>

        {multiplayer.room && multiplayer.room.players.length > 1 ? (
          <section aria-label="Party members" className={styles.partyStrip}>
            {multiplayer.room.players
              .filter((p) => p.id !== localPlayer.id)
              .map((player) => {
                const member = multiplayer.room?.gameState.members[player.id];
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
      </div>

      {/* Top-center Boss HP bar, Downed notice, Level-Up banner & Discovery/Lore toast */}
      <div className={styles.topStack}>
        {hud.runStatus === "downed" ? (
          <aside aria-live="assertive" className={styles.downedBanner}>
            <strong>YOU ARE DOWNED!</strong> A living teammate can stand in your
            revive circle to resurrect you.
          </aside>
        ) : null}
        {hud.boss ? (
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

        {hud.pendingEvolutionChoice && !evolutionOpen && !sheetOpen ? (
          <button
            className={styles.levelUpBanner}
            onClick={() => setEvolutionOpen(true)}
            type="button"
          >
            <Sparkles aria-hidden="true" size={16} />
            <span>
              <strong>EVOLUTION READY!</strong> Click or press [E] to choose
              your path
            </span>
          </button>
        ) : null}

        {hud.toast ? (
          <aside
            aria-live="polite"
            className={styles.discoveryToast}
            style={{ borderLeftColor: hud.toast.accentColor }}
          >
            <strong className={styles.toastTitle}>{hud.toast.title}</strong>
            <span className={styles.toastBody}>{hud.toast.body}</span>
          </aside>
        ) : null}
      </div>

      {/* Bottom-left vitals frame + compact Pack bar + active status tray + items strip */}
      <div className={styles.bottomLeftStack}>
        <StatusBadgeTray
          ariaLabel="Active player buffs"
          badges={hud.playerStatuses}
        />
        {hud.collectedItems.length > 0 ? (
          <section aria-label="Collected items" className={styles.itemsStrip}>
            {hud.collectedItems.map((item) => (
              <span
                className={styles.itemChip}
                key={item.id}
                style={{ borderColor: item.color }}
                title={`${item.name}: ${item.description}`}
              >
                <span
                  className={styles.itemDot}
                  style={{ background: item.color }}
                />
                {item.name}
              </span>
            ))}
          </section>
        ) : null}

        {(() => {
          const bag = getBackpackState(gameplayRef.current);
          const used = getBackpackUsedSlots(bag);
          const previewSlotIds = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].filter(
            (slotId) => slotId < bag.slots.length,
          );
          return (
            <button
              aria-expanded={backpackOpen}
              aria-label={`Open Wanderer's Pack (${used} of ${bag.capacity} slots used)`}
              className={styles.packHudTrigger}
              data-open={backpackOpen}
              onClick={() => {
                setBackpackStatusMessage(null);
                setBackpackOpen((open) => !open);
              }}
              title="Toggle Wanderer's Pack (B or I)"
              type="button"
            >
              <span className={styles.packHudLeft}>
                <Backpack aria-hidden="true" size={14} />
                <span>Pack</span>
                <kbd>B</kbd>
              </span>
              <span aria-hidden="true" className={styles.packHudPips}>
                {previewSlotIds.map((slotId) => {
                  const stack = bag.slots[slotId] ?? null;
                  const fillColor = stack
                    ? (stack.definition.color ??
                      ITEM_RARITY_COLORS[stack.definition.rarity ?? "common"])
                    : undefined;
                  return (
                    <span
                      className={styles.packHudPip}
                      data-filled={Boolean(stack)}
                      key={`pip-slot-${slotId}`}
                      style={
                        fillColor ? { backgroundColor: fillColor } : undefined
                      }
                    />
                  );
                })}
              </span>
              <span className={styles.packHudCount}>
                {used}/{bag.capacity}
              </span>
            </button>
          );
        })()}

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
            onClick={() => setSheetOpen(true)}
            title="Inspect Character [C]"
            type="button"
          >
            <Image
              alt=""
              height={60}
              src={characterSrc}
              unoptimized={true}
              width={60}
            />
            <span className={styles.levelBadge}>Lv.{hud.level}</span>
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
            <div className={styles.statsHeader}>
              <span className={styles.atkTag}>
                <Swords aria-hidden="true" size={12} />
                {hud.attackDamage} ATK
              </span>
              {hud.affinityPath === "ember" ? (
                <span className={styles.affinityPill} data-affinity="ember">
                  <Flame aria-hidden="true" size={12} />
                  Ember
                </span>
              ) : null}
              {hud.affinityPath === "frost" ? (
                <span className={styles.affinityPill} data-affinity="frost">
                  <Snowflake aria-hidden="true" size={12} />
                  Frost
                </span>
              ) : null}
              {hud.affinityPath === "verdant" ? (
                <span className={styles.affinityPill} data-affinity="verdant">
                  <Leaf aria-hidden="true" size={12} />
                  Verdant
                </span>
              ) : null}
              <span className={styles.xpLabel}>
                XP {hud.xp}/{hud.xpToNextLevel}
              </span>
            </div>
            <VitalMeter label="Health" max={hud.maxHealth} value={hud.health} />
            <VitalMeter
              cost={DEFAULT_WANDERER_CONFIG.dodgeManaCost}
              label="Mana"
              max={hud.maxMana}
              value={hud.mana}
            />
            <div aria-hidden="true" className={styles.xpTrack}>
              <div
                className={styles.xpFill}
                style={{ width: `${xpPercent}%` }}
              />
            </div>
          </div>
        </section>
      </div>

      {/* Bottom-center nearby NPC / Portal interact prompt */}
      {hud.nearbyNpc && !anyModalOpen ? (
        <button
          className={styles.npcInteractPrompt}
          onClick={() => {
            const interacted = interactWithNearestNpc(
              gameplayRef.current,
              stateRef.current.position,
            );
            if (interacted.opened) {
              gameplayRef.current = interacted.gameplay;
              setNpcStatusMessage(null);
              setNpcModalOpen(true);
              setNpcVersion((v) => v + 1);
            }
          }}
          type="button"
        >
          <kbd>G</kbd>
          <span>{hud.nearbyNpc.promptLabel}</span>
        </button>
      ) : null}

      {/* Bottom-center action dock: standalone circular Dodge (movement) left of the ability bar */}
      <div className={styles.actionDock}>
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
              <span aria-hidden="true" className={styles.dodgeCooldownRadial} />
            ) : null}
            {dodgeButtonContent}
          </button>
          <span aria-hidden="true" className={styles.dodgeKey}>
            Space
          </span>
        </div>

        {zone === "home" && !online ? (
          <div className={styles.townSafePill}>
            <Home aria-hidden="true" size={14} />
            Haven Town · Safe Zone
          </div>
        ) : (
          <section
            aria-label="Character abilities"
            className={styles.abilityBar}
          >
            {HOTBAR_SLOT_INDICES.map((slotIdx) => {
              const keyLabel = HOTBAR_SLOT_LABELS[slotIdx];
              if (online) {
                const name = ["Wet", "Shock", "Triad", "—"][slotIdx];
                return (
                  <button
                    className={styles.abilitySlot}
                    disabled={hud.runStatus !== "playing" || slotIdx === 3}
                    key={keyLabel}
                    onClick={() => handleTriggerAbilitySlot(slotIdx)}
                    type="button"
                  >
                    <span className={styles.slotShortCode}>{name}</span>
                    <span className={styles.slotKey}>{keyLabel}</span>
                  </button>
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
                  <button
                    aria-label={`${equipped.name} (${keyLabel}), costs ${equipped.manaCost} mana`}
                    className={styles.abilitySlot}
                    data-state={slotVisualState}
                    key={keyLabel}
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
                        {equipped.cooldownRemaining.toFixed(1)}
                      </span>
                    ) : (
                      <AbilitySlotIcon
                        color={equipped.color}
                        iconUrl={
                          getEquippedAbilityInSlot(gameplayRef.current, slotIdx)
                            ?.iconUrl
                        }
                        shortCode={equipped.name.slice(0, 3).toUpperCase()}
                      />
                    )}
                    {equipped.maxCharges && equipped.maxCharges > 1 ? (
                      <span className={styles.slotChargeBadge}>
                        {equipped.charges ?? 0}
                      </span>
                    ) : null}
                    <span aria-hidden="true" className={styles.slotKey}>
                      {keyLabel}
                    </span>
                  </button>
                );
              }
              if (slotIdx === 2 && hasInkNova) {
                return (
                  <button
                    aria-label={`Ink Nova, costs ${INK_NOVA_MANA_COST} mana`}
                    className={styles.abilitySlot}
                    data-state={novaState}
                    key={keyLabel}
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
                      <Sparkles
                        aria-hidden="true"
                        className={styles.slotGlyph}
                        size={22}
                      />
                    )}
                    <span aria-hidden="true" className={styles.slotKey}>
                      {keyLabel}
                    </span>
                  </button>
                );
              }
              return (
                <div
                  aria-hidden="true"
                  className={styles.emptySlot}
                  key={keyLabel}
                >
                  <span className={styles.slotKeyMuted}>{keyLabel}</span>
                </div>
              );
            })}
          </section>
        )}
      </div>

      {/* Bottom-right fog-of-war minimap */}
      <MiniMap
        cameraRef={cameraRef}
        exploredPercent={hud.exploredPercent}
        fogRef={fogRef}
        onNavigate={handleNavigate}
        regionName={hud.regionName}
        stateRef={stateRef}
        viewportSizeRef={viewportSizeRef}
        world={world}
      />

      {/* Escape menu modal */}
      {menuOpen ? (
        <div className={styles.menuBackdrop}>
          <button
            aria-label="Close menu"
            className={styles.menuDismiss}
            onClick={() => setMenuOpen(false)}
            tabIndex={-1}
            type="button"
          />
          <div
            aria-labelledby="wanderers-menu-title"
            aria-modal="true"
            className={styles.menuCard}
            role="dialog"
          >
            <h2 className={styles.menuTitle} id="wanderers-menu-title">
              The Wanderers
            </h2>
            <p className={styles.menuSubtitle}>
              WASD to walk · Left-click / J to attack · Space to dodge · 1 for
              Ink Nova
            </p>

            <div className={styles.menuActions}>
              <button
                className={styles.menuPrimary}
                onClick={() => setMenuOpen(false)}
                type="button"
              >
                <Play aria-hidden="true" size={15} />
                Resume
              </button>
              <button
                aria-pressed={audio.muted}
                className={styles.menuItem}
                onClick={audio.toggleMuted}
                type="button"
              >
                {audio.muted ? (
                  <VolumeX aria-hidden="true" size={15} />
                ) : (
                  <Volume2 aria-hidden="true" size={15} />
                )}
                {audio.muted ? "Unmute sound" : "Mute sound"}
              </button>
              <button
                aria-pressed={showGuides}
                className={styles.menuItem}
                onClick={() => setShowGuides((current) => !current)}
                type="button"
              >
                <Grid3x3 aria-hidden="true" size={15} />
                {showGuides ? "Hide guide dots" : "Show guide dots"}
              </button>
              {!online ? (
                <button
                  className={styles.menuItem}
                  onClick={() => {
                    if (zone === "home") {
                      handleEnterWilds();
                    } else {
                      handleReturnHome();
                    }
                  }}
                  type="button"
                >
                  {zone === "home" ? (
                    <>
                      <Swords aria-hidden="true" size={15} />
                      Enter the Wilds
                    </>
                  ) : (
                    <>
                      <Home aria-hidden="true" size={15} />
                      Return to Haven Town (Reset Run)
                    </>
                  )}
                </button>
              ) : null}
              <button
                className={styles.menuItem}
                onClick={handleReset}
                type="button"
              >
                <RotateCcw aria-hidden="true" size={15} />
                {zone === "home"
                  ? "Reset to Haven Town Square"
                  : "Restart Run at Origin Clearing"}
              </button>
              <div className={styles.menuDivider} />
              <button
                className={styles.menuExit}
                onClick={onExit}
                type="button"
              >
                <LogOut aria-hidden="true" size={15} />
                All games
              </button>
            </div>
          </div>
        </div>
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
          onStartRun={handleStartCoopRun}
          room={multiplayer.room}
          status={multiplayer.status}
        />
      ) : null}

      {/* Wild Evolution Choice modal (opened on demand via [E] or banner) */}
      {evolutionOpen &&
      hud.pendingEvolutionChoice &&
      hud.runStatus !== "dead" ? (
        <EvolutionChoiceModal
          characterSrc={characterSrc}
          onSelect={handleSelectEvolution}
        />
      ) : null}

      {/* Character Inspection Sheet (click portrait or press C) */}
      {sheetOpen && hud.runStatus !== "dead" ? (
        <CharacterSheetModal
          characterSrc={characterSrc}
          hud={hud}
          onAllocateStat={handleAllocateStat}
          onClose={() => setSheetOpen(false)}
        />
      ) : null}

      {/* Death overlay — full restart at Origin Clearing with zero carry-over */}
      {hud.runStatus === "dead" ? (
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
                onClick={() => handleReturnHome({ completed: false })}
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

      {/* Victory overlay when a region-victory boss is defeated */}
      {victoryModalOpen ? (
        <div className={styles.menuBackdrop}>
          <div
            aria-labelledby="wanderers-victory-title"
            aria-modal="true"
            className={styles.menuCard}
            role="dialog"
          >
            <div className={styles.overlayBadge} data-tone="victory">
              <Crown aria-hidden="true" size={24} />
            </div>
            <h2 className={styles.menuTitle} id="wanderers-victory-title">
              {hud.toast?.title === "Region Boss Defeated!" &&
              !hud.toast.body.includes("Meadow Golem")
                ? "Region Conquered!"
                : "Sunlit Meadow Conquered!"}
            </h2>
            <p className={styles.menuSubtitle}>
              {hud.toast?.title === "Region Boss Defeated!" &&
              !hud.toast.body.includes("Meadow Golem")
                ? `${hud.toast.body} Keep exploring for secrets or try another path!`
                : "You defeated the Meadow Golem. Keep exploring for secrets or try the other evolution path!"}
            </p>
            <div className={styles.runSummaryGrid}>
              <div>
                <span>Level</span>
                <strong>{hud.level}</strong>
              </div>
              <div>
                <span>Path</span>
                <strong>{hud.affinityPath ?? "None"}</strong>
              </div>
              <div>
                <span>Items</span>
                <strong>{hud.runStats.itemsFound}</strong>
              </div>
              <div>
                <span>Lore</span>
                <strong>{hud.runStats.loreFound}</strong>
              </div>
            </div>
            <div className={styles.menuActions}>
              <button
                className={styles.menuPrimary}
                onClick={() => handleReturnHome({ completed: true })}
                type="button"
              >
                <Home aria-hidden="true" size={15} />
                Return to Haven Town
              </button>
              <button
                className={styles.menuItem}
                onClick={() => setVictoryDismissed(true)}
                type="button"
              >
                <Play aria-hidden="true" size={15} />
                Keep Wandering
              </button>
              <button
                className={styles.menuItem}
                onClick={handleReset}
                type="button"
              >
                <RotateCcw aria-hidden="true" size={15} />
                Start Fresh Run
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
      {/* Wanderer Backpack (B or I) */}
      {backpackOpen ? (
        <BackpackModal
          gameplay={gameplayRef.current}
          onClose={() => {
            setBackpackOpen(false);
            setBackpackStatusMessage(null);
          }}
          onDropSlot={(slotIndex, quantity) => {
            const res = dropBackpackSlot(
              gameplayRef.current,
              slotIndex,
              quantity,
            );
            gameplayRef.current = res.gameplay;
            setBackpackStatusMessage(
              res.ok
                ? `Dropped ${res.removedItem?.name ?? "item"}.`
                : "This item cannot be dropped.",
            );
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
                health: Math.min(nextStats.maxHealth, Math.max(1, nextHealth)),
                mana: Math.min(nextStats.maxMana, Math.max(0, nextMana)),
                maxHealth: nextStats.maxHealth,
                maxMana: nextStats.maxMana,
              };
              setBackpackStatusMessage(`Used ${res.usedItem?.name ?? "item"}.`);
            } else {
              setBackpackStatusMessage(res.reason ?? "Cannot use item.");
            }
            setNpcVersion((v) => v + 1);
          }}
          statusMessage={backpackStatusMessage}
        />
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
          onCustomAction={(actionTag) => {
            gameplayRef.current = closeNpcInteraction(gameplayRef.current);
            setNpcModalOpen(false);
            setNpcStatusMessage(null);
            if (actionTag === ACTION_ENTER_WILDS) {
              handleEnterWilds();
              return;
            }
            if (actionTag === ACTION_RETURN_HOME) {
              handleReturnHome();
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
    </main>
  );
}
