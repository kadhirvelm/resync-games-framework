"use client";

import type { WanderersZone } from "@resync-game-framework/api";
import {
  Crown,
  Grid3x3,
  Home,
  LogOut,
  MapPin,
  Play,
  RotateCcw,
  Skull,
  Swords,
  Users,
  Volume2,
  VolumeX,
  Wrench,
  Zap,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import styles from "./PauseMenuModal.module.scss";

/** Props for the Wanderers Escape/Pause menu dialog. */
interface PauseMenuModalProps {
  /** Whether spawned Enemy Lab constructs are present to test-attack. */
  hasConstructEnemies: boolean;
  /** Current character level displayed in the subtitle. */
  level: number;
  /** Whether sound effects and ambience are muted. */
  muted: boolean;
  /** Callback to exit back to the game library. */
  onExit: () => void;
  /** Callback to open the Boss Lab modal (`F4`). */
  onOpenBossLab: () => void;
  /** Callback to open the 1–4 player Co-op lobby. */
  onOpenCoop: () => void;
  /** Callback to open the Enemy Lab modal (`F3`). */
  onOpenEnemyLab: () => void;
  /** Callback to open the Character Power Lab modal (`` ` `` / `F2`). */
  onOpenPowerLab: () => void;
  /** Callback to restart the current run or town square. */
  onReset: () => void;
  /** Callback to resume gameplay and close the menu. */
  onResume: () => void;
  /** Callback to toggle coordinate/guide dots on the canvas. */
  onToggleGuides: () => void;
  /** Callback to toggle audio mute state. */
  onToggleMute: () => void;
  /** Callback to switch between Haven Town and the Wilds (solo only). */
  onToggleZone: () => void;
  /** Callback to trigger every spawned construct enemy to attack. */
  onTriggerEnemyAttack: () => void;
  /** Whether the session is running in online co-op mode. */
  online: boolean;
  /** Current room occupancy summary, e.g. `"Party 2/4"`, when in a room. */
  partyLabel: string | null;
  /** Display name of the current biome/region. */
  regionName: string;
  /** Whether coordinate guide dots are currently visible. */
  showGuides: boolean;
  /** Active zone (`"home"` for Haven Town or `"wilds"`). */
  zone: WanderersZone;
}

const CONTROL_HINTS = [
  { key: "WASD", label: "Move" },
  { key: "LMB / J", label: "Attack" },
  { key: "G", label: "Interact" },
  { key: "Space", label: "Dodge" },
  { key: "C", label: "Hero" },
  { key: "T", label: "Evolve" },
  { key: "V", label: "Weapons" },
  { key: "B", label: "Pack" },
] as const;

/**
 * Storybook Escape/Pause menu containing resume, run & co-op navigation,
 * audio/display toggles, creator labs, compact controls, and exit action.
 * @param props - Current session state and menu action callbacks
 * @returns Escape menu dialog overlay
 */
export function PauseMenuModal({
  hasConstructEnemies,
  level,
  muted,
  onExit,
  onOpenBossLab,
  onOpenCoop,
  onOpenEnemyLab,
  onOpenPowerLab,
  onReset,
  onResume,
  onToggleGuides,
  onToggleMute,
  onToggleZone,
  onTriggerEnemyAttack,
  online,
  partyLabel,
  regionName,
  showGuides,
  zone,
}: PauseMenuModalProps) {
  const isHome = !online && zone === "home";
  const [confirming, setConfirming] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const resume = useRef<HTMLButtonElement>(null);
  const reset = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const resetLabel = isHome ? "Reset town" : "Restart run";
  const Sound = muted ? VolumeX : Volume2;
  const Travel = isHome ? Swords : Home;

  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    resume.current?.focus();
    return () => node?.close();
  }, []);

  useEffect(() => {
    if (confirming) cancel.current?.focus();
  }, [confirming]);

  /** Return focus to the original action without resuming play. */
  function cancelReset() {
    setConfirming(false);
    reset.current?.focus();
  }

  return (
    <dialog
      aria-labelledby="wanderers-menu-title"
      className={styles.dialog}
      onCancel={(event) => {
        event.preventDefault();
        if (confirming) cancelReset();
        else onResume();
      }}
      ref={dialog}
    >
      <button
        aria-label="Close menu"
        className={styles.dismiss}
        onClick={confirming ? cancelReset : onResume}
        tabIndex={-1}
        type="button"
      />
      <div className={styles.card}>
        <header>
          <h2 id="wanderers-menu-title">{online ? "Game menu" : "Paused"}</h2>
          <span>
            <MapPin aria-hidden="true" size={15} />
            {regionName} · Lv. {level}
          </span>
        </header>
        {online && (
          <p role="status">
            Your party is still playing. The game isn’t paused.
          </p>
        )}
        <div className={styles.columns}>
          <section aria-label="Adventure">
            <button
              className={styles.primary}
              onClick={onResume}
              ref={resume}
              type="button"
            >
              <Play fill="currentColor" />
              Resume <kbd>Esc</kbd>
            </button>
            {!online && (
              <button onClick={onToggleZone} type="button">
                <Travel />
                {isHome ? "Enter Wilds" : "Return Home…"}
              </button>
            )}
            <button onClick={onOpenCoop} type="button">
              <Users />
              {partyLabel ?? "Co-op lobby"}
              {!partyLabel && <small>1–4 players</small>}
            </button>
            <div className={styles.settings}>
              <button
                aria-label="Sound"
                aria-pressed={!muted}
                onClick={onToggleMute}
                type="button"
              >
                <Sound />
                Sound <small>{muted ? "Off" : "On"}</small>
              </button>
              <button
                aria-label="Guides"
                aria-pressed={showGuides}
                onClick={onToggleGuides}
                type="button"
              >
                <Grid3x3 />
                Guides <small>{showGuides ? "On" : "Off"}</small>
              </button>
            </div>
          </section>
          <section aria-label="Creator labs" className={styles.labs}>
            <h3>Creator labs</h3>
            <button onClick={onOpenPowerLab} type="button">
              <Wrench />
              Power Lab <kbd>F2</kbd>
            </button>
            <button onClick={onOpenEnemyLab} type="button">
              <Skull />
              Enemy Lab <kbd>F3</kbd>
            </button>
            <button onClick={onOpenBossLab} type="button">
              <Crown />
              Boss Lab <kbd>F4</kbd>
            </button>
            {!online && hasConstructEnemies && (
              <button onClick={onTriggerEnemyAttack} type="button">
                <Zap />
                Trigger enemy attack
              </button>
            )}
          </section>
        </div>
        <details>
          <summary>Keyboard &amp; mouse controls</summary>
          <div className={styles.hints}>
            {CONTROL_HINTS.map(({ key, label }) => (
              <span key={key}>
                <kbd>{key}</kbd> {label}
              </span>
            ))}
          </div>
        </details>
        <footer>
          {!online && (
            <button
              aria-expanded={confirming}
              onClick={() => setConfirming(true)}
              ref={reset}
              type="button"
            >
              <RotateCcw />
              {resetLabel}…
            </button>
          )}
          <button onClick={onExit} type="button">
            <LogOut />
            All games
          </button>
        </footer>
        {confirming && (
          <div className={styles.confirm}>
            <p role="alert">
              {isHome
                ? "Reset Haven Town and return to the square?"
                : "Restart at Origin Clearing? You’ll lose this run’s items, abilities and levels."}
            </p>
            <button onClick={cancelReset} ref={cancel} type="button">
              Cancel
            </button>
            <button className={styles.danger} onClick={onReset} type="button">
              {resetLabel}
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}
