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
  Sparkles,
  Swords,
  Users,
  Volume2,
  VolumeX,
  Wrench,
  Zap,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  ACTION_BUTTON_INDICES,
  ACTION_BUTTON_NAMES,
  type ActionButtonIndex,
  type ActionInputBinding,
  type ActionKeybindTuple,
  DEFAULT_ACTION_KEYBINDS,
  validateActionKeyCode,
} from "../logic/actionBindings";
import {
  BOSS_PREVIEW_PRESETS,
  GUARDIAN_PREVIEW_PRESETS,
} from "../logic/bossPreview";
import { formatTowerRegionLabel } from "../logic/worldMap";
import styles from "./PauseMenuModal.module.scss";

/** Props for the Wanderers Escape/Pause menu dialog. */
interface PauseMenuModalProps {
  /** Current 5-button keyboard/mouse action bindings. */
  actionKeybinds?: ActionKeybindTuple;
  /** Display names of whatever skill/weapon is currently on each of the 5 buttons. */
  actionSlotSummaries?: readonly string[];
  /** Whether spawned Enemy Lab constructs are present to test-attack. */
  hasConstructEnemies: boolean;
  /** Current character level displayed in the subtitle. */
  level: number;
  /** Whether sound effects and ambience are muted. */
  muted: boolean;
  /** Callback to exit back to the game library. */
  onExit: () => void;
  /** Callback to level straight up to the next evolution milestone (10 / 20 / 30) and spawn Evolution Gems. */
  onLevelToNextEvolution?: () => void;
  /** Callback to open the Boss Lab modal (`F4`). */
  onOpenBossLab: () => void;
  /** Callback to open the 1–4 player Co-op lobby. */
  onOpenCoop: () => void;
  /** Callback to open the Enemy Lab modal (`F3`). */
  onOpenEnemyLab: () => void;
  /** Callback to open the Character Power Lab modal (`` ` `` / `F2`). */
  onOpenPowerLab: () => void;
  /** Callback to jump straight to a boss arena with appropriate level & gear (solo only). */
  onPreviewBoss: (bossId: string) => void;
  /** Callback to rebind one of the 5 action buttons. */
  onRebindActionButton?: (
    buttonIndex: ActionButtonIndex,
    binding: ActionInputBinding,
  ) => void;
  /** Callback to reset all 5 action keybinds to defaults (`LMB`, `RMB`, `Q`, `E`, `Space`). */
  onResetActionKeybinds?: () => void;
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

function getNextEvolutionTargetLabel(level: number): string {
  if (level < 10) return "Lv.10";
  if (level < 20) return "Lv.20";
  return "Lv.30";
}

const CONTROL_HINTS = [
  { key: "WASD", label: "Move" },
  { key: "LMB / J", label: "Attack" },
  { key: "G", label: "Interact" },
  { key: "Space", label: "Dodge" },
  { key: "C", label: "Hero" },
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
  actionKeybinds = DEFAULT_ACTION_KEYBINDS,
  actionSlotSummaries,
  hasConstructEnemies,
  level,
  muted,
  onExit,
  onLevelToNextEvolution,
  onOpenBossLab,
  onOpenCoop,
  onOpenEnemyLab,
  onOpenPowerLab,
  onPreviewBoss,
  onRebindActionButton,
  onResetActionKeybinds,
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
  const [listeningBtn, setListeningBtn] = useState<ActionButtonIndex | null>(
    null,
  );
  const [keybindError, setKeybindError] = useState<string | null>(null);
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
    if (listeningBtn === null || !onRebindActionButton) return;
    const handleKey = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.code === "Escape") {
        setListeningBtn(null);
        setKeybindError(null);
        return;
      }
      const res = validateActionKeyCode(event.code);
      if (!res.ok) {
        setKeybindError(res.reason);
        return;
      }
      onRebindActionButton(listeningBtn, res.binding);
      setListeningBtn(null);
      setKeybindError(null);
    };
    const handleMouse = (event: MouseEvent) => {
      if (event.button !== 0 && event.button !== 2) return;
      // Ignore the click that armed the button itself by only accepting mouse binds inside the dialog.
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-rebind-control='true']")) return;
      event.preventDefault();
      event.stopPropagation();
      const btn = event.button as 0 | 2;
      onRebindActionButton(listeningBtn, {
        button: btn,
        kind: "mouse",
        label: btn === 0 ? "LMB" : "RMB",
      });
      setListeningBtn(null);
      setKeybindError(null);
    };
    const handleContext = (event: MouseEvent) => {
      event.preventDefault();
    };
    window.addEventListener("keydown", handleKey, { capture: true });
    window.addEventListener("mousedown", handleMouse, { capture: true });
    window.addEventListener("contextmenu", handleContext, { capture: true });
    return () => {
      window.removeEventListener("keydown", handleKey, { capture: true });
      window.removeEventListener("mousedown", handleMouse, { capture: true });
      window.removeEventListener("contextmenu", handleContext, {
        capture: true,
      });
    };
  }, [listeningBtn, onRebindActionButton]);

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
            {formatTowerRegionLabel(regionName)} · Lv. {level}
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
                {isHome ? "Enter Tower" : "Return Home…"}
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
            {!online && (
              <div className={styles.bossPreview}>
                <span className={styles.bossPreviewHeading}>
                  Quick boss &amp; guardian preview
                </span>
                <div className={styles.bossPreviewGrid}>
                  {[...GUARDIAN_PREVIEW_PRESETS, ...BOSS_PREVIEW_PRESETS].map(
                    (preset) => (
                      <button
                        className={styles.bossPreviewBtn}
                        key={preset.bossId}
                        onClick={() => onPreviewBoss(preset.bossId)}
                        title={`Jump to ${preset.label} (${preset.subtitle}) with matching evolution & gear`}
                        type="button"
                      >
                        <span
                          aria-hidden="true"
                          className={styles.bossDot}
                          style={{ background: preset.accentColor }}
                        />
                        <span className={styles.bossPreviewLabel}>
                          {preset.label}
                        </span>
                        <small>{preset.level}</small>
                      </button>
                    ),
                  )}
                </div>
              </div>
            )}
            {!online && onLevelToNextEvolution && (
              <button
                onClick={onLevelToNextEvolution}
                title="Level up to the next evolution milestone (Lv. 10 / 20 / 30) and spawn its 3 Evolution Gems nearby"
                type="button"
              >
                <Sparkles />
                Level to evolution
                <kbd>{getNextEvolutionTargetLabel(level)}</kbd>
              </button>
            )}
            {!online && hasConstructEnemies && (
              <button onClick={onTriggerEnemyAttack} type="button">
                <Zap />
                Trigger enemy attack
              </button>
            )}
          </section>
        </div>
        {onRebindActionButton ? (
          <details>
            <summary>Keyboard settings (5 action keys)</summary>
            <div className={styles.keybindPanel}>
              <p className={styles.keybindHint}>
                Click any keycap and press a key (or LMB / RMB elsewhere) to
                rebind. Drag skills between these 5 slots in Weapons [V].
              </p>
              <div className={styles.keybindList}>
                {ACTION_BUTTON_INDICES.map((btnIdx) => {
                  const isListening = listeningBtn === btnIdx;
                  const bind = actionKeybinds[btnIdx];
                  const slotName =
                    actionSlotSummaries?.[btnIdx] ??
                    ACTION_BUTTON_NAMES[btnIdx];
                  return (
                    <div className={styles.keybindRow} key={btnIdx}>
                      <span className={styles.keybindLabel}>
                        <strong>{ACTION_BUTTON_NAMES[btnIdx]}</strong>
                        <span className={styles.keybindSub}>{slotName}</span>
                      </span>
                      <button
                        className={styles.keybindBtn}
                        data-listening={isListening}
                        data-rebind-control="true"
                        onClick={() => {
                          setListeningBtn(isListening ? null : btnIdx);
                          setKeybindError(null);
                        }}
                        type="button"
                      >
                        {isListening ? "Press key…" : bind.label}
                      </button>
                    </div>
                  );
                })}
              </div>
              {keybindError ? (
                <p className={styles.keybindError} role="alert">
                  {keybindError}
                </p>
              ) : null}
              {onResetActionKeybinds ? (
                <button
                  className={styles.keybindReset}
                  data-rebind-control="true"
                  onClick={() => {
                    onResetActionKeybinds();
                    setListeningBtn(null);
                    setKeybindError(null);
                  }}
                  type="button"
                >
                  Reset defaults (LMB · RMB · Q · E · Space)
                </button>
              ) : null}
            </div>
          </details>
        ) : null}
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
