"use client";

import {
  Droplet,
  Grid3x3,
  Heart,
  LogOut,
  Play,
  RotateCcw,
  Sparkle,
  Volume2,
  VolumeX,
} from "lucide-react";
import Image from "next/image";
import type { CSSProperties } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GameExperienceEntryProps } from "@/components/game-experiences/gameExperienceTypes";
import { useTheWanderersAudio } from "./audio/useTheWanderersAudio";
import { THE_WANDERERS_AUDIO_IDS } from "./data/audio";
import {
  createFogOfWar,
  DEFAULT_FOG_REVEAL_RADIUS,
  getExploredPercent,
} from "./logic/fogOfWar";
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
import {
  GridPlaneCanvas,
  type WandererHudSnapshot,
} from "./views/GridPlaneCanvas";
import { MiniMap } from "./views/MiniMap";

/**
 * Base pixels/unit paired with integer `zoom: 2` (`76px/unit`) following
 * Phaser's `roundPixels` + integer zoom recommendation to keep strokes crisp
 * and frame the character closely inside the sketchbook world.
 */
const BASE_PIXELS_PER_UNIT = 38;
const CAMERA_ZOOM = 2;

const EMPTY_ABILITY_SLOTS = ["1", "2", "3"] as const;

type CooldownSlotStyle = CSSProperties & {
  "--cooldown-angle": string;
};

/**
 * Builds the default Phaser-style follow camera centered at `(0, 0)`.
 * @returns Initialized camera configuration
 */
function createInitialCamera(): WorldCamera {
  return {
    deadzoneHeight: 80,
    deadzoneWidth: 110,
    lerpX: 0.1,
    lerpY: 0.1,
    pixelsPerUnit: BASE_PIXELS_PER_UNIT,
    roundPixels: true,
    x: 0,
    y: 0,
    zoom: CAMERA_ZOOM,
  };
}

/**
 * Creates a fresh manual-control wanderer state at Origin Clearing.
 * @param bounds - Walkable world bounds
 * @returns Starting simulation state with auto-wandering disabled
 */
function createManualStartState(bounds: {
  maxX: number;
  maxY: number;
  minX: number;
  minY: number;
}): WandererState {
  return {
    ...createInitialWandererState(bounds, DEFAULT_WANDERER_CONFIG),
    mode: "paused",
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
 * @returns Starting HUD snapshot
 */
function createInitialHud(exploredPercent = 8): WandererHudSnapshot {
  return {
    activity: "idle",
    canDodge: true,
    dodgeBuffered: false,
    dodgeCooldownRemaining: 0,
    dodgeReadyFlash: false,
    exploredPercent,
    facing: 1,
    health: DEFAULT_WANDERER_CONFIG.maxHealth,
    mana: DEFAULT_WANDERER_CONFIG.maxMana,
    maxHealth: DEFAULT_WANDERER_CONFIG.maxHealth,
    maxMana: DEFAULT_WANDERER_CONFIG.maxMana,
    position: { x: 0, y: 0 },
    regionName: "Origin Clearing",
    target: { x: 0, y: 0 },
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
): string {
  if (isOnCooldown) {
    return `Dodge recharging, ${cooldownRemaining.toFixed(1)} seconds left`;
  }
  if (isLowMana) {
    return `Dodge needs ${manaCost} mana`;
  }
  return `Dodge, costs ${manaCost} mana`;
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
 * Entry shell for The Wanderers: an open sketchbook world focused on fluid
 * character feel with a keyboard-triggered Escape menu, clean bottom-left
 * vitals frame, slim bottom-center ability bar, and bottom-right fog-of-war
 * minimap.
 * @param props - Library exit callback triggered from the Escape menu
 * @returns The interactive sketchbook playground
 */
export function TheWanderersExperience({ onExit }: GameExperienceEntryProps) {
  const world = useMemo(() => generateSketchWorld(), []);
  const stateRef = useRef(createManualStartState(world.bounds));
  const cameraRef = useRef<WorldCamera>(createInitialCamera());
  const fogRef = useRef(
    createFogOfWar(world.bounds, { x: 0, y: 0 }, DEFAULT_FOG_REVEAL_RADIUS),
  );
  const viewportSizeRef = useRef({ height: 720, width: 1280 });
  const [characterSrc] = useState(DUMMY_CHARACTER_SRC);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showGuides, setShowGuides] = useState(false);
  const audio = useTheWanderersAudio();
  const [hud, setHud] = useState<WandererHudSnapshot>(() =>
    createInitialHud(getExploredPercent(fogRef.current)),
  );

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.code !== "Escape" || event.repeat) return;
      event.preventDefault();
      setMenuOpen((open) => !open);
    };
    window.addEventListener("keydown", handleEscape);
    return () => {
      window.removeEventListener("keydown", handleEscape);
    };
  }, []);

  const handleNavigate = useCallback(
    (point: GridPoint) => {
      if (menuOpen) return;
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
    [audio, menuOpen, world],
  );

  const handleTriggerDodge = () => {
    if (menuOpen) return;
    stateRef.current = requestDodge(
      stateRef.current,
      { x: 0, y: 0 },
      DEFAULT_WANDERER_CONFIG,
    );
  };

  const handleReset = () => {
    stateRef.current = createManualStartState(world.bounds);
    cameraRef.current = createInitialCamera();
    fogRef.current = createFogOfWar(
      world.bounds,
      { x: 0, y: 0 },
      DEFAULT_FOG_REVEAL_RADIUS,
    );
    setHud(createInitialHud(getExploredPercent(fogRef.current)));
    setMenuOpen(false);
  };

  const cooldownRatio =
    DEFAULT_WANDERER_CONFIG.dodgeCooldownSeconds > 0
      ? Math.min(
          1,
          Math.max(
            0,
            hud.dodgeCooldownRemaining /
              DEFAULT_WANDERER_CONFIG.dodgeCooldownSeconds,
          ),
        )
      : 0;
  const cooldownAngle = `${Math.round(cooldownRatio * 360)}deg`;
  const isOnCooldown = hud.dodgeCooldownRemaining > 0.01;
  const isLowMana = hud.mana < DEFAULT_WANDERER_CONFIG.dodgeManaCost;
  const dodgeState = resolveDodgeSlotState(
    isOnCooldown,
    isLowMana,
    hud.dodgeReadyFlash,
  );
  const dodgeAriaLabel = formatDodgeAriaLabel(
    isOnCooldown,
    hud.dodgeCooldownRemaining,
    isLowMana,
    DEFAULT_WANDERER_CONFIG.dodgeManaCost,
  );
  const slotStyle: CooldownSlotStyle = { "--cooldown-angle": cooldownAngle };

  return (
    <main className={styles.screen}>
      <GridPlaneCanvas
        cameraRef={cameraRef}
        characterImageSrc={characterSrc}
        config={DEFAULT_WANDERER_CONFIG}
        fogRef={fogRef}
        menuOpen={menuOpen}
        onHudUpdate={setHud}
        onMapClick={handleNavigate}
        onPlayFootstep={audio.playFootstep}
        onPlaySound={audio.playEffect}
        showCoordinates={showGuides}
        stateRef={stateRef}
        viewportSizeRef={viewportSizeRef}
        world={world}
      />

      {/* Bottom-left clean vitals frame (portrait + HP/MP only) */}
      <section aria-label="Character vitals" className={styles.vitalsFrame}>
        <div
          className={styles.portraitFrame}
          data-dashing={hud.activity === "dodging"}
        >
          <Image
            alt=""
            height={60}
            src={characterSrc}
            unoptimized={true}
            width={60}
          />
          <Sparkle
            aria-hidden="true"
            className={styles.sparkle}
            fill="#ffcf44"
            size={19}
          />
        </div>
        <div className={styles.metersStack}>
          <VitalMeter label="Health" max={hud.maxHealth} value={hud.health} />
          <VitalMeter
            cost={DEFAULT_WANDERER_CONFIG.dodgeManaCost}
            label="Mana"
            max={hud.maxMana}
            value={hud.mana}
          />
        </div>
      </section>

      {/* Slim bottom-center ability bar */}
      <section aria-label="Character abilities" className={styles.abilityBar}>
        <button
          aria-label={dodgeAriaLabel}
          className={styles.abilitySlot}
          data-buffered={hud.dodgeBuffered}
          data-state={dodgeState}
          onClick={handleTriggerDodge}
          style={slotStyle}
          title={`Dodge (Space) · ${DEFAULT_WANDERER_CONFIG.dodgeManaCost} MP`}
          type="button"
        >
          {isOnCooldown ? (
            <span aria-hidden="true" className={styles.cooldownRadial} />
          ) : null}
          {isOnCooldown ? (
            <span className={styles.slotTimer}>
              {hud.dodgeCooldownRemaining.toFixed(1)}
            </span>
          ) : (
            <DashIcon className={styles.slotGlyph} />
          )}
          <span aria-hidden="true" className={styles.slotKey}>
            ␣
          </span>
        </button>

        {EMPTY_ABILITY_SLOTS.map((keyLabel) => (
          <div aria-hidden="true" className={styles.emptySlot} key={keyLabel}>
            <span className={styles.slotKeyMuted}>{keyLabel}</span>
          </div>
        ))}
      </section>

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
              WASD / Arrows to walk · Space to dodge · Click to travel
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
              <button
                className={styles.menuItem}
                onClick={handleReset}
                type="button"
              >
                <RotateCcw aria-hidden="true" size={15} />
                Reset to Origin Clearing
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
    </main>
  );
}
