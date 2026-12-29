"use client";

import type { WanderersZone } from "@resync-game-framework/api";
import {
  BookOpen,
  Compass,
  Crown,
  Gamepad2,
  Home,
  Keyboard,
  LogOut,
  Map as MapIcon,
  Music,
  Shield,
  Skull,
  Sparkles,
  Swords,
  Undo2,
  Users,
  Volume2,
  VolumeX,
  Wrench,
  X,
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
  type CompendiumCategory,
  type CompendiumState,
  createEmptyCompendiumState,
  summarizeCompendiumProgress,
} from "../logic/compendium";
import {
  type EvolutionTier,
  getPreviousEvolutionTarget,
  hasUnpickedEvolutionMilestone,
} from "../logic/gameplayLoop";
import { formatTowerRegionLabel } from "../logic/worldMap";
import { AdminFloorMap } from "./AdminFloorMap";
import { CompendiumModal } from "./CompendiumModal";
import styles from "./PauseMenuModal.module.scss";

/** Props for the Wanderers Escape/Pause menu dialog. */
interface PauseMenuModalProps {
  /** Current 5-button keyboard/mouse action bindings. */
  actionKeybinds?: ActionKeybindTuple;
  /** Display names of whatever skill/weapon is currently on each of the 5 buttons. */
  actionSlotSummaries?: readonly string[];
  /** Persisted Compendium progress for the active save slot. */
  compendium?: CompendiumState;
  /** Current evolution tier (`0..3`) for computing the previous evolution target. */
  evolutionTier?: EvolutionTier;
  /** Whether the player is currently inside the Awakening Sanctuary tutorial. */
  inTutorial?: boolean;
  /** Current character level displayed in the stage subtitle. */
  level: number;
  /** Background music & ambience volume (`0..1`). */
  musicVolume: number;
  /** Whether sound effects and ambience are muted. */
  muted: boolean;
  /** Callback to level down to the previous evolution milestone without spawning Evolution Gems. */
  onLevelDownToPreviousEvolution?: () => void;
  /** Callback to level straight up to the next evolution milestone (10 / 20 / 30) and spawn Evolution Gems. */
  onLevelToNextEvolution?: () => void;
  /** Callback to clear all `"NEW"` badges in the Compendium. */
  onMarkAllCompendiumViewed?: (category?: CompendiumCategory) => void;
  /** Callback to clear the `"NEW"` badge on one inspected Compendium entry. */
  onMarkCompendiumViewed?: (entryId: string) => void;
  /** Callback to open the Boss Lab modal (`F4`). */
  onOpenBossLab: () => void;
  /** Callback to open the 1–4 player Co-op lobby. */
  onOpenCoop: () => void;
  /** Callback to open the Enemy Lab modal (`F3`). */
  onOpenEnemyLab: () => void;
  /** Callback to open the Character Power Lab modal (`` ` `` / `F2`). */
  onOpenPowerLab: () => void;
  /** Callback to rebind one of the 5 action buttons. */
  onRebindActionButton?: (
    buttonIndex: ActionButtonIndex,
    binding: ActionInputBinding,
  ) => void;
  /** Callback to reset all 5 action keybinds to defaults (`LMB`, `RMB`, `Q`, `E`, `Space`). */
  onResetActionKeybinds?: () => void;
  /** Callback to return to the main title screen and switch save slots (solo only). */
  onReturnToMainMenu?: () => void;
  /** Callback to resume gameplay and close the menu. */
  onResume: () => void;
  /** Callback to adjust background music volume (`0..1`). */
  onSetMusicVolume: (volume: number) => void;
  /** Callback to adjust sound effects volume (`0..1`). */
  onSetSfxVolume: (volume: number) => void;
  /** Callback to skip the active tutorial and enter Haven Town immediately. */
  onSkipTutorial?: () => void;
  /** Callback to teleport directly into a discrete Tower floor room from the Admin floor map (solo only). */
  onTeleportToRoom: (roomId: string) => void;
  /** Optional Admin toggle to open/close Haven Town's East Gate overworld for testing. */
  onToggleOverworld?: () => void;
  /** Whether Haven Town's East Gate overworld is currently unlocked. */
  overworldUnlocked?: boolean;
  /** Callback to switch between Haven Town and the Wilds (solo only). */
  onToggleZone: () => void;
  /** Whether the session is running in online co-op mode. */
  online: boolean;
  /** Current room occupancy summary, e.g. `"Party 2/4"`, when in a room. */
  partyLabel: string | null;
  /** Display name of the current biome/region. */
  regionName: string;
  /** Sound effects volume (`0..1`). */
  sfxVolume: number;
  /** Active zone (`"home"` for Haven Town or `"wilds"`). */
  zone: WanderersZone;
}

type PauseTabId = "gameplay" | "audio" | "controls" | "admin";

const DEFAULT_PAUSE_TAB: PauseTabMeta = {
  badge: "Game",
  heading: "Game",
  Icon: Gamepad2,
  id: "gameplay",
  label: "Game",
};

interface PauseTabMeta {
  badge: string;
  heading: string;
  Icon: typeof Gamepad2;
  id: PauseTabId;
  label: string;
}

const PAUSE_TABS: readonly PauseTabMeta[] = [
  DEFAULT_PAUSE_TAB,
  {
    badge: "Sound",
    heading: "Audio",
    Icon: Volume2,
    id: "audio",
    label: "Audio",
  },
  {
    badge: "Bindings",
    heading: "Controls",
    Icon: Keyboard,
    id: "controls",
    label: "Controls",
  },
  {
    badge: "Admin",
    heading: "Admin",
    Icon: Shield,
    id: "admin",
    label: "Admin",
  },
];

function getPauseTabMeta(id: PauseTabId): PauseTabMeta {
  return PAUSE_TABS.find((tab) => tab.id === id) ?? DEFAULT_PAUSE_TAB;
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

function getNextEvolutionTargetLabel(level: number): string {
  if (level < 10) return "Lv.10";
  if (level < 20) return "Lv.20";
  return "Lv.30";
}

/**
 * Illustrated storybook left-pane stage matching `CoopLobbyModal`.
 */
function PauseMenuStage({
  activeTab,
  level,
  online,
  partyLabel,
  regionName,
}: {
  activeTab: PauseTabId;
  level: number;
  online: boolean;
  partyLabel: string | null;
  regionName: string;
}) {
  const tabMeta = getPauseTabMeta(activeTab);
  const StageIcon = tabMeta.Icon;

  return (
    <aside className={styles.stagePane}>
      <div className={styles.stageIdentity}>
        <span className={styles.rolePill}>
          {online ? "Online" : tabMeta.badge}
        </span>
        <h2 className={styles.stageTitle} id="wanderers-menu-title">
          {online ? "Game Menu" : "Paused"}
        </h2>
        <span className={styles.stageSub}>
          {formatTowerRegionLabel(regionName)} · Lv. {level}
        </span>
      </div>

      <div className={styles.stageFigureWrap}>
        <svg
          aria-hidden="true"
          className={styles.landscape}
          preserveAspectRatio="none"
          viewBox="0 0 300 250"
        >
          <circle cx="150" cy="112" fill="#ffe29b" r="96" />
          <circle
            cx="150"
            cy="112"
            fill="none"
            r="106"
            stroke="#cf9d50"
            strokeDasharray="3 7"
          />
          <path
            d="M0 170 45 100 87 156 124 126 193 160 249 88 300 150V250H0Z"
            fill="#a3bcac"
          />
          <path
            d="M27 128 45 100 65 127 46 118 40 124ZM228 115 249 88 270 113 249 104 244 114Z"
            fill="#fff8df"
          />
          <path d="M0 148Q182 232 300 138V250H0Z" fill="#668f7f" />
          <path
            d="M0 202 23 160 13 163 32 124 50 163 41 160 64 201ZM246 196 266 156 257 159 274 120 294 157 285 156 300 183V202Z"
            fill="#35665e"
          />
          <path d="M0 186Q90 170 173 190T300 174V250H0Z" fill="#b5ca86" />
          <path d="M0 208Q110 232 300 192V250H0Z" fill="#7cab77" />
          <path
            d="M53 42l3 9 9 3-9 3-3 9-3-9-9-3 9-3ZM246 32l4 11 11 4-11 4-4 11-4-11-11-4 11-4Z"
            fill="#fffdf3"
          />
        </svg>
        <div className={styles.stageFloorPad} />
        <div aria-hidden="true" className={styles.stageMedallion}>
          <StageIcon size={46} strokeWidth={2.2} />
        </div>
      </div>

      <div className={styles.stageFooterBar}>
        <div className={styles.footerMetaRow}>
          <Users aria-hidden="true" size={14} />
          <b>Session</b>
          <span>{partyLabel ?? "Solo"}</span>
        </div>
      </div>
    </aside>
  );
}

/**
 * Picks which Tower floor (`1`, `2`, or `3`) opens by default in the Admin floor map.
 * @param regionName - Current biome/region display name
 * @returns Floor number (`1` Earth, `2` Frost, or `3` Fire)
 */
function resolveInitialAdminFloor(regionName: string): 1 | 2 | 3 {
  if (regionName === "Ember Caldera") return 3;
  if (regionName === "Frostspire Reach") return 2;
  return 1;
}

/**
 * Storybook Escape/Pause menu modeled after `CoopLobbyModal`: fixed two-pane
 * layout with an illustrated left stage, persistent top tabs (**Gameplay**,
 * **Audio**, **Controls**, **Admin**), and an internally scrolling right pane.
 * @param props - Current session state and menu action callbacks
 * @returns Fixed-size Escape menu dialog overlay
 */
export function PauseMenuModal({
  actionKeybinds = DEFAULT_ACTION_KEYBINDS,
  actionSlotSummaries,
  compendium,
  evolutionTier = 0,
  inTutorial = false,
  level,
  musicVolume,
  muted,
  onLevelDownToPreviousEvolution,
  onLevelToNextEvolution,
  onMarkAllCompendiumViewed,
  onMarkCompendiumViewed,
  onOpenBossLab,
  onOpenCoop,
  onOpenEnemyLab,
  onOpenPowerLab,
  onRebindActionButton,
  onResetActionKeybinds,
  onReturnToMainMenu,
  onResume,
  onSetMusicVolume,
  onSetSfxVolume,
  onSkipTutorial,
  onTeleportToRoom,
  onToggleOverworld,
  onToggleZone,
  online,
  overworldUnlocked = false,
  partyLabel,
  regionName,
  sfxVolume,
  zone,
}: PauseMenuModalProps) {
  const isHome = !online && zone === "home";
  const previousEvolutionTarget = getPreviousEvolutionTarget(
    level,
    evolutionTier,
  );
  const [activeTab, setActiveTab] = useState<PauseTabId>("gameplay");
  const bookButton = useRef<HTMLButtonElement>(null);
  const [compendiumOpen, setCompendiumOpen] = useState(false);
  const [floorMapOpen, setFloorMapOpen] = useState(false);
  const resolvedCompendium = compendium ?? createEmptyCompendiumState();
  const compendiumSummary = summarizeCompendiumProgress(resolvedCompendium);
  const [listeningBtn, setListeningBtn] = useState<ActionButtonIndex | null>(
    null,
  );
  const [keybindError, setKeybindError] = useState<string | null>(null);
  const prevMusicRef = useRef(musicVolume > 0 ? musicVolume : 1);
  const prevSfxRef = useRef(sfxVolume > 0 ? sfxVolume : 1);
  const dialog = useRef<HTMLDialogElement>(null);
  const firstTabRef = useRef<HTMLButtonElement>(null);
  const Travel = isHome ? Swords : Home;
  const effectiveMusicPercent = Math.round((muted ? 0 : musicVolume) * 100);
  const effectiveSfxPercent = Math.round((muted ? 0 : sfxVolume) * 100);
  const MusicIcon = effectiveMusicPercent === 0 ? VolumeX : Music;
  const SfxIcon = effectiveSfxPercent === 0 ? VolumeX : Volume2;
  const activeTabMeta = getPauseTabMeta(activeTab);

  if (musicVolume > 0.01) prevMusicRef.current = musicVolume;
  if (sfxVolume > 0.01) prevSfxRef.current = sfxVolume;

  function toggleMusicQuickMute() {
    if (effectiveMusicPercent > 0) {
      onSetMusicVolume(0);
    } else {
      onSetMusicVolume(prevMusicRef.current > 0.01 ? prevMusicRef.current : 1);
    }
  }

  function toggleSfxQuickMute() {
    if (effectiveSfxPercent > 0) {
      onSetSfxVolume(0);
    } else {
      onSetSfxVolume(prevSfxRef.current > 0.01 ? prevSfxRef.current : 1);
    }
  }

  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    firstTabRef.current?.focus();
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
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-rebind-control='true']")) return;
      if (target?.closest("button, a, input, select, summary")) {
        setListeningBtn(null);
        setKeybindError(null);
        return;
      }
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

  /** Restore focus after leaving the field guide. */
  function closeBook() {
    setCompendiumOpen(false);
    requestAnimationFrame(() => bookButton.current?.focus());
  }
  function handleDismiss() {
    if (compendiumOpen) {
      closeBook();
      return;
    }
    if (floorMapOpen) {
      setFloorMapOpen(false);
      return;
    }
    if (listeningBtn !== null) {
      setListeningBtn(null);
      setKeybindError(null);
      return;
    }
    onResume();
  }

  return (
    <dialog
      aria-labelledby="wanderers-menu-title"
      className={`${styles.dialog} ${floorMapOpen || compendiumOpen ? styles.dialogWide : ""}`}
      onCancel={(event) => {
        event.preventDefault();
        handleDismiss();
      }}
      ref={dialog}
    >
      <button
        aria-label={compendiumOpen ? "Back to Menu" : "Close menu"}
        className={styles.dismiss}
        onClick={handleDismiss}
        tabIndex={-1}
        type="button"
      />
      {compendiumOpen ? (
        <CompendiumModal
          compendium={resolvedCompendium}
          onBack={closeBook}
          onClose={onResume}
          onMarkAllViewed={(cat) => onMarkAllCompendiumViewed?.(cat)}
          onMarkViewed={(id) => onMarkCompendiumViewed?.(id)}
        />
      ) : null}
      {floorMapOpen ? (
        <AdminFloorMap
          initialFloorNumber={resolveInitialAdminFloor(regionName)}
          onClose={() => setFloorMapOpen(false)}
          onTeleportToRoom={onTeleportToRoom}
        />
      ) : null}
      {!compendiumOpen && !floorMapOpen && (
        <div className={styles.modal}>
          <PauseMenuStage
            activeTab={activeTab}
            level={level}
            online={online}
            partyLabel={partyLabel}
            regionName={regionName}
          />

          <div className={styles.rightPane}>
            <header className={styles.topBar}>
              <h3>{activeTabMeta.heading}</h3>
              {online ? (
                <span className={styles.statusChip}>Live party</span>
              ) : null}
              <button
                aria-label="Resume game"
                className={styles.closeBtn}
                onClick={onResume}
                type="button"
              >
                <X aria-hidden="true" size={18} strokeWidth={2.5} />
              </button>
            </header>

            <div
              aria-label="Menu tabs"
              className={styles.tabRow}
              role="tablist"
            >
              {PAUSE_TABS.filter(
                (tab) => !inTutorial || tab.id !== "admin",
              ).map(({ Icon, id, label }, index) => {
                const active = activeTab === id;
                return (
                  <button
                    aria-selected={active}
                    className={styles.tabBtn}
                    data-active={active}
                    key={id}
                    onClick={() => {
                      setListeningBtn(null);
                      setKeybindError(null);
                      setActiveTab(id);
                    }}
                    ref={index === 0 ? firstTabRef : undefined}
                    role="tab"
                    type="button"
                  >
                    <Icon aria-hidden="true" size={14} />
                    {label}
                  </button>
                );
              })}
            </div>

            <div className={styles.scrollBody}>
              {activeTab === "gameplay" ? (
                <section
                  aria-label="Game"
                  className={styles.panelStack}
                  role="tabpanel"
                >
                  {online ? (
                    <p className={styles.ruleCallout} role="status">
                      Your party is still playing. Opening this menu does not
                      pause online co-op.
                    </p>
                  ) : null}

                  {!inTutorial && (
                    <button
                      className={styles.actionBtn}
                      onClick={() => setCompendiumOpen(true)}
                      ref={bookButton}
                      type="button"
                    >
                      <BookOpen />
                      Compendium
                      {compendiumSummary.unviewed > 0 ? (
                        <span className={styles.newBadge}>
                          {compendiumSummary.unviewed} new
                        </span>
                      ) : null}
                      <small>
                        {compendiumSummary.recorded}/{compendiumSummary.total}
                      </small>
                    </button>
                  )}

                  {!inTutorial && (
                    <button
                      className={styles.actionBtn}
                      onClick={onOpenCoop}
                      type="button"
                    >
                      <Users />
                      {partyLabel ?? "Co-op lobby"}
                      {!partyLabel && <small>1–4 players</small>}
                    </button>
                  )}

                  {!online && !inTutorial ? (
                    <button
                      className={styles.actionBtn}
                      onClick={onToggleZone}
                      type="button"
                    >
                      <Travel />
                      {isHome ? "Enter Tower" : "Return Home…"}
                    </button>
                  ) : null}

                  {inTutorial && onSkipTutorial ? (
                    <button
                      className={styles.actionBtn}
                      onClick={onSkipTutorial}
                      type="button"
                    >
                      <Home />
                      Skip tutorial
                      <small>Go to Haven Town</small>
                    </button>
                  ) : null}

                  {!online && onReturnToMainMenu ? (
                    <button
                      className={styles.actionBtn}
                      onClick={onReturnToMainMenu}
                      type="button"
                    >
                      <LogOut />
                      Main menu
                      <small>Change save</small>
                    </button>
                  ) : null}
                </section>
              ) : null}

              {activeTab === "audio" ? (
                <section
                  aria-label="Audio settings"
                  className={styles.panelStack}
                  role="tabpanel"
                >
                  <div className={styles.settingCard}>
                    <div className={styles.volumeRow}>
                      <button
                        aria-label={
                          effectiveMusicPercent === 0
                            ? "Unmute background music"
                            : "Mute background music"
                        }
                        className={styles.volumeMuteBtn}
                        onClick={toggleMusicQuickMute}
                        type="button"
                      >
                        <MusicIcon aria-hidden="true" size={17} />
                      </button>
                      <label
                        className={styles.volumeLabel}
                        htmlFor="wanderers-bgm-vol"
                      >
                        <span className={styles.volumeTitleRow}>
                          <strong>BG music</strong>
                          <span className={styles.volumeHint}>
                            Music &amp; ambience
                          </span>
                        </span>
                        <input
                          id="wanderers-bgm-vol"
                          max={100}
                          min={0}
                          onChange={(event) =>
                            onSetMusicVolume(Number(event.target.value) / 100)
                          }
                          step={1}
                          type="range"
                          value={effectiveMusicPercent}
                        />
                      </label>
                      <span className={styles.volumeValue}>
                        {effectiveMusicPercent}%
                      </span>
                    </div>
                  </div>

                  <div className={styles.settingCard}>
                    <div className={styles.volumeRow}>
                      <button
                        aria-label={
                          effectiveSfxPercent === 0
                            ? "Unmute sound effects"
                            : "Mute sound effects"
                        }
                        className={styles.volumeMuteBtn}
                        onClick={toggleSfxQuickMute}
                        type="button"
                      >
                        <SfxIcon aria-hidden="true" size={17} />
                      </button>
                      <label
                        className={styles.volumeLabel}
                        htmlFor="wanderers-sfx-vol"
                      >
                        <span className={styles.volumeTitleRow}>
                          <strong>Sound effects</strong>
                          <span className={styles.volumeHint}>
                            Hits, skills &amp; footsteps
                          </span>
                        </span>
                        <input
                          id="wanderers-sfx-vol"
                          max={100}
                          min={0}
                          onChange={(event) =>
                            onSetSfxVolume(Number(event.target.value) / 100)
                          }
                          step={1}
                          type="range"
                          value={effectiveSfxPercent}
                        />
                      </label>
                      <span className={styles.volumeValue}>
                        {effectiveSfxPercent}%
                      </span>
                    </div>
                  </div>
                </section>
              ) : null}

              {activeTab === "controls" ? (
                <section
                  aria-label="Controls settings"
                  className={styles.panelStack}
                  role="tabpanel"
                >
                  <div className={styles.settingCard}>
                    <span className={styles.sectionLabel}>Quick reference</span>
                    <div className={styles.hints}>
                      {CONTROL_HINTS.map(({ key, label }) => (
                        <span className={styles.hintChip} key={key}>
                          <kbd>{key}</kbd> {label}
                        </span>
                      ))}
                    </div>
                  </div>

                  {onRebindActionButton ? (
                    <div className={styles.settingCard}>
                      <span className={styles.sectionLabel}>
                        Action bindings
                      </span>
                      <p className={styles.keybindHint}>
                        Click any keycap and press a key (or LMB / RMB
                        elsewhere) to rebind. Drag skills between slots in
                        Weapons [V].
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
                                <span className={styles.keybindSub}>
                                  {slotName}
                                </span>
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
                  ) : null}
                </section>
              ) : null}

              {activeTab === "admin" ? (
                <section
                  aria-label="Admin tools"
                  className={styles.panelStack}
                  role="tabpanel"
                >
                  <div className={styles.settingCard}>
                    <span className={styles.sectionLabel}>Creator labs</span>
                    <div className={styles.labsGrid}>
                      <button
                        className={styles.actionBtn}
                        onClick={onOpenPowerLab}
                        type="button"
                      >
                        <Wrench />
                        Power Lab <kbd>F2</kbd>
                      </button>
                      <button
                        className={styles.actionBtn}
                        onClick={onOpenEnemyLab}
                        type="button"
                      >
                        <Skull />
                        Enemy Lab <kbd>F3</kbd>
                      </button>
                      <button
                        className={styles.actionBtn}
                        onClick={onOpenBossLab}
                        type="button"
                      >
                        <Crown />
                        Boss Lab <kbd>F4</kbd>
                      </button>
                      {!online && onToggleOverworld ? (
                        <button
                          className={styles.actionBtn}
                          onClick={onToggleOverworld}
                          type="button"
                        >
                          <Compass />
                          {overworldUnlocked
                            ? "Close East Gate"
                            : "Open East Gate"}
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {onLevelToNextEvolution || onLevelDownToPreviousEvolution ? (
                    <div className={styles.settingCard}>
                      <span className={styles.sectionLabel}>Progression</span>
                      {onLevelToNextEvolution
                        ? (() => {
                            const owedEvolution = hasUnpickedEvolutionMilestone(
                              {
                                evolutionTier,
                                level,
                              },
                            );
                            const atMaxLevel = level >= 30;
                            const blocked = owedEvolution || atMaxLevel;
                            let buttonTitle =
                              "Level up to the next evolution milestone (Lv. 10 / 20 / 30) and spawn its 3 Evolution Gems nearby";
                            if (owedEvolution) {
                              buttonTitle =
                                "Pick your current evolution before advancing to the next milestone";
                            } else if (atMaxLevel) {
                              buttonTitle = "Already at max level (Lv. 30)";
                            }
                            return (
                              <button
                                className={styles.actionBtn}
                                disabled={blocked}
                                onClick={onLevelToNextEvolution}
                                title={buttonTitle}
                                type="button"
                              >
                                <Sparkles />
                                Level to evolution
                                <kbd>{getNextEvolutionTargetLabel(level)}</kbd>
                              </button>
                            );
                          })()
                        : null}
                      {onLevelDownToPreviousEvolution ? (
                        <button
                          className={styles.actionBtn}
                          disabled={!previousEvolutionTarget.canRevert}
                          onClick={onLevelDownToPreviousEvolution}
                          title="Level down to the previous evolution milestone (Lv. 20 / 10 / 1) without spawning Evolution Gems"
                          type="button"
                        >
                          <Undo2 />
                          Level down evolution
                          <kbd>{`Lv.${previousEvolutionTarget.targetLevel}`}</kbd>
                        </button>
                      ) : null}
                    </div>
                  ) : null}

                  <div className={styles.settingCard}>
                    <span className={styles.sectionLabel}>Tower travel</span>
                    <button
                      className={styles.actionBtn}
                      disabled={online && zone === "home"}
                      onClick={() => setFloorMapOpen(true)}
                      title={
                        online && zone === "home"
                          ? "Enter the Tower with your party first to teleport between Tower floors"
                          : "Open the interactive Floors 1–3 map to inspect room layouts, enemy types, and teleport to any room"
                      }
                      type="button"
                    >
                      <MapIcon />
                      Floor map teleport
                      <kbd>
                        {online && zone === "home"
                          ? "Enter Tower first"
                          : "Open map →"}
                      </kbd>
                    </button>
                  </div>
                </section>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}
